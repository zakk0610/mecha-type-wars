import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  STAGES,
  BASE_MAX_LEVEL,
  BASE_UPGRADE_COSTS,
  BASE_FORT_DEF,
  BASE_PASSIVE_MAX_LEVEL,
  BASE_PASSIVE_UPGRADE_COSTS,
  BASE_PASSIVE_SKILLS,
  PILOT_STATS,
  PARAGON_TRACKS,
} from '../../src/data/gameData.js';
import {
  createDefaultSave,
  exportSaveCode,
  importSaveCode,
  getBaseStats,
  getBaseUpgradeCost,
  upgradeBaseLevel,
  isBaseSkillUnlocked,
  getBaseSkillStats,
  getBaseSkillUpgradeCost,
  unlockBaseSkillWithGold,
  upgradeBaseSkillLevel,
} from '../../src/engine/storage.js';
import { BattleEngine } from '../../src/engine/battle.js';
import { buildBasePreviewData } from '../../src/ui/mechaPreviewModal.js';

function createStubRenderer() {
  return {
    groundY: 320,
    width: 1000,
    height: 440,
    render() {},
    resize() {},
  };
}

function createStubCallbacks() {
  let endPayload = null;
  return {
    callbacks: {
      onHudUpdate() {},
      onBattleEnd(payload) { endPayload = payload; },
      onKeyFeedback() {},
      onExpGain() {},
    },
    getEnd: () => endPayload,
  };
}

test('base fortress & gold-purchased passive defense skill definitions are well-formed and Vitality is mecha-only', () => {
  assert.equal(BASE_MAX_LEVEL, 10);
  assert.equal(BASE_UPGRADE_COSTS.length, 9);
  for (let i = 1; i < BASE_UPGRADE_COSTS.length; i++) {
    assert.ok(BASE_UPGRADE_COSTS[i] > BASE_UPGRADE_COSTS[i - 1], 'Base upgrade cost must strictly increase');
  }
  assert.equal(BASE_FORT_DEF.evolutions.length, 3);

  assert.equal(BASE_PASSIVE_MAX_LEVEL, 5);
  assert.equal(BASE_PASSIVE_UPGRADE_COSTS.length, 4);
  for (let i = 1; i < BASE_PASSIVE_UPGRADE_COSTS.length; i++) {
    assert.ok(BASE_PASSIVE_UPGRADE_COSTS[i] > BASE_PASSIVE_UPGRADE_COSTS[i - 1], 'Base skill upgrade cost must strictly increase');
  }
  assert.equal(BASE_PASSIVE_SKILLS.length, 3);
  const ids = new Set();
  for (const s of BASE_PASSIVE_SKILLS) {
    assert.ok(s.id && !ids.has(s.id));
    ids.add(s.id);
    assert.ok(s.unlockGold > 0, `Base passive skill ${s.id} must require gold purchase`);
    assert.equal(s.unlockStage, undefined, `Base passive skill ${s.id} must not auto-unlock by stage`);
    assert.ok(s.baseProcChance > 0 && s.baseProcChance < 1);
    assert.ok(s.cooldown > 0);
  }

  const defStat = PILOT_STATS.find((s) => s.id === 'def');
  assert.ok(defStat);
  assert.equal(defStat.desc.includes('基地'), false, 'Vitality stat desc must focus on mechas only');
  assert.equal(defStat.milestones[1].label.includes('基地'), false, 'Vitality 10-pt milestone must focus on mechas only');

  const bastion = PARAGON_TRACKS.find((p) => p.id === 'bastion');
  assert.ok(bastion);
  assert.equal(bastion.desc.includes('基地'), false, 'Bastion Paragon desc must focus on mechas only');
});

