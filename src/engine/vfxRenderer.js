// Shared Cel-Shaded Canvas 2D VFX Renderer (Classic & PvZ modes)
// Performance invariants: zero shadowBlur, minimal state switches, zero per-particle save/restore.

const BEAM_SIGNS = [-1, 1];
const DEMON_CLAW_OFFSETS = [-10, 0, 10];
const MAGMA_SIDES = [-1, 0, 1];
const CROSS_SLASH_ANGLES = [-0.62, 0.62];

// Reusable color-bucket map for zero-allocation particle batching
const _particleBuckets = new Map();
const _activeColors = [];

export function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function drawMuzzleFlash(ctx, x, y, mf) {
  const p = Math.max(0, mf.life / mf.maxLife);
  const r = Math.max(4, (mf.radius || 18) * (0.55 + (1 - p) * 0.65));
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = p;
  ctx.fillStyle = mf.color;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const ang = (i * Math.PI) / 4;
    const rad = i % 2 === 0 ? r : r * 0.36;
    const px = Math.cos(ang) * rad;
    const py = Math.sin(ang) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.32, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawShockwave(ctx, x, y, sw) {
  ctx.save();
  if (sw.maxRadius != null) {
    const progress = 1 - Math.max(0, sw.life / sw.maxLife);
    const radius = 10 + sw.maxRadius * progress;
    const alpha = Math.max(0, 1 - progress);
    ctx.globalAlpha = alpha * 0.85;
    ctx.strokeStyle = sw.color;
    ctx.lineWidth = Math.max(2, 6 * alpha);
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    const alpha = Math.max(0, sw.life / sw.maxLife);
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = sw.color;
    ctx.lineWidth = 4.5 * alpha + 1.5;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(4, sw.radius), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function strokeLayered(ctx, x1, y1, x2, y2, alpha, layers) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  for (let i = 0; i < layers.length; i++) {
    const layer = layers[i];
    ctx.globalAlpha = alpha * (layer.alphaScale ?? 1);
    ctx.strokeStyle = layer.color;
    ctx.lineWidth = layer.width;
    ctx.stroke();
  }
}

function traceWave(ctx, x1, y1, x2, y2, segs, ampFn) {
  ctx.beginPath();
  for (let i = 0; i <= segs; i++) {
    const f = i / segs;
    const px = x1 + (x2 - x1) * f;
    const amp = i === 0 || i === segs ? 0 : ampFn(i, f);
    const py = y1 + (y2 - y1) * f + amp;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
}

export function drawBeam(ctx, x1, y1, x2, y2, b, time = 0) {
  const alpha = Math.max(0, b.life / b.maxLife);
  const w = b.width || 6;
  const kind = b.kind || b.style || '';
  ctx.save();
  ctx.lineCap = 'round';

  if (kind === 'freeze_cannon' || kind === 'enemy_freeze_cannon') {
    const isEnemy = kind === 'enemy_freeze_cannon';
    const isClassic = b.kind != null;
    strokeLayered(ctx, x1, y1, x2, y2, alpha, [
      { color: isEnemy ? '#0c1938' : '#082f49', width: w + (isClassic ? 10 : 6), alphaScale: isClassic ? 0.88 : 1 },
      { color: isEnemy ? '#0284c7' : '#06b6d4', width: w + (isClassic ? 2 : 0), alphaScale: isClassic ? 0.96 : 1 },
      { color: isEnemy ? '#7dd3fc' : '#a5f3fc', width: Math.max(isClassic ? 8 : 5, w * (isClassic ? 0.58 : 0.55)), alphaScale: isClassic ? 0.96 : 1 },
      { color: '#ffffff', width: Math.max(isClassic ? 3 : 2.5, w * 0.24), alphaScale: isClassic ? 0.96 : 1 },
    ]);

    const shards = isClassic ? 10 : 8;
    ctx.fillStyle = '#e0f2fe';
    ctx.strokeStyle = isEnemy ? '#0369a1' : '#0891b2';
    ctx.lineWidth = isClassic ? 1.8 : 1.4;
    ctx.beginPath();
    for (let i = 1; i < shards; i++) {
      const f = i / shards;
      const px = x1 + (x2 - x1) * f;
      const side = i % 2 === 0 ? 1 : -1;
      const py = y1 + (y2 - y1) * f + side * (w * (isClassic ? 0.55 : 0.52) + (isClassic ? Math.sin(time * 28 + i) * 4 : 0));
      const s = isClassic ? 9 + (i % 3) * 3 : 6 + (i % 2) * 2.5;
      ctx.moveTo(px, py - s);
      ctx.lineTo(px + s * 0.65, py);
      ctx.lineTo(px, py + s);
      ctx.lineTo(px - s * 0.65, py);
      ctx.closePath();
    }
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (kind === 'burn_cannon' || kind === 'enemy_burn_cannon') {
    const isEnemy = kind === 'enemy_burn_cannon';
    const isClassic = b.kind != null;
    strokeLayered(ctx, x1, y1, x2, y2, alpha, [
      { color: isEnemy ? '#1c070a' : '#450a0a', width: w + (isClassic ? 10 : 6), alphaScale: isClassic ? 0.9 : 1 },
      { color: isEnemy ? '#b91c1c' : '#dc2626', width: w + (isClassic ? 2 : 0) },
      { color: '#f97316', width: Math.max(isClassic ? 8 : 5, w * (isClassic ? 0.6 : 0.56)) },
    ]);

    const segs = isClassic ? 12 : 10;
    const freq = isClassic ? 40 : 38;
    traceWave(ctx, x1, y1, x2, y2, segs, (i) => Math.sin(time * freq + i * 1.9) * (w * 0.34));
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = Math.max(isClassic ? 4 : 2.5, w * (isClassic ? 0.28 : 0.25));
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (kind === 'enemy_shock_cannon') {
    strokeLayered(ctx, x1, y1, x2, y2, alpha, [
      { color: '#2a0610', width: w + 10, alphaScale: 0.9 },
      { color: '#e11d48', width: w + 2 },
      { color: '#fda4af', width: Math.max(7, w * 0.48) },
      { color: '#ffffff', width: Math.max(3, w * 0.2) },
    ]);
    traceWave(ctx, x1, y1, x2, y2, 12, (i) => (i % 2 === 0 ? 1 : -1) * (w * 0.48 + Math.sin(time * 46 + i * 2.3) * 4));
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (kind === 'enemy_pierce_cannon') {
    strokeLayered(ctx, x1, y1, x2, y2, alpha, [
      { color: '#270d04', width: w + 8, alphaScale: 0.9 },
      { color: '#ea580c', width: w },
      { color: '#facc15', width: Math.max(6, w * 0.46) },
      { color: '#ffffff', width: Math.max(3, w * 0.22) },
    ]);
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 2.4;
    for (let i = 1; i <= 5; i++) {
      const f = i / 6;
      const rx = x1 + (x2 - x1) * f;
      const ry = y1 + (y2 - y1) * f;
      ctx.beginPath();
      ctx.ellipse(rx, ry, 6, w * 0.72, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (kind === 'enemy_super_cannon') {
    strokeLayered(ctx, x1, y1, x2, y2, alpha, [
      { color: '#090514', width: w + 14, alphaScale: 0.94 },
      { color: '#a21caf', width: w + 4 },
      { color: '#f0abfc', width: Math.max(10, w * 0.52) },
      { color: '#ffffff', width: Math.max(4, w * 0.24) },
    ]);
    for (let sIdx = 0; sIdx < BEAM_SIGNS.length; sIdx++) {
      const dir = BEAM_SIGNS[sIdx];
      traceWave(ctx, x1, y1, x2, y2, 14, (i) => Math.sin(time * 48 + i * 1.7) * (w * 0.44) * dir);
      ctx.strokeStyle = dir > 0 ? '#facc15' : '#f43f5e';
      ctx.lineWidth = 3.2;
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (kind === 'demon_breath') {
    strokeLayered(ctx, x1, y1, x2, y2, alpha, [
      { color: '#090514', width: w + 8, alphaScale: 0.92 },
      { color: b.color || '#dc2626', width: w },
      { color: '#f97316', width: Math.max(4, w * 0.56) },
    ]);
    traceWave(ctx, x1, y1, x2, y2, 7, (i) => Math.sin(time * 42 + i * 2.1) * (w * 0.38));
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = Math.max(2.5, w * 0.28);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (kind === 'sword_wave') {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const ang = Math.atan2(dy, dx);
    strokeLayered(ctx, x1, y1, x2, y2, alpha, [
      { color: '#0f172a', width: w + 8, alphaScale: 0.85 },
      { color: '#1d4ed8', width: w + 2, alphaScale: 0.94 },
      { color: b.color || '#38e8ff', width: Math.max(6, w * 0.62) },
      { color: '#ffffff', width: Math.max(2.5, w * 0.26) },
    ]);
    // Sweeping crescent blade-crests racing along the sword wave
    ctx.translate(x1, y1);
    ctx.rotate(ang);
    ctx.globalAlpha = alpha;
    for (let i = 1; i <= 3; i++) {
      const f = i / 3;
      const cx = len * f;
      const cr = w * (0.72 + f * 0.48);
      ctx.strokeStyle = '#38e8ff';
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.arc(cx - cr * 0.55, 0, cr, -0.92, 0.92);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (kind === 'jade_rail') {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const ang = Math.atan2(dy, dx);
    strokeLayered(ctx, x1, y1, x2, y2, alpha, [
      { color: '#052e16', width: w + 6, alphaScale: 0.88 },
      { color: '#0f9d7a', width: w + 1.5, alphaScale: 0.95 },
      { color: b.color || '#a3e635', width: Math.max(3.5, w * 0.55) },
      { color: '#fefce8', width: Math.max(1.8, w * 0.24) },
    ]);
    // Diamond EM accelerator shock-nodes spaced along the sniper rail
    ctx.translate(x1, y1);
    ctx.rotate(ang);
    ctx.globalAlpha = alpha;
    const nodes = Math.max(2, Math.min(5, Math.floor(len / 68)));
    ctx.fillStyle = '#a3e635';
    ctx.strokeStyle = '#052e16';
    ctx.lineWidth = 1.5;
    for (let i = 1; i <= nodes; i++) {
      const nx = (len * i) / (nodes + 1);
      const nr = w * 0.72 + 2;
      ctx.beginPath();
      ctx.moveTo(nx + nr * 0.55, 0);
      ctx.lineTo(nx, -nr);
      ctx.lineTo(nx - nr * 0.55, 0);
      ctx.lineTo(nx, nr);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (kind === 'pulse_twin') {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * 4;
    const ny = (dx / len) * 4;
    ctx.globalAlpha = alpha;
    for (let sIdx = 0; sIdx < BEAM_SIGNS.length; sIdx++) {
      const sign = BEAM_SIGNS[sIdx];
      const ox = nx * sign;
      const oy = ny * sign;
      ctx.strokeStyle = b.color || '#22c55e';
      ctx.lineWidth = (b.width || 3.2) + 1;
      ctx.beginPath();
      ctx.moveTo(x1 + ox, y1 + oy);
      ctx.lineTo(x2 + ox, y2 + oy);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (kind === 'lightning') {
    const segments = 6;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    for (let i = 1; i < segments; i++) {
      const frac = i / segments;
      const zig = Math.sin(time * 48 + i * 2.7) * 9;
      ctx.lineTo(x1 + dx * frac + nx * zig, y1 + dy * frac + ny * zig);
    }
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = b.color || '#a855f7';
    ctx.lineWidth = (b.width || 3) * 2;
    ctx.stroke();
    ctx.strokeStyle = b.accent || '#67e8f9';
    ctx.lineWidth = b.width || 2.8;
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (kind === 'royal_star') {
    strokeLayered(ctx, x1, y1, x2, y2, alpha, [
      { color: b.accent || '#38bdf8', width: (b.width || 5.5) * 2.1, alphaScale: 0.45 },
      { color: b.color || '#facc15', width: b.width || 5.5 },
      { color: '#ffffff', width: 2.2 },
    ]);
    const sr = 14 * alpha + 4;
    ctx.translate(x2, y2);
    ctx.rotate(time * 10);
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const rad = i % 2 === 0 ? sr : sr * 0.36;
      const a = (i * Math.PI) / 4;
      if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    return;
  }

  // Default cel-outlined beam
  strokeLayered(ctx, x1, y1, x2, y2, alpha, [
    { color: '#0f172a', width: w + 4, alphaScale: 0.72 },
    { color: b.color, width: w },
    { color: '#ffffff', width: Math.max(2, w * 0.42) },
  ]);
  ctx.restore();
}

export function drawSlash(ctx, x, y, sl) {
  const t = Math.max(0, sl.life / sl.maxLife);
  const s = sl.scale || 1;
  ctx.save();
  ctx.translate(x, y);
  if (sl.dir < 0) ctx.scale(-1, 1);
  ctx.globalAlpha = t;
  ctx.lineCap = 'round';

  if (sl.kind === 'demon_claw') {
    const r = sl.radius || 36;
    for (let i = 0; i < DEMON_CLAW_OFFSETS.length; i++) {
      const offset = DEMON_CLAW_OFFSETS[i];
      ctx.strokeStyle = sl.accent || '#dc2626';
      ctx.lineWidth = 7.5 * t + 1.5;
      ctx.beginPath();
      ctx.arc(-8, offset, r * 0.96, -0.78, 0.78);
      ctx.stroke();

      ctx.strokeStyle = sl.color || '#e879f9';
      ctx.lineWidth = 3.5 * t + 1;
      ctx.beginPath();
      ctx.arc(-5, offset, r * 0.9, -0.72, 0.72);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5 * t;
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (sl.kind === 'magma_fissure') {
    const r = sl.radius || 46;
    const spread = (1 - t) * 12;
    for (let i = 0; i < MAGMA_SIDES.length; i++) {
      const side = MAGMA_SIDES[i];
      const bx = side * (r * 0.42 + spread * 0.5);
      const h = (side === 0 ? r * 1.08 : r * 0.76) * (0.45 + 0.55 * Math.sin(t * Math.PI));
      ctx.fillStyle = sl.accent || '#c026d3';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(bx - 11, 6);
      ctx.lineTo(bx + side * 6, -h);
      ctx.lineTo(bx + 11, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = sl.color || '#f97316';
      ctx.beginPath();
      ctx.moveTo(bx - 6, 6);
      ctx.lineTo(bx + side * 4, -h * 0.78);
      ctx.lineTo(bx + 6, 6);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.moveTo(bx - 2.5, 6);
      ctx.lineTo(bx + side * 2, -h * 0.52);
      ctx.lineTo(bx + 2.5, 6);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  if (sl.kind === 'shield_bash') {
    const hasRadius = sl.radius != null;
    const push = (1 - t) * (hasRadius ? 14 : 10);
    const r = hasRadius ? sl.radius : 24 * s;
    // Translucent hexagonal energy buckler imprint behind shield wave
    ctx.fillStyle = 'rgba(2, 132, 199, 0.24)';
    ctx.strokeStyle = sl.accent || (hasRadius ? '#ff9f1c' : '#facc15');
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 - Math.PI / 6;
      const hx = push + Math.cos(a) * r * 0.56;
      const hy = Math.sin(a) * r * 0.74;
      if (i === 0) ctx.moveTo(hx, hy);
      else ctx.lineTo(hx, hy);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = sl.accent || (hasRadius ? '#ff9f1c' : '#facc15');
    ctx.lineWidth = (hasRadius ? 8 : 7 * s) * t + (hasRadius ? 2 : 1.5);
    ctx.beginPath();
    ctx.arc((hasRadius ? -10 : -6) + push, 0, r * 1.08, -0.82, 0.82);
    ctx.stroke();

    ctx.strokeStyle = sl.color || (hasRadius ? '#0284c7' : '#38bdf8');
    ctx.lineWidth = (hasRadius ? 5 : 4 * s) * t + (hasRadius ? 1.5 : 1);
    ctx.beginPath();
    ctx.arc((hasRadius ? -4 : -2) + push, 0, r * 0.86, -0.78, 0.78);
    ctx.stroke();

    if (hasRadius) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.2 * t + 1;
      ctx.beginPath();
      ctx.arc(push, 0, r * 0.64, -0.68, 0.68);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (sl.kind === 'horn_gore') {
    // Shield Beast (三角盾龍): triple piercing golden-azure triceratops horn gouge streaks!
    const hasRadius = sl.radius != null;
    const r = hasRadius ? sl.radius : 28 * s;
    const thrust = (1 - t) * (hasRadius ? 16 : 11);
    const horns = [
      { y: -r * 0.42, len: r * 1.05, tilt: -0.14 },
      { y: 0, len: r * 1.32, tilt: 0 },
      { y: r * 0.42, len: r * 1.05, tilt: 0.14 },
    ];
    for (let i = 0; i < horns.length; i++) {
      const h = horns[i];
      ctx.save();
      ctx.translate(-r * 0.35 + thrust, h.y);
      ctx.rotate(h.tilt);
      ctx.fillStyle = sl.accent || '#ff9f1c';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(h.len, 0);
      ctx.lineTo(0, -r * 0.18 * t - 2);
      ctx.lineTo(r * 0.16, 0);
      ctx.lineTo(0, r * 0.18 * t + 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.moveTo(h.len * 0.85, 0);
      ctx.lineTo(r * 0.18, -r * 0.08 * t - 1);
      ctx.lineTo(r * 0.18, r * 0.08 * t + 1);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.strokeStyle = sl.color || '#0284c7';
    ctx.lineWidth = 3 * t + 1;
    ctx.beginPath();
    ctx.arc(thrust - 2, 0, r * 0.9, -0.72, 0.72);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (sl.kind === 'aegis_cleave') {
    // 聖藍劍盾王: Royal broadsword giant crescent cleave + hex aegis crest + diamond sparks!
    const r = sl.radius || 56;
    const sweep = (1 - t) * 14;
    // Hex shield barrier prism at base
    ctx.fillStyle = 'rgba(56, 232, 255, 0.22)';
    ctx.strokeStyle = '#38e8ff';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const hx = -r * 0.22 + sweep * 0.4 + Math.cos(a) * r * 0.42;
      const hy = Math.sin(a) * r * 0.56;
      if (i === 0) ctx.moveTo(hx, hy);
      else ctx.lineTo(hx, hy);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Heavy royal-blue & ice-cyan crescent greatsword blade
    ctx.fillStyle = sl.accent || '#1d4ed8';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(-8 + sweep, 0, r * 1.12, -1.08, 1.08);
    ctx.arc(-20 + sweep, 0, r * 0.86, 1.02, -1.02, true);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = sl.color || '#38e8ff';
    ctx.beginPath();
    ctx.arc(-6 + sweep, 0, r * 1.06, -0.96, 0.96);
    ctx.arc(-15 + sweep, 0, r * 0.9, 0.9, -0.9, true);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3 * t + 1;
    ctx.beginPath();
    ctx.arc(-4 + sweep, 0, r * 1.02, -0.82, 0.82);
    ctx.stroke();

    // 3 radiant diamond hilt sparks
    ctx.fillStyle = '#fef08a';
    for (let i = -1; i <= 1; i++) {
      const ang = i * 0.58;
      const sx = -4 + sweep + Math.cos(ang) * (r * 1.08);
      const sy = Math.sin(ang) * (r * 1.08);
      const dr = 5.5 * t + 1.5;
      ctx.beginPath();
      ctx.moveTo(sx, sy - dr);
      ctx.lineTo(sx + dr * 0.7, sy);
      ctx.lineTo(sx, sy + dr);
      ctx.lineTo(sx - dr * 0.7, sy);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  if (sl.kind === 'tri_horn_crush') {
    // 炎盾霸王龍: Giant golden tri-horn magma ram + volcanic impact cone!
    const r = sl.radius || 56;
    const thrust = (1 - t) * 16;
    ctx.fillStyle = 'rgba(217, 83, 30, 0.28)';
    ctx.beginPath();
    ctx.moveTo(r * 1.15 + thrust, 0);
    ctx.lineTo(-r * 0.5 + thrust, -r * 0.85);
    ctx.lineTo(-r * 0.2 + thrust, 0);
    ctx.lineTo(-r * 0.5 + thrust, r * 0.85);
    ctx.closePath();
    ctx.fill();

    const angles = [-0.36, 0, 0.36];
    for (let i = 0; i < angles.length; i++) {
      ctx.save();
      ctx.translate(-r * 0.2 + thrust, 0);
      ctx.rotate(angles[i]);
      const hLen = i === 1 ? r * 1.32 : r * 1.02;
      ctx.fillStyle = sl.accent || '#ffb703';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(hLen, 0);
      ctx.lineTo(0, -r * 0.22 * t - 3);
      ctx.lineTo(r * 0.18, 0);
      ctx.lineTo(0, r * 0.22 * t + 3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.moveTo(hLen * 0.84, 0);
      ctx.lineTo(r * 0.2, -r * 0.08 * t - 1);
      ctx.lineTo(r * 0.2, r * 0.08 * t + 1);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
    return;
  }

  if (sl.kind === 'wyvern_tail_whip') {
    // 翠翼狙擊龍: Sinuous S-curved emerald plasma tail whip with serrated blade barbs!
    const r = sl.radius || 50;
    const extend = 0.65 + (1 - t) * 0.45;
    ctx.strokeStyle = '#052e16';
    ctx.lineWidth = 11 * t + 3;
    ctx.beginPath();
    ctx.moveTo(-r * 0.85, r * 0.35);
    ctx.bezierCurveTo(-r * 0.2, -r * 0.85, r * 0.35, r * 0.78, r * 1.05 * extend, -r * 0.25);
    ctx.stroke();

    ctx.strokeStyle = sl.accent || '#0f9d7a';
    ctx.lineWidth = 7 * t + 2;
    ctx.stroke();

    ctx.strokeStyle = sl.color || '#a3e635';
    ctx.lineWidth = 3.5 * t + 1.2;
    ctx.stroke();

    // Twin serrated plasma tail-tip barbs
    const tipX = r * 1.05 * extend;
    const tipY = -r * 0.25;
    ctx.fillStyle = '#fef08a';
    ctx.strokeStyle = '#052e16';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(tipX + 12, tipY - 5);
    ctx.lineTo(tipX - 6, tipY - 11);
    ctx.lineTo(tipX - 2, tipY + 1);
    ctx.lineTo(tipX - 8, tipY + 11);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (sl.kind === 'dragon_horn_thrust') {
    // 緋刃盾龍騎 (Stage 1): Crimson-gold piercing cavalry horn shock-cone!
    const r = sl.radius || 44;
    const push = (1 - t) * 16;
    ctx.strokeStyle = sl.color || '#dc2638';
    ctx.lineWidth = 6 * t + 2;
    ctx.beginPath();
    ctx.moveTo(-r * 0.5 + push, -r * 0.62);
    ctx.lineTo(r * 1.05 + push, 0);
    ctx.lineTo(-r * 0.5 + push, r * 0.62);
    ctx.stroke();

    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2.8 * t + 1;
    ctx.beginPath();
    ctx.moveTo(-r * 0.25 + push, -r * 0.36);
    ctx.lineTo(r * 0.92 + push, 0);
    ctx.lineTo(-r * 0.25 + push, r * 0.36);
    ctx.stroke();

    ctx.strokeStyle = sl.accent || '#38f6ff';
    ctx.lineWidth = 2.5 * t + 1;
    ctx.beginPath();
    ctx.ellipse(r * 0.28 + push, 0, r * 0.24, r * 0.64, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (sl.kind === 'samurai_crescent') {
    // 緋刃盾龍騎 (Stage 2): Twin-tone ice-cyan & crimson serrated lightning katana crescent!
    const r = sl.radius || 54;
    const sweep = (1 - t) * 14;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 13 * t + 2.5;
    ctx.beginPath();
    ctx.arc(-8 + sweep, 0, r * 1.04, -1.05, 1.05);
    ctx.stroke();

    ctx.strokeStyle = sl.accent || '#dc2638';
    ctx.lineWidth = 9 * t + 2;
    ctx.stroke();

    ctx.strokeStyle = sl.color || '#38f6ff';
    ctx.lineWidth = 5 * t + 1.4;
    ctx.beginPath();
    ctx.arc(-5 + sweep, 0, r * 1.0, -0.96, 0.96);
    ctx.stroke();

    // Jagged lightning teeth crackling along the katana edge
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.2 * t + 0.8;
    ctx.beginPath();
    for (let i = 0; i <= 8; i++) {
      const a = -0.88 + (i / 8) * 1.76;
      const rad = r * (i % 2 === 0 ? 1.12 : 0.9);
      const px = -5 + sweep + Math.cos(a) * rad;
      const py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (sl.kind === 'thunder_lance') {
    // 天鷹重盾王: Royal-blue & violet piercing eagle-crest lance thrust cone + golden wing flare!
    const r = sl.radius || 52;
    const push = (1 - t) * 18;
    // Outer violet lance cone
    ctx.fillStyle = 'rgba(124, 58, 237, 0.28)';
    ctx.beginPath();
    ctx.moveTo(r * 1.35 + push, 0);
    ctx.lineTo(-r * 0.55 + push, -r * 0.72);
    ctx.lineTo(-r * 0.2 + push, 0);
    ctx.lineTo(-r * 0.55 + push, r * 0.72);
    ctx.closePath();
    ctx.fill();

    // Piercing sapphire-gold lance spearhead
    ctx.fillStyle = sl.color || '#0369a1';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(r * 1.3 + push, 0);
    ctx.lineTo(r * 0.1 + push, -r * 0.28);
    ctx.lineTo(-r * 0.45 + push, 0);
    ctx.lineTo(r * 0.1 + push, r * 0.28);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner violet-white lightning core
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 3 * t + 1;
    ctx.beginPath();
    ctx.moveTo(-r * 0.4 + push, 0);
    ctx.lineTo(r * 1.2 + push, 0);
    ctx.stroke();

    // Spiral shock rings around the lance shaft
    ctx.strokeStyle = sl.accent || '#7c3aed';
    ctx.lineWidth = 2.6 * t + 1;
    for (let i = 0; i < 2; i++) {
      ctx.beginPath();
      ctx.ellipse(r * (0.1 + i * 0.42) + push, 0, r * 0.16, r * (0.56 - i * 0.18), 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (sl.kind === 'cross_slash') {
    const hasRadius = sl.radius != null;
    const r = hasRadius ? sl.radius : 28 * s;
    for (let i = 0; i < CROSS_SLASH_ANGLES.length; i++) {
      const ang = CROSS_SLASH_ANGLES[i];
      ctx.save();
      ctx.rotate(ang);
      ctx.strokeStyle = sl.accent || '#ef4444';
      ctx.lineWidth = (hasRadius ? 10 : 8 * s) * t + 1;
      ctx.beginPath();
      ctx.moveTo(-r * 0.85, 0);
      ctx.quadraticCurveTo(0, -r * 0.28, r * 0.95, 0);
      ctx.stroke();

      ctx.strokeStyle = sl.color || '#67e8f9';
      ctx.lineWidth = (hasRadius ? 5 : 4 * s) * t + 1;
      ctx.beginPath();
      ctx.moveTo(-r * 0.78, 0);
      ctx.quadraticCurveTo(0, -r * 0.22, r * 0.88, 0);
      ctx.stroke();

      if (hasRadius) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2 * t;
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
    return;
  }

  if (sl.radius != null) {
    ctx.strokeStyle = sl.accent || '#ef4444';
    ctx.lineWidth = 10 * t;
    ctx.beginPath();
    ctx.arc(-8, 0, sl.radius, -1.1, 1.1);
    ctx.stroke();
    ctx.strokeStyle = sl.color || '#67e8f9';
    ctx.lineWidth = 5 * t;
    ctx.beginPath();
    ctx.arc(-4, 0, sl.radius * 0.92, -1.0, 1.0);
    ctx.stroke();
  } else {
    ctx.strokeStyle = sl.color;
    ctx.lineWidth = 7 * s;
    ctx.beginPath();
    ctx.arc(0, 0, 26 * s, -Math.PI * 0.45, Math.PI * 0.45);
    ctx.stroke();
    ctx.strokeStyle = sl.accent || '#fff';
    ctx.lineWidth = 3 * s;
    ctx.beginPath();
    ctx.arc(0, 0, 22 * s, -Math.PI * 0.4, Math.PI * 0.4);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawEnergyOrb(ctx, orb, startX, startY, endX, endY, arcHeight = 52) {
  if (orb.t < 0) return;
  const t = Math.max(0, Math.min(1, orb.t));
  const ease = 1 - Math.pow(1 - t, 2.2);
  const sx = startX + (endX - startX) * ease;
  const sy = startY + (endY - startY) * ease - Math.sin(t * Math.PI) * arcHeight;
  const r = 9.5 * (1 - t * 0.3);

  ctx.save();
  ctx.globalAlpha = t > 0.85 ? (1 - t) / 0.15 : 0.95;
  ctx.fillStyle = '#facc15';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(sx, sy, Math.max(3, r), 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#fef9c3';
  ctx.beginPath();
  ctx.arc(sx - r * 0.25, sy - r * 0.25, Math.max(1.5, r * 0.42), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawChainArcs(ctx, arcs, toX, toY = null, defaultKind = 'chain') {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let idx = 0; idx < arcs.length; idx++) {
    const ca = arcs[idx];
    const alpha = Math.max(0, ca.life / ca.maxLife);
    const x1 = toX(ca.x1);
    const x2 = toX(ca.x2);
    const y1 = toY ? toY(ca.lane1) : ca.y1;
    const y2 = toY ? toY(ca.lane2) : ca.y2;
    const kind = ca.kind || defaultKind;

    ctx.globalAlpha = alpha;
    if (kind === 'yokai_lightning') {
      const segs = 4;
      const isPvz = Boolean(toY);
      ctx.strokeStyle = '#7436b8';
      ctx.lineWidth = isPvz ? 8 : 9;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      for (let i = 1; i < segs; i++) {
        const t = i / segs;
        const jx = x1 + (x2 - x1) * t;
        const jy = y1 + (y2 - y1) * t + (i % 2 === 0 ? (isPvz ? 10 : 11) : (isPvz ? -11 : -13));
        ctx.lineTo(jx, jy);
      }
      ctx.lineTo(x2, y2);
      ctx.stroke();

      ctx.strokeStyle = ca.color || '#f5d936';
      ctx.lineWidth = isPvz ? 4.5 : 5;
      ctx.stroke();

      ctx.strokeStyle = '#fefce8';
      ctx.lineWidth = isPvz ? 1.8 : 2;
      ctx.stroke();
      continue;
    }

    const mx = (x1 + x2) * 0.5;
    const my = (y1 + y2) * 0.5 - 14;
    ctx.strokeStyle = ca.color || '#67e8f9';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(mx - 8, my);
    ctx.lineTo(mx + 8, my + 12);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.restore();
}

export function drawGattaiAnims(ctx, anims, enemies, toX, getAnimY, getMemberY, time, groundY = null) {
  ctx.save();
  for (let aIdx = 0; aIdx < anims.length; aIdx++) {
    const anim = anims[aIdx];
    const p = Math.min(1, anim.elapsed / Math.max(0.05, anim.duration));
    const cx = toX(anim.targetX);
    const cy = getAnimY(anim);

    if (groundY != null) {
      const ringR = (64 - p * 22) + Math.sin(time * 24) * 4;
      ctx.globalAlpha = 0.78;
      ctx.strokeStyle = '#d4af37';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.ellipse(cx, groundY + 2, ringR * 1.15, ringR * 0.28, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#7436b8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(cx, groundY + 2, ringR * 0.76, ringR * 0.18, 0, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = 0; i < 6; i++) {
        const ang = time * 4.5 + (i * Math.PI) / 3;
        const rx = cx + Math.cos(ang) * ringR * 0.95;
        const ry = cy + Math.sin(ang) * ringR * 0.55;
        ctx.fillStyle = i % 2 === 0 ? '#d4af37' : '#ff5ca8';
        ctx.beginPath();
        ctx.arc(rx, ry, 5 - p * 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      const ringR = 50 - p * 16 + Math.sin(time * 24) * 3;
      ctx.globalAlpha = 0.8;
      ctx.strokeStyle = '#d4af37';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
      ctx.stroke();
    }

    for (let uIdx = 0; uIdx < anim.memberUids.length; uIdx++) {
      const uid = anim.memberUids[uIdx];
      let m = null;
      for (let eIdx = 0; eIdx < enemies.length; eIdx++) {
        if (enemies[eIdx].uid === uid && enemies[eIdx].hp > 0) {
          m = enemies[eIdx];
          break;
        }
      }
      if (!m) continue;
      const mx = toX(m.x);
      const my = getMemberY(m);
      ctx.strokeStyle = '#d4af37';
      ctx.lineWidth = groundY != null ? 6 * (1 - p * 0.3) : 5;
      ctx.beginPath();
      ctx.moveTo(mx, my);
      ctx.lineTo(cx, cy);
      ctx.stroke();
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = groundY != null ? 2.4 : 2;
      ctx.stroke();
    }

    const coreR = groundY != null
      ? 14 + p * 34 + Math.sin(time * 36) * 4
      : 12 + p * 26;
    if (groundY != null) ctx.globalAlpha = 0.4 + p * 0.52;
    ctx.fillStyle = '#4a1c40';
    ctx.beginPath();
    ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d4af37';
    ctx.beginPath();
    ctx.arc(cx, cy, coreR * (groundY != null ? 0.68 : 0.65), 0, Math.PI * 2);
    ctx.fill();
    if (groundY != null) {
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.arc(cx, cy, coreR * 0.36, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

export function drawParticlesBatched(ctx, particles, toX, toY = null) {
  if (!particles || particles.length === 0) return;

  _activeColors.length = 0;
  for (let i = 0; i < particles.length; i++) {
    const pt = particles[i];
    const col = pt.color || '#ffffff';
    let bucket = _particleBuckets.get(col);
    if (!bucket) {
      bucket = [];
      _particleBuckets.set(col, bucket);
    }
    if (bucket.length === 0) {
      _activeColors.push(col);
    }
    bucket.push(pt);
  }

  ctx.save();
  for (let c = 0; c < _activeColors.length; c++) {
    const col = _activeColors[c];
    const bucket = _particleBuckets.get(col);
    ctx.fillStyle = col;
    for (let i = 0; i < bucket.length; i++) {
      const pt = bucket[i];
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      const px = toX(pt.x);
      const py = toY ? toY(pt.y) : pt.y;
      const sz = pt.size;
      if (sz < 3) {
        ctx.fillRect(px - sz, py - sz, sz * 2, sz * 2);
      } else {
        ctx.beginPath();
        ctx.arc(px, py, sz, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    bucket.length = 0;
  }
  ctx.restore();
}

const LAVA_WARN_XS = [760, 580, 400, 220];
const SUPER_RING_XS = [780, 520, 260];
const RIFT_SLASH_DIRS = [[1, -0.38], [1, 0.38]];
const YOKAI_LANTERN_XS = [800, 610, 420, 230];

export function drawEnemyCannonTelegraph(ctx, W, groundY, airY, toX, state) {
  const def = state.enemyUltDef || state.enemyCannonDef;
  if (!def) return;
  const id = state.enemyUltKind === 'super' ? 'super' : def.id;
  const time = state.time || 0;
  const pulse = 0.46 + Math.sin(time * 16) * 0.28;

  ctx.save();
  ctx.globalAlpha = pulse;
  if (id === 'gale') {
    ctx.strokeStyle = '#5eead4';
    ctx.lineWidth = 2.6;
    for (let i = 0; i < 3; i++) {
      const phase = (time * 2.4 + i * 0.33) % 1;
      const gx = toX(820 + phase * 115);
      ctx.beginPath();
      ctx.arc(gx, groundY - 62, 34 - phase * 16, Math.PI * 0.65, Math.PI * 1.35);
      ctx.stroke();
    }
  } else if (id === 'lava') {
    ctx.strokeStyle = '#fb923c';
    ctx.fillStyle = 'rgba(249, 115, 22, 0.22)';
    ctx.lineWidth = 2.4;
    for (let i = 0; i < LAVA_WARN_XS.length; i++) {
      const sx = toX(LAVA_WARN_XS[i]);
      ctx.beginPath();
      ctx.ellipse(sx, groundY + 2, 34, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else if (id === 'storm') {
    ctx.fillStyle = 'rgba(12, 34, 68, 0.56)';
    ctx.fillRect(0, 0, W, 38);
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const sx = toX(150 + i * 170);
      ctx.moveTo(sx, 20);
      ctx.lineTo(sx - 6, 36);
      ctx.lineTo(sx + 5, 48);
    }
    ctx.stroke();
  } else if (id === 'barrage' || id === 'omega') {
    const targets = [...(state.allies || [])]
      .filter((a) => a.hp > 0)
      .sort((a, b) => b.x - a.x)
      .slice(0, 4);
    ctx.strokeStyle = id === 'omega' ? '#38bdf8' : '#facc15';
    ctx.lineWidth = 2.4;
    for (let i = 0; i < targets.length; i++) {
      const a = targets[i];
      const sx = toX(a.x);
      const sy = (a.flying ? airY : groundY) - 36;
      const r = 20 + Math.sin(time * 20) * 3;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.moveTo(sx - r - 6, sy);
      ctx.lineTo(sx - r + 5, sy);
      ctx.moveTo(sx + r - 5, sy);
      ctx.lineTo(sx + r + 6, sy);
      ctx.moveTo(sx, sy - r - 6);
      ctx.lineTo(sx, sy - r + 5);
      ctx.moveTo(sx, sy + r - 5);
      ctx.lineTo(sx, sy + r + 6);
      ctx.stroke();
    }
  } else if (id === 'void') {
    const alive = (state.allies || []).filter((a) => a.hp > 0);
    const cx = alive.length > 0
      ? Math.max(260, Math.min(720, Math.round(alive.reduce((s, a) => s + a.x, 0) / alive.length)))
      : 500;
    const sx = toX(cx);
    const sy = groundY - 78;
    ctx.strokeStyle = '#c084fc';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(sx, sy, 36 + Math.sin(time * 14) * 5, 16, time * 1.8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#facc15';
    ctx.beginPath();
    ctx.ellipse(sx, sy, 24, 10, -time * 2.2, 0, Math.PI * 2);
    ctx.stroke();
  } else if (id === 'yokai') {
    ctx.strokeStyle = '#facc15';
    ctx.fillStyle = 'rgba(220, 38, 38, 0.45)';
    ctx.lineWidth = 2.2;
    for (let i = 0; i < YOKAI_LANTERN_XS.length; i++) {
      const lx = toX(YOKAI_LANTERN_XS[i]);
      const ly = 56 + Math.sin(time * 6 + i * 1.4) * 5;
      ctx.beginPath();
      ctx.ellipse(lx, ly, 12, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else if (id === 'shura') {
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 3;
    for (let i = 0; i < 2; i++) {
      const gx = toX(830 - i * 48);
      ctx.beginPath();
      ctx.arc(gx, groundY - 72, 46 + i * 14, Math.PI * 0.65, Math.PI * 1.35);
      ctx.stroke();
    }
  }
  ctx.restore();
}

export function drawEnemyCannonEffects(ctx, W, groundY, airY, toX, effects, time = 0) {
  for (let eIdx = 0; eIdx < effects.length; eIdx++) {
    const fx = effects[eIdx];
    const p = Math.max(0, Math.min(1, fx.elapsed / Math.max(0.05, fx.duration)));
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (fx.kind === 'gale_wave') {
      // Stage 1 Wolf Fortress: Emerald turbine core wind-stream + 4 expanding 3D hurricane rings + flying green leaves
      const mouthX = toX(952);
      const mouthY = fx.mouthY ?? (groundY - 62);
      const streamAlpha = p < 0.14 ? p / 0.14 : p > 0.78 ? (1 - p) / 0.22 : 1;

      // Central tapering emerald-mint wind-turbine blast cone from wolf mouth to left edge
      ctx.globalAlpha = streamAlpha * 0.62;
      ctx.fillStyle = '#059669';
      ctx.beginPath();
      ctx.moveTo(mouthX, mouthY - 16);
      ctx.lineTo(-20, mouthY - 88);
      ctx.lineTo(-20, mouthY + 62);
      ctx.lineTo(mouthX, mouthY + 16);
      ctx.closePath();
      ctx.fill();

      ctx.globalAlpha = streamAlpha * 0.74;
      ctx.fillStyle = '#6ee7b7';
      ctx.beginPath();
      ctx.moveTo(mouthX, mouthY - 9);
      ctx.lineTo(-20, mouthY - 46);
      ctx.lineTo(-20, mouthY + 34);
      ctx.lineTo(mouthX, mouthY + 9);
      ctx.closePath();
      ctx.fill();

      ctx.globalAlpha = streamAlpha * 0.88;
      ctx.fillStyle = '#ecfdf5';
      ctx.beginPath();
      ctx.moveTo(mouthX, mouthY - 4);
      ctx.lineTo(-20, mouthY - 18);
      ctx.lineTo(-20, mouthY + 14);
      ctx.lineTo(mouthX, mouthY + 4);
      ctx.closePath();
      ctx.fill();

      // 4 expanding 3D emerald turbine hurricane rings + leading crescent wind blades
      const waves = fx.waves || [0, 0.14, 0.28, 0.42];
      for (let idx = 0; idx < waves.length; idx++) {
        const localP = (fx.elapsed - waves[idx]) / 0.64;
        if (localP <= 0 || localP >= 1) continue;
        const alpha = Math.sin(localP * Math.PI);
        const sx = toX(952 - localP * 970);
        const ry = 36 + localP * 94;
        const rx = 14 + localP * 26;

        ctx.globalAlpha = alpha * 0.94;
        ctx.strokeStyle = '#064e3b';
        ctx.lineWidth = 11;
        ctx.beginPath();
        ctx.ellipse(sx, mouthY, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 6.5;
        ctx.stroke();

        ctx.strokeStyle = '#d1fae5';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.ellipse(sx - 4, mouthY, rx * 0.92, ry * 0.94, 0, Math.PI * 0.55, Math.PI * 1.45);
        ctx.stroke();
      }

      // Batched flying emerald leaf-sparks caught in the hurricane
      ctx.globalAlpha = streamAlpha * 0.9;
      ctx.fillStyle = '#a7f3d0';
      ctx.strokeStyle = '#065f46';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let i = 0; i < 12; i++) {
        const lp = (p * 1.7 + i * 0.11) % 1;
        const lx = toX(940 - lp * 960);
        const ly = mouthY + Math.sin(time * 18 + i * 2.1) * (24 + lp * 58) + ((i % 3) - 1) * 18;
        ctx.moveTo(lx - 8, ly);
        ctx.lineTo(lx, ly - 3.5);
        ctx.lineTo(lx + 8, ly + 1);
        ctx.lineTo(lx, ly + 3.5);
        ctx.closePath();
      }
      ctx.fill();
      ctx.stroke();
    } else if (fx.kind === 'lava_meteor') {
      // Stage 2 Bull-Horned Furnace Fortress: Mouth molten shock-ring boulder + 3 top-mortar volcanic meteors
      const mouthX = toX(948);
      const mouthY = fx.mouthY ?? (groundY - 58);

      // Twin golden-orange molten shock rings bursting from bull jaws
      if (p < 0.52) {
        const rp = p / 0.52;
        const ra = Math.max(0, 1 - rp);
        ctx.globalAlpha = ra * 0.92;
        for (let rIdx = 0; rIdx < 2; rIdx++) {
          const rx = mouthX - (24 + rp * 155 + rIdx * 34);
          ctx.strokeStyle = '#f97316';
          ctx.lineWidth = 8 * ra;
          ctx.beginPath();
          ctx.ellipse(rx, mouthY, 12 + rp * 14, 34 + rp * 42 + rIdx * 10, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = '#fef08a';
          ctx.lineWidth = 3 * ra;
          ctx.stroke();
        }
      }

      const meteors = fx.meteors || [];
      for (let i = 0; i < meteors.length; i++) {
        const m = meteors[i];
        const t = (fx.elapsed - m.delay) / m.flight;
        if (t < 0) continue;
        const sx0 = toX(m.startX);
        const tx = toX(m.targetX);
        const ty = m.targetY;
        const liftH = m.arcHeight ?? 185;
        if (t <= 1) {
          const mx = sx0 + (tx - sx0) * t;
          const my = m.startY + (ty - m.startY) * t - Math.sin(t * Math.PI) * liftH;
          const prevT = Math.max(0, t - 0.16);
          const px = sx0 + (tx - sx0) * prevT;
          const py = m.startY + (ty - m.startY) * prevT - Math.sin(prevT * Math.PI) * liftH;

          // Ground target warning ring
          ctx.globalAlpha = 0.55;
          ctx.strokeStyle = '#f97316';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.ellipse(tx, groundY + 2, 16 + (1 - t) * 28, 5 + (1 - t) * 7, 0, 0, Math.PI * 2);
          ctx.stroke();

          // Roaring volcanic flame comet tail
          ctx.globalAlpha = 0.94;
          ctx.strokeStyle = '#b91c1c';
          ctx.lineWidth = m.size * 1.55;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(mx, my);
          ctx.stroke();

          ctx.strokeStyle = '#f97316';
          ctx.lineWidth = m.size * 0.95;
          ctx.stroke();

          ctx.strokeStyle = '#fef08a';
          ctx.lineWidth = m.size * 0.42;
          ctx.stroke();

          // Cracked molten volcanic boulder matching bull-fortress cut-in fireball
          ctx.fillStyle = '#431407';
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.arc(mx, my, m.size * 0.9, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          // Glowing lava cracks inside the boulder
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(mx - m.size * 0.5, my - m.size * 0.25);
          ctx.lineTo(mx, my + m.size * 0.1);
          ctx.lineTo(mx + m.size * 0.45, my - m.size * 0.3);
          ctx.moveTo(mx, my + m.size * 0.1);
          ctx.lineTo(mx - m.size * 0.2, my + m.size * 0.55);
          ctx.stroke();

          ctx.fillStyle = '#fef08a';
          ctx.beginPath();
          ctx.arc(mx - m.size * 0.18, my - m.size * 0.08, m.size * 0.3, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const burstP = (fx.elapsed - (m.delay + m.flight)) / 0.48;
          if (burstP >= 1) continue;
          const alpha = Math.max(0, 1 - burstP);
          const h = (96 + burstP * 44) * Math.sin(Math.min(1, burstP * 1.6) * Math.PI * 0.5);
          const colW = (m.fromMouth ? 34 : 28) - burstP * 12;

          ctx.globalAlpha = alpha * 0.92;
          ctx.fillStyle = '#b91c1c';
          ctx.beginPath();
          ctx.moveTo(tx - colW, groundY + 2);
          ctx.lineTo(tx - colW * 0.45, groundY - h);
          ctx.lineTo(tx + colW * 0.45, groundY - h);
          ctx.lineTo(tx + colW, groundY + 2);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = '#fbbf24';
          ctx.beginPath();
          ctx.moveTo(tx - colW * 0.52, groundY + 2);
          ctx.lineTo(tx, groundY - h * 0.86);
          ctx.lineTo(tx + colW * 0.52, groundY + 2);
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 3.2 * alpha;
          ctx.beginPath();
          ctx.ellipse(tx, groundY + 2, 24 + burstP * 52, 8 + burstP * 12, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    } else if (fx.kind === 'sky_storm') {
      // Stage 3 Eagle Carrier Fortress: Beak glacier-cyan ice-crystal torrent + 3 horizontal golden thunderbolts + flying diamond ice shards
      const mouthX = toX(948);
      const mouthY = fx.mouthY ?? (groundY - 74);
      const alpha = p < 0.14 ? p / 0.14 : p > 0.78 ? (1 - p) / 0.22 : 1;
      const topSpanY = Math.min(airY - 46, mouthY - 125);
      const botSpanY = groundY + 6;

      // Wide fanning glacier-cyan frost blast cone covering both sky (flying units) and ground
      ctx.globalAlpha = alpha * 0.5;
      ctx.fillStyle = '#0284c7';
      ctx.beginPath();
      ctx.moveTo(mouthX, mouthY - 16);
      ctx.lineTo(-20, topSpanY);
      ctx.lineTo(-20, botSpanY);
      ctx.lineTo(mouthX, mouthY + 16);
      ctx.closePath();
      ctx.fill();

      ctx.globalAlpha = alpha * 0.68;
      ctx.fillStyle = '#7dd3fc';
      ctx.beginPath();
      ctx.moveTo(mouthX, mouthY - 9);
      ctx.lineTo(-20, topSpanY + 46);
      ctx.lineTo(-20, botSpanY - 36);
      ctx.lineTo(mouthX, mouthY + 9);
      ctx.closePath();
      ctx.fill();

      // Eagle beak ice-ring burst
      const ringP = Math.min(1, p * 1.45);
      ctx.globalAlpha = alpha * 0.92;
      ctx.strokeStyle = '#bae6fd';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.ellipse(mouthX - 24 - ringP * 90, mouthY, 14 + ringP * 16, 36 + ringP * 54, 0, 0, Math.PI * 2);
      ctx.stroke();

      // 3 thick jagged golden-yellow thunderbolts blasting horizontally from eagle beak across air & ground
      const boltOffsets = [-92, 0, 62];
      const segs = 11;
      for (let b = 0; b < boltOffsets.length; b++) {
        ctx.beginPath();
        ctx.moveTo(mouthX, mouthY);
        for (let s = 1; s <= segs; s++) {
          const f = s / segs;
          const bx = mouthX - f * (mouthX + 24);
          const targetOff = boltOffsets[b] * Math.min(1, f * 1.4);
          const jag = s === segs ? 0 : ((s + b) % 2 === 0 ? 1 : -1) * (12 + Math.sin(time * 48 + b * 4 + s) * 7);
          ctx.lineTo(bx, mouthY + targetOff + jag);
        }
        ctx.globalAlpha = alpha * 0.94;
        ctx.strokeStyle = '#ca8a04';
        ctx.lineWidth = 11;
        ctx.stroke();
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 5.5;
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }

      // 18 razor-sharp diamond glacier ice crystal shards shooting horizontally right-to-left
      ctx.globalAlpha = alpha * 0.94;
      ctx.fillStyle = '#e0f2fe';
      ctx.strokeStyle = '#0369a1';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      for (let i = 0; i < 18; i++) {
        const sp = (p * 1.65 + i * 0.09) % 1;
        const ix = toX(950 - sp * 980);
        const spread = ((i % 5) - 2) * (16 + sp * 34);
        const iy = mouthY + spread + Math.sin(time * 16 + i) * 5;
        const len = 14 + (i % 3) * 5;
        const halfH = 4.5 + (i % 2) * 2;
        ctx.moveTo(ix - len, iy);
        ctx.lineTo(ix, iy - halfH);
        ctx.lineTo(ix + len * 0.55, iy);
        ctx.lineTo(ix, iy + halfH);
        ctx.closePath();
      }
      ctx.fill();
      ctx.stroke();
    } else if (fx.kind === 'naval_missile' || fx.kind === 'omega_overload') {
      // Stage 4 Shark Battleship (top triple guns orange-gold fire + 6 shark-jaw red-tip missiles)
      // & Stage 8 Omega Mecha (mouth cyan plasma core + 6 red-tip shoulder missiles + mega-beam)
      const isOmega = fx.kind === 'omega_overload';

      if (!isOmega) {
        // Stage 4: Top triple battleship guns firing 3 blazing orange-gold tracers + muzzle rings
        const gunX = toX(954);
        const gunY = fx.turretY ?? (groundY - 112);
        if (p < 0.62) {
          const gp = p / 0.62;
          const ga = Math.sin(gp * Math.PI);
          for (let g = 0; g < 3; g++) {
            const gyOff = gunY - 14 + g * 14;
            const endX = toX(920 - gp * 860 - g * 45);
            const startX = toX(Math.min(954, 954 - Math.max(0, gp - 0.35) * 760));
            ctx.globalAlpha = ga * 0.92;
            ctx.strokeStyle = '#ea580c';
            ctx.lineWidth = 10;
            ctx.beginPath();
            ctx.moveTo(startX, gyOff);
            ctx.lineTo(endX, gyOff + 18 + g * 10);
            ctx.stroke();
            ctx.strokeStyle = '#fef08a';
            ctx.lineWidth = 4;
            ctx.stroke();
          }
          // Concentric muzzle blast rings at triple gun barrels
          ctx.globalAlpha = ga * 0.88;
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.ellipse(gunX - 18, gunY, 10 + gp * 12, 24 + gp * 20, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else {
        // Stage 8: Omega mouth blazing cyan-white plasma core starburst
        const mx = toX(950);
        const my = fx.mouthY ?? (groundY - 66);
        const coreA = p < 0.2 ? p / 0.2 : Math.max(0, 1 - (p - 0.2) / 0.8);
        const r = 24 + Math.sin(time * 36) * 5;
        ctx.globalAlpha = coreA * 0.95;
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(mx, my, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(mx, my, r * 0.52, 0, Math.PI * 2);
        ctx.fill();
      }

      const missiles = fx.missiles || [];
      for (let i = 0; i < missiles.length; i++) {
        const m = missiles[i];
        const t = (fx.elapsed - m.delay) / m.flight;
        if (t < 0) continue;
        const sx = toX(m.startX);
        const sy = m.startY;
        const tx = toX(m.targetX);
        const ty = m.targetY;
        const cx = (sx + tx) * 0.5;
        const cy = m.peakY;

        if (t <= 1) {
          const inv = 1 - t;
          const mx = inv * inv * sx + 2 * inv * t * cx + t * t * tx;
          const my = inv * inv * sy + 2 * inv * t * cy + t * t * ty;
          const dx = 2 * inv * (cx - sx) + 2 * t * (tx - cx);
          const dy = 2 * inv * (cy - sy) + 2 * t * (ty - cy);
          const ang = Math.atan2(dy, dx);

          // Double-ring golden cross radar target reticle matching shark-battleship cut-in
          ctx.globalAlpha = 0.82;
          ctx.strokeStyle = isOmega ? '#38bdf8' : '#facc15';
          ctx.lineWidth = 2.2;
          const lr = 12 + (1 - t) * 18;
          ctx.beginPath();
          ctx.arc(tx, ty, lr, 0, Math.PI * 2);
          ctx.moveTo(tx - lr - 7, ty);
          ctx.lineTo(tx + lr + 7, ty);
          ctx.moveTo(tx, ty - lr - 7);
          ctx.lineTo(tx, ty + lr + 7);
          ctx.stroke();
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(tx, ty, Math.max(5, lr * 0.54), 0, Math.PI * 2);
          ctx.stroke();

          // Puffy white smoke contrail + bright golden rocket exhaust
          const tTrail = Math.max(0, t - 0.28);
          const invT = 1 - tTrail;
          const px = invT * invT * sx + 2 * invT * tTrail * cx + tTrail * tTrail * tx;
          const py = invT * invT * sy + 2 * invT * tTrail * cy + tTrail * tTrail * ty;
          ctx.globalAlpha = 0.8;
          ctx.strokeStyle = '#e2e8f0';
          ctx.lineWidth = 8.5;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(mx, my);
          ctx.stroke();
          ctx.strokeStyle = '#facc15';
          ctx.lineWidth = 3;
          ctx.stroke();

          // Cel-shaded red-tipped white missile body (matching both Port & Omega cut-in missiles!)
          ctx.save();
          ctx.translate(mx, my);
          ctx.rotate(ang);
          ctx.globalAlpha = 1;
          ctx.fillStyle = '#f8fafc';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(11, 0);
          ctx.lineTo(3, -4.5);
          ctx.lineTo(-11, -4.5);
          ctx.lineTo(-11, 4.5);
          ctx.lineTo(3, 4.5);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#ef4444';
          ctx.beginPath();
          ctx.moveTo(12, 0);
          ctx.lineTo(4, -4.2);
          ctx.lineTo(4, 4.2);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = '#fb923c';
          ctx.beginPath();
          ctx.moveTo(-11, -3.5);
          ctx.lineTo(-22, 0);
          ctx.lineTo(-11, 3.5);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#fef08a';
          ctx.beginPath();
          ctx.moveTo(-11, -1.8);
          ctx.lineTo(-17, 0);
          ctx.lineTo(-11, 1.8);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        } else {
          const bp = (fx.elapsed - (m.delay + m.flight)) / 0.38;
          if (bp >= 1) continue;
          const alpha = Math.max(0, 1 - bp);
          const r = 16 + bp * 38;
          ctx.globalAlpha = alpha * 0.92;
          ctx.fillStyle = isOmega ? '#38bdf8' : '#f97316';
          ctx.beginPath();
          ctx.arc(tx, ty, r * 0.72, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fef08a';
          ctx.beginPath();
          ctx.arc(tx, ty, r * 0.38, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = isOmega ? '#facc15' : '#2563eb';
          ctx.lineWidth = 4 * alpha;
          ctx.beginPath();
          ctx.arc(tx, ty, r, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    } else if (fx.kind === 'obsidian_rift') {
      // Stage 5 Obsidian Dragon Fortress: Dragon-mouth twin-ring violet-gold tether beam -> central gravity singularity -> X-slash tear
      const sx = toX(fx.centerX ?? 500);
      const sy = fx.centerY ?? (groundY - 78);
      const mouthX = toX(952);
      const mouthY = fx.mouthY ?? (groundY - 68);
      const alpha = p > 0.78 ? (1 - p) / 0.22 : 1;

      // Phase 1-2: Dragon mouth fires purple-gold energy stream + twin rings directly into singularity
      if (p < 0.72) {
        const ba = p > 0.5 ? (0.72 - p) / 0.22 : 1;
        ctx.globalAlpha = ba * 0.9;
        ctx.beginPath();
        ctx.moveTo(mouthX, mouthY);
        ctx.lineTo(sx, sy);
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 24;
        ctx.stroke();
        ctx.strokeStyle = '#a21caf';
        ctx.lineWidth = 15;
        ctx.stroke();
        ctx.strokeStyle = '#f5d0fe';
        ctx.lineWidth = 6;
        ctx.stroke();

        // Twin dragon-breath rings matching cutin_enemy_demon
        for (let r = 0; r < 2; r++) {
          const rf = ((p * 2.2 + r * 0.45) % 1);
          const rx = mouthX + (sx - mouthX) * rf;
          const ry = mouthY + (sy - mouthY) * rf;
          ctx.strokeStyle = r === 0 ? '#e879f9' : '#facc15';
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.ellipse(rx, ry, 10, 26 + rf * 16, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      ctx.globalAlpha = alpha * 0.94;
      const coreR = p < 0.45 ? 16 + (p / 0.45) * 46 : 62 + ((p - 0.45) / 0.55) * 28;
      ctx.fillStyle = '#090514';
      ctx.strokeStyle = '#9333ea';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(sx, sy, coreR * 0.65, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(sx, sy, coreR * 1.45, coreR * 0.45, -0.3 + p * 2.8, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.ellipse(sx, sy, coreR * 1.15, coreR * 0.35, 0.45 - p * 3.2, 0, Math.PI * 2);
      ctx.stroke();

      if (p < 0.55) {
        const pullFrac = 1 - p / 0.55;
        ctx.strokeStyle = '#d8b4fe';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const ang = (i * Math.PI) / 4 + p * 1.6;
          const rOuter = 70 + pullFrac * 115;
          const rInner = 28 + pullFrac * 45;
          ctx.moveTo(sx + Math.cos(ang) * rOuter, sy + Math.sin(ang) * rOuter * 0.58);
          ctx.lineTo(sx + Math.cos(ang) * rInner, sy + Math.sin(ang) * rInner * 0.58);
        }
        ctx.stroke();
      }

      if (p >= 0.32) {
        const sp = Math.min(1, (p - 0.32) / 0.48);
        const slashLen = 40 + sp * 210;
        const slashAlpha = Math.max(0, 1 - Math.max(0, p - 0.65) / 0.35);
        ctx.globalAlpha = slashAlpha * 0.96;

        for (let i = 0; i < RIFT_SLASH_DIRS.length; i++) {
          const dx = RIFT_SLASH_DIRS[i][0];
          const dy = RIFT_SLASH_DIRS[i][1];
          ctx.beginPath();
          ctx.moveTo(sx - dx * slashLen, sy - dy * slashLen);
          ctx.lineTo(sx + dx * slashLen, sy + dy * slashLen);
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 18 * (1 - sp * 0.35);
          ctx.stroke();
          ctx.strokeStyle = '#9333ea';
          ctx.lineWidth = 11 * (1 - sp * 0.35);
          ctx.stroke();
          ctx.strokeStyle = '#fef08a';
          ctx.lineWidth = 4 * (1 - sp * 0.35);
          ctx.stroke();
        }
      }
    } else if (fx.kind === 'yokai_torii_storm') {
      // Stage 6 Hannya Oni-Mask Shrine Fortress: Oni mouth breathes surging crimson-orange spirit fire torrent + 2 jagged golden lightning arcs + 6 swirling spirit lanterns
      const mouthX = toX(948);
      const mouthY = fx.mouthY ?? (groundY - 64);
      const alpha = p < 0.14 ? p / 0.14 : p > 0.78 ? (1 - p) / 0.22 : 1;
      const reachX = toX(Math.max(-20, 950 - Math.min(1, p * 2.2) * 990));

      // Surging billowing crimson-orange yokai fire torrent from oni jaws
      ctx.globalAlpha = alpha * 0.86;
      const segs = 12;
      ctx.beginPath();
      ctx.moveTo(mouthX, mouthY - 14);
      for (let s = 1; s <= segs; s++) {
        const f = s / segs;
        const fxX = mouthX + (reachX - mouthX) * f;
        const spread = 14 + f * 72 + Math.sin(time * 26 + s * 1.4) * 14;
        ctx.lineTo(fxX, mouthY - spread);
      }
      for (let s = segs; s >= 1; s--) {
        const f = s / segs;
        const fxX = mouthX + (reachX - mouthX) * f;
        const spread = 14 + f * 48 + Math.cos(time * 22 + s * 1.6) * 10;
        ctx.lineTo(fxX, Math.min(groundY + 4, mouthY + spread));
      }
      ctx.lineTo(mouthX, mouthY + 14);
      ctx.closePath();
      ctx.fillStyle = '#dc2626';
      ctx.fill();

      // Inner blazing orange-gold core flame ribbon
      ctx.globalAlpha = alpha * 0.92;
      ctx.beginPath();
      ctx.moveTo(mouthX, mouthY);
      for (let s = 1; s <= segs; s++) {
        const f = s / segs;
        const fxX = mouthX + (reachX - mouthX) * f;
        const wave = Math.sin(time * 32 + s * 1.9) * (10 + f * 24);
        ctx.lineTo(fxX, mouthY + wave);
      }
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 22;
      ctx.stroke();
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 8;
      ctx.stroke();

      // 2 jagged golden thunder-drum lightning bolts weaving through the fire torrent
      for (let b = 0; b < 2; b++) {
        ctx.beginPath();
        ctx.moveTo(mouthX, mouthY);
        for (let s = 1; s <= 10; s++) {
          const f = s / 10;
          const bx = mouthX + (reachX - mouthX) * f;
          const baseOff = (b === 0 ? -1 : 1) * (18 + f * 36);
          const jag = ((s + b) % 2 === 0 ? 1 : -1) * 14;
          ctx.lineTo(bx, mouthY + baseOff + jag);
        }
        ctx.globalAlpha = alpha * 0.95;
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.strokeStyle = '#fefce8';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // 6 swirling glowing crimson-gold shrine lanterns + spirit flame wisps swept across the battlefield
      const lanterns = fx.lanterns || YOKAI_LANTERN_XS;
      for (let i = 0; i < lanterns.length; i++) {
        const lp = Math.max(0, Math.min(1, p * 1.35 - i * 0.08));
        if (lp <= 0) continue;
        const lx = toX(930 - lp * (930 - lanterns[i] + 120));
        const ly = mouthY + ((i % 3) - 1) * (34 + lp * 22) + Math.sin(time * 12 + i * 2) * 12;
        ctx.globalAlpha = alpha * 0.95;
        ctx.fillStyle = '#dc2626';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.ellipse(lx, ly, 13, 17, Math.sin(time * 8 + i) * 0.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#facc15';
        ctx.fillRect(lx - 7, ly - 18, 14, 4);
        ctx.fillRect(lx - 7, ly + 14, 14, 4);
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(lx, ly, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (fx.kind === 'shura_slash_wave') {
      // Stage 7 Shura Oni: 3 giant crimson-gold Shura thunder-inferno crescent waves + crackling gold arcs + flying rock shards
      const waves = fx.waves || [0, 0.16, 0.32];
      for (let idx = 0; idx < waves.length; idx++) {
        const lp = (fx.elapsed - waves[idx]) / 0.64;
        if (lp <= 0 || lp >= 1) continue;
        const alpha = Math.sin(lp * Math.PI);
        const sx = toX(955 - lp * 965);
        const cy = groundY - 76 + (idx - 1) * 12;
        const r = 108 + idx * 14;

        ctx.globalAlpha = alpha * 0.95;
        ctx.strokeStyle = '#1c0705';
        ctx.lineWidth = 24;
        ctx.beginPath();
        ctx.arc(sx + 34, cy, r, Math.PI * 0.62, Math.PI * 1.38);
        ctx.stroke();

        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 16;
        ctx.stroke();

        ctx.strokeStyle = '#f97316';
        ctx.lineWidth = 9;
        ctx.stroke();

        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(sx + 26, cy, r - 4, Math.PI * 0.66, Math.PI * 1.34);
        ctx.stroke();

        // Crackling golden kanabo thunder-fire arc along crescent edge
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 3;
        ctx.beginPath();
        for (let s = 0; s <= 5; s++) {
          const ang = Math.PI * (0.68 + s * 0.13);
          const rr = r - 10 + (s % 2 === 0 ? -9 : 9);
          const px = sx + 26 + Math.cos(ang) * rr;
          const py = cy + Math.sin(ang) * rr;
          if (s === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();

        // Erupting ground flame burst + flying dark rock shards matching cutin_enemy_shura
        ctx.fillStyle = '#fb923c';
        ctx.beginPath();
        ctx.moveTo(sx - 24, groundY + 2);
        ctx.lineTo(sx - 6, groundY - 52 * alpha);
        ctx.lineTo(sx + 16, groundY + 2);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#44403c';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.6;
        for (let d = 0; d < 3; d++) {
          const dx = sx + 12 + d * 22;
          const dy = groundY - 22 - lp * (38 + d * 18);
          ctx.beginPath();
          ctx.moveTo(dx, dy - 5);
          ctx.lineTo(dx + 6, dy + 1);
          ctx.lineTo(dx - 3, dy + 6);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      }
    } else if (fx.kind === 'gravity_collapse') {
      const alpha = Math.max(0, 1 - p);
      const cx = toX(fx.centerX ?? 520);
      const cy = fx.centerY ?? groundY - 54;
      ctx.globalAlpha = alpha * 0.9;
      for (let i = 0; i < 4; i++) {
        const ringP = (p * 1.4 + i * 0.24) % 1;
        const rx = (1 - ringP) * 210 + 18;
        const ry = (1 - ringP) * 95 + 14;
        ctx.strokeStyle = i % 2 === 0 ? '#5ce1e6' : '#ffd166';
        ctx.lineWidth = 4.0 * alpha;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = '#4f46e5';
      ctx.strokeStyle = '#0b1026';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, 18 + Math.sin(time * 28) * 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(cx, cy, 7, 0, Math.PI * 2);
      ctx.fill();
    } else if (fx.kind === 'super_annihilation') {
      const alpha = Math.max(0, 1 - p);
      ctx.globalAlpha = alpha * 0.85;
      for (let i = 0; i < SUPER_RING_XS.length; i++) {
        const sx = toX(SUPER_RING_XS[i]);
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 3.5 * alpha;
        ctx.beginPath();
        ctx.ellipse(sx, groundY - 56, 18 + p * 24, 52 + p * 48, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#e879f9';
        ctx.lineWidth = 2.5 * alpha;
        ctx.beginPath();
        ctx.ellipse(sx, groundY - 56, 10 + p * 16, 36 + p * 34, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    ctx.restore();
  }
}
