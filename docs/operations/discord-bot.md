# Discord Bot 操作說明

目前對應 `capture-diary-entry`。Stage 4 只驗收本機；完整 Change Review 在 Stage 5，通過後才依 Stage 6 的對應授權操作雲端。
進度見 [tasks](../../openspec/changes/capture-diary-entry/tasks.md)，技術選擇見 [技術文件](../tech-stack.md)。
先前 `bootstrap-discord-bot` 兩環境已部署；歷史版本、驗收與未測限制保留於 [歸檔紀錄](../../openspec/changes/archive/2026-11-18-bootstrap-discord-bot/acceptance.md)，不代表日記功能已上線。

## 本機安裝與檢查

使用 Node.js 24，在專案根目錄執行：

```bash
npm ci --no-audit --no-fund
npm run check:environments -- --examples
npx wrangler d1 migrations apply diary-local --local --config wrangler.jsonc
npm run typecheck
npm test
npm run build:test
npm run build:production
```

安裝只使用 lockfile 固定版本；可能需要網路下載套件。其餘檢查不需要真實 Discord／Cloudflare 憑證，不建立遠端資源。
migration 固定帶 `--local`，只建立本機 SQLite 表；首次執行同意套用即可，重跑應沒有待套用 migration。
測試使用真實本機 D1、測試用簽署金鑰及攔截的 Discord HTTP，工具測試可單跑 `npm test -- --project tools`。
`build:*` 固定帶 `--dry-run`，產物在 `dist/test`、`dist/production`；兩組各有 DB binding，不能出現真實 token 或日記原文。

若 Windows 限制全域 Wrangler 設定／記錄目錄，可先在同一個 PowerShell 指定專用暫存位置，再重跑上述檢查：

```powershell
$env:WRANGLER_LOG_PATH = Join-Path $env:TEMP 'diary-wrangler-logs'
$env:XDG_CONFIG_HOME = Join-Path $env:TEMP 'diary-local-check-config'
```

### 本機啟動與 migrations

只在目標檔不存在時複製範例，保留自己的設定。PowerShell：

```powershell
if (!(Test-Path .dev.vars)) { Copy-Item .dev.vars.example .dev.vars }
if (!(Test-Path .env.registration)) { Copy-Item .env.registration.example .env.registration }
foreach ($target in @('test', 'production')) {
  $file = "environments/$target/.dev.vars"
  if (!(Test-Path $file)) { Copy-Item "$file.example" $file }
}
npm run check:environments
npm run dev
```

範例全是假值，不能讓真實 Discord 成功連線；有效簽章流程由自動測試驗證。
對終端機顯示的本機網址測試：

```bash
curl -i http://localhost:8787/
curl -i http://localhost:8787/interactions
curl -i -X POST http://localhost:8787/interactions -H 'Content-Type: application/json' -d '{"type":1}'
```

預期依序 404、405、401；設定缺值或無效則 POST 回 503。首頁不會有網頁。

要啟動特定環境的本機模擬，先套用該組的本機 migration：

```bash
npx wrangler d1 migrations apply diary-test --local --config environments/test/wrangler.jsonc
npm run dev:test
npx wrangler d1 migrations apply diary-production --local --config environments/production/wrangler.jsonc
npm run dev:production
```

這些是兩次分開的本機操作；不要把兩個 dev 當成前後依序自動執行的單一指令。
兩個設定檔的 `migrations_dir` 都指向根目錄 `migrations/`。目前只有新增型 `0001_create_diary_entries.sql`。

## 環境與秘密放哪裡

| 用途 | Wrangler 設定 | 本機設定檔 | 資料庫 |
| --- | --- | --- | --- |
| 本機開發 | 根目錄 `wrangler.jsonc` | 根目錄 `.dev.vars` | diary-local |
| 測試 Bot | `environments/test/wrangler.jsonc` | 同目錄 `.dev.vars` | diary-test |
| 正式 Bot | `environments/production/wrangler.jsonc` | 同目錄 `.dev.vars` | diary-production |

兩組 Worker、D1 ID／名稱、Bot application、公開金鑰、token、日記頻道各自獨立；擁有者、指定閱讀者與 guild 可以共用。
2026-12-19 測試 D1 已建立並換入測試設定；正式設定仍是假 UUID。`remote: false` 防止本機開發使用遠端 binding；它不會禁止另行執行部署或 `--remote`，操作時仍須核對授權及目標。不拿正式假 ID 部署。

