import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  STAGES,
  DEMON_STAGES,
  ENEMY_TYPES,
  STAGE_GIMMICKS,
  getEnemyCannonDef,
  getEnemyBaseSpriteKey,
  getStageGimmickDef,
} from '../../src/data/gameData.js';
import { createDefaultSave } from '../../src/engine/storage.js';
import { BattleEngine } from '../../src/engine/battle.js';
import { getBgmTrackForStage, BGM_TRACKS } from '../../src/engine/bgmTracks.js';
import { collectBattleSpriteKeys } from '../../src/engine/spritePlanner.js';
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
  let endPayload = null;
  return {
    getEnd: () => endPayload,
    callbacks: {
      onHudUpdate() {},
      onBattleEnd(p) {
        endPayload = p;
      },
      onKeyFeedback() {},
      onExpGain() {},
    },
  };
}

test('Stage 9 assets, metadata, BGM, enemy cannon, and preload keys are complete', () => {
  assert.equal(STAGES.length, 9);
  const st7 = STAGES[6];
  const st8 = STAGES[7];
  const st9 = STAGES[8];

  assert.equal(st7.gimmick, 'rune_wall');
  assert.equal(st8.gimmick, 'lava_boulder');
  assert.equal(st9.id, 9);
  assert.equal(st9.theme, 'stargate');
  assert.equal(st9.gimmick, 'warp_gate');
  assert.equal(st9.bossType, 'astral_sovereign');
  assert.equal(getEnemyBaseSpriteKey('stargate', false), 'base:enemy_stargate');
  assert.equal(getEnemyCannonDef(st9, false, false).id, 'gravity');
  assert.equal(getBgmTrackForStage(st9), 'stargate');
  assert.ok(BGM_TRACKS.stargate);
  assert.ok(getStageGimmickDef(st9) && STAGE_GIMMICKS.warp_gate);

  // Verify 10 Stage 9 WebP files exist, have RIFF/WEBP header, and stay under 100KB
  const files = [
    'src/assets/sprites/enemy_star_mite.webp',
    'src/assets/sprites/enemy_star_pylon.webp',
    'src/assets/sprites/enemy_grav_crab.webp',
    'src/assets/sprites/enemy_void_jelly.webp',
    'src/assets/sprites/enemy_star_sniper.webp',
    'src/assets/sprites/enemy_nova_bomber.webp',
    'src/assets/sprites/enemy_astral_sovereign.webp',
    'src/assets/sprites/base_enemy_stargate.webp',
    'src/assets/backgrounds/bg_stargate.webp',
    'src/assets/cutins/cutin_enemy_stargate.webp',
  ];
  for (const rel of files) {
    const fp = path.join(ROOT, rel);
    assert.ok(fs.existsSync(fp), `Missing Stage 9 asset: ${rel}`);
    const buf = fs.readFileSync(fp);
    assert.ok(buf.length > 5000 && buf.length < 100_000, `Unexpected size for ${rel}: ${buf.length}B`);
    assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP');
  }

  // On-demand sprite preload includes all Stage 9 assets
  const keys = collectBattleSpriteKeys(st9, createDefaultSave());
  for (const required of [
    'bg:stargate',
    'base:enemy_stargate',
    'cutin:enemy_stargate',
    'enemy:star_mite',
    'enemy:star_pylon',
    'enemy:grav_crab',
    'enemy:void_jelly',
    'enemy:star_sniper',
    'enemy:nova_bomber',
    'enemy:astral_sovereign',
  ]) {
    assert.ok(keys.includes(required), `Preload planner missing key: ${required}`);
  }

  // Stage 9 has 7 unique Cosmic enemies (6 mobs + 1 boss), air-dominant waves (>= 55%), and flying nova_bomber
  const st9Unique = new Set([...st9.waves.map((w) => w.type), st9.bossType]);
  assert.equal(st9Unique.size, 7, 'Stage 9 must field 6 Cosmic mobs + 1 Cosmic boss (7 total)');
  const st9WaveTotal = st9.waves.reduce((sum, w) => sum + w.count, 0);
  assert.ok(st9WaveTotal >= 36, `Stage 9 wave density should be >= 36, got ${st9WaveTotal}`);
  assert.equal(ENEMY_TYPES.nova_bomber.flying, true, 'nova_bomber must be a flying orbital dive-bomber');
  const st9AirTotal = st9.waves.reduce((sum, w) => sum + (ENEMY_TYPES[w.type]?.flying ? w.count : 0), 0);
  assert.ok(st9AirTotal / st9WaveTotal >= 0.55, `Stage 9 air wave ratio should be >= 55%, got ${st9AirTotal}/${st9WaveTotal}`);

  // All 9 normal stages have unique gimmicks and cannons
  assert.equal(new Set(STAGES.map((s) => s.gimmick)).size, 9);
  assert.equal(new Set(STAGES.map((s) => getEnemyCannonDef(s, false, false).id)).size, 9);
  assert.ok(DEMON_STAGES[0].enemyBaseHp > st9.enemyBaseHp);
  assert.ok(DEMON_STAGES[0].rewardGold > st9.rewardGold);
});

