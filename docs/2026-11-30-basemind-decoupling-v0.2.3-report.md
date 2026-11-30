# dsh-basemind-plugin v0.2.3 — BaseMind 版本解耦 Execution Report

- 日期：2026-11-30
- Plan：[2026-11-30-basemind-decoupling-v0.2.3-plan.md](./2026-11-30-basemind-decoupling-v0.2.3-plan.md)
- 基線：`9b74b327524f26b71bdfe5fbac78362fc7c24545`（main），插件 v0.2.2 → v0.2.3
- 執行方式：單一 Agent 內聯執行（executing-plans）；**Agent 未 commit／未 push／未 publish，也未執行 `git add`**。2026-11-30 的 88 個項目由使用者手動 stage；兩輪 review 修復後的新增修改目前為 unstaged（Agent 未 stage）。
- 工作樹：目前 checkout，所有變更保留給人工審查

## 1. 結論

**READY（程式碼與機器層驗收通過；Agent 層驗收 BLOCKED，不宣稱已驗證）**

- 單元／整合／bundle／pack 契約全綠；真實 BaseMind 0.34.0 外部 binary integration 9/9。
- DSH 0.2.2-rc.5 測試 Desktop 實機：插件載入、Dashboard 路由可用、T04 major 閘門
  （未批准→relay 0；批准＋重啟→relay 1）、T05 配置遷移、T11 真實 incremental 掃描、
  T14 重啟重新發現、T16 fail-open 均實測通過。
- **Agent 層**（T06 首輪時序、T07 真實模型調用、T08 兩個並行 session）與性能 10/20/10
  仍 **BLOCKED／NOT RUN**：測試 Desktop 的模型憑證存在於其 credentials store，但本任務
  無法在無人值守下建立並送出訊息（Desktop 只暴露視窗橋接，對話走 GUI）。依 Plan §9，
  這些項目不得以 mock 冒充，報告與文件一律標示未驗證。

> 2026-11-30 使用者另外明確授權：commit／push origin main、並在 main CI 綠後建立
> annotated tag `v0.2.3` 觸發 release workflow。實際發布結果見 §9。

## 2. 實際變更

### 保留（行為不變）

- 每工作區一個 relay、`createWorkspacePool`、MCP `initialize`/`tools/list`、schema
  normalization、MCP resources、`structuredContent`、workspace resolver、relay
  recovery、disposal。
- Dashboard 四頁、掃描歷史（最近 10 次）、顯式確認掃描、互斥／佇列／取消、Host
  route 的 loopback + same-origin 防護、固定 argv、workspace registry id、
  repo-relative scope 校驗。
- CLI 工具的唯讀白名單、argv-only、逾時、取消、輸出上限與 spill。
- `scrubEnv` 的環境清理、Windows `.cmd` wrapper 與字元檢查。

### 調整

