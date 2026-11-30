# dsh-basemind-plugin — 全面效能稽核報告

- 日期：2026-11-27（Asia/Shanghai）
- 基準：`main` @ `9b74b32`（工作區乾淨，v0.2.2）
- 範圍：本 repository 的 Host-only Cordis bundle、managed binary 路徑、Dashboard 與 CLI 介面
- 性質：唯讀分析與量測；**未修改任何產品程式碼**
- 環境：Windows x64、Node.js 24.20.0、本機 managed BaseMind 0.34.0；未使用真實 daemon 做壓測

## 1. 執行摘要

**沒有 Critical 等級的問題。** 量測顯示插件在一般工具呼叫路徑上的額外成本可忽略：每次 `execute` 約 0.7–1.5 µs，stdio 往返（不含 BaseMind 本身）中位數約 7–20 µs；schema 只在 discovery 正規化一次（18 個工具約 101 µs），skills 與 bootstrap 都有快取。

真正需要處理的是四個 **Important** 資源／啟動路徑問題：

1. **Windows 首次 managed 安裝**：75.6 MB zip 被整檔讀入 Buffer，再用同步 `inflateRawSync` 產生 226 MB 的 `basemind.exe`，峰值至少 300 MB，且會阻塞 event loop。
2. **首次啟動預算與安裝／鎖等待衝突**：`coldStartTimeoutMs` 預設 15 s，但首次下載文件記載 13.5–55.7 s，install lock 最長等 120 s；新 session 第一輪可能在沒有工具的情況下開始，之後才以 5 s／30 s／300 s 背景重試。
3. **Dashboard 診斷／統計每次都繞過快取**：每次切到該分頁固定 spawn 2 個 BaseMind CLI；且 Host 只有一個全域讀取槽，`doctor`（30 s）或 `status`（20 s）會造成隊頭阻塞，並在併發時回 429。
4. **每個 workspace 一個 relay、上限 32、沒有 idle 回收**：長時間跨多個 worktree 工作時，最多保留 32 個 `basemind serve` 子程序；單一 relay 的實際 RSS 未量測，但程序數是已確認的。

次要問題集中在：超大 stdout 行的 O(n²) 掃描、result envelope 的 2× 序列化、Dashboard 少數防禦性上限、首次 probe 的跨 process 快取，以及 MCP 工具全部宣告為非併發安全（CLI 則允許併發）。

優先建議：先修 Dashboard 快取／讀取槽（低風險、使用者直接有感），再處理首次安裝的串流解壓與 lock／啟動預算，最後才做池的 idle TTL 與 stdio 行緩衝最佳化。

## 2. 方法與證據等級

- 以 Basemind 索引工具讀結構（outline／grep／refs），再局部讀取原始碼；所有引用都對應本次 HEAD。
- 以 Node.js 24.20.0 寫暫存微基準（`%TEMP%\bm-perf-*`），量測 schema、result、skills、bootstrap、stdio framing、Dashboard service、binary probe。
- 以既有測試（fake MCP server、fake subprocess）量測啟動路徑；未啟動真實 BaseMind daemon。
- 另外三個 read-only 子代理分別檢查 Dashboard、binary／啟動、工具熱路徑；本報告只保留經原始碼或獨立量測覆核的結論。
- 標記方式：**已量測**＝本次有數字；**推論**＝由程式結構與量測推得；**未驗證**＝沒有足夠證據。

## 3. 量測總覽

### 3.1 啟動與 discovery

| 項目 | 結果 | 備註 |
| --- | --- | --- |
| `import('./index.js')` 冷載入 | 22.0–22.4 ms（3 次） | 含 dashboard 模組；`schema.js` 單獨 5.1–5.4 ms |
| `apply()` 同步段 | < 1 ms | 無 sync fs／hash／spawn／network；預設 `discoveryRoot='agent'` 時尚無 root，直接返回 |
| warm binary `select()` | 24 ms | 已安裝、已 probe；其中 `--version` spawn 17.7–23.7 ms |
| 新檔案首次執行 probe | 451.6 ms | 同檔其後 23.6／24.6 ms；Defender 首掃為推論 |
| fake relay + 18 tools 註冊 | 136.8 ms | `test/index.test.mjs` 的「registers discovered tools…」 |
| 工具 schema discovery | 101 µs p50／168 µs p95 | 18 個工具、一次 discovery |

