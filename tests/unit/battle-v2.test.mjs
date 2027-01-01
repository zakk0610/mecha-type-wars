import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STAGES,
  DEMON_STAGES,
  ENEMY_TYPES,
  ACHIEVEMENTS,
  MECHA_UNITS,
  BASE_TURRETS,
  CANNON_CUTIN_DURATION,
  CANNON_CUTIN_META,
  getCannonCutinConfig,
  getAccuracyRewardMult,
} from '../../src/data/gameData.js';
import {
  createDefaultSave,
  syncStageUnlocks,
  getPurchasedMechaCount,
  getUnitUnlockCost,
  unlockUnitWithGold,
  unlockTurretWithGold,
  applyBuildPreset,
  getDominantTalentBranch,
  getStagePreviewGold,
  MAX_POSITIVE_GOLD_MULT,
} from '../../src/engine/storage.js';
import { BattleEngine } from '../../src/engine/battle.js';
import {
  isMegaCannonBeam,
  getMegaCannonGeometry,
  drawMegaCannonBeam,
} from '../../src/engine/megaBeamRenderer.js';
import { drawEnemyCannonEffects } from '../../src/engine/vfxRenderer.js';

function createStubRenderer() {
  return { groundY: 320, airY: 145, render() {}, resize() {}, destroy() {} };
}

function createStubCallbacks() {
  const events = { hud: null, exp: 0, end: null, keys: [] };
  return {
    events,
    callbacks: {
      onHudUpdate: (h) => { events.hud = h; },
      onBattleEnd: (r) => { events.end = r; },
      onKeyFeedback: (code, hit) => { events.keys.push({ code, hit }); },
      onExpGain: (amt) => { events.exp += amt; },
    },
  };
}

function unlockAllUnits(save, unitIds = MECHA_UNITS.map((u) => u.id)) {
  save.unlockedUnits = [...unitIds];
  save.deck = unitIds.slice(0, 5);
  for (let s = 1; s <= 5; s++) syncStageUnlocks(save, s);
}

test('mechas start with 2 starters, base cannons start empty, and both are purchased with gold only', () => {
  const save = createDefaultSave();
  assert.deepEqual(save.unlockedUnits, ['shield', 'beam']);
  assert.deepEqual(save.unlockedTurrets, []);
  assert.equal(save.selectedTurret, null);
  assert.deepEqual(save.deck, ['shield', 'beam']);
  assert.equal(getPurchasedMechaCount(save), 0);

  // Clearing stages 1..6 must NOT grant any mechas or base turrets for free
  for (let st = 1; st <= 6; st++) {
    const res = syncStageUnlocks(save, st);
    assert.deepEqual(res.newUnits, []);
    assert.deepEqual(res.newTurrets, []);
  }
  assert.deepEqual(save.unlockedUnits, ['shield', 'beam']);
  assert.deepEqual(save.unlockedTurrets, []);

  // Base turrets unlock strictly via gold purchase
  const freezeDef = BASE_TURRETS.find((t) => t.id === 'freeze');
  save.gold = freezeDef.unlockGold - 10;
  assert.equal(unlockTurretWithGold(save, freezeDef), false);
  save.gold = freezeDef.unlockGold;
  assert.equal(unlockTurretWithGold(save, freezeDef), true);
  assert.ok(save.unlockedTurrets.includes('freeze'));

  // Buying mechas requires enough gold, and each purchase raises subsequent mecha prices (+25% per bought mecha)
  const falcon = MECHA_UNITS.find((u) => u.id === 'falcon');
  const saber = MECHA_UNITS.find((u) => u.id === 'saber');
  const ace = MECHA_UNITS.find((u) => u.id === 'ace');

  assert.equal(getUnitUnlockCost(save, falcon), 100);
  assert.equal(getUnitUnlockCost(save, saber), 180);
  assert.equal(getUnitUnlockCost(save, ace), 360);

  save.gold = 50;
  assert.equal(unlockUnitWithGold(save, falcon), false);
  assert.equal(save.unlockedUnits.includes('falcon'), false);

  save.gold = 100;
  assert.equal(unlockUnitWithGold(save, falcon), true);
  assert.equal(save.gold, 0);
  assert.equal(getPurchasedMechaCount(save), 1);
  assert.ok(save.unlockedUnits.includes('falcon'));
  assert.ok(save.deck.includes('falcon'));

  // After 1st purchase, saber escalates from 180 -> 230 (225->230) and ace from 360 -> 450
  assert.equal(getUnitUnlockCost(save, saber), 230);
  assert.equal(getUnitUnlockCost(save, ace), 450);
  save.gold = 200; // above base 180, below escalated 230
  assert.equal(unlockUnitWithGold(save, saber), false);

  save.gold = 1000;
  assert.equal(unlockUnitWithGold(save, saber), true);
  assert.equal(save.gold, 770);
  assert.equal(getPurchasedMechaCount(save), 2);
  assert.ok(save.unlockedUnits.includes('saber'));
  assert.ok(save.deck.includes('saber'));

  // After 2nd purchase, ace escalates to 540 (360 * 1.5 = 540)
  assert.equal(getUnitUnlockCost(save, ace), 540);
  assert.equal(unlockUnitWithGold(save, ace), true);
  assert.equal(save.gold, 230);
  assert.equal(getPurchasedMechaCount(save), 3);

  // Turrets start locked and are purchased with gold; buying the first auto-equips it
  const freshSave = createDefaultSave();
  freshSave.gold = 300;
  const freeze = BASE_TURRETS.find((t) => t.id === 'freeze');
  assert.equal(unlockTurretWithGold(freshSave, freeze), true);
  assert.ok(freshSave.unlockedTurrets.includes('freeze'));
  assert.equal(freshSave.selectedTurret, 'freeze');
});

test('target-typing assigns zero-collision enemy prompts and enemy-base fallback when field is empty', () => {
  const save = createDefaultSave();
  const { callbacks } = createStubCallbacks();
  const engine = new BattleEngine(STAGES[0], save, createStubRenderer(), callbacks);
  engine.running = true;

  // Empty battlefield -> enemy base provides fallback siege prompt (zero dead air!)
  assert.ok(engine.enemyBasePrompt, 'Enemy base must have a fallback prompt when zero enemies are alive');

  // Spawn 5 enemies -> top 4 front-most get unique first keys, enemy base prompt yields to enemies
  for (let i = 0; i < 5; i++) {
    const e = engine.spawnEnemy('cube');
    e.x = 400 + i * 90;
  }
  engine.syncTargetPrompts();
  const tagged = engine.enemies.filter((e) => e.prompt);
  assert.equal(tagged.length, 4, 'At most 4 enemies should carry prompts at once');
  const firstCodes = new Set(tagged.map((e) => e.prompt.keys[0].code));
  assert.equal(firstCodes.size, 4, 'All tagged enemies must have unique starting keys');
  assert.equal(engine.enemyBasePrompt, null, 'Enemy base prompt clears once enemies enter');
});

test('typing kills enemy, awards energy, and auto-deploy sends mechas without pauses', () => {
  const save = createDefaultSave();
  const { callbacks } = createStubCallbacks();
  const engine = new BattleEngine(STAGES[0], save, createStubRenderer(), callbacks);
  engine.running = true;

  const enemy = engine.spawnEnemy('cube');
  enemy.x = 600;
  assert.ok(enemy.prompt && enemy.prompt.keys.length === 1);

  const code = enemy.prompt.keys[0].code;
  const beforeKills = engine.kills;
  engine.handleKeyCode(code);

  assert.equal(engine.kills, beforeKills + 1, 'Completing mob prompt should immediately kill light mob');
  assert.ok(engine.shockwaves.length > 0, 'Finisher blast must spawn shockwave VFX');

  // Auto-deploy sends front-line shield mecha once energy & timer tick
  engine.update(0.35);
  assert.ok(engine.allies.length >= 1, 'Auto-deploy should automatically summon mecha from deck');
});

test('shootable parachute airdrop grants instant reward without pausing battle', () => {
  const save = createDefaultSave();
  const { callbacks } = createStubCallbacks();
  const engine = new BattleEngine(STAGES[0], save, createStubRenderer(), callbacks);
  engine.running = true;

  engine.spawnAirdrop();
  assert.ok(engine.airdrop && engine.airdrop.prompt, 'Airdrop must spawn with a typing prompt');
  assert.equal(engine.paused, false, 'Airdrop must never pause gameplay');

  for (const k of engine.airdrop.prompt.keys) {
    engine.handleKeyCode(k.code);
  }
  assert.equal(engine.airdrop, null, 'Typing airdrop prompt shoots it down immediately');
  assert.equal(engine.paused, false, 'Battle stays unpaused after collecting airdrop');
});

test('Battle Cats KB threshold triggers parabolic knockback and missile fires real projectile', () => {
  const save = createDefaultSave();
  save.unlockedUnits.push('missile');
  save.deck = ['shield', 'beam', 'missile'];
  const { callbacks } = createStubCallbacks();
  const engine = new BattleEngine(STAGES[0], save, createStubRenderer(), callbacks);
  engine.running = true;

  const enemy = engine.spawnEnemy('tank');
  enemy.x = 600;
  const startX = enemy.x;
  engine.damageEnemy(enemy, Math.ceil(enemy.maxHp * 0.75));
  assert.ok(enemy.kbTimer > 0, 'Crossing KB threshold must start knockback timer');

  engine.update(0.15);
  assert.ok(enemy.x > startX, 'Knocked-back enemy must fly backward (right)');
  assert.ok(enemy.kbZ > 0, 'Knocked-back enemy must lift off ground in a parabolic arc');

  // Missile mecha launches a parabolic projectile that deals AoE damage on arrival
  const missileCard = engine.cards.find((c) => c.def.id === 'missile');
  engine.spawnAlly(missileCard);
  const ally = engine.allies[engine.allies.length - 1];
  ally.x = 420;
  const target = engine.spawnEnemy('cube');
  target.x = 620;
  const startHp = target.hp;
  engine.performAllyAttack(ally, target);
  assert.equal(engine.projectiles.length, 1, 'Missile attack must spawn a real parabolic projectile');
  engine.update(0.4);
  assert.ok(target.hp < startHp, 'Projectile arrival must resolve damage on target');
});

test('balance guard: zero correct keystrokes (even Lv10 + all talents + clicks) must lose on every stage', () => {
  const allTalents = ['a1', 'a2', 'a3', 'b1', 'b2', 'b3', 'c1', 'c2', 'c3'];

  for (const maxed of [false, true]) {
    for (let i = 0; i < STAGES.length; i++) {
      const save = createDefaultSave();
      save.settings.autoDeploy = true;
      if (maxed) {
        unlockAllUnits(save);
      } else {
        unlockAllUnits(save, MECHA_UNITS.slice(0, Math.min(MECHA_UNITS.length, 2 + i)).map((u) => u.id));
      }
      if (maxed) {
        for (const id of Object.keys(save.unitLevels)) save.unitLevels[id] = 10;
        save.statPointsSpent = { atk: 8, def: 8, spd: 8, eco: 8 };
        save.talents = [...allTalents];
      }
      const { events, callbacks } = createStubCallbacks();
      const engine = new BattleEngine(STAGES[i], save, createStubRenderer(), callbacks);
      engine.running = true;

      for (let step = 0; step < 1400 && !events.end; step++) {
        engine.update(0.05);
        if (step % 10 === 0) {
          engine.handleKeyCode('F12'); // wrong key only
          if (maxed) {
            for (let c = 0; c < engine.cards.length; c++) engine.deployCard(c, true);
          }
        }
      }

      assert.ok(events.end, `Stage ${i + 1} (${maxed ? 'maxed' : 'Lv1'}) AFK battle must finish within 70s`);
      assert.equal(
        events.end.victory,
        false,
        `Stage ${i + 1} (${maxed ? 'maxed' : 'Lv1'}) must NOT be winnable without pressing any correct keys`
      );
      assert.equal(engine.hits, 0);
      assert.equal(engine.kills, 0, 'Zero-typing AFK must not let mechas rush out and kill enemies');
    }
  }
});

test('balance guard: hit-and-AFK (3 keys then stop) at Lv10 + all talents still loses Stage 1', () => {
  const save = createDefaultSave();
  save.settings.autoDeploy = true;
  unlockAllUnits(save);
  for (const id of Object.keys(save.unitLevels)) save.unitLevels[id] = 10;
  save.statPointsSpent = { atk: 8, def: 8, spd: 8, eco: 8 };
  save.talents = ['a1', 'a2', 'a3', 'b1', 'b2', 'b3', 'c1', 'c2', 'c3'];

  const { events, callbacks } = createStubCallbacks();
  const engine = new BattleEngine(STAGES[0], save, createStubRenderer(), callbacks);
  engine.running = true;

  for (let step = 0; step < 1600 && !events.end; step++) {
    engine.update(0.05);
    if (engine.hits < 3 && step % 12 === 0) {
      engine.syncTargetPrompts();
      const front = engine.enemies.filter((e) => e.hp > 0 && e.prompt).sort((a, b) => a.x - b.x)[0];
      const code = front?.prompt?.keys[front.prompt.progress]?.code || engine.enemyBasePrompt?.keys[0]?.code;
      if (code) engine.handleKeyCode(code);
    }
  }

  assert.ok(events.end, 'Hit-and-AFK battle must finish within 80s');
  assert.equal(events.end.victory, false, 'Typing only 3 keys then going AFK must not clear Stage 1');
});

test('balance guard: active starter typing beats Stage 1 and typing kills yield more energy than ally kills', () => {
  const save = createDefaultSave();
  save.settings.autoDeploy = true;
  save.settings.difficulty = 'starter';
  const { callbacks } = createStubCallbacks();
  const engine = new BattleEngine(STAGES[0], save, createStubRenderer(), callbacks);
  engine.running = true;
  engine.reactorTimer = 5; // simulate active typing link

  // Verify typing kill awards full enemy reward while non-typing ally kill awards reduced trickle bounty
  const e1 = engine.spawnEnemy('cube');
  const e2 = engine.spawnEnemy('cube');
  engine.energy = 0;
  engine.damageEnemy(e1, e1.hp + 10, '#fff', false, false, false);
  const allyKillEnergy = engine.energy;
  engine.energy = 0;
  engine.damageEnemy(e2, e2.hp + 10, '#facc15', false, true, true);
  const typingKillEnergy = engine.energy;
  assert.ok(
    typingKillEnergy > allyKillEnergy * 2,
    `Typing kill energy (${typingKillEnergy}) must greatly exceed ally-only kill energy (${allyKillEnergy})`
  );

  // Fresh Stage 1 run with steady beginner typing (~0.55 keys/sec) should clear Stage 1
  const runSave = createDefaultSave();
  runSave.settings.autoDeploy = true;
  runSave.settings.difficulty = 'starter';
  const run = createStubCallbacks();
  const sim = new BattleEngine(STAGES[0], runSave, createStubRenderer(), run.callbacks);
  sim.running = true;

  let keyAccum = 0;
  for (let step = 0; step < 2400 && !run.events.end; step++) {
    sim.update(0.05);
    keyAccum += 0.55 * 0.05;
    if (keyAccum >= 1) {
      keyAccum -= 1;
      sim.syncTargetPrompts();
      const locked = sim.getLockedPrompt();
      let code = locked?.keys[locked.progress]?.code;
      if (!code) {
        const front = sim.enemies.filter((e) => e.hp > 0 && e.prompt).sort((a, b) => a.x - b.x)[0];
        code = front?.prompt?.keys[front.prompt.progress]?.code;
      }
      if (!code && sim.enemyBasePrompt) {
        code = sim.enemyBasePrompt.keys[sim.enemyBasePrompt.progress]?.code;
      }
      if (code) sim.handleKeyCode(code);
    }
  }

  assert.ok(run.events.end, 'Stage 1 active typing run should finish within 120s');
  assert.equal(run.events.end.victory, true, 'Steady beginner typing should beat Stage 1');
});

