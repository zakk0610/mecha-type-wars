// Taiwan Standard Daqian Bopomofo + QWERTY Physical Key Map
// Uses KeyboardEvent.code so kids NEVER need to switch OS IME or worry about CapsLock!

export const KEYBOARD_ROWS = [
  [
    { code: 'Digit1', en: '1', zh: 'ㄅ', finger: 'lp' },
    { code: 'Digit2', en: '2', zh: 'ㄉ', finger: 'lr' },
    { code: 'Digit3', en: '3', zh: 'ˇ', finger: 'lm', isTone: true },
    { code: 'Digit4', en: '4', zh: 'ˋ', finger: 'li', isTone: true },
    { code: 'Digit5', en: '5', zh: 'ㄓ', finger: 'li' },
    { code: 'Digit6', en: '6', zh: 'ˊ', finger: 'ri', isTone: true },
    { code: 'Digit7', en: '7', zh: '˙', finger: 'ri', isTone: true },
    { code: 'Digit8', en: '8', zh: 'ㄚ', finger: 'rm' },
    { code: 'Digit9', en: '9', zh: 'ㄞ', finger: 'rr' },
    { code: 'Digit0', en: '0', zh: 'ㄢ', finger: 'rp' },
    { code: 'Minus', en: '-', zh: 'ㄦ', finger: 'rp' },
  ],
  [
    { code: 'KeyQ', en: 'Q', zh: 'ㄆ', finger: 'lp' },
    { code: 'KeyW', en: 'W', zh: 'ㄊ', finger: 'lr' },
    { code: 'KeyE', en: 'E', zh: 'ㄍ', finger: 'lm' },
    { code: 'KeyR', en: 'R', zh: 'ㄐ', finger: 'li' },
    { code: 'KeyT', en: 'T', zh: 'ㄔ', finger: 'li' },
    { code: 'KeyY', en: 'Y', zh: 'ㄗ', finger: 'ri' },
    { code: 'KeyU', en: 'U', zh: 'ㄧ', finger: 'ri' },
    { code: 'KeyI', en: 'I', zh: 'ㄛ', finger: 'rm' },
    { code: 'KeyO', en: 'O', zh: 'ㄟ', finger: 'rr' },
    { code: 'KeyP', en: 'P', zh: 'ㄣ', finger: 'rp' },
  ],
  [
    { code: 'KeyA', en: 'A', zh: 'ㄇ', finger: 'lp' },
    { code: 'KeyS', en: 'S', zh: 'ㄋ', finger: 'lr' },
    { code: 'KeyD', en: 'D', zh: 'ㄎ', finger: 'lm' },
    { code: 'KeyF', en: 'F', zh: 'ㄑ', finger: 'li', home: true },
    { code: 'KeyG', en: 'G', zh: 'ㄕ', finger: 'li' },
    { code: 'KeyH', en: 'H', zh: 'ㄘ', finger: 'ri' },
    { code: 'KeyJ', en: 'J', zh: 'ㄨ', finger: 'ri', home: true },
    { code: 'KeyK', en: 'K', zh: 'ㄜ', finger: 'rm' },
    { code: 'KeyL', en: 'L', zh: 'ㄠ', finger: 'rr' },
    { code: 'Semicolon', en: ';', zh: 'ㄤ', finger: 'rp' },
  ],
  [
    { code: 'KeyZ', en: 'Z', zh: 'ㄈ', finger: 'lp' },
    { code: 'KeyX', en: 'X', zh: 'ㄌ', finger: 'lr' },
    { code: 'KeyC', en: 'C', zh: 'ㄏ', finger: 'lm' },
    { code: 'KeyV', en: 'V', zh: 'ㄒ', finger: 'li' },
    { code: 'KeyB', en: 'B', zh: 'ㄖ', finger: 'li' },
    { code: 'KeyN', en: 'N', zh: 'ㄙ', finger: 'ri' },
    { code: 'KeyM', en: 'M', zh: 'ㄩ', finger: 'ri' },
    { code: 'Comma', en: ',', zh: 'ㄝ', finger: 'rm' },
    { code: 'Period', en: '.', zh: 'ㄡ', finger: 'rr' },
    { code: 'Slash', en: '/', zh: 'ㄥ', finger: 'rp' },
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

function normalizeSpeakText(rawSpeak, mode, keyCount) {
  const trimmed = String(rawSpeak ?? '').trim();
  if (!trimmed) return '';
  if (mode === 'en') {
    if (keyCount <= 1 || /^[a-zA-Z]$/.test(trimmed)) return '';
    const lower = trimmed.toLowerCase();
    return lower === 'ok' ? 'okay' : lower;
  }
  return trimmed;
}

// Convert a Bopomofo string (e.g. 'ㄍㄤ') or English string (e.g. 'CAT') to key objects
export function buildPrompt(display, rawKeys, mode, speakText) {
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
    keys,
    progress: 0,
    speakText: normalizeSpeakText(rawSpeak, mode, keys.length),
    mode,
  };
}

// ============================================================
// Curated Kid-Friendly Word Banks (3 Tiers × 2 Languages)
// ============================================================

const ZH_SINGLE = [
  'ㄅ', 'ㄆ', 'ㄇ', 'ㄈ', 'ㄉ', 'ㄊ', 'ㄋ', 'ㄌ',
  'ㄍ', 'ㄎ', 'ㄏ', 'ㄐ', 'ㄑ', 'ㄒ', 'ㄓ', 'ㄔ',
  'ㄕ', 'ㄖ', 'ㄗ', 'ㄘ', 'ㄙ', 'ㄧ', 'ㄨ', 'ㄩ',
  'ㄚ', 'ㄛ', 'ㄜ', 'ㄝ', 'ㄞ', 'ㄟ', 'ㄠ', 'ㄡ',
  'ㄢ', 'ㄣ', 'ㄤ', 'ㄥ', 'ㄦ',
];

const ZH_COMBO = [
  { d: 'ㄅㄚ', k: 'ㄅㄚ', s: '八' },
  { d: 'ㄆㄠ', k: 'ㄆㄠ', s: '泡' },
  { d: 'ㄇㄠ', k: 'ㄇㄠ', s: '貓' },
  { d: 'ㄈㄟ', k: 'ㄈㄟ', s: '飛' },
  { d: 'ㄉㄚ', k: 'ㄉㄚ', s: '大' },
  { d: 'ㄊㄚ', k: 'ㄊㄚ', s: '塔' },
  { d: 'ㄋㄧ', k: 'ㄋㄧ', s: '你' },
  { d: 'ㄌㄨ', k: 'ㄌㄨ', s: '路' },
  { d: 'ㄍㄤ', k: 'ㄍㄤ', s: '鋼' },
  { d: 'ㄎㄞ', k: 'ㄎㄞ', s: '開' },
  { d: 'ㄏㄨ', k: 'ㄏㄨ', s: '護' },
  { d: 'ㄐㄧ', k: 'ㄐㄧ', s: '機' },
  { d: 'ㄑㄧ', k: 'ㄑㄧ', s: '氣' },
  { d: 'ㄒㄧ', k: 'ㄒㄧ', s: '星' },
  { d: 'ㄓㄢ', k: 'ㄓㄢ', s: '戰' },
  { d: 'ㄔㄨ', k: 'ㄔㄨ', s: '出' },
  { d: 'ㄕㄜ', k: 'ㄕㄜ', s: '射' },
  { d: 'ㄖㄜ', k: 'ㄖㄜ', s: '熱' },
  { d: 'ㄗㄨ', k: 'ㄗㄨ', s: '組' },
  { d: 'ㄘㄨ', k: 'ㄘㄨ', s: '衝' },
  { d: 'ㄙㄨ', k: 'ㄙㄨ', s: '速' },
  { d: 'ㄉㄠ', k: 'ㄉㄠ', s: '刀' },
  { d: 'ㄆㄥ', k: 'ㄆㄥ', s: '碰' },
  { d: 'ㄍㄨ', k: 'ㄍㄨ', s: '光' },
];

const ZH_WORDS_3 = [
  { d: '光 ㄍㄨㄤ', k: 'ㄍㄨㄤ', s: '光' },
  { d: '盾 ㄉㄨㄣˋ', k: 'ㄉㄨㄣˋ', s: '盾' },
  { d: '砲 ㄆㄠˋ', k: 'ㄆㄠˋ', s: '砲' },
  { d: '劍 ㄐㄧㄢˋ', k: 'ㄐㄧㄢˋ', s: '劍' },
  { d: '飛 ㄈㄟ', k: 'ㄈㄟ', s: '飛' },
  { d: '星 ㄒㄧㄥ', k: 'ㄒㄧㄥ', s: '星' },
  { d: '雷 ㄌㄟˊ', k: 'ㄌㄟˊ', s: '雷' },
  { d: '冰 ㄅㄧㄥ', k: 'ㄅㄧㄥ', s: '冰' },
  { d: '火 ㄏㄨㄛˇ', k: 'ㄏㄨㄛˇ', s: '火' },
  { d: '王 ㄨㄤˊ', k: 'ㄨㄤˊ', s: '王' },
  { d: '戰 ㄓㄢˋ', k: 'ㄓㄢˋ', s: '戰' },
  { d: '甲 ㄐㄧㄚˇ', k: 'ㄐㄧㄚˇ', s: '甲' },
  { d: '衝 ㄔㄨㄥ', k: 'ㄔㄨㄥ', s: '衝' },
  { d: '守 ㄕㄡˇ', k: 'ㄕㄡˇ', s: '守' },
  { d: '球 ㄑㄧㄡˊ', k: 'ㄑㄧㄡˊ', s: '球' },
  { d: '機 ㄐㄧ', k: 'ㄐㄧ', s: '機' },
  { d: '彈 ㄉㄢˋ', k: 'ㄉㄢˋ', s: '彈' },
  { d: '能 ㄋㄥˊ', k: 'ㄋㄥˊ', s: '能' },
  { d: '速 ㄙㄨˋ', k: 'ㄙㄨˋ', s: '速' },
  { d: '龍 ㄌㄨㄥˊ', k: 'ㄌㄨㄥˊ', s: '龍' },
];

const ZH_BOSS_WORDS = [
  { d: '破盾 ㄆㄛˋㄉㄨㄣˋ', k: 'ㄆㄛˋㄉㄨㄣˋ', s: '破盾' },
  { d: '光束 ㄍㄨㄤㄕㄨˋ', k: 'ㄍㄨㄤㄕㄨˋ', s: '光束' },
  { d: '飛彈 ㄈㄟㄉㄢˋ', k: 'ㄈㄟㄉㄢˋ', s: '飛彈' },
  { d: '必殺 ㄅㄧˋㄕㄚ', k: 'ㄅㄧˋㄕㄚ', s: '必殺' },
  { d: '王牌 ㄨㄤˊㄆㄞˊ', k: 'ㄨㄤˊㄆㄞˊ', s: '王牌' },
  { d: '突擊 ㄊㄨˊㄐㄧˊ', k: 'ㄊㄨˊㄐㄧˊ', s: '突擊' },
  { d: '電漿 ㄉㄧㄢˋㄐㄧㄤ', k: 'ㄉㄧㄢˋㄐㄧㄤ', s: '電漿' },
  { d: '重砲 ㄓㄨㄥˋㄆㄠˋ', k: 'ㄓㄨㄥˋㄆㄠˋ', s: '重砲' },
  { d: '星辰 ㄒㄧㄥㄔㄣˊ', k: 'ㄒㄧㄥㄔㄣˊ', s: '星辰' },
  { d: '雷霆 ㄌㄟˊㄊㄧㄥˊ', k: 'ㄌㄟˊㄊㄧㄥˊ', s: '雷霆' },
  { d: '護盾 ㄏㄨˋㄉㄨㄣˋ', k: 'ㄏㄨˋㄉㄨㄣˋ', s: '護盾' },
  { d: '機甲 ㄐㄧㄐㄧㄚˇ', k: 'ㄐㄧㄐㄧㄚˇ', s: '機甲' },
];

const EN_SINGLE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

const EN_SHORT = [
  'GO', 'UP', 'HI', 'OK', 'NO', 'ON', 'ME', 'WE', 'MY', 'DO',
  'CAT', 'DOG', 'JET', 'BOT', 'RAY', 'SUN', 'SKY', 'RED', 'FLY', 'WIN',
  'ZAP', 'POW', 'HIT', 'RUN', 'BIG', 'TOP', 'ACE', 'MAX', 'ION', 'GUN',
];

const EN_MEDIUM = [
  'STAR', 'BEAM', 'FIRE', 'HERO', 'WING', 'BOLT', 'CORE', 'FAST', 'GOLD', 'JUMP',
  'MECH', 'NOVA', 'SHIELD', 'LASER', 'SUPER', 'BOOST', 'POWER', 'ROBOT', 'BLAST', 'CYBER',
  'TURBO', 'SPARK', 'ARMOR', 'ALPHA', 'LIGHT', 'STORM',
];

const EN_BOSS = [
  'BREAK', 'STRIKE', 'ULTRA', 'HYPER', 'OMEGA', 'VICTORY', 'SHIELD', 'LASER',
];

/**
 * Picks a prompt with a starting key NOT in `usedFirstCodes` (Zero Prefix Collision!).
 * @param {'zh'|'en'} lang
 * @param {'starter'|'combo'|'word'} difficulty
 * @param {1|2|3} weight - 1=light unit, 2=medium unit, 3=heavy/ace unit or boss
 * @param {Set<string>} usedFirstCodes
 * @param {boolean} isBoss
 */
export function generateUniquePrompt(lang, difficulty, weight, usedFirstCodes, isBoss = false) {
  let pool;

  if (lang === 'zh') {
    if (isBoss) {
      pool = difficulty === 'starter'
        ? ZH_COMBO.map((x) => ({ d: x.d, k: x.k, s: x.s }))
        : difficulty === 'combo'
          ? ZH_WORDS_3.map((x) => ({ d: x.d, k: x.k, s: x.s }))
          : ZH_BOSS_WORDS.map((x) => ({ d: x.d, k: x.k, s: x.s }));
    } else if (difficulty === 'starter') {
      // 6yo starter: weight 1 & 2 -> single Bopomofo; weight 3 (Ace) -> 2-key combo!
      if (weight <= 2) {
        pool = ZH_SINGLE.map((ch) => ({ d: ch, k: ch, s: ch }));
      } else {
        pool = ZH_COMBO.map((x) => ({ d: x.d, k: x.k, s: x.s }));
      }
    } else if (difficulty === 'combo') {
      if (weight === 1) {
        pool = ZH_SINGLE.map((ch) => ({ d: ch, k: ch, s: ch }));
      } else if (weight === 2) {
        pool = ZH_COMBO.map((x) => ({ d: x.d, k: x.k, s: x.s }));
      } else {
        pool = ZH_WORDS_3.map((x) => ({ d: x.d, k: x.k, s: x.s }));
      }
    } else {
      // 'word' (10-12yo)
      if (weight === 1) {
        pool = ZH_COMBO.map((x) => ({ d: x.d, k: x.k, s: x.s }));
      } else if (weight === 2) {
        pool = ZH_WORDS_3.map((x) => ({ d: x.d, k: x.k, s: x.s }));
      } else {
        pool = ZH_BOSS_WORDS.map((x) => ({ d: x.d, k: x.k, s: x.s }));
      }
    }
  } else {
    // English mode
    if (isBoss) {
      pool = difficulty === 'starter'
        ? EN_SHORT.filter((w) => w.length <= 3).map((w) => ({ d: w, k: w, s: w }))
        : difficulty === 'combo'
          ? EN_MEDIUM.filter((w) => w.length <= 5).map((w) => ({ d: w, k: w, s: w }))
          : EN_BOSS.map((w) => ({ d: w, k: w, s: w }));
    } else if (difficulty === 'starter') {
      if (weight <= 2) {
        pool = EN_SINGLE.map((ch) => ({ d: ch, k: ch, s: ch }));
      } else {
        pool = EN_SHORT.filter((w) => w.length === 2).map((w) => ({ d: w, k: w, s: w }));
      }
    } else if (difficulty === 'combo') {
      if (weight === 1) {
        pool = EN_SINGLE.map((ch) => ({ d: ch, k: ch, s: ch }));
      } else if (weight === 2) {
        pool = EN_SHORT.filter((w) => w.length <= 3).map((w) => ({ d: w, k: w, s: w }));
      } else {
        pool = EN_MEDIUM.filter((w) => w.length === 4).map((w) => ({ d: w, k: w, s: w }));
      }
    } else {
      if (weight === 1) {
        pool = EN_SHORT.filter((w) => w.length === 3).map((w) => ({ d: w, k: w, s: w }));
      } else if (weight === 2) {
        pool = EN_MEDIUM.filter((w) => w.length <= 5).map((w) => ({ d: w, k: w, s: w }));
      } else {
        pool = EN_BOSS.map((w) => ({ d: w, k: w, s: w }));
      }
    }
  }

  // Filter out colliding first keys
  const valid = pool.filter((item) => {
    const firstCh = item.k[0];
    const code = lang === 'zh' ? ZH_TO_CODE[firstCh] : EN_TO_CODE[firstCh.toUpperCase()];
    return code && !usedFirstCodes.has(code);
  });

  const chosen = (valid.length > 0 ? valid : pool)[Math.floor(Math.random() * (valid.length > 0 ? valid.length : pool.length))];
  return buildPrompt(chosen.d, chosen.k, lang, chosen.s);
}
