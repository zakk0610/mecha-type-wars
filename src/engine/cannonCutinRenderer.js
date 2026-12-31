// Shared 1.5s Full-Screen Base Cannon Cut-In Renderer (Classic & PvZ modes)
// Performance invariants: zero shadowBlur, single save/restore, batched speed lines.

import { getSprite } from './sprites.js';

function easeOutCubic(t) {
  const inv = 1 - Math.max(0, Math.min(1, t));
  return 1 - inv * inv * inv;
}

export function hexToRgba(color, alpha) {
  if (typeof color !== 'string') return `rgba(56, 189, 248, ${alpha})`;
  const c = color.trim();
  if (c.startsWith('#')) {
    let hex = c.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
      }
    }
  }
  return c;
}

const _playerGradCache = { ctx: null, key: '', washGrad: null, textScrim: null };
const _enemyGradCache = { ctx: null, key: '', washGrad: null, textScrim: null };

function getPlayerCutinGradients(ctx, W, H, beamColor) {
  const key = `${W}x${H}:${beamColor}`;
  if (_playerGradCache.ctx === ctx && _playerGradCache.key === key) {
    return _playerGradCache;
  }
  const washGrad = ctx.createLinearGradient(W * 0.48, 0, W, 0);
  washGrad.addColorStop(0, 'rgba(0,0,0,0)');
  washGrad.addColorStop(0.65, hexToRgba(beamColor, 0.22));
  washGrad.addColorStop(1, hexToRgba(beamColor, 0.53));

  const textScrim = ctx.createLinearGradient(0, H * 0.56, W * 0.58, H * 0.92);
  textScrim.addColorStop(0, 'rgba(5, 8, 18, 0.86)');
  textScrim.addColorStop(0.7, 'rgba(5, 8, 18, 0.48)');
  textScrim.addColorStop(1, 'rgba(5, 8, 18, 0)');

  _playerGradCache.ctx = ctx;
  _playerGradCache.key = key;
  _playerGradCache.washGrad = washGrad;
  _playerGradCache.textScrim = textScrim;
  return _playerGradCache;
}

function getEnemyCutinGradients(ctx, W, beamColor) {
  const key = `${W}:${beamColor}`;
  if (_enemyGradCache.ctx === ctx && _enemyGradCache.key === key) {
    return _enemyGradCache;
  }
  const washGrad = ctx.createLinearGradient(0, 0, W * 0.54, 0);
  washGrad.addColorStop(0, hexToRgba(beamColor, 0.55));
  washGrad.addColorStop(0.5, hexToRgba(beamColor, 0.22));
  washGrad.addColorStop(1, 'rgba(0,0,0,0)');

  const textScrim = ctx.createLinearGradient(W * 0.42, 0, W, 0);
  textScrim.addColorStop(0, 'rgba(8, 5, 16, 0)');
  textScrim.addColorStop(0.45, 'rgba(8, 5, 16, 0.52)');
  textScrim.addColorStop(1, 'rgba(8, 5, 16, 0.88)');

  _enemyGradCache.ctx = ctx;
  _enemyGradCache.key = key;
  _enemyGradCache.washGrad = washGrad;
  _enemyGradCache.textScrim = textScrim;
  return _enemyGradCache;
}

