# Tasks

依 [日記規格](specs/diary-entry-capture/spec.md)、[入口變更](specs/discord-command-access/spec.md) 與 [設計](design.md) 執行；本文件的六個編號分組就是 stages，不另開 tickets 或 ADR。

原規劃的 Stage 1–5 已完成 21 項；Stage 5 雙軸 Change Review 與 Follow-up 的既有結果見 [review](review.md)。2026-12-19 使用者變更頻道閱讀需求，新增的 Stage 3.6 與 4.5 已依 TDD 完成；5.4 在兩組實際頻道權限核對通過後完成。Stage 6.1–6.5 已完成，目前 29/29。測試與正式環境部署、人工驗收、資料隔離及未測限制見 [驗收紀錄](acceptance.md)。實作在 `change/capture-diary-entry`；本次未 commit 或 push，工作區仍有先前修改。每次 apply 只做使用者指定的 stages，完成後停止。

依賴順序為 Stage 1 → 2 → 3 → 4 → 5 → 6。Stage 2 是表單到 D1 的中間成果，Stage 3 才完成頻道顯示；不能把中間成果當成完整日記功能或提前部署。

有行為變更時，對一個可驗證情境先看到預期的 Red，再實作至 Green、通過後 Refactor；不要先一次寫完所有測試或把工具啟動失敗算成 Red。資料保存與並行行為使用真實本機 D1，HTTP 入口用測試金鑰真實簽署，Discord 出站 HTTP 才攔截，不呼叫真實雲端。

## 1. Local Diary Storage

- [x] 1.1 配置本機及 Workers 測試用 D1、migration 載入與隔離清理方式；確認測試不使用遠端 binding 或真實憑證，不建立雲端資料庫。
- [x] 1.2 以真實 D1 的保存／讀回失敗案例做 Red，再建立新增型 migration 與最小保存模組：原文、歸屬日期、UTC 建立時間、提交識別、擁有者／環境及可恢復的顯示狀態；確認繁中、換行與 emoji 原文不變。
- [x] 1.3 以重送、並行、相同識別不同內容及跨日重送案例做 Red，再用唯一約束與原子寫入達成一個提交至多一筆；不同表單相同文字仍為不同 Entry，失敗不留下假成功或覆寫原文。
- [x] 1.4 通過後整理資料保存邊界，確認參數化查詢、穩定 Entry 身分及後續分段進度欄位；重跑本 stage 與 typecheck，不新增通用資料庫框架或版本編輯功能。

## 2. Private Record Form and Capture

- [x] 2.1 以真實簽署的 `/record`、modal submit、其他帳號含管理員、錯誤 guild、私訊及缺少身分案例做 Red，再完成私人表單與重複授權；未授權、未知或畸形互動不得碰 D1 或 Discord 出站 HTTP。
- [x] 2.2 以內容空白、4,000 長度邊界、emoji、合法／非法曆日、台北跨 UTC 日、過去及未來日期案例做 Red，再完成內容與日期驗證；明確驗證 UTF-16 計數、保留原文、不虛構事件時間。
- [x] 2.3 以表單取消、成功提交、重送、同日多筆與跨日重送案例做 Red，再接上 Stage 1：開表單不建 Entry，提交先私人確認收到，再保存並回報真實狀態；工作交給可等待的執行流程，不把未保存資料宣稱已保存。
- [x] 2.4 以缺少日記設定、資料庫明確失敗、寫入結果不明及提交衝突案例做 Red，再完成一句白話的保存狀態／原因／解法；不洩漏 token、本文或 stack，不因失敗建立替代 Entry。
- [x] 2.5 整理 HTTP、日期驗證與保存流程邊界；重跑本 stage、Stage 1 及既有簽章／PING／`/ping`／404／405／500 回歸與 typecheck，確認只交付表單到 D1 的中間成果，不提前完成 Stage 3 的顯示 tasks。

## 3. Channel Display and Manual Retry

