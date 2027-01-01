import {
  STAGE_THEMES,
  ZH_SINGLE,
  ZH_TONE_KEYS,
  ZH_COMBO,
  ZH_WORDS_3,
  ZH_BOSS_WORDS,
  ZH_ELITE_WORDS,
  EN_SINGLE,
  EN_SHORT,
  EN_MEDIUM,
  EN_BOSS,
  EN_ELITE,
  EN_WORD_TAGS,
} from './wordBanks.js';

// Taiwan Standard Daqian Bopomofo + QWERTY Physical Key Map
// Uses KeyboardEvent.code so kids NEVER need to switch OS IME or worry about CapsLock!
// v4.4: 100% 41-key Zhuyin & 26-key English coverage, Finger-Zone training,
// Adaptive Weak-Key weighting, and 4-tier Key Mastery Atlas helpers.

export const KEYBOARD_ROWS = [
  [
    { code: 'Digit1', en: '1', zh: 'ㄅ', finger: 'lp', zone: 'tones' },
    { code: 'Digit2', en: '2', zh: 'ㄉ', finger: 'lr', zone: 'tones' },
    { code: 'Digit3', en: '3', zh: 'ˇ', finger: 'lm', isTone: true, zone: 'tones' },
    { code: 'Digit4', en: '4', zh: 'ˋ', finger: 'li', isTone: true, zone: 'tones' },
    { code: 'Digit5', en: '5', zh: 'ㄓ', finger: 'li', zone: 'tones' },
    { code: 'Digit6', en: '6', zh: 'ˊ', finger: 'ri', isTone: true, zone: 'tones' },
    { code: 'Digit7', en: '7', zh: '˙', finger: 'ri', isTone: true, zone: 'tones' },
    { code: 'Digit8', en: '8', zh: 'ㄚ', finger: 'rm', zone: 'tones' },
    { code: 'Digit9', en: '9', zh: 'ㄞ', finger: 'rr', zone: 'tones' },
    { code: 'Digit0', en: '0', zh: 'ㄢ', finger: 'rp', zone: 'tones' },
    { code: 'Minus', en: '-', zh: 'ㄦ', finger: 'rp', zone: 'tones' },
  ],
  [
    { code: 'KeyQ', en: 'Q', zh: 'ㄆ', finger: 'lp', zone: 'top' },
    { code: 'KeyW', en: 'W', zh: 'ㄊ', finger: 'lr', zone: 'top' },
    { code: 'KeyE', en: 'E', zh: 'ㄍ', finger: 'lm', zone: 'top' },
    { code: 'KeyR', en: 'R', zh: 'ㄐ', finger: 'li', zone: 'top' },
    { code: 'KeyT', en: 'T', zh: 'ㄔ', finger: 'li', zone: 'top' },
    { code: 'KeyY', en: 'Y', zh: 'ㄗ', finger: 'ri', zone: 'top' },
    { code: 'KeyU', en: 'U', zh: 'ㄧ', finger: 'ri', zone: 'top' },
    { code: 'KeyI', en: 'I', zh: 'ㄛ', finger: 'rm', zone: 'top' },
    { code: 'KeyO', en: 'O', zh: 'ㄟ', finger: 'rr', zone: 'top' },
    { code: 'KeyP', en: 'P', zh: 'ㄣ', finger: 'rp', zone: 'top' },
  ],
  [
    { code: 'KeyA', en: 'A', zh: 'ㄇ', finger: 'lp', zone: 'home' },
    { code: 'KeyS', en: 'S', zh: 'ㄋ', finger: 'lr', zone: 'home' },
    { code: 'KeyD', en: 'D', zh: 'ㄎ', finger: 'lm', zone: 'home' },
    { code: 'KeyF', en: 'F', zh: 'ㄑ', finger: 'li', home: true, zone: 'home' },
    { code: 'KeyG', en: 'G', zh: 'ㄕ', finger: 'li', zone: 'home' },
    { code: 'KeyH', en: 'H', zh: 'ㄘ', finger: 'ri', zone: 'home' },
    { code: 'KeyJ', en: 'J', zh: 'ㄨ', finger: 'ri', home: true, zone: 'home' },
    { code: 'KeyK', en: 'K', zh: 'ㄜ', finger: 'rm', zone: 'home' },
    { code: 'KeyL', en: 'L', zh: 'ㄠ', finger: 'rr', zone: 'home' },
    { code: 'Semicolon', en: ';', zh: 'ㄤ', finger: 'rp', zone: 'home' },
  ],
  [
    { code: 'KeyZ', en: 'Z', zh: 'ㄈ', finger: 'lp', zone: 'bottom' },
    { code: 'KeyX', en: 'X', zh: 'ㄌ', finger: 'lr', zone: 'bottom' },
    { code: 'KeyC', en: 'C', zh: 'ㄏ', finger: 'lm', zone: 'bottom' },
    { code: 'KeyV', en: 'V', zh: 'ㄒ', finger: 'li', zone: 'bottom' },
    { code: 'KeyB', en: 'B', zh: 'ㄖ', finger: 'li', zone: 'bottom' },
    { code: 'KeyN', en: 'N', zh: 'ㄙ', finger: 'ri', zone: 'bottom' },
    { code: 'KeyM', en: 'M', zh: 'ㄩ', finger: 'ri', zone: 'bottom' },
    { code: 'Comma', en: ',', zh: 'ㄝ', finger: 'rm', zone: 'bottom' },
    { code: 'Period', en: '.', zh: 'ㄡ', finger: 'rr', zone: 'bottom' },
    { code: 'Slash', en: '/', zh: 'ㄥ', finger: 'rp', zone: 'bottom' },
  ],
];

