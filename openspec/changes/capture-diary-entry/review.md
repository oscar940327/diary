# Review

## Review Context

- 日期：2026-12-18；類型：Change Review，Stage 5 新 session；只審 Stage 1–4，不執行 Stage 6。
- 固定比較基準：`7d080882ac9efd10ee261d70e53bdfb3c4a0dc6c`，亦為本次 merge-base。
- 實際待審 HEAD：`d01c1954cd877b469baf04862865588e230235fc`；分支 `change/capture-diary-entry`。開始時 `git status --short` 無輸出，沒有未提交變更。
- 完整差異：`git diff 7d080882ac9efd10ee261d70e53bdfb3c4a0dc6c...HEAD`，43 files；涵蓋整個 change，不只 Stage 4 commit。
- commit 清單：`d01c195`、`fa265dd`、`596d59f`、`72eeb80`、`74b7d7d`、`c5b4c24`、`91c6437`、`1b160ae`、`17c4bd6`、`42a2cc5`、`54b1528`（`git log <基準>..HEAD --oneline`）。
- 規範來源：AGENTS.md、docs/agents/development-workflow.md（Review and acceptance）、docs/agents/domain.md、docs/agents/issue-tracker.md、CONTEXT.md、docs/tech-stack.md。無獨立 coding standards；另套用 code-review 的 Fowler smell baseline，工具已檢查的格式／型別不重複列為 finding。
- 需求與驗收來源：本 change 的 proposal、兩份 specs、design、tasks，以及已歸檔的 discord-command-access 現行 spec。Stage 6 真實操作條件另行保留，不能用本機測試代替。
- `code-review` 啟動兩個互不依賴的唯讀子 session：`standards_review`、`spec_review`。各自閱讀完整差異並回報；修正由主 session 執行。

## Standards

此節為 Standards 獨立結果；以下行號均指原始待審 HEAD，修正後位置另列。

### ST-1 — Must Fix：未確認閱讀權限就傳出私人原文

- 證據：`src/entry-display.ts:33` 只比對 `channel.id`、`guild_id` 及 `type === 0`；沒有檢查閱讀覆寫、guild 擁有者或 Administrator。
- 觸發：設定到同 guild 的公開文字頻道，或其他角色／成員可以讀取；`publishEntry` 在檢查通過後發送原文。
- 影響：私人日記可能向其他人公開，初次顯示與按鈕補送都受影響。
- 依據：design 的「只有擁有者與對應 Bot 具有所需存取」，以及開發流程將隱私洩漏列為 Must Fix。這是必要安全條件，不是 smell 或風格建議。
- 處置：第一輪修正及 Follow-up 已解決；證據見下方。

### ST-2 — Must Fix：同一互動有兩個私人結果寫入者

- 證據：`src/record-capture.ts:200` 遇 40060 後 GET 原回覆，`:214` 以 `EPHEMERAL|LOADING` 快照允許繼續；`:119` 與 `:127` 沿用相同 token 的 `@original` PATCH。
- 觸發：原工作持有發送鎖；同互動重送讀到 loading，產生 busy 回覆；該 PATCH／重試晚於原工作的最終 PATCH 完成。
- 影響：完成或失敗結果及可用按鈕被較舊的「正在處理」覆蓋；發送鎖只保護片段，未保護私人結果。表單及按鈕都會發生。
- 依據：開發流程的核心功能 Must Fix、design 的真實結果與並行恢復要求。
- 處置：第一輪修正及 Follow-up 已解決；移除不安全的 loading 接手，記錄相應中斷限制。

### ST-3 — Must Fix：查詢故障混淆已知保存狀態

- 證據：`src/record-capture.ts:56`–`:60` 在 entry／submission 查詢錯誤時都呼叫 `unconfirmedSaveMessage`；`:236`–`:239` 回「保存結果未確認」。
- 觸發：保存成功、顯示失敗後按 `retry:entry`，遇 D1 讀取錯誤、每日額度或逾時。
- 影響：已知保存事實被說成未知，誤導使用者重新查證保存，可能因此另開表單造成另一筆 Entry。
- 依據：design 的「保存狀態＋原因＋下一步」與開發流程必要正確性條件。精確而言，原版本不是字面聲稱「未保存」，而是錯退為「保存結果未確認」。
- 處置：第一輪修正及 Follow-up 已解決；submission 的未知保存狀態仍保留。

