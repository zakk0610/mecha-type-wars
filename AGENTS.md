# AGENTS.md — Mecha Type Wars 開發與品質規範

本專案遵循單人開發（Solo Dev）高紀律工作流與台灣 6–12 歲兒童 UX 規範：

## 1. Git 工作流與推送門檻
- **直接開發於 `main`**，不開 PR、不留未清理的臨時分支。
- **推上前必先取得使用者明確同意**：先在本機完成 commit 與全部驗證，列出摘要與測試結果後再推送。
- **推上後確認 CI 綠燈**：使用 `gh run list --limit 3` 確認 `CI` 與 `Deploy to GitHub Pages` 皆通過才回報結案。
- **同步維護 `DEVLOG.md`**：每次重要功能、架構決策、審閱結論或版本演進，皆於同一波改動主動更新 `DEVLOG.md`。
- **禁止提交垃圾檔**：絕不提交 `node_modules/`、`dist/`、`dist-single/`。

## 2. 提交與推送前必跑驗證（零例外）
任何對 `index.html`、`src/`、`tests/` 的修改，必跑：
```bash
npm run lint && npm run test:unit:dot && npm run build && npm run build:single
```
修復 Bug 或新增執行期規則時，須於同 commit 補齊 `tests/unit/*.test.mjs` 回歸測試。

## 3. 兒童 UX 與文案紅線（詳見全域 Skill `tw-kids-game-ux-guardrails`）
- **符號／圖形優先**：難度用 `⭐ / ⭐⭐ / ⭐⭐⭐`（不標歲數）、狀態改圖示／圓點／水波遮罩、主分頁極簡 2 字（`出擊`、`強化`、`裝備`、`存檔`）、戰鬥浮字 ≤ 6–8 字、同螢幕零重複。
- **禁用術語**：介面禁用 `Lv.`、`EXP`、`HP`、`BOSS`、`OVERDRIVE`、`ATK/DEF`、`T1/T2`、`引繼碼`、`洗點`。
- **漸進解鎖與王道命名**：開局不一次開放所有機甲／大砲；機甲與敵方命名須帥氣響亮且有 1/5/10 級視覺進化。
- **文案減法閘門**：完成新介面後，主動召喚 `professional-copy-reader` 審閱並清乾淨贅字。
