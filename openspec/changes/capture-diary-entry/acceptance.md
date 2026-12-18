# Stage 6 Acceptance

## Scope and Version

- 2026-12-18 原選 tasks 6.1–6.3；2026-12-19 因使用者新增閱讀者需求，追加完成 3.6 與 4.5，並停在 5.4 獨立審查前。6.4 正式環境與 6.5 最終結案不在本輪範圍。
- 分支：`change/capture-diary-entry`；本輪基準 commit：`f68edd4f5eae06977735f82ae1b86e81d1a07435`，新增程式／文件修改仍未提交。
- Stage 5 舊需求的 Standards／Spec 及第一輪 Follow-up 已通過；本輪開始時六份程式／測試檔 SHA256 與 [review](review.md) 一致。新增閱讀者實作後指紋已變，須在 5.4 另行獨立審查，不能沿用舊結論。
- 本輪允許核對目標後建立／確認測試 D1、套用新增型 migration、設定測試 Worker secrets、dry run 後部署測試 Worker、註冊單一測試 `/record` 並保留 `/ping`。
- 不修改正式環境、不刪資料、不升級付費、不 commit／push／merge；私人紀錄與秘密不得寫入本紀錄。

## Target Check — Pending

下列逐項區分已由 Discord API 確認、使用者提供但尚不可存取的目標，以及未登入查核的 Cloudflare 資源。

| 項目 | 測試 | 正式（僅核對，不修改） |
| --- | --- | --- |
| Worker 設定名稱 | `diary-test` | `diary-production` |
| 歷史入口 | `https://diary-test.oscar940327.workers.dev/interactions` | `https://diary-production.oscar940327.workers.dev/interactions` |
| 入口證據狀態 | Current Application API 回傳入口與歷史網址一致；本輪無簽章 POST 已驗證 401／Invalid request signature，這是部署前既有入口行為 | 歷史紀錄；本輪不修改 |
| Bot application／帳號 ID | API 已確認 `Diary Test`，application／Bot ID 均為 `1567373743917899836` | API 已確認 `Diary Production`，application／Bot ID 均為 `1567382846253826228`；僅唯讀核對 |
| 擁有者／guild／日記頻道 ID | API 確認 guild `1293669304864079945`（這我），guild／application owner 同為 `714779142268256346`，已填本機 owner；新頻道 `1583503861694337065`（diary-test）尚未通過隱私條件，未填部署目標 | 使用者填同一 guild `1293669304864079945`；日記頻道未指定，尚待隔離核對 |
| D1 設定名稱 | 已建立 `diary-test`，APAC；`0001` migration 已套用 | `diary-production` 遠端仍不存在，本輪不建立 |
| D1 設定 ID | `48b21345-bf49-4a1e-bf55-3d576ad7c005`，已寫入測試 Wrangler 設定 | `00000000-0000-0000-0000-000000000003` 是假值，保持不變 |
| 實際 Cloudflare 帳號／方案／可用額度 | Wrangler OAuth 已登入 `10f11581e12008251353b1226fba13db`；使用者在 Dashboard 確認 Workers Free；建立前 D1 數量 0，建立後 1；`d1 info` 顯示讀寫 24 小時用量皆 0，未取得帳號整體剩餘額度 | 同一帳號的 `diary-production` Worker 已存在，正式 D1 仍不存在；本輪不動正式資源 |

私人頻道檢查待取得測試設定後執行：`@everyone` 明確拒絕閱讀；本人與規格指定閱讀者 `1358370042936561809` 的成員覆寫可開放閱讀；只有已核對身分、屬於該環境 Bot 的 managed role 可開放閱讀；其他角色與未列名成員不得獲准。guild owner 為本人，所有角色沒有 Administrator。依現有設計不自動更動 Discord 權限；不藉公開頻道測試失敗。Bot 需安裝並有 View Channel／Send Messages。

## Free Limits Checked

2026-12-18 已讀官方文件；這些是方案上限，並非已確認帳號目前採用的方案或剩餘用量。

| 服務 | Workers Free 公告限制 |
| --- | --- |
| Workers | 每帳號每日 100,000 requests；HTTP request CPU 10 ms；記憶體 128 MB；每 request 50 subrequests |
| D1 每日查詢 | 每帳號每日讀取 5,000,000 rows、寫入 100,000 rows；索引與 migration 亦可能計入讀寫 |
| D1 容量／數量 | 每帳號 10 個資料庫、總共 5 GB；每個資料庫最多 500 MB |

