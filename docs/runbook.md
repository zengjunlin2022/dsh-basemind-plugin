# DSH_TEST 本地測試環境 Runbook

本文件說明 `dsh-basemind-plugin` 專案內隔離的 DSH Desktop Development 測試環境。它只供本專案使用，不是正式 Desktop，也不與 `D:\02_zengjunlin\DSH_TEST` 或其他外掛專案共用。

- 建立與驗證日期：2026-12-24（Windows x64）；2026-12-27 升級至 rc.1 並完成 `0.2.5` 驗證；2026-12-30 升級至 `0.4.1-alpha.1` 並完成 `0.2.6-alpha.1` 相容收尾（含預設 Agent Mode 與 Legacy 實機驗證）
- 環境根目錄：repo 根目錄下的 `DSH_TEST/`（整目錄在 `.gitignore`，不提交）
- 目標 runtime：DeepSeek Harness `0.4.1-alpha.1`
- 官方源碼 tag：`dsh-v0.4.1-alpha.1`
- 官方源碼 commit：`c66d0951286d8351e85186dc50d660ae2703ba4c`
- 官方源碼庫：`https://github.com/deepseek-ai/deepseek-harness`
- 被測插件：repo 根目錄的 `dsh-basemind-plugin@0.2.6-alpha.1`（`link:` 掛載）
- 工具鏈：Node `24.22.3`、pnpm `11.28.5`、Electron `44.11.5`、BaseMind `0.34.0`（PATH）
- 證據目錄：`DSH_TEST/evidence/2026-12-30-v0.4.1-alpha.1/`（目前版本）與 `DSH_TEST/evidence/2026-12-27-v0.2.5-release/`、`DSH_TEST/evidence/2026-12-27-v0.4.0-rc.1/`（歷史）；皆 ignored，不提交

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
   ├─ src/deepseek-harness/                 0.4.1-alpha.1 官方 checkout + node_modules + build 產物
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
   ├─ archive/acl-repair-20261230/           官方 ACL 修復備份、report 與 rollback 腳本（workspaces 根、vue3-demo/、java-demo/、smoke/ 與 temp-inheritable/）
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
- `verify-test.ps1` 會實際呼叫測試 Host 的官方 `pluginManager/listPlugins` RPC，要求 `include:dsh-basemind` 為 `enabled=true`、`fiberPhase=active`；`probe-plugin.mjs` 另外輸出 bundle 版本（本輪為 `0.2.6-alpha.1`）。
- 更新後的 `DSH_TEST\scripts\smoke-test.mjs` 對 `DSH_TEST\workspaces\vue3-demo` 跑兩個真實模型 smoke：預設 Agent Mode（`run_code` → `tools.mcp__basemind__index_status`）與 Legacy（`agentPreset: 'standard'` 直接呼叫 `mcp__basemind__index_status`）。結果寫入 `DSH_TEST\logs\smoke-test.json`（`{ agentMode, legacy }`），exit 0 僅當兩者全 PASS；執行前須等 `desktop-dev.out.log` 出現新的 `dsh web:` 行。每個 mode 等 turn 上限 120 秒，`approval/asked` 或目標 `tool/result isError:true` 立即 fail。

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

#### ACL 修復例外（2026-12-30，Agent Mode `workspace-write`）

DSH 0.4.1 的預設 Agent Mode 使用 `ptc`（頂層只有 `run_code`）；`run_code` 的 `sandbox-local` 在 `workspace-write` 下會先對工作區目錄 materialize 寫入 grant（`grantWrite` 在一次 `SetNamedSecurityInfoW` 套用 capability-SID allow ACE、ambient-delete deny 與 Low mandatory label）。該操作需要目前登入使用者對目標目錄具備有效 `WRITE_DAC` **與** `WRITE_OWNER`（label 位於 SACL，owner 隱含權利只有 `READ_CONTROL` 與 `WRITE_DAC`）。`DSH_TEST\workspaces` 繼承 repo 的 ACL，缺少 `WRITE_OWNER`，因此出現 `sandbox-local: windows-acl workspace grant failed: Win32Error: SetNamedSecurityInfoW failed (Win32 5): grantWrite(...\DSH_TEST\workspaces\...)`。

