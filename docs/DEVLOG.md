# 開發紀錄（DEVLOG）— 機甲打字大戰爭 Mecha Type Wars

本文件持續記錄專案從企劃、專家交叉驗證、版本實作到試玩修正的關鍵決策與演進。

---

## 2026-12-23｜Day 1：企劃定案、4 專家架構辯論、v1 原型落地與文案大瘦身

### 1. 動機與核心限制拍板
- **目標對象**：6～12 歲兒童（家裡有 6 歲鍵盤初學者，需先熟悉台灣標準大千式注音與英文字母位置，再循序漸進到國字與英文單字）。
- **核心題材**：原創圓潤 Q 版日系機甲（避開鋼彈版權風險）× 塔防策略 × 個人機師升級配點與天賦樹。
- **部署與變現**：第一版先走 **GitHub Pages 純前端 ＋ 本機存檔（`localStorage` ＋ 存檔代碼）**；排除廣告（考量 13 歲以下兒童廣告法規與誤觸體驗）。

### 2. 四位專家 Subagent 架構辯論（架構 A vs. 架構 B）
針對「每座塔各有題目，打對對應塔才攻擊」進行零情緒價值評估，拆解出單塔農夫悖論與字首衝突後，延伸出兩套修正架構並交由 **2 位多巴胺心理學大師 ＋ 2 位塔防製作大師** 獨立審核：
- **投票結果**：**3 : 1，改良版架構 A（《貓咪大戰爭》橫向派兵對推）勝出**。
- **四位專家 100% 一致結論**：單線面對 4 座固定砲台（原始架構 B）因無地形幾何差，「蓋在哪個位置確實沒差」，易淪為補彈苦工與 3 天後疲乏的打字作業。
- **整合四位專家反對意見的最終防崩潰公式**：
  1. **同兵種場上硬上限（3 台）＋ 滿員轉「全體齊射」**：解開 6 歲慢打 vs 12 歲快打的雙重指數滾雪球與畫面混亂死穴。
  2. **單鍵 0.1 秒即時微回饋 ＋ 長字進度永不超時歸零**：每打對 1 鍵即射充能雷射與 `+1 經驗`，解決 6 歲放棄長字卡片的挫折斷崖。
  3. **敲敵堡震波跳大魔王 ＋ 金色破盾詞**：提供中高年級反制博弈與逆轉張力。

### 3. v1 第一版原型落地（Commit `36355c4`）
- 建立 `/home/antigravity/mecha-type-wars`（Vite 6 + Vanilla ES Modules + HTML5 Canvas 2D + Web Audio 合成音效 + Web Speech TTS 唸字 + `.github/workflows/deploy.yml`）。
- 實作 41 顆台灣大千式注音／英文實體鍵碼映射（免切換系統輸入法）、零字首衝突出題器、6 種機甲、3 種主堡大砲、5 關卡、機師升級屬性與 3 大天賦樹、本機存檔與跨電腦存檔代碼。
- 邏輯驗證與雙模式打包（GitHub Pages `dist/` ＋ 80 KB 單檔離線試玩版）全數通過。

### 4. 專業文本審閱減法瘦身（Commit `8b4cc1e`）
- 載入自《英文單字 PK 賽》累積的 `professional-copy-reader` 與 `word-arena-copy-guidelines`，派出唯讀審閱編輯掃描全專案 6 個核心檔案。
- **修正重點**：消除三處同螢幕重複的空白鍵大砲提示、修正英文模式重複提示 Bug、清除 `Lv./EXP/HP/ATK/BOSS/OVERDRIVE/T1/引繼碼/洗點` 等兒童不友善術語、全站用語統一（`X 級`、`能量爐`、`主堡大砲`、`重新分配`、`大魔王`、`台`、`存檔代碼`），戰鬥浮字全面壓縮至 3～6 字。

