import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { MECHA_UNITS, MECHA_COMBINERS } from '../../src/data/gameData.js';
import { MECHA_UNITS as PVZ_MECHA_UNITS } from '../../src/pvz/gameDataPvz.js';
import { isSwitchableMecha } from '../../src/engine/mechaForms.js';
import {
  MECHA_ATTACK_PROFILES,
  getMechaAttackProfile,
  createMechaAttackAnimState,
  evaluateMechaAttackAnim,
  drawMechaAttackFxBack,
  drawMechaAttackFxFront,
  drawBurnOverlay,
  drawFreezeOverlay,
  drawShockOverlay,
  drawArmorBreakOverlay,
  parseMechaAttackSpritePath,
  getMechaAttackFallbackKeys,
} from '../../src/engine/mechaAnimRenderer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

function createRecordingCtx() {
  const ops = [];
  const fills = [];
  const strokes = [];
  let currentFill = '';
  let currentStroke = '';
  const ctx = {
    globalAlpha: 1,
    lineWidth: 1,
    get fillStyle() {
      return currentFill;
    },
    set fillStyle(v) {
      currentFill = v;
    },
    get strokeStyle() {
      return currentStroke;
    },
    set strokeStyle(v) {
      currentStroke = v;
    },
    beginPath: () => ops.push('beginPath'),
    closePath: () => ops.push('closePath'),
    moveTo: () => ops.push('moveTo'),
    lineTo: () => ops.push('lineTo'),
    quadraticCurveTo: () => ops.push('quadraticCurveTo'),
    arc: () => ops.push('arc'),
    ellipse: () => ops.push('ellipse'),
    setLineDash: (arr) => ops.push(`dash:${arr.length}`),
    drawImage: () => ops.push('drawImage'),
    fill: () => {
      ops.push('fill');
      fills.push(currentFill);
    },
    stroke: () => {
      ops.push('stroke');
      strokes.push(currentStroke);
    },
    save: () => ops.push('save'),
    restore: () => ops.push('restore'),
  };
  return { ctx, ops, fills, strokes };
}

describe('3-Stage Keyframe Mecha Attack Animation & Per-Mecha Body VFX', () => {
  it('defines tailored profiles for all 7 base mechas (with distinct dual forms) and all 9 combiners', () => {
    for (const unit of MECHA_UNITS) {
      if (isSwitchableMecha(unit.id)) {
        const hum = MECHA_ATTACK_PROFILES[`${unit.id}:humanoid`];
        const bst = MECHA_ATTACK_PROFILES[`${unit.id}:beast`];
        assert.ok(hum, `Missing humanoid attack profile for ${unit.id}`);
        assert.ok(bst, `Missing beast attack profile for ${unit.id}`);
        assert.notEqual(hum.fx, bst.fx, `${unit.id} humanoid and beast forms must use distinct body VFX`);
      } else {
        assert.ok(MECHA_ATTACK_PROFILES[unit.id], `Missing attack profile for pure humanoid ${unit.id}`);
      }
    }

    assert.equal(MECHA_COMBINERS.length, 9);
    for (const comb of MECHA_COMBINERS) {
      const profile = MECHA_ATTACK_PROFILES[comb.id];
      assert.ok(profile, `Missing attack profile for combiner ${comb.id}`);
      assert.equal(getMechaAttackProfile(comb.id, comb.resultForm), profile);
    }

    // All 6 PvZ base mechas also resolve cleanly
    for (const unit of PVZ_MECHA_UNITS) {
      const p = getMechaAttackProfile(unit.id, unit.isNativeBeast ? 'beast' : 'humanoid');
      assert.notEqual(p.id, 'default', `PvZ unit ${unit.id} must resolve to a tailored attack profile`);
    }
  });

  it('evaluates windup -> strike (with Frame-2 pose hook) -> elastic recover continuously without allocating', () => {
    const reusable = createMechaAttackAnimState();

    // Idle
    const idle = evaluateMechaAttackAnim('saber', 'humanoid', 0, 1, 0, 1, reusable);
    assert.equal(idle, reusable, 'evaluateMechaAttackAnim must mutate and return the caller state object');
    assert.equal(idle.phase, 'idle');
    assert.equal(idle.useAttackPose, false);
    assert.equal(idle.offsetX, 0);
    assert.equal(idle.sx, 1);

    // Stage 1: Windup (p = 0.14 => attackAnim = 0.86)
    const windup = evaluateMechaAttackAnim('saber', 'humanoid', 0.86, 1, 0, 1, reusable);
    assert.equal(windup.phase, 'windup');
    assert.ok(windup.windup > 0.5, 'Windup envelope must be strong during Stage 1');
    assert.equal(windup.strike, 0);
    assert.equal(windup.useAttackPose, false, 'Frame-2 attack pose must wait until strike phase');
    assert.ok(windup.offsetX < 0, 'Saber must coil backward during Iaido windup');

    // Stage 2: Strike burst (p = 0.36 => attackAnim = 0.64)
    const strike = evaluateMechaAttackAnim('saber', 'humanoid', 0.64, 1, 0, 1, reusable);
    assert.equal(strike.phase, 'strike');
    assert.ok(strike.strike > 0.9, 'Strike burst must peak in Stage 2');
    assert.equal(strike.useAttackPose, true, 'Frame-2 attack pose hook must activate during strike');
    assert.ok(strike.offsetX > 20, 'Saber must lunge sharply forward on strike');

    // Stage 3: Elastic recovery overshoot (p = 0.84 => attackAnim = 0.16)
    const recover = evaluateMechaAttackAnim('saber', 'humanoid', 0.16, 1, 0, 1, reusable);
    assert.equal(recover.phase, 'recover');
    assert.equal(recover.useAttackPose, false, 'Frame-2 attack pose must return to idle during recovery');
    assert.ok(recover.rebound > 0.05, 'Elastic recovery must include damped spring rebound');
    assert.ok(recover.offsetX < 0, 'Saber elastic settle should briefly spring past neutral');

    // Continuity & finite bounds across 100 steps for Classic (max=1) and PvZ (max=0.34)
    for (const maxVal of [1, 0.34]) {
      let prevX = 0;
      for (let step = 1; step <= 100; step++) {
        const rem = maxVal * (1 - step / 100);
        const st = evaluateMechaAttackAnim('combine_dragoon', 'hybrid', rem, maxVal, 0, 1, reusable);
        assert.ok(Number.isFinite(st.offsetX) && Number.isFinite(st.offsetY) && Number.isFinite(st.tilt));
        if (step > 1 && rem > 0) {
          assert.ok(Math.abs(st.offsetX - prevX) < 15, `Unexpected discontinuity at step ${step}`);
        }
        prevX = st.offsetX;
      }
    }
  });

  it('draws back and front dynamic VFX for every base mecha, dual form, and combiner with zero save/restore', () => {
    const state = createMechaAttackAnimState();
    const fakeSprite = { complete: true, naturalWidth: 128 };
    const entries = Object.values(MECHA_ATTACK_PROFILES);
    assert.equal(entries.length, 21, 'Expected 12 base-form profiles + 9 combiner profiles = 21 total');

    for (const profile of entries) {
      const [typeId, form] = profile.id.includes(':') ? profile.id.split(':') : [profile.id, null];
      for (const rem of [0.85, 0.62]) {
        evaluateMechaAttackAnim(typeId, form, rem, 1, 0, 1, state);
        const rec = createRecordingCtx();
        const opts = { sprite: fakeSprite, drawSize: 96, spriteOffsetY: -90, centerY: -42, time: 1.5, uid: 3 };
        drawMechaAttackFxBack(rec.ctx, state, opts);
        drawMechaAttackFxFront(rec.ctx, state, opts);
        assert.ok(rec.ops.length > 0, `Expected non-empty draw ops for ${profile.id} at rem=${rem}`);
        assert.ok(!rec.ops.includes('save') && !rec.ops.includes('restore'), `Hot loop VFX for ${profile.id} must not call save/restore`);
      }
    }
  });
});

