# dsh-basemind-plugin

[BaseMind](https://github.com/Goldziher/basemind) 的 DeepSeek Harness
工作區感知整合：每個工作階段都能直接使用它正在處理的儲存庫的程式碼理解能力，
不需自行設定 MCP row。

自 **v0.2.3** 起，插件只是整合橋接：它**不會**安裝、下載、更新或管理 BaseMind
版本；BaseMind 由你自己安裝，插件負責找到它。

## 功能

- 每個工作區根目錄啟動一個 BaseMind MCP relay（`basemind serve`），並在該處的多個
  工作階段之間共用。
- 把執行中 BaseMind 宣告的每個工具註冊成 `mcp__<server>__<tool>`。沒有任何硬編碼：
  上游新增或改名工具時，插件不需跟著發布。
- 加入 BaseMind 自己的 MCP instructions、一段短的 Harness 導引，以及一個 `basemind`
  skill（說明如何善用程式碼理解，而不是複製上游文件）。
- 提供唯讀 CLI adapter，處理沒有對應 MCP 工具的進階分析。
- 選用一個 GUI 內 Dashboard：Overview、Scan、Diagnostics、Statistics。

本插件是 DSH 的 **Host-only Cordis bundle**，不是獨立 MCP server、不是 profile，
也沒有自己的 client UI。

## 需求

| 項目 | 需求 |
| --- | --- |
| Node.js | `^24.22.3 \|\| >=26.13.1`（Volta 固定 `24.22.3`） |
| DeepSeek Harness | `>=0.4.0-alpha.1 <0.5.0-0`（`engines.dsh`；只支援 DSH 0.4 系列，0.3.x 留在插件 `0.2.4`） |
| BaseMind | **需另行安裝。** 任何版本都可接受；新的 SemVer **major** 需要一次人工確認。本倉庫測試以 **0.34.0** 為驗證基準（`lib/upstream.js` 只是出處記錄）。 |

BaseMind 請依官方指引安裝：<https://basemind.ai/start/introduction/>

## 安裝

```bash
# 由 CLI 管理的 profile
dsh plugin --profile <profile> add dsh-basemind-plugin

# 或把 bundle 名稱加進 profile 的 cordis.patch.yml
```

安裝或升級後請重新啟動 DSH；Host 程式碼沒有 hot reload。

## 執行檔來源

每個 Host 只選一個執行檔，並由 MCP relay、CLI 工具、Dashboard 與
`/basemind-status` 共用。順序固定：

1. 顯式設定的 `command`
2. `BASEMIND_BIN`
3. `PATH` 上的 `basemind`

顯式值是權威來源。若無法解析，或 `--version` 無法取得可解析的版本，選擇會失敗並給出
診斷，**不會**默默改用另一個執行檔。注意：只要寫了 `command` 就算顯式（包含字面上的預設值
`basemind`）；想讓 `BASEMIND_BIN` 優先就不要設定 `command`。`BASEMIND_BIN` 只從
process 環境讀取；寫進 row 的 `config.env` 只影響 relay 子程序環境，不會改變探索結果。
任何路徑都不會發出網路請求。

已退役的 managed cache（`$DSH_HOME/cache/dsh-basemind-plugin/managed-binaries/`）
**永不**被遍歷、執行或刪除。`command` 或 `BASEMIND_BIN` 指進該目錄（含透過被 symlink
的 `DSH_HOME`）會被拒絕並提示遷移。

穩定結果（成功、missing／unparsable／unexecutable、退役 cache、未批准 major）會在
process 內快取。暫時性失敗（`--version` timeout、探測被取消、暫時 spawn 失敗、無法解析
命令）會由下一次嘗試與 `/basemind-status` 重試，因此安裝或修好 BaseMind 後不必重啟；
但若執行檔在**已選取之後**才被替換，仍需重啟 DSH，因為 relay 正在使用它。

`command` 可指向原生執行檔或 `.cmd`／`.bat` launcher。若 launcher 路徑或參數含空白或
cmd 特殊字元，會被拒絕並給出可行動的錯誤，因為 cmd.exe 無法接收被轉義的 payload。

## SemVer major 閘門

已批准的 major 存在 row 設定裡，初始為 `0`，因此任何 `0.x`（含新 minor）都不需確認。
**不同**的 major 會在啟動任何 relay、CLI 呼叫或 Dashboard 掃描之前被拒絕；DSH 本身
不受影響，工作階段照常運作（只是沒有 BaseMind）。

人工審查後要批准新 major，請編輯 `dsh-basemind` row：

```yaml
- id: dsh-basemind
  config:
    approvedMajor: 1
```

然後重新啟動 DSH。插件永遠不會自行批准；無法讀取的值會退回 `0`，不會放寬權限。

## 設定

| 欄位 | 預設 | 說明 |
| --- | --- | --- |
| `serverName` | `basemind` | 工具前綴：`mcp__<serverName>__<tool>`。 |
| `command` | `basemind` | 顯式執行檔（最高優先）。 |
| `args` | `["serve"]` | relay 參數。使用者的 `--root` 會被移除，根目錄由插件決定。 |
| `env` | `{}` | relay 的額外環境變數。 |
| `approvedMajor` | `0` | 唯一允許執行的 SemVer major。 |
| `toolCallTimeoutMs` | `120000` | 單次 MCP 工具呼叫。 |
| `startupTimeoutMs` | `60000` | MCP handshake 預算。 |
| `coldStartTimeoutMs` | `15000` | 第一輪等待 relay 的上限；`0` 表示不等。 |
| `maxClients` | `32` | 同時存在的 relay 上限。 |
| `discoveryRoot` | `agent` | `agent`、`agent-first` 或 `default`。 |
| `skills` | `true` | 註冊 `basemind` skill。 |
| `bootstrap` | `true` | 註冊 bootstrap prompt 段落。 |
| `cliTool` | `true` | 註冊唯讀 CLI 工具。 |
| `dashboard` | `true` | 註冊選用的 Dashboard 路由。 |
| `dashboardHistory` | `true` | 在插件自有 cache 保存最近 10 次掃描。 |
| `logStderr` | `true` | 失敗時把 relay 的 stderr 尾巴寫進 log。 |
| `failOnStartupError` | `false` | 沒有可用執行檔時讓 `apply` reject。 |

## 工具

工具清單來自執行中的 server，因此永遠與已安裝的 BaseMind 相符。0.34.0 的 verb 工具是
`code_grep`、`code_outline`、`code_read`、`code_refs`、`code_search`、
`code_symbols`、`docs_search`、`find_files`、`git_blame`、`git_diff`、`git_log`、
`index_rescan`、`index_status`、`memory_save`、`memory_search`；comms build 另有
`agent_inbox`、`agent_post`、`agent_threads`。較舊版本提供 mode 形式工具。server 有送
`structuredContent` 時，結果 envelope 會保留它；文字區塊可能是 TOON 或行導向格式，
插件不會嘗試解析。

所有工具的 `isConcurrencySafe()` 都是 `false`：工具集含寫入與 shell 能力。

## Agent 導引

三個介面，各有單一職責：

- **MCP instructions** — BaseMind 自己的，原樣轉送（上限 32 KiB）。
- **Bootstrap 段落** — 一段短而穩定的說明：檢索順序、證據查核、工作區路由、原生
  fallback。不列工具名稱、參數或版本相關文字，因此不會與 server 脫節。
- **`basemind` skill** — 一個 DSH 專用 skill，rank 1000，代表你自訂的同名 skill
  優先。插件不再攜帶 BaseMind 官方文件的副本。

BaseMind 無法回答一般檔案任務時，導引要求改用 DSH 原生的 read／grep／glob 與 shell
工具。修改一律走 DSH 原生檔案工具：BaseMind 是唯讀的。

## CLI 工具

`mcp__basemind__cli` 用同一顆已選執行檔、以 argv 陣列執行，永不經 shell。只允許唯讀
動詞（`code explain/impact/deadcode/cycles`、`migration check`、`overview`、
`git hotspots`、`doctor`、`status`、`upgrade --plan`、`manual`、`code search`、
`code refs`、`cache stats` 等）。白名單、逾時、取消、輸出不超出上限與 spill 行為與
v0.2.2 相同。

## Dashboard

有組合 Web server 時，插件註冊四個 Host-only 路由：

- **Overview** — `basemind status --json`、進行中的掃描、最近一次 Dashboard 掃描。
- **Scan** — 需顯式確認的掃描，含範圍、佇列、互斥與取消。
- **Diagnostics** — `basemind doctor --json` 加 `status --json`、已選執行檔
  （路徑、來源、版本、已批准 major）與 relay 數量。
- **Statistics** — `basemind cache stats --json` 與 telemetry。

未知資料顯示為不可用，絕不填 `0`。單一欄位缺失或單一命令失敗只降級一張卡片，不影響
整個頁面。註冊是被動的：Dashboard 關閉時不輪詢、不執行任何命令。

## `/basemind-status`

不消耗模型 token 的人類指令。它報告已選執行檔、來源與版本、已批准 major、
MCP／CLI／Dashboard 狀態，以及修正不可用狀態所需要的動作。

## 0.2.5（正式版）

`0.2.5` 是 **DSH 0.4 系列**的正式版本：`engines.dsh` 為
`>=0.4.0-alpha.1 <0.5.0-0`，`engines.node` 為 `^24.22.3 || >=26.13.1`，發佈在 npm
`latest` dist-tag 與 GitHub 正式 Release。**DSH 0.3.x 使用者留在 `0.2.4`；DSH 0.2.x
留在 `0.2.3`**：此版本不在舊版 runtime 安裝或載入。

- 工作區目錄改由 `workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId)`
  取得，不再讀取已移除的 `workspace.path`。
- 本版與 `0.2.5-alpha.1` 的 runtime 程式相同，只移除預發布尾碼；已把測試環境升級至官方
  DSH `0.4.0-rc.1` 並重新通過完整 repo 與 Windows x64 真實 Desktop 驗證。
- 已驗證組合（Windows x64 真實 Desktop）：DSH `0.4.0-rc.1`
  （`dsh-v0.4.0-rc.1`，commit `a27af8b2726eccfcbdbffc1c79b5100248bb81bc`）、BaseMind
  `0.34.0`、Node `24.22.3`。macOS、Linux 與 Windows ARM64 **未**在實機驗證；CI 涵蓋
  Windows x64 與 Ubuntu x64 的單元測試及打包，不等於 Desktop 實機。

變更內容見 [`CHANGELOG.md`](./CHANGELOG.md)，rc.1 相容矩陣、完整驗證與發佈記錄見
[`docs/2026-12-27-dsh-v0.4.0-rc.1-compat-report.md`](./docs/2026-12-27-dsh-v0.4.0-rc.1-compat-report.md)。

## 0.2.4（正式版）

`0.2.4` 是**只支援 DSH 0.3.0 系列**的正式版本：`engines.dsh` 為
`>=0.3.0-rc.1 <0.4.0-0`，`engines.node` 為 `^24.22.3 || >=26.13.1`，發佈在 `latest`
dist-tag。**若你仍在使用 DSH 0.2.x 執行環境，請留在 `0.2.3`**：此版本無法安裝或載入。

已驗證組合：DSH `0.3.0-rc.1`、BaseMind `0.34.0`、Node `24.22.3`，Windows 真機。
macOS 與 Linux **未**在實機驗證；CI 只涵蓋單元測試與打包。變更內容見
[`CHANGELOG.md`](./CHANGELOG.md)，逐項 seam 相容證據見
[`docs/2026-12-14-dsh-v0.3.0-rc.1-compat-report.md`](./docs/2026-12-14-dsh-v0.3.0-rc.1-compat-report.md)。

## 從 0.2.2 升級

- 插件不再下載 BaseMind。若原本依賴 managed 副本，請自行安裝 BaseMind，並把
  `command` 或 `BASEMIND_BIN` 指向它。
- 退役欄位 `binaryDownload`、`binaryPolicy`、`binaryFallback`、`autoProvision`、
  `npxSpec` 會在首次啟動時經 DSH 官方設定編輯器從 row 設定移除（原子寫入、保留註解、
  失敗回滾）。遷移只碰這五個 key。若編輯器或 row 不可用，檔案保持原樣並由
  `/basemind-status` 說明原因。
- 十個 vendored BaseMind skills 改為一個 DSH 專用 skill。
- `lib/binary/{archive,checksums,download,manager,platform}.js` 與
  `Managed binary` workflow 已移除。舊 cache 目錄保留原樣；要騰出空間請自行刪除。

## 安全性

- relay 經 `ctx.subprocess.resolveExecutable()`／`spawn()` 啟動，不經
  `node:child_process`、不經 shell。
- 子程序環境會被清理：`DSH_*` 與敏感變數不會傳給 BaseMind；你的 `BASEMIND_*`
  （例如 `BASEMIND_DATA_HOME`）會通過。
- 插件只寫自己的 cache：`$DSH_HOME/cache/dsh-basemind-plugin/` 底下有界的掃描歷史
  （`dashboardHistory: false` 可停用）。
- 它不會刪除你的 BaseMind 索引、記憶、文件、掃描歷史或舊 managed cache。
- Dashboard 路由維持 loopback／same-origin、固定命令與 argv、以 registry 解析
  workspace id、掃描範圍必須是 repo 相對路徑。
- 卸載時終止插件自己擁有的 relay，不會停掉共用的 BaseMind daemon。

## 驗證

```bash
npm run check        # 語法 + bundle manifest
npm run check:pack   # tarball 內容
npm test             # 單元測試；沒有 binary 時真實 BaseMind 測試會 skip
npm run verify       # 上述三項
```

外部 binary 測試套件會對插件以外安裝的真實 BaseMind 執行：

```bash
BASEMIND_BIN=/path/to/basemind BASEMIND_REQUIRE_INTEGRATION=1 \
  node --test test/integration.test.mjs test/integration-legacy.test.mjs
```

`BASEMIND_REQUIRE_INTEGRATION=1` 會把 skip 變成失敗，release gate 不能靠 skip 通過。
CI 涵蓋 Windows x64 與 Ubuntu x64、Node 24.22.3。

本機工作樹若含 ignored `DSH_TEST` checkout，請把 Node 的測試 discovery 限定在插件
測試（`npm run verify -- "test/*.test.mjs"`），否則 `node --test` 也會掃入
`DSH_TEST` 內已編譯的測試。

## 授權

MIT。
