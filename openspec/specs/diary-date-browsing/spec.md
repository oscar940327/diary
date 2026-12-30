# diary-date-browsing Specification

## Purpose

讓日記擁有者能從 Discord 找到有紀錄的日期，依日記日期私下讀取資料庫保存的完整原文，並在需要時跳回已送達的私人頻道訊息。

## Requirements

### Requirement: 瀏覽有日記的日期

系統 SHALL 讓指定伺服器的擁有者使用 /browse 瀏覽有 Entry 的日期。每頁 SHALL 顯示最多 10 個不同的日記歸屬日期，依日期由新到舊排列；每個日期 SHALL 顯示該日 Entry 數量，以及該日最新 Entry 的短片段。日期片段 SHALL 不超過 80 個 Unicode code point，不能改寫或取代保存的原文。結果 SHALL 提供較舊與較新的頁面導覽；翻頁不得重複或漏掉日期。若完全沒有 Entry，系統 SHALL 私下說明目前沒有可瀏覽的日期。

#### Scenario: 顯示最近有日記的日期
- **WHEN** 擁有者使用 /browse，資料庫有多個不連續日期的日記
- **THEN** 系統依日記歸屬日期由新到舊顯示最多 10 個不同日期、每日筆數及該日最新一筆的短片段

#### Scenario: 瀏覽較舊日期
- **WHEN** 目前日期頁之前還有較舊的 Entry 日期，且擁有者選擇較舊頁面
- **THEN** 系統顯示下一批較舊日期，與前頁沒有重複或遺漏

#### Scenario: 沒有任何日記
- **WHEN** 擁有者使用 /browse，但目前沒有任何 Entry
- **THEN** 系統私下說明沒有可瀏覽的日記，不顯示空白或虛構日期

### Requirement: 依日記日期瀏覽完整 Entry

系統 SHALL 讓擁有者以有效的 YYYY-MM-DD 日期使用 /read 查閱該日 Entry。查詢 SHALL 依資料庫的日記歸屬日期篩選，不以建立時間的 UTC 日期取代歸屬日期。日期無效時 SHALL 私下提示正確格式；指定日期沒有 Entry 時 SHALL 私下說明查無日記。若同日有多筆 Entry，系統 SHALL 依建立時間由舊到新逐筆瀏覽，並提供較新與較舊 Entry 的導覽；新增 Entry 不得造成同一段瀏覽中漏看或重複既有 Entry。

#### Scenario: 跨 UTC 日期查閱
- **WHEN** 一筆 Entry 的 UTC 建立日期與日記歸屬日期不同，擁有者查詢其日記歸屬日期
- **THEN** 系統依日記歸屬日期找出 Entry，且不因 UTC 日期不同而漏掉該筆

#### Scenario: 同日有多筆日記
- **WHEN** 擁有者查詢含有多筆 Entry 的日期
- **THEN** 系統一次顯示一筆完整 Entry，標示目前位置與總筆數，並可依建立時間由舊到新前後瀏覽

#### Scenario: 無效日期或沒有結果
- **WHEN** 擁有者輸入格式錯誤或不存在的曆日，或查詢有效日期但該日沒有 Entry
- **THEN** 系統私下說明日期格式錯誤或沒有該日紀錄，不讀取其他日期的內容

### Requirement: 日期瀏覽保留原文與記錄時間

系統 SHALL 從資料庫讀取完整 Original Content 作為 Entry 內容來源；Discord 頻道訊息不存在、無法開啟或沒有已確認訊息識別時，仍 SHALL 提供資料庫保存的完整原文。每筆 Entry SHALL 分別顯示日記歸屬日期與由 created_at 轉換的 Asia/Taipei 記錄時間，不得把記錄時間標示成事件發生時間。顯示長文時 SHALL 遵守 Discord 單則訊息長度限制，保留原文順序且不截斷內容。若資料庫已有已確認送達的 Discord 訊息識別，系統 SHALL 提供對應跳轉連結；無訊息識別時不得捏造連結。

#### Scenario: 完整原文與台北記錄時間
- **WHEN** 擁有者查閱含有中文、換行及 emoji 的 Entry
- **THEN** 系統完整顯示資料庫原文，標示日記歸屬日期與台北記錄時間，且不把該時間稱為事件發生時間

#### Scenario: 頻道訊息已刪除或沒有訊息連結
- **WHEN** Entry 的頻道訊息已不存在，或沒有已確認送達的訊息識別
- **THEN** 系統仍顯示完整原文；只在有已保存識別時提供跳轉連結

#### Scenario: 長文超過單則回覆上限
- **WHEN** Entry 原文超過 Discord 單則回覆長度限制
- **THEN** 系統依序分段私下顯示全部原文，不截斷、不改寫，也不重排

### Requirement: 日期瀏覽僅供擁有者私下使用

系統 SHALL 僅在設定的 Discord 伺服器註冊並接受 /browse、/read，並核對簽章互動中的伺服器與擁有者 ID。日期列表、完整 Entry、錯誤提示與所有分頁結果 SHALL 僅操作者可見。每次按鈕或其他元件互動 SHALL 重新驗證操作者與伺服器；未通過授權時不得讀取或透露日記內容。日期瀏覽 SHALL 不修改日記、顯示狀態或頻道訊息。

#### Scenario: 擁有者使用日期指令
- **WHEN** 指定伺服器的擁有者使用 /browse 或 /read
- **THEN** 系統核對兩個設定 ID，並只向本人顯示日期瀏覽結果

#### Scenario: 非擁有者或錯誤伺服器
- **WHEN** 其他使用者或錯誤伺服器的互動呼叫日期指令或翻頁元件
- **THEN** 系統私下拒絕且不讀取、不透露日記內容，也不修改任何資料

#### Scenario: 日期瀏覽維持唯讀
- **WHEN** 擁有者使用日期列表、查閱 Entry 或翻頁
- **THEN** 系統只讀取查詢所需資料，不建立、更新或刪除 Entry 與頻道訊息
