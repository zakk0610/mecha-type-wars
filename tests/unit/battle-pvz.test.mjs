import test from 'node:test';
import assert from 'node:assert/strict';
import { STAGES, MECHA_UNITS, BASE_TURRETS, AIRDROP_CHIPS } from '../../src/pvz/gameDataPvz.js';
import {
  createDefaultSave,
  exportSaveCode,
  importSaveCode,
  syncStageUnlocks,
  getPurchasedMechaCount,
  getUnitUnlockCost,
  unlockUnitWithGold,
  unlockTurretWithGold,
  isUnitUnlocked,
  isTurretUnlocked,
  getPvzStagePreviewGold,
  preparePvzBattleSettings,
} from '../../src/pvz/storagePvz.js';
import { BattleEngine } from '../../src/pvz/battlePvz.js';

test('PvZ stages progress 3 -> 4 -> 5 lanes with 3 waves and 3 airdrop chips', () => {
  assert.deepEqual(
    STAGES.map((s) => s.lanes),
    [3, 4, 4, 5, 5]
  );
  assert.equal(AIRDROP_CHIPS.length, 3);
  for (const st of STAGES) {
    assert.equal(st.cols, 8);
    assert.equal(st.waves.length, 3);
  }
});

function createMaxedSave() {
  const save = createDefaultSave();
  save.level = 15;
  save.gold = 9999;
  save.statPointsSpent = { atk: 8, def: 8, spd: 8, eco: 8 };
  save.talents = ['a1', 'a2', 'a3', 'b1', 'b2', 'b3', 'c1', 'c2', 'c3'];
  save.unlockedUnits = MECHA_UNITS.map((u) => u.id);
  save.unlockedTurrets = BASE_TURRETS.map((t) => t.id);
  save.deck = ['shield', 'beam', 'missile', 'saber', 'ace'];
  for (const u of MECHA_UNITS) {
    save.unitLevels[u.id] = 10;
  }
  return save;
}

function simulateBattle(stage, save, opts = {}) {
  const {
    keysPerSec = 0,
    accuracy = 1.0,
    placeInPrep = true,
    fillMaxedBoard = false,
    skipPrep = true,
    maxSeconds = 180,
  } = opts;

  let result = null;
  const engine = new BattleEngine(stage, save, null, {
    onBattleEnd: (res) => {
      result = res;
    },
  });
  engine.running = true;

  if (fillMaxedBoard) {
    engine.energy = 9999;
    for (let l = 0; l < engine.lanes; l++) {
      engine.placeMechaAt(l, 5, 0); // shield frontline
      engine.cards[0].cooldown = 0;
      engine.placeMechaAt(l, 3, 2); // missile mid
      engine.cards[2].cooldown = 0;
      engine.placeMechaAt(l, 1, 1); // beam back
      engine.cards[1].cooldown = 0;
      if (engine.cards[4]) {
        engine.placeMechaAt(l, 0, 4); // ace back
        engine.cards[4].cooldown = 0;
      }
    }
  }

  const dt = 0.05;
  let keyAccum = 0;
  let stepIndex = 0;

  for (let t = 0; t < maxSeconds && !result; t += dt) {
    if (engine.phase === 'prep') {
      if (placeInPrep && !fillMaxedBoard) {
        let safety = 0;
        while (safety < 6 && engine.autoPlaceRecommended()) {
          safety++;
        }
      }
      if (skipPrep) {
        engine.startWaveNow(false);
      }
    }

    engine.update(dt);
    if (result) break;

    if (engine.phase === 'combat' && keysPerSec > 0) {
      keyAccum += keysPerSec * dt;
      while (keyAccum >= 1 && !result && engine.phase === 'combat') {
        keyAccum -= 1;
        stepIndex++;

        if (engine.turretDef && engine.cannonCharge >= engine.turretDef.chargeTime) {
          engine.handleKeyCode('Space');
          continue;
        }

        const hud = engine.getHudSnapshot();
        const code = hud.primaryCode || hud.candidateCodes[0];
        if (!code) break;

        const isHit = (stepIndex % 5 !== 0) || accuracy >= 1.0;
        if (isHit) {
          engine.handleKeyCode(code);
        } else {
          engine.handleKeyCode('KeyZ' === code ? 'KeyX' : 'KeyZ');
        }
      }
    }
  }

  return { engine, result };
}

test('default save starts with virtual keyboard hidden, empty base turrets, and gold-only unlocks for mechas and turrets', () => {
  const save = createDefaultSave();
  assert.equal(save.settings.kbCollapsed, true);
  assert.deepEqual(save.unlockedUnits, ['shield', 'beam']);
  assert.deepEqual(save.unlockedTurrets, []);
  assert.equal(save.selectedTurret, null);
  assert.equal(getPurchasedMechaCount(save), 0);

  const u1 = syncStageUnlocks(save, 1);
  assert.deepEqual(u1.newUnits, []);
  assert.deepEqual(u1.newTurrets, []);
  assert.equal(isUnitUnlocked(save, 'missile'), false);

  const u2 = syncStageUnlocks(save, 2);
  assert.deepEqual(u2.newUnits, []);
  assert.deepEqual(u2.newTurrets, []);
  assert.equal(isUnitUnlocked(save, 'saber'), false);
  assert.equal(isTurretUnlocked(save, 'freeze'), false);

  const kbDef = BASE_TURRETS.find((t) => t.id === 'knockback');
  save.gold = kbDef.unlockGold;
  assert.equal(unlockTurretWithGold(save, kbDef), true);
  assert.equal(isTurretUnlocked(save, 'knockback'), true);
  assert.equal(save.selectedTurret, 'knockback');

  const missileDef = MECHA_UNITS.find((u) => u.id === 'missile');
  const funnelDef = MECHA_UNITS.find((u) => u.id === 'funnel');
  const aceDef = MECHA_UNITS.find((u) => u.id === 'ace');

  assert.equal(getUnitUnlockCost(save, missileDef), 120);
  assert.equal(getUnitUnlockCost(save, funnelDef), 240);

  save.gold = 100;
  assert.equal(unlockUnitWithGold(save, missileDef), false);
  assert.equal(isUnitUnlocked(save, 'missile'), false);

  save.gold = 120;
  assert.equal(unlockUnitWithGold(save, missileDef), true);
  assert.equal(save.gold, 0);
  assert.equal(getPurchasedMechaCount(save), 1);

  // After 1st bought mecha, funnel rises from 240 -> 300 (240 * 1.25 = 300)
  assert.equal(getUnitUnlockCost(save, funnelDef), 300);
  save.gold = 240; // base price is no longer enough
  assert.equal(unlockUnitWithGold(save, funnelDef), false);

  save.gold = 500;
  assert.equal(unlockUnitWithGold(save, funnelDef), true);
  assert.equal(save.gold, 200);
  assert.ok(isUnitUnlocked(save, 'funnel'));
  assert.equal(getPurchasedMechaCount(save), 2);
  assert.equal(getUnitUnlockCost(save, aceDef), 540);
});

