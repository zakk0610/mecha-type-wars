import test from 'node:test';
import assert from 'node:assert/strict';

import { BattleEngine, compactInPlace } from '../../src/pvz/battlePvz.js';
import { STAGES } from '../../src/pvz/gameDataPvz.js';
import { createDefaultSave } from '../../src/pvz/storagePvz.js';

function createEngine(stage = STAGES[0], saveOverrides = {}) {
  const save = { ...createDefaultSave(), ...saveOverrides };
  const hudSnapshots = [];
  const engine = new BattleEngine(stage, save, null, {
    onHudUpdate(snap) {
      hudSnapshots.push(snap);
    },
    onBattleEnd() {},
    onKeyFeedback() {},
    onExpGain() {},
  });
  engine.running = true;
  return { engine, hudSnapshots };
}

function referenceAimTarget(engine) {
  const alive = engine.enemies.filter((e) => e.hp > 0);
  if (alive.length === 0) return null;
  if (engine.focusLane !== null) {
    const inLane = alive
      .filter((e) => engine.enemyCoversLane(e, engine.focusLane, 0))
      .sort((a, b) => engine.getEnemyThreatScore(a) - engine.getEnemyThreatScore(b));
    if (inLane.length > 0) return inLane[0];
  }
  return [...alive].sort((a, b) => engine.getEnemyThreatScore(a) - engine.getEnemyThreatScore(b))[0];
}

test('aimTarget single-pass scan matches filter+sort equivalence across threat rules and ties', () => {
  const { engine } = createEngine(STAGES[2]);
  engine.startWaveNow(false);

  // Tie-breaking: two identical enemies at same x -> earlier in array wins
  const e1 = engine.spawnEnemy('cube', 0, false);
  const e2 = engine.spawnEnemy('cube', 1, false);
  e1.x = 4.0;
  e2.x = 4.0;
  assert.equal(engine.selectAimTarget({ clearEmptyFocus: false }), referenceAimTarget(engine));
  assert.equal(engine.selectAimTarget({ clearEmptyFocus: false }).uid, e1.uid);

  // Exposed lane (sweeper used + x < 5.0) gets -1.5 threat priority
  engine.sweepers[1].state = 'used';
  e2.x = 4.8;
  assert.equal(engine.selectAimTarget({ clearEmptyFocus: false }), referenceAimTarget(engine));
  assert.equal(engine.selectAimTarget({ clearEmptyFocus: false }).uid, e2.uid);

  // Non-charging boss (-1.2) vs closer normal enemy
  const boss = engine.spawnEnemy('boss', 2, true);
  boss.x = 4.2;
  assert.equal(engine.selectAimTarget({ clearEmptyFocus: false }), referenceAimTarget(engine));
  assert.equal(engine.selectAimTarget({ clearEmptyFocus: false }).uid, boss.uid);

  // Charging boss (-20) overrides even very close normal enemy
  e1.x = 0.5;
  boss.x = 7.0;
  boss.charging = true;
  assert.equal(engine.selectAimTarget({ clearEmptyFocus: false }), referenceAimTarget(engine));
  assert.equal(engine.selectAimTarget({ clearEmptyFocus: false }).uid, boss.uid);

  // Manual focusLane selects lowest-threat enemy in that lane
  const e3 = engine.spawnEnemy('cube', 0, false);
  e3.x = 2.5;
  engine.focusLane = 0;
  assert.equal(engine.selectAimTarget({ clearEmptyFocus: false }), referenceAimTarget(engine));
  assert.equal(engine.selectAimTarget({ clearEmptyFocus: false }).uid, e1.uid);

  // Dead enemies in focused lane fall back to global threat and clear focusLane when clearEmptyFocus=true
  e1.hp = 0;
  e3.hp = 0;
  assert.equal(engine.selectAimTarget({ clearEmptyFocus: false }).uid, boss.uid);
  assert.equal(engine.focusLane, 0, 'clearEmptyFocus=false must not mutate focusLane');
  assert.equal(engine.getAimTarget().uid, boss.uid);
  assert.equal(engine.focusLane, null, 'getAimTarget must clear empty focusLane when enemies remain');
});

test('update() computes aimTarget once per frame and getHudSnapshot() reuses it without mutating state', () => {
  const { engine, hudSnapshots } = createEngine(STAGES[0]);
  engine.startWaveNow(false);

  const mob = engine.spawnEnemy('cube', 0, false);
  mob.x = 3.5;
  const farMob = engine.spawnEnemy('cube', 2, false);
  farMob.x = 6.0;

  let selectCalls = 0;
  const origSelect = engine.selectAimTarget.bind(engine);
  engine.selectAimTarget = (...args) => {
    selectCalls++;
    return origSelect(...args);
  };

  engine.update(0.016);
  assert.equal(selectCalls, 1, 'update() must compute aimTarget exactly once per frame');
  assert.equal(engine.aimTarget.uid, mob.uid);

  const latestHud = hudSnapshots[hudSnapshots.length - 1];
  assert.equal(latestHud.aimTarget.uid, mob.uid, 'HUD snapshot must expose cached aimTarget');
  assert.equal(latestHud.aimLane, 0);

  // Calling getHudSnapshot() repeatedly must not invoke selectAimTarget() or mutate focusLane
  engine.focusLane = 1; // lane 1 has no enemies
  const snap = engine.getHudSnapshot();
  assert.equal(selectCalls, 1, 'getHudSnapshot() must not recompute aimTarget');
  assert.equal(engine.focusLane, 1, 'getHudSnapshot() must not mutate focusLane');
  assert.equal(snap.aimTarget.uid, mob.uid);
});

