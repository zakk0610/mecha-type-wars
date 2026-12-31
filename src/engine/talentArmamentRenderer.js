// Shared Cel-Shaded Pilot Talent Armament Overlay Renderer (Classic + PvZ)
// Hot-loop safe: zero shadowBlur, zero per-frame allocations, zero nested save/restore, time-normalized.

export const TALENT_ARMAMENT_SPECS = {
  assault: {
    branch: 'assault',
    id: 'flame_wings',
    label: '烈焰翼',
    backLayer: true,
    frontLayer: false,
  },
  ironwall: {
    branch: 'ironwall',
    id: 'hex_shield',
    label: '鐵壁六角盾甲',
    backLayer: false,
    frontLayer: true,
  },
  navigator: {
    branch: 'navigator',
    id: 'quantum_drones',
    label: '量子浮游子機',
    backLayer: true,
    frontLayer: true,
  },
};

export function getTalentArmamentSpec(branch) {
  return TALENT_ARMAMENT_SPECS[branch] || null;
}

function traceHexagon(ctx, cx, cy, r) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i - Math.PI / 6;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawQuantumDrone(ctx, dx, dy, r) {
  // Cel-shaded violet-cyan diamond-chevron quantum bit
  ctx.fillStyle = '#a855f7';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(dx + r * 1.25, dy);
  ctx.lineTo(dx, dy - r * 0.85);
  ctx.lineTo(dx - r * 1.15, dy);
  ctx.lineTo(dx, dy + r * 0.85);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Bright cyan quantum core
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.arc(dx + r * 0.1, dy, r * 0.42, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f0f9ff';
  ctx.beginPath();
  ctx.arc(dx + r * 0.15, dy - r * 0.1, r * 0.18, 0, Math.PI * 2);
  ctx.fill();
}

export function drawTalentArmamentBack(ctx, branch, opts) {
  if (!branch || branch === 'default') return;
  const { centerY, drawSize, time = 0, uid = 0 } = opts;

  if (branch === 'assault') {
    // Blazing Energy Wings (烈焰翼) behind the mecha's back
    const flap = Math.sin(time * 9 + uid) * drawSize * 0.045;
    const bx = -drawSize * 0.14;
    const by = centerY - drawSize * 0.05;

    // Far-side upper wing tip peeking out for 3/4 depth
    ctx.fillStyle = '#dc2626';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(drawSize * 0.06, by - drawSize * 0.1);
    ctx.lineTo(drawSize * 0.28, by - drawSize * 0.36 - flap * 0.6);
    ctx.lineTo(drawSize * 0.19, by - drawSize * 0.12 - flap * 0.3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Primary upper swept flame-blade wing
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.moveTo(bx + drawSize * 0.06, by - drawSize * 0.04);
    ctx.lineTo(bx - drawSize * 0.42, by - drawSize * 0.34 - flap);
    ctx.lineTo(bx - drawSize * 0.24, by - drawSize * 0.06 - flap * 0.5);
    ctx.lineTo(bx - drawSize * 0.36, by + drawSize * 0.1 + flap * 0.4);
    ctx.lineTo(bx + drawSize * 0.02, by + drawSize * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Mid-layer blazing orange feather
    ctx.fillStyle = '#fb923c';
    ctx.beginPath();
    ctx.moveTo(bx + drawSize * 0.02, by - drawSize * 0.02);
    ctx.lineTo(bx - drawSize * 0.32, by - drawSize * 0.25 - flap * 0.85);
    ctx.lineTo(bx - drawSize * 0.18, by - drawSize * 0.03 - flap * 0.4);
    ctx.lineTo(bx - drawSize * 0.25, by + drawSize * 0.06 + flap * 0.3);
    ctx.lineTo(bx, by + drawSize * 0.07);
    ctx.closePath();
    ctx.fill();

    // Hot gold inner energy vein
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.moveTo(bx - drawSize * 0.01, by);
    ctx.lineTo(bx - drawSize * 0.22, by - drawSize * 0.16 - flap * 0.7);
    ctx.lineTo(bx - drawSize * 0.12, by + drawSize * 0.01);
    ctx.closePath();
    ctx.fill();
    return;
  }

  if (branch === 'navigator') {
    // Subtle tilted quantum orbit track behind mecha
    const rx = drawSize * 0.48;
    const ry = drawSize * 0.18;
    const oy = centerY - drawSize * 0.06;

    ctx.strokeStyle = 'rgba(168, 85, 247, 0.32)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(0, oy, rx, ry, -0.18, Math.PI, Math.PI * 2);
    ctx.stroke();

    // Back-half orbiting quantum drones (sin(ang) < 0)
    const droneR = Math.max(4, drawSize * 0.062);
    for (let i = 0; i < 2; i++) {
      const ang = time * 2.8 + uid * 1.3 + i * Math.PI;
      const sinA = Math.sin(ang);
      if (sinA < 0) {
        const cosA = Math.cos(ang);
        const dx = cosA * rx;
        const dy = oy + sinA * ry - cosA * drawSize * 0.06;
        drawQuantumDrone(ctx, dx, dy, droneR * 0.88);
      }
    }
  }
}

export function drawTalentArmamentFront(ctx, branch, opts) {
  if (!branch || branch === 'default') return;
  const { centerY, drawSize, time = 0, uid = 0 } = opts;

  if (branch === 'ironwall') {
    // Ironwall Hexagonal Shield Armor (鐵壁六角盾甲) hovering forward-right
    const pulse = 0.78 + 0.22 * Math.sin(time * 4.2 + uid);
    const bx = drawSize * 0.34;
    const by = centerY + drawSize * 0.04;
    const hr = Math.max(7.5, drawSize * 0.112);

    ctx.fillStyle = 'rgba(59, 130, 246, 0.26)';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.6;

    // Upper & lower flanking mini-hex cells
    const flankX = bx - hr * 1.12;
    const flankOffY = hr * 0.92;
    const flankR = hr * 0.68;

    traceHexagon(ctx, flankX, by - flankOffY, flankR);
    ctx.fill();
    ctx.stroke();

    traceHexagon(ctx, flankX, by + flankOffY, flankR);
    ctx.fill();
    ctx.stroke();

    // Primary forward hex buckler
    ctx.fillStyle = 'rgba(37, 99, 235, 0.32)';
    ctx.strokeStyle = '#60a5fa';
    ctx.lineWidth = 2.0;
    traceHexagon(ctx, bx, by, hr);
    ctx.fill();
    ctx.stroke();

    // Crisp specular front-edge highlight + pulsing energy core
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(bx + hr * 0.45, by - hr * 0.76);
    ctx.lineTo(bx + hr * 0.88, by);
    ctx.lineTo(bx + hr * 0.45, by + hr * 0.76);
    ctx.stroke();

    const prevAlpha = ctx.globalAlpha;
    ctx.globalAlpha = prevAlpha * pulse;
    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.arc(bx, by, hr * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = prevAlpha;
    return;
  }

  if (branch === 'navigator') {
    // Front-half orbiting quantum drones (sin(ang) >= 0)
    const rx = drawSize * 0.48;
    const ry = drawSize * 0.18;
    const oy = centerY - drawSize * 0.06;
    const droneR = Math.max(4.5, drawSize * 0.068);

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.ellipse(0, oy, rx, ry, -0.18, 0, Math.PI);
    ctx.stroke();

    for (let i = 0; i < 2; i++) {
      const ang = time * 2.8 + uid * 1.3 + i * Math.PI;
      const sinA = Math.sin(ang);
      if (sinA >= 0) {
        const cosA = Math.cos(ang);
        const dx = cosA * rx;
        const dy = oy + sinA * ry - cosA * drawSize * 0.06;
        drawQuantumDrone(ctx, dx, dy, droneR);
      }
    }
  }
}