Standards 共 3 Must Fix、0 Should Fix、0 Optional；此角度最嚴重影響為 ST-1 私人原文外洩。未列出沒有具體影響的 smell。

## Spec

此節為 Spec 獨立結果，保留其分類及需求判斷，不以 Standards 結果取代。

### S1 — Must Fix：指定頻道未確認為私人

- 證據／觸發：原 `src/entry-display.ts:33`–`:36` 只驗 ID／guild／文字頻道類型，公開頻道及額外 role/member 讀者仍通過。
- 實際影響：已保存原文可被非預期帳號閱讀。
- 必要規格：diary-entry-capture/spec.md:67「只向該環境指定的私人日記頻道」；design:102「只有擁有者與對應 Bot 具有所需存取」。
- 處置：第一輪修正及 Spec Follow-up 確認已解決。

### S2 — Must Fix：重送可覆蓋最終私人狀態

- 證據／觸發：原 `src/record-capture.ts:205`–`:214` 用 loading 快照接手；`:125`–`:127` 的 busy PATCH 可晚於原工作最終 PATCH。
- 實際影響：介面結果落後於實際完成狀態，可能取代失敗原因與按鈕。
- 必要規格：diary-entry-capture/spec.md:83 如實說明保存狀態及失敗原因；:99「全部成功後重按 SHALL 僅回報已完成」。
- 處置：第一輪修正及 Spec Follow-up 確認已解決。規格要求同提交至多一筆，未要求已確認但中斷的同互動必須接手；callback 回應遺失的限制符合既有非可靠佇列設計，不假稱可恢復未保存草稿。

### S3 — Must Fix：既有 Entry 讀取失敗被當作首次保存未知

- 證據／觸發：原 `src/record-capture.ts:56`–`:60` 對 `retry:entry` 的故障／額度／逾時一律「保存結果未確認」。
- 實際影響：已知保存的紀錄狀態遭誤報；目前並非字面「未保存」。
- 必要規格：diary-entry-capture/spec.md:83 的保存狀態／原因／解法，以及 :115 查不到或設定不可用時說明目前無法確認或顯示的原因。
- 處置：第一輪修正及 Spec Follow-up 確認已解決；原始資料及同一目標按鈕保留。

Spec 共 3 Must Fix、0 Should Fix、0 Optional；此角度最嚴重影響為 S1 違反私人頻道必要條件。兩軸發現的是相同三個問題，沒有額外合併排序。

## Coverage

| Stage 1–4 審查項目 | 規範／需求與實作證據 | 結論 |
| --- | --- | --- |
| 原始簽章、application、PING | discord-command-access；receiveDiscordInteraction 在解析前驗原始位元組，PING 保留既有入口 | 既有 interactions／commands 回歸保留 |
| 每次授權、錯環境／帳號／私訊 | 兩份 spec；modal／retry 都重新核對 owner/guild，D1 find 有完整 scope | 授權拒絕及其他環境資料測試保留 |
| 原文、UTF-16、日期 | 日記內容與台北日期 requirements；record-input、record-capture 分開原文與歸屬日期／建立時間 | 既有邊界與跨日重送測試保留 |
| SQL、提交去重、衝突 | 可靠保存 requirement；entries 唯一約束、原子 INSERT RETURNING、參數化讀寫／比對 | 同時提交至多一筆，衝突不覆寫 |
| 並行、過期鎖、程序中斷 | 手動重試 requirement；publishEntry 條件 UPDATE、35 秒鎖、工作識別 fence | 片段鎖／恢復保留；私人回覆問題 ST-2／S2 修正 |
| 分段、unknown／uncertain | 完整分段與手動重試 requirements；固定片段、先記 uncertain、message ID、nonce | 不重送 sent；沒有永久只送一次的承諾 |
| 閱讀隱私、單句提示 | 私人頻道與真實狀態 requirements；verifyDiaryChannel、retryRecord | ST-1／S1、ST-3／S3 修正 |
| 背景工作、HTTP 期限 | discord-command-access 初次確認與 design 時限；waitUntil、24 秒工作＋4 秒私人回覆、3 秒顯示前查詢／發送 | 沒有裸 Promise 或把背景啟動視為成功 |
| 秘密、日誌、隔離 | 環境隔離 requirement；固定安全原因碼、無完整本文／token 日誌、獨立 DB／channel／Bot 設定 | 工具、設定及打包檢查保留，不跨環境回退 |
| 註冊、回復、scope | 單一 guild command、保留資料 requirements／non-goals；register-ping、操作文件、新增型 migration | 無 bulk 覆寫或 DROP，無其他 change 功能；真實操作留 Stage 6 |

