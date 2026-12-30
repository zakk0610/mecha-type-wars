import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  MECHA_UNITS,
  MECHA_COMBINERS,
  COMBINER_CLASS_MODS,
  COMBINE_UNLOCK_LEVEL,
  COMBINE_ANIM_DURATION,
  COMBINE_COOLDOWN,
  COMBINE_STD_INTERVAL,
  STAGES,
} from '../../src/data/gameData.js';
import {
  createDefaultSave,
  getCombinerReadiness,
  isCombinerUnlocked,
  applyCombinerForms,
  getUnitCombiners,
  getUnitCombiner,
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

function makeReadySave(members = [{ id: 'shield', form: 'humanoid' }, { id: 'saber', form: 'humanoid' }], lv = COMBINE_UNLOCK_LEVEL) {
  const save = createDefaultSave();
  const normalized = members.map((m) => (typeof m === 'string' ? { id: m, form: null } : m));
  const ids = normalized.map((m) => m.id);
  save.unlockedUnits = [...new Set([...save.unlockedUnits, ...ids])];
  save.deck = [...new Set([...save.deck, ...ids])].slice(0, 5);
  for (const m of normalized) {
    save.unitLevels[m.id] = lv;
    if (m.form) save.unitForms[m.id] = m.form;
  }
  save.settings.autoDeploy = false;
  save.settings.difficulty = 'starter';
  return save;
}

function completeCombineFlow(engine) {
  engine.updateAllyCombineOffer();
  assert.ok(engine.combineOffer, 'Expected golden combine offer to spawn');
  const keys = engine.combineOffer.prompt.keys;
  for (const k of keys) {
    engine.handleKeyCode(k.code);
  }
  engine.update(COMBINE_ANIM_DURATION + 0.05);
  return engine.allies.find((a) => a.isCombiner);
}

test('all 9 tri-class combiners enforce strict form rules, Lv.5 unlock threshold, larger scale, and WebP sprites', () => {
  assert.equal(MECHA_COMBINERS.length, 9);
  const validIds = new Set(MECHA_UNITS.map((u) => u.id));
  const classCounts = { human_human: 0, beast_beast: 0, beast_human: 0 };

  for (const c of MECHA_COMBINERS) {
    assert.equal(c.members.length, 2, `${c.id} must combine 2 units`);
    assert.equal(c.unlockLevel, COMBINE_UNLOCK_LEVEL);
    assert.ok(c.scale >= 1.72, `${c.id} must have giant battlefield scale >= 1.72`);
    assert.ok(COMBINER_CLASS_MODS[c.fusionClass], `${c.id} must reference a valid fusionClass`);
    classCounts[c.fusionClass] += 1;

    for (const m of c.members) {
      assert.ok(validIds.has(m.id), `${c.id} references unknown unit ${m.id}`);
      assert.ok(m.form === 'humanoid' || m.form === 'beast', `${c.id} member ${m.id} must specify form`);
    }
    if (c.resultForm === 'humanoid') {
      assert.ok(
        c.members.every((m) => m.form === 'humanoid'),
        `Humanoid result combiner ${c.id} must strictly require humanoid + humanoid parents`
      );
    }

    const spritePath = path.resolve(`src/assets/sprites/mecha_${c.id}.webp`);
    assert.ok(fs.existsSync(spritePath), `Missing combiner sprite file: ${spritePath}`);
    assert.ok(fs.statSync(spritePath).size > 4000, `Combiner sprite ${spritePath} looks unexpectedly small`);
  }
  assert.deepEqual(classCounts, { human_human: 3, beast_beast: 3, beast_human: 3 });
});

test('getCombinerReadiness enforces Lv.5 + target forms, and applyCombinerForms / getUnitCombiners work cleanly', () => {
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

  // Both Lv.5 and in deck with humanoid forms -> ready=true
  save.deck.push('saber');
  const readyInfo = getCombinerReadiness(save, 'combine_aegisblade');
  assert.equal(readyInfo.unlocked, true);
  assert.equal(readyInfo.allInDeck, true);
  assert.equal(readyInfo.formMatched, true);
  assert.equal(readyInfo.needsFormSwitch, false);
  assert.equal(readyInfo.ready, true);
  assert.equal(readyInfo.level, 5);

  // Railcannon requires missile(humanoid) + beam(humanoid): default missile is beast -> needsFormSwitch=true!
  save.unlockedUnits.push('missile');
  save.deck.push('missile');
  save.unitLevels.beam = 5;
  save.unitLevels.missile = 5;
  const railBefore = getCombinerReadiness(save, 'combine_railcannon');
  assert.equal(railBefore.unlocked, true);
  assert.equal(railBefore.allInDeck, true);
  assert.equal(railBefore.formMatched, false);
  assert.equal(railBefore.needsFormSwitch, true);
  assert.equal(railBefore.ready, false);

  // Meanwhile Rexarmor (beam[H] + missile[B]) is IMMEDIATELY ready with default forms!
  const rexInfo = getCombinerReadiness(save, 'combine_rexarmor');
  assert.equal(rexInfo.ready, true);

  // One-click applyCombinerForms switches missile to humanoid -> Railcannon becomes ready!
  assert.equal(applyCombinerForms(save, 'combine_railcannon'), true);
  assert.equal(save.unitForms.missile, 'humanoid');
  assert.equal(getCombinerReadiness(save, 'combine_railcannon').ready, true);

  // Form-filtered getUnitCombiners & backward-compatible getUnitCombiner
  const shieldHumIds = getUnitCombiners('shield', 'humanoid').map((c) => c.id).sort();
  const shieldBeastIds = getUnitCombiners('shield', 'beast').map((c) => c.id).sort();
  assert.deepEqual(shieldHumIds, ['combine_aegisblade', 'combine_hawkpaladin']);
  assert.deepEqual(shieldBeastIds, ['combine_dragoon', 'combine_magmasaur']);
  assert.equal(getUnitCombiner('shield', 'humanoid').id, 'combine_aegisblade');
});

test('golden combine prompt spawns with zero prefix collision, completes 1.1s fusion, frees unit caps, and enforces cooldown', () => {
  const save = makeReadySave([{ id: 'shield', form: 'humanoid' }, { id: 'saber', form: 'humanoid' }], 5);
  const engine = new BattleEngine(STAGES[0], save, createMockRenderer(), createCallbacks());
  engine.running = true;
  engine.energy = 500;

  const shieldIdx = engine.cards.findIndex((c) => c.def.id === 'shield');
  const saberIdx = engine.cards.findIndex((c) => c.def.id === 'saber');
  assert.ok(engine.deployCard(shieldIdx, true));
  assert.ok(engine.deployCard(saberIdx, true));

  engine.spawnEnemy('cube');
  engine.syncTargetPrompts();
  engine.updateAllyCombineOffer();

  assert.ok(engine.combineOffer, 'Golden combine offer must appear when both Lv.5 partners match required forms');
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

  for (const k of engine.combineOffer.prompt.keys) {
    engine.handleKeyCode(k.code);
  }
  assert.equal(engine.combineOffer, null, 'Offer must clear once fusion begins');
  assert.equal(engine.allyCombineAnims.length, 1, 'Allied fusion animation must be active');

  engine.update(COMBINE_ANIM_DURATION + 0.05);
  assert.equal(engine.allyCombineAnims.length, 0);

  const combiner = engine.allies.find((a) => a.isCombiner);
  assert.ok(combiner, 'Combiner titan must spawn on battlefield after fusion completes');
  assert.equal(combiner.typeId, 'combine_aegisblade');
  assert.equal(combiner.fusionClass, 'human_human');
  assert.equal(combiner.form, 'humanoid');
  assert.equal(combiner.isBeast, false);
  assert.equal(combiner.scale, 1.76);
  assert.equal(engine.combinesTriggered, 1);
  assert.equal(save.totalCombines, 1);

  assert.equal(engine.allies.filter((a) => a.typeId === 'shield').length, 0);
  assert.equal(engine.allies.filter((a) => a.typeId === 'saber').length, 0);

  // Field cap = 1
  engine.energy = 500;
  engine.cards.forEach((c) => { c.cooldown = 0; });
  assert.ok(engine.deployCard(shieldIdx, true));
  assert.ok(engine.deployCard(saberIdx, true));
  engine.updateAllyCombineOffer();
  assert.equal(engine.combineOffer, null, 'Second combiner offer must be blocked by field cap');

  // Immune to Menreiki possession
  const caster = engine.spawnEnemy('menreiki');
  caster.x = combiner.x + 80;
  engine.allies = [combiner];
  assert.equal(engine.findPossessTarget(caster), null, 'Combiner titan must be immune to Menreiki possession');

  // Cooldown activates when combiner falls
  combiner.invulnTimer = 0;
  engine.damageAlly(combiner, 999999, null, 0.99);
  assert.ok(combiner.hp <= 0);
  assert.equal(engine.combineCooldown, COMBINE_COOLDOWN);
});

test('form-lock routing prevents beast parents from producing humanoid combiners and routes to beast/hybrid combiners', () => {
  // 1. shield(beast) + saber(humanoid) -> MUST summon combine_dragoon (hybrid), NEVER combine_aegisblade!
  const dragoonSave = makeReadySave([{ id: 'shield', form: 'beast' }, { id: 'saber', form: 'humanoid' }], 5);
  const dragoonEng = new BattleEngine(STAGES[0], dragoonSave, createMockRenderer(), createCallbacks());
  dragoonEng.running = true;
  dragoonEng.energy = 500;
  dragoonEng.deployCard(dragoonEng.cards.findIndex((c) => c.def.id === 'shield'), true);
  dragoonEng.deployCard(dragoonEng.cards.findIndex((c) => c.def.id === 'saber'), true);
  const dragoon = completeCombineFlow(dragoonEng);
  assert.equal(dragoon.typeId, 'combine_dragoon');
  assert.equal(dragoon.fusionClass, 'beast_human');
  assert.equal(dragoon.form, 'hybrid');

  // 2. beam(humanoid) + missile(beast) [default forms!] -> combine_rexarmor (hybrid), NEVER combine_railcannon!
  const rexSave = makeReadySave([{ id: 'beam', form: 'humanoid' }, { id: 'missile', form: 'beast' }], 5);
  const rexEng = new BattleEngine(STAGES[0], rexSave, createMockRenderer(), createCallbacks());
  rexEng.running = true;
  rexEng.energy = 500;
  rexEng.deployCard(rexEng.cards.findIndex((c) => c.def.id === 'beam'), true);
  rexEng.deployCard(rexEng.cards.findIndex((c) => c.def.id === 'missile'), true);
  const rex = completeCombineFlow(rexEng);
  assert.equal(rex.typeId, 'combine_rexarmor');
  assert.equal(rex.fusionClass, 'beast_human');
  assert.equal(rex.form, 'hybrid');

  // 3. missile(beast) + shield(beast) -> combine_magmasaur (beast_beast) with 0 shield & exact normalized stats!
  const magmaSave = makeReadySave([{ id: 'missile', form: 'beast' }, { id: 'shield', form: 'beast' }], 5);
  const magmaEng = new BattleEngine(STAGES[0], magmaSave, createMockRenderer(), createCallbacks());
  magmaEng.running = true;
  magmaEng.energy = 500;
  magmaEng.deployCard(magmaEng.cards.findIndex((c) => c.def.id === 'missile'), true);
  magmaEng.deployCard(magmaEng.cards.findIndex((c) => c.def.id === 'shield'), true);
  const magma = completeCombineFlow(magmaEng);
  assert.equal(magma.typeId, 'combine_magmasaur');
  assert.equal(magma.fusionClass, 'beast_beast');
  assert.equal(magma.form, 'beast');
  assert.equal(magma.isBeast, true);
  assert.equal(magma.shieldHp, 0, 'Pure beast_beast combiner must have zero starting energy shield');
  assert.equal(magma.kbCount, 2);

  // Verify exact normalized Lv.5 HP & ATK against spec (#7 / #13)
  const lvMult = 1 + 4 * 0.14;
  const missileDef = MECHA_UNITS.find((u) => u.id === 'missile');
  const shieldDef = MECHA_UNITS.find((u) => u.id === 'shield');
  const magmaDef = MECHA_COMBINERS.find((c) => c.id === 'combine_magmasaur');
  const expectedHp = Math.round((missileDef.baseHp + shieldDef.baseHp) * lvMult * COMBINER_CLASS_MODS.beast_beast.hpMult * magmaDef.unitHpFactor);
  const expectedNormAtk =
    (missileDef.baseAtk * Math.sqrt(COMBINE_STD_INTERVAL / missileDef.attackInterval) +
      shieldDef.baseAtk * Math.sqrt(COMBINE_STD_INTERVAL / shieldDef.attackInterval)) * lvMult;
  const expectedAtk = Math.round(
    expectedNormAtk * Math.sqrt(magmaDef.attackInterval / COMBINE_STD_INTERVAL) * COMBINER_CLASS_MODS.beast_beast.atkMult * magmaDef.unitAtkFactor
  );
  assert.equal(magma.maxHp, expectedHp);
  assert.equal(magma.atk, expectedAtk);
});

test('tri-class passives, Jadewyvern v3 weapons, and anti-AFK gating behave accurately in BattleEngine', () => {
  // 1. Beast+Beast (Jadewyvern): range railgun + close-range plasma tail + Beast Soul frenzy gated by reactorTimer
  const wyvernSave = makeReadySave([{ id: 'beam', form: 'beast' }, { id: 'falcon', form: 'beast' }], 5);
  const eng = new BattleEngine(STAGES[0], wyvernSave, createMockRenderer(), createCallbacks());
  eng.running = true;
  eng.energy = 500;
  eng.reactorTimer = 6.0;
  eng.deployCard(eng.cards.findIndex((c) => c.def.id === 'beam'), true);
  eng.deployCard(eng.cards.findIndex((c) => c.def.id === 'falcon'), true);
  const wyvern = completeCombineFlow(eng);
  assert.equal(wyvern.typeId, 'combine_jadewyvern');
  assert.equal(wyvern.speed, 102);
  assert.equal(wyvern.attackInterval, 0.96);

  // Far flying enemy -> fires instant shoulder-back EM railgun beam, marks target, and deals anti-air damage
  const farAir = eng.spawnEnemy('ufo');
  farAir.x = wyvern.x + 200;
  const farAirHp0 = farAir.hp;
  eng.beams = [];
  eng.performAllyAttack(wyvern, farAir);
  assert.ok(farAir.markedTimer > 0, 'Jadewyvern shoulder-back railgun must mark target');
  assert.ok(eng.beams.length > 0, 'Jadewyvern ranged attack must emit EM railgun beam');
  assert.ok(farAir.hp < farAirHp0, 'Jadewyvern EM railgun must immediately damage flying target');

  // Close enemy (<= 78px) -> Plasma Tail sweep with knockback
  const closeMob = eng.spawnEnemy('cube');
  closeMob.x = wyvern.x + 50;
  eng.slashes = [];
  eng.performAllyAttack(wyvern, closeMob);
  assert.ok(eng.slashes.length > 0, 'Jadewyvern close-range enemy must trigger plasma tail slash');

  // Beast soul charges on unguarded hits while reactorTimer > 0 and triggers frenzy at 100
  wyvern.invulnTimer = 0;
  wyvern.beastSoul = 80;
  eng.damageAlly(wyvern, 20, null, 0.99);
  assert.ok(wyvern.beastFrenzyTimer > 0, 'Beast+Beast combiner must enter Beast Soul frenzy at 100 charge');

  // Anti-AFK: when reactorTimer <= 0, beast soul does NOT charge and signature does NOT fire
  wyvern.beastFrenzyTimer = 0;
  wyvern.beastSoul = 0;
  wyvern.signatureCd = 0;
  eng.reactorTimer = 0;
  eng.damageAlly(wyvern, 20, null, 0.99);
  assert.equal(wyvern.beastSoul, 0, 'Anti-AFK: beast soul must not charge when reactorTimer <= 0');
  eng.stepAllies(0.05, false, 320, 145);
  assert.equal(wyvern.signatureCd, 0, 'Anti-AFK: combiner signature must not trigger when reactorTimer <= 0');

  // 2. Beast+Human (Hawkpaladin): flying shield aura reduces damage to ground ally below by 18%
  const hawkSave = makeReadySave([{ id: 'shield', form: 'humanoid' }, { id: 'falcon', form: 'beast' }], 5);
  const hawkEng = new BattleEngine(STAGES[0], hawkSave, createMockRenderer(), createCallbacks());
  hawkEng.running = true;
  hawkEng.energy = 500;
  hawkEng.reactorTimer = 6.0;
  hawkEng.deployCard(hawkEng.cards.findIndex((c) => c.def.id === 'shield'), true);
  hawkEng.deployCard(hawkEng.cards.findIndex((c) => c.def.id === 'falcon'), true);
  const hawk = completeCombineFlow(hawkEng);
  assert.equal(hawk.typeId, 'combine_hawkpaladin');
  assert.equal(hawk.flying, true);
  assert.ok(hawk.shieldHp > 0);
  const beamAlly = hawkEng.spawnAlly(hawkEng.cards.find((c) => c.def.id === 'beam'));
  beamAlly.x = hawk.x - 40;
  const resWithHawk = hawkEng.damageAlly(beamAlly, 100, null, 0.01);
  assert.ok(resWithHawk.effectivePctReduce >= 0.17, 'Hawkpaladin must grant ~18% damage reduction to ground allies below');
});

test('partner dying mid-prompt cancels combine offer cleanly without locking keyboard input', () => {
  const save = makeReadySave([{ id: 'missile', form: 'beast' }, { id: 'beam', form: 'humanoid' }], 5);
  const engine = new BattleEngine(STAGES[0], save, createMockRenderer(), createCallbacks());
  engine.running = true;
  engine.energy = 500;

  const missileIdx = engine.cards.findIndex((c) => c.def.id === 'missile');
  const beamIdx = engine.cards.findIndex((c) => c.def.id === 'beam');
  assert.ok(engine.deployCard(missileIdx, true));
  assert.ok(engine.deployCard(beamIdx, true));

  engine.updateAllyCombineOffer();
  assert.ok(engine.combineOffer);
  assert.equal(engine.combineOffer.def.id, 'combine_rexarmor');
  engine.lockedTarget = { kind: 'combine', uid: engine.combineOffer.uid };

  const beamUnit = engine.allies.find((a) => a.typeId === 'beam');
  beamUnit.hp = 0;
  engine.updateAllyCombineOffer();

  assert.equal(engine.combineOffer, null, 'Offer must cancel when a partner dies');
  assert.equal(engine.lockedTarget, null, 'Input lock must clear to prevent stuck typing');
});

test('combiner achievements unlock for first summon and titan boss takedown', () => {
  const save = makeReadySave([{ id: 'shield', form: 'humanoid' }, { id: 'saber', form: 'humanoid' }], 5);
  save.totalCombines = 1;
  save.totalCombineTitanKills = 1;
  const unlocked = evaluateAchievements(save);
  const ids = new Set(unlocked.map((a) => a.id));
  assert.ok(ids.has('combine_first'), 'combine_first achievement must unlock');
  assert.ok(ids.has('combine_clash'), 'combine_clash achievement must unlock');
});
