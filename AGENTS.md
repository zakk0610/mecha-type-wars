# AGENTS.md — Mecha Type Wars 開發與品質規範

本專案遵循單人開發（Solo Dev）高紀律工作流與台灣 6–12 歲兒童 UX 規範：

## 1. Git 工作流與推送門檻
- **直接開發於 `main`**，不開 PR、不留未清理的臨時分支。
- **開工前先同步規範**：開始寫程式或生圖前，先執行 `git pull --rebase`，確認最新版 `AGENTS.md`、`docs/DEVLOG.md` 與 `docs/skills/`。
- **推上前必先取得使用者明確同意**：先在本機完成 commit 與全部驗證，列出摘要與測試結果後再推送。
- **Rebase 後必重測與語意核對**：取得同意後，若 `git rebase origin/main` 拉入遠端新 commit（特別是新增關卡、調整解鎖門檻或模式結構），除解文字衝突外，須主動核對未衝突但可能語意偏移的項目（如成就說明裡的關卡總數、測試模擬的解鎖星數、`DEVLOG.md` 數字），再重跑完整驗證並 push。
- **推上後確認 CI 綠燈**：使用 `gh run list --limit 3` 並將 `gh run watch <run-id> --exit-status` 導向暫存檔（失敗時再印尾段），確認 `CI` 與 `Deploy to GitHub Pages` 皆通過才回報結案。
- **連動文件主動同步（`docs/DEVLOG.md` 只增不刪、白話紀錄）**：為保留完整歷程供日後審視，每次企劃更改、玩法／數值／美術方向調整、架構決策、審閱結論或版本演進，皆於同一波改動主動**追加**記錄至 `docs/DEVLOG.md`（嚴禁覆寫或刪除歷史段落），並同步相關 `README.md`、`AGENTS.md`、`docs/skills/`，不反問使用者。寫 `docs/DEVLOG.md` 一律遵循全域 Skill `devlog-writer`：只寫白話的原因、玩家有感的改動與取捨，每版控制在 5～10 行；不列檔名、函式名、變數名或 lint/test 通過流水帳（細節看 Git diff），並避開 AI 腔。對話收尾若有新雷點或可重用流程，主動摘要提醒可輸入 `/learn` 持久化。
- **禁止提交垃圾檔**：絕不提交 `node_modules/`、`dist/`、`dist-single/`。

## 2. 提交與推送前必跑驗證（零例外）
任何對 `index.html`、`src/`、`tests/` 的修改（含單行數值或文案微調），必跑：
```bash
npm run lint && npm run test:unit:dot && npm run build && npm run build:single
```
- **Worktree 缺 `node_modules` 時**：勿安裝或提交至主 repo；可暫時建立 symlink 指向同 repo 鄰近已安裝的 worktree（例：`ln -s <sibling>/node_modules node_modules`），於同一指令結束後立即 `rm -f node_modules`，再確認 `git status` 無殘留。
- 修復 Bug 或新增執行期規則時，須於同 commit 補齊 `tests/unit/*.test.mjs` 回歸測試。
- **Subagent 模型分流**：規則核對／檢索型（`professional-copy-reader`、`research`）優先用 `Model: "flash"`；深層架構推理、視覺或實機效能診斷（`web-perf-expert`、`game-studio-subagents`）維持 `Model: "inherit"`。

## 3. 核心效能與執行期不變量（避免回歸）
- **跨更新率 Canvas / VFX**：動畫與粒子迴圈必須以 `dtMs` 正規化（確保 60Hz / 120Hz 一致）；熱迴圈禁止使用 Canvas `shadowBlur`、逐顆粒子呼叫 `ctx.save()/restore()`，或於 `render()` 每幀呼叫 `resize()`／`getBoundingClientRect()`（畫布尺寸須改以 `ResizeObserver` / `window.resize` 快取）。
- **HUD 零待機重排（Reflow）**：血條、能量爐、冷卻遮罩優先使用 `transform: scaleX()` / `scaleY()` 與 DOM 快取，禁止於每幀重建 `innerHTML`。
- **延遲計時器雙重防護**：凡排程延遲命中、震波、魔王進場或波次計時器，須於換關／暫停／結束時主動取消，且回呼內再次檢查戰鬥是否結束與目標是否存活。
- **存檔與輸入衛生**：`localStorage` 僅存精簡玩家進度（不重複寫入靜態題庫／圖鑑），任何自 `localStorage` 或存檔代碼匯入的資料皆須經過清理驗證（sanitize）；引擎層（`src/engine/*`）存取 `window` / `document` 前須檢查 `typeof window !== 'undefined'`，確保 Node 單元測試無頭可測。