網路／資料庫等待與 CPU 時間不同；兩個環境使用同帳號時須共同考量帳號額度，不能各自當成一份免費額度。到達免費限制不自動升級或清理既有資料。

- [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
- [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/)
- [D1 limits](https://developers.cloudflare.com/d1/platform/limits/)

## Execution Log

| 檢查／操作 | 實際結果 |
| --- | --- |
| 本機既有設定檔 | `.env.registration`、根目錄 `.dev.vars`、兩組 `environments/*/.dev.vars` 均不存在；repo 內只找到假值範例 |
| 當前程序憑證 | 沒有 DISCORD／CLOUDFLARE／CF 前綴的環境變數；未輸出任何秘密值 |
| `wrangler whoami` | 回覆未登入；沒有自動建立臨時預覽帳號或啟動登入 |
| 等待補齊資訊 | 已詢問使用者是否有其他位置的既有設定檔，只需提供路徑；若無則再逐步重新設定 |
| 使用者回覆與本機準備 | 使用者確認需要重新設定；已建立空白的 `environments/test/.dev.vars` 與 `.env.registration`，只含測試設定欄位，Git check-ignore 確認兩檔均被忽略；沒有填入假值當作真實設定，也未建立／修改正式設定檔 |
| 測試 Application ID | 已將使用者提供的 `1567373743917899836` 填入兩份受 Git 忽略的本機測試設定，重新讀取核對一致；未操作 Discord API |
| 使用者完成註冊設定 | 已直接讀取 `.env.registration`：兩組 application／token 均不同、guild 相同；只顯示非秘密 ID 與驗證結果 |
| Discord 身分核對 | 測試與正式的 `GET /applications/@me` 均成功，與本機對應 application ID 一致，公開金鑰不同；測試 `GET /users/@me` 確認為 Bot。正式只讀 application，沒有修改 |
| 本機測試設定同步 | 已從已驗證的測試 API 與註冊檔取得 Application ID、guild ID、Public Key、Bot token，寫入測試 `.dev.vars` 並讀回確認；未輸出 token，正式 `.dev.vars` 保持未建立 |
| 測試 guild／頻道存取 | GET guild／roles 回 404，GET channels 回 403，無法核對閱讀隱私；可能尚未以 bot scope 加入或沒有存取權限，未自行改權限 |
| 既有測試指令 | GET guild commands 只有 `/ping`，ID `1567423721352855613`；尚未註冊 `/record` |
| 使用者完成測試 Bot 安裝 | 使用者回覆已安裝後，GET guild／roles／channels 均成功；測試 Bot 角色沒有 Administrator，guild owner 與 application owner 一致 |
| 隱私配置阻擋 | guild 的 `RhythmFlow` 角色 `1399007449163501593` 有 Administrator；依 Stage 5 的保守設計停止顯示，即使角色未指派仍不接受。看到的兩個文字頻道「機器人報告」與「音樂測試」皆無 permission overwrites，未選定為日記目標 |
| 新頻道複核 | 使用者建立 `diary-test` 文字頻道 `1583503861694337065`。再次 GET guild／roles／channels：管理員角色已不在角色列表，`@everyone` 已明確拒絕 View Channel，Bot 成員已允許 View Channel；但 Bot **角色**仍允許 View Channel，且另一成員 `1358370042936561809` 也被允許 View Channel，兩者都不符合現行 `verifyDiaryChannel()` 的本人／Bot 成員白名單。尚未發送任何日記訊息 |
| 測試 Worker 部署前基線 | 無簽章、無憑證的協定 PING POST 回 401／Invalid request signature；未傳日記，未驗證真實 Discord `/record` |
| 新需求處理 | 使用者已確認額外成員 `1358370042936561809` 可閱讀測試與正式日記頻道；指令與私人回覆仍限本人。已追加完成 Stage 3.6／4.5 的程式、工具及測試；5.4 獨立審查仍待新 session，沒有恢復 Worker 部署或真實驗收。不自動改動 Discord 權限或視為通過 |
| Bot 角色身分複核 | Discord 角色 API 回傳 `Diary Test` 角色 `1583499536288976958`：`managed: true`、`tags.bot_id` 為測試 Bot `1567373743917899836`；已寫入更新後的規格與實作，仍待 5.4 獨立審查 |
| 新增閱讀者實作與本機驗證 | 3.6／4.5 已勾選：指定閱讀者與對應 Bot 管理角色、缺少設定提示、無權操作及兩組環境隔離均有測試。Red／Green 證據：原 `privacy` 拒絕合法頻道、錯誤提示未提閱讀者、工具漏檢缺值／超長／兩組不同 ID；修正後完整 297 tests、typecheck、範例設定檢查與兩組 Worker／註冊 dry run 通過。最後新增兩組 ID 一致性檢查後，相關工具 43 tests 再通過；沒有上傳 secret 或部署 |
| Cloudflare 登入與遠端基線 | 使用者完成 Wrangler 裝置授權；`whoami` 確認單一 Oscar 帳號 ID `10f11581e12008251353b1226fba13db`，已授予 account:read／user:read／workers_scripts:write／d1:write。`d1 list --json` 回 `[]`；`diary-test` 與 `diary-production` 皆有 2026-11-04 舊部署，最新版本分別為 `bc0e3e64-4860-4ee9-9624-df3a077c1b23` 與 `ea96309d-d63e-4d5d-962f-8e94fa733377`。帳號訂閱 API 因缺 Billing Read 回 403，已請使用者在 Dashboard 確認 Workers Free；未建立 D1 或部署 |
| migration 靜態核對 | `0001_create_diary_entries.sql` 只新增 entries／entry_messages 與約束，沒有 DROP 或覆寫原有日記；尚未列出／套用遠端 migration |
| 遠端變更（建立 D1 前） | 尚未建立 D1、上傳 secret、部署、註冊 Discord 指令或修改權限 |
| 使用者核對方案 | 使用者從 Cloudflare Dashboard 回覆 Workers Free；未升級或啟用付費方案 |
| 測試 D1 建立 | 建立 `diary-test`，區域 APAC，UUID `48b21345-bf49-4a1e-bf55-3d576ad7c005`，只更新測試 Wrangler 設定 ID，`DB` binding 及 `remote: false` 保持；正式設定未改 |
| 測試 migration | `d1 info` 確認新庫，遠端待套用僅 `0001_create_diary_entries.sql`；套用成功，重查無待套用，表數由 1 變 3。未查詢日記內容 |
| 本機檢查 | 環境隔離測試 12/12 通過；測試 `/record` 註冊 dry run 通過、未發送 API 註冊。首次 dry-run 打包因沙箱無法讀取跨目錄來源而失敗，改在授權執行環境重跑通過（114.64 KiB，DB binding 指向 diary-test）；沒有部署 |
| 測試 Worker secret 基線 | 只讀列出目前已存在 Application ID／guild ID／owner ID／public key 四個名稱，尚無 Bot token 與日記頻道 ID；未讀取舊值或上傳新值 |

## Task Status

- 6.1：部分核對；兩組 Bot 身分、測試 guild owner、Cloudflare 帳號與使用者確認的 Workers Free、測試 D1 已確認；新增隱私行為仍待 5.4 審查，正式日記頻道仍待確認，不勾選。
- 6.2：測試 D1 與新增型 migration 已完成，測試設定已換真實 D1 ID，本機測試與 dry run 通過；secret、部署與單一 `/record` 註冊尚未做，不勾選。
- 6.3：未開始。部署後一次提供一組手機／電腦操作與預期結果，等待使用者回報後記錄實際結果；未測項目不得冒充通過。
- 6.4／6.5：本輪不執行、不勾選。

## Manual Acceptance — Not Started

以下全部待執行，不是驗收結果。每輪僅帶一組操作，收到回報再繼續。

1. 先確認測試 Bot 的私人 `/ping` 回覆，並開啟／取消 `/record` 表單，確認未產生 Entry 或頻道訊息。
2. 提交日期空白的短文，確認台北日期、私人保存結果、指定私人頻道原文；以僅查詢必要 metadata／筆數的方式核對測試 D1。
3. 手機與電腦、不同指令頻道、補寫過去與拒絕未來日期、空白內容、同日多筆。
4. 接近 4,000 UTF-16 單位的長文、換行與 emoji 分段；通知與連結預覽關閉。
5. 可控的 Bot 發言權限失敗與恢復後按鈕補送、已確認片段不重送、完成後再點不新增日記或訊息；保留閱讀隱私。
6. 提交／按鈕重送；用指定閱讀者帳號確認可讀日記頻道、但不能使用 `/record` 或重試；再用未列名帳號確認不可讀。真實操作無法重現或缺少其中一個帳號時，分別記錄人工未測及既有自動證據。
