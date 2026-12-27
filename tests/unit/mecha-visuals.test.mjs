import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  TALENT_ARMAMENT_SPECS,
  getTalentArmamentSpec,
  drawTalentArmamentBack,
  drawTalentArmamentFront,
} from '../../src/engine/talentArmamentRenderer.js';
import { MECHA_UNITS, STAGES } from '../../src/data/gameData.js';
import { BattleEngine } from '../../src/engine/battle.js';
import { createDefaultSave } from '../../src/engine/storage.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const MECHA_IDS = ['shield', 'beam', 'falcon', 'missile', 'saber', 'funnel', 'ace'];

function createMockCtx() {
  const ops = [];
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    beginPath: () => ops.push('beginPath'),
    closePath: () => ops.push('closePath'),
    moveTo: () => ops.push('moveTo'),
    lineTo: () => ops.push('lineTo'),
    arc: () => ops.push('arc'),
    ellipse: () => ops.push('ellipse'),
    fill: () => ops.push('fill'),
    stroke: () => ops.push('stroke'),
    save: () => ops.push('save'),
    restore: () => ops.push('restore'),
  };
  return { ctx, ops };
}

describe('v5.0 Mecha Evolution Sprites & Registry', () => {
  it('all 7 mechas have valid base and evo WebP sprites on disk', () => {
    for (const id of MECHA_IDS) {
      for (const suffix of ['', '_evo']) {
        const fp = path.join(ROOT, 'src/assets/sprites', `mecha_${id}${suffix}.webp`);
        assert.ok(fs.existsSync(fp), `Missing sprite file: ${fp}`);
        const buf = fs.readFileSync(fp);
        assert.ok(buf.length > 512, `Sprite file unexpectedly small: ${fp}`);
        assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF', `Invalid RIFF header: ${fp}`);
        assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP', `Invalid WEBP header: ${fp}`);
      }
    }
  });

  it('sprites.js registers, preloads, and exposes evo sprite switching helpers for all 7 mechas', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/engine/sprites.js'), 'utf8');
    for (const id of MECHA_IDS) {
      assert.ok(src.includes(`mecha_${id}_evo.webp`), `sprites.js missing import for mecha_${id}_evo.webp`);
    }
    for (const id of ['shield', 'beam', 'falcon', 'missile', 'funnel']) {
      assert.ok(src.includes(`mecha_${id}_humanoid.webp`), `sprites.js missing import for mecha_${id}_humanoid.webp`);
    }
    assert.ok(src.includes('export const MECHA_EVO_SPRITE_URLS'), 'Missing MECHA_EVO_SPRITE_URLS export');
    assert.ok(src.includes('export function getMechaSpriteUrl('), 'Missing getMechaSpriteUrl export');
    assert.ok(src.includes('export function getMechaSpriteKey('), 'Missing getMechaSpriteKey export');
    assert.ok(src.includes('export function getMechaSprite('), 'Missing getMechaSprite export');
    assert.ok(src.includes('`ally:${k}:evo`'), 'preloadAllSprites must preload ally:<id>:evo keys');
  });

  it('Classic and PvZ UIs and Canvas renderers all route mecha visuals through evo-aware helpers', () => {
    const mainClassic = fs.readFileSync(path.join(ROOT, 'src/main.js'), 'utf8');
    const mainPvz = fs.readFileSync(path.join(ROOT, 'src/pvz/mainPvz.js'), 'utf8');
    const renClassic = fs.readFileSync(path.join(ROOT, 'src/engine/renderer.js'), 'utf8');
    const renPvz = fs.readFileSync(path.join(ROOT, 'src/pvz/rendererPvz.js'), 'utf8');

    assert.ok(mainClassic.includes('getMechaSpriteUrl(u.id, evo, form)'), 'Classic hangar must use form-aware getMechaSpriteUrl');
    assert.ok(mainClassic.includes('getMechaSpriteUrl(c.def.id, c.evoStage, c.form)'), 'Classic deck card must use form-aware getMechaSpriteUrl');
    assert.ok(mainPvz.includes('getMechaSpriteUrl(u.id, evo, form)'), 'PvZ hangar must use form-aware getMechaSpriteUrl');
    assert.ok(mainPvz.includes('getMechaSpriteUrl(c.def.id, c.evoStage, c.form)'), 'PvZ deck card must use form-aware getMechaSpriteUrl');

    assert.ok(renClassic.includes('getMechaSprite(u.typeId, evo, u.form || null)'), 'Classic drawQMecha must use form-aware getMechaSprite');
    assert.ok(renClassic.includes('getMechaSprite(ai.typeId, ai.evoStage || 0, ai.form || null)'), 'Classic afterimage must use form-aware getMechaSprite');
    assert.ok(renPvz.includes('getMechaSprite(u.def.id, u.evoStage || 0, u.form || null)'), 'PvZ drawMecha must use form-aware getMechaSprite');
    assert.ok(renPvz.includes('getMechaSprite(card.def.id, card.evoStage || 0, card.form || null)'), 'PvZ ghost preview must use form-aware getMechaSprite');
  });
});