### 3.2 每次工具呼叫

| 項目 | 結果 | 備註 |
| --- | --- | --- |
| `execute()` plugin 端 | 0.70 µs（64 B）／1.50 µs（1 MB）／1.20 µs（10 MB） | 與 payload 大小無關（字串以參考傳遞） |
| `render()` | 0.2–0.3 µs | 成功路徑 |
| stdio JSON-RPC 往返（空結果） | p50 7 µs／p95 20 µs（1000 次） | 合成 fake server，含 JSON parse／stringify |
| stdio 往返 1 KB／100 KB／1 MB | 8 µs／0.2 ms／6.3 ms | 同上 |
| `resultText` 單一 text block | 1 MB 2.5 µs／10 MB 10.6 µs | V8 對單一元素 join 可回參考，未複製 |
| `resultText` 10×1 MB blocks | p50 3.4 ms／p95 12.8 ms | 多 block 才會整份 join |
| envelope `JSON.stringify` | 1 MB 2.05 ms／10 MB 18.16 ms | 只有在 Host 真的序列化 canonical 值時才發生 |

### 3.3 大 payload 與 stdio framing

| 情境 | 結果 | 備註 |
| --- | --- | --- |
| 10 MB 單行、64 KB chunks | **278 ms** | `feedStdout` 每個 chunk 都重新 `includes('\n')` |
| 10 MB 單行、單一 chunk | **31 ms** | 同一份資料、不同 chunk 切法 |
| 10 MB 單行、16 KB chunks | **1,340 ms** | chunk 越小，O(n²) 越明顯 |
| 5 MB 單行、64 KB chunks | 75.6 ms | 單一 chunk 15.7 ms |

### 3.4 Dashboard

| 項目 | 結果 | 備註 |
| --- | --- | --- |
| `/overview` 快取命中 | 1.2 µs | 5 s TTL |
| `/overview` miss（Host 端） | 13 µs | 不含 spawn；實際成本在 `basemind status` |
| 2 次 `diagnostics` | **4 次 runner 呼叫** | 每次 2 個 spawn；`read(key, true, …)` 永遠繞過快取 |
| 1 次 `statistics` | **2 次 runner 呼叫** | `cache stats` + `admin telemetry` |
| 10 個不同 workspace 的 `overview` 併發 | 6 成功／4 個 429（另一輪 5／5） | 全域同時只允許 1 個讀取，queue 上限 4 |
| `/scan` GET | 0.021 ms／4.2 KB | 0 spawn；掃描分頁每 3 s 鏈式輪詢 |
| Dashboard history 冷讀 155,518 B | 32.08 ms | 僅第一次讀檔；暖讀 0.006 ms |

### 3.5 Binary、CLI 與安裝

| 項目 | 結果 | 備註 |
| --- | --- | --- |
| Windows release zip | 75,627,742 B | `windows-x64` |
| 解壓後 `basemind.exe` | 226,144,768 B | 本機 managed cache |
| zip 解壓方式 | 整檔 Buffer + `inflateRawSync` | 峰值 ≥ 300 MB，同步執行 |
| sha256 226 MB | 172.2 ms | 約 1,252 MB/s（暖頁快取） |
| install lock 上限 | 120 s，200 ms 輪詢 | 首次下載文件記載 13.5–55.7 s |
| CLI spawn floor | 9.82 ms p50 | `cmd.exe` 等級；真正的 CLI 更長 |
| `buildLaunchArgv` | 0.3 µs（exe）／1.1 µs（.cmd） | 每次 CLI 呼叫只做一次 |

