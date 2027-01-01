import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDefaultSave,
  loadSave,
  persistSave,
  resetSave,
  exportSaveCode,
  importSaveCode,
  addPilotExp,
  getAvailableStatPoints,
  getTotalTalentPoints,
  getAvailableTalentPoints,
  isParagonUnlocked,
  getTotalParagonPoints,
  getAvailableParagonPoints,
  allocateParagon,
  resetParagon,
  getKeystoneRune,
  setKeystoneRune,
  getTalentRank,
  getBranchPoints,
  getSelectedKeystone,
  canAllocateTalent,
  allocateTalent,
  applyBuildPreset,
  getEvolutionStage,
  getTurretUpgradeCost,
  getTurretEvolutionStage,
  isDemonModeUnlocked,
  getTotalDemonStars,
  getTotalKeyHits,
  getUnclaimedAchievementCount,
  getUnclaimedAchievementGold,
  evaluateAchievements,
  claimAchievementReward,
  claimAllAchievementRewards,
  equipTitleBadge,
} from '../../src/engine/storage.js';

test('pilot EXP level-up awards Diablo stat (3/lv) and pure-level capped talent points + post-cap Paragon points', () => {
  const s = createDefaultSave();
  assert.equal(s.level, 1);
  assert.equal(getAvailableStatPoints(s), 0);
  assert.equal(getAvailableTalentPoints(s), 1);

  const gained = addPilotExp(s, 30);
  assert.equal(gained, 1);
  assert.equal(s.level, 2);
  assert.equal(getAvailableStatPoints(s), 3);
  assert.equal(getAvailableTalentPoints(s), 2);

  // Normal & Demon stars must NOT grant extra talent points
  s.stageStars = { 1: 3, 2: 3, 3: 3, 4: 3, 5: 3 };
  s.demonStageStars = { 1: 3, 2: 3, 3: 3, 4: 3, 5: 3 };
  assert.equal(getTotalTalentPoints(s), 2);
  assert.equal(getAvailableTalentPoints(s), 2);

  // Talent points cap at 30 (Lv.30), and Lv.31+ grants Paragon points instead
  s.level = 30;
  assert.equal(getTotalTalentPoints(s), 30);
  assert.equal(isParagonUnlocked(s), false);
  assert.equal(getTotalParagonPoints(s), 0);

  s.level = 35;
  assert.equal(getTotalTalentPoints(s), 30, 'Total talent points must cap at 30');
  assert.equal(isParagonUnlocked(s), true);
  assert.equal(getTotalParagonPoints(s), 5);
  assert.equal(allocateParagon(s, 'might', 3), true);
  assert.equal(allocateParagon(s, 'fortune', 2), true);
  assert.equal(getAvailableParagonPoints(s), 0);
  assert.equal(allocateParagon(s, 'tempo', 1), false);
  resetParagon(s);
  assert.equal(getAvailableParagonPoints(s), 5);
});

test('Diablo 4-tier talent ladder unlocks at 0/3/6/9 points and enforces exclusive single keystone', () => {
  const s = createDefaultSave();
  s.level = 24; // pure-level points to test full ladder + cross-branch keystone block

  // Tier 2 locked until 3 branch points
  assert.equal(canAllocateTalent(s, 'a2').ok, false);
  assert.equal(canAllocateTalent(s, 'a2').reason, 'tier_locked');

  // Invest 3 points into Tier 1 Assault
  assert.equal(allocateTalent(s, 'a1'), true);
  assert.equal(allocateTalent(s, 'a1'), true);
  assert.equal(allocateTalent(s, 'a1b'), true);
  assert.equal(getBranchPoints(s, 'assault'), 3);
  assert.equal(canAllocateTalent(s, 'a2').ok, true);

  // Invest up to 9 points in Assault to unlock Tier 4 Keystone a4
  assert.equal(allocateTalent(s, 'a2'), true);
  assert.equal(allocateTalent(s, 'a2'), true);
  assert.equal(allocateTalent(s, 'a2b'), true);
  assert.equal(getBranchPoints(s, 'assault'), 6);
  assert.equal(allocateTalent(s, 'a3'), true);
  assert.equal(allocateTalent(s, 'a3'), true);
  assert.equal(allocateTalent(s, 'a3b'), true);
  assert.equal(getBranchPoints(s, 'assault'), 9);
  assert.equal(allocateTalent(s, 'a4'), true);
  assert.equal(getSelectedKeystone(s), 'a4');

  // Invest 9 points in Ironwall, then verify Tier 4 Keystone b4 is blocked because a4 is active!
  for (const id of ['b1', 'b1', 'b1b', 'b2', 'b2', 'b2b', 'b3', 'b3', 'b3b']) {
    assert.equal(allocateTalent(s, id), true);
  }
  const b4Check = canAllocateTalent(s, 'b4');
  assert.equal(b4Check.ok, false);
  assert.equal(b4Check.reason, 'keystone_taken');
  assert.equal(allocateTalent(s, 'b4'), false);
});

test('one-click build preset distributes all available stat and talent points cleanly', () => {
  const s = createDefaultSave();
  s.level = 10;
  s.stageStars = { 1: 3, 2: 3 };
  assert.equal(applyBuildPreset(s, 'navigator'), true);
  assert.equal(getAvailableStatPoints(s), 0);
  assert.equal(getAvailableTalentPoints(s), 0);
  assert.equal(getSelectedKeystone(s), 'c4');
  assert.ok(s.statPointsSpent.eco >= 5, 'Navigator preset should hit eco milestone');
});

