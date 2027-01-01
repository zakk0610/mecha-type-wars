import test from 'node:test';
import assert from 'node:assert/strict';

import { STAGES, MECHA_UNITS } from '../../src/data/gameData.js';
import { TALENT_TREES as PVZ_TALENT_TREES } from '../../src/pvz/gameDataPvz.js';
import { generateUniquePrompt } from '../../src/data/keyboardMap.js';
import { BattleEngine } from '../../src/engine/battle.js';
import { SoundEngine } from '../../src/engine/audio.js';
import {
  createDefaultSave as createClassicSave,
  getDominantTalentBranch as getClassicDominantBranch,
} from '../../src/engine/storage.js';
import {
  createDefaultSave as createPvzSave,
  exportSaveCode as exportPvzSaveCode,
  importSaveCode as importPvzSaveCode,
  getDominantTalentBranch as getPvzDominantBranch,
} from '../../src/pvz/storagePvz.js';

function createStubRenderer() {
  return {
    groundY: 320,
    airY: 145,
    renderCount: 0,
    render() {
      this.renderCount += 1;
    },
  };
}

test('P0 #1: finishBattle is non-reentrant and stops update() when both bases hit 0 on the same frame', () => {
  const save = createClassicSave();
  const renderer = createStubRenderer();
  const endCalls = [];
  const engine = new BattleEngine(STAGES[0], save, renderer, {
    onHudUpdate() {},
    onBattleEnd(res) { endCalls.push(res); },
    onKeyFeedback() {},
    onExpGain() {},
  });

  engine.running = true;
  engine.reactorTimer = 5;
  engine.enemies = [];
  engine.allies = [];
  engine.waveStates = [];

  // Place an ally in range of a 1-HP enemy base AND an enemy in range of a 1-HP player base
  engine.enemyBaseHp = 1;
  engine.playerBaseHp = 1;
  const ally = engine.spawnAlly(engine.cards[0]);
  ally.x = 930;
  ally.attackCd = 0;

  const enemy = engine.spawnEnemy('cube');
  enemy.x = 50;
  enemy.attackCd = 0;

  engine.update(0.05);

  assert.equal(endCalls.length, 1, 'onBattleEnd must be invoked strictly once when both bases could fall on the same frame');
  assert.equal(endCalls[0].victory, true, 'Victory from ally phase must win and skip enemy phase');
  assert.equal(engine.playerBaseHp, 1, 'Enemy phase must not execute after battle ended in ally phase');

  // Direct re-entrant calls after stop must be ignored
  engine.finishBattle(false);
  engine.finishBattle(true);
  assert.equal(endCalls.length, 1, 'Subsequent finishBattle calls must be no-ops');
});

test('P0 #2 & R2: storagePvz importSaveCode sanitizes keyStats against XSS keys and null values', () => {
  const rawSave = createPvzSave();
  rawSave.keyStats = {
    '<img src=x onerror=alert(1)>': { hits: 50, misses: 10 },
    '__proto__': { hits: 99, misses: 1 },
    KeyA: null,
    KeyS: 'corrupt',
    KeyF: { hits: 20, misses: -4, blindHits: 999, recent: [1, 0, 'truthy', 0, 1] },
  };

  const code = exportPvzSaveCode(rawSave);
  const imported = importPvzSaveCode(code);

  assert.equal(imported.keyStats['<img src=x onerror=alert(1)>'], undefined, 'Arbitrary HTML key must be stripped');
  assert.equal(imported.keyStats.KeyA, undefined, 'Null keyStats entry must be dropped');
  assert.equal(imported.keyStats.KeyS, undefined, 'Non-object keyStats entry must be dropped');
  assert.deepEqual(imported.keyStats.KeyF, {
    hits: 20,
    misses: 0,
    blindHits: 20,
    recent: [1, 0, 1, 0, 1],
  }, 'Valid keyStats entry must be clamped and normalized');

  // Verify PvZ-bound getDominantTalentBranch and Classic optional trees param
  const pvzSave = createPvzSave();
  pvzSave.talents = ['b1', 'b2'];
  assert.equal(getPvzDominantBranch(pvzSave), 'ironwall');
  assert.equal(getClassicDominantBranch(pvzSave, PVZ_TALENT_TREES), 'ironwall');
});