- [x] 3.1 以短文、接近 4,000 長文、換行／emoji 邊界、mention 及錯誤頻道案例做 Red，再完成固定分段與受控發送：日期／段號計入每則 2,000 上限，只發指定 guild 的指定文字頻道，關閉 mention 與連結預覽，完整原文可由片段順序還原。
- [x] 3.2 以第一段成功後失敗、片段記錄中斷、同時發送及程序重啟案例做 Red，再持久化固定片段、message ID、pending／sent／uncertain 狀態及有限期條件鎖；不能只靠記憶體進度或先查再寫防並行。
- [x] 3.3 以真實簽署重試按鈕的正常／重送／同時點擊／已完成／不屬於自己或本環境／查不到 Entry 案例做 Red，再完成「重試顯示」；只恢復既有紀錄、已確認片段不重送，新的互動使用新 token，逾期鎖能恢復。
- [x] 3.4 以權限不足、無法存取頻道、限流、逾時、未知原因、送達結果不明與私人結果更新失敗案例做 Red，再完成短句提示與安全原因分類；nonce 只作有限去重，不假稱永久不重複，不因顯示失敗刪掉 Entry。
  - 先重新評估 D1 保存、分段發送和私人回覆的總耗時，再決定整次工作的期限及各步驟的時間分配。用 D1 慢、長文只送出一部分的情境驗證仍能回報進度。
- [x] 3.5 通過後整理發送與回報邊界；重跑 Stage 1–3、既有完整回歸與 typecheck，核對背景工作及出站 HTTP 都有期限，沒有裸 Promise、真實外部呼叫或跨環境回退。
- [x] 3.6 針對新確認的指定閱讀者需求，以 TDD 補測試再最小修改頻道隱私檢查：兩環境都只接受設定的同一成員 ID；允許經 Discord 角色 `managed`／`tags.bot_id` 核對的對應 Bot 管理角色，拒絕其他成員／角色、管理員角色與畸形或缺失設定。確認閱讀者不能使用日記指令或重試，失敗仍保留 Entry；重跑相關回歸與 typecheck，不擴為通用權限系統。
  - 2026-12-19：指定閱讀者加 Bot 管理角色的顯示案例先因 `privacy` Red、再 Green；缺少閱讀者時錯誤提示未提閱讀者先 Red、再 Green。未授權閱讀者開表單／提交／重試、角色身分不符、缺少成員覆寫及額外授權的回歸均通過；完整 297 tests 與 typecheck 通過。

## 4. Environment Tooling and Operation Guide

