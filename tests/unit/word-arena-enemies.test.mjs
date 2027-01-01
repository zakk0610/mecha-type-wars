import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  ENEMY_TYPES,
  STAGES,
  getEnemyCannonDef,
} from '../../src/data/gameData.js';
import { ENEMY_TYPES as PVZ_ENEMY_TYPES } from '../../src/pvz/gameDataPvz.js';
import { BattleEngine } from '../../src/engine/battle.js';
import { createDefaultSave } from '../../src/engine/storage.js';
import { getBgmTrackForStage } from '../../src/engine/bgmTracks.js';

const WORD_ARENA_ENEMY_IDS = [
  'slime_knight',
  'goblin_rogue',
  'phantom_mage',
  'clockwork_gunner',
  'stone_golem',
  'imp_lancer',
  'shura_oni',
  'omega_mecha',
];

function createStubRenderer() {
  return { groundY: 258, airY: 128, render() {} };
}

function createCallbacks() {
  return {
    onHudUpdate: () => {},
    onBattleEnd: () => {},
    onKeyFeedback: () => {},
    onExpGain: () => {},
    onAirdropChoices: () => {},
  };
}

function parseWebpVP8X(buf) {
  assert.equal(buf.toString('ascii', 0, 4), 'RIFF');
  assert.equal(buf.toString('ascii', 8, 12), 'WEBP');
  const chunk = buf.toString('ascii', 12, 16);
  if (chunk === 'VP8X') {
    const flags = buf[20];
    const alpha = Boolean(flags & 0x10);
    const w = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
    const h = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
    return { w, h, alpha };
  }
  return null;
}

test('all 8 Word Arena enemies have 256x256 RGBA WebP sprites and stay Classic-only (excluded from PvZ)', () => {
  for (const id of WORD_ARENA_ENEMY_IDS) {
    const fp = path.resolve(`src/assets/sprites/enemy_${id}.webp`);
    assert.ok(fs.existsSync(fp), `Missing Word Arena sprite: ${fp}`);
    const buf = fs.readFileSync(fp);
    assert.ok(buf.length > 5000 && buf.length < 40000, `Unexpected sprite size for ${id}: ${buf.length} bytes`);
    const meta = parseWebpVP8X(buf);
    assert.ok(meta, `Sprite ${id} must be VP8X RGBA WebP`);
    assert.equal(meta.w, 256, `Sprite ${id} width must be 256`);
    assert.equal(meta.h, 256, `Sprite ${id} height must be 256`);
    assert.equal(meta.alpha, true, `Sprite ${id} must preserve alpha channel`);

    assert.ok(ENEMY_TYPES[id]?.isWordArena, `Classic ENEMY_TYPES missing Word Arena enemy ${id}`);
    assert.equal(PVZ_ENEMY_TYPES[id], undefined, `Word Arena enemy ${id} must stay Classic-only`);
  }

  for (const bg of ['bg_sanctuary.webp', 'bg_volcano.webp']) {
    const fp = path.resolve('src/assets/backgrounds', bg);
    assert.ok(fs.existsSync(fp), `Missing Word Arena background: ${bg}`);
    assert.ok(fs.statSync(fp).size > 15000, `Background ${bg} unexpectedly small`);
  }
});

test('Classic Stages 7 (Sanctuary) and 8 (Volcano) cover all 8 Word Arena enemies with dedicated BGM and cut-ins', () => {
  assert.equal(STAGES.length, 9);
  const st7 = STAGES[6];
  const st8 = STAGES[7];

  assert.equal(st7.id, 7);
  assert.equal(st7.theme, 'sanctuary');
  assert.equal(st7.bossType, 'shura_oni');
  assert.equal(getBgmTrackForStage(st7), 'sanctuary');
  assert.equal(getEnemyCannonDef(st7).cutinKey, 'enemy_shura');

  assert.equal(st8.id, 8);
  assert.equal(st8.theme, 'volcano');
  assert.equal(st8.bossType, 'omega_mecha');
  assert.equal(getBgmTrackForStage(st8), 'volcano');
  assert.equal(getEnemyCannonDef(st8).cutinKey, 'enemy_omega');

  const coveredIds = new Set([
    ...st7.waves.map((w) => w.type),
    st7.bossType,
    ...st8.waves.map((w) => w.type),
    st8.bossType,
  ]);
  for (const id of WORD_ARENA_ENEMY_IDS) {
    assert.ok(coveredIds.has(id), `Stages 7-8 must showcase Word Arena enemy ${id}`);
  }

  // Visual proportion ladder: nimble mobs < heavy tank < Stage 7 boss < Stage 8 kaiju boss
  assert.ok(ENEMY_TYPES.goblin_rogue.scale < ENEMY_TYPES.slime_knight.scale);
  assert.ok(ENEMY_TYPES.imp_lancer.scale < ENEMY_TYPES.slime_knight.scale);
  assert.ok(ENEMY_TYPES.slime_knight.scale < ENEMY_TYPES.stone_golem.scale);
  assert.ok(ENEMY_TYPES.stone_golem.scale < ENEMY_TYPES.shura_oni.scale);
  assert.ok(ENEMY_TYPES.shura_oni.scale < ENEMY_TYPES.omega_mecha.scale);
});

