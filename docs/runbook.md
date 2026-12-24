# DSH_TEST 本地測試環境 Runbook

本文件說明 `dsh-basemind-plugin` 專案內隔離的 DSH Desktop Development 測試環境。它只供本專案使用，不是正式 Desktop，也不與 `D:\02_zengjunlin\DSH_TEST` 或其他外掛專案共用。

- 建立與驗證日期：2026-12-24（Windows x64）
- 環境根目錄：repo 根目錄下的 `DSH_TEST/`（整目錄在 `.gitignore`，不提交）
- 目標 runtime：DeepSeek Harness `0.3.0-rc.5`
- 官方源碼 tag：`dsh-v0.3.0-rc.5`
- 官方源碼 commit：`42235f1263a2e7bd2e07617d27f498dcbb77a261`
- 官方源碼庫：`https://github.com/deepseek-ai/deepseek-harness`
- 被測插件：repo 根目錄的 `dsh-basemind-plugin@0.2.4`（`link:` 掛載）
- 工具鏈：Node `24.22.3`、pnpm `11.28.5`、Electron `44.11.5`、BaseMind `0.34.0`（PATH）

## 1. 目的與所有權邊界

- `DSH_TEST/` 是**專案專用**環境：整份目錄只屬於 `dsh-basemind-plugin`，不得提供給其他插件或其他專案使用。
- 測試 profile 的相依套件只允許 `dsh-basemind-plugin`，且必須解析到本 repo 根目錄；不得在該 profile 安裝其他外掛（包含官方選配 bundle）。
- 管理腳本由自身所在位置推導 repo 根目錄與 `DSH_TEST` 根目錄，並檢查父目錄 `package.json` 的 `name` 必須是 `dsh-basemind-plugin`；不要把 `DSH_TEST` 複製、搬移或 junction 到其他專案，路徑會失效且所有權檢查會失敗。
- 所有可寫狀態都在 `DSH_TEST/` 內。不要修改正式 `~\.dsh`、正式 Desktop profile、`%APPDATA%\basemind` 或舊的共用 `D:\02_zengjunlin\DSH_TEST`。
- `.gitignore` 已包含 `/DSH_TEST/`；不要用 `git add -f` 加入，也不要提交其中的任何檔案。

## 2. 目錄與隔離邊界

```text
<repo root>/
├─ AGENTS.md                                測試規則（納入版本控制）
├─ docs/runbook.md                          本文件（納入版本控制）
└─ DSH_TEST/                                git ignored，全部不提交
   ├─ src/deepseek-harness/                 rc.5 官方 checkout + node_modules + build 產物
   ├─ desktop-home/                         DSH_HOME（profiles/desktop、sessions、cache…）
   ├─ electron-data/                        Electron userData（Chromium 狀態、desktop settings）
   ├─ basemind/data/                        BASEMIND_DATA_HOME（BaseMind index/cache）
   ├─ basemind/comms/                       BASEMIND_COMMS_DIR（daemon socket/log）
   ├─ tools/pnpm/                           npm 安裝的 pnpm 11.28.5（本環境專用入口）
   ├─ scripts/                              生命週期／安裝／驗證腳本（本機輔助檔）
   ├─ logs/                                 build/install/Desktop 啟動輸出
   ├─ state/                                測試 Desktop 狀態與已歸檔狀態
   └─ archive/                              舊 bootstrap 備援（不影響執行）
```

| 項目 | 本環境值 | 正式環境（不可混用） |
| --- | --- | --- |
| DSH_HOME | `DSH_TEST\desktop-home` | `C:\Users\sanny\.dsh` |
| DSH Desktop profile | `DSH_TEST\desktop-home\profiles\desktop` | `C:\Users\sanny\.dsh\profiles\desktop` |
| Electron userData | `DSH_TEST\electron-data` | `%APPDATA%\@deepseek-ai\dsh-desktop` |
| BaseMind data home | `DSH_TEST\basemind\data` | `%APPDATA%\basemind\data` |
| BaseMind comms dir | `DSH_TEST\basemind\comms` | `%APPDATA%\basemind\comms` |
| Main inspector | `127.0.0.1:19329` | 非本環境 |
| Renderer CDP | `127.0.0.1:19322` | 非本環境 |
| Host inspector | `127.0.0.1:19330` | 非本環境 |

