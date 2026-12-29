# Tasks

## 1. 唯讀查詢基礎

- [x] 1.1 核對 capture-diary-entry 的 D1 schema 與讀取介面在實作分支可用，確認涵蓋 Entry 歸屬日期、建立時間、原文及已送達訊息識別；以 migration 與既有 storage tests 通過作為驗證
- [x] 1.2 先寫失敗測試涵蓋最近 10 個日期、每日筆數與片段、新舊游標，再完成 D1 唯讀查詢；確認測試通過且不修改已存 Entry
- [x] 1.3 先寫失敗測試涵蓋 entry_date 精確篩選、application／owner／guild 範圍、created_at 與 ID 穩定排序及空結果，再完成 D1 唯讀日期查詢；確認測試通過

## 2. Discord 日期索引

- [x] 2.1 新增只在指定伺服器註冊的 /browse，沿用既有擁有者核對；以測試與註冊 dry run 確認目標環境正確，且未授權請求不查 D1
- [x] 2.2 顯示最多 10 個不同日期、筆數與最新 Entry 片段；以自動測試確認排序、片段邊界、空結果及私人回覆
- [x] 2.3 加入較舊／較新日期導覽與日期下拉選單，選取後開啟當日最新一篇全文；以分頁測試確認無重複或漏項，並確認每次元件互動都重新核對擁有者與伺服器

## 3. 單日 Entry 瀏覽

- [x] 3.1 為 /read 加入必填 YYYY-MM-DD 日期；先寫測試涵蓋有效日、錯誤曆日與無日記日期，再完成私人提示及 entry_date 精確篩選，確認測試通過
- [x] 3.2 一次顯示一筆完整 Entry，標示日記日期、台北記錄時間與已保存訊息連結；以長中文、換行及 emoji 測試確認安全分段後原文完整
- [x] 3.3 為同日多筆 Entry 加入新舊導覽；以穩定游標測試確認新增紀錄時不重複或漏看，並確認每次互動重新授權
- [x] 3.4 驗證頻道訊息缺失或刪除時仍能讀取 D1 原文；以測試確認完整顯示原文，且沒有已保存識別時不產生連結

## 4. 整合驗證

- [x] 4.1 補齊日期邊界、多筆 Entry、空結果、長文、失效連結、mention 抑制與測試／正式隔離的整合測試；確認相關測試套件通過
- [x] 4.2 執行專案定義的型別檢查與 OpenSpec strict validation；確認兩者通過，並檢查最終差異沒有無關檔案
- [ ] 4.3 在測試環境用桌面與手機完成已選定的 Discord 驗收；記錄指令、分頁、私人可見性與完整原文結果，清楚標明未測案例

### 2026-12-30 Stage 4 驗收紀錄

- 本機以 411d82a 加上本次未暫存差異驗證。npm test 共 328 項通過，npm run typecheck、OpenSpec 嚴格驗證及 git diff --check main 通過。
- 桌面與手機 Discord 均待測。兩端各用 /browse 翻閱超過十天的日期並選一天，再用 /read 指定同一天，確認最新一篇一致、同日可前後翻篇、長文換行與 emoji 完整。用第二個帳號確認看不到清單及全文，並核對 mention 沒有發出通知。

## 5. 獨立 Change Review

- [x] 5.1 在新 session 使用 code-review，固定 main 基準與實作 HEAD；審查授權、私人回覆、D1 查詢界線、分頁、長文與失效連結，並記錄 findings

### 2026-12-30 Change Review

- 固定 main 9024a5ddda72438d50ddb13ce780240ec06bb498 與實作 HEAD 8ad3ccaf595f776d9aed71d4e63d711e11a692db，比較三點差異。依 diary-date-browsing 全部需求核對授權、私人回覆、D1 範圍、雙向分頁、原文與失效連結。依使用者同意，4.3 留待測試部署後驗收。
- Spec（Should Fix）：src/entry-storage.ts:215–247 在日期超過十天時取回最多 11 篇全文才截短，違反設計第 1、2 節的讀取範圍。4,000 字原文的私人 embed 已有本機測試，實機呈現待 4.3。
- Standards（Optional）：src/entry-storage.ts:132 的整日查詢只有測試使用，排序需另行維護。src/discord.ts:274、281、286 重複選擇提示回覆方式，調整時可能漏改。兩項均延後，保留既有查詢測試與提示行為。

- [x] 5.2 以針對性測試修正所有 Must Fix findings，完成要求的 follow-up review；確認驗收前沒有未解的 Must Fix

### 2026-12-30 Follow-up Review

- 以同一 main 為基準，複查 8ad3cca 加上 src/entry-storage.ts 未暫存差異（8ddd233 → 5f0fc01）。listEntryDateSummaries 先統計最多 11 天，再由 D1 回傳最多 10 天、每篇最多 80 個 Unicode code point 的預覽。核對日期與原文子查詢的環境、擁有者及伺服器條件，以及雙向游標與排序。Should Fix 已解決，無未解 Must Fix。
- tests/entry-storage.test.ts:233、296 與 tests/days.test.ts:193 覆蓋預覽邊界及分頁。初跑 Wrangler 預設目錄權限造成 6 項失敗，將 XDG_CONFIG_HOME 指向暫存目錄後 npm test 全部 328 項通過。型別檢查、OpenSpec 嚴格驗證與 git diff --check 通過。實機驗收仍待 4.3。

## 6. 環境驗收與上線

- [ ] 6.1 任何雲端操作前核對所選環境、指令註冊目標、D1 binding、Bot 身分與授權；記錄檢查結果，目標不明時停止
- [ ] 6.2 取得測試環境操作授權後，只部署並註冊測試指令；在 Discord 驗證 /browse 與 /read，確認正式設定和資料未變
- [ ] 6.3 另行取得正式環境授權後，部署並註冊正式指令；驗證正式日期瀏覽，並確認測試／正式資料與指令目標隔離

## 7. 結案

- [ ] 7.1 記錄驗收證據、審查狀態、限制與未測的人工案例；確認每項完成任務都有證據，未執行的任務仍未勾選
