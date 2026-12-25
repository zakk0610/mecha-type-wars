// v4.0 Multi-Lane PvZ Mecha Typing Battle Engine
// - Progressive PvZ lanes: Stage 1 (3x8) -> Stage 2-3 (4x8) -> Stage 4-5 (5x8)
// - Two-Phase Rhythm: 8s Tactical Prep Phase (calm lobby filter, lane threat previews, easy placement)
//   + Pure-Typing Combat Phase (rail command cannon, instant <0.1s keystroke beam, Lane Resonance Ults!)
// - Structural Anti-AFK (Zero punitive power outage!): Mechas loyally block, slow, soften & apply
//   Burn/Chain/Aim marks, while typing shatters Obsidian Armor & detonates full-lane resonance combos.
// - Per-lane Orbital Sweepers (PvZ lawnmowers), 3+ combo Base Cannons, and 3 high-impact shootable airdrops.

import { MECHA_UNITS, BASE_TURRETS, ENEMY_TYPES, AIRDROP_CHIPS, GRID_COLS } from './gameDataPvz.js';
import { generateUniquePrompt, CODE_TO_KEY } from '../data/keyboardMap.js';
import { getEvolutionStage, getBaseEvolutionStage } from './storagePvz.js';
import { sound } from '../engine/audio.js';