### 5. 試玩回饋、市場研究與 v2 升級藍圖（待執行）
- 派出乾淨脈絡的「遊戲研究專員」Subagent 研究《貓咪大戰爭》爆紅 4 精髓（敲塔震波、擊退 KB 彈飛、疊肉盾深度、10 級脫胎換骨進化）與《Glyphica》、《ZType》、《Epistory》、《Typing Rocket》等高評價打字遊戲機制。
- **透過 `/learn` 正式沉澱跨專案全域 Skill**：新增 `tw-kids-game-ux-guardrails` 並將 `professional-copy-reader` 升級至 v2.1。
- **v2 升級清單（已全數實作完成）**：
  - [x] **美術全面重製**：以 `generate_image` 產出 14 張 2D 日系賽璐珞 Q 版機甲、猛獸機械與雙方要塞精靈圖，並經去背與 WebP 壓縮（共約 245 KB，單檔離線版僅 424 KB）；支援機甲（1 / 5 / 10 級）與基地同步外觀進化光環與光翼。
  - [x] **全面重命名**：鐵衛機（重裝鐵衛／神盾泰坦）、脈衝遊俠（雙槍疾雷／雷霆槍王）、爆炎砲手（爆裂轟雷／炎龍重砲）、疾風光刃（雙刃武者／蒼雷劍聖）、銀翼空騎（天穹飛翼／星辰鳳凰）、銀河戰皇（超星戰皇／創世光翼皇）；大砲改名震波砲／急凍砲／滅星砲；敵方改猛獸機械系（暴走鐵犬～黑曜機龍王）。
  - [x] **漸進解鎖機制**：開局開放鐵衛機、脈衝遊俠與震波砲，其餘隨過關自動解鎖並支援零件提前解鎖；相容遷移 v1 舊存檔。
  - [x] **符號優先極簡介面**：難度改 `⭐ / ⭐⭐ / ⭐⭐⭐`（零歲數標籤）、人數改亮點 `●●○`、冷卻改卡片半透明水波進度且冷卻中隱藏題目不誤觸、主分頁精簡為 `出擊` / `強化` / `裝備` / `存檔`。
  - [x] **新增爽感機制**：實裝《貓咪》擊退（KB）拋物線彈飛與地面縮放陰影、大魔王紅圈護盾破盾 QTE、戰中降落傘「空投補給箱 3 選 1 純圖示晶片」（支援滑鼠點選或數字鍵 `1/2/3`）。

### 6. 吸收《英文單字 PK 賽》實戰規範（`AGENTS.md` ＋ `docs/skills/`）
- 檢視 `zakk0610/word-arena-tw/docs/skills` 內 5 份專案規範，去蕪存菁並針對《機甲打字大戰爭》v2 路線轉化落地：
  - **更新 `AGENTS.md`**：補齊 Rebase 後必重測、CI watch 防洗版、Subagent 模型分流（檢索／審稿用 `flash`，深層推理／視覺效能用 `inherit`）、跨更新率 `dtMs` 正規化與 Canvas 熱迴圈效能不變量、延遲計時器雙重競態防護、存檔資料清理（sanitize）與同卡零重複文案規則。
  - **新增 `docs/skills/mecha-art-audio-pipeline.md`**：沉澱 v2 2D 賽璐珞 Q 版機甲與猛獸機械去背精靈圖產線（反鋼彈原創防線、粗墨線與無損色鍵、`#FF00FF`/`#00FF00` 分流、防武器壓縮本體與接地線鎖定、單一錨點 1→5→10 級進化連續性、25% 灰階與實景檢核）以及零音檔純 Web Audio 試聽先行／Pinch 加速／TTS Ducking 規範。

---

## 2026-12-23｜v2 落地實作、回歸測試、效能不變量對齊與文案二審

- **美術與打包**：14 張精靈圖以 `src/assets/sprites/*.webp` 透過 Vite ES Module 載入（`src/engine/sprites.js`），同步支援 GitHub Pages 與 424 KB 單檔離線試玩版。
- **核心引擎與效能不變量對齊**：
  - `src/engine/battle.js` 新增 KB 血量門檻拋物線彈飛、冷卻中隱藏題目與冷卻歸零自動補題（零字首衝突）、空投補給箱與 6 種戰中晶片增益。
  - `src/engine/renderer.js` 重構為精靈圖渲染管線，疊加 5/10 級進化特效、基地升級光效、大魔王紅圈倒數護盾與空投箱；同時對齊新版 `AGENTS.md` §3，移除熱迴圈 `shadowBlur` 與逐顆粒子 `save()/restore()`。
  - `src/main.js` 戰鬥卡片區改為 DOM 快取更新＋`transform: scaleY()` 水波冷卻遮罩，避免高頻重建 `innerHTML` 與版面重排；`src/engine/storage.js` 補齊匯入數值邊界清理（sanitize）。
