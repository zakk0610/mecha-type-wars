// v4.1 Multi-Lane PvZ Mecha Typing Battle Engine
// - Progressive PvZ lanes: Stage 1 (3x8) -> Stage 2-3 (4x8) -> Stage 4-5 (5x8)
// - Two-Phase Rhythm: 8s Tactical Prep Phase + Pure-Typing Combat Phase
// - Decoupled Central Typing Deck (Zero Target-Lock Frustration!):
//   Players type from one fixed large prompt dock with next-word preview; rail cannon auto-aims
//   at the highest-threat enemy (or optional manually focused lane) without ever resetting
//   mid-word progress when enemies die, and finishing a word detonates full-lane mecha resonance!
// - Structural Anti-AFK (Zero punitive power outage!) + Per-lane Orbital Sweepers + Shootable/Clickable Airdrops.

import { MECHA_UNITS, BASE_TURRETS, ENEMY_TYPES, YOKAI_GATTAI_RECIPE, AIRDROP_CHIPS, GRID_COLS, TALENT_TREES } from './gameDataPvz.js';
import {
  AIR_CANNON_DODGE_RATES,
  DIFFICULTY_REWARD_MULT,
  ENEMY_BURN_TRUE_SCALE,
  getAccuracyRewardMult,
  getCannonCutinConfig,
} from '../data/gameData.js';
import { generateUniquePrompt, CODE_TO_KEY, recordRecentPromptKey } from '../data/keyboardMap.js';
import { getEvolutionStage, getBaseEvolutionStage } from './storagePvz.js';
import { getDominantTalentBranch } from '../engine/storage.js';
import { sound } from '../engine/audio.js';
import { resolveMechaDefenseDamage } from '../engine/defense.js';
import {
  FORM_UNLOCK_LEVEL,
  getActiveMechaForm,
  resolveEffectiveMechaStats,
} from '../engine/mechaForms.js';

const MAX_PARTICLES = 180;
const MAX_FLOATING_TEXTS = 52;
const RECOMMENDED_CELL_INTERVAL = 0.25;
const EARLY_START_BONUS = 15;
const RECYCLE_REFUND_RATIO = 0.6;
const OVERHEAT_MAX = 100;
const OVERHEAT_MISS_GAIN = 35;
const OVERHEAT_RAPID_GAIN = 50;
const OVERHEAT_RAPID_WINDOW = 0.45;
const OVERHEAT_HIT_COOL = 20;
const OVERHEAT_DECAY_PER_SEC = 25;
const OVERHEAT_LOCK_SEC = 2.0;
const OVERHEAT_MASH_EXTEND = 0.35;
const OVERHEAT_MAX_LOCK_SEC = 3.5;

const isLifePositive = (item) => item.life > 0;
const isOrbActive = (orb) => orb.t < 1;
const isEnemyActive = (e) => e.hp > 0 || e.reviving;
const isProjActive = (p) => p.t < 1;

export function compactInPlace(arr, pred) {
  let write = 0;
  for (let read = 0; read < arr.length; read++) {
    const item = arr[read];
    if (pred(item)) {
      if (write !== read) arr[write] = item;
      write++;
    }
  }
  arr.length = write;
  return arr;
}

export class BattleEngine {
  constructor(stage, save, renderer, callbacks) {
    this.stage = stage;
    this.save = save;
    this.renderer = renderer;
    this.callbacks = callbacks || {};

    this.lanes = stage.lanes || 3;
    this.cols = stage.cols || GRID_COLS;
    this.uidCounter = 1;
    this.running = false;
    this.paused = false;
    this.rafId = null;
    this.lastTime = 0;

    // Pilot stats & talents
    const st = save.statPointsSpent || { atk: 0, def: 0, spd: 0, eco: 0 };
    this.hasTalent = (id) => Array.isArray(save.talents) && save.talents.includes(id);

    this.atkMult = 1 + (st.atk || 0) * 0.06;
    this.defMult = 1 + (st.def || 0) * 0.08;
    this.cdMult = Math.max(0.55, 1 - (st.spd || 0) * 0.04);
    this.ecoMult = 1 + (st.eco || 0) * 0.08;
    this.stunBonus = (st.spd || 0) * 0.35;
    this.resonanceTalentMult = this.hasTalent('a3') ? 1.35 : 1.0;
    this.baseEvoStage = getBaseEvolutionStage(save.level || 1);

    // Grid & Terrain Special Cells
    this.grid = Array.from({ length: this.lanes }, () => Array(this.cols).fill(null));
    this.specialCellMap = new Map();
    for (const sc of stage.specialCells || []) {
      if (sc.lane >= 0 && sc.lane < this.lanes && sc.col >= 0 && sc.col < this.cols) {
        this.specialCellMap.set(`${sc.lane},${sc.col}`, sc);
      }
    }

    // Per-lane Orbital Plasma Sweepers (PvZ Lawnmowers)
    this.sweepers = Array.from({ length: this.lanes }, (_, lane) => ({
      lane,
      state: 'ready', // 'ready' | 'running' | 'used'
      x: -0.35,
    }));
    this.emergencyWaveUsed = false;

    // Rail Command Cannon visual lane tracker
    this.railLane = Math.floor(this.lanes / 2);
    this.railLaneTarget = this.railLane;
    this.railFireFlash = 0;
    this.recentPromptKeys = Array.isArray(this.callbacks.recentPromptKeys)
      ? this.callbacks.recentPromptKeys
      : [];

    // Base Turret (3+ combo charging); null until player buys a base cannon
    this.turretDef = save.selectedTurret
      ? (BASE_TURRETS.find((t) => t.id === save.selectedTurret) || null)
      : null;
    this.turretLv = this.turretDef
      ? Math.max(1, Number(save.turretLevels?.[this.turretDef.id]) || 1)
      : 1;
    this.cannonDmgMult = 1 + (this.turretLv - 1) * 0.12;
    this.cannonChargeMult = 1 + (this.turretLv - 1) * 0.03;
    this.cannonCharge = 0;
    this.cannonDodgeRng = Math.random;
    this.dominantTalentBranch = getDominantTalentBranch(save, TALENT_TREES);
    this.cannonCutin = null;

    // Energy
    const baseStart = stage.startEnergy || 120;
    this.energy = Math.round(baseStart + (this.hasTalent('c3') ? 65 : 0));
    this.maxEnergy = 999;

    // Deck Cards (seed bank)
    const deckIds = Array.isArray(save.deck) && save.deck.length > 0 ? save.deck : ['shield', 'beam'];
    this.cards = deckIds.map((unitId) => {
      const def = MECHA_UNITS.find((u) => u.id === unitId) || MECHA_UNITS[0];
      const lv = save.unitLevels?.[def.id] || 1;
      const cost = def.isAce && this.hasTalent('a2') ? Math.round(def.cost * 0.75) : def.cost;
      const form = getActiveMechaForm(def.id, save.unitForms, lv);
      return {
        def,
        lv,
        evoStage: getEvolutionStage(lv),
        form,
        cost,
        cooldown: 0,
        maxCooldown: def.cooldown * this.cdMult,
      };
    });
    this.selectedCardIdx = 0;
    this.shovelMode = false;
    this.hoverCell = null; // { lane, col } | null
    this.recommendedCell = null;

    // Entities & Combat Juice VFX (all coordinates in grid-col x, lane y)
    this.enemies = [];
    this.projectiles = []; // parabolic missiles, catapult shells, laser bolts
    this.beams = []; // rail beams & resonance lasers
    this.slashes = []; // melee & lane-dash slash arcs
    this.shockwaves = []; // impact rings
    this.chainArcs = []; // raijin row lightning arcs
    this.gattaiAnims = []; // yokai tri-fusion animations
    this.laneFlashes = []; // full-lane resonance glow bands
    this.muzzleFlashes = []; // weapon fire bursts
    this.energyOrbs = []; // golden energy orbs flying from typed hits/kills toward energy bar
    this.particles = [];
    this._particleWriteIdx = 0;
    this.floatingTexts = [];
    this._floatingTextWriteIdx = 0;
    this._recommendedCellDirty = false;
    this._recommendedCellTimer = 0;

    // Shootable Parachute Airdrop
    this.airdrop = null;
    this.nextAirdropAt = 13;

    // Wave & Two-Phase State
    this.skipPrep = Boolean(save?.settings?.skipPrep);
    this.waves = stage.waves || [];
    this.waveIndex = 0;
    this.phase = 'prep'; // 'prep' | 'combat'
    this.prepTimer = this.waves[0]?.prepSec || 8;
    this.waveElapsed = 0;
    this.waveSpawns = [];
    this.waveBossSpawned = false;

    // Stats & Timers
    this.time = 0;
    this.shakeTimer = 0;
    this.shakeIntensity = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.hits = 0;
    this.misses = 0;
    this.kills = 0;
    this.earnedExp = 0;
    this._expFrac = 0;
    this.redOverdriveTimer = 0;
    this.feverTimer = 0;
    this.feverHits = 0;
    this.feverBonusGold = 0;
    this.blindModeEligible = Boolean(save?.settings?.blindMode) && save?.settings?.kbCollapsed !== false;
    this.enlargeHint = false;
    this.pinchActive = false;
    this.missShieldLeft = this.hasTalent('c1') ? 1 : 0;
    this.overheatHeat = 0;
    this.overheatTimer = 0;
    this.overheatMaxTimer = OVERHEAT_LOCK_SEC;
    this.lastMissAt = -99;
    this.lastJamSfxAt = -99;
    this.overheatSmokeAccum = 0;

    // Decoupled Central Typing Deck + Auto/Optional-Lane Aiming (Never locks player to one monster!)
    this.currentPrompt = null;
    this.nextPrompt = null;
    this.focusLane = null; // null = auto-aim highest threat; 0..lanes-1 = manual lane priority
    this.aimTarget = null;
    this._waveLanePreviewsCache = new Map();
    this.waveLanePreviews = this.getWaveLanePreviews(this.waveIndex);

    if (this.skipPrep && this.waves[0]) {
      const wave = this.waves[0];
      this.phase = 'combat';
      this.prepTimer = 0;
      this.waveElapsed = 0;
      this.waveBossSpawned = false;
      this.waveSpawns = (wave.spawns || []).map((sp) => ({ ...sp, spawned: false }));
      this.refreshAimTarget();
      this.syncTargetPrompts();
    }

    this.updateRecommendedCell();
  }

  getSpecialCell(lane, col) {
    return this.specialCellMap.get(`${lane},${col}`) || null;
  }

  getPlacedMechas() {
    const list = [];
    for (let l = 0; l < this.lanes; l++) {
      for (let c = 0; c < this.cols; c++) {
        if (this.grid[l][c]) list.push(this.grid[l][c]);
      }
    }
    return list;
  }

  getLaneMechas(lane) {
    const list = [];
    if (lane < 0 || lane >= this.lanes) return list;
    for (let c = 0; c < this.cols; c++) {
      if (this.grid[lane][c]) list.push(this.grid[lane][c]);
    }
    return list;
  }

  getWaveLanePreviews(wIdx = this.waveIndex) {
    if (this._waveLanePreviewsCache.has(wIdx)) {
      const cached = this._waveLanePreviewsCache.get(wIdx);
      if (wIdx === this.waveIndex) this.waveLanePreviews = cached;
      return cached;
    }
    const wave = this.waves[wIdx];
    const preview = Array.from({ length: this.lanes }, () => []);
    if (wave) {
      const seen = Array.from({ length: this.lanes }, () => new Set());
      for (const sp of wave.spawns || []) {
        const l = Math.max(0, Math.min(this.lanes - 1, sp.lane));
        const def = ENEMY_TYPES[sp.type];
        if (def && !seen[l].has(sp.type)) {
          seen[l].add(sp.type);
          preview[l].push({ type: sp.type, icon: def.icon, isBoss: false });
        }
      }
      if (wave.hasBoss && this.stage.bossType) {
        const bDef = ENEMY_TYPES[this.stage.bossType];
        const bl = Math.max(0, Math.min(this.lanes - 1, wave.bossLane ?? Math.floor(this.lanes / 2)));
        if (bDef) {
          preview[bl].unshift({ type: this.stage.bossType, icon: '👑', isBoss: true });
          if (bDef.spanLanes === 2 && bl + 1 < this.lanes) {
            preview[bl + 1].unshift({ type: this.stage.bossType, icon: '👑', isBoss: true });
          }
        }
      }
    }
    this._waveLanePreviewsCache.set(wIdx, preview);
    if (wIdx === this.waveIndex) this.waveLanePreviews = preview;
    return preview;
  }

  // ============================================================
  // Placement, Shovel Recycle & Smart Recommended Tile
  // ============================================================
  selectCard(idx) {
    if (idx < 0 || idx >= this.cards.length) return;
    this.selectedCardIdx = idx;
    this.shovelMode = false;
    this.updateRecommendedCell();
    this.emitHud();
  }

  cycleCard(dir = 1) {
    if (this.cards.length <= 1) return;
    this.selectedCardIdx = (this.selectedCardIdx + dir + this.cards.length) % this.cards.length;
    this.shovelMode = false;
    this.updateRecommendedCell();
    this.emitHud();
  }

  toggleShovel(force) {
    this.shovelMode = force === undefined ? !this.shovelMode : Boolean(force);
    this.emitHud();
  }

  setHoverCell(cell) {
    this.hoverCell = cell;
  }

  canPlaceAt(lane, col, cardIdx = this.selectedCardIdx) {
    const card = this.cards[cardIdx];
    if (!card) return { ok: false, reason: 'invalid' };
    if (lane < 0 || lane >= this.lanes || col < 0 || col >= this.cols) return { ok: false, reason: 'oob' };
    if (this.grid[lane][col]) return { ok: false, reason: 'occupied' };
    if (card.cooldown > 0) return { ok: false, reason: 'cooldown' };
    if (this.energy < card.cost) return { ok: false, reason: 'energy' };
    if (card.def.isAce && this.getLaneMechas(lane).some((u) => u.def.isAce)) {
      return { ok: false, reason: 'ace_cap' };
    }
    return { ok: true };
  }

  placeMechaAt(lane, col, cardIdx = this.selectedCardIdx) {
    const check = this.canPlaceAt(lane, col, cardIdx);
    if (!check.ok) {
      if (check.reason === 'energy') {
        this.addFloatingText(col + 0.5, lane, '⚡ 能量不夠', '#f87171', 14);
      } else if (check.reason === 'ace_cap') {
        this.addFloatingText(col + 0.5, lane, '這路已有戰皇', '#facc15', 14);
      }
      return false;
    }

    const card = this.cards[cardIdx];
    const def = card.def;
    const lvScale = 1 + (card.lv - 1) * 0.16;
    const special = this.getSpecialCell(lane, col);
    const fortifyMult = special?.type === 'fortify' ? 1.35 : 1.0;
    const shieldTalentMult = def.id === 'shield' && this.hasTalent('b1') ? 1.25 : 1.0;

    const eff = resolveEffectiveMechaStats(def, {
      level: card.lv,
      form: card.form,
      lvStep: 0.16,
      hpMult: this.defMult * fortifyMult * shieldTalentMult,
      atkMult: this.atkMult,
      defMult: this.defMult,
    });
    const maxHp = eff.maxHp;
    const atk = eff.atk;
    const resonancePower = Math.round(
      def.resonancePower * lvScale * this.atkMult * (eff.isBeast ? 1.12 : 1.0) * (special?.type === 'amplify' ? 1.3 : 1.0)
    );

    this.energy -= card.cost;
    card.cooldown = this.phase === 'prep' ? Math.min(0.6, card.maxCooldown * 0.2) : card.maxCooldown;

    const mecha = {
      uid: this.uidCounter++,
      def,
      lv: card.lv,
      evoStage: card.evoStage,
      form: eff.form,
      isBeast: eff.isBeast,
      track: eff.track,
      passiveId: eff.passiveId,
      scarStacks: 0,
      beastSoul: 0,
      beastFrenzyTimer: 0,
      linkHasteTimer: 0,
      aceResonanceTick: 2.5,
      lane,
      col,
      x: col + 0.5,
      hp: maxHp,
      maxHp,
      atk,
      defense: Math.round(eff.def * (special?.type === 'fortify' ? 1.2 : 1.0)),
      guardChance: eff.guardChance,
      resonancePower,
      costPaid: card.cost,
      attackTimer: 0.25,
      attackAnim: 0,
      attackAnimMax: 0.34,
      hitFlash: 0,
      guardTextCd: 0,
      chargeGlow: 0.45,
      deployFlash: 0.45,
      endureTimer: 0,
      endureUsed: false,
      dashAnim: 0, // for saber lane-dash visual
      dashX: col + 0.5,
      specialType: special?.type || null,
      burnTimer: 0,
      burnDps: 0,
      burnTick: 0,
      freezeTimer: 0,
      defBreakTimer: 0,
      shockTimer: 0,
      statusTextCd: 0,
    };

    this.grid[lane][col] = mecha;
    sound.summon(def.isAce);
    this.spawnParticles(mecha.x, lane, def.color, def.isAce ? 20 : 12);
    this.shockwaves.push({
      x: mecha.x,
      lane,
      radius: 10,
      maxRadius: def.isAce ? 76 : 52,
      color: def.accent,
      life: 0.3,
      maxLife: 0.3,
    });

    // Saber deploy-burst 3x3 slash on landing!
    if (def.id === 'saber' && this.phase === 'combat') {
      this.triggerSaberDeployBurst(mecha);
    }

    this.updateRecommendedCell();
    this.emitHud();
    return true;
  }

