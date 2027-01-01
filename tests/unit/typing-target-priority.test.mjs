import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { STAGES, TRAINING_MODES } from '../../src/data/gameData.js';
import { createDefaultSave } from '../../src/engine/storage.js';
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

function makePrompt(codes, wordLabel = '測') {
  return {
    wordLabel,
    speakText: wordLabel,
    mode: 'zh',
    progress: 0,
    keys: codes.map((code, i) => ({ code, label: String(i + 1) })),
  };
}

function createEngine(stage = STAGES[0], difficulty = 'starter') {
  const save = createDefaultSave();
  save.settings.difficulty = difficulty;
  const { events, callbacks } = createStubCallbacks();
  const engine = new BattleEngine(stage, save, createStubRenderer(), callbacks);
  engine.running = true;
  return { engine, events, save };
}

test('dead-prompt grace adopts single-key and multi-key prompts onto next enemy or enemy base without misses', () => {
  const { engine } = createEngine(STAGES[0], 'starter');
  const first = engine.spawnEnemy('cube');
  first.x = 420;
  first.prompt = makePrompt(['KeyQ', 'KeyW'], '測試');
  const second = engine.spawnEnemy('cube');
  second.x = 560;
  second.prompt = makePrompt(['KeyA'], '甲');
  engine.enemyBasePrompt = null;

  // Ally kills `first` before player finishes pressing KeyQ
  engine.damageEnemy(first, first.hp + 999, '#38bdf8', false, false, false);
  assert.equal(first.hp <= 0, true);
  assert.equal(engine.deadPromptGrace.length, 1);

  // Starter grace window is 1.5s; at +1.3s KeyQ still hits and adopts onto `second`
  engine.time = 1.3;
  engine.handleKeyCode('KeyQ');
  assert.equal(engine.misses, 0, 'Grace keystroke must not count as a miss');
  assert.equal(engine.hits, 1);
  assert.equal(engine.combo, 1);
  assert.equal(engine.overheatHeat, 0);
  assert.equal(engine.lockedTarget?.kind, 'enemy');
  assert.equal(engine.lockedTarget?.uid, second.uid);
  assert.equal(second.prompt.progress, 1);

  // Continuing multi-key word finishes cleanly on adopted target
  engine.handleKeyCode('KeyW');
  assert.equal(engine.misses, 0);
  assert.equal(engine.hits, 2);
  assert.equal(engine.lockedTarget, null);

  // Grace also redirects onto enemy base when no non-charging enemy remains
  const third = engine.spawnEnemy('cube');
  third.x = 500;
  third.prompt = makePrompt(['KeyZ'], '乙');
  engine.damageEnemy(third, third.hp + 999, '#38bdf8', false, false, false);
  engine.enemies = [];
  engine.enemyBasePrompt = makePrompt(['KeyX'], '堡');
  engine.time += 0.5;
  const baseHpBefore = engine.enemyBaseHp;
  engine.handleKeyCode('KeyZ');
  assert.equal(engine.misses, 0);
  assert.ok(engine.enemyBaseHp < baseHpBefore, 'Redirected grace shot should hit enemy base');

  // After grace window expires, keystroke registers as a normal miss
  const fourth = engine.spawnEnemy('cube');
  fourth.x = 500;
  fourth.prompt = makePrompt(['KeyP'], '丙');
  engine.damageEnemy(fourth, fourth.hp + 999, '#38bdf8', false, false, false);
  engine.time += 2.0; // beyond 1.5s starter grace
  const missesBefore = engine.misses;
  engine.handleKeyCode('KeyP');
  assert.equal(engine.misses, missesBefore + 1);
});

