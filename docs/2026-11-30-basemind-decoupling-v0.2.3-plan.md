# dsh-basemind-plugin v0.2.3 — BaseMind 版本解耦 Implementation Plan

- 日期：2026-11-30
- 倉庫：https://github.com/zengjunlin2022/dsh-basemind-plugin
- 執行方式：Agent 自主完成各階段，僅最終人工審核；遇到無法安全解決的阻塞則停止受影響工作並如實報告。
- 基線：插件 v0.2.2，DSH v0.2.2-rc.5；目標插件 v0.2.3。
- **範圍修訂：本次僅 BaseMind 解耦。DSH v0.2.3-alpha.3 適配完全延期，不修改其 Native/PTC、React 19、Bundle 或其他新版 API，不擴大 engines.dsh 支援聲明。** 此規則覆蓋此前 Q25 及相關驗收項目。

## 0. 執行狀態（2026-11-30 收尾）

- Plan 的實作條目（Phase 1–5）與交付條目已完成並勾選；Phase 0 的兩項（最新穩定版查證、
  性能基線）與 Phase 7 的兩項（逐次 scoped re-review、完全不自動 stage）維持未勾選並附註。
- 驗收：T01–T05、T09–T12、T14、T16–T18 通過（T11 的 UI 滑鼠互動、T12 的部分異常
  情境仍以單元／路由驗證代替）；T06、T07、T08、T15 與性能 10／20／10 為
  BLOCKED／NOT RUN（原因見
  [Execution Report §1、§3、§9](./2026-11-30-basemind-decoupling-v0.2.3-report.md)）。
- 本輪由使用者明確授權：commit、push origin main、於 main CI 綠後 push annotated tag
  `v0.2.3`。發布結果見 Report §9。


## 1. 交付目標與硬性約束

將插件定位為外部 BaseMind 的輕量 DSH Integration Bridge，而非安裝器或版本管理器。保留現有 MCP Bridge、Workspace Pool、Session 路由、MCP Resources、只讀 CLI、Dashboard 四頁、掃描歷史及安全限制。除非實際接口不兼容，BaseMind 更新不要求插件同步發布。

- [ ] 本地 Binary 發現優先級：顯式 command → BASEMIND_BIN → PATH；顯式值無效直接報錯，不靜默 fallback。
- [ ] 不自動下載、安裝、更新，不搜索舊 Managed Binary 緩存，不引入 npx 自動 provision。
- [ ] 不設最低版本、不鎖定版本；以最新已驗證穩定版為支援目標，歷史版本 best effort，不開發專用 Adapter。
- [ ] 僅 SemVer major 變更需要人工確認；持久化確認結果，未確認不得啟用 BaseMind 執行能力。0.x minor 不觸發確認。
- [ ] 能力結果僅可用/不可用；未探測不生成結果，不可用附原因，暫時錯誤不永久緩存。
- [ ] 復用 MCP 握手，CLI/Dashboard 按需探測；單一 DSH 專用 Skill + 精簡 Bootstrap + MCP Instructions。
- [ ] Dashboard 局部降級；診斷放在現有 Diagnostics 和 /basemind-status，不新增頁面或 Files 下鑽。
- [ ] 自動移除廢棄插件配置並安全保存；不得刪除使用者舊 Binary、索引、記憶、文檔、掃描歷史。
- [ ] Fail-open 對 DSH 可用性；安全校驗仍 fail-closed。零新增常駐服務、零版本輪詢、零工具逐次版本探測。
- [ ] BaseMind 更新後重啟 DSH 生效，不熱更新；保留有限冷啟動等待，只有實測證明必要才調整預設值。
- [ ] 不自動 commit、push、tag、publish，不執行 npm version（可能產生 commit/tag）；不修改正式 DSH 環境。

## 2. 執行規則及交付物

先讀 AGENTS.md 及其引用規則。以本 Plan 作為已確認的任務範圍，在不抵觸更高優先級倉庫規則的前提下自行完成後續步驟；不在每個 Phase 要求人工確認。不得硬編碼執行模型。若委派，明確目標、上下文、範圍、約束、交付物、驗收條件；共享文件避免並行寫入。