| 檔案 | 變更 |
| --- | --- |
| `lib/binary/discovery.js`（新） | Host 級別探索：顯式 `command` → `BASEMIND_BIN` → `PATH`；顯式值失敗即失敗；一次 `--version` 探測並快取；拒絕退役 managed cache（canonical path，含 symlink）；`status`/`ensureStatus`/`redetect`/`dispose`。 |
| `lib/binary/gate.js`（新） | SemVer major 閘門：`approvedMajor`（預設 0）；無法解析的版本不得繞過；不同 major 一律拒絕。 |
| `lib/config-migration.js`（新） | 冪等移除 5 個退役欄位，經官方 `ctx.configEditor.edit()`（原子、保留註解、失敗回滾）。 |
| `lib/config.js` | 移除 `autoProvision`、`npxSpec`、`binaryDownload`、`binaryPolicy`、`binaryFallback`；新增 `approvedMajor`、`commandExplicit`；`DEPRECATED_FIELDS` 單一清單。 |
| `lib/executable.js` | `resolveLaunch` → `buildRelayLaunch({ exe })`：只為已選執行檔塑形 argv，不再自行 resolve、不再 npx fallback。 |
| `lib/binary/probe.js` | 保留探測與快取；移除 `isCompatible` 與 upstream import。 |
| `lib/status.js` | 重寫：selected/source/path/version/approved major/MCP/CLI/Dashboard/skills + 可行動指引；上限 100 欄、去識別化；不再有 download/cache/policy 文案。 |
| `lib/skills/provider.js` | 只提供一個 DSH 專用 `basemind` skill（rank 1000，使用者同名 skill 優先）。 |
| `skills/basemind/SKILL.md`（新） | DSH 專用長文：能力選擇、檢索紀律、證據查核、工作區路由、native fallback、成本；不列固定工具名／參數／版本。 |
| `lib/prompt/bootstrap.js` | 精簡、無版本／來源／CLI 動詞清單；只講 harness 契約。 |
| `lib/cli-tool.js` | 描述文字改為「same selected binary」。 |
| `lib/dashboard/service.js` | `binarySummary()` 改為新 selection 形狀（path/source/version/major/approvedMajor/hint）；不再用 `verified`/`compatible`/`policy`。 |
| `lib/dashboard/client.js` | Diagnostics 的 binary 卡片顯示版本（來源）與 approved major + path。 |
| `locale/{en,zh}.json` | 移除官方 skills／受管 binary 文案，改為本機安裝 + 不安裝/不更新。 |
| `index.js` | 接上 discovery、`buildRelayLaunch`、major 閘門（透過 discovery）、單一 skill、config migration 排程（含 `ctx.inject(['configEditor'])` 補掛）。 |
| `cordis.patch.yml` | 移除 `binaryDownload`，註明探索順序與 `approvedMajor`。 |
| `lib/upstream.js` | 縮減為 `{version, tag, commit, repository}`，文件明示「測試／文件出處，不是執行期限制」。 |
| `package.json` | `0.2.3`；移除 `sync:skills`／`check:skills`。 |
| `scripts/check-manifest.mjs` | 反向斷言：bundle patch **不得**宣告 `binaryDownload: true`。 |
| `scripts/check-pack.mjs` | 必要檔案改為 discovery/gate/config-migration；禁止 `lib/binary/{archive,checksums,download,manager,platform}.js` 與 `skills/**`（除 `skills/basemind/SKILL.md`）。 |
| `.github/workflows/ci.yml` | 移除 `check:skills` 步驟。 |
| `.github/workflows/release.yml` | 移除 `managed-gate` job 與 `needs`。 |
| `.github/workflows/compat.yml` | 更新註解，移除 managed workflow 引用。 |
| `README.md`／`README.zh.md` | 全面改寫為 v0.2.3 行為。 |
| `CHANGELOG.md` | 新增 `[0.2.3]`，明示破壞性行為變更。 |
| `docs/upstream-sync.md` | 改寫升版清單（無 skills sync、無 managed 安裝）。 |

### 移除

- `lib/binary/manager.js`（1190 行）、`archive.js`、`checksums.js`、`download.js`、
  `platform.js`。
- `.github/workflows/managed-binary.yml`。
- `scripts/sync-basemind-skills.mjs`、`skills/.dsh-adapt.json`、`skills/UPSTREAM.json`、
  `skills/LICENSE-basemind.txt`，以及 10 個官方 skills 目錄。
- 對應測試：`test/binary-manager.test.mjs`、`binary-download`、`binary-archive`、
  `binary-checksums`、`binary-concurrency`、`binary-install-layout`、`binary-platform`、
  `integration-managed`、`upstream`。
- `fixtures/fake-managed-select.mjs`、`fixtures/managed-real-select.mjs`。

## 3. 測試

環境：Windows x64、Node **v24.20.0**、npm 11.19.0、Volta 2.0.2。

| 命令 | 結果 |
| --- | --- |
| 基線 `npm run verify`（修改前） | PASS — tests 527 / pass 507 / fail 0 / skipped 20 |
| `npm run verify`（最終，含 review 修復） | **PASS** — tests 382 / pass 372 / fail 0 / skipped 10 |
| `node --test test/integration.test.mjs test/integration-legacy.test.mjs`（`BASEMIND_BIN` = 真實 0.34.0） | **9/9 PASS** — handshake、per-root routing、resources list/read、真實 tool call、close 終止、symbol read、`invalid_argument`、JSON-RPC -32602，legacy smoke 亦通過 |
| `npm test`（PATH 上的真實 BaseMind 0.34.0 可用時） | **PASS** — tests 382 / pass 381 / fail 0 / skipped 1（只剩 Dashboard opt-in gate） |
| `node --test test/integration-dashboard.test.mjs` | SKIP（opt-in gate，未設 `BASEMIND_DASHBOARD_INTEGRATION`） |
| `npm run check:pack` | PASS（tarball 內容符合新契約） |

10 個 skip（在沒有 `basemind` 的機器上）全部是「需要外部真實 BaseMind」的 opt-in
gate，不是被掩蓋的失敗；PATH 上有 0.34.0 時只剩 1 個 skip。