test('dead-prompt grace preserves charging boss prompt and Gashadokuro bone-pile revive prompt', () => {
  const { engine } = createEngine(STAGES[0], 'normal');
  const boss = engine.spawnEnemy('tank', 1.2, true);
  boss.x = 640;
  boss.charging = true;
  boss.prompt = makePrompt(['KeyB', 'KeyN'], '王盾');

  const mob = engine.spawnEnemy('cube');
  mob.x = 500;
  mob.prompt = makePrompt(['KeyM', 'KeyJ'], '雜兵');
  engine.damageEnemy(mob, mob.hp + 999, '#38bdf8', false, false, false);

  // Redirecting KeyM must NOT overwrite charging boss prompt
  const baseHpBefore = engine.enemyBaseHp;
  engine.handleKeyCode('KeyM');
  assert.equal(boss.prompt.keys[0].code, 'KeyB', 'Charging boss prompt must stay intact');
  assert.equal(engine.lockedTarget?.kind, 'base', 'Fallback redirects to enemy base instead of charging boss');
  engine.handleKeyCode('KeyJ');
  assert.ok(engine.enemyBaseHp < baseHpBefore, 'Completed redirected grace prompt hits enemy base');

  // Gashadokuro revive enters deadPromptGrace before early return
  const gasha = engine.spawnEnemy('gashadokuro');
  gasha.x = 600;
  gasha.reviveOnce = true;
  gasha.revived = false;
  gasha.prompt = makePrompt(['KeyG'], '骸');
  engine.damageEnemy(gasha, gasha.hp + 999, '#38bdf8', false, false, false);
  assert.equal(gasha.reviving, true);
  assert.ok(engine.deadPromptGrace.some((g) => g.expectedCode === 'KeyG'));
});

test('locked non-boss enemy keeps 1 HP execution protection for 2s against ally hits', () => {
  const { engine } = createEngine(STAGES[0], 'normal');
  const mob = engine.spawnEnemy('tank');
  mob.x = 520;
  mob.hp = 80;
  mob.maxHp = 120;
  mob.prompt = makePrompt(['KeyR', 'KeyT'], '重');

  engine.handleKeyCode('KeyR');
  assert.equal(engine.lockedTarget?.kind, 'enemy');
  assert.equal(engine.lockedTarget?.uid, mob.uid);

  // Within 2s window, non-typing damage leaves locked mob at 1 HP
  engine.damageEnemy(mob, 9999, '#fff', false, false, false);
  assert.equal(mob.hp, 1, 'Locked non-boss enemy must survive ally overkill at 1 HP during grace window');

  // After 2s expires, ally damage can finish it normally
  engine.time += 2.2;
  engine.damageEnemy(mob, 50, '#fff', false, false, false);
  assert.ok(mob.hp <= 0, 'Protection must expire after 2s so enemies cannot stall at 1 HP forever');

  // Boss is exempt from 1 HP execution protection
  const boss = engine.spawnEnemy('tank', 1.2, true);
  boss.x = 600;
  boss.hp = 20;
  boss.maxHp = 500;
  boss.prompt = makePrompt(['KeyY', 'KeyU'], '首');
  engine.handleKeyCode('KeyY');
  engine.damageEnemy(boss, 500, '#fff', false, false, false);
  assert.ok(boss.hp <= 0, 'Bosses must be exempt from 1 HP execution protection');
});

test('findNearestEnemy prefers unmarked or base-threatening enemies over tagged and locked targets', () => {
  const { engine } = createEngine(STAGES[0], 'normal');
  const locked = engine.spawnEnemy('cube');
  locked.x = 300;
  locked.prompt = makePrompt(['KeyA'], '鎖');
  const tagged = engine.spawnEnemy('cube');
  tagged.x = 320;
  tagged.prompt = makePrompt(['KeyS'], '標');
  const unmarked = engine.spawnEnemy('cube');
  unmarked.x = 340;
  unmarked.prompt = null;

  engine.lockedTarget = { kind: 'enemy', uid: locked.uid };
  assert.equal(engine.findNearestEnemy(200, 300, true)?.uid, unmarked.uid, 'Should prefer unmarked enemy first');

  unmarked.hp = 0;
  assert.equal(engine.findNearestEnemy(200, 300, true)?.uid, tagged.uid, 'Should prefer unlocked tagged enemy before locked');

  tagged.hp = 0;
  assert.equal(engine.findNearestEnemy(200, 300, true)?.uid, locked.uid, 'Should fall back to locked enemy when alone');

  // Non-locked enemy threatening player base (x < 240) beats tagged/locked priority
  const threat = engine.spawnEnemy('cube');
  threat.x = 180;
  threat.prompt = makePrompt(['KeyD'], '危');
  assert.equal(engine.findNearestEnemy(120, 300, true)?.uid, threat.uid, 'Close base threat must stay high priority');
});

