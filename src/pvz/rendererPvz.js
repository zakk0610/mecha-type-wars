// HiDPI Canvas 2D Multi-Lane PvZ Grid Renderer (v4.0)
// - Cached ResizeObserver sizing (zero per-frame resize/getBoundingClientRect in render())
// - Supports progressive 3x8, 4x8, and 5x8 boards with crisp cel-shaded sprites
// - Rail Command Cannon, Per-Lane Orbital Sweepers, Terrain Bonus Tiles, Prep Wave Previews,
//   Hover/Recommended Placement Guides, Mark Indicators, and Zero-ShadowBlur Hot Loops.

import { preloadAllSprites, getSprite } from '../engine/sprites.js';

const STAGE_THEMES = {
  meadow: {
    bgTop: '#0ea5e9',
    bgBot: '#bae6fd',
    tileA: '#86efac',
    tileB: '#4ade80',
    tileBorder: 'rgba(21, 128, 61, 0.25)',
    gateBg: '#1e3a8a',
    railColor: '#38bdf8',
    rightZone: 'rgba(22, 101, 52, 0.22)',
  },
  canyon: {
    bgTop: '#ea580c',
    bgBot: '#fed7aa',
    tileA: '#fdba74',
    tileB: '#fb923c',
    tileBorder: 'rgba(154, 52, 18, 0.24)',
    gateBg: '#431407',
    railColor: '#facc15',
    rightZone: 'rgba(124, 45, 18, 0.22)',
  },
  skybridge: {
    bgTop: '#4338ca',
    bgBot: '#bfdbfe',
    tileA: '#e2e8f0',
    tileB: '#cbd5e1',
    tileBorder: 'rgba(51, 65, 85, 0.24)',
    gateBg: '#1e1b4b',
    railColor: '#60a5fa',
    rightZone: 'rgba(30, 58, 138, 0.2)',
  },
  port: {
    bgTop: '#0369a1',
    bgBot: '#bae6fd',
    tileA: '#cbd5e1',
    tileB: '#94a3b8',
    tileBorder: 'rgba(15, 23, 42, 0.24)',
    gateBg: '#0f172a',
    railColor: '#38bdf8',
    rightZone: 'rgba(15, 23, 42, 0.24)',
  },
  fortress: {
    bgTop: '#312e81',
    bgBot: '#5b21b6',
    tileA: '#94a3b8',
    tileB: '#64748b',
    tileBorder: 'rgba(15, 23, 42, 0.35)',
    gateBg: '#1e1b4b',
    railColor: '#f43f5e',
    rightZone: 'rgba(88, 28, 135, 0.35)',
  },
};