### T01–T18 狀態

| ID | 狀態 | 證據 |
| --- | --- | --- |
| T01 command/ENV/PATH | **PASS** | `test/binary-discovery.test.mjs`（三來源優先序、單一絕對路徑、併發共用一次探測） |
| T02 顯式無效/缺失/舊 cache | **PASS** | 同上：不 fallback、不探測舊 cache、symlink 無法繞過、舊 cache 存在時 PATH 勝出且無寫入 |
| T03 同 major 不同版本／舊 fixture | **PASS** | 0.35.0 允許、0.34.0 真實整合、fixtures 未被硬編碼 |
| T04 未批准 major／批准／重啟 | **PASS**（實機） | 受控 shim 只把 `--version` 回報成 `basemind 1.0.0`，其餘轉給真實 0.34.0。未批准：`binary.ready:false`、`major:1`、`approvedMajor:0`、`hint:approve-major`、**relay 0**、index unknown、doctor 0 項。設定 `approvedMajor: 1` 重啟後：`ready:true`、`major:1`、`approvedMajor:1`、**relay 1**（vue3-demo）、index ready、doctor 8 項 |
| T05 舊配置升級／重複遷移／失敗 | **PASS**（實機） | 2026-11-30 於 DSH_TEST Desktop：測試 row 加入 `binaryDownload`／`binaryPolicy` → `restart-test.ps1` → profile patch 被官方 editor 重寫（mtime 18:17:50），兩個退役欄位移除，`command`／`env` 與其餘 4 個 row 完整保留；模組層另覆蓋 clean／migrated／idempotent／unavailable／failed／未知欄位 |
| T06 首輪／慢啟動／逾時 | **PARTIAL** | index 測試覆蓋等待、逾時、late directory、暫時失敗可重試；真實 Agent 首輪 **NOT RUN** |
| T07 真實 Agent 調用工具 | **BLOCKED** | 測試 profile 的 credentials store 有 `DEEPSEEK_API_KEY` ref，但 Desktop 只暴露視窗橋接；無人值守無法建立並送出 session |
| T08 多 session A/B + cd | **PARTIAL** | workspace-pool 與 routing 單元測試 PASS（含 Windows 大小寫鍵）；真實兩 repo **BLOCKED**（同 T07） |
| T09 resources/structuredContent | **PASS** | 真實 0.34.0 的 resources list/read；index 測試的 structuredContent envelope |
| T10 CLI 白名單／惡意 argv／逾時 | **PASS** | `test/cli-tool.test.mjs` |
| T11 四頁 + 真實掃描 | **PASS**（資料面與掃描） | 實機：`/workspaces` 200、`/overview` 200（vue3-demo，4 files，javascript/vue）、`/diagnostics` 200（binary ready、relay 1、doctor 8 項）；POST `/scan` → 202 排隊，輪詢到 `completed`（incremental、scope `README.md`、scanned 1、elapsed 51 ms），歷史 10 筆。UI 互動（按鈕、頁籤切換）未以滑鼠操作，屬 **NOT RUN** |
| T12 部分接口缺失/異常 | **PASS**（單元 + 實機路由） | 未知值為 `null`、單一頁面失敗不阻斷其他；實機 diagnostics 在 binary 不可用時回局部降級 payload，Overview 503 帶原因與下一步 |
| T13 崩潰／恢復／停用 | **PARTIAL** | relay close 恢復 x2、shutdown 順序、route 先於 relay dispose、unload 終止自身 relay；真實程序崩潰／卸載未演練 |
| T14 更新 BaseMind 後重啟 | **PASS**（重啟重新發現） | 同一個測試 profile 在 `bin/basemind.exe`（0.34.0）與 `shim\pm-major1.cmd`（1.0.0）之間切換並重啟：每次 `/diagnostics` 都反映新的 path／version／major，relay 依閘門結果啟動或拒絕；沒有運行中熱切換 |
| T15 最新穩定版 + rc.5 全功能 | **PARTIAL** | 以 0.34.0（本輪驗證基準）在 rc.5 上跑通 MCP relay、doctor、真實 scan 與 Dashboard 資料；未查證 0.34.0 是否為官方最新穩定版，Agent 對話未驗證 |
| T16 缺失 Binary 的真實 Desktop | **PASS**（載入與 fail-open） | 實機：`command` 指向不存在路徑 → Desktop 正常啟動、`/workspaces` 200、`/diagnostics` 400 missing-workspace、插件未阻斷 Host；「status 顯示原因」需 session，未驗證 |
| T17 verify / pack / CI | **PASS** | 本機 check／pack（35 files）／test 全綠；main CI 兩個 matrix job 綠（§9） |
| T18 既有資料保護 | **PASS**（設計 + 單元 + 實機） | 無刪除程式碼；正式 DSH 未被觸碰；舊 managed cache 仍在磁碟；測試 profile 只改 `dsh-basemind` row，其餘 4 個 row 與 `BASEMIND_*` 隔離路徑保留 |

