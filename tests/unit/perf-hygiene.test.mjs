import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { STAGES, DEMON_STAGES } from '../../src/data/gameData.js';
import { STAGES as PVZ_STAGES } from '../../src/pvz/gameDataPvz.js';
import { createDefaultSave } from '../../src/engine/storage.js';
import { collectBattleSpriteKeys } from '../../src/engine/spritePlanner.js';
import { SoundEngine } from '../../src/engine/audio.js';
import { VirtualKeyboardUI } from '../../src/ui/keyboard.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

function createMockClassList(counter) {
  const set = new Set();
  return {
    add(...cls) {
      counter.ops += cls.length;
      cls.forEach((c) => set.add(c));
    },
    remove(...cls) {
      counter.ops += cls.length;
      cls.forEach((c) => set.delete(c));
    },
    toggle(c, force) {
      counter.ops += 1;
      const shouldAdd = force === undefined ? !set.has(c) : Boolean(force);
      if (shouldAdd) set.add(c);
      else set.delete(c);
      return shouldAdd;
    },
    contains(c) {
      return set.has(c);
    },
  };
}

function createMockEl(counter) {
  return {
    _innerHTML: '',
    get innerHTML() {
      return this._innerHTML;
    },
    set innerHTML(v) {
      counter.innerHtmlWrites += 1;
      this._innerHTML = v;
    },
    dataset: {},
    className: '',
    type: '',
    children: [],
    classList: createMockClassList(counter),
    appendChild(child) {
      this.children.push(child);
      return child;
    },
    addEventListener() {},
  };
}

test('vite.config.js only inlines large WebP assets in SINGLE_FILE builds', () => {
  const cfg = fs.readFileSync(path.join(ROOT, 'vite.config.js'), 'utf8');
  assert.ok(
    cfg.includes('assetsInlineLimit: isSingle ? 100000 : 4096'),
    'Standard Pages build must keep assetsInlineLimit small so all 100 WebPs stay external & cacheable'
  );
});

test('collectBattleSpriteKeys preloads only stage-relevant sprites instead of all 100 assets', () => {
  const save = createDefaultSave();
  const stage1Keys = collectBattleSpriteKeys(STAGES[0], save, { dominantBranch: 'assault' });
  assert.ok(stage1Keys.length < 32, `Expected compact stage-1 preload set (<32), got ${stage1Keys.length}`);
  assert.ok(stage1Keys.includes('bg:meadow'));
  assert.ok(stage1Keys.includes('base:player'));
  assert.ok(stage1Keys.includes('base:enemy'));
  assert.ok(stage1Keys.includes('cutin:assault'));
  assert.ok(stage1Keys.includes('cutin:enemy_meadow'));
  assert.ok(!stage1Keys.includes('bg:volcano'), 'Stage 1 should not preload Volcano backdrop');
  assert.ok(!stage1Keys.includes('cutin:enemy_omega'), 'Stage 1 should not preload Omega cutin');

  const demonKeys = collectBattleSpriteKeys(DEMON_STAGES[0], save, { dominantBranch: 'ironwall' });
  assert.ok(demonKeys.includes('base:enemy_demon'));
  assert.ok(demonKeys.includes('cutin:enemy_demon'));
  assert.ok(demonKeys.includes('enemy:yokai_gattai'));
  assert.ok(demonKeys.includes('enemy:gashadokuro_bones'));

  const pvzKeys = collectBattleSpriteKeys(PVZ_STAGES[0], save);
  assert.ok(pvzKeys.length < 36, `Expected compact PvZ stage-1 preload set (<36), got ${pvzKeys.length}`);
  assert.ok(pvzKeys.includes('bg:meadow'));

  // Player fortress evolution preloading reads save.fortressLevels.{hp,def,block}
  assert.ok(!stage1Keys.includes('base:player_evo1'), 'Lv 0 fortress must not preload evo1');
  assert.ok(!stage1Keys.includes('base:player_evo2'), 'Lv 0 fortress must not preload evo2');

  const evo1Save = { ...save, fortressLevels: { hp: 10, def: 5, block: 0 } };
  const evo1Keys = collectBattleSpriteKeys(STAGES[0], evo1Save);
  assert.ok(evo1Keys.includes('base:player'), 'evo1 preload must keep base:player fallback');
  assert.ok(evo1Keys.includes('base:player_evo1'), 'total fortress Lv 15 must preload base:player_evo1');
  assert.ok(!evo1Keys.includes('base:player_evo2'), 'total fortress Lv 15 must not preload base:player_evo2');

  const evo2Save = { ...save, fortressLevels: { hp: 15, def: 10, block: 5 } };
  const evo2Keys = collectBattleSpriteKeys(STAGES[0], evo2Save);
  assert.ok(evo2Keys.includes('base:player'), 'evo2 preload must keep base:player fallback');
  assert.ok(evo2Keys.includes('base:player_evo2'), 'total fortress Lv 30 must preload base:player_evo2');
  assert.ok(!evo2Keys.includes('base:player_evo1'), 'total fortress Lv 30 must skip unused base:player_evo1');
});

