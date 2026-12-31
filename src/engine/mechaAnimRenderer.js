// Shared 3-Stage Keyframe Mecha Attack Animation, Per-Mecha Dynamic Body VFX,
// Attack-Pose Frame-2 Key Resolver & High-Contrast Status Effect Overlays
// Shared by Classic (renderer.js) and PvZ Defense (rendererPvz.js).
// Performance invariants: zero shadowBlur, zero per-frame object allocations in hot loops,
// headless-safe (no window/document/Image dependency).

// ============================================================================
// 1. Attack-Pose Frame-2 Sprite Key Helpers (used by sprites.js & unit tests)
// ============================================================================

const ATK_SPRITE_RE = /mecha_([a-z0-9_]+)_atk\.webp$/i;

/**
 * Parse a drop-in attack-pose sprite filepath into its canonical sprite cache key.
 * Supported filenames under src/assets/sprites/:
 *   mecha_<id>_atk.webp              -> ally:<id>:atk
 *   mecha_<id>_evo_atk.webp          -> ally:<id>:evo:atk
 *   mecha_<id>_humanoid_atk.webp     -> ally:<id>:humanoid:atk
 *   mecha_<id>_humanoid_evo_atk.webp -> ally:<id>:humanoid_evo:atk
 *   mecha_combine_<name>_atk.webp    -> ally:combine_<name>:atk
 */
export function parseMechaAttackSpritePath(filePath) {
  if (typeof filePath !== 'string') return null;
  const match = ATK_SPRITE_RE.exec(filePath);
  if (!match) return null;
  const stem = match[1].toLowerCase();
  if (stem.startsWith('combine_')) {
    return `ally:${stem}:atk`;
  }
  if (stem.endsWith('_humanoid_evo') && stem.length > 13) {
    return `ally:${stem.slice(0, -13)}:humanoid_evo:atk`;
  }
  if (stem.endsWith('_humanoid') && stem.length > 9) {
    return `ally:${stem.slice(0, -9)}:humanoid:atk`;
  }
  if (stem.endsWith('_evo') && stem.length > 4) {
    return `ally:${stem.slice(0, -4)}:evo:atk`;
  }
  return `ally:${stem}:atk`;
}

/**
 * Return ordered fallback cache keys for a mecha's Frame-2 attack pose sprite,
 * preserving form boundaries (humanoid never falls back to beast attack pose).
 */
export function getMechaAttackFallbackKeys(unitId, baseKey) {
  const exact = `${baseKey}:atk`;
  if (baseKey.endsWith(':humanoid_evo')) {
    return [exact, `ally:${unitId}:humanoid:atk`];
  }
  if (baseKey.endsWith(':evo')) {
    return [exact, `ally:${unitId}:atk`];
  }
  return [exact];
}

// ============================================================================
// 2. 3-Stage Keyframe Attack Profiles (7 Base Mechas w/ Dual Forms + 9 Combiners)
// ============================================================================

export const WINDUP_END = 0.24;
export const STRIKE_SNAP_END = 0.34;
export const STRIKE_END = 0.60;
export const POSE_HOLD_END = 0.66;

/**
 * Each profile specifies:
 * - wX, wY, wTilt, wSx, wSy: Windup anticipation offsets (px at 96px base scale, rad, scale deltas)
 * - sX, sY, sTilt, sSx, sSy: Peak Strike burst offsets
 * - diveX, diveY, diveTilt:  Additional aerial dive offsets when diveAnim > 0
 * - fx:                      Dynamic body VFX style identifier
 * - primary, accent, glow:   Cel-shaded palette colors for body VFX
 */
