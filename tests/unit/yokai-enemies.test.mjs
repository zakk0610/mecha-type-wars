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

  // Elemental immunities & air cannon dodge in PvZ
  const engImm = new PvzBattleEngine(PVZ_STAGES[3], createDefaultPvzSave(), createStubRenderer(), createCallbacks());
  engImm.running = true;
  engImm.phase = 'combat';
  engImm.cannonDodgeRng = () => 0.99;
  const yuki = engImm.spawnEnemy('yukionna', 0, false);
  const wany = engImm.spawnEnemy('wanyudo', 1, false);
  const gasha = engImm.spawnEnemy('gashadokuro', 2, false);
  const rai = engImm.spawnEnemy('raijin', 3, false);
  yuki.x = 5;
  wany.x = 5;
  gasha.x = 5;
  rai.x = 5;
  assert.equal(engImm.applyEnemyFreeze(yuki, 4.0), false, 'PvZ Yukionna must be immune to freeze');
  assert.equal(engImm.applyEnemyBurn(wany, 5.0, 20), false, 'PvZ Wanyudo must be immune to burn');
  assert.equal(engImm.applyEnemySlow(rai, 3.0), false, 'PvZ Raijin must be immune to slow');
  const gashaX0 = gasha.x;
  engImm.damageEnemyDirect(gasha, 30, '#38bdf8', { kbCols: 1.5 });
  assert.equal(gasha.x, gashaX0, 'PvZ Gashadokuro must resist knockback while still taking damage');

  // PvZ air cannon dodge + zero-whiff safeguard
  const engDodge = new PvzBattleEngine(PVZ_STAGES[2], createDefaultPvzSave(), createStubRenderer(), createCallbacks());
  engDodge.running = true;
  engDodge.phase = 'combat';
  engDodge.cannonDodgeRng = () => 0.01;
  const air1 = engDodge.spawnEnemy('ufo', 0, false);
  const air2 = engDodge.spawnEnemy('chochin', 1, false);
  air1.x = 3.0;
  air2.x = 6.0;
  const hits = engDodge.resolveEnemyCannonDodges([air1, air2], 'freeze');
  assert.equal(hits.length, 1, 'PvZ zero-whiff safeguard must guarantee frontmost air enemy is hit');
  assert.equal(hits[0].uid, air1.uid);
  assert.equal(air2.lastCannonDodged, true);
});

