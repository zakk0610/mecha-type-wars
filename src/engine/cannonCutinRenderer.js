// Shared 1.5s Full-Screen Base Cannon Cut-In Renderer (Classic & PvZ modes)
// Performance invariants: zero shadowBlur, single save/restore, batched speed lines.

import { getSprite } from './sprites.js';

function easeOutCubic(t) {
  const inv = 1 - Math.max(0, Math.min(1, t));
  return 1 - inv * inv * inv;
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
  ctx.fillStyle = `rgba(6, 10, 22, ${(0.82 * enterEase).toFixed(3)})`;
  ctx.fillRect(0, 0, W, H);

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

  // Turret-element color wash along right muzzle side so knockback/freeze/pierce feel distinct
  const washGrad = ctx.createLinearGradient(W * 0.48, 0, W, 0);
  washGrad.addColorStop(0, 'rgba(0,0,0,0)');
  washGrad.addColorStop(0.65, `${beamColor}38`);
  washGrad.addColorStop(1, `${beamColor}88`);
  ctx.fillStyle = washGrad;
  ctx.fillRect(0, 0, W, H);

  // Dark readability scrim on bottom-left for ultimate callout text
  const textScrim = ctx.createLinearGradient(0, H * 0.56, W * 0.58, H * 0.92);
  textScrim.addColorStop(0, 'rgba(5, 8, 18, 0.86)');
  textScrim.addColorStop(0.7, 'rgba(5, 8, 18, 0.48)');
  textScrim.addColorStop(1, 'rgba(5, 8, 18, 0)');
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
    ctx.fillStyle = `rgba(255, 255, 255, ${(flashT * 0.88).toFixed(3)})`;
    ctx.fillRect(0, 0, W, H);
  }

  ctx.restore();
}