這與 Chromium sandbox 的 `ELECTRON_DISABLE_SANDBOX=1` 規則不衝突：那是 Chromium sandbox，這裡是 DSH `sandbox-windows-acl` 的工作區授權，兩者為不同元件，且僅限 ignored 測試目錄。

- 只允許使用官方 `diagnose-windows-sandbox-acl` 技能腳本（unconfined）：`diagnose-windows-sandbox-acl.ps1 -Path <failing-path> -AllowRoot <failing-path> -Out <DSH_TEST\archive\acl-repair-20261230\...>`。`-AllowRoot` 只設為 exact failing path，不得擴大到祖先或 `DSH_TEST` 以外。
- 腳本會先備份、再修改、再驗證；只新增目前登入使用者的 full-control allow ACE，保留 owner、Low mandatory label 與原 `Everyone ... DENY (DC)`。不得手改 ACL、`icacls /reset`、改 owner 或刪 deny ACE。
- 2026-12-30 已依序修復四次（都回 `nextAction: verify_original_confined_operation`、verification `verified`）：
  - `DSH_TEST\workspaces`：report `DSH_TEST\archive\acl-repair-20261230\acl-report-41e2887818664d8c9f1fbc2b7c896983.jsonl`、backup `acl-backup-4d8329b34f204a7ebdd47db1cc4215d1.json`。
  - `DSH_TEST\workspaces\vue3-demo`：report `...\vue3-demo\acl-report-a749728f9652471088bd5b007c13d8aa.jsonl`、backup `...\vue3-demo\acl-backup-8e189085ff2d46cb9a3b5b0edd987b4a.json`。
  - `DSH_TEST\workspaces\java-demo`（審查後經使用者當次授權補修復）：report `...\java-demo\acl-report-4ed79e804d3740fca2ef4d84731f2fec.jsonl`、backup `...\java-demo\acl-backup-23bfc187e08646e3a2505bd66486dc59.json`。
  - `DSH_TEST\workspaces\smoke`（審查後經使用者當次授權補修復）：report `...\smoke\acl-report-4d3c6386c54e4e89ab51e30811b144ee.jsonl`、backup `...\smoke\acl-backup-91f0e7e503764be98e8f5c77350178d2.json`。
  - rollback 指令見 `DSH_TEST\evidence\2026-12-30-v0.4.1-alpha.1\acl-repair-recap.txt`、`acl-repair-recap-vue3-demo.txt`、`acl-repair-recap-java-demo.txt`、`acl-repair-recap-smoke.txt` 的 `ROLLBACK` 行；格式為 `pwsh -NoProfile -File <backup>.json.ps1 -Path <path> -AllowRoot <path> -Restore <backup>.json`。
- **`DSH_TEST\temp` 可繼承 ACE（2026-12-30 經使用者明確授權）**：DSH 每個 session 在 `DSH_TEST\temp`（`_test-env.ps1` 的 `TEMP`）建立新的隨機 `dsh-*` 私有 temp 目錄再 `grantWrite`；新目錄只繼承 `Authenticated Users:(M)` 時會缺 `WRITE_OWNER`，出現 `sandbox-local: windows-acl temp grant materialization failed: ... SetNamedSecurityInfoW failed (Win32 5): grantWrite(...\DSH_TEST\temp\dsh-XXXX)`。官方腳本只加非繼承 ACE，無法讓後續新子目錄繼承；經使用者當次明確授權，已先備份原 DACL（`DSH_TEST\archive\acl-repair-20261230\temp-inheritable\temp-acl-backup.sddl`）再僅對 `DSH_TEST\temp` 新增 `KENPC\sanny:(OI)(CI)(F)`（`icacls ... /grant`）；原 `Everyone ... DENY (DC)`、Low Mandatory Level 與 owner `KENPC\sanny` 保留，fresh child probe 證實新子目錄繼承 `KENPC\sanny:(I)(OI)(CI)(F)`（記錄於 `DSH_TEST\evidence\2026-12-30-v0.4.1-alpha.1\acl-fresh-child-probe.txt`）。rollback：`pwsh -NoProfile -File DSH_TEST\archive\acl-repair-20261230\temp-inheritable\rollback-temp-acl.ps1`（以備份 SDDL 還原 DACL，不改 owner）。此為單次授權例外，不得自行套用到其他目錄、祖先或正式環境。

