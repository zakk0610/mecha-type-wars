// LocalStorage Persistence + Save Transfer Code + Pilot RPG, Touch-Typing Mastery, Turret Upgrades & Daily Missions

import {
  MECHA_UNITS,
  MECHA_COMBINERS,
  COMBINER_CLASS_MODS,
  COMBINE_UNLOCK_LEVEL,
  COMBINE_STD_INTERVAL,
  BASE_MAX_LEVEL,
  FORTRESS_UPGRADES,
  BASE_FORT_DEF,
  BASE_PASSIVE_MAX_LEVEL,
  BASE_PASSIVE_UPGRADE_COSTS,
  BASE_PASSIVE_SKILLS,
  BASE_TURRETS,
  TURRET_UPGRADE_COSTS,
  STAGES,
  DEMON_STAGES,
  TALENT_TREES,
  TALENT_TIER_REQ,
  TALENT_POINT_CAP,
  PARAGON_UNLOCK_LEVEL,
  PARAGON_MAX_RANK,
  PARAGON_TRACKS,
  KEYSTONE_RUNES,
  BUILD_PRESETS,
  ACHIEVEMENTS,
  KB_MODES,
  DIFFICULTY_REWARD_MULT,
  DIFFICULTY_EXP_MULT,
} from '../data/gameData.js';
import {
  CODE_TO_KEY,
  TYPING_ZONES,
  getKeyMasteryTier,
  getKeyboardMasterySummary,
} from '../data/keyboardMap.js';
import {
  STAR_KEYS,
  STAR_LABELS,
  isSwitchableMecha,
  canSwitchMechaForm,
  getMechaFormSpec,
  getActiveMechaForm,
} from './mechaForms.js';
import {
  MECHA_PRICE_STEP_RATE,
  DEV_STORAGE_KEY,
  isDevModeActive,
  clampInt,
  normalizeKeyStats,
  encodeSaveCode,
  decodeSaveCode,
  loadSaveFromStorage,
  persistSaveToStorage,
  resetSaveInStorage,
  isUnitUnlocked,
  isTurretUnlocked,
  getPurchasedMechaCountFor,
  getUnitUnlockCostFor,
  unlockUnitWithGoldFor,
  unlockTurretWithGold,
  expForNextLevel,
  addPilotExp,
  getTotalStars,
  UNIT_UPGRADE_BASE_COST,
  UNIT_UPGRADE_STEP_COST,
  UNIT_UPGRADE_PRICE_REF,
  getUnitUpgradeCostFor,
  getEvolutionStage,
  toggleUnitForm,
  getDominantTalentBranch as getDominantTalentBranchForTrees,
} from './saveCodec.js';
import {
  createDefaultConquestSave,
  normalizeConquestSave,
  isConquestUnlocked,
  getCapturedCount,
  getClearedRegions,
} from './conquest.js';
import { CONQUEST_STRONGHOLDS, CONQUEST_CACHES } from '../data/conquestData.js';

export {
  MECHA_PRICE_STEP_RATE,
  UNIT_UPGRADE_BASE_COST,
  UNIT_UPGRADE_STEP_COST,
  UNIT_UPGRADE_PRICE_REF,
  isUnitUnlocked,
  isTurretUnlocked,
  unlockTurretWithGold,
  expForNextLevel,
  addPilotExp,
  getTotalStars,
  getEvolutionStage,
  getEvolutionStage as getBaseEvolutionStage,
  toggleUnitForm,
};

const STORAGE_KEY = 'mecha_type_wars_save_v1';

const INITIAL_UNITS = ['shield', 'beam'];
const INITIAL_TURRETS = [];

const TALENT_MAP = new Map();
for (const tree of TALENT_TREES) {
  for (const node of tree.nodes) {
    TALENT_MAP.set(node.id, { ...node, branch: tree.branch });
  }
}

const ACHIEVEMENT_MAP = new Map(ACHIEVEMENTS.map((a) => [a.id, a]));
const VALID_KEYSTONES = new Set(['a4', 'b4', 'c4']);
const VALID_KB_MODES = new Set(Object.keys(KB_MODES));
const VALID_ZONES = new Set(TYPING_ZONES.map((z) => z.id));

