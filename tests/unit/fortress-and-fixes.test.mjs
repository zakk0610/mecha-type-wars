import test from 'node:test';
import assert from 'node:assert/strict';

import {
  STAGES,
  TRAINING_MODES,
  ENEMY_TYPES,
} from '../../src/data/gameData.js';
import { STAGES as PVZ_STAGES } from '../../src/pvz/gameDataPvz.js';
import { createDefaultSave } from '../../src/engine/storage.js';
import { createDefaultSave as createDefaultPvzSave } from '../../src/pvz/storagePvz.js';
import {
  resolveMechaDefenseDamage,
  resolveFortressDefenseDamage,
} from '../../src/engine/defense.js';
import { BattleEngine } from '../../src/engine/battle.js';
import { BattleEngine as PvzBattleEngine } from '../../src/pvz/battlePvz.js';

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

function createCallbacks() {
  return {
    onHudUpdate() {},
    onBattleEnd() {},
    onKeyFeedback() {},
    onExpGain() {},
  };
}

test('Bug #1: resolveMechaDefenseDamage honors guardChance = 0 without falling back to 50%', () => {
  const res = resolveMechaDefenseDamage({
    rawDmg: 100,
    defense: 30,
    guardChance: 0,
    pctReduce: 0.2,
    roll: 0.01,
  });
  assert.equal(res.guardSuccess, false, 'guardChance 0 must never succeed guard roll');
  assert.equal(res.effectiveDef, 12, 'Failed guard must apply 0.4x defense');

  const fort0 = resolveFortressDefenseDamage({
    rawDmg: 100,
    armorPct: 0,
    blockChance: 0,
    reactorActive: true,
    roll: 0,
  });
  assert.equal(fort0.blocked, false);
  assert.equal(fort0.hpDmg, 100);
});

test('Bug #2: talent a1 overdrive speed bonus scales strictly monotonically from rank 0 to 3', () => {
  const measureCooldownDelta = (a1Rank) => {
    const save = createDefaultSave();
    if (a1Rank > 0) save.talentRanks = { a1: a1Rank };
    const eng = new BattleEngine(STAGES[0], save, createStubRenderer(), createCallbacks());
    eng.running = true;
    eng.reactorTimer = 5;
    eng.redOverdriveTimer = 5;
    const ally = eng.spawnAlly(eng.cards[0]);
    ally.attackCd = 1.0;
    eng.update(0.1);
    return 1.0 - ally.attackCd;
  };
  const d0 = measureCooldownDelta(0);
  const d1 = measureCooldownDelta(1);
  const d2 = measureCooldownDelta(2);
  const d3 = measureCooldownDelta(3);
  assert.ok(d0 < d1 && d1 < d2 && d2 < d3, `Expected d0(${d0}) < d1(${d1}) < d2(${d2}) < d3(${d3})`);
});

test('Bug #3: artillery armorPierce applies on projectile impact in Classic & PvZ, and ground shells skip flying allies', () => {
  const save = createDefaultSave();
  save.unitLevels.shield = 10;
  save.unlockedUnits.push('falcon');
  save.deck = ['shield', 'falcon'];
  const eng = new BattleEngine(STAGES[3], save, createStubRenderer(), createCallbacks());
  eng.running = true;
  const tank = eng.spawnAlly(eng.cards.find((c) => c.def.id === 'shield'));
  const flier = eng.spawnAlly(eng.cards.find((c) => c.def.id === 'falcon'));
  tank.x = 500;
  tank.shieldHp = 0;
  flier.x = 500;
  flier.hp = 500;
  flier.maxHp = 500;

  const art = eng.spawnEnemy('artillery');
  art.x = 680;
  eng.performEnemyAttack(art, tank, 320, 140);
  assert.equal(eng.projectiles.length, 1);
  assert.equal(eng.projectiles[0].armorPierce, ENEMY_TYPES.artillery.armorPierce);
  assert.equal(eng.projectiles[0].antiAir, false);

  const tankHpBefore = tank.hp;
  const flierHpBefore = flier.hp;
  const proj = eng.projectiles[0];
  proj.elapsed = proj.duration;
  eng.updateProjectiles(0.01);
  assert.ok(tank.hp < tankHpBefore, 'Ground artillery shell must damage ground tank');
  assert.equal(flier.hp, flierHpBefore, 'Ground artillery mortar shell must NOT hit flying falcon');

  // PvZ
  const pvzSave = createDefaultPvzSave();
  pvzSave.unitLevels.shield = 10;
  const pvz = new PvzBattleEngine(PVZ_STAGES[3], pvzSave, createStubRenderer(), createCallbacks());
  pvz.running = true;
  pvz.phase = 'combat';
  pvz.energy = 500;
  pvz.placeMechaAt(1, 1, 0);
  const victim = pvz.grid[1][1];
  const pvzArt = pvz.spawnEnemy('artillery', 1, false);
  pvzArt.x = 6.5;
  pvzArt.attackTimer = 0.01;
  pvz.updateEnemies(0.05);
  const shell = pvz.projectiles.find((p) => p.kind === 'enemy_shell');
  assert.ok(shell, 'PvZ artillery must fire enemy_shell');
  assert.equal(shell.armorPierce, 0.45, 'PvZ artillery shell must carry armorPierce 0.45');
  assert.equal(shell.attacker, pvzArt);
  const hp0 = victim.hp;
  pvz.updateProjectiles(1.0);
  assert.ok(victim.hp < hp0);
});