test('Stage 7 rune_wall blocks ground enemies only and scales detonation blast with packed enemies', () => {
  const eng = new BattleEngine(STAGES[6], createDefaultSave(), createStubRenderer(), createCallbacks().callbacks);
  eng.running = true;
  const wall = eng.spawnStageGimmickTarget('rune_wall', 500);

  const groundAlly = eng.spawnAlly(eng.cards[0]);
  groundAlly.x = 200;
  const gEnemy = eng.spawnEnemy('slime_knight');
  gEnemy.x = 540;
  const fEnemy = eng.spawnEnemy('phantom_mage');
  fEnemy.x = 540;

  eng.stepEnemies(0.6, 320, 140);
  assert.ok(gEnemy.x >= wall.x + 30, `Ground enemy must stop behind rune_wall (${wall.x + 30}), got ${gEnemy.x}`);
  assert.ok(fEnemy.x < wall.x + 25, 'Flying enemy must fly past rune_wall');

  // Pack 3 enemies behind wall and detonate
  const e2 = eng.spawnEnemy('goblin_rogue');
  e2.x = 560;
  const e3 = eng.spawnEnemy('stone_golem');
  e3.x = 580;
  const hpBefore = e3.hp;
  const energyBefore = eng.energy;
  eng.resolveGimmickTargetDestroyed(wall);
  assert.ok(e3.hp < hpBefore, 'Detonating rune_wall must damage nearby enemies');
  assert.ok(e3.freezeTimer > 0, 'Detonating rune_wall must stun/freeze enemies');
  assert.ok(eng.energy > energyBefore, 'Detonating rune_wall must refund energy');
});

test('Stage 8 lava_boulder grows rolling left, hits ground allies/base, and splashes enemies when shot', () => {
  const eng = new BattleEngine(STAGES[7], createDefaultSave(), createStubRenderer(), createCallbacks().callbacks);
  eng.running = true;
  const boulder = eng.spawnStageGimmickTarget('lava_boulder', 890);
  const startRadius = boulder.radius;

  const ally = eng.spawnAlly(eng.cards[0]);
  ally.x = 700;
  ally.shieldHp = 0;
  const allyHpBefore = ally.hp;

  for (let i = 0; i < 80; i++) {
    eng.updateStageGimmick(0.05);
  }
  assert.ok(boulder.x < 700, 'Lava boulder must roll left');
  assert.ok(boulder.radius > startRadius, 'Lava boulder must grow while rolling');
  assert.ok(ally.hp < allyHpBefore, 'Lava boulder must damage ground ally on contact');

  const nearbyEnemy = eng.spawnEnemy('slime_knight');
  nearbyEnemy.x = boulder.x + 40;
  const eHpBefore = nearbyEnemy.hp;
  eng.resolveGimmickTargetDestroyed(boulder);
  assert.ok(nearbyEnemy.hp < eHpBefore, 'Shooting lava boulder must splash damage nearby enemies');
});