| 設定 | 用途與位置 |
| --- | --- |
| DISCORD_PUBLIC_KEY | 驗證簽章的公開金鑰；各組 Worker 設定，不是私鑰 |
| DISCORD_APPLICATION_ID | 核對請求屬於哪個 Bot；各組 Worker 設定 |
| DISCORD_OWNER_ID、DISCORD_GUILD_ID | 限定本人與指定 guild；各組 Worker 設定 |
| DISCORD_DIARY_CHANNEL_ID | 只向這個私人文字頻道顯示；各組 Worker 設定 |
| DISCORD_DIARY_READER_ID | 規格指定唯一額外閱讀者 `1358370042936561809` 的 Discord 帳號 ID；兩組都須填此 ID，不能替他開放日記指令 |
| DISCORD_BOT_TOKEN | 日記發訊才需要的秘密；本機放各組 `.dev.vars`，雲端放對應 Worker secret |
| DB | Wrangler 的 D1 binding，不是 token；各組對應自己的資料庫 |
| DISCORD_TEST_*、DISCORD_PRODUCTION_* | 註冊用 APPLICATION_ID／GUILD_ID／BOT_TOKEN；根目錄 `.env.registration`，只供 Node 工具 |
| Cloudflare 憑證 | 操作者的登入／秘密管理環境，不放進 repo |

同一環境的 Worker token 與註冊 token 應屬於同一個 Bot；兩個環境不能共用 token。
`/ping` 和協定 PING 不需要 DB、日記頻道、閱讀者 ID 或 Bot token；日記設定缺少時只停止日記操作。
Wrangler 只讀選定目錄的 `.dev.vars`，不從根目錄或另一組補值。不要另外加入共用 `.env` 或啟用 `CLOUDFLARE_INCLUDE_PROCESS_ENV=true`。
`.dev.vars`、`.env.registration`、本機 DB 與打包產物都忽略；範例只能放假值，本機秘密也不會自動上傳至 Worker。

### 核對兩組目標

```bash
npm run check:environments -- --examples
npm run check:environments
```

第一行使用追蹤的假 Discord 設定範例，但 Worker／D1 ID 仍取目前 Wrangler 設定，因此測試 D1 ID 可能是真值；第二行只讀各組實際 `.dev.vars` 與 `.env.registration`，檔案不存在就停止，不回退到範例或 process env。
工具核對缺值、格式、指定閱讀者 ID、兩組共用目標及 Worker／註冊設定不一致，輸出 Worker、application、guild、D1、頻道與閱讀者 ID，不輸出 token。兩份檔案都必須明確填入規格指定的閱讀者 ID，且不能與 owner 或 Bot ID 相同。
這是本機設定檢查；不驗證雲端 secret、token 真實身分、資料庫是否存在或頻道誰能閱讀，Stage 6 仍需核對。

## 單一指令註冊與 dry run

先按前述方式準備假值 `.env.registration`，再執行：

```bash
npm run register:ping -- --env test --dry-run
npm run register:ping -- --env production --dry-run
npm run register:record -- --env test --dry-run
npm run register:record -- --env production --dry-run
```

預期只輸出環境、application ID、guild ID、指令與 `dryRun: true`，不發 HTTP、不顯示 token。
`--env` 必填，只接受 test／production；缺值、重複或未知參數以非零狀態停止。選定環境缺值不從另一組補齊。
兩個 npm 指令重用 `scripts/register-ping.ts`；`register:record` 明確傳入 `--command record`，原有呼叫預設維持 ping。

Stage 6 取得授權並核對摘要後，才移除 `--dry-run`。工具只 POST 單一 guild command，建立／更新同名指令，保留 `/ping` 與其他指令。
不註冊全域指令、不整批覆寫，也不在 Worker 啟動時註冊。外送帶 DiscordBot User-Agent。
HTTP 失敗只顯示狀態碼，網路失敗顯示通用提示；不轉印外部本文、token 或 stack。先檢查選定目標再人工重試，勿改用另一組。

## Stage 6：真實環境操作與人工驗收

