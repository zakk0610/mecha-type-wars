import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  MECHA_UNITS,
  MECHA_COMBINERS,
  COMBINE_UNLOCK_LEVEL,
  COMBINE_ANIM_DURATION,
  COMBINE_COOLDOWN,
  STAGES,
} from '../../src/data/gameData.js';
import {
  createDefaultSave,
  getCombinerReadiness,
  isCombinerUnlocked,
  evaluateAchievements,
} from '../../src/engine/storage.js';
import { BattleEngine } from '../../src/engine/battle.js';

function createMockRenderer() {
  return {
    groundY: 320,
    airY: 145,
    render() {},
  };
}

function createCallbacks() {
  return {
    onHudUpdate() {},
    onExpGain() {},
    onKeyFeedback() {},
    onBattleEnd() {},
    onAchievementCheck() {},
  };
}

function makeReadySave(members = ['shield', 'saber'], lv = COMBINE_UNLOCK_LEVEL) {
  const save = createDefaultSave();
  save.unlockedUnits = [...new Set([...save.unlockedUnits, ...members])];
  save.deck = [...new Set([...save.deck, ...members])].slice(0, 5);
  for (const id of members) {
    save.unitLevels[id] = lv;
  }
  save.settings.autoDeploy = false;
  save.settings.difficulty = 'starter';
  return save;
}

test('all 3 pure-blood combiners have valid pairs, Lv.5 unlock threshold, larger battle scale, and WebP sprite files', () => {
  assert.equal(MECHA_COMBINERS.length, 3);
  const validIds = new Set(MECHA_UNITS.map((u) => u.id));
  const usedMembers = new Set();

  for (const c of MECHA_COMBINERS) {
    assert.equal(c.members.length, 2, `${c.id} must combine 2 units`);
    assert.equal(c.unlockLevel, COMBINE_UNLOCK_LEVEL);
    assert.ok(c.scale >= 1.72, `${c.id} must have giant battlefield scale >= 1.72`);
    for (const m of c.members) {
      assert.ok(validIds.has(m), `${c.id} references unknown unit ${m}`);
      assert.equal(usedMembers.has(m), false, `Unit ${m} must not belong to duplicate pure-blood combiners`);
      usedMembers.add(m);
    }
    const spritePath = path.resolve(`src/assets/sprites/mecha_${c.id}.webp`);
    assert.ok(fs.existsSync(spritePath), `Missing combiner sprite file: ${spritePath}`);
    assert.ok(fs.statSync(spritePath).size > 4000, `Combiner sprite ${spritePath} looks unexpectedly small`);
  }
});

test('getCombinerReadiness enforces Lv.5 on both partners and distinguishes deck readiness', () => {
  const save = createDefaultSave();
  assert.equal(isCombinerUnlocked(save, 'combine_aegisblade'), false);

  // Only shield at Lv.5, saber not owned -> locked
  save.unitLevels.shield = 5;
  assert.equal(isCombinerUnlocked(save, 'combine_aegisblade'), false);

  // Saber owned at Lv.4 -> still locked
  save.unlockedUnits.push('saber');
  save.unitLevels.saber = 4;
  assert.equal(isCombinerUnlocked(save, 'combine_aegisblade'), false);

  // Both Lv.5, saber not yet in deck -> unlocked=true, allInDeck=false, ready=false
  save.unitLevels.saber = 5;
  const benchInfo = getCombinerReadiness(save, 'combine_aegisblade');
  assert.equal(benchInfo.unlocked, true);
  assert.equal(benchInfo.allInDeck, false);
  assert.equal(benchInfo.ready, false);

  // Both Lv.5 and in deck -> ready=true
  save.deck.push('saber');
  const readyInfo = getCombinerReadiness(save, 'combine_aegisblade');
  assert.equal(readyInfo.unlocked, true);
  assert.equal(readyInfo.allInDeck, true);
  assert.equal(readyInfo.ready, true);
  assert.equal(readyInfo.level, 5);
});

