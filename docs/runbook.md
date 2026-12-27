# DSH_TEST 本地測試環境 Runbook

本文件說明 `dsh-basemind-plugin` 專案內隔離的 DSH Desktop Development 測試環境。它只供本專案使用，不是正式 Desktop，也不與 `D:\02_zengjunlin\DSH_TEST` 或其他外掛專案共用。

- 建立與驗證日期：2026-12-24（Windows x64）；2026-12-27 升級至 rc.1 並完成 `0.2.5` 驗證
- 環境根目錄：repo 根目錄下的 `DSH_TEST/`（整目錄在 `.gitignore`，不提交）
- 目標 runtime：DeepSeek Harness `0.4.0-rc.1`
- 官方源碼 tag：`dsh-v0.4.0-rc.1`
- 官方源碼 commit：`a27af8b2726eccfcbdbffc1c79b5100248bb81bc`
- 官方源碼庫：`https://github.com/deepseek-ai/deepseek-harness`
- 被測插件：repo 根目錄的 `dsh-basemind-plugin@0.2.5`（`link:` 掛載）
- 工具鏈：Node `24.22.3`、pnpm `11.28.5`、Electron `44.11.5`、BaseMind `0.34.0`（PATH）
- 證據目錄：`DSH_TEST/evidence/2026-12-27-v0.2.5-release/`（目前版本）與 `DSH_TEST/evidence/2026-12-27-v0.4.0-rc.1/`（完整 rc.1 相容回歸）；皆 ignored，不提交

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
   ├─ src/deepseek-harness/                 0.4.0-rc.1 官方 checkout + node_modules + build 產物
   ├─ desktop-home/                         DSH_HOME（profiles/desktop、sessions、cache…）
   ├─ electron-data/                        Electron userData（Chromium 狀態、desktop settings）
   ├─ basemind/data/                        BASEMIND_DATA_HOME（BaseMind index/cache）
   ├─ basemind/comms/                       BASEMIND_COMMS_DIR（daemon socket/log）
   ├─ basemind/dashboard-gate-data/         Task 3 dashboard integration 專用隔離 data home（已預載 grammars）
   ├─ workspaces/vue3-demo/                 小型 Vue 3 測試夾具（含 mountFixture）
   ├─ workspaces/java-demo/                 小型 Java 測試夾具（含 DemoApplication）
   ├─ tools/pnpm/                           npm 安裝的 pnpm 11.28.5（本環境專用入口）
   ├─ temp/                                 Low integrity Electron 可寫的測試用 TEMP/TMP
   ├─ scripts/                              生命週期／安裝／驗證腳本（本機輔助檔，不提交）
   ├─ logs/                                 build/install/Desktop 啟動輸出
   ├─ state/                                測試 Desktop 狀態與已歸檔狀態
   ├─ archive/                              升級前備份與設定備份（不影響執行）
   └─ evidence/                             真機、測試與發佈證據（不提交）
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
- 本環境的 BaseMind 沿用 PATH 上既有的外部 binary（本機為 `C:\Users\sanny\AppData\Local\Programs\basemind\basemind.exe`，`basemind 0.34.0`）；插件不下載、不使用 managed binary cache。只有 data home 與 comms dir 是測試專用。
- 依賴儲存庫（pnpm store）是 pnpm 的內容定址套件快取，可跨專案重用，不屬於測試環境狀態；不要把它和 DSH_HOME／profile／BaseMind data 混為一談。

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
- DSH 0.4 的開發啟動會先由 `preparePrimaryRuntime()` 準備 Python runtime／venv，可能耗時數十秒到逾一分鐘；`start-test.ps1` 只等待 renderer 頁面出現，不代表 Host 已可服務。請等 `DSH_TEST\logs\desktop-dev.out.log` 出現新的 `dsh web:` 行（或 probe 成功）再呼叫 Host RPC。
- `stop-test.ps1` 先要求 Electron 視窗正常關閉；逾時才逐一核對路徑與 PID 建立時間後終止。正式 Desktop 與其他專案的 `DSH_TEST` 不在處理範圍。
- `verify-test.ps1` 會實際呼叫測試 Host 的官方 `pluginManager/listPlugins` RPC，要求 `include:dsh-basemind` 為 `enabled=true`、`fiberPhase=active`；`probe-plugin.mjs` 另外輸出 bundle 版本（本輪為 `0.2.5`）。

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