test('cannon guard: charges strictly on 3+ combo streaks, knockback does not one-shot mobs, pierce caps at 4 targets', () => {
  // Without a purchased cannon, battle runs cleanly with turretDef = null and cannon disabled
  const noCannonSave = createDefaultSave();
  const noCannonEng = new BattleEngine(STAGES[0], noCannonSave, createStubRenderer(), createStubCallbacks().callbacks);
  noCannonEng.running = true;
  assert.equal(noCannonEng.turretDef, null);
  assert.equal(noCannonEng.fireBaseCannon(), false);

  const save = createDefaultSave();
  save.selectedTurret = 'knockback';
  save.settings.difficulty = 'starter';
  const { callbacks } = createStubCallbacks();
  const engine = new BattleEngine(STAGES[0], save, createStubRenderer(), callbacks);
  engine.running = true;

  assert.equal(engine.cannonCharge, 0, 'Cannon should start at 0 charge');

  // Passive time without streaks must not charge cannon
  engine.reactorTimer = 5;
  engine.update(2.0);
  assert.equal(engine.cannonCharge, 0, 'Passive elapsed time must not charge cannon');

  // Helper to hit 1 valid key against enemy base prompt
  const hitOne = () => {
    engine.enemies = [];
    engine.syncTargetPrompts();
    const code = engine.enemyBasePrompt.keys[engine.enemyBasePrompt.progress].code;
    engine.handleKeyCode(code);
  };

  // Combo 1 & 2 -> still 0 cannon charge
  hitOne();
  hitOne();
  assert.equal(engine.combo, 2);
  assert.equal(engine.cannonCharge, 0, 'Combo < 3 must not charge cannon');

  // Combo 3 -> +1.0 charge
  hitOne();
  assert.equal(engine.combo, 3);
  assert.equal(engine.cannonCharge, 1.0, 'Combo 3 must award +1.0 cannon charge');

  // Miss breaks streak -> next 2 hits do not charge until streak reaches 3 again
  engine.handleKeyCode('F12');
  assert.equal(engine.combo, 0);
  hitOne();
  hitOne();
  assert.equal(engine.cannonCharge, 1.0, 'After miss, combo 1-2 must not add cannon charge');

  // Climb to combo 8 -> +1.5 charge on 8th hit
  for (let i = 0; i < 6; i++) hitOne(); // combo 3,4,5,6,7 (+5.0) + combo 8 (+1.5)
  assert.equal(engine.combo, 8);
  assert.equal(engine.cannonCharge, 7.5, 'Combo >= 8 must award +1.5 cannon charge per hit');

  // Knockback cannon triggers 1.5s cut-in then pushes back healthy Stage 1 mob without one-shotting it
  const mob = engine.spawnEnemy('cube');
  mob.x = 500;
  engine.cannonCharge = engine.turretDef.chargeTime;
  assert.equal(engine.fireBaseCannon(), true);
  assert.ok(engine.cannonCutin, 'Cannon must start 1.5s cut-in');
  engine.update(1.5);
  assert.ok(mob.hp > 0, 'Knockback cannon should leave healthy Stage 1 mob alive for typing follow-up');
  assert.ok(mob.kbTimer > 0, 'Knockback cannon must knock back enemies');

  // Pierce cannon hits at most 4 front-most enemies
  const pierceSave = createDefaultSave();
  pierceSave.selectedTurret = 'pierce';
  const pierceEngine = new BattleEngine(STAGES[0], pierceSave, createStubRenderer(), createStubCallbacks().callbacks);
  pierceEngine.running = true;
  const targets = [];
  for (let i = 0; i < 6; i++) {
    const t = pierceEngine.spawnEnemy('tank');
    t.x = 300 + i * 80;
    targets.push(t);
  }
  pierceEngine.cannonCharge = pierceEngine.turretDef.chargeTime;
  assert.equal(pierceEngine.fireBaseCannon(), true);
  pierceEngine.update(1.5);
  const damagedCount = targets.filter((t) => t.hp < t.maxHp).length;
  assert.equal(damagedCount, 4, 'Pierce cannon must cap damage to the 4 front-most enemies');
  assert.equal(targets[4].hp, targets[4].maxHp, '5th enemy behind frontline must stay undamaged by pierce cap');
  assert.equal(targets[5].hp, targets[5].maxHp, '6th enemy behind frontline must stay undamaged by pierce cap');
});

test('anti-swarm enemy fortress ultimates accelerate on later stages and super-ult leaves exactly 1 survivor', () => {
  const save = createDefaultSave();
  unlockAllUnits(save);
  save.deck = ['shield', 'beam', 'missile', 'ace'];
  save.talents = ['b1']; // even with Iron Shield survival talent, super-ult must leave exactly 1 survivor

  const s1 = new BattleEngine(STAGES[0], save, createStubRenderer(), createStubCallbacks().callbacks);
  const s5 = new BattleEngine(STAGES[4], save, createStubRenderer(), createStubCallbacks().callbacks);
  s1.running = true;
  s5.running = true;

  // Later stage has tighter swarm threshold, shorter ult cooldown, and faster excess charge rate
  assert.ok(s5.swarmThreshold < s1.swarmThreshold, 'Stage 5 must have lower swarm threshold than Stage 1');
  assert.ok(s5.enemyUltCooldown < s1.enemyUltCooldown, 'Stage 5 must have shorter enemy ult cooldown than Stage 1');
  assert.ok(
    s5.getSwarmChargeRate(7) > s1.getSwarmChargeRate(7),
    'Stage 5 must charge enemy ultimate faster than Stage 1 when player has 7 mechas'
  );
  assert.equal(s5.getSwarmChargeRate(2), 0, 'Below swarm threshold, enemy fortress ultimate must not charge');

  // Flood Stage 5 with 7 allies (mix of shield + ace) and verify natural telegraph + super-ult wipe to 1 survivor
  const shieldCard = s5.cards.find((c) => c.def.id === 'shield');
  const aceCard = s5.cards.find((c) => c.def.id === 'ace');
  for (let i = 0; i < 6; i++) s5.spawnAlly(shieldCard);
  s5.spawnAlly(aceCard);
  assert.equal(s5.allies.length, 7);

  // Advance until telegraph triggers
  for (let step = 0; step < 300 && s5.enemyUltWindup <= 0; step++) {
    s5.stepEnemyFortressUltimate(0.05);
  }
  assert.ok(s5.enemyUltWindup > 0, 'Swarming Stage 5 with 7 mechas must trigger fortress ult telegraph');
  assert.equal(s5.enemyUltKind, 'super', 'Exceeding superUltThreshold must escalate to super-ultimate');

  // Finish windup -> super-ultimate fires and wipes allies down to exactly 1 survivor (highest maxHp = ace)
  for (let step = 0; step < 80 && s5.superUltCount === 0; step++) {
    s5.stepEnemyFortressUltimate(0.05);
  }
  assert.equal(s5.superUltCount, 1, 'Super-ultimate must execute after telegraph finishes');
  assert.equal(s5.allies.length, 1, 'Super-ultimate must wipe player mechas down to exactly 1 survivor');
  assert.equal(s5.allies[0].typeId, 'ace', 'Strongest mecha should be the lone battered survivor');
  assert.ok(s5.allies[0].hp > 0 && s5.allies[0].hp < s5.allies[0].maxHp, 'Lone survivor should survive battered');
  assert.ok(s5.superUltLockout > 0, 'Super-ultimate must trigger lockout cooldown so wipes are paced dramatically');
});

test('mouse mecha selection saves energy for chosen unit, auto-upgrades furnace for Ace, falls back at cap, and supports manual reservation', () => {
  const save = createDefaultSave();
  unlockAllUnits(save);
  save.deck = ['shield', 'beam', 'missile', 'ace'];
  save.settings.autoDeploy = true;

  const { events, callbacks } = createStubCallbacks();
  const engine = new BattleEngine(STAGES[0], save, createStubRenderer(), callbacks);
  engine.running = true;

  const aceIdx = engine.cards.findIndex((c) => c.def.id === 'ace');
  assert.ok(aceIdx >= 0);

  // Select Ace (cost 310 > Lv1 maxEnergy 240)
  assert.equal(engine.selectCard(aceIdx), true);
  assert.equal(engine.selectedCardIdx, aceIdx);
  assert.equal(events.hud.selectedCardIdx, aceIdx);

  // Reactor offline (AFK): even with enough energy, stepAutoDeploy must NOT spawn passively
  engine.energy = 240;
  engine.reactorTimer = 0;
  engine.update(0.4);
  assert.equal(engine.allies.length, 0, 'AFK with selected card must never bypass reactor gate');

  // Turn reactor online: with 120 energy, cheap shield (50) and beam (90) must NOT steal energy;
  // instead furnace upgrades from Lv1 (240 max) -> Lv2 (350 max) so Ace (310) becomes reachable!
  engine.reactorTimer = 6.5;
  engine.energy = 120;
  engine.update(0.35);
  assert.equal(engine.walletLevel, 2, 'Selected Ace must auto-upgrade Lv1 furnace so maxEnergy >= 310');
  assert.equal(engine.allies.length, 0, 'Cheap units must not steal energy while saving for selected Ace');

  // Once energy reaches 310, Ace spawns automatically
  engine.energy = 310;
  engine.update(0.35);
  assert.equal(engine.allies.filter((a) => a.typeId === 'ace').length, 1, 'Selected Ace must deploy once energy reaches cost');
  assert.equal(engine.selectedCardIdx, aceIdx, 'Auto mode keeps selected mecha pinned for continuous production');

  // Fill Ace to field cap (3/3): auto-deploy should fall back to other units instead of wasting energy
  const aceCard = engine.cards[aceIdx];
  engine.spawnAlly(aceCard);
  engine.spawnAlly(aceCard);
  assert.equal(engine.allies.filter((a) => a.typeId === 'ace').length, engine.unitCapPerType);
  engine.energy = 200;
  engine.update(0.35);
  assert.ok(
    engine.allies.some((a) => a.typeId !== 'ace'),
    'When selected mecha hits field cap, auto-deploy should assist with other deck units'
  );

  // Clicking capped & off-cooldown Ace triggers synchronized barrage instead of deselecting
  aceCard.cooldown = 0;
  assert.equal(engine.selectCard(aceIdx), true);
  assert.ok(aceCard.cooldown > 0, 'Clicking capped off-cooldown selected mecha should trigger barrage cooldown');

  // Clicking already-selected card while cooling toggles selection off
  assert.equal(engine.selectCard(aceIdx), true);
  assert.equal(engine.selectedCardIdx, null, 'Clicking selected card again should deselect back to balanced auto-deploy');

  // Manual mode: clicking unaffordable card reserves it, deploys 1 when ready, then clears reservation
  engine.setAutoDeploy(false);
  const missileIdx = engine.cards.findIndex((c) => c.def.id === 'missile');
  engine.cards[missileIdx].cooldown = 0;
  engine.energy = 80;
  assert.equal(engine.selectCard(missileIdx), true);
  assert.equal(engine.selectedCardIdx, missileIdx, 'Manual click on unaffordable card should reserve it');
  engine.reactorTimer = 6.5;
  engine.energy = engine.cards[missileIdx].cost;
  engine.update(0.35);
  assert.equal(engine.allies.filter((a) => a.typeId === 'missile').length, 1, 'Reserved manual card should deploy once affordable');
  assert.equal(engine.selectedCardIdx, null, 'Manual reservation should auto-clear after deploying 1 unit');
});

test('all 6 classic mechas fire distinct signature bullet/slash kinds and Ace star_nova resolves AoE impact', () => {
  const save = createDefaultSave();
  unlockAllUnits(save);
  const { callbacks } = createStubCallbacks();
  const engine = new BattleEngine(STAGES[0], save, createStubRenderer(), callbacks);
  engine.running = true;
  engine.reactorTimer = 6.5;

  const target = engine.spawnEnemy('tank');
  target.x = 560;
  const expected = {
    shield: ['slash', 'shield_bash'],
    saber: ['slash', 'cross_slash'],
    beam: ['proj', 'pulse_bolt'],
    falcon: ['proj', 'sky_feather'],
    missile: ['proj', 'rocket'],
    funnel: ['proj', 'plasma_orb'],
    ace: ['proj', 'star_nova'],
  };

  for (const unit of MECHA_UNITS) {
    engine.projectiles = [];
    engine.slashes = [];
    engine.beams = [];
    engine.muzzleFlashes = [];
    const card = { def: unit, lv: 1, evoStage: 0, cost: unit.cost, cooldown: 0, maxCooldown: unit.cooldown };
    engine.spawnAlly(card);
    const ally = engine.allies[engine.allies.length - 1];
    ally.x = 460;
    const hpBefore = target.hp;
    engine.performAllyAttack(ally, target);

    assert.ok(engine.muzzleFlashes.length > 0, `${unit.id} attack must emit a muzzle flash`);
    const [bucket, kind] = expected[unit.id];
    if (bucket === 'proj') {
      assert.equal(engine.projectiles.length, 1, `${unit.id} should fire a projectile`);
      assert.equal(engine.projectiles[0].kind, kind, `${unit.id} should use projectile kind ${kind}`);
      engine.update(0.4);
      assert.ok(target.hp < hpBefore, `${unit.id} projectile ${kind} must deal damage on impact`);
    } else {
      assert.equal(engine.slashes.length, 1, `${unit.id} should emit a melee/wave slash`);
      assert.equal(engine.slashes[0].kind, kind, `${unit.id} should use slash kind ${kind}`);
    }
  }
});

test('mecha forms: funnel hovers above ground melee + chain lightning, saber blinks to backline, missile leaves fire zone, beam marks, shield guards', () => {
  const save = createDefaultSave();
  unlockAllUnits(save);
  save.deck = ['shield', 'beam', 'missile', 'saber', 'funnel'];

  const engine = new BattleEngine(STAGES[3], save, createStubRenderer(), createStubCallbacks().callbacks);
  engine.running = true;
  engine.reactorTimer = 6;

  // 1. Funnel flies and cannot be targeted by ground melee cube, while its plasma_orb jumps chain lightning on impact
  const funnelCard = engine.cards.find((c) => c.def.id === 'funnel');
  const funnel = engine.spawnAlly(funnelCard);
  funnel.x = 400;
  assert.equal(funnel.flying, true);
  assert.equal(engine.findNearestAlly(420, 40, false), null, 'Ground melee must NOT hit flying Funnel mecha');

  const e1 = engine.spawnEnemy('cube');
  const e2 = engine.spawnEnemy('cube');
  e1.x = 500;
  e2.x = 580;
  engine.performAllyAttack(funnel, e1);
  for (let i = 0; i < 5; i++) engine.update(0.05);
  assert.ok(engine.chainArcs.length >= 1, 'Funnel orb impact must jump chain lightning across multiple enemies');
  assert.ok(e1.slowTimer > 0 && e2.slowTimer > 0, 'Funnel chain lightning must slow jumped targets');

  // 2. Saber blink-dashes past frontline cube straight to backline artillery and records afterimages
  const saberCard = engine.cards.find((c) => c.def.id === 'saber');
  const saber = engine.spawnAlly(saberCard);
  saber.x = 300;
  saber.dashCd = 0;
  const frontDog = engine.spawnEnemy('cube');
  frontDog.x = 360;
  const backScorpion = engine.spawnEnemy('artillery');
  backScorpion.x = 600;
  const scorpStartHp = backScorpion.hp;
  engine.update(0.05);
  assert.ok(saber.x > frontDog.x, 'Saber must blink past frontline enemy to reach backline artillery');
  assert.ok(engine.afterimages.length > 0, 'Saber blink dash must spawn afterimages');
  assert.ok(backScorpion.hp < scorpStartHp, 'Saber blink dash must slash backline artillery');

  // 3. Missile spawns a ground fireZone on impact
  const missileCard = engine.cards.find((c) => c.def.id === 'missile');
  const missile = engine.spawnAlly(missileCard);
  missile.x = 200;
  const burnTarget = engine.spawnEnemy('tank');
  burnTarget.x = 420;
  engine.performAllyAttack(missile, burnTarget);
  engine.update(0.4);
  assert.ok(engine.fireZones.length >= 1, 'Missile impact must create a burning ground fireZone');

  // 4. Beam marks enemy for +25% bonus damage & Shield starts with energy shield
  const beamCard = engine.cards.find((c) => c.def.id === 'beam');
  const beam = engine.spawnAlly(beamCard);
  beam.x = 250;
  engine.performAllyAttack(beam, burnTarget);
  assert.ok(burnTarget.markedTimer > 0, 'Beam attack must apply weakpoint mark');

  const shieldCard = engine.cards.find((c) => c.def.id === 'shield');
  const shield = engine.spawnAlly(shieldCard);
  assert.ok(shield.shieldHp > 0, 'Shield mecha must spawn with inherent energy shield');
});

