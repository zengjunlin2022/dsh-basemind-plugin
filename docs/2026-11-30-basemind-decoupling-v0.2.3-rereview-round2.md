# dsh-basemind-plugin v0.2.3 — Scoped Re-Review（round 2，fix record）

- 日期：2026-11-30
- 範圍：上一輪 [rereview](./2026-11-30-basemind-decoupling-v0.2.3-rereview.md) 提出的
  2 個未結項與 3 個 minor 的 **fix diff**（7 個檔案），不重審整個 v0.2.3 diff。
- 基線：`b292616`（含 round-1 的 7 個 Important 修復）之上的工作樹修改。
- **獨立性聲明**：本輪沒有另行派發 independent reviewer。AGENTS.md §3.4 禁止 Agent
  未經授權自行派發審查子代理，且前一輪 reviewer 是由使用者安排。以下內容是
  **implementer 的自我核對**（修正前先寫失敗測試、修正後跑 targeted 與全量測試），
  不等同獨立 review。交付前若要獨立複核，只需看本檔列出的 fix range。

## 1. Finding 處置

| Finding | Verdict | 修正與證據 |
| --- | --- | --- |
| I5 殘留：`configEditor` 不存在時完全靜默，status 無回報 | **ADDRESSED** | `index.js#scheduleConfigMigration`：editor 缺席且 raw row 仍有退役欄位時寫入 `state.migration = { ok:false, status:'unavailable', reason }`（`??=`，之後掛載的 editor 可覆寫）；乾淨設定不寫、不顯示。`statusReport` 已有對應欄位與指引。測試：`test/index.test.mjs` —「retired fields are reported as unavailable when no config editor exists」「a clean config reports no migration problem when no editor exists」。 |
| 新 Important 回歸：暫時失敗後 `/basemind-status` 顯示「尚未選取」而遺失原因 | **ADDRESSED** | `lib/binary/discovery.js`：投影抽出 `snapshotOf(value)`，`ensureStatus()` 以本次 `select()` 的回傳值建 snapshot（不寫快取）；timeout 未取得值時才顯示「尚未選取」。測試：`test/binary-discovery.test.mjs` —「ensureStatus reports the transient failure it just observed」「ensureStatus still reports a stable failure」。 |
| Minor：失敗 selection 每次 `ensureStatus` 都 redetect、無 TTL | 接受（不改） | 唯一 caller 是人類 `/basemind-status`；Dashboard 走 `state.selection`，不會輪詢。成本上限為每次指令一次 5 秒 probe。 |
| Minor：失敗 selection 變更也 `readiness.notify()` | 接受（不改） | listener 只做 bootstrap／skills catalog invalidate；`readiness.ok()`、`cliDefinition()`、relay throw、Dashboard 503、成功才寫 log 的行為均未變。 |
| Minor：I1 測試用注入 canonicalize、Windows 可能 skip | **ADDRESSED** | 改用真實目錄連結（Windows `type:'junction'`，無需提權）＋匯出的生產 `canonicalizePath`；本機 `pass 25 / skipped 0`。 |
| Out-of-scope：`status.js` JSDoc 選項不全、`statusReport` 未用 `selection` | **ADDRESSED** | JSDoc 補 `skills`／`migration`；移除未使用的 `selection` 參數（index 端同步）。 |
| Out-of-scope：dashboard 測試名稱與斷言不符 | **ADDRESSED** | 改名為「…and the Overview 503 names the approval step」，與實際斷言一致。 |
| Out-of-scope：`installUrl` 純文字、`.cmd` 失敗仍給 install hint | 保留（記錄） | 前者需改寫 client 元件；後者的真正修法已完整寫在 reason 訊息中。兩者皆非阻塞。 |

## 2. 新增／修改的檔案（fix range）

```
index.js
lib/binary/discovery.js
lib/status.js
test/binary-discovery.test.mjs
test/index.test.mjs
test/dashboard-service.test.mjs
docs/2026-11-30-basemind-decoupling-v0.2.3-report.md
```

## 3. 驗證

| 檢查 | 結果 |
| --- | --- |
| `node --test test/binary-discovery.test.mjs` | 25／25 PASS（含真實 junction，0 skip） |
| `node --test test/index.test.mjs` | 37／37 PASS |
| `node --test test/status.test.mjs` | 14／14 PASS |
| `node --test test/dashboard-service.test.mjs` | 20／20 PASS |
| `npm run verify` | PASS — tests 382／pass 372／fail 0／skipped 10 |
| 真實 BaseMind 0.34.0 外部 binary integration | 9／9 PASS |

## 4. 結論

兩個未結項與三個 minor 均已處理，implementer 自檢未發現新的 Critical／Important。
本輪**沒有**獨立 reviewer 複核；`docs/` 中此檔與前一輪 reviewer 的
`rereview.md` 應分開閱讀。
