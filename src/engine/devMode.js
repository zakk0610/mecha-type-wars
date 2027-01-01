// Developer Test Mode (?dev=1) presets and safe save helpers.
// Uses an isolated localStorage slot (DEV_STORAGE_KEY) so formal player progress
// and cloud saves are never modified during testing.

import {
  MECHA_UNITS,
  MECHA_COMBINERS,
  BASE_TURRETS,
  BASE_PASSIVE_SKILLS,
  STAGES,
  DEMON_STAGES,
} from '../data/gameData.js';
import { CONQUEST_STRONGHOLDS } from '../data/conquestData.js';
import {
  DEV_STORAGE_KEY,
  isDevModeSearch,
  isDevModeActive,
  getNonDevUrl,
} from './saveCodec.js';
import {
  createDefaultSave,
  normalizeSave,
  applyBuildPreset,
  expForNextLevel,
} from './storage.js';

export { DEV_STORAGE_KEY, isDevModeSearch, isDevModeActive, getNonDevUrl };

export const DEV_PRESETS = [
  {
    id: 'mid',
    name: '中期 8 級',
    desc: '指揮官 15 級・全機甲 8 級・主堡中階・解鎖魔王與據點',
    level: 15,
    gold: 5000,
    unitLevel: 8,
    turretLevel: 5,
    fortressLevels: { hp: 10, def: 8, block: 5 },
    baseSkillLevel: 3,
    combinerCount: 3,
    demonFullClearUpTo: 5,
  },
  {
    id: 'late',
    name: '後期 12 級＋合體',
    desc: '指揮官 25 級・全機甲 12 級・全合體解鎖・主堡高階',
    level: 25,
    gold: 15000,
    unitLevel: 12,
    turretLevel: 8,
    fortressLevels: { hp: 16, def: 12, block: 8 },
    baseSkillLevel: 4,
    combinerCount: MECHA_COMBINERS.length,
    demonFullClearUpTo: 5,
  },
  {
    id: 'max',
    name: '滿配 20 級',
    desc: '指揮官 35 級・全機甲 20 級・滿主堡滿大砲・全合體解鎖',
    level: 35,
    gold: 50000,
    unitLevel: 20,
    turretLevel: 10,
    fortressLevels: { hp: 20, def: 15, block: 10 },
    baseSkillLevel: 5,
    combinerCount: MECHA_COMBINERS.length,
    demonFullClearUpTo: DEMON_STAGES.length,
  },
];

export function buildDevPresetSave(presetId, currentSave = null) {
  const preset = DEV_PRESETS.find((p) => p.id === presetId) || DEV_PRESETS[0];
  const next = createDefaultSave();

  if (currentSave?.settings && typeof currentSave.settings === 'object') {
    next.settings = { ...next.settings, ...currentSave.settings };
  }

  next.level = preset.level;
  next.exp = 0;
  next.gold = preset.gold;

  next.unlockedUnits = MECHA_UNITS.map((u) => u.id);
  next.deck = ['shield', 'beam', 'falcon', 'missile', 'saber', 'funnel', 'ace'];
  next.unitLevels = {};
  for (const u of MECHA_UNITS) {
    next.unitLevels[u.id] = preset.unitLevel;
  }

  next.unlockedTurrets = BASE_TURRETS.map((t) => t.id);
  next.selectedTurret = 'pierce';
  next.turretLevels = {};
  for (const t of BASE_TURRETS) {
    next.turretLevels[t.id] = preset.turretLevel;
  }

  next.fortressLevels = { ...preset.fortressLevels };
  next.unlockedBaseSkills = BASE_PASSIVE_SKILLS.map((s) => s.id);
  next.baseSkillLevels = {};
  for (const s of BASE_PASSIVE_SKILLS) {
    next.baseSkillLevels[s.id] = preset.baseSkillLevel;
  }

  next.unlockedCombiners = MECHA_COMBINERS.slice(0, preset.combinerCount).map((c) => c.id);

  next.stageStars = {};
  for (const st of STAGES) {
    next.stageStars[st.id] = 3;
  }
  next.demonStageStars = {};
  for (let i = 1; i <= preset.demonFullClearUpTo; i++) {
    next.demonStageStars[i] = 3;
  }

  if (preset.id === 'max') {
    const captured = {};
    for (const node of CONQUEST_STRONGHOLDS) {
      captured[node.id] = { stars: 3, leader: 'ace' };
    }
    next.conquest = { ...next.conquest, captured };
  }

  applyBuildPreset(next, 'assault');
  return normalizeSave(next);
}

export function applyDevUnlockAllModes(save) {
  if (!save) return save;
  if (!save.stageStars) save.stageStars = {};
  for (const st of STAGES) {
    save.stageStars[st.id] = Math.max(save.stageStars[st.id] || 0, 3);
  }
  if (!save.demonStageStars) save.demonStageStars = {};
  for (let i = 1; i <= DEMON_STAGES.length; i++) {
    save.demonStageStars[i] = Math.max(save.demonStageStars[i] || 0, 1);
  }
  return save;
}

export function addDevGold(save, amount = 10000) {
  if (!save) return save;
  const delta = Math.max(0, Math.floor(Number(amount) || 0));
  save.gold = Math.min(9999999, (save.gold || 0) + delta);
  return save;
}

export function addDevPilotLevels(save, levels = 5) {
  if (!save) return save;
  const delta = Math.max(1, Math.floor(Number(levels) || 1));
  save.level = Math.min(99, (save.level || 1) + delta);
  save.exp = Math.min(save.exp || 0, Math.max(0, expForNextLevel(save.level) - 1));
  return save;
}
