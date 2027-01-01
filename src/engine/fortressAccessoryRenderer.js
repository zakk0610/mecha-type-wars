// Player Fortress Passive Defense Accessories & Status Badges Renderer
// Pure Canvas 2D cel-shaded vector overlays (headless testable, zero shadowBlur, dt/time-normalized).

import { roundRect } from './vfxRenderer.js';

const SKILL_COLORS = {
  pulse: { main: '#38bdf8', dark: '#0284c7', light: '#7dd3fc', peak: '#e0f2fe' },
  barrier: { main: '#22d3ee', dark: '#06b6d4', light: '#67e8f9', peak: '#ecfeff' },
  thunder: { main: '#facc15', dark: '#ca8a04', light: '#fde047', peak: '#fef9c3' },
};

const ANCHORS_BY_EVO = [
  // evo 0: base_player.webp
  {
    pulse: { x: 0.36, y: -0.14 },
    barrier: { x: -0.34, y: -0.28 },
    thunder: { x: 0.06, y: -0.58 },
  },
  // evo 1: base_player_evo1.webp
  {
    pulse: { x: 0.37, y: -0.14 },
    barrier: { x: -0.36, y: -0.34 },
    thunder: { x: 0.09, y: -0.66 },
  },
  // evo 2: base_player_evo2.webp (wingless heavy fortress)
  {
    pulse: { x: 0.38, y: -0.14 },
    barrier: { x: -0.37, y: -0.38 },
    thunder: { x: 0.15, y: -0.66 },
  },
];

const FLASH_DURATION = 0.45;

export function getBasePassiveIndicatorStates(state) {
  const configs = state?.baseSkillConfigs;
  if (!Array.isArray(configs) || configs.length === 0) return [];

  const reactorActive = (Number(state.reactorTimer) || 0) > 0;
  const shieldActive = (Number(state.playerBaseShieldHp) || 0) > 0;
  const cds = state.baseSkillCds || {};
  const flashes = state.baseSkillFlashes || {};
  const out = [];

  for (let i = 0; i < configs.length; i++) {
    const cfg = configs[i];
    if (!cfg || !SKILL_COLORS[cfg.id]) continue;
    const id = cfg.id;
    const cooldown = Math.max(0.1, Number(cfg.cooldown) || 5.5);
    const cd = Math.max(0, Number(cds[id]) || 0);
    const readyRatio = cd <= 0 ? 1 : Math.max(0, Math.min(1, 1 - cd / cooldown));
    const flash = Math.max(0, Number(flashes[id]) || 0);
    const status = flash > 0
      ? 'triggered'
      : !reactorActive
        ? 'dormant'
        : cd > 0
          ? 'cooldown'
          : 'ready';

    out.push({
      id,
      color: SKILL_COLORS[id].main,
      cd,
      cooldown,
      readyRatio,
      flash,
      reactorActive,
      shieldActive: id === 'barrier' && shieldActive,
      status,
    });
  }
  return out;
}

export function getFortressAccessoryAnchors(evoStage = 0, size = 166) {
  const idx = Math.max(0, Math.min(2, Math.floor(Number(evoStage) || 0)));
  const s = Number(size) || 166;
  const rel = ANCHORS_BY_EVO[idx];
  return {
    pulse: { x: rel.pulse.x * s, y: rel.pulse.y * s },
    barrier: { x: rel.barrier.x * s, y: rel.barrier.y * s },
    thunder: { x: rel.thunder.x * s, y: rel.thunder.y * s },
  };
}