test('evolution stages unlock at Lv.1, Lv.5, and Lv.10', () => {
  assert.equal(getEvolutionStage(1), 0);
  assert.equal(getEvolutionStage(4), 0);
  assert.equal(getEvolutionStage(5), 1);
  assert.equal(getEvolutionStage(9), 1);
  assert.equal(getEvolutionStage(10), 2);
});

test('save export/import roundtrip preserves multi-rank talents and migrates legacy talent arrays', () => {
  const s = createDefaultSave();
  s.level = 6;
  s.gold = 345;
  allocateTalent(s, 'a1');
  allocateTalent(s, 'a1');
  allocateTalent(s, 'c1');
  const code = exportSaveCode(s);
  assert.ok(code.startsWith('MTW1-'));

  const restored = importSaveCode(code);
  assert.equal(restored.level, 6);
  assert.equal(restored.gold, 345);
  assert.equal(getTalentRank(restored, 'a1'), 2);
  assert.equal(getTalentRank(restored, 'c1'), 1);

  // Legacy v2/v3 save with only talents: ['a1', 'c1'] array migrates cleanly to rank 1 each
  const legacyCode = exportSaveCode({ level: 4, gold: 200, talents: ['a1', 'c1'] });
  const migrated = importSaveCode(legacyCode);
  assert.equal(getTalentRank(migrated, 'a1'), 1);
  assert.equal(getTalentRank(migrated, 'c1'), 1);

  assert.throws(() => importSaveCode('INVALID-CODE'), /格式不正確/);
  assert.throws(() => importSaveCode('MTW1-!!!not-base64!!!'), /存檔代碼無效/);
});

test('save import sanitizes out-of-range numbers, unknown talents, excess ranks, and multiple keystones', () => {
  const dirty = {
    level: -5,
    gold: -999,
    talentRanks: { a1: 99, HACKED_TALENT: 3, a4: 1, b4: 1 },
    stageStars: { 1: 99, 2: -3 },
    demonStageStars: { 1: 8, 5: -2 },
    achievements: ['first_win', 'FAKE_ACH'],
    claimedAchievements: ['first_win', 'demon_dragon'],
    clearedKeystones: ['a4', 'z9'],
    equippedBadge: '👑',
    settings: { lang: 'jp', difficulty: 'insane' },
  };
  const code = exportSaveCode(dirty);
  const clean = importSaveCode(code);
  assert.equal(clean.level, 1);
  assert.equal(clean.gold, 0);
  assert.equal(getTalentRank(clean, 'a1'), 3, 'Rank must clamp to maxRank 3');
  assert.equal(getTalentRank(clean, 'HACKED_TALENT'), 0);
  assert.equal(getTalentRank(clean, 'a4') + getTalentRank(clean, 'b4'), 1, 'At most 1 keystone allowed');
  assert.equal(clean.stageStars[1], 3);
  assert.equal(clean.stageStars[2], 0);
  assert.equal(clean.demonStageStars[1], 3);
  assert.equal(clean.demonStageStars[5], 0);
  assert.deepEqual(clean.achievements, ['first_win']);
  assert.deepEqual(clean.claimedAchievements, ['first_win']);
  assert.deepEqual(clean.clearedKeystones, ['a4']);
  assert.equal(clean.equippedBadge, '', 'Unearned badge must be stripped on import');
  assert.equal(clean.settings.lang, 'zh');
  assert.equal(clean.settings.difficulty, 'starter');
  assert.deepEqual(
    clean.unlockedUnits,
    ['shield', 'beam'],
    'Cleared stages in imported save must NOT auto-grant locked mechas'
  );
  assert.deepEqual(
    clean.unlockedTurrets,
    [],
    'Fresh / cleared-stage save without purchased turrets must NOT auto-grant base cannons'
  );
  assert.equal(clean.selectedTurret, null);

  // Existing owned mechas & purchased turrets are preserved on import without auto-granting others
  const withBought = importSaveCode(exportSaveCode({
    level: 5,
    gold: 200,
    stageStars: { 1: 3, 2: 3, 3: 3, 4: 3, 5: 3, 6: 3 },
    unlockedUnits: ['shield', 'beam', 'saber'],
    unlockedTurrets: ['knockback', 'freeze'],
    selectedTurret: 'freeze',
  }));
  assert.deepEqual(withBought.unlockedUnits, ['shield', 'beam', 'saber']);
  assert.deepEqual(withBought.unlockedTurrets, ['knockback', 'freeze']);
  assert.equal(withBought.selectedTurret, 'freeze');
});

