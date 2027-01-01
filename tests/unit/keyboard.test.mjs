import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KEYBOARD_ROWS,
  CODE_TO_KEY,
  ZH_TO_CODE,
  EN_TO_CODE,
  generateUniquePrompt,
} from '../../src/data/keyboardMap.js';

function withSeededRandom(seed, fn) {
  const prevRandom = Math.random;
  let state = seed >>> 0;
  Math.random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  try {
    return fn();
  } finally {
    Math.random = prevRandom;
  }
}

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
  DEFAULT_RECENT_PROMPT_HISTORY,
  normalizeStageTheme,
  getZoneCodes,
  getWeakestKeyCodes,
  getKeyMasteryTier,
  getKeyboardMasterySummary,
  getStageTierWeights,
  recordRecentPromptKey,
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
  withSeededRandom(20270102, () => {
    for (let i = 0; i < 300; i++) {
      const p = generateUniquePrompt('en', 'starter', 1, new Set(), false, { keyStats: stats });
      if (p.keys[0].code === 'KeyQ') qHits += 1;
    }
  });
  // Uniform random would be ~11.5 hits in 300 trials; weak-key boost should yield > 30!
  assert.ok(qHits >= 30, `Expected weak KeyQ to be heavily boosted (>=30/300), got ${qHits}`);

  // Key mastery tier transitions (none -> bronze -> silver -> gold -> diamond)
  assert.equal(getKeyMasteryTier({ hits: 2, misses: 0, blindHits: 0, recent: [1, 1] }), 'none');
  assert.equal(getKeyMasteryTier({ hits: 8, misses: 0, blindHits: 0, recent: [1, 1, 1] }), 'bronze');
  assert.equal(getKeyMasteryTier({ hits: 18, misses: 1, blindHits: 0, recent: [1, 1, 1, 1, 1] }), 'silver');
  assert.equal(getKeyMasteryTier({ hits: 28, misses: 1, blindHits: 12, recent: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1] }), 'gold');
  assert.equal(getKeyMasteryTier({ hits: 60, misses: 0, blindHits: 44, recent: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1] }), 'gold');
  assert.equal(getKeyMasteryTier({ hits: 65, misses: 2, blindHits: 50, recent: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1] }), 'gold');
  assert.equal(getKeyMasteryTier({ hits: 60, misses: 0, blindHits: 45, recent: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1] }), 'diamond');
  const summary = getKeyboardMasterySummary(stats, 'en');
  assert.equal(summary.gold, 25);
  assert.equal(summary.diamond, 25);
  assert.equal(summary.total, 26);

  // Diamond keys remain counted in gold / homeAllGold / allGold so existing milestones never regress
  const diamondStats = {};
  for (const code of ALL_EN_CODES) {
    diamondStats[code] = { hits: 65, misses: 0, blindHits: 50, recent: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1] };
  }
  const dSummary = getKeyboardMasterySummary(diamondStats, 'en');
  assert.equal(dSummary.diamond, 26);
  assert.equal(dSummary.gold, 26);
  assert.equal(dSummary.lit, 26);
  assert.equal(dSummary.allDiamond, true);
  assert.equal(dSummary.allGold, true);
  assert.equal(dSummary.homeAllDiamond, true);
  assert.equal(dSummary.homeAllGold, true);

  // Weak-key scorer places gold slightly ahead of diamond keys
  diamondStats.KeyA = { hits: 30, misses: 0, blindHits: 12, recent: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1] };
  const weakRank = getWeakestKeyCodes(diamondStats, 'en', 3);
  assert.equal(weakRank[0].code, 'KeyA');
});

