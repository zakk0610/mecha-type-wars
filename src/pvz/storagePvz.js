// LocalStorage Persistence + Save Transfer Code + Pilot RPG & Progressive Unlock Helpers (PvZ Mode)

import { MECHA_UNITS, BASE_TURRETS, TALENT_TREES, STAGES } from './gameDataPvz.js';
import { DIFFICULTY_REWARD_MULT } from '../data/gameData.js';
import {
  isSwitchableMecha,
  canSwitchMechaForm,
  getMechaFormSpec,
} from '../engine/mechaForms.js';
import {
  MECHA_PRICE_STEP_RATE,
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
} from '../engine/saveCodec.js';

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

const STORAGE_KEY = 'mecha_type_wars_pvz_v1';

const INITIAL_UNITS = ['shield', 'beam'];
const INITIAL_TURRETS = [];
const VALID_TALENT_IDS = new Set(TALENT_TREES.flatMap((t) => t.nodes.map((n) => n.id)));

export const MAX_UNIT_LEVEL = 20;

export function createDefaultSave() {
  return {
    pilotName: '小王牌',
    level: 1,
    exp: 0,
    gold: 120,
    statPointsSpent: { atk: 0, def: 0, spd: 0, eco: 0 },
    talents: [],
    unitLevels: {
      shield: 1,
      beam: 1,
      missile: 1,
      saber: 1,
      funnel: 1,
      ace: 1,
    },
    unitForms: {
      shield: 'humanoid',
      beam: 'humanoid',
      missile: 'beast',
      funnel: 'humanoid',
    },
    turretLevels: {
      knockback: 1,
      freeze: 1,
      burn: 1,
      pierce: 1,
    },
    unlockedUnits: [...INITIAL_UNITS],
    unlockedTurrets: [...INITIAL_TURRETS],
    deck: [...INITIAL_UNITS], // 2..5 active battle slots
    selectedTurret: null,
    stageStars: {}, // { 1: 3, 2: 2 }
    settings: {
      lang: 'zh', // 'zh' | 'en'
      difficulty: 'starter', // 'starter' | 'combo' | 'word'
      muted: false,
      bgm: true,
      tts: true,
      kbCollapsed: true,
      blindMode: false,
      skipPrep: false,
      cannonCutin: true,
    },
    keyStats: {},
  };
}