### 4.4 其他環境變數

`start-test.ps1` 只影響自身行程樹，會覆寫 `DSH_HOME`、`DSH_DESKTOP_USER_DATA_DIR`、BaseMind 路徑與三個埠，並移除父行程帶入的 `DSH_PROFILE`、`DSH_PROFILE_DIR`、`DSH_WEB_URL`、`DSH_SESSION_ID`、`DSH_INSTALL_DIR`、`DSH_NODE_EXECUTABLE`、`DSH_SHELL`、`DSH_AGENTS_HOME`、`DSH_PWSH7_RECYCLE_*`、`DSH_DESKTOP_PRIMARY_RUNTIME_DIR`、`DSH_DESKTOP_DSH_DIR`、`DSH_DESKTOP_PNPM_ENTRY` 等正式執行期變數，並設定測試專用 `TEMP`／`TMP`。不會改 Windows 使用者／系統環境變數。

## 5. 首次建立／重建步驟（DSH_TEST 被刪除或切版時）

前置：Windows x64、PowerShell 7、Node `24.22.3`、Git、`basemind` 在 PATH（實測 0.34.0）、可連線 GitHub/npm。

```powershell
# repo 根目錄
$root = (Get-Location).Path
$testRoot = Join-Path $root 'DSH_TEST'
New-Item -ItemType Directory -Force -Path "$testRoot\src","$testRoot\tools\pnpm" | Out-Null

git clone --depth 1 --branch dsh-v0.4.1-alpha.1 --single-branch `
  https://github.com/deepseek-ai/deepseek-harness.git "$testRoot\src\deepseek-harness"
git -C "$testRoot\src\deepseek-harness" rev-parse HEAD
# 必須是 c66d0951286d8351e85186dc50d660ae2703ba4c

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

- 2026-12-30 於既有 checkout 就地升級至官方 tag `dsh-v0.4.1-alpha.1`（commit `c66d0951286d8351e85186dc50d660ae2703ba4c`）。依規劃階段紀錄以 `$env:DSH_SKIP_CUA_HELPER_BUILD='1'` 執行 `build-test.ps1 -Install`（log：`DSH_TEST\logs\build-20261230-094348.log`；同日前一次為 `build-20261230-090325.log`）；log 結尾顯示 `run-gates: 9 passed, 0 failed, 0 skipped in 150.84s`，CUA animator 因缺少 .NET SDK 而 skip。三個必要產物 `apps/desktop/lib/main.js`、`apps/desktop-host/lib/index.js`、`apps/cli/lib/bin.js` 均存在。本次收尾未重建 profile、未更動正式環境。
- 歷史：2026-12-27 由 `0.4.0-alpha.1` 就地升級至 `dsh-v0.4.0-rc.1`（`a27af8b2726eccfcbdbffc1c79b5100248bb81bc`）；選配 CUA helper 的 `dotnet publish` 失敗曾以同一跳過變數重跑（`build-20261227-090731.log`）。本環境只用於本插件 Host 測試，選配 CUA 原生 helper 未建置不影響插件載入；正式 Desktop 未被改動。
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

## 6. 升級備份與回滾（歷史：2026-12-24；最新切版見 6.5）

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

### 6.5 2026-12-30 由 `0.4.0-rc.2` 升級至 `0.4.1-alpha.1`

