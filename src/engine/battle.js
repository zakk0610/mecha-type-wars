// v3.0 Route B Battle Engine: Target-Typing Sniper + Auto/Click Mecha Push
// - SINGLE typing focus: words live directly over battlefield enemies, parachute airdrops,
//   charging Bosses, and the enemy base (zero dead air, zero split attention!).
// - Per-key instant sniper beam + hit flash + damage numbers; completing a word triggers
//   a high-impact Finisher Blast that obliterates mobs, shatters Boss shields, and showers energy!
// - Mechas deploy automatically from your deck (or anytime by clicking a card), pushing the
//   frontline with real parabolic missiles, melee slash arcs, shield shockwaves, and KB bounces.

import { MECHA_UNITS, BASE_TURRETS, ENEMY_TYPES, AIRDROP_CHIPS } from '../data/gameData.js';
import { generateUniquePrompt } from '../data/keyboardMap.js';
import { getEvolutionStage, getBaseEvolutionStage } from './storage.js';
import { sound } from './audio.js';

const MAX_TAGGED_ENEMIES = 4;
const MAX_PARTICLES = 160;
const MAX_FLOATING_TEXTS = 48;
const REACTOR_ACTIVE_WINDOW = 6.5;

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
    this.baseEvoStage = getBaseEvolutionStage(save.level || 1);

    // Auto-deploy, player-selected priority mecha & mid-battle airdrop modifiers
    this.autoDeploy = save.settings?.autoDeploy !== false;
    this.autoDeployTimer = 0.2;
    this.deployCursor = 0;
    this.selectedCardIdx = null;
    this.chipAtkMult = 1.0;
    this.chipCdMult = 1.0;

    // Shootable parachute airdrop (no modal interruption!)
    this.airdrop = null; // { uid, x, y, targetY, sway, prompt, chip }
    this.nextAirdropAt = 16;

    // Turret
    this.turretDef = BASE_TURRETS.find((t) => t.id === save.selectedTurret) || BASE_TURRETS[0];

    // Wallet & Energy (typing-powered reactor: stays in standby until pilot types)
    this.walletLevel = this.hasTalent('c3') ? 3 : 1;
    this.maxWalletLevel = 5;
    this.energy = this.hasTalent('c3') ? 90 : 30;
    this.cannonCharge = 0;
    this.reactorTimer = 0;

    // Bases
    this.playerBaseMaxHp = Math.round(900 + st.def * 80);
    this.playerBaseHp = this.playerBaseMaxHp;
    this.enemyBaseMaxHp = stage.enemyBaseHp;
    this.enemyBaseHp = stage.enemyBaseHp;
    this.enemyBaseHitFlash = 0;
    this.playerBaseHitFlash = 0;
    this.emergencyWaveUsed = false;

    // Entities & Combat Juice VFX
    this.allies = [];
    this.enemies = [];
    this.projectiles = []; // parabolic missiles, shells, plasma orbs
    this.beams = [];
    this.slashes = []; // melee slash arcs & shield bash waves
    this.shockwaves = []; // expanding cel-shaded impact rings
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
    this.kills = 0;
    this.earnedExp = 0;
    this.redOverdriveTimer = 0;
    this.enlargeHint = false;

    // Boss & dynamic BGM tracking
    this.bossSpawned = false;
    this.pinchActive = false;

    // Anti-swarm Enemy Fortress Ultimate & Super-Ultimate (escalates on later stages)
    this.swarmThreshold = stage.swarmThreshold ?? 5;
    this.enemyUltCooldown = stage.enemyUltCooldown ?? 16;
    this.superUltThreshold = stage.superUltThreshold ?? null;
    this.enemyUltCharge = 0;
    this.enemyUltWindup = 0;
    this.enemyUltKind = null; // 'normal' | 'super' | null
    this.enemyUltCount = 0;
    this.superUltCount = 0;
    this.superUltLockout = 0;

    // Waves schedule
    this.waveStates = stage.waves.map((w) => ({
      ...w,
      spawned: 0,
      nextSpawnAt: w.delay,
    }));
    this.endlessTimer = 38;

    // Active Mecha Deck (deployed via auto-deploy or click — NO typing prompts on cards!)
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
      };
    });

    // Single Battlefield Typing Target Lock
    // { kind: 'enemy', uid } | { kind: 'airdrop', uid } | { kind: 'base' } | null
    this.lockedTarget = null;
    this.enemyBasePrompt = null;
    this.syncTargetPrompts();
  }

  getMaxEnergy() {
    return Math.round((240 + (this.walletLevel - 1) * 110) * this.ecoMult);
  }

  getEnergyRate() {
    return (4.5 + (this.walletLevel - 1) * 3.5) * this.ecoMult;
  }

  getWalletUpgradeCost() {
    return 75 + (this.walletLevel - 1) * 65;
  }

  setAutoDeploy(enabled) {
    this.autoDeploy = Boolean(enabled);
    if (this.save?.settings) {
      this.save.settings.autoDeploy = this.autoDeploy;
    }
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
    if (
      this.enemyBasePrompt &&
      this.enemyBasePrompt.keys[0] &&
      excludeTarget?.kind !== 'base'
    ) {
      used.add(this.enemyBasePrompt.keys[0].code);
    }
    return used;
  }

  syncTargetPrompts() {
    const { lang, difficulty } = this.save.settings;
    const alive = this.enemies.filter((e) => e.hp > 0);

    // Clear lock if target is gone
    if (this.lockedTarget) {
      if (this.lockedTarget.kind === 'enemy') {
        const stillAlive = alive.find((e) => e.uid === this.lockedTarget.uid);
        if (!stillAlive || !stillAlive.prompt) this.lockedTarget = null;
      } else if (this.lockedTarget.kind === 'airdrop') {
        if (!this.airdrop || this.airdrop.uid !== this.lockedTarget.uid) this.lockedTarget = null;
      } else if (this.lockedTarget.kind === 'base') {
        if (!this.enemyBasePrompt) this.lockedTarget = null;
      }
    }

    // Prioritize Bosses & front-most enemies for clean visual focus (max 4 tagged at once)
    const prioritized = [...alive].sort((a, b) => {
      if (a.isBoss !== b.isBoss) return a.isBoss ? -1 : 1;
      return a.x - b.x;
    });

    const taggedSet = new Set();
    // Always keep currently locked enemy tagged
    if (this.lockedTarget?.kind === 'enemy') {
      taggedSet.add(this.lockedTarget.uid);
    }
    for (const e of prioritized) {
      if (taggedSet.size >= MAX_TAGGED_ENEMIES) break;
      taggedSet.add(e.uid);
    }

    // Drop prompts from backline enemies outside the top 4
    for (const e of alive) {
      if (!taggedSet.has(e.uid) && e.prompt) {
        e.prompt = null;
      }
    }

    // Assign collision-free prompts to tagged enemies that don't have one yet
    for (const e of prioritized) {
      if (!taggedSet.has(e.uid)) continue;
      if (!e.prompt) {
        const used = this.getUsedFirstCodes({ kind: 'enemy', uid: e.uid });
        const weight = e.isBoss ? 3 : (e.weight || 1);
        e.prompt = generateUniquePrompt(lang, difficulty, weight, used, Boolean(e.isBoss && e.charging));
      }
    }

    // Enemy base fallback prompt: whenever zero enemies are alive, hang a siege word on the enemy base!
    const hasTaggedEnemy = alive.some((e) => e.prompt);
    if (!hasTaggedEnemy) {
      if (!this.enemyBasePrompt) {
        const used = this.getUsedFirstCodes({ kind: 'base' });
        this.enemyBasePrompt = generateUniquePrompt(lang, difficulty, 1, used, false);
      }
    } else if (this.lockedTarget?.kind !== 'base') {
      // Hand focus back to incoming enemies as soon as they enter
      this.enemyBasePrompt = null;
    }
  }

  getLockedPrompt() {
    if (!this.lockedTarget) return null;
    if (this.lockedTarget.kind === 'enemy') {
      const e = this.enemies.find((x) => x.uid === this.lockedTarget.uid && x.hp > 0);
      return e ? e.prompt : null;
    }
    if (this.lockedTarget.kind === 'airdrop') {
      return this.airdrop && this.airdrop.uid === this.lockedTarget.uid ? this.airdrop.prompt : null;
    }
    if (this.lockedTarget.kind === 'base') {
      return this.enemyBasePrompt;
    }
    return null;
  }

  getTargetCoords(target) {
    const gy = this.renderer?.groundY || 320;
    const ay = this.renderer?.airY || 145;
    if (!target) return { x: 880, y: gy - 54 };
    if (target.kind === 'enemy') {
      const e = this.enemies.find((x) => x.uid === target.uid);
      if (e) {
        const baseY = e.flying ? ay : gy;
        return { x: e.x, y: baseY - 36 - (e.kbZ || 0) };
      }
    }
    if (target.kind === 'airdrop' && this.airdrop) {
      return { x: this.airdrop.x, y: this.airdrop.y };
    }
    return { x: 960, y: gy - 72 };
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

  triggerShake(intensity = 8, duration = 0.24) {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTimer = Math.max(this.shakeTimer, duration);
  }

  // ============================================================
  // Shootable Parachute Airdrop (Zero Modal Pause!)
  // ============================================================
  spawnAirdrop() {
    const { lang, difficulty } = this.save.settings;
    const used = this.getUsedFirstCodes();
    const chip = AIRDROP_CHIPS[Math.floor(Math.random() * AIRDROP_CHIPS.length)];
    const prompt = generateUniquePrompt(lang, difficulty, 1, used, false);
    this.airdrop = {
      uid: this.uidCounter++,
      x: 420 + Math.random() * 240,
      y: -20,
      targetY: (this.renderer?.groundY || 320) - 34,
      sway: 0,
      chip,
      prompt,
    };
    sound.airdrop();
    this.spawnText(this.airdrop.x, 76, '📦 空投！', '#fde047', 17);
  }

  applyAirdropReward(chip, x, y) {
    if (!chip) return;
    const gy = this.renderer?.groundY || 320;
    const tx = x || 460;
    const ty = Math.min(y || gy - 110, gy - 90);

    if (chip.id === 'atk') {
      this.chipAtkMult *= 1.25;
      this.allies.forEach((a) => {
        a.atk = Math.round(a.atk * 1.25);
      });
      this.spawnText(tx, ty, '⚔️ 全軍強化！', '#f87171', 22);
    } else if (chip.id === 'energy') {
      this.energy = Math.min(this.getMaxEnergy(), this.energy + 140);
      this.spawnText(tx, ty, '⚡ +140！', '#fde047', 22);
    } else if (chip.id === 'heal') {
      this.playerBaseHp = Math.min(this.playerBaseMaxHp, this.playerBaseHp + 250);
      this.spawnText(tx, ty, '🛡️ 基地修復！', '#4ade80', 22);
    } else if (chip.id === 'cd') {
      this.chipCdMult *= 0.8;
      this.cards.forEach((c) => {
        c.maxCooldown = c.def.cooldown * this.cdMult * this.chipCdMult;
        if (c.cooldown > 0) c.cooldown = Math.max(0, c.cooldown * 0.7);
      });
      this.spawnText(tx, ty, '⏳ 出擊加速！', '#38bdf8', 22);
    } else if (chip.id === 'overdrive') {
      this.redOverdriveTimer = Math.max(this.redOverdriveTimer, 10.0);
      this.spawnText(tx, ty, '🔥 連擊加速！', '#fb923c', 22);
    } else if (chip.id === 'cannon') {
      this.cannonCharge = this.turretDef.chargeTime;
      this.spawnText(tx, ty, '💥 大砲就緒！', '#c084fc', 22);
    }

    this.spawnShockwave(tx, ty + 20, chip.color || '#facc15', 74);
    this.spawnExplosion(tx, ty + 20, chip.color || '#facc15', 16);
    sound.summon(true);
  }

  // ============================================================
  // Battle Cats Knockback (KB) Parabolic Bounce Physics
  // ============================================================
  applyKnockback(unit, side, strength = 1.0) {
    if (!unit || unit.hp <= 0) return;
    unit.kbDuration = 0.42;
    unit.kbTimer = 0.42;
    unit.kbVx = (side === 'enemy' ? 195 : -170) * strength;
    unit.kbHeight = 38 * strength;
    unit.kbZ = 0;
    unit.kbRot = 0;
    unit.attackAnim = 0;
    unit.attackCd = Math.max(unit.attackCd, 0.45);
    const baseY = unit.flying ? (this.renderer?.airY || 145) : (this.renderer?.groundY || 320);
    this.spawnExplosion(unit.x, baseY - 26, '#fef08a', 7);
    this.spawnShockwave(unit.x, baseY - 26, '#fde047', 42);
    sound.knockback();
  }

  // ============================================================
  // Keyboard Input Handling (Single Focus: Battlefield Targets!)
  // ============================================================
  handleKeyCode(code) {
    if (!this.running || this.paused) return;

    // Spacebar = Fire Base Fortress Cannon!
    if (code === 'Space') {
      this.fireBaseCannon();
      return;
    }

    // Enter = Quick Upgrade Energy Furnace!
    if (code === 'Enter') {
      this.upgradeWallet();
      return;
    }

    // Escape = Unlock multi-key target if player mis-locked
    if (code === 'Escape') {
      if (this.lockedTarget) {
        this.lockedTarget = null;
        this.enlargeHint = false;
        this.emitHud();
      }
      return;
    }

    // Ensure targets have fresh prompts before matching
    this.syncTargetPrompts();

    // 1. Currently locked onto a multi-key target
    if (this.lockedTarget) {
      const prompt = this.getLockedPrompt();
      if (!prompt) {
        this.lockedTarget = null;
      } else {
        const expected = prompt.keys[prompt.progress];
        if (expected && expected.code === code) {
          this.onCorrectKeystroke(code, prompt);
          return;
        }
        this.onWrongKeystroke(code, expected ? expected.code : null);
        return;
      }
    }

    // 2. Match Airdrop first if player aims at it
    if (this.airdrop && this.airdrop.prompt) {
      const ap = this.airdrop.prompt;
      if (ap.keys[ap.progress]?.code === code) {
        this.lockedTarget = { kind: 'airdrop', uid: this.airdrop.uid };
        this.onCorrectKeystroke(code, ap);
        return;
      }
    }

    // 3. Match tagged battlefield enemies (front-most first)
    const taggedEnemies = this.enemies
      .filter((e) => e.hp > 0 && e.prompt)
      .sort((a, b) => a.x - b.x);
    for (const e of taggedEnemies) {
      if (e.prompt.keys[e.prompt.progress]?.code === code) {
        this.lockedTarget = { kind: 'enemy', uid: e.uid };
        this.onCorrectKeystroke(code, e.prompt);
        return;
      }
    }

    // 4. Match Enemy Base fallback siege prompt
    if (this.enemyBasePrompt && this.enemyBasePrompt.keys[this.enemyBasePrompt.progress]?.code === code) {
      this.lockedTarget = { kind: 'base' };
      this.onCorrectKeystroke(code, this.enemyBasePrompt);
      return;
    }

    // Unmatched keystroke
    this.onWrongKeystroke(code, null);
  }

  onCorrectKeystroke(code, prompt) {
    this.hits += 1;
    this.combo += 1;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.enlargeHint = false;
    this.reactorTimer = REACTOR_ACTIVE_WINDOW;

    if (!this.save.keyStats[code]) this.save.keyStats[code] = { hits: 0, misses: 0 };
    this.save.keyStats[code].hits += 1;

    sound.keyHit(this.combo);
    sound.setBgmCombo(this.combo);
    this.earnedExp += 1;
    this.callbacks.onExpGain(1);

    const energyBonus = 14 + (this.hasTalent('c2') ? 6 : 0);
    this.energy = Math.min(this.getMaxEnergy(), this.energy + energyBonus);
    if (this.combo >= 3) {
      const cannonGain = this.combo >= 8 ? 1.5 : 1.0;
      this.cannonCharge = Math.min(this.turretDef.chargeTime, this.cannonCharge + cannonGain);
    }

    if (this.hasTalent('a1') && this.combo > 0 && this.combo % 5 === 0) {
      this.redOverdriveTimer = 5.0;
    }

    prompt.progress += 1;
    const completed = prompt.progress >= prompt.keys.length;

    // Fire immediate sniper laser onto locked target!
    this.fireSniperShot(this.lockedTarget, completed);
    this.callbacks.onKeyFeedback(code, true);

    if (completed) {
      sound.speak(prompt.speakText, prompt.mode);
      this.completeTargetPrompt(this.lockedTarget, prompt.keys.length);
      this.lockedTarget = null;
      this.syncTargetPrompts();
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

  getComboMult() {
    return 1 + Math.min(this.combo, 25) * 0.03;
  }

  fireSniperShot(target, isFinisher = false) {
    const gy = this.renderer?.groundY || 320;
    const { x: tx, y: ty } = this.getTargetCoords(target);
    const comboMult = this.getComboMult();
    const baseChipDmg = Math.round((16 + this.save.statPointsSpent.atk * 4) * this.atkMult * this.chipAtkMult * comboMult);

    this.beams.push({
      x1: 32,
      y1: gy - 52,
      x2: tx,
      y2: ty,
      color: isFinisher ? '#facc15' : '#38bdf8',
      width: isFinisher ? 13 : 5.5,
      life: isFinisher ? 0.28 : 0.2,
      maxLife: isFinisher ? 0.28 : 0.2,
    });

    if (!isFinisher && target?.kind === 'enemy') {
      const e = this.enemies.find((x) => x.uid === target.uid && x.hp > 0);
      if (e) {
        this.damageEnemy(e, baseChipDmg, '#38bdf8', true, false, true);
      }
    } else if (!isFinisher && target?.kind === 'base') {
      this.damageEnemyBase(Math.round(baseChipDmg * 0.75), true);
    }
  }

  completeTargetPrompt(target, wordLen = 1) {
    if (!target) return;
    const comboMult = this.getComboMult();
    const lenMult = 1 + Math.max(0, wordLen - 1) * 0.14;
    const gy = this.renderer?.groundY || 320;
    const ay = this.renderer?.airY || 145;

    // 1. Parachute Airdrop Shot Down!
    if (target.kind === 'airdrop' && this.airdrop && this.airdrop.uid === target.uid) {
      const drop = this.airdrop;
      this.airdrop = null;
      this.triggerShake(8, 0.2);
      this.applyAirdropReward(drop.chip, drop.x, drop.y);
      return;
    }

    // 2. Enemy Base Siege Blast!
    if (target.kind === 'base') {
      const siegeDmg = Math.round((42 + this.save.statPointsSpent.atk * 7) * this.atkMult * this.chipAtkMult * comboMult * lenMult);
      this.enemyBasePrompt = null;
      this.triggerShake(9, 0.22);
      sound.sniperKill(this.combo);
      this.spawnShockwave(955, gy - 70, '#facc15', 66);
      this.spawnExplosion(955, gy - 70, '#facc15', 14);
      this.energy = Math.min(this.getMaxEnergy(), this.energy + Math.round(18 * lenMult));
      this.spawnText(915, gy - 110, `💥 -${siegeDmg}`, '#fde047', 19);
      this.damageEnemyBase(siegeDmg, false);
      return;
    }

    // 3. Battlefield Enemy Finisher Blast!
    if (target.kind === 'enemy') {
      const e = this.enemies.find((x) => x.uid === target.uid && x.hp > 0);
      if (!e) return;

      const ty = (e.flying ? ay : gy) - 34 - (e.kbZ || 0);
      sound.sniperKill(this.combo);

      // Boss Charging Red-Ring Shield Break!
      if (e.isBoss && e.charging) {
        e.charging = false;
        e.chargeTimer = 11.5;
        e.freezeTimer = Math.max(e.freezeTimer, 3.8 + this.stunBonus);
        e.prompt = null;
        sound.bossBreak();
        this.triggerShake(16, 0.4);
        const breakDmg = Math.round(e.maxHp * 0.18 * comboMult);
        this.applyKnockback(e, 'enemy', 1.3);
        this.damageEnemy(e, breakDmg, '#facc15', true, true, true);
        this.energy = Math.min(this.getMaxEnergy(), this.energy + 55);
        this.spawnShockwave(e.x, ty, '#facc15', 92);
        this.spawnExplosion(e.x, ty, '#ef4444', 18);
        this.spawnExplosion(e.x, ty, '#facc15', 16);
        this.spawnText(e.x, ty - 68, '💥 破盾暈眩！', '#fde047', 22);
        this.triggerCappedBarrageBonus();
        return;
      }

      // Compute satisfying Finisher damage:
      // - Light mobs (cube/runner) & flying scouts (ufo): 1 completed word obliterates them!
      // - Heavy elites (tank/artillery): massive chunk + knockback + fresh prompt
      // - Boss: ~10% max HP blast + knockback + fresh prompt
      let finisherDmg;
      if (e.isBoss) {
        finisherDmg = Math.round(Math.max(130, e.maxHp * 0.1) * this.atkMult * this.chipAtkMult * comboMult * lenMult);
        this.triggerShake(11, 0.28);
        this.applyKnockback(e, 'enemy', 0.95);
      } else if (e.weight <= 1 || e.flying) {
        finisherDmg = Math.max(e.hp + 20, Math.round(135 * this.atkMult * comboMult));
        this.triggerShake(6, 0.16);
      } else {
        finisherDmg = Math.round(Math.max(e.maxHp * 0.52, 165) * this.atkMult * this.chipAtkMult * comboMult * lenMult);
        this.triggerShake(9, 0.22);
        this.applyKnockback(e, 'enemy', 1.15);
      }

      e.prompt = null;
      this.spawnShockwave(e.x, ty, '#38bdf8', e.isBoss ? 78 : 56);
      this.spawnExplosion(e.x, ty, '#facc15', e.isBoss ? 16 : 12);
      this.damageEnemy(e, finisherDmg, '#facc15', true, true, true);

      // Extra energy shower for direct typing kills
      if (e.hp <= 0) {
        const bonus = Math.round(e.reward * (0.3 + Math.max(0, wordLen - 1) * 0.08));
        if (bonus > 0) {
          this.energy = Math.min(this.getMaxEnergy(), this.energy + bonus);
        }
      }

      this.triggerCappedBarrageBonus();
    }
  }

  // When a mecha type hits field cap, finishing a word triggers synchronized barrage fire!
  triggerCappedBarrageBonus() {
    for (const c of this.cards) {
      const count = this.allies.filter((a) => a.typeId === c.def.id).length;
      if (count >= this.unitCapPerType) {
        this.triggerTypeOverdrive(c.def.id, true);
      }
    }
  }

  // ============================================================
  // Mecha Deployment (Mouse Priority Selection + Auto-Deploy)
  // ============================================================
  selectCard(cardIdx) {
    const card = this.cards[cardIdx];
    if (!card) return false;

    const activeCount = this.allies.filter((a) => a.typeId === card.def.id).length;
    const isCappedReady = activeCount >= this.unitCapPerType && card.cooldown <= 0;

    // Clicking a capped & off-cooldown mecha always triggers synchronized barrage
    if (isCappedReady) {
      return this.deployCard(cardIdx, true);
    }

    // Clicking the already-selected card toggles selection off (or deploys immediately in manual mode if ready)
    if (this.selectedCardIdx === cardIdx) {
      if (!this.autoDeploy && this.deployCard(cardIdx, true)) {
        this.selectedCardIdx = null;
        this.emitHud();
        return true;
      }
      this.selectedCardIdx = null;
      sound.keyHit(2);
      this.emitHud();
      return true;
    }

    if (this.autoDeploy) {
      this.selectedCardIdx = cardIdx;
      this.autoDeployTimer = Math.min(this.autoDeployTimer, 0.05);
      const deployed = this.deployCard(cardIdx, true);
      if (!deployed) {
        sound.keyHit(4);
        this.emitHud();
      }
      return true;
    }

    // Manual mode: deploy immediately if ready & affordable; otherwise reserve it so it deploys once ready
    if (this.deployCard(cardIdx, true)) {
      if (this.selectedCardIdx !== null) {
        this.selectedCardIdx = null;
        this.emitHud();
      }
      return true;
    }

    this.selectedCardIdx = cardIdx;
    this.autoDeployTimer = Math.min(this.autoDeployTimer, 0.05);
    sound.keyHit(4);
    this.emitHud();
    return true;
  }

  deployCard(cardIdx, isManual = false) {
    const card = this.cards[cardIdx];
    if (!card || card.cooldown > 0) return false;

    const activeCount = this.allies.filter((a) => a.typeId === card.def.id).length;

    // Hard Unit Cap -> Synchronized Barrage!
    if (activeCount >= this.unitCapPerType) {
      if (!isManual) return false;
      card.cooldown = Math.max(1.5, card.maxCooldown * 0.65);
      this.triggerTypeOverdrive(card.def.id, false);
      this.emitHud();
      return true;
    }

    if (this.energy < card.cost) return false;

    this.energy -= card.cost;
    card.cooldown = card.maxCooldown;
    this.spawnAlly(card);
    sound.summon(card.def.isAce);

    if (card.def.isAce) {
      this.triggerShake(10, 0.3);
      this.spawnShockwave(70, (this.renderer?.groundY || 320) - 48, '#facc15', 84);
      this.spawnText(145, (this.renderer?.groundY || 320) - 96, '🌟 戰皇出擊！', '#facc15', 20);
    }

    this.emitHud();
    return true;
  }

  stepAutoDeploy(dt) {
    if (this.cards.length === 0 || this.reactorTimer <= 0) return;
    if (!this.autoDeploy && this.selectedCardIdx === null) return;
    this.autoDeployTimer -= dt;
    if (this.autoDeployTimer > 0) return;
    this.autoDeployTimer = 0.26;

    // 0. Player-selected priority mecha: save energy exclusively for it until deployed or capped!
    if (this.selectedCardIdx !== null) {
      const selCard = this.cards[this.selectedCardIdx];
      if (selCard) {
        const selCount = this.allies.filter((a) => a.typeId === selCard.def.id).length;
        if (selCount < this.unitCapPerType) {
          // If selected mecha costs more than current max energy (e.g. Ace 310 vs Lv1 cap 240),
          // upgrade energy furnace first so the selected mecha is always reachable.
          if (selCard.cost > this.getMaxEnergy() && this.walletLevel < this.maxWalletLevel) {
            if (this.energy >= this.getWalletUpgradeCost()) {
              this.upgradeWallet();
            }
            return;
          }
          if (this.deployCard(this.selectedCardIdx, false)) {
            if (!this.autoDeploy) {
              this.selectedCardIdx = null;
              this.emitHud();
            }
          }
          return;
        }
        if (!this.autoDeploy) return;
      }
    }

    if (!this.autoDeploy) return;

    // 1. Always keep at least 1 front-line shield mecha when available
    const shieldIdx = this.cards.findIndex((c) => c.def.id === 'shield');
    if (shieldIdx >= 0) {
      const shieldCount = this.allies.filter((a) => a.typeId === 'shield').length;
      if (shieldCount === 0 && this.deployCard(shieldIdx, false)) return;
    }

    // 2. If flying enemies are present, prioritize anti-air mechas
    const hasAirEnemy = this.enemies.some((e) => e.hp > 0 && e.flying);
    if (hasAirEnemy) {
      for (let i = 0; i < this.cards.length; i++) {
        const c = this.cards[i];
        if (!c.def.antiAir) continue;
        if (this.deployCard(i, false)) return;
      }
    }

    // 3. Round-robin deploy across remaining deck cards
    const n = this.cards.length;
    for (let offset = 0; offset < n; offset++) {
      const idx = (this.deployCursor + offset) % n;
      if (this.deployCard(idx, false)) {
        this.deployCursor = (idx + 1) % n;
        return;
      }
    }

    // 4. If energy is nearly capped and wallet can upgrade, auto-upgrade wallet!
    if (this.walletLevel < this.maxWalletLevel && this.energy >= this.getMaxEnergy() * 0.85) {
      this.upgradeWallet();
    }
  }

  triggerTypeOverdrive(typeId, mini = false) {
    const units = this.allies.filter((a) => a.typeId === typeId);
    if (units.length === 0) return;

    const bonusMult = (mini ? 0.85 : 1.45) * (this.hasTalent('a3') ? 1.45 : 1.0);
    if (!mini) {
      sound.overdrive();
      this.triggerShake(7, 0.2);
    }

    const gy = this.renderer?.groundY || 320;
    const ay = this.renderer?.airY || 145;

    units.forEach((u) => {
      u.overdriveTimer = mini ? 1.1 : 2.8;
      u.attackAnim = 1;
      const target = this.findNearestEnemy(u.x, u.range + 220, u.antiAir);
      if (target) {
        const dmg = Math.round(u.atk * bonusMult);
        const uy = gy - 44 - (u.kbZ || 0);
        const ty = (target.flying ? ay - 14 : gy - 32) - (target.kbZ || 0);
        this.beams.push({ x1: u.x + 14, y1: uy, x2: target.x, y2: ty, color: '#facc15', width: mini ? 5 : 9, life: 0.24, maxLife: 0.24 });
        if (u.aoe) {
          this.enemies.forEach((e) => {
            if (Math.abs(e.x - target.x) <= (u.aoeRadius || 75) && (u.antiAir || !e.flying)) {
              this.damageEnemy(e, dmg, '#facc15', !mini);
            }
          });
        } else {
          this.damageEnemy(target, dmg, '#facc15', !mini);
        }
      } else {
        this.damageEnemyBase(Math.round(u.atk * bonusMult * 0.7), false);
      }
    });

    if (!mini) {
      const lead = units[0];
      this.spawnText(lead.x, gy - 96, '⚡ 全體齊射！', '#fde047', 19);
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
    this.spawnText(95, (this.renderer?.groundY || 320) - 135, `🔋 能量爐 ${this.walletLevel} 級`, '#4ade80', 17);
    this.emitHud();
    return true;
  }

  fireBaseCannon() {
    if (this.cannonCharge < this.turretDef.chargeTime) return false;
    this.cannonCharge = 0;
    sound.cannon(this.turretDef.id);
    this.triggerShake(15, 0.36);

    const gy = this.renderer?.groundY || 320;
    const dmg = Math.round(this.turretDef.baseDmg * this.defMult * this.chipAtkMult);
    this.beams.push({
      x1: 32,
      y1: gy - 52,
      x2: 990,
      y2: gy - 54,
      color: this.turretDef.color,
      width: 30,
      life: 0.44,
      maxLife: 0.44,
    });
    this.spawnShockwave(480, gy - 56, this.turretDef.color, 130);

    const alive = this.enemies.filter((e) => e.hp > 0);
    if (this.turretDef.id === 'pierce') {
      const cap = this.turretDef.maxTargets || 4;
      const targets = [...alive].sort((a, b) => a.x - b.x).slice(0, cap);
      targets.forEach((e) => {
        const bonus = e.armored || e.isBoss ? 1.8 : 1.0;
        this.damageEnemy(e, Math.round(dmg * bonus), '#f97316', true);
      });
    } else {
      alive.forEach((e) => {
        if (this.turretDef.id === 'knockback') {
          this.applyKnockback(e, 'enemy', e.isBoss ? 0.95 : 1.55);
          this.damageEnemy(e, dmg, '#38bdf8', true);
        } else if (this.turretDef.id === 'freeze') {
          e.freezeTimer = Math.max(e.freezeTimer, 4.0 + this.stunBonus);
          this.damageEnemy(e, dmg, '#22d3ee', true);
        }
      });
    }

    this.spawnText(420, 118, `${this.turretDef.icon} ${this.turretDef.name}！`, this.turretDef.color, 24);
    this.emitHud();
    return true;
  }

  // ============================================================
  // Anti-Swarm Enemy Fortress Ultimates & Super-Ultimate
  // ============================================================
  getSwarmChargeRate(allyCount) {
    if (allyCount < this.swarmThreshold) return 0;
    const excess = allyCount - this.swarmThreshold;
    return 1 + excess * (0.22 + (this.stage.id - 1) * 0.06);
  }

  stepEnemyFortressUltimate(dt) {
    if (!this.running || this.enemyBaseHp <= 0) return;
    if (this.superUltLockout > 0) {
      this.superUltLockout = Math.max(0, this.superUltLockout - dt);
    }
    const gy = this.renderer?.groundY || 320;
    const allyCount = this.allies.filter((a) => a.hp > 0).length;

    if (this.enemyUltWindup > 0) {
      this.enemyUltWindup = Math.max(0, this.enemyUltWindup - dt);
      if (this.enemyUltWindup === 0) {
        this.executeEnemyFortressUltimate(this.enemyUltKind || 'normal');
      }
      return;
    }

    if (allyCount >= this.swarmThreshold) {
      this.enemyUltCharge += dt * this.getSwarmChargeRate(allyCount);
      if (this.enemyUltCharge >= this.enemyUltCooldown) {
        const escalateByCount =
          this.stage.id >= 3 &&
          this.enemyUltCount > 0 &&
          (this.enemyUltCount + 1) % (this.stage.id >= 4 ? 2 : 3) === 0;
        const isSuper =
          this.superUltThreshold != null &&
          this.superUltLockout <= 0 &&
          allyCount > 1 &&
          (allyCount >= this.superUltThreshold || escalateByCount);

        this.enemyUltKind = isSuper ? 'super' : 'normal';
        this.enemyUltWindup = isSuper ? 2.4 : 2.0;
        this.enemyUltCharge = 0;
        sound.bossSpawn();
        this.spawnText(
          860,
          gy - 148,
          isSuper ? '💥 超級大招集氣！' : '⚠️ 敵堡集氣！',
          isSuper ? '#e879f9' : '#f87171',
          isSuper ? 21 : 18
        );
      }
    } else if (this.enemyUltCharge > 0) {
      this.enemyUltCharge = Math.max(0, this.enemyUltCharge - dt * 0.45);
    }
  }

  executeEnemyFortressUltimate(kind = 'normal') {
    this.enemyUltKind = null;
    this.enemyUltWindup = 0;
    if (!this.running || this.enemyBaseHp <= 0) return;

    const gy = this.renderer?.groundY || 320;
    const aliveAllies = this.allies.filter((a) => a.hp > 0);
    this.enemyUltCount += 1;

    if (kind === 'super' && aliveAllies.length > 1) {
      this.superUltCount += 1;
      this.superUltLockout = Math.max(15, 22 - (this.stage.id - 2) * 2.2);
      sound.explosion();
      sound.bossSpawn();
      this.triggerShake(20, 0.5);
      this.beams.push({
        x1: 955,
        y1: gy - 64,
        x2: 40,
        y2: gy - 50,
        color: '#d946ef',
        width: 44,
        life: 0.58,
        maxLife: 0.58,
      });
      this.spawnShockwave(700, gy - 56, '#d946ef', 175);
      this.spawnShockwave(460, gy - 56, '#f43f5e', 165);
      this.spawnShockwave(220, gy - 56, '#facc15', 140);

      // Keep exactly 1 lone survivor (strongest maxHp, tie-break closest to player base)
      const survivor = [...aliveAllies].sort((a, b) => {
        if (b.maxHp !== a.maxHp) return b.maxHp - a.maxHp;
        return a.x - b.x;
      })[0];

      for (const a of aliveAllies) {
        if (a.uid === survivor.uid) {
          a.hp = Math.max(1, Math.min(a.hp, Math.round(a.maxHp * 0.35)));
          a.hitFlash = 0.2;
          this.applyKnockback(a, 'ally', 1.45);
          this.spawnText(a.x, gy - 92, '🛡️ 唯一生還！', '#fde047', 17);
        } else {
          a.invulnTimer = 0;
          a.hp = 0;
          this.spawnExplosion(a.x, gy - 36, '#f43f5e', 12);
          this.spawnShockwave(a.x, gy - 36, '#d946ef', 58);
        }
      }

      this.allies = this.allies.filter((a) => a.hp > 0);
      this.spawnText(480, 118, '💥 滅軍超必殺！', '#f0abfc', 26);
      this.emitHud();
      return;
    }

    // Normal Enemy Fortress Ultimate: heavy sweeping blast + knockback
    sound.explosion();
    this.triggerShake(14, 0.34);
    this.beams.push({
      x1: 955,
      y1: gy - 62,
      x2: 40,
      y2: gy - 50,
      color: '#f43f5e',
      width: 26,
      life: 0.4,
      maxLife: 0.4,
    });
    this.spawnShockwave(520, gy - 56, '#f43f5e', 140);

    const dmg = Math.round(52 + this.stage.id * 22);
    for (const a of aliveAllies) {
      this.applyKnockback(a, 'ally', 1.2);
      this.damageAlly(a, dmg);
    }
    this.spawnText(480, 122, '💢 敵堡重擊！', '#f87171', 23);
    this.emitHud();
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
      x: 52,
      yJitter: (Math.random() - 0.5) * 14,
      hp: maxHp,
      maxHp,
      atk: Math.round(def.baseAtk * lvMult * this.atkMult * this.chipAtkMult),
      range: def.range,
      speed: def.speed,
      attackInterval: def.attackInterval,
      attackCd: 0.2,
      attackAnim: 0,
      hitFlash: 0,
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
    const stageScale = this.stage.enemyStatScale || 1.0;
    const hpScale = isStageBoss
      ? scaleBoost * (def.isBoss ? 1 : 2.6 * stageScale)
      : scaleBoost * stageScale;
    const atkScale = isStageBoss
      ? (def.isBoss ? 1 : 1.35 * (1 + (stageScale - 1) * 0.65))
      : (1 + (stageScale - 1) * 0.75);
    const maxHp = Math.round(def.hp * hpScale);
    const kbCount = isStageBoss ? Math.max(def.kbCount || 2, 3) : (def.kbCount || 2);
    const e = {
      uid: this.uidCounter++,
      typeId: def.id,
      x: 940,
      yJitter: (Math.random() - 0.5) * 14,
      hp: maxHp,
      maxHp,
      atk: Math.round(def.atk * atkScale),
      range: def.range,
      speed: def.speed,
      attackInterval: def.attackInterval,
      attackCd: 0.4,
      attackAnim: 0,
      hitFlash: 0,
      aoe: def.aoe || false,
      aoeRadius: def.aoeRadius || 50,
      flying: def.flying || false,
      armored: def.armored || false,
      weight: isStageBoss ? 3 : (def.weight || 1),
      reward: def.reward,
      color: def.color,
      accent: def.accent,
      scale: def.scale * (isStageBoss && !def.isBoss ? 1.24 : 1),
      isBoss: def.isBoss || isStageBoss,
      freezeTimer: 0,
      slowTimer: 0,
      charging: false,
      chargeTimer: 6.5,
      chargeDuration: 10.5,
      chargeRemaining: 0,
      prompt: null,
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
    this.syncTargetPrompts();
    return e;
  }

  update(dt) {
    this.time += dt;
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    if (this.redOverdriveTimer > 0) this.redOverdriveTimer = Math.max(0, this.redOverdriveTimer - dt);
    if (this.enemyBaseHitFlash > 0) this.enemyBaseHitFlash = Math.max(0, this.enemyBaseHitFlash - dt);
    if (this.playerBaseHitFlash > 0) this.playerBaseHitFlash = Math.max(0, this.playerBaseHitFlash - dt);
    if (this.reactorTimer > 0) this.reactorTimer = Math.max(0, this.reactorTimer - dt);
    const reactorActive = this.reactorTimer > 0;
    this.syncBgmMode();

    // Passive energy only runs while pilot typing keeps the reactor online!
    // Base cannon charges strictly from 3+ combo streaks (or cannon airdrop chip).
    if (reactorActive) {
      this.energy = Math.min(this.getMaxEnergy(), this.energy + this.getEnergyRate() * dt);
    }

    // Card cooldowns
    for (const c of this.cards) {
      if (c.cooldown > 0) {
        c.cooldown = Math.max(0, c.cooldown - dt);
      }
    }

    // Auto-deploy mechas from deck (only while reactor is active)
    this.stepAutoDeploy(dt);

    // Shootable Parachute Airdrop (slow drift across the sky; never pauses!)
    if (!this.airdrop && this.time >= this.nextAirdropAt) {
      this.nextAirdropAt = this.time + 26;
      this.spawnAirdrop();
    }
    if (this.airdrop) {
      this.airdrop.y += 30 * dt;
      this.airdrop.sway += dt * 3.2;
      if (this.airdrop.y >= this.airdrop.targetY) {
        if (this.lockedTarget?.kind === 'airdrop') this.lockedTarget = null;
        this.airdrop = null;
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
      this.endlessTimer += 4.2;
      const pool = this.stage.waves.map((w) => w.type);
      this.spawnEnemy(pool[Math.floor(Math.random() * pool.length)]);
    }

    // Update Allies (drop into low-power standby when pilot stops typing for > 6.5s)
    const aspdMult = this.redOverdriveTimer > 0 ? 1.3 : 1.0;
    const allyPowerMult = reactorActive ? 1.0 : 0.2;
    const gy = this.renderer?.groundY || 320;
    const ay = this.renderer?.airY || 145;

    for (const a of this.allies) {
      if (a.attackAnim > 0) a.attackAnim = Math.max(0, a.attackAnim - dt * 4.5);
      if (a.hitFlash > 0) a.hitFlash = Math.max(0, a.hitFlash - dt);
      if (a.overdriveTimer > 0) a.overdriveTimer = Math.max(0, a.overdriveTimer - dt);
      if (a.invulnTimer > 0) a.invulnTimer = Math.max(0, a.invulnTimer - dt);

      if (a.kbTimer > 0) {
        a.kbTimer = Math.max(0, a.kbTimer - dt);
        const prog = 1 - a.kbTimer / a.kbDuration;
        a.x = Math.max(42, Math.min(955, a.x + a.kbVx * dt));
        a.kbZ = Math.sin(prog * Math.PI) * a.kbHeight;
        a.kbRot = -Math.sin(prog * Math.PI) * 0.45;
        if (a.kbTimer === 0) {
          a.kbZ = 0;
          a.kbRot = 0;
        }
        continue;
      }

      if (a.attackCd > 0) a.attackCd -= dt * aspdMult * allyPowerMult;

      const target = this.findNearestEnemy(a.x, a.range, a.antiAir);
      const canHitEnemyBase = 955 - a.x <= a.range;

      if (target || canHitEnemyBase) {
        if (a.attackCd <= 0) {
          a.attackCd = a.attackInterval;
          a.attackAnim = 1;
          if (target) {
            this.performAllyAttack(a, target);
          } else {
            this.performAllyBaseAttack(a);
          }
        }
      } else {
        a.x = Math.min(955, a.x + a.speed * allyPowerMult * dt);
      }
    }

    // Update Enemies
    for (const e of this.enemies) {
      if (e.attackAnim > 0) e.attackAnim = Math.max(0, e.attackAnim - dt * 4.5);
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);

      if (e.kbTimer > 0) {
        e.kbTimer = Math.max(0, e.kbTimer - dt);
        const prog = 1 - e.kbTimer / e.kbDuration;
        e.x = Math.max(45, Math.min(955, e.x + e.kbVx * dt));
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

      // Boss Red-Ring Shield QTE fused directly onto Boss head prompt!
      if (e.isBoss) {
        const aliveAllyCount = this.allies.filter((a) => a.hp > 0).length;
        const bossSwarmRate =
          aliveAllyCount >= this.swarmThreshold
            ? 1 + (aliveAllyCount - this.swarmThreshold + 1) * (0.15 + (this.stage.id - 1) * 0.05)
            : 1;
        if (!e.charging) {
          e.chargeTimer -= dt * bossSwarmRate;
          if (e.chargeTimer <= 0) {
            e.charging = true;
            e.chargeRemaining = e.chargeDuration;
            // Upgrade head prompt to a Boss break word unless player is already mid-word on this Boss
            const isLockedHere = this.lockedTarget?.kind === 'enemy' && this.lockedTarget.uid === e.uid;
            if (!isLockedHere || !e.prompt || e.prompt.progress === 0) {
              const { lang, difficulty } = this.save.settings;
              const used = this.getUsedFirstCodes({ kind: 'enemy', uid: e.uid });
              e.prompt = generateUniquePrompt(lang, difficulty, 3, used, true);
            }
            sound.bossSpawn();
            this.spawnText(e.x, gy - 132, '⚠️ 快破盾！', '#fde047', 20);
          }
        } else {
          e.chargeRemaining -= dt;
          if (e.chargeRemaining <= 0) {
            e.charging = false;
            e.chargeTimer = Math.max(6.2, 10.5 - (this.stage.id - 1) * 0.9);
            sound.explosion();
            this.triggerShake(13, 0.32);
            this.spawnShockwave(e.x, gy - 50, '#ef4444', 150);
            this.allies.forEach((a) => {
              if (Math.abs(a.x - e.x) < 230) {
                this.applyKnockback(a, 'ally', 1.2);
                this.damageAlly(a, Math.round(e.atk * 0.8));
              }
            });
            this.spawnText(e.x, gy - 115, '💢 魔王震波！', '#f87171', 20);
          }
        }
      }

      const rangedTarget = this.findNearestAlly(e.x, e.range);
      const canHitPlayerBase = e.x - 42 <= e.range;

      if (rangedTarget || canHitPlayerBase) {
        if (e.attackCd <= 0) {
          e.attackCd = e.attackInterval;
          e.attackAnim = 1;
          this.performEnemyAttack(e, rangedTarget, gy, ay);
        }
      } else {
        e.x = Math.max(42, e.x - e.speed * speedMult * dt);
      }
    }

    // Enemy Fortress anti-swarm ultimates & super-ultimate
    this.stepEnemyFortressUltimate(dt);

    // Update Parabolic Projectiles & trigger impact on arrival!
    this.updateProjectiles(dt);

    // Cleanup dead units & resync target tags
    const prevEnemyCount = this.enemies.length;
    this.allies = this.allies.filter((a) => a.hp > 0);
    this.enemies = this.enemies.filter((e) => e.hp > 0);
    if (this.enemies.length !== prevEnemyCount) {
      this.syncTargetPrompts();
    } else if (!this.enemyBasePrompt && this.enemies.length === 0) {
      this.syncTargetPrompts();
    }

    // Update beams, slashes, shockwaves, particles, floating texts
    for (const b of this.beams) b.life -= dt;
    this.beams = this.beams.filter((b) => b.life > 0);

    for (const sl of this.slashes) sl.life -= dt;
    this.slashes = this.slashes.filter((sl) => sl.life > 0);

    for (const sw of this.shockwaves) sw.life -= dt;
    this.shockwaves = this.shockwaves.filter((sw) => sw.life > 0);

    for (const pt of this.particles) {
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 240 * dt;
      pt.life -= dt;
    }
    this.particles = this.particles.filter((pt) => pt.life > 0);

    for (const ft of this.floatingTexts) {
      ft.y -= 32 * dt;
      ft.life -= dt;
    }
    this.floatingTexts = this.floatingTexts.filter((ft) => ft.life > 0);

    if (Math.floor(this.time * 10) !== Math.floor((this.time - dt) * 10)) {
      this.emitHud();
    }
  }

  updateProjectiles(dt) {
    const remaining = [];
    for (const p of this.projectiles) {
      p.elapsed += dt;
      const t = Math.min(1, p.elapsed / p.duration);
      const prevX = p.x;
      const prevY = p.y;
      p.x = p.x0 + (p.x1 - p.x0) * t;
      p.y = p.y0 + (p.y1 - p.y0) * t - Math.sin(t * Math.PI) * p.arcHeight;
      p.angle = Math.atan2(p.y - prevY, p.x - prevX);

      // Subtle exhaust puff for missiles
      if (p.smoke && Math.random() < 0.45 && this.particles.length < MAX_PARTICLES) {
        this.particles.push({
          x: p.x,
          y: p.y,
          vx: -18 + (Math.random() - 0.5) * 20,
          vy: -15 + (Math.random() - 0.5) * 20,
          color: '#cbd5e1',
          size: 3,
          life: 0.22,
          maxLife: 0.22,
        });
      }

      if (t >= 1) {
        this.resolveProjectileImpact(p);
      } else {
        remaining.push(p);
      }
    }
    this.projectiles = remaining;
  }

  getAllyVisualScale(a) {
    const evoScale = a.evoStage >= 2 ? 1.16 : a.evoStage >= 1 ? 1.08 : 1.0;
    return (a.scale || 1) * evoScale;
  }

  resolveProjectileImpact(p) {
    if (!this.running) return;
    if (p.side === 'ally') {
      if (p.aoe) {
        if (p.kind === 'star_nova') {
          sound.explosion();
          this.spawnShockwave(p.x1, p.y1, '#facc15', p.aoeRadius * 0.92);
          this.spawnShockwave(p.x1, p.y1, '#38bdf8', p.aoeRadius * 0.56);
          this.spawnExplosion(p.x1, p.y1, '#facc15', 14);
          this.spawnExplosion(p.x1, p.y1, '#38bdf8', 7);
        } else if (p.kind === 'plasma_orb') {
          this.spawnShockwave(p.x1, p.y1, '#a855f7', p.aoeRadius * 0.85);
          this.spawnExplosion(p.x1, p.y1, '#67e8f9', 9);
        } else {
          sound.explosion();
          this.spawnShockwave(p.x1, p.y1, p.color, p.aoeRadius * 0.85);
          this.spawnExplosion(p.x1, p.y1, p.color, 11);
        }
        this.enemies.forEach((e) => {
          if (e.hp > 0 && Math.abs(e.x - p.x1) <= p.aoeRadius && (p.antiAir || !e.flying)) {
            this.damageEnemy(e, p.dmg, p.color, false);
            if (p.slowEffect > 0) e.slowTimer = Math.max(e.slowTimer, p.slowEffect);
          }
        });
        if (p.hitBase) {
          this.damageEnemyBase(p.dmg, false);
        }
      } else {
        const target = this.enemies.find((e) => e.uid === p.targetUid && e.hp > 0);
        if (target) {
          this.damageEnemy(target, p.dmg, p.color, false);
          if (p.slowEffect > 0) target.slowTimer = Math.max(target.slowTimer, p.slowEffect);
        } else if (p.hitBase) {
          this.damageEnemyBase(p.dmg, false);
        }
        this.spawnExplosion(p.x1, p.y1, p.accent || p.color, p.kind === 'pulse_bolt' ? 5 : 6);
      }
    } else {
      // Enemy projectile impact
      if (p.aoe) {
        sound.explosion();
        this.spawnShockwave(p.x1, p.y1, p.color, p.aoeRadius * 0.8);
        this.spawnExplosion(p.x1, p.y1, p.color, 9);
        this.allies.forEach((a) => {
          if (a.hp > 0 && Math.abs(a.x - p.x1) <= p.aoeRadius) {
            this.damageAlly(a, p.dmg);
          }
        });
        if (p.hitBase) this.damagePlayerBase(p.dmg);
      } else {
        const target = this.allies.find((a) => a.uid === p.targetUid && a.hp > 0);
        if (target) this.damageAlly(target, p.dmg);
        else if (p.hitBase) this.damagePlayerBase(p.dmg);
        this.spawnExplosion(p.x1, p.y1, p.color, 5);
      }
    }
  }

  performAllyAttack(a, target) {
    const gy = this.renderer?.groundY || 320;
    const ay = this.renderer?.airY || 145;
    const vs = this.getAllyVisualScale(a);
    const mx = a.x + Math.round(16 * vs);
    const uy = gy - Math.round(42 * vs);
    const ty = (target.flying ? ay - 12 : gy - 36) - (target.kbZ || 0);
    const effAtk = this.reactorTimer > 0 ? a.atk : Math.max(1, Math.round(a.atk * 0.25));

    if (a.typeId === 'missile') {
      // Heavy cel-shaded finned rocket with smoke trail!
      this.projectiles.push({
        side: 'ally',
        kind: 'rocket',
        x0: mx,
        y0: uy - 6,
        x1: target.x,
        y1: ty,
        x: mx,
        y: uy - 6,
        angle: -0.4,
        arcHeight: 72,
        elapsed: 0,
        duration: 0.34,
        radius: 7,
        color: '#f97316',
        accent: '#fde047',
        smoke: true,
        dmg: effAtk,
        aoe: true,
        aoeRadius: a.aoeRadius || 82,
        antiAir: a.antiAir,
        slowEffect: a.slowEffect,
        targetUid: target.uid,
        hitBase: false,
      });
      return;
    }

    if (a.typeId === 'funnel') {
      // Twin orbiting violet-cyan crystal orbs with crackling arc!
      sound.laser();
      this.projectiles.push({
        side: 'ally',
        kind: 'plasma_orb',
        x0: mx - 4,
        y0: uy - 14,
        x1: target.x,
        y1: ty,
        x: mx - 4,
        y: uy - 14,
        angle: 0,
        arcHeight: 42,
        elapsed: 0,
        duration: 0.24,
        radius: 6.5,
        color: '#a855f7',
        accent: '#67e8f9',
        smoke: false,
        dmg: effAtk,
        aoe: true,
        aoeRadius: a.aoeRadius || 60,
        antiAir: true,
        slowEffect: a.slowEffect,
        targetUid: target.uid,
        hitBase: false,
      });
      return;
    }

    if (a.typeId === 'beam') {
      // Fast twin parallel neon-green pulse laser darts!
      sound.laser();
      this.projectiles.push({
        side: 'ally',
        kind: 'pulse_bolt',
        x0: mx,
        y0: uy,
        x1: target.x,
        y1: ty,
        x: mx,
        y: uy,
        angle: Math.atan2(ty - uy, target.x - mx),
        arcHeight: 0,
        elapsed: 0,
        duration: 0.14,
        radius: 5.5,
        color: '#22c55e',
        accent: '#bef264',
        smoke: false,
        dmg: effAtk,
        aoe: false,
        aoeRadius: 0,
        antiAir: true,
        slowEffect: 0,
        targetUid: target.uid,
        hitBase: false,
      });
      return;
    }

    if (a.typeId === 'ace') {
      // Royal Star-Nova Cannonball + twin wing-cannon flare streaks!
      sound.laser();
      this.beams.push({
        x1: mx - 6,
        y1: uy - 18,
        x2: mx + 44,
        y2: uy - 4,
        color: '#38bdf8',
        width: 4.5,
        life: 0.14,
        maxLife: 0.14,
      });
      this.beams.push({
        x1: mx - 6,
        y1: uy + 14,
        x2: mx + 44,
        y2: uy + 2,
        color: '#facc15',
        width: 4.5,
        life: 0.14,
        maxLife: 0.14,
      });
      this.projectiles.push({
        side: 'ally',
        kind: 'star_nova',
        x0: mx + 6,
        y0: uy - 4,
        x1: target.x,
        y1: ty,
        x: mx + 6,
        y: uy - 4,
        angle: Math.atan2(ty - uy, target.x - mx),
        arcHeight: 22,
        elapsed: 0,
        duration: 0.22,
        radius: 10.5,
        color: '#facc15',
        accent: '#38bdf8',
        smoke: false,
        dmg: effAtk,
        aoe: true,
        aoeRadius: a.aoeRadius || 110,
        antiAir: true,
        slowEffect: 0,
        targetUid: target.uid,
        hitBase: false,
      });
      return;
    }

    if (a.typeId === 'saber') {
      sound.slash();
      this.slashes.push({
        kind: 'cross_slash',
        x: target.x - 6,
        y: ty,
        dir: 1,
        radius: Math.round(40 * vs),
        color: '#67e8f9',
        accent: '#ef4444',
        life: 0.2,
        maxLife: 0.2,
      });
      this.spawnExplosion(target.x, ty, '#67e8f9', 6);
    } else if (a.typeId === 'shield') {
      sound.shieldHit();
      this.slashes.push({
        kind: 'shield_bash',
        x: mx + 8,
        y: uy + 4,
        dir: 1,
        radius: Math.round(28 * vs),
        color: '#38bdf8',
        accent: '#facc15',
        life: 0.18,
        maxLife: 0.18,
      });
    }

    if (a.aoe) {
      this.enemies.forEach((e) => {
        if (Math.abs(e.x - target.x) <= a.aoeRadius && (a.antiAir || !e.flying)) {
          this.damageEnemy(e, effAtk, a.color, false);
          if (a.slowEffect > 0) e.slowTimer = Math.max(e.slowTimer, a.slowEffect);
        }
      });
    } else {
      this.damageEnemy(target, effAtk, a.color, false);
      if (a.slowEffect > 0) target.slowTimer = Math.max(target.slowTimer, a.slowEffect);
    }
  }

  performAllyBaseAttack(a) {
    const gy = this.renderer?.groundY || 320;
    const vs = this.getAllyVisualScale(a);
    const mx = a.x + Math.round(16 * vs);
    const uy = gy - Math.round(42 * vs);
    const effAtk = this.reactorTimer > 0 ? a.atk : Math.max(1, Math.round(a.atk * 0.25));

    if (a.typeId === 'missile' || a.typeId === 'funnel' || a.typeId === 'beam' || a.typeId === 'ace') {
      const kindMap = {
        missile: 'rocket',
        funnel: 'plasma_orb',
        beam: 'pulse_bolt',
        ace: 'star_nova',
      };
      if (a.typeId !== 'missile') sound.laser();
      this.projectiles.push({
        side: 'ally',
        kind: kindMap[a.typeId],
        x0: mx,
        y0: uy - (a.typeId === 'funnel' ? 12 : 4),
        x1: 955,
        y1: gy - 64,
        x: mx,
        y: uy - 4,
        angle: -0.25,
        arcHeight: a.typeId === 'beam' ? 0 : a.typeId === 'ace' ? 24 : 56,
        elapsed: 0,
        duration: a.typeId === 'beam' ? 0.14 : a.typeId === 'ace' ? 0.22 : 0.3,
        radius: a.typeId === 'ace' ? 10.5 : a.typeId === 'missile' ? 7 : 6,
        color: a.typeId === 'ace' ? '#facc15' : a.color,
        accent: a.typeId === 'ace' ? '#38bdf8' : a.accent,
        smoke: a.typeId === 'missile',
        dmg: effAtk,
        aoe: a.typeId === 'ace',
        aoeRadius: a.typeId === 'ace' ? 80 : 0,
        antiAir: false,
        slowEffect: 0,
        targetUid: null,
        hitBase: true,
      });
      return;
    }
    if (a.typeId === 'saber') {
      sound.slash();
      this.slashes.push({
        kind: 'cross_slash',
        x: 945,
        y: gy - 54,
        dir: 1,
        radius: Math.round(38 * vs),
        color: '#67e8f9',
        accent: '#ef4444',
        life: 0.2,
        maxLife: 0.2,
      });
    } else {
      sound.shieldHit();
      this.slashes.push({
        kind: 'shield_bash',
        x: 945,
        y: gy - 46,
        dir: 1,
        radius: Math.round(28 * vs),
        color: '#38bdf8',
        accent: '#facc15',
        life: 0.18,
        maxLife: 0.18,
      });
    }
    this.damageEnemyBase(effAtk, false);
    this.spawnExplosion(955, gy - 54, a.color, 6);
  }

  performEnemyAttack(e, target, gy, ay) {
    const ey = (e.flying ? ay : gy) - 36;
    const tx = target ? target.x : 44;
    const ty = target ? gy - 36 - (target.kbZ || 0) : gy - 64;

    if (e.typeId === 'artillery') {
      this.projectiles.push({
        side: 'enemy',
        kind: 'mortar_shell',
        x0: e.x - 14,
        y0: ey - 8,
        x1: tx,
        y1: ty,
        x: e.x - 14,
        y: ey - 8,
        angle: -2.6,
        arcHeight: 72,
        elapsed: 0,
        duration: 0.42,
        radius: 6.5,
        color: '#f43f5e',
        accent: '#fda4af',
        smoke: true,
        dmg: e.atk,
        aoe: true,
        aoeRadius: e.aoeRadius || 65,
        targetUid: target?.uid || null,
        hitBase: !target,
      });
      return;
    }

    if (e.typeId === 'ufo') {
      this.projectiles.push({
        side: 'enemy',
        kind: 'ufo_ring',
        x0: e.x - 10,
        y0: ey + 6,
        x1: tx,
        y1: ty,
        x: e.x - 10,
        y: ey + 6,
        angle: Math.PI,
        arcHeight: 10,
        elapsed: 0,
        duration: 0.25,
        radius: 6,
        color: '#34d399',
        accent: '#a7f3d0',
        smoke: false,
        dmg: e.atk,
        aoe: false,
        aoeRadius: 0,
        targetUid: target?.uid || null,
        hitBase: !target,
      });
      return;
    }

    // Melee / Boss slash VFX
    this.slashes.push({
      x: tx + 6,
      y: ty,
      dir: -1,
      radius: e.isBoss ? 52 : 28,
      color: '#f43f5e',
      accent: '#fde047',
      life: 0.16,
      maxLife: 0.16,
    });

    if (target) {
      if (e.aoe) {
        this.allies.forEach((a) => {
          if (Math.abs(a.x - target.x) <= e.aoeRadius) {
            this.damageAlly(a, e.atk);
          }
        });
        this.spawnExplosion(target.x, gy - 32, '#f43f5e', 8);
      } else {
        this.damageAlly(target, e.atk);
      }
    } else {
      this.damagePlayerBase(e.atk);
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

  damageEnemy(e, rawDmg, color = '#ffffff', showNumber = false, isCrit = false, fromTyping = false) {
    if (e.hp <= 0) return;
    const dmg = e.armored ? Math.max(4, Math.round(rawDmg * 0.72)) : rawDmg;
    e.hp -= dmg;
    e.hitFlash = 0.11;

    const gy = this.renderer?.groundY || 320;
    const ay = this.renderer?.airY || 145;
    const baseY = (e.flying ? ay : gy) - 44 - (e.kbZ || 0);

    if (showNumber) {
      this.spawnText(
        e.x + (Math.random() - 0.5) * 18,
        baseY - 12,
        isCrit ? `💥 -${dmg}` : `-${dmg}`,
        isCrit ? '#fde047' : color,
        isCrit ? 19 : 14
      );
    }

    // Battle Cats KB threshold check!
    while (e.hp > 0 && e.kbRemaining > 0 && e.hp <= e.nextKbHp) {
      e.kbRemaining -= 1;
      e.nextKbHp = e.maxHp * (e.kbRemaining / e.kbCount);
      this.applyKnockback(e, 'enemy', e.isBoss ? 0.85 : 1.0);
    }

    if (e.hp <= 0) {
      this.kills += 1;
      const energyGain = fromTyping
        ? e.reward
        : (this.reactorTimer > 0 ? Math.max(4, Math.round(e.reward * 0.25)) : 0);
      if (energyGain > 0) {
        this.energy = Math.min(this.getMaxEnergy(), this.energy + energyGain);
      }
      this.spawnExplosion(e.x, (e.flying ? ay : gy) - 32, e.color, e.isBoss ? 24 : 11);
      this.spawnShockwave(e.x, (e.flying ? ay : gy) - 32, e.accent || '#fde047', e.isBoss ? 90 : 48);
      if (energyGain > 0) {
        this.spawnText(
          e.x,
          (e.flying ? ay : gy) - 56,
          `+${energyGain}⚡`,
          fromTyping ? '#fde047' : '#cbd5e1',
          fromTyping ? 15 : 12
        );
      }
    }
  }

  damageAlly(a, dmg) {
    if (a.invulnTimer > 0 || a.hp <= 0) return;
    a.hp -= dmg;
    a.hitFlash = 0.1;

    while (a.hp > 0 && a.kbRemaining > 0 && a.hp <= a.nextKbHp) {
      a.kbRemaining -= 1;
      a.nextKbHp = a.maxHp * (a.kbRemaining / a.kbCount);
      this.applyKnockback(a, 'ally', 0.9);
    }

    if (a.hp <= 0 && a.typeId === 'shield' && !a.survivedOnce && this.hasTalent('b1') && Math.random() < 0.35) {
      a.hp = 1;
      a.survivedOnce = true;
      a.invulnTimer = 1.5;
      this.spawnText(a.x, (this.renderer?.groundY || 320) - 68, '🛡️ 撐住了！', '#38bdf8', 15);
    }
  }

  damageEnemyBase(dmg, showNumber = false) {
    if (this.enemyBaseHp <= 0) return;
    this.enemyBaseHp = Math.max(0, this.enemyBaseHp - dmg);
    this.enemyBaseHitFlash = 0.11;

    if (showNumber) {
      this.spawnText(935, (this.renderer?.groundY || 320) - 96, `-${dmg}`, '#38bdf8', 14);
    }

    if (!this.bossSpawned && this.stage.bossTriggerRatio > 0 && this.enemyBaseHp / this.enemyBaseMaxHp <= this.stage.bossTriggerRatio) {
      this.bossSpawned = true;
      sound.bossSpawn();
      this.triggerShake(16, 0.45);
      this.spawnShockwave(920, (this.renderer?.groundY || 320) - 56, '#f43f5e', 160);
      this.allies.forEach((a) => {
        this.applyKnockback(a, 'ally', 1.4);
      });
      this.spawnEnemy(this.stage.bossType || 'boss', this.stage.bossScaleBoost || 1.0, true);
      this.spawnText(560, 110, '⚠️ 大魔王登場！', '#f43f5e', 25);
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
    this.playerBaseHitFlash = 0.11;
    this.triggerShake(6, 0.16);

    if (!this.emergencyWaveUsed && this.hasTalent('b2') && this.playerBaseHp / this.playerBaseMaxHp <= 0.4) {
      this.emergencyWaveUsed = true;
      sound.cannon('knockback');
      this.triggerShake(14, 0.35);
      this.spawnShockwave(120, (this.renderer?.groundY || 320) - 56, '#38bdf8', 150);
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
      kills: this.kills,
      accuracy,
      maxCombo: this.maxCombo,
    });
  }

  spawnExplosion(x, y, color, count = 8) {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) break;
      const ang = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * 155;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 70,
        color,
        size: 3 + Math.random() * 4.5,
        life: 0.32 + Math.random() * 0.24,
        maxLife: 0.56,
      });
    }
  }

  spawnShockwave(x, y, color = '#facc15', maxRadius = 56) {
    this.shockwaves.push({
      x,
      y,
      color,
      maxRadius,
      life: 0.26,
      maxLife: 0.26,
    });
  }

  spawnText(x, y, text, color = '#fff', size = 15) {
    if (this.floatingTexts.length >= MAX_FLOATING_TEXTS) {
      this.floatingTexts.shift();
    }
    this.floatingTexts.push({ x, y, text, color, size, life: 0.95, maxLife: 0.95 });
  }

  emitHud() {
    const primaryPrompt = this.getLockedPrompt();
    const primaryCode = primaryPrompt ? primaryPrompt.keys[primaryPrompt.progress]?.code : null;
    const candidateCodes = new Set();

    if (this.airdrop && this.airdrop.prompt) {
      const ac = this.airdrop.prompt.keys[this.airdrop.prompt.progress]?.code;
      if (ac) candidateCodes.add(ac);
    }
    for (const e of this.enemies) {
      if (e.hp <= 0 || !e.prompt) continue;
      const ec = e.prompt.keys[e.prompt.progress]?.code;
      if (ec) candidateCodes.add(ec);
    }
    if (this.enemyBasePrompt) {
      const bc = this.enemyBasePrompt.keys[this.enemyBasePrompt.progress]?.code;
      if (bc) candidateCodes.add(bc);
    }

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
      kills: this.kills,
      autoDeploy: this.autoDeploy,
      selectedCardIdx: this.selectedCardIdx,
      unitCapPerType: this.unitCapPerType,
      cards: this.cards.map((c) => ({
        ...c,
        activeCount: this.allies.filter((a) => a.typeId === c.def.id).length,
        canAfford: this.energy >= c.cost && c.cooldown <= 0,
        cdRatio: c.maxCooldown > 0 ? Math.min(1, c.cooldown / c.maxCooldown) : 0,
      })),
      primaryCode,
      candidateCodes,
      enlargeHint: this.enlargeHint,
    });
  }
}
