import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  BASE_TURRETS,
  ENEMY_TYPES,
  STAGES,
  DEMON_STAGES,
  STAGE_GIMMICKS,
  getStageGimmickDef,
  getEnemyCannonDef,
} from '../../src/data/gameData.js';
import { BASE_TURRETS as PVZ_BASE_TURRETS } from '../../src/pvz/gameDataPvz.js';
import { createDefaultSave } from '../../src/engine/storage.js';
import { BattleEngine } from '../../src/engine/battle.js';
import { getBgmTrackForStage, BGM_TRACKS } from '../../src/engine/bgmTracks.js';
import { isMegaCannonBeam } from '../../src/engine/megaBeamRenderer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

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

test('both Classic and PvZ base cannons have zero stage-clear unlocks (gold-only purchase)', () => {
  for (const t of BASE_TURRETS) {
    assert.equal(t.unlockStage, undefined, `Classic turret ${t.id} must not unlock by stage clear`);
  }
  for (const t of PVZ_BASE_TURRETS) {
    assert.equal(t.unlockStage, undefined, `PvZ turret ${t.id} must not unlock by stage clear`);
  }
});

test('Stage 6 (月夜鳥居) and Demon 6 (紅月妖城) are 100% pure Japanese yokai stages with shrine backdrop and BGM', () => {
  assert.equal(STAGES.length, 8);
  assert.equal(DEMON_STAGES.length, 6);

  const stage6 = STAGES[5];
  const demon6 = DEMON_STAGES[5];
  assert.equal(stage6.id, 6);
  assert.equal(stage6.theme, 'shrine');
  assert.equal(stage6.yokaiOnly, true);
  assert.equal(demon6.theme, 'demon_shrine');
  assert.equal(demon6.yokaiOnly, true);

  for (const st of [stage6, demon6]) {
    const allIds = [
      ...st.waves.map((w) => w.type),
      st.bossType,
      ...(st.bossEscorts || []),
      ...(st.counterPushSquad || []),
    ];
    for (const id of allIds) {
      assert.ok(ENEMY_TYPES[id]?.isYokai, `Stage ${st.name} must only spawn Japanese yokai, found ${id}`);
    }
  }

  // Dedicated shrine WebP backdrop and 256-step BGM track exist
  const bgPath = path.join(ROOT, 'src/assets/backgrounds/bg_shrine.webp');
  assert.ok(fs.existsSync(bgPath), 'bg_shrine.webp must exist');
  assert.ok(fs.statSync(bgPath).size > 10000, 'bg_shrine.webp must be a valid non-empty image');
  assert.equal(getBgmTrackForStage(stage6), 'shrine');
  assert.equal(getBgmTrackForStage(demon6), 'shrine');
  assert.ok(BGM_TRACKS.shrine);

  // Every core normal stage 1..6 maps to a distinct enemy fortress cannon and a unique stage gimmick
  const coreStages = STAGES.slice(0, 6);
  const cannonIds = new Set(coreStages.map((st) => getEnemyCannonDef(st, false, false).id));
  assert.equal(cannonIds.size, 6, 'Stages 1..6 must each have a unique enemy fortress cannon');
  const gimmickIds = new Set(coreStages.map((st) => st.gimmick));
  assert.equal(gimmickIds.size, 6, 'Stages 1..6 must each have a unique stage gimmick');
  for (const st of [...STAGES, ...DEMON_STAGES]) {
    const gDef = getStageGimmickDef(st);
    assert.ok(gDef && STAGE_GIMMICKS[st.gimmick], `Stage ${st.name} must define a valid STAGE_GIMMICKS entry`);
  }
});