### 3.6 Context 成本（非 latency，僅供參考）

| 項目 | 大小 |
| --- | --- |
| 18 個工具 raw `tools/list` JSON | 31,941 B（含描述） |
| 18 個工具 input schema | raw 13,299 B → normalized 13,315 B（+0.1%） |
| BaseMind instructions | 2,627 B |
| bootstrap section | 1,226 B（`any` 模式 269 B） |
| skills 目錄描述 | 3,279 B（10 個） |
| skills 正文（按需載入） | 合計 91,120 B；最大 18,232 B |
| skills 冷 `list()`／暖 `list()`／`get()` | 2.03 ms／15 µs／1 µs |

### 3.7 未掃描專案與快速切換（行為分析，非新量測）

- **插件本身從不呼叫 scan／rescan**：`index.js` 的啟動與 `createSession` 路徑沒有 scan；`lib/binary/manager.js:962` 的版本切換警告明確寫著「Run comms stop and scan yourself if needed; the plugin never does」；`lib/cli-tool.js:117-121` 也拒絕 `scan`／`rescan`。Dashboard 只有在使用者按下掃描、送出 POST 時才會執行 `startScan`。
- **新開 session 本身不會建立 relay／scan**：插件第一次成功初始化後 `state.ready` 為 true；`index.js:686-688` 的 `adoptAgentRoot` 會直接返回，所以之後在不同專案新開 session 不會在建立時 spawn `basemind serve`，也不會等 cold-start。工具是全域註冊的，session 建立本身很便宜。
- **每個專案第一次呼叫 BaseMind 工具才會建 relay**：`lib/tool-bridge.js` 的 `execute` 以當次 cwd 呼叫 `pool.clientFor(root)`，pool 才 spawn 該 workspace 的 `basemind serve`。若該 workspace 沒有索引，BaseMind daemon 會自行開始建索引；`test/integration.test.mjs:28-32`、`568-574` 記載 fresh data home 會出現 `indexing: true`，讀取工具在建置完成前回「index is empty」。插件只等 MCP handshake／tools list（受 `coldStartTimeoutMs` 15 s 限制，且只在首次初始化時），**不等索引建置完成**。
- **Agent 也可能主動觸發掃描**：工具回報 index empty 時，instructions／skills 會引導模型使用 `index_rescan`；這是 agent 行為，不是插件自動掃描，但同樣會消耗資源，且單次 tool timeout 為 120 s。
- **快速切換多個未索引專案**：若每個專案都呼叫了工具，會建立各自的 relay（上限 32、沒有 idle 回收），並可能同時或排隊建置多個 workspace 索引；索引建置會吃 CPU／RAM／磁碟 IO（Dashboard 的掃描確認文案也明示），relay 則在 Host 生命週期內持續存在。若只是開 session 而不呼叫 BaseMind 工具，除了第一個 session 的 primary relay 外，成本很低。已索引的專案切換回來只會載入既有索引，不會重建。
- **觸發點細節未再隔離驗證**：本次沒有重新跑「serve 啟動即建索引」vs「第一個工具呼叫才建索引」的隔離實驗；上述結論依 integration 測試註解、`index_status` 行為與 `manager.js:962` 的 first-use rebuild 描述。BaseMind daemon 是否平行建置多個 workspace 索引也未量測：並行會造成 CPU／IO 競爭，序列則會拉長排隊時間，兩者都會增加總資源壓力。

## 4. 發現

### Important

#### I-1｜Windows 首次 managed 安裝：整檔 Buffer + 同步 inflate