test('Diablo milestones and exclusive Tier 4 Keystones trigger distinct combat payoffs while preserving AFK loss guard', () => {
  // 1. Assault Keystone (a4 Laser Storm at 8 combo) + Eco 10-pt Cannon Frenzy
  const aSave = createDefaultSave();
  aSave.selectedTurret = 'knockback';
  aSave.statPointsSpent = { atk: 10, spd: 10, def: 5, eco: 10 };
  aSave.talentRanks = { a1: 3, a1b: 3, a2: 3, a4: 1 };
  aSave.talents = Object.keys(aSave.talentRanks);
  const aEng = new BattleEngine(STAGES[0], aSave, createStubRenderer(), createStubCallbacks().callbacks);
  aEng.running = true;

  assert.equal(aEng.energy, 100, 'Eco 5-pt milestone must grant +70 starting energy');
  const enemy = aEng.spawnEnemy('tank');
  enemy.x = 600;
  aEng.combo = 7;
  aEng.syncTargetPrompts();
  const code = enemy.prompt.keys[0].code;
  aEng.handleKeyCode(code);
  assert.equal(aEng.combo, 8);
  assert.ok(aEng.redOverdriveTimer > 0, 'a4 Laser Storm at 8 combo must activate overdrive');

  aEng.cannonCharge = aEng.turretDef.chargeTime;
  aEng.fireBaseCannon();
  aEng.update(1.5);
  assert.ok(aEng.cannonFrenzyTimer > 0, 'Eco 10-pt milestone must trigger cannon frenzy');

  // 2. Ironwall Keystone (b4 Titan Fortress drops 2 free shields + knockback at <=45% base HP while active)
  const bSave = createDefaultSave();
  bSave.talentRanks = { b1: 3, b1b: 3, b2: 3, b4: 1 };
  bSave.talents = Object.keys(bSave.talentRanks);
  const bEng = new BattleEngine(STAGES[0], bSave, createStubRenderer(), createStubCallbacks().callbacks);
  bEng.running = true;
  bEng.reactorTimer = 5;
  bEng.damagePlayerBase(Math.round(bEng.playerBaseMaxHp * 0.6));
  assert.equal(bEng.emergencyWaveUsed, true, 'b4 Titan Fortress must fire emergency knockback wave');
  assert.equal(
    bEng.allies.filter((a) => a.typeId === 'shield').length,
    2,
    'b4 Titan Fortress must drop 2 free Shield reinforcements'
  );

  // 3. Navigator Keystone (c4 Quantum Overclock triggers signature overdrive on energy overflow)
  const cSave = createDefaultSave();
  cSave.unlockedTurrets.push('knockback');
  cSave.selectedTurret = 'knockback';
  cSave.talentRanks = { c1b: 3, c2: 3, c3: 2, c4: 1 };
  cSave.talents = Object.keys(cSave.talentRanks);
  const cEng = new BattleEngine(STAGES[0], cSave, createStubRenderer(), createStubCallbacks().callbacks);
  cEng.running = true;
  cEng.reactorTimer = 5;
  cEng.spawnAlly(cEng.cards[0]);
  cEng.energy = cEng.getMaxEnergy();
  cEng.addEnergy(25);
  assert.ok(cEng.overflowTriggerCd > 0, 'c4 Quantum Overclock must fire signature overdrive on energy overflow');

  // 4. Maxed Diablo build with 0 typing STILL loses Stage 1 (Anti-AFK invariant preserved!)
  const afkSave = createDefaultSave();
  unlockAllUnits(afkSave);
  for (const id of Object.keys(afkSave.unitLevels)) afkSave.unitLevels[id] = 10;
  afkSave.statPointsSpent = { atk: 12, spd: 12, def: 12, eco: 12 };
  afkSave.talentRanks = { b1: 3, b1b: 3, b2: 3, b3: 2, b4: 1 };
  afkSave.talents = Object.keys(afkSave.talentRanks);
  const afkCb = createStubCallbacks();
  const afkEng = new BattleEngine(STAGES[0], afkSave, createStubRenderer(), afkCb.callbacks);
  afkEng.running = true;
  for (let step = 0; step < 2200 && !afkCb.events.end; step++) {
    afkEng.update(0.05);
  }
  assert.ok(afkCb.events.end, 'Maxed Diablo AFK battle must finish');
  assert.equal(afkCb.events.end.victory, false, 'Maxed Diablo build with 0 typing must still lose');
});

test('classic typing hits and kills emit muzzle flashes and flying energy orbs that clean up cleanly', () => {
  const save = createDefaultSave();
  const { callbacks } = createStubCallbacks();
  const engine = new BattleEngine(STAGES[0], save, createStubRenderer(), callbacks);
  engine.running = true;

  const enemy = engine.spawnEnemy('cube');
  enemy.x = 620;
  engine.syncTargetPrompts();
  assert.ok(enemy.prompt && enemy.prompt.keys.length > 0);

  engine.muzzleFlashes = [];
  engine.energyOrbs = [];
  engine.handleKeyCode(enemy.prompt.keys[0].code);

  assert.ok(engine.muzzleFlashes.length > 0, 'Sniper shot must emit a muzzle flash');
  assert.ok(engine.energyOrbs.length >= 1, 'Correct keystroke must spawn flying golden energy orbs');

  for (let i = 0; i < 20; i++) engine.update(0.05);
  assert.equal(engine.muzzleFlashes.length, 0, 'Muzzle flashes must expire cleanly');
  assert.equal(engine.energyOrbs.length, 0, 'Energy orbs must finish arcing and clean up');
});

test('classic Option B balance: scaled mobs survive weak finishers, boss resists normal-word stunlock and brings escorts, barrage is rate-limited, and Ace base shots do not AoE spawn-camp', () => {
  const save = createDefaultSave();
  unlockAllUnits(save);
  save.deck = ['shield', 'beam', 'missile', 'ace'];
  save.settings.difficulty = 'starter';
  const { callbacks } = createStubCallbacks();
  const s5 = new BattleEngine(STAGES[4], save, createStubRenderer(), callbacks);
  s5.running = true;
  s5.reactorTimer = 6.5;

  // 1. Stage 5 scaled UFO must NOT be unconditionally one-shot by a Lv1 starter 1-key word
  const ufo = s5.spawnEnemy('ufo');
  ufo.x = 600;
  s5.syncTargetPrompts();
  assert.ok(ufo.prompt);
  s5.handleKeyCode(ufo.prompt.keys[0].code);
  assert.ok(ufo.hp > 0, 'Stage 5 scaled UFO must survive a single Lv1 starter finisher');

  // 2. Boss must NOT get free knockback on a normal non-threshold word finisher
  s5.enemies = [];
  const boss = s5.spawnEnemy('boss', STAGES[4].bossScaleBoost, true);
  boss.x = 620;
  s5.syncTargetPrompts();
  s5.completeTargetPrompt({ kind: 'enemy', uid: boss.uid }, 1);
  assert.equal(boss.kbTimer, 0, 'Normal word finisher above KB threshold must not stunlock-knockback Boss');

  // 3. Triggering Stage 5 Boss spawns Boss + stage bossEscorts
  s5.enemies = [];
  s5.bossSpawned = false;
  s5.damageEnemyBase(Math.ceil(s5.enemyBaseMaxHp * 0.25), false);
  assert.equal(s5.bossSpawned, true);
  assert.equal(
    s5.enemies.length,
    1 + (STAGES[4].bossEscorts?.length || 0),
    'Boss arrival must spawn its configured escort squad alongside the Boss'
  );

  // 4. Passive capped barrage is rate-limited by cappedBarrageCd
  const shieldCard = s5.cards.find((c) => c.def.id === 'shield');
  for (let i = 0; i < s5.unitCapPerType; i++) s5.spawnAlly(shieldCard);
  s5.cappedBarrageCd = 0;
  s5.triggerCappedBarrageBonus();
  assert.ok(s5.cappedBarrageCd > 0, 'Passive capped barrage must enter cooldown after firing');

  // 5. Ace base attack must not splash AoE onto enemy spawn gate
  const aceCard = s5.cards.find((c) => c.def.id === 'ace');
  s5.projectiles = [];
  s5.spawnAlly(aceCard);
  const ace = s5.allies[s5.allies.length - 1];
  ace.x = 740;
  s5.performAllyBaseAttack(ace);
  assert.equal(s5.projectiles.length, 1);
  assert.equal(s5.projectiles[0].aoe, false, 'Ace base attack must not AoE splash newly spawned enemies');

  // 6. Lv1 unupgraded casual player (1.2 kps starter) cannot sweep Stage 5
  const freshSave = createDefaultSave();
  unlockAllUnits(freshSave);
  freshSave.settings.difficulty = 'starter';
  const res = createStubCallbacks();
  const sim = new BattleEngine(STAGES[4], freshSave, createStubRenderer(), res.callbacks);
  sim.running = true;
  let acc = 0;
  for (let step = 0; step < 2400 && !res.events.end; step++) {
    sim.update(0.05);
    acc += 1.2 * 0.05;
    if (acc >= 1) {
      acc -= 1;
      sim.syncTargetPrompts();
      const front = sim.enemies.filter((e) => e.hp > 0 && e.prompt).sort((a, b) => a.x - b.x)[0];
      const code = front?.prompt?.keys[front.prompt.progress]?.code || sim.enemyBasePrompt?.keys[0]?.code;
      if (code) sim.handleKeyCode(code);
    }
  }
  assert.ok(res.events.end, 'Lv1 casual run on Stage 5 must resolve decisively');
  assert.equal(res.events.end.victory, false, 'Lv1 unupgraded casual player must not beat Stage 5 without upgrades');
});

test('Demon-King stages enforce hex shields, burst cap, shock/flame affixes, boss Phase 2 enrage, doubleBoss, and custom attack VFX', () => {
  const save = createDefaultSave();
  save.level = 30;
  save.unlockedUnits = ['shield', 'saber', 'beam', 'missile', 'funnel', 'ace'];
  save.deck = ['shield', 'saber', 'beam', 'missile', 'ace'];
  for (const k of Object.keys(save.unitLevels)) save.unitLevels[k] = 10;
  save.statPointsSpent = { atk: 12, def: 12, spd: 12, eco: 12 };
  applyBuildPreset(save, 'assault');

  // 1. Demon Stage 4 (fortress stage): Boss hex shield shatter, single-hit burst cap, legacy 50% Phase 2 enrage & fortress barrier
  const { callbacks } = createStubCallbacks();
  const d4 = new BattleEngine(DEMON_STAGES[3], save, createStubRenderer(), callbacks);
  d4.running = true;
  const d4Boss = d4.spawnEnemy('artillery', DEMON_STAGES[3].bossScaleBoost, true);
  d4Boss.x = 680;
  assert.equal(d4Boss.isDemonEnemy, true);
  assert.ok(d4Boss.demonShieldHp > 0, 'Demon boss must spawn with a hex shield');

  // Single massive hit is capped by bossDamageCapRatio and absorbed by hex shield first
  const shieldBefore = d4Boss.demonShieldHp;
  d4.damageEnemy(d4Boss, 999999, '#fff', false, false, false, false);
  assert.ok(d4Boss.demonShieldHp < shieldBefore, 'Hex shield must absorb damage');
  assert.equal(d4Boss.hp, d4Boss.maxHp, 'Capped damage absorbed by hex shield should not one-shot boss HP');

  // Shattering hex shield emits demonShards
  d4Boss.demonShieldHp = 20;
  d4.demonShards = [];
  d4.damageEnemy(d4Boss, 500, '#fff', false, false, true, true);
  assert.equal(d4Boss.demonShieldHp, 0);
  assert.ok(d4.demonShards.length > 0, 'Breaking hex shield must spawn crystal demonShards');

  // Dropping legacy fortress Demon boss <= 50% HP triggers Phase 2 Enrage with shield refresh and escorts
  const enemiesBeforeEnrage = d4.enemies.length;
  d4Boss.hp = Math.round(d4Boss.maxHp * 0.52);
  d4.damageEnemy(d4Boss, Math.round(d4Boss.maxHp * 0.1), '#fff', false, false, true, true);
  assert.equal(d4Boss.enraged, true, 'Demon boss must enter Phase 2 Enrage at <= 50% HP');
  assert.ok(d4Boss.demonShieldHp > 0, 'Phase 2 Enrage must refresh a fresh hex shield');
  assert.ok(d4.enemies.length > enemiesBeforeEnrage, 'Phase 2 Enrage must summon rally escorts');

  // Demon Fortress Boss Barrier reduces direct siege damage by 70% while boss is alive
  const savedEnemyDef = d4.enemyBaseDef;
  d4.enemyBaseDef = 0;
  const baseBefore = d4.enemyBaseHp;
  d4.damageEnemyBase(1000, false);
  assert.equal(baseBefore - d4.enemyBaseHp, 300, 'Demon Fortress barrier must cut damage to 30% while Demon Boss lives');
  d4.enemyBaseDef = savedEnemyDef;

  // Demon Stage 5 (Boss Duel) attack VFX: boss -> demon_breath, artillery -> demon_meteor -> enemyFireZones, ufo -> demon_plasma_ring, tank -> magma_fissure, runner -> demon_claw
  const d5 = new BattleEngine(DEMON_STAGES[4], save, createStubRenderer(), callbacks);
  d5.running = true;
  const boss = d5.getDuelPrimaryBoss();
  assert.ok(boss && boss.isDuelPrimaryBoss, 'Demon Stage 5 must spawn primary Duel Boss immediately');
  boss.x = 680;
  const shieldCard = d5.cards.find((c) => c.def.id === 'shield');
  d5.spawnAlly(shieldCard);
  const ally = d5.allies[0];
  ally.x = 560;

  d5.beams = [];
  d5.performEnemyAttack(boss, ally, 320, 145);
  assert.ok(d5.beams.some((b) => b.kind === 'demon_breath'), 'Demon Dragon Emperor must fire demon_breath beam');

  const art = d5.spawnEnemy('artillery');
  d5.projectiles = [];
  d5.performEnemyAttack(art, ally, 320, 145);
  const meteor = d5.projectiles.find((p) => p.kind === 'demon_meteor');
  assert.ok(meteor, 'Demon artillery must fire demon_meteor');
  d5.enemyFireZones = [];
  d5.resolveProjectileImpact(meteor);
  assert.ok(d5.enemyFireZones.length > 0, 'demon_meteor impact must leave a molten enemyFireZone');

  const ufo = d5.spawnEnemy('ufo');
  d5.projectiles = [];
  d5.performEnemyAttack(ufo, ally, 320, 145);
  assert.ok(d5.projectiles.some((p) => p.kind === 'demon_plasma_ring'), 'Demon UFO must fire demon_plasma_ring');

  const tank = d5.spawnEnemy('tank');
  d5.slashes = [];
  d5.performEnemyAttack(tank, ally, 320, 145);
  assert.ok(d5.slashes.some((s) => s.kind === 'magma_fissure'), 'Demon tank must emit magma_fissure');

  const runner = d5.spawnEnemy('runner');
  d5.slashes = [];
  d5.performEnemyAttack(runner, ally, 320, 145);
  assert.ok(d5.slashes.some((s) => s.kind === 'demon_claw'), 'Demon runner must emit demon_claw');

  // Shock affix retaliation pulse after 5 hits & Flame affix death nova
  const shockMob = d5.spawnEnemy('tank');
  shockMob.demonAffix = 'shock';
  shockMob.demonShieldHp = 0;
  shockMob.x = 580;
  ally.hp = ally.maxHp;
  d5.chainArcs = [];
  for (let i = 0; i < 5; i++) d5.damageEnemy(shockMob, 10);
  assert.ok(d5.chainArcs.length > 0, 'Shock affix must fire electric retaliation chainArcs every 5 hits');

  const flameMob = d5.spawnEnemy('cube');
  flameMob.demonAffix = 'flame';
  flameMob.demonShieldHp = 0;
  flameMob.x = 570;
  ally.x = 560;
  ally.shieldHp = 0;
  ally.invulnTimer = 0;
  const allyHpBeforeNova = ally.hp;
  d5.damageEnemy(flameMob, flameMob.maxHp + 50);
  assert.ok(ally.hp < allyHpBeforeNova, 'Flame affix death nova must damage nearby ground allies');

  // 2. Demon Stage 1 doubleBoss spawns 2 bosses on trigger (respects 3% single-hit Demon Fortress cap)
  const d1 = new BattleEngine(DEMON_STAGES[0], save, createStubRenderer(), callbacks);
  d1.running = true;
  d1.enemies = [];
  d1.enemyBaseHp = Math.round(d1.enemyBaseMaxHp * 0.73);
  d1.damageEnemyBase(900, false);
  const spawnedBosses = d1.enemies.filter((e) => e.isBoss);
  assert.equal(spawnedBosses.length, 2, 'Demon Stage 1 doubleBoss must spawn 2 bosses');

  // 3. Maxed Diablo AFK (0 typing) must still lose Demon Stage 1 cleanly
  const afkRes = createStubCallbacks();
  const afkSim = new BattleEngine(DEMON_STAGES[0], save, createStubRenderer(), afkRes.callbacks);
  afkSim.running = true;
  for (let step = 0; step < 1200 && !afkRes.events.end; step++) {
    afkSim.update(0.05);
  }
  assert.ok(afkRes.events.end, 'AFK run on Demon Stage 1 must end');
  assert.equal(afkRes.events.end.victory, false, 'Maxed Diablo 0-typing AFK must lose Demon Stage 1');
});