以下是分階段操作步驟，不是 Stage 4 的執行紀錄。Stage 5.4 獨立審查、測試環境 Stage 6.2–6.3、正式環境 Stage 6.4 皆已完成；實際版本、migration 與驗收結果見[驗收紀錄](../../openspec/changes/capture-diary-entry/acceptance.md)及[review](../../openspec/changes/capture-diary-entry/review.md)。

1. 核對當時免費方案與 D1 額度，不自動升級付費。記錄程式版本、兩組 Worker／Bot application／guild／D1 名稱與 ID／頻道 ID，不能記錄 token。
2. 以 guild 安裝各組 Bot，scope 使用 `applications.commands` 及 `bot`，只給 View Channel、Send Messages；不要求 Administrator、Message Content intent 或讀取歷史訊息。指令需在使用頻道允許 Use Application Commands。
3. 建立兩個獨立私人文字頻道，明確拒絕 `@everyone` 的 View Channel；成員覆寫只允許本人、指定閱讀者與該環境 Bot。對應 Bot 的角色只有在 Discord 回傳 `managed: true` 且 `tags.bot_id` 為該 Bot 時可允許閱讀；一般角色與其他成員仍不得開放。伺服器擁有者必須是設定本人，所有角色都不能有 Administrator，包括尚未指派的角色。發送前會查頻道、Bot 本人、guild 擁有者及 roles，無法確認就停止顯示、保留已保存日記；不自動修改權限。核對分類同步與成員覆寫，且檢查後不要再改成公開。以指定閱讀者確認可讀但不能用指令，再用未列名帳號確認不可讀；缺少帳號則明記未測，不假稱通過。
4. 先核對測試 D1，再按授權建立／確認，填入真實 ID；確認 `migrations_dir` 指向新增型 SQL。遠端套用前列出 pending migrations，確認沒有 DROP、資料覆寫或錯誤目標。正式環境另需自己的資料匯出／還原點及授權。
5. 更新兩組本機設定及註冊設定，跑 `check:environments` 和對應的註冊 dry run。將七項 Worker 設定上傳至該組，Bot token 必須當 secret；不要放進 Wrangler vars 或貼到驗收紀錄。每次操作都要依當輪授權選定單一環境；本 change 的測試與正式設定已分別於 Stage 6.2／6.4 處理。
6. 測試先行：完成對應 D1 migration、secret、Worker 部署與單一測試 `/record` 註冊，確認 Interactions Endpoint URL 為該 Worker 的 `/interactions`，原有 `/ping` 仍可用。
7. 手機與電腦各驗證：開啟／取消表單不存資料；空白日期使用台北今天；補寫、未來日期拒絕；4,000 UTF-16 單位（emoji 常占 2 單位）；同日多筆、長文分段、關閉通知及預覽。操作回覆僅本人可見，原文只在該組日記頻道供本人、指定閱讀者與對應 Bot 閱讀。
8. 從另一文字頻道記錄仍顯示到指定日記頻道；以可控的 Bot 發言權限失敗驗證「已保存」及重試按鈕，恢復權限後只補未確認片段；再次點擊已完成項目不多發訊息。不得為測試把頻道改成公開。其他帳號、錯誤 guild／私訊均不可執行。
9. 測試通過、正式操作另有授權後，重新核對正式目標與備份，再對正式環境重做必要操作與驗收；測試資料不能出現在正式環境。
10. 留下時間、版本、migration、環境、預期／實際結果與人工未測。缺第二帳號、未演練還原或未驗證的功能如實記錄，不把自動測試冒充人工通過。

下面僅示範測試環境命令，不表示這些操作仍待執行。本 change 的實際測試與正式部署結果見驗收紀錄；未經新授權，不要重跑部署或指令註冊：

```bash
npx wrangler d1 migrations list diary-test --remote --config environments/test/wrangler.jsonc
npx wrangler d1 migrations apply diary-test --remote --config environments/test/wrangler.jsonc
npx wrangler secret bulk environments/test/.dev.vars --config environments/test/wrangler.jsonc
npx wrangler deploy --config environments/test/wrangler.jsonc
npm run register:record -- --env test
```

### 錯誤與手動補送