- 延用既有 `DSH_TEST`，未重建 profile、未複製 credentials；正式環境未改動。
- 最小回滾：`stop-test.ps1` → `git -C DSH_TEST\src\deepseek-harness checkout --detach dsh-v0.4.0-rc.2`（commit `29eacede0b60be1d4943f53ab40854d55a207ffd`）→ 把 ignored `_test-env.ps1`／`verify-test.ps1` 的 pins 改回 `0.4.0-rc.2`／`dsh-v0.4.0-rc.2`／`29eacede0b60be1d4943f53ab40854d55a207ffd` → `build-test.ps1 -Install` → `start-test.ps1`／`verify-test.ps1`。不要還原或複製 credentials。
- ACL 修復可獨立保留（僅測試目錄權限，不變更插件行為）；若要還原，使用 `DSH_TEST\archive\acl-repair-20261230\` 的 rollback 指令。

## 7. 驗證與已知限制

### 7.1 本輪實際驗證結果（2026-12-30，DSH 0.4.1-alpha.1 / plugin 0.2.6-alpha.1）

- **Repo 完整驗證**：`$env:BASEMIND_BIN=<PATH 上 basemind>; $env:BASEMIND_REQUIRE_INTEGRATION=1; $env:BASEMIND_DASHBOARD_INTEGRATION=1; $env:BASEMIND_DASHBOARD_DATA_HOME=<repo>\DSH_TEST\basemind\dashboard-gate-data; npm run verify -- "test/*.test.mjs"` exit 0，`syntax ok: 25 files`、`bundle manifest ok`、`pack contents ok: 35 files`、**391 tests / 391 pass / 0 fail / 0 skip**（Node test runner `duration_ms 27593.909`，約 27.6 s）。`pack.json` 為 ignored 產物。證據：`repo-tests.txt`。
- **DSH_TEST 隔離與載入**：`status-test.ps1` 顯示 checkout `0.4.1-alpha.1 @ c66d095128`、pins 正確、正式與測試路徑 distinct；`verify-test.ps1` 四次（ACL 修改前、修改後、重啟後、temp ACE 修復後）皆 **31 passed, 0 failed**；`probe-plugin.mjs --json` 顯示 bundle `0.2.6-alpha.1` enabled、`include:dsh-basemind` enabled=true、fiberPhase=active。證據：`preflight.txt`、`verify-before.txt`、`verify-test.txt`、`verify-test-after-restart.txt`、`verify-test-after-temp-acl.txt`、`probe-before.json`、`probe-plugin.json`、`smoke-temp-acl-probe.json`、`probe-after-java-smoke-acl.json`。
- **Legacy runtime 功能（全部 PASS）**：`smoke-test.mjs` 的 legacy 模式真實模型呼叫 `mcp__basemind__index_status` 成功（`vue3-demo|3`）；`java-demo` Legacy session 成功路由（`java-demo|1`）；prompt 兩段（plugin 2623 bytes／bootstrap 1155 bytes）各精確出現一次、順序保留、內容與 0.34.0 fixture 逐字一致；`list_mcp_resources` 與 `read_mcp_resource`（`basemind://status`）皆 `isError:false`；`skill` 載入 `basemind` 成功且含 `BaseMind through DeepSeek Harness`；`/basemind-status` 回 success，含 `0.2.6-alpha.1`、`19 tools registered`、`CLI tool : registered`、`Dashboard : registered`、`skills : enabled`；`mcp__basemind__code_outline(src/main.js)` 成功且最終回覆提到 `mountFixture`。證據：`smoke-test-after-acl.*`、`real-model-java-index-status.*`、`prompt-sections.*`、`legacy-resources.*`、`legacy-skill.*`、`command-basemind-status.txt`、`real-model-code-outline.*`、`task3-assertions.json`。
- **預設 Agent Mode（PASS）**：ACL 修復前 `smoke-test.mjs` exit 1（`agent-mode` FAIL `windows-acl workspace grant failed ... grantWrite(...\workspaces\vue3-demo)`）；官方腳本修復 `workspaces` 與 `vue3-demo` 後，workspace grant 通過，但私有 temp 目錄 `temp grant materialization failed ... grantWrite(...\DSH_TEST\temp\dsh-hwE4Ku)`；經使用者授權對 `DSH_TEST\temp` 新增可繼承 `KENPC\sanny:(OI)(CI)(F)` 後，`smoke-test.mjs` **exit 0、agent-mode PASS**：baseline 後 `request/header` 工具只有 `run_code`（無 top-level `mcp__basemind__index_status`）、`system/message` 含 binding、`run_code` 同 callId 的 `tool/result` `isError:false`、無 `approval/asked`、turn completed、最終回覆 `vue3-demo|3`。全程未使用 `danger-full-access` 或人工核准。審查後已強化腳本斷言（成功判斷改用 `isError === false`、檢查所有 `request/header`、Agent Mode 的 `run_code` result 須含 `vue3-demo` 與 `file_count`、`errorText` 經 `redact()`）並重跑 exit 0；`smoke-test-after-temp-acl.*` 為強化後的結果（強化前版本保留為 `smoke-test-after-temp-acl.pre-hardening.*`）。2026-12-30 審查後另經使用者授權補修復 `java-demo`／`smoke` 的 ACL，並以同樣的預設 Agent Mode 驗證：`java-demo` PASS（`run_code` `isError:false`、最終 `java-demo|1`）；`smoke` 也可成功執行（`run_code` `isError:false`、`file_count=70`），因其無 `.git`，root 如計畫 §1.2 所述解析到外層 plugin repo（`dsh-basemind-plugin|70`）。證據：`smoke-test-before-acl.*`、`smoke-test-blocked-temp-acl.*`、`acl-*.txt`、`acl-repair-recap*.txt`、`smoke-test-after-temp-acl.*`、`task2-agent-assertions.json`、`real-model-agent-java-index-status.*`、`real-model-agent-smoke-index-status.*`、`java-smoke-agent-assertions.json`、`acl-after-final-java-smoke.txt`。
- **Dashboard API（全部 200）**：`/workspaces` 回 4 個 workspace（java-demo、vue3-demo、smoke、default-workspace）；`/overview?workspace=<vue3-demo>` 回 `status.root` 指向 vue3-demo、`fileCount:3`、`blobCount:74`；`/diagnostics?workspace=<vue3-demo>` 回 plugin `0.2.6-alpha.1`、binary `0.34.0`、relays 3（smoke、vue3-demo、java-demo）、doctor 檢查全 ok；`/statistics` 回真實 cache 與工具遙測（cache totalBytes 3,879,430；`dashboard-statistics.json` 的 `queriedAt` 為 `2026-12-30T02:34:49.393Z`，該快照 `telemetry.totalCalls=10`、`perTool[index_status].calls=10`；較晚的 UI「統計」頁籤快照 `ui-tabs.txt` 顯示 7 次，兩者為不同時間點，不得混用）；全量掃描 `vue3-demo` 提交後 `state=completed`、history 新增該 job、root 正確。證據：`dashboard-workspaces.json`、`dashboard-overview.json`、`dashboard-diagnostics-multiroot.json`、`dashboard-statistics.json`（02:34:49Z）、`dashboard-scan-check.json`、`dashboard-scan-check.txt`。
- **Dashboard UI**：插件 detail 顯示 `v0.2.6-alpha.1`、`运行中`、`停用插件`；row config 開啟後四個頁籤（總覽／掃描／診斷／統計）皆可載入真實資料，`診斷` 顯示外掛版本 `0.2.6-alpha.1` 與 `BaseMind 0.34.0`；截圖 `ui-dashboard-041.png`。證據：`ui-plugins-page.txt`、`ui-plugin-detail-041.txt`、`ui-open-row-config-041.txt`、`ui-tabs.txt`。
- **停用／即時再啟用生命週期**：UI 停用後 probe `basemind:null`、bundle `enabled:false`；Dashboard diagnostics HTTP 404；測試 BaseMind daemon 已無、正式 daemon 仍 pid 19716；log 無 `NOT_LIVE`／`FiberError`／`CordisError`。UI 再啟用後 probe active、版本 `0.2.6-alpha.1`；diagnostics 200（relays 2：java-demo、vue3-demo）；停用前既有 vue3-demo session 呼叫 `mcp__basemind__index_status` 成功（`vue3-demo|3`）；log 無 lifecycle 錯誤。證據：`ui-disable-plugin.txt`、`lifecycle-disabled-*`、`ui-enable-plugin.txt`、`lifecycle-reenabled-*`、`real-model-after-reenable-index-status.*`。
- **冷啟動／重啟與清理**：`stop-test.ps1` exit 0（測試程序 0、測試 daemon 無、正式 daemon pid 19716）；`status-test.ps1` 顯示 launcher not running、TEST procs 0；`start-test.ps1` 後由 `verify-test.ps1` 確認 `include:dsh-basemind` active 且重啟後 UI 45 秒內就緒（含 `0.4.1-alpha.1` 與插件 UI），`console-monitor` 6 秒內 1 entry、0 consoleError、0 exception；重跑 `verify-test.ps1` **31 passed, 0 failed**；最終 `stop-test.ps1` exit 0、`status-test.ps1` 顯示 TEST procs 0、無測試 daemon、正式 daemon pid 19716、正式 Desktop 12 程序。證據：`stop-test.txt`、`status-after-stop.txt`、`warm-restart-ui.json`、`warm-restart-console.json`、`verify-test-after-restart.txt`、`stop-test-final.txt`、`status-after-stop-final.txt`。**註**：`warm-restart-probe.json` 是背景啟動工作的晚到 probe，於 `stop-test-final.txt`（10:43:00）之後（10:43:01）才執行，回 `ECONNREFUSED 127.0.0.1:51862`；該檔屬無效觀測，不作為證據（重啟後 active 由 `verify-test-after-restart.txt` 與 `warm-restart-ui.json` 支持）。
- **限制**：本次只承諾 Windows x64 的 `DSH_TEST`；其餘平台與 BaseMind 版本未實測；ACL 修復覆蓋 `DSH_TEST\workspaces`、`vue3-demo`、`java-demo`、`smoke`（官方腳本）與 `DSH_TEST\temp`（單次授權的可繼承 ACE）；`smoke` 無 `.git`，其 BaseMind root 解析到外層 plugin repo（路由驗證以 vue3-demo／java-demo 為準）；Agent Mode 僅在三個 workspace 實跑 `index_status`，未逐一實跑所有 MCP 工具。

