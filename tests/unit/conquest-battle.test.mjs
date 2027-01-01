import test from 'node:test';
import assert from 'node:assert/strict';

import { STAGES, DEMON_STAGES, getEnemyBasePassiveStats } from '../../src/data/gameData.js';
import { CONQUEST_STRONGHOLDS, CONQUEST_DEFENSE_REWARD_MULT } from '../../src/data/conquestData.js';
import { createDefaultSave } from '../../src/engine/storage.js';
import { buildConquestStageConfig } from '../../src/engine/conquest.js';
import { BattleEngine } from '../../src/engine/battle.js';

function createMaxedConquestSave() {
  const save = createDefaultSave();
  save.level = 25;
  save.stageStars = { 1: 3, 2: 3, 3: 3, 4: 3, 5: 3, 6: 3, 7: 3, 8: 3 };
  save.unlockedUnits = ['shield', 'beam', 'falcon', 'missile', 'saber', 'funnel', 'ace'];
  save.deck = ['shield', 'beam', 'missile', 'saber', 'ace'];
  for (const id of save.unlockedUnits) {
    save.unitLevels[id] = 10;
  }
  save.statPointsSpent = { atk: 12, def: 12, spd: 12, eco: 12 };
  save.talentRanks = { a1: 3, a2: 3, a3: 2, b1: 3, b2: 3, c1b: 3, c3: 2 };
  save.talents = Object.keys(save.talentRanks);
  for (const n of CONQUEST_STRONGHOLDS) {
    save.conquest.captured[n.id] = { stars: 3, leader: 'shield' };
  }
  save.conquest.activeAlerts = [];
  return save;
}

test('BattleEngine preserves conquest typingBonus across setKbMode switches and uses conquestTier safely', () => {
  const save = createMaxedConquestSave();
  const stage = buildConquestStageConfig(save, 'c1_outpost');
  const engine = new BattleEngine(stage, save, null, {
    onHudUpdate: () => {},
    onBattleEnd: () => {},
    onKeyFeedback: () => {},
    onExpGain: () => {},
  });

  assert.equal(engine.isConquest, true);
  assert.equal(engine.isDemon, false);
  assert.equal(engine.stageTier, 6, 'stageTier must use conquestTier (6), never numId (301)');
  assert.equal(engine.typingDmgBonus, 1.08);
  assert.ok(engine.conquestBanner?.title?.includes('據點攻堅'), 'Non-affix conquest node should still show opening banner');

  engine.setKbMode('fade');
  assert.equal(Number(engine.typingDmgBonus.toFixed(4)), 1.18, 'fade +10% + conquest +8%');
  engine.setKbMode('blind');
  assert.equal(Number(engine.typingDmgBonus.toFixed(4)), 1.28, 'blind +20% + conquest +8%');
  engine.setKbMode('guide');
  assert.equal(Number(engine.typingDmgBonus.toFixed(4)), 1.08, 'returning to guide must keep conquest +8%');
});

test('all 4 conquest affixes run cleanly in headless BattleEngine and heavy_phalanx grants shields', () => {
  const save = createDefaultSave();
  save.demonStageStars = { 4: 3 };
  const affixNodes = ['c1_bridge', 'c1_valley', 'c1_citadel', 'c2_admiral'];

  for (const nodeId of affixNodes) {
    const stage = buildConquestStageConfig(save, nodeId);
    let ended = null;
    const engine = new BattleEngine(stage, save, null, {
      onHudUpdate: () => {},
      onBattleEnd: (res) => { ended = res; },
      onKeyFeedback: () => {},
      onExpGain: () => {},
    });
    engine.running = true;
    assert.ok(engine.conquestBanner, `${nodeId} should show an opening affix banner`);

    // Step 15 seconds to trigger waves & affix timers cleanly
    for (let i = 0; i < 300 && engine.running; i++) {
      engine.update(0.05);
    }

    if (stage.conquestAffix === 'heavy_phalanx') {
      const tank = engine.spawnEnemy('tank');
      assert.ok(tank.demonShieldHp > 0, 'heavy_phalanx should grant shield to heavy enemies');
      assert.equal(tank.shieldStyle, 'phalanx', 'heavy_phalanx shield should use amber phalanx style');
    }
    if (stage.conquestAffix === 'air_raid') {
      const beforeCount = engine.enemies.length;
      engine.conquestAffixTimer = 0.01;
      engine.update(0.05);
      assert.ok(engine.enemies.length >= Math.min(15, beforeCount + 2), 'air_raid reinforcement should spawn a 2-unit flight');
    }
    if (stage.conquestAffix === 'swift_ambush') {
      const runner = engine.spawnEnemy('runner');
      assert.ok(runner.speed > 112, 'swift_ambush should speed up enemies');
      const beforeCount = engine.enemies.length;
      engine.conquestAffixTimer = 0.01;
      engine.update(0.05);
      assert.ok(engine.enemies.length >= Math.min(15, beforeCount + 2), 'swift_ambush reinforcement should spawn a 2-unit squad');
    }
    if (stage.conquestAffix === 'twin_boss') {
      assert.equal(stage.doubleBoss, true);
    }
    assert.equal(ended === null || typeof ended.goldReward === 'number', true);
  }
});

