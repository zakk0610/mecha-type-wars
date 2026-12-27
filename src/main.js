import './style.css';
import brandLogoUrl from './assets/brand_logo.webp';

const faviconEl = typeof document !== 'undefined' ? document.getElementById('app-favicon') : null;
if (faviconEl) faviconEl.href = brandLogoUrl;
import {
  MECHA_UNITS,
  MECHA_COMBINERS,
  COMBINE_UNLOCK_LEVEL,
  BASE_TURRETS,
  ENEMY_TYPES,
  STAGES,
  DEMON_STAGES,
  TRAINING_MODES,
  KB_MODES,
  SPRINT_RANKS,
  PILOT_STATS,
  TALENT_TREES,
  TALENT_TIER_REQ,
  TALENT_POINT_CAP,
  PARAGON_UNLOCK_LEVEL,
  PARAGON_MAX_RANK,
  PARAGON_TRACKS,
  KEYSTONE_RUNES,
  BUILD_PRESETS,
  ACHIEVEMENTS,
  getStageGimmickDef,
} from './data/gameData.js';
import {
  KEYBOARD_ROWS,
  CODE_TO_KEY,
  TYPING_ZONES,
  getKeyMasteryTier,
  getKeyboardMasterySummary,
  getWeakestKeyCodes,
} from './data/keyboardMap.js';
import {
  loadSave,
  persistSave,
  resetSave,
  exportSaveCode,
  importSaveCode,
  expForNextLevel,
  addPilotExp,
  getAvailableStatPoints,
  getTotalTalentPoints,
  getAvailableTalentPoints,
  isParagonUnlocked,
  getAvailableParagonPoints,
  allocateParagon,
  resetParagon,
  getKeystoneRune,
  setKeystoneRune,
  getTalentRank,
  getBranchPoints,
  getSelectedKeystone,
  canAllocateTalent,
  allocateTalent,
  resetTalents,
  applyBuildPreset,
  getTotalStars,
  getTotalDemonStars,
  isDemonModeUnlocked,
  getTotalKeyHits,
  getUnclaimedAchievementCount,
  getUnclaimedAchievementGold,
  evaluateAchievements,
  claimAchievementReward,
  claimAllAchievementRewards,
  equipTitleBadge,
  getUnitUpgradeCost,
  getTurretUpgradeCost,
  getTurretEvolutionStage,
  upgradeTurretLevel,
  getEvolutionStage,
  isUnitUnlocked,
  isTurretUnlocked,
  getCombinerReadiness,
  getUnitCombiner,
  syncStageUnlocks,
  getUnitUnlockCost,
  unlockUnitWithGold,
  unlockTurretWithGold,
  getEffectiveKbMode,
  getRewardMultiplier,
  ensureDailyState,
  recordBattleDailyProgress,
  claimDailyMission,
  claimDailyBonusChest,
  MYSTERY_CHEST_SPRINT_MIN_HITS,
  MYSTERY_CHEST_ENDLESS_MIN_WAVE,
  canClaimMysteryChest,
  buildMysteryChestPool,
  toggleUnitForm,
} from './engine/storage.js';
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
} from './engine/mechaForms.js';
import { sound } from './engine/audio.js';
import { getMechaSpriteUrl, getStageBgUrl, getTalentBgUrl, getTurretSpriteUrl, preloadAllSprites } from './engine/sprites.js';
import { BattleRenderer } from './engine/renderer.js';
import { BattleEngine } from './engine/battle.js';
import { VirtualKeyboardUI } from './ui/keyboard.js';
import { showInfoModal, closeInfoModal } from './ui/infoModal.js';
import { showMechaPreviewModal, showTurretPreviewModal, closeMechaPreviewModal } from './ui/mechaPreviewModal.js';
import { openStarHelpModal, closeStarHelpModal } from './ui/starHelpModal.js';
import { uiIcon, uiStars, splitLeadingIcon } from './ui/icons.js';

const appEl = document.getElementById('app');

let save = loadSave();
ensureDailyState(save);
sound.setMuted(save.settings.muted);
sound.setBgmEnabled(save.settings.bgm);
sound.ttsEnabled = save.settings.tts;
preloadAllSprites();

// Backfill any retroactive achievements on load without spamming toast
if (evaluateAchievements(save).length > 0) {
  persistSave(save);
}

let activeTab = 'stages'; // 'stages' | 'pilot' | 'hangar' | 'achievements' | 'save'
let stageMode = 'normal'; // 'normal' | 'demon' | 'training'
let achFilter = 'all'; // 'all' | 'ready' | category name
let activeBattle = null;
let activeRenderer = null;
let virtualKb = null;
let battleKeyListener = null;
let saveNotice = '';

function ensureToastLayer() {
  let layer = document.getElementById('achievement-toast-layer');
  if (!layer) {
    layer = document.createElement('div');
    layer.id = 'achievement-toast-layer';
    layer.className = 'toast-layer';
    document.body.appendChild(layer);
  }
  return layer;
}

function showAchievementToasts(list) {
  if (!Array.isArray(list) || list.length === 0) return;
  const layer = ensureToastLayer();
  sound.summon(true);
  list.forEach((ach, idx) => {
    const el = document.createElement('div');
    el.className = 'ach-toast';
    el.innerHTML = `
      <span class="ach-toast-icon">${uiIcon(ach.icon, { size: 24 })}</span>
      <div class="ach-toast-body">
        <div class="ach-toast-tag ui-inline">${uiIcon('trophy', { size: 13 })}<span>成就解鎖</span></div>
        <div class="ach-toast-name ui-inline"><span>${ach.name}・</span>${uiIcon('gold', { size: 14 })}<span>+${ach.rewardGold}</span></div>
      </div>
    `;
    setTimeout(() => {
      layer.appendChild(el);
      requestAnimationFrame(() => el.classList.add('show'));
      setTimeout(() => {
        el.classList.remove('show');
        setTimeout(() => el.remove(), 260);
      }, 3400);
    }, idx * 240);
  });
}

