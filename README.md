# 機甲打字大戰爭（Mecha Type Wars）

專為台灣 6～12 歲孩子設計的免費網頁打字塔防遊戲，結合 **注音／英文漸進打字** 與 **原創 Q 版機甲**，內建經典模式與守城模式。

> 🎮 **經典模式（橫向對推）**：[https://zakk0610.github.io/mecha-type-wars/](https://zakk0610.github.io/mecha-type-wars/)  
> 🛡️ **守城模式（多路陣地守城）**：[https://zakk0610.github.io/mecha-type-wars/pvz.html](https://zakk0610.github.io/mecha-type-wars/pvz.html)

## 核心特色
- **免切換系統輸入法**：直接讀取實體鍵碼（`KeyboardEvent.code`），對應台灣標準大千式注音（41 鍵）與 QWERTY 英文鍵盤；經典模式附指法分色鍵盤，守城模式預設隱藏鍵盤放大戰場，需要時點 `⌨️` 就能叫出觸控鍵盤，電腦和 iPad 都能直接玩。
- **雙模式玩法**：
  - **經典模式（`index.html`）**：單一打字焦點「打字爆怪 × 機甲推塔」、打字反應爐防掛機與 3 連擊基地大砲。
  - **守城模式（`pvz.html`）**：漸進開路（`3×8` → `4×8` → `5×8`）、排陣守城搭配中央固定大字提詞與智慧瞄準，以及每路底線「軌道清道輪」，採獨立存檔不互相覆蓋。
- **機師 RPG 成長與 6 台機甲進化**：打字就能賺經驗（輸了也 100% 保留），6 台 Q 版機甲可於 1／5／10 級外觀進化，4 大能力與 3 條天賦路線都能隨時重新分配，並內建自動儲存與跨裝置存檔代碼。

## 本機開發與驗證
```bash
npm install
npm run hooks:install   # 啟用本機 .githooks/pre-push 防呆
npm run dev             # 啟動本機開發伺服器
npm run lint            # ESLint 靜態檢查
npm run test:unit       # 零依賴單元測試
npm run build           # 建置 GitHub Pages 靜態檔案（dist/）
npm run build:single    # 建置單檔離線試玩版（dist-single/index.html）
```

## 開發紀錄與可攜式 Skill 庫
- 開發紀錄與演進：詳見 [docs/DEVLOG.md](./docs/DEVLOG.md)。
- 專案 Skill 庫（供本專案防呆，也方便跨專案直接重用）：詳見 [docs/skills/README.md](./docs/skills/README.md)。

## 授權條款
本專案採用 [MIT License](./LICENSE) 授權。