test('Demon-King unlock, achievements evaluation, idempotent gold claim, and title badge equip work end-to-end', () => {
  const s = createDefaultSave();
  assert.equal(isDemonModeUnlocked(s), false);
  assert.equal(getTotalDemonStars(s), 0);

  s.stageStars = { 1: 3, 2: 3, 3: 3, 4: 3, 5: 3, 6: 3, 7: 3, 8: 3, 9: 3 };
  assert.equal(isDemonModeUnlocked(s), true);

  s.unitLevels.ace = 10;
  s.level = 20;
  applyBuildPreset(s, 'assault'); // unlocks keystone a4

  const unlocked1 = evaluateAchievements(s, {
    victory: true,
    maxCombo: 35,
    accuracy: 97,
    bossBreaks: 3,
    isDemon: true,
    demonStageNum: 1,
    fullBaseHp: true,
  });
  const ids1 = new Set(unlocked1.map((a) => a.id));
  for (const expected of [
    'first_win',
    'normal_all_stars',
    'unit_max_evo',
    'combo_30',
    'sharpshooter',
    'shield_breaker',
    'keystone_awake',
    'demon_first',
    'demon_flawless',
  ]) {
    assert.ok(ids1.has(expected), `Expected achievement ${expected} to unlock`);
  }
  assert.equal(getUnclaimedAchievementCount(s), unlocked1.length);

  // Claiming awards gold once and auto-equips first title badge
  const goldBefore = s.gold;
  assert.equal(claimAchievementReward(s, 'demon_flawless'), true);
  assert.equal(s.gold, goldBefore + 650);
  assert.equal(s.equippedBadge, '🛡️');
  assert.equal(claimAchievementReward(s, 'demon_flawless'), false, 'Double claim must be blocked');
  assert.equal(s.gold, goldBefore + 650);

  // Equipping locked badge fails; equipping unlocked badge & clearing badge succeeds
  assert.equal(equipTitleBadge(s, '👑'), false);
  assert.equal(equipTitleBadge(s, '🌟'), true);
  assert.equal(s.equippedBadge, '🌟');
  assert.equal(equipTitleBadge(s, ''), true);
  assert.equal(s.equippedBadge, '');

  // Clearing with all 3 keystones + all Demon stars unlocks remaining endgame achievements
  evaluateAchievements(s, { victory: true, keystone: 'b4' });
  s.demonStageStars = { 1: 3, 2: 3, 3: 3, 4: 3, 5: 3, 6: 3 };
  const finalBatch = evaluateAchievements(s, {
    victory: true,
    keystone: 'c4',
    isDemon: true,
    demonStageNum: 5,
  });
  const finalIds = new Set(finalBatch.map((a) => a.id));
  assert.ok(finalIds.has('keystone_master'));
  assert.ok(finalIds.has('demon_dragon'));
  assert.ok(finalIds.has('demon_all_stars'));
  assert.equal(s.achievements.length, 13);
  assert.equal(getTotalDemonStars(s), 18);
});

test('expanded achievements (training, collection, skill, bilingual, streak, gattai) and claim-all work end-to-end', () => {
  const s = createDefaultSave();
  s.unlockedUnits = ['shield', 'beam', 'falcon', 'missile', 'saber', 'funnel', 'ace'];
  s.unlockedTurrets = ['knockback', 'freeze', 'burn', 'pierce'];
  s.turretLevels.pierce = 10;
  s.level = 10;
  s.keyStats = {
    KeyA: { hits: 2600, misses: 0, blindHits: 0, recent: [] },
    KeyS: { hits: 2500, misses: 0, blindHits: 0, recent: [] },
  };
  assert.equal(getTotalKeyHits(s.keyStats), 5100);

  s.bestSprintHits = { zh: 170, en: 0 };
  s.bestEndlessWave = 10;
  s.totalAirdrops = 10;
  s.totalCannonsFired = 15;
  s.totalGattaiKills = 1;
  s.blindClearedStages = { 1: true, 2: true, 3: true, 4: true, 5: true, 6: true, 7: true, 8: true, 9: true };
  s.daily.streak = 7;

  // First clear: word difficulty in zh + 60 combo + 100% accuracy (20+ hits)
  evaluateAchievements(s, {
    victory: true,
    isTraining: false,
    difficulty: 'word',
    lang: 'zh',
    maxCombo: 62,
    accuracy: 100,
    hits: 25,
  });
  // Second clear: en language unlocks bilingual_ace
  evaluateAchievements(s, {
    victory: true,
    isTraining: false,
    difficulty: 'starter',
    lang: 'en',
  });

  const unlocked = new Set(s.achievements);
  for (const expected of [
    'all_units_unlocked',
    'all_turrets_unlocked',
    'turret_max_lv',
    'pilot_lv10',
    'total_hits_1000',
    'total_hits_5000',
    'sprint_gold',
    'sprint_diamond',
    'endless_wave_5',
    'endless_wave_10',
    'combo_30',
    'combo_60',
    'sharpshooter',
    'perfect_clear',
    'word_mode_clear',
    'bilingual_ace',
    'airdrop_hunter',
    'cannon_striker',
    'blind_first',
    'blind_all_normal',
    'streak_3',
    'streak_7',
    'yokai_gattai_slayer',
  ]) {
    assert.ok(unlocked.has(expected), `Expected expanded achievement ${expected} to unlock`);
  }

  // Training clear must NOT forge word_mode_clear or clearedLangs
  const tSave = createDefaultSave();
  evaluateAchievements(tSave, {
    victory: true,
    isTraining: true,
    trainingKind: 'sprint',
    difficulty: 'word',
    lang: 'en',
    hits: 10,
    accuracy: 100,
  });
  assert.equal(tSave.wordCleared, false);
  assert.deepEqual(tSave.clearedLangs, []);
  assert.equal(tSave.achievements.includes('perfect_clear'), false, 'perfect_clear requires at least 20 hits');

  // Claim-all awards exact remaining gold once, auto-equips a badge, and is idempotent
  const goldBefore = s.gold;
  const expectedGold = getUnclaimedAchievementGold(s);
  const expectedCount = getUnclaimedAchievementCount(s);
  assert.ok(expectedCount >= 20 && expectedGold > 0);
  const claimRes = claimAllAchievementRewards(s);
  assert.equal(claimRes.claimedCount, expectedCount);
  assert.equal(claimRes.totalGold, expectedGold);
  assert.equal(s.gold, goldBefore + expectedGold);
  assert.equal(getUnclaimedAchievementCount(s), 0);
  assert.equal(getUnclaimedAchievementGold(s), 0);
  assert.ok(s.equippedBadge.length > 0, 'claimAll must auto-equip first unlocked title badge');

  // Second claim-all is a no-op
  const secondClaim = claimAllAchievementRewards(s);
  assert.equal(secondClaim.claimedCount, 0);
  assert.equal(secondClaim.totalGold, 0);
  assert.equal(s.gold, goldBefore + expectedGold);

  // Import sanitization clamps new achievement counters and filters clearedLangs
  const clean = importSaveCode(exportSaveCode({
    level: 2,
    totalAirdrops: -5,
    totalCannonsFired: 999999,
    totalGattaiKills: -1,
    wordCleared: 1,
    clearedLangs: ['zh', 'jp', 'zh', 'en'],
  }));
  assert.equal(clean.totalAirdrops, 0);
  assert.equal(clean.totalCannonsFired, 99999);
  assert.equal(clean.totalGattaiKills, 0);
  assert.equal(clean.wordCleared, true);
  assert.deepEqual(clean.clearedLangs, ['zh', 'en']);
});