test('Bug #4 & #5: PvZ form passives and dual-mode kill-charge beastSoul work properly', () => {
  const pvzSave = createDefaultPvzSave();
  pvzSave.unlockedUnits = ['shield', 'beam', 'missile', 'saber', 'funnel', 'ace'];
  pvzSave.deck = ['shield', 'missile', 'saber', 'funnel', 'ace'];
  pvzSave.unitLevels = { shield: 5, beam: 5, missile: 5, saber: 5, funnel: 5, ace: 5 };
  pvzSave.unitForms = { shield: 'beast', beam: 'humanoid', missile: 'beast', funnel: 'beast' };

  const pvz = new PvzBattleEngine(PVZ_STAGES[0], pvzSave, createStubRenderer(), createCallbacks());
  pvz.running = true;
  pvz.phase = 'combat';
  pvz.energy = 999;
  pvz.hits = 5;

  pvz.placeMechaAt(0, 3, 0); // shield (beast)
  pvz.placeMechaAt(0, 1, 1); // missile (beast)
  pvz.placeMechaAt(0, 2, 2); // saber (pure humanoid)
  pvz.placeMechaAt(1, 1, 3); // funnel (beast)
  pvz.placeMechaAt(1, 2, 4); // ace (pure humanoid)

  const shield = pvz.grid[0][3];
  const missile = pvz.grid[0][1];
  const funnel = pvz.grid[1][1];

  assert.ok(shield.linkHasteTimer > 0 && missile.linkHasteTimer > 0, 'Saber assault_link must haste nearby allies');

  pvz.damageMecha(shield, 30, null, 0.99);
  assert.equal(shield.scarStacks, 1);
  const e0 = pvz.spawnEnemy('cube', 0, false);
  e0.x = 3.8;
  pvz.performMechaPassiveAction(shield, e0);
  assert.equal(shield.scarStacks, 0, 'Scar retaliation must consume scarStacks on attack');

  const e1 = pvz.spawnEnemy('tank', 1, false);
  e1.x = 4.0;
  pvz.performMechaPassiveAction(funnel, e1);
  assert.ok(e1.wildPressureTimer >= 2.9, 'Beast funnel must apply wildPressureTimer');
  const hpBeforeWp = e1.hp;
  pvz.damageEnemyDirect(e1, 100);
  assert.equal(hpBeforeWp - e1.hp, 120, 'Wild pressure must amplify incoming damage by +20%');

  missile.hp = Math.round(missile.maxHp * 0.5);
  for (let i = 0; i < 5; i++) {
    const mob = pvz.spawnEnemy('cube', 0, false);
    pvz.damageEnemyDirect(mob, 9999);
  }
  assert.ok(missile.beastFrenzyTimer > 5.0, '5 kills must charge native beast soul to trigger frenzy');
  const frenzyBefore = missile.beastFrenzyTimer;
  pvz.updateMechas(1.0);
  assert.ok(missile.beastFrenzyTimer < frenzyBefore, 'PvZ beastFrenzyTimer must decrement over time');

  // Classic native beast kill-charge test
  const cSave = createDefaultSave();
  cSave.unlockedUnits.push('missile');
  cSave.deck = ['shield', 'missile'];
  cSave.unitLevels.missile = 3;
  const cEng = new BattleEngine(STAGES[0], cSave, createStubRenderer(), createCallbacks());
  cEng.running = true;
  cEng.reactorTimer = 5;
  const cMissile = cEng.spawnAlly(cEng.cards.find((c) => c.def.id === 'missile'));
  const mob = cEng.spawnEnemy('cube');
  cEng.damageEnemy(mob, 9999);
  assert.equal(cMissile.beastSoul, 18, 'Killing enemy in Classic must charge native beast soul');
});

test('Bug #6: yokai %HP damage applies cleanly without double guard rolls or double Thorns reflect', () => {
  const save = createDefaultSave();
  save.unitLevels.shield = 5;
  save.unitForms.shield = 'beast';
  save.talentRanks = { b2: 3 };
  const eng = new BattleEngine(STAGES[3], save, createStubRenderer(), createCallbacks());
  eng.running = true;
  eng.reactorTimer = 5;

  const tank = eng.spawnAlly(eng.cards.find((c) => c.def.id === 'shield'));
  tank.maxHp = 1000;
  tank.hp = 1000;
  tank.x = 500;
  const oni = eng.spawnEnemy('oni');
  oni.x = 525;
  const oniHp0 = oni.hp;

  eng.performEnemyAttack(oni, tank, 320, 140);
  assert.ok(tank.scarStacks <= 1, `Oni single hit must not trigger 2 guard rolls (scarStacks=${tank.scarStacks})`);
  const expectedSingleReflect = Math.max(6, Math.round(oni.atk * 0.8));
  assert.ok(
    oniHp0 - oni.hp <= expectedSingleReflect + 5,
    `Thorns must trigger once (~${expectedSingleReflect}), got ${oniHp0 - oni.hp}`
  );
});