export function drawCannonCutin(ctx, W, H, cutin) {
  if (!cutin || cutin.timer <= 0 || cutin.duration <= 0) return;

  const elapsed = Math.max(0, cutin.duration - cutin.timer);
  const p = Math.min(1, elapsed / cutin.duration);

  const enterT = Math.min(1, p / 0.12);
  const enterEase = easeOutCubic(enterT);
  const flashT = p > 0.88 ? (p - 0.88) / 0.12 : 0;

  const accent = cutin.accentColor || '#38bdf8';
  const beamColor = cutin.beamColor || '#38bdf8';
  const bgTint = cutin.bgTint || '#0c1f3a';

  ctx.save();

  // 1. Full-canvas freeze backdrop dim
  ctx.globalAlpha = 0.82 * enterEase;
  ctx.fillStyle = '#060a16';
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 1;

  // 2. Diagonal anime cut-in band geometry (full width, ~74% height with sharp slant)
  const bandTopL = H * 0.16;
  const bandTopR = H * 0.08;
  const bandBotL = H * 0.92;
  const bandBotR = H * 0.84;
  const slideX = (1 - enterEase) * -W * 0.42;

  ctx.save();
  ctx.translate(slideX, 0);

  ctx.beginPath();
  ctx.moveTo(-24, bandTopL);
  ctx.lineTo(W + 24, bandTopR);
  ctx.lineTo(W + 24, bandBotR);
  ctx.lineTo(-24, bandBotL);
  ctx.closePath();

  // Dark themed base behind artwork
  ctx.fillStyle = bgTint;
  ctx.fill();

  // Clip & draw preloaded talent cut-in artwork (cover fit + subtle zoom push)
  ctx.save();
  ctx.clip();

  const img = getSprite(`cutin:${cutin.branch}`) || getSprite('cutin:default');
  const zoom = 1.02 + p * 0.06;
  if (img) {
    const imgRatio = img.naturalWidth / img.naturalHeight;
    const boxRatio = W / H;
    let drawW;
    let drawH;
    if (boxRatio > imgRatio) {
      drawW = W * zoom;
      drawH = drawW / imgRatio;
    } else {
      drawH = H * zoom;
      drawW = drawH * imgRatio;
    }
    const drawX = (W - drawW) * 0.5 + (p - 0.2) * 14;
    const drawY = (H - drawH) * 0.5;
    ctx.drawImage(img, drawX, drawY, drawW, drawH);
  }

  // Cached turret-element color wash & bottom-left readability scrim
  const { washGrad, textScrim } = getPlayerCutinGradients(ctx, W, H, beamColor);
  ctx.fillStyle = washGrad;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = textScrim;
  ctx.fillRect(0, H * 0.48, W * 0.65, H * 0.52);

  // Batched anime speed lines (single stroke pass, zero shadowBlur)
  ctx.beginPath();
  const lineShift = p * W * 1.45;
  for (let i = 0; i < 10; i++) {
    const ly = H * (0.14 + i * 0.078);
    const lx = ((i * 173 + lineShift) % (W + 220)) - 140;
    const len = 95 + (i % 3) * 55;
    ctx.moveTo(lx, ly);
    ctx.lineTo(lx + len, ly - len * 0.075);
  }
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Muzzle charge starburst on the right (colored by equipped turret)
  const muzzleX = W * 0.83;
  const muzzleY = H * 0.46;
  const pulse = 0.72 + Math.sin(p * Math.PI * 10) * 0.28;
  const starR = Math.min(W, H) * (0.12 + p * 0.11) * pulse;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const ang = (i * Math.PI) / 4 + p * 1.4;
    const r = i % 2 === 0 ? starR : starR * 0.34;
    const px = muzzleX + Math.cos(ang) * r;
    const py = muzzleY + Math.sin(ang) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = beamColor;
  ctx.globalAlpha = 0.78;
  ctx.fill();
  ctx.globalAlpha = 1;

  ctx.beginPath();
  ctx.arc(muzzleX, muzzleY, starR * 0.32, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  ctx.restore(); // end clip

  // 3. Sharp cel-shaded diagonal borders (accent + turret beam color)
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#0f172a';
  ctx.beginPath();
  ctx.moveTo(-24, bandTopL);
  ctx.lineTo(W + 24, bandTopR);
  ctx.moveTo(-24, bandBotL);
  ctx.lineTo(W + 24, bandBotR);
  ctx.stroke();

  ctx.lineWidth = 3.5;
  ctx.strokeStyle = accent;
  ctx.beginPath();
  ctx.moveTo(-24, bandTopL - 4);
  ctx.lineTo(W + 24, bandTopR - 4);
  ctx.stroke();

  ctx.strokeStyle = beamColor;
  ctx.beginPath();
  ctx.moveTo(-24, bandBotL + 4);
  ctx.lineTo(W + 24, bandBotR + 4);
  ctx.stroke();

  // 4. Talent badge + Ultimate callout title (bottom-left)
  const titleScale = enterEase;
  const baseFont = Math.max(24, Math.min(42, Math.round(W * 0.044)));
  const badgeFont = Math.max(12, Math.min(16, Math.round(W * 0.017)));
  const textX = Math.max(24, W * 0.045);
  const textY = H * 0.80;

  ctx.save();
  ctx.translate(textX, textY);
  ctx.scale(titleScale, titleScale);

  // Talent branch pill
  const badgeLabel = cutin.badge || '基地主砲';
  ctx.font = `900 ${badgeFont}px "Noto Sans TC", sans-serif`;
  const bw = ctx.measureText(badgeLabel).width + 22;
  const bh = badgeFont + 10;
  ctx.fillStyle = accent;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, -baseFont - bh - 4);
  ctx.lineTo(bw + 8, -baseFont - bh - 4);
  ctx.lineTo(bw, -baseFont - 4);
  ctx.lineTo(-8, -baseFont - 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeLabel, 8, -baseFont - bh * 0.5 - 4);

  // Ultimate title
  const titleText = `${cutin.icon || '💥'} ${cutin.title || '基地大砲！'}`;
  ctx.font = `900 ${baseFont}px "Noto Sans TC", sans-serif`;
  ctx.lineJoin = 'round';
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#0f172a';
  ctx.strokeText(titleText, 0, 0);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(titleText, 0, 0);

  // Thin turret-color underline slash
  const tw = ctx.measureText(titleText).width;
  ctx.fillStyle = beamColor;
  ctx.fillRect(0, baseFont * 0.42, Math.min(W * 0.65, tw), 5);

  ctx.restore();
  ctx.restore(); // end slideX

  // 5. Final 0.10s white-out flash seamlessly transitioning into cannon beam impact
  if (flashT > 0) {
    ctx.globalAlpha = flashT * 0.88;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
  }

  ctx.restore();
}