| 本人看到的狀態 | 怎麼做 |
| --- | --- |
| 未保存：內容／日期無效 | 保留原文，重新 `/record`，使用有效的今天或過去日期 |
| 未保存：D1 尚未設定／沒有資料表 | 核對該組 DB binding 與 migration，修復後重新送出 |
| 保存結果未確認 | 保留原文，先用本次提交的重試按鈕查證，避免直接開新表單造成兩筆 |
| 已保存但缺發言權限／無法存取頻道 | 核對該組頻道與 Bot 權限，修復後按「重試顯示」，不重填內容 |
| 已保存但無法確認本人、指定閱讀者與 Bot 可讀 | 核對 everyone 拒絕、本人與指定閱讀者成員覆寫、該環境 Bot 的 managed role、伺服器擁有者及管理員角色，修復後重試顯示 |
| 已保存但暫時無法讀取紀錄 | 保留保存事實；資料庫讀取故障稍後重試，每日額度用完則等重置，不重新填寫 |
| 已保存但限流／免費額度不足 | 保留紀錄，等限制恢復後重試；儲存空間不足先評估匯出與清理，不自動刪日記 |
| 部分訊息可能已送達 | 先查看日記頻道，再決定重試；無法保證跨系統永久只送一次 |
| 私人回覆也未送達／按鈕已不可用 | 保留原文及提交時間，核對 D1 狀態與安全原因碼，先查證再決定補送，不盲目重填 |

重試只載入原有 Entry，不建立新紀錄；已確認成功的片段不重送。按鈕的新互動用新 token，不依賴舊的互動 token。

同一互動只有 callback 取得 204 的工作更新私人結果，40060 的重送不接手。若初次確認已被 Discord 接受但回應遺失，可能沒有保存且一直處理中；同互動重播不能恢復未保存草稿，也不保證出現重試按鈕。請保留原文並確認資料狀態，避免直接重填造成重複。既有 Entry 有可用按鈕時，以新按鈕互動重試。
`waitUntil` 是有限時間的背景工作，不是可靠佇列；Worker 中斷或 Discord 長期失敗時無法保證通知一定到達。
沒有按鈕時本版尚無使用者查詢／補送指令，人工查證屬後續授權操作，不在 Stage 4 自動執行。

### 回復與資料保護

- 日記有問題時可先停用該組單一 `/record`，保留 `/ping`；先用 Get Guild Application Commands 核對 name=record、type=1 的 ID，再刪除該單一 guild command，不能整批覆寫。
- 回退 Worker 前先核對已記錄的可用版本與對應授權；例如 `npx wrangler rollback "PREVIOUS_VERSION_ID" --config environments/test/wrangler.jsonc`。沒有可用版本則先停用入口，勿亂選版本。
- 回退程式不會回退 D1、Discord 訊息、指令或 secret。保留 Entry、片段進度與資料庫；不得為了相容舊程式 DROP 表或刪日記。
- 資料匯出／還原另需授權、核對還原點及可能覆蓋的後續資料；先保存現況，不能把程式 rollback 當成資料備份。
- 還原後再核對兩環境及原有指令，記錄版本、時間、資料影響與尚未測項目，不記錄原文、秘密或完整互動本文。

## 規格情境與驗收位置

下表逐項對應本 change 的兩份 spec。檔名皆位於 `tests/`；Stage 6 人工驗收結果與仍未實際測試的情境記於[驗收紀錄](../../openspec/changes/capture-diary-entry/acceptance.md)。
既有簽章規格的 signed PING、偽造／缺少簽章、本文／時間戳竄改、入口無 user／guild 仍由 `interactions.test.ts` 回歸。