test('conquest finishBattle applies defense multiplier cleanly without polluting stageStars or demonStageStars', () => {
  const save = createDefaultSave();
  save.demonStageStars = { 4: 3 };
  save.conquest.captured.c1_outpost = { stars: 2, leader: 'shield' };
  save.conquest.activeAlerts = [{ id: 'c1_outpost', affix: 'air_raid', cleared: false }];

  const defStage = buildConquestStageConfig(save, 'c1_outpost');
  let result = null;
  const engine = new BattleEngine(defStage, save, null, {
    onHudUpdate: () => {},
    onBattleEnd: (res) => { result = res; },
    onKeyFeedback: () => {},
    onExpGain: () => {},
  });
  engine.running = true;
  engine.hits = 30;
  engine.misses = 0;
  engine.finishBattle(true);

  let demon4Result = null;
  const demon4Engine = new BattleEngine(DEMON_STAGES[3], createDefaultSave(), null, {
    onHudUpdate: () => {},
    onBattleEnd: (res) => { demon4Result = res; },
    onKeyFeedback: () => {},
    onExpGain: () => {},
  });
  demon4Engine.running = true;
  demon4Engine.hits = 30;
  demon4Engine.misses = 0;
  demon4Engine.finishBattle(true);

  assert.ok(result);
  assert.ok(demon4Result);
  assert.equal(result.isConquest, true);
  assert.equal(result.conquestRunType, 'defense');
  assert.equal(result.repeatMult, CONQUEST_DEFENSE_REWARD_MULT);
  assert.equal(result.extraStarGold, 0, 'Defense clear must not double-stack extraStarGold');
  assert.ok(
    result.bonusExp >= demon4Result.bonusExp,
    `Conquest c1_outpost bonusExp (${result.bonusExp}) must not invert below Demon 4 (${demon4Result.bonusExp})`
  );
  assert.equal(save.stageStars[defStage.id], undefined, 'Conquest battle must never write to stageStars');
  assert.equal(save.demonStageStars[4], 3, 'Conquest battle must never overwrite demonStageStars');
});

test('Anti-AFK redline: 18/18 maxed conquest bonuses + Lv.10 roster still loses with 0 typing', () => {
  const save = createMaxedConquestSave();
  const targets = [
    STAGES[0],
    buildConquestStageConfig(save, 'c1_outpost'),
  ];

  for (const stage of targets) {
    let result = null;
    const engine = new BattleEngine(stage, save, null, {
      onHudUpdate: () => {},
      onBattleEnd: (res) => { result = res; },
      onKeyFeedback: () => {},
      onExpGain: () => {},
    });
    engine.running = true;
    for (let i = 0; i < 2400 && engine.running; i++) {
      engine.update(0.05);
    }
    assert.ok(result, `0-typing battle on ${stage.name} must terminate`);
    assert.equal(result.victory, false, `0-typing AFK on ${stage.name} must always lose even with 18/18 bonuses`);
    assert.equal(result.goldReward, 0, `0-typing AFK on ${stage.name} must award 0 gold`);
  }
});

test('Conquest enemy fortress applies Demon-parity boss-alive damage reduction, 3% single-hit cap, and barrier pause', () => {
  const save = createMaxedConquestSave();
  const stage = buildConquestStageConfig(save, 'c1_outpost');
  const engine = new BattleEngine(stage, save, null, {
    onHudUpdate: () => {},
    onBattleEnd: () => {},
    onKeyFeedback: () => {},
    onExpGain: () => {},
  });
  engine.running = true;
  engine.enemyBaseDefenseRng = () => 0.01;
  engine.enemyBaseSkillConfigs = [getEnemyBasePassiveStats('barrier', 4, stage)];

  const maxCap = Math.round(engine.enemyBaseMaxHp * 0.03);
  const boss = engine.spawnEnemy('runner', stage.bossScaleBoost, true);
  assert.ok(boss && boss.isBoss);

  const hpBeforeBossAlive = engine.enemyBaseHp;
  engine.damageEnemyBase(1000, false);
  const dmgWhileBossAlive = hpBeforeBossAlive - engine.enemyBaseHp;
  assert.ok(dmgWhileBossAlive < 300, `Conquest base must reduce incoming damage while boss lives (got ${dmgWhileBossAlive})`);
  assert.equal(engine.enemyBaseShieldHp, 0, 'Conquest enemy barrier passive must pause while boss lives');

  const hpBeforeCap = engine.enemyBaseHp;
  engine.damageEnemyBase(999999, false);
  assert.ok(hpBeforeCap - engine.enemyBaseHp <= maxCap, 'Conquest enemy base single hit must be capped at 3% maxHp');

  boss.hp = 0;
  engine.enemies = [];
  engine.enemyBasePassiveGlobalCd = 0;
  engine.damageEnemyBase(200, false);
  assert.ok(engine.enemyBaseShieldHp > 0, 'Conquest enemy barrier passive must resume once boss is defeated');
  assert.ok(engine.enemyBaseShieldHp <= Math.round(engine.enemyBaseMaxHp * 0.08), 'Conquest barrier cap must align with Demon 8%');
});
