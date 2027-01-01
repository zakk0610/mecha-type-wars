# 純前端 Canvas 2D 遊戲效能、存檔衛生與自動化守門規範

> **跨專案可攜度**：★★★★★（適用於所有 Vite + Vanilla ESM + Canvas 2D 純前端網頁遊戲與 GitHub Pages 單人專案）  
> **本專案參照實作**：[`src/engine/renderer.js`](../../src/engine/renderer.js)、[`src/main.js`](../../src/main.js)、[`src/engine/storage.js`](../../src/engine/storage.js)、[`tests/unit/copy-guard.test.mjs`](../../tests/unit/copy-guard.test.mjs)、[`vite.config.js`](../../vite.config.js)

---

## 1. Canvas 2D 與動畫迴圈效能不變量

### 1.1 跨更新率（60Hz / 120Hz / 144Hz）一致
- 所有移動、冷卻、粒子壽命、抖動與特效都必須以 `dt`（秒或 `dtMs`）推進，**禁止假設每幀固定 16.6ms**。
- 每次 `requestAnimationFrame` 必加時間步長上限：`const dt = Math.min(0.05, (now - lastTime) / 1000)`，防止切換分頁回來瞬間穿牆或暴斃。
- HiDPI 縮放上限夾在 `Math.min(window.devicePixelRatio || 1, 2)`，避免 3x 行動裝置像素數暴增拖垮繪製。

### 1.2 熱迴圈三大禁令
- **嚴禁於每幀粒子／單位繪製迴圈內使用 `ctx.shadowBlur`**（軟體光柵成本極高，改以預繪漸層圓或實心外輪廓模擬發光）。
- **嚴禁在粒子／浮字 `for` 迴圈內逐顆呼叫 `ctx.save()` / `ctx.restore()`**：將共用狀態（對齊、描邊寬度、顏色）提到迴圈外，整批只包一次 `save()/restore()`。
- **嚴禁於 `render()` 每幀呼叫 `resize()` 或 `getBoundingClientRect()`**：畫布尺寸應透過 `ResizeObserver` 或 `window.resize` 事件快取，避免每幀觸發強制同步版面重排（Forced Synchronous Layout）。
- **Flexbox 內的 `<canvas>` 須脫離內在尺寸並於 `resize()` 即時重繪**：容器設 `position: relative; flex: 1 1 0;`，畫布設 `position: absolute; inset: 0; width: 100%; height: 100%;`；`resize()` 讀取 `parent.clientWidth / clientHeight` 並以 `Math.round(w * dpr)` 取整，尺寸變更後若已快取最近狀態（`_lastState`）立即呼叫 `render(_lastState)`，徹底避開 `ResizeObserver` 於 `rAF` 之後、Paint 之前清空畫布導致抽屜開關閃白或全黑。

### 1.3 延遲計時器雙重防護與無頭可測性
- 凡排程延遲命中、震波、魔王登場或連段音效，皆應於換關／暫停／結束時主動取消（或綁定於模擬時間 `this.time` 而非裸 `setTimeout`）；若使用非同步回呼，進入時必二次檢查 `this.running` 與目標 `hp > 0`。
- **Web Audio 精準時鐘排程＋同類音效節流**：所有連音與延遲音效（含附身、合體）一律使用 `ctx.currentTime + delaySec` 取代不可取消的 `setTimeout`；高頻戰鬥音效（雷射、斬擊、爆炸、盾擊、擊退）加入 20–65ms 節流、同時發聲上限（`MAX_ACTIVE_SFX`）並於 `onended` 主動 `disconnect()`，避免大混戰破音與音訊執行緒過載。
- **引擎層無頭可測**：`src/engine/*` 存取 `window` / `document` / `Image` 前一律檢查 `typeof window !== 'undefined'`（或對應全域物件存在），純資料規則（如 `spritePlanner.js`）與 `.webp` 靜態匯入分離，確保純 Node.js `node:test` 單元測試可直接驅動引擎邏輯。

---

## 2. HUD 零待機重排（Zero-Reflow）原則

戰鬥中 HUD 每秒可能更新數十次，若直接整包重建 `innerHTML`，除了造成版面重排（Layout Thrashing），還會打斷按鈕點擊與 CSS 轉場動畫。

- **DOM 快取更新**：進戰鬥前建一次卡片 DOM 並保存節點參照，戰鬥中只比對差異更新文字、class 與 CSS `transform`；虛擬鍵盤高亮加上狀態簽章與已亮鍵集合追蹤，未換題時達成 0 次寫入、換題時僅更新少數變動按鍵。
- **純合成層進度條**：血條、能量爐與卡片水波冷卻遮罩一律優先用 `transform: scaleX()` / `scaleY()`（搭配 `transform-origin: bottom`），不改動 `height` / `width` / `top`。
- **卡片狀態切分清晰**：冷卻中卡片隱藏文字題目改顯遮罩，避免 DOM 尺寸跳動。