export const CODE_TO_KEY = {};
export const ZH_TO_CODE = {};
export const EN_TO_CODE = {};

for (const row of KEYBOARD_ROWS) {
  for (const k of row) {
    CODE_TO_KEY[k.code] = k;
    ZH_TO_CODE[k.zh] = k.code;
    EN_TO_CODE[k.en] = k.code;
  }
}

export const ALL_ZH_CODES = Object.values(ZH_TO_CODE);
export const ALL_EN_CODES = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((ch) => EN_TO_CODE[ch]);

export const TYPING_ZONES = [
  { id: 'all', icon: '🌐', label: '全鍵盤', desc: '全鍵盤綜合出題，自動加強弱鍵' },
  { id: 'home', icon: '🖐️', label: '基準排', desc: '專練中排基準鍵' },
  { id: 'top', icon: '⬆️', label: '上排', desc: '專練鍵盤上排按鍵' },
  { id: 'bottom', icon: '⬇️', label: '下排', desc: '專練鍵盤下排按鍵' },
  { id: 'tones', icon: '🎵', label: '數字聲調', desc: '專練數字排注音與聲調鍵' },
  { id: 'weak', icon: '🎯', label: '弱鍵特訓', desc: '專練常按錯或不熟的鍵' },
];

export const FINGER_LABELS = {
  lp: '左手小指',
  lr: '左手無名指',
  lm: '左手中指',
  li: '左手食指',
  ri: '右手食指',
  rm: '右手中指',
  rr: '右手無名指',
  rp: '右手小指',
};

// Single-syllable phonetic characters so zh-TW TTS speaks clean sounds instead of "注音字母 ㄅ"
export const ZH_SINGLE_SPEAK = {
  'ㄅ': '玻', 'ㄆ': '坡', 'ㄇ': '摸', 'ㄈ': '佛',
  'ㄉ': '得', 'ㄊ': '特', 'ㄋ': '呢', 'ㄌ': '勒',
  'ㄍ': '哥', 'ㄎ': '科', 'ㄏ': '喝',
  'ㄐ': '基', 'ㄑ': '欺', 'ㄒ': '希',
  'ㄓ': '知', 'ㄔ': '吃', 'ㄕ': '詩', 'ㄖ': '日',
  'ㄗ': '資', 'ㄘ': '雌', 'ㄙ': '思',
  'ㄧ': '衣', 'ㄨ': '烏', 'ㄩ': '淤',
  'ㄚ': '啊', 'ㄛ': '喔', 'ㄜ': '鵝', 'ㄝ': '耶',
  'ㄞ': '哀', 'ㄟ': '欸', 'ㄠ': '凹', 'ㄡ': '歐',
  'ㄢ': '安', 'ㄣ': '恩', 'ㄤ': '昂', 'ㄥ': '哼', 'ㄦ': '兒',
  'ˊ': '二聲', 'ˇ': '三聲', 'ˋ': '四聲', '˙': '輕聲',
};