test('Anti-mash weapon overheat: slow beginner typos never jam, rapid mashing locks barrel and blocks lucky hits until cool', () => {
  const save = createDefaultSave();
  save.talentRanks.c1 = 3; // Even maxed Miss Shield cannot bypass overheat!
  save.settings.lang = 'en';
  save.settings.difficulty = 'starter';
  const res = createStubCallbacks();
  const engine = new BattleEngine(STAGES[0], save, createStubRenderer(), res.callbacks);
  engine.running = true;

  const enemy = engine.spawnEnemy('cube', 1, false);
  engine.syncTargetPrompts();
  const validCode = enemy.prompt.keys[0].code;
  const pickWrongCode = () => {
    const used = engine.getUsedFirstCodes();
    for (const c of ['KeyZ', 'KeyQ', 'KeyX', 'KeyJ', 'KeyK', 'KeyV', 'KeyB']) {
      if (!used.has(c)) return c;
    }
    return 'Digit1';
  };

  // 1. Slow beginner typos (1.2s apart) must NOT overheat
  engine.handleKeyCode(pickWrongCode());
  assert.equal(engine.overheatTimer, 0, 'Single typo must not overheat');
  engine.update(1.2);
  engine.handleKeyCode(pickWrongCode());
  assert.equal(engine.overheatTimer, 0, 'Second slow typo (1.2s later) must not overheat');
  engine.update(1.2);
  engine.handleKeyCode(pickWrongCode());
  assert.equal(engine.overheatTimer, 0, 'Slow beginner mistakes must never trigger overheat jam');

  // Let cool down completely
  engine.update(3.0);
  assert.equal(engine.overheatHeat, 0);

  // 2. Rapid blind mashing (3 wrong keys within 0.3s) triggers overheat jam even with c1 rank 3
  engine.combo = 5;
  engine.handleKeyCode(pickWrongCode());
  engine.update(0.1);
  engine.handleKeyCode(pickWrongCode());
  assert.equal(engine.overheatTimer, 0, 'Accidental double-tap should stay below jam threshold');
  engine.update(0.1);
  engine.handleKeyCode(pickWrongCode());
  assert.ok(engine.overheatTimer >= 1.9, '3rd rapid miss must trigger 2.0s overheat jam');
  assert.equal(engine.combo, 0, 'Overheat jam must reset combo even with c1 Miss Shield');
  assert.equal(engine.enlargeHint, true, 'Overheat jam must enlarge target hint');

  // 3. During overheat, even pressing the exact valid target key is blocked AND extends lock
  const hitsBefore = engine.hits;
  const energyBefore = engine.energy;
  const enemyHpBefore = enemy.hp;
  const lockBefore = engine.overheatTimer;
  engine.handleKeyCode(validCode);
  assert.equal(engine.hits, hitsBefore, 'Typing hits must be blocked while overheated');
  assert.equal(engine.energy, energyBefore, 'Energy must not be awarded while overheated');
  assert.equal(enemy.hp, enemyHpBefore, 'Enemy must not take sniper damage while overheated');
  assert.ok(engine.overheatTimer > lockBefore, 'Mashing during overheat must extend cooldown timer');

  // Spamming more keys caps lockout at 3.5s
  for (let i = 0; i < 10; i++) engine.handleKeyCode(pickWrongCode());
  assert.ok(engine.overheatTimer <= 3.51, 'Overheat extension must respect 3.5s cap');

  // 4. Stopping hands lets barrel cool completely and restores normal typing immediately
  for (let i = 0; i < 80; i++) engine.update(0.05); // 4.0s
  assert.equal(engine.overheatTimer, 0, 'Barrel must finish cooling once player stops mashing');
  assert.equal(engine.overheatHeat, 0, 'Heat gauge resets cleanly after cooldown');
  const nextValid = enemy.prompt?.keys[enemy.prompt.progress]?.code || engine.enemyBasePrompt?.keys[0]?.code;
  engine.handleKeyCode(nextValid);
  assert.equal(engine.hits, hitsBefore + 1, 'Normal typing resumes immediately after cooling down');
});

test('Sonic Falcon aerial striker fires sky_feather dive-bombs and Crimson Bat drops crimson_bomb projectiles', () => {
  const save = createDefaultSave();
  save.unlockedUnits = ['shield', 'beam', 'falcon'];
  save.deck = ['shield', 'beam', 'falcon'];
  save.unitLevels.falcon = 5;
  const engine = new BattleEngine(STAGES[2], save, createStubRenderer(), createStubCallbacks().callbacks);
  engine.energy = 500;
  engine.reactorTimer = 10;

  const falconIdx = engine.cards.findIndex((c) => c.def.id === 'falcon');
  assert.ok(falconIdx >= 0, 'Falcon card must be present in deck');
  assert.equal(engine.deployCard(falconIdx), true);
  const falcon = engine.allies.find((u) => u.typeId === 'falcon');
  assert.ok(falcon && falcon.flying, 'Sonic Falcon must spawn as a flying ally');

  engine.spawnEnemy('bat');
  const bat = engine.enemies.find((e) => e.typeId === 'bat');
  assert.ok(bat && bat.flying, 'Crimson Bat must spawn as a flying enemy');

  // Position in range and trigger Falcon dive-bomb + Bat bomb drop
  falcon.x = 300;
  falcon.diveCd = 0;
  bat.x = 440;
  engine.performAllyAttack(falcon, bat, 330, 145);
  assert.ok(
    engine.projectiles.some((p) => p.kind === 'sky_feather' && p.aoe),
    'Sonic Falcon dive-bomb must launch AoE sky_feather projectiles'
  );
  assert.ok(falcon.diveAnim > 0, 'Sonic Falcon dive-bomb must trigger dive animation');

  engine.performEnemyAttack(bat, falcon, 330, 145);
  assert.ok(
    engine.projectiles.some((p) => p.kind === 'crimson_bomb' && p.aoe),
    'Crimson Bat must launch AoE crimson_bomb projectiles'
  );
});


import { TRAINING_MODES } from '../../src/data/gameData.js';

test('v4.4 touch-typing upgrades: blind+word boosts rewards, Fever triggers at 10 blind combo, pierce cannon deals %HP to Demon Boss, and Sprint/Endless modes work cleanly', () => {
  // 1. Reward multiplier: word + blind beats starter + guide significantly
  const guideSave = createDefaultSave();
  guideSave.settings.difficulty = 'starter';
  guideSave.settings.kbMode = 'guide';
  const gCb = createStubCallbacks();
  const gEng = new BattleEngine(STAGES[0], guideSave, createStubRenderer(), gCb.callbacks);
  gEng.running = true;
  gEng.finishBattle(true);

  const blindSave = createDefaultSave();
  blindSave.settings.difficulty = 'word';
  blindSave.settings.kbMode = 'blind';
  const bCb = createStubCallbacks();
  const bEng = new BattleEngine(STAGES[0], blindSave, createStubRenderer(), bCb.callbacks);
  bEng.running = true;
  bEng.finishBattle(true);

  assert.ok(
    bCb.events.end.goldReward >= Math.round(gCb.events.end.goldReward * 1.55),
    `Word+Blind gold (${bCb.events.end.goldReward}) must significantly exceed Starter+Guide (${gCb.events.end.goldReward})`
  );

  // 2. Fever Mode triggers at 10 combo in blind mode and grants bonus gold
  const fEng = new BattleEngine(STAGES[0], blindSave, createStubRenderer(), createStubCallbacks().callbacks);
  fEng.running = true;
  fEng.enemies = [];
  for (let i = 0; i < 12; i++) {
    fEng.syncTargetPrompts();
    const p = fEng.getLockedPrompt() || fEng.enemyBasePrompt;
    const code = p.keys[p.progress].code;
    fEng.handleKeyCode(code, { fromVirtual: false });
  }
  assert.ok(fEng.feverTimer > 0, 'Blind mode must activate Fever Mode at 10 combo');
  assert.ok(fEng.feverBonusGold > 0, 'Fever Mode must accumulate bonus gold on hits');

  // 3. Pierce cannon deals meaningful % maxHP damage to Demon 5 Boss
  const pSave = createDefaultSave();
  pSave.selectedTurret = 'pierce';
  pSave.turretLevels.pierce = 5;
  const pEng = new BattleEngine(DEMON_STAGES[4], pSave, createStubRenderer(), createStubCallbacks().callbacks);
  pEng.running = true;
  const boss = pEng.spawnEnemy('boss', DEMON_STAGES[4].bossScaleBoost, true);
  boss.demonShieldHp = 0;
  boss.x = 600;
  const hpBefore = boss.hp;
  pEng.cannonCharge = pEng.turretDef.chargeTime;
  assert.equal(pEng.fireBaseCannon(), true);
  pEng.update(1.5);
  assert.ok(hpBefore - boss.hp >= 400, `Upgraded pierce cannon must deal substantial damage to Demon boss, dealt ${hpBefore - boss.hp}`);

  // 4. 60s Sprint finishes cleanly at 0s without failing on base hits
  const sCb = createStubCallbacks();
  const sEng = new BattleEngine(TRAINING_MODES[0], createDefaultSave(), createStubRenderer(), sCb.callbacks);
  sEng.running = true;
  sEng.damagePlayerBase(99999);
  assert.equal(sCb.events.end, null, '60s Sprint must never end in defeat before timer expires');
  sEng.update(61);
  assert.ok(sCb.events.end && sCb.events.end.victory === true, '60s Sprint must finish cleanly when 60s elapse');

  // 5. Endless Survival escalates waves every 10 kills
  const eEng = new BattleEngine(TRAINING_MODES[1], createDefaultSave(), createStubRenderer(), createStubCallbacks().callbacks);
  eEng.running = true;
  eEng.kills = 10;
  eEng.update(0.1);
  assert.equal(eEng.endlessWave, 2, 'Endless mode must advance to Wave 2 at 10 kills');
});

test('1-star starter difficulty reduces both keystroke EXP and victory bonus EXP compared to 2-star combo', () => {
  const runTenHitsAndWin = (difficulty) => {
    const save = createDefaultSave();
    save.settings.difficulty = difficulty;
    save.settings.kbMode = 'guide';
    const cb = createStubCallbacks();
    const eng = new BattleEngine(STAGES[0], save, createStubRenderer(), cb.callbacks);
    eng.running = true;
    eng.enemies = [];
    for (let i = 0; i < 10; i++) {
      eng.syncTargetPrompts();
      const p = eng.getLockedPrompt() || eng.enemyBasePrompt;
      const code = p.keys[p.progress].code;
      eng.handleKeyCode(code, { fromVirtual: false });
    }
    const keyExp = eng.earnedExp;
    eng.finishBattle(true);
    return {
      keyExp,
      bonusExp: cb.events.end.bonusExp,
      totalExp: cb.events.end.earnedExp,
      rewardMult: cb.events.end.rewardMult,
    };
  };

  const oneStar = runTenHitsAndWin('starter');
  const twoStar = runTenHitsAndWin('combo');
  assert.equal(oneStar.keyExp, 5, '1-star starter must award 0.5 EXP per keystroke (5 for 10 hits)');
  assert.equal(twoStar.keyExp, 10, '2-star combo must award 1.0 EXP per keystroke (10 for 10 hits)');
  assert.ok(oneStar.bonusExp < twoStar.bonusExp, `1-star bonusExp (${oneStar.bonusExp}) must be lower than 2-star (${twoStar.bonusExp})`);
  assert.equal(oneStar.bonusExp, Math.round((20 + 8) * 0.5), '1-star Stage 1 bonusExp must use 0.5x multiplier');
  assert.equal(oneStar.rewardMult, 1.0, '1-star gold skill multiplier remains 1.0x');
});