- **專業文本審閱二審（`professional-copy-reader`）**：
  - 修正非第 5 關大魔王喊出「龍王震波」的錯位問題（統一改為 `魔王震波！`）。
  - 修正空投冷卻晶片 `-20%` 易誤判為負面效果的問題（改為 `⏳ 冷卻↓`、`🔥 加速10秒`、`💥 大砲滿`）。
  - 清除裝備頁 `主堡` 與 `拆塔／控場` 術語，統一全站使用 `基地大砲` 與 `能量爐`；去除機甲角色與說明同卡重複字，並將匯入壞代碼的英文例外收斂為繁體中文提示。
- **驗證與回歸測試**：新增 `tests/unit/battle-v2.test.mjs` 涵蓋漸進解鎖、冷卻不出題、KB 彈飛物理、空投晶片 3 選 1，並擴充 `copy-guard.test.mjs` 封鎖舊命名；Rebase 後全套 `lint`、單元測試、雙模式打包重測通過（Commit `e6c8999`，已推送並通過 CI／GitHub Pages 部署）。

---

## 2026-12-23｜建立跨專案可攜式 `docs/skills/` 實戰規範庫

- **定位與切分原則**：將本專案驗證過的具體工程模式、演算法與數值公式沉澱為 4 份模組化規範（不重複抄寫全域通用 Skill），並附上跨專案可攜度評級與原始碼參照路徑，方便未來其他遊戲專案直接吸收：
  1. `docs/skills/README.md`：總索引、分工原則與跨專案吸收三步驟指南。
  2. `docs/skills/tw-typing-input-system.md`：41 鍵台灣大千式注音／QWERTY `KeyboardEvent.code` 免切輸入法、零字首衝突、冷卻隱題與單鍵微回饋／錯鍵追蹤。
  3. `docs/skills/tug-of-war-td-design.md`：改良版《貓咪大戰爭》橫向對推架構、同兵種 3 台上限轉全體齊射、KB 血量門檻拋物線擊退、魔王紅圈破盾 QTE 與空投 3 選 1 晶片。
  4. `docs/skills/mecha-art-audio-pipeline.md`：既有 2D 賽璐珞去背與純 Web Audio 規範，補上 Vite ES Module WebP 靜態匯入與單檔離線打包實戰要點。
  5. `docs/skills/frontend-game-perf-hygiene.md`：Canvas 2D 熱迴圈效能不變量、HUD `scaleX/scaleY` 零重排快取、UTF-8 安全存檔代碼與 `normalizeSave` 清理、自動化文案守門測試與雙模式打包。
- **連動同步**：將 `DEVLOG.md` 以 `git mv` 移至 `docs/DEVLOG.md`（根目錄僅留入口與設定檔），於 `AGENTS.md` 新增 §5 `docs/skills/` 任務路由表並同步更新 `README.md` 連結。

---

## 2026-12-23｜v2 試玩回饋、美術總監唯讀審核與 v2.1 升級藍圖（待執行）

派出唯讀「美術總監／精靈圖審查專員」Subagent（`Model: "inherit"`）逐一實看全部 14 張 WebP 精靈圖並核算畫布像素，整合試玩回饋與效能健檢，定案 **v2.1 升級清單**（供新對話直接開工）：

### 1. 語音朗讀修正（TTS）
- [ ] **注音／英文單鍵只唸單音，不多唸「字母／注音字母」**：
  - `src/data/keyboardMap.js` 為 37 顆注音單鍵建立單音節同音國字映射表（如 `ㄅ→玻`、`ㄆ→坡`、`ㄒ→希`、`ㄓ→知`…），避免 macOS/iOS/Chrome 的 `zh-TW` TTS 把原始注音符號讀成「注音字母 ㄅ」。
  - `src/engine/audio.js` 在英文模式明確挑選 `en-US` 語音物件，並針對單一英文字母避開「大寫／字母 X」唸法，只唸純粹發音；同時補齊 `navigator.audioSession.type = 'playback'`（iPadOS 靜音鍵相容）。

