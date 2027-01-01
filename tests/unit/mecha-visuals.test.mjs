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
import { BASE_TURRETS, MECHA_UNITS, STAGES } from '../../src/data/gameData.js';
import { BASE_TURRETS as PVZ_BASE_TURRETS } from '../../src/pvz/gameDataPvz.js';
import { BattleEngine } from '../../src/engine/battle.js';
import { createDefaultSave } from '../../src/engine/storage.js';
import { resolveMechaVisualVariant } from '../../src/engine/mechaForms.js';
import {
  buildMechaPreviewVariants,
  showMechaPreviewModal,
  closeMechaPreviewModal,
  buildTurretPreviewData,
  showTurretPreviewModal,
} from '../../src/ui/mechaPreviewModal.js';
import { uiIcon } from '../../src/ui/icons.js';
import { getPlayerBaseTurretPreviewUrl } from '../../src/engine/turretRenderer.js';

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
      assert.ok(src.includes(`mecha_${id}_humanoid_evo.webp`), `sprites.js missing import for mecha_${id}_humanoid_evo.webp`);
    }
    assert.ok(src.includes('export const MECHA_EVO_SPRITE_URLS'), 'Missing MECHA_EVO_SPRITE_URLS export');
    assert.ok(src.includes('export const MECHA_HUMANOID_EVO_SPRITE_URLS'), 'Missing MECHA_HUMANOID_EVO_SPRITE_URLS export');
    assert.ok(src.includes('export function getMechaSpriteUrl('), 'Missing getMechaSpriteUrl export');
    assert.ok(src.includes('export function getMechaSpriteKey('), 'Missing getMechaSpriteKey export');
    assert.ok(src.includes('export function getMechaSprite('), 'Missing getMechaSprite export');
    assert.ok(src.includes('`ally:${k}:evo`'), 'preloadAllSprites must preload ally:<id>:evo keys');
    assert.ok(src.includes('`ally:${k}:humanoid_evo`'), 'preloadAllSprites must preload ally:<id>:humanoid_evo keys');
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

describe('Hangar Mecha Zoom Preview Lightbox', () => {
  const stubGetSpriteUrl = (unitId, evoStage, form) => {
    const variant = resolveMechaVisualVariant(unitId, evoStage, form);
    return `mock://${unitId}/${variant}.webp`;
  };

  it('registers zoom icon and exposes headless-safe modal helpers', () => {
    const zoomSvg = uiIcon('zoom', { size: 14 });
    assert.ok(zoomSvg.includes('<svg') && zoomSvg.includes('circle'), 'zoom icon must render SVG markup');
    assert.doesNotThrow(() => showMechaPreviewModal({ unit: MECHA_UNITS[0], level: 1, getSpriteUrl: stubGetSpriteUrl }));
    assert.doesNotThrow(() => closeMechaPreviewModal());
  });

  it('builds deduplicated preview variants for all 7 mechas and marks the current look active', () => {
    for (const unit of MECHA_UNITS) {
      const lv1Variants = buildMechaPreviewVariants(unit, { level: 1, form: null, getSpriteUrl: stubGetSpriteUrl });
      const urls = new Set(lv1Variants.map((v) => v.spriteUrl));
      assert.equal(urls.size, lv1Variants.length, `${unit.id} preview variants must be deduplicated`);
      assert.equal(lv1Variants.filter((v) => v.isCurrent).length, 1, `${unit.id} must have exactly one active variant`);

      if (unit.id === 'saber' || unit.id === 'ace') {
        assert.equal(lv1Variants.length, 2, `${unit.id} pure humanoid should expose base + evo preview tabs`);
        assert.equal(lv1Variants.find((v) => v.isCurrent)?.id, 'base');

        const lv5Variants = buildMechaPreviewVariants(unit, { level: 5, form: null, getSpriteUrl: stubGetSpriteUrl });
        assert.equal(lv5Variants.find((v) => v.isCurrent)?.id, 'evo', `${unit.id} Lv5 should default to evo look`);
      } else {
        assert.equal(lv1Variants.length, 4, `${unit.id} dual-form mecha should expose humanoid + humanoid_evo + beast + beast_evo tabs`);
        const humanoidEvoVariants = buildMechaPreviewVariants(unit, { level: 6, form: 'humanoid', getSpriteUrl: stubGetSpriteUrl });
        assert.equal(humanoidEvoVariants.find((v) => v.isCurrent)?.id, 'humanoid_evo', `${unit.id} Lv6 humanoid should default to humanoid_evo`);
        const beastEvoVariants = buildMechaPreviewVariants(unit, { level: 6, form: 'beast', getSpriteUrl: stubGetSpriteUrl });
        assert.equal(beastEvoVariants.find((v) => v.isCurrent)?.id, 'beast_evo', `${unit.id} Lv6 beast should default to beast_evo`);
      }
    }
  });

  it('wires zoom button and preview modal into both Classic and PvZ hangar cards', () => {
    const mainClassic = fs.readFileSync(path.join(ROOT, 'src/main.js'), 'utf8');
    const mainPvz = fs.readFileSync(path.join(ROOT, 'src/pvz/mainPvz.js'), 'utf8');
    for (const [label, src] of [['Classic', mainClassic], ['PvZ', mainPvz]]) {
      assert.ok(src.includes('class="hangar-zoom-btn"'), `${label} hangar card must render zoom button`);
      assert.ok(src.includes('data-unit-preview='), `${label} hangar bay must be clickable for zoom preview`);
      assert.ok(src.includes('showMechaPreviewModal('), `${label} must open showMechaPreviewModal on click`);
      assert.ok(src.includes('closeMechaPreviewModal()'), `${label} must close preview modal on lobby/battle transitions`);
    }
  });
});

