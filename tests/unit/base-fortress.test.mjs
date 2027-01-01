import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  STAGES,
  DEMON_STAGES,
  BASE_MAX_LEVEL,
  FORTRESS_UPGRADES,
  BASE_FORT_DEF,
  BASE_PASSIVE_MAX_LEVEL,
  BASE_PASSIVE_UPGRADE_COSTS,
  BASE_PASSIVE_SKILLS,
  ENEMY_BASE_PASSIVE_SKILLS,
  getEnemyBasePassiveStats,
  PILOT_STATS,
  PARAGON_TRACKS,
} from '../../src/data/gameData.js';
import {
  createDefaultSave,
  exportSaveCode,
  importSaveCode,
  getBaseStats,
  getFortressUpgradeCost,
  upgradeFortressStat,
  isBaseSkillUnlocked,
  getBaseSkillStats,
  getBaseSkillUpgradeCost,
  unlockBaseSkillWithGold,
  upgradeBaseSkillLevel,
  isDemonModeUnlocked,
} from '../../src/engine/storage.js';
import { BattleEngine } from '../../src/engine/battle.js';
import { buildBasePreviewData } from '../../src/ui/mechaPreviewModal.js';
import {
  getBasePassiveIndicatorStates,
  getFortressAccessoryAnchors,
  drawPlayerBaseAccessories,
  drawPlayerBasePassiveBadges,
} from '../../src/engine/fortressAccessoryRenderer.js';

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