export const MECHA_ATTACK_PROFILES = {
  // ---- 7 Base Mechas (including dual humanoid / beast forms) ----
  'shield:humanoid': {
    id: 'shield:humanoid',
    wX: -6, wY: 3, wTilt: -0.06, wSx: -0.05, wSy: 0.05,
    sX: 18, sY: -1, sTilt: 0.11, sSx: 0.11, sSy: -0.06,
    fx: 'shield_ram',
    primary: '#0284c7', accent: '#ff9f1c', glow: '#bae6fd',
  },
  'shield:beast': {
    id: 'shield:beast',
    wX: -9, wY: 5, wTilt: -0.09, wSx: -0.07, wSy: -0.05,
    sX: 24, sY: 3, sTilt: 0.19, sSx: 0.14, sSy: -0.09,
    fx: 'horn_charge',
    primary: '#0284c7', accent: '#ff9f1c', glow: '#fef08a',
  },
  'beam:humanoid': {
    id: 'beam:humanoid',
    wX: 4, wY: -2, wTilt: 0.05, wSx: 0.04, wSy: -0.03,
    sX: -12, sY: 1, sTilt: -0.11, sSx: -0.07, sSy: 0.07,
    fx: 'sniper_recoil',
    primary: '#16a34a', accent: '#bef264', glow: '#dcfce7',
  },
  'beam:beast': {
    id: 'beam:beast',
    wX: -8, wY: 6, wTilt: -0.09, wSx: 0.08, wSy: -0.09,
    sX: 15, sY: -10, sTilt: 0.14, sSx: 0.11, sSy: 0.05,
    fx: 'raptor_pounce',
    primary: '#16a34a', accent: '#bef264', glow: '#ecfccb',
  },
  'falcon:beast': {
    id: 'falcon:beast',
    wX: -9, wY: -7, wTilt: -0.11, wSx: -0.05, wSy: 0.07,
    sX: 19, sY: 4, sTilt: 0.18, sSx: 0.11, sSy: -0.04,
    diveX: 22, diveY: 18, diveTilt: 0.2,
    fx: 'sonic_wings',
    primary: '#eab308', accent: '#6366f1', glow: '#fef08a',
  },
  'falcon:humanoid': {
    id: 'falcon:humanoid',
    wX: -10, wY: -4, wTilt: -0.10, wSx: -0.05, wSy: 0.06,
    sX: 17, sY: -4, sTilt: 0.16, sSx: 0.10, sSy: -0.04,
    diveX: 20, diveY: 15, diveTilt: 0.18,
    fx: 'jet_dash',
    primary: '#eab308', accent: '#6366f1', glow: '#c7d2fe',
  },
  'missile:beast': {
    id: 'missile:beast',
    wX: 5, wY: -6, wTilt: 0.09, wSx: -0.05, wSy: 0.09,
    sX: -15, sY: 6, sTilt: -0.15, sSx: 0.13, sSy: -0.10,
    fx: 'volcano_recoil',
    primary: '#f97316', accent: '#ff4d1a', glow: '#fef08a',
  },
  'missile:humanoid': {
    id: 'missile:humanoid',
    wX: 4, wY: 3, wTilt: 0.05, wSx: 0.05, wSy: -0.05,
    sX: -12, sY: 5, sTilt: -0.12, sSx: 0.10, sSy: -0.08,
    fx: 'artillery_vent',
    primary: '#f97316', accent: '#38bdf8', glow: '#e0f2fe',
  },
  saber: {
    id: 'saber',
    wX: -11, wY: 5, wTilt: -0.14, wSx: -0.06, wSy: -0.06,
    sX: 30, sY: -2, sTilt: 0.25, sSx: 0.15, sSy: -0.06,
    fx: 'iaido_dash',
    primary: '#ef4444', accent: '#67e8f9', glow: '#ffffff',
  },
  'funnel:humanoid': {
    id: 'funnel:humanoid',
    wX: -4, wY: -5, wTilt: -0.05, wSx: -0.04, wSy: 0.05,
    sX: 5, sY: -13, sTilt: -0.07, sSx: 0.10, sSy: 0.08,
    fx: 'star_wings',
    primary: '#c026d3', accent: '#f472b6', glow: '#fbcfe8',
  },
  'funnel:beast': {
    id: 'funnel:beast',
    wX: -6, wY: -4, wTilt: -0.07, wSx: -0.06, wSy: 0.04,
    sX: 10, sY: -14, sTilt: 0.12, sSx: 0.12, sSy: 0.08,
    fx: 'phoenix_wings',
    primary: '#c026d3', accent: '#fde047', glow: '#fbcfe8',
  },
  ace: {
    id: 'ace',
    wX: -4, wY: -6, wTilt: -0.05, wSx: -0.04, wSy: 0.06,
    sX: 8, sY: -15, sTilt: -0.07, sSx: 0.11, sSy: 0.10,
    fx: 'royal_wings',
    primary: '#f59e0b', accent: '#fef08a', glow: '#ffffff',
  },

  // ---- 9 Tri-Class Combiners ----
  combine_aegisblade: {
    id: 'combine_aegisblade',
    wX: -10, wY: -3, wTilt: -0.11, wSx: -0.06, wSy: 0.06,
    sX: 24, sY: -8, sTilt: 0.18, sSx: 0.13, sSy: -0.04,
    fx: 'aegis_cleave_fx',
    primary: '#1d4ed8', accent: '#38e8ff', glow: '#fef08a',
  },
  combine_railcannon: {
    id: 'combine_railcannon',
    wX: 5, wY: 4, wTilt: 0.06, wSx: 0.06, wSy: -0.06,
    sX: -17, sY: 6, sTilt: -0.14, sSx: 0.12, sSy: -0.10,
    fx: 'dual_rail_vent',
    primary: '#ea580c', accent: '#84cc16', glow: '#fef08a',
  },
  combine_skywing: {
    id: 'combine_skywing',
    wX: -9, wY: -8, wTilt: -0.12, wSx: -0.05, wSy: 0.06,
    sX: 16, sY: -10, sTilt: 0.12, sSx: 0.11, sSy: 0.05,
    diveX: 18, diveY: 14, diveTilt: 0.18,
    fx: 'prism_wings',
    primary: '#9333ea', accent: '#f042c8', glow: '#fef08a',
  },
  combine_magmasaur: {
    id: 'combine_magmasaur',
    wX: -11, wY: 6, wTilt: -0.11, wSx: -0.06, wSy: -0.06,
    sX: 22, sY: 4, sTilt: 0.16, sSx: 0.15, sSy: -0.09,
    fx: 'magma_charge',
    primary: '#d9531e', accent: '#ffb703', glow: '#fef08a',
  },
  combine_skyphoenix: {
    id: 'combine_skyphoenix',
    wX: -10, wY: -8, wTilt: -0.10, wSx: -0.06, wSy: 0.06,
    sX: 20, sY: -14, sTilt: 0.17, sSx: 0.13, sSy: 0.07,
    diveX: 24, diveY: 20, diveTilt: 0.22,
    fx: 'thunder_phoenix_wings',
    primary: '#f2b705', accent: '#e11d8a', glow: '#fef08a',
  },
  combine_jadewyvern: {
    id: 'combine_jadewyvern',
    wX: 5, wY: 4, wTilt: 0.09, wSx: 0.06, wSy: -0.05,
    sX: -14, sY: -6, sTilt: -0.13, sSx: 0.10, sSy: 0.05,
    fx: 'jade_rail_wings',
    primary: '#0f9d7a', accent: '#a3e635', glow: '#fefce8',
  },
  combine_dragoon: {
    id: 'combine_dragoon',
    wX: -13, wY: 6, wTilt: -0.13, wSx: -0.07, wSy: -0.06,
    sX: 31, sY: -4, sTilt: 0.22, sSx: 0.16, sSy: -0.07,
    fx: 'dragoon_blitz',
    primary: '#dc2638', accent: '#38f6ff', glow: '#fde047',
  },
  combine_rexarmor: {
    id: 'combine_rexarmor',
    wX: -7, wY: -4, wTilt: -0.09, wSx: -0.05, wSy: 0.06,
    sX: 18, sY: 2, sTilt: 0.11, sSx: 0.13, sSy: -0.06,
    fx: 'rex_core_blast',
    primary: '#e85d04', accent: '#a8e024', glow: '#fef08a',
  },
  combine_hawkpaladin: {
    id: 'combine_hawkpaladin',
    wX: -11, wY: -6, wTilt: -0.11, wSx: -0.05, wSy: 0.06,
    sX: 22, sY: 4, sTilt: 0.20, sSx: 0.12, sSy: -0.04,
    diveX: 26, diveY: 20, diveTilt: 0.24,
    fx: 'paladin_wings',
    primary: '#0369a1', accent: '#7c3aed', glow: '#f2b705',
  },
};

const DEFAULT_ATTACK_PROFILE = {
  id: 'default',
  wX: -5, wY: 2, wTilt: -0.05, wSx: -0.04, wSy: 0.04,
  sX: 12, sY: 0, sTilt: 0.08, sSx: 0.08, sSy: -0.04,
  fx: 'shield_ram',
  primary: '#38bdf8', accent: '#facc15', glow: '#ffffff',
};