test('resetSave removes persisted localStorage entry and returns fresh default save', () => {
  const store = new Map();
  const prevStorage = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
  };

  try {
    const progressed = createDefaultSave();
    progressed.level = 9;
    progressed.exp = 77;
    progressed.gold = 9999;
    progressed.stageStars = { 1: 3, 2: 3, 3: 2 };
    allocateTalent(progressed, 'a1');
    allocateTalent(progressed, 'b1');
    progressed.unlockedUnits = ['shield', 'beam', 'missile', 'saber'];
    progressed.unlockedTurrets = ['knockback', 'freeze'];
    progressed.selectedTurret = 'freeze';
    progressed.keyStats = { KeyA: { hits: 12, misses: 4 } };

    persistSave(progressed);
    assert.equal(store.size, 1);
    assert.equal(loadSave().level, 9);

    const fresh = resetSave();
    assert.equal(store.size, 0);
    assert.deepEqual(fresh, createDefaultSave());
    assert.deepEqual(loadSave(), createDefaultSave());
  } finally {
    if (prevStorage === undefined) {
      delete globalThis.localStorage;
    } else {
      globalThis.localStorage = prevStorage;
    }
  }
});


import {
  recordKeyStat,
  ensureDailyState,
  recordBattleDailyProgress,
  getProgressRewardScale,
  getDailyMissionTier,
  getDailyMissionRewardGold,
  getDailyBonusChestGold,
  claimDailyMission,
  claimDailyBonusChest,
  unlockTurretWithGold,
  upgradeTurretLevel,
  getRewardMultiplier,
  normalizeSave,
} from '../../src/engine/storage.js';
import { ACHIEVEMENTS, BASE_TURRETS } from '../../src/data/gameData.js';
import { getZoneCodes } from '../../src/data/keyboardMap.js';

test('physical blind hits unlock Gold keys & blind achievements while virtual clicks do not forge blind mastery', () => {
  const s = createDefaultSave();
  // Clicking virtual keyboard in blind mode must NOT increment blindHits
  for (let i = 0; i < 30; i++) {
    recordKeyStat(s, 'KeyF', true, { isBlindMode: true, fromVirtual: true });
  }
  assert.equal(s.keyStats.KeyF.hits, 30);
  assert.equal(s.keyStats.KeyF.blindHits, 0);

  // Physical blind hits across entire home row unlock home_row_gold achievement!
  const homeCodes = getZoneCodes('home', 'zh');
  for (const code of homeCodes) {
    for (let i = 0; i < 26; i++) {
      recordKeyStat(s, code, true, { isBlindMode: true, fromVirtual: false });
    }
  }
  const newly = evaluateAchievements(s, { victory: true, kbMode: 'blind' });
  const ids = new Set(newly.map((a) => a.id));
  assert.ok(ids.has('blind_first'), 'Winning in blind mode must unlock blind_first');
  assert.ok(ids.has('home_row_gold'), 'All home-row Gold keys must unlock home_row_gold');

  // Cumulative 6 boss shield breaks unlocks shield_breaker even without 3 in 1 battle
  s.totalBossBreaks = 6;
  const breakAch = evaluateAchievements(s, { victory: true, bossBreaks: 1 });
  assert.ok(breakAch.some((a) => a.id === 'shield_breaker'), 'Cumulative 6 boss breaks must unlock shield_breaker');
});