test('two-phase prep rhythm supports grid placement, 60% recycle refund, and early-start energy bonus', () => {
  const save = createDefaultSave();
  const engine = new BattleEngine(STAGES[0], save, null, {});
  engine.running = true;

  assert.equal(engine.phase, 'prep');
  assert.equal(engine.lanes, 3);
  assert.equal(engine.cols, 8);
  const startE = engine.energy;

  assert.equal(engine.placeMechaAt(1, 3, 0), true); // Iron Shield costs 45
  assert.equal(engine.energy, startE - 45);
  assert.ok(engine.grid[1][3]);

  // Recycling refunds 60%
  assert.equal(engine.recycleMechaAt(1, 3), true);
  assert.equal(engine.grid[1][3], null);
  assert.equal(engine.energy, startE - 45 + Math.round(45 * 0.6));

  // Early wave start awards +15 energy bonus
  const beforeStart = engine.energy;
  assert.equal(engine.startWaveNow(true), true);
  assert.equal(engine.phase, 'combat');
  assert.equal(engine.energy, beforeStart + 15);
});

test('pole-vaulter runner leaps over Lv.1 shield but is intercepted by Lv.5+ shield', () => {
  // Lv.1 Shield -> runner leaps over
  const save1 = createDefaultSave();
  const e1 = new BattleEngine(STAGES[0], save1, null, {});
  e1.running = true;
  e1.placeMechaAt(1, 4, 0);
  e1.startWaveNow(false);
  const runner1 = e1.spawnEnemy('runner', 1, false);
  runner1.x = 4.9;
  for (let i = 0; i < 20; i++) e1.update(0.05);
  assert.equal(runner1.jumped, true);
  assert.ok(runner1.x < 4.5, 'Runner must vault past Lv.1 shield');

  // Lv.5 Shield -> runner is intercepted in front!
  const save5 = createDefaultSave();
  save5.unitLevels.shield = 5;
  const e5 = new BattleEngine(STAGES[0], save5, null, {});
  e5.running = true;
  e5.placeMechaAt(1, 4, 0);
  e5.startWaveNow(false);
  const runner5 = e5.spawnEnemy('runner', 1, false);
  runner5.x = 4.9;
  for (let i = 0; i < 20; i++) e5.update(0.05);
  assert.equal(runner5.jumped, true);
  assert.ok(runner5.x >= 4.4, 'Lv.5 shield must intercept runner leap');
});

test('lane resonance finisher triggers lane mechas and detonates burn marks', () => {
  const save = createDefaultSave();
  save.unlockedUnits = ['shield', 'beam', 'missile'];
  save.deck = ['shield', 'beam', 'missile'];
  const engine = new BattleEngine(STAGES[0], save, null, {});
  engine.running = true;
  engine.energy = 500;
  engine.placeMechaAt(1, 4, 0); // shield
  engine.placeMechaAt(1, 1, 1); // beam
  engine.startWaveNow(false);

  const tank = engine.spawnEnemy('tank', 1, false);
  tank.x = 5.0;
  tank.burnMark = 5.0;
  const sideEnemy = engine.spawnEnemy('cube', 0, false);
  sideEnemy.x = 5.6;
  const sideHpBefore = sideEnemy.hp;

  engine.syncTargetPrompts();
  assert.ok(engine.currentPrompt);
  const hpBefore = tank.hp;
  const keysToType = [...engine.currentPrompt.keys];
  for (const k of keysToType) {
    engine.handleKeyCode(k.code);
  }

  assert.ok(tank.hp < hpBefore - 100, 'Typing finisher + lane resonance must deal massive damage');
  assert.ok(sideEnemy.hp < sideHpBefore, 'Burn mark detonation must splash adjacent lane');
});

test('orbital plasma sweeper rescues first breach and second breach on same lane causes defeat', () => {
  const save = createDefaultSave();
  const resHolder = { res: null };
  const engine = new BattleEngine(STAGES[0], save, null, {
    onBattleEnd: (res) => {
      resHolder.res = res;
    },
  });
  engine.running = true;
  engine.startWaveNow(false);

  const e1 = engine.spawnEnemy('cube', 0, false);
  e1.x = -0.2;
  engine.update(0.05);
  assert.equal(engine.sweepers[0].state, 'running');
  assert.equal(resHolder.res, null);

  for (let i = 0; i < 40; i++) engine.update(0.05);
  assert.equal(engine.sweepers[0].state, 'used');

  const e2 = engine.spawnEnemy('cube', 0, false);
  e2.x = -0.2;
  engine.update(0.05);
  assert.ok(resHolder.res && resHolder.res.victory === false);
});