test('Stage 9 dual spawn portals, sky portal shutdown, EMP blast, and forward ally warp', () => {
  const eng = new BattleEngine(STAGES[8], createDefaultSave(), createStubRenderer(), createCallbacks().callbacks);
  eng.running = true;

  assert.ok(eng.skyPortal, 'Stage 9 must initialize a permanent skyPortal');
  assert.equal(eng.skyPortal.state, 'active');
  assert.equal(eng.skyPortal.x, 760);

  // Flying mobs spawn from upper Sky Portal; ground mobs spawn from right fortress
  const airMob = eng.spawnEnemy('void_jelly');
  const groundMob = eng.spawnEnemy('grav_crab');
  assert.equal(airMob.x, eng.skyPortal.x - 10, 'Flying enemy must warp out of the Sky Portal');
  assert.equal(airMob.spawnedFromSkyPortal, true);
  assert.equal(groundMob.x, 940, 'Ground enemy must march out of the right fortress');

  // Expiring charging warp_gate spawns 2 flying ambush enemies near sky portal
  const gateExpire = eng.spawnStageGimmickTarget('warp_gate');
  assert.equal(eng.skyPortal.state, 'charging');
  const beforeCount = eng.enemies.length;
  eng.resolveGimmickTargetExpired(gateExpire);
  assert.equal(eng.enemies.length, beforeCount + 2, 'Expired warp_gate must warp in 2 flying ambush enemies');
  assert.equal(eng.skyPortal.state, 'active');
  assert.ok(eng.enemies.slice(beforeCount).every((e) => e.flying), 'Ambush enemies from Sky Portal must be flying');

  // Destroying warp_gate disables Sky Portal for 10s, EMP-blasts nearby flyers, and opens mid-field ally warp
  const nearFlyer = eng.spawnEnemy('nova_bomber');
  nearFlyer.x = eng.skyPortal.x - 40;
  const nearFlyerHp = nearFlyer.hp;
  const gateCapture = eng.spawnStageGimmickTarget('warp_gate');
  eng.resolveGimmickTargetDestroyed(gateCapture);
  assert.equal(eng.skyPortal.state, 'disabled', 'Capturing warp_gate must disable skyPortal');
  assert.ok(eng.skyPortal.disabledTimer > 0, 'skyPortal disabledTimer must be active');
  assert.ok(nearFlyer.hp < nearFlyerHp, 'Closing skyPortal must EMP-damage nearby flying enemies');
  assert.ok(eng.allyWarpGate && eng.allyWarpGate.timer > 0, 'Capturing warp_gate must activate allyWarpGate');

  // While disabled, new flying enemies fall back to the right fortress
  const fallbackFlyer = eng.spawnEnemy('void_jelly');
  assert.equal(fallbackFlyer.x, 940, 'Flying enemies must fall back to fortress when skyPortal is disabled');

  const warpedAlly = eng.spawnAlly(eng.cards[0]);
  assert.ok(warpedAlly.x > 400, `Ally spawned during allyWarpGate must warp forward, got x=${warpedAlly.x}`);
});