不要手動在測試 profile 加裝其他插件。若環境被污染，應停止後依第 5 節重建，不要把它回寫到其他環境。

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

### 4.3 Electron sandbox、Low integrity label 與測試 TEMP

本 repo 的 Windows 工作區從外層繼承了 DSH 的 write-ACL（`Everyone` 的 `DeleteSubdirectoriesAndFiles` deny，加上 `S-1-4-*` capability grant）。位在工作區內的 `DSH_TEST` 也繼承它，會導致 Electron 的 Chromium sandbox 在啟動時以 `0x80000003` 結束。

- 官方源碼不改；在本機測試啟動時，`start-test.ps1` 只對這個測試子行程設 `ELECTRON_DISABLE_SANDBOX=1`。
- repo 根目錄與 `DSH_TEST` 同時繼承 `Mandatory Label\Low Mandatory Level`；從 `DSH_TEST` 啟動的 Electron 主要程序、Host 與插件子程序因此以 **Low integrity** 執行。預設 `%TEMP%`（`C:\Users\sanny\AppData\Local\Temp`）對 Low integrity 不可寫，DSH 0.4 `subprocess-local` 在其 `dsh-subprocess-*` spill 目錄建立時會得到 `EPERM`，連帶使插件 `--version` 探測被判為 `unexecutable`、MCP 工具全部不註冊。
- 最小修正只在 ignored `DSH_TEST/scripts/_test-env.ps1`：由 `Set-DshTestEnvironment` 把本測試進程樹的 `TEMP`／`TMP` 指到 `DSH_TEST\temp`（並建立目錄）。這只是測試環境設定，**不改任何 ACL**、不改官方源碼、不清除 Deny ACE，也不帶到正式 Desktop。
- 若看到 `bad option: --remote-debugging-port=...` 或 Electron 回傳 Node 版本，表示 `ELECTRON_RUN_AS_NODE` 沒清乾淨：請改用 `start-test.ps1`，它會在啟動子行程前清除 DSH 的開發變數。

### 4.4 其他環境變數

`start-test.ps1` 只影響自身行程樹，會覆寫 `DSH_HOME`、`DSH_DESKTOP_USER_DATA_DIR`、BaseMind 路徑與三個埠，並移除父行程帶入的 `DSH_PROFILE`、`DSH_PROFILE_DIR`、`DSH_WEB_URL`、`DSH_SESSION_ID`、`DSH_INSTALL_DIR`、`DSH_NODE_EXECUTABLE`、`DSH_SHELL`、`DSH_AGENTS_HOME`、`DSH_PWSH7_RECYCLE_*`、`DSH_DESKTOP_PRIMARY_RUNTIME_DIR`、`DSH_DESKTOP_DSH_DIR`、`DSH_DESKTOP_PNPM_ENTRY` 等正式執行期變數，並設定測試專用 `TEMP`／`TMP`。不會改 Windows 使用者／系統環境變數。

## 5. 首次建立／重建步驟（DSH_TEST 被刪除或切版時）

前置：Windows x64、PowerShell 7、Node `24.22.3`、Git、`basemind` 在 PATH（實測 0.34.0）、可連線 GitHub/npm。

```powershell
# repo 根目錄
$root = (Get-Location).Path
$testRoot = Join-Path $root 'DSH_TEST'
New-Item -ItemType Directory -Force -Path "$testRoot\src","$testRoot\tools\pnpm" | Out-Null

git clone --depth 1 --branch dsh-v0.4.0-rc.1 --single-branch `
  https://github.com/deepseek-ai/deepseek-harness.git "$testRoot\src\deepseek-harness"
git -C "$testRoot\src\deepseek-harness" rev-parse HEAD
# 必須是 a27af8b2726eccfcbdbffc1c79b5100248bb81bc