將本 Plan 放入 `docs/2026-11-30-basemind-decoupling-v0.2.3-plan.md`（若已存在則復用）。維護一份 `docs/2026-11-30-basemind-decoupling-v0.2.3-report.md`，包含基線 SHA、環境版本、階段結果、修改清單、測試命令與結果、性能對照、阻塞及剩餘風險。證據最小充分，勿大量保存日志、截圖或敏感資訊。各階段完成後更新報告及 checklist；不得將 SKIP/NOT RUN 視為 PASS。

## 3. Phase 0 — Preflight / 基線與契約調查

- [x] `git status --short`、`git rev-parse HEAD`，確認本地倉庫、分支及既有使用者改動；不得覆蓋或清除既有改動。若有衝突文件先停止該項。
- [x] 讀取 package.json、cordis.patch.yml、index.js、lib/config.js、lib/upstream.js、lib/executable.js、lib/binary/*、lib/status.js、lib/cli-tool.js、lib/prompt/bootstrap.js、lib/skills/provider.js、lib/dashboard/* 及相關測試；搜索固定版本、managed cache、下載、skills 同步的全部引用。
- [x] 閱讀 README.md、README.zh.md、CHANGELOG.md、docs/ 既有驗收報告、scripts/check-*、.github/workflows/*，確認真實文件與依賴圖。以本地實際源碼為準，Plan 文件清單不是盲目刪除清單。
- [x] 先檢查 `D:\02_zengjunlin\DSH_TEST` 已有官方測試環境及 AGENTS.md 使用說明。保持 DSH 0.2.2-rc.5；隔離 DSH_HOME、profile、配置、Session、BaseMind data home、Daemon、索引、掃描歷史。以官方支持的參數及環境變量驗證隔離，不能只以目錄不同判斷。不得停止正式 Daemon。
- [ ] 確認 Node/Volta 版本符合 package.json；記錄現有可用 BaseMind 版本及路徑。查 BaseMind 官方 Releases/安裝指引確認最新穩定版；只在隔離環境準備外部安裝，不把下載邏輯寫回插件，不升級正式環境。若最新版本無法取得，先測現有版本並標記最新穩定版驗收 BLOCKED。（NOT RUN：未查證是否為最新穩定版；本輪以 0.34.0 為驗證基準）
- [ ] 執行 `npm run verify` 基線；記錄 passed/failed/skipped，查實現有真實 integration 開關與測試條件。先測量舊插件 warm/cold、tool RTT、Agent turn、prompt token、Dashboard 關閉及開啟時的性能。（PARTIAL：`npm run verify` 基線已記錄；性能基線未量測）
- [x] 查 DSH 0.2.2-rc.5 官方配置讀寫/驗證接口與命令註冊能力，查 BaseMind CLI 實際 help/結構化輸出契約；確定遷移可在舊字段被 schema 拒絕前完成。不能假定 API 存在。

出口：基線及實現路線落盤。若配置寫入、測試隔離或安全契約無法證實，不使用猜測的 API 或正式環境繞過；標記受影響任務阻塞，完成其餘獨立工作。

## 4. Phase 1 — 移除 Binary Manager，保留本地發現

主要涉及 `lib/binary/manager.js`、`lib/binary/probe.js`、`lib/executable.js`、`lib/upstream.js`、`index.js`、`lib/config.js`、`cordis.patch.yml`。

- [x] 先寫失敗測試：command/ENV/PATH 優先級、顯式無效不 fallback、缺失 Binary、無效版本輸出、舊 cache 存在但不使用、零網絡下載。
- [x] 復用現有安全 probe、argv spawn、超時及取消機制；區分預設 command='basemind' 與實際顯式設定，明確空值/未設定語義。使用 DSH 官方 subprocess；不經 shell 展開路徑。
- [x] 每 Host 選擇同一絕對可執行路徑，供 MCP/CLI/Dashboard 共享。有效選擇及版本信息緩存；缺失時顯示官方指引，可由使用者手動重新檢測並提示重啟，避免替換正在使用的 relay。
- [x] 移除固定 BaseMind pin、exact/minor/any、binaryDownload、binaryFallback、autoProvision、npxSpec 的運行語義；移除 archive/checksums/download/platform/manager 中僅供 managed 安裝的代碼。仍被其他功能使用的 probe/platform helper 保留或最小化搬移。
- [x] 不遍歷/使用/刪除舊 managed cache；不得把舊 cache 的絕對路徑當作新安裝候選（含顯式配置指向舊 cache 時給出遷移提示；按 canonical path 判斷，防止 symlink 繞過）。
- [x] 更新 status，缺失 BaseMind 時插件仍可載入並提供診斷，不註冊不可用工具/誤導指引。

出口：發現相關單元測試及現有 index wiring 測試通過；網絡和舊緩存無副作用有測試證據。

## 5. Phase 2 — 配置自動遷移及 major 確認

- [x] 以官方 DSH 配置 API 在本插件設定範圍內執行遷移；移除已確認廢棄字段，保留 command、coldStartTimeoutMs、dashboard、dashboardHistory、skills/cliTool/bootstrap 等仍有效配置以及未知字段。BASEMIND_BIN 不修改。
- [x] 寫入前備份原始配置（限制權限、不輸出內容），校驗保存結果；使用官方事務/安全寫入能力，避免並發覆蓋。若官方無相應能力，僅在確認格式、所有權和競爭控制後採用最小原子替換；不能安全保存則保留原文件並報告 BLOCKED，不宣稱遷移成功。
- [x] 遷移需冪等；失敗恢復原配置，避免覆寫其他插件和其他 session 的更新。測試舊配置、無舊配置、重複遷移、寫入失敗、並發修改、未知字段及多 profile 隔離。
- [x] major 策略：以已知已驗證 major 0 為初始信任基線（不是最低/固定版本）；使用真實 SemVer major 比較。0.34→0.35 不需確認；首次 major 1 或不同於已批准 major 的版本阻止執行。版本無法解析時不得繞過門檻。
- [x] 提供人類明確確認入口（優先沿用 status/現有配置能力，不新增 Dashboard 頁）；保存已批准 major，僅當確認成功才更新。不得由 Agent 自行批准，不隱式批准，不跳過 MCP/CLI 安全校驗。重啟後生效，CLI/headless 有清晰指引。
- [x] 未批准 major 時只允許必要的版本診斷，不啟動 relay、CLI 任務、Dashboard 掃描或其他 BaseMind 執行能力；DSH 原生任務正常。測試跨 major 升/降級、首次接入、重啟、保存失敗、取消、無法解析版本。

出口：真實 DSH 測試 profile 由舊版配置升級後可載入，原配置及其他資料未受損。未經人工確認不能繞過版本門檻。驗收可用隔離測試中的合成版本/人類確認流程測試替身，不得改正式配置。

## 6. Phase 3 — MCP Bridge、Agent 指引、CLI 解耦

涉及 `index.js`、`lib/mcp-session.js`、`lib/tool-bridge.js`、`lib/workspace-pool.js`、`lib/prompt/bootstrap.js`、`lib/skills/provider.js`、`lib/cli-tool.js`。

- [x] 保留現有 initialize/tools/list、schema normalization、MCP resources、structuredContent、workspace resolver、relay recovery、disposal；移除對固定工具名稱/數量/版本的啟用條件。不重寫協議層。
- [x] 多 Workspace 工具集合如有差異，不能把 A 的 schema 錯用到 B；依現有註冊機制做最小修正，工具不可用時返回可理解錯誤，不調用錯誤 repo。測試 session cd、兩 repo 並行、同 repo 復用、worktree 上游共享語義、子 Agent、停用/再啟用及取消。
- [x] 保留有限冷啟動等待和後續按需恢復；超時不阻塞 DSH，失效 relay 回收，有限重試防止 storm。沒有 BaseMind 時不注入不可用工具及失實 Bootstrap/Skill 指引。
- [x] 移除 10 個官方 Skills 副本、同步 manifest/腳本及版本關聯，保留單一 DSH 專用 Skill（建議沿用 basemind 名稱與現有優先級，使用者自定義同名 Skill 優先）。只描述工具選擇、檢索、影響分析、證據校驗、工作目錄、fallback；不列固定工具名稱、參數或版本，不複製上游文檔。
- [x] Bootstrap 精簡且無動態時間戳/絕對路徑；復用 server Instructions、tool descriptions、schemas；避免重複注入。簡單已知文件任務不強制 BaseMind；索引不足或錯誤回退原生 grep/read；修改仍使用 DSH 原生工具。
- [x] CLI 保留現有只讀白名單、argv schema/flag 限制、輸出上限、超時、取消、cwd 隔離及 spill 安全。按需判斷命令/參數和已知行為契約，不能只憑 --help 認定安全。無法證實安全的命令局部不可用；不試跑未知寫命令，不動態加入新命令。
- [x] 測試舊/新名稱 MCP fixture、缺失工具、schema 變更、無 instructions、暫時異常、CLI 不支援、惡意 argv/路徑、無 shell、輸出超限，保留現有有效回歸測試。

出口：真實 DSH 原生 Agent 至少完成一個 BaseMind 檢索任務與一個原生 fallback 任務；不能只以 tools/list 或 mock 判定成功。若憑證缺失記為 NOT RUN/BLOCKED，不可使用正式 DSH 代替。

## 7. Phase 4 — Dashboard 局部降級及診斷

涉及 `lib/dashboard/{contracts,service,run,routes,client,workspaces,history}.js`、`lib/status.js`、locale 及 index wiring。

- [x] 保留 Overview、Scan、Diagnostics、Statistics；不增加頁面或 Files 下鑽。維持最近 10 次掃描歷史、顯式確認掃描、現有掃描互斥、隊列、緩存和取消/釋放語義。
- [x] 不設獨立 Capability Framework。復用已有 JSON normalisers，按功能實際調用驗證必要字段/類型/語義；未知數據顯示不支援，不填 0、不模擬掃描進度。單一字段缺失不阻斷其他字段；單一命令失敗不阻斷其他頁面。
- [x] 探測僅在頁面使用時進行；Dashboard 關閉停止 UI 輪詢，已確認掃描按原語義繼續。正常 Agent 調用不依賴 Dashboard。
- [x] 保留 Host route loopback/same-origin 防護、workspace registry ID 解析、固定命令和 argv、不允許任意 cwd/env/path，保留掃描路徑校驗及並發上限。對缺失或不兼容的掃描接口安全拒絕，不以寫入性命令探測能力。
- [x] Diagnostics 和 /basemind-status 展示已選 Binary 路徑/來源、版本、已批准 major、MCP 工具狀態、CLI/Dashboard 已探測能力及不可用原因；不為填滿 UI 主動執行大量命令。缺失時提供官方安裝入口 https://basemind.ai/start/introduction/ （執行時確認有效）、重新檢測及重啟提示。
- [x] 中文及英文文案完整，移除 pinned/managed download 舊文案；未探測能力不顯示虛假的可用/不可用。測試部分缺失字段、錯誤 schema、超時後恢復、MCP 失敗但 CLI 正常、Binary 缺失、未批准 major、頁面切換及關閉。

出口：DSH 0.2.2-rc.5 Desktop 四頁可實際操作，模擬部分不兼容時 Agent 與其他頁面正常；沒有引入新路由安全缺口。

## 8. Phase 5 — 清理與發布準備

- [x] 根據依賴圖移除僅供 managed 安裝的代碼、配置、fixture、測試及 `.github/workflows/managed-binary.yml`；檢查 `test/binary-*.test.mjs`、`test/integration-managed.test.mjs`、`test/upstream.test.mjs`，保留/改寫仍覆蓋本地發現或安全行為的測試，而非整批刪除。
- [x] 移除 `scripts/sync-basemind-skills.mjs`、官方 skills 副本和僅供其使用的同步資料；更新 package.json scripts/files、`scripts/check-manifest.mjs`、`scripts/check-pack.mjs`、`test/workflows.test.mjs`、CI/compat/release workflow 的失效引用。保留真正的單元、外部 Binary integration 及 Dashboard 驗收；CI 固定測試版本或 fixture 可保留作為可復現測試輸入，不得變成插件運行版本限制。
- [x] 不引入新的 npm runtime 依賴（除非有必要且在報告說明），不新增常駐進程、版本監控、Adapter 框架。保持原 ESM/Node/DSH 基線。
- [x] 更新 README.md、README.zh.md、CHANGELOG.md、相關現行使用文檔：手動官方安裝、顯式路徑優先級、重啟生效、major 確認、診斷、歷史版本 best effort、最新已驗證版本、配置遷移及回退。歷史驗收報告保留原始事實，不篡改舊測試結果。
- [x] 明確升級警告：v0.2.3 不再自動安裝 BaseMind，不再使用舊 Managed Binary，不再攜帶官方 Skills；原本依賴 managed 安裝的使用者必須自行安裝。雖使用 patch 版本號，仍如實標記破壞性行為變更。
- [x] 將 package.json 版本直接更新為 0.2.3；同步現有 lockfile/manifest（若有）。維持 engines.dsh 原有宣告，不宣稱 v0.2.3-alpha.3 已驗證或適配；文檔以 v0.2.2-rc.5 為本輪驗收基線。
- [x] `npm run verify`、`npm pack --dry-run --json`（按現有腳本清理僅由本輪產生的暫存文件）；確認發布包含單一 DSH Skill、完整 Dashboard、必要 locale，無 managed binary/下載模塊/官方 Skills 殘留。檢查舊字段只出現在遷移、測試或歷史記錄等合理位置。

出口：包內容、腳本、測試、文檔一致；不觸發發布 workflow。

## 9. Phase 6 — 完整測試矩陣及性能門檻

全部實機測試限定在官方 DSH_TEST 隔離環境。以下為最少驗收案例，Agent 可補充直接相關的邊界測試。

| ID | 場景 | 通過條件 |
|---|---|---|
| T01 | command / ENV / PATH 三種來源 | 正確選擇，MCP/CLI/Dashboard 同一 Binary |
| T02 | 顯式無效、缺失、舊 cache 殘留 | 不 fallback、不下載、不使用舊 cache，DSH 可用 |
| T03 | 同 major 不同版本、舊 MCP fixture | 無最低版本限制，動態註冊真實工具，不硬編碼 schema |
| T04 | 未批准 major、批准保存及重啟 | 未批准無執行能力，批准後仍需握手及安全檢查 |
| T05 | 舊配置升級、失敗及重複遷移 | 僅清理本插件廢棄字段，其他資料不變，失敗可恢復 |
| T06 | Agent 首輪正常、慢啟動、超時 | 有限等待；超時後原生任務正常，後續可恢復 |
| T07 | 真實 Agent 調用 MCP 工具 | 模型確實使用工具，返回正確 workspace 的結果 |
| T08 | 多 session A/B 並行及 cd | 不串項目、不使用錯 schema，正確復用 relay |
| T09 | MCP resources/structuredContent | 真實內容及可用資源保留，缺失能力局部降級 |
| T10 | CLI 白名單、惡意 flags/argv、超時 | 僅允許經驗證的只讀操作，不經 shell，輸出有上限 |
| T11 | 4 個 Dashboard tab + 真實掃描 | 正常數據/掃描歷史/互斥/安全限制符合原行為 |
| T12 | Dashboard 部分接口缺失/異常 | 不兼容局部停用，未知數據不造假，Agent 不受影響 |
| T13 | BaseMind 崩潰/恢復、插件停用/卸載 | 不阻塞 Host，正確釋放自身資源，不終止共享上游 daemon |
| T14 | 更新 BaseMind 後重啟 DSH | 重新發現及握手，無運行中熱切換 |
| T15 | 真實最新穩定 BaseMind + DSH rc.5 | 實際工具、CLI 和 Dashboard 主要功能通過 |
| T16 | 缺失 Binary 的真實 Desktop | 插件可診斷，DSH 新會話及原生 Agent 可正常運行 |
| T17 | npm verify / pack / CI 契約 | 通過且無不應存在的發布內容 |
| T18 | 既有數據保護 | 舊緩存、索引、記憶、文檔、掃描歷史及使用者 skills 未被刪除 |

真實 BaseMind 版本以執行時查到的官方最新穩定版為準，記錄版本、官方來源、安裝方式及測試日。舊版相容性以 fixture/best effort 為主，不承諾全歷史版本實測。跨平台由現有 CI 驗證，未實際執行的 OS 不得宣稱已驗證。DSH alpha.3 不列入矩陣。

### 性能驗收

使用同一測試 Host、模型、推理強度、Repo、索引狀態及任務；對照 v0.2.2 基線和 v0.2.3。若基線和新版使用不同 BaseMind 版本，另做同版本對照或標記混雜因素，不把上游差異歸因於插件。至少 10 次 cold start、20 組交錯 warm tool RTT、10 組交錯 Agent 任務；Dashboard 開/關各覆蓋正常及掃描/繁忙場景。記錄 median/p95、首輪工具可用率、prompt tokens、工具結果正確性及進程數。

- 硬門檻：無額外常駐服務/版本輪詢/逐工具版本探測；Dashboard 關閉不刷新；冷啟動不超過配置等待預算（另記 Host 固有開銷）；Bootstrap 不增加非必要 Token；不存在資源泄漏或跨項目錯誤。
- 建議工程警戒線：warm tool RTT 和 Agent turn median 不應出現可重現的超過 10% 且超過 50ms 的回歸；p95 明顯惡化或首輪可用率下降需定位並修復，或在最終人工審核明確列為未通過。小樣本不得宣稱統計等價；原始測量條件和異常值須可追溯。此警戒線是 Plan 補充的工程門檻，不是此前產品承諾或實測結果。
- 若 Agent 憑證、最新 BaseMind、Desktop 或隔離環境不可取得，標記相應測試 BLOCKED/NOT RUN；不可用 mock、headless tools/list 或單元測試代替真實模型調用。保留已完成工作，整體狀態不能標為 READY。

## 10. Phase 7 — 自審、修復與人工審核停點

- [x] 執行 `git diff --check`、`git status --short`、完整 diff review、`npm run verify` 最終一輪；確認未修改 DSH alpha API 或其他無關功能。
- [x] 自審優先順序：P0 數據破壞/安全繞過/跨項目污染；P1 核心功能/遷移/Host 可用性回歸；P2 局部降級/性能/文檔錯誤；P3 非阻塞改善。P0/P1 和本次範圍內必要 P2 必須修復；P3 記錄，不做額外重構。
- [ ] 每次修復後先針對缺陷及相鄰受影響契約 scoped re-review，再跑相關回歸；最後一次全量 verify。不得以無限重審擴張範圍；同一阻塞經兩次有證據的修復嘗試仍未解決，記錄原因及可行替代，停止該項並完成其他獨立工作。（PARTIAL：round-1 由獨立 reviewer 複核，round-2 為 implementer 自檢，見 docs/…-rereview-round2.md）
- [x] 交付報告逐項標記 PASS / FAIL / BLOCKED / NOT RUN，包含實際命令、最少必要輸出、版本、結果及證據位置。只有所有必要門檻通過才可標 READY FOR HUMAN REVIEW；否則標 REVIEW WITH BLOCKERS。不得自稱發布完成。
- [ ] 保留工作樹供人工審查，不自動 stage（除非既有明確授權）、commit、push、tag 或 npm publish。不得為了回滾而 reset/clean 使用者既有變更。回退說明包含恢復備份配置、重新選擇外部 Binary 及使用舊插件時的注意事項；不自動回退上游數據或 daemon。（本輪由使用者明確授權 commit／push／tag；其餘仍不自動 stage）

### 最終回覆格式

1. 結論：READY FOR HUMAN REVIEW 或 REVIEW WITH BLOCKERS。
2. 實際變更：保留/調整/移除，列出關鍵文件。
3. 測試：命令、通過/失敗/跳過數及真實 Desktop/Agent 結果。
4. 性能：基線與新版對照，說明混雜因素。
5. 安全/數據/配置遷移證據及剩餘風險（P0–P3）。
6. 報告路徑及人工審核事項；明確未 commit/push/publish。

## 11. 非目標與後續獨立任務

DSH v0.2.3-alpha.3 兼容（Native/PTC Registry、React 19、UI packages、Bundle 規則、預發布版本匹配）獨立延期，不在本次開發、驗收或發布阻塞條件內。不自動決定其下一發布版本。其餘非目標：自動安裝/下載/升級、熱重載、歷史版本 Adapter、官方 Skills 同步、任意 CLI、接管 daemon、Dashboard 新頁面、Files 下鑽、無關重構。

## 12. 來源與實施前確認

- 插件源碼及文件樹（GitHub main，2026-11-30 查閱）：https://github.com/zengjunlin2022/dsh-basemind-plugin/tree/main
- 插件規則：https://github.com/zengjunlin2022/dsh-basemind-plugin/blob/main/AGENTS.md
- DSH 基線：https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.2.2-rc.5
- BaseMind 官方來源：https://github.com/Goldziher/basemind
- 本 Plan 基於四輪已確認產品決策及最後一次範圍修訂。未執行任何開發、測試或倉庫寫入。具體 DSH 配置保存 API、重大版本人工確認入口、CLI 安全契約、最新 BaseMind 版本與性能基線均需 Phase 0 驗證；不得將建議實現視為已驗證的官方 API。
