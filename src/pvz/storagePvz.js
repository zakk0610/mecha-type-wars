// LocalStorage Persistence + Save Transfer Code + Pilot RPG & Progressive Unlock Helpers

import { MECHA_UNITS, BASE_TURRETS, TALENT_TREES } from './gameDataPvz.js';
import {
  isSwitchableMecha,
  canSwitchMechaForm,
  getMechaFormSpec,
  getActiveMechaForm,
} from '../engine/mechaForms.js';

const STORAGE_KEY = 'mecha_type_wars_pvz_v1';

const INITIAL_UNITS = ['shield', 'beam'];
const INITIAL_TURRETS = [];
const VALID_TALENT_IDS = new Set(TALENT_TREES.flatMap((t) => t.nodes.map((n) => n.id)));

function clampInt(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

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
  const settings = {
    lang: rawSettings.lang === 'en' ? 'en' : 'zh',
    difficulty: ['starter', 'combo', 'word'].includes(rawSettings.difficulty) ? rawSettings.difficulty : 'starter',
    muted: Boolean(rawSettings.muted),
    bgm: rawSettings.bgm === undefined ? true : Boolean(rawSettings.bgm),
    tts: rawSettings.tts === undefined ? true : Boolean(rawSettings.tts),
    kbCollapsed: rawSettings.kbCollapsed === undefined ? true : Boolean(rawSettings.kbCollapsed),
    blindMode: Boolean(rawSettings.blindMode),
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
    keyStats: safeParsed.keyStats && typeof safeParsed.keyStats === 'object' ? { ...safeParsed.keyStats } : {},
    unlockedUnits,
    unlockedTurrets,
    deck,
    selectedTurret,
    talents,
  };
}

export function loadSave() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultSave();
    return normalizeSave(JSON.parse(raw));
  } catch {
    return createDefaultSave();
  }
}

export function persistSave(save) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // Ignore quota/sandbox errors
  }
}

export function resetSave() {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Ignore storage/sandbox errors
  }
  return createDefaultSave();
}

export function exportSaveCode(save) {
  const json = JSON.stringify(save);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return 'MTW1-' + btoa(bin);
}

export function importSaveCode(code) {
  const trimmed = (code || '').trim();
  if (!trimmed.startsWith('MTW1-')) throw new Error('存檔代碼格式不正確');
  let parsed;
  try {
    const bin = atob(trimmed.slice(5));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const json = new TextDecoder().decode(bytes);
    parsed = JSON.parse(json);
  } catch {
    throw new Error('存檔代碼無效，請確認是否複製完整');
  }
  if (!parsed || typeof parsed.level !== 'number') throw new Error('存檔資料損毀');
  const merged = normalizeSave(parsed);
  persistSave(merged);
  return merged;
}

export function isUnitUnlocked(save, unitId) {
  return Array.isArray(save.unlockedUnits) && save.unlockedUnits.includes(unitId);
}

export function isTurretUnlocked(save, turretId) {
  return Array.isArray(save.unlockedTurrets) && save.unlockedTurrets.includes(turretId);
}

export function syncStageUnlocks() {
  return { newUnits: [], newTurrets: [] };
}

export const MECHA_PRICE_STEP_RATE = 0.4;

export function getPurchasedMechaCount(save) {
  if (!save || !Array.isArray(save.unlockedUnits)) return 0;
  const starterSet = new Set(INITIAL_UNITS);
  const validSet = new Set(MECHA_UNITS.map((u) => u.id));
  let count = 0;
  for (const id of new Set(save.unlockedUnits)) {
    if (validSet.has(id) && !starterSet.has(id)) count += 1;
  }
  return count;
}

export function getUnitUnlockCost(save, unitDef) {
  if (!unitDef || !unitDef.unlockGold || unitDef.unlockGold <= 0) return 0;
  const purchased = getPurchasedMechaCount(save);
  const mult = 1 + purchased * MECHA_PRICE_STEP_RATE;
  return Math.round((unitDef.unlockGold * mult) / 10) * 10;
}

export function unlockUnitWithGold(save, unitDef) {
  if (!unitDef || isUnitUnlocked(save, unitDef.id)) return false;
  const cost = getUnitUnlockCost(save, unitDef);
  if (save.gold < cost) return false;
  save.gold -= cost;
  save.unlockedUnits.push(unitDef.id);
  if (save.deck.length < 5 && !save.deck.includes(unitDef.id)) {
    save.deck.push(unitDef.id);
  }
  return true;
}

export function unlockTurretWithGold(save, turretDef) {
  if (!turretDef || isTurretUnlocked(save, turretDef.id)) return false;
  if (save.gold < turretDef.unlockGold) return false;
  save.gold -= turretDef.unlockGold;
  save.unlockedTurrets.push(turretDef.id);
  if (!save.selectedTurret) {
    save.selectedTurret = turretDef.id;
  }
  return true;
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

export function expForNextLevel(level) {
  return 25 + (level - 1) * 18;
}

export function addPilotExp(save, amount) {
  let leveledUp = 0;
  save.exp += amount;
  while (save.exp >= expForNextLevel(save.level)) {
    save.exp -= expForNextLevel(save.level);
    save.level += 1;
    leveledUp += 1;
  }
  return leveledUp;
}

export function getTotalStatPoints(save) {
  return (save.level - 1) * 2;
}

export function getAvailableStatPoints(save) {
  const spent = Object.values(save.statPointsSpent).reduce((a, b) => a + b, 0);
  return Math.max(0, getTotalStatPoints(save) - spent);
}

export function getTotalStars(save) {
  return Object.values(save.stageStars).reduce((a, b) => a + b, 0);
}

export function getTotalTalentPoints(save) {
  return 1 + Math.floor((save.level - 1) / 2) + Math.floor(getTotalStars(save) / 3);
}

export function getAvailableTalentPoints(save) {
  return Math.max(0, getTotalTalentPoints(save) - save.talents.length);
}

export const UNIT_UPGRADE_BASE_COST = 60;
export const UNIT_UPGRADE_STEP_COST = 55;
export const UNIT_UPGRADE_PRICE_REF = 360;

export function getUnitUpgradeCost(currentLevel, unitDef = null) {
  const lv = Math.max(1, Math.floor(Number(currentLevel) || 1));
  const base = UNIT_UPGRADE_BASE_COST + (lv - 1) * UNIT_UPGRADE_STEP_COST;
  const resolvedDef = typeof unitDef === 'string'
    ? MECHA_UNITS.find((u) => u.id === unitDef)
    : unitDef;
  const unlockGold = Math.max(0, Number(resolvedDef?.unlockGold) || 0);
  if (unlockGold <= 0) return base;
  const mult = 1 + unlockGold / UNIT_UPGRADE_PRICE_REF;
  return Math.round((base * mult) / 5) * 5;
}

export function getEvolutionStage(level) {
  if (level >= 10) return 2;
  if (level >= 5) return 1;
  return 0;
}

export function getBaseEvolutionStage(pilotLevel) {
  if (pilotLevel >= 10) return 2;
  if (pilotLevel >= 5) return 1;
  return 0;
}

export function toggleUnitForm(save, unitId) {
  if (!save || !isSwitchableMecha(unitId)) return false;
  const lv = save.unitLevels?.[unitId] || 1;
  if (!canSwitchMechaForm(unitId, lv)) return false;
  if (!save.unitForms || typeof save.unitForms !== 'object') {
    save.unitForms = {};
  }
  const current = getActiveMechaForm(unitId, save.unitForms, lv);
  save.unitForms[unitId] = current === 'beast' ? 'humanoid' : 'beast';
  return true;
}
