# Tasks

## 1. 唯讀查詢基礎

- [x] 1.1 核對 capture-diary-entry 的 D1 schema 與讀取介面在實作分支可用，確認涵蓋 Entry 歸屬日期、建立時間、原文及已送達訊息識別；以 migration 與既有 storage tests 通過作為驗證
- [x] 1.2 先寫失敗測試涵蓋最近 10 個日期、每日筆數與片段、新舊游標，再完成 D1 唯讀查詢；確認測試通過且不修改已存 Entry
- [x] 1.3 先寫失敗測試涵蓋 entry_date 精確篩選、application／owner／guild 範圍、created_at 與 ID 穩定排序及空結果，再完成 D1 唯讀日期查詢；確認測試通過

## 2. Discord 日期索引

- [x] 2.1 新增只在指定伺服器註冊的 /browse，沿用既有擁有者核對；以測試與註冊 dry run 確認目標環境正確，且未授權請求不查 D1
- [x] 2.2 顯示最多 10 個不同日期、筆數與最新 Entry 片段；以自動測試確認排序、片段邊界、空結果及私人回覆
- [x] 2.3 加入較舊／較新日期導覽與日期下拉選單，選取後開啟當日最早一篇全文；以分頁測試確認無重複或漏項，並確認每次元件互動都重新核對擁有者與伺服器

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
- 桌面與手機 Discord 均待測。兩端各用 /browse 翻閱超過十天的日期並選一天，再用 /read 指定同一天，確認最早一篇一致、同日可前後翻篇、長文換行與 emoji 完整。用第二個帳號確認看不到清單及全文，並核對 mention 沒有發出通知。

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

### 2026-12-30 部署前核對（087b2d9）

- 本機 check:environments 通過。兩組 /browse、/read 註冊 dry run 均指向伺服器 1293669304864079945，註冊設定與各自 Worker 一致。
- 本輪目標為 diary-test，DB 綁定 diary-test（48b21345-bf49-4a1e-bf55-3d576ad7c005），應用程式 1567373743917899836。正式 diary-production 的 DB 為 diary-production（bfefbe09-714c-4754-8ad2-44e91e123fa0），應用程式 1567382846253826228。
- 已取得測試操作授權。Discord API 確認 Diary Test 帳號、應用程式、伺服器和擁有者相符，原有 ping、record。Wrangler 確認測試 D1 名稱與 UUID、既有版本 74b5dcdf-62c0-42e1-bbc3-0a28b1792ca2 的 DB 與七項 secret 名稱；測試建置預演通過。正式操作需另行授權。

- [x] 6.1 任何雲端操作前核對所選環境、指令註冊目標、D1 binding、Bot 身分與授權；記錄檢查結果，目標不明時停止
- [x] 6.2 取得測試環境操作授權後，只部署並註冊測試指令；在 Discord 驗證 /browse 與 /read，確認正式設定和資料未變
- [ ] 6.3 另行取得正式環境授權後，部署並註冊正式指令；驗證正式日期瀏覽，並確認測試／正式資料與指令目標隔離

### 6.2 測試部署紀錄

- 2026-12-30 以 087b2d9 部署 diary-test，Wrangler 確認版本 79bf81ab-be76-4b04-9452-471caf7b6fdb 承接 100% 流量。測試指令逐一註冊成功，Discord API 回查 Diary Test 有 /ping、/record、/browse、/read。
- 測試 D1 唯讀統計有 2 個日期、7 篇，單日最多 6 篇。跨頁需至少 11 個日期。本輪操作限測試環境。
- 2026-12-31 擁有者回報桌面與手機功能正常，第二帳號確認看不到日期清單與全文。同帳號從桌面操作時僅桌面顯示回覆，從手機操作時兩端皆可見。
- 日期清單跨頁已有自動測試通過。現有資料只有兩個日期，使用者同意本輪略過跨頁實機測試。
- 2026-12-31 經授權唯讀核對正式環境，與 capture-diary-entry/acceptance.md 及 6.1 比對。diary-production 仍由 e8307181-a0a5-4795-be44-3d833b938fd5 承接全部流量，DB 綁定對應正式 D1，指定伺服器的正式應用程式僅有 /ping、/record。entries 總數仍為 1 筆。僅比對筆數，未讀取原文，無法判定等筆數的內容異動。

### 6.3 正式部署紀錄

- 2026-12-31 取得正式授權後核對 Diary Production、應用程式、伺服器與擁有者。正式建置預演通過，已確認正式 D1 Time Travel 還原書籤可用，前版為 e8307181-a0a5-4795-be44-3d833b938fd5。
- 以 087b2d9 部署 diary-production，版本 e7d5051a-5395-4f61-b1b1-81a9b07e062b 承接 100% 流量，DB 指向正式 D1。未簽章 POST /interactions 回 401。測試版本仍為 79bf81ab-be76-4b04-9452-471caf7b6fdb。
- 正式逐一註冊 /browse、/read，兩組 Discord API 回查各有 /ping、/record、/browse、/read，皆對應各自應用程式及指定伺服器，/read 的 date 必填。
- 正式 D1 首次統計遇到 7500，重試成功。部署前後正式均為 1 天 1 篇，測試均為 2 天 7 篇。兩組應用程式、擁有者、伺服器歸屬不符均為 0 筆。僅查統計。正式 Bot 的日期選單、指定日期全文與私人可見性待擁有者實測。

## 7. 結案

- [ ] 7.1 記錄驗收證據、審查狀態、限制與未測的人工案例；確認每項完成任務都有證據，未執行的任務仍未勾選