- 19322/19329/19330 刻意與舊共用環境的 19222/19229/19230 分開，避免兩個 Desktop 測試實例同時存在時互搶埠。
- 本環境的 BaseMind 沿用 PATH 上既有的外部 binary；插件不下載、不使用 managed binary cache。只有 data home 與 comms dir 是測試專用。
- 依賴儲存庫（pnpm store）是 pnpm 的內容定址套件快取（本機目前為 `D:\.pnpm-store\v11`），可跨專案重用，不屬於測試環境狀態；不要把它和 DSH_HOME／profile／BaseMind data 混為一談。

## 3. 快速開始（於 repo 根目錄執行）

```powershell
# 只讀狀態：checkout 版本、測試程序、埠、profile 掛載、BaseMind data/comms 路徑
pwsh -File DSH_TEST\scripts\status-test.ps1

# 啟動此專案的測試 Desktop（冪等；已在跑時直接回報）
pwsh -File DSH_TEST\scripts\start-test.ps1

# 隔離＋runtime 驗證（必須在 Desktop 啟動狀態執行；exit 0 才是全部 PASS）
pwsh -File DSH_TEST\scripts\verify-test.ps1

# 只停本 DSH_TEST 擁有的 Desktop 程序與其 BaseMind daemon
pwsh -File DSH_TEST\scripts\stop-test.ps1
```

- `start-test.ps1` 只設定自己的 PowerShell 行程環境後，以官方 `pnpm run start:desktop`（`tsx scripts/dev.ts --skip-build`）啟動測試 Desktop；它不會自動 rebuild。
- `stop-test.ps1` 先要求 Electron 視窗正常關閉；逾時才逐一核對路徑與 PID 建立時間後終止。正式 Desktop 與其他專案的 `DSH_TEST` 不在處理範圍。
- `verify-test.ps1` 會實際呼叫測試 Host 的官方 `pluginManager/listPlugins` RPC，要求 `include:dsh-basemind` 為 `enabled=true`、`fiberPhase=active`，bundle 版本為 `0.2.4`。

### 修改插件後

本 repo 是純 JavaScript，沒有 build 步驟：

```powershell
npm run check
pwsh -File DSH_TEST\scripts\restart-test.ps1
pwsh -File DSH_TEST\scripts\verify-test.ps1
```

插件以 `link:` 掛載到測試 profile，直接指向 repo 根目錄；改檔後只需重啟測試 Desktop。不要假設有 Hot Reload。不要修改正式 profile。

## 4. 本環境已做的保護設定

### 4.1 Profile 只掛載本專案插件

`DSH_TEST\desktop-home\profiles\desktop\package.json` 的關鍵值：

- `dependencies` 只有 `dsh-basemind-plugin: link:D:/02_zengjunlin/github/dsh-basemind-plugin`（實際字串依本機 repo 位置）。
- `dsh.profile.bundles` 是三個 shipped bundle（`@deepseek-ai/dsh-base`、`@deepseek-ai/dsh-web-app`、`@deepseek-ai/dsh-desktop-host`）加上 `dsh-basemind-plugin`。
- `install-plugin-test.ps1` 只能安裝 `$config.PluginRepo`（沒有任意 `-Spec`）；若 profile 內已有其他相依套件，會拒絕操作。`verify-test.ps1` 也會斷言沒有 foreign dependency。

不要手動在測試 profile 加裝其他插件。若環境被污染，應停止後按第 6 節重建，不要把它回寫到其他環境。

### 4.2 BaseMind 路徑雙重指定

1. 測試 profile 的 `cordis.patch.yml` 以 `dsh-basemind` 為 target，設定 row 的 `config.env`：

   ```yaml
   - id: dsh-basemind
     config:
       env:
         BASEMIND_DATA_HOME: 'D:\02_zengjunlin\github\dsh-basemind-plugin\DSH_TEST\basemind\data'
         BASEMIND_COMMS_DIR: 'D:\02_zengjunlin\github\dsh-basemind-plugin\DSH_TEST\basemind\comms'
   ```

   這份 patch 只存在本 `DSH_TEST` profile，含絕對路徑；不可複製到正式 profile 或其他專案。

2. `start-test.ps1` 也對子行程樹設定 `BASEMIND_DATA_HOME`、`BASEMIND_COMMS_DIR`。插件 `lib/executable.js` 的環境清理會保留 `BASEMIND_*`，因此 relay 與其 daemon 會繼承測試路徑。

