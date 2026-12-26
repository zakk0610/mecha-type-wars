import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KEYBOARD_ROWS,
  CODE_TO_KEY,
  ZH_TO_CODE,
  EN_TO_CODE,
  generateUniquePrompt,
} from '../../src/data/keyboardMap.js';

test('maps all 37 Bopomofo symbols + 4 tones (41 total) and 26 English letters', () => {
  assert.equal(Object.keys(ZH_TO_CODE).length, 41);
  for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    assert.ok(EN_TO_CODE[ch], `Missing English letter ${ch}`);
  }
  const flatCount = KEYBOARD_ROWS.reduce((sum, row) => sum + row.length, 0);
  assert.equal(Object.keys(CODE_TO_KEY).length, flatCount);
});

test('generateUniquePrompt guarantees zero prefix collision across 5 cards + boss', () => {
  for (const lang of ['zh', 'en']) {
    for (const diff of ['starter', 'combo', 'word']) {
      for (let trial = 0; trial < 25; trial++) {
        const used = new Set();
        for (const w of [1, 1, 2, 2, 3]) {
          const p = generateUniquePrompt(lang, diff, w, used, false);
          assert.ok(p.keys.length >= 1, `Empty prompt for ${lang}/${diff}`);
          const first = p.keys[0].code;
          assert.equal(used.has(first), false, `Prefix collision on ${first} (${lang}/${diff})`);
          used.add(first);
        }
        const bp = generateUniquePrompt(lang, diff, 3, used, true);
        assert.ok(bp.keys.length >= 1);
        assert.equal(used.has(bp.keys[0].code), false, `Boss prefix collision (${lang}/${diff})`);
      }
    }
  }
});

test('English mode only speaks lowercase multi-letter words and skips single-letter TTS', () => {
  // Single-letter prompts in English should have empty speakText (no "capital A")
  for (let i = 0; i < 20; i++) {
    const pStarter = generateUniquePrompt('en', 'starter', 1, new Set(), false);
    assert.equal(pStarter.keys.length, 1);
    assert.equal(pStarter.speakText, '');

    const pCombo = generateUniquePrompt('en', 'combo', 1, new Set(), false);
    assert.equal(pCombo.keys.length, 1);
    assert.equal(pCombo.speakText, '');
  }

  // Word prompts in English must have lowercase speakText (never ALL-CAPS)
  for (const diff of ['starter', 'combo', 'word']) {
    for (let i = 0; i < 20; i++) {
      const pWord = generateUniquePrompt('en', diff, 3, new Set(), false);
      assert.ok(pWord.keys.length >= 2);
      assert.ok(pWord.speakText.length >= 2);
      assert.equal(pWord.speakText, pWord.speakText.toLowerCase(), `Expected lowercase speakText, got ${pWord.speakText}`);
    }
  }

  // Chinese single Bopomofo maps to clean single-syllable phonetic character (no "注音字母 ㄅ")
  const zhSingle = generateUniquePrompt('zh', 'starter', 1, new Set(), false);
  assert.equal(zhSingle.keys.length, 1);
  assert.ok(zhSingle.speakText.length === 1);
  assert.notEqual(zhSingle.speakText, zhSingle.keys[0].label, 'Single Bopomofo TTS must use phonetic hanzi');

  // Multi-key Chinese words include visible wordLabel for battlefield badges
  const zhWord = generateUniquePrompt('zh', 'word', 2, new Set(), false);
  assert.ok(zhWord.wordLabel.length >= 1, 'Chinese word prompt must expose visible wordLabel');
});


import {
  ALL_ZH_CODES,
  ALL_EN_CODES,
  WORD_BANKS_FOR_TEST,
  getZoneCodes,
  getKeyMasteryTier,
  getKeyboardMasterySummary,
} from '../../src/data/keyboardMap.js';

test('word-mode banks achieve 100% coverage of all 41 Zhuyin keys (including ˙ ㄦ ㄜ ㄩ ㄝ) and all 26 English letters (including Q)', () => {
  const zhSeen = new Set();
  for (const entry of [...WORD_BANKS_FOR_TEST.ZH_COMBO, ...WORD_BANKS_FOR_TEST.ZH_WORDS_3, ...WORD_BANKS_FOR_TEST.ZH_BOSS_WORDS]) {
    for (const ch of entry.k) {
      const code = ZH_TO_CODE[ch];
      assert.ok(code, `Invalid Bopomofo symbol "${ch}" in word "${entry.d}"`);
      zhSeen.add(code);
    }
  }
  for (const code of ALL_ZH_CODES) {
    assert.ok(zhSeen.has(code), `Missing Zhuyin key ${CODE_TO_KEY[code]?.zh} (${code}) in word banks!`);
  }

  const enSeen = new Set();
  for (const w of [...WORD_BANKS_FOR_TEST.EN_SHORT, ...WORD_BANKS_FOR_TEST.EN_MEDIUM, ...WORD_BANKS_FOR_TEST.EN_BOSS]) {
    for (const ch of w) {
      const code = EN_TO_CODE[ch.toUpperCase()];
      assert.ok(code, `Invalid English char "${ch}" in word "${w}"`);
      enSeen.add(code);
    }
  }
  for (const code of ALL_EN_CODES) {
    assert.ok(enSeen.has(code), `Missing English letter ${CODE_TO_KEY[code]?.en} (${code}) in word banks!`);
  }
});

test('finger-zone filtering constrains starter prompts to home row and adaptive keyStats boosts unseen/weak keys', () => {
  const homeZh = new Set(getZoneCodes('home', 'zh'));
  for (let i = 0; i < 30; i++) {
    const p = generateUniquePrompt('zh', 'starter', 1, new Set(), false, { zone: 'home' });
    assert.ok(homeZh.has(p.keys[0].code), `Home-row prompt picked out-of-zone key ${p.keys[0].code}`);
  }

  // Adaptive weak-key weighting: mark every English letter except KeyQ as heavily mastered
  const stats = {};
  for (const code of ALL_EN_CODES) {
    if (code === 'KeyQ') {
      stats[code] = { hits: 0, misses: 12, blindHits: 0, recent: [0, 0, 0, 0, 0, 0] };
    } else {
      stats[code] = { hits: 200, misses: 0, blindHits: 100, recent: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1] };
    }
  }
  let qHits = 0;
  for (let i = 0; i < 300; i++) {
    const p = generateUniquePrompt('en', 'starter', 1, new Set(), false, { keyStats: stats });
    if (p.keys[0].code === 'KeyQ') qHits += 1;
  }
  // Uniform random would be ~11.5 hits in 300 trials; weak-key boost should yield > 30!
  assert.ok(qHits >= 30, `Expected weak KeyQ to be heavily boosted (>=30/300), got ${qHits}`);

  // Key mastery tier transitions
  assert.equal(getKeyMasteryTier({ hits: 2, misses: 0, blindHits: 0, recent: [1, 1] }), 'none');
  assert.equal(getKeyMasteryTier({ hits: 8, misses: 0, blindHits: 0, recent: [1, 1, 1] }), 'bronze');
  assert.equal(getKeyMasteryTier({ hits: 18, misses: 1, blindHits: 0, recent: [1, 1, 1, 1, 1] }), 'silver');
  assert.equal(getKeyMasteryTier({ hits: 28, misses: 1, blindHits: 12, recent: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1] }), 'gold');
  const summary = getKeyboardMasterySummary(stats, 'en');
  assert.equal(summary.gold, 25);
  assert.equal(summary.total, 26);
});