// ============================================================
// Key Mastery Atlas Helpers (Unlocks -> Bronze -> Silver -> Gold -> Diamond!)
// ============================================================

/**
 * Returns mastery tier for a single physical key stat object:
 * - 'none': hits < 5
 * - 'bronze': hits >= 5
 * - 'silver': hits >= 15 && recentAcc >= 0.80
 * - 'gold': hits >= 25 && blindHits >= 10 && recentAcc >= 0.88
 * - 'diamond': hits >= 60 && blindHits >= 45 && recentAcc >= 0.92
 */
export function getKeyMasteryTier(stat) {
  if (!stat || typeof stat !== 'object') return 'none';
  const hits = Number(stat.hits) || 0;
  const misses = Number(stat.misses) || 0;
  const blindHits = Number(stat.blindHits) || 0;
  let acc = 0;
  if (Array.isArray(stat.recent) && stat.recent.length > 0) {
    const ok = stat.recent.reduce((s, v) => s + (v ? 1 : 0), 0);
    acc = ok / stat.recent.length;
  } else if (hits + misses > 0) {
    acc = hits / (hits + misses);
  }
  if (hits >= 60 && blindHits >= 45 && acc >= 0.92) return 'diamond';
  if (hits >= 25 && blindHits >= 10 && acc >= 0.88) return 'gold';
  if (hits >= 15 && acc >= 0.8) return 'silver';
  if (hits >= 5) return 'bronze';
  return 'none';
}

export function getActiveCodesForLang(lang = 'zh') {
  return lang === 'en' ? ALL_EN_CODES : ALL_ZH_CODES;
}

export function getZoneCodes(zone = 'all', lang = 'zh') {
  const validSet = new Set(getActiveCodesForLang(lang));
  if (!zone || zone === 'all' || zone === 'weak') return [...validSet];
  const codes = [];
  for (const row of KEYBOARD_ROWS) {
    for (const k of row) {
      if (k.zone === zone && validSet.has(k.code)) {
        codes.push(k.code);
      }
    }
  }
  return codes.length > 0 ? codes : [...validSet];
}

export function getWeakestKeyCodes(keyStats = {}, lang = 'zh', count = 8) {
  const activeCodes = getActiveCodesForLang(lang);
  const scored = activeCodes.map((code) => {
    const st = keyStats?.[code] || { hits: 0, misses: 0, blindHits: 0, recent: [] };
    const hits = Number(st.hits) || 0;
    const misses = Number(st.misses) || 0;
    const recent = Array.isArray(st.recent) ? st.recent : [];
    const recentMissRate = recent.length > 0
      ? recent.filter((x) => !x).length / recent.length
      : (misses > 0 ? misses / (hits + misses) : 0);
    const tier = getKeyMasteryTier(st);
    const tierBoost = tier === 'none' ? 1.8 : tier === 'bronze' ? 1.1 : tier === 'silver' ? 0.45 : tier === 'gold' ? 0.15 : 0;
    const priority = recentMissRate * 5 + (misses > 0 ? Math.min(2, misses * 0.12) : 0) + tierBoost + (1.4 / (1 + hits / 12));
    return { code, priority, hits, misses, recentMissRate, tier };
  });
  scored.sort((a, b) => b.priority - a.priority);
  return scored.slice(0, count);
}

