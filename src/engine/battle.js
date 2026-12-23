// Improved Architecture A Battle Engine:
// - Side-scrolling Tug-of-War (Battle Cats style)
// - Hard Cap (3 units per type, 4 with Iron Wall Lv.3) -> Overdrive Barrage when capped!
// - Per-Key Micro-Feedback (<0.1s Pilot Laser + +1 EXP + multi-key progress NEVER resets!)
// - Zero Prefix Collision across all 5 unit cards + Boss Golden Interrupt Word

import { MECHA_UNITS, BASE_TURRETS, ENEMY_TYPES } from '../data/gameData.js';
import { generateUniquePrompt } from '../data/keyboardMap.js';
import { getEvolutionStage } from './storage.js';
import { sound } from './audio.js';

export class BattleEngine {
  constructor(stage, save, renderer, callbacks) {
    this.stage = stage;
    this.save = save;
    this.renderer = renderer;
    this.callbacks = callbacks; // { onHudUpdate, onBattleEnd, onKeyFeedback, onExpGain }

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

    // Boss tracking
    this.bossSpawned = false;
    this.bossInterrupt = null; // { active, bossUid, prompt, timer, maxTimer }

    // Waves schedule
    this.waveStates = stage.waves.map((w) => ({
      ...w,
      spawned: 0,
      nextSpawnAt: w.delay,
    }));
    this.endlessTimer = 58;

    // 5 Unit Cards
    this.cards = save.deck.map((unitId) => {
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
      if (idx !== excludeCardIdx && c.prompt && c.prompt.keys[0]) {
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
      const used = this.getUsedFirstCodes(idx);
      c.prompt = generateUniquePrompt(lang, difficulty, c.def.weight, used, false);
    });
  }

  refreshCardPrompt(idx) {
    const { lang, difficulty } = this.save.settings;
    const used = this.getUsedFirstCodes(idx);
    this.cards[idx].prompt = generateUniquePrompt(lang, difficulty, this.cards[idx].def.weight, used, false);
  }

  start() {
    this.running = true;
    this.lastTime = performance.now();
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
    if (this.rafId) cancelAnimationFrame(this.rafId);
  }

  triggerShake(intensity = 8, duration = 0.25) {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTimer = Math.max(this.shakeTimer, duration);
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

    // Not locked yet: check Boss Golden Interrupt first, then 5 Unit Cards
    if (this.bossInterrupt && this.bossInterrupt.active) {
      const bp = this.bossInterrupt.prompt;
      if (bp.keys[bp.progress] && bp.keys[bp.progress].code === code) {
        this.lockedTarget = { kind: 'boss' };
        this.onCorrectKeystroke(code, bp);
        return;
      }
    }

    for (let i = 0; i < this.cards.length; i++) {
      const c = this.cards[i];
      if (c.prompt && c.prompt.keys[c.prompt.progress]?.code === code) {
        this.lockedTarget = { kind: 'card', index: i };
        this.onCorrectKeystroke(code, c.prompt);
        return;
      }
    }

    // Pressed an unmatched key
    this.onWrongKeystroke(code, null);
  }

  getLockedPrompt() {
    if (!this.lockedTarget) return null;
    if (this.lockedTarget.kind === 'boss') {
      return this.bossInterrupt && this.bossInterrupt.active ? this.bossInterrupt.prompt : null;
    }
    const card = this.cards[this.lockedTarget.index];
    return card ? card.prompt : null;
  }

  onCorrectKeystroke(code, prompt) {
    this.hits += 1;
    this.combo += 1;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.enlargeHint = false;

    // Track per-key accuracy
    if (!this.save.keyStats[code]) this.save.keyStats[code] = { hits: 0, misses: 0 };
    this.save.keyStats[code].hits += 1;

    // 1. Immediate Micro-Feedback (<0.1s): Chime + Pilot Charge Laser + +1 EXP + Bonus Energy!
    sound.keyHit(this.combo);
    this.earnedExp += 1;
    this.callbacks.onExpGain(1);

    const energyBonus = 10 + (this.hasTalent('c2') ? 6 : 0);
    this.energy = Math.min(this.getMaxEnergy(), this.energy + energyBonus);
    this.cannonCharge = Math.min(this.turretDef.chargeTime, this.cannonCharge + 0.7);

    // Fire crisp Pilot Charge Laser at nearest enemy!
    this.firePilotLaser();

    // Red Overdrive Talent (a1): 5-combo triggers +30% ASPD for 5s!
    if (this.hasTalent('a1') && this.combo > 0 && this.combo % 5 === 0) {
      this.redOverdriveTimer = 5.0;
      this.spawnText(150, 120, '🔥 連擊紅光覺醒！', '#f87171', 18);
    }

    prompt.progress += 1;
    this.callbacks.onKeyFeedback(code, true);

    // Check if prompt completed!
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

    // Talent c1 (Error Shield): keep combo & enlarge next key hint!
    if (this.hasTalent('c1')) {
      this.enlargeHint = true;
    } else {
      this.combo = 0;
      this.enlargeHint = true;
    }
    this.callbacks.onKeyFeedback(code, false);
    this.emitHud();
  }

  firePilotLaser() {
    const target = this.findNearestEnemy(0, 1000, true);
    const dmg = Math.round((12 + this.save.statPointsSpent.atk * 3) * this.atkMult);
    if (target) {
      const ty = target.flying ? this.renderer.airY - 14 : this.renderer.groundY - 22;
      this.beams.push({ x1: 20, y1: this.renderer.groundY - 110, x2: target.x, y2: ty, color: '#38bdf8', width: 4, life: 0.14, maxLife: 0.14 });
      this.damageEnemy(target, dmg, '#38bdf8');
    } else {
      this.beams.push({ x1: 20, y1: this.renderer.groundY - 110, x2: 1000, y2: this.renderer.groundY - 60, color: '#38bdf8', width: 4, life: 0.14, maxLife: 0.14 });
      this.damageEnemyBase(Math.round(dmg * 0.5));
    }
  }

  completeCardPrompt(cardIdx) {
    const card = this.cards[cardIdx];
    const activeCount = this.allies.filter((a) => a.typeId === card.def.id).length;

    // 1. Hard Unit Cap (3 or 4) -> OVERDRIVE BARRAGE!
    if (activeCount >= this.unitCapPerType) {
      this.triggerTypeOverdrive(card.def.id);
      this.refreshCardPrompt(cardIdx);
      return;
    }

    // 2. If enough energy & off cooldown -> Summon new Mecha + also fire synchronized burst!
    if (this.energy >= card.cost && card.cooldown <= 0) {
      this.energy -= card.cost;
      card.cooldown = card.maxCooldown;
      this.spawnAlly(card);
      sound.summon(card.def.isAce);
      if (card.def.isAce) {
        this.triggerShake(10, 0.3);
        this.spawnText(140, this.renderer.groundY - 80, `🌟 ${card.def.name} 出擊！`, '#facc15', 20);
      }
      // Existing units of same type also get mini boost shot!
      if (activeCount > 0) {
        this.triggerTypeOverdrive(card.def.id, true);
      }
    } else {
      // Not enough energy/CD yet -> give extra energy boost + overdrive existing units so typing NEVER feels wasted!
      const boost = 24;
      this.energy = Math.min(this.getMaxEnergy(), this.energy + boost);
      this.spawnText(90, this.renderer.groundY - 70, `+${boost}⚡ 充能！`, '#fde047', 15);
      if (activeCount > 0) {
        this.triggerTypeOverdrive(card.def.id, true);
      }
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

    units.forEach((u) => {
      u.overdriveTimer = mini ? 1.2 : 2.8;
      u.attackAnim = 1;
      const target = this.findNearestEnemy(u.x, u.range + 180, u.antiAir);
      if (target) {
        const dmg = Math.round(u.atk * bonusMult);
        const uy = this.renderer.groundY - 26;
        const ty = target.flying ? this.renderer.airY - 14 : this.renderer.groundY - 22;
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
      this.spawnText(lead.x, this.renderer.groundY - 82, '⚡ 超載齊射 OVERDRIVE!', '#fde047', 18);
    }
  }

  completeBossInterrupt() {
    if (!this.bossInterrupt) return;
    const boss = this.enemies.find((e) => e.uid === this.bossInterrupt.bossUid);
    this.bossInterrupt.active = false;
    sound.bossBreak();
    this.triggerShake(14, 0.35);

    if (boss) {
      boss.charging = false;
      boss.chargeTimer = 11;
      boss.freezeTimer = Math.max(boss.freezeTimer, 3.5 + this.stunBonus);
      boss.x = Math.min(930, boss.x + 110);
      this.damageEnemy(boss, Math.round(boss.maxHp * 0.14), '#facc15');
      this.spawnText(boss.x, this.renderer.groundY - 105, '💥 破盾斷招！全軍反推！', '#fde047', 22);
      this.spawnExplosion(boss.x, this.renderer.groundY - 35, '#facc15', 24);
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
    this.spawnText(80, this.renderer.groundY - 120, `🔋 能量爐 Lv.${this.walletLevel}！`, '#4ade80', 17);
    this.emitHud();
    return true;
  }

  fireBaseCannon() {
    if (this.cannonCharge < this.turretDef.chargeTime) return false;
    this.cannonCharge = 0;
    sound.cannon(this.turretDef.id);
    this.triggerShake(14, 0.35);

    const dmg = Math.round(this.turretDef.baseDmg * this.defMult * this.atkMult);
    this.beams.push({
      x1: 20,
      y1: this.renderer.groundY - 112,
      x2: 990,
      y2: this.renderer.groundY - 45,
      color: this.turretDef.color,
      width: 28,
      life: 0.42,
      maxLife: 0.42,
    });

    this.enemies.forEach((e) => {
      if (this.turretDef.id === 'knockback') {
        e.x = Math.min(940, e.x + (e.isBoss ? 75 : 175));
        this.damageEnemy(e, dmg, '#38bdf8');
      } else if (this.turretDef.id === 'freeze') {
        e.freezeTimer = Math.max(e.freezeTimer, 4.0 + this.stunBonus);
        this.damageEnemy(e, dmg, '#22d3ee');
      } else {
        // Pierce
        const bonus = e.armored || e.isBoss ? 1.8 : 1.0;
        this.damageEnemy(e, Math.round(dmg * bonus), '#f97316');
      }
    });

    this.spawnText(380, 120, `${this.turretDef.icon} ${this.turretDef.name} 發射！`, this.turretDef.color, 22);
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
    this.allies.push({
      uid: this.uidCounter++,
      typeId: def.id,
      x: 42,
      yJitter: (Math.random() - 0.5) * 14,
      hp: maxHp,
      maxHp,
      atk: Math.round(def.baseAtk * lvMult * this.atkMult),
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
    });
  }

  spawnEnemy(typeKey, scaleBoost = 1.0, isStageBoss = false) {
    const def = ENEMY_TYPES[typeKey] || ENEMY_TYPES.cube;
    const maxHp = Math.round(def.hp * scaleBoost * (isStageBoss && !def.isBoss ? 2.4 : 1));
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
    };
    this.enemies.push(e);
    return e;
  }

  update(dt) {
    this.time += dt;
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    if (this.redOverdriveTimer > 0) this.redOverdriveTimer = Math.max(0, this.redOverdriveTimer - dt);

    // Passive energy & cannon charge
    this.energy = Math.min(this.getMaxEnergy(), this.energy + this.getEnergyRate() * dt);
    this.cannonCharge = Math.min(this.turretDef.chargeTime, this.cannonCharge + dt);

    // Card cooldowns
    this.cards.forEach((c) => {
      if (c.cooldown > 0) c.cooldown = Math.max(0, c.cooldown - dt);
    });

    // Wave spawner
    this.waveStates.forEach((w) => {
      if (w.spawned < w.count && this.time >= w.nextSpawnAt) {
        this.spawnEnemy(w.type);
        w.spawned += 1;
        w.nextSpawnAt = this.time + w.interval;
      }
    });
    // Gentle reinforcement if battle lasts long
    if (this.time >= this.endlessTimer) {
      this.endlessTimer += 6.5;
      const pool = this.stage.waves.map((w) => w.type);
      this.spawnEnemy(pool[Math.floor(Math.random() * pool.length)]);
    }

    // Update Boss Golden Interrupt timer
    if (this.bossInterrupt && this.bossInterrupt.active) {
      this.bossInterrupt.timer -= dt;
      const boss = this.enemies.find((e) => e.uid === this.bossInterrupt.bossUid);
      if (!boss || boss.hp <= 0) {
        this.bossInterrupt.active = false;
        if (this.lockedTarget?.kind === 'boss') this.lockedTarget = null;
      } else if (this.bossInterrupt.timer <= 0) {
        // Boss completes charge: knockback wave (forfeits bonus stun, not instant kill)
        this.bossInterrupt.active = false;
        if (this.lockedTarget?.kind === 'boss') this.lockedTarget = null;
        boss.charging = false;
        boss.chargeTimer = 10;
        sound.explosion();
        this.triggerShake(12, 0.3);
        this.allies.forEach((a) => {
          if (Math.abs(a.x - boss.x) < 220) {
            a.x = Math.max(40, a.x - 95);
            this.damageAlly(a, Math.round(boss.atk * 0.8));
          }
        });
        this.spawnText(boss.x, this.renderer.groundY - 95, '💢 巨獸震波！', '#f87171', 18);
      }
    }

    // Update Allies
    const aspdMult = this.redOverdriveTimer > 0 ? 1.3 : 1.0;
    for (const a of this.allies) {
      if (a.attackAnim > 0) a.attackAnim = Math.max(0, a.attackAnim - dt * 4);
      if (a.overdriveTimer > 0) a.overdriveTimer = Math.max(0, a.overdriveTimer - dt);
      if (a.invulnTimer > 0) a.invulnTimer = Math.max(0, a.invulnTimer - dt);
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
            this.spawnExplosion(965, this.renderer.groundY - 40, a.color, 5);
          }
        }
      } else {
        a.x = Math.min(965, a.x + a.speed * dt);
      }
    }

    // Update Enemies
    for (const e of this.enemies) {
      if (e.attackAnim > 0) e.attackAnim = Math.max(0, e.attackAnim - dt * 4);
      if (e.freezeTimer > 0) {
        e.freezeTimer = Math.max(0, e.freezeTimer - dt);
        continue;
      }
      if (e.slowTimer > 0) e.slowTimer = Math.max(0, e.slowTimer - dt);
      const speedMult = e.slowTimer > 0 ? 0.52 : 1.0;
      if (e.attackCd > 0) e.attackCd -= dt * speedMult;

      // Boss Golden Interrupt Word trigger!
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

      const target = e.flying ? null : this.findNearestAlly(e.x, e.range);
      const rangedTarget = e.flying ? this.findNearestAlly(e.x, e.range) : target;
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
              this.spawnExplosion(rangedTarget.x, this.renderer.groundY - 22, '#f43f5e', 7);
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

    // Periodic HUD sync (every ~0.12s)
    if (Math.floor(this.time * 8) !== Math.floor((this.time - dt) * 8)) {
      this.emitHud();
    }
  }

  performAllyAttack(a, target) {
    const uy = this.renderer.groundY - 24;
    const ty = target.flying ? this.renderer.airY - 14 : this.renderer.groundY - 22;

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
      if (e.hp <= 0) continue;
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
      if (a.hp <= 0) continue;
      const dist = fromX - a.x;
      if (dist >= -30 && dist <= range && dist < bestDist) {
        bestDist = dist;
        best = a;
      }
    }
    return best;
  }

  damageEnemy(e, rawDmg, color = '#ffffff') {
    if (e.hp <= 0) return;
    const dmg = e.armored ? Math.max(4, Math.round(rawDmg * 0.72)) : rawDmg;
    e.hp -= dmg;
    if (e.hp <= 0) {
      this.energy = Math.min(this.getMaxEnergy(), this.energy + e.reward);
      this.spawnExplosion(e.x, e.flying ? this.renderer.airY - 12 : this.renderer.groundY - 22, e.color, e.isBoss ? 22 : 9);
      this.spawnText(e.x, (e.flying ? this.renderer.airY : this.renderer.groundY) - 42, `+${e.reward}⚡`, '#fde047', 14);
    }
  }

  damageAlly(a, dmg) {
    if (a.invulnTimer > 0) return;
    a.hp -= dmg;
    // Talent b1: Egg-Shield 35% Survive Lethal!
    if (a.hp <= 0 && a.typeId === 'shield' && !a.survivedOnce && this.hasTalent('b1') && Math.random() < 0.35) {
      a.hp = 1;
      a.survivedOnce = true;
      a.invulnTimer = 1.5;
      this.spawnText(a.x, this.renderer.groundY - 58, '🛡️ 殘血存活！', '#38bdf8', 15);
    }
  }

  damageEnemyBase(dmg) {
    if (this.enemyBaseHp <= 0) return;
    this.enemyBaseHp = Math.max(0, this.enemyBaseHp - dmg);

    // Classic Battle Cats Boss Spawn Shockwave!
    if (!this.bossSpawned && this.stage.bossTriggerRatio > 0 && this.enemyBaseHp / this.enemyBaseMaxHp <= this.stage.bossTriggerRatio) {
      this.bossSpawned = true;
      sound.bossSpawn();
      this.triggerShake(16, 0.45);
      // Knock all allies back slightly like Battle Cats!
      this.allies.forEach((a) => {
        a.x = Math.max(50, a.x - 160);
      });
      this.spawnEnemy(this.stage.bossType || 'boss', this.stage.bossScaleBoost || 1.0, true);
      this.spawnText(560, 115, '⚠️ 關卡大 BOSS 登場！', '#f43f5e', 24);
    }

    if (this.enemyBaseHp <= 0) {
      this.finishBattle(true);
    }
  }

  damagePlayerBase(dmg) {
    if (this.playerBaseHp <= 0) return;
    this.playerBaseHp = Math.max(0, this.playerBaseHp - dmg);
    this.triggerShake(6, 0.16);

    // Talent b2: Auto Emergency Shockwave when base HP < 40%!
    if (!this.emergencyWaveUsed && this.hasTalent('b2') && this.playerBaseHp / this.playerBaseMaxHp <= 0.4) {
      this.emergencyWaveUsed = true;
      sound.cannon('knockback');
      this.triggerShake(14, 0.35);
      this.enemies.forEach((e) => {
        e.x = Math.min(930, e.x + 220);
      });
      this.spawnText(260, 125, '🛡️ 基地緊急震退波發動！', '#38bdf8', 20);
    }

    if (this.playerBaseHp <= 0) {
      this.finishBattle(false);
    }
  }

  finishBattle(victory) {
    this.stop();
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
      const cc = c.prompt?.keys[c.prompt.progress]?.code;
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
      })),
      primaryCode,
      candidateCodes,
      enlargeHint: this.enlargeHint,
    });
  }
}
