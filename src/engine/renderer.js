// HiDPI Canvas 2D Renderer (v2) with 2D Cel-Shaded WebP Sprites,
// 1/5/10 Evolution Auras & Wings, Base Visual Evolution, KB Bounce Arcs,
// Boss Red-Ring QTE Shield, and Parachute Airdrop Supply Crate.

import { preloadAllSprites, getSprite } from './sprites.js';

const STAGE_THEMES = {
  meadow: { skyTop: '#38bdf8', skyBot: '#e0f2fe', hill: '#86efac', ground: '#4ade80', lane: '#dcfce7', border: '#22c55e' },
  canyon: { skyTop: '#fb923c', skyBot: '#fef3c7', hill: '#fdba74', ground: '#f59e0b', lane: '#ffedd5', border: '#ea580c' },
  skybridge: { skyTop: '#6366f1', skyBot: '#dbeafe', hill: '#93c5fd', ground: '#64748b', lane: '#e2e8f0', border: '#3b82f6' },
  port: { skyTop: '#0284c7', skyBot: '#bae6fd', hill: '#94a3b8', ground: '#475569', lane: '#cbd5e1', border: '#0ea5e9' },
  fortress: { skyTop: '#312e81', skyBot: '#7c3aed', hill: '#4c1d95', ground: '#334155', lane: '#475569', border: '#f43f5e' },
};