test('P0 #3: SoundEngine.speak guards BGM ducking with speechSeq against async stale onend', () => {
  const prevWindow = globalThis.window;
  const prevUtterance = globalThis.SpeechSynthesisUtterance;
  const spokenUtterances = [];
  let cancelCount = 0;

  class MockUtterance {
    constructor(text) {
      this.text = text;
      this.lang = '';
      this.voice = null;
      this.rate = 1;
      this.volume = 1;
      this.onend = null;
      this.onerror = null;
    }
  }

  globalThis.SpeechSynthesisUtterance = MockUtterance;
  globalThis.window = {
    speechSynthesis: {
      cancel() {
        cancelCount += 1;
      },
      speak(u) {
        spokenUtterances.push(u);
      },
      getVoices() {
        return [{ lang: 'zh-TW', name: 'TW' }, { lang: 'en-US', name: 'US' }];
      },
    },
  };

  try {
    const se = new SoundEngine();
    se.ttsEnabled = true;
    se.muted = false;

    se.speak('閃電', 'zh');
    assert.equal(spokenUtterances.length, 1);
    const u1 = spokenUtterances[0];
    const u1OldOnEnd = u1.onend;
    assert.equal(se.isDucking, true, 'First utterance must duck BGM');

    // Second utterance cancels first and starts new ducking window
    se.speak('光束', 'zh');
    assert.equal(spokenUtterances.length, 2);
    assert.equal(cancelCount, 2);
    assert.equal(u1.onend, null, 'Previous utterance onend must be detached before cancel');
    assert.equal(se.isDucking, true, 'Second utterance must keep BGM ducked');

    // Simulate browser firing stale u1 onend asynchronously AFTER u2 started
    u1OldOnEnd();
    assert.equal(se.isDucking, true, 'Stale onend from cancelled utterance must NOT restore BGM ducking');

    // Active u2 ends -> restores BGM
    spokenUtterances[1].onend();
    assert.equal(se.isDucking, false, 'Active utterance onend must restore BGM ducking');
  } finally {
    globalThis.window = prevWindow;
    globalThis.SpeechSynthesisUtterance = prevUtterance;
  }
});

test('P1 #9 & P2: findBacklineEnemy prioritizes artillery > boss > farthest and saber throttles dashCd on miss', () => {
  const save = createClassicSave();
  save.unlockedUnits.push('saber');
  save.deck = ['saber'];
  const engine = new BattleEngine(STAGES[0], save, createStubRenderer(), {
    onHudUpdate() {},
    onBattleEnd() {},
    onKeyFeedback() {},
    onExpGain() {},
  });
  engine.running = true;
  engine.reactorTimer = 5;
  engine.enemies = [];
  engine.allies = [];
  engine.waveStates = [];

  const saberDef = MECHA_UNITS.find((u) => u.id === 'saber');
  const saber = engine.spawnAlly({ def: saberDef, lv: 2, evoStage: 0, form: 'humanoid' });
  saber.x = 200;
  saber.dashCd = 0;

  // No enemies -> saber sets dashCd = 0.25 retry throttle instead of staying 0
  engine.update(0.05);
  assert.equal(saber.dashCd, 0.25, 'Saber must set dashCd = 0.25 when no backline target is available');

  // Priority check: artillery > boss > normal farthest
  const e1 = engine.spawnEnemy('cube');
  e1.x = 500;
  const e2 = engine.spawnEnemy('boss', 1, true);
  e2.x = 420;
  const e3 = engine.spawnEnemy('artillery');
  e3.x = 350;
  assert.equal(engine.findBacklineEnemy(200, 360), e3, 'Artillery must take highest backline priority');
  e3.hp = 0;
  assert.equal(engine.findBacklineEnemy(200, 360), e2, 'Boss must take priority over normal farthest mob');
  e2.hp = 0;
  assert.equal(engine.findBacklineEnemy(200, 360), e1, 'Normal farthest mob is selected otherwise');
});

test('P2: shockwaves cap at 32 and keyboardMap memoizes static pools and handles weak mode', () => {
  const save = createClassicSave();
  const engine = new BattleEngine(STAGES[0], save, createStubRenderer(), {
    onHudUpdate() {},
    onBattleEnd() {},
    onKeyFeedback() {},
    onExpGain() {},
  });
  for (let i = 0; i < 60; i++) {
    engine.spawnShockwave(100 + i, 200, '#facc15', 40);
  }
  assert.equal(engine.shockwaves.length, 32, 'Shockwaves must be capped at 32');

  const p1 = generateUniquePrompt('zh', 'combo', 2, new Set(), false, { zone: 'home' });
  const p2 = generateUniquePrompt('zh', 'weak', 2, new Set(), false, {
    zone: 'weak',
    keyStats: { KeyF: { hits: 1, misses: 5, blindHits: 0, recent: [0, 0, 0] } },
  });
  assert.ok(p1 && p1.keys.length > 0);
  assert.ok(p2 && p2.keys.length > 0);

  // Session-level recentPromptKeys carries across BattleEngine instances and records gimmick prompts
  const sharedRecent = [];
  const engineA = new BattleEngine(STAGES[0], save, createStubRenderer(), {
    recentPromptKeys: sharedRecent,
    onHudUpdate() {},
    onBattleEnd() {},
    onKeyFeedback() {},
    onExpGain() {},
  });
  const beforeCount = sharedRecent.length;
  engineA.spawnStageGimmickTarget('naval_core', 500);
  assert.equal(sharedRecent.length, beforeCount + 1, 'Gimmick prompt must record into shared recentPromptKeys');

  const engineB = new BattleEngine(STAGES[0], save, createStubRenderer(), {
    recentPromptKeys: sharedRecent,
    onHudUpdate() {},
    onBattleEnd() {},
    onKeyFeedback() {},
    onExpGain() {},
  });
  assert.equal(engineB.recentPromptKeys, sharedRecent, 'Next battle must reuse session recentPromptKeys');
});

