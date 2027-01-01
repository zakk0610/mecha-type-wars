import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MECHA_UNITS,
  MECHA_COMBINERS,
  BASE_TURRETS,
  BASE_PASSIVE_SKILLS,
  STAGES,
  DEMON_STAGES,
} from '../../src/data/gameData.js';
import {
  CONQUEST_REGIONS,
  CONQUEST_STRONGHOLDS,
  CONQUEST_CACHES,
} from '../../src/data/conquestData.js';
import {
  DEV_STORAGE_KEY,
  DEV_PRESETS,
  isDevModeSearch,
  getNonDevUrl,
  buildDevPresetSave,
  applyDevUnlockAllModes,
  addDevGold,
  addDevPilotLevels,
} from '../../src/engine/devMode.js';
import {
  createDefaultSave,
  getActiveStorageKey,
  loadSave,
  persistSave,
  resetSave,
  isNormalStageUnlocked,
  isDemonModeUnlocked,
  isDemonStageUnlocked,
} from '../../src/engine/storage.js';
import {
  isConquestUnlocked,
  isRegionUnlocked,
  isNodeAvailable,
  getNodeState,
  isCacheRevealed,
} from '../../src/engine/conquest.js';
import { BattleEngine } from '../../src/engine/battle.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    },
    _map: map,
  };
}

function createStubRenderer() {
  return {
    groundY: 320,
    airY: 140,
    worldWidth: 960,
    width: 960,
    height: 420,
    render() {},
    resize() {},
  };
}

function createStubCallbacks() {
  let endPayload = null;
  return {
    getEnd: () => endPayload,
    callbacks: {
      onHudUpdate() {},
      onBattleEnd(res) {
        endPayload = res;
      },
      onKeyFeedback() {},
      onExpGain() {},
      onAchievementCheck() {},
    },
  };
}

test('isDevModeSearch and getNonDevUrl handle query parameters cleanly', () => {
  assert.equal(isDevModeSearch('?dev=1'), true);
  assert.equal(isDevModeSearch('?foo=bar&dev=1'), true);
  assert.equal(isDevModeSearch('?dev=true'), true);
  assert.equal(isDevModeSearch(''), false);
  assert.equal(isDevModeSearch('?dev=0'), false);
  assert.equal(isDevModeSearch('?dev=false'), false);
  assert.equal(isDevModeSearch('?other=1'), false);

  assert.equal(
    getNonDevUrl('https://example.com/mecha/?foo=1&dev=1#top'),
    'https://example.com/mecha/?foo=1#top'
  );
  assert.equal(getNonDevUrl('https://example.com/?dev=1'), 'https://example.com/');
  assert.equal(getNonDevUrl('/index.html?dev=1&a=2'), '/index.html?a=2');
});

test('buildDevPresetSave builds valid mid/late/max saves, unlocks Demon + Conquest, and preserves settings', () => {
  assert.equal(DEV_PRESETS.length, 3);
  const base = createDefaultSave();
  base.settings.lang = 'en';
  base.settings.tts = false;

  const mid = buildDevPresetSave('mid', base);
  assert.equal(mid.settings.lang, 'en');
  assert.equal(mid.settings.tts, false);
  assert.equal(mid.level, 15);
  assert.equal(mid.gold, 5000);
  assert.equal(mid.unlockedUnits.length, MECHA_UNITS.length);
  assert.equal(mid.unitLevels.shield, 8);
  assert.equal(mid.unlockedTurrets.length, BASE_TURRETS.length);
  assert.equal(mid.turretLevels.pierce, 5);
  assert.equal(mid.unlockedBaseSkills.length, BASE_PASSIVE_SKILLS.length);
  assert.equal(mid.unlockedCombiners.length, 3);
  assert.equal(isDemonModeUnlocked(mid), true);
  assert.equal(isDemonStageUnlocked(mid, 5), true);
  assert.equal(isDemonStageUnlocked(mid, 6), true);
  assert.equal(isConquestUnlocked(mid), true);

  const late = buildDevPresetSave('late', base);
  assert.equal(late.unitLevels.ace, 12);
  assert.equal(late.unlockedCombiners.length, MECHA_COMBINERS.length);
  assert.equal(isDemonModeUnlocked(late), true);
  assert.equal(isDemonStageUnlocked(late, 5), true);
  assert.equal(isDemonStageUnlocked(late, 6), true);
  assert.equal(isConquestUnlocked(late), true);

  const max = buildDevPresetSave('max', base);
  assert.equal(max.unitLevels.ace, 20);
  assert.equal(max.turretLevels.pierce, 10);
  assert.deepEqual(max.fortressLevels, { hp: 20, def: 15, block: 10 });
  assert.equal(max.demonStageStars[6], 3);
  assert.equal(Object.keys(max.conquest.captured).length, CONQUEST_STRONGHOLDS.length);
  for (const node of CONQUEST_STRONGHOLDS) {
    assert.equal(max.conquest.captured[node.id]?.stars, 3);
  }
});

