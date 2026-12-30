# Proposal

## Why

日記已經能在 Discord 記錄和查閱。擁有者需要能帶走一份離線可讀的原文副本，日後即使離開 Discord 也能閱讀。

## What Changes

- 擁有者在指定伺服器執行 `/export`，預設取得全部日記的單一 Markdown 私人附件。
- 可選填起訖歸屬日期。檔案過大時提示縮小範圍，避免把部分資料當成完整副本。
- 每篇保留識別碼、歸屬日期、台北記錄時間和完整原文。排除憑證、頻道資訊與其他帳號資料。
- 匯入、還原、排程備份、外部同步和未來版本歷史另行規劃。

## Capabilities

### New Capabilities

- `diary-record-export`：擁有者私下下載可攜的日記副本。

### Modified Capabilities

無。沿用現行指令驗證與環境隔離。

## Impact

涉及 Discord 指令註冊、Worker 私人回覆、D1 唯讀查詢、Markdown 編碼與操作文件。沿用現有資料表和免費環境。
