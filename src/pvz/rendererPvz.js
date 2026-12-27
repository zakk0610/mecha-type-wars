// HiDPI Canvas 2D Multi-Lane PvZ Grid Renderer (v4.5)
// - Cached ResizeObserver sizing (zero per-frame resize/getBoundingClientRect in render())
// - Offscreen-cached scenic WebP battlefield maps, armored bastion, textured semi-transparent lanes
// - Batched zero-shadowBlur ambient atmosphere & single-focus on-canvas active target prompt callout
// - Rail Command Cannon, Per-Lane Orbital Sweepers, Terrain Bonus Tiles, Prep Wave Previews,
//   Hover/Recommended Placement Guides, Mark Indicators, and Zero-ShadowBlur Hot Loops.

import { preloadAllSprites, getSprite, getMechaSprite } from '../engine/sprites.js';
import { drawCannonCutin } from '../engine/cannonCutinRenderer.js';
import { isMegaCannonBeam, drawMegaCannonBeam } from '../engine/megaBeamRenderer.js';
import { drawTalentArmamentBack, drawTalentArmamentFront } from '../engine/talentArmamentRenderer.js';

const STAGE_THEMES = {
  meadow: {
    skyTop: '#0284c7',
    skyMid: '#38bdf8',
    skyBot: '#bae6fd',
    horizonFar: '#60a5fa',
    horizonNear: '#22c55e',
    groundFallback: '#15803d',
    boardWash: 'rgba(15, 23, 42, 0.14)',
    tileA: 'rgba(134, 239, 172, 0.56)',
    tileB: 'rgba(74, 222, 128, 0.52)',
    tileBorder: 'rgba(20, 83, 45, 0.3)',
    laneRail: 'rgba(254, 249, 195, 0.44)',
    gateDark: '#172554',
    gateMid: '#1e3a8a',
    gateLight: '#2563eb',
    railColor: '#38bdf8',
    hazardA: '#facc15',
    hazardB: '#0f172a',
    rightTint: 'rgba(15, 68, 36, 0.58)',
    rightChevron: 'rgba(254, 240, 138, 0.58)',
    frameAccent: '#bae6fd',
  },
  canyon: {
    skyTop: '#c2410c',
    skyMid: '#f97316',
    skyBot: '#fed7aa',
    horizonFar: '#9a3412',
    horizonNear: '#7c2d12',
    groundFallback: '#9a3412',
    boardWash: 'rgba(28, 12, 4, 0.16)',
    tileA: 'rgba(253, 186, 116, 0.58)',
    tileB: 'rgba(251, 146, 60, 0.52)',
    tileBorder: 'rgba(124, 45, 18, 0.3)',
    laneRail: 'rgba(254, 240, 138, 0.48)',
    gateDark: '#2a0d05',
    gateMid: '#431407',
    gateLight: '#7c2d12',
    railColor: '#facc15',
    hazardA: '#fbbf24',
    hazardB: '#1c1917',
    rightTint: 'rgba(67, 20, 7, 0.6)',
    rightChevron: 'rgba(253, 224, 71, 0.58)',
    frameAccent: '#fed7aa',
  },
  skybridge: {
    skyTop: '#1d4ed8',
    skyMid: '#60a5fa',
    skyBot: '#dbeafe',
    horizonFar: '#4338ca',
    horizonNear: '#334155',
    groundFallback: '#334155',
    boardWash: 'rgba(15, 23, 42, 0.16)',
    tileA: 'rgba(226, 232, 240, 0.6)',
    tileB: 'rgba(191, 211, 230, 0.54)',
    tileBorder: 'rgba(30, 41, 59, 0.28)',
    laneRail: 'rgba(56, 189, 248, 0.64)',
    gateDark: '#0f172a',
    gateMid: '#1e1b4b',
    gateLight: '#312e81',
    railColor: '#38bdf8',
    hazardA: '#38bdf8',
    hazardB: '#0f172a',
    rightTint: 'rgba(15, 23, 62, 0.56)',
    rightChevron: 'rgba(103, 232, 249, 0.62)',
    frameAccent: '#7dd3fc',
  },
  port: {
    skyTop: '#0c4a6e',
    skyMid: '#0284c7',
    skyBot: '#bae6fd',
    horizonFar: '#1e3a5f',
    horizonNear: '#0f172a',
    groundFallback: '#334155',
    boardWash: 'rgba(15, 23, 42, 0.16)',
    tileA: 'rgba(203, 213, 225, 0.6)',
    tileB: 'rgba(148, 163, 184, 0.54)',
    tileBorder: 'rgba(15, 23, 42, 0.3)',
    laneRail: 'rgba(226, 232, 240, 0.45)',
    gateDark: '#090f1d',
    gateMid: '#0f172a',
    gateLight: '#1e293b',
    railColor: '#38bdf8',
    hazardA: '#facc15',
    hazardB: '#0f172a',
    rightTint: 'rgba(9, 18, 34, 0.6)',
    rightChevron: 'rgba(250, 204, 21, 0.58)',
    frameAccent: '#94a3b8',
  },
  fortress: {
    skyTop: '#1e1b4b',
    skyMid: '#4c1d95',
    skyBot: '#6d28d9',
    horizonFar: '#312e81',
    horizonNear: '#1e1b4b',
    groundFallback: '#1e1b4b',
    boardWash: 'rgba(15, 10, 30, 0.2)',
    tileA: 'rgba(148, 163, 184, 0.58)',
    tileB: 'rgba(100, 116, 139, 0.6)',
    tileBorder: 'rgba(15, 23, 42, 0.38)',
    laneRail: 'rgba(192, 132, 252, 0.5)',
    gateDark: '#130f2d',
    gateMid: '#1e1b4b',
    gateLight: '#3b0764',
    railColor: '#f43f5e',
    hazardA: '#f43f5e',
    hazardB: '#0f172a',
    rightTint: 'rgba(46, 16, 101, 0.64)',
    rightChevron: 'rgba(244, 63, 94, 0.66)',
    frameAccent: '#c084fc',
  },
};