- **位置**：`lib/binary/archive.js:729-744`（`readZipBuffer` 整檔讀入）、`lib/binary/archive.js:854-891`（`inflateRawSync` 一次產生完整 entry）、`lib/binary/manager.js:826-835`（install 流程）、`lib/upstream.js:23`（zip 大小）。
- **觸發條件**：`binaryDownload` 為預設 `true`，且 PATH／managed cache 都沒有可用 binary，首次安裝 Windows zip。
- **證據（已量測／原始碼）**：zip 75,627,742 B；解壓後 binary 226,144,768 B；`readZipBuffer` 以 `fs.readFile` 取得完整 Buffer，`readZipEntryData` 以 `inflateRawSync` 同步產生 226 MB；峰值至少 zip 75.6 MB + 輸出 226 MB ≈ 302 MB。首次執行新檔另有 451.6 ms 的 Defender／磁碟成本。
- **影響**：首次安裝會出現 300 MB 級 RSS 尖峰與同步 inflate 造成的 event loop 阻塞（實際時間未量測，依 CPU 約數百 ms 至 1 s 量級）；低記憶體機器有 OOM 風險。下載本身是串流（`lib/binary/download.js`），問題只在解壓這一段。
- **最小修復方向**：Windows zip 改為依 local header 串流 `createInflate` + `pipeline` 寫入暫存檔；若仍要同步，至少移到 worker thread。校驗仍可串流 sha256，不需整檔 Buffer。

#### I-2｜首次啟動預算與 install lock 衝突

- **位置**：`lib/config.js:21`（`coldStartTimeoutMs: 15_000`）、`index.js:535-557`（`waitForPrimary`）、`index.js:686-738`（`adoptAgentRoot` 等待 relay）、`lib/binary/manager.js:29-32`（`LOCK_TIMEOUT_MS = 120_000`、200 ms 輪詢）、`index.js:53`（retry 5 s／30 s／300 s）。
- **觸發條件**：新 session 的第一個 Agent 建立時，managed binary 尚未安裝、正在下載，或另一個 DSH process 正持有 install lock。
- **證據（已量測／文件）**：README 已記載首次 managed 安裝需 13.5–55.7 s；本次實測暖 `select()` 24 ms，但 install lock 區內含 75.6 MB 下載＋解壓，遠超 15 s。測試中「a relay that misses the cold-start budget never hangs the first turn」以 1.6 s 模擬超時，確認超時後第一輪會繼續但沒有 BaseMind 工具。
- **影響**：首次使用時第一輪可能沒有工具、instructions、skills；之後要等 5 s／30 s／300 s 的背景重試。若 lock 被另一個 process 持有，工具可能長達 120 s 不可用（但第一輪不會被鎖住）。這是已文件化的取捨，不是隱藏 bug，但仍是可避免的啟動延遲。
- **最小修復方向**：把「下載／解壓」從 `select()` 的 critical path 移到背景工作，`select()` 立即回 missing，並讓工具在安裝完成後自動註冊；或把 install lock 等待上限壓到 cold-start 量級，並在 UI／log 顯示安裝進度。

#### I-3｜Dashboard 診斷／統計每次繞過快取，且只有一個全域讀取槽

- **位置**：`lib/dashboard/service.js:357`（diagnostics `read(key, true, …)`）、`lib/dashboard/service.js:387`（statistics `read(key, true, …)`）、`lib/dashboard/service.js:182-188`（`active < 1`、`MAX_QUEUE = 4`、429）、`lib/dashboard/service.js:34-37`（TTL／timeout 常數）、`lib/dashboard/run.js:136-148`（abort 後 terminate、最多等 2 s 才返回）。
- **觸發條件**：開啟 Dashboard 的「診斷」或「統計」分頁、按重新查詢，或同時開多個 Dashboard 視窗／快速切換 workspace。
- **證據（已量測）**：2 次 `diagnostics` 造成 4 次 runner 呼叫（每次 `doctor` + `status`）；1 次 `statistics` 造成 2 次（`cache stats` + `admin telemetry`）；10 個不同 workspace 的 `overview` 併發只有 6 個成功、4 個回 429（另一輪 5／5），runner 峰值併發為 1。Host 端 normalize 僅 13–17 µs，成本幾乎全在 spawn。
- **影響**：每切一次分頁就固定 spawn 2 個 BaseMind CLI；`doctor`（30 s timeout）或 `status`（20 s timeout）執行期間，Overview 等其他讀取必須排隊，最長可等約 50 s；並發時直接 429。abort 後 slot 還要等終止流程（最多 2 s）才釋放。
- **最小修復方向**：讓 diagnostics／statistics 也走 5–30 s TTL（保留明確的 `refresh=1`）；把單一讀取槽改成 2–3 個 slot 或 status／doctor 分池；abort 時先釋放 slot，終止程序改在背景完成。