test('storage supports base fortress upgrades, gold-only base passive skill purchase/upgrade, sanitization, and save-code roundtrip', () => {
  const s = createDefaultSave();
  assert.equal(s.baseLevel, 1);
  assert.deepEqual(s.unlockedBaseSkills, []);
  assert.equal(isBaseSkillUnlocked(s, 'pulse'), false);

  // Cannot upgrade locked base passive skill
  s.gold = 9999;
  assert.equal(upgradeBaseSkillLevel(s, 'pulse'), false);

  // Upgrade base Lv.1 -> Lv.10 with gold, then reject past cap
  let spent = 0;
  for (let lv = 1; lv < BASE_MAX_LEVEL; lv++) {
    const cost = getBaseUpgradeCost(lv);
    spent += cost;
    assert.equal(upgradeBaseLevel(s), true);
    assert.equal(s.baseLevel, lv + 1);
  }
  assert.equal(s.gold, 9999 - spent);
  assert.equal(upgradeBaseLevel(s), false, 'Cannot upgrade base past Lv.10');

  const lv1 = getBaseStats(1);
  const lv5 = getBaseStats(5);
  const lv10 = getBaseStats(10);
  assert.equal(lv1.evoStage, 0);
  assert.equal(lv5.evoStage, 1);
  assert.equal(lv10.evoStage, 2);
  assert.ok(lv10.maxHp > lv5.maxHp && lv5.maxHp > lv1.maxHp);
  assert.ok(lv10.defense > lv5.defense && lv5.defense > lv1.defense);
  assert.ok(lv10.guardChance > lv5.guardChance && lv5.guardChance > lv1.guardChance);

  // Buy & upgrade a passive defense skill to max Lv.5
  s.gold = 5000;
  const pulseDef = BASE_PASSIVE_SKILLS.find((x) => x.id === 'pulse');
  assert.equal(unlockBaseSkillWithGold(s, 'pulse'), true);
  assert.equal(isBaseSkillUnlocked(s, 'pulse'), true);
  assert.equal(unlockBaseSkillWithGold(s, 'pulse'), false, 'Duplicate purchase must fail');
  let skillSpent = pulseDef.unlockGold;
  for (let lv = 1; lv < BASE_PASSIVE_MAX_LEVEL; lv++) {
    skillSpent += getBaseSkillUpgradeCost(lv);
    assert.equal(upgradeBaseSkillLevel(s, 'pulse'), true);
    assert.equal(s.baseSkillLevels.pulse, lv + 1);
  }
  assert.equal(s.gold, 5000 - skillSpent);
  assert.equal(upgradeBaseSkillLevel(s, 'pulse'), false, 'Cannot upgrade passive skill past Lv.5');

  const p1 = getBaseSkillStats('pulse', 1);
  const p5 = getBaseSkillStats('pulse', 5);
  assert.ok(p5.procChance > p1.procChance && p5.pushPower > p1.pushPower);

  // Save code roundtrip & dirty payload sanitization
  const code = exportSaveCode(s);
  const imported = importSaveCode(code);
  assert.equal(imported.baseLevel, BASE_MAX_LEVEL);
  assert.deepEqual(imported.unlockedBaseSkills, ['pulse']);
  assert.equal(imported.baseSkillLevels.pulse, BASE_PASSIVE_MAX_LEVEL);

  const sanitized = importSaveCode(exportSaveCode({
    level: 5,
    baseLevel: 999,
    unlockedBaseSkills: ['pulse', 'pulse', 'hacked_skill'],
    baseSkillLevels: { pulse: -5, barrier: 99, thunder: 'NaN' },
  }));
  assert.equal(sanitized.baseLevel, BASE_MAX_LEVEL);
  assert.deepEqual(sanitized.unlockedBaseSkills, ['pulse']);
  assert.equal(sanitized.baseSkillLevels.pulse, 1);
  assert.equal(sanitized.baseSkillLevels.barrier, BASE_PASSIVE_MAX_LEVEL);
  assert.equal(sanitized.baseSkillLevels.thunder, 1);
});