test('Stage 9 planetary gravity cycles between high-G ground suppression and zero-G levitation anti-air', () => {
  const save = createDefaultSave();
  save.unlockedUnits = ['shield', 'falcon'];
  save.deck = ['shield', 'falcon'];
  const eng = new BattleEngine(STAGES[8], save, createStubRenderer(), createCallbacks().callbacks);
  eng.running = true;
  eng.reactorTimer = 6.0;

  assert.equal(eng.gravityState?.mode, 'high', 'Stage 9 must start in high gravity');
  const groundAlly = eng.spawnAlly(eng.cards.find((c) => c.def.id === 'shield'));
  const flyingAlly = eng.spawnAlly(eng.cards.find((c) => c.def.id === 'falcon'));
  assert.ok(eng.getGravityMoveMult(groundAlly, 'ally') < 0.7, 'High gravity must slow ground allies');
  assert.ok(eng.getGravityMoveMult(flyingAlly, 'ally') > 1.1, 'High gravity must boost flying allies');
  assert.ok(eng.getGravityAspdMult(flyingAlly, 'ally') > 1.1, 'Flying allies must get ASPD boost in Stage 9');

  // Knockback strength comparison: high-G pinned vs zero-G high bounce
  eng.applyKnockback(groundAlly, 'ally', 1.0);
  const highVx = Math.abs(groundAlly.kbVx);
  const highH = groundAlly.kbHeight;
  groundAlly.kbTimer = 0;

  // High-G: melee non-antiAir ground ally cannot hit flying enemy
  eng.enemies = [];
  const flyer = eng.spawnEnemy('void_jelly');
  flyer.x = groundAlly.x + 40;
  groundAlly.attackCd = 0;
  const flyerHpHighG = flyer.hp;
  eng.stepAllies(0.05, 320, 140);
  assert.equal(flyer.hp, flyerHpHighG, 'Ground melee must not hit flying enemy during high gravity');

  // Advance timer to flip into zero gravity
  eng.gravityState.timer = 0.02;
  eng.updateStageGimmick(0.05);
  assert.equal(eng.gravityState.mode, 'zero', 'Gravity cycle must switch from high to zero');
  assert.ok(eng.getGravityMoveMult(groundAlly, 'ally') > 1.0, 'Zero gravity must restore ground ally mobility');

  eng.applyKnockback(groundAlly, 'ally', 1.0);
  assert.ok(Math.abs(groundAlly.kbVx) > highVx * 1.8, 'Zero-G knockback horizontal speed must exceed high-G');
  assert.ok(groundAlly.kbHeight > highH * 1.8, 'Zero-G knockback arc height must exceed high-G');
  groundAlly.kbTimer = 0;

  // Zero-G: ground ally levitates, dodges ground fire zones, and temporarily hits flying enemies
  groundAlly.attackCd = 0;
  groundAlly.shieldHp = 0;
  eng.enemyFireZones.push({ x: groundAlly.x, radius: 90, dps: 40, life: 3.0, maxLife: 3.0, tickTimer: 0.01 });
  const groundHpBeforeFire = groundAlly.hp;
  eng.update(0.05);
  assert.equal(groundAlly.hp, groundHpBeforeFire, 'Levitating ground ally must be immune to ground fire zones in zero-G');
  assert.ok(flyer.hp < flyerHpHighG, 'Levitating ground melee must hit flying enemy during zero-G');
});

