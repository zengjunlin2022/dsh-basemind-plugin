# dsh-basemind-plugin v0.2.3 — Scoped Re-Review（review 修復輪）

- 日期：2026-11-30
- 基線：`9b74b327524f26b71bdfe5fbac78362fc7c24545`（main，未新增 commit）
- 上一輪 review：[2026-11-30-basemind-decoupling-v0.2.3-review.md](./2026-11-30-basemind-decoupling-v0.2.3-review.md)（0 Critical、7 Important）
- 修復宣稱：[Execution Report §8](./2026-11-30-basemind-decoupling-v0.2.3-report.md)
- Head：目前 index — 88 files changed，+3459 / −14040；全部 staged，無 unstaged／untracked（本報告於審查完成後新增，未 stage）
- 範圍限制：上一輪 index 快照沒有 commit／stash／tree hash，**fix diff 未保存**；本輪只檢查 Report §8 列出的檔案／函式／測試與其直接 caller（discovery、probe、index、status、dashboard service/client、AGENTS.md 與 5 個測試檔），其餘 staged 內容不判。
- 唯讀：審查期間未修改工作樹／index／HEAD；本報告於審查完成後寫入 docs/（untracked）。動態驗證僅在 `os.tmpdir()` 做一次 junction `realpath` 探針後刪除。

## 1. Finding Verdicts

