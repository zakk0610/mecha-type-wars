import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  CONQUEST_AFFIXES,
  CONQUEST_REGIONS,
  CONQUEST_STRONGHOLDS,
  CONQUEST_CACHES,
  CONQUEST_WEEKLY_DEFENSE_CAP,
  CONQUEST_WEEKLY_CHEST_CAP,
} from '../../src/data/conquestData.js';
import { ENEMY_TYPES, STAGE_GIMMICKS } from '../../src/data/gameData.js';
import { getBgmTrackForStage } from '../../src/engine/bgmTracks.js';
import {
  createDefaultSave,
  exportSaveCode,
  importSaveCode,
  evaluateAchievements,
} from '../../src/engine/storage.js';
import {
  getIsoWeekKey,
  normalizeConquestSave,
  isConquestUnlocked,
  isNodeCaptured,
  isNodeAvailable,
  getNodeState,
  isRegionUnlocked,
  isRegionCleared,
  ensureConquestState,
  getActiveAlerts,
  getConquestBonuses,
  getConquestSupplyInfo,
  claimConquestSupply,
  getWeeklyAlertClearInfo,
  claimWeeklyAlertClearBonus,
  pickDefaultConquestLeader,
  cycleConquestNodeLeader,
  recordConquestBattleActivity,
  isCacheRevealed,
  openConquestCache,
  claimRandomChest,
  applyConquestVictory,
  buildConquestStageConfig,
  getConquestNoticeSummary,
  pickDriftingChestCoords,
} from '../../src/engine/conquest.js';

function createUnlockedSave() {
  const save = createDefaultSave();
  save.demonStageStars = { 4: 3 };
  return save;
}

