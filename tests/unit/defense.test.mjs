import test from 'node:test';
import assert from 'node:assert/strict';

import { DEFENSE_RULES, resolveMechaDefenseDamage } from '../../src/engine/defense.js';
import { MECHA_UNITS, STAGES } from '../../src/data/gameData.js';
import { MECHA_UNITS as PVZ_UNITS, STAGES as PVZ_STAGES } from '../../src/pvz/gameDataPvz.js';
import { createDefaultSave } from '../../src/engine/storage.js';
import { createDefaultSave as createDefaultPvzSave } from '../../src/pvz/storagePvz.js';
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

test('all classic and PvZ mechas define positive baseDef and valid guardChance', () => {
  for (const u of [...MECHA_UNITS, ...PVZ_UNITS]) {
    assert.ok(Number.isFinite(u.baseDef) && u.baseDef > 0, `${u.id} must have positive baseDef`);
    const minGuard = u.isNativeBeast ? 0.1 : 0.3;
    assert.ok(
      Number.isFinite(u.guardChance) && u.guardChance >= minGuard && u.guardChance <= 0.9,
      `${u.id} must have reasonable guardChance`
    );
  }
});

test('guard failure discounts defense and percentage reduction to 40%', () => {
  const onSuccess = resolveMechaDefenseDamage({
    rawDmg: 100,
    defense: 20,
    guardChance: 0.7,
    pctReduce: 0.3,
    shieldHp: 0,
    roll: 0.2, // < 0.7 -> guard success
  });
  const onFail = resolveMechaDefenseDamage({
    rawDmg: 100,
    defense: 20,
    guardChance: 0.7,
    pctReduce: 0.3,
    shieldHp: 0,
    roll: 0.85, // >= 0.7 -> guard failure
  });

  assert.equal(onSuccess.guardSuccess, true);
  assert.equal(onSuccess.effectiveDef, 20);
  assert.equal(onSuccess.hpDmg, 50); // 100 * 0.7 - 20 = 50

  assert.equal(onFail.guardSuccess, false);
  assert.equal(onFail.effectiveDef, Math.round(20 * DEFENSE_RULES.failDefenseMult)); // 8
  assert.ok(
    onFail.hpDmg > onSuccess.hpDmg,
    `Guard failure (${onFail.hpDmg}) must take more damage than guard success (${onSuccess.hpDmg})`
  );
  assert.equal(onFail.hpDmg, 80); // 100 * (1 - 0.12) - 8 = 80
});

test('extreme defense and full energy shield never reduce a monster hit to zero HP damage', () => {
  const resSuccess = resolveMechaDefenseDamage({
    rawDmg: 20,
    defense: 999,
    guardChance: 0.9,
    pctReduce: 0.95,
    shieldHp: 500,
    roll: 0.01,
  });
  assert.equal(resSuccess.guardSuccess, true);
  assert.equal(resSuccess.mitigatedDmg, 4); // min 20% of 20 = 4
  assert.ok(resSuccess.hpDmg >= 1, 'Even with extreme defense + shield, HP must still take at least 1 damage');
  assert.ok(resSuccess.shieldAbsorbed <= 3, 'Shield cannot absorb 100% of mitigated damage');

  const resFail = resolveMechaDefenseDamage({
    rawDmg: 40,
    defense: 15,
    guardChance: 0.72,
    pctReduce: 0.2,
    shieldHp: 200,
    roll: 0.99,
  });
  assert.equal(resFail.guardSuccess, false);
  assert.ok(
    resFail.hpDmg > Math.floor(resFail.mitigatedDmg * 0.5),
    'Guard failure must let more than half of mitigated damage bleed through shield'
  );
});

test('classic BattleEngine damageAlly applies guard roll, fail discount, and guaranteed HP chip through shield', () => {
  const save = createDefaultSave();
  save.statPointsSpent = { atk: 0, def: 15, spd: 0, eco: 0 };
  save.talentRanks = { b1b: 3, b4: 1 };
  save.unitLevels.shield = 20;

  const eng = new BattleEngine(STAGES[0], save, createStubRenderer(), {
    onHudUpdate() {},
    onBattleEnd() {},
  });
  const shieldCard = eng.cards.find((c) => c.def.id === 'shield');
  eng.spawnAlly(shieldCard);
  const ally = eng.allies[0];
  assert.ok(ally.def > 0 && ally.shieldHp > 0);

  const hpBeforeGuard = ally.hp;
  const guardRes = eng.damageAlly(ally, 20, null, 0.1); // guard success
  assert.equal(guardRes.guardSuccess, true);
  assert.ok(ally.hp < hpBeforeGuard, 'Max-defense shielded mecha must still lose HP on monster hit');

  const hpBeforeFail = ally.hp;
  const failRes = eng.damageAlly(ally, 60, null, 0.95); // guard failure
  assert.equal(failRes.guardSuccess, false);
  assert.ok(
    hpBeforeFail - ally.hp > hpBeforeGuard - (hpBeforeGuard - guardRes.hpDmg),
    'Guard failure must deal greater HP damage'
  );
});

test('PvZ BattleEngine damageMecha applies defense, guard fail discount, and minimum damage floor', () => {
  const save = createDefaultPvzSave();
  save.unitLevels.shield = 10;
  const eng = new PvzBattleEngine(PVZ_STAGES[0], save, createStubRenderer(), {
    onHudUpdate() {},
    onBattleEnd() {},
  });
  eng.energy = 500;
  const placed = eng.placeMechaAt(1, 1, 0);
  assert.equal(placed, true);
  const mecha = eng.grid[1][1];
  assert.ok(mecha.defense > 0 && mecha.guardChance > 0.5);

  const hp0 = mecha.hp;
  const rGuard = eng.damageMecha(mecha, 30, null, 0.1);
  const dmgGuard = hp0 - mecha.hp;
  assert.equal(rGuard.guardSuccess, true);
  assert.ok(dmgGuard >= 6, 'Damage must respect 20% minimum floor');

  const hp1 = mecha.hp;
  const rFail = eng.damageMecha(mecha, 30, null, 0.95);
  const dmgFail = hp1 - mecha.hp;
  assert.equal(rFail.guardSuccess, false);
  assert.ok(dmgFail > dmgGuard, `Guard fail (${dmgFail}) must exceed guard success (${dmgGuard})`);
});

test('defDisabled zeroes flat defense, guard roll, and percentage reduction while capping shield absorption', () => {
  const res = resolveMechaDefenseDamage({
    rawDmg: 100,
    defense: 35,
    guardChance: 0.95,
    pctReduce: 0.5,
    shieldHp: 200,
    defDisabled: true,
    roll: 0.01,
  });
  assert.equal(res.defDisabled, true);
  assert.equal(res.guardSuccess, false);
  assert.equal(res.effectiveDef, 0);
  assert.equal(res.effectivePctReduce, 0);
  assert.equal(res.mitigatedDmg, 100);
  assert.equal(res.shieldAbsorbed, 20);
  assert.equal(res.hpDmg, 80);
});