| Finding | Verdict | 證據（阻止原觸發的機制） |
| --- | --- | --- |
| **I1** managedRoot 未 canonicalize，`DSH_HOME` symlink 可繞過 | **ADDRESSED** | [discovery.js:189-194](../lib/binary/discovery.js#L189-L194)：先 `canonicalize(managedRoot)`，再以 lexical／canonical 四種組合 `isInside` 判定；junction 時第 3 項成立即拒絕。測試 [binary-discovery.test.mjs:361-391](../test/binary-discovery.test.mjs#L361-L391) 在舊碼會得到 `ok:true`，新碼拒絕。 |
| **I2** timeout／spawn-failed 被永久快取，redetect 無 caller | **ADDRESSED** | [discovery.js:272](../lib/binary/discovery.js#L272) 只在 `ok===true` 或 `stable===true` 時寫入 selection；[discovery.js:55,213,229](../lib/binary/discovery.js#L55) 只把 missing／unexecutable／unparsable／退役 cache／未批准 major 標為 stable；[ensureStatus:331-334](../lib/binary/discovery.js#L331-L334) 對失敗 selection 先 `redetect()` 再重探。測試 [binary-discovery.test.mjs:257-308](../test/binary-discovery.test.mjs#L257-L308) 在舊碼會失敗。副作用見 §2。 |
| **I3** Dashboard 只看到成功 selection，failure 分支死碼 | **ADDRESSED** | [index.js:156-176](../index.js#L156-L176) 無條件比對並寫入 `state.selection`（含 `ok:false`），只有成功才寫 log、才放行 relay；[service.js:121-150](../lib/dashboard/service.js#L121-L150) 失敗 payload 帶 `reason/hint/installUrl`；[service.js:389-403](../lib/dashboard/service.js#L389-L403) 在 `!usable` 時回局部 payload 且不跑 CLI；[client.js:940](../lib/dashboard/client.js#L940) 顯示 `reason · installUrl`。測試 [dashboard-service.test.mjs:407-456](../test/dashboard-service.test.mjs#L407-L456) 在舊碼會 reject。 |
| **I4** `.cmd` 可操作診斷被丟棄 | **ADDRESSED** | [discovery.js:208-218](../lib/binary/discovery.js#L208-L218) 對任何 `probed.ok !== true` 都接上 `': ' + probed.raw.slice(0,200)`；raw 已在 [probe.js:72-76,197-200,315-321](../lib/binary/probe.js#L197-L200) 去控制字元並截斷。測試 [binary-discovery.test.mjs:393-407](../test/binary-discovery.test.mjs#L393-L407) 斷言 reason 含 `cmd.exe wrapper`。 |
| **I5** status 無 migration 欄位，README 承諾落空 | **NOT ADDRESSED（殘留子觸發）** | status 與 index 主路徑已補：[status.js:218-243,333-345](../lib/status.js#L218-L243)、[index.js:965-975,827](../index.js#L965-L975)。但 [index.js:957-963](../index.js#L957-L963) 在 `ctx.get('configEditor')` 為 undefined／null 時直接 return，不呼叫 `migrateRowConfig`（它會回 `unavailable`，[config-migration.js:104-115](../lib/config-migration.js#L104-L115)），也不設 `state.migration`；因此 row 仍有 5 個退役欄位時，`/basemind-status` 完全不顯示（[status.js:236-243,333](../lib/status.js#L236-L243)），而 [README.md:191-193](../README.md#L191-L193)／[README.zh.md:167-168](../README.zh.md#L167-L168) 仍承諾會說明。`ctx.inject(['configEditor'])`（[index.js:1005-1008](../index.js#L1005-L1008)）只覆蓋「稍後掛載」。 |
| **I6** AGENTS.md 仍要求 managed binary／skills sync | **ADDRESSED** | [AGENTS.md:91](../AGENTS.md#L91) 改為「不安裝、不下載、不更新」與反向斷言；[:136-139](../AGENTS.md#L136-L139) 為 discovery 優先序、暫時失敗可重試、canonical／lexical 比對；[:143](../AGENTS.md#L143) 以注入 seam 模擬；[:167](../AGENTS.md#L167) 測試 relay 使用外部 binary。全檔已無 `autoProvision`／`check:skills`／`UPSTREAM.json`／`sync-basemind-skills`。 |
| **I7** skills 未註冊仍顯示 enabled | **ADDRESSED** | [status.js:210-216](../lib/status.js#L210-L216) 只有 `input.skills.registered === true` 才 `enabled`，否則 `unavailable (not registered)`；[index.js:826](../index.js#L826) 傳 `state.skillsRegistered`，該旗標只在 provider 註冊成功後設定（[index.js:769](../index.js#L769)）。測試 [status.test.mjs:184-209](../test/status.test.mjs#L184-L209)。 |

## 2. New Breakage in the Fix Diff

### Important — `/basemind-status` 在暫時失敗後遺失剛觀測到的原因

- **位置**：[discovery.js:325-348](../lib/binary/discovery.js#L325-L348)（`ensureStatus`）、[discovery.js:291-295](../lib/binary/discovery.js#L291-L295)（`snapshot`）、[status.js:126-134,178](../lib/status.js#L126-L134)。
- **觸發**：一次 `--version` timeout／spawn-failed（正是 I2 要恢復的暫時失敗）後執行 `/basemind-status`。
- **機制**：`ensureStatus` 以 `await Promise.race([select(...), timeout])` 取得結果後丟棄回傳值，直接 `return snapshot()`；新規則不把 transient 結果寫入 `selection`，所以 `selection === undefined`，snapshot 回 `selected:false, reason:'no BaseMind executable has been selected yet'`。修正前此失敗會被快取，狀態頁反而看得到 `the --version probe … failed (timeout)`。
- **影響**：人類診斷指令在最需要原因的暫時失敗情境退化成「尚未選取」，並給出不相關的 install 指引；與 Dashboard（`index.js:167` 已存真實 reason）及 log 不一致。
- **最小修復建議**：`ensureStatus` 保留 `select()` 的回傳值，當 `selection` 仍 undefined 時以該結果組 snapshot（不寫快取）；或讓 `statusReport` 在 snapshot 未選取時回退使用已傳入但未讀取的 `input.selection`（[index.js:818](../index.js#L818)）。補一個斷言 timeout reason 的測試（現有 [binary-discovery.test.mjs:292-308](../test/binary-discovery.test.mjs#L292-L308) 只斷言 `selected:false`）。

### Minor

- **[discovery.js:331-334](../lib/binary/discovery.js#L331-L334)**：失敗 selection 每次 `ensureStatus` 都 `redetect()` 並清 probeCache，無 TTL／退避。已確認唯一 caller 是人類 `/basemind-status`（[status.js:134](../lib/status.js#L134)），Dashboard 走 `state.selection`、不呼叫 ensureStatus，故沒有輪詢迴圈；成本是每次指令最多一次 5 秒 probe。
- **[index.js:166-176](../index.js#L166-L176)**：失敗 selection 變更也會 `readiness.notify()`。listener 只做 bootstrap／skills catalog invalidate；已檢查 `readiness.ok()`、`cliDefinition()`、relay throw、Dashboard 503、成功才寫 log 均不變。
- **I1 測試保真度**：[binary-discovery.test.mjs:361-391](../test/binary-discovery.test.mjs#L361-L391) 用注入的 `canonicalize`（字串替換）模擬 realpath，並用目錄 symlink（Windows 無權限時 `t.skip()`），沒有以預設 `fsp.realpath` 對真實 junction 跑過。reviewer 另行在 `os.tmpdir()` 以 junction 實測，Node `realpath` 確實解析到真實路徑，故生產行為成立；但建議改用 `type:'junction'` 且不注入 canonicalize，避免 Windows CI 整段 skip。

## 3. Test Report Check

- §8 引用的 11 個測試標題全部存在：`binary-discovery.test.mjs:245,257,277,292,361,393`；`dashboard-service.test.mjs:407,428`；`status.test.mjs:184,211,225`。
- 除「stable failure is cached」是守門測試外，其餘在修正前都會失敗（I1 少 canonical root、I2 第二次 select 拿快取、I3 diagnostics 直接 503、I4 reason 無 raw、I5／I7 缺欄位）。
- 測試數一致：28 個測試檔共 378 個 test；lead 實跑 `npm test` = 378 tests／368 pass／0 fail／10 skip，`npm run check` PASS（syntax 25 files、manifest ok）。
- 覆蓋缺口：I3 的 index 失敗寫入（[index.js:156-176](../index.js#L156-L176)）沒有測試；I5 的 index wiring 與 editor 不存在情境沒有測試；`dashboard-service.test.mjs:428` 名稱說「offers the approval step」，但斷言只檢查 reason／major／`installUrl=null`，client 也沒有批准步驟文字。

## 4. Out-of-Scope Observations（非阻塞）

- [status.js:170-171](../lib/status.js#L170-L171) — JSDoc 的 options 仍只列 5 個，未含 `skills`／`migration`／`selection`。
- [index.js:818](../index.js#L818) — 傳入的 `selection` 未被 `statusReport` 使用（也是上列 Important 的修復落點）。
- [client.js:940](../lib/dashboard/client.js#L940) — `installUrl` 以純文字顯示，不是可點連結；approve-major 沒有批准步驟指引。
- [discovery.js:217](../lib/binary/discovery.js#L217) — `.cmd` probe 失敗仍給 `hint: install`，指引會叫使用者重裝，而真正的修法是換路徑／改用 `.exe`。
- [report.md:6,182-183](./2026-11-30-basemind-decoupling-v0.2.3-report.md) — 仍寫「85 個項目」與「review 修復後的新增修改目前為 unstaged」，實際 index 為 88 個 staged、0 unstaged。

## 5. Verdict

**Fix round: Findings remain open** —

1. **I5**：`configEditor` 服務不存在時仍無 status 回報，README 承諾未成立（殘留子觸發）。
2. **新 Important 回歸**：`ensureStatus` 在暫時失敗後回傳「尚未選取」snapshot，`/basemind-status` 遺失 timeout／spawn-failed 原因。

I1–I4、I6、I7 已 ADDRESSED。建議以兩個最小修復處理上述兩項（I5 只在 `hasDeprecatedFields(config)` 為真時設定 `state.migration = {ok:false,status:'unavailable',reason:…}`，避免乾淨配置被誤報；新回歸讓 `ensureStatus`／`statusReport` 保留本次 select 結果），再進行一次只審 fix diff 的 scoped re-review。未 commit／push／publish。
