# Stage 6 Acceptance

## Scope and Version

- 2026-12-18 原選 tasks 6.1–6.3；2026-12-19 因使用者新增閱讀者需求，追加完成 3.6 與 4.5，並完成 5.4 獨立審查。使用者於 2026-12-19 另行授權並完成 Stage 6.4 正式 rollout 與 Stage 6.5 結案。
- 分支：`change/capture-diary-entry`；Follow-up 審查基準為 `f68edd4f5eae06977735f82ae1b86e81d1a07435`、待審版本為 `07528ac7bc258c2bf73c94036769a84f550df1f2`。正式 Worker 由 HEAD `07528ac7bc258c2bf73c94036769a84f550df1f2` 上的未提交工作樹建置，包含 `src/record-capture.ts` 診斷與正式環境設定變更；未提交、未 push。
- Stage 5.4 已針對新增閱讀者需求完成獨立 Change／Follow-up Review；審查基準、待審版本及處理結果見 [review](review.md)。
- 本輪允許核對目標後建立／確認測試 D1、套用新增型 migration、設定測試 Worker secrets、dry run 後部署測試 Worker、註冊單一測試 `/record` 並保留 `/ping`。
- Stage 6.2／6.3 時不操作正式環境；2026-12-19 使用者另行授權 Stage 6.4 正式 rollout。本紀錄不保存私人日記內容或秘密值；不刪資料、不升級付費、不 commit／push／merge。
- 2026-12-19：Stage 6.2–6.4 已完成；Stage 6.3 測試環境情境、Stage 6.4 正式核心流程及資料隔離均有驗收證據。指定閱讀者無法操作擁有者的私人按鈕與部分送達後重試以自動測試驗證，未在真實 Discord 製造部分送達失敗。Stage 6.5 最終環境、時間、未測情境與回復資訊見本紀錄末段。

## Stage 5.4 and 6.1 Target Verification — Complete

以下記錄兩組 Discord API 權限、Cloudflare 資源與配置目標的唯讀查核結果；正式環境沒有被修改。

| 項目 | 測試 | 正式（僅核對，不修改） |
| --- | --- | --- |
| Worker 設定名稱 | `diary-test` | `diary-production` |
| 最新已部署版本 | `157df2c9-d4b4-4af6-bea3-5c4b2beeae32`，2026-11-04 06:17 UTC，100% | `5021c2d7-255f-4aed-86d7-4410e533bf8a`，2026-11-04 09:57 UTC，100% |
| 歷史入口 | `https://diary-test.oscar940327.workers.dev/interactions` | `https://diary-production.oscar940327.workers.dev/interactions` |
| 入口證據狀態 | Current Application API 回傳入口與歷史網址一致；本輪無簽章 POST 已驗證 401／Invalid request signature，這是部署前既有入口行為 | 歷史紀錄；本輪不修改 |
| Bot application／帳號 ID | API 已確認 `Diary Test`，application／Bot ID 均為 `1567373743917899836` | API 已確認 `Diary Production`，application／Bot ID 均為 `1567382846253826228`；僅唯讀核對 |
| 擁有者／guild／日記頻道 ID | API 核對 guild `1293669304864079945`、owner `714779142268256346`；目標頻道 `1583503861694337065`（`diary-test`），讀者 `1358370042936561809`。最新 API 檢查確認 `@everyone` 拒絕查看，指定讀者與對應 Bot 可讀，沒有其他閱讀授權或 Administrator | guild `1293669304864079945`、頻道 `1583547233222004736`、讀者 `1358370042936561809`；安裝 `Diary Production` 後 Bot／channel／guild／roles API 均回 200，owner、指定讀者與 Bot 可讀，`@everyone` 拒絕查看，無其他讀者及 Administrator；正式頻道隱私檢查通過 |
| D1 設定名稱 | 遠端 `diary-test` 存在，APAC，3 張表；`0001` migration 已套用，無待套用 migration | 遠端 `diary-production` 不存在；設定中的 UUID 是範例假值 `00000000-0000-0000-0000-000000000003`，不使用、不建立 |
| D1 設定 ID | `48b21345-bf49-4a1e-bf55-3d576ad7c005`，與遠端資源一致 | `00000000-0000-0000-0000-000000000003`，僅佔位值 |
| 實際 Cloudflare 帳號／方案／可用額度 | Wrangler OAuth 帳號 `10f11581e12008251353b1226fba13db`；使用者於 2026-12-18 在 Dashboard 確認 Workers Free。最新 `d1 info` 顯示最近 24 小時讀 10 rows、寫 15 rows、讀查詢 9 次、寫查詢 4 次、資料庫大小 45,056 bytes；未取得帳號整體剩餘額度 | 同一帳號的 `diary-production` Worker 有舊部署紀錄；正式 D1 尚未建立，留待 Stage 6.4；本輪沒有修改正式資源 |