test('finishBattle renders final 0-HP frame and emits final HUD before onBattleEnd', () => {
  // Defeat: player base drops from high HP to 0 in one hit
  {
    const save = createClassicSave();
    const events = [];
    const renderer = {
      groundY: 320,
      airY: 145,
      render(state) {
        events.push({ type: 'render', playerBaseHp: state.playerBaseHp, enemyBaseHp: state.enemyBaseHp });
      },
    };
    const engine = new BattleEngine(STAGES[0], save, renderer, {
      onHudUpdate(hud) {
        events.push({ type: 'hud', playerBaseHp: hud.playerBaseHp, enemyBaseHp: hud.enemyBaseHp });
      },
      onBattleEnd(res) {
        events.push({ type: 'end', victory: res.victory });
      },
      onKeyFeedback() {},
      onExpGain() {},
    });
    engine.running = true;
    engine.playerBaseHp = 400;
    engine.playerBaseArmorPct = 0;
    engine.playerBaseBlockChance = 0;
    engine.playerBaseShieldHp = 0;

    engine.damagePlayerBase(9999, { armorPierce: 1 });

    assert.equal(engine.playerBaseHp, 0);
    const endIdx = events.findIndex((e) => e.type === 'end');
    assert.ok(endIdx >= 2, 'HUD update and render must fire before onBattleEnd');
    assert.equal(events[endIdx].victory, false);
    const lastHud = events.slice(0, endIdx).reverse().find((e) => e.type === 'hud');
    const lastRender = events.slice(0, endIdx).reverse().find((e) => e.type === 'render');
    assert.equal(lastHud?.playerBaseHp, 0, 'Final HUD before onBattleEnd must show playerBaseHp === 0');
    assert.equal(lastRender?.playerBaseHp, 0, 'Final render before onBattleEnd must draw playerBaseHp === 0');

    // Re-entrant finishBattle must not re-render
    const renderCountBefore = events.filter((e) => e.type === 'render').length;
    engine.finishBattle(false);
    assert.equal(events.filter((e) => e.type === 'render').length, renderCountBefore);
  }

  // Victory: enemy base drops from high HP to 0 in one hit
  {
    const save = createClassicSave();
    const events = [];
    const renderer = {
      groundY: 320,
      airY: 145,
      render(state) {
        events.push({ type: 'render', playerBaseHp: state.playerBaseHp, enemyBaseHp: state.enemyBaseHp });
      },
    };
    const engine = new BattleEngine(STAGES[0], save, renderer, {
      onHudUpdate(hud) {
        events.push({ type: 'hud', playerBaseHp: hud.playerBaseHp, enemyBaseHp: hud.enemyBaseHp });
      },
      onBattleEnd(res) {
        events.push({ type: 'end', victory: res.victory });
      },
      onKeyFeedback() {},
      onExpGain() {},
    });
    engine.running = true;
    engine.enemyBaseHp = 400;
    engine.enemyBaseDef = 0;
    engine.enemyBaseGuardChance = 0;
    engine.enemyBaseShieldHp = 0;

    engine.damageEnemyBase(9999);

    assert.equal(engine.enemyBaseHp, 0);
    const endIdx = events.findIndex((e) => e.type === 'end');
    assert.ok(endIdx >= 2, 'HUD update and render must fire before onBattleEnd');
    assert.equal(events[endIdx].victory, true);
    const lastHud = events.slice(0, endIdx).reverse().find((e) => e.type === 'hud');
    const lastRender = events.slice(0, endIdx).reverse().find((e) => e.type === 'render');
    assert.equal(lastHud?.enemyBaseHp, 0, 'Final HUD before onBattleEnd must show enemyBaseHp === 0');
    assert.equal(lastRender?.enemyBaseHp, 0, 'Final render before onBattleEnd must draw enemyBaseHp === 0');
  }
});
