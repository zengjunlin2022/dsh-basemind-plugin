# dsh-basemind-plugin v0.2.3 — Code Review（staged diff）

- 日期：2026-11-30
- 基線：`9b74b327524f26b71bdfe5fbac78362fc7c24545`（main）
- 審查範圍：index 相對 HEAD（`git diff --cached`），85 files，+2973 / −14030；審查期間工作樹無 unstaged／untracked 變更（本報告於審查完成後新增）
- 審查依據：[Plan](./2026-11-30-basemind-decoupling-v0.2.3-plan.md)、[Execution Report](./2026-11-30-basemind-decoupling-v0.2.3-report.md)、[AGENTS.md](../AGENTS.md)、實際 staged diff
- 審查方式：獨立 reviewer subagent 執行完整審查；lead 複核 findings 之程式證據、DSH 官方 `configEditor` 契約，並另行執行 `npm run check`、`npm test`、新模組 targeted tests
- 結論：**REVIEW WITH BLOCKERS** — 0 Critical、7 Important；不適用 `No blocking issues found.`

> 本輪為唯讀審查，未修改產品程式碼、未 stage／commit／push／publish。

## 1. Strengths

- **Binary discovery 的 seam 設計完整**：command → `BASEMIND_BIN` → PATH、顯式值失敗不 fallback、空值語義、host-wide 單一 selection 都有可注入的 seam 與真實行為測試（`test/binary-discovery.test.mjs`），不是 mock 自證。
- **Major gate fail-closed**：`decideMajor` 對無法解析、非法 `approvedMajor`、跨 major（含降級）皆拒絕；失敗會傳到 relay／CLI／Dashboard 的 `selection.ok`，沒有留下執行面。
- **Config migration 用官方交易**：`ctx.configEditor.edit()` 的 lock／atomic write／reconcile 失敗回滾已對照 DSH `dsh-config-editor` 原始碼；`planRowMigration` 只刪 5 個 key、保留未知欄位、冪等；無舊欄位時完全不寫檔。
- **移除面乾淨**：managed binary 模組、vendored skills、sync 腳本、workflow 與對應測試皆已移除；`cordis.patch.yml` 不再宣告 `binaryDownload`；`check-manifest.mjs` 反向斷言、`check-pack.mjs` 白名單與 `package.json.files` 一致（pack 35 files）。
- **文件大致同步且誠實**：README／README.zh／CHANGELOG／upstream-sync 已改寫為「不安裝、不更新、major 需人工批准」，Desktop／Agent 驗收明確標示 NOT RUN。
- **驗證證據可重現**：完整 `node --test` 368／358 pass／0 fail／10 skip；新模組 35/35；真實 BaseMind 0.34.0 integration 9/9（reviewer 實跑）。

## 2. Findings

### Critical (Must Fix)

無。

### Important (Should Fix)

#### I1 / lib/binary/discovery.js:116,178-188（canonicalize 84-90）— 退役 managed cache 可由 `DSH_HOME` symlink／junction 繞過

- **觸發條件與證據**：`managedRoot` 在 line 116 由 `path.join(dshHome, …)` 生成，保持 lexical 路徑；被選執行檔先經 `canonicalize()`（`fsp.realpath`）變成真實路徑，`isInside(canonical, managedRoot)` 因此為 false。reviewer 在 repo 外以 junction 模擬 `DSH_HOME`，將 `command` 指向 `linked-home/cache/dsh-basemind-plugin/managed-binaries/0.34.0/…/basemind.exe`，實際得到 `{"ok":true,"source":"command","path":"…\real-home\cache\…","reason":"match"}`。既有測試只覆蓋「被選檔案本身是 symlink」（`test/binary-discovery.test.mjs:280-306`），未覆蓋 root 是 symlink。
- **預期與實際行為**：Plan §1 要求「不搜索或使用舊 managed cache…按 canonical path 判斷，防止 symlink 繞過」，應拒絕並給 `migrate` 提示；實際會 probe 並執行退役 cache 內的 binary。
- **影響**：v0.2.2 遺留的舊路徑設定在 symlink 化的 `DSH_HOME` 上不會被擋下，遷移提示永遠不出現，違反硬性約束。
- **最小修復建議**：在 `resolveOnce` 內用同一 `canonicalize` 求 `managedRoot` 的真實路徑（不存在時退回 lexical），並同時比對 lexical 與 canonical 兩種形式；補 root-symlink 測試。

