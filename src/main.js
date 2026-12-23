import './style.css';
import { MECHA_UNITS, BASE_TURRETS, STAGES, PILOT_STATS, TALENT_TREES } from './data/gameData.js';
import { CODE_TO_KEY } from './data/keyboardMap.js';
import {
  loadSave,
  persistSave,
  exportSaveCode,
  importSaveCode,
  expForNextLevel,
  addPilotExp,
  getAvailableStatPoints,
  getAvailableTalentPoints,
  getTotalStars,
  getUnitUpgradeCost,
  getEvolutionStage,
} from './engine/storage.js';
import { sound } from './engine/audio.js';
import { BattleRenderer } from './engine/renderer.js';
import { BattleEngine } from './engine/battle.js';
import { VirtualKeyboardUI } from './ui/keyboard.js';

const appEl = document.getElementById('app');

let save = loadSave();
sound.muted = save.settings.muted;
sound.ttsEnabled = save.settings.tts;

let activeTab = 'stages'; // 'stages' | 'pilot' | 'hangar' | 'save'
let activeBattle = null;
let virtualKb = null;
let battleKeyListener = null;

function saveAndRender() {
  persistSave(save);
  if (!activeBattle) renderHome();
}

// ============================================================
// HOME / LOBBY SCREENS (Stages, Pilot RPG, Mecha Hangar, Save)
// ============================================================
function renderHome() {
  const availStat = getAvailableStatPoints(save);
  const availTalent = getAvailableTalentPoints(save);
  const totalStars = getTotalStars(save);

  appEl.innerHTML = `
    <header class="topbar">
      <div class="brand">
        <span class="brand-logo">🤖</span>
        <div>
          <h1>機甲打字大戰爭</h1>
        </div>
      </div>
      <div class="pilot-pill-row">
        <span class="pill pill-lv">🧑‍🚀 ${save.level} 級</span>
        <span class="pill pill-gold">💰 ${save.gold} 零件</span>
        <span class="pill pill-star">⭐ ${totalStars} / ${STAGES.length * 3}</span>
        <button class="icon-btn" id="btn-mute">${save.settings.muted ? '🔇 靜音' : '🔊 音效'}</button>
        <button class="icon-btn" id="btn-tts">${save.settings.tts ? '🗣️ 唸字開' : '🗣️ 唸字關'}</button>
      </div>
    </header>

    <nav class="tabs">
      <button class="tab-btn ${activeTab === 'stages' ? 'active' : ''}" data-tab="stages">🗺️ 出擊關卡</button>
      <button class="tab-btn ${activeTab === 'pilot' ? 'active' : ''}" data-tab="pilot">
        🧑‍🚀 機師強化
        ${availStat + availTalent > 0 ? `<span class="badge-dot">+${availStat + availTalent}</span>` : ''}
      </button>
      <button class="tab-btn ${activeTab === 'hangar' ? 'active' : ''}" data-tab="hangar">🔧 我的機甲</button>
      <button class="tab-btn ${activeTab === 'save' ? 'active' : ''}" data-tab="save">💾 存檔</button>
    </nav>

    <main id="tab-content"></main>
  `;

  document.getElementById('btn-mute').onclick = () => {
    save.settings.muted = !save.settings.muted;
    sound.muted = save.settings.muted;
    saveAndRender();
  };
  document.getElementById('btn-tts').onclick = () => {
    save.settings.tts = !save.settings.tts;
    sound.ttsEnabled = save.settings.tts;
    saveAndRender();
  };

  appEl.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.onclick = () => {
      activeTab = btn.dataset.tab;
      renderHome();
    };
  });

  const content = document.getElementById('tab-content');
  if (activeTab === 'stages') renderStagesTab(content);
  else if (activeTab === 'pilot') renderPilotTab(content);
  else if (activeTab === 'hangar') renderHangarTab(content);
  else renderSaveTab(content);
}

