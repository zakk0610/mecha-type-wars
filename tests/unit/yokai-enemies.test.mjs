import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ENEMY_TYPES,
  YOKAI_GATTAI_RECIPE,
  STAGES,
  DEMON_STAGES,
} from '../../src/data/gameData.js';
import {
  ENEMY_TYPES as PVZ_ENEMY_TYPES,
  YOKAI_GATTAI_RECIPE as PVZ_YOKAI_GATTAI_RECIPE,
  STAGES as PVZ_STAGES,
} from '../../src/pvz/gameDataPvz.js';
import { createDefaultSave } from '../../src/engine/storage.js';
import { createDefaultSave as createDefaultPvzSave } from '../../src/pvz/storagePvz.js';
import { BattleEngine } from '../../src/engine/battle.js';
import { BattleEngine as PvzBattleEngine } from '../../src/pvz/battlePvz.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

const YOKAI_10_IDS = [
  'kappa',
  'karakasa',
  'chochin',
  'kamaitachi',
  'wanyudo',
  'yukionna',
  'raijin',
  'kitsune',
  'oni',
  'gashadokuro',
];
const ALL_YOKAI_IDS = [...YOKAI_10_IDS, 'yokai_gattai'];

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

test('all 10 Japanese yokai + 1 tri-fusion combiner have valid WebP sprites registered and distributed across stages', () => {
  const spritesSrc = fs.readFileSync(path.join(ROOT, 'src/engine/sprites.js'), 'utf8');
  for (const id of ALL_YOKAI_IDS) {
    const fp = path.join(ROOT, 'src/assets/sprites', `enemy_${id}.webp`);
    assert.ok(fs.existsSync(fp), `Missing yokai sprite: ${fp}`);
    const buf = fs.readFileSync(fp);
    assert.ok(buf.length > 1024, `Yokai sprite unexpectedly small: ${fp}`);
    assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP');
    assert.ok(spritesSrc.includes(`enemy_${id}.webp`), `sprites.js missing import for enemy_${id}.webp`);
    assert.ok(ENEMY_TYPES[id]?.isYokai, `Classic ENEMY_TYPES missing yokai ${id}`);
    assert.ok(PVZ_ENEMY_TYPES[id]?.isYokai, `PvZ ENEMY_TYPES missing yokai ${id}`);
  }

  // Every single one of the 10 stage yokai must appear in Classic Normal, Classic Demon, and PvZ stages
  const classicNormalSet = new Set(STAGES.flatMap((s) => s.waves.map((w) => w.type)));
  const classicDemonSet = new Set(DEMON_STAGES.flatMap((s) => s.waves.map((w) => w.type)));
  const pvzStageSet = new Set(PVZ_STAGES.flatMap((s) => s.waves.flatMap((w) => w.spawns.map((sp) => sp.type))));

  for (const id of YOKAI_10_IDS) {
    assert.ok(classicNormalSet.has(id), `Yokai ${id} must be assigned to at least one Classic Normal stage`);
    assert.ok(classicDemonSet.has(id), `Yokai ${id} must be assigned to at least one Classic Demon stage`);
    assert.ok(pvzStageSet.has(id), `Yokai ${id} must be assigned to at least one PvZ stage`);
  }

  assert.deepEqual(YOKAI_GATTAI_RECIPE.members, ['karakasa', 'chochin', 'oni']);
  assert.deepEqual(PVZ_YOKAI_GATTAI_RECIPE.members, ['karakasa', 'chochin', 'oni']);
});

