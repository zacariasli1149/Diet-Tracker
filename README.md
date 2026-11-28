# 減脂日記（Diet Tracker）

追蹤飲食（碳水 / 脂肪 / 蛋白質）與七日循環訓練菜單的手機網頁 App，可加到主畫面當 App 使用，支援雲端同步與還原。

## 功能

| 功能 | 說明 |
|---|---|
| 總熱量 | 只用三大營養素計算：碳水 ×4、蛋白質 ×4、脂肪 ×9 kcal |
| 每日目標 | 設定碳水 / 脂肪 / 蛋白質克數 → 自動算總熱量與比例；記錄時即時顯示每項「還差幾克」 |
| 食物清單 | 新增的食物都會存成清單，可搜尋、加星號、寫筆記 |
| 營養標示換算 | 食物可設定「每 100 公克」或「每一份（顆、片、瓶…）」，記錄時只要輸入吃多少就自動換算 |
| 快速加入 | 最近 7 天吃過的食物＋常用食物，一鍵帶入上次的份量 |
| 拍照分析 | 用 Claude 視覺模型辨識照片中的食物、估算重量與營養素，可逐項修正後再加入，也能順便存進食物清單 |
| 訓練菜單 | 七天（不綁日期），每天自訂動作；打勾完成，七天全勾完自動開始新的一輪並記錄輪數 |
| 防誤刪 | 刪除都會先進「垃圾桶」可還原；每天自動備份（保留 30 份），可還原到任一時間點；可匯出 / 匯入 JSON 檔 |
| 雲端同步 | Cloudflare（Worker + Durable Object SQLite），用同步密碼開啟；離線也能用，連上網後自動同步 |

## 一、部署（Cloudflare Workers，已連接 GitHub）

App（網頁＋後端 API）整個部署在 Cloudflare。推送到生產分支後，Cloudflare 會自動建置並部署，約 1–2 分鐘生效。

- 建置指令：`npm run build`；部署指令：`npx wrangler deploy`（設定在 `wrangler.jsonc`）
- `wrangler.jsonc` 裡的 `name` 必須和 Cloudflare 後台的 Worker 名稱一致
- 資料存在 Durable Object 內建的 SQLite，部署時自動建立，不需要另外建資料庫

## 二、開啟雲端同步

1. Cloudflare 後台 → **Workers & Pages** → 這個 Worker → **Settings → Variables and Secrets** → **Add**
   - 類型選 **Secret**，名稱 `SYNC_TOKEN`，值是你自己想的同步密碼（建議 16 個字以上，越亂越好）
2. 打開 App → **設定 → 雲端同步**，輸入同一組密碼 → **開啟同步**
3. 其他裝置也一樣輸入密碼即可。第一次開啟時，這台裝置原本的資料會自動合併上傳。

同步方式：每次修改後約 1.5 秒自動上傳、切回 App 時與每 60 秒自動同步；離線時先存在手機，連上網後自動補傳。兩台裝置改到同一筆資料時，以最後修改的為準。

## 三、設定拍照分析（選用）

建議做法：同樣在 **Variables and Secrets** 新增 Secret `ANTHROPIC_API_KEY`（到 <https://platform.claude.com> 申請，按用量計費）。開啟同步的裝置都能直接使用，金鑰不會存在手機上。建議在 Claude Console 設定每月花費上限。

沒開同步時，也可以到 App 的 **設定 → AI 照片辨識** 填入只存在該裝置的金鑰。

照片估算本質上有誤差（一般 ±20–30%，油和醬汁最難估）。要精準請搭配食物秤，並在「補充說明」填寫實際重量。

## 本機開發

```bash
npm install
npm run build
echo 'SYNC_TOKEN=dev-secret' > .dev.vars
npx wrangler dev   # http://localhost:8787（含後端 API）
```

## 資料結構

- 前端：資料存在瀏覽器 IndexedDB，開啟同步後與伺服器雙向同步
- 伺服器（`worker/index.js`）：Durable Object SQLite，`docs` 表存所有資料（含遞增序號供增量同步），`snapshots` 表存備份
- 集合：`foods`（食物清單）、`logs`（飲食記錄）、`meta/settings`（每日目標）、`meta/workout`（七日訓練菜單與輪數）

所有刪除都是「軟刪除」（加上 `deletedAt`），可在垃圾桶還原；永久刪除會留下墓碑（`purged`），讓其他裝置也一併刪除。