function renderStagesTab(container) {
  const { lang, difficulty } = save.settings;
  container.innerHTML = `
    <div class="typing-bar">
      <div class="seg-group">
        <span class="seg-label">⌨️ 語言：</span>
        <button class="seg-btn ${lang === 'zh' ? 'active' : ''}" data-lang="zh">ㄅㄆㄇ 注音</button>
        <button class="seg-btn ${lang === 'en' ? 'active' : ''}" data-lang="en">ABC 英文</button>
      </div>
      <div class="seg-group">
        <span class="seg-label">🎯 難度：</span>
        <button class="seg-btn ${difficulty === 'starter' ? 'active' : ''}" data-diff="starter">單鍵入門</button>
        <button class="seg-btn ${difficulty === 'combo' ? 'active' : ''}" data-diff="combo">短詞練習</button>
        <button class="seg-btn ${difficulty === 'word' ? 'active' : ''}" data-diff="word">詞彙挑戰</button>
      </div>
    </div>

    <div class="stage-grid">
      ${STAGES.map((st) => {
        const stars = save.stageStars[st.id] || 0;
        const starStr = '⭐'.repeat(stars) + '☆'.repeat(3 - stars);
        return `
          <div class="stage-card">
            <div>
              <div class="stage-head">
                <span class="stage-title">${st.name}</span>
                <span class="stage-stars">${starStr}</span>
              </div>
              <p class="stage-sub">${st.subtitle}</p>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span style="font-size:12px;font-weight:800;color:#b45309;">獎勵 💰 ${st.rewardGold}</span>
              <button class="btn-primary" data-start-stage="${st.id}">🚀 出擊！</button>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;

  container.querySelectorAll('[data-lang]').forEach((b) => {
    b.onclick = () => {
      save.settings.lang = b.dataset.lang;
      saveAndRender();
    };
  });
  container.querySelectorAll('[data-diff]').forEach((b) => {
    b.onclick = () => {
      save.settings.difficulty = b.dataset.diff;
      saveAndRender();
    };
  });
  container.querySelectorAll('[data-start-stage]').forEach((b) => {
    b.onclick = () => {
      const stageId = Number(b.dataset.startStage);
      const st = STAGES.find((s) => s.id === stageId);
      if (st) startBattle(st);
    };
  });
}