## 4. 性能

Plan 要求的交錯性能對照（10 cold start / 20 warm RTT / 10 Agent 任務）**NOT RUN**，
原因同 §1。

可提供的替代量測（同一台機器、同一顆真實 0.34.0）：

| 量測 | 樣本 | 結果 |
| --- | --- | --- |
| `<exe> --version` 單次探測 | 10 | min 16.1 ms / median **17.1 ms** / max 19.6 ms |

意義：v0.2.3 每個 process 只探測一次，之後快取；舊版在 managed install 首次啟動需
13.5–55.7 s 下載 75–102 MB，且每次選版都可能掃描目錄與 checksums。新路徑的固定成本
是「一次約 17 ms 的子程序」，且沒有常駐服務、沒有版本輪詢、沒有逐工具探測。

**不能**由此推論 Agent turn 或 tool RTT 等價；那需要真實模型 session。

## 5. 安全、資料與配置遷移證據

- **無新增網路行為**：`lib/binary/discovery.js` 沒有 `fetch`/HTTP；`check:pack` 不再
  要求任何下載模組；`test/binary-discovery` 斷言舊 cache 存在時不寫入任何檔案。
- **移除安裝面**：archive/checksums/download/manager/platform 五個模組刪除，
  `check-manifest` 反向斷言 bundle patch 不得再開下載。
- **舊 cache 唯讀**：不遍歷、不執行、不刪除；顯式路徑指進去（含 symlink）會被拒絕並
  給出遷移提示。實機上 `$DSH_HOME/cache/dsh-basemind-plugin/managed-binaries/0.34.0/`
  仍完整存在（未被本輪觸碰）。
- **配置遷移**：只移除 5 個已知退役欄位；透過 `ctx.configEditor.edit()`，該 API 會
  驗證候選、加 profile lock、原子替換、reconcile 失敗時還原原檔。無法取得 editor 或
  row 時不改檔並回報原因。
- **major 閘門 fail-closed**：版本無法解析、`approvedMajor` 非非負整數時一律退回 0；
  未批准 major 時不啟動 relay／CLI／Dashboard 掃描，DSH 原生功能不受影響。
- **Dashboard**：route fence、固定 argv、workspace id、scope 校驗皆未變更；未知資料仍為
  `null`，不加 `0`。

### 剩餘風險（P0–P3）

- **P0**：無已知項。
- **P1**：真實 Desktop/Agent 路徑未驗收（T04/T07/T14–T16）。單元與整合測試覆蓋了
  決策與協議，但 Cordis 的 `configEditor` 實例、真實 session 的 `agent/created` 流程、
  Dashboard 在真實 Web server 上的行為仍只有單元層證據。
- **P2**：
  - 舊版仍寫死 `skills/**` 的 `-text` attribute；該目錄現在只剩一個檔案，attribute
    保留無害但已非必要，未在本輪刪除（避免擴大到 pack/CI 契約）。
  - `resolveDshHome` 仍被 Dashboard 歷史使用；`$DSH_HOME` 的解析語意未變。
  - `lib/executable.js` 的 `readVersion` 仍存在但已無呼叫者（v0.2.2 遺留），未刪除以
    縮小本輪範圍。
- **P3**：README/CHANGELOG 的「0.34.0 已驗證」僅指 MCP 契約整合測試；不代表 Agent 品質。

## 6. 未完成與後續

1. 在具備模型憑證的 DSH_TEST 實例完成 T04、T07、T11–T16，並依 Plan §9 的性能協定
   重做 10/20/10 對照。
2. 真實 profile 的配置遷移（T05）建議在一個可丟棄的測試 profile 上實跑一次，確認
   `configEditor.edit` 對 bundle-inserted row 的可尋址性（本輪只用測試替身驗證）。
3. 人工審查後手動 commit；本輪未 stage、未 commit、未 push、未 publish。