export function getKeyboardMasterySummary(keyStats = {}, lang = 'zh') {
  const codes = getActiveCodesForLang(lang);
  let diamond = 0;
  let gold = 0;
  let silver = 0;
  let bronze = 0;
  let homeDiamond = 0;
  let homeGold = 0;
  let homeTotal = 0;
  for (const code of codes) {
    const k = CODE_TO_KEY[code];
    const tier = getKeyMasteryTier(keyStats?.[code]);
    if (tier === 'diamond') {
      diamond += 1;
      gold += 1;
    } else if (tier === 'gold') {
      gold += 1;
    } else if (tier === 'silver') {
      silver += 1;
    } else if (tier === 'bronze') {
      bronze += 1;
    }
    if (k?.zone === 'home') {
      homeTotal += 1;
      if (tier === 'diamond') {
        homeDiamond += 1;
        homeGold += 1;
      } else if (tier === 'gold') {
        homeGold += 1;
      }
    }
  }
  return {
    total: codes.length,
    diamond,
    gold,
    silver,
    bronze,
    lit: gold + silver + bronze,
    homeDiamond,
    homeGold,
    homeTotal,
    allDiamond: diamond >= codes.length,
    allGold: gold >= codes.length,
    homeAllDiamond: homeTotal > 0 && homeDiamond >= homeTotal,
    homeAllGold: homeTotal > 0 && homeGold >= homeTotal,
  };
}

function normalizeSpeakText(rawSpeak, mode, keyCount) {
  const trimmed = String(rawSpeak ?? '').trim();
  if (!trimmed) return '';
  if (mode === 'en') {
    if (keyCount <= 1 || /^[a-zA-Z]$/.test(trimmed)) return '';
    const lower = trimmed.toLowerCase();
    return lower === 'ok' ? 'okay' : lower;
  }
  if (trimmed.length === 1 && ZH_SINGLE_SPEAK[trimmed]) {
    return ZH_SINGLE_SPEAK[trimmed];
  }
  return trimmed;
}

// Convert a Bopomofo string (e.g. 'ㄍㄤ') or English string (e.g. 'CAT') to key objects
export function buildPrompt(display, rawKeys, mode, speakText, wordLabel = '') {
  const keys = [];
  for (const ch of rawKeys) {
    const code = mode === 'zh' ? ZH_TO_CODE[ch] : EN_TO_CODE[ch.toUpperCase()];
    if (code) {
      keys.push({ code, label: mode === 'zh' ? ch : ch.toUpperCase() });
    }
  }
  const rawSpeak = speakText !== undefined ? speakText : display;
  const promptKey = wordLabel ? `${wordLabel}:${rawKeys}` : String(rawKeys || display);
  return {
    display,
    wordLabel,
    promptKey,
    keys,
    progress: 0,
    speakText: normalizeSpeakText(rawSpeak, mode, keys.length),
    mode,
  };
}

export const DEFAULT_RECENT_PROMPT_HISTORY = 60;

/**
 * Appends a prompt's unique key into a rolling recent-history array (oldest -> newest).
 */
export function recordRecentPromptKey(recentList, prompt, maxLen = DEFAULT_RECENT_PROMPT_HISTORY) {
  if (!Array.isArray(recentList) || !prompt) return;
  const key = prompt.promptKey || prompt.display;
  if (!key) return;
  recentList.push(key);
  if (recentList.length > maxLen) {
    recentList.splice(0, recentList.length - maxLen);
  }
}

function getCandidateKey(item) {
  return item.w ? `${item.w}:${item.k}` : String(item.k || item.d);
}

function extractRawKeysFromPromptKey(promptKey) {
  const s = String(promptKey || '');
  const idx = s.indexOf(':');
  return idx >= 0 ? s.slice(idx + 1) : s;
}

export function normalizeStageTheme(stageTheme) {
  if (!stageTheme) return '';
  return String(stageTheme).replace(/^demon_/, '');
}

function toEnItem(w) {
  return { d: w, k: w, s: w, w: '', tags: EN_WORD_TAGS[w] || null };
}

const ZH_TIER_POOLS = {
  1: ZH_SINGLE.map((ch) => ({ d: ch, k: ch, s: ch, w: '' })),
  2: ZH_COMBO,
  3: ZH_WORDS_3,
  4: ZH_BOSS_WORDS,
  5: ZH_ELITE_WORDS,
};

const EN_TIER_POOLS = {
  1: EN_SINGLE.map((ch) => ({ d: ch, k: ch, s: ch, w: '' })),
  2: EN_SHORT.map(toEnItem),
  3: EN_MEDIUM.map(toEnItem),
  4: EN_BOSS.map(toEnItem),
  5: EN_ELITE.map(toEnItem),
};