npm install --prefix "$testRoot\tools\pnpm" --no-save --no-audit --no-fund pnpm@11.28.5
$pnpm = "$testRoot\tools\pnpm\node_modules\pnpm\bin\pnpm.cjs"
$env:CI = 'true'
$env:ELECTRON_RUN_AS_NODE = $null
Push-Location "$testRoot\src\deepseek-harness"
try {
  & node $pnpm install --frozen-lockfile --reporter=append-only
  $env:DSH_SKIP_CUA_HELPER_BUILD = '1'   # optional CUA helper; not needed for plugin Host tests
  & node $pnpm run build:artifacts
  & node $pnpm --filter @deepseek-ai/dsh-desktop run build
} finally { Pop-Location }
```

- 2026-12-27 於既有 checkout 就地下載並 checkout 官方 tag `dsh-v0.4.0-rc.1`（commit `a27af8b2726eccfcbdbffc1c79b5100248bb81bc`）。`build-test.ps1 -Install` 完成相依安裝；第一次 `build:artifacts` 僅選配 Windows CUA helper 的 `dotnet publish` 失敗，其餘 Host／Client／Desktop／Web gates 通過。以行程內 `$env:DSH_SKIP_CUA_HELPER_BUILD='1'` 重跑 `pwsh -File DSH_TEST\scripts\build-test.ps1` 後 exit 0（log：`DSH_TEST\logs\build-20261227-090731.log`），三個必要產物 `apps/desktop/lib/main.js`、`apps/desktop-host/lib/index.js`、`apps/cli/lib/bin.js` 均存在。
- 本環境只用於本插件 Host 測試；選配 CUA 原生 helper 未建置不影響插件載入與本輪驗證；正式 Desktop 未被改動。
- 測試 profile 與 `_test-env.ps1` 已存在時直接沿用；若第一次重建，仍依下方流程建立 profile 並以本 repo 為唯一相依套件。

```powershell
pwsh -File DSH_TEST\scripts\build-test.ps1 -Install    # 已手動 install 過則可省略；之後重建可用
pwsh -File DSH_TEST\scripts\start-test.ps1              # 第一次開啟會初始化 desktop-home\profiles\desktop
pwsh -File DSH_TEST\scripts\stop-test.ps1
pwsh -File DSH_TEST\scripts\install-plugin-test.ps1     # link 本 repo 進測試 profile
pwsh -File DSH_TEST\scripts\start-test.ps1
pwsh -File DSH_TEST\scripts\verify-test.ps1
```

- 插件以 `link:` 掛載；第一次 start → stop 建立 profile 後、第二次 start 前，在 `DSH_TEST\desktop-home\profiles\desktop\cordis.patch.yml` 寫入第 4.2 節的 BaseMind env。`install-plugin-test.ps1` 使用 `scripts/dsh-desktop-cli.mjs` 呼叫官方 Desktop CLI carrier。
- DSH 0.4 初始化後，`DSH_TEST\desktop-home\storages\workspace.json` 為 `unit: { name: "workspace", version: 3 }`，workspace 記錄含 `defaultEnvironmentId`、`environments` 表的 `resources` 陣列；0.3 的舊 `path`／`status` 欄位不再存在。
- `verify-test.ps1` 必須 0 failed；若曾被其他插件污染，不要重用該 profile，停止後依第 5 節從乾淨目錄或乾淨 profile 重建。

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
$env:TEMP = "$testRoot\temp"; $env:TMP = "$testRoot\temp"
$env:DSH_PROFILE = $null; $env:DSH_PROFILE_DIR = $null; $env:DSH_WEB_URL = $null; $env:DSH_SESSION_ID = $null
$pnpm = "$testRoot\tools\pnpm\node_modules\pnpm\bin\pnpm.cjs"
Push-Location "$testRoot\src\deepseek-harness"
try { & node $pnpm --filter @deepseek-ai/dsh-desktop run start }
finally { Pop-Location }
```

日常仍建議使用腳本；手動啟動不會有 `status/stop` 的歸屬檢查與清理。

## 6. 升級備份與回滾（歷史：2026-12-24；最新切版見 6.4）

### 6.1 升級前備份

