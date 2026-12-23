// Crisp HiDPI Canvas 2D Renderer for Rounded Q-Version Chibi Mecha Tug-of-War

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
    this.groundY = h - 48;
    this.airY = Math.max(92, h * 0.42);
  }

  render(state) {
    this.resize();
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    const theme = STAGE_THEMES[state.stage.theme] || STAGE_THEMES.meadow;

    ctx.save();
    // Screen shake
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

    // Decorative clouds / stars
    this.drawBackdropDecor(ctx, W, state.time, state.stage.theme);

    // Distant rolling hills / skyline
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

    // Subtle distance markers
    ctx.strokeStyle = 'rgba(15,23,42,0.08)';
    ctx.lineWidth = 2;
    for (let x = 120; x < W - 120; x += 90) {
      ctx.beginPath();
      ctx.moveTo(x, this.groundY - 8);
      ctx.lineTo(x - 12, H);
      ctx.stroke();
    }

    // Map world X [0..1000] -> screen X [72 .. W - 72]
    const toX = (wx) => 72 + (wx / 1000) * (W - 144);

    // 3. Bases (Left = Player Fortress, Right = Enemy Base)
    this.drawPlayerBase(ctx, toX(0), this.groundY, state);
    this.drawEnemyBase(ctx, toX(1000), this.groundY, state);

    // 4. Units (sorted slightly by yOffset for depth)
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
        this.drawEnemy(ctx, sx, sy, u, state.time);
      }
    }

    // 5. Projectiles & Laser Beams
    for (const p of state.projectiles) {
      this.drawProjectile(ctx, toX(p.x), p.y, p);
    }
    for (const b of state.beams) {
      this.drawBeam(ctx, toX(b.x1), b.y1, toX(b.x2), b.y2, b);
    }

    // 6. Particles
    for (const pt of state.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(toX(pt.x), pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 7. Floating Combat Texts
    ctx.textAlign = 'center';
    for (const ft of state.floatingTexts) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
      ctx.font = `900 ${ft.size || 15}px "Noto Sans TC", sans-serif`;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 3.5;
      ctx.strokeText(ft.text, toX(ft.x), ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, toX(ft.x), ft.y);
      ctx.restore();
    }

    // 8. Boss Golden Interrupt Banner (if active!)
    if (state.bossInterrupt && state.bossInterrupt.active) {
      this.drawBossInterruptBanner(ctx, W, state.bossInterrupt);
    }

    // 9. Red Overdrive Banner indicator
    if (state.redOverdriveTimer > 0) {
      ctx.save();
      ctx.fillStyle = 'rgba(239, 68, 68, 0.9)';
      this.roundRect(ctx, W / 2 - 105, 8, 210, 26, 13);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = '800 13px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`🔥 連擊紅光覺醒！攻速 +30%`, W / 2, 26);
      ctx.restore();
    }

    ctx.restore();
  }

  drawBackdropDecor(ctx, W, time, theme) {
    if (theme === 'fortress') {
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      for (let i = 0; i < 24; i++) {
        const x = ((i * 97) % W);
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
    // Main fortress body (rounded futuristic blue-white base)
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 3;
    this.roundRect(ctx, -46, -108, 68, 108, 14);
    ctx.fill();
    ctx.stroke();

    // Blue armor stripe
    ctx.fillStyle = '#3b82f6';
    this.roundRect(ctx, -42, -96, 60, 26, 8);
    ctx.fill();

    // Hangar gate
    ctx.fillStyle = '#1e293b';
    this.roundRect(ctx, -18, -50, 36, 50, 8);
    ctx.fill();
    ctx.fillStyle = '#38bdf8';
    ctx.globalAlpha = 0.45 + Math.sin(state.time * 4) * 0.2;
    this.roundRect(ctx, -12, -44, 24, 42, 6);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Roof-mounted selectable Base Turret
    const turret = state.turretDef;
    const ready = state.cannonCharge >= turret.chargeTime;
    ctx.fillStyle = turret.color;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(-12, -112, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Cannon barrel
    this.roundRect(ctx, -4, -120, 30, 14, 5);
    ctx.fill();
    ctx.stroke();
    if (ready) {
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(-12, -112, 22 + Math.sin(state.time * 9) * 3, 0, Math.PI * 2);
      ctx.stroke();
    }

    // HP Bar above player base
    this.drawHpBar(ctx, -12, -142, 74, 10, state.playerBaseHp, state.playerBaseMaxHp, '#22c55e');
    ctx.restore();
  }

  drawEnemyBase(ctx, x, gy, state) {
    ctx.save();
    ctx.translate(x, gy);
    // Menacing rounded enemy fortress
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    this.roundRect(ctx, -22, -116, 68, 116, 14);
    ctx.fill();
    ctx.stroke();

    // Crimson visor/stripe
    ctx.fillStyle = '#ef4444';
    this.roundRect(ctx, -18, -96, 58, 22, 6);
    ctx.fill();
    // Glowing eye
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(0, -85, 6, 0, Math.PI * 2);
    ctx.fill();

    // Enemy spawn gate
    ctx.fillStyle = '#0f172a';
    this.roundRect(ctx, -18, -52, 34, 52, 8);
    ctx.fill();

    // HP Bar above enemy base
    this.drawHpBar(ctx, 12, -134, 74, 10, state.enemyBaseHp, state.enemyBaseMaxHp, '#ef4444');
    ctx.restore();
  }

  drawQMecha(ctx, x, y, u, time, globalOverdrive) {
    ctx.save();
    const bob = Math.sin(time * 8 + u.uid) * 2.5;
    const attackKick = u.attackAnim > 0 ? Math.sin(u.attackAnim * Math.PI) * 7 : 0;
    ctx.translate(x + attackKick, y + bob);
    const s = u.scale || 1;
    ctx.scale(s, s);

    const evo = u.evoStage || 0; // 0 = Lv.1, 1 = Lv.5, 2 = Lv.10

    // Aura if Overdrive or Red Awakening
    if (u.overdriveTimer > 0 || globalOverdrive) {
      ctx.save();
      ctx.fillStyle = u.overdriveTimer > 0 ? 'rgba(250, 204, 21, 0.35)' : 'rgba(239, 68, 68, 0.28)';
      ctx.beginPath();
      ctx.arc(0, -24, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Ace Mecha Rainbow Beam Wings!
    if (u.typeId === 'ace') {
      ctx.save();
      const wingFlap = Math.sin(time * 6) * 0.1;
      ctx.rotate(wingFlap);
      const wingGrad = ctx.createLinearGradient(-46, -54, -6, -18);
      wingGrad.addColorStop(0, evo >= 2 ? '#f43f5e' : '#38bdf8');
      wingGrad.addColorStop(0.5, '#a855f7');
      wingGrad.addColorStop(1, '#38bdf8');
      ctx.fillStyle = wingGrad;
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-8, -26);
      ctx.lineTo(-42, -52);
      ctx.lineTo(-34, -22);
      ctx.lineTo(-46, -12);
      ctx.lineTo(-10, -14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Little stubby chibi feet
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.2;
    const step = Math.sin(time * 10 + u.uid) * 3;
    this.roundRect(ctx, -12 + step, -10, 10, 10, 4);
    ctx.fill();
    ctx.stroke();
    this.roundRect(ctx, 2 - step, -10, 10, 10, 4);
    ctx.fill();
    ctx.stroke();

    // Rounded Chibi Body
    ctx.fillStyle = u.color;
    this.roundRect(ctx, -15, -28, 30, 22, 10);
    ctx.fill();
    ctx.stroke();

    // Chest Core Jewel
    ctx.fillStyle = evo >= 2 ? '#fde047' : '#e0f2fe';
    ctx.beginPath();
    ctx.arc(4, -18, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Big Cute Rounded Chibi Helmet Head
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(0, -37, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Helmet Top Crest
    ctx.fillStyle = u.color;
    this.roundRect(ctx, -8, -53, 16, 7, 3);
    ctx.fill();
    ctx.stroke();

    // Friendly Glowing Visor Eyes
    ctx.fillStyle = '#0f172a';
    this.roundRect(ctx, -6, -42, 18, 9, 4);
    ctx.fill();
    ctx.fillStyle = u.accent;
    ctx.beginPath();
    ctx.arc(0, -37.5, 2.6, 0, Math.PI * 2);
    ctx.arc(8, -37.5, 2.6, 0, Math.PI * 2);
    ctx.fill();

    // V-Fin Antenna (Lv.5+ or Ace!)
    if (evo >= 1 || u.typeId === 'ace') {
      ctx.strokeStyle = evo >= 2 ? '#facc15' : '#f59e0b';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(2, -48);
      ctx.lineTo(-10, -58);
      ctx.moveTo(2, -48);
      ctx.lineTo(14, -58);
      ctx.stroke();
    }

    // Unit-specific Weapon / Silhouette
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.2;
    if (u.typeId === 'shield') {
      // Front Shield
      ctx.fillStyle = evo >= 2 ? '#facc15' : '#38bdf8';
      this.roundRect(ctx, 10, -34, 11, 28, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.fillRect(14, -26, 3, 12);
    } else if (u.typeId === 'beam') {
      // Beam Rifle (Dual at Lv.10)
      ctx.fillStyle = '#334155';
      this.roundRect(ctx, 10, -24, 18, 7, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#bef264';
      ctx.fillRect(25, -23, 5, 5);
      if (evo >= 2) {
        ctx.fillStyle = '#334155';
        this.roundRect(ctx, 6, -15, 18, 6, 3);
        ctx.fill();
        ctx.stroke();
      }
    } else if (u.typeId === 'missile') {
      // Twin Shoulder Missile Pods
      ctx.fillStyle = '#ea580c';
      this.roundRect(ctx, -18, -42, 13, 14, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(-11, -35, 3, 0, Math.PI * 2);
      ctx.fill();
    } else if (u.typeId === 'saber') {
      // Glowing Energy Saber
      ctx.save();
      ctx.translate(12, -20);
      ctx.rotate(u.attackAnim > 0 ? 0.9 : -0.45);
      ctx.fillStyle = '#f43f5e';
      ctx.shadowColor = '#f43f5e';
      ctx.shadowBlur = 8;
      this.roundRect(ctx, 0, -24, 6, 24, 3);
      ctx.fill();
      ctx.restore();
    } else if (u.typeId === 'funnel') {
      // Orbiting Glowing Funnel Orbs!
      const orbCount = evo >= 2 ? 3 : 2;
      for (let i = 0; i < orbCount; i++) {
        const ang = time * 4 + (i * Math.PI * 2) / orbCount;
        const ox = Math.cos(ang) * 22;
        const oy = -34 + Math.sin(ang) * 10;
        ctx.fillStyle = '#67e8f9';
        ctx.beginPath();
        ctx.arc(ox, oy, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    } else if (u.typeId === 'ace') {
      // Twin Hi-MAT Beam Cannons
      ctx.fillStyle = '#1d4ed8';
      this.roundRect(ctx, 10, -28, 22, 8, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#facc15';
      ctx.fillRect(28, -26, 6, 4);
    }

    // Small HP bar if damaged
    if (u.hp < u.maxHp) {
      this.drawHpBar(ctx, 0, -64, 32, 5, u.hp, u.maxHp, '#22c55e');
    }

    ctx.restore();
  }

  drawEnemy(ctx, x, y, e, time) {
    ctx.save();
    const bob = e.flying ? Math.sin(time * 5 + e.uid) * 6 : Math.sin(time * 7 + e.uid) * 2;
    const kick = e.attackAnim > 0 ? -Math.sin(e.attackAnim * Math.PI) * 6 : 0;
    ctx.translate(x + kick, y + bob);
    const s = e.scale || 1;
    ctx.scale(s, s);

    // Freeze / Slow visual tint
    const isFrozen = e.freezeTimer > 0;
    const isSlowed = e.slowTimer > 0;

    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.4;

    if (e.typeId === 'ufo') {
      // Hovering UFO Saucer
      ctx.fillStyle = '#a78bfa';
      ctx.beginPath();
      ctx.ellipse(0, -14, 22, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#34d399';
      ctx.beginPath();
      ctx.arc(0, -18, 10, Math.PI, 0);
      ctx.fill();
      ctx.stroke();
    } else if (e.typeId === 'tank') {
      // Heavy Armored Bulldozer
      ctx.fillStyle = e.color;
      this.roundRect(ctx, -20, -34, 40, 26, 8);
      ctx.fill();
      ctx.stroke();
      // Front thick shield
      ctx.fillStyle = '#fb923c';
      this.roundRect(ctx, -25, -32, 8, 24, 3);
      ctx.fill();
      ctx.stroke();
      // Treads
      ctx.fillStyle = '#1e293b';
      this.roundRect(ctx, -22, -10, 44, 10, 5);
      ctx.fill();
    } else if (e.typeId === 'boss') {
      // Giant Steel Titan Boss!
      if (e.charging) {
        ctx.fillStyle = 'rgba(250, 204, 21, 0.35)';
        ctx.beginPath();
        ctx.arc(0, -28, 36 + Math.sin(time * 14) * 5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = e.color;
      this.roundRect(ctx, -22, -46, 44, 38, 12);
      ctx.fill();
      ctx.stroke();
      // Giant Horns
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(-14, -46);
      ctx.lineTo(-24, -62);
      ctx.lineTo(-4, -46);
      ctx.fill();
      ctx.stroke();
      // Menacing Mono-Eye
      ctx.fillStyle = '#0f172a';
      this.roundRect(ctx, -18, -36, 22, 10, 4);
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(-10, -31, 4, 0, Math.PI * 2);
      ctx.fill();
      // Feet
      ctx.fillStyle = '#1e293b';
      this.roundRect(ctx, -18, -10, 14, 10, 4);
      ctx.fill();
      this.roundRect(ctx, 4, -10, 14, 10, 4);
      ctx.fill();
    } else {
      // Cube / Runner / Artillery rounded enemy bot
      ctx.fillStyle = e.color;
      this.roundRect(ctx, -15, -30, 30, 24, 8);
      ctx.fill();
      ctx.stroke();
      // Angry mono-eye
      ctx.fillStyle = '#0f172a';
      this.roundRect(ctx, -13, -24, 16, 8, 3);
      ctx.fill();
      ctx.fillStyle = e.accent;
      ctx.beginPath();
      ctx.arc(-7, -20, 3, 0, Math.PI * 2);
      ctx.fill();
      // Artillery barrel
      if (e.typeId === 'artillery') {
        ctx.fillStyle = '#475569';
        this.roundRect(ctx, -28, -32, 18, 7, 3);
        ctx.fill();
        ctx.stroke();
      }
      // Wheels / feet
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(-8, -5, 5, 0, Math.PI * 2);
      ctx.arc(8, -5, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Freeze Ice Block overlay
    if (isFrozen) {
      ctx.fillStyle = 'rgba(34, 211, 238, 0.45)';
      ctx.strokeStyle = '#67e8f9';
      ctx.lineWidth = 2;
      this.roundRect(ctx, -22, -46, 44, 46, 8);
      ctx.fill();
      ctx.stroke();
    } else if (isSlowed) {
      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, -18, 22, 0, Math.PI * 2);
      ctx.stroke();
    }

    // HP Bar
    if (e.hp < e.maxHp || e.isBoss) {
      const bw = e.isBoss ? 56 : 32;
      const by = e.isBoss ? -70 : -44;
      this.drawHpBar(ctx, 0, by, bw, e.isBoss ? 7 : 5, e.hp, e.maxHp, '#ef4444');
    }

    ctx.restore();
  }

  drawProjectile(ctx, x, y, p) {
    ctx.save();
    ctx.fillStyle = p.color;
    ctx.shadowColor = p.color;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(x, y, p.radius || 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawBeam(ctx, x1, y1, x2, y2, b) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, b.life / b.maxLife);
    ctx.strokeStyle = b.color;
    ctx.lineWidth = b.width || 6;
    ctx.lineCap = 'round';
    ctx.shadowColor = b.color;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(2, (b.width || 6) * 0.4);
    ctx.stroke();
    ctx.restore();
  }

  drawBossInterruptBanner(ctx, W, bi) {
    ctx.save();
    const boxW = Math.min(420, W - 40);
    const bx = W / 2 - boxW / 2;
    const by = 14;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 3.5;
    this.roundRect(ctx, bx, by, boxW, 66, 14);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#fde047';
    ctx.font = '800 13px "Noto Sans TC", sans-serif';
    ctx.fillText(`⚠️ BOSS 蓄力中！快打「金色斷招詞」破盾暈眩！ (${Math.ceil(bi.timer)}秒)`, W / 2, by + 20);

    // Render keys with progress highlight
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
