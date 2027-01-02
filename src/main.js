import './style.css';
import brandLogoUrl from './assets/brand_logo.webp';

const faviconEl = typeof document !== 'undefined' ? document.getElementById('app-favicon') : null;
if (faviconEl) faviconEl.href = brandLogoUrl;
import {
  MECHA_UNITS,
  MECHA_COMBINERS,
  COMBINE_UNLOCK_LEVEL,
  BASE_MAX_LEVEL,
  FORTRESS_UPGRADES,
  BASE_FORT_DEF,
  BASE_PASSIVE_MAX_LEVEL,
  BASE_PASSIVE_SKILLS,
  ENEMY_BASE_PASSIVE_SKILLS,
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
  BOSS_SKILLS,
  getStageGimmickDef,
  getEnemyCannonDef,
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
  getLocalDateString,
  loadSave,
  persistSave,
  resetSave,
  exportSaveCode,
  importSaveCode,
  importSaveObject,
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
  isStageUnlocked,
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
  getBaseStats,
  getFortressUpgradeCost,
  upgradeFortressStat,
  isBaseSkillUnlocked,
  getBaseSkillStats,
  getBaseSkillUpgradeCost,
  unlockBaseSkillWithGold,
  upgradeBaseSkillLevel,
  getEvolutionStage,
  isUnitUnlocked,
  isTurretUnlocked,
  getCombinerReadiness,
  getCombinerPreviewStats,
  getCombinerStarRows,
  getUnitCombiners,
  applyCombinerForms,
  unlockCombinerWithGold,
  syncStageUnlocks,
  getUnitUnlockCost,
  unlockUnitWithGold,
  unlockTurretWithGold,
  getEffectiveKbMode,
  getRewardMultiplier,
  getStagePreviewGold,
  ensureDailyState,
  isDailyBountyStage,
  isDailyBountyActive,
  claimDailyBounty,
  recordBattleDailyProgress,
  getDailyMissionRewardGold,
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
import {
  getMechaSpriteUrl,
  getPlayerBaseSpriteUrl,
  getStageBgUrl,
  getTalentBgUrl,
  getTurretSpriteUrl,
  preloadBattleSprites,
} from './engine/sprites.js';
import { BattleRenderer } from './engine/renderer.js';
import { BattleEngine } from './engine/battle.js';
import { VirtualKeyboardUI } from './ui/keyboard.js';
import { showInfoModal, closeInfoModal } from './ui/infoModal.js';
import {
  showMechaPreviewModal,
  showTurretPreviewModal,
  showBasePreviewModal,
  closeMechaPreviewModal,
} from './ui/mechaPreviewModal.js';
import { openStarHelpModal, closeStarHelpModal } from './ui/starHelpModal.js';
import {
  renderSaveTab as renderSharedSaveTab,
  bindFirstGestureAudioUnlock,
  updateCloudStatusPill,
  renderTopbarPilotPillHtml,
  updateTopbarPilotCloudStatus,
} from './ui/sharedSaveTab.js';
import { showCloudConflictModal, closeCloudConflictModal } from './ui/cloudConflictModal.js';
import { openModal, closeModalById } from './ui/sharedModal.js';
import { createCloudSyncController } from './engine/cloudSave.js';
import {
  DEV_PRESETS,
  isDevModeActive,
  getNonDevUrl,
  buildDevPresetSave,
  applyDevUnlockAllModes,
  addDevGold,
  addDevPilotLevels,
} from './engine/devMode.js';
import { createClassicBattleHud, createIconSwitcher } from './ui/battleHud.js';
import { initHoverTooltips, hideHoverTooltip } from './ui/hoverTooltip.js';
import { uiIcon, uiStars, splitLeadingIcon } from './ui/icons.js';
import { CONQUEST_STRONGHOLDS, CONQUEST_CACHES } from './data/conquestData.js';
import {
  isConquestUnlocked,
  ensureConquestState,
  getConquestNoticeSummary,
  getCapturedCount,
  getClearedRegions,
  applyConquestVictory,
  recordConquestBattleActivity,
  buildConquestStageConfig,
} from './engine/conquest.js';
import { renderConquestView } from './ui/conquestMap.js';

const appEl = document.getElementById('app');
const DEV_MODE = isDevModeActive();

let save = loadSave();
ensureDailyState(save);
ensureConquestState(save, getLocalDateString());
sound.setMuted(save.settings.muted);
sound.setBgmEnabled(save.settings.bgm);
sound.ttsEnabled = save.settings.tts;

// Backfill any retroactive achievements on load without spamming toast
if (evaluateAchievements(save).length > 0) {
  persistSave(save);
}

let activeTab = 'stages'; // 'stages' | 'pilot' | 'hangar' | 'achievements' | 'save'
let stageMode = 'normal'; // 'normal' | 'conquest' | 'training' | 'demon'
let zoneDrawerOpen = false;
let conquestRegionId = 'r1';
let conquestSelectedNodeId = null;
let conquestFogHint = '';
let conquestRecentAnim = null;
let achFilter = 'all'; // 'all' | 'ready' | category name
let combineFilter = 'human_human'; // 'human_human' | 'beast_beast' | 'beast_human'
let activeBattle = null;
let activeBattleHud = null;
let activeRenderer = null;
let virtualKb = null;
let battleKeyListener = null;
let saveNotice = '';
const sessionRecentPromptKeys = [];
const toastTimers = new Set();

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

function scheduleToastTimer(fn, ms) {
  const id = setTimeout(() => {
    toastTimers.delete(id);
    fn();
  }, ms);
  toastTimers.add(id);
  return id;
}

function clearAchievementToasts() {
  for (const id of toastTimers) {
    clearTimeout(id);
  }
  toastTimers.clear();
  const layer = document.getElementById('achievement-toast-layer');
  if (layer) layer.innerHTML = '';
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
    scheduleToastTimer(() => {
      layer.appendChild(el);
      requestAnimationFrame(() => el.classList.add('show'));
      scheduleToastTimer(() => {
        el.classList.remove('show');
        scheduleToastTimer(() => el.remove(), 260);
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

bindFirstGestureAudioUnlock({
  sound,
  getSave: () => save,
  isInBattle: () => Boolean(activeBattle),
});
initHoverTooltips();

function applyImportedSave(nextSave) {
  save = nextSave;
  ensureDailyState(save);
  ensureConquestState(save, getLocalDateString());
  sound.setMuted(save.settings.muted);
  sound.setBgmEnabled(save.settings.bgm);
  sound.ttsEnabled = save.settings.tts;
  if (save.settings.bgm && !save.settings.muted && !activeBattle) {
    sound.startBgm('lobby', 'lobby');
  }
}

let cloudSync = null;

function openCloudConflict(conflictRes) {
  if (activeBattle) return;
  showCloudConflictModal({
    localSave: save,
    remoteSave: conflictRes.remoteSave,
    remoteUpdatedAt: conflictRes.remoteUpdatedAt,
    onChooseCloud: () => {
      try {
        const nextSave = importSaveObject(conflictRes.remoteSave);
        applyImportedSave(nextSave);
        cloudSync.setStatus('synced');
        saveNotice = '☁️ 已載入雲端進度';
        renderHome();
      } catch (err) {
        saveNotice = '⚠️ 載入雲端進度失敗：' + err.message;
        renderHome();
      }
    },
    onChooseLocal: async () => {
      await cloudSync.syncNow(save, { force: true, knownRemoteRev: conflictRes.remoteRev });
      saveNotice = '☁️ 已用這台電腦的進度覆蓋雲端';
      if (!activeBattle) renderHome();
    },
  });
}

cloudSync = DEV_MODE
  ? {
      checkOnBoot: async () => {},
      markDirtyAndSchedule: () => {},
      cancelPending: () => {},
      syncNow: async () => ({ ok: false }),
      setStatus: () => {},
      getStatus: () => 'disabled',
    }
  : createCloudSyncController({
      mode: 'classic',
      getSave: () => save,
      onAutoPull: (res) => {
        try {
          const nextSave = importSaveObject(res.remoteSave);
          applyImportedSave(nextSave);
          saveNotice = '☁️ 已自動同步雲端最新進度';
          if (!activeBattle) renderHome();
        } catch {
          // Ignore malformed cloud snapshot on boot
        }
      },
      onConflict: openCloudConflict,
      onStatusChange: (status) => {
        if (!activeBattle) {
          updateTopbarPilotCloudStatus({ status, save, mode: 'classic' });
          if (activeTab === 'save') {
            updateCloudStatusPill(status);
          }
        }
      },
    });

void cloudSync.checkOnBoot();

function openDevToolsModal() {
  if (!DEV_MODE) return;
  const handle = openModal({
    id: 'dev-tools-modal',
    html: `
      <div class="modal-card dev-modal-card">
        <div class="info-modal-head">
          <h2>🛠️ 開發者測試工具</h2>
          <button type="button" class="icon-btn icon-btn-sq" id="btn-dev-close" aria-label="關閉">✕</button>
        </div>
        <div class="dev-notice">獨立測試存檔運作中，不會影響正式進度與雲端存檔。</div>
        <div class="dev-section-title">套用戰力預設檔</div>
        <div class="dev-modal-grid">
          ${DEV_PRESETS.map((p) => `
            <button type="button" class="btn-secondary dev-preset-btn" data-dev-preset="${p.id}">
              <strong>${p.name}</strong>
              <span>${p.desc}</span>
            </button>
          `).join('')}
        </div>
        <div class="dev-section-title">快速進入決戰關卡</div>
        <div class="dev-btn-row">
          <button type="button" class="btn-demon" id="btn-dev-go-d5">👑 直打魔王 5（終焉黑曜城）</button>
          <button type="button" class="btn-demon" id="btn-dev-go-d6">👑 直打魔王 6（紅月妖城）</button>
        </div>
        <div class="dev-section-title">進度與資源捷徑</div>
        <div class="dev-btn-row">
          <button type="button" class="btn-primary" id="btn-dev-unlock-all">解鎖全模式</button>
          <button type="button" class="btn-gold" id="btn-dev-add-gold">+10,000 金幣</button>
          <button type="button" class="btn-primary" id="btn-dev-add-lv">指揮官 +5 級</button>
          <button type="button" class="btn-ghost" id="btn-dev-reset">重設測試存檔</button>
          <button type="button" class="btn-ghost" id="btn-dev-exit">離開測試模式</button>
        </div>
      </div>
    `,
  });
  if (!handle) return;
  const { modal, close } = handle;
  modal.querySelector('#btn-dev-close').onclick = close;
  modal.querySelectorAll('[data-dev-preset]').forEach((btn) => {
    btn.onclick = () => {
      const next = buildDevPresetSave(btn.dataset.devPreset, save);
      applyImportedSave(next);
      persistSave(save);
      stageMode = 'demon';
      saveNotice = '';
      close();
      renderHome();
    };
  });
  modal.querySelector('#btn-dev-go-d5').onclick = () => {
    close();
    startBattle(DEMON_STAGES[4]);
  };
  modal.querySelector('#btn-dev-go-d6').onclick = () => {
    close();
    startBattle(DEMON_STAGES[5]);
  };
  modal.querySelector('#btn-dev-unlock-all').onclick = () => {
    applyDevUnlockAllModes(save);
    stageMode = 'demon';
    saveAndRender();
    close();
  };
  modal.querySelector('#btn-dev-add-gold').onclick = () => {
    addDevGold(save, 10000);
    saveAndRender();
  };
  modal.querySelector('#btn-dev-add-lv').onclick = () => {
    addDevPilotLevels(save, 5);
    saveAndRender();
  };
  modal.querySelector('#btn-dev-reset').onclick = () => {
    save = resetSave();
    applyImportedSave(save);
    saveNotice = '已重設獨立測試存檔';
    close();
    renderHome();
  };
  modal.querySelector('#btn-dev-exit').onclick = () => {
    if (typeof window !== 'undefined') {
      window.location.href = getNonDevUrl(window.location.href);
    }
  };
}

function saveAndRender() {
  persistSave(save);
  cloudSync.markDirtyAndSchedule(save, { immediate: false });
  if (!activeBattle) renderHome();
}

// ============================================================
// HOME / LOBBY SCREENS (出擊 / 強化 / 機甲 / 成就 / 存檔)
// ============================================================
function renderHome() {
  closeInfoModal();
  closeMechaPreviewModal();
  closeCloudConflictModal();
  closeModalById('dev-tools-modal');
  hideHoverTooltip();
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
        ${DEV_MODE ? '<button type="button" class="pill pill-dev" id="btn-dev-tools" title="開啟開發者測試工具">🛠️ 測試</button>' : ''}
        <a class="mode-switch-link ui-inline" href="./pvz.html" title="多路防線守城">${uiIcon('switch', { size: 15 })}<span>守城模式</span></a>
        ${renderTopbarPilotPillHtml({
          save,
          badgeIcon: badgePrefix,
          mode: 'classic',
          cloudStatus: cloudSync?.getStatus?.(),
          cloudAvailable: DEV_MODE ? false : undefined,
        })}
        <span class="pill pill-gold">${uiIcon('gold', { size: 16 })}<span>${save.gold}</span></span>
        <button class="pill pill-star pill-help" id="btn-star-help" type="button" aria-label="關卡星數說明">${uiIcon('star', { size: 16 })}<span>${totalStars}/${STAGES.length * 3}</span><span class="help-dot" aria-hidden="true">?</span></button>
        ${demonUnlocked || demonStars > 0 ? `<span class="pill pill-demon" title="魔王級星數">${uiIcon('crown', { size: 16 })}<span>${demonStars}/${DEMON_STAGES.length * 3}</span></span>` : ''}
        <button class="icon-btn icon-btn-sq ${save.settings.bgm ? '' : 'is-off'}" id="btn-bgm" title="背景音樂" aria-label="背景音樂">${uiIcon('bgm', { size: 18 })}</button>
        <button class="icon-btn icon-btn-sq" id="btn-mute" title="全部聲音" aria-label="全部聲音">${uiIcon(save.settings.muted ? 'sound_off' : 'sound_on', { size: 18 })}</button>
        <button class="icon-btn icon-btn-sq" id="btn-tts" title="唸字" aria-label="唸字">${uiIcon(save.settings.tts ? 'tts_on' : 'tts_off', { size: 18 })}</button>
        <button class="icon-btn icon-btn-sq ${save.settings.cannonCutin === false ? 'is-off' : ''}" id="btn-cannon-cutin" type="button" aria-pressed="${save.settings.cannonCutin !== false ? 'true' : 'false'}" title="大招動畫" aria-label="大招動畫">${uiIcon('sparkle', { size: 18 })}</button>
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
  const devToolsBtn = document.getElementById('btn-dev-tools');
  if (devToolsBtn) {
    devToolsBtn.onclick = openDevToolsModal;
  }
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
  document.getElementById('btn-cannon-cutin').onclick = () => {
    save.settings.cannonCutin = save.settings.cannonCutin === false;
    sound.keyHit(save.settings.cannonCutin ? 6 : 2);
    saveAndRender();
  };

  appEl.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.onclick = () => {
      clearAchievementToasts();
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
  else {
    if (DEV_MODE) {
      content.innerHTML = '<div class="dev-notice dev-save-notice">🛠️ 目前處於開發者測試模式（<code>?dev=1</code>），使用獨立本機存檔，雲端存檔同步已暫停。</div><div id="shared-save-host"></div>';
    }
    const saveHost = DEV_MODE ? document.getElementById('shared-save-host') : content;
    renderSharedSaveTab(saveHost, {
      save,
      saveNotice,
      exportSaveCode,
      importSaveCode,
      resetSave,
      sound,
      onSaveChange: (nextSave) => { save = nextSave; },
      onNoticeChange: (notice) => { saveNotice = notice; },
      onAfterReset: () => {
        clearAchievementToasts();
        cloudSync.cancelPending();
      },
      cloud: DEV_MODE ? null : {
        mode: 'classic',
        cloudSync,
        importSaveObject,
        onCloudConflict: openCloudConflict,
        applySave: applyImportedSave,
      },
      renderHome,
    });
  }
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
  const rewardMultTip = '目前金幣獎勵倍率：拉高難度或開盲打會變高';
  const demonUnlocked = isDemonModeUnlocked(save);
  const todayStr = getLocalDateString();
  ensureConquestState(save, todayStr);
  const conquestUnlocked = isConquestUnlocked(save);
  const conquestNotice = getConquestNoticeSummary(save, todayStr);
  const isConquestTab = stageMode === 'conquest';
  const isDemonTab = stageMode === 'demon';
  const isTrainingTab = stageMode === 'training';
  const stageList = isDemonTab ? DEMON_STAGES : isTrainingTab ? TRAINING_MODES : STAGES;
  const daily = ensureDailyState(save, todayStr);
  const allDailyDone = daily.missions.every((m) => m.progress >= m.target);
  const mastery = getKeyboardMasterySummary(save.keyStats, lang);
  const activeZoneDef = TYPING_ZONES.find((z) => z.id === typingZone) || TYPING_ZONES[0];

  container.innerHTML = `
    <div class="sortie-mode-tabs ${isDemonTab ? 'is-demon-mode' : ''}" role="tablist" aria-label="戰場模式">
      <button type="button" role="tab" aria-selected="${!isDemonTab && !isTrainingTab && !isConquestTab ? 'true' : 'false'}" class="sortie-mode-btn mode-normal ui-inline ui-inline-center ${!isDemonTab && !isTrainingTab && !isConquestTab ? 'active' : ''}" data-stage-mode="normal">
        ${uiIcon('swords', { size: 18 })}<span>普通</span>
      </button>
      <button type="button" role="tab" aria-selected="${isConquestTab ? 'true' : 'false'}" class="sortie-mode-btn mode-conquest ui-inline ui-inline-center ${isConquestTab ? 'active' : ''} ${conquestUnlocked ? '' : 'is-locked'}" data-stage-mode="conquest" title="${conquestUnlocked ? '攻佔據點拿強化' : '過魔王第 4 關解鎖'}">
        ${uiIcon(conquestUnlocked ? 'flag' : 'lock', { size: 18 })}<span>據點</span>
        ${conquestNotice.hasNotice ? '<span class="conquest-tab-dot" aria-hidden="true"></span>' : ''}
      </button>
      <button type="button" role="tab" aria-selected="${isTrainingTab ? 'true' : 'false'}" class="sortie-mode-btn mode-training ui-inline ui-inline-center ${isTrainingTab ? 'active' : ''}" data-stage-mode="training" title="限時衝刺與無盡守城">
        ${uiIcon('flame', { size: 18 })}<span>特訓</span>
      </button>
      <button type="button" role="tab" aria-selected="${isDemonTab ? 'true' : 'false'}" class="sortie-mode-btn mode-demon ui-inline ui-inline-center ${isDemonTab ? 'active' : ''} ${demonUnlocked ? '' : 'is-locked'}" data-stage-mode="demon" title="${demonUnlocked ? '高難度關卡，金幣更多' : '過普通第 9 關解鎖'}">
        ${uiIcon(demonUnlocked ? 'crown' : 'lock', { size: 18 })}<span>魔王級</span>
      </button>
    </div>

    <div class="typing-bar sortie-config-bar ${isDemonTab ? 'demon-bar' : ''}">
      <div class="sortie-config-main">
        <div class="sortie-config-controls">
          <div class="seg-group">
            <span class="seg-label ui-inline" title="輸入語言">${uiIcon('keyboard', { size: 18 })}</span>
            <button type="button" class="seg-btn ${lang === 'zh' ? 'active' : ''}" data-lang="zh">ㄅㄆㄇ</button>
            <button type="button" class="seg-btn ${lang === 'en' ? 'active' : ''}" data-lang="en">ABC</button>
          </div>
          <div class="seg-group">
            <span class="seg-label ui-inline" title="打字難度">${uiIcon('target', { size: 18 })}</span>
            <button type="button" class="seg-btn seg-btn-stars ${difficulty === 'starter' ? 'active' : ''}" data-diff="starter" title="單鍵入門：一次打 1 鍵" aria-label="單鍵入門">${uiStars(1, 1, 15)}</button>
            <button type="button" class="seg-btn seg-btn-stars ${difficulty === 'combo' ? 'active' : ''}" data-diff="combo" title="短詞練習：打短詞" aria-label="短詞練習">${uiStars(2, 2, 15)}</button>
            <button type="button" class="seg-btn seg-btn-stars ${difficulty === 'word' ? 'active' : ''}" data-diff="word" title="詞語挑戰：打完整詞，金幣更多" aria-label="詞語挑戰">${uiStars(3, 3, 15)}</button>
            <button type="button" class="help-btn help-btn-sm" id="btn-typing-help" aria-label="打字難度說明">?</button>
          </div>
          <div class="seg-group">
            <button type="button" class="seg-btn ui-inline ${kbMode === 'guide' ? 'active' : ''}" data-kb-mode="guide" title="顯示鍵盤和按鍵提示">${uiIcon('eye', { size: 15 })}<span>提示</span></button>
            <button type="button" class="seg-btn ui-inline ${kbMode === 'fade' ? 'active' : ''}" data-kb-mode="fade" title="淡化鍵盤提示，金幣更多">${uiIcon('blind_fade', { size: 15 })}<span>半盲</span></button>
            <button type="button" class="seg-btn ui-inline ${kbMode === 'blind' ? 'active' : ''}" data-kb-mode="blind" title="收起鍵盤盲打，金幣最多">${uiIcon('blind', { size: 15 })}<span>盲打</span></button>
            <button type="button" class="help-btn help-btn-sm" id="btn-blind-help" aria-label="盲打獎勵說明">?</button>
          </div>
        </div>
        <div class="sortie-config-meta">
          <button type="button" class="reward-mult-pill ui-inline ${multInfo.totalMult > 1 ? 'is-boosted' : ''}" id="btn-reward-mult" title="${rewardMultTip}" aria-label="${rewardMultTip}">${uiIcon('gold', { size: 14 })}<span>獎勵 ×${multLabel}</span></button>
          <button type="button" class="zone-drawer-toggle ui-inline ${typingZone !== 'all' ? 'is-custom' : ''} ${zoneDrawerOpen ? 'is-open' : ''}" id="btn-toggle-zone-drawer" aria-expanded="${zoneDrawerOpen ? 'true' : 'false'}" aria-controls="sortie-zone-drawer" title="切換練習鍵區">${uiIcon(activeZoneDef.icon, { size: 14 })}<span>${activeZoneDef.label}</span><span class="zone-caret" aria-hidden="true">${zoneDrawerOpen ? '▴' : '▾'}</span></button>
          <button type="button" class="gold-key-pill ui-inline" id="btn-open-atlas" title="${mastery.diamond > 0 ? `看金鍵圖鑑（金鍵 ${mastery.gold}/${mastery.total}・星鑽 ${mastery.diamond}）` : '看金鍵圖鑑'}">${uiIcon('medal_gold', { size: 14 })}<span>${mastery.gold}/${mastery.total}</span>${mastery.diamond > 0 ? `${uiIcon('gem', { size: 13 })}<span>${mastery.diamond}</span>` : ''}</button>
        </div>
      </div>
      <div class="sortie-zone-drawer" id="sortie-zone-drawer" ${zoneDrawerOpen ? '' : 'hidden'}>
        <div class="zone-pills">
          ${TYPING_ZONES.filter((z) => !(lang === 'en' && z.id === 'tones')).map((z) => `
            <button type="button" class="zone-pill ui-inline ${typingZone === z.id ? 'active' : ''}" data-zone="${z.id}" title="${z.desc}">${uiIcon(z.icon, { size: 14 })}<span>${z.label}</span></button>
          `).join('')}
        </div>
      </div>
    </div>

    ${isConquestTab ? '' : `
      <div class="daily-strip">
        <span class="daily-streak-pill ui-inline" title="連續出擊天數（每週贈 1 張請假盾）">${uiIcon('flame', { size: 14 })}<span>${daily.streak} 天</span></span>
        <div class="daily-missions-row">
          ${daily.missions.map((m) => {
            const done = m.progress >= m.target;
            return `
              <div class="daily-chip ${done ? (m.claimed ? 'is-claimed' : 'is-ready') : ''}">
                <span class="ui-inline">${uiIcon(m.icon, { size: 14 })}<span>${m.title}</span></span>
                ${done && !m.claimed
                  ? `<button type="button" class="btn-gold btn-xs ui-inline" data-claim-daily="${m.id}">${uiIcon('gold', { size: 12 })}<span>+${getDailyMissionRewardGold(save, m)}</span></button>`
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
    `}

    ${isConquestTab ? (conquestUnlocked
      ? `<div id="conquest-root"></div>`
      : `
        <div class="conquest-lock-panel">
          <div class="conquest-lock-title ui-inline ui-inline-center">${uiIcon('lock', { size: 20 })}<span>過魔王第 4 關「煉獄軍港」就能開啟機甲大陸！</span></div>
          ${demonUnlocked
            ? `<button type="button" class="btn-demon ui-inline" id="btn-conquest-go-unlock">${uiIcon('crown', { size: 16 })}<span>前往魔王級</span></button>`
            : `<button type="button" class="btn-primary ui-inline" id="btn-conquest-go-unlock">${uiIcon('swords', { size: 16 })}<span>前往普通模式</span></button>`
          }
        </div>
      `
    ) : `
      ${isDemonTab && !demonUnlocked ? `
        <div class="demon-lock-banner ui-inline ui-inline-center">
          ${uiIcon('lock', { size: 16 })}<span>過普通第 9 關「星穹星門站」就能解鎖魔王級！</span>
        </div>
      ` : ''}

      <div class="stage-grid">
        ${stageList.map((st) => {
          const stars = isDemonTab
            ? (save.demonStageStars?.[st.demonStageNum] || 0)
            : (save.stageStars[st.id] || 0);
          const pendingRewards = isDemonTab || isTrainingTab ? [] : getStageUnlocks(st.id).filter((r) => !r.unlocked);
          const locked = !isStageUnlocked(save, st);
          const lockTip = isDemonTab
            ? (!demonUnlocked ? '過普通第 9 關解鎖' : `過魔王第 ${(st.demonStageNum || 1) - 1} 關解鎖`)
            : `過普通第 ${st.id - 1} 關解鎖`;
          const bountyHere = !isDemonTab && !isTrainingTab && isDailyBountyStage(save, st, todayStr);
          const bountyActive = bountyHere && !daily.bountyClaimed;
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
            <div class="stage-card stage-card-has-bg ${isDemonTab ? 'stage-card-demon' : ''} ${bountyActive ? 'stage-card-bounty' : ''} ${locked ? 'locked-card' : ''}">
              <div class="stage-card-bg" style="background-image:url('${bgUrl}')"></div>
              <div class="stage-card-body">
                <div>
                  <div class="stage-head">
                    <span class="stage-title ui-inline"><span>${st.name}</span>${blindCleared ? uiIcon('blind', { size: 16 }) : ''}</span>
                    <span class="talent-node-actions">
                      ${isTrainingTab
                        ? `<span class="stage-gift-pill ui-inline" style="margin:0;">${trainingBadgeHtml}</span>`
                        : `<button class="stage-stars ui-inline" type="button" data-star-help aria-label="關卡星數說明">${uiStars(stars, 3, 15)}</button>`
                      }
                      <button type="button" class="help-btn help-btn-sm" data-stage-info="${st.id}" aria-label="${st.name}說明">?</button>
                    </span>
                  </div>
                  ${(st.bossDuel || gimmickDef || bountyHere) ? `
                    <div class="stage-tag-row">
                      ${st.bossDuel ? `<span class="stage-gimmick-pill" style="--gimmick-color:#e879f9;">👑 魔王決戰</span>` : ''}
                      ${gimmickDef ? `<span class="stage-gimmick-pill" style="--gimmick-color:${gimmickDef.color};">${gimmickDef.icon} ${gimmickDef.badge}</span>` : ''}
                      ${bountyHere
                        ? (bountyActive
                          ? `<span class="stage-bounty-pill" title="今日賞金關：今天第一次過關可拿高額金幣">${uiIcon('trophy', { size: 13 })}<span>今日賞金</span></span>`
                          : `<span class="stage-bounty-pill is-claimed" title="今日賞金已領取，明天會換新關卡">${uiIcon('check', { size: 13 })}<span>今日賞金已領</span></span>`)
                        : ''
                      }
                    </div>
                  ` : ''}
                  ${pendingRewards.length > 0 ? `<div class="stage-gift-pill ui-inline">${uiIcon('gift', { size: 14 })}<span>解鎖：${pendingRewards.map((r) => r.name).join('・')}</span></div>` : ''}
                </div>
                <div class="stage-card-foot">
                  <span class="stage-reward-gold ui-inline">${uiIcon('gold', { size: 15 })}<span>${isTrainingTab ? (st.trainingKind === 'sprint' ? '依鍵數計獎' : '依波數計獎') : `${getStagePreviewGold(save, st, todayStr)}${multInfo.totalMult > 1 ? '+' : ''}`}</span></span>
                  ${locked
                    ? `<button class="btn-ghost ui-inline" disabled style="opacity:0.55;cursor:not-allowed;" title="${lockTip}">${uiIcon('lock', { size: 15 })}<span>未解鎖</span></button>`
                    : `<button class="${isDemonTab ? 'btn-demon' : 'btn-primary'} ui-inline" data-start-stage="${st.id}">${uiIcon(isDemonTab ? 'flame' : isTrainingTab ? 'bolt' : 'rocket', { size: 16 })}<span>${isDemonTab ? '挑戰' : isTrainingTab ? '開打' : '出擊'}</span></button>`
                  }
                </div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `}
  `;

  if (isConquestTab && conquestUnlocked) {
    const cqRoot = document.getElementById('conquest-root');
    if (cqRoot) {
      const pendingAnim = conquestRecentAnim;
      conquestRecentAnim = null;
      renderConquestView(cqRoot, {
        save,
        todayStr,
        activeRegionId: conquestRegionId,
        selectedNodeId: conquestSelectedNodeId,
        fogHintMsg: conquestFogHint,
        recentAnim: pendingAnim,
        sound,
        onSelectRegion: (nextRegionId, nextNodeId) => {
          conquestRegionId = nextRegionId;
          conquestSelectedNodeId = nextNodeId;
          conquestFogHint = '';
          renderHome();
        },
        onSelectNode: (nodeId) => {
          conquestSelectedNodeId = nodeId;
          conquestFogHint = '';
          renderHome();
        },
        onFogHint: (msg) => {
          conquestFogHint = msg;
          renderHome();
        },
        onLaunchBattle: (stage) => {
          conquestFogHint = '';
          startBattle(stage);
        },
        onSaveChanged: () => {
          conquestFogHint = '';
          checkAndNotifyAchievements();
          saveAndRender();
        },
      });
    }
  } else if (isConquestTab && !conquestUnlocked) {
    const goUnlock = document.getElementById('btn-conquest-go-unlock');
    if (goUnlock) {
      goUnlock.onclick = () => {
        stageMode = demonUnlocked ? 'demon' : 'normal';
        renderHome();
      };
    }
  }

  document.getElementById('btn-typing-help').onclick = () => {
    openStarHelpModal({ mode: 'classic', focus: 'difficulty' });
  };

  document.getElementById('btn-blind-help').onclick = () => {
    showInfoModal({
      title: '🕶️ 盲打超頻與金鍵圖鑑',
      accent: '#facc15',
      summary: '關掉鍵盤提示加上打得準，金幣獎勵更高，還能點亮閃亮金鍵！',
      items: [
        { label: '👀 提示', text: KB_MODES.guide.desc, state: 'accent' },
        { label: '🫥 半盲', text: KB_MODES.fade.desc, state: 'active' },
        { label: '🕶️ 盲打', text: KB_MODES.blind.desc, state: 'active' },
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
        summary: '過關結算的金幣會依目前的打字難度與鍵盤模式加成。',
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
        note: '下方關卡顯示的金幣，已經先幫你算好目前的倍率囉！',
      });
    };
  }

  const zoneToggleBtn = document.getElementById('btn-toggle-zone-drawer');
  if (zoneToggleBtn) {
    zoneToggleBtn.onclick = () => {
      zoneDrawerOpen = !zoneDrawerOpen;
      sound.keyHit(3);
      renderHome();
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
        saveAndRender();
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
          ...(st.bossType ? [st.bossType] : []),
          ...(st.bossEscorts || []),
          ...(st.counterPushSquad || []),
          ...(st.bossDuelConfig?.escortPool || []),
          ...(st.bossDuelConfig?.phase2Escorts || []),
          ...(st.bossDuelConfig?.phase3Escorts || []),
          ...(st.bossDuelConfig?.phase2SummonSubBoss?.type ? [st.bossDuelConfig.phase2SummonSubBoss.type] : []),
        ])
      );
      const stageSpecialEnemies = stageEnemyIds
        .map((id) => ENEMY_TYPES[id])
        .filter((e) => e && (e.isYokai || e.isWordArena || e.isCosmic) && e.skillName && e.skillDesc);
      const gimmickDef = !isTrainingTab ? getStageGimmickDef(st) : null;
      const bossSkill = !isTrainingTab && st.bossType ? BOSS_SKILLS[st.bossType] : null;
      const isBossDuel = Boolean(st.bossDuel);
      const enemyCannon = (!isTrainingTab && !isBossDuel) || st.trainingKind === 'endless'
        ? getEnemyCannonDef(st, false, isDemonTab)
        : null;
      const enemyBaseBriefMap = {
        pulse: '震開前排',
        barrier: '展開魔盾',
        thunder: '魔雷電擊',
      };
      const enemyBasePassiveBriefs = !isTrainingTab && !isBossDuel && st.enemyBaseSkills
        ? ENEMY_BASE_PASSIVE_SKILLS
          .filter((s) => (Number(st.enemyBaseSkills[s.id]) || 0) > 0)
          .map((s) => `${s.name}（${enemyBaseBriefMap[s.id] || ''}）`)
        : [];
      const hasEnemyBaseArmor = !isTrainingTab && !isBossDuel && Number(st.enemyBaseDef) > 0;
      const stageLocked = !isStageUnlocked(save, st);
      const bountyHere = !isDemonTab && !isTrainingTab && isDailyBountyStage(save, st, todayStr);
      const bountyActive = bountyHere && isDailyBountyActive(save, st, todayStr);
      const stageLockText = isDemonTab
        ? (!demonUnlocked ? '過普通第 9 關「星穹星門站」後解鎖' : `過魔王第 ${(st.demonStageNum || 1) - 1} 關後解鎖`)
        : `過普通第 ${st.id - 1} 關後解鎖`;
      const items = [
        ...(stageLocked
          ? [{ label: '🔒 解鎖條件', text: stageLockText, state: 'locked' }]
          : []),
        ...(bountyHere
          ? [{
            label: bountyActive ? '🏆 今日賞金關' : '✅ 今日賞金已領',
            text: bountyActive
              ? '今天第一次過關可拿高額金幣，明天會換新關卡！'
              : '今天的賞金已經領過囉，明天會換新關卡。',
            state: bountyActive ? 'active' : 'accent',
          }]
          : []),
        ...(isBossDuel
          ? [
            {
              label: '👑 決戰規則',
              text: '開場直接迎戰巨型魔王，擊倒魔王立即獲勝！',
              state: 'accent',
            },
            {
              label: '🎯 弱點破防',
              text: '打碎弱點核或打斷蓄力，可破除魔王護盾並開啟暴傷窗口',
              state: 'accent',
            },
            ...(st.bossDuelConfig?.phaseSummary
              ? [{
                label: '🔥 階段變化',
                text: st.bossDuelConfig.phaseSummary,
                state: 'active',
              }]
              : []),
          ]
          : []),
        ...(gimmickDef
          ? [{
            label: `${gimmickDef.icon} 場地特色・${gimmickDef.badge}`,
            text: isDemonTab && gimmickDef.demonDesc ? gimmickDef.demonDesc : gimmickDef.desc,
            state: 'accent',
          }]
          : []),
        ...(hasEnemyBaseArmor
          ? [{
            label: '🛡️ 敵堡裝甲',
            text: `防禦 ${st.enemyBaseDef}｜格擋 ${Math.round((st.enemyBaseGuardChance || 0.12) * 100)}%`,
            state: 'active',
          }]
          : []),
        ...(enemyBasePassiveBriefs.length > 0
          ? [{
            label: '🏰 敵堡反擊技',
            text: `被攻擊時有機率發動：${enemyBasePassiveBriefs.join('、')}`,
            state: 'active',
          }]
          : []),
        ...(enemyCannon
          ? [{
            label: `${enemyCannon.icon} ${enemyCannon.badge}・${enemyCannon.name}`,
            text: enemyCannon.desc,
            state: 'active',
          }]
          : []),
        ...(bossSkill
          ? [{
            label: `${bossSkill.icon} 首領大招・${bossSkill.name}`,
            text: bossSkill.desc,
            state: 'active',
          }]
          : []),
        isTrainingTab
          ? {
            label: '💰 過關獎勵',
            text: st.trainingKind === 'sprint'
              ? '依 60 秒內命中鍵數與準度計獎（難度越高、開盲打獎越多）'
              : '依守住波數與擊倒數計獎（難度越高、開盲打獎越多）',
            state: 'accent',
          }
          : {
            label: '💰 預估獎勵',
            text: `${getStagePreviewGold(save, st, todayStr)} 金幣（難度越高、開盲打或準度達標獎越多）`,
            state: 'accent',
          },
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
      const hasWordArena = stageSpecialEnemies.some((e) => e.isWordArena);
      const collapsibleSections = stageSpecialEnemies.length > 0
        ? [{
          label: hasWordArena ? '⚔️ 敵軍技能' : '👹 敵軍技能',
          summary: `共 ${stageSpecialEnemies.length} 種`,
          items: stageSpecialEnemies.map((sp) => ({
            label: `${sp.name}・${sp.skillName}`,
            text: sp.skillDesc,
            state: sp.isBoss ? 'accent' : 'neutral',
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
      if (st && isStageUnlocked(save, st)) startBattle(st);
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
  if (ach.id === 'conquest_first') {
    return `${uiIcon('flag', { size: 14 })}<span>${Math.min(1, getCapturedCount(save))}/1 座</span>`;
  }
  if (ach.id === 'conquest_region') {
    return `${uiIcon('flag', { size: 14 })}<span>${getClearedRegions(save).length}/1 區</span>`;
  }
  if (ach.id === 'conquest_treasure_3') {
    const cnt = Math.max(save.conquest?.openedCaches?.length || 0, save.conquest?.totalChestsOpened || 0);
    return `${uiIcon('gift', { size: 14 })}<span>${Math.min(3, cnt)}/3 個</span>`;
  }
  if (ach.id === 'conquest_defense_5') {
    return `${uiIcon('shield', { size: 14 })}<span>${save.conquest?.totalDefenses || 0}/5 次</span>`;
  }
  if (ach.id === 'conquest_all') {
    return `${uiIcon('map', { size: 14 })}<span>${getCapturedCount(save)}/${CONQUEST_STRONGHOLDS.length} 座</span>`;
  }
  if (ach.id === 'conquest_all_caches') {
    return `${uiIcon('sparkle', { size: 14 })}<span>${save.conquest?.openedCaches?.length || 0}/${CONQUEST_CACHES.length} 個</span>`;
  }
  if (ach.id === 'conquest_weekly_clear_3') {
    return `${uiIcon('trophy', { size: 14 })}<span>${save.conquest?.totalWeeklyClearClaims || 0}/3 次</span>`;
  }
  if (ach.id === 'conquest_all_stars') {
    const threeStarCount = CONQUEST_STRONGHOLDS.filter(
      (n) => (save.conquest?.captured?.[n.id]?.stars || 0) >= 3
    ).length;
    return `${uiIcon('star', { size: 14 })}<span>${threeStarCount}/${CONQUEST_STRONGHOLDS.length} 座</span>`;
  }
  const lang = save.settings?.lang || 'zh';
  const mastery = getKeyboardMasterySummary(save.keyStats, lang);
  if (ach.id === 'home_row_gold') return `${uiIcon('manual', { size: 14 })}<span>${mastery.homeGold}/${mastery.homeTotal}</span>`;
  if (ach.id === 'gold_keys_15') return `${uiIcon('medal_gold', { size: 14 })}<span>${mastery.gold}/15</span>`;
  if (ach.id === 'blind_master') return `${uiIcon('medal_gold', { size: 14 })}<span>${mastery.gold}/${mastery.total}</span>`;
  if (ach.id === 'diamond_keys_10') return `${uiIcon('gem', { size: 14 })}<span>${mastery.diamond}/10</span>`;
  if (ach.id === 'streak_30') return `${uiIcon('flame', { size: 14 })}<span>${save.daily?.streak || 0}/30 天</span>`;
  return '';
}

function renderAchievementsTab(container) {
  const unlockedSet = new Set(save.achievements || []);
  const claimedSet = new Set(save.claimedAchievements || []);
  const categories = ['盲打', '特訓', '技巧', '成長', '大陸', '天賦', '習慣', '魔王'];
  const catIconMap = {
    盲打: 'blind',
    特訓: 'timer',
    技巧: 'target',
    成長: 'star_burst',
    大陸: 'map',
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
          <span class="atlas-legend ui-inline">${uiIcon('medal_bronze', { size: 14 })}<span>${mastery.bronze}</span>${uiIcon('medal_silver', { size: 14 })}<span>${mastery.silver}</span>${uiIcon('medal_gold', { size: 14 })}<span>${mastery.gold}</span>${uiIcon('gem', { size: 14 })}<span>${mastery.diamond}</span></span>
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
                const dotHtml = tier === 'diamond'
                  ? uiIcon('gem', { size: 12 })
                  : tier === 'gold'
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
        { label: '🥉 銅鍵', text: '開始練習就能點亮', state: 'accent' },
        { label: '🥈 銀鍵', text: '越打越穩就會升級成銀鍵', state: 'accent' },
        { label: '🥇 金鍵', text: '用半盲或盲打穩定練熟就會變金鍵', state: 'active' },
        { label: '💎 星鑽鍵', text: '長期高準度盲打就能晉升最高階星鑽鍵！', state: 'active' },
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
        { label: '🛡️ 鐵壁大軍', text: '主點體力與機甲護盾天賦，大幅強化所有機甲的血量、防禦與續戰力。', state: 'accent' },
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
        summary: '每升 1 級拿到 1 點天賦，最多可拿 30 點，配出自己的流派！',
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
  const baseStats = getBaseStats(save);
  const baseSpriteUrl = getPlayerBaseSpriteUrl(baseStats.evoStage);
  const baseArmorPct = Math.round(baseStats.armorPct * 100);
  const baseGuardPct = Math.round(baseStats.blockChance * 100);
  const fortressLvMap = {
    hp: baseStats.hpLv,
    def: baseStats.defLv,
    block: baseStats.blockLv,
  };
  const fortressValText = {
    hp: `血量 +${baseStats.bonusHp}`,
    def: `減傷 ${baseArmorPct}%`,
    block: `格擋 ${baseGuardPct}%`,
  };
  const tierLabel = baseStats.visualTier >= 3
    ? '👑 傳奇護盾'
    : baseStats.visualTier >= 2
      ? '⚡ 雙層護盾'
      : baseStats.visualTier >= 1
        ? '🛡️ 能量護盾'
        : '';

  container.innerHTML = `
    <div class="panel">
      <div class="panel-header">
        <h3 class="panel-title ui-inline">${uiIcon('fortress', { size: 20 })}<span>主堡要塞</span></h3>
        <span style="font-size:13px;color:#bae6fd;font-weight:800;">強化 ${baseStats.totalLv}/${baseStats.maxTotalLv}${tierLabel ? `・${tierLabel}` : ''}</span>
      </div>

      <div class="base-fort-card ${baseStats.evoStage >= 2 ? 'evo-max' : baseStats.evoStage >= 1 ? 'evo-mid' : ''}" style="--base-accent:${BASE_FORT_DEF.color};">
        <div class="base-fort-head">
          <div class="base-fort-bay" data-base-preview="player_fortress">
            ${baseSpriteUrl
              ? `<img class="base-fort-img" src="${baseSpriteUrl}" alt="${baseStats.title}" />`
              : uiIcon('fortress', { size: 42 })
            }
            <button type="button" class="hangar-zoom-btn turret-zoom-btn" data-base-preview="player_fortress" aria-label="放大欣賞${baseStats.title}" title="放大欣賞">
              ${uiIcon('zoom', { size: 12 })}
            </button>
          </div>
          <div class="base-fort-main">
            <div class="base-fort-title-row">
              <span class="base-fort-title">${baseStats.title}</span>
              <span class="hangar-lv-pill" style="background:${BASE_FORT_DEF.color};">強化 ${baseStats.totalLv}</span>
              <button type="button" class="help-btn help-btn-sm" data-base-info="player_fortress" aria-label="${baseStats.title}說明">?</button>
            </div>
            <div class="base-fort-stats">
              <span class="base-stat-pill ui-inline">${uiIcon('heart', { size: 13 })}<span>血量 ${baseStats.maxHp}</span></span>
              <span class="base-stat-pill ui-inline">${uiIcon('shield', { size: 13 })}<span>減傷 ${baseArmorPct}%</span></span>
              <span class="base-stat-pill ui-inline">${uiIcon('sparkle', { size: 13 })}<span>格擋 ${baseGuardPct}%</span></span>
            </div>
          </div>
        </div>

        <div class="fortress-upgrade-grid">
          ${FORTRESS_UPGRADES.map((f) => {
            const lv = fortressLvMap[f.id] || 0;
            const isMaxed = lv >= f.maxLevel;
            const cost = getFortressUpgradeCost(f.id, lv);
            return `
              <div class="fortress-track-card ${lv > 0 ? 'upgraded' : ''}" style="--fortress-accent:${f.color};">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                  <span class="ui-inline" style="font-size:15px;font-weight:900;color:${f.color};">${uiIcon(f.icon, { size: 17 })}<span>${f.name}</span></span>
                  <span class="talent-node-actions">
                    <span class="hangar-lv-pill" style="background:${lv > 0 ? f.color : '#475569'};color:${lv > 0 && f.id === 'block' ? '#0f172a' : '#fff'};">${lv}/${f.maxLevel}</span>
                    <button type="button" class="help-btn help-btn-sm" data-fortress-info="${f.id}" aria-label="${f.name}說明">?</button>
                  </span>
                </div>
                <div class="unlock-row" style="margin-top:8px;">
                  <span class="unlock-cond">${fortressValText[f.id]}</span>
                  ${isMaxed
                    ? `<span class="ach-status-done ui-inline">${uiIcon('crown', { size: 14 })}<span>滿級</span></span>`
                    : `<button class="btn-gold btn-sm ui-inline" data-upgrade-fortress="${f.id}" ${save.gold < cost ? 'disabled style="opacity:0.45;cursor:not-allowed"' : ''}>${uiIcon('upgrade', { size: 13 })}${uiIcon('gold', { size: 13 })}<span>${cost}</span></button>`
                  }
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <div class="base-passive-subhead">
        <span class="base-passive-label ui-inline">${uiIcon('shield', { size: 15 })}<span>主堡被動防禦</span></span>
        <span class="base-passive-hint">被攻擊時自動觸發</span>
      </div>
      <div class="base-passive-grid">
        ${BASE_PASSIVE_SKILLS.map((s) => {
          const unlocked = isBaseSkillUnlocked(save, s.id);
          const sLv = save.baseSkillLevels?.[s.id] || 1;
          const sStats = getBaseSkillStats(s, sLv);
          const procPct = Math.round((sStats?.procChance || 0) * 100);
          const sCost = getBaseSkillUpgradeCost(sLv);
          const sMaxed = sLv >= BASE_PASSIVE_MAX_LEVEL;
          return `
            <div class="base-passive-card ${unlocked ? 'unlocked' : 'locked-card'}" style="--skill-accent:${s.color};">
              <div class="base-passive-head">
                <span class="base-passive-icon">${uiIcon(s.icon, { size: 22 })}</span>
                <div class="base-passive-title-wrap">
                  <div class="turret-card-title-row">
                    <span class="base-passive-name" style="color:${s.color};">${s.name}</span>
                    <button type="button" class="help-btn help-btn-sm" data-base-skill-info="${s.id}" aria-label="${s.name}說明">?</button>
                  </div>
                  <div class="turret-card-badges">
                    ${unlocked
                      ? `<span class="hangar-lv-pill" style="background:${s.color};">${sLv} 級</span><span class="base-proc-pill">機率 ${procPct}%</span>`
                      : `<span class="ui-inline" aria-label="未解鎖">${uiIcon('lock', { size: 14 })}</span>`
                    }
                  </div>
                </div>
              </div>
              <div class="unlock-row" style="margin-top:8px;justify-content:flex-end;">
                ${unlocked ? `
                  ${sMaxed
                    ? `<span class="ach-status-done ui-inline">${uiIcon('crown', { size: 14 })}<span>滿級</span></span>`
                    : `<button class="btn-gold btn-sm ui-inline" style="width:100%;justify-content:center;" data-upgrade-base-skill="${s.id}" ${save.gold < sCost ? 'disabled style="opacity:0.45;cursor:not-allowed"' : ''}>${uiIcon('upgrade', { size: 13 })}${uiIcon('gold', { size: 13 })}<span>${sCost}</span></button>`
                  }
                ` : `
                  <button class="btn-gold btn-sm ui-inline" style="width:100%;justify-content:center;" data-unlock-base-skill="${s.id}" ${save.gold < s.unlockGold ? 'disabled style="opacity:0.45;cursor:not-allowed"' : ''}>
                    ${uiIcon('gold', { size: 14 })}<span>${s.unlockGold} 購買</span>
                  </button>
                `}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>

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
      ${(() => {
        const tabs = [
          { id: 'human_human', label: '人型', icon: '🤖' },
          { id: 'beast_beast', label: '雙獸', icon: '🐾' },
          { id: 'beast_human', label: '人獸', icon: '⚡' },
        ];
        return `
          <div class="combine-filter-row" role="tablist" aria-label="機甲合體流派">
            ${tabs.map((tab) => {
              const items = MECHA_COMBINERS.filter((c) => (c.fusionClass || 'human_human') === tab.id);
              const hasActive = items.some((c) => {
                const st = getCombinerReadiness(save, c);
                return st.ready || st.needsFormSwitch || (st.canPurchase && save.gold >= st.unlockCost);
              });
              const isSelected = combineFilter === tab.id;
              return `
                <button type="button" role="tab" class="combine-filter-btn ${isSelected ? 'active' : ''}" data-combine-filter="${tab.id}" aria-selected="${isSelected ? 'true' : 'false'}">
                  <span aria-hidden="true">${tab.icon}</span>
                  <span>${tab.label}</span>
                  <span class="combine-filter-count">(${items.length})</span>
                  ${hasActive ? '<span class="ach-filter-dot" aria-hidden="true"></span>' : ''}
                </button>
              `;
            }).join('')}
          </div>
        `;
      })()}
      <div class="combine-grid">
        ${MECHA_COMBINERS.filter((c) => (c.fusionClass || 'human_human') === combineFilter).map((c) => {
          const info = getCombinerReadiness(save, c);
          const cStats = getCombinerPreviewStats(save, c);
          const highGuard = (cStats?.guardPct ?? 0) >= 40;
          const spriteUrl = getMechaSpriteUrl(c.id, 2, null);
          const statusCls = info.ready
            ? 'is-ready'
            : info.needsFormSwitch
              ? 'is-switch'
              : info.canPurchase
                ? 'is-buyable'
                : info.unlocked
                  ? 'is-bench'
                  : 'is-locked';
          const statusText = info.ready
            ? '戰場打字召喚'
            : info.unlocked
              ? '兩機上場即可合體'
              : `兩機達 ${info.reqLevel} 級可購買`;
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
                      const reqForm = m.requiredForm || 'humanoid';
                      const reqFormLabel = reqForm === 'beast' ? '獸型' : '人型';
                      const reqFormIcon = reqForm === 'beast' ? '🐾' : '🤖';
                      const mUrl = getMechaSpriteUrl(m.id, mEvo, reqForm);
                      const pillCls = m.metLevel ? (m.formMatched ? 'is-met' : 'is-form-mismatch') : '';
                      return `
                        ${idx > 0 ? '<span class="combine-plus">+</span>' : ''}
                        <span class="combine-partner-pill ${pillCls}" title="${m.name}（${reqFormLabel}）">
                          <img class="combine-partner-thumb" src="${mUrl}" alt="${m.name}（${reqFormLabel}）" />
                          <span class="combine-partner-form" aria-hidden="true">${reqFormIcon}</span>
                          <span>${m.owned ? `${m.lv}/${info.reqLevel}` : '未購'}</span>
                        </span>
                      `;
                    }).join('')}
                  </div>
                  ${cStats ? `
                    <div class="hangar-unit-stats combine-unit-stats">
                      <span class="ui-stat-chip" title="血量">${uiIcon('heart', { size: 14 })}<span>${cStats.maxHp}</span></span>
                      <span class="ui-stat-chip" title="攻擊力">${uiIcon('sword', { size: 14 })}<span>${cStats.atk}</span></span>
                      <span class="ui-stat-chip ui-stat-chip-guard ${highGuard ? 'is-high' : 'is-low'}" title="格擋機率" aria-label="格擋機率 ${cStats.guardPct}%">${uiIcon('shield', { size: 14 })}<span>${cStats.guardPct}%</span></span>
                      ${cStats.shieldHp > 0 ? `<span class="ui-stat-chip combine-shield-chip" title="開局護盾">${uiIcon('sparkle', { size: 13 })}<span>+${cStats.shieldHp}</span></span>` : ''}
                    </div>
                  ` : ''}
                  ${info.canPurchase
                    ? `<button type="button" class="btn-gold combine-buy-btn ui-inline ui-inline-center" data-unlock-combiner="${c.id}" ${save.gold < info.unlockCost ? 'disabled' : ''} style="${save.gold < info.unlockCost ? 'opacity:0.48;cursor:not-allowed;' : ''}">${uiIcon('gold', { size: 14 })}<span>${info.unlockCost} 購買合體</span></button>`
                    : info.needsFormSwitch
                      ? `<button type="button" class="combine-switch-btn ui-inline" data-apply-combine-forms="${c.id}"><span>🔄 切換形態</span></button>`
                      : `<div class="combine-status-pill ${statusCls} ui-inline">
                          ${info.ready ? uiIcon('sparkle', { size: 13 }) : info.unlocked ? uiIcon('warn', { size: 13 }) : uiIcon('lock', { size: 13 })}
                          <span>${statusText}</span>
                          ${!info.membersMetLevel ? `<span class="combine-cost-tag ui-inline">・${uiIcon('gold', { size: 12 })}<span>${info.unlockCost}</span></span>` : ''}
                        </div>`
                  }
                </div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;

  container.querySelectorAll('[data-combine-filter]').forEach((b) => {
    b.onclick = () => {
      const next = b.dataset.combineFilter;
      if (!next || next === combineFilter) return;
      combineFilter = next;
      sound.keyHit(3);
      renderHangarTab(container);
    };
  });

  container.querySelectorAll('[data-unlock-combiner]').forEach((b) => {
    b.onclick = (e) => {
      e.stopPropagation();
      if (unlockCombinerWithGold(save, b.dataset.unlockCombiner)) {
        sound.summon(true);
        checkAndNotifyAchievements();
        saveAndRender();
      }
    };
  });

  container.querySelectorAll('[data-apply-combine-forms]').forEach((b) => {
    b.onclick = (e) => {
      e.stopPropagation();
      if (applyCombinerForms(save, b.dataset.applyCombineForms)) {
        sound.keyHit(5);
        saveAndRender();
      }
    };
  });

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
        summary: `把兩台合體搭檔升到 ${COMBINE_UNLOCK_LEVEL} 級並花金幣購買合體，切好形態編進陣容，就能在戰場合體！`,
        items: [
          { label: '🪙 分開購買', text: '每種合體（包含不同形態組合）都需達 5 級後各自用金幣購買解鎖。', state: 'accent' },
          { label: '🤖 人型合體', text: '兩台人型機甲合體成超強人型戰神，攻守兼備、格擋穩固。', state: 'active' },
          { label: '🐾 雙獸合體', text: '兩台獸型機甲合體成巨大神獸，血厚攻猛、重擊破甲。', state: 'active' },
          { label: '⚡ 人獸合體', text: '獸型搭檔與人型機甲合體成騎乘或野獸武裝，機動靈活、連攜出招。', state: 'active' },
          { label: '⌨️ 打字召喚', text: '兩台搭檔同時出現在戰場上時，上方會浮出金色合體字牌，打完立刻合體降臨。', state: 'accent' },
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
      const cStats = getCombinerPreviewStats(save, c);
      const starRows = getCombinerStarRows(c);
      const partnerNames = info.members
        .map((m) => `${m.name}（${m.requiredForm === 'beast' ? '獸型' : '人型'}）`)
        .join(' ＋ ');
      const modalBadge = info.ready
        ? `✨ 已就緒・${cStats?.avgLv || info.reqLevel} 級`
        : info.needsFormSwitch
          ? `🔄 需切換形態・${cStats?.avgLv || info.reqLevel} 級`
          : info.canPurchase
            ? `🪙 ${info.unlockCost} 金幣購買`
            : info.unlocked
              ? `⚠️ 需同隊上場・${cStats?.avgLv || info.reqLevel} 級`
              : `🔒 需 ${info.reqLevel} 級`;
      const modalItems = [];
      if (cStats) {
        const shieldPart = cStats.shieldHp > 0 ? `（護盾 +${cStats.shieldHp}）` : '';
        modalItems.push({
          label: `🛡️ 戰力數值・${cStats.avgLv} 級`,
          text: `血量 ${cStats.maxHp}${shieldPart}｜攻擊 ${cStats.atk}｜防禦 ${cStats.def}｜格擋 ${cStats.guardPct}%`,
          state: 'accent',
        });
        if (cStats.classPassive) {
          modalItems.push({
            label: `✨ 被動・${cStats.classPassive.name}`,
            text: cStats.classPassive.desc,
            state: 'active',
          });
        }
      }
      if (c.flying) {
        modalItems.push({
          label: '💨 空中閃避',
          text: '飛在空中避開地面近戰，遇上敵堡主砲還有機會閃開砲擊！',
          state: 'active',
        });
      }
      modalItems.push(
        { label: `⚡ 合體特技・${c.signatureName}`, text: c.signatureDesc, state: 'accent' },
        {
          label: '🤝 合體條件',
          text: `${partnerNames}皆達 ${info.reqLevel} 級，並花 ${info.unlockCost} 金幣購買此合體`,
          state: info.unlocked ? 'active' : 'locked',
        },
        ...info.members.map((m) => {
          const curLabel = m.currentForm === 'beast' ? '獸型' : '人型';
          const reqLabel = m.requiredForm === 'beast' ? '獸型' : '人型';
          const formHint = !m.formMatched ? `・需切${reqLabel}` : '';
          return {
            label: `${m.metLevel && m.formMatched ? '✅' : m.metLevel ? '🔄' : '🔒'} ${m.name}`,
            text: m.owned
              ? `目前 ${m.lv} 級・${curLabel}${m.inDeck ? '・已上場' : '・未上場'}${formHint}`
              : '尚未購買解鎖',
            state: m.metLevel && m.formMatched ? 'active' : 'locked',
          };
        }),
      );
      showInfoModal({
        title: c.name,
        badge: modalBadge,
        accent: c.color,
        summary: c.desc,
        starRows,
        items: modalItems,
        note: !info.purchased
          ? `${info.unlockCost} 金幣購買解鎖（每種形態合體各自購買）`
          : cStats?.isBaselinePreview
            ? `目前顯示 ${info.reqLevel} 級合體預覽戰力，升級搭檔可持續變強`
            : '',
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

  container.querySelectorAll('[data-base-preview]').forEach((el) => {
    el.onclick = (e) => {
      e.stopPropagation();
      const stats = getBaseStats(save);
      showBasePreviewModal({
        title: stats.title,
        level: stats.totalLv,
        maxLevel: stats.maxTotalLv,
        accent: BASE_FORT_DEF.color,
        spriteUrl: getPlayerBaseSpriteUrl(stats.evoStage),
      });
    };
  });

  container.querySelectorAll('[data-base-info]').forEach((b) => {
    b.onclick = (e) => {
      e.stopPropagation();
      const stats = getBaseStats(save);
      const armorPct = Math.round(stats.armorPct * 100);
      const guardPct = Math.round(stats.blockChance * 100);
      const evoItems = (BASE_FORT_DEF.evolutions || []).slice(1).map((ev, i) => {
        const idx = i + 1;
        return {
          label: `${stats.evoStage >= idx ? '✅' : '🔒'} 總強化 ${ev.lv} 級・${ev.title}`,
          text: ev.perk,
          state: stats.evoStage >= idx ? 'active' : 'locked',
        };
      });
      showInfoModal({
        title: `${BASE_FORT_DEF.icon} ${stats.title}`,
        badge: `強化 ${stats.totalLv}/${stats.maxTotalLv}`,
        accent: BASE_FORT_DEF.color,
        summary: '城牆血量、裝甲防禦與能量格擋可各自用金幣強化，配出最適合你的主堡！',
        items: [
          { label: '❤️ 主堡血量', text: `${stats.maxHp}`, state: 'accent' },
          { label: '🛡️ 裝甲防護', text: `減傷 ${armorPct}%｜格擋 ${guardPct}%`, state: 'accent' },
          ...evoItems,
        ],
        note: stats.totalLv < BASE_MAX_LEVEL
          ? '初始主堡沒有防禦與格擋，升級後持續打字就能啟動主堡護盾！'
          : '全部主堡強化皆已滿級！',
      });
    };
  });

  container.querySelectorAll('[data-fortress-info]').forEach((b) => {
    b.onclick = (e) => {
      e.stopPropagation();
      const f = FORTRESS_UPGRADES.find((x) => x.id === b.dataset.fortressInfo);
      if (!f) return;
      const stats = getBaseStats(save);
      const lv = f.id === 'hp' ? stats.hpLv : f.id === 'def' ? stats.defLv : stats.blockLv;
      const isMaxed = lv >= f.maxLevel;
      const curVal = f.getValue ? f.getValue(lv) : 0;
      const nextVal = f.getValue ? f.getValue(Math.min(f.maxLevel, lv + 1)) : 0;
      const curDesc = f.id === 'hp'
        ? `基地額外血量 +${curVal}`
        : f.id === 'def'
          ? `主堡裝甲減傷 ${Math.round(curVal * 100)}%`
          : `主堡格擋機率 ${Math.round(curVal * 100)}%`;
      const nextDesc = f.id === 'hp'
        ? `基地額外血量 +${nextVal}`
        : f.id === 'def'
          ? `主堡裝甲減傷 ${Math.round(nextVal * 100)}%`
          : `主堡格擋機率 ${Math.round(nextVal * 100)}%`;
      showInfoModal({
        title: `${f.icon} ${f.name}`,
        badge: isMaxed ? `👑 已滿級・${lv}/${f.maxLevel}` : `${lv}/${f.maxLevel} 級`,
        accent: f.color,
        summary: f.desc,
        items: [
          { label: '✨ 目前效果', text: curDesc, state: lv > 0 ? 'active' : 'neutral' },
          isMaxed
            ? { label: '👑 上限達成', text: '此項要塞強化已升到最高等級！', state: 'active' }
            : { label: '⬆️ 下一級效果', text: nextDesc, state: 'accent' },
        ],
        note: f.id === 'hp'
          ? '三項強化各自獨立升級並有不同上限。'
          : '初始主堡沒有防禦與格擋；升級後持續打字就能啟動主堡護盾！',
      });
    };
  });

  container.querySelectorAll('[data-upgrade-fortress]').forEach((b) => {
    b.onclick = (e) => {
      e.stopPropagation();
      if (upgradeFortressStat(save, b.dataset.upgradeFortress)) {
        sound.summon(true);
        checkAndNotifyAchievements();
        saveAndRender();
      }
    };
  });

  container.querySelectorAll('[data-base-skill-info]').forEach((b) => {
    b.onclick = (e) => {
      e.stopPropagation();
      const s = BASE_PASSIVE_SKILLS.find((x) => x.id === b.dataset.baseSkillInfo);
      if (!s) return;
      const unlocked = isBaseSkillUnlocked(save, s.id);
      const sLv = save.baseSkillLevels?.[s.id] || 1;
      const sStats = getBaseSkillStats(s, sLv);
      const procPct = Math.round((sStats?.procChance || 0) * 100);
      const curBaseStats = getBaseStats(save);
      let effectItem;
      if (s.id === 'pulse') {
        effectItem = { label: '🌊 震退效果', text: '把逼近主堡的敵人整排震開', state: 'active' };
      } else if (s.id === 'barrier') {
        const shieldPts = Math.round(curBaseStats.maxHp * (sStats?.shieldRatio || 0.12));
        effectItem = { label: '🛡️ 護盾厚度', text: `替主堡加上 ${shieldPts} 點護盾，擋下敵人攻擊`, state: 'active' };
      } else {
        effectItem = { label: '⚡ 雷網威力', text: `電擊前排敵人，造成 ${sStats?.dmg || 45} 點傷害並減速`, state: 'active' };
      }
      showInfoModal({
        title: `${s.icon} ${s.name}`,
        badge: unlocked ? `✅ 已啟用・${sLv} 級` : '🔒 未解鎖',
        accent: s.color,
        summary: s.desc,
        items: [
          { label: '⚡ 觸發機率', text: `${procPct}%`, state: 'accent' },
          effectItem,
          { label: '🔋 啟動條件', text: '持續打字就會自動生效，已買技能可同時裝備', state: 'active' },
        ],
        note: unlocked
          ? (sLv < BASE_PASSIVE_MAX_LEVEL ? '升級可提高觸發機率與技能威力！' : '已達滿級！')
          : `${s.unlockGold} 金幣購買解鎖`,
      });
    };
  });

  container.querySelectorAll('[data-unlock-base-skill]').forEach((b) => {
    b.onclick = (e) => {
      e.stopPropagation();
      if (unlockBaseSkillWithGold(save, b.dataset.unlockBaseSkill)) {
        sound.summon(true);
        checkAndNotifyAchievements();
        saveAndRender();
      }
    };
  });

  container.querySelectorAll('[data-upgrade-base-skill]').forEach((b) => {
    b.onclick = (e) => {
      e.stopPropagation();
      if (upgradeBaseSkillLevel(save, b.dataset.upgradeBaseSkill)) {
        sound.summon(true);
        checkAndNotifyAchievements();
        saveAndRender();
      }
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
      const formCombiners = getUnitCombiners(u.id, form);
      for (const combiner of formCombiners) {
        const cInfo = getCombinerReadiness(save, combiner);
        const partner = cInfo.members.find((m) => m.id !== u.id);
        const partnerFormLabel = partner?.requiredForm === 'beast' ? '獸型' : '人型';
        modalItems.push({
          label: `${cInfo.unlocked ? '✨' : '🔒'} 機甲合體・${combiner.name}`,
          text: cInfo.unlocked
            ? `與${partner?.name || ''}（${partnerFormLabel}）同隊即可於戰場合體`
            : `與${partner?.name || ''}（${partnerFormLabel}）達 ${combiner.unlockLevel} 級並花 ${cInfo.unlockCost} 金幣購買`,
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

// ============================================================
// BATTLE SCREEN
// ============================================================
function teardownBattle() {
  if (activeBattle) {
    activeBattle.stop();
    activeBattle = null;
  }
  if (activeBattleHud) {
    activeBattleHud.destroy();
    activeBattleHud = null;
  }
  if (virtualKb) {
    virtualKb.destroy();
    virtualKb = null;
  }
  if (activeRenderer) {
    activeRenderer.destroy();
    activeRenderer = null;
  }
  cleanupBattleListeners();
}

function goLobby(tab = 'stages', { nextStageMode } = {}) {
  teardownBattle();
  clearAchievementToasts();
  activeTab = tab;
  if (nextStageMode) stageMode = nextStageMode;
  sound.startBgm('lobby', 'lobby');
  renderHome();
}

function startBattle(stage) {
  closeInfoModal();
  closeMechaPreviewModal();
  closeCloudConflictModal();
  closeStarHelpModal();
  closeModalById('dev-tools-modal');
  hideHoverTooltip();
  teardownBattle();
  clearAchievementToasts();
  const branchPts = {
    assault: getBranchPoints(save, 'assault'),
    ironwall: getBranchPoints(save, 'ironwall'),
    navigator: getBranchPoints(save, 'navigator'),
  };
  let dominantBranch = 'default';
  let maxBranchPts = 0;
  for (const [b, pts] of Object.entries(branchPts)) {
    if (pts > maxBranchPts) {
      maxBranchPts = pts;
      dominantBranch = b;
    }
  }
  preloadBattleSprites(stage, save, { dominantBranch });
  document.body.classList.add('in-battle');
  delete document.body.dataset.lobbyTab;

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
          <button class="icon-btn ui-inline ${autoDeploy ? 'is-on' : ''}" id="btn-auto-deploy" title="自動出兵"><span id="btn-auto-icon" class="ui-inline"></span><span id="btn-auto-val">${autoDeploy ? '自動' : '手動'}</span></button>
          <button class="icon-btn ui-inline ${kbMode !== 'guide' ? 'is-on' : ''}" id="btn-toggle-kb" title="切換提示 / 半盲 / 盲打"><span id="btn-kb-icon" class="ui-inline"></span><span id="btn-kb-val">${kbDef.label}</span></button>
          <strong style="font-size:15px;color:${stage.isDemon ? '#e879f9' : '#fde047'};">${stage.name}</strong>
          <span class="pill pill-lv ui-inline" id="hud-combo"><span id="hud-combo-icon" class="ui-inline"></span><span id="hud-combo-val">0</span></span>
          ${stage.isTraining ? `<span class="pill pill-star ui-inline" id="hud-training">${uiIcon(stage.trainingKind === 'sprint' ? 'timer' : 'wave', { size: 15 })}<span id="hud-training-val">${stage.trainingKind === 'sprint' ? '60秒' : '第 1 波'}</span></span>` : ''}
        </div>
        <div class="hud-group">
          <div class="energy-box ui-inline" id="hud-energy">${uiIcon('bolt', { size: 16 })}<span id="hud-energy-val">95/240</span></div>
          <button class="wallet-btn ui-inline" id="btn-wallet" title="升級能量爐">${uiIcon('battery', { size: 16 })}<span id="btn-wallet-up" class="ui-inline">${uiIcon('upgrade', { size: 13 })}</span><span id="btn-wallet-val">75</span></button>
          <button class="cannon-btn ui-inline" id="btn-cannon"><span id="btn-cannon-icon" class="ui-inline">${uiIcon('bolt', { size: 16 })}</span><span id="btn-cannon-val">0%</span></button>
        </div>
      </div>

      ${DEV_MODE ? `
        <div class="dev-battle-bar" id="dev-battle-bar">
          <span class="dev-battle-label">🛠️ 測試</span>
          <button type="button" class="btn-xs btn-gold" id="btn-dev-energy">⚡ +300 能量</button>
          <button type="button" class="btn-xs btn-secondary" id="btn-dev-cannon">💥 滿大砲</button>
          <button type="button" class="btn-xs btn-primary" id="btn-dev-heal">❤️ 主堡補滿</button>
          ${stage.bossDuel ? `
            <button type="button" class="btn-xs btn-gold" id="btn-dev-weakpoint">🎯 出弱點核</button>
            <button type="button" class="btn-xs btn-demon" id="btn-dev-phase">⏭️ 跳下階段</button>
          ` : ''}
        </div>
      ` : ''}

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
  const walletBtn = document.getElementById('btn-wallet');
  const cannonBtn = document.getElementById('btn-cannon');
  const autoBtn = document.getElementById('btn-auto-deploy');
  const autoValEl = document.getElementById('btn-auto-val');
  const kbToggleBtn = document.getElementById('btn-toggle-kb');
  const kbValEl = document.getElementById('btn-kb-val');

  const autoIconSwitcher = createIconSwitcher(document.getElementById('btn-auto-icon'), ['mecha', 'manual'], {
    size: 16,
    initialKey: autoDeploy ? 'mecha' : 'manual',
  });
  const kbIconSwitcher = createIconSwitcher(document.getElementById('btn-kb-icon'), ['eye', 'blind_fade', 'blind'], {
    size: 16,
    initialKey: kbDef.icon,
  });

  const renderer = new BattleRenderer(canvas);
  activeRenderer = renderer;

  virtualKb = new VirtualKeyboardUI(kbEl, (code, opts) => {
    if (activeBattle) activeBattle.handleKeyCode(code, opts);
  });

  activeBattleHud = createClassicBattleHud({
    shellEl,
    cardsEl,
    energyEl: document.getElementById('hud-energy'),
    energyValEl: document.getElementById('hud-energy-val'),
    comboEl: document.getElementById('hud-combo'),
    comboIconEl: document.getElementById('hud-combo-icon'),
    comboValEl: document.getElementById('hud-combo-val'),
    trainingValEl: document.getElementById('hud-training-val'),
    walletBtn,
    walletUpEl: document.getElementById('btn-wallet-up'),
    walletValEl: document.getElementById('btn-wallet-val'),
    cannonBtn,
    cannonIconEl: document.getElementById('btn-cannon-icon'),
    cannonValEl: document.getElementById('btn-cannon-val'),
    getCardSpriteUrl: (c) => getMechaSpriteUrl(c.def.id, c.evoStage, c.form),
    onSelectCard: (idx) => {
      if (activeBattle) activeBattle.selectCard(idx);
    },
  });

  activeBattle = new BattleEngine(stage, save, renderer, {
    recentPromptKeys: sessionRecentPromptKeys,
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
      if (activeBattleHud) activeBattleHud.update(hud);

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
      teardownBattle();
      const todayStr = getLocalDateString();
      const wasDemonUnlocked = isDemonModeUnlocked(save);
      const wasConquestUnlocked = isConquestUnlocked(save);
      const leveledUp = addPilotExp(save, res.bonusExp);
      save.gold += res.goldReward;
      let unlocks = { newUnits: [], newTurrets: [] };
      let isNewRecord = false;
      let conquestOutcome = null;
      const curLang = save.settings?.lang || 'zh';

      if (stage.isConquest) {
        if (res.victory) {
          conquestOutcome = applyConquestVictory(save, stage, res, todayStr);
          if (stage.conquestRegionId) conquestRegionId = stage.conquestRegionId;
          if (conquestOutcome.newlyRevealedIds?.length > 0) {
            conquestSelectedNodeId = conquestOutcome.newlyRevealedIds[0];
          }
          conquestRecentAnim = {
            capturedNodeId: stage.conquestNodeId,
            revealedNodeIds: conquestOutcome.newlyRevealedIds || [],
            revealedCacheIds: (conquestOutcome.newlyRevealedCaches || []).map((c) => c.id),
          };
        }
      } else if (stage.isTraining) {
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
          if (res.isDailyBounty) {
            claimDailyBounty(save, stage.id, res.battleDateStr || todayStr);
          }
        }
      }

      const { spawnedChest, supplySkippedLowAccuracy } = recordConquestBattleActivity(save, res, todayStr);
      recordBattleDailyProgress(save, res, todayStr);
      const demonJustUnlocked = !wasDemonUnlocked && isDemonModeUnlocked(save);
      const conquestJustUnlocked = !wasConquestUnlocked && isConquestUnlocked(save);
      const newAchievements = checkAndNotifyAchievements(res);
      persistSave(save);
      cloudSync.markDirtyAndSchedule(save, { immediate: true });
      showResultModal(stage, res, leveledUp, unlocks, newAchievements, demonJustUnlocked, isNewRecord, {
        conquestOutcome,
        conquestJustUnlocked,
        spawnedChest,
        supplySkippedLowAccuracy,
      });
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
    autoIconSwitcher.set(next ? 'mecha' : 'manual');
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
    kbIconSwitcher.set(nextDef.icon);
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
    persistSave(save);
    goLobby(activeTab);
  };

  if (DEV_MODE) {
    const devEnergyBtn = document.getElementById('btn-dev-energy');
    if (devEnergyBtn) {
      devEnergyBtn.onclick = () => {
        if (activeBattle) {
          activeBattle.addEnergy(300);
          activeBattle.emitHud();
        }
        devEnergyBtn.blur();
      };
    }
    const devCannonBtn = document.getElementById('btn-dev-cannon');
    if (devCannonBtn) {
      devCannonBtn.onclick = () => {
        if (activeBattle && activeBattle.turretDef) {
          activeBattle.cannonCharge = activeBattle.turretDef.chargeTime;
          activeBattle.emitHud();
        }
        devCannonBtn.blur();
      };
    }
    const devHealBtn = document.getElementById('btn-dev-heal');
    if (devHealBtn) {
      devHealBtn.onclick = () => {
        if (activeBattle) {
          activeBattle.playerBaseHp = activeBattle.playerBaseMaxHp;
          activeBattle.emitHud();
        }
        devHealBtn.blur();
      };
    }
    const devWeakpointBtn = document.getElementById('btn-dev-weakpoint');
    if (devWeakpointBtn) {
      devWeakpointBtn.onclick = () => {
        if (activeBattle && activeBattle.isBossDuel) {
          activeBattle.spawnStageGimmickTarget('weakpoint_core');
          activeBattle.syncTargetPrompts();
        }
        devWeakpointBtn.blur();
      };
    }
    const devPhaseBtn = document.getElementById('btn-dev-phase');
    if (devPhaseBtn) {
      devPhaseBtn.onclick = () => {
        if (activeBattle && activeBattle.isBossDuel) {
          activeBattle.devAdvanceBossPhase();
        }
        devPhaseBtn.blur();
      };
    }
  }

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

function showResultModal(
  stage,
  res,
  leveledUp,
  unlocks,
  newAchievements = [],
  demonJustUnlocked = false,
  isNewRecord = false,
  extra = {}
) {
  const {
    conquestOutcome = null,
    conquestJustUnlocked = false,
    spawnedChest = null,
    supplySkippedLowAccuracy = false,
  } = extra;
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
  // Uses unmultiplied rawBaseGold * repeatMult * accMult to avoid double-multiplying difficulty/blind/conquest bonuses.
  const showChest = canClaimMysteryChest(res);
  const rawBase = res.rawBaseGold ?? stage.rewardGold ?? 120;
  const crateBaseGold = Math.round(rawBase * (res.repeatMult ?? 1) * (res.accMult ?? 1));
  const chestPool = showChest ? buildMysteryChestPool(crateBaseGold, res.crateBaseExp ?? res.earnedExp) : [];

  const sprintQualified = isSprint && showChest;
  const endlessQualified = isEndless && showChest;
  const titleIcon = isSprint
    ? (sprintQualified ? 'timer' : 'shield')
    : isEndless
      ? 'infinity'
      : res.victory
        ? (stage.isConquest ? 'flag' : stage.isDemon ? 'crown' : 'celebrate')
        : 'shield';
  const titleLabel = isSprint
    ? (sprintQualified ? '極速挑戰完成！' : '再試一次！')
    : isEndless
      ? '防線結算！'
      : res.victory
        ? (stage.isConquest
          ? (conquestOutcome?.defenseCleared ? '反攻擊退！' : conquestOutcome?.firstCapture ? '據點佔領！' : '據點勝利！')
          : stage.isDemon ? '魔王討伐！' : '任務勝利！')
        : '再試一次！';
  const titleColor = (isSprint ? sprintQualified : isEndless ? endlessQualified : res.victory)
    ? '#fde047'
    : '#f87171';

  const multParts = [];
  if (res.rewardMult > 1) {
    multParts.push(`${uiIcon('sparkle', { size: 14 })}<span>難度・盲打 ×${res.rewardMult.toFixed(2).replace(/\.00$/, '')}</span>`);
  }
  const accMultVal = res.accMult ?? 1;
  if (accMultVal >= 1.08) {
    multParts.push(`${uiIcon('target', { size: 14 })}<span>精準 ×${accMultVal.toFixed(2)}</span>`);
  } else if (accMultVal < 1) {
    multParts.push(`${uiIcon('target', { size: 14 })}<span>準度 ×${accMultVal.toFixed(2)}（放慢打更賺）</span>`);
  }
  if (res.victory && res.isDailyBounty) {
    multParts.push(`${uiIcon('trophy', { size: 14 })}<span>今日賞金</span>`);
  } else if (res.isRepeat && res.victory) {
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
  const canPushThreeStars = Boolean(
    stage.isConquest &&
    res.victory &&
    (stage.conquestRunType === 'capture' || stage.conquestRunType === 'defense') &&
    res.stars < 3
  );
  const hideRetry = Boolean(
    stage.isConquest &&
    res.victory &&
    (stage.conquestRunType === 'capture' || stage.conquestRunType === 'defense') &&
    !canPushThreeStars
  );
  const retryLabel = canPushThreeStars ? '衝 3 星' : '再玩';
  const revealedCacheNames = (conquestOutcome?.newlyRevealedCaches || []).map((c) => c.name);

  modal.innerHTML = `
    <div class="modal-card ${stage.isDemon ? 'modal-demon' : ''}">
      <h2 class="ui-inline ui-inline-center" style="color:${titleColor}">
        ${uiIcon(titleIcon, { size: 24 })}<span>${titleLabel}</span>
      </h2>
      <div class="result-stars-row">${starHtml}</div>
      ${isNewRecord ? `<div class="unlock-banner ui-inline ui-inline-center">${uiIcon('celebrate', { size: 16 })}<span>打破個人最高紀錄！</span></div>` : ''}
      ${bonusMultHtml}
      ${conquestJustUnlocked ? `<div class="unlock-banner ui-inline ui-inline-center">${uiIcon('flag', { size: 16 })}<span>解鎖「機甲大陸」據點地圖！</span></div>` : ''}
      ${conquestOutcome?.firstCapture ? `<div class="unlock-banner ui-inline ui-inline-center">${uiIcon('flag', { size: 16 })}<span>${conquestOutcome.newlyRevealedIds?.length > 0 ? '插上我方旗幟！前方迷霧已揭開！' : '插上我方旗幟！領地強化已啟動！'}</span></div>` : ''}
      ${conquestOutcome?.defenseCleared ? `<div class="unlock-banner ui-inline ui-inline-center">${uiIcon('shield', { size: 16 })}<span>成功守住據點，強化已恢復！</span></div>` : ''}
      ${conquestOutcome?.regionJustCleared ? `<div class="unlock-banner ui-inline ui-inline-center">${uiIcon('trophy', { size: 16 })}<span>制霸「${conquestOutcome.regionJustCleared.name}」！</span></div>` : ''}
      ${revealedCacheNames.length > 0 ? `<div class="unlock-banner ui-inline ui-inline-center">${uiIcon('gift', { size: 16 })}<span>發現隱藏寶箱：${revealedCacheNames.join('、')}！</span></div>` : ''}
      ${spawnedChest ? `<div class="unlock-banner ui-inline ui-inline-center">${uiIcon('gift', { size: 16 })}<span>機甲大陸發現一顆漂流寶箱！</span></div>` : ''}
      ${supplySkippedLowAccuracy ? `<div class="conquest-supply-tip ui-inline ui-inline-center">${uiIcon('target', { size: 15 })}<span>打慢一點提高準度，才能累積今天的前線補給！</span></div>` : ''}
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
        ${conquestJustUnlocked ? `<button class="btn-primary ui-inline" id="btn-to-conquest">${uiIcon('flag', { size: 16 })}<span>前往機甲大陸</span></button>` : ''}
        ${hideRetry ? '' : `<button class="${conquestJustUnlocked ? 'btn-ghost' : 'btn-primary'} ui-inline" id="btn-retry">${uiIcon('retry', { size: 16 })}<span>${retryLabel}</span></button>`}
        ${newAchievements.length > 0
          ? `<button class="btn-gold ui-inline" id="btn-to-ach">${uiIcon('trophy', { size: 16 })}<span>領獎</span></button>`
          : `<button class="btn-gold ui-inline" id="btn-to-pilot">${uiIcon('bolt', { size: 16 })}<span>強化</span></button>`
        }
        <button class="${hideRetry && !conquestJustUnlocked ? 'btn-primary' : 'btn-ghost'} ui-inline" id="btn-to-home">${uiIcon(stage.isConquest ? 'flag' : 'map', { size: 16 })}<span>${stage.isConquest ? '回大陸' : '出擊'}</span></button>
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
        cloudSync.markDirtyAndSchedule(save, { immediate: true });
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

  const toConquestBtn = modal.querySelector('#btn-to-conquest');
  if (toConquestBtn) {
    toConquestBtn.onclick = () => {
      modal.remove();
      goLobby('stages', { nextStageMode: 'conquest' });
    };
  }
  const retryBtn = modal.querySelector('#btn-retry');
  if (retryBtn) {
    retryBtn.onclick = () => {
      modal.remove();
      if (stage.isConquest) {
        const fresh = buildConquestStageConfig(save, stage.conquestNodeId, {
          forceReplay: stage.conquestRunType === 'replay' || canPushThreeStars,
        });
        if (fresh) startBattle(fresh);
      } else {
        startBattle(stage);
      }
    };
  }
  const pilotBtn = modal.querySelector('#btn-to-pilot');
  if (pilotBtn) {
    pilotBtn.onclick = () => {
      modal.remove();
      goLobby('pilot');
    };
  }
  const achBtn = modal.querySelector('#btn-to-ach');
  if (achBtn) {
    achBtn.onclick = () => {
      modal.remove();
      goLobby('achievements');
    };
  }
  modal.querySelector('#btn-to-home').onclick = () => {
    modal.remove();
    goLobby('stages', {
      nextStageMode: stage.isConquest ? 'conquest' : stage.isDemon ? 'demon' : stage.isTraining ? 'training' : 'normal',
    });
  };
}

// Initial boot
renderHome();