export function getMechaAttackProfile(typeId, form = null) {
  if (form) {
    const formKey = `${typeId}:${form}`;
    if (MECHA_ATTACK_PROFILES[formKey]) return MECHA_ATTACK_PROFILES[formKey];
  }
  if (MECHA_ATTACK_PROFILES[typeId]) return MECHA_ATTACK_PROFILES[typeId];
  const fallbackForm =
    typeId === 'falcon' || typeId === 'missile' ? `${typeId}:beast` : `${typeId}:humanoid`;
  return MECHA_ATTACK_PROFILES[fallbackForm] || DEFAULT_ATTACK_PROFILE;
}

export function createMechaAttackAnimState() {
  return {
    active: false,
    phase: 'idle',
    progress: 0,
    windup: 0,
    strike: 0,
    rebound: 0,
    drive: 0,
    vfxAlpha: 0,
    useAttackPose: false,
    offsetX: 0,
    offsetY: 0,
    tilt: 0,
    sx: 1,
    sy: 1,
    diveP: 0,
    profile: DEFAULT_ATTACK_PROFILE,
  };
}

/**
 * Evaluate continuous 3-stage keyframe attack body animation into reusable `out` struct:
 *   Stage 1 [0.00, 0.24): Windup / Anticipation (蓄力前搖)
 *   Stage 2 [0.24, 0.60): Burst Strike / Impact Hold (爆發擊發) + Frame-2 pose hook
 *   Stage 3 [0.60, 1.00]: Elastic Spring Recovery (彈性回正)
 *
 * @param {string} typeId
 * @param {string|null} form
 * @param {number} attackAnim     Remaining attackAnim timer (1 -> 0 in Classic, max -> 0 in PvZ)
 * @param {number} attackAnimMax  Starting attackAnim value (1 in Classic, 0.34 in PvZ)
 * @param {number} diveAnim       Optional aerial diveAnim (Classic flyers)
 * @param {number} motionScale    Scale factor relative to 96px reference (e.g. drawSize / 96)
 * @param {object} [out]          Optional reusable state object for zero allocations
 */
export function evaluateMechaAttackAnim(
  typeId,
  form = null,
  attackAnim = 0,
  attackAnimMax = 1,
  diveAnim = 0,
  motionScale = 1,
  out = null
) {
  const st = out || createMechaAttackAnimState();
  const profile = getMechaAttackProfile(typeId, form);
  st.profile = profile;

  const safeMax = attackAnimMax > 0.001 ? attackAnimMax : 1;
  const clampedScale = Math.max(0.55, Math.min(1.45, motionScale || 1));
  const diveP = diveAnim > 0 ? Math.sin(Math.min(1, diveAnim) * Math.PI) : 0;
  st.diveP = diveP;

  if (attackAnim <= 0) {
    st.active = diveP > 0;
    st.phase = 'idle';
    st.progress = 0;
    st.windup = 0;
    st.strike = 0;
    st.rebound = 0;
    st.drive = 0;
    st.vfxAlpha = 0;
    st.useAttackPose = false;
    st.offsetX = (profile.diveX || 0) * diveP * clampedScale;
    st.offsetY = (profile.diveY || 0) * diveP * clampedScale;
    st.tilt = (profile.diveTilt || 0) * diveP;
    st.sx = 1;
    st.sy = 1;
    return st;
  }

  const p = Math.max(0, Math.min(1, 1 - attackAnim / safeMax));
  st.active = true;
  st.progress = p;

  let windup = 0;
  let strike = 0;
  let rebound = 0;
  let drive = 0;
  let phase = 'idle';
  let vfxAlpha = 0;

  if (p < WINDUP_END) {
    // Stage 1: Anticipation coil (smooth ease-out into peak coiled tension)
    phase = 'windup';
    const t = p / WINDUP_END;
    windup = Math.sin(t * Math.PI * 0.5);
    vfxAlpha = windup * 0.65;
  } else if (p < STRIKE_END) {
    // Stage 2: Fast snap from windup into explosive strike peak + impact tension hold
    phase = 'strike';
    if (p < STRIKE_SNAP_END) {
      const u = (p - WINDUP_END) / (STRIKE_SNAP_END - WINDUP_END);
      const snap = Math.sin(u * Math.PI * 0.5);
      windup = 1 - snap;
      strike = snap;
      drive = snap;
      vfxAlpha = 0.65 + snap * 0.35;
    } else {
      const u = (p - STRIKE_SNAP_END) / (STRIKE_END - STRIKE_SNAP_END);
      // Holds strong strike silhouette (1.0 -> 0.55) for crisp impact readability
      strike = 1 - 0.45 * (u * u);
      drive = strike;
      vfxAlpha = 1 - 0.35 * u;
    }
  } else {
    // Stage 3: Damped elastic spring recovery back to fighting stance (C0 continuous at 0.55)
    phase = 'recover';
    const r = (p - STRIKE_END) / (1 - STRIKE_END);
    const decay = Math.pow(1 - r, 1.25);
    drive = 0.55 * decay * Math.cos(r * Math.PI * 1.5);
    rebound = Math.max(0, -drive);
    strike = Math.max(0, drive);
    vfxAlpha = Math.max(0, (1 - r * 1.65) * 0.65);
  }

  st.phase = phase;
  st.windup = windup;
  st.strike = strike;
  st.rebound = rebound;
  st.drive = drive;
  st.vfxAlpha = vfxAlpha;
  st.useAttackPose = p >= WINDUP_END && p < POSE_HOLD_END;

  st.offsetX = (profile.wX * windup + profile.sX * drive + (profile.diveX || 0) * diveP) * clampedScale;
  st.offsetY = (profile.wY * windup + profile.sY * drive + (profile.diveY || 0) * diveP) * clampedScale;
  st.tilt = profile.wTilt * windup + profile.sTilt * drive + (profile.diveTilt || 0) * diveP;
  st.sx = 1 + profile.wSx * windup + profile.sSx * drive;
  st.sy = 1 + profile.wSy * windup + profile.sSy * drive;

  return st;
}

// ============================================================================
// 3. Per-Mecha Dynamic Body VFX (Back & Front Layers — Zero shadowBlur!)
// ============================================================================