export class BattleRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 1040;
    this.height = 520;
    this.dpr = 1;
    preloadAllSprites();

    this._onWindowResize = () => this.resize();
    this._ro = null;

    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this._onWindowResize);
      if (typeof ResizeObserver !== 'undefined' && this.canvas.parentElement) {
        this._ro = new ResizeObserver(() => this.resize());
        this._ro.observe(this.canvas.parentElement);
      }
      this.resize();
    }
  }

  destroy() {
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this._onWindowResize);
    }
    if (this._ro) {
      this._ro.disconnect();
      this._ro = null;
    }
  }

  resize() {
    if (!this.canvas?.parentElement) return;
    const parent = this.canvas.parentElement;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(320, Math.floor(parent.clientWidth || 1040));
    const h = Math.max(180, Math.floor(parent.clientHeight || 500));
    const pixelW = Math.round(w * dpr);
    const pixelH = Math.round(h * dpr);
    let resized = false;
    if (this.canvas.width !== pixelW || this.canvas.height !== pixelH) {
      this.canvas.width = pixelW;
      this.canvas.height = pixelH;
      resized = true;
    }
    this.dpr = dpr;
    this.width = w;
    this.height = h;
    if (resized && this._lastState) {
      this.render(this._lastState);
    }
  }

  getBoardMetrics(lanes = 3, cols = 8) {
    const W = this.width;
    const H = this.height;
    const leftPad = Math.max(66, Math.min(98, Math.round(W * 0.085)));
    const rightPad = Math.max(48, Math.min(78, Math.round(W * 0.068)));
    const topPad = Math.max(20, Math.min(34, Math.round(H * 0.06)));
    const bottomPad = 8;

    const boardX = leftPad;
    const boardY = topPad;
    const boardW = Math.max(200, W - leftPad - rightPad);
    const boardH = Math.max(140, H - topPad - bottomPad);
    const cellW = boardW / cols;
    const cellH = boardH / lanes;

    return { W, H, boardX, boardY, boardW, boardH, cellW, cellH, leftPad, rightPad, lanes, cols };
  }

  pointToCell(canvasX, canvasY, lanes, cols) {
    const m = this.getBoardMetrics(lanes, cols);
    const col = Math.floor((canvasX - m.boardX) / m.cellW);
    const lane = Math.floor((canvasY - m.boardY) / m.cellH);
    if (lane < 0 || lane >= lanes || col < 0 || col >= cols) return null;
    return { lane, col };
  }

  render(state) {
    this._lastState = state;
    const ctx = this.ctx;
    const m = this.getBoardMetrics(state.lanes, state.cols);
    const theme = STAGE_THEMES[state.stage.theme] || STAGE_THEMES.meadow;

    const toX = (gx) => m.boardX + gx * m.cellW;
    const toLaneCenterY = (lane) => m.boardY + (lane + 0.5) * m.cellH;
    const toLaneFootY = (lane) => m.boardY + (lane + 0.88) * m.cellH;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.save();
    if (state.shakeTimer > 0) {
      const mag = state.shakeIntensity * (state.shakeTimer / 0.4);
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    // 1. Backdrop sky / top header strip
    const bg = ctx.createLinearGradient(0, 0, 0, m.H);
    bg.addColorStop(0, theme.bgTop);
    bg.addColorStop(1, theme.bgBot);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, m.W, m.H);

    // 2. Left Defense Wall & Right Enemy Spawn Strip
    ctx.fillStyle = theme.gateBg;
    ctx.fillRect(0, m.boardY - 4, m.boardX, m.boardH + 8);
    ctx.fillStyle = theme.rightZone;
    ctx.fillRect(m.boardX + m.boardW, m.boardY, m.rightPad, m.boardH);

    // 3. Multi-Lane PvZ Checkerboard Grid
    this.drawGrid(ctx, m, theme, state);

    // 4. Lane Resonance Flash Overlays
    for (const lf of state.laneFlashes || []) {
      const alpha = Math.max(0, (lf.life / lf.maxLife) * 0.34);
      ctx.fillStyle = lf.color;
      ctx.globalAlpha = alpha;
      ctx.fillRect(m.boardX, m.boardY + lf.lane * m.cellH, m.boardW, m.cellH);
    }
    ctx.globalAlpha = 1;

    // 5. Left Sliding Rail Command Cannon & Per-Lane Orbital Sweepers
    this.drawRailCannon(ctx, m, theme, state, toLaneCenterY(state.railLane));
    this.drawSweepers(ctx, m, state, toX, toLaneCenterY);

    // 6. Placement Guides (Recommended Cell + Hover Ghost Preview)
    this.drawPlacementGuides(ctx, m, state);

    // 7. Prep Phase Incoming Lane Previews on Right Edge
    if (state.phase === 'prep') {
      this.drawPrepLanePreviews(ctx, m, state, toLaneCenterY);
    }

    // 8. Lock Sightline from Rail Command Cannon to Locked Target
    if (state.lockedTarget) {
      const locked = state.getLockedTargetObj();
      if (locked) {
        this.drawLockSightline(
          ctx,
          m.boardX - 18,
          toLaneCenterY(state.railLane),
          toX(locked.x),
          toLaneCenterY(locked.lane),
          state.time
        );
      }
    }

    // 9. Draw Mechas & Enemies Lane-by-Lane (Y-sorted cleanly!)
    const promptDraws = [];
    for (let l = 0; l < state.lanes; l++) {
      // Allies on lane l
      for (let c = 0; c < state.cols; c++) {
        const ally = state.grid[l][c];
        if (ally) {
          this.drawMecha(ctx, m, ally, toX, toLaneFootY, state.time, state.redOverdriveTimer > 0);
        }
      }

      // Enemies on lane l
      const laneEnemies = state.enemies
        .filter((e) => e.hp > 0 && e.lane === l)
        .sort((a, b) => a.x - b.x);
      for (const e of laneEnemies) {
        const isLocked = state.lockedTarget?.kind === 'enemy' && state.lockedTarget.uid === e.uid;
        const badgePos = this.drawEnemy(ctx, m, e, toX, toLaneFootY, toLaneCenterY, state.time, isLocked);
        if (e.prompt) {
          promptDraws.push({
            x: badgePos.x,
            y: badgePos.y,
            prompt: e.prompt,
            isLocked,
            isBossCharging: Boolean(e.isBoss && e.charging),
            chargeSec: e.isBoss && e.charging ? Math.ceil(Math.max(0, e.chargeRemaining)) : 0,
            tagColor: e.isBoss ? '#ef4444' : e.flying ? '#a855f7' : '#38bdf8',
            priority: isLocked ? 3 : e.isBoss ? 2 : 1,
          });
        }
      }
    }

    // 10. Shootable Parachute Airdrop
    if (state.airdrop) {
      const ad = state.airdrop;
      const ax = toX(ad.x) + Math.sin(ad.sway) * 8;
      const ay = toLaneCenterY(ad.lane) + ad.yOffset * m.cellH;
      const isLocked = state.lockedTarget?.kind === 'airdrop' && state.lockedTarget.uid === ad.uid;
      this.drawAirdrop(ctx, ax, ay, ad.chip, isLocked, state.time);
      if (ad.prompt) {
        promptDraws.push({
          x: ax,
          y: ay - 36,
          prompt: ad.prompt,
          isLocked,
          isAirdrop: true,
          chipBadge: `${ad.chip.icon} ${ad.chip.badge}`,
          tagColor: '#facc15',
          priority: isLocked ? 3 : 2,
        });
      }
    }

    // 11. Combat VFX (Shockwaves, Muzzle Flashes, Projectiles, Slashes, Beams, Flying Energy Orbs)
    for (const sw of state.shockwaves || []) {
      this.drawShockwave(ctx, toX(sw.x), toLaneCenterY(sw.lane), sw);
    }
    for (const mf of state.muzzleFlashes || []) {
      this.drawMuzzleFlash(ctx, toX(mf.x), toLaneCenterY(mf.lane), mf);
    }
    for (const p of state.projectiles || []) {
      this.drawProjectile(ctx, p, toX, toLaneCenterY, m.cellH, state.time);
    }
    for (const sl of state.slashes || []) {
      this.drawSlash(ctx, toX(sl.x), toLaneCenterY(sl.lane), sl);
    }
    for (const b of state.beams || []) {
      this.drawBeam(ctx, toX(b.x1), toLaneCenterY(b.lane1), toX(b.x2), toLaneCenterY(b.lane2), b, state.time);
    }
    for (const orb of state.energyOrbs || []) {
      this.drawEnergyOrb(ctx, orb, m, toX, toLaneCenterY);
    }

    // 12. Particles (single save/restore outside hot loop, zero shadowBlur)
    if (state.particles.length > 0) {
      ctx.save();
      for (const pt of state.particles) {
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(toX(pt.x), toLaneCenterY(pt.y), pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 13. Target Word Badges (drawn on top so typing prompts are NEVER obscured)
    promptDraws.sort((a, b) => a.priority - b.priority);
    for (const pd of promptDraws) {
      this.drawTargetPromptBadge(ctx, m.W, m.H, pd);
    }

    // 14. Floating Combat Texts (single save/restore outside hot loop)
    if (state.floatingTexts.length > 0) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 3.5;
      for (const ft of state.floatingTexts) {
        ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
        ctx.font = `900 ${ft.size || 16}px "Noto Sans TC", sans-serif`;
        const fx = toX(ft.x);
        const fy = toLaneCenterY(ft.y);
        ctx.strokeText(ft.text, fx, fy);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, fx, fy);
      }
      ctx.restore();
    }

    // 15. Compact Top Banner (Overheat, Overdrive, or Prep Banner inside top margin)
    if (state.overheatTimer > 0) {
      const sec = Math.max(1, Math.ceil(state.overheatTimer));
      this.drawTopPill(ctx, m.W, `🔥 過熱冷卻 ${sec}秒`, 'rgba(194, 65, 12, 0.94)', '#fff');
    } else if (state.redOverdriveTimer > 0) {
      this.drawTopPill(ctx, m.W, '🔥 連擊加速中！', 'rgba(239, 68, 68, 0.94)', '#fff');
    } else if (state.phase === 'prep') {
      const sec = Math.ceil(Math.max(0, state.prepTimer));
      this.drawTopPill(
        ctx,
        m.W,
        `🛠️ 整備 ${sec} 秒`,
        'rgba(15, 23, 42, 0.88)',
        '#fde047'
      );
    }

    ctx.restore();
  }

  drawTopPill(ctx, W, text, bgColor, fgColor) {
    ctx.save();
    ctx.font = '800 13px "Noto Sans TC", sans-serif';
    const w = Math.max(170, ctx.measureText(text).width + 28);
    ctx.fillStyle = bgColor;
    this.roundRect(ctx, W / 2 - w / 2, 4, w, 22, 11);
    ctx.fill();
    ctx.fillStyle = fgColor;
    ctx.textAlign = 'center';
    ctx.fillText(text, W / 2, 19);
    ctx.restore();
  }

  drawGrid(ctx, m, theme, state) {
    ctx.save();
    for (let l = 0; l < m.lanes; l++) {
      const y = m.boardY + l * m.cellH;
      const sweeperUsed = state.sweepers[l]?.state === 'used';
      for (let c = 0; c < m.cols; c++) {
        const x = m.boardX + c * m.cellW;
        ctx.fillStyle = (l + c) % 2 === 0 ? theme.tileA : theme.tileB;
        ctx.fillRect(x, y, m.cellW, m.cellH);

        // Special terrain bonus cell highlight
        const sc = state.getSpecialCell(l, c);
        if (sc) {
          ctx.fillStyle = sc.type === 'amplify' ? 'rgba(250, 204, 21, 0.28)' : 'rgba(56, 189, 248, 0.28)';
          ctx.fillRect(x + 3, y + 3, m.cellW - 6, m.cellH - 6);
          ctx.strokeStyle = sc.type === 'amplify' ? '#f59e0b' : '#0284c7';
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 4, y + 4, m.cellW - 8, m.cellH - 8);
          if (!state.grid[l][c] && sc.label) {
            ctx.fillStyle = sc.type === 'amplify' ? '#92400e' : '#0c4a6e';
            ctx.font = '900 11px "Noto Sans TC", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(sc.label, x + m.cellW / 2, y + m.cellH - 8);
          }
        }

        ctx.strokeStyle = theme.tileBorder;
        ctx.lineWidth = 1;
        ctx.strokeRect(x, y, m.cellW, m.cellH);
      }

      // Red danger strip on left edge if this lane's sweeper was already consumed
      if (sweeperUsed) {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
        ctx.fillRect(m.boardX, y, m.cellW * 0.25, m.cellH);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(m.boardX, y, 4, m.cellH);
      }
    }

    // Crisp outer border around board
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    ctx.strokeRect(m.boardX, m.boardY, m.boardW, m.boardH);
    ctx.restore();
  }

  drawRailCannon(ctx, m, theme, state, cy) {
    const railX = Math.max(20, m.boardX - 58);
    ctx.save();
    // Vertical glowing rail track
    ctx.fillStyle = '#0f172a';
    this.roundRect(ctx, railX - 5, m.boardY + 6, 10, m.boardH - 12, 5);
    ctx.fill();
    ctx.fillStyle = theme.railColor;
    ctx.fillRect(railX - 2, m.boardY + 10, 4, m.boardH - 20);

    // Command Turret sled sliding smoothly along rail (recoils visibly when firing!)
    const flash = state.railFireFlash > 0;
    const isOverheated = (state.overheatTimer || 0) > 0;
    const isWarm = !isOverheated && (state.overheatHeat || 0) >= 45;
    const recoil = flash ? Math.sin(Math.min(1, state.railFireFlash / 0.26) * Math.PI) * 8 : 0;
    const sledW = 30;
    const sledH = Math.min(44, m.cellH * 0.56);
    ctx.fillStyle = isOverheated ? '#7f1d1d' : flash ? '#facc15' : '#1e293b';
    ctx.strokeStyle = isOverheated ? '#f97316' : state.turretDef?.color || '#38bdf8';
    ctx.lineWidth = 3;
    this.roundRect(ctx, railX - sledW / 2 - recoil * 0.4, cy - sledH / 2, sledW, sledH, 8);
    ctx.fill();
    ctx.stroke();

    // Cannon barrel pointing right
    ctx.fillStyle = isOverheated ? '#ef4444' : isWarm ? '#fb923c' : flash ? '#fef08a' : '#e2e8f0';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    this.roundRect(ctx, railX + 6 - recoil, cy - 6, 24, 12, 4);
    ctx.fill();
    ctx.stroke();

    // Energy core dot
    ctx.fillStyle = isOverheated ? '#fb923c' : state.turretDef?.color || '#38bdf8';
    ctx.beginPath();
    ctx.arc(railX, cy, 5.5, 0, Math.PI * 2);
    ctx.fill();

    if (isOverheated) {
      // Rising cel-shaded steam puffs & compact cooling gauge above rail sled
      for (let i = 0; i < 3; i++) {
        const phase = ((state.time * 2.4 + i * 0.33) % 1);
        const sx = railX + 18 + Math.sin(state.time * 8 + i * 2) * 4;
        const sy = cy - 10 - phase * 22;
        ctx.fillStyle = `rgba(226, 232, 240, ${(0.72 * (1 - phase)).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, 3.5 + phase * 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
      const ratio = Math.max(0, Math.min(1, state.overheatTimer / Math.max(0.1, state.overheatMaxTimer || 2.0)));
      const bw = 38;
      const bx = railX - 16;
      const by = cy - sledH / 2 - 12;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      this.roundRect(ctx, bx, by, bw, 7, 3);
      ctx.fill();
      ctx.fillStyle = '#f97316';
      this.roundRect(ctx, bx + 1, by + 1, Math.max(2, (bw - 2) * ratio), 5, 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawSweepers(ctx, m, state, toX, toLaneCenterY) {
    ctx.save();
    for (const sw of state.sweepers) {
      if (sw.state === 'used') continue;
      const sx = sw.state === 'ready' ? m.boardX - 22 : toX(sw.x);
      const sy = toLaneCenterY(sw.lane) + m.cellH * 0.08;
      const r = Math.min(18, m.cellH * 0.22);

      // Cel-shaded Orbital Plasma Sweeper Wheel
      ctx.fillStyle = sw.state === 'running' ? '#facc15' : '#0ea5e9';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Spinning inner blade
      const spin = sw.state === 'running' ? state.time * 24 : state.time * 2;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      for (let i = 0; i < 3; i++) {
        const a = spin + (i * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + Math.cos(a) * (r - 4), sy + Math.sin(a) * (r - 4));
        ctx.stroke();
      }
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(sx, sy, r * 0.34, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawPlacementGuides(ctx, m, state) {
    // 1. Recommended tile gentle pulse during prep or when card selected & affordable
    const card = state.cards[state.selectedCardIdx];
    const canShowRec =
      !state.shovelMode &&
      state.recommendedCell &&
      card &&
      card.cooldown <= 0 &&
      state.energy >= card.cost &&
      !state.grid[state.recommendedCell.lane]?.[state.recommendedCell.col];

    if (canShowRec) {
      const { lane, col } = state.recommendedCell;
      const x = m.boardX + col * m.cellW;
      const y = m.boardY + lane * m.cellH;
      const pulse = 0.55 + Math.sin(state.time * 6) * 0.25;
      ctx.save();
      ctx.strokeStyle = `rgba(250, 204, 21, ${pulse.toFixed(2)})`;
      ctx.lineWidth = 3;
      ctx.setLineDash([7, 5]);
      this.roundRect(ctx, x + 5, y + 5, m.cellW - 10, m.cellH - 10, 10);
      ctx.stroke();
      ctx.restore();
    }

    // 2. Hover cell ghost preview
    if (state.hoverCell) {
      const { lane, col } = state.hoverCell;
      if (lane >= 0 && lane < m.lanes && col >= 0 && col < m.cols) {
        const x = m.boardX + col * m.cellW;
        const y = m.boardY + lane * m.cellH;
        ctx.save();
        if (state.shovelMode) {
          const hasAlly = Boolean(state.grid[lane][col]);
          ctx.fillStyle = hasAlly ? 'rgba(239, 68, 68, 0.35)' : 'rgba(148, 163, 184, 0.2)';
          ctx.fillRect(x + 2, y + 2, m.cellW - 4, m.cellH - 4);
          if (hasAlly) {
            ctx.strokeStyle = '#ef4444';
            ctx.lineWidth = 3;
            ctx.strokeRect(x + 3, y + 3, m.cellW - 6, m.cellH - 6);
          }
        } else if (!state.grid[lane][col] && card) {
          const ok = state.canPlaceAt(lane, col, state.selectedCardIdx).ok;
          ctx.fillStyle = ok ? 'rgba(34, 197, 94, 0.28)' : 'rgba(239, 68, 68, 0.24)';
          ctx.fillRect(x + 2, y + 2, m.cellW - 4, m.cellH - 4);
          ctx.strokeStyle = ok ? '#22c55e' : '#ef4444';
          ctx.lineWidth = 2.5;
          ctx.strokeRect(x + 3, y + 3, m.cellW - 6, m.cellH - 6);

          const sprite = getSprite(`ally:${card.def.id}`);
          if (sprite && ok) {
            const drawSize = Math.min(m.cellW * 0.85, m.cellH * 0.86) * card.def.scale;
            ctx.globalAlpha = 0.55;
            ctx.drawImage(sprite, x + m.cellW / 2 - drawSize / 2, y + m.cellH * 0.88 - drawSize, drawSize, drawSize);
          }
        }
        ctx.restore();
      }
    }
  }

  drawPrepLanePreviews(ctx, m, state, toLaneCenterY) {
    const previews = state.getWaveLanePreviews(state.waveIndex);
    const rx = m.boardX + m.boardW + m.rightPad * 0.5;
    ctx.save();
    ctx.textAlign = 'center';
    for (let l = 0; l < m.lanes; l++) {
      const items = previews[l];
      if (!items || items.length === 0) continue;
      const cy = toLaneCenterY(l);
      const pillH = Math.max(20, Math.min(m.cellH - 8, 26 + Math.max(0, items.length - 1) * 18));
      const pillW = Math.max(28, Math.min(m.rightPad - 8, 56));
      ctx.fillStyle = items.some((i) => i.isBoss) ? 'rgba(185, 28, 28, 0.9)' : 'rgba(15, 23, 42, 0.82)';
      ctx.strokeStyle = items.some((i) => i.isBoss) ? '#facc15' : '#38bdf8';
      ctx.lineWidth = 2;
      this.roundRect(ctx, rx - pillW / 2, cy - pillH / 2, pillW, pillH, 10);
      ctx.fill();
      ctx.stroke();

      ctx.font = '700 15px "Noto Sans TC", sans-serif';
      const step = pillH / (items.length + 1);
      items.forEach((it, idx) => {
        ctx.fillText(it.icon, rx, cy - pillH / 2 + step * (idx + 1) + 5);
      });
    }
    ctx.restore();
  }

  drawMecha(ctx, m, u, toX, toLaneFootY, time, overdrive) {
    const cx = toX(u.dashAnim > 0 ? u.x + (u.dashX - u.x) * Math.sin((u.dashAnim / 0.32) * Math.PI) : u.x);
    const footY = toLaneFootY(u.lane);
    const bob = Math.sin(time * 5 + u.uid) * 2.2;
    const evoScale = u.evoStage >= 2 ? 1.12 : u.evoStage >= 1 ? 1.06 : 1.0;
    const drawSize = Math.min(m.cellW * 0.88, m.cellH * 0.92) * u.def.scale * evoScale;
    const sprite = getSprite(`ally:${u.def.id}`);

    // Distinct per-mecha attack animation curves (lunge, recoil, tilt, squash/stretch, hover rise)
    const atkP = u.attackAnim > 0 ? Math.sin(Math.min(1, u.attackAnim / 0.34) * Math.PI) : 0;
    let offsetX = 0;
    let offsetY = 0;
    let tilt = 0;
    let sx = 1;
    let sy = 1;
    const id = u.def.id;
    if (atkP > 0) {
      if (id === 'shield') {
        offsetX = atkP * 18;
        tilt = atkP * 0.1;
        sx = 1 + atkP * 0.1;
        sy = 1 - atkP * 0.06;
      } else if (id === 'saber') {
        offsetX = atkP * 26;
        tilt = atkP * 0.2;
        sx = 1 + atkP * 0.14;
      } else if (id === 'beam') {
        offsetX = -atkP * 11;
        tilt = -atkP * 0.12;
        sx = 1 - atkP * 0.06;
        sy = 1 + atkP * 0.07;
      } else if (id === 'missile') {
        offsetX = -atkP * 12;
        offsetY = atkP * 4;
        tilt = -atkP * 0.14;
        sx = 1 + atkP * 0.14;
        sy = 1 - atkP * 0.12;
      } else if (id === 'funnel' || id === 'ace') {
        offsetY = -atkP * 12;
        sx = 1 + atkP * 0.08;
        sy = 1 + atkP * 0.08;
      }
    }

    ctx.save();
    ctx.translate(cx + offsetX, footY);

    // Ground shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
    ctx.beginPath();
    ctx.ellipse(0, 0, drawSize * 0.36, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Evolution Lv.5 / Lv.10 or Resonance charge energy ring under feet
    if (u.evoStage >= 1 || u.chargeGlow > 0 || overdrive) {
      ctx.strokeStyle = u.chargeGlow > 0 ? '#fde047' : u.evoStage >= 2 ? '#facc15' : u.def.accent;
      ctx.lineWidth = u.chargeGlow > 0 ? 3.5 : 2.5;
      ctx.beginPath();
      ctx.ellipse(0, -1, drawSize * (u.chargeGlow > 0 ? 0.45 : 0.39), 8, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Special back aura during Ace / Funnel attack
    if (atkP > 0 && (id === 'ace' || id === 'funnel')) {
      ctx.strokeStyle = id === 'ace' ? '#facc15' : '#c084fc';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, -drawSize * 0.5 + offsetY, drawSize * (0.42 + atkP * 0.16), 0, Math.PI * 2);
      ctx.stroke();
    }

    // Apply tilt & squash/stretch around feet pivot
    ctx.save();
    ctx.translate(0, offsetY);
    if (tilt !== 0) ctx.rotate(tilt);
    ctx.scale(sx, sy);

    const popScale = u.chargeGlow > 0 ? 1.08 : u.deployFlash > 0 ? 1 + u.deployFlash * 0.35 : 1.0;
    const sW = drawSize * popScale;
    const sH = drawSize * popScale;
    if (sprite) {
      ctx.drawImage(sprite, -sW / 2, -sH + sH * 0.06 + bob, sW, sH);
    } else {
      ctx.fillStyle = u.def.color;
      ctx.fillRect(-sW * 0.3, -sH * 0.8 + bob, sW * 0.6, sH * 0.75);
    }

    // Hit flash or charge pulse
    if (u.hitFlash > 0) {
      ctx.globalAlpha = 0.45;
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(0, -sH * 0.45 + bob, sW * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    // Crisp HP bar below feet if damaged
    if (u.hp < u.maxHp) {
      const bw = Math.min(54, m.cellW * 0.56);
      const ratio = Math.max(0, u.hp / u.maxHp);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-bw / 2, 2, bw, 5);
      ctx.fillStyle = ratio > 0.45 ? '#22c55e' : '#ef4444';
      ctx.fillRect(-bw / 2 + 1, 3, (bw - 2) * ratio, 3);
    }

    ctx.restore();
  }

  drawEnemy(ctx, m, e, toX, toLaneFootY, toLaneCenterY, time, isLocked) {
    const cx = toX(e.x);
    const span = e.spanLanes || 1;
    const baseLane = span > 1 ? e.lane + 0.5 : e.lane;
    const footY = span > 1 ? toLaneCenterY(baseLane) + m.cellH * 0.48 : toLaneFootY(e.lane);

    // Parabolic jump offset for Pole-Vaulter Leopard & KB bounce
    let jumpOffset = 0;
    if (e.jumpAnim > 0) {
      jumpOffset = -Math.sin((e.jumpAnim / 0.45) * Math.PI) * m.cellH * 0.65;
    } else if (e.kbAnim > 0) {
      jumpOffset = -Math.sin((e.kbAnim / 0.22) * Math.PI) * 18;
    }
    const flyOffset = e.flying ? -m.cellH * 0.22 + Math.sin(time * 5 + e.uid) * 5 : 0;
    const walkBob = e.flying ? 0 : Math.abs(Math.sin(time * 8 + e.uid)) * -3.5;

    // Enemy bite/fire attack motion!
    const atkP = e.attackAnim > 0 ? Math.sin(Math.min(1, e.attackAnim / 0.28) * Math.PI) : 0;
    const atkShiftX = e.catapult ? atkP * 10 : -atkP * 16;
    const atkTilt = e.catapult ? atkP * 0.14 : -atkP * 0.16;

    const sizeBase = Math.min(m.cellW * 0.92, m.cellH * (span > 1 ? 1.45 : 0.94));
    const drawSize = sizeBase * e.def.scale * (e.scaleBoost || 1);
    const sprite = getSprite(`enemy:${e.def.id}`);

    ctx.save();
    ctx.translate(cx + atkShiftX, footY);
    if (atkTilt !== 0) ctx.rotate(atkTilt);

    // Ground shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.beginPath();
    ctx.ellipse(0, 0, drawSize * 0.34, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    const spriteTopY = -drawSize + drawSize * 0.08 + flyOffset + jumpOffset + walkBob;

    // Boss Charging Red Shield Ring
    if (e.isBoss && e.charging) {
      const pulse = 1 + Math.sin(time * 12) * 0.08;
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, spriteTopY + drawSize * 0.48, drawSize * 0.54 * pulse, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Sniper Lock Reticle
    if (isLocked) {
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 3;
      const r = drawSize * 0.42;
      const ry = spriteTopY + drawSize * 0.5;
      ctx.beginPath();
      ctx.arc(0, ry, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (sprite) {
      ctx.drawImage(sprite, -drawSize / 2, spriteTopY, drawSize, drawSize);
    } else {
      ctx.fillStyle = e.def.color;
      ctx.fillRect(-drawSize * 0.35, spriteTopY + drawSize * 0.15, drawSize * 0.7, drawSize * 0.7);
    }

    // Status Tint (Hit Flash / Stun Freeze / Armored Shield Glow)
    if (e.hitFlash > 0) {
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, spriteTopY + drawSize * 0.48, drawSize * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    } else if (e.stunTimer > 0) {
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = '#22d3ee';
      ctx.beginPath();
      ctx.arc(0, spriteTopY + drawSize * 0.48, drawSize * 0.36, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // Mark Badges right beside enemy (🔥 Burn / ⛓️ Chain / 🎯 Aim / 🛡️ Armor)
    const marks = [];
    if (e.burnMark > 0) marks.push('🔥');
    if (e.chainMark > 0) marks.push('⛓️');
    if (e.aimMark > 0) marks.push('🎯');
    if (e.armored && e.armorBrokenTimer <= 0) marks.push('🛡️');
    if (marks.length > 0) {
      ctx.font = '700 13px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(marks.join(''), 0, spriteTopY + drawSize - 2);
    }

    // HP Bar
    const bw = Math.max(44, Math.min(82, drawSize * 0.65));
    const ratio = Math.max(0, e.hp / e.maxHp);
    const hpY = spriteTopY - 6;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-bw / 2, hpY, bw, 6);
    ctx.fillStyle = e.isBoss ? '#f43f5e' : e.armorBrokenTimer > 0 ? '#facc15' : '#ef4444';
    ctx.fillRect(-bw / 2 + 1, hpY + 1, (bw - 2) * ratio, 4);

    ctx.restore();

    return {
      x: cx,
      y: footY + hpY - 8,
    };
  }

  drawAirdrop(ctx, x, y, chip, isLocked, time) {
    ctx.save();
    ctx.translate(x, y);
    // Parachute canopy
    ctx.fillStyle = '#fef08a';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, -18, 22, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Strings
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-18, -18);
    ctx.lineTo(-10, 0);
    ctx.moveTo(18, -18);
    ctx.lineTo(10, 0);
    ctx.stroke();

    // Crate
    ctx.fillStyle = chip.color;
    ctx.strokeStyle = isLocked ? '#ffffff' : '#0f172a';
    ctx.lineWidth = isLocked ? 3.5 : 2.5;
    this.roundRect(ctx, -16, -2, 32, 26, 6);
    ctx.fill();
    ctx.stroke();

    ctx.font = '700 16px "Noto Sans TC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(chip.icon, 0, 17 + Math.sin(time * 6) * 1.5);
    ctx.restore();
  }

  drawLockSightline(ctx, x1, y1, x2, y2, time) {
    ctx.save();
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([8, 6]);
    ctx.lineDashOffset = -time * 48;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();
  }

  drawBeam(ctx, x1, y1, x2, y2, b, time = 0) {
    const alpha = Math.max(0, b.life / b.maxLife);
    const w = b.width || 6;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineCap = 'round';

    if (b.style === 'pulse_twin') {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy) || 1;
      const nx = (-dy / len) * 4;
      const ny = (dx / len) * 4;
      for (const sign of [-1, 1]) {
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

    if (b.style === 'lightning') {
      const segments = 6;
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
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

    if (b.style === 'royal_star') {
      ctx.strokeStyle = b.accent || '#38bdf8';
      ctx.lineWidth = (b.width || 5.5) * 2.1;
      ctx.globalAlpha = alpha * 0.45;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      ctx.globalAlpha = alpha;
      ctx.strokeStyle = b.color || '#facc15';
      ctx.lineWidth = b.width || 5.5;
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.2;
      ctx.stroke();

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

    // Outer dark cel outline for high contrast on bright grass/sky tiles
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.lineWidth = w + 4;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.strokeStyle = b.color;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(2, w * 0.42);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();
  }

  drawMuzzleFlash(ctx, x, y, mf) {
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

  drawEnergyOrb(ctx, orb, m, toX, toLaneCenterY) {
    const t = Math.max(0, Math.min(1, orb.t));
    const ease = 1 - Math.pow(1 - t, 2.2);
    const startX = toX(orb.fromX);
    const startY = toLaneCenterY(orb.fromLane);
    const endX = 64;
    const endY = 10;
    const sx = startX + (endX - startX) * ease;
    const sy = startY + (endY - startY) * ease - Math.sin(t * Math.PI) * 46;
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

  drawProjectile(ctx, p, toX, toLaneCenterY, cellH, time = 0) {
    const t = Math.max(0, Math.min(1, p.t));
    const sx = toX(p.fromX + (p.toX - p.fromX) * t);
    const syBase = toLaneCenterY(p.fromLane + (p.toLane - p.fromLane) * t);
    const arcH = (p.arc || 0) * cellH;
    const sy = syBase - Math.sin(t * Math.PI) * arcH;

    const t2 = Math.min(1, t + 0.04);
    const sx2 = toX(p.fromX + (p.toX - p.fromX) * t2);
    const sy2 = toLaneCenterY(p.fromLane + (p.toLane - p.fromLane) * t2) - Math.sin(t2 * Math.PI) * arcH;
    const ang = Math.atan2(sy2 - sy, sx2 - sx);

    ctx.save();
    ctx.translate(sx, sy);

    if (p.kind === 'plasma_bolt') {
      ctx.rotate(ang);
      const offsets = p.twin ? [-6, 6] : [0];
      for (const oy of offsets) {
        ctx.fillStyle = p.accent || '#bef264';
        ctx.globalAlpha = 0.5;
        this.roundRect(ctx, -34, oy - 4, 24, 8, 4);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillStyle = p.color || '#22c55e';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2.5;
        this.roundRect(ctx, -16, oy - 6, 32, 12, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        this.roundRect(ctx, -10, oy - 2.5, 20, 5, 2.5);
        ctx.fill();
      }
    } else if (p.kind === 'missile') {
      // Enlarged finned cel-shaded cartoon rocket!
      const r = p.passive ? 10 : 13;
      ctx.rotate(ang);
      const flicker = 0.85 + Math.sin(time * 40) * 0.22;
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.moveTo(-r * 2.8 * flicker, 0);
      ctx.lineTo(-r * 1.0, -r * 0.75);
      ctx.lineTo(-r * 1.0, r * 0.75);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.moveTo(-r * 1.9 * flicker, 0);
      ctx.lineTo(-r * 0.9, -r * 0.42);
      ctx.lineTo(-r * 0.9, r * 0.42);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#dc2626';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-r * 1.1, -r * 0.5);
      ctx.lineTo(-r * 1.45, -r * 1.25);
      ctx.lineTo(-r * 0.45, -r * 0.6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-r * 1.1, r * 0.5);
      ctx.lineTo(-r * 1.45, r * 1.25);
      ctx.lineTo(-r * 0.45, r * 0.6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(r * 1.7, 0);
      ctx.quadraticCurveTo(r * 0.9, -r * 0.8, -r * 1.05, -r * 0.68);
      ctx.lineTo(-r * 1.05, r * 0.68);
      ctx.quadraticCurveTo(r * 0.9, r * 0.8, r * 1.7, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = p.color || '#f97316';
      ctx.beginPath();
      ctx.moveTo(r * 1.7, 0);
      ctx.quadraticCurveTo(r * 1.1, -r * 0.68, r * 0.4, -r * 0.68);
      ctx.lineTo(r * 0.4, r * 0.68);
      ctx.quadraticCurveTo(r * 1.1, r * 0.68, r * 1.7, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (p.kind === 'funnel_orb') {
      // Enlarged cel-shaded twin orbiting violet-cyan crystal orbs with crackling arc!
      const spin = time * 16 + t * 10;
      const r = 10.5;
      const ox = Math.cos(spin) * 10;
      const oy = Math.sin(spin) * 10;

      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 4.6;
      ctx.beginPath();
      ctx.moveTo(-ox, -oy);
      ctx.lineTo(-oy * 0.45, ox * 0.45);
      ctx.lineTo(ox, oy);
      ctx.stroke();

      ctx.strokeStyle = '#67e8f9';
      ctx.lineWidth = 2.4;
      ctx.stroke();

      for (const [dx, dy, fill] of [
        [ox, oy, '#a855f7'],
        [-ox, -oy, '#38bdf8'],
      ]) {
        ctx.fillStyle = fill;
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(dx, dy - r * 0.95);
        ctx.lineTo(dx + r * 0.78, dy);
        ctx.lineTo(dx, dy + r * 0.95);
        ctx.lineTo(dx - r * 0.78, dy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(dx, dy, r * 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (p.kind === 'star_blast') {
      // Enlarged cel-shaded sapphire-gold lance crowned with a rotating 4-point star!
      ctx.save();
      ctx.rotate(ang);
      ctx.fillStyle = 'rgba(250, 204, 21, 0.42)';
      this.roundRect(ctx, -40, -9, 44, 18, 9);
      ctx.fill();
      ctx.fillStyle = '#3b82f6';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.5;
      this.roundRect(ctx, -18, -8, 34, 16, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fef08a';
      this.roundRect(ctx, -10, -4, 22, 8, 4);
      ctx.fill();
      ctx.restore();

      const sr = 15;
      ctx.rotate(time * 11);
      ctx.fillStyle = '#facc15';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const rad = i % 2 === 0 ? sr : sr * 0.42;
        const a = (i * Math.PI) / 4;
        if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, 4, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'enemy_shell') {
      // Enlarged rotating spiky crimson mortar bomb
      const r = 12;
      ctx.rotate(time * 12);
      ctx.fillStyle = 'rgba(244, 63, 94, 0.32)';
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#be123c';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let i = 0; i < 12; i++) {
        const rad = i % 2 === 0 ? r * 1.28 : r * 0.84;
        const a = (i * Math.PI) / 6;
        if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(-3, -3, r * 0.38, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = p.color;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  drawSlash(ctx, x, y, sl) {
    const alpha = Math.max(0, sl.life / sl.maxLife);
    const s = sl.scale || 1;
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = alpha;
    ctx.lineCap = 'round';

    if (sl.kind === 'shield_bash') {
      const push = (1 - alpha) * 10;
      ctx.strokeStyle = sl.accent || '#facc15';
      ctx.lineWidth = 7 * s * alpha + 1.5;
      ctx.beginPath();
      ctx.arc(-6 + push, 0, 26 * s, -0.78, 0.78);
      ctx.stroke();
      ctx.strokeStyle = sl.color || '#38bdf8';
      ctx.lineWidth = 4 * s * alpha + 1;
      ctx.beginPath();
      ctx.arc(-2 + push, 0, 21 * s, -0.72, 0.72);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (sl.kind === 'cross_slash') {
      const r = 28 * s;
      for (const ang of [-0.6, 0.6]) {
        ctx.save();
        ctx.rotate(ang);
        ctx.strokeStyle = sl.accent || '#ef4444';
        ctx.lineWidth = 8 * s * alpha + 1;
        ctx.beginPath();
        ctx.moveTo(-r * 0.8, 0);
        ctx.quadraticCurveTo(0, -r * 0.28, r * 0.9, 0);
        ctx.stroke();
        ctx.strokeStyle = sl.color || '#67e8f9';
        ctx.lineWidth = 4 * s * alpha + 1;
        ctx.beginPath();
        ctx.moveTo(-r * 0.72, 0);
        ctx.quadraticCurveTo(0, -r * 0.2, r * 0.82, 0);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
      return;
    }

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
    ctx.restore();
  }

  drawShockwave(ctx, x, y, sw) {
    const alpha = Math.max(0, sw.life / sw.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = sw.color;
    ctx.lineWidth = 4.5 * alpha + 1.5;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(4, sw.radius), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  drawTargetPromptBadge(ctx, W, H, pd) {
    const { prompt, isLocked, isBossCharging, chargeSec, isAirdrop, chipBadge, tagColor } = pd;
    if (!prompt || !prompt.keys || prompt.keys.length === 0) return;

    const keys = prompt.keys;
    const progress = prompt.progress || 0;
    const hasWord = Boolean(prompt.wordLabel);
    const keyChipW = keys.length <= 2 ? 26 : 22;
    const keyGap = 4;
    const keysRowW = keys.length * keyChipW + (keys.length - 1) * keyGap;

    let topText = '';
    if (isBossCharging) {
      topText = hasWord ? `💥 ${chargeSec}秒・${prompt.wordLabel}` : `💥 破盾 ${chargeSec}秒`;
    } else if (isAirdrop) {
      topText = hasWord ? `${chipBadge}・${prompt.wordLabel}` : chipBadge;
    } else if (hasWord) {
      topText = prompt.wordLabel;
    }

    ctx.save();
    ctx.font = '900 13px "Noto Sans TC", sans-serif';
    const topW = topText ? ctx.measureText(topText).width + 16 : 0;
    const badgeW = Math.max(keysRowW + 16, topW, 46);
    const badgeH = topText ? 50 : 32;

    const bx = Math.max(badgeW / 2 + 8, Math.min(W - badgeW / 2 - 8, pd.x));
    const by = Math.max(badgeH + 26, Math.min(H - 8, pd.y));

    const left = bx - badgeW / 2;
    const top = by - badgeH;

    // Pill background
    ctx.fillStyle = isBossCharging
      ? 'rgba(153, 27, 27, 0.96)'
      : isLocked
      ? 'rgba(15, 23, 42, 0.96)'
      : 'rgba(15, 23, 42, 0.9)';
    ctx.strokeStyle = isLocked ? '#fde047' : tagColor;
    ctx.lineWidth = isLocked ? 3.5 : 2.5;
    this.roundRect(ctx, left, top, badgeW, badgeH, 10);
    ctx.fill();
    ctx.stroke();

    // Top Word Label (Chinese character / airdrop / boss countdown)
    let keysY = top + 6;
    if (topText) {
      ctx.fillStyle = isBossCharging ? '#fef08a' : isAirdrop ? '#fde047' : '#ffffff';
      ctx.textAlign = 'center';
      ctx.font = '900 13px "Noto Sans TC", sans-serif';
      ctx.fillText(topText, bx, top + 16);
      keysY = top + 22;
    }

    // Key Chips Row
    const startX = bx - keysRowW / 2;
    for (let i = 0; i < keys.length; i++) {
      const kx = startX + i * (keyChipW + keyGap);
      const isDone = i < progress;
      const isNext = i === progress;

      ctx.fillStyle = isDone ? '#22c55e' : isNext ? '#facc15' : '#334155';
      this.roundRect(ctx, kx, keysY, keyChipW, 21, 5);
      ctx.fill();

      ctx.fillStyle = isDone ? '#052e16' : isNext ? '#0f172a' : '#f8fafc';
      ctx.font = '900 13px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(keys[i].label, kx + keyChipW / 2, keysY + 15);
    }

    ctx.restore();
  }

  roundRect(ctx, x, y, w, h, r) {
    const rr = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }
}
