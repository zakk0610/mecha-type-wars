import test from 'node:test';
import assert from 'node:assert/strict';

import { DEMON_STAGES, ENEMY_TYPES } from '../../src/data/gameData.js';
import { createDefaultSave, applyBuildPreset } from '../../src/engine/storage.js';
import { BattleEngine } from '../../src/engine/battle.js';
import { collectBattleSpriteKeys } from '../../src/engine/spritePlanner.js';

function createStubRenderer() {
  return {
    groundY: 320,
    airY: 140,
    worldWidth: 960,
    width: 960,
    height: 420,
    render() {},
    resize() {},
  };
}

function createStubCallbacks() {
  let endPayload = null;
  return {
    getEnd: () => endPayload,
    callbacks: {
      onHudUpdate() {},
      onBattleEnd(res) {
        endPayload = res;
      },
      onKeyFeedback() {},
      onExpGain() {},
      onAchievementCheck() {},
    },
  };
}

function createMaxedSave() {
  const save = createDefaultSave();
  save.unlockedUnits = ['shield', 'beam', 'falcon', 'missile', 'saber', 'funnel', 'ace'];
  save.deck = ['shield', 'beam', 'falcon', 'missile', 'saber', 'funnel', 'ace'];
  for (const k of Object.keys(save.unitLevels)) save.unitLevels[k] = 10;
  save.fortressLevels = { hp: 20, def: 15, block: 10 };
  save.unlockedBaseSkills = ['pulse', 'barrier', 'thunder'];
  save.baseSkillLevels = { pulse: 5, barrier: 5, thunder: 5 };
  save.statPointsSpent = { atk: 12, def: 12, spd: 12, eco: 12 };
  applyBuildPreset(save, 'assault');
  return save;
}

test('only Demon Stages 5 and 6 enable bossDuel mode with valid configs and Demon 6 stays 100% yokai', () => {
  for (let i = 0; i < 4; i++) {
    assert.ok(!DEMON_STAGES[i].bossDuel, `Demon ${i + 1} must stay a standard fortress stage`);
  }
  const d5 = DEMON_STAGES[4];
  const d6 = DEMON_STAGES[5];
  assert.equal(d5.bossDuel, true);
  assert.equal(d6.bossDuel, true);
  assert.ok(d5.bossDuelConfig && d6.bossDuelConfig);
  assert.equal(d6.yokaiOnly, true);

  const d6Ids = [
    ...d6.waves.map((w) => w.type),
    d6.bossType,
    ...(d6.bossDuelConfig.escortPool || []),
    ...(d6.bossDuelConfig.phase2Escorts || []),
    ...(d6.bossDuelConfig.phase3Escorts || []),
    d6.bossDuelConfig.phase2SummonSubBoss?.type,
  ].filter(Boolean);
  for (const id of d6Ids) {
    assert.ok(ENEMY_TYPES[id]?.isYokai, `Demon 6 Boss Duel must stay 100% yokai, found ${id}`);
  }
});

test('Boss Duel spawns primary boss at t=0, disables enemy fortress siege/ults, and preloads duel sprites', () => {
  const save = createDefaultSave();
  const cb5 = createStubCallbacks();
  const eng5 = new BattleEngine(DEMON_STAGES[4], save, createStubRenderer(), cb5.callbacks);
  eng5.running = true;

  const boss = eng5.getDuelPrimaryBoss();
  assert.ok(boss && boss.isDuelPrimaryBoss, 'Primary Duel Boss must spawn immediately at t=0');
  assert.equal(boss.x, 830);
  assert.ok(boss.demonShieldHp > 0, 'Duel Boss must start with a hex shield');
  assert.equal(eng5.enemyBasePrompt, null, 'Boss Duel must never show enemy base siege prompt');

  // Enemy fortress ult must never charge even with swarms of allies
  for (let i = 0; i < 8; i++) {
    eng5.spawnAlly(eng5.cards[0]);
  }
  eng5.stepEnemyFortressUltimate(10);
  assert.equal(eng5.enemyUltCharge, 0, 'Boss Duel must disable enemy fortress ult charging');
  assert.equal(eng5.enemyUltWindup, 0);

  // Even when clearing prompt list manually, enemyBasePrompt stays null
  eng5.syncTargetPrompts();
  assert.equal(eng5.enemyBasePrompt, null);

  // Sprite preload includes duel boss and sub-boss
  const keys5 = collectBattleSpriteKeys(DEMON_STAGES[4], save);
  assert.ok(keys5.includes('enemy:boss'));
  const keys6 = collectBattleSpriteKeys(DEMON_STAGES[5], save);
  assert.ok(keys6.includes('enemy:gashadokuro'));
  assert.ok(keys6.includes('enemy:yokai_gattai'));
});