describe('Upgraded High-Contrast Status Effect Overlays (Burn, Freeze, Shock, Armor Break)', () => {
  it('drawBurnOverlay renders rising black smoke, scorch flicker, multi-layer flames, and embers for allies and enemies', () => {
    for (const isAlly of [true, false]) {
      const rec = createRecordingCtx();
      drawBurnOverlay(rec.ctx, 96, -90, -42, 2.35, 7, isAlly);
      assert.ok(rec.fills.includes('#18181b'), 'Burn must render dark rising black smoke');
      assert.ok(rec.fills.includes('#3f3f46'), 'Burn must render layered charcoal smoke highlight');
      assert.ok(rec.fills.some((c) => typeof c === 'string' && c.startsWith('rgba(234, 88, 12,')), 'Burn must render scorch heat flicker');
      assert.ok(rec.fills.includes('#991b1b') && rec.fills.includes('#fb923c') && rec.fills.includes('#fef08a'), 'Burn must render 3D multi-layer crimson/orange/yellow flames');
      assert.ok(!rec.ops.includes('save') && !rec.ops.includes('restore'), 'drawBurnOverlay must not call save/restore');
    }
  });

  it('drawFreezeOverlay, drawShockOverlay, and drawArmorBreakOverlay render high-contrast outlines and badges', () => {
    // Freeze (both ally and enemy get dark teal outline + icicles + frost glints)
    for (const isEnemy of [false, true]) {
      const rec = createRecordingCtx();
      drawFreezeOverlay(rec.ctx, 96, -90, isEnemy, 1.2);
      assert.ok(rec.strokes.includes('#0e7490'), 'Freeze must use dark teal outer rim for contrast on blue mechas');
      assert.ok(rec.fills.includes('#cffafe') && rec.fills.includes('#ffffff'), 'Freeze must include top icicles and star glints');
    }

    // Shock (dark indigo outer stroke + bright yellow lightning + white core)
    {
      const rec = createRecordingCtx();
      drawShockOverlay(rec.ctx, 96, -90, -42, 1.8, 4);
      assert.ok(rec.strokes.includes('#312e81'), 'Shock must outline lightning in dark indigo for contrast on gold mechas');
      assert.ok(rec.strokes.includes('#facc15') && rec.strokes.includes('#ffffff'), 'Shock must draw yellow + white arcs');
    }

    // Armor Break / Defense Break (dashed fracture ring + cracked shield + jagged yellow crack)
    for (const isAlly of [true, false]) {
      const rec = createRecordingCtx();
      drawArmorBreakOverlay(rec.ctx, 96, -90, -42, 1.4, 5, isAlly);
      assert.ok(rec.ops.includes('dash:2') && rec.ops.includes('dash:0'), 'Armor break must draw and reset dashed ring');
      assert.ok(rec.strokes.includes('#fef08a'), 'Armor break must draw jagged yellow crack inside shield emblem');
    }
  });
});