- 備份目錄：`DSH_TEST\archive\pre-0.4.0-alpha.1-20261224-125524\`。
- 已備份 `workspace.json`：size 1128、SHA256 `4C79307CD696DEF0A960FC3DB8A1D512AB2DE2281AAA9712484F3AA98B277C25`；`schedule.json` 當時不存在，因此沒有備份該檔。
- 只備份儲存狀態；**沒有複製** `.credentials.yaml`、token 或任何憑據。
- 第一次以 0.4 開機時，`workspace.json` 已由 DSH 自動遷移為 v3（`defaultEnvironmentId`、`environments.resources`）。不還原備份即為本輪真機資料；備份保留作回滾素材。

### 6.2 回滾到 `dsh-v0.3.0-rc.5` 的最小程序

1. `pwsh -File DSH_TEST\scripts\stop-test.ps1`，確認測試程序與測試 BaseMind daemon 已停止。
2. 還原 `DSH_TEST\desktop-home\storages\workspace.json`（及存在時的 `schedule.json`）自上述備份；不要還原或複製 credentials。
3. `git -C DSH_TEST\src\deepseek-harness checkout --detach dsh-v0.3.0-rc.5`（commit `42235f1263a2e7bd2e07617d27f498dcbb77a261`）。
4. 把 ignored `DSH_TEST/scripts/_test-env.ps1` 的 `PinnedVersion`／`PinnedTag` 與 Node 錯誤訊息改回 `0.3.0-rc.5`／`dsh-v0.3.0-rc.5`，`verify-test.ps1` 的 expected commit 改回 `42235f1263a2e7bd2e07617d27f498dcbb77a261`；若要完全回到舊行為，可移除第 4.3 節的測試 `TEMP`／`TMP` 設定（舊環境未曾驗證真實工具呼叫，保留與否不影響插件源碼）。
5. `pwsh -File DSH_TEST\scripts\build-test.ps1 -Install` 重建三個產物，再 `start-test.ps1` 與 `verify-test.ps1`。不要複製 credentials。

### 6.3 錯誤路徑測試備份

- `DSH_TEST\archive\task5-error-command-20261224-135511\cordis.patch.yml`（SHA256 `7928906D1630E41E7870088AF35469A47245A2F45E92C574FCADBAD3E2F4ABF2`）。
- 測試時只在測試 profile 的 `dsh-basemind` row 暫加無效 `command`；驗證後已還原，檔案 hash 與備份一致。

### 6.4 2026-12-27 由 `0.4.0-alpha.1` 升級至 `0.4.0-rc.1`

- 延用既有 `DSH_TEST`，未重建環境、未複製 credentials；storage schema 未因本次切版再遷移（測試 profile 已是 0.4 工作區 v3 格式）。
- 回滾最小程序：`stop-test.ps1` → `git -C DSH_TEST\src\deepseek-harness checkout --detach dsh-v0.4.0-alpha.1`（`e018ed8b99eca2bef24d5299146e4e9ab002c4`）→ ignored `_test-env.ps1`／`verify-test.ps1` pins 改回 alpha.1 → `build-test.ps1 -Install` → `start-test.ps1`／`verify-test.ps1`。不要複製 credentials 或正式環境資料。

## 7. 驗證與已知限制

### 7.1 本輪實際驗證結果（2026-12-27，DSH rc.1 / plugin 0.2.5）

- **測試環境切版**：repo 內 ignored `DSH_TEST/src/deepseek-harness` 由 `dsh-v0.4.0-alpha.1` 就地升級至 `dsh-v0.4.0-rc.1`（commit `a27af8b2726eccfcbdbffc1c79b5100248bb81bc`）；ignored `_test-env.ps1`／`verify-test.ps1` 的 pinned version/tag/commit 同步更新，測試 profile 仍只以 `link:` 掛本 repo。
- **rc.1 建置**：`build-test.ps1 -Install` 先完成相依安裝；第一次 `build:artifacts` 只有與插件無關的選配 Windows CUA helper 在 `dotnet publish` 失敗（其餘 8 個 gate 通過）。依上節最小處理，以測試專用 `DSH_SKIP_CUA_HELPER_BUILD=1` 重跑 `build-test.ps1`，Host、Client、Desktop 與 Web gates 全通過（log：`DSH_TEST\logs\build-20261227-090731.log`，exit 0），三個 launch artifacts 均在。此跳過不影響本插件的 Host-only runtime 驗證。
- **Repo 完整驗證（最終 `0.2.5` 樹）**：`npm run verify -- "test/*.test.mjs"`（環境：`BASEMIND_REQUIRE_INTEGRATION=1`、`BASEMIND_DASHBOARD_INTEGRATION=1`、`BASEMIND_BIN` 指本機 BaseMind 0.34.0、`BASEMIND_DASHBOARD_DATA_HOME=DSH_TEST\basemind\dashboard-gate-data`）exit 0：`syntax ok: 25 files`、`bundle manifest ok`、`pack contents ok: 35 files`；**391 tests / 391 pass / 0 fail / 0 skip**（約 32.9 s），包含真實 BaseMind integration、legacy integration 與 Dashboard integration。`pack.json` 為 ignored 產物，未入版控。
- **DSH_TEST 隔離與載入驗證（最終 `0.2.5`）**：`status-test.ps1` 顯示 checkout `0.4.0-rc.1`／commit `a27af8b272`、正式與測試環境隔離；`verify-test.ps1` exit 0，**31 passed, 0 failed**；官方 Plugin Manager RPC 顯示 bundle `0.2.5` installed/enabled、`include:dsh-basemind` enabled=true、fiberPhase=active，`listVersionExemptions` 無警告，啟動日誌無插件被拒載。
- **rc.1 真機完整相容回歸（插件 runtime 與最終 `0.2.5` 相同，當時掛載 `0.2.5-alpha.1`）**：Windows x64 真實 Desktop + BaseMind 0.34.0。真實模型回合成功呼叫 `mcp__basemind__index_status`、`mcp__basemind__code_outline`、`list_mcp_resources`／`read_mcp_resource`（`basemind://status`）與 `skill`（`basemind`），工具結果皆 `isError:false`；System prompt 的 BaseMind instructions（2623 bytes）與 bootstrap（1155 bytes）各精確出現一次且順序正確；`/basemind-status` 成功回報 19 個 MCP 工具、CLI、Dashboard、skills 均啟用；`vue3-demo` 與 `java-demo` 各自路由到正確 root（relay 2 個、不混用）。Dashboard Overview／Scan／Diagnostics／Statistics 四頁皆載入真實資料，全量掃描 `vue3-demo` completed 且寫入 history；Plugin Manager UI 顯示版本與運行中。停用插件後 row 移除、Dashboard 404、relay 與測試 daemon 清理；不重啟 App 即時再啟用後恢復 active、Dashboard 200、既有 session 可再次成功呼叫 `code_outline`。證據：`DSH_TEST/evidence/2026-12-27-v0.4.0-rc.1/`（ignored）。
- **最終 `0.2.5` 真機複驗**：在 rc.1 Desktop 重新載入最終版本；probe／UI 顯示 `0.2.5` 運行中；新 `vue3-demo` session 的真實模型回合呼叫 `mcp__basemind__index_status` 成功（`isError:false`，3 檔案／74 blobs）；prompt 兩段仍精確匹配；`/basemind-status` 回報 plugin `0.2.5`、19 個 MCP 工具、CLI、Dashboard、skills；Dashboard Diagnostics API 顯示 plugin `0.2.5`、BaseMind `0.34.0`、doctor 全 ok、relay 2 個；UI 四個頁籤可用且 Diagnostics 顯示 `0.2.5`；UI 停用／即時再啟用生命週期再次通過。證據：`DSH_TEST/evidence/2026-12-27-v0.2.5-release/`（ignored）。
- **清理與隔離**：最終 `stop-test.ps1` 成功，測試 Desktop 與測試 BaseMind daemon 全數停止、無測試擁有程序殘留；正式 Desktop profile、正式配置與正式 BaseMind daemon 未被修改或停止。所有 BaseMind 寫入僅在 `DSH_TEST\basemind\data`／`comms`。
- **限制**：macOS、Linux、Windows ARM64 無實機；BaseMind 只實測 `0.34.0`；非 Standard preset 未實跑；測試環境跳過選配 CUA helper 建置。CI 另涵蓋 Windows x64 與 Ubuntu x64 的單元測試／打包，不等於 Desktop 實機。