2026-12-19 最新只讀 Discord API 核對：兩組 Bot／guild／owner／文字頻道與設定相符；兩組 `@everyone` 均明確拒絕 View Channel，指定閱讀者與對應 Bot 可讀，沒有其他閱讀授權或 Administrator。Bot role 的 `managed`／`tags.bot_id` 身分符合各自 Bot，且只有 View Channel、Send Messages，沒有 Administrator。兩組頻道隱私檢查均通過；沒有發送日記或修改 Discord 權限。

## Free Limits Checked

2026-12-19 複核官方文件；方案上限與帳號實際用量分開記錄。帳號 Workers Free 方案由使用者 2026-12-18 在 Dashboard 確認；未取得帳號整體剩餘用量。

| 服務 | Workers Free 公告限制 |
| --- | --- |
| Workers | 每帳號每日 100,000 requests；HTTP request CPU 10 ms；記憶體 128 MB；每 request 50 subrequests |
| D1 每日查詢 | 每帳號每日讀取 5,000,000 rows、寫入 100,000 rows；索引與 migration 亦可能計入讀寫 |
| D1 容量／數量 | 每帳號最多 10 個資料庫、總共 5 GB；每個資料庫最多 500 MB |

網路／資料庫等待與 CPU 時間不同；兩個環境使用同帳號時須共同考量帳號額度，不能各自當成一份免費額度。到達免費限制不自動升級或清理既有資料。