## 7. 人工審核清單

- `git status --short` 與 `git diff`：確認 88 個 staged 檔案＋本輪 fix 的範圍符合本報告。
- 注意：88 個項目由使用者手動 stage；本輪 Agent 未執行 `git add`、`commit`、`push`。
- `cordis.patch.yml`：確認不再宣告 `binaryDownload`，且 `approvedMajor` 說明可接受。
- `lib/config-migration.js`：確認「以官方交易代替額外備份檔」的取捨可接受。
- `lib/upstream.js`：確認保留為出處記錄（非執行期限制）符合預期。
- 已刪除的測試與 workflow：確認沒有仍需保留的專屬覆蓋。

## 8. Code review 修復（2026-11-30 review）

來源：[2026-11-30-basemind-decoupling-v0.2.3-review.md](./2026-11-30-basemind-decoupling-v0.2.3-review.md)
（0 Critical、7 Important）。全部 7 項經程式證據複核後修復，每項先寫失敗測試再修：

| ID | 修復 | 回歸測試 |
| --- | --- | --- |
| I1 | `managedRoot` 也做 canonicalize；lexical 與 canonical 四種組合都比對 | `test/binary-discovery.test.mjs` —「a DSH_HOME symlink cannot bypass…」 |
| I2 | 只有成功與穩定失敗才快取；timeout／spawn-failed 等暫時失敗下次重試；`ensureStatus` 對失敗的 selection 先 `redetect()` 再重探（等於手動重新檢測入口） | 「a transient probe failure is retried…」「a transient spawn failure is retried too」「ensureStatus retries a failed selection…」「a stable failure is cached…」 |
| I3 | 失敗的 selection 也寫入 `state.selection`；Diagnostics 在 binary 不可用時改為局部降級 payload（不跑 CLI、不造假檢查）；`binarySummary` 帶 `hint`／`installUrl`；Overview 的 503 訊息帶原因與下一步 | `test/dashboard-service.test.mjs` —「Diagnostics still explains a missing binary…」「Diagnostics names an unapproved major…」 |
| I4 | probe 失敗一律附上截斷後的底層診斷（含 `.cmd` wrapper 的可操作訊息） | 「an explicit .cmd launcher that cannot be wrapped reports the actionable reason」 |
| I5 | `statusReport` 新增 migration 欄位與指引；`index.js` 保存並傳入結果；README／CHANGELOG 的承諾現在成立 | `test/status.test.mjs` —「a failed config migration is reported…」「a successful migration is summarised…」 |
| I6 | AGENTS.md §5／§8／§9.3 改寫為 discovery／gate／config-migration 契約與新驗證命令；移除 managed binary、skills sync、`autoProvision` | 文件核對（`grep` 無殘留命令） |
| I7 | skills 只有實際註冊成功才顯示 enabled | 「skills are only enabled when they were actually registered」 |

另外處理 review §4 的文件缺口：README（兩語言）明說「寫了 `command` 就算顯式（含
`basemind`）」、「`BASEMIND_BIN` 只讀 process 環境」、「暫時失敗可重試、已選取後替換需
重啟」。

### 8.1 Scoped re-review 的兩個未結項（2026-11-30 第二輪）

| 項 | 修復 | 回歸測試 |
| --- | --- | --- |
| I5 殘留：`configEditor` 不存在時完全沒有 status 回報 | `scheduleConfigMigration` 在 editor 缺席且 raw config 仍有退役欄位時設定 `state.migration = { ok:false, status:'unavailable', reason }`；乾淨設定的情況仍不顯示（避免誤報） | `test/index.test.mjs` —「retired fields are reported as unavailable when no config editor exists」「a clean config reports no migration problem when no editor exists」 |
| 新 Important 回歸：暫時失敗後 `/basemind-status` 遺失原因 | `ensureStatus` 保留本次 `select()` 的回傳值，以 `snapshotOf(result)` 呈現（不寫快取）；timeout 未回傳值時才顯示「尚未選取」 | `test/binary-discovery.test.mjs` —「ensureStatus reports the transient failure it just observed」「ensureStatus still reports a stable failure」 |

同時處理 re-review 的三個 minor：I1 測試改用真實 Windows junction + 生產 `canonicalizePath`
（不再注入 stub，也不再依賴 `t.skip()`）；`status.js` 的 JSDoc 補齊 `skills`／`migration`；
移除 `statusReport` 未使用的 `selection` 參數。`dashboard-service` 的測試名稱改為與其斷言
一致（Overview 503 才帶批准步驟）。