function renderPilotTab(container) {
  const nextExp = expForNextLevel(save.level);
  const pct = Math.min(100, Math.round((save.exp / nextExp) * 100));
  const availStat = getAvailableStatPoints(save);
  const availTalent = getAvailableTalentPoints(save);

  // Weak keys summary (top 5 most missed keys)
  const weakKeys = Object.entries(save.keyStats)
    .filter(([, v]) => v.misses > 0)
    .sort((a, b) => b[1].misses - a[1].misses)
    .slice(0, 6);

  container.innerHTML = `
    <div class="panel">
      <div class="panel-header">
        <h3 class="panel-title">🧑‍🚀 機師經驗</h3>
        <span style="font-size:13px;color:#bae6fd;font-weight:700;">打對就加經驗，輸了也不會扣！</span>
      </div>
      <div class="exp-bar-wrap"><div class="exp-bar-fill" style="width:${pct}%"></div></div>
      <div style="font-size:12px;color:#94a3b8;text-align:right;">經驗 ${save.exp} / ${nextExp}</div>
    </div>

    <div class="panel">
      <div class="panel-header">
        <h3 class="panel-title">📊 機師能力 ・ 剩餘 <span style="color:#4ade80">${availStat}</span> 點</h3>
        <button class="btn-ghost" id="btn-reset-stats">🔄 重新分配</button>
      </div>
      <div class="stat-grid">
        ${PILOT_STATS.map((st) => {
          const val = save.statPointsSpent[st.id] || 0;
          return `
            <div class="stat-card">
              <div>
                <div class="stat-top">
                  <span>${st.icon} ${st.name}</span>
                  <span class="stat-val">+${val}</span>
                </div>
                <div class="stat-desc">${st.desc}</div>
              </div>
              <button class="btn-gold" data-add-stat="${st.id}" ${availStat <= 0 ? 'disabled style="opacity:0.45;cursor:not-allowed"' : ''}>
                ＋ 加 1 點
              </button>
            </div>
          `;
        }).join('')}
      </div>
    </div>

    <div class="panel">
      <div class="panel-header">
        <h3 class="panel-title">🌟 特殊技能 ・ 剩餘 <span style="color:#facc15">${availTalent}</span> 點</h3>
        <button class="btn-ghost" id="btn-reset-talents">🔄 重新分配</button>
      </div>
      <div class="talent-grid">
        ${TALENT_TREES.map((tree) => `
          <div class="talent-branch">
            <h4 style="color:${tree.color}">${tree.name}</h4>
            ${tree.nodes.map((node, idx) => {
              const unlocked = save.talents.includes(node.id);
              const prevUnlocked = idx === 0 || save.talents.includes(tree.nodes[idx - 1].id);
              const canUnlock = !unlocked && prevUnlocked && availTalent > 0;
              return `
                <div class="talent-node ${unlocked ? 'unlocked' : canUnlock ? '' : 'locked'}" data-talent="${node.id}">
                  <div class="talent-node-title">
                    <span>${node.name}</span>
                    <span>${unlocked ? '✅ 已學會' : canUnlock ? '✨ 學習' : '🔒 鎖定'}</span>
                  </div>
                  <div class="talent-node-desc">${node.desc}</div>
                </div>
              `;
            }).join('')}
          </div>
        `).join('')}
      </div>
    </div>

    ${weakKeys.length > 0 ? `
      <div class="panel">
        <h3 class="panel-title" style="margin-bottom:8px;">🎯 常按錯的按鍵</h3>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${weakKeys.map(([code, st]) => {
            const k = CODE_TO_KEY[code];
            const label = k ? `${k.zh} / ${k.en}` : code;
            return `<span class="pill" style="border-color:#f87171;">${label} 錯 ${st.misses}・對 ${st.hits}</span>`;
          }).join('')}
        </div>
      </div>
    ` : ''}
  `;

  container.querySelectorAll('[data-add-stat]').forEach((b) => {
    b.onclick = () => {
      if (getAvailableStatPoints(save) <= 0) return;
      save.statPointsSpent[b.dataset.addStat] = (save.statPointsSpent[b.dataset.addStat] || 0) + 1;
      sound.keyHit(5);
      saveAndRender();
    };
  });

  document.getElementById('btn-reset-stats').onclick = () => {
    save.statPointsSpent = { atk: 0, def: 0, spd: 0, eco: 0 };
    saveAndRender();
  };

  container.querySelectorAll('[data-talent]').forEach((el) => {
    el.onclick = () => {
      const id = el.dataset.talent;
      if (save.talents.includes(id) || getAvailableTalentPoints(save) <= 0) return;
      const branch = TALENT_TREES.find((t) => t.nodes.some((n) => n.id === id));
      const idx = branch.nodes.findIndex((n) => n.id === id);
      if (idx > 0 && !save.talents.includes(branch.nodes[idx - 1].id)) return;
      save.talents.push(id);
      sound.summon(true);
      saveAndRender();
    };
  });

  document.getElementById('btn-reset-talents').onclick = () => {
    save.talents = [];
    saveAndRender();
  };
}