test('base cannon charges only on 3+ combo streak and fires across all lanes', () => {
  const emptySave = createDefaultSave();
  const emptyEngine = new BattleEngine(STAGES[0], emptySave, null, {});
  emptyEngine.running = true;
  emptyEngine.startWaveNow(false);
  assert.equal(emptyEngine.turretDef, null);
  assert.equal(emptyEngine.fireBaseCannon(), false);

  const save = createDefaultSave();
  save.selectedTurret = 'knockback';
  const engine = new BattleEngine(STAGES[0], save, null, {});
  engine.running = true;
  engine.startWaveNow(false);
  engine.spawnEnemy('tank', 0, false).x = 5;
  engine.spawnEnemy('tank', 2, false).x = 5;
  engine.syncTargetPrompts();

  assert.equal(engine.cannonCharge, 0);
  // First 2 hits do not charge cannon
  for (let i = 0; i < 2; i++) {
    const hud = engine.getHudSnapshot();
    const code = hud.primaryCode || hud.candidateCodes[0];
    engine.handleKeyCode(code);
  }
  assert.equal(engine.cannonCharge, 0);

  // 3rd hit starts charging
  const hud = engine.getHudSnapshot();
  engine.handleKeyCode(hud.primaryCode || hud.candidateCodes[0]);
  assert.ok(engine.cannonCharge > 0);

  // Force full charge and fire Space (triggers 1.5s freeze cut-in, then all-lane knockback)
  engine.cannonCharge = engine.turretDef.chargeTime;
  const x0Before = engine.enemies[0].x;
  assert.equal(engine.fireBaseCannon(), true);
  assert.ok(engine.cannonCutin && engine.cannonCutin.duration === 1.5, 'PvZ cannon must start 1.5s cut-in');
  engine.update(0.75);
  assert.equal(engine.enemies[0].x, x0Before, 'Enemies must stay frozen during 1.5s cut-in');
  engine.update(0.75);
  assert.equal(engine.cannonCutin, null, 'Cut-in must end cleanly after 1.5s');
  assert.ok(engine.enemies[0].x > x0Before, 'Knockback cannon pushes all lanes back');
});

test('STRUCTURAL ANTI-AFK: 0 typing loses on ALL 5 stages even with Lv.10 maxed board + all 9 talents', () => {
  for (const stage of STAGES) {
    const fresh = simulateBattle(stage, createDefaultSave(), {
      keysPerSec: 0,
      placeInPrep: true,
      skipPrep: true,
    });
    assert.ok(
      fresh.result && fresh.result.victory === false,
      `Stage ${stage.id} fresh save must NOT win with 0 typing`
    );

    const maxed = simulateBattle(stage, createMaxedSave(), {
      keysPerSec: 0,
      fillMaxedBoard: true,
      skipPrep: true,
      maxSeconds: 240, // Lv.10 full board on Stage 1 loses around 176-182s; avoid 180s cutoff flakiness
    });
    assert.ok(
      maxed.result && maxed.result.victory === false,
      `Stage ${stage.id} maxed Lv.10 full board must NOT win with 0 typing`
    );
  }
});

test('6-year-old starter player (0.45 keys/s, 80% accuracy) clears Stage 1 smoothly', () => {
  const save = createDefaultSave();
  save.settings.difficulty = 'starter';
  const sim = simulateBattle(STAGES[0], save, {
    keysPerSec: 0.45,
    accuracy: 0.8,
    placeInPrep: true,
    skipPrep: true,
  });
  assert.ok(sim.result && sim.result.victory === true, 'Starter typing player must be able to clear Stage 1');
});

test('mecha passive attacks fire visible projectiles with muzzle flash & attackAnim, and typing spawns energy orbs for quick build', () => {
  const save = createDefaultSave();
  const engine = new BattleEngine(STAGES[0], save, null, {});
  engine.running = true;
  assert.equal(engine.placeMechaAt(1, 1, 1), true); // Pulse Ranger (beam) costs 65
  engine.startWaveNow(false);

  const enemy = engine.spawnEnemy('cube', 1, false);
  enemy.x = 6.0;
  for (let i = 0; i < 6; i++) engine.update(0.05);

  const ranger = engine.grid[1][1];
  assert.ok(ranger.attackAnim > 0, 'Mecha must play attackAnim when firing');
  assert.ok(
    engine.projectiles.some((p) => p.kind === 'plasma_bolt'),
    'Pulse Ranger must fire a visible traveling plasma_bolt projectile'
  );
  assert.ok(engine.muzzleFlashes.length > 0, 'Firing must emit a muzzle flash');

  // Typing grants energy, spawns flying golden energy orb, and enables quick-build button
  engine.syncTargetPrompts();
  const code = engine.getHudSnapshot().candidateCodes[0];
  assert.ok(code);
  engine.handleKeyCode(code);
  assert.ok(engine.energyOrbs.length > 0, 'Correct keystroke must spawn flying golden energy orb');
  const hud = engine.getHudSnapshot();
  assert.equal(hud.canQuickBuild, true);
  assert.ok(hud.quickBuildName.length > 0);
});

test('multi-lane combat SFX throttles burst volleys and finishBattle preserves BGM in lobby mode', () => {
  const save = createDefaultSave();
  let ended = null;
  const engine = new BattleEngine(STAGES[0], save, null, {
    onBattleEnd: (res) => { ended = res; },
  });
  engine.running = true;
  engine.time = 1.0;

  engine.playCombatSfx('laser');
  assert.equal(engine._sfxLastAt.laser, 1.0);
  engine.time = 1.03; // within 70ms throttle window
  engine.playCombatSfx('laser');
  assert.equal(engine._sfxLastAt.laser, 1.0, 'Burst calls within 70ms must be throttled');
  engine.time = 1.1; // past throttle window
  engine.playCombatSfx('laser');
  assert.equal(engine._sfxLastAt.laser, 1.1, 'Calls past 70ms window should trigger again');

  engine.finishBattle(true);
  assert.ok(ended && ended.victory === true);
});

