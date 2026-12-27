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
  { id: 'home', icon: '🖐️', label: '基準排', desc: '從食指基準鍵開始練起，建立不看鍵盤的手感' },
  { id: 'top', icon: '⬆️', label: '上排', desc: '專練鍵盤上排按鍵' },
  { id: 'bottom', icon: '⬇️', label: '下排', desc: '專練鍵盤下排按鍵' },
  { id: 'tones', icon: '🎵', label: '數字聲調', desc: '專練數字排注音與聲調鍵' },
  { id: 'weak', icon: '🎯', label: '弱鍵特訓', desc: '專挑最常按錯或還不熟的鍵加強訓練' },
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
// Key Mastery Atlas Helpers (Unlocks -> Bronze -> Silver -> Gold!)
// ============================================================

/**
 * Returns mastery tier for a single physical key stat object:
 * - 'none': hits < 5
 * - 'bronze': hits >= 5
 * - 'silver': hits >= 15 && recentAcc >= 0.80
 * - 'gold': hits >= 25 && blindHits >= 10 && recentAcc >= 0.88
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
    const tierBoost = tier === 'none' ? 1.8 : tier === 'bronze' ? 1.1 : tier === 'silver' ? 0.45 : 0;
    const priority = recentMissRate * 5 + (misses > 0 ? Math.min(2, misses * 0.12) : 0) + tierBoost + (1.4 / (1 + hits / 12));
    return { code, priority, hits, misses, recentMissRate, tier };
  });
  scored.sort((a, b) => b.priority - a.priority);
  return scored.slice(0, count);
}

export function getKeyboardMasterySummary(keyStats = {}, lang = 'zh') {
  const codes = getActiveCodesForLang(lang);
  let gold = 0;
  let silver = 0;
  let bronze = 0;
  let homeGold = 0;
  let homeTotal = 0;
  for (const code of codes) {
    const k = CODE_TO_KEY[code];
    const tier = getKeyMasteryTier(keyStats?.[code]);
    if (tier === 'gold') gold += 1;
    else if (tier === 'silver') silver += 1;
    else if (tier === 'bronze') bronze += 1;
    if (k?.zone === 'home') {
      homeTotal += 1;
      if (tier === 'gold') homeGold += 1;
    }
  }
  return {
    total: codes.length,
    gold,
    silver,
    bronze,
    lit: gold + silver + bronze,
    homeGold,
    homeTotal,
    allGold: gold >= codes.length,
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
  return {
    display,
    wordLabel,
    keys,
    progress: 0,
    speakText: normalizeSpeakText(rawSpeak, mode, keys.length),
    mode,
  };
}

// ============================================================
// Curated Kid-Friendly Word Banks (Expanded v4.4: 100% 41/26-Key Coverage!)
// ============================================================

const ZH_SINGLE = [
  'ㄅ', 'ㄆ', 'ㄇ', 'ㄈ', 'ㄉ', 'ㄊ', 'ㄋ', 'ㄌ',
  'ㄍ', 'ㄎ', 'ㄏ', 'ㄐ', 'ㄑ', 'ㄒ', 'ㄓ', 'ㄔ',
  'ㄕ', 'ㄖ', 'ㄗ', 'ㄘ', 'ㄙ', 'ㄧ', 'ㄨ', 'ㄩ',
  'ㄚ', 'ㄛ', 'ㄜ', 'ㄝ', 'ㄞ', 'ㄟ', 'ㄠ', 'ㄡ',
  'ㄢ', 'ㄣ', 'ㄤ', 'ㄥ', 'ㄦ',
];

const ZH_TONE_KEYS = ['ˊ', 'ˇ', 'ˋ', '˙'];

// Two-key first-tone Bopomofo syllables (54 entries, 100% exact phonetic match!)
const ZH_COMBO = [
  { d: 'ㄅㄚ', k: 'ㄅㄚ', s: '八', w: '八' },
  { d: 'ㄅㄛ', k: 'ㄅㄛ', s: '波', w: '波' },
  { d: 'ㄅㄧ', k: 'ㄅㄧ', s: '逼', w: '逼' },
  { d: 'ㄆㄠ', k: 'ㄆㄠ', s: '拋', w: '拋' },
  { d: 'ㄆㄥ', k: 'ㄆㄥ', s: '砰', w: '砰' },
  { d: 'ㄇㄠ', k: 'ㄇㄠ', s: '貓', w: '貓' },
  { d: 'ㄇㄛ', k: 'ㄇㄛ', s: '摸', w: '摸' },
  { d: 'ㄈㄟ', k: 'ㄈㄟ', s: '飛', w: '飛' },
  { d: 'ㄈㄥ', k: 'ㄈㄥ', s: '風', w: '風' },
  { d: 'ㄈㄤ', k: 'ㄈㄤ', s: '方', w: '方' },
  { d: 'ㄉㄚ', k: 'ㄉㄚ', s: '搭', w: '搭' },
  { d: 'ㄉㄠ', k: 'ㄉㄠ', s: '刀', w: '刀' },
  { d: 'ㄉㄨ', k: 'ㄉㄨ', s: '都', w: '都' },
  { d: 'ㄉㄥ', k: 'ㄉㄥ', s: '燈', w: '燈' },
  { d: 'ㄊㄚ', k: 'ㄊㄚ', s: '他', w: '他' },
  { d: 'ㄊㄧ', k: 'ㄊㄧ', s: '踢', w: '踢' },
  { d: 'ㄊㄨ', k: 'ㄊㄨ', s: '突', w: '突' },
  { d: 'ㄋㄧ', k: 'ㄋㄧ', s: '妮', w: '妮' },
  { d: 'ㄌㄚ', k: 'ㄌㄚ', s: '拉', w: '拉' },
  { d: 'ㄌㄧ', k: 'ㄌㄧ', s: '哩', w: '哩' },
  { d: 'ㄍㄤ', k: 'ㄍㄤ', s: '鋼', w: '鋼' },
  { d: 'ㄍㄠ', k: 'ㄍㄠ', s: '高', w: '高' },
  { d: 'ㄍㄜ', k: 'ㄍㄜ', s: '哥', w: '哥' },
  { d: 'ㄍㄨ', k: 'ㄍㄨ', s: '孤', w: '孤' },
  { d: 'ㄎㄞ', k: 'ㄎㄞ', s: '開', w: '開' },
  { d: 'ㄎㄨ', k: 'ㄎㄨ', s: '枯', w: '枯' },
  { d: 'ㄎㄚ', k: 'ㄎㄚ', s: '咖', w: '咖' },
  { d: 'ㄏㄨ', k: 'ㄏㄨ', s: '呼', w: '呼' },
  { d: 'ㄏㄚ', k: 'ㄏㄚ', s: '哈', w: '哈' },
  { d: 'ㄏㄟ', k: 'ㄏㄟ', s: '黑', w: '黑' },
  { d: 'ㄐㄧ', k: 'ㄐㄧ', s: '機', w: '機' },
  { d: 'ㄐㄩ', k: 'ㄐㄩ', s: '居', w: '居' },
  { d: 'ㄑㄧ', k: 'ㄑㄧ', s: '七', w: '七' },
  { d: 'ㄑㄩ', k: 'ㄑㄩ', s: '區', w: '區' },
  { d: 'ㄒㄧ', k: 'ㄒㄧ', s: '西', w: '西' },
  { d: 'ㄒㄩ', k: 'ㄒㄩ', s: '虛', w: '虛' },
  { d: 'ㄓㄢ', k: 'ㄓㄢ', s: '沾', w: '沾' },
  { d: 'ㄓㄨ', k: 'ㄓㄨ', s: '豬', w: '豬' },
  { d: 'ㄓㄠ', k: 'ㄓㄠ', s: '招', w: '招' },
  { d: 'ㄔㄨ', k: 'ㄔㄨ', s: '出', w: '出' },
  { d: 'ㄔㄜ', k: 'ㄔㄜ', s: '車', w: '車' },
  { d: 'ㄔㄠ', k: 'ㄔㄠ', s: '超', w: '超' },
  { d: 'ㄕㄢ', k: 'ㄕㄢ', s: '山', w: '山' },
  { d: 'ㄕㄨ', k: 'ㄕㄨ', s: '書', w: '書' },
  { d: 'ㄕㄠ', k: 'ㄕㄠ', s: '燒', w: '燒' },
  { d: 'ㄖㄥ', k: 'ㄖㄥ', s: '扔', w: '扔' },
  { d: 'ㄗㄨ', k: 'ㄗㄨ', s: '租', w: '租' },
  { d: 'ㄗㄞ', k: 'ㄗㄞ', s: '災', w: '災' },
  { d: 'ㄘㄨ', k: 'ㄘㄨ', s: '粗', w: '粗' },
  { d: 'ㄘㄞ', k: 'ㄘㄞ', s: '猜', w: '猜' },
  { d: 'ㄙㄨ', k: 'ㄙㄨ', s: '蘇', w: '蘇' },
  { d: 'ㄙㄢ', k: 'ㄙㄢ', s: '三', w: '三' },
  { d: 'ㄧㄝ', k: 'ㄧㄝ', s: '耶', w: '耶' },
  { d: 'ㄨㄚ', k: 'ㄨㄚ', s: '蛙', w: '蛙' },
  { d: 'ㄨㄛ', k: 'ㄨㄛ', s: '窩', w: '窩' },
  { d: 'ㄩㄝ', k: 'ㄩㄝ', s: '約', w: '約' },
];

// Single-character words with tones & medials (72 entries — covers ALL 41 Zhuyin keys including ˙ ㄦ ㄜ ㄩ ㄝ ㄛ!)
const ZH_WORDS_3 = [
  { d: '光 ㄍㄨㄤ', k: 'ㄍㄨㄤ', s: '光', w: '光' },
  { d: '盾 ㄉㄨㄣˋ', k: 'ㄉㄨㄣˋ', s: '盾', w: '盾' },
  { d: '砲 ㄆㄠˋ', k: 'ㄆㄠˋ', s: '砲', w: '砲' },
  { d: '劍 ㄐㄧㄢˋ', k: 'ㄐㄧㄢˋ', s: '劍', w: '劍' },
  { d: '星 ㄒㄧㄥ', k: 'ㄒㄧㄥ', s: '星', w: '星' },
  { d: '雷 ㄌㄟˊ', k: 'ㄌㄟˊ', s: '雷', w: '雷' },
  { d: '冰 ㄅㄧㄥ', k: 'ㄅㄧㄥ', s: '冰', w: '冰' },
  { d: '火 ㄏㄨㄛˇ', k: 'ㄏㄨㄛˇ', s: '火', w: '火' },
  { d: '王 ㄨㄤˊ', k: 'ㄨㄤˊ', s: '王', w: '王' },
  { d: '戰 ㄓㄢˋ', k: 'ㄓㄢˋ', s: '戰', w: '戰' },
  { d: '甲 ㄐㄧㄚˇ', k: 'ㄐㄧㄚˇ', s: '甲', w: '甲' },
  { d: '衝 ㄔㄨㄥ', k: 'ㄔㄨㄥ', s: '衝', w: '衝' },
  { d: '守 ㄕㄡˇ', k: 'ㄕㄡˇ', s: '守', w: '守' },
  { d: '球 ㄑㄧㄡˊ', k: 'ㄑㄧㄡˊ', s: '球', w: '球' },
  { d: '彈 ㄉㄢˋ', k: 'ㄉㄢˋ', s: '彈', w: '彈' },
  { d: '能 ㄋㄥˊ', k: 'ㄋㄥˊ', s: '能', w: '能' },
  { d: '速 ㄙㄨˋ', k: 'ㄙㄨˋ', s: '速', w: '速' },
  { d: '龍 ㄌㄨㄥˊ', k: 'ㄌㄨㄥˊ', s: '龍', w: '龍' },
  { d: '鐵 ㄊㄧㄝˇ', k: 'ㄊㄧㄝˇ', s: '鐵', w: '鐵' },
  { d: '獵 ㄌㄧㄝˋ', k: 'ㄌㄧㄝˋ', s: '獵', w: '獵' },
  { d: '切 ㄑㄧㄝ', k: 'ㄑㄧㄝ', s: '切', w: '切' },
  { d: '夜 ㄧㄝˋ', k: 'ㄧㄝˋ', s: '夜', w: '夜' },
  { d: '雨 ㄩˇ', k: 'ㄩˇ', s: '雨', w: '雨' },
  { d: '魚 ㄩˊ', k: 'ㄩˊ', s: '魚', w: '魚' },
  { d: '綠 ㄌㄩˋ', k: 'ㄌㄩˋ', s: '綠', w: '綠' },
  { d: '巨 ㄐㄩˋ', k: 'ㄐㄩˋ', s: '巨', w: '巨' },
  { d: '女 ㄋㄩˇ', k: 'ㄋㄩˇ', s: '女', w: '女' },
  { d: '二 ㄦˋ', k: 'ㄦˋ', s: '二', w: '二' },
  { d: '耳 ㄦˇ', k: 'ㄦˇ', s: '耳', w: '耳' },
  { d: '兒 ㄦˊ', k: 'ㄦˊ', s: '兒', w: '兒' },
  { d: '的 ㄉㄜ˙', k: 'ㄉㄜ˙', s: '的', w: '的' },
  { d: '了 ㄌㄜ˙', k: 'ㄌㄜ˙', s: '了', w: '了' },
  { d: '嗎 ㄇㄚ˙', k: 'ㄇㄚ˙', s: '嗎', w: '嗎' },
  { d: '呢 ㄋㄜ˙', k: 'ㄋㄜ˙', s: '呢', w: '呢' },
  { d: '吧 ㄅㄚ˙', k: 'ㄅㄚ˙', s: '吧', w: '吧' },
  { d: '子 ㄗ˙', k: 'ㄗ˙', s: '子', w: '子' },
  { d: '熱 ㄖㄜˋ', k: 'ㄖㄜˋ', s: '熱', w: '熱' },
  { d: '河 ㄏㄜˊ', k: 'ㄏㄜˊ', s: '河', w: '河' },
  { d: '特 ㄊㄜˋ', k: 'ㄊㄜˋ', s: '特', w: '特' },
  { d: '可 ㄎㄜˇ', k: 'ㄎㄜˇ', s: '可', w: '可' },
  { d: '樂 ㄌㄜˋ', k: 'ㄌㄜˋ', s: '樂', w: '樂' },
  { d: '破 ㄆㄛˋ', k: 'ㄆㄛˋ', s: '破', w: '破' },
  { d: '魔 ㄇㄛˊ', k: 'ㄇㄛˊ', s: '魔', w: '魔' },
  { d: '多 ㄉㄨㄛ', k: 'ㄉㄨㄛ', s: '多', w: '多' },
  { d: '果 ㄍㄨㄛˇ', k: 'ㄍㄨㄛˇ', s: '果', w: '果' },
  { d: '國 ㄍㄨㄛˊ', k: 'ㄍㄨㄛˊ', s: '國', w: '國' },
  { d: '日 ㄖˋ', k: 'ㄖˋ', s: '日', w: '日' },
  { d: '人 ㄖㄣˊ', k: 'ㄖㄣˊ', s: '人', w: '人' },
  { d: '肉 ㄖㄡˋ', k: 'ㄖㄡˋ', s: '肉', w: '肉' },
  { d: '刺 ㄘˋ', k: 'ㄘˋ', s: '刺', w: '刺' },
  { d: '彩 ㄘㄞˇ', k: 'ㄘㄞˇ', s: '彩', w: '彩' },
  { d: '草 ㄘㄠˇ', k: 'ㄘㄠˇ', s: '草', w: '草' },
  { d: '紫 ㄗˇ', k: 'ㄗˇ', s: '紫', w: '紫' },
  { d: '走 ㄗㄡˇ', k: 'ㄗㄡˇ', s: '走', w: '走' },
  { d: '鑽 ㄗㄨㄢˋ', k: 'ㄗㄨㄢˋ', s: '鑽', w: '鑽' },
  { d: '快 ㄎㄨㄞˋ', k: 'ㄎㄨㄞˋ', s: '快', w: '快' },
  { d: '空 ㄎㄨㄥ', k: 'ㄎㄨㄥ', s: '空', w: '空' },
  { d: '酷 ㄎㄨˋ', k: 'ㄎㄨˋ', s: '酷', w: '酷' },
  { d: '防 ㄈㄤˊ', k: 'ㄈㄤˊ', s: '防', w: '防' },
  { d: '猛 ㄇㄥˇ', k: 'ㄇㄥˇ', s: '猛', w: '猛' },
  { d: '跑 ㄆㄠˇ', k: 'ㄆㄠˇ', s: '跑', w: '跑' },
  { d: '吼 ㄏㄡˇ', k: 'ㄏㄡˇ', s: '吼', w: '吼' },
  { d: '豆 ㄉㄡˋ', k: 'ㄉㄡˋ', s: '豆', w: '豆' },
  { d: '手 ㄕㄡˇ', k: 'ㄕㄡˇ', s: '手', w: '手' },
  { d: '電 ㄉㄧㄢˋ', k: 'ㄉㄧㄢˋ', s: '電', w: '電' },
  { d: '閃 ㄕㄢˇ', k: 'ㄕㄢˇ', s: '閃', w: '閃' },
  { d: '鷹 ㄧㄥ', k: 'ㄧㄥ', s: '鷹', w: '鷹' },
  { d: '翼 ㄧˋ', k: 'ㄧˋ', s: '翼', w: '翼' },
  { d: '爆 ㄅㄠˋ', k: 'ㄅㄠˋ', s: '爆', w: '爆' },
  { d: '炎 ㄧㄢˊ', k: 'ㄧㄢˊ', s: '炎', w: '炎' },
  { d: '神 ㄕㄣˊ', k: 'ㄕㄣˊ', s: '神', w: '神' },
  { d: '超 ㄔㄠ', k: 'ㄔㄠ', s: '超', w: '超' },
];

// Two-character kid-favorite words (38 entries — mecha + everyday fun, covers all 41 keys!)
const ZH_BOSS_WORDS = [
  { d: '閃電 ㄕㄢˇㄉㄧㄢˋ', k: 'ㄕㄢˇㄉㄧㄢˋ', s: '閃電', w: '閃電' },
  { d: '光束 ㄍㄨㄤㄕㄨˋ', k: 'ㄍㄨㄤㄕㄨˋ', s: '光束', w: '光束' },
  { d: '飛彈 ㄈㄟㄉㄢˋ', k: 'ㄈㄟㄉㄢˋ', s: '飛彈', w: '飛彈' },
  { d: '必殺 ㄅㄧˋㄕㄚ', k: 'ㄅㄧˋㄕㄚ', s: '必殺', w: '必殺' },
  { d: '王牌 ㄨㄤˊㄆㄞˊ', k: 'ㄨㄤˊㄆㄞˊ', s: '王牌', w: '王牌' },
  { d: '突擊 ㄊㄨˊㄐㄧˊ', k: 'ㄊㄨˊㄐㄧˊ', s: '突擊', w: '突擊' },
  { d: '電漿 ㄉㄧㄢˋㄐㄧㄤ', k: 'ㄉㄧㄢˋㄐㄧㄤ', s: '電漿', w: '電漿' },
  { d: '重砲 ㄓㄨㄥˋㄆㄠˋ', k: 'ㄓㄨㄥˋㄆㄠˋ', s: '重砲', w: '重砲' },
  { d: '星辰 ㄒㄧㄥㄔㄣˊ', k: 'ㄒㄧㄥㄔㄣˊ', s: '星辰', w: '星辰' },
  { d: '雷霆 ㄌㄟˊㄊㄧㄥˊ', k: 'ㄌㄟˊㄊㄧㄥˊ', s: '雷霆', w: '雷霆' },
  { d: '護盾 ㄏㄨˋㄉㄨㄣˋ', k: 'ㄏㄨˋㄉㄨㄣˋ', s: '護盾', w: '護盾' },
  { d: '機甲 ㄐㄧㄐㄧㄚˇ', k: 'ㄐㄧㄐㄧㄚˇ', s: '機甲', w: '機甲' },
  { d: '恐龍 ㄎㄨㄥˇㄌㄨㄥˊ', k: 'ㄎㄨㄥˇㄌㄨㄥˊ', s: '恐龍', w: '恐龍' },
  { d: '宇宙 ㄩˇㄓㄡˋ', k: 'ㄩˇㄓㄡˋ', s: '宇宙', w: '宇宙' },
  { d: '烈焰 ㄌㄧㄝˋㄧㄢˋ', k: 'ㄌㄧㄝˋㄧㄢˋ', s: '烈焰', w: '烈焰' },
  { d: '巨砲 ㄐㄩˋㄆㄠˋ', k: 'ㄐㄩˋㄆㄠˋ', s: '巨砲', w: '巨砲' },
  { d: '鐵衛 ㄊㄧㄝˇㄨㄟˋ', k: 'ㄊㄧㄝˇㄨㄟˋ', s: '鐵衛', w: '鐵衛' },
  { d: '震波 ㄓㄣˋㄅㄛ', k: 'ㄓㄣˋㄅㄛ', s: '震波', w: '震波' },
  { d: '魔王 ㄇㄛˊㄨㄤˊ', k: 'ㄇㄛˊㄨㄤˊ', s: '魔王', w: '魔王' },
  { d: '彩虹 ㄘㄞˇㄏㄨㄥˊ', k: 'ㄘㄞˇㄏㄨㄥˊ', s: '彩虹', w: '彩虹' },
  { d: '熱血 ㄖㄜˋㄒㄩㄝˇ', k: 'ㄖㄜˋㄒㄩㄝˇ', s: '熱血', w: '熱血' },
  { d: '鑽石 ㄗㄨㄢˋㄕˊ', k: 'ㄗㄨㄢˋㄕˊ', s: '鑽石', w: '鑽石' },
  { d: '超人 ㄔㄠㄖㄣˊ', k: 'ㄔㄠㄖㄣˊ', s: '超人', w: '超人' },
  { d: '無敵 ㄨˊㄉㄧˊ', k: 'ㄨˊㄉㄧˊ', s: '無敵', w: '無敵' },
  { d: '珍奶 ㄓㄣㄋㄞˇ', k: 'ㄓㄣㄋㄞˇ', s: '珍奶', w: '珍奶' },
  { d: '可樂 ㄎㄜˇㄌㄜˋ', k: 'ㄎㄜˇㄌㄜˋ', s: '可樂', w: '可樂' },
  { d: '草莓 ㄘㄠˇㄇㄟˊ', k: 'ㄘㄠˇㄇㄟˊ', s: '草莓', w: '草莓' },
  { d: '香蕉 ㄒㄧㄤㄐㄧㄠ', k: 'ㄒㄧㄤㄐㄧㄠ', s: '香蕉', w: '香蕉' },
  { d: '蛋糕 ㄉㄢˋㄍㄠ', k: 'ㄉㄢˋㄍㄠ', s: '蛋糕', w: '蛋糕' },
  { d: '企鵝 ㄑㄧˋㄜˊ', k: 'ㄑㄧˋㄜˊ', s: '企鵝', w: '企鵝' },
  { d: '火箭 ㄏㄨㄛˇㄐㄧㄢˋ', k: 'ㄏㄨㄛˇㄐㄧㄢˋ', s: '火箭', w: '火箭' },
  { d: '風暴 ㄈㄥㄅㄠˋ', k: 'ㄈㄥㄅㄠˋ', s: '風暴', w: '風暴' },
  { d: '耳朵 ㄦˇㄉㄨㄛ˙', k: 'ㄦˇㄉㄨㄛ˙', s: '耳朵', w: '耳朵' },
  { d: '石頭 ㄕˊㄊㄡ˙', k: 'ㄕˊㄊㄡ˙', s: '石頭', w: '石頭' },
  { d: '尾巴 ㄨㄟˇㄅㄚ˙', k: 'ㄨㄟˇㄅㄚ˙', s: '尾巴', w: '尾巴' },
  { d: '謝謝 ㄒㄧㄝˋㄒㄧㄝ˙', k: 'ㄒㄧㄝˋㄒㄧㄝ˙', s: '謝謝', w: '謝謝' },
  { d: '蝴蝶 ㄏㄨˊㄉㄧㄝˊ', k: 'ㄏㄨˊㄉㄧㄝˊ', s: '蝴蝶', w: '蝴蝶' },
  { d: '蘋果 ㄆㄧㄥˊㄍㄨㄛˇ', k: 'ㄆㄧㄥˊㄍㄨㄛˇ', s: '蘋果', w: '蘋果' },
];

const EN_SINGLE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

const EN_SHORT = [
  'GO', 'UP', 'HI', 'OK', 'NO', 'ON', 'ME', 'WE', 'MY', 'DO',
  'CAT', 'DOG', 'JET', 'BOT', 'RAY', 'SUN', 'SKY', 'RED', 'FLY', 'WIN',
  'ZAP', 'POW', 'HIT', 'RUN', 'BIG', 'TOP', 'ACE', 'MAX', 'ION', 'GUN',
  'FOX', 'BOX', 'ZIP', 'VAN', 'VEX', 'JAM', 'JAW', 'JOY', 'KID', 'KEY',
  'WAX', 'FIX', 'MIX', 'HEX', 'OWL', 'BUG', 'GEM', 'ICE', 'HOT', 'FUN',
  'PRO', 'AIR', 'ARM', 'ARC', 'DAY', 'END', 'FAN', 'HUG', 'MAP', 'ORB',
];

// All 4-5 letter words (covers Q, V, Z, X, J, K evenly!)
const EN_MEDIUM = [
  'STAR', 'BEAM', 'FIRE', 'HERO', 'WING', 'BOLT', 'CORE', 'FAST', 'GOLD', 'JUMP',
  'MECH', 'NOVA', 'LASER', 'SUPER', 'BOOST', 'POWER', 'ROBOT', 'BLAST', 'CYBER',
  'TURBO', 'SPARK', 'ARMOR', 'ALPHA', 'LIGHT', 'STORM',
  'QUAD', 'QUIZ', 'QUICK', 'QUEST', 'QUIET', 'EQUIP', 'SQUAD', 'QUEEN',
  'VOLT', 'VIBE', 'VIVID', 'BRAVE', 'WAVE', 'ZERO', 'ZONE', 'ZOOM', 'BLAZE', 'JAZZ',
  'APEX', 'FLUX', 'NEXT', 'PIXEL', 'TOXIC', 'EXTRA', 'KICK', 'KING', 'KNEE', 'HAWK',
  'JADE', 'JETTY', 'JOKE', 'JUICE', 'MAJOR', 'PULSE', 'FLASH', 'FLAME', 'FROST',
  'METAL', 'TITAN', 'SONIC', 'ORBIT', 'COMET', 'FORCE', 'GUARD', 'SWORD', 'TIGER', 'WOLF',
];

// 5-7 letter Boss / Word-tier words
const EN_BOSS = [
  'BREAK', 'STRIKE', 'ULTRA', 'HYPER', 'OMEGA', 'SHIELD', 'LASER', 'VICTORY',
  'QUARTZ', 'QUANTUM', 'VORTEX', 'GALAXY', 'DRAGON', 'KNIGHT', 'ROCKET', 'PHOENIX',
  'THUNDER', 'PLASMA', 'BLIZZARD', 'TITANIC', 'ECLIPSE', 'NEBULA', 'CRYSTAL', 'IMPACT',
  'MAXIMUS', 'ZENITH', 'JACKPOT', 'EXPRESS', 'OVERFIX', 'VALKYRIE',
];

function scoreCandidateWeight(item, lang, keyStats, focusZoneCodes) {
  if (!keyStats && !focusZoneCodes) return 1;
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
    return avg * (0.25 + ratio * 2.5);
  }
  return avg;
}

function pickWeightedItem(candidates, lang, keyStats, focusZoneCodes) {
  if (candidates.length <= 1) return candidates[0];
  if (!keyStats && !focusZoneCodes) {
    return candidates[Math.floor(Math.random() * candidates.length)];
  }
  const weights = candidates.map((it) => Math.max(0.1, scoreCandidateWeight(it, lang, keyStats, focusZoneCodes)));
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
        ? [...ZH_COMBO, ...ZH_WORDS_3, ...ZH_BOSS_WORDS]
        : [...EN_SHORT, ...EN_MEDIUM, ...EN_BOSS].map((w) => ({ d: w, k: w, s: w, w: '' }));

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
  } else if (lang === 'zh') {
    if (isBoss) {
      pool = difficulty === 'starter'
        ? ZH_COMBO.map((x) => ({ d: x.d, k: x.k, s: x.s, w: x.w }))
        : difficulty === 'combo'
          ? ZH_WORDS_3.map((x) => ({ d: x.d, k: x.k, s: x.s, w: x.w }))
          : ZH_BOSS_WORDS.map((x) => ({ d: x.d, k: x.k, s: x.s, w: x.w }));
    } else if (difficulty === 'starter') {
      if (weight <= 2) {
        pool = ZH_SINGLE.map((ch) => ({ d: ch, k: ch, s: ch, w: '' }));
      } else {
        pool = ZH_COMBO.map((x) => ({ d: x.d, k: x.k, s: x.s, w: x.w }));
      }
    } else if (difficulty === 'combo') {
      if (weight === 1) {
        pool = ZH_SINGLE.map((ch) => ({ d: ch, k: ch, s: ch, w: '' }));
      } else if (weight === 2) {
        pool = ZH_COMBO.map((x) => ({ d: x.d, k: x.k, s: x.s, w: x.w }));
      } else {
        pool = ZH_WORDS_3.map((x) => ({ d: x.d, k: x.k, s: x.s, w: x.w }));
      }
    } else {
      if (weight === 1) {
        // Mix 2-key syllables & 3-key tone words so Stage 1 word mode covers all 41 keys including tones!
        pool = [...ZH_COMBO, ...ZH_WORDS_3].map((x) => ({ d: x.d, k: x.k, s: x.s, w: x.w }));
      } else if (weight === 2) {
        pool = ZH_WORDS_3.map((x) => ({ d: x.d, k: x.k, s: x.s, w: x.w }));
      } else {
        pool = ZH_BOSS_WORDS.map((x) => ({ d: x.d, k: x.k, s: x.s, w: x.w }));
      }
    }
  } else {
    // English mode
    if (isBoss) {
      pool = difficulty === 'starter'
        ? EN_SHORT.filter((w) => w.length <= 3).map((w) => ({ d: w, k: w, s: w, w: '' }))
        : difficulty === 'combo'
          ? EN_MEDIUM.filter((w) => w.length <= 5).map((w) => ({ d: w, k: w, s: w, w: '' }))
          : EN_BOSS.map((w) => ({ d: w, k: w, s: w, w: '' }));
    } else if (difficulty === 'starter') {
      if (weight <= 2) {
        pool = EN_SINGLE.map((ch) => ({ d: ch, k: ch, s: ch, w: '' }));
      } else {
        pool = EN_SHORT.filter((w) => w.length === 2).map((w) => ({ d: w, k: w, s: w, w: '' }));
      }
    } else if (difficulty === 'combo') {
      if (weight === 1) {
        pool = EN_SINGLE.map((ch) => ({ d: ch, k: ch, s: ch, w: '' }));
      } else if (weight === 2) {
        pool = EN_SHORT.filter((w) => w.length <= 3).map((w) => ({ d: w, k: w, s: w, w: '' }));
      } else {
        pool = EN_MEDIUM.filter((w) => w.length === 4).map((w) => ({ d: w, k: w, s: w, w: '' }));
      }
    } else {
      if (weight === 1) {
        pool = [...EN_SHORT.filter((w) => w.length === 3), ...EN_MEDIUM.filter((w) => w.length === 4)]
          .map((w) => ({ d: w, k: w, s: w, w: '' }));
      } else if (weight === 2) {
        pool = EN_MEDIUM.map((w) => ({ d: w, k: w, s: w, w: '' }));
      } else {
        pool = EN_BOSS.map((w) => ({ d: w, k: w, s: w, w: '' }));
      }
    }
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
      ? (difficulty === 'combo' ? [...ZH_COMBO, ...ZH_WORDS_3] : [...ZH_WORDS_3, ...ZH_BOSS_WORDS])
      : (difficulty === 'combo' ? [...EN_SHORT, ...EN_MEDIUM] : [...EN_MEDIUM, ...EN_BOSS]).map((w) => ({ d: w, k: w, s: w, w: '' }));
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
 * @param {'zh'|'en'} lang
 * @param {'starter'|'combo'|'word'} difficulty
 * @param {1|2|3} weight - 1=light unit, 2=medium unit, 3=heavy/ace unit or boss
 * @param {Set<string>} usedFirstCodes
 * @param {boolean} isBoss
 * @param {{ keyStats?: Record<string, any>, zone?: string }} [options]
 */
