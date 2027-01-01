// HiDPI Canvas 2D Renderer (v3.0)
// - Cached ResizeObserver sizing (zero per-frame resize/getBoundingClientRect in render())
// - Enlarged cel-shaded WebP sprites, aligned base cannon & flying HP bars, brighter fortress lane
// - Single-focus Battlefield Target Prompts (Enemies, Parachute Airdrop, Boss Shield, Enemy Base)
// - Combat Juice: sniper lock reticle, parabolic missiles, slash arcs, shockwaves, hit flash

import { getSprite, getMechaSprite, getMechaAttackSprite, getTurretSprite, getEnemyBaseSprite } from './sprites.js';
import { getEnemyBaseSize, getEnemyBaseSpriteKey } from '../data/gameData.js';
import { drawCannonCutin, drawEnemyCannonCutin } from './cannonCutinRenderer.js';
import { isMegaCannonBeam, drawMegaCannonBeam } from './megaBeamRenderer.js';
import { drawPlayerBaseTurret, drawEnemyFortressTurret } from './turretRenderer.js';
import { drawPlayerBaseAccessories, drawPlayerBasePassiveBadges } from './fortressAccessoryRenderer.js';
import { drawTalentArmamentBack, drawTalentArmamentFront } from './talentArmamentRenderer.js';
import {
  createMechaAttackAnimState,
  evaluateMechaAttackAnim,
  drawMechaAttackFxBack,
  drawMechaAttackFxFront,
  drawBurnOverlay,
  drawFreezeOverlay,
  drawShockOverlay,
  drawArmorBreakOverlay,
} from './mechaAnimRenderer.js';
import {
  roundRect,
  drawMuzzleFlash,
  drawShockwave,
  drawBeam,
  drawSlash,
  drawEnergyOrb,
  drawChainArcs,
  drawGattaiAnims,
  drawParticlesBatched,
  drawEnemyCannonTelegraph,
  drawEnemyCannonEffects,
} from './vfxRenderer.js';

const EMBER_COLORS = ['#f97316', '#e879f9', '#facc15'];
const PULSE_BOLT_OFFSETS = [-4.2, 4.2];

function drawPlasmaCrystal(ctx, dx, dy, r, fill) {
  ctx.fillStyle = fill;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(dx, dy - r * 0.85);
  ctx.lineTo(dx + r * 0.72, dy);
  ctx.lineTo(dx, dy + r * 0.85);
  ctx.lineTo(dx - r * 0.72, dy);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(dx, dy, r * 0.28, 0, Math.PI * 2);
  ctx.fill();
}