test('Bug #7, #8, #9: endless has no 19s dead air, setKbMode updates critChance, and b4 drop preserves shield form', () => {
  const eSave = createDefaultSave();
  const eEng = new BattleEngine(TRAINING_MODES[1], eSave, createStubRenderer(), createCallbacks());
  eEng.running = true;
  let spawnedAfter15s = false;
  for (let i = 0; i < 200; i++) {
    eEng.update(0.1);
    if (eEng.time > 15 && eEng.time < 22 && eEng.enemies.length > 0) {
      spawnedAfter15s = true;
    }
    eEng.enemies = [];
  }
  assert.equal(spawnedAfter15s, true, 'Endless mode must spawn reinforcements shortly after 15s without a 19s gap');

  const kSave = createDefaultSave();
  kSave.settings.kbMode = 'blind';
  const kEng = new BattleEngine(STAGES[0], kSave, createStubRenderer(), createCallbacks());
  const blindCrit = kEng.critChance;
  kEng.setKbMode('guide');
  assert.ok(kEng.critChance < blindCrit, `Switching blind->guide must lower critChance (${blindCrit} -> ${kEng.critChance})`);

  const bSave = createDefaultSave();
  bSave.unitLevels.shield = 5;
  bSave.unitForms.shield = 'beast';
  bSave.talentRanks = { b4: 1 };
  const bEng = new BattleEngine(STAGES[0], bSave, createStubRenderer(), createCallbacks());
  bEng.running = true;
  bEng.reactorTimer = 5;
  bEng.damagePlayerBase(Math.round(bEng.playerBaseMaxHp * 0.6));
  const dropped = bEng.allies.filter((a) => a.typeId === 'shield');
  assert.equal(dropped.length, 2, 'b4 must drop 2 emergency shield reinforcements');
  assert.ok(
    dropped.every((a) => a.form === 'beast'),
    'b4 emergency shield reinforcements must inherit saved beast form'
  );
});

test('Clockwork Gunner mortar shell preserves 40% armorPierce and does not hit flying allies', () => {
  const save = createDefaultSave();
  save.unlockedUnits.push('falcon');
  save.deck = ['shield', 'falcon'];
  save.fortressLevels = { hp: 0, def: 15, block: 0 };
  const eng = new BattleEngine(STAGES[6], save, createStubRenderer(), createCallbacks());
  eng.running = true;
  eng.reactorTimer = 5;

  const ground = eng.spawnAlly(eng.cards.find((c) => c.def.id === 'shield'));
  const flyer = eng.spawnAlly(eng.cards.find((c) => c.def.id === 'falcon'));
  ground.x = 400;
  flyer.x = 400;
  const flyerHp0 = flyer.hp;

  const gunner = eng.spawnEnemy('clockwork_gunner');
  gunner.x = 600;
  eng.performEnemyAttack(gunner, ground, 320, 140);

  const shell = eng.projectiles[eng.projectiles.length - 1];
  assert.equal(shell.kind, 'mortar_shell');
  assert.equal(shell.armorPierce, 0.4, 'Clockwork Gunner mortar must propagate 40% armorPierce');
  assert.equal(shell.attacker, gunner, 'Clockwork Gunner mortar must attach attacker reference');
  assert.equal(shell.antiAir, false, 'Clockwork Gunner ground mortar must not hit flying allies');

  shell.elapsed = shell.duration;
  eng.updateProjectiles(0.01);
  assert.equal(flyer.hp, flyerHp0, 'Flying ally must not take splash damage from Clockwork Gunner ground mortar');

  // Verify armorPierce against upgraded fortress armor (25% armor reduced to 15% by 40% pierce)
  eng.allies = [];
  eng.projectiles = [];
  const baseHp0 = eng.playerBaseHp;
  gunner.x = 200;
  eng.performEnemyAttack(gunner, null, 320, 140);
  const baseShell = eng.projectiles[eng.projectiles.length - 1];
  baseShell.elapsed = baseShell.duration;
  eng.updateProjectiles(0.01);
  const expectedNoPierceDmg = Math.round(gunner.atk * 0.75);
  const actualBaseDmg = baseHp0 - eng.playerBaseHp;
  assert.ok(
    actualBaseDmg > expectedNoPierceDmg,
    `Clockwork Gunner must pierce fortress armor (actual ${actualBaseDmg} > no-pierce ${expectedNoPierceDmg})`
  );
});
