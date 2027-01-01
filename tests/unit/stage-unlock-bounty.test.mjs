import test from 'node:test';
import assert from 'node:assert/strict';

import { STAGES, DEMON_STAGES, TRAINING_MODES } from '../../src/data/gameData.js';
import { STAGES as PVZ_STAGES } from '../../src/pvz/gameDataPvz.js';
import {
  createDefaultSave,
  getMaxClearedNormalStage,
  isNormalStageUnlocked,
  getMaxClearedDemonStage,
  isDemonStageUnlocked,
  isStageUnlocked,
  ensureDailyState,
  isDailyBountyStage,
  isDailyBountyActive,
  getDailyBountyBaseGold,
  claimDailyBounty,
  getStagePreviewGold,
  exportSaveCode,
  importSaveCode,
} from '../../src/engine/storage.js';
import { BattleEngine } from '../../src/engine/battle.js';
import {
  createDefaultSave as createPvzDefaultSave,
  getMaxClearedPvzStage,
  isPvzStageUnlocked,
} from '../../src/pvz/storagePvz.js';
import { BattleEngine as BattleEnginePvz } from '../../src/pvz/battlePvz.js';

function createStubRenderer() {
  return {
    groundY: 320,
    airY: 140,
    render() {},
    resize() {},
    setTheme() {},
    playCannonCutin() {},
    playEnemyCannonCutin() {},
  };
}

function createStubCallbacks() {
  const events = { end: null };
  return {
    events,
    callbacks: {
      onHudUpdate() {},
      onBattleEnd(res) { events.end = res; },
      onKeyFeedback() {},
      onExpGain() {},
    },
  };
}

test('Classic normal and demon stages unlock sequentially with legacy save compatibility', () => {
  const fresh = createDefaultSave();
  assert.equal(getMaxClearedNormalStage(fresh), 0);
  assert.equal(isNormalStageUnlocked(fresh, 1), true);
  assert.equal(isNormalStageUnlocked(fresh, 2), false);
  assert.equal(isStageUnlocked(fresh, STAGES[0]), true);
  assert.equal(isStageUnlocked(fresh, STAGES[1]), false);
  assert.equal(isStageUnlocked(fresh, TRAINING_MODES[0]), true);
  assert.equal(isStageUnlocked(fresh, DEMON_STAGES[0]), false);

  fresh.stageStars[1] = 2;
  assert.equal(isNormalStageUnlocked(fresh, 2), true);
  assert.equal(isNormalStageUnlocked(fresh, 3), false);

  // Legacy save that cleared stage 6 directly unlocks up to stage 7
  const legacyNormal = createDefaultSave();
  legacyNormal.stageStars = { 6: 1 };
  assert.equal(getMaxClearedNormalStage(legacyNormal), 6);
  assert.equal(isNormalStageUnlocked(legacyNormal, 7), true);
  assert.equal(isNormalStageUnlocked(legacyNormal, 8), false);

  // Clearing stage 9 unlocks Demon 1 only, then Demon stages unlock sequentially
  fresh.stageStars = { 1: 3, 2: 3, 3: 3, 4: 3, 5: 3, 6: 3, 7: 3, 8: 3 };
  assert.equal(isDemonStageUnlocked(fresh, 1), false);
  fresh.stageStars[9] = 1;
  assert.equal(isDemonStageUnlocked(fresh, 1), true);
  assert.equal(isDemonStageUnlocked(fresh, 2), false);
  fresh.demonStageStars[1] = 1;
  assert.equal(getMaxClearedDemonStage(fresh), 1);
  assert.equal(isDemonStageUnlocked(fresh, 2), true);
  assert.equal(isDemonStageUnlocked(fresh, 3), false);

  // Legacy save with Demon stars treats all Normal stages as cleared
  const legacyDemon = createDefaultSave();
  legacyDemon.demonStageStars = { 3: 2 };
  assert.equal(getMaxClearedNormalStage(legacyDemon), STAGES.length);
  assert.equal(isNormalStageUnlocked(legacyDemon, 9), true);
  assert.equal(isDemonStageUnlocked(legacyDemon, 4), true);
  assert.equal(isDemonStageUnlocked(legacyDemon, 5), false);
});