## Root Cause and Corrections

本流程只做一輪修正，再由原兩個獨立 session 作 Follow-up；未重開完整 Change Review。

1. ST-1／S1：把頻道類型誤當成隱私證據。檢查所有顯示入口後，確認初次／補送共用 `publishEntry → verifyDiaryChannel`，在共同邊界修正。`src/discord.ts:165` 傳入 owner；`src/entry-display.ts:27` 起確認 everyone 明確拒絕 View Channel，所有覆寫只能給本人與 `/users/@me` 核對的 Bot 成員閱讀，拒絕角色或其他成員重新開放；再讀 guild／roles，要求 guild owner 為設定本人且沒有任何 Administrator 角色。位元欄位用 BigInt，缺漏／畸形／錯誤／逾時停止顯示，D1 原文及進度保留。所有 HTTP 共用既有檢查 signal／整體期限。沒有新增秘密、權限修改 API、成員列舉或 privileged intent。
2. ST-2／S2：loading 只是快照，未建立唯一結果寫入者。共同 `runRecordOperation → acknowledgeRecord` 同時影響 capture 與 retry；現在只讓 callback 204 的工作繼續，40060 不做 D1、GET 或 PATCH。新按鈕互動仍重新確認、授權及恢復既有 Entry。沒有增加資料表或一般任務框架。
3. ST-3／S3：把讀取錯誤套用首次保存的未知文案。`src/record-capture.ts:48` 的 retryRecord 依目標種類分流；entry 的故障／額度／逾時保留「已保存」，submission 繼續「保存結果未確認」。兩者保留原識別及可重試按鈕，不因錯誤新增資料或發送。

## Regression and Verification

每項先加入能觸發問題的測試、確認預期 Red，再做最小修正至 Green；沒有把工具啟動失敗當作 Red。Discord 出站才模擬，入口真實簽署，資料及鎖用真實本機 D1。

| 回歸情境／指令篩選（`npm test -- --project workers <檔案> -t '<名稱>'`） | 實際 Red | 修正後證據 |
| --- | --- | --- |
| record.test.ts：`已保存日記的重試查詢失敗` | 2 failed，收到「保存結果未確認」，預期「日記已保存」 | 2 passed；另與原 uncertainty／unknown write outcome 合跑共 5 passed |
| record.test.ts：`較晚的忙碌回覆` | 表單／按鈕 2 failed；最終收到「正在處理」而非完成 | 2 passed；與新互動補送案例合跑共 3 passed |
| entry-display.test.ts：`公開頻道不得` | 1 failed；公開頻道未被阻擋，進入 POST 後得到 uncertain | 1 passed；無 POST、原文保留 |
| entry-display.test.ts：`其他角色或成員` | 2 failed，錯誤回 ok:true | 2 passed |
| entry-display.test.ts：`可繞過頻道覆寫` | 管理員／不同 guild owner 共 2 failed，錯誤回 ok:true | 2 passed |
| 直接相關安全回歸 | 另涵蓋畸形／缺少覆寫、Bot／roles／guild 資料異常、三種查詢故障及逾時 | entry-display.test.ts 共 30 passed |
| 直接相關整合回歸 | 額外讀者阻擋後修復／新互動補送、entry 與 submission 查詢逾時 | 3 passed；原文／Entry 身分不變 |