test('conquest static data has 4 regions, 18 connected strongholds, 100% reused assets, and monotonic boss HP', () => {
  assert.equal(CONQUEST_REGIONS.length, 4);
  assert.equal(CONQUEST_STRONGHOLDS.length, 18);
  assert.equal(CONQUEST_CACHES.length, 6);

  const ids = new Set();
  const numIds = new Set();
  const nodeMap = new Map(CONQUEST_STRONGHOLDS.map((n) => [n.id, n]));
  const regionIds = new Set(CONQUEST_REGIONS.map((r) => r.id));

  let prevBossTotalHp = 0;
  let prevScale = 0;
  let prevGold = 0;
  let totalFirstGold = 0;

  for (const node of CONQUEST_STRONGHOLDS) {
    assert.ok(!ids.has(node.id), `Duplicate stronghold id ${node.id}`);
    assert.ok(!numIds.has(node.numId), `Duplicate stronghold numId ${node.numId}`);
    ids.add(node.id);
    numIds.add(node.numId);
    assert.ok(regionIds.has(node.regionId), `Invalid regionId on ${node.id}`);
    assert.ok(node.stageTier >= 1 && node.stageTier <= 8, `stageTier must stay 1..8 on ${node.id}`);

    // Asset & BGM reuse check
    const baseTheme = node.theme.startsWith('demon_') ? node.theme.slice(6) : node.theme;
    const bgPath = path.resolve('src/assets/backgrounds', `bg_${baseTheme}.webp`);
    assert.ok(fs.existsSync(bgPath), `Missing background asset for theme ${node.theme}: ${bgPath}`);
    assert.ok(getBgmTrackForStage(node), `Missing BGM track for theme ${node.theme}`);
    assert.ok(!node.gimmick || STAGE_GIMMICKS[node.gimmick], `Invalid gimmick ${node.gimmick}`);
    assert.ok(!node.affix || CONQUEST_AFFIXES[node.affix], `Invalid affix ${node.affix}`);
    assert.ok(ENEMY_TYPES[node.bossType], `Invalid bossType ${node.bossType}`);
    for (const w of node.waves) {
      assert.ok(ENEMY_TYPES[w.type], `Invalid wave enemy ${w.type} in ${node.id}`);
    }
    for (const req of node.requires) {
      assert.ok(nodeMap.has(req), `Invalid prerequisite ${req} in ${node.id}`);
    }

    // Strict monotonic difficulty & boss HP verification (exact BattleEngine formula)
    assert.ok(node.enemyStatScale > prevScale, `enemyStatScale must increase on ${node.id}`);
    assert.ok(node.enemyStatScale > 6.3, `enemyStatScale must stay strictly above Demon 4 (6.3) on ${node.id}`);
    prevScale = node.enemyStatScale;

    const bossDef = ENEMY_TYPES[node.bossType];
    const isDouble = Boolean(node.doubleBoss || node.affix === 'twin_boss');
    const effBoost = isDouble ? node.bossScaleBoost * 0.68 : node.bossScaleBoost;
    const hpScale = effBoost * (bossDef.isBoss ? 1 : 2.6 * node.enemyStatScale);
    const singleBossHp = Math.round(bossDef.hp * hpScale);
    const totalBossHp = isDouble ? singleBossHp * 2 : singleBossHp;
    assert.ok(totalBossHp > 35220, `Boss total HP on ${node.id} (${totalBossHp}) must stay above Demon 4 (35220)`);
    assert.ok(
      totalBossHp > prevBossTotalHp,
      `Boss total HP must stay monotonic: ${node.id} (${totalBossHp}) <= prev (${prevBossTotalHp})`
    );
    prevBossTotalHp = totalBossHp;
    assert.ok(node.rewardGold > prevGold, `rewardGold must stay monotonic: ${node.id} (${node.rewardGold}) <= prev (${prevGold})`);
    prevGold = node.rewardGold;
    totalFirstGold += node.rewardGold;
  }

  assert.equal(totalFirstGold, 32720, '18 strongholds base first-capture gold must total 32,720 G');

  // BFS reachability from entry node c1_outpost
  const reached = new Set(['c1_outpost']);
  let grew = true;
  while (grew) {
    grew = false;
    for (const n of CONQUEST_STRONGHOLDS) {
      if (reached.has(n.id)) continue;
      if (n.requires.some((r) => reached.has(r))) {
        reached.add(n.id);
        grew = true;
      }
    }
  }
  assert.equal(reached.size, 18, 'All 18 strongholds must be reachable from c1_outpost');

  for (const c of CONQUEST_CACHES) {
    assert.ok(nodeMap.has(c.revealAfter), `Invalid cache revealAfter ${c.revealAfter}`);
    assert.ok(regionIds.has(c.regionId), `Invalid cache regionId ${c.regionId}`);
  }

  // Dedicated 2.5D regional map WebPs exist, have valid headers, and stay under 100 KB
  for (const name of ['map_r1_plains.webp', 'map_r2_harbor.webp', 'map_r3_islands.webp', 'map_r4_abyss.webp']) {
    const fp = path.resolve('src/assets/backgrounds', name);
    assert.ok(fs.existsSync(fp), `Missing conquest map asset: ${fp}`);
    const buf = fs.readFileSync(fp);
    assert.ok(buf.length > 4096, `Conquest map asset unexpectedly small: ${fp}`);
    assert.ok(buf.length < 100_000, `Conquest map asset exceeds 100KB inline limit: ${fp} (${buf.length}B)`);
    assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF', `Invalid RIFF header: ${fp}`);
    assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP', `Invalid WEBP header: ${fp}`);
  }
});