test('Word Arena enemy skills execute cleanly in Classic BattleEngine (freeze, blink, def-break, burn, chain-shock, bosses)', () => {
  const save = createDefaultSave();
  save.unitLevels.shield = 10;
  const eng = new BattleEngine(STAGES[6], save, createStubRenderer(), createCallbacks());
  eng.running = true;
  const shieldCard = eng.cards.find((c) => c.def.id === 'shield');

  // 1. Slime Knight melee freezes ally
  const tank1 = eng.spawnAlly(shieldCard);
  tank1.maxHp = 1000;
  tank1.hp = 1000;
  tank1.shieldHp = 0;
  tank1.x = 400;
  const slime = eng.spawnEnemy('slime_knight');
  slime.x = 432;
  eng.performEnemyAttack(slime, tank1, 258, 128);
  assert.ok(tank1.freezeTimer > 0, 'Slime Knight must apply freeze on hit');

  // 2. Goblin Rogue blinks past frontline leaving afterimages
  const engBlink = new BattleEngine(STAGES[6], save, createStubRenderer(), createCallbacks());
  engBlink.running = true;
  const blocker = engBlink.spawnAlly(engBlink.cards.find((c) => c.def.id === 'shield'));
  blocker.x = 420;
  const goblin = engBlink.spawnEnemy('goblin_rogue');
  goblin.x = 465;
  goblin.blinkCd = 0;
  engBlink.update(0.05);
  assert.ok(goblin.x < blocker.x, 'Goblin Rogue must blink past frontline blocker');
  assert.ok(engBlink.afterimages.length > 0, 'Goblin Rogue blink must leave afterimages');

  // 3. Stone Golem deals extra %HP smash damage beyond base atk
  const tankGolem = eng.spawnAlly(shieldCard);
  tankGolem.maxHp = 1200;
  tankGolem.hp = 1200;
  tankGolem.shieldHp = 0;
  tankGolem.x = 500;
  const golem = eng.spawnEnemy('stone_golem');
  golem.x = 540;
  eng.performEnemyAttack(golem, tankGolem, 258, 128);
  assert.ok(1200 - tankGolem.hp > golem.atk, 'Stone Golem smash must deal extra HP damage');

  // 4. Phantom Mage AoE purple orb applies def-break on impact
  const tank2 = eng.spawnAlly(shieldCard);
  tank2.maxHp = 1000;
  tank2.hp = 1000;
  tank2.x = 320;
  const mage = eng.spawnEnemy('phantom_mage');
  mage.x = 500;
  eng.performEnemyAttack(mage, tank2, 258, 128);
  assert.equal(eng.projectiles.length, 1);
  eng.updateProjectiles(0.4);
  assert.ok(tank2.defBreakTimer > 0, 'Phantom Mage orb must apply defBreakTimer');

  // 5. Clockwork Gunner mortar shell applies burn on impact
  const tank3 = eng.spawnAlly(shieldCard);
  tank3.maxHp = 1000;
  tank3.hp = 1000;
  tank3.x = 260;
  const gunner = eng.spawnEnemy('clockwork_gunner');
  gunner.x = 480;
  eng.performEnemyAttack(gunner, tank3, 258, 128);
  eng.updateProjectiles(0.45);
  assert.ok(tank3.burnTimer > 0, 'Clockwork Gunner shell must ignite target');

  // 6. Imp Lancer chains shock across multiple allies
  const engChain = new BattleEngine(STAGES[7], save, createStubRenderer(), createCallbacks());
  engChain.running = true;
  const chainCard = engChain.cards.find((c) => c.def.id === 'shield');
  const a1 = engChain.spawnAlly(chainCard);
  const a2 = engChain.spawnAlly(chainCard);
  const a3 = engChain.spawnAlly(chainCard);
  a1.x = 440;
  a2.x = 390;
  a3.x = 340;
  const imp = engChain.spawnEnemy('imp_lancer');
  imp.x = 520;
  engChain.performEnemyAttack(imp, a1, 258, 128);
  assert.ok(a1.shockTimer > 0 && a2.shockTimer > 0 && a3.shockTimer > 0, 'Imp Lancer must chain-shock 3 allies');

  // 7. Shura Oni boss burns and knocks back frontline; Omega Mecha boss fires piercing def-break + shock beam
  const engBoss = new BattleEngine(STAGES[7], save, createStubRenderer(), createCallbacks());
  engBoss.running = true;
  const bossCard = engBoss.cards.find((c) => c.def.id === 'shield');
  const front = engBoss.spawnAlly(bossCard);
  front.x = 460;
  front.hp = 9999;
  front.maxHp = 9999;
  front.shieldHp = 0;
  const shura = engBoss.spawnEnemy('shura_oni', true);
  shura.x = 510;
  engBoss.performEnemyAttack(shura, front, 258, 128);
  assert.ok(front.burnTimer > 0, 'Shura Oni boss must apply burn');
  assert.ok(front.kbTimer > 0, 'Shura Oni boss must knock back frontline');

  const front2 = engBoss.spawnAlly(bossCard);
  front2.x = 420;
  front2.hp = 9999;
  front2.maxHp = 9999;
  front2.shieldHp = 0;
  const omega = engBoss.spawnEnemy('omega_mecha', true);
  omega.x = 560;
  engBoss.performEnemyAttack(omega, front2, 258, 128);
  assert.ok(front2.defBreakTimer > 0 && front2.shockTimer > 0, 'Omega Mecha beam must apply def-break and shock');
});