describe('Lobby Talent Branch Backgrounds, Stat Watermarks & Base Turret Previews', () => {
  const BRANCHES = ['assault', 'ironwall', 'navigator'];
  const TURRET_IDS = ['knockback', 'freeze', 'burn', 'pierce'];

  it('all 3 vertical talent branch WebP backgrounds exist, are valid WEBP, and stay under 100KB inline limit', () => {
    for (const branch of BRANCHES) {
      const fp = path.join(ROOT, 'src/assets/backgrounds', `bg_talent_${branch}.webp`);
      assert.ok(fs.existsSync(fp), `Missing talent background: ${fp}`);
      const buf = fs.readFileSync(fp);
      assert.ok(buf.length > 4096, `Talent background unexpectedly small: ${fp}`);
      assert.ok(buf.length < 100_000, `Talent background exceeds 100KB inline limit: ${fp} (${buf.length}B)`);
      assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF', `Invalid RIFF header: ${fp}`);
      assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP', `Invalid WEBP header: ${fp}`);
    }
  });

  it('all 4 cel-shaded base turret WebP sprites exist, are valid WEBP, and stay under 100KB inline limit', () => {
    for (const id of TURRET_IDS) {
      const fp = path.join(ROOT, 'src/assets/sprites', `turret_${id}.webp`);
      assert.ok(fs.existsSync(fp), `Missing base turret sprite: ${fp}`);
      const buf = fs.readFileSync(fp);
      assert.ok(buf.length > 4096, `Base turret sprite unexpectedly small: ${fp}`);
      assert.ok(buf.length < 100_000, `Base turret sprite exceeds 100KB inline limit: ${fp} (${buf.length}B)`);
      assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF', `Invalid RIFF header: ${fp}`);
      assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP', `Invalid WEBP header: ${fp}`);
    }
  });

  it('sprites.js registers and preloads all 3 talent branch backgrounds and all 4 base turret sprites', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/engine/sprites.js'), 'utf8');
    for (const branch of BRANCHES) {
      assert.ok(src.includes(`bg_talent_${branch}.webp`), `sprites.js missing import for bg_talent_${branch}.webp`);
    }
    for (const id of TURRET_IDS) {
      assert.ok(src.includes(`turret_${id}.webp`), `sprites.js missing import for turret_${id}.webp`);
    }
    assert.ok(src.includes('export const TALENT_BG_URLS'), 'Missing TALENT_BG_URLS export');
    assert.ok(src.includes('export function getTalentBgUrl('), 'Missing getTalentBgUrl export');
    assert.ok(src.includes('`talent_bg:${k}`'), 'preloadAllSprites must preload talent_bg keys');
    assert.ok(src.includes('export const TURRET_SPRITE_URLS'), 'Missing TURRET_SPRITE_URLS export');
    assert.ok(src.includes('export function getTurretSpriteUrl('), 'Missing getTurretSpriteUrl export');
    assert.ok(src.includes('export function getTurretSprite('), 'Missing getTurretSprite export');
    assert.ok(src.includes('`turret:${k}`'), 'preloadAllSprites must preload turret keys');
  });

  it('Classic and PvZ lobbies wire talent branch backgrounds, stat watermarks, and WebP turret previews', () => {
    for (const rel of ['src/main.js', 'src/pvz/mainPvz.js']) {
      const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      assert.ok(src.includes('getTalentBgUrl(tree.branch)'), `${rel} must load talent branch background`);
      assert.ok(src.includes('talent-branch-has-bg'), `${rel} must apply talent-branch-has-bg class`);
      assert.ok(src.includes('stat-card-watermark'), `${rel} must render stat-card-watermark`);
      assert.ok(src.includes('getTurretSpriteUrl(t.id)'), `${rel} must render WebP base turret sprite preview`);
      assert.ok(src.includes('turret-preview-bay'), `${rel} must wrap base turret preview in turret-preview-bay`);
    }
    const rendererSrc = fs.readFileSync(path.join(ROOT, 'src/engine/renderer.js'), 'utf8');
    assert.ok(rendererSrc.includes('getTurretSprite(turret.id)'), 'renderer.js must pass WebP turret sprite to drawPlayerBaseTurret');
  });

  it('all 4 base turrets use distinct 4-quadrant colors across both Classic and PvZ', () => {
    for (const [label, list] of [['Classic', BASE_TURRETS], ['PvZ', PVZ_BASE_TURRETS]]) {
      const colors = list.map((t) => t.color.toLowerCase());
      assert.equal(new Set(colors).size, 4, `${label} BASE_TURRETS must all have unique colors`);
      const byId = Object.fromEntries(list.map((t) => [t.id, t]));
      assert.notEqual(byId.knockback.color.toLowerCase(), byId.freeze.color.toLowerCase());
      assert.notEqual(byId.burn.color.toLowerCase(), byId.pierce.color.toLowerCase());
    }
  });

  it('getPlayerBaseTurretPreviewUrl is headless-safe in Node and turretRenderer stays shadowBlur-free', () => {
    for (const id of TURRET_IDS) {
      assert.equal(getPlayerBaseTurretPreviewUrl(id, '#f59e0b'), '');
    }
    const turretSrc = fs.readFileSync(path.join(ROOT, 'src/engine/turretRenderer.js'), 'utf8');
    assert.ok(!/shadowBlur\s*=/.test(turretSrc), 'turretRenderer must never assign shadowBlur');
  });

  it('exposes base cannon WebP zoom lightbox helpers and wires turret zoom buttons into Classic and PvZ hangars', () => {
    for (const turret of BASE_TURRETS) {
      const data = buildTurretPreviewData(turret, { level: 3, unlocked: true, spriteUrl: `mock://turret_${turret.id}.webp` });
      assert.equal(data?.id, turret.id);
      assert.equal(data?.title, turret.name);
      assert.equal(data?.statusText, '3 級');
      assert.equal(data?.spriteUrl, `mock://turret_${turret.id}.webp`);
      const lockedData = buildTurretPreviewData(turret, { level: 1, unlocked: false, spriteUrl: `mock://turret_${turret.id}.webp` });
      assert.equal(lockedData?.statusText, '未解鎖');
      assert.doesNotThrow(() => showTurretPreviewModal({ turret, level: 3, unlocked: true, spriteUrl: `mock://turret_${turret.id}.webp` }));
    }
    assert.equal(buildTurretPreviewData(null, { spriteUrl: 'mock://x.webp' }), null);
    assert.equal(buildTurretPreviewData(BASE_TURRETS[0], { spriteUrl: '' }), null);

    for (const rel of ['src/main.js', 'src/pvz/mainPvz.js']) {
      const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      assert.ok(src.includes('data-turret-preview='), `${rel} turret preview bay must be clickable for zoom showcase`);
      assert.ok(src.includes('turret-zoom-btn'), `${rel} turret card must render turret-zoom-btn magnifying glass`);
      assert.ok(src.includes('showTurretPreviewModal({ turret: t, level: tLv, unlocked, spriteUrl: getTurretSpriteUrl(t.id) })'), `${rel} must pass WebP turret spriteUrl into showTurretPreviewModal`);
    }
  });
});