test('VirtualKeyboardUI.updateHighlights does zero DOM writes when unchanged and targeted diffs when key changes', () => {
  const prevDoc = globalThis.document;
  const counter = { ops: 0, innerHtmlWrites: 0 };
  globalThis.document = {
    createElement: () => createMockEl(counter),
  };

  try {
    const container = createMockEl(counter);
    const kb = new VirtualKeyboardUI(container, () => {});

    counter.ops = 0;
    counter.innerHtmlWrites = 0;
    kb.updateHighlights({
      primaryCode: 'KeyF',
      candidateCodes: new Set(['KeyF', 'KeyJ']),
      cannonReady: false,
      lang: 'zh',
      enlargeHint: false,
      overheated: false,
      kbMode: 'guide',
    });
    assert.ok(kb.keyEls.get('KeyF').classList.contains('kb-primary'));
    assert.ok(kb.keyEls.get('KeyJ').classList.contains('kb-candidate'));

    counter.ops = 0;
    counter.innerHtmlWrites = 0;
    for (let i = 0; i < 20; i++) {
      kb.updateHighlights({
        primaryCode: 'KeyF',
        candidateCodes: new Set(['KeyJ', 'KeyF']),
        cannonReady: false,
        lang: 'zh',
        enlargeHint: false,
        overheated: false,
        kbMode: 'guide',
      });
    }
    assert.equal(counter.ops, 0, 'Repeated unchanged updateHighlights calls must perform zero classList mutations');
    assert.equal(counter.innerHtmlWrites, 0, 'Repeated unchanged updateHighlights calls must perform zero innerHTML writes');

    counter.ops = 0;
    kb.updateHighlights({
      primaryCode: 'KeyD',
      candidateCodes: new Set(['KeyD', 'KeyK']),
      cannonReady: true,
      lang: 'zh',
      enlargeHint: false,
      overheated: false,
      kbMode: 'guide',
    });
    assert.ok(counter.ops < 25, `Expected targeted diff (<25 classList ops, not 42-key full scan), got ${counter.ops}`);
    assert.ok(!kb.keyEls.get('KeyF').classList.contains('kb-primary'));
    assert.ok(kb.keyEls.get('KeyD').classList.contains('kb-primary'));
    assert.ok(kb.keyEls.get('KeyK').classList.contains('kb-candidate'));
    assert.ok(kb.keyEls.get('Space').classList.contains('kb-cannon-ready'));
  } finally {
    globalThis.document = prevDoc;
  }
});

test('SoundEngine uses Web Audio clock scheduling for all SFX (zero setTimeout) and throttles combat bursts', () => {
  const audioSrc = fs.readFileSync(path.join(ROOT, 'src/engine/audio.js'), 'utf8');
  const sfxSection = audioSrc.slice(audioSrc.indexOf('playTone('));
  assert.ok(!sfxSection.includes('setTimeout('), 'All SFX playback (including possess/combine) must schedule via AudioContext clock');

  const se = new SoundEngine();
  const startedAt = [];
  const fakeCtx = {
    currentTime: 10.0,
    state: 'running',
    destination: {},
    createOscillator() {
      return {
        type: 'sine',
        frequency: {
          setValueAtTime() {},
          exponentialRampToValueAtTime() {},
        },
        connect() {},
        disconnect() {},
        start(t) {
          startedAt.push(t);
        },
        stop() {},
        onended: null,
      };
    },
    createGain() {
      return {
        gain: {
          setValueAtTime() {},
          exponentialRampToValueAtTime() {},
        },
        connect() {},
        disconnect() {},
      };
    },
  };
  se.ctx = fakeCtx;
  se.ensureCtx = () => fakeCtx;

  for (let i = 0; i < 10; i++) se.laser();
  assert.equal(startedAt.length, 1, 'Same-frame laser burst must throttle to 1 oscillator');

  startedAt.length = 0;
  se.combineStart();
  assert.equal(startedAt.length, 4);
  assert.ok(Math.abs(startedAt[0] - 10.0) < 1e-6);
  assert.ok(Math.abs(startedAt[1] - 10.09) < 1e-6);
  assert.ok(Math.abs(startedAt[2] - 10.19) < 1e-6);
  assert.ok(Math.abs(startedAt[3] - 10.34) < 1e-6);
});

test('Classic & PvZ boot and renderers rely on stage-scoped / lazy sprite preloading instead of decoding all 100 images upfront', () => {
  const mainClassic = fs.readFileSync(path.join(ROOT, 'src/main.js'), 'utf8');
  const mainPvz = fs.readFileSync(path.join(ROOT, 'src/pvz/mainPvz.js'), 'utf8');
  const renClassic = fs.readFileSync(path.join(ROOT, 'src/engine/renderer.js'), 'utf8');
  const renPvz = fs.readFileSync(path.join(ROOT, 'src/pvz/rendererPvz.js'), 'utf8');

  assert.ok(mainClassic.includes('preloadBattleSprites('), 'Classic main must preload stage sprites on battle start');
  assert.ok(!mainClassic.includes('preloadAllSprites()'), 'Classic main must not decode all 100 sprites on lobby boot');
  assert.ok(mainPvz.includes('preloadBattleSprites('), 'PvZ main must preload stage sprites on battle start');
  assert.ok(!mainPvz.includes('preloadAllSprites()'), 'PvZ main must not decode all 100 sprites on lobby boot');
  assert.ok(!renClassic.includes('preloadAllSprites()'), 'Classic renderer must not decode all 100 sprites in constructor');
  assert.ok(!renPvz.includes('preloadAllSprites()'), 'PvZ renderer must not decode all 100 sprites in constructor');
});