describe('v5.0 Pilot Talent Armament Overlay Renderer', () => {
  it('defines specs for assault, ironwall, and navigator while returning null for default', () => {
    assert.equal(getTalentArmamentSpec('default'), null);
    assert.equal(getTalentArmamentSpec('unknown'), null);
    assert.equal(getTalentArmamentSpec('assault')?.id, 'flame_wings');
    assert.equal(getTalentArmamentSpec('ironwall')?.id, 'hex_shield');
    assert.equal(getTalentArmamentSpec('navigator')?.id, 'quantum_drones');
    assert.equal(Object.keys(TALENT_ARMAMENT_SPECS).length, 3);
  });

  it('draws zero operations for default branch and correct layers for all 3 branches without save/restore or shadowBlur', () => {
    const opts = { centerY: -45, drawSize: 96, time: 1.25, uid: 7 };

    // default -> no-op
    {
      const { ctx, ops } = createMockCtx();
      drawTalentArmamentBack(ctx, 'default', opts);
      drawTalentArmamentFront(ctx, 'default', opts);
      assert.equal(ops.length, 0);
    }

    // assault -> back layer only (flame wings)
    {
      const back = createMockCtx();
      const front = createMockCtx();
      drawTalentArmamentBack(back.ctx, 'assault', opts);
      drawTalentArmamentFront(front.ctx, 'assault', opts);
      assert.ok(back.ops.includes('fill'), 'assault should draw flame wings in back layer');
      assert.equal(front.ops.length, 0, 'assault should not draw in front layer');
      assert.ok(!back.ops.includes('save') && !back.ops.includes('restore'), 'no nested save/restore in hot loop');
    }

    // ironwall -> front layer only (hex shield armor)
    {
      const back = createMockCtx();
      const front = createMockCtx();
      drawTalentArmamentBack(back.ctx, 'ironwall', opts);
      drawTalentArmamentFront(front.ctx, 'ironwall', opts);
      assert.equal(back.ops.length, 0, 'ironwall should not draw in back layer');
      assert.ok(front.ops.includes('fill') && front.ops.includes('stroke'), 'ironwall should draw hex shield in front layer');
      assert.ok(!front.ops.includes('save') && !front.ops.includes('restore'), 'no nested save/restore in hot loop');
    }

    // navigator -> both back and front layers (3D orbiting quantum drones)
    {
      const back = createMockCtx();
      const front = createMockCtx();
      drawTalentArmamentBack(back.ctx, 'navigator', opts);
      drawTalentArmamentFront(front.ctx, 'navigator', opts);
      assert.ok(back.ops.includes('ellipse') && back.ops.includes('fill'), 'navigator should draw back orbit & drone');
      assert.ok(front.ops.includes('ellipse') && front.ops.includes('fill'), 'navigator should draw front orbit & drone');
      assert.ok(!back.ops.includes('save') && !front.ops.includes('save'), 'no nested save/restore in hot loop');
    }

    const src = fs.readFileSync(path.join(ROOT, 'src/engine/talentArmamentRenderer.js'), 'utf8');
    assert.ok(!/\.shadowBlur\b/.test(src), 'talentArmamentRenderer must never use shadowBlur');
  });

  it('Classic and PvZ renderers both wire talent armament overlays to dominantTalentBranch', () => {
    const renClassic = fs.readFileSync(path.join(ROOT, 'src/engine/renderer.js'), 'utf8');
    const renPvz = fs.readFileSync(path.join(ROOT, 'src/pvz/rendererPvz.js'), 'utf8');

    for (const [label, src] of [
      ['Classic renderer', renClassic],
      ['PvZ renderer', renPvz],
    ]) {
      assert.ok(src.includes('drawTalentArmamentBack('), `${label} missing drawTalentArmamentBack call`);
      assert.ok(src.includes('drawTalentArmamentFront('), `${label} missing drawTalentArmamentFront call`);
      assert.ok(src.includes('state.dominantTalentBranch'), `${label} must read state.dominantTalentBranch`);
    }
  });
});