### 2. 戰場精靈放大、比例校正與渲染錯誤修正
- [ ] **放大畫布與精靈圖顯示尺寸（解決精緻線條在 58–62px 下糊掉）**：
  - `src/style.css`：`.canvas-wrap` 高度由 `280px` 調為 `clamp(320px, 42vh, 420px)`；裝備頁 `.hangar-sprite` 由 `68px → 92px`；戰鬥卡 `.b-card-thumb` 由 `34px → 44px`。
  - `src/engine/renderer.js`：畫布高度上限由 `340 → 440`、`drawSize` 由 `68 * s` 調升至 **`98 * s`**（一般機甲實機達 92–106px）；基地由 `126/132px` 調升至 **`176 + evo * 10` / `184px`**；`toX` 左右邊距由 `76 → 100`；`battle.js` 雷射出射高度由 `gy - 24` 上移至機甲胸口／槍口（`gy - 40`）。
  - `src/data/gameData.js` 補償橫向獸形與武器留白倍率：`enemy_runner.scale` `0.92 → 1.18`、`enemy_tank.scale` `1.28 → 1.52`、`mecha_missile.scale` `1.08 → 1.16`、`mecha_ace.scale` `1.46 → 1.32`、`enemy_boss.scale` `1.88 → 1.68`。
- [ ] **修復浮空錯位與視覺穿幫**：
  - 校正 `base_player` 屋頂大砲座標（原寫死 `(-14, -112)` 會浮空在細天線頂端），改為依 `size` 比例對齊基地機庫弧頂／觀測台並加強賽璐珞外框質感。
  - 修復 `enemy_ufo` 血條浮空約 30px 問題（血條 Y 改依 `flying` 實際 `spriteTop - 8` 計算）；接地偏移改比例 `-drawSize + drawSize * 0.06`。
  - 移除 `renderer.js` Lv.10 向量鋸齒假翅膀與頭頂黃點（避免與既有翅膀打架），改為腳下賽璐珞能量陣光環＋戰鬥卡／裝備卡 5/10 級進化外框。
  - 略微提亮第 5 關 `fortress` 地面跑道（如 `#64748b`）避免黑曜機龍王與敵方要塞在暗背景吃色。
- [ ] **Canvas 效能不變量修正（`AGENTS.md` §3）**：
  - 將 `this.resize()` 移出 `BattleRenderer.render()` 熱迴圈，改用 `ResizeObserver` / `window.resize` 快取畫布尺寸並於離場時清理監聽器。

### 3. 精靈圖精準修補與原創防線（依 `docs/skills/mecha-art-audio-pipeline.md`）
- [ ] **清理去背洋紅殘渣（§1.2）**：
  - `enemy_ufo.webp`：清除右上翼尖外側孤立紫紅碎片，並以硬邊賽璐珞綠光＋深色外框重繪尾針（清掉整圈洋紅殘影）。
  - `base_player.webp`：清理主塔左側通訊天線暗紫紅殘留，並補上清晰外輪廓線。
- [ ] **統一原創護目鏡頭盔語彙＆守住反鋼彈防線（§1.1 & §1.4）**：
  - 重繪 `mecha_ace.webp`（銀河戰皇）：移除臉罩兩條鋼彈散熱孔與雙層 V-Fin，改為原創單片星冠護目鏡頭盔，並將超大虹彩光翼保留給進階形態。
  - 微調 `mecha_saber.webp`（疾風光刃）與 `mecha_funnel.webp`（銀翼空騎）：移除額頭 V 字角，統一為與鐵衛機／脈衝遊俠／爆炎砲手一致的全覆式護目鏡（Visor）原創風格，並修正 `mecha_saber` 武器壓縮本體比例。

### 4. 操作流暢度與驗收
- [ ] **解決開局 2 卡同時冷卻的 1～2 秒無鍵空窗**：縮短鐵衛機冷卻至 `1.6s`，或全卡冷卻時於基地出題「⚡ 充能快題」保持雙手節奏不中斷。
- [ ] **純鍵盤升級能量爐**：新增 `Enter` 鍵在能量達標時直接升級能量爐，並於按鈕提示。
- [ ] **實機瀏覽器截圖 QA**：啟動本機伺服器於 headless Chrome 擷取第 1 關／第 5 關／空投 3 選 1 畫面，實測確認大小、接地線、砲台位置與血條對齊。
- [ ] **（可選 v2.2）純 Web Audio 戰鬥／大廳 BGM 試聽頁 ＋ 10 級專屬覺醒立繪**。

