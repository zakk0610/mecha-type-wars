// LocalStorage Persistence + Save Transfer Code + Pilot RPG Math Helpers

const STORAGE_KEY = 'mecha_type_wars_save_v1';

export function createDefaultSave() {
  return {
    pilotName: '小王牌',
    level: 1,
    exp: 0,
    gold: 120,
    statPointsSpent: { atk: 0, def: 0, spd: 0, eco: 0 },
    talents: [], // array of unlocked talent IDs e.g. ['a1', 'c1']
    unitLevels: {
      shield: 1,
      beam: 1,
      missile: 1,
      saber: 1,
      funnel: 1,
      ace: 1,
    },
    deck: ['shield', 'beam', 'missile', 'saber', 'ace'], // 5 active battle slots
    selectedTurret: 'knockback',
    stageStars: {}, // { 1: 3, 2: 2 }
    settings: {
      lang: 'zh', // 'zh' | 'en'
      difficulty: 'starter', // 'starter' | 'combo' | 'word'
      muted: false,
      tts: true,
    },
    keyStats: {}, // { KeyF: { hits: 10, misses: 2 } }
  };
}

export function loadSave() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultSave();
    const parsed = JSON.parse(raw);
    const def = createDefaultSave();
    return {
      ...def,
      ...parsed,
      statPointsSpent: { ...def.statPointsSpent, ...(parsed.statPointsSpent || {}) },
      unitLevels: { ...def.unitLevels, ...(parsed.unitLevels || {}) },
      settings: { ...def.settings, ...(parsed.settings || {}) },
      stageStars: { ...(parsed.stageStars || {}) },
      keyStats: { ...(parsed.keyStats || {}) },
      deck: Array.isArray(parsed.deck) && parsed.deck.length === 5 ? parsed.deck : def.deck,
      talents: Array.isArray(parsed.talents) ? parsed.talents : [],
    };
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

export function exportSaveCode(save) {
  const json = JSON.stringify(save);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return 'MTW1-' + btoa(bin);
}

export function importSaveCode(code) {
  const trimmed = (code || '').trim();
  if (!trimmed.startsWith('MTW1-')) throw new Error('無效的機師引繼碼格式');
  const bin = atob(trimmed.slice(5));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  const json = new TextDecoder().decode(bytes);
  const parsed = JSON.parse(json);
  if (typeof parsed.level !== 'number') throw new Error('存檔資料損毀');
  const def = createDefaultSave();
  const merged = {
    ...def,
    ...parsed,
    statPointsSpent: { ...def.statPointsSpent, ...(parsed.statPointsSpent || {}) },
    unitLevels: { ...def.unitLevels, ...(parsed.unitLevels || {}) },
    settings: { ...def.settings, ...(parsed.settings || {}) },
  };
  persistSave(merged);
  return merged;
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
  // 1 point at Lv.1 (instant fun!), +1 every 2 levels, +1 per 3 stage stars
  return 1 + Math.floor((save.level - 1) / 2) + Math.floor(getTotalStars(save) / 3);
}

export function getAvailableTalentPoints(save) {
  return Math.max(0, getTotalTalentPoints(save) - save.talents.length);
}

export function getUnitUpgradeCost(currentLevel) {
  return 60 + (currentLevel - 1) * 55;
}

export function getEvolutionStage(level) {
  if (level >= 10) return 2;
  if (level >= 5) return 1;
  return 0;
}
