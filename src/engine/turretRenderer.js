// Distinct Cel-Shaded Base & Enemy Fortress Cannon Turret Renderer
// - Player Base: 4 unique mechanical silhouettes (knockback, freeze, burn, pierce) facing RIGHT
// - Enemy Fortress: 9 stage-themed silhouettes (gale, lava, storm, barrage, void, yokai, shura, omega, super) facing LEFT
// Performance invariants: zero ctx.shadowBlur, single ctx.save()/restore() per turret.

import { roundRect as roundRectPath } from './vfxRenderer.js';

const PLAYER_PIERCE_COILS = [16, 29, 42];
const BARRAGE_WARHEAD_YS = [-23, -19.5];
const BARRAGE_BARREL_YS = [-8, -1.5, 5];
const ENEMY_MUZZLE_COORDS = {
  super: { x: -50, y: 0 },
  gale: { x: -46, y: 0 },
  lava: { x: -44, y: -13 },
  storm: { x: -45, y: 0 },
  barrage: { x: -47, y: 2 },
  void: { x: -46, y: 0 },
  yokai: { x: -44, y: 0 },
  shura: { x: -46, y: 0 },
  omega: { x: -52, y: 0 },
};

export function drawPlayerBaseTurret(ctx, tx, ty, opts = {}) {
  const {
    turretId = 'knockback',
    color = '#f59e0b',
    time = 0,
    ready = false,
    chargeRatio = 0,
    isOverheated = false,
    isWarm = false,
    sprite = null,
  } = opts;

  const outline = '#0f172a';
  const bodyTone = isOverheated ? '#ef4444' : isWarm ? '#fb923c' : color;
  const glowRatio = ready ? 1 : Math.max(0, Math.min(1, chargeRatio));

  ctx.save();
  ctx.translate(tx, ty);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Prefer crisp 2D cel-shaded WebP turret sprite when preloaded
  if (sprite && sprite.complete && sprite.naturalWidth > 0) {
    const drawSize = 62;
    const dx = -20;
    const dy = -42;

    if (ready && !isOverheated) {
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(10, -10, 28 + Math.sin(time * 9) * 3, 0, Math.PI * 2);
      ctx.stroke();
    } else if (isOverheated) {
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(10, -10, 26 + Math.sin(time * 16) * 2.5, 0, Math.PI * 2);
      ctx.stroke();
    } else if (isWarm) {
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(10, -10, 25, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.drawImage(sprite, dx, dy, drawSize, drawSize);

    if (ready && !isOverheated) {
      // Crisp cel-shaded star glint at barrel muzzle
      const mx = turretId === 'pierce' ? 40 : 34;
      const my = turretId === 'freeze' ? -12 : -18;
      const r = 6.5 + Math.sin(time * 16) * 2;
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.moveTo(mx, my - r);
      ctx.lineTo(mx + r * 0.38, my - r * 0.35);
      ctx.lineTo(mx + r, my);
      ctx.lineTo(mx + r * 0.38, my + r * 0.35);
      ctx.lineTo(mx, my + r);
      ctx.lineTo(mx - r * 0.38, my + r * 0.35);
      ctx.lineTo(mx - r, my);
      ctx.lineTo(mx - r * 0.38, my - r * 0.35);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();
    return;
  }

  // Fallback procedural silhouette (headless tests / pre-load first frame)
  // Common heavy armored mounting collar
  ctx.fillStyle = '#334155';
  ctx.strokeStyle = outline;
  ctx.lineWidth = 2.4;
  roundRectPath(ctx, -16, -13, 24, 26, 7);
  ctx.fill();
  ctx.stroke();

  if (turretId === 'freeze') {
    // Cryo Prism Cannon: frost-white housing + faceted ice-crystal prism barrel + cooling fins
    // Rear cooling fins
    ctx.fillStyle = '#0284c7';
    ctx.beginPath();
    ctx.moveTo(-14, -14);
    ctx.lineTo(-4, -20);
    ctx.lineTo(8, -14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-14, 14);
    ctx.lineTo(-4, 20);
    ctx.lineTo(8, 14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Faceted ice prism barrel
    ctx.fillStyle = isOverheated ? '#fca5a5' : '#67e8f9';
    ctx.beginPath();
    ctx.moveTo(4, -10);
    ctx.lineTo(36, -12);
    ctx.lineTo(44, 0);
    ctx.lineTo(36, 12);
    ctx.lineTo(4, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Bright upper crystal facet highlight
    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.moveTo(8, -7);
    ctx.lineTo(35, -8.5);
    ctx.lineTo(40, 0);
    ctx.lineTo(8, -1);
    ctx.closePath();
    ctx.fill();

    // Frost-white dome core
    ctx.fillStyle = '#f0f9ff';
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = bodyTone;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(7, 0);
    ctx.lineTo(0, 8);
    ctx.lineTo(-7, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (ready && !isOverheated) {
      // Orbiting ice-crystal shards at muzzle
      ctx.fillStyle = '#e0f2fe';
      ctx.strokeStyle = '#0891b2';
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 3; i++) {
        const ang = time * 4.5 + (i * Math.PI * 2) / 3;
        const sx = 43 + Math.cos(ang) * 9;
        const sy = Math.sin(ang) * 13;
        ctx.beginPath();
        ctx.moveTo(sx, sy - 5);
        ctx.lineTo(sx + 3.5, sy);
        ctx.lineTo(sx, sy + 5);
        ctx.lineTo(sx - 3.5, sy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }
  } else if (turretId === 'burn') {
    // Twin-Barrel Magma Heavy Cannon: crimson-charcoal dome + twin heavy barrels + flame vents
    ctx.fillStyle = '#1e293b';
    roundRectPath(ctx, 4, -14, 34, 11, 3.5);
    ctx.fill();
    ctx.stroke();
    roundRectPath(ctx, 4, 3, 34, 11, 3.5);
    ctx.fill();
    ctx.stroke();

    // Muzzle brake tips (red-gold heated tips)
    ctx.fillStyle = isOverheated ? '#fca5a5' : '#f97316';
    roundRectPath(ctx, 32, -15, 11, 13, 3);
    ctx.fill();
    ctx.stroke();
    roundRectPath(ctx, 32, 2, 11, 13, 3);
    ctx.fill();
    ctx.stroke();

    // Glowing heat vent stripes on barrels
    ctx.fillStyle = '#fde047';
    ctx.fillRect(14, -10.5, 12, 3.5);
    ctx.fillRect(14, 7, 12, 3.5);

    // Armored crimson dome
    ctx.fillStyle = bodyTone;
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Inner magma reactor window
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(2, 0, 6.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (ready && !isOverheated) {
      // Flickering muzzle sparks
      ctx.fillStyle = '#fde047';
      for (let i = 0; i < 3; i++) {
        const phase = (time * 3.8 + i * 0.33) % 1;
        const px = 44 + phase * 14;
        const py = (i - 1) * 8 + Math.sin(time * 22 + i * 3) * 3;
        ctx.beginPath();
        ctx.arc(px, py, 3.2 * (1 - phase * 0.6), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (turretId === 'pierce') {
    // Star-Breaker Long Rail Cannon: obsidian-gold turret + elongated rail barrel + 3 accelerator rings
    // Main long rail body
    ctx.fillStyle = '#1e293b';
    roundRectPath(ctx, 2, -8, 52, 16, 4);
    ctx.fill();
    ctx.stroke();

    // Glowing plasma core slit along the rail
    ctx.fillStyle = isOverheated ? '#fca5a5' : '#facc15';
    ctx.fillRect(10, -3, 41, 6);

    // 3 Accelerator coil rings
    ctx.fillStyle = bodyTone;
    for (let i = 0; i < PLAYER_PIERCE_COILS.length; i++) {
      roundRectPath(ctx, PLAYER_PIERCE_COILS[i], -12, 6, 24, 2.5);
      ctx.fill();
      ctx.stroke();
    }

    // Gold-trimmed commander turret dome
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(0, 0, 15.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = bodyTone;
    ctx.beginPath();
    ctx.arc(0, 0, 11.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(2, 0, 5, 0, Math.PI * 2);
    ctx.fill();

    if (ready && !isOverheated) {
      // Muzzle star-nova glint
      const r = 7 + Math.sin(time * 16) * 2.5;
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.moveTo(55, -r);
      ctx.lineTo(55 + r * 0.45, -r * 0.35);
      ctx.lineTo(55 + r, 0);
      ctx.lineTo(55 + r * 0.45, r * 0.35);
      ctx.lineTo(55, r);
      ctx.lineTo(55 - r * 0.45, r * 0.35);
      ctx.lineTo(55 - r, 0);
      ctx.lineTo(55 - r * 0.45, -r * 0.35);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    // Shockwave Tuning-Fork Rail Cannon (knockback): dual prongs + floating cyan energy orb
    // Upper & lower split rail prongs
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(4, -13);
    ctx.lineTo(39, -15);
    ctx.lineTo(45, -9);
    ctx.lineTo(36, -6);
    ctx.lineTo(4, -6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(4, 13);
    ctx.lineTo(39, 15);
    ctx.lineTo(45, 9);
    ctx.lineTo(36, 6);
    ctx.lineTo(4, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing accent strips on prongs
    ctx.fillStyle = bodyTone;
    ctx.fillRect(14, -12, 18, 3.2);
    ctx.fillRect(14, 8.8, 18, 3.2);

    // Floating energy orb between the forks
    const orbR = 4.2 + glowRatio * 3.2 + (ready ? Math.sin(time * 18) * 1.4 : 0);
    ctx.fillStyle = bodyTone;
    ctx.beginPath();
    ctx.arc(33, 0, orbR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(33, 0, orbR * 0.48, 0, Math.PI * 2);
    ctx.fill();

    // Dual-layer armored shield dome
    ctx.fillStyle = bodyTone;
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(-2, 0, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = bodyTone;
    ctx.beginPath();
    ctx.arc(-2, 0, 4, 0, Math.PI * 2);
    ctx.fill();

    if (ready && !isOverheated) {
      // Crackling electric arc between top & bottom forks
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(41, -10);
      ctx.lineTo(36 + Math.sin(time * 36) * 4, 0);
      ctx.lineTo(41, 10);
      ctx.stroke();
    }
  }

  // Ready pulse halo around turret base
  if (ready && !isOverheated) {
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 21 + Math.sin(time * 9) * 3, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}

const turretPreviewCache = new Map();

/**
 * Render a crisp cached HiDPI PNG data URL of a player base cannon turret
 * for lobby hangar cards, reusing the exact battle cel-shaded silhouette.
 * Safe in headless Node environments (returns '').
 */
export function getPlayerBaseTurretPreviewUrl(turretId = 'knockback', color = '#38bdf8') {
  const key = `${turretId}:${color}`;
  if (turretPreviewCache.has(key)) return turretPreviewCache.get(key);
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.scale(1.75, 1.75);
  drawPlayerBaseTurret(ctx, 27, 27.5, {
    turretId,
    color,
    time: 0.45,
    ready: true,
    chargeRatio: 1,
    isOverheated: false,
    isWarm: false,
  });

  const url = canvas.toDataURL('image/png');
  turretPreviewCache.set(key, url);
  return url;
}

export function drawEnemyFortressTurret(ctx, etx, ety, opts = {}) {
  const {
    cannonId = 'gale',
    color = '#10b981',
    accentColor = '#5eead4',
    time = 0,
    chargeRatio = 0,
    isWindup = false,
    isSuper = false,
    isDemon = false,
  } = opts;

  const outline = '#090514';
  const activeId = isSuper && isWindup ? 'super' : cannonId;
  const armorDark = isDemon || activeId === 'super' || activeId === 'void' ? '#1e102b' : '#27272a';
  const armorMid = isDemon || activeId === 'super' || activeId === 'void' ? '#3b1c52' : '#475569';
  const coreCol = activeId === 'super' ? '#e879f9' : color;
  const muzzle = ENEMY_MUZZLE_COORDS[activeId] || ENEMY_MUZZLE_COORDS.gale;

  ctx.save();
  ctx.translate(etx, ety);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = outline;
  ctx.lineWidth = 2.4;

  // Armored rear mount bracket
  ctx.fillStyle = armorDark;
  roundRectPath(ctx, -8, -14, 24, 28, 6);
  ctx.fill();
  ctx.stroke();

  if (activeId === 'super') {
    // Demon Dragon-Jaw Super Cannon: obsidian horned jaws + magenta-gold crystal reactor
    ctx.fillStyle = armorDark;
    ctx.beginPath();
    ctx.moveTo(2, -16);
    ctx.lineTo(-42, -19);
    ctx.lineTo(-52, -10);
    ctx.lineTo(-34, -7);
    ctx.lineTo(2, -7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(2, 16);
    ctx.lineTo(-42, 19);
    ctx.lineTo(-52, 10);
    ctx.lineTo(-34, 7);
    ctx.lineTo(2, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(-14, -17);
    ctx.lineTo(-22, -26);
    ctx.lineTo(-26, -17);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-14, 17);
    ctx.lineTo(-22, 26);
    ctx.lineTo(-26, 17);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#a21caf';
    roundRectPath(ctx, -40, -6.5, 38, 13, 3);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = armorMid;
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f0abfc';
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(8, 0);
    ctx.lineTo(0, 10);
    ctx.lineTo(-8, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (activeId === 'lava') {
    // Stage 2 Canyon: Angled-up Volcanic Siege Mortar with molten cracks & amber crystal fins
    ctx.fillStyle = '#fb923c';
    ctx.beginPath();
    ctx.moveTo(-2, -14);
    ctx.lineTo(8, -26);
    ctx.lineTo(13, -12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(-10, -13);
    ctx.lineTo(-4, -22);
    ctx.lineTo(2, -13);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#292524';
    ctx.beginPath();
    ctx.moveTo(-4, -10);
    ctx.lineTo(-42, -23);
    ctx.lineTo(-47, -5);
    ctx.lineTo(-6, 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.moveTo(-36, -24);
    ctx.lineTo(-46, -26);
    ctx.lineTo(-51, -4);
    ctx.lineTo(-41, -2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-11, -3);
    ctx.lineTo(-22, -11);
    ctx.lineTo(-29, -8);
    ctx.lineTo(-39, -15);
    ctx.stroke();
    ctx.strokeStyle = outline;

    ctx.fillStyle = '#44403c';
    ctx.beginPath();
    ctx.arc(0, 1, 15.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.arc(-2, 1, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(-3, 0, 3.8, 0, Math.PI * 2);
    ctx.fill();
  } else if (activeId === 'storm') {
    // Stage 3 Skybridge: High-Altitude Ice-Silver Lightning Tower + hovering glacier prism
    ctx.fillStyle = '#94a3b8';
    ctx.beginPath();
    ctx.moveTo(-5, -14);
    ctx.lineTo(0, -27);
    ctx.lineTo(5, -14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.moveTo(-4, -14);
    ctx.lineTo(-37, -18);
    ctx.lineTo(-44, -10);
    ctx.lineTo(-33, -8);
    ctx.lineTo(-4, -7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-4, 14);
    ctx.lineTo(-37, 18);
    ctx.lineTo(-44, 10);
    ctx.lineTo(-33, 8);
    ctx.lineTo(-4, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#0ea5e9';
    ctx.fillRect(-31, -14, 18, 3);
    ctx.fillRect(-31, 11, 18, 3);

    const hoverY = Math.sin(time * 7) * 2.2;
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(-36, hoverY);
    ctx.lineTo(-24, hoverY - 7.5);
    ctx.lineTo(-14, hoverY);
    ctx.lineTo(-24, hoverY + 7.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.moveTo(-33, hoverY);
    ctx.lineTo(-24, hoverY - 4);
    ctx.lineTo(-18, hoverY);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#7dd3fc';
    ctx.beginPath();
    ctx.arc(-2, 0, 6.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (isWindup || chargeRatio > 0.55) {
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-40, -11);
      ctx.lineTo(-34 + Math.sin(time * 38) * 3, hoverY);
      ctx.lineTo(-40, 11);
      ctx.stroke();
      ctx.strokeStyle = outline;
    }
  } else if (activeId === 'barrage') {
    // Stage 4 Port: Naval Triple-Barrel Battleship Cannon + Hazard-Striped Missile Pod
    ctx.fillStyle = '#1e3a5f';
    roundRectPath(ctx, -18, -26, 26, 15, 3);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#facc15';
    ctx.fillRect(-15, -15, 20, 3.5);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-12, -15, 4, 3.5);
    ctx.fillRect(-4, -15, 4, 3.5);

    ctx.fillStyle = '#ef4444';
    for (let i = 0; i < BARRAGE_WARHEAD_YS.length; i++) {
      const my = BARRAGE_WARHEAD_YS[i];
      ctx.beginPath();
      ctx.moveTo(-25, my);
      ctx.lineTo(-18, my - 2.3);
      ctx.lineTo(-18, my + 2.3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.fillStyle = '#334155';
    for (let i = 0; i < BARRAGE_BARREL_YS.length; i++) {
      roundRectPath(ctx, -47, BARRAGE_BARREL_YS[i], 40, 5.5, 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = '#2563eb';
    roundRectPath(ctx, -20, -10, 10, 22, 2.5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#1e3a5f';
    ctx.beginPath();
    ctx.moveTo(-12, -12);
    ctx.lineTo(10, -14);
    ctx.lineTo(14, 14);
    ctx.lineTo(-12, 13);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(-3, -3, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (activeId === 'void') {
    // Stage 5 Fortress: Obsidian Twin-Wing Obelisk Emitter + Orbiting Gold Rune Ring
    ctx.fillStyle = '#180c24';
    ctx.beginPath();
    ctx.moveTo(4, -10);
    ctx.lineTo(-16, -27);
    ctx.lineTo(-34, -16);
    ctx.lineTo(-12, -6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(4, 10);
    ctx.lineTo(-16, 27);
    ctx.lineTo(-34, 16);
    ctx.lineTo(-12, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(-14, -22);
    ctx.lineTo(-27, -15);
    ctx.lineTo(-16, -13);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-14, 22);
    ctx.lineTo(-27, 15);
    ctx.lineTo(-16, 13);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#3b0764';
    roundRectPath(ctx, -44, -6, 40, 12, 3);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(-34, 0, 7, 15, Math.sin(time * 3) * 0.25, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = outline;

    ctx.fillStyle = '#090514';
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#a855f7';
    ctx.beginPath();
    ctx.arc(-1, 0, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f5d0fe';
    ctx.beginPath();
    ctx.arc(-1, 0, 3.6, 0, Math.PI * 2);
    ctx.fill();
  } else if (activeId === 'yokai') {
    // Stage 6 Hyakki Shrine: Vermilion-Lacquer & Gold Thunder-Drum Cannon + Orbiting Tomoe Beads
    ctx.fillStyle = '#7f1d1d';
    roundRectPath(ctx, -40, -12, 38, 24, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#facc15';
    roundRectPath(ctx, -44, -14, 7, 28, 2.5);
    ctx.fill();
    ctx.stroke();
    roundRectPath(ctx, -22, -13, 5, 26, 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ef4444';
    ctx.fillRect(-35, -4, 14, 8);

    // 3 orbiting golden thunder-drum beads behind turret
    ctx.fillStyle = '#fde047';
    for (let i = 0; i < 3; i++) {
      const a = time * 2.8 + (i * Math.PI * 2) / 3;
      const bx = Math.cos(a) * 18;
      const by = Math.sin(a) * 18;
      ctx.beginPath();
      ctx.arc(bx, by, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.fillStyle = '#450a0a';
    ctx.beginPath();
    ctx.arc(0, 0, 15.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(-2, 0, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (activeId === 'shura') {
    // Stage 7 Sanctuary: Black-Iron Samurai Horn-Crested Shura Inferno Cannon
    // Golden samurai crescent helmet crest atop turret
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(-4, -14);
    ctx.lineTo(-16, -28);
    ctx.lineTo(-2, -19);
    ctx.lineTo(12, -28);
    ctx.lineTo(4, -14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Heavy forged-iron spiked blade barrel
    ctx.fillStyle = '#1c1917';
    ctx.beginPath();
    ctx.moveTo(-2, -13);
    ctx.lineTo(-42, -15);
    ctx.lineTo(-48, -7);
    ctx.lineTo(-36, 0);
    ctx.lineTo(-48, 7);
    ctx.lineTo(-42, 15);
    ctx.lineTo(-2, 13);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Blazing crimson-gold furnace slit
    ctx.fillStyle = '#f97316';
    ctx.fillRect(-35, -4.5, 24, 9);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(-32, -2, 18, 4);

    ctx.fillStyle = '#450a0a';
    ctx.beginPath();
    ctx.arc(0, 0, 15.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ea580c';
    ctx.beginPath();
    ctx.arc(-2, 0, 7.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (activeId === 'omega') {
    // Stage 8 Volcano: Silver-White & Crimson-Gold Omega Dragon Overdrive Rail-Cannon
    // Upper golden plasma dorsal fins + shoulder micro-missile rack
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(10, -27);
    ctx.lineTo(-10, -18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Long armored platinum-silver twin rail jaw
    ctx.fillStyle = '#e2e8f0';
    roundRectPath(ctx, -52, -9, 50, 18, 4);
    ctx.fill();
    ctx.stroke();

    // Crimson trim + high-voltage cyan-gold plasma core slit
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(-46, -9, 34, 3.5);
    ctx.fillRect(-46, 5.5, 34, 3.5);

    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(-49, -3, 40, 6);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(-47, -1.2, 36, 2.4);

    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(0, 0, 15.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(-2, 0, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(-2, 0, 4, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Stage 1 Meadow (gale): Emerald Wind-Turbine Sonic Horn Cannon with spinning rotor blades
    ctx.fillStyle = '#0f766e';
    ctx.beginPath();
    ctx.moveTo(-4, -10);
    ctx.lineTo(-42, -19);
    ctx.lineTo(-47, -14);
    ctx.lineTo(-47, 14);
    ctx.lineTo(-42, 19);
    ctx.lineTo(-4, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#eab308';
    roundRectPath(ctx, -47, -18, 7, 36, 3);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#5eead4';
    ctx.fillRect(-38, -6, 26, 12);

    ctx.fillStyle = '#065f46';
    ctx.beginPath();
    ctx.arc(0, 0, 15.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const spin = time * (isWindup ? 14 : 4.2);
    ctx.fillStyle = '#d1fae5';
    for (let i = 0; i < 4; i++) {
      const a = spin + (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * 12, Math.sin(a) * 12);
      ctx.lineTo(Math.cos(a + 0.45) * 10, Math.sin(a + 0.45) * 10);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = '#10b981';
    ctx.beginPath();
    ctx.arc(0, 0, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Glowing muzzle energy core scaled by charge progress
  if (chargeRatio > 0.1) {
    const coreR = 3.5 + chargeRatio * 5 + (isWindup ? Math.sin(time * 24) * 2.5 : 0);
    ctx.fillStyle = isWindup ? '#ffffff' : (accentColor || '#fde047');
    ctx.beginPath();
    ctx.arc(muzzle.x, muzzle.y, Math.max(2, coreR), 0, Math.PI * 2);
    ctx.fill();
  }

  // Converging charge ring during windup telegraph
  if (isWindup) {
    const muzzlePulseR = 14 + Math.sin(time * 22) * 5 + (isSuper ? 7 : 0);
    ctx.strokeStyle = isSuper ? '#facc15' : (accentColor || '#fde047');
    ctx.lineWidth = isSuper ? 3.5 : 2.6;
    ctx.beginPath();
    ctx.arc(muzzle.x, muzzle.y, muzzlePulseR, 0, Math.PI * 2);
    ctx.stroke();

    if (isSuper || activeId === 'void' || activeId === 'omega') {
      ctx.strokeStyle = isSuper ? '#e879f9' : coreCol;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(muzzle.x, muzzle.y, muzzlePulseR + 8, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  ctx.restore();
}