---

## 2026-12-23｜v2.1：純 Web Audio 動態戰鬥 BGM、Pinch 危機加速、TTS 降音與試聽室

- **零音檔 64 步動態配樂引擎（`src/engine/bgmTracks.js` ＋ `src/engine/audio.js`）**：
  - 依 `docs/skills/mecha-art-audio-pipeline.md` §2 規範，以 100% Web Audio API 實作 4 首 64 步（4 小節 16 分音符）王道機甲原創配樂，並對應全部 5 個關卡與大廳：
    - `meadow`（**綠野出擊**｜C 大調 132 BPM｜大廳與第 1 關）
    - `canyon`（**鋼鐵突擊**｜D 小調 136 BPM｜第 2、4 關）
    - `skybridge`（**疾風空戰**｜E 小調 140 BPM｜第 3 關）
    - `fortress`（**黑曜決戰**｜C 小調 130 BPM｜第 5 關）
  - **動態濾波與 Pinch 危機加速**：採用 25ms Lookahead Scheduler，戰鬥中於我方基地血量 ≤ 35%、敵方基地血量 ≤ 25% 或大魔王登場在場時自動切換 `pinch` 模式（`+7% BPM` ＋ `1.25×` 濾波亮度）；大廳整備與戰中空投 3 選 1 暫停期間自動切為 `460 Hz` 溫暖低通柔音；切分頁（`visibilitychange`）自動暫停／恢復排程。
  - **TTS 唸字音量避讓（`duckBgmForSpeech`）與 iPadOS 相容**：`sound.speak()` 唸出國字／英文單字時平滑將 BGM 降至 24% 並於朗讀結束（附安全逾時保底）平滑回復；首次點擊／按鍵觸發 `unlockAudio()`（含 `navigator.audioSession.type = 'playback'` 與靜音緩衝解鎖），兼顧 iPadOS／Safari 與 Node 無頭測試。
  - **英文 TTS 單字小寫化與單字母靜音（修正 `capital A` 問題）**：於 `keyboardMap.js` 與 `audio.js` 雙重守門——英文模式單字母題（`A–Z`）不呼叫 TTS、也不觸發 BGM 壓音；2 字元以上英文單字一律轉小寫（並將 `OK` 轉 `okay`）再送入 `SpeechSynthesisUtterance`，徹底避免系統朗讀出 `"capital A"` 或縮寫拼讀。
- **介面與存檔整合（`src/main.js`、`src/engine/storage.js`、`src/style.css`）**：
  - 頂欄與戰鬥 HUD 新增純圖示音樂開關 `🎵`（關閉態採紅色斜線視覺，戰鬥點擊後自動 `blur()` 防空白鍵誤觸），`save.settings.bgm` 支援舊存檔向後相容預設開啟與存檔代碼同步。
- **試聽先行與文案三審（`professional-copy-reader`）**：
  - 產出與引擎同源之互動 HTML 試聽室 `bgm_audition.html`，支援 4 曲即時切換、戰鬥／危機加速／大廳柔音切換與國／英 TTS 避讓測試。
  - 依唯讀審閱報告修正頂欄總靜音提示為 `全部聲音`、移除 `fortress` 標籤「決戰」重複字、將試聽室「降噪」與工程括號精簡為 `音量 24%`、`⚔️ 戰鬥`、`🔥 危機加速`、`🎧 大廳柔音`。
- **回歸測試與雙模式驗證**：新增 `tests/unit/audio-bgm.test.mjs`、擴充 `keyboard.test.mjs`（驗證英文僅唸小寫單字、跳過單字母）並將音訊模組納入 `copy-guard.test.mjs`；全套 `npm run lint`、20 項單元測試、`npm run build` 與 `npm run build:single`（451 KB 單檔離線版）全數通過。

---

## 2026-12-23｜新增「重設遊戲紀錄」按鈕與防誤觸二次確認彈窗