/**
 * Returns tier probability weights (T1–T5) for a given difficulty × unit weight × stage progression.
 * Difficulty star sets the floor/ceiling; stageTier (1..5+) shifts the ratio toward harder tiers.
 */
export function getStageTierWeights(difficulty, weight, isBoss = false, stageTier = 1) {
  const s = Math.max(1, Number(stageTier) || 1);

  if (difficulty === 'starter') {
    // 6-7yo safe zone: strictly T1–T2, never forces tones or multi-char words
    if (isBoss || weight >= 3) return { 2: 1 };
    if (weight === 2) {
      if (s <= 2) return { 1: 1 };
      if (s <= 4) return { 1: 0.55, 2: 0.45 };
      return { 1: 0.3, 2: 0.7 };
    }
    // weight === 1
    if (s <= 2) return { 1: 1 };
    if (s <= 4) return { 1: 0.8, 2: 0.2 };
    return { 1: 0.6, 2: 0.4 };
  }

  if (difficulty === 'combo') {
    // 8-10yo progression: T1–T4, later stages introduce 2-char / longer words on elites & bosses
    if (isBoss) {
      if (s <= 3) return { 3: 1 };
      if (s === 4) return { 3: 0.45, 4: 0.55 };
      return { 3: 0.25, 4: 0.75 };
    }
    if (weight >= 3) {
      if (s <= 3) return { 3: 1 };
      if (s === 4) return { 3: 0.55, 4: 0.45 };
      return { 3: 0.35, 4: 0.65 };
    }
    if (weight === 2) {
      if (s <= 2) return { 2: 1 };
      if (s <= 4) return { 2: 0.55, 3: 0.45 };
      return { 2: 0.3, 3: 0.7 };
    }
    // weight === 1
    if (s <= 1) return { 1: 1 };
    if (s === 2) return { 1: 0.75, 2: 0.25 };
    if (s <= 4) return { 1: 0.4, 2: 0.6 };
    return { 2: 1 };
  }

  // 'word' (10-12yo challenge): T2–T5, later stages unlock T5 idioms / 7-9 letter elite words
  if (isBoss) {
    if (s <= 2) return { 4: 1 };
    if (s <= 4) return { 4: 0.55, 5: 0.45 };
    return { 4: 0.25, 5: 0.75 };
  }
  if (weight >= 3) {
    if (s <= 2) return { 4: 1 };
    if (s <= 4) return { 4: 0.65, 5: 0.35 };
    return { 4: 0.4, 5: 0.6 };
  }
  if (weight === 2) {
    if (s <= 2) return { 3: 1 };
    if (s <= 4) return { 3: 0.55, 4: 0.45 };
    return { 3: 0.25, 4: 0.75 };
  }
  // weight === 1
  if (s <= 2) return { 2: 0.45, 3: 0.55 };
  if (s <= 4) return { 3: 1 };
  return { 3: 0.55, 4: 0.45 };
}

function pickTierFromWeights(tierWeights) {
  const entries = Object.entries(tierWeights);
  if (entries.length === 1) return Number(entries[0][0]);
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  let r = Math.random() * total;
  for (const [tierStr, w] of entries) {
    r -= w;
    if (r <= 0) return Number(tierStr);
  }
  return Number(entries[entries.length - 1][0]);
}

function getTierPool(lang, tier, difficulty, weight, isBoss) {
  if (lang === 'zh') {
    return ZH_TIER_POOLS[tier] || ZH_TIER_POOLS[2];
  }
  // English fine-grained length shaping for starter/combo compatibility
  if (tier === 1) return EN_TIER_POOLS[1];
  if (tier === 2) {
    if (difficulty === 'starter' && !isBoss && weight >= 3) {
      return EN_TIER_POOLS[2].filter((x) => x.k.length === 2);
    }
    if (difficulty === 'word') {
      return EN_TIER_POOLS[2].filter((x) => x.k.length === 3);
    }
    return EN_TIER_POOLS[2];
  }
  if (tier === 3) {
    if (difficulty === 'combo' && !isBoss && weight >= 3) {
      return EN_TIER_POOLS[3].filter((x) => x.k.length === 4);
    }
    return EN_TIER_POOLS[3];
  }
  if (tier === 4) return EN_TIER_POOLS[4];
  return EN_TIER_POOLS[5];
}