function traceHex(ctx, cx, cy, r) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i - Math.PI / 2;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawPulseAccessory(ctx, ax, ay, item, time) {
  const pal = SKILL_COLORS.pulse;
  const isTriggered = item.status === 'triggered';
  const isReady = item.status === 'ready';
  const isDormant = item.status === 'dormant';
  const flashR = isTriggered ? Math.min(1, item.flash / FLASH_DURATION) : 0;

  // Heavy gunmetal bracket bolted into front wall
  ctx.fillStyle = '#334155';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.6;
  roundRect(ctx, ax - 10, ay - 7, 11, 14, 2.5);
  ctx.fill();
  ctx.stroke();

  // Right-facing sonic emitter dish
  ctx.fillStyle = isDormant ? '#475569' : isTriggered ? pal.peak : isReady ? pal.main : '#1e3a5f';
  ctx.beginPath();
  ctx.moveTo(ax - 1, ay - 9);
  ctx.lineTo(ax + 7, ay - 11);
  ctx.arc(ax + 3, ay, 11.2, -Math.PI * 0.44, Math.PI * 0.44);
  ctx.lineTo(ax - 1, ay + 9);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Emitter core
  ctx.fillStyle = isDormant ? '#334155' : isTriggered ? '#ffffff' : isReady ? pal.light : '#0369a1';
  ctx.beginPath();
  ctx.arc(ax + 4, ay, isTriggered ? 4.4 : 3.2, 0, Math.PI * 2);
  ctx.fill();

  // Ready ambient wave arcs (time-normalized, zero Math.random)
  if (isReady) {
    for (let i = 0; i < 2; i++) {
      const p = (time * 1.1 + i * 0.5) % 1;
      ctx.globalAlpha = (1 - p) * 0.65;
      ctx.strokeStyle = pal.light;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(ax + 5 + p * 12, ay, 7 + p * 6, -Math.PI * 0.34, Math.PI * 0.34);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // Triggered bright shockwave burst arcs
  if (isTriggered) {
    for (let i = 0; i < 2; i++) {
      const expand = (1 - flashR) * (18 + i * 10);
      ctx.globalAlpha = flashR * 0.95;
      ctx.strokeStyle = i === 0 ? pal.peak : pal.main;
      ctx.lineWidth = i === 0 ? 3.2 : 2.2;
      ctx.beginPath();
      ctx.arc(ax + 6 + expand * 0.55, ay, 10 + expand, -Math.PI * 0.4, Math.PI * 0.4);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
}

function drawBarrierAccessory(ctx, ax, ay, item, time) {
  const pal = SKILL_COLORS.barrier;
  const isTriggered = item.status === 'triggered';
  const isReady = item.status === 'ready';
  const isDormant = item.status === 'dormant';
  const flashR = isTriggered ? Math.min(1, item.flash / FLASH_DURATION) : 0;

  // Armored pedestal pylon
  ctx.fillStyle = '#e2e8f0';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.6;
  roundRect(ctx, ax - 6, ay - 6, 12, 19, 3);
  ctx.fill();
  ctx.stroke();

  // Steel mounting collar
  ctx.fillStyle = '#334155';
  roundRect(ctx, ax - 8, ay + 6, 16, 7, 2);
  ctx.fill();
  ctx.stroke();

  // Top hexagonal shield crystal prism
  const cy = ay - 12;
  ctx.fillStyle = isDormant ? '#475569' : isTriggered ? pal.peak : isReady ? pal.light : '#164e63';
  traceHex(ctx, ax, cy, isTriggered ? 8.2 : 7.0);
  ctx.fill();
  ctx.stroke();

  // Inner facet highlight
  ctx.fillStyle = isDormant ? '#334155' : isTriggered ? '#ffffff' : isReady ? '#cffafe' : pal.dark;
  traceHex(ctx, ax, cy, 3.4);
  ctx.fill();

  // Ready / active shield floating hex frame (subtle deterministic pulse)
  if (isReady || item.shieldActive) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 4.5);
    ctx.globalAlpha = item.shieldActive ? 0.85 : 0.38 + pulse * 0.28;
    ctx.strokeStyle = item.shieldActive ? pal.peak : pal.main;
    ctx.lineWidth = item.shieldActive ? 2.2 : 1.5;
    traceHex(ctx, ax, cy, 10.5 + pulse * 1.8);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Triggered expanding hex ripple
  if (isTriggered) {
    ctx.globalAlpha = flashR * 0.95;
    ctx.strokeStyle = pal.peak;
    ctx.lineWidth = 2.8;
    traceHex(ctx, ax, cy, 9 + (1 - flashR) * 20);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
}

function drawLightningZigzag(ctx, x1, y1, x2, y2, midOffsetX, midOffsetY) {
  const mx = (x1 + x2) * 0.5 + midOffsetX;
  const my = (y1 + y2) * 0.5 + midOffsetY;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(mx, my);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function drawThunderAccessory(ctx, ax, ay, item, time) {
  const pal = SKILL_COLORS.thunder;
  const isTriggered = item.status === 'triggered';
  const isReady = item.status === 'ready';
  const isDormant = item.status === 'dormant';
  const flashR = isTriggered ? Math.min(1, item.flash / FLASH_DURATION) : 0;

  // Solid angled arm connecting coil back to central tower
  ctx.fillStyle = '#334155';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(ax - 12, ay + 6);
  ctx.lineTo(ax - 2, ay + 1);
  ctx.lineTo(ax + 1, ay + 7);
  ctx.lineTo(ax - 10, ay + 12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Vertical coil mast
  ctx.fillStyle = '#475569';
  roundRect(ctx, ax - 3.5, ay - 12, 7, 18, 2);
  ctx.fill();
  ctx.stroke();

  // Twin brass-gold Tesla coil rings
  ctx.fillStyle = isDormant ? '#475569' : isTriggered ? pal.peak : isReady ? pal.main : '#854d0e';
  roundRect(ctx, ax - 7.5, ay - 8, 15, 4.2, 2);
  ctx.fill();
  ctx.stroke();
  roundRect(ctx, ax - 6.5, ay - 2.5, 13, 4.0, 2);
  ctx.fill();
  ctx.stroke();

  // Conductor sphere tip
  const tipY = ay - 15;
  ctx.fillStyle = isDormant ? '#64748b' : isTriggered ? '#ffffff' : isReady ? pal.light : '#a16207';
  ctx.beginPath();
  ctx.arc(ax, tipY, isTriggered ? 5.8 : 4.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Periodic deterministic micro-arc when ready
  if (isReady) {
    const wave = Math.sin(time * 5.2);
    if (wave > 0.35) {
      ctx.globalAlpha = Math.min(0.95, (wave - 0.35) * 1.6);
      ctx.strokeStyle = pal.light;
      ctx.lineWidth = 1.6;
      const sway = Math.sin(time * 17) * 3;
      drawLightningZigzag(ctx, ax + 2, tipY - 2, ax + 13, tipY - 10 + sway, -1, -4);
      drawLightningZigzag(ctx, ax - 2, tipY - 1, ax - 10, tipY - 8 - sway * 0.6, 2, -3);
      ctx.globalAlpha = 1;
    }
  }

  // Triggered 3-bolt discharge burst
  if (isTriggered) {
    ctx.globalAlpha = flashR;
    ctx.strokeStyle = pal.peak;
    ctx.lineWidth = 2.6;
    const reach = 14 + (1 - flashR) * 18;
    drawLightningZigzag(ctx, ax, tipY, ax + reach, tipY - reach * 0.55, 3, -6);
    drawLightningZigzag(ctx, ax, tipY, ax + reach * 1.15, tipY + 4, -2, -6);
    drawLightningZigzag(ctx, ax, tipY, ax - reach * 0.75, tipY - reach * 0.65, -4, 3);
    ctx.globalAlpha = 1;
  }
}

export function drawPlayerBaseAccessories(ctx, size, state) {
  const items = getBasePassiveIndicatorStates(state);
  if (items.length === 0) return;

  const anchors = getFortressAccessoryAnchors(state?.baseEvoStage || 0, size);
  const time = Number(state?.time) || 0;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const anchor = anchors[item.id];
    if (!anchor) continue;
    if (item.id === 'pulse') {
      drawPulseAccessory(ctx, anchor.x, anchor.y, item, time);
    } else if (item.id === 'barrier') {
      drawBarrierAccessory(ctx, anchor.x, anchor.y, item, time);
    } else if (item.id === 'thunder') {
      drawThunderAccessory(ctx, anchor.x, anchor.y, item, time);
    }
  }
}

function drawBadgeIcon(ctx, id, cx, cy, color) {
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (id === 'pulse') {
    // Double right-facing wave arcs
    ctx.beginPath();
    ctx.arc(cx - 2.2, cy, 3.0, -Math.PI * 0.42, Math.PI * 0.42);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx - 1.2, cy, 5.4, -Math.PI * 0.42, Math.PI * 0.42);
    ctx.stroke();
  } else if (id === 'barrier') {
    // Compact hex shield
    traceHex(ctx, cx, cy, 4.4);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 1.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (id === 'thunder') {
    // Crisp lightning bolt
    ctx.beginPath();
    ctx.moveTo(cx + 1.4, cy - 4.8);
    ctx.lineTo(cx - 2.4, cy + 0.3);
    ctx.lineTo(cx + 0.6, cy + 0.3);
    ctx.lineTo(cx - 1.4, cy + 4.8);
    ctx.lineTo(cx + 2.6, cy - 0.5);
    ctx.lineTo(cx - 0.4, cy - 0.5);
    ctx.closePath();
    ctx.fill();
  }
}

export function drawPlayerBasePassiveBadges(ctx, barRightX, barCenterY, state) {
  const items = getBasePassiveIndicatorStates(state);
  if (items.length === 0) return;

  const r = 8.5;
  const spacing = 20;
  const startX = barRightX + 14;
  const pillW = (items.length - 1) * spacing + r * 2 + 6;
  const pillH = r * 2 + 4;
  const pillX = startX - r - 3;
  const pillY = barCenterY - pillH / 2;
  const time = Number(state?.time) || 0;

  // High-contrast dark slate backing pill for bright & dark backgrounds
  ctx.fillStyle = 'rgba(15, 23, 42, 0.74)';
  roundRect(ctx, pillX, pillY, pillW, pillH, pillH / 2);
  ctx.fill();

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const pal = SKILL_COLORS[item.id];
    const cx = startX + i * spacing;
    const isTriggered = item.status === 'triggered';
    const isReady = item.status === 'ready';
    const isCooldown = item.status === 'cooldown';
    const flashR = isTriggered ? Math.min(1, item.flash / FLASH_DURATION) : 0;
    const drawR = isTriggered ? r * (1 + 0.28 * flashR) : r;

    // Trigger burst halo ring
    if (isTriggered) {
      ctx.globalAlpha = flashR * 0.9;
      ctx.strokeStyle = pal.peak;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(cx, barCenterY, drawR + (1 - flashR) * 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Badge background circle
    if (isTriggered) {
      ctx.fillStyle = pal.main;
    } else if (isReady) {
      const breathe = 0.5 + 0.5 * Math.sin(time * 4.2 + i * 1.1);
      ctx.fillStyle = breathe > 0.55 ? pal.dark : '#0f172a';
    } else {
      ctx.fillStyle = '#0f172a';
    }
    ctx.beginPath();
    ctx.arc(cx, barCenterY, drawR, 0, Math.PI * 2);
    ctx.fill();

    // Cooldown radial sweep arc
    if (isCooldown) {
      ctx.fillStyle = pal.dark;
      ctx.globalAlpha = 0.48;
      ctx.beginPath();
      ctx.moveTo(cx, barCenterY);
      ctx.arc(cx, barCenterY, drawR - 1, -Math.PI / 2, -Math.PI / 2 + item.readyRatio * Math.PI * 2);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // Outer rim
    ctx.strokeStyle = isTriggered
      ? pal.peak
      : isReady
        ? pal.main
        : isCooldown
          ? pal.dark
          : '#334155';
    ctx.lineWidth = isTriggered ? 2.2 : isReady ? 1.8 : 1.4;
    ctx.beginPath();
    ctx.arc(cx, barCenterY, drawR, 0, Math.PI * 2);
    ctx.stroke();

    // Crisp vector icon inside the circular indicator
    const iconColor = isTriggered
      ? '#0f172a'
      : isReady
        ? pal.peak
        : isCooldown
          ? '#94a3b8'
          : '#64748b';
    drawBadgeIcon(ctx, item.id, cx, barCenterY, iconColor);
  }
}