test('PvZ stages unlock sequentially with legacy save compatibility', () => {
  const save = createPvzDefaultSave();
  assert.equal(getMaxClearedPvzStage(save), 0);
  assert.equal(isPvzStageUnlocked(save, 1), true);
  assert.equal(isPvzStageUnlocked(save, 2), false);

  save.stageStars[1] = 3;
  assert.equal(isPvzStageUnlocked(save, 2), true);
  assert.equal(isPvzStageUnlocked(save, 3), false);

  const legacy = createPvzDefaultSave();
  legacy.stageStars = { 4: 1 };
  assert.equal(getMaxClearedPvzStage(legacy), 4);
  assert.equal(isPvzStageUnlocked(legacy, PVZ_STAGES[4].id), true);
});

test('defeat consolation scales with battle progress and blocks high-stage suicide farming', () => {
  // Classic Stage 1 repeat clear baseline
  const s1Save = createDefaultSave();
  s1Save.stageStars[1] = 3;
  const s1Cb = createStubCallbacks();
  const s1Eng = new BattleEngine(STAGES[0], s1Save, createStubRenderer(), s1Cb.callbacks);
  s1Eng.running = true;
  s1Eng.hits = 30;
  s1Eng.misses = 2;
  s1Eng.finishBattle(true);
  const s1RepeatWinGold = s1Cb.events.end.goldReward;

  // Classic final Normal stage (Stage 9): 0 hits defeat -> 0 gold
  const finalStage = STAGES[STAGES.length - 1];
  const sFinalSave = createDefaultSave();
  const sFinalAfkCb = createStubCallbacks();
  const sFinalAfk = new BattleEngine(finalStage, sFinalSave, createStubRenderer(), sFinalAfkCb.callbacks);
  sFinalAfk.running = true;
  sFinalAfk.hits = 0;
  sFinalAfk.finishBattle(false);
  assert.equal(sFinalAfkCb.events.end.goldReward, 0);

  // Classic final Normal stage: 25 hits, 0 kills, 0 enemy base damage -> strictly less than Stage 1 repeat win
  const sFinalSuicideCb = createStubCallbacks();
  const sFinalSuicide = new BattleEngine(finalStage, sFinalSave, createStubRenderer(), sFinalSuicideCb.callbacks);
  sFinalSuicide.running = true;
  sFinalSuicide.hits = 25;
  sFinalSuicide.misses = 0;
  sFinalSuicide.kills = 0;
  sFinalSuicide.enemyBaseHp = sFinalSuicide.enemyBaseMaxHp;
  sFinalSuicide.finishBattle(false);
  assert.ok(
    sFinalSuicideCb.events.end.goldReward < s1RepeatWinGold,
    `Stage ${finalStage.id} suicide defeat (${sFinalSuicideCb.events.end.goldReward}) must be below Stage 1 repeat win (${s1RepeatWinGold})`
  );

  // Classic final Normal stage: real fight (10 kills + 50% base HP damage) earns meaningfully more than 0-progress suicide, still far below victory
  const sFinalFightCb = createStubCallbacks();
  const sFinalFight = new BattleEngine(finalStage, sFinalSave, createStubRenderer(), sFinalFightCb.callbacks);
  sFinalFight.running = true;
  sFinalFight.hits = 25;
  sFinalFight.misses = 0;
  sFinalFight.kills = 10;
  sFinalFight.enemyBaseHp = sFinalFight.enemyBaseMaxHp * 0.5;
  sFinalFight.finishBattle(false);
  assert.ok(sFinalFightCb.events.end.goldReward > sFinalSuicideCb.events.end.goldReward * 2);
  assert.ok(sFinalFightCb.events.end.goldReward < finalStage.rewardGold * 0.25);

  // PvZ Stage 5: 0-progress suicide defeat earns much less than progressed wave defeat
  const pvzSave = createPvzDefaultSave();
  const pvzSuicideCb = createStubCallbacks();
  const pvzSuicide = new BattleEnginePvz(PVZ_STAGES[4], pvzSave, createStubRenderer(), pvzSuicideCb.callbacks);
  pvzSuicide.running = true;
  pvzSuicide.hits = 25;
  pvzSuicide.misses = 0;
  pvzSuicide.kills = 0;
  pvzSuicide.waveIndex = 0;
  pvzSuicide.finishBattle(false);

  const pvzFightCb = createStubCallbacks();
  const pvzFight = new BattleEnginePvz(PVZ_STAGES[4], pvzSave, createStubRenderer(), pvzFightCb.callbacks);
  pvzFight.running = true;
  pvzFight.hits = 25;
  pvzFight.misses = 0;
  pvzFight.kills = 10;
  pvzFight.waveIndex = pvzFight.waves.length;
  pvzFight.finishBattle(false);

  assert.ok(pvzSuicideCb.events.end.goldReward < 25);
  assert.ok(pvzFightCb.events.end.goldReward > pvzSuicideCb.events.end.goldReward * 3);
});