#### I-4｜每個 workspace 一個 relay、上限 32、沒有 idle 回收

- **位置**：`lib/workspace-pool.js:44-60`（`maxClients` 與 `entries` Map）、`lib/workspace-pool.js:150-180`（每 root 建立 session）、`lib/config.js:22`（預設 32）、`index.js:150-210`（`createSession` 才 spawn relay）。
- **觸發條件**：同一個 DSH Host 生命週期內，Agent 在多個 workspace／worktree 之間切換；每個新 root 第一次呼叫工具時建立一條 relay。
- **證據（原始碼）**：pool 的 entry 只在 `drop()`、relay 自行結束（`onClose`）或外掛卸載時移除；沒有 idle timer、LRU 或 TTL。達到 `maxClients` 後新 workspace 直接失敗（`BASEMIND_TOO_MANY_WORKSPACES`）。**每個 relay 的 RSS 未量測**，因此記憶體影響仍是推論；已確認的是最多 32 個長生命週期子程序。
- **影響**：長時間跨 repo 工作會累積 `basemind serve` 子程序與其 index／daemon 連線；若每個 relay 佔數十 MB，總量可觀。達到上限後使用者會看到工具失敗，而不是自動淘汰最久未用的 workspace。
- **最小修復方向**：加入 idle TTL（例如 10–15 分鐘）與 LRU 淘汰，淘汰前尊重 in-flight 呼叫；或在 Dashboard／status 顯示 relay 數與最後使用時間，讓使用者調整 `maxClients`。先補量單一 relay 的 RSS 再定 TTL。

### Minor