最終本機檢查：

- `npm test`：8 files、279 tests 全數通過（Stage 4 原為 252）。先設定 `WRANGLER_LOG_PATH=%TEMP%/diary-stage5-wrangler`、`XDG_CONFIG_HOME=%TEMP%/diary-stage5-config`，不使用真實外部服務。
- 首次完整測試有 6 項因 Wrangler 嘗試寫入沙箱外 registry 而 EPERM；換專用暫存設定目錄後全過。Workers 的靜態匯出分析另出現父目錄讀取權限警告，但實際測試有執行；下列成功打包補足入口編譯驗證。這些環境錯誤不算 regression Red。
- `npm run typecheck` 通過；新增測試一度有 exactOptionalPropertyTypes 的 signal 型別錯誤，已修正並重跑通過。
- 無秘密暫存副本 `%TEMP%/diary-stage5-build-1a57eb4ccb4e49cabea9359921983822`：只複製追蹤的程式／測試／工具／假值範例與新增 helper，未複製秘密或本機 D1，重用既有 node_modules，並清除該程序 Discord／Cloudflare 憑證環境變數。六個被審程式／測試檔與工作區逐檔位元組相同。
- `npm run build:test`、`npm run build:production` 均成功，115.40 KiB，各為 `--dry-run: exiting now`，DB 分別 diary-test／diary-production；共 6 個產物沒有 fake-bot-token。沙箱首次因 esbuild 父目錄掃描失敗，允許的本機檢查環境重跑成功；未部署、未建立遠端資源，未升級套件。
- `openspec validate capture-diary-entry --strict`、`git diff --check` 通過；最後文件／勾選整理後再核對。
- 最後文件與 tasks 整理後重跑兩項檢查均通過；OpenSpec apply 回報 21/26 完成、剩餘 5 項全部為 Stage 6，未繼續執行。
- 既有 punycode deprecation 警告保留，與本次修正無關。

## Follow-up Review — Round 1

- 類型：Follow-up Review；比較基準仍固定為 `7d080882ac9efd10ee261d70e53bdfb3c4a0dc6c`。
- 修正前：`d01c1954cd877b469baf04862865588e230235fc`，乾淨工作區。
- 修正後：相同 HEAD 加本輪未提交差異；原兩軸獨立複查 `git diff HEAD -- src tests docs/operations/discord-bot.md openspec/changes/capture-diary-entry/design.md`，另讀未追蹤的 `tests/helpers/diary-channel.ts`。不 commit 或 push。
- 凍結差異：`%TEMP%/diary-stage5-review-zvdu19vp/round1.patch`；新 helper 與逐檔 SHA256 同目錄保存。完整變更仍可從工作區 diff／新檔閱讀。
- 六個產品／測試檔內容指紋：`98b0045d3ce6bd074f0b50c2e3c56d83f776864ac729fbcd2a7c318ee26b7597`。算法：依路徑排序，以每行「路徑 空格 SHA256」加 LF，最後亦加 LF，再算 SHA256；排除文件與本 review，避免紀錄自我引用。

| 檔案 | SHA256 |
| --- | --- |
| src/discord.ts | 3de21499ab1e73bbeed87cd97c9cdca1c232bf2a75dbf11f66b3d274249b6a99 |
| src/entry-display.ts | c93bfca79fefac994991feca281dc69829ddd0abe2090ec11738bbe14b68d7f6 |
| src/record-capture.ts | 802d40b8892954f980aa1179fe6a38f2a03d70154c98feb24a713fae767baf64 |
| tests/entry-display.test.ts | 6aa943250f4e2b9838ad41c9a7b6f15e9fe85a6974e667ddcec19865c1eed230 |
| tests/helpers/diary-channel.ts | 24d7333abd41c95a169b27c8927067d3b039686b06f9885b2ccaec7302261c0f |
| tests/record.test.ts | 3dbc9fdec159d4f02d3d094890322b129f12cab220d4aa49d21a536193638098 |