test('conquest fog-of-war reveals dual branches and hidden caches, and caps permanent bonuses strictly', () => {
  const save = createDefaultSave();
  save.stageStars = { 1: 3, 2: 3, 3: 3, 4: 3, 5: 3, 6: 3, 7: 3, 8: 3 };
  save.demonStageStars = { 1: 3, 2: 3, 3: 3 };
  assert.equal(isConquestUnlocked(save), false, 'Locked across Normal 1-8 and Demon 1-3');

  save.demonStageStars[4] = 1;
  assert.equal(isConquestUnlocked(save), true, 'Unlocks after clearing Demon Stage 4');
  assert.equal(getNodeState(save, 'c1_outpost'), 'available');
  assert.equal(getNodeState(save, 'c1_bridge'), 'fog');
  assert.equal(getNodeState(save, 'c1_valley'), 'fog');
  assert.equal(isCacheRevealed(save, 'cache_r1_1'), false);

  // Legacy save compatibility: already having a captured stronghold keeps map unlocked even without Demon 4
  const legacyCaptured = createDefaultSave();
  legacyCaptured.conquest.captured.c1_outpost = { stars: 1, leader: 'shield' };
  assert.equal(isConquestUnlocked(legacyCaptured), true, 'Legacy captured strongholds remain unlocked');

  // Capture c1_outpost -> reveals both c1_bridge and c1_valley + hidden cache_r1_1
  const stage1 = buildConquestStageConfig(save, 'c1_outpost');
  const outcome = applyConquestVictory(save, stage1, { victory: true, stars: 3 }, '2027-01-05');
  assert.equal(outcome.firstCapture, true);
  assert.ok(outcome.newlyRevealedIds.includes('c1_bridge'));
  assert.ok(outcome.newlyRevealedIds.includes('c1_valley'));
  assert.equal(getNodeState(save, 'c1_bridge'), 'available');
  assert.equal(getNodeState(save, 'c1_valley'), 'available');
  assert.equal(isCacheRevealed(save, 'cache_r1_1'), true);

  // Hidden cache can be opened once and never twice
  const goldBefore = save.gold;
  const opened = openConquestCache(save, 'cache_r1_1');
  assert.equal(opened.gold, 500);
  assert.equal(save.gold, goldBefore + 500);
  assert.equal(openConquestCache(save, 'cache_r1_1'), null);

  // Capture all 18 strongholds -> verify strict bonus caps
  for (const node of CONQUEST_STRONGHOLDS) {
    save.conquest.captured[node.id] = { stars: 3, leader: 'shield' };
  }
  save.conquest.activeAlerts = [];
  assert.equal(isRegionUnlocked(save, 'r4'), true);
  assert.equal(isRegionCleared(save, 'r4'), true);

  const maxBonuses = getConquestBonuses(save);
  assert.equal(maxBonuses.atkBonus, 0.08);
  assert.equal(maxBonuses.hpBonus, 0.11);
  assert.equal(maxBonuses.typingBonus, 0.08);
  assert.equal(maxBonuses.cannonDmgBonus, 0.12);
  assert.equal(maxBonuses.keyEnergyBonus, 2);
  assert.equal(maxBonuses.fortuneBonus, 0.08);
  assert.equal(maxBonuses.expBonus, 0.08);

  // Evaluate conquest achievements
  evaluateAchievements(save);
  assert.ok(save.achievements.includes('conquest_first'));
  assert.ok(save.achievements.includes('conquest_region'));
  assert.ok(save.achievements.includes('conquest_all'));
});