### 7.2 未驗證／限制

- 只有 **Windows x64** 實機；macOS、Linux、Windows ARM64 未實機驗證。CI 涵蓋 Windows 與 Ubuntu 的 unit tests／打包，不等於 Desktop 真機。
- BaseMind 只實測 `0.34.0`；其他版本未實跑。`mcp__basemind__cli` 是插件自帶的唯讀 CLI adapter，不是 BaseMind 0.34.0 `tools/list` 的原始項目（原始清單為 15 verb + 3 agent tools）。
- 本輪已授權並發佈 `0.2.5` 正式版至 npm `latest` 與 GitHub stable Release；實際 workflow run、tarball checksum、registry 驗證與安裝複驗回填於 [`docs/2026-12-27-dsh-v0.4.0-rc.1-compat-report.md`](./2026-12-27-dsh-v0.4.0-rc.1-compat-report.md) 的發佈記錄。
- 本機工作樹若存在 ignored `DSH_TEST`，驗證請使用 `npm run verify -- "test/*.test.mjs"`；乾淨 checkout／CI 仍用一般命令。

## 8. 故障排查

| 症狀 | 原因／處理 |
| --- | --- |
| 啟動前說缺少 build artifact | 尚未建置或切版後未重建：執行 `pwsh -File DSH_TEST\scripts\build-test.ps1 -Install` |
| 啟動很久沒有 `dsh web:` | DSH 0.4 `preparePrimaryRuntime()` 可能在準備 Python runtime，等 log 出現新的 `dsh web:`；不要重複啟動 |
| Electron 啟動即退碼 `-2147483645`／`0x80000003`，或 `bad option: --remote-debugging-port=...` | 前者是 Chromium sandbox 遇上工作區繼承 ACL；確認是透過 `start-test.ps1`。後者是 `ELECTRON_RUN_AS_NODE` 未清；不要直接跑 `pnpm start:desktop`，改用腳本。不要修改 ACL。 |
| Plugin active 但所有 `mcp__basemind__*` 工具消失／Dashboard 顯示 binary unexecutable 且原因是 `EPERM ... mkdtemp ... dsh-subprocess-` | 測試 Electron 以 Low integrity 執行，無法寫預設 `%TEMP%`；確認 `start-test.ps1` 使用含第 4.3 節的 `_test-env.ps1`（`TEMP`／`TMP` 指到 `DSH_TEST\temp`）後重啟。不要改 ACL，也不要改正式環境。 |
| 啟動後一直 Loading／某 row 未 active | 先看 `status-test.ps1`、`DSH_TEST\logs\desktop-dev.err.log` 與 Host inspector（19330）；確認沒有其他插件依賴、profile patch 未被污染。重啟或最後才停止後重跑 `install-plugin-test.ps1`。不要把正式 profile 當備援。 |
| `install-plugin-test.ps1` 說 desktop running | 執行 `stop-test.ps1`；app 擁有 profile，安裝前必須停 |
| 說 profile has another package | 測試 profile 被污染；不要手動塞回或共用。停止後重建乾淨 profile，保持只 link 本 repo |
| `verify-test.ps1` 的 plugin active FAIL | 確認 app 在跑、`DSH_TEST\logs\desktop-dev.out.log` 有 `dsh web:`；可用 `node DSH_TEST\scripts\probe-plugin.mjs --json` 單獨看；修復前不要用正式環境替代 |
| `/basemind-status` 顯示 binary ready=false | 看其 reason 與 Dashboard Diagnostics；檢查 `BASEMIND_BIN`、`command`、PATH，以及 Low integrity TEMP 設定；修正後依插件 discovery 語意可能需重啟 DSH |
| 測試 BaseMind daemon 殘留 | 執行 `stop-test.ps1`（帶測試 env 的 `basemind comms stop`）；不要用 `--all`，不要停正式 PID |
| Port 已被其他程序佔用 | 先確認是否有舊的測試 Desktop；不要殺非本環境程序。只針對本 `DSH_TEST` 程序處理；必要時改 `DSH_TEST\scripts\_test-env.ps1` 的三個埠（更新本文件）並重啟 |
| 想重置測試資料 | 先 `stop-test.ps1`；`DSH_TEST` 整個是 ignored 的丟棄式環境，停機後重建即可。不要刪到正式目錄或其他專案環境 |
| 裸跑 `npm test`／`npm run verify` 出現大量 DSH_TEST 測試 | 本機工作樹含 ignored `DSH_TEST/src/.../lib/*.js` 與 `scripts/*-test.mjs`，Node 預設 discovery 會掃入；用 `npm run verify -- "test/*.test.mjs"` 或 `node --test "test/*.test.mjs"`，不要刪除或改 DSH_TEST 內容 |

## 9. 相關文件

- [AGENTS.md](../AGENTS.md)：本專案的 Agent 測試規則（第 9 節）
- [docs/2026-12-27-dsh-v0.4.0-rc.1-compat-report.md](./2026-12-27-dsh-v0.4.0-rc.1-compat-report.md)：本輪 rc.1 相容矩陣、`0.2.5` 真機驗證與發佈記錄
- [docs/2026-12-24-dsh-v0.4.0-alpha.1-compat-report.md](./2026-12-24-dsh-v0.4.0-alpha.1-compat-report.md)：前一版 alpha.1 升級與預發佈歷史證據
- [docs/2026-12-24-dsh-v0.3.0-rc.5-compat-report.md](./2026-12-24-dsh-v0.3.0-rc.5-compat-report.md)：前一版歷史證據
- [package.json](../package.json)：`engines.dsh`、`engines.node` 與本插件版本