test('syncTargetPrompts deprioritizes dying frontline trash only when > 4 enemies exist', () => {
  const { engine } = createEngine(STAGES[0], 'normal');
  engine.allies.push({ uid: 901, x: 380, hp: 200, maxHp: 200, flying: false });

  const dyingTrash = engine.spawnEnemy('cube');
  dyingTrash.x = 400; // >= 280 and <= frontAllyX + 180
  dyingTrash.maxHp = 100;
  dyingTrash.hp = 20; // < 30%
  dyingTrash.prompt = null;

  const healthy = [];
  for (let i = 0; i < 4; i++) {
    const e = engine.spawnEnemy('cube');
    e.x = 460 + i * 60;
    e.maxHp = 100;
    e.hp = 100;
    e.prompt = null;
    healthy.push(e);
  }

  engine.syncTargetPrompts();
  assert.equal(dyingTrash.prompt, null, 'Dying frontline trash should yield its prompt slot when > 4 enemies exist');
  assert.equal(healthy.every((e) => Boolean(e.prompt)), true, '4 healthy enemies should receive all prompt slots');

  // Dying threat near player base (x < 280) still gets priority
  dyingTrash.x = 220;
  engine.syncTargetPrompts();
  assert.ok(dyingTrash.prompt, 'Enemy close to player base (<280) must keep top prompt priority even at low HP');
});

test('enemyBasePrompt stays sticky with 1-3 enemies and yields when 4 enemies are tagged', () => {
  const { engine } = createEngine(STAGES[0], 'normal');
  assert.ok(engine.enemyBasePrompt);

  // Spawn 2 enemies -> existing enemyBasePrompt remains sticky
  const e1 = engine.spawnEnemy('cube');
  e1.x = 500;
  const e2 = engine.spawnEnemy('cube');
  e2.x = 600;
  const prevFirst = engine.enemyBasePrompt.keys[0].code;
  engine.syncTargetPrompts();
  assert.ok(engine.enemyBasePrompt, 'Enemy base prompt should stay sticky with fewer than 4 tagged enemies');
  assert.equal(engine.enemyBasePrompt.keys[0].code, prevFirst);

  // Spawn 2 more (4 tagged) -> enemyBasePrompt clears into grace buffer
  const e3 = engine.spawnEnemy('cube');
  e3.x = 700;
  const e4 = engine.spawnEnemy('cube');
  e4.x = 800;
  engine.syncTargetPrompts();
  assert.equal(engine.enemyBasePrompt, null, 'Enemy base prompt clears once 4 enemies are tagged');
  assert.ok(engine.deadPromptGrace.some((g) => g.expectedCode === prevFirst), 'Cleared base prompt enters grace buffer');

  // Push ally near enemy base (x >= 680) with < 4 enemies -> spawns siege prompt immediately
  e4.hp = 0;
  engine.enemies = [e1, e2, e3];
  engine.allies.push({ uid: 999, x: 700, hp: 300, maxHp: 300, flying: false });
  engine.syncTargetPrompts();
  assert.ok(engine.enemyBasePrompt, 'Siege prompt should appear when ally pushes to x >= 680 with < 4 tagged enemies');
});