test('weekly counterattacks are strictly zero-penalty, pause only 1 node perk, and cap rewards at 2/week', () => {
  const save = createUnlockedSave();
  save.conquest.captured.c1_outpost = { stars: 3, leader: 'shield' };

  // < 2 nodes -> no alerts
  ensureConquestState(save, '2027-01-05');
  assert.equal(getActiveAlerts(save).length, 0);

  // >= 2 nodes -> 1 alert
  save.conquest.captured.c1_bridge = { stars: 2, leader: 'beam' };
  ensureConquestState(save, '2027-01-05');
  const alertsW1 = getActiveAlerts(save);
  assert.equal(alertsW1.length, 1);

  // Ignore alert across 4 weeks -> captured nodes & stars are NEVER revoked
  ensureConquestState(save, '2027-02-02');
  assert.equal(isNodeCaptured(save, 'c1_outpost'), true);
  assert.equal(isNodeCaptured(save, 'c1_bridge'), true);
  assert.equal(save.conquest.captured.c1_outpost.stars, 3);
  assert.equal(save.conquest.captured.c1_bridge.stars, 2);

  // Active alert pauses ONLY the attacked node's perk, keeping region mastery intact
  for (const n of CONQUEST_STRONGHOLDS.filter((x) => x.regionId === 'r1')) {
    save.conquest.captured[n.id] = { stars: 3, leader: 'shield' };
  }
  save.conquest.activeAlerts = [{ id: 'c1_outpost', affix: 'air_raid', cleared: false }];
  const withAlert = getConquestBonuses(save);
  assert.equal(withAlert.atkBonus, 0.04, 'Region 1 +4% atk mastery stays active while c1_outpost +0.8% is paused');
  assert.equal(withAlert.pausedCount, 1);

  // Defend the alert -> perk immediately restored & defense counted
  const defStage = buildConquestStageConfig(save, 'c1_outpost');
  assert.equal(defStage.conquestRunType, 'defense');
  assert.equal(defStage.conquestDefenseRewardEligible, true);
  const defOutcome = applyConquestVictory(save, defStage, { victory: true, stars: 3 }, '2027-02-02');
  assert.equal(defOutcome.defenseCleared, true);
  assert.equal(save.conquest.weeklyDefenses, 1);
  assert.equal(save.conquest.totalDefenses, 1);
  assert.equal(getConquestBonuses(save).atkBonus, 0.048);

  // Weekly alert full-clear bonus chest unlocked once all weekly alerts are cleared
  const clearInfo = getWeeklyAlertClearInfo(save, '2027-02-02');
  assert.equal(clearInfo.canClaim, true);
  assert.equal(clearInfo.gold, 1000); // 800 base + 1 cleared region * 200
  const goldBeforeClear = save.gold;
  const clearClaimed = claimWeeklyAlertClearBonus(save, '2027-02-02');
  assert.equal(clearClaimed.gold, 1000);
  assert.equal(save.gold, goldBeforeClear + 1000);
  assert.equal(claimWeeklyAlertClearBonus(save, '2027-02-02'), null, 'Cannot claim weekly clear chest twice');

  // Building stage again after clearing alert switches to replay, preventing repeat defense farming
  const afterDefStage = buildConquestStageConfig(save, 'c1_outpost');
  assert.equal(afterDefStage.conquestRunType, 'replay');

  // >= 8 nodes -> spawns up to 2 alerts on a new week, capped at CONQUEST_WEEKLY_DEFENSE_CAP
  for (const n of CONQUEST_STRONGHOLDS.slice(0, 9)) {
    save.conquest.captured[n.id] = { stars: 3, leader: 'shield' };
  }
  ensureConquestState(save, '2027-02-15');
  assert.equal(getActiveAlerts(save).length, CONQUEST_WEEKLY_DEFENSE_CAP);
});

