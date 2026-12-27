import '../style.css';
import './stylePvz.css';
import brandLogoUrl from '../assets/brand_logo.webp';

const faviconEl = typeof document !== 'undefined' ? document.getElementById('app-favicon') : null;
if (faviconEl) faviconEl.href = brandLogoUrl;
import { MECHA_UNITS, BASE_TURRETS, ENEMY_TYPES, STAGES, PILOT_STATS, TALENT_TREES } from './gameDataPvz.js';
import { CODE_TO_KEY } from '../data/keyboardMap.js';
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
  getTotalStars,
  getUnitUpgradeCost,
  getEvolutionStage,
  isUnitUnlocked,
  isTurretUnlocked,
  syncStageUnlocks,
  getUnitUnlockCost,
  unlockUnitWithGold,
  unlockTurretWithGold,
  getTurretUpgradeCost,
  upgradeTurretLevel,
  MAX_UNIT_LEVEL,
  toggleUnitForm,
} from './storagePvz.js';
import {
  FORM_UNLOCK_LEVEL,
  TRACK_LABELS,
  getMechaFormSpec,
  isSwitchableMecha,
  canSwitchMechaForm,
  getActiveMechaForm,
  getFormDetail,
  getStarRows,
  resolveEffectiveMechaStats,
} from '../engine/mechaForms.js';
import { sound } from '../engine/audio.js';
import { getMechaSpriteUrl, getTalentBgUrl, getTurretSpriteUrl, preloadAllSprites } from '../engine/sprites.js';
import { BattleRenderer } from './rendererPvz.js';
import { BattleEngine } from './battlePvz.js';
import { VirtualKeyboardUI } from '../ui/keyboard.js';
import { showInfoModal, closeInfoModal } from '../ui/infoModal.js';
import { showMechaPreviewModal, showTurretPreviewModal, closeMechaPreviewModal } from '../ui/mechaPreviewModal.js';
import { openStarHelpModal, closeStarHelpModal } from '../ui/starHelpModal.js';
import { uiIcon, uiStars, splitLeadingIcon } from '../ui/icons.js';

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