- Standards：ST-1／ST-2／ST-3 均已解決，未發現直接新增 Must Fix；審查者讀取差異及測試證據，未自行重跑測試。
- Spec：S1／S2／S3 均已解決，六檔 SHA256 與凍結版本一致，未發現直接新增 Must Fix；審查者讀取測試與主流程證據，未自行重跑測試，另執行 diff check 通過。
- 範圍嚴守原三項 finding、共同執行路徑、相關回歸及文件；沒有擴大完整重審。沒有 Should Fix／Optional 待處置，沒有未解安全／隱私／資料完整性疑慮。
- 已完成一輪修正及複查，0 未解阻擋，符合停止條件；不需第二輪。若仍有 Must Fix，兩輪後必須停止自動修正的規則仍適用，不能以測試全綠代替獨立審查。

## Acceptance Boundary

Stage 5 通過，5.1–5.3 可勾選；Stage 6 五項保持未勾選。本次未部署、commit、push、註冊真實指令或操作遠端 D1。

已知限制（已處置為設計／操作限制，不是未解 finding）：

- 管理員會繞過頻道覆寫，因此採保守配置，任何 Administrator 角色即拒絕，包含未指派角色；只能以 owner／Bot 成員開放閱讀。檢查至發送間仍可能有人變更權限，不能保證跨系統原子驗證；需維護私人配置，不自動修改 Discord。
- callback 已接受但回應遺失，可能未保存且仍顯示處理中；同互動重播不恢復未保存草稿或保證提供按鈕。新按鈕互動只恢復已有 Entry。
- 送達未知時 nonce 只有有限去重期間，不能保證永久只送一次；私人結果送達亦受外部服務及 Worker 中斷限制。

人工驗收待 Stage 6：手機／電腦跨頻道 `/record` 應私人回報、原文僅在私人日記頻道；第二帳號應不可閱讀／使用；可控 Bot 發言權限失敗應保留「已保存」並可修復後按新按鈕只補未確認片段；重按完成不重送。未操作，不宣稱人工通過或已上線；Stage 6 另由使用者指定與授權。

## Official Evidence

2026-12-18 讀取官方文件，測試使用其資料形狀，不把自製 mock 當作平台證明：

