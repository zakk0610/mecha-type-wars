// Improved Architecture A Battle Engine (v2):
// - Side-scrolling Tug-of-War (Battle Cats style)
// - Hard Cap (3 units per type, 4 with Iron Wall Lv.3) -> Synchronized Barrage when capped!
// - Per-Key Micro-Feedback (<0.1s Pilot Laser + +1 EXP + multi-key progress NEVER resets!)
// - Zero Prefix Collision across active cards + Boss Golden Interrupt Word
// - v2: Cooldown cards hide prompts; Battle Cats KB parabolic knockback; Boss red-ring shield QTE;
//   Mid-battle parachute Airdrop Supply Crate (3-choice pure-icon chips).

import { MECHA_UNITS, BASE_TURRETS, ENEMY_TYPES, AIRDROP_CHIPS } from '../data/gameData.js';
import { generateUniquePrompt } from '../data/keyboardMap.js';
import { getEvolutionStage, getBaseEvolutionStage } from './storage.js';
import { sound } from './audio.js';

export class BattleEngine {
  constructor(stage, save, renderer, callbacks) {
    this.stage = stage;
    this.save = save;
    this.renderer = renderer;
    this.callbacks = callbacks; // { onHudUpdate, onBattleEnd, onKeyFeedback, onExpGain, onAirdropChoices }

    this.uidCounter = 1;
    this.running = false;
    this.paused = false;
    this.rafId = null;
    this.lastTime = 0;

    // Pilot modifiers
    const st = save.statPointsSpent;
    this.hasTalent = (id) => save.talents.includes(id);

    this.atkMult = 1 + st.atk * 0.06;
    this.defMult = 1 + st.def * 0.06;
    this.cdMult = Math.max(0.55, 1 - st.spd * 0.04);
    this.ecoMult = 1 + st.eco * 0.08;
    this.stunBonus = st.spd * 0.35;
    this.unitCapPerType = this.hasTalent('b3') ? 4 : 3;
    this.baseEvoStage = getBaseEvolutionStage(save.level || 1);

    // Mid-battle airdrop chip modifiers
    this.chipAtkMult = 1.0;
    this.chipCdMult = 1.0;
    this.airdrop = null; // { x, y, targetY, sway }
    this.nextAirdropAt = 18;
    this.pendingChipChoices = null;

    // Turret
    this.turretDef = BASE_TURRETS.find((t) => t.id === save.selectedTurret) || BASE_TURRETS[0];

    // Wallet & Energy
    this.walletLevel = this.hasTalent('c3') ? 3 : 1;
    this.maxWalletLevel = 5;
    this.energy = this.hasTalent('c3') ? 160 : 90;
    this.cannonCharge = this.turretDef.chargeTime * 0.4;

    // Bases
    this.playerBaseMaxHp = Math.round(900 + st.def * 80);
    this.playerBaseHp = this.playerBaseMaxHp;
    this.enemyBaseMaxHp = stage.enemyBaseHp;
    this.enemyBaseHp = stage.enemyBaseHp;
    this.emergencyWaveUsed = false;

    // Entities
    this.allies = [];
    this.enemies = [];
    this.projectiles = [];
    this.beams = [];
    this.particles = [];
    this.floatingTexts = [];

    // Timers & Stats
    this.time = 0;
    this.shakeTimer = 0;
    this.shakeIntensity = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.hits = 0;
    this.misses = 0;
    this.earnedExp = 0;
    this.redOverdriveTimer = 0;
    this.enlargeHint = false;

    // Boss & dynamic BGM tracking
    this.bossSpawned = false;
    this.bossInterrupt = null; // { active, bossUid, prompt, timer, maxTimer }
    this.pinchActive = false;

    // Waves schedule
    this.waveStates = stage.waves.map((w) => ({
      ...w,
      spawned: 0,
      nextSpawnAt: w.delay,
    }));
    this.endlessTimer = 58;

    // Active Unit Cards (2..5 depending on unlocked deck)
    const deckIds = Array.isArray(save.deck) && save.deck.length > 0 ? save.deck : ['shield', 'beam'];
    this.cards = deckIds.map((unitId) => {
      const def = MECHA_UNITS.find((u) => u.id === unitId) || MECHA_UNITS[0];
      const lv = save.unitLevels[def.id] || 1;
      const cost = def.isAce && this.hasTalent('a2') ? Math.round(def.cost * 0.75) : def.cost;
      return {
        def,
        lv,
        evoStage: getEvolutionStage(lv),
        cost,
        cooldown: 0,
        maxCooldown: def.cooldown * this.cdMult,
        prompt: null,
      };
    });

    this.lockedTarget = null; // { kind: 'card', index } | { kind: 'boss' }
    this.assignAllPrompts();
  }

  getMaxEnergy() {
    return Math.round((240 + (this.walletLevel - 1) * 110) * this.ecoMult);
  }

  getEnergyRate() {
    return (16 + (this.walletLevel - 1) * 6.5) * this.ecoMult;
  }

  getWalletUpgradeCost() {
    return 75 + (this.walletLevel - 1) * 65;
  }

  getUsedFirstCodes(excludeCardIdx = -1, includeBoss = true) {
    const used = new Set();
    this.cards.forEach((c, idx) => {
      if (idx !== excludeCardIdx && c.cooldown <= 0 && c.prompt && c.prompt.keys[0]) {
        used.add(c.prompt.keys[0].code);
      }
    });
    if (includeBoss && this.bossInterrupt && this.bossInterrupt.active && this.bossInterrupt.prompt.keys[0]) {
      used.add(this.bossInterrupt.prompt.keys[0].code);
    }
    return used;
  }