// Deterministic tile micro-texture hash (zero flicker, zero allocation)
function cellHash(l, c, salt = 0) {
  let n = (l * 73 + c * 151 + salt * 37 + 17) | 0;
  n = ((n ^ (n >> 13)) * 1274126177) | 0;
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

export class BattleRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 1040;
    this.height = 520;
    this.dpr = 1;
    this._bgCache = null;
    this._bgCacheKey = '';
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
    this._bgCache = null;
    this._bgCacheKey = '';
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
    const topPad = Math.max(36, Math.min(54, Math.round(H * 0.095)));
    const bottomPad = 10;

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

  pointToGridCoord(canvasX, canvasY, lanes, cols) {
    const m = this.getBoardMetrics(lanes, cols);
    return {
      gx: (canvasX - m.boardX) / m.cellW,
      gy: (canvasY - m.boardY) / m.cellH,
    };
  }

  render(state) {
    this._lastState = state;
    const ctx = this.ctx;
    const m = this.getBoardMetrics(state.lanes, state.cols);
    const rawTheme = state.stage?.theme || 'meadow';
    const baseTheme = rawTheme.startsWith('demon_') ? rawTheme.slice(6) : rawTheme;
    const themeKey = STAGE_THEMES[baseTheme] ? baseTheme : 'meadow';
    const theme = STAGE_THEMES[themeKey];

    const toX = (gx) => m.boardX + gx * m.cellW;
    const toLaneCenterY = (lane) => m.boardY + (lane + 0.5) * m.cellH;
    const toLaneFootY = (lane) => m.boardY + (lane + 0.88) * m.cellH;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.save();
    if (state.shakeTimer > 0) {
      const mag = state.shakeIntensity * (state.shakeTimer / 0.4);
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    // 1. Offscreen-Cached Scenic Backdrop, Bastion, Frontier & Textured Tactical Grid
    this.drawStaticBackdropCached(ctx, m, themeKey, theme, state);

    // 2. Lightweight Batched Ambient Atmosphere (clouds, motes, stars, embers)
    this.drawAmbientAtmosphere(ctx, m, themeKey, state.time || 0);

    // 3. Dynamic Grid Overlays (special terrain bonus pads & consumed-sweeper danger strips)
    this.drawGridDynamic(ctx, m, theme, state);

    // 3.5 Optional Manual Focus Lane Band
    if (state.phase === 'combat' && state.focusLane !== null && state.focusLane >= 0 && state.focusLane < m.lanes) {
      const fy = m.boardY + state.focusLane * m.cellH;
      ctx.fillStyle = 'rgba(34, 211, 238, 0.16)';
      ctx.fillRect(m.boardX, fy, m.boardW, m.cellH);
      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(m.boardX, fy, 6, m.cellH);
    }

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

    // 8. Auto / Optional-Lane Aim Sightline from Rail Command Cannon to Active Target
    const aimTarget = state.phase === 'combat' ? state.getAimTarget() : null;
    const isManualFocus = state.focusLane !== null;
    if (aimTarget) {
      this.drawLockSightline(
        ctx,
        m.boardX - 18,
        toLaneCenterY(state.railLane),
        toX(aimTarget.x),
        toLaneCenterY(aimTarget.lane),
        state.time,
        isManualFocus ? 'rgba(34, 211, 238, 0.85)' : 'rgba(250, 204, 21, 0.78)'
      );
    }

    // 9. Draw Mechas & Enemies Lane-by-Lane (Y-sorted cleanly!)
    const dominantBranch = state.dominantTalentBranch || 'default';
    const bossChargeBadges = [];
    let aimBadgePos = null;
    for (let l = 0; l < state.lanes; l++) {
      // Allies on lane l
      for (let c = 0; c < state.cols; c++) {
        const ally = state.grid[l][c];
        if (ally) {
          this.drawMecha(ctx, m, ally, toX, toLaneFootY, state.time, state.redOverdriveTimer > 0, dominantBranch);
        }
      }

      // Enemies on lane l
      const laneEnemies = state.enemies
        .filter((e) => e.hp > 0 && e.lane === l)
        .sort((a, b) => a.x - b.x);
      for (const e of laneEnemies) {
        const isAimed = Boolean(aimTarget && aimTarget.uid === e.uid);
        const badgePos = this.drawEnemy(ctx, m, e, toX, toLaneFootY, toLaneCenterY, state.time, isAimed, isManualFocus);
        if (isAimed) {
          aimBadgePos = {
            x: badgePos.x,
            y: badgePos.y,
            isBossCharging: Boolean(e.isBoss && e.charging),
          };
        }
        if (e.isBoss && e.charging) {
          bossChargeBadges.push({
            x: badgePos.x,
            y: badgePos.y,
            sec: Math.ceil(Math.max(0, e.chargeRemaining)),
            isAimed,
          });
        }
      }
    }

    // 10. Clickable / Auto-Claimable Parachute Airdrop (No word clutter!)
    if (state.airdrop) {
      const ad = state.airdrop;
      const ax = toX(ad.x) + Math.sin(ad.sway) * 8;
      const ay = toLaneCenterY(ad.lane) + ad.yOffset * m.cellH;
      this.drawAirdrop(ctx, ax, ay, ad.chip, state.time);
    }

    // 11. Combat VFX (Gattai Fusion, Shockwaves, Muzzle Flashes, Projectiles, Slashes, Chain Lightning, Beams, Flying Energy Orbs)
    if (state.gattaiAnims?.length > 0) {
      this.drawGattaiAnims(ctx, state.gattaiAnims, state.enemies, toX, toLaneCenterY, state.time);
    }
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
    if (state.chainArcs?.length > 0) {
      this.drawChainArcs(ctx, state.chainArcs, toX, toLaneCenterY);
    }
    for (const b of state.beams || []) {
      this.drawBeam(ctx, toX(b.x1), toLaneCenterY(b.lane1), toX(b.x2), toLaneCenterY(b.lane2), b, state.time, m);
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

    // 13. Pre-compute Single-Focus Active Target Prompt Callout layout so Boss Charge Badges never collide
    const showActivePrompt =
      state.phase === 'combat' &&
      (state.overheatTimer || 0) <= 0 &&
      Boolean(state.currentPrompt?.keys?.length);
    const promptLayout = showActivePrompt
      ? this.computeActivePromptLayout(ctx, m, state, aimBadgePos, isManualFocus)
      : null;

    // 13.5 Boss Charging Shield Alert Badges (clean & guaranteed non-overlapping with active prompt)
    for (const bc of bossChargeBadges) {
      this.drawBossChargeBadge(ctx, m.W, m.H, bc.x, bc.y, bc.sec, promptLayout);
    }

    // 13.8 Unmistakable Single-Focus On-Canvas Active Target Prompt Callout (high Z-order)
    if (promptLayout) {
      this.drawActivePromptBadge(ctx, promptLayout, state);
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
      this.drawTopPill(ctx, m.W, `🔥 過熱冷卻 ${sec} 秒`, 'rgba(194, 65, 12, 0.94)', '#fff');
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

    // 16. 0.5s Full-Screen Base Cannon Talent Cut-In (drawn outside shake transform)
    if (state.cannonCutin) {
      drawCannonCutin(ctx, m.W, m.H, state.cannonCutin);
    }
  }

  drawTopPill(ctx, W, text, bgColor, fgColor) {
    ctx.save();
    ctx.font = '800 13px "Noto Sans TC", sans-serif';
    const w = Math.max(170, ctx.measureText(text).width + 28);
    ctx.fillStyle = bgColor;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.lineWidth = 2;
    this.roundRect(ctx, W / 2 - w / 2, 4, w, 22, 11);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = fgColor;
    ctx.textAlign = 'center';
    ctx.fillText(text, W / 2, 19);
    ctx.restore();
  }

  // ============================================================
  // Part A: Offscreen-Cached Scenic Battlefield Map & Atmosphere
  // ============================================================
  drawStaticBackdropCached(ctx, m, themeKey, theme, state) {
    const bgImg = getSprite(`bg:${themeKey}`);
    const bgLoaded = Boolean(bgImg);
    const specialCells = state.stage?.specialCells || [];
    const baseEvo = state.baseEvoStage || 0;
    const specialSig = specialCells.map((sc) => `${sc.lane},${sc.col},${sc.type}`).join('|');
    const cacheKey = `${m.W}x${m.H}:${this.dpr}:${themeKey}:${m.lanes}x${m.cols}:${bgLoaded ? 1 : 0}:${baseEvo}:${specialSig}`;

    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      if (!this._bgCache) {
        this._bgCache = document.createElement('canvas');
      }
      if (this._bgCacheKey !== cacheKey) {
        const pw = Math.max(1, Math.round(m.W * this.dpr));
        const ph = Math.max(1, Math.round(m.H * this.dpr));
        if (this._bgCache.width !== pw || this._bgCache.height !== ph) {
          this._bgCache.width = pw;
          this._bgCache.height = ph;
        }
        const bctx = this._bgCache.getContext('2d');
        if (bctx) {
          bctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
          bctx.clearRect(0, 0, m.W, m.H);
          this.paintStaticBattlefield(bctx, m, themeKey, theme, bgImg, baseEvo, specialCells);
          this._bgCacheKey = cacheKey;
        }
      }
      if (this._bgCacheKey === cacheKey) {
        ctx.drawImage(this._bgCache, 0, 0, m.W, m.H);
        return;
      }
    }

    this.paintStaticBattlefield(ctx, m, themeKey, theme, bgImg, baseEvo, specialCells);
  }

  paintStaticBattlefield(ctx, m, themeKey, theme, bgImg, baseEvo, specialCells) {
    // (a) Full-canvas Stage WebP Backdrop (aspect-cover) or Rich Procedural Horizon Fallback
    if (bgImg) {
      const imgAspect = bgImg.naturalWidth / bgImg.naturalHeight;
      const canvasAspect = m.W / m.H;
      let dw = m.W;
      let dh = m.H;
      let dx = 0;
      let dy = 0;
      if (canvasAspect > imgAspect) {
        dw = m.W;
        dh = m.W / imgAspect;
        dy = (m.H - dh) * 0.35;
      } else {
        dh = m.H;
        dw = m.H * imgAspect;
        dx = (m.W - dw) * 0.5;
      }
      ctx.drawImage(bgImg, dx, dy, dw, dh);
    } else {
      this.drawProceduralBackdrop(ctx, m, themeKey, theme);
    }

    // Subtle top readability vignette so horizon pills & floating callouts always pop
    const topVignetteH = Math.max(54, m.boardY + 14);
    const topShade = ctx.createLinearGradient(0, 0, 0, topVignetteH);
    topShade.addColorStop(0, 'rgba(15, 23, 42, 0.22)');
    topShade.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = topShade;
    ctx.fillRect(0, 0, m.W, topVignetteH);

    // Subtle board-area atmospheric wash so sprites/projectiles/HP bars pop cleanly
    ctx.fillStyle = theme.boardWash;
    ctx.fillRect(m.boardX, m.boardY, m.boardW, m.boardH);

    // (b) Armored Left Fortress Bastion
    this.drawLeftBastion(ctx, m, themeKey, theme, baseEvo);

    // (c) Themed Right Invasion Frontier
    this.drawRightFrontier(ctx, m, themeKey, theme);

    // (d) Semi-Transparent Textured Tactical Grid Lanes & Outer Tactical Frame
    this.drawStaticTacticalGrid(ctx, m, themeKey, theme, specialCells);
  }

  drawProceduralBackdrop(ctx, m, themeKey, theme) {
    // 3-stop scenic sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, m.H);
    sky.addColorStop(0, theme.skyTop);
    sky.addColorStop(0.28, theme.skyMid);
    sky.addColorStop(0.62, theme.skyBot);
    sky.addColorStop(1, theme.groundFallback);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, m.W, m.H);

    // Celestial horizon glow disc (positioned off-center so it sits clear of top pill)
    const sunX = themeKey === 'fortress' ? m.W * 0.78 : m.W * 0.24;
    const sunY = Math.max(16, m.boardY * 0.48);
    ctx.fillStyle = themeKey === 'fortress' ? 'rgba(216, 180, 254, 0.2)' : 'rgba(254, 249, 195, 0.28)';
    ctx.beginPath();
    ctx.arc(sunX, sunY, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = themeKey === 'fortress' ? 'rgba(243, 232, 255, 0.42)' : 'rgba(254, 240, 138, 0.52)';
    ctx.beginPath();
    ctx.arc(sunX, sunY, 18, 0, Math.PI * 2);
    ctx.fill();

    const horizonY = m.boardY + 6;
    // Far layered silhouettes
    ctx.fillStyle = theme.horizonFar;
    ctx.beginPath();
    ctx.moveTo(0, horizonY);
    if (themeKey === 'canyon') {
      // Stepped mesas
      for (let x = 0; x <= m.W; x += 90) {
        const h = 14 + (Math.floor(x / 90) % 3) * 8;
        ctx.lineTo(x + 12, horizonY - h);
        ctx.lineTo(x + 68, horizonY - h);
        ctx.lineTo(x + 82, horizonY - 4);
      }
    } else if (themeKey === 'skybridge' || themeKey === 'port') {
      // Distant skyline towers / harbor cranes
      for (let x = 0; x <= m.W; x += 64) {
        const idx = Math.floor(x / 64);
        const h = 10 + ((idx * 19) % 22);
        ctx.lineTo(x + 6, horizonY - h);
        ctx.lineTo(x + 42, horizonY - h);
        ctx.lineTo(x + 46, horizonY - 5);
      }
    } else if (themeKey === 'fortress') {
      // Jagged citadel spires
      for (let x = 0; x <= m.W; x += 56) {
        const idx = Math.floor(x / 56);
        const h = 14 + ((idx * 17) % 20);
        ctx.lineTo(x + 28, horizonY - h);
        ctx.lineTo(x + 56, horizonY - 4);
      }
    } else {
      // Rolling meadow mountain ridges
      for (let x = 0; x <= m.W; x += 48) {
        const y = horizonY - 14 - Math.sin(x * 0.015 + 0.8) * 10 - Math.cos(x * 0.032) * 5;
        ctx.lineTo(x, y);
      }
    }
    ctx.lineTo(m.W, horizonY);
    ctx.closePath();
    ctx.fill();

    // Near horizon ridge
    ctx.fillStyle = theme.horizonNear;
    ctx.beginPath();
    ctx.moveTo(0, horizonY + 4);
    for (let x = 0; x <= m.W; x += 44) {
      const y = horizonY - 5 - Math.sin(x * 0.022 + 2.1) * 6;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(m.W, horizonY + 4);
    ctx.closePath();
    ctx.fill();
  }

  drawLeftBastion(ctx, m, themeKey, theme, baseEvo) {
    const bx = 0;
    const by = m.boardY - 6;
    const bw = m.boardX;
    const bh = m.boardH + 12;

    // Metallic dark armor bulkhead gradient
    const wallGrad = ctx.createLinearGradient(0, 0, bw, 0);
    wallGrad.addColorStop(0, theme.gateDark);
    wallGrad.addColorStop(0.68, theme.gateMid);
    wallGrad.addColorStop(1, theme.gateLight);
    ctx.fillStyle = wallGrad;
    ctx.fillRect(bx, by, bw, bh);

    // Subtle metallic vertical sheen & bevel highlight strip
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(4, by + 2, 3, bh - 4);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.fillRect(bx, by, bw, 3);

    // Evolved Base Emblem / Turret Cornice Motif along top-left bastion
    const corniceH = Math.min(24, Math.max(16, m.boardY - 12));
    const corniceY = Math.max(4, by - corniceH + 2);
    const corniceW = Math.max(44, bw - 2);
    ctx.fillStyle = theme.gateDark;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(2, by + 1);
    ctx.lineTo(2, corniceY + 5);
    ctx.lineTo(10, corniceY);
    ctx.lineTo(corniceW - 8, corniceY);
    ctx.lineTo(corniceW, corniceY + 7);
    ctx.lineTo(corniceW, by + 1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Cornice bevel highlight & evolution crest chevrons
    const crestColor = baseEvo >= 2 ? '#facc15' : baseEvo >= 1 ? '#38bdf8' : theme.railColor;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.fillRect(10, corniceY + 2, Math.max(12, corniceW - 22), 2);
    const emblemCx = corniceW * 0.46;
    const emblemCy = corniceY + corniceH * 0.56;
    ctx.fillStyle = crestColor;
    ctx.beginPath();
    ctx.moveTo(emblemCx, emblemCy - 6);
    ctx.lineTo(emblemCx + 9, emblemCy);
    ctx.lineTo(emblemCx, emblemCy + 5);
    ctx.lineTo(emblemCx - 9, emblemCy);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(emblemCx, emblemCy - 0.5, 2.2, 0, Math.PI * 2);
    ctx.fill();
    if (baseEvo >= 1) {
      // Twin armored flanking glow vents for evolved fortress
      ctx.fillStyle = crestColor;
      ctx.fillRect(emblemCx - 18, emblemCy - 2, 6, 3.5);
      ctx.fillRect(emblemCx + 12, emblemCy - 2, 6, 3.5);
    }

    // Per-lane horizontal armored rib plates & glowing sweeper launch bay portals
    const hazardW = 7;
    const bayRight = bw - hazardW - 2;
    for (let l = 0; l < m.lanes; l++) {
      const ly = m.boardY + l * m.cellH;
      // Recessed bay plate
      ctx.fillStyle = 'rgba(9, 13, 26, 0.36)';
      this.roundRect(ctx, 8, ly + 5, Math.max(16, bayRight - 10), m.cellH - 10, 6);
      ctx.fill();

      // Subtle glowing lane launch portal strip on inner edge
      ctx.fillStyle = theme.railColor;
      ctx.globalAlpha = 0.28;
      ctx.fillRect(bayRight - 4, ly + 10, 3.5, Math.max(10, m.cellH - 20));
      ctx.globalAlpha = 1;

      // Armored horizontal rib divider between lanes
      if (l > 0) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
        ctx.fillRect(0, ly - 2.5, bw - hazardW, 5);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
        ctx.fillRect(2, ly - 1.5, bw - hazardW - 4, 1.5);
      }
    }

    // Vertical hazard chevron trim along bastion wall edge (x = m.boardX - hazardW .. m.boardX)
    const hx = m.boardX - hazardW;
    ctx.save();
    ctx.beginPath();
    ctx.rect(hx, m.boardY, hazardW, m.boardH);
    ctx.clip();
    ctx.fillStyle = theme.hazardB;
    ctx.fillRect(hx, m.boardY, hazardW, m.boardH);
    ctx.fillStyle = theme.hazardA;
    for (let sy = m.boardY - hazardW; sy < m.boardY + m.boardH + hazardW; sy += 14) {
      ctx.beginPath();
      ctx.moveTo(hx, sy);
      ctx.lineTo(hx + hazardW, sy + 6);
      ctx.lineTo(hx + hazardW, sy + 12);
      ctx.lineTo(hx, sy + 6);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Crisp outer armor seam separating bastion from board
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.strokeRect(hx, m.boardY, hazardW, m.boardH);
  }

  drawRightFrontier(ctx, m, themeKey, theme) {
    const rx = m.boardX + m.boardW;
    const rw = m.rightPad;

    // Atmospheric dark gradient fade along right invasion frontier
    const grad = ctx.createLinearGradient(rx, 0, m.W, 0);
    grad.addColorStop(0, 'rgba(15, 23, 42, 0.14)');
    grad.addColorStop(0.55, theme.rightTint);
    grad.addColorStop(1, 'rgba(10, 14, 28, 0.74)');
    ctx.fillStyle = grad;
    ctx.fillRect(rx, m.boardY - 2, rw, m.boardH + 4);

    // Subtle vertical frontier boundary seam
    ctx.fillStyle = theme.rightChevron;
    ctx.globalAlpha = 0.35;
    ctx.fillRect(rx + 2, m.boardY, 2, m.boardH);
    ctx.globalAlpha = 1;

    // Per-lane enemy entry glow markers + directional warning double-chevrons («)
    const cx = rx + rw * 0.54;
    ctx.strokeStyle = theme.rightChevron;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let l = 0; l < m.lanes; l++) {
      const cy = m.boardY + (l + 0.5) * m.cellH;
      // Glowing lane entry node bar right at the right edge of the lane
      ctx.fillStyle = theme.rightChevron;
      ctx.globalAlpha = 0.24;
      ctx.beginPath();
      ctx.ellipse(rx + 6, cy, 8, Math.min(20, m.cellH * 0.28), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;

      // Crisp left-pointing double warning chevrons
      const ch = Math.min(9, m.cellH * 0.14);
      for (const ox of [-5, 5]) {
        ctx.beginPath();
        ctx.moveTo(cx + ox + 4, cy - ch);
        ctx.lineTo(cx + ox - 3, cy);
        ctx.lineTo(cx + ox + 4, cy + ch);
        ctx.stroke();
      }
    }
  }

  drawStaticTacticalGrid(ctx, m, themeKey, theme, specialCells) {
    // 1. Meadow top/bottom warm stone walkway edging (outside board frame)
    if (themeKey === 'meadow') {
      ctx.fillStyle = 'rgba(214, 211, 209, 0.72)';
      ctx.fillRect(m.boardX, m.boardY - 5, m.boardW, 5);
      ctx.fillRect(m.boardX, m.boardY + m.boardH, m.boardW, 5);
      ctx.fillStyle = 'rgba(120, 113, 108, 0.45)';
      for (let x = m.boardX + 24; x < m.boardX + m.boardW; x += 28) {
        ctx.fillRect(x, m.boardY - 5, 2, 5);
        ctx.fillRect(x, m.boardY + m.boardH, 2, 5);
      }
    }

    // 2. Semi-transparent themed tiles + deterministic micro-textures
    for (let l = 0; l < m.lanes; l++) {
      const y = m.boardY + l * m.cellH;
      for (let c = 0; c < m.cols; c++) {
        const x = m.boardX + c * m.cellW;
        ctx.fillStyle = (l + c) % 2 === 0 ? theme.tileA : theme.tileB;
        ctx.fillRect(x, y, m.cellW, m.cellH);

        // Subtle sunlit top inner bevel on every tile
        ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
        ctx.fillRect(x + 1, y + 1, m.cellW - 2, 2);

        // Theme-specific deterministic micro-textures
        const h1 = cellHash(l, c, 1);
        const h2 = cellHash(l, c, 2);
        const h3 = cellHash(l, c, 3);

        if (themeKey === 'meadow') {
          // Soft emerald turf strip & tiny grass blade tufts
          if (l % 2 === 0) {
            ctx.fillStyle = 'rgba(254, 249, 195, 0.08)';
            ctx.fillRect(x, y, m.cellW, m.cellH * 0.46);
          }
          ctx.strokeStyle = 'rgba(20, 83, 45, 0.34)';
          ctx.lineWidth = 1.4;
          for (let t = 0; t < 2; t++) {
            const gx = x + 10 + cellHash(l, c, 10 + t) * Math.max(8, m.cellW - 20);
            const gy = y + 14 + cellHash(l, c, 20 + t) * Math.max(8, m.cellH - 22);
            ctx.beginPath();
            ctx.moveTo(gx - 3, gy);
            ctx.lineTo(gx - 5, gy - 5);
            ctx.moveTo(gx, gy);
            ctx.lineTo(gx + 1, gy - 6);
            ctx.moveTo(gx + 3, gy);
            ctx.lineTo(gx + 5, gy - 4);
            ctx.stroke();
          }
        } else if (themeKey === 'canyon') {
          // Warm sandstone bevel seams & tiny mesa pebbles
          ctx.strokeStyle = 'rgba(124, 45, 18, 0.22)';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(x + 4, y + 4, m.cellW - 8, m.cellH - 8);
          ctx.fillStyle = 'rgba(124, 45, 18, 0.32)';
          const px = x + 10 + h1 * Math.max(8, m.cellW - 20);
          const py = y + 10 + h2 * Math.max(8, m.cellH - 20);
          ctx.beginPath();
          ctx.ellipse(px, py, 3.2, 1.8, h3 * 2, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(x + 12 + h2 * Math.max(8, m.cellW - 24), y + 12 + h3 * Math.max(8, m.cellH - 24), 1.6, 0, Math.PI * 2);
          ctx.fill();
        } else if (themeKey === 'skybridge') {
          // Sleek alloy deck plates with corner rivets & diagonal metal sheen
          if ((l + c) % 2 === 0) {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
            ctx.beginPath();
            ctx.moveTo(x + 2, y + 2);
            ctx.lineTo(x + m.cellW * 0.45, y + 2);
            ctx.lineTo(x + 2, y + m.cellH * 0.45);
            ctx.closePath();
            ctx.fill();
          }
          ctx.fillStyle = 'rgba(30, 41, 59, 0.42)';
          const inset = 6;
          ctx.fillRect(x + inset, y + inset, 2.2, 2.2);
          ctx.fillRect(x + m.cellW - inset - 2.2, y + inset, 2.2, 2.2);
          ctx.fillRect(x + inset, y + m.cellH - inset - 2.2, 2.2, 2.2);
          ctx.fillRect(x + m.cellW - inset - 2.2, y + m.cellH - inset - 2.2, 2.2, 2.2);
        } else if (themeKey === 'port') {
          // Weathered harbor concrete seam & subtle stipple + maritime left/right edge trim
          ctx.strokeStyle = 'rgba(15, 23, 42, 0.16)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x + 6, y + m.cellH * (0.35 + h1 * 0.3));
          ctx.lineTo(x + m.cellW - 6, y + m.cellH * (0.35 + h1 * 0.3));
          ctx.stroke();
          ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
          ctx.fillRect(x + 8 + h2 * Math.max(8, m.cellW - 16), y + 8 + h3 * Math.max(8, m.cellH - 16), 2.5, 2.5);
          if (c === 0 || c === m.cols - 1) {
            const ex = c === 0 ? x + 2 : x + m.cellW - 6;
            ctx.fillStyle = 'rgba(250, 204, 21, 0.65)';
            ctx.fillRect(ex, y + 4, 4, m.cellH * 0.38);
            ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
            ctx.fillRect(ex, y + m.cellH * 0.52, 4, m.cellH * 0.38);
          }
        } else if (themeKey === 'fortress') {
          // Medium-slate armored obsidian deck plates with recessed corner brackets
          ctx.strokeStyle = 'rgba(15, 23, 42, 0.34)';
          ctx.lineWidth = 1.5;
          const bLen = 8;
          ctx.beginPath();
          ctx.moveTo(x + 5, y + 5 + bLen);
          ctx.lineTo(x + 5, y + 5);
          ctx.lineTo(x + 5 + bLen, y + 5);
          ctx.moveTo(x + m.cellW - 5 - bLen, y + m.cellH - 5);
          ctx.lineTo(x + m.cellW - 5, y + m.cellH - 5);
          ctx.lineTo(x + m.cellW - 5, y + m.cellH - 5 - bLen);
          ctx.stroke();
          if (h1 > 0.55) {
            ctx.fillStyle = 'rgba(244, 63, 94, 0.22)';
            ctx.fillRect(x + m.cellW * 0.5 - 6, y + m.cellH - 5, 12, 2);
          }
        }

        // Crisp cell border
        ctx.strokeStyle = theme.tileBorder;
        ctx.lineWidth = 1;
        ctx.strokeRect(x, y, m.cellW, m.cellH);
      }
    }

    // 3. Static recessed energy socket beneath special terrain cells
    for (const sc of specialCells) {
      if (sc.lane < 0 || sc.lane >= m.lanes || sc.col < 0 || sc.col >= m.cols) continue;
      const sx = m.boardX + sc.col * m.cellW;
      const sy = m.boardY + sc.lane * m.cellH;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
      this.roundRect(ctx, sx + 4, sy + 4, m.cellW - 8, m.cellH - 8, 7);
      ctx.fill();
    }

    // 4. Crisp Lane Separator Rails with subtle depth bevels
    for (let l = 1; l < m.lanes; l++) {
      const ly = m.boardY + l * m.cellH;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.38)';
      ctx.fillRect(m.boardX, ly - 1.5, m.boardW, 3);
      ctx.fillStyle = theme.laneRail;
      ctx.fillRect(m.boardX, ly - 0.5, m.boardW, 1.5);
    }

    // 5. Polished Outer Tactical Frame (#0f172a outer + metallic accent inner rim + corner brackets)
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3.5;
    ctx.strokeRect(m.boardX, m.boardY, m.boardW, m.boardH);

    ctx.strokeStyle = theme.frameAccent;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(m.boardX + 2, m.boardY + 2, m.boardW - 4, m.boardH - 4);
    ctx.globalAlpha = 1;

    // Corner armored bracket accents
    ctx.strokeStyle = theme.frameAccent;
    ctx.lineWidth = 2.5;
    const cb = 12;
    const x0 = m.boardX;
    const y0 = m.boardY;
    const x1 = m.boardX + m.boardW;
    const y1 = m.boardY + m.boardH;
    ctx.beginPath();
    ctx.moveTo(x0, y0 + cb);
    ctx.lineTo(x0, y0);
    ctx.lineTo(x0 + cb, y0);
    ctx.moveTo(x1 - cb, y0);
    ctx.lineTo(x1, y0);
    ctx.lineTo(x1, y0 + cb);
    ctx.moveTo(x0, y1 - cb);
    ctx.lineTo(x0, y1);
    ctx.lineTo(x0 + cb, y1);
    ctx.moveTo(x1 - cb, y1);
    ctx.lineTo(x1, y1);
    ctx.lineTo(x1, y1 - cb);
    ctx.stroke();
  }

  drawAmbientAtmosphere(ctx, m, themeKey, time) {
    // Single save/restore, zero shadowBlur, deterministic motion from state.time
    ctx.save();
    const skyH = Math.max(24, m.boardY - 4);

    if (themeKey === 'meadow') {
      // 3 slow drifting cel-shaded clouds in upper skyline
      ctx.fillStyle = 'rgba(255, 255, 255, 0.44)';
      for (let i = 0; i < 3; i++) {
        const cx = ((i * 340 + time * (7 + i * 2.4)) % (m.W + 140)) - 70;
        const cy = 12 + (i % 2) * 11;
        ctx.beginPath();
        ctx.arc(cx, cy, 11, 0, Math.PI * 2);
        ctx.arc(cx + 12, cy - 3, 14, 0, Math.PI * 2);
        ctx.arc(cx + 25, cy, 10, 0, Math.PI * 2);
        ctx.fill();
      }
      // 6 soft drifting golden sunlit motes
      ctx.fillStyle = '#fef08a';
      for (let i = 0; i < 6; i++) {
        const mx = m.boardX + (((i * 173 + time * (12 + (i % 3) * 4)) % m.boardW) + m.boardW) % m.boardW;
        const my = m.boardY + ((i * 67 + Math.sin(time * 1.4 + i * 1.9) * 18) % m.boardH + m.boardH) % m.boardH;
        ctx.globalAlpha = 0.24 + (Math.sin(time * 2.5 + i * 1.7) * 0.5 + 0.5) * 0.24;
        ctx.beginPath();
        ctx.arc(mx, my, 2.2 + (i % 2) * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (themeKey === 'canyon') {
      // 3 warm sunset clouds
      ctx.fillStyle = 'rgba(255, 237, 213, 0.42)';
      for (let i = 0; i < 3; i++) {
        const cx = ((i * 360 + time * (6 + i * 2.2)) % (m.W + 160)) - 80;
        const cy = 13 + (i % 2) * 10;
        ctx.beginPath();
        ctx.arc(cx, cy, 10, 0, Math.PI * 2);
        ctx.arc(cx + 14, cy - 2, 13, 0, Math.PI * 2);
        ctx.arc(cx + 28, cy + 1, 9, 0, Math.PI * 2);
        ctx.fill();
      }
      // 6 drifting amber dust specks
      ctx.fillStyle = '#fdba74';
      for (let i = 0; i < 6; i++) {
        const dx = m.boardX + (((i * 191 + time * (22 + (i % 3) * 6)) % m.boardW) + m.boardW) % m.boardW;
        const dy = m.boardY + ((i * 79 + Math.sin(time * 1.9 + i * 2.1) * 12) % m.boardH + m.boardH) % m.boardH;
        ctx.globalAlpha = 0.26 + (Math.sin(time * 3 + i) * 0.5 + 0.5) * 0.22;
        ctx.beginPath();
        ctx.arc(dx, dy, 2 + (i % 2) * 0.8, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (themeKey === 'skybridge') {
      // 4 drifting high-altitude clouds
      ctx.fillStyle = 'rgba(248, 250, 252, 0.44)';
      for (let i = 0; i < 4; i++) {
        const cx = ((i * 270 + time * (10 + i * 2.5)) % (m.W + 150)) - 75;
        const cy = 11 + (i % 2) * 12;
        ctx.beginPath();
        ctx.arc(cx, cy, 10, 0, Math.PI * 2);
        ctx.arc(cx + 13, cy - 3, 12, 0, Math.PI * 2);
        ctx.arc(cx + 26, cy, 9, 0, Math.PI * 2);
        ctx.fill();
      }
      // Subtle pulsing cyan deck node dots along top/bottom bridge frame
      ctx.fillStyle = '#38bdf8';
      for (let c = 0; c <= m.cols; c++) {
        const nx = m.boardX + c * m.cellW;
        const a = 0.24 + (Math.sin(time * 3.6 - c * 0.6) * 0.5 + 0.5) * 0.3;
        ctx.globalAlpha = a;
        ctx.beginPath();
        ctx.arc(nx, m.boardY, 2.8, 0, Math.PI * 2);
        ctx.arc(nx, m.boardY + m.boardH, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (themeKey === 'port') {
      // Twinkling starlight dots in top sky
      ctx.fillStyle = '#e0f2fe';
      for (let i = 0; i < 12; i++) {
        const sx = (i * 97 + 41) % m.W;
        const sy = 6 + ((i * 23) % Math.max(12, skyH - 6));
        ctx.globalAlpha = 0.22 + (Math.sin(time * 2.6 + i * 1.4) * 0.5 + 0.5) * 0.32;
        ctx.beginPath();
        ctx.arc(sx, sy, 1.3 + (i % 2) * 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
      // Gentle harbor beacon glints in upper skyline
      const beaconPulse = 0.22 + (Math.sin(time * 3.2) * 0.5 + 0.5) * 0.32;
      ctx.globalAlpha = beaconPulse;
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(m.W * 0.86, Math.max(12, skyH * 0.52), 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.22 + (Math.cos(time * 2.4) * 0.5 + 0.5) * 0.3;
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(m.W * 0.17, Math.max(12, skyH * 0.58), 3.4, 0, Math.PI * 2);
      ctx.fill();
    } else if (themeKey === 'fortress') {
      // Twinkling violet stars in top sky
      ctx.fillStyle = '#e9d5ff';
      for (let i = 0; i < 14; i++) {
        const sx = (i * 89 + 29) % m.W;
        const sy = 5 + ((i * 19) % Math.max(12, skyH - 5));
        ctx.globalAlpha = 0.24 + (Math.sin(time * 3.1 + i * 1.3) * 0.5 + 0.5) * 0.3;
        ctx.beginPath();
        ctx.arc(sx, sy, 1.4 + (i % 2) * 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
      // 6 slow-rising glowing ember specks near the right invasion edge
      const emberStartX = m.boardX + m.boardW * 0.82;
      const emberSpanW = Math.max(24, m.W - emberStartX - 6);
      for (let i = 0; i < 6; i++) {
        const ex = emberStartX + ((i * 29 + Math.sin(time * 1.8 + i * 1.5) * 10) % emberSpanW + emberSpanW) % emberSpanW;
        const travel = (time * (16 + (i % 3) * 6) + i * 54) % (m.boardH + 16);
        const ey = m.boardY + m.boardH - travel;
        ctx.fillStyle = i % 2 === 0 ? '#fb923c' : '#e879f9';
        ctx.globalAlpha = 0.28 + (1 - travel / (m.boardH + 16)) * 0.26;
        ctx.beginPath();
        ctx.arc(ex, ey, 2.2 + (i % 2) * 0.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  drawGridDynamic(ctx, m, theme, state) {
    ctx.save();
    for (let l = 0; l < m.lanes; l++) {
      const y = m.boardY + l * m.cellH;
      const sweeperUsed = state.sweepers?.[l]?.state === 'used';
      for (let c = 0; c < m.cols; c++) {
        const sc = state.getSpecialCell(l, c);
        if (!sc) continue;
        const x = m.boardX + c * m.cellW;
        const isAmp = sc.type === 'amplify';
        ctx.fillStyle = isAmp ? 'rgba(250, 204, 21, 0.24)' : 'rgba(56, 189, 248, 0.24)';
        this.roundRect(ctx, x + 4, y + 4, m.cellW - 8, m.cellH - 8, 7);
        ctx.fill();
        ctx.strokeStyle = isAmp ? '#facc15' : '#38bdf8';
        ctx.lineWidth = 2;
        ctx.stroke();

        if (!state.grid[l][c] && sc.label) {
          ctx.font = '900 11px "Noto Sans TC", sans-serif';
          const lw = Math.min(m.cellW - 10, Math.max(44, ctx.measureText(sc.label).width + 10));
          const lx = x + m.cellW / 2;
          const ly = y + m.cellH - 19;
          ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
          this.roundRect(ctx, lx - lw / 2, ly, lw, 15, 6);
          ctx.fill();
          ctx.fillStyle = isAmp ? '#fde047' : '#7dd3fc';
          ctx.textAlign = 'center';
          ctx.fillText(sc.label, lx, ly + 11.5);
        }
      }

      // Red danger strip on left edge if this lane's sweeper was already consumed
      if (sweeperUsed) {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.24)';
        ctx.fillRect(m.boardX, y, m.cellW * 0.25, m.cellH);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(m.boardX, y, 4, m.cellH);
      }
    }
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

          const sprite = getMechaSprite(card.def.id, card.evoStage || 0, card.form || null);
          if (sprite && ok) {
            const drawSize = Math.min(m.cellW * 0.85, m.cellH * 0.86) * card.def.scale;
            const previewHoverLift = card.def.id === 'ace' ? Math.max(10, Math.round(m.cellH * 0.14)) : 0;
            ctx.globalAlpha = 0.55;
            ctx.drawImage(sprite, x + m.cellW / 2 - drawSize / 2, y + m.cellH * 0.88 - drawSize - previewHoverLift, drawSize, drawSize);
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

  drawMecha(ctx, m, u, toX, toLaneFootY, time, overdrive, dominantBranch = 'default') {
    const cx = toX(u.dashAnim > 0 ? u.x + (u.dashX - u.x) * Math.sin((u.dashAnim / 0.32) * Math.PI) : u.x);
    const footY = toLaneFootY(u.lane);
    const id = u.def.id;
    const isLowHover = id === 'ace';
    const hoverLift = isLowHover ? Math.max(10, Math.round(m.cellH * 0.14)) : 0;
    const bob = isLowHover ? Math.sin(time * 4.2 + u.uid) * 4.2 : Math.sin(time * 5 + u.uid) * 2.2;
    const bodyY = bob - hoverLift;
    const evoScale = u.evoStage >= 2 ? 1.12 : u.evoStage >= 1 ? 1.06 : 1.0;
    const drawSize = Math.min(m.cellW * 0.88, m.cellH * 0.92) * u.def.scale * evoScale;
    const sprite = getMechaSprite(u.def.id, u.evoStage || 0, u.form || null);

    // Distinct per-mecha attack animation curves (lunge, recoil, tilt, squash/stretch, hover rise)
    const atkP = u.attackAnim > 0 ? Math.sin(Math.min(1, u.attackAnim / 0.34) * Math.PI) : 0;
    let offsetX = 0;
    let offsetY = 0;
    let tilt = isLowHover ? Math.sin(time * 4.2 + u.uid) * 0.025 : 0;
    let sx = 1;
    let sy = 1;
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
        if (id === 'ace') tilt = -atkP * 0.04;
        sx = 1 + atkP * 0.08;
        sy = 1 + atkP * 0.08;
      }
    }

    ctx.save();
    ctx.translate(cx + offsetX, footY);

    // Ground shadow (low-hovering Ace casts a softer, dynamically scaled shadow on the tile)
    const hoverHeight = isLowHover ? Math.max(0, hoverLift - bob) : 0;
    const shadowScale = isLowHover ? Math.max(0.54, 0.8 - hoverHeight / 110) : 1;
    ctx.fillStyle = isLowHover ? 'rgba(15, 23, 42, 0.18)' : 'rgba(15, 23, 42, 0.24)';
    ctx.beginPath();
    ctx.ellipse(0, 0, drawSize * 0.36 * shadowScale, 6 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Ace low-altitude golden levitation field on tile
    if (isLowHover) {
      const auraPulse = 0.94 + Math.sin(time * 4.2 + u.uid) * 0.06;
      ctx.fillStyle = 'rgba(254, 240, 138, 0.16)';
      ctx.beginPath();
      ctx.ellipse(0, -1, drawSize * 0.34 * auraPulse, 6.5 * auraPulse, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.65)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, -1, drawSize * 0.38, 7.2, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = 'rgba(254, 240, 138, 0.18)';
      ctx.beginPath();
      ctx.moveTo(-drawSize * 0.16 * shadowScale, -1);
      ctx.lineTo(-drawSize * 0.1, bodyY + 2);
      ctx.lineTo(drawSize * 0.1, bodyY + 2);
      ctx.lineTo(drawSize * 0.16 * shadowScale, -1);
      ctx.closePath();
      ctx.fill();
    }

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
      ctx.arc(0, -drawSize * 0.5 + bodyY + offsetY, drawSize * (0.42 + atkP * 0.16), 0, Math.PI * 2);
      ctx.stroke();
    }

    // Cel-shaded golden wing-jet plume & drifting starlight motes for low-hovering Ace
    if (isLowHover) {
      const flicker = 0.8 + Math.sin(time * 22 + u.uid * 3) * 0.2;
      const flameLen = (drawSize * 0.16 + atkP * 8) * flicker;
      const jetX = -drawSize * 0.18;
      const jetY = -drawSize * 0.32 + bodyY + offsetY;

      ctx.fillStyle = '#f59e0b';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(jetX + 3, jetY - 4);
      ctx.lineTo(jetX - flameLen, jetY + 6);
      ctx.lineTo(jetX + 4, jetY + 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.moveTo(jetX + 2, jetY - 1.8);
      ctx.lineTo(jetX - flameLen * 0.55, jetY + 4);
      ctx.lineTo(jetX + 3, jetY + 3.8);
      ctx.closePath();
      ctx.fill();

      for (let i = 0; i < 3; i++) {
        const phase = (time * 1.35 + i * 0.33 + u.uid * 0.19) % 1;
        const mx = -drawSize * (0.12 + i * 0.08) - phase * 16;
        const my = -drawSize * 0.24 + bodyY + offsetY + phase * 15 + Math.sin(time * 6 + i * 2) * 2;
        const r = 2.6 * (1 - phase * 0.55);
        ctx.fillStyle = i % 2 === 0 ? '#fef08a' : '#fda4af';
        ctx.beginPath();
        ctx.moveTo(mx, my - r);
        ctx.lineTo(mx + r * 0.8, my);
        ctx.lineTo(mx, my + r);
        ctx.lineTo(mx - r * 0.8, my);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Apply tilt & squash/stretch around feet pivot
    ctx.save();
    ctx.translate(0, offsetY);
    if (tilt !== 0) ctx.rotate(tilt);
    ctx.scale(sx, sy);

    const popScale = u.chargeGlow > 0 ? 1.08 : u.deployFlash > 0 ? 1 + u.deployFlash * 0.35 : 1.0;
    const sW = drawSize * popScale;
    const sH = drawSize * popScale;
    const armamentOpts = { centerY: -sH * 0.44 + bodyY, drawSize: sW, time, uid: u.uid };
    drawTalentArmamentBack(ctx, dominantBranch, armamentOpts);
    if (sprite) {
      ctx.drawImage(sprite, -sW / 2, -sH + sH * 0.06 + bodyY, sW, sH);
    } else {
      ctx.fillStyle = u.def.color;
      ctx.fillRect(-sW * 0.3, -sH * 0.8 + bodyY, sW * 0.6, sH * 0.75);
    }
    drawTalentArmamentFront(ctx, dominantBranch, armamentOpts);

    // Hit flash or charge pulse
    if (u.hitFlash > 0) {
      ctx.globalAlpha = 0.45;
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(0, -sH * 0.45 + bodyY, sW * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // Yokai Freeze Ice Block overlay
    if (u.freezeTimer > 0) {
      const ix = -sW * 0.4;
      const iy = -sH * 0.92 + bodyY;
      const iw = sW * 0.8;
      const ih = sH * 0.86;
      ctx.fillStyle = 'rgba(56, 189, 248, 0.44)';
      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.rect(ix, iy, iw, ih);
      ctx.fill();
      ctx.stroke();
    }

    // Yokai Burning Flame overlay (+ rising embers)
    if (u.burnTimer > 0) {
      const flBaseY = -sH * 0.08 + bodyY;
      for (let i = -2; i <= 2; i++) {
        const fx = i * sW * 0.13;
        const sway = Math.sin(time * 20 + i * 1.7 + u.uid) * 3;
        const fh = sH * (0.26 + (i === 0 ? 0.1 : 0) + Math.sin(time * 24 + i * 2 + u.uid) * 0.06);
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.moveTo(fx - 6, flBaseY);
        ctx.quadraticCurveTo(fx + sway * 0.5, flBaseY - fh, fx + 6, flBaseY);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#fb923c';
        ctx.beginPath();
        ctx.moveTo(fx - 3.5, flBaseY);
        ctx.quadraticCurveTo(fx + sway * 0.4, flBaseY - fh * 0.72, fx + 3.5, flBaseY);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.moveTo(fx - 1.8, flBaseY);
        ctx.quadraticCurveTo(fx, flBaseY - fh * 0.42, fx + 1.8, flBaseY);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Yokai Temporary Defense Disabled (防禦失效) Shattered Shield Ring
    if (u.defBreakTimer > 0) {
      ctx.strokeStyle = '#ff5ca8';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(0, -sH * 0.46 + bodyY, sW * 0.4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Yokai Row-Lightning Shock (感電麻痺) golden sparks
    if (u.shockTimer > 0) {
      const sr = sW * 0.34;
      const jit = Math.sin(time * 46 + u.uid) * 3.5;
      ctx.strokeStyle = '#f5d936';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-sr, -sH * 0.5 + bodyY + jit);
      ctx.lineTo(-sr * 0.25, -sH * 0.62 + bodyY - jit);
      ctx.lineTo(sr * 0.25, -sH * 0.38 + bodyY + jit);
      ctx.lineTo(sr, -sH * 0.52 + bodyY - jit);
      ctx.stroke();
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

  drawChainArcs(ctx, arcs, toX, toLaneCenterY) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const ca of arcs) {
      const alpha = Math.max(0, ca.life / ca.maxLife);
      const x1 = toX(ca.x1);
      const y1 = toLaneCenterY(ca.lane1);
      const x2 = toX(ca.x2);
      const y2 = toLaneCenterY(ca.lane2);
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = '#7436b8';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      for (let i = 1; i < 4; i++) {
        const t = i / 4;
        ctx.lineTo(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t + (i % 2 === 0 ? 10 : -11));
      }
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.strokeStyle = ca.color || '#f5d936';
      ctx.lineWidth = 4.5;
      ctx.stroke();
      ctx.strokeStyle = '#fefce8';
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }
    ctx.restore();
  }

  drawGattaiAnims(ctx, anims, enemies, toX, toLaneCenterY, time) {
    ctx.save();
    for (const anim of anims) {
      const p = Math.min(1, anim.elapsed / Math.max(0.05, anim.duration));
      const cx = toX(anim.targetX);
      const cy = toLaneCenterY(anim.targetLane);
      const ringR = 50 - p * 16 + Math.sin(time * 24) * 3;
      ctx.globalAlpha = 0.8;
      ctx.strokeStyle = '#d4af37';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
      ctx.stroke();
      for (const uid of anim.memberUids) {
        const m = enemies.find((e) => e.uid === uid && e.hp > 0);
        if (!m) continue;
        ctx.strokeStyle = '#d4af37';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(toX(m.x), toLaneCenterY(m.lane));
        ctx.lineTo(cx, cy);
        ctx.stroke();
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      const coreR = 12 + p * 26;
      ctx.fillStyle = '#4a1c40';
      ctx.beginPath();
      ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#d4af37';
      ctx.beginPath();
      ctx.arc(cx, cy, coreR * 0.65, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawEnemy(ctx, m, e, toX, toLaneFootY, toLaneCenterY, time, isAimed, isManualFocus = false) {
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

    if (sprite) {
      ctx.drawImage(sprite, -drawSize / 2, spriteTopY, drawSize, drawSize);
    } else {
      ctx.fillStyle = e.def.color;
      ctx.fillRect(-drawSize * 0.35, spriteTopY + drawSize * 0.15, drawSize * 0.7, drawSize * 0.7);
    }

    // Crisp Cel-Shaded Aim Reticle on current active target (gold = auto threat, cyan = manual lane)
    if (isAimed) {
      const pulse = 1 + Math.sin(time * 9) * 0.07;
      const r = drawSize * 0.42 * pulse;
      const ry = spriteTopY + drawSize * 0.5;
      const aimColor = isManualFocus ? '#22d3ee' : '#facc15';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, ry, r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = aimColor;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, ry, r, 0, Math.PI * 2);
      ctx.stroke();

      // 4 crosshair ticks
      const tickIn = r * 0.72;
      const tickOut = r * 1.18;
      ctx.beginPath();
      ctx.moveTo(0, ry - tickOut);
      ctx.lineTo(0, ry - tickIn);
      ctx.moveTo(0, ry + tickIn);
      ctx.lineTo(0, ry + tickOut);
      ctx.moveTo(-tickOut, ry);
      ctx.lineTo(-tickIn, ry);
      ctx.moveTo(tickIn, ry);
      ctx.lineTo(tickOut, ry);
      ctx.stroke();
    }

    // Status Tint (Hit Flash / Stun Freeze / Armored Shield Glow)
    if (e.hitFlash > 0) {
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, spriteTopY + drawSize * 0.48, drawSize * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    } else if (e.freezeTimer > 0) {
      const ix = -drawSize * 0.4;
      const iy = spriteTopY + drawSize * 0.08;
      const iw = drawSize * 0.8;
      const ih = drawSize * 0.84;
      ctx.fillStyle = 'rgba(34, 211, 238, 0.44)';
      ctx.strokeStyle = '#67e8f9';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(ix + iw * 0.14, iy);
      ctx.lineTo(ix + iw * 0.86, iy);
      ctx.lineTo(ix + iw, iy + ih * 0.24);
      ctx.lineTo(ix + iw * 0.94, iy + ih);
      ctx.lineTo(ix + iw * 0.06, iy + ih);
      ctx.lineTo(ix, iy + ih * 0.24);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = 'rgba(224, 242, 254, 0.56)';
      ctx.beginPath();
      ctx.moveTo(ix + iw * 0.2, iy + ih * 0.12);
      ctx.lineTo(ix + iw * 0.42, iy + ih * 0.12);
      ctx.lineTo(ix + iw * 0.18, iy + ih * 0.66);
      ctx.lineTo(ix + iw * 0.08, iy + ih * 0.52);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#a5f3fc';
      ctx.strokeStyle = '#0891b2';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(ix + iw * 0.22, iy + 2);
      ctx.lineTo(ix + iw * 0.34, iy - 9);
      ctx.lineTo(ix + iw * 0.46, iy + 2);
      ctx.moveTo(ix + iw * 0.62, iy + 2);
      ctx.lineTo(ix + iw * 0.74, iy - 8);
      ctx.lineTo(ix + iw * 0.84, iy + 2);
      ctx.fill();
      ctx.stroke();
    } else if (e.stunTimer > 0) {
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = '#22d3ee';
      ctx.beginPath();
      ctx.arc(0, spriteTopY + drawSize * 0.48, drawSize * 0.36, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    if (e.burnTimer > 0) {
      const flBaseY = spriteTopY + drawSize * 0.88;
      for (let i = -1; i <= 1; i++) {
        const fx = i * drawSize * 0.22;
        const fh = drawSize * (0.26 + Math.sin(time * 22 + i * 2.1 + (e.uid || 0)) * 0.06);
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.moveTo(fx - 6, flBaseY);
        ctx.quadraticCurveTo(fx - 3.5, flBaseY - fh * 0.6, fx, flBaseY - fh);
        ctx.quadraticCurveTo(fx + 3.5, flBaseY - fh * 0.6, fx + 6, flBaseY);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.moveTo(fx - 3, flBaseY);
        ctx.quadraticCurveTo(fx, flBaseY - fh * 0.56, fx + 3, flBaseY);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Mark Badges right beside enemy (🔥 Burn / ⛓️ Chain / 🎯 Aim / 🛡️ Armor)
    const marks = [];
    if (e.burnMark > 0 || e.burnTimer > 0) marks.push('🔥');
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

  drawAirdrop(ctx, x, y, chip, time) {
    ctx.save();
    ctx.translate(x, y);

    // Pulsing clickable golden halo (signals player can click it directly or finish a word!)
    const ringR = 26 + Math.sin(time * 7) * 3;
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 6, ringR, 0, Math.PI * 2);
    ctx.stroke();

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
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.5;
    this.roundRect(ctx, -16, -2, 32, 26, 6);
    ctx.fill();
    ctx.stroke();

    ctx.font = '700 16px "Noto Sans TC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(chip.icon, 0, 17 + Math.sin(time * 6) * 1.5);

    // Compact chip label pill below crate
    const label = chip.badge;
    ctx.font = '900 12px "Noto Sans TC", sans-serif';
    const lw = Math.max(54, ctx.measureText(label).width + 14);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2;
    this.roundRect(ctx, -lw / 2, 28, lw, 20, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fde047';
    ctx.fillText(label, 0, 42);
    ctx.restore();
  }

  drawLockSightline(ctx, x1, y1, x2, y2, time, strokeColor = 'rgba(250, 204, 21, 0.78)') {
    ctx.save();
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 2.5;
    ctx.setLineDash([8, 6]);
    ctx.lineDashOffset = -time * 48;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();
  }

  drawBeam(ctx, x1, y1, x2, y2, b, time = 0, m = null) {
    if (b.megaCompanion) return;
    if (isMegaCannonBeam(b)) {
      const W = m?.W || this.width;
      const H = m?.H || this.height;
      const cy = m ? m.boardY + m.boardH * 0.5 : H * 0.52;
      const startX = m ? m.boardX - 8 : x1;
      drawMegaCannonBeam(
        ctx,
        W,
        H,
        startX,
        cy,
        W + 48,
        cy,
        { ...b, centerY: cy, muzzleY: cy },
        time
      );
      return;
    }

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
      // Enlarged rotating spiky cast-iron olive mortar bomb with sulfur plasma glow
      const r = 12;
      ctx.rotate(time * 12);
      ctx.fillStyle = 'rgba(253, 224, 71, 0.34)';
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = p.color || '#556b43';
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
      ctx.fillStyle = p.accent || '#fde047';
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

  computeActivePromptLayout(ctx, m, state, aimBadgePos, isManualFocus) {
    const prompt = state.currentPrompt;
    if (!prompt || !prompt.keys || prompt.keys.length === 0) return null;

    const keys = prompt.keys;
    const progress = Math.max(0, Math.min(keys.length, prompt.progress || 0));
    const hasWordLabel = Boolean(prompt.wordLabel);
    const chipGap = 5;

    ctx.save();
    let wordW = 0;
    if (hasWordLabel) {
      ctx.font = '900 22px "Noto Sans TC", sans-serif';
      wordW = Math.ceil(ctx.measureText(prompt.wordLabel).width);
    }

    const chips = [];
    let keysRowW = 0;
    for (let i = 0; i < keys.length; i++) {
      const isNext = i === progress;
      const label = keys[i].label || '';
      ctx.font = isNext ? '900 20px "Noto Sans TC", sans-serif' : '900 16px "Noto Sans TC", sans-serif';
      const tw = ctx.measureText(label).width;
      const cw = isNext ? Math.max(32, Math.ceil(tw) + 14) : Math.max(28, Math.ceil(tw) + 12);
      const ch = isNext ? 32 : 28;
      chips.push({ label, cw, ch, isDone: i < progress, isNext });
      keysRowW += cw + (i > 0 ? chipGap : 0);
    }
    ctx.restore();

    const padX = 12;
    const padY = 8;
    const wordH = hasWordLabel ? 26 : 0;
    const wordGap = hasWordLabel ? 5 : 0;
    const rowH = 32;
    const w = Math.max(keysRowW, wordW) + padX * 2;
    const h = padY * 2 + wordH + wordGap + rowH;
    const hasTarget = Boolean(aimBadgePos);
    const pointerH = hasTarget ? 9 : 0;

    // Anchor cleanly above locked-on enemy (shifting above boss charge badge if charging)
    // or near upper-center of the board when no enemy is on screen yet.
    const rawCenterX = hasTarget ? aimBadgePos.x : m.boardX + m.boardW * 0.5;
    const rawTopY = hasTarget
      ? (aimBadgePos.isBossCharging ? aimBadgePos.y - 30 - h - pointerH : aimBadgePos.y - h - pointerH - 2)
      : m.boardY + 34 - h * 0.5;

    const minCenterX = m.boardX + w / 2 + 6;
    const maxCenterX = m.W - w / 2 - 6;
    const badgeX = minCenterX <= maxCenterX
      ? Math.max(minCenterX, Math.min(maxCenterX, rawCenterX))
      : m.boardX + (m.W - m.boardX) * 0.5;
    const minTopY = 32;
    const maxTopY = Math.max(minTopY, m.H - h - 8 - pointerH);
    const badgeY = Math.max(minTopY, Math.min(maxTopY, rawTopY));

    const bx = badgeX - w / 2;
    const borderColor = aimBadgePos?.isBossCharging
      ? '#ef4444'
      : isManualFocus
        ? '#22d3ee'
        : '#facc15';

    return {
      prompt,
      chips,
      keysRowW,
      chipGap,
      hasWordLabel,
      wordH,
      wordGap,
      rowH,
      padY,
      w,
      h,
      bx,
      badgeX,
      badgeY,
      left: bx,
      right: bx + w,
      top: badgeY,
      bottom: badgeY + h + pointerH,
      hasTarget,
      pointerH,
      pointerTipX: hasTarget ? Math.max(bx + 16, Math.min(bx + w - 16, aimBadgePos.x)) : badgeX,
      borderColor,
    };
  }

  drawActivePromptBadge(ctx, layout, state) {
    const {
      prompt,
      chips,
      keysRowW,
      chipGap,
      hasWordLabel,
      wordH,
      wordGap,
      rowH,
      padY,
      w,
      h,
      bx,
      badgeX,
      badgeY,
      hasTarget,
      pointerH,
      pointerTipX,
      borderColor,
    } = layout;

    const pulseA = 0.24 + (Math.sin((state.time || 0) * 7) * 0.5 + 0.5) * 0.34;
    const r = 12;

    ctx.save();

    // Subtle pulsing outer attention ring (zero shadowBlur!)
    ctx.globalAlpha = pulseA;
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 5;
    this.roundRect(ctx, bx - 4, badgeY - 4, w + 8, h + 8, r + 4);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Downward pointer triangle (drawn with crisp dark outer outline + bright rim)
    if (hasTarget) {
      const py = badgeY + h;
      ctx.fillStyle = borderColor;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 4;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(pointerTipX - 8, py - 2);
      ctx.lineTo(pointerTipX + 8, py - 2);
      ctx.lineTo(pointerTipX, py + pointerH);
      ctx.closePath();
      ctx.stroke();
      ctx.fill();
    }

    // Main capsule: dark outer outline + deep high-contrast navy fill + bright status border
    ctx.fillStyle = 'rgba(11, 18, 36, 0.94)';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 6.5;
    this.roundRect(ctx, bx, badgeY, w, h, r);
    ctx.stroke();
    ctx.fill();

    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 2.8;
    this.roundRect(ctx, bx, badgeY, w, h, r);
    ctx.stroke();

    // Seamless pointer inner fill over bottom border edge
    if (hasTarget) {
      const py = badgeY + h;
      ctx.fillStyle = 'rgba(11, 18, 36, 0.94)';
      ctx.beginPath();
      ctx.moveTo(pointerTipX - 5.5, py - 2.5);
      ctx.lineTo(pointerTipX + 5.5, py - 2.5);
      ctx.lineTo(pointerTipX, py + pointerH - 3.5);
      ctx.closePath();
      ctx.fill();
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Bold radiant word label (e.g., 火箭 / 飛)
    if (hasWordLabel) {
      ctx.font = '900 22px "Noto Sans TC", sans-serif';
      const wy = badgeY + padY + wordH * 0.5;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 4;
      ctx.lineJoin = 'round';
      ctx.strokeText(prompt.wordLabel, badgeX, wy);
      ctx.fillStyle = '#fef08a';
      ctx.fillText(prompt.wordLabel, badgeX, wy);
    }

    // Individual key chips
    let curX = badgeX - keysRowW * 0.5;
    const rowCenterY = badgeY + padY + wordH + wordGap + rowH * 0.5;

    for (let i = 0; i < chips.length; i++) {
      const chip = chips[i];
      const cy = rowCenterY - chip.ch * 0.5;

      if (chip.isDone) {
        ctx.fillStyle = '#22c55e';
        this.roundRect(ctx, curX, cy, chip.cw, chip.ch, 7);
        ctx.fill();
        ctx.font = '900 16px "Noto Sans TC", sans-serif';
        ctx.fillStyle = '#052e16';
        ctx.fillText(chip.label, curX + chip.cw * 0.5, rowCenterY + 0.5);
      } else if (chip.isNext) {
        const enlarge = Boolean(state.enlargeHint);
        ctx.fillStyle = enlarge ? '#ef4444' : '#facc15';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.5;
        this.roundRect(ctx, curX, cy, chip.cw, chip.ch, 8);
        ctx.fill();
        ctx.stroke();
        ctx.font = '900 20px "Noto Sans TC", sans-serif';
        ctx.fillStyle = enlarge ? '#ffffff' : '#0f172a';
        ctx.fillText(chip.label, curX + chip.cw * 0.5, rowCenterY + 0.5);
      } else {
        ctx.fillStyle = '#334155';
        this.roundRect(ctx, curX, cy, chip.cw, chip.ch, 7);
        ctx.fill();
        ctx.font = '900 16px "Noto Sans TC", sans-serif';
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(chip.label, curX + chip.cw * 0.5, rowCenterY + 0.5);
      }

      curX += chip.cw + chipGap;
    }

    ctx.restore();
  }

  drawBossChargeBadge(ctx, W, H, x, y, sec, avoidRect = null) {
    const label = `⚠️ 快破盾 ${sec} 秒`;
    ctx.save();
    ctx.font = '900 13px "Noto Sans TC", sans-serif';
    const w = Math.max(88, ctx.measureText(label).width + 18);
    const h = 24;
    const bx = Math.max(w / 2 + 8, Math.min(W - w / 2 - 8, x));
    let by = Math.max(h + 26, Math.min(H - 8, y));

    if (avoidRect) {
      const overlapsX = bx + w / 2 > avoidRect.left - 4 && bx - w / 2 < avoidRect.right + 4;
      const overlapsY = by > avoidRect.top - 4 && by - h < avoidRect.bottom + 4;
      if (overlapsX && overlapsY) {
        if (avoidRect.bottom + h + 6 <= H - 6) {
          by = avoidRect.bottom + h + 6;
        } else if (avoidRect.top - 6 >= h + 28) {
          by = avoidRect.top - 6;
        }
      }
    }

    ctx.fillStyle = 'rgba(153, 27, 27, 0.96)';
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2.5;
    this.roundRect(ctx, bx - w / 2, by - h, w, h, 9);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fef08a';
    ctx.textAlign = 'center';
    ctx.fillText(label, bx, by - 7);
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