const MAX_TAGGED_ENEMIES = 3; // At most 1 lead enemy per lane (plus up to 1 airdrop = 4 prompts max)
const MAX_PARTICLES = 180;
const MAX_FLOATING_TEXTS = 52;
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

    // Base Turret (3+ combo charging)
    this.turretDef = BASE_TURRETS.find((t) => t.id === save.selectedTurret) || BASE_TURRETS[0];
    this.cannonCharge = 0;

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
      return {
        def,
        lv,
        evoStage: getEvolutionStage(lv),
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
    this.laneFlashes = []; // full-lane resonance glow bands
    this.muzzleFlashes = []; // weapon fire bursts
    this.energyOrbs = []; // golden energy orbs flying from typed hits/kills toward energy bar
    this.particles = [];
    this.floatingTexts = [];

    // Shootable Parachute Airdrop
    this.airdrop = null;
    this.nextAirdropAt = 13;

    // Wave & Two-Phase State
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
    this.redOverdriveTimer = 0;
    this.enlargeHint = false;
    this.pinchActive = false;
    this.missShieldLeft = this.hasTalent('c1') ? 1 : 0;
    this.overheatHeat = 0;
    this.overheatTimer = 0;
    this.overheatMaxTimer = OVERHEAT_LOCK_SEC;
    this.lastMissAt = -99;
    this.lastJamSfxAt = -99;
    this.overheatSmokeAccum = 0;

    // Single Battlefield Typing Target Lock
    this.lockedTarget = null; // { kind: 'enemy'|'airdrop', uid } | null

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
    const wave = this.waves[wIdx];
    const preview = Array.from({ length: this.lanes }, () => []);
    if (!wave) return preview;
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

    const maxHp = Math.round(def.baseHp * lvScale * this.defMult * fortifyMult * shieldTalentMult);
    const atk = Math.round(def.baseAtk * lvScale * this.atkMult);
    const resonancePower = Math.round(
      def.resonancePower * lvScale * this.atkMult * (special?.type === 'amplify' ? 1.3 : 1.0)
    );

    this.energy -= card.cost;
    card.cooldown = this.phase === 'prep' ? Math.min(0.6, card.maxCooldown * 0.2) : card.maxCooldown;

    const mecha = {
      uid: this.uidCounter++,
      def,
      lv: card.lv,
      evoStage: card.evoStage,
      lane,
      col,
      x: col + 0.5,
      hp: maxHp,
      maxHp,
      atk,
      resonancePower,
      costPaid: card.cost,
      attackTimer: 0.25,
      attackAnim: 0,
      hitFlash: 0,
      chargeGlow: 0.45,
      deployFlash: 0.45,
      endureTimer: 0,
      endureUsed: false,
      dashAnim: 0, // for saber lane-dash visual
      dashX: col + 0.5,
      specialType: special?.type || null,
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

  handleGridClick(lane, col) {
    if (!this.running) return false;
    if (lane < 0 || lane >= this.lanes || col < 0 || col >= this.cols) return false;
    if (this.shovelMode) {
      return this.recycleMechaAt(lane, col);
    }
    if (this.grid[lane][col]) {
      return false;
    }
    return this.placeMechaAt(lane, col, this.selectedCardIdx);
  }

  updateRecommendedCell() {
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
    this.emitHud();
    return true;
  }

  enterPrepPhase(nextWaveIdx) {
    this.waveIndex = nextWaveIdx;
    this.phase = 'prep';
    this.prepTimer = this.waves[nextWaveIdx]?.prepSec || 8;
    this.lockedTarget = null;
    this.airdrop = null;
    this.overheatHeat = 0;
    this.overheatTimer = 0;
    this.overheatMaxTimer = OVERHEAT_LOCK_SEC;
    // Reset card cooldowns cleanly for smooth tactical prep
    for (const c of this.cards) {
      c.cooldown = 0;
    }
    sound.setBgmMode('lobby');
    this.updateRecommendedCell();
    this.emitHud();
  }

  // ============================================================
  // Battlefield Target Prompt Allocation (Zero Prefix Collision!)
  // ============================================================
  getUsedFirstCodes(excludeTarget = null) {
    const used = new Set();
    for (const e of this.enemies) {
      if (e.hp <= 0 || !e.prompt || !e.prompt.keys[0]) continue;
      if (excludeTarget?.kind === 'enemy' && excludeTarget.uid === e.uid) continue;
      used.add(e.prompt.keys[0].code);
    }
    if (
      this.airdrop &&
      this.airdrop.prompt &&
      this.airdrop.prompt.keys[0] &&
      !(excludeTarget?.kind === 'airdrop' && excludeTarget.uid === this.airdrop.uid)
    ) {
      used.add(this.airdrop.prompt.keys[0].code);
    }
    return used;
  }

  syncTargetPrompts() {
    if (this.phase !== 'combat') return;
    const { lang, difficulty } = this.save.settings;
    const alive = this.enemies.filter((e) => e.hp > 0);

    // Clear stale lock
    if (this.lockedTarget) {
      const target = this.getLockedTargetObj();
      if (!target || !target.prompt) {
        this.lockedTarget = null;
      }
    }

    // Pick up to MAX_TAGGED_ENEMIES (3), at most 1 lead enemy per lane (Boss & locked first!)
    const selected = [];
    const usedLanes = new Set();

    const tryAdd = (e) => {
      if (selected.length >= MAX_TAGGED_ENEMIES) return;
      if (selected.includes(e)) return;
      if (usedLanes.has(e.lane)) return;
      selected.push(e);
      usedLanes.add(e.lane);
    };

    // 1. Locked enemy always kept
    if (this.lockedTarget?.kind === 'enemy') {
      const locked = alive.find((e) => e.uid === this.lockedTarget.uid);
      if (locked) tryAdd(locked);
    }
    // 2. Boss always tagged
    const boss = alive.find((e) => e.isBoss);
    if (boss) tryAdd(boss);
    // 3. Leftmost lead enemies across distinct lanes
    const sorted = [...alive].sort((a, b) => a.x - b.x);
    for (const e of sorted) {
      tryAdd(e);
    }
    // 4. If fewer than MAX_TAGGED_ENEMIES and multiple enemies share a lane, allow second enemy in that lane
    if (selected.length < MAX_TAGGED_ENEMIES) {
      for (const e of sorted) {
        if (selected.length >= MAX_TAGGED_ENEMIES) break;
        if (!selected.includes(e)) selected.push(e);
      }
    }

    const selectedIds = new Set(selected.map((e) => e.uid));
    for (const e of alive) {
      if (!selectedIds.has(e.uid)) {
        e.prompt = null;
      }
    }

    for (const e of selected) {
      if (!e.prompt) {
        const used = this.getUsedFirstCodes({ kind: 'enemy', uid: e.uid });
        const weight = e.isBoss ? 3 : e.def.weight || 1;
        e.prompt = generateUniquePrompt(lang, difficulty, weight, used);
      }
    }

    if (this.airdrop && !this.airdrop.prompt) {
      const used = this.getUsedFirstCodes({ kind: 'airdrop', uid: this.airdrop.uid });
      this.airdrop.prompt = generateUniquePrompt(lang, difficulty, 1, used);
    }
  }

  getLockedTargetObj() {
    if (!this.lockedTarget) return null;
    if (this.lockedTarget.kind === 'enemy') {
      return this.enemies.find((e) => e.uid === this.lockedTarget.uid && e.hp > 0) || null;
    }
    if (this.lockedTarget.kind === 'airdrop') {
      return this.airdrop && this.airdrop.uid === this.lockedTarget.uid ? this.airdrop : null;
    }
    return null;
  }

  // ============================================================
  // Lifecycle
  // ============================================================
  start() {
    this.running = true;
    this.lastTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
    sound.unlockAudio();
    sound.setBgmCombo(0);
    sound.startStageBgm(this.stage, 'lobby');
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
    this.time += dt;

    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    if (this.redOverdriveTimer > 0) this.redOverdriveTimer = Math.max(0, this.redOverdriveTimer - dt);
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

    // Cleanup dead enemies
    this.enemies = this.enemies.filter((e) => e.hp > 0);

    // Sync target prompts
    this.syncTargetPrompts();
    this.updateRecommendedCell();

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
          `✨ 過關 +${reward}⚡`,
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
      hitFlash: 0,
      slowTimer: 0,
      stunTimer: 0,
      chewTime: 0,
      kbAnim: 0,
      // Structural anti-AFK & mark detonation states
      armorBrokenTimer: 0,
      aimMark: 0, // from Pulse Ranger (+25% typing/resonance dmg)
      burnMark: 0, // from Flame Bomber (detonates 3x3 on typing finisher)
      chainMark: 0, // from Silver Wing (chains across lanes on typing finisher)
      // Boss charge QTE
      charging: false,
      chargeTimer: 7.5,
      chargeRemaining: 0,
      prompt: null,
    };

    this.enemies.push(enemy);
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
        if (m.chargeGlow > 0) m.chargeGlow = Math.max(0, m.chargeGlow - dt);
        if (m.deployFlash > 0) m.deployFlash = Math.max(0, m.deployFlash - dt);
        if (m.attackAnim > 0) m.attackAnim = Math.max(0, m.attackAnim - dt);
        if (m.dashAnim > 0) m.dashAnim = Math.max(0, m.dashAnim - dt);
        if (m.endureTimer > 0) {
          m.endureTimer = Math.max(0, m.endureTimer - dt);
          if (m.endureTimer <= 0 && m.hp <= 1) {
            this.destroyMecha(m);
            continue;
          }
        }

        // Cross-adjacent Ace aura (+25% speed, +35% at Lv.5)
        const auraMult = this.getAceAuraBonus(l, c);
        m.attackTimer -= dt * overdriveAtkSpeed * auraMult;
        if (m.attackTimer > 0) continue;

        const target = this.findMechaTarget(m);
        if (!target) continue;

        m.attackTimer = m.def.attackInterval;
        m.attackAnim = 0.24;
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
    if (id === 'shield') {
      this.playCombatSfx('shield');
      this.muzzleFlashes.push({ x: m.x + 0.42, lane: m.lane, color: '#38bdf8', accent: '#facc15', radius: 22, life: 0.2, maxLife: 0.2 });
      this.slashes.push({ kind: 'shield_bash', x: m.x + 0.48, lane: m.lane, color: '#38bdf8', accent: '#facc15', life: 0.28, maxLife: 0.28, scale: 1.25 });
      this.applyPassiveChip(target, m.atk);
      if (m.lv >= 10) {
        target.slowTimer = Math.max(target.slowTimer, 1.0);
      }
    } else if (id === 'beam') {
      this.playCombatSfx('laser');
      this.muzzleFlashes.push({ x: m.x + 0.38, lane: m.lane, color: '#4ade80', accent: '#fef08a', radius: 18, life: 0.18, maxLife: 0.18 });
      const dist = Math.max(0.5, target.x - m.x);
      this.projectiles.push({
        kind: 'plasma_bolt',
        fromX: m.x + 0.35,
        fromLane: m.lane,
        toX: target.x,
        toLane: target.lane,
        t: 0,
        duration: Math.max(0.22, Math.min(0.48, dist * 0.085)),
        arc: 0,
        color: '#22c55e',
        accent: '#bef264',
        dmg: m.lv >= 5 ? Math.round(m.atk * 1.5) : m.atk,
        twin: m.lv >= 5,
        passive: true,
        targetUid: target.uid,
        applyAim: true,
      });
    } else if (id === 'missile') {
      this.muzzleFlashes.push({ x: m.x + 0.28, lane: m.lane, color: '#f97316', accent: '#fde047', radius: 22, life: 0.22, maxLife: 0.22 });
      this.projectiles.push({
        kind: 'missile',
        fromX: m.x + 0.25,
        fromLane: m.lane,
        toX: target.x,
        toLane: target.lane,
        t: 0,
        duration: 0.46,
        arc: 0.72,
        color: '#f97316',
        accent: '#fde047',
        dmg: m.atk,
        passive: true,
        applyBurn: true,
      });
    } else if (id === 'saber') {
      this.playCombatSfx('slash');
      this.muzzleFlashes.push({ x: m.x + 0.48, lane: m.lane, color: '#ef4444', accent: '#67e8f9', radius: 22, life: 0.22, maxLife: 0.22 });
      this.slashes.push({ kind: 'cross_slash', x: m.x + 0.62, lane: m.lane, color: '#67e8f9', accent: '#ef4444', life: 0.28, maxLife: 0.28, scale: 1.55 });
      for (const e of this.enemies) {
        if (e.hp > 0 && !e.flying && this.enemyCoversLane(e, m.lane, 0) && e.x >= m.x - 0.3 && e.x <= m.x + m.def.rangeCols) {
          this.applyPassiveChip(e, m.atk);
          e.aimMark = Math.max(e.aimMark, 4.5);
        }
      }
    } else if (id === 'funnel') {
      this.playCombatSfx('laser');
      this.muzzleFlashes.push({ x: m.x + 0.3, lane: m.lane, color: '#a855f7', accent: '#67e8f9', radius: 20, life: 0.22, maxLife: 0.22 });
      const targets = [target];
      if (m.lv >= 5) {
        const second = this.enemies.find((e) => e.hp > 0 && e.uid !== target.uid && e.x < this.cols);
        if (second) targets.push(second);
      }
      for (const t of targets) {
        const dist = Math.hypot(t.x - m.x, t.lane - m.lane);
        this.projectiles.push({
          kind: 'funnel_orb',
          fromX: m.x + 0.25,
          fromLane: m.lane,
          toX: t.x,
          toLane: t.lane,
          t: 0,
          duration: Math.max(0.2, Math.min(0.42, dist * 0.08)),
          arc: 0.24,
          color: '#a855f7',
          accent: '#67e8f9',
          dmg: m.atk,
          slowEffect: m.def.slowEffect,
          passive: true,
          targetUid: t.uid,
          applyChain: true,
        });
      }
    } else if (id === 'ace') {
      this.playCombatSfx('laser');
      this.muzzleFlashes.push({ x: m.x + 0.38, lane: m.lane, color: '#3b82f6', accent: '#facc15', radius: 26, life: 0.24, maxLife: 0.24 });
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
        color: '#3b82f6',
        accent: '#facc15',
        dmg: m.atk,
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
      if (e.hp <= 0) continue;

      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
      if (e.attackAnim > 0) e.attackAnim = Math.max(0, e.attackAnim - dt);
      if (e.kbAnim > 0) e.kbAnim = Math.max(0, e.kbAnim - dt);
      if (e.slowTimer > 0) e.slowTimer = Math.max(0, e.slowTimer - dt);
      if (e.armorBrokenTimer > 0) e.armorBrokenTimer = Math.max(0, e.armorBrokenTimer - dt);
      if (e.aimMark > 0) e.aimMark = Math.max(0, e.aimMark - dt);
      if (e.burnMark > 0) e.burnMark = Math.max(0, e.burnMark - dt);
      if (e.chainMark > 0) e.chainMark = Math.max(0, e.chainMark - dt);

      if (e.stunTimer > 0) {
        e.stunTimer = Math.max(0, e.stunTimer - dt);
        continue;
      }

      // Leap animation in progress (Pole-Vaulter Leopard!)
      if (e.jumpAnim > 0) {
        e.jumpAnim = Math.max(0, e.jumpAnim - dt);
        const p = 1 - e.jumpAnim / 0.45;
        e.x = e.jumpStartX + (e.jumpEndX - e.jumpStartX) * p;
        continue;
      }

      // Boss Shield Charge QTE
      if (e.isBoss && e.x <= this.cols - 0.8) {
        if (!e.charging) {
          e.chargeTimer -= dt;
          if (e.chargeTimer <= 0) {
            e.charging = true;
            e.chargeRemaining = 6.2;
            const { lang, difficulty } = this.save.settings;
            const used = this.getUsedFirstCodes({ kind: 'enemy', uid: e.uid });
            e.prompt = generateUniquePrompt(lang, difficulty, 3, used);
            this.addFloatingText(e.x, e.lane - 0.3, '⚠️ 快破盾！', '#ef4444', 17);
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
          this.addFloatingText(e.x, e.lane - 0.25, '🐝 換路空襲！', '#c084fc', 14);
          this.spawnParticles(e.x, e.lane, '#a855f7', 8);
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
              color: '#be123c',
              accent: '#fde047',
              dmg: Math.round(e.atk * shellRamp),
              targetUid: backTarget.uid,
            });
          }
          continue;
        }
        e.chewTime = 0;
        // No mecha in lane -> march forward toward base!
      }

      // Check frontline ally blocker (flying UFO glides straight over ground mechas!)
      const blocker = e.flying ? null : this.findBlockerForEnemy(e);
      if (blocker) {
        // Pole-Vaulter Runner vaults over first mecha unless blocked by Lv.5+ Iron Shield!
        if (e.leaper && !e.jumped) {
          e.jumped = true;
          if (blocker.def.id === 'shield' && blocker.lv >= 5) {
            sound.shieldHit();
            this.addFloatingText(blocker.x, blocker.lane - 0.3, '🛡️ 攔截！', '#38bdf8', 15);
            this.shockwaves.push({ x: blocker.x, lane: blocker.lane, radius: 8, maxRadius: 48, color: '#38bdf8', life: 0.24, maxLife: 0.24 });
          } else {
            sound.knockback();
            e.jumpAnim = 0.45;
            e.jumpStartX = e.x;
            e.jumpEndX = Math.max(0.15, blocker.x - 1.05);
            this.addFloatingText(e.x, e.lane - 0.3, '🐆 跳越！', '#fde047', 14);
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

  damageMecha(mecha, dmg, attacker = null) {
    if (!mecha) return;
    mecha.hp -= dmg;
    mecha.hitFlash = 0.16;
    sound.shieldHit();
    this.spawnParticles(mecha.x, mecha.lane, '#f87171', 5);

    // Lv.10 Iron Shield melee reflect
    if (mecha.def.id === 'shield' && mecha.lv >= 10 && attacker && attacker.hp > 0) {
      this.applyPassiveChip(attacker, Math.round(dmg * 0.25));
    }

    if (mecha.hp <= 0) {
      // Talent b1: Iron Shield endures 1.5s once before falling
      if (mecha.def.id === 'shield' && this.hasTalent('b1') && !mecha.endureUsed) {
        mecha.endureUsed = true;
        mecha.endureTimer = 1.5;
        mecha.hp = 1;
        this.addFloatingText(mecha.x, mecha.lane - 0.25, '🛡️ 撐住了！', '#38bdf8', 15);
        return;
      }
      this.destroyMecha(mecha);
    }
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
      if ((p.kind === 'missile' || p.kind === 'star_blast') && p.t < 1 && Math.random() < 0.65) {
        const cx = p.fromX + (p.toX - p.fromX) * p.t;
        const cl = p.fromLane + (p.toLane - p.fromLane) * p.t;
        this.spawnParticles(cx, cl, p.accent || '#fde047', 1);
      }

      if (p.t >= 1) {
        if (p.kind === 'missile') {
          this.playCombatSfx('explosion');
          this.shockwaves.push({
            x: p.toX,
            lane: p.toLane,
            radius: 12,
            maxRadius: p.passive ? 64 : 96,
            color: '#f97316',
            life: 0.32,
            maxLife: 0.32,
          });
          this.spawnParticles(p.toX, p.toLane, '#f97316', p.passive ? 12 : 20);
          for (const e of this.enemies) {
            if (e.hp <= 0) continue;
            if (this.enemyCoversLane(e, p.toLane, 1) && Math.abs(e.x - p.toX) <= 1.55) {
              if (p.passive) {
                this.applyPassiveChip(e, p.dmg);
                if (p.applyBurn) e.burnMark = Math.max(e.burnMark, 6.5);
              } else {
                this.damageEnemyDirect(e, p.dmg, '#fb923c', { breakArmor: true, kbCols: p.kbCols || 0.4 });
              }
            }
          }
        } else if (p.kind === 'plasma_bolt' || p.kind === 'funnel_orb' || p.kind === 'star_blast') {
          const hit =
            this.enemies.find((e) => e.hp > 0 && e.uid === p.targetUid) ||
            this.enemies.find((e) => e.hp > 0 && this.enemyCoversLane(e, p.toLane, 0) && Math.abs(e.x - p.toX) <= 1.2);
          if (hit) {
            this.applyPassiveChip(hit, p.dmg);
            if (p.applyAim) hit.aimMark = Math.max(hit.aimMark, 5.5);
            if (p.applyBurn) hit.burnMark = Math.max(hit.burnMark, 6.0);
            if (p.applyChain) hit.chainMark = Math.max(hit.chainMark, 6.0);
            if (p.slowEffect) hit.slowTimer = Math.max(hit.slowTimer, p.slowEffect);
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
            this.damageMecha(victim, p.dmg);
          }
          this.shockwaves.push({ x: p.toX, lane: p.toLane, radius: 8, maxRadius: 46, color: '#f43f5e', life: 0.24, maxLife: 0.24 });
          this.spawnParticles(p.toX, p.toLane, '#f43f5e', 12);
        }
      }
    }
    this.projectiles = this.projectiles.filter((p) => p.t < 1);
  }

  updateAirdrop(dt) {
    if (!this.airdrop && this.time >= this.nextAirdropAt && this.enemies.length > 0) {
      const chip = AIRDROP_CHIPS[Math.floor(Math.random() * AIRDROP_CHIPS.length)];
      const lane = Math.floor(Math.random() * this.lanes);
      const { lang, difficulty } = this.save.settings;
      const used = this.getUsedFirstCodes();
      this.airdrop = {
        uid: this.uidCounter++,
        x: 2.8 + Math.random() * 2.8,
        lane,
        yOffset: -1.1,
        targetOffset: 0,
        sway: 0,
        life: 16,
        chip,
        prompt: generateUniquePrompt(lang, difficulty, 1, used),
      };
      this.nextAirdropAt = this.time + 20;
      sound.airdrop();
      this.addFloatingText(this.airdrop.x, lane - 0.35, `🪂 ${chip.badge}`, '#fde047', 16);
    }

    if (this.airdrop) {
      this.airdrop.sway += dt * 3.0;
      if (this.airdrop.yOffset < this.airdrop.targetOffset) {
        this.airdrop.yOffset = Math.min(this.airdrop.targetOffset, this.airdrop.yOffset + dt * 0.45);
      }
      this.airdrop.life -= dt;
      if (this.airdrop.life <= 0) {
        if (this.lockedTarget?.kind === 'airdrop') this.lockedTarget = null;
        this.airdrop = null;
      }
    }
  }

  updateVfx(dt) {
    for (const b of this.beams) b.life -= dt;
    this.beams = this.beams.filter((b) => b.life > 0);

    for (const sl of this.slashes) sl.life -= dt;
    this.slashes = this.slashes.filter((sl) => sl.life > 0);

    for (const sw of this.shockwaves) {
      sw.life -= dt;
      sw.radius = sw.maxRadius * (1 - sw.life / sw.maxLife);
    }
    this.shockwaves = this.shockwaves.filter((sw) => sw.life > 0);

    for (const lf of this.laneFlashes) lf.life -= dt;
    this.laneFlashes = this.laneFlashes.filter((lf) => lf.life > 0);

    for (const mf of this.muzzleFlashes) mf.life -= dt;
    this.muzzleFlashes = this.muzzleFlashes.filter((mf) => mf.life > 0);

    for (const orb of this.energyOrbs) {
      orb.t += dt / orb.duration;
    }
    this.energyOrbs = this.energyOrbs.filter((orb) => orb.t < 1);

    for (const pt of this.particles) {
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.life -= dt;
    }
    this.particles = this.particles.filter((pt) => pt.life > 0);

    for (const ft of this.floatingTexts) {
      ft.y -= 0.65 * dt;
      ft.life -= dt;
    }
    this.floatingTexts = this.floatingTexts.filter((ft) => ft.life > 0);
  }

  // ============================================================
  // Core Input Handler: Pure-Keyboard Combat + Lane Resonance!
  // ============================================================
  handleKeyCode(code) {
    if (!this.running || this.paused) return;

    if (code === 'Escape') {
      this.lockedTarget = null;
      this.shovelMode = false;
      this.emitHud();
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

    // 1. Check locked target
    let targetObj = this.getLockedTargetObj();
    if (targetObj && targetObj.prompt) {
      const expected = targetObj.prompt.keys[targetObj.prompt.progress];
      if (expected && expected.code === code) {
        this.onCorrectKeystroke(code, this.lockedTarget, targetObj);
      } else {
        this.onWrongKeystroke(code, expected?.code);
      }
      return;
    }

    // 2. Try matching first key of any tagged enemy or airdrop
    if (this.airdrop?.prompt?.keys[0]?.code === code) {
      this.lockedTarget = { kind: 'airdrop', uid: this.airdrop.uid };
      this.onCorrectKeystroke(code, this.lockedTarget, this.airdrop);
      return;
    }

    const enemyCandidates = this.enemies
      .filter((e) => e.hp > 0 && e.prompt?.keys[0]?.code === code)
      .sort((a, b) => a.x - b.x);
    if (enemyCandidates.length > 0) {
      const picked = enemyCandidates[0];
      this.lockedTarget = { kind: 'enemy', uid: picked.uid };
      this.onCorrectKeystroke(code, this.lockedTarget, picked);
      return;
    }

    this.onWrongKeystroke(code, null);
  }

  onCorrectKeystroke(code, targetRef, targetObj) {
    this.hits++;
    this.combo++;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    this.enlargeHint = false;
    this.overheatHeat = Math.max(0, this.overheatHeat - OVERHEAT_HIT_COOL);
    this.earnedExp += 1;
    this.recordKeyStat(code, true);
    this.callbacks.onExpGain?.(1);
    this.callbacks.onKeyFeedback?.(code, true);

    sound.keyHit(this.combo);
    sound.setBgmCombo(this.combo);

    // Base cannon charges on 3+ combo streaks!
    if (this.combo >= 3) {
      const chargeStep = this.combo >= 8 ? 1.5 : 1.0;
      this.cannonCharge = Math.min(this.turretDef.chargeTime, this.cannonCharge + chargeStep);
    }

    // Talent a1: 5-combo overdrive
    if (this.hasTalent('a1') && this.combo > 0 && this.combo % 5 === 0) {
      this.redOverdriveTimer = 5.0;
      sound.overdrive();
    }

    // Per-key energy gain (typing directly fuels building more mechas!)
    const keyEnergy = Math.round((14 + (this.hasTalent('c2') ? 6 : 0)) * this.ecoMult);
    this.energy = Math.min(this.maxEnergy, this.energy + keyEnergy);
    this.energyOrbs.push({
      fromX: targetObj.x,
      fromLane: targetObj.lane,
      t: 0,
      duration: 0.55,
    });

    // Slide Rail Command Cannon to target lane & charge every ally mecha in that lane!
    this.railLaneTarget = targetObj.lane;
    this.railFireFlash = 0.26;
    this.muzzleFlashes.push({
      x: -0.22,
      lane: targetObj.lane,
      color: '#38bdf8',
      accent: '#fde047',
      radius: 24,
      life: 0.2,
      maxLife: 0.2,
    });
    const laneAllies = this.getLaneMechas(targetObj.lane);
    for (const m of laneAllies) {
      m.chargeGlow = 0.48;
    }

    // Bold instant <0.1s beam through lane into target
    this.beams.push({
      x1: -0.25,
      lane1: targetObj.lane,
      x2: targetObj.x,
      lane2: targetObj.lane,
      color: '#38bdf8',
      width: 8,
      life: 0.22,
      maxLife: 0.22,
    });

    if (targetRef.kind === 'enemy') {
      const aimBonus = targetObj.aimMark > 0 ? 1.25 : 1.0;
      const odMult = this.redOverdriveTimer > 0 ? 1.25 : 1.0;
      const chipDmg = Math.round(28 * this.atkMult * aimBonus * odMult);
      this.damageEnemyDirect(targetObj, chipDmg, '#38bdf8', { breakArmor: true, showDmg: true });
    } else {
      this.spawnParticles(targetObj.x, targetObj.lane, '#facc15', 10);
    }

    // Advance prompt progress
    const prompt = targetObj.prompt;
    prompt.progress++;

    if (prompt.progress >= prompt.keys.length) {
      const completedPrompt = prompt;
      this.missShieldLeft = this.hasTalent('c1') ? 1 : 0;
      if (completedPrompt.speakText) {
        sound.speak(completedPrompt.speakText, this.save.settings.lang);
      }
      this.lockedTarget = null;
      this.executeTargetFinisher(targetRef, targetObj, completedPrompt);
    }

    this.emitHud();
  }

  executeTargetFinisher(targetRef, targetObj, prompt) {
    const wordLen = Math.max(1, prompt.keys.length);
    const lenMult = 1 + (wordLen - 1) * 0.16;
    const odMult = this.redOverdriveTimer > 0 ? 1.25 : 1.0;

    if (targetRef.kind === 'airdrop') {
      this.claimAirdrop(targetObj);
      return;
    }

    // Enemy Finisher + FULL-LANE MECHA RESONANCE ULT!
    const enemy = targetObj;
    const lane = enemy.lane;
    sound.sniperKill(this.combo);
    this.shakeTimer = 0.22;
    this.shakeIntensity = 5;

    // 1. Base Rail Command Cannon Finisher Shot
    const aimBonus = enemy.aimMark > 0 ? 1.25 : 1.0;
    const baseFinisherDmg = Math.round(74 * this.atkMult * lenMult * aimBonus * odMult);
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
      x2: enemy.x,
      lane2: lane,
      color: '#facc15',
      width: 14,
      life: 0.3,
      maxLife: 0.3,
    });
    this.laneFlashes.push({ lane, color: '#38bdf8', life: 0.3, maxLife: 0.3 });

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

    // Refresh prompt if enemy survived (e.g. Tank / Boss)
    if (enemy.hp > 0) {
      enemy.prompt = null;
      this.syncTargetPrompts();
    } else if (wasAlive) {
      this.awardKillBounty(enemy, lenMult);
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
        o.slowTimer = Math.max(o.slowTimer, 2.5);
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
      m.attackAnim = 0.35;
      const pwr = Math.round(m.resonancePower * mult * rt);
      const id = m.def.id;

      if (id === 'shield') {
        // Titan Shockwave: push nearby enemies + heal self 22%
        const heal = Math.round(m.maxHp * 0.22);
        m.hp = Math.min(m.maxHp, m.hp + heal);
        this.shockwaves.push({ x: m.x + 0.3, lane, radius: 10, maxRadius: 72, color: '#38bdf8', life: 0.3, maxLife: 0.3 });
        for (const e of this.enemies) {
          if (e.hp > 0 && this.enemyCoversLane(e, lane, 0) && e.x >= m.x - 0.3 && e.x <= m.x + 2.4) {
            this.damageEnemyDirect(e, pwr, '#38bdf8', { breakArmor: true, kbCols: 0.95 });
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
          kind: 'missile',
          fromX: m.x + 0.2,
          fromLane: lane,
          toX: primaryEnemy.x,
          toLane: lane,
          t: 0,
          duration: 0.28,
          arc: 0.75,
          color: '#f97316',
          accent: '#fde047',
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
      } else if (id === 'funnel') {
        // Cross-lane star net slow + bonus energy shower!
        const bonusE = Math.round((m.lv >= 10 ? 28 : 18) * this.ecoMult);
        this.energy = Math.min(this.maxEnergy, this.energy + bonusE);
        const crossTargets = this.enemies
          .filter((e) => e.hp > 0 && this.enemyCoversLane(e, lane, 1))
          .slice(0, 4);
        for (const e of crossTargets) {
          this.beams.push({ x1: m.x, lane1: lane, x2: e.x, lane2: e.lane, color: '#c084fc', width: 4, life: 0.24, maxLife: 0.24 });
          e.slowTimer = Math.max(e.slowTimer, 3.0);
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

  damageEnemyDirect(enemy, dmg, color = '#fde047', opts = {}) {
    if (!enemy || enemy.hp <= 0) return;
    const wasAlive = enemy.hp > 0;
    if (opts.breakArmor) {
      enemy.armorBrokenTimer = Math.max(enemy.armorBrokenTimer, 4.5);
    }
    enemy.hp -= dmg;
    enemy.hitFlash = 0.18;
    if (opts.kbCols && !enemy.isBoss) {
      enemy.x = Math.min(this.cols - 0.15, enemy.x + opts.kbCols);
      enemy.kbAnim = 0.22;
    } else if (opts.kbCols && enemy.isBoss) {
      enemy.x = Math.min(this.cols - 0.25, enemy.x + opts.kbCols * 0.35);
    }
    if (opts.showDmg) {
      this.addFloatingText(enemy.x, enemy.lane - 0.18, `-${dmg}`, color, 16);
    }
    this.spawnParticles(enemy.x, enemy.lane, color, 8);

    if (wasAlive && enemy.hp <= 0) {
      this.awardKillBounty(enemy, 1.0);
    }
  }

  awardKillBounty(enemy, lenMult = 1.0) {
    if (enemy._bountyAwarded) return;
    enemy._bountyAwarded = true;
    this.kills++;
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
    if (this.lockedTarget?.kind === 'enemy' && this.lockedTarget.uid === enemy.uid) {
      this.lockedTarget = null;
    }
  }

  claimAirdrop(airdrop) {
    const chip = airdrop.chip;
    this.airdrop = null;
    sound.airdrop();
    this.spawnParticles(airdrop.x, airdrop.lane, chip.color, 20);
    this.shockwaves.push({ x: airdrop.x, lane: airdrop.lane, radius: 12, maxRadius: 86, color: chip.color, life: 0.35, maxLife: 0.35 });
    this.addFloatingText(airdrop.x, airdrop.lane, `${chip.icon} ${chip.badge}`, chip.color, 18);

    if (chip.id === 'energy') {
      const gain = Math.round(120 * this.ecoMult);
      this.energy = Math.min(this.maxEnergy, this.energy + gain);
    } else if (chip.id === 'cannon') {
      this.cannonCharge = this.turretDef.chargeTime;
    } else if (chip.id === 'detonate') {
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
    if (this.phase !== 'combat') return false;
    if (this.cannonCharge < this.turretDef.chargeTime) return false;
    this.cannonCharge = 0;

    const dmg = Math.round(this.turretDef.baseDmg * this.defMult);
    sound.cannon(this.turretDef.id);
    this.shakeTimer = 0.4;
    this.shakeIntensity = 9;

    for (let l = 0; l < this.lanes; l++) {
      this.laneFlashes.push({ lane: l, color: this.turretDef.color, life: 0.38, maxLife: 0.38 });
    }

    if (this.turretDef.id === 'knockback') {
      this.addFloatingText(this.cols * 0.45, this.lanes * 0.4, '⚡ 全路震波砲！', '#38bdf8', 21);
      for (const e of this.enemies) {
        if (e.hp <= 0) continue;
        if (e.charging) {
          e.charging = false;
          e.chargeTimer = 8.0;
        }
        this.damageEnemyDirect(e, dmg, '#38bdf8', { breakArmor: true, kbCols: 1.8 });
        e.stunTimer = Math.max(e.stunTimer, 1.2 + this.stunBonus);
      }
    } else if (this.turretDef.id === 'freeze') {
      this.addFloatingText(this.cols * 0.45, this.lanes * 0.4, '❄️ 全場急凍砲！', '#22d3ee', 21);
      for (const e of this.enemies) {
        if (e.hp <= 0) continue;
        this.damageEnemyDirect(e, dmg, '#22d3ee', { breakArmor: true });
        e.stunTimer = Math.max(e.stunTimer, 4.5 + this.stunBonus);
      }
    } else if (this.turretDef.id === 'pierce') {
      this.addFloatingText(this.cols * 0.45, this.lanes * 0.4, '🔥 滅星砲！', '#f97316', 21);
      const targets = [...this.enemies]
        .filter((e) => e.hp > 0)
        .sort((a, b) => (b.isBoss ? 100 : 0) + (b.armored ? 40 : 0) - a.x - ((a.isBoss ? 100 : 0) + (a.armored ? 40 : 0) - b.x))
        .slice(0, 4);
      for (const e of targets) {
        this.beams.push({ x1: -0.3, lane1: e.lane, x2: e.x, lane2: e.lane, color: '#f97316', width: 12, life: 0.35, maxLife: 0.35 });
        this.damageEnemyDirect(e, dmg, '#f97316', { breakArmor: true, kbCols: 0.9, showDmg: true });
      }
    }

    this.emitHud();
    return true;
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
      if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
      const ang = Math.random() * Math.PI * 2;
      const spd = 0.6 + Math.random() * 2.2;
      this.particles.push({
        x,
        y: lane,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd * 0.7,
        size: 2.5 + Math.random() * 3.5,
        color,
        life: 0.25 + Math.random() * 0.25,
        maxLife: 0.5,
      });
    }
  }

  addFloatingText(x, lane, text, color = '#fde047', size = 16) {
    if (this.floatingTexts.length >= MAX_FLOATING_TEXTS) this.floatingTexts.shift();
    this.floatingTexts.push({
      x,
      y: lane,
      text,
      color,
      size,
      life: 0.9,
      maxLife: 0.9,
    });
  }

  finishBattle(victory) {
    if (!this.running) return;
    this.stop();
    sound.setBgmMode('lobby');
    sound.duckBgmForSpeech(1400);
    if (victory) sound.victory();
    else sound.defeat();

    const intactSweepers = this.sweepers.filter((sw) => sw.state === 'ready').length;
    const lostSweepers = this.lanes - intactSweepers;
    const stars = !victory ? 0 : lostSweepers === 0 ? 3 : lostSweepers === 1 ? 2 : 1;

    const totalKeys = this.hits + this.misses;
    const accuracy = totalKeys > 0 ? Math.round((this.hits / totalKeys) * 100) : 100;
    const goldReward = victory ? this.stage.rewardGold + stars * 25 : Math.round(this.stage.rewardGold * 0.25);
    const bonusExp = victory ? 35 + this.stage.id * 15 : 10;

    this.callbacks.onBattleEnd?.({
      victory,
      stars,
      intactSweepers,
      goldReward,
      earnedExp: this.earnedExp + bonusExp,
      bonusExp,
      accuracy,
      maxCombo: this.maxCombo,
      kills: this.kills,
    });
  }

  getHudSnapshot() {
    const lockedObj = this.getLockedTargetObj();
    let primaryCode = null;
    const candidateCodes = [];

    if (this.phase === 'combat') {
      if (lockedObj?.prompt) {
        primaryCode = lockedObj.prompt.keys[lockedObj.prompt.progress]?.code || null;
      } else {
        for (const e of this.enemies) {
          if (e.hp > 0 && e.prompt?.keys[0]) {
            candidateCodes.push(e.prompt.keys[0].code);
          }
        }
        if (this.airdrop?.prompt?.keys[0]) {
          candidateCodes.push(this.airdrop.prompt.keys[0].code);
        }
      }
    }

    const cannonRatio = Math.min(1, this.cannonCharge / this.turretDef.chargeTime);
    const activePrompt = lockedObj?.prompt || this.enemies.find((e) => e.hp > 0 && e.prompt)?.prompt || this.airdrop?.prompt || null;
    const activeTargetLabel =
      this.lockedTarget?.kind === 'airdrop'
        ? this.airdrop?.chip?.badge || '空投'
        : lockedObj?.def?.name || null;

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
      activeTargetLabel,
      isLocked: Boolean(lockedObj),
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
    this.callbacks.onHudUpdate?.(this.getHudSnapshot());
  }
}
