// Shared Save Codec, Sanitization, Persistence & Progression Helpers
// Used by both Classic (src/engine/storage.js) and PvZ (src/pvz/storagePvz.js).

import { CODE_TO_KEY } from '../data/keyboardMap.js';
import {
  isSwitchableMecha,
  canSwitchMechaForm,
  getActiveMechaForm,
} from './mechaForms.js';

export const MECHA_PRICE_STEP_RATE = 0.25;
export const DEV_STORAGE_KEY = 'mecha_type_wars_dev_save_v1';

export function isDevModeSearch(search = '') {
  const params = new URLSearchParams(search || '');
  const val = params.get('dev');
  return val === '1' || val === 'true';
}

export function isDevModeActive() {
  if (typeof window === 'undefined') return false;
  return isDevModeSearch(window.location?.search || '');
}

export function getNonDevUrl(href = '') {
  if (!href) return './';
  try {
    const url = new URL(href, 'http://localhost');
    url.searchParams.delete('dev');
    if (String(href).startsWith('http://') || String(href).startsWith('https://') || String(href).startsWith('file://')) {
      return url.toString();
    }
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return './';
  }
}

const BRANCH_STAT_TIEBREAK = {
  assault: 'atk',
  ironwall: 'def',
  navigator: 'eco',
};

export function clampInt(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

export function normalizeKeyStats(rawKeyStats) {
  const out = {};
  if (!rawKeyStats || typeof rawKeyStats !== 'object') return out;
  for (const [code, val] of Object.entries(rawKeyStats)) {
    if (!CODE_TO_KEY[code] || !val || typeof val !== 'object') continue;
    const hits = clampInt(val.hits, 0, 999999, 0);
    const misses = clampInt(val.misses, 0, 999999, 0);
    const blindHits = clampInt(val.blindHits, 0, hits, 0);
    const recent = Array.isArray(val.recent)
      ? val.recent.slice(-12).map((x) => (x ? 1 : 0))
      : [];
    out[code] = { hits, misses, blindHits, recent };
  }
  return out;
}

export function encodeSaveCode(save, prefix = 'MTW1-') {
  const json = JSON.stringify(save);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return prefix + btoa(bin);
}

export function decodeSaveCode(code, prefix = 'MTW1-') {
  const trimmed = (code || '').trim();
  if (!trimmed.startsWith(prefix)) throw new Error('存檔代碼格式不正確');
  let parsed;
  try {
    const bin = atob(trimmed.slice(prefix.length));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const json = new TextDecoder().decode(bytes);
    parsed = JSON.parse(json);
  } catch {
    throw new Error('存檔代碼無效，請確認是否複製完整');
  }
  if (!parsed || typeof parsed.level !== 'number') throw new Error('存檔資料損毀');
  return parsed;
}

export function loadSaveFromStorage(storageKey, createDefault, normalize) {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return createDefault();
    return normalize(JSON.parse(raw));
  } catch {
    return createDefault();
  }
}

export function persistSaveToStorage(storageKey, save) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(save));
  } catch {
    // Ignore quota/sandbox errors
  }
}

export function resetSaveInStorage(storageKey, createDefault) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(storageKey);
    }
  } catch {
    // Ignore storage/sandbox errors
  }
  return createDefault();
}

export function isUnitUnlocked(save, unitId) {
  return Array.isArray(save?.unlockedUnits) && save.unlockedUnits.includes(unitId);
}

export function isTurretUnlocked(save, turretId) {
  return Array.isArray(save?.unlockedTurrets) && save.unlockedTurrets.includes(turretId);
}

export function syncStageUnlocksForTurrets(save, clearedStageId, baseTurrets) {
  const newTurrets = [];
  for (const t of baseTurrets) {
    if (typeof t.unlockStage === 'number' && t.unlockStage <= clearedStageId && !save.unlockedTurrets.includes(t.id)) {
      save.unlockedTurrets.push(t.id);
      newTurrets.push(t);
    }
  }
  return { newUnits: [], newTurrets };
}