test('classic BattleEngine executes all 7 yokai skills: %HP dmg, burn, def-disable, freeze, row-lightning, blink-step, and tri-fusion', () => {
  const save = createDefaultSave();
  save.unitLevels.shield = 10;
  const eng = new BattleEngine(STAGES[3], save, createStubRenderer(), createCallbacks());
  eng.running = true;

  // 1. % Max-HP damage (oni 12%)
  const shieldCard = eng.cards.find((c) => c.def.id === 'shield');
  const tank = eng.spawnAlly(shieldCard);
  tank.maxHp = 1000;
  tank.hp = 1000;
  tank.shieldHp = 0;
  tank.x = 500;
  const oni = eng.spawnEnemy('oni');
  oni.x = 530;
  const hpBeforeOni = tank.hp;
  eng.performEnemyAttack(oni, tank, 320, 140);
  const oniLoss = hpBeforeOni - tank.hp;
  assert.ok(oniLoss > oni.atk, `Oni %HP skill must deal extra damage beyond base atk (${oniLoss} > ${oni.atk})`);

  // 2. Burn ignition + tick damage (wanyudo)
  const wanyudo = eng.spawnEnemy('wanyudo');
  wanyudo.x = 530;
  tank.hp = 1000;
  eng.performEnemyAttack(wanyudo, tank, 320, 140);
  assert.ok(tank.burnTimer >= 4.5, 'Wanyudo must ignite ally with burnTimer >= 4.5s');
  const hpAfterIgnite = tank.hp;
  eng.update(0.6);
  assert.ok(tank.hp < hpAfterIgnite, 'Burn timer must tick damage onto burning ally');

  // 3. Temporary defense disable (kitsune / kappa)
  const freshTank = eng.spawnAlly(shieldCard);
  freshTank.x = 460;
  freshTank.hp = 800;
  freshTank.maxHp = 800;
  freshTank.shieldHp = 0;
  const normalHit = eng.damageAlly(freshTank, 80, null, 0.05);
  freshTank.defBreakTimer = 4.0;
  const brokenHit = eng.damageAlly(freshTank, 80, null, 0.05);
  assert.equal(normalHit.guardSuccess, true);
  assert.equal(brokenHit.guardSuccess, false);
  assert.equal(brokenHit.defDisabled, true);
  assert.ok(brokenHit.hpDmg > normalHit.hpDmg, 'Def-disabled ally must take strictly more damage');

  // 4. Freeze (yukionna)
  const freezeTarget = eng.spawnAlly(shieldCard);
  freezeTarget.x = 420;
  freezeTarget.hp = 900;
  freezeTarget.maxHp = 900;
  const yuki = eng.spawnEnemy('yukionna');
  yuki.x = 560;
  eng.performEnemyAttack(yuki, freezeTarget, 320, 140);
  // Advance projectile arrival
  for (let i = 0; i < 8; i++) eng.update(0.05);
  assert.ok(freezeTarget.freezeTimer > 2.0, 'Yukionna frost_fan must freeze target ally');
  const frozenX = freezeTarget.x;
  eng.update(0.2);
  assert.equal(freezeTarget.x, frozenX, 'Frozen ally must not move while frozen');

  // 5. Row-chaining lightning (raijin - 電一排, distinct from cannons)
  const engRow = new BattleEngine(STAGES[2], createDefaultSave(), createStubRenderer(), createCallbacks());
  engRow.running = true;
  const rowAllies = [0, 1, 2, 3].map((idx) => {
    const a = engRow.spawnAlly(engRow.cards[0]);
    a.x = 560 - idx * 55;
    a.hp = 600;
    a.maxHp = 600;
    return a;
  });
  const raijin = engRow.spawnEnemy('raijin');
  raijin.x = 640;
  engRow.performEnemyAttack(raijin, rowAllies[0], 320, 140);
  assert.equal(
    engRow.chainArcs.filter((c) => c.kind === 'yokai_lightning').length,
    4,
    'Raijin must chain lightning across 4 allies in a row'
  );
  for (const a of rowAllies) {
    assert.ok(a.hp < 600, 'Every ally in the lightning row must take damage');
    assert.ok(a.shockTimer >= 1.9, 'Every ally hit by Raijin must receive shock slowdown');
  }

  // 6. Blink-Step past 1 frontline ally (karakasa)
  const engBlink = new BattleEngine(STAGES[0], createDefaultSave(), createStubRenderer(), createCallbacks());
  engBlink.running = true;
  const blocker = engBlink.spawnAlly(engBlink.cards[0]);
  blocker.x = 400;
  const karakasa = engBlink.spawnEnemy('karakasa');
  karakasa.x = 432;
  karakasa.blinkCd = 0;
  engBlink.update(0.05);
  assert.ok(karakasa.x < blocker.x - 20, `Karakasa must blink-step past frontline ally (${karakasa.x} < ${blocker.x})`);
  assert.ok(
    engBlink.afterimages.some((ai) => ai.side === 'enemy' && ai.typeId === 'karakasa'),
    'Karakasa blink-step must emit enemy afterimages'
  );

  // 7. Tri-Fusion (百鬼合體 + 1.15s animation -> yokai_gattai) & interrupt counterplay
  const engFus = new BattleEngine(STAGES[3], createDefaultSave(), createStubRenderer(), createCallbacks());
  engFus.running = true;
  const m1 = engFus.spawnEnemy('karakasa');
  const m2 = engFus.spawnEnemy('chochin');
  const m3 = engFus.spawnEnemy('oni');
  m1.x = 620;
  m2.x = 660;
  m3.x = 700;
  engFus.update(0.1);
  assert.equal(engFus.gattaiAnims.length, 1, 'Presence of karakasa + chochin + oni must start tri-fusion animation');
  assert.ok(m1.merging && m2.merging && m3.merging, 'All 3 members must enter merging state');
  for (let i = 0; i < 25; i++) engFus.update(0.05);
  assert.equal(engFus.gattaiAnims.length, 0, 'Tri-fusion animation must complete cleanly');
  const gattai = engFus.enemies.find((e) => e.typeId === 'yokai_gattai');
  assert.ok(gattai, 'Tri-fusion must spawn yokai_gattai giant boss');
  assert.ok(gattai.scale >= 1.7, 'Merged yokai_gattai must be visually larger than standard enemies');
  assert.ok(gattai.hp >= 1000, 'Merged yokai_gattai must combine & amplify HP');

  // Interrupt test: killing 1 member during animation cancels fusion
  const engInt = new BattleEngine(STAGES[3], createDefaultSave(), createStubRenderer(), createCallbacks());
  engInt.running = true;
  const i1 = engInt.spawnEnemy('karakasa');
  const i2 = engInt.spawnEnemy('chochin');
  const i3 = engInt.spawnEnemy('oni');
  i1.x = 620;
  i2.x = 660;
  i3.x = 700;
  engInt.update(0.1);
  assert.equal(engInt.gattaiAnims.length, 1);
  i1.hp = 0;
  engInt.update(0.1);
  assert.equal(engInt.gattaiAnims.length, 0, 'Killing a fusion member must cancel fusion');
  assert.equal(i2.merging, false, 'Surviving members must resume normal combat when fusion is interrupted');
  assert.equal(engInt.enemies.some((e) => e.typeId === 'yokai_gattai'), false);
});

