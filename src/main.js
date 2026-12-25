import './style.css';
import {
  MECHA_UNITS,
  BASE_TURRETS,
  STAGES,
  PILOT_STATS,
  TALENT_TREES,
  TALENT_TIER_REQ,
  BUILD_PRESETS,
} from './data/gameData.js';
import { CODE_TO_KEY } from './data/keyboardMap.js';
import {
  loadSave,
  persistSave,
  resetSave,
  exportSaveCode,
  importSaveCode,
  expForNextLevel,
  addPilotExp,
  getAvailableStatPoints,
  getAvailableTalentPoints,
  getTalentRank,
  getBranchPoints,
  getSelectedKeystone,
  canAllocateTalent,
  allocateTalent,
  resetTalents,
  applyBuildPreset,
  getTotalStars,
  getUnitUpgradeCost,
  getEvolutionStage,
  isUnitUnlocked,
  isTurretUnlocked,
  syncStageUnlocks,
  unlockUnitWithGold,
  unlockTurretWithGold,
} from './engine/storage.js';
import { sound } from './engine/audio.js';
import { MECHA_SPRITE_URLS, preloadAllSprites } from './engine/sprites.js';
import { BattleRenderer } from './engine/renderer.js';
import { BattleEngine } from './engine/battle.js';
import { VirtualKeyboardUI } from './ui/keyboard.js';

const appEl = document.getElementById('app');

let save = loadSave();
sound.setMuted(save.settings.muted);
sound.setBgmEnabled(save.settings.bgm);
sound.ttsEnabled = save.settings.tts;
preloadAllSprites();

let activeTab = 'stages'; // 'stages' | 'pilot' | 'hangar' | 'save'
let activeBattle = null;
let activeRenderer = null;
let virtualKb = null;
let battleKeyListener = null;
let saveNotice = '';

function bindFirstGestureAudioUnlock() {
  const onFirstGesture = () => {
    sound.unlockAudio();
    if (!activeBattle && !save.settings.muted && save.settings.bgm) {
      sound.startBgm('lobby', 'lobby');
    }
  };
  window.addEventListener('pointerdown', onFirstGesture, { once: true, passive: true });
  window.addEventListener('keydown', onFirstGesture, { once: true, passive: true });
  window.addEventListener('touchstart', onFirstGesture, { once: true, passive: true });
}
bindFirstGestureAudioUnlock();

function saveAndRender() {
  persistSave(save);
  if (!activeBattle) renderHome();
}

function renderUnitDots(activeCount, cap, isCapped) {
  let html = '';
  for (let i = 0; i < cap; i++) {
    const filled = i < activeCount;
    const cls = filled ? (isCapped ? 'dot-on dot-max' : 'dot-on') : 'dot-off';
    html += `<span class="unit-dot ${cls}"></span>`;
  }
  return `<span class="dot-row">${html}</span>`;
}