test('base fortress 3-track upgrades & gold-purchased passive defense skill definitions are well-formed and Vitality is mecha-only', () => {
  assert.equal(BASE_MAX_LEVEL, 45);
  assert.equal(BASE_FORT_DEF.baseDef, 0, 'Default fortress must have 0 defense');
  assert.equal(BASE_FORT_DEF.baseGuardChance, 0, 'Default fortress must have 0 block chance');
  assert.deepEqual(
    FORTRESS_UPGRADES.map((f) => [f.id, f.maxLevel]),
    [['hp', 20], ['def', 15], ['block', 10]]
  );
  for (const f of FORTRESS_UPGRADES) {
    for (let lv = 1; lv < f.maxLevel; lv++) {
      assert.ok(f.getCost(lv) > f.getCost(lv - 1), `Fortress ${f.id} cost must strictly increase`);
      assert.ok(f.getValue(lv) > f.getValue(lv - 1), `Fortress ${f.id} value must strictly increase`);
    }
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

test('storage supports 3-track base fortress upgrades, gold-only base passive skill purchase/upgrade, sanitization, and save-code roundtrip', () => {
  const s = createDefaultSave();
  assert.deepEqual(s.fortressLevels, { hp: 0, def: 0, block: 0 });
  assert.deepEqual(s.unlockedBaseSkills, []);
  assert.equal(isBaseSkillUnlocked(s, 'pulse'), false);

  // Zero default defense & zero default block at Lv.0
  const initStats = getBaseStats(s);
  assert.equal(initStats.maxHp, 900);
  assert.equal(initStats.armorPct, 0);
  assert.equal(initStats.blockChance, 0);
  assert.equal(initStats.evoStage, 0);

  // Cannot upgrade locked base passive skill
  s.gold = 50000;
  assert.equal(upgradeBaseSkillLevel(s, 'pulse'), false);

  // Upgrade all 3 independent tracks to their caps (20 / 15 / 10) with distinct gold costs
  let spent = 0;
  for (const [id, cap, expectedCost] of [['hp', 20, 16225], ['def', 15, 12475], ['block', 10, 8900]]) {
    let trackSpent = 0;
    for (let lv = 0; lv < cap; lv++) {
      trackSpent += getFortressUpgradeCost(id, lv);
      assert.equal(upgradeFortressStat(s, id), true);
      assert.equal(s.fortressLevels[id], lv + 1);
    }
    assert.equal(trackSpent, expectedCost, `Track ${id} total cost must match ${expectedCost}`);
    assert.equal(upgradeFortressStat(s, id), false, `Cannot upgrade ${id} past Lv.${cap}`);
    spent += trackSpent;
  }
  assert.equal(spent, 37600);
  assert.equal(s.gold, 50000 - spent);

  const midStats = getBaseStats({ hp: 10, def: 5, block: 0 });
  const maxStats = getBaseStats(s);
  assert.equal(midStats.evoStage, 1);
  assert.equal(maxStats.evoStage, 2);
  assert.equal(maxStats.visualTier, 3);
  assert.equal(maxStats.maxHp, 2500);
  assert.equal(maxStats.armorPct, 0.25);
  assert.equal(maxStats.blockChance, 0.35);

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

  // Save code roundtrip & dirty payload sanitization + legacy baseLevel migration
  const code = exportSaveCode(s);
  const imported = importSaveCode(code);
  assert.deepEqual(imported.fortressLevels, { hp: 20, def: 15, block: 10 });
  assert.deepEqual(imported.unlockedBaseSkills, ['pulse']);
  assert.equal(imported.baseSkillLevels.pulse, BASE_PASSIVE_MAX_LEVEL);

  const sanitized = importSaveCode(exportSaveCode({
    level: 5,
    fortressLevels: { hp: 999, def: -3, block: 42 },
    unlockedBaseSkills: ['pulse', 'pulse', 'hacked_skill'],
    baseSkillLevels: { pulse: -5, barrier: 99, thunder: 'NaN' },
  }));
  assert.deepEqual(sanitized.fortressLevels, { hp: 20, def: 0, block: 10 });
  assert.deepEqual(sanitized.unlockedBaseSkills, ['pulse']);
  assert.equal(sanitized.baseSkillLevels.pulse, 1);
  assert.equal(sanitized.baseSkillLevels.barrier, BASE_PASSIVE_MAX_LEVEL);
  assert.equal(sanitized.baseSkillLevels.thunder, 1);

  const legacyMigrated = importSaveCode(exportSaveCode({ level: 5, baseLevel: 7 }));
  assert.deepEqual(legacyMigrated.fortressLevels, { hp: 6, def: 6, block: 3 });
});

test('player base HP is independent of Vitality/Paragon, scales with fortressLevels, and Vitality 10-pt milestone regenerates mecha shields', () => {
  const base0Save = createDefaultSave();
  base0Save.statPointsSpent.def = 20;
  base0Save.paragonPointsSpent.bastion = 20;
  const engDefOnly = new BattleEngine(STAGES[0], base0Save, createStubRenderer(), createStubCallbacks().callbacks);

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

  // Upgrading fortressLevels increases playerBaseMaxHp, armorPct, blockChance & baseEvoStage
  const maxSave = createDefaultSave();
  maxSave.fortressLevels = { hp: 20, def: 15, block: 10 };
  const engMax = new BattleEngine(STAGES[0], maxSave, createStubRenderer(), createStubCallbacks().callbacks);
  assert.equal(engMax.baseEvoStage, 2);
  assert.equal(engMax.fortressVisualTier, 3);
  assert.ok(engMax.playerBaseMaxHp > engPlain.playerBaseMaxHp);
  assert.equal(engPlain.playerBaseArmorPct, 0);
  assert.equal(engPlain.playerBaseBlockChance, 0);
  assert.equal(engMax.playerBaseArmorPct, 0.25);
  assert.equal(engMax.playerBaseBlockChance, 0.35);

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

test('independent base defense starts at 0% with zero default block, mitigates when reactor active, and respects 25% damage floor', () => {
  // Default Lv.0 takes full 100% damage with zero block even when roll = 0
  const plain = new BattleEngine(STAGES[0], createDefaultSave(), createStubRenderer(), createStubCallbacks().callbacks);
  plain.running = true;
  plain.reactorTimer = 5;
  plain.baseDefenseRng = () => 0.0;
  const plainHp0 = plain.playerBaseHp;
  plain.damagePlayerBase(100);
  assert.equal(plainHp0 - plain.playerBaseHp, 100, 'Lv.0 base must take full raw damage with zero default defense/block');
  assert.equal(plain.playerBaseBlockFlash, 0, 'Lv.0 base must never trigger block flash');

  // Max fortress (25% armor, 35% block with 45% extra DR) with active reactor
  const save = createDefaultSave();
  save.fortressLevels = { hp: 20, def: 15, block: 10 };
  const eng = new BattleEngine(STAGES[0], save, createStubRenderer(), createStubCallbacks().callbacks);
  eng.running = true;
  eng.reactorTimer = 5;

  // Deterministic block success (roll = 0.0 -> 200 * 0.75 * 0.55 = 82.5 -> 83)
  eng.baseDefenseRng = () => 0.0;
  const hpBeforeBlock = eng.playerBaseHp;
  eng.damagePlayerBase(200);
  const dmgOnBlock = hpBeforeBlock - eng.playerBaseHp;
  assert.equal(dmgOnBlock, 83);
  assert.ok(eng.playerBaseBlockFlash > 0, 'Block success must trigger block flash');

  // Deterministic non-block (roll = 0.99 -> 200 * 0.75 = 150)
  eng.baseDefenseRng = () => 0.99;
  const hpBeforeNormal = eng.playerBaseHp;
  eng.damagePlayerBase(200);
  const dmgOnNormal = hpBeforeNormal - eng.playerBaseHp;
  assert.equal(dmgOnNormal, 150);
  assert.ok(dmgOnNormal > dmgOnBlock, 'Non-block must take more damage than block success');

  // AFK reactor sleep disables fortress armor & block completely
  eng.reactorTimer = 0;
  eng.baseDefenseRng = () => 0.0;
  const hpBeforeAfk = eng.playerBaseHp;
  eng.damagePlayerBase(200);
  assert.equal(hpBeforeAfk - eng.playerBaseHp, 200, 'Idle reactor must disable fortress defense and block');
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

  // 4. Anti-AFK invariant: reactorTimer <= 0 disables base passive skills AND 0-typing maxed fortress still loses
  const afkSave = createDefaultSave();
  afkSave.fortressLevels = { hp: 20, def: 15, block: 10 };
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
    'data-fortress-info',
    'data-upgrade-fortress',
    'data-base-skill-info',
    'data-unlock-base-skill',
    'data-upgrade-base-skill',
  ]) {
    assert.ok(mainSrc.includes(attr), `src/main.js must wire ${attr}`);
  }
  const preview0 = buildBasePreviewData({ title: '星鋼指揮堡', level: 0, maxLevel: 45, spriteUrl: 'base.webp' });
  assert.equal(preview0.title, '星鋼指揮堡');
  assert.equal(preview0.statusText, '強化 0/45');
  const preview = buildBasePreviewData({ title: '天穹要塞王', level: 30, maxLevel: 45, spriteUrl: 'base.webp' });
  assert.equal(preview.title, '天穹要塞王');
  assert.equal(preview.statusText, '強化 30/45');
  assert.equal(buildBasePreviewData({ spriteUrl: '' }), null);
  const blockTrack = FORTRESS_UPGRADES.find((f) => f.id === 'block');
  assert.notEqual(blockTrack?.icon, '🔰', 'Fortress block track must not reuse the rookie badge icon');
});

test('Demon Stage 1 strictly exceeds Normal Stage 8 in difficulty, enemy base defense/passives, and rewardGold, with monotonic Demon 1-6 scaling', () => {
  const n8 = STAGES[STAGES.length - 1];
  const d1 = DEMON_STAGES[0];
  const skillSum = (st) => Object.values(st.enemyBaseSkills || {}).reduce((a, b) => a + b, 0);

  assert.equal(ENEMY_BASE_PASSIVE_SKILLS.length, 3);
  assert.ok(d1.enemyBaseHp > n8.enemyBaseHp, 'Demon 1 enemyBaseHp must strictly exceed Normal 8');
  assert.ok(d1.enemyStatScale > n8.enemyStatScale, 'Demon 1 enemyStatScale must strictly exceed Normal 8');
  assert.ok(d1.enemyBaseDef > n8.enemyBaseDef, 'Demon 1 enemyBaseDef must strictly exceed Normal 8');
  assert.ok(d1.enemyBaseGuardChance > n8.enemyBaseGuardChance, 'Demon 1 enemyBaseGuardChance must strictly exceed Normal 8');
  assert.ok(skillSum(d1) > skillSum(n8), 'Demon 1 enemy base passive skill total level must exceed Normal 8');
  assert.ok(d1.rewardGold > n8.rewardGold, 'Demon 1 rewardGold must strictly exceed Normal 8');
  assert.ok(d1.enemyUltCooldown < n8.enemyUltCooldown, 'Demon 1 cannon cooldown must be tighter than Normal 8');

  // Strict monotonic scaling across Normal 1->8 and Demon 1->6
  for (let i = 1; i < STAGES.length; i++) {
    assert.ok(STAGES[i].enemyBaseDef > STAGES[i - 1].enemyBaseDef, `Stage ${STAGES[i].id} enemyBaseDef must increase`);
    assert.ok(STAGES[i].enemyBaseGuardChance > STAGES[i - 1].enemyBaseGuardChance, `Stage ${STAGES[i].id} guardChance must increase`);
    assert.ok(STAGES[i].rewardGold > STAGES[i - 1].rewardGold, `Stage ${STAGES[i].id} rewardGold must increase`);
  }
  for (let i = 1; i < DEMON_STAGES.length; i++) {
    assert.ok(DEMON_STAGES[i].enemyBaseHp > DEMON_STAGES[i - 1].enemyBaseHp, `Demon ${i + 1} enemyBaseHp must strictly increase`);
    assert.ok(DEMON_STAGES[i].enemyStatScale > DEMON_STAGES[i - 1].enemyStatScale, `Demon ${i + 1} enemyStatScale must strictly increase`);
    assert.ok(DEMON_STAGES[i].enemyBaseDef > DEMON_STAGES[i - 1].enemyBaseDef, `Demon ${i + 1} enemyBaseDef must strictly increase`);
    assert.ok(DEMON_STAGES[i].enemyBaseGuardChance > DEMON_STAGES[i - 1].enemyBaseGuardChance, `Demon ${i + 1} guardChance must strictly increase`);
    assert.ok(DEMON_STAGES[i].rewardGold > DEMON_STAGES[i - 1].rewardGold, `Demon ${i + 1} rewardGold must strictly increase`);
  }

  // Demon unlock gate requires Normal Stage 9 clear (or existing legacy Demon stars)
  const fresh = createDefaultSave();
  fresh.stageStars = { 1: 3, 2: 3, 3: 3, 4: 3, 5: 3, 6: 3, 7: 3, 8: 3 };
  assert.equal(isDemonModeUnlocked(fresh), false, 'Clearing only up to Stage 8 must not unlock Demon mode');
  fresh.stageStars[9] = 1;
  assert.equal(isDemonModeUnlocked(fresh), true, 'Clearing Stage 9 must unlock Demon mode');

  const legacy = createDefaultSave();
  legacy.demonStageStars = { 1: 1 };
  assert.equal(isDemonModeUnlocked(legacy), true, 'Legacy save with existing Demon stars must stay unlocked');
});

test('enemy base applies independent defense/guard with 20% floor, armorPen, and fires probabilistic passive skills with anti-stall locks', () => {
  // 1. Defense + guard roll + 20% minimum floor on Normal Stage 8 (def=24, guard=0.34)
  const save = createDefaultSave();
  const eng = new BattleEngine(STAGES[7], save, createStubRenderer(), createStubCallbacks().callbacks);
  eng.running = true;
  eng.enemyBaseSkillConfigs = []; // isolate defense first

  eng.enemyBaseDefenseRng = () => 0.0; // guard success
  const hpBeforeGuard = eng.enemyBaseHp;
  eng.damageEnemyBase(100, false);
  const dmgGuard = hpBeforeGuard - eng.enemyBaseHp;
  assert.equal(dmgGuard, 76, 'Stage 8 enemy base guard success must subtract full defense (100 - 24 = 76)');
  assert.ok(eng.enemyBaseBlockFlash > 0);

  eng.enemyBaseDefenseRng = () => 0.99; // guard failure (40% defense -> 10)
  const hpBeforeFail = eng.enemyBaseHp;
  eng.damageEnemyBase(100, false);
  const dmgFail = hpBeforeFail - eng.enemyBaseHp;
  assert.ok(dmgFail > dmgGuard, 'Enemy base guard failure must take more damage than guard success');

  // Minimum 20% damage floor check
  eng.enemyBaseDefenseRng = () => 0.0;
  const hpBeforeFloor = eng.enemyBaseHp;
  eng.damageEnemyBase(20, false);
  assert.equal(hpBeforeFloor - eng.enemyBaseHp, 4, 'Enemy base defense must keep 20% minimum damage floor');

  // 2. Passive skills: pulse knocks back front allies, global 2.0s buffer blocks instant chain-procs
  const pulseEng = new BattleEngine(STAGES[1], createDefaultSave(), createStubRenderer(), createStubCallbacks().callbacks);
  pulseEng.running = true;
  pulseEng.enemyBaseDefenseRng = () => 0.01;
  const frontAlly = pulseEng.spawnAlly(pulseEng.cards[0]);
  frontAlly.x = 760;
  pulseEng.damageEnemyBase(40, false);
  assert.equal(pulseEng.enemyBasePassiveTriggers, 1);
  assert.ok(frontAlly.kbTimer > 0, 'Enemy base pulse passive must knock back front ally');
  assert.ok(pulseEng.enemyBasePassiveGlobalCd > 0, 'Enemy base passive must trigger 2s global buffer cooldown');

  // Immediate follow-up hit during global buffer must not trigger another passive
  pulseEng.damageEnemyBase(40, false);
  assert.equal(pulseEng.enemyBasePassiveTriggers, 1);

  // 3. Barrier passive + anti-stall locks (no re-stacking while shield > 0, and skipped while Demon Boss lives)
  const d1Eng = new BattleEngine(DEMON_STAGES[0], createDefaultSave(), createStubRenderer(), createStubCallbacks().callbacks);
  d1Eng.running = true;
  d1Eng.enemyBaseDefenseRng = () => 0.01;
  d1Eng.enemyBaseSkillConfigs = [getEnemyBasePassiveStats('barrier', 3, DEMON_STAGES[0])];

  // With Demon Boss alive -> barrier must NOT trigger
  const boss = d1Eng.spawnEnemy('runner', DEMON_STAGES[0].bossScaleBoost, true);
  assert.ok(boss && boss.isBoss);
  d1Eng.damageEnemyBase(100, false);
  assert.equal(d1Eng.enemyBaseShieldHp, 0, 'Enemy barrier passive must be paused while Demon Boss barrier is active');

  // Clear Demon Boss -> barrier triggers and absorbs subsequent damage
  boss.hp = 0;
  d1Eng.enemies = [];
  d1Eng.enemyBasePassiveGlobalCd = 0;
  d1Eng.damageEnemyBase(100, false);
  assert.ok(d1Eng.enemyBaseShieldHp > 0, 'Enemy barrier passive must create shield once Demon Boss is cleared');
  const shieldBefore = d1Eng.enemyBaseShieldHp;
  d1Eng.damageEnemyBase(300, false);
  assert.ok(d1Eng.enemyBaseShieldHp < shieldBefore, 'Enemy barrier shield must absorb subsequent siege hit');

  // 4. Thunder passive damages & shocks front allies
  const thunderEng = new BattleEngine(STAGES[5], createDefaultSave(), createStubRenderer(), createStubCallbacks().callbacks);
  thunderEng.running = true;
  thunderEng.enemyBaseDefenseRng = () => 0.01;
  thunderEng.enemyBaseSkillConfigs = [getEnemyBasePassiveStats('thunder', 2, STAGES[5])];
  const striker = thunderEng.spawnAlly(thunderEng.cards[0]);
  striker.x = 720;
  const allyHpBefore = striker.hp;
  thunderEng.damageEnemyBase(40, false);
  assert.ok(striker.hp < allyHpBefore, 'Enemy thunder passive must damage front attacking ally');
  assert.ok(striker.shockTimer > 0, 'Enemy thunder passive must apply shockTimer to front ally');
});

test('Demon Stage 1 clear bonus EXP and gold strictly exceed final Normal stage and scale monotonically through Demon 6', () => {
  const finishFor = (stage, victory = true) => {
    const save = createDefaultSave();
    save.settings.difficulty = 'combo';
    save.settings.kbMode = 'guide';
    const res = createStubCallbacks();
    const eng = new BattleEngine(stage, save, createStubRenderer(), res.callbacks);
    eng.running = true;
    eng.hits = 40;
    eng.misses = 2;
    eng.finishBattle(victory);
    return res.getEnd();
  };

  const finalNormal = STAGES[STAGES.length - 1];
  const nLastRes = finishFor(finalNormal, true);
  const d1Res = finishFor(DEMON_STAGES[0], true);

  assert.ok(
    d1Res.bonusExp > nLastRes.bonusExp,
    `Demon 1 bonusExp (${d1Res.bonusExp}) must strictly exceed final Normal stage (${nLastRes.bonusExp})`
  );
  assert.ok(
    d1Res.goldReward > nLastRes.goldReward,
    `Demon 1 goldReward (${d1Res.goldReward}) must strictly exceed final Normal stage (${nLastRes.goldReward})`
  );

  let prevExp = d1Res.bonusExp;
  let prevGold = d1Res.goldReward;
  for (let i = 1; i < DEMON_STAGES.length; i++) {
    const cur = finishFor(DEMON_STAGES[i], true);
    assert.ok(cur.bonusExp > prevExp, `Demon ${i + 1} bonusExp must strictly increase`);
    assert.ok(cur.goldReward > prevGold, `Demon ${i + 1} goldReward must strictly increase`);
    prevExp = cur.bonusExp;
    prevGold = cur.goldReward;
  }

  // Defeat consolation bonus EXP stays low to prevent AFK defeat farming
  const d1Loss = finishFor(DEMON_STAGES[0], false);
  assert.ok(d1Loss.bonusExp <= 10, 'Demon defeat consolation bonusExp must stay low to prevent defeat farming');
});

test('getBasePassiveIndicatorStates tracks dormant/ready/triggered/cooldown and BattleEngine.baseSkillFlashes decays', () => {
  const lockedSave = createDefaultSave();
  const lockedEng = new BattleEngine(STAGES[0], lockedSave, {
    groundY: 320,
    airY: 140,
    render() {},
  }, {
    onHudUpdate() {},
    onBattleEnd() {},
    onKeyFeedback() {},
    onExpGain() {},
  });
  assert.deepEqual(getBasePassiveIndicatorStates(lockedEng), [], 'No passives unlocked must yield empty indicator list');

  const save = createDefaultSave();
  save.unlockedBaseSkills = ['pulse', 'barrier', 'thunder'];
  const eng = new BattleEngine(STAGES[0], save, {
    groundY: 320,
    airY: 140,
    render() {},
  }, {
    onHudUpdate() {},
    onBattleEnd() {},
    onKeyFeedback() {},
    onExpGain() {},
  });
  eng.running = true;
  eng.enemies = [];
  eng.allies = [];
  eng.waveStates = [];
  eng.reactorTimer = 0;

  const dormant = getBasePassiveIndicatorStates(eng);
  assert.equal(dormant.length, 3);
  assert.ok(dormant.every((x) => x.status === 'dormant'), 'Dormant reactor must mark all indicators dormant');

  eng.reactorTimer = 5;
  const ready = getBasePassiveIndicatorStates(eng);
  assert.ok(ready.every((x) => x.status === 'ready' && x.readyRatio === 1), 'Active reactor with 0 cd must mark all ready');

  eng.baseDefenseRng = () => 0;
  const fired = eng.triggerBasePassiveDefense();
  assert.equal(fired, 'pulse');
  assert.equal(eng.baseSkillFlashes.pulse, 0.45);

  const triggered = getBasePassiveIndicatorStates(eng);
  const pulseTrig = triggered.find((x) => x.id === 'pulse');
  assert.equal(pulseTrig.status, 'triggered');
  assert.equal(triggered.find((x) => x.id === 'barrier').status, 'ready');

  eng.update(0.5);
  assert.equal(eng.baseSkillFlashes.pulse, 0, 'Flash timer must decay to 0 after 0.5s');
  const cooling = getBasePassiveIndicatorStates(eng).find((x) => x.id === 'pulse');
  assert.equal(cooling.status, 'cooldown');
  assert.ok(cooling.readyRatio > 0 && cooling.readyRatio < 1, `Expected partial cooldown recovery, got ${cooling.readyRatio}`);
});

test('drawPlayerBaseAccessories & drawPlayerBasePassiveBadges render cleanly headless with zero shadowBlur', () => {
  const createMockCtx = () => {
    let drawOps = 0;
    let maxShadowBlur = 0;
    const noop = () => {};
    return {
      get drawOps() { return drawOps; },
      get maxShadowBlur() { return maxShadowBlur; },
      set shadowBlur(v) { if (v > maxShadowBlur) maxShadowBlur = v; },
      get shadowBlur() { return maxShadowBlur; },
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      globalAlpha: 1,
      beginPath: noop,
      closePath: noop,
      moveTo: noop,
      lineTo: noop,
      arc: noop,
      arcTo: noop,
      quadraticCurveTo: noop,
      roundRect: noop,
      fill() { drawOps += 1; },
      stroke() { drawOps += 1; },
    };
  };

  // Unlocked none -> zero draw calls
  const emptyCtx = createMockCtx();
  drawPlayerBaseAccessories(emptyCtx, 166, { baseSkillConfigs: [] });
  drawPlayerBasePassiveBadges(emptyCtx, 37, -147, { baseSkillConfigs: [] });
  assert.equal(emptyCtx.drawOps, 0, 'Empty passive config must perform zero draw calls');

  const baseState = {
    time: 2.3,
    baseEvoStage: 0,
    reactorTimer: 4,
    playerBaseShieldHp: 120,
    baseSkillConfigs: [
      { id: 'pulse', cooldown: 5.5 },
      { id: 'barrier', cooldown: 6.5 },
      { id: 'thunder', cooldown: 6.0 },
    ],
    baseSkillCds: { pulse: 0, barrier: 3.25, thunder: 0 },
    baseSkillFlashes: { pulse: 0.3, barrier: 0, thunder: 0 },
  };

  for (const evo of [0, 1, 2]) {
    const size = 166 + evo * 12;
    const anchors = getFortressAccessoryAnchors(evo, size);
    assert.ok(anchors.pulse.x > 0 && anchors.barrier.x < 0 && anchors.thunder.y < -size * 0.5);

    const ctx = createMockCtx();
    drawPlayerBaseAccessories(ctx, size, { ...baseState, baseEvoStage: evo });
    drawPlayerBasePassiveBadges(ctx, 37, -size * 0.92 + 5.5, { ...baseState, baseEvoStage: evo });
    assert.ok(ctx.drawOps > 20, `Expected draw ops for evo ${evo}, got ${ctx.drawOps}`);
    assert.equal(ctx.maxShadowBlur, 0, 'Hot-loop fortress overlays must never use shadowBlur');
  }

  // Dormant state also renders muted hardware without shadowBlur
  const dormantCtx = createMockCtx();
  drawPlayerBaseAccessories(dormantCtx, 190, { ...baseState, baseEvoStage: 2, reactorTimer: 0, baseSkillFlashes: {} });
  drawPlayerBasePassiveBadges(dormantCtx, 37, -169, { ...baseState, baseEvoStage: 2, reactorTimer: 0, baseSkillFlashes: {} });
  assert.ok(dormantCtx.drawOps > 15);
  assert.equal(dormantCtx.maxShadowBlur, 0);
});
