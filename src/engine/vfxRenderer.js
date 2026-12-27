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