test('daily missions, streak grace shield, turret upgrades, and difficulty x blind reward multipliers work properly', () => {
  const s = createDefaultSave();
  s.gold = 500;
  assert.equal(upgradeTurretLevel(s, 'knockback'), false, 'Locked turret cannot be upgraded before purchase');
  const kbDef = BASE_TURRETS.find((t) => t.id === 'knockback');
  assert.equal(unlockTurretWithGold(s, kbDef), true);
  assert.equal(s.selectedTurret, 'knockback', 'Buying first turret must auto-equip it');
  assert.equal(upgradeTurretLevel(s, 'knockback'), true);
  assert.equal(s.turretLevels.knockback, 2);
  assert.equal(s.gold, 500 - kbDef.unlockGold - 100);
  assert.equal(getTurretUpgradeCost(1), 100);
  assert.equal(getTurretUpgradeCost(2), 170);
  assert.equal(getTurretUpgradeCost(9), 1500);
  assert.equal(getTurretEvolutionStage(1), 0);
  assert.equal(getTurretEvolutionStage(5), 1);
  assert.equal(getTurretEvolutionStage(10), 2);

  s.settings.difficulty = 'word';
  s.settings.kbMode = 'blind';
  const mult = getRewardMultiplier(s);
  assert.equal(mult.totalMult, 1.7, `Expected additive word+blind multiplier 1.7x, got ${mult.totalMult}`);

  ensureDailyState(s, '2026-12-26');
  // Low accuracy (<75%) should not satisfy daily_blind
  recordBattleDailyProgress(s, { hits: 20, maxCombo: 5, kbMode: 'blind', accuracy: 50 }, '2026-12-26');
  assert.equal(claimDailyMission(s, 'daily_blind', '2026-12-26'), false);

  recordBattleDailyProgress(s, { hits: 85, maxCombo: 20, kbMode: 'blind', accuracy: 92 }, '2026-12-26');
  assert.equal(s.daily.streak, 1);
  assert.equal(claimDailyMission(s, 'daily_keys', '2026-12-26'), true);
  assert.equal(claimDailyMission(s, 'daily_combo', '2026-12-26'), true);
  assert.equal(claimDailyMission(s, 'daily_blind', '2026-12-26'), true);
  const chest = claimDailyBonusChest(s, '2026-12-26');
  assert.ok(chest && chest.bonusGold >= 150, 'Completing all 3 daily missions must unlock daily chest');

  // Missing 1 day uses grace shield and preserves streak!
  ensureDailyState(s, '2026-12-28');
  assert.equal(s.daily.streak, 1, '1-day grace shield must preserve streak');
  assert.equal(s.daily.shieldAvailable, false);
});

import {
  buildMysteryChestPool,
  canClaimMysteryChest,
  MYSTERY_CHEST_SPRINT_MIN_HITS,
  MYSTERY_CHEST_ENDLESS_MIN_WAVE,
  MYSTERY_CHEST_ENDLESS_MIN_HITS,
} from '../../src/engine/storage.js';

test('canClaimMysteryChest requires victory on standard/demon stages and real typing milestones in training modes', () => {
  assert.equal(canClaimMysteryChest(null), false);
  assert.equal(canClaimMysteryChest({ victory: false, hits: 50 }), false, 'Defeat on normal stage must never grant chest');
  assert.equal(canClaimMysteryChest({ victory: false, isDemon: true, hits: 100 }), false, 'Defeat on demon stage must never grant chest');
  assert.equal(canClaimMysteryChest({ victory: true, hits: 10 }), true, 'Victory on normal stage grants chest');

  // 60s Sprint requires hitting at least MYSTERY_CHEST_SPRINT_MIN_HITS keys
  assert.equal(
    canClaimMysteryChest({ victory: true, trainingKind: 'sprint', hits: 0 }),
    false,
    '0-hit AFK sprint must not grant chest'
  );
  assert.equal(
    canClaimMysteryChest({ victory: true, trainingKind: 'sprint', hits: MYSTERY_CHEST_SPRINT_MIN_HITS - 1 }),
    false,
    'Sprint below hit threshold must not grant chest'
  );
  assert.equal(
    canClaimMysteryChest({ victory: true, trainingKind: 'sprint', hits: MYSTERY_CHEST_SPRINT_MIN_HITS }),
    true,
    'Sprint reaching hit threshold grants chest'
  );

  // Endless mode requires both wave >= 2 and real typing participation
  assert.equal(
    canClaimMysteryChest({ victory: false, trainingKind: 'endless', endlessWave: 1, hits: 50 }),
    false,
    'Endless Wave 1 defeat must not grant chest'
  );
  assert.equal(
    canClaimMysteryChest({
      victory: false,
      trainingKind: 'endless',
      endlessWave: MYSTERY_CHEST_ENDLESS_MIN_WAVE,
      hits: MYSTERY_CHEST_ENDLESS_MIN_HITS - 1,
    }),
    false,
    'Endless Wave 2+ with insufficient typing hits must not grant chest'
  );
  assert.equal(
    canClaimMysteryChest({
      victory: false,
      trainingKind: 'endless',
      endlessWave: MYSTERY_CHEST_ENDLESS_MIN_WAVE,
      hits: MYSTERY_CHEST_ENDLESS_MIN_HITS,
    }),
    true,
    'Endless Wave 2+ with sufficient typing hits grants chest'
  );
});