| # | 位置 | 問題與證據 | 影響 | 修復方向 |
| --- | --- | --- | --- | --- |
| M-1 | `lib/stdio-client.js:245-260` | `stdoutBuffer += text` 後每個 chunk 都做 `includes('\n')`；10 MB 單行在 64 KB chunks 下 278 ms，單一 chunk 31 ms，16 KB chunks 1,340 ms。 | 超大工具結果／resource 讀取才有感；一般結果 < 1 MB 可忽略。 | 以 Buffer 累積並用 `Buffer.indexOf(10)` 找行尾，或維護已掃描 offset。 |
| M-2 | `lib/tool-bridge.js:169-181` | canonical 值同時保留 `text` 與 `content[0].text`（同一字串參考）；若 Host 序列化，1 MB 2.05 ms、10 MB 18.16 ms，payload 2.0×。 | 只有 Host 真的持久化／序列化時才發生；未驗證 DSH 行為。 | 成功路徑讓 `render` 直接投影 `content`，`text` 只作 fallback；需先確認 `output.schema` 契約。 |
| M-3 | `lib/dashboard/contracts.js:97-100` | `normalizeStatus` 不截斷 `most_imported`；合成 5,000 筆會讓回應從 2.5 KB 膨脹到 377 KB，client 只渲染前 8 筆。 | 真實 BaseMind 可能已在上游截斷（本 repo 81 檔只回 5 筆），目前未觀察到實際觸發。 | normalize 時 `slice(0, 20~50)`，另回總數。 |
| M-4 | `lib/dashboard/history.js:69-84`、`121-125` | `load()` 只限制每個 workspace 的 entries（10 筆），不限制 workspace 數；`MAX_WORKSPACES = 50` 只在 `record()` 時套用。155 KB 冷讀 32.08 ms。 | 長期累積大量舊 history 時，首次 Dashboard 讀取變慢；記憶體極小。 | `load()` 時也套用 50 個 workspace 上限。 |
| M-5 | `lib/dashboard/client.js:599` | 掃描分頁每 3 s 鏈式輪詢，沒有 `visibilitychange` 暫停；20 req/min、4.2 KB／次、0 spawn。 | 視窗隱藏時仍持續請求；Host 成本可忽略。 | 隱藏時暫停、可見時恢復。 |
| M-6 | `lib/binary/probe.js:409-418`、`lib/binary/manager.js:1015` | probe cache 只在 process 記憶體（key = path+mtime+size）；每個新 DSH process 至少 spawn 一次 `--version`（17.7–23.7 ms）。順序是先 PATH 再 managed，PATH 有不相容版本時會多 probe 一次。 | 每次啟動多 20–25 ms；可接受但可省。 | 將 `path+mtime+size→version` 持久化到 cache 並加 TTL；或先試 managed 再試 PATH。 |
| M-7 | `lib/binary/manager.js:549-556`、`1059-1091` | size／mtime 漂移時對 226 MB 做 sha256（172 ms）；`status()` 同步 2×`readFileSync`＋`readdirSync`＋12×`statSync`（1.5–1.9 ms）。 | 只在 cache 被替換或呼叫 `/basemind-status` 時發生；非熱路徑。 | 把 digest 與 stat 身分寫入 state，命中即跳過；status 改快取。 |
| M-8 | `lib/tool-bridge.js:131-135`、`lib/cli-tool.js:407-410` | 18 個 MCP 工具全部 `isConcurrencySafe() = false`，同一 binary 的 CLI 卻回 `true`。本機讀取類 MCP 呼叫觀察為 1–3 ms，因此一般多讀取只多幾毫秒；但 `rescan` 等長呼叫（timeout 120 s）會阻塞同回合後續呼叫。 | DSH 是否真的據此序列化未實測；屬設計取捨。 | 以 verb 或 MCP annotations 證明唯讀子集後再放寬；先量 DSH 排程行為。 |

## 5. 已驗證良好的設計

- **每次呼叫沒有隱藏成本**：`execute()` 0.7–1.5 µs、`render()` 0.2–0.3 µs；六個熱路徑檔案沒有 sync fs、deep clone、`JSON.parse(JSON.stringify())`、結構化 clone 或正則災難回溯。
- **Schema 只做一次**：18 個工具 normalize+validate 共 101 µs，normalized schema 僅比 raw 多 0.1% bytes；每次呼叫不會重做。
- **Skills 與 bootstrap 有快取**：skills 冷 `list()` 2.03 ms、暖 15 µs；正文按需載入；bootstrap 每次 render 0.70 µs、1,226 B，無 I/O、無時戳。
- **stdio client 的取消與清理正確**：每個 request 的 timeout timer 都 `unref()`，abort 會送 `notifications/cancelled` 並移除 listener；pending map 有清理；oversized line 有上限。
- **Dashboard Host 端沒有 timer**：只有請求進來才工作；snapshots 8、jobs 8、queue 4、history 10/workspace，inflight 有 single-flight；scan 輪詢 0 spawn。
- **Binary selection 有去重**：同一 process 只選一次，concurrent 呼叫共用 in-flight；暖選 24 ms；cache 命中不做 sha256（只在 stat 漂移時做）。
- **Workspace pool 的生命週期清楚**：建立中 de-dup、caller abort 只取消自己的等待、關閉與卸載順序完整；問題只在沒有 idle 淘汰。
- **啟動同步段 < 1 ms**：`apply()` 不阻塞 Host；import 鏈 22 ms。

## 6. 建議優先順序

