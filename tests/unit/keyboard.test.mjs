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
