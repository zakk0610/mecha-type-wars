import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MECHA_UNITS,
  BASE_TURRETS,
  ENEMY_TYPES,
  STAGES,
  PILOT_STATS,
  TALENT_TREES,
} from '../../src/data/gameData.js';

import { MECHA_UNITS as PVZ_MECHA_UNITS } from '../../src/pvz/gameDataPvz.js';

test('all mecha units have 3 evolution tiers, positive combat stats, and larger scale for stronger tiers', () => {
  assert.equal(MECHA_UNITS.length, 6);
  for (const u of MECHA_UNITS) {
    assert.equal(u.evolutions.length, 3, `Unit ${u.id} must have 3 evolution stages`);
    assert.ok(u.cost > 0 && u.baseHp > 0 && u.baseAtk > 0);
  }
  for (const [label, roster] of [['classic', MECHA_UNITS], ['pvz', PVZ_MECHA_UNITS]]) {
    const sortedByCost = [...roster].sort((a, b) => a.cost - b.cost);
    for (let i = 1; i < sortedByCost.length; i++) {
      assert.ok(
        sortedByCost[i].scale > sortedByCost[i - 1].scale,
        `${label}: ${sortedByCost[i].id} (cost ${sortedByCost[i].cost}, scale ${sortedByCost[i].scale}) must be larger than ${sortedByCost[i - 1].id} (scale ${sortedByCost[i - 1].scale})`
      );
    }
  }
});

test('all stages reference valid enemy types, boss types, and monotonic scaling', () => {
  assert.ok(STAGES.length >= 5);
  let prevHp = 0;
  let prevScale = 0;
  for (const st of STAGES) {
    assert.ok(st.enemyBaseHp > prevHp, `Stage ${st.id} enemyBaseHp must increase monotonically`);
    assert.ok((st.enemyStatScale || 0) >= prevScale, `Stage ${st.id} enemyStatScale must not decrease`);
    prevHp = st.enemyBaseHp;
    prevScale = st.enemyStatScale || 0;
    for (const w of st.waves) {
      assert.ok(ENEMY_TYPES[w.type], `Unknown enemy type ${w.type} in stage ${st.id}`);
    }
    if (st.bossType) {
      assert.ok(ENEMY_TYPES[st.bossType], `Unknown boss type ${st.bossType} in stage ${st.id}`);
    }
  }
});

test('base turrets, pilot stats, and 3x3 talent trees are well-formed', () => {
  assert.equal(BASE_TURRETS.length, 3);
  assert.equal(PILOT_STATS.length, 4);
  assert.equal(TALENT_TREES.length, 3);
  for (const branch of TALENT_TREES) {
    assert.equal(branch.nodes.length, 3);
  }
});