1. **P1：Dashboard 快取與讀取槽（I-3）**。低風險、改動集中，直接改善分頁切換、doctor／status 阻塞與 429。
2. **P1：首次安裝串流化（I-1）**。降低 300 MB 峰值與 event loop 阻塞；同時保留 checksum 驗證。
3. **P1：首次啟動預算與 lock（I-2）**。把安裝移出 `select()` critical path，或至少把 lock 等待壓到 cold-start 量級；文件已承認此取捨，修好後第一輪體驗會明顯不同。
4. **P2：workspace pool idle TTL（I-4）**。先量單一 relay RSS，再定 10–15 分鐘 TTL 與 LRU；同時保留 in-flight 保護。
5. **P2：stdio 行緩衝（M-1）**。改用 Buffer 搜尋換行；對 1 MB 以上結果有明顯效果，一般結果無感。
6. **P3：防禦性上限與快取（M-3～M-7）**。mostImported slice、history workspace 上限、visibilitychange、probe 持久化、status 快取。
7. **P3：併發策略（M-8）**。先確認 DSH 對 `isConcurrencySafe` 的實際排程，再決定是否依 verb 放寬；不要為了提速直接全部改 `true`。

## 7. 未量測與限制

- **真實 BaseMind daemon／index 成本未量測**：Dashboard 的 `status`／`doctor`／`cache stats`／`telemetry` 只用 fake runner 量 Host 端；真實 spawn＋daemon 查詢時間未取得。CLI spawn floor（9.82 ms）與 `--version`（17.7–23.7 ms）只能當下界。
- **Relay RSS 未量測**：I-4 的記憶體影響是推論；已確認的是「最多 32 個長生命週期 `basemind serve`」。
- **沒有 soak／leak 測試**：本報告只做靜態邊界檢查與短時微基準；長時間多 workspace、多 session 的記憶體曲線未驗證。
- **平台**：只在 Windows x64 量測；Linux／macOS 的 tar.gz 解壓路徑不同（`walkTarGz` 為串流），I-1 的記憶體結論不直接適用。
- **DSH 排程語意**：`isConcurrencySafe()` 的實際效果未從 runtime 證實；M-8 的影響是推論。
- **Prompt／token 成本**：第 3.6 節只量 bytes，未量實際 API token 計費或 cache hit。
- **測試時間**：59 個 index／stdio 測試 9.1 s、77 個五個核心套件測試 0.74 s；這是驗證成本，不是產品執行期效能。

## 8. 附錄：重現與證據

### 8.1 使用的命令（節錄）

```text
node --test --test-reporter=spec test/index.test.mjs test/stdio-client.test.mjs
node --test --test-reporter=spec test/dashboard-service.test.mjs test/schema.test.mjs test/result.test.mjs test/tool-bridge.test.mjs test/mcp-session.test.mjs
node %TEMP%\bm-perf-lead\stdio-bench.mjs
node %TEMP%\bm-perf-lead\stdio-bench2.mjs
node %TEMP%\bm-perf-lead\schema-result-bench.mjs
node %TEMP%\bm-perf-lead\dash-bench.mjs
```

### 8.2 關鍵原始碼位置

- 啟動與 cold start：`index.js:67`（apply）、`index.js:535`（waitForPrimary）、`index.js:686`（adoptAgentRoot）、`lib/config.js:21`。
- 工具熱路徑：`lib/tool-bridge.js:107`（createToolDefinition）、`lib/stdio-client.js:55`（createStdioClient）、`lib/mcp-session.js:65`（createMcpSession）。
- Binary：`lib/binary/manager.js:310`（createBinaryManager）、`lib/binary/archive.js:854`（zip entry）、`lib/binary/probe.js:409`（probe cache）。
- Dashboard：`lib/dashboard/service.js:77`（createDashboardService）、`lib/dashboard/run.js:75`（runner）、`lib/dashboard/client.js:599`（scan poll）。

### 8.3 Git 狀態

量測前 `main @ 9b74b32`、工作區乾淨；三個調查子代理皆回報未修改 repo。本報告是唯一新增檔案；**未執行 commit／push**。