### 2.1 繁體中文 UI 清晰度與濾鏡避雷（1x 螢幕友善）
- **字重須與實際載入值一致**：若 Google Fonts 只載入 `Noto Sans TC` 的 `500;700;900`，嚴禁對小字寫 `font-weight: 800`（瀏覽器會向上跳至 `900` 特粗黑體，使 1080p 1x 螢幕上的多筆畫繁體字黏糊）。小標籤／徽章維持 `12.5px–13px` 搭配 `500` 或 `700`，`900` 僅留給大型標題與數字（`≥ 18px`）。
- **離線繁體回退與控制項繼承**：`body` 字型堆疊固定補上 `"PingFang TC", "Microsoft JhengHei"`，並設 `button, input, select, textarea { font-family: inherit; }`，避免單檔離線版或原生按鈕退回模糊／假粗體字型。
- **濾鏡不得包住文字容器**：鎖定／冷卻卡片若需降飽和或變暗，僅將 `filter: saturate(...)` 套在立繪圖框或圖片節點，避免整張卡片文字進入離屏濾鏡層而失銳。
- **SVG 縮放實看字級換算**：放在 `viewBox` 內且受 `max-height` 等比縮小的繁體文字（如戰術地圖節點名、寶箱與傳送門標籤），不可直接套用 CSS 的 `12px`；須以 `實看字級 = SVG font-size × (實際顯示高度 / viewBox 高度) ≥ 12px` 反推（例如 `400px` 畫布壓到 `280px` 時，SVG 標籤至少須 `15–17` 並配 `font-weight: 700`），同時於單元測試鎖定下限防回歸。

---

## 3. 純前端存檔衛生與跨裝置存檔代碼

參考 [`src/engine/storage.js`](../../src/engine/storage.js)：

1. **精簡儲存原則**：`localStorage` 只存玩家進度（等級、資源、解鎖 ID、設定、弱鍵統計），**絕不重複寫入靜態關卡／圖鑑／題庫設定**，避免日後改數值被舊存檔覆蓋。
2. **UTF-8 安全存檔代碼**：使用 `TextEncoder` / `TextDecoder` 搭配 `btoa` / `atob`（不要直接 `btoa(json)`，遇中文暱稱會噴例外），並加上版本前綴（如 `MTW1-`）便於識別與未來升版遷移。
3. **強制 `normalizeSave` 清理閘門**：
   - 無論從 `localStorage` 讀取或玩家貼上存檔代碼匯入，皆須通過同一支 `normalizeSave()`：
     - 數值一律 `clampInt(val, min, max, fallback)`，防 `NaN`、`Infinity` 或負數注入。
     - 陣列類欄位（天賦、解鎖單位、出戰編隊）一律去重並以靜態白名單過濾。
     - 壞格式或損毀代碼拋出**友善繁體中文錯誤訊息**，不裸露英文 `SyntaxError` 或 `DOMException`。

---

## 4. 自動化文案與資料守門（Zero-Dependency Unit Tests）

用 Node.js 內建 `node:test` ＋ `node:assert/strict`（零額外測試框架依賴），在每次 `npm run test:unit:dot` 封鎖高風險回歸：

- **文案守門測試（`copy-guard.test.mjs`）**：掃描所有玩家可見檔案（排除註解行），以正則封鎖禁用術語（`Lv.`、`EXP`、`BOSS`、`OVERDRIVE`、年齡標籤、已淘汰舊名稱）與常見非台灣／簡轉繁殘留（`專克`、`遠程`、`刷新`、`通關`、`進化形態`、`單個`），並鎖定雙模式大廳頁尾意見回饋連結，確保人工審稿與 `speak-human-tw` 結論永久自動化生效。
- **靜態資料完整性測試（`gamedata.test.mjs`）**：驗證關卡波次引用的敵人 ID、天賦節點 ID、解鎖階段皆有效且無斷鏈。
- **存檔遷移與邊界測試（`storage.test.mjs`）**：驗證 v1 舊存檔遷移、壞代碼拒絕、超界數值夾限與金幣解鎖邏輯。
- **實機截圖驗收精靈載入（防靜默降級）**：若畫布渲染器保留純色矩形 fallback，單元測試無法發現錯誤的精靈鍵名（如誤傳兩參數而非 `'ally:id'`）；凡改動渲染器或精靈註冊表後，必須透過無頭瀏覽器截圖肉眼確認真實 WebP 精靈繪製成功。

---

## 5. 雙模式打包、多頁 A/B 試玩與推前防呆

- **雙模式建置（[`vite.config.js`](../../vite.config.js)）**：
  - `npm run build`：產出標準 `dist/` 部署至 GitHub Pages（`base: './'`，`assetsInlineLimit: 4096`），讓全部 WebP 圖檔保持獨立帶 hash 靜態檔、可長期快取並搭配 `preloadBattleSprites()` 按關卡按需載入（`img.decoding = 'async'`），避免數十上百張圖 Base64 內嵌撐爆主 JS。
  - `npm run build:single`：以 `SINGLE_FILE=true` 搭配 `vite-plugin-singlefile` 與 `assetsInlineLimit: 100000`，將所有 JS、CSS 與 WebP 精靈圖壓成單一離線 HTML（`dist-single/index.html`），方便無網路教室或家長直接雙擊離線試玩。
- **多頁 A/B 試玩並行建置**：進行核心玩法大改版時，可在 `vite.config.js` 僅於非單檔模式（`!isSingle`）設定 `build.rollupOptions.input`（如 `index.html` ＋ `pvz.html`），共用靜態精靈、音訊與鍵盤模組，並為試玩頁配置獨立 `localStorage` 鍵名與大廳雙向切換連結，同時不破壞 `npm run build:single` 單檔離線打包。
- **提交前單一指令全驗**：
  ```bash
  npm run lint && npm run test:unit:dot && npm run build && npm run build:single
  ```
- **搭配 `.githooks/pre-push` 與 GitHub Actions CI**：本機推前與雲端部署雙層把關，零手動漏測。
