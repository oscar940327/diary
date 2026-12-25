# Design

## Context

動機與範圍見 proposal.md，外部行為以 specs/diary-date-browsing/spec.md 為準。日期瀏覽預期使用 capture-diary-entry 保存的日記歸屬日期、UTC 建立時間、Original Content 和分段訊息識別；此 change 不負責建立或改寫日記資料。PR #6 只同步／歸檔文件，未帶入 capture runtime；實作前需另外確認目前 main 有可用的資料模型與讀取程式。若沒有，先停下本 change，將 runtime 基礎另行規劃。

## Goals / Non-Goals

**Goals:**

- 用少量 Discord 指令列出有日記的日期，並按日私下讀取完整原文。
- 將日記歸屬日期與資料庫建立時間清楚分開。
- 讓頻道訊息連結成為閱讀捷徑，同時讓 D1 原文不依賴頻道訊息存續。
- 保持查詢唯讀，並沿用擁有者、伺服器與環境限制。

**Non-Goals:**

- 新增資料表、改變 Entry 保存方式或補送日記頻道訊息。
- 以 Discord 頻道內容作為查詢的唯一資料來源。
- 加入關鍵字搜尋、模型呼叫、網站介面或管理他人日記。

## Decisions

### 1. 以兩個指令分開日期索引與單日閱讀

使用 /days 顯示最近 10 個有日記的日期、筆數與該日最新 Entry 的短片段；日期頁以較舊／較新控制項翻頁。每個日期提供開啟該日的操作。使用 /day 搭配必填 YYYY-MM-DD 日期可直接開啟同一個單日閱讀畫面。日期選擇為有效曆日即可；未來日期沒有資料時回覆查無日記，不沿用 /record 的禁止未來日期規則。

日期列表使用日記歸屬日期 entry_date，不使用 UTC created_at 分組。短片段以最多 80 個 Unicode code point 限制，並在有效字元邊界截短；完整內容只在單日閱讀畫面取回。

### 2. 由 D1 提供日記內容與位置

讀取既有 Entry 欄位和已確認送達的訊息位置，不從頻道重建資料，也不新增 migration。日期統計按 entry_date 彙總；單日內容按 created_at 由新到舊排序，再以 Entry ID 作穩定的同時序排序。記錄時間從 UTC created_at 轉成 Asia/Taipei，介面明確標示為「記錄時間」。

系統只根據已保存的 channel ID 與 message ID 產生跳轉連結，不為每筆訊息額外呼叫 Discord 查存活狀態。若訊息刪除，連結可能失效，但完整原文仍由 D1 回傳。查詢只回傳渲染該頁所需的 Entry 與連結資料，不掃描或輸出其他日期的日記內容。

### 3. 用無狀態游標瀏覽日期及同日 Entry

日期索引每頁最多 10 個日期，使用日記日期作 keyset cursor，避免 offset 在新日記寫入後造成重複或跳過。單日畫面一次顯示一筆 Entry；按 created_at 與 Entry ID 的游標提供較新／較舊導覽。游標只編碼日期或排序位置，不攜帶日記原文。每次元件互動都重新核對簽章、伺服器與擁有者，再讀取 D1。

### 4. 私下呈現並完整保留長文

兩個指令與按鈕互動沿用現有 Discord 入口及 owner guard，結果採 ephemeral。完整原文使用 capture-diary-entry 已建立的安全分段呈現方式，遵守 Discord 單則長度上限且不啟用 mention 通知。預覽與原文都不寫入應用程式日誌；唯讀查詢不改變 Entry 或訊息送達狀態。

## Risks / Trade-offs

- 頻道訊息被刪除後，跳轉連結可能失效 → 同一畫面仍提供 D1 完整原文，連結不作為日記存在的判定。
- 日期或單日 Entry 數量成長 → 使用 keyset 分頁與有界頁面；實作前檢查 D1 查詢計畫，必要時才提出獨立且可驗證的索引 migration。
- 私人元件可能被複製或重送 → 每次互動重新驗證 owner、guild 與游標範圍，不信任 custom ID 單獨授權。
- 原文長於 Discord 單則上限 → 重用既有字元安全分段處理，測試中文、換行與 emoji 邊界。