test('classic-only Menreiki (附身面靈機) has valid WebP sprite, 3-second chant takeover with reversed mecha, and full interrupt counterplay', () => {
  const spritesSrc = fs.readFileSync(path.join(ROOT, 'src/engine/sprites.js'), 'utf8');
  const fp = path.join(ROOT, 'src/assets/sprites', 'enemy_menreiki.webp');
  assert.ok(fs.existsSync(fp), 'Missing enemy_menreiki.webp sprite');
  const buf = fs.readFileSync(fp);
  assert.ok(buf.length > 1024, 'enemy_menreiki.webp unexpectedly small');
  assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF');
  assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP');
  assert.ok(spritesSrc.includes('enemy_menreiki.webp'), 'sprites.js missing import for enemy_menreiki.webp');

  assert.ok(ENEMY_TYPES.menreiki?.isYokai && ENEMY_TYPES.menreiki?.classicOnly, 'Classic ENEMY_TYPES must define classicOnly yokai menreiki');
  assert.equal(ENEMY_TYPES.menreiki.possessCastDuration, 3.0, 'Menreiki chant duration must be 3.0 seconds');
  assert.equal(ENEMY_TYPES.menreiki.possessCooldown, 2.0, 'Menreiki interrupt cooldown must be 2.0 seconds');
  assert.equal(PVZ_ENEMY_TYPES.menreiki, undefined, 'Menreiki must remain Classic-only (not in PvZ)');

  const classicNormalSet = new Set(STAGES.flatMap((s) => s.waves.map((w) => w.type)));
  const classicDemonSet = new Set(DEMON_STAGES.flatMap((s) => s.waves.map((w) => w.type)));
  assert.ok(classicNormalSet.has('menreiki'), 'Menreiki must appear in Classic Normal stages');
  assert.ok(classicDemonSet.has('menreiki'), 'Menreiki must appear in Classic Demon stages');

  // 1. 3-second chant, priority typing tag, and reversed mecha takeover
  const save = createDefaultSave();
  save.unitLevels.shield = 5;
  save.unitLevels.beam = 5;
  const eng = new BattleEngine(STAGES[2], save, createStubRenderer(), createCallbacks());
  eng.running = true;
  eng.reactorTimer = 5;
  eng.waveStates.forEach((w) => {
    w.spawned = w.count;
  });
  eng.endlessTimer = 9999;

  // Spawn 4 frontline regular mobs ahead so we verify chanting Menreiki still gets priority prompt
  for (let i = 0; i < 4; i++) {
    const mob = eng.spawnEnemy('cube');
    mob.x = 580 + i * 25;
  }
  const ally = eng.spawnAlly(eng.cards[0]); // shield mecha
  ally.x = 460;
  ally.hp = 9999;
  ally.maxHp = 9999;
  // Move frontline cubes away from ally so they don't kill/KB ally during test
  eng.enemies.forEach((e, idx) => {
    e.x = 200 + idx * 15;
    e.freezeTimer = 10;
  });

  const menreiki = eng.spawnEnemy('menreiki');
  menreiki.x = 640;
  menreiki.possessCd = 0;

  eng.update(0.05);
  assert.equal(menreiki.possessing, true, 'Menreiki must start chanting when ally is within range');
  assert.equal(menreiki.possessTargetUid, ally.uid, 'Menreiki must lock onto the ally in range');
  assert.ok(menreiki.possessTimer > 2.8 && menreiki.possessTimer <= 3.0, 'Initial chant timer must start at 3.0s');
  assert.ok(menreiki.prompt, 'Chanting Menreiki must receive top typing prompt priority even with 4 mobs ahead');

  // Still chanting after 2.4s (not yet taken over)
  for (let i = 0; i < 48; i++) eng.update(0.05);
  assert.equal(menreiki.possessing, true, 'Chant must not finish before 3 seconds');
  assert.ok(eng.allies.some((a) => a.uid === ally.uid), 'Ally must still be on player side before 3s completes');

  // Complete remaining chant past 3.0s
  for (let i = 0; i < 16; i++) eng.update(0.05);
  assert.equal(eng.allies.some((a) => a.uid === ally.uid), false, 'Hijacked ally must leave player allies list');
  assert.equal(eng.enemies.some((e) => e.uid === menreiki.uid), false, 'Menreiki must merge into the mecha and disappear');
  const possessed = eng.enemies.find((e) => e.isPossessedMecha);
  assert.ok(possessed, 'Possession must create an isPossessedMecha enemy');
  assert.equal(possessed.facing, -1, 'Possessed mecha must reverse direction (facing = -1)');
  assert.equal(possessed.possessedMechaId, ally.typeId, 'Possessed mecha must preserve hijacked mecha type');
  assert.equal(possessed.possessedForm, ally.form, 'Possessed mecha must preserve hijacked mecha form');
  assert.equal(possessed.possessedEvoStage, ally.evoStage, 'Possessed mecha must preserve hijacked mecha evoStage');

  // Possessed mecha marches LEFT toward player base!
  const startX = possessed.x;
  eng.update(0.25);
  assert.ok(possessed.x < startX, `Possessed mecha must march left toward player base (${possessed.x} < ${startX})`);

  // 2. Interrupt via Knockback
  const engKb = new BattleEngine(STAGES[2], createDefaultSave(), createStubRenderer(), createCallbacks());
  engKb.running = true;
  engKb.waveStates.forEach((w) => { w.spawned = w.count; });
  engKb.endlessTimer = 9999;
  const aKb = engKb.spawnAlly(engKb.cards[0]);
  aKb.x = 450;
  const mKb = engKb.spawnEnemy('menreiki');
  mKb.x = 620;
  mKb.possessCd = 0;
  engKb.update(0.05);
  assert.equal(mKb.possessing, true);
  engKb.applyKnockback(mKb, 'enemy', 1.0);
  assert.equal(mKb.possessing, false, 'Knockback must interrupt Menreiki chant');
  assert.equal(mKb.possessTargetUid, null);
  assert.equal(mKb.possessCd, 2.0, 'Interrupted chant must enter 2s cooldown');

  // 3. Interrupt via Freeze Base Cannon & Burn Base Cannon
  for (const turretId of ['freeze', 'burn', 'pierce', 'knockback']) {
    const sv = createDefaultSave();
    sv.selectedTurret = turretId;
    sv.settings.cannonCutin = false;
    const engCan = new BattleEngine(STAGES[2], sv, createStubRenderer(), createCallbacks());
    engCan.running = true;
    engCan.waveStates.forEach((w) => { w.spawned = w.count; });
    engCan.endlessTimer = 9999;
    const aCan = engCan.spawnAlly(engCan.cards[0]);
    aCan.x = 450;
    const mCan = engCan.spawnEnemy('menreiki');
    mCan.x = 620;
    mCan.hp = 9999;
    mCan.maxHp = 9999;
    mCan.possessCd = 0;
    engCan.update(0.05);
    assert.equal(mCan.possessing, true, `Setup chanting for ${turretId} cannon test`);
    engCan.cannonCharge = engCan.turretDef.chargeTime;
    engCan.fireBaseCannon();
    assert.equal(mCan.possessing, false, `Base cannon (${turretId}) must interrupt Menreiki chant`);
  }

  // 4. Interrupt via Kill
  const engKill = new BattleEngine(STAGES[2], createDefaultSave(), createStubRenderer(), createCallbacks());
  engKill.running = true;
  const aKill = engKill.spawnAlly(engKill.cards[0]);
  aKill.x = 450;
  const mKill = engKill.spawnEnemy('menreiki');
  mKill.x = 620;
  mKill.possessCd = 0;
  engKill.update(0.05);
  assert.equal(mKill.possessing, true);
  engKill.damageEnemy(mKill, 9999, '#facc15', true, true, true);
  assert.equal(mKill.possessing, false, 'Killing Menreiki must clear possessing state');
  assert.ok(engKill.allies.some((a) => a.uid === aKill.uid && a.hp > 0), 'Ally must remain safe when Menreiki is killed');

  // 5. Possessed mecha attacks left against our remaining allies & player base
  const engAtk = new BattleEngine(STAGES[2], createDefaultSave(), createStubRenderer(), createCallbacks());
  engAtk.running = true;
  const victim = engAtk.spawnAlly(engAtk.cards[0]);
  victim.x = 500;
  const mate = engAtk.spawnAlly(engAtk.cards[0]);
  mate.x = 468;
  mate.hp = 500;
  mate.maxHp = 500;
  mate.shieldHp = 0;
  const caster = engAtk.spawnEnemy('menreiki');
  caster.x = 640;
  const flipped = engAtk.completePossession(caster, victim);
  assert.ok(flipped && flipped.isPossessedMecha && flipped.facing === -1);
  engAtk.performEnemyAttack(flipped, mate, 320, 140);
  assert.ok(mate.hp < 500, 'Possessed mecha must attack remaining allied mechas to its left');

  // 6. Renderer draws chant tethers & horizontally flips possessed mecha with scale(-1, 1) (zero shadowBlur)
  const renSrc = fs.readFileSync(path.join(ROOT, 'src/engine/renderer.js'), 'utf8');
  assert.ok(renSrc.includes('drawPossessionTethers('), 'Renderer must draw possession spirit tethers during 3s chant');
  assert.ok(renSrc.includes('e.isPossessedMecha'), 'Renderer must handle isPossessedMecha state');
  assert.ok(renSrc.includes('ctx.scale(-1, 1)'), 'Renderer must horizontally flip possessed mecha sprite to face left');
  assert.ok(
    renSrc.includes('getMechaSprite(e.possessedMechaId, e.possessedEvoStage || 0, e.possessedForm || null)'),
    'Renderer must reuse exact mecha form/evo sprite for possessed mecha'
  );
  assert.equal(/\.shadowBlur\s*=/.test(renSrc), false, 'Renderer must preserve zero shadowBlur invariant');
});