function drawDeployedWings(ctx, cx, cy, drawSize, intensity, primary, accent, glow, style) {
  const spread = (0.42 + intensity * 0.44) * drawSize;
  const height = (0.28 + intensity * 0.24) * drawSize;
  const featherCount = style === 'royal' ? 3 : style === 'prism' ? 2 : 2;
  ctx.globalAlpha = Math.min(0.92, 0.32 + intensity * 0.62);

  for (let side = -1; side <= 1; side += 2) {
    // Upper sweeping wing blade
    for (let f = 0; f < featherCount; f++) {
      const fScale = 1 - f * 0.24;
      const tipX = cx - drawSize * 0.08 + side * spread * fScale;
      const tipY = cy - height * (0.65 - f * 0.34);
      const baseX = cx - drawSize * 0.06;
      const baseY = cy - drawSize * 0.04 + f * drawSize * 0.09;

      ctx.fillStyle = f % 2 === 0 ? primary : accent;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(baseX, baseY - 5);
      ctx.quadraticCurveTo(
        baseX + side * spread * 0.56 * fScale,
        tipY - height * 0.25,
        tipX,
        tipY
      );
      ctx.quadraticCurveTo(
        baseX + side * spread * 0.42 * fScale,
        baseY + height * 0.14,
        baseX,
        baseY + 7
      );
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Bright inner plasma spine
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.moveTo(baseX, baseY - 2);
      ctx.quadraticCurveTo(
        baseX + side * spread * 0.46 * fScale,
        tipY - height * 0.08,
        tipX * 0.78 + baseX * 0.22,
        tipY * 0.8 + baseY * 0.2
      );
      ctx.lineTo(baseX, baseY + 3);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function drawBoosterFlare(ctx, x, y, len, halfH, outerCol, innerCol, angle = 0) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const tipX = x - len * cos;
  const tipY = y - len * sin;
  const nx = -sin * halfH;
  const ny = cos * halfH;

  ctx.fillStyle = outerCol;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x + nx, y + ny);
  ctx.lineTo(tipX, tipY);
  ctx.lineTo(x - nx, y - ny);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = innerCol;
  ctx.beginPath();
  ctx.moveTo(x + nx * 0.52, y + ny * 0.52);
  ctx.lineTo(x - len * 0.58 * cos, y - len * 0.58 * sin);
  ctx.lineTo(x - nx * 0.52, y - ny * 0.52);
  ctx.closePath();
  ctx.fill();
}

/**
 * Draw dynamic body VFX BEHIND the mecha sprite during 3-stage attack (afterimages,
 * deploying light wings, thruster bursts, windup charge rings).
 * Caller already translated to mecha anchor and applied offsetY/tilt/scale.
 */
export function drawMechaAttackFxBack(ctx, animState, opts) {
  if (!animState || (!animState.active && animState.diveP <= 0)) return;
  const { sprite, drawSize, spriteOffsetY, centerY, time = 0, uid = 0 } = opts;
  const { profile, windup, strike, vfxAlpha, diveP } = animState;
  const fx = profile.fx;
  const burst = Math.max(strike, diveP * 0.8);

  // 1. Windup Charge Halo / Tension Ring (蓄力前搖聚能環)
  if (windup > 0.08) {
    const ringR = drawSize * (0.52 - windup * 0.16);
    ctx.globalAlpha = windup * 0.72;
    ctx.strokeStyle = profile.accent;
    ctx.lineWidth = 2.4 + windup * 1.6;
    ctx.beginPath();
    ctx.arc(0, centerY, ringR, 0, Math.PI * 2);
    ctx.stroke();

    // 4 inward converging charge sparks
    ctx.fillStyle = profile.glow;
    for (let i = 0; i < 4; i++) {
      const ang = time * 5 + (i * Math.PI) / 2 + uid;
      const sr = ringR + 4;
      const sx = Math.cos(ang) * sr;
      const sy = centerY + Math.sin(ang) * sr;
      ctx.beginPath();
      ctx.arc(sx, sy, 2.6 + windup * 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  if (burst <= 0.05 && vfxAlpha <= 0.05) return;
  const alpha = Math.max(vfxAlpha, diveP * 0.75);

  // 2. Speed Ghost Afterimages (殘影) for Dash / Pounce / Charge / Cavalry / Blitz units
  if (
    sprite &&
    burst > 0.12 &&
    (fx === 'iaido_dash' ||
      fx === 'dragoon_blitz' ||
      fx === 'horn_charge' ||
      fx === 'raptor_pounce' ||
      fx === 'jet_dash' ||
      fx === 'aegis_cleave_fx' ||
      fx === 'jade_rail_wings' ||
      fx === 'rex_core_blast' ||
      fx === 'paladin_wings' ||
      fx === 'prism_wings')
  ) {
    const count = fx === 'iaido_dash' || fx === 'dragoon_blitz' ? 2 : 1;
    const stepX = fx === 'jade_rail_wings' ? 12 : -15;
    for (let i = 1; i <= count; i++) {
      ctx.globalAlpha = Math.min(0.42, burst * (0.38 / i));
      ctx.drawImage(sprite, -drawSize / 2 + stepX * i * burst, spriteOffsetY, drawSize, drawSize);
    }
    ctx.globalAlpha = 1;
  }

  // 3. Light-Wing Deployment (光翼展開) for Aerial / Phoenix / Sovereign / Paladin / Wyvern units
  if (
    fx === 'sonic_wings' ||
    fx === 'star_wings' ||
    fx === 'phoenix_wings' ||
    fx === 'royal_wings' ||
    fx === 'prism_wings' ||
    fx === 'thunder_phoenix_wings' ||
    fx === 'jade_rail_wings' ||
    fx === 'paladin_wings'
  ) {
    const wingStyle =
      fx === 'royal_wings' || fx === 'thunder_phoenix_wings'
        ? 'royal'
        : fx === 'prism_wings'
          ? 'prism'
          : 'sleek';
    drawDeployedWings(
      ctx,
      0,
      centerY - drawSize * 0.04,
      drawSize,
      Math.max(burst, windup * 0.35),
      profile.primary,
      profile.accent,
      profile.glow,
      wingStyle
    );
  }

  // 4. Thruster / Counter-Recoil Booster Exhaust Flames (噴口焰)
  if (
    burst > 0.1 &&
    (fx === 'shield_ram' ||
      fx === 'sniper_recoil' ||
      fx === 'volcano_recoil' ||
      fx === 'artillery_vent' ||
      fx === 'dual_rail_vent' ||
      fx === 'jet_dash' ||
      fx === 'sonic_wings' ||
      fx === 'magma_charge' ||
      fx === 'dragoon_blitz' ||
      fx === 'rex_core_blast')
  ) {
    const flicker = 0.82 + Math.sin(time * 42 + uid) * 0.18;
    const len = drawSize * (0.26 + burst * 0.28) * flicker;
    const halfH = drawSize * (0.06 + burst * 0.04);
    ctx.globalAlpha = Math.min(0.95, alpha);

    if (fx === 'volcano_recoil' || fx === 'dual_rail_vent' || fx === 'artillery_vent') {
      // Twin dorsal / back counter-recoil vents angled backward-up & backward-down
      drawBoosterFlare(ctx, -drawSize * 0.22, centerY - drawSize * 0.14, len, halfH, profile.primary, profile.glow, 0.32);
      drawBoosterFlare(ctx, -drawSize * 0.22, centerY + drawSize * 0.10, len * 0.85, halfH * 0.85, profile.accent, '#ffffff', -0.25);
    } else if (fx === 'rex_core_blast' || fx === 'magma_charge') {
      drawBoosterFlare(ctx, -drawSize * 0.28, centerY - drawSize * 0.06, len * 1.15, halfH * 1.15, profile.primary, profile.glow, 0.14);
      drawBoosterFlare(ctx, -drawSize * 0.26, centerY + drawSize * 0.14, len * 0.9, halfH * 0.9, profile.accent, '#fef08a', -0.18);
    } else {
      drawBoosterFlare(ctx, -drawSize * 0.26, centerY + drawSize * 0.05, len, halfH, profile.accent, profile.glow, 0);
    }
    ctx.globalAlpha = 1;
  }

  // 5. High-Speed Motion Wake Lines behind dashers
  if (
    burst > 0.15 &&
    (fx === 'iaido_dash' || fx === 'dragoon_blitz' || fx === 'raptor_pounce' || fx === 'horn_charge')
  ) {
    ctx.globalAlpha = Math.min(0.88, alpha);
    ctx.strokeStyle = profile.accent;
    ctx.lineWidth = 2.6;
    for (let i = -1; i <= 1; i++) {
      const ly = centerY + i * drawSize * 0.16;
      const lineLen = drawSize * (0.34 + (i === 0 ? 0.16 : 0)) * burst;
      ctx.beginPath();
      ctx.moveTo(-drawSize * 0.26, ly);
      ctx.lineTo(-drawSize * 0.26 - lineLen, ly);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
}

/**
 * Draw dynamic weapon/energy impact VFX IN FRONT of the mecha sprite during 3-stage attack
 * (hex shield burst, horn shock cone, sniper lens, rail accelerator rings, chest vortex, crown rays).
 */
export function drawMechaAttackFxFront(ctx, animState, opts) {
  if (!animState || (!animState.active && animState.diveP <= 0)) return;
  const { drawSize, spriteOffsetY, centerY, time = 0, uid = 0 } = opts;
  const { profile, windup, strike, vfxAlpha, diveP } = animState;
  const fx = profile.fx;
  const burst = Math.max(strike, diveP * 0.75);

  // Windup front glint (sword star / sniper lens / chest core / horn spark)
  if (windup > 0.15) {
    const gx = fx === 'rex_core_blast' ? drawSize * 0.08 : drawSize * 0.32;
    const gy = fx === 'rex_core_blast' ? centerY + drawSize * 0.02 : centerY - drawSize * 0.04;
    const r = (5 + windup * 9) * (drawSize / 96);
    ctx.globalAlpha = windup * 0.9;
    ctx.fillStyle = profile.glow;
    ctx.strokeStyle = profile.accent;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(gx, gy - r * 1.45);
    ctx.lineTo(gx + r * 0.34, gy - r * 0.34);
    ctx.lineTo(gx + r * 1.45, gy);
    ctx.lineTo(gx + r * 0.34, gy + r * 0.34);
    ctx.lineTo(gx, gy + r * 1.45);
    ctx.lineTo(gx - r * 0.34, gy + r * 0.34);
    ctx.lineTo(gx - r * 1.45, gy);
    ctx.lineTo(gx - r * 0.34, gy - r * 0.34);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  if (burst <= 0.08) return;
  const alpha = Math.max(vfxAlpha, diveP * 0.75);
  ctx.globalAlpha = Math.min(0.95, alpha);

  if (fx === 'shield_ram' || fx === 'aegis_cleave_fx' || fx === 'paladin_wings') {
    // Expanding front energy buckler / holy shield shock-arc
    const r = drawSize * (0.40 + burst * 0.18);
    ctx.strokeStyle = profile.accent;
    ctx.lineWidth = 3.6 + burst * 2;
    ctx.beginPath();
    ctx.arc(drawSize * 0.14, centerY, r, -0.92, 0.92);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(drawSize * 0.18, centerY, r * 0.88, -0.75, 0.75);
    ctx.stroke();
  } else if (fx === 'horn_charge' || fx === 'magma_charge' || fx === 'dragoon_blitz') {
    // Forward supersonic piercing shock-cone chevron
    const tipX = drawSize * (0.54 + burst * 0.16);
    const baseX = drawSize * 0.12;
    const halfH = drawSize * (0.34 + burst * 0.12);
    ctx.strokeStyle = profile.accent;
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.moveTo(baseX, centerY - halfH);
    ctx.lineTo(tipX, centerY);
    ctx.lineTo(baseX, centerY + halfH);
    ctx.stroke();
    ctx.strokeStyle = profile.glow;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(baseX + 8, centerY - halfH * 0.68);
    ctx.lineTo(tipX - 3, centerY);
    ctx.lineTo(baseX + 8, centerY + halfH * 0.68);
    ctx.stroke();
  } else if (fx === 'sniper_recoil' || fx === 'dual_rail_vent' || fx === 'jade_rail_wings' || fx === 'artillery_vent') {
    // Twin concentric EM muzzle recoil rings right at barrel front
    const mx = drawSize * 0.38;
    const my = centerY - drawSize * 0.04;
    for (let i = 0; i < 2; i++) {
      const rx = drawSize * (0.08 + i * 0.06) * burst;
      const ry = drawSize * (0.20 + i * 0.12) * burst;
      ctx.strokeStyle = i === 0 ? profile.glow : profile.accent;
      ctx.lineWidth = i === 0 ? 2.8 : 2.0;
      ctx.beginPath();
      ctx.ellipse(mx + i * 10 * burst, my, Math.max(2, rx), Math.max(4, ry), 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (fx === 'rex_core_blast') {
    // Chest T-Rex jaw core concentric blast rings
    const cx = drawSize * 0.14;
    const cy = centerY + drawSize * 0.02;
    ctx.strokeStyle = profile.accent;
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.ellipse(cx + 8 * burst, cy, drawSize * 0.14 * burst, drawSize * 0.28 * burst, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = profile.glow;
    ctx.beginPath();
    ctx.arc(cx, cy, drawSize * 0.11 * burst, 0, Math.PI * 2);
    ctx.fill();
  } else if (fx === 'royal_wings' || fx === 'star_wings' || fx === 'phoenix_wings' || fx === 'thunder_phoenix_wings' || fx === 'prism_wings') {
    // Expanding radial halo & crown spark burst
    const r = drawSize * (0.42 + burst * 0.18);
    ctx.strokeStyle = profile.accent;
    ctx.lineWidth = 3.0;
    ctx.beginPath();
    ctx.arc(0, centerY, r, 0, Math.PI * 2);
    ctx.stroke();
    // 4 radiant crest rays at top
    const topY = spriteOffsetY + drawSize * 0.14;
    ctx.strokeStyle = profile.glow;
    ctx.lineWidth = 2.2;
    for (let i = -1; i <= 1; i += 2) {
      const rayA = -Math.PI / 2 + i * (0.48 + Math.sin(time * 16 + uid) * 0.06);
      ctx.beginPath();
      ctx.moveTo(Math.cos(rayA) * 6, topY + Math.sin(rayA) * 6);
      ctx.lineTo(Math.cos(rayA) * (18 * burst + 6), topY + Math.sin(rayA) * (18 * burst + 6));
      ctx.stroke();
    }
  } else if (fx === 'iaido_dash' || fx === 'raptor_pounce' || fx === 'sonic_wings' || fx === 'jet_dash' || fx === 'volcano_recoil') {
    // Crisp forward kinetic impact arc
    const r = drawSize * (0.38 + burst * 0.16);
    ctx.strokeStyle = profile.accent;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(drawSize * 0.08, centerY, r, -0.78, 0.78);
    ctx.stroke();
  }

  ctx.globalAlpha = 1;
}

// ============================================================================
// 4. Upgraded High-Contrast Status Effect Overlays (Classic & PvZ Shared)
//    Zero shadowBlur, deterministic phase animation, readable at 64px–120px!
// ============================================================================

const SMOKE_SEEDS = [-0.24, 0.02, 0.25, -0.10];
const BACK_FLAME_OFFSETS = [-0.27, 0, 0.27];
const MID_FLAME_OFFSETS = [-0.21, -0.08, 0.08, 0.21];

/**
 * Upgraded 4-Layer Cel-Shaded Burning Overlay (Allies & Enemies, Classic & PvZ):
 * 1) Rising dark charcoal smoke plumes above shoulders/crown
 * 2) Scorching orange-red heat shimmer flicker across body + soot base glow
 * 3) 3D staggered multi-layer flame crown (deep crimson back -> vivid orange mid -> white-yellow core)
 * 4) Ascending glowing ember sparks
 */
export function drawBurnOverlay(ctx, drawSize, spriteOffsetY, centerY, time, uid = 0, isAlly = false) {
  const flBaseY = spriteOffsetY + drawSize * 0.90;
  const s = Math.max(0.65, drawSize / 94);
  const flicker = 0.5 + 0.5 * Math.sin(time * 28 + uid * 2.3);

  // Layer 1: Rising Dark Smoke Plumes (上升黑煙)
  for (let i = 0; i < SMOKE_SEEDS.length; i++) {
    const phase = (time * 0.95 + i * 0.25 + uid * 0.13) % 1;
    const sx = SMOKE_SEEDS[i] * drawSize + Math.sin(time * 4.5 + i * 2.1 + uid) * 5 * s;
    const sy = spriteOffsetY + drawSize * 0.34 - phase * drawSize * 0.56;
    const rad = (5.5 + phase * 9.5) * s;
    const alpha = (1 - phase) * 0.62;

    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#18181b';
    ctx.beginPath();
    ctx.arc(sx, sy, rad, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#3f3f46';
    ctx.beginPath();
    ctx.arc(sx - rad * 0.22, sy - rad * 0.18, rad * 0.62, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Layer 2: Scorching Heat Shimmer Flicker (焦熱閃爍)
  ctx.fillStyle = `rgba(234, 88, 12, ${(0.18 + flicker * 0.18).toFixed(3)})`;
  ctx.beginPath();
  ctx.ellipse(0, centerY + drawSize * 0.04, drawSize * 0.42, drawSize * 0.36, 0, 0, Math.PI * 2);
  ctx.fill();

  // Crisp ember-hot flash rim pulsing rapidly
  ctx.strokeStyle = flicker > 0.55 ? '#f97316' : '#dc2626';
  ctx.lineWidth = 2.0 * s;
  ctx.globalAlpha = 0.42 + flicker * 0.38;
  ctx.beginPath();
  ctx.ellipse(0, flBaseY - drawSize * 0.04, drawSize * 0.38, drawSize * 0.11, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Layer 3A: Back-Row Tall Deep-Crimson Silhouetted Flame Tongues (立體深層火焰)
  ctx.fillStyle = '#991b1b';
  ctx.strokeStyle = '#450a0a';
  ctx.lineWidth = 1.6 * s;
  for (let i = 0; i < BACK_FLAME_OFFSETS.length; i++) {
    const fx = BACK_FLAME_OFFSETS[i] * drawSize;
    const sway = Math.sin(time * 18 + i * 2.2 + uid) * 5.2 * s;
    const fh = drawSize * (0.36 + (i === 1 ? 0.14 : 0.04) + Math.sin(time * 23 + i * 1.9 + uid) * 0.07);
    const halfW = 8.8 * s;
    ctx.beginPath();
    ctx.moveTo(fx - halfW, flBaseY);
    ctx.quadraticCurveTo(fx - halfW * 0.6 + sway * 0.5, flBaseY - fh * 0.64, fx + sway, flBaseY - fh);
    ctx.quadraticCurveTo(fx + halfW * 0.6 + sway * 0.5, flBaseY - fh * 0.64, fx + halfW, flBaseY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Layer 3B: Mid-Row Vivid Red-Orange Staggered Flames
  for (let i = 0; i < MID_FLAME_OFFSETS.length; i++) {
    const fx = MID_FLAME_OFFSETS[i] * drawSize;
    const sway = Math.sin(time * 22 + i * 1.7 + uid) * 4.0 * s;
    const fh = drawSize * (0.28 + (i === 1 || i === 2 ? 0.09 : 0) + Math.sin(time * 27 + i * 2.4 + uid) * 0.06);
    const halfW = 6.4 * s;

    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.moveTo(fx - halfW, flBaseY);
    ctx.quadraticCurveTo(fx - halfW * 0.45 + sway * 0.45, flBaseY - fh * 0.62, fx + sway, flBaseY - fh);
    ctx.quadraticCurveTo(fx + halfW * 0.45 + sway * 0.45, flBaseY - fh * 0.62, fx + halfW, flBaseY);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#fb923c';
    ctx.beginPath();
    ctx.moveTo(fx - halfW * 0.68, flBaseY);
    ctx.quadraticCurveTo(fx + sway * 0.5, flBaseY - fh * 0.76, fx + halfW * 0.68, flBaseY);
    ctx.closePath();
    ctx.fill();

    // Layer 3C: White-Yellow Incandescent Inner Core
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.moveTo(fx - halfW * 0.36, flBaseY);
    ctx.quadraticCurveTo(fx + sway * 0.25, flBaseY - fh * 0.46, fx + halfW * 0.36, flBaseY);
    ctx.closePath();
    ctx.fill();
  }

  // Layer 4: Ascending Glowing Embers (飛昇火星)
  const emberCount = isAlly ? 4 : 3;
  for (let k = 0; k < emberCount; k++) {
    const phase = (time * 1.85 + k * (1 / emberCount) + uid * 0.17) % 1;
    const ex = Math.sin(time * 9 + k * 2.4 + uid) * drawSize * 0.30;
    const ey = flBaseY - phase * drawSize * 0.96;
    const er = (2.8 - phase * 1.3) * s;
    ctx.fillStyle = k % 2 === 0 ? '#fef08a' : '#fb923c';
    ctx.beginPath();
    ctx.arc(ex, ey, Math.max(1.1, er), 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * High-Contrast Faceted Ice Crystal Prison Overlay (Allies & Enemies, Classic & PvZ).
 * Uses dark teal-navy outer outline + bright cyan-white specular sheen + top icicles + star glints
 * so frozen units pop clearly even on blue-armored mechas.
 */
export function drawFreezeOverlay(ctx, drawSize, spriteOffsetY, isEnemy = false, time = 0) {
  const ix = -drawSize * (isEnemy ? 0.42 : 0.40);
  const iy = spriteOffsetY + drawSize * (isEnemy ? 0.06 : 0.08);
  const iw = drawSize * (isEnemy ? 0.84 : 0.80);
  const ih = drawSize * (isEnemy ? 0.88 : 0.84);
  const s = Math.max(0.65, drawSize / 94);

  // Dark teal outer halo for crisp contrast on bright/blue backgrounds
  ctx.strokeStyle = '#0e7490';
  ctx.lineWidth = 4.2 * s;
  ctx.beginPath();
  ctx.moveTo(ix + iw * 0.14, iy);
  ctx.lineTo(ix + iw * 0.86, iy);
  ctx.lineTo(ix + iw, iy + ih * 0.22);
  ctx.lineTo(ix + iw * 0.94, iy + ih);
  ctx.lineTo(ix + iw * 0.06, iy + ih);
  ctx.lineTo(ix, iy + ih * 0.24);
  ctx.closePath();
  ctx.stroke();

  // Translucent glacial fill + icy rim
  ctx.fillStyle = isEnemy ? 'rgba(34, 211, 238, 0.46)' : 'rgba(56, 189, 248, 0.44)';
  ctx.strokeStyle = '#a5f3fc';
  ctx.lineWidth = 2.2 * s;
  ctx.fill();
  ctx.stroke();

  // Diagonal crystal mirror-gloss bands
  ctx.fillStyle = 'rgba(224, 242, 254, 0.62)';
  ctx.beginPath();
  ctx.moveTo(ix + iw * 0.18, iy + ih * 0.10);
  ctx.lineTo(ix + iw * 0.42, iy + ih * 0.10);
  ctx.lineTo(ix + iw * 0.18, iy + ih * 0.68);
  ctx.lineTo(ix + iw * 0.08, iy + ih * 0.54);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.beginPath();
  ctx.moveTo(ix + iw * 0.54, iy + ih * 0.12);
  ctx.lineTo(ix + iw * 0.66, iy + ih * 0.12);
  ctx.lineTo(ix + iw * 0.42, iy + ih * 0.72);
  ctx.lineTo(ix + iw * 0.34, iy + ih * 0.62);
  ctx.closePath();
  ctx.fill();

  // Top icicle crystal spikes (both allies & enemies for instant readability)
  ctx.fillStyle = '#cffafe';
  ctx.strokeStyle = '#0e7490';
  ctx.lineWidth = 1.6 * s;
  ctx.beginPath();
  ctx.moveTo(ix + iw * 0.20, iy + 2);
  ctx.lineTo(ix + iw * 0.33, iy - 10 * s);
  ctx.lineTo(ix + iw * 0.46, iy + 2);
  ctx.moveTo(ix + iw * 0.58, iy + 2);
  ctx.lineTo(ix + iw * 0.72, iy - 8.5 * s);
  ctx.lineTo(ix + iw * 0.84, iy + 2);
  ctx.fill();
  ctx.stroke();

  // 2 twinkling 4-point frost glints
  const glint = 0.65 + 0.35 * Math.sin(time * 8);
  const gr = 5.5 * s * glint;
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 2; i++) {
    const gx = i === 0 ? ix + iw * 0.24 : ix + iw * 0.78;
    const gy = i === 0 ? iy + ih * 0.24 : iy + ih * 0.62;
    ctx.beginPath();
    ctx.moveTo(gx, gy - gr);
    ctx.lineTo(gx + gr * 0.32, gy - gr * 0.32);
    ctx.lineTo(gx + gr, gy);
    ctx.lineTo(gx + gr * 0.32, gy + gr * 0.32);
    ctx.lineTo(gx, gy + gr);
    ctx.lineTo(gx - gr * 0.32, gy + gr * 0.32);
    ctx.lineTo(gx - gr, gy);
    ctx.lineTo(gx - gr * 0.32, gy - gr * 0.32);
    ctx.closePath();
    ctx.fill();
  }
}

/**
 * High-Contrast Electric Shock Paralysis Overlay (Allies, Classic & PvZ).
 * Uses dark indigo outer stroke + bright yellow arc + white core + twin crisscrossing bolts
 * so shock reads clearly even on gold/yellow mechas (Ace, Falcon, Skyphoenix).
 */
export function drawShockOverlay(ctx, drawSize, spriteOffsetY, centerY, time = 0, uid = 0) {
  const s = Math.max(0.65, drawSize / 94);
  const sr = drawSize * 0.38;
  const step = Math.floor(time * 18);
  const j1 = Math.sin(step * 4.7 + uid * 3.1) * 5.5 * s;
  const j2 = Math.cos(step * 5.3 + uid * 2.7) * 5.5 * s;

  // Faint static containment ring
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
  ctx.lineWidth = 1.8 * s;
  ctx.beginPath();
  ctx.arc(0, centerY, sr * 1.04, 0, Math.PI * 2);
  ctx.stroke();

  // Twin crisscrossing lightning bolts with high-contrast dark indigo outline
  for (let b = 0; b < 2; b++) {
    const sign = b === 0 ? 1 : -1;
    const j = b === 0 ? j1 : j2;
    ctx.beginPath();
    ctx.moveTo(-sr, centerY - 10 * s * sign + j * 0.6);
    ctx.lineTo(-sr * 0.34, centerY - 16 * s * sign - j);
    ctx.lineTo(sr * 0.22, centerY + 9 * s * sign + j);
    ctx.lineTo(sr, centerY - 4 * s * sign - j * 0.6);

    ctx.strokeStyle = '#312e81';
    ctx.lineWidth = 5.0 * s;
    ctx.stroke();

    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2.6 * s;
    ctx.stroke();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.1 * s;
    ctx.stroke();
  }

  // Overhead compact lightning bolt emblem for instant readability
  const bx = drawSize * 0.28;
  const by = spriteOffsetY + drawSize * 0.12;
  ctx.fillStyle = '#facc15';
  ctx.strokeStyle = '#1e1b4b';
  ctx.lineWidth = 1.8 * s;
  ctx.beginPath();
  ctx.moveTo(bx + 3 * s, by - 9 * s);
  ctx.lineTo(bx - 5 * s, by + 1 * s);
  ctx.lineTo(bx + 0.5 * s, by + 1 * s);
  ctx.lineTo(bx - 3 * s, by + 10 * s);
  ctx.lineTo(bx + 6 * s, by - 1 * s);
  ctx.lineTo(bx + 0.5 * s, by - 1 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

/**
 * High-Contrast Armor / Defense Break Overlay (Allies defBreakTimer & Enemies armorBreakTimer / armorBrokenTimer).
 * Draws a pulsing dashed fracture ring + cracked shield badge with jagged yellow fracture line & downward chevron.
 */
export function drawArmorBreakOverlay(ctx, drawSize, spriteOffsetY, centerY, time = 0, uid = 0, isAlly = false) {
  const s = Math.max(0.65, drawSize / 94);
  const pulse = 0.72 + 0.28 * Math.sin(time * 10 + uid);
  const ringCol = isAlly ? '#ff5ca8' : '#fb923c';
  const fillCol = isAlly ? 'rgba(107, 45, 92, 0.92)' : 'rgba(124, 45, 18, 0.92)';
  const rimCol = isAlly ? '#f472b6' : '#fdba74';

  // Dashed fracture ring around torso
  ctx.strokeStyle = ringCol;
  ctx.lineWidth = 2.6 * s;
  ctx.globalAlpha = pulse;
  ctx.setLineDash([7 * s, 5 * s]);
  ctx.beginPath();
  ctx.arc(0, centerY, drawSize * 0.39, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;

  // Cracked shield emblem at upper-left/center crown
  const sx = isAlly ? 0 : -drawSize * 0.22;
  const sy = spriteOffsetY + 6 * s;
  const rw = 10 * s;
  const rh = 11 * s;

  ctx.fillStyle = fillCol;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 3.2 * s;
  ctx.beginPath();
  ctx.moveTo(sx, sy - rh);
  ctx.lineTo(sx + rw, sy - rh * 0.62);
  ctx.lineTo(sx + rw * 0.82, sy + rh * 0.45);
  ctx.lineTo(sx, sy + rh);
  ctx.lineTo(sx - rw * 0.82, sy + rh * 0.45);
  ctx.lineTo(sx - rw, sy - rh * 0.62);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = rimCol;
  ctx.lineWidth = 1.6 * s;
  ctx.stroke();

  // Jagged bright yellow split crack through the shield
  ctx.strokeStyle = '#fef08a';
  ctx.lineWidth = 2.0 * s;
  ctx.beginPath();
  ctx.moveTo(sx - 2.5 * s, sy - rh * 0.68);
  ctx.lineTo(sx + 2.2 * s, sy - rh * 0.12);
  ctx.lineTo(sx - 2.0 * s, sy + rh * 0.16);
  ctx.lineTo(sx + 2.8 * s, sy + rh * 0.72);
  ctx.stroke();

  // Downward stat-drop chevron next to shield (bobbing gently)
  const chevX = sx + rw + 5.5 * s;
  const chevY = sy + Math.sin(time * 8 + uid) * 2 * s;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 3.6 * s;
  ctx.beginPath();
  ctx.moveTo(chevX - 4 * s, chevY - 2.5 * s);
  ctx.lineTo(chevX, chevY + 3 * s);
  ctx.lineTo(chevX + 4 * s, chevY - 2.5 * s);
  ctx.stroke();
  ctx.strokeStyle = ringCol;
  ctx.lineWidth = 1.8 * s;
  ctx.stroke();
}
