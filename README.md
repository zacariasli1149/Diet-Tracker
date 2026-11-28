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
| 雲端同步 | Firebase（Google 登入 + Firestore），離線也能用，連上網後自動同步 |

## 一、部署（Cloudflare Workers，已連接 GitHub）

App 部署在 Cloudflare，並連接這個 GitHub repo。推送到生產分支後，Cloudflare 會自動執行 `npm run build`，把 `dist/` 發布出去，大約 1–2 分鐘生效。

- 建置指令：`npm run build`，輸出目錄：`dist`
- 用手機瀏覽器打開網址 → 「分享 → 加入主畫面」（iPhone 建議用 Safari）。

> 沒設定 Firebase 前，App 會以「本機模式」運作，資料只存在該裝置的瀏覽器。

## 二、設定雲端同步（Firebase，免費方案即可）

1. 到 <https://console.firebase.google.com> 建立專案。
2. **Build → Authentication → Get started → Sign-in method** 啟用 **Google**。
3. **Authentication → Settings → Authorized domains** 加入你的 Cloudflare 網域（例如 `xxx.<帳號>.workers.dev`）。
4. **Build → Firestore Database → Create database**（選離你近的區域，例如 `asia-east1` 台灣）。
5. Firestore → **Rules**，貼上本 repo 的 [`firestore.rules`](firestore.rules) 並發布（確保只有你自己能讀寫自己的資料）。
6. **Project settings → General → Your apps → 新增 Web App**，複製 `firebaseConfig`。
7. 打開 App → **設定 → 雲端同步 → 顯示 Firebase 設定**，貼上後按「儲存並重新載入」，再用 Google 登入。
   - 也可以在 Cloudflare 的建置環境變數加上 `VITE_FIREBASE_CONFIG`（內容為 config JSON），之後每台裝置就不用再貼。Firebase web config 不是機密，安全性是靠上面的 Rules。
8. 如果之前在本機模式已經有資料，登入後按「上傳本機資料到雲端」。

## 三、設定拍照分析（選用）

1. 到 <https://platform.claude.com> 申請 API Key（按用量計費）。
2. App → **設定 → AI 照片辨識** 貼上金鑰。

注意：
- 金鑰只存在該裝置的瀏覽器，**不會**同步到雲端；換裝置要重新輸入。
- 這是個人使用的做法。金鑰存在瀏覽器裡，任何能操作這台裝置瀏覽器的人都可能取得它。建議在 Claude Console 為這把金鑰設定**每月花費上限**。若之後要分享給別人用，應改成由後端（例如 Firebase Cloud Functions）代為呼叫。
- 照片估算本質上有誤差（一般 ±20–30%，油和醬汁最難估）。要精準請搭配食物秤，並在「補充說明」填寫實際重量。

## 本機開發

```bash
npm install
npm run dev
```

## 資料結構（Firestore：`users/{uid}/...`）

- `foods`：食物清單（`basis` = `100g` 或 `serving`，`c/f/p` 為每基準單位的營養素）
- `logs`：飲食記錄（`date`、`meal`、`amount`、`c/f/p` 總量）
- `meta/settings`：每日目標；`meta/workout`：七日訓練菜單與輪數
- `backups`：自動 / 手動備份快照

所有刪除都是「軟刪除」（加上 `deletedAt`），可在垃圾桶還原或永久刪除。