test('player base HP is independent of Vitality/Paragon, scales with baseLevel, and Vitality 10-pt milestone regenerates mecha shields', () => {
  const base1Save = createDefaultSave();
  base1Save.statPointsSpent.def = 20;
  base1Save.paragonPointsSpent.bastion = 20;
  const engDefOnly = new BattleEngine(STAGES[0], base1Save, createStubRenderer(), createStubCallbacks().callbacks);

  const plainSave = createDefaultSave();
  const engPlain = new BattleEngine(STAGES[0], plainSave, createStubRenderer(), createStubCallbacks().callbacks);

  assert.equal(
    engDefOnly.playerBaseMaxHp,
    engPlain.playerBaseMaxHp,
    'Pilot Vitality & Bastion Paragon must not alter playerBaseMaxHp'
  );
  assert.ok(
    engDefOnly.allyHpMult > engPlain.allyHpMult,
    'Pilot Vitality & Bastion Paragon must still scale mecha HP'
  );

  // Upgrading baseLevel increases playerBaseMaxHp, playerBaseDef, playerBaseGuardChance & baseEvoStage
  const lv10Save = createDefaultSave();
  lv10Save.baseLevel = 10;
  const engLv10 = new BattleEngine(STAGES[0], lv10Save, createStubRenderer(), createStubCallbacks().callbacks);
  assert.equal(engLv10.baseEvoStage, 2);
  assert.ok(engLv10.playerBaseMaxHp > engPlain.playerBaseMaxHp);
  assert.ok(engLv10.playerBaseDef > engPlain.playerBaseDef);
  assert.ok(engLv10.playerBaseGuardChance > engPlain.playerBaseGuardChance);

  // Vitality 10-pt milestone replenishes living ally shields while typing reactor is online (not playerBaseHp)
  engDefOnly.running = true;
  engDefOnly.reactorTimer = 5;
  engDefOnly.playerBaseHp = 500;
  const ally = engDefOnly.spawnAlly(engDefOnly.cards[0]);
  ally.shieldHp = 0;
  engDefOnly.update(1.0);
  assert.equal(engDefOnly.playerBaseHp, 500, 'Vitality 10-pt must not heal player base');
  assert.ok(ally.shieldHp > 0, 'Vitality 10-pt must regenerate ally shields while typing');
});

test('independent base defense mitigates incoming hits with guard roll and 20% minimum damage floor', () => {
  const save = createDefaultSave();
  save.baseLevel = 10; // def = 33, guardChance = 0.49
  const eng = new BattleEngine(STAGES[0], save, createStubRenderer(), createStubCallbacks().callbacks);
  eng.running = true;

  // Deterministic guard success (roll = 0.0)
  eng.baseDefenseRng = () => 0.0;
  const hpBeforeGuard = eng.playerBaseHp;
  eng.damagePlayerBase(60);
  const dmgOnGuard = hpBeforeGuard - eng.playerBaseHp;
  assert.equal(dmgOnGuard, 27, 'Lv.10 base guard success must subtract full defense (60 - 33 = 27)');
  assert.ok(eng.playerBaseBlockFlash > 0, 'Guard success must trigger block flash');

  // Deterministic guard failure (roll = 0.99 -> defense discounted to 40% = 13)
  eng.baseDefenseRng = () => 0.99;
  const hpBeforeFail = eng.playerBaseHp;
  eng.damagePlayerBase(60);
  const dmgOnFail = hpBeforeFail - eng.playerBaseHp;
  assert.ok(dmgOnFail > dmgOnGuard, 'Guard failure must take more damage than guard success');
  assert.equal(dmgOnFail, 47, 'Lv.10 base guard failure must apply 40% defense (60 - 13 = 47)');

  // Floor check: even small hit (20) vs 33 defense deals at least 20% (4) damage
  eng.baseDefenseRng = () => 0.0;
  const hpBeforeFloor = eng.playerBaseHp;
  eng.damagePlayerBase(20);
  assert.equal(hpBeforeFloor - eng.playerBaseHp, 4, 'Base defense must preserve 20% minimum damage floor');
});