test('Stage 2 geothermal vents damage ground units while leaving flying units unharmed', () => {
  const save = createDefaultSave();
  save.unlockedUnits = ['shield', 'falcon'];
  save.deck = ['shield', 'falcon'];
  const eng = new BattleEngine(STAGES[1], save, createStubRenderer(), createCallbacks());
  eng.running = true;
  eng.hits = 5;
  eng.reactorTimer = 6.5;

  const groundAlly = eng.spawnAlly(eng.cards.find((c) => c.def.id === 'shield'));
  const flyingAlly = eng.spawnAlly(eng.cards.find((c) => c.def.id === 'falcon'));
  groundAlly.x = 500;
  flyingAlly.x = 500;
  groundAlly.shieldHp = 0;
  flyingAlly.shieldHp = 0;
  const gHpBefore = groundAlly.hp;
  const fHpBefore = flyingAlly.hp;

  const enemy = eng.spawnEnemy('tank');
  enemy.x = 500;
  const eHpBefore = enemy.hp;

  eng.geysers.push({ uid: 999, x: 500, radius: 74, phase: 'erupt', timer: 3.0, maxTimer: 4.2, tickTimer: 0.05 });
  eng.updateStageGimmick(0.2);

  assert.ok(groundAlly.hp < gHpBefore, 'Ground ally inside erupting geothermal vent must take damage');
  assert.equal(flyingAlly.hp, fHpBefore, 'Flying ally must be immune to geothermal eruption');
  assert.ok(enemy.hp < eHpBefore, 'Ground enemy inside erupting geothermal vent must take damage');
});

test('Stage 3 skybridge wind slows ground allies in headwind while flying allies remain immune', () => {
  const save = createDefaultSave();
  save.unlockedUnits = ['shield', 'falcon'];
  save.deck = ['shield', 'falcon'];
  const eng = new BattleEngine(STAGES[2], save, createStubRenderer(), createCallbacks());
  eng.running = true;
  eng.reactorTimer = 6.5;
  eng.windState.dir = -1;
  eng.windState.timer = 5;

  const groundAlly = eng.spawnAlly(eng.cards.find((c) => c.def.id === 'shield'));
  const flyingAlly = eng.spawnAlly(eng.cards.find((c) => c.def.id === 'falcon'));
  groundAlly.x = 120;
  flyingAlly.x = 120;
  const gSpeed = groundAlly.speed;
  const fSpeed = flyingAlly.speed;

  eng.update(0.5);
  const gMoved = groundAlly.x - 120;
  const fMoved = flyingAlly.x - 120;
  assert.ok(gMoved < gSpeed * 0.5 * 0.85, 'Headwind must slow ground ally advance');
  assert.ok(fMoved >= fSpeed * 0.5 * 0.95, 'Flying ally must remain immune to headwind slowdown');
});

