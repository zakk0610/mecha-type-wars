// Shared Screen-Filling (>= 80% height) Cel-Shaded Mega-Cannon Beam Renderer
// Used by both Classic (src/engine/renderer.js) and PvZ (src/pvz/rendererPvz.js).
// Performance invariants: zero shadowBlur, single save/restore, dt-normalized animation, headless Node safe.

export const DEFAULT_MEGA_BEAM_HEIGHT_RATIO = 0.84;
export const MIN_ULTIMATE_BEAM_HEIGHT_RATIO = 0.8;

export const MEGA_BEAM_PALETTES = {
  cannon: {
    flash: 'rgba(245, 158, 11, 0.24)',
    halo: 'rgba(250, 204, 21, 0.28)',
    outline: '#451a03',
    outer: '#d97706',
    mid: '#f59e0b',
    inner: '#fef08a',
    core: '#ffffff',
    streak: '#fef9c3',
    accent: '#a78bfa',
    ring: '#fde047',
    flair: 'shock',
  },
  shock_cannon: {
    flash: 'rgba(245, 158, 11, 0.24)',
    halo: 'rgba(250, 204, 21, 0.28)',
    outline: '#451a03',
    outer: '#d97706',
    mid: '#f59e0b',
    inner: '#fef08a',
    core: '#ffffff',
    streak: '#fef9c3',
    accent: '#a78bfa',
    ring: '#fde047',
    flair: 'shock',
  },
  freeze_cannon: {
    flash: 'rgba(34, 211, 238, 0.24)',
    halo: 'rgba(103, 232, 249, 0.28)',
    outline: '#082f49',
    outer: '#0891b2',
    mid: '#22d3ee',
    inner: '#a5f3fc',
    core: '#ffffff',
    streak: '#ecfeff',
    accent: '#e0f2fe',
    ring: '#cffafe',
    flair: 'freeze',
  },
  burn_cannon: {
    flash: 'rgba(239, 68, 68, 0.26)',
    halo: 'rgba(249, 115, 22, 0.30)',
    outline: '#450a0a',
    outer: '#dc2626',
    mid: '#f97316',
    inner: '#fde047',
    core: '#ffffff',
    streak: '#fef9c3',
    accent: '#fef08a',
    ring: '#fdba74',
    flair: 'burn',
  },
  pierce_cannon: {
    flash: 'rgba(168, 85, 247, 0.26)',
    halo: 'rgba(217, 70, 239, 0.30)',
    outline: '#2e1065',
    outer: '#7e22ce',
    mid: '#a855f7',
    inner: '#f0abfc',
    core: '#ffffff',
    streak: '#fae8ff',
    accent: '#fde047',
    ring: '#facc15',
    flair: 'pierce',
  },
  enemy_shock_cannon: {
    flash: 'rgba(225, 29, 72, 0.20)',
    halo: 'rgba(244, 63, 94, 0.26)',
    outline: '#2a0610',
    outer: '#be123c',
    mid: '#f43f5e',
    inner: '#fda4af',
    core: '#ffffff',
    streak: '#ffe4e6',
    accent: '#fde047',
    ring: '#fb7185',
    flair: 'shock',
  },
  enemy_freeze_cannon: {
    flash: 'rgba(2, 132, 199, 0.20)',
    halo: 'rgba(56, 189, 248, 0.26)',
    outline: '#0c1938',
    outer: '#0369a1',
    mid: '#0ea5e9',
    inner: '#7dd3fc',
    core: '#ffffff',
    streak: '#e0f2fe',
    accent: '#bae6fd',
    ring: '#38bdf8',
    flair: 'freeze',
  },
  enemy_burn_cannon: {
    flash: 'rgba(185, 28, 28, 0.22)',
    halo: 'rgba(234, 88, 12, 0.28)',
    outline: '#1c070a',
    outer: '#991b1b',
    mid: '#ea580c',
    inner: '#fb923c',
    core: '#fef08a',
    streak: '#fef08a',
    accent: '#fde047',
    ring: '#f97316',
    flair: 'burn',
  },
  enemy_pierce_cannon: {
    flash: 'rgba(234, 88, 12, 0.20)',
    halo: 'rgba(251, 146, 60, 0.26)',
    outline: '#270d04',
    outer: '#c2410c',
    mid: '#f97316',
    inner: '#facc15',
    core: '#ffffff',
    streak: '#fef9c3',
    accent: '#fef08a',
    ring: '#facc15',
    flair: 'pierce',
  },
  enemy_void_cannon: {
    flash: 'rgba(147, 51, 234, 0.22)',
    halo: 'rgba(192, 132, 252, 0.28)',
    outline: '#140624',
    outer: '#7e22ce',
    mid: '#a855f7',
    inner: '#e879f9',
    core: '#ffffff',
    streak: '#fae8ff',
    accent: '#f5d0fe',
    ring: '#c084fc',
    flair: 'pierce',
  },
  enemy_yokai_cannon: {
    flash: 'rgba(220, 38, 38, 0.24)',
    halo: 'rgba(250, 204, 21, 0.28)',
    outline: '#2a050b',
    outer: '#b91c1c',
    mid: '#ef4444',
    inner: '#fb923c',
    core: '#fef08a',
    streak: '#fef9c3',
    accent: '#facc15',
    ring: '#facc15',
    flair: 'shock',
  },
  enemy_omega_cannon: {
    flash: 'rgba(2, 132, 199, 0.26)',
    halo: 'rgba(250, 204, 21, 0.30)',
    outline: '#081b33',
    outer: '#0369a1',
    mid: '#38bdf8',
    inner: '#fde047',
    core: '#ffffff',
    streak: '#fef9c3',
    accent: '#facc15',
    ring: '#38bdf8',
    flair: 'pierce',
  },
  enemy_gravity_cannon: {
    flash: 'rgba(79, 70, 229, 0.28)',
    halo: 'rgba(92, 225, 230, 0.32)',
    outline: '#0b1026',
    outer: '#4f46e5',
    mid: '#6366f1',
    inner: '#5ce1e6',
    core: '#f8fafc',
    streak: '#ffd166',
    accent: '#ffd166',
    ring: '#5ce1e6',
    flair: 'super',
  },
  enemy_super_cannon: {
    flash: 'rgba(162, 28, 175, 0.28)',
    halo: 'rgba(217, 70, 239, 0.32)',
    outline: '#090514',
    outer: '#86198f',
    mid: '#c026d3',
    inner: '#f0abfc',
    core: '#ffffff',
    streak: '#fae8ff',
    accent: '#facc15',
    ring: '#facc15',
    flair: 'super',
  },
};