test('Anti-mash weapon overheat (PvZ): slow typos forgiven, rapid mashing jams rail cannon & c1 cannot bypass overheat', () => {
  const save = createDefaultSave();
  save.talents.push('c1');
  save.settings.lang = 'en';
  save.settings.difficulty = 'starter';
  const engine = new BattleEngine(STAGES[0], save, null, {});
  engine.running = true;
  engine.startWaveNow(false);

  const enemy = engine.spawnEnemy('cube', 1, false);
  enemy.x = 6.5;
  engine.syncTargetPrompts();
  const validCode = engine.currentPrompt.keys[0].code;
  const wrongCode = validCode === 'KeyZ' ? 'KeyQ' : 'KeyZ';

  // 1. Bounded c1 shield absorbs 1 slow typo without breaking combo, 2nd slow typo breaks combo, neither overheats
  engine.combo = 4;
  engine.handleKeyCode(wrongCode);
  assert.equal(engine.combo, 4, 'c1 Miss Shield protects 1st typo per word');
  assert.equal(engine.overheatTimer, 0);
  engine.update(1.2);
  engine.handleKeyCode(wrongCode);
  assert.equal(engine.combo, 0, 'c1 Miss Shield is bounded to 1 protection per word');
  assert.equal(engine.overheatTimer, 0, 'Slow beginner typos must never overheat');

  // Cool down
  engine.update(3.0);
  assert.equal(engine.overheatHeat, 0);

  // 2. Rapid mashing (3 wrong keys within 0.3s) triggers overheat jam
  engine.combo = 6;
  engine.handleKeyCode(wrongCode);
  engine.update(0.1);
  engine.handleKeyCode(wrongCode);
  assert.equal(engine.overheatTimer, 0);
  engine.update(0.1);
  engine.handleKeyCode(wrongCode);
  assert.ok(engine.overheatTimer >= 1.9, '3rd rapid miss must jam rail cannon for 2.0s');
  assert.equal(engine.combo, 0, 'Overheat jam resets combo even with c1');

  // 3. Valid keystrokes are blocked while overheated & extend jam timer
  const hitsBefore = engine.hits;
  const energyBefore = engine.energy;
  const hpBefore = enemy.hp;
  const lockBefore = engine.overheatTimer;
  engine.handleKeyCode(validCode);
  assert.equal(engine.hits, hitsBefore);
  assert.equal(engine.energy, energyBefore);
  assert.equal(enemy.hp, hpBefore);
  assert.ok(engine.overheatTimer > lockBefore);

  // 4. Stopping mashing cools down cleanly & restores normal hits
  for (let i = 0; i < 80; i++) engine.update(0.05);
  assert.equal(engine.overheatTimer, 0);
  assert.equal(engine.overheatHeat, 0);
  engine.syncTargetPrompts();
  const nextValid = engine.getHudSnapshot().candidateCodes[0];
  assert.ok(nextValid);
  engine.handleKeyCode(nextValid);
  assert.equal(engine.hits, hitsBefore + 1);
});

test('decoupled central prompt keeps mid-word progress when current enemy dies and seamlessly hits next threat', () => {
  const save = createDefaultSave();
  save.settings.difficulty = 'word'; // multi-key prompts
  const engine = new BattleEngine(STAGES[0], save, null, {});
  engine.running = true;
  engine.startWaveNow(false);

  const first = engine.spawnEnemy('cube', 0, false);
  first.x = 3.5;
  first.hp = 10; // dies on first keystroke chip damage
  const second = engine.spawnEnemy('tank', 2, false);
  second.x = 5.5;
  const secondHpBefore = second.hp;

  engine.syncTargetPrompts();
  assert.ok(engine.currentPrompt.keys.length >= 2, 'Word mode should generate multi-key prompt');
  assert.ok(engine.nextPrompt, 'Next prompt preview must be preloaded');
  const expectedNext = engine.nextPrompt;
  const keys = [...engine.currentPrompt.keys];

  // Key 1 kills `first`, but prompt progress MUST stay at 1 (never reset!)
  engine.handleKeyCode(keys[0].code);
  assert.ok(first.hp <= 0, 'First enemy dies on chip shot');
  assert.equal(engine.currentPrompt.progress, 1, 'Mid-word progress must NOT reset when monster dies');

  // Remaining keys seamlessly finish onto `second` and advance to preloaded nextPrompt
  for (let i = 1; i < keys.length; i++) {
    engine.handleKeyCode(keys[i].code);
  }
  assert.ok(second.hp < secondHpBefore, 'Remaining keys + finisher must redirect cleanly to next threat');
  assert.equal(engine.currentPrompt, expectedNext, 'Preloaded nextPrompt must advance immediately');
  assert.ok(engine.nextPrompt, 'A fresh nextPrompt must be preloaded after completion');
});

test('auto-aim prioritizes charging boss shield, and manual lane focus clears automatically when lane empties', () => {
  const save = createDefaultSave();
  const engine = new BattleEngine(STAGES[0], save, null, {});
  engine.running = true;
  engine.startWaveNow(false);

  const frontMob = engine.spawnEnemy('cube', 0, false);
  frontMob.x = 2.0;
  const boss = engine.spawnEnemy('boss', 2, true);
  boss.x = 6.0;
  boss.charging = true;
  boss.chargeRemaining = 4.0;

  assert.equal(engine.getAimTarget().uid, boss.uid, 'Charging boss must override closer normal enemy');

  // Manual lane focus overrides auto-aim to lane 0
  engine.setFocusLane(0, false);
  assert.equal(engine.getAimTarget().uid, frontMob.uid, 'Manual lane focus must target focused lane');

  // Clearing lane 0 resets focusLane to null and resumes targeting boss
  frontMob.hp = 0;
  assert.equal(engine.getAimTarget().uid, boss.uid);
  assert.equal(engine.focusLane, null, 'Emptied manual focus lane must automatically return to auto-aim');

  // Escape also clears manual focus
  engine.setFocusLane(2, false);
  assert.equal(engine.focusLane, 2);
  engine.handleKeyCode('Escape');
  assert.equal(engine.focusLane, null);
});