### 7.1.1 2026-12-27 歷史結果（DSH rc.1 / plugin 0.2.5）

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
- 本次版本 `0.2.6-alpha.1` 已依 2026-12-30 使用者當次明確授權發佈為 npm `next`（`latest` 維持 `0.2.5`）與 GitHub pre-release `v0.2.6-alpha.1`（Release workflow run `52679365875`、CI run `52679357156`、commit `106e6fd`）；詳見 [`docs/2026-12-30-dsh-v0.4.1-alpha.1-compat-report.md`](./2026-12-30-dsh-v0.4.1-alpha.1-compat-report.md) §8。未修改 README／CHANGELOG，未發佈 stable 版本；歷史 `0.2.5` 的發佈紀錄見 [`docs/2026-12-27-dsh-v0.4.0-rc.1-compat-report.md`](./2026-12-27-dsh-v0.4.0-rc.1-compat-report.md)。
- ACL 修復覆蓋 `DSH_TEST\workspaces`、`vue3-demo`、`java-demo`、`smoke`（官方腳本；`java-demo`／`smoke` 經 2026-12-30 審查後當次授權補修復）與 `DSH_TEST\temp`（單次授權的可繼承 ACE）；四處 workspace 的 ACL 已由 `acl-after-final-java-smoke.txt` 證實均有 `KENPC\sanny:(F)`（`acl-before-java-smoke-repair.txt` 保留補修復前的狀態）。`smoke` 無 `.git`，其 Agent Mode 的 root 解析到外層 plugin repo（計畫 §1.2 已知行為）；Agent Mode 只在 `vue3-demo`、`java-demo`、`smoke` 實跑 `index_status`，未逐一實跑所有 MCP 工具。
- 本輪 runtime 驗證完整覆蓋 Legacy（`agentPreset: 'standard'`）的真實模型工具／resources／skill／command／Dashboard／UI／生命週期，以及預設 Agent Mode（`ptc`）在 `vue3-demo`、`java-demo`、`smoke` 的 `run_code` → `tools.mcp__basemind__index_status`（`workspace-write`；`smoke` 無 `.git`，root 解析到外層 plugin repo）；Agent Mode 未逐一實跑所有 MCP 工具。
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
| `sandbox-local: windows-acl workspace grant failed ... SetNamedSecurityInfoW failed (Win32 5): grantWrite(...\DSH_TEST\workspaces\...)` | 工作區目錄缺少目前登入使用者的有效 `WRITE_OWNER`：只以官方 `diagnose-windows-sandbox-acl` 腳本對 exact failing path 修復（見 4.3；備份／rollback 在 `DSH_TEST\archive\acl-repair-20261230\`）。不要手改 ACL、不要繞過 sandbox；修復後重跑 smoke 驗證。`workspaces`、`vue3-demo`、`java-demo`、`smoke` 已於 2026-12-30 修復（`java-demo`／`smoke` 經當次授權補修復）；其他未修復的 workspace 仍需先取得當次授權再以同一官方腳本修復（不得自行擴大授權）。 |
| `sandbox-local: windows-acl temp grant materialization failed ... grantWrite(...\DSH_TEST\temp\dsh-XXXX)` | 新 `dsh-*` 子目錄缺繼承的 `WRITE_OWNER`。已於 2026-12-30 經使用者明確授權修復：備份 DACL（`DSH_TEST\archive\acl-repair-20261230\temp-inheritable\`）後僅對 `DSH_TEST\temp` 新增可繼承 `KENPC\sanny:(OI)(CI)(F)`；rollback 使用同目錄 `rollback-temp-acl.ps1`。不要自行擴大到其他目錄、祖先或正式環境。 |
| 冷啟動後 UI 停在「正在加载设置…」 | 本次 2026-12-30 重啟觀察未出現（45 秒內就緒、console 無 error）；若發生，先保存 renderer console 與 `desktop-dev.out.log`，不要用 reload 掩蓋後宣稱正常。 |
| 測試 BaseMind daemon 殘留 | 執行 `stop-test.ps1`（帶測試 env 的 `basemind comms stop`）；不要用 `--all`，不要停正式 PID |
| Port 已被其他程序佔用 | 先確認是否有舊的測試 Desktop；不要殺非本環境程序。只針對本 `DSH_TEST` 程序處理；必要時改 `DSH_TEST\scripts\_test-env.ps1` 的三個埠（更新本文件）並重啟 |
| 想重置測試資料 | 先 `stop-test.ps1`；`DSH_TEST` 整個是 ignored 的丟棄式環境，停機後重建即可。不要刪到正式目錄或其他專案環境 |
| 裸跑 `npm test`／`npm run verify` 出現大量 DSH_TEST 測試 | 本機工作樹含 ignored `DSH_TEST/src/.../lib/*.js` 與 `scripts/*-test.mjs`，Node 預設 discovery 會掃入；用 `npm run verify -- "test/*.test.mjs"` 或 `node --test "test/*.test.mjs"`，不要刪除或改 DSH_TEST 內容 |

## 9. 相關文件

- [AGENTS.md](../AGENTS.md)：本專案的 Agent 測試規則（第 9 節）
- [docs/2026-12-30-dsh-v0.4.1-alpha.1-compat-report.md](./2026-12-30-dsh-v0.4.1-alpha.1-compat-report.md)：本輪 `0.4.1-alpha.1` 相容矩陣、ACL 修復與阻塞紀錄、`0.2.6-alpha.1` 驗證結果
- [docs/2026-12-27-dsh-v0.4.0-rc.1-compat-report.md](./2026-12-27-dsh-v0.4.0-rc.1-compat-report.md)：本輪 rc.1 相容矩陣、`0.2.5` 真機驗證與發佈記錄
- [docs/2026-12-24-dsh-v0.4.0-alpha.1-compat-report.md](./2026-12-24-dsh-v0.4.0-alpha.1-compat-report.md)：前一版 alpha.1 升級與預發佈歷史證據
- [docs/2026-12-24-dsh-v0.3.0-rc.5-compat-report.md](./2026-12-24-dsh-v0.3.0-rc.5-compat-report.md)：前一版歷史證據
- [package.json](../package.json)：`engines.dsh`、`engines.node` 與本插件版本