- [Discord Permissions](https://docs.discord.com/developers/topics/permissions)：字串 bitfield、VIEW_CHANNEL、角色／成員覆寫及 guild owner／Administrator 繞過。
- [Discord Channel](https://docs.discord.com/developers/resources/channel#channel-object)：guild_id、type、permission_overwrites。
- [Discord Get Current User](https://docs.discord.com/developers/resources/user#get-current-user)：回傳當前請求帳號的 User，核對 id 與 bot 欄位。
- [Discord Guild](https://docs.discord.com/developers/resources/guild#get-guild) 與 [Get Guild Roles](https://docs.discord.com/developers/resources/guild#get-guild-roles)：owner_id 與 roles 的 permissions；不需列舉成員。
- [Discord Interactions](https://docs.discord.com/developers/interactions/receiving-and-responding#create-interaction-response) 與 [Status Codes](https://docs.discord.com/developers/topics/opcodes-and-status-codes#json-json-error-codes)：初次 callback、原結果 PATCH、40060 表示已確認。

## Stage 5.4 Finding Fixes — Follow-up Review Pending

- 原審查：使用者提供的獨立 Change Review；比較基準 `f68edd4f5eae06977735f82ae1b86e81d1a07435`，審查前 HEAD `dac3703ef2034e676f4c3deb87bba3a8eedaac37`。原 finding 與本次修正前版本一併保留於本節。
- 本文件前段的 Acceptance Boundary 記錄的是新增指定閱讀者前的舊結論；現行閱讀權限以變更規格與本節修正為準。
- 修正前後版本：修正前為上述 `dac3703` 加上當時未提交的 `DISCUSSION.md`、`docs/discussions/2026-12.md`；修正後為相同 HEAD 加本節列出的檔案內容。兩份討論紀錄均保留，未納入審查差異。
- **Must Fix 1**（原位置：`scripts/check-environments.ts:54`、`src/discord.ts:168`）：環境檢查只確認兩組閱讀者 ID 相同，執行期也接受任一格式有效的 ID；若兩組誤填同一人，錯誤帳號可能讀取日記。正式 `.dev.vars` 缺少，原審查無法核實正式設定。根因是沒有在環境檢查與執行期共用規格指定的身分。新增共用 ID 常數，兩組實際設定須精確符合規格；`/record`、表單提交及重試共用的日記設定檢查亦拒絕其他 ID。回歸測試確認同一個錯誤但有效的 ID 不能通過 preflight，亦不能觸發資料庫或 Discord 操作。
- **Must Fix 2**（原位置：`acceptance.md:26`）：頻道檢查仍採舊讀者規則，會把合法的指定閱讀者或已核對的 Bot managed role 判成不合格。將步驟改為核對本人、指定閱讀者、該環境 Bot managed role，以及拒絕其他角色與未列名成員；guild owner 與 Administrator 條件保留。
- **Should Fix 1**（原位置：`record-capture.ts:98`、`docs/operations/discord-bot.md:163`、`record.test.ts:156`）：錯誤提示、操作排查表與相應斷言曾稱只有本人和 Bot 可讀；已同步為本人、指定閱讀者及該 Bot。
- **Should Fix 2**（原位置：`acceptance.md:91`）：Stage 6 的「第二帳號」未說清楚測試對象。改成分別確認指定閱讀者可讀但不能使用日記功能，以及未列名帳號不能閱讀；缺任一帳號時分別記為未測。
- 修正前紅燈：新增的回歸測試在修正前有 3 項失敗，分別指出錯誤 ID 被 preflight 接受、執行期仍開啟表單，以及隱私提示仍使用舊文字。
- 修正後證據：`npm test` 301 項通過；`npm run typecheck` 通過；`npx openspec validate capture-diary-entry --strict` 通過；`npm run check:environments -- --examples` 通過；`git diff --check` 通過。完整測試須將 `XDG_CONFIG_HOME` 指向可寫的暫存目錄；否則沙箱阻擋 Wrangler 寫入使用者設定目錄。Workers 靜態分析仍顯示沙箱無法讀取父目錄的警告，但八個測試檔均完整通過。
- 環境限制：正式 `environments/production/.dev.vars` 仍不存在，因此未檢查實際正式 ID；假範例只驗證工具流程，不能代替正式環境核對。沒有執行真實 Discord、Worker 或部署操作。
- **狀態：**程式與文件修正已完成，獨立 Follow-up Review 尚待執行；不得勾選 Stage 5.4 或繼續 Stage 6。Follow-up 應以上述固定基準比較目前工作樹，逐項複查原四項 findings、直接受影響路徑及回歸測試。

修正後檔案指紋（SHA256）：

| 檔案 | SHA256 |
| --- | --- |
| `docs/operations/discord-bot.md` | `bb5248a9f812b148ba3c57946419e3e03f9776e0132cac74fda9fec335a5bdf6` |
| `openspec/changes/capture-diary-entry/acceptance.md` | `58cced4fc09a102e8fed4c91e8d21181cd47beffb7626ffba5caea7a715730ad` |
| `openspec/changes/capture-diary-entry/design.md` | `6b5f4c0dd0e06ba31cad0ca82ef8da22b916a6699ab50ba5e18774689aad6c29` |
| `scripts/check-environments.ts` | `7d6f53a2e4aadfebbc6c8c450facdb0639e3aca3c90fb8a6a60d595b9f547b1d` |
| `src/diary-reader.ts` | `0f78fe09cf82eee8b641d3faf2b249988bb40ec0e63ca6026e1a41e452144e42` |
| `src/discord.ts` | `8719e8ee2db70d8afa1f5d83e95a111dda94f18e992155355ebc85d303feb3d8` |
| `src/record-capture.ts` | `52082037cca05e2aea707f515795880bade29069d71dbf218cac6ca775ad02b9` |
| `tests/record.test.ts` | `c6b9ec47fa761a686befc02ae64821d8e86e41fe76f4469e5173f65b059e8611` |
| `tests/tooling/check-environments.test.ts` | `b11355d055ba4628ae9193f5d939ceb49b9d54993a1edc008a6491ede62b6d83` |