function checkAndNotifyAchievements(ctx = null) {
  const newly = evaluateAchievements(save, ctx);
  if (newly.length > 0) {
    persistSave(save);
    showAchievementToasts(newly);
  }
  return newly;
}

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
// HOME / LOBBY SCREENS (出擊 / 強化 / 機甲 / 成就 / 存檔)
// ============================================================
function renderHome() {
  closeInfoModal();
  closeMechaPreviewModal();
  document.body.classList.remove('in-battle');
  document.body.dataset.lobbyTab = activeTab;
  const availStat = getAvailableStatPoints(save);
  const availTalent = getAvailableTalentPoints(save);
  const availParagon = getAvailableParagonPoints(save);
  const totalPilotPts = availStat + availTalent + availParagon;
  const totalStars = getTotalStars(save);
  const demonStars = getTotalDemonStars(save);
  const demonUnlocked = isDemonModeUnlocked(save);
  const unclaimedAch = getUnclaimedAchievementCount(save);
  const badgePrefix = save.equippedBadge || '🧑‍🚀';

  appEl.innerHTML = `
    <header class="topbar">
      <div class="brand">
        <span class="brand-logo"><img class="brand-logo-img" src="${brandLogoUrl}" alt="鍵盤機甲戰" /></span>
        <h1>鍵盤機甲戰</h1>
      </div>
      <div class="pilot-pill-row">
        <a class="mode-switch-link ui-inline" href="./pvz.html">${uiIcon('switch', { size: 15 })}<span>守城模式</span></a>
        <span class="pill pill-lv">${uiIcon(badgePrefix, { size: 16 })}<span>${save.level} 級</span></span>
        <span class="pill pill-gold">${uiIcon('gold', { size: 16 })}<span>${save.gold}</span></span>
        <button class="pill pill-star pill-help" id="btn-star-help" type="button" title="關卡星數說明" aria-label="關卡星數說明">${uiIcon('star', { size: 16 })}<span>${totalStars}/${STAGES.length * 3}</span><span class="help-dot" aria-hidden="true">?</span></button>
        ${demonUnlocked || demonStars > 0 ? `<span class="pill pill-demon">${uiIcon('crown', { size: 16 })}<span>${demonStars}/${DEMON_STAGES.length * 3}</span></span>` : ''}
        <button class="icon-btn icon-btn-sq ${save.settings.bgm ? '' : 'is-off'}" id="btn-bgm" title="背景音樂" aria-label="背景音樂">${uiIcon('bgm', { size: 18 })}</button>
        <button class="icon-btn icon-btn-sq" id="btn-mute" title="全部聲音" aria-label="全部聲音">${uiIcon(save.settings.muted ? 'sound_off' : 'sound_on', { size: 18 })}</button>
        <button class="icon-btn icon-btn-sq" id="btn-tts" title="唸字" aria-label="唸字">${uiIcon(save.settings.tts ? 'tts_on' : 'tts_off', { size: 18 })}</button>
      </div>
    </header>

    <nav class="tabs">
      <button class="tab-btn ui-inline ui-inline-center ${activeTab === 'stages' ? 'active' : ''}" data-tab="stages">${uiIcon('map', { size: 19 })}<span>出擊</span></button>
      <button class="tab-btn ui-inline ui-inline-center ${activeTab === 'pilot' ? 'active' : ''}" data-tab="pilot">
        ${uiIcon('bolt', { size: 19 })}<span>強化</span>
        ${totalPilotPts > 0 ? `<span class="badge-dot">+${totalPilotPts}</span>` : ''}
      </button>
      <button class="tab-btn ui-inline ui-inline-center ${activeTab === 'hangar' ? 'active' : ''}" data-tab="hangar">${uiIcon('mecha', { size: 19 })}<span>整備</span></button>
      <button class="tab-btn ui-inline ui-inline-center ${activeTab === 'achievements' ? 'active' : ''}" data-tab="achievements">
        ${uiIcon('trophy', { size: 19 })}<span>成就</span>
        ${unclaimedAch > 0 ? `<span class="badge-dot">${unclaimedAch}</span>` : ''}
      </button>
      <button class="tab-btn ui-inline ui-inline-center ${activeTab === 'save' ? 'active' : ''}" data-tab="save">${uiIcon('save', { size: 19 })}<span>存檔</span></button>
    </nav>

    <main id="tab-content"></main>

    <footer class="lobby-footer">
      意見回饋：<a href="mailto:zakk0610@gmail.com">zakk0610@gmail.com</a>
    </footer>
  `;

  document.getElementById('btn-star-help').onclick = () => {
    openStarHelpModal({ mode: 'classic', focus: 'stage' });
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
  else if (activeTab === 'achievements') renderAchievementsTab(content);
  else renderSaveTab(content);
}

function getStageUnlocks() {
  // Non-starter mechas and base cannons are purchased with gold only.
  return [];
}

function getSprintRank(hits) {
  return SPRINT_RANKS.find((r) => hits >= r.minHits) || SPRINT_RANKS[SPRINT_RANKS.length - 1];
}

function renderStagesTab(container) {
  const { lang, difficulty } = save.settings;
  const kbMode = getEffectiveKbMode(save);
  const typingZone = save.settings.typingZone || 'all';
  const multInfo = getRewardMultiplier(save);
  const multLabel = multInfo.totalMult.toFixed(2).replace(/\.00$/, '');
  const rewardMultTip = '目前金幣獎勵倍率：提高打字難度，或開啟半盲／盲打可賺更多金幣（點擊查看說明）';
  const demonUnlocked = isDemonModeUnlocked(save);
  const isDemonTab = stageMode === 'demon';
  const isTrainingTab = stageMode === 'training';
  const stageList = isDemonTab ? DEMON_STAGES : isTrainingTab ? TRAINING_MODES : STAGES;
  const daily = ensureDailyState(save);
  const allDailyDone = daily.missions.every((m) => m.progress >= m.target);
  const mastery = getKeyboardMasterySummary(save.keyStats, lang);

  container.innerHTML = `
    <div class="typing-bar ${isDemonTab ? 'demon-bar' : ''}">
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
        <button class="seg-btn ui-inline ${kbMode === 'guide' ? 'active' : ''}" data-kb-mode="guide" title="提示鍵盤">${uiIcon('eye', { size: 15 })}<span>提示</span></button>
        <button class="seg-btn ui-inline ${kbMode === 'fade' ? 'active' : ''}" data-kb-mode="fade" title="半盲挑戰">${uiIcon('blind_fade', { size: 15 })}<span>半盲</span></button>
        <button class="seg-btn ui-inline ${kbMode === 'blind' ? 'active' : ''}" data-kb-mode="blind" title="完全盲打">${uiIcon('blind', { size: 15 })}<span>盲打</span></button>
        <button type="button" class="help-btn help-btn-sm" id="btn-blind-help" title="盲打獎勵說明" aria-label="盲打獎勵說明">?</button>
      </div>
      <div class="seg-group">
        <button class="seg-btn ui-inline ${!isDemonTab && !isTrainingTab ? 'active' : ''}" data-stage-mode="normal">${uiIcon('swords', { size: 15 })}<span>普通</span></button>
        <button class="seg-btn ui-inline ${isTrainingTab ? 'active' : ''}" data-stage-mode="training">${uiIcon('flame', { size: 15 })}<span>特訓</span></button>
        <button class="seg-btn seg-demon ui-inline ${isDemonTab ? 'active' : ''}" data-stage-mode="demon">
          ${uiIcon(demonUnlocked ? 'crown' : 'lock', { size: 15 })}<span>魔王級</span>
        </button>
      </div>
    </div>

    <div class="zone-bar">
      <div class="zone-pills">
        ${TYPING_ZONES.filter((z) => !(lang === 'en' && z.id === 'tones')).map((z) => `
          <button class="zone-pill ui-inline ${typingZone === z.id ? 'active' : ''}" data-zone="${z.id}" title="${z.desc}">${uiIcon(z.icon, { size: 14 })}<span>${z.label}</span></button>
        `).join('')}
      </div>
      <div class="zone-meta">
        <button type="button" class="zone-pill ui-inline ${save.settings.cannonCutin !== false ? 'active' : ''}" id="btn-cannon-cutin" aria-pressed="${save.settings.cannonCutin !== false ? 'true' : 'false'}" title="切換大砲 1.5 秒全版大招動畫">${uiIcon('sparkle', { size: 14 })}<span>大招動畫</span></button>
        <button type="button" class="reward-mult-pill ui-inline ${multInfo.totalMult > 1 ? 'is-boosted' : ''}" id="btn-reward-mult" title="${rewardMultTip}" aria-label="${rewardMultTip}">${uiIcon('gold', { size: 14 })}<span>獎勵 ×${multLabel}</span></button>
        <button type="button" class="gold-key-pill ui-inline" id="btn-open-atlas" title="查看鍵盤金鍵圖鑑">${uiIcon('medal_gold', { size: 14 })}<span>${mastery.gold}/${mastery.total}</span></button>
      </div>
    </div>

    <div class="daily-strip">
      <span class="daily-streak-pill ui-inline" title="連續出擊天數（每週贈 1 張請假盾）">${uiIcon('flame', { size: 14 })}<span>${daily.streak} 天</span></span>
      <div class="daily-missions-row">
        ${daily.missions.map((m) => {
          const done = m.progress >= m.target;
          return `
            <div class="daily-chip ${done ? (m.claimed ? 'is-claimed' : 'is-ready') : ''}">
              <span class="ui-inline">${uiIcon(m.icon, { size: 14 })}<span>${m.title}</span></span>
              ${done && !m.claimed
                ? `<button type="button" class="btn-gold btn-xs ui-inline" data-claim-daily="${m.id}">${uiIcon('gold', { size: 12 })}<span>+${m.rewardGold}</span></button>`
                : `<span class="daily-prog ui-inline">${m.claimed ? uiIcon('check', { size: 13 }) : `${m.progress}/${m.target}`}</span>`
              }
            </div>
          `;
        }).join('')}
        ${allDailyDone && !daily.bonusClaimed
          ? `<button type="button" class="btn-gold btn-xs daily-chest-btn ui-inline" id="btn-claim-daily-chest">${uiIcon('gift', { size: 13 })}<span>開每日寶箱</span></button>`
          : ''
        }
      </div>
    </div>

    ${isDemonTab && !demonUnlocked ? `
      <div class="demon-lock-banner ui-inline ui-inline-center">
        ${uiIcon('lock', { size: 16 })}<span>過普通第 5 關「黑曜要塞」就能解鎖魔王級！</span>
      </div>
    ` : ''}

    <div class="stage-grid">
      ${stageList.map((st) => {
        const stars = isDemonTab
          ? (save.demonStageStars?.[st.demonStageNum] || 0)
          : (save.stageStars[st.id] || 0);
        const pendingRewards = isDemonTab || isTrainingTab ? [] : getStageUnlocks(st.id).filter((r) => !r.unlocked);
        const locked = isDemonTab && !demonUnlocked;
        const blindCleared = Boolean(save.blindClearedStages?.[st.id]);
        const bgUrl = getStageBgUrl(st.theme);
        const gimmickDef = !isTrainingTab ? getStageGimmickDef(st) : null;

        let trainingBadgeHtml = '';
        if (isTrainingTab && st.trainingKind === 'sprint') {
          const best = save.bestSprintHits?.[lang] || 0;
          const rank = getSprintRank(best);
          trainingBadgeHtml = best > 0
            ? `${uiIcon(rank.icon, { size: 14 })}<span>最高 ${best} 鍵</span>`
            : `${uiIcon('new_badge', { size: 14 })}<span>挑戰首個紀錄</span>`;
        } else if (isTrainingTab && st.trainingKind === 'endless') {
          const bestW = save.bestEndlessWave || 0;
          trainingBadgeHtml = bestW > 0
            ? `${uiIcon('wave', { size: 14 })}<span>最高第 ${bestW} 波</span>`
            : `${uiIcon('new_badge', { size: 14 })}<span>看能守幾波</span>`;
        }

        return `
          <div class="stage-card stage-card-has-bg ${isDemonTab ? 'stage-card-demon' : ''} ${locked ? 'locked-card' : ''}">
            <div class="stage-card-bg" style="background-image:url('${bgUrl}')"></div>
            <div class="stage-card-body">
              <div>
                <div class="stage-head">
                  <span class="stage-title ui-inline"><span>${st.name}</span>${blindCleared ? uiIcon('blind', { size: 16 }) : ''}</span>
                  <span class="talent-node-actions">
                    ${isTrainingTab
                      ? `<span class="stage-gift-pill ui-inline" style="margin:0;">${trainingBadgeHtml}</span>`
                      : `<button class="stage-stars ui-inline" type="button" data-star-help title="關卡星數說明" aria-label="關卡星數說明">${uiStars(stars, 3, 15)}</button>`
                    }
                    <button type="button" class="help-btn help-btn-sm" data-stage-info="${st.id}" aria-label="${st.name}說明">?</button>
                  </span>
                </div>
                ${gimmickDef ? `
                  <div class="stage-tag-row">
                    <span class="stage-gimmick-pill" style="--gimmick-color:${gimmickDef.color};">${gimmickDef.icon} ${gimmickDef.badge}</span>
                  </div>
                ` : ''}
                ${pendingRewards.length > 0 ? `<div class="stage-gift-pill ui-inline">${uiIcon('gift', { size: 14 })}<span>解鎖：${pendingRewards.map((r) => r.name).join('・')}</span></div>` : ''}
              </div>
              <div class="stage-card-foot">
                <span class="stage-reward-gold ui-inline">${uiIcon('gold', { size: 15 })}<span>${Math.round(st.rewardGold * multInfo.totalMult)}${multInfo.totalMult > 1 ? '+' : ''}</span></span>
                ${locked
                  ? `<button class="btn-ghost ui-inline" disabled style="opacity:0.55;cursor:not-allowed;">${uiIcon('lock', { size: 15 })}<span>未解鎖</span></button>`
                  : `<button class="${isDemonTab ? 'btn-demon' : 'btn-primary'} ui-inline" data-start-stage="${st.id}">${uiIcon(isDemonTab ? 'flame' : isTrainingTab ? 'bolt' : 'rocket', { size: 16 })}<span>${isDemonTab ? '挑戰' : isTrainingTab ? '開打' : '出擊'}</span></button>`
                }
              </div>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;

  document.getElementById('btn-typing-help').onclick = () => {
    openStarHelpModal({ mode: 'classic', focus: 'difficulty' });
  };

  document.getElementById('btn-blind-help').onclick = () => {
    showInfoModal({
      title: '🕶️ 盲打超頻與金鍵圖鑑',
      accent: '#facc15',
      summary: '關掉鍵盤提示加上打得準，金幣獎勵更高，還能點亮閃亮金鍵！',
      items: [
        { label: '👀 提示（標準）', text: KB_MODES.guide.desc, state: 'accent' },
        { label: '🫥 半盲（+15%）', text: KB_MODES.fade.desc, state: 'active' },
        { label: '🕶️ 盲打（+30%）', text: KB_MODES.blind.desc, state: 'active' },
      ],
      note: '難度越高、開半盲或盲打、打得越準，金幣獎勵就越多！',
    });
  };

  document.getElementById('btn-open-atlas').onclick = () => {
    activeTab = 'achievements';
    renderHome();
  };

  const rewardMultBtn = document.getElementById('btn-reward-mult');
  if (rewardMultBtn) {
    rewardMultBtn.onclick = () => {
      showInfoModal({
        title: '💰 金幣獎勵倍率',
        badge: `目前 ×${multLabel}`,
        accent: '#facc15',
        summary: '過關結算的金幣會依目前的打字難度與鍵盤模式放大。',
        items: [
          {
            label: '⭐ 打字難度',
            text: '從單鍵入門升級到短詞練習或詞語挑戰，每場能賺更多金幣。',
            state: multInfo.diffBonus > 0 ? 'active' : 'accent',
          },
          {
            label: '🕶️ 鍵盤模式',
            text: '切換成半盲或盲打模式，不只金幣變多，也更容易點亮金鍵。',
            state: multInfo.kbBonus > 0 ? 'active' : 'accent',
          },
        ],
        note: '下方關卡卡顯示的金幣，已經先幫你算好目前的倍率囉！',
      });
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

  container.querySelectorAll('[data-kb-mode]').forEach((b) => {
    b.onclick = () => {
      const next = b.dataset.kbMode;
      save.settings.kbMode = next;
      save.settings.kbCollapsed = next === 'blind';
      sound.keyHit(next === 'blind' ? 6 : next === 'fade' ? 4 : 2);
      saveAndRender();
    };
  });

  container.querySelectorAll('[data-zone]').forEach((b) => {
    b.onclick = () => {
      save.settings.typingZone = b.dataset.zone;
      sound.keyHit(3);
      saveAndRender();
    };
  });

  container.querySelectorAll('[data-claim-daily]').forEach((b) => {
    b.onclick = () => {
      if (claimDailyMission(save, b.dataset.claimDaily)) {
        sound.summon(true);
        saveAndRender();
      }
    };
  });

  const dailyChestBtn = document.getElementById('btn-claim-daily-chest');
  if (dailyChestBtn) {
    dailyChestBtn.onclick = () => {
      const reward = claimDailyBonusChest(save);
      if (reward) {
        sound.summon(true);
        showInfoModal({
          title: '🎁 每日特訓寶箱！',
          badge: `🔥 連續 ${reward.streak} 天`,
          accent: '#facc15',
          summary: `今天 3 項特訓全達成，獲得 💰 +${reward.bonusGold} 金幣！`,
        });
        persistSave(save);
        renderHome();
      }
    };
  }

  container.querySelectorAll('[data-star-help]').forEach((b) => {
    b.onclick = (e) => {
      e.stopPropagation();
      openStarHelpModal({ mode: 'classic', focus: 'stage' });
    };
  });

  container.querySelectorAll('[data-stage-info]').forEach((b) => {
    b.onclick = (e) => {
      e.stopPropagation();
      const stageId = Number(b.dataset.stageInfo);
      const st = stageList.find((s) => s.id === stageId);
      if (!st) return;
      const stars = isDemonTab
        ? (save.demonStageStars?.[st.demonStageNum] || 0)
        : (save.stageStars[st.id] || 0);
      const starStr = isTrainingTab ? '🔥 特訓' : '⭐'.repeat(stars) + '☆'.repeat(3 - stars);
      const brief = st.subtitle.split('｜')[0];
      const unlocks = isDemonTab || isTrainingTab ? [] : getStageUnlocks(st.id);
      const affixLabelMap = { flame: '🔥 狂焰（加速＋陣亡爆焰）', shield: '🛡️ 魔盾（六角護盾）', shock: '⚡ 反衝（受擊會放出紫電擊退）' };
      const stageEnemyIds = Array.from(
        new Set([
          ...(st.waves || []).map((w) => w.type),
          ...(st.bossEscorts || []),
          ...(st.counterPushSquad || []),
        ])
      );
      const stageYokais = stageEnemyIds
        .map((id) => ENEMY_TYPES[id])
        .filter((e) => e && e.isYokai);
      const gimmickDef = !isTrainingTab ? getStageGimmickDef(st) : null;
      const items = [
        ...(gimmickDef
          ? [{
            label: `${gimmickDef.icon} 場地特色・${gimmickDef.badge}`,
            text: isDemonTab && gimmickDef.demonDesc ? gimmickDef.demonDesc : gimmickDef.desc,
            state: 'accent',
          }]
          : []),
        { label: '💰 基礎獎勵', text: `${st.rewardGold} 金幣起（難度越高、開盲打獎越多）`, state: 'accent' },
        ...(st.trainingKind === 'sprint'
          ? [{ label: '🎁 寶箱條件', text: `打滿 ${MYSTERY_CHEST_SPRINT_MIN_HITS} 鍵即可開戰利品寶箱`, state: 'accent' }]
          : st.trainingKind === 'endless'
            ? [{ label: '🎁 寶箱條件', text: `守住第 ${MYSTERY_CHEST_ENDLESS_MIN_WAVE} 波以上即可開戰利品寶箱`, state: 'accent' }]
            : []),
        ...(isDemonTab && st.affixPool
          ? [{ label: '👑 魔王詞綴', text: st.affixPool.map((k) => affixLabelMap[k] || k).join('、'), state: 'accent' }]
          : []),
        ...(isDemonTab && st.doubleBoss
          ? [{ label: '⚔️ 特殊機制', text: '雙首領聯手出擊，半血會狂化並補滿魔盾！', state: 'accent' }]
          : []),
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
        accent: isDemonTab ? '#c026d3' : '#38bdf8',
        summary: brief,
        items,
        collapsibleSections,
      });
    };
  });

  container.querySelectorAll('[data-lang]').forEach((b) => {
    b.onclick = () => {
      save.settings.lang = b.dataset.lang;
      if (save.settings.lang === 'en' && save.settings.typingZone === 'tones') {
        save.settings.typingZone = 'all';
      }
      saveAndRender();
    };
  });
  container.querySelectorAll('[data-diff]').forEach((b) => {
    b.onclick = () => {
      save.settings.difficulty = b.dataset.diff;
      saveAndRender();
    };
  });
  container.querySelectorAll('[data-stage-mode]').forEach((b) => {
    b.onclick = () => {
      stageMode = b.dataset.stageMode;
      renderHome();
    };
  });
  container.querySelectorAll('[data-start-stage]').forEach((b) => {
    b.onclick = () => {
      const stageId = Number(b.dataset.startStage);
      const st = stageList.find((s) => s.id === stageId);
      if (st) startBattle(st);
    };
  });
}

function getAchievementProgressHint(ach) {
  if (ach.id === 'normal_all_stars') return `${uiIcon('star', { size: 14 })}<span>${getTotalStars(save)}/${STAGES.length * 3}</span>`;
  if (ach.id === 'demon_all_stars') return `${uiIcon('crown', { size: 14 })}<span>${getTotalDemonStars(save)}/${DEMON_STAGES.length * 3}</span>`;
  if (ach.id === 'keystone_master') return `${uiIcon('bolt', { size: 14 })}<span>${(save.clearedKeystones || []).length}/3</span>`;
  if (ach.id === 'shield_breaker') return `${uiIcon('boom', { size: 14 })}<span>${save.totalBossBreaks || 0}/6</span>`;
  if (ach.id === 'unit_max_evo') {
    const maxLv = Math.max(1, ...Object.values(save.unitLevels || {}));
    return `${uiIcon('mecha', { size: 14 })}<span>${maxLv}/10 級</span>`;
  }
  if (ach.id === 'combine_first') return `${uiIcon('sparkle', { size: 14 })}<span>${Math.min(1, save.totalCombines || 0)}/1</span>`;
  if (ach.id === 'combine_clash') return `${uiIcon('bolt', { size: 14 })}<span>${Math.min(1, save.totalCombineTitanKills || 0)}/1</span>`;
  if (ach.id === 'all_units_unlocked') {
    return `${uiIcon('mecha', { size: 14 })}<span>${(save.unlockedUnits || []).length}/${MECHA_UNITS.length} 台</span>`;
  }
  if (ach.id === 'all_turrets_unlocked') {
    return `${uiIcon('fortress', { size: 14 })}<span>${(save.unlockedTurrets || []).length}/${BASE_TURRETS.length} 座</span>`;
  }
  if (ach.id === 'turret_max_lv') {
    const maxLv = Math.max(1, ...Object.values(save.turretLevels || {}));
    return `${uiIcon('meteor', { size: 14 })}<span>${maxLv}/10 級</span>`;
  }
  if (ach.id === 'pilot_lv10') {
    return `${uiIcon('pilot', { size: 14 })}<span>${save.level || 1}/10 級</span>`;
  }
  if (ach.id === 'total_hits_1000' || ach.id === 'total_hits_5000') {
    const target = ach.id === 'total_hits_1000' ? 1000 : 5000;
    const totalHits = getTotalKeyHits(save.keyStats);
    return `${uiIcon(ach.icon, { size: 14 })}<span>${totalHits.toLocaleString()}/${target.toLocaleString()}</span>`;
  }
  if (ach.id === 'sprint_gold' || ach.id === 'sprint_diamond') {
    const target = ach.id === 'sprint_gold' ? 115 : 165;
    const best = Math.max(save.bestSprintHits?.zh || 0, save.bestSprintHits?.en || 0);
    return `${uiIcon(ach.icon, { size: 14 })}<span>${best}/${target} 擊</span>`;
  }
  if (ach.id === 'endless_wave_5' || ach.id === 'endless_wave_10') {
    const target = ach.id === 'endless_wave_5' ? 5 : 10;
    return `${uiIcon(ach.icon, { size: 14 })}<span>第 ${save.bestEndlessWave || 0}/${target} 波</span>`;
  }
  if (ach.id === 'bilingual_ace') {
    const langs = save.clearedLangs || [];
    return `${uiIcon('globe', { size: 14 })}<span>注${langs.includes('zh') ? '✓' : '○'} 英${langs.includes('en') ? '✓' : '○'}</span>`;
  }
  if (ach.id === 'airdrop_hunter') {
    return `${uiIcon('gift', { size: 14 })}<span>${save.totalAirdrops || 0}/10 次</span>`;
  }
  if (ach.id === 'cannon_striker') {
    return `${uiIcon('meteor', { size: 14 })}<span>${save.totalCannonsFired || 0}/15 次</span>`;
  }
  if (ach.id === 'blind_all_normal') {
    const cnt = STAGES.filter((st) => Boolean(save.blindClearedStages?.[st.id])).length;
    return `${uiIcon('blind', { size: 14 })}<span>${cnt}/${STAGES.length} 關</span>`;
  }
  if (ach.id === 'streak_3' || ach.id === 'streak_7') {
    const target = ach.id === 'streak_3' ? 3 : 7;
    return `${uiIcon(ach.icon, { size: 14 })}<span>${save.daily?.streak || 0}/${target} 天</span>`;
  }
  const lang = save.settings?.lang || 'zh';
  const mastery = getKeyboardMasterySummary(save.keyStats, lang);
  if (ach.id === 'home_row_gold') return `${uiIcon('manual', { size: 14 })}<span>${mastery.homeGold}/${mastery.homeTotal}</span>`;
  if (ach.id === 'gold_keys_15') return `${uiIcon('medal_gold', { size: 14 })}<span>${mastery.gold}/15</span>`;
  if (ach.id === 'blind_master') return `${uiIcon('medal_gold', { size: 14 })}<span>${mastery.gold}/${mastery.total}</span>`;
  return '';
}

function renderAchievementsTab(container) {
  const unlockedSet = new Set(save.achievements || []);
  const claimedSet = new Set(save.claimedAchievements || []);
  const categories = ['盲打', '特訓', '技巧', '成長', '天賦', '習慣', '魔王'];
  const catIconMap = {
    盲打: 'blind',
    特訓: 'timer',
    技巧: 'target',
    成長: 'star_burst',
    天賦: 'bolt',
    習慣: 'celebrate',
    魔王: 'crown',
  };
  const unlockedCount = unlockedSet.size;
  const unclaimedCount = getUnclaimedAchievementCount(save);
  const unclaimedGold = getUnclaimedAchievementGold(save);
  const availableBadges = ACHIEVEMENTS.filter((a) => a.titleBadge && unlockedSet.has(a.id));
  const lang = save.settings?.lang || 'zh';
  const mastery = getKeyboardMasterySummary(save.keyStats, lang);

  if (achFilter === 'ready' && unclaimedCount === 0) {
    achFilter = 'all';
  }

  const sortAchItems = (list) => [...list].sort((a, b) => {
    const rank = (x) => {
      if (unlockedSet.has(x.id) && !claimedSet.has(x.id)) return 0; // ready first
      if (!unlockedSet.has(x.id)) return 1; // locked next
      return 2; // claimed last
    };
    return rank(a) - rank(b);
  });

  const renderAchCard = (a) => {
    const unlocked = unlockedSet.has(a.id);
    const claimed = claimedSet.has(a.id);
    const hint = !unlocked ? getAchievementProgressHint(a) : '';
    return `
      <div class="ach-card ${unlocked ? (claimed ? 'ach-claimed' : 'ach-ready') : 'ach-locked'}">
        <div class="ach-top">
          <span class="ach-icon">${uiIcon(a.icon, { size: 26 })}</span>
          <div class="ach-info">
            <div class="ach-name">${a.name}</div>
            <div class="ach-desc">${a.desc}</div>
          </div>
        </div>
        <div class="ach-foot">
          <span class="ach-reward ui-inline">
            ${uiIcon('gold', { size: 14 })}<span>+${a.rewardGold}</span>${a.titleBadge ? `<span>・</span>${uiIcon('medal', { size: 14 })}${uiIcon(a.titleBadge, { size: 14 })}` : ''}
          </span>
          <div class="ach-actions">
            ${!unlocked ? `
              <span class="ach-status-lock ui-inline">${hint || `${uiIcon('lock', { size: 13 })}<span>未解鎖</span>`}</span>
            ` : !claimed ? `
              <button class="btn-gold btn-sm ui-inline" data-claim-ach="${a.id}">${uiIcon('gold', { size: 14 })}<span>領取</span></button>
            ` : `<span class="ach-status-done ui-inline">${uiIcon('check', { size: 14 })}<span>已領取</span></span>`}
          </div>
        </div>
      </div>
    `;
  };

  const sectionsHtml = achFilter === 'ready'
    ? (() => {
        const readyItems = ACHIEVEMENTS.filter((a) => unlockedSet.has(a.id) && !claimedSet.has(a.id));
        return `
          <div class="panel">
            <div class="panel-header">
              <h3 class="panel-title ui-inline">${uiIcon('gold', { size: 19 })}<span>可領取獎勵・${readyItems.length}</span></h3>
            </div>
            <div class="ach-grid">${readyItems.map(renderAchCard).join('')}</div>
          </div>
        `;
      })()
    : categories
        .filter((cat) => achFilter === 'all' || achFilter === cat)
        .map((cat) => {
          const items = sortAchItems(ACHIEVEMENTS.filter((a) => a.category === cat));
          const catUnlocked = items.filter((a) => unlockedSet.has(a.id)).length;
          const catIcon = catIconMap[cat] || 'star_burst';
          return `
            <div class="panel">
              <div class="panel-header">
                <h3 class="panel-title ui-inline">${uiIcon(catIcon, { size: 19 })}<span>${cat}・${catUnlocked}/${items.length}</span></h3>
              </div>
              <div class="ach-grid">
                ${items.map(renderAchCard).join('')}
              </div>
            </div>
          `;
        })
        .join('');

  container.innerHTML = `
    <div class="panel">
      <div class="panel-header" style="margin-bottom:8px;">
        <span class="panel-title-wrap">
          <h3 class="panel-title ui-inline">${uiIcon('keyboard', { size: 20 })}<span>金鍵圖鑑・</span>${uiIcon('medal_gold', { size: 18 })}<span>${mastery.gold}/${mastery.total}</span></h3>
          <button type="button" class="help-btn help-btn-sm" id="btn-atlas-help" aria-label="金鍵圖鑑說明">?</button>
        </span>
        <div style="display:flex;gap:6px;align-items:center;">
          <span class="atlas-legend ui-inline">${uiIcon('medal_bronze', { size: 14 })}<span>${mastery.bronze}</span>${uiIcon('medal_silver', { size: 14 })}<span>${mastery.silver}</span>${uiIcon('medal_gold', { size: 14 })}<span>${mastery.gold}</span></span>
          <button type="button" class="btn-primary btn-sm ui-inline" id="btn-atlas-weak">${uiIcon('target', { size: 14 })}<span>特訓弱鍵</span></button>
        </div>
      </div>
      <div class="atlas-grid">
        ${KEYBOARD_ROWS.map((row, rowIdx) => {
          const keys = lang === 'en' ? row.filter((k) => /^[A-Z]$/.test(k.en)) : row;
          if (keys.length === 0) return '';
          return `
            <div class="atlas-row atlas-row-${rowIdx}">
              ${keys.map((k) => {
                const st = save.keyStats?.[k.code];
                const tier = getKeyMasteryTier(st);
                const sym = lang === 'en' ? k.en : k.zh;
                const hits = st?.hits || 0;
                const blindHits = st?.blindHits || 0;
                const dotHtml = tier === 'gold'
                  ? uiIcon('medal_gold', { size: 12 })
                  : tier === 'silver'
                    ? uiIcon('medal_silver', { size: 12 })
                    : tier === 'bronze'
                      ? uiIcon('medal_bronze', { size: 12 })
                      : '·';
                return `
                  <div class="atlas-key tier-${tier}${k.home ? ' is-home' : ''}" title="${sym}｜命中 ${hits} 次｜盲打 ${blindHits} 次">
                    <span class="atlas-sym">${sym}</span>
                    <span class="atlas-dot ui-inline ui-inline-center">${dotHtml}</span>
                  </div>
                `;
              }).join('')}
            </div>
          `;
        }).join('')}
      </div>
    </div>

    <div class="panel">
      <div class="panel-header" style="margin-bottom:${availableBadges.length > 0 ? '6px' : '4px'};">
        <h3 class="panel-title ui-inline">${uiIcon('trophy', { size: 20 })}<span>成就勳章・${unlockedCount}/${ACHIEVEMENTS.length}</span></h3>
        ${unclaimedCount > 0 ? `
          <button type="button" class="btn-gold btn-sm ui-inline" id="btn-claim-all-ach">${uiIcon('gold', { size: 14 })}<span>一鍵領取 +${unclaimedGold}</span></button>
        ` : ''}
      </div>
      ${availableBadges.length > 0 ? `
        <div class="badge-picker-row">
          <button class="btn-ghost btn-sm ui-inline ${!save.equippedBadge ? 'badge-btn-active' : ''}" data-equip-badge="">${uiIcon('pilot', { size: 15 })}<span>預設</span></button>
          ${availableBadges.map((a) => `
            <button class="btn-ghost btn-sm ui-inline ${save.equippedBadge === a.titleBadge ? 'badge-btn-active' : ''}" data-equip-badge="${a.titleBadge}">
              ${uiIcon(a.titleBadge, { size: 15 })}<span>${a.name}</span>
            </button>
          `).join('')}
        </div>
      ` : ''}
      <div class="ach-filter-row" role="tablist" aria-label="成就分類篩選">
        <button type="button" class="btn-ghost btn-sm ach-filter-btn ui-inline ${achFilter === 'all' ? 'active' : ''}" data-ach-filter="all">
          <span>全部</span><span class="ach-filter-count">${unlockedCount}/${ACHIEVEMENTS.length}</span>
        </button>
        ${unclaimedCount > 0 ? `
          <button type="button" class="btn-ghost btn-sm ach-filter-btn ach-filter-ready ui-inline ${achFilter === 'ready' ? 'active' : ''}" data-ach-filter="ready">
            ${uiIcon('gold', { size: 13 })}<span>可領取</span><span class="ach-filter-count">${unclaimedCount}</span>
          </button>
        ` : ''}
        ${categories.map((cat) => {
          const catItems = ACHIEVEMENTS.filter((a) => a.category === cat);
          const catDone = catItems.filter((a) => unlockedSet.has(a.id)).length;
          const catHasReady = catItems.some((a) => unlockedSet.has(a.id) && !claimedSet.has(a.id));
          return `
            <button type="button" class="btn-ghost btn-sm ach-filter-btn ui-inline ${achFilter === cat ? 'active' : ''}" data-ach-filter="${cat}">
              ${uiIcon(catIconMap[cat] || 'star_burst', { size: 13 })}<span>${cat}</span><span class="ach-filter-count">${catDone}/${catItems.length}</span>${catHasReady ? '<span class="ach-filter-dot" aria-hidden="true"></span>' : ''}
            </button>
          `;
        }).join('')}
      </div>
    </div>

    ${sectionsHtml}
  `;

  document.getElementById('btn-atlas-help').onclick = () => {
    showInfoModal({
      title: '⌨️ 金鍵圖鑑',
      accent: '#facc15',
      summary: '每顆按鍵會記錄你的練習進度，越打越熟就會升級變色！',
      items: [
        { label: '🥉 銅鍵', text: '按對 5 次就能點亮', state: 'accent' },
        { label: '🥈 銀鍵', text: '按對 15 次且近期準確率達 80%', state: 'accent' },
        { label: '🥇 金鍵', text: '按對 25 次、用「半盲或盲打」按對 10 次且準確率達 88%！', state: 'active' },
      ],
      note: '點亮全部基準排或整張鍵盤都能解鎖隱藏徽章與大量金幣！',
    });
  };

  document.getElementById('btn-atlas-weak').onclick = () => {
    save.settings.typingZone = 'weak';
    activeTab = 'stages';
    saveAndRender();
  };

  const claimAllBtn = document.getElementById('btn-claim-all-ach');
  if (claimAllBtn) {
    claimAllBtn.onclick = () => {
      const { claimedCount } = claimAllAchievementRewards(save);
      if (claimedCount > 0) {
        sound.summon(true);
        saveAndRender();
      }
    };
  }

  container.querySelectorAll('[data-ach-filter]').forEach((b) => {
    b.onclick = () => {
      achFilter = b.dataset.achFilter;
      renderHome();
    };
  });

  container.querySelectorAll('[data-claim-ach]').forEach((b) => {
    b.onclick = () => {
      if (claimAchievementReward(save, b.dataset.claimAch)) {
        sound.summon(true);
        saveAndRender();
      }
    };
  });

  container.querySelectorAll('[data-equip-badge]').forEach((b) => {
    b.onclick = () => {
      if (equipTitleBadge(save, b.dataset.equipBadge)) {
        sound.keyHit(4);
        saveAndRender();
      }
    };
  });
}

function renderPilotTab(container) {
  const nextExp = expForNextLevel(save.level);
  const pct = Math.min(100, Math.round((save.exp / nextExp) * 100));
  const availStat = getAvailableStatPoints(save);
  const totalTalent = getTotalTalentPoints(save);
  const availTalent = getAvailableTalentPoints(save);
  const paragonUnlocked = isParagonUnlocked(save);
  const availParagon = getAvailableParagonPoints(save);
  const activeKeystone = getSelectedKeystone(save);

  container.innerHTML = `
    <div class="panel">
      <div class="panel-header">
        <h3 class="panel-title ui-inline">${uiIcon('pilot', { size: 20 })}<span>機師經驗</span></h3>
        <span style="font-size:13px;color:#cbd5e1;font-weight:800;">${save.exp} / ${nextExp}</span>
      </div>
      <div class="exp-bar-wrap"><div class="exp-bar-fill" style="width:${pct}%"></div></div>
      <div class="preset-bar">
        <span class="preset-label ui-inline">${uiIcon('sparkle', { size: 15 })}<span>一鍵配點</span></span>
        ${BUILD_PRESETS.map((p) => {
          const { iconKey, text } = splitLeadingIcon(p.name);
          return `
            <button class="btn-preset ui-inline" data-preset="${p.id}" style="border-color:${p.color};color:${p.color};">
              ${iconKey ? uiIcon(iconKey, { size: 14 }) : ''}<span>${text}</span>
            </button>
          `;
        }).join('')}
        <button type="button" class="help-btn help-btn-sm" id="btn-preset-help" aria-label="一鍵配點說明">?</button>
      </div>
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
              <div class="stat-card-body">
                <div class="stat-top">
                  <span class="stat-name-wrap">
                    <span class="ui-inline" style="color:${statAccent}">${uiIcon(st.icon, { size: 19 })}<span>${st.name}</span></span>
                    <button type="button" class="help-btn help-btn-sm" data-stat-info="${st.id}" aria-label="${st.name}說明">?</button>
                  </span>
                  <span class="stat-val">+${val}</span>
                </div>
                <div class="milestone-dots" aria-label="里程碑進度">
                  ${(st.milestones || []).map((m) => {
                    const hit = val >= m.pts;
                    return `<span class="milestone-dot ui-inline ${hit ? 'hit' : ''}">${hit ? uiIcon('star', { size: 13 }) : '<span class="milestone-ring" aria-hidden="true"></span>'}<span>${m.pts}</span></span>`;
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
        <span class="panel-title-wrap">
          <h3 class="panel-title ui-inline">${uiIcon('star_burst', { size: 20 })}<span>天賦・剩餘 <span style="color:#facc15">${availTalent}</span> 點</span></h3>
          <span class="talent-cap-pill">${totalTalent}/${TALENT_POINT_CAP}</span>
          <button type="button" class="help-btn help-btn-sm" id="btn-talent-cap-help" aria-label="天賦上限說明">?</button>
        </span>
        <button class="btn-ghost ui-inline" id="btn-reset-talents">${uiIcon('retry', { size: 15 })}<span>重配</span></button>
      </div>
      <div class="talent-grid">
        ${TALENT_TREES.map((tree) => {
          const branchPts = getBranchPoints(save, tree.branch);
          const tiers = [1, 2, 3, 4];
          const treeHead = splitLeadingIcon(tree.name);
          const bgUrl = getTalentBgUrl(tree.branch);
          const keystoneNode = tree.nodes.find((n) => n.isKeystone);
          const isAwakened = Boolean(keystoneNode && getTalentRank(save, keystoneNode.id) > 0);
          const bgStateCls = isAwakened ? 'is-awakened' : branchPts > 0 ? 'is-active' : 'is-idle';
          return `
            <div class="talent-branch talent-branch-${tree.branch} talent-branch-has-bg ${branchPts > 0 ? 'has-pts' : ''} ${bgStateCls}" data-branch="${tree.branch}" style="--branch-accent:${tree.color};--branch-color:${tree.color};border-color:${branchPts > 0 ? tree.color : '#334155'}">
              ${bgUrl ? `<div class="talent-branch-bg" style="background-image:url('${bgUrl}')"></div>` : ''}
              <div class="talent-branch-head">
                <h4 class="ui-inline" style="color:${tree.color};margin:0;">${treeHead.iconKey ? uiIcon(treeHead.iconKey, { size: 18 }) : ''}<span>${treeHead.text}</span></h4>
                <span class="branch-pts-pill" style="border-color:${tree.color};color:${tree.color};">${branchPts} 點</span>
              </div>
              ${tiers.map((tier) => {
                const req = TALENT_TIER_REQ[tier] ?? 0;
                const tierUnlocked = branchPts >= req;
                const nodes = tree.nodes.filter((n) => n.tier === tier);
                const connectorHtml = tier > 1
                  ? `<div class="talent-tier-connector ${tierUnlocked ? 'is-lit' : ''}" aria-hidden="true">
                      <span class="connector-stem"></span>
                      <span class="connector-badge">${tierUnlocked ? '▼' : `🔒 ${req}`}</span>
                      <span class="connector-stem"></span>
                    </div>`
                  : '';
                const tierLabelHtml = tier === 4
                  ? `${uiIcon('star_burst', { size: 14 })}<span>終極核心</span>${tierUnlocked ? '' : `<span>・</span>${uiIcon('lock', { size: 13 })}<span>需 ${req} 點</span>`}`
                  : '';
                return `
                  ${connectorHtml}
                  <div class="talent-tier-group ${tierUnlocked ? '' : 'tier-locked'}">
                    ${tierLabelHtml ? `<div class="talent-tier-label ui-inline">${tierLabelHtml}</div>` : ''}
                    <div class="talent-tier-nodes ${tier === 4 ? 'single-node' : ''}">
                      ${nodes.map((node) => {
                        const rank = getTalentRank(save, node.id);
                        const maxRank = node.maxRank || 1;
                        const check = canAllocateTalent(save, node.id);
                        const isMaxed = rank >= maxRank;
                        const otherKeystone = Boolean(node.isKeystone && activeKeystone && activeKeystone !== node.id);
                        const nodeTitle = splitLeadingIcon(node.name);
                        const runes = node.isKeystone ? (KEYSTONE_RUNES[node.id] || []) : [];
                        const activeRuneId = node.isKeystone ? getKeystoneRune(save, node.id) : null;
                        let badgeHtml = `<span>${rank}/${maxRank}</span>`;
                        if (node.isKeystone) {
                          badgeHtml = isMaxed
                            ? `${uiIcon('star_burst', { size: 14 })}<span>核心</span>`
                            : otherKeystone
                              ? `${uiIcon('lock', { size: 13 })}<span>已選別系</span>`
                              : check.ok
                                ? `${uiIcon('sparkle', { size: 14 })}<span>選擇</span>`
                                : uiIcon('lock', { size: 13 });
                        } else if (isMaxed) {
                          badgeHtml = `${uiIcon('check', { size: 13 })}<span>${rank}/${maxRank}</span>`;
                        } else if (check.ok) {
                          badgeHtml = `<span>＋ ${rank}/${maxRank}</span>`;
                        }
                        const cls = [
                          'talent-node',
                          node.isKeystone ? 'keystone-node' : '',
                          rank > 0 ? 'unlocked' : '',
                          isMaxed ? 'maxed' : '',
                          check.ok ? 'can-add' : 'locked',
                        ].filter(Boolean).join(' ');
                        const runeBarHtml = node.isKeystone && rank > 0 && runes.length > 0
                          ? `<div class="keystone-rune-row" role="group" aria-label="核心符文切換">
                              ${runes.map((r) => `
                                <button type="button" class="rune-pill ui-inline ${activeRuneId === r.id ? 'is-active' : ''}" data-select-rune="${node.id}:${r.id}">
                                  ${uiIcon(r.icon, { size: 13 })}<span>${r.name}</span>
                                </button>
                              `).join('')}
                            </div>`
                          : '';
                        return `
                          <div class="${cls}" data-talent="${node.id}">
                            <div class="talent-node-title">
                              <span class="talent-node-name ui-inline">${nodeTitle.iconKey ? uiIcon(nodeTitle.iconKey, { size: 16 }) : ''}<span>${nodeTitle.text}</span></span>
                              <button type="button" class="help-btn help-btn-sm" data-talent-info="${node.id}" aria-label="${nodeTitle.text}說明">?</button>
                            </div>
                            <div class="talent-node-foot">
                              <span class="talent-rank-badge ui-inline">${badgeHtml}</span>
                            </div>
                            ${runeBarHtml}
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

    <div class="panel paragon-panel ${paragonUnlocked ? '' : 'is-locked'}">
      <div class="panel-header" style="${paragonUnlocked ? '' : 'margin-bottom:0;'}">
        <span class="panel-title-wrap">
          <h3 class="panel-title ui-inline">${uiIcon('crown', { size: 20 })}<span>${paragonUnlocked ? `王牌巔峰・剩餘 <span style="color:#fde047">${availParagon}</span> 點` : `王牌巔峰・${PARAGON_UNLOCK_LEVEL} 級解鎖`}</span></h3>
          <button type="button" class="help-btn help-btn-sm" id="btn-paragon-help" aria-label="王牌巔峰說明">?</button>
        </span>
        ${paragonUnlocked ? `<button class="btn-ghost ui-inline" id="btn-reset-paragon">${uiIcon('retry', { size: 15 })}<span>重配</span></button>` : `<span class="paragon-lock-pill ui-inline">${uiIcon('lock', { size: 13 })}<span>${save.level}/${PARAGON_UNLOCK_LEVEL} 級</span></span>`}
      </div>
      ${paragonUnlocked ? `
        <div class="stat-grid">
          ${PARAGON_TRACKS.map((tr) => {
            const val = save.paragonPointsSpent?.[tr.id] || 0;
            const maxed = val >= PARAGON_MAX_RANK;
            return `
              <div class="stat-card paragon-card">
                <div>
                  <div class="stat-top">
                    <span class="stat-name-wrap">
                      <span class="ui-inline" style="color:${tr.color}">${uiIcon(tr.icon, { size: 19 })}<span>${tr.name}</span></span>
                      <button type="button" class="help-btn help-btn-sm" data-paragon-info="${tr.id}" aria-label="${tr.name}說明">?</button>
                    </span>
                    <span class="stat-val" style="color:#fde047">${val}/${PARAGON_MAX_RANK}</span>
                  </div>
                </div>
                <div class="stat-btns">
                  <button class="btn-gold btn-sm" data-add-paragon="${tr.id}" data-amt="1" ${availParagon <= 0 || maxed ? 'disabled style="opacity:0.45;cursor:not-allowed"' : ''}>
                    ${maxed ? '滿級' : '＋1'}
                  </button>
                  ${availParagon >= 5 && !maxed ? `<button class="btn-ghost btn-sm" data-add-paragon="${tr.id}" data-amt="5">＋5</button>` : ''}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      ` : ''}
    </div>

    <div class="panel">
      <div class="panel-header" style="margin-bottom:8px;">
        <span class="panel-title-wrap">
          <h3 class="panel-title ui-inline">${uiIcon('target', { size: 19 })}<span>推薦特訓鍵</span></h3>
          <button type="button" class="help-btn help-btn-sm" id="btn-weak-help" aria-label="特訓鍵說明">?</button>
        </span>
        <button type="button" class="btn-primary btn-sm ui-inline" id="btn-go-weak-drill">${uiIcon('bolt', { size: 14 })}<span>去特訓</span></button>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        ${getWeakestKeyCodes(save.keyStats, save.settings?.lang || 'zh', 6).map(({ code, tier }) => {
          const k = CODE_TO_KEY[code];
          const sym = k ? (save.settings?.lang === 'en' ? k.en : `${k.zh} / ${k.en}`) : code;
          const badgeIcon = tier === 'gold' ? 'medal_gold' : tier === 'silver' ? 'medal_silver' : tier === 'bronze' ? 'medal_bronze' : 'new_badge';
          return `<span class="pill ui-inline" style="border-color:#38bdf8;">${uiIcon(badgeIcon, { size: 14 })}<span>${sym}</span></span>`;
        }).join('')}
      </div>
    </div>
  `;

  document.getElementById('btn-preset-help').onclick = () => {
    showInfoModal({
      title: '✨ 一鍵配點',
      accent: '#facc15',
      summary: '不知道怎麼配點時，點一個流派就能自動幫你配好能力與天賦！',
      items: [
        { label: '🔥 暴擊猛攻', text: '主點力量和敏捷，打字傷害更高，還能爆破清場。', state: 'accent' },
        { label: '🛡️ 鐵壁大軍', text: '主點體力與護盾天賦，拉高前排防禦與格擋。', state: 'accent' },
        { label: '⚡ 控場大砲', text: '主點能量與大砲天賦，快速充能與狂放機甲特技。', state: 'accent' },
      ],
      note: '會自動重新分配目前全部點數，隨時都可以按「重配」自由調整。',
    });
  };

  container.querySelectorAll('[data-stat-info]').forEach((b) => {
    b.onclick = (e) => {
      e.stopPropagation();
      const st = PILOT_STATS.find((x) => x.id === b.dataset.statInfo);
      if (!st) return;
      const val = save.statPointsSpent[st.id] || 0;
      showInfoModal({
        title: `${st.icon} ${st.name}`,
        badge: `目前 +${val}`,
        accent: st.color || '#38bdf8',
        summary: st.desc,
        items: (st.milestones || []).map((m) => {
          const hit = val >= m.pts;
          return {
            label: hit ? `🔓 ${m.pts} 點已解鎖` : `🔒 ${m.pts} 點解鎖`,
            text: m.label,
            state: hit ? 'active' : 'locked',
          };
        }),
      });
    };
  });

  container.querySelectorAll('[data-talent-info]').forEach((b) => {
    b.onclick = (e) => {
      e.stopPropagation();
      const id = b.dataset.talentInfo;
      let targetTree = null;
      let targetNode = null;
      for (const tree of TALENT_TREES) {
        const found = tree.nodes.find((n) => n.id === id);
        if (found) {
          targetTree = tree;
          targetNode = found;
          break;
        }
      }
      if (!targetTree || !targetNode) return;
      const rank = getTalentRank(save, targetNode.id);
      const maxRank = targetNode.maxRank || 1;
      const branchPts = getBranchPoints(save, targetTree.branch);
      const req = TALENT_TIER_REQ[targetNode.tier] ?? 0;
      const otherKeystone = Boolean(targetNode.isKeystone && activeKeystone && activeKeystone !== targetNode.id);
      const badge = targetNode.isKeystone
        ? (rank > 0 ? '🌟 已啟用・終極核心' : '終極核心・三系限選 1 個')
        : `${targetTree.name}・${rank}/${maxRank}`;
      const runes = targetNode.isKeystone ? (KEYSTONE_RUNES[targetNode.id] || []) : [];
      const activeRuneId = targetNode.isKeystone ? getKeystoneRune(save, targetNode.id) : null;
      const runeItems = runes.map((r) => ({
        label: `${activeRuneId === r.id ? '✅ 啟用符文' : '🔄 可切換'}・${r.icon} ${r.name}`,
        text: r.desc,
        state: activeRuneId === r.id ? 'active' : 'neutral',
      }));
      let note = '';
      if (otherKeystone) {
        note = '🔒 已選擇其他流派的終極核心，按「重配」可隨時更換。';
      } else if (branchPts < req) {
        note = `🔒 要先在「${targetTree.name}」點滿 ${req} 點才能解鎖（目前 ${branchPts}/${req} 點）。`;
      } else if (rank >= maxRank) {
        note = targetNode.isKeystone ? '點選卡片下方的符文按鈕可免費切換戰鬥風格！' : '✅ 已升到最高等級！';
      } else if (availTalent <= 0) {
        note = totalTalent >= TALENT_POINT_CAP
          ? `天賦點數已達 ${TALENT_POINT_CAP} 點上限，按「重配」可自由嘗試不同流派！`
          : '機師升級就能拿到更多天賦點數。';
      }
      showInfoModal({
        title: targetNode.name,
        badge,
        accent: targetTree.color,
        summary: targetNode.desc,
        items: runeItems,
        note,
      });
    };
  });

  const talentCapHelp = document.getElementById('btn-talent-cap-help');
  if (talentCapHelp) {
    talentCapHelp.onclick = () => {
      showInfoModal({
        title: '🌟 天賦配點規則',
        badge: `已獲得 ${totalTalent}/${TALENT_POINT_CAP} 點`,
        accent: '#facc15',
        summary: '每升 1 級拿到 1 點天賦，最多可拿 30 點，打造專屬流派！',
        items: [
          { label: '⚡ 階梯解鎖', text: '同一系往下點滿指定點數，連線就會亮起解鎖下一層與終極核心。', state: 'accent' },
          { label: '🔄 核心符文', text: '點亮終極核心後，可免費在兩種符文風格之間隨時切換。', state: 'active' },
          { label: '👑 王牌巔峰', text: `達 ${PARAGON_UNLOCK_LEVEL} 級起每次升級改拿王牌巔峰點數，持續強化全軍！`, state: 'neutral' },
        ],
        note: '隨時都能免費按「重配」實驗不同流派，不用怕點錯。',
      });
    };
  }

  const paragonHelp = document.getElementById('btn-paragon-help');
  if (paragonHelp) {
    paragonHelp.onclick = () => {
      showInfoModal({
        title: '👑 王牌巔峰',
        badge: paragonUnlocked ? `已解鎖・剩餘 ${availParagon} 點` : `${PARAGON_UNLOCK_LEVEL} 級解鎖`,
        accent: '#fde047',
        summary: `機師達 ${PARAGON_UNLOCK_LEVEL} 級後，每次升級都會拿到巔峰點數，自由強化四條專精路線！`,
        items: PARAGON_TRACKS.map((tr) => ({
          label: `${tr.icon} ${tr.name}`,
          text: tr.desc,
          state: 'accent',
        })),
        note: '巔峰點數同樣可以隨時免費重配。',
      });
    };
  }

  container.querySelectorAll('[data-paragon-info]').forEach((b) => {
    b.onclick = (e) => {
      e.stopPropagation();
      const tr = PARAGON_TRACKS.find((x) => x.id === b.dataset.paragonInfo);
      if (!tr) return;
      const val = save.paragonPointsSpent?.[tr.id] || 0;
      showInfoModal({
        title: `${tr.icon} ${tr.name}`,
        badge: `${val}/${PARAGON_MAX_RANK}`,
        accent: tr.color,
        summary: tr.desc,
        note: `每升 1 級（${PARAGON_UNLOCK_LEVEL} 級起）拿到 1 點巔峰點數，可隨時免費重配。`,
      });
    };
  });

  container.querySelectorAll('[data-select-rune]').forEach((b) => {
    b.onclick = (e) => {
      e.stopPropagation();
      const [ksId, runeId] = b.dataset.selectRune.split(':');
      if (setKeystoneRune(save, ksId, runeId)) {
        sound.keyHit(6);
        saveAndRender();
      }
    };
  });

  container.querySelectorAll('[data-add-paragon]').forEach((b) => {
    b.onclick = () => {
      const amt = Number(b.dataset.amt) || 1;
      if (allocateParagon(save, b.dataset.addParagon, amt)) {
        sound.keyHit(5);
        saveAndRender();
      }
    };
  });

  const resetParagonBtn = document.getElementById('btn-reset-paragon');
  if (resetParagonBtn) {
    resetParagonBtn.onclick = () => {
      resetParagon(save);
      saveAndRender();
    };
  }

  const weakHelpBtn = document.getElementById('btn-weak-help');
  if (weakHelpBtn) {
    weakHelpBtn.onclick = () => {
      showInfoModal({
        title: '🎯 推薦特訓鍵',
        accent: '#38bdf8',
        summary: '系統會自動挑出你還不熟或常按錯的鍵，按「去特訓」就能在戰鬥裡優先加強，越練越快變金鍵！',
      });
    };
  }
  const goWeakBtn = document.getElementById('btn-go-weak-drill');
  if (goWeakBtn) {
    goWeakBtn.onclick = () => {
      save.settings.typingZone = 'weak';
      activeTab = 'stages';
      saveAndRender();
    };
  }

  container.querySelectorAll('[data-preset]').forEach((b) => {
    b.onclick = () => {
      if (applyBuildPreset(save, b.dataset.preset)) {
        sound.summon(true);
        checkAndNotifyAchievements();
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
      checkAndNotifyAchievements();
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
        <h3 class="panel-title ui-inline">${uiIcon('fortress', { size: 20 })}<span>基地大砲</span></h3>
      </div>
      <div class="turret-grid">
        ${BASE_TURRETS.map((t) => {
          const unlocked = isTurretUnlocked(save, t.id);
          const selected = save.selectedTurret === t.id;
          const tLv = save.turretLevels?.[t.id] || 1;
          const tEvo = getTurretEvolutionStage(tLv);
          const tTitle = t.evolutions?.[tEvo]?.title || t.name;
          const tCost = getTurretUpgradeCost(tLv);
          const tMaxed = tLv >= 10;
          const previewUrl = getTurretSpriteUrl(t.id);
          return `
            <div class="turret-card ${selected ? 'selected' : ''} ${unlocked ? '' : 'locked-card'} ${tEvo >= 2 ? 'evo-max' : tEvo >= 1 ? 'evo-mid' : ''}" data-turret="${unlocked ? t.id : ''}" style="--turret-accent:${t.color};">
              <div class="turret-card-head">
                <div class="turret-preview-bay" data-turret-preview="${t.id}">
                  ${previewUrl
                    ? `<img class="turret-preview-img" src="${previewUrl}" alt="${tTitle}" />`
                    : uiIcon(t.icon, { size: 28 })
                  }
                  <button type="button" class="hangar-zoom-btn turret-zoom-btn" data-turret-preview-btn="${t.id}" aria-label="放大欣賞${tTitle}" title="放大欣賞">
                    ${uiIcon('zoom', { size: 12 })}
                  </button>
                </div>
                <div class="turret-card-main">
                  <div class="turret-card-title-row">
                    <span class="turret-card-name" style="color:${t.color};">${tTitle}</span>
                    <button type="button" class="help-btn help-btn-sm" data-turret-info="${t.id}" aria-label="${tTitle}說明">?</button>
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
          const isMaxLv = lv >= 20;
          const inDeck = save.deck.includes(u.id);
          const form = getActiveMechaForm(u.id, save.unitForms, lv);
          const switchable = isSwitchableMecha(u.id);
          const canSwitch = canSwitchMechaForm(u.id, lv);
          const formSpec = getMechaFormSpec(u.id);
          const effPreview = resolveEffectiveMechaStats(u, { level: lv, form, lvStep: 0.14 });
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
                  ${u.flying ? `<span class="hangar-air-badge" title="空中機甲" aria-hidden="true">${uiIcon('wing', { size: 13 })}</span>` : ''}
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
                  ${isMaxLv
                    ? `<button class="btn-ghost ui-inline ui-inline-center" style="flex:1;opacity:0.8;cursor:default;" disabled>${uiIcon('crown', { size: 15 })}<span>滿級</span></button>`
                    : `<button class="btn-gold ui-inline ui-inline-center" style="flex:1;" data-upgrade="${u.id}" ${save.gold < upCost ? 'disabled style="opacity:0.45;cursor:not-allowed"' : ''}>${uiIcon('upgrade', { size: 15 })}${uiIcon('gold', { size: 15 })}<span>${upCost}</span></button>`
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

    <div class="panel">
      <div class="panel-header">
        <span class="panel-title-wrap">
          <h3 class="panel-title ui-inline">${uiIcon('sparkle', { size: 20 })}<span>機甲合體</span></h3>
          <button type="button" class="help-btn help-btn-sm" id="btn-combine-help" aria-label="機甲合體說明">?</button>
        </span>
        <span style="font-size:14px;color:#fde047;font-weight:800;">${MECHA_COMBINERS.filter((c) => getCombinerReadiness(save, c).unlocked).length}/${MECHA_COMBINERS.length}</span>
      </div>
      <div class="combine-grid">
        ${MECHA_COMBINERS.map((c) => {
          const info = getCombinerReadiness(save, c);
          const spriteUrl = getMechaSpriteUrl(c.id, 2, null);
          const statusCls = info.ready ? 'is-ready' : info.unlocked ? 'is-bench' : 'is-locked';
          const statusText = info.ready
            ? '戰場打字召喚'
            : info.unlocked
              ? '兩機上場即可合體'
              : `兩機達 ${info.reqLevel} 級解鎖`;
          return `
            <div class="combine-card ${statusCls}" style="--unit-accent:${c.color};">
              <div class="combine-card-head">
                <div class="hangar-bay evo-max combine-bay ${info.unlocked ? '' : 'is-locked-bay'}" data-combiner-preview="${c.id}">
                  <img class="hangar-sprite" src="${spriteUrl}" alt="${c.name}" />
                  ${c.flying ? `<span class="hangar-air-badge" title="空中機甲" aria-hidden="true">${uiIcon('wing', { size: 13 })}</span>` : ''}
                  <button type="button" class="hangar-zoom-btn" data-combiner-preview-btn="${c.id}" aria-label="放大欣賞${c.name}" title="放大欣賞">
                    ${uiIcon('zoom', { size: 13 })}
                  </button>
                </div>
                <div class="combine-card-main">
                  <div class="combine-card-title-row">
                    <span class="hangar-unit-title">${c.name}</span>
                    <button type="button" class="help-btn help-btn-sm" data-combiner-info="${c.id}" aria-label="${c.name}說明">?</button>
                  </div>
                  <div class="combine-partners-row">
                    ${info.members.map((m, idx) => {
                      const mEvo = getEvolutionStage(Math.max(1, m.lv));
                      const mForm = getActiveMechaForm(m.id, save.unitForms, Math.max(1, m.lv));
                      const mUrl = getMechaSpriteUrl(m.id, mEvo, mForm);
                      return `
                        ${idx > 0 ? '<span class="combine-plus">+</span>' : ''}
                        <span class="combine-partner-pill ${m.metLevel ? 'is-met' : ''}" title="${m.name}">
                          <img class="combine-partner-thumb" src="${mUrl}" alt="${m.name}" />
                          <span>${m.owned ? `${m.lv}/${info.reqLevel}` : '未購'}</span>
                        </span>
                      `;
                    }).join('')}
                  </div>
                  <div class="combine-status-pill ${statusCls} ui-inline">
                    ${info.ready ? uiIcon('sparkle', { size: 13 }) : info.unlocked ? uiIcon('warn', { size: 13 }) : uiIcon('lock', { size: 13 })}
                    <span>${statusText}</span>
                  </div>
                </div>
              </div>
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

  container.querySelectorAll('[data-combiner-preview]').forEach((el) => {
    el.onclick = (e) => {
      e.stopPropagation();
      const c = MECHA_COMBINERS.find((x) => x.id === el.dataset.combinerPreview);
      if (!c) return;
      const info = getCombinerReadiness(save, c);
      showMechaPreviewModal({
        unit: { ...c, isCombiner: true },
        level: info.level,
        form: null,
        unlocked: info.unlocked,
        getSpriteUrl: getMechaSpriteUrl,
      });
    };
  });

  const combineHelpBtn = container.querySelector('#btn-combine-help');
  if (combineHelpBtn) {
    combineHelpBtn.onclick = () => {
      showInfoModal({
        title: '✨ 機甲合體',
        accent: '#facc15',
        summary: `把兩台合體搭檔都升到 ${COMBINE_UNLOCK_LEVEL} 級並編進同一個出戰陣容，就能在戰場上合體！`,
        items: [
          { label: '⌨️ 打字召喚', text: '兩台搭檔同時出現在戰場上時，上方會浮出金色合體字牌，打完立刻合體降臨。', state: 'accent' },
          { label: '🤖 人型獸型不限', text: '不管搭檔切成人型或獸型，都能直接觸發合體。', state: 'active' },
          { label: '⚡ 持續作戰', text: '合體巨神會一路壓制敵軍直到退場，原來的兩台搭檔也能馬上繼續補兵！', state: 'active' },
        ],
      });
    };
  }

  container.querySelectorAll('[data-combiner-info]').forEach((b) => {
    b.onclick = (e) => {
      e.stopPropagation();
      const c = MECHA_COMBINERS.find((x) => x.id === b.dataset.combinerInfo);
      if (!c) return;
      const info = getCombinerReadiness(save, c);
      const partnerNames = info.members.map((m) => m.name).join(' ＋ ');
      showInfoModal({
        title: c.name,
        badge: info.ready ? '✨ 已就緒' : info.unlocked ? '⚠️ 需同隊上場' : `🔒 需 ${info.reqLevel} 級`,
        accent: c.color,
        summary: c.desc,
        items: [
          { label: '🤝 合體搭檔', text: `${partnerNames}（兩台皆達 ${info.reqLevel} 級）`, state: info.unlocked ? 'active' : 'locked' },
          { label: `⚡ 合體特技・${c.signatureName}`, text: c.signatureDesc, state: 'accent' },
          ...info.members.map((m) => ({
            label: `${m.metLevel ? '✅' : '🔒'} ${m.name}`,
            text: m.owned ? `目前 ${m.lv} 級${m.inDeck ? '・已上場' : '・未上場'}` : '尚未購買解鎖',
            state: m.metLevel ? 'active' : 'locked',
          })),
        ],
      });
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
      const tEvo = getTurretEvolutionStage(tLv);
      const tTitle = t.evolutions?.[tEvo]?.title || t.name;
      const evoItems = (t.evolutions || []).map((ev, idx) => ({
        label: `${tEvo >= idx ? '✅' : '🔒'} ${ev.lv} 級・${ev.title}`,
        text: ev.perk,
        state: tEvo >= idx ? 'active' : 'locked',
      }));
      showInfoModal({
        title: `${t.icon} ${tTitle}`,
        badge: selected ? `✅ 使用中・${tLv} 級` : unlocked ? `${tLv} 級` : '🔒 未解鎖',
        accent: t.color,
        summary: t.desc,
        items: [
          { label: '⚡ 充能方式', text: '連續打對字就能集滿，連擊越高越快！', state: 'accent' },
          ...evoItems,
        ],
        note: unlocked ? '升到 5 級與 10 級都會解鎖全新進化特效！' : `${t.unlockGold} 金幣購買解鎖`,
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
      const eff = resolveEffectiveMechaStats(u, { level: lv, form, lvStep: 0.14 });
      const defVal = eff.def;
      const guardPct = Math.round(eff.guardChance * 100);
      const trackLabel = TRACK_LABELS[formSpec?.track] || '人型';
      const switchable = isSwitchableMecha(u.id);
      const modalItems = [
        { label: `🛡️ ${formDetail?.label || trackLabel}`, text: `防禦 ${defVal}｜格擋 ${guardPct}%`, state: 'accent' },
      ];
      if (u.flying) {
        modalItems.push({
          label: '💨 空中閃避',
          text: '飛在空中避開地面近戰，遇上敵堡主砲還有機會閃開砲擊！',
          state: 'active',
        });
      }
      if (formDetail?.passive) {
        modalItems.push({
          label: `✨ 被動・${formDetail.passive.name}`,
          text: formDetail.passive.desc,
          state: lv >= FORM_UNLOCK_LEVEL || formSpec?.track === 'switchable_humanoid' ? 'active' : 'locked',
        });
      }
      modalItems.push(
        { label: `⚡ 特技・${u.signatureName}`, text: u.signatureDesc, state: 'accent' },
        ...u.evolutions.slice(1).map((ev, i) => {
          const idx = i + 1;
          return {
            label: `${evo >= idx ? '✅' : '🔒'} ${ev.lv} 級・${ev.title}`,
            text: ev.perk,
            state: evo >= idx ? 'active' : 'locked',
          };
        }),
      );
      const combiner = getUnitCombiner(u.id);
      if (combiner) {
        const partnerId = combiner.members.find((id) => id !== u.id);
        const partnerDef = MECHA_UNITS.find((x) => x.id === partnerId);
        const cInfo = getCombinerReadiness(save, combiner);
        modalItems.push({
          label: `${cInfo.unlocked ? '✨' : '🔒'} 機甲合體・${combiner.name}`,
          text: `與${partnerDef?.name || partnerId}都達 ${combiner.unlockLevel} 級可於戰場合體`,
          state: cInfo.unlocked ? 'active' : 'locked',
        });
      }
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
        checkAndNotifyAchievements();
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
        checkAndNotifyAchievements();
        saveAndRender();
      }
    };
  });

  container.querySelectorAll('[data-unlock-unit]').forEach((b) => {
    b.onclick = () => {
      const u = MECHA_UNITS.find((x) => x.id === b.dataset.unlockUnit);
      if (unlockUnitWithGold(save, u)) {
        sound.summon(true);
        checkAndNotifyAchievements();
        saveAndRender();
      }
    };
  });

  container.querySelectorAll('[data-upgrade]').forEach((b) => {
    b.onclick = () => {
      const id = b.dataset.upgrade;
      const lv = save.unitLevels[id] || 1;
      if (lv >= 20) return;
      const cost = getUnitUpgradeCost(lv, id);
      if (save.gold < cost) return;
      save.gold -= cost;
      save.unitLevels[id] = lv + 1;
      sound.summon(lv + 1 === 5 || lv + 1 === 10);
      checkAndNotifyAchievements();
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
// BATTLE SCREEN
// ============================================================
function startBattle(stage) {
  closeInfoModal();
  closeMechaPreviewModal();
  closeStarHelpModal();
  document.body.classList.add('in-battle');
  delete document.body.dataset.lobbyTab;
  if (activeRenderer) {
    activeRenderer.destroy();
    activeRenderer = null;
  }

  const kbMode = getEffectiveKbMode(save);
  const kbDef = KB_MODES[kbMode] || KB_MODES.guide;
  const kbCollapsed = kbMode === 'blind';
  save.settings.kbMode = kbMode;
  save.settings.kbCollapsed = kbCollapsed;
  const autoDeploy = save.settings.autoDeploy !== false;

  appEl.innerHTML = `
    <div class="battle-shell ${kbCollapsed ? 'kb-collapsed' : ''} ${stage.isDemon ? 'battle-demon' : ''}" id="battle-shell">
      <div class="battle-hud">
        <div class="hud-group">
          <button class="icon-btn ui-inline" id="btn-exit-battle">${uiIcon('back', { size: 15 })}<span>離開</span></button>
          <button class="icon-btn icon-btn-sq ${save.settings.bgm ? '' : 'is-off'}" id="btn-battle-bgm" title="背景音樂" aria-label="背景音樂">${uiIcon('bgm', { size: 17 })}</button>
          <button class="icon-btn ui-inline ${autoDeploy ? 'is-on' : ''}" id="btn-auto-deploy" title="自動出兵"><span id="btn-auto-icon" class="ui-inline">${uiIcon(autoDeploy ? 'mecha' : 'manual', { size: 16 })}</span><span id="btn-auto-val">${autoDeploy ? '自動' : '手動'}</span></button>
          <button class="icon-btn ui-inline ${kbMode !== 'guide' ? 'is-on' : ''}" id="btn-toggle-kb" title="切換提示 / 半盲 / 盲打"><span id="btn-kb-icon" class="ui-inline">${uiIcon(kbDef.icon, { size: 16 })}</span><span id="btn-kb-val">${kbDef.label}</span></button>
          <strong style="font-size:15px;color:${stage.isDemon ? '#e879f9' : '#fde047'};">${stage.name}</strong>
          <span class="pill pill-lv ui-inline" id="hud-combo"><span id="hud-combo-icon" class="ui-inline">${uiIcon('flame', { size: 15 })}</span><span id="hud-combo-val">0</span></span>
          ${stage.isTraining ? `<span class="pill pill-star ui-inline" id="hud-training">${uiIcon(stage.trainingKind === 'sprint' ? 'timer' : 'wave', { size: 15 })}<span id="hud-training-val">${stage.trainingKind === 'sprint' ? '60秒' : '第 1 波'}</span></span>` : ''}
        </div>
        <div class="hud-group">
          <div class="energy-box ui-inline" id="hud-energy">${uiIcon('bolt', { size: 16 })}<span id="hud-energy-val">95/240</span></div>
          <button class="wallet-btn ui-inline" id="btn-wallet" title="升級能量爐">${uiIcon('battery', { size: 16 })}<span id="btn-wallet-up" class="ui-inline">${uiIcon('upgrade', { size: 13 })}</span><span id="btn-wallet-val">75</span></button>
          <button class="cannon-btn ui-inline" id="btn-cannon"><span id="btn-cannon-icon" class="ui-inline">${uiIcon('bolt', { size: 16 })}</span><span id="btn-cannon-val">0%</span></button>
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
  const energyValEl = document.getElementById('hud-energy-val');
  const comboEl = document.getElementById('hud-combo');
  const comboIconEl = document.getElementById('hud-combo-icon');
  const comboValEl = document.getElementById('hud-combo-val');
  const trainingValEl = document.getElementById('hud-training-val');
  const walletBtn = document.getElementById('btn-wallet');
  const walletUpEl = document.getElementById('btn-wallet-up');
  const walletValEl = document.getElementById('btn-wallet-val');
  const cannonBtn = document.getElementById('btn-cannon');
  const cannonIconEl = document.getElementById('btn-cannon-icon');
  const cannonValEl = document.getElementById('btn-cannon-val');
  const autoBtn = document.getElementById('btn-auto-deploy');
  const autoIconEl = document.getElementById('btn-auto-icon');
  const autoValEl = document.getElementById('btn-auto-val');
  const kbToggleBtn = document.getElementById('btn-toggle-kb');
  const kbIconEl = document.getElementById('btn-kb-icon');
  const kbValEl = document.getElementById('btn-kb-val');

  const renderer = new BattleRenderer(canvas);
  activeRenderer = renderer;

  virtualKb = new VirtualKeyboardUI(kbEl, (code, opts) => {
    if (activeBattle) activeBattle.handleKeyCode(code, opts);
  });

  let cardRefs = null;
  let lastEnergyStr = '';
  let lastEnergyVal = 0;
  let energyPopTimer = null;
  let lastComboStr = '';
  let lastFeverActive = false;
  let lastTrainingStr = '';
  let lastWalletStr = '';
  let lastWalletMax = false;
  let lastCannonTurretId = '';
  let lastCannonLabel = '';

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
      const spriteUrl = getMechaSpriteUrl(c.def.id, c.evoStage, c.form);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'b-card b-card-compact';
      btn.dataset.cardIdx = String(idx);
      btn.setAttribute('aria-pressed', 'false');
      btn.title = '點選優先出兵';
      btn.innerHTML = `
        <div class="cd-wave-mask" style="transform:scaleY(0)"></div>
        <span class="b-card-pin" aria-hidden="true">${uiIcon('target', { size: 13 })}</span>
        <div class="b-card-charge" style="transform:scaleX(0)"></div>
        <img class="b-card-thumb" src="${spriteUrl}" alt="${evoTitle}" />
        <div class="b-card-info">
          <span class="b-card-name">${evoTitle}</span>
          <div class="b-card-meta">
            <span class="ui-inline" style="color:${c.def.color};gap:2px;">${uiIcon('bolt', { size: 12 })}<span>${c.cost}</span></span>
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
    onAchievementCheck: (ctx) => {
      checkAndNotifyAchievements(ctx);
    },
    onHudUpdate: (hud) => {
      const energyStr = `${hud.energy}/${hud.maxEnergy}`;
      if (energyStr !== lastEnergyStr) {
        energyValEl.textContent = energyStr;
        if (lastEnergyStr && hud.energy > lastEnergyVal) {
          energyEl.classList.add('energy-pop');
          clearEnergyPopTimer();
          energyPopTimer = setTimeout(() => energyEl.classList.remove('energy-pop'), 180);
        }
        lastEnergyVal = hud.energy;
        lastEnergyStr = energyStr;
      }
      const feverActive = (hud.feverTimer || 0) > 0;
      if (feverActive !== lastFeverActive) {
        comboIconEl.innerHTML = uiIcon(feverActive ? 'bolt' : 'flame', { size: 15 });
        comboEl.classList.toggle('pill-fever', feverActive);
        shellEl.classList.toggle('is-fever', feverActive);
        lastFeverActive = feverActive;
      }
      const comboStr = feverActive ? `狂熱 ${hud.combo}` : String(hud.combo);
      if (comboStr !== lastComboStr) {
        comboValEl.textContent = comboStr;
        lastComboStr = comboStr;
      }
      if (trainingValEl) {
        const tStr = hud.trainingKind === 'sprint'
          ? `${Math.ceil(hud.sprintRemaining || 0)}秒・${hud.hits || 0} 鍵`
          : `第 ${hud.endlessWave || 1} 波`;
        if (tStr !== lastTrainingStr) {
          trainingValEl.textContent = tStr;
          lastTrainingStr = tStr;
        }
      }

      const walletIsMax = hud.walletLevel >= hud.maxWalletLevel;
      const walletLabel = walletIsMax ? '滿級' : String(hud.walletCost);
      if (walletLabel !== lastWalletStr || walletIsMax !== lastWalletMax) {
        walletUpEl.hidden = walletIsMax;
        walletValEl.textContent = walletLabel;
        lastWalletStr = walletLabel;
        lastWalletMax = walletIsMax;
      }
      walletBtn.disabled = walletIsMax || hud.energy < hud.walletCost;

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
          overheated: hud.overheatTimer > 0,
          kbMode: getEffectiveKbMode(save),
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
      const wasDemonUnlocked = isDemonModeUnlocked(save);
      const leveledUp = addPilotExp(save, res.bonusExp);
      save.gold += res.goldReward;
      let unlocks = { newUnits: [], newTurrets: [] };
      let isNewRecord = false;
      const curLang = save.settings?.lang || 'zh';

      if (stage.isTraining) {
        if (stage.trainingKind === 'sprint') {
          if (!save.bestSprintHits) save.bestSprintHits = { zh: 0, en: 0 };
          if (res.hits > (save.bestSprintHits[curLang] || 0)) {
            save.bestSprintHits[curLang] = res.hits;
            isNewRecord = true;
          }
        } else if (stage.trainingKind === 'endless') {
          if ((res.endlessWave || 1) > (save.bestEndlessWave || 0)) {
            save.bestEndlessWave = res.endlessWave || 1;
            isNewRecord = true;
          }
        }
      } else if (res.victory) {
        if (res.kbMode === 'fade' || res.kbMode === 'blind') {
          if (!save.blindClearedStages) save.blindClearedStages = {};
          save.blindClearedStages[stage.id] = true;
        }
        if (stage.isDemon) {
          if (!save.demonStageStars) save.demonStageStars = {};
          const num = stage.demonStageNum || 1;
          save.demonStageStars[num] = Math.max(save.demonStageStars[num] || 0, res.stars);
        } else {
          save.stageStars[stage.id] = Math.max(save.stageStars[stage.id] || 0, res.stars);
          unlocks = syncStageUnlocks(save, stage.id);
        }
      }

      recordBattleDailyProgress(save, res);
      const demonJustUnlocked = !wasDemonUnlocked && isDemonModeUnlocked(save);
      const newAchievements = checkAndNotifyAchievements(res);
      persistSave(save);
      showResultModal(stage, res, leveledUp, unlocks, newAchievements, demonJustUnlocked, isNewRecord);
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
    autoIconEl.innerHTML = uiIcon(next ? 'mecha' : 'manual', { size: 16 });
    autoValEl.textContent = next ? '自動' : '手動';
    autoBtn.classList.toggle('is-on', next);
    autoBtn.blur();
    persistSave(save);
  };
  kbToggleBtn.onclick = () => {
    const order = ['guide', 'fade', 'blind'];
    const cur = getEffectiveKbMode(save);
    const next = order[(order.indexOf(cur) + 1) % order.length];
    const nextDef = KB_MODES[next];
    save.settings.kbMode = next;
    save.settings.kbCollapsed = next === 'blind';
    shellEl.classList.toggle('kb-collapsed', save.settings.kbCollapsed);
    kbIconEl.innerHTML = uiIcon(nextDef.icon, { size: 16 });
    kbValEl.textContent = nextDef.label;
    kbToggleBtn.classList.toggle('is-on', next !== 'guide');
    kbToggleBtn.blur();
    if (activeBattle) {
      activeBattle.setKbMode(next);
    }
    persistSave(save);
    if (activeRenderer) activeRenderer.resize();
    if (activeBattle) {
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
      if (e.repeat) return;
      activeBattle.handleKeyCode(e.code, { fromVirtual: false });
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

function showResultModal(stage, res, leveledUp, unlocks, newAchievements = [], demonJustUnlocked = false, isNewRecord = false) {
  const modal = document.createElement('div');
  modal.className = 'modal-backdrop';
  const isSprint = stage.trainingKind === 'sprint';
  const isEndless = stage.trainingKind === 'endless';
  const sprintRank = isSprint ? getSprintRank(res.hits || 0) : null;
  const starHtml = isSprint
    ? `<span class="ui-inline ui-inline-center" style="font-size:22px;font-weight:900;color:${sprintRank.color};">${uiIcon(sprintRank.icon, { size: 26 })}<span>${sprintRank.name}</span></span>`
    : isEndless
      ? `<span class="ui-inline ui-inline-center" style="font-size:22px;font-weight:900;color:#fde047;">${uiIcon('wave', { size: 24 })}<span>守住第 ${res.endlessWave || 1} 波</span></span>`
      : res.victory
        ? uiStars(res.stars, 3, 28)
        : uiIcon('shield', { size: 30 });
  const unlockedNames = [
    ...(unlocks?.newUnits || []).map((u) => u.name),
    ...(unlocks?.newTurrets || []).map((t) => t.name),
  ];

  // Variable Reward (RPE): 1-click mystery crate only on stage clear or qualified training run (1/3 chance of 0!)
  // Uses unmultiplied rawBaseGold * repeatMult * accMult to avoid double-multiplying difficulty/blind bonuses.
  const showChest = canClaimMysteryChest(res);
  const rawBase = res.rawBaseGold ?? stage.rewardGold ?? 120;
  const crateBaseGold = Math.round(rawBase * (res.repeatMult ?? 1) * (res.accMult ?? 1));
  const chestPool = showChest ? buildMysteryChestPool(crateBaseGold, res.earnedExp) : [];

  const sprintQualified = isSprint && showChest;
  const endlessQualified = isEndless && showChest;
  const titleIcon = isSprint
    ? (sprintQualified ? 'timer' : 'shield')
    : isEndless
      ? 'infinity'
      : res.victory
        ? (stage.isDemon ? 'crown' : 'celebrate')
        : 'shield';
  const titleLabel = isSprint
    ? (sprintQualified ? '極速挑戰完成！' : '再試一次！')
    : isEndless
      ? '防線結算！'
      : res.victory
        ? (stage.isDemon ? '魔王討伐！' : '任務勝利！')
        : '再試一次！';
  const titleColor = (isSprint ? sprintQualified : isEndless ? endlessQualified : res.victory)
    ? '#fde047'
    : '#f87171';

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
    <div class="modal-card ${stage.isDemon ? 'modal-demon' : ''}">
      <h2 class="ui-inline ui-inline-center" style="color:${titleColor}">
        ${uiIcon(titleIcon, { size: 24 })}<span>${titleLabel}</span>
      </h2>
      <div class="result-stars-row">${starHtml}</div>
      ${isNewRecord ? `<div class="unlock-banner ui-inline ui-inline-center">${uiIcon('celebrate', { size: 16 })}<span>打破個人最高紀錄！</span></div>` : ''}
      ${bonusMultHtml}
      ${demonJustUnlocked ? `<div class="unlock-banner demon-unlock-banner ui-inline ui-inline-center">${uiIcon('crown', { size: 16 })}<span>解鎖「魔王級」挑戰！</span></div>` : ''}
      ${unlockedNames.length > 0 ? `<div class="unlock-banner ui-inline ui-inline-center">${uiIcon('unlock', { size: 16 })}<span>解鎖：${unlockedNames.join('、')}</span></div>` : ''}
      ${newAchievements.length > 0 ? `<div class="unlock-banner ui-inline ui-inline-center">${uiIcon('trophy', { size: 16 })}<span>成就：${newAchievements.map((a) => a.name).join('、')}</span></div>` : ''}
      ${leveledUp > 0 ? `<div class="ui-inline ui-inline-center" style="font-size:15px;color:#4ade80;font-weight:900;margin-bottom:6px;">${uiIcon('levelup', { size: 18 })}<span>機師升到 ${save.level} 級！</span></div>` : ''}
      <div class="modal-stats">
        <div class="ui-inline ui-inline-center">${uiIcon('gold', { size: 16 })}<span>+${res.goldReward}</span></div>
        <div class="ui-inline ui-inline-center">${uiIcon('sparkle', { size: 16 })}<span>經驗 +${res.earnedExp}</span></div>
        <div class="ui-inline ui-inline-center">${uiIcon('target', { size: 16 })}<span>${res.accuracy}%</span></div>
        <div class="ui-inline ui-inline-center">${isSprint ? `${uiIcon('keyboard', { size: 16 })}<span>${res.hits} 鍵</span>` : `${uiIcon('flame', { size: 16 })}<span>連擊 ${res.maxCombo}</span>`}</div>
      </div>
      ${showChest ? `
        <div class="mystery-chest-panel" id="mystery-chest-panel">
          <div class="mystery-chest-title ui-inline ui-inline-center">${uiIcon('gift', { size: 16 })}<span>戰利品三選一</span></div>
          <div class="mystery-chest-row">
            ${chestPool.map((_, idx) => `<button type="button" class="chest-crate-btn" data-chest-idx="${idx}" aria-label="開啟寶箱">${uiIcon('gift', { size: 28 })}</button>`).join('')}
          </div>
          <div class="mystery-chest-result ui-inline ui-inline-center" id="mystery-chest-result"></div>
        </div>
      ` : ''}
      <div class="modal-actions">
        <button class="btn-primary ui-inline" id="btn-retry">${uiIcon('retry', { size: 16 })}<span>再玩</span></button>
        ${newAchievements.length > 0
          ? `<button class="btn-gold ui-inline" id="btn-to-ach">${uiIcon('trophy', { size: 16 })}<span>領獎</span></button>`
          : `<button class="btn-gold ui-inline" id="btn-to-pilot">${uiIcon('bolt', { size: 16 })}<span>強化</span></button>`
        }
        <button class="btn-ghost ui-inline" id="btn-to-home">${uiIcon('map', { size: 16 })}<span>出擊</span></button>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  if (showChest) {
    let chestOpened = false;
    const resultEl = modal.querySelector('#mystery-chest-result');
    const crateBtns = [...modal.querySelectorAll('[data-chest-idx]')];
    crateBtns.forEach((btn) => {
      btn.onclick = () => {
        if (chestOpened) return;
        chestOpened = true;
        const pickedIdx = Number(btn.dataset.chestIdx);
        const prize = chestPool[pickedIdx];
        if (prize.gold > 0) save.gold += prize.gold;
        if (prize.exp > 0) addPilotExp(save, prize.exp);
        persistSave(save);
        if (prize.isEmpty) sound.keyMiss();
        else sound.summon(true);
        crateBtns.forEach((b, i) => {
          const item = chestPool[i];
          const isPicked = i === pickedIdx;
          const detailHtml = (item.detailLines || [])
            .map((line) => `<span class="chest-crate-val">${line}</span>`)
            .join('');
          b.disabled = true;
          b.setAttribute('aria-label', `${isPicked ? '已選中' : '未選中'}：${item.label}`);
          b.innerHTML = `
            ${isPicked ? '<span class="chest-crate-badge">已選</span>' : ''}
            <span class="chest-crate-icon">${uiIcon(item.icon, { size: 24 })}</span>
            <span class="chest-crate-name">${item.shortTitle || ''}</span>
            <span class="chest-crate-details">${detailHtml}</span>
          `;
          if (isPicked) {
            b.classList.add(prize.isEmpty ? 'is-picked-empty' : 'is-picked');
          } else {
            b.classList.add('is-unpicked', `is-unpicked-${item.id}`);
          }
        });
        if (resultEl) {
          resultEl.classList.toggle('is-empty', Boolean(prize.isEmpty));
          resultEl.innerHTML = prize.isEmpty
            ? `${uiIcon('empty_box', { size: 16 })}<span>哎呀空箱！大獎差一點就選到了！</span>`
            : `${uiIcon('celebrate', { size: 16 })}<span>開出：${prize.label}！</span>`;
        }
      };
    });
  }

  modal.querySelector('#btn-retry').onclick = () => {
    modal.remove();
    startBattle(stage);
  };
  const pilotBtn = modal.querySelector('#btn-to-pilot');
  if (pilotBtn) {
    pilotBtn.onclick = () => {
      modal.remove();
      activeBattle = null;
      activeTab = 'pilot';
      sound.startBgm('lobby', 'lobby');
      renderHome();
    };
  }
  const achBtn = modal.querySelector('#btn-to-ach');
  if (achBtn) {
    achBtn.onclick = () => {
      modal.remove();
      activeBattle = null;
      activeTab = 'achievements';
      sound.startBgm('lobby', 'lobby');
      renderHome();
    };
  }
  modal.querySelector('#btn-to-home').onclick = () => {
    modal.remove();
    activeBattle = null;
    activeTab = 'stages';
    stageMode = stage.isDemon ? 'demon' : stage.isTraining ? 'training' : 'normal';
    sound.startBgm('lobby', 'lobby');
    renderHome();
  };
}

// Initial boot
renderHome();