describe('Ace Low-Altitude Hover Visuals & Ground Balance Invariants', () => {
  it('keeps Ace as a ground-targetable unit while both renderers apply low-altitude hover visuals without shadowBlur', () => {
    const aceDef = MECHA_UNITS.find((u) => u.id === 'ace');
    assert.ok(aceDef, 'Ace definition must exist');
    assert.equal(aceDef.flying, false, 'Ace must remain flying=false to preserve ground-lane balance');

    const renClassic = fs.readFileSync(path.join(ROOT, 'src/engine/renderer.js'), 'utf8');
    const renPvz = fs.readFileSync(path.join(ROOT, 'src/pvz/rendererPvz.js'), 'utf8');

    assert.ok(renClassic.includes('export const ACE_HOVER_LIFT_PX = 16'), 'Classic renderer must define ACE_HOVER_LIFT_PX');
    assert.ok(renClassic.includes("const isLowHover = !u.flying && u.typeId === 'ace'"), 'Classic renderer must detect low-hover Ace');
    assert.ok(renClassic.includes('y + bob - hoverLift - kbZ'), 'Classic renderer must lift Ace body by hoverLift');
    assert.ok(!/\.shadowBlur\b/.test(renClassic), 'Classic renderer must never use shadowBlur');

    assert.ok(renPvz.includes("const isLowHover = id === 'ace'"), 'PvZ renderer must detect low-hover Ace');
    assert.ok(renPvz.includes('const bodyY = bob - hoverLift'), 'PvZ renderer must offset Ace body and overlays by bodyY');
    assert.ok(renPvz.includes('previewHoverLift'), 'PvZ placement preview must lift Ace ghost sprite');
    assert.ok(!/\.shadowBlur\b/.test(renPvz), 'PvZ renderer must never use shadowBlur');
  });

  it('aligns Classic Ace muzzle and Judgement Beam height with low-altitude hover while keeping Ace targetable by ground melee', () => {
    const save = createDefaultSave();
    save.unlockedUnits = ['shield', 'beam', 'ace'];
    save.deck = ['shield', 'beam', 'ace'];
    const mockRenderer = { groundY: 320, airY: 145, render() {}, resize() {}, destroy() {} };
    const engine = new BattleEngine(STAGES[0], save, mockRenderer, {
      onHudUpdate() {},
      onBattleEnd() {},
      onKeyFeedback() {},
      onExpGain() {},
    });

    const aceCard = engine.cards.find((c) => c.def.id === 'ace');
    assert.ok(aceCard, 'Ace card must be in deck');
    engine.spawnAlly(aceCard);
    const ace = engine.allies.find((a) => a.typeId === 'ace');
    assert.ok(ace, 'Ace must spawn');
    assert.equal(ace.flying, false, 'Spawned Ace must remain non-flying for ground combat');

    // Ground melee (canHitAir = false) must still be able to hit hovering Ace
    ace.x = 300;
    const hitTarget = engine.findNearestAlly(330, 50, false);
    assert.equal(hitTarget?.uid, ace.uid, 'Ground melee enemies must still target low-hovering Ace');

    // Ace attack projectile must launch from lifted hover altitude (16px above standard ground muzzle)
    engine.spawnEnemy('cube');
    const enemy = engine.enemies[0];
    enemy.x = 460;
    engine.reactorTimer = 5;
    engine.performAllyAttack(ace, enemy);
    const nova = engine.projectiles.find((p) => p.kind === 'star_nova');
    assert.ok(nova, 'Ace must fire star_nova projectile');
    const expectedBaseMuzzleY = 320 - Math.round(42 * engine.getAllyVisualScale(ace)) - 4;
    assert.equal(nova.y0, expectedBaseMuzzleY - 16, 'Ace star_nova y0 must be elevated by 16px hover lift');

    // Signature Judgement Beam must also originate at lifted height (gy - 68)
    engine.beams = [];
    engine.triggerTypeOverdrive('ace', false);
    const judgeBeam = engine.beams[engine.beams.length - 1];
    assert.ok(judgeBeam, 'Ace signature skill must emit Judgement Beam');
    assert.equal(judgeBeam.y1, 320 - 68, 'Ace Judgement Beam must align with low-altitude hover height');
  });
});