test('Gashadokuro bone-pile revive sprite exists and works in both Classic and PvZ (revives once after 3s, prevented by Base Cannon)', () => {
  // 1. Asset & sprite registration check
  const bonesFp = path.join(ROOT, 'src/assets/sprites', 'enemy_gashadokuro_bones.webp');
  assert.ok(fs.existsSync(bonesFp), 'Missing enemy_gashadokuro_bones.webp sprite');
  const bonesBuf = fs.readFileSync(bonesFp);
  assert.ok(bonesBuf.length > 1024, 'Bone-pile sprite unexpectedly small');
  assert.equal(bonesBuf.subarray(0, 4).toString('ascii'), 'RIFF');
  assert.equal(bonesBuf.subarray(8, 12).toString('ascii'), 'WEBP');
  const spritesSrc = fs.readFileSync(path.join(ROOT, 'src/engine/sprites.js'), 'utf8');
  assert.ok(spritesSrc.includes('enemy_gashadokuro_bones.webp'), 'sprites.js must import enemy_gashadokuro_bones.webp');
  assert.equal(ENEMY_TYPES.gashadokuro.reviveOnce, true);
  assert.equal(ENEMY_TYPES.gashadokuro.reviveDelay, 3.0);
  assert.equal(PVZ_ENEMY_TYPES.gashadokuro.reviveOnce, true);
  assert.equal(PVZ_ENEMY_TYPES.gashadokuro.reviveDelay, 3.0);

  // 2. Classic BattleEngine: normal kill -> collapses into bone pile -> revives once after 3s -> 2nd kill is permanent
  const classicSave = createDefaultSave();
  classicSave.selectedTurret = 'knockback';
  const classic = new BattleEngine(STAGES[3], classicSave, createStubRenderer(), createCallbacks());
  classic.running = true;
  const skel = classic.spawnEnemy('gashadokuro');
  const killsBefore = classic.kills;
  classic.damageEnemy(skel, skel.maxHp * 3, '#fde047', false, true, true);
  assert.equal(skel.reviving, true, 'Classic Gashadokuro must collapse into bone pile on first non-cannon death');
  assert.equal(skel.hp, 0);
  assert.equal(skel.prompt, null, 'Collapsed bone pile must clear typing prompt');
  assert.equal(classic.kills, killsBefore, 'Collapse into bones must not double-count kills');
  assert.ok(classic.enemies.includes(skel), 'Bone pile must remain on battlefield during 3s countdown');

  // Invulnerable while reviving & still bone pile before 3s
  classic.update(1.5);
  assert.equal(skel.reviving, true, 'Bone pile must still be reviving at 1.5s');
  classic.damageEnemy(skel, 9999, '#ffffff', false, false, false, false, false, true);
  assert.equal(skel.reviving, true, 'Bone pile must ignore damage while reviving');

  // After total 3.0s, revives once with partial HP
  classic.update(1.6);
  assert.equal(skel.reviving, false, 'Gashadokuro must finish reviving after 3s');
  assert.equal(skel.revived, true, 'Gashadokuro must be marked revived');
  assert.ok(skel.hp > 0 && skel.hp <= skel.maxHp, 'Revived Gashadokuro must have positive HP');

  // Second death is permanent (no second revive)
  classic.damageEnemy(skel, skel.maxHp * 3, '#fde047', false, true, true);
  assert.equal(skel.reviving, false, 'Revived Gashadokuro must not revive a second time');
  assert.equal(classic.kills, killsBefore + 1, 'Permanent death must increment kills');

  // 3. Classic BattleEngine: Base Cannon kill prevents revive completely!
  const skelCannon = classic.spawnEnemy('gashadokuro');
  skelCannon.hp = 10;
  classic.cannonCharge = classic.turretDef.chargeTime;
  classic.executeBaseCannonImpact();
  assert.equal(skelCannon.reviving, false, 'Base Cannon kill must prevent Classic Gashadokuro from reviving');
  assert.ok(skelCannon.hp <= 0, 'Base Cannon must permanently destroy low-HP Gashadokuro');

  // 4. PvZ BattleEngine: normal kill -> bone pile -> revives once after 3s -> 2nd kill permanent
  const pvzSave = createDefaultPvzSave();
  pvzSave.selectedTurret = 'knockback';
  const pvz = new PvzBattleEngine(PVZ_STAGES[3], pvzSave, createStubRenderer(), createCallbacks());
  pvz.running = true;
  pvz.phase = 'combat';
  const pvzSkel = pvz.spawnEnemy('gashadokuro', 2, false);
  pvzSkel.x = 4.5;
  const pvzKillsBefore = pvz.kills;
  pvz.damageEnemyDirect(pvzSkel, pvzSkel.maxHp * 3, '#fde047', { breakArmor: true });
  assert.equal(pvzSkel.reviving, true, 'PvZ Gashadokuro must collapse into bone pile on first non-cannon death');
  assert.equal(pvzSkel.hp, 0);
  assert.equal(pvz.kills, pvzKillsBefore, 'PvZ bone collapse must not prematurely award kill');

  pvz.updateEnemies(1.5);
  assert.equal(pvzSkel.reviving, true, 'PvZ bone pile must still be reviving at 1.5s');
  pvz.updateEnemies(1.6);
  assert.equal(pvzSkel.reviving, false, 'PvZ Gashadokuro must revive after 3s');
  assert.equal(pvzSkel.revived, true);
  assert.ok(pvzSkel.hp > 0);

  pvz.damageEnemyDirect(pvzSkel, pvzSkel.maxHp * 3, '#fde047', { breakArmor: true });
  assert.equal(pvzSkel.reviving, false, 'PvZ Gashadokuro must not revive a second time');
  assert.equal(pvz.kills, pvzKillsBefore + 1);

  // 5. PvZ BattleEngine: Base Cannon kill prevents revive completely!
  const pvzCannonSkel = pvz.spawnEnemy('gashadokuro', 1, false);
  pvzCannonSkel.x = 4.0;
  pvzCannonSkel.hp = 10;
  pvz.executeBaseCannonImpact();
  assert.equal(pvzCannonSkel.reviving, false, 'Base Cannon kill must prevent PvZ Gashadokuro from reviving');
  assert.ok(pvzCannonSkel.hp <= 0);
});