test('v4.7 economy calibration: accuracy tiers, repeat decay + star-up bonus, anti-cheese kbMode, zero-hit defeat, and Endless cap + boss scaling', () => {
  const highSave = createDefaultSave();
  highSave.settings.difficulty = 'word';
  highSave.settings.kbMode = 'blind';

  const runFinish = (save, stage, { hits, misses, victory = true, midKbMode = null, endlessWave = 1, kills = 0 }) => {
    const cb = createStubCallbacks();
    const eng = new BattleEngine(stage, save, createStubRenderer(), cb.callbacks);
    eng.running = true;
    eng.hits = hits;
    eng.misses = misses;
    eng.kills = kills;
    eng.endlessWave = endlessWave;
    if (midKbMode) {
      eng.setKbMode(midKbMode);
      eng.setKbMode('blind'); // Attempt last-second switch back to blind
    }
    eng.finishBattle(victory);
    return cb.events.end;
  };

  // 1. Accuracy tiers: 98% > 75% > 50%
  const r98 = runFinish(highSave, DEMON_STAGES[4], { hits: 98, misses: 2 });
  const r50 = runFinish(highSave, DEMON_STAGES[4], { hits: 50, misses: 50 });
  assert.equal(r98.accMult, 1.15);
  assert.equal(r50.accMult, 0.45);
  assert.ok(r50.goldReward < r98.goldReward * 0.45, '50% accuracy must be heavily penalized vs 98%');

  // 2. Last-second blind toggle is blocked by worstKbModeUsed
  const rCheese = runFinish(highSave, DEMON_STAGES[4], { hits: 90, misses: 10, midKbMode: 'guide' });
  assert.equal(rCheese.kbMode, 'guide');
  assert.equal(rCheese.kbBonus, 0);
  assert.equal(rCheese.rewardMult, 1.4, 'Opening guide mid-battle must lock out blind bonus');

  // 3. Repeat clear applies 0.55x decay; improving star rating grants one-time star-up bonus
  const repeatSave = createDefaultSave();
  repeatSave.demonStageStars[5] = 3;
  const rFirst = runFinish(createDefaultSave(), DEMON_STAGES[4], { hits: 90, misses: 10 });
  const rRepeat = runFinish(repeatSave, DEMON_STAGES[4], { hits: 90, misses: 10 });
  assert.equal(rRepeat.repeatMult, 0.55);
  assert.ok(rRepeat.goldReward < rFirst.goldReward * 0.6);

  const starUpSave = createDefaultSave();
  starUpSave.demonStageStars[5] = 1;
  const rStarUp = runFinish(starUpSave, DEMON_STAGES[4], { hits: 90, misses: 10 });
  assert.ok(rStarUp.extraStarGold > 0, 'Improving star count on repeat must grant one-time star-up gold');

  // 4. 0-hit AFK defeat yields 0 gold (blocks E5 suicide farming)
  const rAfk = runFinish(highSave, DEMON_STAGES[4], { hits: 0, misses: 0, victory: false });
  assert.equal(rAfk.goldReward, 0, '0-hit defeat must yield 0 gold');

  // 5. Endless mode caps rawBaseGold at 420 even at Wave 80, and scales endless boss HP with wave
  const rEnd80 = runFinish(highSave, TRAINING_MODES[1], { hits: 200, misses: 2, victory: false, endlessWave: 80, kills: 800 });
  assert.equal(rEnd80.rawBaseGold, 420, 'Endless rawBaseGold must hard-cap at 420');
  assert.ok(rEnd80.goldReward <= 900, `Endless W80 gold (${rEnd80.goldReward}) must stay bounded`);

  const bossEng = new BattleEngine(TRAINING_MODES[1], highSave, createStubRenderer(), createStubCallbacks().callbacks);
  bossEng.endlessWave = 9;
  const bossW9 = bossEng.spawnEnemy('boss', 1.25, true);
  bossEng.endlessWave = 18;
  const bossW18 = bossEng.spawnEnemy('boss', 1.25, true);
  assert.ok(bossW18.maxHp > bossW9.maxHp * 2, 'Endless boss HP must scale strongly with higher waves');
});

test('cannon cut-in talent branch routing, tie-breaking, and 0.5s freeze without breaking typing combo', () => {
  // 1. Dominant talent branch selection & tie-breaking
  assert.equal(getDominantTalentBranch(null), 'default');
  assert.equal(getDominantTalentBranch(createDefaultSave()), 'default');

  const assaultSave = createDefaultSave();
  assaultSave.talentRanks = { a1: 2, a2: 1, b1: 1 };
  assert.equal(getDominantTalentBranch(assaultSave), 'assault');

  const ironwallSave = createDefaultSave();
  ironwallSave.selectedTurret = 'knockback';
  ironwallSave.talentRanks = { b1: 2, b2: 2, c1: 1 };
  assert.equal(getDominantTalentBranch(ironwallSave), 'ironwall');

  const navigatorSave = createDefaultSave();
  navigatorSave.talentRanks = { c1: 3, a1: 1 };
  assert.equal(getDominantTalentBranch(navigatorSave), 'navigator');

  // Tie-break #1: Keystone wins among tied branches
  const keystoneTie = createDefaultSave();
  keystoneTie.talentRanks = { a1: 3, a2: 1, c1: 3, c4: 1 };
  assert.equal(getDominantTalentBranch(keystoneTie), 'navigator', 'Keystone branch must break branch-point ties');

  // Tie-break #2: Stat points (atk/def/eco) break ties when no keystone is in tied branches
  const statTie = createDefaultSave();
  statTie.talentRanks = { a1: 2, b1: 2 };
  statTie.statPointsSpent = { atk: 1, def: 6, spd: 0, eco: 0 };
  assert.equal(getDominantTalentBranch(statTie), 'ironwall', 'Matching stat points must break branch ties');

  // 2. All 4 branches x 4 turrets yield 16 unique titles with 1.5s duration
  const seenTitles = new Set();
  for (const branch of Object.keys(CANNON_CUTIN_META)) {
    for (const turret of BASE_TURRETS) {
      const cfg = getCannonCutinConfig(turret.id, branch);
      assert.equal(cfg.branch, branch);
      assert.equal(cfg.turretId, turret.id);
      assert.equal(cfg.duration, CANNON_CUTIN_DURATION);
      assert.equal(cfg.duration, 1.5);
      assert.ok(cfg.title.length >= 4 && cfg.title.length <= 8, `Unexpected title length: ${cfg.title}`);
      seenTitles.add(cfg.title);
    }
  }
  assert.equal(seenTitles.size, 16, 'All 4 talent branches x 4 turrets must have unique callout titles');

  // 3. Classic battle: 1.5s full freeze, ignores mistypes without breaking combo, seamlessly impacts after 1.5s
  const save = createDefaultSave();
  save.talentRanks = { a1: 3, a2: 2 };
  save.selectedTurret = 'pierce';
  const engine = new BattleEngine(STAGES[0], save, createStubRenderer(), createStubCallbacks().callbacks);
  engine.running = true;
  engine.combo = 7;
  engine.feverTimer = 4.0;
  const mob = engine.spawnEnemy('tank');
  mob.x = 520;
  const mobHpBefore = mob.hp;
  const timeBefore = engine.time;

  engine.cannonCharge = engine.turretDef.chargeTime;
  assert.equal(engine.fireBaseCannon(), true);
  assert.ok(engine.cannonCutin, 'Firing cannon must enter cut-in state');
  assert.equal(engine.cannonCutin.branch, 'assault');
  assert.equal(engine.cannonCutin.title, '焚天滅星砲！');
  assert.equal(engine.cannonCutin.duration, 1.5);
  assert.equal(engine.cannonCharge, 0);

  // Double-fire during active cut-in is blocked
  engine.cannonCharge = engine.turretDef.chargeTime;
  assert.equal(engine.fireBaseCannon(), false, 'Must not re-trigger cut-in while one is already playing');

  // Mid-cut-in (0.75s): world time, enemy position, fever timer frozen; wrong keys ignored without combo loss
  engine.update(0.75);
  assert.equal(engine.time, timeBefore, 'Battle clock must stay frozen during cut-in');
  assert.equal(mob.x, 520, 'Enemy position must stay frozen during cut-in');
  assert.equal(mob.hp, mobHpBefore, 'Cannon damage must wait until cut-in finishes');
  assert.equal(engine.feverTimer, 4.0, 'Fever timer must stay frozen during cut-in');

  engine.handleKeyCode('KeyZ', { fromVirtual: false });
  engine.handleKeyCode('KeyQ', { fromVirtual: false });
  assert.equal(engine.combo, 7, 'Keystrokes during 1.5s cut-in must not break combo');
  assert.equal(engine.misses, 0, 'Keystrokes during 1.5s cut-in must not count as misses');
  assert.equal(engine.overheatHeat, 0, 'Keystrokes during 1.5s cut-in must not add overheat');

  // Remaining 0.75s completes cut-in and immediately fires beam impact
  engine.update(0.75);
  assert.equal(engine.cannonCutin, null, 'Cut-in must clear after 1.5s');
  assert.ok(mob.hp < mobHpBefore, 'Cannon impact must damage enemies seamlessly when cut-in ends');
  assert.ok(
    engine.floatingTexts.some((ft) => ft.text.includes('焚天滅星砲！')),
    'Impact callout must use dominant talent title'
  );

  // 4. Disabling cannonCutin in settings fires immediately without freeze animation
  const noAnimSave = createDefaultSave();
  noAnimSave.settings.cannonCutin = false;
  noAnimSave.talentRanks = { a1: 3 };
  noAnimSave.selectedTurret = 'pierce';
  const noAnimEng = new BattleEngine(STAGES[0], noAnimSave, createStubRenderer(), createStubCallbacks().callbacks);
  noAnimEng.running = true;
  const noAnimMob = noAnimEng.spawnEnemy('tank');
  const noAnimHp0 = noAnimMob.hp;
  noAnimEng.cannonCharge = noAnimEng.turretDef.chargeTime;
  assert.equal(noAnimEng.fireBaseCannon(), true);
  assert.equal(noAnimEng.cannonCutin, null, 'Disabled cannonCutin setting must skip freeze animation');
  assert.ok(noAnimMob.hp < noAnimHp0, 'Disabled cannonCutin setting must apply cannon impact immediately');

  // 5. Stopping battle mid-cut-in cancels cut-in cleanly and prevents delayed impact
  const stopEng = new BattleEngine(STAGES[0], ironwallSave, createStubRenderer(), createStubCallbacks().callbacks);
  stopEng.running = true;
  const target = stopEng.spawnEnemy('tank');
  target.x = 500;
  const targetHp = target.hp;
  stopEng.cannonCharge = stopEng.turretDef.chargeTime;
  assert.equal(stopEng.fireBaseCannon(), true);
  assert.equal(stopEng.cannonCutin.branch, 'ironwall');
  stopEng.stop();
  assert.equal(stopEng.cannonCutin, null, 'stop() must clear active cut-in');
  stopEng.update(1.5);
  assert.equal(target.hp, targetHp, 'Stopped battle must never apply delayed cannon impact');
});

test('burn cannon requires separate gold purchase and deals full-field hit + 5s burn DoT + fire zones', () => {
  const save = createDefaultSave();
  for (let s = 1; s <= 5; s++) syncStageUnlocks(save, s);
  assert.equal(save.unlockedTurrets.includes('burn'), false, 'Clearing stages 1..5 must NOT unlock burn turret for free');

  const burnDef = BASE_TURRETS.find((t) => t.id === 'burn');
  save.gold = burnDef.unlockGold - 1;
  assert.equal(unlockTurretWithGold(save, burnDef), false, 'Insufficient gold must block buying burn turret');
  save.gold = burnDef.unlockGold;
  assert.equal(unlockTurretWithGold(save, burnDef), true, 'Sufficient gold must unlock burn turret');
  assert.ok(save.unlockedTurrets.includes('burn'));

  save.selectedTurret = 'burn';
  save.talentRanks = { a1: 2 };
  const engine = new BattleEngine(STAGES[0], save, createStubRenderer(), createStubCallbacks().callbacks);
  engine.running = true;
  engine.cannonDodgeRng = () => 0.99; // Deterministic hit on airMob to verify burn DoT
  const groundMob = engine.spawnEnemy('tank');
  groundMob.x = 560;
  const airMob = engine.spawnEnemy('ufo');
  airMob.x = 640;
  const gHp0 = groundMob.hp;
  const aHp0 = airMob.hp;

  engine.cannonCharge = engine.turretDef.chargeTime;
  assert.equal(engine.fireBaseCannon(), true);
  assert.equal(engine.cannonCutin.title, '赤獄烈焰砲！');
  engine.update(1.5);

  assert.ok(engine.beams.some((b) => b.kind === 'burn_cannon'), 'Burn cannon must emit burn_cannon beam');
  assert.ok(engine.fireZones.length >= 3, 'Burn cannon must leave ground fire zones');
  assert.ok(groundMob.hp < gHp0 && airMob.hp < aHp0, 'Burn cannon must immediately damage both ground and air enemies');
  assert.ok(groundMob.burnTimer >= 4.9 && airMob.burnTimer >= 4.9, 'Burn cannon must apply 5s burn DoT to all enemies');

  const gHpAfterImpact = groundMob.hp;
  const aHpAfterImpact = airMob.hp;
  for (let i = 0; i < 12; i++) engine.update(0.1); // 1.2s elapsed -> at least 2 burn ticks
  assert.ok(groundMob.hp < gHpAfterImpact, 'Ground enemy must take ongoing burn DoT');
  assert.ok(airMob.hp < aHpAfterImpact, 'Air enemy must also take ongoing burn DoT');

  // Freeze cannon emits freeze_cannon crystal beam
  const fSave = createDefaultSave();
  fSave.unlockedTurrets.push('freeze');
  fSave.selectedTurret = 'freeze';
  const fEng = new BattleEngine(STAGES[0], fSave, createStubRenderer(), createStubCallbacks().callbacks);
  fEng.running = true;
  const fMob = fEng.spawnEnemy('tank');
  fEng.cannonCharge = fEng.turretDef.chargeTime;
  fEng.fireBaseCannon();
  fEng.update(1.5);
  assert.ok(fEng.beams.some((b) => b.kind === 'freeze_cannon'), 'Freeze cannon must emit freeze_cannon crystal beam');
  assert.ok(fMob.freezeTimer >= 4.0, 'Freeze cannon must freeze enemy for at least 4s');
});