  triggerSaberDeployBurst(mecha) {
    sound.slash();
    this.slashes.push({ x: mecha.x + 0.35, lane: mecha.lane, color: '#ef4444', accent: '#67e8f9', life: 0.28, maxLife: 0.28, scale: 1.5 });
    const burstDmg = Math.round(mecha.resonancePower * 0.9 * this.resonanceTalentMult);
    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      if (this.enemyCoversLane(e, mecha.lane, 1) && Math.abs(e.x - mecha.x) <= 1.85) {
        this.damageEnemyDirect(e, burstDmg, '#67e8f9', { breakArmor: true, kbCols: 0.55 });
        if (mecha.lv >= 10) {
          e.stunTimer = Math.max(e.stunTimer, 2.0);
        }
      }
    }
    if (mecha.passiveId === 'assault_link' && (mecha.lv || 1) >= FORM_UNLOCK_LEVEL) {
      for (const mate of this.getPlacedMechas()) {
        if (Math.abs(mate.lane - mecha.lane) <= 1 && Math.abs(mate.col - mecha.col) <= 2) {
          mate.linkHasteTimer = Math.max(mate.linkHasteTimer || 0, 3.5);
        }
      }
    }
    this.addFloatingText(mecha.x, mecha.lane - 0.3, '⚔️ 登場橫掃！', '#67e8f9', 15);
  }

  recycleMechaAt(lane, col) {
    if (lane < 0 || lane >= this.lanes || col < 0 || col >= this.cols) return false;
    const unit = this.grid[lane][col];
    if (!unit) return false;
    const refund = Math.round((unit.costPaid || unit.def.cost) * RECYCLE_REFUND_RATIO);
    this.energy = Math.min(this.maxEnergy, this.energy + refund);
    this.grid[lane][col] = null;
    this.shovelMode = false;
    sound.keyHit(2);
    this.spawnParticles(col + 0.5, lane, '#facc15', 10);
    this.addFloatingText(col + 0.5, lane, `+${refund}⚡`, '#fde047', 15);
    this.updateRecommendedCell();
    this.emitHud();
    return true;
  }

  setFocusLane(lane, showFeedback = true) {
    if (lane === null || lane === undefined) {
      if (this.focusLane !== null) {
        this.focusLane = null;
        this.refreshAimTarget();
        this.emitHud();
      }
      return;
    }
    const clamped = Math.max(0, Math.min(this.lanes - 1, lane));
    this.focusLane = clamped;
    this.railLaneTarget = clamped;
    this.refreshAimTarget();
    if (showFeedback) {
      this.addFloatingText(1.1, clamped - 0.25, `🎯 瞄準第${clamped + 1}路`, '#67e8f9', 14);
    }
    this.emitHud();
  }

  cycleFocusLane(dir = 1) {
    if (this.lanes <= 1) return;
    if (this.focusLane === null) {
      const cur = this.aimTarget && this.aimTarget.hp > 0 ? this.aimTarget : this.refreshAimTarget();
      const base = cur ? cur.lane : Math.floor(this.lanes / 2);
      this.setFocusLane((base + dir + this.lanes) % this.lanes);
    } else {
      this.setFocusLane((this.focusLane + dir + this.lanes) % this.lanes);
    }
  }

  tryClickAirdrop(gx, gy) {
    if (!this.running || !this.airdrop) return false;
    const ad = this.airdrop;
    const ay = ad.lane + 0.5 + ad.yOffset;
    if (Math.abs(gx - ad.x) <= 0.85 && Math.abs(gy - ay) <= 0.85) {
      this.claimAirdrop(ad);
      this.emitHud();
      return true;
    }
    return false;
  }

  handleGridClick(lane, col) {
    if (!this.running) return false;
    if (lane < 0 || lane >= this.lanes || col < 0 || col >= this.cols) return false;
    if (this.shovelMode) {
      return this.recycleMechaAt(lane, col);
    }
    if (this.grid[lane][col]) {
      // Clicking an occupied tile during combat toggles optional lane focus for rail cannon
      if (this.phase === 'combat') {
        if (this.focusLane === lane) {
          this.setFocusLane(null);
        } else {
          this.setFocusLane(lane);
        }
        return true;
      }
      return false;
    }
    const check = this.canPlaceAt(lane, col, this.selectedCardIdx);
    if (!check.ok && this.phase === 'combat') {
      const hasEnemyInLane = this.enemies.some((e) => e.hp > 0 && this.enemyCoversLane(e, lane, 0));
      if (hasEnemyInLane) {
        this.setFocusLane(this.focusLane === lane ? null : lane);
        return true;
      }
    }
    return this.placeMechaAt(lane, col, this.selectedCardIdx);
  }

  updateRecommendedCell() {
    this._recommendedCellDirty = false;
    this._recommendedCellTimer = 0;
    const card = this.cards[this.selectedCardIdx];
    if (!card) {
      this.recommendedCell = null;
      return;
    }

    const isFront = card.def.gridRole === 'wall' || card.def.gridRole === 'striker';
    const prefCols = isFront ? [4, 3, 5, 2, 1, 0, 6, 7] : [1, 2, 0, 3, 4, 5, 6, 7];

    // Rank lanes by urgency (active enemy proximity or incoming wave threats, preferring lighter-defended lanes)
    const previews = this.getWaveLanePreviews(this.waveIndex);
    const laneScores = [];
    for (let l = 0; l < this.lanes; l++) {
      const allies = this.getLaneMechas(l);
      let score = 0;
      for (const e of this.enemies) {
        if (e.hp > 0 && this.enemyCoversLane(e, l, 0)) {
          score += 30 + (this.cols - e.x) * 6;
        }
      }
      score += previews[l].length * 14;
      if (previews[l].some((p) => p.isBoss)) score += 25;
      score -= allies.length * 16;
      if (isFront && allies.some((u) => u.def.gridRole === 'wall')) score -= 18;
      if (!isFront && allies.some((u) => u.def.gridRole === 'shooter' || u.def.gridRole === 'bomber')) score -= 10;
      if (this.sweepers[l].state === 'used') score += 20;
      laneScores.push({ lane: l, score });
    }
    laneScores.sort((a, b) => b.score - a.score);

    for (const { lane } of laneScores) {
      if (card.def.isAce && this.getLaneMechas(lane).some((u) => u.def.isAce)) continue;
      // Prefer special matching cell in this lane first
      for (const col of prefCols) {
        if (this.grid[lane][col]) continue;
        const sc = this.getSpecialCell(lane, col);
        if (sc && ((isFront && sc.type === 'fortify') || (!isFront && sc.type === 'amplify'))) {
          this.recommendedCell = { lane, col };
          return;
        }
      }
      for (const col of prefCols) {
        if (!this.grid[lane][col]) {
          this.recommendedCell = { lane, col };
          return;
        }
      }
    }
    this.recommendedCell = null;
  }

  autoPlaceRecommended() {
    this.updateRecommendedCell();
    if (!this.recommendedCell) return false;
    // If selected card is unaffordable or cooling, pick first affordable ready card during prep
    let idx = this.selectedCardIdx;
    const cur = this.cards[idx];
    if (!cur || cur.cooldown > 0 || this.energy < cur.cost) {
      const alt = this.cards.findIndex((c) => c.cooldown <= 0 && this.energy >= c.cost);
      if (alt >= 0) {
        idx = alt;
        this.selectedCardIdx = alt;
        this.updateRecommendedCell();
      }
    }
    if (!this.recommendedCell) return false;
    return this.placeMechaAt(this.recommendedCell.lane, this.recommendedCell.col, idx);
  }

  // ============================================================
  // Wave & Phase Management (Two-Phase Prep <-> Combat)
  // ============================================================
  startWaveNow(skippedByPlayer = false) {
    if (this.phase !== 'prep') return false;
    const wave = this.waves[this.waveIndex];
    if (!wave) return false;

    if (skippedByPlayer && this.prepTimer > 2.0) {
      const bonus = Math.round(EARLY_START_BONUS * this.ecoMult);
      this.energy = Math.min(this.maxEnergy, this.energy + bonus);
      this.addFloatingText(this.cols * 0.5, 0.2, `🚀 搶先 +${bonus}⚡`, '#fde047', 16);
    }

    this.phase = 'combat';
    this.prepTimer = 0;
    this.waveElapsed = 0;
    this.waveBossSpawned = false;
    this.waveSpawns = (wave.spawns || []).map((sp) => ({ ...sp, spawned: false }));

    // Talent b3: heal all placed mechas 30% on wave start
    if (this.hasTalent('b3')) {
      for (const m of this.getPlacedMechas()) {
        const heal = Math.round(m.maxHp * 0.3);
        m.hp = Math.min(m.maxHp, m.hp + heal);
        this.spawnParticles(m.x, m.lane, '#4ade80', 6);
      }
    }

    sound.startStageBgm(this.stage, this.isPinchActive() ? 'pinch' : 'battle');
    this.addFloatingText(this.cols * 0.5, this.lanes * 0.45, `⚔️ 第${this.waveIndex + 1}波！`, '#fde047', 20);
    this.refreshAimTarget();
    this.syncTargetPrompts();
    this.emitHud();
    return true;
  }

  setSkipPrep(enabled) {
    this.skipPrep = Boolean(enabled);
    if (this.save?.settings) {
      this.save.settings.skipPrep = this.skipPrep;
    }
    if (this.skipPrep && this.phase === 'prep') {
      if (!this.startWaveNow(false)) {
        this.emitHud();
      }
    } else {
      this.emitHud();
    }
  }

  enterPrepPhase(nextWaveIdx) {
    this.waveIndex = nextWaveIdx;
    this.waveLanePreviews = this.getWaveLanePreviews(nextWaveIdx);
    this.phase = 'prep';
    this.prepTimer = this.skipPrep ? 0 : (this.waves[nextWaveIdx]?.prepSec || 8);
    this.currentPrompt = null;
    this.nextPrompt = null;
    this.focusLane = null;
    this.aimTarget = null;
    this.airdrop = null;
    this.overheatHeat = 0;
    this.overheatTimer = 0;
    this.overheatMaxTimer = OVERHEAT_LOCK_SEC;
    // Reset card cooldowns cleanly for smooth tactical prep
    for (const c of this.cards) {
      c.cooldown = 0;
    }
    this.updateRecommendedCell();
    if (this.skipPrep) {
      this.startWaveNow(false);
      return;
    }
    sound.setBgmMode('lobby');
    this.emitHud();
  }

  // ============================================================
  // Decoupled Central Typing Deck & Smart Threat Auto-Aiming
  // ============================================================
  getEnemyThreatScore(e) {
    // Lower score = higher priority target
    let score = e.x;
    if (e.isBoss && e.charging) score -= 20;
    else if (e.isBoss) score -= 1.2;
    if (this.sweepers[e.lane]?.state === 'used' && e.x < 5.0) {
      score -= 1.5; // Rescue exposed lane first!
    }
    return score;
  }

  selectAimTarget({ clearEmptyFocus = true } = {}) {
    const focusLane = this.focusLane;
    let bestFocus = null;
    let bestFocusScore = Infinity;
    let bestGlobal = null;
    let bestGlobalScore = Infinity;

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.hp <= 0) continue;
      const score = this.getEnemyThreatScore(e);
      if (score < bestGlobalScore) {
        bestGlobalScore = score;
        bestGlobal = e;
      }
      if (focusLane !== null && this.enemyCoversLane(e, focusLane, 0)) {
        if (score < bestFocusScore) {
          bestFocusScore = score;
          bestFocus = e;
        }
      }
    }

    if (focusLane !== null) {
      if (bestFocus) return bestFocus;
      // Focused lane cleared -> automatically resume global highest-threat auto-aim!
      if (clearEmptyFocus && bestGlobal !== null) {
        this.focusLane = null;
      }
    }
    return bestGlobal;
  }

  refreshAimTarget() {
    this.aimTarget = this.phase === 'combat' ? this.selectAimTarget({ clearEmptyFocus: true }) : null;
    return this.aimTarget;
  }

  getAimTarget() {
    const target = this.selectAimTarget({ clearEmptyFocus: true });
    this.aimTarget = target;
    return target;
  }

  drawNextPrompt(excludeFirstCode = null) {
    const { lang, difficulty, typingZone } = this.save.settings;
    const used = new Set();
    if (excludeFirstCode) used.add(excludeFirstCode);

    const aim = this.aimTarget && this.aimTarget.hp > 0 ? this.aimTarget : null;
    const isBossFocus = Boolean(aim?.isBoss && aim.charging);
    const weight = aim ? (aim.isBoss ? 3 : aim.def.weight || 1) : 1;
    const prompt = generateUniquePrompt(lang, difficulty, weight, used, isBossFocus, {
      keyStats: this.save.keyStats,
      zone: typingZone || 'all',
      stageTier: Math.max(1, Number(this.stage?.id) || 1),
      stageTheme: this.stage?.theme || '',
      recentKeys: this.recentPromptKeys,
    });
    recordRecentPromptKey(this.recentPromptKeys, prompt);
    return prompt;
  }

  syncTargetPrompts() {
    if (this.phase !== 'combat') return;
    if (!this.currentPrompt) {
      this.currentPrompt = this.drawNextPrompt(null);
    }
    if (!this.nextPrompt) {
      const firstCode = this.currentPrompt?.keys?.[0]?.code || null;
      this.nextPrompt = this.drawNextPrompt(firstCode);
    }
    // Keep rail cannon tracking the current aim target smoothly
    const aim = this.aimTarget && this.aimTarget.hp > 0 ? this.aimTarget : null;
    if (aim) {
      this.railLaneTarget = this.focusLane !== null ? this.focusLane : aim.lane;
    }
  }

  // ============================================================
  // Lifecycle
  // ============================================================
  start() {
    this.running = true;
    this.lastTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
    sound.unlockAudio();
    sound.setBgmCombo(0);
    sound.startStageBgm(this.stage, this.phase === 'prep' ? 'lobby' : 'battle');
    if (this.phase === 'combat') {
      this.addFloatingText(this.cols * 0.5, this.lanes * 0.45, `⚔️ 第${this.waveIndex + 1}波！`, '#fde047', 20);
      this.syncTargetPrompts();
    }
    this.emitHud();
    if (typeof requestAnimationFrame !== 'undefined') {
      const loop = (now) => {
        if (!this.running) return;
        this.rafId = requestAnimationFrame(loop);
        const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
        this.lastTime = now;
        if (!this.paused) {
          this.update(dt);
        }
        if (this.renderer && this.running) {
          this.renderer.render(this);
        }
      };
      this.rafId = requestAnimationFrame(loop);
    }
  }

  stop() {
    this.running = false;
    this.cannonCutin = null;
    this.gattaiAnims = [];
    if (this.rafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  isPinchActive() {
    const bossAlive = this.enemies.some((e) => e.isBoss && e.hp > 0);
    const lostSweeper = this.sweepers.some((sw) => sw.state === 'used');
    const nearBase = this.enemies.some((e) => e.hp > 0 && e.x < 1.2);
    return bossAlive || lostSweeper || nearBase;
  }

  // ============================================================
  // Simulation Step (dt in seconds)
  // ============================================================
  update(dt) {
    if (!this.running) return;
    if (this.cannonCutin) {
      this.cannonCutin.timer = Math.max(0, this.cannonCutin.timer - dt);
      if (this.cannonCutin.timer <= 0) {
        const completed = this.cannonCutin;
        this.cannonCutin = null;
        this.executeBaseCannonImpact(completed);
      }
      return;
    }
    this.time += dt;

    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    if (this.redOverdriveTimer > 0) this.redOverdriveTimer = Math.max(0, this.redOverdriveTimer - dt);
    if (this.feverTimer > 0) this.feverTimer = Math.max(0, this.feverTimer - dt);
    if (this.railFireFlash > 0) this.railFireFlash = Math.max(0, this.railFireFlash - dt);
    if (this.overheatTimer > 0) {
      this.overheatTimer = Math.max(0, this.overheatTimer - dt);
      this.overheatSmokeAccum += dt;
      if (this.overheatSmokeAccum >= 0.18) {
        this.overheatSmokeAccum = 0;
        this.spawnParticles(-0.18, this.railLane, '#cbd5e1', 2);
      }
      if (this.overheatTimer === 0) {
        this.overheatHeat = 0;
        this.overheatMaxTimer = OVERHEAT_LOCK_SEC;
        this.emitHud();
      }
    } else if (this.overheatHeat > 0) {
      this.overheatHeat = Math.max(0, this.overheatHeat - OVERHEAT_DECAY_PER_SEC * dt);
    }

    // Smoothly slide left Rail Command Cannon toward active lane
    const railDiff = this.railLaneTarget - this.railLane;
    this.railLane += railDiff * Math.min(1, dt * 14);

    // Card cooldowns
    for (const c of this.cards) {
      if (c.cooldown > 0) c.cooldown = Math.max(0, c.cooldown - dt);
    }

    // Update VFX even during prep
    this.updateVfx(dt);

    // Phase 1: Tactical Prep Countdown
    if (this.phase === 'prep') {
      this.prepTimer -= dt;
      if (this.prepTimer <= 0) {
        this.startWaveNow(false);
      } else {
        this.emitHud();
      }
      return;
    }

    // Phase 2: Combat
    this.waveElapsed += dt;
    this.updateWaveSpawns();
    this.updateAirdrop(dt);
    this.updateMechas(dt);
    this.updateEnemies(dt);
    this.updateSweepers(dt);
    this.updateProjectiles(dt);

    // Cleanup dead enemies in-place (keep reviving bone piles on battlefield)
    const prevEnemyCount = this.enemies.length;
    compactInPlace(this.enemies, isEnemyActive);
    if (this.enemies.length !== prevEnemyCount) {
      this._recommendedCellDirty = true;
    }

    // Compute aimTarget once per frame for prompts, HUD & renderer
    this.refreshAimTarget();

    // Sync target prompts
    this.syncTargetPrompts();

    // Throttled recommended-cell refresh (immediate when dirty, otherwise every 0.25s)
    this._recommendedCellTimer += dt;
    if (this._recommendedCellDirty || this._recommendedCellTimer >= RECOMMENDED_CELL_INTERVAL) {
      this.updateRecommendedCell();
    }

    // Dynamic Pinch BGM
    const nextPinch = this.isPinchActive();
    if (nextPinch !== this.pinchActive) {
      this.pinchActive = nextPinch;
      sound.setBgmMode(nextPinch ? 'pinch' : 'battle');
    }

    // Check Wave Clear / Stage Victory
    const allSpawned = this.waveSpawns.every((sp) => sp.spawned);
    const wave = this.waves[this.waveIndex];
    const bossDone = !wave?.hasBoss || this.waveBossSpawned;
    if (allSpawned && bossDone && this.enemies.length === 0) {
      if (this.waveIndex + 1 < this.waves.length) {
        const reward = Math.round((wave.clearEnergy || 95) * this.ecoMult);
        this.energy = Math.min(this.maxEnergy, this.energy + reward);
        sound.airdrop();
        this.addFloatingText(
          this.cols * 0.5,
          this.lanes * 0.45,
          `✨ 守住 +${reward}⚡`,
          '#4ade80',
          19
        );
        this.enterPrepPhase(this.waveIndex + 1);
        return;
      }
      this.finishBattle(true);
      return;
    }

    this.emitHud();
  }

  updateWaveSpawns() {
    const wave = this.waves[this.waveIndex];
    if (!wave) return;

    for (const sp of this.waveSpawns) {
      if (!sp.spawned && this.waveElapsed >= sp.delay) {
        sp.spawned = true;
        this.spawnEnemy(sp.type, sp.lane, false);
      }
    }

    if (wave.hasBoss && !this.waveBossSpawned && this.waveElapsed >= 5.5) {
      this.waveBossSpawned = true;
      const bLane = wave.bossLane ?? Math.floor(this.lanes / 2);
      this.spawnEnemy(this.stage.bossType || 'boss', bLane, true);
    }
  }

  spawnEnemy(typeId, lane, isBoss = false) {
    const def = ENEMY_TYPES[typeId] || ENEMY_TYPES.cube;
    const clampedLane = Math.max(0, Math.min(this.lanes - 1, lane));
    const spanLanes = isBoss && def.spanLanes === 2 && clampedLane + 1 < this.lanes ? 2 : 1;
    const stageScale = this.stage.enemyStatScale || 1.0;

    // Gentle speed scaling by difficulty so 6yo starter feels fair & 12yo word feels exciting
    const diff = this.save.settings?.difficulty || 'starter';
    const diffSpeedMult = diff === 'starter' ? 0.84 : diff === 'word' ? 1.08 : 1.0;

    const bossHpMult = isBoss ? (def.isBoss ? 1.0 : 2.35) : 1.0;
    const bossAtkMult = isBoss ? (def.isBoss ? 1.0 : 1.35) : 1.0;

    const maxHp = Math.round(def.hp * stageScale * bossHpMult);
    const atk = Math.round(def.atk * (1 + (stageScale - 1) * 0.6) * bossAtkMult);

    const enemy = {
      uid: this.uidCounter++,
      def,
      lane: clampedLane,
      spanLanes,
      x: this.cols + 0.35,
      hp: maxHp,
      maxHp,
      atk,
      speedCols: def.speedCols * diffSpeedMult,
      flying: Boolean(def.flying),
      armored: Boolean(def.armored || isBoss),
      leaper: Boolean(def.leaper && !isBoss),
      jumped: false,
      jumpAnim: 0,
      jumpStartX: 0,
      jumpEndX: 0,
      laneHopped: false,
      catapult: Boolean(def.catapult),
      stopCol: def.stopCol || 6.75,
      isBoss: Boolean(isBoss),
      scaleBoost: isBoss ? this.stage.bossScaleBoost || 1.25 : 1.0,
      attackTimer: 0.4,
      attackAnim: 0,
      attackAnimMax: 0.34,
      hitFlash: 0,
      slowTimer: 0,
      stunTimer: 0,
      freezeTimer: 0,
      burnTimer: 0,
      burnDps: 0,
      burnTick: 0,
      immuneFreeze: Boolean(def.immuneFreeze),
      immuneBurn: Boolean(def.immuneBurn),
      immuneSlow: Boolean(def.immuneSlow),
      immuneKnockback: Boolean(def.immuneKnockback),
      immuneTextCd: 0,
      lastCannonDodged: false,
      burnFromCannon: false,
      reviveOnce: Boolean(def.reviveOnce),
      reviveDelay: def.reviveDelay || 3.0,
      reviveHpRatio: def.reviveHpRatio || 0.6,
      revived: false,
      reviving: false,
      reviveTimer: 0,
      reviveMaxTimer: 0,
      chewTime: 0,
      kbAnim: 0,
      // Structural anti-AFK & mark detonation states
      armorBrokenTimer: 0,
      aimMark: 0, // from Pulse Ranger (+25% typing/resonance dmg)
      burnMark: 0, // from Flame Bomber (detonates 3x3 on typing finisher)
      chainMark: 0, // from Silver Wing (chains across lanes on typing finisher)
      // Japanese Yokai skills & tri-fusion state
      isYokai: Boolean(def.isYokai),
      isGattai: Boolean(def.isGattai),
      pctHpDmg: def.pctHpDmg || 0,
      burnDuration: def.burnDuration || 0,
      inflictBurnDps: def.burnDps || 0,
      defBreakDuration: def.defBreakDuration || 0,
      freezeDuration: def.freezeDuration || 0,
      chainRowMax: def.chainRowMax || 0,
      shockDuration: def.shockDuration || 0,
      blinkStepCols: def.blinkStepCols || 0,
      blinkCooldown: def.blinkCooldown || 0,
      blinkCd: def.blinkStepCols ? 0.5 : 0,
      rangedCols: def.rangedCols || 0,
      gattaiGroup: def.gattaiGroup || null,
      merging: false,
      mergeAnimId: null,
      // Boss charge QTE
      charging: false,
      chargeTimer: 7.5,
      chargeRemaining: 0,
      prompt: null,
    };

    this.enemies.push(enemy);
    this._recommendedCellDirty = true;
    if (this.phase === 'combat') {
      this.refreshAimTarget();
    }
    if (isBoss) {
      sound.bossSpawn();
      this.shakeTimer = 0.45;
      this.shakeIntensity = 9;
      this.addFloatingText(this.cols - 1.2, clampedLane, '⚠️ 魔王來襲！', '#facc15', 20);
      this.syncTargetPrompts();
    }
    return enemy;
  }

  enemyCoversLane(enemy, lane, radius = 0) {
    const start = enemy.lane;
    const end = enemy.lane + (enemy.spanLanes || 1) - 1;
    return lane >= start - radius && lane <= end + radius;
  }

  // ============================================================
  // Ally Mecha Normal AI (Loyal Control, Blocking & Marking)
  // ============================================================
  updateMechas(dt) {
    const overdriveAtkSpeed = this.redOverdriveTimer > 0 ? 1.25 : 1.0;

    for (let l = 0; l < this.lanes; l++) {
      for (let c = 0; c < this.cols; c++) {
        const m = this.grid[l][c];
        if (!m) continue;

        if (m.hitFlash > 0) m.hitFlash = Math.max(0, m.hitFlash - dt);
        if (m.guardTextCd > 0) m.guardTextCd = Math.max(0, m.guardTextCd - dt);
        if (m.statusTextCd > 0) m.statusTextCd = Math.max(0, m.statusTextCd - dt);
        if (m.chargeGlow > 0) m.chargeGlow = Math.max(0, m.chargeGlow - dt);
        if (m.deployFlash > 0) m.deployFlash = Math.max(0, m.deployFlash - dt);
        if (m.attackAnim > 0) m.attackAnim = Math.max(0, m.attackAnim - dt);
        if (m.dashAnim > 0) m.dashAnim = Math.max(0, m.dashAnim - dt);
        if (m.defBreakTimer > 0) m.defBreakTimer = Math.max(0, m.defBreakTimer - dt);
        if (m.shockTimer > 0) m.shockTimer = Math.max(0, m.shockTimer - dt);
        if (m.beastFrenzyTimer > 0) m.beastFrenzyTimer = Math.max(0, m.beastFrenzyTimer - dt);
        if (m.linkHasteTimer > 0) m.linkHasteTimer = Math.max(0, m.linkHasteTimer - dt);
        if (this.hits > 0 && m.passiveId === 'sovereign_resonance' && (m.lv || 1) >= FORM_UNLOCK_LEVEL) {
          m.aceResonanceTick = (m.aceResonanceTick || 3) - dt;
          if (m.aceResonanceTick <= 0) {
            m.aceResonanceTick = 3.0;
            for (const mate of this.getPlacedMechas()) {
              if (
                mate.hp > 0 &&
                mate.hp < mate.maxHp &&
                mate.isBeast &&
                Math.abs(mate.lane - m.lane) <= 1 &&
                Math.abs(mate.col - m.col) <= 2
              ) {
                const heal = Math.max(3, Math.round(mate.maxHp * 0.03));
                mate.hp = Math.min(mate.maxHp, mate.hp + heal);
              }
            }
          }
        }
        if (m.burnTimer > 0 && m.hp > 0) {
          m.burnTimer = Math.max(0, m.burnTimer - dt);
          m.burnTick = (m.burnTick || 0.5) - dt;
          if (m.burnTick <= 0) {
            m.burnTick += 0.5;
            const burnTickDmg = Math.max(2, Math.round((m.burnDps || 12) * 0.5 * ENEMY_BURN_TRUE_SCALE));
            this.damageMecha(m, burnTickDmg, null, 0.5, { ignoreDefense: true });
            this.spawnParticles(m.x, m.lane, '#f25c19', 3);
            if (!this.grid[l][c]) continue;
          }
        }
        if (m.endureTimer > 0) {
          m.endureTimer = Math.max(0, m.endureTimer - dt);
          if (m.endureTimer <= 0 && m.hp <= 1) {
            this.destroyMecha(m);
            continue;
          }
        }
        if (m.freezeTimer > 0) {
          m.freezeTimer = Math.max(0, m.freezeTimer - dt);
          continue;
        }

        // Cross-adjacent Ace aura (+25% speed, +35% at Lv.5), form passives & Raijin Shock slowdown (0.55x)
        const auraMult = this.getAceAuraBonus(l, c);
        const shockMult = m.shockTimer > 0 ? 0.55 : 1.0;
        const formSpeedMult = (m.beastFrenzyTimer > 0 ? 1.25 : 1.0) * (m.linkHasteTimer > 0 ? 1.18 : 1.0);
        m.attackTimer -= dt * overdriveAtkSpeed * auraMult * formSpeedMult * shockMult;
        if (m.attackTimer > 0) continue;

        const target = this.findMechaTarget(m);
        if (!target) continue;

        m.attackTimer = m.def.attackInterval;
        m.attackAnim = 0.34;
        m.attackAnimMax = 0.34;
        this.performMechaPassiveAction(m, target);
      }
    }
  }

  getAceAuraBonus(lane, col) {
    const dirs = [
      [0, -1],
      [0, 1],
      [-1, 0],
      [1, 0],
    ];
    let best = 1.0;
    for (const [dl, dc] of dirs) {
      const nl = lane + dl;
      const nc = col + dc;
      if (nl < 0 || nl >= this.lanes || nc < 0 || nc >= this.cols) continue;
      const ally = this.grid[nl][nc];
      if (ally?.def.isAce) {
        best = Math.max(best, ally.lv >= 5 ? 1.35 : 1.25);
      }
    }
    return best;
  }

  findMechaTarget(m) {
    const isCrossLane = m.def.id === 'funnel' || m.def.isAce;
    let best = null;
    let bestDist = Infinity;

    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      if (e.flying && !m.def.antiAir) continue;
      const inLane = isCrossLane
        ? this.enemyCoversLane(e, m.lane, m.def.id === 'funnel' ? 4 : 1)
        : this.enemyCoversLane(e, m.lane, 0);
      if (!inLane) continue;

      const dx = e.x - m.x;
      if (dx < -0.55 || dx > m.def.rangeCols) continue;
      // Funnel prioritizes flying threats first
      const prio = m.def.id === 'funnel' && e.flying ? dx - 3 : dx;
      if (prio < bestDist) {
        bestDist = prio;
        best = e;
      }
    }
    return best;
  }

  playCombatSfx(kind) {
    if (!this._sfxLastAt) this._sfxLastAt = {};
    const last = this._sfxLastAt[kind];
    if (last !== undefined && this.time - last < 0.07) return;
    this._sfxLastAt[kind] = this.time;
    if (kind === 'shield') sound.shieldHit();
    else if (kind === 'slash') sound.slash();
    else if (kind === 'laser') sound.laser();
    else if (kind === 'explosion') sound.explosion();
  }

  performMechaPassiveAction(m, target) {
    // Passive attacks ALWAYS block/slow/mark & fire big visible projectiles while respecting anti-AFK floor!
    const id = m.def.id;
    m.attackAnim = 0.34;
    m.attackAnimMax = 0.34;
    let formAtkMult = m.beastFrenzyTimer > 0 ? 1.3 : 1.0;
    if (m.passiveId === 'scar_retaliation' && (m.scarStacks || 0) > 0) {
      formAtkMult += m.scarStacks * 0.18;
      m.scarStacks = 0;
      this.addFloatingText(m.x, m.lane - 0.3, '🔥 反噬！', '#fb923c', 14);
    }
    if (m.passiveId === 'predator_instinct' && target.maxHp > 0 && target.hp / target.maxHp < 0.6) {
      formAtkMult += 0.25;
      if (this.hits > 0) {
        const heal = Math.max(2, Math.round(m.maxHp * 0.04));
        m.hp = Math.min(m.maxHp, m.hp + heal);
      }
    }
    if (m.passiveId === 'wild_pressure') {
      target.wildPressureTimer = Math.max(target.wildPressureTimer || 0, 3.0);
    }
    const effAtk = Math.max(1, Math.round(m.atk * formAtkMult));
    if (id === 'shield') {
      this.playCombatSfx('shield');
      const isBeast = m.form === 'beast';
      this.muzzleFlashes.push({ x: m.x + 0.42, lane: m.lane, color: isBeast ? '#ff9f1c' : '#0284c7', accent: '#ff9f1c', radius: 22, life: 0.2, maxLife: 0.2 });
      this.slashes.push({ kind: isBeast ? 'horn_gore' : 'shield_bash', x: m.x + 0.48, lane: m.lane, color: '#0284c7', accent: '#ff9f1c', life: 0.28, maxLife: 0.28, scale: isBeast ? 1.35 : 1.25 });
      this.applyPassiveChip(target, effAtk);
      if (m.lv >= 10) {
        target.slowTimer = Math.max(target.slowTimer, 1.0);
      }
    } else if (id === 'beam') {
      this.playCombatSfx('laser');
      const isBeast = m.form === 'beast';
      this.muzzleFlashes.push({ x: m.x + 0.38, lane: m.lane, color: '#4ade80', accent: '#fef08a', radius: 18, life: 0.18, maxLife: 0.18 });
      const dist = Math.max(0.5, target.x - m.x);
      this.projectiles.push({
        kind: isBeast ? 'raptor_dart' : 'plasma_bolt',
        fromX: m.x + 0.35,
        fromLane: m.lane,
        toX: target.x,
        toLane: target.lane,
        t: 0,
        duration: Math.max(0.22, Math.min(0.48, dist * 0.085)),
        arc: isBeast ? 0.12 : 0,
        color: '#22c55e',
        accent: '#bef264',
        dmg: m.lv >= 5 ? Math.round(effAtk * 1.5) : effAtk,
        twin: m.lv >= 5,
        passive: true,
        targetUid: target.uid,
        applyAim: true,
      });
    } else if (id === 'missile') {
      const isHumanoid = m.form === 'humanoid';
      this.muzzleFlashes.push({ x: m.x + 0.28, lane: m.lane, color: isHumanoid ? '#38bdf8' : '#f97316', accent: '#ff4d1a', radius: 22, life: 0.22, maxLife: 0.22 });
      this.projectiles.push({
        kind: isHumanoid ? 'buster_missile' : 'missile',
        fromX: m.x + 0.25,
        fromLane: m.lane,
        toX: target.x,
        toLane: target.lane,
        t: 0,
        duration: 0.46,
        arc: isHumanoid ? 0.56 : 0.72,
        color: '#f97316',
        accent: '#ff4d1a',
        dmg: effAtk,
        passive: true,
        applyBurn: true,
      });
    } else if (id === 'saber') {
      this.playCombatSfx('slash');
      this.muzzleFlashes.push({ x: m.x + 0.48, lane: m.lane, color: '#ef4444', accent: '#67e8f9', radius: 22, life: 0.22, maxLife: 0.22 });
      this.slashes.push({ kind: 'cross_slash', x: m.x + 0.62, lane: m.lane, color: '#67e8f9', accent: '#ef4444', life: 0.28, maxLife: 0.28, scale: 1.55 });
      for (const e of this.enemies) {
        if (e.hp > 0 && !e.flying && this.enemyCoversLane(e, m.lane, 0) && e.x >= m.x - 0.3 && e.x <= m.x + m.def.rangeCols) {
          this.applyPassiveChip(e, effAtk);
          e.aimMark = Math.max(e.aimMark, 4.5);
        }
      }
    } else if (id === 'funnel') {
      this.playCombatSfx('laser');
      const isBeast = m.form === 'beast';
      this.muzzleFlashes.push({ x: m.x + 0.3, lane: m.lane, color: isBeast ? '#fde047' : '#c026d3', accent: '#f472b6', radius: 20, life: 0.22, maxLife: 0.22 });
      const targets = [target];
      if (m.lv >= 5) {
        const second = this.enemies.find((e) => e.hp > 0 && e.uid !== target.uid && e.x < this.cols);
        if (second) targets.push(second);
      }
      for (const t of targets) {
        const dist = Math.hypot(t.x - m.x, t.lane - m.lane);
        this.projectiles.push({
          kind: isBeast ? 'astral_plume' : 'funnel_orb',
          fromX: m.x + 0.25,
          fromLane: m.lane,
          toX: t.x,
          toLane: t.lane,
          t: 0,
          duration: Math.max(0.2, Math.min(0.42, dist * 0.08)),
          arc: isBeast ? 0.18 : 0.24,
          color: '#c026d3',
          accent: '#f472b6',
          dmg: effAtk,
          slowEffect: m.def.slowEffect,
          passive: true,
          targetUid: t.uid,
          applyChain: true,
        });
      }
    } else if (id === 'ace') {
      this.playCombatSfx('laser');
      this.muzzleFlashes.push({ x: m.x + 0.38, lane: m.lane, color: '#f59e0b', accent: '#fef08a', radius: 26, life: 0.24, maxLife: 0.24 });
      const dist = Math.hypot(target.x - m.x, target.lane - m.lane);
      this.projectiles.push({
        kind: 'star_blast',
        fromX: m.x + 0.35,
        fromLane: m.lane,
        toX: target.x,
        toLane: target.lane,
        t: 0,
        duration: Math.max(0.2, Math.min(0.38, dist * 0.07)),
        arc: 0.12,
        color: '#f59e0b',
        accent: '#fef08a',
        dmg: effAtk,
        passive: true,
        targetUid: target.uid,
        applyBurn: true,
        applyAim: true,
      });
    }
  }

  // Structural Anti-AFK passive damage: softens enemies & applies marks, NEVER solo-kills unassisted enemies!
  applyPassiveChip(enemy, rawDmg) {
    if (!enemy || enemy.hp <= 0) return;
    const ratio = enemy.armorBrokenTimer > 0 ? 0.55 : enemy.armored ? 0.14 : 0.26;
    const dmg = Math.max(1, Math.round(rawDmg * ratio));
    const minHpFloor = enemy.armorBrokenTimer > 0 ? 1 : Math.ceil(enemy.maxHp * (enemy.armored ? 0.45 : 0.18));
    if (enemy.hp > minHpFloor) {
      enemy.hp = Math.max(minHpFloor, enemy.hp - dmg);
      enemy.hitFlash = 0.08;
    }
  }

  // ============================================================
  // Enemy Movement, Leaper Vault, UFO Lane Hop, Catapult, Boss QTE
  // ============================================================
  updateEnemies(dt) {
    for (const e of this.enemies) {
      if (e.reviving) {
        if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
        e.reviveTimer = Math.max(0, e.reviveTimer - dt);
        if (e.reviveTimer <= 0) {
          e.reviving = false;
          e.revived = true;
          e.hp = Math.max(1, Math.round(e.maxHp * (e.reviveHpRatio || 0.6)));
          e.attackTimer = 0.5;
          e.hitFlash = 0.24;
          sound.bossSpawn();
          this.shockwaves.push({ x: e.x, lane: e.lane, radius: 10, maxRadius: 68, color: '#14c98e', life: 0.34, maxLife: 0.34 });
          this.spawnParticles(e.x, e.lane, '#e4e0d5', 10);
          this.spawnParticles(e.x, e.lane, '#14c98e', 8);
          this.addFloatingText(e.x, e.lane - 0.3, '💀 骸骨復活！', '#14c98e', 17);
        }
        continue;
      }

      if (e.hp <= 0) continue;

      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
      if (e.attackAnim > 0) e.attackAnim = Math.max(0, e.attackAnim - dt);
      if (e.kbAnim > 0) e.kbAnim = Math.max(0, e.kbAnim - dt);
      if (e.slowTimer > 0) e.slowTimer = Math.max(0, e.slowTimer - dt);
      if (e.freezeTimer > 0) e.freezeTimer = Math.max(0, e.freezeTimer - dt);
      if (e.immuneTextCd > 0) e.immuneTextCd = Math.max(0, e.immuneTextCd - dt);
      if (e.armorBrokenTimer > 0) e.armorBrokenTimer = Math.max(0, e.armorBrokenTimer - dt);
      if (e.aimMark > 0) e.aimMark = Math.max(0, e.aimMark - dt);
      if (e.burnMark > 0) e.burnMark = Math.max(0, e.burnMark - dt);
      if (e.chainMark > 0) e.chainMark = Math.max(0, e.chainMark - dt);
      if (e.wildPressureTimer > 0) e.wildPressureTimer = Math.max(0, e.wildPressureTimer - dt);
      if (e.burnTimer > 0 && e.hp > 0) {
        e.burnTimer = Math.max(0, e.burnTimer - dt);
        e.burnTick = (e.burnTick || 0.5) - dt;
        if (e.burnTick <= 0) {
          e.burnTick += 0.5;
          const tickDmg = Math.max(1, Math.round((e.burnDps || 12) * 0.5));
          this.damageEnemyDirect(e, tickDmg, '#fb923c', { showDmg: true, fromCannon: Boolean(e.burnFromCannon) });
          this.spawnParticles(e.x, e.lane, '#fb923c', 2);
          if (e.hp <= 0) continue;
        }
        if (e.burnTimer <= 0) e.burnFromCannon = false;
      }

      if (e.stunTimer > 0) {
        e.stunTimer = Math.max(0, e.stunTimer - dt);
        continue;
      }

      if (e.merging) {
        continue;
      }

      // Leap / Blink-Step animation in progress!
      if (e.jumpAnim > 0) {
        e.jumpAnim = Math.max(0, e.jumpAnim - dt);
        const dur = e.jumpDuration || 0.45;
        const p = 1 - e.jumpAnim / dur;
        e.x = e.jumpStartX + (e.jumpEndX - e.jumpStartX) * p;
        continue;
      }

      if (e.blinkCd > 0) e.blinkCd = Math.max(0, e.blinkCd - dt);

      // Boss Shield Charge QTE
      if (e.isBoss && e.x <= this.cols - 0.8) {
        if (!e.charging) {
          e.chargeTimer -= dt;
          if (e.chargeTimer <= 0) {
            e.charging = true;
            e.chargeRemaining = 6.2;
          }
        } else {
          e.chargeRemaining -= dt;
          if (e.chargeRemaining <= 0) {
            e.charging = false;
            e.chargeTimer = 9.0;
            this.triggerBossShockwave(e);
          }
        }
      }

      const moveMult = e.slowTimer > 0 ? 0.52 : 1.0;

      // UFO mid-board lane hop into a more lightly defended adjacent lane
      if (e.def.laneHop && !e.laneHopped && e.x <= 5.0 && this.lanes > 1) {
        e.laneHopped = true;
        const candidates = [];
        if (e.lane > 0) candidates.push(e.lane - 1);
        if (e.lane < this.lanes - 1) candidates.push(e.lane + 1);
        candidates.sort((a, b) => this.getLaneMechas(a).length - this.getLaneMechas(b).length);
        if (candidates.length > 0 && this.getLaneMechas(candidates[0]).length <= this.getLaneMechas(e.lane).length) {
          e.lane = candidates[0];
          this.addFloatingText(e.x, e.lane - 0.25, '🐝 換路空襲！', '#34d399', 14);
          this.spawnParticles(e.x, e.lane, '#34d399', 8);
        }
      }

      // Catapult Artillery stops at right edge & lobs mortar shells at leftmost backline mecha
      if (e.catapult && e.x <= e.stopCol) {
        const backTarget = this.findLeftmostMechaInLane(e.lane);
        if (backTarget) {
          e.chewTime += dt;
          e.attackTimer -= dt * moveMult;
          if (e.attackTimer <= 0) {
            e.attackTimer = e.def.attackInterval;
            e.attackAnim = 0.28;
            const shellRamp = 1 + Math.min(3.5, e.chewTime * 0.22);
            this.projectiles.push({
              kind: 'enemy_shell',
              fromX: e.x - 0.2,
              fromLane: e.lane,
              toX: backTarget.x,
              toLane: backTarget.lane,
              t: 0,
              duration: 0.55,
              arc: 0.85,
              color: '#556b43',
              accent: '#fde047',
              dmg: Math.round(e.atk * shellRamp),
              armorPierce: e.def?.armorPierce || 0,
              attacker: e,
              targetUid: backTarget.uid,
            });
          }
          continue;
        }
        e.chewTime = 0;
        // No mecha in lane -> march forward toward base!
      }

      // Ranged Yokai attacks (Raijin row-lightning, Yukionna freeze, Chochin burn, Kitsune AoE def-break)
      if (e.rangedCols > 0 && e.x <= this.cols - 0.05) {
        const row = this.grid[e.lane];
        let lead = null;
        if (row) {
          for (let c = this.cols - 1; c >= 0; c--) {
            const m = row[c];
            if (m && m.x <= e.x + 0.15 && e.x - m.x <= e.rangedCols) {
              lead = m;
              break;
            }
          }
        }
        if (lead) {
          e.attackTimer -= dt * moveMult;
          if (e.attackTimer <= 0) {
            e.attackTimer = e.def.attackInterval;
            e.attackAnim = 0.28;
            if (e.def.id === 'raijin') {
              // ⚡ 電一排: Chain lightning across ALL mechas in the same lane!
              const maxTargets = e.chainRowMax || 8;
              const allInLane = [];
              for (let c = this.cols - 1; c >= 0 && allInLane.length < maxTargets; c--) {
                const m = row[c];
                if (m && m.x <= e.x + 0.2) allInLane.push(m);
              }
              sound.laser();
              this.shockwaves.push({ x: e.x, lane: e.lane, radius: 6, maxRadius: 48, color: '#f5d936', life: 0.24, maxLife: 0.24 });
              let prevX = e.x - 0.15;
              allInLane.forEach((m, idx) => {
                this.chainArcs.push({
                  x1: prevX,
                  lane1: e.lane,
                  x2: m.x,
                  lane2: m.lane,
                  color: '#f5d936',
                  life: 0.32,
                  maxLife: 0.32,
                });
                const falloff = Math.max(0.5, 1 - idx * 0.12);
                this.damageMecha(m, Math.max(6, Math.round(e.atk * falloff)), e);
                if (this.grid[m.lane]?.[m.col]?.uid === m.uid) {
                  m.shockTimer = Math.max(m.shockTimer || 0, e.shockDuration || 2.2);
                }
                this.spawnParticles(m.x, m.lane, '#f5d936', 5);
                prevX = m.x;
              });
              this.addFloatingText(lead.x, lead.lane - 0.32, '⚡ 電一排！', '#f5d936', 15);
            } else {
              const projKind =
                e.def.id === 'yukionna' ? 'frost_fan' : e.def.id === 'kitsune' ? 'kitsune_orb' : 'ghost_fire';
              this.projectiles.push({
                kind: projKind,
                fromX: e.x - 0.2,
                fromLane: e.lane,
                toX: lead.x,
                toLane: lead.lane,
                t: 0,
                duration: 0.36,
                arc: projKind === 'kitsune_orb' ? 0.55 : 0.2,
                color: e.def.color,
                accent: e.def.accent,
                dmg: e.atk,
                burnDuration: e.burnDuration || 0,
                burnDps: e.inflictBurnDps || 0,
                freezeDuration: e.freezeDuration || 0,
                defBreakDuration: e.defBreakDuration || 0,
                aoeCols: e.def.id === 'kitsune' ? 1.2 : 0,
                targetUid: lead.uid,
              });
            }
          }
          continue;
        }
      }

      // Check frontline ally blocker (flying UFO glides straight over ground mechas!)
      const blocker = e.flying ? null : this.findBlockerForEnemy(e);
      if (blocker) {
        // Yokai Blink-Step (閃身步): hops cleanly past 1 mecha cell to strike backline!
        if (e.blinkStepCols > 0 && e.blinkCd <= 0 && blocker.col > 0) {
          e.blinkCd = e.blinkCooldown || 5.8;
          sound.slash();
          e.jumpDuration = 0.34;
          e.jumpAnim = 0.34;
          e.jumpStartX = e.x;
          e.jumpEndX = Math.max(0.18, blocker.x - e.blinkStepCols);
          this.shockwaves.push({ x: e.x, lane: e.lane, radius: 6, maxRadius: 36, color: e.def.accent, life: 0.2, maxLife: 0.2 });
          this.addFloatingText(e.x, e.lane - 0.3, '💨 閃身步！', e.def.accent || '#fbbf24', 14);
          continue;
        }

        // Pole-Vaulter Runner vaults over first mecha unless blocked by Lv.5+ Iron Shield!
        if (e.leaper && !e.jumped) {
          e.jumped = true;
          if (blocker.def.id === 'shield' && blocker.lv >= 5) {
            sound.shieldHit();
            this.addFloatingText(blocker.x, blocker.lane - 0.3, '🛡️ 攔截！', '#38bdf8', 15);
            this.shockwaves.push({ x: blocker.x, lane: blocker.lane, radius: 8, maxRadius: 48, color: '#38bdf8', life: 0.24, maxLife: 0.24 });
          } else {
            sound.knockback();
            e.jumpDuration = 0.45;
            e.jumpAnim = 0.45;
            e.jumpStartX = e.x;
            e.jumpEndX = Math.max(0.15, blocker.x - 1.05);
            this.addFloatingText(e.x, e.lane - 0.3, '🐆 跳越！', '#9f5bff', 14);
            continue;
          }
        }

        // Bite/chew the blocker (ramps up if ignored AFK so shields cannot stall forever!)
        e.chewTime += dt;
        e.attackTimer -= dt * moveMult;
        if (e.attackTimer <= 0) {
          e.attackTimer = e.def.attackInterval;
          e.attackAnim = 0.22;
          const chewRamp = 1 + Math.min(3.5, e.chewTime * 0.22);
          const dmg = Math.round(e.atk * chewRamp);
          this.damageMecha(blocker, dmg, e);
          if (e.isYokai) {
            this.applyYokaiDebuffsToMecha(blocker, e);
          }
        }
      } else {
        e.chewTime = 0;
        e.x -= e.speedCols * moveMult * dt;

        // Check Left Base Breach!
        if (e.x <= -0.15) {
          this.handleLaneBreach(e);
          if (!this.running) return;
        }
      }
    }

    // Check & advance Yokai Tri-Fusion (百鬼合體) animations!
    this.checkYokaiGattai();
    this.updateYokaiGattai(dt);
  }

  applyYokaiDebuffsToMecha(mecha, src) {
    if (!mecha || !src || !this.grid[mecha.lane]?.[mecha.col] || this.grid[mecha.lane][mecha.col].uid !== mecha.uid) {
      return;
    }
    const stageScale = this.stage.enemyStatScale || 1.0;

    if ((src.pctHpDmg || 0) > 0) {
      const pctRaw = Math.max(6, Math.round(mecha.maxHp * src.pctHpDmg));
      const res = this.damageMecha(mecha, pctRaw, null, 0.5, { ignoreDefense: true });
      if (res && res.hpDmg > 0) {
        this.addFloatingText(mecha.x, mecha.lane - 0.36, `💢 -${Math.round(src.pctHpDmg * 100)}%`, '#e879f9', 14);
      }
      if (!this.grid[mecha.lane]?.[mecha.col] || this.grid[mecha.lane][mecha.col].uid !== mecha.uid) return;
    }

    if ((src.burnDuration || 0) > 0) {
      const baseDps = src.inflictBurnDps || src.burnDps || 12;
      mecha.burnTimer = Math.max(mecha.burnTimer || 0, src.burnDuration);
      mecha.burnDps = Math.max(mecha.burnDps || 0, Math.round(baseDps * (1 + (stageScale - 1) * 0.4)));
      mecha.burnTick = Math.min(mecha.burnTick || 0.5, 0.5);
      this.spawnParticles(mecha.x, mecha.lane, '#f25c19', 6);
      if ((mecha.statusTextCd || 0) <= 0) {
        mecha.statusTextCd = 0.9;
        this.addFloatingText(mecha.x, mecha.lane - 0.32, '🔥 燃燒！', '#fb923c', 14);
      }
    }

    if ((src.defBreakDuration || 0) > 0) {
      mecha.defBreakTimer = Math.max(mecha.defBreakTimer || 0, src.defBreakDuration);
      this.shockwaves.push({ x: mecha.x, lane: mecha.lane, radius: 6, maxRadius: 38, color: '#ff5ca8', life: 0.24, maxLife: 0.24 });
      if ((mecha.statusTextCd || 0) <= 0) {
        mecha.statusTextCd = 0.9;
        this.addFloatingText(mecha.x, mecha.lane - 0.34, '💔 防禦失效', '#f472b6', 14);
      }
    }

    if ((src.freezeDuration || 0) > 0) {
      mecha.freezeTimer = Math.max(mecha.freezeTimer || 0, src.freezeDuration);
      this.spawnParticles(mecha.x, mecha.lane, '#7cd4fd', 7);
      if ((mecha.statusTextCd || 0) <= 0) {
        mecha.statusTextCd = 0.9;
        this.addFloatingText(mecha.x, mecha.lane - 0.32, '❄️ 冰凍！', '#7cd4fd', 14);
      }
    }
  }

  checkYokaiGattai() {
    if (this.gattaiAnims.length > 0) return;
    const recipe = YOKAI_GATTAI_RECIPE;
    if (!recipe || !Array.isArray(recipe.members) || recipe.members.length < 2) return;
    const picked = [];
    for (const typeId of recipe.members) {
      const cand = this.enemies.find(
        (e) => e.hp > 0 && !e.merging && !e.isBoss && e.def.id === typeId && e.x <= this.cols + 0.1
      );
      if (!cand) return;
      picked.push(cand);
    }
    const anchor = picked.find((m) => m.def.id === 'oni') || picked[picked.length - 1];
    const targetLane = anchor.lane;
    const targetX = Math.max(1.2, Math.min(this.cols - 0.6, anchor.x));
    const animId = this.uidCounter++;
    const startPositions = {};
    for (const m of picked) {
      m.merging = true;
      m.mergeAnimId = animId;
      startPositions[m.uid] = { x: m.x, lane: m.lane };
    }
    this.gattaiAnims.push({
      id: animId,
      recipe,
      memberUids: picked.map((m) => m.uid),
      startPositions,
      targetX,
      targetLane,
      elapsed: 0,
      duration: recipe.duration || 1.15,
    });
    sound.bossSpawn();
    this.shockwaves.push({ x: targetX, lane: targetLane, radius: 10, maxRadius: 72, color: '#d4af37', life: 0.36, maxLife: 0.36 });
    this.addFloatingText(targetX, targetLane - 0.42, '✨ 百鬼合體！', '#d4af37', 18);
  }

  updateYokaiGattai(dt) {
    if (this.gattaiAnims.length === 0) return;
    const remaining = [];
    for (const anim of this.gattaiAnims) {
      const liveMembers = anim.memberUids
        .map((uid) => this.enemies.find((e) => e.uid === uid && e.hp > 0))
        .filter(Boolean);
      if (liveMembers.length < anim.memberUids.length) {
        for (const m of liveMembers) {
          m.merging = false;
          m.mergeAnimId = null;
        }
        this.shockwaves.push({ x: anim.targetX, lane: anim.targetLane, radius: 8, maxRadius: 56, color: '#38bdf8', life: 0.28, maxLife: 0.28 });
        this.addFloatingText(anim.targetX, anim.targetLane - 0.36, '💥 合體打斷！', '#38bdf8', 16);
        continue;
      }

      anim.elapsed += dt;
      const p = Math.min(1, anim.elapsed / anim.duration);
      const ease = p * p * (3 - 2 * p);
      for (const m of liveMembers) {
        const sp = anim.startPositions[m.uid];
        if (sp) {
          m.x = sp.x + (anim.targetX - sp.x) * ease;
          m.lane = Math.round(sp.lane + (anim.targetLane - sp.lane) * ease);
        }
      }

      if (anim.elapsed >= anim.duration) {
        const sumHp = liveMembers.reduce((s, m) => s + m.hp, 0);
        const memberSet = new Set(anim.memberUids);
        compactInPlace(this.enemies, (e) => !memberSet.has(e.uid));
        const gattai = this.spawnEnemy(anim.recipe.resultType || 'yokai_gattai', anim.targetLane, false);
        if (gattai) {
          const stageScale = this.stage.enemyStatScale || 1.0;
          const boostedHp = Math.max(
            Math.round((anim.recipe.minHp || 780) * stageScale),
            Math.round(sumHp * (anim.recipe.hpMult || 1.45))
          );
          gattai.x = anim.targetX;
          gattai.hp = boostedHp;
          gattai.maxHp = boostedHp;
          gattai.mergedFrom = [...anim.recipe.members];
        }
        sound.explosion();
        this.shakeTimer = 0.32;
        this.shakeIntensity = 8;
        this.shockwaves.push({ x: anim.targetX, lane: anim.targetLane, radius: 12, maxRadius: 96, color: '#d4af37', life: 0.38, maxLife: 0.38 });
        this.spawnParticles(anim.targetX, anim.targetLane, '#d4af37', 18);
        this.addFloatingText(anim.targetX, anim.targetLane - 0.45, '👺 百鬼合體大將！', '#fde047', 19);
        this.syncTargetPrompts();
      } else {
        remaining.push(anim);
      }
    }
    this.gattaiAnims = remaining;
  }

  findLeftmostMechaInLane(lane) {
    for (let c = 0; c < this.cols; c++) {
      if (this.grid[lane][c]) return this.grid[lane][c];
    }
    return null;
  }

  findBlockerForEnemy(enemy) {
    const col = Math.floor(enemy.x - 0.12);
    if (col < 0 || col >= this.cols) return null;
    for (let dl = 0; dl < (enemy.spanLanes || 1); dl++) {
      const l = enemy.lane + dl;
      if (l >= 0 && l < this.lanes) {
        const u = this.grid[l][col];
        if (u && Math.abs(enemy.x - u.x) <= 0.65) {
          return u;
        }
      }
    }
    return null;
  }

  damageMecha(mecha, dmg, attacker = null, guardRoll = Math.random(), opts = {}) {
    if (!mecha) return null;
    const ignoreDefense = Boolean(opts?.ignoreDefense);
    let bonusGuard = 0;
    if (!ignoreDefense && !mecha.isBeast && this.hits > 0) {
      const hasAceResonance = this.getPlacedMechas().some(
        (u) => u.hp > 0 && u.passiveId === 'sovereign_resonance' && (u.lv || 1) >= FORM_UNLOCK_LEVEL
      );
      if (hasAceResonance) bonusGuard = 0.08;
    }
    const res = resolveMechaDefenseDamage({
      rawDmg: dmg,
      defense: mecha.defense || 0,
      guardChance: Math.min(0.95, (mecha.guardChance ?? 0.5) + bonusGuard),
      pctReduce: 0,
      shieldHp: 0,
      armorPierce: attacker?.def?.armorPierce ?? attacker?.armorPierce ?? 0,
      defDisabled: (mecha.defBreakTimer || 0) > 0,
      ignoreDefense,
      roll: guardRoll,
    });
    mecha.hp -= res.hpDmg;
    if (!ignoreDefense) {
      mecha.lastGuardSuccess = res.guardSuccess;
    }
    mecha.hitFlash = 0.16;

    if (!ignoreDefense && mecha.hp > 0 && this.hits > 0) {
      if (res.guardSuccess) {
        if (mecha.passiveId === 'tactical_cover' || mecha.passiveId === 'armor_regroup') {
          mecha.attackTimer = Math.max(0, (mecha.attackTimer || 0) * 0.65);
          mecha.chargeGlow = Math.min(1, (mecha.chargeGlow || 0) + 0.35);
        } else if (mecha.passiveId === 'precision_counter' || mecha.passiveId === 'aerial_lock') {
          mecha.attackTimer = Math.max(0, (mecha.attackTimer || 0) * 0.55);
        } else if (mecha.passiveId === 'blast_bulwark') {
          mecha.hp = Math.min(mecha.maxHp, mecha.hp + Math.max(2, Math.round(mecha.maxHp * 0.04)));
          mecha.attackTimer = Math.max(0, (mecha.attackTimer || 0) * 0.65);
        }
      } else {
        if (mecha.passiveId === 'scar_retaliation') {
          mecha.scarStacks = Math.min(5, (mecha.scarStacks || 0) + 1);
        } else if (mecha.isBeast && mecha.track === 'native_beast' && (mecha.lv || 1) >= FORM_UNLOCK_LEVEL && (mecha.beastFrenzyTimer || 0) <= 0) {
          mecha.beastSoul = Math.min(100, (mecha.beastSoul || 0) + 25);
          if (mecha.beastSoul >= 100) {
            mecha.beastSoul = 0;
            mecha.beastFrenzyTimer = 6.0;
            mecha.hp = Math.min(mecha.maxHp, mecha.hp + Math.max(4, Math.round(mecha.maxHp * 0.12)));
            this.addFloatingText(mecha.x, mecha.lane - 0.35, '🔥 獸魂狂化！', '#fb923c', 14);
          }
        }
      }
    }

    if (!ignoreDefense) {
      sound.shieldHit();
      this.spawnParticles(mecha.x, mecha.lane, res.guardSuccess ? '#38bdf8' : '#f87171', 5);

      if ((mecha.guardTextCd || 0) <= 0) {
        if (!res.guardSuccess && (mecha.defense || 0) > 0) {
          mecha.guardTextCd = 0.75;
          this.addFloatingText(mecha.x, mecha.lane - 0.28, '💢 破防', '#fb923c', 13);
        } else if (res.guardSuccess && dmg - res.hpDmg >= 4) {
          mecha.guardTextCd = 0.95;
          this.addFloatingText(mecha.x, mecha.lane - 0.28, '🛡️ 格擋', '#38bdf8', 13);
        }
      }

      // Lv.10 Iron Shield melee reflect
      if (mecha.def.id === 'shield' && mecha.lv >= 10 && attacker && attacker.hp > 0) {
        this.applyPassiveChip(attacker, Math.round(dmg * 0.25));
      }
    }

    if (mecha.hp <= 0) {
      // Talent b1: Iron Shield endures 1.5s once before falling
      if (mecha.def.id === 'shield' && this.hasTalent('b1') && !mecha.endureUsed) {
        mecha.endureUsed = true;
        mecha.endureTimer = 1.5;
        mecha.hp = 1;
        this.addFloatingText(mecha.x, mecha.lane - 0.25, '🛡️ 撐住了！', '#38bdf8', 15);
        return res;
      }
      this.destroyMecha(mecha);
    }
    return res;
  }

  destroyMecha(mecha) {
    if (this.grid[mecha.lane]?.[mecha.col]?.uid === mecha.uid) {
      this.grid[mecha.lane][mecha.col] = null;
    }
    sound.explosion();
    this.spawnParticles(mecha.x, mecha.lane, mecha.def.color, 16);
    this.addFloatingText(mecha.x, mecha.lane, '💔 機甲倒了', '#f87171', 15);
    this.updateRecommendedCell();
  }

  triggerBossShockwave(boss) {
    sound.explosion();
    this.shakeTimer = 0.45;
    this.shakeIntensity = 10;
    this.addFloatingText(boss.x, boss.lane, '💥 魔王震波！', '#f43f5e', 20);
    for (let dl = 0; dl < (boss.spanLanes || 1); dl++) {
      const l = boss.lane + dl;
      this.shockwaves.push({ x: boss.x - 0.5, lane: l, radius: 14, maxRadius: 120, color: '#f43f5e', life: 0.4, maxLife: 0.4 });
      for (const m of this.getLaneMechas(l)) {
        if (Math.abs(boss.x - m.x) <= 3.2) {
          this.damageMecha(m, Math.round(boss.atk * 1.35));
        }
      }
    }
  }

  // ============================================================
  // Per-Lane Orbital Plasma Sweepers (PvZ Lawnmowers)
  // ============================================================
  handleLaneBreach(enemy) {
    const lane = enemy.lane;
    const sw = this.sweepers[lane];
    if (sw && sw.state === 'ready') {
      sw.state = 'running';
      sw.x = -0.3;
      sound.cannon('knockback');
      this.shakeTimer = 0.35;
      this.shakeIntensity = 8;
      this.addFloatingText(1.0, lane, '🛞 清道輪出動！', '#38bdf8', 18);

      // Talent b2: First sweeper triggers an all-lane knockback rescue wave
      if (this.hasTalent('b2') && !this.emergencyWaveUsed) {
        this.emergencyWaveUsed = true;
        for (const other of this.enemies) {
          if (other.hp > 0) {
            other.x = Math.min(this.cols - 0.2, other.x + 1.5);
            other.stunTimer = Math.max(other.stunTimer, 1.5);
          }
        }
        this.addFloatingText(this.cols * 0.5, 0.3, '⚡ 緊急震波！', '#38bdf8', 18);
      }
      return;
    }

    if (sw && sw.state === 'running') {
      // Currently sweeping this lane — enemy will be hit by sweeper
      enemy.x = Math.max(0.05, enemy.x);
      return;
    }

    // Sweeper already used on this lane -> Defeat!
    this.finishBattle(false);
  }

  updateSweepers(dt) {
    for (const sw of this.sweepers) {
      if (sw.state !== 'running') continue;
      sw.x += 9.5 * dt;
      this.spawnParticles(sw.x - 0.2, sw.lane, '#38bdf8', 2);

      for (const e of this.enemies) {
        if (e.hp <= 0 || !this.enemyCoversLane(e, sw.lane, 0)) continue;
        if (Math.abs(e.x - sw.x) <= 0.75) {
          if (e.isBoss) {
            const bossDmg = Math.round(e.maxHp * 0.22);
            e.hp = Math.max(1, e.hp - bossDmg);
            e.x = Math.min(this.cols - 0.4, e.x + 2.6);
            e.stunTimer = Math.max(e.stunTimer, 2.0);
            e.hitFlash = 0.25;
            this.addFloatingText(e.x, e.lane, `-${bossDmg}`, '#38bdf8', 18);
          } else {
            e.hp = 0;
            this.kills++;
            this.spawnParticles(e.x, e.lane, e.def.accent, 14);
          }
        }
      }

      if (sw.x >= this.cols + 0.6) {
        sw.state = 'used';
        this._recommendedCellDirty = true;
      }
    }
  }

  // ============================================================
  // Projectiles & VFX
  // ============================================================
  updateProjectiles(dt) {
    for (const p of this.projectiles) {
      p.t += dt / p.duration;
      // Leave visible smoke/spark trails for flying rockets & blasts
      if ((p.kind === 'missile' || p.kind === 'buster_missile' || p.kind === 'star_blast') && p.t < 1 && Math.random() < 0.65) {
        const cx = p.fromX + (p.toX - p.fromX) * p.t;
        const cl = p.fromLane + (p.toLane - p.fromLane) * p.t;
        this.spawnParticles(cx, cl, p.accent || '#fde047', 1);
      }

      if (p.t >= 1) {
        if (p.kind === 'missile' || p.kind === 'buster_missile') {
          this.playCombatSfx('explosion');
          this.shockwaves.push({
            x: p.toX,
            lane: p.toLane,
            radius: 12,
            maxRadius: p.passive ? 64 : 96,
            color: p.kind === 'buster_missile' ? '#38bdf8' : '#ff4d1a',
            life: 0.32,
            maxLife: 0.32,
          });
          this.spawnParticles(p.toX, p.toLane, '#f97316', p.passive ? 12 : 20);
          for (const e of this.enemies) {
            if (e.hp > 0) {
              if (this.enemyCoversLane(e, p.toLane, 1) && Math.abs(e.x - p.toX) <= 1.55) {
                if (p.passive) {
                  this.applyPassiveChip(e, p.dmg);
                  if (p.applyBurn) e.burnMark = Math.max(e.burnMark, 6.5);
                } else {
                  this.damageEnemyDirect(e, p.dmg, '#ff4d1a', { breakArmor: true, kbCols: p.kbCols || 0.4 });
                }
              }
            }
          }
        } else if (
          p.kind === 'plasma_bolt' ||
          p.kind === 'raptor_dart' ||
          p.kind === 'funnel_orb' ||
          p.kind === 'astral_plume' ||
          p.kind === 'star_blast'
        ) {
          const hit =
            this.enemies.find((e) => e.hp > 0 && e.uid === p.targetUid) ||
            this.enemies.find((e) => e.hp > 0 && this.enemyCoversLane(e, p.toLane, 0) && Math.abs(e.x - p.toX) <= 1.2);
          if (hit) {
            this.applyPassiveChip(hit, p.dmg);
            if (p.applyAim) hit.aimMark = Math.max(hit.aimMark, 5.5);
            if (p.applyBurn) hit.burnMark = Math.max(hit.burnMark, 6.0);
            if (p.applyChain) hit.chainMark = Math.max(hit.chainMark, 6.0);
            if (p.slowEffect) this.applyEnemySlow(hit, p.slowEffect);
          }
          this.spawnParticles(p.toX, p.toLane, p.accent || p.color, p.kind === 'star_blast' ? 12 : 7);
          if (p.kind === 'star_blast') {
            this.playCombatSfx('explosion');
            this.shockwaves.push({ x: p.toX, lane: p.toLane, radius: 10, maxRadius: 56, color: '#facc15', life: 0.25, maxLife: 0.25 });
          }
        } else if (p.kind === 'enemy_shell') {
          this.playCombatSfx('explosion');
          const victim = this.getPlacedMechas().find((m) => m.uid === p.targetUid);
          if (victim) {
            const attackerRef = p.attacker || (p.armorPierce ? { def: { armorPierce: p.armorPierce } } : null);
            this.damageMecha(victim, p.dmg, attackerRef);
          }
          this.shockwaves.push({ x: p.toX, lane: p.toLane, radius: 8, maxRadius: 46, color: '#fde047', life: 0.24, maxLife: 0.24 });
          this.spawnParticles(p.toX, p.toLane, '#fde047', 12);
        } else if (p.kind === 'frost_fan' || p.kind === 'ghost_fire' || p.kind === 'kitsune_orb') {
          const hitMechas = p.aoeCols > 0
            ? this.getLaneMechas(p.toLane).filter((m) => Math.abs(m.x - p.toX) <= p.aoeCols)
            : this.getPlacedMechas().filter((m) => m.uid === p.targetUid);
          for (const victim of hitMechas) {
            this.damageMecha(victim, p.dmg);
            this.applyYokaiDebuffsToMecha(victim, p);
          }
          this.shockwaves.push({ x: p.toX, lane: p.toLane, radius: 6, maxRadius: p.aoeCols > 0 ? 54 : 36, color: p.accent || p.color, life: 0.24, maxLife: 0.24 });
          this.spawnParticles(p.toX, p.toLane, p.accent || p.color, 8);
        }
      }
    }
    compactInPlace(this.projectiles, isProjActive);
  }

  updateAirdrop(dt) {
    if (!this.airdrop && this.time >= this.nextAirdropAt && this.enemies.length > 0) {
      const chipPool = this.turretDef ? AIRDROP_CHIPS : AIRDROP_CHIPS.filter((c) => c.id !== 'cannon');
      const chip = chipPool[Math.floor(Math.random() * chipPool.length)];
      const lane = Math.floor(Math.random() * this.lanes);
      this.airdrop = {
        uid: this.uidCounter++,
        x: 2.8 + Math.random() * 2.8,
        lane,
        yOffset: -1.1,
        targetOffset: 0,
        sway: 0,
        life: 16,
        chip,
      };
      this.nextAirdropAt = this.time + 20;
      sound.airdrop();
    }

    if (this.airdrop) {
      this.airdrop.sway += dt * 3.0;
      if (this.airdrop.yOffset < this.airdrop.targetOffset) {
        this.airdrop.yOffset = Math.min(this.airdrop.targetOffset, this.airdrop.yOffset + dt * 0.45);
      }
      this.airdrop.life -= dt;
      if (this.airdrop.life <= 0) {
        this.airdrop = null;
      }
    }
  }

  updateVfx(dt) {
    for (let i = 0; i < this.beams.length; i++) this.beams[i].life -= dt;
    compactInPlace(this.beams, isLifePositive);

    for (let i = 0; i < this.slashes.length; i++) this.slashes[i].life -= dt;
    compactInPlace(this.slashes, isLifePositive);

    for (let i = 0; i < this.chainArcs.length; i++) this.chainArcs[i].life -= dt;
    compactInPlace(this.chainArcs, isLifePositive);

    for (let i = 0; i < this.shockwaves.length; i++) {
      const sw = this.shockwaves[i];
      sw.life -= dt;
      sw.radius = sw.maxRadius * (1 - sw.life / sw.maxLife);
    }
    compactInPlace(this.shockwaves, isLifePositive);

    for (let i = 0; i < this.laneFlashes.length; i++) this.laneFlashes[i].life -= dt;
    compactInPlace(this.laneFlashes, isLifePositive);

    for (let i = 0; i < this.muzzleFlashes.length; i++) this.muzzleFlashes[i].life -= dt;
    compactInPlace(this.muzzleFlashes, isLifePositive);

    for (let i = 0; i < this.energyOrbs.length; i++) {
      const orb = this.energyOrbs[i];
      orb.t += dt / orb.duration;
    }
    compactInPlace(this.energyOrbs, isOrbActive);

    for (let i = 0; i < this.particles.length; i++) {
      const pt = this.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.life -= dt;
    }
    compactInPlace(this.particles, isLifePositive);
    if (this._particleWriteIdx >= this.particles.length) {
      this._particleWriteIdx = 0;
    }

    for (let i = 0; i < this.floatingTexts.length; i++) {
      const ft = this.floatingTexts[i];
      ft.y -= 0.65 * dt;
      ft.life -= dt;
    }
    compactInPlace(this.floatingTexts, isLifePositive);
    if (this._floatingTextWriteIdx >= this.floatingTexts.length) {
      this._floatingTextWriteIdx = 0;
    }
  }

  // ============================================================
  // Core Input Handler: Decoupled Central Typing Deck + Auto-Aim Resonance!
  // ============================================================
  handleKeyCode(code) {
    if (!this.running || this.paused || this.cannonCutin) return;

    if (code === 'Escape') {
      this.focusLane = null;
      this.shovelMode = false;
      this.refreshAimTarget();
      this.emitHud();
      return;
    }

    if (code === 'ArrowUp') {
      if (this.phase === 'combat') this.cycleFocusLane(-1);
      return;
    }

    if (code === 'ArrowDown') {
      if (this.phase === 'combat') this.cycleFocusLane(1);
      return;
    }

    if (code === 'Tab') {
      this.cycleCard(1);
      return;
    }

    if (code === 'Enter') {
      this.autoPlaceRecommended();
      return;
    }

    if (code === 'Space') {
      if (this.phase === 'prep') {
        this.startWaveNow(true);
      } else {
        this.fireBaseCannon();
      }
      return;
    }

    if (this.phase !== 'combat') return;

    const keyObj = CODE_TO_KEY[code];
    if (!keyObj) return;

    // Overheated / jammed rail cannon: ignore typing keys & extend cooldown if still mashing
    if (this.overheatTimer > 0) {
      this.misses++;
      this.overheatTimer = Math.min(OVERHEAT_MAX_LOCK_SEC, this.overheatTimer + OVERHEAT_MASH_EXTEND);
      this.overheatMaxTimer = Math.max(this.overheatMaxTimer, this.overheatTimer);
      this.enlargeHint = true;
      if (this.time - this.lastJamSfxAt >= 0.14) {
        this.lastJamSfxAt = this.time;
        sound.overheatJam();
      }
      this.spawnParticles(-0.18, this.railLane, '#94a3b8', 3);
      this.callbacks.onKeyFeedback?.(code, false);
      this.emitHud();
      return;
    }

    this.syncTargetPrompts();
    const prompt = this.currentPrompt;
    if (!prompt || !prompt.keys || prompt.keys.length === 0) return;

    const expected = prompt.keys[prompt.progress];
    if (expected && expected.code === code) {
      this.onCorrectKeystroke(code);
    } else {
      this.onWrongKeystroke(code, expected?.code || null);
    }
  }

  onCorrectKeystroke(code) {
    this.hits++;
    this.combo++;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    this.enlargeHint = false;
    this.overheatHeat = Math.max(0, this.overheatHeat - OVERHEAT_HIT_COOL);
    const keyExpRate = (this.save.settings?.difficulty || 'starter') === 'starter' ? 0.5 : 1.0;
    this._expFrac += keyExpRate;
    const gainedKeyExp = Math.floor(this._expFrac);
    this.recordKeyStat(code, true);
    if (gainedKeyExp > 0) {
      this._expFrac -= gainedKeyExp;
      this.earnedExp += gainedKeyExp;
      this.callbacks.onExpGain?.(gainedKeyExp);
    }
    this.callbacks.onKeyFeedback?.(code, true);

    sound.keyHit(this.combo);
    sound.setBgmCombo(this.combo);

    // Base cannon charges on 3+ combo streaks!
    if (this.turretDef && this.combo >= 3) {
      const chargeStep = (this.combo >= 8 ? 1.5 : 1.0) * this.cannonChargeMult;
      this.cannonCharge = Math.min(this.turretDef.chargeTime, this.cannonCharge + chargeStep);
    }

    // Talent a1: 5-combo overdrive + Fever Mode every 15 combo (10 when blindMode active)
    const feverStep = this.blindModeEligible ? 10 : 15;
    if (this.combo > 0 && this.combo % feverStep === 0) {
      this.feverTimer = Math.max(this.feverTimer, 8.0);
      this.redOverdriveTimer = Math.max(this.redOverdriveTimer, 8.0);
      sound.overdrive();
      this.addFloatingText(this.cols * 0.45, Math.floor(this.lanes / 2), '🔥 狂熱光能！', '#fde047', 22);
    } else if (this.hasTalent('a1') && this.combo > 0 && this.combo % 5 === 0) {
      this.redOverdriveTimer = Math.max(this.redOverdriveTimer, 5.0);
      sound.overdrive();
    }
    if (this.feverTimer > 0) {
      this.feverHits += 1;
      if (this.feverBonusGold < 50) {
        this.feverBonusGold += 1;
      }
    }

    // Dynamically resolve best target on every keystroke (never locked to a dead/stale monster!)
    const target = this.aimTarget && this.aimTarget.hp > 0 ? this.aimTarget : this.refreshAimTarget();
    const shotLane = target
      ? target.lane
      : this.focusLane !== null
        ? this.focusLane
        : Math.max(0, Math.min(this.lanes - 1, Math.round(this.railLane)));
    const shotX = target ? target.x : this.cols * 0.65;

    // Per-key energy gain (typing directly fuels building more mechas!)
    const keyEnergy = Math.round((14 + (this.hasTalent('c2') ? 6 : 0)) * this.ecoMult);
    this.energy = Math.min(this.maxEnergy, this.energy + keyEnergy);
    this.energyOrbs.push({
      fromX: shotX,
      fromLane: shotLane,
      t: 0,
      duration: 0.55,
    });

    // Slide Rail Command Cannon to active lane & charge every ally mecha in that lane!
    this.railLaneTarget = shotLane;
    this.railFireFlash = 0.26;
    this.muzzleFlashes.push({
      x: -0.22,
      lane: shotLane,
      color: '#38bdf8',
      accent: '#fde047',
      radius: 24,
      life: 0.2,
      maxLife: 0.2,
    });
    const laneAllies = this.getLaneMechas(shotLane);
    for (const m of laneAllies) {
      m.chargeGlow = 0.48;
    }

    // Bold instant <0.1s beam through lane into target
    this.beams.push({
      x1: -0.25,
      lane1: shotLane,
      x2: shotX,
      lane2: shotLane,
      color: this.redOverdriveTimer > 0 ? '#fde047' : '#38bdf8',
      width: 8,
      life: 0.22,
      maxLife: 0.22,
    });

    const comboMult = 1 + Math.min(this.combo, 25) * 0.02;
    if (target) {
      const aimBonus = target.aimMark > 0 ? 1.25 : 1.0;
      const odMult = this.redOverdriveTimer > 0 ? 1.25 : 1.0;
      const chipDmg = Math.round(22 * this.atkMult * comboMult * aimBonus * odMult);
      this.damageEnemyDirect(target, chipDmg, '#38bdf8', { breakArmor: true, showDmg: true });
      if (target.hp <= 0) {
        this.refreshAimTarget();
      }
    } else {
      this.spawnParticles(shotX, shotLane, '#38bdf8', 8);
    }

    // Advance central prompt progress (NEVER resets if target dies mid-word!)
    const prompt = this.currentPrompt;
    prompt.progress++;

    if (prompt.progress >= prompt.keys.length) {
      const completedPrompt = prompt;
      this.missShieldLeft = this.hasTalent('c1') ? 1 : 0;
      if (completedPrompt.speakText) {
        sound.speak(completedPrompt.speakText, this.save.settings.lang);
      }
      this.executeWordFinisher(completedPrompt, target, shotLane);

      // Immediately cycle next prompt with zero pause
      this.currentPrompt = this.nextPrompt || this.drawNextPrompt(null);
      const curFirst = this.currentPrompt?.keys?.[0]?.code || null;
      this.nextPrompt = this.drawNextPrompt(curFirst);
    }

    this.emitHud();
  }

  executeWordFinisher(prompt, lastTarget, fallbackLane) {
    const wordLen = Math.max(1, prompt.keys.length);
    const lenMult = 1 + (wordLen - 1) * 0.36;
    const odMult = this.redOverdriveTimer > 0 ? 1.25 : 1.0;

    // Bonus: Pure-keyboard players automatically snag any active airdrop on word completion!
    if (this.airdrop) {
      const ad = this.airdrop;
      this.beams.push({
        x1: -0.25,
        lane1: fallbackLane,
        x2: ad.x,
        lane2: ad.lane,
        color: '#facc15',
        width: 7,
        life: 0.26,
        maxLife: 0.26,
      });
      this.claimAirdrop(ad);
    }

    // Pick live enemy target (if lastTarget just died on chip hit, seamlessly redirect finisher to next threat!)
    const enemy = lastTarget && lastTarget.hp > 0 ? lastTarget : this.refreshAimTarget();
    const lane = enemy ? enemy.lane : fallbackLane;

    sound.sniperKill(this.combo);
    this.shakeTimer = 0.22;
    this.shakeIntensity = 5;

    // 1. Base Rail Command Cannon Finisher Shot
    this.muzzleFlashes.push({
      x: -0.2,
      lane,
      color: '#facc15',
      accent: '#ffffff',
      radius: 32,
      life: 0.26,
      maxLife: 0.26,
    });
    this.beams.push({
      x1: -0.25,
      lane1: lane,
      x2: enemy ? enemy.x : this.cols - 0.3,
      lane2: lane,
      color: '#facc15',
      width: 14,
      life: 0.3,
      maxLife: 0.3,
    });
    this.laneFlashes.push({ lane, color: '#38bdf8', life: 0.3, maxLife: 0.3 });

    if (enemy) {
      const aimBonus = enemy.aimMark > 0 ? 1.25 : 1.0;
      const baseFinisherDmg = Math.round(74 * this.atkMult * lenMult * aimBonus * odMult);

      // Boss red shield shatter!
      if (enemy.isBoss && enemy.charging) {
        enemy.charging = false;
        enemy.chargeTimer = 10.0;
        enemy.stunTimer = Math.max(enemy.stunTimer, 3.6 + this.stunBonus);
        sound.bossBreak();
        this.addFloatingText(enemy.x, lane - 0.35, '💥 破盾暈眩！', '#fde047', 19);
      }

      const wasAlive = enemy.hp > 0;
      this.damageEnemyDirect(enemy, baseFinisherDmg, '#fde047', { breakArmor: true, kbCols: 0.45, showDmg: true });

      // 2. Detonate Marks on Target (🔥 Burn & ⛓️ Chain!)
      this.detonateMarksOnEnemy(enemy, lenMult * odMult);

      // 3. Trigger SIGNATURE RESONANCE ULT on every ally mecha in that lane!
      const laneAllies = this.getLaneMechas(lane);
      if (laneAllies.length > 0) {
        this.triggerLaneResonance(lane, laneAllies, enemy, lenMult * odMult);
      }

      if (enemy.hp <= 0 && wasAlive && !enemy.reviving) {
        this.awardKillBounty(enemy, lenMult);
      }
      this.refreshAimTarget();
    } else {
      // No living enemy in the split second -> still trigger resonance on fallback lane if allies exist
      const laneAllies = this.getLaneMechas(lane);
      if (laneAllies.length > 0) {
        this.triggerLaneResonance(lane, laneAllies, { x: this.cols * 0.7, lane }, lenMult * odMult);
      }
    }
  }

  detonateMarksOnEnemy(enemy, mult) {
    const rt = this.resonanceTalentMult;
    if (enemy.burnMark > 0) {
      enemy.burnMark = 0;
      const blastDmg = Math.round(58 * this.atkMult * mult * rt);
      sound.explosion();
      this.shockwaves.push({ x: enemy.x, lane: enemy.lane, radius: 12, maxRadius: 96, color: '#f97316', life: 0.34, maxLife: 0.34 });
      this.addFloatingText(enemy.x, enemy.lane - 0.3, '🔥 引爆！', '#fb923c', 17);
      for (const other of this.enemies) {
        if (other.hp > 0 && this.enemyCoversLane(other, enemy.lane, 1) && Math.abs(other.x - enemy.x) <= 1.75) {
          this.damageEnemyDirect(other, blastDmg, '#fb923c', { breakArmor: true, kbCols: 0.35 });
        }
      }
    }

    if (enemy.chainMark > 0) {
      enemy.chainMark = 0;
      const chainDmg = Math.round(52 * this.atkMult * mult * rt);
      const linked = this.enemies
        .filter((o) => o.hp > 0 && o.uid !== enemy.uid && Math.abs(o.lane - enemy.lane) <= 1 && Math.abs(o.x - enemy.x) <= 3.0)
        .slice(0, 3);
      for (const o of linked) {
        this.beams.push({
          x1: enemy.x,
          lane1: enemy.lane,
          x2: o.x,
          lane2: o.lane,
          color: '#c084fc',
          width: 4.5,
          life: 0.25,
          maxLife: 0.25,
        });
        this.applyEnemySlow(o, 2.5);
        this.damageEnemyDirect(o, chainDmg, '#c084fc', { breakArmor: true });
      }
      if (linked.length > 0) {
        this.addFloatingText(enemy.x, enemy.lane - 0.15, '⛓️ 連鎖電爆！', '#c084fc', 16);
      }
    }
  }

  triggerLaneResonance(lane, allies, primaryEnemy, mult) {
    const rt = this.resonanceTalentMult;
    let resonanceCount = 0;

    for (const m of allies) {
      resonanceCount++;
      m.chargeGlow = 0.65;
      m.attackAnim = 0.38;
      m.attackAnimMax = 0.38;
      let formResMult = m.beastFrenzyTimer > 0 ? 1.3 : 1.0;
      if (m.passiveId === 'scar_retaliation' && (m.scarStacks || 0) > 0) {
        formResMult += m.scarStacks * 0.18;
        m.scarStacks = 0;
        this.addFloatingText(m.x, m.lane - 0.3, '🔥 反噬！', '#fb923c', 14);
      }
      if (m.passiveId === 'predator_instinct' && primaryEnemy?.maxHp > 0 && primaryEnemy.hp / primaryEnemy.maxHp < 0.6) {
        formResMult += 0.25;
        const heal = Math.max(2, Math.round(m.maxHp * 0.04));
        m.hp = Math.min(m.maxHp, m.hp + heal);
      }
      const pwr = Math.round(m.resonancePower * mult * rt * formResMult);
      const id = m.def.id;

      if (id === 'shield') {
        // Titan Shockwave: push nearby enemies + heal self 22%
        const heal = Math.round(m.maxHp * 0.22);
        m.hp = Math.min(m.maxHp, m.hp + heal);
        this.shockwaves.push({ x: m.x + 0.3, lane, radius: 10, maxRadius: 72, color: '#ff9f1c', life: 0.3, maxLife: 0.3 });
        for (const e of this.enemies) {
          if (e.hp > 0 && this.enemyCoversLane(e, lane, 0) && e.x >= m.x - 0.3 && e.x <= m.x + 2.4) {
            this.damageEnemyDirect(e, pwr, '#0284c7', { breakArmor: true, kbCols: 0.95 });
          }
        }
      } else if (id === 'beam') {
        // Piercing full-lane laser beam!
        this.beams.push({ x1: m.x + 0.2, lane1: lane, x2: this.cols + 0.2, lane2: lane, color: '#4ade80', width: 6, life: 0.24, maxLife: 0.24 });
        const hits = this.enemies
          .filter((e) => e.hp > 0 && this.enemyCoversLane(e, lane, 0) && e.x >= m.x - 0.2)
          .sort((a, b) => a.x - b.x)
          .slice(0, m.lv >= 10 ? 5 : m.lv >= 5 ? 3 : 2);
        for (const e of hits) {
          this.damageEnemyDirect(e, pwr, '#4ade80', { breakArmor: true });
        }
      } else if (id === 'missile') {
        // Blazing 3x3 cross-lane heavy bombardment!
        this.projectiles.push({
          kind: m.form === 'humanoid' ? 'buster_missile' : 'missile',
          fromX: m.x + 0.2,
          fromLane: lane,
          toX: primaryEnemy.x,
          toLane: lane,
          t: 0,
          duration: 0.28,
          arc: 0.75,
          color: '#f97316',
          accent: '#ff4d1a',
          dmg: pwr,
          passive: false,
          kbCols: m.lv >= 10 ? 0.85 : 0.4,
        });
      } else if (id === 'saber') {
        // Full-lane azure dash slash cutting all the way to backline Artillery Scorpions!
        sound.slash();
        m.dashAnim = 0.32;
        m.dashX = this.cols - 0.5;
        this.slashes.push({ x: Math.min(this.cols - 0.8, primaryEnemy.x), lane, color: '#ef4444', accent: '#67e8f9', life: 0.3, maxLife: 0.3, scale: 1.7 });
        this.beams.push({ x1: m.x, lane1: lane, x2: this.cols - 0.3, lane2: lane, color: '#67e8f9', width: 7, life: 0.22, maxLife: 0.22 });
        for (const e of this.enemies) {
          if (e.hp > 0 && !e.flying && this.enemyCoversLane(e, lane, 0) && e.x >= m.x - 0.2) {
            this.damageEnemyDirect(e, pwr, '#67e8f9', { breakArmor: true, kbCols: 0.3 });
          }
        }
        if (m.passiveId === 'assault_link' && (m.lv || 1) >= FORM_UNLOCK_LEVEL) {
          for (const mate of this.getPlacedMechas()) {
            if (Math.abs(mate.lane - m.lane) <= 1 && Math.abs(mate.col - m.col) <= 2) {
              mate.linkHasteTimer = Math.max(mate.linkHasteTimer || 0, 3.5);
            }
          }
        }
      } else if (id === 'funnel') {
        // Cross-lane star net slow + bonus energy shower!
        const bonusE = Math.round((m.lv >= 10 ? 28 : 18) * this.ecoMult);
        this.energy = Math.min(this.maxEnergy, this.energy + bonusE);
        const crossTargets = this.enemies
          .filter((e) => e.hp > 0 && this.enemyCoversLane(e, lane, 1))
          .slice(0, 4);
        for (const e of crossTargets) {
          this.beams.push({ x1: m.x, lane1: lane, x2: e.x, lane2: e.lane, color: '#d946ef', width: 4, life: 0.24, maxLife: 0.24 });
          this.applyEnemySlow(e, 3.0);
          if (m.passiveId === 'wild_pressure') {
            e.wildPressureTimer = Math.max(e.wildPressureTimer || 0, 3.0);
          }
          this.damageEnemyDirect(e, pwr, '#c084fc', { breakArmor: true });
        }
      } else if (id === 'ace') {
        // Genesis Starlight Sweep (Lv.10 sweeps adjacent lanes too!)
        const sweepRadius = m.lv >= 10 ? 1 : 0;
        for (let sl = Math.max(0, lane - sweepRadius); sl <= Math.min(this.lanes - 1, lane + sweepRadius); sl++) {
          this.laneFlashes.push({ lane: sl, color: '#facc15', life: 0.36, maxLife: 0.36 });
          this.beams.push({ x1: m.x, lane1: sl, x2: this.cols + 0.2, lane2: sl, color: '#facc15', width: 11, life: 0.32, maxLife: 0.32 });
        }
        for (const e of this.enemies) {
          if (e.hp > 0 && this.enemyCoversLane(e, lane, sweepRadius)) {
            this.damageEnemyDirect(e, pwr, '#fde047', { breakArmor: true, kbCols: 0.65 });
          }
        }
      }
    }

    if (resonanceCount >= 2) {
      this.addFloatingText(this.cols * 0.45, lane - 0.32, `⚡ ${resonanceCount}機共鳴！`, '#fde047', 17);
    }
  }

  spawnEnemyImmuneText(enemy, label, color) {
    if (!enemy || (enemy.immuneTextCd || 0) > 0) return;
    enemy.immuneTextCd = 0.75;
    this.addFloatingText(enemy.x, enemy.lane - 0.34, label, color, 14);
  }

  applyEnemySlow(enemy, duration) {
    if (!enemy || enemy.hp <= 0 || duration <= 0) return false;
    if (enemy.immuneSlow) {
      this.spawnEnemyImmuneText(enemy, '⚡ 免緩', '#fde047');
      return false;
    }
    enemy.slowTimer = Math.max(enemy.slowTimer || 0, duration);
    return true;
  }

  applyEnemyFreeze(enemy, duration) {
    if (!enemy || enemy.hp <= 0 || duration <= 0) return false;
    if (enemy.immuneFreeze) {
      this.spawnEnemyImmuneText(enemy, '❄️ 免凍', '#7cd4fd');
      return false;
    }
    enemy.stunTimer = Math.max(enemy.stunTimer || 0, duration);
    enemy.freezeTimer = Math.max(enemy.freezeTimer || 0, duration);
    return true;
  }

  applyEnemyBurn(enemy, duration, dps) {
    if (!enemy || enemy.hp <= 0 || duration <= 0) return false;
    if (enemy.immuneBurn) {
      this.spawnEnemyImmuneText(enemy, '🔥 免燒', '#fb923c');
      return false;
    }
    enemy.burnTimer = Math.max(enemy.burnTimer || 0, duration);
    enemy.burnDps = Math.max(enemy.burnDps || 0, dps);
    enemy.burnTick = Math.min(enemy.burnTick || 0.5, 0.5);
    return true;
  }

  resolveEnemyCannonDodges(targets, turretId) {
    if (!Array.isArray(targets) || targets.length === 0) return [];
    const dodgedSet = new Set();
    for (const e of targets) {
      if (!e.flying || e.freezeTimer > 0 || e.stunTimer > 0 || e.charging || e.lastCannonDodged) {
        e.lastCannonDodged = false;
        continue;
      }
      const rate = e.isBoss
        ? AIR_CANNON_DODGE_RATES.enemyBoss
        : turretId === 'pierce'
          ? AIR_CANNON_DODGE_RATES.enemyPierce
          : AIR_CANNON_DODGE_RATES.enemyArea;
      if (this.cannonDodgeRng() < rate) {
        dodgedSet.add(e);
      }
    }
    if (dodgedSet.size === targets.length) {
      const guaranteed = [...targets].sort((a, b) => a.x - b.x)[0];
      dodgedSet.delete(guaranteed);
    }
    const hits = [];
    for (const e of targets) {
      if (dodgedSet.has(e)) {
        e.lastCannonDodged = true;
        this.spawnParticles(e.x, e.lane - 0.15, '#fbbf24', 6);
        this.addFloatingText(e.x, e.lane - 0.36, '💨 閃避！', '#fbbf24', 15);
      } else {
        hits.push(e);
      }
    }
    return hits;
  }

  damageEnemyDirect(enemy, dmg, color = '#fde047', opts = {}) {
    if (!enemy || enemy.hp <= 0 || enemy.reviving) return;
    const wasAlive = enemy.hp > 0;
    if (opts.breakArmor) {
      enemy.armorBrokenTimer = Math.max(enemy.armorBrokenTimer, 4.5);
    }
    const finalDmg = enemy.wildPressureTimer > 0 ? Math.round(dmg * 1.2) : dmg;
    enemy.hp -= finalDmg;
    enemy.hitFlash = 0.18;
    if (opts.kbCols && enemy.immuneKnockback) {
      this.spawnEnemyImmuneText(enemy, '🗿 霸體', '#e2e8f0');
    } else if (opts.kbCols && !enemy.isBoss) {
      enemy.x = Math.min(this.cols - 0.15, enemy.x + opts.kbCols);
      enemy.kbAnim = 0.22;
    } else if (opts.kbCols && enemy.isBoss) {
      enemy.x = Math.min(this.cols - 0.25, enemy.x + opts.kbCols * 0.35);
    }
    if (opts.showDmg) {
      this.addFloatingText(enemy.x, enemy.lane - 0.18, `-${finalDmg}`, color, 16);
    }
    this.spawnParticles(enemy.x, enemy.lane, color, 8);

    if (wasAlive && enemy.hp <= 0) {
      if (enemy.reviveOnce && !enemy.revived && !opts.fromCannon) {
        enemy.hp = 0;
        enemy.reviving = true;
        enemy.reviveTimer = enemy.reviveDelay || 3.0;
        enemy.reviveMaxTimer = enemy.reviveTimer;
        enemy.stunTimer = 0;
        enemy.freezeTimer = 0;
        enemy.slowTimer = 0;
        enemy.burnTimer = 0;
        enemy.burnFromCannon = false;
        enemy.jumpAnim = 0;
        enemy.kbAnim = 0;
        enemy.attackAnim = 0;
        enemy.charging = false;
        sound.explosion();
        this.spawnParticles(enemy.x, enemy.lane, '#e4e0d5', 12);
        this.spawnParticles(enemy.x, enemy.lane, '#14c98e', 6);
        this.addFloatingText(enemy.x, enemy.lane - 0.28, '💀 化為白骨！', '#e4e0d5', 16);
        return;
      }
      if (enemy.reviveOnce && !enemy.revived && opts.fromCannon) {
        this.addFloatingText(enemy.x, enemy.lane - 0.36, '💥 大砲粉碎！', '#fde047', 17);
      }
      this.awardKillBounty(enemy, 1.0);
    }
  }

  awardKillBounty(enemy, lenMult = 1.0) {
    if (enemy._bountyAwarded) return;
    enemy._bountyAwarded = true;
    this.kills++;
    if (this.hits > 0) {
      for (const m of this.getPlacedMechas()) {
        if (
          m.hp > 0 &&
          m.isBeast &&
          m.track === 'native_beast' &&
          (m.lv || 1) >= FORM_UNLOCK_LEVEL &&
          (m.beastFrenzyTimer || 0) <= 0
        ) {
          m.beastSoul = Math.min(100, (m.beastSoul || 0) + 20);
          if (m.beastSoul >= 100) {
            m.beastSoul = 0;
            m.beastFrenzyTimer = 6.0;
            m.hp = Math.min(m.maxHp, m.hp + Math.max(4, Math.round(m.maxHp * 0.12)));
            this.addFloatingText(m.x, m.lane - 0.35, '🔥 獸魂狂化！', '#fb923c', 14);
          }
        }
      }
    }
    const reward = Math.round(enemy.def.reward * lenMult * this.ecoMult);
    this.energy = Math.min(this.maxEnergy, this.energy + reward);
    for (let i = 0; i < 3; i++) {
      this.energyOrbs.push({
        fromX: enemy.x + (i - 1) * 0.22,
        fromLane: enemy.lane + (i - 1) * 0.08,
        t: -i * 0.08,
        duration: 0.62,
      });
    }
    this.spawnParticles(enemy.x, enemy.lane, enemy.def.accent, 18);
    this.shockwaves.push({ x: enemy.x, lane: enemy.lane, radius: 10, maxRadius: 68, color: '#fde047', life: 0.3, maxLife: 0.3 });
    this.addFloatingText(enemy.x, enemy.lane - 0.25, `+${reward}⚡`, '#fde047', 16);
  }

  claimAirdrop(airdrop) {
    const chip = airdrop.chip;
    this.airdrop = null;
    sound.airdrop();
    this.spawnParticles(airdrop.x, airdrop.lane, chip.color, 20);
    this.shockwaves.push({ x: airdrop.x, lane: airdrop.lane, radius: 12, maxRadius: 86, color: chip.color, life: 0.35, maxLife: 0.35 });

    if (chip.id === 'energy') {
      const gain = Math.round(120 * this.ecoMult);
      this.energy = Math.min(this.maxEnergy, this.energy + gain);
      this.addFloatingText(airdrop.x, airdrop.lane, `+${gain}⚡`, chip.color, 18);
    } else if (chip.id === 'cannon') {
      if (this.turretDef) {
        this.cannonCharge = this.turretDef.chargeTime;
        this.addFloatingText(airdrop.x, airdrop.lane, `${chip.icon} ${chip.badge}`, chip.color, 18);
      } else {
        const gain = Math.round(120 * this.ecoMult);
        this.energy = Math.min(this.maxEnergy, this.energy + gain);
        this.addFloatingText(airdrop.x, airdrop.lane, `+${gain}⚡`, '#facc15', 18);
      }
    } else if (chip.id === 'detonate') {
      this.addFloatingText(airdrop.x, airdrop.lane, `${chip.icon} ${chip.badge}`, chip.color, 18);
      // Full-board resonance explosion!
      sound.explosion();
      this.shakeTimer = 0.35;
      this.shakeIntensity = 8;
      for (let l = 0; l < this.lanes; l++) {
        this.laneFlashes.push({ lane: l, color: '#f97316', life: 0.35, maxLife: 0.35 });
      }
      for (const e of this.enemies) {
        if (e.hp <= 0) continue;
        e.burnMark = Math.max(e.burnMark, 1);
        this.damageEnemyDirect(e, Math.round(95 * this.atkMult * this.resonanceTalentMult), '#fb923c', { breakArmor: true, kbCols: 0.65 });
      }
    }
  }

  onWrongKeystroke(code, expectedCode) {
    this.misses++;
    this.recordKeyStat(expectedCode || code, false);
    this.callbacks.onKeyFeedback?.(code, false);

    const isRapid = this.time - this.lastMissAt <= OVERHEAT_RAPID_WINDOW;
    this.lastMissAt = this.time;
    this.overheatHeat = Math.min(OVERHEAT_MAX, this.overheatHeat + (isRapid ? OVERHEAT_RAPID_GAIN : OVERHEAT_MISS_GAIN));

    if (this.overheatHeat >= OVERHEAT_MAX) {
      this.overheatTimer = OVERHEAT_LOCK_SEC;
      this.overheatMaxTimer = OVERHEAT_LOCK_SEC;
      this.overheatSmokeAccum = 0;
      this.combo = 0;
      this.enlargeHint = true;
      sound.setBgmCombo(0);
      sound.overheat();
      this.shakeTimer = 0.2;
      this.shakeIntensity = 5;
      this.spawnParticles(-0.18, this.railLane, '#94a3b8', 9);
      this.spawnParticles(-0.18, this.railLane, '#f97316', 6);
      this.addFloatingText(0.95, Math.max(0.35, this.railLane - 0.12), '🔥 砲管過熱！', '#fb923c', 18);
    } else {
      sound.keyMiss();
      if (this.missShieldLeft > 0) {
        this.missShieldLeft -= 1;
        this.enlargeHint = true;
      } else {
        this.combo = 0;
        this.enlargeHint = true;
        sound.setBgmCombo(0);
      }
    }
    this.emitHud();
  }

  // ============================================================
  // All-Lane Base Cannon (Spacebar, 3+ combo charged)
  // ============================================================
  fireBaseCannon() {
    if (this.phase !== 'combat' || !this.turretDef) return false;
    if (this.cannonCharge < this.turretDef.chargeTime || this.cannonCutin) return false;
    this.cannonCharge = 0;

    const cfg = getCannonCutinConfig(this.turretDef.id, this.dominantTalentBranch);
    if (this.save?.settings?.cannonCutin === false) {
      this.executeBaseCannonImpact(cfg);
      return true;
    }
    this.cannonCutin = {
      ...cfg,
      timer: cfg.duration,
    };
    sound.cannonCutin(this.turretDef.id, cfg.branch);
    this.emitHud();
    return true;
  }

  executeBaseCannonImpact(cutin = null) {
    if (!this.running || this.phase !== 'combat' || !this.turretDef) return;

    const dmg = Math.round(this.turretDef.baseDmg * this.defMult * this.cannonDmgMult);
    const canvasH = this.renderer?.height || 520;
    const heightRatio = 0.84;
    const megaWidth = Math.round(canvasH * heightRatio);
    sound.cannon(this.turretDef.id);
    this.shakeTimer = 0.46;
    this.shakeIntensity = 12;

    for (let l = 0; l < this.lanes; l++) {
      this.laneFlashes.push({ lane: l, color: this.turretDef.color, life: 0.42, maxLife: 0.42 });
    }

    const callout = cutin?.title || `${this.turretDef.name}！`;
    const alive = this.enemies.filter((e) => e.hp > 0);
    if (this.turretDef.id === 'knockback') {
      this.addFloatingText(this.cols * 0.45, this.lanes * 0.4, `⚡ ${callout}`, '#f59e0b', 21);
      for (let l = 0; l < this.lanes; l++) {
        this.beams.push({
          x1: -0.3,
          lane1: l,
          x2: this.cols + 0.4,
          lane2: l,
          color: '#f59e0b',
          width: megaWidth,
          heightRatio,
          fullScreenBeam: true,
          megaPrimary: l === 0,
          megaCompanion: l > 0,
          life: 0.74,
          maxLife: 0.74,
          style: 'shock_cannon',
        });
        this.spawnParticles(this.cols * 0.45, l, '#fde047', 4);
      }
      for (const e of this.resolveEnemyCannonDodges(alive, 'knockback')) {
        if (e.charging) {
          e.charging = false;
          e.chargeTimer = 8.0;
        }
        this.damageEnemyDirect(e, dmg, '#f59e0b', { breakArmor: true, kbCols: 1.8, fromCannon: true });
        e.stunTimer = Math.max(e.stunTimer, 1.2 + this.stunBonus);
      }
    } else if (this.turretDef.id === 'freeze') {
      const freezeSec = 4.5 + this.stunBonus;
      this.addFloatingText(this.cols * 0.45, this.lanes * 0.4, `❄️ ${callout}`, '#22d3ee', 21);
      for (let l = 0; l < this.lanes; l++) {
        this.beams.push({
          x1: -0.3,
          lane1: l,
          x2: this.cols + 0.4,
          lane2: l,
          color: '#22d3ee',
          width: megaWidth,
          heightRatio,
          fullScreenBeam: true,
          megaPrimary: l === 0,
          megaCompanion: l > 0,
          life: 0.74,
          maxLife: 0.74,
          style: 'freeze_cannon',
        });
        this.spawnParticles(this.cols * 0.45, l, '#67e8f9', 4);
      }
      for (const e of this.resolveEnemyCannonDodges(alive, 'freeze')) {
        this.damageEnemyDirect(e, dmg, '#22d3ee', { breakArmor: true, fromCannon: true });
        if (e.hp > 0) {
          this.applyEnemyFreeze(e, freezeSec);
        }
      }
    } else if (this.turretDef.id === 'burn') {
      const burnSec = this.turretDef.burnDuration || 5;
      const burnDps = Math.max(8, Math.round((this.turretDef.burnDps || 16) * this.defMult));
      this.addFloatingText(this.cols * 0.45, this.lanes * 0.4, `🔥 ${callout}`, '#ef4444', 21);
      for (let l = 0; l < this.lanes; l++) {
        this.beams.push({
          x1: -0.3,
          lane1: l,
          x2: this.cols + 0.4,
          lane2: l,
          color: '#ef4444',
          width: megaWidth,
          heightRatio,
          fullScreenBeam: true,
          megaPrimary: l === 0,
          megaCompanion: l > 0,
          life: 0.74,
          maxLife: 0.74,
          style: 'burn_cannon',
        });
        this.spawnParticles(this.cols * 0.45, l, '#f97316', 5);
      }
      for (const e of this.resolveEnemyCannonDodges(alive, 'burn')) {
        this.damageEnemyDirect(e, dmg, '#ef4444', { breakArmor: true, fromCannon: true });
        if (e.hp > 0) {
          this.applyEnemyBurn(e, burnSec, burnDps);
          e.burnFromCannon = true;
        }
      }
    } else if (this.turretDef.id === 'pierce') {
      this.addFloatingText(this.cols * 0.45, this.lanes * 0.4, `🌟 ${callout}`, '#a855f7', 21);
      this.beams.push({
        x1: -0.3,
        lane1: (this.lanes - 1) * 0.5,
        x2: this.cols + 0.4,
        lane2: (this.lanes - 1) * 0.5,
        color: '#a855f7',
        width: megaWidth,
        heightRatio,
        fullScreenBeam: true,
        megaPrimary: true,
        life: 0.74,
        maxLife: 0.74,
        style: 'pierce_cannon',
      });
      const selected = [...alive]
        .sort((a, b) => (b.isBoss ? 100 : 0) + (b.armored ? 40 : 0) - a.x - ((a.isBoss ? 100 : 0) + (a.armored ? 40 : 0) - b.x))
        .slice(0, 4);
      for (const e of this.resolveEnemyCannonDodges(selected, 'pierce')) {
        this.shockwaves.push({ x: e.x, lane: e.lane, radius: 12, maxRadius: 88, color: '#facc15', life: 0.34, maxLife: 0.34 });
        this.damageEnemyDirect(e, dmg, '#c084fc', { breakArmor: true, kbCols: 0.9, showDmg: true, fromCannon: true });
      }
    }

    this.emitHud();
  }

  // ============================================================
  // Helpers, Stats & Battle End
  // ============================================================
  recordKeyStat(code, isHit) {
    if (!code || !this.save?.keyStats) return;
    if (!this.save.keyStats[code]) {
      this.save.keyStats[code] = { hits: 0, misses: 0 };
    }
    if (isHit) this.save.keyStats[code].hits++;
    else this.save.keyStats[code].misses++;
  }

  spawnParticles(x, lane, color, count = 8) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 0.6 + Math.random() * 2.2;
      const pt = {
        x,
        y: lane,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd * 0.7,
        size: 2.5 + Math.random() * 3.5,
        color,
        life: 0.25 + Math.random() * 0.25,
        maxLife: 0.5,
      };
      if (this.particles.length < MAX_PARTICLES) {
        this.particles.push(pt);
      } else {
        this.particles[this._particleWriteIdx] = pt;
        this._particleWriteIdx = (this._particleWriteIdx + 1) % MAX_PARTICLES;
      }
    }
  }

  addFloatingText(x, lane, text, color = '#fde047', size = 16) {
    const ft = {
      x,
      y: lane,
      text,
      color,
      size,
      life: 0.9,
      maxLife: 0.9,
    };
    if (this.floatingTexts.length < MAX_FLOATING_TEXTS) {
      this.floatingTexts.push(ft);
    } else {
      this.floatingTexts[this._floatingTextWriteIdx] = ft;
      this._floatingTextWriteIdx = (this._floatingTextWriteIdx + 1) % MAX_FLOATING_TEXTS;
    }
  }

  notifyKeyboardShown() {
    this.blindModeEligible = false;
  }

  finishBattle(victory) {
    if (!this.running) return;
    this.stop();
    this.emitHud();
    this.renderer?.render?.(this);
    sound.setBgmMode('lobby');
    sound.duckBgmForSpeech(1400);
    if (victory) sound.victory();
    else sound.defeat();

    const intactSweepers = this.sweepers.filter((sw) => sw.state === 'ready').length;
    const lostSweepers = this.lanes - intactSweepers;
    const stars = !victory ? 0 : lostSweepers === 0 ? 3 : lostSweepers === 1 ? 2 : 1;

    const totalKeys = this.hits + this.misses;
    const accuracy = totalKeys > 0 ? Math.round((this.hits / totalKeys) * 100) : 100;
    const accMult = getAccuracyRewardMult(accuracy);
    const diff = this.save.settings?.difficulty || 'starter';
    const diffMult = DIFFICULTY_REWARD_MULT[diff] || 1.0;
    const expDiffMult = diff === 'word' ? 1.4 : diff === 'combo' ? 1.2 : 0.5;
    const diffBonus = Number((diffMult - 1).toFixed(2));
    const kbBonus = this.blindModeEligible ? 0.25 : 0;
    const rewardMult = Number((1 + diffBonus + kbBonus).toFixed(2));
    const expMult = Number((expDiffMult * (1 + kbBonus)).toFixed(2));

    const prevStars = this.save.stageStars?.[this.stage.id] || 0;
    const isRepeat = prevStars > 0;
    const repeatMult = isRepeat ? 0.55 : 1.0;

    let rawBaseGold;
    let feverGold = 0;
    let extraStarGold = 0;
    let goldReward;

    if (victory) {
      rawBaseGold = this.stage.rewardGold + stars * 15;
      feverGold = Math.round(Math.min(50, this.feverHits) * accMult);
      if (isRepeat && stars > prevStars) {
        extraStarGold = Math.round(rawBaseGold * 0.25 * (stars - prevStars));
      }
      goldReward = Math.round(rawBaseGold * repeatMult * rewardMult * accMult) + feverGold + extraStarGold;
    } else {
      rawBaseGold = this.stage.rewardGold;
      const participation = Math.min(1, this.hits / 25);
      const waveRatio = this.waves?.length > 0
        ? Math.max(0, Math.min(1, this.waveIndex / this.waves.length))
        : 0;
      const killRatio = Math.min(1, (this.kills || 0) / 10);
      const progressFactor = Math.min(1, 0.2 + 0.3 * killRatio + 0.5 * waveRatio);
      goldReward = Math.round(rawBaseGold * 0.18 * participation * progressFactor * accMult * repeatMult);
    }

    const baseBonusExp = victory ? 35 + this.stage.id * 15 : 10;
    const bonusExp = Math.round(baseBonusExp * expMult);

    this.callbacks.onBattleEnd?.({
      victory,
      stars,
      intactSweepers,
      goldReward,
      rawBaseGold,
      feverBonusGold: feverGold,
      extraStarGold,
      rewardMult,
      expMult,
      diffBonus,
      kbBonus,
      accMult,
      repeatMult,
      isRepeat,
      earnedExp: this.earnedExp + bonusExp,
      bonusExp,
      accuracy,
      maxCombo: this.maxCombo,
      kills: this.kills,
    });
  }

  getHudSnapshot() {
    const aimTarget = this.phase === 'combat' && this.aimTarget && this.aimTarget.hp > 0 ? this.aimTarget : null;
    let primaryCode = null;
    const candidateCodes = [];

    if (this.phase === 'combat' && this.currentPrompt) {
      primaryCode = this.currentPrompt.keys[this.currentPrompt.progress]?.code || null;
      if (primaryCode) candidateCodes.push(primaryCode);
    }

    const cannonRatio = this.turretDef ? Math.min(1, this.cannonCharge / this.turretDef.chargeTime) : 0;
    const activePrompt = this.phase === 'combat' ? this.currentPrompt : null;
    const nextPrompt = this.phase === 'combat' ? this.nextPrompt : null;
    const isBossCharging = Boolean(aimTarget?.isBoss && aimTarget.charging);
    const bossChargeSec = isBossCharging ? Math.ceil(Math.max(0, aimTarget.chargeRemaining)) : 0;

    const selCard = this.cards[this.selectedCardIdx];
    const readyCard =
      selCard && selCard.cooldown <= 0 && this.energy >= selCard.cost
        ? selCard
        : this.cards.find((c) => c.cooldown <= 0 && this.energy >= c.cost) || null;
    const canQuickBuild = Boolean(readyCard && this.recommendedCell);
    const quickBuildName = readyCard ? readyCard.def.evolutions[readyCard.evoStage]?.title || readyCard.def.name : '';

    return {
      phase: this.phase,
      prepSec: Math.ceil(Math.max(0, this.prepTimer)),
      skipPrep: this.skipPrep,
      waveIndex: this.waveIndex,
      totalWaves: this.waves.length,
      lanes: this.lanes,
      energy: this.energy,
      combo: this.combo,
      turretDef: this.turretDef,
      cannonRatio,
      cannonReady: cannonRatio >= 1,
      selectedCardIdx: this.selectedCardIdx,
      shovelMode: this.shovelMode,
      primaryCode,
      candidateCodes,
      enlargeHint: this.enlargeHint,
      overheatTimer: this.overheatTimer,
      overheatRatio: this.overheatTimer > 0 ? Math.min(1, this.overheatTimer / Math.max(0.1, this.overheatMaxTimer)) : 0,
      overheatHeat: this.overheatHeat,
      activePrompt,
      nextPrompt,
      aimTarget,
      aimLane: aimTarget ? aimTarget.lane : null,
      focusLane: this.focusLane,
      isManualFocus: this.focusLane !== null,
      isBossCharging,
      bossChargeSec,
      canQuickBuild,
      quickBuildName,
      intactSweepers: this.sweepers.filter((sw) => sw.state === 'ready').length,
      cards: this.cards.map((c, idx) => ({
        def: c.def,
        lv: c.lv,
        evoStage: c.evoStage,
        cost: c.cost,
        cooldown: c.cooldown,
        cdRatio: c.maxCooldown > 0 ? Math.min(1, c.cooldown / c.maxCooldown) : 0,
        canAfford: this.energy >= c.cost,
        selected: idx === this.selectedCardIdx && !this.shovelMode,
      })),
    };
  }

  emitHud() {
    this.callbacks?.onHudUpdate?.(this.getHudSnapshot());
  }
}