test('player base repair prompt spawns when cleared & damaged, respects caps, and hides in sprint mode', () => {
  const { engine, events } = createEngine(STAGES[0], 'normal');
  // Full HP -> hidden
  assert.equal(engine.playerBasePrompt, null);

  // Damaged + cleared -> spawns collision-free repair prompt & emits candidateCode
  engine.playerBaseHp = Math.floor(engine.playerBaseMaxHp * 0.5);
  engine.syncTargetPrompts();
  engine.emitHud();
  assert.ok(engine.playerBasePrompt, 'Repair prompt should spawn when field is cleared and player base is damaged');
  assert.ok(engine.enemyBasePrompt, 'Enemy base siege prompt should coexist');
  assert.notEqual(
    engine.playerBasePrompt.keys[0].code,
    engine.enemyBasePrompt.keys[0].code,
    'Repair and siege prompts must not collide on first key'
  );
  assert.ok(events.hud.candidateCodes.has(engine.playerBasePrompt.keys[0].code));

  // Complete repair prompts until stage cap (25%) is reached
  const maxStageRepair = Math.round(engine.playerBaseMaxHp * 0.25);
  let totalHealed = 0;
  let guard = 0;
  while (engine.playerBasePrompt && guard < 20) {
    guard += 1;
    const before = engine.playerBaseHp;
    const keys = [...engine.playerBasePrompt.keys];
    for (const k of keys) engine.handleKeyCode(k.code);
    totalHealed += engine.playerBaseHp - before;
  }
  assert.equal(totalHealed, maxStageRepair, 'Stage repair must cap strictly at 25% of playerBaseMaxHp');
  assert.equal(engine.playerBasePrompt, null, 'Repair prompt hides once stage cap is hit');

  // Endless mode uses 6% per-wave cap and resets on next wave
  const endlessStage = TRAINING_MODES.find((m) => m.trainingKind === 'endless');
  const { engine: endlessEng } = createEngine(endlessStage, 'normal');
  endlessEng.playerBaseHp = Math.floor(endlessEng.playerBaseMaxHp * 0.5);
  endlessEng.syncTargetPrompts();
  assert.ok(endlessEng.playerBasePrompt);
  const waveCap = Math.round(endlessEng.playerBaseMaxHp * 0.06);
  for (let i = 0; i < 6 && endlessEng.playerBasePrompt; i++) {
    for (const k of [...endlessEng.playerBasePrompt.keys]) endlessEng.handleKeyCode(k.code);
  }
  assert.equal(endlessEng.playerBaseRepairUsed, waveCap, 'Endless repair cap is 6% per wave');
  assert.equal(endlessEng.playerBasePrompt, null);

  // Trigger wave escalation via update
  endlessEng.kills = endlessEng.endlessNextWaveKills;
  endlessEng.update(0.016);
  assert.equal(endlessEng.endlessWave, 2);
  assert.equal(endlessEng.playerBaseRepairUsed, 0, 'Endless repair cap resets each new wave');

  // Sprint mode never spawns repair prompt
  const sprintStage = TRAINING_MODES.find((m) => m.trainingKind === 'sprint');
  const { engine: sprintEng } = createEngine(sprintStage, 'normal');
  sprintEng.playerBaseHp = Math.floor(sprintEng.playerBaseMaxHp * 0.5);
  sprintEng.syncTargetPrompts();
  assert.equal(sprintEng.playerBasePrompt, null, 'Sprint mode must never show repair prompt');
});

test('renderer handles playerBase repair badge, skips offensive sightline, and passes both base bar rects', () => {
  const rendererSrc = fs.readFileSync(path.resolve('src/engine/renderer.js'), 'utf8');
  assert.ok(
    rendererSrc.includes("state.lockedTarget && state.lockedTarget.kind !== 'playerBase'"),
    'Sniper lock sightline must skip playerBase repair target'
  );
  assert.ok(rendererSrc.includes('isPlayerBaseTarget: true'), 'Renderer must push playerBasePrompt with isPlayerBaseTarget');
  assert.ok(rendererSrc.includes('🔧 修補'), 'Renderer badge header must label playerBase repair prompt');
  assert.ok(rendererSrc.includes('getPlayerBaseBarRect('), 'Renderer must define getPlayerBaseBarRect');
  assert.ok(
    rendererSrc.includes('this.resolvePromptLayout(ctx, W, promptDraws, [enemyBaseBarRect, playerBaseBarRect])'),
    'Renderer must pass both enemy and player base bar rects to resolvePromptLayout'
  );
  assert.ok(
    rendererSrc.includes('Array.isArray(blockedRects)'),
    'resolvePromptLayout must handle array of blocked rects'
  );
  assert.ok(
    rendererSrc.includes("rgba(6, 78, 59, 0.94)"),
    'Player base repair badge must use emerald plate color'
  );
});