- **存檔層（`src/engine/storage.js`）**：新增 `resetSave()`，安全移除 `localStorage` 內 `mecha_type_wars_save_v1` 並回傳全新預設存檔（無頭 Node 測試環境同樣安全不拋錯）。
- **介面與防誤觸流程（`src/main.js`、`src/style.css`）**：
  - 於「💾 存檔」分頁獨立區塊新增「🗑️ 重設遊戲紀錄」按鈕，避免與一般出擊／強化分頁混放而誤觸。
  - 點擊後開啟遊戲內二次確認彈窗（支援點擊背景或按 `Esc` 取消），確認後重置進度、同步音效／BGM 狀態、更新匯出代碼並顯示 inline 完成提示 `✅ 已重設遊戲紀錄`。
- **文案審閱與回歸測試**：經唯讀 `professional-copy-reader` 審閱，移除偏工程用語「本機」與同螢幕重複「確定重設」，改為兒童易懂之「清除所有遊玩進度，無法復原。」與「等級、金幣、機甲與關卡都會清空，建議先複製存檔代碼備份。」；並於 `tests/unit/storage.test.mjs` 補齊 `resetSave()` 清除 `localStorage` 回歸測試。

---

## 2026-12-23｜v2.2：瑪利歐 × 洛克人 16 小節多段落 Chiptune 配樂引擎與連擊動態疊軌

- **解決 4 小節循環單調感，全面升級為 256 步（16 小節）完整曲式（`src/engine/bgmTracks.js`）**：
  - 全遊戲擴充至 **6 首 100% 獨立原創 16 小節曲目**（主歌 A → 爬升蓄力 → 雙吉他副歌 B → 高潮過門），大廳與 5 大關卡各有專屬配樂、零重複共用：
    - `lobby`（**機庫整備日**｜F 大調 124 BPM｜大廳專屬・瑪利歐俏皮切分彈跳風，大廳播放採清亮 `2800 Hz` 柔量，不再拿第 1 關悶音充當）
    - `meadow`（**綠野蒼穹出擊**｜G 大調 142 BPM｜第 1 關・洛克人英雄熱血風）
    - `canyon`（**赤岩重裝突擊**｜D 小調 138 BPM｜第 2 關・重裝疾走搖滾風）
    - `skybridge`（**雲端疾風衝刺**｜E 小調 146 BPM｜第 3 關・高空疾速衝刺風）
    - `port`（**海港雷鳴進擊**｜A 小調 140 BPM｜第 4 關專屬・切分律動突圍風）
    - `fortress`（**黑曜最終決戰**｜C 小調 148 BPM｜第 5 關・威利城張力史詩決戰風）
- **經典主機音色與空間混音引擎（`src/engine/audio.js`）**：
  - 以 `PeriodicWave` 精準合成 **12.5% / 25% / 50% 脈衝波**（重現洛克人鼻音電吉他主奏與亮琶音）及帶微暖二次諧波之 **NES 三角波貝斯**，兼顧筆電／平板揚聲器低頻清晰度。
  - 補齊單音自訂音長（Gate）、起音微滑音（Slide）、長音延遲顫音（Delayed Vibrato）、聲部濾波開合、**立體聲擺位（StereoPanner）**、**節拍同步 Ping-Pong Echo**、**DynamicsCompressor 總線壓縮**，以及多力道鼓組（Velocity Kick/Snare、Ghost Note、Open Hat、Crash 鈸與 4/8/16 小節尾 Tom 過門）。
- **打字連擊即時疊軌（`src/engine/battle.js`、`src/main.js`）**：
  - 戰鬥中 `onCorrectKeystroke` / `onWrongKeystroke` 即時同步 `sound.setBgmCombo(this.combo)`：連擊達 `5+` 自動開啟雙聲部三度和聲與 8 分琶音；連擊達 `10+`（或危機加速）開啟滿載 16 分音符立體聲亮琶音；空投暫停仍維持戰場 `460 Hz` 低通柔音與 TTS 語音 24% 避讓。
- **試聽先行與回歸測試**：
  - 先產出獨立互動試聽室 `bgm_audition_v2.html`（含原版 4 小節對照、段落跳轉、連擊疊軌與核心技法開關）並獲使用者確認後正式導入；同步擴充 `tests/unit/audio-bgm.test.mjs` 驗證 6 曲 256 步完整性、逐關獨立對映、大廳清晰／戰中暫停悶音分流與連擊分層邏輯。