test('airdrop can be claimed both by direct click and automatically on pure-keyboard word completion', () => {
  const save = createDefaultSave();
  save.selectedTurret = 'knockback';
  const engine = new BattleEngine(STAGES[0], save, null, {});
  engine.running = true;
  engine.startWaveNow(false);

  // 1. Direct click claim (PvZ sun-style)
  engine.airdrop = { uid: 99, x: 4.0, lane: 1, yOffset: 0, targetOffset: 0, sway: 0, life: 10, chip: AIRDROP_CHIPS[0] };
  const energyBefore = engine.energy;
  assert.equal(engine.tryClickAirdrop(4.1, 1.5), true);
  assert.equal(engine.airdrop, null);
  assert.ok(engine.energy > energyBefore, 'Clicking energy airdrop must immediately grant energy');

  // 2. Pure-keyboard auto-claim on finishing current prompt
  const mob = engine.spawnEnemy('tank', 1, false);
  mob.x = 5.0;
  engine.airdrop = { uid: 100, x: 3.5, lane: 0, yOffset: 0, targetOffset: 0, sway: 0, life: 10, chip: AIRDROP_CHIPS[1] };
  engine.syncTargetPrompts();
  const keys = [...engine.currentPrompt.keys];
  for (const k of keys) {
    engine.handleKeyCode(k.code);
  }
  assert.equal(engine.airdrop, null, 'Finishing a word must automatically claim active airdrop');
  assert.equal(engine.cannonCharge, engine.turretDef.chargeTime, 'Cannon airdrop must fill base cannon');
});

test('skipPrep defaults to false and persists across exportSaveCode / importSaveCode normalization', () => {
  const def = createDefaultSave();
  assert.equal(def.settings.skipPrep, false);

  // Legacy save missing skipPrep normalizes cleanly to false
  const legacy = createDefaultSave();
  delete legacy.settings.skipPrep;
  const legacyRestored = importSaveCode(exportSaveCode(legacy));
  assert.equal(legacyRestored.settings.skipPrep, false);

  // Save with skipPrep: true preserves true through export/import normalization
  const enabled = createDefaultSave();
  enabled.settings.skipPrep = true;
  const restored = importSaveCode(exportSaveCode(enabled));
  assert.equal(restored.settings.skipPrep, true);
});

test('BattleEngine with skipPrep=true starts Wave 1 directly in combat with spawns and prompts ready', () => {
  const save = createDefaultSave();
  save.settings.skipPrep = true;
  let lastHud = null;
  const engine = new BattleEngine(STAGES[0], save, null, {
    onHudUpdate: (hud) => {
      lastHud = hud;
    },
  });

  assert.equal(engine.phase, 'combat');
  assert.equal(engine.prepTimer, 0);
  assert.ok(engine.waveSpawns.length > 0, 'Wave 1 spawns must be initialized immediately');
  assert.ok(engine.currentPrompt, 'Central prompt must be populated immediately');
  assert.ok(engine.nextPrompt, 'Next prompt preview must be preloaded immediately');

  const hud = engine.getHudSnapshot();
  assert.equal(hud.skipPrep, true);
  assert.equal(hud.phase, 'combat');
  assert.equal(hud.prepSec, 0);

  engine.start();
  assert.ok(
    engine.floatingTexts.some((ft) => ft.text === '⚔️ 第1波！'),
    'start() must announce Wave 1 when starting directly in combat'
  );
  assert.equal(lastHud.skipPrep, true);
  engine.stop();
});

test('clearing Wave 1 with skipPrep=true advances directly to Wave 2 combat with reset cooldowns and b3 heal', () => {
  const save = createDefaultSave();
  save.settings.skipPrep = true;
  save.talents.push('b3');

  const phasesObserved = [];
  const engine = new BattleEngine(STAGES[0], save, null, {
    onHudUpdate: (hud) => {
      phasesObserved.push(`${hud.waveIndex}:${hud.phase}`);
    },
  });
  engine.running = true;

  // Place a damaged mecha and set card cooldowns to verify reset + b3 wave-start heal
  assert.equal(engine.placeMechaAt(1, 3, 0), true);
  const shield = engine.grid[1][3];
  shield.hp = Math.round(shield.maxHp * 0.5);
  const hpBeforeWave2 = shield.hp;
  engine.cards.forEach((c) => {
    c.cooldown = 4.5;
  });

  // Mark all Wave 1 spawns as spawned and ensure no enemies remain so update() clears Wave 1
  engine.waveSpawns.forEach((sp) => {
    sp.spawned = true;
  });
  engine.enemies = [];

  engine.update(0.05);

  assert.equal(engine.waveIndex, 1, 'Must advance to Wave 2 (index 1)');
  assert.equal(engine.phase, 'combat', 'Must enter Wave 2 combat directly without prep wait');
  assert.equal(engine.prepTimer, 0);
  assert.ok(engine.waveSpawns.length > 0, 'Wave 2 spawns must be populated');
  assert.ok(engine.currentPrompt, 'Wave 2 prompt must be synced');
  assert.ok(
    engine.cards.every((c) => c.cooldown === 0),
    'All card cooldowns must reset between waves even in skipPrep mode'
  );
  assert.ok(shield.hp > hpBeforeWave2, 'Talent b3 wave-start heal must still apply on Wave 2');
  assert.ok(
    !phasesObserved.includes('1:prep'),
    'HUD must never emit a prep phase for Wave 2 when skipPrep is enabled'
  );
});