test('enemy fortress cannons fire 8 stage-themed attack shapes, distinct effects, and non-blocking banner cut-ins', () => {
  // 1. Stage 1 (meadow) -> Gale Wave: 3 sweeping wind blades + strong knockback + enemy_meadow cut-in
  const galeEng = new BattleEngine(STAGES[0], createDefaultSave(), createStubRenderer(), createStubCallbacks().callbacks);
  galeEng.running = true;
  const galeAlly = galeEng.spawnAlly(galeEng.cards[0]);
  galeAlly.x = 500;
  galeEng.executeEnemyFortressUltimate('normal');
  assert.ok(galeEng.enemyCannonCutin, 'Meadow cannon must trigger non-blocking banner cut-in');
  assert.equal(galeEng.enemyCannonCutin.side, 'enemy');
  assert.equal(galeEng.enemyCannonCutin.cannonId, 'gale');
  assert.equal(galeEng.enemyCannonCutin.cutinKey, 'enemy_meadow');
  assert.ok(galeEng.enemyCannonEffects.some((fx) => fx.kind === 'gale_wave'), 'Meadow must emit gale_wave effect');
  assert.equal(galeEng.beams.length, 0, 'Meadow gale cannon must NOT reuse a flat horizontal laser beam');
  assert.ok(galeAlly.kbTimer > 0 && galeAlly.kbVx < -200, 'Gale wave must strongly push back ally mechas');

  // 2. Stage 2 (canyon) -> Lava Meteor: 4 high-arc meteors + 3 enemyFireZones + ally burnTimer + enemy_canyon cut-in
  const lavaEng = new BattleEngine(STAGES[1], createDefaultSave(), createStubRenderer(), createStubCallbacks().callbacks);
  lavaEng.running = true;
  const ally2 = lavaEng.spawnAlly(lavaEng.cards[0]);
  lavaEng.executeEnemyFortressUltimate('normal');
  assert.equal(lavaEng.enemyCannonCutin.cannonId, 'lava');
  assert.equal(lavaEng.enemyCannonCutin.cutinKey, 'enemy_canyon');
  assert.ok(
    lavaEng.enemyCannonEffects.some((fx) => fx.kind === 'lava_meteor' && fx.meteors.length === 4),
    'Canyon must emit 4 lava_meteor arcs'
  );
  assert.ok(lavaEng.enemyFireZones.length >= 3, 'Lava meteor cannon must leave 3 enemy fire zones');
  assert.ok(ally2.burnTimer >= 3.9, 'Lava meteor cannon must ignite ally mechas');

  // 3. Stage 3 (skybridge) -> Sky Storm: vertical lightning + hail + freeze + shock + non-blocking banner
  const stormSave = createDefaultSave();
  stormSave.deck = ['shield', 'falcon'];
  const stormEng = new BattleEngine(STAGES[2], stormSave, createStubRenderer(), createStubCallbacks().callbacks);
  stormEng.running = true;
  const groundAlly = stormEng.spawnAlly(stormEng.cards[0]);
  const airAlly = stormEng.spawnAlly(stormEng.cards[1]);
  groundAlly.x = 420;
  airAlly.x = 440;
  const xBeforeFreeze = groundAlly.x;
  stormEng.executeEnemyFortressUltimate('normal');

  assert.equal(stormEng.enemyCannonCutin.cannonId, 'storm');
  assert.equal(stormEng.enemyCannonCutin.cutinKey, 'enemy_skybridge');
  assert.ok(stormEng.enemyCannonEffects.some((fx) => fx.kind === 'sky_storm'), 'Skybridge must emit sky_storm effect');
  assert.ok(groundAlly.freezeTimer >= 1.9, 'Sky storm must freeze ally mecha');
  assert.ok(groundAlly.shockTimer >= 3.5, 'Sky storm must apply shock slow/haste debuff');

  // Non-blocking invariant: battle time continues advancing during 1.0s enemy banner cut-in, while frozen ally stays put
  assert.equal(stormEng.enemyCannonCutin.duration, 1.0, 'Enemy cannon cut-in duration must be 1.0s');
  const t0 = stormEng.time;
  stormEng.update(0.3);
  assert.ok(stormEng.time > t0, 'Enemy banner cut-in must NOT freeze battle simulation or player typing');
  assert.equal(groundAlly.x, xBeforeFreeze, 'Frozen ally must not advance while freezeTimer > 0');
  stormEng.update(0.5);
  assert.ok(stormEng.enemyCannonCutin, 'Enemy banner cut-in must still be visible at 0.8s');
  stormEng.update(0.25);
  assert.equal(stormEng.enemyCannonCutin, null, 'Enemy banner cut-in must clear cleanly after 1.0s');

  // 4. Stage 4 (port) -> Naval Barrage: 6 curved tracking missiles + shield halving + defBreakTimer + enemy_port cut-in
  const portEng = new BattleEngine(STAGES[3], createDefaultSave(), createStubRenderer(), createStubCallbacks().callbacks);
  portEng.running = true;
  const tank = portEng.spawnAlly(portEng.cards[0]);
  tank.shieldHp = 100;
  tank.x = 600;
  portEng.executeEnemyFortressUltimate('normal');
  assert.equal(portEng.enemyCannonCutin.cannonId, 'barrage');
  assert.equal(portEng.enemyCannonCutin.cutinKey, 'enemy_port');
  assert.ok(
    portEng.enemyCannonEffects.some((fx) => fx.kind === 'naval_missile' && fx.missiles.length === 6),
    'Port must emit 6 naval_missile tracking arcs'
  );
  assert.ok(tank.shieldHp < 100, 'Naval barrage must shred ally energy shield');
  assert.ok(tank.defBreakTimer >= 3.0, 'Naval barrage must apply defense break to locked frontline targets');

  // 5. Stage 7 (sanctuary) -> Shura Slash Wave + enemy_shura cut-in + burn + 2 fire zones
  const shuraEng = new BattleEngine(STAGES[6], createDefaultSave(), createStubRenderer(), createStubCallbacks().callbacks);
  shuraEng.running = true;
  const shuraAlly = shuraEng.spawnAlly(shuraEng.cards[0]);
  shuraAlly.maxHp = 2000;
  shuraAlly.hp = 2000;
  shuraEng.executeEnemyFortressUltimate('normal');
  assert.equal(shuraEng.enemyCannonCutin.cannonId, 'shura');
  assert.equal(shuraEng.enemyCannonCutin.cutinKey, 'enemy_shura');
  assert.ok(shuraEng.enemyCannonEffects.some((fx) => fx.kind === 'shura_slash_wave'), 'Sanctuary must emit shura_slash_wave');
  assert.ok(shuraAlly.burnTimer >= 3.9 && shuraEng.enemyFireZones.length >= 2, 'Shura cannon must ignite and leave fire zones');

  // 6. Stage 8 (volcano) -> Omega Overload (4 missiles + enemy_omega_cannon mega-beam) + enemy_omega cut-in + defBreak + shock
  const omegaEng = new BattleEngine(STAGES[7], createDefaultSave(), createStubRenderer(), createStubCallbacks().callbacks);
  omegaEng.running = true;
  const omegaAlly = omegaEng.spawnAlly(omegaEng.cards[0]);
  omegaAlly.maxHp = 2000;
  omegaAlly.hp = 2000;
  omegaAlly.shieldHp = 200;
  omegaEng.executeEnemyFortressUltimate('normal');
  assert.equal(omegaEng.enemyCannonCutin.cannonId, 'omega');
  assert.equal(omegaEng.enemyCannonCutin.cutinKey, 'enemy_omega');
  assert.ok(omegaEng.enemyCannonEffects.some((fx) => fx.kind === 'omega_overload'), 'Volcano must emit omega_overload missiles');
  assert.ok(omegaEng.beams.some((b) => b.kind === 'enemy_omega_cannon'), 'Volcano must emit enemy_omega_cannon mega-beam');
  assert.equal(isMegaCannonBeam({ kind: 'enemy_omega_cannon' }), true);
  assert.ok(omegaAlly.shieldHp < 200 && omegaAlly.defBreakTimer >= 2.9 && omegaAlly.shockTimer >= 2.5);

  // 7. Super-Ultimate -> enemy_super_cannon + super_annihilation + enemy_demon cut-in artwork
  const superEng = new BattleEngine(STAGES[4], createDefaultSave(), createStubRenderer(), createStubCallbacks().callbacks);
  superEng.running = true;
  superEng.spawnAlly(superEng.cards[0]);
  superEng.spawnAlly(superEng.cards[1]);
  superEng.executeEnemyFortressUltimate('super');
  assert.ok(superEng.beams.some((b) => b.kind === 'enemy_super_cannon'), 'Super ult must emit enemy_super_cannon');
  assert.ok(superEng.enemyCannonEffects.some((fx) => fx.kind === 'super_annihilation'), 'Super ult must emit super_annihilation');
  assert.equal(superEng.enemyCannonCutin.cutinKey, 'enemy_demon', 'Super ult must use enemy_demon cut-in artwork');

  // 8. Respects settings.cannonCutin === false and stop() cleanup
  const noAnimSave = createDefaultSave();
  noAnimSave.settings.cannonCutin = false;
  const noAnimEng = new BattleEngine(STAGES[0], noAnimSave, createStubRenderer(), createStubCallbacks().callbacks);
  noAnimEng.running = true;
  noAnimEng.spawnAlly(noAnimEng.cards[0]);
  noAnimEng.executeEnemyFortressUltimate('normal');
  assert.equal(noAnimEng.enemyCannonCutin, null, 'Disabled cannonCutin setting must also skip enemy banner cut-in');
  assert.ok(noAnimEng.enemyCannonEffects.some((fx) => fx.kind === 'gale_wave'), 'Meadow must still fire gale_wave');

  superEng.stop();
  assert.equal(superEng.enemyCannonCutin, null, 'stop() must clear active enemy banner cut-in');
  assert.equal(superEng.enemyCannonEffects.length, 0, 'stop() must clear active enemyCannonEffects');

  // 9. Headless Canvas smoke test: render all 8 stage enemy cannon VFX + super across multiple timestamps with zero shadowBlur
  let shadowBlurTouched = false;
  const noop = () => {};
  const mockCtx = {
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    ellipse: noop,
    fillRect: noop,
    fill: noop,
    stroke: noop,
    set shadowBlur(v) {
      if (v > 0) shadowBlurTouched = true;
    },
  };
  const toX = (wx) => 98 + (wx / 1000) * (960 - 196);
  for (let i = 0; i < STAGES.length; i++) {
    const eng = new BattleEngine(STAGES[i], createDefaultSave(), createStubRenderer(), createStubCallbacks().callbacks);
    eng.running = true;
    eng.spawnAlly(eng.cards[0]);
    eng.executeEnemyFortressUltimate('normal');
    assert.ok(eng.enemyCannonEffects.length > 0, `Stage ${i + 1} must spawn enemyCannonEffects`);
    for (const dtStep of [0.12, 0.38, 0.32]) {
      eng.update(dtStep);
      drawEnemyCannonEffects(mockCtx, 960, 320, 145, toX, eng.enemyCannonEffects, eng.time);
    }
  }
  assert.equal(shadowBlurTouched, false, 'drawEnemyCannonEffects must never touch ctx.shadowBlur');
});

test('ultimate base cannons emit >= 80% screen-height mega beams covering both sky and ground', () => {
  const expectedKinds = {
    knockback: 'shock_cannon',
    freeze: 'freeze_cannon',
    burn: 'burn_cannon',
    pierce: 'pierce_cannon',
  };

  for (const [turretId, expectedKind] of Object.entries(expectedKinds)) {
    const save = createDefaultSave();
    save.settings.cannonCutin = false;
    save.unlockedTurrets = ['knockback', 'freeze', 'burn', 'pierce'];
    save.selectedTurret = turretId;
    const renderer = { width: 960, height: 380, groundY: 332, airY: 160, render() {}, resize() {}, destroy() {} };
    const eng = new BattleEngine(STAGES[0], save, renderer, createStubCallbacks().callbacks);
    eng.running = true;
    eng.cannonCharge = eng.turretDef.chargeTime;
    assert.equal(eng.fireBaseCannon(), true, `${turretId} cannon must fire`);

    const mega = eng.beams.find((b) => b.kind === expectedKind);
    assert.ok(mega, `${turretId} must emit ${expectedKind} beam`);
    assert.equal(mega.fullScreenBeam, true, `${turretId} beam must be flagged fullScreenBeam`);
    assert.ok(mega.heightRatio >= 0.8, `${turretId} heightRatio must be >= 0.8 (got ${mega.heightRatio})`);
    assert.ok(mega.width >= renderer.height * 0.8, `${turretId} beam width must be >= 80% of canvas height`);
    assert.equal(isMegaCannonBeam(mega), true);

    // Check coverage across small, standard, and tall canvas heights during full-blast plateau
    for (const H of [280, 380, 460]) {
      const groundY = H - 48;
      const airY = Math.max(108, Math.round(H * 0.42));
      const midBeam = { ...mega, centerY: Math.round(H * 0.48), life: mega.maxLife * 0.65 };
      const geom = getMegaCannonGeometry(960, H, 120, midBeam.centerY, 960, midBeam, 0.25);
      assert.ok(geom.curH >= H * 0.8, `Plateau mega-beam height must be >= 80% of H=${H} (got ${geom.curH})`);
      assert.ok(geom.topY < airY, `Mega-beam top (${geom.topY}) must cover flying enemies at airY=${airY}`);
      assert.ok(geom.bottomY >= groundY - 4, `Mega-beam bottom (${geom.bottomY}) must cover ground enemies at groundY=${groundY}`);
    }
  }

  // Verify drawMegaCannonBeam runs cleanly without shadowBlur on a mock 2D context
  let shadowBlurTouched = false;
  const noop = () => {};
  const mockCtx = {
    save: noop,
    restore: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    ellipse: noop,
    rect: noop,
    fillRect: noop,
    fill: noop,
    stroke: noop,
    set shadowBlur(v) {
      if (v > 0) shadowBlurTouched = true;
    },
  };
  for (const kind of ['shock_cannon', 'freeze_cannon', 'burn_cannon', 'pierce_cannon', 'enemy_super_cannon']) {
    drawMegaCannonBeam(mockCtx, 960, 380, 120, 182, 960, 182, {
      kind,
      width: 319,
      heightRatio: 0.84,
      fullScreenBeam: true,
      life: 0.5,
      maxLife: 0.76,
    }, 0.26);
  }
  assert.equal(shadowBlurTouched, false, 'Mega-cannon beam renderer must never use shadowBlur');
});

test('post-battle mystery chest eligibility blocks defeat and 0-hit AFK training runs', () => {
  const runEnd = (stage, { hits = 0, misses = 0, victory = false, endlessWave = 1, kills = 0 }) => {
    const cb = createStubCallbacks();
    const eng = new BattleEngine(stage, createDefaultSave(), createStubRenderer(), cb.callbacks);
    eng.running = true;
    eng.hits = hits;
    eng.misses = misses;
    eng.kills = kills;
    eng.endlessWave = endlessWave;
    eng.finishBattle(victory);
    return cb.events.end;
  };

  // Standard & Demon defeat never grants chest
  const normalLoss = runEnd(STAGES[0], { hits: 40, victory: false });
  assert.equal(normalLoss.chestEligible, false, 'Standard stage defeat must not be chest-eligible');
  const demonLoss = runEnd(DEMON_STAGES[0], { hits: 60, victory: false });
  assert.equal(demonLoss.chestEligible, false, 'Demon stage defeat must not be chest-eligible');
  const normalWin = runEnd(STAGES[0], { hits: 30, victory: true });
  assert.equal(normalWin.chestEligible, true, 'Standard stage victory must be chest-eligible');

  // 60s Sprint blocks 0-hit AFK gold/exp/chest and unlocks chest at 25+ hits
  const sprintAfk = runEnd(TRAINING_MODES[0], { hits: 0, victory: true });
  assert.equal(sprintAfk.goldReward, 0, '0-hit AFK Sprint must yield 0 gold');
  assert.equal(sprintAfk.bonusExp, 0, '0-hit AFK Sprint must yield 0 bonus exp');
  assert.equal(sprintAfk.chestEligible, false, '0-hit AFK Sprint must not be chest-eligible');

  const sprintPass = runEnd(TRAINING_MODES[0], { hits: 25, victory: true });
  assert.ok(sprintPass.goldReward > 0, 'Qualified Sprint must grant gold');
  assert.equal(sprintPass.chestEligible, true, '25+ hit Sprint must be chest-eligible');

  // Endless blocks 0-hit AFK gold/chest and requires Wave 2+ with real typing
  const endlessAfk = runEnd(TRAINING_MODES[1], { hits: 0, victory: false, endlessWave: 2 });
  assert.equal(endlessAfk.goldReward, 0, '0-hit AFK Endless must yield 0 gold');
  assert.equal(endlessAfk.chestEligible, false, '0-hit AFK Endless must not be chest-eligible');

  const endlessWave1 = runEnd(TRAINING_MODES[1], { hits: 30, victory: false, endlessWave: 1 });
  assert.equal(endlessWave1.chestEligible, false, 'Endless Wave 1 must not be chest-eligible');

  const endlessPass = runEnd(TRAINING_MODES[1], { hits: 15, victory: false, endlessWave: 2, kills: 12 });
  assert.ok(endlessPass.goldReward > 0, 'Qualified Endless run must grant gold');
  assert.equal(endlessPass.chestEligible, true, 'Endless Wave 2+ with 15+ hits must be chest-eligible');
});

