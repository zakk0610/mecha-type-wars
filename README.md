# 機甲打字大戰爭（Mecha Type Wars）

面向台灣 6～12 歲兒童的 **注音／英文漸進打字 × 原創 Q 版機甲橫向對推塔防** 免費網頁遊戲。

> 🎮 **線上試玩**：[https://zakk0610.github.io/mecha-type-wars/](https://zakk0610.github.io/mecha-type-wars/)

## 核心特色
- **免切換系統輸入法**：直接讀取實體鍵碼（`KeyboardEvent.code`）對應台灣標準大千式注音（41 鍵）與 QWERTY 英文鍵盤，附手指分色與高亮提示。
- **改良版《貓咪大戰爭》橫向對推**：雙手全程放鍵盤即可派兵、發射主堡大砲；同兵種場上硬上限 3 台，滿員再打字觸發全體齊射；每打對 1 鍵 0.1 秒射出充能雷射與 `+1 經驗`，長字進度永不超時歸零。
- **機師 RPG 成長系統**：打字即賺經驗（輸了也 100% 保留），支援自由分配 4 大能力與 3 大路線特殊技能（免費重新分配），附本機自動存檔與跨電腦存檔代碼。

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