test('?dev=1 automatically unlocks all stages, Demon stages, Conquest regions, fog-free nodes, and hidden caches on a fresh save', () => {
  const prevWindow = globalThis.window;
  const fresh = createDefaultSave();

  try {
    // Dev mode: everything unlocked & visible even with empty progress
    globalThis.window = { location: { search: '?dev=1' } };
    for (const st of STAGES) {
      assert.equal(isNormalStageUnlocked(fresh, st.id), true, `Normal stage ${st.id} must unlock in ?dev=1`);
    }
    assert.equal(isDemonModeUnlocked(fresh), true);
    for (const dst of DEMON_STAGES) {
      assert.equal(isDemonStageUnlocked(fresh, dst.demonStageNum), true, `Demon stage ${dst.demonStageNum} must unlock in ?dev=1`);
    }
    assert.equal(isConquestUnlocked(fresh), true);
    for (const r of CONQUEST_REGIONS) {
      assert.equal(isRegionUnlocked(fresh, r), true, `Region ${r.id} must unlock in ?dev=1`);
    }
    for (const n of CONQUEST_STRONGHOLDS) {
      assert.equal(isNodeAvailable(fresh, n), true, `Node ${n.id} must be available in ?dev=1`);
      assert.notEqual(getNodeState(fresh, n), 'fog', `Node ${n.id} must not be fogged in ?dev=1`);
    }
    for (const c of CONQUEST_CACHES) {
      assert.equal(isCacheRevealed(fresh, c), true, `Cache ${c.id} must be revealed in ?dev=1`);
    }

    // Normal mode: sequential locks remain strictly enforced
    globalThis.window = { location: { search: '' } };
    assert.equal(isNormalStageUnlocked(fresh, 1), true);
    assert.equal(isNormalStageUnlocked(fresh, 2), false);
    assert.equal(isDemonModeUnlocked(fresh), false);
    assert.equal(isDemonStageUnlocked(fresh, 1), false);
    assert.equal(isConquestUnlocked(fresh), false);
    assert.equal(isNodeAvailable(fresh, CONQUEST_STRONGHOLDS[0]), false);
    assert.equal(isCacheRevealed(fresh, CONQUEST_CACHES[0]), false);
  } finally {
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  }
});

test('applyDevUnlockAllModes, addDevGold, and addDevPilotLevels update save safely', () => {
  const save = createDefaultSave();
  assert.equal(isDemonModeUnlocked(save), false);
  assert.equal(isConquestUnlocked(save), false);

  applyDevUnlockAllModes(save);
  assert.equal(isDemonModeUnlocked(save), true);
  assert.equal(isDemonStageUnlocked(save, 5), true);
  assert.equal(isDemonStageUnlocked(save, 6), true);
  assert.equal(isConquestUnlocked(save), true);
  assert.equal(save.stageStars[9], 3);
  assert.equal(save.demonStageStars[6], 1);

  const goldBefore = save.gold;
  addDevGold(save, 10000);
  assert.equal(save.gold, goldBefore + 10000);

  const lvBefore = save.level;
  addDevPilotLevels(save, 5);
  assert.equal(save.level, lvBefore + 5);
});

test('?dev=1 isolates localStorage reads, writes, and resets from formal player save', () => {
  const prevWindow = globalThis.window;
  const prevStorage = globalThis.localStorage;
  const mem = createMemoryStorage();
  globalThis.localStorage = mem;

  try {
    // Normal mode writes formal key
    globalThis.window = { location: { search: '' } };
    assert.equal(getActiveStorageKey(), 'mecha_type_wars_save_v1');
    const normalSave = createDefaultSave();
    normalSave.gold = 777;
    persistSave(normalSave);

    // Dev mode reads/writes/resets isolated dev key without touching formal save
    globalThis.window = { location: { search: '?dev=1' } };
    assert.equal(getActiveStorageKey(), DEV_STORAGE_KEY);
    const devLoaded = loadSave();
    assert.notEqual(devLoaded.gold, 777);
    devLoaded.gold = 55555;
    persistSave(devLoaded);
    assert.equal(loadSave().gold, 55555);

    resetSave();
    assert.notEqual(loadSave().gold, 55555);

    // Formal save remains completely untouched
    globalThis.window = { location: { search: '' } };
    assert.equal(loadSave().gold, 777);
  } finally {
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
    if (prevStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prevStorage;
  }
});

test('BattleEngine.devAdvanceBossPhase steps Demon 5 and Demon 6 through Phase 1 -> 2 -> 3 -> low HP cleanly', () => {
  for (const stage of [DEMON_STAGES[4], DEMON_STAGES[5]]) {
    const cb = createStubCallbacks();
    const eng = new BattleEngine(stage, createDefaultSave(), createStubRenderer(), cb.callbacks);
    eng.running = true;
    const boss = eng.getDuelPrimaryBoss();

    assert.equal(eng.duelPhase, 1);
    assert.equal(eng.devAdvanceBossPhase(), true);
    assert.equal(eng.duelPhase, 2);

    assert.equal(eng.devAdvanceBossPhase(), true);
    assert.equal(eng.duelPhase, 3);
    assert.equal(boss.enraged, true);

    assert.equal(eng.devAdvanceBossPhase(), true);
    assert.ok(boss.hp > 0 && boss.hp <= Math.round(boss.maxHp * 0.05));
    assert.equal(cb.getEnd(), null, 'Advancing to low HP must leave Boss alive for final-hit test');
  }
});