test('1-star starter difficulty reduces EXP multiplier to 0.5x while keeping gold 1.0x, and mystery chest has exact 1/3 chance of 0 reward', () => {
  const s = createDefaultSave();
  s.settings.difficulty = 'starter';
  s.settings.kbMode = 'guide';
  const starterMult = getRewardMultiplier(s);
  assert.equal(starterMult.diffMult, 1.0);
  assert.equal(starterMult.expDiffMult, 0.5);
  assert.equal(starterMult.expTotalMult, 0.5);

  s.settings.difficulty = 'combo';
  const comboMult = getRewardMultiplier(s);
  assert.equal(comboMult.expDiffMult, 1.2);
  assert.equal(comboMult.expTotalMult, 1.2);

  s.settings.difficulty = 'word';
  const wordMult = getRewardMultiplier(s);
  assert.equal(wordMult.expDiffMult, 1.4);
  assert.equal(wordMult.expTotalMult, 1.4);

  // Mystery chest pool always contains 3 crates with exactly 1 empty (0 gold, 0 exp) -> 1/3 chance of 0
  const emptySlotCounts = [0, 0, 0];
  const samples = 600;
  let seed = 42;
  const seededRng = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  for (let i = 0; i < samples; i++) {
    const pool = buildMysteryChestPool(200, 80, seededRng);
    assert.equal(pool.length, 3);
    const empties = pool.filter((c) => c.isEmpty && c.gold === 0 && c.exp === 0);
    assert.equal(empties.length, 1, 'Exactly 1 of 3 crates must yield 0 reward');
    const winners = pool.filter((c) => !c.isEmpty && c.gold > 0);
    assert.equal(winners.length, 2, 'The other 2 crates must grant positive rewards');
    for (const c of pool) {
      assert.ok(typeof c.shortTitle === 'string' && c.shortTitle.length > 0, 'Each crate must expose shortTitle for reveal');
      assert.ok(Array.isArray(c.detailLines) && c.detailLines.length > 0, 'Each crate must expose detailLines for unpicked reveal');
    }
    const jackpot = pool.find((c) => c.id === 'jackpot');
    assert.ok(jackpot && jackpot.detailLines.length === 2, 'Jackpot crate must show both gold and exp lines');
    assert.ok(jackpot.detailLines[0].includes(`+${jackpot.gold}`) && jackpot.detailLines[1].includes(`+${jackpot.exp}`));
    const goldCrate = pool.find((c) => c.id === 'gold');
    assert.ok(goldCrate && goldCrate.detailLines[0].includes(`+${goldCrate.gold}`));
    const emptyIdx = pool.findIndex((c) => c.isEmpty);
    emptySlotCounts[emptyIdx] += 1;
  }
  for (const cnt of emptySlotCounts) {
    assert.ok(cnt > samples * 0.24 && cnt < samples * 0.43, `Each slot must be ~1/3 empty, got ${cnt}/${samples}`);
  }
});

import { getUnitUpgradeCost } from '../../src/engine/storage.js';
import { MECHA_UNITS } from '../../src/data/gameData.js';
import { getUnitUpgradeCost as getPvzUnitUpgradeCost } from '../../src/pvz/storagePvz.js';
import { MECHA_UNITS as PVZ_MECHA_UNITS } from '../../src/pvz/gameDataPvz.js';

test('unit upgrade cost scales cumulatively with level and increases for higher base-price mechas across both modes', () => {
  const shield = MECHA_UNITS.find((u) => u.id === 'shield');
  const ace = MECHA_UNITS.find((u) => u.id === 'ace');

  // Starter free units and omitted unitDef preserve baseline 60 + (lv - 1) * 55
  for (let lv = 1; lv < 20; lv++) {
    const baseline = 60 + (lv - 1) * 55;
    assert.equal(getUnitUpgradeCost(lv), baseline);
    assert.equal(getUnitUpgradeCost(lv, shield), baseline);
    assert.equal(getUnitUpgradeCost(lv, 'beam'), baseline);
  }

  // Exact spot checks: higher base unlockGold scales both starting cost and per-level step
  assert.equal(getUnitUpgradeCost(1, 'falcon'), 75);
  assert.equal(getUnitUpgradeCost(1, 'missile'), 80);
  assert.equal(getUnitUpgradeCost(1, 'saber'), 90);
  assert.equal(getUnitUpgradeCost(1, 'funnel'), 100);
  assert.equal(getUnitUpgradeCost(1, ace), 120);
  assert.equal(getUnitUpgradeCost(19, shield), 1050);
  assert.equal(getUnitUpgradeCost(19, ace), 2100);

  // UnitDef object and unitId string must produce identical results
  for (const u of MECHA_UNITS) {
    for (let lv = 1; lv < 20; lv++) {
      assert.equal(getUnitUpgradeCost(lv, u), getUnitUpgradeCost(lv, u.id));
    }
  }

  // Strictly increases with level AND with base unlockGold; gap widens at higher levels
  const sortedByBase = [...MECHA_UNITS].sort((a, b) => a.unlockGold - b.unlockGold);
  for (let lv = 1; lv < 20; lv++) {
    for (let i = 1; i < sortedByBase.length; i++) {
      const prev = sortedByBase[i - 1];
      const curr = sortedByBase[i];
      const prevCost = getUnitUpgradeCost(lv, prev);
      const currCost = getUnitUpgradeCost(lv, curr);
      if (curr.unlockGold > prev.unlockGold) {
        assert.ok(
          currCost > prevCost,
          `Lv.${lv}: ${curr.id} (${currCost}) must cost more than ${prev.id} (${prevCost})`
        );
      } else {
        assert.equal(currCost, prevCost);
      }
    }
    if (lv > 1) {
      for (const u of MECHA_UNITS) {
        assert.ok(
          getUnitUpgradeCost(lv, u) > getUnitUpgradeCost(lv - 1, u),
          `${u.id} Lv.${lv} must cost more than Lv.${lv - 1}`
        );
      }
      const prevGap = getUnitUpgradeCost(lv - 1, ace) - getUnitUpgradeCost(lv - 1, shield);
      const currGap = getUnitUpgradeCost(lv, ace) - getUnitUpgradeCost(lv, shield);
      assert.ok(currGap > prevGap, `Ace-vs-shield upgrade cost gap must widen at Lv.${lv}`);
    }
  }

  // PvZ mode shares identical scaling for every shared unit
  for (const pvzUnit of PVZ_MECHA_UNITS) {
    for (let lv = 1; lv < 20; lv++) {
      assert.equal(
        getPvzUnitUpgradeCost(lv, pvzUnit),
        getUnitUpgradeCost(lv, pvzUnit.id),
        `PvZ ${pvzUnit.id} Lv.${lv} upgrade cost must stay synced with classic mode`
      );
      assert.equal(getPvzUnitUpgradeCost(lv, pvzUnit), getPvzUnitUpgradeCost(lv, pvzUnit.id));
    }
  }
});