export function isMegaCannonBeam(b) {
  if (!b) return false;
  if (b.fullScreenBeam) return true;
  const key = b.kind || b.style;
  return Boolean(key && MEGA_BEAM_PALETTES[key]);
}

/**
 * Computes screen-coverage geometry for an ultimate mega-cannon beam.
 * Pure helper so both renderers and Node unit tests share identical metrics.
 */
export function getMegaCannonGeometry(W, H, x1, y1, x2, b, time = 0) {
  const safeW = Math.max(1, W || 960);
  const safeH = Math.max(1, H || 380);
  const maxLife = Math.max(0.01, b.maxLife || 0.72);
  const life = Math.max(0, Math.min(maxLife, b.life ?? maxLife));
  const alpha = life / maxLife;
  const p = 1 - alpha; // 0 at impact start -> 1 at end

  // Dynamic anime thickness envelope: snap open -> roaring full plateau (>= 80% H) -> energetic collapse
  let scaleY;
  if (p < 0.1) {
    const t = p / 0.1;
    const ease = 1 - (1 - t) * (1 - t);
    scaleY = 0.56 + ease * 0.5; // bursts up to 1.06x overshoot
  } else if (p < 0.66) {
    const settle = p < 0.16 ? (1 - (p - 0.1) / 0.06) * 0.06 : 0;
    scaleY = 1.0 + settle + Math.sin(time * 58) * 0.022;
  } else {
    const t = (p - 0.66) / 0.34;
    scaleY = Math.max(0.16, 1 - t * t * 0.84);
  }

  const masterAlpha = p < 0.72 ? 1 : Math.max(0, (1 - p) / 0.28);
  const heightRatio = Math.max(MIN_ULTIMATE_BEAM_HEIGHT_RATIO, b.heightRatio || DEFAULT_MEGA_BEAM_HEIGHT_RATIO);
  const fullBeamH = Math.max(b.width || 0, Math.round(safeH * heightRatio));
  const curH = fullBeamH * scaleY;
  const halfH = curH * 0.5;

  const dir = x2 >= x1 ? 1 : -1;
  const cy = Number.isFinite(b.centerY) ? b.centerY : Math.round(safeH * 0.48);
  const originX = dir >= 0 ? Math.max(48, x1 + 32) : Math.min(safeW - 48, x1 - 32);
  const endX = dir >= 0 ? safeW + 48 : -48;
  const domeRx = Math.min(54, Math.max(26, halfH * 0.34));

  return {
    W: safeW,
    H: safeH,
    p,
    alpha,
    masterAlpha,
    heightRatio,
    fullBeamH,
    curH,
    halfH,
    topY: cy - halfH,
    bottomY: cy + halfH,
    cy,
    dir,
    originX,
    endX,
    domeRx,
    muzzleY: Number.isFinite(b.muzzleY) ? b.muzzleY : y1,
  };
}

