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

test('all mecha units have 3 evolution tiers and positive combat stats', () => {
  assert.equal(MECHA_UNITS.length, 6);
  for (const u of MECHA_UNITS) {
    assert.equal(u.evolutions.length, 3, `Unit ${u.id} must have 3 evolution stages`);
    assert.ok(u.cost > 0 && u.baseHp > 0 && u.baseAtk > 0);
  }
});

test('all stages reference valid enemy types and boss types', () => {
  assert.ok(STAGES.length >= 5);
  for (const st of STAGES) {
    assert.ok(st.enemyBaseHp > 0);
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