test('expanded T5 elite word banks are valid, crisp in length, and cover all 5 stage themes', () => {
  for (const entry of WORD_BANKS_FOR_TEST.ZH_ELITE_WORDS) {
    assert.ok(entry.w && entry.w.length >= 3, `Expected 3-4 char elite ZH word, got ${entry.d}`);
    assert.ok(entry.k.length >= 6 && entry.k.length <= 11, `Elite ZH key length out of bounds: ${entry.d} (${entry.k.length})`);
    for (const ch of entry.k) {
      assert.ok(ZH_TO_CODE[ch], `Invalid Bopomofo "${ch}" in elite ZH word "${entry.d}"`);
    }
  }
  for (const w of WORD_BANKS_FOR_TEST.EN_ELITE) {
    assert.ok(w.length >= 7 && w.length <= 10, `Elite EN word length out of bounds: ${w}`);
    for (const ch of w) {
      assert.ok(EN_TO_CODE[ch], `Invalid English char "${ch}" in elite EN word "${w}"`);
    }
  }

  const allZhWords = [
    ...WORD_BANKS_FOR_TEST.ZH_COMBO,
    ...WORD_BANKS_FOR_TEST.ZH_WORDS_3,
    ...WORD_BANKS_FOR_TEST.ZH_BOSS_WORDS,
    ...WORD_BANKS_FOR_TEST.ZH_ELITE_WORDS,
  ];
  const allEnWords = [
    ...WORD_BANKS_FOR_TEST.EN_SHORT,
    ...WORD_BANKS_FOR_TEST.EN_MEDIUM,
    ...WORD_BANKS_FOR_TEST.EN_BOSS,
    ...WORD_BANKS_FOR_TEST.EN_ELITE,
  ];

  for (const theme of WORD_BANKS_FOR_TEST.STAGE_THEMES) {
    const zhCount = allZhWords.filter((it) => Array.isArray(it.tags) && it.tags.includes(theme)).length;
    const enCount = allEnWords.filter((w) => Array.isArray(WORD_BANKS_FOR_TEST.EN_WORD_TAGS[w]) && WORD_BANKS_FOR_TEST.EN_WORD_TAGS[w].includes(theme)).length;
    assert.ok(zhCount >= 15, `Expected >= 15 ZH words for theme "${theme}", got ${zhCount}`);
    assert.ok(enCount >= 15, `Expected >= 15 EN words for theme "${theme}", got ${enCount}`);
  }
});

test('stage progression curve scales difficulty with stageTier while respecting starter safety ceiling', () => {
  const avgTier = (weights) =>
    Object.entries(weights).reduce((sum, [t, w]) => sum + Number(t) * w, 0);

  // Starter must NEVER exceed T2 even on Stage 5+ / Boss
  for (const s of [1, 2, 3, 4, 5, 6]) {
    for (const w of [1, 2, 3]) {
      for (const boss of [false, true]) {
        const tw = getStageTierWeights('starter', w, boss, s);
        for (const tierStr of Object.keys(tw)) {
          assert.ok(Number(tierStr) <= 2, `Starter exceeded T2 at stage=${s} w=${w} boss=${boss}`);
        }
      }
    }
  }

  // Later stages must be strictly harder on average across combo and word modes
  assert.ok(
    avgTier(getStageTierWeights('combo', 2, false, 5)) > avgTier(getStageTierWeights('combo', 2, false, 1)),
    'Combo stage 5 should be harder than stage 1'
  );
  assert.ok(
    avgTier(getStageTierWeights('word', 3, true, 5)) > avgTier(getStageTierWeights('word', 3, true, 1)),
    'Word boss stage 5 should be harder than stage 1'
  );
  assert.ok(
    (getStageTierWeights('word', 3, true, 5)[5] || 0) > 0,
    'Word stage 5 boss should unlock T5 elite words'
  );
});

