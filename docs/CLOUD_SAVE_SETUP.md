# 雲端存檔設定教學（Firebase Spark 免費方案）

本功能採 **Firebase Spark 純免費方案**，不需要綁信用卡、不需要 Cloud Functions、也沒有免費版 7 天休眠限制。設定完成後，孩子只要用「機師代號＋數字暗號（4–12 碼）」就能在家裡與學校電腦之間讀取與同步經典／守城雙模式進度。

---

## 1. 建立 Firebase 專案

1. 前往 [Firebase Console](https://console.firebase.google.com/)，登入 Google 帳號並按「建立專案」。
2. 輸入專案名稱（例如 `mecha-type-wars`）。
3. **Google Analytics 可直接關閉**（本遊戲不蒐集個人資料）。
4. 確認方案維持 **Spark（免費）**，不用綁定任何付款方式。

## 2. 開啟登入驗證（Authentication）

1. 左側選單 → **Build → Authentication → 開始使用**。
2. 在「Sign-in method」分頁點選 **電子郵件／密碼（Email/Password）**。
3. 開啟 **電子郵件／密碼** 開關（**不用**開電子郵件連結免密碼登入），按「儲存」。

> 玩家介面不會要求輸入信箱；前端會把「機師代號」經雜湊轉成內部代號登入，資料庫不存真實 Email。

## 3. 建立 Firestore 資料庫

1. 左側選單 → **Build → Firestore Database → 建立資料庫**。
2. 資料庫位置建議選 **`asia-east1`（台灣）**，連線最穩、延遲最低。
3. 安全規則先選 **以正式版模式啟動（Start in production mode）**，按「建立」。

## 4. 貼上安全規則

1. 進入 **Firestore Database → 規則（Rules）** 分頁。
2. 將本專案根目錄的 [`firestore.rules`](../firestore.rules) 全部內容複製貼上，取代原本內容。
3. 按 **發佈（Publish）**。

此規則已在資料庫層硬性把關：
- 只能讀寫自己的存檔，單筆存檔上限 32 KB。
- 新帳號必須持有**未使用**的邀請碼才能建立，且會同時將邀請碼標記為已領用。
- 每個帳號總邀請配額上限 **100**，且須達 **3 級**（或管理員帳號）才能產生新邀請碼。
- 版本號必須逐次遞增，避免舊分頁靜默蓋掉較新的雲端進度。

## 5. 放入第 1 組起始邀請碼

1. 進入 **Firestore Database → 資料（Data）** 分頁。
2. 按「**開始集合**」，集合 ID 輸入 `invites`。
3. 新增第一份文件：
   - **文件 ID**：`START1`（或自訂 4～12 碼大寫英數）
   - 欄位如下：
     - `createdBy`（string）：`admin`
     - `createdAt`（string）：`2027-01-01T00:00:00.000Z`
     - `usedBy`（null）：`null`
     - `usedAt`（null）：`null`
4. 之後你在遊戲內用剛剛第 3 步建立的起始邀請碼（例如 `START1`）建立自己的帳號後，若希望不受 3 級限制隨時產生邀請碼，可在 `saves/{你的 UID}` 把 `isAdmin` 改成 `true`。

## 6. 取得 `apiKey` 與 `projectId` 並填入專案

1. Firebase Console 左上角齒輪 → **專案設定 → 一般**。
2. 往下拉到「您的應用程式」，點 `</>` 新增一個 Web 應用程式（名稱隨意，不用勾 Firebase Hosting）。
3. 從產生的設定中找到 `apiKey` 與 `projectId`。
4. 選擇其中一種方式填入：
   - **方式 A（推薦，GitHub Pages 自動帶入）**：  
     到 GitHub 專案 **Settings → Secrets and variables → Actions → Variables** 新增兩組 Repository variable：
     - `VITE_FIREBASE_API_KEY`
     - `VITE_FIREBASE_PROJECT_ID`  
     之後每次推送部署會自動打包進去（這兩個是 Firebase 前端公開識別值，安全性由 Firestore Security Rules 把關）。
   - **方式 B（本機直接填寫）**：  
     建立專案根目錄 `.env.local`（不要提交到 Git），或直接修改 `src/config/firebaseConfig.js` 的預設字串。

## 7. （選做）限制 API Key 網域與 API 範圍

1. 前往 **Google Cloud Console → API 和服務 → 憑證**，點進 Firebase 自動建立的 Browser API Key。
2. 在「應用程式限制」選 **網站（HTTP 參照網址）**，加入 `https://zakk0610.github.io/*`（本機測試可另加 `http://localhost:*`）。
3. 在「API 限制」勾選本功能用到的 3 個 API：**Identity Toolkit API**、**Token Service API**、**Cloud Firestore API**，按「儲存」。

這樣即使別人從網頁原始碼看到 `apiKey`，也無法在其他網站盜用額度。

---

## 日常管理與注意事項

- **忘記數字暗號怎麼辦？**  
  因為不收信箱，玩家無法自助收重設信；你可以在 Firebase Console → Authentication 找到該帳號幫小孩重設，或請他直接用你給的新邀請碼開新代號。
- **有人亂發邀請碼怎麼止血？**  
  在 `saves/{uid}` 把 `inviteQuota` 改成 `0`（或與 `invitesCreated` 相同），該帳號就無法再產生新邀請碼。
- **離線單檔版（`dist-single/index.html`）**：  
  會自動顯示「離線模式（僅本機存檔）」，原本的複製／貼上存檔代碼照常可用。
- **每日免費額度（Spark）**：  
  讀取 50,000 次／日、寫入 20,000 次／日、儲存 1 GiB。若超過會暫停到隔天重置，**不會扣款**。