test('frontline supply and drifting chests enforce Anti-AFK accuracy/hits and monotonic date anti-clock-rewind', () => {
  const save = createUnlockedSave();
  save.conquest.captured.c1_outpost = { stars: 3, leader: 'shield' };
  const today = '2027-01-10';
  ensureConquestState(save, today);

  // Before typing today -> cannot claim
  let info = getConquestSupplyInfo(save, today);
  assert.equal(info.canClaim, false);
  assert.equal(claimConquestSupply(save, today), null);

  // Spamming low accuracy (50%) does NOT qualify supply or spawn drifting chest, and returns friendly hint flag
  const spamRes = recordConquestBattleActivity(
    save,
    { victory: false, hits: 50, accuracy: 50 },
    today,
    () => 0.01
  );
  assert.equal(spamRes.spawnedChest, null);
  assert.equal(spamRes.supplySkippedLowAccuracy, true);
  assert.equal(getConquestSupplyInfo(save, today).canClaim, false);

  // Genuine typing >= 40 hits with >= 70% accuracy qualifies supply & can spawn drifting chest
  const legitRes = recordConquestBattleActivity(
    save,
    { victory: false, hits: 42, accuracy: 82 },
    today,
    () => 0.01
  );
  assert.ok(legitRes.spawnedChest, 'Legit battle can spawn a drifting chest on captured territory');
  assert.ok(legitRes.spawnedChest.gold >= 400 && legitRes.spawnedChest.gold <= 500, `R1 drifting chest should be 400..500 G, got ${legitRes.spawnedChest.gold}`);
  info = getConquestSupplyInfo(save, today);
  assert.equal(info.canClaim, true);
  assert.equal(info.gold, 280); // 240 + 1 * 40

  const goldBefore = save.gold;
  const claimed = claimConquestSupply(save, today);
  assert.equal(claimed.gold, 280);
  assert.equal(save.gold, goldBefore + 280);
  assert.equal(claimConquestSupply(save, today), null, 'Cannot claim twice on same day');

  // Rewinding clock backwards to yesterday MUST NOT re-enable supply claim
  recordConquestBattleActivity(save, { victory: true, hits: 50, accuracy: 95 }, '2027-01-09', () => 0.99);
  assert.equal(getConquestSupplyInfo(save, '2027-01-09').canClaim, false);

  // Claiming drifting chest respects weekly cap of 3 & unlocks conquest_treasure_3 achievement
  for (let i = 0; i < CONQUEST_WEEKLY_CHEST_CAP; i++) {
    save.conquest.randomChest = { nodeId: 'c1_outpost', regionId: 'r1', gold: 180 };
    assert.ok(claimRandomChest(save, today));
  }
  assert.equal(save.conquest.weeklyChestsFound, CONQUEST_WEEKLY_CHEST_CAP);
  assert.equal(save.conquest.totalChestsOpened, 3);
  evaluateAchievements(save);
  assert.ok(save.achievements.includes('conquest_treasure_3'));
  const blocked = recordConquestBattleActivity(
    save,
    { victory: true, hits: 40, accuracy: 95 },
    today,
    () => 0.01
  );
  assert.equal(blocked.spawnedChest, null, 'No drifting chest after weekly cap reached');

  // Max 18/18 supply chest is strictly hard-capped at 1400 G
  for (const n of CONQUEST_STRONGHOLDS) {
    save.conquest.captured[n.id] = { stars: 3, leader: 'shield' };
  }
  save.conquest.activeAlerts = [];
  const maxSupply = getConquestSupplyInfo(save, '2027-01-12');
  assert.equal(maxSupply.gold, 1400);
});

test('legacy MTW1- save without conquest imports cleanly and normalizeConquestSave sanitizes forged fields', () => {
  const legacy = createDefaultSave();
  legacy.level = 9;
  legacy.gold = 777;
  legacy.stageStars = { 1: 3, 2: 2 };
  delete legacy.conquest;

  const code = exportSaveCode(legacy);
  const restored = importSaveCode(code);
  assert.equal(restored.level, 9);
  assert.equal(restored.gold, 777);
  assert.equal(restored.stageStars[1], 3);
  assert.deepEqual(restored.conquest.captured, {});
  assert.equal(isConquestUnlocked(restored), false, 'Legacy save without Demon 4 or captured nodes stays locked');

  const legacyDemon4 = createDefaultSave();
  legacyDemon4.demonStageStars = { 4: 2 };
  delete legacyDemon4.conquest;
  const restoredDemon4 = importSaveCode(exportSaveCode(legacyDemon4));
  assert.equal(isConquestUnlocked(restoredDemon4), true, 'Legacy save with Demon 4 clears unlocks conquest');

  const sanitized = normalizeConquestSave({
    captured: {
      c1_outpost: { stars: 99, leader: 'forged_unit' },
      fake_node: { stars: 3, leader: 'shield' },
      c1_bridge: { stars: 0, leader: 'beam' },
    },
    openedCaches: ['cache_r1_1', 'cache_r1_1', 'fake_cache'],
    supplyLastClaimDate: 'not-a-date',
    alertWeekKey: '2027-W999',
    activeAlerts: [
      { id: 'c1_outpost', affix: 'air_raid', cleared: false },
      { id: 'c1_valley', affix: 'air_raid', cleared: false }, // uncaptured -> pruned
      { id: 'c1_outpost', affix: 'fake_affix', cleared: false }, // duplicate/invalid -> pruned
    ],
    weeklyDefenses: 999,
    randomChest: { nodeId: 'c1_valley', regionId: 'r1', gold: 99999 }, // uncaptured -> pruned
  });

  assert.deepEqual(sanitized.captured, { c1_outpost: { stars: 3, leader: 'shield' } });
  assert.deepEqual(sanitized.openedCaches, ['cache_r1_1']);
  assert.equal(sanitized.supplyLastClaimDate, '');
  assert.equal(sanitized.alertWeekKey, '');
  assert.equal(sanitized.activeAlerts.length, 1);
  assert.equal(sanitized.weeklyDefenses, CONQUEST_WEEKLY_DEFENSE_CAP);
  assert.equal(sanitized.randomChest, null);

  // Legacy 180 G drifting chest remains valid and high forged values clamp to 950 G
  const legacyChest = normalizeConquestSave({
    captured: { c1_outpost: { stars: 2, leader: 'shield' } },
    randomChest: { nodeId: 'c1_outpost', regionId: 'r1', gold: 180 },
  });
  assert.equal(legacyChest.randomChest.gold, 180);
  const clampedChest = normalizeConquestSave({
    captured: { c1_outpost: { stars: 2, leader: 'shield' } },
    randomChest: { nodeId: 'c1_outpost', regionId: 'r1', gold: 9999 },
  });
  assert.equal(clampedChest.randomChest.gold, 950);

  // ISO week key sanity check
  assert.match(getIsoWeekKey('2027-01-01'), /^\d{4}-W\d{2}$/);
  assert.equal(isNodeAvailable(restoredDemon4, 'c1_outpost'), true);
});