// ============================================================
// HOME / LOBBY SCREENS (出擊 / 強化 / 裝備 / 存檔)
// ============================================================
function renderHome() {
  const availStat = getAvailableStatPoints(save);
  const availTalent = getAvailableTalentPoints(save);
  const totalStars = getTotalStars(save);

  appEl.innerHTML = `
    <header class="topbar">
      <div class="brand">
        <span class="brand-logo">🤖</span>
        <h1>機甲打字大戰爭</h1>
      </div>
      <div class="pilot-pill-row">
        <a class="mode-switch-link" href="./pvz.html">🧪 多線試玩</a>
        <span class="pill pill-lv">🧑‍🚀 ${save.level} 級</span>
        <span class="pill pill-gold">💰 ${save.gold}</span>
        <span class="pill pill-star">⭐ ${totalStars}/${STAGES.length * 3}</span>
        <button class="icon-btn ${save.settings.bgm ? '' : 'is-off'}" id="btn-bgm" title="背景音樂">🎵</button>
        <button class="icon-btn" id="btn-mute" title="全部聲音">${save.settings.muted ? '🔇' : '🔊'}</button>
        <button class="icon-btn" id="btn-tts" title="唸字">${save.settings.tts ? '🗣️' : '🤫'}</button>
      </div>
    </header>

    <nav class="tabs">
      <button class="tab-btn ${activeTab === 'stages' ? 'active' : ''}" data-tab="stages">🗺️ 出擊</button>
      <button class="tab-btn ${activeTab === 'pilot' ? 'active' : ''}" data-tab="pilot">
        ⚡ 強化
        ${availStat + availTalent > 0 ? `<span class="badge-dot">+${availStat + availTalent}</span>` : ''}
      </button>
      <button class="tab-btn ${activeTab === 'hangar' ? 'active' : ''}" data-tab="hangar">🤖 裝備</button>
      <button class="tab-btn ${activeTab === 'save' ? 'active' : ''}" data-tab="save">💾 存檔</button>
    </nav>

    <main id="tab-content"></main>
  `;

  document.getElementById('btn-bgm').onclick = () => {
    save.settings.bgm = !save.settings.bgm;
    sound.unlockAudio();
    sound.setBgmEnabled(save.settings.bgm);
    if (save.settings.bgm && !save.settings.muted) {
      sound.startBgm('lobby', 'lobby');
    }
    saveAndRender();
  };
  document.getElementById('btn-mute').onclick = () => {
    save.settings.muted = !save.settings.muted;
    sound.unlockAudio();
    sound.setMuted(save.settings.muted);
    if (!save.settings.muted && save.settings.bgm) {
      sound.startBgm('lobby', 'lobby');
    }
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
      saveNotice = '';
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
        <span class="seg-label">⌨️</span>
        <button class="seg-btn ${lang === 'zh' ? 'active' : ''}" data-lang="zh">ㄅㄆㄇ</button>
        <button class="seg-btn ${lang === 'en' ? 'active' : ''}" data-lang="en">ABC</button>
      </div>
      <div class="seg-group">
        <span class="seg-label">🎯</span>
        <button class="seg-btn ${difficulty === 'starter' ? 'active' : ''}" data-diff="starter" title="單鍵入門">⭐</button>
        <button class="seg-btn ${difficulty === 'combo' ? 'active' : ''}" data-diff="combo" title="短詞練習">⭐⭐</button>
        <button class="seg-btn ${difficulty === 'word' ? 'active' : ''}" data-diff="word" title="詞彙挑戰">⭐⭐⭐</button>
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
              <span style="font-size:13px;font-weight:900;color:#b45309;">💰 ${st.rewardGold}</span>
              <button class="btn-primary" data-start-stage="${st.id}">🚀 出擊</button>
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

  const weakKeys = Object.entries(save.keyStats)
    .filter(([, v]) => v.misses > 0)
    .sort((a, b) => b[1].misses - a[1].misses)
    .slice(0, 6);

  const activeKeystone = getSelectedKeystone(save);

  container.innerHTML = `
    <div class="panel">
      <div class="panel-header">
        <h3 class="panel-title">🧑‍🚀 機師經驗</h3>
        <span style="font-size:12px;color:#94a3b8;font-weight:700;">${save.exp} / ${nextExp}</span>
      </div>
      <div class="exp-bar-wrap"><div class="exp-bar-fill" style="width:${pct}%"></div></div>
      <div class="preset-bar">
        <span class="preset-label">✨ 一鍵配點</span>
        ${BUILD_PRESETS.map((p) => `
          <button class="btn-preset" data-preset="${p.id}" style="border-color:${p.color};color:${p.color};">
            ${p.name}
          </button>
        `).join('')}
      </div>
    </div>

    <div class="panel">
      <div class="panel-header">
        <h3 class="panel-title">📊 能力・剩餘 <span style="color:#4ade80">${availStat}</span> 點</h3>
        <button class="btn-ghost" id="btn-reset-stats">🔄 重新分配</button>
      </div>
      <div class="stat-grid">
        ${PILOT_STATS.map((st) => {
          const val = save.statPointsSpent[st.id] || 0;
          return `
            <div class="stat-card">
              <div style="flex:1;min-width:0;">
                <div class="stat-top">
                  <span style="color:${st.color || '#f8fafc'}">${st.icon} ${st.name}</span>
                  <span class="stat-val">+${val}</span>
                </div>
                <div class="stat-desc">${st.desc}</div>
                <div class="milestone-row">
                  ${(st.milestones || []).map((m) => {
                    const hit = val >= m.pts;
                    return `<span class="milestone-pill ${hit ? 'hit' : ''}">${hit ? '🔓' : '🔒'} ${m.pts}點：${m.label}</span>`;
                  }).join('')}
                </div>
              </div>
              <div class="stat-btns">
                <button class="btn-gold btn-sm" data-add-stat="${st.id}" data-amt="1" ${availStat <= 0 ? 'disabled style="opacity:0.45;cursor:not-allowed"' : ''}>
                  ＋1
                </button>
                ${availStat >= 5 ? `<button class="btn-ghost btn-sm" data-add-stat="${st.id}" data-amt="5">＋5</button>` : ''}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>

    <div class="panel">
      <div class="panel-header">
        <div>
          <h3 class="panel-title">🌟 天賦樹・剩餘 <span style="color:#facc15">${availTalent}</span> 點</h3>
          <div style="font-size:12px;color:#94a3b8;margin-top:2px;">終極核心限選 1 個</div>
        </div>
        <button class="btn-ghost" id="btn-reset-talents">🔄 重新分配</button>
      </div>
      <div class="talent-grid">
        ${TALENT_TREES.map((tree) => {
          const branchPts = getBranchPoints(save, tree.branch);
          const tiers = [1, 2, 3, 4];
          return `
            <div class="talent-branch" style="border-color:${branchPts > 0 ? tree.color : '#334155'}">
              <div class="talent-branch-head">
                <h4 style="color:${tree.color};margin:0;">${tree.name}</h4>
                <span class="branch-pts-pill" style="border-color:${tree.color};color:${tree.color};">${branchPts} 點</span>
              </div>
              ${tiers.map((tier) => {
                const req = TALENT_TIER_REQ[tier] ?? 0;
                const tierUnlocked = branchPts >= req;
                const nodes = tree.nodes.filter((n) => n.tier === tier);
                return `
                  <div class="talent-tier-group ${tierUnlocked ? '' : 'tier-locked'}">
                    ${req > 0 ? `<div class="talent-tier-label">${tier === 4 ? '🌟 終極核心' : `第 ${tier} 層`}${tierUnlocked ? '' : `・🔒 需 ${req} 點`}</div>` : ''}
                    <div class="talent-tier-nodes ${tier === 4 ? 'single-node' : ''}">
                      ${nodes.map((node) => {
                        const rank = getTalentRank(save, node.id);
                        const maxRank = node.maxRank || 1;
                        const check = canAllocateTalent(save, node.id);
                        const isMaxed = rank >= maxRank;
                        const otherKeystone = Boolean(node.isKeystone && activeKeystone && activeKeystone !== node.id);
                        let badge = `${rank}/${maxRank}`;
                        if (node.isKeystone) {
                          badge = isMaxed ? '🌟 核心' : otherKeystone ? '🔒 已選別系' : check.ok ? '✨ 選擇' : '🔒';
                        } else if (isMaxed) {
                          badge = `✅ ${rank}/${maxRank}`;
                        } else if (check.ok) {
                          badge = `＋ ${rank}/${maxRank}`;
                        }
                        const cls = [
                          'talent-node',
                          node.isKeystone ? 'keystone-node' : '',
                          rank > 0 ? 'unlocked' : '',
                          isMaxed ? 'maxed' : '',
                          check.ok ? 'can-add' : 'locked',
                        ].filter(Boolean).join(' ');
                        return `
                          <div class="${cls}" data-talent="${node.id}">
                            <div class="talent-node-title">
                              <span>${node.name}</span>
                              <span class="talent-rank-badge">${badge}</span>
                            </div>
                            <div class="talent-node-desc">${node.desc}</div>
                          </div>
                        `;
                      }).join('')}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          `;
        }).join('')}
      </div>
    </div>

    ${weakKeys.length > 0 ? `
      <div class="panel">
        <h3 class="panel-title" style="margin-bottom:8px;">🎯 常按錯的鍵</h3>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${weakKeys.map(([code, st]) => {
            const k = CODE_TO_KEY[code];
            const label = k ? `${k.zh} / ${k.en}` : code;
            return `<span class="pill" style="border-color:#f87171;">${label} ✗${st.misses} ✓${st.hits}</span>`;
          }).join('')}
        </div>
      </div>
    ` : ''}
  `;

  container.querySelectorAll('[data-preset]').forEach((b) => {
    b.onclick = () => {
      if (applyBuildPreset(save, b.dataset.preset)) {
        sound.summon(true);
        saveAndRender();
      }
    };
  });

  container.querySelectorAll('[data-add-stat]').forEach((b) => {
    b.onclick = () => {
      const avail = getAvailableStatPoints(save);
      const amt = Math.min(avail, Number(b.dataset.amt) || 1);
      if (amt <= 0) return;
      save.statPointsSpent[b.dataset.addStat] = (save.statPointsSpent[b.dataset.addStat] || 0) + amt;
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
      if (!allocateTalent(save, id)) return;
      sound.summon(true);
      saveAndRender();
    };
  });

  document.getElementById('btn-reset-talents').onclick = () => {
    resetTalents(save);
    saveAndRender();
  };
}

function renderHangarTab(container) {
  container.innerHTML = `
    <div class="panel">
      <div class="panel-header">
        <h3 class="panel-title">🏰 基地大砲</h3>
      </div>
      <div class="turret-grid">
        ${BASE_TURRETS.map((t) => {
          const unlocked = isTurretUnlocked(save, t.id);
          const selected = save.selectedTurret === t.id;
          return `
            <div class="turret-card ${selected ? 'selected' : ''} ${unlocked ? '' : 'locked-card'}" data-turret="${unlocked ? t.id : ''}">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <span style="font-size:16px;font-weight:900;color:${t.color};">${t.icon} ${t.name}</span>
                <span>${selected ? '✅' : unlocked ? '' : '🔒'}</span>
              </div>
              <div style="font-size:12px;color:#cbd5e1;margin-top:5px;">${t.desc}</div>
              ${!unlocked ? `
                <div class="unlock-row">
                  <span class="unlock-cond">過第 ${t.unlockStage} 關免費送</span>
                  <button class="btn-gold btn-sm" data-unlock-turret="${t.id}" ${save.gold < t.unlockGold ? 'disabled style="opacity:0.45;cursor:not-allowed"' : ''}>
                    🔓 💰${t.unlockGold} 搶先買
                  </button>
                </div>
              ` : ''}
            </div>
          `;
        }).join('')}
      </div>
    </div>

    <div class="panel">
      <div class="panel-header">
        <h3 class="panel-title">🤖 機甲編隊</h3>
        <span style="font-size:13px;color:#bae6fd;font-weight:700;">出戰 ${save.deck.length}/5</span>
      </div>
      <div class="hangar-grid">
        ${MECHA_UNITS.map((u) => {
          const unlocked = isUnitUnlocked(save, u.id);
          const lv = save.unitLevels[u.id] || 1;
          const evo = getEvolutionStage(lv);
          const evoTitle = u.evolutions[evo].title;
          const upCost = getUnitUpgradeCost(lv);
          const inDeck = save.deck.includes(u.id);
          const spriteUrl = MECHA_SPRITE_URLS[u.id];
          return `
            <div class="unit-card-hangar ${inDeck ? 'in-deck' : ''} ${unlocked ? '' : 'locked-unit'}">
              <div class="hangar-card-head">
                <img class="hangar-sprite ${evo >= 2 ? 'evo-max' : evo >= 1 ? 'evo-mid' : ''}" src="${spriteUrl}" alt="${evoTitle}" />
                <div style="flex:1;min-width:0;">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                    <span style="font-weight:900;font-size:16px;">${evoTitle}</span>
                    ${unlocked
                      ? `<span style="background:${u.color};color:#fff;padding:2px 8px;border-radius:999px;font-size:12px;font-weight:900;">${lv} 級</span>`
                      : `<span style="font-size:15px;">🔒</span>`
                    }
                  </div>
                  <div style="font-size:12px;font-weight:800;color:#2563eb;margin-top:2px;">${u.role}</div>
                </div>
              </div>
              <div class="evo-perk-row">
                ${u.evolutions.map((ev, idx) => {
                  const active = evo >= idx;
                  return `<span class="evo-perk-pill ${active ? 'active' : ''}">${ev.lv}級：${ev.perk}</span>`;
                }).join('')}
              </div>
              <div style="font-size:12px;font-weight:800;color:#0f172a;">
                ⚡${u.cost} ｜ ❤️${Math.round(u.baseHp * (1 + (lv - 1) * 0.14))} ｜ ⚔️${Math.round(u.baseAtk * (1 + (lv - 1) * 0.14))}
              </div>
              ${unlocked ? `
                <div style="display:flex;gap:8px;margin-top:2px;">
                  <button class="btn-gold" style="flex:1;" data-upgrade="${u.id}" ${save.gold < upCost ? 'disabled style="opacity:0.45;cursor:not-allowed"' : ''}>
                    ⬆️ 💰${upCost}
                  </button>
                  <button class="btn-ghost" data-toggle-deck="${u.id}" style="background:${inDeck ? '#2563eb' : '#475569'};color:#fff;">
                    ${inDeck ? '✅ 出戰中' : '出戰'}
                  </button>
                </div>
              ` : `
                <div class="unlock-row-light">
                  <span style="font-size:12px;font-weight:800;color:#64748b;">過第 ${u.unlockStage} 關免費送</span>
                  <button class="btn-gold btn-sm" data-unlock-unit="${u.id}" ${save.gold < u.unlockGold ? 'disabled style="opacity:0.45;cursor:not-allowed"' : ''}>
                    🔓 💰${u.unlockGold} 搶先買
                  </button>
                </div>
              `}
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;

  container.querySelectorAll('[data-turret]').forEach((el) => {
    if (!el.dataset.turret) return;
    el.onclick = () => {
      save.selectedTurret = el.dataset.turret;
      sound.keyHit(4);
      saveAndRender();
    };
  });

  container.querySelectorAll('[data-unlock-turret]').forEach((b) => {
    b.onclick = (e) => {
      e.stopPropagation();
      const t = BASE_TURRETS.find((x) => x.id === b.dataset.unlockTurret);
      if (unlockTurretWithGold(save, t)) {
        save.selectedTurret = t.id;
        sound.summon(true);
        saveAndRender();
      }
    };
  });

  container.querySelectorAll('[data-unlock-unit]').forEach((b) => {
    b.onclick = () => {
      const u = MECHA_UNITS.find((x) => x.id === b.dataset.unlockUnit);
      if (unlockUnitWithGold(save, u)) {
        sound.summon(true);
        saveAndRender();
      }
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
        if (save.deck.length <= 1) return;
        save.deck = save.deck.filter((x) => x !== id);
        sound.keyHit(2);
        saveAndRender();
      } else {
        save.deck = save.deck.length >= 5 ? [...save.deck.slice(0, 4), id] : [...save.deck, id];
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
      <h3 class="panel-title">💾 存檔代碼</h3>
      <p style="font-size:13px;color:#cbd5e1;line-height:1.5;">
        進度會自動儲存，換裝置時貼上代碼就能繼續玩。
      </p>
      <div style="margin-bottom:10px;">
        <div style="font-size:13px;font-weight:800;margin-bottom:4px;">📤 匯出</div>
        <textarea class="save-box" id="export-box" readonly>${code}</textarea>
        <button class="btn-primary" id="btn-copy-save" style="margin-top:6px;">📋 複製</button>
      </div>
      <hr style="border-color:#334155;margin:14px 0;" />
      <div>
        <div style="font-size:13px;font-weight:800;margin-bottom:4px;">📥 匯入</div>
        <textarea class="save-box" id="import-box" placeholder="貼上存檔代碼"></textarea>
        <button class="btn-gold" id="btn-import-save" style="margin-top:6px;">✅ 匯入</button>
      </div>
    </div>

    <div class="panel panel-danger">
      <div class="panel-header" style="margin-bottom:6px;">
        <h3 class="panel-title danger-title">⚠️ 重新開始</h3>
        <button class="btn-danger" id="btn-reset-save">🗑️ 重設遊戲紀錄</button>
      </div>
      <p class="danger-desc">清除所有遊玩進度，無法復原。</p>
      ${saveNotice ? `<div class="save-notice">${saveNotice}</div>` : ''}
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
      sound.setMuted(save.settings.muted);
      sound.setBgmEnabled(save.settings.bgm);
      sound.ttsEnabled = save.settings.tts;
      saveNotice = '';
      alert('匯入成功！');
      renderHome();
    } catch (err) {
      alert('匯入失敗：' + err.message);
    }
  };

  document.getElementById('btn-reset-save').onclick = () => {
    showResetConfirmModal();
  };
}

function showResetConfirmModal() {
  const existing = document.getElementById('reset-confirm-modal');
  if (existing) existing.remove();

  const modal = document.createElement('div');
  modal.id = 'reset-confirm-modal';
  modal.className = 'modal-backdrop';
  modal.innerHTML = `
    <div class="modal-card modal-danger" role="dialog" aria-modal="true" aria-labelledby="reset-modal-title">
      <h2 id="reset-modal-title" style="color:#f87171;">⚠️ 要重新開始嗎？</h2>
      <p class="modal-desc">等級、金幣、機甲與關卡都會清空，建議先複製存檔代碼備份。</p>
      <div class="modal-actions">
        <button class="btn-ghost" id="btn-cancel-reset">取消</button>
        <button class="btn-danger" id="btn-confirm-reset">🗑️ 確定重設</button>
      </div>
    </div>
  `;

  const closeModal = () => {
    window.removeEventListener('keydown', onKeyDown);
    modal.remove();
  };
  const onKeyDown = (e) => {
    if (e.key === 'Escape') closeModal();
  };

  modal.onclick = (e) => {
    if (e.target === modal) closeModal();
  };
  modal.querySelector('#btn-cancel-reset').onclick = closeModal;
  modal.querySelector('#btn-confirm-reset').onclick = () => {
    closeModal();
    save = resetSave();
    sound.setMuted(save.settings.muted);
    sound.setBgmEnabled(save.settings.bgm);
    sound.ttsEnabled = save.settings.tts;
    if (save.settings.bgm && !save.settings.muted) {
      sound.startBgm('lobby', 'lobby');
    }
    saveNotice = '✅ 已重設遊戲紀錄';
    renderHome();
  };

  document.body.appendChild(modal);
  window.addEventListener('keydown', onKeyDown);
}

// ============================================================
// BATTLE SCREEN
// ============================================================
function startBattle(stage) {
  if (activeRenderer) {
    activeRenderer.destroy();
    activeRenderer = null;
  }

  const kbCollapsed = Boolean(save.settings.kbCollapsed);
  const autoDeploy = save.settings.autoDeploy !== false;

  appEl.innerHTML = `
    <div class="battle-shell ${kbCollapsed ? 'kb-collapsed' : ''}" id="battle-shell">
      <div class="battle-hud">
        <div class="hud-group">
          <button class="icon-btn" id="btn-exit-battle">⬅️ 離開</button>
          <button class="icon-btn ${save.settings.bgm ? '' : 'is-off'}" id="btn-battle-bgm" title="背景音樂">🎵</button>
          <button class="icon-btn ${autoDeploy ? 'is-on' : ''}" id="btn-auto-deploy" title="自動出兵">${autoDeploy ? '🤖 自動出兵' : '🖐️ 手動出兵'}</button>
          <button class="icon-btn ${kbCollapsed ? 'is-off' : ''}" id="btn-toggle-kb" title="鍵盤提示">⌨️</button>
          <strong style="font-size:15px;color:#fde047;">${stage.name}</strong>
          <span class="pill pill-lv" id="hud-combo">🔥 0</span>
        </div>
        <div class="hud-group">
          <div class="energy-box" id="hud-energy">⚡ 95/240</div>
          <button class="wallet-btn" id="btn-wallet" title="升級能量爐">🔋 ⬆️75</button>
          <button class="cannon-btn" id="btn-cannon">⚡ 0%</button>
        </div>
      </div>

      <div class="canvas-wrap">
        <canvas id="battle-canvas"></canvas>
      </div>

      <div class="battle-cards" id="battle-cards"></div>
      <div class="keyboard-wrap" id="virtual-keyboard"></div>
    </div>
  `;

  const shellEl = document.getElementById('battle-shell');
  const canvas = document.getElementById('battle-canvas');
  const cardsEl = document.getElementById('battle-cards');
  const kbEl = document.getElementById('virtual-keyboard');
  const energyEl = document.getElementById('hud-energy');
  const comboEl = document.getElementById('hud-combo');
  const walletBtn = document.getElementById('btn-wallet');
  const cannonBtn = document.getElementById('btn-cannon');
  const autoBtn = document.getElementById('btn-auto-deploy');
  const kbToggleBtn = document.getElementById('btn-toggle-kb');

  const renderer = new BattleRenderer(canvas);
  activeRenderer = renderer;

  virtualKb = new VirtualKeyboardUI(kbEl, (code) => {
    if (activeBattle) activeBattle.handleKeyCode(code);
  });

  let cardRefs = null;
  let lastEnergyStr = '';
  let lastEnergyVal = 0;
  let energyPopTimer = null;
  let lastComboStr = '';

  const clearEnergyPopTimer = () => {
    if (energyPopTimer) {
      clearTimeout(energyPopTimer);
      energyPopTimer = null;
    }
  };

  const initCardRefs = (cards, unitCapPerType) => {
    cardsEl.style.gridTemplateColumns = `repeat(${cards.length}, minmax(0, 1fr))`;
    cardsEl.innerHTML = '';
    cardRefs = cards.map((c, idx) => {
      const evoTitle = c.def.evolutions[c.evoStage]?.title || c.def.name;
      const spriteUrl = MECHA_SPRITE_URLS[c.def.id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'b-card b-card-compact';
      btn.dataset.cardIdx = String(idx);
      btn.setAttribute('aria-pressed', 'false');
      btn.title = '點選優先出兵';
      btn.innerHTML = `
        <div class="cd-wave-mask" style="transform:scaleY(0)"></div>
        <span class="b-card-pin" aria-hidden="true">🎯</span>
        <div class="b-card-charge" style="transform:scaleX(0)"></div>
        <img class="b-card-thumb" src="${spriteUrl}" alt="${evoTitle}" />
        <div class="b-card-info">
          <span class="b-card-name">${evoTitle}</span>
          <div class="b-card-meta">
            <span style="color:${c.def.color}">⚡${c.cost}</span>
            <span class="b-card-dots">${renderUnitDots(0, unitCapPerType, false)}</span>
          </div>
        </div>
      `;
      btn.onclick = () => {
        if (activeBattle) activeBattle.selectCard(idx);
        btn.blur();
      };
      cardsEl.appendChild(btn);
      return {
        root: btn,
        cdMask: btn.querySelector('.cd-wave-mask'),
        chargeBar: btn.querySelector('.b-card-charge'),
        dotsEl: btn.querySelector('.b-card-dots'),
        lastDotSig: '',
        lastSelected: false,
        lastChargeStr: '0.000',
      };
    });
  };

  activeBattle = new BattleEngine(stage, save, renderer, {
    onExpGain: (amt) => {
      addPilotExp(save, amt);
    },
    onKeyFeedback: (code, isHit) => {
      if (virtualKb && !save.settings.kbCollapsed) virtualKb.flashKey(code, isHit);
    },
    onHudUpdate: (hud) => {
      const energyStr = `⚡ ${hud.energy}/${hud.maxEnergy}`;
      if (energyStr !== lastEnergyStr) {
        energyEl.textContent = energyStr;
        if (lastEnergyStr && hud.energy > lastEnergyVal) {
          energyEl.classList.add('energy-pop');
          clearEnergyPopTimer();
          energyPopTimer = setTimeout(() => energyEl.classList.remove('energy-pop'), 180);
        }
        lastEnergyVal = hud.energy;
        lastEnergyStr = energyStr;
      }
      const comboStr = `🔥 ${hud.combo}`;
      if (comboStr !== lastComboStr) {
        comboEl.textContent = comboStr;
        lastComboStr = comboStr;
      }

      if (hud.walletLevel >= hud.maxWalletLevel) {
        walletBtn.textContent = '🔋 滿級';
        walletBtn.disabled = true;
      } else {
        walletBtn.textContent = `🔋 ⬆️${hud.walletCost}`;
        walletBtn.disabled = hud.energy < hud.walletCost;
      }

      const pct = Math.floor(hud.cannonRatio * 100);
      cannonBtn.textContent = hud.cannonReady
        ? `${hud.turretDef.icon} ${hud.turretDef.name}！`
        : `${hud.turretDef.icon} ${pct}%`;
      cannonBtn.classList.toggle('ready', hud.cannonReady);

      if (!cardRefs || cardRefs.length !== hud.cards.length) {
        initCardRefs(hud.cards, hud.unitCapPerType);
      }

      hud.cards.forEach((c, idx) => {
        const ref = cardRefs[idx];
        const isCapped = c.activeCount >= hud.unitCapPerType;
        const isCooling = c.cooldown > 0;
        const isSelected = hud.selectedCardIdx === idx;

        ref.root.classList.toggle('cooling', isCooling);
        ref.root.classList.toggle('capped', !isCooling && isCapped);
        ref.root.classList.toggle('affordable', !isCooling && !isCapped && c.canAfford);
        ref.root.classList.toggle('selected', isSelected);

        if (isSelected !== ref.lastSelected) {
          ref.root.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
          ref.lastSelected = isSelected;
        }

        ref.cdMask.style.transform = `scaleY(${isCooling ? c.cdRatio.toFixed(3) : 0})`;

        const chargeRatio = isSelected && !isCooling && !isCapped && c.cost > 0
          ? Math.min(1, hud.energy / c.cost)
          : 0;
        const chargeStr = chargeRatio.toFixed(3);
        if (chargeStr !== ref.lastChargeStr) {
          ref.chargeBar.style.transform = `scaleX(${chargeStr})`;
          ref.lastChargeStr = chargeStr;
        }

        const dotSig = `${c.activeCount}/${hud.unitCapPerType}/${isCapped ? 1 : 0}`;
        if (dotSig !== ref.lastDotSig) {
          ref.dotsEl.innerHTML = renderUnitDots(c.activeCount, hud.unitCapPerType, isCapped);
          ref.lastDotSig = dotSig;
        }
      });

      if (virtualKb && !save.settings.kbCollapsed) {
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
      clearEnergyPopTimer();
      cleanupBattleListeners();
      if (activeRenderer) {
        activeRenderer.destroy();
        activeRenderer = null;
      }
      const leveledUp = addPilotExp(save, res.bonusExp);
      save.gold += res.goldReward;
      let unlocks = { newUnits: [], newTurrets: [] };
      if (res.victory) {
        save.stageStars[stage.id] = Math.max(save.stageStars[stage.id] || 0, res.stars);
        unlocks = syncStageUnlocks(save, stage.id);
      }
      persistSave(save);
      showResultModal(stage, res, leveledUp, unlocks);
    },
  });

  walletBtn.onclick = () => {
    if (activeBattle) activeBattle.upgradeWallet();
    walletBtn.blur();
  };
  cannonBtn.onclick = () => {
    if (activeBattle) activeBattle.fireBaseCannon();
    cannonBtn.blur();
  };
  autoBtn.onclick = () => {
    const next = !activeBattle.autoDeploy;
    activeBattle.setAutoDeploy(next);
    autoBtn.textContent = next ? '🤖 自動出兵' : '🖐️ 手動出兵';
    autoBtn.classList.toggle('is-on', next);
    autoBtn.blur();
    persistSave(save);
  };
  kbToggleBtn.onclick = () => {
    save.settings.kbCollapsed = !save.settings.kbCollapsed;
    shellEl.classList.toggle('kb-collapsed', save.settings.kbCollapsed);
    kbToggleBtn.classList.toggle('is-off', save.settings.kbCollapsed);
    kbToggleBtn.blur();
    persistSave(save);
    if (activeRenderer) activeRenderer.resize();
    if (!save.settings.kbCollapsed && activeBattle) {
      activeBattle.emitHud();
    }
  };

  const battleBgmBtn = document.getElementById('btn-battle-bgm');
  battleBgmBtn.onclick = () => {
    save.settings.bgm = !save.settings.bgm;
    sound.unlockAudio();
    sound.setBgmEnabled(save.settings.bgm);
    if (save.settings.bgm && !save.settings.muted && activeBattle) {
      sound.startStageBgm(stage, activeBattle.isPinchActive() ? 'pinch' : 'battle');
    }
    battleBgmBtn.classList.toggle('is-off', !save.settings.bgm);
    battleBgmBtn.blur();
    persistSave(save);
  };
  document.getElementById('btn-exit-battle').onclick = () => {
    clearEnergyPopTimer();
    if (activeBattle) {
      activeBattle.stop();
      activeBattle = null;
    }
    if (activeRenderer) {
      activeRenderer.destroy();
      activeRenderer = null;
    }
    cleanupBattleListeners();
    persistSave(save);
    sound.startBgm('lobby', 'lobby');
    renderHome();
  };

  battleKeyListener = (e) => {
    if (!activeBattle) return;
    if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape' || CODE_TO_KEY[e.code]) {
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

function showResultModal(stage, res, leveledUp, unlocks) {
  const modal = document.createElement('div');
  modal.className = 'modal-backdrop';
  const starStr = res.victory ? '⭐'.repeat(res.stars) + '☆'.repeat(3 - res.stars) : '💪';
  const unlockedNames = [
    ...(unlocks?.newUnits || []).map((u) => u.name),
    ...(unlocks?.newTurrets || []).map((t) => t.name),
  ];

  modal.innerHTML = `
    <div class="modal-card">
      <h2 style="color:${res.victory ? '#fde047' : '#f87171'}">
        ${res.victory ? '🎉 任務勝利！' : '🛡️ 再試一次！'}
      </h2>
      <div style="font-size:26px;margin-bottom:8px;">${starStr}</div>
      ${unlockedNames.length > 0 ? `<div class="unlock-banner">🔓 解鎖：${unlockedNames.join('、')}</div>` : ''}
      ${leveledUp > 0 ? `<div style="font-size:15px;color:#4ade80;font-weight:900;margin-bottom:6px;">🆙 機師升到 ${save.level} 級！</div>` : ''}
      <div class="modal-stats">
        <div>💰 +${res.goldReward}</div>
        <div>✨ 經驗 +${res.earnedExp}</div>
        <div>🎯 ${res.accuracy}%</div>
        <div>🔥 連擊 ${res.maxCombo}</div>
      </div>
      <div class="modal-actions">
        <button class="btn-primary" id="btn-retry">🔄 再玩</button>
        <button class="btn-gold" id="btn-to-pilot">⚡ 強化</button>
        <button class="btn-ghost" id="btn-to-home">🗺️ 出擊</button>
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
    sound.startBgm('lobby', 'lobby');
    renderHome();
  };
  modal.querySelector('#btn-to-home').onclick = () => {
    modal.remove();
    activeBattle = null;
    activeTab = 'stages';
    sound.startBgm('lobby', 'lobby');
    renderHome();
  };
}

// Initial boot
renderHome();