test('setSkipPrep(true) during prep phase immediately transitions into combat and updates save setting', () => {
  const save = createDefaultSave();
  assert.equal(save.settings.skipPrep, false);

  let lastHud = null;
  const engine = new BattleEngine(STAGES[0], save, null, {
    onHudUpdate: (hud) => {
      lastHud = hud;
    },
  });
  engine.running = true;

  assert.equal(engine.phase, 'prep');
  assert.ok(engine.prepTimer > 0);
  assert.equal(engine.getHudSnapshot().skipPrep, false);

  engine.setSkipPrep(true);

  assert.equal(engine.skipPrep, true);
  assert.equal(save.settings.skipPrep, true);
  assert.equal(engine.phase, 'combat');
  assert.equal(engine.prepTimer, 0);
  assert.ok(engine.waveSpawns.length > 0);
  assert.ok(engine.currentPrompt);
  assert.equal(lastHud.skipPrep, true);
  assert.equal(lastHud.phase, 'combat');

  // Toggling back to false updates engine, save, and HUD cleanly
  engine.setSkipPrep(false);
  assert.equal(engine.skipPrep, false);
  assert.equal(save.settings.skipPrep, false);
  assert.equal(lastHud.skipPrep, false);
});

test('10-combo Fever Mode triggers overdrive and emits floating text without throwing', () => {
  const save = createDefaultSave();
  save.settings.skipPrep = true;
  save.settings.blindMode = true;
  const engine = new BattleEngine(STAGES[0], save, null, {});
  engine.running = true;

  const tank = engine.spawnEnemy('tank', 1, false);
  tank.x = 6.0;
  tank.hp = 99999;
  engine.syncTargetPrompts();
  engine.combo = 9;

  const code = engine.getHudSnapshot().primaryCode;
  assert.ok(code);
  assert.doesNotThrow(() => engine.handleKeyCode(code));
  assert.equal(engine.combo, 10);
  assert.ok(engine.redOverdriveTimer >= 8.0, '10-combo fever must trigger 8s overdrive');
  assert.ok(engine.feverTimer >= 8.0, '10-combo fever must activate separate feverTimer');
  assert.ok(
    engine.floatingTexts.some((ft) => ft.text === '🔥 狂熱光能！'),
    'Fever trigger must emit 🔥 狂熱光能！ floating text'
  );
});

test('PvZ 1-star starter difficulty halves keystroke EXP and victory bonus EXP compared to 2-star combo', () => {
  const runHitsAndWin = (difficulty) => {
    const save = createDefaultSave();
    save.settings.skipPrep = true;
    save.settings.difficulty = difficulty;
    save.settings.kbCollapsed = false;
    let res = null;
    const engine = new BattleEngine(STAGES[0], save, null, {
      onBattleEnd: (r) => { res = r; },
    });
    engine.running = true;
    const tank = engine.spawnEnemy('tank', 1, false);
    tank.x = 6.0;
    tank.hp = 99999;
    for (let i = 0; i < 10; i++) {
      engine.syncTargetPrompts();
      const code = engine.getHudSnapshot().primaryCode;
      engine.handleKeyCode(code);
    }
    const keyExp = engine.earnedExp;
    engine.finishBattle(true);
    return { keyExp, bonusExp: res.bonusExp, totalExp: res.earnedExp };
  };

  const oneStar = runHitsAndWin('starter');
  const twoStar = runHitsAndWin('combo');
  assert.equal(oneStar.keyExp, 5, 'PvZ 1-star must award 0.5 EXP per keystroke (5 for 10 hits)');
  assert.equal(twoStar.keyExp, 10, 'PvZ 2-star must award 1.0 EXP per keystroke (10 for 10 hits)');
  assert.equal(oneStar.bonusExp, Math.round(50 * 0.5), 'PvZ 1-star Stage 1 bonusExp must use 0.5x multiplier');
  assert.ok(oneStar.totalExp < twoStar.totalExp);
});