  assignAllPrompts() {
    const { lang, difficulty } = this.save.settings;
    this.cards.forEach((c, idx) => {
      if (c.cooldown > 0) {
        c.prompt = null;
        return;
      }
      const used = this.getUsedFirstCodes(idx);
      c.prompt = generateUniquePrompt(lang, difficulty, c.def.weight, used, false);
    });
  }

  refreshCardPrompt(idx) {
    const card = this.cards[idx];
    if (!card || card.cooldown > 0) {
      if (card) card.prompt = null;
      return;
    }
    const { lang, difficulty } = this.save.settings;
    const used = this.getUsedFirstCodes(idx);
    card.prompt = generateUniquePrompt(lang, difficulty, card.def.weight, used, false);
  }

  isPinchActive() {
    const playerLow = this.playerBaseMaxHp > 0 && this.playerBaseHp / this.playerBaseMaxHp <= 0.35;
    const enemyLow = this.enemyBaseMaxHp > 0 && this.enemyBaseHp / this.enemyBaseMaxHp <= 0.25;
    const bossAlive = this.enemies.some((e) => e.isBoss && e.hp > 0);
    return playerLow || enemyLow || bossAlive;
  }

  syncBgmMode() {
    const nextPinch = this.isPinchActive();
    if (nextPinch !== this.pinchActive) {
      this.pinchActive = nextPinch;
      if (!this.paused && this.running) {
        sound.setBgmMode(nextPinch ? 'pinch' : 'battle');
      }
    }
  }