test('keystone runes and paragon points sanitize cleanly through save export/import', () => {
  const s = createDefaultSave();
  s.level = 36;
  assert.equal(setKeystoneRune(s, 'a4', 'storm_boss'), true);
  assert.equal(setKeystoneRune(s, 'b4', 'fortress_heal'), true);
  assert.equal(setKeystoneRune(s, 'c4', 'overclock_cannon'), true);
  assert.equal(setKeystoneRune(s, 'a4', 'INVALID_RUNE'), false);
  allocateParagon(s, 'might', 4);
  allocateParagon(s, 'bastion', 2);

  const restored = importSaveCode(exportSaveCode(s));
  assert.equal(getKeystoneRune(restored, 'a4'), 'storm_boss');
  assert.equal(getKeystoneRune(restored, 'b4'), 'fortress_heal');
  assert.equal(getKeystoneRune(restored, 'c4'), 'overclock_cannon');
  assert.equal(restored.paragonPointsSpent.might, 4);
  assert.equal(restored.paragonPointsSpent.bastion, 2);

  const dirty = importSaveCode(exportSaveCode({
    level: 40,
    keystoneRunes: { a4: 'HACKED', b4: 'fortress_heal' },
    paragonPointsSpent: { might: 999, fortune: -5 },
  }));
  assert.equal(getKeystoneRune(dirty, 'a4'), 'storm_wide', 'Invalid rune must fallback to default');
  assert.equal(getKeystoneRune(dirty, 'b4'), 'fortress_heal');
  assert.equal(dirty.paragonPointsSpent.might, 50, 'Paragon rank must clamp to max 50');
  assert.equal(dirty.paragonPointsSpent.fortune, 0, 'Negative paragon rank must clamp to 0');
});

test('daily missions scale by progression tier (1.0x / 1.6x / 2.2x) and achievement copy/rewards align with endgame', () => {
  const normalSave = createDefaultSave();
  assert.equal(getProgressRewardScale(normalSave), 1.0);
  ensureDailyState(normalSave, '2027-01-02');
  assert.deepEqual(
    normalSave.daily.missions.map((m) => getDailyMissionRewardGold(normalSave, m)),
    [80, 100, 120]
  );
  normalSave.daily.streak = 1;
  assert.equal(getDailyBonusChestGold(normalSave), 160);

  const demonSave = createDefaultSave();
  demonSave.stageStars = { 9: 2 };
  assert.equal(getProgressRewardScale(demonSave), 1.6);
  ensureDailyState(demonSave, '2027-01-02');
  assert.deepEqual(
    demonSave.daily.missions.map((m) => getDailyMissionRewardGold(demonSave, m)),
    [130, 160, 190]
  );
  demonSave.daily.streak = 1;
  assert.equal(getDailyBonusChestGold(demonSave), 260);
  recordBattleDailyProgress(demonSave, { hits: 120, maxCombo: 25, kbMode: 'blind', accuracy: 95 }, '2027-01-02');
  const goldBeforeDemonClaim = demonSave.gold;
  assert.equal(claimDailyMission(demonSave, 'daily_keys', '2027-01-02'), true);
  assert.equal(demonSave.gold, goldBeforeDemonClaim + 130);
  const demonChest = claimDailyBonusChest(demonSave, '2027-01-02');
  assert.equal(demonSave.daily.streak, 2);
  assert.equal(demonChest.bonusGold, 270);

  const conquestSave = createDefaultSave();
  conquestSave.demonStageStars = { 4: 3 };
  assert.equal(getProgressRewardScale(conquestSave), 2.2);
  ensureDailyState(conquestSave, '2027-01-02');
  assert.deepEqual(
    conquestSave.daily.missions.map((m) => getDailyMissionRewardGold(conquestSave, m)),
    [180, 220, 260]
  );
  conquestSave.daily.streak = 10;
  assert.equal(getDailyBonusChestGold(conquestSave), 550);

  const blindAll = ACHIEVEMENTS.find((a) => a.id === 'blind_all_normal');
  assert.ok(blindAll && blindAll.desc.includes('普通 9 關'));
  assert.ok(!blindAll.desc.includes('普通 6 關'));

  const demonAllStars = ACHIEVEMENTS.find((a) => a.id === 'demon_all_stars');
  const conquestAllStars = ACHIEVEMENTS.find((a) => a.id === 'conquest_all_stars');
  assert.ok(conquestAllStars.rewardGold > demonAllStars.rewardGold);
  const conquestAchSum = ACHIEVEMENTS.filter((a) => a.category === '大陸').reduce((sum, a) => sum + a.rewardGold, 0);
  assert.equal(conquestAchSum, 8750);
});

