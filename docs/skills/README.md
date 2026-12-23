# Mecha Type Wars — 專案實戰 Skill 庫（`docs/skills/`）

本目錄收錄《機甲打字大戰爭（Mecha Type Wars）》在架構辯論、兒童打字輸入、2D 美術與音訊產線、Canvas 效能與自動化守門等環節的實戰規範。

設計目標有兩個：
1. **本專案施工防呆**：改動對應模組前先讀對應文件，避免效能回歸、打字衝突或畫風飄移。
2. **跨專案可攜式學習**：供未來其他兒童網頁遊戲、打字學習遊戲、橫向對推塔防或純前端 Canvas 專案直接參考與吸收。

---

## Skill 目錄與適用情境

| Skill 文件 | 核心主題 | 跨專案可搬移度 | 何時必讀 |
| :--- | :--- | :---: | :--- |
| [`tw-typing-input-system.md`](./tw-typing-input-system.md) | 台灣大千式注音／QWERTY 實體鍵碼映射、零字首衝突出題、手指分色虛擬鍵盤、單鍵微回饋與錯鍵追蹤 | ★★★★★（高度通用） | 開發任何注音／英文打字遊戲、兒童鍵盤教學工具、多卡片同時出題互動 |
| [`tug-of-war-td-design.md`](./tug-of-war-td-design.md) | 橫向對推塔防（改良版《貓咪大戰爭》）核心循環、防雙重滾雪球公式、KB 擊退物理、魔王破盾 QTE、空投晶片與漸進解鎖進化 | ★★★★☆（策略／打字動作通用） | 設計橫向對推塔防、打字結合動作戰鬥、6～12 歲跨齡節奏平衡 |
| [`mecha-art-audio-pipeline.md`](./mecha-art-audio-pipeline.md) | 2D 賽璐珞去背精靈圖產線（反侵權、色鍵分流、接地鎖定、單一錨點進化）、Vite WebP 單檔打包與純 Web Audio／TTS 降噪 | ★★★★★（高度通用） | 生成 2D 遊戲精靈圖、規劃 1/5/10 級進化美術、打造零音檔 Web Audio 音效／配樂 |
| [`frontend-game-perf-hygiene.md`](./frontend-game-perf-hygiene.md) | Canvas 2D 熱迴圈效能不變量、HUD 零重排 DOM 快取、存檔與代碼清理（sanitize）、自動化文案守門測試、雙模式打包 | ★★★★★（高度通用） | 建置任何純前端 Vite + Canvas 2D 網頁遊戲、離線單檔試玩版或 CI 品質閘門 |

---

## 與全域 Skill 的分工原則（避免重複維護）

- **跨專案共通的通用規範**（例如兒童 UX 文案紅線、唯讀文案審閱編輯、Playwright 實機效能實測、獨立遊戲工作室 8 專家 Subagent、Solo Dev GitHub Pages 工作流）保留在全域 Skill，不在本目錄重複抄寫。
- **本目錄僅沉澱《機甲打字大戰爭》驗證過的具體工程模式、演算法與數值公式**，並附原始碼參照路徑，讓未來專案能直接對照實作。

---

## 給未來新專案（或 AI Agent）的吸收指南

在新專案借鏡本目錄時，請遵循「去蕪存菁」三步驟：
1. **只挑對應模組**：例如非打字遊戲就只吸取 `mecha-art-audio-pipeline.md` 與 `frontend-game-perf-hygiene.md`。
2. **剝離本專案專屬常數**：保留不變量與架構公式（如 `KeyboardEvent.code` 免切輸入法、零字首衝突、3 單位上限轉齊射、Canvas 熱迴圈禁 `shadowBlur`），依新專案題材替換數值、命名與美術色盤。
3. **連同自動化回歸測試一起搬**：例如 `tests/unit/copy-guard.test.mjs` 的正則封鎖清單與 `storage.js` 的 `normalizeSave` 清理測試，在新專案 Day 1 就建立起來最省事。