  start() {
    this.running = true;
    this.lastTime = performance.now();
    this.pinchActive = this.isPinchActive();
    sound.unlockAudio();
    sound.setBgmCombo(this.combo);
    sound.startStageBgm(this.stage, this.pinchActive ? 'pinch' : 'battle');
    this.emitHud();
    const tick = (now) => {
      if (!this.running) return;
      const dt = Math.min(0.05, (now - this.lastTime) / 1000);
      this.lastTime = now;
      if (!this.paused) {
        this.update(dt);
      }
      this.renderer.render(this);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stop() {
    this.running = false;
    sound.setBgmCombo(0);
    if (this.rafId) cancelAnimationFrame(this.rafId);
  }

  triggerShake(intensity = 8, duration = 0.25) {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTimer = Math.max(this.shakeTimer, duration);
  }

  // ============================================================
  // Mid-Battle Airdrop Supply Crate (3-Choice Pure-Icon Chips)
  // ============================================================
  spawnAirdrop() {
    this.airdrop = {
      x: 420 + Math.random() * 180,
      y: -36,
      targetY: (this.renderer?.groundY || 258) - 24,
      sway: 0,
    };
    this.spawnText(this.airdrop.x, 76, '📦 空投補給！', '#fde047', 16);
  }

  triggerAirdropSelection() {
    const pool = [...AIRDROP_CHIPS];
    const choices = [];
    while (choices.length < 3 && pool.length > 0) {
      const idx = Math.floor(Math.random() * pool.length);
      choices.push(pool.splice(idx, 1)[0]);
    }
    this.airdrop = null;
    this.pendingChipChoices = choices;
    this.paused = true;
    sound.airdrop();
    sound.setBgmMode('lobby');
    if (this.callbacks.onAirdropChoices) {
      this.callbacks.onAirdropChoices(choices);
    }
  }

  selectAirdropChip(chipId) {
    if (!this.pendingChipChoices) return false;
    const picked = this.pendingChipChoices.find((c) => c.id === chipId);
    if (!picked) return false;

    const gy = this.renderer?.groundY || 258;
    if (chipId === 'atk') {
      this.chipAtkMult *= 1.25;
      this.allies.forEach((a) => {
        a.atk = Math.round(a.atk * 1.25);
      });
      this.spawnText(300, gy - 95, '⚔️ 全軍強化！', '#f87171', 20);
    } else if (chipId === 'energy') {
      this.energy = Math.min(this.getMaxEnergy(), this.energy + 120);
      this.spawnText(160, gy - 95, '⚡ +120！', '#fde047', 20);
    } else if (chipId === 'heal') {
      this.playerBaseHp = Math.min(this.playerBaseMaxHp, this.playerBaseHp + 250);
      this.spawnText(120, gy - 115, '🛡️ 基地修復！', '#4ade80', 20);
    } else if (chipId === 'cd') {
      this.chipCdMult *= 0.8;
      this.cards.forEach((c, idx) => {
        c.maxCooldown = c.def.cooldown * this.cdMult * this.chipCdMult;
        if (c.cooldown > 0) {
          c.cooldown = Math.max(0, c.cooldown * 0.8);
          if (c.cooldown === 0 && !c.prompt) this.refreshCardPrompt(idx);
        }
      });
      this.spawnText(300, gy - 95, '⏳ 出擊加速！', '#38bdf8', 20);
    } else if (chipId === 'overdrive') {
      this.redOverdriveTimer = Math.max(this.redOverdriveTimer, 10.0);
      this.spawnText(340, gy - 95, '🔥 連擊加速！', '#fb923c', 20);
    } else if (chipId === 'cannon') {
      this.cannonCharge = this.turretDef.chargeTime;
      this.spawnText(180, gy - 115, '💥 大砲就緒！', '#c084fc', 20);
    }

    sound.summon(true);
    this.pendingChipChoices = null;
    this.paused = false;
    this.pinchActive = this.isPinchActive();
    sound.setBgmMode(this.pinchActive ? 'pinch' : 'battle');
    this.lastTime = performance.now();
    this.emitHud();
    return true;
  }

  // ============================================================
  // Battle Cats Knockback (KB) Parabolic Bounce Physics
  // ============================================================
  applyKnockback(unit, side, strength = 1.0) {
    if (!unit || unit.hp <= 0) return;
    unit.kbDuration = 0.42;
    unit.kbTimer = 0.42;
    unit.kbVx = (side === 'enemy' ? 195 : -170) * strength;
    unit.kbHeight = 36 * strength;
    unit.kbZ = 0;
    unit.kbRot = 0;
    unit.attackAnim = 0;
    unit.attackCd = Math.max(unit.attackCd, 0.45);
    const baseY = unit.flying ? (this.renderer?.airY || 128) : (this.renderer?.groundY || 258);
    this.spawnExplosion(unit.x, baseY - 22, '#fef08a', 6);
    sound.knockback();
  }

  // ============================================================
  // Keyboard Input Handling (Zero IME switching, Zero Prefix Collision)
  // ============================================================
  handleKeyCode(code) {
    if (!this.running || this.paused) return;

    // Spacebar = Fire Base Fortress Cannon!
    if (code === 'Space') {
      this.fireBaseCannon();
      return;
    }

    // Check if we are currently locked onto a multi-key prompt
    if (this.lockedTarget) {
      const prompt = this.getLockedPrompt();
      if (!prompt) {
        this.lockedTarget = null;
      } else {
        const expected = prompt.keys[prompt.progress];
        if (expected && expected.code === code) {
          this.onCorrectKeystroke(code, prompt);
          return;
        } else {
          this.onWrongKeystroke(code, expected ? expected.code : null);
          return;
        }
      }
    }

    // Not locked yet: check Boss Golden Interrupt first, then ready Unit Cards
    if (this.bossInterrupt && this.bossInterrupt.active) {
      const bp = this.bossInterrupt.prompt;
      if (bp.keys[bp.progress] && bp.keys[bp.progress].code === code) {
        this.lockedTarget = { kind: 'boss' };
        this.onCorrectKeystroke(code, bp);
        return;
      }
    }

    let hasAnyActivePrompt = Boolean(this.bossInterrupt && this.bossInterrupt.active);
    for (let i = 0; i < this.cards.length; i++) {
      const c = this.cards[i];
      if (c.cooldown > 0 || !c.prompt) continue;
      hasAnyActivePrompt = true;
      if (c.prompt.keys[c.prompt.progress]?.code === code) {
        this.lockedTarget = { kind: 'card', index: i };
        this.onCorrectKeystroke(code, c.prompt);
        return;
      }
    }

    // Do not penalize keystrokes if all cards are briefly cooling down
    if (!hasAnyActivePrompt) return;

    // Pressed an unmatched key
    this.onWrongKeystroke(code, null);
  }

  getLockedPrompt() {
    if (!this.lockedTarget) return null;
    if (this.lockedTarget.kind === 'boss') {
      return this.bossInterrupt && this.bossInterrupt.active ? this.bossInterrupt.prompt : null;
    }
    const card = this.cards[this.lockedTarget.index];
    return card && card.cooldown <= 0 ? card.prompt : null;
  }

  onCorrectKeystroke(code, prompt) {
    this.hits += 1;
    this.combo += 1;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.enlargeHint = false;

    if (!this.save.keyStats[code]) this.save.keyStats[code] = { hits: 0, misses: 0 };
    this.save.keyStats[code].hits += 1;

    sound.keyHit(this.combo);
    sound.setBgmCombo(this.combo);
    this.earnedExp += 1;
    this.callbacks.onExpGain(1);

    const energyBonus = 10 + (this.hasTalent('c2') ? 6 : 0);
    this.energy = Math.min(this.getMaxEnergy(), this.energy + energyBonus);
    this.cannonCharge = Math.min(this.turretDef.chargeTime, this.cannonCharge + 0.7);

    this.firePilotLaser();

    if (this.hasTalent('a1') && this.combo > 0 && this.combo % 5 === 0) {
      this.redOverdriveTimer = 5.0;
    }

    prompt.progress += 1;
    this.callbacks.onKeyFeedback(code, true);

    if (prompt.progress >= prompt.keys.length) {
      sound.speak(prompt.speakText, prompt.mode);

      if (this.lockedTarget.kind === 'boss') {
        this.completeBossInterrupt();
      } else {
        this.completeCardPrompt(this.lockedTarget.index);
      }
      this.lockedTarget = null;
    }

    this.emitHud();
  }

  onWrongKeystroke(code, expectedCode) {
    this.misses += 1;
    if (expectedCode) {
      if (!this.save.keyStats[expectedCode]) this.save.keyStats[expectedCode] = { hits: 0, misses: 0 };
      this.save.keyStats[expectedCode].misses += 1;
    }
    sound.keyMiss();

    if (this.hasTalent('c1')) {
      this.enlargeHint = true;
    } else {
      this.combo = 0;
      sound.setBgmCombo(0);
      this.enlargeHint = true;
    }
    this.callbacks.onKeyFeedback(code, false);
    this.emitHud();
  }

  firePilotLaser() {
    const target = this.findNearestEnemy(0, 1000, true);
    const dmg = Math.round((12 + this.save.statPointsSpent.atk * 3) * this.atkMult * this.chipAtkMult);
    const gy = this.renderer?.groundY || 258;
    const ay = this.renderer?.airY || 128;
    if (target) {
      const ty = (target.flying ? ay - 14 : gy - 22) - (target.kbZ || 0);
      this.beams.push({ x1: 20, y1: gy - 110, x2: target.x, y2: ty, color: '#38bdf8', width: 4, life: 0.14, maxLife: 0.14 });
      this.damageEnemy(target, dmg, '#38bdf8');
    } else {
      this.beams.push({ x1: 20, y1: gy - 110, x2: 1000, y2: gy - 60, color: '#38bdf8', width: 4, life: 0.14, maxLife: 0.14 });
      this.damageEnemyBase(Math.round(dmg * 0.5));
    }
  }

  completeCardPrompt(cardIdx) {
    const card = this.cards[cardIdx];
    const activeCount = this.allies.filter((a) => a.typeId === card.def.id).length;

    // 1. Hard Unit Cap (3 or 4) -> Synchronized Barrage!
    if (activeCount >= this.unitCapPerType) {
      this.triggerTypeOverdrive(card.def.id);
      this.refreshCardPrompt(cardIdx);
      return;
    }

    // 2. Enough energy & off cooldown -> Summon new Mecha & enter cooldown (hiding prompt until ready!)
    if (this.energy >= card.cost && card.cooldown <= 0) {
      this.energy -= card.cost;
      card.cooldown = card.maxCooldown;
      card.prompt = null; // Cooldown card does not show a typing prompt!
      this.spawnAlly(card);
      sound.summon(card.def.isAce);
      if (card.def.isAce) {
        this.triggerShake(10, 0.3);
        this.spawnText(140, (this.renderer?.groundY || 258) - 80, '🌟 戰皇出擊！', '#facc15', 20);
      }
      if (activeCount > 0) {
        this.triggerTypeOverdrive(card.def.id, true);
      }
      return;
    }

    // 3. Not enough energy yet -> grant bonus energy + mini barrage so typing never feels wasted
    const boost = 24;
    this.energy = Math.min(this.getMaxEnergy(), this.energy + boost);
    this.spawnText(90, (this.renderer?.groundY || 258) - 70, `+${boost}⚡`, '#fde047', 15);
    if (activeCount > 0) {
      this.triggerTypeOverdrive(card.def.id, true);
    }
    this.refreshCardPrompt(cardIdx);
  }

  triggerTypeOverdrive(typeId, mini = false) {
    const units = this.allies.filter((a) => a.typeId === typeId);
    if (units.length === 0) return;

    const bonusMult = (mini ? 1.0 : 1.45) * (this.hasTalent('a3') ? 1.45 : 1.0);
    if (!mini) {
      sound.overdrive();
      this.triggerShake(7, 0.2);
    }

    const gy = this.renderer?.groundY || 258;
    const ay = this.renderer?.airY || 128;

    units.forEach((u) => {
      u.overdriveTimer = mini ? 1.2 : 2.8;
      u.attackAnim = 1;
      const target = this.findNearestEnemy(u.x, u.range + 180, u.antiAir);
      if (target) {
        const dmg = Math.round(u.atk * bonusMult);
        const uy = gy - 26 - (u.kbZ || 0);
        const ty = (target.flying ? ay - 14 : gy - 22) - (target.kbZ || 0);
        this.beams.push({ x1: u.x + 12, y1: uy, x2: target.x, y2: ty, color: '#facc15', width: mini ? 5 : 9, life: 0.24, maxLife: 0.24 });
        if (u.aoe) {
          this.enemies.forEach((e) => {
            if (Math.abs(e.x - target.x) <= (u.aoeRadius || 75) && (u.antiAir || !e.flying)) {
              this.damageEnemy(e, dmg, '#facc15');
            }
          });
        } else {
          this.damageEnemy(target, dmg, '#facc15');
        }
      } else {
        this.damageEnemyBase(Math.round(u.atk * bonusMult * 0.7));
      }
    });

    if (!mini) {
      const lead = units[0];
      this.spawnText(lead.x, gy - 82, '⚡ 全體齊射！', '#fde047', 18);
    }
  }

  completeBossInterrupt() {
    if (!this.bossInterrupt) return;
    const boss = this.enemies.find((e) => e.uid === this.bossInterrupt.bossUid);
    this.bossInterrupt.active = false;
    sound.bossBreak();
    this.triggerShake(16, 0.4);

    if (boss) {
      const gy = this.renderer?.groundY || 258;
      boss.charging = false;
      boss.chargeTimer = 11;
      boss.freezeTimer = Math.max(boss.freezeTimer, 3.8 + this.stunBonus);
      this.applyKnockback(boss, 'enemy', 1.25);
      this.damageEnemy(boss, Math.round(boss.maxHp * 0.15), '#facc15');
      this.spawnText(boss.x, gy - 110, '💥 破盾暈眩！', '#fde047', 22);
      this.spawnExplosion(boss.x, gy - 42, '#ef4444', 18);
      this.spawnExplosion(boss.x, gy - 42, '#facc15', 18);
    }
  }

  // ============================================================
  // Wallet Upgrade & Base Cannon
  // ============================================================
  upgradeWallet() {
    if (this.walletLevel >= this.maxWalletLevel) return false;
    const cost = this.getWalletUpgradeCost();
    if (this.energy < cost) return false;
    this.energy -= cost;
    this.walletLevel += 1;
    sound.summon(false);
    this.spawnText(80, (this.renderer?.groundY || 258) - 120, `🔋 能量爐 ${this.walletLevel} 級！`, '#4ade80', 17);
    this.emitHud();
    return true;
  }

  fireBaseCannon() {
    if (this.cannonCharge < this.turretDef.chargeTime) return false;
    this.cannonCharge = 0;
    sound.cannon(this.turretDef.id);
    this.triggerShake(14, 0.35);

    const gy = this.renderer?.groundY || 258;
    const dmg = Math.round(this.turretDef.baseDmg * this.defMult * this.atkMult * this.chipAtkMult);
    this.beams.push({
      x1: 20,
      y1: gy - 112,
      x2: 990,
      y2: gy - 45,
      color: this.turretDef.color,
      width: 28,
      life: 0.42,
      maxLife: 0.42,
    });

    this.enemies.forEach((e) => {
      if (this.turretDef.id === 'knockback') {
        this.applyKnockback(e, 'enemy', e.isBoss ? 0.9 : 1.5);
        this.damageEnemy(e, dmg, '#38bdf8');
      } else if (this.turretDef.id === 'freeze') {
        e.freezeTimer = Math.max(e.freezeTimer, 4.0 + this.stunBonus);
        this.damageEnemy(e, dmg, '#22d3ee');
      } else {
        const bonus = e.armored || e.isBoss ? 1.8 : 1.0;
        this.damageEnemy(e, Math.round(dmg * bonus), '#f97316');
      }
    });

    this.spawnText(380, 120, `${this.turretDef.icon} ${this.turretDef.name}！`, this.turretDef.color, 22);
    this.emitHud();
    return true;
  }

  // ============================================================
  // Spawning & Main Simulation Loop
  // ============================================================
  spawnAlly(card) {
    const def = card.def;
    const lvMult = 1 + (card.lv - 1) * 0.14;
    const hpBoost = def.id === 'shield' ? this.defMult : 1;
    const maxHp = Math.round(def.baseHp * lvMult * hpBoost);
    const kbCount = def.kbCount || 2;
    this.allies.push({
      uid: this.uidCounter++,
      typeId: def.id,
      x: 42,
      yJitter: (Math.random() - 0.5) * 14,
      hp: maxHp,
      maxHp,
      atk: Math.round(def.baseAtk * lvMult * this.atkMult * this.chipAtkMult),
      range: def.range,
      speed: def.speed,
      attackInterval: def.attackInterval,
      attackCd: 0.2,
      attackAnim: 0,
      aoe: def.aoe,
      aoeRadius: def.aoeRadius || 60,
      antiAir: def.antiAir,
      slowEffect: def.slowEffect || 0,
      color: def.color,
      accent: def.accent,
      scale: def.scale,
      evoStage: card.evoStage,
      overdriveTimer: 0,
      survivedOnce: false,
      invulnTimer: 0,
      kbCount,
      kbRemaining: kbCount - 1,
      nextKbHp: maxHp * ((kbCount - 1) / kbCount),
      kbTimer: 0,
      kbDuration: 0.42,
      kbVx: 0,
      kbHeight: 0,
      kbZ: 0,
      kbRot: 0,
    });
  }

  spawnEnemy(typeKey, scaleBoost = 1.0, isStageBoss = false) {
    const def = ENEMY_TYPES[typeKey] || ENEMY_TYPES.cube;
    const maxHp = Math.round(def.hp * scaleBoost * (isStageBoss && !def.isBoss ? 2.4 : 1));
    const kbCount = isStageBoss ? Math.max(def.kbCount || 2, 3) : (def.kbCount || 2);
    const e = {
      uid: this.uidCounter++,
      typeId: def.id,
      x: 955,
      yJitter: (Math.random() - 0.5) * 14,
      hp: maxHp,
      maxHp,
      atk: Math.round(def.atk * (isStageBoss && !def.isBoss ? 1.35 : 1)),
      range: def.range,
      speed: def.speed,
      attackInterval: def.attackInterval,
      attackCd: 0.4,
      attackAnim: 0,
      aoe: def.aoe || false,
      aoeRadius: def.aoeRadius || 50,
      flying: def.flying || false,
      armored: def.armored || false,
      reward: def.reward,
      color: def.color,
      accent: def.accent,
      scale: def.scale * (isStageBoss && !def.isBoss ? 1.28 : 1),
      isBoss: def.isBoss || isStageBoss,
      freezeTimer: 0,
      slowTimer: 0,
      charging: false,
      chargeTimer: 7.5,
      kbCount,
      kbRemaining: kbCount - 1,
      nextKbHp: maxHp * ((kbCount - 1) / kbCount),
      kbTimer: 0,
      kbDuration: 0.42,
      kbVx: 0,
      kbHeight: 0,
      kbZ: 0,
      kbRot: 0,
    };
    this.enemies.push(e);
    return e;
  }

  update(dt) {
    this.time += dt;
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    if (this.redOverdriveTimer > 0) this.redOverdriveTimer = Math.max(0, this.redOverdriveTimer - dt);
    this.syncBgmMode();

    // Passive energy & cannon charge
    this.energy = Math.min(this.getMaxEnergy(), this.energy + this.getEnergyRate() * dt);
    this.cannonCharge = Math.min(this.turretDef.chargeTime, this.cannonCharge + dt);

    // Card cooldowns (refresh prompt the moment cooldown finishes!)
    let promptChanged = false;
    this.cards.forEach((c, idx) => {
      if (c.cooldown > 0) {
        c.cooldown = Math.max(0, c.cooldown - dt);
        if (c.cooldown === 0 && !c.prompt) {
          this.refreshCardPrompt(idx);
          promptChanged = true;
        }
      }
    });

    // Mid-battle Airdrop Supply Crate
    if (!this.airdrop && !this.pendingChipChoices && this.time >= this.nextAirdropAt) {
      this.nextAirdropAt = this.time + 28;
      this.spawnAirdrop();
    }
    if (this.airdrop) {
      this.airdrop.y += 95 * dt;
      this.airdrop.sway += dt * 4;
      if (this.airdrop.y >= this.airdrop.targetY) {
        this.triggerAirdropSelection();
        return;
      }
    }

    // Wave spawner
    this.waveStates.forEach((w) => {
      if (w.spawned < w.count && this.time >= w.nextSpawnAt) {
        this.spawnEnemy(w.type);
        w.spawned += 1;
        w.nextSpawnAt = this.time + w.interval;
      }
    });
    if (this.time >= this.endlessTimer) {
      this.endlessTimer += 6.5;
      const pool = this.stage.waves.map((w) => w.type);
      this.spawnEnemy(pool[Math.floor(Math.random() * pool.length)]);
    }

    // Update Boss Red-Ring QTE Interrupt timer
    if (this.bossInterrupt && this.bossInterrupt.active) {
      this.bossInterrupt.timer -= dt;
      const boss = this.enemies.find((e) => e.uid === this.bossInterrupt.bossUid);
      if (!boss || boss.hp <= 0) {
        this.bossInterrupt.active = false;
        if (this.lockedTarget?.kind === 'boss') this.lockedTarget = null;
      } else if (this.bossInterrupt.timer <= 0) {
        this.bossInterrupt.active = false;
        if (this.lockedTarget?.kind === 'boss') this.lockedTarget = null;
        boss.charging = false;
        boss.chargeTimer = 10;
        sound.explosion();
        this.triggerShake(12, 0.3);
        this.allies.forEach((a) => {
          if (Math.abs(a.x - boss.x) < 220) {
            this.applyKnockback(a, 'ally', 1.15);
            this.damageAlly(a, Math.round(boss.atk * 0.8));
          }
        });
        this.spawnText(boss.x, (this.renderer?.groundY || 258) - 95, '💢 魔王震波！', '#f87171', 18);
      }
    }

    // Update Allies
    const aspdMult = this.redOverdriveTimer > 0 ? 1.3 : 1.0;
    const gy = this.renderer?.groundY || 258;
    for (const a of this.allies) {
      if (a.attackAnim > 0) a.attackAnim = Math.max(0, a.attackAnim - dt * 4);
      if (a.overdriveTimer > 0) a.overdriveTimer = Math.max(0, a.overdriveTimer - dt);
      if (a.invulnTimer > 0) a.invulnTimer = Math.max(0, a.invulnTimer - dt);

      if (a.kbTimer > 0) {
        a.kbTimer = Math.max(0, a.kbTimer - dt);
        const prog = 1 - a.kbTimer / a.kbDuration;
        a.x = Math.max(35, Math.min(955, a.x + a.kbVx * dt));
        a.kbZ = Math.sin(prog * Math.PI) * a.kbHeight;
        a.kbRot = -Math.sin(prog * Math.PI) * 0.45;
        if (a.kbTimer === 0) {
          a.kbZ = 0;
          a.kbRot = 0;
        }
        continue;
      }

      if (a.attackCd > 0) a.attackCd -= dt * aspdMult;

      const target = this.findNearestEnemy(a.x, a.range, a.antiAir);
      const canHitEnemyBase = 965 - a.x <= a.range;

      if (target || canHitEnemyBase) {
        if (a.attackCd <= 0) {
          a.attackCd = a.attackInterval;
          a.attackAnim = 1;
          if (target) {
            this.performAllyAttack(a, target);
          } else {
            this.damageEnemyBase(a.atk);
            this.spawnExplosion(965, gy - 40, a.color, 5);
          }
        }
      } else {
        a.x = Math.min(965, a.x + a.speed * dt);
      }
    }

    // Update Enemies
    for (const e of this.enemies) {
      if (e.attackAnim > 0) e.attackAnim = Math.max(0, e.attackAnim - dt * 4);

      if (e.kbTimer > 0) {
        e.kbTimer = Math.max(0, e.kbTimer - dt);
        const prog = 1 - e.kbTimer / e.kbDuration;
        e.x = Math.max(35, Math.min(955, e.x + e.kbVx * dt));
        e.kbZ = Math.sin(prog * Math.PI) * e.kbHeight;
        e.kbRot = Math.sin(prog * Math.PI) * 0.45;
        if (e.kbTimer === 0) {
          e.kbZ = 0;
          e.kbRot = 0;
        }
        continue;
      }

      if (e.freezeTimer > 0) {
        e.freezeTimer = Math.max(0, e.freezeTimer - dt);
        continue;
      }
      if (e.slowTimer > 0) e.slowTimer = Math.max(0, e.slowTimer - dt);
      const speedMult = e.slowTimer > 0 ? 0.52 : 1.0;
      if (e.attackCd > 0) e.attackCd -= dt * speedMult;

      // Boss Red-Ring QTE trigger!
      if (e.isBoss && !e.charging && (!this.bossInterrupt || !this.bossInterrupt.active)) {
        e.chargeTimer -= dt;
        if (e.chargeTimer <= 0) {
          e.charging = true;
          const { lang, difficulty } = this.save.settings;
          const used = this.getUsedFirstCodes(-1, false);
          const prompt = generateUniquePrompt(lang, difficulty, 3, used, true);
          this.bossInterrupt = {
            active: true,
            bossUid: e.uid,
            prompt,
            timer: 10.5,
            maxTimer: 10.5,
          };
          sound.bossSpawn();
          this.emitHud();
        }
      }

      const rangedTarget = this.findNearestAlly(e.x, e.range);
      const canHitPlayerBase = e.x - 35 <= e.range;

      if (rangedTarget || canHitPlayerBase) {
        if (e.attackCd <= 0) {
          e.attackCd = e.attackInterval;
          e.attackAnim = 1;
          if (rangedTarget) {
            if (e.aoe) {
              this.allies.forEach((a) => {
                if (Math.abs(a.x - rangedTarget.x) <= e.aoeRadius) {
                  this.damageAlly(a, e.atk);
                }
              });
              this.spawnExplosion(rangedTarget.x, gy - 22, '#f43f5e', 7);
            } else {
              this.damageAlly(rangedTarget, e.atk);
            }
          } else {
            this.damagePlayerBase(e.atk);
          }
        }
      } else {
        e.x = Math.max(35, e.x - e.speed * speedMult * dt);
      }
    }

    // Cleanup dead units
    this.allies = this.allies.filter((a) => a.hp > 0);
    this.enemies = this.enemies.filter((e) => e.hp > 0);

    // Update projectiles, beams, particles, floating texts
    for (const p of this.projectiles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
    }
    this.projectiles = this.projectiles.filter((p) => p.life > 0);

    for (const b of this.beams) b.life -= dt;
    this.beams = this.beams.filter((b) => b.life > 0);

    for (const pt of this.particles) {
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 220 * dt;
      pt.life -= dt;
    }
    this.particles = this.particles.filter((pt) => pt.life > 0);

    for (const ft of this.floatingTexts) {
      ft.y -= 28 * dt;
      ft.life -= dt;
    }
    this.floatingTexts = this.floatingTexts.filter((ft) => ft.life > 0);

    if (promptChanged || Math.floor(this.time * 8) !== Math.floor((this.time - dt) * 8)) {
      this.emitHud();
    }
  }

  performAllyAttack(a, target) {
    const gy = this.renderer?.groundY || 258;
    const ay = this.renderer?.airY || 128;
    const uy = gy - 24;
    const ty = (target.flying ? ay - 14 : gy - 22) - (target.kbZ || 0);

    if (a.typeId === 'beam' || a.typeId === 'funnel' || a.typeId === 'ace') {
      sound.laser();
      this.beams.push({
        x1: a.x + 14,
        y1: uy,
        x2: target.x,
        y2: ty,
        color: a.typeId === 'ace' ? '#f43f5e' : a.accent,
        width: a.typeId === 'ace' ? 8 : 4,
        life: 0.16,
        maxLife: 0.16,
      });
    } else if (a.typeId === 'missile') {
      sound.explosion();
      this.spawnExplosion(target.x, ty, '#f97316', 10);
    }

    if (a.aoe) {
      this.enemies.forEach((e) => {
        if (Math.abs(e.x - target.x) <= a.aoeRadius && (a.antiAir || !e.flying)) {
          this.damageEnemy(e, a.atk, a.color);
          if (a.slowEffect > 0) e.slowTimer = Math.max(e.slowTimer, a.slowEffect);
        }
      });
    } else {
      this.damageEnemy(target, a.atk, a.color);
      if (a.slowEffect > 0) target.slowTimer = Math.max(target.slowTimer, a.slowEffect);
    }
  }

  findNearestEnemy(fromX, range, canHitAir) {
    let best = null;
    let bestDist = Infinity;
    for (const e of this.enemies) {
      if (e.hp <= 0 || e.kbTimer > 0) continue;
      if (e.flying && !canHitAir) continue;
      const dist = e.x - fromX;
      if (dist >= -35 && dist <= range && dist < bestDist) {
        bestDist = dist;
        best = e;
      }
    }
    return best;
  }

  findNearestAlly(fromX, range) {
    let best = null;
    let bestDist = Infinity;
    for (const a of this.allies) {
      if (a.hp <= 0 || a.kbTimer > 0) continue;
      const dist = fromX - a.x;
      if (dist >= -30 && dist <= range && dist < bestDist) {
        bestDist = dist;
        best = a;
      }
    }
    return best;
  }

  damageEnemy(e, rawDmg, _color = '#ffffff') {
    if (e.hp <= 0) return;
    const dmg = e.armored ? Math.max(4, Math.round(rawDmg * 0.72)) : rawDmg;
    e.hp -= dmg;

    // Battle Cats KB threshold check!
    while (e.hp > 0 && e.kbRemaining > 0 && e.hp <= e.nextKbHp) {
      e.kbRemaining -= 1;
      e.nextKbHp = e.maxHp * (e.kbRemaining / e.kbCount);
      this.applyKnockback(e, 'enemy', e.isBoss ? 0.85 : 1.0);
    }

    if (e.hp <= 0) {
      const gy = this.renderer?.groundY || 258;
      const ay = this.renderer?.airY || 128;
      this.energy = Math.min(this.getMaxEnergy(), this.energy + e.reward);
      this.spawnExplosion(e.x, e.flying ? ay - 12 : gy - 22, e.color, e.isBoss ? 22 : 9);
      this.spawnText(e.x, (e.flying ? ay : gy) - 42, `+${e.reward}⚡`, '#fde047', 14);
    }
  }

  damageAlly(a, dmg) {
    if (a.invulnTimer > 0 || a.hp <= 0) return;
    a.hp -= dmg;

    // Battle Cats KB threshold check for allies!
    while (a.hp > 0 && a.kbRemaining > 0 && a.hp <= a.nextKbHp) {
      a.kbRemaining -= 1;
      a.nextKbHp = a.maxHp * (a.kbRemaining / a.kbCount);
      this.applyKnockback(a, 'ally', 0.9);
    }

    if (a.hp <= 0 && a.typeId === 'shield' && !a.survivedOnce && this.hasTalent('b1') && Math.random() < 0.35) {
      a.hp = 1;
      a.survivedOnce = true;
      a.invulnTimer = 1.5;
      this.spawnText(a.x, (this.renderer?.groundY || 258) - 58, '🛡️ 撐住了！', '#38bdf8', 15);
    }
  }

  damageEnemyBase(dmg) {
    if (this.enemyBaseHp <= 0) return;
    this.enemyBaseHp = Math.max(0, this.enemyBaseHp - dmg);

    if (!this.bossSpawned && this.stage.bossTriggerRatio > 0 && this.enemyBaseHp / this.enemyBaseMaxHp <= this.stage.bossTriggerRatio) {
      this.bossSpawned = true;
      sound.bossSpawn();
      this.triggerShake(16, 0.45);
      this.allies.forEach((a) => {
        this.applyKnockback(a, 'ally', 1.4);
      });
      this.spawnEnemy(this.stage.bossType || 'boss', this.stage.bossScaleBoost || 1.0, true);
      this.spawnText(560, 115, '⚠️ 大魔王登場！', '#f43f5e', 24);
    }

    if (this.enemyBaseHp <= 0) {
      this.finishBattle(true);
    } else {
      this.syncBgmMode();
    }
  }

  damagePlayerBase(dmg) {
    if (this.playerBaseHp <= 0) return;
    this.playerBaseHp = Math.max(0, this.playerBaseHp - dmg);
    this.triggerShake(6, 0.16);

    if (!this.emergencyWaveUsed && this.hasTalent('b2') && this.playerBaseHp / this.playerBaseMaxHp <= 0.4) {
      this.emergencyWaveUsed = true;
      sound.cannon('knockback');
      this.triggerShake(14, 0.35);
      this.enemies.forEach((e) => {
        this.applyKnockback(e, 'enemy', 1.6);
      });
      this.spawnText(260, 125, '🛡️ 基地震退！', '#38bdf8', 20);
    }

    if (this.playerBaseHp <= 0) {
      this.finishBattle(false);
    } else {
      this.syncBgmMode();
    }
  }

  finishBattle(victory) {
    this.stop();
    sound.setBgmMode('lobby');
    sound.duckBgmForSpeech(1400);
    if (victory) sound.victory();
    else sound.defeat();

    const accuracy = this.hits + this.misses > 0 ? Math.round((this.hits / (this.hits + this.misses)) * 100) : 100;
    let stars = 0;
    if (victory) {
      stars = 1;
      if (this.playerBaseHp / this.playerBaseMaxHp >= 0.6) stars += 1;
      if (accuracy >= 75) stars += 1;
    }

    const goldReward = victory ? this.stage.rewardGold : Math.round(this.stage.rewardGold * 0.3);
    const bonusExp = victory ? 20 + this.stage.id * 8 : 5;

    this.callbacks.onBattleEnd({
      victory,
      stars,
      goldReward,
      earnedExp: this.earnedExp + bonusExp,
      bonusExp,
      hits: this.hits,
      misses: this.misses,
      accuracy,
      maxCombo: this.maxCombo,
    });
  }

  spawnExplosion(x, y, color, count = 8) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 40 + Math.random() * 140;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 60,
        color,
        size: 3 + Math.random() * 4,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.6,
      });
    }
  }

  spawnText(x, y, text, color = '#fff', size = 15) {
    this.floatingTexts.push({ x, y, text, color, size, life: 1.0, maxLife: 1.0 });
  }

  emitHud() {
    const primaryPrompt = this.getLockedPrompt();
    const primaryCode = primaryPrompt ? primaryPrompt.keys[primaryPrompt.progress]?.code : null;
    const candidateCodes = new Set();

    if (this.bossInterrupt && this.bossInterrupt.active) {
      const bc = this.bossInterrupt.prompt.keys[this.bossInterrupt.prompt.progress]?.code;
      if (bc) candidateCodes.add(bc);
    }
    this.cards.forEach((c) => {
      if (c.cooldown > 0 || !c.prompt) return;
      const cc = c.prompt.keys[c.prompt.progress]?.code;
      if (cc) candidateCodes.add(cc);
    });

    this.callbacks.onHudUpdate({
      energy: Math.floor(this.energy),
      maxEnergy: this.getMaxEnergy(),
      walletLevel: this.walletLevel,
      maxWalletLevel: this.maxWalletLevel,
      walletCost: this.getWalletUpgradeCost(),
      cannonRatio: Math.min(1, this.cannonCharge / this.turretDef.chargeTime),
      cannonReady: this.cannonCharge >= this.turretDef.chargeTime,
      turretDef: this.turretDef,
      playerBaseHp: Math.ceil(this.playerBaseHp),
      playerBaseMaxHp: this.playerBaseMaxHp,
      enemyBaseHp: Math.ceil(this.enemyBaseHp),
      enemyBaseMaxHp: this.enemyBaseMaxHp,
      combo: this.combo,
      unitCapPerType: this.unitCapPerType,
      cards: this.cards.map((c, idx) => ({
        ...c,
        activeCount: this.allies.filter((a) => a.typeId === c.def.id).length,
        isLocked: this.lockedTarget?.kind === 'card' && this.lockedTarget.index === idx,
        canAfford: this.energy >= c.cost && c.cooldown <= 0,
        cdRatio: c.maxCooldown > 0 ? Math.min(1, c.cooldown / c.maxCooldown) : 0,
      })),
      primaryCode,
      candidateCodes,
      enlargeHint: this.enlargeHint,
    });
  }
}