test('Stage 4 naval core, Stage 5 shadow crystal & void cannon, and Stage 6 yokai lantern & yokai cannon execute end-to-end', () => {
  // Stage 4: Naval Core typing capture grants shield + energy
  const s4 = createDefaultSave();
  const eng4 = new BattleEngine(STAGES[3], s4, createStubRenderer(), createCallbacks());
  eng4.running = true;
  const ally4 = eng4.spawnAlly(eng4.cards[0]);
  ally4.shieldHp = 0;
  const energyBefore = eng4.energy;
  const core = eng4.spawnStageGimmickTarget('naval_core', 520);
  const firstCode = core.prompt.keys[0].code;
  eng4.handleKeyCode(firstCode);
  for (let i = 1; i < core.prompt.keys.length; i++) {
    eng4.handleKeyCode(core.prompt.keys[i].code);
  }
  assert.equal(eng4.gimmickTargets.length, 0, 'Typing naval core word must capture and remove it');
  assert.ok(ally4.shieldHp > 0, 'Capturing naval core must grant shield to allies');
  assert.ok(eng4.energy > energyBefore, 'Capturing naval core must grant bonus energy');

  // Stage 5: Shadow Crystal reduces incoming enemy damage & Void Cannon inflicts defense break
  const s5 = createDefaultSave();
  const eng5 = new BattleEngine(STAGES[4], s5, createStubRenderer(), createCallbacks());
  eng5.running = true;
  const targetA = eng5.spawnEnemy('tank');
  const targetB = eng5.spawnEnemy('tank');
  targetA.maxHp = 5000;
  targetA.hp = 5000;
  targetB.maxHp = 5000;
  targetB.hp = 5000;
  eng5.damageEnemy(targetA, 200, '#fff', false, false, false, true);
  const dmgWithoutCrystal = 5000 - targetA.hp;

  const crystal = eng5.spawnStageGimmickTarget('shadow_crystal', 680);
  assert.equal(eng5.hasActiveShadowCrystal(), true);
  eng5.damageEnemy(targetB, 200, '#fff', false, false, false, true);
  const dmgWithCrystal = 5000 - targetB.hp;
  assert.ok(dmgWithCrystal < dmgWithoutCrystal, 'Active shadow crystal must reduce damage taken by enemies');

  // Shattering crystal stuns nearby enemies
  targetB.x = 660;
  for (const k of crystal.prompt.keys) eng5.handleKeyCode(k.code);
  assert.equal(eng5.hasActiveShadowCrystal(), false);
  assert.ok(targetB.freezeTimer >= 2.0, 'Shattering shadow crystal must stun nearby enemies');

  // Stage 5 Obsidian Rift Cannon applies gravity pull + defBreakTimer
  const ally5 = eng5.spawnAlly(eng5.cards[0]);
  ally5.x = 200;
  ally5.maxHp = 2000;
  ally5.hp = 2000;
  const ally5Front = eng5.spawnAlly(eng5.cards[1]);
  ally5Front.x = 760;
  ally5Front.maxHp = 2000;
  ally5Front.hp = 2000;
  eng5.executeEnemyFortressUltimate('normal');
  assert.ok(ally5.defBreakTimer > 0, 'Stage 5 Obsidian Rift Cannon must apply defBreakTimer to allies');
  assert.ok(ally5.x > 200 && ally5Front.x < 760, 'Stage 5 Obsidian Rift Cannon must pull allies inward');
  assert.ok(eng5.enemyCannonEffects.some((fx) => fx.kind === 'obsidian_rift'), 'Stage 5 must emit obsidian_rift effect');
  assert.equal(isMegaCannonBeam({ kind: 'enemy_void_cannon' }), true, 'Mega-beam palette retains void beam support');

  // Stage 6: Yokai Lantern heals yokai & extinguishing blasts nearby enemies + Yokai Cannon burns & shocks
  const s6 = createDefaultSave();
  const eng6 = new BattleEngine(STAGES[5], s6, createStubRenderer(), createCallbacks());
  eng6.running = true;
  const yokaiMob = eng6.spawnEnemy('oni');
  yokaiMob.x = 600;
  yokaiMob.hp = Math.round(yokaiMob.maxHp * 0.5);
  const hpBeforeHeal = yokaiMob.hp;
  const lantern = eng6.spawnStageGimmickTarget('yokai_lantern', 600);
  eng6.lanternHealTick = 0.05;
  eng6.updateStageGimmick(0.2);
  assert.ok(yokaiMob.hp > hpBeforeHeal, 'Active yokai lantern must heal living yokai');

  const hpBeforeBlast = yokaiMob.hp;
  for (const k of lantern.prompt.keys) eng6.handleKeyCode(k.code);
  assert.equal(eng6.getActiveLanternCount(), 0);
  assert.ok(yokaiMob.hp < hpBeforeBlast, 'Extinguishing yokai lantern must blast nearby enemies');

  const ally6 = eng6.spawnAlly(eng6.cards[0]);
  ally6.maxHp = 2000;
  ally6.hp = 2000;
  eng6.executeEnemyFortressUltimate('normal');
  assert.ok(ally6.burnTimer > 0 && ally6.shockTimer > 0, 'Stage 6 Yokai Cannon must apply burn & shock');
  assert.equal(eng6.enemyCannonCutin.cutinKey, 'enemy_shrine', 'Stage 6 must use dedicated Hannya shrine fortress cut-in');
  assert.ok(eng6.enemyCannonEffects.some((fx) => fx.kind === 'yokai_torii_storm'), 'Stage 6 must emit yokai_torii_storm effect');
  assert.equal(isMegaCannonBeam({ kind: 'enemy_yokai_cannon' }), true, 'Mega-beam palette retains yokai beam support');
});