#### I2 / lib/binary/discovery.js:239-255,319-322；lib/binary/probe.js:42,368；index.js:468-477 — 暫時性 probe 失敗被永久快取，且無手動重新檢測入口

- **觸發條件與證據**：`select()` 對任何結果（含 `timeout`／`spawn-failed`）都寫入 `selection` 並永久回傳快取（line 246-249）。`probe.js` 的 `CACHEABLE` 刻意只含 `missing`／`unexecutable`／`unparsable`（line 42），不快取 `timeout`／`spawn-failed`，但 discovery 層的 selection cache 讓它失效。`redetect()`（319-322）全 repo 無 caller（僅定義與 report 提及）；`/basemind-status` 走 `ensureStatus()`，已選取（含失敗）時不會重探。測試甚至把「timeout 只 probe 一次」寫成預期（`test/binary-discovery.test.mjs:245-255`）。
- **預期與實際行為**：Plan §1 要求「暫時錯誤不永久緩存」；Phase 1 要求「可由使用者手動重新檢測並提示重啟」。實際：一次 5 秒 `--version` timeout（防毒首掃、負載高）或暫時 spawn 失敗後，整個 DSH process 內永久失敗；`RETRY_DELAYS_MS` 背景重試只會拿到同一個快取失敗，唯一恢復方式是重啟 DSH，且 UI 沒有重新檢測入口。
- **影響**：暫時故障被升格為永久不可用，BaseMind 工具／CLI／Dashboard 全停用到重啟。
- **最小修復建議**：只快取穩定判定（成功、未批准 major、退役 cache、無法解析）；對 `timeout`／`spawn-failed` 允許下次 select 重試（短 TTL 或嘗試次數上限）；把 `redetect()` 接到 `/basemind-status` 或 Diagnostics 並提示重啟，補對應測試。

#### I3 / index.js:154-166,856；lib/dashboard/service.js:120-133；lib/dashboard/client.js:940 — Dashboard 在 binary 缺失／major 未批准時看不到真正原因

- **觸發條件與證據**：`state.selection` 唯一賦值點是 `index.js:159`，只在 `selection.ok === true` 後執行；發現失敗（binary 缺失、major 未批准、probe 失敗）永遠不會進入 `state.selection`。Dashboard 的 `selection: () => state.selection`（856）因此只拿到 `undefined`；`binarySummary` 的 failure 分支（`service.js:120-133`，含 `path`／`version`／`major`／`reason`／`hint`）成為死碼，client 只顯示 generic reason（`client.js:940`），沒有 Plan 要求的安裝入口與重新檢測。
- **預期與實際行為**：Plan Phase 4 要求 Diagnostics 顯示已選 binary 的路徑／來源／版本／已批准 major／不可用原因與安裝入口。實際顯示 `no BaseMind executable has been selected yet`，把「major 未批准」誤導成「尚未選取」。
- **影響**：Plan 要求的新 Diagnostics 能力在最需要它的失敗狀態下不可用；操作者只能改用 `/basemind-status`。
- **最小修復建議**：失敗結果也寫入 `state.selection`（或讓 Dashboard 讀 `discovery.status()`），binary 卡片渲染 `INSTALL_URL` 與 `hint` 對應動作；補「major 未批准／binary 缺失時 Diagnostics 顯示原因」的 service 測試。

#### I4 / lib/binary/discovery.js:191-199；lib/binary/probe.js:214-218；README.md:69-71 — `.cmd` launcher 的可操作錯誤訊息被丟棄

- **觸發條件與證據**：Windows `.cmd`／`.bat` 路徑含空白或 cmd metacharacter 時，`assertCmdWrappable` 會丟出可操作長訊息；`runProbe` 以 `failure('unexecutable', diagnostic(message))` 存入 `probed.raw`（`probe.js:197,214-218`）。但 discovery 只在 `reason === 'unparsable'` 時引用 `raw`，其餘一律輸出 `the --version probe of … failed (unexecutable)` 並給 `install` 提示。README 卻承諾此情況「rejected with an actionable error」。
- **預期與實際行為**：使用者應看到「cmd.exe wrapper 無法接收此字元，改用不含空白的 `.exe`」；實際只看到 generic probe failed 與「安裝 BaseMind」指引，而安裝不會解決問題。
- **影響**：文件承諾的可診斷性在最常見的 Windows npm global／Program Files `.cmd` 情境消失，使用者可能反覆重裝。
- **最小修復建議**：對所有 probe 失敗附上 sanitize／截斷後的 `probed.raw`（至少 `unexecutable`、`missing`、`spawn-failed`），或把它放進 failure 的 `reason`；補一個含空白的 `.cmd` discovery 測試。