test('waveLanePreviews is cached by waveIndex and updated cleanly across waves', () => {
  const { engine } = createEngine(STAGES[0]);

  const w0Initial = engine.waveLanePreviews;
  assert.ok(Array.isArray(w0Initial));
  assert.equal(w0Initial.length, engine.lanes);
  assert.equal(engine.getWaveLanePreviews(0), w0Initial, 'Wave 0 preview must reuse cached reference');
  assert.equal(engine.getWaveLanePreviews(), w0Initial, 'Default getWaveLanePreviews() must return current wave cache');

  // Switch to wave 1
  engine.enterPrepPhase(1);
  const w1 = engine.waveLanePreviews;
  assert.notEqual(w1, w0Initial, 'Wave 1 preview must be distinct from Wave 0');
  assert.equal(engine.getWaveLanePreviews(1), w1, 'Wave 1 preview must be cached');
  assert.equal(engine.getWaveLanePreviews(0), w0Initial, 'Wave 0 cache entry must remain intact');
});

test('updateRecommendedCell() is throttled during steady combat frames and refreshes on dirty events', () => {
  const { engine } = createEngine(STAGES[0]);
  engine.startWaveNow(false);
  const mob = engine.spawnEnemy('cube', 0, false);
  mob.x = 6.0;
  // Clear initial dirty flag from spawn
  engine.updateRecommendedCell();

  let recomputeCalls = 0;
  const origUpdateRec = engine.updateRecommendedCell.bind(engine);
  engine.updateRecommendedCell = (...args) => {
    recomputeCalls++;
    return origUpdateRec(...args);
  };

  // Several 16ms frames (< 0.25s total) with no spawns/deaths should not recompute
  for (let i = 0; i < 10; i++) {
    engine.update(0.016);
  }
  assert.equal(recomputeCalls, 0, 'Steady frames under 0.25s must skip updateRecommendedCell()');

  // Crossing the 0.25s throttle interval triggers a single recompute
  engine.update(0.1);
  assert.equal(recomputeCalls, 1, 'Crossing 0.25s interval must refresh recommendedCell');

  // Enemy death marks dirty and refreshes immediately on next frame
  mob.hp = 0;
  engine.update(0.016);
  assert.equal(recomputeCalls, 2, 'Enemy death must trigger immediate recommendedCell refresh');
});