function renderHangarTab(container) {
  container.innerHTML = `
    <div class="panel">
      <div class="panel-header">
        <h3 class="panel-title">🏰 選擇主堡大砲</h3>
      </div>
      <div class="turret-grid">
        ${BASE_TURRETS.map((t) => `
          <div class="turret-card ${save.selectedTurret === t.id ? 'selected' : ''}" data-turret="${t.id}">
            <div style="font-size:16px;font-weight:900;color:${t.color};">${t.icon} ${t.name} ${save.selectedTurret === t.id ? '✅ 裝備中' : ''}</div>
            <div style="font-size:12px;color:#cbd5e1;margin-top:5px;">${t.desc}</div>
          </div>
        `).join('')}
      </div>
    </div>

    <div class="panel">
      <div class="panel-header">
        <h3 class="panel-title">🤖 我的機甲（5 級、10 級外型進化！）</h3>
        <span style="font-size:13px;color:#bae6fd;font-weight:700;">出戰中：${save.deck.length} / 5</span>
      </div>
      <div class="hangar-grid">
        ${MECHA_UNITS.map((u) => {
          const lv = save.unitLevels[u.id] || 1;
          const evo = getEvolutionStage(lv);
          const evoTitle = u.evolutions[evo].title;
          const upCost = getUnitUpgradeCost(lv);
          const inDeck = save.deck.includes(u.id);
          return `
            <div class="unit-card-hangar ${inDeck ? 'in-deck' : ''}">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <span style="font-weight:900;font-size:16px;">${u.name}</span>
                <span style="background:${u.color};color:#fff;padding:2px 8px;border-radius:999px;font-size:12px;font-weight:900;">${lv} 級</span>
              </div>
              <div style="font-size:12px;font-weight:800;color:#2563eb;">${evoTitle}・${u.role}</div>
              <div style="font-size:12px;color:#475569;">${u.desc}</div>
              <div style="font-size:12px;font-weight:700;color:#0f172a;">
                ⚡ ${u.cost} ｜ ❤️ ${Math.round(u.baseHp * (1 + (lv - 1) * 0.14))} ｜ ⚔️ ${Math.round(u.baseAtk * (1 + (lv - 1) * 0.14))}
              </div>
              <div style="display:flex;gap:8px;margin-top:4px;">
                <button class="btn-gold" style="flex:1;" data-upgrade="${u.id}" ${save.gold < upCost ? 'disabled style="opacity:0.45;cursor:not-allowed"' : ''}>
                  ⬆️ 升級 💰${upCost}
                </button>
                <button class="btn-ghost" data-toggle-deck="${u.id}" style="background:${inDeck ? '#2563eb' : '#475569'};color:#fff;">
                  ${inDeck ? '✅ 出戰中' : '派它出戰'}
                </button>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;

  container.querySelectorAll('[data-turret]').forEach((el) => {
    el.onclick = () => {
      save.selectedTurret = el.dataset.turret;
      sound.keyHit(4);
      saveAndRender();
    };
  });

  container.querySelectorAll('[data-upgrade]').forEach((b) => {
    b.onclick = () => {
      const id = b.dataset.upgrade;
      const lv = save.unitLevels[id] || 1;
      const cost = getUnitUpgradeCost(lv);
      if (save.gold < cost) return;
      save.gold -= cost;
      save.unitLevels[id] = lv + 1;
      sound.summon(lv + 1 === 5 || lv + 1 === 10);
      saveAndRender();
    };
  });

  container.querySelectorAll('[data-toggle-deck]').forEach((b) => {
    b.onclick = () => {
      const id = b.dataset.toggleDeck;
      if (save.deck.includes(id)) {
        if (save.deck.length <= 5) {
          alert('一次要派 5 台機甲喔！想更換請直接按其他機甲的「派它出戰」。');
          return;
        }
      } else {
        save.deck = [...save.deck.slice(0, 4), id];
        sound.keyHit(3);
        saveAndRender();
      }
    };
  });
}

function renderSaveTab(container) {
  const code = exportSaveCode(save);
  container.innerHTML = `
    <div class="panel">
      <h3 class="panel-title">💾 備份與轉移存檔</h3>
      <p style="font-size:13px;color:#cbd5e1;line-height:1.6;">
        進度會自動存在這台電腦。想換電腦玩，複製下方存檔代碼貼過去即可！
      </p>
      <div style="margin-bottom:10px;">
        <div style="font-size:13px;font-weight:800;margin-bottom:4px;">📤 我的存檔代碼：</div>
        <textarea class="save-box" id="export-box" readonly>${code}</textarea>
        <button class="btn-primary" id="btn-copy-save" style="margin-top:6px;">📋 複製代碼</button>
      </div>
      <hr style="border-color:#334155;margin:14px 0;" />
      <div>
        <div style="font-size:13px;font-weight:800;margin-bottom:4px;">📥 匯入存檔代碼：</div>
        <textarea class="save-box" id="import-box" placeholder="貼上 MTW1-... 開頭的存檔代碼"></textarea>
        <button class="btn-gold" id="btn-import-save" style="margin-top:6px;">✅ 匯入存檔</button>
      </div>
    </div>
  `;

  document.getElementById('btn-copy-save').onclick = () => {
    const box = document.getElementById('export-box');
    box.select();
    navigator.clipboard?.writeText(box.value).catch(() => {});
    alert('已複製存檔代碼！');
  };

  document.getElementById('btn-import-save').onclick = () => {
    const raw = document.getElementById('import-box').value;
    try {
      save = importSaveCode(raw);
      alert('存檔匯入成功！');
      renderHome();
    } catch (err) {
      alert('匯入失敗：' + err.message);
    }
  };
}