- [x] 4.1 以本機設定載入及缺值／共用目標案例做 Red，再補兩組 DB binding、私人日記頻道與 Worker Bot token 的假值範例及檢查；確認測試／正式 D1、頻道、Bot 與憑證各自獨立，秘密不進版本控制，`/ping` 不依賴新增設定。
- [x] 4.2 以未選環境、單一 `/record` 註冊、保留 `/ping`、dry run 不連線與 token 不輸出案例做 Red，再擴充註冊工具；不註冊全域指令或整批覆寫，不在 Worker 啟動時註冊。
- [x] 4.3 補簡單操作文件：本機 migrations 與測試、兩組目標核對、Bot 安裝／頻道最小權限、秘密用途、手動補送、錯誤提示及回復方式；部署及資料還原另需授權，不能以程式回退代替資料保護。
- [x] 4.4 在乾淨且無真實憑證的本機目錄依文件驗證安裝、local migrations、完整測試、typecheck、兩組打包與註冊 dry run；檢查設定及打包產物，記錄每個規格情境的自動測試或未來人工驗收位置，不建立遠端資源。
  - 2026-12-18：乾淨副本安裝、三組 local migrations、252 tests、typecheck、兩組 build、四次註冊 dry run 均通過；38 個情境對照及限制見 [操作文件](../../../docs/operations/discord-bot.md#本機驗證紀錄)。未部署或執行真實 Discord 人工驗收。
- [x] 4.5 為兩環境補獨立的 `DISCORD_DIARY_READER_ID` 設定範例、環境檢查與操作文件，核對缺值、非數字、與 owner／Bot 相同及跨環境錯誤回退；本機使用假資料做工具回歸與兩組 dry run，不把真實 ID 或 token 放入範例。
  - 2026-12-19：缺少閱讀者、超長 ID、兩環境閱讀者不同的工具案例先 Red、再 Green；假值設定與隔離工具測試 43 項通過。兩組 Worker dry run、兩組 `/record` 註冊 dry run、`check:environments -- --examples`、typecheck 均通過；實際正式 `.dev.vars` 尚未建立，本輪不操作正式環境。掃描 190 個追蹤檔及兩組打包產物，未發現本機 Bot token。

## 5. Independent Review

- [x] 5.1 Stage 1–4 完成後，在新 session 使用 `code-review`，固定比較 `main` 的實作前基準與實際 HEAD；由 Standards／Spec 兩個獨立角度審查，留下規範、需求與實作對照。
- [x] 5.2 同輪審查原始簽章、每次授權、SQL／提交去重、並行與過期鎖、分段／未知結果、秘密與日誌、環境隔離、回復及一句提示；確認沒有誤承諾永久只送一次或混入其他 change 的功能。
- [x] 5.3 修正阻擋問題時採 TDD 並重跑受影響檢查；記錄 findings、修正或無需修正的原因，通過後才勾選並進 Stage 6，不能只憑測試通過替代獨立審查。
  - 2026-12-18：比較 `7d080882` 至實際 HEAD `d01c1954` 的完整 Stage 1–4；三項 Must Fix 已修正，第一輪 Standards／Spec Follow-up 均通過，無未解阻擋；279 tests、typecheck、兩組無秘密 dry-run build 通過。修正保留未提交，Stage 6 未執行；版本、findings、Red／Green 及限制見 [review](review.md)。
- [x] 5.4 在 Stage 3.6 與 4.5 完成後，另開新 session 針對新增閱讀權限做獨立 Change Review；記錄固定基準與待審版本，核對兩組設定、一般／管理角色及成員覆寫、無權操作、資料隔離與回歸證據。必要修正循 TDD 與定向 Follow-up；通過後才恢復 Stage 6 部署驗收，不把舊版審查當成新行為的通過證據。
  - 2026-12-19：獨立 Change／Follow-up Review 已完成；正式設定檢查、兩組 Bot 身分與頻道隱私 API 核對通過，`@everyone` 均拒絕查看、指定閱讀者及對應 Bot 可讀、沒有其他閱讀授權或 Administrator。Should Fix「指定閱讀者重試」原先延至 Stage 6.3；因閱讀者看不到擁有者的私人按鈕，已在 Stage 6.3 新增指定閱讀者 ID 的自動拒絕測試，證據見 [驗收紀錄](acceptance.md)。

## 6. Live Acceptance and Data-safe Rollout

- [x] 6.1 僅在 Stage 5 通過且有對應雲端操作授權後，核對當時免費方案、D1 額度與兩組 Bot／Worker／D1／頻道目標及最小權限，含指定閱讀者與 Bot 管理角色的身分；保留不含秘密的清單，不自動升級付費方案。
  - 2026-12-19：Stage 5.4 通過後完成唯讀核對。Workers Free、官方額度、兩組 Worker 部署版本、Bot／guild／頻道與角色權限、指定閱讀者及 D1 目標均已記錄；測試 D1 為 APAC、3 tables、45,056 bytes，近 24 小時 10 rows read／15 rows written，無待 migration；正式 D1 尚未建立，留待 6.4。未升級付費、未修改或部署資源；帳號整體剩餘額度無法由本次資料確認，詳見 [驗收紀錄](acceptance.md)。
- [x] 6.2 取得測試環境授權後建立／確認測試 D1，核對並套用新增型 migrations、設定秘密、先註冊 dry run 再部署及註冊單一測試 `/record`；確認正式設定及資料未變。
  - 2026-12-19：確認測試 D1 ID `48b21345-bf49-4a1e-bf55-3d576ad7c005`、3 張表且無待套用 migration；從被 Git 忽略的測試 `.dev.vars` 成功設定 7 個 Worker secrets，未讀出或記錄秘密值。`npm run build:test` dry run 通過且只綁定 `diary-test`；測試 Worker 部署成功，版本 `a89f7e11-1930-49af-a0b8-b604efe28a90`。測試 guild command API 確認 `/record` 已註冊且原 `/ping` 保留。正式 Worker 仍為版本 `5021c2d7-255f-4aed-86d7-4410e533bf8a`，正式環境未修改；Stage 6.3 尚未開始。細節見 [驗收紀錄](acceptance.md)。
- [x] 6.3 在手機、電腦及不同指令頻道完成測試驗收：私人表單、取消、今天／補寫／未來拒絕、4,000 長文分段、同日多筆、重送、可控的頻道權限失敗與恢復後按鈕補送、已確認段落不重送、操作提示及 `/ping` 回歸；確認指定閱讀者可看頻道但不能操作日記、未列名帳號不可閱讀，第二帳號不可用就記錄人工未測與自動證據，不偽造通過。
  - 2026-12-19：已完成測試環境人工驗收：電腦／手機記錄、取消、今天／過去／未來日期、同日多筆、不同指令頻道、長文、mention／預覽抑制、`/ping`、權限失敗後重試，以及指定閱讀者與未列名帳號的讀取／操作限制均有結果。私人重試按鈕無法由指定閱讀者在 Discord UI 操作，新增 `tests/record.test.ts` 指定 ID 回歸案例，核對私人拒絕且不碰 D1／Discord；`tests/record.test.ts` 89 項、`tests/entry-display.test.ts` 36 項與 typecheck 通過。部分送達後只補送未確認片段由自動測試驗證，沒有在真實 Discord 人為製造中途失敗。部署 D1 的該次重試筆數未獨立查詢；本機自動測試及畫面結果記錄於 [驗收紀錄](acceptance.md)。OpenSpec strict validation 通過；Stage 6.4／6.5 未執行。
- [x] 6.4 正式環境另有對應授權後，核對目標與既有資料還原點／匯出，套用新增型 migrations、配置獨立頻道、指定閱讀者及秘密、部署與註冊正式 `/record` 並重做必要驗收；確認測試仍可用、資料未混用，不刪資料配合程式回退。
  - 2026-12-19：使用者明確授權並完成正式 rollout。正式 D1 新建、`0001` migration、7 個 secrets、dry run、Worker 版本 `e8307181-a0a5-4795-be44-3d833b938fd5` 部署及 `/record` 註冊完成，`/ping` 保留。正式 `/ping`、`/record` 開啟／取消、正式保存與頻道顯示均通過；正式 D1 有 1 筆 `sent` Entry／1 段送達，測試 D1 筆數前後均為 7。兩組 endpoint、指令、D1 分離；無既有正式資料需匯出，無刪除資料或付費升級。驗收細節見 [acceptance.md](acceptance.md)。
- [x] 6.5 留下環境、版本、migrations、時間、預期／實際結果、人工未測、回復步驟與已知限制；全部必要驗收完成才結案，未操作的項目保持未勾選，不把本機通過或背景工作啟動寫成已上線成功。
  - 2026-12-19：Stage 6.1–6.4 的部署與驗收結果、D1 migration／建立時間、Worker 版本與部署時間、預期／實際結果、未執行的實機情境、回復命令、資料保護及免費額度限制已整理於 [驗收紀錄](acceptance.md)。OpenSpec strict validation 通過；無日記原文或秘密值寫入文件。Change tasks 為 29/29；本次沒有 commit、push、merge 或歸檔。