describe('Attack-Pose Frame-2 Auto-Switch Hook & Renderer Performance Invariants', () => {
  it('parses all drop-in attack sprite filename conventions and preserves form boundaries on fallback', () => {
    assert.equal(parseMechaAttackSpritePath('../assets/sprites/mecha_saber_atk.webp'), 'ally:saber:atk');
    assert.equal(parseMechaAttackSpritePath('../assets/sprites/mecha_saber_evo_atk.webp'), 'ally:saber:evo:atk');
    assert.equal(parseMechaAttackSpritePath('../assets/sprites/mecha_shield_humanoid_atk.webp'), 'ally:shield:humanoid:atk');
    assert.equal(parseMechaAttackSpritePath('../assets/sprites/mecha_shield_humanoid_evo_atk.webp'), 'ally:shield:humanoid_evo:atk');
    assert.equal(parseMechaAttackSpritePath('../assets/sprites/mecha_combine_aegisblade_atk.webp'), 'ally:combine_aegisblade:atk');
    assert.equal(parseMechaAttackSpritePath('../assets/sprites/mecha_saber.webp'), null);

    assert.deepEqual(
      getMechaAttackFallbackKeys('shield', 'ally:shield:humanoid_evo'),
      ['ally:shield:humanoid_evo:atk', 'ally:shield:humanoid:atk'],
      'Humanoid evo must fall back only to humanoid attack pose, never beast'
    );
    assert.deepEqual(
      getMechaAttackFallbackKeys('saber', 'ally:saber:evo'),
      ['ally:saber:evo:atk', 'ally:saber:atk']
    );
    assert.deepEqual(
      getMechaAttackFallbackKeys('combine_dragoon', 'ally:combine_dragoon'),
      ['ally:combine_dragoon:atk']
    );
  });

  it('wires attack-pose hooks and upgraded status overlays into sprites.js and both renderers with zero shadowBlur', () => {
    const animSrc = fs.readFileSync(path.join(ROOT, 'src/engine/mechaAnimRenderer.js'), 'utf8');
    const spritesSrc = fs.readFileSync(path.join(ROOT, 'src/engine/sprites.js'), 'utf8');
    const renClassic = fs.readFileSync(path.join(ROOT, 'src/engine/renderer.js'), 'utf8');
    const renPvz = fs.readFileSync(path.join(ROOT, 'src/pvz/rendererPvz.js'), 'utf8');

    for (const [name, src] of [
      ['mechaAnimRenderer.js', animSrc],
      ['sprites.js', spritesSrc],
      ['renderer.js', renClassic],
      ['rendererPvz.js', renPvz],
    ]) {
      assert.ok(!/\.shadowBlur\b/.test(src), `${name} must strictly never use shadowBlur`);
    }

    assert.ok(spritesSrc.includes('MECHA_ATTACK_SPRITE_URLS'), 'sprites.js must export MECHA_ATTACK_SPRITE_URLS');
    assert.ok(spritesSrc.includes('import.meta.glob'), 'sprites.js must auto-discover drop-in mecha_*_atk.webp files');
    assert.ok(spritesSrc.includes('export function getMechaAttackSprite('), 'sprites.js must export getMechaAttackSprite');
    assert.ok(spritesSrc.includes('export function getMechaPoseSprite('), 'sprites.js must export getMechaPoseSprite');

    for (const [label, src] of [
      ['Classic renderer', renClassic],
      ['PvZ renderer', renPvz],
    ]) {
      assert.ok(src.includes('evaluateMechaAttackAnim('), `${label} must evaluate 3-stage attack animation`);
      assert.ok(src.includes('getMechaAttackSprite('), `${label} must hook Frame-2 attack pose switching`);
      assert.ok(src.includes('drawMechaAttackFxBack('), `${label} must draw back-layer attack VFX`);
      assert.ok(src.includes('drawMechaAttackFxFront('), `${label} must draw front-layer attack VFX`);
      assert.ok(src.includes('drawBurnOverlay('), `${label} must use upgraded shared drawBurnOverlay`);
      assert.ok(src.includes('drawFreezeOverlay('), `${label} must use upgraded shared drawFreezeOverlay`);
      assert.ok(src.includes('drawShockOverlay('), `${label} must use upgraded shared drawShockOverlay`);
      assert.ok(src.includes('drawArmorBreakOverlay('), `${label} must use upgraded shared drawArmorBreakOverlay`);
    }
  });
});