| diary-entry-capture 情境 | 自動測試／未來人工 |
| --- | --- |
| 開啟並取消表單 | record.test.ts：leaves no entry、opens a multiline；人工確認取消 |
| 同一天多次記錄 | record.test.ts：keeps distinct entries；entry-storage.test.ts：separate entries |
| 中文、換行與 emoji | entry-storage.test.ts：exact original；record.test.ts：all 4,000 units |
| 空白內容或超出長度 | record.test.ts：privately rejects only whitespace／more than 4,000 |
| 未填日期且跨 UTC 日期 | record.test.ts：submission day、default Taipei day |
| 補寫過去日期 | record.test.ts：past leap day；人工確認日期標示與頻道位置 |
| 格式錯誤、不存在日期或未來日期 | record.test.ts：ambiguous／nonexistent／future、future at submission |
| 重送及同時送達 | entry-storage.test.ts：same submission concurrently；record.test.ts：blank-date replay |
| 相同識別但內容不同 | entry-storage.test.ts 的衝突案例；record.test.ts：conflicting submission |
| 保存失敗或結果無法確認 | record.test.ts：confirmed write failure／unknown write outcome／slow D1；quota 案例 |
| 短文及長文 | entry-display.test.ts：分段邊界案例；record.test.ts：D1 慢且長文；人工手機／電腦閱讀 |
| 從另一文字頻道記錄 | commands.test.ts 的兩個 channel；record.test.ts 的指定頻道；Stage 6 人工以 /record 跨頻道端到端驗收 |
| 原文含通知標記 | entry-display.test.ts：抑制通知和預覽；人工確認沒有通知與預覽 |
| 缺少頻道發言權限 | record.test.ts：顯示失敗後恢復；entry-display.test.ts：permission；人工改 Bot 權限再補送 |
| 發送逾時或未知原因 | record.test.ts／entry-display.test.ts 的逾時、uncertain 及未知錯誤案例 |
| 保存成功且全部顯示完成 | record.test.ts：私人結果日記已保存並已顯示 |
| 長文部分失敗後重試 | entry-display.test.ts：部分送達後只補送；record.test.ts：重試恢復 |
| 重複點擊、同時點擊或已完成 | record.test.ts：完成後再點、兩次重試；entry-display.test.ts：並行發送 |
| 重啟後恢復 | entry-display.test.ts：逾期工作接手、進度寫入中斷；人工記錄真實中斷限制 |
| 查不到日記或設定無法使用 | record.test.ts：查既有資料、缺少 binding／設定、已保存查詢故障／額度／逾時；submission 保留未確認狀態 |

| discord-command-access 情境 | 自動測試／未來人工 |
| --- | --- |
| 擁有者在兩個文字頻道使用 | commands.test.ts 的兩個 channel；人工跨頻道 |
| 其他使用者包含管理員 | commands.test.ts、record.test.ts：another user／administrator；有第二帳號才人工驗證 |
| 擁有者在錯誤伺服器或私訊使用 | commands.test.ts、record.test.ts：another guild／DM |
| 無法核對操作者 | commands.test.ts：missing member／user／ID |
| 未授權的表單或按鈕 | record.test.ts：拒絕表單／重試的授權案例 |
| 有效擁有者嘗試錯誤紀錄 | record.test.ts：不讀出其他環境或擁有者紀錄 |
| 正常連通 | commands.test.ts：private Pong；人工手機／電腦三秒內私人回覆 |
| 未支援的指令 | commands.test.ts：unknown command／context-menu ping |
| 保存或發送比較慢 | record.test.ts：acknowledges before D1／slow D1；人工觀察私人回覆 |
| 已簽署的錯誤內容 | interactions.test.ts 的 signed invalid input；commands.test.ts 的 malformed data |
| 缺少必要設定 | interactions.test.ts、commands.test.ts：missing／invalid settings 回 503 |
| 日記設定缺少但連通功能仍可用 | record.test.ts：missing binding／settings；commands.test.ts 在無日記設定仍回 Pong |
| 未知或畸形表單及按鈕 | record.test.ts：unknown form、missing field、non-text、duplicate、malformed button |
| 無雲端憑證的本機驗收 | 完整 Workers／tools 測試、兩組 dry-run build；本文件本機驗證紀錄 |
| 明確選擇測試環境 | tooling/register-ping.test.ts、environments.test.ts；Stage 6 核對真實目標 |
| 註冊操作未指定環境 | tooling/register-ping.test.ts：requires exactly one、ambiguous record arguments |
| 測試資料與發送目標隔離 | tooling/check-environments.test.ts、environments.test.ts；record.test.ts：其他環境拒絕；人工核對雲端獨立目標 |
| 新增記錄指令 | tooling/register-ping.test.ts：registers only /record、record dry run；人工確認 /ping 保留 |

Stage 3 的三項既有問題由 Stage 5 審查及回歸測試處理，處置與 Follow-up 結果以 [review](../../openspec/changes/capture-diary-entry/review.md) 為準。
頻道隱私另有 entry-display.test.ts 的覆寫、管理員、資料畸形及查詢失敗案例；record.test.ts 驗證同互動晚到 busy 不覆蓋結果，以及權限修復後以新互動補送。上述證據不代表真實 Discord 人工驗收完成。