function traceMegaColumnPath(ctx, dir, originX, endX, cy, halfH, domeRx) {
  const safeHalf = Math.max(1, halfH);
  const safeRx = Math.max(1, domeRx);
  ctx.beginPath();
  if (dir >= 0) {
    ctx.moveTo(endX, cy - safeHalf);
    ctx.lineTo(originX, cy - safeHalf);
    ctx.ellipse(originX, cy, safeRx, safeHalf, 0, -Math.PI / 2, Math.PI / 2, true);
    ctx.lineTo(endX, cy + safeHalf);
  } else {
    ctx.moveTo(endX, cy - safeHalf);
    ctx.lineTo(originX, cy - safeHalf);
    ctx.ellipse(originX, cy, safeRx, safeHalf, 0, -Math.PI / 2, Math.PI / 2, false);
    ctx.lineTo(endX, cy + safeHalf);
  }
  ctx.closePath();
}

export function drawMegaCannonBeam(ctx, W, H, x1, y1, x2, y2, b, time = 0) {
  const key = b.kind || b.style || 'shock_cannon';
  const pal = MEGA_BEAM_PALETTES[key] || MEGA_BEAM_PALETTES.shock_cannon;
  const g = getMegaCannonGeometry(W, H, x1, y1, x2, b, time);
  if (g.masterAlpha <= 0.005) return;

  const { dir, originX, endX, cy, halfH, curH, domeRx, p, masterAlpha } = g;
  const span = Math.abs(endX - originX);

  ctx.save();

  // 1. Brief initial full-screen discharge tint flash
  if (p < 0.16) {
    const flashA = (1 - p / 0.16) * masterAlpha;
    ctx.globalAlpha = flashA;
    ctx.fillStyle = pal.flash;
    ctx.fillRect(0, 0, g.W, g.H);
  }

  // 2. Turret muzzle energy funnel connecting actual cannon nozzle into mega-column
  const nozzleX = x1 - dir * 6;
  const nozzleY = g.muzzleY;
  const funnelTop = cy - halfH * 0.72;
  const funnelBot = cy + halfH * 0.72;
  ctx.globalAlpha = masterAlpha * 0.92;
  ctx.fillStyle = pal.mid;
  ctx.strokeStyle = pal.outline;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(nozzleX, nozzleY - 10);
  ctx.lineTo(originX + dir * 22, funnelTop);
  ctx.lineTo(originX + dir * 22, funnelBot);
  ctx.lineTo(nozzleX, nozzleY + 10);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 3. Outer translucent energy aura band (zero shadowBlur!)
  ctx.globalAlpha = masterAlpha * 0.28;
  ctx.fillStyle = pal.halo;
  traceMegaColumnPath(ctx, dir, originX, endX, cy, halfH + 14, domeRx + 14);
  ctx.fill();

  // 4. Bold anime cel-shaded dark outline
  ctx.globalAlpha = masterAlpha * 0.88;
  ctx.fillStyle = pal.outline;
  traceMegaColumnPath(ctx, dir, originX, endX, cy, halfH + 6, domeRx + 6);
  ctx.fill();

  // 5. Main elemental body (>= 80% canvas height)
  ctx.globalAlpha = masterAlpha * 0.9;
  ctx.fillStyle = pal.outer;
  traceMegaColumnPath(ctx, dir, originX, endX, cy, halfH, domeRx);
  ctx.fill();

  // 6. Mid high-energy plasma band
  ctx.globalAlpha = masterAlpha * 0.92;
  ctx.fillStyle = pal.mid;
  traceMegaColumnPath(ctx, dir, originX + dir * 4, endX, cy, halfH * 0.74, domeRx * 0.78);
  ctx.fill();

  // 7. Bright inner band
  ctx.globalAlpha = masterAlpha * 0.95;
  ctx.fillStyle = pal.inner;
  traceMegaColumnPath(ctx, dir, originX + dir * 8, endX, cy, halfH * 0.48, domeRx * 0.56);
  ctx.fill();

  // 8. Blinding white-hot center core with rapid plasma flutter
  const corePulse = 0.27 + Math.sin(time * 74) * 0.03;
  ctx.globalAlpha = masterAlpha * 0.98;
  ctx.fillStyle = pal.core;
  traceMegaColumnPath(ctx, dir, originX + dir * 12, endX, cy, halfH * corePulse, domeRx * 0.36);
  ctx.fill();

  // 9. High-speed plasma energy streaks roaring across the beam (single batched fill)
  ctx.globalAlpha = masterAlpha * 0.62;
  ctx.fillStyle = pal.streak;
  ctx.beginPath();
  const streakSpeed = time * 1550;
  for (let i = 0; i < 10; i++) {
    const laneFrac = ((i + 0.5) / 10 - 0.5) * 1.64; // spans upper sky to lower ground
    const sy = cy + laneFrac * halfH;
    const sh = Math.max(3, curH * (i % 3 === 0 ? 0.024 : 0.015));
    const sw = 95 + (i % 4) * 55;
    const rawStart = ((i * 197 + streakSpeed) % (span + sw)) - sw;
    const clampedStart = Math.max(0, rawStart);
    const visibleW = Math.min(span, rawStart + sw) - clampedStart;
    if (visibleW <= 2) continue;
    const sx = dir >= 0 ? originX + clampedStart : originX - clampedStart - visibleW;
    ctx.rect(sx, sy - sh * 0.5, visibleW, sh);
  }
  ctx.fill();

  // 10. Travelling 3D cylindrical energy shock rings along the beam
  const ringCount = pal.flair === 'pierce' ? 5 : 3;
  ctx.strokeStyle = pal.ring;
  ctx.lineWidth = pal.flair === 'pierce' ? 4.5 : 3.5;
  ctx.globalAlpha = masterAlpha * 0.85;
  for (let i = 0; i < ringCount; i++) {
    const frac = ((p * 2.2 + i / ringCount) % 1);
    const rx = originX + dir * (28 + frac * (span * 0.86));
    const ringRx = 11 + frac * 14;
    const ringRy = halfH * (0.94 + Math.sin(frac * Math.PI) * 0.1);
    ctx.beginPath();
    ctx.ellipse(rx, cy, ringRx, ringRy, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 11. Elemental Flair Details (sky-to-ground scale!)
  if (pal.flair === 'shock' || pal.flair === 'super') {
    const segs = 14;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      for (let i = 0; i <= segs; i++) {
        const f = i / segs;
        const px = originX + dir * f * span;
        const baseOff = side * halfH * (pal.flair === 'super' ? 0.68 : 0.78);
        const jag = i === 0 || i === segs ? 0 : Math.sin(time * 52 + i * 2.5 + side) * (halfH * 0.14);
        const py = cy + baseOff + jag;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.globalAlpha = masterAlpha * 0.95;
      ctx.strokeStyle = pal.flair === 'super' && side < 0 ? '#f43f5e' : pal.accent;
      ctx.lineWidth = pal.flair === 'super' ? 5.5 : 4.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  } else if (pal.flair === 'freeze') {
    // Crisp diamond frost crystal shards sweeping across upper sky & lower ground
    const shards = 14;
    ctx.globalAlpha = masterAlpha * 0.92;
    ctx.fillStyle = '#e0f2fe';
    ctx.strokeStyle = '#0369a1';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let i = 0; i < shards; i++) {
      const f = ((i / shards + p * 0.55) % 0.94) + 0.04;
      const px = originX + dir * f * span;
      const band = (i % 4) - 1.5; // spread across top, upper-mid, lower-mid, bottom
      const py = cy + band * (halfH * 0.52) + Math.sin(time * 24 + i * 1.7) * 8;
      const s = 14 + (i % 3) * 6;
      ctx.moveTo(px, py - s);
      ctx.lineTo(px + s * 0.65, py);
      ctx.lineTo(px, py + s);
      ctx.lineTo(px - s * 0.65, py);
      ctx.closePath();
    }
    ctx.fill();
    ctx.stroke();
  } else if (pal.flair === 'burn') {
    // Twin huge undulating molten plasma flame ribbons roaring through sky & ground bands
    const segs = 16;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      for (let i = 0; i <= segs; i++) {
        const f = i / segs;
        const px = originX + dir * f * span;
        const wave = Math.sin(time * 42 + i * 1.45 + side * 1.5) * (halfH * 0.22);
        const py = cy + side * (halfH * 0.42) + wave;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.globalAlpha = masterAlpha * 0.9;
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = Math.max(8, curH * 0.055);
      ctx.lineCap = 'round';
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(3, curH * 0.02);
      ctx.stroke();
    }
  } else if (pal.flair === 'pierce') {
    // Double golden railgun focus lines flanking the core
    ctx.globalAlpha = masterAlpha * 0.92;
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (const side of [-1, 1]) {
      const ly = cy + side * halfH * 0.64;
      ctx.moveTo(originX, ly);
      ctx.lineTo(endX, ly);
    }
    ctx.stroke();
  }

  // 12. Giant Muzzle Discharge Starburst at beam origin
  const burstX = originX - dir * (domeRx * 0.25);
  const starR = Math.min(130, halfH * 0.72) * (0.9 + Math.sin(time * 60) * 0.1);
  ctx.globalAlpha = masterAlpha * 0.94;
  ctx.fillStyle = pal.accent;
  ctx.strokeStyle = pal.outline;
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = 0; i < 12; i++) {
    const ang = (i * Math.PI) / 6 + time * 5 * dir;
    const rad = i % 2 === 0 ? starR : starR * 0.42;
    const sx = burstX + Math.cos(ang) * rad * 0.7;
    const sy = cy + Math.sin(ang) * rad;
    if (i === 0) ctx.moveTo(sx, sy);
    else ctx.lineTo(sx, sy);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(burstX, cy, starR * 0.28, starR * 0.46, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}