test('gold-purchased base passive defense skills trigger probabilistically on hit, respect cooldowns & Anti-AFK', () => {
  // 1. Pulse skill: knocks back approaching enemy & enters cooldown
  const pulseSave = createDefaultSave();
  pulseSave.unlockedBaseSkills = ['pulse'];
  pulseSave.baseSkillLevels.pulse = 3;
  const pulseEng = new BattleEngine(STAGES[0], pulseSave, createStubRenderer(), createStubCallbacks().callbacks);
  pulseEng.running = true;
  pulseEng.reactorTimer = 5;
  pulseEng.baseDefenseRng = () => 0.01; // guarantee proc
  const nearEnemy = pulseEng.spawnEnemy('cube');
  nearEnemy.x = 180;
  pulseEng.damagePlayerBase(20);
  assert.equal(pulseEng.basePassiveTriggers, 1);
  assert.ok(pulseEng.baseSkillCds.pulse > 0, 'Pulse passive must enter cooldown after triggering');
  assert.ok(nearEnemy.kbTimer > 0, 'Pulse passive must knock back approaching enemy');

  // Second hit during cooldown must not re-trigger pulse
  pulseEng.damagePlayerBase(20);
  assert.equal(pulseEng.basePassiveTriggers, 1, 'Pulse passive must not double-trigger during cooldown');

  // 2. Barrier skill: builds base energy shield and absorbs part of subsequent hit
  const barrierSave = createDefaultSave();
  barrierSave.unlockedBaseSkills = ['barrier'];
  barrierSave.baseSkillLevels.barrier = 5;
  const barrierEng = new BattleEngine(STAGES[0], barrierSave, createStubRenderer(), createStubCallbacks().callbacks);
  barrierEng.running = true;
  barrierEng.reactorTimer = 5;
  barrierEng.baseDefenseRng = () => 0.01;
  barrierEng.damagePlayerBase(30);
  assert.ok(barrierEng.playerBaseShieldHp > 0, 'Barrier passive must grant player base energy shield');
  const shieldAfterProc = barrierEng.playerBaseShieldHp;
  const hpBeforeShieldHit = barrierEng.playerBaseHp;
  barrierEng.damagePlayerBase(100);
  assert.ok(barrierEng.playerBaseShieldHp < shieldAfterProc, 'Base shield must absorb subsequent hit');
  assert.ok(hpBeforeShieldHit - barrierEng.playerBaseHp < 94, 'Base shield must reduce HP loss');

  // 3. Thunder skill: zaps & slows front enemies
  const thunderSave = createDefaultSave();
  thunderSave.unlockedBaseSkills = ['thunder'];
  thunderSave.baseSkillLevels.thunder = 4;
  const thunderEng = new BattleEngine(STAGES[0], thunderSave, createStubRenderer(), createStubCallbacks().callbacks);
  thunderEng.running = true;
  thunderEng.reactorTimer = 5;
  thunderEng.baseDefenseRng = () => 0.01;
  const foe = thunderEng.spawnEnemy('tank');
  foe.x = 220;
  const foeHpBefore = foe.hp;
  thunderEng.damagePlayerBase(20);
  assert.ok(foe.hp < foeHpBefore, 'Thunder passive must deal counter damage to front enemy');
  assert.ok(foe.slowTimer > 0, 'Thunder passive must slow counter-hit enemy');

  // 4. Anti-AFK invariant: reactorTimer <= 0 disables base passive skills AND 0-typing Lv.10 base still loses
  const afkSave = createDefaultSave();
  afkSave.baseLevel = 10;
  afkSave.unlockedBaseSkills = ['pulse', 'barrier', 'thunder'];
  afkSave.baseSkillLevels = { pulse: 5, barrier: 5, thunder: 5 };
  const afkCb = createStubCallbacks();
  const afkEng = new BattleEngine(STAGES[0], afkSave, createStubRenderer(), afkCb.callbacks);
  afkEng.running = true;
  afkEng.reactorTimer = 0;
  afkEng.baseDefenseRng = () => 0.01;
  afkEng.damagePlayerBase(20);
  assert.equal(afkEng.basePassiveTriggers, 0, 'Base passive skills must stay offline when typing reactor is idle (Anti-AFK)');
  assert.equal(afkEng.playerBaseShieldHp, 0);

  // Full 0-typing simulation with Lv.10 base + maxed base passives still loses Stage 1
  for (let i = 0; i < 6000 && !afkCb.getEnd(); i++) {
    afkEng.update(0.05);
  }
  assert.ok(afkCb.getEnd() && afkCb.getEnd().victory === false, '0-typing AFK with maxed base must still lose Stage 1');
});

test('hangar UI wires base fortress panel, info modals, upgrade controls, and preview helper', () => {
  const mainSrc = fs.readFileSync(path.resolve('src/main.js'), 'utf8');
  for (const attr of [
    'data-base-preview',
    'data-base-info',
    'data-upgrade-base',
    'data-base-skill-info',
    'data-unlock-base-skill',
    'data-upgrade-base-skill',
  ]) {
    assert.ok(mainSrc.includes(attr), `src/main.js must wire ${attr}`);
  }
  const preview = buildBasePreviewData({ title: '天穹要塞王', level: 10, spriteUrl: 'base.webp' });
  assert.equal(preview.title, '天穹要塞王');
  assert.equal(preview.statusText, '10 級');
  assert.equal(buildBasePreviewData({ spriteUrl: '' }), null);
});