test('golden combine prompt spawns with zero prefix collision, completes 1.1s fusion, frees unit caps, and enforces cooldown', () => {
  const save = makeReadySave(['shield', 'saber'], 5);
  const engine = new BattleEngine(STAGES[0], save, createMockRenderer(), createCallbacks());
  engine.running = true;
  engine.energy = 500;

  // Deploy both shield & saber
  const shieldIdx = engine.cards.findIndex((c) => c.def.id === 'shield');
  const saberIdx = engine.cards.findIndex((c) => c.def.id === 'saber');
  assert.ok(engine.deployCard(shieldIdx, true));
  assert.ok(engine.deployCard(saberIdx, true));

  // Spawn an enemy so we can verify zero prefix collision against enemy prompts
  engine.spawnEnemy('cube');
  engine.syncTargetPrompts();
  engine.updateAllyCombineOffer();

  assert.ok(engine.combineOffer, 'Golden combine offer must appear when both Lv.5 partners are alive');
  assert.equal(engine.combineOffer.def.id, 'combine_aegisblade');
  const combineFirstCode = engine.combineOffer.prompt.keys[0].code;
  for (const e of engine.enemies) {
    if (e.prompt?.keys?.[0]) {
      assert.notEqual(
        e.prompt.keys[0].code,
        combineFirstCode,
        'Combine prompt first key must never collide with enemy prompts'
      );
    }
  }

  // Type the golden combine prompt keys -> triggers 1.1s fusion animation!
  for (const k of engine.combineOffer.prompt.keys) {
    engine.handleKeyCode(k.code);
  }
  assert.equal(engine.combineOffer, null, 'Offer must clear once fusion begins');
  assert.equal(engine.allyCombineAnims.length, 1, 'Allied fusion animation must be active');

  // Advance past 1.1s fusion duration
  engine.update(COMBINE_ANIM_DURATION + 0.05);
  assert.equal(engine.allyCombineAnims.length, 0);

  const combiner = engine.allies.find((a) => a.isCombiner);
  assert.ok(combiner, 'Combiner titan must spawn on battlefield after fusion completes');
  assert.equal(combiner.typeId, 'combine_aegisblade');
  assert.equal(combiner.scale, 1.76);
  assert.equal(engine.combinesTriggered, 1);
  assert.equal(save.totalCombines, 1);

  // Original partner unit slots are freed immediately
  assert.equal(engine.allies.filter((a) => a.typeId === 'shield').length, 0);
  assert.equal(engine.allies.filter((a) => a.typeId === 'saber').length, 0);

  // Field cap = 1: even if we deploy another shield & saber, no second combine offer spawns while combiner lives
  engine.energy = 500;
  engine.cards.forEach((c) => { c.cooldown = 0; });
  assert.ok(engine.deployCard(shieldIdx, true));
  assert.ok(engine.deployCard(saberIdx, true));
  engine.updateAllyCombineOffer();
  assert.equal(engine.combineOffer, null, 'Second combiner offer must be blocked by field cap');

  // Combiner must be immune to Menreiki possession targeting
  const caster = engine.spawnEnemy('menreiki');
  caster.x = combiner.x + 80;
  engine.allies = [combiner];
  assert.equal(engine.findPossessTarget(caster), null, 'Combiner titan must be immune to Menreiki possession');

  // When combiner falls, combine cooldown (10s) activates
  combiner.invulnTimer = 0;
  engine.damageAlly(combiner, 999999, null, 0.99);
  assert.ok(combiner.hp <= 0);
  assert.equal(engine.combineCooldown, COMBINE_COOLDOWN);
});

test('partner dying mid-prompt cancels combine offer cleanly without locking keyboard input', () => {
  const save = makeReadySave(['missile', 'beam'], 5);
  const engine = new BattleEngine(STAGES[0], save, createMockRenderer(), createCallbacks());
  engine.running = true;
  engine.energy = 500;

  const missileIdx = engine.cards.findIndex((c) => c.def.id === 'missile');
  const beamIdx = engine.cards.findIndex((c) => c.def.id === 'beam');
  assert.ok(engine.deployCard(missileIdx, true));
  assert.ok(engine.deployCard(beamIdx, true));

  engine.updateAllyCombineOffer();
  assert.ok(engine.combineOffer);
  engine.lockedTarget = { kind: 'combine', uid: engine.combineOffer.uid };

  // Kill one partner before typing finishes
  const beamUnit = engine.allies.find((a) => a.typeId === 'beam');
  beamUnit.hp = 0;
  engine.updateAllyCombineOffer();

  assert.equal(engine.combineOffer, null, 'Offer must cancel when a partner dies');
  assert.equal(engine.lockedTarget, null, 'Input lock must clear to prevent stuck typing');
});

test('combiner achievements unlock for first summon and titan boss takedown', () => {
  const save = makeReadySave(['shield', 'saber'], 5);
  save.totalCombines = 1;
  save.totalCombineTitanKills = 1;
  const unlocked = evaluateAchievements(save);
  const ids = new Set(unlocked.map((a) => a.id));
  assert.ok(ids.has('combine_first'), 'combine_first achievement must unlock');
  assert.ok(ids.has('combine_clash'), 'combine_clash achievement must unlock');
});
