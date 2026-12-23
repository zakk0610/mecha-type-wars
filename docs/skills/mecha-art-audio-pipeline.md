# Mecha Type Wars — v2 2D 精靈圖產線與純 Web Audio 音效規範

> **跨專案可攜度**：★★★★★（適用於所有 2D 賽璐珞 Q 版精靈圖產線、離線單檔 WebP 打包與純 Web Audio／TTS 遊戲音訊）  
> **本專案參照實作**：[`src/engine/sprites.js`](../../src/engine/sprites.js)、[`src/engine/audio.js`](../../src/engine/audio.js)、[`vite.config.js`](../../vite.config.js)

本文件整理自實戰驗證的 2D Q 版精靈圖產線與零外部音檔 Web Audio 規範，專供《機甲打字大戰爭》v2 美術重製（1 / 5 / 10 級機甲進化、猛獸機械敵軍）與配樂／TTS 語音調校使用，亦可直接供其他 2D 網頁遊戲專案借鏡。

---

## 1. 2D 賽璐珞 Q 版機甲與猛獸機械精靈圖鐵律

### 1.1 100% 原創與反鋼彈防線
- **零商用 IP**：絕不將第三方商業動漫／遊戲美術傳入 `generate_image` 的 `ImagePaths`；精靈圖內**嚴禁出現任何文字、英文字母、數字或日文片假名**。
- **反鋼彈特徵**：我方 Q 版機甲採圓潤厚實原創比例，**禁止**額頭 V 字天線、白藍紅鋼彈臉罩與下巴散熱孔、雙綠眼、光束軍刀輪廓。
- **兒童友善零恐懼**：受擊／擊退採可愛漫畫風格（小火花、冒煙、暈眩星），禁止寫實裂口或恐怖風格。

### 1.2 粗墨線、純賽璐璐與無損去背（Chroma-Key）
- **粗外輪廓墨線**：全角色與 2D 賽璐璐能量光效皆加上清晰 `#1C1917` 外輪廓（約 `4–5px`），**嚴禁半透明噴槍暈光／霧氣**，確保去背邊緣零毛邊。
- **色鍵背景規範**：
  - 含綠色／翡翠色裝甲或光效之單位：一律生成於 **`#FF00FF` 純洋紅底**。
  - 其餘所有單位：一律生成於 **`#00FF00` 純綠底**。
  - 去背採純 Pillow BFS flood-fill ＋ `2px` 邊緣 despill，並確認武器與四肢縫隙內**無封閉背景色塊殘留**。

### 1.3 統一朝向、比例正規化與接地鎖定
- **統一朝向**：我方機甲原生朝 **3/4 右**，敵方猛獸機械原生朝 **3/4 左**（避免對非對稱或混極性精靈圖盲目水平翻轉導致武器／披風／視線方向矛盾）。
- **防武器壓縮本體（Anti-Weapon-Shrink）**：縮放正規化時須以**機甲本體高度（腳底至頭頂）**為基準，不可盲目依巨砲／長劍外框縮放，避免重裝或長武器單位被縮得比基礎機甲還小。
- **統一接地線（Ground-Line Lock）**：同系列精靈圖（含 1 / 5 / 10 級進化與受擊態）腳底鎖定相同 `maxY`，確保在橫向戰場對推時不浮空、不穿地。

### 1.4 單一錨點進化連續性與防畫風飄移
- **進化錨點**：產出 5 級、10 級進階外觀或重繪修圖時，務必將**已定案的 1 級原圖（與同系已定案圖）**直接作為 `ImagePaths[0]` 參考，**絕不拿未核准或畫風偏平的中間草稿二次延伸**。
- **四區明度差與實景 QA**：
  - 深色金屬／黑曜裝甲底色亮度維持 `V ≥ 26%`（並配清晰高光），相鄰部位維持 `|ΔV| ≥ 20%`，避免縮小時糊成黑團。
  - 鎖定立繪前，必執行 **25% 縮圖灰階測試（Squint Test）** 與**實戰背景合成檢核**，確認不被戰場天空／地面吃色。

### 1.5 Vite ES Module 靜態匯入與單檔離線打包（實戰參考）
- 所有精靈圖壓縮為 `.webp` 後放於 `src/assets/sprites/`，並以 **ES Module 靜態 `import`**（見 [`src/engine/sprites.js`](../../src/engine/sprites.js)）載入，而非手寫 `/public/...` 字串路徑。
- 搭配 `vite.config.js` 的 `assetsInlineLimit: 100000` 與 `vite-plugin-singlefile`，可同時產出 GitHub Pages 版與單檔離線 HTML（本專案 14 張精靈圖合計約 245 KB，完整單檔離線版僅約 424 KB）。
- `preloadAllSprites()` 與 `getSprite(key)` 內須防呆檢查 `typeof Image === 'undefined'` 與 `img.complete && img.naturalWidth > 0`，確保 Node.js 單元測試環境與首幀未載完時都不報錯。

---

## 2. 純 Web Audio API 合成配樂與 TTS 語音規範

### 2.1 零外部音檔與 iPadOS 相容
- 所有 BGM 與音效皆以純 Web Audio API 即時合成，**不引入 `.mp3` / `.wav`**，維持 `npm run build:single` 單檔離線試玩版輕量與零外連依賴。
- 實作 `unlockAudio()` 與 `navigator.audioSession.type = 'playback'`（若瀏覽器支援），確保 iPadOS / Safari 首次互動即正常出聲。

### 2.2 試聽先行（Audition-First）與 TTS 降噪（Ducking）
- **試聽先行**：新增或大改戰鬥 BGM 前，先產出獨立互動 HTML 試聽頁（以與 `src/` 相同之 Web Audio 合成碼實作），提供：
  - 曲目即時切換
  - **危機加速模式（Pinch Mode：`+7% BPM` ＋ 較亮濾波器）**，模擬大魔王登場或我方基地低血量張力
  - **大廳低通濾波（`~460 Hz`）**，模擬整備／選關背景狀態
  - **TTS 唸字降噪測試（`duckBgmForSpeech`）**
- **語音清晰度**：BGM 主旋律避開 `1–3 kHz` 刺耳連續雜訊，Web Speech 朗讀注音／國字／英文單字期間平滑降低 BGM 音量。