test('P1 dynamic 3-tier daily missions, legacy daily normalization, diamond key promotion, and long-term achievements', () => {
  // 1. Tier selection scales with campaign progression and gold key count
  const t1 = createDefaultSave();
  assert.equal(getDailyMissionTier(t1), 1);
  ensureDailyState(t1, '2027-01-02');
  assert.equal(t1.daily.tier, 1);
  assert.equal(t1.daily.missions[2].id, 'daily_blind');

  const t2 = createDefaultSave();
  t2.stageStars = { 9: 1 };
  assert.equal(getDailyMissionTier(t2), 2);
  ensureDailyState(t2, '2027-01-02');
  assert.equal(t2.daily.tier, 2);
  assert.deepEqual(t2.daily.missions.map((m) => m.id), ['daily_keys', 'daily_combo', 'daily_drill']);

  // Tier 2 daily_drill accepts weak-zone drill, sprint 70+ hits, or blind clear with >=75% acc
  recordBattleDailyProgress(t2, { hits: 30, maxCombo: 10, typingZone: 'weak', accuracy: 70, kbMode: 'guide' }, '2027-01-02');
  assert.equal(t2.daily.missions[2].progress, 0, 'Low accuracy must not satisfy daily_drill');
  recordBattleDailyProgress(t2, { hits: 25, maxCombo: 10, typingZone: 'weak', accuracy: 82, kbMode: 'guide' }, '2027-01-02');
  assert.equal(t2.daily.missions[2].progress, 1, 'Weak-zone drill must satisfy daily_drill');

  const t3 = createDefaultSave();
  t3.demonStageStars = { 4: 2 };
  assert.equal(getDailyMissionTier(t3), 3);
  ensureDailyState(t3, '2027-01-02');
  assert.deepEqual(t3.daily.missions.map((m) => m.id), ['daily_keys', 'daily_combo', 'daily_blind_master']);
  // Tier 3 enforces >=80% accuracy on combo & master drill
  recordBattleDailyProgress(t3, { hits: 35, maxCombo: 40, kbMode: 'blind', accuracy: 78 }, '2027-01-02');
  assert.equal(t3.daily.missions[1].progress, 0);
  assert.equal(t3.daily.missions[2].progress, 0);
  recordBattleDailyProgress(t3, { hits: 115, maxCombo: 38, kbMode: 'guide', trainingKind: 'sprint', accuracy: 88 }, '2027-01-02');
  assert.equal(t3.daily.missions[1].progress, 35);
  assert.equal(t3.daily.missions[2].progress, 1);

  // Legacy daily save without tier infers tier from mission ids without losing progress
  const legacy = createDefaultSave();
  legacy.daily = {
    date: '2027-01-02',
    streak: 5,
    lastActiveDate: '2027-01-01',
    shieldAvailable: true,
    bonusClaimed: false,
    missions: [
      { id: 'daily_keys', progress: 60, claimed: false },
      { id: 'daily_combo', progress: 25, claimed: true },
      { id: 'daily_drill', progress: 1, claimed: false },
    ],
  };
  const norm = normalizeSave(legacy);
  assert.equal(norm.daily.tier, 2);
  assert.equal(norm.daily.missions[0].progress, 60);
  assert.equal(norm.daily.missions[1].claimed, true);
  assert.equal(norm.daily.missions[2].progress, 1);

  // 2. recordKeyStat promotes cleanly to diamond & unlocks diamond_keys_10 + streak_30 achievements
  const pSave = createDefaultSave();
  const sampleCodes = getZoneCodes('home', 'zh').slice(0, 10);
  let sawDiamond = false;
  for (const code of sampleCodes) {
    for (let i = 0; i < 60; i++) {
      const res = recordKeyStat(pSave, code, true, { isBlindMode: true, fromVirtual: false });
      if (res.newlyDiamond) sawDiamond = true;
    }
  }
  assert.equal(sawDiamond, true, 'Reaching 60 physical blind hits with 100% acc must trigger newlyDiamond');
  pSave.daily.streak = 30;
  const newly = evaluateAchievements(pSave);
  const newIds = new Set(newly.map((a) => a.id));
  assert.ok(newIds.has('diamond_keys_10'), '10 diamond keys must unlock diamond_keys_10');
  assert.ok(newIds.has('streak_30'), '30-day streak must unlock streak_30');
});
