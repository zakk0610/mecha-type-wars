# 機甲打字大戰爭（Mecha Type Wars）

面向台灣 6～12 歲兒童的 **注音／英文漸進打字 × 原創 Q 版機甲塔防** 免費網頁遊戲（同時提供經典橫向對推與多線 PvZ 試玩雙模式）。

> 🎮 **經典模式（v3.0.1 橫向對推）**：[https://zakk0610.github.io/mecha-type-wars/](https://zakk0610.github.io/mecha-type-wars/)  
> 🧪 **多線試玩（v4.0 PvZ 多線塔防）**：[https://zakk0610.github.io/mecha-type-wars/pvz.html](https://zakk0610.github.io/mecha-type-wars/pvz.html)

## 核心特色
- **免切換系統輸入法**：直接讀取實體鍵碼（`KeyboardEvent.code`）對應台灣標準大千式注音（41 鍵）與 QWERTY 英文鍵盤；經典模式提供指法分色鍵盤，多線試玩預設隱藏鍵盤放大戰場並附 `⌨️` 觸控鍵盤開關，電腦與 iPad 皆流暢遊玩。
- **雙玩法並行試玩**：
  - **經典模式（`index.html`）**：單一打字焦點「打字爆怪 × 機甲推塔」、打字反應爐防掛機與 3 連擊基地大砲。
  - **多線試玩（`pvz.html`）**：漸進開路（`3×8` → `4×8` → `5×8`）、「8 秒整備排陣 × 純打字引爆全路共鳴」雙拍節奏與每路底線「軌道清道輪」，採獨立存檔不互相覆蓋。
- **機師 RPG 成長與 6 機甲進化**：打字即賺經驗（輸了也 100% 保留），6 台 Q 版機甲支援 1／5／10 級進化、4 大能力與 3 大路線特殊技能自由重新分配，附自動儲存與跨裝置存檔代碼。

## 本地開發與驗證
```bash
npm install
npm run hooks:install   # 啟用本地 .githooks/pre-push 防呆
npm run dev             # 啟動本地開發伺服器
npm run lint            # ESLint 靜態檢查
npm run test:unit       # 零依賴單元測試
npm run build           # 建置 GitHub Pages 靜態檔案（dist/）
npm run build:single    # 建置單檔離線試玩版（dist-single/index.html）
```

## 開發紀錄與可攜式 Skill 庫
- 開發紀錄與演進：詳見 [docs/DEVLOG.md](./docs/DEVLOG.md)。
- 專案實戰 Skill 庫（供本專案防呆與跨專案學習複用）：詳見 [docs/skills/README.md](./docs/skills/README.md)。
