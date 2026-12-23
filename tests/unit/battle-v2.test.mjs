import test from 'node:test';
import assert from 'node:assert/strict';
import { STAGES } from '../../src/data/gameData.js';
import { createDefaultSave, syncStageUnlocks, unlockUnitWithGold, unlockTurretWithGold } from '../../src/engine/storage.js';
import { MECHA_UNITS, BASE_TURRETS } from '../../src/data/gameData.js';
import { BattleEngine } from '../../src/engine/battle.js';

function createStubRenderer() {
  return { groundY: 258, airY: 128, render() {} };
}

function createStubCallbacks() {
  const events = { hud: null, airdrop: null, exp: 0, end: null };
  return {
    events,
    callbacks: {
      onHudUpdate: (h) => { events.hud = h; },
      onBattleEnd: (r) => { events.end = r; },
      onKeyFeedback: () => {},
      onExpGain: (amt) => { events.exp += amt; },
      onAirdropChoices: (choices) => { events.airdrop = choices; },
    },
  };
}

test('progressive unlock starts with 2 mechas & 1 cannon and unlocks on stage clear or gold', () => {
  const save = createDefaultSave();
  assert.deepEqual(save.unlockedUnits, ['shield', 'beam']);
  assert.deepEqual(save.unlockedTurrets, ['knockback']);
  assert.deepEqual(save.deck, ['shield', 'beam']);

  // Clear stage 1 -> unlocks missile (爆炎砲手) and auto-adds to deck
  const u1 = syncStageUnlocks(save, 1);
  assert.equal(u1.newUnits.length, 1);
  assert.equal(u1.newUnits[0].id, 'missile');
  assert.ok(save.deck.includes('missile'));

  // Early unlock saber & freeze with gold
  save.gold = 500;
  const saber = MECHA_UNITS.find((u) => u.id === 'saber');
  const freeze = BASE_TURRETS.find((t) => t.id === 'freeze');
  assert.equal(unlockUnitWithGold(save, saber), true);
  assert.equal(unlockTurretWithGold(save, freeze), true);
  assert.ok(save.unlockedUnits.includes('saber'));
  assert.ok(save.unlockedTurrets.includes('freeze'));
});

test('cooldown cards hide their typing prompt and restore a fresh prompt when ready', () => {
  const save = createDefaultSave();
  const { callbacks } = createStubCallbacks();
  const engine = new BattleEngine(STAGES[0], save, createStubRenderer(), callbacks);
  engine.running = true;
  engine.energy = 200;

  const firstCard = engine.cards[0];
  assert.ok(firstCard.prompt, 'Ready card must have a prompt');

  engine.completeCardPrompt(0);
  assert.ok(firstCard.cooldown > 0, 'Summoned card must enter cooldown');
  assert.equal(firstCard.prompt, null, 'Cooling-down card must hide prompt');

  // Advance time past cooldown
  engine.update(firstCard.maxCooldown + 0.1);
  assert.equal(firstCard.cooldown, 0);
  assert.ok(firstCard.prompt, 'Card must receive a fresh prompt once cooldown finishes');
});

test('Battle Cats KB threshold triggers parabolic knockback physics', () => {
  const save = createDefaultSave();
  const { callbacks } = createStubCallbacks();
  const engine = new BattleEngine(STAGES[0], save, createStubRenderer(), callbacks);

  const enemy = engine.spawnEnemy('tank'); // armored (0.72x), kbCount = 2 -> triggers at <= 50% HP
  enemy.x = 600;
  const startX = enemy.x;
  engine.damageEnemy(enemy, Math.ceil(enemy.maxHp * 0.75));
  assert.ok(enemy.kbTimer > 0, 'Crossing KB threshold must start knockback timer');

  engine.update(0.15);
  assert.ok(enemy.x > startX, 'Knocked-back enemy must fly backward (right)');
  assert.ok(enemy.kbZ > 0, 'Knocked-back enemy must lift off ground in a parabolic arc');
});

test('mid-battle airdrop pauses battle with 3 pure-icon chips and applies selection', () => {
  const save = createDefaultSave();
  const { events, callbacks } = createStubCallbacks();
  const engine = new BattleEngine(STAGES[0], save, createStubRenderer(), callbacks);

  engine.triggerAirdropSelection();
  assert.equal(engine.paused, true);
  assert.equal(events.airdrop.length, 3);

  const picked = events.airdrop[0];
  assert.ok(picked.icon && picked.badge);
  assert.equal(engine.selectAirdropChip(picked.id), true);
  assert.equal(engine.paused, false);
  assert.equal(engine.pendingChipChoices, null);
});