function normalizeSave(parsed) {
  const def = createDefaultSave();
  const safeParsed = parsed && typeof parsed === 'object' ? parsed : {};

  const stageStars = {};
  if (safeParsed.stageStars && typeof safeParsed.stageStars === 'object') {
    for (const [k, v] of Object.entries(safeParsed.stageStars)) {
      const id = clampInt(k, 1, 99, 0);
      if (id > 0) stageStars[id] = clampInt(v, 0, 3, 0);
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

  // Filter deck to unlocked units (1..5 unique)
  const rawDeck = Array.isArray(safeParsed.deck) ? safeParsed.deck : [];
  let deck = [...new Set(rawDeck)].filter((id) => unlockedUnitsSet.has(id)).slice(0, 5);
  if (deck.length === 0) {
    deck = unlockedUnits.slice(0, Math.min(5, unlockedUnits.length));
  }

  const selectedTurret = unlockedTurretsSet.has(safeParsed.selectedTurret)
    ? safeParsed.selectedTurret
    : (unlockedTurrets[0] || null);

  const rawTurretLvs = safeParsed.turretLevels && typeof safeParsed.turretLevels === 'object' ? safeParsed.turretLevels : {};
  const turretLevels = {};
  BASE_TURRETS.forEach((t) => {
    turretLevels[t.id] = clampInt(rawTurretLvs[t.id], 1, 10, 1);
  });

  const rawStats = safeParsed.statPointsSpent && typeof safeParsed.statPointsSpent === 'object' ? safeParsed.statPointsSpent : {};
  const statPointsSpent = {
    atk: clampInt(rawStats.atk, 0, 999, 0),
    def: clampInt(rawStats.def, 0, 999, 0),
    spd: clampInt(rawStats.spd, 0, 999, 0),
    eco: clampInt(rawStats.eco, 0, 999, 0),
  };

  const rawUnitLvs = safeParsed.unitLevels && typeof safeParsed.unitLevels === 'object' ? safeParsed.unitLevels : {};
  const unitLevels = {};
  MECHA_UNITS.forEach((u) => {
    unitLevels[u.id] = clampInt(rawUnitLvs[u.id], 1, MAX_UNIT_LEVEL, 1);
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

  const rawSettings = safeParsed.settings && typeof safeParsed.settings === 'object' ? safeParsed.settings : {};
  const blindMode = Boolean(rawSettings.blindMode);
  const settings = {
    lang: rawSettings.lang === 'en' ? 'en' : 'zh',
    difficulty: ['starter', 'combo', 'word'].includes(rawSettings.difficulty) ? rawSettings.difficulty : 'starter',
    muted: Boolean(rawSettings.muted),
    bgm: rawSettings.bgm === undefined ? true : Boolean(rawSettings.bgm),
    tts: rawSettings.tts === undefined ? true : Boolean(rawSettings.tts),
    kbCollapsed: blindMode ? true : (rawSettings.kbCollapsed === undefined ? true : Boolean(rawSettings.kbCollapsed)),
    blindMode,
    skipPrep: Boolean(rawSettings.skipPrep),
    cannonCutin: rawSettings.cannonCutin === undefined ? true : Boolean(rawSettings.cannonCutin),
  };

  const talents = Array.isArray(safeParsed.talents)
    ? [...new Set(safeParsed.talents)].filter((id) => VALID_TALENT_IDS.has(id))
    : [];

  return {
    pilotName: typeof safeParsed.pilotName === 'string' && safeParsed.pilotName.trim()
      ? safeParsed.pilotName.trim().slice(0, 16)
      : def.pilotName,
    level: clampInt(safeParsed.level, 1, 999, 1),
    exp: clampInt(safeParsed.exp, 0, 999999, 0),
    gold: clampInt(safeParsed.gold, 0, 9999999, def.gold),
    statPointsSpent,
    unitLevels,
    unitForms,
    turretLevels,
    settings,
    stageStars,
    keyStats: normalizeKeyStats(safeParsed.keyStats),
    unlockedUnits,
    unlockedTurrets,
    deck,
    selectedTurret,
    talents,
  };
}

export function loadSave() {
  return loadSaveFromStorage(STORAGE_KEY, createDefaultSave, normalizeSave);
}

export function persistSave(save) {
  persistSaveToStorage(STORAGE_KEY, save);
}

export function resetSave() {
  return resetSaveInStorage(STORAGE_KEY, createDefaultSave);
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

export function getTurretUpgradeCost(currentLevel) {
  return 100 + (currentLevel - 1) * 90;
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

export function getTotalStatPoints(save) {
  return (save.level - 1) * 2;
}

export function getAvailableStatPoints(save) {
  const spent = Object.values(save.statPointsSpent || {}).reduce((a, b) => a + b, 0);
  return Math.max(0, getTotalStatPoints(save) - spent);
}

export function getTotalTalentPoints(save) {
  return 1 + Math.floor((save.level - 1) / 2) + Math.floor(getTotalStars(save) / 3);
}

export function getAvailableTalentPoints(save) {
  return Math.max(0, getTotalTalentPoints(save) - save.talents.length);
}

export function getUnitUpgradeCost(currentLevel, unitDef = null) {
  return getUnitUpgradeCostFor(currentLevel, unitDef, MECHA_UNITS);
}

export const REPEAT_CLEAR_REWARD_MULT = 0.55;

export function getPvzRewardMultiplier(save) {
  const diff = save?.settings?.difficulty || 'starter';
  const diffMult = DIFFICULTY_REWARD_MULT[diff] || 1.0;
  const diffBonus = Number((diffMult - 1).toFixed(2));
  const kbBonus = save?.settings?.blindMode ? 0.25 : 0;
  const totalMult = Number((1 + diffBonus + kbBonus).toFixed(2));
  return { diffMult, diffBonus, kbBonus, totalMult };
}

export function getMaxClearedPvzStage(save) {
  let max = 0;
  for (const st of STAGES) {
    if ((save?.stageStars?.[st.id] || 0) > 0 && st.id > max) {
      max = st.id;
    }
  }
  return max;
}

export function isPvzStageUnlocked(save, stageId) {
  const id = Number(stageId) || 1;
  if (id <= 1) return true;
  return id <= getMaxClearedPvzStage(save) + 1;
}

export function getPvzStagePreviewGold(save, stage) {
  if (!stage) return 0;
  const prevStars = save?.stageStars?.[stage.id] || 0;
  const repeatMult = prevStars > 0 ? REPEAT_CLEAR_REWARD_MULT : 1.0;
  return Math.round((Number(stage.rewardGold) || 0) * repeatMult * getPvzRewardMultiplier(save).totalMult);
}

export function preparePvzBattleSettings(save) {
  if (save?.settings?.blindMode) {
    save.settings.kbCollapsed = true;
    return true;
  }
  return save?.settings?.kbCollapsed !== false;
}

export function getDominantTalentBranch(save) {
  return getDominantTalentBranchForTrees(save, TALENT_TREES);
}