function scoreCandidateWeight(item, lang, keyStats, focusZoneCodes, stageTheme, hardCoolSet, softCoolWeights) {
  let weight = 1;

  if (keyStats || focusZoneCodes) {
    let sum = 0;
    let len = 0;
    let zoneMatchCount = 0;
    for (const ch of item.k) {
      const code = lang === 'zh' ? ZH_TO_CODE[ch] : EN_TO_CODE[ch.toUpperCase()];
      if (!code) continue;
      len += 1;
      if (focusZoneCodes && focusZoneCodes.has(code)) {
        zoneMatchCount += 1;
      }
      const st = keyStats?.[code];
      if (!st) {
        sum += 3.2; // Unseen key gets strong boost so 100% of keyboard gets covered!
      } else {
        const hits = Number(st.hits) || 0;
        const misses = Number(st.misses) || 0;
        const recent = Array.isArray(st.recent) ? st.recent : [];
        const recentMissRate = recent.length > 0
          ? recent.filter((v) => !v).length / recent.length
          : (misses > 0 ? misses / (hits + misses + 2) : 0);
        const lowCoverageBoost = 2.4 / (1 + hits / 14);
        const missBoost = recentMissRate * 4.2 + (misses > 0 ? Math.min(1.2, (misses / (hits + misses + 3)) * 2.5) : 0);
        sum += 1 + lowCoverageBoost + missBoost;
      }
    }
    const avg = len > 0 ? sum / len : 1;
    if (focusZoneCodes && focusZoneCodes.size > 0 && len > 0) {
      const ratio = zoneMatchCount / len;
      weight = avg * (0.25 + ratio * 2.5);
    } else {
      weight = avg;
    }
  }

  // Stage-theme boost: gently favor words matching the battlefield biome without causing loops
  if (stageTheme && Array.isArray(item.tags) && item.tags.includes(stageTheme)) {
    weight *= 1.35;
  }

  // Anti-repeat cooldown damping (smooth shuffle-bag decay)
  const itemKey = getCandidateKey(item);
  if (hardCoolSet && hardCoolSet.has(itemKey)) {
    weight *= 0.03;
  } else if (softCoolWeights && softCoolWeights.has(itemKey)) {
    weight *= softCoolWeights.get(itemKey);
  }

  return weight;
}

function pickWeightedItem(candidates, lang, keyStats, focusZoneCodes, stageTheme, hardCoolSet, softCoolWeights) {
  if (candidates.length <= 1) return candidates[0];
  const needsWeighting = Boolean(
    keyStats ||
    focusZoneCodes ||
    stageTheme ||
    (hardCoolSet && hardCoolSet.size > 0) ||
    (softCoolWeights && softCoolWeights.size > 0)
  );
  if (!needsWeighting) {
    return candidates[Math.floor(Math.random() * candidates.length)];
  }
  const weights = candidates.map((it) =>
    Math.max(0.02, scoreCandidateWeight(it, lang, keyStats, focusZoneCodes, stageTheme, hardCoolSet, softCoolWeights))
  );
  const total = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let i = 0; i < candidates.length; i++) {
    r -= weights[i];
    if (r <= 0) return candidates[i];
  }
  return candidates[candidates.length - 1];
}

const PROMPT_POOL_CACHE = new Map();