export class BattleRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 960;
    this.height = 310;
    this.groundY = 258;
    this.airY = 128;
    preloadAllSprites();
  }

  resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(640, Math.floor(rect.width));
    const h = Math.max(240, Math.min(340, Math.floor(rect.height || 300)));
    if (this.canvas.width !== w * dpr || this.canvas.height !== h * dpr) {
      this.canvas.width = w * dpr;
      this.canvas.height = h * dpr;
    }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.width = w;
    this.height = h;
    this.groundY = h - 46;
    this.airY = Math.max(92, h * 0.41);
  }

  render(state) {
    this.resize();
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    const theme = STAGE_THEMES[state.stage.theme] || STAGE_THEMES.meadow;

    ctx.save();
    if (state.shakeTimer > 0) {
      const mag = state.shakeIntensity * (state.shakeTimer / 0.35);
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    // 1. Sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, this.groundY);
    sky.addColorStop(0, theme.skyTop);
    sky.addColorStop(1, theme.skyBot);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    this.drawBackdropDecor(ctx, W, state.time, state.stage.theme);

    // Distant rolling hills
    ctx.fillStyle = theme.hill;
    ctx.beginPath();
    ctx.moveTo(0, this.groundY);
    for (let x = 0; x <= W; x += 60) {
      const y = this.groundY - 26 - Math.sin(x * 0.014 + 1) * 18;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, this.groundY);
    ctx.closePath();
    ctx.fill();

    // 2. Ground lane
    ctx.fillStyle = theme.lane;
    ctx.fillRect(0, this.groundY - 12, W, H - this.groundY + 12);
    ctx.fillStyle = theme.border;
    ctx.fillRect(0, this.groundY - 14, W, 4);

    ctx.strokeStyle = 'rgba(15,23,42,0.08)';
    ctx.lineWidth = 2;
    for (let x = 120; x < W - 120; x += 90) {
      ctx.beginPath();
      ctx.moveTo(x, this.groundY - 8);
      ctx.lineTo(x - 12, H);
      ctx.stroke();
    }

    const toX = (wx) => 76 + (wx / 1000) * (W - 152);

    // 3. Bases
    this.drawPlayerBase(ctx, toX(0), this.groundY, state);
    this.drawEnemyBase(ctx, toX(1000), this.groundY, state);

    // 4. Units
    const allUnits = [
      ...state.allies.map((u) => ({ ...u, side: 'ally' })),
      ...state.enemies.map((u) => ({ ...u, side: 'enemy' })),
    ];
    for (const u of allUnits) {
      const sx = toX(u.x);
      const sy = (u.flying ? this.airY : this.groundY) + (u.yJitter || 0);
      if (u.side === 'ally') {
        this.drawQMecha(ctx, sx, sy, u, state.time, state.redOverdriveTimer > 0);
      } else {
        this.drawEnemy(ctx, sx, sy, u, state.time, state.bossInterrupt);
      }
    }

    // 5. Falling Airdrop Supply Crate
    if (state.airdrop) {
      this.drawAirdrop(ctx, toX(state.airdrop.x), state.airdrop.y, state.airdrop.sway);
    }

    // 6. Projectiles & Laser Beams
    for (const p of state.projectiles) {
      this.drawProjectile(ctx, toX(p.x), p.y, p);
    }
    for (const b of state.beams) {
      this.drawBeam(ctx, toX(b.x1), b.y1, toX(b.x2), b.y2, b);
    }

    // 7. Particles (single save/restore outside hot loop)
    if (state.particles.length > 0) {
      ctx.save();
      for (const pt of state.particles) {
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(toX(pt.x), pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 8. Floating Combat Texts (single save/restore outside hot loop)
    if (state.floatingTexts.length > 0) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 3.5;
      for (const ft of state.floatingTexts) {
        ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
        ctx.font = `900 ${ft.size || 15}px "Noto Sans TC", sans-serif`;
        ctx.strokeText(ft.text, toX(ft.x), ft.y);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, toX(ft.x), ft.y);
      }
      ctx.restore();
    }

    // 9. Boss Red-Ring QTE Banner
    if (state.bossInterrupt && state.bossInterrupt.active) {
      this.drawBossInterruptBanner(ctx, W, state.bossInterrupt);
    }

    // 10. Red Overdrive Banner indicator
    if (state.redOverdriveTimer > 0) {
      ctx.save();
      ctx.fillStyle = 'rgba(239, 68, 68, 0.9)';
      this.roundRect(ctx, W / 2 - 86, 8, 172, 26, 13);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = '800 13px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🔥 連擊加速中！', W / 2, 26);
      ctx.restore();
    }

    ctx.restore();
  }

  drawBackdropDecor(ctx, W, time, theme) {
    if (theme === 'fortress') {
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      for (let i = 0; i < 24; i++) {
        const x = (i * 97) % W;
        const y = 18 + ((i * 53) % 110);
        const r = 1 + (i % 2);
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    for (let i = 0; i < 4; i++) {
      const cx = ((i * 270 + time * (8 + i * 3)) % (W + 140)) - 70;
      const cy = 34 + (i % 2) * 28;
      ctx.beginPath();
      ctx.arc(cx, cy, 18, 0, Math.PI * 2);
      ctx.arc(cx + 18, cy - 6, 22, 0, Math.PI * 2);
      ctx.arc(cx + 38, cy, 16, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawPlayerBase(ctx, x, gy, state) {
    ctx.save();
    ctx.translate(x, gy);

    const evo = state.baseEvoStage || 0;
    const sprite = getSprite('base:player');
    const size = 126 + evo * 8;

    // Base evolution glow aura (Lv.5+ cyan shield, Lv.10+ golden fortress crown)
    if (evo >= 1) {
      ctx.save();
      const grad = ctx.createRadialGradient(-10, -56, 12, -10, -56, 74);
      grad.addColorStop(0, evo >= 2 ? 'rgba(250, 204, 21, 0.34)' : 'rgba(56, 189, 248, 0.28)');
      grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(-10, -56, 74, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (sprite) {
      ctx.drawImage(sprite, -size * 0.56, -size + 8, size, size);
    } else {
      ctx.fillStyle = '#3b82f6';
      this.roundRect(ctx, -44, -104, 66, 104, 12);
      ctx.fill();
    }

    // Wallet-level energy rings around tower
    if (state.walletLevel >= 2) {
      ctx.strokeStyle = state.walletLevel >= 5 ? '#facc15' : '#38bdf8';
      ctx.lineWidth = 2.5;
      ctx.globalAlpha = 0.65 + Math.sin(state.time * 5) * 0.25;
      ctx.beginPath();
      ctx.ellipse(-18, -68, 22, 6, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Roof-mounted selectable Base Turret
    const turret = state.turretDef;
    const ready = state.cannonCharge >= turret.chargeTime;
    ctx.fillStyle = turret.color;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(-14, -112 - evo * 4, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    this.roundRect(ctx, -6, -119 - evo * 4, 28, 12, 5);
    ctx.fill();
    ctx.stroke();

    if (ready) {
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(-14, -112 - evo * 4, 20 + Math.sin(state.time * 9) * 3, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Lv.10 Fortress golden apex star
    if (evo >= 2) {
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(-14, -134, 5 + Math.sin(state.time * 6) * 1.2, 0, Math.PI * 2);
      ctx.fill();
    }

    this.drawHpBar(ctx, -10, -146, 76, 10, state.playerBaseHp, state.playerBaseMaxHp, '#22c55e');
    ctx.restore();
  }

  drawEnemyBase(ctx, x, gy, state) {
    ctx.save();
    ctx.translate(x, gy);

    const sprite = getSprite('base:enemy');
    const size = 132;
    if (sprite) {
      ctx.drawImage(sprite, -size * 0.44, -size + 8, size, size);
    } else {
      ctx.fillStyle = '#334155';
      this.roundRect(ctx, -22, -116, 68, 116, 14);
      ctx.fill();
    }

    this.drawHpBar(ctx, 10, -138, 76, 10, state.enemyBaseHp, state.enemyBaseMaxHp, '#ef4444');
    ctx.restore();
  }

  drawQMecha(ctx, x, y, u, time, globalOverdrive) {
    ctx.save();
    const kbZ = u.kbZ || 0;
    const kbRot = u.kbRot || 0;
    const evo = u.evoStage || 0;
    const evoScale = evo >= 2 ? 1.14 : evo >= 1 ? 1.06 : 1.0;
    const s = (u.scale || 1) * evoScale;

    // Ground contact shadow (shrinks while airborne during KB)
    const shadowScale = Math.max(0.35, 1 - kbZ / 70);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
    ctx.beginPath();
    ctx.ellipse(x, y + 2, 22 * s * shadowScale, 6 * s * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    const bob = kbZ > 0 ? 0 : Math.sin(time * 9 + u.uid) * 2.5;
    const attackKick = u.attackAnim > 0 ? Math.sin(u.attackAnim * Math.PI) * 8 : 0;
    ctx.translate(x + attackKick, y + bob - kbZ);
    if (kbRot) ctx.rotate(kbRot);

    // Overdrive / Red Awakening Aura
    if (u.overdriveTimer > 0 || globalOverdrive) {
      ctx.save();
      ctx.fillStyle = u.overdriveTimer > 0 ? 'rgba(250, 204, 21, 0.36)' : 'rgba(239, 68, 68, 0.3)';
      ctx.beginPath();
      ctx.arc(0, -30 * s, 34 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Lv.5 Evolution: Radiant energy ring behind mecha
    if (evo >= 1) {
      ctx.save();
      ctx.strokeStyle = evo >= 2 ? '#facc15' : '#38bdf8';
      ctx.lineWidth = evo >= 2 ? 3 : 2;
      ctx.globalAlpha = 0.65 + Math.sin(time * 6 + u.uid) * 0.2;
      ctx.beginPath();
      ctx.arc(0, -32 * s, 28 * s, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Lv.10 Evolution: Radiant golden/aurora light wings!
    if (evo >= 2) {
      ctx.save();
      const flap = Math.sin(time * 7 + u.uid) * 0.12;
      ctx.translate(-8 * s, -34 * s);
      ctx.rotate(flap);
      const wg = ctx.createLinearGradient(-34 * s, -28 * s, 0, 12 * s);
      wg.addColorStop(0, 'rgba(250, 204, 21, 0.9)');
      wg.addColorStop(0.5, 'rgba(56, 189, 248, 0.75)');
      wg.addColorStop(1, 'rgba(168, 85, 247, 0.5)');
      ctx.fillStyle = wg;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-34 * s, -26 * s);
      ctx.lineTo(-22 * s, -4 * s);
      ctx.lineTo(-32 * s, 10 * s);
      ctx.lineTo(0, 8 * s);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Draw 2D Cel-Shaded Sprite
    const sprite = getSprite(`ally:${u.typeId}`);
    const drawSize = 68 * s;
    if (sprite) {
      ctx.drawImage(sprite, -drawSize / 2, -drawSize + 6, drawSize, drawSize);
    } else {
      ctx.fillStyle = u.color;
      this.roundRect(ctx, -18 * s, -42 * s, 36 * s, 42 * s, 10);
      ctx.fill();
    }

    // Lv.10 Golden Star Crest above head
    if (evo >= 2) {
      ctx.fillStyle = '#fde047';
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, -drawSize + 4, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // HP Bar if damaged
    if (u.hp < u.maxHp) {
      this.drawHpBar(ctx, 0, -drawSize - 6, 36, 5, u.hp, u.maxHp, '#22c55e');
    }

    ctx.restore();
  }

  drawEnemy(ctx, x, y, e, time, bossInterrupt) {
    ctx.save();
    const kbZ = e.kbZ || 0;
    const kbRot = e.kbRot || 0;
    const s = e.scale || 1;

    // Ground shadow
    if (!e.flying) {
      const shadowScale = Math.max(0.35, 1 - kbZ / 70);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.beginPath();
      ctx.ellipse(x, y + 2, 24 * s * shadowScale, 6.5 * s * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    const bob = kbZ > 0 ? 0 : (e.flying ? Math.sin(time * 6 + e.uid) * 6 : Math.sin(time * 8 + e.uid) * 2.2);
    const kick = e.attackAnim > 0 ? -Math.sin(e.attackAnim * Math.PI) * 7 : 0;
    ctx.translate(x + kick, y + bob - kbZ);
    if (kbRot) ctx.rotate(kbRot);

    const drawSize = 68 * s;

    // Boss Red-Ring QTE Shield Dome!
    if (e.isBoss && e.charging && bossInterrupt && bossInterrupt.active && bossInterrupt.bossUid === e.uid) {
      const ratio = Math.max(0, bossInterrupt.timer / bossInterrupt.maxTimer);
      const pulseR = (42 + Math.sin(time * 14) * 5) * Math.min(1.4, s);
      ctx.save();
      // Pulsing crimson shield fill
      ctx.fillStyle = 'rgba(239, 68, 68, 0.24)';
      ctx.beginPath();
      ctx.arc(0, -drawSize * 0.48, pulseR, 0, Math.PI * 2);
      ctx.fill();
      // Outer warning red ring
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, -drawSize * 0.48, pulseR, 0, Math.PI * 2);
      ctx.stroke();
      // Countdown golden progress arc
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(0, -drawSize * 0.48, pulseR + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
      ctx.stroke();
      ctx.restore();
    }

    // Draw 2D Cel-Shaded Enemy Beast Sprite
    const sprite = getSprite(`enemy:${e.typeId}`);
    if (sprite) {
      ctx.drawImage(sprite, -drawSize / 2, -drawSize + (e.flying ? drawSize * 0.35 : 6), drawSize, drawSize);
    } else {
      ctx.fillStyle = e.color;
      this.roundRect(ctx, -18 * s, -42 * s, 36 * s, 42 * s, 10);
      ctx.fill();
    }

    // Freeze Ice Block or Slow Ring overlay
    if (e.freezeTimer > 0) {
      ctx.fillStyle = 'rgba(34, 211, 238, 0.42)';
      ctx.strokeStyle = '#67e8f9';
      ctx.lineWidth = 2.5;
      this.roundRect(ctx, -drawSize * 0.42, -drawSize * 0.88, drawSize * 0.84, drawSize * 0.88, 10);
      ctx.fill();
      ctx.stroke();
    } else if (e.slowTimer > 0) {
      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, -drawSize * 0.42, drawSize * 0.4, 0, Math.PI * 2);
      ctx.stroke();
    }

    // HP Bar
    if (e.hp < e.maxHp || e.isBoss) {
      const bw = e.isBoss ? 68 : 34;
      const by = -drawSize - 6;
      this.drawHpBar(ctx, 0, by, bw, e.isBoss ? 7 : 5, e.hp, e.maxHp, '#ef4444');
    }

    ctx.restore();
  }

  drawAirdrop(ctx, x, y, sway) {
    ctx.save();
    ctx.translate(x + Math.sin(sway) * 10, y);
    ctx.rotate(Math.sin(sway) * 0.12);

    // Parachute canopy
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, -28, 22, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Parachute cords
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-18, -28);
    ctx.lineTo(-10, -6);
    ctx.moveTo(18, -28);
    ctx.lineTo(10, -6);
    ctx.stroke();

    // Glowing Supply Crate
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.5;
    this.roundRect(ctx, -14, -8, 28, 24, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = '900 13px "Noto Sans TC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('⚡', 0, 9);

    ctx.restore();
  }

  drawProjectile(ctx, x, y, p) {
    const r = p.radius || 5;
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(x, y, r * 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawBeam(ctx, x1, y1, x2, y2, b) {
    const alpha = Math.max(0, b.life / b.maxLife);
    const w = b.width || 6;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    // Outer translucent glow pass (no shadowBlur)
    ctx.globalAlpha = alpha * 0.32;
    ctx.strokeStyle = b.color;
    ctx.lineWidth = w * 2.1;
    ctx.stroke();
    // Main beam pass
    ctx.globalAlpha = alpha;
    ctx.lineWidth = w;
    ctx.stroke();
    // Inner white core
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(2, w * 0.4);
    ctx.stroke();
    ctx.restore();
  }

  drawBossInterruptBanner(ctx, W, bi) {
    ctx.save();
    const boxW = Math.min(400, W - 40);
    const bx = W / 2 - boxW / 2;
    const by = 12;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 3.5;
    this.roundRect(ctx, bx, by, boxW, 66, 14);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#fde047';
    ctx.font = '900 13px "Noto Sans TC", sans-serif';
    ctx.fillText(`💥 破盾！${Math.ceil(bi.timer)}秒`, W / 2, by + 20);

    const p = bi.prompt;
    const total = p.keys.length;
    const keySpacing = 36;
    const startX = W / 2 - ((total - 1) * keySpacing) / 2;
    p.keys.forEach((k, idx) => {
      const kx = startX + idx * keySpacing;
      const done = idx < p.progress;
      const current = idx === p.progress;
      ctx.fillStyle = done ? '#22c55e' : current ? '#facc15' : '#334155';
      this.roundRect(ctx, kx - 14, by + 28, 28, 28, 7);
      ctx.fill();
      ctx.fillStyle = done || current ? '#0f172a' : '#f8fafc';
      ctx.font = '900 16px "Noto Sans TC", sans-serif';
      ctx.fillText(k.label, kx, by + 48);
    });
    ctx.restore();
  }

  drawHpBar(ctx, cx, y, w, h, hp, maxHp, color) {
    const ratio = Math.max(0, Math.min(1, hp / maxHp));
    ctx.fillStyle = 'rgba(15,23,42,0.75)';
    this.roundRect(ctx, cx - w / 2, y, w, h, h / 2);
    ctx.fill();
    ctx.fillStyle = color;
    if (ratio > 0) {
      this.roundRect(ctx, cx - w / 2 + 1, y + 1, Math.max(2, (w - 2) * ratio), h - 2, (h - 2) / 2);
      ctx.fill();
    }
  }

  roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}