export function getPurchasedMechaCountFor(save, mechaUnits, initialUnits) {
  if (!save || !Array.isArray(save.unlockedUnits)) return 0;
  const starterSet = new Set(initialUnits);
  const validSet = new Set(mechaUnits.map((u) => u.id));
  let count = 0;
  for (const id of new Set(save.unlockedUnits)) {
    if (validSet.has(id) && !starterSet.has(id)) count += 1;
  }
  return count;
}

export function getUnitUnlockCostFor(save, unitDef, mechaUnits, initialUnits) {
  if (!unitDef || !unitDef.unlockGold || unitDef.unlockGold <= 0) return 0;
  const purchased = getPurchasedMechaCountFor(save, mechaUnits, initialUnits);
  const mult = 1 + purchased * MECHA_PRICE_STEP_RATE;
  return Math.round((unitDef.unlockGold * mult) / 10) * 10;
}

export function unlockUnitWithGoldFor(save, unitDef, mechaUnits, initialUnits) {
  if (!unitDef || isUnitUnlocked(save, unitDef.id)) return false;
  const cost = getUnitUnlockCostFor(save, unitDef, mechaUnits, initialUnits);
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

export function getTotalStars(save) {
  return Object.values(save?.stageStars || {}).reduce((a, b) => a + b, 0);
}

export const UNIT_UPGRADE_BASE_COST = 60;
export const UNIT_UPGRADE_STEP_COST = 55;
export const UNIT_UPGRADE_PRICE_REF = 360;

export function getUnitUpgradeCostFor(currentLevel, unitDef = null, mechaUnits = []) {
  const lv = Math.max(1, Math.floor(Number(currentLevel) || 1));
  const base = UNIT_UPGRADE_BASE_COST + (lv - 1) * UNIT_UPGRADE_STEP_COST;
  const resolvedDef = typeof unitDef === 'string'
    ? mechaUnits.find((u) => u.id === unitDef)
    : unitDef;
  const unlockGold = Math.max(0, Number(resolvedDef?.unlockGold) || 0);
  if (unlockGold <= 0) return base;
  const mult = 1 + unlockGold / UNIT_UPGRADE_PRICE_REF;
  return Math.round((base * mult) / 5) * 5;
}

export function getUnitUpgradeCost(currentLevel, unitDef = null) {
  return getUnitUpgradeCostFor(currentLevel, unitDef, []);
}

export function getEvolutionStage(level) {
  if (level >= 10) return 2;
  if (level >= 5) return 1;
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

function getRankFromSave(save, id) {
  if (!save) return 0;
  if (save.talentRanks && typeof save.talentRanks === 'object' && Object.prototype.hasOwnProperty.call(save.talentRanks, id)) {
    return clampInt(save.talentRanks[id], 0, 99, 0);
  }
  if (Array.isArray(save.talents) && save.talents.includes(id)) {
    return 1;
  }
  return 0;
}

export function getDominantTalentBranch(save, trees) {
  if (!save || !Array.isArray(trees) || trees.length === 0) return 'default';

  const scores = [];
  let maxPts = 0;
  let keystoneBranch = null;

  for (const tree of trees) {
    let pts = 0;
    for (const node of tree.nodes) {
      const r = getRankFromSave(save, node.id);
      if (r > 0) {
        pts += r;
        if (node.isKeystone && !keystoneBranch) {
          keystoneBranch = tree.branch;
        }
      }
    }
    scores.push({ branch: tree.branch, pts });
    if (pts > maxPts) maxPts = pts;
  }

  if (maxPts <= 0) return 'default';

  const tied = scores.filter((s) => s.pts === maxPts);
  if (tied.length === 1) return tied[0].branch;

  if (keystoneBranch && tied.some((s) => s.branch === keystoneBranch)) {
    return keystoneBranch;
  }

  const stats = save.statPointsSpent || {};
  tied.sort((a, b) => (stats[BRANCH_STAT_TIEBREAK[b.branch]] || 0) - (stats[BRANCH_STAT_TIEBREAK[a.branch]] || 0));
  return tied[0].branch;
}
