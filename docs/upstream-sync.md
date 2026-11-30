# 同步下一個 BaseMind 官方版本

本文件是「BaseMind 升版」的操作清單。版本事實只在 [`lib/upstream.js`](../lib/upstream.js) 的 `UPSTREAM` 常數；它只是**測試與文件的出處記錄**，不是執行期限制。插件本身不讀它來決定要跑哪個 BaseMind、也不下載或安裝任何版本。

## 適用範圍

- **0.x 升版（含新的 minor）**：插件不需要跟著發布。使用者換掉本機的 BaseMind 後重啟 DSH 即生效；本清單只用來更新「已驗證版本」與 fixtures。
- **新的 SemVer major**：使用者的 `approvedMajor` 需要人工確認。插件不會自動批准，也不會因為上游升 major 而改變行為。

## 執行期行為（先確認沒有回歸）

- 探索順序固定為：顯式 `command` → `BASEMIND_BIN` → `PATH`。顯式值無效直接報錯，不 fallback。
- 只依 `decideMajor()` 做 major 閘門；同 major 的任何 minor／patch 都直接可用。
- 舊 managed cache（`$DSH_HOME/cache/dsh-basemind-plugin/managed-binaries/`）不遍歷、不執行、不刪除；顯式路徑指進去會被拒絕並提示遷移。

## 步驟

1. **準備一個外部安裝的 BaseMind**
   - 依官方指引安裝到隔離位置（例如測試環境的 `basemind/bin/`），**不要**放進插件的舊 cache 目錄。
   - 確認 `<exe> --version` 輸出 `basemind X.Y.Z`；這是插件的版本探測契約。

2. **更新單一來源（只有在重取測試證據時才需要）**
   - 修改 [`lib/upstream.js`](../lib/upstream.js) 的 `version`、`tag`、`commit`。
   - 不改 `package.json` 的 `version`（那是插件版本）。

3. **採集 fixtures（僅在 MCP tool 面真的變動時）**
   - 以隔離的 `BASEMIND_DATA_HOME`／`BASEMIND_COMMS_DIR` 啟動新 binary，採集 `tools/list` 與 server instructions，存成 `fixtures/basemind-<version>-{tools.json,instructions.txt}`。
   - 舊版 fixture 保留作回歸資產；不要手寫或推測內容。
   - fixture 只需要 `tools/list` 與 instructions；插件的 skills 已不再複製上游內容。

4. **跑 gate**

   ```bash
   npm run check
   npm run check:pack
   npm test
   BASEMIND_BIN=<external exe> BASEMIND_REQUIRE_INTEGRATION=1 \
     node --test test/integration.test.mjs test/integration-legacy.test.mjs
   ```

   - `BASEMIND_REQUIRE_INTEGRATION=1` 會把 skip 變成 fail，release gate 不能靠 skip 通過。
   - 真實 BaseMind 的冷啟動索引是空的；integration 會輪詢 `index_status` 等它就緒，**不呼叫 `index_rescan {}`**。

5. **更新文件**
   - README（兩語言）的「已驗證版本」與驗證範圍；CHANGELOG 對應版本段落。
   - 不要把未實測的作業系統寫成已驗證。

## 不要在升版時做的事

- 不新增下載、安裝、更新、版本輪詢或 managed cache 邏輯。
- 不把 `latest` 當成自動下載目標，不從上游 main 分支取任何內容。
- 不自動執行 `scan`／`rescan`／`comms stop`／`cache clear`／`memory clear`／`upgrade`。
- 不刪除使用者舊的 managed binary 快取目錄；那是使用者自己的資料。
- 不改 `engines.dsh` 來宣稱尚未驗證的 DSH 版本。