`stop-test.ps1` 以測試 env 呼叫 `basemind comms stop`；不要用 `--all`，也不要停正式 daemon。

### 4.3 Electron sandbox 與 Windows 工作區 ACL

本 repo 的 Windows 工作區從外層繼承了 DSH 的 write-ACL（`Everyone` 的 `DeleteSubdirectoriesAndFiles` deny，加上 `S-1-4-*` capability grant）。位在工作區內的 `DSH_TEST` 也繼承它，會導致 Electron 的 Chromium sandbox 在啟動時以 `0x80000003` 結束。

- 官方源碼不改；在本機測試啟動時，`start-test.ps1` 只對這個測試子行程設 `ELECTRON_DISABLE_SANDBOX=1`。
- 這是**僅供本機、loopback、開發測試**的折衷，不要帶到正式 Desktop。
- 不要為了讓 Electron 跑起來而手工刪除 Deny ACE、改 owner 或重設工作區 ACL；`diagnose-windows-sandbox-acl` 的重點也是不要繞過這個機制。
- 若看到 `bad option: --remote-debugging-port=...` 或 Electron 回傳 Node 版本，表示 `ELECTRON_RUN_AS_NODE` 沒清乾淨：請改用 `start-test.ps1`，它會在啟動子行程前清除 DSH 的開發變數。

### 4.4 其他環境變數

`start-test.ps1` 只影響自身行程樹，會覆寫 `DSH_HOME`、`DSH_DESKTOP_USER_DATA_DIR`、BaseMind 路徑與三個埠，並移除父行程帶入的 `DSH_PROFILE`、`DSH_PROFILE_DIR`、`DSH_WEB_URL`、`DSH_SESSION_ID`、`DSH_INSTALL_DIR`、`DSH_NODE_EXECUTABLE`、`DSH_SHELL`、`DSH_AGENTS_HOME`、`DSH_PWSH7_RECYCLE_*`、`DSH_DESKTOP_PRIMARY_RUNTIME_DIR`、`DSH_DESKTOP_DSH_DIR`、`DSH_DESKTOP_PNPM_ENTRY` 等正式執行期變數。不會改 Windows 使用者／系統環境變數。

## 5. 首次建立／重建步驟（DSH_TEST 被刪除或切版時）

前置：Windows x64、PowerShell 7、Node `24.22.3`、Git、`basemind` 在 PATH（實測 0.34.0）、可連線 GitHub/npm。

```powershell
# repo 根目錄
$root = (Get-Location).Path
$testRoot = Join-Path $root 'DSH_TEST'
New-Item -ItemType Directory -Force -Path "$testRoot\src","$testRoot\tools\pnpm" | Out-Null

git clone --depth 1 --branch dsh-v0.3.0-rc.5 --single-branch `
  https://github.com/deepseek-ai/deepseek-harness.git "$testRoot\src\deepseek-harness"
git -C "$testRoot\src\deepseek-harness" rev-parse HEAD
# 必須是 42235f1263a2e7bd2e07617d27f498dcbb77a261