function buildStaticPool(lang, difficulty, weight, zone, isBoss) {
  const cacheKey = `${lang}|${zone}|${difficulty}|${weight}|${isBoss ? 1 : 0}`;
  const cached = PROMPT_POOL_CACHE.get(cacheKey);
  if (cached) return cached;

  let pool = null;

  if (zone && zone !== 'all') {
    // Specific keyboard row zone: 'home' | 'top' | 'bottom' | 'tones'
    const zoneCodes = getZoneCodes(zone, lang);
    const zoneSet = new Set(zoneCodes);
    const singlePool = zoneCodes.map((code) => {
      const k = CODE_TO_KEY[code];
      const ch = lang === 'zh' ? k.zh : k.en;
      return { d: ch, k: ch, s: ch, w: '' };
    });

    if (difficulty === 'starter' && weight <= 2 && !isBoss) {
      pool = singlePool;
    } else {
      const allWords = lang === 'zh'
        ? [...ZH_COMBO, ...ZH_WORDS_3, ...ZH_BOSS_WORDS, ...ZH_ELITE_WORDS]
        : [...EN_TIER_POOLS[2], ...EN_TIER_POOLS[3], ...EN_TIER_POOLS[4], ...EN_TIER_POOLS[5]];

      // Prefer words where ALL keys (or majority of keys) belong to this row
      const pureZoneWords = allWords.filter((it) => {
        for (const ch of it.k) {
          const code = lang === 'zh' ? ZH_TO_CODE[ch] : EN_TO_CODE[ch.toUpperCase()];
          if (!code || !zoneSet.has(code)) return false;
        }
        return it.k.length >= 2;
      });
      if (pureZoneWords.length >= 6) {
        pool = pureZoneWords;
      } else {
        const heavyZoneWords = allWords.filter((it) => {
          let hits = 0;
          for (const ch of it.k) {
            const code = lang === 'zh' ? ZH_TO_CODE[ch] : EN_TO_CODE[ch.toUpperCase()];
            if (code && zoneSet.has(code)) hits += 1;
          }
          return hits >= Math.max(1, Math.ceil(it.k.length * 0.5));
        });
        pool = heavyZoneWords.length >= 6 ? heavyZoneWords : singlePool;
      }
    }
  } else {
    pool = null;
  }

  PROMPT_POOL_CACHE.set(cacheKey, pool);
  return pool;
}

function buildWeakPool(lang, difficulty, isBoss, weakEntries) {
  if (difficulty === 'starter' && !isBoss) {
    return weakEntries.map(({ code }) => {
      const k = CODE_TO_KEY[code];
      const ch = lang === 'zh' ? k.zh : k.en;
      return { d: ch, k: ch, s: ch, w: '' };
    });
  }
  const weakSet = new Set(weakEntries.map((x) => x.code));
  const baseKey = `weakbase|${lang}|${difficulty}`;
  let basePool = PROMPT_POOL_CACHE.get(baseKey);
  if (!basePool) {
    basePool = lang === 'zh'
      ? (difficulty === 'combo' ? [...ZH_COMBO, ...ZH_WORDS_3] : [...ZH_WORDS_3, ...ZH_BOSS_WORDS, ...ZH_ELITE_WORDS])
      : (difficulty === 'combo' ? [...EN_TIER_POOLS[2], ...EN_TIER_POOLS[3]] : [...EN_TIER_POOLS[3], ...EN_TIER_POOLS[4], ...EN_TIER_POOLS[5]]);
    PROMPT_POOL_CACHE.set(baseKey, basePool);
  }
  const matched = basePool.filter((it) => {
    for (const ch of it.k) {
      const code = lang === 'zh' ? ZH_TO_CODE[ch] : EN_TO_CODE[ch.toUpperCase()];
      if (code && weakSet.has(code)) return true;
    }
    return false;
  });
  return matched.length >= 6 ? matched : null;
}

/**
 * Picks a prompt with a starting key NOT in `usedFirstCodes` (Zero Prefix Collision!).
 * Supports stage-tier difficulty progression, biome-theme affinity, and short-term anti-repeat cooldown.
 * @param {'zh'|'en'} lang
 * @param {'starter'|'combo'|'word'} difficulty
 * @param {1|2|3} weight - 1=light unit, 2=medium unit, 3=heavy/ace unit or boss
 * @param {Set<string>} usedFirstCodes
 * @param {boolean} isBoss
 * @param {{ keyStats?: Record<string, any>, zone?: string, stageTier?: number, stageTheme?: string, recentKeys?: string[] }} [options]
 */