const PROJECTILE_DRAWERS = {
  sky_feather(ctx, p, r) {
    ctx.rotate(p.angle || 0);
    // Supersonic Mach-cone chevron trailing behind the wing-blade
    ctx.strokeStyle = p.accent || '#6366f1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-r * 1.9, -r * 1.25);
    ctx.lineTo(-r * 0.55, 0);
    ctx.lineTo(-r * 1.9, r * 1.25);
    ctx.stroke();

    ctx.fillStyle = p.glow || 'rgba(99, 102, 241, 0.38)';
    ctx.beginPath();
    ctx.moveTo(r * 2.5, 0);
    ctx.lineTo(-r * 2.4, -r * 1.15);
    ctx.lineTo(-r * 1.4, 0);
    ctx.lineTo(-r * 2.4, r * 1.15);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = p.color || '#eab308';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(r * 2.1, 0);
    ctx.lineTo(-r * 1.8, -r * 0.82);
    ctx.lineTo(-r * 0.9, 0);
    ctx.lineTo(-r * 1.8, r * 0.82);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = p.accent || '#6366f1';
    ctx.beginPath();
    ctx.moveTo(r * 1.35, 0);
    ctx.lineTo(-r * 0.95, -r * 0.4);
    ctx.lineTo(-r * 0.45, 0);
    ctx.lineTo(-r * 0.95, r * 0.4);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#c7d2fe';
    ctx.beginPath();
    ctx.moveTo(r * 0.85, 0);
    ctx.lineTo(-r * 0.45, -r * 0.16);
    ctx.lineTo(-r * 0.2, 0);
    ctx.lineTo(-r * 0.45, r * 0.16);
    ctx.closePath();
    ctx.fill();
  },

  sonic_arrow(ctx, p, r) {
    // Falcon Humanoid (音速飛將): sleek indigo-gold supersonic jet dart with glowing Mach ring!
    ctx.rotate(p.angle || 0);
    ctx.strokeStyle = '#c7d2fe';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(-r * 0.4, 0, r * 0.42, r * 1.15, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = p.accent || '#6366f1';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(r * 2.4, 0);
    ctx.lineTo(-r * 0.4, -r * 0.56);
    ctx.lineTo(-r * 1.9, -r * 0.96);
    ctx.lineTo(-r * 1.35, 0);
    ctx.lineTo(-r * 1.9, r * 0.96);
    ctx.lineTo(-r * 0.4, r * 0.56);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = p.color || '#eab308';
    ctx.beginPath();
    ctx.moveTo(r * 1.95, 0);
    ctx.lineTo(-r * 0.9, -r * 0.3);
    ctx.lineTo(-r * 0.9, r * 0.3);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    roundRect(ctx, -r * 0.5, -r * 0.12, r * 1.8, r * 0.24, r * 0.12);
    ctx.fill();
  },

  crimson_bomb(ctx, p, r, time) {
    const pulse = 1 + Math.sin(time * 24) * 0.14;
    ctx.rotate(p.angle || Math.PI);
    ctx.fillStyle = 'rgba(255, 179, 0, 0.38)';
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.55 * pulse, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = p.color || '#dc2626';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = p.accent || '#ffb300';
    ctx.beginPath();
    ctx.arc(r * 0.15, 0, r * 0.45, 0, Math.PI * 2);
    ctx.fill();
  },

  pulse_bolt(ctx, p, r) {
    ctx.rotate(p.angle || 0);
    // Stabilizer chevron ring behind twin precision rail-needles
    ctx.strokeStyle = p.accent || '#bef264';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(-r * 0.9, 0, r * 0.34, r * 1.35, 0, 0, Math.PI * 2);
    ctx.stroke();

    for (let i = 0; i < PULSE_BOLT_OFFSETS.length; i++) {
      const offsetY = PULSE_BOLT_OFFSETS[i];
      ctx.fillStyle = p.glow || 'rgba(34, 197, 94, 0.34)';
      roundRect(ctx, -r * 3.1, offsetY - 3.6, r * 4.4, 7.2, 3.6);
      ctx.fill();

      ctx.fillStyle = p.color || '#22c55e';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.6;
      roundRect(ctx, -r * 2.2, offsetY - 2.3, r * 3.5, 4.6, 2.3);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      roundRect(ctx, -r * 1.4, offsetY - 1.0, r * 2.1, 2.0, 1);
      ctx.fill();
    }
  },

  raptor_dart(ctx, p, r) {
    // Beam Beast (翡翠迅猛龍): jagged emerald plasma fang-claw projectile!
    ctx.rotate(p.angle || 0);
    ctx.fillStyle = 'rgba(190, 242, 100, 0.34)';
    ctx.beginPath();
    ctx.moveTo(r * 2.6, 0);
    ctx.lineTo(-r * 2.3, -r * 1.25);
    ctx.lineTo(-r * 1.2, 0);
    ctx.lineTo(-r * 2.3, r * 1.25);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = p.color || '#16a34a';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(r * 2.3, -r * 0.12);
    ctx.quadraticCurveTo(r * 0.4, -r * 1.05, -r * 1.8, -r * 0.85);
    ctx.lineTo(-r * 0.8, 0);
    ctx.lineTo(-r * 1.8, r * 0.85);
    ctx.quadraticCurveTo(r * 0.4, r * 1.05, r * 2.3, r * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = p.accent || '#bef264';
    ctx.beginPath();
    ctx.moveTo(r * 1.75, 0);
    ctx.lineTo(-r * 0.85, -r * 0.45);
    ctx.lineTo(-r * 0.35, 0);
    ctx.lineTo(-r * 0.85, r * 0.45);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(r * 0.65, 0, r * 0.28, 0, Math.PI * 2);
    ctx.fill();
  },

  astral_plume(ctx, p, r, time) {
    // Funnel Beast (星際鳳凰): radiant magenta-gold astral phoenix orb with twin sweeping energy wings!
    const spin = Math.sin(time * 18 + (p.elapsed || 0) * 12) * 0.18;
    ctx.rotate((p.angle || 0) + spin);
    ctx.fillStyle = 'rgba(244, 114, 182, 0.35)';
    ctx.beginPath();
    ctx.moveTo(r * 2.1, 0);
    ctx.quadraticCurveTo(0, -r * 2.1, -r * 2.2, -r * 1.3);
    ctx.lineTo(-r * 1.0, 0);
    ctx.lineTo(-r * 2.2, r * 1.3);
    ctx.quadraticCurveTo(0, r * 2.1, r * 2.1, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = p.color || '#c026d3';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(r * 1.6, 0);
    ctx.quadraticCurveTo(-r * 0.1, -r * 1.45, -r * 1.8, -r * 0.9);
    ctx.lineTo(-r * 0.7, 0);
    ctx.lineTo(-r * 1.8, r * 0.9);
    ctx.quadraticCurveTo(-r * 0.1, r * 1.45, r * 1.6, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fde047';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(r * 0.25, 0, r * 0.62, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(r * 0.32, 0, r * 0.28, 0, Math.PI * 2);
    ctx.fill();
  },

  buster_missile(ctx, p, r, time) {
    // Missile Humanoid (防爆砲手): sleek armored twin-fin gunmetal-orange cruise missile with sapphire booster!
    ctx.rotate(p.angle || 0);
    const flicker = 0.85 + Math.sin(time * 40) * 0.2;
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(-r * 3.0 * flicker, 0);
    ctx.lineTo(-r * 1.15, -r * 0.65);
    ctx.lineTo(-r * 1.15, r * 0.65);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.moveTo(-r * 2.1 * flicker, 0);
    ctx.lineTo(-r * 1.1, -r * 0.32);
    ctx.lineTo(-r * 1.1, r * 0.32);
    ctx.closePath();
    ctx.fill();

    // Twin box stabilizers
    ctx.fillStyle = '#475569';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.6;
    roundRect(ctx, -r * 1.3, -r * 1.18, r * 0.9, r * 2.36, 2);
    ctx.fill();
    ctx.stroke();

    // Armored chassis + orange warhead cap
    ctx.fillStyle = '#cbd5e1';
    ctx.lineWidth = 1.9;
    roundRect(ctx, -r * 1.1, -r * 0.64, r * 2.45, r * 1.28, r * 0.45);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = p.color || '#f97316';
    ctx.beginPath();
    ctx.moveTo(r * 1.95, 0);
    ctx.lineTo(r * 0.75, -r * 0.64);
    ctx.lineTo(r * 0.75, r * 0.64);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#facc15';
    ctx.fillRect(-r * 0.25, -r * 0.62, r * 0.38, r * 1.24);
  },

  rail_slug(ctx, p, r, time) {
    // 赤核霸砲神 (combine_railcannon primary): hyper-velocity EM tungsten penetrator piercing 3 neon-lime accelerator rings!
    ctx.rotate(p.angle || 0);
    const pulse = 1 + Math.sin(time * 32) * 0.12;
    // Ionized wake
    ctx.fillStyle = 'rgba(132, 204, 22, 0.32)';
    roundRect(ctx, -r * 3.8, -r * 0.7, r * 5.6, r * 1.4, r * 0.7);
    ctx.fill();

    // 3 pulsing EM accelerator rings
    ctx.strokeStyle = p.accent || '#bef264';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const rx = -r * (0.2 + i * 0.95);
      const ry = r * (1.15 - i * 0.16) * pulse;
      ctx.beginPath();
      ctx.ellipse(rx, 0, r * 0.26, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Armored penetrator lance body
    ctx.fillStyle = '#ea580c';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(r * 2.55, 0);
    ctx.lineTo(r * 0.6, -r * 0.52);
    ctx.lineTo(-r * 2.2, -r * 0.36);
    ctx.lineTo(-r * 2.2, r * 0.36);
    ctx.lineTo(r * 0.6, r * 0.52);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fefce8';
    roundRect(ctx, -r * 1.5, -r * 0.18, r * 3.3, r * 0.36, r * 0.18);
    ctx.fill();
  },

  cluster_warhead(ctx, p, r, time) {
    // 赤核霸砲神 (combine_railcannon secondary): twin-thruster armored siege pod with molten core vents!
    ctx.rotate(p.angle || 0);
    const flicker = 0.85 + Math.sin(time * 38) * 0.2;
    // Dual exhaust flames
    for (const oy of [-r * 0.48, r * 0.48]) {
      ctx.fillStyle = '#ff4d1a';
      ctx.beginPath();
      ctx.moveTo(-r * 2.6 * flicker, oy);
      ctx.lineTo(-r * 1.0, oy - r * 0.34);
      ctx.lineTo(-r * 1.0, oy + r * 0.34);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.moveTo(-r * 1.8 * flicker, oy);
      ctx.lineTo(-r * 1.0, oy - r * 0.16);
      ctx.lineTo(-r * 1.0, oy + r * 0.16);
      ctx.closePath();
      ctx.fill();
    }

    // Bulky crimson-gunmetal armored pod
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.1;
    roundRect(ctx, -r * 1.25, -r * 0.96, r * 2.35, r * 1.92, r * 0.55);
    ctx.fill();
    ctx.stroke();

    // Crimson nose + glowing lime-amber vents
    ctx.fillStyle = p.color || '#ea580c';
    ctx.beginPath();
    ctx.moveTo(r * 1.75, 0);
    ctx.lineTo(r * 0.65, -r * 0.85);
    ctx.lineTo(r * 0.65, r * 0.85);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#bef264';
    ctx.fillRect(-r * 0.55, -r * 0.52, r * 0.85, r * 0.34);
    ctx.fillRect(-r * 0.55, r * 0.18, r * 0.85, r * 0.34);
  },

  prism_dart(ctx, p, r, time) {
    // 輝星掠空王 (combine_skywing): 4-faceted violet-magenta crystal star-prism lance with rotating golden ring!
    ctx.rotate(p.angle || 0);
    // Sparkling pink-gold contrail
    ctx.fillStyle = 'rgba(240, 66, 200, 0.34)';
    ctx.beginPath();
    ctx.moveTo(r * 2.4, 0);
    ctx.lineTo(-r * 2.9, -r * 0.95);
    ctx.lineTo(-r * 1.9, 0);
    ctx.lineTo(-r * 2.9, r * 0.95);
    ctx.closePath();
    ctx.fill();

    // Tilted golden star-ring
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.ellipse(-r * 0.35, 0, r * 0.52, r * 1.28, Math.sin(time * 12) * 0.35, 0, Math.PI * 2);
    ctx.stroke();

    // 4-faceted prism crystal lance
    ctx.fillStyle = p.color || '#9333ea';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.moveTo(r * 2.45, 0);
    ctx.lineTo(0, -r * 0.88);
    ctx.lineTo(-r * 1.65, 0);
    ctx.lineTo(0, r * 0.88);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = p.accent || '#f042c8';
    ctx.beginPath();
    ctx.moveTo(r * 2.1, 0);
    ctx.lineTo(0, -r * 0.44);
    ctx.lineTo(-r * 1.1, 0);
    ctx.lineTo(0, r * 0.44);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(r * 0.25, 0, r * 0.32, 0, Math.PI * 2);
    ctx.fill();
  },

  volcano_boulder(ctx, p, r, time) {
    // 炎盾霸王龍 (combine_magmasaur secondary): spinning jagged volcanic lava-rock meteor!
    ctx.rotate(p.angle || 0);
    const flick = 0.85 + Math.sin(time * 34) * 0.2;
    ctx.fillStyle = '#d9531e';
    ctx.beginPath();
    ctx.moveTo(-r * 3.0 * flick, 0);
    ctx.lineTo(-r * 0.8, -r * 0.95);
    ctx.lineTo(-r * 1.2, 0);
    ctx.lineTo(-r * 0.8, r * 0.95);
    ctx.closePath();
    ctx.fill();

    ctx.rotate(time * 11);
    ctx.fillStyle = '#292524';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const rad = i % 2 === 0 ? r * 1.32 : r * 0.88;
      if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing golden magma cracks
    ctx.strokeStyle = p.accent || '#ffb703';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-r * 0.75, -r * 0.35);
    ctx.lineTo(0, 0);
    ctx.lineTo(r * 0.75, -r * 0.4);
    ctx.moveTo(0, 0);
    ctx.lineTo(r * 0.2, r * 0.8);
    ctx.stroke();

    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.35, 0, Math.PI * 2);
    ctx.fill();
  },

  phoenix_plume(ctx, p, r, time) {
    // 破空金鳳鷹 (combine_skyphoenix): blazing gold-rose sinuous phoenix fire-plume!
    ctx.rotate(p.angle || 0);
    const wave = Math.sin(time * 28 + (p.elapsed || 0) * 18) * r * 0.32;
    // Trailing rose-gold flame ribbon
    ctx.fillStyle = 'rgba(225, 29, 138, 0.42)';
    ctx.beginPath();
    ctx.moveTo(r * 2.2, 0);
    ctx.quadraticCurveTo(0, -r * 1.35 + wave, -r * 2.9, -r * 0.65 - wave);
    ctx.lineTo(-r * 1.8, 0);
    ctx.lineTo(-r * 2.9, r * 0.65 + wave);
    ctx.quadraticCurveTo(0, r * 1.35 - wave, r * 2.2, 0);
    ctx.closePath();
    ctx.fill();

    // Curved golden phoenix feather blade
    ctx.fillStyle = p.color || '#f2b705';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.moveTo(r * 2.3, 0);
    ctx.quadraticCurveTo(r * 0.6, -r * 1.05, -r * 1.9, -r * 0.45 + wave * 0.5);
    ctx.quadraticCurveTo(-r * 0.9, 0, -r * 1.9, r * 0.45 - wave * 0.5);
    ctx.quadraticCurveTo(r * 0.6, r * 1.05, r * 2.3, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = p.accent || '#e11d8a';
    ctx.beginPath();
    ctx.moveTo(r * 1.5, 0);
    ctx.lineTo(-r * 0.9, -r * 0.36);
    ctx.lineTo(-r * 0.4, 0);
    ctx.lineTo(-r * 0.9, r * 0.36);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#fefce8';
    ctx.beginPath();
    ctx.arc(r * 0.65, 0, r * 0.3, 0, Math.PI * 2);
    ctx.fill();
  },

  jade_rail_dart(ctx, p, r) {
    // 翠翼狙擊龍 (combine_jadewyvern base attack): winged emerald dragon-scale EM spear dart!
    ctx.rotate(p.angle || 0);
    ctx.fillStyle = 'rgba(163, 230, 53, 0.35)';
    roundRect(ctx, -r * 3.1, -r * 0.45, r * 5.2, r * 0.9, r * 0.45);
    ctx.fill();

    ctx.fillStyle = p.color || '#0f9d7a';
    ctx.strokeStyle = '#052e16';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(r * 2.5, 0);
    ctx.lineTo(r * 0.2, -r * 0.42);
    ctx.lineTo(-r * 1.6, -r * 1.15);
    ctx.lineTo(-r * 0.95, 0);
    ctx.lineTo(-r * 1.6, r * 1.15);
    ctx.lineTo(r * 0.2, r * 0.42);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = p.accent || '#a3e635';
    ctx.beginPath();
    ctx.moveTo(r * 2.0, 0);
    ctx.lineTo(-r * 0.7, -r * 0.28);
    ctx.lineTo(-r * 0.7, r * 0.28);
    ctx.closePath();
    ctx.fill();
  },

  rex_jaw_bolt(ctx, p, r, time) {
    // 霸龍砲鎧王 (combine_rexarmor primary): snapping neon-lime & amber T-Rex plasma jaw bite!
    ctx.rotate(p.angle || 0);
    const chomp = 0.2 + Math.abs(Math.sin(time * 26)) * 0.28;
    ctx.fillStyle = 'rgba(168, 224, 36, 0.34)';
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.65, 0, Math.PI * 2);
    ctx.fill();

    // Upper & lower energy fangs snapping forward
    for (const sign of [-1, 1]) {
      ctx.save();
      ctx.rotate(sign * chomp);
      ctx.fillStyle = p.color || '#a8e024';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(-r * 1.4, sign * r * 0.15);
      ctx.lineTo(r * 1.85, sign * r * 0.28);
      ctx.lineTo(r * 1.1, sign * r * 0.92);
      ctx.lineTo(r * 0.5, sign * r * 0.5);
      ctx.lineTo(-r * 0.15, sign * r * 0.88);
      ctx.lineTo(-r * 1.4, sign * r * 0.52);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Fiery amber throat core
    ctx.fillStyle = p.accent || '#e85d04';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(-r * 0.25, 0, r * 0.52, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fefce8';
    ctx.beginPath();
    ctx.arc(-r * 0.18, 0, r * 0.24, 0, Math.PI * 2);
    ctx.fill();
  },

  dino_fang_missile(ctx, p, r, time) {
    // 霸龍砲鎧王 (combine_rexarmor secondary): tusked amber-lime dino-claw siege warhead!
    ctx.rotate(p.angle || 0);
    const flicker = 0.85 + Math.sin(time * 38) * 0.2;
    ctx.fillStyle = '#e85d04';
    ctx.beginPath();
    ctx.moveTo(-r * 2.9 * flicker, 0);
    ctx.lineTo(-r * 1.0, -r * 0.82);
    ctx.lineTo(-r * 1.0, r * 0.82);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#a8e024';
    ctx.beginPath();
    ctx.moveTo(-r * 1.9 * flicker, 0);
    ctx.lineTo(-r * 0.9, -r * 0.4);
    ctx.lineTo(-r * 0.9, r * 0.4);
    ctx.closePath();
    ctx.fill();

    // Tusked armored body with twin forward fang-fins
    ctx.fillStyle = p.color || '#e85d04';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(r * 2.05, 0);
    ctx.lineTo(r * 0.55, -r * 0.86);
    ctx.lineTo(r * 0.95, -r * 1.32);
    ctx.lineTo(-r * 1.1, -r * 0.72);
    ctx.lineTo(-r * 1.1, r * 0.72);
    ctx.lineTo(r * 0.95, r * 1.32);
    ctx.lineTo(r * 0.55, r * 0.86);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = p.accent || '#ffb703';
    ctx.beginPath();
    ctx.moveTo(r * 1.65, 0);
    ctx.lineTo(-r * 0.45, -r * 0.44);
    ctx.lineTo(-r * 0.45, r * 0.44);
    ctx.closePath();
    ctx.fill();
  },

  paladin_spear(ctx, p, r) {
    // 天鷹重盾王 (combine_hawkpaladin): winged royal-blue & violet knight javelin with golden crossguard!
    ctx.rotate(p.angle || 0);
    // Spiraling cyan slipstream wake
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-r * 2.8, -r * 0.45);
    ctx.quadraticCurveTo(-r * 1.2, r * 0.65, r * 0.4, -r * 0.3);
    ctx.stroke();

    // Violet energy shaft
    ctx.fillStyle = p.accent || '#7c3aed';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.7;
    roundRect(ctx, -r * 2.1, -r * 0.28, r * 2.8, r * 0.56, r * 0.24);
    ctx.fill();
    ctx.stroke();

    // Golden eagle-wing crossguard
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(r * 0.55, 0);
    ctx.lineTo(-r * 0.35, -r * 1.22);
    ctx.lineTo(-r * 0.1, 0);
    ctx.lineTo(-r * 0.35, r * 1.22);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Sapphire diamond spearhead
    ctx.fillStyle = p.color || '#0369a1';
    ctx.beginPath();
    ctx.moveTo(r * 2.65, 0);
    ctx.lineTo(r * 0.45, -r * 0.65);
    ctx.lineTo(r * 0.15, 0);
    ctx.lineTo(r * 0.45, r * 0.65);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.moveTo(r * 2.15, 0);
    ctx.lineTo(r * 0.6, -r * 0.26);
    ctx.lineTo(r * 0.6, r * 0.26);
    ctx.closePath();
    ctx.fill();
  },

  plasma_orb(ctx, p, r, time) {
    const spin = time * 16 + (p.elapsed || 0) * 14;
    const ox = Math.cos(spin) * (r * 0.95);
    const oy = Math.sin(spin) * (r * 0.95);

    ctx.strokeStyle = '#67e8f9';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-ox, -oy);
    ctx.lineTo(-oy * 0.45, ox * 0.45);
    ctx.lineTo(ox, oy);
    ctx.stroke();

    drawPlasmaCrystal(ctx, ox, oy, r, '#a855f7');
    drawPlasmaCrystal(ctx, -ox, -oy, r, '#38bdf8');
  },

  star_nova(ctx, p, r, time) {
    const rot = time * 10;
    ctx.fillStyle = 'rgba(250, 204, 21, 0.34)';
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.85, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.rotate(rot);
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const rad = i % 2 === 0 ? r * 1.65 : r * 0.68;
      const a = (i * Math.PI) / 4;
      if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#38bdf8';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.38, 0, Math.PI * 2);
    ctx.fill();
  },

  demon_plasma_ring(ctx, p, r, time) {
    const spin = time * 14;
    ctx.rotate(p.angle || 0);
    ctx.strokeStyle = '#090514';
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.65, r * 0.85, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#c026d3';
    ctx.lineWidth = 3.6;
    ctx.stroke();

    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.15, r * 0.56, spin * 0.25, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2);
    ctx.fill();
  },

  demon_meteor(ctx, p, r, time) {
    ctx.rotate(p.angle || 0);
    const flick = 0.86 + Math.sin(time * 38) * 0.2;
    ctx.fillStyle = '#c026d3';
    ctx.beginPath();
    ctx.moveTo(-r * 3.2 * flick, 0);
    ctx.lineTo(-r * 0.9, -r * 1.05);
    ctx.lineTo(-r * 1.4, 0);
    ctx.lineTo(-r * 0.9, r * 1.05);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.moveTo(-r * 2.2 * flick, 0);
    ctx.lineTo(-r * 0.7, -r * 0.65);
    ctx.lineTo(-r * 0.7, r * 0.65);
    ctx.closePath();
    ctx.fill();

    ctx.rotate(time * 9);
    ctx.fillStyle = '#701a75';
    ctx.strokeStyle = '#090514';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 === 0 ? r * 1.35 : r * 0.82;
      const a = (i * Math.PI) / 5;
      if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.48, 0, Math.PI * 2);
    ctx.fill();
  },

  ufo_ring(ctx, p, r) {
    ctx.rotate(p.angle || 0);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.45, r * 0.72, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 2.8;
    ctx.stroke();
    ctx.fillStyle = '#d1fae5';
    ctx.beginPath();
    ctx.arc(r * 0.3, 0, r * 0.34, 0, Math.PI * 2);
    ctx.fill();
  },

  frost_fan(ctx, p, r, time) {
    ctx.rotate(time * 14);
    ctx.fillStyle = '#7cd4fd';
    ctx.strokeStyle = '#181414';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.6);
    ctx.lineTo(r * 0.9, 0);
    ctx.lineTo(0, r * 1.6);
    ctx.lineTo(-r * 0.9, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f0f9ff';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2);
    ctx.fill();
  },

  ghost_fire(ctx, p, r) {
    ctx.rotate(p.angle || 0);
    ctx.fillStyle = '#e69b1a';
    ctx.strokeStyle = '#181414';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-r * 2.1, 0);
    ctx.quadraticCurveTo(-r * 0.4, -r * 1.3, r * 1.1, 0);
    ctx.quadraticCurveTo(-r * 0.4, r * 1.3, -r * 2.1, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#25a8f5';
    ctx.beginPath();
    ctx.arc(r * 0.25, 0, r * 0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.arc(r * 0.35, 0, r * 0.28, 0, Math.PI * 2);
    ctx.fill();
  },

  siphon_orb(ctx, p, r, time) {
    ctx.rotate(time * -9);
    ctx.fillStyle = '#6d28d9';
    ctx.strokeStyle = '#181414';
    ctx.lineWidth = 2.3;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#ff70a6';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.45, r * 0.62, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#fbcfe8';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.45, 0, Math.PI * 2);
    ctx.fill();
  },

  cosmic_bolt(ctx, p, r) {
    ctx.rotate(p.angle || 0);
    ctx.fillStyle = '#4338ca';
    ctx.strokeStyle = '#181414';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(r * 1.5, 0);
    ctx.lineTo(-r * 0.4, -r * 0.9);
    ctx.lineTo(-r * 1.5, 0);
    ctx.lineTo(-r * 0.4, r * 0.9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.44, 0, Math.PI * 2);
    ctx.fill();
  },

  kappa_water(ctx, p, r) {
    ctx.rotate(p.angle || 0);
    ctx.fillStyle = '#38bdf8';
    ctx.strokeStyle = '#181414';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.5, r * 0.82, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.arc(r * 0.4, -r * 0.2, r * 0.34, 0, Math.PI * 2);
    ctx.fill();
  },

  kitsune_orb(ctx, p, r, time) {
    ctx.rotate(time * 10);
    ctx.fillStyle = '#c92b6b';
    ctx.strokeStyle = '#181414';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#ff5ca8';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.72, 0, Math.PI * 1.5);
    ctx.stroke();
    ctx.fillStyle = '#fce7f3';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
    ctx.fill();
  },

  mortar_shell(ctx, p, r, time) {
    ctx.rotate(time * 12);
    ctx.fillStyle = 'rgba(253, 224, 71, 0.34)';
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = p.color || '#556b43';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 12; i++) {
      const rad = i % 2 === 0 ? r * 1.28 : r * 0.85;
      const a = (i * Math.PI) / 6;
      if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = p.accent || '#fde047';
    ctx.beginPath();
    ctx.arc(-r * 0.2, -r * 0.2, r * 0.35, 0, Math.PI * 2);
    ctx.fill();
  },

  rocket(ctx, p, r, time) {
    ctx.rotate(p.angle || 0);
    const flicker = 0.85 + Math.sin(time * 42) * 0.22;
    ctx.fillStyle = p.accent || '#ff4d1a';
    ctx.beginPath();
    ctx.moveTo(-r * 3.1 * flicker, 0);
    ctx.lineTo(-r * 1.1, -r * 0.85);
    ctx.lineTo(-r * 1.45, 0);
    ctx.lineTo(-r * 1.1, r * 0.85);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffa07a';
    ctx.beginPath();
    ctx.moveTo(-r * 2.2 * flicker, 0);
    ctx.lineTo(-r * 1.0, -r * 0.46);
    ctx.lineTo(-r * 1.0, r * 0.46);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#dc2626';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-r * 1.25, -r * 0.55);
    ctx.lineTo(-r * 1.6, -r * 1.35);
    ctx.lineTo(-r * 0.55, -r * 0.65);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-r * 1.25, r * 0.55);
    ctx.lineTo(-r * 1.6, r * 1.35);
    ctx.lineTo(-r * 0.55, r * 0.65);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(r * 1.85, 0);
    ctx.quadraticCurveTo(r * 1.0, -r * 0.85, -r * 1.15, -r * 0.72);
    ctx.lineTo(-r * 1.15, r * 0.72);
    ctx.quadraticCurveTo(r * 1.0, r * 0.85, r * 1.85, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = p.color || '#f97316';
    ctx.beginPath();
    ctx.moveTo(r * 1.85, 0);
    ctx.quadraticCurveTo(r * 1.2, -r * 0.72, r * 0.45, -r * 0.72);
    ctx.lineTo(r * 0.45, r * 0.72);
    ctx.quadraticCurveTo(r * 1.2, r * 0.72, r * 1.85, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  },

  magma_shell(ctx, p, r, time) {
    ctx.rotate(p.angle || 0);
    const flicker = 0.86 + Math.sin(time * 36) * 0.2;
    // Blazing molten wake (zero shadowBlur)
    ctx.fillStyle = '#d9531e';
    ctx.beginPath();
    ctx.moveTo(-r * 3.1 * flicker, 0);
    ctx.lineTo(-r * 0.9, -r * 1.05);
    ctx.lineTo(-r * 1.35, 0);
    ctx.lineTo(-r * 0.9, r * 1.05);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = p.accent || '#ffb703';
    ctx.beginPath();
    ctx.moveTo(-r * 2.1 * flicker, 0);
    ctx.lineTo(-r * 0.7, -r * 0.58);
    ctx.lineTo(-r * 0.7, r * 0.58);
    ctx.closePath();
    ctx.fill();

    // Heavy armored volcanic shell
    ctx.fillStyle = '#27272a';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(r * 0.15, 0, r * 1.35, r * 0.96, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Molten copper armor band & glowing core
    ctx.fillStyle = p.color || '#d9531e';
    ctx.beginPath();
    ctx.arc(r * 0.3, 0, r * 0.76, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(r * 0.45, -r * 0.1, r * 0.36, 0, Math.PI * 2);
    ctx.fill();
  },
};

const STAGE_THEMES = {
  meadow: { skyTop: '#38bdf8', skyBot: '#e0f2fe', hill: '#86efac', ground: '#4ade80', lane: '#dcfce7', border: '#22c55e' },
  canyon: { skyTop: '#fb923c', skyBot: '#fef3c7', hill: '#fdba74', ground: '#f59e0b', lane: '#ffedd5', border: '#ea580c' },
  skybridge: { skyTop: '#6366f1', skyBot: '#dbeafe', hill: '#93c5fd', ground: '#64748b', lane: '#e2e8f0', border: '#3b82f6' },
  port: { skyTop: '#0284c7', skyBot: '#bae6fd', hill: '#94a3b8', ground: '#475569', lane: '#cbd5e1', border: '#0ea5e9' },
  fortress: { skyTop: '#312e81', skyBot: '#6d28d9', hill: '#4c1d95', ground: '#475569', lane: '#64748b', border: '#f43f5e' },
  shrine: { skyTop: '#1e1b4b', skyBot: '#4338ca', hill: '#312e81', ground: '#475569', lane: '#94a3b8', border: '#dc2626' },
  sanctuary: { skyTop: '#2563eb', skyBot: '#fef3c7', hill: '#d6d3d1', ground: '#d97706', lane: '#fef9c3', border: '#f59e0b' },
  volcano: { skyTop: '#b91c1c', skyBot: '#fdba74', hill: '#7c2d12', ground: '#78350f', lane: '#fed7aa', border: '#f97316' },
  stargate: { skyTop: '#1b2a5c', skyBot: '#4338ca', hill: '#312e81', ground: '#64748b', lane: '#cbd5e1', border: '#5ce1e6' },
  demon_meadow: { skyTop: '#1e1b4b', skyBot: '#581c87', hill: '#312e81', ground: '#3b2f5c', lane: '#433863', border: '#c026d3' },
  demon_canyon: { skyTop: '#450a0a', skyBot: '#9a3412', hill: '#7c2d12', ground: '#451a1a', lane: '#522222', border: '#f97316' },
  demon_skybridge: { skyTop: '#0f172a', skyBot: '#3b0764', hill: '#312e81', ground: '#1e293b', lane: '#334155', border: '#e879f9' },
  demon_port: { skyTop: '#172554', skyBot: '#701a75', hill: '#334155', ground: '#27273f', lane: '#353554', border: '#f43f5e' },
  demon_fortress: { skyTop: '#090514', skyBot: '#450a0a', hill: '#1f1235', ground: '#1c1429', lane: '#2d1b3d', border: '#facc15' },
  demon_shrine: { skyTop: '#1a0616', skyBot: '#7f1d1d', hill: '#3b0724', ground: '#2d1522', lane: '#472536', border: '#facc15' },
};

export const ACE_HOVER_LIFT_PX = 16;
export const WYVERN_SKIM_LIFT_PX = 14;

const COMBINER_CLASS_BADGES = {
  human_human: { text: '✨ 人型合體降臨！', ring: '#facc15' },
  beast_beast: { text: '🔥 雙獸巨神降臨！', ring: '#fb923c' },
  beast_human: { text: '⚡ 人獸連攜降臨！', ring: '#38f6ff' },
};

function drawCombinerFallbackSilhouette(ctx, u, drawSize, spriteOffsetY, centerY) {
  const r = drawSize * 0.34;
  ctx.fillStyle = u.color || '#1d4ed8';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.6;

  if (u.flying || u.typeId === 'combine_jadewyvern') {
    // Winged beast / aerial knight silhouette
    ctx.beginPath();
    ctx.moveTo(-r * 1.15, centerY - r * 0.55);
    ctx.lineTo(0, centerY - r * 0.15);
    ctx.lineTo(r * 1.05, centerY - r * 0.45);
    ctx.lineTo(r * 0.65, centerY + r * 0.45);
    ctx.lineTo(-r * 0.75, centerY + r * 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (u.isBeast || u.form === 'beast') {
    // Heavy quadruped / beast-titan silhouette
    roundRect(ctx, -r * 1.05, centerY - r * 0.45, r * 2.1, r * 1.05, r * 0.28);
    ctx.fill();
    ctx.stroke();
  } else {
    // Heroic mecha / hybrid silhouette
    roundRect(ctx, -r * 0.72, spriteOffsetY + drawSize * 0.14, r * 1.44, drawSize * 0.72, r * 0.25);
    ctx.fill();
    ctx.stroke();
  }

  // Accent core crest
  ctx.fillStyle = u.accent || '#38e8ff';
  ctx.beginPath();
  ctx.moveTo(0, centerY - r * 0.35);
  ctx.lineTo(r * 0.38, centerY);
  ctx.lineTo(0, centerY + r * 0.35);
  ctx.lineTo(-r * 0.38, centerY);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

export class BattleRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 960;
    this.height = 380;
    this.groundY = 330;
    this.airY = 152;
    this.dpr = 1;
    this._bgCache = null;
    this._bgCacheKey = '';
    this._promptDraws = [];
    this._armamentOpts = { centerY: 0, drawSize: 0, time: 0, uid: 0 };
    this._mechaAnimState = createMechaAttackAnimState();
    this._atkFxOpts = { sprite: null, drawSize: 0, spriteOffsetY: 0, centerY: 0, time: 0, uid: 0 };
    this._baseAuraEvo1 = null;
    this._baseAuraEvo2 = null;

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
    this._baseAuraEvo1 = null;
    this._baseAuraEvo2 = null;
  }

  resize() {
    if (!this.canvas?.parentElement) return;
    const rect = this.canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(640, Math.floor(rect.width || 960));
    const h = Math.max(280, Math.min(460, Math.floor(rect.height || 360)));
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
    this.groundY = h - 48;
    this.airY = Math.max(108, Math.round(h * 0.42));
    if (resized && this._lastState) {
      this.render(this._lastState);
    }
  }

  render(state) {
    this._lastState = state;
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    const theme = STAGE_THEMES[state.stage.theme] || STAGE_THEMES.meadow;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.save();
    if (state.shakeTimer > 0) {
      const mag = state.shakeIntensity * (state.shakeTimer / 0.35);
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    // 1. Offscreen-Cached Stage Backdrop Image (with Demon-King atmospheric wash or procedural fallback)
    const rawTheme = state.stage.theme || 'meadow';
    const isDemonTheme = rawTheme.startsWith('demon_');
    const baseTheme = isDemonTheme ? rawTheme.slice(6) : rawTheme;
    const bgImg = getSprite(`bg:${baseTheme}`);
    this.drawStaticBackdropCached(ctx, W, H, rawTheme, isDemonTheme, theme, bgImg);
    this.drawBackdropDecor(ctx, W, state.time, rawTheme);

    const toX = (wx) => 98 + (wx / 1000) * (W - 196);

    // 3. Bases
    this.drawPlayerBase(ctx, toX(0), this.groundY, state);
    this.drawEnemyBase(ctx, toX(1000), this.groundY, state);

    // 4. Sniper Lock Guide Line (subtle sightline from player turret to locked target!)
    if (state.lockedTarget && state.lockedTarget.kind !== 'playerBase') {
      const tc = state.getTargetCoords(state.lockedTarget);
      this.drawLockSightline(ctx, toX(32), this.groundY - 52, toX(tc.x), tc.y, state.time);
    }

    // 4.4 Stage Environmental Gimmicks (Geothermal geysers, Skybridge wind bands, Demon lightning)
    this.drawStageGimmickEffects(ctx, W, H, toX, state);

    // 4.5 Ground Fire Zones (Missile & Scorched Earth + Demon Molten Lava Zones)
    if (state.fireZones?.length > 0) {
      this.drawFireZones(ctx, toX, state.fireZones, state.time);
    }
    if (state.enemyFireZones?.length > 0) {
      this.drawEnemyFireZones(ctx, toX, state.enemyFireZones, state.time);
    }

    // 4.6 Blink-Dash Afterimages (Saber + Yokai Blink-Step)
    if (state.afterimages?.length > 0) {
      this.drawAfterimages(ctx, toX, state.afterimages);
    }

    // 4.7 Yokai Tri-Fusion (百鬼合體) & Allied Mecha Combiner (我方機甲合體) Magic Circles & Beams
    if (state.gattaiAnims?.length > 0) {
      drawGattaiAnims(
        ctx,
        state.gattaiAnims,
        state.enemies,
        toX,
        (anim) => anim.targetY,
        (m) => (m.flying ? this.airY : this.groundY) - 38,
        state.time,
        this.groundY
      );
    }
    if (state.allyCombineAnims?.length > 0) {
      this.drawAllyCombineAnims(ctx, toX, state.allyCombineAnims, state.allies, state.time);
    }
    if (state.combineOffer) {
      this.drawCombineOfferLink(ctx, toX, state.combineOffer, state.allies, state.time);
    }

    // 5. Units
    const dominantBranch = state.dominantTalentBranch || 'default';
    const gravityMode = state.gravityState?.mode || null;
    const isZeroG = Boolean(state.isZeroGravity?.());
    for (const u of state.allies) {
      const sx = toX(u.x);
      const sy = (u.flying ? this.airY : this.groundY) + (u.yJitter || 0);
      const zeroGLift = !u.flying && isZeroG ? 36 + Math.sin(state.time * 4.2 + u.uid) * 6 : 0;
      this.drawQMecha(
        ctx,
        sx,
        sy,
        u,
        state.time,
        state.redOverdriveTimer > 0 || state.cannonFrenzyTimer > 0,
        dominantBranch,
        zeroGLift,
        gravityMode
      );
    }

    const promptDraws = this._promptDraws;
    promptDraws.length = 0;
    const shadowBarrierActive = state.hasActiveShadowCrystal?.();
    for (const e of state.enemies) {
      const sx = toX(e.x);
      const sy = (e.flying ? this.airY : this.groundY) + (e.yJitter || 0);
      const enemyZeroGLift = !e.flying && isZeroG ? 14 + Math.sin(state.time * 3.8 + e.uid) * 4 : 0;
      if (shadowBarrierActive) {
        ctx.save();
        ctx.strokeStyle = 'rgba(192, 132, 252, 0.72)';
        ctx.fillStyle = 'rgba(168, 85, 247, 0.14)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.ellipse(sx, sy - 24 - enemyZeroGLift, 34, 24, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      const isLocked = state.lockedTarget?.kind === 'enemy' && state.lockedTarget.uid === e.uid;
      const hasSat = Boolean(e.orbitalSatellites > 0 && state.hasActiveBossSatellite?.(e.uid));
      const topY = this.drawEnemy(ctx, sx, sy, e, state.time, isLocked, hasSat, enemyZeroGLift);
      if (e.prompt) {
        const isPossessing = Boolean(e.possessing);
        promptDraws.push({
          x: sx,
          y: topY - 14,
          prompt: e.prompt,
          isLocked,
          isBossCharging: Boolean(e.isBoss && e.charging),
          chargeSec: e.isBoss && e.charging ? Math.ceil(Math.max(0, e.chargeRemaining)) : 0,
          isPossessing,
          possessSec: isPossessing ? Math.ceil(Math.max(0, e.possessTimer || 0)) : 0,
          isPossessedMecha: Boolean(e.isPossessedMecha),
          tagColor: e.isBoss ? '#ef4444' : isPossessing || e.isPossessedMecha ? '#c06cff' : e.flying ? '#a855f7' : '#38bdf8',
          priority: isLocked ? 3 : (e.isBoss || isPossessing) ? 2 : 1,
        });
      }
    }

    // 5.5 Active Possession Spirit Tethers (Menreiki -> Target Ally) & Star Sniper Red-Line Lasers
    if (state.enemies?.some((e) => e.hp > 0 && e.possessing && e.possessTargetUid)) {
      this.drawPossessionTethers(ctx, toX, state.enemies, state.allies, state.time);
    }
    if (state.enemies?.some((e) => e.hp > 0 && e.snipeAiming)) {
      this.drawSniperLasers(ctx, toX, state.enemies, state.allies, state.time);
    }

    // 5.6 Shootable Stage Gimmick Targets (Naval Core / Shadow Crystal / Yokai Lantern / Rune Wall / Lava Boulder / Warp Gate / Boss Satellite)
    if (state.skyPortal) {
      this.drawSkyPortal(ctx, toX, state);
    }
    if (state.allyWarpGate && state.allyWarpGate.timer > 0) {
      this.drawAllyWarpGate(ctx, toX(state.allyWarpGate.x), this.groundY - 56, state.allyWarpGate, state.time);
    }
    if (state.gimmickTargets?.length > 0) {
      this.drawGimmickTargets(ctx, toX, state, promptDraws);
    }

    // 6. Shootable Parachute Airdrop
    if (state.airdrop) {
      const ax = toX(state.airdrop.x) + Math.sin(state.airdrop.sway) * 10;
      const ay = state.airdrop.y;
      const isLocked = state.lockedTarget?.kind === 'airdrop' && state.lockedTarget.uid === state.airdrop.uid;
      this.drawAirdrop(ctx, ax, ay, state.airdrop.sway, state.airdrop.chip, isLocked, state.time);
      if (state.airdrop.prompt) {
        promptDraws.push({
          x: ax,
          y: ay < 110 ? ay + 84 : ay - 56,
          prompt: state.airdrop.prompt,
          isLocked,
          isAirdrop: true,
          chipBadge: `${state.airdrop.chip.icon} ${state.airdrop.chip.badge}`,
          tagColor: '#facc15',
          priority: isLocked ? 3 : 2,
        });
      }
    }

    // 6.5 Allied Mecha Combiner Golden Prompt (floating above linked pair)
    if (state.combineOffer && state.combineOffer.prompt) {
      const offer = state.combineOffer;
      const isLocked = state.lockedTarget?.kind === 'combine' && state.lockedTarget.uid === offer.uid;
      promptDraws.push({
        x: toX(offer.x),
        y: offer.y,
        prompt: offer.prompt,
        isLocked,
        isCombine: true,
        combineBadge: `✨ 合體・${offer.def.name}`,
        tagColor: '#facc15',
        priority: isLocked ? 4 : 3,
      });
    }

    // Enemy Base Fallback Siege Prompt (when battlefield has no active enemy)
    if (state.enemyBasePrompt) {
      const isLocked = state.lockedTarget?.kind === 'base';
      const baseSize = getEnemyBaseSize(state.stage, this.groundY - 26);
      promptDraws.push({
        x: toX(970),
        y: Math.max(46, this.groundY - baseSize - 18),
        prompt: state.enemyBasePrompt,
        isLocked,
        isBaseTarget: true,
        tagColor: '#f97316',
        priority: isLocked ? 3 : 1,
      });
    }

    // Player Base Repair Prompt (when cleared & base can still be repaired)
    if (state.playerBasePrompt) {
      const isLocked = state.lockedTarget?.kind === 'playerBase';
      const pSize = 166 + (state.baseEvoStage || 0) * 12;
      promptDraws.push({
        x: toX(42),
        y: Math.max(46, this.groundY - pSize * 0.92 - 22),
        prompt: state.playerBasePrompt,
        isLocked,
        isPlayerBaseTarget: true,
        tagColor: '#4ade80',
        priority: isLocked ? 4 : 2,
      });
    }

    // 7. Shockwaves, Muzzle Flashes, Projectiles, Slashes, Chain Lightning, Laser Beams, Flying Energy Orbs
    for (const sw of state.shockwaves || []) {
      drawShockwave(ctx, toX(sw.x), sw.y, sw);
    }
    for (const mf of state.muzzleFlashes || []) {
      drawMuzzleFlash(ctx, toX(mf.x), mf.y, mf);
    }
    for (const p of state.projectiles || []) {
      this.drawProjectile(ctx, toX(p.x), p.y, p, state.time);
    }
    for (const sl of state.slashes || []) {
      drawSlash(ctx, toX(sl.x), sl.y, sl);
    }
    if (state.chainArcs?.length > 0) {
      drawChainArcs(ctx, state.chainArcs, toX, null, 'chain');
    }
    if (state.cosmicLinks?.length > 0) {
      this.drawCosmicLinks(ctx, state.cosmicLinks, toX);
    }
    for (const b of state.beams || []) {
      if (isMegaCannonBeam(b)) {
        drawMegaCannonBeam(ctx, this.width, this.height, toX(b.x1), b.y1, toX(b.x2), b.y2, b, state.time);
      } else {
        drawBeam(ctx, toX(b.x1), b.y1, toX(b.x2), b.y2, b, state.time);
      }
    }
    if (state.enemyUltWindup > 0) {
      drawEnemyCannonTelegraph(ctx, W, this.groundY, this.airY, toX, state);
    }
    if (state.enemyCannonEffects?.length > 0) {
      drawEnemyCannonEffects(ctx, W, this.groundY, this.airY, toX, state.enemyCannonEffects, state.time);
    }
    const orbEndX = Math.max(120, W - 210);
    for (const orb of state.energyOrbs || []) {
      drawEnergyOrb(ctx, orb, toX(orb.fromX), orb.fromY, orbEndX, 12, 52);
    }

    // 8. Batched Particles & Demon Shield Shards (single save/restore outside hot loop)
    drawParticlesBatched(ctx, state.particles, toX);
    if (state.demonShards?.length > 0) {
      this.drawDemonShards(ctx, toX, state.demonShards);
    }

    // 9. Target Word Prompts (vertically staggered to prevent overlap & never hide base HP bars)
    const enemyBaseBarRect = this.getEnemyBaseBarRect(toX(1000), this.groundY, state);
    const playerBaseBarRect = this.getPlayerBaseBarRect(toX(0), this.groundY, state);
    this.resolvePromptLayout(ctx, W, promptDraws, [enemyBaseBarRect, playerBaseBarRect]);
    promptDraws.sort((a, b) => a.priority - b.priority);
    for (const pd of promptDraws) {
      this.drawTargetPromptBadge(ctx, W, pd);
    }

    // 9.5 Base HP / Shield / Enemy Ult Bars (always drawn above word cards for maximum readability)
    this.drawBaseStatusBars(ctx, toX(0), toX(1000), this.groundY, state);

    // 10. Floating Combat Texts (single save/restore outside hot loop)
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

    // 11. Top Combat Status / Boss Duel Bar / Enemy Fortress Telegraph Banner
    const duelSubBoss = state.isBossDuel ? state.enemies.find((e) => e.hp > 0 && e.isDuelSubBoss) : null;
    if (state.isBossDuel) {
      this.drawBossDuelBar(ctx, W, state, duelSubBoss);
    }
    const statusTopY = state.isBossDuel ? (duelSubBoss ? 80 : 58) : 8;
    this.drawStageGimmickStatusPill(ctx, W, state);
    if (state.enemyUltWindup > 0) {
      const isSuper = state.enemyUltKind === 'super';
      const sec = Math.max(1, Math.ceil(state.enemyUltWindup));
      const cannonDef = state.enemyUltDef || state.enemyCannonDef;
      const pulse = 0.86 + Math.sin(state.time * 16) * 0.14;
      ctx.save();
      ctx.globalAlpha = pulse;
      ctx.fillStyle = isSuper ? 'rgba(162, 28, 175, 0.94)' : (cannonDef?.bgTint || 'rgba(185, 28, 28, 0.94)');
      ctx.strokeStyle = isSuper ? '#fde047' : (cannonDef?.accentColor || '#fca5a5');
      ctx.lineWidth = 2.5;
      this.roundRect(ctx, W / 2 - 108, statusTopY, 216, 28, 14);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = '900 13px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      const label = cannonDef ? `${cannonDef.icon} ${cannonDef.name} ${sec}秒` : (isSuper ? `💥 暗影滅軍砲 ${sec}秒` : `⚠️ 敵堡大招 ${sec}秒`);
      ctx.fillText(label, W / 2, statusTopY + 19);
      ctx.restore();
    } else if (state.overheatTimer > 0) {
      const sec = Math.max(1, Math.ceil(state.overheatTimer));
      const pulse = 0.88 + Math.sin(state.time * 14) * 0.12;
      ctx.save();
      ctx.globalAlpha = pulse;
      ctx.fillStyle = 'rgba(194, 65, 12, 0.94)';
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.5;
      this.roundRect(ctx, W / 2 - 90, statusTopY, 180, 28, 14);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = '900 13px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`🔥 過熱冷卻 ${sec}秒`, W / 2, statusTopY + 19);
      ctx.restore();
    } else if (state.redOverdriveTimer > 0) {
      ctx.save();
      ctx.fillStyle = 'rgba(239, 68, 68, 0.92)';
      this.roundRect(ctx, W / 2 - 86, statusTopY, 172, 26, 13);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = '800 13px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🔥 連擊加速中！', W / 2, statusTopY + 18);
      ctx.restore();
    } else if (state.reactorTimer <= 0 && (state.allies.length > 0 || state.time > 2.5)) {
      ctx.save();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2;
      this.roundRect(ctx, W / 2 - 74, statusTopY, 148, 26, 13);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.font = '800 13px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('⚡ 打字充能！', W / 2, statusTopY + 18);
      ctx.restore();
    }

    ctx.restore();

    // 11.5 Non-blocking Boss Duel Phase Banner, Allied Combiner Banner & Conquest Affix Banner
    if (state.duelBanner && state.duelBanner.timer > 0) {
      this.drawDuelBanner(ctx, W, H, state.duelBanner);
    } else if (state.combineBanner && state.combineBanner.timer > 0) {
      this.drawCombineBanner(ctx, W, H, state.combineBanner);
    } else if (state.conquestBanner && state.conquestBanner.timer > 0) {
      this.drawConquestBanner(ctx, W, H, state.conquestBanner);
    }

    // 12. Base Cannon Cut-Ins (drawn outside shake transform)
    if (state.cannonCutin) {
      drawCannonCutin(ctx, W, H, state.cannonCutin);
    } else if (state.enemyCannonCutin) {
      drawEnemyCannonCutin(ctx, W, H, state.enemyCannonCutin);
    }
  }

  drawStageGimmickEffects(ctx, W, H, toX, state) {
    // Stage 2: Geothermal Vent Warnings & Magma Columns
    if (state.geysers?.length > 0) {
      ctx.save();
      for (const g of state.geysers) {
        const sx = toX(g.x);
        const rx = Math.max(34, (g.radius / 1000) * (W - 196));
        if (g.phase === 'warn') {
          const pulse = 0.55 + Math.sin(state.time * 18) * 0.35;
          ctx.fillStyle = `rgba(249, 115, 22, ${0.22 * pulse})`;
          ctx.strokeStyle = '#f97316';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.ellipse(sx, this.groundY - 4, rx, 13, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          // Glowing warning fissure lines
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(sx - rx * 0.55, this.groundY - 4);
          ctx.lineTo(sx - rx * 0.15, this.groundY - 8);
          ctx.lineTo(sx + rx * 0.2, this.groundY - 1);
          ctx.lineTo(sx + rx * 0.55, this.groundY - 5);
          ctx.stroke();
        } else {
          // Erupting cel-shaded magma geyser column
          const colH = g.intense
            ? 152 + Math.sin(state.time * 24 + g.uid) * 18
            : 128 + Math.sin(state.time * 22 + g.uid) * 14;
          const colW = rx * (g.intense ? 0.78 : 0.72);
          ctx.fillStyle = g.intense ? '#dc2626' : '#ea580c';
          ctx.strokeStyle = '#431407';
          ctx.lineWidth = 3;
          this.roundRect(ctx, sx - colW * 0.5, this.groundY - colH, colW, colH - 2, 16);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#fde047';
          this.roundRect(ctx, sx - colW * 0.24, this.groundY - colH + 10, colW * 0.48, colH - 14, 10);
          ctx.fill();

          if (g.intense) {
            ctx.fillStyle = 'rgba(253, 224, 71, 0.34)';
            ctx.beginPath();
            ctx.ellipse(sx, this.groundY - 4, rx * 1.16, 17, 0, 0, Math.PI * 2);
            ctx.fill();
          }

          // Base lava ring
          ctx.fillStyle = 'rgba(251, 146, 60, 0.75)';
          ctx.beginPath();
          ctx.ellipse(sx, this.groundY - 4, rx, 14, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // Ambient rising volcanic embers (pure deterministic time-based circles, zero shadowBlur)
    if (state.gimmickConfig?.lavaEmbers || state.stage?.theme === 'volcano') {
      ctx.save();
      for (let i = 0; i < 14; i++) {
        const speed = 38 + (i % 4) * 14;
        const rawY = (state.time * speed + i * 47) % (H + 24);
        const ey = H + 12 - rawY;
        const baseEx = ((i * 97 + 41) % (W - 40)) + 20;
        const ex = baseEx + Math.sin(state.time * (1.8 + (i % 3) * 0.6) + i * 1.7) * 16;
        const er = i % 3 === 0 ? 3.2 : 2.2;
        ctx.globalAlpha = 0.38 + (i % 3) * 0.2;
        ctx.fillStyle = i % 2 === 0 ? '#fde047' : '#f97316';
        ctx.beginPath();
        ctx.arc(ex, ey, er, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Stage 3: Skybridge Tailwind / Headwind Flow Ribbons + Demon 3 Thunder Warnings
    if (state.windState && state.windState.dir !== 0) {
      const dir = state.windState.dir;
      const col = dir === 1 ? 'rgba(56, 189, 248, 0.48)' : 'rgba(244, 114, 182, 0.48)';
      const accent = dir === 1 ? 'rgba(186, 230, 253, 0.65)' : 'rgba(251, 207, 232, 0.65)';
      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 0; i < 6; i++) {
        const y = 52 + i * 44;
        const speed = 260 + (i % 3) * 70;
        const raw = ((state.time * speed * dir) + i * 190) % (W + 180);
        const x = raw < -90 ? raw + W + 180 : raw > W + 90 ? raw - W - 180 : raw;
        const len = 68 + (i % 2) * 30;
        ctx.strokeStyle = i % 2 === 0 ? col : accent;
        ctx.lineWidth = i % 2 === 0 ? 3.5 : 2.2;
        ctx.beginPath();
        ctx.moveTo(x - dir * len * 0.5, y);
        ctx.lineTo(x + dir * len * 0.5, y);
        // Clean directional chevron tip
        const tipX = x + dir * len * 0.5;
        ctx.lineTo(tipX - dir * 9, y - 5);
        ctx.moveTo(tipX, y);
        ctx.lineTo(tipX - dir * 9, y + 5);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (state.windLightnings?.length > 0) {
      ctx.save();
      for (const bolt of state.windLightnings) {
        if (bolt.phase !== 'warn') continue;
        const sx = toX(bolt.x);
        const pulse = 0.5 + Math.sin(state.time * 24) * 0.4;
        ctx.strokeStyle = `rgba(232, 121, 249, ${pulse})`;
        ctx.fillStyle = `rgba(232, 121, 249, ${0.2 * pulse})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(sx, this.groundY - 6, 46, 12, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // Stage 9: Planetary High-Gravity / Zero-Gravity Visual Field
    if (state.gravityState) {
      ctx.save();
      if (state.gravityState.mode === 'high') {
        // Subtle violet compression glow strip along ground deck
        ctx.fillStyle = 'rgba(168, 85, 247, 0.16)';
        ctx.fillRect(0, this.groundY - 12, W, 16);
        ctx.strokeStyle = 'rgba(192, 132, 252, 0.42)';
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        for (let i = 0; i < 6; i++) {
          const x = 110 + i * ((W - 220) / 5);
          const span = Math.max(120, this.groundY - 40);
          const y = 32 + ((state.time * (190 + (i % 3) * 32) + i * 73) % span);
          const len = 34 + (i % 2) * 14;
          const yEnd = Math.min(this.groundY - 4, y + len);
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x, yEnd);
          ctx.moveTo(x - 5, yEnd - 7);
          ctx.lineTo(x, yEnd);
          ctx.lineTo(x + 5, yEnd - 7);
          ctx.stroke();
        }
      } else {
        // Rising cyan anti-gravity rings & motes across battlefield
        ctx.strokeStyle = 'rgba(56, 232, 255, 0.45)';
        ctx.fillStyle = 'rgba(165, 243, 252, 0.25)';
        ctx.lineWidth = 1.8;
        const span = Math.max(140, this.groundY - 30);
        for (let i = 0; i < 12; i++) {
          const bx = 56 + i * ((W - 112) / 11);
          const drift = Math.sin(state.time * 2.2 + i * 1.4) * 10;
          const y = this.groundY - ((state.time * (52 + (i % 3) * 18) + i * 47) % span);
          const r = 3.5 + (i % 3) * 2.2;
          ctx.beginPath();
          ctx.arc(bx + drift, y, r, 0, Math.PI * 2);
          if (i % 2 === 0) ctx.stroke();
          else ctx.fill();
        }
      }
      ctx.restore();
    }

    // Boss Duel telegraphed sky meteor warnings & falling streaks
    if (state.duelMeteors?.length > 0) {
      ctx.save();
      for (const m of state.duelMeteors) {
        const sx = toX(m.x);
        const rx = Math.max(36, (m.radius / 1000) * (W - 196));
        const prog = 1 - Math.max(0, Math.min(1, m.timer / (m.maxTimer || 1.6)));
        const pulse = 0.55 + Math.sin(state.time * 22 + m.uid) * 0.35;
        ctx.strokeStyle = `rgba(251, 146, 60, ${pulse.toFixed(2)})`;
        ctx.fillStyle = `rgba(239, 68, 68, ${(0.18 + prog * 0.28).toFixed(2)})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(sx, this.groundY - 5, rx, 13, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Inner shrinking impact ring
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(sx, this.groundY - 5, Math.max(6, rx * (1 - prog * 0.72)), Math.max(3, 12 * (1 - prog * 0.72)), 0, 0, Math.PI * 2);
        ctx.stroke();

        // Falling fire streak
        const my = -24 + prog * (this.groundY + 14);
        ctx.strokeStyle = '#fb923c';
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sx + 18 * (1 - prog), Math.max(0, my - 56));
        ctx.lineTo(sx, my);
        ctx.stroke();
        ctx.fillStyle = '#fde047';
        ctx.strokeStyle = '#450a0a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(sx, my, 9 + prog * 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  drawGimmickTargets(ctx, toX, state, promptDraws) {
    for (const gt of state.gimmickTargets) {
      const sx = toX(gt.x);
      const sy = gt.y;
      const isLocked = state.lockedTarget?.kind === 'gimmick' && state.lockedTarget.uid === gt.uid;
      const ttlRatio = Math.max(0, Math.min(1, gt.ttl / (gt.maxTtl || 1)));
      const secLeft = Math.max(1, Math.ceil(gt.ttl));

      ctx.save();
      ctx.translate(sx, sy);

      if (isLocked) {
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 34 + Math.sin(state.time * 12) * 3, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (gt.kind === 'naval_core') {
        // Armored Battleship Energy Core (hex reactor + glowing cyan heart + countdown ring)
        ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
        ctx.beginPath();
        ctx.ellipse(0, 38, 28, 7, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = gt.hitFlash > 0 ? '#ffffff' : '#1e293b';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 3;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const ang = (i * Math.PI) / 3 - Math.PI / 6;
          const px = Math.cos(ang) * 26;
          const py = Math.sin(ang) * 26;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(0, 0, 14 + Math.sin(state.time * 8) * 1.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#e0f2fe';
        ctx.beginPath();
        ctx.arc(-3, -3, 5.5, 0, Math.PI * 2);
        ctx.fill();

        // Countdown arc around core
        ctx.strokeStyle = ttlRatio < 0.35 ? '#f43f5e' : '#facc15';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 0, 30, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ttlRatio);
        ctx.stroke();
      } else if (gt.kind === 'shadow_crystal') {
        // Obsidian Shadow Crystal Pillar
        ctx.fillStyle = 'rgba(88, 28, 135, 0.35)';
        ctx.beginPath();
        ctx.ellipse(0, 44, 34, 9, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = gt.hitFlash > 0 ? '#ffffff' : '#581c87';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, -44);
        ctx.lineTo(20, -14);
        ctx.lineTo(15, 38);
        ctx.lineTo(-15, 38);
        ctx.lineTo(-20, -14);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Inner magenta crystal highlight facet
        ctx.fillStyle = '#e879f9';
        ctx.beginPath();
        ctx.moveTo(0, -34);
        ctx.lineTo(9, -10);
        ctx.lineTo(4, 24);
        ctx.lineTo(-4, 24);
        ctx.lineTo(-9, -10);
        ctx.closePath();
        ctx.fill();

        // Pulsing barrier ring
        const rPulse = 30 + ((state.time * 24) % 20);
        ctx.strokeStyle = 'rgba(232, 121, 249, 0.55)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, rPulse, 0, Math.PI * 2);
        ctx.stroke();
      } else if (gt.kind === 'yokai_lantern') {
        // Floating Japanese Yokai-Fire Paper Lantern
        // Warm glow aura ring
        ctx.fillStyle = 'rgba(249, 115, 22, 0.24)';
        ctx.beginPath();
        ctx.arc(0, 0, 29 + Math.sin(state.time * 7) * 2, 0, Math.PI * 2);
        ctx.fill();

        // Top & bottom lacquer caps
        ctx.fillStyle = '#1c1917';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.6;
        this.roundRect(ctx, -11, -24, 22, 6, 2);
        ctx.fill();
        ctx.stroke();
        this.roundRect(ctx, -10, 18, 20, 6, 2);
        ctx.fill();
        ctx.stroke();

        // Crimson-amber ribbed lantern body
        ctx.fillStyle = gt.hitFlash > 0 ? '#ffffff' : '#dc2626';
        ctx.beginPath();
        ctx.ellipse(0, 0, 18, 20, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.ellipse(0, 0, 10, 13, 0, 0, Math.PI * 2);
        ctx.fill();

        // Horizontal ribs
        ctx.strokeStyle = '#450a0a';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-16, -7);
        ctx.lineTo(16, -7);
        ctx.moveTo(-16, 7);
        ctx.lineTo(16, 7);
        ctx.stroke();
      } else if (gt.kind === 'rune_wall') {
        // Ancient Sanctuary Rune Barrier Wall (blocks ground enemies, detonates when shot)
        ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
        ctx.beginPath();
        ctx.ellipse(0, 48, 30, 8, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = gt.hitFlash > 0 ? '#ffffff' : '#0ea5e9';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 3;
        this.roundRect(ctx, -15, -48, 30, 96, 8);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#e0f2fe';
        ctx.beginPath();
        ctx.moveTo(0, -32);
        ctx.lineTo(8, -10);
        ctx.lineTo(0, 12);
        ctx.lineTo(-8, -10);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#0284c7';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-9, 22);
        ctx.lineTo(9, 22);
        ctx.moveTo(-6, 32);
        ctx.lineTo(6, 32);
        ctx.stroke();

        ctx.strokeStyle = ttlRatio < 0.35 ? '#f43f5e' : '#facc15';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(-22, 54);
        ctx.lineTo(-22 + 44 * ttlRatio, 54);
        ctx.stroke();
      } else if (gt.kind === 'lava_boulder') {
        // Growing Rolling Lava Boulder
        const br = gt.radius || 22;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
        ctx.beginPath();
        ctx.ellipse(0, br * 0.85, br * 1.15, 7, 0, 0, Math.PI * 2);
        ctx.fill();

        // Trailing flame wedge to the right
        ctx.fillStyle = '#f97316';
        ctx.beginPath();
        ctx.moveTo(br * 0.3, -br * 0.65);
        ctx.lineTo(br * 1.85 + Math.sin(state.time * 18) * 6, 0);
        ctx.lineTo(br * 0.3, br * 0.65);
        ctx.closePath();
        ctx.fill();

        ctx.save();
        ctx.rotate(gt.angle || 0);
        ctx.fillStyle = gt.hitFlash > 0 ? '#ffffff' : '#7c2d12';
        ctx.strokeStyle = '#1c1917';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, br, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Glowing magma cracks
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = Math.max(2, br * 0.14);
        ctx.beginPath();
        ctx.moveTo(-br * 0.65, -br * 0.2);
        ctx.lineTo(-br * 0.1, br * 0.15);
        ctx.lineTo(br * 0.55, -br * 0.35);
        ctx.moveTo(0, -br * 0.72);
        ctx.lineTo(-br * 0.1, br * 0.15);
        ctx.lineTo(br * 0.35, br * 0.62);
        ctx.stroke();
        ctx.restore();
      } else if (gt.kind === 'warp_gate') {
        if (state.skyPortal) {
          // Permanent skyPortal renders the gate underneath; draw charging warning ring & hit flash only
          if (gt.hitFlash > 0) {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
            ctx.beginPath();
            ctx.arc(0, 0, 32, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.strokeStyle = ttlRatio < 0.35 ? '#f43f5e' : '#ffd166';
          ctx.lineWidth = 4.2;
          ctx.beginPath();
          ctx.arc(0, 0, 42, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ttlRatio);
          ctx.stroke();
        } else {
          // Fallback standalone Enemy Cosmic Warp Gate
          const rot = state.time * 2.4;
          ctx.fillStyle = 'rgba(168, 85, 247, 0.28)';
          ctx.beginPath();
          ctx.ellipse(0, 48, 34, 9, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = gt.hitFlash > 0 ? '#ffffff' : '#3b0764';
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.ellipse(0, 0, 26, 44, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#a855f7';
          ctx.beginPath();
          ctx.ellipse(0, 0, 17, 33, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.save();
          ctx.rotate(rot);
          ctx.strokeStyle = '#f43f5e';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(0, 0, 11, 0, Math.PI * 1.4);
          ctx.stroke();
          ctx.restore();

          ctx.strokeStyle = ttlRatio < 0.35 ? '#f43f5e' : '#ffd166';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(0, 0, 36, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ttlRatio);
          ctx.stroke();
        }
      } else if (gt.kind === 'boss_satellite') {
        // Tether beam back to Astral Sovereign boss
        const boss = state.enemies?.find((e) => e.uid === gt.bossUid && e.hp > 0);
        if (boss) {
          ctx.restore();
          ctx.save();
          ctx.strokeStyle = 'rgba(92, 225, 230, 0.72)';
          ctx.lineWidth = 2.6;
          ctx.setLineDash([7, 5]);
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(toX(boss.x), (boss.flying ? this.airY : this.groundY) - 52);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
          ctx.save();
          ctx.translate(sx, sy);
        }

        ctx.fillStyle = gt.hitFlash > 0 ? '#ffffff' : '#1e3a5f';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const ang = (i * Math.PI) / 4 + state.time * 1.4;
          const px = Math.cos(ang) * 19;
          const py = Math.sin(ang) * 19;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#5ce1e6';
        ctx.beginPath();
        ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, 24, 0, Math.PI * 2);
        ctx.stroke();
      } else if (gt.kind === 'weakpoint_core') {
        // Rotating cel-shaded golden-crimson diamond weakpoint reticle
        const rot = state.time * 2.2 + gt.uid;
        ctx.fillStyle = 'rgba(250, 204, 21, 0.24)';
        ctx.beginPath();
        ctx.arc(0, 0, 30 + Math.sin(state.time * 10) * 3, 0, Math.PI * 2);
        ctx.fill();

        // Outer countdown arc
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(0, 0, 27, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ttlRatio);
        ctx.stroke();

        // Rotating core diamond
        ctx.save();
        ctx.rotate(rot);
        ctx.fillStyle = gt.hitFlash > 0 ? '#ffffff' : '#ef4444';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, -21);
        ctx.lineTo(21, 0);
        ctx.lineTo(0, 21);
        ctx.lineTo(-21, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.moveTo(0, -10);
        ctx.lineTo(10, 0);
        ctx.lineTo(0, 10);
        ctx.lineTo(-10, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();

      if (gt.prompt) {
        const badgeLabel =
          gt.kind === 'naval_core'
            ? `⚓ 艦核 ${secLeft}秒`
            : gt.kind === 'shadow_crystal'
              ? '🔮 魔晶柱'
              : gt.kind === 'rune_wall'
                ? '💎 符文壁'
                : gt.kind === 'lava_boulder'
                  ? '☄️ 熔岩球'
                  : gt.kind === 'warp_gate'
                    ? `🌌 空門 ${secLeft}秒`
                    : gt.kind === 'boss_satellite'
                      ? '⚡ 護盾衛星'
                      : gt.kind === 'weakpoint_core'
                        ? `🎯 弱點核 ${secLeft}秒`
                        : '🏮 妖火燈籠';
        promptDraws.push({
          x: sx,
          y: sy < 110 ? sy + 78 : sy - 46,
          prompt: gt.prompt,
          isLocked,
          isGimmick: true,
          gimmickBadge: badgeLabel,
          tagColor: gt.color || '#facc15',
          priority: isLocked ? 3 : 2,
        });
      }
    }
  }

  drawSkyPortal(ctx, toX, state) {
    const portal = state.skyPortal;
    if (!portal) return;
    const px = toX(portal.x);
    const py = this.airY - 14;
    const baseRoofX = toX(930);
    const baseRoofY = this.groundY - 120;
    const pulseScale = 1 + (portal.pulse || 0) * 0.2;
    const isDisabled = portal.state === 'disabled';
    const isCharging = portal.state === 'charging';

    ctx.save();
    // Subtle energy tether linking the upper Sky Portal to the right enemy fortress
    ctx.strokeStyle = isDisabled
      ? 'rgba(100, 116, 139, 0.32)'
      : isCharging
        ? 'rgba(244, 63, 94, 0.65)'
        : 'rgba(168, 85, 247, 0.48)';
    ctx.lineWidth = isCharging ? 3 : 2.2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(px + 22, py + 6);
    ctx.lineTo(baseRoofX, baseRoofY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.translate(px, py);
    ctx.scale(pulseScale, pulseScale);

    // Outer ambient ring
    ctx.fillStyle = isDisabled
      ? 'rgba(30, 41, 59, 0.36)'
      : isCharging
        ? 'rgba(244, 63, 94, 0.26)'
        : 'rgba(168, 85, 247, 0.24)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 38, 46, 0, 0, Math.PI * 2);
    ctx.fill();

    // Gate body
    ctx.fillStyle = isDisabled ? '#1e293b' : '#2e1065';
    ctx.strokeStyle = isDisabled ? '#64748b' : isCharging ? '#ffd166' : '#5ce1e6';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 26, 38, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Rotating vortex core
    if (isDisabled) {
      const remRatio = Math.max(0, Math.min(1, portal.disabledTimer / (portal.disabledMax || 10)));
      ctx.strokeStyle = '#5ce1e6';
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.arc(0, 0, 34, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * remRatio);
      ctx.stroke();

      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-10, -14);
      ctx.lineTo(10, 14);
      ctx.moveTo(10, -14);
      ctx.lineTo(-10, 14);
      ctx.stroke();

      ctx.font = '700 18px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🔒', 0, 0);
    } else {
      ctx.fillStyle = isCharging ? '#db2777' : '#7e22ce';
      ctx.beginPath();
      ctx.ellipse(0, 0, 17, 27, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.rotate(state.time * (isCharging ? 4.4 : 2.2));
      ctx.strokeStyle = isCharging ? '#fde047' : '#5ce1e6';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 1.35);
      ctx.stroke();
      ctx.strokeStyle = '#f472b6';
      ctx.beginPath();
      ctx.arc(0, 0, 18, Math.PI * 0.4, Math.PI * 1.25);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  drawAllyWarpGate(ctx, sx, sy, gate, time) {
    const ratio = Math.max(0, Math.min(1, gate.timer / (gate.maxTimer || 1)));
    ctx.save();
    ctx.translate(sx, sy);
    ctx.fillStyle = 'rgba(92, 225, 230, 0.24)';
    ctx.beginPath();
    ctx.ellipse(0, 48, 34, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#0c4a6e';
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 24, 42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#5ce1e6';
    ctx.beginPath();
    ctx.ellipse(0, 0, 14 + Math.sin(time * 8) * 2, 30, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(0, 0, 34, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
    ctx.stroke();
    ctx.restore();
  }

  drawCosmicLinks(ctx, links, toX) {
    ctx.save();
    for (const l of links) {
      const alpha = Math.max(0, Math.min(1, l.life / (l.maxLife || 1)));
      ctx.globalAlpha = alpha * 0.9;
      ctx.strokeStyle = l.color || '#ffd166';
      ctx.lineWidth = l.kind === 'pull' ? 4 : l.kind === 'siphon' ? 3.8 : 3.2;
      if (l.kind === 'shield' || l.kind === 'siphon') ctx.setLineDash([8, 6]);
      else ctx.setLineDash([]);
      ctx.beginPath();
      const x1 = toX(l.x1);
      const x2 = toX(l.x2);
      const mx = (x1 + x2) * 0.5;
      const my = Math.min(l.y1, l.y2) - (l.kind === 'siphon' ? 34 : 24);
      ctx.moveTo(x1, l.y1);
      ctx.quadraticCurveTo(mx, my, x2, l.y2);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();
  }

  drawSniperLasers(ctx, toX, enemies, allies, time) {
    ctx.save();
    for (const e of enemies) {
      if (e.hp <= 0 || !e.snipeAiming) continue;
      const tgt = allies.find((a) => a.uid === e.snipeTargetUid && a.hp > 0);
      const x1 = toX(e.x - 22);
      const y1 = this.groundY - 42;
      const x2 = tgt ? toX(tgt.x) : toX(44);
      const y2 = tgt ? (tgt.flying ? this.airY - 12 : this.groundY - 36) : this.groundY - 64;
      const ratio = Math.max(0, Math.min(1, e.snipeTimer / 1.5));
      const blink = 0.55 + 0.45 * Math.sin(time * 24);

      ctx.strokeStyle = `rgba(255, 190, 11, ${0.45 + 0.4 * blink})`;
      ctx.lineWidth = 2.6 + (1 - ratio) * 2.2;
      ctx.setLineDash([10, 6]);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Target reticle crosshair + shrinking charge ring
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(x2, y2, 14 + ratio * 18, 0, Math.PI * 2);
      ctx.moveTo(x2 - 20, y2);
      ctx.lineTo(x2 + 20, y2);
      ctx.moveTo(x2, y2 - 20);
      ctx.lineTo(x2, y2 + 20);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawStageGimmickStatusPill(ctx, W, state) {
    const pills = [];
    if (state.windState && state.windState.dir === 1) {
      pills.push({ label: '💨 順風加速', border: '#38bdf8' });
    } else if (state.windState && state.windState.dir === -1) {
      pills.push({ label: (state.isDemon || state.gimmickIntense) ? '⛈️ 雷暴逆風' : '💨 逆風阻礙', border: '#f472b6' });
    } else if (state.hasActiveShadowCrystal?.()) {
      pills.push({ label: '🔮 敵軍結界減傷', border: '#c084fc' });
    } else if ((state.getActiveLanternCount?.() || 0) > 0) {
      pills.push({ label: '🏮 妖怪加速回血', border: '#fb923c' });
    }
    if (state.stageGimmick === 'geothermal' && state.gimmickLevel >= 3 && state.geysers?.some((g) => g.phase === 'erupt')) {
      pills.push({ label: '🌋 烈焰大噴發', border: '#f97316' });
    }
    if (state.gravityState) {
      if (state.gravityState.mode === 'high') {
        pills.push({ label: `🪐 高重力 ${Math.ceil(state.gravityState.timer)}秒`, border: '#c084fc' });
      } else {
        pills.push({ label: `✨ 零重力 ${Math.ceil(state.gravityState.timer)}秒`, border: '#38e8ff' });
      }
    }
    if (state.skyPortal?.state === 'disabled') {
      pills.push({ label: `🔒 空門封鎖 ${Math.ceil(state.skyPortal.disabledTimer)}秒`, border: '#5ce1e6' });
    }
    if (state.allyWarpGate && state.allyWarpGate.timer > 0) {
      pills.push({ label: `🌌 我方星門 ${Math.ceil(state.allyWarpGate.timer)}秒`, border: '#5ce1e6' });
    }
    if (state.isConquest && state.conquestAffixDef) {
      pills.push({
        label: `${state.conquestAffixDef.icon} ${state.conquestAffixDef.name}`,
        border: state.conquestAffixDef.color || '#38bdf8',
      });
    }
    if (pills.length === 0) return;

    ctx.save();
    ctx.font = '900 13px "Noto Sans TC", sans-serif';
    let rightX = W - 14;
    const by = 12;
    for (const p of pills) {
      const bw = Math.ceil(ctx.measureText(p.label).width) + 22;
      const bx = rightX - bw;
      ctx.fillStyle = 'rgba(11, 20, 40, 0.92)';
      ctx.strokeStyle = p.border;
      ctx.lineWidth = 2.2;
      this.roundRect(ctx, bx, by, bw, 28, 14);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.fillText(p.label, bx + bw / 2, by + 18.5);
      rightX = bx - 8;
    }
    ctx.restore();
  }

  drawStaticBackdropCached(ctx, W, H, rawTheme, isDemonTheme, theme, bgImg) {
    const cacheKey = `${W}x${H}:${this.dpr}:${rawTheme}:${bgImg ? 1 : 0}`;
    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      if (!this._bgCache) {
        this._bgCache = document.createElement('canvas');
      }
      if (this._bgCacheKey !== cacheKey) {
        const pw = Math.max(1, Math.round(W * this.dpr));
        const ph = Math.max(1, Math.round(H * this.dpr));
        if (this._bgCache.width !== pw || this._bgCache.height !== ph) {
          this._bgCache.width = pw;
          this._bgCache.height = ph;
        }
        const bctx = this._bgCache.getContext('2d');
        if (bctx) {
          bctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
          bctx.clearRect(0, 0, W, H);
          this.paintStaticBackdrop(bctx, W, H, rawTheme, isDemonTheme, theme, bgImg);
          this._bgCacheKey = cacheKey;
        }
      }
      if (this._bgCacheKey === cacheKey) {
        ctx.drawImage(this._bgCache, 0, 0, W, H);
        return;
      }
    }
    this.paintStaticBackdrop(ctx, W, H, rawTheme, isDemonTheme, theme, bgImg);
  }

  paintStaticBackdrop(ctx, W, H, rawTheme, isDemonTheme, theme, bgImg) {
    if (bgImg) {
      const imgAspect = bgImg.naturalWidth / bgImg.naturalHeight;
      const canvasAspect = W / H;
      let dw = W;
      let dh = H;
      let dx = 0;
      let dy = 0;
      if (canvasAspect > imgAspect) {
        dw = W;
        dh = W / imgAspect;
        dy = H - dh;
      } else {
        dh = H;
        dw = H * imgAspect;
        dx = (W - dw) * 0.5;
      }
      ctx.drawImage(bgImg, dx, dy, dw, dh);

      if (isDemonTheme) {
        const wash = ctx.createLinearGradient(0, 0, 0, H);
        wash.addColorStop(0, rawTheme === 'demon_canyon' ? 'rgba(69, 10, 10, 0.66)' : 'rgba(24, 8, 52, 0.68)');
        wash.addColorStop(0.65, rawTheme === 'demon_fortress' ? 'rgba(88, 28, 135, 0.44)' : 'rgba(88, 28, 135, 0.50)');
        wash.addColorStop(1, 'rgba(15, 10, 28, 0.42)');
        ctx.fillStyle = wash;
        ctx.fillRect(0, 0, W, H);
      } else {
        const topShade = ctx.createLinearGradient(0, 0, 0, 74);
        topShade.addColorStop(0, 'rgba(15, 23, 42, 0.24)');
        topShade.addColorStop(1, 'rgba(15, 23, 42, 0)');
        ctx.fillStyle = topShade;
        ctx.fillRect(0, 0, W, 74);
      }

      ctx.fillStyle = isDemonTheme ? 'rgba(232, 121, 249, 0.36)' : 'rgba(15, 23, 42, 0.16)';
      ctx.fillRect(0, this.groundY - 12, W, 2.5);
      return;
    }

    const sky = ctx.createLinearGradient(0, 0, 0, this.groundY);
    sky.addColorStop(0, theme.skyTop);
    sky.addColorStop(1, theme.skyBot);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = theme.hill;
    ctx.beginPath();
    ctx.moveTo(0, this.groundY);
    for (let x = 0; x <= W; x += 60) {
      const y = this.groundY - 28 - Math.sin(x * 0.014 + 1) * 18;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, this.groundY);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = theme.lane;
    ctx.fillRect(0, this.groundY - 12, W, H - this.groundY + 12);
    ctx.fillStyle = theme.border;
    ctx.fillRect(0, this.groundY - 14, W, 4);

    ctx.strokeStyle = 'rgba(15,23,42,0.08)';
    ctx.lineWidth = 2;
    for (let x = 130; x < W - 130; x += 90) {
      ctx.beginPath();
      ctx.moveTo(x, this.groundY - 8);
      ctx.lineTo(x - 12, H);
      ctx.stroke();
    }
  }

  drawBackdropDecor(ctx, W, time, theme) {
    if (theme && theme.startsWith('demon_')) {
      // Blood-Moon Eclipse Disc (cel-shaded, zero shadowBlur)
      const moonX = W * 0.72;
      const moonY = 66;
      const pulse = 1 + Math.sin(time * 2.4) * 0.04;
      ctx.fillStyle = theme === 'demon_fortress' ? 'rgba(250, 204, 21, 0.14)' : 'rgba(244, 63, 94, 0.16)';
      ctx.beginPath();
      ctx.arc(moonX, moonY, 54 * pulse, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = theme === 'demon_skybridge' ? '#e879f9' : '#f43f5e';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(moonX, moonY, 38 * pulse, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#090514';
      ctx.beginPath();
      ctx.arc(moonX, moonY, 33, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = theme === 'demon_fortress' ? '#facc15' : '#fb923c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(moonX, moonY, 33, -0.8, 1.4);
      ctx.stroke();

      // Occasional distant violet lightning bolt in storm/fortress themes
      if ((theme === 'demon_skybridge' || theme === 'demon_fortress') && Math.sin(time * 2.7) > 0.94) {
        const lx = W * 0.32 + Math.sin(Math.floor(time * 2)) * 120;
        ctx.strokeStyle = '#f5d0fe';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(lx, 0);
        ctx.lineTo(lx - 14, 42);
        ctx.lineTo(lx + 10, 74);
        ctx.lineTo(lx - 8, 120);
        ctx.stroke();
      }

      // Rising crimson/violet/gold embers (deterministic, zero allocation)
      for (let i = 0; i < 20; i++) {
        const x = ((i * 73 + Math.sin(time * 1.4 + i) * 18) % W + W) % W;
        const y = ((this.groundY - ((time * (18 + (i % 4) * 7) + i * 29) % this.groundY)) + this.groundY) % this.groundY;
        const sz = 2.2 + (i % 3) * 0.9;
        ctx.fillStyle = EMBER_COLORS[i % 3];
        ctx.beginPath();
        ctx.moveTo(x, y - sz);
        ctx.lineTo(x + sz * 0.8, y);
        ctx.lineTo(x, y + sz);
        ctx.lineTo(x - sz * 0.8, y);
        ctx.closePath();
        ctx.fill();
      }
      return;
    }

    if (theme === 'fortress') {
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      for (let i = 0; i < 26; i++) {
        const x = (i * 97) % W;
        const y = 18 + ((i * 53) % 130);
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
      const cy = 36 + (i % 2) * 32;
      ctx.beginPath();
      ctx.arc(cx, cy, 18, 0, Math.PI * 2);
      ctx.arc(cx + 18, cy - 6, 22, 0, Math.PI * 2);
      ctx.arc(cx + 38, cy, 16, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawLockSightline(ctx, x1, y1, x2, y2, time) {
    ctx.save();
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.42)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.lineDashOffset = -time * 48;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Rotating target reticle on locked target
    const r = 34 + Math.sin(time * 12) * 3;
    ctx.translate(x2, y2);
    ctx.rotate(time * 2.2);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * (r - 8), Math.sin(a) * (r - 8));
      ctx.lineTo(Math.cos(a) * (r + 7), Math.sin(a) * (r + 7));
      ctx.stroke();
    }
    ctx.restore();
  }

  drawPlayerBase(ctx, x, gy, state) {
    ctx.save();
    ctx.translate(x, gy);

    const evo = state.baseEvoStage || 0;
    const baseKey = evo >= 2 ? 'base:player_evo2' : evo === 1 ? 'base:player_evo1' : 'base:player';
    const sprite = getSprite(baseKey) || getSprite('base:player');
    const size = 166 + evo * 12;

    // Base evolution glow aura (cached fixed radial gradient)
    if (evo >= 1) {
      let grad = evo >= 2 ? this._baseAuraEvo2 : this._baseAuraEvo1;
      if (!grad) {
        grad = ctx.createRadialGradient(-10, -70, 14, -10, -70, 96);
        grad.addColorStop(0, evo >= 2 ? 'rgba(250, 204, 21, 0.32)' : 'rgba(56, 189, 248, 0.24)');
        grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
        if (evo >= 2) this._baseAuraEvo2 = grad;
        else this._baseAuraEvo1 = grad;
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(-10, -70, 96, 0, Math.PI * 2);
      ctx.fill();
    }

    if (sprite) {
      ctx.drawImage(sprite, -size * 0.56, -size + size * 0.06, size, size);
    } else {
      ctx.fillStyle = '#3b82f6';
      this.roundRect(ctx, -48, -124, 78, 124, 14);
      ctx.fill();
    }

    if (state.playerBaseHitFlash > 0) {
      ctx.fillStyle = 'rgba(248, 113, 113, 0.35)';
      ctx.beginPath();
      ctx.arc(-6, -size * 0.42, size * 0.42, 0, Math.PI * 2);
      ctx.fill();
    }

    // Mounted passive defense accessories (sonic ring, shield pylon, Tesla coil)
    drawPlayerBaseAccessories(ctx, size, state);

    // Active energy barrier shield dome from base passive skill (zero shadowBlur)
    if ((state.playerBaseShieldHp || 0) > 0) {
      const shieldPulse = 0.72 + Math.sin((state.time || 0) * 6) * 0.14;
      ctx.strokeStyle = `rgba(34, 211, 238, ${shieldPulse.toFixed(2)})`;
      ctx.fillStyle = 'rgba(34, 211, 238, 0.13)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, -size * 0.42, size * 0.48, -Math.PI * 0.65, Math.PI * 0.45);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-4, -size * 0.42, size * 0.46, 0, Math.PI * 2);
      ctx.fill();
    }

    // Guard block flash arc on base defense block success
    if ((state.playerBaseBlockFlash || 0) > 0) {
      const alpha = Math.min(1, state.playerBaseBlockFlash / 0.22);
      ctx.strokeStyle = `rgba(125, 211, 252, ${(alpha * 0.92).toFixed(2)})`;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(10, -size * 0.44, size * 0.46, -Math.PI * 0.42, Math.PI * 0.42);
      ctx.stroke();
    }

    // Passive skill activation pulse ring
    if ((state.playerBasePassiveFlash || 0) > 0) {
      const pAlpha = Math.min(1, state.playerBasePassiveFlash / 0.32);
      const expand = (1 - pAlpha) * 24;
      ctx.strokeStyle = `rgba(250, 204, 21, ${(pAlpha * 0.85).toFixed(2)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, -size * 0.44, size * 0.44 + expand, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Wallet-level energy ring around tower
    if (state.walletLevel >= 2) {
      ctx.strokeStyle = state.walletLevel >= 5 ? '#facc15' : '#38bdf8';
      ctx.lineWidth = 2.5;
      ctx.globalAlpha = 0.7 + Math.sin(state.time * 5) * 0.22;
      ctx.beginPath();
      ctx.ellipse(-14, -size * 0.44, 30, 8, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Fortress Upgrade Milestone Shield Barrier (total Lv >= 15 / 30 / 45; zero shadowBlur)
    const fTier = state.fortressVisualTier || 0;
    if (fTier >= 1) {
      const reactorOn = (state.reactorTimer || 0) > 0;
      const pulse = 0.55 + Math.sin((state.time || 0) * 4.2) * 0.18;
      const arcR = size * 0.46;
      const arcCy = -size * 0.43;
      const outerColor = fTier >= 3 ? '#facc15' : fTier >= 2 ? '#38bdf8' : '#22d3ee';
      const innerColor = fTier >= 3 ? '#fef08a' : fTier >= 2 ? '#f59e0b' : '#bae6fd';
      ctx.globalAlpha = reactorOn ? pulse : 0.22;
      ctx.strokeStyle = outerColor;
      ctx.lineWidth = fTier >= 3 ? 4 : 3;
      ctx.beginPath();
      ctx.arc(8, arcCy, arcR, -Math.PI * 0.38, Math.PI * 0.38);
      ctx.stroke();
      if (fTier >= 2) {
        ctx.strokeStyle = innerColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(13, arcCy, arcR * 0.86, -Math.PI * 0.32, Math.PI * 0.32);
        ctx.stroke();
      }
      if (fTier >= 3 && reactorOn) {
        ctx.fillStyle = '#fef08a';
        for (let i = 0; i < 3; i++) {
          const ang = -0.58 + i * 0.58 + Math.sin((state.time || 0) * 3 + i) * 0.08;
          ctx.beginPath();
          ctx.arc(8 + Math.cos(ang) * (arcR + 4), arcCy + Math.sin(ang) * (arcR + 4), 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    }

    // Roof-mounted selectable Base Turret (only drawn once the player has purchased & equipped one)
    const turret = state.turretDef;
    const isOverheated = (state.overheatTimer || 0) > 0;
    const isWarm = !isOverheated && (state.overheatHeat || 0) >= 45;
    const tx = 18;
    const ty = -size * 0.31;
    if (turret) {
      const ready = state.cannonCharge >= turret.chargeTime;
      drawPlayerBaseTurret(ctx, tx, ty, {
        turretId: turret.id,
        color: turret.color,
        time: state.time,
        ready,
        chargeRatio: turret.chargeTime > 0 ? state.cannonCharge / turret.chargeTime : 0,
        isOverheated,
        isWarm,
        sprite: getTurretSprite(turret.id),
      });
    }

    if (isOverheated) {
      // Rising cel-shaded steam puffs & compact cooling gauge above turret
      for (let i = 0; i < 3; i++) {
        const phase = ((state.time * 2.4 + i * 0.33) % 1);
        const sx = tx + 22 + Math.sin(state.time * 8 + i * 2) * 5;
        const sy = ty - 16 - phase * 26;
        ctx.fillStyle = `rgba(226, 232, 240, ${(0.72 * (1 - phase)).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, 4 + phase * 5, 0, Math.PI * 2);
        ctx.fill();
      }
      const ratio = Math.max(0, Math.min(1, state.overheatTimer / Math.max(0.1, state.overheatMaxTimer || 2.0)));
      const bw = 46;
      const bx = tx - 8;
      const by = ty - 30;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      this.roundRect(ctx, bx, by, bw, 7, 3);
      ctx.fill();
      ctx.fillStyle = '#f97316';
      this.roundRect(ctx, bx + 1, by + 1, Math.max(2, (bw - 2) * ratio), 5, 2);
      ctx.fill();
    }

    ctx.restore();
  }

  getPlayerBaseBarRect(x, gy, state) {
    const pSize = 166 + (state.baseEvoStage || 0) * 12;
    const top = gy - pSize * 0.92 - ((state.playerBaseShieldHp || 0) > 0 ? 10 : 4);
    const bottom = gy - pSize * 0.92 + 16;
    return {
      left: x - 6 - 43 - 4,
      right: x - 6 + 43 + 4,
      top,
      bottom,
    };
  }

  getEnemyBaseBarRect(x, gy, state) {
    if (state.isBossDuel) return null;
    const size = getEnemyBaseSize(state.stage, gy - 26);
    const barW = Math.max(76, Math.min(104, Math.round(78 + (size - 150) * 0.28)));
    const top = gy - size - ((state.enemyBaseShieldHp || 0) > 0 ? 15 : 9);
    const bottom = gy - size + 16;
    return {
      left: x + 8 - barW / 2 - 4,
      right: x + 8 + barW / 2 + 4,
      top,
      bottom,
    };
  }

  drawBaseStatusBars(ctx, playerX, enemyX, gy, state) {
    // Player base HP & shield bar
    const pSize = 166 + (state.baseEvoStage || 0) * 12;
    ctx.save();
    ctx.translate(playerX, gy);
    this.drawHpBar(ctx, -6, -pSize * 0.92, 86, 11, state.playerBaseHp, state.playerBaseMaxHp, '#22c55e');
    if ((state.playerBaseShieldHp || 0) > 0) {
      const shieldMax = Math.max(1, state.playerBaseMaxShieldHp || Math.round((state.playerBaseMaxHp || 900) * 0.35));
      const sRatio = Math.max(0, Math.min(1, state.playerBaseShieldHp / shieldMax));
      const sx = -49;
      const sy = -pSize * 0.92 - 6;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
      this.roundRect(ctx, sx, sy, 86, 4.5, 2);
      ctx.fill();
      ctx.fillStyle = '#22d3ee';
      this.roundRect(ctx, sx + 1, sy + 0.75, Math.max(3, 84 * sRatio), 3, 1.5);
      ctx.fill();
    }
    drawPlayerBasePassiveBadges(ctx, 37, -pSize * 0.92 + 5.5, state);
    ctx.restore();

    if (state.isBossDuel) return;

    // Enemy base HP, shield & ult charge bars (always razor-clear above prompts)
    const eSize = getEnemyBaseSize(state.stage, gy - 26);
    const barW = Math.max(76, Math.min(104, Math.round(78 + (eSize - 150) * 0.28)));
    ctx.save();
    ctx.translate(enemyX, gy);
    this.drawHpBar(ctx, 8, -eSize - 6, barW, 11, state.enemyBaseHp, state.enemyBaseMaxHp, state.isDemon ? '#c026d3' : '#ef4444');
    if ((state.enemyBaseShieldHp || 0) > 0) {
      const shieldMax = Math.max(1, state.enemyBaseMaxShieldHp || Math.round((state.enemyBaseMaxHp || 1350) * (state.isDemon ? 0.08 : 0.12)));
      const sRatio = Math.max(0, Math.min(1, state.enemyBaseShieldHp / shieldMax));
      const sx = 8 - barW / 2;
      const sy = -eSize - 12;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      this.roundRect(ctx, sx, sy, barW, 4.5, 2);
      ctx.fill();
      ctx.fillStyle = '#e879f9';
      this.roundRect(ctx, sx + 1, sy + 0.75, Math.max(3, (barW - 2) * sRatio), 3, 1.5);
      ctx.fill();
    }
    if (state.enemyUltWindup > 0 || (state.enemyUltCharge > 0 && state.enemyUltCooldown > 0)) {
      const ratio = state.enemyUltWindup > 0
        ? 1
        : Math.min(1, state.enemyUltCharge / state.enemyUltCooldown);
      const barColor = state.enemyUltKind === 'super' ||
        (state.superUltThreshold != null && state.allies.length >= state.superUltThreshold)
        ? '#e879f9'
        : '#fb923c';
      this.drawHpBar(ctx, 8, -eSize + 8, barW, 5, ratio, 1, barColor);
    }
    ctx.restore();
  }

  drawEnemyBase(ctx, x, gy, state) {
    ctx.save();
    ctx.translate(x, gy);

    const spriteKey = getEnemyBaseSpriteKey(state.stage?.theme, Boolean(state.isDemon));
    const sprite = getEnemyBaseSprite(state.stage?.theme, Boolean(state.isDemon));
    const size = getEnemyBaseSize(state.stage, this.groundY - 26);

    // Demon Fortress rotating dark-purple & gold crystal ring behind fortress
    if (state.isDemon) {
      const cy = -size * 0.5;
      const rxOuter = size * 0.42;
      const ryOuter = size * 0.12;
      const rxInner = size * 0.34;
      const ryInner = size * 0.09;
      ctx.strokeStyle = 'rgba(192, 38, 211, 0.55)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.ellipse(6, cy, rxOuter, ryOuter, -0.18, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(6, cy, rxInner, ryInner, 0.22, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = 0; i < 4; i++) {
        const ang = state.time * 1.9 + (i * Math.PI) / 2;
        const ox = 6 + Math.cos(ang) * (rxOuter - 2);
        const oy = cy + Math.sin(ang) * (ryOuter - 2);
        ctx.fillStyle = i % 2 === 0 ? '#e879f9' : '#facc15';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(ox, oy - 7);
        ctx.lineTo(ox + 5, oy);
        ctx.lineTo(ox, oy + 7);
        ctx.lineTo(ox - 5, oy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

    if (sprite) {
      if (state.isBossDuel) {
        ctx.globalAlpha = 0.42;
        ctx.drawImage(sprite, -size * 0.44, -size + size * 0.06, size, size);
        ctx.globalAlpha = 1;
      } else {
        ctx.drawImage(sprite, -size * 0.44, -size + size * 0.06, size, size);
      }
    } else {
      ctx.fillStyle = '#334155';
      this.roundRect(ctx, -26, -132, 82, 132, 14);
      ctx.fill();
    }

    if (state.isBossDuel) {
      ctx.restore();
      return;
    }

    // Demon stages using non-crystal themed towers get a floating amethyst-gold demon crest above the peak
    if (state.isDemon && spriteKey !== 'base:enemy_demon') {
      const crownY = -size + 10 + Math.sin(state.time * 4.5) * 4;
      ctx.fillStyle = '#a855f7';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(8, crownY - 14);
      ctx.lineTo(17, crownY);
      ctx.lineTo(8, crownY + 11);
      ctx.lineTo(-1, crownY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.moveTo(8, crownY - 7);
      ctx.lineTo(12, crownY);
      ctx.lineTo(8, crownY + 5);
      ctx.lineTo(4, crownY);
      ctx.closePath();
      ctx.fill();
    }

    if (state.enemyBaseHitFlash > 0) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
      ctx.beginPath();
      ctx.arc(6, -size * 0.42, size * 0.42, 0, Math.PI * 2);
      ctx.fill();
    }

    // Active dark-magic barrier dome from enemy base passive skill (zero shadowBlur)
    if ((state.enemyBaseShieldHp || 0) > 0) {
      const shieldPulse = 0.72 + Math.sin((state.time || 0) * 6) * 0.14;
      ctx.strokeStyle = `rgba(232, 121, 249, ${shieldPulse.toFixed(2)})`;
      ctx.fillStyle = 'rgba(192, 38, 211, 0.14)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(2, -size * 0.42, size * 0.48, Math.PI * 0.55, Math.PI * 1.65);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(6, -size * 0.42, size * 0.46, 0, Math.PI * 2);
      ctx.fill();
    }

    // Guard block flash arc on enemy base defense block success
    if ((state.enemyBaseBlockFlash || 0) > 0) {
      const alpha = Math.min(1, state.enemyBaseBlockFlash / 0.22);
      ctx.strokeStyle = `rgba(240, 171, 252, ${(alpha * 0.92).toFixed(2)})`;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(-8, -size * 0.44, size * 0.46, Math.PI * 0.58, Math.PI * 1.42);
      ctx.stroke();
    }

    // Passive skill activation pulse ring
    if ((state.enemyBasePassiveFlash || 0) > 0) {
      const pAlpha = Math.min(1, state.enemyBasePassiveFlash / 0.32);
      const expand = (1 - pAlpha) * 24;
      ctx.strokeStyle = `rgba(244, 63, 94, ${(pAlpha * 0.85).toFixed(2)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(4, -size * 0.44, size * 0.44 + expand, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Left-mounted Enemy Fortress Cannon Turret (9 stage-themed silhouettes!)
    const enemyCannon = (state.enemyUltWindup > 0 ? state.enemyUltDef : state.enemyCannonDef) || {
      id: 'gale',
      color: state.isDemon ? '#c026d3' : '#10b981',
      accentColor: '#5eead4',
    };
    const isSuper = state.enemyUltKind === 'super';
    const etx = -Math.round(size * 0.12);
    const ety = -size * 0.34;
    const chargeRatio = state.enemyUltWindup > 0
      ? 1
      : state.enemyUltCooldown > 0
        ? Math.min(1, (state.enemyUltCharge || 0) / state.enemyUltCooldown)
        : 0;
    drawEnemyFortressTurret(ctx, etx, ety, {
      cannonId: enemyCannon.id || 'gale',
      color: enemyCannon.color,
      accentColor: enemyCannon.accentColor,
      time: state.time,
      chargeRatio,
      isWindup: state.enemyUltWindup > 0,
      isSuper,
      isDemon: Boolean(state.isDemon),
    });

    // Enemy Fortress anti-swarm ultimate telegraph body aura
    if (state.enemyUltWindup > 0) {
      const pulse = 0.58 + Math.sin(state.time * 18) * 0.34;
      const ringCol = isSuper ? '#e879f9' : enemyCannon.color;
      ctx.strokeStyle = ringCol;
      ctx.lineWidth = isSuper ? 4.5 : 3;
      ctx.globalAlpha = pulse;
      ctx.beginPath();
      ctx.arc(4, -size * 0.45, size * (isSuper ? 0.5 : 0.43) + Math.sin(state.time * 14) * 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  drawFireZones(ctx, toX, zones, time) {
    this.drawFireZoneLayer(ctx, toX, zones, time, false);
  }

  drawEnemyFireZones(ctx, toX, zones, time) {
    this.drawFireZoneLayer(ctx, toX, zones, time, true);
  }

  drawFireZoneLayer(ctx, toX, zones, time, isEnemy) {
    ctx.save();
    for (const z of zones) {
      const sx = toX(z.x);
      const alpha = Math.min(1, z.life / 0.6) * (isEnemy ? 0.82 : 0.72);
      const rx = Math.max(isEnemy ? 28 : 26, (z.radius || 58) * (isEnemy ? 0.7 : 0.68));
      ctx.globalAlpha = alpha;
      ctx.fillStyle = isEnemy
        ? (z.volcanic ? 'rgba(220, 38, 38, 0.56)' : 'rgba(112, 26, 117, 0.62)')
        : z.armorBreak
          ? 'rgba(234, 88, 12, 0.52)'
          : 'rgba(249, 115, 22, 0.44)';
      ctx.beginPath();
      ctx.ellipse(sx, this.groundY + 2, rx, isEnemy ? 12 : 11, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = isEnemy ? (z.volcanic ? '#fde047' : '#f97316') : '#fde047';
      ctx.lineWidth = isEnemy ? 2.4 : 2;
      ctx.beginPath();
      ctx.ellipse(sx, this.groundY + 2, rx * (isEnemy ? 0.82 : 0.72), isEnemy ? 7.5 : 6, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Flickering flame tongues (pure crisp triangles, zero shadowBlur)
      const freq = isEnemy ? 18 : 16;
      const step = isEnemy ? 0.32 : 0.34;
      const halfW = isEnemy ? 5.5 : 5;
      if (!isEnemy) ctx.fillStyle = '#facc15';
      for (let i = -2; i <= 2; i++) {
        const fx = sx + i * (rx * step);
        const fh = (isEnemy ? 12 : 10) + Math.sin(time * freq + i * (isEnemy ? 2.4 : 2.1) + z.x) * (isEnemy ? 6 : 5);
        if (isEnemy) {
          ctx.fillStyle = z.volcanic
            ? (i % 2 === 0 ? '#fde047' : '#f97316')
            : (i % 2 === 0 ? '#e879f9' : '#f97316');
        }
        ctx.beginPath();
        ctx.moveTo(fx - halfW, this.groundY + 1);
        ctx.lineTo(fx, this.groundY - fh);
        ctx.lineTo(fx + halfW, this.groundY + 1);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
  }

  drawDemonShards(ctx, toX, shards) {
    ctx.save();
    ctx.strokeStyle = '#090514';
    ctx.lineWidth = 1.6;
    for (const sh of shards) {
      const sx = toX(sh.x);
      const sy = sh.y;
      const r = sh.size || 6;
      const c = Math.cos(sh.rot || 0);
      const s = Math.sin(sh.rot || 0);
      ctx.globalAlpha = Math.max(0, sh.life / (sh.maxLife || 0.8));
      ctx.fillStyle = sh.color || '#c084fc';
      ctx.beginPath();
      ctx.moveTo(sx + c * r, sy + s * r);
      ctx.lineTo(sx - s * r * 0.65, sy + c * r * 0.65);
      ctx.lineTo(sx - c * r * 0.9, sy - s * r * 0.9);
      ctx.lineTo(sx + s * r * 0.65, sy - c * r * 0.65);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  drawHexBarrier(ctx, cx, cy, r, time, enraged = false, style = 'demon') {
    const rot = time * (enraged ? 1.4 : 0.7);
    const isPhalanx = style === 'phalanx';
    const isCosmic = style === 'cosmic';
    ctx.fillStyle = enraged
      ? 'rgba(220, 38, 38, 0.16)'
      : isPhalanx
        ? 'rgba(245, 158, 11, 0.2)'
        : isCosmic
          ? 'rgba(92, 225, 230, 0.18)'
          : 'rgba(168, 85, 247, 0.18)';
    ctx.strokeStyle = enraged ? '#f43f5e' : isPhalanx ? '#f59e0b' : isCosmic ? '#5ce1e6' : '#c084fc';
    ctx.lineWidth = isPhalanx || isCosmic ? 3.2 : 3;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = rot + (i * Math.PI) / 3;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner accent counter-rotating hex rim
    ctx.strokeStyle = isPhalanx ? '#fef08a' : '#facc15';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = -rot * 0.7 + (i * Math.PI) / 3;
      const px = cx + Math.cos(a) * (r * 0.86);
      const py = cy + Math.sin(a) * (r * 0.86);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
  }

  drawAfterimages(ctx, toX, afterimages) {
    ctx.save();
    for (const ai of afterimages) {
      const sx = toX(ai.x);
      const sy = (ai.flying ? this.airY : this.groundY) + (ai.yJitter || 0);
      const drawSize = 94 * (ai.scale || 1);
      const offsetY = ai.flying ? -drawSize * 0.65 : -drawSize + drawSize * 0.06;
      ctx.globalAlpha = Math.max(0, (ai.life / ai.maxLife) * 0.45);
      const sprite = ai.side === 'enemy'
        ? getSprite(`enemy:${ai.typeId}`)
        : getMechaSprite(ai.typeId, ai.evoStage || 0, ai.form || null);
      if (sprite) {
        ctx.drawImage(sprite, sx - drawSize / 2, sy + offsetY, drawSize, drawSize);
      } else {
        ctx.fillStyle = ai.color || '#67e8f9';
        roundRect(ctx, sx - drawSize * 0.25, sy + offsetY + drawSize * 0.2, drawSize * 0.5, drawSize * 0.6, 8);
        ctx.fill();
      }
      ctx.strokeStyle = ai.color || '#67e8f9';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(sx - 26, sy + offsetY + drawSize * 0.45);
      ctx.lineTo(sx + 18, sy + offsetY + drawSize * 0.45);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawGattaiAnims(ctx, toX, anims, enemies, time) {
    ctx.save();
    for (const anim of anims) {
      const p = Math.min(1, anim.elapsed / Math.max(0.05, anim.duration));
      const cx = toX(anim.targetX);
      const cy = anim.targetY;
      const ringR = (64 - p * 22) + Math.sin(time * 24) * 4;

      // Ground rotating dual Yokai fusion magic circle
      ctx.globalAlpha = 0.78;
      ctx.strokeStyle = '#d4af37';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.ellipse(cx, this.groundY + 2, ringR * 1.15, ringR * 0.28, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#7436b8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(cx, this.groundY + 2, ringR * 0.76, ringR * 0.18, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Rotating talisman ticks around center
      for (let i = 0; i < 6; i++) {
        const ang = time * 4.5 + (i * Math.PI) / 3;
        const rx = cx + Math.cos(ang) * ringR * 0.95;
        const ry = cy + Math.sin(ang) * ringR * 0.55;
        ctx.fillStyle = i % 2 === 0 ? '#d4af37' : '#ff5ca8';
        ctx.beginPath();
        ctx.arc(rx, ry, 5 - p * 1.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Tether beams pulling the 3 members into the fusion core
      for (const uid of anim.memberUids) {
        const m = enemies.find((e) => e.uid === uid && e.hp > 0);
        if (!m) continue;
        const mx = toX(m.x);
        const my = (m.flying ? this.airY : this.groundY) - 38;
        ctx.strokeStyle = '#d4af37';
        ctx.lineWidth = 6 * (1 - p * 0.3);
        ctx.beginPath();
        ctx.moveTo(mx, my);
        ctx.lineTo(cx, cy);
        ctx.stroke();
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 2.4;
        ctx.stroke();
      }

      // Pulsing central fusion energy sphere
      const coreR = 14 + p * 34 + Math.sin(time * 36) * 4;
      ctx.globalAlpha = 0.4 + p * 0.52;
      ctx.fillStyle = '#4a1c40';
      ctx.beginPath();
      ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#d4af37';
      ctx.beginPath();
      ctx.arc(cx, cy, coreR * 0.68, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.arc(cx, cy, coreR * 0.36, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawCombineOfferLink(ctx, toX, offer, allies, time) {
    if (!offer || !Array.isArray(offer.memberUids) || offer.memberUids.length < 2) return;
    const m1 = allies.find((a) => a.uid === offer.memberUids[0] && a.hp > 0);
    const m2 = allies.find((a) => a.uid === offer.memberUids[1] && a.hp > 0);
    if (!m1 || !m2) return;
    const x1 = toX(m1.x);
    const y1 = (m1.flying ? this.airY : this.groundY) - 38;
    const x2 = toX(m2.x);
    const y2 = (m2.flying ? this.airY : this.groundY) - 38;
    const cx = toX(offer.x);
    const cy = Math.min(y1, y2) - 24;
    const pulse = 0.65 + Math.sin(time * 12) * 0.35;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.45 + pulse * 0.45;
    ctx.strokeStyle = offer.def.accent || '#38e8ff';
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo(cx, cy, x2, y2);
    ctx.stroke();

    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 2.6;
    ctx.stroke();

    // Subtle energy rings around the two ready partners
    for (const [mx, my] of [[x1, y1], [x2, y2]]) {
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(mx, my, 24 + Math.sin(time * 10) * 3, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawAllyCombineAnims(ctx, toX, anims, allies, time) {
    ctx.save();
    for (const anim of anims) {
      const p = Math.min(1, anim.elapsed / Math.max(0.05, anim.duration));
      const cx = toX(anim.targetX);
      const cy = anim.targetY;
      const ringR = (72 - p * 20) + Math.sin(time * 26) * 4;
      const primary = anim.def?.color || '#1d4ed8';
      const accent = anim.def?.accent || '#38e8ff';
      const badge = COMBINER_CLASS_BADGES[anim.def?.fusionClass] || COMBINER_CLASS_BADGES.human_human;

      // Class-themed geometric fusion circle (zero shadowBlur)
      ctx.globalAlpha = 0.84;
      ctx.strokeStyle = badge.ring;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(cx, anim.def?.flying ? cy + 36 : this.groundY + 2, ringR * 1.25, ringR * 0.3, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.ellipse(cx, anim.def?.flying ? cy + 36 : this.groundY + 2, ringR * 0.82, ringR * 0.2, 0, 0, Math.PI * 2);
      ctx.stroke();

      // 6 rotating hero starlight nodes
      for (let i = 0; i < 6; i++) {
        const ang = -time * 5.2 + (i * Math.PI) / 3;
        const rx = cx + Math.cos(ang) * ringR * 0.96;
        const ry = cy + Math.sin(ang) * ringR * 0.54;
        ctx.fillStyle = i % 2 === 0 ? badge.ring : accent;
        ctx.beginPath();
        ctx.arc(rx, ry, 5.5 - p * 1.6, 0, Math.PI * 2);
        ctx.fill();
      }

      // Convergence beams pulling both partners into the fusion core
      for (const uid of anim.memberUids) {
        const m = allies.find((a) => a.uid === uid && a.hp > 0);
        if (!m) continue;
        const mx = toX(m.x);
        const my = (m.flying ? this.airY : this.groundY) - 38;
        ctx.strokeStyle = primary;
        ctx.lineWidth = 8 * (1 - p * 0.25);
        ctx.beginPath();
        ctx.moveTo(mx, my);
        ctx.lineTo(cx, cy);
        ctx.stroke();
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      // Expanding white-gold super-robot fusion core
      const coreR = 16 + p * 42 + Math.sin(time * 38) * 4;
      ctx.globalAlpha = 0.45 + p * 0.52;
      ctx.fillStyle = primary;
      ctx.beginPath();
      ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(cx, cy, coreR * 0.72, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(cx, cy, coreR * 0.42, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawBossDuelBar(ctx, W, state, subBoss = null) {
    const boss = state.getDuelPrimaryBoss?.() || state.enemies.find((e) => (e.hp > 0 || e.reviving) && e.isDuelPrimaryBoss);
    if (!boss) return;

    const barW = Math.min(440, W - 180);
    const bx = Math.round((W - barW) * 0.5);
    const by = 8;
    const bh = 44;
    const hpRatio = Math.max(0, Math.min(1, boss.hp / Math.max(1, boss.maxHp)));
    const isBroken = (state.duelBreakVulnTimer || 0) > 0;
    const phaseText = isBroken
      ? `⚡ 破防暴傷 ${Math.ceil(state.duelBreakVulnTimer)}秒`
      : state.duelPhase >= 3
        ? '最終狂化'
        : state.duelPhase === 2
          ? '第二階段'
          : '第一階段';
    const borderCol = isBroken ? '#fde047' : state.duelPhase >= 3 ? '#ef4444' : '#c026d3';

    ctx.save();
    // Outer plate
    ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
    ctx.strokeStyle = '#090514';
    ctx.lineWidth = 4;
    this.roundRect(ctx, bx, by, barW, bh, 12);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 2;
    this.roundRect(ctx, bx, by, barW, bh, 12);
    ctx.stroke();

    // Header row
    ctx.font = '900 13px "Noto Sans TC", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fef08a';
    ctx.fillText(`👑 ${boss.duelTitle || '魔王決戰'}`, bx + 12, by + 17);

    ctx.textAlign = 'right';
    ctx.fillStyle = isBroken ? '#fde047' : state.duelPhase >= 3 ? '#fca5a5' : '#e879f9';
    ctx.fillText(phaseText, bx + barW - 12, by + 17);

    // HP bar track
    const tx = bx + 12;
    const ty = by + 24;
    const tw = barW - 24;
    const th = 12;
    ctx.fillStyle = 'rgba(30, 41, 59, 0.95)';
    this.roundRect(ctx, tx, ty, tw, th, 6);
    ctx.fill();

    if (hpRatio > 0) {
      ctx.fillStyle = isBroken ? '#facc15' : state.duelPhase >= 3 ? '#ef4444' : '#c026d3';
      this.roundRect(ctx, tx + 1, ty + 1, Math.max(4, (tw - 2) * hpRatio), th - 2, 5);
      ctx.fill();
    }

    // Phase divider ticks at 33% and 66%
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(tx + tw * 0.33, ty);
    ctx.lineTo(tx + tw * 0.33, ty + th);
    ctx.moveTo(tx + tw * 0.66, ty);
    ctx.lineTo(tx + tw * 0.66, ty + th);
    ctx.stroke();

    // Shield overlay bar if boss currently has hex shield
    if ((boss.demonShieldHp || 0) > 0 && (boss.demonShieldMaxHp || 0) > 0) {
      const sRatio = Math.max(0, Math.min(1, boss.demonShieldHp / boss.demonShieldMaxHp));
      ctx.fillStyle = '#e879f9';
      this.roundRect(ctx, tx + 1, ty - 3, Math.max(4, (tw - 2) * sRatio), 4, 2);
      ctx.fill();
    }

    // HP text centered inside bar
    ctx.font = '700 12px "Noto Sans TC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = isBroken ? '#0f172a' : '#ffffff';
    ctx.fillText(`${Math.max(0, Math.round(boss.hp)).toLocaleString()} / ${Math.round(boss.maxHp).toLocaleString()}`, tx + tw * 0.5, ty + 10);

    // Optional Sub-Boss bar (Demon 6 Phase 2 Yokai Gattai)
    if (subBoss) {
      const sw = 240;
      const sx = Math.round((W - sw) * 0.5);
      const sy = by + bh + 4;
      const sRatio = Math.max(0, Math.min(1, subBoss.hp / Math.max(1, subBoss.maxHp)));
      ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.8;
      this.roundRect(ctx, sx, sy, sw, 18, 9);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#f97316';
      if (sRatio > 0) {
        this.roundRect(ctx, sx + 2, sy + 2, Math.max(4, (sw - 4) * sRatio), 14, 7);
        ctx.fill();
      }
      ctx.font = '700 12px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(`👺 ${subBoss.duelTitle || '助陣強敵'}`, sx + sw * 0.5, sy + 13);
    }

    ctx.restore();
  }

  drawDuelBanner(ctx, W, H, banner) {
    const dur = Math.max(0.1, banner.duration || 2.3);
    const p = 1 - Math.max(0, banner.timer / dur);
    const fadeIn = Math.min(1, p / 0.14);
    const fadeOut = p > 0.78 ? Math.max(0, (1 - p) / 0.22) : 1;
    const alpha = Math.min(1, fadeIn, fadeOut);
    const pillW = Math.min(W - 40, 390);
    const pillH = banner.subtitle ? 58 : 44;
    const px = Math.round((W - pillW) * 0.5);
    const py = Math.round(Math.max(82, H * 0.22));
    const accent = banner.color || '#c026d3';

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.96)';
    ctx.strokeStyle = '#090514';
    ctx.lineWidth = 6;
    this.roundRect(ctx, px, py, pillW, pillH, 16);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.6;
    this.roundRect(ctx, px, py, pillW, pillH, 16);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#fef08a';
    ctx.font = '900 17px "Noto Sans TC", sans-serif';
    ctx.fillText(banner.title || '', W * 0.5, py + (banner.subtitle ? 25 : 28));
    if (banner.subtitle) {
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '700 13px "Noto Sans TC", sans-serif';
      ctx.fillText(banner.subtitle, W * 0.5, py + 46);
    }
    ctx.restore();
  }

  drawConquestBanner(ctx, W, H, banner) {
    const dur = Math.max(0.1, banner.duration || 2.6);
    const p = 1 - Math.max(0, banner.timer / dur);
    const fadeIn = Math.min(1, p / 0.14);
    const fadeOut = p > 0.8 ? Math.max(0, (1 - p) / 0.2) : 1;
    const alpha = Math.min(1, fadeIn, fadeOut);
    const def = banner.def;
    const title = def
      ? (banner.isDefense
        ? `🚨 反攻戰況・${def.icon} ${def.name}`
        : `🚩 據點戰況・${def.icon} ${def.name}`)
      : banner.title;
    if (!title) return;

    const pillW = Math.min(W - 40, 320);
    const pillH = 44;
    const px = Math.round((W - pillW) * 0.5);
    const py = Math.round(Math.max(40, H * 0.11));
    const accent = banner.isDefense ? '#f97316' : (def?.color || banner.color || '#38bdf8');

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(11, 20, 40, 0.96)';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 5.5;
    this.roundRect(ctx, px, py, pillW, pillH, 22);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.5;
    this.roundRect(ctx, px, py, pillW, pillH, 22);
    ctx.stroke();

    ctx.fillStyle = banner.isDefense ? '#fed7aa' : '#fef08a';
    ctx.font = '900 16px "Noto Sans TC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, W * 0.5, py + 28);
    ctx.restore();
  }

  drawCombineBanner(ctx, W, H, banner) {
    const dur = Math.max(0.1, banner.duration || 0.75);
    const p = 1 - Math.max(0, banner.timer / dur);
    const slideIn = Math.min(1, p / 0.16);
    const slideOut = p > 0.82 ? Math.max(0, (1 - p) / 0.18) : 1;
    const ease = 1 - Math.pow(1 - slideIn, 3);
    const alpha = Math.min(1, slideIn * 1.4, slideOut);
    const bandH = Math.round(Math.min(72, Math.max(54, H * 0.18)));
    const bandY = Math.round(H * 0.12);
    const offsetX = (1 - ease) * -W * 0.35;
    const def = banner.def;
    const badge = COMBINER_CLASS_BADGES[def?.fusionClass] || COMBINER_CLASS_BADGES.human_human;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(offsetX, 0);

    // Angled heroic banner bar (keeps lower battlefield & word prompts 100% clear)
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.strokeStyle = badge.ring;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(16, bandY);
    ctx.lineTo(W - 44, bandY);
    ctx.lineTo(W - 64, bandY + bandH);
    ctx.lineTo(0, bandY + bandH);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Accent diagonal stripe
    ctx.fillStyle = def.color || '#1d4ed8';
    ctx.beginPath();
    ctx.moveTo(22, bandY + 4);
    ctx.lineTo(132, bandY + 4);
    ctx.lineTo(116, bandY + bandH - 4);
    ctx.lineTo(8, bandY + bandH - 4);
    ctx.closePath();
    ctx.fill();

    // Combiner sprite portrait preview inside banner (with graceful fallback emblem)
    const sprite = getMechaSprite(def.id, 2, def.resultForm || null);
    if (sprite) {
      const spSz = bandH + 14;
      ctx.drawImage(sprite, 28, bandY - 8, spSz, spSz);
    } else {
      ctx.fillStyle = def.accent || '#38e8ff';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.4;
      const ex = 72;
      const ey = bandY + bandH * 0.5;
      const er = bandH * 0.34;
      ctx.beginPath();
      ctx.moveTo(ex, ey - er);
      ctx.lineTo(ex + er, ey);
      ctx.lineTo(ex, ey + er);
      ctx.lineTo(ex - er, ey);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = badge.ring;
    ctx.font = '900 13px "Noto Sans TC", sans-serif';
    ctx.fillText(badge.text, 142, bandY + 21);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 24px "Noto Sans TC", sans-serif';
    ctx.fillText(def.name, 142, bandY + bandH - 12);

    ctx.textAlign = 'right';
    ctx.fillStyle = def.accent || '#38e8ff';
    ctx.font = '900 15px "Noto Sans TC", sans-serif';
    ctx.fillText(`⚡ ${def.signatureName}`, W - 78, bandY + bandH * 0.62);
    ctx.restore();
  }

  drawPossessionTethers(ctx, toX, enemies, allies, time) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const e of enemies) {
      if (e.hp <= 0 || !e.possessing || !e.possessTargetUid) continue;
      const ally = allies.find((a) => a.uid === e.possessTargetUid && a.hp > 0);
      if (!ally) continue;

      const x1 = toX(e.x);
      const y1 = (e.flying ? this.airY : this.groundY) - 34 + (e.yJitter || 0);
      const x2 = toX(ally.x);
      const y2 = (ally.flying ? this.airY : this.groundY) - 36 + (ally.yJitter || 0) - (ally.kbZ || 0);
      const dur = Math.max(0.1, e.possessCastDuration || 3.0);
      const prog = Math.min(1, Math.max(0, 1 - (e.possessTimer || 0) / dur));

      // Wavy dual-layer spectral ribbon from Menreiki to target ally
      const segs = 10;
      ctx.beginPath();
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const bx = x1 + (x2 - x1) * t;
        const by = y1 + (y2 - y1) * t + Math.sin(t * Math.PI * 3 - time * 12 + e.uid) * (8 + prog * 6) * Math.sin(t * Math.PI);
        if (i === 0) ctx.moveTo(bx, by);
        else ctx.lineTo(bx, by);
      }
      ctx.strokeStyle = 'rgba(46, 41, 110, 0.85)';
      ctx.lineWidth = 8 + prog * 3;
      ctx.stroke();

      ctx.strokeStyle = '#c06cff';
      ctx.lineWidth = 4.5 + prog * 2;
      ctx.stroke();

      ctx.strokeStyle = '#f3e8ff';
      ctx.lineWidth = 1.8;
      ctx.stroke();

      // 3 spirit orbs rushing along the tether toward the target mecha
      for (let k = 0; k < 3; k++) {
        const ot = (time * (1.2 + prog * 0.8) + k * 0.33) % 1;
        const ox = x1 + (x2 - x1) * ot;
        const oy = y1 + (y2 - y1) * ot + Math.sin(ot * Math.PI * 3 - time * 12 + e.uid) * (8 + prog * 6) * Math.sin(ot * Math.PI);
        ctx.fillStyle = k === 0 ? '#fde047' : '#e9d5ff';
        ctx.strokeStyle = '#2e296e';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(ox, oy, 4.5 + prog * 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Pulsing violet target-lock seal around the targeted ally mecha
      const sealR = 32 + Math.sin(time * 16) * 3.5;
      ctx.strokeStyle = '#c06cff';
      ctx.lineWidth = 3.2;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.arc(x2, y2, sealR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Inner filling curse progress ring around target ally
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x2, y2, sealR - 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawQMecha(ctx, x, y, u, time, globalOverdrive, dominantBranch = 'default', zeroGLift = 0, gravityMode = null) {
    ctx.save();
    const kbZ = u.kbZ || 0;
    const kbRot = u.kbRot || 0;
    const evo = u.evoStage || 0;
    const evoScale = u.isCombiner ? (evo >= 2 ? 1.06 : 1.0) : (evo >= 2 ? 1.16 : evo >= 1 ? 1.08 : 1.0);
    const s = (u.scale || 1) * evoScale;
    const drawSize = 94 * s;

    const isLowHover = !u.flying && u.typeId === 'ace';
    const isWyvernSkim = !u.flying && u.typeId === 'combine_jadewyvern';
    const hasLowLift = isLowHover || isWyvernSkim || zeroGLift > 0;
    const hoverLift = kbZ <= 0 ? (isLowHover ? ACE_HOVER_LIFT_PX : isWyvernSkim ? WYVERN_SKIM_LIFT_PX : 0) + zeroGLift : 0;
    const bob = kbZ > 0
      ? 0
      : u.flying
        ? Math.sin(time * 5.5 + u.uid) * 6.5
        : isWyvernSkim
          ? Math.sin(time * 6.8 + u.uid) * 4.6
          : isLowHover
            ? Math.sin(time * 4.2 + u.uid) * 5.2
            : Math.sin(time * 9 + u.uid) * 2.5;
    const hoverHeight = hasLowLift ? Math.max(0, hoverLift - bob + kbZ) : kbZ;

    // Ground contact shadow (flying & low-hover/skimming/zero-G mechas cast a softer, smaller shadow on groundY!)
    const shadowScale = u.flying
      ? 0.58
      : hasLowLift
        ? Math.max(0.38, 0.82 - hoverHeight / 96)
        : Math.max(0.35, 1 - kbZ / 72);
    const shadowY = u.flying ? this.groundY + 2 : y + 2;
    ctx.fillStyle = u.flying
      ? 'rgba(15, 23, 42, 0.18)'
      : hasLowLift
        ? 'rgba(15, 23, 42, 0.2)'
        : 'rgba(15, 23, 42, 0.28)';
    ctx.beginPath();
    ctx.ellipse(x, shadowY, 26 * s * shadowScale, 7 * s * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Stage 9 Gravity Field Rings on ground units
    if (!u.flying && gravityMode === 'high' && kbZ <= 0) {
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.68)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(x, y + 2, 30 * s, 8.2 * s, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (!u.flying && zeroGLift > 0 && kbZ <= 0) {
      ctx.fillStyle = 'rgba(56, 232, 255, 0.18)';
      ctx.strokeStyle = 'rgba(56, 232, 255, 0.78)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(x, y + bob - hoverLift + 2, 20 * s, 6 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Ace Golden Command Aura & low-altitude levitation field on ground
    if (isLowHover && kbZ <= 0) {
      const auraPulse = 0.94 + Math.sin(time * 4.2 + u.uid) * 0.06;
      ctx.fillStyle = 'rgba(254, 240, 138, 0.14)';
      ctx.beginPath();
      ctx.ellipse(x, y + 2, (evo >= 1 ? 48 : 38) * s * auraPulse, 9.5 * s * auraPulse, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(x, y + 2, (evo >= 1 ? 56 : 44) * s, 12 * s, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Subtle rising golden hover updraft shimmer connecting ground field to floating boots
      ctx.fillStyle = 'rgba(254, 240, 138, 0.18)';
      ctx.beginPath();
      ctx.moveTo(x - 17 * s * shadowScale, y + 1);
      ctx.lineTo(x - 11 * s, y + bob - hoverLift + 2);
      ctx.lineTo(x + 11 * s, y + bob - hoverLift + 2);
      ctx.lineTo(x + 17 * s * shadowScale, y + 1);
      ctx.closePath();
      ctx.fill();
    }

    // Lv.5 & Lv.10 Cel-Shaded Ground Energy Ring (clean, never clashes with wings!)
    if (evo >= 1 && kbZ <= 0 && !u.flying) {
      ctx.strokeStyle = evo >= 2 ? '#facc15' : '#38bdf8';
      ctx.lineWidth = evo >= 2 ? 3 : 2;
      ctx.globalAlpha = 0.65 + Math.sin(time * 6 + u.uid) * 0.2;
      ctx.beginPath();
      ctx.ellipse(x, y + 1, 32 * s, 9 * s, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    const hitJitter = u.hitFlash > 0 ? (Math.random() - 0.5) * 4 : 0;
    const id = u.typeId;
    const atkState = evaluateMechaAttackAnim(
      id,
      u.form || null,
      kbZ <= 0 ? u.attackAnim || 0 : 0,
      1,
      kbZ <= 0 ? u.diveAnim || 0 : 0,
      drawSize / 96,
      this._mechaAnimState
    );
    const atkP = atkState.strike;
    const diveP = atkState.diveP;
    const offsetX = atkState.offsetX;
    const offsetY = atkState.offsetY;
    const baseTilt = isWyvernSkim && kbZ <= 0
      ? 0.065 + Math.sin(time * 6.8 + u.uid) * 0.02
      : isLowHover && kbZ <= 0
        ? 0.045 + Math.sin(time * 4.2 + u.uid) * 0.018
        : 0;
    const tilt = baseTilt + atkState.tilt;
    const sx = atkState.sx;
    const sy = atkState.sy;

    ctx.translate(x + offsetX + hitJitter, y + bob - hoverLift - kbZ);

    const spriteOffsetY = u.flying ? -drawSize * 0.65 : -drawSize + drawSize * 0.06;
    const centerY = spriteOffsetY + drawSize * 0.5;

    // Cel-shaded golden wing-jet streams & drifting starlight motes for low-hovering Ace
    if (isLowHover && kbZ <= 0) {
      const flicker = 0.8 + Math.sin(time * 22 + u.uid * 3) * 0.2;
      const flameLen = (18 + atkP * 10) * flicker;
      const jetX = -drawSize * 0.2;
      const jetY = centerY + offsetY + drawSize * 0.14;

      ctx.fillStyle = '#f59e0b';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(jetX + 3, jetY - 5);
      ctx.lineTo(jetX - flameLen, jetY + 7);
      ctx.lineTo(jetX + 5, jetY + 7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.moveTo(jetX + 2, jetY - 2.2);
      ctx.lineTo(jetX - flameLen * 0.56, jetY + 4.8);
      ctx.lineTo(jetX + 3.5, jetY + 4.5);
      ctx.closePath();
      ctx.fill();

      // 3 deterministic champagne-gold & rose-gold drifting starlight motes
      for (let i = 0; i < 3; i++) {
        const phase = (time * 1.35 + i * 0.33 + u.uid * 0.19) % 1;
        const mx = -drawSize * (0.14 + i * 0.08) - phase * 22;
        const my = centerY + offsetY + drawSize * 0.16 + phase * 18 + Math.sin(time * 6 + i * 2) * 2.5;
        const r = 3.2 * (1 - phase * 0.55);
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

    // Low-altitude skimming slipstream streaks for Jadewyvern (翡翠雷翼龍)
    if (isWyvernSkim && kbZ <= 0) {
      ctx.strokeStyle = 'rgba(163, 230, 53, 0.72)';
      ctx.lineWidth = 2.2;
      for (let i = 0; i < 3; i++) {
        const ly = centerY + offsetY - 12 + i * 13;
        const len = 22 + (i % 2) * 10;
        ctx.beginPath();
        ctx.moveTo(-drawSize * 0.32, ly);
        ctx.lineTo(-drawSize * 0.32 - len, ly);
        ctx.stroke();
      }
    }

    // Cel-shaded jet thruster flames & speed trails for flying mechas & aerial combiners
    if (u.flying && kbZ <= 0) {
      const flicker = 0.78 + Math.sin(time * 28 + u.uid * 3) * 0.22;
      const isFastFlyer =
        id === 'falcon' ||
        id === 'combine_skywing' ||
        id === 'combine_skyphoenix' ||
        id === 'combine_hawkpaladin';
      const flameLen = (isFastFlyer ? 24 + diveP * 16 : 16) * flicker;
      const outerCol =
        id === 'falcon'
          ? '#6366f1'
          : id === 'combine_skywing'
            ? '#f042c8'
            : id === 'combine_skyphoenix'
              ? '#e11d8a'
              : id === 'combine_hawkpaladin'
                ? '#7c3aed'
                : '#d946ef';
      const innerCol =
        id === 'falcon' || id === 'combine_hawkpaladin'
          ? '#c7d2fe'
          : id === 'combine_skywing' || id === 'combine_skyphoenix'
            ? '#fef08a'
            : '#fbcfe8';
      const jetX = -drawSize * 0.26;
      const jetY = centerY + offsetY + drawSize * 0.08;

      ctx.fillStyle = outerCol;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(jetX + 4, jetY - 6);
      ctx.lineTo(jetX - flameLen, jetY + 2);
      ctx.lineTo(jetX + 4, jetY + 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = innerCol;
      ctx.beginPath();
      ctx.moveTo(jetX + 2, jetY - 2.8);
      ctx.lineTo(jetX - flameLen * 0.56, jetY + 2);
      ctx.lineTo(jetX + 2, jetY + 4.2);
      ctx.closePath();
      ctx.fill();

      if (id === 'falcon' || id === 'combine_skyphoenix' || id === 'combine_hawkpaladin') {
        ctx.strokeStyle =
          id === 'combine_skyphoenix'
            ? (diveP > 0 ? 'rgba(242, 183, 5, 0.9)' : 'rgba(225, 29, 138, 0.68)')
            : id === 'combine_hawkpaladin'
              ? (diveP > 0 ? 'rgba(124, 58, 237, 0.9)' : 'rgba(196, 181, 253, 0.72)')
              : (diveP > 0 ? 'rgba(99, 102, 241, 0.88)' : 'rgba(199, 210, 254, 0.72)');
        ctx.lineWidth = diveP > 0 ? 2.5 : 1.8;
        for (let i = 0; i < 3; i++) {
          const ly = centerY + offsetY - 18 + i * 14;
          const len = (18 + (i % 2) * 10) * (1 + diveP * 0.7);
          ctx.beginPath();
          ctx.moveTo(-drawSize * 0.34, ly);
          ctx.lineTo(-drawSize * 0.34 - len, ly);
          ctx.stroke();
        }
      }
    }

    // Constant class-themed aura ring for Combiners (+ Beast Soul charge arc for beast_beast!)
    if (u.isCombiner) {
      const pulse = 0.75 + Math.sin(time * 8 + u.uid) * 0.25;
      const badge = COMBINER_CLASS_BADGES[u.fusionClass] || COMBINER_CLASS_BADGES.human_human;
      const ringY = u.flying ? centerY + drawSize * 0.38 : 2;
      ctx.save();
      ctx.globalAlpha = 0.58 * pulse;
      ctx.strokeStyle = badge.ring;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.ellipse(0, ringY, drawSize * 0.44, drawSize * 0.13, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = u.accent || '#38e8ff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, ringY, drawSize * 0.31, drawSize * 0.09, 0, 0, Math.PI * 2);
      ctx.stroke();
      if (u.fusionClass === 'beast_beast' && (u.beastSoul || 0) > 0 && !(u.beastFrenzyTimer > 0)) {
        const soulFrac = Math.min(1, (u.beastSoul || 0) / 100);
        ctx.globalAlpha = 0.88;
        ctx.strokeStyle = '#fb923c';
        ctx.lineWidth = 3.6;
        ctx.beginPath();
        ctx.ellipse(0, ringY, drawSize * 0.48, drawSize * 0.15, 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * soulFrac);
        ctx.stroke();
      }
      ctx.restore();
    }
    if ((atkP > 0 || diveP > 0) && (id === 'ace' || id === 'funnel' || id === 'falcon' || u.isCombiner)) {
      ctx.strokeStyle = u.isCombiner ? (u.accent || '#facc15') : id === 'ace' ? '#facc15' : id === 'falcon' ? '#6366f1' : '#d946ef';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(0, centerY + offsetY, drawSize * (0.4 + Math.max(atkP, diveP) * 0.15), 0, Math.PI * 2);
      ctx.stroke();
    }

    // Beast Soul Frenzy (獸魂狂化) cel-shaded outer frame pulse + 6 radiating spikes (ZERO shadowBlur!)
    if (u.beastFrenzyTimer > 0) {
      const fPulse = 0.5 + 0.5 * Math.sin(time * 18 + u.uid);
      const outerR = drawSize * (0.45 + fPulse * 0.07);
      const fy = centerY + offsetY;
      ctx.save();
      ctx.strokeStyle = u.isCombiner ? (u.accent || '#fb923c') : '#fb923c';
      ctx.lineWidth = 3.4 + fPulse * 1.4;
      ctx.globalAlpha = 0.72 + fPulse * 0.24;
      ctx.beginPath();
      ctx.arc(0, fy, outerR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, fy, outerR - 5, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#fb923c';
      for (let i = 0; i < 6; i++) {
        const ang = time * 2.6 + (i * Math.PI) / 3;
        const rIn = outerR - 2;
        const rOut = outerR + 7 + fPulse * 5;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang - 0.12) * rIn, fy + Math.sin(ang - 0.12) * rIn);
        ctx.lineTo(Math.cos(ang) * rOut, fy + Math.sin(ang) * rOut);
        ctx.lineTo(Math.cos(ang + 0.12) * rIn, fy + Math.sin(ang + 0.12) * rIn);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Beast-Human Link Haste (連攜加速) halo & forward speed chevrons (ZERO shadowBlur!)
    if (u.linkHasteTimer > 0) {
      const hPulse = 0.5 + 0.5 * Math.sin(time * 16 + u.uid);
      const hy = centerY + offsetY;
      const haloCol = u.fusionClass === 'beast_human' ? (u.accent || '#38f6ff') : '#38bdf8';
      ctx.save();
      ctx.globalAlpha = 0.48 + hPulse * 0.28;
      ctx.strokeStyle = haloCol;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(-6, hy, drawSize * 0.46, drawSize * 0.26, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Forward speed chevrons
      ctx.lineWidth = 2.4;
      for (let i = 0; i < 2; i++) {
        const cx = -drawSize * (0.44 + i * 0.12) + ((time * 48) % 10);
        ctx.beginPath();
        ctx.moveTo(cx - 6, hy - 12);
        ctx.lineTo(cx + 3, hy);
        ctx.lineTo(cx - 6, hy + 12);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Overdrive / Red Awakening Aura
    if (u.overdriveTimer > 0 || globalOverdrive) {
      ctx.fillStyle = u.overdriveTimer > 0 ? 'rgba(250, 204, 21, 0.34)' : 'rgba(239, 68, 68, 0.28)';
      ctx.beginPath();
      ctx.arc(0, centerY + offsetY, drawSize * 0.46, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(0, offsetY);
    if (kbRot) ctx.rotate(kbRot);
    else if (tilt !== 0) ctx.rotate(tilt);
    if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);

    // Saber & Dragoon fast motion lines behind sprite
    if (u.typeId === 'saber' || u.typeId === 'combine_dragoon') {
      ctx.strokeStyle = u.typeId === 'combine_dragoon' ? 'rgba(56, 246, 255, 0.72)' : 'rgba(103, 232, 249, 0.62)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-drawSize * 0.52, centerY - 10);
      ctx.lineTo(-drawSize * 0.24, centerY - 10);
      ctx.moveTo(-drawSize * 0.46, centerY + 6);
      ctx.lineTo(-drawSize * 0.2, centerY + 6);
      ctx.stroke();
    }

    const armamentOpts = this._armamentOpts;
    armamentOpts.centerY = centerY;
    armamentOpts.drawSize = drawSize;
    armamentOpts.time = time;
    armamentOpts.uid = u.uid;
    drawTalentArmamentBack(ctx, dominantBranch, armamentOpts);

    const baseSprite = (u.spriteKey && getSprite(u.spriteKey)) || getMechaSprite(u.typeId, evo, u.form || null);
    const sprite =
      (atkState.useAttackPose && getMechaAttackSprite(u.typeId, evo, u.form || null, u.spriteKey || null)) ||
      baseSprite;

    const atkFxOpts = this._atkFxOpts;
    atkFxOpts.sprite = sprite;
    atkFxOpts.drawSize = drawSize;
    atkFxOpts.spriteOffsetY = spriteOffsetY;
    atkFxOpts.centerY = centerY;
    atkFxOpts.time = time;
    atkFxOpts.uid = u.uid;
    drawMechaAttackFxBack(ctx, atkState, atkFxOpts);

    // Beast-Human Link Haste ghost afterimage silhouette right behind sprite
    if (u.linkHasteTimer > 0 && u.fusionClass === 'beast_human') {
      const echoShift = -14 - Math.sin(time * 20) * 3;
      ctx.save();
      ctx.globalAlpha = 0.28;
      if (sprite) {
        ctx.drawImage(sprite, -drawSize / 2 + echoShift, spriteOffsetY, drawSize, drawSize);
      } else {
        ctx.translate(echoShift, 0);
        drawCombinerFallbackSilhouette(ctx, u, drawSize, spriteOffsetY, centerY);
      }
      ctx.restore();
    }

    if (sprite) {
      ctx.drawImage(sprite, -drawSize / 2, spriteOffsetY, drawSize, drawSize);
    } else if (u.isCombiner) {
      drawCombinerFallbackSilhouette(ctx, u, drawSize, spriteOffsetY, centerY);
    } else {
      ctx.fillStyle = u.color;
      this.roundRect(ctx, -20 * s, -48 * s, 40 * s, 48 * s, 10);
      ctx.fill();
    }

    drawTalentArmamentFront(ctx, dominantBranch, armamentOpts);
    drawMechaAttackFxFront(ctx, atkState, atkFxOpts);

    // Shield Mecha & Hawk-Paladin Front Energy Barrier Arc
    if ((u.typeId === 'shield' && u.form !== 'beast') || u.typeId === 'combine_hawkpaladin') {
      const isHawk = u.typeId === 'combine_hawkpaladin';
      const shieldRadius = drawSize * (isHawk ? 0.46 : 0.44);
      ctx.strokeStyle = isHawk ? '#7c3aed' : '#ff9f1c';
      ctx.lineWidth = isHawk || evo >= 2 ? 4 : 3;
      ctx.beginPath();
      ctx.arc(8, centerY + 2, shieldRadius, -0.82, 0.82);
      ctx.stroke();
      if (isHawk || evo >= 2) {
        ctx.strokeStyle = isHawk ? '#f2b705' : '#0284c7';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(12, centerY + 2, shieldRadius + 5, -0.7, 0.7);
        ctx.stroke();
      }
    }

    // Funnel & Skyphoenix Orbiting Sub-Drones / Feather-Bits
    if (u.typeId === 'funnel' || u.typeId === 'combine_skyphoenix') {
      const isPhoenix = u.typeId === 'combine_skyphoenix';
      const droneCount = isPhoenix ? 4 : evo >= 2 ? 3 : 2;
      for (let i = 0; i < droneCount; i++) {
        const ang = time * (isPhoenix ? 4.2 : 3.4) + (i * Math.PI * 2) / droneCount + u.uid;
        const dx = Math.cos(ang) * (drawSize * 0.5);
        const dy = centerY + Math.sin(ang) * (drawSize * 0.26);
        ctx.fillStyle = isPhoenix ? '#e11d8a' : '#c026d3';
        ctx.beginPath();
        ctx.arc(dx, dy, isPhoenix ? 5.6 : 5.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = isPhoenix ? '#fef08a' : '#f472b6';
        ctx.beginPath();
        ctx.arc(dx, dy, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Ace Mecha Form: Overhead Radiant Crown Arc
    if (u.typeId === 'ace') {
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, spriteOffsetY + 12, drawSize * 0.34, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    }

    if (u.hitFlash > 0) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.48)';
      ctx.beginPath();
      ctx.arc(0, centerY, drawSize * 0.34, 0, Math.PI * 2);
      ctx.fill();
    }

    // Enemy Frost Cannon Freeze Ice Block overlay on ally mecha
    if (u.freezeTimer > 0) {
      drawFreezeOverlay(ctx, drawSize, spriteOffsetY, false, time);
    }

    // Enhanced Burning Flame overlay on ally mecha (Yokai fire & Enemy Lava Cannon)
    if (u.burnTimer > 0) {
      drawBurnOverlay(ctx, drawSize, spriteOffsetY, centerY, time, u.uid, true);
    }

    // Temporary Defense Disabled (防禦失效) Shattered Shield overlay on ally mecha
    if (u.defBreakTimer > 0) {
      drawArmorBreakOverlay(ctx, drawSize, spriteOffsetY, centerY, time, u.uid, true);
    }

    // Row Lightning Shock (感電麻痺) high-contrast electric arcs on ally mecha
    if (u.shockTimer > 0) {
      drawShockOverlay(ctx, drawSize, spriteOffsetY, centerY, time, u.uid);
    }
    ctx.restore();

    // Energy Shield & Proportional HP Bars
    const barY = spriteOffsetY - 6;
    if (u.hp < u.maxHp || (u.shieldHp || 0) > 0) {
      const hpW = Math.round(34 + s * 14);
      this.drawHpBar(ctx, 0, barY, hpW, 5.5, u.hp, u.maxHp, '#22c55e');
      if ((u.shieldHp || 0) > 0) {
        const shRatio = Math.min(1, u.shieldHp / u.maxHp);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(-hpW / 2, barY - 4, hpW * shRatio, 3);
      }
    }

    ctx.restore();
  }

  drawEnemy(ctx, x, y, e, time, isLocked, hasSat = false, zeroGLift = 0) {
    ctx.save();
    const kbZ = e.kbZ || 0;
    const kbRot = e.kbRot || 0;
    const s = e.scale || 1;
    const drawSize = 94 * s;
    const isDemon = Boolean(e.isDemonEnemy);

    // Collapsed Bone-Pile Revive state (骸骨機武將化為一攤白骨，3 秒後復活)
    if (e.reviving) {
      const rem = Math.max(0, e.reviveTimer || 0);
      const maxT = Math.max(0.1, e.reviveMaxTimer || 3.0);
      const progress = Math.min(1, 1 - rem / maxT);
      const rattle = rem <= 0.85 ? Math.sin(time * 48) * (3.2 * (1 - rem / 0.85)) : 0;

      // Ground shadow under bone pile
      ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.beginPath();
      ctx.ellipse(x, y + 2, 34 * s, 8 * s, 0, 0, Math.PI * 2);
      ctx.fill();

      // Subtle emerald necromantic gathering ring
      ctx.strokeStyle = 'rgba(20, 201, 142, 0.55)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(x, y + 2, (36 - progress * 8) * s, (9 - progress * 2) * s, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.translate(x + rattle, y);
      const boneOffsetY = -drawSize + drawSize * 0.06;
      const boneSprite = getSprite('enemy:gashadokuro_bones') || getSprite(`enemy:${e.typeId}`);
      if (boneSprite) {
        ctx.drawImage(boneSprite, -drawSize / 2, boneOffsetY, drawSize, drawSize);
      } else {
        ctx.fillStyle = '#e4e0d5';
        this.roundRect(ctx, -26 * s, -22 * s, 52 * s, 22 * s, 8);
        ctx.fill();
      }

      // Rising emerald soul wisps (3 deterministic particles)
      ctx.fillStyle = '#14c98e';
      for (let i = 0; i < 3; i++) {
        const ph = ((time * 1.6 + i * 0.33 + e.uid * 0.17) % 1 + 1) % 1;
        const wx = Math.sin(time * 5 + i * 2.4 + e.uid) * drawSize * 0.24;
        const wy = -12 - ph * drawSize * 0.42;
        const wr = (3.4 + progress * 1.4) * (1 - ph * 0.55);
        ctx.beginPath();
        ctx.arc(wx, wy, wr, 0, Math.PI * 2);
        ctx.fill();
      }

      // Clean circular countdown indicator above bone pile (3 -> 2 -> 1)
      const badgeY = boneOffsetY + drawSize * 0.34;
      const badgeR = 14;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
      ctx.beginPath();
      ctx.arc(0, badgeY, badgeR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, badgeY, badgeR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#14c98e';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, badgeY, badgeR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
      ctx.stroke();
      ctx.fillStyle = '#e4e0d5';
      ctx.font = '900 13px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${Math.max(1, Math.ceil(rem))}`, 0, badgeY + 0.5);

      ctx.restore();
      return y + badgeY - badgeR;
    }

    if (!e.flying) {
      const shadowScale = Math.max(0.35, 1 - kbZ / 72);
      ctx.fillStyle = e.isPossessedMecha
        ? 'rgba(76, 29, 149, 0.45)'
        : isDemon
          ? 'rgba(59, 7, 100, 0.42)'
          : 'rgba(15, 23, 42, 0.28)';
      ctx.beginPath();
      ctx.ellipse(x, y + 2, 28 * s * shadowScale, 7.5 * s * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();

      // Possessed Mecha pulsing dark-violet ground curse ring
      if (e.isPossessedMecha && kbZ <= 0) {
        ctx.strokeStyle = '#c06cff';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(x, y + 2, 34 * s, 9.5 * s, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Demon-King Ground Magic Circle (dual rotating crimson-violet rune ring)
      if (isDemon && kbZ <= 0) {
        const ringRx = (e.isBoss ? 48 : 31) * s;
        const ringRy = (e.isBoss ? 13 : 8.5) * s;
        ctx.strokeStyle = e.enraged ? '#f43f5e' : e.demonAffix === 'flame' ? '#f97316' : '#c026d3';
        ctx.lineWidth = e.isBoss ? 3 : 2;
        ctx.beginPath();
        ctx.ellipse(x, y + 2, ringRx, ringRy, 0, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = e.enraged ? '#fde047' : '#e879f9';
        for (let i = 0; i < 4; i++) {
          const a = time * (e.enraged ? 3.8 : 2.1) + (i * Math.PI) / 2 + e.uid;
          const rx = x + Math.cos(a) * ringRx;
          const ry = y + 2 + Math.sin(a) * ringRy;
          ctx.beginPath();
          ctx.arc(rx, ry, e.isBoss ? 3.2 : 2.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    const bob = kbZ > 0 ? 0 : (e.flying ? Math.sin(time * 6 + e.uid) * 6 : Math.sin(time * 8 + e.uid) * 2.2);
    const atkP = kbZ <= 0 && e.attackAnim > 0 ? Math.sin(Math.min(1, e.attackAnim) * Math.PI) : 0;
    const isArtillery = e.typeId === 'artillery';
    const kick = isArtillery ? atkP * 9 : -atkP * 14;
    const atkTilt = isArtillery ? atkP * 0.13 : -atkP * 0.14;
    const hitJitter = e.hitFlash > 0 ? (Math.random() - 0.5) * 6 : 0;
    const drawX = x + kick + hitJitter;
    const drawY = y + bob - zeroGLift - kbZ;
    ctx.translate(drawX, drawY);
    if (kbRot) ctx.rotate(kbRot);
    else if (atkTilt !== 0) ctx.rotate(atkTilt);

    const spriteOffsetY = e.flying ? -drawSize * 0.65 : -drawSize + drawSize * 0.06;
    const centerY = spriteOffsetY + drawSize * 0.5;

    // Demon Boss Rotating Thunder Wheel & Phase 2 Enraged Crown Aura behind sprite!
    if (isDemon && e.isBoss) {
      const wheelR = drawSize * (e.enraged ? 0.56 : 0.48);
      const rot = time * (e.enraged ? 2.6 : 1.3);
      ctx.strokeStyle = e.enraged ? '#ef4444' : '#a855f7';
      ctx.lineWidth = e.enraged ? 4 : 3;
      ctx.beginPath();
      ctx.arc(0, centerY, wheelR, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = 0; i < 8; i++) {
        const a = rot + (i * Math.PI) / 4;
        const inner = wheelR - 6;
        const outer = wheelR + (i % 2 === 0 ? 11 : 6);
        ctx.strokeStyle = e.enraged ? '#facc15' : '#e879f9';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * inner, centerY + Math.sin(a) * inner);
        ctx.lineTo(Math.cos(a) * outer, centerY + Math.sin(a) * outer);
        ctx.stroke();
      }

      if (e.enraged) {
        // Phase 2 Enraged Crimson-Gold Inner Burst Ring
        ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
        ctx.beginPath();
        ctx.arc(0, centerY, wheelR * 0.94 + Math.sin(time * 16) * 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, centerY, wheelR * 0.78, -rot * 1.4, -rot * 1.4 + Math.PI * 1.35);
        ctx.stroke();
      }
    }

    // Boss Red-Ring QTE Shield Dome!
    if (e.isBoss && e.charging) {
      const ratio = Math.max(0, e.chargeRemaining / (e.chargeDuration || 10.5));
      const pulseR = drawSize * 0.54 + Math.sin(time * 14) * 5;
      ctx.save();
      ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
      ctx.beginPath();
      ctx.arc(0, centerY, pulseR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, centerY, pulseR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, centerY, pulseR + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
      ctx.stroke();
      ctx.restore();
    }

    // Menreiki 3-second Possession Chant Magic Circle & Countdown Ring!
    if (e.possessing) {
      const ratio = Math.max(0, Math.min(1, (e.possessTimer || 0) / (e.possessCastDuration || 3.0)));
      const pulseR = drawSize * 0.5 + Math.sin(time * 16) * 4;
      ctx.save();
      ctx.fillStyle = 'rgba(192, 108, 255, 0.22)';
      ctx.beginPath();
      ctx.arc(0, centerY, pulseR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#c06cff';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(0, centerY, pulseR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(0, centerY, pulseR + 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
      ctx.stroke();
      for (let i = 0; i < 4; i++) {
        const ang = time * 4.2 + (i * Math.PI) / 2;
        ctx.fillStyle = i % 2 === 0 ? '#fde047' : '#e9d5ff';
        ctx.beginPath();
        ctx.arc(Math.cos(ang) * (pulseR + 5), centerY + Math.sin(ang) * (pulseR + 5), 3.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Subtle highlight glow behind locked enemy
    if (isLocked) {
      ctx.fillStyle = 'rgba(250, 204, 21, 0.24)';
      ctx.beginPath();
      ctx.arc(0, centerY, drawSize * 0.46, 0, Math.PI * 2);
      ctx.fill();
    }

    if (e.isPossessedMecha) {
      // Possessed Allied Mecha: draw the exact mecha sprite FLIPPED horizontally (facing LEFT!)
      // wrapped in an unmistakable spectral violet aura & orbiting spirit wisps.
      ctx.fillStyle = 'rgba(192, 108, 255, 0.26)';
      ctx.beginPath();
      ctx.arc(0, centerY, drawSize * 0.44 + Math.sin(time * 10 + e.uid) * 3, 0, Math.PI * 2);
      ctx.fill();

      const mechaSprite = getMechaSprite(e.possessedMechaId, e.possessedEvoStage || 0, e.possessedForm || null);
      ctx.save();
      ctx.scale(-1, 1);
      if (mechaSprite) {
        ctx.drawImage(mechaSprite, -drawSize / 2, spriteOffsetY, drawSize, drawSize);
      } else {
        ctx.fillStyle = '#7c3aed';
        this.roundRect(ctx, -20 * s, -48 * s, 40 * s, 48 * s, 10);
        ctx.fill();
      }
      ctx.restore();

      // Spectral violet spirit wisps + floating mini mask seal above possessed mecha
      ctx.strokeStyle = '#c06cff';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, centerY, drawSize * 0.42, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = 0; i < 2; i++) {
        const ang = time * 4.5 + i * Math.PI + e.uid;
        const wx = Math.cos(ang) * (drawSize * 0.44);
        const wy = centerY + Math.sin(ang) * (drawSize * 0.24);
        ctx.fillStyle = '#c06cff';
        ctx.strokeStyle = '#1c1917';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(wx, wy, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#f3e8ff';
        ctx.beginPath();
        ctx.arc(wx, wy, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Floating ivory-violet spirit mask emblem over forehead
      const my = spriteOffsetY + 8 + Math.sin(time * 7 + e.uid) * 2.5;
      ctx.fillStyle = '#f5f0e1';
      ctx.strokeStyle = '#1c1917';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, my, 9.5, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#c06cff';
      ctx.beginPath();
      ctx.arc(-3.2, my - 1, 2.1, 0, Math.PI * 2);
      ctx.arc(3.2, my - 1, 2.1, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const sprite = getSprite(`enemy:${e.typeId}`);
      if (sprite) {
        ctx.drawImage(sprite, -drawSize / 2, spriteOffsetY, drawSize, drawSize);
      } else {
        ctx.fillStyle = e.color;
        this.roundRect(ctx, -20 * s, -48 * s, 40 * s, 48 * s, 10);
        ctx.fill();
      }
    }

    // Hexagonal Shield Dome (amber gold for phalanx armor, cyan for cosmic link, violet for demon hex shield)
    if ((e.demonShieldHp || 0) > 0) {
      this.drawHexBarrier(
        ctx,
        0,
        centerY,
        drawSize * 0.48,
        time + e.uid * 0.3,
        Boolean(e.enraged),
        e.shieldStyle === 'phalanx' ? 'phalanx' : e.shieldStyle === 'cosmic' ? 'cosmic' : 'demon'
      );
    }

    // grav_crab active reflective mirror shield arc
    if (e.mirrorActive) {
      ctx.save();
      ctx.strokeStyle = '#f8fafc';
      ctx.fillStyle = 'rgba(226, 232, 240, 0.26)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(-drawSize * 0.12, centerY, drawSize * 0.44, Math.PI * 0.58, Math.PI * 1.42);
      ctx.stroke();
      ctx.fill();
      ctx.restore();
    }

    // nova_bomber hazard warning ring
    if (e.selfDestruct) {
      ctx.save();
      ctx.strokeStyle = Math.sin(time * 20) > 0 ? '#ffe14d' : '#ef4444';
      ctx.lineWidth = 2.8;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.arc(0, centerY, drawSize * 0.44, time * 4, time * 4 + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // star_pylon haste aura on buffed enemies
    if (e.cosmicHasteTimer > 0) {
      ctx.save();
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(drawSize * 0.28, centerY - 12);
      ctx.lineTo(drawSize * 0.52, centerY - 12);
      ctx.moveTo(drawSize * 0.32, centerY + 6);
      ctx.lineTo(drawSize * 0.56, centerY + 6);
      ctx.stroke();
      ctx.restore();
    }

    // astral_sovereign double cosmic ring shield while orbital satellites survive
    if (hasSat) {
      ctx.save();
      ctx.strokeStyle = '#5ce1e6';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.ellipse(0, centerY, drawSize * 0.56, drawSize * 0.44, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(0, centerY, drawSize * 0.46, drawSize * 0.52, Math.sin(time * 2) * 0.12, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Rising deterministic crimson/violet diamond flecks on Demon bosses & affixed elites
    if (isDemon && (e.isBoss || e.demonAffix)) {
      const fleckColor = e.enraged
        ? '#facc15'
        : e.demonAffix === 'flame'
          ? '#f97316'
          : e.demonAffix === 'shock'
            ? '#38bdf8'
            : '#e879f9';
      ctx.fillStyle = fleckColor;
      const count = e.isBoss ? 4 : 2;
      for (let i = 0; i < count; i++) {
        const phase = ((time * 1.4 + i * 0.37 + e.uid * 0.13) % 1 + 1) % 1;
        const fx = Math.sin(time * 4 + i * 2.2 + e.uid) * drawSize * 0.34;
        const fy = spriteOffsetY + drawSize * (0.9 - phase * 0.85);
        const sz = (e.isBoss ? 4.2 : 3) * (1 - phase * 0.45);
        ctx.beginPath();
        ctx.moveTo(fx, fy - sz);
        ctx.lineTo(fx + sz * 0.75, fy);
        ctx.lineTo(fx, fy + sz);
        ctx.lineTo(fx - sz * 0.75, fy);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Crisp Hit Flash burst when struck!
    if (e.hitFlash > 0) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.62)';
      ctx.beginPath();
      ctx.arc(0, centerY, drawSize * 0.36, 0, Math.PI * 2);
      ctx.fill();
    }

    // Beam Weakpoint Mark Crosshair (+25% damage taken)
    if (e.markedTimer > 0) {
      const r = drawSize * 0.24;
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, centerY, r, 0, Math.PI * 2);
      ctx.moveTo(-r - 5, centerY);
      ctx.lineTo(-r + 4, centerY);
      ctx.moveTo(r - 4, centerY);
      ctx.lineTo(r + 5, centerY);
      ctx.stroke();
    }

    // Armor Break shattered shield overlay (Missile Fire Zone / Beast Passives / Burn Turret)
    if (e.armorBreakTimer > 0) {
      drawArmorBreakOverlay(ctx, drawSize, spriteOffsetY, centerY, time, e.uid, false);
    }

    // Freeze Ice Crystal Block or Slow Ring overlay
    if (e.freezeTimer > 0) {
      drawFreezeOverlay(ctx, drawSize, spriteOffsetY, true, time);
    } else if (e.slowTimer > 0) {
      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, centerY, drawSize * 0.4, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Burning DoT Flame Tongues + Rising Black Smoke + Scorch Flicker overlay
    if (e.burnTimer > 0) {
      drawBurnOverlay(ctx, drawSize, spriteOffsetY, centerY, time, e.uid, false);
    }

    // Iron Charge Boss temporary golden armor shell
    if (e.bossArmorTimer > 0) {
      const pulse = 0.72 + Math.sin(time * 12) * 0.2;
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 4;
      ctx.globalAlpha = pulse;
      ctx.beginPath();
      ctx.arc(0, centerY, drawSize * 0.48, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Aligned HP Bar + Demon Shield Bar + Affix Badge
    const hpBarY = spriteOffsetY - 8;
    let topBarY = hpBarY;
    const bw = e.isBoss ? 78 : 44;
    if (e.hp < e.maxHp || e.isBoss || e.isPossessedMecha || (e.demonShieldHp || 0) > 0) {
      const barCol = e.isPossessedMecha ? '#c026d3' : e.enraged ? '#f43f5e' : '#ef4444';
      this.drawHpBar(ctx, 0, hpBarY, bw, e.isBoss ? 8 : 5.5, e.hp, e.maxHp, barCol);
    }
    if ((e.demonShieldHp || 0) > 0 && (e.demonShieldMaxHp || 0) > 0) {
      topBarY = hpBarY - 6;
      this.drawHpBar(
        ctx,
        0,
        topBarY,
        bw,
        4.5,
        e.demonShieldHp,
        e.demonShieldMaxHp,
        e.shieldStyle === 'phalanx' ? '#f59e0b' : e.shieldStyle === 'cosmic' ? '#5ce1e6' : '#c084fc'
      );
    }
    if (isDemon && e.demonAffix) {
      const icon = e.demonAffix === 'flame' ? '🔥' : e.demonAffix === 'shock' ? '⚡' : '🛡️';
      ctx.font = '900 12px "Noto Sans TC", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillStyle = '#fde047';
      ctx.fillText(icon, -bw / 2 - 4, hpBarY + 6);
      if (e.demonAffix === 'shock' && (e.shockCharge || 0) > 0) {
        // Tiny purple charge pips indicating retaliation pulse buildup
        const pipY = topBarY - 5;
        for (let p = 0; p < 5; p++) {
          ctx.fillStyle = p < e.shockCharge ? '#e879f9' : 'rgba(148,163,184,0.35)';
          ctx.fillRect(-14 + p * 6, pipY, 4, 3);
        }
        topBarY = pipY;
      }
    }

    ctx.restore();
    return drawY + topBarY;
  }

  drawAirdrop(ctx, x, y, sway, chip, isLocked, time) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.sin(sway) * 0.12);

    if (isLocked) {
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, -6, 36 + Math.sin(time * 12) * 3, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Parachute canopy
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, -28, 24, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Cords
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-20, -28);
    ctx.lineTo(-10, -6);
    ctx.moveTo(20, -28);
    ctx.lineTo(10, -6);
    ctx.stroke();

    // Glowing Supply Crate
    ctx.fillStyle = chip?.color || '#facc15';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.5;
    this.roundRect(ctx, -16, -8, 32, 26, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = '900 15px "Noto Sans TC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(chip?.icon || '⚡', 0, 10);

    ctx.restore();
  }

  measureTargetPromptBadge(ctx, canvasW, pd) {
    const p = pd.prompt;
    if (!p || !p.keys || p.keys.length === 0) return null;

    const isLocked = pd.isLocked;
    const isBoss = pd.isBossCharging;
    const isPossessing = Boolean(pd.isPossessing);
    const isPossessedMecha = Boolean(pd.isPossessedMecha);
    const keyCount = p.keys.length;
    const compact = keyCount >= 8;
    const chipW = compact ? (isLocked ? 24 : 22) : (isLocked ? 30 : 27);
    const chipH = compact ? (isLocked ? 26 : 24) : (isLocked ? 30 : 27);
    const chipGap = compact ? 3 : 4;
    const keysRowW = keyCount * chipW + (keyCount - 1) * chipGap;

    const hasHeader = Boolean(p.wordLabel || isBoss || isPossessing || isPossessedMecha || pd.isAirdrop || pd.isCombine || pd.isGimmick || pd.isBaseTarget || pd.isPlayerBaseTarget);
    const headerText = isBoss
      ? (p.wordLabel ? `💥 ${pd.chargeSec}秒・${p.wordLabel}` : `💥 破盾 ${pd.chargeSec}秒`)
      : isPossessing
        ? (p.wordLabel ? `🔮 ${pd.possessSec}秒・${p.wordLabel}` : `🔮 附身 ${pd.possessSec}秒`)
        : isPossessedMecha
          ? (p.wordLabel ? `👻 附身・${p.wordLabel}` : '👻 附身機甲')
          : pd.isCombine
            ? (p.wordLabel ? `${pd.combineBadge}・${p.wordLabel}` : `${pd.combineBadge}`)
            : pd.isAirdrop
              ? (p.wordLabel ? `${pd.chipBadge}・${p.wordLabel}` : `${pd.chipBadge}`)
              : pd.isGimmick
                ? (p.wordLabel ? `${pd.gimmickBadge}・${p.wordLabel}` : `${pd.gimmickBadge}`)
                : pd.isPlayerBaseTarget
                  ? `🔧 修補${p.wordLabel ? `・${p.wordLabel}` : ''}`
                  : pd.isBaseTarget
                    ? `🎯 基地${p.wordLabel ? `・${p.wordLabel}` : ''}`
                    : p.wordLabel;

    let headerW = 0;
    if (hasHeader) {
      if (p._cachedHeaderText !== headerText) {
        ctx.font = '900 13px "Noto Sans TC", sans-serif';
        p._cachedHeaderText = headerText;
        p._cachedHeaderW = Math.ceil(ctx.measureText(headerText).width) + 16;
      }
      headerW = p._cachedHeaderW;
    }
    const padX = 8;
    const padY = 6;
    const boxW = Math.max(keysRowW + padX * 2, headerW);
    const headerH = hasHeader ? 18 : 0;
    const boxH = padY * 2 + headerH + chipH;
    const cx = Math.max(boxW / 2 + 8, Math.min(canvasW - boxW / 2 - 8, pd.x));
    const topY = Math.max(38, pd.y - boxH);

    return {
      cx,
      topY,
      boxW,
      boxH,
      padY,
      headerH,
      hasHeader,
      headerText,
      chipW,
      chipH,
      chipGap,
      keysRowW,
    };
  }

  resolvePromptLayout(ctx, canvasW, promptDraws, blockedRects = null) {
    if (!promptDraws || promptDraws.length === 0) return;
    const placed = Array.isArray(blockedRects)
      ? blockedRects.filter(Boolean)
      : blockedRects
        ? [blockedRects]
        : [];
    // Lay out highest-priority targets first so locked/boss prompts stay closest to their units
    const order = [...promptDraws].sort((a, b) => b.priority - a.priority || b.x - a.x);
    const minTop = 38;
    const maxBottom = Math.max(120, this.groundY - 4);

    const overlaps = (rA, rB) =>
      rA.left < rB.right && rA.right > rB.left && rA.top < rB.bottom && rA.bottom > rB.top;

    for (const pd of order) {
      const m = this.measureTargetPromptBadge(ctx, canvasW, pd);
      if (!m) {
        pd._layout = null;
        continue;
      }
      const makeRect = (ty) => ({
        left: m.cx - m.boxW / 2 - 4,
        right: m.cx + m.boxW / 2 + 4,
        top: ty - 3,
        bottom: ty + m.boxH + 7,
      });

      let chosenY = m.topY;
      // First pass: nudge upward to keep overlapping enemy cards readable above one another
      for (let step = 0; step < 5; step++) {
        const rect = makeRect(chosenY);
        const blocker = placed.find((r) => overlaps(rect, r));
        if (!blocker) break;
        const upY = blocker.top - m.boxH - 10;
        if (upY >= minTop) {
          chosenY = upY;
        } else {
          break;
        }
      }

      // Second pass: if still overlapping near top bar, try nudging downward clear of blocker
      let rect = makeRect(chosenY);
      const blockerDown = placed.find((r) => overlaps(rect, r));
      if (blockerDown) {
        const downY = blockerDown.bottom + 5;
        if (downY + m.boxH <= maxBottom) {
          const downRect = makeRect(downY);
          if (!placed.some((r) => overlaps(downRect, r))) {
            chosenY = downY;
          }
        }
      }

      m.topY = Math.max(minTop, Math.min(maxBottom - m.boxH, chosenY));
      pd._layout = m;
      placed.push(makeRect(m.topY));
    }
  }

  // Razor-clear word & keychip badge floating above battlefield targets!
  drawTargetPromptBadge(ctx, canvasW, pd) {
    const p = pd.prompt;
    if (!p || !p.keys || p.keys.length === 0) return;

    const m = pd._layout || this.measureTargetPromptBadge(ctx, canvasW, pd);
    if (!m) return;

    const isLocked = pd.isLocked;
    const isBoss = pd.isBossCharging;
    const isPossessing = Boolean(pd.isPossessing);
    const isPossessedMecha = Boolean(pd.isPossessedMecha);
    const keyCount = p.keys.length;
    const { cx, topY, boxW, boxH, padY, headerH, hasHeader, headerText, chipW, chipH, chipGap, keysRowW } = m;
    const bx = cx - boxW / 2;

    ctx.save();

    // Background plate
    ctx.fillStyle = isBoss
      ? 'rgba(69, 10, 10, 0.94)'
      : pd.isCombine
        ? 'rgba(30, 58, 138, 0.95)'
        : pd.isPlayerBaseTarget
          ? 'rgba(6, 78, 59, 0.94)'
          : isPossessing || isPossessedMecha
            ? 'rgba(46, 16, 101, 0.94)'
            : 'rgba(15, 23, 42, 0.92)';
    ctx.strokeStyle = isLocked || pd.isCombine ? '#facc15' : isBoss ? '#ef4444' : isPossessing ? '#c06cff' : pd.tagColor || '#38bdf8';
    ctx.lineWidth = isLocked || pd.isCombine || isBoss || isPossessing ? 3.2 : 2.2;
    this.roundRect(ctx, bx, topY, boxW, boxH, 10);
    ctx.fill();
    ctx.stroke();

    // Pointer caret
    ctx.fillStyle = ctx.strokeStyle;
    ctx.beginPath();
    ctx.moveTo(cx - 5, topY + boxH);
    ctx.lineTo(cx + 5, topY + boxH);
    ctx.lineTo(cx, topY + boxH + 6);
    ctx.closePath();
    ctx.fill();

    // Optional Chinese character / Boss / Possession / Airdrop / Combine header
    if (hasHeader) {
      ctx.textAlign = 'center';
      ctx.fillStyle = isBoss || isPossessing || pd.isAirdrop || pd.isCombine ? '#fde047' : isPossessedMecha ? '#e9d5ff' : '#f8fafc';
      ctx.font = '900 13px "Noto Sans TC", sans-serif';
      ctx.fillText(headerText, cx, topY + 15);
    }

    // Individual key chips
    const rowStartX = cx - keysRowW / 2;
    const rowY = topY + padY + headerH;
    ctx.textAlign = 'center';
    ctx.font = `900 ${isLocked ? 17 : 16}px "Noto Sans TC", sans-serif`;

    for (let i = 0; i < keyCount; i++) {
      const k = p.keys[i];
      const kx = rowStartX + i * (chipW + chipGap);
      const done = i < p.progress;
      const next = i === p.progress;

      ctx.fillStyle = done ? '#22c55e' : next ? '#facc15' : '#334155';
      this.roundRect(ctx, kx, rowY, chipW, chipH, 6);
      ctx.fill();

      ctx.fillStyle = done ? '#ffffff' : next ? '#0f172a' : '#f8fafc';
      ctx.fillText(k.label, kx + chipW / 2, rowY + chipH * 0.72);
    }

    ctx.restore();
  }

  drawProjectile(ctx, x, y, p, time = 0) {
    const r = p.radius || 6;
    const drawer = PROJECTILE_DRAWERS[p.kind] || PROJECTILE_DRAWERS.rocket;
    ctx.save();
    ctx.translate(x, y);
    drawer(ctx, p, r, time);
    ctx.restore();
  }

  drawHpBar(ctx, cx, y, w, h, hp, maxHp, color) {
    const ratio = Math.max(0, Math.min(1, hp / maxHp));
    ctx.fillStyle = 'rgba(15,23,42,0.78)';
    this.roundRect(ctx, cx - w / 2, y, w, h, h / 2);
    ctx.fill();
    ctx.fillStyle = color;
    if (ratio > 0) {
      this.roundRect(ctx, cx - w / 2 + 1, y + 1, Math.max(2, (w - 2) * ratio), h - 2, (h - 2) / 2);
      ctx.fill();
    }
  }

  roundRect(ctx, x, y, w, h, r) {
    roundRect(ctx, x, y, w, h, r);
  }
}
