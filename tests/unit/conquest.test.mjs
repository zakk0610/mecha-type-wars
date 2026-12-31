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
  recordConquestBattleActivity,
  isCacheRevealed,
  openConquestCache,
  claimRandomChest,
  applyConquestVictory,
  buildConquestStageConfig,
} from '../../src/engine/conquest.js';

function createUnlockedSave() {
  const save = createDefaultSave();
  save.stageStars[1] = 3;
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
    prevScale = node.enemyStatScale;

    const bossDef = ENEMY_TYPES[node.bossType];
    const isDouble = Boolean(node.doubleBoss || node.affix === 'twin_boss');
    const effBoost = isDouble ? node.bossScaleBoost * 0.68 : node.bossScaleBoost;
    const hpScale = effBoost * (bossDef.isBoss ? 1 : 2.6 * node.enemyStatScale);
    const singleBossHp = Math.round(bossDef.hp * hpScale);
    const totalBossHp = isDouble ? singleBossHp * 2 : singleBossHp;
    assert.ok(
      totalBossHp > prevBossTotalHp,
      `Boss total HP must stay monotonic: ${node.id} (${totalBossHp}) <= prev (${prevBossTotalHp})`
    );
    prevBossTotalHp = totalBossHp;
    totalFirstGold += node.rewardGold;
  }

  assert.equal(totalFirstGold, 7660, '18 strongholds base first-capture gold must stay tightly budgeted at 7,660 G');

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
});

test('conquest fog-of-war reveals dual branches and hidden caches, and caps permanent bonuses strictly', () => {
  const save = createDefaultSave();
  assert.equal(isConquestUnlocked(save), false, 'Locked before clearing Normal Stage 1');

  save.stageStars[1] = 2;
  assert.equal(isConquestUnlocked(save), true, 'Unlocks after clearing Normal Stage 1');
  assert.equal(getNodeState(save, 'c1_outpost'), 'available');
  assert.equal(getNodeState(save, 'c1_bridge'), 'fog');
  assert.equal(getNodeState(save, 'c1_valley'), 'fog');
  assert.equal(isCacheRevealed(save, 'cache_r1_1'), false);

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
  assert.equal(opened.gold, 45);
  assert.equal(save.gold, goldBefore + 45);
  assert.equal(openConquestCache(save, 'cache_r1_1'), null);

  // Capture all 18 strongholds -> verify strict bonus caps
  for (const node of CONQUEST_STRONGHOLDS) {
    save.conquest.captured[node.id] = { stars: 3, leader: 'shield' };
  }
  save.conquest.activeAlerts = [];
  assert.equal(isRegionUnlocked(save, 'r4'), true);
  assert.equal(isRegionCleared(save, 'r4'), true);

  const maxBonuses = getConquestBonuses(save);
  assert.equal(maxBonuses.atkBonus, 0.07);
  assert.equal(maxBonuses.hpBonus, 0.1);
  assert.equal(maxBonuses.typingBonus, 0.07);
  assert.equal(maxBonuses.cannonDmgBonus, 0.1);
  assert.equal(maxBonuses.keyEnergyBonus, 2);
  assert.equal(maxBonuses.fortuneBonus, 0.06);
  assert.equal(maxBonuses.expBonus, 0.06);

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
  assert.equal(withAlert.atkBonus, 0.03, 'Region 1 +3% atk mastery stays active while c1_outpost +0.8% is paused');
  assert.equal(withAlert.pausedCount, 1);

  // Defend the alert -> perk immediately restored & defense counted
  const defStage = buildConquestStageConfig(save, 'c1_outpost');
  assert.equal(defStage.conquestRunType, 'defense');
  assert.equal(defStage.conquestDefenseRewardEligible, true);
  const defOutcome = applyConquestVictory(save, defStage, { victory: true, stars: 3 }, '2027-02-02');
  assert.equal(defOutcome.defenseCleared, true);
  assert.equal(save.conquest.weeklyDefenses, 1);
  assert.equal(save.conquest.totalDefenses, 1);
  assert.equal(getConquestBonuses(save).atkBonus, 0.038);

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

  // Spamming low accuracy (50%) does NOT qualify supply or spawn drifting chest
  const spamRes = recordConquestBattleActivity(
    save,
    { victory: false, hits: 50, accuracy: 50 },
    today,
    () => 0.01
  );
  assert.equal(spamRes.spawnedChest, null);
  assert.equal(getConquestSupplyInfo(save, today).canClaim, false);

  // Genuine typing >= 40 hits with >= 70% accuracy qualifies supply & can spawn drifting chest
  const legitRes = recordConquestBattleActivity(
    save,
    { victory: false, hits: 42, accuracy: 82 },
    today,
    () => 0.01
  );
  assert.ok(legitRes.spawnedChest, 'Legit battle can spawn a drifting chest on captured territory');
  info = getConquestSupplyInfo(save, today);
  assert.equal(info.canClaim, true);
  assert.equal(info.gold, 40); // 30 + 1 * 10

  const goldBefore = save.gold;
  const claimed = claimConquestSupply(save, today);
  assert.equal(claimed.gold, 40);
  assert.equal(save.gold, goldBefore + 40);
  assert.equal(claimConquestSupply(save, today), null, 'Cannot claim twice on same day');

  // Rewinding clock backwards to yesterday MUST NOT re-enable supply claim
  recordConquestBattleActivity(save, { victory: true, hits: 50, accuracy: 95 }, '2027-01-09', () => 0.99);
  assert.equal(getConquestSupplyInfo(save, '2027-01-09').canClaim, false);

  // Claiming drifting chest respects weekly cap of 3 & unlocks conquest_treasure_3 achievement
  for (let i = 0; i < CONQUEST_WEEKLY_CHEST_CAP; i++) {
    save.conquest.randomChest = { nodeId: 'c1_outpost', regionId: 'r1', gold: 40 };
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

  // Max 18/18 supply chest is strictly hard-capped at 310 G
  for (const n of CONQUEST_STRONGHOLDS) {
    save.conquest.captured[n.id] = { stars: 3, leader: 'shield' };
  }
  save.conquest.activeAlerts = [];
  const maxSupply = getConquestSupplyInfo(save, '2027-01-12');
  assert.equal(maxSupply.gold, 310);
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
  assert.equal(isConquestUnlocked(restored), true);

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

  // ISO week key sanity check
  assert.match(getIsoWeekKey('2027-01-01'), /^\d{4}-W\d{2}$/);
  assert.equal(isNodeAvailable(restored, 'c1_outpost'), true);
});