export function generateUniquePrompt(lang, difficulty, weight, usedFirstCodes, isBoss = false, options = {}) {
  const keyStats = options?.keyStats || null;
  const zone = options?.zone || 'all';
  const stageTier = Math.max(1, Number(options?.stageTier) || 1);
  const stageTheme = normalizeStageTheme(options?.stageTheme || '');
  const recentKeys = Array.isArray(options?.recentKeys) ? options.recentKeys : [];

  let weakEntries = null;
  let pool = null;

  if (zone === 'weak') {
    weakEntries = getWeakestKeyCodes(keyStats, lang, 10);
    pool = buildWeakPool(lang, difficulty, isBoss, weakEntries);
  } else if (zone && zone !== 'all') {
    pool = buildStaticPool(lang, difficulty, weight, zone, isBoss);
  }

  if (!pool) {
    const tierWeights = getStageTierWeights(difficulty, weight, isBoss, stageTier);
    const pickedTier = pickTierFromWeights(tierWeights);
    pool = getTierPool(lang, pickedTier, difficulty, weight, isBoss);
  }

  // 1. Filter out colliding first keys
  const valid = pool.filter((item) => {
    const firstCh = item.k[0];
    const code = lang === 'zh' ? ZH_TO_CODE[firstCh] : EN_TO_CODE[firstCh.toUpperCase()];
    return code && !usedFirstCodes.has(code);
  });

  const nonColliding = valid.length > 0 ? valid : pool;

  // 2. Dynamic pool-proportional hard cooldown + smooth soft-cooldown decay (shuffle-bag feel)
  let hardCoolSet = null;
  let softCoolWeights = null;
  let candidates = nonColliding;

  if (recentKeys.length > 0) {
    const maxHard = nonColliding.length <= 40
      ? Math.floor(nonColliding.length * 0.55)
      : Math.min(36, Math.floor(nonColliding.length * 0.65));
    const hardWindow = Math.min(recentKeys.length, Math.max(4, maxHard));
    const hardSlice = recentKeys.slice(-hardWindow);
    hardCoolSet = new Set(hardSlice);

    // Build recency-decayed weights for older entries beyond hardWindow (up to 60 prompts ago)
    const softEnd = recentKeys.length - hardWindow;
    if (softEnd > 0) {
      softCoolWeights = new Map();
      for (let i = 0; i < softEnd; i++) {
        // Older entries (i=0) recover toward 0.30; entries just outside hardWindow stay heavily damped (0.08)
        const freshness = softEnd > 1 ? 1 - i / (softEnd - 1) : 0;
        const mult = 0.08 + freshness * 0.22;
        softCoolWeights.set(recentKeys[i], mult);
      }
    }

    const freshCandidates = nonColliding.filter((item) => !hardCoolSet.has(getCandidateKey(item)));
    if (freshCandidates.length > 0) {
      // Secondary guard: also avoid repeating exact same keystroke sequence (homophones) within recent draws
      const rawWindow = Math.min(12, hardSlice.length);
      const recentRawKeys = new Set(hardSlice.slice(-rawWindow).map(extractRawKeysFromPromptKey));
      const distinctKeyCandidates = freshCandidates.filter((item) => !recentRawKeys.has(item.k));
      candidates = distinctKeyCandidates.length > 0 ? distinctKeyCandidates : freshCandidates;
    } else {
      // Tiny pool fallback: at least block the most recent 4 entries if possible
      const fallbackHard = new Set(recentKeys.slice(-4));
      const fallbackFresh = nonColliding.filter((item) => !fallbackHard.has(getCandidateKey(item)));
      candidates = fallbackFresh.length > 0 ? fallbackFresh : nonColliding;
    }
  }

  const focusCodes = weakEntries
    ? new Set(weakEntries.slice(0, 8).map((x) => x.code))
    : null;
  const chosen = pickWeightedItem(candidates, lang, keyStats, focusCodes, stageTheme, hardCoolSet, softCoolWeights);
  return buildPrompt(chosen.d, chosen.k, lang, chosen.s, chosen.w || '');
}

// Export word bank metadata for coverage testing
export const WORD_BANKS_FOR_TEST = {
  STAGE_THEMES,
  ZH_SINGLE,
  ZH_TONE_KEYS,
  ZH_COMBO,
  ZH_WORDS_3,
  ZH_BOSS_WORDS,
  ZH_ELITE_WORDS,
  EN_SINGLE,
  EN_SHORT,
  EN_MEDIUM,
  EN_BOSS,
  EN_ELITE,
  EN_WORD_TAGS,
};