#### I5 / lib/status.js:174-228（另 index.js:950-958）；README.md:181-182；CHANGELOG.md:34-38 — 文件宣稱 `/basemind-status` 會說明 migration 失敗，實際沒有

- **觸發條件與證據**：config migration 失敗（editor 不可用、row 不可尋址、`edit` 拋錯）時，`index.js:950-958` 只寫 logger warning；`statusReport` 完全沒有 migration 欄位，`grep migrat lib/status.js` 只命中 install guidance 的 `migrate` hint。README 與 CHANGELOG 都寫「原因會被 `/basemind-status`／reported」。
- **預期與實際行為**：升級排查時應能從狀態指令看到 migration 結果與原因；實際沒有任何欄位，只有 log。
- **影響**：使用者升級後若舊欄位殘留，找不到文件承諾的說明；文件與程式不一致。
- **最小修復建議**：在 `statusReport` 加入 migration 狀態（`clean`／`migrated`／`unavailable`／`failed` + reason），由 `index.js` 傳入；或把 README／CHANGELOG 改成「只記錄 warning」。補一個狀態測試。

#### I6 / AGENTS.md:91,127-143,165 — repo 規則仍要求已移除的 managed binary／skills sync

- **觸發條件與證據**：AGENTS.md §5 仍要求「保留 `autoProvision: false` 預設值」，並稱 `binaryDownload` 預設 true、由 check-manifest 斷言存在（91）；§8 仍要求 `skills/UPSTREAM.json`、`scripts/sync-basemind-skills.mjs` 與 `npm run check:skills`（132、137）；§9.3 仍稱測試 relay 由插件下載 managed binary（165）。實際上這些模組、腳本與 npm script 已刪除，`check-manifest.mjs:26` 反而反向斷言不得宣告 `binaryDownload: true`。
- **預期與實際行為**：Plan Phase 5 要求更新「相關現行使用文檔」；實際規則文件命令貢獻者恢復已禁止的安裝行為、執行已刪除的 `npm run check:skills`（會直接失敗）。本 session 載入的系統提示即為此份 AGENTS.md。
- **影響**：後續 Agent／維護者依規則操作會產生錯誤變更或直接失敗，且與 v0.2.3 的安全定位衝突。
- **最小修復建議**：更新 AGENTS.md §5／§8／§9.3：移除 managed binary、skills sync、`autoProvision` 段落，改為 discovery／gate／config-migration 契約與新的驗證命令。

#### I7 / lib/status.js:210；index.js:740-762,802-813 — status 在 skills 未註冊時仍顯示 `enabled`

- **觸發條件與證據**：`skillsState = config.skills === false ? 'disabled' : selected && allowed ? 'enabled' : 'unavailable'`，完全沒看 `state.skillsRegistered`；`index.js:802-813` 的 `statusReport` 只傳 `tools`／`cliTool`／`dashboard`，未傳 skills。當 `ctx.skills` 不存在（743-747 只 debug log）或 `registerProvider` 拋錯（759-761 只 warn）時，`/basemind-status` 仍印 `skills: enabled`。
- **預期與實際行為**：Plan §1／Phase 4 要求能力結果只可用／不可用、未探測不生成結果、不得顯示虛假的可用；實際謊報 enabled（CLI／Dashboard 反而用真實註冊狀態）。
- **影響**：使用者排查「為什麼 skill 沒出現」時被誤導；同一份 status 內語義不一致。
- **最小修復建議**：把 `state.skillsRegistered` 傳入 `statusReport`，只有實際註冊成功才顯示 enabled（或分開 configured／registered）；補「skills 未註冊」狀態測試。

## 3. Declined to judge