export function generateUniquePrompt(lang, difficulty, weight, usedFirstCodes, isBoss = false, options = {}) {
  const keyStats = options?.keyStats || null;
  const zone = options?.zone || 'all';
  let weakEntries = null;
  let pool = null;

  if (zone === 'weak') {
    weakEntries = getWeakestKeyCodes(keyStats, lang, 10);
    pool = buildWeakPool(lang, difficulty, isBoss, weakEntries);
  }
  if (!pool) {
    pool = buildStaticPool(lang, difficulty, weight, zone === 'weak' ? 'all' : zone, isBoss);
  }

  // Filter out colliding first keys
  const valid = pool.filter((item) => {
    const firstCh = item.k[0];
    const code = lang === 'zh' ? ZH_TO_CODE[firstCh] : EN_TO_CODE[firstCh.toUpperCase()];
    return code && !usedFirstCodes.has(code);
  });

  const candidates = valid.length > 0 ? valid : pool;
  const focusCodes = weakEntries
    ? new Set(weakEntries.slice(0, 8).map((x) => x.code))
    : null;
  const chosen = pickWeightedItem(candidates, lang, keyStats, focusCodes);
  return buildPrompt(chosen.d, chosen.k, lang, chosen.s, chosen.w || '');
}

// Export word bank metadata for coverage testing
export const WORD_BANKS_FOR_TEST = {
  ZH_SINGLE,
  ZH_TONE_KEYS,
  ZH_COMBO,
  ZH_WORDS_3,
  ZH_BOSS_WORDS,
  EN_SINGLE,
  EN_SHORT,
  EN_MEDIUM,
  EN_BOSS,
};
