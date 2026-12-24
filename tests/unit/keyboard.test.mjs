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