test('recentKeys cooldown prevents back-to-back repeats and stageTheme boosts matching biome words', () => {
  const recent = [];
  for (let i = 0; i < 40; i++) {
    const p = generateUniquePrompt('zh', 'word', 3, new Set(), true, {
      stageTier: 5,
      stageTheme: 'fortress',
      recentKeys: recent,
    });
    const last4 = recent.slice(-4);
    assert.equal(last4.includes(p.promptKey), false, `Prompt "${p.promptKey}" repeated within last 4 draws!`);
    recordRecentPromptKey(recent, p, 12);
    assert.ok(recent.length <= 12);
  }

  // Theme affinity check on 'port' (also verify demon_* normalization)
  assert.equal(normalizeStageTheme('demon_port'), 'port');
  assert.equal(normalizeStageTheme('shrine'), 'shrine');

  const portSet = new Set(
    WORD_BANKS_FOR_TEST.ZH_BOSS_WORDS
      .filter((x) => Array.isArray(x.tags) && x.tags.includes('port'))
      .map((x) => `${x.w}:${x.k}`)
  );
  // Use identical seeded PRNG sequences (common random numbers) so tier picks stay paired and non-flaky
  let themedHits = 0;
  withSeededRandom(20270101, () => {
    for (let i = 0; i < 1000; i++) {
      const pt = generateUniquePrompt('zh', 'word', 3, new Set(), false, { stageTier: 1, stageTheme: 'demon_port' });
      if (portSet.has(pt.promptKey)) themedHits += 1;
    }
  });
  let plainHits = 0;
  withSeededRandom(20270101, () => {
    for (let i = 0; i < 1000; i++) {
      const pp = generateUniquePrompt('zh', 'word', 3, new Set(), false, { stageTier: 1 });
      if (portSet.has(pp.promptKey)) plainHits += 1;
    }
  });
  assert.ok(themedHits > plainHits, `Expected port theme affinity (${themedHits}) > plain (${plainHits})`);
});

test('expanded word banks reach 1,000+ ZH and 1,400+ EN unique words across all 8 stage themes with zero cross-tier duplicates', () => {
  const { ZH_COMBO, ZH_WORDS_3, ZH_BOSS_WORDS, ZH_ELITE_WORDS, EN_SHORT, EN_MEDIUM, EN_BOSS, EN_ELITE, STAGE_THEMES, EN_WORD_TAGS } = WORD_BANKS_FOR_TEST;

  assert.equal(STAGE_THEMES.length, 9);
  const allZh = [...ZH_COMBO, ...ZH_WORDS_3, ...ZH_BOSS_WORDS, ...ZH_ELITE_WORDS];
  const allEn = [...EN_SHORT, ...EN_MEDIUM, ...EN_BOSS, ...EN_ELITE];

  assert.ok(allZh.length >= 1000, `Expected >= 1000 ZH multi-key prompts, got ${allZh.length}`);
  assert.ok(allEn.length >= 1400, `Expected >= 1400 EN multi-key prompts, got ${allEn.length}`);
  assert.ok(EN_SHORT.filter((w) => w.length === 2).length >= 28, 'Starter 2-letter English pool should have >= 28 words');

  // Zero cross-tier duplicates
  const zhWordsSeen = new Set();
  for (const item of allZh) {
    assert.equal(zhWordsSeen.has(item.w), false, `Duplicate ZH word "${item.w}" across tiers`);
    zhWordsSeen.add(item.w);
    for (const ch of item.k) {
      assert.ok(ZH_TO_CODE[ch], `Invalid Bopomofo "${ch}" in "${item.d}"`);
    }
  }
  const enWordsSeen = new Set();
  for (const w of allEn) {
    assert.equal(enWordsSeen.has(w), false, `Duplicate EN word "${w}" across tiers`);
    enWordsSeen.add(w);
    assert.equal(/^[A-Z]+$/.test(w), true, `Non-alpha EN word "${w}"`);
    assert.equal(/^(BOSS|OVERDRIVE|EXP|HP|ATK|DEF)$/.test(w), false, `Forbidden jargon in EN bank: ${w}`);
  }

  // Every EN_WORD_TAGS key maps to a real word in EN banks
  for (const taggedWord of Object.keys(EN_WORD_TAGS)) {
    assert.ok(enWordsSeen.has(taggedWord), `Orphan EN_WORD_TAGS entry: ${taggedWord}`);
  }

  // Rich coverage for all 8 stage themes
  for (const theme of STAGE_THEMES) {
    const zhCount = allZh.filter((it) => Array.isArray(it.tags) && it.tags.includes(theme)).length;
    const enCount = allEn.filter((w) => Array.isArray(EN_WORD_TAGS[w]) && EN_WORD_TAGS[w].includes(theme)).length;
    assert.ok(zhCount >= 50, `Expected >= 50 ZH words for theme "${theme}", got ${zhCount}`);
    assert.ok(enCount >= 50, `Expected >= 50 EN words for theme "${theme}", got ${enCount}`);
  }
});

