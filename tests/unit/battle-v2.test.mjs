import test from 'node:test';
import assert from 'node:assert/strict';
import { STAGES, MECHA_UNITS, BASE_TURRETS } from '../../src/data/gameData.js';
import { createDefaultSave, syncStageUnlocks, unlockUnitWithGold, unlockTurretWithGold } from '../../src/engine/storage.js';
import { BattleEngine } from '../../src/engine/battle.js';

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

test('progressive unlock starts with 2 mechas & 1 cannon and unlocks on stage clear or gold', () => {
  const save = createDefaultSave();
  assert.deepEqual(save.unlockedUnits, ['shield', 'beam']);
  assert.deepEqual(save.unlockedTurrets, ['knockback']);
  assert.deepEqual(save.deck, ['shield', 'beam']);

  const u1 = syncStageUnlocks(save, 1);
  assert.equal(u1.newUnits.length, 1);
  assert.equal(u1.newUnits[0].id, 'missile');
  assert.ok(save.deck.includes('missile'));

  save.gold = 500;
  const saber = MECHA_UNITS.find((u) => u.id === 'saber');
  const freeze = BASE_TURRETS.find((t) => t.id === 'freeze');
  assert.equal(unlockUnitWithGold(save, saber), true);
  assert.equal(unlockTurretWithGold(save, freeze), true);
  assert.ok(save.unlockedUnits.includes('saber'));
  assert.ok(save.unlockedTurrets.includes('freeze'));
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