test('PvZ BattleEngine executes yokai row-lightning, blink-step over 1 cell, debuffs, and tri-fusion animation', () => {
  const save = createDefaultPvzSave();
  const eng = new PvzBattleEngine(PVZ_STAGES[3], save, createStubRenderer(), createCallbacks());
  eng.running = true;
  eng.phase = 'combat';
  eng.energy = 999;

  // Place 3 mechas in lane 1 to test Raijin full-row lightning
  for (const col of [1, 2, 3]) {
    eng.cards[0].cooldown = 0;
    eng.placeMechaAt(1, col, 0);
  }
  const raijin = eng.spawnEnemy('raijin', 1, false);
  raijin.x = 5.4;
  raijin.attackTimer = 0.01;
  eng.updateEnemies(0.05);
  assert.equal(eng.chainArcs.length, 3, 'PvZ Raijin must shock all 3 mechas along lane 1');
  for (const col of [1, 2, 3]) {
    assert.ok(eng.grid[1][col].shockTimer > 1.5, `Mecha at col ${col} must be shocked`);
  }

  // Blink-step over 1 mecha cell (karakasa)
  eng.cards[0].cooldown = 0;
  eng.placeMechaAt(2, 3, 0);
  const karakasa = eng.spawnEnemy('karakasa', 2, false);
  karakasa.x = 3.85;
  karakasa.blinkCd = 0;
  eng.updateEnemies(0.05);
  assert.ok(karakasa.jumpAnim > 0 && karakasa.jumpEndX < 3.0, 'PvZ Karakasa must blink-step past 1 mecha cell');

  // Tri-fusion in PvZ
  const engFus = new PvzBattleEngine(PVZ_STAGES[3], createDefaultPvzSave(), createStubRenderer(), createCallbacks());
  engFus.running = true;
  engFus.phase = 'combat';
  const a = engFus.spawnEnemy('karakasa', 0, false);
  const b = engFus.spawnEnemy('chochin', 1, false);
  const c = engFus.spawnEnemy('oni', 2, false);
  a.x = 6.2;
  b.x = 6.5;
  c.x = 6.8;
  engFus.updateEnemies(0.1);
  assert.equal(engFus.gattaiAnims.length, 1, 'PvZ tri-fusion must start when all 3 members are live');
  for (let i = 0; i < 25; i++) engFus.updateEnemies(0.05);
  assert.ok(engFus.enemies.some((e) => e.def.id === 'yokai_gattai'), 'PvZ tri-fusion must produce yokai_gattai');
});