仍未處理（非阻塞，記錄）：Dashboard 的 `installUrl` 以純文字顯示而非可點連結；
`.cmd` probe 失敗仍給 `install` hint（真正修法已寫在原因訊息中）；I3 的 index 層
「失敗也寫入 `state.selection`」只有 service 層覆蓋，沒有 index 層測試。

驗證：`npm run verify` PASS（tests 382／pass 372／fail 0／skipped 10）；真實 BaseMind
0.34.0 外部 binary integration 9/9 PASS。

## 9. v0.2.3 發布記錄（2026-11-30）

使用者於本次定時任務明確授權：commit、push origin main、以及在 main CI 綠後推送
annotated tag `v0.2.3`（由 release workflow 執行 npm publish 與 GitHub Release）。
除此之外未建立其他 tag、未手動 publish、未改 secrets、未刪除或移動既定 tag。

### 推送

| 項目 | 值 |
| --- | --- |
| 既有 commit（使用者建立，未 amend） | `b292616` refactor(binary): 移除安装器角色改用本机探索与主版本閘门 |
| 本輪修正 commit | `9746867` fix(test): 跨平台辨識 relay argv 並回填 v0.2.3 驗收文件 |
| origin/main | `9746867`（兩次 push 均為 fast-forward） |

### main CI

| run | SHA | 結果 |
| --- | --- | --- |
| [46401454619](https://github.com/zengjunlin2022/dsh-basemind-plugin/actions/runs/46401454619) | `9746867` | **success** — `test (ubuntu-latest, node 24.20.0)`、`test (windows-latest, node 24.20.0)` 皆綠 |
| 46398154582 | `b292616` | failure — ubuntu 的兩個 F1 測試因 `trackRelays` 只認 Windows cmd payload；已由 `9746867` 修復（新增 `isRelayArgv()` 與四種 argv 形狀的單元測試） |

### Tag 與 release

| 項目 | 值 |
| --- | --- |
| annotated tag | `v0.2.3` → `9746867`（`git tag -a`，只推 `refs/tags/v0.2.3`，未用 `--tags`／`--force`） |
| Release run | [46402036797](https://github.com/zengjunlin2022/dsh-basemind-plugin/actions/runs/46402036797) — **success** |
| npm | `dsh-basemind-plugin@0.2.3` 已發佈；`dist-tags.latest = 0.2.3`；tarball `https://registry.npmjs.org/dsh-basemind-plugin/-/dsh-basemind-plugin-0.2.3.tgz` |
| GitHub Release | https://github.com/zengjunlin2022/dsh-basemind-plugin/releases/tag/v0.2.3 — 含 `dsh-basemind-plugin-0.2.3.tgz` 與 `SHA256SUMS.txt` |

註記：npm 發佈後 registry 邊緣約 4 分鐘才回 200，workflow 內建的 60 秒驗證窗因此
印出 warning（publish 本身成功、含 provenance）；本機 `npm` 指向 `registry.npmmirror.com`，
所以本機 `npm view` 會落後，驗證一律以 `registry.npmjs.org` 為準。

### 真機驗收環境

- DSH_TEST Desktop 0.2.2-rc.5，測試 profile 以 `link:` 指向本 repo（0.2.3）。
- BaseMind 0.34.0 完整安裝樹複製到 `D:\02_zengjunlin\DSH_TEST\basemind\bin\`（與
  `BASEMIND_DATA_HOME` 同磁碟，避免 comms daemon 跨磁碟 lock 失敗），測試 row 以
  `command` 指向它；`BASEMIND_DATA_HOME`／`BASEMIND_COMMS_DIR` 維持隔離。
- T04 使用受控 shim `DSH_TEST\basemind\shim\pm-major1.cmd`（只改寫 `--version`，
  其餘轉給真實 binary），未提交進 repo。
- 原始 profile 備份：`desktop-home/profiles/desktop/cordis.patch.yml.bak-20261130T181500`；
  收尾後 row 保留 `command`（指向 D: 的 0.34.0），移除 `approvedMajor` 與 shim。

### 剩餘風險

- T06／T07／T08 與性能 10／20／10 未驗證（無人值守無法建立模型對話 session）。
- T15 只證明 0.34.0 在 rc.5 上可用，未查證是否為官方最新穩定版。
- T11 的 UI 互動（點擊頁籤／按鈕）以 HTTP 路由與資料驗證代替，未實際操作滑鼠。