describe('Stage-Exclusive Enemy Fortress Sprites & Progressive Sizing', () => {
  it('all 6 enemy fortress WebP sprites exist, stay under 100KB, map distinctly across themes, and scale monotonically', async () => {
    const { getEnemyBaseSpriteKey, getEnemyBaseSize, STAGES, DEMON_STAGES } = await import('../../src/data/gameData.js');
    const files = [
      'base_enemy.webp',
      'base_enemy_canyon.webp',
      'base_enemy_skybridge.webp',
      'base_enemy_port.webp',
      'base_enemy_fortress.webp',
      'base_enemy_demon.webp',
      'base_enemy_stargate.webp',
    ];
    const spritesSrc = fs.readFileSync(path.join(ROOT, 'src/engine/sprites.js'), 'utf8');
    const renClassic = fs.readFileSync(path.join(ROOT, 'src/engine/renderer.js'), 'utf8');

    for (const name of files) {
      const fp = path.join(ROOT, 'src/assets/sprites', name);
      assert.ok(fs.existsSync(fp), `Missing enemy fortress sprite: ${fp}`);
      const buf = fs.readFileSync(fp);
      assert.ok(buf.length > 2048 && buf.length < 100_000, `Unexpected sprite size for ${fp}: ${buf.length}B`);
      assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF');
      assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP');
      assert.ok(spritesSrc.includes(name), `sprites.js must import ${name}`);
    }

    const themeKeys = new Set(['meadow', 'canyon', 'skybridge', 'port', 'fortress', 'shrine', 'stargate'].map((t) => getEnemyBaseSpriteKey(t, false)));
    assert.equal(themeKeys.size, 7, 'Themes including Stage 9 Stargate must map to 7 distinct enemy fortress sprites');
    assert.equal(getEnemyBaseSpriteKey('stargate', false), 'base:enemy_stargate', 'Stage 9 Stargate must use Star-Ring Stargate Fortress');
    assert.equal(getEnemyBaseSpriteKey('fortress', false), 'base:enemy_demon', 'Stage 5 Fortress must use Dragon Crystal Spire');
    assert.equal(getEnemyBaseSpriteKey('shrine', false), 'base:enemy_fortress', 'Stage 6 Shrine must use Yokai Pagoda Keep');
    assert.ok(renClassic.includes('getEnemyBaseSprite('), 'Classic BattleRenderer must use getEnemyBaseSprite()');
    assert.ok(renClassic.includes('getEnemyBaseSize('), 'Classic BattleRenderer must scale enemy fortress via getEnemyBaseSize()');

    for (let i = 1; i < STAGES.length; i++) {
      assert.ok(
        getEnemyBaseSize(STAGES[i]) > getEnemyBaseSize(STAGES[i - 1]),
        `Normal stage ${i + 1} fortress must be larger than stage ${i}`
      );
    }
    for (let i = 1; i < DEMON_STAGES.length; i++) {
      assert.ok(
        getEnemyBaseSize(DEMON_STAGES[i]) > getEnemyBaseSize(DEMON_STAGES[i - 1]),
        `Demon stage ${i + 1} fortress must be larger than demon stage ${i}`
      );
    }
  });
});