npm install --prefix "$testRoot\tools\pnpm" --no-save --no-audit --no-fund pnpm@11.28.5
$pnpm = "$testRoot\tools\pnpm\node_modules\pnpm\bin\pnpm.cjs"
$env:CI = 'true'
$env:ELECTRON_RUN_AS_NODE = $null
Push-Location "$testRoot\src\deepseek-harness"
try {
  & node $pnpm install --frozen-lockfile --reporter=append-only
  & node $pnpm run build:artifacts
  & node $pnpm --filter @deepseek-ai/dsh-desktop run build
} finally { Pop-Location }
```

- 2026-12-24 實測：clone 33.6 s、install 116.1 s、`build:artifacts` 378.3 s（8 gates 全 PASS）、desktop build 後三個產物存在：`apps/desktop/lib/main.js`、`apps/desktop-host/lib/index.js`、`apps/cli/lib/bin.js`。
- 官方 `build:artifacts` 會提示 `.NET SDK` 未安裝而跳過 CUA animator（Computer Use 視覺功能）；此環境只用於本插件 Host 測試，不影響插件載入。日後若需 CUA 功能再依官方指示準備工具鏈。
- `pnpm` 的套件 store 用預設值即可（本機為 `D:\.pnpm-store\v11`）。

接著建立 profile 並以本 repo 為唯一相依套件。若 `DSH_TEST\scripts` 存在，使用管理腳本：

```powershell
pwsh -File DSH_TEST\scripts\build-test.ps1 -Install    # 已手動 install 過則可省略；之後重建可用
pwsh -File DSH_TEST\scripts\start-test.ps1              # 第一次開啟會初始化 desktop-home\profiles\desktop
pwsh -File DSH_TEST\scripts\stop-test.ps1
pwsh -File DSH_TEST\scripts\install-plugin-test.ps1     # link 本 repo 進測試 profile
pwsh -File DSH_TEST\scripts\start-test.ps1
pwsh -File DSH_TEST\scripts\verify-test.ps1
```

- 第一次 `start-test.ps1` 只為初始化 profile；初次 profile 的 `dependencies` 是 `{}`，bundles 是三個 shipped bundle。`install-plugin-test.ps1` 會用 Desktop CLI carrier（`scripts/dsh-desktop-cli.mjs` 呼叫 `runCli({ manageDesktopProfile: true, packageManager: ... })`）執行官方 `dsh plugin --profile desktop add`，需要 app 已停止（profile 由其擁有）。
- 第一次 start → stop 建立 profile 後、第二次 start 前，在 `DSH_TEST\desktop-home\profiles\desktop\cordis.patch.yml` 寫入第 4.2 節的 BaseMind env（本環境即於 install 後、第二次 start 前寫入）。
- 若 `DSH_TEST\scripts` 已不存在，先用上面的 pnpm 指令透過官方 `start:desktop` 前景啟動一次、等 profile 建立後關閉；再用等價的 `runCli` carrier 執行 `dsh plugin --profile desktop add <repo>`。本環境建立時已把 carrier 與生命週期輔助腳本放在 ignored 的 `DSH_TEST\scripts`；它們不隨 repo 提交，重建時需重新準備。設定 carrier 的核心是官方 `runCli({ manageDesktopProfile: true, packageManager: { command: process.execPath, args: [pnpmEntry] } })`，`pnpmEntry` 指向本環境的 `tools\pnpm\node_modules\pnpm\bin\pnpm.cjs`。
- 重建 profile 後，`verify-test.ps1` 必須 0 failed；若曾被其他插件污染，不要重用該 profile，停止後依第 5 節從乾淨目錄或乾淨 profile 重建。

### 手動啟動時的環境變數（僅在不用腳本時參考）

```powershell
$testRoot = Join-Path (Get-Location).Path 'DSH_TEST'
$env:DSH_HOME = "$testRoot\desktop-home"
$env:DSH_DESKTOP_USER_DATA_DIR = "$testRoot\electron-data"
$env:BASEMIND_DATA_HOME = "$testRoot\basemind\data"
$env:BASEMIND_COMMS_DIR = "$testRoot\basemind\comms"
$env:DSH_DESKTOP_MAIN_INSPECT_PORT = '19329'
$env:DSH_DESKTOP_RENDERER_DEBUG_PORT = '19322'
$env:DSH_DESKTOP_HOST_INSPECT_PORT = '19330'
$env:DSH_DESKTOP_OPEN_DEVTOOLS = '0'
$env:ELECTRON_DISABLE_SANDBOX = '1'
$env:ELECTRON_RUN_AS_NODE = $null
$env:DSH_PROFILE = $null; $env:DSH_PROFILE_DIR = $null; $env:DSH_WEB_URL = $null; $env:DSH_SESSION_ID = $null
$pnpm = "$testRoot\tools\pnpm\node_modules\pnpm\bin\pnpm.cjs"
Push-Location "$testRoot\src\deepseek-harness"
try { & node $pnpm --filter @deepseek-ai/dsh-desktop run start }
finally { Pop-Location }
```

日常仍建議使用腳本；手動啟動不會有 `status/stop` 的歸屬檢查與清理。

## 6. 驗證與已知限制

### 已驗證（2026-12-24）

- `verify-test.ps1` 執行中：**31 PASS、0 FAIL**。覆蓋：
  - 所有可寫路徑都在 `DSH_TEST` 且與正式路徑不同、不是連結；
  - checkout package version `0.3.0-rc.5`、tag `dsh-v0.3.0-rc.5`、commit `42235f1263a2e7bd2e07617d27f498dcbb77a261`；
  - 三個 build 產物存在；`DSH_TEST` 被 Git 忽略且屬於本 repo；
  - 6 個 Electron process 為本環境擁有、renderer port 19322 擁有者正確；
  - 測試 profile 只有 `dsh-basemind-plugin` 相依；`link:D:/02_zengjunlin/github/dsh-basemind-plugin`；bundle enabled；
  - 透過測試 Host RPC 實查：`include:dsh-basemind` **enabled=true、fiberPhase=active**，bundle `dsh-basemind-plugin@0.2.4` installed/enabled；
  - BaseMind daemon 隔離：本輪無 test daemon 啟動；若測試 daemon 啟動，會要求測試／正式 PID 不同，且測試資料在 `DSH_TEST\basemind` 下。
- 建置日誌見 `DSH_TEST\logs\build-artifacts.log`、`build-desktop.log`、`install.log`；啟動日誌見 `desktop-dev.out.log`、`desktop-dev.err.log`。啟動日誌的 `dsh web: ...?token=...` 是一次性 session token，**不要貼到文件、版本控制或公開訊息**。

### 尚未驗證／限制

- 本輪**沒有**在測試 profile 輸入模型 API key，也沒有執行真實模型回合或 `mcp__basemind__*` 工具呼叫；只驗證到插件 runtime 載入 active。要驗工具／MCP／索引，請在測試 Desktop 使用測試專用 key 或專用 mock，並只掃 `fixtures` 的小型 repo；不要把正式金鑰或索引帶進來。
- 尚未看到測試 BaseMind daemon 寫入 `DSH_TEST\basemind` 的實跑資料（本輪沒觸發工具）；路徑已由 profile patch 與 process env 雙重指定。
- 只有 Windows x64 實測；其他平台沒有對應腳本驗證。
- 沒有自動更新測試護欄之外的正式 Desktop 或全域設定；所有操作都限於本 repo 與本 `DSH_TEST`。

## 7. 故障排查

| 症狀 | 原因／處理 |
| --- | --- |
| 啟動前說缺少 build artifact | 尚未建置或 build 後切換版本：執行 `pwsh -File DSH_TEST\scripts\build-test.ps1 -Install` |
| Electron 啟動即退碼 `-2147483645`／`0x80000003`，或 `bad option: --remote-debugging-port=...` | 前者是 Chromium sandbox 遇上工作區繼承 ACL；確認是透過 `start-test.ps1`（會設定 `ELECTRON_DISABLE_SANDBOX=1`）。後者是 `ELECTRON_RUN_AS_NODE` 未清；不要直接跑 `pnpm start:desktop`，改用腳本。不要修改 ACL。 |
| 啟動後一直 Loading／某 row 未 active | 先看 `status-test.ps1` 與 `DSH_TEST\logs\desktop-dev.err.log`；確認沒有其他插件依賴；試 `restart-test.ps1`；最後才在停止狀態重跑 `install-plugin-test.ps1`。不要把正式 profile 當備援。 |
| `install-plugin-test.ps1` 說 desktop running | 執行 `stop-test.ps1`；app 擁有 profile，安裝前必須停 |
| 說 profile has another package | 測試 profile 被污染；不要手動塞回或共用。停止後重建乾淨 profile，保持只 link 本 repo |
| `verify-test.ps1` 的 plugin active FAIL | 確認 app 在跑、`DSH_TEST\logs\desktop-dev.out.log` 有 `dsh web:`；可用 `probe-plugin.mjs` 單獨看；修復前不要用正式環境替代 |
| 測試 BaseMind daemon 殘留 | 執行 `stop-test.ps1`（帶測試 env 的 `basemind comms stop`）；不要用 `--all`，不要停正式 PID |
| Port 已被其他程序佔用 | 先確認是否有舊的測試 Desktop；不要殺非本環境程序。只針對本 `DSH_TEST` 程序處理；必要時改 `DSH_TEST\scripts\_test-env.ps1` 的三個埠（更新本文件）並重啟 |
| 想重置測試資料 | 先 `stop-test.ps1`；`DSH_TEST` 整個是 ignored 的丟棄式環境，停機後重建即可。不要刪到正式目錄或其他專案環境 |

## 8. 相關文件

- [AGENTS.md](../AGENTS.md)：本專案的 Agent 測試規則（第 9 節）
- [docs/2026-12-24-dsh-v0.3.0-rc.5-compat-report.md](./2026-12-24-dsh-v0.3.0-rc.5-compat-report.md)：rc.5 相容性核對與既有實機證據
- [package.json](../package.json)：`engines.dsh`、`engines.node` 與本插件版本