## 本機驗證紀錄

2026-12-18，Stage Review，範圍為 Stage 4.1–4.4 及上表的本機驗收條件。
比較基準為 `fa265dd3e373cfece0ca528e9ad25b3f81c0ca52`；待驗版本為同一 HEAD 加本輪 Stage 4 未提交差異（含新增的 `check-environments.ts` 及其測試）。
本輪差異可用 `git diff fa265dd -- scripts tests environments package.json tsconfig.json .dev.vars.example .env.registration.example docs/operations/discord-bot.md openspec/changes/capture-diary-entry/tasks.md` 查看；新增檔需一併閱讀。

從工作區複製追蹤檔與兩個新增工具／測試檔至 `%TEMP%/diary-stage4-4bbff85f14c8451392bef7dd751abb0f`，沒有複製原本的秘密、node_modules 或 D1 狀態；只複製假值範例為本機設定。
執行前清除該程序的 Discord／Cloudflare 憑證環境變數，Wrangler 設定與記錄使用專用暫存目錄。

| 檢查 | 實際結果 |
| --- | --- |
| Node.js 24／lockfile 安裝 | `npm ci --no-audit --no-fund` 成功，79 packages，未升級依賴；offline 首試因快取不足，改依文件下載安裝 |
| 假值範例／本機設定檢查 | `check:environments -- --examples` 與 `check:environments` 均成功；兩組目標分開，摘要沒有 token |
| 三組 local migration | diary-local／diary-test／diary-production 均套用 `0001_create_diary_entries.sql`；重跑 local 顯示沒有待套用 migration |
| Typecheck | `npm run typecheck` 通過 |
| 完整自動測試 | `npm test`：8 files、252 tests 全數通過；未呼叫真實 Discord 或遠端 D1 |
| 兩組打包 | `build:test`、`build:production` 通過，各自顯示 DB binding；都是 dry run，未部署 |
| 四次註冊 dry run | test／production 的 ping／record 均成功，`dryRun: true`，沒有 token 輸出；不呼叫註冊 API 另有自動測試 |
| 設定與產物 | 30 份程式、測試、migration、依賴及設定檔與工作區 SHA256 逐檔一致；兩組共 6 個產物未包含假 token 值、註冊秘密設定或 Node 子程序工具 |
| 規格對照 | 本 change 的 20 個日記情境與 18 個入口情境，全數在上表標明自動證據或 Stage 6 人工位置；已知缺口如實保留 |
| 規劃與差異檢查 | `openspec validate capture-diary-entry --strict`、`git diff --check` 通過 |

驗證的 30 檔內容指紋為 `09a2e159d354deadafebdb6e25533422c93957deaff7c4ed3100ca207035c6a9`；來源為 `git ls-files` 中的 src、scripts、tests、migrations、package.json／lock、tsconfig、vitest、wrangler、environments 及根目錄兩個範例，加兩個新增檔，排序後串接「路徑 空格 檔案 SHA256」再計算 SHA256。文檔與 Git 狀態不納入指紋。
沙箱首輪打包被父目錄掃描限制阻擋，改用允許的本機執行環境後通過；CLI 測試拆成三個獨立操作並加執行期限。暫存 repo 的跨帳號擁有權以僅該程序生效的 Git safe.directory 處理，沒有修改全域設定。
仍有既有工具的 punycode deprecation 警告，未因此升級套件。真實 Discord、遠端資源、資料備份／還原及部署一律未操作；Stage 5、Stage 6 保持未勾選。

## 官方參考

2026-12-18 核對指令 POST／User-Agent／migrations；部署時仍需核對當時方案。

- [Discord 單一 guild command](https://docs.discord.com/developers/interactions/application-commands#create-guild-application-command)
- [Discord HTTP User-Agent](https://docs.discord.com/developers/reference#user-agent)
- [Discord 權限與頻道覆寫](https://docs.discord.com/developers/topics/permissions#permission-overwrites)
- [Cloudflare 本機設定載入](https://developers.cloudflare.com/workers/local-development/environment-variables/)
- [D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/)
- [Cloudflare 免費額度](https://developers.cloudflare.com/workers/platform/limits/)
- [Cloudflare 回復版本](https://developers.cloudflare.com/workers/configuration/versions-and-deployments/rollbacks/)