- [Workers limits（2026-12-17 更新）](https://developers.cloudflare.com/workers/platform/limits/)
- [D1 pricing（2026-10-30 更新）](https://developers.cloudflare.com/d1/platform/pricing/)
- [D1 limits（2026-11-30 更新）](https://developers.cloudflare.com/d1/platform/limits/)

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
| 2026-12-19 正式本機設定 | 使用者建立正式 `environments/production/.dev.vars` 後，第一次檢查發現沿用測試 Public Key；使用者更新為正式 App 的值。之後 `npm run check:environments` 通過：ID 格式與兩環境隔離、application／guild／Bot token 與 registration 對應及兩組 dry run 均通過；Public Key 僅核對格式和未共用，未以 Discord API 獨立確認其值。過程沒有輸出 token，沒有上傳 secret |
| 2026-12-19 實際環境目標 | `node scripts/check-environments.ts` 輸出測試 Worker `diary-test`／App `1567373743917899836`／guild `1293669304864079945`／D1 `diary-test`／channel `1583503861694337065`；正式 Worker `diary-production`／App `1567382846253826228`／同 guild／設定 D1 `diary-production`（遠端不存在）／channel `1583547233222004736`；兩組讀者均為指定 ID `1358370042936561809`。不含秘密 |
| 2026-12-19 Cloudflare D1 inventory | `wrangler d1 list --json` 只列出測試 D1 `48b21345-bf49-4a1e-bf55-3d576ad7c005`；正式 D1 不存在。最新 `d1 info` 確認測試庫 APAC、3 張表、45,056 bytes，最近 24 小時 10 rows read／15 rows written、9 次讀查詢／4 次寫查詢。`d1 migrations list` 顯示無待套用 migration；未查詢日記內容或修改資源 |
| 2026-12-19 Cloudflare Worker inventory | Wrangler 部署清單確認 `diary-test` 最新版本 `157df2c9-d4b4-4af6-bea3-5c4b2beeae32` 及 `diary-production` 最新版本 `5021c2d7-255f-4aed-86d7-4410e533bf8a` 均為 100%；兩者最後部署時間為 2026-11-04。僅列出版本資訊，未部署 |
| 2026-12-19 Discord 權限 API 核對 | 測試與正式 Bot／channel／guild／roles API 均回 200；兩環境 target、owner、指定閱讀者、@everyone 拒絕查看、Bot 對應管理角色及最小權限均符合，沒有其他閱讀授權或 Administrator |
| 2026-12-19 使用者調整後重查 | 正式 `.dev.vars` 仍指向 channel `1583547233222004736`；正式 Bot identity 200 且符合 App，但 channel GET 仍回 403、guild／roles GET 仍回 404。正式頻道存取與隱私仍未驗證；未修改 Discord 設定 |
| 2026-12-19 測試頻道權限修正後 | 測試與正式兩組 API／權限檢查均通過；`@everyone` 拒絕查看、指定閱讀者與對應 Bot 可讀、沒有其他讀者 grant 或 Administrator。沒有發送日記或更改 Discord 設定 |
| 2026-12-19 Stage 6.2 測試 D1 與 migration | Wrangler 確認測試 D1 `diary-test`／`48b21345-bf49-4a1e-bf55-3d576ad7c005`，APAC、3 張表；遠端 `d1 migrations list` 顯示沒有待套用 migration，因此沒有執行 migration 或變更資料 |
| 2026-12-19 Stage 6.2 Worker secrets | `npm run check:environments` 通過，測試目標與設定相符；`git check-ignore` 確認測試 `.dev.vars` 被忽略。`wrangler secret bulk` 成功設定 7 個 `diary-test` secrets；只記錄數量，不記錄秘密值 |
| 2026-12-19 Stage 6.2 dry run 與部署 | `npm run build:test` dry run 通過，輸出確認唯一 D1 binding 為 `diary-test`；`wrangler deploy --config environments/test/wrangler.jsonc` 成功，Worker `diary-test` 版本 `a89f7e11-1930-49af-a0b8-b604efe28a90` 為 100%。正式 Worker 仍是 `5021c2d7-255f-4aed-86d7-4410e533bf8a`；正式 D1／設定未修改 |
| 2026-12-19 Stage 6.2 Discord 指令註冊 | 註冊 dry run `npm run register:record -- --env test --dry-run` 通過，未呼叫 API；註冊前測試 guild 只有 `/ping`。`npm run register:record -- --env test` 成功，之後 Discord API GET 200 並列出 `/ping`（`1567423721352855613`）與 `/record`（`1583568921087180932`）。沒有執行指令或開始 Stage 6.3 人工驗收 |
| 2026-12-19 Stage 6.3 首輪人工驗收 | 測試伺服器 `/record` 私人表單可開啟；關閉表單後未保存。送出日期留白的短文時，Discord 顯示「出問題了，再試一次」。測試 Worker 即時 log 兩次記錄 `RECORD_ACKNOWLEDGMENT_FAILED`；只查 D1 擁有者範圍的筆數與時間，結果為 0 筆，沒有讀出日記內容。程式目前未記錄 Discord 回覆的 HTTP 狀態或錯誤碼，因此根因尚未確認；已停止再次提交，Stage 6.3 未通過、未勾選 |
| 2026-12-19 Stage 6.3 診斷重試 | 診斷版 Worker `933a421c-53ef-468b-9cc6-e1fa1874a52d` 的 log 顯示 `reason: network`、`elapsedMs: 0`，沒有收到 HTTP 狀態；重查 D1 仍為 0 筆。為辨別本機錯誤與連線錯誤，增加安全的 `errorName`、格式受限的 `causeCode` 及小數耗時；`typecheck` 與 test dry run 通過，僅測試 Worker 更新為 `b285f17a-12d0-4843-b1cc-0f773fff6929`。目前新版本的即時 log 已開啟，尚待一次提交確認錯誤類型；沒有讀出日記內容 |
| 2026-12-19 Stage 6.3 根因與測試設定修正 | 新版 log 顯示 `TypeError`、沒有 `causeCode`，D1 仍為 0 筆。確認 `environments/test/wrangler.jsonc` 的相容日期為 `2026-10-30`，而 `src/record-capture.ts` 的 `fetch` 使用 `redirect: 'error'`；Cloudflare 文件指出舊相容日期未啟用 `fetch_redirect_error` 時，`fetch` 會在送出前以 `TypeError` 拒絕。只在測試設定加入此旗標，dry run 通過並部署測試 Worker 版本 `74b5dcdf-62c0-42e1-bbc3-0a28b1792ca2`；正式設定未修改。新版本即時 log 已開啟，等待重測；尚未確認保存與頻道顯示。參考：[Cloudflare Request redirect 設定](https://developers.cloudflare.com/workers/runtime-apis/request/) |
| 2026-12-19 Stage 6.3 日期留白短文成功 | 使用者回報提交成功；D1 僅查必要 metadata：`entry_date` 為 `2026-12-19`、`display_status` 為 `sent`，1 個訊息片段且 1 個已送達。Worker log 無確認失敗；沒有讀取或記錄日記內容。此情境通過，其他 Stage 6.3 情境仍待驗收 |
| 2026-12-19 Stage 6.3 `/ping` 回歸 | 使用者確認私人 `/ping` 顯示 `Pong!`；測試 Worker 即時 log 顯示互動入口回應成功。未查閱或修改日記資料 |
| 2026-12-19 Stage 6.3 未來日期拒絕 | 使用者確認填入 `2026-12-20` 的表單被拒絕；唯讀 D1 aggregate 顯示擁有者仍只有 1 筆今日 Entry、未新增未來日期紀錄。沒有讀取日記內容 |
| 2026-12-19 Stage 6.3 補寫過去日期 | 使用者回報補寫 `2026-12-18` 成功；D1 metadata 顯示該 Entry 日期為 `2026-12-18`、`display_status` 為 `sent`，1 個訊息片段且 1 個已送達。另一筆今日 Entry 仍存在；沒有讀取日記內容 |
| 2026-12-19 Stage 6.3 手機與同日多筆 | 使用者依步驟從手機送出第二筆今日紀錄並回報成功；D1 metadata 確認 `2026-12-19` 有兩筆不同建立時間的 Entry，兩筆均為 `sent`，各有 1 個已送達訊息片段。`(1/1)` 是每筆 Entry 的分段編號，不是每日序號；沒有讀取日記內容 |
| 2026-12-19 Stage 6.3 空白內容拒絕 | 使用者確認空白日記內容無法送出；測試 Worker 收到互動但沒有錯誤 log，唯讀 D1 aggregate 仍為 3 筆（今日 2 筆、補寫 1 筆），未新增 Entry。沒有讀取日記內容 |
| 2026-12-19 Stage 6.3 不同指令頻道保存 | 使用者回報在另一個文字頻道使用 `/record` 通過；即時 log 顯示表單互動與提交，D1 最新 metadata 顯示 `entry_date` 為 `2026-12-19`、`display_status` 為 `sent`，1 個訊息片段且 1 個已送達。這次實際完成保存，不算作取消；沒有讀取日記內容 |
| 2026-12-19 Stage 6.3 長文、提及與連結預覽 | 使用者回報 3,900 UTF-16 單位的測試文字提交成功；D1 metadata 顯示 `display_status` 為 `sent`，2 個訊息片段均已送達。後續測試 `@everyone` 與 `https://example.com`：使用者確認沒有收到提及通知；截圖顯示沒有連結預覽卡片。訊息仍以提及樣式呈現，這不代表已發送通知；`sendEntryMessage()` 設定 `allowed_mentions: { parse: [] }`。沒有讀取日記內容 |
| 2026-12-19 Stage 6.3 指定閱讀者權限 | 使用者使用指定閱讀者帳號確認看得到 `#diary-test` 的測試日記訊息；同一帳號執行 `/record` 後回報收到私人拒絕回覆，未開啟表單。因該帳號看不到擁有者的私人重試按鈕，另以指定閱讀者 ID 的自動回歸測試確認重試被拒絕且不碰 D1／Discord |
| 2026-12-19 Stage 6.3 未列名帳號 | 使用者使用未列名帳號確認看不到測試伺服器的 `#diary-test` 頻道；沒有調整任何權限 |
| 2026-12-19 Stage 6.3 可控發言權限失敗與恢復 | 使用者將測試 Bot 成員覆寫的 `Send Messages` 設為拒絕並保留 `View Channel`；提交測試 Entry 後，收到預期的私人失敗回覆與「重試顯示」按鈕。使用者接著還原權限並按按鈕，回報重試通過；成功後再次按按鈕，私人回覆仍顯示已保存並已顯示，截圖中日記頻道只有一則對應訊息。額外 D1 metadata 查詢未能完成，因此未獨立核對是否新增 Entry；沒有讀取日記內容 |
| 2026-12-19 Stage 6.3 指定閱讀者重試自動驗證 | 新增 `tests/record.test.ts` 案例，以指定閱讀者 ID 送出重試互動，核對收到私人拒絕回覆，且不讀取 D1、不呼叫 Discord 出站 API。指定閱讀者看不到擁有者的 ephemeral 按鈕，因此此路徑以自動測試驗證 |
| 2026-12-19 Stage 6.3 相關自動檢查 | `tests/record.test.ts` 89 項、`tests/entry-display.test.ts` 36 項與 `npm run typecheck` 通過；`npx openspec validate capture-diary-entry --strict` 與 `git diff --check` 通過。Workers 測試工具有沙箱無法讀取父目錄的靜態分析警告，測試仍完整執行。部分送達後只補送未確認片段由 `entry-display.test.ts` 覆蓋；本輪未人為製造真實 Discord 的中途分段失敗 |

## Task Status

- 5.4：Change Review 與 Follow-up Review 已完成；兩組正式 Discord API 隱私核對、設定檢查與相關程式／文件證據符合要求，Should Fix「指定閱讀者重試」測試缺口已記錄並延至 6.3 驗收。完成並勾選。
- 6.1：Workers Free 與官方免費額度、兩組 Worker 部署／Bot／guild／D1／頻道目標、指定閱讀者與 Bot 權限均已唯讀核對；正式 D1 尚未建立，留待 6.4。完成並勾選。
- 6.2：測試 D1 與 migration 已確認，沒有待套用 migration；測試 Worker 7 個 secrets 已設定，dry run 與測試部署通過，單一 `/record` 已註冊且 `/ping` 保留。正式 Worker 版本未變；Stage 6.2 完成並勾選。
- 6.3：已完成。手機／電腦、不同指令頻道、表單取消與驗證、今天／補寫／未來日期、同日多筆、長文分段、mention／預覽抑制、權限失敗與重試、`/ping`、指定閱讀者及未列名帳號的可見性均有驗收結果。指定閱讀者操作重試按鈕無法在 Discord UI 手動重現，新增指定 ID 回歸測試，確認私下拒絕且不碰 D1／Discord；部分送達後只補送未確認片段由自動測試覆蓋。相關 89 個 record tests、36 個 display tests、typecheck 與 OpenSpec strict validation 通過。權限失敗／重試的部署 D1 筆數未獨立查詢，因本機 Wrangler 查詢受沙箱限制；自動測試使用隔離本機 D1，未讀取私人日記內容。
- 6.4：完成。正式 Worker/D1/migration/指令與核心人工流程通過，正式資料與測試資料筆數分開核對。
- 6.5：完成。環境、版本與時間、驗收結果、未測項目、回復方式與限制均已記錄；tasks 29/29。

## Stage 6.3 Manual Acceptance — Complete

每輪僅帶一組操作，收到回報再繼續；以下註明已驗收結果的項目除外。

1. 私人 `/ping` 已回覆 `Pong!`；`/record` 私人表單已開啟，關閉表單後沒有 Entry 或頻道訊息。
2. 日期留白短文已保存並顯示；D1 metadata 顯示日期 `2026-12-19`、狀態 `sent`，1 個訊息片段送達。只讀 metadata，沒有讀取日記內容。
3. 未來日期 `2026-12-20` 已拒絕且未新增 Entry；補寫 `2026-12-18` 已成功並顯示；手機記錄成功，同日多筆均獨立保存並顯示；空白內容拒絕且未新增 Entry；另一指令頻道的 `/record` 保存與顯示成功。
4. 3,900 UTF-16 單位長文含換行與 emoji，已分成 2 段送達；`@everyone` 沒有觸發通知，連結沒有預覽卡片。
5. Bot 成員覆寫暫時拒絕 `Send Messages`、保留 `View Channel` 後，私人失敗提示與按鈕通過；還原權限後重試成功。成功後再按一次，截圖中仍只有一則頻道訊息。部署 D1 筆數未獨立核對；本機自動測試驗證重試沿用同一 Entry，已確認片段與完成後重試不重送。
6. 指定閱讀者帳號可讀頻道但 `/record` 被拒絕；未列名帳號看不到頻道。指定閱讀者無法看到擁有者的私人重試按鈕，因此以指定 ID 的自動案例驗證拒絕且不碰 D1／Discord。提交／按鈕重送及部分送達後重試的自動測試均通過。

## Stage 6.4 Production Rollout — Complete

- 使用者於 2026-12-19 明確授權正式 rollout。建立前的遠端 D1 inventory 只有 `diary-test`，沒有正式 D1 或既有正式日記資料，因此沒有既有資料需要匯出或還原；未刪除資料或升級方案。
- 正式 D1 `diary-production` 已建立，ID `bfefbe09-714c-4754-8ad2-44e91e123fa0`；只套用新增型 `0001_create_diary_entries.sql`，migration list 現在沒有待套用項目。
- 正式 Worker 設定改用上述正式 D1，並加入已在測試環境確認所需的 `fetch_redirect_error` 相容旗標。正式 build dry run 通過，唯一 D1 binding 為 `diary-production`。
- 若需回退 Worker 程式，部署前版本 `5021c2d7-255f-4aed-86d7-4410e533bf8a` 仍可作為程式回復點；回退程式不刪除或回退 D1 資料及 migration。
- 從被 Git 忽略的正式 `.dev.vars` 設定 7 個 Worker secrets；只核對名稱與成功結果，沒有輸出或記錄秘密值。
- 正式 `diary-production` 已部署，版本 `e8307181-a0a5-4795-be44-3d833b938fd5`。Discord 正式 guild command API 確認 `/ping` 與 `/record` 都存在；註冊 `/record` 前先通過 dry run，沒有覆寫 `/ping`。
- Discord API 確認正式互動 endpoint 指向正式 Worker；正式與測試互動入口的無簽章 POST 均回 401。測試 guild 仍有 `/ping` 與 `/record`，測試 Worker 目前版本 `74b5dcdf-62c0-42e1-bbc3-0a28b1792ca2`；正式部署未更動測試環境。
- 2026-12-19：使用者在正式伺服器執行 `Diary Production` 的 `/ping`，確認收到私人 `Pong!`。這只驗證正式指令回覆，不代表日記已保存。
- 2026-12-19：使用者在正式伺服器開啟 `/record` 私人表單後取消；沒有提交內容。這項操作通過，預期不建立 Entry 或頻道訊息。
- 2026-12-19 正式保存前的資料隔離基準：只讀擁有者筆數 metadata，測試 D1 有 7 筆、正式 D1 有 0 筆；未讀取日記內容。正式保存驗收後會再比對兩邊筆數。
- 2026-12-19：使用者回報正式 `/record` 保存與顯示通過。唯讀 D1 metadata 確認正式最新 Entry 日期 `2026-12-19`、`display_status=sent`、1 段且 1 段送達、正式總數 1；測試總數仍為 7。只查日期、狀態、分段數及筆數，沒有讀取日記內容。正式與測試資料隔離通過。
- 測試 Worker 版本仍為 `74b5dcdf-62c0-42e1-bbc3-0a28b1792ca2`；測試 Discord API 仍列有 `/ping` 與 `/record`，endpoint 指向測試 Worker，無簽章入口回 401。Stage 6.3 已實際驗收測試 `/ping`；正式部署沒有更動測試環境，Stage 6.4 的測試環境可用性核對通過。
- 正式 `/ping` 私人回覆、`/record` 私人表單開啟／取消、正式 Entry 保存／顯示及測試／正式資料隔離均有驗收證據。正式資料庫建立前不存在既有正式日記資料，故無既有資料需匯出或還原。Stage 6.4 完成；Stage 6.5 結案紀錄見下節。

## Stage 6.5 Final Closeout — Complete

最後一次雲端資源唯讀核對時間：2026-12-19 06:06:33（Asia/Taipei）。命令回覆的 migration `applied_at` 時區未隨欄位回傳，以下保留資料庫原值；Worker deployment 與 Entry `created_at` 使用 UTC，另列台北時間。

| 項目 | 測試 | 正式 |
| --- | --- | --- |
| Worker／版本 | `diary-test`／`74b5dcdf-62c0-42e1-bbc3-0a28b1792ca2`（100%） | `diary-production`／`e8307181-a0a5-4795-be44-3d833b938fd5`（100%） |
| D1／ID | `diary-test`／`48b21345-bf49-4a1e-bf55-3d576ad7c005` | `diary-production`／`bfefbe09-714c-4754-8ad2-44e91e123fa0` |
| migration | `0001_create_diary_entries.sql`，`applied_at=2026-12-18 16:06:55`；無待套用 | `0001_create_diary_entries.sql`，`applied_at=2026-12-18 21:41:18`；無待套用 |
| 指令／互動入口 | `/ping`、`/record`；endpoint 指向測試 Worker | `/ping`、`/record`；endpoint 指向正式 Worker |
| 結案時擁有者 Entry 筆數 | 7 | 1 |

正式 Worker 部署時間為 `2026-12-18T21:44:34.769Z`（台北 `2026-12-19 05:44:34.769`）。正式驗收 Entry 的 `created_at` 為 `2026-12-18T22:00:03.186Z`（台北 `2026-12-19 06:00:03.186`）。Discord 手動操作的精確秒數未另存；日期及結果以使用者回報與唯讀 D1 metadata 為準。

| 預期 | 實際結果與證據 |
| --- | --- |
| 正式 `/ping` 私人回覆 `Pong!` | 使用者確認通過；沒有建立日記 |
| 正式 `/record` 開啟私人表單；取消不保存 | 使用者確認通過；保存前正式 D1 為 0 筆 |
| 提交一筆中性驗收文字後，私人回覆成功，正式日記頻道顯示 | 使用者回報通過；D1 metadata 日期 `2026-12-19`、`display_status=sent`、1 段送達。未查閱文字內容 |
| 正式與測試資料不混用 | 保存前 test/prod 為 7/0 筆；保存後為 7/1 筆。兩邊使用不同 D1 ID、Worker、Discord application 與 endpoint |
| 測試環境在正式部署後仍可用 | 測試 Worker 版本未改，指令與 endpoint 仍存在；無簽章入口仍回 401；Stage 6.3 已實際驗收測試 `/ping` |

### 未在正式環境重複或未實際演練

- 正式環境只驗收 `/ping`、表單開啟／取消及一筆短文保存顯示；補寫日期、未來日期拒絕、長文分段、手機與權限失敗重試沿用 Stage 6.3 測試環境結果，沒有在正式環境重跑。
- 真實 Discord 的部分分段送達後重試未人為製造；由自動測試覆蓋。指定閱讀者無法操作擁有者的 ephemeral 重試按鈕，故用指定 ID 的自動回歸測試驗證拒絕。
- Worker rollback、D1 備份匯出及資料還原沒有實際演練。正式 D1 建立前不存在既有日記資料，沒有舊資料需要匯出；正式驗收後保留 1 筆驗收日記。
- 免費方案帳號整體剩餘用量未能由 Cloudflare API 核對；沒有升級付費。兩環境共用 Workers Free 帳號額度。

### 回復方式與資料保護

- 正式目前 Worker 版本為 `e8307181-a0a5-4795-be44-3d833b938fd5`；部署前可用程式版本為 `5021c2d7-255f-4aed-86d7-4410e533bf8a`。經授權後可依操作文件用 `npx wrangler rollback "5021c2d7-255f-4aed-86d7-4410e533bf8a" --config environments/production/wrangler.jsonc` 回復 Worker 程式；本次沒有執行 rollback。
- rollback 只回復 Worker 程式，不會回復 D1、Discord 指令、secret 或訊息。`0001` 是新增型 migration；不得以 DROP、刪 D1 或移除資料來配合程式回退。D1 匯出／還原須另行核對目標、後續資料影響並取得授權。
- 正式與測試秘密僅存於被 Git 忽略的本機設定及 Cloudflare secrets；本紀錄沒有秘密值或日記原文。Change 的實作仍在 `change/capture-diary-entry`，HEAD 為 `07528ac7bc258c2bf73c94036769a84f550df1f2` 且工作樹有未提交修改；正式部署的 Worker 版本 ID 是實際執行產物識別，不等同於該 commit。未 commit、push、merge 或 archive。