test('keystone runes, 20-pt stat milestones, Paragon bonuses, Lv.5/10 turret evolutions, and Demon repeat penalty work properly', () => {
  // 1. Keystone Runes (storm_boss, fortress_heal, overclock_cannon)
  const aSave = createDefaultSave();
  aSave.talentRanks = { a1: 3, a1b: 3, a2: 3, a4: 1 };
  aSave.talents = Object.keys(aSave.talentRanks);
  aSave.keystoneRunes.a4 = 'storm_boss';
  const aEng = new BattleEngine(STAGES[0], aSave, createStubRenderer(), createStubCallbacks().callbacks);
  aEng.running = true;
  const small = aEng.spawnEnemy('cube');
  const big = aEng.spawnEnemy('tank');
  big.x = 700;
  small.x = 500;
  const bigHpBefore = big.hp;
  aEng.triggerLaserStorm();
  assert.ok(big.hp < bigHpBefore && big.armorBreakTimer > 0, 'storm_boss rune must focus highest-HP target and break armor');
  assert.equal(small.hp, small.maxHp, 'storm_boss rune must single-target the strongest enemy instead of AoE');

  const bSave = createDefaultSave();
  bSave.talentRanks = { b1: 3, b1b: 3, b2: 3, b4: 1 };
  bSave.talents = Object.keys(bSave.talentRanks);
  bSave.keystoneRunes.b4 = 'fortress_heal';
  const bEng = new BattleEngine(STAGES[0], bSave, createStubRenderer(), createStubCallbacks().callbacks);
  bEng.running = true;
  bEng.reactorTimer = 5;
  const ally = bEng.spawnAlly(bEng.cards[0]);
  ally.hp = Math.round(ally.maxHp * 0.4);
  const dmgAmt = Math.round(bEng.playerBaseMaxHp * 0.6);
  const expectedPostDmg = bEng.playerBaseMaxHp - dmgAmt;
  bEng.damagePlayerBase(dmgAmt);
  assert.ok(bEng.playerBaseHp > expectedPostDmg, 'fortress_heal rune must immediately heal player base');
  assert.ok(ally.hp > Math.round(ally.maxHp * 0.4), 'fortress_heal rune must heal living allies');

  const cSave = createDefaultSave();
  cSave.unlockedTurrets.push('knockback');
  cSave.selectedTurret = 'knockback';
  cSave.talentRanks = { c1b: 3, c2: 3, c3: 2, c4: 1 };
  cSave.talents = Object.keys(cSave.talentRanks);
  cSave.keystoneRunes.c4 = 'overclock_cannon';
  const cEng = new BattleEngine(STAGES[0], cSave, createStubRenderer(), createStubCallbacks().callbacks);
  cEng.running = true;
  cEng.reactorTimer = 5;
  cEng.cannonCharge = 0;
  cEng.energy = cEng.getMaxEnergy();
  cEng.addEnergy(25);
  assert.ok(cEng.cannonCharge > 0, 'overclock_cannon rune must surge base cannon charge on energy overflow');

  // 2. 20-pt milestones & Paragon scaling
  const pSave = createDefaultSave();
  pSave.unlockedTurrets.push('knockback');
  pSave.selectedTurret = 'knockback';
  pSave.level = 36;
  pSave.statPointsSpent = { atk: 20, spd: 20, def: 20, eco: 20 };
  pSave.paragonPointsSpent = { might: 5, bastion: 5, tempo: 5, fortune: 5 };
  const pEng = new BattleEngine(STAGES[0], pSave, createStubRenderer(), createStubCallbacks().callbacks);
  pEng.running = true;
  assert.ok(pEng.atkM20 && pEng.spdM20 && pEng.defM20 && pEng.ecoM20);
  assert.ok(pEng.paragonAtkMult > 1 && pEng.paragonHpMult > 1 && pEng.paragonTempoMult > 1 && pEng.paragonFortuneMult > 1);
  pEng.energy = 0;
  pEng.cannonCharge = pEng.turretDef.chargeTime;
  pEng.fireBaseCannon();
  pEng.update(1.55);
  assert.ok(pEng.energy >= 100, 'Eco 20-pt milestone must refill energy when firing base cannon');

  // 3. Lv.10 Turret Evolutions (knockback Lv.10 heals base + stuns; burn Lv.10 breaks armor + 4 zones)
  const kbSave = createDefaultSave();
  kbSave.unlockedTurrets.push('knockback');
  kbSave.selectedTurret = 'knockback';
  kbSave.turretLevels.knockback = 10;
  const kbEng = new BattleEngine(STAGES[0], kbSave, createStubRenderer(), createStubCallbacks().callbacks);
  kbEng.running = true;
  kbEng.playerBaseHp = Math.round(kbEng.playerBaseMaxHp * 0.5);
  const eKb = kbEng.spawnEnemy('tank');
  eKb.x = 400;
  kbEng.cannonCharge = kbEng.turretDef.chargeTime;
  kbEng.fireBaseCannon();
  kbEng.update(1.55);
  assert.ok(eKb.freezeTimer >= 1.0, 'Lv.5+ Knockback turret must briefly stun enemies');
  assert.ok(kbEng.playerBaseHp > Math.round(kbEng.playerBaseMaxHp * 0.5), 'Lv.10 Knockback turret must heal player base');

  const burnSave = createDefaultSave();
  burnSave.unlockedTurrets.push('burn');
  burnSave.selectedTurret = 'burn';
  burnSave.turretLevels.burn = 10;
  const burnEng = new BattleEngine(STAGES[0], burnSave, createStubRenderer(), createStubCallbacks().callbacks);
  burnEng.running = true;
  const eBurn = burnEng.spawnEnemy('tank');
  eBurn.x = 500;
  burnEng.cannonCharge = burnEng.turretDef.chargeTime;
  burnEng.fireBaseCannon();
  burnEng.update(1.55);
  assert.ok(burnEng.fireZones.length >= 4, 'Lv.10 Burn turret must blanket 4 fire zones');
  assert.ok(eBurn.armorBreakTimer > 0, 'Lv.10 Burn turret must melt enemy armor');

  // 4. Demon stage repeat clears must apply 0.55x repeatMult using save.demonStageStars
  const demonStage = DEMON_STAGES[0];
  const firstSave = createDefaultSave();
  const firstCb = createStubCallbacks();
  const firstEng = new BattleEngine(demonStage, firstSave, createStubRenderer(), firstCb.callbacks);
  firstEng.running = true;
  firstEng.hits = 60;
  firstEng.finishBattle(true);

  const repeatSave = createDefaultSave();
  repeatSave.demonStageStars[demonStage.demonStageNum] = 3;
  const repeatCb = createStubCallbacks();
  const repeatEng = new BattleEngine(demonStage, repeatSave, createStubRenderer(), repeatCb.callbacks);
  repeatEng.running = true;
  repeatEng.hits = 60;
  repeatEng.finishBattle(true);

  assert.equal(firstCb.events.end.isRepeat, false);
  assert.equal(repeatCb.events.end.isRepeat, true, 'Previously cleared Demon stage must be marked as repeat');
  assert.equal(repeatCb.events.end.repeatMult, 0.55);
  assert.ok(
    repeatCb.events.end.goldReward < firstCb.events.end.goldReward,
    'Repeat Demon stage victory must yield reduced gold compared to first clear'
  );
});

test('balance guardrails: blocks ecoM20 cannon self-loop, caps cannonChargeMult/stunBonus, enforces boss CC resistance + immunity window, knockback heal CD, and Endless high-wave boss scaling', () => {
  // 1. No ecoM20 -> overclock_cannon self-refill loop & hard-capped cannonChargeMult <= 3.4
  const loopSave = createDefaultSave();
  loopSave.unlockedTurrets.push('knockback');
  loopSave.selectedTurret = 'knockback';
  loopSave.level = 50;
  loopSave.statPointsSpent = { atk: 30, spd: 30, def: 30, eco: 40 };
  loopSave.paragonPointsSpent = { might: 5, bastion: 5, tempo: 10, fortune: 0 };
  loopSave.talentRanks = { c1b: 3, c2: 3, c3: 2, c4: 1 };
  loopSave.talents = Object.keys(loopSave.talentRanks);
  loopSave.keystoneRunes.c4 = 'overclock_cannon';
  loopSave.turretLevels.knockback = 10;
  const loopEng = new BattleEngine(STAGES[0], loopSave, createStubRenderer(), createStubCallbacks().callbacks);
  loopEng.running = true;
  loopEng.reactorTimer = 5;
  assert.ok(loopEng.cannonChargeMult <= 2.6, `cannonChargeMult must cap at 2.6, got ${loopEng.cannonChargeMult}`);
  assert.ok(loopEng.stunBonus <= 2.2, `stunBonus must cap at 2.2s, got ${loopEng.stunBonus}`);
  assert.ok(loopEng.spdAspdMult <= 2.6, `spdAspdMult must cap at 2.6, got ${loopEng.spdAspdMult}`);

  loopEng.energy = loopEng.getMaxEnergy();
  loopEng.cannonCharge = loopEng.turretDef.chargeTime;
  loopEng.fireBaseCannon();
  loopEng.update(1.55);
  assert.equal(loopEng.cannonCharge, 0, 'ecoM20 energy refill on cannon fire must NOT self-trigger overclock_cannon charge');

  // 2. Boss CC resistance (<= 3.2s) & post-freeze CC immunity window
  const ccSave = createDefaultSave();
  ccSave.unlockedTurrets.push('freeze');
  ccSave.selectedTurret = 'freeze';
  ccSave.turretLevels.freeze = 10;
  ccSave.statPointsSpent = { atk: 0, spd: 30, def: 0, eco: 0 };
  const ccEng = new BattleEngine(DEMON_STAGES[4], ccSave, createStubRenderer(), createStubCallbacks().callbacks);
  ccEng.running = true;
  const boss = ccEng.spawnEnemy('boss', DEMON_STAGES[4].bossScaleBoost, true);
  boss.x = 600;
  ccEng.cannonCharge = ccEng.turretDef.chargeTime;
  ccEng.fireBaseCannon();
  ccEng.update(1.55);
  assert.ok(boss.freezeTimer > 0 && boss.freezeTimer <= 3.2, `Boss freeze must be resisted to <= 3.2s, got ${boss.freezeTimer}`);

  // Let boss thaw -> gains 5s CC immunity window; immediate second freeze turns into slow instead of full freeze
  for (let i = 0; i < 80 && boss.freezeTimer > 0; i++) ccEng.update(0.05);
  assert.equal(boss.freezeTimer, 0);
  assert.ok(boss.ccImmuneTimer > 4.0, 'Boss must enter post-freeze CC immunity window upon thawing');
  ccEng.cannonCharge = ccEng.turretDef.chargeTime;
  ccEng.fireBaseCannon();
  ccEng.update(1.55);
  assert.equal(boss.freezeTimer, 0, 'Freeze during boss CC immunity window must NOT re-freeze boss');
  assert.ok(boss.slowTimer > 0, 'Blocked freeze during immunity window should downgrade to slow');

  // 3. Knockback Lv.10 base heal has 16s cooldown
  const kbSave = createDefaultSave();
  kbSave.unlockedTurrets.push('knockback');
  kbSave.selectedTurret = 'knockback';
  kbSave.turretLevels.knockback = 10;
  const kbEng = new BattleEngine(STAGES[0], kbSave, createStubRenderer(), createStubCallbacks().callbacks);
  kbEng.running = true;
  kbEng.playerBaseHp = Math.round(kbEng.playerBaseMaxHp * 0.4);
  const hpStart = kbEng.playerBaseHp;
  kbEng.cannonCharge = kbEng.turretDef.chargeTime;
  kbEng.fireBaseCannon();
  kbEng.update(1.55);
  const hpAfterFirst = kbEng.playerBaseHp;
  assert.ok(hpAfterFirst > hpStart, 'First Lv.10 knockback cannon must heal player base');
  assert.ok(kbEng.baseHealCd > 0, 'Lv.10 knockback heal must start cooldown');
  kbEng.cannonCharge = kbEng.turretDef.chargeTime;
  kbEng.fireBaseCannon();
  kbEng.update(1.55);
  assert.equal(kbEng.playerBaseHp, hpAfterFirst, 'Second knockback cannon within 16s cooldown must NOT double-heal base');

  // 4. Endless W20 Boss ATK exceeds mob ATK, carries Demon shield, and respects single-hit burst cap
  const endEng = new BattleEngine(TRAINING_MODES[1], createDefaultSave(), createStubRenderer(), createStubCallbacks().callbacks);
  endEng.running = true;
  endEng.endlessWave = 20;
  const w20Mob = endEng.spawnEnemy('gashadokuro');
  const w20Boss = endEng.spawnEnemy('boss', 1.25, true);
  assert.ok(w20Boss.atk > w20Mob.atk, `Endless W20 Boss ATK (${w20Boss.atk}) must exceed mob ATK (${w20Mob.atk})`);
  assert.ok(w20Boss.demonShieldHp > 0, 'Endless W20 Boss must spawn with a hex shield');
  w20Boss.demonShieldHp = 0;
  const hpBeforeCap = w20Boss.hp;
  endEng.damageEnemy(w20Boss, 999999, '#fff', false, false, false, false);
  assert.ok(hpBeforeCap - w20Boss.hp <= Math.round(w20Boss.maxHp * 0.04), 'Endless W20 Boss must enforce single-hit burst cap');
});

test('elemental/skill immunities block status while still taking direct damage, and flying units dodge cannons with zero-whiff and super-ult rules', () => {
  // 1. Freeze immunity (yukionna), burn immunity (wanyudo), slow immunity (raijin/kamaitachi), knockback immunity (gashadokuro), dual immunity (yokai_gattai)
  const fSave = createDefaultSave();
  fSave.unlockedTurrets.push('freeze');
  fSave.selectedTurret = 'freeze';
  const fEng = new BattleEngine(STAGES[2], fSave, createStubRenderer(), createStubCallbacks().callbacks);
  fEng.running = true;
  fEng.cannonDodgeRng = () => 0.99;
  const yuki = fEng.spawnEnemy('yukionna');
  const yukiHp0 = yuki.hp;
  fEng.cannonCharge = fEng.turretDef.chargeTime;
  fEng.fireBaseCannon();
  fEng.update(1.55);
  assert.equal(yuki.freezeTimer, 0, 'Yukionna must be immune to freeze');
  assert.ok(yuki.hp < yukiHp0, 'Yukionna must still take direct damage from freeze cannon');

  const bSave = createDefaultSave();
  bSave.unlockedTurrets.push('burn');
  bSave.selectedTurret = 'burn';
  const bEng = new BattleEngine(STAGES[3], bSave, createStubRenderer(), createStubCallbacks().callbacks);
  bEng.running = true;
  bEng.cannonDodgeRng = () => 0.99;
  const wanyudo = bEng.spawnEnemy('wanyudo');
  const gattai = bEng.spawnEnemy('yokai_gattai');
  const gasha = bEng.spawnEnemy('gashadokuro');
  const raijin = bEng.spawnEnemy('raijin');
  const wHp0 = wanyudo.hp;
  const gHp0 = gattai.hp;
  bEng.cannonCharge = bEng.turretDef.chargeTime;
  bEng.fireBaseCannon();
  bEng.update(1.55);
  assert.equal(wanyudo.burnTimer, 0, 'Wanyudo must be immune to burn');
  assert.equal(gattai.burnTimer, 0, 'Yokai Gattai must be immune to burn');
  assert.ok(wanyudo.hp < wHp0 && gattai.hp < gHp0, 'Burn-immune yokai must still take direct burn cannon damage');

  bEng.applyKnockback(gasha, 'enemy', 1.5);
  bEng.applyKnockback(gattai, 'enemy', 1.5);
  assert.equal(gasha.kbTimer, 0, 'Gashadokuro must be immune to knockback');
  assert.equal(gattai.kbTimer, 0, 'Yokai Gattai must be immune to knockback');

  bEng.applyEnemySlow(raijin, 3.0);
  assert.equal(raijin.slowTimer, 0, 'Raijin must be immune to slow');

  // 2. Enemy air cannon dodge: rolls dodge vs normal cannon, respects zero-whiff safeguard, no double-dodge, frozen cannot dodge
  const dSave = createDefaultSave();
  dSave.unlockedTurrets.push('freeze');
  dSave.selectedTurret = 'freeze';
  const dEng = new BattleEngine(STAGES[2], dSave, createStubRenderer(), createStubCallbacks().callbacks);
  dEng.running = true;
  dEng.cannonDodgeRng = () => 0.01; // Always roll below dodge rate

  const frontAir = dEng.spawnEnemy('ufo');
  frontAir.x = 420;
  const backAir = dEng.spawnEnemy('bat');
  backAir.x = 640;
  const frontHp0 = frontAir.hp;
  const backHp0 = backAir.hp;
  dEng.cannonCharge = dEng.turretDef.chargeTime;
  dEng.fireBaseCannon();
  dEng.update(1.55);
  assert.ok(frontAir.hp < frontHp0, 'Zero-whiff safeguard must guarantee frontmost enemy gets hit if all roll dodge');
  assert.equal(backAir.hp, backHp0, 'Back air enemy should dodge cannon when rolling below dodge rate');
  assert.equal(backAir.lastCannonDodged, true, 'Dodging air enemy must mark lastCannonDodged');

  // Immediate second cannon must NOT allow backAir to dodge twice in a row
  dEng.cannonCharge = dEng.turretDef.chargeTime;
  dEng.fireBaseCannon();
  dEng.update(1.55);
  assert.ok(backAir.hp < backHp0, 'Air enemy must not dodge two consecutive cannons');

  // Frozen air enemy cannot dodge cannons even with low RNG
  const frozenAir = dEng.spawnEnemy('ufo');
  frozenAir.x = 700;
  frozenAir.freezeTimer = 2.0;
  const fzHp0 = frozenAir.hp;
  dEng.spawnEnemy('cube').x = 400;
  dEng.cannonCharge = dEng.turretDef.chargeTime;
  dEng.fireBaseCannon();
  dEng.update(1.55);
  assert.ok(frozenAir.hp < fzHp0, 'Frozen air enemy must never dodge cannons');

  // 3. Ally air cannon dodge: 35% vs normal enemy fortress cannon, strictly 0% vs Super-Ultimate
  const allySave = createDefaultSave();
  allySave.unlockedUnits.push('falcon', 'funnel');
  allySave.deck = ['shield', 'falcon', 'funnel'];
  const allyEng = new BattleEngine(STAGES[4], allySave, createStubRenderer(), createStubCallbacks().callbacks);
  allyEng.running = true;
  allyEng.cannonDodgeRng = () => 0.01;
  const shield = allyEng.spawnAlly(allyEng.cards.find((c) => c.def.id === 'shield'));
  const falcon = allyEng.spawnAlly(allyEng.cards.find((c) => c.def.id === 'falcon'));
  const funnel = allyEng.spawnAlly(allyEng.cards.find((c) => c.def.id === 'funnel'));
  shield.shieldHp = 0;
  const shieldHp0 = shield.hp;
  const falconHp0 = falcon.hp;
  allyEng.executeEnemyFortressUltimate('normal');
  assert.ok(shield.hp < shieldHp0, 'Ground ally must take normal enemy cannon damage');
  assert.equal(falcon.hp, falconHp0, 'Flying ally must dodge normal enemy fortress cannon on favorable roll');
  assert.equal(falcon.lastCannonDodged, true);

  // Enemy Super-Ultimate is strictly undodgeable (must still leave exactly 1 survivor)
  falcon.lastCannonDodged = false;
  funnel.lastCannonDodged = false;
  allyEng.executeEnemyFortressUltimate('super');
  assert.equal(allyEng.allies.length, 1, 'Enemy Super-Ultimate must remain undodgeable and leave exactly 1 survivor');
});