test('daily bounty rotates deterministically, pays high clear gold once per day, ignores defeats, and survives save codec round-trip', () => {
  // maxCleared < 2 never enables bounty
  const newbie = createDefaultSave();
  ensureDailyState(newbie, '2027-01-02');
  assert.equal(newbie.daily.bountyStageId, null);
  newbie.stageStars[1] = 3;
  ensureDailyState(newbie, '2027-01-02');
  assert.equal(newbie.daily.bountyStageId, null);

  // maxCleared === 9 picks deterministically from cleared normal stages
  const allNormalStars = { 1: 3, 2: 3, 3: 3, 4: 3, 5: 3, 6: 3, 7: 3, 8: 3, 9: 3 };
  const save = createDefaultSave();
  save.stageStars = { ...allNormalStars };
  ensureDailyState(save, '2027-01-02');
  const pickedDay1 = save.daily.bountyStageId;
  assert.ok(pickedDay1 >= 1 && pickedDay1 <= STAGES.length);

  // Same day re-check keeps same bounty stage
  ensureDailyState(save, '2027-01-02');
  assert.equal(save.daily.bountyStageId, pickedDay1);

  // Check across multiple days that bounty actually rotates
  const seen = new Set();
  for (let d = 1; d <= 20; d++) {
    const tmp = createDefaultSave();
    tmp.stageStars = { ...allNormalStars };
    const dateStr = `2027-01-${String(d).padStart(2, '0')}`;
    ensureDailyState(tmp, dateStr);
    seen.add(tmp.daily.bountyStageId);
  }
  assert.ok(seen.size >= 3, 'Daily bounty must rotate across multiple stages over 20 days');

  const bountyStage = STAGES.find((s) => s.id === pickedDay1);
  assert.equal(isDailyBountyStage(save, bountyStage, '2027-01-02'), true);
  assert.equal(isDailyBountyActive(save, bountyStage, '2027-01-02'), true);

  const bountyBase = getDailyBountyBaseGold(save, bountyStage);
  const finalRepeat = Math.round(STAGES[STAGES.length - 1].rewardGold * 0.55);
  assert.ok(bountyBase > finalRepeat, `Bounty base (${bountyBase}) must exceed final Normal repeat (${finalRepeat})`);
  assert.ok(bountyBase < DEMON_STAGES[0].rewardGold, `Bounty base (${bountyBase}) must stay below Demon 1 (${DEMON_STAGES[0].rewardGold})`);
  assert.equal(getStagePreviewGold(save, bountyStage, '2027-01-02'), bountyBase);

  // Defeat must not trigger or consume bounty
  const lossCb = createStubCallbacks();
  const lossEng = new BattleEngine(bountyStage, save, createStubRenderer(), lossCb.callbacks, { todayStr: '2027-01-02' });
  lossEng.running = true;
  lossEng.hits = 20;
  lossEng.finishBattle(false);
  assert.equal(lossCb.events.end.isDailyBounty, false);
  assert.equal(isDailyBountyActive(save, bountyStage, '2027-01-02'), true);

  // Victory triggers bounty without 0.55x repeat penalty
  const winCb = createStubCallbacks();
  const winEng = new BattleEngine(bountyStage, save, createStubRenderer(), winCb.callbacks, { todayStr: '2027-01-02' });
  winEng.running = true;
  winEng.hits = 40;
  winEng.misses = 5;
  winEng.finishBattle(true);
  assert.equal(winCb.events.end.isDailyBounty, true);
  assert.equal(winCb.events.end.repeatMult, 1.0);
  assert.ok(winCb.events.end.goldReward >= bountyBase);

  // Claiming bounty persists cleanly across save code export/import and resets preview to 0.55x repeat
  assert.equal(claimDailyBounty(save, bountyStage.id, '2027-01-02'), true);
  assert.equal(claimDailyBounty(save, bountyStage.id, '2027-01-02'), false);
  assert.equal(isDailyBountyActive(save, bountyStage, '2027-01-02'), false);
  assert.equal(getStagePreviewGold(save, bountyStage, '2027-01-02'), Math.round(bountyStage.rewardGold * 0.55));

  const code = exportSaveCode(save);
  const restored = importSaveCode(code);
  assert.equal(restored.daily.bountyStageId, pickedDay1);
  assert.equal(restored.daily.bountyClaimed, true);
});