test('all 8 stage bosses execute distinct signature ultimates on shield-break failure', () => {
  // Stage 1: Runner -> Phantom Dash
  const e1 = new BattleEngine(STAGES[0], createDefaultSave(), createStubRenderer(), createCallbacks());
  e1.running = true;
  const b1 = e1.spawnEnemy('runner', 1.5, true);
  b1.x = 700;
  e1.executeBossUltimate(b1, 320, 145);
  assert.ok(b1.x < 600, 'Runner boss ultimate must dash forward');
  assert.ok(e1.floatingTexts.some((ft) => ft.text.includes('幻影突襲')));

  // Stage 2: Tank -> Iron Charge + temporary armor shell
  const e2 = new BattleEngine(STAGES[1], createDefaultSave(), createStubRenderer(), createCallbacks());
  e2.running = true;
  const b2 = e2.spawnEnemy('tank', 1.2, true);
  b2.x = 650;
  e2.executeBossUltimate(b2, 320, 145);
  assert.ok(b2.bossArmorTimer >= 3.9, 'Tank boss ultimate must activate temporary hard armor barrier');

  // Stage 3: Bat -> Crimson Airstrike 3 fire-bombs + 2 wingmen
  const e3 = new BattleEngine(STAGES[2], createDefaultSave(), createStubRenderer(), createCallbacks());
  e3.running = true;
  const b3 = e3.spawnEnemy('bat', 1.4, true);
  b3.x = 660;
  const n3 = e3.enemies.length;
  e3.executeBossUltimate(b3, 320, 145);
  assert.equal(e3.projectiles.filter((p) => p.kind === 'bat_fire').length, 3);
  assert.equal(e3.enemies.length, n3 + 2);

  // Stage 4: Artillery -> Doom Barrage 3 heavy mortars including player base target
  const e4 = new BattleEngine(STAGES[3], createDefaultSave(), createStubRenderer(), createCallbacks());
  e4.running = true;
  const b4 = e4.spawnEnemy('artillery', 1.5, true);
  b4.x = 760;
  e4.executeBossUltimate(b4, 320, 145);
  assert.equal(e4.projectiles.length, 3);
  assert.ok(e4.projectiles.some((p) => p.hitBase));

  // Stage 5: Obsidian Dragon -> Shadow Breath beam + 2 lava puddles
  const e5 = new BattleEngine(STAGES[4], createDefaultSave(), createStubRenderer(), createCallbacks());
  e5.running = true;
  const b5 = e5.spawnEnemy('boss', 1.2, true);
  b5.x = 740;
  e5.executeBossUltimate(b5, 320, 145);
  assert.ok(e5.beams.some((bm) => bm.kind === 'demon_breath'));
  assert.equal(e5.enemyFireZones.length, 2);

  // Stage 6: Gashadokuro -> Crimson Blade Wave (slash + defBreakTimer)
  const e6 = new BattleEngine(STAGES[5], createDefaultSave(), createStubRenderer(), createCallbacks());
  e6.running = true;
  const a6 = e6.spawnAlly(e6.cards[0]);
  a6.x = 520;
  a6.maxHp = 2000;
  a6.hp = 2000;
  const b6 = e6.spawnEnemy('gashadokuro', 2.0, true);
  b6.x = 660;
  e6.executeBossUltimate(b6, 320, 145);
  assert.ok(a6.defBreakTimer >= 3.0, 'Gashadokuro boss ultimate must apply defBreakTimer');

  // Stage 7: Shura Oni -> Shura Inferno (burn + fire zone)
  const e7 = new BattleEngine(STAGES[6], createDefaultSave(), createStubRenderer(), createCallbacks());
  e7.running = true;
  const a7 = e7.spawnAlly(e7.cards[0]);
  a7.x = 520;
  a7.maxHp = 2000;
  a7.hp = 2000;
  const b7 = e7.spawnEnemy('shura_oni', 1.15, true);
  b7.x = 660;
  e7.executeBossUltimate(b7, 320, 145);
  assert.ok(a7.burnTimer >= 3.9 && e7.enemyFireZones.length >= 1);

  // Stage 8: Omega Mecha -> Omega Overdrive piercing beam + wingman
  const e8 = new BattleEngine(STAGES[7], createDefaultSave(), createStubRenderer(), createCallbacks());
  e8.running = true;
  const b8 = e8.spawnEnemy('omega_mecha', 1.14, true);
  b8.x = 740;
  const n8 = e8.enemies.length;
  e8.executeBossUltimate(b8, 320, 145);
  assert.ok(e8.beams.some((bm) => bm.kind === 'enemy_pierce_cannon'));
  assert.equal(e8.enemies.length, n8 + 1);
});