test('accuracy 75%-84% grants full 1.0x reward and stage preview gold matches first/repeat clears', () => {
  assert.equal(getAccuracyRewardMult(75), 1.0);
  assert.equal(getAccuracyRewardMult(84), 1.0);
  assert.equal(getAccuracyRewardMult(74), 0.72);
  assert.equal(getAccuracyRewardMult(98), 1.15);

  const save = createDefaultSave();
  assert.equal(getStagePreviewGold(save, TRAINING_MODES[0]), null);
  assert.equal(getStagePreviewGold(save, TRAINING_MODES[1]), null);

  const normalStage = STAGES[4];
  const demonStage = DEMON_STAGES[0];
  const firstPreview = getStagePreviewGold(save, normalStage);
  assert.equal(firstPreview, normalStage.rewardGold);

  const cb1 = createStubCallbacks();
  const eng1 = new BattleEngine(normalStage, save, createStubRenderer(), cb1.callbacks);
  eng1.running = true;
  eng1.hits = 75;
  eng1.misses = 25;
  eng1.finishBattle(true);
  assert.equal(cb1.events.end.accMult, 1.0);
  assert.ok(cb1.events.end.goldReward >= firstPreview);

  save.settings.difficulty = 'word';
  save.settings.kbMode = 'blind';
  save.settings.kbCollapsed = true;
  assert.equal(getStagePreviewGold(save, normalStage), Math.round(normalStage.rewardGold * 1.7));

  save.stageStars[normalStage.id] = 3;
  const repeatPreview = getStagePreviewGold(save, normalStage);
  assert.equal(repeatPreview, Math.round(normalStage.rewardGold * 0.55 * 1.7));

  const cb2 = createStubCallbacks();
  const eng2 = new BattleEngine(normalStage, save, createStubRenderer(), cb2.callbacks);
  eng2.running = true;
  eng2.hits = 75;
  eng2.misses = 25;
  eng2.finishBattle(true);
  assert.ok(cb2.events.end.goldReward >= repeatPreview);

  save.demonStageStars[demonStage.demonStageNum] = 2;
  const demonRepeatPreview = getStagePreviewGold(save, demonStage);
  assert.equal(demonRepeatPreview, Math.round(demonStage.rewardGold * 0.55 * 1.7));

  const cb3 = createStubCallbacks();
  const eng3 = new BattleEngine(demonStage, save, createStubRenderer(), cb3.callbacks);
  eng3.running = true;
  eng3.hits = 75;
  eng3.misses = 25;
  eng3.finishBattle(true);
  assert.ok(cb3.events.end.goldReward >= demonRepeatPreview);
});

test('classic training modes scale rawBaseGold by progress tier and paragon fortune scales evenly to +25% at rank 50', () => {
  const runTraining = (save, stage, { hits, endlessWave = 1, kills = 0 }) => {
    const cb = createStubCallbacks();
    const eng = new BattleEngine(stage, save, createStubRenderer(), cb.callbacks);
    eng.running = true;
    eng.hits = hits;
    eng.misses = 0;
    eng.kills = kills;
    eng.endlessWave = endlessWave;
    eng.finishBattle(stage.trainingKind === 'sprint');
    return cb.events.end;
  };

  const normalSave = createDefaultSave();
  const demonSave = createDefaultSave();
  demonSave.stageStars = { 9: 2 };
  const conquestSave = createDefaultSave();
  conquestSave.demonStageStars = { 4: 3 };

  // 0-hit AFK remains 0 G even at conquest tier
  assert.equal(runTraining(conquestSave, TRAINING_MODES[0], { hits: 0 }).goldReward, 0);
  assert.equal(runTraining(conquestSave, TRAINING_MODES[1], { hits: 0, endlessWave: 10 }).goldReward, 0);

  // Sprint 100 hits: base 110 -> 1.0x=110, 1.6x=176, 2.2x=242
  assert.equal(runTraining(normalSave, TRAINING_MODES[0], { hits: 100 }).rawBaseGold, 110);
  assert.equal(runTraining(demonSave, TRAINING_MODES[0], { hits: 100 }).rawBaseGold, 176);
  assert.equal(runTraining(conquestSave, TRAINING_MODES[0], { hits: 100 }).rawBaseGold, 242);

  // Endless W80 caps: 420 -> 672 -> 924
  assert.equal(runTraining(normalSave, TRAINING_MODES[1], { hits: 200, endlessWave: 80, kills: 800 }).rawBaseGold, 420);
  assert.equal(runTraining(demonSave, TRAINING_MODES[1], { hits: 200, endlessWave: 80, kills: 800 }).rawBaseGold, 672);
  assert.equal(runTraining(conquestSave, TRAINING_MODES[1], { hits: 200, endlessWave: 80, kills: 800 }).rawBaseGold, 924);

  // Paragon fortune: +0.5% per rank, rank 25 = 1.125, rank 50 = 1.25 (without conquest bonus)
  const p25 = createDefaultSave();
  p25.level = 55;
  p25.paragonPointsSpent.fortune = 25;
  const eng25 = new BattleEngine(STAGES[0], p25, createStubRenderer(), createStubCallbacks().callbacks);
  assert.equal(eng25.paragonFortuneMult, 1.125);

  const p50 = createDefaultSave();
  p50.level = 80;
  p50.paragonPointsSpent.fortune = 50;
  const eng50 = new BattleEngine(STAGES[0], p50, createStubRenderer(), createStubCallbacks().callbacks);
  assert.equal(eng50.paragonFortuneMult, 1.25);
});

test('P0 balance invariants: monotonic N5-N9 boss & total HP pools, 2.0x positive gold cap, and rebalanced non-conquest achievements', () => {
  const calcPool = (st) => {
    const scale = st.enemyStatScale || 1;
    let waveHp = 0;
    for (const w of st.waves || []) {
      const def = ENEMY_TYPES[w.type];
      waveHp += Math.round(def.hp * scale) * w.count;
    }
    let escortHp = 0;
    for (const et of st.bossEscorts || []) {
      escortHp += Math.round(ENEMY_TYPES[et].hp * scale);
    }
    const bDef = ENEMY_TYPES[st.bossType];
    const bossHp = Math.round(bDef.hp * (st.bossScaleBoost || 1) * (bDef.isBoss ? 1 : 2.6 * scale));
    return { bossHp, totalHp: Math.round(st.enemyBaseHp + waveHp + escortHp + bossHp) };
  };

  for (let i = 5; i < STAGES.length; i++) {
    const prev = calcPool(STAGES[i - 1]);
    const cur = calcPool(STAGES[i]);
    assert.ok(cur.bossHp > prev.bossHp, `Normal ${i + 1} boss HP (${cur.bossHp}) must exceed Normal ${i} (${prev.bossHp})`);
    assert.ok(cur.totalHp > prev.totalHp, `Normal ${i + 1} total HP (${cur.totalHp}) must exceed Normal ${i} (${prev.totalHp})`);
  }

  // Additive positive gold cap at MAX_POSITIVE_GOLD_MULT (2.0x) while preserving low-accuracy penalty
  const maxedSave = createDefaultSave();
  maxedSave.settings.difficulty = 'word';
  maxedSave.settings.kbMode = 'blind';
  maxedSave.settings.kbCollapsed = true;
  maxedSave.paragonPointsSpent = { might: 0, bastion: 0, tempo: 0, fortune: 50 };
  for (const id of [
    'c1_outpost', 'c1_bridge', 'c1_valley', 'c1_citadel',
    'c2_harbor', 'c2_skydeck', 'c2_foundry', 'c2_bastion', 'c2_admiral',
    'c3_torii', 'c3_sanctum', 'c3_kitsune', 'c3_caldera', 'c3_shogun',
    'c4_rift', 'c4_tempest', 'c4_abyss', 'c4_crown',
  ]) {
    maxedSave.conquest.captured[id] = { stars: 3, leader: 'shield' };
  }
  const runCapTest = (hits, misses) => {
    const cb = createStubCallbacks();
    const eng = new BattleEngine(DEMON_STAGES[3], maxedSave, createStubRenderer(), cb.callbacks);
    eng.running = true;
    eng.hits = hits;
    eng.misses = misses;
    eng.finishBattle(true);
    return cb.events.end;
  };
  const r98 = runCapTest(98, 2);
  const r50 = runCapTest(50, 50);
  assert.equal(r98.goldReward, Math.round(DEMON_STAGES[3].rewardGold * MAX_POSITIVE_GOLD_MULT));
  assert.ok(r50.goldReward <= Math.round(r98.goldReward * 0.45), '50% accuracy must stay heavily penalized under 2.0x cap');

  const achMap = new Map(ACHIEVEMENTS.map((a) => [a.id, a]));
  assert.ok(achMap.get('conquest_all_stars').rewardGold > achMap.get('demon_all_stars').rewardGold);
  assert.ok(achMap.get('unit_max_evo').rewardGold >= 500);
  assert.ok(achMap.get('turret_max_lv').rewardGold >= 800);
  assert.equal(achMap.get('blind_all_normal').desc.includes('普通 9 關'), true);
  assert.equal(achMap.get('conquest_all_stars').rewardGold, 2500);
});

test('P1 blind-typing combat perks: faster cannon charge (blind > fade > guide), boss/heavy armor-break finisher bonus, and intact Anti-AFK', () => {
  const runChargeTest = (kbMode) => {
    const save = createDefaultSave();
    save.unlockedTurrets = ['knockback'];
    save.selectedTurret = 'knockback';
    save.settings.kbMode = kbMode;
    save.settings.kbCollapsed = kbMode === 'blind';
    const eng = new BattleEngine(STAGES[0], save, createStubRenderer(), createStubCallbacks().callbacks);
    eng.running = true;
    eng.enemies = [];
    eng.combo = 5;
    eng.cannonCharge = 0;
    for (let i = 0; i < 6; i++) {
      eng.syncTargetPrompts();
      const p = eng.getLockedPrompt() || eng.enemyBasePrompt;
      eng.handleKeyCode(p.keys[p.progress].code, { fromVirtual: false });
    }
    return eng.cannonCharge;
  };

  const guideCharge = runChargeTest('guide');
  const fadeCharge = runChargeTest('fade');
  const blindCharge = runChargeTest('blind');
  assert.ok(fadeCharge > guideCharge, `fade cannon charge (${fadeCharge}) must exceed guide (${guideCharge})`);
  assert.ok(blindCharge > fadeCharge, `blind cannon charge (${blindCharge}) must exceed fade (${fadeCharge})`);

  // setKbMode switches combat perk fields dynamically
  const switchSave = createDefaultSave();
  switchSave.settings.kbMode = 'guide';
  const sEng = new BattleEngine(STAGES[2], switchSave, createStubRenderer(), createStubCallbacks().callbacks);
  assert.equal(sEng.kbCannonChargeBonus, 0);
  sEng.setKbMode('blind');
  assert.ok(sEng.kbCannonChargeBonus > 0 && sEng.kbBossArmorBreakBonus > 0 && sEng.kbFinisherBossBonus > 0);
  sEng.setKbMode('guide');
  assert.equal(sEng.kbCannonChargeBonus, 0);
  assert.equal(sEng.kbBossArmorBreakBonus, 0);
  assert.equal(sEng.kbFinisherBossBonus, 0);

  // Blind finisher against boss deals strictly more damage than guide and applies armorBreakTimer
  const runBossFinisher = (kbMode) => {
    const save = createDefaultSave();
    save.settings.kbMode = kbMode;
    save.settings.kbCollapsed = kbMode === 'blind';
    const eng = new BattleEngine(STAGES[4], save, createStubRenderer(), createStubCallbacks().callbacks);
    eng.running = true;
    eng.rollCrit = () => false;
    const boss = eng.spawnEnemy('boss', STAGES[4].bossScaleBoost, true);
    const startHp = boss.hp;
    eng.completeTargetPrompt({ kind: 'enemy', uid: boss.uid }, 2);
    return { dealt: startHp - boss.hp, armorBreak: boss.armorBreakTimer || 0 };
  };
  const gBoss = runBossFinisher('guide');
  const bBoss = runBossFinisher('blind');
  assert.ok(bBoss.dealt > gBoss.dealt, `Blind boss finisher (${bBoss.dealt}) must exceed guide (${gBoss.dealt})`);
  assert.ok(bBoss.armorBreak >= 3.0, `Blind boss finisher must apply armorBreakTimer (got ${bBoss.armorBreak})`);
  assert.equal(gBoss.armorBreak, 0);

  // Anti-AFK invariant remains intact even under blind mode
  const afkSave = createDefaultSave();
  afkSave.settings.kbMode = 'blind';
  afkSave.settings.kbCollapsed = true;
  const afkCb = createStubCallbacks();
  const afkEng = new BattleEngine(STAGES[0], afkSave, createStubRenderer(), afkCb.callbacks);
  afkEng.running = true;
  for (let i = 0; i < 2400 && afkEng.running; i++) afkEng.update(0.05);
  assert.equal(afkCb.events.end?.victory, false, '0-typing blind AFK must still lose');
});