test('conquest v2 fixes: no same-second alert on just-captured 2nd node, first-visit notice dot, leader cycle, doubleBoss defense consistency & chest clearance', () => {
  const save = createUnlockedSave();

  // First-visit badge lights up immediately after clearing Normal S1
  const firstNotice = getConquestNoticeSummary(save, '2027-01-05');
  assert.equal(firstNotice.hasNotice, true);
  assert.equal(firstNotice.needsFirstVisit, true);

  // Leader selection favors highest-level mecha in deck
  save.unlockedUnits = ['shield', 'beam', 'falcon'];
  save.deck = ['shield', 'beam', 'falcon'];
  save.unitLevels.shield = 1;
  save.unitLevels.beam = 4;
  save.unitLevels.falcon = 3;
  assert.equal(pickDefaultConquestLeader(save), 'beam');

  // Capture c1_outpost (1st node) -> reveals hidden cache_r1_1 in outcome
  const s1 = buildConquestStageConfig(save, 'c1_outpost');
  const out1 = applyConquestVictory(save, s1, { victory: true, stars: 3 }, '2027-01-05');
  assert.equal(save.conquest.captured.c1_outpost.leader, 'beam');
  assert.ok(out1.newlyRevealedCaches.some((c) => c.id === 'cache_r1_1'));

  // Capture c1_bridge (2nd node) -> alert MUST NOT target c1_bridge (just captured!)
  const s2 = buildConquestStageConfig(save, 'c1_bridge');
  applyConquestVictory(save, s2, { victory: true, stars: 2 }, '2027-01-05');
  const alerts = getActiveAlerts(save);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].id, 'c1_outpost', 'Initial alert must pick an older stronghold, never the node just captured');

  // Cycling flag bearer rotates cleanly across deck/unlocked units
  const nextLeader = cycleConquestNodeLeader(save, 'c1_outpost');
  assert.equal(nextLeader, 'falcon');

  // Double-boss node hit by non-twin_boss alert must NOT force doubleBoss during counterattack
  save.conquest.captured.c2_admiral = { stars: 3, leader: 'beam' };
  save.conquest.activeAlerts = [{ id: 'c2_admiral', affix: 'air_raid', cleared: false }];
  const defAdmiral = buildConquestStageConfig(save, 'c2_admiral');
  assert.equal(defAdmiral.conquestAffix, 'air_raid');
  assert.equal(defAdmiral.doubleBoss, false);

  // Drifting chest coordinates stay clear of node bodies and hidden caches in all 4 regions
  for (const r of CONQUEST_REGIONS) {
    const rNodes = CONQUEST_STRONGHOLDS.filter((n) => n.regionId === r.id);
    const rCaches = CONQUEST_CACHES.filter((c) => c.regionId === r.id);
    for (const anchor of rNodes) {
      const pos = pickDriftingChestCoords(rNodes, rCaches, anchor, { x: 866, y: 205 });
      assert.ok(pos.x >= 60 && pos.x <= 860, `Chest X out of bounds in ${r.id}`);
      assert.ok(pos.y >= 50 && pos.y <= 340, `Chest Y out of bounds in ${r.id}`);
      for (const n of rNodes) {
        const minDist = (n.isRegionBoss ? 40 : 35) + 24;
        assert.ok(
          Math.hypot(pos.x - n.x, pos.y - n.y) >= minDist,
          `Drifting chest too close to node ${n.id} from anchor ${anchor.id}`
        );
      }
    }
  }
});