test('dynamic pool-proportional anti-repeat cooldown prevents short-window repeats across single-key and word tiers', () => {
  assert.ok(DEFAULT_RECENT_PROMPT_HISTORY >= 50, 'Default recent prompt memory should retain at least 50 draws');

  // 1. Multi-key ZH word bank: zero repeats across 36 consecutive draws
  const zhRecent = [];
  for (let i = 0; i < 36; i++) {
    const p = generateUniquePrompt('zh', 'word', 2, new Set(), false, {
      stageTier: 1,
      stageTheme: 'meadow',
      recentKeys: zhRecent,
    });
    assert.equal(zhRecent.includes(p.promptKey), false, `ZH word "${p.promptKey}" repeated within 36 draws (i=${i})`);
    recordRecentPromptKey(zhRecent, p);
  }

  // 2. Multi-key EN word bank: zero repeats across 36 consecutive draws
  const enRecent = [];
  for (let i = 0; i < 36; i++) {
    const p = generateUniquePrompt('en', 'word', 2, new Set(), false, {
      stageTier: 1,
      stageTheme: 'volcano',
      recentKeys: enRecent,
    });
    assert.equal(enRecent.includes(p.promptKey), false, `EN word "${p.promptKey}" repeated within 36 draws (i=${i})`);
    recordRecentPromptKey(enRecent, p);
  }

  // 3. Single-key Zhuyin (37 keys): zero repeats across 18 consecutive draws
  const zhSingleRecent = [];
  for (let i = 0; i < 18; i++) {
    const p = generateUniquePrompt('zh', 'starter', 1, new Set(), false, {
      stageTier: 1,
      recentKeys: zhSingleRecent,
    });
    assert.equal(zhSingleRecent.includes(p.promptKey), false, `ZH single key "${p.promptKey}" repeated within 18 draws (i=${i})`);
    recordRecentPromptKey(zhSingleRecent, p);
  }

  // 4. Single-key English (26 keys): zero repeats across 12 consecutive draws
  const enSingleRecent = [];
  for (let i = 0; i < 12; i++) {
    const p = generateUniquePrompt('en', 'starter', 1, new Set(), false, {
      stageTier: 1,
      recentKeys: enSingleRecent,
    });
    assert.equal(enSingleRecent.includes(p.promptKey), false, `EN single key "${p.promptKey}" repeated within 12 draws (i=${i})`);
    recordRecentPromptKey(enSingleRecent, p);
  }

  // 5. Small weak-zone pool gracefully falls back without throwing across 30 draws
  const weakRecent = [];
  const weakStats = { KeyF: { hits: 0, misses: 8, blindHits: 0, recent: [0, 0, 0] } };
  for (let i = 0; i < 30; i++) {
    const p = generateUniquePrompt('en', 'starter', 1, new Set(), false, {
      zone: 'weak',
      keyStats: weakStats,
      recentKeys: weakRecent,
    });
    assert.ok(p && p.keys.length === 1);
    recordRecentPromptKey(weakRecent, p);
  }
});
