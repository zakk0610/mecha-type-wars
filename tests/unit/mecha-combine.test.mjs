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
  exportSaveCode,
  importSaveCode,
  getCombinerReadiness,
  getCombinerUnlockCost,
  isCombinerPurchased,
  getCombinerPreviewStats,
  getCombinerStarRows,
  isCombinerUnlocked,
  unlockCombinerWithGold,
  applyCombinerForms,
  getUnitCombiners,
  getUnitCombiner,
  evaluateAchievements,
} from '../../src/engine/storage.js';
import { BattleEngine } from '../../src/engine/battle.js';
import { BattleEngine as PvzBattleEngine } from '../../src/pvz/battlePvz.js';
import { STAGES as PVZ_STAGES } from '../../src/pvz/gameDataPvz.js';
import { createDefaultSave as createDefaultPvzSave } from '../../src/pvz/storagePvz.js';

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

function makeReadySave(
  members = [{ id: 'shield', form: 'humanoid' }, { id: 'saber', form: 'humanoid' }],
  lv = COMBINE_UNLOCK_LEVEL,
  { unlockAllCombiners = true, unlockedCombiners = null } = {}
) {
  const save = createDefaultSave();
  const normalized = members.map((m) => (typeof m === 'string' ? { id: m, form: null } : m));
  const ids = normalized.map((m) => m.id);
  save.unlockedUnits = [...new Set([...save.unlockedUnits, ...ids])];
  save.deck = [...new Set([...save.deck, ...ids])].slice(0, 5);
  for (const m of normalized) {
    save.unitLevels[m.id] = lv;
    if (m.form) save.unitForms[m.id] = m.form;
  }
  if (Array.isArray(unlockedCombiners)) {
    save.unlockedCombiners = [...unlockedCombiners];
  } else if (unlockAllCombiners) {
    save.unlockedCombiners = MECHA_COMBINERS.map((c) => c.id);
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
    assert.ok(c.unlockGold >= 300, `${c.id} must define a gold purchase price >= 300`);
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

test('getCombinerReadiness enforces Lv.5 + independent gold purchase per form + target forms, and applyCombinerForms / getUnitCombiners work cleanly', () => {
  const save = createDefaultSave();
  assert.equal(isCombinerUnlocked(save, 'combine_aegisblade'), false);
  assert.equal(isCombinerPurchased(save, 'combine_aegisblade'), false);

  // Only shield at Lv.5, saber not owned -> locked & cannot purchase
  save.unitLevels.shield = 5;
  save.gold = 2000;
  assert.equal(isCombinerUnlocked(save, 'combine_aegisblade'), false);
  assert.equal(unlockCombinerWithGold(save, 'combine_aegisblade'), false);

  // Saber owned at Lv.4 -> still locked & cannot purchase
  save.unlockedUnits.push('saber');
  save.unitLevels.saber = 4;
  assert.equal(isCombinerUnlocked(save, 'combine_aegisblade'), false);
  assert.equal(unlockCombinerWithGold(save, 'combine_aegisblade'), false);

  // Both Lv.5, NOT YET PURCHASED -> membersMetLevel=true, canPurchase=true, unlocked=false!
  save.unitLevels.saber = 5;
  const unbought = getCombinerReadiness(save, 'combine_aegisblade');
  assert.equal(unbought.membersMetLevel, true);
  assert.equal(unbought.purchased, false);
  assert.equal(unbought.canPurchase, true);
  assert.equal(unbought.unlocked, false);
  assert.equal(unbought.ready, false);

  // Insufficient gold -> purchase fails cleanly
  const aegisCost = getCombinerUnlockCost('combine_aegisblade');
  save.gold = aegisCost - 10;
  assert.equal(unlockCombinerWithGold(save, 'combine_aegisblade'), false);
  assert.equal(save.gold, aegisCost - 10);

  // Enough gold -> purchase succeeds, deducts exact gold, prevents double-purchase
  save.gold = aegisCost + 50;
  assert.equal(unlockCombinerWithGold(save, 'combine_aegisblade'), true);
  assert.equal(save.gold, 50);
  assert.equal(isCombinerPurchased(save, 'combine_aegisblade'), true);
  assert.equal(unlockCombinerWithGold(save, 'combine_aegisblade'), false);

  // Different form combiner of the SAME pair (shield[B] + saber[H] -> combine_dragoon) is STILL UNPURCHASED!
  const dragoonInfo = getCombinerReadiness(save, 'combine_dragoon');
  assert.equal(dragoonInfo.membersMetLevel, true);
  assert.equal(dragoonInfo.purchased, false);
  assert.equal(dragoonInfo.canPurchase, true);
  assert.equal(dragoonInfo.unlocked, false);

  // Purchased & Lv.5, saber not yet in deck -> unlocked=true, allInDeck=false, ready=false
  const benchInfo = getCombinerReadiness(save, 'combine_aegisblade');
  assert.equal(benchInfo.unlocked, true);
  assert.equal(benchInfo.allInDeck, false);
  assert.equal(benchInfo.ready, false);

  // Both Lv.5, purchased, and in deck with humanoid forms -> ready=true
  save.deck.push('saber');
  const readyInfo = getCombinerReadiness(save, 'combine_aegisblade');
  assert.equal(readyInfo.unlocked, true);
  assert.equal(readyInfo.allInDeck, true);
  assert.equal(readyInfo.formMatched, true);
  assert.equal(readyInfo.needsFormSwitch, false);
  assert.equal(readyInfo.ready, true);
  assert.equal(readyInfo.level, 5);

  // Same-pair alternate form combiners: beam + missile -> Railcannon (H+H) vs Rexarmor (H+B) must be bought separately!
  save.unlockedUnits.push('missile');
  save.deck.push('missile');
  save.unitLevels.beam = 5;
  save.unitLevels.missile = 5;
  save.gold = 2000;
  assert.equal(unlockCombinerWithGold(save, 'combine_railcannon'), true);
  assert.equal(isCombinerUnlocked(save, 'combine_railcannon'), true);
  assert.equal(isCombinerUnlocked(save, 'combine_rexarmor'), false, 'Buying Railcannon must NOT unlock Rexarmor (different form)');

  const railBefore = getCombinerReadiness(save, 'combine_railcannon');
  assert.equal(railBefore.unlocked, true);
  assert.equal(railBefore.allInDeck, true);
  assert.equal(railBefore.formMatched, false);
  assert.equal(railBefore.needsFormSwitch, true);
  assert.equal(railBefore.ready, false);

  // Buy Rexarmor separately -> immediately ready with default forms (beam[H] + missile[B])!
  assert.equal(unlockCombinerWithGold(save, 'combine_rexarmor'), true);
  const rexInfo = getCombinerReadiness(save, 'combine_rexarmor');
  assert.equal(rexInfo.ready, true);

  // One-click applyCombinerForms switches missile to humanoid -> Railcannon becomes ready!
  assert.equal(applyCombinerForms(save, 'combine_railcannon'), true);
  assert.equal(save.unitForms.missile, 'humanoid');
  assert.equal(getCombinerReadiness(save, 'combine_railcannon').ready, true);

  // Save export/import preserves valid unlockedCombiners and strips invalid/duplicate entries
  save.unlockedCombiners.push('combine_aegisblade', 'not_a_real_combiner');
  const reimported = importSaveCode(exportSaveCode(save));
  assert.deepEqual(reimported.unlockedCombiners, ['combine_aegisblade', 'combine_railcannon', 'combine_rexarmor']);

  // Form-filtered getUnitCombiners & backward-compatible getUnitCombiner
  const shieldHumIds = getUnitCombiners('shield', 'humanoid').map((c) => c.id).sort();
  const shieldBeastIds = getUnitCombiners('shield', 'beast').map((c) => c.id).sort();
  assert.deepEqual(shieldHumIds, ['combine_aegisblade', 'combine_hawkpaladin']);
  assert.deepEqual(shieldBeastIds, ['combine_dragoon', 'combine_magmasaur']);
  assert.equal(getUnitCombiner('shield', 'humanoid').id, 'combine_aegisblade');
});

test('battle combine offer is blocked when combiner (or its alternate form) has not been purchased with gold', () => {
  // Lv.5 shield(H) + saber(H) on field, zero combiners purchased -> NO combine offer!
  const unboughtSave = makeReadySave(
    [{ id: 'shield', form: 'humanoid' }, { id: 'saber', form: 'humanoid' }],
    5,
    { unlockAllCombiners: false, unlockedCombiners: [] }
  );
  const eng = new BattleEngine(STAGES[0], unboughtSave, createMockRenderer(), createCallbacks());
  eng.running = true;
  eng.energy = 500;
  eng.deployCard(eng.cards.findIndex((c) => c.def.id === 'shield'), true);
  eng.deployCard(eng.cards.findIndex((c) => c.def.id === 'saber'), true);
  eng.updateAllyCombineOffer();
  assert.equal(eng.combineOffer, null, 'Unpurchased combiner must NOT spawn a golden combine offer');

  // Buying humanoid combine_aegisblade does NOT allow beast+humanoid combine_dragoon to trigger!
  const altFormSave = makeReadySave(
    [{ id: 'shield', form: 'beast' }, { id: 'saber', form: 'humanoid' }],
    5,
    { unlockAllCombiners: false, unlockedCombiners: ['combine_aegisblade'] }
  );
  const altEng = new BattleEngine(STAGES[0], altFormSave, createMockRenderer(), createCallbacks());
  altEng.running = true;
  altEng.energy = 500;
  altEng.deployCard(altEng.cards.findIndex((c) => c.def.id === 'shield'), true);
  altEng.deployCard(altEng.cards.findIndex((c) => c.def.id === 'saber'), true);
  altEng.updateAllyCombineOffer();
  assert.equal(altEng.combineOffer, null, 'Purchasing Aegisblade must NOT allow unpurchased Dragoon to trigger');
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

test('all 7 standard mechas (including alternate forms) and all 9 combiners emit unique, non-duplicated projectile/slash/beam effects', () => {
  const rendererSrc = fs.readFileSync(path.resolve('src/engine/renderer.js'), 'utf8');
  const vfxSrc = fs.readFileSync(path.resolve('src/engine/vfxRenderer.js'), 'utf8');
  assert.equal(/shadowBlur\s*=/.test(rendererSrc), false, 'renderer.js must never use shadowBlur');
  assert.equal(/shadowBlur\s*=/.test(vfxSrc), false, 'vfxRenderer.js must never use shadowBlur');

  // 1. Standard 7 mechas + 5 alternate forms = 12 distinct primary attack effects
  const standardCases = [
    { id: 'shield', form: 'humanoid', expected: 'slash:shield_bash' },
    { id: 'shield', form: 'beast', expected: 'slash:horn_gore' },
    { id: 'beam', form: 'humanoid', expected: 'proj:pulse_bolt' },
    { id: 'beam', form: 'beast', expected: 'proj:raptor_dart' },
    { id: 'falcon', form: 'beast', expected: 'proj:sky_feather' },
    { id: 'falcon', form: 'humanoid', expected: 'proj:sonic_arrow' },
    { id: 'missile', form: 'beast', expected: 'proj:rocket' },
    { id: 'missile', form: 'humanoid', expected: 'proj:buster_missile' },
    { id: 'saber', form: 'humanoid', expected: 'slash:cross_slash' },
    { id: 'funnel', form: 'humanoid', expected: 'proj:plasma_orb' },
    { id: 'funnel', form: 'beast', expected: 'proj:astral_plume' },
    { id: 'ace', form: 'humanoid', expected: 'proj:star_nova' },
  ];

  const seenEffects = new Set();
  for (const tc of standardCases) {
    const save = makeReadySave([{ id: tc.id, form: tc.form }], 5);
    const eng = new BattleEngine(STAGES[0], save, createMockRenderer(), createCallbacks());
    eng.running = true;
    eng.reactorTimer = 6.0;
    const card = eng.cards.find((c) => c.def.id === tc.id);
    const ally = eng.spawnAlly(card);
    ally.x = 220;
    const enemy = eng.spawnEnemy('cube');
    enemy.x = 260;
    eng.projectiles = [];
    eng.slashes = [];
    eng.beams = [];

    eng.performAllyAttack(ally, enemy);
    const emitted = [
      ...eng.projectiles.map((p) => `proj:${p.kind}`),
      ...eng.slashes.map((s) => `slash:${s.kind}`),
      ...eng.beams.filter((b) => b.kind).map((b) => `beam:${b.kind}`),
    ];
    assert.ok(
      emitted.includes(tc.expected),
      `${tc.id}(${tc.form}) must emit ${tc.expected}, got [${emitted.join(', ')}]`
    );
    assert.equal(seenEffects.has(tc.expected), false, `Duplicate primary attack effect ${tc.expected}`);
    seenEffects.add(tc.expected);
  }

  // 2. All 9 combiners emit their own exclusive projectiles/slashes/beams (zero overlap with standard mechas or each other!)
  const combinerExpectations = {
    combine_aegisblade: { range: 55, required: ['slash:aegis_cleave'] },
    combine_railcannon: { range: 200, required: ['proj:rail_slug', 'proj:cluster_warhead'] },
    combine_skywing: { range: 180, required: ['proj:prism_dart'] },
    combine_magmasaur: { range: 160, required: ['proj:magma_shell', 'proj:volcano_boulder'], closeRequired: ['slash:tri_horn_crush'] },
    combine_skyphoenix: { range: 180, required: ['proj:phoenix_plume'] },
    combine_jadewyvern: { range: 200, required: ['beam:jade_rail'], closeRequired: ['slash:wyvern_tail_whip'], baseRequired: ['proj:jade_rail_dart'] },
    combine_dragoon: { range: 55, required: ['slash:dragon_horn_thrust', 'slash:samurai_crescent'] },
    combine_rexarmor: { range: 180, required: ['proj:rex_jaw_bolt', 'proj:dino_fang_missile'] },
    combine_hawkpaladin: { range: 160, required: ['proj:paladin_spear'], thirdHitRequired: ['slash:thunder_lance'] },
  };

  for (const c of MECHA_COMBINERS) {
    const exp = combinerExpectations[c.id];
    assert.ok(exp, `Missing attack expectation for ${c.id}`);
    const save = makeReadySave(c.members, 5);
    const eng = new BattleEngine(STAGES[0], save, createMockRenderer(), createCallbacks());
    eng.running = true;
    eng.energy = 500;
    eng.reactorTimer = 6.0;
    for (const m of c.members) {
      eng.deployCard(eng.cards.findIndex((card) => card.def.id === m.id), true);
    }
    const combiner = completeCombineFlow(eng);
    assert.equal(combiner.typeId, c.id);
    combiner.x = 240;

    const target = eng.spawnEnemy('cube');
    target.x = combiner.x + exp.range;
    eng.projectiles = [];
    eng.slashes = [];
    eng.beams = [];
    eng.performAllyAttack(combiner, target);

    const emitted = [
      ...eng.projectiles.map((p) => `proj:${p.kind}`),
      ...eng.slashes.map((s) => `slash:${s.kind}`),
      ...eng.beams.filter((b) => b.kind).map((b) => `beam:${b.kind}`),
    ];
    for (const req of exp.required) {
      assert.ok(emitted.includes(req), `${c.id} must emit ${req}, got [${emitted.join(', ')}]`);
      assert.equal(seenEffects.has(req), false, `Combiner ${c.id} effect ${req} must be unique across all mechas`);
      seenEffects.add(req);
    }

    if (exp.closeRequired) {
      const closeTarget = eng.spawnEnemy('cube');
      closeTarget.x = combiner.x + 50;
      eng.projectiles = [];
      eng.slashes = [];
      eng.performAllyAttack(combiner, closeTarget);
      const closeEmitted = eng.slashes.map((s) => `slash:${s.kind}`);
      for (const req of exp.closeRequired) {
        assert.ok(closeEmitted.includes(req), `${c.id} close attack must emit ${req}`);
        assert.equal(seenEffects.has(req), false, `Combiner ${c.id} close effect ${req} must be unique`);
        seenEffects.add(req);
      }
    }

    if (exp.baseRequired) {
      eng.projectiles = [];
      eng.performAllyBaseAttack(combiner);
      const baseEmitted = eng.projectiles.map((p) => `proj:${p.kind}`);
      for (const req of exp.baseRequired) {
        assert.ok(baseEmitted.includes(req), `${c.id} base attack must emit ${req}`);
        assert.equal(seenEffects.has(req), false, `Combiner ${c.id} base effect ${req} must be unique`);
        seenEffects.add(req);
      }
    }

    if (exp.thirdHitRequired) {
      combiner.attackCount = 2;
      eng.slashes = [];
      eng.performAllyAttack(combiner, target);
      const thirdEmitted = eng.slashes.map((s) => `slash:${s.kind}`);
      for (const req of exp.thirdHitRequired) {
        assert.ok(thirdEmitted.includes(req), `${c.id} 3rd-hit attack must emit ${req}`);
        assert.equal(seenEffects.has(req), false, `Combiner ${c.id} 3rd-hit effect ${req} must be unique`);
        seenEffects.add(req);
      }
    }
  }

  // Verify every emitted projectile drawer exists in renderer.js and every slash/beam kind exists in vfxRenderer.js
  for (const eff of seenEffects) {
    const [cat, kind] = eff.split(':');
    if (cat === 'proj') {
      assert.ok(rendererSrc.includes(`${kind}(ctx,`), `Missing PROJECTILE_DRAWERS.${kind} in renderer.js`);
    } else if (cat === 'slash') {
      assert.ok(vfxSrc.includes(`sl.kind === '${kind}'`), `Missing drawSlash branch for ${kind} in vfxRenderer.js`);
    } else if (cat === 'beam') {
      assert.ok(vfxSrc.includes(`kind === '${kind}'`), `Missing drawBeam branch for ${kind} in vfxRenderer.js`);
    }
  }
});

test('PvZ dual-form mechas emit distinct form-specific projectiles and slashes', () => {
  const pvzCases = [
    { id: 'shield', form: 'beast', expected: 'slash:horn_gore' },
    { id: 'beam', form: 'beast', expected: 'proj:raptor_dart' },
    { id: 'missile', form: 'humanoid', expected: 'proj:buster_missile' },
    { id: 'funnel', form: 'beast', expected: 'proj:astral_plume' },
  ];

  for (const tc of pvzCases) {
    const save = createDefaultPvzSave();
    save.unlockedUnits = [...new Set([...save.unlockedUnits, tc.id])];
    save.deck = [...new Set([...save.deck, tc.id])].slice(0, 5);
    save.unitLevels[tc.id] = 5;
    save.unitForms[tc.id] = tc.form;

    const eng = new PvzBattleEngine(PVZ_STAGES[0], save, { render() {} }, {
      onHudUpdate() {},
      onExpGain() {},
      onKeyFeedback() {},
      onBattleEnd() {},
    });
    eng.running = true;
    eng.energy = 500;
    const cardIdx = eng.cards.findIndex((c) => c.def.id === tc.id);
    assert.ok(eng.placeMechaAt(1, 2, cardIdx));
    const mecha = eng.grid[1][2];
    const enemy = eng.spawnEnemy('cube', 1);
    enemy.x = 3.2;
    eng.projectiles = [];
    eng.slashes = [];

    eng.performMechaPassiveAction(mecha, enemy);
    const emitted = [
      ...eng.projectiles.map((p) => `proj:${p.kind}`),
      ...eng.slashes.map((s) => `slash:${s.kind}`),
    ];
    assert.ok(emitted.includes(tc.expected), `PvZ ${tc.id}(${tc.form}) must emit ${tc.expected}, got [${emitted.join(', ')}]`);
  }
});

test('getCombinerPreviewStats matches live BattleEngine spawn stats and renders on hangar card + info modal', () => {
  const expectedNames = {
    combine_magmasaur: ['熔岩帝王龍', '熔岩破城衝'],
    combine_skyphoenix: ['雷煌朱雀', '雷煌鳳羽雨'],
    combine_jadewyvern: ['翡翠雷翼龍', '疾電貫空砲'],
    combine_dragoon: ['緋紅龍騎士', '紅蓮龍騎斬'],
    combine_rexarmor: ['轟雷暴龍神', '暴龍碎星砲'],
    combine_hawkpaladin: ['翔鷹聖騎士', '翔翼雷槍衝'],
  };
  for (const [id, [name, sig]] of Object.entries(expectedNames)) {
    const def = MECHA_COMBINERS.find((c) => c.id === id);
    assert.ok(def, `${id} must exist`);
    assert.equal(def.name, name);
    assert.equal(def.signatureName, sig);
  }
  const hawkDef = MECHA_COMBINERS.find((c) => c.id === 'combine_hawkpaladin');

  // Locked save shows Lv.5 baseline preview; upgraded Lv.10 save scales up cleanly
  const freshSave = createDefaultSave();
  for (const c of MECHA_COMBINERS) {
    const baseStats = getCombinerPreviewStats(freshSave, c);
    assert.ok(baseStats && baseStats.maxHp > 0 && baseStats.atk > 0, `${c.id} preview stats must be positive`);
    assert.equal(baseStats.isBaselinePreview, true, `${c.id} should flag baseline preview when locked`);
    assert.equal(baseStats.avgLv, COMBINE_UNLOCK_LEVEL);
    assert.ok(baseStats.classPassive?.name && baseStats.classPassive?.desc, `${c.id} must expose class passive`);

    const starRows = getCombinerStarRows(c);
    assert.equal(starRows.length, 5, `${c.id} must return 5 star rows`);
    for (const row of starRows) {
      assert.ok(row.value >= 1 && row.value <= 5 && row.starsText.length === 5);
    }

    const lv10Save = makeReadySave(c.members, 10);
    const lv10Stats = getCombinerPreviewStats(lv10Save, c);
    assert.equal(lv10Stats.isBaselinePreview, false);
    assert.equal(lv10Stats.avgLv, 10);
    assert.ok(lv10Stats.maxHp > baseStats.maxHp && lv10Stats.atk > baseStats.atk, `${c.id} preview must scale at Lv.10`);
  }

  // Exact integer parity between preview stats and live BattleEngine summon (0 pilot points)
  const readySave = makeReadySave([{ id: 'shield', form: 'humanoid' }, { id: 'falcon', form: 'beast' }], 7);
  const preview = getCombinerPreviewStats(readySave, hawkDef);
  const engine = new BattleEngine(STAGES[0], readySave, createMockRenderer(), createCallbacks());
  engine.running = true;
  engine.energy = 500;
  engine.deployCard(engine.cards.findIndex((c) => c.def.id === 'shield'), true);
  engine.deployCard(engine.cards.findIndex((c) => c.def.id === 'falcon'), true);
  const spawned = completeCombineFlow(engine);
  assert.equal(spawned.maxHp, preview.maxHp, 'Preview maxHp must match live combiner maxHp');
  assert.equal(spawned.atk, preview.atk, 'Preview atk must match live combiner atk');
  assert.equal(spawned.def, preview.def, 'Preview def must match live combiner def');
  assert.equal(spawned.shieldHp, preview.shieldHp, 'Preview shieldHp must match live combiner shieldHp');

  // Verify hangar UI renders combiner stats on card and inside ? modal
  const mainSrc = fs.readFileSync(path.resolve('src/main.js'), 'utf8');
  assert.ok(mainSrc.includes('combine-unit-stats'), 'Hangar combiner cards must render stat chips');
  assert.ok(mainSrc.includes('getCombinerPreviewStats(save, c)'), 'Hangar must compute live combiner stats');
  assert.ok(mainSrc.includes('getCombinerStarRows(c)'), 'Combiner ? modal must render 5-axis star rows');
});

