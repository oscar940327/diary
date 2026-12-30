# Proposal

本 change 已展開規格與實作計畫；目前尚未開始程式實作。

## Why

只知道日期才能呼叫日記還不夠，擁有者也需要看日期列表與內容片段，找回不記得何時寫的紀錄。查到內容後，能接回 Discord 頻道的連續閱讀體驗。

## What Changes

- 以 Discord 的 /browse 列出最近有日記的日期、每日期筆數與最新一筆內容片段；可翻到較舊日期。
- 以 /read 指定日記歸屬日期，從資料庫私下讀取該日完整原文，並依記錄時間瀏覽同日多筆內容。
- 將日記歸屬日期與資料庫建立時間分開呈現；建立時間轉成台北時間，且不當作事件發生時間。
- 對已有已送達訊息識別的片段提供 Discord 跳轉連結；連結失效或沒有連結時，仍以資料庫原文為準。
- 僅允許設定的伺服器擁有者使用，所有結果與分頁互動都只對本人可見。

## Capabilities

### New Capabilities

- diary-date-browsing：列出有日記的日期，並依指定日期私下瀏覽完整 Entry。

### Modified Capabilities

無。新指令沿用既有伺服器與擁有者授權；本 change 新增的查閱行為由 diary-date-browsing 規格定義。

## Impact

會新增 Discord 日期列表與日期查閱指令、D1 唯讀查詢與私人結果呈現。預期沿用 capture-diary-entry 保存的 entry_date、created_at、Original Content 和已確認的 Discord 訊息位置；不增加資料寫入，也不呼叫回答生成模型。

## Non-goals

- 不做網頁日曆或自訂網頁捲動介面。
- 不加入關鍵字搜尋、Agent、日記修改或提醒。
- 不驗證 Discord 頻道訊息目前仍存在，也不嘗試把補寫的訊息插回過去的頻道位置。
- 不修改日記原文、歸屬日期、保存時間或顯示進度。

## Dependencies

- 必要前置：capture-diary-entry 的 D1 runtime 必須在實作基準上可用，能查詢 Entry 日期、建立時間、原文及已確認訊息位置。目前 main 已含該 runtime；PR #6 是文件同步／歸檔，不是程式前置。開始實作前仍須核對實作分支的 schema 與讀取介面。
- 必要前置：沿用 bootstrap-discord-bot 的簽章驗證、伺服器與擁有者授權方式。
- 建議順序：在日記記錄能力後進行，提供日常記錄與按日期回顧的基本流程。