// ============================================================
// HOME / LOBBY SCREENS (出擊 / 強化 / 機甲 / 存檔)
// ============================================================
function renderHome() {
  closeInfoModal();
  closeMechaPreviewModal();
  document.body.classList.remove('in-battle');
  document.body.dataset.lobbyTab = activeTab;
  const availStat = getAvailableStatPoints(save);
  const availTalent = getAvailableTalentPoints(save);
  const totalStars = getTotalStars(save);

  appEl.innerHTML = `
    <header class="topbar">
      <div class="brand">
        <span class="brand-logo"><img class="brand-logo-img" src="${brandLogoUrl}" alt="鍵盤機甲戰" /></span>
        <h1>鍵盤機甲戰</h1>
        <span class="mode-tag">守城模式</span>
      </div>
      <div class="pilot-pill-row">
        <a class="mode-switch-link ui-inline" href="./index.html">${uiIcon('switch', { size: 15 })}<span>經典模式</span></a>
        <span class="pill pill-lv">${uiIcon('pilot', { size: 16 })}<span>${save.level} 級</span></span>
        <span class="pill pill-gold">${uiIcon('gold', { size: 16 })}<span>${save.gold}</span></span>
        <button class="pill pill-star pill-help" id="btn-star-help" type="button" title="關卡星數說明" aria-label="關卡星數說明">${uiIcon('star', { size: 16 })}<span>${totalStars}/${STAGES.length * 3}</span><span class="help-dot" aria-hidden="true">?</span></button>
        <button class="icon-btn icon-btn-sq ${save.settings.bgm ? '' : 'is-off'}" id="btn-bgm" title="背景音樂" aria-label="背景音樂">${uiIcon('bgm', { size: 18 })}</button>
        <button class="icon-btn icon-btn-sq" id="btn-mute" title="全部聲音" aria-label="全部聲音">${uiIcon(save.settings.muted ? 'sound_off' : 'sound_on', { size: 18 })}</button>
        <button class="icon-btn icon-btn-sq" id="btn-tts" title="唸字" aria-label="唸字">${uiIcon(save.settings.tts ? 'tts_on' : 'tts_off', { size: 18 })}</button>
      </div>
    </header>

    <nav class="tabs">
      <button class="tab-btn ui-inline ui-inline-center ${activeTab === 'stages' ? 'active' : ''}" data-tab="stages">${uiIcon('map', { size: 19 })}<span>出擊</span></button>
      <button class="tab-btn ui-inline ui-inline-center ${activeTab === 'pilot' ? 'active' : ''}" data-tab="pilot">
        ${uiIcon('bolt', { size: 19 })}<span>強化</span>
        ${availStat + availTalent > 0 ? `<span class="badge-dot">+${availStat + availTalent}</span>` : ''}
      </button>
      <button class="tab-btn ui-inline ui-inline-center ${activeTab === 'hangar' ? 'active' : ''}" data-tab="hangar">${uiIcon('mecha', { size: 19 })}<span>整備</span></button>
      <button class="tab-btn ui-inline ui-inline-center ${activeTab === 'save' ? 'active' : ''}" data-tab="save">${uiIcon('save', { size: 19 })}<span>存檔</span></button>
    </nav>

    <main id="tab-content"></main>

    <footer class="lobby-footer">
      意見回饋：<a href="mailto:zakk0610@gmail.com">zakk0610@gmail.com</a>
    </footer>
  `;

  document.getElementById('btn-star-help').onclick = () => {
    openStarHelpModal({ mode: 'pvz', focus: 'stage' });
  };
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

function getStageUnlocks() {
  // Non-starter mechas and base cannons are purchased with gold only.
  return [];
}

function renderStagesTab(container) {
  const { lang, difficulty } = save.settings;
  container.innerHTML = `
    <div class="typing-bar">
      <div class="seg-group">
        <span class="seg-label ui-inline" title="輸入語言">${uiIcon('keyboard', { size: 18 })}</span>
        <button class="seg-btn ${lang === 'zh' ? 'active' : ''}" data-lang="zh">ㄅㄆㄇ</button>
        <button class="seg-btn ${lang === 'en' ? 'active' : ''}" data-lang="en">ABC</button>
      </div>
      <div class="seg-group">
        <span class="seg-label ui-inline" title="打字難度">${uiIcon('target', { size: 18 })}</span>
        <button class="seg-btn seg-btn-stars ${difficulty === 'starter' ? 'active' : ''}" data-diff="starter" title="單鍵入門" aria-label="單鍵入門">${uiStars(1, 1, 15)}</button>
        <button class="seg-btn seg-btn-stars ${difficulty === 'combo' ? 'active' : ''}" data-diff="combo" title="短詞練習" aria-label="短詞練習">${uiStars(2, 2, 15)}</button>
        <button class="seg-btn seg-btn-stars ${difficulty === 'word' ? 'active' : ''}" data-diff="word" title="詞語挑戰" aria-label="詞語挑戰">${uiStars(3, 3, 15)}</button>
        <button type="button" class="help-btn help-btn-sm" id="btn-typing-help" title="打字難度說明" aria-label="打字難度說明">?</button>
      </div>
      <div class="seg-group">
        <button type="button" class="seg-btn ui-inline ${save.settings.blindMode ? 'active' : ''}" id="btn-pvz-blind" aria-pressed="${save.settings.blindMode ? 'true' : 'false'}" title="開啟後全程不開觸控鍵盤，獎勵 +25% 並加速狂熱">${uiIcon('blind', { size: 15 })}<span>盲打</span></button>
        <button type="button" class="seg-btn skip-prep-seg ui-inline ${save.settings.skipPrep ? 'active' : ''}" id="btn-skip-prep" aria-pressed="${save.settings.skipPrep ? 'true' : 'false'}" title="開啟後直接開戰，跳過整備倒數">${uiIcon('fast_forward', { size: 15 })}<span>免等待</span></button>
        <button type="button" class="seg-btn ui-inline ${save.settings.cannonCutin !== false ? 'active' : ''}" id="btn-cannon-cutin" aria-pressed="${save.settings.cannonCutin !== false ? 'true' : 'false'}" title="切換大砲 1.5 秒全版大招動畫">${uiIcon('sparkle', { size: 15 })}<span>大招動畫</span></button>
      </div>
    </div>

    <div class="stage-grid">
      ${STAGES.map((st) => {
        const stars = save.stageStars[st.id] || 0;
        const pendingRewards = getStageUnlocks(st.id).filter((r) => !r.unlocked);
        return `
          <div class="stage-card">
            <div>
              <div class="stage-head">
                <span class="stage-title">${st.name}<span class="stage-lane-pill">${st.lanes} 路</span></span>
                <span class="talent-node-actions">
                  <button class="stage-stars ui-inline" type="button" data-star-help title="關卡星數說明" aria-label="關卡星數說明">${uiStars(stars, 3, 15)}</button>
                  <button type="button" class="help-btn help-btn-light help-btn-sm" data-stage-info="${st.id}" aria-label="${st.name}說明">?</button>
                </span>
              </div>
              ${pendingRewards.length > 0 ? `<div class="stage-gift-pill ui-inline">${uiIcon('gift', { size: 14 })}<span>解鎖：${pendingRewards.map((r) => r.name).join('・')}</span></div>` : ''}
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span class="ui-inline" style="font-size:14px;font-weight:900;color:#b45309;">${uiIcon('gold', { size: 15 })}<span>${st.rewardGold}</span></span>
              <button class="btn-primary ui-inline" data-start-stage="${st.id}">${uiIcon('rocket', { size: 16 })}<span>出擊</span></button>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;

  document.getElementById('btn-typing-help').onclick = () => {
    openStarHelpModal({ mode: 'pvz', focus: 'difficulty' });
  };

  const blindBtn = document.getElementById('btn-pvz-blind');
  if (blindBtn) {
    blindBtn.onclick = () => {
      save.settings.blindMode = !save.settings.blindMode;
      if (save.settings.blindMode) save.settings.kbCollapsed = true;
      sound.keyHit(save.settings.blindMode ? 6 : 2);
      saveAndRender();
    };
  }

  const skipPrepSegBtn = document.getElementById('btn-skip-prep');
  if (skipPrepSegBtn) {
    skipPrepSegBtn.onclick = () => {
      save.settings.skipPrep = !save.settings.skipPrep;
      saveAndRender();
    };
  }

  const cutinToggleBtn = document.getElementById('btn-cannon-cutin');
  if (cutinToggleBtn) {
    cutinToggleBtn.onclick = () => {
      save.settings.cannonCutin = save.settings.cannonCutin === false;
      sound.keyHit(save.settings.cannonCutin ? 6 : 2);
      saveAndRender();
    };
  }

  container.querySelectorAll('[data-star-help]').forEach((b) => {
    b.onclick = (e) => {
      e.stopPropagation();
      openStarHelpModal({ mode: 'pvz', focus: 'stage' });
    };
  });

  container.querySelectorAll('[data-stage-info]').forEach((b) => {
    b.onclick = (e) => {
      e.stopPropagation();
      const stageId = Number(b.dataset.stageInfo);
      const st = STAGES.find((s) => s.id === stageId);
      if (!st) return;
      const stars = save.stageStars[st.id] || 0;
      const starStr = '⭐'.repeat(stars) + '☆'.repeat(3 - stars);
      const brief = st.subtitle.split('｜')[0];
      const unlocks = getStageUnlocks(st.id);
      const stageEnemyIds = Array.from(
        new Set((st.waves || []).flatMap((w) => (w.spawns || []).map((sp) => sp.type)))
      );
      const stageYokais = stageEnemyIds
        .map((id) => ENEMY_TYPES[id])
        .filter((e) => e && e.isYokai);
      const items = [
        { label: '🌊 敵軍波次', text: `共 ${st.waves.length} 波敵軍`, state: 'accent' },
        { label: '💰 過關獎勵', text: `${st.rewardGold} 金幣`, state: 'accent' },
        ...unlocks.map((r) => ({
          label: r.unlocked ? '✅ 已解鎖' : '🎁 過關解鎖',
          text: r.name,
          state: r.unlocked ? 'active' : 'locked',
        })),
      ];
      const collapsibleSections = stageYokais.length > 0
        ? [{
          label: '👹 敵軍技能',
          summary: `共 ${stageYokais.length} 種`,
          items: stageYokais.map((yk) => ({
            label: `${yk.name}・${yk.skillName}`,
            text: yk.skillDesc,
            state: 'neutral',
          })),
        }]
        : [];
      showInfoModal({
        title: st.name,
        badge: starStr,
        accent: '#38bdf8',
        summary: brief,
        items,
        collapsibleSections,
      });
    };
  });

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

  container.innerHTML = `
    <div class="panel">
      <div class="panel-header">
        <h3 class="panel-title ui-inline">${uiIcon('pilot', { size: 20 })}<span>機師經驗</span></h3>
        <span style="font-size:13px;color:#cbd5e1;font-weight:800;">${save.exp} / ${nextExp}</span>
      </div>
      <div class="exp-bar-wrap"><div class="exp-bar-fill" style="width:${pct}%"></div></div>
    </div>

    <div class="panel">
      <div class="panel-header">
        <h3 class="panel-title ui-inline">${uiIcon('stats', { size: 20 })}<span>能力・剩餘 <span style="color:#4ade80">${availStat}</span> 點</span></h3>
        <button class="btn-ghost ui-inline" id="btn-reset-stats">${uiIcon('retry', { size: 15 })}<span>重配</span></button>
      </div>
      <div class="stat-grid">
        ${PILOT_STATS.map((st) => {
          const val = save.statPointsSpent[st.id] || 0;
          const statAccent = st.color || '#38bdf8';
          return `
            <div class="stat-card" style="--stat-accent:${statAccent};">
              <span class="stat-card-watermark" aria-hidden="true">${uiIcon(st.icon, { size: 76 })}</span>
              <div class="stat-top">
                <span class="stat-name-wrap">
                  <span class="ui-inline" style="color:${statAccent}">${uiIcon(st.icon, { size: 19 })}<span>${st.name}</span></span>
                  <button type="button" class="help-btn help-btn-sm" data-stat-info="${st.id}" aria-label="${st.name}說明">?</button>
                </span>
                <span class="stat-val">+${val}</span>
              </div>
              <div class="stat-btns">
                <button class="btn-gold btn-sm" data-add-stat="${st.id}" ${availStat <= 0 ? 'disabled style="opacity:0.45;cursor:not-allowed"' : ''}>
                  ＋1
                </button>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>

    <div class="panel">
      <div class="panel-header">
        <h3 class="panel-title ui-inline">${uiIcon('star_burst', { size: 20 })}<span>天賦・剩餘 <span style="color:#facc15">${availTalent}</span> 點</span></h3>
        <button class="btn-ghost ui-inline" id="btn-reset-talents">${uiIcon('retry', { size: 15 })}<span>重配</span></button>
      </div>
      <div class="talent-grid">
        ${TALENT_TREES.map((tree) => {
          const treeHead = splitLeadingIcon(tree.name);
          const bgUrl = getTalentBgUrl(tree.branch);
          const ownedCount = tree.nodes.filter((n) => save.talents.includes(n.id)).length;
          const hasPts = ownedCount > 0;
          const isAwakened = ownedCount >= tree.nodes.length;
          const bgStateCls = isAwakened ? 'is-awakened' : hasPts ? 'is-active' : 'is-idle';
          return `
          <div class="talent-branch talent-branch-${tree.branch} talent-branch-has-bg ${hasPts ? 'has-pts' : ''} ${bgStateCls}" data-branch="${tree.branch}" style="--branch-accent:${tree.color};border-color:${hasPts ? tree.color : '#334155'}">
            ${bgUrl ? `<div class="talent-branch-bg" style="background-image:url('${bgUrl}')"></div>` : ''}
            <div class="talent-branch-head">
              <h4 class="ui-inline" style="color:${tree.color};margin:0;">${treeHead.iconKey ? uiIcon(treeHead.iconKey, { size: 18 }) : ''}<span>${treeHead.text}</span></h4>
            </div>
            ${tree.nodes.map((node, idx) => {
              const unlocked = save.talents.includes(node.id);
              const prevUnlocked = idx === 0 || save.talents.includes(tree.nodes[idx - 1].id);
              const canUnlock = !unlocked && prevUnlocked && availTalent > 0;
              return `
                <div class="talent-node talent-node-row ${unlocked ? 'unlocked' : canUnlock ? 'can-add' : 'locked'}" data-talent="${node.id}">
                  <span class="talent-node-name" style="font-size:15px;font-weight:900;">${node.name}</span>
                  <span class="talent-node-actions">
                    <span class="talent-rank-badge ui-inline">${unlocked ? uiIcon('check', { size: 15 }) : canUnlock ? `${uiIcon('sparkle', { size: 14 })}<span>學習</span>` : uiIcon('lock', { size: 14 })}</span>
                    <button type="button" class="help-btn help-btn-sm" data-talent-info="${node.id}" aria-label="${node.name}說明">?</button>
                  </span>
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
        <div class="panel-header" style="margin-bottom:8px;">
          <span class="panel-title-wrap">
            <h3 class="panel-title ui-inline">${uiIcon('target', { size: 19 })}<span>常按錯的鍵</span></h3>
            <button type="button" class="help-btn help-btn-sm" id="btn-weak-help" aria-label="錯鍵說明">?</button>
          </span>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${weakKeys.map(([code, st]) => {
            const k = CODE_TO_KEY[code];
            const label = k ? `${k.zh} / ${k.en}` : code;
            return `<span class="pill" style="border-color:#f87171;">${label} 錯 ${st.misses} 次</span>`;
          }).join('')}
        </div>
      </div>
    ` : ''}
  `;

  container.querySelectorAll('[data-stat-info]').forEach((b) => {
    b.onclick = (e) => {
      e.stopPropagation();
      const st = PILOT_STATS.find((x) => x.id === b.dataset.statInfo);
      if (!st) return;
      const val = save.statPointsSpent[st.id] || 0;
      showInfoModal({
        title: `${st.icon} ${st.name}`,
        badge: `目前 +${val}`,
        accent: '#38bdf8',
        summary: st.desc,
      });
    };
  });

  container.querySelectorAll('[data-talent-info]').forEach((b) => {
    b.onclick = (e) => {
      e.stopPropagation();
      const id = b.dataset.talentInfo;
      let targetTree = null;
      let targetNode = null;
      let targetIdx = 0;
      for (const tree of TALENT_TREES) {
        const idx = tree.nodes.findIndex((n) => n.id === id);
        if (idx >= 0) {
          targetTree = tree;
          targetNode = tree.nodes[idx];
          targetIdx = idx;
          break;
        }
      }
      if (!targetTree || !targetNode) return;
      const unlocked = save.talents.includes(targetNode.id);
      const prevNode = targetIdx > 0 ? targetTree.nodes[targetIdx - 1] : null;
      const prevUnlocked = !prevNode || save.talents.includes(prevNode.id);
      let note = '';
      if (unlocked) {
        note = '✅ 已學會此天賦！';
      } else if (!prevUnlocked) {
        note = `🔒 需先學會上一個天賦「${prevNode.name}」。`;
      } else if (availTalent <= 0) {
        note = '機師升級就能拿到更多天賦點數。';
      }
      showInfoModal({
        title: targetNode.name,
        badge: `${targetTree.name}・${unlocked ? '已學會' : prevUnlocked ? '可學習' : '未解鎖'}`,
        accent: targetTree.color,
        summary: targetNode.desc,
        note,
      });
    };
  });

  const weakHelpBtn = document.getElementById('btn-weak-help');
  if (weakHelpBtn) {
    weakHelpBtn.onclick = () => {
      showInfoModal({
        title: '🎯 常按錯的鍵',
        accent: '#f87171',
        summary: '戰鬥中按錯次數最多的按鍵會記在這裡，多練幾次就會越來越準！',
      });
    };
  }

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
        <h3 class="panel-title ui-inline">${uiIcon('fortress', { size: 20 })}<span>基地大砲</span></h3>
      </div>
      <div class="turret-grid">
        ${BASE_TURRETS.map((t) => {
          const unlocked = isTurretUnlocked(save, t.id);
          const selected = save.selectedTurret === t.id;
          const tLv = save.turretLevels?.[t.id] || 1;
          const tCost = getTurretUpgradeCost(tLv);
          const tMaxed = tLv >= 10;
          const previewUrl = getTurretSpriteUrl(t.id);
          return `
            <div class="turret-card ${selected ? 'selected' : ''} ${unlocked ? '' : 'locked-card'}" data-turret="${unlocked ? t.id : ''}" style="--turret-accent:${t.color};">
              <div class="turret-card-head">
                <div class="turret-preview-bay" data-turret-preview="${t.id}">
                  ${previewUrl
                    ? `<img class="turret-preview-img" src="${previewUrl}" alt="${t.name}" />`
                    : uiIcon(t.icon, { size: 28 })
                  }
                  <button type="button" class="hangar-zoom-btn turret-zoom-btn" data-turret-preview-btn="${t.id}" aria-label="放大欣賞${t.name}" title="放大欣賞">
                    ${uiIcon('zoom', { size: 12 })}
                  </button>
                </div>
                <div class="turret-card-main">
                  <div class="turret-card-title-row">
                    <span class="turret-card-name" style="color:${t.color};">${t.name}</span>
                    <button type="button" class="help-btn help-btn-sm" data-turret-info="${t.id}" aria-label="${t.name}說明">?</button>
                  </div>
                  <div class="turret-card-badges">
                    ${unlocked
                      ? `<span class="hangar-lv-pill" style="background:${t.color};">${tLv} 級</span>`
                      : `<span class="ui-inline" aria-label="未解鎖">${uiIcon('lock', { size: 15 })}</span>`
                    }
                    ${selected ? `<span class="ui-inline" aria-label="使用中">${uiIcon('check', { size: 16 })}</span>` : ''}
                  </div>
                </div>
              </div>
              ${unlocked ? `
                <div class="unlock-row" style="margin-top:8px;">
                  <span class="unlock-cond">威力 +${(tLv - 1) * 12}%</span>
                  ${tMaxed
                    ? `<span class="ach-status-done ui-inline">${uiIcon('crown', { size: 14 })}<span>滿級</span></span>`
                    : `<button class="btn-gold btn-sm ui-inline" data-upgrade-turret="${t.id}" ${save.gold < tCost ? 'disabled style="opacity:0.45;cursor:not-allowed"' : ''}>${uiIcon('upgrade', { size: 13 })}${uiIcon('gold', { size: 13 })}<span>${tCost}</span></button>`
                  }
                </div>
              ` : `
                <div class="unlock-row" style="margin-top:8px;">
                  <button class="btn-gold btn-sm ui-inline" style="width:100%;justify-content:center;" data-unlock-turret="${t.id}" ${save.gold < t.unlockGold ? 'disabled style="opacity:0.45;cursor:not-allowed"' : ''}>
                    ${uiIcon('gold', { size: 14 })}<span>${t.unlockGold} 購買</span>
                  </button>
                </div>
              `}
            </div>
          `;
        }).join('')}
      </div>
    </div>

    <div class="panel">
      <div class="panel-header">
        <h3 class="panel-title ui-inline">${uiIcon('swords', { size: 20 })}<span>出戰陣容</span></h3>
        <span style="font-size:14px;color:#bae6fd;font-weight:800;">${save.deck.length}/5</span>
      </div>
      <div class="hangar-grid">
        ${MECHA_UNITS.map((u) => {
          const unlocked = isUnitUnlocked(save, u.id);
          const lv = save.unitLevels[u.id] || 1;
          const evo = getEvolutionStage(lv);
          const evoTitle = u.evolutions[evo].title;
          const upCost = getUnitUpgradeCost(lv, u);
          const buyCost = getUnitUnlockCost(save, u);
          const inDeck = save.deck.includes(u.id);
          const form = getActiveMechaForm(u.id, save.unitForms, lv);
          const switchable = isSwitchableMecha(u.id);
          const canSwitch = canSwitchMechaForm(u.id, lv);
          const formSpec = getMechaFormSpec(u.id);
          const effPreview = resolveEffectiveMechaStats(u, { level: lv, form, lvStep: 0.16 });
          const guardPct = Math.round((effPreview.guardChance ?? 0) * 100);
          const highGuard = guardPct >= 40;
          const spriteUrl = getMechaSpriteUrl(u.id, evo, form);
          const unlockAltLabel = formSpec?.defaultForm === 'beast' ? '人型' : '獸型';
          const formControlHtml = switchable
            ? (unlocked && canSwitch
              ? `<button type="button" class="form-toggle-pill ${form === 'beast' ? 'is-beast' : 'is-humanoid'}" data-toggle-form="${u.id}" title="切換人型或獸型">
                  <span class="${form === 'humanoid' ? 'is-active' : ''}">🤖 人型</span>
                  <span class="form-toggle-sep">/</span>
                  <span class="${form === 'beast' ? 'is-active' : ''}">🐾 獸型</span>
                </button>`
              : `<span class="form-track-pill is-locked" title="${FORM_UNLOCK_LEVEL} 級解鎖${unlockAltLabel}">🔒 ${FORM_UNLOCK_LEVEL} 級解鎖${unlockAltLabel}</span>`)
            : `<span class="form-track-pill ${formSpec?.track === 'native_beast' ? 'is-native-beast' : 'is-pure-humanoid'}">${formSpec?.track === 'native_beast' ? '🐾 原生獸型' : '🤖 人型'}</span>`;
          return `
            <div class="unit-card-hangar ${inDeck ? 'in-deck' : ''} ${unlocked ? '' : 'locked-unit'}" style="--unit-accent:${u.color};">
              <div class="hangar-card-head">
                <div class="hangar-bay ${evo >= 2 ? 'evo-max' : evo >= 1 ? 'evo-mid' : ''}" data-unit-preview="${u.id}">
                  <img class="hangar-sprite" src="${spriteUrl}" alt="${evoTitle}" />
                  <button type="button" class="hangar-zoom-btn" data-unit-preview-btn="${u.id}" aria-label="放大欣賞${evoTitle}" title="放大欣賞">
                    ${uiIcon('zoom', { size: 13 })}
                  </button>
                </div>
                <div style="flex:1;min-width:0;">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                    <span class="hangar-unit-title">${evoTitle}</span>
                    <span class="talent-node-actions">
                      ${unlocked
                        ? `<span class="hangar-lv-pill" style="background:${u.color};">${lv} 級</span>`
                        : `<span class="ui-inline">${uiIcon('lock', { size: 16 })}</span>`
                      }
                      <button type="button" class="help-btn help-btn-sm" data-unit-info="${u.id}" aria-label="${evoTitle}說明">?</button>
                    </span>
                  </div>
                  <div class="hangar-role-row">
                    ${formControlHtml}
                  </div>
                  <div class="hangar-unit-stats">
                    <span class="ui-stat-chip" title="出擊能量">${uiIcon('bolt', { size: 14 })}<span>${u.cost}</span></span>
                    <span class="ui-stat-chip" title="血量">${uiIcon('heart', { size: 14 })}<span>${effPreview.maxHp}</span></span>
                    <span class="ui-stat-chip" title="攻擊力">${uiIcon('sword', { size: 14 })}<span>${effPreview.atk}</span></span>
                    <span class="ui-stat-chip ui-stat-chip-guard ${highGuard ? 'is-high' : 'is-low'}" title="格擋機率" aria-label="格擋機率 ${guardPct}%">${uiIcon('shield', { size: 14 })}<span>${guardPct}%</span></span>
                  </div>
                </div>
              </div>
              ${unlocked ? `
                <div style="display:flex;gap:8px;margin-top:2px;">
                  ${lv >= MAX_UNIT_LEVEL
                    ? `<button class="btn-gold ui-inline ui-inline-center" style="flex:1;opacity:0.55;cursor:not-allowed;" disabled>${uiIcon('check', { size: 15 })}<span>已滿級</span></button>`
                    : `<button class="btn-gold ui-inline ui-inline-center" style="flex:1;" data-upgrade="${u.id}" ${save.gold < upCost ? 'disabled style="opacity:0.45;cursor:not-allowed"' : ''}>
                        ${uiIcon('upgrade', { size: 15 })}${uiIcon('gold', { size: 15 })}<span>${upCost}</span>
                      </button>`
                  }
                  <button class="btn-ghost ui-inline ui-inline-center" data-toggle-deck="${u.id}" style="background:${inDeck ? '#2563eb' : '#334155'};border-color:${inDeck ? '#93c5fd' : '#475569'};color:#fff;">
                    ${inDeck ? `${uiIcon('check', { size: 15 })}<span>已上場</span>` : '<span>上場</span>'}
                  </button>
                </div>
              ` : `
                <div style="display:flex;gap:8px;margin-top:2px;">
                  <button class="btn-gold ui-inline ui-inline-center" data-unlock-unit="${u.id}" ${save.gold < buyCost ? 'disabled' : ''} style="flex:1;${save.gold < buyCost ? 'opacity:0.45;cursor:not-allowed;' : ''}">
                    ${uiIcon('gold', { size: 15 })}<span>${buyCost} 購買</span>
                  </button>
                </div>
              `}
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;

  container.querySelectorAll('[data-turret-preview]').forEach((el) => {
    el.onclick = (e) => {
      e.stopPropagation();
      const t = BASE_TURRETS.find((x) => x.id === el.dataset.turretPreview);
      if (!t) return;
      const unlocked = isTurretUnlocked(save, t.id);
      const tLv = save.turretLevels?.[t.id] || 1;
      showTurretPreviewModal({ turret: t, level: tLv, unlocked, spriteUrl: getTurretSpriteUrl(t.id) });
    };
  });

  container.querySelectorAll('[data-unit-preview]').forEach((el) => {
    el.onclick = (e) => {
      e.stopPropagation();
      const u = MECHA_UNITS.find((x) => x.id === el.dataset.unitPreview);
      if (!u) return;
      const unlocked = isUnitUnlocked(save, u.id);
      const lv = save.unitLevels[u.id] || 1;
      const form = getActiveMechaForm(u.id, save.unitForms, lv);
      showMechaPreviewModal({ unit: u, level: lv, form, unlocked, getSpriteUrl: getMechaSpriteUrl });
    };
  });

  container.querySelectorAll('[data-turret-info]').forEach((b) => {
    b.onclick = (e) => {
      e.stopPropagation();
      const t = BASE_TURRETS.find((x) => x.id === b.dataset.turretInfo);
      if (!t) return;
      const unlocked = isTurretUnlocked(save, t.id);
      const selected = save.selectedTurret === t.id;
      const tLv = save.turretLevels?.[t.id] || 1;
      showInfoModal({
        title: `${t.icon} ${t.name}`,
        badge: selected ? `✅ 使用中・${tLv} 級` : unlocked ? `${tLv} 級` : '🔒 未解鎖',
        accent: t.color,
        summary: t.desc,
        items: [
          { label: '⚡ 充能方式', text: '連續打對字就能集滿，連擊越高越快！', state: 'accent' },
          { label: '💥 目前威力', text: `${Math.round(t.baseDmg * (1 + (tLv - 1) * 0.12))}（升級會更痛、集能更快）`, state: 'accent' },
        ],
        note: unlocked ? '' : `${t.unlockGold} 金幣購買解鎖`,
      });
    };
  });

  container.querySelectorAll('[data-unit-info]').forEach((b) => {
    b.onclick = (e) => {
      e.stopPropagation();
      const u = MECHA_UNITS.find((x) => x.id === b.dataset.unitInfo);
      if (!u) return;
      const unlocked = isUnitUnlocked(save, u.id);
      const lv = save.unitLevels[u.id] || 1;
      const evo = getEvolutionStage(lv);
      const evoTitle = u.evolutions[evo].title;
      const buyCost = getUnitUnlockCost(save, u);
      const form = getActiveMechaForm(u.id, save.unitForms, lv);
      const formSpec = getMechaFormSpec(u.id);
      const formDetail = getFormDetail(u.id, form);
      const starRows = getStarRows(u.id, form);
      const eff = resolveEffectiveMechaStats(u, { level: lv, form, lvStep: 0.16 });
      const defVal = eff.def;
      const guardPct = Math.round(eff.guardChance * 100);
      const trackLabel = TRACK_LABELS[formSpec?.track] || '人型';
      const switchable = isSwitchableMecha(u.id);
      const modalItems = [
        { label: `🛡️ ${formDetail?.label || trackLabel}`, text: `防禦 ${defVal}｜格擋 ${guardPct}%`, state: 'accent' },
      ];
      if (formDetail?.passive) {
        modalItems.push({
          label: `✨ 被動・${formDetail.passive.name}`,
          text: formDetail.passive.desc,
          state: lv >= FORM_UNLOCK_LEVEL || formSpec?.track === 'switchable_humanoid' ? 'active' : 'locked',
        });
      }
      modalItems.push(
        ...u.evolutions.slice(1).map((ev, i) => {
          const idx = i + 1;
          return {
            label: `${evo >= idx ? '✅' : '🔒'} ${ev.lv} 級進化`,
            text: ev.title,
            state: evo >= idx ? 'active' : 'locked',
          };
        }),
      );
      showInfoModal({
        title: evoTitle,
        badge: `${trackLabel}・${unlocked ? `${lv} 級` : '未解鎖'}`,
        accent: u.color,
        summary: u.desc,
        starRows,
        items: modalItems,
        note: unlocked
          ? (switchable && lv < FORM_UNLOCK_LEVEL ? `升到 ${FORM_UNLOCK_LEVEL} 級解鎖形態切換` : '')
          : `${buyCost} 金幣解鎖`,
      });
    };
  });

  container.querySelectorAll('[data-toggle-form]').forEach((b) => {
    b.onclick = (e) => {
      e.stopPropagation();
      if (toggleUnitForm(save, b.dataset.toggleForm)) {
        sound.keyHit(5);
        saveAndRender();
      }
    };
  });

  container.querySelectorAll('[data-turret]').forEach((el) => {
    if (!el.dataset.turret) return;
    el.onclick = () => {
      save.selectedTurret = el.dataset.turret;
      sound.keyHit(4);
      saveAndRender();
    };
  });

  container.querySelectorAll('[data-upgrade-turret]').forEach((b) => {
    b.onclick = (e) => {
      e.stopPropagation();
      if (upgradeTurretLevel(save, b.dataset.upgradeTurret)) {
        sound.summon(true);
        saveAndRender();
      }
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
      if (lv >= MAX_UNIT_LEVEL) return;
      const cost = getUnitUpgradeCost(lv, id);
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
  const parsedNotice = saveNotice ? splitLeadingIcon(saveNotice) : null;
  container.innerHTML = `
    <div class="panel">
      <div class="panel-header" style="margin-bottom:10px;">
        <span class="panel-title-wrap">
          <h3 class="panel-title ui-inline">${uiIcon('save', { size: 20 })}<span>存檔代碼</span></h3>
          <button type="button" class="help-btn help-btn-sm" id="btn-save-help" aria-label="存檔說明">?</button>
        </span>
      </div>
      <div style="margin-bottom:10px;">
        <div class="ui-inline" style="font-size:13px;font-weight:800;margin-bottom:4px;">${uiIcon('export_up', { size: 15 })}<span>匯出</span></div>
        <textarea class="save-box" id="export-box" readonly>${code}</textarea>
        <button class="btn-primary ui-inline" id="btn-copy-save" style="margin-top:6px;">${uiIcon('copy', { size: 16 })}<span>複製</span></button>
      </div>
      <hr style="border-color:#334155;margin:14px 0;" />
      <div>
        <div class="ui-inline" style="font-size:13px;font-weight:800;margin-bottom:4px;">${uiIcon('import_down', { size: 15 })}<span>匯入</span></div>
        <textarea class="save-box" id="import-box" placeholder="貼上存檔代碼"></textarea>
        <button class="btn-gold ui-inline" id="btn-import-save" style="margin-top:6px;">${uiIcon('check', { size: 16 })}<span>匯入</span></button>
      </div>
      ${parsedNotice ? `<div class="save-notice ui-inline">${parsedNotice.iconKey ? uiIcon(parsedNotice.iconKey, { size: 15 }) : ''}<span>${parsedNotice.text}</span></div>` : ''}
    </div>

    <div class="panel panel-danger">
      <div class="panel-header" style="margin-bottom:0;">
        <h3 class="panel-title danger-title ui-inline">${uiIcon('warn', { size: 20 })}<span>清空進度</span></h3>
        <button class="btn-danger ui-inline" id="btn-reset-save">${uiIcon('trash', { size: 16 })}<span>重新開始</span></button>
      </div>
    </div>
  `;

  document.getElementById('btn-save-help').onclick = () => {
    showInfoModal({
      title: '💾 存檔說明',
      accent: '#38bdf8',
      summary: '這台裝置會自動保存遊戲進度，不用每次手動存檔。',
      items: [
        { label: '跨裝置接續遊玩', text: '先按「複製」保存代碼，再到新裝置貼上並按「匯入」就能接續遊玩。', state: 'accent' },
      ],
    });
  };

  document.getElementById('btn-copy-save').onclick = () => {
    const box = document.getElementById('export-box');
    box.select();
    navigator.clipboard?.writeText(box.value).catch(() => {});
    saveNotice = '✅ 已複製存檔代碼！';
    renderHome();
  };

  document.getElementById('btn-import-save').onclick = () => {
    const raw = document.getElementById('import-box').value;
    try {
      save = importSaveCode(raw);
      sound.setMuted(save.settings.muted);
      sound.setBgmEnabled(save.settings.bgm);
      sound.ttsEnabled = save.settings.tts;
      saveNotice = '✅ 存檔匯入成功！';
      renderHome();
    } catch (err) {
      saveNotice = '⚠️ 匯入失敗：' + err.message;
      renderHome();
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
      <h2 id="reset-modal-title" class="ui-inline ui-inline-center" style="color:#f87171;">${uiIcon('warn', { size: 22 })}<span>要重新開始嗎？</span></h2>
      <p class="modal-desc">等級、金幣、機甲與關卡都會清空，建議先複製存檔代碼備份。</p>
      <div class="modal-actions">
        <button class="btn-ghost" id="btn-cancel-reset">取消</button>
        <button class="btn-danger ui-inline" id="btn-confirm-reset">${uiIcon('trash', { size: 16 })}<span>確定重新開始</span></button>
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
    saveNotice = '✅ 已重新開始遊戲';
    renderHome();
  };

  document.body.appendChild(modal);
  window.addEventListener('keydown', onKeyDown);
}

// ============================================================
// BATTLE SCREEN (v4.0 PvZ Multi-Lane + iPad/Desktop Responsive)
// ============================================================
function startBattle(stage) {
  closeInfoModal();
  closeMechaPreviewModal();
  closeStarHelpModal();
  if (activeRenderer) {
    activeRenderer.destroy();
    activeRenderer = null;
  }

  document.body.classList.add('in-battle');
  delete document.body.dataset.lobbyTab;
  const kbCollapsed = save.settings.kbCollapsed !== false;

  appEl.innerHTML = `
    <div class="battle-shell ${kbCollapsed ? 'kb-collapsed' : ''}" id="battle-shell">
      <div class="pvz-topbar">
        <div class="pvz-top-left">
          <button class="icon-btn icon-btn-sq" id="btn-exit-battle" title="離開" aria-label="離開">${uiIcon('back', { size: 17 })}</button>
          <div class="energy-box ui-inline ui-inline-center" id="hud-energy">${uiIcon('bolt', { size: 16 })}<span id="hud-energy-val">${stage.startEnergy || 120}</span></div>
        </div>

        <div class="battle-cards" id="battle-cards"></div>

        <div class="pvz-top-right">
          <button type="button" class="skip-prep-btn ui-inline ${save.settings.skipPrep ? 'active' : ''}" id="btn-battle-skip-prep" aria-pressed="${save.settings.skipPrep ? 'true' : 'false'}" title="開啟後直接開戰，跳過整備倒數">${uiIcon('fast_forward', { size: 15 })}<span>免等待</span></button>
          <button class="shovel-btn ui-inline" id="btn-shovel" title="回收退還能量">${uiIcon('wrench', { size: 15 })}<span>回收</span></button>
          <span class="wave-pill ui-inline" id="hud-wave">${uiIcon('wave', { size: 15 })}<span id="hud-wave-val">1/${stage.waves.length}</span></span>
          <button class="icon-btn icon-btn-sq ${save.settings.bgm ? '' : 'is-off'}" id="btn-battle-bgm" title="背景音樂" aria-label="背景音樂">${uiIcon('bgm', { size: 17 })}</button>
          <button class="icon-btn icon-btn-sq ${kbCollapsed ? 'is-off' : ''}" id="btn-toggle-kb" title="觸控鍵盤" aria-label="觸控鍵盤">${uiIcon('keyboard', { size: 17 })}</button>
        </div>
      </div>

      <div class="canvas-wrap">
        <canvas id="battle-canvas"></canvas>
      </div>

      <div class="pvz-bottombar">
        <div class="pvz-bot-left">
          <span class="pill pill-lv ui-inline" id="hud-combo">${uiIcon('flame', { size: 15 })}<span id="hud-combo-val">0</span></span>
          <span class="pill pill-star ui-inline" id="hud-sweepers" title="每路清道輪">${uiIcon('wheel', { size: 15 })}<span id="hud-sweepers-val">${stage.lanes}</span></span>
        </div>

        <div class="pvz-bot-center" id="pvz-center-slot">
          <button class="prep-action-btn auto-place ui-inline" id="btn-auto-place">${uiIcon('sparkle', { size: 16 })}<span>推薦排陣</span></button>
          <button class="prep-action-btn start-wave ui-inline" id="btn-start-wave">${uiIcon('rocket', { size: 16 })}<span>馬上開戰</span></button>
        </div>

        <div class="pvz-bot-right">
          <button class="cannon-btn ui-inline" id="btn-cannon"><span id="btn-cannon-icon" class="ui-inline">${uiIcon('boom', { size: 16 })}</span><span id="btn-cannon-val">0%</span></button>
        </div>
      </div>

      <div class="keyboard-wrap" id="virtual-keyboard"></div>
    </div>
  `;

  const shellEl = document.getElementById('battle-shell');
  const canvas = document.getElementById('battle-canvas');
  const cardsEl = document.getElementById('battle-cards');
  const kbEl = document.getElementById('virtual-keyboard');
  const energyEl = document.getElementById('hud-energy');
  const energyValEl = document.getElementById('hud-energy-val');
  const waveValEl = document.getElementById('hud-wave-val');
  const comboValEl = document.getElementById('hud-combo-val');
  const sweepersValEl = document.getElementById('hud-sweepers-val');
  const centerSlotEl = document.getElementById('pvz-center-slot');
  const shovelBtn = document.getElementById('btn-shovel');
  const skipPrepBtn = document.getElementById('btn-battle-skip-prep');
  const cannonBtn = document.getElementById('btn-cannon');
  const cannonIconEl = document.getElementById('btn-cannon-icon');
  const cannonValEl = document.getElementById('btn-cannon-val');
  const kbToggleBtn = document.getElementById('btn-toggle-kb');

  const renderer = new BattleRenderer(canvas);
  activeRenderer = renderer;

  virtualKb = new VirtualKeyboardUI(kbEl, (code) => {
    if (activeBattle) activeBattle.handleKeyCode(code);
  });

  let cardRefs = null;
  let lastEnergyStr = '';
  let lastComboStr = '';
  let lastWaveStr = '';
  let lastSweeperStr = '';
  let lastCannonTurretId = '';
  let lastCannonLabel = '';
  let lastCenterSig = '';
  let lastSkipPrep = Boolean(save.settings.skipPrep);

  const initCardRefs = (cards) => {
    cardsEl.innerHTML = '';
    cardRefs = cards.map((c, idx) => {
      const evoTitle = c.def.evolutions[c.evoStage]?.title || c.def.name;
      const spriteUrl = getMechaSpriteUrl(c.def.id, c.evoStage, c.form);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'b-card';
      btn.dataset.cardIdx = String(idx);
      btn.title = evoTitle;
      btn.innerHTML = `
        <div class="cd-wave-mask" style="transform:scaleY(0)"></div>
        <img class="b-card-thumb" src="${spriteUrl}" alt="${evoTitle}" />
        <div class="b-card-info">
          <span class="b-card-name">${evoTitle}</span>
          <span class="b-card-cost ui-inline" style="color:${c.def.color};gap:2px;">${uiIcon('bolt', { size: 12 })}<span>${c.cost}</span></span>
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
      };
    });
  };

  const renderCenterSlot = (hud) => {
    if (hud.phase === 'prep') {
      const sig = 'prep';
      if (sig === lastCenterSig) return;
      lastCenterSig = sig;
      centerSlotEl.innerHTML = `
        <button class="prep-action-btn auto-place ui-inline" id="btn-auto-place">${uiIcon('sparkle', { size: 16 })}<span>推薦排陣</span></button>
        <button class="prep-action-btn start-wave ui-inline" id="btn-start-wave">${uiIcon('rocket', { size: 16 })}<span>馬上開戰</span></button>
      `;
      const autoBtn = centerSlotEl.querySelector('#btn-auto-place');
      const startBtn = centerSlotEl.querySelector('#btn-start-wave');
      autoBtn.onclick = () => {
        if (activeBattle) activeBattle.autoPlaceRecommended();
        autoBtn.blur();
      };
      startBtn.onclick = () => {
        if (activeBattle) activeBattle.startWaveNow(true);
        startBtn.blur();
      };
      return;
    }

    // Combat phase: fixed high-contrast central typing dock with next-word preview + quick-build button
    const p = hud.activePrompt;
    const np = hud.nextPrompt;
    const isOverheated = (hud.overheatTimer || 0) > 0;
    const keySig = p ? `${p.wordLabel || ''}:${p.progress}:${p.keys.map((k) => k.label).join('')}` : 'idle';
    const nextSig = np ? `${np.wordLabel || ''}:${np.keys.map((k) => k.label).join('')}` : 'none';
    const buildSig = hud.canQuickBuild ? `b:${hud.quickBuildName}` : 'b:0';
    const focusSig = hud.isManualFocus ? `f:${hud.focusLane}` : 'f:auto';
    const sig = `combat:${keySig}:${nextSig}:${isOverheated ? 1 : 0}:${hud.enlargeHint ? 1 : 0}:${hud.isBossCharging ? 1 : 0}:${focusSig}:${buildSig}`;
    if (sig === lastCenterSig) return;
    lastCenterSig = sig;

    const heatCls = isOverheated ? ' is-overheated' : '';
    let dockHtml = `<div class="typing-dock${heatCls}"><span class="typing-idle ui-inline">${uiIcon('keyboard', { size: 17 })}<span>打字攻擊！</span></span></div>`;
    if (p) {
      const keysHtml = p.keys
        .map((k, idx) => {
          const isDone = idx < p.progress;
          const isNext = idx === p.progress;
          const cls = isDone ? 'done' : isNext ? (hud.enlargeHint ? 'next wrong-hint' : 'next') : '';
          return `<span class="target-key-pill ${cls}">${k.label}</span>`;
        })
        .join('');
      const wordHtml = p.wordLabel ? `<span class="target-word">${p.wordLabel}</span>` : '';
      const focusHtml = hud.isManualFocus
        ? `<button type="button" class="focus-lane-pill ui-inline" id="btn-clear-focus" title="回到自動追擊">${uiIcon('target', { size: 14 })}<span>第${hud.focusLane + 1}路 ✕</span></button>`
        : '';
      const nextPreviewText = np ? (np.wordLabel || np.keys.map((k) => k.label).join('')) : '';
      const nextHtml = nextPreviewText
        ? `<span class="typing-next" title="下一題">➜ ${nextPreviewText}</span>`
        : '';
      const leadIconHtml = isOverheated
        ? `<span class="typing-lead-icon ui-inline" aria-hidden="true">${uiIcon('eye', { size: 20 })}</span>`
        : hud.isBossCharging
          ? `<span class="typing-lead-icon ui-inline" aria-hidden="true">${uiIcon('boom', { size: 20 })}</span>`
          : hud.isManualFocus
            ? ''
            : `<span class="typing-lead-icon ui-inline" aria-hidden="true">${uiIcon('target', { size: 20 })}</span>`;
      const alertCls = hud.isBossCharging ? ' boss-alert' : '';
      dockHtml = `
        <div class="typing-dock${alertCls}${heatCls}">
          ${focusHtml}
          ${leadIconHtml}
          <div class="typing-current">${wordHtml}<span class="typing-keys">${keysHtml}</span></div>
          ${nextHtml}
        </div>
      `;
    }

    const buildHtml = hud.canQuickBuild
      ? `<button class="quick-build-btn ui-inline" id="btn-quick-build" title="按 Enter 或點此快速蓋機甲">${uiIcon('sparkle', { size: 15 })}<span>蓋${hud.quickBuildName}</span></button>`
      : '';
    centerSlotEl.innerHTML = `${dockHtml}${buildHtml}`;

    const clearFocusBtn = centerSlotEl.querySelector('#btn-clear-focus');
    if (clearFocusBtn) {
      clearFocusBtn.onclick = () => {
        if (activeBattle) activeBattle.setFocusLane(null);
        clearFocusBtn.blur();
      };
    }

    const qbBtn = centerSlotEl.querySelector('#btn-quick-build');
    if (qbBtn) {
      qbBtn.onclick = () => {
        if (activeBattle) activeBattle.autoPlaceRecommended();
        qbBtn.blur();
      };
    }
  };

  let lastEnergyVal = stage.startEnergy || 120;
  let energyPopTimer = null;

  activeBattle = new BattleEngine(stage, save, renderer, {
    onExpGain: (amt) => {
      addPilotExp(save, amt);
    },
    onKeyFeedback: (code, isHit) => {
      if (virtualKb && !save.settings.kbCollapsed) virtualKb.flashKey(code, isHit);
    },
    onHudUpdate: (hud) => {
      const energyStr = String(hud.energy);
      if (energyStr !== lastEnergyStr) {
        energyValEl.textContent = energyStr;
        if (hud.energy > lastEnergyVal) {
          energyEl.classList.add('energy-pop');
          if (energyPopTimer) clearTimeout(energyPopTimer);
          energyPopTimer = setTimeout(() => energyEl.classList.remove('energy-pop'), 180);
        }
        lastEnergyVal = hud.energy;
        lastEnergyStr = energyStr;
      }
      const comboStr = String(hud.combo);
      if (comboStr !== lastComboStr) {
        comboValEl.textContent = comboStr;
        lastComboStr = comboStr;
      }
      const waveStr = `${hud.waveIndex + 1}/${hud.totalWaves}`;
      if (waveStr !== lastWaveStr) {
        waveValEl.textContent = waveStr;
        lastWaveStr = waveStr;
      }
      const sweeperStr = String(hud.intactSweepers);
      if (sweeperStr !== lastSweeperStr) {
        sweepersValEl.textContent = sweeperStr;
        lastSweeperStr = sweeperStr;
      }

      shovelBtn.classList.toggle('active', hud.shovelMode);
      if (hud.skipPrep !== undefined) {
        const nextSkipPrep = Boolean(hud.skipPrep);
        if (nextSkipPrep !== lastSkipPrep) {
          lastSkipPrep = nextSkipPrep;
          skipPrepBtn.classList.toggle('active', nextSkipPrep);
          skipPrepBtn.setAttribute('aria-pressed', nextSkipPrep ? 'true' : 'false');
        }
      }

      if (!hud.turretDef) {
        cannonBtn.hidden = true;
      } else {
        cannonBtn.hidden = false;
        if (hud.turretDef.id !== lastCannonTurretId) {
          cannonIconEl.innerHTML = uiIcon(hud.turretDef.icon, { size: 16 });
          lastCannonTurretId = hud.turretDef.id;
        }
        const pct = Math.floor(hud.cannonRatio * 100);
        const cannonLabel = hud.cannonReady ? `${hud.turretDef.name}！` : `${pct}%`;
        if (cannonLabel !== lastCannonLabel) {
          cannonValEl.textContent = cannonLabel;
          lastCannonLabel = cannonLabel;
        }
        cannonBtn.classList.toggle('ready', hud.cannonReady);
      }

      if (!cardRefs || cardRefs.length !== hud.cards.length) {
        initCardRefs(hud.cards);
      }

      hud.cards.forEach((c, idx) => {
        const ref = cardRefs[idx];
        const isCooling = c.cooldown > 0;
        ref.root.classList.toggle('cooling', isCooling);
        ref.root.classList.toggle('affordable', !isCooling && c.canAfford);
        ref.root.classList.toggle('selected', c.selected);
        ref.cdMask.style.transform = `scaleY(${isCooling ? c.cdRatio.toFixed(3) : 0})`;
      });

      renderCenterSlot(hud);

      if (virtualKb && !save.settings.kbCollapsed) {
        virtualKb.updateHighlights({
          primaryCode: hud.primaryCode,
          candidateCodes: hud.candidateCodes,
          cannonReady: hud.cannonReady,
          lang: save.settings.lang,
          enlargeHint: hud.enlargeHint,
          overheated: hud.overheatTimer > 0,
        });
      }
    },
    onBattleEnd: (res) => {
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

  // Pointer / Touch grid interaction for Desktop & iPad
  const eventToGridCell = (e) => {
    if (!activeBattle || !activeRenderer) return null;
    const rect = canvas.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    return activeRenderer.pointToCell(cx, cy, activeBattle.lanes, activeBattle.cols);
  };

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    sound.unlockAudio();
    if (!activeBattle || !activeRenderer) return;
    const rect = canvas.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    const coord = activeRenderer.pointToGridCoord(cx, cy, activeBattle.lanes, activeBattle.cols);
    if (activeBattle.tryClickAirdrop(coord.gx, coord.gy)) {
      return;
    }
    const cell = activeRenderer.pointToCell(cx, cy, activeBattle.lanes, activeBattle.cols);
    if (cell) {
      activeBattle.handleGridClick(cell.lane, cell.col);
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const cell = eventToGridCell(e);
    if (activeBattle) activeBattle.setHoverCell(cell);
  });
  canvas.addEventListener('pointerleave', () => {
    if (activeBattle) activeBattle.setHoverCell(null);
  });

  skipPrepBtn.onclick = () => {
    save.settings.skipPrep = !save.settings.skipPrep;
    const enabled = Boolean(save.settings.skipPrep);
    lastSkipPrep = enabled;
    skipPrepBtn.classList.toggle('active', enabled);
    skipPrepBtn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
    skipPrepBtn.blur();
    persistSave(save);
    if (activeBattle && typeof activeBattle.setSkipPrep === 'function') {
      activeBattle.setSkipPrep(enabled);
    }
  };
  shovelBtn.onclick = () => {
    if (activeBattle) activeBattle.toggleShovel();
    shovelBtn.blur();
  };
  cannonBtn.onclick = () => {
    if (activeBattle) activeBattle.fireBaseCannon();
    cannonBtn.blur();
  };
  kbToggleBtn.onclick = () => {
    save.settings.kbCollapsed = !save.settings.kbCollapsed;
    shellEl.classList.toggle('kb-collapsed', save.settings.kbCollapsed);
    kbToggleBtn.classList.toggle('is-off', save.settings.kbCollapsed);
    kbToggleBtn.blur();
    persistSave(save);
    if (activeRenderer) activeRenderer.resize();
    if (!save.settings.kbCollapsed && activeBattle) {
      activeBattle.notifyKeyboardShown();
      activeBattle.emitHud();
    }
  };

  const battleBgmBtn = document.getElementById('btn-battle-bgm');
  battleBgmBtn.onclick = () => {
    save.settings.bgm = !save.settings.bgm;
    sound.unlockAudio();
    sound.setBgmEnabled(save.settings.bgm);
    if (save.settings.bgm && !save.settings.muted && activeBattle) {
      const mode = activeBattle.phase === 'prep' ? 'lobby' : activeBattle.isPinchActive() ? 'pinch' : 'battle';
      sound.startStageBgm(stage, mode);
    }
    battleBgmBtn.classList.toggle('is-off', !save.settings.bgm);
    battleBgmBtn.blur();
    persistSave(save);
  };
  document.getElementById('btn-exit-battle').onclick = () => {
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
    if (
      e.code === 'Space' ||
      e.code === 'Enter' ||
      e.code === 'Escape' ||
      e.code === 'Tab' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      CODE_TO_KEY[e.code]
    ) {
      e.preventDefault();
      if (e.repeat) return;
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
  const starHtml = res.victory ? uiStars(res.stars, 3, 28) : uiIcon('shield', { size: 30 });
  const unlockedNames = [
    ...(unlocks?.newUnits || []).map((u) => u.name),
    ...(unlocks?.newTurrets || []).map((t) => t.name),
  ];

  const multParts = [];
  if (res.rewardMult > 1) {
    multParts.push(`${uiIcon('sparkle', { size: 14 })}<span>難度盲打 ×${res.rewardMult.toFixed(2).replace(/\.00$/, '')}</span>`);
  }
  const accMultVal = res.accMult ?? 1;
  if (accMultVal >= 1.08) {
    multParts.push(`${uiIcon('target', { size: 14 })}<span>精準 ×${accMultVal.toFixed(2)}</span>`);
  } else if (accMultVal < 0.85) {
    multParts.push(`${uiIcon('target', { size: 14 })}<span>準度 ×${accMultVal.toFixed(2)}（放慢打更賺）</span>`);
  }
  if (res.isRepeat && res.victory) {
    multParts.push(`<span>重刷 ×0.55</span>`);
  }
  if ((res.extraStarGold || 0) > 0) {
    multParts.push(`${uiIcon('star', { size: 14 })}<span>升星 +${res.extraStarGold}</span>`);
  }
  if ((res.feverBonusGold || 0) > 0) {
    multParts.push(`${uiIcon('flame', { size: 14 })}<span>狂熱 +${res.feverBonusGold}</span>`);
  }
  const bonusMultHtml = multParts.length > 0
    ? `<div class="bonus-mult-line ui-inline ui-inline-center">${multParts.join('<span>｜</span>')}</div>`
    : '';

  modal.innerHTML = `
    <div class="modal-card">
      <h2 class="ui-inline ui-inline-center" style="color:${res.victory ? '#fde047' : '#f87171'}">
        ${res.victory
          ? `${uiIcon('celebrate', { size: 24 })}<span>任務勝利！</span>`
          : `${uiIcon('shield', { size: 24 })}<span>再試一次！</span>`
        }
      </h2>
      <div class="result-stars-row">${starHtml}</div>
      ${bonusMultHtml}
      ${unlockedNames.length > 0 ? `<div class="unlock-banner ui-inline ui-inline-center">${uiIcon('unlock', { size: 16 })}<span>解鎖：${unlockedNames.join('、')}</span></div>` : ''}
      ${leveledUp > 0 ? `<div class="ui-inline ui-inline-center" style="font-size:15px;color:#4ade80;font-weight:900;margin-bottom:6px;">${uiIcon('levelup', { size: 18 })}<span>機師升到 ${save.level} 級！</span></div>` : ''}
      <div class="modal-stats">
        <div class="ui-inline ui-inline-center">${uiIcon('gold', { size: 16 })}<span>+${res.goldReward}</span></div>
        <div class="ui-inline ui-inline-center">${uiIcon('sparkle', { size: 16 })}<span>經驗 +${res.earnedExp}</span></div>
        <div class="ui-inline ui-inline-center">${uiIcon('target', { size: 16 })}<span>${res.accuracy}%</span></div>
        <div class="ui-inline ui-inline-center">${uiIcon('flame', { size: 16 })}<span>連擊 ${res.maxCombo}</span></div>
      </div>
      <div class="modal-actions">
        <button class="btn-primary ui-inline" id="btn-retry">${uiIcon('retry', { size: 16 })}<span>再玩</span></button>
        <button class="btn-gold ui-inline" id="btn-to-pilot">${uiIcon('bolt', { size: 16 })}<span>強化</span></button>
        <button class="btn-ghost ui-inline" id="btn-to-home">${uiIcon('map', { size: 16 })}<span>出擊</span></button>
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
