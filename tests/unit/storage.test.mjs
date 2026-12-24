import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDefaultSave,
  loadSave,
  persistSave,
  resetSave,
  exportSaveCode,
  importSaveCode,
  addPilotExp,
  getAvailableStatPoints,
  getAvailableTalentPoints,
  getEvolutionStage,
} from '../../src/engine/storage.js';

test('pilot EXP level-up awards stat and talent points properly', () => {
  const s = createDefaultSave();
  assert.equal(s.level, 1);
  assert.equal(getAvailableStatPoints(s), 0);
  assert.equal(getAvailableTalentPoints(s), 1);

  const gained = addPilotExp(s, 30);
  assert.equal(gained, 1);
  assert.equal(s.level, 2);
  assert.equal(getAvailableStatPoints(s), 2);
});

test('evolution stages unlock at Lv.1, Lv.5, and Lv.10', () => {
  assert.equal(getEvolutionStage(1), 0);
  assert.equal(getEvolutionStage(4), 0);
  assert.equal(getEvolutionStage(5), 1);
  assert.equal(getEvolutionStage(9), 1);
  assert.equal(getEvolutionStage(10), 2);
});

test('save export/import roundtrip preserves pilot progression and rejects bad codes', () => {
  const s = createDefaultSave();
  s.level = 4;
  s.gold = 345;
  s.talents = ['a1', 'c1'];
  const code = exportSaveCode(s);
  assert.ok(code.startsWith('MTW1-'));

  const restored = importSaveCode(code);
  assert.equal(restored.level, 4);
  assert.equal(restored.gold, 345);
  assert.deepEqual(restored.talents, ['a1', 'c1']);

  assert.throws(() => importSaveCode('INVALID-CODE'), /格式不正確/);
  assert.throws(() => importSaveCode('MTW1-!!!not-base64!!!'), /存檔代碼無效/);
});

test('save import sanitizes out-of-range numbers, unknown talents, and invalid settings', () => {
  const dirty = {
    level: -5,
    gold: -999,
    talents: ['a1', 'HACKED_TALENT', 'a1'],
    stageStars: { 1: 99, 2: -3 },
    settings: { lang: 'jp', difficulty: 'insane' },
  };
  const code = exportSaveCode(dirty);
  const clean = importSaveCode(code);
  assert.equal(clean.level, 1);
  assert.equal(clean.gold, 0);
  assert.deepEqual(clean.talents, ['a1']);
  assert.equal(clean.stageStars[1], 3);
  assert.equal(clean.stageStars[2], 0);
  assert.equal(clean.settings.lang, 'zh');
  assert.equal(clean.settings.difficulty, 'starter');
});

test('resetSave removes persisted localStorage entry and returns fresh default save', () => {
  const store = new Map();
  const prevStorage = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
  };

  try {
    const progressed = createDefaultSave();
    progressed.level = 9;
    progressed.exp = 77;
    progressed.gold = 9999;
    progressed.stageStars = { 1: 3, 2: 3, 3: 2 };
    progressed.talents = ['a1', 'b1'];
    progressed.unlockedUnits = ['shield', 'beam', 'missile', 'saber'];
    progressed.unlockedTurrets = ['knockback', 'freeze'];
    progressed.selectedTurret = 'freeze';
    progressed.keyStats = { KeyA: { hits: 12, misses: 4 } };

    persistSave(progressed);
    assert.equal(store.size, 1);
    assert.equal(loadSave().level, 9);

    const fresh = resetSave();
    assert.equal(store.size, 0);
    assert.deepEqual(fresh, createDefaultSave());
    assert.deepEqual(loadSave(), createDefaultSave());
  } finally {
    if (prevStorage === undefined) {
      delete globalThis.localStorage;
    } else {
      globalThis.localStorage = prevStorage;
    }
  }
});