// ============================================================
// BATTLE SCREEN
// ============================================================
function startBattle(stage) {
  appEl.innerHTML = `
    <div class="battle-shell">
      <div class="battle-hud">
        <div class="hud-group">
          <button class="icon-btn" id="btn-exit-battle">⬅️ 離開</button>
          <strong style="font-size:15px;color:#fde047;">${stage.name}</strong>
          <span class="pill pill-lv" id="hud-combo">🔥 0 連擊</span>
        </div>
        <div class="hud-group">
          <div class="energy-box" id="hud-energy">⚡ 90 / 240</div>
          <button class="wallet-btn" id="btn-wallet">🔋 升級 ⚡75</button>
          <button class="cannon-btn" id="btn-cannon">⚡ 主堡大砲 0%</button>
        </div>
      </div>

      <div class="canvas-wrap">
        <canvas id="battle-canvas"></canvas>
      </div>

      <div class="battle-cards" id="battle-cards"></div>
      <div class="keyboard-wrap" id="virtual-keyboard"></div>
    </div>
  `;

  const canvas = document.getElementById('battle-canvas');
  const cardsEl = document.getElementById('battle-cards');
  const kbEl = document.getElementById('virtual-keyboard');
  const energyEl = document.getElementById('hud-energy');
  const comboEl = document.getElementById('hud-combo');
  const walletBtn = document.getElementById('btn-wallet');
  const cannonBtn = document.getElementById('btn-cannon');

  const renderer = new BattleRenderer(canvas);

  virtualKb = new VirtualKeyboardUI(kbEl, (code) => {
    if (activeBattle) activeBattle.handleKeyCode(code);
  });

  activeBattle = new BattleEngine(stage, save, renderer, {
    onExpGain: (amt) => {
      addPilotExp(save, amt);
    },
    onKeyFeedback: (code, isHit) => {
      if (virtualKb) virtualKb.flashKey(code, isHit);
    },
    onHudUpdate: (hud) => {
      energyEl.textContent = `⚡ ${hud.energy} / ${hud.maxEnergy}`;
      comboEl.textContent = `🔥 ${hud.combo} 連擊`;

      if (hud.walletLevel >= hud.maxWalletLevel) {
        walletBtn.textContent = `🔋 能量已滿級`;
        walletBtn.disabled = true;
      } else {
        walletBtn.textContent = `🔋 升級 ⚡${hud.walletCost}`;
        walletBtn.disabled = hud.energy < hud.walletCost;
      }

      const pct = Math.floor(hud.cannonRatio * 100);
      cannonBtn.textContent = hud.cannonReady
        ? `${hud.turretDef.icon} 發射大砲！`
        : `${hud.turretDef.icon} 充能 ${pct}%`;
      cannonBtn.classList.toggle('ready', hud.cannonReady);

      // Render 5 Unit Cards
      cardsEl.innerHTML = hud.cards.map((c, idx) => {
        const isCapped = c.activeCount >= hud.unitCapPerType;
        const cls = [
          'b-card',
          c.isLocked ? 'locked' : '',
          isCapped ? 'capped' : c.canAfford ? 'affordable' : '',
        ].join(' ');

        const chips = c.prompt.keys.map((k, ki) => {
          const st = ki < c.prompt.progress ? 'done' : ki === c.prompt.progress ? 'next' : '';
          return `<span class="prompt-chip ${st}">${k.label}</span>`;
        }).join('');

        const statusText = isCapped
          ? '⚡ 滿員・打字齊射！'
          : c.cooldown > 0
            ? `${c.cooldown.toFixed(1)} 秒`
            : `場上 ${c.activeCount}/${hud.unitCapPerType}`;

        return `
          <div class="${cls}" data-card-idx="${idx}">
            <div class="b-card-top">
              <span style="color:${c.def.color}">⚡${c.cost}</span>
            </div>
            <div class="b-card-name">${c.def.name}</div>
            <div class="b-card-prompt">${chips}</div>
            <div class="b-card-sub ${isCapped ? 'overdrive-tag' : ''}">${statusText}</div>
          </div>
        `;
      }).join('');

      if (virtualKb) {
        virtualKb.updateHighlights({
          primaryCode: hud.primaryCode,
          candidateCodes: hud.candidateCodes,
          cannonReady: hud.cannonReady,
          lang: save.settings.lang,
          enlargeHint: hud.enlargeHint,
        });
      }
    },
    onBattleEnd: (res) => {
      cleanupBattleListeners();
      // Apply rewards (EXP already added per keystroke; add bonus EXP & gold now!)
      const leveledUp = addPilotExp(save, res.bonusExp);
      save.gold += res.goldReward;
      if (res.victory) {
        save.stageStars[stage.id] = Math.max(save.stageStars[stage.id] || 0, res.stars);
      }
      persistSave(save);
      showResultModal(stage, res, leveledUp);
    },
  });

  walletBtn.onclick = () => activeBattle && activeBattle.upgradeWallet();
  cannonBtn.onclick = () => activeBattle && activeBattle.fireBaseCannon();
  document.getElementById('btn-exit-battle').onclick = () => {
    if (activeBattle) {
      activeBattle.stop();
      activeBattle = null;
    }
    cleanupBattleListeners();
    persistSave(save);
    renderHome();
  };

  battleKeyListener = (e) => {
    if (!activeBattle) return;
    if (e.code === 'Space' || CODE_TO_KEY[e.code]) {
      e.preventDefault();
      activeBattle.handleKeyCode(e.code);
    }
  };
  window.addEventListener('keydown', battleKeyListener);

  activeBattle.start();
}