export function getLocalDateString(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function daysBetween(dateA, dateB) {
  if (!dateA || !dateB) return 999;
  const a = Date.parse(`${dateA}T00:00:00Z`);
  const b = Date.parse(`${dateB}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 999;
  return Math.round((b - a) / 86400000);
}

export function getDailyMissionTier(save) {
  const maxGold = Math.max(
    getKeyboardMasterySummary(save?.keyStats, 'zh').gold,
    getKeyboardMasterySummary(save?.keyStats, 'en').gold
  );
  if (isConquestUnlocked(save) || maxGold >= 20) return 3;
  if (isDemonModeUnlocked(save) || maxGold >= 8) return 2;
  return 1;
}

function buildDailyMissions(dateStr, tier = 1) {
  if (tier >= 3) {
    return [
      {
        id: 'daily_keys',
        icon: '⌨️',
        title: '特訓打字 160 鍵',
        target: 160,
        progress: 0,
        rewardGold: 80,
        claimed: false,
        date: dateStr,
      },
      {
        id: 'daily_combo',
        icon: '🔥',
        title: '高準度連擊 35 連',
        target: 35,
        progress: 0,
        rewardGold: 100,
        claimed: false,
        date: dateStr,
      },
      {
        id: 'daily_blind_master',
        icon: '🕶️',
        title: '盲打完賽或極速 115 擊',
        target: 1,
        progress: 0,
        rewardGold: 120,
        claimed: false,
        date: dateStr,
      },
    ];
  }
  if (tier === 2) {
    return [
      {
        id: 'daily_keys',
        icon: '⌨️',
        title: '熱身打字 120 鍵',
        target: 120,
        progress: 0,
        rewardGold: 80,
        claimed: false,
        date: dateStr,
      },
      {
        id: 'daily_combo',
        icon: '🔥',
        title: '單場達 25 連擊',
        target: 25,
        progress: 0,
        rewardGold: 100,
        claimed: false,
        date: dateStr,
      },
      {
        id: 'daily_drill',
        icon: '🎯',
        title: '弱鍵、極速或盲打特訓 1 場',
        target: 1,
        progress: 0,
        rewardGold: 120,
        claimed: false,
        date: dateStr,
      },
    ];
  }
  return [
    {
      id: 'daily_keys',
      icon: '⌨️',
      title: '熱身打字 80 鍵',
      target: 80,
      progress: 0,
      rewardGold: 80,
      claimed: false,
      date: dateStr,
    },
    {
      id: 'daily_combo',
      icon: '🔥',
      title: '單場達 15 連擊',
      target: 15,
      progress: 0,
      rewardGold: 100,
      claimed: false,
      date: dateStr,
    },
    {
      id: 'daily_blind',
      icon: '🕶️',
      title: '半盲或盲打完賽 1 場',
      target: 1,
      progress: 0,
      rewardGold: 120,
      claimed: false,
      date: dateStr,
    },
  ];
}

export function createDefaultSave() {
  return {
    pilotName: '小王牌',
    level: 1,
    exp: 0,
    gold: 120,
    statPointsSpent: { atk: 0, def: 0, spd: 0, eco: 0 },
    paragonPointsSpent: { might: 0, bastion: 0, tempo: 0, fortune: 0 },
    talentRanks: {},
    talents: [],
    keystoneRunes: {
      a4: KEYSTONE_RUNES.a4[0].id,
      b4: KEYSTONE_RUNES.b4[0].id,
      c4: KEYSTONE_RUNES.c4[0].id,
    },
    unitLevels: {
      shield: 1,
      beam: 1,
      falcon: 1,
      missile: 1,
      saber: 1,
      funnel: 1,
      ace: 1,
    },
    unitForms: {
      shield: 'humanoid',
      beam: 'humanoid',
      falcon: 'beast',
      missile: 'beast',
      funnel: 'humanoid',
    },
    turretLevels: {
      knockback: 1,
      freeze: 1,
      burn: 1,
      pierce: 1,
    },
    fortressLevels: {
      hp: 0,
      def: 0,
      block: 0,
    },
    unlockedBaseSkills: [],
    baseSkillLevels: {
      pulse: 1,
      barrier: 1,
      thunder: 1,
    },
    unlockedUnits: [...INITIAL_UNITS],
    unlockedTurrets: [...INITIAL_TURRETS],
    unlockedCombiners: [],
    deck: [...INITIAL_UNITS], // 2..5 active battle slots
    selectedTurret: null,
    stageStars: {}, // { 1: 3, 2: 2 }
    demonStageStars: {}, // { 1: 3, 2: 2, ... }
    blindClearedStages: {}, // { 1: true, ... }
    totalBossBreaks: 0,
    totalAirdrops: 0,
    totalCannonsFired: 0,
    totalGattaiKills: 0,
    totalCombines: 0,
    totalCombineTitanKills: 0,
    wordCleared: false,
    clearedLangs: [], // ['zh', 'en']
    bestSprintHits: { zh: 0, en: 0 },
    bestEndlessWave: 0,
    achievements: [], // unlocked achievement IDs
    claimedAchievements: [], // claimed reward IDs
    clearedKeystones: [], // ['a4', 'b4', 'c4']
    equippedBadge: '', // title badge icon from unlocked achievements
    daily: {
      date: '',
      tier: 1,
      streak: 0,
      lastActiveDate: '',
      shieldAvailable: true,
      missions: [],
      bonusClaimed: false,
      bountyStageId: null,
      bountyClaimed: false,
    },
    conquest: createDefaultConquestSave(),
    settings: {
      lang: 'zh', // 'zh' | 'en'
      difficulty: 'starter', // 'starter' | 'combo' | 'word'
      typingZone: 'all', // 'all' | 'home' | 'top' | 'bottom' | 'tones' | 'weak'
      kbMode: 'guide', // 'guide' | 'fade' | 'blind'
      muted: false,
      bgm: true,
      tts: true,
      autoDeploy: true,
      kbCollapsed: false,
      cannonCutin: true,
    },
    keyStats: {},
  };
}

function normalizeTalentRanks(rawRanks, rawLegacyList) {
  const ranks = {};
  let keystoneChosen = null;

  if (rawRanks && typeof rawRanks === 'object' && !Array.isArray(rawRanks)) {
    for (const [id, val] of Object.entries(rawRanks)) {
      const node = TALENT_MAP.get(id);
      if (!node) continue;
      const r = clampInt(val, 0, node.maxRank || 1, 0);
      if (r <= 0) continue;
      if (node.isKeystone) {
        if (keystoneChosen) continue;
        keystoneChosen = id;
      }
      ranks[id] = r;
    }
  } else if (Array.isArray(rawLegacyList)) {
    // Seamless migration from v2/v3 boolean talent IDs array
    for (const id of rawLegacyList) {
      const node = TALENT_MAP.get(id);
      if (!node || ranks[id]) continue;
      if (node.isKeystone) {
        if (keystoneChosen) continue;
        keystoneChosen = id;
      }
      ranks[id] = 1;
    }
  }

  return ranks;
}

function normalizeDaily(rawDaily) {
  const def = createDefaultSave().daily;
  if (!rawDaily || typeof rawDaily !== 'object') return def;
  const date = typeof rawDaily.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawDaily.date) ? rawDaily.date : '';
  const lastActiveDate = typeof rawDaily.lastActiveDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawDaily.lastActiveDate)
    ? rawDaily.lastActiveDate
    : '';
  const streak = clampInt(rawDaily.streak, 0, 9999, 0);
  const shieldAvailable = rawDaily.shieldAvailable === undefined ? true : Boolean(rawDaily.shieldAvailable);
  const bonusClaimed = Boolean(rawDaily.bonusClaimed);
  const validNormalIds = new Set(STAGES.map((s) => s.id));
  const parsedBountyId = clampInt(rawDaily.bountyStageId, 1, 99, 0);
  const bountyStageId = date && validNormalIds.has(parsedBountyId) ? parsedBountyId : null;
  const bountyClaimed = bountyStageId !== null ? Boolean(rawDaily.bountyClaimed) : false;
  let tier = clampInt(rawDaily.tier, 1, 3, 0);
  if (!tier && Array.isArray(rawDaily.missions)) {
    if (rawDaily.missions.some((m) => m && m.id === 'daily_blind_master')) tier = 3;
    else if (rawDaily.missions.some((m) => m && m.id === 'daily_drill')) tier = 2;
    else tier = 1;
  }
  if (!tier) tier = 1;
  let missions = [];
  if (date && Array.isArray(rawDaily.missions) && rawDaily.missions.length > 0) {
    const templateList = buildDailyMissions(date, tier);
    const templateMap = new Map(templateList.map((m) => [m.id, m]));
    missions = templateList.map((tpl) => {
      const found = rawDaily.missions.find((m) => m && m.id === tpl.id);
      if (!found) return tpl;
      return {
        ...tpl,
        progress: clampInt(found.progress, 0, tpl.target, 0),
        claimed: Boolean(found.claimed),
      };
    });
    if (missions.length !== templateMap.size) missions = buildDailyMissions(date, tier);
  }
  return { date, tier, streak, lastActiveDate, shieldAvailable, missions, bonusClaimed, bountyStageId, bountyClaimed };
}

export function normalizeSave(parsed) {
  const def = createDefaultSave();
  const safeParsed = parsed && typeof parsed === 'object' ? parsed : {};

  const stageStars = {};
  if (safeParsed.stageStars && typeof safeParsed.stageStars === 'object') {
    for (const [k, v] of Object.entries(safeParsed.stageStars)) {
      const id = clampInt(k, 1, 99, 0);
      if (id > 0) stageStars[id] = clampInt(v, 0, 3, 0);
    }
  }
  const demonStageStars = {};
  if (safeParsed.demonStageStars && typeof safeParsed.demonStageStars === 'object') {
    for (const [k, v] of Object.entries(safeParsed.demonStageStars)) {
      const id = clampInt(k, 1, 99, 0);
      if (id > 0) demonStageStars[id] = clampInt(v, 0, 3, 0);
    }
  }
  const blindClearedStages = {};
  if (safeParsed.blindClearedStages && typeof safeParsed.blindClearedStages === 'object') {
    for (const [k, v] of Object.entries(safeParsed.blindClearedStages)) {
      const id = clampInt(k, 1, 999, 0);
      if (id > 0 && v) blindClearedStages[id] = true;
    }
  }
  // Derive unlocked units/turrets safely (both non-starter mechas and all base turrets are purchased with gold only)
  const unlockedUnitsSet = new Set(
    Array.isArray(safeParsed.unlockedUnits) && safeParsed.unlockedUnits.length > 0
      ? safeParsed.unlockedUnits
      : INITIAL_UNITS
  );
  INITIAL_UNITS.forEach((id) => unlockedUnitsSet.add(id));
  const unlockedUnits = MECHA_UNITS.map((u) => u.id).filter((id) => unlockedUnitsSet.has(id));

  const unlockedTurretsSet = new Set(
    Array.isArray(safeParsed.unlockedTurrets)
      ? safeParsed.unlockedTurrets
      : INITIAL_TURRETS
  );
  INITIAL_TURRETS.forEach((id) => unlockedTurretsSet.add(id));
  const unlockedTurrets = BASE_TURRETS.map((t) => t.id).filter((id) => unlockedTurretsSet.has(id));

  const unlockedCombinersSet = new Set(
    Array.isArray(safeParsed.unlockedCombiners) ? safeParsed.unlockedCombiners : []
  );
  const unlockedCombiners = MECHA_COMBINERS.map((c) => c.id).filter((id) => unlockedCombinersSet.has(id));

  // Filter deck to unlocked units (1..5 unique)
  const rawDeck = Array.isArray(safeParsed.deck) ? safeParsed.deck : [];
  let deck = [...new Set(rawDeck)].filter((id) => unlockedUnitsSet.has(id)).slice(0, 5);
  if (deck.length === 0) {
    deck = unlockedUnits.slice(0, Math.min(5, unlockedUnits.length));
  }

  const selectedTurret = unlockedTurretsSet.has(safeParsed.selectedTurret)
    ? safeParsed.selectedTurret
    : (unlockedTurrets[0] || null);

  const rawStats = safeParsed.statPointsSpent && typeof safeParsed.statPointsSpent === 'object' ? safeParsed.statPointsSpent : {};
  const statPointsSpent = {
    atk: clampInt(rawStats.atk, 0, 999, 0),
    def: clampInt(rawStats.def, 0, 999, 0),
    spd: clampInt(rawStats.spd, 0, 999, 0),
    eco: clampInt(rawStats.eco, 0, 999, 0),
  };

  const rawParagon = safeParsed.paragonPointsSpent && typeof safeParsed.paragonPointsSpent === 'object'
    ? safeParsed.paragonPointsSpent
    : {};
  const paragonPointsSpent = {};
  for (const track of PARAGON_TRACKS) {
    paragonPointsSpent[track.id] = clampInt(rawParagon[track.id], 0, PARAGON_MAX_RANK, 0);
  }

  const rawRunes = safeParsed.keystoneRunes && typeof safeParsed.keystoneRunes === 'object'
    ? safeParsed.keystoneRunes
    : {};
  const keystoneRunes = {};
  for (const [ksId, list] of Object.entries(KEYSTONE_RUNES)) {
    const validIds = new Set(list.map((r) => r.id));
    keystoneRunes[ksId] = validIds.has(rawRunes[ksId]) ? rawRunes[ksId] : list[0].id;
  }

  const rawUnitLvs = safeParsed.unitLevels && typeof safeParsed.unitLevels === 'object' ? safeParsed.unitLevels : {};
  const unitLevels = {};
  MECHA_UNITS.forEach((u) => {
    unitLevels[u.id] = clampInt(rawUnitLvs[u.id], 1, 20, 1);
  });

  const rawUnitForms = safeParsed.unitForms && typeof safeParsed.unitForms === 'object' ? safeParsed.unitForms : {};
  const unitForms = {};
  MECHA_UNITS.forEach((u) => {
    if (!isSwitchableMecha(u.id)) return;
    const defaultForm = getMechaFormSpec(u.id)?.defaultForm || 'humanoid';
    const requested = rawUnitForms[u.id] === 'beast' || rawUnitForms[u.id] === 'humanoid'
      ? rawUnitForms[u.id]
      : defaultForm;
    unitForms[u.id] = requested !== defaultForm && canSwitchMechaForm(u.id, unitLevels[u.id])
      ? requested
      : defaultForm;
  });

  const rawTurretLvs = safeParsed.turretLevels && typeof safeParsed.turretLevels === 'object' ? safeParsed.turretLevels : {};
  const turretLevels = {};
  BASE_TURRETS.forEach((t) => {
    turretLevels[t.id] = clampInt(rawTurretLvs[t.id], 1, 10, 1);
  });

  const rawFortressLvs = safeParsed.fortressLevels && typeof safeParsed.fortressLevels === 'object'
    ? safeParsed.fortressLevels
    : null;
  const fortressLevels = {};
  if (rawFortressLvs) {
    FORTRESS_UPGRADES.forEach((f) => {
      fortressLevels[f.id] = clampInt(rawFortressLvs[f.id], 0, f.maxLevel, 0);
    });
  } else if (Number(safeParsed.baseLevel) > 1) {
    // Seamless migration from legacy single baseLevel (1..10) into independent 3-track levels
    const legacyDelta = clampInt(safeParsed.baseLevel, 1, 10, 1) - 1;
    fortressLevels.hp = clampInt(legacyDelta, 0, 20, 0);
    fortressLevels.def = clampInt(legacyDelta, 0, 15, 0);
    fortressLevels.block = clampInt(Math.floor(legacyDelta / 2), 0, 10, 0);
  } else {
    FORTRESS_UPGRADES.forEach((f) => {
      fortressLevels[f.id] = 0;
    });
  }
  const validBaseSkillIds = new Set(BASE_PASSIVE_SKILLS.map((s) => s.id));
  const unlockedBaseSkills = Array.isArray(safeParsed.unlockedBaseSkills)
    ? [...new Set(safeParsed.unlockedBaseSkills)].filter((id) => validBaseSkillIds.has(id))
    : [];
  const rawBaseSkillLvs = safeParsed.baseSkillLevels && typeof safeParsed.baseSkillLevels === 'object'
    ? safeParsed.baseSkillLevels
    : {};
  const baseSkillLevels = {};
  BASE_PASSIVE_SKILLS.forEach((s) => {
    baseSkillLevels[s.id] = clampInt(rawBaseSkillLvs[s.id], 1, BASE_PASSIVE_MAX_LEVEL, 1);
  });

  const rawSettings = safeParsed.settings && typeof safeParsed.settings === 'object' ? safeParsed.settings : {};
  const kbMode = VALID_KB_MODES.has(rawSettings.kbMode)
    ? rawSettings.kbMode
    : (rawSettings.kbCollapsed ? 'blind' : 'guide');
  const settings = {
    lang: rawSettings.lang === 'en' ? 'en' : 'zh',
    difficulty: ['starter', 'combo', 'word'].includes(rawSettings.difficulty) ? rawSettings.difficulty : 'starter',
    typingZone: VALID_ZONES.has(rawSettings.typingZone) ? rawSettings.typingZone : 'all',
    kbMode,
    muted: Boolean(rawSettings.muted),
    bgm: rawSettings.bgm === undefined ? true : Boolean(rawSettings.bgm),
    tts: rawSettings.tts === undefined ? true : Boolean(rawSettings.tts),
    autoDeploy: rawSettings.autoDeploy === undefined ? true : Boolean(rawSettings.autoDeploy),
    kbCollapsed: kbMode === 'blind',
    cannonCutin: rawSettings.cannonCutin === undefined ? true : Boolean(rawSettings.cannonCutin),
  };

  const talentRanks = normalizeTalentRanks(safeParsed.talentRanks, safeParsed.talents);
  const talents = Object.keys(talentRanks);

  const achievements = Array.isArray(safeParsed.achievements)
    ? [...new Set(safeParsed.achievements)].filter((id) => ACHIEVEMENT_MAP.has(id))
    : [];
  const achSet = new Set(achievements);
  const claimedAchievements = Array.isArray(safeParsed.claimedAchievements)
    ? [...new Set(safeParsed.claimedAchievements)].filter((id) => achSet.has(id))
    : [];
  const clearedKeystones = Array.isArray(safeParsed.clearedKeystones)
    ? [...new Set(safeParsed.clearedKeystones)].filter((id) => VALID_KEYSTONES.has(id))
    : [];
  const clearedLangs = Array.isArray(safeParsed.clearedLangs)
    ? [...new Set(safeParsed.clearedLangs)].filter((l) => l === 'zh' || l === 'en')
    : [];

  const unlockedBadges = new Set(
    achievements.map((id) => ACHIEVEMENT_MAP.get(id)?.titleBadge).filter(Boolean)
  );
  const equippedBadge =
    typeof safeParsed.equippedBadge === 'string' && unlockedBadges.has(safeParsed.equippedBadge)
      ? safeParsed.equippedBadge
      : '';

  const rawSprint = safeParsed.bestSprintHits && typeof safeParsed.bestSprintHits === 'object' ? safeParsed.bestSprintHits : {};
  const bestSprintHits = {
    zh: clampInt(rawSprint.zh, 0, 9999, 0),
    en: clampInt(rawSprint.en, 0, 9999, 0),
  };

  return {
    pilotName: typeof safeParsed.pilotName === 'string' && safeParsed.pilotName.trim()
      ? safeParsed.pilotName.trim().slice(0, 16)
      : def.pilotName,
    level: clampInt(safeParsed.level, 1, 999, 1),
    exp: clampInt(safeParsed.exp, 0, 999999, 0),
    gold: clampInt(safeParsed.gold, 0, 9999999, def.gold),
    statPointsSpent,
    paragonPointsSpent,
    unitLevels,
    unitForms,
    turretLevels,
    fortressLevels,
    unlockedBaseSkills,
    baseSkillLevels,
    settings,
    stageStars,
    demonStageStars,
    blindClearedStages,
    totalBossBreaks: clampInt(safeParsed.totalBossBreaks, 0, 99999, 0),
    totalAirdrops: clampInt(safeParsed.totalAirdrops, 0, 99999, 0),
    totalCannonsFired: clampInt(safeParsed.totalCannonsFired, 0, 99999, 0),
    totalGattaiKills: clampInt(safeParsed.totalGattaiKills, 0, 99999, 0),
    totalCombines: clampInt(safeParsed.totalCombines, 0, 99999, 0),
    totalCombineTitanKills: clampInt(safeParsed.totalCombineTitanKills, 0, 99999, 0),
    wordCleared: Boolean(safeParsed.wordCleared),
    clearedLangs,
    bestSprintHits,
    bestEndlessWave: clampInt(safeParsed.bestEndlessWave, 0, 999, 0),
    achievements,
    claimedAchievements,
    clearedKeystones,
    equippedBadge,
    daily: normalizeDaily(safeParsed.daily),
    conquest: normalizeConquestSave(safeParsed.conquest),
    keyStats: normalizeKeyStats(safeParsed.keyStats),
    unlockedUnits,
    unlockedTurrets,
    unlockedCombiners,
    deck,
    selectedTurret,
    talentRanks,
    talents,
    keystoneRunes,
  };
}

export function getActiveStorageKey() {
  return isDevModeActive() ? DEV_STORAGE_KEY : STORAGE_KEY;
}

export function loadSave() {
  return loadSaveFromStorage(getActiveStorageKey(), createDefaultSave, normalizeSave);
}

export function persistSave(save) {
  persistSaveToStorage(getActiveStorageKey(), save);
}

export function resetSave() {
  return resetSaveInStorage(getActiveStorageKey(), createDefaultSave);
}

export function exportSaveCode(save) {
  return encodeSaveCode(save);
}

export function importSaveObject(parsed) {
  if (!parsed || typeof parsed !== 'object' || typeof parsed.level !== 'number') {
    throw new Error('存檔資料損毀');
  }
  const merged = normalizeSave(parsed);
  persistSave(merged);
  return merged;
}

export function importSaveCode(code) {
  const parsed = decodeSaveCode(code);
  return importSaveObject(parsed);
}

// ============================================================
// Touch-Typing Mastery, Reward Multiplier & Daily Mission Helpers
// ============================================================

export function getEffectiveKbMode(save) {
  const mode = save?.settings?.kbMode;
  if (VALID_KB_MODES.has(mode)) return mode;
  return save?.settings?.kbCollapsed ? 'blind' : 'guide';
}

export const REPEAT_CLEAR_REWARD_MULT = 0.55;
export const MAX_POSITIVE_GOLD_MULT = 2.0;

export function getRewardMultiplier(save, kbModeOverride = null) {
  const diff = save?.settings?.difficulty || 'starter';
  const effectiveKbMode = VALID_KB_MODES.has(kbModeOverride) ? kbModeOverride : getEffectiveKbMode(save);
  const diffMult = DIFFICULTY_REWARD_MULT[diff] || 1.0;
  const expDiffMult = DIFFICULTY_EXP_MULT[diff] ?? diffMult;
  const kbDef = KB_MODES[effectiveKbMode] || KB_MODES.guide;
  const diffBonus = Number((diffMult - 1).toFixed(2));
  const kbBonus = Number(((kbDef.rewardMult || 1.0) - 1).toFixed(2));
  const totalMult = Number((1 + diffBonus + kbBonus).toFixed(2));
  return {
    diffMult,
    expDiffMult,
    kbMult: kbDef.rewardMult,
    diffBonus,
    kbBonus,
    kbMode: effectiveKbMode,
    totalMult,
    expTotalMult: Number((expDiffMult * kbDef.rewardMult).toFixed(2)),
  };
}

export function getStagePreviewGold(save, stage, todayStr = getLocalDateString()) {
  if (!stage || stage.isTraining) return null;
  if (!stage.isDemon && !stage.isConquest && isDailyBountyActive(save, stage, todayStr)) {
    const multInfo = getRewardMultiplier(save);
    return Math.round(getDailyBountyBaseGold(save, stage) * multInfo.totalMult);
  }
  const prevStars = stage.isDemon
    ? (save?.demonStageStars?.[stage.demonStageNum] || 0)
    : (save?.stageStars?.[stage.id] || 0);
  const repeatMult = prevStars > 0 ? REPEAT_CLEAR_REWARD_MULT : 1.0;
  const multInfo = getRewardMultiplier(save);
  return Math.round((Number(stage.rewardGold) || 0) * repeatMult * multInfo.totalMult);
}

export const MYSTERY_CHEST_SPRINT_MIN_HITS = 25;
export const MYSTERY_CHEST_ENDLESS_MIN_WAVE = 2;
export const MYSTERY_CHEST_ENDLESS_MIN_HITS = 15;

/**
 * Determines whether a finished battle qualifies for the post-battle 3-crate mystery chest.
 * Standard and Demon stages require victory; training modes require reaching their target with real typing.
 * @param {{ victory?: boolean, trainingKind?: string | null, hits?: number, endlessWave?: number } | null | undefined} res
 */
export function canClaimMysteryChest(res) {
  if (!res) return false;
  const hits = Number(res.hits) || 0;
  if (res.trainingKind === 'sprint') {
    return Boolean(res.victory) && hits >= MYSTERY_CHEST_SPRINT_MIN_HITS;
  }
  if (res.trainingKind === 'endless') {
    const wave = Number(res.endlessWave) || 1;
    return wave >= MYSTERY_CHEST_ENDLESS_MIN_WAVE && hits >= MYSTERY_CHEST_ENDLESS_MIN_HITS;
  }
  return Boolean(res.victory);
}

/**
 * Builds the 3-crate post-battle mystery chest pool with an exact 1/3 chance of 0 reward.
 * Callers should pass unmultiplied baseGold scaled by repeatMult * accMult to avoid double-multiplying.
 * @param {number} baseGold
 * @param {number} earnedExp
 * @param {() => number} [rng]
 */
export function buildMysteryChestPool(baseGold, earnedExp, rng = Math.random) {
  const safeGold = Math.max(0, Number(baseGold) || 0);
  const safeExp = Math.max(0, Number(earnedExp) || 0);
  const bonusGold = Math.max(10, Math.round(25 + safeGold * 0.16));
  const jackpotGold = Math.max(20, Math.round(45 + safeGold * 0.28));
  const jackpotExp = Math.max(20, Math.round(safeExp * 0.5));

  const pool = [
    {
      id: 'empty',
      isEmpty: true,
      icon: 'empty_box',
      shortTitle: '空箱',
      detailLines: ['+0'],
      label: '空的！下次好運（+0）',
      gold: 0,
      exp: 0,
    },
    {
      id: 'gold',
      isEmpty: false,
      icon: '💰',
      shortTitle: '金幣',
      detailLines: [`+${bonusGold} 金幣`],
      label: `額外金幣 +${bonusGold}`,
      gold: bonusGold,
      exp: 0,
    },
    {
      id: 'jackpot',
      isEmpty: false,
      icon: '💎',
      shortTitle: '大獎',
      detailLines: [`+${jackpotGold} 金幣`, `+${jackpotExp} 經驗`],
      label: `幸運大獎 +${jackpotGold} 金幣、+${jackpotExp} 經驗`,
      gold: jackpotGold,
      exp: jackpotExp,
    },
  ];

  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool;
}

/**
 * Records a physical or virtual keystroke into save.keyStats.
 * Only physical keyboard presses in fade/blind mode advance blindHits (towards Gold Key!).
 */
export function recordKeyStat(save, code, isHit, { isBlindMode = false, fromVirtual = false } = {}) {
  if (!save || !code || !CODE_TO_KEY[code]) return { newlyGold: false };
  if (!save.keyStats || typeof save.keyStats !== 'object') save.keyStats = {};
  if (!save.keyStats[code]) {
    save.keyStats[code] = { hits: 0, misses: 0, blindHits: 0, recent: [] };
  }
  const st = save.keyStats[code];
  if (!Array.isArray(st.recent)) st.recent = [];
  if (typeof st.blindHits !== 'number') st.blindHits = 0;

  const prevTier = getKeyMasteryTier(st);
  if (isHit) {
    st.hits = (st.hits || 0) + 1;
    if (isBlindMode && !fromVirtual) {
      st.blindHits += 1;
    }
    st.recent.push(1);
  } else {
    st.misses = (st.misses || 0) + 1;
    st.recent.push(0);
  }
  if (st.recent.length > 12) st.recent.shift();

  const nextTier = getKeyMasteryTier(st);
  return {
    prevTier,
    nextTier,
    newlyGold: prevTier !== 'gold' && prevTier !== 'diamond' && nextTier === 'gold',
    newlyDiamond: prevTier !== 'diamond' && nextTier === 'diamond',
  };
}

function pickDailyBountyStageId(save, todayStr) {
  const maxCleared = getMaxClearedNormalStage(save);
  if (maxCleared < 2) return null;
  const eligible = STAGES.filter((st) => st.id <= maxCleared).map((st) => st.id);
  if (eligible.length === 0) return null;
  const seed = `bounty:${todayStr}`;
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return eligible[(h >>> 0) % eligible.length];
}

export function isDailyBountyStage(save, stage, todayStr = getLocalDateString()) {
  if (!save || !stage || stage.isDemon || stage.isTraining || stage.isConquest) return false;
  return Boolean(
    save.daily?.date === todayStr &&
    save.daily?.bountyStageId != null &&
    save.daily.bountyStageId === stage.id
  );
}

export function isDailyBountyActive(save, stage, todayStr = getLocalDateString()) {
  return isDailyBountyStage(save, stage, todayStr) && !save?.daily?.bountyClaimed;
}

export function getDailyBountyBaseGold(save, stage) {
  const stageGold = Number(stage?.rewardGold) || 0;
  const maxCleared = getMaxClearedNormalStage(save);
  const highest = STAGES.find((s) => s.id === maxCleared);
  const refGold = Number(highest?.rewardGold) || stageGold;
  const benchmark = Math.round((refGold * 0.85) / 10) * 10;
  return Math.max(stageGold, benchmark);
}

export function claimDailyBounty(save, stageId, todayStr = getLocalDateString()) {
  if (!save?.daily) return false;
  if (save.daily.date !== todayStr) return false;
  if (save.daily.bountyStageId !== stageId) return false;
  if (save.daily.bountyClaimed) return false;
  save.daily.bountyClaimed = true;
  return true;
}

export function ensureDailyState(save, todayStr = getLocalDateString()) {
  if (!save) return null;
  if (!save.daily || typeof save.daily !== 'object') {
    save.daily = createDefaultSave().daily;
  }
  if (save.daily.date !== todayStr || !Array.isArray(save.daily.missions) || save.daily.missions.length === 0) {
    // Check streak continuity with 1-day grace shield
    if (save.daily.lastActiveDate && save.daily.lastActiveDate !== todayStr) {
      const gap = daysBetween(save.daily.lastActiveDate, todayStr);
      if (gap === 2 && save.daily.shieldAvailable) {
        save.daily.shieldAvailable = false; // Shield absorbs 1 missed day!
      } else if (gap > 2 || (gap === 2 && !save.daily.shieldAvailable)) {
        save.daily.streak = 0;
        save.daily.shieldAvailable = true;
      }
    }
    const tier = getDailyMissionTier(save);
    save.daily.date = todayStr;
    save.daily.tier = tier;
    save.daily.missions = buildDailyMissions(todayStr, tier);
    save.daily.bonusClaimed = false;
    save.daily.bountyStageId = pickDailyBountyStageId(save, todayStr);
    save.daily.bountyClaimed = false;
  } else if (save.daily.bountyStageId == null) {
    const picked = pickDailyBountyStageId(save, todayStr);
    if (picked !== null) {
      save.daily.bountyStageId = picked;
      save.daily.bountyClaimed = false;
    }
  }
  return save.daily;
}

export function recordBattleDailyProgress(save, res, todayStr = getLocalDateString()) {
  const daily = ensureDailyState(save, todayStr);
  if (!daily || !res) return;

  // Update daily active streak on first finished battle with hits >= 5
  if ((res.hits || 0) >= 5 && daily.lastActiveDate !== todayStr) {
    const gap = daysBetween(daily.lastActiveDate, todayStr);
    if (!daily.lastActiveDate || gap === 1 || (gap === 2 && !daily.shieldAvailable)) {
      daily.streak = Math.max(1, (daily.streak || 0) + 1);
    } else if (gap === 2 && daily.shieldAvailable) {
      daily.shieldAvailable = false;
      daily.streak = Math.max(1, (daily.streak || 0) + 1);
    } else {
      daily.streak = 1;
    }
    daily.lastActiveDate = todayStr;
    // Replenish grace shield every 7 consecutive days
    if (daily.streak > 0 && daily.streak % 7 === 0) {
      daily.shieldAvailable = true;
    }
  }

  const kbMode = res.kbMode || getEffectiveKbMode(save);
  const acc = res.accuracy === undefined ? 100 : res.accuracy;
  const hits = res.hits || 0;
  const zone = res.typingZone || save.settings?.typingZone || 'all';
  const tier = daily.tier || 1;

  for (const m of daily.missions) {
    if (m.id === 'daily_keys') {
      m.progress = Math.min(m.target, m.progress + hits);
    } else if (m.id === 'daily_combo') {
      if (tier < 3 || acc >= 80) {
        m.progress = Math.min(m.target, Math.max(m.progress, res.maxCombo || 0));
      }
    } else if (m.id === 'daily_blind') {
      if ((kbMode === 'fade' || kbMode === 'blind') && hits >= 10 && acc >= 75) {
        m.progress = Math.min(m.target, m.progress + 1);
      }
    } else if (m.id === 'daily_drill') {
      const qualified =
        (zone === 'weak' && hits >= 20) ||
        (res.trainingKind === 'sprint' && hits >= 70) ||
        (kbMode === 'blind' && hits >= 20);
      if (acc >= 75 && qualified) {
        m.progress = Math.min(m.target, m.progress + 1);
      }
    } else if (m.id === 'daily_blind_master') {
      const qualified =
        (kbMode === 'blind' && hits >= 25) ||
        (res.trainingKind === 'sprint' && hits >= 115);
      if (acc >= 80 && qualified) {
        m.progress = Math.min(m.target, m.progress + 1);
      }
    }
  }
}

export function getProgressRewardScale(save) {
  if (isConquestUnlocked(save)) return 2.2;
  if (isDemonModeUnlocked(save)) return 1.6;
  return 1.0;
}

export function getDailyMissionRewardGold(save, mission) {
  const base = Math.max(0, Number(mission?.rewardGold) || 0);
  return Math.round((base * getProgressRewardScale(save)) / 10) * 10;
}

export function getDailyBonusChestGold(save) {
  const streak = Math.max(1, Number(save?.daily?.streak) || 1);
  const base = 150 + Math.min(100, streak * 10);
  return Math.round((base * getProgressRewardScale(save)) / 10) * 10;
}

export function claimDailyMission(save, missionId, todayStr = getLocalDateString()) {
  const daily = ensureDailyState(save, todayStr);
  const m = daily?.missions?.find((x) => x.id === missionId);
  if (!m || m.claimed || m.progress < m.target) return false;
  m.claimed = true;
  save.gold += getDailyMissionRewardGold(save, m);
  return true;
}

export function claimDailyBonusChest(save, todayStr = getLocalDateString()) {
  const daily = ensureDailyState(save, todayStr);
  if (!daily || daily.bonusClaimed) return null;
  if (!daily.missions.every((m) => m.progress >= m.target)) return null;
  daily.bonusClaimed = true;
  const bonusGold = getDailyBonusChestGold(save);
  save.gold += bonusGold;
  return { bonusGold, streak: daily.streak };
}

export function syncStageUnlocks() {
  return { newUnits: [], newTurrets: [] };
}

export function getPurchasedMechaCount(save) {
  return getPurchasedMechaCountFor(save, MECHA_UNITS, INITIAL_UNITS);
}

export function getUnitUnlockCost(save, unitDef) {
  return getUnitUnlockCostFor(save, unitDef, MECHA_UNITS, INITIAL_UNITS);
}

export function unlockUnitWithGold(save, unitDef) {
  return unlockUnitWithGoldFor(save, unitDef, MECHA_UNITS, INITIAL_UNITS);
}

export function getTotalStatPoints(save) {
  return (save.level - 1) * 3;
}

export function getAvailableStatPoints(save) {
  const spent = Object.values(save.statPointsSpent || {}).reduce((a, b) => a + b, 0);
  return Math.max(0, getTotalStatPoints(save) - spent);
}

export function getTotalTalentPoints(save) {
  const lv = Math.max(1, Number(save?.level) || 1);
  return Math.min(TALENT_POINT_CAP, lv);
}

export function isParagonUnlocked(save) {
  return (Number(save?.level) || 1) >= PARAGON_UNLOCK_LEVEL;
}

export function getTotalParagonPoints(save) {
  const lv = Math.max(1, Number(save?.level) || 1);
  return Math.max(0, lv - (PARAGON_UNLOCK_LEVEL - 1));
}

export function getSpentParagonPoints(save) {
  if (!save?.paragonPointsSpent || typeof save.paragonPointsSpent !== 'object') return 0;
  return PARAGON_TRACKS.reduce(
    (sum, t) => sum + clampInt(save.paragonPointsSpent[t.id], 0, PARAGON_MAX_RANK, 0),
    0
  );
}

export function getAvailableParagonPoints(save) {
  return Math.max(0, getTotalParagonPoints(save) - getSpentParagonPoints(save));
}

export function allocateParagon(save, trackId, amount = 1) {
  if (!save || !PARAGON_TRACKS.some((t) => t.id === trackId)) return false;
  if (!save.paragonPointsSpent || typeof save.paragonPointsSpent !== 'object') {
    save.paragonPointsSpent = { might: 0, bastion: 0, tempo: 0, fortune: 0 };
  }
  const avail = getAvailableParagonPoints(save);
  const current = clampInt(save.paragonPointsSpent[trackId], 0, PARAGON_MAX_RANK, 0);
  const room = Math.max(0, PARAGON_MAX_RANK - current);
  const add = Math.min(avail, room, Math.max(1, Math.floor(Number(amount) || 1)));
  if (add <= 0) return false;
  save.paragonPointsSpent[trackId] = current + add;
  return true;
}

export function resetParagon(save) {
  if (!save) return;
  save.paragonPointsSpent = { might: 0, bastion: 0, tempo: 0, fortune: 0 };
}

export function getKeystoneRune(save, keystoneId) {
  const list = KEYSTONE_RUNES[keystoneId];
  if (!list || list.length === 0) return null;
  const saved = save?.keystoneRunes?.[keystoneId];
  return list.some((r) => r.id === saved) ? saved : list[0].id;
}

export function setKeystoneRune(save, keystoneId, runeId) {
  const list = KEYSTONE_RUNES[keystoneId];
  if (!save || !list || !list.some((r) => r.id === runeId)) return false;
  if (!save.keystoneRunes || typeof save.keystoneRunes !== 'object') {
    save.keystoneRunes = {
      a4: KEYSTONE_RUNES.a4[0].id,
      b4: KEYSTONE_RUNES.b4[0].id,
      c4: KEYSTONE_RUNES.c4[0].id,
    };
  }
  save.keystoneRunes[keystoneId] = runeId;
  return true;
}

export function getTalentNode(id) {
  return TALENT_MAP.get(id) || null;
}

export function getTalentRank(save, id) {
  if (!save) return 0;
  if (save.talentRanks && typeof save.talentRanks === 'object' && Object.prototype.hasOwnProperty.call(save.talentRanks, id)) {
    return clampInt(save.talentRanks[id], 0, 99, 0);
  }
  if (Array.isArray(save.talents) && save.talents.includes(id)) {
    return 1;
  }
  return 0;
}

export function getSpentTalentPoints(save) {
  if (!save) return 0;
  let total = 0;
  for (const id of TALENT_MAP.keys()) {
    total += getTalentRank(save, id);
  }
  return total;
}

export function getAvailableTalentPoints(save) {
  return Math.max(0, getTotalTalentPoints(save) - getSpentTalentPoints(save));
}

export function getBranchPoints(save, branchId) {
  const tree = TALENT_TREES.find((t) => t.branch === branchId);
  if (!tree) return 0;
  return tree.nodes.reduce((sum, node) => sum + getTalentRank(save, node.id), 0);
}

export function getSelectedKeystone(save) {
  for (const [id, node] of TALENT_MAP.entries()) {
    if (node.isKeystone && getTalentRank(save, id) > 0) return id;
  }
  return null;
}

export function getDominantTalentBranch(save, trees = TALENT_TREES) {
  return getDominantTalentBranchForTrees(save, trees);
}

export function canAllocateTalent(save, id) {
  const node = TALENT_MAP.get(id);
  if (!node) return { ok: false, reason: 'invalid' };
  const rank = getTalentRank(save, id);
  if (rank >= (node.maxRank || 1)) return { ok: false, reason: 'maxed' };
  if (getAvailableTalentPoints(save) <= 0) return { ok: false, reason: 'no_points' };

  const req = TALENT_TIER_REQ[node.tier] ?? 0;
  const branchPts = getBranchPoints(save, node.branch);
  if (branchPts < req) return { ok: false, reason: 'tier_locked', req, branchPts };

  if (node.isKeystone) {
    const activeKeystone = getSelectedKeystone(save);
    if (activeKeystone && activeKeystone !== id) {
      return { ok: false, reason: 'keystone_taken', activeKeystone };
    }
  }
  return { ok: true, reason: 'ok' };
}

export function allocateTalent(save, id) {
  const check = canAllocateTalent(save, id);
  if (!check.ok) return false;
  if (!save.talentRanks || typeof save.talentRanks !== 'object') {
    save.talentRanks = normalizeTalentRanks(null, save.talents);
  }
  save.talentRanks[id] = getTalentRank(save, id) + 1;
  save.talents = Object.keys(save.talentRanks).filter((k) => save.talentRanks[k] > 0);
  return true;
}

export function resetTalents(save) {
  save.talentRanks = {};
  save.talents = [];
}

export function applyBuildPreset(save, presetId) {
  const preset = BUILD_PRESETS.find((p) => p.id === presetId);
  if (!preset) return false;

  // Reset and redistribute all available stat points following preset weights
  save.statPointsSpent = { atk: 0, def: 0, spd: 0, eco: 0 };
  const totalStats = getTotalStatPoints(save);
  for (let i = 0; i < totalStats; i++) {
    const key = preset.statWeights[i % preset.statWeights.length];
    save.statPointsSpent[key] = (save.statPointsSpent[key] || 0) + 1;
  }

  // Reset and redistribute all available talent points following preset ladder order
  resetTalents(save);
  let remaining = getTotalTalentPoints(save);
  let safety = 0;
  for (const id of preset.talentOrder) {
    if (remaining <= 0 || safety++ > 100) break;
    if (allocateTalent(save, id)) {
      remaining -= 1;
    }
  }
  // If extra talent points remain, fill preset branch first, then secondary branches (up to cap, never double-keystone)
  if (getAvailableTalentPoints(save) > 0) {
    const orderedTrees = [
      ...TALENT_TREES.filter((t) => t.branch === preset.id),
      ...TALENT_TREES.filter((t) => t.branch !== preset.id),
    ];
    for (const tree of orderedTrees) {
      for (const node of tree.nodes) {
        while (getAvailableTalentPoints(save) > 0 && allocateTalent(save, node.id)) {
          // allocate up to maxRank while respecting tier & single-keystone rules
        }
      }
    }
  }
  return true;
}

export function getUnitUpgradeCost(currentLevel, unitDef = null) {
  return getUnitUpgradeCostFor(currentLevel, unitDef, MECHA_UNITS);
}
export function getTurretUpgradeCost(currentLevel) {
  const idx = clampInt(currentLevel, 1, TURRET_UPGRADE_COSTS.length, 1) - 1;
  return TURRET_UPGRADE_COSTS[idx] ?? (100 + (currentLevel - 1) * 90);
}

export function getTurretEvolutionStage(level) {
  const lv = Number(level) || 1;
  if (lv >= 10) return 2;
  if (lv >= 5) return 1;
  return 0;
}

export function upgradeTurretLevel(save, turretId) {
  if (!save || !isTurretUnlocked(save, turretId)) return false;
  if (!save.turretLevels || typeof save.turretLevels !== 'object') {
    save.turretLevels = { knockback: 1, freeze: 1, burn: 1, pierce: 1 };
  }
  const lv = save.turretLevels[turretId] || 1;
  if (lv >= 10) return false;
  const cost = getTurretUpgradeCost(lv);
  if (save.gold < cost) return false;
  save.gold -= cost;
  save.turretLevels[turretId] = lv + 1;
  return true;
}

export function getFortressUpgradeDef(upgradeId) {
  return FORTRESS_UPGRADES.find((f) => f.id === upgradeId) || null;
}

export function getFortressUpgradeCost(upgradeId, currentLevel = 0) {
  const def = getFortressUpgradeDef(upgradeId);
  if (!def) return 0;
  const lv = Math.max(0, Math.floor(Number(currentLevel) || 0));
  if (lv >= def.maxLevel) return 0;
  return def.getCost(lv);
}

export function upgradeFortressStat(save, upgradeId) {
  const def = getFortressUpgradeDef(upgradeId);
  if (!save || !def) return false;
  if (!save.fortressLevels || typeof save.fortressLevels !== 'object') {
    save.fortressLevels = { hp: 0, def: 0, block: 0 };
  }
  const lv = clampInt(save.fortressLevels[def.id], 0, def.maxLevel, 0);
  if (lv >= def.maxLevel) return false;
  const cost = def.getCost(lv);
  if (save.gold < cost) return false;
  save.gold -= cost;
  save.fortressLevels[def.id] = lv + 1;
  return true;
}

export function getBaseStats(saveOrLevels = null) {
  const raw = saveOrLevels?.fortressLevels && typeof saveOrLevels.fortressLevels === 'object'
    ? saveOrLevels.fortressLevels
    : (saveOrLevels && typeof saveOrLevels === 'object' ? saveOrLevels : {});
  const hpDef = getFortressUpgradeDef('hp');
  const defDef = getFortressUpgradeDef('def');
  const blkDef = getFortressUpgradeDef('block');
  const hpLv = clampInt(raw.hp, 0, hpDef?.maxLevel ?? 20, 0);
  const defLv = clampInt(raw.def, 0, defDef?.maxLevel ?? 15, 0);
  const blockLv = clampInt(raw.block, 0, blkDef?.maxLevel ?? 10, 0);
  const totalLv = hpLv + defLv + blockLv;
  const evoStage = totalLv >= 30 ? 2 : totalLv >= 15 ? 1 : 0;
  const visualTier = totalLv >= 45 ? 3 : totalLv >= 30 ? 2 : totalLv >= 15 ? 1 : 0;
  const title = BASE_FORT_DEF.evolutions?.[evoStage]?.title || BASE_FORT_DEF.name;
  const bonusHp = hpDef?.getValue ? hpDef.getValue(hpLv) : 0;
  const maxHp = BASE_FORT_DEF.baseHp + bonusHp;
  const armorPct = defDef?.getValue ? defDef.getValue(defLv) : 0;
  const blockChance = blkDef?.getValue ? blkDef.getValue(blockLv) : 0;
  const blockExtraReduce = blkDef?.blockExtraReduce ?? 0.45;
  return {
    hpLv,
    defLv,
    blockLv,
    totalLv,
    maxTotalLv: BASE_MAX_LEVEL,
    evoStage,
    visualTier,
    title,
    bonusHp,
    maxHp,
    armorPct,
    blockChance,
    blockExtraReduce,
  };
}

function resolveBaseSkillDef(skillDefOrId) {
  return typeof skillDefOrId === 'string'
    ? BASE_PASSIVE_SKILLS.find((s) => s.id === skillDefOrId) || null
    : skillDefOrId || null;
}

export function isBaseSkillUnlocked(save, skillId) {
  return Array.isArray(save?.unlockedBaseSkills) && save.unlockedBaseSkills.includes(skillId);
}

export function getBaseSkillStats(skillDefOrId, level = 1) {
  const def = resolveBaseSkillDef(skillDefOrId);
  if (!def) return null;
  const lv = clampInt(level, 1, BASE_PASSIVE_MAX_LEVEL, 1);
  const procChance = Math.min(
    0.65,
    Number((def.baseProcChance + (lv - 1) * def.procChanceStep).toFixed(4))
  );
  return {
    id: def.id,
    name: def.name,
    level: lv,
    procChance,
    cooldown: def.cooldown,
    pushPower: def.basePushPower !== undefined
      ? Number((def.basePushPower + (lv - 1) * (def.pushPowerStep || 0)).toFixed(3))
      : 0,
    rangeX: def.rangeX || 0,
    shieldRatio: def.baseShieldRatio !== undefined
      ? Number((def.baseShieldRatio + (lv - 1) * (def.shieldRatioStep || 0)).toFixed(4))
      : 0,
    maxShieldRatio: def.maxShieldRatio || 0,
    dmg: def.baseDmg !== undefined
      ? Math.round(def.baseDmg + (lv - 1) * (def.dmgStep || 0))
      : 0,
    slowSec: def.baseSlowSec !== undefined
      ? Number((def.baseSlowSec + (lv - 1) * (def.slowSecStep || 0)).toFixed(2))
      : 0,
    maxTargets: def.maxTargets || 0,
  };
}

export function getBaseSkillUpgradeCost(currentLevel) {
  const idx = clampInt(currentLevel, 1, BASE_PASSIVE_UPGRADE_COSTS.length, 1) - 1;
  return BASE_PASSIVE_UPGRADE_COSTS[idx] ?? (110 + (currentLevel - 1) * 100);
}

export function unlockBaseSkillWithGold(save, skillId) {
  const def = resolveBaseSkillDef(skillId);
  if (!save || !def || isBaseSkillUnlocked(save, def.id)) return false;
  if (save.gold < def.unlockGold) return false;
  save.gold -= def.unlockGold;
  if (!Array.isArray(save.unlockedBaseSkills)) save.unlockedBaseSkills = [];
  save.unlockedBaseSkills.push(def.id);
  if (!save.baseSkillLevels || typeof save.baseSkillLevels !== 'object') {
    save.baseSkillLevels = { pulse: 1, barrier: 1, thunder: 1 };
  }
  save.baseSkillLevels[def.id] = clampInt(save.baseSkillLevels[def.id], 1, BASE_PASSIVE_MAX_LEVEL, 1);
  return true;
}

export function upgradeBaseSkillLevel(save, skillId) {
  const def = resolveBaseSkillDef(skillId);
  if (!save || !def || !isBaseSkillUnlocked(save, def.id)) return false;
  if (!save.baseSkillLevels || typeof save.baseSkillLevels !== 'object') {
    save.baseSkillLevels = { pulse: 1, barrier: 1, thunder: 1 };
  }
  const lv = clampInt(save.baseSkillLevels[def.id], 1, BASE_PASSIVE_MAX_LEVEL, 1);
  if (lv >= BASE_PASSIVE_MAX_LEVEL) return false;
  const cost = getBaseSkillUpgradeCost(lv);
  if (save.gold < cost) return false;
  save.gold -= cost;
  save.baseSkillLevels[def.id] = lv + 1;
  return true;
}

export function getMaxClearedNormalStage(save) {
  if (Object.values(save?.demonStageStars || {}).some((v) => v > 0)) {
    return STAGES.length;
  }
  let max = 0;
  for (const st of STAGES) {
    if ((save?.stageStars?.[st.id] || 0) > 0 && st.id > max) {
      max = st.id;
    }
  }
  return max;
}

export function isNormalStageUnlocked(save, stageId) {
  if (isDevModeActive()) return true;
  const id = Number(stageId) || 1;
  if (id <= 1) return true;
  return id <= getMaxClearedNormalStage(save) + 1;
}

export function getMaxClearedDemonStage(save) {
  let max = 0;
  for (const [k, v] of Object.entries(save?.demonStageStars || {})) {
    const num = Number(k);
    if (Number.isFinite(num) && (Number(v) || 0) > 0 && num > max) {
      max = num;
    }
  }
  return max;
}

export function isDemonModeUnlocked(save) {
  if (isDevModeActive()) return true;
  return Boolean(
    (save?.stageStars?.[9] || 0) > 0 ||
    Object.values(save?.demonStageStars || {}).some((v) => v > 0)
  );
}

export function isDemonStageUnlocked(save, demonStageNum) {
  if (isDevModeActive()) return true;
  if (!isDemonModeUnlocked(save)) return false;
  const num = Number(demonStageNum) || 1;
  if (num <= 1) return true;
  return num <= getMaxClearedDemonStage(save) + 1;
}

export function isStageUnlocked(save, stage) {
  if (!stage) return false;
  if (stage.isTraining || stage.isConquest) return true;
  if (stage.isDemon) return isDemonStageUnlocked(save, stage.demonStageNum || 1);
  return isNormalStageUnlocked(save, stage.id);
}

export function getTotalDemonStars(save) {
  return Object.values(save?.demonStageStars || {}).reduce((a, b) => a + b, 0);
}

export function getTotalKeyHits(keyStats) {
  if (!keyStats || typeof keyStats !== 'object') return 0;
  let sum = 0;
  for (const st of Object.values(keyStats)) {
    const h = Number(st?.hits);
    if (Number.isFinite(h) && h > 0) sum += Math.floor(h);
  }
  return sum;
}

function normalizeCombinerMember(entry) {
  if (entry && typeof entry === 'object') {
    return { id: entry.id, form: entry.form || null };
  }
  return { id: String(entry || ''), form: null };
}

function resolveCombinerDef(combinerOrId) {
  return typeof combinerOrId === 'string'
    ? MECHA_COMBINERS.find((c) => c.id === combinerOrId) || null
    : combinerOrId || null;
}

export function getCombinerUnlockCost(combinerOrId) {
  const def = resolveCombinerDef(combinerOrId);
  return Math.max(0, Number(def?.unlockGold) || 0);
}

export function isCombinerPurchased(save, combinerOrId) {
  const def = resolveCombinerDef(combinerOrId);
  if (!def || !save) return false;
  return Array.isArray(save.unlockedCombiners) && save.unlockedCombiners.includes(def.id);
}

export function unlockCombinerWithGold(save, combinerOrId) {
  const def = resolveCombinerDef(combinerOrId);
  if (!def || !save) return false;
  if (isCombinerPurchased(save, def)) return false;
  const info = getCombinerReadiness(save, def);
  if (!info.membersMetLevel) return false;
  const cost = getCombinerUnlockCost(def);
  if ((save.gold || 0) < cost) return false;
  save.gold -= cost;
  if (!Array.isArray(save.unlockedCombiners)) {
    save.unlockedCombiners = [];
  }
  save.unlockedCombiners.push(def.id);
  return true;
}

export function getCombinerReadiness(save, combinerOrId) {
  const def = resolveCombinerDef(combinerOrId);
  if (!def || !save) {
    return {
      membersMetLevel: false,
      purchased: false,
      canPurchase: false,
      unlockCost: getCombinerUnlockCost(def),
      unlocked: false,
      allInDeck: false,
      formMatched: false,
      needsFormSwitch: false,
      ready: false,
      level: 1,
      reqLevel: COMBINE_UNLOCK_LEVEL,
      fusionClass: def?.fusionClass || 'human_human',
      resultForm: def?.resultForm || 'humanoid',
      members: [],
      memberDetails: [],
    };
  }
  const reqLevel = def.unlockLevel || COMBINE_UNLOCK_LEVEL;
  const unlockedSet = new Set(save.unlockedUnits || []);
  const deckSet = new Set(save.deck || []);
  const members = (def.members || []).map((entry) => {
    const { id: unitId, form: requiredForm } = normalizeCombinerMember(entry);
    const unitDef = MECHA_UNITS.find((u) => u.id === unitId);
    const spec = getMechaFormSpec(unitId);
    const owned = unlockedSet.has(unitId);
    const lv = owned ? (save.unitLevels?.[unitId] || 1) : 0;
    const inDeck = owned && deckSet.has(unitId);
    const currentForm = owned
      ? getActiveMechaForm(unitId, save.unitForms, lv)
      : (spec?.defaultForm || 'humanoid');
    const formMatched = !requiredForm || currentForm === requiredForm;
    return {
      id: unitId,
      name: unitDef?.name || unitId,
      owned,
      lv,
      inDeck,
      metLevel: owned && lv >= reqLevel,
      requiredForm: requiredForm || spec?.defaultForm || 'humanoid',
      currentForm,
      formMatched,
      canSwitchForm: owned && canSwitchMechaForm(unitId, lv),
    };
  });
  const membersMetLevel = members.length > 0 && members.every((m) => m.metLevel);
  const purchased = isCombinerPurchased(save, def);
  const unlockCost = getCombinerUnlockCost(def);
  const canPurchase = membersMetLevel && !purchased;
  const unlocked = membersMetLevel && purchased;
  const allInDeck = unlocked && members.every((m) => m.inDeck);
  const formMatched = members.length > 0 && members.every((m) => m.formMatched);
  const needsFormSwitch = allInDeck && !formMatched;
  const avgLevel = members.length > 0
    ? Math.max(1, Math.ceil(members.reduce((sum, m) => sum + Math.max(1, m.lv), 0) / members.length))
    : 1;
  return {
    membersMetLevel,
    purchased,
    canPurchase,
    unlockCost,
    unlocked,
    allInDeck,
    formMatched,
    needsFormSwitch,
    ready: allInDeck && formMatched,
    level: avgLevel,
    reqLevel,
    fusionClass: def.fusionClass || 'human_human',
    resultForm: def.resultForm || 'humanoid',
    members,
    memberDetails: members,
  };
}

export function isCombinerUnlocked(save, combinerOrId) {
  return getCombinerReadiness(save, combinerOrId).unlocked;
}

export function applyCombinerForms(save, combinerOrId) {
  const def = typeof combinerOrId === 'string'
    ? MECHA_COMBINERS.find((c) => c.id === combinerOrId)
    : combinerOrId;
  if (!def || !save) return false;
  if (!save.unitForms || typeof save.unitForms !== 'object') {
    save.unitForms = {};
  }
  const unlockedSet = new Set(save.unlockedUnits || []);
  let changed = false;
  for (const entry of def.members || []) {
    const { id: unitId, form: requiredForm } = normalizeCombinerMember(entry);
    if (!requiredForm || !unlockedSet.has(unitId) || !isSwitchableMecha(unitId)) continue;
    const lv = save.unitLevels?.[unitId] || 1;
    if (!canSwitchMechaForm(unitId, lv)) continue;
    const currentForm = getActiveMechaForm(unitId, save.unitForms, lv);
    if (currentForm !== requiredForm) {
      save.unitForms[unitId] = requiredForm;
      changed = true;
    }
  }
  if (changed) persistSave(save);
  return changed;
}

export function getUnitCombiners(unitId, activeForm = null) {
  if (!unitId) return [];
  return MECHA_COMBINERS.filter((c) =>
    (c.members || []).some((entry) => {
      const m = normalizeCombinerMember(entry);
      if (m.id !== unitId) return false;
      if (activeForm && m.form && m.form !== activeForm) return false;
      return true;
    })
  );
}

export function getUnitCombiner(unitId, activeForm = null) {
  return getUnitCombiners(unitId, activeForm)[0] || null;
}

export const COMBINER_CLASS_PASSIVES = {
  human_human: {
    name: '戰術光盾',
    desc: '格擋成功自動補充護盾，並享銀河戰皇格擋加成',
  },
  beast_beast: {
    name: '巨獸獸魂',
    desc: '激戰與擊倒敵人集滿獸魂，爆發狂化並回血',
  },
  beast_human: {
    name: '連攜共振',
    desc: '發動合體特技後加速衝鋒與連擊，同享雙重戰皇光環',
  },
};

const COMBINER_STARS = {
  combine_aegisblade: { atk: 4, hp: 5, def: 5, block: 5, mobility: 3 },
  combine_railcannon: { atk: 5, hp: 4, def: 4, block: 4, mobility: 2 },
  combine_skywing: { atk: 4, hp: 4, def: 3, block: 4, mobility: 4 },
  combine_magmasaur: { atk: 5, hp: 5, def: 3, block: 1, mobility: 2 },
  combine_skyphoenix: { atk: 5, hp: 4, def: 2, block: 1, mobility: 5 },
  combine_jadewyvern: { atk: 5, hp: 4, def: 2, block: 1, mobility: 5 },
  combine_dragoon: { atk: 5, hp: 5, def: 4, block: 4, mobility: 5 },
  combine_rexarmor: { atk: 5, hp: 4, def: 3, block: 3, mobility: 3 },
  combine_hawkpaladin: { atk: 4, hp: 5, def: 4, block: 4, mobility: 5 },
};

function renderCombinerStars(value) {
  const v = Math.max(1, Math.min(5, Math.round(Number(value) || 1)));
  return '★'.repeat(v) + '☆'.repeat(5 - v);
}

export function getCombinerStarRows(combinerOrId) {
  const def = typeof combinerOrId === 'string'
    ? MECHA_COMBINERS.find((c) => c.id === combinerOrId)
    : combinerOrId;
  if (!def) return [];
  const stars = COMBINER_STARS[def.id] || { atk: 4, hp: 4, def: 3, block: 3, mobility: 3 };
  return STAR_KEYS.map((key) => {
    const value = stars[key] ?? 3;
    return {
      key,
      label: STAR_LABELS[key],
      value,
      starsText: renderCombinerStars(value),
      delta: 0,
      trend: 'same',
      arrows: '',
    };
  });
}

export function getCombinerPreviewStats(save, combinerOrId) {
  const def = typeof combinerOrId === 'string'
    ? MECHA_COMBINERS.find((c) => c.id === combinerOrId)
    : combinerOrId;
  if (!def) return null;

  const fusionClass = def.fusionClass || 'human_human';
  const classMod = COMBINER_CLASS_MODS[fusionClass] || COMBINER_CLASS_MODS.human_human;
  const reqLevel = def.unlockLevel || COMBINE_UNLOCK_LEVEL;
  const unlockedSet = new Set(save?.unlockedUnits || []);
  const members = (def.members || []).map((entry) => {
    const { id: unitId } = normalizeCombinerMember(entry);
    const owned = unlockedSet.has(unitId);
    const rawLv = owned ? (save?.unitLevels?.[unitId] || 1) : 0;
    const effectiveLv = Math.max(reqLevel, rawLv);
    return {
      id: unitId,
      unitDef: MECHA_UNITS.find((u) => u.id === unitId),
      metLevel: owned && rawLv >= reqLevel,
      effectiveLv,
    };
  });

  const isBaselinePreview = members.length === 0 || !members.every((m) => m.metLevel);
  const avgLv = members.length > 0
    ? Math.max(reqLevel, Math.ceil(members.reduce((sum, m) => sum + m.effectiveLv, 0) / members.length))
    : reqLevel;

  let baseHpSum = 0;
  let normAtkSum = 0;
  for (const m of members) {
    const lvMult = 1 + (Math.max(1, m.effectiveLv) - 1) * 0.14;
    if (m.unitDef) {
      baseHpSum += (m.unitDef.baseHp || 100) * lvMult;
      const unitInterval = m.unitDef.attackInterval || COMBINE_STD_INTERVAL;
      normAtkSum += (m.unitDef.baseAtk || 20) * Math.sqrt(COMBINE_STD_INTERVAL / unitInterval) * lvMult;
    }
  }

  const maxHp = Math.max(
    1,
    Math.round(baseHpSum * (classMod.hpMult ?? 1.42) * (def.unitHpFactor ?? 1.0))
  );
  const combinerInterval = def.attackInterval || COMBINE_STD_INTERVAL;
  const atk = Math.max(
    1,
    Math.round(
      normAtkSum *
        Math.sqrt(combinerInterval / COMBINE_STD_INTERVAL) *
        (classMod.atkMult ?? 1.38) *
        (def.unitAtkFactor ?? 1.0)
    )
  );
  const defVal = Math.max(
    0,
    Math.round((def.baseDef ?? 8) + (avgLv - 1) * (classMod.defLvStep ?? 0.8))
  );
  const shieldRatio = def.shieldRatio ?? 0;
  const shieldHp = shieldRatio > 0 ? Math.round(maxHp * shieldRatio) : 0;
  const guardChance = def.guardChance ?? 0.5;
  const guardPct = Math.round(guardChance * 100);
  const classPassive = COMBINER_CLASS_PASSIVES[fusionClass] || COMBINER_CLASS_PASSIVES.human_human;

  return {
    avgLv,
    isBaselinePreview,
    maxHp,
    shieldHp,
    atk,
    def: defVal,
    guardChance,
    guardPct,
    speed: def.speed || 60,
    range: def.range || 80,
    flying: !!def.flying,
    antiAir: !!def.antiAir,
    classPassive,
  };
}

export function getUnclaimedAchievementCount(save) {
  if (!save) return 0;
  const unlocked = Array.isArray(save.achievements) ? save.achievements : [];
  const claimed = new Set(Array.isArray(save.claimedAchievements) ? save.claimedAchievements : []);
  return unlocked.filter((id) => !claimed.has(id)).length;
}

export function getUnclaimedAchievementGold(save) {
  if (!save) return 0;
  const unlocked = Array.isArray(save.achievements) ? save.achievements : [];
  const claimed = new Set(Array.isArray(save.claimedAchievements) ? save.claimedAchievements : []);
  let total = 0;
  for (const id of unlocked) {
    if (!claimed.has(id)) {
      total += ACHIEVEMENT_MAP.get(id)?.rewardGold || 0;
    }
  }
  return total;
}

export function evaluateAchievements(save, ctx = null) {
  if (!save) return [];
  if (!Array.isArray(save.achievements)) save.achievements = [];
  if (!Array.isArray(save.claimedAchievements)) save.claimedAchievements = [];
  if (!Array.isArray(save.clearedKeystones)) save.clearedKeystones = [];
  if (!Array.isArray(save.clearedLangs)) save.clearedLangs = [];

  // Record keystone, word-mode & language clears on victory
  if (ctx?.victory) {
    const ks = ctx.keystone || getSelectedKeystone(save);
    if (ks && VALID_KEYSTONES.has(ks) && !save.clearedKeystones.includes(ks)) {
      save.clearedKeystones.push(ks);
    }
    if (!ctx.isTraining) {
      const diff = ctx.difficulty || save.settings?.difficulty;
      if (diff === 'word') {
        save.wordCleared = true;
      }
      const lang = ctx.lang || save.settings?.lang;
      if ((lang === 'zh' || lang === 'en') && !save.clearedLangs.includes(lang)) {
        save.clearedLangs.push(lang);
      }
    }
  }

  const unlockedSet = new Set(save.achievements);
  const newlyUnlocked = [];

  const grant = (id) => {
    if (!unlockedSet.has(id) && ACHIEVEMENT_MAP.has(id)) {
      unlockedSet.add(id);
      save.achievements.push(id);
      newlyUnlocked.push(ACHIEVEMENT_MAP.get(id));
    }
  };

  // Growth achievements
  if ((save.stageStars?.[1] || 0) > 0) grant('first_win');
  if (STAGES.every((st) => (save.stageStars?.[st.id] || 0) >= 3)) grant('normal_all_stars');
  if (Object.values(save.unitLevels || {}).some((lv) => lv >= 10)) grant('unit_max_evo');
  if ((save.totalCombines || 0) >= 1 || (ctx?.combinesTriggered || 0) >= 1) grant('combine_first');
  if (MECHA_UNITS.every((u) => (save.unlockedUnits || []).includes(u.id))) grant('all_units_unlocked');
  if (BASE_TURRETS.every((t) => (save.unlockedTurrets || []).includes(t.id))) grant('all_turrets_unlocked');
  if (Object.values(save.turretLevels || {}).some((lv) => lv >= 10)) grant('turret_max_lv');
  if ((save.level || 1) >= 10) grant('pilot_lv10');
  const totalHits = getTotalKeyHits(save.keyStats);
  if (totalHits >= 1000) grant('total_hits_1000');
  if (totalHits >= 5000) grant('total_hits_5000');

  // Training achievements
  const bestSprint = Math.max(
    save.bestSprintHits?.zh || 0,
    save.bestSprintHits?.en || 0,
    ctx?.trainingKind === 'sprint' ? (ctx?.hits || 0) : 0
  );
  if (bestSprint >= 115) grant('sprint_gold');
  if (bestSprint >= 165) grant('sprint_diamond');
  const bestWave = Math.max(
    save.bestEndlessWave || 0,
    ctx?.trainingKind === 'endless' ? (ctx?.endlessWave || 0) : 0
  );
  if (bestWave >= 5) grant('endless_wave_5');
  if (bestWave >= 10) grant('endless_wave_10');

  // Typing skill achievements (can trigger live mid-battle or at battle end!)
  if ((ctx?.maxCombo || 0) >= 30) grant('combo_30');
  if ((ctx?.maxCombo || 0) >= 60) grant('combo_60');
  if (ctx?.victory && (ctx?.accuracy || 0) >= 95) grant('sharpshooter');
  if (ctx?.victory && (ctx?.accuracy || 0) >= 100 && (ctx?.hits || 0) >= 20) grant('perfect_clear');
  if (save.wordCleared) grant('word_mode_clear');
  if (save.clearedLangs.includes('zh') && save.clearedLangs.includes('en')) grant('bilingual_ace');
  if ((save.totalBossBreaks || 0) >= 6 || (ctx?.bossBreaks || 0) >= 3) grant('shield_breaker');
  if ((save.totalAirdrops || 0) >= 10) grant('airdrop_hunter');
  if ((save.totalCannonsFired || 0) >= 15) grant('cannon_striker');

  // Touch-typing mastery achievements
  const kbMode = ctx?.kbMode || getEffectiveKbMode(save);
  const hasBlindClear = Object.keys(save.blindClearedStages || {}).length > 0;
  if (hasBlindClear || (ctx?.victory && (kbMode === 'fade' || kbMode === 'blind'))) {
    grant('blind_first');
  }
  if (STAGES.every((st) => Boolean(save.blindClearedStages?.[st.id]))) {
    grant('blind_all_normal');
  }
  const zhMastery = getKeyboardMasterySummary(save.keyStats, 'zh');
  const enMastery = getKeyboardMasterySummary(save.keyStats, 'en');
  if (zhMastery.homeAllGold || enMastery.homeAllGold) grant('home_row_gold');
  if (Math.max(zhMastery.gold, enMastery.gold) >= 15) grant('gold_keys_15');
  if (zhMastery.allGold || enMastery.allGold) grant('blind_master');
  if (Math.max(zhMastery.diamond, enMastery.diamond) >= 10) grant('diamond_keys_10');

  // Diablo build achievements
  if (getSelectedKeystone(save)) grant('keystone_awake');
  if (save.clearedKeystones.length >= 3) grant('keystone_master');

  // Daily habit achievements
  const streak = save.daily?.streak || 0;
  if (streak >= 3) grant('streak_3');
  if (streak >= 7) grant('streak_7');
  if (streak >= 30) grant('streak_30');

  // Demon-King endgame achievements
  if ((save.demonStageStars?.[1] || 0) > 0 || (ctx?.victory && ctx?.isDemon && ctx?.demonStageNum === 1)) {
    grant('demon_first');
  }
  if ((save.totalGattaiKills || 0) >= 1 || (ctx?.gattaiKills || 0) >= 1) {
    grant('yokai_gattai_slayer');
  }
  if ((save.totalCombineTitanKills || 0) >= 1 || (ctx?.combineTitanKills || 0) >= 1) {
    grant('combine_clash');
  }
  if ((save.demonStageStars?.[5] || 0) > 0 || (ctx?.victory && ctx?.isDemon && ctx?.demonStageNum === 5)) {
    grant('demon_dragon');
  }
  if (ctx?.victory && ctx?.isDemon && ctx?.fullBaseHp) {
    grant('demon_flawless');
  }
  if (DEMON_STAGES.every((st) => (save.demonStageStars?.[st.demonStageNum] || 0) >= 3)) {
    grant('demon_all_stars');
  }

  // Mecha Continent Conquest achievements
  const capturedCount = getCapturedCount(save);
  const totalChests = Math.max(
    save.conquest?.openedCaches?.length || 0,
    save.conquest?.totalChestsOpened || 0
  );
  if (capturedCount >= 1) grant('conquest_first');
  if (getClearedRegions(save).length >= 1) grant('conquest_region');
  if (totalChests >= 3) grant('conquest_treasure_3');
  if ((save.conquest?.totalDefenses || 0) >= 5) grant('conquest_defense_5');
  if (capturedCount >= CONQUEST_STRONGHOLDS.length) grant('conquest_all');
  if ((save.conquest?.openedCaches?.length || 0) >= CONQUEST_CACHES.length) {
    grant('conquest_all_caches');
  }
  if ((save.conquest?.totalWeeklyClearClaims || 0) >= 3) {
    grant('conquest_weekly_clear_3');
  }
  if (CONQUEST_STRONGHOLDS.every((n) => (save.conquest?.captured?.[n.id]?.stars || 0) >= 3)) {
    grant('conquest_all_stars');
  }

  return newlyUnlocked;
}

export function claimAchievementReward(save, id) {
  const ach = ACHIEVEMENT_MAP.get(id);
  if (!ach || !save) return false;
  if (!Array.isArray(save.achievements) || !save.achievements.includes(id)) return false;
  if (!Array.isArray(save.claimedAchievements)) save.claimedAchievements = [];
  if (save.claimedAchievements.includes(id)) return false;

  save.claimedAchievements.push(id);
  save.gold += ach.rewardGold;
  if (ach.titleBadge && !save.equippedBadge) {
    save.equippedBadge = ach.titleBadge;
  }
  return true;
}

export function claimAllAchievementRewards(save) {
  if (!save || !Array.isArray(save.achievements)) {
    return { claimedCount: 0, totalGold: 0 };
  }
  const claimedSet = new Set(Array.isArray(save.claimedAchievements) ? save.claimedAchievements : []);
  let claimedCount = 0;
  let totalGold = 0;
  for (const id of save.achievements) {
    if (claimedSet.has(id)) continue;
    const ach = ACHIEVEMENT_MAP.get(id);
    if (!ach) continue;
    if (claimAchievementReward(save, id)) {
      claimedSet.add(id);
      claimedCount += 1;
      totalGold += ach.rewardGold;
    }
  }
  return { claimedCount, totalGold };
}

export function equipTitleBadge(save, badge) {
  if (!save) return false;
  if (!badge) {
    save.equippedBadge = '';
    return true;
  }
  const unlockedBadges = new Set(
    (save.achievements || []).map((id) => ACHIEVEMENT_MAP.get(id)?.titleBadge).filter(Boolean)
  );
  if (!unlockedBadges.has(badge)) return false;
  save.equippedBadge = badge;
  return true;
}