test('PvZ economy calibration: accuracy scaling, repeat decay, anti-cheese keyboard revocation, zero-hit defeat, and a1 fever separation', () => {
  // 1. Default save (kbCollapsed true, blindMode false) does NOT grant free blind bonus
  const baseSave = createDefaultSave();
  let baseRes = null;
  const baseEng = new BattleEngine(STAGES[4], baseSave, null, { onBattleEnd: (r) => { baseRes = r; } });
  baseEng.running = true;
  baseEng.hits = 90;
  baseEng.misses = 10; // 90% accuracy -> 1.0x
  baseEng.finishBattle(true);
  assert.equal(baseRes.kbBonus, 0, 'Default kbCollapsed without explicit blindMode must not grant blind bonus');
  assert.equal(baseRes.rewardMult, 1.0);

  // 2. Explicit blindMode + word grants additive 1.65x; opening keyboard mid-battle revokes kbBonus
  const cheeseSave = createDefaultSave();
  cheeseSave.settings.difficulty = 'word';
  cheeseSave.settings.blindMode = true;
  let cheeseRes = null;
  const cheeseEng = new BattleEngine(STAGES[4], cheeseSave, null, { onBattleEnd: (r) => { cheeseRes = r; } });
  cheeseEng.running = true;
  cheeseEng.hits = 90;
  cheeseEng.misses = 10;
  cheeseEng.notifyKeyboardShown();
  cheeseEng.finishBattle(true);
  assert.equal(cheeseRes.kbBonus, 0, 'Showing keyboard mid-battle must revoke blind bonus');
  assert.equal(cheeseRes.rewardMult, 1.4, 'Word difficulty without blind bonus must be 1.4x');

  // 3. Low accuracy (50%) strongly reduces reward compared to high accuracy (98%)
  const highAccSave = createDefaultSave();
  highAccSave.settings.difficulty = 'word';
  highAccSave.settings.blindMode = true;
  let highRes = null;
  const highEng = new BattleEngine(STAGES[4], highAccSave, null, { onBattleEnd: (r) => { highRes = r; } });
  highEng.running = true;
  highEng.hits = 98;
  highEng.misses = 2; // 98% -> 1.15x
  highEng.finishBattle(true);

  let mashRes = null;
  const mashEng = new BattleEngine(STAGES[4], highAccSave, null, { onBattleEnd: (r) => { mashRes = r; } });
  mashEng.running = true;
  mashEng.hits = 50;
  mashEng.misses = 50; // 50% -> 0.45x
  mashEng.finishBattle(true);
  assert.ok(mashRes.goldReward < highRes.goldReward * 0.45, '50% key-mashing must earn less than 45% of 98% accuracy');

  // 4. Repeat clear decays to 0.55x; 0-hit defeat yields 0 gold
  const repeatSave = createDefaultSave();
  repeatSave.stageStars[5] = 3;
  let repeatRes = null;
  const repeatEng = new BattleEngine(STAGES[4], repeatSave, null, { onBattleEnd: (r) => { repeatRes = r; } });
  repeatEng.running = true;
  repeatEng.hits = 90;
  repeatEng.misses = 10;
  repeatEng.finishBattle(true);
  assert.equal(repeatRes.repeatMult, 0.55);
  assert.ok(repeatRes.goldReward < baseRes.goldReward * 0.6);

  let afkRes = null;
  const afkEng = new BattleEngine(STAGES[4], highAccSave, null, { onBattleEnd: (r) => { afkRes = r; } });
  afkEng.running = true;
  afkEng.hits = 0;
  afkEng.finishBattle(false);
  assert.equal(afkRes.goldReward, 0, '0-hit defeat must yield 0 gold');

  // 5. Talent a1 5-combo overdrive does NOT grant Fever gold
  const a1Save = createDefaultSave();
  a1Save.talents = ['a1'];
  a1Save.settings.skipPrep = true;
  const a1Eng = new BattleEngine(STAGES[0], a1Save, null, {});
  a1Eng.running = true;
  const tank = a1Eng.spawnEnemy('tank', 1, false);
  tank.x = 6.0;
  tank.hp = 99999;
  a1Eng.syncTargetPrompts();
  a1Eng.combo = 4;
  const code = a1Eng.getHudSnapshot().primaryCode;
  a1Eng.handleKeyCode(code);
  assert.ok(a1Eng.redOverdriveTimer >= 5.0, 'Talent a1 must still trigger redOverdriveTimer');
  assert.equal(a1Eng.feverTimer, 0, 'Talent a1 must not trigger feverTimer');
  assert.equal(a1Eng.feverBonusGold, 0, 'Talent a1 must not accumulate Fever gold');
});

test('PvZ cannon cut-in routes save.talents branch and preserves combo during 0.5s freeze', () => {
  const save = createDefaultSave();
  save.talents = ['c1', 'c2'];
  save.selectedTurret = 'freeze';
  save.settings.skipPrep = true;

  const engine = new BattleEngine(STAGES[0], save, null, {});
  engine.running = true;
  const mob = engine.spawnEnemy('tank', 1, false);
  mob.x = 5.5;
  engine.syncTargetPrompts();
  engine.combo = 9;
  const timeBefore = engine.time;

  engine.cannonCharge = engine.turretDef.chargeTime;
  assert.equal(engine.fireBaseCannon(), true);
  assert.ok(engine.cannonCutin, 'PvZ cannon must trigger cut-in');
  assert.equal(engine.cannonCutin.branch, 'navigator', 'PvZ save.talents array must resolve dominant branch');
  assert.equal(engine.cannonCutin.title, '極光急凍砲！');

  // Mid-cut-in freeze & mistype immunity
  engine.update(0.75);
  assert.equal(engine.time, timeBefore, 'PvZ battle time must freeze during cut-in');
  assert.equal(mob.x, 5.5, 'PvZ enemy position must freeze during cut-in');
  engine.handleKeyCode('KeyZ');
  engine.handleKeyCode('KeyX');
  assert.equal(engine.combo, 9, 'PvZ keystrokes during cut-in must not break combo');
  assert.equal(engine.misses, 0, 'PvZ keystrokes during cut-in must not count as misses');
  assert.equal(engine.overheatHeat, 0, 'PvZ keystrokes during cut-in must not add overheat');

  // Complete 1.5s cut-in -> freeze cannon impact fires seamlessly
  engine.update(0.75);
  assert.equal(engine.cannonCutin, null);
  assert.ok(mob.stunTimer >= 4.5, 'Freeze cannon must apply stun after 1.5s cut-in');
  assert.ok(mob.freezeTimer >= 4.5, 'Freeze cannon must set freezeTimer for ice crystal overlay');
  assert.ok(engine.beams.some((b) => b.style === 'freeze_cannon'), 'PvZ freeze cannon must emit freeze_cannon beams');
  assert.ok(
    engine.floatingTexts.some((ft) => ft.text.includes('極光急凍砲！')),
    'PvZ impact callout must reflect navigator freeze title'
  );

  // Disabled cannonCutin setting skips animation and fires immediately
  const noAnimSave = createDefaultSave();
  noAnimSave.selectedTurret = 'knockback';
  noAnimSave.settings.cannonCutin = false;
  noAnimSave.settings.skipPrep = true;
  const noAnimEng = new BattleEngine(STAGES[0], noAnimSave, null, {});
  noAnimEng.running = true;
  const noAnimMob = noAnimEng.spawnEnemy('tank', 1, false);
  noAnimMob.x = 5.0;
  noAnimEng.cannonCharge = noAnimEng.turretDef.chargeTime;
  assert.equal(noAnimEng.fireBaseCannon(), true);
  assert.equal(noAnimEng.cannonCutin, null, 'PvZ disabled cannonCutin setting must skip freeze cut-in');
  assert.ok(noAnimMob.x > 5.0, 'PvZ disabled cannonCutin setting must apply knockback immediately');
});