- DSH v0.2.3-alpha.3 適配（Native／PTC、React 19、Bundle 規則）— Plan 明示延期。
- T04／T07／T11–T16 與效能 10／20／10 對照 NOT RUN — 報告已如實標示，屬已知限制；未發現報告掩蓋可完成的驗證。
- 刪除 managed-binary 模組／測試／workflow、vendored skills、sync 腳本 — 與 Plan 一致，無殘留引用。
- `readVersion`（lib/executable.js:282）與 `selectionPath`／`isRegularFile`（lib/binary/discovery.js:343-356）已無呼叫者 — 報告已列 P3，無行為影響。
- `check-manifest.mjs` 只用 exact line `binaryDownload: true` 反向斷言 — 對本 repo 的守門足夠，不是 runtime 控制。
- 未另存配置備份檔、以 DSH 交易作為備份 — 報告已在人工清單提請裁決，且 DSH 交易含 lock／atomic／rollback。
- 新 stage 的 `docs/2026-11-27-performance-audit-report.md` — 歷史唯讀分析，不影響產品。
- `.cmd` launcher 字元限制本身（拒絕含空白／metacharacter 路徑）— 保持既有行為，只有錯誤訊息呈現列入 I4。

## 4. 未驗證風險與限制

- 真實 DSH Desktop／Agent（T04、T07、T11–T16）與 10／20／10 效能對照仍未執行；本輪未在測試 Desktop 操作（審查唯讀）。
- `configEditor.edit()` 只在測試替身與 DSH 原始碼層核對，未在真實 profile 實跑；無法確認「無 Config 匯出的 bundle-inserted row」在 `fiber.resolveConfig(next)` 的行為（若失敗，migration fail-open 只記 warning，不會破壞 profile）。
- macOS／Linux 未實跑；CI、compat、release workflow 未執行，只做靜態核對與 `test/workflows.test.mjs`。
- `test/dashboard-service.test.mjs` 仍只斷言舊 selection 形狀的 `binary.version`，新增 `path`／`source`／`major`／`approvedMajor` 幾乎沒有單元覆蓋（只有 opt-in `integration-dashboard`），與 I3 的覆蓋缺口一致。
- Report §7 寫「73 個檔案變更」且開頭稱「未 stage」，實際 index 為 85 個檔案且全部 staged — 屬報告書面不一致（可能是報告完成後才 stage），不是程式缺陷；交付前應更新。
- 相容性備註（未升級為 finding）：v0.2.2 的 `resolveLaunch` 允許 `BASEMIND_BIN` 覆寫顯式 `command: basemind`，v0.2.3 改成任何非空 `command` 都算 explicit；若使用者曾明寫預設值又依賴 `BASEMIND_BIN`，行為會改變。另 `BASEMIND_BIN` 只讀 process env，寫在 row `config.env` 不會被 discovery 採用（`env` 語義仍是 relay 子程序環境），但在 README 未明說，容易踩坑。

## 5. 驗證證據

| 檢查 | 結果 | 執行者 |
| --- | --- | --- |
| `npm run check` | PASS — syntax ok 25 files、bundle manifest ok | lead |
| `npm test` | 368 tests／358 pass／0 fail／10 skip | lead |
| `node --test test/binary-discovery.test.mjs test/binary-gate.test.mjs test/config-migration.test.mjs` | 35／35 PASS | lead |
| DSH `configEditor` 契約 | 於 DSH 0.2.2-rc.5 asar 找到 `dsh-config-editor`；`entries()`／`edit(entry, mutator)` 與 `dsh-settings` 用法一致 | lead |
| 真實 BaseMind 0.34.0 integration（`integration`＋`integration-legacy`） | 9／9 PASS | reviewer |
| `npm pack --dry-run`＋`check-pack.mjs` | 35 files PASS | reviewer |
| `DSH_HOME` junction 隔離實驗（I1） | 可選中退役 cache，重現繞過 | reviewer |
| 審查前後工作樹 | 85 個 staged 項目，無 unstaged／untracked；未產生 `pack.json`／`.tgz` | lead |

## 6. 後續建議

1. 交回 Execution Agent 修復 I1–I7；優先 I1（退役 cache 繞過）與 I2（暫時失敗永久化）。
2. 修復後做 scoped re-review：只審 fix diff 與受影響契約（discovery／probe／status／Dashboard／文件），不重審整個 diff。
3. 更新 Execution Report 的檔案數與 staged 狀態描述。
4. 人工審查通過前不 commit／push／publish；本輪未執行任何 Git 寫入。