test('weakpoint_core shatters shield, deals 8% bypass HP, opens 6s break vuln window, and Pierce Cannon bypasses cap', () => {
  const save = createDefaultSave();
  save.selectedTurret = 'pierce';
  save.turretLevels.pierce = 10;
  const cb = createStubCallbacks();
  const eng = new BattleEngine(DEMON_STAGES[4], save, createStubRenderer(), cb.callbacks);
  eng.running = true;
  const boss = eng.getDuelPrimaryBoss();
  boss.x = 620;

  // Spawn & destroy weakpoint_core by typing its full prompt
  const core = eng.spawnStageGimmickTarget('weakpoint_core', 560);
  const hpBeforeBreak = boss.hp;
  for (const k of core.prompt.keys) {
    eng.handleKeyCode(k.code);
  }
  assert.equal(boss.demonShieldHp, 0, 'Weakpoint break must shatter Boss hex shield');
  assert.ok(eng.duelBreakVulnTimer >= 5.5, 'Weakpoint break must open ~6s vulnerability window');
  assert.ok(hpBeforeBreak - boss.hp >= Math.round(boss.maxHp * 0.08), 'Weakpoint break must deal at least 8% maxHP damage');

  // Hits during break window deal more damage than armored phase (1.45x vs 0.78x)
  const hpBeforeVuln = boss.hp;
  eng.damageEnemy(boss, 500, '#fff', false, false, false, true);
  const vulnDmg = hpBeforeVuln - boss.hp;

  eng.duelBreakVulnTimer = 0;
  const hpBeforeArmor = boss.hp;
  eng.damageEnemy(boss, 500, '#fff', false, false, false, true);
  const armorDmg = hpBeforeArmor - boss.hp;
  assert.ok(vulnDmg > armorDmg * 1.6, `Break window damage (${vulnDmg}) must far exceed normal phase (${armorDmg})`);

  // Pierce Cannon bypasses Boss Duel single-hit cap
  boss.demonShieldHp = 0;
  const cannonCap = Math.round(boss.maxHp * DEMON_STAGES[4].bossDamageCapRatio);
  boss.hp = boss.maxHp;
  eng.duelBreakVulnTimer = 0;
  eng.cannonCharge = eng.turretDef.chargeTime;
  const hpBeforeCannon = boss.hp;
  assert.equal(eng.fireBaseCannon(), true);
  eng.update(1.6);
  const cannonDealt = hpBeforeCannon - boss.hp;
  assert.ok(cannonDealt > 0 && cannonDealt !== cannonCap, `Pierce cannon should hit unimpeded (${cannonDealt})`);
});

test('Demon 5 executes 3-phase transitions with meteors and finishes immediately on Boss defeat', () => {
  const cb = createStubCallbacks();
  const eng = new BattleEngine(DEMON_STAGES[4], createDefaultSave(), createStubRenderer(), cb.callbacks);
  eng.running = true;
  const boss = eng.getDuelPrimaryBoss();
  boss.demonShieldHp = 0;
  assert.equal(eng.duelPhase, 1);

  // Drop into Phase 2 (<= 66%)
  boss.hp = Math.round(boss.maxHp * 0.68);
  eng.damageEnemy(boss, Math.round(boss.maxHp * 0.05), '#fff', false, false, true, true);
  assert.equal(eng.duelPhase, 2);
  assert.ok(eng.duelMeteors.length >= 3, 'Demon 5 Phase 2 must summon sky meteors');
  assert.ok(eng.gimmickTargets.some((g) => g.kind === 'weakpoint_core'), 'Phase 2 must spawn weakpoint cores');
  assert.ok(boss.demonShieldHp > 0, 'Phase 2 must refresh boss shield');

  // Drop into Phase 3 (<= 33%)
  boss.demonShieldHp = 0;
  eng.duelMeteors = [];
  boss.hp = Math.round(boss.maxHp * 0.35);
  eng.damageEnemy(boss, Math.round(boss.maxHp * 0.05), '#fff', false, false, true, true);
  assert.equal(eng.duelPhase, 3);
  assert.equal(boss.enraged, true, 'Demon 5 Phase 3 must enrage boss');
  assert.ok(eng.duelMeteors.length >= 4, 'Demon 5 Phase 3 must summon 4 sky meteors');

  // Defeating primary Boss triggers immediate victory
  boss.demonShieldHp = 0;
  eng.damageEnemy(boss, boss.maxHp * 2, '#fff', false, false, true, true, false, false, true);
  assert.ok(cb.getEnd(), 'Defeating Boss Duel primary boss must end battle immediately');
  assert.equal(cb.getEnd().victory, true);
  assert.equal(eng.enemyBaseHp, 0);
});