test('PvZ burn cannon requires gold purchase and applies all-lane burn beam + 5s DoT', () => {
  const save = createDefaultSave();
  for (let s = 1; s <= 5; s++) syncStageUnlocks(save, s);
  assert.equal(save.unlockedTurrets.includes('burn'), false, 'PvZ burn cannon must NOT unlock for free by stage clear');

  const burnDef = BASE_TURRETS.find((t) => t.id === 'burn');
  save.gold = burnDef.unlockGold;
  assert.equal(unlockTurretWithGold(save, burnDef), true);
  save.selectedTurret = 'burn';
  save.settings.skipPrep = true;

  const engine = new BattleEngine(STAGES[0], save, null, {});
  engine.running = true;
  const mob0 = engine.spawnEnemy('tank', 0, false);
  const mob2 = engine.spawnEnemy('tank', 2, false);
  mob0.x = 5.5;
  mob2.x = 6.0;
  const hp0Before = mob0.hp;
  const hp2Before = mob2.hp;

  engine.cannonCharge = engine.turretDef.chargeTime;
  assert.equal(engine.fireBaseCannon(), true);
  assert.equal(engine.cannonCutin.title, '基地烈焰砲！');
  engine.update(1.5);

  assert.equal(
    engine.beams.filter((b) => b.style === 'burn_cannon').length,
    engine.lanes,
    'PvZ burn cannon must emit burn_cannon beam on every lane'
  );
  assert.ok(mob0.hp < hp0Before && mob2.hp < hp2Before, 'Burn cannon must hit enemies across all lanes');
  assert.ok(mob0.burnTimer >= 4.9 && mob2.burnTimer >= 4.9, 'Burn cannon must apply 5s burn DoT across all lanes');

  const hp0Mid = mob0.hp;
  for (let i = 0; i < 12; i++) engine.update(0.1);
  assert.ok(mob0.hp < hp0Mid, 'PvZ burning enemy must continue taking burn DoT');
});

test('PvZ all 4 base cannons emit >= 80% screen-height mega beams', () => {
  const expectedStyles = {
    knockback: 'shock_cannon',
    freeze: 'freeze_cannon',
    burn: 'burn_cannon',
    pierce: 'pierce_cannon',
  };
  const stubRenderer = { width: 1040, height: 520, render() {}, resize() {}, destroy() {} };

  for (const [turretId, style] of Object.entries(expectedStyles)) {
    const save = createDefaultSave();
    save.settings.cannonCutin = false;
    save.settings.skipPrep = true;
    save.unlockedTurrets = ['knockback', 'freeze', 'burn', 'pierce'];
    save.selectedTurret = turretId;
    const eng = new BattleEngine(STAGES[0], save, stubRenderer, {});
    eng.running = true;
    eng.cannonCharge = eng.turretDef.chargeTime;
    assert.equal(eng.fireBaseCannon(), true, `PvZ ${turretId} cannon must fire`);

    const primary = eng.beams.find((b) => b.style === style && b.megaPrimary);
    assert.ok(primary, `PvZ ${turretId} cannon must emit primary ${style} mega beam`);
    assert.equal(primary.fullScreenBeam, true);
    assert.ok(primary.heightRatio >= 0.8, `PvZ ${turretId} heightRatio must be >= 0.8`);
    assert.ok(primary.width >= stubRenderer.height * 0.8, `PvZ ${turretId} beam width must cover >= 80% screen height`);
  }
});

test('PvZ finishBattle emits final HUD and renders final frame before onBattleEnd', () => {
  const save = createDefaultSave();
  const events = [];
  const stubRenderer = {
    width: 1040,
    height: 520,
    render() {
      events.push('render');
    },
    resize() {},
    destroy() {},
  };
  const eng = new BattleEngine(STAGES[0], save, stubRenderer, {
    onHudUpdate() {
      events.push('hud');
    },
    onBattleEnd(res) {
      events.push(`end:${res.victory}`);
    },
  });
  eng.running = true;
  eng.finishBattle(false);

  assert.deepEqual(events, ['hud', 'render', 'end:false']);
  eng.finishBattle(true);
  assert.deepEqual(events, ['hud', 'render', 'end:false']);
});

test('PvZ preview gold reflects first/repeat clears and multipliers, and blindMode re-collapses keyboard on battle start', () => {
  const save = createDefaultSave();
  const st = STAGES[2];
  assert.equal(getPvzStagePreviewGold(save, st), st.rewardGold);

  save.settings.difficulty = 'word';
  save.settings.blindMode = true;
  save.settings.kbCollapsed = false; // Simulates user expanding keyboard during a previous battle

  const collapsed = preparePvzBattleSettings(save);
  assert.equal(collapsed, true);
  assert.equal(save.settings.kbCollapsed, true);

  const firstPreview = getPvzStagePreviewGold(save, st);
  assert.equal(firstPreview, Math.round(st.rewardGold * 1.65));

  let res1 = null;
  const eng1 = new BattleEngine(st, save, null, { onBattleEnd: (r) => { res1 = r; } });
  eng1.running = true;
  eng1.hits = 75;
  eng1.misses = 25;
  eng1.finishBattle(true);
  assert.equal(res1.kbBonus, 0.25);
  assert.equal(res1.accMult, 1.0);
  assert.ok(res1.goldReward >= firstPreview);

  save.stageStars[st.id] = 3;
  const repeatPreview = getPvzStagePreviewGold(save, st);
  assert.equal(repeatPreview, Math.round(st.rewardGold * 0.55 * 1.65));

  let res2 = null;
  const eng2 = new BattleEngine(st, save, null, { onBattleEnd: (r) => { res2 = r; } });
  eng2.running = true;
  eng2.hits = 75;
  eng2.misses = 25;
  eng2.finishBattle(true);
  assert.ok(res2.goldReward >= repeatPreview);

  // Save code round-trip keeps kbCollapsed true when blindMode is enabled
  const dirty = createDefaultSave();
  dirty.settings.blindMode = true;
  dirty.settings.kbCollapsed = false;
  const restored = importSaveCode(exportSaveCode(dirty));
  assert.equal(restored.settings.blindMode, true);
  assert.equal(restored.settings.kbCollapsed, true);
});