test('long-term conquest achievements unlock for all 6 caches, 3 weekly clear chests, and 18 three-star strongholds', () => {
  const save = createUnlockedSave();
  for (const n of CONQUEST_STRONGHOLDS) {
    save.conquest.captured[n.id] = { stars: 3, leader: 'shield' };
  }
  save.conquest.captured.c4_crown.stars = 2;
  save.conquest.openedCaches = CONQUEST_CACHES.map((c) => c.id);
  evaluateAchievements(save);

  assert.ok(save.achievements.includes('conquest_all_caches'), 'All 6 opened caches must unlock conquest_all_caches');
  assert.equal(save.achievements.includes('conquest_all_stars'), false, '17 three-star + 1 two-star must not unlock conquest_all_stars');
  assert.equal(save.achievements.includes('conquest_weekly_clear_3'), false);

  save.conquest.captured.c4_crown.stars = 3;
  // Claim weekly guard clear bonus across 3 distinct ISO weeks
  const weeks = ['2027-03-01', '2027-03-08', '2027-03-15'];
  for (const day of weeks) {
    ensureConquestState(save, day);
    save.conquest.activeAlerts = [{ id: 'c1_outpost', affix: 'air_raid', cleared: true }];
    assert.ok(claimWeeklyAlertClearBonus(save, day));
  }
  assert.equal(save.conquest.totalWeeklyClearClaims, 3);
  evaluateAchievements(save);
  assert.ok(save.achievements.includes('conquest_all_stars'));
  assert.ok(save.achievements.includes('conquest_weekly_clear_3'));

  // normalizeConquestSave clamps & backfills totalWeeklyClearClaims when weeklyAlertClearClaimedWeek exists
  const backfilled = normalizeConquestSave({
    weeklyAlertClearClaimedWeek: '2027-W10',
    totalWeeklyClearClaims: 0,
  });
  assert.equal(backfilled.totalWeeklyClearClaims, 1);

  const clamped = normalizeConquestSave({
    totalWeeklyClearClaims: -5,
  });
  assert.equal(clamped.totalWeeklyClearClaims, 0);
});

test('conquest map SVG labels and coin-burst labels maintain readable font sizes', () => {
  const mapSrc = fs.readFileSync(path.resolve('src/ui/conquestMap.js'), 'utf8');
  const labelLines = mapSrc
    .split('\n')
    .filter((line) => /未探索|隱藏寶箱|漂流寶箱|\$\{node\.name\}|\$\{nextUnlocked \? nextRegion\.name/.test(line) && line.includes('font-size='));
  assert.ok(labelLines.length >= 5, 'Expected all conquest map SVG label lines to be checked');
  for (const line of labelLines) {
    const match = line.match(/font-size="([\d.]+)"/);
    assert.ok(match, `Missing numeric font-size in: ${line.trim()}`);
    assert.ok(Number(match[1]) >= 15, `SVG label font-size must be >= 15 for scaled readability, got ${match[1]} in: ${line.trim()}`);
  }

  const cssSrc = fs.readFileSync(path.resolve('src/style.css'), 'utf8');
  const coinLabelMatch = cssSrc.match(/\.cq-coin-label\s*\{[^}]*font-size:\s*([\d.]+)px/);
  assert.ok(coinLabelMatch, '.cq-coin-label must specify font-size');
  assert.ok(Number(coinLabelMatch[1]) >= 13, `.cq-coin-label must be >= 13px, got ${coinLabelMatch[1]}px`);
});