## 4. 兒童 UX、文案與 v2 美術／音效紅線（詳見全域 Skill `tw-kids-game-ux-guardrails`）
- **符號／圖形優先**：難度用 `⭐ / ⭐⭐ / ⭐⭐⭐`（不標歲數）、狀態改圖示／圓點／水波遮罩、主分頁極簡 2 字（`出擊`、`強化`、`整備`、`存檔`）、卡片詳細說明改採「？」按需彈窗（主卡維持大字精簡）、戰鬥浮字 ≤ 6–8 字、同卡標題與說明及同螢幕皆零重複。
- **禁用術語**：介面禁用 `Lv.`、`EXP`、`HP`、`BOSS`、`OVERDRIVE`、`ATK/DEF`、`T1/T2`、`引繼碼`、`洗點`，並避免大陸用語（如「同屏」改「同螢幕」）。
- **白話效果優先（不揭露內部公式）**：技能、機甲進化、形態被動、天賦樹與系統「？」彈窗只講「做什麼、變強什麼」的直覺效果，不寫內部折減／漲價公式（如格擋失敗打四折、每多買 1 台 +40%、倍率算式）、負面懲罰係數（如 `經驗 ×0.5`）、三段斜線百分比（如 `25%/45%/65%`）或細碎小數秒數。
- **遊戲感口語與克制說明（禁 Q&A 腔與過度註解）**：說明視窗一律採簡短名詞式遊戲標題（如 `星級說明`），**嚴禁把開發討論的問題直接寫進遊戲文案**（如 `兩種星星有什麼不同？`、`不影響關卡星數`、`出戰前可免費切換`）；保留玩家自行探索與切換比較的空間（卡片不硬貼定位詞、彈窗不塞「另一形態」對照與重複的 1 級進化列），並避開 AI 攻略腔（「扛線最穩」）、文言軍武詞（「形態被動・戰術掩護」）與突兀詞（「挨打沒擋住」「反彈震波」），文字須忠實對應實機戰鬥效果。
- **漸進解鎖與王道命名**：開局僅給 2 台基礎機甲、**預設不帶任何基地大砲**（非初始機甲與全部 4 座基地大砲皆以金幣購買與升級，不過關免費送；無大砲時隱藏戰鬥大砲鈕與屋頂砲塔並過濾空投大砲晶片）；機甲、招式與敵方命名採 4–7 字純中文、帥氣響亮、避免跨單位撞詞，且規劃 1/5/10 級視覺進化。
- **繁體小字清晰度紅線**：繁體中文標籤／說明字級不低於 `12px`（建議 `12.5–13px`），若放在會隨容器等比縮小的 SVG `viewBox` 內（如地圖標籤），須以**縮放後實看字級**達 `≥ 12px` 反推 `font-size`（並補單元測試鎖定下限）；`font-weight` 僅使用實際載入字重（小字限 `500 / 700`，禁用未載入的 `800` 或在小字套用 `900`）；`body` 須含 `"PingFang TC", "Microsoft JhengHei"` 離線回退並讓表單控制項繼承字型；鎖定或置灰狀態的 `filter: saturate(...)` 僅可套在圖框／圖片上，禁止掛在包含文字的卡片容器。
- **雙軌文案閘門**：完成新介面後，先以 `professional-copy-reader` 減法審閱清乾淨贅字；大改版或大幅更新 `README.md`／說明文案後，加跑 `speak-human-tw`（先列清單確認再套用）清除中國用語、簡轉繁殘留與生硬書面腔，並將常犯字詞加入 `tests/unit/copy-guard.test.mjs` 防回歸。

## 5. 專案 Skill 路由表（`docs/skills/`，同步供其他專案學習複用）
動工前依領域必讀對應文件（總索引見 [docs/skills/README.md](docs/skills/README.md)）：
- **大千式注音／英文鍵碼與出題衝突**：[docs/skills/tw-typing-input-system.md](docs/skills/tw-typing-input-system.md)
- **橫向對推戰鬥機制、KB 擊退、防滾雪球與進化數值**：[docs/skills/tug-of-war-td-design.md](docs/skills/tug-of-war-td-design.md)
- **2D 賽璐珞去背精靈圖、WebP 單檔打包與純 Web Audio／TTS**：[docs/skills/mecha-art-audio-pipeline.md](docs/skills/mecha-art-audio-pipeline.md)
- **機甲造型配色定案與研發歷程（生圖／改色前必讀並追加紀錄）**：[docs/MECHA_DESIGN_LOG.md](docs/MECHA_DESIGN_LOG.md)
- **跨作品機甲與猛獸配色研究報告與 6 關 QA 清單**：[docs/MECHA_COLOR_RESEARCH.md](docs/MECHA_COLOR_RESEARCH.md)
- **Canvas 2D 效能、HUD 零重排、存檔清理與文案自動化守門**：[docs/skills/frontend-game-perf-hygiene.md](docs/skills/frontend-game-perf-hygiene.md)