// Non-blocking 0.72s Right-to-Left Enemy Fortress Cannon Banner Cut-In
// Keeps lower battle lane & typing prompts readable so pilot typing flow is never interrupted.
// Performance invariants: zero shadowBlur, batched speed lines.
export function drawEnemyCannonCutin(ctx, W, H, cutin) {
  if (!cutin || cutin.timer <= 0 || cutin.duration <= 0) return;

  const elapsed = Math.max(0, cutin.duration - cutin.timer);
  const p = Math.min(1, elapsed / cutin.duration);

  const enterT = Math.min(1, p / 0.22);
  const enterEase = easeOutCubic(enterT);
  const exitT = p > 0.78 ? (p - 0.78) / 0.22 : 0;
  const exitEase = exitT * exitT;
  const alpha = Math.max(0, 1 - exitEase);

  const accent = cutin.accentColor || '#fb7185';
  const beamColor = cutin.beamColor || '#f43f5e';
  const bgTint = cutin.bgTint || '#3b0a14';

  const bandTopL = H * 0.12;
  const bandTopR = H * 0.18;
  const bandBotL = H * 0.44;
  const bandBotR = H * 0.50;
  const bandH = bandBotL - bandTopL;
  const slideX = (1 - enterEase) * W * 0.48 + exitEase * W * 0.24;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(slideX, 0);

  ctx.beginPath();
  ctx.moveTo(-24, bandTopL);
  ctx.lineTo(W + 24, bandTopR);
  ctx.lineTo(W + 24, bandBotR);
  ctx.lineTo(-24, bandBotL);
  ctx.closePath();

  ctx.fillStyle = bgTint;
  ctx.fill();

  ctx.save();
  ctx.clip();

  const img = getSprite(`cutin:${cutin.cutinKey || 'enemy_fortress'}`) || getSprite('cutin:enemy_fortress');
  const zoom = 1.03 + p * 0.05;
  if (img) {
    const imgRatio = img.naturalWidth / img.naturalHeight;
    const boxW = W;
    const boxH = bandH + H * 0.14;
    const boxRatio = boxW / boxH;
    let drawW;
    let drawH;
    if (boxRatio > imgRatio) {
      drawW = boxW * zoom;
      drawH = drawW / imgRatio;
    } else {
      drawH = boxH * zoom;
      drawW = drawH * imgRatio;
    }
    const drawX = (W - drawW) * 0.5 - (p - 0.2) * 14;
    const drawY = bandTopL + (bandBotR - bandTopL - drawH) * 0.5;
    ctx.drawImage(img, drawX, drawY, drawW, drawH);
  }

  // Cached element-colored wash & right-side readability scrim
  const { washGrad, textScrim } = getEnemyCutinGradients(ctx, W, beamColor);
  ctx.fillStyle = washGrad;
  ctx.fillRect(0, bandTopL - 10, W, bandH + H * 0.16);

  ctx.fillStyle = textScrim;
  ctx.fillRect(W * 0.36, bandTopL - 10, W * 0.66, bandH + H * 0.16);

  const cannonId = cutin.cannonId || 'gale';
  const muzzleX = W * 0.16;
  const muzzleY = bandTopL + bandH * 0.52;

  // Stage-themed dynamic motion overlay inside banner (zero shadowBlur, batched paths)
  if (cannonId === 'gale') {
    ctx.strokeStyle = 'rgba(167, 243, 208, 0.72)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      const gx = W * 0.72 - ((p * W * 0.9 + i * W * 0.24) % (W * 0.85));
      const gy = bandTopL + bandH * (0.28 + (i % 3) * 0.22);
      ctx.beginPath();
      ctx.arc(gx, gy, 32 + i * 8, Math.PI * 0.62, Math.PI * 1.38);
      ctx.stroke();
    }
  } else if (cannonId === 'lava' || cannonId === 'shura') {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const ex = W - ((i * 119 + p * W * 0.78) % (W + 120));
      const ey = bandBotR - ((i * 31 + p * 85) % (bandH + 20));
      ctx.moveTo(ex, ey);
      ctx.lineTo(ex - (cannonId === 'shura' ? 54 : 36), ey - (cannonId === 'shura' ? 12 : 18));
    }
    ctx.strokeStyle = cannonId === 'shura' ? 'rgba(251, 146, 60, 0.78)' : 'rgba(253, 224, 71, 0.64)';
    ctx.lineWidth = cannonId === 'shura' ? 3.2 : 2.6;
    ctx.stroke();
  } else if (cannonId === 'storm') {
    ctx.beginPath();
    for (let b = 0; b < 2; b++) {
      const by = bandTopL + bandH * (0.28 + b * 0.42);
      ctx.moveTo(W * 0.85, by);
      for (let s = 1; s <= 6; s++) {
        const sx = W * 0.85 - s * (W * 0.13);
        const sy = by + (s % 2 === 0 ? -10 : 12);
        ctx.lineTo(sx, sy);
      }
    }
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.78)';
    ctx.lineWidth = 2.8;
    ctx.stroke();

    ctx.fillStyle = 'rgba(224, 242, 254, 0.78)';
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const ix = W * 0.1 + ((i * 137 - p * W * 0.5 + W) % (W * 0.75));
      const iy = bandTopL + 16 + ((i * 43) % Math.max(20, bandH - 18));
      ctx.moveTo(ix, iy - 7);
      ctx.lineTo(ix + 4.5, iy);
      ctx.lineTo(ix, iy + 7);
      ctx.lineTo(ix - 4.5, iy);
      ctx.closePath();
    }
    ctx.fill();
  } else if (cannonId === 'barrage' || cannonId === 'omega') {
    const lockR = Math.min(W, H) * (0.14 - p * 0.04);
    ctx.strokeStyle = cannonId === 'omega' ? 'rgba(56, 189, 248, 0.86)' : 'rgba(250, 204, 21, 0.82)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(muzzleX + W * 0.05, muzzleY, Math.max(18, lockR), 0, Math.PI * 2);
    ctx.moveTo(muzzleX + W * 0.05 - lockR - 10, muzzleY);
    ctx.lineTo(muzzleX + W * 0.05 + lockR + 10, muzzleY);
    ctx.moveTo(muzzleX + W * 0.05, muzzleY - lockR - 10);
    ctx.lineTo(muzzleX + W * 0.05, muzzleY + lockR + 10);
    ctx.stroke();

    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const ly = bandTopL + 12 + (i / 7) * (bandH + 10);
      const rawX = W + 100 - ((i * 149 + p * W * 0.85) % (W + 200));
      ctx.moveTo(rawX, ly);
      ctx.lineTo(rawX - 80, ly - 4);
    }
    ctx.strokeStyle = 'rgba(254, 240, 138, 0.52)';
    ctx.lineWidth = 2.2;
    ctx.stroke();
  } else if (cannonId === 'void' || cannonId === 'yokai') {
    ctx.strokeStyle = cannonId === 'yokai' ? 'rgba(250, 204, 21, 0.78)' : 'rgba(250, 204, 21, 0.72)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(muzzleX + W * 0.04, muzzleY, 56 + p * 26, 20 + p * 8, -0.35 + p * 1.4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = cannonId === 'yokai' ? 'rgba(239, 68, 68, 0.82)' : 'rgba(216, 180, 254, 0.78)';
    ctx.beginPath();
    ctx.ellipse(muzzleX + W * 0.04, muzzleY, 40 + p * 18, 14 + p * 6, 0.45 - p * 1.6, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(W * 0.02, bandTopL + bandH * 0.25);
    ctx.lineTo(W * 0.52, bandTopL + bandH * 0.78);
    ctx.moveTo(W * 0.48, bandTopL + bandH * 0.14);
    ctx.lineTo(W * 0.08, bandTopL + bandH * 0.9);
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
    ctx.lineWidth = 2.2;
    ctx.stroke();
  } else {
    ctx.beginPath();
    const lineShift = p * W * 0.75;
    for (let i = 0; i < 10; i++) {
      const ly = bandTopL + 10 + (i / 9) * (bandH + 14);
      const rawX = W + 120 - ((i * 157 + lineShift) % (W + 220));
      const len = 95 + (i % 3) * 52;
      ctx.moveTo(rawX, ly);
      ctx.lineTo(rawX - len, ly - len * 0.06);
    }
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.55)';
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }

  // Left-facing muzzle charge starburst (colored by enemy fortress cannon element)
  const pulse = 0.76 + Math.sin(p * Math.PI * 6) * 0.24;
  const starR = Math.min(W, H) * (0.085 + p * 0.075) * pulse;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const ang = (i * Math.PI) / 4 - p * 1.6;
    const r = i % 2 === 0 ? starR : starR * 0.34;
    const px = muzzleX + Math.cos(ang) * r;
    const py = muzzleY + Math.sin(ang) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = beamColor;
  ctx.globalAlpha = alpha * 0.78;
  ctx.fill();
  ctx.globalAlpha = alpha;

  ctx.beginPath();
  ctx.arc(muzzleX, muzzleY, starR * 0.28, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  ctx.restore(); // end clip

  // Sharp cel-shaded diagonal borders (accent + beam color; demon stages add violet top edge)
  ctx.lineWidth = 5.5;
  ctx.strokeStyle = '#0f172a';
  ctx.beginPath();
  ctx.moveTo(-24, bandTopL);
  ctx.lineTo(W + 24, bandTopR);
  ctx.moveTo(-24, bandBotL);
  ctx.lineTo(W + 24, bandBotR);
  ctx.stroke();

  ctx.lineWidth = 3;
  ctx.strokeStyle = cutin.isDemon ? '#c026d3' : accent;
  ctx.beginPath();
  ctx.moveTo(-24, bandTopL - 3.5);
  ctx.lineTo(W + 24, bandTopR - 3.5);
  ctx.stroke();

  ctx.strokeStyle = beamColor;
  ctx.beginPath();
  ctx.moveTo(-24, bandBotL + 3.5);
  ctx.lineTo(W + 24, bandBotR + 3.5);
  ctx.stroke();

  // Enemy badge + Cannon callout title (right-aligned inside banner)
  const baseFont = Math.max(20, Math.min(34, Math.round(W * 0.036)));
  const badgeFont = Math.max(11, Math.min(14, Math.round(W * 0.015)));
  const textX = W - Math.max(22, W * 0.04);
  const textY = bandBotR - Math.max(18, bandH * 0.18);

  ctx.save();
  ctx.translate(textX, textY);
  ctx.scale(enterEase, enterEase);

  const badgeLabel = cutin.badge || '敵堡主砲';
  ctx.font = `900 ${badgeFont}px "Noto Sans TC", sans-serif`;
  const bw = ctx.measureText(badgeLabel).width + 20;
  const bh = badgeFont + 9;
  ctx.fillStyle = accent;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.moveTo(-bw - 8, -baseFont - bh - 2);
  ctx.lineTo(0, -baseFont - bh - 2);
  ctx.lineTo(8, -baseFont - 2);
  ctx.lineTo(-bw, -baseFont - 2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeLabel, -8, -baseFont - bh * 0.5 - 2);

  const titleText = `${cutin.icon || '💥'} ${cutin.title || '敵堡主砲！'}`;
  ctx.font = `900 ${baseFont}px "Noto Sans TC", sans-serif`;
  ctx.lineJoin = 'round';
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#0f172a';
  ctx.strokeText(titleText, 0, 0);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(titleText, 0, 0);

  const tw = ctx.measureText(titleText).width;
  ctx.fillStyle = beamColor;
  ctx.fillRect(-Math.min(W * 0.55, tw), baseFont * 0.4, Math.min(W * 0.55, tw), 4.5);

  ctx.restore();
  ctx.restore();
}