test('All 5 Cosmic enemies (star_mite, star_pylon, grav_crab, void_jelly, astral_sovereign) execute unique skills', () => {
  const eng = new BattleEngine(STAGES[8], createDefaultSave(), createStubRenderer(), createCallbacks().callbacks);
  eng.running = true;

  // 1. star_mite splits on normal kill, does NOT split on cannon kill
  const mite1 = eng.spawnEnemy('star_mite');
  mite1.x = 600;
  eng.damageEnemy(mite1, 99999, '#fff', false, false, true, true, false, false);
  const children = eng.enemies.filter((e) => e.isSplitChild);
  assert.equal(children.length, 2, 'star_mite must split into 2 mini mites on non-cannon death');

  const mite2 = eng.spawnEnemy('star_mite');
  mite2.x = 650;
  eng.enemies = [mite2];
  eng.damageEnemy(mite2, 99999, '#fff', false, false, false, true, false, true);
  assert.equal(eng.enemies.filter((e) => e.isSplitChild).length, 0, 'star_mite killed by base cannon must NOT split');

  // 2. star_pylon links cosmic shields + haste onto frontline enemies
  eng.enemies = [];
  const pylon = eng.spawnEnemy('star_pylon');
  pylon.x = 760;
  pylon.shieldLinkCd = 0.05;
  const front = eng.spawnEnemy('grav_crab');
  front.x = 580;
  eng.stepEnemies(0.1, 320, 140);
  assert.ok((front.demonShieldHp || 0) > 0, 'star_pylon must grant cosmic shield to frontline enemy');
  assert.equal(front.shieldStyle, 'cosmic');
  assert.ok((front.cosmicHasteTimer || 0) > 0, 'star_pylon must haste shielded frontline enemy');

  // 3. grav_crab mirror shell reduces/reflects normal attack and shatters on typing hit + pulls backline
  const crab = front;
  crab.demonShieldHp = 0;
  crab.mirrorActive = true;
  crab.pullCd = 0.05;
  const backAlly = eng.spawnAlly(eng.cards[0]);
  backAlly.x = 300;
  const backHpBefore = backAlly.hp;
  const crabHp1 = crab.hp;
  eng.damageEnemy(crab, 100, '#fff', false, false, false, false, false, false, { attacker: backAlly });
  assert.ok(crabHp1 - crab.hp < 100, 'grav_crab mirror shell must reduce normal mecha damage');
  assert.ok(backAlly.hp < backHpBefore, 'grav_crab mirror shell must reflect damage back to melee/normal attacker');
  eng.damageEnemy(crab, 50, '#fff', false, false, true);
  assert.equal(crab.mirrorActive, false, 'Typing hit must shatter grav_crab mirror shell');
  crab.freezeTimer = 0;
  eng.stepEnemies(0.1, 320, 140);
  assert.ok(backAlly.x > 300, 'grav_crab must magnetically pull backline ally forward');

  // 4. void_jelly drains player energy (28) and refunds x1.5 + 25 on kill
  eng.energy = 100;
  const jelly = eng.spawnEnemy('void_jelly');
  jelly.x = 600;
  jelly.stolenEnergy = 36;
  const energyBeforeKill = eng.energy;
  eng.damageEnemy(jelly, 99999, '#fff', false, false, true, true);
  assert.ok(eng.energy >= energyBeforeKill + Math.round(36 * 1.5 + 25), 'Defeating void_jelly must refund stolen energy x1.5 + bonus');

  // 4.5 star_sniper locks red-line beam, fires piercing defBreak shot, and can be interrupted by typing
  eng.enemies = [];
  eng.allies = [];
  const sniper = eng.spawnEnemy('star_sniper');
  sniper.x = 650;
  sniper.attackCd = 0;
  const sTarget = eng.spawnAlly(eng.cards[0]);
  sTarget.x = 420;
  sTarget.shieldHp = 0;
  eng.stepEnemies(0.05, 320, 140);
  assert.equal(sniper.snipeAiming, true, 'star_sniper must enter red-line aim channel when ally is in range');
  eng.damageEnemy(sniper, 20, '#fff', false, false, true);
  assert.equal(sniper.snipeAiming, false, 'Typing hit must interrupt star_sniper aim channel');
  sniper.attackCd = 0;
  eng.stepEnemies(0.05, 320, 140);
  const sHpBefore = sTarget.hp;
  for (let i = 0; i < 35; i++) eng.stepEnemies(0.05, 320, 140);
  assert.ok(sTarget.hp < sHpBefore, 'Uninterrupted star_sniper must hit locked ally');
  assert.ok(sTarget.defBreakTimer > 0, 'star_sniper shot must inflict defBreakTimer');

  // 4.6 nova_bomber self-destructs on contact AND backfires into enemies when killed early by typing
  eng.enemies = [];
  const bomber1 = eng.spawnEnemy('nova_bomber');
  bomber1.x = 460;
  const bAlly = eng.spawnAlly(eng.cards[0]);
  bAlly.x = 430;
  bAlly.shieldHp = 0;
  const bAllyHpBefore = bAlly.hp;
  eng.performEnemyAttack(bomber1, bAlly, 320, 140);
  assert.equal(bomber1.hp, 0, 'nova_bomber must self-destruct on contact');
  assert.ok(bAlly.hp < bAllyHpBefore, 'nova_bomber self-destruct must blast nearby ally');

  const bomber2 = eng.spawnEnemy('nova_bomber');
  bomber2.x = 620;
  const neighbor = eng.spawnEnemy('star_mite');
  neighbor.x = 680;
  const nHpBefore = neighbor.hp;
  eng.damageEnemy(bomber2, 99999, '#fff', false, false, true, true);
  assert.ok(neighbor.hp < nHpBefore, 'Shooting nova_bomber early must backfire and damage nearby enemies');

  // 5. astral_sovereign spawns 2 satellites reducing dmg by 55%; destroying them feedbacks & clears on death
  eng.enemies = [];
  eng.gimmickTargets = [];
  const boss = eng.spawnEnemy('astral_sovereign', 1.0, true);
  const sats = eng.gimmickTargets.filter((g) => g.kind === 'boss_satellite' && g.bossUid === boss.uid);
  assert.equal(sats.length, 2, 'astral_sovereign must deploy 2 orbital shield satellites');

  const hpFull = boss.hp;
  eng.damageEnemy(boss, 100, '#fff', false, false, true, true);
  const dmgWithSat = hpFull - boss.hp;
  eng.gimmickTargets = eng.gimmickTargets.filter((g) => g.uid !== sats[0].uid);
  eng.resolveGimmickTargetDestroyed(sats[0]);
  eng.gimmickTargets = eng.gimmickTargets.filter((g) => g.uid !== sats[1].uid);
  eng.resolveGimmickTargetDestroyed(sats[1]);
  const hpNoSat = boss.hp;
  eng.damageEnemy(boss, 100, '#fff', false, false, true, true);
  const dmgWithoutSat = hpNoSat - boss.hp;
  assert.ok(dmgWithSat < dmgWithoutSat, 'Orbital satellites must reduce damage dealt to astral_sovereign');
  assert.ok(boss.armorBreakTimer > 0, 'Destroying both satellites must armor-break astral_sovereign');

  eng.spawnBossSatellites(boss);
  assert.equal(eng.gimmickTargets.filter((g) => g.kind === 'boss_satellite').length, 2);
  eng.cleanupBossSatellites(boss.uid);
  assert.equal(eng.gimmickTargets.filter((g) => g.kind === 'boss_satellite').length, 0, 'Boss death must clear satellites');

  // Verify gravity enemy fortress cannon
  eng.energy = 120;
  const ally2 = eng.spawnAlly(eng.cards[0]);
  ally2.x = 260;
  eng.executeEnemyFortressUltimate('normal');
  assert.ok(eng.energy < 120, 'Stage 9 gravity cannon must drain energy');
  assert.ok(eng.beams.some((b) => isMegaCannonBeam(b) && b.kind === 'enemy_gravity_cannon'));
  assert.ok(eng.enemyCannonEffects.some((fx) => fx.kind === 'gravity_collapse'));
});

test('Anti-AFK invariant: zero-typing loses on Stages 7, 8, and 9', () => {
  for (const stIdx of [6, 7, 8]) {
    const save = createDefaultSave();
    save.level = 10;
    for (const u of Object.keys(ENEMY_TYPES)) void u;
    const cb = createCallbacks();
    const eng = new BattleEngine(STAGES[stIdx], save, createStubRenderer(), cb.callbacks);
    eng.running = true;
    for (let i = 0; i < 4000 && eng.running; i++) {
      eng.update(0.05);
    }
    assert.equal(eng.running, false, `Stage ${stIdx + 1} AFK battle must end`);
    assert.equal(cb.getEnd()?.victory, false, `Stage ${stIdx + 1} must be defeated with 0 typing keys`);
  }
});