test('compactInPlace preserves array identity and VFX/entity updates avoid array reallocation', () => {
  const arr = [1, 2, 3, 4, 5, 6];
  const out = compactInPlace(arr, (n) => n % 2 === 0);
  assert.equal(out, arr, 'compactInPlace must mutate and return the same array');
  assert.deepEqual(arr, [2, 4, 6]);

  const { engine } = createEngine(STAGES[0]);
  engine.startWaveNow(false);

  const refs = {
    enemies: engine.enemies,
    projectiles: engine.projectiles,
    beams: engine.beams,
    slashes: engine.slashes,
    chainArcs: engine.chainArcs,
    shockwaves: engine.shockwaves,
    laneFlashes: engine.laneFlashes,
    muzzleFlashes: engine.muzzleFlashes,
    energyOrbs: engine.energyOrbs,
    particles: engine.particles,
    floatingTexts: engine.floatingTexts,
  };

  const dead = engine.spawnEnemy('cube', 0, false);
  dead.hp = 0;
  const alive = engine.spawnEnemy('cube', 1, false);
  alive.x = 5.0;

  engine.beams.push({ x1: 0, lane1: 0, x2: 2, lane2: 0, color: '#fff', width: 4, life: 0.01, maxLife: 0.2 });
  engine.beams.push({ x1: 0, lane1: 0, x2: 2, lane2: 0, color: '#fff', width: 4, life: 0.5, maxLife: 0.5 });
  engine.slashes.push({ x: 1, lane: 0, color: '#fff', accent: '#0ff', life: 0.01, maxLife: 0.2, scale: 1 });
  engine.chainArcs.push({ x1: 0, lane1: 0, x2: 1, lane2: 0, color: '#ff0', life: 0.01, maxLife: 0.2 });
  engine.shockwaves.push({ x: 1, lane: 0, radius: 5, maxRadius: 40, color: '#fff', life: 0.01, maxLife: 0.2 });
  engine.laneFlashes.push({ lane: 0, color: '#fff', life: 0.01, maxLife: 0.2 });
  engine.muzzleFlashes.push({ x: 1, lane: 0, color: '#fff', accent: '#ff0', radius: 10, life: 0.01, maxLife: 0.2 });
  engine.energyOrbs.push({ fromX: 2, fromLane: 0, t: 0.99, duration: 0.5 });
  engine.projectiles.push({ kind: 'plasma_bolt', fromX: 0, fromLane: 0, toX: 1, toLane: 0, t: 0.99, duration: 0.2, arc: 0, color: '#0f0', dmg: 1, passive: true });
  engine.floatingTexts.length = 0;
  engine.spawnParticles(2, 0, '#38bdf8', 5);
  engine.addFloatingText(2, 0, 'test', '#fff', 14);
  engine.particles[0].life = 0.01;
  engine.floatingTexts[0].life = 0.01;

  engine.update(0.05);

  assert.equal(engine.enemies, refs.enemies);
  assert.equal(engine.projectiles, refs.projectiles);
  assert.equal(engine.beams, refs.beams);
  assert.equal(engine.slashes, refs.slashes);
  assert.equal(engine.chainArcs, refs.chainArcs);
  assert.equal(engine.shockwaves, refs.shockwaves);
  assert.equal(engine.laneFlashes, refs.laneFlashes);
  assert.equal(engine.muzzleFlashes, refs.muzzleFlashes);
  assert.equal(engine.energyOrbs, refs.energyOrbs);
  assert.equal(engine.particles, refs.particles);
  assert.equal(engine.floatingTexts, refs.floatingTexts);

  assert.equal(engine.enemies.length, 1);
  assert.equal(engine.enemies[0].uid, alive.uid);
  assert.equal(engine.beams.length, 1);
  assert.equal(engine.slashes.length, 0);
  assert.equal(engine.chainArcs.length, 0);
  assert.equal(engine.shockwaves.length, 0);
  assert.equal(engine.laneFlashes.length, 0);
  assert.equal(engine.muzzleFlashes.length, 0);
  assert.equal(engine.energyOrbs.length, 0);
  assert.equal(engine.projectiles.length, 0);
  // 5 initial - 1 expired in updateVfx + 7 spawned on plasma_bolt impact = 11
  assert.equal(engine.particles.length, 11);
  assert.equal(engine.floatingTexts.length, 0);
});

test('spawnParticles enforces 180 cap via O(1) ring-buffer overwrite without shifting', () => {
  const { engine } = createEngine(STAGES[0]);
  const particlesRef = engine.particles;

  engine.spawnParticles(1, 0, '#111111', 180);
  assert.equal(engine.particles.length, 180);
  const slot1Before = engine.particles[1];

  // Next spawn must overwrite slot 0 directly instead of shifting slot 1 into slot 0
  engine.spawnParticles(2, 1, '#ff0000', 1);
  assert.equal(engine.particles, particlesRef, 'particles array reference must stay intact');
  assert.equal(engine.particles.length, 180, 'particles length must stay capped at MAX_PARTICLES');
  assert.equal(engine.particles[0].color, '#ff0000', 'ring buffer must overwrite index 0');
  assert.equal(engine.particles[1], slot1Before, 'index 1 must not be shifted');

  // Bulk overflow stays capped at 180
  engine.spawnParticles(3, 2, '#00ff00', 250);
  assert.equal(engine.particles.length, 180);
});

test('ranged yokai skips getLaneMechas() scanning and fires on schedule when attackTimer expires', () => {
  const { engine } = createEngine(STAGES[3]);
  engine.startWaveNow(false);
  engine.energy = 999;
  engine.cards[0].cooldown = 0;
  engine.placeMechaAt(1, 3, 0);

  const raijin = engine.spawnEnemy('raijin', 1, false);
  raijin.x = 5.4;
  raijin.attackTimer = 0.5;

  let getLaneMechasCalls = 0;
  const origGetLaneMechas = engine.getLaneMechas.bind(engine);
  engine.getLaneMechas = (...args) => {
    getLaneMechasCalls++;
    return origGetLaneMechas(...args);
  };

  // While attackTimer > 0, ranged yokai holds position and does not allocate via getLaneMechas()
  engine.updateEnemies(0.1);
  assert.equal(getLaneMechasCalls, 0, 'Ranged yokai must not call getLaneMechas() while cooling down');
  assert.equal(raijin.x, 5.4, 'Ranged yokai with target in range must hold position');
  assert.equal(engine.chainArcs.length, 0);

  // Once attackTimer reaches 0, Raijin fires chain lightning
  engine.updateEnemies(0.45);
  assert.equal(getLaneMechasCalls, 0, 'Ranged yokai grid scan must avoid getLaneMechas() allocation');
  assert.equal(engine.chainArcs.length, 1, 'Raijin must fire when attackTimer expires');
});