test('Demon 6 Phase 2 summons yokai_gattai sub-boss whose defeat shatters boss shield & deals 12%, Phase 3 spawns lanterns, kill wins immediately', () => {
  const cb = createStubCallbacks();
  const eng = new BattleEngine(DEMON_STAGES[5], createDefaultSave(), createStubRenderer(), cb.callbacks);
  eng.running = true;
  const boss = eng.getDuelPrimaryBoss();
  assert.equal(boss.reviveOnce, false, 'Demon 6 Duel primary Boss must disable bone revive');
  boss.demonShieldHp = 0;

  // Phase 2 summons Yokai Gattai sub-boss
  boss.hp = Math.round(boss.maxHp * 0.68);
  eng.damageEnemy(boss, Math.round(boss.maxHp * 0.05), '#fff', false, false, true, true);
  assert.equal(eng.duelPhase, 2);
  const subBoss = eng.enemies.find((e) => e.hp > 0 && e.isDuelSubBoss && e.typeId === 'yokai_gattai');
  assert.ok(subBoss, 'Demon 6 Phase 2 must summon yokai_gattai sub-boss');

  // Killing Yokai Gattai shatters Boss shield, blasts 12% max HP & opens break window
  boss.demonShieldHp = 5000;
  eng.duelBreakVulnTimer = 0;
  const bossHpBeforeSub = boss.hp;
  eng.damageEnemy(subBoss, subBoss.maxHp * 2, '#fff', false, false, true, true, false, false, true);
  assert.equal(boss.demonShieldHp, 0, 'Defeating sub-boss must shatter primary Boss shield');
  assert.ok(eng.duelBreakVulnTimer >= 5.5, 'Defeating sub-boss must open break vulnerability window');
  assert.ok(bossHpBeforeSub - boss.hp >= Math.round(boss.maxHp * 0.12), 'Defeating sub-boss must blast 12% off primary Boss');

  // Phase 3 enrages & spawns 2 yokai lanterns
  boss.demonShieldHp = 0;
  boss.hp = Math.round(boss.maxHp * 0.35);
  eng.damageEnemy(boss, Math.round(boss.maxHp * 0.05), '#fff', false, false, true, true);
  assert.equal(eng.duelPhase, 3);
  assert.equal(boss.enraged, true);
  assert.ok(eng.getActiveLanternCount() >= 2, 'Demon 6 Phase 3 must summon 2 yokai lanterns');

  // Defeating primary Boss wins immediately with zero bone revive delay
  boss.demonShieldHp = 0;
  eng.damageEnemy(boss, boss.maxHp * 2, '#fff', false, false, true, true, false, false, true);
  assert.ok(cb.getEnd(), 'Defeating Demon 6 primary Boss must win immediately');
  assert.equal(cb.getEnd().victory, true);
});

test('Anti-AFK invariant: maxed Lv.10 roster with 0 typing loses cleanly on both Demon 5 and Demon 6 Boss Duels', () => {
  for (const stage of [DEMON_STAGES[4], DEMON_STAGES[5]]) {
    const cb = createStubCallbacks();
    const eng = new BattleEngine(stage, createMaxedSave(), createStubRenderer(), cb.callbacks);
    eng.running = true;
    for (let step = 0; step < 3000 && !cb.getEnd(); step++) {
      eng.update(0.05);
    }
    assert.ok(cb.getEnd(), `0-typing AFK on ${stage.name} must terminate`);
    assert.equal(cb.getEnd().victory, false, `0-typing AFK on ${stage.name} must lose`);
  }
});