function cleanupBattleListeners() {
  if (battleKeyListener) {
    window.removeEventListener('keydown', battleKeyListener);
    battleKeyListener = null;
  }
}

function showResultModal(stage, res, leveledUp) {
  const modal = document.createElement('div');
  modal.className = 'modal-backdrop';
  const starStr = res.victory ? '⭐'.repeat(res.stars) + '☆'.repeat(3 - res.stars) : '💪 再接再厲！';

  modal.innerHTML = `
    <div class="modal-card">
      <h2 style="color:${res.victory ? '#fde047' : '#f87171'}">
        ${res.victory ? '🎉 任務勝利！' : '🛡️ 防線被突破了！'}
      </h2>
      <div style="font-size:26px;margin-bottom:8px;">${starStr}</div>
      ${!res.victory ? `<div style="font-size:13px;color:#38bdf8;font-weight:700;margin-bottom:8px;">經驗和零件都有保留，升級後再來挑戰！</div>` : ''}
      ${leveledUp > 0 ? `<div style="font-size:15px;color:#4ade80;font-weight:900;margin-bottom:6px;">🆙 機師升到 ${save.level} 級了！</div>` : ''}
      <div class="modal-stats">
        <div>💰 獲得零件：+${res.goldReward}</div>
        <div>✨ 獲得經驗：+${res.earnedExp}</div>
        <div>🎯 打字正確率：${res.accuracy}%</div>
        <div>🔥 最高連擊：${res.maxCombo}</div>
      </div>
      <div class="modal-actions">
        <button class="btn-primary" id="btn-retry">🔄 再玩一次</button>
        <button class="btn-gold" id="btn-to-pilot">🧑‍🚀 強化機師</button>
        <button class="btn-ghost" id="btn-to-home">🗺️ 選關卡</button>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  modal.querySelector('#btn-retry').onclick = () => {
    modal.remove();
    startBattle(stage);
  };
  modal.querySelector('#btn-to-pilot').onclick = () => {
    modal.remove();
    activeBattle = null;
    activeTab = 'pilot';
    renderHome();
  };
  modal.querySelector('#btn-to-home').onclick = () => {
    modal.remove();
    activeBattle = null;
    activeTab = 'stages';
    renderHome();
  };
}

// Initial boot
renderHome();
