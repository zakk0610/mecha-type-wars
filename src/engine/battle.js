// v3.0 Route B Battle Engine: Target-Typing Sniper + Auto/Click Mecha Push
// - SINGLE typing focus: words live directly over battlefield enemies, parachute airdrops,
//   charging Bosses, and the enemy base (zero dead air, zero split attention!).
// - Per-key instant sniper beam + hit flash + damage numbers; completing a word triggers
//   a high-impact Finisher Blast that obliterates mobs, shatters Boss shields, and showers energy!
// - Mechas deploy automatically from your deck (or anytime by clicking a card), pushing the
//   frontline with real parabolic missiles, melee slash arcs, shield shockwaves, and KB bounces.

import {
  MECHA_UNITS,
  MECHA_COMBINERS,
  COMBINER_CLASS_MODS,
  COMBINE_ANIM_DURATION,
  COMBINE_COOLDOWN,
  COMBINE_FIELD_CAP,
  COMBINE_STD_INTERVAL,
  ENEMY_BURN_TRUE_SCALE,
  BASE_PASSIVE_SKILLS,
  ENEMY_BASE_PASSIVE_SKILLS,
  getEnemyBasePassiveStats,
  BASE_TURRETS,
  AIR_CANNON_DODGE_RATES,
  ENEMY_TYPES,
  STAGES,
  YOKAI_GATTAI_RECIPE,
  AIRDROP_CHIPS,
  KB_MODES,
  getAccuracyRewardMult,
  getCannonCutinConfig,
  getEnemyCannonDef,
  getEnemyCannonCutinConfig,
  getStageGimmickDef,
} from '../data/gameData.js';
import { CODE_TO_KEY, FINGER_LABELS, generateUniquePrompt, recordRecentPromptKey } from '../data/keyboardMap.js';
import {
  getEvolutionStage,
  getTurretEvolutionStage,
  getBaseStats,
  getBaseSkillStats,
  getTalentRank,
  getKeystoneRune,
  getDominantTalentBranch,
  getEffectiveKbMode,
  getProgressRewardScale,
  getRewardMultiplier,
  MAX_POSITIVE_GOLD_MULT,
  getLocalDateString,
  isDailyBountyActive,
  getDailyBountyBaseGold,
  getCombinerReadiness,
  recordKeyStat,
  MYSTERY_CHEST_SPRINT_MIN_HITS,
  MYSTERY_CHEST_ENDLESS_MIN_HITS,
  canClaimMysteryChest,
} from './storage.js';
import { sound } from './audio.js';
import { resolveMechaDefenseDamage, resolveFortressDefenseDamage } from './defense.js';
import {
  FORM_UNLOCK_LEVEL,
  getActiveMechaForm,
  resolveEffectiveMechaStats,
} from './mechaForms.js';
import {
  CONQUEST_AFFIXES,
  CONQUEST_DEFENSE_REWARD_MULT,
  CONQUEST_EXP_MULT,
} from '../data/conquestData.js';
import { getConquestBonuses } from './conquest.js';

const MAX_TAGGED_ENEMIES = 4;
const DEAD_PROMPT_GRACE_SEC = 1.2;
const DEAD_PROMPT_GRACE_STARTER_SEC = 1.5;
const LOCKED_EXECUTION_PROTECT_SEC = 2.0;
const MAX_DEAD_PROMPT_GRACE = 8;
const PLAYER_BASE_REPAIR_BASE_RATIO = 0.04;
const PLAYER_BASE_REPAIR_STAGE_CAP_RATIO = 0.25;
const PLAYER_BASE_REPAIR_ENDLESS_WAVE_CAP_RATIO = 0.06;
const MAX_PARTICLES = 160;
const MAX_FLOATING_TEXTS = 48;
const MAX_FIRE_ZONES = 10;
const MAX_BEAMS = 48;
const MAX_SHOCKWAVES = 32;
const MAX_CHAIN_ARCS = 48;
const MAX_SLASHES = 32;
const MAX_AFTERIMAGES = 32;
const MAX_MUZZLE_FLASHES = 24;
const MAX_ENERGY_ORBS = 30;
const REACTOR_ACTIVE_WINDOW = 6.5;
const KB_MODE_STRICTNESS = { guide: 0, fade: 1, blind: 2 };
const OVERHEAT_MAX = 100;
const OVERHEAT_MISS_GAIN = 35;
const OVERHEAT_RAPID_GAIN = 50;
const OVERHEAT_RAPID_WINDOW = 0.45;
const OVERHEAT_HIT_COOL = 20;
const OVERHEAT_DECAY_PER_SEC = 25;
const OVERHEAT_LOCK_SEC = 2.0;
const OVERHEAT_MASH_EXTEND = 0.35;
const OVERHEAT_MAX_LOCK_SEC = 3.5;

const GLOBAL_TIMER_KEYS = [
  'shakeTimer',
  'feverTimer',
  'redOverdriveTimer',
  'cannonFrenzyTimer',
  'overflowTriggerCd',
  'cappedBarrageCd',
  'enemyBaseHitFlash',
  'enemyBaseBlockFlash',
  'enemyBasePassiveFlash',
  'enemyBasePassiveGlobalCd',
  'playerBaseHitFlash',
  'playerBaseBlockFlash',
  'playerBasePassiveFlash',
  'playerBaseGuardTextCd',
  'reactorTimer',
  'combineCooldown',
];

const ALLY_TIMER_KEYS = [
  'hitFlash',
  'overdriveTimer',
  'invulnTimer',
  'counterCd',
  'guardShieldCd',
  'guardTextCd',
  'statusTextCd',
  'defBreakTimer',
  'shockTimer',
  'beastFrenzyTimer',
  'linkHasteTimer',
  'dragoonRallyTimer',
];

const ENEMY_TIMER_KEYS = [
  'hitFlash',
  'markedTimer',
  'armorBreakTimer',
  'bossArmorTimer',
  'wildPressureTimer',
];

const DEMON_BOSS_BEAM_OFFSETS = [-140, -50, 40];

function compactInPlace(arr, pred) {
  let write = 0;
  for (let i = 0; i < arr.length; i++) {
    const item = arr[i];
    if (pred(item)) {
      if (write !== i) arr[write] = item;
      write += 1;
    }
  }
  arr.length = write;
}

function pushCapped(arr, item, maxLen) {
  if (arr.length < maxLen) {
    arr.push(item);
    return;
  }
  const idx = (arr._ringIdx || 0) % maxLen;
  arr[idx] = item;
  arr._ringIdx = (idx + 1) % maxLen;
}

function unitY(unit, gy, ay, groundOffset = 0, airOffset = 0) {
  return unit.flying ? ay - airOffset : gy - groundOffset;
}

function decTimers(obj, keys, dt) {
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (obj[k] > 0) obj[k] = Math.max(0, obj[k] - dt);
  }
}

export class BattleEngine {
  constructor(stage, save, renderer, callbacks, options = {}) {
    this.stage = stage;
    this.save = save;
    this.renderer = renderer;
    this.callbacks = callbacks; // { onHudUpdate, onBattleEnd, onKeyFeedback, onExpGain }
    this.battleDateStr = options?.todayStr || getLocalDateString();

    this.uidCounter = 1;
    this.running = false;
    this.paused = false;
    this.rafId = null;
    this.lastTime = 0;

    // Diablo-style Pilot Attributes, Multi-Rank Talents, Keystone Runes & Paragon (cached once — fixed during battle)
    const st = save.statPointsSpent || { atk: 0, def: 0, spd: 0, eco: 0 };
    const atkPts = st.atk || 0;
    const spdPts = st.spd || 0;
    const defPts = st.def || 0;
    const ecoPts = st.eco || 0;
    // Soft-cap diminishing return past 30 pts so Lv.31+ stats + Paragon don't explode exponentially
    const effStat = (pts) => Math.min(30, pts) + Math.max(0, pts - 30) * 0.4;
    const effAtk = effStat(atkPts);
    const effSpd = effStat(spdPts);
    const effDef = effStat(defPts);
    const effEco = effStat(ecoPts);

    const pg = save.paragonPointsSpent || { might: 0, bastion: 0, tempo: 0, fortune: 0 };
    const mightPts = pg.might || 0;
    const bastionPts = pg.bastion || 0;
    const tempoPts = pg.tempo || 0;
    const fortunePts = pg.fortune || 0;
    this.conquestBonuses = getConquestBonuses(save);
    this.paragonAtkMult = 1 + mightPts * 0.03;
    this.paragonHpMult = 1 + bastionPts * 0.035;
    this.paragonTempoMult = 1 + tempoPts * 0.02;
    this.paragonFortuneMult = 1 + Math.min(0.25, fortunePts * 0.005) + (this.conquestBonuses.fortuneBonus || 0);
    this.conquestExpBonus = this.conquestBonuses.expBonus || 0;
    this.conquestKeyEnergyBonus = this.conquestBonuses.keyEnergyBonus || 0;

    this._talentRanks = Object.create(null);
    if (save.talentRanks && typeof save.talentRanks === 'object') {
      for (const id of Object.keys(save.talentRanks)) {
        const r = getTalentRank(save, id);
        if (r > 0) this._talentRanks[id] = r;
      }
    }
    if (Array.isArray(save.talents)) {
      for (const id of save.talents) {
        if (this._talentRanks[id] === undefined) {
          const r = getTalentRank(save, id);
          if (r > 0) this._talentRanks[id] = r;
        }
      }
    }
    this.talentRank = (id) => this._talentRanks[id] || 0;
    this.hasTalent = (id) => (this._talentRanks[id] || 0) > 0;
    this.keystoneRune = (ksId) => getKeystoneRune(save, ksId);

    // Per-frame caches & reusable HUD structures
    this._frameCacheValid = false;
    this._aliveAllyCount = 0;
    this._hasAceResonance = false;
    this._allyCountsByType = Object.create(null);
    this._hudCandidateCodes = new Set();

    // 4 Attributes + 5/10/20 Point Milestones + Blind-Typing Bonus + Paragon
    this.kbMode = getEffectiveKbMode(save);
    this.worstKbModeUsed = this.kbMode;
    this.feverHits = 0;
    const kbDef = KB_MODES[this.kbMode] || KB_MODES.guide;
    this.typingDmgBonus = 1 + (kbDef.dmgBonus || 0) + (this.conquestBonuses.typingBonus || 0);
    this.kbCannonChargeBonus = kbDef.cannonChargeBonus || 0;
    this.kbBossArmorBreakBonus = kbDef.bossArmorBreakBonus || 0;
    this.kbFinisherBossBonus = kbDef.finisherBossBonus || 0;

    this.atkMult = (1 + effAtk * 0.06) * this.paragonAtkMult * (1 + (this.conquestBonuses.atkBonus || 0));
    this.armorPen = Math.min(0.6, effAtk * 0.03);
    this.atkM5 = atkPts >= 5;
    this.atkM10 = atkPts >= 10;
    this.atkM20 = atkPts >= 20;

    this.critChance = Math.min(0.75, 0.05 + effSpd * 0.03 + (kbDef.critBonus || 0));
    this.cdMult = Math.max(0.5, 1 / (1 + effSpd * 0.03));
    this.spdAspdMult = Math.min(2.6, (1 + effSpd * 0.03) * this.paragonTempoMult);
    this.stunBonus = Math.min(2.2, effSpd * 0.15);
    this.spdM5 = spdPts >= 5;
    this.spdM10 = spdPts >= 10;
    this.spdM20 = spdPts >= 20;

    this.defMult = 1 + effDef * 0.05;
    this.allyHpMult = (1 + effDef * 0.05) * this.paragonHpMult * (1 + (this.conquestBonuses.hpBonus || 0));
    this.ultDmgReduce = Math.min(0.4, effDef * 0.02);
    this.defM5 = defPts >= 5;
    this.defM10 = defPts >= 10;
    this.defM20 = defPts >= 20;

    // Turret + Turret Upgrade Level (Lv.1-10, with Lv.5 / Lv.10 qualitative evolutions); null until player buys a base cannon
    this.turretDef = save.selectedTurret
      ? (BASE_TURRETS.find((t) => t.id === save.selectedTurret) || null)
      : null;
    this.turretLv = this.turretDef
      ? Math.max(1, Number(save.turretLevels?.[this.turretDef.id]) || 1)
      : 1;
    this.turretEvo = getTurretEvolutionStage(this.turretLv);

    this.ecoMult = 1 + effEco * 0.08;
    this.cannonDmgMult =
      (1 + effEco * 0.06) *
      (1 + (this.turretLv - 1) * 0.12) *
      this.paragonAtkMult *
      (1 + (this.conquestBonuses.cannonDmgBonus || 0));
    const rawCannonChargeMult =
      (1 + effEco * 0.025) *
      (1 + (this.turretLv - 1) * 0.03) *
      (1 + this.talentRank('c3') * 0.25) *
      (this.hasTalent('c4') ? 1.6 : 1) *
      this.paragonTempoMult;
    this.cannonChargeMult = Math.min(2.6, rawCannonChargeMult);
    this.ecoM5 = ecoPts >= 5;
    this.ecoM10 = ecoPts >= 10;
    this.ecoM20 = ecoPts >= 20;

    this.unitCapPerType = this.talentRank('b3') >= 1 ? 4 : 3;
    this.baseStats = getBaseStats(save);
    this.baseEvoStage = this.baseStats.evoStage;
    this.fortressVisualTier = this.baseStats.visualTier;

    // Auto-deploy, player-selected priority mecha & mid-battle airdrop modifiers
    this.autoDeploy = save.settings?.autoDeploy !== false;
    this.autoDeployTimer = 0.2;
    this.deployCursor = 0;
    this.selectedCardIdx = null;
    this.chipAtkMult = 1.0;
    this.chipCdMult = 1.0;

    // Stage Environmental Gimmicks (Classic 6 Stages + Demon 1-6 Escalations)
    this.stageGimmick = stage.gimmick || null;
    this.gimmickLevel = stage.gimmickLevel || (stage.isDemon ? 2 : 1);
    this.gimmickIntense = Boolean(stage.isDemon || this.gimmickLevel >= 2);
    this.gimmickConfig = stage.gimmickConfig || null;
    this.stageGimmickDef = getStageGimmickDef(stage);
    this.geysers = []; // Stage 2: { uid, x, radius, phase:'warn'|'erupt', timer, maxTimer, tickTimer, intense }
    this.nextGeyserAt = this.gimmickIntense ? 7.5 : 9.0;
    this.windState = this.stageGimmick === 'sky_wind'
      ? { dir: 1, timer: 6.5, phaseLen: 7.5, cycleIdx: 0, lightningTimer: this.gimmickConfig?.lightningInterval || 3.0 }
      : null;
    this.windLightnings = []; // Demon 3 thunderstorm bolts: { x, phase:'warn'|'strike', timer, maxTimer }
    this.gimmickTargets = []; // Stage 4/5/6/7/8/9 shootable objects: naval_core | shadow_crystal | yokai_lantern | rune_wall | lava_boulder | warp_gate | boss_satellite
    this.nextGimmickTargetAt =
      this.stageGimmick === 'naval_core'
        ? (this.gimmickIntense ? 8.5 : 10.0)
        : this.stageGimmick === 'shadow_crystal'
          ? (this.gimmickIntense ? 9.5 : 11.0)
          : this.stageGimmick === 'yokai_lantern'
            ? (this.gimmickIntense ? 7.5 : 8.5)
            : this.stageGimmick === 'rune_wall'
              ? 8.5
              : this.stageGimmick === 'lava_boulder'
                ? 9.5
                : this.stageGimmick === 'warp_gate'
                  ? 9.0
                  : 99999;
    this.lanternHealTick = 2.0;
    this.gravityState = this.stageGimmick === 'warp_gate' && !this.isTraining
      ? { mode: 'high', timer: 13.0, phaseLen: 13.0, cycleIdx: 0 }
      : null;
    this.skyPortal = this.stageGimmick === 'warp_gate' && !this.isTraining
      ? {
          x: 760,
          y: (renderer?.airY || 145) - 14,
          state: 'active', // 'active' | 'charging' | 'disabled'
          disabledTimer: 0,
          disabledMax: 10.0,
          pulse: 0,
        }
      : null;
    this.allyWarpGate = null; // Stage 9 friendly warp gate: { x, timer, maxTimer }
    this.cosmicLinks = []; // Transient visual arcs for star_pylon shield links, grav_crab pulls & void_jelly siphons
    this._mirrorReflecting = false;
    this._novaBackfiring = false;

    // Shootable parachute airdrop (no modal interruption!)
    this.airdrop = null; // { uid, x, y, targetY, sway, prompt, chip }
    const baseFirstAirdrop = this.stageGimmick === 'supply_boost'
      ? (this.isDemon ? 6.0 : 7.0)
      : 16;
    this.nextAirdropAt = Math.max(5.5, baseFirstAirdrop - this.talentRank('c3b') * 2.5);

    // Wallet & Energy (typing-powered reactor: stays in standby until pilot types)
    const c3Rank = this.talentRank('c3');
    this.walletLevel = Math.min(5, 1 + c3Rank);
    this.maxWalletLevel = 5;
    this.energy = 30 + (this.ecoM5 ? 70 : 0) + c3Rank * 30;
    this.cannonCharge = 0;
    this.dominantTalentBranch = getDominantTalentBranch(save);
    this.cannonCutin = null;
    this.reactorTimer = 0;
    this.overflowTriggerCd = 0;
    this.baseHealCd = 0;
    this.wordHealCd = 0;
    this.endlessNextWaveKills = 10;
    this.endlessSpawnCount = 0;
    this.cannonDodgeRng = Math.random;
    this.baseDefenseRng = Math.random;

    // Bases (0-default independent 3-track gold-upgraded fortress HP, armor %, block % & passive skills)
    this.playerBaseMaxHp = this.baseStats.maxHp;
    this.playerBaseHp = this.playerBaseMaxHp;
    this.playerBaseArmorPct = this.baseStats.armorPct;
    this.playerBaseBlockChance = this.baseStats.blockChance;
    this.playerBaseBlockExtraReduce = this.baseStats.blockExtraReduce;
    this.playerBaseShieldHp = 0;
    this.playerBaseMaxShieldHp = Math.round(this.playerBaseMaxHp * 0.35);
    this.playerBaseBlockFlash = 0;
    this.playerBasePassiveFlash = 0;
    this.playerBaseGuardTextCd = 0;
    const unlockedBaseSkillSet = new Set(Array.isArray(save.unlockedBaseSkills) ? save.unlockedBaseSkills : []);
    this.baseSkillConfigs = BASE_PASSIVE_SKILLS
      .filter((s) => unlockedBaseSkillSet.has(s.id))
      .map((s) => getBaseSkillStats(s, save.baseSkillLevels?.[s.id] || 1))
      .filter(Boolean);
    this.baseSkillCds = { pulse: 0, barrier: 0, thunder: 0 };
    this.baseSkillFlashes = { pulse: 0, barrier: 0, thunder: 0 };
    this.basePassiveTriggers = 0;
    this.enemyBaseMaxHp = stage.enemyBaseHp;
    this.enemyBaseHp = stage.enemyBaseHp;
    this.enemyBaseDef = Math.max(0, Number(stage.enemyBaseDef) || 0);
    this.enemyBaseGuardChance = Math.max(0.05, Math.min(0.65, Number(stage.enemyBaseGuardChance) || 0.12));
    this.enemyBaseShieldHp = 0;
    this.enemyBaseMaxShieldHp = Math.round(this.enemyBaseMaxHp * (stage.isDemon ? 0.08 : 0.12));
    this.enemyBaseBlockFlash = 0;
    this.enemyBasePassiveFlash = 0;
    this.enemyBasePassiveGlobalCd = 0;
    this.enemyBaseDefenseRng = Math.random;
    const rawEnemySkills = stage.enemyBaseSkills && typeof stage.enemyBaseSkills === 'object'
      ? stage.enemyBaseSkills
      : {};
    this.enemyBaseSkillConfigs = ENEMY_BASE_PASSIVE_SKILLS
      .filter((s) => (Number(rawEnemySkills[s.id]) || 0) > 0)
      .map((s) => getEnemyBasePassiveStats(s, rawEnemySkills[s.id], stage))
      .filter(Boolean);
    this.enemyBaseSkillCds = { pulse: 0, barrier: 0, thunder: 0 };
    this.enemyBasePassiveTriggers = 0;
    this.enemyBaseHitFlash = 0;
    this.playerBaseHitFlash = 0;
    this.emergencyWaveUsed = false;

    // Demon-King, Conquest & Training mode metadata
    this.isConquest = Boolean(stage.isConquest);
    this.conquestAffix = stage.conquestAffix || null;
    this.conquestAffixDef = stage.conquestAffixDef || (this.conquestAffix ? CONQUEST_AFFIXES[this.conquestAffix] || null : null);
    this.conquestBanner = this.conquestAffixDef
      ? {
          def: this.conquestAffixDef,
          isDefense: stage.conquestRunType === 'defense',
          timer: 2.6,
          duration: 2.6,
        }
      : stage.isConquest
        ? {
            title: `🚩 據點攻堅・${stage.name}`,
            color: '#38bdf8',
            isDefense: false,
            timer: 2.0,
            duration: 2.0,
          }
        : null;
    this.conquestAffixTimer =
      this.conquestAffix === 'air_raid'
        ? (CONQUEST_AFFIXES.air_raid.airReinforceInterval || 12)
        : this.conquestAffix === 'swift_ambush'
          ? (CONQUEST_AFFIXES.swift_ambush.ambushInterval || 12.5)
          : 0;
    this.isDemon = Boolean(stage.isDemon);
    this.isTraining = Boolean(stage.isTraining);
    this.trainingKind = stage.trainingKind || null; // 'sprint' | 'endless' | null
    this.sprintRemaining = stage.durationSec || 60;
    this.endlessWave = 1;
    this.stageTier = stage.conquestTier || stage.demonStageNum || stage.id || 1;
    this.recentPromptKeys = Array.isArray(this.callbacks.recentPromptKeys)
      ? this.callbacks.recentPromptKeys
      : [];
    this.enemySpawnSeq = 0;
    this.bossBreaks = 0;
    this.airdropsCollected = 0;
    this.cannonsFired = 0;
    this.gattaiKills = 0;
    this.combinesTriggered = 0;
    this.combineTitanKills = 0;

    // Allied Mecha Combiner system (Golden typing prompt -> 1.1s star-circle fusion)
    this.combineOffer = null; // { uid, def, memberUids, x, y, prompt }
    this.allyCombineAnims = []; // active allied fusion animations
    this.combineCooldown = 0;
    this.combineBanner = null; // { def, timer, duration } non-blocking arrival banner
    this.combinesUsedThisBattle = new Set();
    this.combineUseCounts = Object.create(null);

    // Entities & Combat Juice VFX
    this.allies = [];
    this.enemies = [];
    this.projectiles = []; // parabolic missiles, shells, plasma orbs
    this.beams = [];
    this.enemyCannonEffects = []; // 8 stage-themed enemy fortress ultimate VFX + super framing
    this.slashes = []; // melee slash arcs & shield bash waves
    this.shockwaves = []; // expanding cel-shaded impact rings
    this.fireZones = []; // ground scorch areas from missile / a2b
    this.enemyFireZones = []; // demon artillery molten lava puddles
    this.demonShards = []; // shattered hex shield crystal shards
    this.chainArcs = []; // lightning arcs from funnel / a2 crit chain / demon shock / raijin row lightning
    this.afterimages = []; // blink dash trails from saber & yokai blink-step
    this.gattaiAnims = []; // active yokai combiner fusion animations
    this.muzzleFlashes = []; // 8-point cel-shaded weapon fire bursts
    this.energyOrbs = []; // golden energy orbs arcing from typed hits/kills toward energy HUD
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
    this._expFrac = 0;
    this.feverTimer = 0;
    this.feverBonusGold = 0;
    this.consecutiveMisses = 0;
    this.redOverdriveTimer = 0;
    this.cannonFrenzyTimer = 0;
    this.missShieldLeft = this.talentRank('c1');
    this.cappedBarrageCd = 0;
    this.enlargeHint = false;
    this.overheatHeat = 0;
    this.overheatTimer = 0;
    this.overheatMaxTimer = OVERHEAT_LOCK_SEC;
    this.lastMissAt = -99;
    this.lastJamSfxAt = -99;
    this.overheatSmokeAccum = 0;

    // Boss & dynamic BGM tracking
    this.bossSpawned = false;
    this.pinchActive = false;

    // Boss Duel (Direction A prototype: Demon 5 & 6)
    this.isBossDuel = Boolean(stage.bossDuel);
    this.bossDuelConfig = stage.bossDuelConfig || null;
    this.duelBossUid = null;
    this.duelPhase = 1;
    this.duelBreakVulnTimer = 0;
    this.duelNextWeakpointAt = this.isBossDuel ? 7.5 : 99999;
    this.duelEscortTimer = this.isBossDuel ? 4.5 : 99999;
    this.duelMeteors = [];
    this.duelBanner = this.isBossDuel
      ? {
          title: `👑 魔王決戰・${stage.bossDuelConfig?.bossTitle || stage.name}`,
          subtitle: '打碎弱點核破防，直接討伐魔王！',
          color: '#e879f9',
          timer: 2.4,
          duration: 2.4,
        }
      : null;

    // Anti-swarm Enemy Fortress Ultimate & Super-Ultimate (escalates on later stages)
    this.swarmThreshold = stage.swarmThreshold ?? 5;
    this.enemyUltCooldown = stage.enemyUltCooldown ?? 16;
    this.superUltThreshold = stage.superUltThreshold ?? null;
    this.enemyUltCharge = 0;
    this.enemyUltWindup = 0;
    this.enemyUltKind = null; // 'normal' | 'super' | null
    this.enemyCannonDef = getEnemyCannonDef(stage, false, this.isDemon);
    this.enemyUltDef = this.enemyCannonDef;
    this.enemyCannonCutin = null;
    this.enemyUltCount = 0;
    this.superUltCount = 0;
    this.superUltLockout = 0;

    // Waves schedule
    this.waveStates = stage.waves.map((w) => ({
      ...w,
      spawned: 0,
      nextSpawnAt: w.delay,
    }));
    this.endlessTimer = stage.trainingKind === 'endless' ? 15.5 : 34;
    this.endlessTicks = 0;

    // Active Mecha Deck (deployed via auto-deploy or click — NO typing prompts on cards!)
    const deckIds = Array.isArray(save.deck) && save.deck.length > 0 ? save.deck : ['shield', 'beam'];
    this.cards = deckIds.map((unitId) => {
      const def = MECHA_UNITS.find((u) => u.id === unitId) || MECHA_UNITS[0];
      const lv = save.unitLevels[def.id] || 1;
      const cost = def.isAce && this.talentRank('b3') >= 2 ? Math.round(def.cost * 0.75) : def.cost;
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

    // Single Battlefield Typing Target Lock
    // { kind: 'enemy', uid } | { kind: 'airdrop', uid } | { kind: 'base' } | { kind: 'playerBase' } | null
    this.lockedTarget = null;
    this.lockedProtectUntil = 0;
    this.enemyBasePrompt = null;
    this.playerBasePrompt = null;
    this.playerBaseRepairUsed = 0;
    this.deadPromptGrace = [];
    if (this.isBossDuel) {
      this.spawnDuelPrimaryBoss();
    }
    this.syncTargetPrompts();
  }

  getDuelPrimaryBoss() {
    if (!this.isBossDuel) return null;
    return (
      this.enemies.find(
        (e) => (e.hp > 0 || e.reviving) && (e.uid === this.duelBossUid || e.isDuelPrimaryBoss)
      ) || null
    );
  }

  spawnDuelPrimaryBoss() {
    const cfg = this.bossDuelConfig || {};
    this.bossSpawned = true;
    const boss = this.spawnEnemy(this.stage.bossType || 'boss', this.stage.bossScaleBoost || 1.0, true);
    if (!boss) return null;
    boss.x = cfg.spawnX || 830;
    boss.isDuelPrimaryBoss = true;
    boss.duelTitle = cfg.bossTitle || this.stage.name;
    if (cfg.bossScale) boss.scale = cfg.bossScale;
    boss.kbCount = 4;
    boss.kbRemaining = 3;
    boss.nextKbHp = boss.maxHp * 0.75;
    if (cfg.disableBossRevive) {
      boss.reviveOnce = false;
    }
    const initShield = Math.round(boss.maxHp * (cfg.initialShieldRatio ?? 0.2));
    boss.demonShieldHp = initShield;
    boss.demonShieldMaxHp = initShield;
    this.duelBossUid = boss.uid;
    return boss;
  }

  devAdvanceBossPhase() {
    if (!this.isBossDuel || !this.running) return false;
    const boss = this.getDuelPrimaryBoss();
    if (!boss || boss.hp <= 0) return false;
    const cfg = this.bossDuelConfig || {};
    boss.demonShieldHp = 0;

    let targetRatio;
    if (this.duelPhase < 2) {
      targetRatio = Math.max(0.05, (cfg.phase2Ratio ?? 0.66) - 0.02);
    } else if (this.duelPhase < 3) {
      targetRatio = Math.max(0.05, (cfg.phase3Ratio ?? 0.33) - 0.02);
    } else {
      targetRatio = 0.04;
    }
    const targetHp = Math.max(1, Math.round(boss.maxHp * targetRatio));
    boss.hp = Math.min(boss.hp, targetHp);
    boss.hitFlash = 0.14;
    this.checkBossDuelPhaseTransition(boss);
    this.syncTargetPrompts();
    this.emitHud();
    return true;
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
  getDeadPromptGraceSec() {
    return (this.save.settings?.difficulty || 'starter') === 'starter'
      ? DEAD_PROMPT_GRACE_STARTER_SEC
      : DEAD_PROMPT_GRACE_SEC;
  }

  getPlayerBaseRepairCap() {
    const ratio = this.trainingKind === 'endless'
      ? PLAYER_BASE_REPAIR_ENDLESS_WAVE_CAP_RATIO
      : PLAYER_BASE_REPAIR_STAGE_CAP_RATIO;
    return Math.max(1, Math.round(this.playerBaseMaxHp * ratio));
  }

  getRemainingPlayerBaseRepair() {
    if (this.trainingKind === 'sprint' || this.playerBaseHp <= 0 || this.playerBaseHp >= this.playerBaseMaxHp) {
      return 0;
    }
    const capLeft = Math.max(0, this.getPlayerBaseRepairCap() - this.playerBaseRepairUsed);
    return Math.min(Math.ceil(this.playerBaseMaxHp - this.playerBaseHp), capLeft);
  }

  canRepairPlayerBase() {
    return this.getRemainingPlayerBaseRepair() > 0;
  }

  pruneDeadPromptGrace() {
    let write = 0;
    for (let i = 0; i < this.deadPromptGrace.length; i++) {
      const entry = this.deadPromptGrace[i];
      if (
        entry &&
        entry.expiresAt > this.time &&
        entry.prompt &&
        entry.prompt.keys &&
        entry.prompt.progress < entry.prompt.keys.length
      ) {
        this.deadPromptGrace[write++] = entry;
      }
    }
    this.deadPromptGrace.length = write;
  }

  recordDeadPromptGrace(prompt, sourceKind = 'enemy') {
    if (!prompt || !prompt.keys || prompt.progress >= prompt.keys.length) return;
    const expectedCode = prompt.keys[prompt.progress]?.code;
    if (!expectedCode) return;
    this.pruneDeadPromptGrace();
    const existingIdx = this.deadPromptGrace.findIndex((entry) => entry.expectedCode === expectedCode);
    if (existingIdx !== -1) {
      this.deadPromptGrace.splice(existingIdx, 1);
    }
    this.deadPromptGrace.push({
      prompt,
      expectedCode,
      sourceKind,
      expiresAt: this.time + this.getDeadPromptGraceSec(),
    });
    while (this.deadPromptGrace.length > MAX_DEAD_PROMPT_GRACE) {
      this.deadPromptGrace.shift();
    }
  }

  isLockedExecutionProtected(e) {
    return Boolean(
      e &&
      !e.isBoss &&
      this.lockedTarget?.kind === 'enemy' &&
      this.lockedTarget.uid === e.uid &&
      e.prompt &&
      e.prompt.progress > 0 &&
      this.time <= this.lockedProtectUntil
    );
  }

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
      this.combineOffer &&
      this.combineOffer.prompt &&
      this.combineOffer.prompt.keys[0] &&
      !(excludeTarget?.kind === 'combine' && excludeTarget.uid === this.combineOffer.uid)
    ) {
      used.add(this.combineOffer.prompt.keys[0].code);
    }
    for (const gt of this.gimmickTargets) {
      if (!gt.prompt || !gt.prompt.keys[0]) continue;
      if (excludeTarget?.kind === 'gimmick' && excludeTarget.uid === gt.uid) continue;
      used.add(gt.prompt.keys[0].code);
    }
    if (
      this.enemyBasePrompt &&
      this.enemyBasePrompt.keys[0] &&
      excludeTarget?.kind !== 'base'
    ) {
      used.add(this.enemyBasePrompt.keys[0].code);
    }
    if (
      this.playerBasePrompt &&
      this.playerBasePrompt.keys[0] &&
      excludeTarget?.kind !== 'playerBase'
    ) {
      used.add(this.playerBasePrompt.keys[0].code);
    }
    if ((this.save.settings?.typingZone || 'all') === 'all') {
      let graceAdded = 0;
      for (let i = this.deadPromptGrace.length - 1; i >= 0 && graceAdded < 4; i--) {
        const entry = this.deadPromptGrace[i];
        if (entry && entry.expiresAt > this.time && entry.expectedCode) {
          used.add(entry.expectedCode);
          graceAdded += 1;
        }
      }
    }
    return used;
  }

  syncTargetPrompts() {
    const { lang, difficulty } = this.save.settings;
    const alive = this.enemies.filter((e) => e.hp > 0);
    this.pruneDeadPromptGrace();

    // Clear lock if target is gone
    if (this.lockedTarget) {
      if (this.lockedTarget.kind === 'enemy') {
        const stillAlive = alive.find((e) => e.uid === this.lockedTarget.uid);
        if (!stillAlive || !stillAlive.prompt) this.lockedTarget = null;
      } else if (this.lockedTarget.kind === 'airdrop') {
        if (!this.airdrop || this.airdrop.uid !== this.lockedTarget.uid) this.lockedTarget = null;
      } else if (this.lockedTarget.kind === 'combine') {
        if (!this.combineOffer || this.combineOffer.uid !== this.lockedTarget.uid) this.lockedTarget = null;
      } else if (this.lockedTarget.kind === 'gimmick') {
        const aliveGt = this.gimmickTargets.find((g) => g.uid === this.lockedTarget.uid);
        if (!aliveGt || !aliveGt.prompt) this.lockedTarget = null;
      } else if (this.lockedTarget.kind === 'base') {
        if (!this.enemyBasePrompt) this.lockedTarget = null;
      } else if (this.lockedTarget.kind === 'playerBase') {
        if (!this.playerBasePrompt) this.lockedTarget = null;
      }
    }

    // Keep shootable stage gimmick targets tagged with collision-free prompts
    const promptOpts = this.getPromptOptions();
    for (const gt of this.gimmickTargets) {
      if (!gt.prompt) {
        const used = this.getUsedFirstCodes({ kind: 'gimmick', uid: gt.uid });
        const weight = gt.kind === 'shadow_crystal' ? 2 : 1;
        gt.prompt = generateUniquePrompt(lang, difficulty, weight, used, false, promptOpts);
        recordRecentPromptKey(this.recentPromptKeys, gt.prompt);
      }
    }

    let frontAllyX = -Infinity;
    for (const a of this.allies) {
      if (a.hp > 0 && a.x > frontAllyX) frontAllyX = a.x;
    }
    const isDyingFrontlineTrash = (e) => {
      if (e.isBoss || e.possessing || e.snipeAiming) return false;
      if (this.lockedTarget?.kind === 'enemy' && this.lockedTarget.uid === e.uid) return false;
      if (e.x < 280) return false;
      if (!(e.maxHp > 0 && e.hp / e.maxHp < 0.3)) return false;
      return frontAllyX > -Infinity && e.x <= frontAllyX + 180;
    };

    // Prioritize Bosses, chanting possessors, aiming snipers, healthy threats & front-most enemies (max 4 tagged at once)
    alive.sort((a, b) => {
      if (a.isBoss !== b.isBoss) return a.isBoss ? -1 : 1;
      if (Boolean(a.possessing) !== Boolean(b.possessing)) return a.possessing ? -1 : 1;
      if (Boolean(a.snipeAiming) !== Boolean(b.snipeAiming)) return a.snipeAiming ? -1 : 1;
      const aTrash = isDyingFrontlineTrash(a);
      const bTrash = isDyingFrontlineTrash(b);
      if (aTrash !== bTrash) return aTrash ? 1 : -1;
      return a.x - b.x;
    });

    const taggedSet = new Set();
    // Always keep currently locked enemy tagged
    if (this.lockedTarget?.kind === 'enemy') {
      taggedSet.add(this.lockedTarget.uid);
    }
    for (const e of alive) {
      if (taggedSet.size >= MAX_TAGGED_ENEMIES) break;
      taggedSet.add(e.uid);
    }

    // Drop prompts from backline enemies outside the top 4 (preserve in grace buffer)
    for (const e of alive) {
      if (!taggedSet.has(e.uid) && e.prompt) {
        this.recordDeadPromptGrace(e.prompt, 'enemy');
        e.prompt = null;
      }
    }

    // Assign collision-free prompts to tagged enemies that don't have one yet
    for (const e of alive) {
      if (!taggedSet.has(e.uid)) continue;
      if (!e.prompt) {
        const used = this.getUsedFirstCodes({ kind: 'enemy', uid: e.uid });
        const weight = e.isBoss ? 3 : (e.weight || 1);
        e.prompt = generateUniquePrompt(lang, difficulty, weight, used, Boolean(e.isBoss && e.charging), promptOpts);
        recordRecentPromptKey(this.recentPromptKeys, e.prompt);
      }
    }

    // Sticky enemy base siege prompt: disabled in Boss Duel; otherwise shown when cleared or allies push close with <4 tagged enemies;
    // keep sticky until completed or 4+ tagged enemies fill the slots (unless locked onto base).
    const taggedEnemyCount = alive.filter((e) => Boolean(e.prompt)).length;
    const hasAllyNearEnemyBase = this.allies.some((a) => a.hp > 0 && a.x >= 680);
    if (this.isBossDuel) {
      this.enemyBasePrompt = null;
    } else if (taggedEnemyCount === 0 || (hasAllyNearEnemyBase && taggedEnemyCount < MAX_TAGGED_ENEMIES)) {
      if (!this.enemyBasePrompt) {
        const used = this.getUsedFirstCodes({ kind: 'base' });
        this.enemyBasePrompt = generateUniquePrompt(lang, difficulty, 1, used, false, promptOpts);
        recordRecentPromptKey(this.recentPromptKeys, this.enemyBasePrompt);
      }
    } else if (taggedEnemyCount >= MAX_TAGGED_ENEMIES && this.lockedTarget?.kind !== 'base') {
      if (this.enemyBasePrompt) {
        this.recordDeadPromptGrace(this.enemyBasePrompt, 'base');
        this.enemyBasePrompt = null;
      }
    }

    // Player base repair prompt: appears when battlefield is cleared & base can still be repaired;
    // stays sticky until completed, 4 enemies tagged, or an enemy pushes past x < 420.
    if (!this.canRepairPlayerBase()) {
      if (this.playerBasePrompt) {
        if (this.lockedTarget?.kind === 'playerBase') this.lockedTarget = null;
        this.recordDeadPromptGrace(this.playerBasePrompt, 'playerBase');
        this.playerBasePrompt = null;
      }
    } else if (!this.playerBasePrompt && alive.length === 0) {
      const used = this.getUsedFirstCodes({ kind: 'playerBase' });
      this.playerBasePrompt = generateUniquePrompt(lang, difficulty, 1, used, false, promptOpts);
      recordRecentPromptKey(this.recentPromptKeys, this.playerBasePrompt);
    } else if (
      this.playerBasePrompt &&
      this.lockedTarget?.kind !== 'playerBase' &&
      (taggedEnemyCount >= MAX_TAGGED_ENEMIES || alive.some((e) => e.x < 420))
    ) {
      this.recordDeadPromptGrace(this.playerBasePrompt, 'playerBase');
      this.playerBasePrompt = null;
    }
  }

  getPromptOptions() {
    const effStageTier = this.trainingKind === 'endless'
      ? 1 + Math.floor((this.endlessWave - 1) / 3)
      : (this.stageTier || 1) + (this.isDemon ? 1 : 0);
    return {
      keyStats: this.save.keyStats,
      zone: this.save.settings?.typingZone || 'all',
      stageTier: effStageTier,
      stageTheme: this.stage?.theme || '',
      recentKeys: this.recentPromptKeys,
    };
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
    if (this.lockedTarget.kind === 'combine') {
      return this.combineOffer && this.combineOffer.uid === this.lockedTarget.uid ? this.combineOffer.prompt : null;
    }
    if (this.lockedTarget.kind === 'gimmick') {
      const gt = this.gimmickTargets.find((g) => g.uid === this.lockedTarget.uid);
      return gt ? gt.prompt : null;
    }
    if (this.lockedTarget.kind === 'base') {
      return this.enemyBasePrompt;
    }
    if (this.lockedTarget.kind === 'playerBase') {
      return this.playerBasePrompt;
    }
    return null;
  }

  getTargetCoords(target) {
    const gy = this.renderer?.groundY || 320;
    const ay = this.renderer?.airY || 145;
    if (!target) return { x: 880, y: gy - 54 };
    if (target.kind === 'playerBase') return { x: 46, y: gy - 72 };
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
    if (target.kind === 'combine' && this.combineOffer) {
      return { x: this.combineOffer.x, y: this.combineOffer.y };
    }
    if (target.kind === 'gimmick') {
      const gt = this.gimmickTargets.find((g) => g.uid === target.uid);
      if (gt) return { x: gt.x, y: gt.y };
    }
    return { x: 960, y: gy - 72 };
  }

  isPinchActive() {
    const playerLow = this.playerBaseMaxHp > 0 && this.playerBaseHp / this.playerBaseMaxHp <= 0.35;
    const enemyLow = !this.isTraining && this.enemyBaseMaxHp > 0 && this.enemyBaseHp / this.enemyBaseMaxHp <= 0.25;
    const bossAlive = this.enemies.some((e) => e.isBoss && e.hp > 0);
    const feverOrFinalSprint = this.feverTimer > 0 || (this.trainingKind === 'sprint' && this.sprintRemaining <= 12);
    return playerLow || enemyLow || bossAlive || feverOrFinalSprint;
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
      if (!this.running) return;
      this.renderer.render(this);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stop() {
    this.running = false;
    this.cannonCutin = null;
    this.enemyCannonCutin = null;
    this.enemyCannonEffects = [];
    this.gattaiAnims = [];
    this.combineOffer = null;
    this.allyCombineAnims = [];
    this.combineBanner = null;
    this.geysers = [];
    this.gimmickTargets = [];
    this.windLightnings = [];
    this.gravityState = null;
    this.skyPortal = null;
    this.allyWarpGate = null;
    this.cosmicLinks = [];
    this.duelMeteors = [];
    this.duelBanner = null;
    this.duelBreakVulnTimer = 0;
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
    const chipPool = this.turretDef ? AIRDROP_CHIPS : AIRDROP_CHIPS.filter((c) => c.id !== 'cannon');
    const chip = chipPool[Math.floor(Math.random() * chipPool.length)];
    const prompt = generateUniquePrompt(lang, difficulty, 1, used, false, this.getPromptOptions());
    recordRecentPromptKey(this.recentPromptKeys, prompt);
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
    this.airdropsCollected += 1;
    if (this.save) {
      this.save.totalAirdrops = (this.save.totalAirdrops || 0) + 1;
    }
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
      this.addEnergy(140);
      this.spawnText(tx, ty, '⚡ +140', '#fde047', 22);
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
      this.spawnText(tx, ty, '🔥 攻速狂飆！', '#fb923c', 22);
    } else if (chip.id === 'cannon') {
      if (this.turretDef) {
        this.cannonCharge = this.turretDef.chargeTime;
        this.spawnText(tx, ty, '💥 大砲就緒！', '#c084fc', 22);
      } else {
        this.addEnergy(120);
        this.spawnText(tx, ty, '⚡ +120', '#fde047', 22);
      }
    }

    const c3bRank = this.talentRank('c3b');
    if (c3bRank > 0) {
      const magnetBonus = c3bRank * 40;
      this.addEnergy(magnetBonus);
      this.spawnText(tx, ty - 28, `🧲 +${magnetBonus}`, '#facc15', 16);
    }

    this.spawnShockwave(tx, ty + 20, chip.color || '#facc15', 74);
    this.spawnExplosion(tx, ty + 20, chip.color || '#facc15', 16);
    sound.summon(true);
  }

  spawnImmuneFloatText(e, label, color) {
    if (!e || (e.immuneTextCd || 0) > 0) return;
    e.immuneTextCd = 0.75;
    const baseY = e.flying ? (this.renderer?.airY || 145) : (this.renderer?.groundY || 320);
    this.spawnText(e.x, baseY - 62 - (e.kbZ || 0), label, color, 14);
  }

  // ============================================================
  // Stage-Specific Environmental Gimmicks (Stages 1–6 + Demon 1–6)
  // ============================================================
  hasActiveShadowCrystal() {
    return this.gimmickTargets.some((g) => g.kind === 'shadow_crystal');
  }

  getActiveRuneWall() {
    return this.gimmickTargets.find((g) => g.kind === 'rune_wall') || null;
  }

  hasActiveBossSatellite(bossUid) {
    return this.gimmickTargets.some((g) => g.kind === 'boss_satellite' && g.bossUid === bossUid);
  }

  spawnBossSatellites(boss) {
    if (!boss || boss.hp <= 0) return;
    const existing = this.gimmickTargets.filter((g) => g.kind === 'boss_satellite' && g.bossUid === boss.uid).length;
    const need = Math.max(0, (boss.orbitalSatellites || 2) - existing);
    if (need <= 0) return;
    const gy = this.renderer?.groundY || 320;
    const ay = this.renderer?.airY || 145;
    const { lang, difficulty } = this.save.settings;
    for (let i = 0; i < need; i++) {
      const used = this.getUsedFirstCodes();
      const prompt = generateUniquePrompt(lang, difficulty, 1, used, false, this.getPromptOptions());
      recordRecentPromptKey(this.recentPromptKeys, prompt);
      const orbitPhase = (existing + i) * Math.PI;
      const sx = Math.max(180, Math.min(910, boss.x + Math.cos(orbitPhase) * 86));
      const sy = Math.max(96, Math.min(gy - 70, ay + 24 + Math.sin(orbitPhase) * 28));
      this.gimmickTargets.push({
        uid: this.uidCounter++,
        kind: 'boss_satellite',
        bossUid: boss.uid,
        orbitPhase,
        x: sx,
        y: sy,
        baseY: sy,
        ttl: 28.0,
        maxTtl: 28.0,
        sway: orbitPhase,
        hitFlash: 0,
        badge: '⚡ 護盾衛星',
        color: '#5ce1e6',
        prompt,
      });
    }
    this.spawnText(boss.x, Math.max(82, ay - 22), '🛰️ 軌道衛星展開！', '#5ce1e6', 18);
    this.syncTargetPrompts();
  }

  cleanupBossSatellites(bossUid) {
    const hadAny = this.gimmickTargets.some((g) => g.kind === 'boss_satellite' && g.bossUid === bossUid);
    if (!hadAny) return;
    const removedIds = new Set(
      this.gimmickTargets.filter((g) => g.kind === 'boss_satellite' && g.bossUid === bossUid).map((g) => g.uid)
    );
    this.gimmickTargets = this.gimmickTargets.filter((g) => !removedIds.has(g.uid));
    if (this.lockedTarget?.kind === 'gimmick' && removedIds.has(this.lockedTarget.uid)) {
      this.lockedTarget = null;
    }
  }

  getActiveLanternCount() {
    let count = 0;
    for (const g of this.gimmickTargets) {
      if (g.kind === 'yokai_lantern') count += 1;
    }
    return count;
  }

  spawnStageGimmickTarget(kind, xOverride = null) {
    const gy = this.renderer?.groundY || 320;
    const ay = this.renderer?.airY || 145;
    const { lang, difficulty } = this.save.settings;
    const used = this.getUsedFirstCodes();
    const weight = kind === 'shadow_crystal' ? 2 : 1;
    const prompt = generateUniquePrompt(lang, difficulty, weight, used, false, this.getPromptOptions());
    recordRecentPromptKey(this.recentPromptKeys, prompt);

    let x = xOverride;
    let y = gy - 44;
    let ttl = 12;
    let badge = '⚓ 搶奪艦核';
    let color = '#38bdf8';

    if (kind === 'naval_core') {
      if (x === null) x = 440 + Math.random() * 170;
      y = gy - 46;
      ttl = this.gimmickIntense ? 9.5 : 12.0;
      badge = '⚓ 戰艦能源核';
      color = '#38bdf8';
      this.spawnText(x, y - 52, '⚓ 搶奪艦核！', '#38bdf8', 18);
    } else if (kind === 'shadow_crystal') {
      if (x === null) x = 640 + Math.random() * 145;
      y = gy - 54;
      ttl = this.gimmickIntense ? 18.0 : 16.0;
      badge = '🔮 暗影魔晶柱';
      color = '#c084fc';
      this.spawnText(x, y - 62, '🔮 魔晶結界！', '#e879f9', 18);
    } else if (kind === 'yokai_lantern') {
      if (x === null) x = 510 + Math.random() * 260;
      y = ay - 14 + (Math.random() - 0.5) * 18;
      ttl = this.gimmickIntense ? 15.0 : 14.0;
      badge = '🏮 妖火燈籠';
      color = '#f97316';
      this.spawnText(x, y - 42, '🏮 妖火燈籠！', '#fb923c', 18);
    } else if (kind === 'rune_wall') {
      if (x === null) x = 460 + Math.random() * 120;
      y = gy - 50;
      ttl = 15.0;
      badge = '💎 符文壁';
      color = '#38bdf8';
      this.spawnText(x, y - 58, '💎 符文壁升起！', '#38bdf8', 18);
    } else if (kind === 'lava_boulder') {
      if (x === null) x = 890;
      y = gy - 22;
      ttl = 16.0;
      badge = '☄️ 熔岩球';
      color = '#f97316';
      this.spawnText(x - 20, y - 56, '☄️ 熔岩球滾來！', '#fb923c', 18);
    } else if (kind === 'warp_gate') {
      if (x === null) x = this.skyPortal ? this.skyPortal.x : 760;
      y = (this.renderer?.airY || 145) - 14;
      ttl = 11.5;
      badge = '🌌 高空星門';
      color = '#a855f7';
      if (this.skyPortal) {
        this.skyPortal.state = 'charging';
        this.skyPortal.pulse = 1.0;
      }
      this.spawnText(x, y - 48, '🌌 高空星門蓄能！', '#c084fc', 19);
    } else if (kind === 'weakpoint_core') {
      const boss = this.getDuelPrimaryBoss();
      const baseX = boss ? boss.x : 780;
      if (x === null) x = Math.max(240, Math.min(820, baseX - 65 - Math.random() * 60));
      y = gy - 118 - Math.random() * 34;
      ttl = 9.5;
      badge = this.bossDuelConfig?.weakpointLabel || '🎯 弱點核';
      color = '#fde047';
      this.spawnText(x, y - 44, '🎯 弱點露出了！', '#fde047', 18);
    }

    const gt = {
      uid: this.uidCounter++,
      kind,
      x,
      y,
      baseY: y,
      ttl,
      maxTtl: ttl,
      sway: Math.random() * Math.PI * 2,
      hitFlash: 0,
      badge,
      color,
      prompt,
      radius: kind === 'lava_boulder' ? 18 : 26,
      growth: 0,
      angle: 0,
      hitUids: kind === 'lava_boulder' ? new Set() : null,
    };
    this.gimmickTargets.push(gt);
    sound.airdrop();
    return gt;
  }

  resolveGimmickTargetDestroyed(gt) {
    if (!gt) return;
    const gy = this.renderer?.groundY || 320;
    const ay = this.renderer?.airY || 145;
    sound.sniperKill(this.combo);
    this.triggerShake(10, 0.24);

    if (gt.kind === 'naval_core') {
      this.addEnergy(110);
      this.spawnEnergyOrbs(gt.x, gt.y, 3);
      for (const a of this.allies) {
        if (a.hp > 0) {
          a.shieldHp = Math.min(Math.round(a.maxHp * 0.6), (a.shieldHp || 0) + Math.round(a.maxHp * 0.25));
        }
      }
      this.spawnShockwave(gt.x, gt.y, '#38bdf8', 110);
      this.spawnExplosion(gt.x, gt.y, '#facc15', 16);
      this.spawnText(gt.x, gt.y - 46, '⚓ 艦核到手！', '#38bdf8', 21);
    } else if (gt.kind === 'shadow_crystal') {
      this.addEnergy(65);
      this.spawnEnergyOrbs(gt.x, gt.y, 2);
      this.spawnShockwave(gt.x, gt.y, '#e879f9', 150);
      this.spawnExplosion(gt.x, gt.y, '#c084fc', 18);
      for (const e of this.enemies) {
        if (e.hp > 0 && Math.abs(e.x - gt.x) <= 220) {
          e.freezeTimer = Math.max(e.freezeTimer || 0, 2.2);
          e.armorBreakTimer = Math.max(e.armorBreakTimer || 0, 4.0);
        }
      }
      this.spawnText(gt.x, gt.y - 54, '💥 結界瓦解！', '#e879f9', 21);
    } else if (gt.kind === 'yokai_lantern') {
      this.addEnergy(85);
      this.spawnEnergyOrbs(gt.x, gt.y, 2);
      this.spawnShockwave(gt.x, gt.y, '#fb923c', 145);
      this.spawnExplosion(gt.x, gt.y, '#ef4444', 18);
      const blastDmg = Math.round(115 * this.atkMult * (this.gimmickIntense ? 1.5 : 1.0));
      for (const e of this.enemies) {
        if (e.hp > 0 && Math.abs(e.x - gt.x) <= 200) {
          const ty = (e.flying ? ay : gy) - 34;
          this.damageEnemy(e, blastDmg, '#fb923c', true, false, true);
          if (e.hp > 0 && !e.isBoss && e.kbTimer <= 0) {
            this.applyKnockback(e, 'enemy', 0.8);
          }
          this.spawnExplosion(e.x, ty, '#f97316', 5);
        }
      }
      this.spawnText(gt.x, gt.y - 44, '🏮 妖火反噬！', '#fde047', 21);
    } else if (gt.kind === 'rune_wall') {
      const packed = this.enemies.filter((e) => e.hp > 0 && e.x >= gt.x - 10 && e.x <= gt.x + 220).length;
      const blastDmg = Math.round((130 + packed * 35) * this.atkMult);
      this.addEnergy(60);
      this.spawnEnergyOrbs(gt.x, gt.y, 2);
      this.spawnShockwave(gt.x, gt.y, '#38bdf8', 170);
      this.spawnExplosion(gt.x, gt.y, '#e0f2fe', 18);
      for (const e of this.enemies) {
        if (e.hp > 0 && Math.abs(e.x - gt.x) <= 210) {
          this.damageEnemy(e, blastDmg, '#38bdf8', true, false, true);
          if (e.hp > 0) {
            e.freezeTimer = Math.max(e.freezeTimer || 0, 2.6);
            if (!e.isBoss && e.kbTimer <= 0) {
              this.applyKnockback(e, 'enemy', 1.1);
            }
          }
        }
      }
      this.spawnText(gt.x, gt.y - 54, packed >= 3 ? '💎 連環破壁！' : '💎 符文引爆！', '#7dd3fc', 21);
    } else if (gt.kind === 'lava_boulder') {
      const growth = gt.growth || 0;
      const blastDmg = Math.round((95 + growth * 45) * this.atkMult);
      this.addEnergy(70);
      this.spawnEnergyOrbs(gt.x, gt.y, 2);
      this.spawnShockwave(gt.x, gt.y, '#f97316', 145);
      this.spawnExplosion(gt.x, gt.y, '#fbbf24', 18);
      for (const e of this.enemies) {
        if (e.hp > 0 && Math.abs(e.x - gt.x) <= 165) {
          this.damageEnemy(e, blastDmg, '#fb923c', true, false, true);
          if (e.hp > 0 && !e.isBoss && e.kbTimer <= 0) {
            this.applyKnockback(e, 'enemy', 0.85);
          }
        }
      }
      this.spawnText(gt.x, gt.y - 52, '💥 擊碎熔岩球！', '#fde047', 21);
    } else if (gt.kind === 'warp_gate') {
      if (this.skyPortal) {
        this.skyPortal.state = 'disabled';
        this.skyPortal.disabledTimer = this.skyPortal.disabledMax || 10.0;
        this.skyPortal.pulse = 1.0;
      }
      this.allyWarpGate = { x: Math.min(540, gt.x), timer: 7.5, maxTimer: 7.5 };
      this.addEnergy(80);
      this.spawnEnergyOrbs(gt.x, gt.y, 3);
      this.spawnShockwave(gt.x, gt.y, '#5ce1e6', 180);
      this.spawnExplosion(gt.x, gt.y, '#a855f7', 16);
      const empDmg = Math.round(135 * this.atkMult);
      for (const e of this.enemies) {
        if (e.hp > 0 && e.flying && Math.abs(e.x - gt.x) <= 220) {
          this.damageEnemy(e, empDmg, '#5ce1e6', true, false, true);
          if (e.hp > 0 && !e.isBoss && e.kbTimer <= 0) {
            this.applyKnockback(e, 'enemy', 0.9);
          }
        }
      }
      for (const a of this.allies) {
        if (a.hp > 0) a.overdriveTimer = Math.max(a.overdriveTimer || 0, 4.0);
      }
      this.spawnText(gt.x, gt.y - 46, '🌌 封鎖高空星門！', '#5ce1e6', 21);
    } else if (gt.kind === 'boss_satellite') {
      this.addEnergy(55);
      this.spawnEnergyOrbs(gt.x, gt.y, 2);
      this.spawnShockwave(gt.x, gt.y, '#5ce1e6', 110);
      this.spawnExplosion(gt.x, gt.y, '#ffd166', 14);
      const boss = this.enemies.find((e) => e.uid === gt.bossUid && e.hp > 0);
      if (boss) {
        const feedbackDmg = Math.max(50, Math.round(boss.maxHp * 0.06));
        this.damageEnemy(boss, feedbackDmg, '#5ce1e6', true, true, true, true, false, false, { bypassSatellite: true });
        if (!this.hasActiveBossSatellite(boss.uid) && boss.hp > 0) {
          boss.armorBreakTimer = Math.max(boss.armorBreakTimer || 0, 2.5);
          this.spawnText(boss.x, (this.renderer?.groundY || 320) - 108, '💥 衛星全毀！', '#fde047', 21);
        } else {
          this.spawnText(gt.x, gt.y - 42, '⚡ 擊毀衛星！', '#5ce1e6', 18);
        }
      }
    } else if (gt.kind === 'weakpoint_core') {
      this.triggerBossDuelBreak(
        gt.x,
        gt.y,
        this.bossDuelConfig?.weakpointDmgRatio || 0.08,
        '💥 弱點擊破！'
      );
    }
  }

  triggerBossDuelBreak(originX, originY, dmgRatio = 0.08, calloutText = '💥 弱點擊破！') {
    const boss = this.getDuelPrimaryBoss();
    const gy = this.renderer?.groundY || 320;
    const x = originX ?? boss?.x ?? 760;
    const y = originY ?? gy - 70;
    sound.bossBreak();
    this.triggerShake(15, 0.36);
    this.addEnergy(75);
    this.spawnEnergyOrbs(x, y, 3);
    this.spawnShockwave(x, y, '#fde047', 120);
    this.spawnExplosion(x, y, '#facc15', 16);
    if (boss && boss.hp > 0) {
      if ((boss.demonShieldHp || 0) > 0) {
        boss.demonShieldHp = 0;
        this.spawnDemonShards(boss.x, gy - 54, 14);
      }
      const vulnDur = this.bossDuelConfig?.breakVulnDuration || 6.0;
      this.duelBreakVulnTimer = Math.max(this.duelBreakVulnTimer, vulnDur);
      boss.freezeTimer = Math.max(boss.freezeTimer || 0, 1.6);
      const breakDmg = Math.max(100, Math.round(boss.maxHp * dmgRatio));
      this.damageEnemy(boss, breakDmg, '#fde047', true, true, true, true, false, false, true);
      this.spawnText(boss.x, gy - 122, '⚡ 破防暴傷！', '#fde047', 21);
    }
    this.spawnText(x, y - 48, calloutText, '#fde047', 22);
  }

  spawnDuelMeteors(count = 3) {
    const boss = this.getDuelPrimaryBoss();
    const dmg = Math.max(30, Math.round((boss?.atk || 120) * 1.15));
    const aliveGround = this.allies.filter((a) => a.hp > 0 && !a.flying).sort((a, b) => b.x - a.x);
    const center = aliveGround.length > 0 ? aliveGround[0].x : 420;
    const span = 125;
    for (let i = 0; i < count; i++) {
      const offset = (i - (count - 1) / 2) * span;
      const x = Math.max(130, Math.min(760, Math.round(center + offset + (Math.random() - 0.5) * 40)));
      const maxTimer = 1.6 + i * 0.25;
      this.duelMeteors.push({
        uid: this.uidCounter++,
        x,
        radius: 74,
        timer: maxTimer,
        maxTimer,
        dmg,
      });
    }
    this.spawnText(480, 108, '☄️ 裂空炎雨！', '#fb923c', 22);
    sound.bossSpawn();
  }

  updateBossDuelSystems(dt) {
    if (!this.isBossDuel) return;
    const boss = this.getDuelPrimaryBoss();
    const cfg = this.bossDuelConfig || {};
    const gy = this.renderer?.groundY || 320;

    if (boss && boss.hp > 0 && this.time >= this.duelNextWeakpointAt) {
      const activeCores = this.gimmickTargets.filter((g) => g.kind === 'weakpoint_core').length;
      if (activeCores < 2) {
        this.spawnStageGimmickTarget('weakpoint_core');
      }
      this.duelNextWeakpointAt = this.time + (cfg.weakpointInterval || 11.5);
    }

    if (this.duelMeteors.length > 0) {
      const keep = [];
      for (const m of this.duelMeteors) {
        m.timer -= dt;
        if (m.timer <= 0) {
          sound.explosion();
          this.triggerShake(10, 0.24);
          this.spawnShockwave(m.x, gy - 18, '#f97316', m.radius + 18);
          this.spawnExplosion(m.x, gy - 22, '#f97316', 14);
          this.spawnExplosion(m.x, gy - 32, '#fde047', 8);
          for (const a of this.allies) {
            if (a.hp > 0 && !a.flying && Math.abs(a.x - m.x) <= m.radius) {
              this.damageAlly(a, m.dmg, boss);
            }
          }
          pushCapped(this.enemyFireZones, {
            x: m.x,
            radius: Math.round(m.radius * 0.9),
            dps: Math.max(10, Math.round(14 + this.stageTier * 3)),
            life: 3.8,
            maxLife: 3.8,
            tickTimer: 0.4,
          }, 6);
        } else {
          keep.push(m);
        }
      }
      this.duelMeteors = keep;
    }
  }

  checkBossDuelPhaseTransition(e) {
    if (!this.isBossDuel || !e || !e.isDuelPrimaryBoss || e.hp <= 0) return;
    const cfg = this.bossDuelConfig || {};
    const gy = this.renderer?.groundY || 320;
    const ratio = e.hp / e.maxHp;

    const p2Ratio = cfg.phase2Ratio ?? 0.66;
    if (this.duelPhase < 2 && ratio <= p2Ratio) {
      this.duelPhase = 2;
      sound.bossSpawn();
      this.triggerShake(16, 0.42);
      this.spawnShockwave(e.x, gy - 54, '#c026d3', 180);
      const shieldAdd = Math.round(e.maxHp * (cfg.phaseShieldRatio ?? 0.18));
      e.demonShieldHp = Math.max(e.demonShieldHp || 0, shieldAdd);
      e.demonShieldMaxHp = Math.max(e.demonShieldMaxHp || 1, e.demonShieldHp);
      this.allies.forEach((a) => {
        if (a.hp > 0 && Math.abs(a.x - e.x) < 240) {
          this.applyKnockback(a, 'ally', 1.15);
        }
      });
      this.duelBanner = {
        title: `👑 ${cfg.phase2Title || '第二階段'}`,
        subtitle: cfg.phase2SummonSubBoss ? '擊破助陣強敵可重創魔王！' : '快躲開炎雨並打碎弱點核！',
        color: '#c026d3',
        timer: 2.3,
        duration: 2.3,
      };
      const maxEscorts = cfg.maxEscortsOnField || 5;
      for (const ek of cfg.phase2Escorts || []) {
        const nonBossCount = this.enemies.filter((x) => x.hp > 0 && !x.isDuelPrimaryBoss && !x.isDuelSubBoss).length;
        if (nonBossCount >= maxEscorts) break;
        const mob = this.spawnEnemy(ek);
        if (mob) mob.x = Math.min(936, e.x + 36);
      }
      if (cfg.phase2Meteors) {
        this.spawnDuelMeteors(cfg.phase2Meteors);
      }
      if (cfg.phase2SummonSubBoss) {
        const sb = cfg.phase2SummonSubBoss;
        const sub = this.spawnEnemy(sb.type, 1.0, false);
        if (sub) {
          sub.x = 890;
          sub.hp = sb.hp;
          sub.maxHp = sb.hp;
          sub.kbRemaining = Math.max(1, (sub.kbCount || 2) - 1);
          sub.nextKbHp = sb.hp * (sub.kbRemaining / (sub.kbCount || 2));
          sub.isDuelSubBoss = true;
          sub.duelTitle = sb.title || '百鬼合體大將';
          sub.isBoss = false;
          this.spawnShockwave(sub.x, gy - 54, '#facc15', 140);
          this.spawnText(sub.x, gy - 118, `👺 ${sub.duelTitle}助陣！`, '#fde047', 21);
        }
      }
      const p2Cores = cfg.phase2Weakpoints || 0;
      for (let i = 0; i < p2Cores; i++) {
        this.spawnStageGimmickTarget('weakpoint_core');
      }
      return;
    }

    const p3Ratio = cfg.phase3Ratio ?? 0.33;
    if (this.duelPhase < 3 && ratio <= p3Ratio) {
      this.duelPhase = 3;
      e.enraged = true;
      e.scale = Number((e.scale * 1.08).toFixed(2));
      e.attackInterval = Number((e.attackInterval * 0.78).toFixed(2));
      e.speed = Math.round(e.speed * 1.15);
      e.chargeTimer = Math.min(e.chargeTimer, 2.8);
      const shieldAdd = Math.round(e.maxHp * (cfg.phaseShieldRatio ?? 0.18));
      e.demonShieldHp = Math.max(e.demonShieldHp || 0, shieldAdd);
      e.demonShieldMaxHp = Math.max(e.demonShieldMaxHp || 1, e.demonShieldHp);
      sound.bossSpawn();
      this.triggerShake(18, 0.48);
      this.spawnShockwave(e.x, gy - 54, '#ef4444', 195);
      this.spawnShockwave(e.x, gy - 54, '#c026d3', 145);
      this.allies.forEach((a) => {
        if (a.hp > 0 && Math.abs(a.x - e.x) < 260) {
          this.applyKnockback(a, 'ally', 1.3);
        }
      });
      this.duelBanner = {
        title: `🔥 ${cfg.phase3Title || '最終狂化'}`,
        subtitle: '魔王全力暴走，打碎弱點核給予最後一擊！',
        color: '#ef4444',
        timer: 2.5,
        duration: 2.5,
      };
      const maxEscorts = cfg.maxEscortsOnField || 5;
      for (const ek of cfg.phase3Escorts || []) {
        const nonBossCount = this.enemies.filter((x) => x.hp > 0 && !x.isDuelPrimaryBoss && !x.isDuelSubBoss).length;
        if (nonBossCount >= maxEscorts) break;
        const mob = this.spawnEnemy(ek);
        if (mob) mob.x = Math.min(936, e.x + 36);
      }
      if (cfg.phase3Meteors) {
        this.spawnDuelMeteors(cfg.phase3Meteors);
      }
      if (cfg.phase3Lanterns) {
        const existingLanterns = this.getActiveLanternCount();
        const toSpawn = Math.max(0, cfg.phase3Lanterns - existingLanterns);
        for (let i = 0; i < toSpawn; i++) {
          this.spawnStageGimmickTarget('yokai_lantern', 515 + i * 165);
        }
      }
      const p3Cores = cfg.phase3Weakpoints || 0;
      for (let i = 0; i < p3Cores; i++) {
        this.spawnStageGimmickTarget('weakpoint_core');
      }
    }
  }

  resolveGimmickTargetExpired(gt) {
    if (!gt) return;
    if (gt.kind === 'naval_core') {
      this.spawnShockwave(gt.x, gt.y, '#f43f5e', 90);
      this.spawnExplosion(gt.x, gt.y, '#f43f5e', 12);
      for (const e of this.enemies) {
        if (e.hp > 0 && Math.abs(e.x - gt.x) <= 240) {
          e.hp = Math.min(e.maxHp, e.hp + Math.round(e.maxHp * 0.14));
        }
      }
      if (this.gimmickIntense && this.enemies.length < 14) {
        const mob = this.spawnEnemy('kitsune');
        if (mob) mob.x = Math.min(920, gt.x + 120);
      }
      this.spawnText(gt.x, gt.y - 44, '💢 敵軍奪核！', '#f87171', 19);
    } else if (gt.kind === 'warp_gate') {
      if (this.skyPortal && this.skyPortal.state === 'charging') {
        this.skyPortal.state = 'active';
        this.skyPortal.pulse = 1.0;
      }
      this.spawnShockwave(gt.x, gt.y, '#f43f5e', 130);
      this.spawnExplosion(gt.x, gt.y, '#a855f7', 16);
      if (this.enemies.length < 16) {
        const m1 = this.spawnEnemy('nova_bomber');
        if (m1) m1.x = Math.min(910, gt.x - 10);
        const m2 = this.spawnEnemy('void_jelly');
        if (m2) m2.x = Math.min(920, gt.x + 20);
      }
      this.spawnText(gt.x, gt.y - 46, '🌌 空軍折躍突襲！', '#f43f5e', 19);
    } else if (gt.kind === 'weakpoint_core') {
      const boss = this.getDuelPrimaryBoss();
      if (boss && boss.hp > 0) {
        const cap = Math.round(boss.maxHp * 0.25);
        const add = Math.round(boss.maxHp * 0.05);
        boss.demonShieldHp = Math.min(cap, (boss.demonShieldHp || 0) + add);
        boss.demonShieldMaxHp = Math.max(boss.demonShieldMaxHp || 1, boss.demonShieldHp);
        this.spawnText(boss.x, (this.renderer?.groundY || 320) - 112, '🛡️ 弱點閉合', '#c084fc', 17);
      }
    }
  }

  updateStageGimmick(dt) {
    if (!this.stageGimmick || this.isTraining) return;
    const gy = this.renderer?.groundY || 320;

    // 1. Stage 2 Geothermal Eruptions (hits ground allies & enemies, flying immune)
    if (this.stageGimmick === 'geothermal') {
      const geyserCount = this.gimmickConfig?.geyserCount || (this.gimmickIntense ? 2 : 1);
      if (this.time >= this.nextGeyserAt && this.geysers.length < geyserCount) {
        const interval = this.gimmickConfig?.geyserInterval || (this.gimmickIntense ? 10.5 : 13.0);
        this.nextGeyserAt = this.time + interval;
        const slots = geyserCount >= 3
          ? [305 + Math.random() * 85, 485 + Math.random() * 85, 655 + Math.random() * 85]
          : geyserCount === 2
            ? [380 + Math.random() * 110, 560 + Math.random() * 120]
            : [430 + Math.random() * 180];
        for (const gx of slots) {
          this.geysers.push({
            uid: this.uidCounter++,
            x: gx,
            radius: 74,
            phase: 'warn',
            timer: 2.2,
            maxTimer: 2.2,
            tickTimer: 0.2,
            intense: this.gimmickLevel >= 3,
          });
        }
        this.spawnText(slots[0], gy - 88, geyserCount >= 3 ? '🌋 火山大噴發！' : '🌋 地熱噴發！', '#fb923c', 18);
      }
      for (const g of this.geysers) {
        g.timer -= dt;
        if (g.phase === 'warn' && g.timer <= 0) {
          g.phase = 'erupt';
          g.timer = 4.2;
          g.maxTimer = 4.2;
          g.tickTimer = 0.05;
          sound.explosion();
          this.triggerShake(7, 0.2);
          this.spawnShockwave(g.x, gy - 14, '#f97316', g.radius);
          if (g.intense) {
            this.spawnExplosion(g.x, gy - 34, '#fde047', 6);
          }
          if (this.gimmickConfig?.geyserScorch) {
            pushCapped(this.enemyFireZones, {
              x: g.x,
              radius: g.radius + 4,
              dps: this.gimmickConfig.scorchDps || 12,
              life: this.gimmickConfig.scorchDuration || 4.2,
              maxLife: this.gimmickConfig.scorchDuration || 4.2,
              tickTimer: 0.35,
              volcanic: true,
            }, 6);
          }
        } else if (g.phase === 'erupt' && g.timer > 0) {
          g.tickTimer -= dt;
          if (g.tickTimer <= 0) {
            g.tickTimer = 0.5;
            this.spawnExplosion(g.x + (Math.random() - 0.5) * 40, gy - 46, '#f97316', 3);
            if (g.intense) {
              this.spawnExplosion(g.x + (Math.random() - 0.5) * 44, gy - 68, '#fde047', 2);
            }
            for (const a of this.allies) {
              if (a.hp > 0 && !a.flying && Math.abs(a.x - g.x) <= g.radius) {
                this.damageAlly(a, Math.max(8, Math.round(a.maxHp * 0.055)));
              }
            }
            if (this.hits > 0) {
              for (const e of this.enemies) {
                if (e.hp > 0 && !e.flying && Math.abs(e.x - g.x) <= g.radius) {
                  const dmg = e.isBoss
                    ? Math.max(16, Math.round(e.maxHp * 0.015))
                    : Math.max(18, Math.round(e.maxHp * 0.045));
                  this.damageEnemy(e, dmg, '#fb923c', false);
                }
              }
            }
          }
        }
      }
      this.geysers = this.geysers.filter((g) => g.phase === 'warn' || g.timer > 0);
    }

    // 2. Stage 3 Skybridge Gusts (alternating Tailwind / Calm / Headwind + Demon 3 Lightning)
    if (this.stageGimmick === 'sky_wind' && this.windState) {
      this.windState.timer -= dt;
      if (this.windState.timer <= 0) {
        this.windState.cycleIdx = (this.windState.cycleIdx + 1) % 4;
        const dirs = [1, 0, -1, 0];
        const lens = [7.5, 3.8, 7.5, 3.8];
        this.windState.dir = dirs[this.windState.cycleIdx];
        this.windState.phaseLen = lens[this.windState.cycleIdx];
        this.windState.timer = this.windState.phaseLen;
        if (this.windState.dir === 1) {
          this.spawnText(480, 92, '💨 順風加速！', '#38bdf8', 19);
        } else if (this.windState.dir === -1) {
          this.spawnText(480, 92, this.gimmickIntense ? '⛈️ 雷暴逆風！' : '💨 逆風來襲！', '#f472b6', 19);
          this.windState.lightningTimer = Math.min(2.0, this.gimmickConfig?.lightningInterval || 2.0);
        }
      }

      if (this.gimmickIntense && this.windState.dir === -1) {
        this.windState.lightningTimer -= dt;
        if (this.windState.lightningTimer <= 0) {
          this.windState.lightningTimer = this.gimmickConfig?.lightningInterval || 3.2;
          const groundAllies = this.allies.filter((a) => a.hp > 0 && !a.flying);
          const lx = groundAllies.length > 0
            ? groundAllies[Math.floor(Math.random() * groundAllies.length)].x
            : 340 + Math.random() * 260;
          this.windLightnings.push({ x: lx, phase: 'warn', timer: 1.35, maxTimer: 1.35 });
        }
      }
      for (const bolt of this.windLightnings) {
        bolt.timer -= dt;
        if (bolt.phase === 'warn' && bolt.timer <= 0) {
          bolt.phase = 'strike';
          bolt.timer = 0.35;
          bolt.maxTimer = 0.35;
          sound.explosion();
          this.beams.push({ x1: bolt.x, y1: 12, x2: bolt.x, y2: gy - 12, color: '#e879f9', width: 12, life: 0.3, maxLife: 0.3 });
          this.spawnShockwave(bolt.x, gy - 18, '#facc15', 66);
          for (const a of this.allies) {
            if (a.hp > 0 && !a.flying && Math.abs(a.x - bolt.x) <= 68) {
              this.damageAlly(a, Math.max(14, Math.round(a.maxHp * 0.14)));
              if (a.hp > 0) a.shockTimer = Math.max(a.shockTimer || 0, 1.8);
            }
          }
        }
      }
      this.windLightnings = this.windLightnings.filter((b) => b.phase === 'warn' || b.timer > 0);
    }

    // 2.5 Stage 9 Planetary Gravity Cycle & High-Altitude Sky Portal
    if (this.stageGimmick === 'warp_gate' && this.gravityState) {
      this.gravityState.timer -= dt;
      if (this.gravityState.timer <= 0) {
        const nextZero = this.gravityState.mode === 'high';
        this.gravityState.mode = nextZero ? 'zero' : 'high';
        this.gravityState.phaseLen = nextZero ? 10.0 : 13.0;
        this.gravityState.timer = this.gravityState.phaseLen;
        this.gravityState.cycleIdx += 1;
        this.spawnShockwave(480, gy - 80, nextZero ? '#38e8ff' : '#c084fc', 240);
        if (nextZero) sound.summon(false);
        else sound.shieldHit();
        this.spawnText(
          480,
          118,
          nextZero ? '✨ 零重力浮空！' : '🪐 高重力壓制！',
          nextZero ? '#38e8ff' : '#c084fc',
          21
        );
      }
    }

    if (this.skyPortal) {
      this.skyPortal.y = (this.renderer?.airY || 145) - 14;
      if (this.skyPortal.pulse > 0) {
        this.skyPortal.pulse = Math.max(0, this.skyPortal.pulse - dt * 2.5);
      }
      if (this.skyPortal.disabledTimer > 0) {
        this.skyPortal.disabledTimer = Math.max(0, this.skyPortal.disabledTimer - dt);
        if (this.skyPortal.disabledTimer === 0) {
          this.skyPortal.state = 'active';
          this.skyPortal.pulse = 1.0;
          this.nextGimmickTargetAt = Math.max(this.nextGimmickTargetAt, this.time + 5.0);
          this.spawnText(this.skyPortal.x, this.skyPortal.y - 38, '🌌 高空星門重啟！', '#c084fc', 16);
        }
      }
    }

    // 3. Shootable Gimmick Targets (Stage 4–9 + Boss Satellites)
    if (this.allyWarpGate) {
      this.allyWarpGate.timer -= dt;
      if (this.allyWarpGate.timer <= 0) this.allyWarpGate = null;
    }

    if (
      this.stageGimmick === 'naval_core' ||
      this.stageGimmick === 'shadow_crystal' ||
      this.stageGimmick === 'yokai_lantern' ||
      this.stageGimmick === 'rune_wall' ||
      this.stageGimmick === 'lava_boulder' ||
      this.stageGimmick === 'warp_gate' ||
      this.gimmickTargets.some((g) => g.kind === 'boss_satellite' || g.kind === 'weakpoint_core')
    ) {
      const stageTargetCount = this.gimmickTargets.filter((g) => g.kind !== 'boss_satellite' && g.kind !== 'weakpoint_core').length;
      const maxActive = this.stageGimmick === 'yokai_lantern' && this.gimmickIntense ? 2 : 1;
      if (this.time >= this.nextGimmickTargetAt && stageTargetCount < maxActive) {
        if (this.stageGimmick === 'naval_core') {
          this.nextGimmickTargetAt = this.time + (this.gimmickIntense ? 15.0 : 18.0);
          this.spawnStageGimmickTarget('naval_core');
        } else if (this.stageGimmick === 'shadow_crystal') {
          this.nextGimmickTargetAt = this.time + (this.gimmickIntense ? 17.0 : 20.0);
          this.spawnStageGimmickTarget('shadow_crystal');
        } else if (this.stageGimmick === 'yokai_lantern') {
          this.nextGimmickTargetAt = this.time + (this.gimmickIntense ? 14.5 : 16.0);
          if (this.gimmickIntense) {
            if (this.getActiveLanternCount() < 2) this.spawnStageGimmickTarget('yokai_lantern', 515 + Math.random() * 75);
            if (this.getActiveLanternCount() < 2) this.spawnStageGimmickTarget('yokai_lantern', 690 + Math.random() * 85);
          } else {
            this.spawnStageGimmickTarget('yokai_lantern');
          }
        } else if (this.stageGimmick === 'rune_wall') {
          this.nextGimmickTargetAt = this.time + 18.0;
          this.spawnStageGimmickTarget('rune_wall');
        } else if (this.stageGimmick === 'lava_boulder') {
          this.nextGimmickTargetAt = this.time + 14.0;
          this.spawnStageGimmickTarget('lava_boulder');
        } else if (this.stageGimmick === 'warp_gate') {
          if (!this.skyPortal || this.skyPortal.state !== 'disabled') {
            this.nextGimmickTargetAt = this.time + 17.0;
            this.spawnStageGimmickTarget('warp_gate');
          }
        }
      }

      const expired = [];
      for (const gt of this.gimmickTargets) {
        gt.ttl -= dt;
        gt.sway += dt * 3.0;
        if (gt.hitFlash > 0) gt.hitFlash = Math.max(0, gt.hitFlash - dt);
        if (gt.kind === 'yokai_lantern' || gt.kind === 'weakpoint_core') {
          gt.y = gt.baseY + Math.sin(gt.sway) * 8;
        } else if (gt.kind === 'lava_boulder') {
          gt.x -= 56 * dt;
          gt.growth = Math.max(0, Math.min(1, (890 - gt.x) / 770));
          gt.radius = 18 + gt.growth * 24;
          gt.y = gy - gt.radius * 0.9;
          gt.angle -= dt * (3.2 + gt.growth * 2.4);
          if (gt.hitUids) {
            for (const a of this.allies) {
              if (a.hp > 0 && !a.flying && !gt.hitUids.has(a.uid) && Math.abs(a.x - gt.x) <= gt.radius + 18) {
                gt.hitUids.add(a.uid);
                const hitDmg = Math.round(48 + gt.growth * 115);
                this.damageAlly(a, hitDmg);
                if (a.hp > 0) {
                  this.applyKnockback(a, 'ally', 0.7 + gt.growth * 0.6);
                  a.burnTimer = Math.max(a.burnTimer || 0, 2.5);
                  a.burnDps = Math.max(a.burnDps || 0, 14);
                }
                this.spawnExplosion(a.x, gy - 26, '#f97316', 6);
              }
            }
          }
          if (gt.x <= 82) {
            const baseDmg = Math.round(70 + gt.growth * 140);
            this.damagePlayerBase(baseDmg);
            this.spawnShockwave(82, gy - 42, '#f97316', 110);
            this.spawnExplosion(82, gy - 42, '#ef4444', 16);
            this.spawnText(130, gy - 88, `☄️ -${baseDmg}`, '#fb923c', 19);
            gt.ttl = 0;
          }
        } else if (gt.kind === 'boss_satellite') {
          const boss = this.enemies.find((e) => e.uid === gt.bossUid && e.hp > 0);
          if (!boss) {
            gt.ttl = 0;
          } else {
            gt.orbitPhase += dt * 1.45;
            gt.x = Math.max(150, Math.min(925, boss.x + Math.cos(gt.orbitPhase) * 86));
            gt.y = Math.max(88, Math.min(gy - 72, (this.renderer?.airY || 145) + 22 + Math.sin(gt.orbitPhase) * 28));
          }
        }
        if (gt.ttl <= 0) {
          expired.push(gt);
        }
      }
      if (expired.length > 0) {
        const expiredIds = new Set(expired.map((g) => g.uid));
        this.gimmickTargets = this.gimmickTargets.filter((g) => !expiredIds.has(g.uid));
        if (this.lockedTarget?.kind === 'gimmick' && expiredIds.has(this.lockedTarget.uid)) {
          this.lockedTarget = null;
        }
        for (const gt of expired) {
          this.resolveGimmickTargetExpired(gt);
        }
      }

      // Stage 6 Yokai Lantern periodic heal aura for living Yokai
      if (this.stageGimmick === 'yokai_lantern' && this.getActiveLanternCount() > 0) {
        this.lanternHealTick -= dt;
        if (this.lanternHealTick <= 0) {
          this.lanternHealTick = 2.0;
          const healPct = this.getActiveLanternCount() >= 2 ? 0.055 : 0.035;
          for (const e of this.enemies) {
            if (e.hp > 0 && e.isYokai && e.hp < e.maxHp) {
              e.hp = Math.min(e.maxHp, e.hp + Math.max(6, Math.round(e.maxHp * healPct)));
              this.spawnExplosion(e.x, (e.flying ? (this.renderer?.airY || 145) : gy) - 26, '#fb923c', 2);
            }
          }
        }
      }
    }
  }

  isHighGravity() {
    return Boolean(this.gravityState && this.gravityState.mode === 'high');
  }

  isZeroGravity() {
    return Boolean(this.gravityState && this.gravityState.mode === 'zero');
  }

  getGravityMoveMult(unit, side = 'ally') {
    if (!this.gravityState || !unit) return 1.0;
    if (this.gravityState.mode === 'high') {
      if (side === 'ally') return unit.flying ? 1.18 : 0.56;
      return unit.flying ? 1.08 : 0.85;
    }
    if (side === 'ally') return 1.12;
    return unit.flying ? 1.0 : 1.05;
  }

  getGravityAspdMult(unit, side = 'ally') {
    if (!this.gravityState || side !== 'ally' || !unit?.flying) return 1.0;
    return this.gravityState.mode === 'high' ? 1.18 : 1.12;
  }

  getGravityKbMult(unit) {
    if (!this.gravityState || !unit) return { vx: 1.0, height: 1.0 };
    if (this.gravityState.mode === 'zero') return { vx: 1.45, height: 1.55 };
    if (this.gravityState.mode === 'high' && !unit.flying) return { vx: 0.65, height: 0.62 };
    return { vx: 1.0, height: 1.0 };
  }

  // ============================================================
  // Battle Cats Knockback (KB) Parabolic Bounce Physics
  // ============================================================
  applyKnockback(unit, side, strength = 1.0) {
    if (!unit || unit.hp <= 0) return;
    if (side === 'enemy' && unit.possessing) {
      this.interruptPossession(unit, '💥 擊退打斷！');
    }
    if (side === 'enemy' && unit.immuneKnockback) {
      this.spawnImmuneFloatText(unit, '🗿 霸體', '#e2e8f0');
      return;
    }
    const gravKb = this.getGravityKbMult(unit);
    unit.kbDuration = 0.42;
    unit.kbTimer = 0.42;
    unit.kbVx = (side === 'enemy' ? 195 : -170) * strength * gravKb.vx;
    unit.kbHeight = 38 * strength * gravKb.height;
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
  handleKeyCode(code, opts = {}) {
    if (!this.running || this.paused || this.cannonCutin) return;
    const fromVirtual = Boolean(opts?.fromVirtual);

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

    // Overheated / jammed sniper barrel: ignore typing input & extend cooldown if still mashing
    if (this.overheatTimer > 0) {
      this.misses += 1;
      this.overheatTimer = Math.min(OVERHEAT_MAX_LOCK_SEC, this.overheatTimer + OVERHEAT_MASH_EXTEND);
      this.overheatMaxTimer = Math.max(this.overheatMaxTimer, this.overheatTimer);
      this.enlargeHint = true;
      if (this.time - this.lastJamSfxAt >= 0.14) {
        this.lastJamSfxAt = this.time;
        sound.overheatJam();
      }
      const gy = this.renderer?.groundY || 320;
      this.spawnExplosion(42, gy - 60, '#94a3b8', 3);
      this.callbacks.onKeyFeedback(code, false);
      this.emitHud();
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
          this.onCorrectKeystroke(code, prompt, fromVirtual);
          return;
        }
        this.onWrongKeystroke(code, expected ? expected.code : null);
        return;
      }
    }

    // 2. Match Allied Combiner, Airdrop & Shootable Stage Gimmick Targets first if player aims at them
    if (this.combineOffer && this.combineOffer.prompt) {
      const cp = this.combineOffer.prompt;
      if (cp.keys[cp.progress]?.code === code) {
        this.lockedTarget = { kind: 'combine', uid: this.combineOffer.uid };
        this.onCorrectKeystroke(code, cp, fromVirtual);
        return;
      }
    }
    if (this.airdrop && this.airdrop.prompt) {
      const ap = this.airdrop.prompt;
      if (ap.keys[ap.progress]?.code === code) {
        this.lockedTarget = { kind: 'airdrop', uid: this.airdrop.uid };
        this.onCorrectKeystroke(code, ap, fromVirtual);
        return;
      }
    }
    for (const gt of this.gimmickTargets) {
      if (gt.prompt && gt.prompt.keys[gt.prompt.progress]?.code === code) {
        this.lockedTarget = { kind: 'gimmick', uid: gt.uid };
        this.onCorrectKeystroke(code, gt.prompt, fromVirtual);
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
        this.onCorrectKeystroke(code, e.prompt, fromVirtual);
        return;
      }
    }

    // 4. Match Enemy Base fallback siege prompt
    if (this.enemyBasePrompt && this.enemyBasePrompt.keys[this.enemyBasePrompt.progress]?.code === code) {
      this.lockedTarget = { kind: 'base' };
      this.onCorrectKeystroke(code, this.enemyBasePrompt, fromVirtual);
      return;
    }

    // 4.5 Match Player Base repair prompt
    if (this.playerBasePrompt && this.playerBasePrompt.keys[this.playerBasePrompt.progress]?.code === code) {
      this.lockedTarget = { kind: 'playerBase' };
      this.onCorrectKeystroke(code, this.playerBasePrompt, fromVirtual);
      return;
    }

    // 5. Dead-prompt grace recovery: adopt just-killed/cleared prompt onto front enemy or base
    this.pruneDeadPromptGrace();
    for (let i = this.deadPromptGrace.length - 1; i >= 0; i--) {
      const entry = this.deadPromptGrace[i];
      if (entry.expectedCode !== code) continue;
      this.deadPromptGrace.splice(i, 1);
      const gracePrompt = entry.prompt;
      if (entry.sourceKind === 'playerBase' && this.canRepairPlayerBase()) {
        this.playerBasePrompt = gracePrompt;
        this.lockedTarget = { kind: 'playerBase' };
      } else {
        const redirectEnemy = this.enemies
          .filter((e) => e.hp > 0 && !(e.isBoss && e.charging))
          .sort((a, b) => a.x - b.x)[0];
        if (redirectEnemy) {
          if (redirectEnemy.prompt && redirectEnemy.prompt !== gracePrompt) {
            this.recordDeadPromptGrace(redirectEnemy.prompt, 'enemy');
          }
          redirectEnemy.prompt = gracePrompt;
          this.lockedTarget = { kind: 'enemy', uid: redirectEnemy.uid };
        } else {
          this.enemyBasePrompt = gracePrompt;
          this.lockedTarget = { kind: 'base' };
        }
      }
      this.onCorrectKeystroke(code, gracePrompt, fromVirtual);
      return;
    }

    // Unmatched keystroke
    this.onWrongKeystroke(code, null);
  }

  applyEnemyFreeze(e, duration, { bypassResistance = false } = {}) {
    if (!e || e.hp <= 0 || duration <= 0) return false;
    if (!bypassResistance && e.immuneFreeze) {
      this.spawnImmuneFloatText(e, '❄️ 免凍', '#7cd4fd');
      return false;
    }
    if (bypassResistance) {
      e.freezeTimer = Math.max(e.freezeTimer || 0, duration);
      e.wasFrozen = true;
      return true;
    }
    if ((e.ccImmuneTimer || 0) > 0) {
      this.applyEnemySlow(e, 2.0);
      return false;
    }
    const effective = e.isBoss ? Math.min(3.2, duration * 0.5) : duration;
    e.freezeTimer = Math.max(e.freezeTimer || 0, effective);
    e.wasFrozen = true;
    return true;
  }

  applyEnemyBurn(e, duration, dps) {
    if (!e || e.hp <= 0 || duration <= 0) return false;
    if (e.immuneBurn) {
      this.spawnImmuneFloatText(e, '🔥 免燒', '#fb923c');
      return false;
    }
    e.burnTimer = Math.max(e.burnTimer || 0, duration);
    e.burnDps = Math.max(e.burnDps || 0, dps);
    e.burnTick = Math.min(e.burnTick || 0.5, 0.5);
    return true;
  }

  applyEnemySlow(e, duration) {
    if (!e || e.hp <= 0 || duration <= 0) return false;
    if (e.immuneSlow) {
      this.spawnImmuneFloatText(e, '⚡ 免緩', '#fde047');
      return false;
    }
    e.slowTimer = Math.max(e.slowTimer || 0, duration);
    return true;
  }

  triggerAirCannonDodge(unit, side) {
    const ay = this.renderer?.airY || 145;
    const isAlly = side === 'ally';
    const color = isAlly ? '#38bdf8' : '#fbbf24';
    for (let i = 0; i < 3; i++) {
      this.afterimages.push({
        side: isAlly ? 'ally' : 'enemy',
        typeId: unit.typeId,
        evoStage: unit.evoStage || 0,
        form: unit.form || null,
        flying: true,
        x: unit.x + (isAlly ? -1 : 1) * (i * 8),
        yJitter: (unit.yJitter || 0) - (i + 1) * 9,
        scale: unit.scale || 1,
        color,
        life: 0.28 - i * 0.04,
        maxLife: 0.28,
      });
    }
    this.spawnExplosion(unit.x, ay - 36, color, 6);
    this.spawnText(unit.x, ay - 64, '💨 閃避！', color, 16);
    sound.slash();
  }

  resolveEnemyCannonDodges(targets, turretId) {
    if (!Array.isArray(targets) || targets.length === 0) return [];
    const dodgedSet = new Set();
    for (const e of targets) {
      if (!e.flying || e.freezeTimer > 0 || e.charging || e.lastCannonDodged) {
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
    // Zero-whiff safeguard: never allow an entire cannon volley to dodge 100% of targets
    if (dodgedSet.size === targets.length) {
      const guaranteed = [...targets].sort((a, b) => a.x - b.x)[0];
      dodgedSet.delete(guaranteed);
    }
    const hits = [];
    for (const e of targets) {
      if (dodgedSet.has(e)) {
        e.lastCannonDodged = true;
        this.triggerAirCannonDodge(e, 'enemy');
      } else {
        hits.push(e);
      }
    }
    return hits;
  }

  rollAllyCannonDodge(ally) {
    if (!ally || !ally.flying || ally.hp <= 0 || ally.freezeTimer > 0 || ally.lastCannonDodged) {
      if (ally) ally.lastCannonDodged = false;
      return false;
    }
    if (this.cannonDodgeRng() < AIR_CANNON_DODGE_RATES.allyNormal) {
      ally.lastCannonDodged = true;
      this.triggerAirCannonDodge(ally, 'ally');
      return true;
    }
    return false;
  }

  addEnergy(amount, { allowOverflow = true } = {}) {
    if (amount <= 0) return;
    const maxE = this.getMaxEnergy();
    const next = this.energy + amount;
    if (allowOverflow && next > maxE && this.hasTalent('c4') && this.reactorTimer > 0 && this.overflowTriggerCd <= 0) {
      const c4Rune = this.keystoneRune('c4');
      if (c4Rune === 'overclock_cannon' && this.turretDef) {
        this.overflowTriggerCd = 3.2;
        const chargeBoost = this.turretDef.chargeTime * 0.2;
        this.cannonCharge = Math.min(this.turretDef.chargeTime, this.cannonCharge + chargeBoost);
        const front = [...this.enemies].filter((e) => e.hp > 0).sort((a, b) => a.x - b.x)[0];
        if (front) {
          const gy = this.renderer?.groundY || 320;
          const ay = this.renderer?.airY || 145;
          const ty = (front.flying ? ay : gy) - 34 - (front.kbZ || 0);
          this.spawnShockwave(front.x, ty, '#a855f7', 58);
          this.damageEnemy(front, Math.round(38 * this.atkMult * this.chipAtkMult), '#c084fc', true, false, true);
        }
        this.spawnText(260, 96, '💥 超頻充能！', '#c084fc', 18);
      } else if (this.allies.length > 0) {
        this.overflowTriggerCd = 1.9;
        const types = [...new Set(this.allies.filter((a) => a.hp > 0).map((a) => a.typeId))];
        if (types.length > 0) {
          const picked = types[Math.floor(Math.random() * types.length)];
          this.triggerTypeOverdrive(picked, false);
          this.spawnText(260, 96, '🌌 滿能超頻！', '#facc15', 18);
        }
      }
    }
    this.energy = Math.min(maxE, next);
  }

  rollCrit() {
    return Math.random() < this.critChance;
  }

  triggerCritEffects(primaryEnemy, baseDmg, fromTyping = false) {
    if (this.spdM5) {
      this.addEnergy(8);
    }
    if (this.spdM20 && fromTyping) {
      const target = (primaryEnemy && primaryEnemy.hp > 0)
        ? primaryEnemy
        : [...this.enemies].filter((e) => e.hp > 0).sort((a, b) => a.x - b.x)[0];
      if (target) {
        const gy = this.renderer?.groundY || 320;
        const ay = this.renderer?.airY || 145;
        const ty = (target.flying ? ay : gy) - 34 - (target.kbZ || 0);
        const boltDmg = Math.max(12, Math.round(baseDmg * 0.45));
        this.beams.push({ x1: 32, y1: gy - 52, x2: target.x, y2: ty, color: '#67e8f9', width: 7, life: 0.2, maxLife: 0.2 });
        this.damageEnemy(target, boltDmg, '#67e8f9', false, false, true);
      }
    }
    const a2Rank = this.talentRank('a2');
    if (a2Rank > 0 && primaryEnemy) {
      const gy = this.renderer?.groundY || 320;
      const ay = this.renderer?.airY || 145;
      const startY = (primaryEnemy.flying ? ay : gy) - 34 - (primaryEnemy.kbZ || 0);
      this.triggerChainLightning(
        primaryEnemy.x,
        startY,
        primaryEnemy,
        Math.round(baseDmg * 0.52),
        a2Rank,
        0,
        '#fde047',
        fromTyping,
        true
      );
    }
  }

  spawnFireZone(x, dmgPerTick, radius = 75, armorBreak = false, duration = 3.0, fromCannon = false, armorBreakDuration = 2.0, fromCombiner = false) {
    const a2bRank = this.talentRank('a2b');
    const burnMult = 1 + a2bRank * 0.3;
    pushCapped(this.fireZones, {
      x: Math.max(80, Math.min(945, x)),
      radius,
      dmg: Math.max(6, Math.round(dmgPerTick * burnMult)),
      armorBreak,
      armorBreakDuration,
      fromCannon: Boolean(fromCannon),
      fromCombiner: Boolean(fromCombiner),
      life: duration,
      maxLife: duration,
      tickTimer: 0.25,
    }, MAX_FIRE_ZONES);
  }

  triggerChainLightning(fromX, fromY, primaryEnemy, dmg, maxJumps, slowDuration = 0, color = '#67e8f9', fromTyping = false, skipPrimary = false) {
    const gy = this.renderer?.groundY || 320;
    const ay = this.renderer?.airY || 145;
    const hitIds = new Set();
    let curX = fromX;
    let curY = fromY;

    if (primaryEnemy && !skipPrimary && primaryEnemy.hp > 0) {
      hitIds.add(primaryEnemy.uid);
      const py = (primaryEnemy.flying ? ay : gy) - 34 - (primaryEnemy.kbZ || 0);
      this.chainArcs.push({ x1: curX, y1: curY, x2: primaryEnemy.x, y2: py, color, life: 0.22, maxLife: 0.22 });
      this.damageEnemy(primaryEnemy, dmg, color, false, false, fromTyping);
      if (slowDuration > 0) primaryEnemy.slowTimer = Math.max(primaryEnemy.slowTimer, slowDuration);
      curX = primaryEnemy.x;
      curY = py;
    } else if (primaryEnemy) {
      hitIds.add(primaryEnemy.uid);
    }

    for (let j = 0; j < maxJumps; j++) {
      let next = null;
      let bestDist = 230;
      for (const e of this.enemies) {
        if (e.hp <= 0 || hitIds.has(e.uid)) continue;
        const d = Math.abs(e.x - curX);
        if (d < bestDist) {
          bestDist = d;
          next = e;
        }
      }
      if (!next) break;
      hitIds.add(next.uid);
      const ny = (next.flying ? ay : gy) - 34 - (next.kbZ || 0);
      this.chainArcs.push({ x1: curX, y1: curY, x2: next.x, y2: ny, color, life: 0.22, maxLife: 0.22 });
      this.damageEnemy(next, Math.max(6, Math.round(dmg * 0.85)), color, false, false, fromTyping);
      if (slowDuration > 0) this.applyEnemySlow(next, slowDuration);
      curX = next.x;
      curY = ny;
    }
  }

  triggerLaserStorm() {
    const gy = this.renderer?.groundY || 320;
    const ay = this.renderer?.airY || 145;
    const alive = this.enemies.filter((e) => e.hp > 0);
    const baseDmg = Math.round(62 * this.atkMult * this.chipAtkMult * this.getComboMult());
    const a4Rune = this.keystoneRune('a4');
    this.redOverdriveTimer = Math.max(this.redOverdriveTimer, 5.0);
    sound.overdrive();
    this.triggerShake(10, 0.26);

    if (a4Rune === 'storm_boss') {
      const target = [...alive].sort((a, b) => ((b.isBoss ? 1 : 0) - (a.isBoss ? 1 : 0)) || (b.hp - a.hp))[0];
      const bossBoltDmg = Math.round(baseDmg * 1.95);
      if (target) {
        const ty = (target.flying ? ay : gy) - 34 - (target.kbZ || 0);
        target.armorBreakTimer = Math.max(target.armorBreakTimer || 0, 4.5);
        this.beams.push({ x1: target.x - 24, y1: 0, x2: target.x, y2: ty, color: '#fb923c', width: 18, life: 0.34, maxLife: 0.34 });
        this.spawnShockwave(target.x, ty, '#fb923c', 76);
        this.damageEnemy(target, bossBoltDmg, '#fb923c', true, true, true);
      } else {
        this.beams.push({ x1: 915, y1: 0, x2: 955, y2: gy - 70, color: '#fb923c', width: 18, life: 0.34, maxLife: 0.34 });
        this.damageEnemyBase(Math.round(baseDmg * 1.6), true);
      }
      this.spawnText(480, 102, '🎯 破王天雷！', '#fb923c', 22);
      return;
    }

    const targets = [...alive].sort((a, b) => a.x - b.x).slice(0, 4);
    if (targets.length > 0) {
      targets.forEach((e) => {
        const ty = (e.flying ? ay : gy) - 34 - (e.kbZ || 0);
        this.beams.push({ x1: e.x - 40, y1: 10, x2: e.x, y2: ty, color: '#facc15', width: 10, life: 0.3, maxLife: 0.3 });
        this.spawnShockwave(e.x, ty, '#facc15', 52);
        this.damageEnemy(e, baseDmg, '#facc15', true, true, true);
      });
    } else {
      this.beams.push({ x1: 915, y1: 10, x2: 955, y2: gy - 70, color: '#facc15', width: 12, life: 0.3, maxLife: 0.3 });
      this.damageEnemyBase(baseDmg, true);
    }
    this.spawnText(480, 102, '⚡ 雷射風暴！', '#fde047', 22);
  }

  onCorrectKeystroke(code, prompt, fromVirtual = false) {
    this.hits += 1;
    this.combo += 1;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.consecutiveMisses = 0;
    this.enlargeHint = false;
    this.reactorTimer = REACTOR_ACTIVE_WINDOW;
    this.overheatHeat = Math.max(0, this.overheatHeat - OVERHEAT_HIT_COOL);
    if (this.lockedTarget?.kind === 'enemy') {
      this.lockedProtectUntil = this.time + LOCKED_EXECUTION_PROTECT_SEC;
    }

    const isBlindMode = this.kbMode === 'fade' || this.kbMode === 'blind';
    const statRes = recordKeyStat(this.save, code, true, { isBlindMode, fromVirtual });
    if (statRes?.newlyDiamond) {
      const kInfo = CODE_TO_KEY[code];
      const sym = kInfo ? (this.save.settings?.lang === 'en' ? kInfo.en : kInfo.zh) : '';
      if (sym) {
        this.spawnText(480, 74, `💎 「${sym}」晉升星鑽鍵！`, '#38bdf8', 23);
      }
      this.callbacks.onAchievementCheck?.({ maxCombo: this.maxCombo, bossBreaks: this.bossBreaks, kbMode: this.kbMode });
    } else if (statRes?.newlyGold) {
      const kInfo = CODE_TO_KEY[code];
      const sym = kInfo ? (this.save.settings?.lang === 'en' ? kInfo.en : kInfo.zh) : '';
      if (sym) {
        this.spawnText(480, 82, `🥇 練熟「${sym}」了！`, '#facc15', 22);
      }
      this.callbacks.onAchievementCheck?.({ maxCombo: this.maxCombo, bossBreaks: this.bossBreaks, kbMode: this.kbMode });
    }

    sound.keyHit(this.combo);
    sound.setBgmCombo(this.combo);
    const keyExpRate = (this.save.settings?.difficulty || 'starter') === 'starter' ? 0.5 : 1.0;
    this._expFrac += keyExpRate;
    const gainedKeyExp = Math.floor(this._expFrac);
    if (gainedKeyExp > 0) {
      this._expFrac -= gainedKeyExp;
      this.earnedExp += gainedKeyExp;
      this.callbacks.onExpGain(gainedKeyExp);
    }
    if (this.combo === 30 || this.combo === 60) {
      this.callbacks.onAchievementCheck?.({ maxCombo: this.maxCombo, bossBreaks: this.bossBreaks, kbMode: this.kbMode });
    }

    // Fever Mode (🔥 狂熱光能!): 10 combo in fade/blind, 15 combo in guide mode!
    const feverStep = isBlindMode ? 10 : 15;
    if (this.combo > 0 && this.combo % feverStep === 0) {
      this.feverTimer = Math.max(this.feverTimer, 8.0);
      sound.overdrive();
      this.triggerShake(7, 0.22);
      this.spawnText(480, 114, '🔥 狂熱光能！', '#fde047', 24);
    }

    // Bonus gold shower during Fever Mode (+1 per hit, capped and scaled by accuracy at battle finish)
    if (this.feverTimer > 0) {
      this.feverHits += 1;
      if (this.feverBonusGold < 60) {
        this.feverBonusGold += 1;
      }
    }

    const energyBonus = 14 + this.talentRank('c1b') * 4 + (this.conquestKeyEnergyBonus || 0);
    this.addEnergy(energyBonus);

    if (this.turretDef && this.combo >= 3) {
      const baseCannonGain = this.combo >= 8 ? 1.5 : 1.0;
      const kbCannonMult = 1 + (this.kbCannonChargeBonus || 0);
      this.cannonCharge = Math.min(this.turretDef.chargeTime, this.cannonCharge + baseCannonGain * this.cannonChargeMult * kbCannonMult);
    }

    if (this.hasTalent('a1') && this.combo > 0 && this.combo % 5 === 0) {
      this.redOverdriveTimer = Math.max(this.redOverdriveTimer, 5.0);
    }

    if (this.hasTalent('a4') && this.combo > 0 && this.combo % 8 === 0) {
      this.triggerLaserStorm();
    }

    if (this.spdM10 && this.combo > 0 && this.combo % 10 === 0) {
      const front = [...this.enemies].filter((e) => e.hp > 0).sort((a, b) => a.x - b.x)[0];
      const gy = this.renderer?.groundY || 320;
      const ay = this.renderer?.airY || 145;
      const bonusDmg = Math.round(48 * this.atkMult * this.chipAtkMult * this.typingDmgBonus);
      if (front) {
        const ty = (front.flying ? ay : gy) - 34 - (front.kbZ || 0);
        this.beams.push({ x1: 32, y1: gy - 52, x2: front.x, y2: ty, color: '#22d3ee', width: 9, life: 0.24, maxLife: 0.24 });
        this.damageEnemy(front, bonusDmg, '#22d3ee', true, true, true);
      } else {
        this.beams.push({ x1: 32, y1: gy - 52, x2: 955, y2: gy - 70, color: '#22d3ee', width: 9, life: 0.24, maxLife: 0.24 });
        this.damageEnemyBase(bonusDmg, true);
      }
    }

    prompt.progress += 1;
    const completed = prompt.progress >= prompt.keys.length;

    // Fire immediate sniper laser onto locked target!
    this.fireSniperShot(this.lockedTarget, completed);
    this.callbacks.onKeyFeedback(code, true);

    if (completed) {
      this.missShieldLeft = this.talentRank('c1');
      if (this.turretDef && (this.kbMode === 'blind' || this.kbMode === 'fade')) {
        const wordBonus = this.kbMode === 'blind' ? 1.0 : 0.5;
        this.cannonCharge = Math.min(this.turretDef.chargeTime, this.cannonCharge + wordBonus * this.cannonChargeMult);
      }
      sound.speak(prompt.speakText, prompt.mode);
      this.completeTargetPrompt(this.lockedTarget, prompt.keys.length);
      this.lockedTarget = null;
      this.lockedProtectUntil = 0;
      this.syncTargetPrompts();
    }

    this.emitHud();
  }

  onWrongKeystroke(code, expectedCode) {
    this.misses += 1;
    this.consecutiveMisses += 1;
    if (expectedCode) {
      recordKeyStat(this.save, expectedCode, false, {
        isBlindMode: this.kbMode === 'fade' || this.kbMode === 'blind',
      });
    }

    const isRapid = this.time - this.lastMissAt <= OVERHEAT_RAPID_WINDOW;
    this.lastMissAt = this.time;
    this.overheatHeat = Math.min(OVERHEAT_MAX, this.overheatHeat + (isRapid ? OVERHEAT_RAPID_GAIN : OVERHEAT_MISS_GAIN));

    if (this.overheatHeat >= OVERHEAT_MAX) {
      this.overheatTimer = OVERHEAT_LOCK_SEC;
      this.overheatMaxTimer = OVERHEAT_LOCK_SEC;
      this.overheatSmokeAccum = 0;
      this.combo = 0;
      sound.setBgmCombo(0);
      this.enlargeHint = true;
      sound.overheat();
      this.triggerShake(5, 0.2);
      const gy = this.renderer?.groundY || 320;
      this.spawnExplosion(42, gy - 60, '#94a3b8', 9);
      this.spawnExplosion(42, gy - 60, '#f97316', 6);
      this.spawnText(105, gy - 115, '🔥 砲管過熱！', '#fb923c', 19);
    } else {
      sound.keyMiss();
      if (this.missShieldLeft > 0) {
        this.missShieldLeft -= 1;
        this.enlargeHint = true;
      } else {
        this.combo = 0;
        sound.setBgmCombo(0);
        this.enlargeHint = true;
      }
      // In blind mode, after 2 consecutive misses show a brief finger-zone nudge without opening full keyboard
      if (this.kbMode === 'blind' && this.consecutiveMisses >= 2 && expectedCode && CODE_TO_KEY[expectedCode]) {
        const info = CODE_TO_KEY[expectedCode];
        const sym = this.save.settings?.lang === 'en' ? info.en : info.zh;
        const finger = FINGER_LABELS[info.finger] || '';
        this.spawnText(480, 96, `🖐️ ${finger}・${sym}`, '#38bdf8', 18);
      }
    }
    this.callbacks.onKeyFeedback(code, false);
    this.emitHud();
  }

  getComboMult() {
    return 1 + Math.min(this.combo, 25) * 0.025 + (this.feverTimer > 0 ? 0.2 : 0);
  }

  fireSniperShot(target, isFinisher = false) {
    const gy = this.renderer?.groundY || 320;
    if (target?.kind === 'playerBase') {
      this.spawnExplosion(46, gy - 68, '#4ade80', isFinisher ? 12 : 5);
      this.spawnEnergyOrbs(46, gy - 68, 1);
      return;
    }
    const { x: tx, y: ty } = this.getTargetCoords(target);
    const comboMult = this.getComboMult();
    const atkPts = this.save.statPointsSpent?.atk || 0;
    const isCrit = !isFinisher && (this.feverTimer > 0 || this.rollCrit());
    const baseChipDmg = Math.round(
      (12 + atkPts * 2.5) * this.atkMult * this.chipAtkMult * this.typingDmgBonus * comboMult * (isCrit ? 1.65 : 1)
    );

    this.spawnMuzzleFlash(32, gy - 52, isFinisher || this.feverTimer > 0 ? '#facc15' : '#38bdf8', isFinisher ? 28 : 20, isFinisher ? 0.24 : 0.18);
    this.spawnEnergyOrbs(tx, ty, 1);

    this.beams.push({
      x1: 32,
      y1: gy - 52,
      x2: tx,
      y2: ty,
      color: isFinisher ? '#facc15' : isCrit ? '#fde047' : '#38bdf8',
      width: isFinisher ? 14 : isCrit ? 9.5 : 7.5,
      life: isFinisher ? 0.28 : 0.2,
      maxLife: isFinisher ? 0.28 : 0.2,
    });

    if (!isFinisher && target?.kind === 'enemy') {
      const e = this.enemies.find((x) => x.uid === target.uid && x.hp > 0);
      if (e) {
        this.damageEnemy(e, baseChipDmg, isCrit ? '#fde047' : '#38bdf8', true, isCrit, true);
        if (isCrit) this.triggerCritEffects(e, baseChipDmg, true);
      }
    } else if (!isFinisher && target?.kind === 'gimmick') {
      const gt = this.gimmickTargets.find((g) => g.uid === target.uid);
      if (gt) {
        gt.hitFlash = 0.14;
        this.spawnExplosion(gt.x, gt.y, '#fde047', 4);
      }
    } else if (!isFinisher && target?.kind === 'base') {
      this.damageEnemyBase(Math.round(baseChipDmg * 0.65), true);
    }
  }

  healAlliesOnWordComplete() {
    const b2bRank = this.talentRank('b2b');
    if (b2bRank <= 0 || this.wordHealCd > 0) return;
    this.wordHealCd = 1.5;
    const ratio = b2bRank === 1 ? 0.06 : b2bRank === 2 ? 0.11 : 0.16;
    const gy = this.renderer?.groundY || 320;
    for (const a of this.allies) {
      if (a.hp > 0 && a.hp < a.maxHp) {
        const healAmt = Math.max(6, Math.round(a.maxHp * ratio));
        a.hp = Math.min(a.maxHp, a.hp + healAmt);
        this.spawnExplosion(a.x, gy - 40, '#4ade80', 4);
      }
    }
  }

  completeTargetPrompt(target, wordLen = 1) {
    if (!target) return;
    const comboMult = this.getComboMult();
    const extraKeys = Math.max(0, wordLen - 1);
    const lenMult = 1 + extraKeys * 0.42;
    const gy = this.renderer?.groundY || 320;
    const ay = this.renderer?.airY || 145;
    const atkPts = this.save.statPointsSpent?.atk || 0;

    this.healAlliesOnWordComplete();

    // 1. Parachute Airdrop Shot Down!
    if (target.kind === 'airdrop' && this.airdrop && this.airdrop.uid === target.uid) {
      const drop = this.airdrop;
      this.airdrop = null;
      this.triggerShake(8, 0.2);
      this.applyAirdropReward(drop.chip, drop.x, drop.y);
      if ((this.save?.totalAirdrops || 0) >= 10) {
        this.callbacks.onAchievementCheck?.({ maxCombo: this.maxCombo, bossBreaks: this.bossBreaks, kbMode: this.kbMode });
      }
      return;
    }

    // 1.2 Allied Mecha Combiner Prompt Completed!
    if (target.kind === 'combine' && this.combineOffer && this.combineOffer.uid === target.uid) {
      const offer = this.combineOffer;
      this.combineOffer = null;
      this.startAllyCombine(offer);
      return;
    }

    // 1.5 Shootable Stage Gimmick Target Destroyed! (Naval Core / Shadow Crystal / Yokai Lantern)
    if (target.kind === 'gimmick') {
      const idx = this.gimmickTargets.findIndex((g) => g.uid === target.uid);
      if (idx !== -1) {
        const gt = this.gimmickTargets[idx];
        this.gimmickTargets.splice(idx, 1);
        this.resolveGimmickTargetDestroyed(gt);
      }
      return;
    }

    // 2. Enemy Base Siege Blast! (capped per word so mechas must still push)
    if (target.kind === 'base') {
      const a3bMult = 1 + this.talentRank('a3b') * 0.2;
      const rawSiege = Math.round((28 + atkPts * 4) * this.atkMult * this.chipAtkMult * this.typingDmgBonus * comboMult * lenMult * a3bMult);
      const siegeCap = Math.round(this.enemyBaseMaxHp * (0.09 + Math.min(0.06, extraKeys * 0.018)));
      const siegeDmg = Math.min(rawSiege, siegeCap);
      this.enemyBasePrompt = null;
      this.triggerShake(9, 0.22);
      sound.sniperKill(this.combo);
      this.spawnShockwave(955, gy - 70, '#facc15', 66);
      this.spawnExplosion(955, gy - 70, '#facc15', 14);
      this.addEnergy(Math.round(16 * lenMult));
      this.spawnEnergyOrbs(955, gy - 70, wordLen >= 3 ? 3 : 2);
      this.spawnText(915, gy - 110, `💥 -${siegeDmg}`, '#fde047', 19);
      this.damageEnemyBase(siegeDmg, false);
      return;
    }

    // 2.5 Player Base Repair Prompt Completed!
    if (target.kind === 'playerBase') {
      const remaining = this.getRemainingPlayerBaseRepair();
      const ratio = Math.min(0.06, PLAYER_BASE_REPAIR_BASE_RATIO + extraKeys * 0.008);
      const healAmt = Math.min(remaining, Math.max(12, Math.round(this.playerBaseMaxHp * ratio)));
      this.playerBasePrompt = null;
      if (healAmt > 0) {
        this.playerBaseHp = Math.min(this.playerBaseMaxHp, this.playerBaseHp + healAmt);
        this.playerBaseRepairUsed += healAmt;
        sound.sniperKill(this.combo);
        this.spawnShockwave(46, gy - 68, '#4ade80', 76);
        this.spawnExplosion(46, gy - 68, '#4ade80', 14);
        this.spawnText(105, gy - 112, `🔧 +${healAmt}`, '#4ade80', 20);
      }
      this.addEnergy(Math.round(12 * lenMult));
      return;
    }

    // 3. Battlefield Enemy Finisher Blast!
    if (target.kind === 'enemy') {
      const e = this.enemies.find((x) => x.uid === target.uid && x.hp > 0);
      if (!e) return;

      const ty = (e.flying ? ay : gy) - 34 - (e.kbZ || 0);
      sound.sniperKill(this.combo);
      const isCrit = this.feverTimer > 0 || this.rollCrit();

      // Boss Charging Red-Ring Shield Break!
      if (e.isBoss && e.charging) {
        e.charging = false;
        e.chargeTimer = Math.max(7.5, 11.5 - (this.stageTier - 1) * 0.7);
        e.freezeTimer = Math.max(e.freezeTimer, 3.4 + this.stunBonus);
        e.prompt = null;
        this.bossBreaks += 1;
        this.save.totalBossBreaks = (this.save.totalBossBreaks || 0) + 1;
        sound.bossBreak();
        this.triggerShake(16, 0.4);
        const breakDmg = Math.round(e.maxHp * (this.isDemon ? 0.12 : 0.15) * Math.min(1.35, comboMult) * (1 + this.talentRank('a3b') * 0.15));
        if (this.isBossDuel && e.isDuelPrimaryBoss) {
          if ((e.demonShieldHp || 0) > 0) {
            e.demonShieldHp = 0;
            this.spawnDemonShards(e.x, ty, 14);
          }
          this.duelBreakVulnTimer = Math.max(this.duelBreakVulnTimer, this.bossDuelConfig?.breakVulnDuration || 6.0);
        }
        this.applyKnockback(e, 'enemy', 1.25);
        this.damageEnemy(e, breakDmg, '#facc15', true, true, true, true);
        if (isCrit) this.triggerCritEffects(e, breakDmg, true);
        this.addEnergy(55);
        this.spawnEnergyOrbs(e.x, ty, 3);
        this.spawnShockwave(e.x, ty, '#facc15', 92);
        this.spawnExplosion(e.x, ty, '#ef4444', 18);
        this.spawnExplosion(e.x, ty, '#facc15', 16);
        this.spawnText(e.x, ty - 68, '💥 破盾暈眩！', '#fde047', 22);
        if (this.bossBreaks >= 3 || (this.save.totalBossBreaks || 0) >= 6) {
          this.callbacks.onAchievementCheck?.({ maxCombo: this.maxCombo, bossBreaks: this.bossBreaks, kbMode: this.kbMode });
        }
        this.triggerCappedBarrageBonus();
        return;
      }

      // Compute stage-respecting Finisher damage (rewards multi-key words & blind typing!)
      const kbFinisherBonus = this.kbFinisherBossBonus || 0;
      let finisherDmg;
      if (e.isBoss) {
        const scaled = Math.round(135 * this.atkMult * this.chipAtkMult * this.typingDmgBonus * comboMult * lenMult);
        const bossCap = 0.11 + Math.min(0.08, extraKeys * 0.025) + kbFinisherBonus;
        const bossFloor = 0.065 + kbFinisherBonus * 0.6;
        finisherDmg = Math.min(Math.round(e.maxHp * bossCap), Math.max(Math.round(e.maxHp * bossFloor), scaled));
        this.triggerShake(10, 0.24);
      } else if (e.flying) {
        finisherDmg = Math.round(138 * this.atkMult * this.chipAtkMult * this.typingDmgBonus * comboMult * lenMult);
        this.triggerShake(7, 0.18);
      } else if (e.weight <= 1) {
        finisherDmg = Math.round(112 * this.atkMult * this.chipAtkMult * this.typingDmgBonus * comboMult * lenMult);
        this.triggerShake(6, 0.16);
      } else {
        const scaled = Math.round(165 * this.atkMult * this.chipAtkMult * this.typingDmgBonus * comboMult * lenMult);
        const heavyCap = 0.38 + Math.min(0.2, extraKeys * 0.06) + kbFinisherBonus * 2;
        const heavyFloor = 0.26 + kbFinisherBonus;
        finisherDmg = Math.min(Math.round(e.maxHp * heavyCap), Math.max(Math.round(e.maxHp * heavyFloor), scaled));
        this.triggerShake(9, 0.2);
      }
      if (isCrit) finisherDmg = Math.round(finisherDmg * 1.45);
      if ((this.kbBossArmorBreakBonus || 0) > 0 && (e.isBoss || e.armored || e.weight >= 2)) {
        e.armorBreakTimer = Math.max(e.armorBreakTimer || 0, this.kbMode === 'blind' ? 3.5 : 2.2);
        if (this.kbMode === 'blind' && e.isBoss) {
          this.spawnText(e.x, ty - 56, '🕶️ 破甲重擊！', '#38bdf8', 18);
        }
      }

      e.prompt = null;
      this.spawnShockwave(e.x, ty, wordLen >= 3 ? '#facc15' : '#38bdf8', e.isBoss ? 78 : wordLen >= 3 ? 72 : 56);
      this.spawnExplosion(e.x, ty, '#facc15', e.isBoss ? 16 : 12);
      this.damageEnemy(e, finisherDmg, '#facc15', true, true, true);
      if (isCrit) this.triggerCritEffects(e, finisherDmg, true);

      // Multi-key word bonus splash (3+ keys = natural AoE shockwave so ⭐⭐/⭐⭐⭐ feels MORE explosive than ⭐!)
      const a1bRank = this.talentRank('a1b');
      const wordSplashBonus = wordLen >= 3 ? 0.3 : 0;
      const splashRatio = wordSplashBonus + (this.atkM5 ? 0.35 : 0) + (a1bRank === 1 ? 0.25 : a1bRank === 2 ? 0.45 : a1bRank >= 3 ? 0.65 : 0);
      if (splashRatio > 0) {
        const splashDmg = Math.round(Math.min(finisherDmg, 240 * this.atkMult) * splashRatio);
        this.spawnShockwave(e.x, ty, '#f97316', 82);
        for (const other of this.enemies) {
          if (other.uid !== e.uid && other.hp > 0 && Math.abs(other.x - e.x) <= 92) {
            this.damageEnemy(other, splashDmg, '#fb923c', false, false, true);
          }
        }
      }

      // Strength 20-pt milestone ignites finisher targets with sustained burn
      if (this.atkM20 && e.hp > 0) {
        this.applyEnemyBurn(e, 4.0, Math.round(16 * this.atkMult));
      }

      // Scorch Earth (a2b) leaves burning fire zone on ground
      if (this.hasTalent('a2b')) {
        this.spawnFireZone(e.x, Math.round(18 * this.atkMult), 78, false);
      }

      // Extra energy shower for direct typing kills (scales generously with word length)
      if (e.hp <= 0 && !e.reviving) {
        const bonus = Math.round(e.reward * (0.32 + Math.max(0, wordLen - 1) * 0.14));
        if (bonus > 0) {
          this.addEnergy(bonus);
        }
      }

      this.triggerCappedBarrageBonus();
    }
  }

  // When a mecha type hits field cap, finishing a word triggers synchronized signature skills (rate-limited)!
  triggerCappedBarrageBonus() {
    if (this.cappedBarrageCd > 0) return;
    let triggered = false;
    for (const c of this.cards) {
      const count = this.allies.filter((a) => a.typeId === c.def.id).length;
      if (count >= this.unitCapPerType) {
        this.triggerTypeOverdrive(c.def.id, true);
        triggered = true;
      }
    }
    if (triggered) {
      this.cappedBarrageCd = 2.4;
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

    // Hard Unit Cap -> Signature Special Skill!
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
      const gy = this.renderer?.groundY || 320;
      this.triggerShake(10, 0.3);
      this.spawnShockwave(110, gy - 64, '#facc15', 135);
      for (const e of this.enemies) {
        if (e.hp > 0 && e.x < 460) {
          this.applyKnockback(e, 'enemy', 1.15);
          this.damageEnemy(e, Math.round(65 * this.atkMult), '#facc15', true);
        }
      }
      this.spawnText(155, gy - 114, '🌟 戰皇降臨！', '#facc15', 20);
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

    // 1.5 Stage 9 air-dominant zone: prefer flying mechas when affordable
    if (this.stageGimmick === 'warp_gate') {
      for (let i = 0; i < this.cards.length; i++) {
        const c = this.cards[i];
        if (!c.def.flying) continue;
        if (this.deployCard(i, false)) return;
      }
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

  // 6 Distinct Signature Overdrive Skills (replaces generic yellow laser!)
  triggerTypeOverdrive(typeId, mini = false) {
    const units = this.allies.filter((a) => a.typeId === typeId && a.hp > 0);
    if (units.length === 0) return;

    const a3Mult = 1 + this.talentRank('a3') * 0.35;
    const bonusMult = (mini ? 0.55 : 1.45) * a3Mult;
    const searchBonus = mini ? 150 : 260;
    if (!mini) {
      sound.overdrive();
      this.triggerShake(8, 0.22);
    }

    const gy = this.renderer?.groundY || 320;
    const ay = this.renderer?.airY || 145;
    const lead = units[0];

    if (typeId === 'shield') {
      // 🛡️ 泰坦震盾: Shockwave knockback + shield restoration!
      units.forEach((u) => {
        u.overdriveTimer = mini ? 1.2 : 2.8;
        u.attackAnim = 1;
        const shieldAdd = Math.round(u.maxHp * (mini ? 0.22 : 0.45));
        u.shieldHp = Math.min(u.maxHp * 0.9, (u.shieldHp || 0) + shieldAdd);
        this.spawnShockwave(u.x + 18, gy - 42, '#ff9f1c', mini ? 72 : 112);
        const dmg = Math.round(u.atk * bonusMult * 1.4);
        for (const e of this.enemies) {
          if (e.hp > 0 && !e.flying && Math.abs(e.x - u.x) <= 130) {
            this.applyKnockback(e, 'enemy', mini ? 0.75 : 1.2);
            this.damageEnemy(e, dmg, '#0284c7', !mini);
          }
        }
      });
      if (!mini) this.spawnText(lead.x, gy - 96, '🛡️ 泰坦震盾！', '#ff9f1c', 19);
      return;
    }

    if (typeId === 'beam') {
      // ⚡ 疾雷連貫: Piercing twin rail-beams that mark up to 3 enemies!
      units.forEach((u) => {
        u.overdriveTimer = mini ? 1.1 : 2.6;
        u.attackAnim = 1;
        const targets = this.enemies
          .filter((e) => e.hp > 0 && e.x >= u.x - 20 && e.x <= u.x + u.range + searchBonus)
          .sort((a, b) => a.x - b.x)
          .slice(0, mini ? 2 : 3);
        const dmg = Math.round(u.atk * bonusMult * 1.15);
        if (targets.length > 0) {
          const far = targets[targets.length - 1];
          const ty = (far.flying ? ay - 14 : gy - 34) - (far.kbZ || 0);
          this.beams.push({ x1: u.x + 16, y1: gy - 46, x2: far.x, y2: ty, color: '#4ade80', width: mini ? 5 : 8, life: 0.26, maxLife: 0.26 });
          this.beams.push({ x1: u.x + 16, y1: gy - 38, x2: far.x, y2: ty + 6, color: '#bef264', width: mini ? 3 : 5, life: 0.26, maxLife: 0.26 });
          targets.forEach((e) => {
            e.markedTimer = Math.max(e.markedTimer || 0, 5.0);
            this.damageEnemy(e, dmg, '#4ade80', !mini);
          });
        } else if (955 - u.x <= u.range + searchBonus) {
          this.beams.push({ x1: u.x + 16, y1: gy - 44, x2: 955, y2: gy - 62, color: '#4ade80', width: 7, life: 0.24, maxLife: 0.24 });
          this.damageEnemyBase(Math.round(dmg * (mini ? 0.5 : 0.75)), false);
        }
      });
      if (!mini) this.spawnText(lead.x, gy - 96, '⚡ 疾雷貫穿！', '#4ade80', 19);
      return;
    }

    if (typeId === 'missile') {
      // 🔥 烈焰齊轟: Twin cluster incendiary shells that carpet ground in fire zones!
      units.forEach((u) => {
        u.overdriveTimer = mini ? 1.1 : 2.8;
        u.attackAnim = 1;
        const target = this.findNearestEnemy(u.x, u.range + searchBonus, false);
        if (!target && 955 - u.x > u.range + searchBonus) return;
        const targetX = target ? target.x : 955;
        const dmg = Math.round(u.atk * bonusMult * 0.9);
        const shots = mini ? 1 : 2;
        for (let s = 0; s < shots; s++) {
          const destX = Math.min(955, targetX + (s === 0 ? -24 : 38));
          this.projectiles.push({
            side: 'ally',
            kind: u.form === 'humanoid' ? 'buster_missile' : 'rocket',
            x0: u.x + 14,
            y0: gy - 50,
            x1: destX,
            y1: gy - 26,
            x: u.x + 14,
            y: gy - 50,
            angle: -0.5,
            arcHeight: 82 + s * 18,
            elapsed: 0,
            duration: 0.34 + s * 0.08,
            radius: 7.5,
            color: '#f97316',
            accent: '#ff4d1a',
            smoke: true,
            dmg,
            aoe: true,
            aoeRadius: 96,
            antiAir: false,
            slowEffect: 0,
            spawnFire: true,
            fireArmorBreak: u.evoStage >= 2,
            targetUid: target?.uid || 0,
            hitBase: !target,
          });
        }
      });
      if (!mini) this.spawnText(lead.x, gy - 96, '🔥 烈焰齊轟！', '#ff4d1a', 19);
      return;
    }

    if (typeId === 'saber') {
      // ⚔️ 旋風亂斬: Blink dash to backline priority target + twin X-slash!
      units.forEach((u) => {
        u.overdriveTimer = mini ? 1.1 : 2.6;
        u.attackAnim = 1;
        const backTarget = this.findBacklineEnemy(u.x, 420) || this.findNearestEnemy(u.x, 360, false);
        const dmg = Math.round(u.atk * bonusMult * 1.25);
        if (backTarget) {
          this.recordAfterimages(u, backTarget.x - 28);
          u.x = Math.max(60, Math.min(925, backTarget.x - 28));
          u.invulnTimer = Math.max(u.invulnTimer, mini ? 0.5 : 1.0);
          const ty = gy - 36;
          this.slashes.push({ x: backTarget.x - 6, y: ty, dir: 1, radius: 52, color: '#67e8f9', accent: '#ef4444', life: 0.24, maxLife: 0.24 });
          this.slashes.push({ x: backTarget.x + 6, y: ty - 6, dir: -1, radius: 48, color: '#ef4444', accent: '#facc15', life: 0.24, maxLife: 0.24 });
          this.enemies.forEach((e) => {
            if (e.hp > 0 && !e.flying && Math.abs(e.x - backTarget.x) <= 84) {
              this.damageEnemy(e, dmg, '#67e8f9', !mini);
            }
          });
        } else if (955 - u.x <= 360) {
          this.damageEnemyBase(Math.round(dmg * (mini ? 0.5 : 0.8)), false);
        }
      });
      if (!mini) this.spawnText(lead.x, gy - 96, '⚔️ 旋風亂斬！', '#67e8f9', 19);
      return;
    }

    if (typeId === 'falcon') {
      // 🦅 極光俯衝: High-altitude sky-feather volley with 2x anti-air damage!
      units.forEach((u) => {
        u.overdriveTimer = mini ? 1.1 : 2.6;
        u.attackAnim = 1;
        const targets = this.enemies
          .filter((e) => e.hp > 0)
          .sort((a, b) => (b.flying ? 1 : 0) - (a.flying ? 1 : 0) || a.x - b.x)
          .slice(0, mini ? 2 : 4);
        const baseDmg = Math.round(u.atk * bonusMult * 1.15);
        if (targets.length > 0) {
          targets.forEach((t, idx) => {
            const ty = (t.flying ? ay - 16 : gy - 34) - (t.kbZ || 0);
            const dmg = t.flying ? Math.round(baseDmg * 1.65) : baseDmg;
            this.projectiles.push({
              side: 'ally',
              kind: u.form === 'humanoid' ? 'sonic_arrow' : 'sky_feather',
              x0: u.x + 14,
              y0: ay - 14 - idx * 4,
              x1: t.x,
              y1: ty,
              x: u.x + 14,
              y: ay - 14,
              angle: Math.atan2(ty - (ay - 14), t.x - (u.x + 14)),
              arcHeight: 16,
              elapsed: 0,
              duration: 0.16 + idx * 0.03,
              radius: 6.5,
              color: '#eab308',
              accent: '#6366f1',
              smoke: false,
              dmg,
              isCrit: !mini,
              aoe: true,
              aoeRadius: u.evoStage >= 1 ? 68 : 48,
              antiAir: true,
              slowEffect: 0,
              targetUid: t.uid,
              hitBase: false,
            });
          });
          this.spawnShockwave(u.x + 18, ay - 12, '#6366f1', mini ? 42 : 68);
        } else {
          this.damageEnemyBase(Math.round(baseDmg * 0.75), false);
        }
      });
      if (!mini) this.spawnText(lead.x, ay - 62, '🦅 極光俯衝！', '#c7d2fe', 19);
      return;
    }

    if (typeId === 'funnel') {
      // ✨ 星辰電網: Chain lightning across up to 4 enemies + slow + energy refund!
      let refunded = false;
      units.forEach((u) => {
        u.overdriveTimer = mini ? 1.1 : 2.8;
        u.attackAnim = 1;
        const target = this.findNearestEnemy(u.x, u.range + 280, true);
        const dmg = Math.round(u.atk * bonusMult * 1.1);
        if (target) {
          this.triggerChainLightning(u.x + 12, ay - 16, target, dmg, mini ? 2 : 3, 3.2, '#d946ef', false, false);
          if (!refunded) {
            this.addEnergy(mini ? 8 : 18);
            refunded = true;
          }
        } else {
          this.damageEnemyBase(Math.round(dmg * 0.7), false);
        }
      });
      if (!mini) this.spawnText(lead.x, ay - 62, '✨ 星辰電網！', '#e879f9', 19);
      return;
    }

    // 🌟 審判光束 (Ace): Full-lane piercing golden judgement beam (aligned with Ace low-altitude hover)!
    units.forEach((u) => {
      u.overdriveTimer = mini ? 1.4 : 3.2;
      u.attackAnim = 1;
      const dmg = Math.round(u.atk * bonusMult * 1.3);
      this.beams.push({ x1: u.x + 20, y1: gy - 68, x2: 965, y2: gy - 70, color: '#facc15', width: mini ? 12 : 22, life: 0.36, maxLife: 0.36 });
      this.spawnShockwave(u.x + 36, gy - 68, '#facc15', mini ? 70 : 110);
      for (const e of this.enemies) {
        if (e.hp > 0 && e.x >= u.x - 20) {
          this.damageEnemy(e, dmg, '#facc15', !mini);
        }
      }
      this.damageEnemyBase(Math.round(dmg * 0.65), false);
    });
    if (!mini) this.spawnText(lead.x, gy - 120, '🌟 審判光束！', '#fde047', 21);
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
    if (!this.turretDef || this.cannonCharge < this.turretDef.chargeTime || this.cannonCutin) return false;
    this.cannonCharge = 0;
    this.cannonsFired += 1;
    if (this.save) {
      this.save.totalCannonsFired = (this.save.totalCannonsFired || 0) + 1;
      if (this.save.totalCannonsFired >= 15) {
        this.callbacks.onAchievementCheck?.({ maxCombo: this.maxCombo, bossBreaks: this.bossBreaks, kbMode: this.kbMode });
      }
    }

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
    if (!this.running || !this.turretDef) return;
    sound.cannon(this.turretDef.id);
    this.triggerShake(18, 0.46);

    const gy = this.renderer?.groundY || 320;
    const canvasH = this.renderer?.height || 380;
    const airY = this.renderer?.airY || Math.round(canvasH * 0.42);
    const heightRatio = 0.84;
    const beamCenterY = Math.round(canvasH * 0.48);
    const dmg = Math.round(this.turretDef.baseDmg * this.cannonDmgMult * this.chipAtkMult);
    const beamKind =
      this.turretDef.id === 'freeze'
        ? 'freeze_cannon'
        : this.turretDef.id === 'burn'
          ? 'burn_cannon'
          : this.turretDef.id === 'pierce'
            ? 'pierce_cannon'
            : 'shock_cannon';
    this.beams.push({
      x1: 32,
      y1: beamCenterY,
      x2: 1020,
      y2: beamCenterY,
      color: this.turretDef.color,
      width: Math.round(canvasH * heightRatio),
      heightRatio,
      fullScreenBeam: true,
      centerY: beamCenterY,
      muzzleY: gy - 52,
      life: 0.76,
      maxLife: 0.76,
      kind: beamKind,
    });
    this.spawnShockwave(480, gy - 56, this.turretDef.color, 150);
    this.spawnShockwave(480, airY, this.turretDef.color, 135);

    const alive = this.enemies.filter((e) => e.hp > 0);
    const evo = this.turretEvo || 0;
    if (this.turretDef.id === 'pierce') {
      const cap = (this.turretDef.maxTargets || 4) + (evo >= 2 ? 4 : evo >= 1 ? 2 : 0);
      const selected = [...alive].sort((a, b) => a.x - b.x).slice(0, cap);
      const targets = this.resolveEnemyCannonDodges(selected, 'pierce');
      targets.forEach((e) => {
        if (e.possessing) this.interruptPossession(e, '💥 大砲打斷！');
        const bonus = e.armored || e.isBoss ? (evo >= 1 ? 2.25 : 1.8) : 1.0;
        const pctRate = e.isBoss
          ? (this.turretDef.bossPercentDmg || 0.045)
          : (this.turretDef.hpPercentDmg || 0.07);
        const pctBonus = Math.round(e.maxHp * pctRate);
        const totalHit = Math.round(dmg * bonus) + pctBonus;
        this.damageEnemy(e, totalHit, '#f97316', true, false, false, Boolean(this.isBossDuel), false, true);
        if (evo >= 2) {
          const splash = Math.max(12, Math.round(totalHit * 0.35));
          this.spawnShockwave(e.x, gy - 48, '#fb923c', 82);
          for (const other of alive) {
            if (other.uid !== e.uid && other.hp > 0 && Math.abs(other.x - e.x) <= 85) {
              this.damageEnemy(other, splash, '#fb923c', false, false, false, Boolean(this.isBossDuel), false, true);
            }
          }
        }
      });
    } else if (this.turretDef.id === 'burn') {
      const burnSec = (this.turretDef.burnDuration || 5) + (evo >= 1 ? 2 : 0);
      const burnDps = Math.max(
        8,
        Math.round((this.turretDef.burnDps || 14) * this.cannonDmgMult * this.chipAtkMult * (evo >= 1 ? 1.35 : 1))
      );
      const zoneTick = Math.max(6, Math.round(burnDps * 0.35));
      const zoneRadius = evo >= 1 ? 155 : 125;
      const zoneXs = evo >= 2 ? [220, 430, 640, 850] : [340, 560, 780];
      for (const zx of zoneXs) {
        this.spawnFireZone(zx, zoneTick, zoneRadius, true, burnSec, true);
      }
      for (const px of [240, 440, 640, 840]) {
        this.spawnExplosion(px, gy - 46, '#f97316', 5);
        this.spawnExplosion(px, airY, '#fde047', 4);
      }
      const hitTargets = this.resolveEnemyCannonDodges(alive, 'burn');
      hitTargets.forEach((e) => {
        if (e.possessing) this.interruptPossession(e, '🔥 大砲打斷！');
        if (evo >= 2) {
          e.armorBreakTimer = Math.max(e.armorBreakTimer || 0, 5.0);
        }
        this.damageEnemy(e, dmg, '#ef4444', true, false, false, false, false, true);
        if (e.hp > 0) {
          this.applyEnemyBurn(e, burnSec, burnDps);
          e.burnFromCannon = true;
        }
      });
    } else {
      if (this.turretDef.id === 'freeze') {
        for (const px of [240, 440, 640, 840]) {
          this.spawnExplosion(px, gy - 52, '#67e8f9', 5);
          this.spawnExplosion(px, airY, '#e0f2fe', 4);
        }
      } else {
        for (const px of [260, 520, 780]) {
          this.spawnExplosion(px, airY, '#fde047', 4);
        }
      }
      const hitTargets = this.resolveEnemyCannonDodges(alive, this.turretDef.id);
      hitTargets.forEach((e) => {
        if (this.turretDef.id === 'knockback') {
          const kbScale = evo >= 1 ? (e.isBoss ? 1.25 : 2.05) : (e.isBoss ? 0.95 : 1.55);
          this.applyKnockback(e, 'enemy', kbScale);
          if (evo >= 1) {
            this.applyEnemyFreeze(e, 1.4);
          }
          this.damageEnemy(e, dmg, '#f59e0b', true, false, false, false, false, true);
        } else if (this.turretDef.id === 'freeze') {
          if (e.possessing) this.interruptPossession(e, '❄️ 冰凍打斷！');
          const freezeSec = 4.0 + this.stunBonus + (evo >= 1 ? 1.2 : 0);
          this.applyEnemyFreeze(e, freezeSec);
          if (evo >= 1) {
            e.markedTimer = Math.max(e.markedTimer || 0, 5.0);
          }
          this.damageEnemy(e, dmg, '#22d3ee', true, false, false, false, false, true);
          if (evo >= 2 && e.hp > 0) {
            const shatterDmg = Math.max(10, Math.round(dmg * 0.65));
            this.spawnShockwave(e.x, gy - 44, '#67e8f9', 64);
            this.damageEnemy(e, shatterDmg, '#67e8f9', false, false, false, false, false, true);
          }
        }
      });
      if (this.turretDef.id === 'knockback' && evo >= 2 && this.baseHealCd <= 0 && this.playerBaseHp > 0 && this.playerBaseHp < this.playerBaseMaxHp) {
        const healRatio = this.trainingKind === 'endless' && this.endlessWave >= 15 ? 0.05 : 0.08;
        const healAmt = Math.round(this.playerBaseMaxHp * healRatio);
        this.playerBaseHp = Math.min(this.playerBaseMaxHp, this.playerBaseHp + healAmt);
        this.baseHealCd = 16;
        this.spawnText(150, gy - 110, `🛡️ +${healAmt}`, '#4ade80', 18);
      }
    }

    this.overflowTriggerCd = Math.max(this.overflowTriggerCd, 2.5);
    if (this.ecoM10) {
      this.cannonFrenzyTimer = 4.0;
      this.spawnText(210, gy - 118, '🔥 全軍狂暴！', '#4ade80', 18);
    }
    if (this.ecoM20) {
      this.addEnergy(100, { allowOverflow: false });
      this.spawnText(210, gy - 144, '🔋 +100 能量！', '#4ade80', 17);
    }

    const callout = cutin?.title || `${this.turretDef.name}！`;
    this.spawnText(420, 118, `${this.turretDef.icon} ${callout}`, this.turretDef.color, 24);
    this.emitHud();
  }

  // ============================================================
  // Anti-Swarm Enemy Fortress Ultimates & Super-Ultimate
  // ============================================================
  getSwarmChargeRate(allyCount) {
    if (allyCount < this.swarmThreshold) return 0;
    const excess = allyCount - this.swarmThreshold;
    return Math.min(1.55, 1 + excess * (0.12 + (this.stageTier - 1) * 0.025));
  }

  stepEnemyFortressUltimate(dt) {
    if (!this.running || this.enemyBaseHp <= 0 || this.isBossDuel) return;
    if (this.superUltLockout > 0) {
      this.superUltLockout = Math.max(0, this.superUltLockout - dt);
    }
    const gy = this.renderer?.groundY || 320;
    const allyCount = this._frameCacheValid
      ? this._aliveAllyCount
      : this.allies.reduce((n, a) => (a.hp > 0 ? n + 1 : n), 0);

    if (this.enemyUltWindup > 0) {
      this.enemyUltWindup = Math.max(0, this.enemyUltWindup - dt);
      if (this.enemyUltWindup === 0) {
        this.executeEnemyFortressUltimate(this.enemyUltKind || 'normal');
      }
      return;
    }

    const activeSwarmThreshold =
      this.trainingKind === 'endless' && this.endlessWave >= 15
        ? Math.min(this.swarmThreshold, 5)
        : this.swarmThreshold;
    const activeUltCd =
      this.trainingKind === 'endless'
        ? Math.max(12, this.enemyUltCooldown - Math.floor(this.endlessWave / 4))
        : this.enemyUltCooldown;
    const maxSuperUlts =
      this.trainingKind === 'endless'
        ? 2 + Math.floor(Math.max(0, this.endlessWave - 5) / 6)
        : 2;

    if (allyCount >= activeSwarmThreshold) {
      const crystalBoost = this.gimmickIntense && this.hasActiveShadowCrystal() ? 1.35 : 1.0;
      this.enemyUltCharge += dt * this.getSwarmChargeRate(allyCount) * crystalBoost;
      if (this.enemyUltCharge >= activeUltCd) {
        const escalateByCount =
          this.stageTier >= 3 &&
          this.enemyUltCount > 0 &&
          (this.enemyUltCount + 1) % 4 === 0;
        const isSuper =
          this.superUltThreshold != null &&
          this.superUltCount < maxSuperUlts &&
          this.superUltLockout <= 0 &&
          allyCount > 1 &&
          (allyCount >= this.superUltThreshold || escalateByCount);

        this.enemyUltKind = isSuper ? 'super' : 'normal';
        this.enemyUltDef = getEnemyCannonDef(this.stage, isSuper, this.isDemon);
        this.enemyUltWindup = isSuper ? 2.4 : 2.0;
        this.enemyUltCharge = 0;
        sound.bossSpawn();
        this.spawnText(
          860,
          gy - 148,
          isSuper ? `💥 ${this.enemyUltDef.name}集氣！` : `${this.enemyUltDef.icon} ${this.enemyUltDef.name}集氣！`,
          this.enemyUltDef.color,
          isSuper ? 21 : 18
        );
      }
    } else if (this.enemyUltCharge > 0) {
      this.enemyUltCharge = Math.max(0, this.enemyUltCharge - dt * 0.45);
    }
  }

  executeEnemyFortressUltimate(kind = 'normal') {
    const isSuper = kind === 'super';
    const cannonDef = getEnemyCannonDef(this.stage, isSuper, this.isDemon);
    this.enemyUltKind = null;
    this.enemyUltWindup = 0;
    this.enemyUltDef = this.enemyCannonDef;
    if (!this.running || this.enemyBaseHp <= 0) return;

    const gy = this.renderer?.groundY || 320;
    const ay = this.renderer?.airY || 145;
    const canvasH = this.renderer?.height || 380;
    const beamCenterY = Math.round(canvasH * 0.48);
    const aliveAllies = this.allies.filter((a) => a.hp > 0);
    this.enemyUltCount += 1;

    // Non-blocking right-to-left banner cut-in (never pauses typing flow; respects cannonCutin setting)
    if (this.save?.settings?.cannonCutin !== false) {
      const cfg = getEnemyCannonCutinConfig(this.stage, isSuper && aliveAllies.length > 1, this.isDemon);
      this.enemyCannonCutin = {
        ...cfg,
        timer: cfg.duration,
      };
      sound.enemyCannonCutin(cfg.cannonId, isSuper && aliveAllies.length > 1);
    }

    if (isSuper && aliveAllies.length > 1) {
      this.superUltCount += 1;
      this.superUltLockout = Math.max(32, 42 - (this.stageTier - 2) * 3);
      sound.enemyCannon('super', true);
      this.triggerShake(20, 0.54);
      const superRatio = 0.88;
      this.beams.push({
        x1: 955,
        y1: beamCenterY,
        x2: -20,
        y2: beamCenterY,
        color: cannonDef.color,
        width: Math.round(canvasH * superRatio),
        heightRatio: superRatio,
        fullScreenBeam: true,
        centerY: beamCenterY,
        muzzleY: gy - 64,
        life: 0.96,
        maxLife: 0.96,
        kind: cannonDef.beamKind,
      });
      this.enemyCannonEffects.push({
        kind: 'super_annihilation',
        elapsed: 0,
        duration: 1.05,
        color: cannonDef.color,
        accentColor: cannonDef.accentColor,
      });
      this.spawnShockwave(720, gy - 56, '#d946ef', 175);
      this.spawnShockwave(480, gy - 56, '#f43f5e', 165);
      this.spawnShockwave(240, gy - 56, '#facc15', 140);
      for (const px of [800, 580, 360, 160]) {
        this.spawnExplosion(px, gy - 54, '#e879f9', 5);
        this.spawnExplosion(px, gy - 46, '#facc15', 4);
      }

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
      const squad = this.stage.counterPushSquad || [];
      squad.forEach((typeKey, idx) => {
        const mob = this.spawnEnemy(typeKey);
        if (mob) mob.x = 940 - idx * 20;
      });
      this.spawnText(480, 118, `${cannonDef.icon} ${cannonDef.title}`, '#f0abfc', 26);
      this.emitHud();
      return;
    }

    // Normal Enemy Fortress Cannon: 8 distinct stage-themed attack shapes & combat effects
    const normalDef = getEnemyCannonDef(this.stage, false, this.isDemon);
    sound.enemyCannon(normalDef.id, false);
    this.triggerShake(normalDef.id === 'gale' ? 12 : 16, 0.42);

    const conquestOrder = Math.max(1, Number(this.stage.conquestOrder) || 1);
    const conquestDotBase = 54 + Math.min(10, Math.floor((conquestOrder - 1) / 2)) * 4;
    const baseDmg = this.isDemon
      ? Math.round(370 + (this.stageTier - 1) * 42)
      : this.isConquest
        ? Math.round(420 + (conquestOrder - 1) * 12)
        : Math.round(65 + this.stageTier * 35);
    if (normalDef.id === 'lava') {
      // Stage 2 Canyon: Bull-jaw mouth fires massive molten fireball + top mortar lobs 3 volcanic meteors
      const landingXs = [740, 560, 380, 200];
      this.enemyCannonEffects.push({
        kind: 'lava_meteor',
        elapsed: 0,
        duration: 1.08,
        color: normalDef.color,
        accentColor: normalDef.accentColor,
        mouthY: gy - 58,
        meteors: landingXs.map((tx, idx) => ({
          fromMouth: idx === 0,
          startX: idx === 0 ? 948 : 962,
          startY: idx === 0 ? gy - 58 : gy - 124,
          targetX: tx,
          targetY: gy - 10,
          arcHeight: idx === 0 ? 32 : 175 + (idx % 2) * 30,
          delay: idx === 0 ? 0 : 0.08 + (idx - 1) * 0.1,
          flight: idx === 0 ? 0.42 : 0.38,
          size: idx === 0 ? 25 : idx % 2 === 0 ? 18 : 16,
        })),
      });
      const burnSec = normalDef.burnDuration || 4.0;
      const zoneSec = normalDef.fireZoneDuration || 4.0;
      const zoneDps = Math.max(
        6,
        Math.round((this.isDemon ? 54 + (this.stageTier - 1) * 6 : this.isConquest ? conquestDotBase : 10 + this.stageTier * 5) * (1 - this.ultDmgReduce))
      );
      const burnDps = Math.max(
        6,
        Math.round((this.isDemon ? 54 + (this.stageTier - 1) * 6 : this.isConquest ? conquestDotBase : 12 + this.stageTier * 5) * (1 - this.ultDmgReduce))
      );
      for (const zx of [740, 520, 300]) {
        pushCapped(this.enemyFireZones, {
          x: zx,
          radius: 105,
          dps: zoneDps,
          life: zoneSec,
          maxLife: zoneSec,
          tickTimer: 0.35,
        }, 6);
      }
      for (const px of landingXs) {
        this.spawnShockwave(px, gy - 18, '#f97316', 96);
        this.spawnExplosion(px, gy - 28, '#f97316', 6);
        this.spawnExplosion(px, gy - 44, '#fde047', 4);
      }
      for (const a of aliveAllies) {
        if (this.rollAllyCannonDodge(a)) continue;
        const rawHit = Math.max(Math.round(baseDmg * 0.85), Math.round(a.maxHp * (this.isDemon ? 0.28 : 0.17)));
        const hitDmg = Math.max(10, Math.round(rawHit * (1 - this.ultDmgReduce)));
        this.damageAlly(a, hitDmg);
        if (a.hp > 0) {
          a.burnTimer = Math.max(a.burnTimer || 0, burnSec);
          a.burnDps = Math.max(a.burnDps || 0, burnDps);
          a.burnTick = Math.min(a.burnTick || 0.5, 0.5);
        }
      }
    } else if (normalDef.id === 'storm') {
      // Stage 3 Skybridge: Eagle beak fires horizontal frost torrent + 3 jagged golden thunderbolts + flying diamond ice shards
      const bolts = [830, 660, 490, 320, 150];
      this.enemyCannonEffects.push({
        kind: 'sky_storm',
        elapsed: 0,
        duration: 1.05,
        color: normalDef.color,
        accentColor: normalDef.accentColor,
        mouthY: gy - 74,
        bolts,
      });
      const freezeSec = normalDef.freezeDuration || 2.0;
      const shockSec = normalDef.shockDuration || 3.6;
      for (const bx of bolts) {
        this.spawnShockwave(bx, gy - 18, '#38bdf8', 78);
        this.spawnExplosion(bx, gy - 42, '#fde047', 4);
        this.spawnExplosion(bx, ay, '#bae6fd', 4);
      }
      for (const a of aliveAllies) {
        if (this.rollAllyCannonDodge(a)) continue;
        const airMult = a.flying ? 1.25 : 1.0;
        const uncappedHit = Math.max(
          Math.round(baseDmg * 0.82 * airMult),
          Math.round(a.maxHp * (this.isDemon ? 0.26 : 0.15) * airMult)
        );
        const rawHit = Math.min(uncappedHit, Math.round(a.maxHp * (a.flying ? 0.58 : 0.46)));
        const hitDmg = Math.max(10, Math.round(rawHit * (1 - this.ultDmgReduce)));
        this.damageAlly(a, hitDmg);
        if (a.hp > 0) {
          a.freezeTimer = Math.max(a.freezeTimer || 0, freezeSec);
          a.shockTimer = Math.max(a.shockTimer || 0, shockSec);
          a.kbTimer = 0;
          a.kbVx = 0;
          a.kbZ = 0;
          a.kbRot = 0;
          if (a.flying) {
            this.spawnText(a.x, ay - 40, '⛈️ 對空雷擊！', '#fde047', 14);
          }
        }
      }
    } else if (normalDef.id === 'barrage') {
      // Stage 4 Port: Top triple battleship guns fire 3 fiery tracers + shark jaw launches 6 red-tip naval missiles
      const cap = normalDef.maxTargets || 4;
      const defBreakSec = normalDef.defBreakDuration || 3.2;
      const targets = [...aliveAllies].sort((a, b) => b.x - a.x).slice(0, cap);
      const missiles = [];
      for (let i = 0; i < 6; i++) {
        const tgt = targets.length > 0 ? targets[i % targets.length] : null;
        const tx = tgt ? tgt.x : 740 - i * 95;
        const ty = tgt ? (tgt.flying ? ay - 10 : gy - 32) : gy - 26;
        missiles.push({
          startX: 948,
          startY: gy - 46 - (i % 3) * 11,
          targetX: tx + (i % 2 === 0 ? -12 : 12),
          targetY: ty,
          peakY: Math.max(40, gy - 115 - (i % 3) * 32),
          delay: 0.04 + i * 0.075,
          flight: 0.42,
        });
      }
      this.enemyCannonEffects.push({
        kind: 'naval_missile',
        elapsed: 0,
        duration: 1.08,
        color: normalDef.color,
        accentColor: normalDef.accentColor,
        turretY: gy - 112,
        missiles,
      });
      for (const a of targets) {
        if (this.rollAllyCannonDodge(a)) continue;
        if (a.shieldHp > 0) {
          a.shieldHp = Math.floor(a.shieldHp * 0.5);
        }
        a.defBreakTimer = Math.max(a.defBreakTimer || 0, defBreakSec);
        const rawHit = Math.max(Math.round(baseDmg * 1.2), Math.round(a.maxHp * (this.isDemon ? 0.34 : 0.22)));
        const hitDmg = Math.max(14, Math.round(rawHit * (1 - this.ultDmgReduce)));
        this.damageAlly(a, hitDmg);
        const uy = a.flying ? ay - 12 : gy - 38;
        this.spawnExplosion(a.x, uy, '#fb923c', 7);
        this.spawnShockwave(a.x, uy, '#facc15', 66);
        if (a.hp > 0) {
          this.spawnText(a.x, uy - 34, '💔 破甲鎖定！', '#facc15', 14);
          if (a.kbTimer <= 0) {
            this.applyKnockback(a, 'ally', 0.55);
          }
        }
      }
    } else if (normalDef.id === 'void') {
      // Stage 5 Fortress: Central obsidian gravity singularity pulling formation inward + shield shred + def-break + rift dmg
      const frontAvg = aliveAllies.length > 0
        ? aliveAllies.reduce((sum, a) => sum + a.x, 0) / aliveAllies.length
        : 500;
      const centerX = Math.max(260, Math.min(720, Math.round(frontAvg)));
      const defBreakSec = normalDef.defBreakDuration || 3.0;
      this.enemyCannonEffects.push({
        kind: 'obsidian_rift',
        elapsed: 0,
        duration: 1.08,
        centerX,
        centerY: gy - 78,
        mouthY: gy - 68,
        color: normalDef.color,
        accentColor: normalDef.accentColor,
      });
      this.spawnShockwave(centerX, gy - 78, '#9333ea', 165);
      this.spawnShockwave(centerX, gy - 78, '#facc15', 115);
      this.spawnExplosion(centerX, gy - 78, '#c084fc', 10);
      for (const a of aliveAllies) {
        if (this.rollAllyCannonDodge(a)) continue;
        const delta = centerX - a.x;
        const pull = Math.max(-130, Math.min(130, delta * 0.44));
        a.x = Math.max(65, Math.min(860, a.x + pull));
        if (a.shieldHp > 0) {
          a.shieldHp = Math.floor(a.shieldHp * 0.6);
        }
        a.defBreakTimer = Math.max(a.defBreakTimer || 0, defBreakSec);
        const pctPart = Math.round(a.maxHp * (this.isDemon ? 0.12 : 0.1));
        const rawHit = Math.round(baseDmg * 0.85) + pctPart;
        const hitDmg = Math.max(14, Math.round(rawHit * (1 - this.ultDmgReduce)));
        this.damageAlly(a, hitDmg);
        if (a.hp > 0) {
          const uy = a.flying ? ay - 12 : gy - 38;
          this.spawnExplosion(a.x, uy, '#a855f7', 5);
        }
      }
    } else if (normalDef.id === 'yokai') {
      // Stage 6 Hyakki Shrine: Oni-mask jaws breathe surging crimson yokai fire torrent + golden thunderbolts + 6 swirling spirit lanterns
      const lanterns = [840, 700, 560, 420, 280, 140];
      this.enemyCannonEffects.push({
        kind: 'yokai_torii_storm',
        elapsed: 0,
        duration: 1.08,
        color: normalDef.color,
        accentColor: normalDef.accentColor,
        mouthY: gy - 64,
        lanterns,
      });
      const burnSec = normalDef.burnDuration || 3.5;
      const shockSec = normalDef.shockDuration || 2.4;
      const burnDps = Math.max(
        8,
        Math.round((this.isDemon ? 54 + (this.stageTier - 1) * 6 : this.isConquest ? conquestDotBase : 12 + this.stageTier * 5) * (1 - this.ultDmgReduce))
      );
      for (const px of lanterns) {
        this.spawnExplosion(px, gy - 46, '#dc2626', 5);
        this.spawnExplosion(px, gy - 54, '#facc15', 4);
        this.spawnShockwave(px, gy - 18, '#facc15', 86);
      }
      for (const a of aliveAllies) {
        if (this.rollAllyCannonDodge(a)) continue;
        const rawHit = Math.max(Math.round(baseDmg * 0.95), Math.round(a.maxHp * (this.isDemon ? 0.29 : 0.18)));
        const hitDmg = Math.max(12, Math.round(rawHit * (1 - this.ultDmgReduce)));
        this.damageAlly(a, hitDmg);
        if (a.hp > 0) {
          a.burnTimer = Math.max(a.burnTimer || 0, burnSec);
          a.burnDps = Math.max(a.burnDps || 0, burnDps);
          a.burnTick = Math.min(a.burnTick || 0.5, 0.5);
          a.shockTimer = Math.max(a.shockTimer || 0, shockSec);
        }
      }
    } else if (normalDef.id === 'shura') {
      // Stage 7 Sanctuary: 3 giant crimson-gold Shura thunder-inferno crescent waves + flying rock debris + 2 fire zones
      this.enemyCannonEffects.push({
        kind: 'shura_slash_wave',
        elapsed: 0,
        duration: 1.05,
        color: normalDef.color,
        accentColor: normalDef.accentColor,
        waves: [0, 0.16, 0.32],
      });
      const burnSec = normalDef.burnDuration || 4.0;
      const zoneSec = normalDef.fireZoneDuration || 3.6;
      const zoneDps = Math.max(8, Math.round((this.isConquest ? conquestDotBase : 12 + this.stageTier * 5) * (1 - this.ultDmgReduce)));
      const burnDps = Math.max(10, Math.round((this.isConquest ? conquestDotBase : 14 + this.stageTier * 5) * (1 - this.ultDmgReduce)));
      for (const zx of [680, 400]) {
        pushCapped(this.enemyFireZones, {
          x: zx,
          radius: 110,
          dps: zoneDps,
          life: zoneSec,
          maxLife: zoneSec,
          tickTimer: 0.35,
        }, 6);
      }
      this.spawnShockwave(640, gy - 54, '#ea580c', 135);
      this.spawnShockwave(340, gy - 54, '#fde047', 120);
      for (const a of aliveAllies) {
        if (this.rollAllyCannonDodge(a)) continue;
        const rawHit = Math.max(Math.round(baseDmg * 1.08), Math.round(a.maxHp * 0.22));
        const hitDmg = Math.max(14, Math.round(rawHit * (1 - this.ultDmgReduce)));
        this.damageAlly(a, hitDmg);
        if (a.hp > 0) {
          a.burnTimer = Math.max(a.burnTimer || 0, burnSec);
          a.burnDps = Math.max(a.burnDps || 0, burnDps);
          a.burnTick = Math.min(a.burnTick || 0.5, 0.5);
          if (a.kbTimer <= 0) this.applyKnockback(a, 'ally', 0.95);
        }
      }
    } else if (normalDef.id === 'omega') {
      // Stage 8 Volcano: Hybrid 6 red-tip shoulder missiles + mouth cyan plasma core + full-screen golden-cyan Overdrive Mega-Beam
      const enemyRatio = 0.82;
      this.beams.push({
        x1: 955,
        y1: beamCenterY,
        x2: -20,
        y2: beamCenterY,
        color: normalDef.color,
        width: Math.round(canvasH * enemyRatio),
        heightRatio: enemyRatio,
        fullScreenBeam: true,
        centerY: beamCenterY,
        muzzleY: gy - 66,
        life: 0.88,
        maxLife: 0.88,
        kind: normalDef.beamKind || 'enemy_omega_cannon',
      });
      const frontTargets = [...aliveAllies].sort((a, b) => b.x - a.x).slice(0, 4);
      const missiles = [];
      for (let i = 0; i < 6; i++) {
        const tgt = frontTargets[i % Math.max(1, frontTargets.length)] || null;
        missiles.push({
          startX: 954,
          startY: gy - 96 - (i % 2) * 14,
          targetX: tgt ? tgt.x + (i % 2 === 0 ? -12 : 12) : 760 - i * 105,
          targetY: tgt ? (tgt.flying ? ay - 10 : gy - 32) : gy - 26,
          peakY: Math.max(20, gy - 210 - (i % 3) * 26),
          delay: i * 0.065,
          flight: 0.38,
        });
      }
      this.enemyCannonEffects.push({
        kind: 'omega_overload',
        elapsed: 0,
        duration: 1.06,
        color: normalDef.color,
        accentColor: normalDef.accentColor,
        mouthY: gy - 66,
        missiles,
      });
      const defBreakSec = normalDef.defBreakDuration || 3.0;
      const shockSec = normalDef.shockDuration || 2.6;
      this.spawnShockwave(560, gy - 54, '#38bdf8', 155);
      this.spawnShockwave(280, gy - 54, '#facc15', 135);
      for (const a of aliveAllies) {
        if (this.rollAllyCannonDodge(a)) continue;
        if (a.shieldHp > 0) {
          a.shieldHp = Math.floor(a.shieldHp * 0.5);
        }
        const rawHit = Math.max(Math.round(baseDmg * 1.15), Math.round(a.maxHp * 0.24));
        const hitDmg = Math.max(16, Math.round(rawHit * (1 - this.ultDmgReduce)));
        this.damageAlly(a, hitDmg);
        if (a.hp > 0) {
          a.defBreakTimer = Math.max(a.defBreakTimer || 0, defBreakSec);
          a.shockTimer = Math.max(a.shockTimer || 0, shockSec);
          if (a.kbTimer <= 0) this.applyKnockback(a, 'ally', 0.72);
        }
      }
    } else if (normalDef.id === 'gravity') {
      // Stage 9 Stargate: Gravity Collapse pulls allies toward center, hits with massive cosmic beam, shocks & drains energy
      const enemyRatio = 0.82;
      this.beams.push({
        x1: 955,
        y1: beamCenterY,
        x2: -20,
        y2: beamCenterY,
        color: normalDef.color,
        width: Math.round(canvasH * enemyRatio),
        heightRatio: enemyRatio,
        fullScreenBeam: true,
        centerY: beamCenterY,
        muzzleY: gy - 66,
        life: 0.9,
        maxLife: 0.9,
        kind: normalDef.beamKind || 'enemy_gravity_cannon',
      });
      this.enemyCannonEffects.push({
        kind: 'gravity_collapse',
        elapsed: 0,
        duration: 1.05,
        color: normalDef.color,
        accentColor: normalDef.accentColor,
        centerX: 520,
        centerY: gy - 54,
      });
      this.spawnShockwave(520, gy - 54, '#4f46e5', 175);
      this.spawnShockwave(520, gy - 54, '#5ce1e6', 120);
      const shockSec = normalDef.shockDuration || 2.4;
      const drainAmt = normalDef.energyDrain || 25;
      this.energy = Math.max(0, this.energy - drainAmt);
      for (const a of aliveAllies) {
        if (this.rollAllyCannonDodge(a)) continue;
        const delta = 520 - a.x;
        const pull = Math.sign(delta) * Math.min(70, Math.abs(delta));
        a.x = Math.max(46, Math.min(910, a.x + pull));
        const rawHit = Math.max(Math.round(baseDmg * 1.18), Math.round(a.maxHp * 0.25));
        const hitDmg = Math.max(16, Math.round(rawHit * (1 - this.ultDmgReduce)));
        this.damageAlly(a, hitDmg);
        if (a.hp > 0) {
          a.shockTimer = Math.max(a.shockTimer || 0, shockSec);
          if (a.kbTimer <= 0) this.applyKnockback(a, 'ally', 0.65);
        }
      }
    } else {
      // Stage 1 Meadow (gale): Wolf mouth turbine wind-stream + 4 expanding emerald hurricane rings + flying leaves
      this.enemyCannonEffects.push({
        kind: 'gale_wave',
        elapsed: 0,
        duration: 1.05,
        color: normalDef.color,
        accentColor: normalDef.accentColor,
        mouthY: gy - 62,
        waves: [0, 0.14, 0.28, 0.42],
      });
      this.spawnShockwave(720, gy - 64, normalDef.color, 130);
      this.spawnShockwave(420, gy - 64, normalDef.accentColor, 130);
      for (const a of aliveAllies) {
        if (this.rollAllyCannonDodge(a)) continue;
        const rawHit = Math.max(Math.round(baseDmg * 0.72), Math.round(a.maxHp * (this.isDemon ? 0.22 : 0.12)));
        const hitDmg = Math.max(8, Math.round(rawHit * (1 - this.ultDmgReduce)));
        this.damageAlly(a, hitDmg);
        if (a.hp > 0) {
          this.applyKnockback(a, 'ally', 1.48);
        }
      }
    }
    this.spawnText(480, 122, `${normalDef.icon} ${normalDef.title}`, normalDef.color, 23);
    this.emitHud();
  }

  // ============================================================
  // Spawning & Main Simulation Loop
  // ============================================================
  spawnAlly(card) {
    const def = card.def;
    const eff = resolveEffectiveMechaStats(def, {
      level: card.lv,
      form: card.form,
      lvStep: 0.14,
      hpMult: this.allyHpMult,
      atkMult: this.atkMult,
      defMult: this.defMult,
      chipAtkMult: this.chipAtkMult,
    });
    const maxHp = eff.maxHp;
    const kbCount = def.kbCount || 2;

    // Inherent energy shield for humanoid Shield Mecha + Vitality 5-pt milestone shield for all mechas
    let startShield = 0;
    if (def.id === 'shield' && eff.form !== 'beast') {
      startShield += Math.round(maxHp * (card.evoStage >= 2 ? 0.6 : 0.3));
    }
    if (this.defM5) {
      startShield += Math.round(maxHp * 0.2);
    }

    const warpedSpawn = Boolean(this.allyWarpGate && this.allyWarpGate.timer > 0);
    const spawnX = warpedSpawn ? Math.min(this.allyWarpGate.x - 16, 560) : 52;
    const ally = {
      uid: this.uidCounter++,
      typeId: def.id,
      lv: card.lv || 1,
      form: eff.form,
      isBeast: eff.isBeast,
      track: eff.track,
      passiveId: eff.passiveId,
      scarStacks: 0,
      beastSoul: 0,
      beastFrenzyTimer: 0,
      linkHasteTimer: 0,
      aceResonanceTick: 2.5,
      x: spawnX,
      yJitter: (Math.random() - 0.5) * 14,
      hp: maxHp,
      maxHp,
      shieldHp: startShield,
      atk: eff.atk,
      def: eff.def,
      guardChance: eff.guardChance,
      range: def.range,
      speed: eff.speed,
      attackInterval: def.attackInterval,
      attackCd: 0.2,
      attackAnim: 0,
      hitFlash: 0,
      aoe: def.aoe,
      aoeRadius: def.aoeRadius || 60,
      antiAir: def.antiAir,
      flying: Boolean(def.flying),
      lastCannonDodged: false,
      slowEffect: def.slowEffect || 0,
      color: def.color,
      accent: def.accent,
      scale: def.scale,
      evoStage: card.evoStage,
      overdriveTimer: 0,
      survivedOnce: false,
      invulnTimer: 0,
      dashCd: def.id === 'saber' ? 0.45 : 0,
      diveCd: def.id === 'falcon' ? 1.5 : 0,
      diveAnim: 0,
      counterCd: 0,
      guardTextCd: 0,
      freezeTimer: 0,
      burnTimer: 0,
      burnDps: 0,
      burnTick: 0,
      burnFromCannon: false,
      reviveOnce: Boolean(def.reviveOnce),
      reviveDelay: def.reviveDelay || 3.0,
      reviveHpRatio: def.reviveHpRatio || 0.6,
      revived: false,
      reviving: false,
      reviveTimer: 0,
      reviveMaxTimer: 0,
      defBreakTimer: 0,
      shockTimer: 0,
      statusTextCd: 0,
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
    this.allies.push(ally);
    if (warpedSpawn) {
      const gyWarp = ally.flying ? (this.renderer?.airY || 145) : (this.renderer?.groundY || 320);
      this.spawnShockwave(spawnX, gyWarp - 32, '#5ce1e6', 58);
      this.spawnText(spawnX, gyWarp - 64, '🌌 折躍出擊！', '#5ce1e6', 15);
    }

    // Shield Conduit (b3b): grant energy shield to nearest 2 / 4 allies on summon
    const b3bRank = this.talentRank('b3b');
    if (b3bRank > 0) {
      const targetCount = b3bRank * 2;
      const nearby = this.allies
        .filter((other) => other.uid !== ally.uid && other.hp > 0)
        .sort((x, y) => Math.abs(x.x - ally.x) - Math.abs(y.x - ally.x))
        .slice(0, targetCount);
      for (const mate of nearby) {
        const add = Math.round(mate.maxHp * 0.2);
        mate.shieldHp = Math.min(mate.maxHp, (mate.shieldHp || 0) + add);
      }
    }

    return ally;
  }

  spawnEnemy(typeKey, scaleBoost = 1.0, isStageBoss = false) {
    const def = ENEMY_TYPES[typeKey] || ENEMY_TYPES.cube;
    const isEndless = this.trainingKind === 'endless';
    const w = this.endlessWave || 1;
    const endlessScale = isEndless
      ? 1 + (w - 1) * 0.22 + Math.pow(Math.max(0, w - 6), 1.52) * 0.16 + Math.pow(Math.max(0, w - 18), 1.75) * 0.28
      : 1.0;
    const stageScale = (this.stage.enemyStatScale || 1.0) * endlessScale;
    const frenzyBoost =
      !isStageBoss && !this.isTraining && this.stageTier >= 2 && this.time > 85
        ? 1 + Math.min(0.85, (this.time - 85) * 0.02)
        : 1;
    const hpScale = isStageBoss
      ? scaleBoost * (def.isBoss ? (isEndless ? stageScale : 1) : 2.6 * stageScale)
      : scaleBoost * stageScale;
    const demonAtkBoost = this.isDemon
      ? (isStageBoss ? 2.15 : 1.8)
      : this.isConquest
        ? (isStageBoss ? 2.05 : 1.75)
        : 1;
    const bossAtkCoef = isEndless ? 0.62 : (this.isDemon || this.isConquest ? 0.45 : 0.25);
    const atkScale = (isStageBoss
      ? (def.isBoss ? (1 + (stageScale - 1) * bossAtkCoef) : 1.4 * (1 + (stageScale - 1) * 0.65))
      : (1 + (stageScale - 1) * 0.78) * frenzyBoost) * demonAtkBoost;
    const maxHp = Math.round(def.hp * hpScale);
    const kbCount = isStageBoss ? Math.max(def.kbCount || 2, 3) : (def.kbCount || 2);

    this.enemySpawnSeq += 1;
    let demonAffix = null;
    let demonShieldHp = 0;
    if (this.isDemon) {
      const pool = this.stage.affixPool || ['flame', 'shield', 'shock'];
      if (isStageBoss) {
        demonAffix = pool[0] || 'shield';
      } else if ((def.weight || 1) >= 2 || this.enemySpawnSeq % 3 === 0) {
        demonAffix = pool[this.enemySpawnSeq % pool.length];
      }
      const hasDemonShield = demonAffix === 'shield' || isStageBoss;
      if (hasDemonShield) {
        demonShieldHp = Math.round(maxHp * (isStageBoss ? 0.35 : 0.42));
      }
    } else if (isEndless && w >= 10) {
      const pool = ['flame', 'shield', 'shock'];
      const affixMod = w >= 20 ? 2 : 4;
      if (isStageBoss || ((def.weight || 1) >= 2 && this.enemySpawnSeq % affixMod === 0)) {
        demonAffix = pool[this.enemySpawnSeq % pool.length];
      }
      if (isStageBoss) {
        demonShieldHp = Math.round(maxHp * (w >= 20 ? 0.35 : 0.25));
      } else if (demonAffix === 'shield') {
        demonShieldHp = Math.round(maxHp * 0.32);
      }
    }
    let shieldStyle = 'demon';
    if (this.conquestAffix === 'heavy_phalanx' && demonShieldHp <= 0 && (isStageBoss || (def.weight || 1) >= 2 || def.armored)) {
      demonShieldHp = Math.round(maxHp * (CONQUEST_AFFIXES.heavy_phalanx.shieldRatio || 0.24));
      shieldStyle = 'phalanx';
    }
    const isFlame = demonAffix === 'flame';
    const conquestSpeedMult = this.conquestAffix === 'swift_ambush' ? (CONQUEST_AFFIXES.swift_ambush.speedMult || 1.16) : 1;
    const endlessSpeedMult = isEndless && w > 10 ? 1 + Math.min(0.45, (w - 10) * 0.018) : 1;
    const endlessAtkIntMult = isEndless && w > 10 ? Math.max(0.65, 1 - (w - 10) * 0.014) : 1;

    const fromSkyPortal = Boolean(def.flying && !isStageBoss && this.skyPortal && this.skyPortal.state !== 'disabled');
    const spawnX = fromSkyPortal ? this.skyPortal.x - 10 : 940;
    const e = {
      uid: this.uidCounter++,
      typeId: def.id,
      x: spawnX,
      spawnedFromSkyPortal: fromSkyPortal,
      yJitter: (Math.random() - 0.5) * 14,
      hp: maxHp,
      maxHp,
      demonShieldHp,
      demonShieldMaxHp: demonShieldHp,
      shieldStyle,
      demonAffix,
      shockCharge: 0,
      isDemonEnemy: this.isDemon || (isEndless && w >= 10 && (Boolean(demonAffix) || isStageBoss)),
      enraged: false,
      atk: Math.round(def.atk * atkScale),
      range: def.range,
      speed: Math.round(def.speed * (frenzyBoost > 1.1 ? 1.16 : 1) * (isFlame ? 1.22 : 1) * conquestSpeedMult * endlessSpeedMult),
      attackInterval: Number((def.attackInterval * (isFlame ? 0.82 : 1) * endlessAtkIntMult).toFixed(2)),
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
      scale: def.scale * (isStageBoss && !def.isBoss ? 1.24 : 1) * (this.isDemon && isStageBoss ? 1.08 : 1),
      isBoss: def.isBoss || isStageBoss,
      freezeTimer: 0,
      wasFrozen: false,
      ccImmuneTimer: 0,
      immuneFreeze: Boolean(def.immuneFreeze),
      immuneBurn: Boolean(def.immuneBurn),
      immuneSlow: Boolean(def.immuneSlow),
      immuneKnockback: Boolean(def.immuneKnockback),
      immuneTextCd: 0,
      lastCannonDodged: false,
      burnTimer: 0,
      burnDps: 0,
      burnTick: 0,
      burnFromCannon: false,
      reviveOnce: Boolean(def.reviveOnce),
      reviveDelay: def.reviveDelay || 3.0,
      reviveHpRatio: def.reviveHpRatio || 0.6,
      revived: false,
      reviving: false,
      reviveTimer: 0,
      reviveMaxTimer: 0,
      defBreakTimer: 0,
      shockTimer: 0,
      statusTextCd: 0,
      slowTimer: 0,
      markedTimer: 0,
      armorBreakTimer: 0,
      wildPressureTimer: 0,
      armorPierce: def.armorPierce || 0,
      isYokai: Boolean(def.isYokai),
      isWordArena: Boolean(def.isWordArena),
      isCosmic: Boolean(def.isCosmic),
      isGattai: Boolean(def.isGattai),
      splitCount: def.splitCount || 0,
      isSplitChild: false,
      shieldLinkInterval: def.shieldLinkInterval || 0,
      shieldLinkRange: def.shieldLinkRange || 320,
      shieldLinkRatio: def.shieldLinkRatio || 0.22,
      shieldLinkHasteSec: def.shieldLinkHasteSec || 0,
      shieldLinkCd: def.shieldLinkInterval ? 2.2 : 0,
      cosmicHasteTimer: 0,
      pullCooldown: def.pullCooldown || 0,
      pullRange: def.pullRange || 340,
      pullDist: def.pullDist || 85,
      pullCd: def.pullCooldown ? 2.5 : 0,
      mirrorCycle: def.mirrorCycle || 0,
      mirrorDuration: def.mirrorDuration || 2.6,
      mirrorTimer: def.mirrorCycle ? def.mirrorCycle * 0.6 : 0,
      mirrorActive: false,
      energyDrain: def.energyDrain || 0,
      energyDrainCap: def.energyDrainCap || 90,
      stolenEnergy: 0,
      snipeAimDuration: def.snipeAimDuration || 0,
      snipeAiming: false,
      snipeTimer: 0,
      snipeTargetUid: null,
      selfDestruct: Boolean(def.selfDestruct),
      selfDestructed: false,
      backfireRadius: def.backfireRadius || 0,
      orbitalSatellites: def.orbitalSatellites || 0,
      satellitesPhase2Spawned: false,
      pctHpDmg: def.pctHpDmg || 0,
      burnDuration: def.burnDuration || 0,
      inflictBurnDps: def.burnDps || 0,
      defBreakDuration: def.defBreakDuration || 0,
      freezeDuration: def.freezeDuration || 0,
      chainRowMax: def.chainRowMax || 0,
      chainRowSpan: def.chainRowSpan || 0,
      shockDuration: def.shockDuration || 0,
      blinkStepPx: def.blinkStepPx || 0,
      blinkCooldown: def.blinkCooldown || 0,
      blinkCd: def.blinkStepPx ? 0.65 : 0,
      possessCastDuration: def.possessCastDuration || 0,
      possessRange: def.possessRange || 0,
      possessCooldown: def.possessCooldown || 2.0,
      possessCd: def.possessCastDuration ? 0.8 : 0,
      possessing: false,
      possessTargetUid: null,
      possessTimer: 0,
      isPossessedMecha: false,
      possessedMechaId: null,
      possessedEvoStage: 0,
      possessedForm: null,
      facing: -1,
      gattaiGroup: def.gattaiGroup || null,
      merging: false,
      mergeAnimId: null,
      charging: false,
      chargeTimer: this.isDemon ? 4.8 : 5.5,
      chargeDuration: this.isDemon ? 7.8 : 8.5,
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
    if (fromSkyPortal && this.skyPortal) {
      this.skyPortal.pulse = 1.0;
      this.spawnShockwave(this.skyPortal.x, this.skyPortal.y, '#a855f7', 58);
    }
    if (e.orbitalSatellites > 0) {
      this.spawnBossSatellites(e);
    }
    this.syncTargetPrompts();
    return e;
  }

  recordAfterimages(ally, destX) {
    const startX = ally.x;
    const visScale = this.getAllyVisualScale(ally);
    for (let i = 0; i < 3; i++) {
      const t = i / 3;
      pushCapped(this.afterimages, {
        side: 'ally',
        typeId: ally.typeId,
        evoStage: ally.evoStage || 0,
        form: ally.form || null,
        flying: Boolean(ally.flying),
        x: startX + (destX - startX) * t,
        yJitter: ally.yJitter || 0,
        scale: visScale,
        color: ally.accent || '#67e8f9',
        life: 0.24 - i * 0.04,
        maxLife: 0.24,
      }, MAX_AFTERIMAGES);
    }
  }

  recordEnemyAfterimages(enemy, destX) {
    const startX = enemy.x;
    for (let i = 0; i < 3; i++) {
      const t = i / 3;
      this.afterimages.push({
        side: 'enemy',
        typeId: enemy.typeId,
        flying: Boolean(enemy.flying),
        x: startX + (destX - startX) * t,
        yJitter: enemy.yJitter || 0,
        scale: enemy.scale || 1,
        color: enemy.accent || '#fbbf24',
        life: 0.26 - i * 0.04,
        maxLife: 0.26,
      });
    }
  }

  checkYokaiGattai() {
    if (this.gattaiAnims.length > 0) return;
    const recipe = YOKAI_GATTAI_RECIPE;
    if (!recipe || !Array.isArray(recipe.members) || recipe.members.length < 2) return;
    const picked = [];
    for (const typeId of recipe.members) {
      const cand = this.enemies.find(
        (e) => e.hp > 0 && !e.merging && !e.isBoss && e.typeId === typeId && e.x <= 940
      );
      if (!cand) return;
      picked.push(cand);
    }
    const gy = this.renderer?.groundY || 320;
    const ay = this.renderer?.airY || 145;
    const animId = this.uidCounter++;
    const avgX = Math.max(180, Math.min(880, Math.round(picked.reduce((s, e) => s + e.x, 0) / picked.length)));
    const targetY = gy - 44;
    const startPositions = {};
    for (const m of picked) {
      m.merging = true;
      m.mergeAnimId = animId;
      m.kbTimer = 0;
      m.kbZ = 0;
      m.kbRot = 0;
      startPositions[m.uid] = {
        x: m.x,
        y: (m.flying ? ay : gy) - 36,
      };
    }
    this.gattaiAnims.push({
      id: animId,
      recipe,
      memberUids: picked.map((m) => m.uid),
      startPositions,
      targetX: avgX,
      targetY,
      elapsed: 0,
      duration: recipe.duration || 1.15,
    });
    sound.bossSpawn();
    this.spawnShockwave(avgX, targetY, '#d4af37', 95);
    this.spawnText(avgX, targetY - 62, '✨ 百鬼合體！', '#d4af37', 20);
  }

  updateYokaiGattai(dt) {
    if (this.gattaiAnims.length === 0) return;
    const remaining = [];
    const gy = this.renderer?.groundY || 320;
    for (const anim of this.gattaiAnims) {
      const liveMembers = anim.memberUids
        .map((uid) => this.enemies.find((e) => e.uid === uid && e.hp > 0))
        .filter(Boolean);

      // Interrupt mechanic: if player types fast and eliminates any member during fusion, cancel cleanly!
      if (liveMembers.length < anim.memberUids.length) {
        for (const m of liveMembers) {
          m.merging = false;
          m.mergeAnimId = null;
        }
        this.spawnShockwave(anim.targetX, anim.targetY, '#38bdf8', 75);
        this.spawnText(anim.targetX, anim.targetY - 56, '💥 合體打斷！', '#38bdf8', 18);
        continue;
      }

      anim.elapsed += dt;
      const p = Math.min(1, anim.elapsed / anim.duration);
      const ease = p * p * (3 - 2 * p);
      for (const m of liveMembers) {
        const sp = anim.startPositions[m.uid];
        if (sp) {
          m.x = sp.x + (anim.targetX - sp.x) * ease;
        }
      }

      if (anim.elapsed >= anim.duration) {
        const sumHp = liveMembers.reduce((s, m) => s + m.hp, 0);
        const memberSet = new Set(anim.memberUids);
        // Clear locked target if pointing to a consumed member
        if (this.lockedTarget?.kind === 'enemy' && memberSet.has(this.lockedTarget.uid)) {
          this.lockedTarget = null;
        }
        this.enemies = this.enemies.filter((e) => !memberSet.has(e.uid));
        const gattai = this.spawnEnemy(anim.recipe.resultType || 'yokai_gattai', 1.0, false);
        if (gattai) {
          const stageScale = this.stage.enemyStatScale || 1.0;
          const boostedHp = Math.max(
            Math.round((anim.recipe.minHp || 1050) * stageScale),
            Math.round(sumHp * (anim.recipe.hpMult || 1.45))
          );
          gattai.x = anim.targetX;
          gattai.hp = boostedHp;
          gattai.maxHp = boostedHp;
          gattai.nextKbHp = boostedHp * ((gattai.kbCount - 1) / gattai.kbCount);
          gattai.mergedFrom = [...anim.recipe.members];
        }
        sound.explosion();
        this.triggerShake(13, 0.34);
        this.spawnShockwave(anim.targetX, gy - 48, '#d4af37', 145);
        this.spawnShockwave(anim.targetX, gy - 48, '#4a1c40', 96);
        this.spawnExplosion(anim.targetX, gy - 44, '#d4af37', 18);
        this.spawnText(anim.targetX, gy - 118, '👺 百鬼合體大將！', '#fde047', 22);
        this.syncTargetPrompts();
      } else {
        remaining.push(anim);
      }
    }
    this.gattaiAnims = remaining;
  }

  // ============================================================
  // Special Yokai Skill: 3-Second Possession Chant & Mecha Takeover
  // ============================================================
  findPossessTarget(caster) {
    if (!caster || caster.hp <= 0) return null;
    const range = caster.possessRange || 255;
    const alreadyTargeted = new Set(
      this.enemies
        .filter((other) => other.hp > 0 && other.uid !== caster.uid && other.possessing && other.possessTargetUid)
        .map((other) => other.possessTargetUid)
    );
    const candidates = this.allies.filter((a) => {
      if (a.hp <= 0 || a.kbTimer > 0 || a.isCombiner || a.merging) return false;
      if (alreadyTargeted.has(a.uid)) return false;
      const dist = caster.x - a.x;
      return dist >= -40 && dist <= range;
    });
    if (candidates.length === 0) return null;
    // Prefer healthy frontline allies closest to caster so chants aren't wasted on 1-HP units
    candidates.sort((a, b) => {
      const aHealthy = a.hp > a.maxHp * 0.12 ? 1 : 0;
      const bHealthy = b.hp > b.maxHp * 0.12 ? 1 : 0;
      if (bHealthy !== aHealthy) return bHealthy - aHealthy;
      return Math.abs(caster.x - a.x) - Math.abs(caster.x - b.x);
    });
    return candidates[0];
  }

  interruptPossession(e, reasonText = '💥 念咒打斷！') {
    if (!e || !e.possessing) return false;
    e.possessing = false;
    e.possessTargetUid = null;
    e.possessTimer = 0;
    e.possessCd = e.possessCooldown || 2.0;
    const gy = this.renderer?.groundY || 320;
    const ay = this.renderer?.airY || 145;
    const ey = (e.flying ? ay : gy) - 34;
    sound.possessInterrupt();
    this.spawnShockwave(e.x, ey, '#38bdf8', 62);
    this.spawnExplosion(e.x, ey, '#c06cff', 7);
    if (reasonText) {
      this.spawnText(e.x, ey - 46, reasonText, '#38bdf8', 17);
    }
    this.syncTargetPrompts();
    return true;
  }

  completePossession(caster, ally) {
    if (!caster || !ally || ally.hp <= 0) return null;
    const gy = this.renderer?.groundY || 320;
    const ay = this.renderer?.airY || 145;
    const casterY = (caster.flying ? ay : gy) - 34;
    const allyY = (ally.flying ? ay : gy) - 36;

    // 1. Spirit merges into the mecha and disappears cleanly (no kill reward)
    caster.possessing = false;
    caster.possessTargetUid = null;
    caster.possessTimer = 0;
    caster.consumedByPossession = true;
    caster.hp = 0;
    if (this.lockedTarget?.kind === 'enemy' && this.lockedTarget.uid === caster.uid) {
      this.lockedTarget = null;
    }

    // 2. Remove hijacked ally from player's roster
    ally.hp = 0;
    ally.possessedAway = true;

    // 3. Create reversed enemy mecha facing left (-1) with balanced combat stats
    const maxHp = Math.min(
      Math.round(caster.maxHp * 2.4),
      Math.max(120, Math.round(ally.maxHp * 0.85))
    );
    const curHp = Math.min(maxHp, Math.max(Math.round(maxHp * 0.65), Math.round(ally.hp * 0.85)));
    const atk = Math.min(
      Math.round(caster.atk * 1.9),
      Math.max(caster.atk, Math.round(ally.atk * 0.72))
    );
    const speed = Math.max(42, Math.min(95, Math.round((ally.speed || 58) * 0.9)));
    const range = Math.min(230, ally.range || 48);
    const attackInterval = Math.max(0.95, Number(((ally.attackInterval || 1.2) * 1.15).toFixed(2)));
    const kbCount = 2;

    const possessed = {
      uid: this.uidCounter++,
      typeId: 'possessed_mecha',
      isPossessedMecha: true,
      possessedMechaId: ally.typeId,
      possessedEvoStage: ally.evoStage || 0,
      possessedForm: ally.form || null,
      facing: -1,
      x: ally.x,
      yJitter: ally.yJitter || 0,
      hp: curHp,
      maxHp,
      demonShieldHp: 0,
      demonShieldMaxHp: 0,
      demonAffix: null,
      shockCharge: 0,
      isDemonEnemy: Boolean(caster.isDemonEnemy),
      enraged: false,
      atk,
      range,
      speed,
      attackInterval,
      attackCd: 0.55,
      attackAnim: 0,
      hitFlash: 0.14,
      aoe: Boolean(ally.aoe),
      aoeRadius: ally.aoeRadius || 60,
      flying: Boolean(ally.flying),
      armored: ally.typeId === 'shield' || ally.typeId === 'ace',
      weight: ally.typeId === 'ace' ? 3 : 2,
      reward: Math.max(caster.reward || 68, 72),
      color: '#2e296e',
      accent: '#c06cff',
      scale: ally.scale || 1,
      isBoss: false,
      freezeTimer: 0,
      burnTimer: 0,
      burnDps: 0,
      burnTick: 0,
      defBreakTimer: 0,
      shockTimer: 0,
      statusTextCd: 0,
      slowTimer: 0,
      markedTimer: 0,
      armorBreakTimer: 0,
      wildPressureTimer: 0,
      armorPierce: 0,
      isYokai: false,
      isGattai: false,
      pctHpDmg: 0,
      burnDuration: 0,
      inflictBurnDps: 0,
      defBreakDuration: 0,
      freezeDuration: 0,
      chainRowMax: 0,
      chainRowSpan: 0,
      shockDuration: 0,
      blinkStepPx: 0,
      blinkCooldown: 0,
      blinkCd: 0,
      possessCastDuration: 0,
      possessRange: 0,
      possessCooldown: 0,
      possessCd: 0,
      possessing: false,
      possessTargetUid: null,
      possessTimer: 0,
      gattaiGroup: null,
      merging: false,
      mergeAnimId: null,
      charging: false,
      chargeTimer: 0,
      chargeDuration: 0,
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

    this.enemies.push(possessed);
    this.beams.push({
      x1: caster.x,
      y1: casterY,
      x2: ally.x,
      y2: allyY,
      color: '#c06cff',
      width: 11,
      life: 0.34,
      maxLife: 0.34,
    });
    sound.possessSuccess();
    this.triggerShake(10, 0.28);
    this.spawnShockwave(ally.x, allyY, '#c06cff', 96);
    this.spawnShockwave(ally.x, allyY, '#fde047', 58);
    this.spawnExplosion(ally.x, allyY, '#c06cff', 16);
    this.spawnText(ally.x, allyY - 56, '👻 機甲被附身！', '#e9d5ff', 20);
    this.syncTargetPrompts();
    return possessed;
  }

  applyYokaiDebuffs(ally, source, gy, ay) {
    if (!ally || ally.hp <= 0 || !source) return;
    const uy = ally.flying ? ay - 12 : gy - 42;
    const stageScale = this.stage.enemyStatScale || 1.0;

    // 1. Percentage Max-HP Damage (%數傷害): direct piercing HP loss (no double guard/reflect/passive trigger!)
    if ((source.pctHpDmg || 0) > 0 && ally.hp > 0) {
      const pctRaw = Math.max(6, Math.round(ally.maxHp * source.pctHpDmg));
      const res = this.damageAlly(ally, pctRaw, null, 0.5, { ignoreDefense: true });
      if (res && res.hpDmg > 0) {
        const pctLabel = Math.round(source.pctHpDmg * 100);
        this.spawnText(ally.x, uy - 24, `💢 -${pctLabel}%`, '#e879f9', 15);
      }
      if (ally.hp <= 0) return;
    }

    // 2. Burn Ignition (燃燒 + 燃燒特效)
    if ((source.burnDuration || 0) > 0 && ally.hp > 0) {
      const baseDps = source.inflictBurnDps || source.burnDps || 14;
      const scaledDps = Math.max(8, Math.round(baseDps * (1 + (stageScale - 1) * 0.45)));
      ally.burnTimer = Math.max(ally.burnTimer || 0, source.burnDuration);
      ally.burnDps = Math.max(ally.burnDps || 0, scaledDps);
      ally.burnTick = Math.min(ally.burnTick || 0.5, 0.5);
      this.spawnExplosion(ally.x, uy, '#f25c19', 6);
      if ((ally.statusTextCd || 0) <= 0) {
        ally.statusTextCd = 0.9;
        this.spawnText(ally.x, uy - 34, '🔥 燃燒！', '#fb923c', 14);
      }
    }

    // 3. Temporary Defense Disable (暫時防禦失效)
    if ((source.defBreakDuration || 0) > 0 && ally.hp > 0) {
      ally.defBreakTimer = Math.max(ally.defBreakTimer || 0, source.defBreakDuration);
      this.spawnShockwave(ally.x, uy, '#ff5ca8', 42);
      if ((ally.statusTextCd || 0) <= 0) {
        ally.statusTextCd = 0.9;
        this.spawnText(ally.x, uy - 38, '💔 防禦失效', '#f472b6', 14);
      }
    }

    // 4. Freeze (冰凍)
    if ((source.freezeDuration || 0) > 0 && ally.hp > 0) {
      ally.freezeTimer = Math.max(ally.freezeTimer || 0, source.freezeDuration);
      ally.kbTimer = 0;
      ally.kbVx = 0;
      ally.kbZ = 0;
      ally.kbRot = 0;
      this.spawnExplosion(ally.x, uy, '#7cd4fd', 7);
      if ((ally.statusTextCd || 0) <= 0) {
        ally.statusTextCd = 0.9;
        this.spawnText(ally.x, uy - 34, '❄️ 冰凍！', '#7cd4fd', 15);
      }
    }

    // 5. Row Lightning Shock (感電減速)
    if ((source.shockDuration || 0) > 0 && ally.hp > 0) {
      ally.shockTimer = Math.max(ally.shockTimer || 0, source.shockDuration);
    }
  }

  findBacklineEnemy(fromX, maxRange = 360) {
    let best = null;
    let bestPrio = 0;
    let bestX = -Infinity;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.hp <= 0 || e.flying || e.kbTimer > 0) continue;
      const dx = e.x - fromX;
      if (dx <= 45 || dx > maxRange) continue;
      const prio = e.typeId === 'artillery' ? 3 : e.isBoss ? 2 : 1;
      if (prio > bestPrio || (prio === bestPrio && e.x > bestX)) {
        best = e;
        bestPrio = prio;
        bestX = e.x;
      }
    }
    return best;
  }

  getAceAuraMult(ally) {
    for (const other of this.allies) {
      if (other.hp <= 0 || other.typeId !== 'ace') continue;
      if (other.evoStage >= 1 || Math.abs(other.x - ally.x) <= 240) {
        return 1.18;
      }
    }
    return 1.0;
  }

  _refreshFrameAllyCache() {
    let aliveCount = 0;
    let hasAceResonance = false;
    for (let i = 0; i < this.allies.length; i++) {
      const a = this.allies[i];
      if (a.hp <= 0) continue;
      aliveCount += 1;
      if (!hasAceResonance && a.passiveId === 'sovereign_resonance' && (a.lv || 1) >= FORM_UNLOCK_LEVEL) {
        hasAceResonance = true;
      }
    }
    this._aliveAllyCount = aliveCount;
    this._hasAceResonance = hasAceResonance;
    this._frameCacheValid = true;
  }

  stepAllies(dt, reactorActive, gy, ay) {
    const a1Rank = this.talentRank('a1');
    const redBonus = a1Rank === 0 ? 1.2 : a1Rank === 1 ? 1.25 : a1Rank === 2 ? 1.32 : 1.4;
    const aspdMult =
      this.spdAspdMult *
      (this.redOverdriveTimer > 0 ? redBonus : 1.0) *
      (this.feverTimer > 0 ? 1.25 : 1.0) *
      (this.cannonFrenzyTimer > 0 ? 1.35 : 1.0);
    const allyPowerMult = reactorActive ? 1.0 : 0.2;

    for (const a of this.allies) {
      if (a.merging) continue;
      if (a.attackAnim > 0) a.attackAnim = Math.max(0, a.attackAnim - dt * 2.85);
      decTimers(a, ALLY_TIMER_KEYS, dt);
      if (a.dashCd > 0) a.dashCd = Math.max(0, a.dashCd - dt * allyPowerMult);
      if (a.clawCounterCd > 0) a.clawCounterCd = Math.max(0, a.clawCounterCd - dt * allyPowerMult);

      // Pure Humanoid Ace (Lv.2+): Sovereign Resonance heals nearby beast allies (3%) & hybrid combiners (1.5%) every 3s
      if (reactorActive && a.passiveId === 'sovereign_resonance' && (a.lv || 1) >= FORM_UNLOCK_LEVEL) {
        a.aceResonanceTick = (a.aceResonanceTick || 3) - dt;
        if (a.aceResonanceTick <= 0) {
          a.aceResonanceTick = 3.0;
          for (const mate of this.allies) {
            if (mate.hp > 0 && mate.hp < mate.maxHp && Math.abs(mate.x - a.x) <= 260) {
              if (mate.isBeast) {
                const heal = Math.max(3, Math.round(mate.maxHp * 0.03));
                mate.hp = Math.min(mate.maxHp, mate.hp + heal);
              } else if (mate.form === 'hybrid' || mate.fusionClass === 'beast_human') {
                const heal = Math.max(2, Math.round(mate.maxHp * 0.015));
                mate.hp = Math.min(mate.maxHp, mate.hp + heal);
              }
            }
          }
        }
      }
      if (a.burnTimer > 0 && a.hp > 0) {
        a.burnTimer = Math.max(0, a.burnTimer - dt);
        a.burnTick = (a.burnTick || 0.5) - dt;
        if (a.burnTick <= 0) {
          a.burnTick = 0.5;
          const trueBurnDmg = Math.max(2, Math.round((a.burnDps || 10) * 0.5 * ENEMY_BURN_TRUE_SCALE));
          this.damageAlly(a, trueBurnDmg, null, 1, { ignoreDefense: true });
          this.spawnExplosion(a.x, unitY(a, gy, ay, 34, 12), '#f25c19', 3);
          if (a.hp <= 0) continue;
        }
      }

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

      if (a.freezeTimer > 0) {
        a.freezeTimer = Math.max(0, a.freezeTimer - dt);
        continue;
      }

      const windAllyAspd = this.windState && this.windState.dir === 1 && a.flying ? 1.22 : 1.0;
      const windAllyMove = !this.windState
        ? 1.0
        : this.windState.dir === 1
          ? (a.flying ? 1.25 : 1.2)
          : this.windState.dir === -1
            ? (a.flying ? 1.0 : 0.76)
            : 1.0;
      const frenzyAspd = reactorActive && a.beastFrenzyTimer > 0
        ? (a.isCombiner ? 1.2 : 1.25)
        : 1.0;
      const linkAspd = reactorActive && a.linkHasteTimer > 0 ? 1.18 : 1.0;
      const rallyAspd = reactorActive && a.dragoonRallyTimer > 0 ? 1.12 : 1.0;
      const linkMove = reactorActive && a.linkHasteTimer > 0 && a.fusionClass === 'beast_human' ? 1.15 : 1.0;
      const unitAspdMult =
        aspdMult *
        windAllyAspd *
        this.getGravityAspdMult(a, 'ally') *
        frenzyAspd *
        linkAspd *
        rallyAspd *
        (a.shockTimer > 0 ? 0.55 : 1.0);
      const shockMoveMult = (a.shockTimer > 0 ? 0.7 : 1.0) * windAllyMove * this.getGravityMoveMult(a, 'ally') * linkMove;
      if (a.attackCd > 0) a.attackCd -= dt * unitAspdMult * allyPowerMult;
      if (a.diveCd > 0) a.diveCd = Math.max(0, a.diveCd - dt * allyPowerMult);
      if (a.diveAnim > 0) a.diveAnim = Math.max(0, a.diveAnim - dt * 2.8);
      if (a.isCombiner && a.signatureCd > 0) {
        a.signatureCd = Math.max(0, a.signatureCd - dt * allyPowerMult);
      }

      // Rexarmor (轟雷暴龍神) close-range auto Rex Steel Claw counter (<=82px, CD 3.2s, gated by typing reactor!)
      if (reactorActive && a.typeId === 'combine_rexarmor' && (a.clawCounterCd || 0) <= 0) {
        const closeEnemy = this.enemies.find(
          (e) => e.hp > 0 && !e.flying && Math.abs(e.x - a.x) <= 82
        );
        if (closeEnemy) {
          a.clawCounterCd = 3.2;
          a.attackAnim = 1;
          const auraMult = this.getAceAuraMult(a);
          const clawDmg = Math.max(1, Math.round(a.atk * auraMult * 0.72));
          sound.slash();
          this.spawnShockwave(a.x + 28, gy - 44, '#e85d04', 86);
          pushCapped(this.slashes, {
            kind: 'demon_claw',
            x: a.x + 42,
            y: gy - 44,
            dir: 1,
            radius: 52,
            color: '#a8e024',
            accent: '#e85d04',
            life: 0.24,
            maxLife: 0.24,
          }, MAX_SLASHES);
          for (const e of this.enemies) {
            if (e.hp > 0 && !e.flying && Math.abs(e.x - a.x) <= 88) {
              this.applyKnockback(e, 'enemy', 0.85);
              this.damageEnemy(e, clawDmg, '#a8e024', true, false, false, false, true);
            }
          }
          if ((a.statusTextCd || 0) <= 0) {
            a.statusTextCd = 1.2;
            this.spawnText(a.x, gy - 96, '🦖 暴龍鋼爪！', '#a8e024', 15);
          }
        }
      }

      // Allied Combiner periodic signature burst (gated by active typing reactor!)
      if (reactorActive && a.isCombiner && a.signatureCd <= 0) {
        const sigRange = a.typeId === 'combine_dragoon'
          ? Math.max(a.range + 150, 220)
          : a.typeId === 'combine_jadewyvern'
            ? Math.max(a.range + 120, 380)
            : Math.max(a.range + 90, 240);
        const sigAntiAir = a.antiAir || a.typeId === 'combine_aegisblade';
        const sigTarget = this.findNearestEnemy(a.x, sigRange, sigAntiAir, false);
        if (sigTarget) {
          a.signatureCd = a.signatureBaseCd || a.combinerDef?.signatureCd || 5.6;
          a.attackAnim = 1;
          this.triggerCombinerSignature(a, sigTarget);
        }
      }

      // Saber Signature Form: Blink-Dash past frontline straight to backline artillery / boss!
      if (reactorActive && a.typeId === 'saber' && a.dashCd <= 0) {
        const backTarget = this.findBacklineEnemy(a.x, 360);
        if (backTarget && backTarget.x - a.x > 72) {
          const destX = Math.max(60, Math.min(925, backTarget.x - 30));
          this.recordAfterimages(a, destX);
          a.x = destX;
          a.dashCd = 4.5;
          a.attackCd = a.attackInterval * 0.8;
          a.attackAnim = 1;
          if (a.evoStage >= 1) a.invulnTimer = Math.max(a.invulnTimer, 0.75);
          sound.slash();
          const dashDmg = Math.round(a.atk * this.getAceAuraMult(a) * 1.35);
          pushCapped(this.slashes, { x: backTarget.x - 6, y: gy - 36, dir: 1, radius: 46, color: '#67e8f9', accent: '#ef4444', life: 0.22, maxLife: 0.22 }, MAX_SLASHES);
          this.enemies.forEach((e) => {
            if (e.hp > 0 && !e.flying && Math.abs(e.x - backTarget.x) <= 68) {
              this.damageEnemy(e, dashDmg, '#67e8f9', false);
              if (e.hp <= 0 && a.evoStage >= 2) {
                a.dashCd = Math.min(a.dashCd, 0.6);
              }
            }
          });
          // Pure Humanoid Saber (Lv.2+): Assault Link grants nearby allies +18% attack speed for 3.5s
          if (a.passiveId === 'assault_link' && (a.lv || 1) >= FORM_UNLOCK_LEVEL) {
            for (const mate of this.allies) {
              if (mate.hp > 0 && Math.abs(mate.x - a.x) <= 180) {
                mate.linkHasteTimer = Math.max(mate.linkHasteTimer || 0, 3.5);
              }
            }
          }
          continue;
        }
        // Throttle retry scans when no backline target is in dash range
        a.dashCd = 0.25;
      }

      // Anti-air snipers prioritize flying targets (Jadewyvern checks close ground <=78px first for tail sweep!)
      // During Stage 9 Zero-G, ground mechas float and can temporarily hit flying enemies!
      const zeroG = this.isZeroGravity();
      const effectiveAntiAir = a.antiAir || zeroG;
      const effectiveRange = zeroG && !a.flying && !a.antiAir ? a.range + 45 : a.range;
      let target = null;
      if (a.typeId === 'combine_jadewyvern') {
        target =
          this.findNearestEnemy(a.x, 78, false, false) ||
          this.findNearestEnemy(a.x, effectiveRange, true, true) ||
          this.findNearestEnemy(a.x, effectiveRange, true, false);
      } else if (
        a.typeId === 'beam' ||
        a.typeId === 'combine_railcannon' ||
        a.typeId === 'combine_rexarmor' ||
        a.typeId === 'combine_skyphoenix'
      ) {
        target = this.findNearestEnemy(a.x, effectiveRange, true, true) || this.findNearestEnemy(a.x, effectiveRange, true, false);
      } else {
        target = this.findNearestEnemy(a.x, effectiveRange, effectiveAntiAir, false);
      }
      const canHitEnemyBase = !this.isBossDuel && (955 - a.x <= a.range);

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
        a.x = Math.min(this.isBossDuel ? 890 : 955, a.x + a.speed * allyPowerMult * shockMoveMult * dt);
      }
    }
  }

  stepBoss(e, dt, gy, aliveAllyCount) {
    const bossSwarmRate =
      aliveAllyCount >= this.swarmThreshold
        ? 1 + (aliveAllyCount - this.swarmThreshold + 1) * (0.15 + (this.stageTier - 1) * 0.05)
        : 1;
    if (!e.charging) {
      e.chargeTimer -= dt * bossSwarmRate * (e.enraged ? 1.25 : 1);
      if (e.chargeTimer <= 0) {
        e.charging = true;
        e.chargeRemaining = e.enraged ? Math.max(6.2, e.chargeDuration - 1.5) : e.chargeDuration;
        const isLockedHere = this.lockedTarget?.kind === 'enemy' && this.lockedTarget.uid === e.uid;
        if (!isLockedHere || !e.prompt || e.prompt.progress === 0) {
          const { lang, difficulty } = this.save.settings;
          const used = this.getUsedFirstCodes({ kind: 'enemy', uid: e.uid });
          e.prompt = generateUniquePrompt(lang, difficulty, 3, used, true, this.getPromptOptions());
          recordRecentPromptKey(this.recentPromptKeys, e.prompt);
        }
        sound.bossSpawn();
        this.spawnText(e.x, gy - 132, '⚠️ 快破盾！', '#fde047', 20);
      }
    } else {
      e.chargeRemaining -= dt;
      if (e.chargeRemaining <= 0) {
        e.charging = false;
        e.chargeTimer = Math.max(5.5, 9.0 - (this.stageTier - 1) * 0.8);
        this.executeBossUltimate(e, gy, this.renderer?.airY || 145);
      }
    }
  }

  executeBossUltimate(e, gy, ay) {
    sound.explosion();
    this.triggerShake(15, 0.36);

    if (e.typeId === 'runner') {
      const destX = Math.max(120, e.x - 190);
      this.recordEnemyAfterimages(e, destX);
      this.spawnShockwave(e.x, gy - 44, '#9f5bff', 120);
      this.allies.forEach((a) => {
        if (a.hp > 0 && a.x >= destX - 35 && a.x <= e.x + 35) {
          this.damageAlly(a, Math.round(e.atk * 1.25), e);
          if (a.hp > 0) this.applyKnockback(a, 'ally', 1.15);
        }
      });
      e.x = destX;
      const escort = this.spawnEnemy('runner');
      if (escort) escort.x = Math.min(935, e.x + 60);
      this.spawnShockwave(destX, gy - 44, '#f43f5e', 110);
      this.spawnText(e.x, gy - 115, '💨 幻影突襲！', '#e879f9', 21);
      return;
    }

    if (e.typeId === 'tank') {
      const destX = Math.max(140, e.x - 105);
      e.x = destX;
      e.bossArmorTimer = 4.0;
      this.spawnShockwave(e.x, gy - 46, '#fb923c', 180);
      this.spawnShockwave(e.x, gy - 46, '#facc15', 120);
      this.allies.forEach((a) => {
        if (a.hp > 0 && Math.abs(a.x - e.x) < 260) {
          this.applyKnockback(a, 'ally', 1.6);
          this.damageAlly(a, Math.round(e.atk * 1.35), e);
        }
      });
      this.spawnText(e.x, gy - 118, '🦏 鐵甲衝撞！', '#fb923c', 21);
      return;
    }

    if (e.typeId === 'bat') {
      const startY = ay - 8;
      this.spawnShockwave(e.x, startY, '#ef4444', 125);
      const dropXs = [Math.max(110, e.x - 110), Math.max(90, e.x - 210), Math.max(70, e.x - 310)];
      dropXs.forEach((tx, idx) => {
        this.projectiles.push({
          side: 'enemy',
          kind: 'bat_fire',
          x0: e.x - 14,
          y0: startY,
          x1: tx,
          y1: gy - 26,
          x: e.x - 14,
          y: startY,
          angle: Math.PI * 0.72,
          arcHeight: 28 + idx * 10,
          elapsed: 0,
          duration: 0.34 + idx * 0.08,
          radius: 9,
          color: '#dc2626',
          accent: '#ffb300',
          smoke: true,
          dmg: Math.round(e.atk * 0.95),
          aoe: true,
          aoeRadius: 82,
          targetUid: null,
          hitBase: tx <= 105,
        });
      });
      const w1 = this.spawnEnemy('ufo');
      const w2 = this.spawnEnemy(this.isDemon ? 'bat' : 'ufo');
      if (w1) w1.x = Math.min(930, e.x + 30);
      if (w2) w2.x = Math.min(945, e.x + 70);
      this.spawnText(e.x, startY - 56, '🦇 血翼空襲！', '#f87171', 21);
      return;
    }

    if (e.typeId === 'artillery') {
      this.spawnShockwave(e.x, gy - 54, '#f97316', 145);
      const backAllies = [...this.allies]
        .filter((a) => a.hp > 0 && !a.flying)
        .sort((a, b) => a.x - b.x)
        .slice(0, 2);
      const targets = [
        ...backAllies.map((a) => ({ x: a.x, y: gy - 32, uid: a.uid, hitBase: false })),
        { x: 46, y: gy - 58, uid: null, hitBase: true },
      ];
      while (targets.length < 3) {
        targets.push({ x: 240 + targets.length * 110, y: gy - 32, uid: null, hitBase: false });
      }
      targets.forEach((t, idx) => {
        this.projectiles.push({
          side: 'enemy',
          kind: this.isDemon ? 'demon_mortar' : 'mortar_shell',
          x0: e.x - 16,
          y0: gy - 62,
          x1: t.x,
          y1: t.y,
          x: e.x - 16,
          y: gy - 62,
          angle: -Math.PI * 0.72,
          arcHeight: 115 + idx * 14,
          elapsed: 0,
          duration: 0.54 + idx * 0.1,
          radius: 9.5,
          color: '#ea580c',
          accent: '#fde047',
          smoke: true,
          dmg: Math.round(e.atk * 1.05),
          aoe: true,
          aoeRadius: 88,
          targetUid: t.uid,
          hitBase: t.hitBase,
        });
      });
      this.spawnText(e.x, gy - 118, '🦂 毀滅齊射！', '#fde047', 21);
      return;
    }

    if (e.typeId === 'gashadokuro') {
      pushCapped(this.slashes, {
        x: e.x - 36,
        y: gy - 44,
        dir: -1,
        radius: 95,
        color: '#14c98e',
        accent: '#e4e0d5',
        life: 0.34,
        maxLife: 0.34,
      }, MAX_SLASHES);
      this.spawnShockwave(e.x - 40, gy - 44, '#14c98e', 180);
      this.allies.forEach((a) => {
        if (a.hp > 0 && Math.abs(a.x - e.x) < 310) {
          this.damageAlly(a, Math.round(e.atk * 1.3), e);
          if (a.hp > 0) {
            a.defBreakTimer = Math.max(a.defBreakTimer || 0, 3.2);
            this.applyKnockback(a, 'ally', 1.25);
          }
        }
      });
      this.spawnEnemy(this.isDemon ? 'kamaitachi' : 'chochin');
      this.spawnText(e.x, gy - 118, '⚔️ 斷血妖刀波！', '#14c98e', 21);
      return;
    }

    if (e.typeId === 'shura_oni') {
      this.spawnShockwave(e.x - 30, gy - 46, '#ef4444', 185);
      this.spawnShockwave(e.x - 30, gy - 46, '#f97316', 130);
      this.allies.forEach((a) => {
        if (a.hp > 0 && Math.abs(a.x - e.x) < 300) {
          this.damageAlly(a, Math.round(e.atk * 1.38), e);
          if (a.hp > 0) {
            a.burnTimer = Math.max(a.burnTimer || 0, 4.0);
            a.burnDps = Math.max(a.burnDps || 0, Math.round(14 + this.stageTier * 3));
            this.applyKnockback(a, 'ally', 1.3);
          }
        }
      });
      pushCapped(this.enemyFireZones, {
        x: Math.max(130, e.x - 130),
        radius: 100,
        dps: Math.max(10, Math.round(12 + this.stageTier * 3)),
        life: 4.5,
        maxLife: 4.5,
        tickTimer: 0.4,
      }, 6);
      this.spawnText(e.x, gy - 120, '🔥 修羅烈焰斬！', '#fb923c', 21);
      return;
    }

    if (e.typeId === 'omega_mecha') {
      const reachX = Math.max(46, e.x - 620);
      pushCapped(this.beams, {
        kind: 'enemy_pierce_cannon',
        x1: e.x - 24,
        y1: gy - 68,
        x2: reachX,
        y2: gy - 48,
        color: '#38bdf8',
        width: 26,
        life: 0.46,
        maxLife: 0.46,
      }, MAX_BEAMS);
      this.spawnShockwave(e.x, gy - 58, '#38bdf8', 175);
      this.allies.forEach((a) => {
        if (a.hp > 0 && a.x >= reachX - 20 && a.x <= e.x + 25) {
          this.damageAlly(a, Math.round(e.atk * 1.35), e);
          if (a.hp > 0) this.applyKnockback(a, 'ally', 1.25);
        }
      });
      const wing = this.spawnEnemy('imp_lancer');
      if (wing) wing.x = Math.min(935, e.x + 35);
      this.spawnText(e.x, gy - 122, '⚡ 蒼穹超載砲！', '#38bdf8', 21);
      return;
    }

    if (e.typeId === 'astral_sovereign') {
      this.spawnShockwave(e.x, gy - 58, '#5ce1e6', 210);
      this.spawnShockwave(e.x, gy - 58, '#ffd166', 145);
      this.allies.forEach((a) => {
        if (a.hp > 0) {
          a.x = Math.min(905, Math.min(e.x - 42, a.x + 75));
          this.damageAlly(a, Math.round(e.atk * 1.38), e);
          if (a.hp > 0) this.applyKnockback(a, 'ally', 1.2);
        }
      });
      const m1 = this.spawnEnemy('star_mite');
      if (m1) m1.x = Math.min(935, e.x + 32);
      const m2 = this.spawnEnemy('void_jelly');
      if (m2) m2.x = Math.min(935, e.x + 56);
      this.spawnText(e.x, gy - 124, '🌠 星環崩星擊！', '#5ce1e6', 22);
      return;
    }

    // Stage 5 / Demon 5 (Obsidian Dragon King) & fallback: Full-lane Shadow Dragon Breath + Molten Lava Zones!
    const reachX = Math.max(48, e.x - 540);
    pushCapped(this.beams, {
      kind: 'demon_breath',
      x1: e.x - 24,
      y1: gy - 64,
      x2: reachX,
      y2: gy - 44,
      color: this.isDemon ? '#c026d3' : '#dc2626',
      width: this.isDemon ? 32 : 24,
      life: 0.52,
      maxLife: 0.52,
    }, MAX_BEAMS);
    this.spawnShockwave(e.x, gy - 54, this.isDemon ? '#c026d3' : '#ef4444', 185);
    if (this.isDemon && e.enraged) {
      for (let i = 0; i < DEMON_BOSS_BEAM_OFFSETS.length; i++) {
        const lx = Math.max(80, Math.min(920, e.x + DEMON_BOSS_BEAM_OFFSETS[i]));
        pushCapped(this.beams, { x1: lx, y1: 12, x2: lx, y2: gy - 12, color: '#e879f9', width: 12, life: 0.32, maxLife: 0.32 }, MAX_BEAMS);
      }
    }
    this.allies.forEach((a) => {
      if (a.hp > 0 && a.x >= reachX - 20 && a.x <= e.x + 25) {
        this.applyKnockback(a, 'ally', 1.4);
        this.damageAlly(a, Math.round(e.atk * 1.45), e);
      }
    });
    for (const zx of [Math.max(150, e.x - 140), Math.max(120, e.x - 320)]) {
      pushCapped(this.enemyFireZones, {
        x: zx,
        radius: 95,
        dps: Math.max(8, Math.round((12 + this.stageTier * 4) * (this.isDemon ? 1.3 : 1))),
        life: 4.5,
        maxLife: 4.5,
        tickTimer: 0.4,
      }, 6);
    }
    this.spawnText(e.x, gy - 122, '🐉 暗影龍息！', '#f43f5e', 22);
  }

  stepEnemies(dt, gy, ay) {
    const aliveAllyCount = this._aliveAllyCount;
    const lanternCount = this.getActiveLanternCount();
    const enemySnapshot = [...this.enemies];
    for (const e of enemySnapshot) {
      if (e.reviving) {
        if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
        e.reviveTimer = Math.max(0, e.reviveTimer - dt);
        if (e.reviveTimer <= 0) {
          e.reviving = false;
          e.revived = true;
          e.hp = Math.max(1, Math.round(e.maxHp * (e.reviveHpRatio || 0.6)));
          e.kbRemaining = Math.max(1, Math.min(e.kbCount || 1, 2));
          e.nextKbHp = e.hp * ((e.kbRemaining - 1) / Math.max(1, e.kbRemaining));
          e.attackCd = 0.6;
          e.hitFlash = 0.24;
          sound.bossSpawn();
          this.spawnShockwave(e.x, gy - 28, '#14c98e', 62);
          this.spawnExplosion(e.x, gy - 28, '#e4e0d5', 10);
          this.spawnExplosion(e.x, gy - 34, '#14c98e', 8);
          this.spawnText(e.x, gy - 72, '💀 骸骨復活！', '#14c98e', 18);
          this.syncTargetPrompts();
        }
        continue;
      }
      if (e.hp <= 0) continue;
      if (e.attackAnim > 0) e.attackAnim = Math.max(0, e.attackAnim - dt * 3.4);
      decTimers(e, ENEMY_TIMER_KEYS, dt);
      if (e.burnTimer > 0 && e.hp > 0) {
        if (e.immuneBurn) {
          e.burnTimer = 0;
          e.burnFromCannon = false;
        } else {
          e.burnTimer = Math.max(0, e.burnTimer - dt);
          e.burnTick = (e.burnTick || 0.5) - dt;
          if (e.burnTick <= 0) {
            e.burnTick += 0.5;
            const tickDmg = Math.max(1, Math.round((e.burnDps || 10) * 0.5));
            this.damageEnemy(e, tickDmg, '#fb923c', false, false, false, false, false, Boolean(e.burnFromCannon), true);
            this.spawnExplosion(e.x, unitY(e, gy, ay, 24, 0), '#fb923c', 2);
            if (e.hp <= 0) continue;
          }
          if (e.burnTimer <= 0) e.burnFromCannon = false;
        }
      }

      if (e.kbTimer > 0) {
        if (e.snipeAiming) {
          e.snipeAiming = false;
          e.snipeTimer = 0;
          e.snipeTargetUid = null;
        }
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

      if (e.merging) {
        continue;
      }

      if (e.ccImmuneTimer > 0) {
        e.ccImmuneTimer = Math.max(0, e.ccImmuneTimer - dt);
      }
      if (e.immuneTextCd > 0) {
        e.immuneTextCd = Math.max(0, e.immuneTextCd - dt);
      }

      if (e.freezeTimer > 0) {
        if (e.possessing) this.interruptPossession(e, '❄️ 冰凍打斷！');
        if (e.snipeAiming) {
          e.snipeAiming = false;
          e.snipeTimer = 0;
          e.snipeTargetUid = null;
        }
        e.freezeTimer = Math.max(0, e.freezeTimer - dt);
        if (e.freezeTimer === 0 && e.wasFrozen) {
          e.wasFrozen = false;
          e.ccImmuneTimer = e.isBoss ? 5.0 : 3.5;
        }
        continue;
      }
      if (e.slowTimer > 0) e.slowTimer = Math.max(0, e.slowTimer - dt);
      if (e.cosmicHasteTimer > 0) e.cosmicHasteTimer = Math.max(0, e.cosmicHasteTimer - dt);
      const cosmicHasteMult = e.cosmicHasteTimer > 0 ? 1.22 : 1.0;
      const windEnemyMove = !this.windState || e.flying
        ? 1.0
        : this.windState.dir === 1
          ? 0.85
          : this.windState.dir === -1
            ? 1.16
            : 1.0;
      const lanternMoveMult = lanternCount > 0 && e.isYokai ? (1 + Math.min(2, lanternCount) * 0.14) : 1.0;
      const lanternAspdMult = lanternCount > 0 && e.isYokai ? (1 + Math.min(2, lanternCount) * 0.12) : 1.0;
      const speedMult = (e.slowTimer > 0 ? 0.52 : 1.0) * windEnemyMove * this.getGravityMoveMult(e, 'enemy') * lanternMoveMult * cosmicHasteMult;
      if (e.attackCd > 0) e.attackCd -= dt * (e.slowTimer > 0 ? 0.52 : 1.0) * lanternAspdMult * cosmicHasteMult;
      if (e.blinkCd > 0) e.blinkCd = Math.max(0, e.blinkCd - dt * speedMult);
      if (e.possessCd > 0) e.possessCd = Math.max(0, e.possessCd - dt);
      if (e.pullCd > 0) e.pullCd = Math.max(0, e.pullCd - dt);

      // grav_crab mirror shell cycle (periodic reflective shell shattered by typing/cannon)
      if (e.mirrorCycle > 0) {
        e.mirrorTimer -= dt;
        if (e.mirrorTimer <= 0) {
          if (e.mirrorActive) {
            e.mirrorActive = false;
            e.mirrorTimer = e.mirrorCycle;
          } else {
            e.mirrorActive = true;
            e.mirrorTimer = e.mirrorDuration || 2.6;
            this.spawnText(e.x, gy - 72, '🪞 反光硬殼！', '#e2e8f0', 14);
          }
        }
      }

      // star_pylon shield link: periodically shields up to 2 frontline allies
      if (e.shieldLinkInterval > 0) {
        e.shieldLinkCd -= dt;
        if (e.shieldLinkCd <= 0) {
          e.shieldLinkCd = e.shieldLinkInterval;
          const candidates = this.enemies
            .filter((t) => t.hp > 0 && t.uid !== e.uid && t.typeId !== 'star_pylon' && !t.reviving && Math.abs(t.x - e.x) <= (e.shieldLinkRange || 320))
            .filter((t) => !(t.isBoss && (t.demonShieldHp || 0) > 0))
            .sort((x, y) => x.x - y.x)
            .slice(0, 2);
          for (const t of candidates) {
            const shieldCap = Math.max(30, Math.round(t.maxHp * (e.shieldLinkRatio || 0.28)));
            t.demonShieldHp = Math.max(t.demonShieldHp || 0, shieldCap);
            t.demonShieldMaxHp = Math.max(t.demonShieldMaxHp || 1, shieldCap);
            t.shieldStyle = 'cosmic';
            if (e.shieldLinkHasteSec > 0) {
              t.cosmicHasteTimer = Math.max(t.cosmicHasteTimer || 0, e.shieldLinkHasteSec);
            }
            pushCapped(this.cosmicLinks, {
              kind: 'shield',
              x1: e.x,
              y1: (e.flying ? ay : gy) - 34,
              x2: t.x,
              y2: (t.flying ? ay : gy) - 34,
              color: '#ffd166',
              life: 0.75,
              maxLife: 0.75,
            }, 16);
          }
          if (candidates.length > 0) {
            this.spawnText(e.x, (e.flying ? ay : gy) - 66, '🛡️ 星盾連線！', '#ffd166', 14);
          }
        }
      }

      // grav_crab periodic magnetic pull on backline ally
      if (e.pullCooldown > 0 && e.pullCd <= 0) {
        const backTarget = this.allies
          .filter((a) => a.hp > 0 && a.x < e.x - 55 && e.x - a.x <= (e.pullRange || 340))
          .sort((x, y) => x.x - y.x)[0];
        if (backTarget) {
          e.pullCd = e.pullCooldown;
          const pullAmt = Math.min(e.pullDist || 85, Math.max(0, e.x - 45 - backTarget.x));
          if (pullAmt > 8) {
            const oldX = backTarget.x;
            backTarget.x += pullAmt;
            pushCapped(this.cosmicLinks, {
              kind: 'pull',
              x1: e.x - 16,
              y1: gy - 32,
              x2: backTarget.x,
              y2: (backTarget.flying ? ay : gy) - 32,
              color: '#ff4d94',
              life: 0.45,
              maxLife: 0.45,
            }, 16);
            this.spawnShockwave(oldX, gy - 32, '#ff4d94', 32);
            this.spawnText(backTarget.x, (backTarget.flying ? ay : gy) - 68, '🌠 引力拉扯！', '#ff4d94', 15);
          }
        }
      }

      // astral_sovereign phase-2 orbital satellites refresh at <= 50% HP
      if (e.orbitalSatellites > 0 && !e.satellitesPhase2Spawned && e.hp > 0 && e.hp <= e.maxHp * 0.5) {
        e.satellitesPhase2Spawned = true;
        this.spawnBossSatellites(e);
      }

      // Menreiki 3-second Possession Chant: hold position & channel until complete or interrupted!
      if (e.possessing) {
        const targetAlly = this.allies.find((a) => a.uid === e.possessTargetUid && a.hp > 0);
        if (!targetAlly) {
          e.possessing = false;
          e.possessTargetUid = null;
          e.possessTimer = 0;
          e.possessCd = 1.4;
          this.syncTargetPrompts();
        } else {
          e.possessTimer = Math.max(0, e.possessTimer - dt);
          if (e.possessTimer <= 0) {
            this.completePossession(e, targetAlly);
          }
          continue;
        }
      } else if (e.possessCastDuration > 0 && e.possessCd <= 0 && e.x <= 910) {
        const targetAlly = this.findPossessTarget(e);
        if (targetAlly) {
          e.possessing = true;
          e.possessTargetUid = targetAlly.uid;
          e.possessTimer = e.possessCastDuration;
          const ey = (e.flying ? ay : gy) - 34;
          sound.possessChant();
          this.spawnShockwave(e.x, ey, '#c06cff', 56);
          this.spawnText(e.x, ey - 48, '🔮 念咒附身！', '#e9d5ff', 17);
          this.syncTargetPrompts();
          continue;
        }
      }

      // Yokai Blink-Step (閃身步): leaps cleanly past 1 frontline ally to flank the backline!
      if (e.blinkStepPx > 0 && e.blinkCd <= 0 && !e.flying) {
        const frontBlocker = this.findNearestAlly(e.x, e.range + 28, false);
        if (frontBlocker && frontBlocker.x > 118) {
          const destX = Math.max(68, Math.min(frontBlocker.x - 46, e.x - e.blinkStepPx));
          if (destX < frontBlocker.x - 16) {
            this.recordEnemyAfterimages(e, destX);
            this.spawnShockwave(e.x, gy - 26, e.accent || '#fbbf24', 36);
            e.x = destX;
            e.blinkCd = e.blinkCooldown || 5.8;
            e.attackCd = Math.min(e.attackCd, 0.28);
            sound.slash();
            this.spawnShockwave(destX, gy - 26, e.accent || '#9ae62e', 34);
            this.spawnText(destX, gy - 68, '💨 閃身步！', e.accent || '#fbbf24', 15);
            continue;
          }
        }
      }

      // Boss Red-Ring Shield QTE fused directly onto Boss head prompt!
      if (e.isBoss) {
        this.stepBoss(e, dt, gy, aliveAllyCount);
      }

      // star_sniper red-line lock-on channel: holds position & aims before firing piercing rail beam
      if (e.snipeAiming) {
        e.snipeTimer = Math.max(0, e.snipeTimer - dt);
        if (e.snipeTimer <= 0) {
          e.snipeAiming = false;
          e.attackCd = e.attackInterval;
          e.attackAnim = 1;
          const lockedAlly = this.allies.find((a) => a.uid === e.snipeTargetUid && a.hp > 0);
          const fallbackAlly = this.allies
            .filter((a) => a.hp > 0 && a.x <= e.x && e.x - a.x <= e.range + 40)
            .sort((x, y) => x.x - y.x)[0];
          const tgt = lockedAlly || fallbackAlly || null;
          e.snipeTargetUid = null;
          const reachX = tgt ? Math.max(44, tgt.x - 18) : 44;
          const sy = gy - 42;
          sound.laser();
          pushCapped(this.beams, {
            x1: e.x - 22,
            y1: sy,
            x2: reachX,
            y2: tgt ? ((tgt.flying ? ay - 12 : gy - 36) - (tgt.kbZ || 0)) : gy - 64,
            color: '#ffbe0b',
            width: 8,
            life: 0.28,
            maxLife: 0.28,
          }, MAX_BEAMS);
          if (tgt) {
            const pierceTargets = this.allies
              .filter((a) => a.hp > 0 && a.x >= reachX - 18 && a.x <= e.x + 12)
              .sort((x, y) => x.x - y.x)
              .slice(0, 2);
            for (const pt of pierceTargets) {
              this.damageAlly(pt, e.atk, e);
              if (pt.hp > 0 && e.defBreakDuration > 0) {
                pt.defBreakTimer = Math.max(pt.defBreakTimer || 0, e.defBreakDuration);
              }
            }
          } else {
            this.damagePlayerBase(e.atk, { armorPierce: e.armorPierce || 0 });
          }
          this.spawnExplosion(reachX, gy - 36, '#ffbe0b', 8);
          this.spawnText(e.x, gy - 78, '🎯 鎖定砲！', '#ffbe0b', 16);
        }
        continue;
      }

      // Ground melee beasts cannot hit flying Funnel mechas!
      const canHitAirAllies = e.flying || e.range >= 100 || e.isBoss;
      const rangedTarget = this.findNearestAlly(e.x, e.range, canHitAirAllies);
      const canHitPlayerBase = e.x - 42 <= e.range;

      if (rangedTarget || canHitPlayerBase) {
        if (e.attackCd <= 0) {
          if (e.snipeAimDuration > 0) {
            const backTarget = this.allies
              .filter((a) => a.hp > 0 && a.x <= e.x && e.x - a.x <= e.range)
              .sort((x, y) => x.x - y.x)[0] || rangedTarget;
            e.snipeAiming = true;
            e.snipeTimer = e.snipeAimDuration;
            e.snipeTargetUid = backTarget?.uid || null;
            this.spawnText(e.x, gy - 78, '🎯 狙擊鎖定！', '#ffbe0b', 16);
            this.syncTargetPrompts();
            continue;
          }
          e.attackCd = e.attackInterval;
          e.attackAnim = 1;
          this.performEnemyAttack(e, rangedTarget, gy, ay);
        }
      } else {
        let nextX = Math.max(42, e.x - e.speed * speedMult * dt);
        if (!e.flying) {
          const wall = this.getActiveRuneWall();
          if (wall && e.x >= wall.x + 24) {
            nextX = Math.max(wall.x + 30, nextX);
          }
        }
        e.x = nextX;
        if (this.conquestAffix === 'swift_ambush' && (e.isSwiftAmbush || e.speed >= 100)) {
          e.swiftTrailCd = (e.swiftTrailCd || 0) - dt;
          if (e.swiftTrailCd <= 0) {
            e.swiftTrailCd = 0.35;
            pushCapped(this.afterimages, {
              side: 'enemy',
              typeId: e.typeId,
              flying: Boolean(e.flying),
              x: e.x + 10,
              yJitter: e.yJitter || 0,
              scale: e.scale || 1,
              color: '#f43f5e',
              life: 0.2,
              maxLife: 0.2,
            }, MAX_AFTERIMAGES);
          }
        }
      }
    }
  }

  stepVfx(dt) {
    // Enforce hard caps on peak burst arrays before ticking
    if (this.beams.length > MAX_BEAMS) this.beams.length = MAX_BEAMS;
    if (this.shockwaves.length > MAX_SHOCKWAVES) this.shockwaves.length = MAX_SHOCKWAVES;
    if (this.chainArcs.length > MAX_CHAIN_ARCS) this.chainArcs.length = MAX_CHAIN_ARCS;
    if (this.slashes.length > MAX_SLASHES) this.slashes.length = MAX_SLASHES;
    if (this.afterimages.length > MAX_AFTERIMAGES) this.afterimages.length = MAX_AFTERIMAGES;

    for (let i = 0; i < this.beams.length; i++) this.beams[i].life -= dt;
    compactInPlace(this.beams, (b) => b.life > 0);

    for (let i = 0; i < this.enemyCannonEffects.length; i++) this.enemyCannonEffects[i].elapsed += dt;
    compactInPlace(this.enemyCannonEffects, (fx) => fx.elapsed < fx.duration);

    for (let i = 0; i < this.slashes.length; i++) this.slashes[i].life -= dt;
    compactInPlace(this.slashes, (sl) => sl.life > 0);

    for (let i = 0; i < this.shockwaves.length; i++) this.shockwaves[i].life -= dt;
    compactInPlace(this.shockwaves, (sw) => sw.life > 0);

    for (let i = 0; i < this.chainArcs.length; i++) this.chainArcs[i].life -= dt;
    compactInPlace(this.chainArcs, (ca) => ca.life > 0);

    for (let i = 0; i < this.cosmicLinks.length; i++) this.cosmicLinks[i].life -= dt;
    compactInPlace(this.cosmicLinks, (cl) => cl.life > 0);

    for (let i = 0; i < this.afterimages.length; i++) this.afterimages[i].life -= dt;
    compactInPlace(this.afterimages, (ai) => ai.life > 0);

    for (let i = 0; i < this.muzzleFlashes.length; i++) this.muzzleFlashes[i].life -= dt;
    compactInPlace(this.muzzleFlashes, (mf) => mf.life > 0);

    for (let i = 0; i < this.energyOrbs.length; i++) {
      this.energyOrbs[i].t += dt / this.energyOrbs[i].duration;
    }
    compactInPlace(this.energyOrbs, (orb) => orb.t < 1);

    for (let i = 0; i < this.demonShards.length; i++) {
      const sh = this.demonShards[i];
      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;
      sh.vy += 320 * dt;
      sh.rot += sh.vRot * dt;
      sh.life -= dt;
    }
    compactInPlace(this.demonShards, (sh) => sh.life > 0);

    for (let i = 0; i < this.particles.length; i++) {
      const pt = this.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 240 * dt;
      pt.life -= dt;
    }
    compactInPlace(this.particles, (pt) => pt.life > 0);

    for (let i = 0; i < this.floatingTexts.length; i++) {
      const ft = this.floatingTexts[i];
      ft.y -= 32 * dt;
      ft.life -= dt;
    }
    compactInPlace(this.floatingTexts, (ft) => ft.life > 0);
  }

  update(dt) {
    const activeAtStart = this.running;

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
    if (this.enemyCannonCutin) {
      this.enemyCannonCutin.timer = Math.max(0, this.enemyCannonCutin.timer - dt);
      if (this.enemyCannonCutin.timer <= 0) {
        this.enemyCannonCutin = null;
      }
    }
    decTimers(this, GLOBAL_TIMER_KEYS, dt);
    if (this.duelBreakVulnTimer > 0) {
      this.duelBreakVulnTimer = Math.max(0, this.duelBreakVulnTimer - dt);
    }
    if (this.duelBanner) {
      this.duelBanner.timer = Math.max(0, this.duelBanner.timer - dt);
      if (this.duelBanner.timer <= 0) this.duelBanner = null;
    }
    if (this.combineBanner) {
      this.combineBanner.timer = Math.max(0, this.combineBanner.timer - dt);
      if (this.combineBanner.timer <= 0) this.combineBanner = null;
    }

    // 60s Speed Sprint countdown timer!
    if (this.trainingKind === 'sprint') {
      this.sprintRemaining = Math.max(0, this.sprintRemaining - dt);
      if (this.sprintRemaining <= 0) {
        this.finishBattle(true);
        return;
      }
    }

    if (this.overheatTimer > 0) {
      this.overheatTimer = Math.max(0, this.overheatTimer - dt);
      this.overheatSmokeAccum += dt;
      if (this.overheatSmokeAccum >= 0.18) {
        this.overheatSmokeAccum = 0;
        const gy = this.renderer?.groundY || 320;
        this.spawnExplosion(42, gy - 62, '#cbd5e1', 2);
      }
      if (this.overheatTimer === 0) {
        this.overheatHeat = 0;
        this.overheatMaxTimer = OVERHEAT_LOCK_SEC;
        this.emitHud();
      }
    } else if (this.overheatHeat > 0) {
      this.overheatHeat = Math.max(0, this.overheatHeat - OVERHEAT_DECAY_PER_SEC * dt);
    }
    const reactorActive = this.reactorTimer > 0;
    this.syncBgmMode();

    // Passive energy & Vitality 10/20-pt mecha support only run while typing keeps reactor online!
    if (reactorActive) {
      this.addEnergy(this.getEnergyRate() * dt);
      if (this.defM10) {
        for (const a of this.allies) {
          if (a.hp > 0) {
            const shieldCap = Math.max(a.maxShieldHp || 0, Math.round(a.maxHp * 0.35));
            if ((a.shieldHp || 0) < shieldCap) {
              a.shieldHp = Math.min(shieldCap, (a.shieldHp || 0) + a.maxHp * 0.022 * dt);
            }
          }
        }
      }
      if (this.defM20) {
        for (const a of this.allies) {
          if (a.hp > 0 && a.hp < a.maxHp) {
            a.hp = Math.min(a.maxHp, a.hp + a.maxHp * 0.015 * dt);
          }
        }
      }
    }
    if (this.baseHealCd > 0) this.baseHealCd = Math.max(0, this.baseHealCd - dt);
    if (this.wordHealCd > 0) this.wordHealCd = Math.max(0, this.wordHealCd - dt);
    if (this.baseSkillCds) {
      for (const skillId of Object.keys(this.baseSkillCds)) {
        if (this.baseSkillCds[skillId] > 0) {
          this.baseSkillCds[skillId] = Math.max(0, this.baseSkillCds[skillId] - dt);
        }
      }
    }
    if (this.baseSkillFlashes) {
      for (const skillId of Object.keys(this.baseSkillFlashes)) {
        if (this.baseSkillFlashes[skillId] > 0) {
          this.baseSkillFlashes[skillId] = Math.max(0, this.baseSkillFlashes[skillId] - dt);
        }
      }
    }
    if (this.enemyBaseSkillCds) {
      for (const skillId of Object.keys(this.enemyBaseSkillCds)) {
        if (this.enemyBaseSkillCds[skillId] > 0) {
          this.enemyBaseSkillCds[skillId] = Math.max(0, this.enemyBaseSkillCds[skillId] - dt);
        }
      }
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
      const baseAirdropInterval = this.stageGimmick === 'supply_boost' ? 18.5 : 26;
      this.nextAirdropAt = this.time + Math.max(11, baseAirdropInterval - this.talentRank('c3b') * 4.5);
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

    // Stage-Specific Environmental Gimmicks (Stages 2–6 + Demon Escalations)
    this.updateStageGimmick(dt);
    this.updateBossDuelSystems(dt);

    // Conquest Opening Banner & Periodic Affix Reinforcements (air_raid / swift_ambush)
    if (this.conquestBanner && this.conquestBanner.timer > 0) {
      this.conquestBanner.timer = Math.max(0, this.conquestBanner.timer - dt);
      if (this.conquestBanner.timer <= 0) this.conquestBanner = null;
    }
    if (this.isConquest && (this.conquestAffix === 'air_raid' || this.conquestAffix === 'swift_ambush')) {
      this.conquestAffixTimer -= dt;
      if (this.conquestAffixTimer <= 0) {
        const cfg = CONQUEST_AFFIXES[this.conquestAffix];
        this.conquestAffixTimer = this.conquestAffix === 'air_raid'
          ? (cfg.airReinforceInterval || 12)
          : (cfg.ambushInterval || 12.5);
        if (this.enemies.length < 15) {
          if (this.conquestAffix === 'air_raid') {
            const airPool = this.stageTier >= 6 ? ['imp_lancer', 'chochin'] : this.stageTier >= 4 ? ['bat', 'ufo'] : ['ufo'];
            const pickA = airPool[this.enemySpawnSeq % airPool.length];
            const pickB = airPool[(this.enemySpawnSeq + 1) % airPool.length];
            const mobA = this.spawnEnemy(pickA);
            if (mobA) {
              mobA.x = 940;
              mobA.yJitter = -10;
            }
            if (this.enemies.length < 15) {
              const mobB = this.spawnEnemy(pickB);
              if (mobB) {
                mobB.x = 978;
                mobB.yJitter = 12;
              }
            }
            this.spawnShockwave(928, this.renderer?.airY || 145, '#38bdf8', 72);
            this.spawnText(750, 82, '✈️ 空襲編隊逼近！', '#38bdf8', 16);
          } else {
            const fastPool = this.stageTier >= 6 ? ['kamaitachi', 'goblin_rogue'] : ['runner', 'karakasa'];
            const pickA = fastPool[this.enemySpawnSeq % fastPool.length];
            const pickB = fastPool[(this.enemySpawnSeq + 1) % fastPool.length];
            const mobA = this.spawnEnemy(pickA);
            if (mobA) {
              mobA.x = 938;
              mobA.isSwiftAmbush = true;
              mobA.swiftTrailCd = 0.12;
            }
            if (this.enemies.length < 15) {
              const mobB = this.spawnEnemy(pickB);
              if (mobB) {
                mobB.x = 972;
                mobB.isSwiftAmbush = true;
                mobB.swiftTrailCd = 0.22;
              }
            }
            this.spawnText(745, 124, '💨 突襲小隊衝鋒！', '#f43f5e', 16);
          }
        }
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
    if (this.trainingKind === 'endless') {
      // Escalate Endless wave: 10 kills/wave for W1-10, scaling gradually at W11+
      while (this.kills >= this.endlessNextWaveKills) {
        this.endlessWave += 1;
        this.playerBaseRepairUsed = 0;
        const stepKills = this.endlessWave <= 10
          ? 10
          : 10 + Math.min(10, Math.floor((this.endlessWave - 10) / 3) * 2);
        this.endlessNextWaveKills += stepKills;
        sound.summon(true);
        this.addEnergy(80);
        this.spawnText(480, 108, `🌊 第 ${this.endlessWave} 波！`, '#38bdf8', 24);
        if (this.endlessWave === 5 || this.endlessWave === 10) {
          this.callbacks.onAchievementCheck?.({
            maxCombo: this.maxCombo,
            bossBreaks: this.bossBreaks,
            kbMode: this.kbMode,
            trainingKind: this.trainingKind,
            endlessWave: this.endlessWave,
          });
        }
        if (this.endlessWave % 3 === 0) {
          this.spawnEnemy(this.endlessWave >= 9 ? 'boss' : 'tank', 1.25, true);
        }
      }
      if (this.enemies.length === 0 && this.waveStates.every((w) => w.spawned >= w.count) && this.endlessTimer > this.time + 0.9) {
        this.endlessTimer = this.time + 0.8;
      }
      if (this.time >= this.endlessTimer) {
        const w = this.endlessWave;
        const interval = Math.max(0.78, 2.2 - (w - 1) * 0.11);
        this.endlessTimer = this.time + interval;
        const maxFieldEnemies = w >= 15 ? 18 : 14;
        if (this.enemies.length < maxFieldEnemies) {
          const pool = w <= 2
            ? ['cube', 'runner', 'kappa', 'karakasa']
            : w <= 4
              ? ['cube', 'runner', 'ufo', 'tank', 'chochin', 'kamaitachi', 'wanyudo']
              : w < 10
                ? ['cube', 'runner', 'ufo', 'tank', 'bat', 'artillery', 'karakasa', 'chochin', 'oni', 'yukionna', 'raijin', 'kitsune', 'gashadokuro', 'menreiki']
                : w < 20
                  ? ['runner', 'ufo', 'tank', 'bat', 'artillery', 'karakasa', 'chochin', 'kamaitachi', 'wanyudo', 'oni', 'yukionna', 'raijin', 'kitsune', 'gashadokuro', 'menreiki', 'star_mite', 'star_pylon', 'grav_crab', 'void_jelly', 'star_sniper', 'nova_bomber']
                  : ['tank', 'bat', 'artillery', 'karakasa', 'chochin', 'kamaitachi', 'wanyudo', 'oni', 'yukionna', 'raijin', 'kitsune', 'gashadokuro', 'menreiki', 'star_mite', 'star_pylon', 'grav_crab', 'void_jelly', 'star_sniper', 'nova_bomber'];
          this.spawnEnemy(pool[Math.floor(Math.random() * pool.length)]);
          this.endlessSpawnCount += 1;
          if (w >= 15 && this.endlessSpawnCount % 3 === 0 && this.enemies.length < maxFieldEnemies) {
            const escort = this.spawnEnemy(pool[Math.floor(Math.random() * pool.length)]);
            if (escort) escort.x = 924;
          }
        }
      }
    } else if (this.trainingKind === 'sprint') {
      // Keep steady stream of quick targets on screen so 60s Sprint has zero dead air!
      if (this.enemies.length < 4 && this.time >= this.endlessTimer) {
        this.endlessTimer = this.time + 0.7;
        const pool = ['cube', 'runner', 'ufo'];
        this.spawnEnemy(pool[Math.floor(Math.random() * pool.length)]);
      } else if (this.endlessTimer > this.time + 1.4) {
        this.endlessTimer = this.time + 0.8;
      }
    } else if (this.isBossDuel) {
      this.duelEscortTimer -= dt;
      if (this.duelEscortTimer <= 0) {
        const cfg = this.bossDuelConfig || {};
        this.duelEscortTimer = cfg.escortInterval || 8.5;
        const nonBossCount = this.enemies.filter((e) => e.hp > 0 && !e.isDuelPrimaryBoss && !e.isDuelSubBoss).length;
        if (nonBossCount < (cfg.maxEscortsOnField || 5)) {
          const pool = cfg.escortPool || ['cube'];
          this.spawnEnemy(pool[Math.floor(Math.random() * pool.length)]);
        }
      }
    } else if (this.time >= this.endlessTimer) {
      const baseInterval = this.stage.endlessInterval || 3.2;
      const rampInterval = this.time >= 90 ? Math.max(1.5, baseInterval * 0.85) : baseInterval;
      this.endlessTimer += rampInterval;
      this.endlessTicks += 1;
      if (this.enemies.length < 14) {
        const pool = this.stage.waves.map((w) => w.type);
        this.spawnEnemy(pool[Math.floor(Math.random() * pool.length)]);
        if (this.stageTier >= 3 && this.time >= 85 && this.endlessTicks % 2 === 0 && this.enemies.length < 14) {
          const escort = this.spawnEnemy(pool[Math.floor(Math.random() * pool.length)]);
          if (escort) escort.x = 924;
        }
      }
    }

    const gy = this.renderer?.groundY || 320;
    const ay = this.renderer?.airY || 145;

    this._refreshFrameAllyCache();

    // Update Allies (drop into low-power standby when pilot stops typing for > 6.5s)
    this.stepAllies(dt, reactorActive, gy, ay);
    if (activeAtStart && !this.running) {
      this._frameCacheValid = false;
      return;
    }

    // Update Fire Zones (Missile, Combiner & a2b Scorched Earth — True DoT ignores armored mitigation!)
    for (const z of this.fireZones) {
      z.life -= dt;
      z.tickTimer -= dt;
      if (z.tickTimer <= 0 && z.life > 0) {
        z.tickTimer = 0.45;
        const tickDmg = reactorActive ? z.dmg : Math.max(1, Math.round(z.dmg * 0.25));
        for (const e of this.enemies) {
          if (e.hp > 0 && !e.flying && Math.abs(e.x - z.x) <= z.radius) {
            if (z.armorBreak) e.armorBreakTimer = Math.max(e.armorBreakTimer || 0, z.armorBreakDuration || 2.0);
            if (e.immuneBurn) {
              this.spawnImmuneFloatText(e, '🔥 免燒', '#fb923c');
              continue;
            }
            this.damageEnemy(e, tickDmg, '#fb923c', false, false, false, false, Boolean(z.fromCombiner), Boolean(z.fromCannon), true);
          }
        }
      }
    }
    compactInPlace(this.fireZones, (z) => z.life > 0);
    if (activeAtStart && !this.running) {
      this._frameCacheValid = false;
      return;
    }

    // Update Demon Enemy Lava Fire Zones (True DoT scaled by ENEMY_BURN_TRUE_SCALE)
    for (const ez of this.enemyFireZones) {
      ez.life -= dt;
      ez.tickTimer -= dt;
      if (ez.tickTimer <= 0 && ez.life > 0) {
        ez.tickTimer = 0.45;
        const trueFireDmg = Math.max(2, Math.round((ez.dps || 12) * ENEMY_BURN_TRUE_SCALE));
        for (const a of this.allies) {
          if (a.hp > 0 && !a.flying && !this.isZeroGravity() && Math.abs(a.x - ez.x) <= ez.radius) {
            this.damageAlly(a, trueFireDmg, null, 1, { ignoreDefense: true });
          }
        }
        if (ez.volcanic && this.hits > 0) {
          for (const e of this.enemies) {
            if (e.hp > 0 && !e.flying && !e.immuneBurn && Math.abs(e.x - ez.x) <= ez.radius) {
              const scorchDmg = Math.max(8, Math.round(e.maxHp * (e.isBoss ? 0.004 : 0.012)));
              this.damageEnemy(e, scorchDmg, '#fb923c', false);
            }
          }
        }
      }
    }
    compactInPlace(this.enemyFireZones, (ez) => ez.life > 0);
    if (activeAtStart && !this.running) {
      this._frameCacheValid = false;
      return;
    }

    // Update Enemies & Bosses
    this.stepEnemies(dt, gy, ay);
    if (activeAtStart && !this.running) {
      this._frameCacheValid = false;
      return;
    }

    // Check & advance Yokai Tri-Fusion (百鬼合體) and Allied Mecha Combiner animations!
    this.checkYokaiGattai();
    this.updateYokaiGattai(dt);
    this.updateAllyCombineAnims(dt);
    this.updateAllyCombineOffer();

    // Enemy Fortress anti-swarm ultimates & super-ultimate
    this.stepEnemyFortressUltimate(dt);
    if (activeAtStart && !this.running) {
      this._frameCacheValid = false;
      return;
    }

    // Update Parabolic Projectiles & trigger impact on arrival!
    this.updateProjectiles(dt);
    if (activeAtStart && !this.running) {
      this._frameCacheValid = false;
      return;
    }

    // Cleanup dead units & resync target tags
    const prevEnemyCount = this.enemies.length;
    compactInPlace(this.allies, (a) => a.hp > 0);
    compactInPlace(this.enemies, (e) => e.hp > 0 || e.reviving);
    this._frameCacheValid = false;
    if (this.enemies.length !== prevEnemyCount) {
      this.syncTargetPrompts();
    } else if (!this.enemyBasePrompt && this.enemies.every((e) => e.hp <= 0)) {
      this.syncTargetPrompts();
    }

    // Update beams, slashes, shockwaves, chainArcs, afterimages, muzzle flashes, energy orbs, particles, floating texts
    this.stepVfx(dt);

    if (Math.floor(this.time * 10) !== Math.floor((this.time - dt) * 10)) {
      this.emitHud();
    }
  }

  updateProjectiles(dt) {
    let write = 0;
    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i];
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
        if (write !== i) this.projectiles[write] = p;
        write += 1;
      }
    }
    this.projectiles.length = write;
  }

  getAllyVisualScale(a) {
    const evoScale = a.isCombiner ? (a.evoStage >= 2 ? 1.06 : 1.0) : (a.evoStage >= 2 ? 1.16 : a.evoStage >= 1 ? 1.08 : 1.0);
    return (a.scale || 1) * evoScale;
  }

  // ============================================================
  // Allied Form-Locked Tri-Class Dual-Mecha Combiner System (v6.0)
  // ============================================================
  updateAllyCombineOffer() {
    const gy = this.renderer?.groundY || 320;
    const ay = this.renderer?.airY || 145;
    const activeCombiners = this.allies.filter((a) => a.hp > 0 && a.isCombiner).length;

    // Clear offer if cap reached, fusion in progress, or on cooldown
    if (activeCombiners >= COMBINE_FIELD_CAP || this.allyCombineAnims.length > 0 || this.combineCooldown > 0) {
      if (this.combineOffer) {
        if (this.lockedTarget?.kind === 'combine') this.lockedTarget = null;
        this.combineOffer = null;
      }
      return;
    }

    const matchesMemberSpec = (ally, def, spec) => {
      const reqId = typeof spec === 'string' ? spec : spec.id;
      const reqForm = def.resultForm === 'humanoid'
        ? 'humanoid'
        : (typeof spec === 'string' ? null : spec.form);
      return (
        ally &&
        ally.hp > 0 &&
        !ally.merging &&
        !ally.isCombiner &&
        ally.typeId === reqId &&
        (!reqForm || ally.form === reqForm)
      );
    };

    // Validate existing offer & update anchor position cleanly
    if (this.combineOffer) {
      const offerDef = this.combineOffer.def;
      const m1 = this.allies.find((a) => a.uid === this.combineOffer.memberUids[0]);
      const m2 = this.allies.find((a) => a.uid === this.combineOffer.memberUids[1]);
      const validExisting =
        offerDef &&
        Array.isArray(offerDef.members) &&
        offerDef.members.length >= 2 &&
        matchesMemberSpec(m1, offerDef, offerDef.members[0]) &&
        matchesMemberSpec(m2, offerDef, offerDef.members[1]);
      if (!validExisting) {
        if (this.lockedTarget?.kind === 'combine') this.lockedTarget = null;
        this.combineOffer = null;
        this.emitHud();
      } else {
        this.combineOffer.x = Math.max(120, Math.min(840, Math.round((m1.x + m2.x) * 0.5)));
        const topBase = m1.flying && m2.flying ? ay - 62 : gy - 118;
        this.combineOffer.y = Math.max(54, topBase);
        return;
      }
    }

    // Scan MECHA_COMBINERS for all unlocked form-matched pairs currently alive on the battlefield
    const candidates = [];
    for (const def of MECHA_COMBINERS) {
      const readiness = getCombinerReadiness(this.save, def);
      if (!readiness.unlocked) continue;
      const picked = [];
      const usedUids = new Set();
      for (const spec of def.members) {
        const cand = this.allies.find(
          (a) => !usedUids.has(a.uid) && matchesMemberSpec(a, def, spec)
        );
        if (!cand) break;
        usedUids.add(cand.uid);
        picked.push(cand);
      }
      if (picked.length === def.members.length) {
        candidates.push({ def, picked });
      }
    }
    if (candidates.length === 0) return;

    // Prioritize combiners that have not yet appeared in this battle; otherwise cycle least-used
    let chosen = candidates.find((c) => !this.combinesUsedThisBattle.has(c.def.id));
    if (!chosen) {
      chosen = candidates.reduce((best, cur) => {
        const bestCount = this.combineUseCounts[best.def.id] || 0;
        const curCount = this.combineUseCounts[cur.def.id] || 0;
        return curCount < bestCount ? cur : best;
      }, candidates[0]);
    }

    const { def, picked } = chosen;
    const { lang, difficulty } = this.save.settings;
    const used = this.getUsedFirstCodes();
    const prompt = generateUniquePrompt(lang, difficulty, 1, used, false, this.getPromptOptions());
    recordRecentPromptKey(this.recentPromptKeys, prompt);
    const midX = Math.max(120, Math.min(840, Math.round((picked[0].x + picked[1].x) * 0.5)));
    const midY = Math.max(54, def.flying ? ay - 62 : gy - 118);
    this.combineOffer = {
      uid: this.uidCounter++,
      def,
      memberUids: picked.map((m) => m.uid),
      x: midX,
      y: midY,
      prompt,
    };
    sound.airdrop();
    this.spawnText(midX, midY - 12, `✨ ${def.name}可合體！`, '#fde047', 16);
    this.emitHud();
  }

  startAllyCombine(offer) {
    if (!offer || !offer.def) return false;
    const def = offer.def;
    if (!getCombinerReadiness(this.save, def).unlocked) return false;
    const liveMembers = offer.memberUids
      .map((uid, idx) => {
        const a = this.allies.find((x) => x.uid === uid && x.hp > 0 && !x.merging && !x.isCombiner);
        if (!a) return null;
        const spec = def.members?.[idx];
        if (spec) {
          const reqId = typeof spec === 'string' ? spec : spec.id;
          const reqForm = def.resultForm === 'humanoid'
            ? 'humanoid'
            : (typeof spec === 'string' ? null : spec.form);
          if (a.typeId !== reqId || (reqForm && a.form !== reqForm)) return null;
        }
        return a;
      })
      .filter(Boolean);
    if (liveMembers.length < def.members.length) return false;

    const gy = this.renderer?.groundY || 320;
    const ay = this.renderer?.airY || 145;
    const animId = this.uidCounter++;
    const targetX = Math.max(140, Math.min(840, Math.round(liveMembers.reduce((s, m) => s + m.x, 0) / liveMembers.length)));
    const targetY = def.flying ? ay - 14 : gy - 54;
    const startPositions = {};
    for (const m of liveMembers) {
      m.merging = true;
      m.invulnTimer = Math.max(m.invulnTimer || 0, COMBINE_ANIM_DURATION + 0.3);
      m.kbTimer = 0;
      m.kbZ = 0;
      m.kbRot = 0;
      startPositions[m.uid] = { x: m.x, y: (m.flying ? ay : gy) - 36 };
    }
    this.allyCombineAnims.push({
      id: animId,
      def,
      memberUids: liveMembers.map((m) => m.uid),
      memberStats: liveMembers.map((m) => ({
        typeId: m.typeId,
        form: m.form,
        lv: m.lv || 5,
        maxHp: m.maxHp || 150,
        atk: m.atk || 24,
      })),
      startPositions,
      targetX,
      targetY,
      elapsed: 0,
      duration: COMBINE_ANIM_DURATION,
    });
    sound.combineStart();
    this.triggerShake(8, 0.22);
    this.spawnShockwave(targetX, targetY, '#facc15', 105);
    this.spawnText(targetX, targetY - 68, '✨ 機甲合體！', '#fde047', 21);
    return true;
  }

  updateAllyCombineAnims(dt) {
    if (this.allyCombineAnims.length === 0) return;
    const gy = this.renderer?.groundY || 320;
    const ay = this.renderer?.airY || 145;
    const remaining = [];
    for (const anim of this.allyCombineAnims) {
      anim.elapsed += dt;
      const p = Math.min(1, anim.elapsed / Math.max(0.05, anim.duration));
      const ease = p * p * (3 - 2 * p);
      const liveMembers = anim.memberUids
        .map((uid) => this.allies.find((a) => a.uid === uid && a.hp > 0))
        .filter(Boolean);
      for (const m of liveMembers) {
        const sp = anim.startPositions[m.uid];
        if (sp) m.x = sp.x + (anim.targetX - sp.x) * ease;
      }

      if (anim.elapsed >= anim.duration) {
        // Consume component units (immediately freeing their per-type unit caps!)
        const memberSet = new Set(anim.memberUids);
        this.allies = this.allies.filter((a) => !memberSet.has(a.uid));
        const def = anim.def;
        const fusionClass = def.fusionClass || 'human_human';
        const classMod = COMBINER_CLASS_MODS[fusionClass] || COMBINER_CLASS_MODS.human_human;
        const resultForm = def.resultForm || classMod.resultForm || 'humanoid';
        const avgLv = Math.max(
          5,
          Math.ceil(anim.memberStats.reduce((s, st) => s + st.lv, 0) / Math.max(1, anim.memberStats.length))
        );
        const allMaxEvo = anim.memberStats.every((st) => st.lv >= 10);

        // Prototype-normalized HP + geometric-interval-normalized ATK + class weights + capped def-to-atk
        let baseHpSum = 0;
        let normAtkSum = 0;
        for (const st of anim.memberStats) {
          const unitDef = MECHA_UNITS.find((u) => u.id === st.typeId);
          const lvMult = 1 + (Math.max(1, st.lv || 5) - 1) * 0.14;
          if (unitDef) {
            baseHpSum += (unitDef.baseHp || 100) * lvMult;
            const unitInterval = unitDef.attackInterval || COMBINE_STD_INTERVAL;
            normAtkSum += (unitDef.baseAtk || 20) * Math.sqrt(COMBINE_STD_INTERVAL / unitInterval) * lvMult;
          } else {
            baseHpSum += (st.maxHp || 150) / Math.max(0.01, this.allyHpMult || 1);
            normAtkSum += (st.atk || 24) / Math.max(0.01, (this.atkMult || 1) * (this.chipAtkMult || 1));
          }
        }
        const hBase = baseHpSum * (this.allyHpMult || 1);
        const maxHp = Math.max(
          1,
          Math.round(hBase * (classMod.hpMult ?? 1.42) * (def.unitHpFactor ?? 1.0))
        );
        const aNorm = normAtkSum * (this.atkMult || 1) * (this.chipAtkMult || 1);
        const defDelta = Math.max(0, (this.defMult || 1) - 1);
        const defToAtk = 1 + Math.min(classMod.defToAtkCap || 0, defDelta * (classMod.defToAtkRate || 0));
        const combinerInterval = def.attackInterval || COMBINE_STD_INTERVAL;
        const atk = Math.max(
          1,
          Math.round(
            aNorm *
              Math.sqrt(combinerInterval / COMBINE_STD_INTERVAL) *
              (classMod.atkMult ?? 1.38) *
              (def.unitAtkFactor ?? 1.0) *
              defToAtk
          )
        );
        const defVal = Math.max(
          0,
          Math.round(
            ((def.baseDef ?? 8) + (avgLv - 1) * (classMod.defLvStep ?? 0.8)) *
              (1 + defDelta * (classMod.defScale ?? 0.6))
          )
        );
        const shieldRatio = def.shieldRatio ?? 0;
        const initialShield = shieldRatio > 0 ? Math.round(maxHp * shieldRatio) : 0;
        const kbCount = def.kbCount || classMod.kbCount || 3;

        const combiner = {
          uid: this.uidCounter++,
          typeId: def.id,
          isCombiner: true,
          combinerDef: def,
          fusionClass,
          lv: avgLv,
          evoStage: allMaxEvo ? 2 : 1,
          form: resultForm,
          track: 'combiner',
          isBeast: resultForm === 'beast',
          passiveId: null,
          x: anim.targetX,
          yJitter: 0,
          hp: maxHp,
          maxHp,
          shieldHp: initialShield,
          atk,
          def: defVal,
          guardChance: def.guardChance ?? 0.55,
          range: def.range,
          speed: def.speed,
          attackInterval: def.attackInterval,
          attackCd: 0.2,
          signatureCd: classMod.sigInitCd ?? 2.2,
          signatureBaseCd: def.signatureCd || classMod.sigCd || 5.6,
          attackCount: 0,
          attackAnim: 1,
          hitFlash: 0,
          aoe: Boolean(def.aoe),
          aoeRadius: def.aoeRadius || 80,
          antiAir: Boolean(def.antiAir),
          flying: Boolean(def.flying),
          slowEffect: def.slowEffect || 0,
          color: def.color,
          accent: def.accent,
          scale: def.scale,
          kbCount,
          kbRemaining: Math.max(0, kbCount - 1),
          nextKbHp: maxHp * (Math.max(0, kbCount - 1) / Math.max(1, kbCount)),
          kbTimer: 0,
          kbDuration: 0.4,
          kbVx: 0,
          kbHeight: 0,
          kbZ: 0,
          kbRot: 0,
          overdriveTimer: 2.5,
          invulnTimer: 0.9,
          dashCd: 0,
          diveCd: 0,
          diveAnim: 0,
          counterCd: 0,
          guardShieldCd: 0,
          clawCounterCd: 0,
          guardTextCd: 0,
          statusTextCd: 0,
          freezeTimer: 0,
          burnTimer: 0,
          burnDps: 0,
          burnTick: 0,
          defBreakTimer: 0,
          shockTimer: 0,
          scarStacks: 0,
          beastSoul: 0,
          beastFrenzyTimer: 0,
          linkHasteTimer: 0,
          dragoonRallyTimer: 0,
          aceResonanceTick: 0,
          survivedOnce: false,
          merging: false,
        };

        this.allies.push(combiner);
        this.combinesTriggered += 1;
        this.combinesUsedThisBattle.add(def.id);
        this.combineUseCounts[def.id] = (this.combineUseCounts[def.id] || 0) + 1;
        if (this.save) {
          this.save.totalCombines = (this.save.totalCombines || 0) + 1;
        }
        this.callbacks.onAchievementCheck?.({
          maxCombo: this.maxCombo,
          bossBreaks: this.bossBreaks,
          kbMode: this.kbMode,
          combinesTriggered: this.combinesTriggered,
        });

        // Class-specific heroic arrival shockwave, knockback & aura burst around fusion point!
        const arrivalY = def.flying ? ay - 12 : gy - 54;
        const arrivalRadius = classMod.arrivalRadius ?? 185;
        const arrivalKb = classMod.arrivalKb ?? 1.15;
        const arrivalDmg = Math.round(atk * (classMod.arrivalMult ?? 1.15));
        for (const e of this.enemies) {
          if (e.hp > 0 && Math.abs(e.x - anim.targetX) <= arrivalRadius) {
            if (classMod.arrivalArmorBreak > 0) {
              e.armorBreakTimer = Math.max(e.armorBreakTimer || 0, classMod.arrivalArmorBreak);
            }
            this.applyKnockback(e, 'enemy', arrivalKb);
            this.damageEnemy(e, arrivalDmg, def.accent, true, false, false, false, true);
          }
        }
        if (classMod.arrivalHasteDuration > 0) {
          for (const mate of this.allies) {
            if (mate.hp > 0 && Math.abs(mate.x - anim.targetX) <= arrivalRadius + 40) {
              mate.linkHasteTimer = Math.max(mate.linkHasteTimer || 0, classMod.arrivalHasteDuration);
            }
          }
        }

        sound.combineFinish();
        this.triggerShake(14, 0.36);
        this.spawnShockwave(anim.targetX, arrivalY, '#facc15', 155);
        this.spawnShockwave(anim.targetX, arrivalY, def.accent, 112);
        this.spawnExplosion(anim.targetX, arrivalY, '#fde047', 20);
        this.spawnText(anim.targetX, arrivalY - 82, `✨ ${def.name} 降臨！`, '#fde047', 23);

        if (this.save?.settings?.cannonCutin !== false) {
          this.combineBanner = { def, timer: 0.78, duration: 0.78 };
        }

        // Rival Clash Easter Egg if Yokai Combiner Boss is on field!
        if (this.enemies.some((e) => e.hp > 0 && (e.isGattai || e.typeId === 'yokai_gattai'))) {
          this.spawnShockwave(anim.targetX + 60, arrivalY, '#38e8ff', 135);
          this.spawnText(anim.targetX + 45, arrivalY - 112, '⚡ 巨神對決！', '#38e8ff', 22);
        }
        this.emitHud();
      } else {
        remaining.push(anim);
      }
    }
    this.allyCombineAnims = remaining;
  }

  triggerCombinerSignature(a, target) {
    const gy = this.renderer?.groundY || 320;
    const ay = this.renderer?.airY || 145;
    const vs = this.getAllyVisualScale(a);
    const mx = a.x + Math.round(20 * vs);
    const hoverLift = !a.flying && a.typeId === 'combine_jadewyvern' ? 14 : 0;
    const uy = a.flying ? ay - 14 : gy - Math.round(44 * vs) - hoverLift;
    const ty = (target.flying ? ay - 12 : gy - 38) - (target.kbZ || 0);
    const auraMult = this.getAceAuraMult(a);
    const classMod = COMBINER_CLASS_MODS[a.fusionClass] || COMBINER_CLASS_MODS.human_human;
    const frenzyMult = this.reactorTimer > 0 && a.beastFrenzyTimer > 0 ? 1.25 : 1.0;
    const sigDmg = Math.round(a.atk * auraMult * frenzyMult * (classMod.sigMult ?? 1.55));

    if (a.typeId === 'combine_aegisblade') {
      // 聖藍斷空斬: restore shield + shockwave pushback + giant ice-cyan sword wave!
      a.shieldHp = Math.min(a.maxHp, (a.shieldHp || 0) + Math.round(a.maxHp * 0.22));
      sound.slash();
      sound.shieldHit();
      this.spawnShockwave(a.x + 24, gy - 48, '#38e8ff', 110);
      pushCapped(this.slashes, {
        kind: 'aegis_cleave',
        x: a.x + 68,
        y: gy - 54,
        dir: 1,
        radius: 68,
        color: '#38e8ff',
        accent: '#1d4ed8',
        life: 0.28,
        maxLife: 0.28,
      }, MAX_SLASHES);
      pushCapped(this.beams, {
        kind: 'sword_wave',
        x1: mx,
        y1: uy,
        x2: Math.min(955, a.x + 215),
        y2: uy,
        color: '#38e8ff',
        width: 18,
        life: 0.28,
        maxLife: 0.28,
      }, MAX_BEAMS);
      for (const e of this.enemies) {
        if (e.hp > 0 && e.x >= a.x - 24 && e.x <= a.x + 215) {
          if (!e.flying && Math.abs(e.x - a.x) <= 115) this.applyKnockback(e, 'enemy', 0.9);
          this.damageEnemy(e, sigDmg, '#38e8ff', true, false, false, false, true);
        }
      }
      this.spawnText(a.x, uy - 54, '⚔️ 聖藍斷空斬！', '#38e8ff', 17);
      return;
    }

    if (a.typeId === 'combine_railcannon') {
      // 赤核貫星砲: 4-target piercing lime laser + dual molten shoulder rockets leaving armor-breaking True DoT fire!
      sound.laser();
      this.spawnMuzzleFlash(mx + 10, uy, '#84cc16', 26, 0.24);
      pushCapped(this.beams, {
        x1: mx,
        y1: uy,
        x2: Math.min(955, Math.max(target.x + 120, a.x + 320)),
        y2: ty,
        color: '#84cc16',
        width: 16,
        life: 0.3,
        maxLife: 0.3,
      }, MAX_BEAMS);
      const pierced = this.enemies
        .filter((e) => e.hp > 0 && e.x >= a.x - 10 && e.x <= a.x + 340)
        .sort((x, y) => x.x - y.x)
        .slice(0, 4);
      for (const e of pierced) {
        e.markedTimer = Math.max(e.markedTimer || 0, 5.0);
        this.damageEnemy(e, Math.round(sigDmg * 0.8), '#84cc16', true, false, false, false, true);
      }
      for (let i = 0; i < 2; i++) {
        const dropX = Math.min(935, target.x + (i === 0 ? -24 : 36));
        this.projectiles.push({
          side: 'ally',
          kind: 'cluster_warhead',
          x0: mx - 6,
          y0: uy - 24,
          x1: dropX,
          y1: gy - 30,
          x: mx - 6,
          y: uy - 24,
          angle: -0.45,
          arcHeight: 82 + i * 16,
          elapsed: 0,
          duration: 0.34 + i * 0.06,
          radius: 7.5,
          color: '#ea580c',
          accent: '#ff4d1a',
          smoke: true,
          dmg: Math.round(sigDmg * 0.45),
          isCrit: false,
          aoe: true,
          aoeRadius: 105,
          antiAir: false,
          slowEffect: 0,
          spawnFire: true,
          fireRadius: 108,
          fireTickRatio: 0.24,
          fireDuration: 2.7,
          fireArmorBreak: true,
          fireArmorBreakDuration: 2.5,
          fromCombiner: true,
          targetUid: target.uid,
          hitBase: false,
        });
      }
      this.spawnText(a.x, uy - 54, '💥 赤核貫星砲！', '#bef264', 17);
      return;
    }

    if (a.typeId === 'combine_skywing') {
      // 輝星電羽雨: 4-target aurora feathers + magenta-gold starlight chain lightning slowing enemies!
      sound.laser();
      a.diveAnim = 1;
      this.spawnShockwave(mx, uy, '#f042c8', 82);
      const targets = this.enemies
        .filter((e) => e.hp > 0 && e.x >= a.x - 40 && e.x <= a.x + 330)
        .sort((x, y) => x.x - y.x)
        .slice(0, 4);
      let prevX = mx;
      let prevY = uy;
      for (const e of targets) {
        const ey = (e.flying ? ay - 12 : gy - 36) - (e.kbZ || 0);
        pushCapped(this.chainArcs, {
          x1: prevX,
          y1: prevY,
          x2: e.x,
          y2: ey,
          color: '#f042c8',
          life: 0.28,
          maxLife: 0.28,
        }, MAX_CHAIN_ARCS);
        e.slowTimer = Math.max(e.slowTimer || 0, 3.2);
        this.damageEnemy(e, Math.round(sigDmg * 0.8), '#f042c8', true, false, false, false, true);
        prevX = e.x;
        prevY = ey;
      }
      this.spawnText(a.x, uy - 48, '⚡ 輝星電羽雨！', '#f9a8d4', 17);
      return;
    }

    if (a.typeId === 'combine_magmasaur') {
      // 熔岩破城衝 (beast_beast): armored tri-horn ram charge + 3-missile volcanic salvo leaving True DoT fire!
      const destX = Math.max(a.x, Math.min(920, Math.min(a.x + 135, target.x - 24)));
      if (destX > a.x + 10) {
        this.recordAfterimages(a, destX);
        a.x = destX;
      }
      sound.explosion();
      sound.shieldHit();
      this.triggerShake(10, 0.24);
      this.spawnShockwave(a.x + 32, gy - 44, '#ffb703', 130);
      this.spawnShockwave(a.x + 32, gy - 44, '#d9531e', 94);
      pushCapped(this.slashes, {
        kind: 'magma_fissure',
        x: a.x + 56,
        y: gy - 12,
        dir: 1,
        radius: 62,
        color: '#ffb703',
        accent: '#d9531e',
        life: 0.3,
        maxLife: 0.3,
      }, MAX_SLASHES);
      const ramDmg = Math.round(sigDmg * 0.7);
      for (const e of this.enemies) {
        if (e.hp > 0 && !e.flying && Math.abs(e.x - a.x) <= 135) {
          e.armorBreakTimer = Math.max(e.armorBreakTimer || 0, 4.0);
          this.applyKnockback(e, 'enemy', 1.15);
          this.damageEnemy(e, ramDmg, '#ffb703', true, false, false, false, true);
        }
      }
      const magmaFireTick = Math.max(6, Math.round(a.atk * auraMult * frenzyMult * 0.125));
      for (let i = 0; i < 3; i++) {
        const dropX = Math.min(935, Math.max(a.x + 65, target.x + (i - 1) * 44));
        this.projectiles.push({
          side: 'ally',
          kind: 'magma_shell',
          x0: a.x + 10,
          y0: uy - 24,
          x1: dropX,
          y1: gy - 26,
          x: a.x + 10,
          y: uy - 24,
          angle: -0.45,
          arcHeight: 84 + i * 14,
          elapsed: 0,
          duration: 0.32 + i * 0.06,
          radius: 8,
          color: '#d9531e',
          accent: '#ffb703',
          smoke: true,
          dmg: Math.round(sigDmg * 0.34),
          isCrit: false,
          aoe: true,
          aoeRadius: 102,
          antiAir: false,
          slowEffect: 0,
          spawnFire: true,
          fireRadius: 102,
          fireDmgOverride: magmaFireTick,
          fireDuration: 3.0,
          fireArmorBreak: false,
          fromCombiner: true,
          targetUid: target.uid,
          hitBase: false,
        });
      }
      this.spawnText(a.x, uy - 58, '🌋 熔岩破城衝！', '#ffb703', 17);
      return;
    }

    if (a.typeId === 'combine_skyphoenix') {
      // 雷煌鳳羽雨 (beast_beast): high-altitude dive fanning thunder feathers & lightning web across up to 5 foes!
      sound.laser();
      a.diveAnim = 1;
      this.spawnShockwave(mx, uy, '#f2b705', 96);
      this.spawnShockwave(mx, uy, '#e11d8a', 68);
      const targets = this.enemies
        .filter((e) => e.hp > 0 && e.x >= a.x - 40 && e.x <= a.x + 340)
        .sort((x, y) => x.x - y.x)
        .slice(0, 5);
      let prevX = mx;
      let prevY = uy;
      for (const e of targets) {
        const ey = (e.flying ? ay - 12 : gy - 36) - (e.kbZ || 0);
        pushCapped(this.chainArcs, {
          x1: prevX,
          y1: prevY,
          x2: e.x,
          y2: ey,
          color: '#e11d8a',
          life: 0.3,
          maxLife: 0.3,
        }, MAX_CHAIN_ARCS);
        pushCapped(this.beams, {
          kind: 'lightning',
          x1: mx,
          y1: uy,
          x2: e.x,
          y2: ey,
          color: '#f2b705',
          accent: '#e11d8a',
          width: 4.5,
          life: 0.22,
          maxLife: 0.22,
        }, MAX_BEAMS);
        e.wildPressureTimer = Math.max(e.wildPressureTimer || 0, 4.0);
        e.slowTimer = Math.max(e.slowTimer || 0, 3.0);
        const airBonus = e.flying ? 1.22 : 1.0;
        this.damageEnemy(e, Math.round(sigDmg * 0.72 * airBonus), '#f2b705', true, false, false, false, true);
        prevX = e.x;
        prevY = ey;
      }
      this.spawnText(a.x, uy - 50, '⚡ 雷煌鳳羽雨！', '#fde047', 17);
      return;
    }

    if (a.typeId === 'combine_jadewyvern') {
      // 疾電貫空砲 (beast_beast): full-charge shoulder EM sniper rail beam piercing 420px (up to 5 foes)!
      sound.laser();
      this.spawnMuzzleFlash(mx + 12, uy - 10, '#a3e635', 28, 0.24);
      this.spawnShockwave(mx + 6, uy - 8, '#0f9d7a', 76);
      const beamEndX = Math.min(955, a.x + 420);
      pushCapped(this.beams, {
        kind: 'jade_rail',
        x1: mx + 10,
        y1: uy - 10,
        x2: beamEndX,
        y2: ty,
        color: '#a3e635',
        width: 11,
        life: 0.32,
        maxLife: 0.32,
      }, MAX_BEAMS);
      const pierced = this.enemies
        .filter((e) => e.hp > 0 && e.x >= a.x - 10 && e.x <= a.x + 420)
        .sort((x, y) => x.x - y.x)
        .slice(0, 5);
      for (const e of pierced) {
        e.markedTimer = Math.max(e.markedTimer || 0, 5.0);
        e.armorBreakTimer = Math.max(e.armorBreakTimer || 0, 3.5);
        const airBonus = e.flying ? 1.3 : 1.0;
        this.damageEnemy(e, Math.round(sigDmg * 0.96 * airBonus), '#a3e635', true, false, false, false, true);
      }
      this.spawnText(a.x, uy - 56, '⚡ 疾電貫空砲！', '#a3e635', 17);
      return;
    }

    if (a.typeId === 'combine_dragoon') {
      // 紅蓮龍騎斬 (beast_human): mounted charge up to 220px (invuln 0.45s + 12% shield) + slam + grand cross slash + link haste!
      const destX = Math.max(a.x, Math.min(925, Math.min(a.x + 220, target.x - 24)));
      if (destX > a.x + 8) {
        this.recordAfterimages(a, destX);
        a.x = destX;
      }
      a.invulnTimer = Math.max(a.invulnTimer || 0, 0.45);
      a.shieldHp = Math.min(a.maxHp, (a.shieldHp || 0) + Math.round(a.maxHp * 0.12));
      a.linkHasteTimer = Math.max(a.linkHasteTimer || 0, 3.0);
      for (const mate of this.allies) {
        if (mate.hp > 0 && mate.uid !== a.uid && Math.abs(mate.x - a.x) <= 180) {
          mate.dragoonRallyTimer = Math.max(mate.dragoonRallyTimer || 0, 3.0);
        }
      }
      sound.slash();
      sound.shieldHit();
      this.spawnShockwave(a.x + 18, gy - 44, '#38f6ff', 112);
      pushCapped(this.slashes, {
        kind: 'dragon_horn_thrust',
        x: a.x + 44,
        y: gy - 34,
        dir: 1,
        radius: 56,
        color: '#dc2638',
        accent: '#38f6ff',
        life: 0.24,
        maxLife: 0.24,
      }, MAX_SLASHES);
      pushCapped(this.slashes, {
        kind: 'samurai_crescent',
        x: a.x + 56,
        y: gy - 50,
        dir: 1,
        radius: 68,
        color: '#38f6ff',
        accent: '#dc2638',
        life: 0.28,
        maxLife: 0.28,
      }, MAX_SLASHES);
      const mountDmg = Math.round(sigDmg * 0.42);
      const slashDmg = Math.round(sigDmg * 0.73);
      for (const e of this.enemies) {
        if (e.hp > 0 && !e.flying && Math.abs(e.x - a.x) <= 105) {
          this.applyKnockback(e, 'enemy', 0.85);
          this.damageEnemy(e, mountDmg, '#dc2638', false, false, false, false, true);
          if (e.hp > 0) {
            this.damageEnemy(e, slashDmg, '#38f6ff', true, false, false, false, true);
          }
        }
      }
      this.spawnText(a.x, uy - 54, '⚔️ 紅蓮龍騎斬！', '#38f6ff', 17);
      return;
    }

    if (a.typeId === 'combine_rexarmor') {
      // 暴龍碎星砲 (beast_human): T-Rex jaw 4-target armor-break beam + 2 shoulder fire missiles + 3s link haste!
      a.linkHasteTimer = Math.max(a.linkHasteTimer || 0, 3.0);
      sound.laser();
      this.spawnMuzzleFlash(mx + 10, uy, '#a8e024', 24, 0.22);
      pushCapped(this.beams, {
        kind: 'pulse_twin',
        x1: mx + 6,
        y1: uy,
        x2: Math.min(955, Math.max(target.x + 110, a.x + 300)),
        y2: ty,
        color: '#a8e024',
        width: 11,
        life: 0.28,
        maxLife: 0.28,
      }, MAX_BEAMS);
      const pierced = this.enemies
        .filter((e) => e.hp > 0 && e.x >= a.x - 10 && e.x <= a.x + 300)
        .sort((x, y) => x.x - y.x)
        .slice(0, 4);
      for (const e of pierced) {
        e.markedTimer = Math.max(e.markedTimer || 0, 5.0);
        e.armorBreakTimer = Math.max(e.armorBreakTimer || 0, 3.0);
        this.damageEnemy(e, Math.round(sigDmg * 0.72), '#a8e024', true, false, false, false, true);
      }
      for (let i = 0; i < 2; i++) {
        const dropX = Math.min(935, target.x + (i === 0 ? -20 : 34));
        this.projectiles.push({
          side: 'ally',
          kind: 'dino_fang_missile',
          x0: mx - 6,
          y0: uy - 22,
          x1: dropX,
          y1: gy - 28,
          x: mx - 6,
          y: uy - 22,
          angle: -0.42,
          arcHeight: 76 + i * 14,
          elapsed: 0,
          duration: 0.32 + i * 0.05,
          radius: 7,
          color: '#e85d04',
          accent: '#ffb703',
          smoke: true,
          dmg: Math.round(sigDmg * 0.4),
          isCrit: false,
          aoe: true,
          aoeRadius: 96,
          antiAir: false,
          slowEffect: 0,
          spawnFire: true,
          fireRadius: 96,
          fireTickRatio: 0.22,
          fireDuration: 2.2,
          fireArmorBreak: false,
          fromCombiner: true,
          targetUid: target.uid,
          hitBase: false,
        });
      }
      this.spawnText(a.x, uy - 54, '🦖 暴龍碎星砲！', '#a8e024', 17);
      return;
    }

    if (a.typeId === 'combine_hawkpaladin') {
      // 翔翼雷槍衝 (beast_human): restore 18% self shield + 10% shield to ground allies below (180px) + diving lance burst + 3s link haste!
      a.shieldHp = Math.min(a.maxHp, (a.shieldHp || 0) + Math.round(a.maxHp * 0.18));
      a.linkHasteTimer = Math.max(a.linkHasteTimer || 0, 3.0);
      a.diveAnim = 1;
      for (const mate of this.allies) {
        if (mate.hp > 0 && !mate.flying && Math.abs(mate.x - a.x) <= 180) {
          mate.shieldHp = Math.min(mate.maxHp, (mate.shieldHp || 0) + Math.round(mate.maxHp * 0.1));
        }
      }
      sound.shieldHit();
      sound.slash();
      this.spawnShockwave(a.x, uy, '#f2b705', 86);
      this.spawnShockwave(target.x, ty, '#7c3aed', 135);
      pushCapped(this.beams, {
        kind: 'lightning',
        x1: mx,
        y1: uy,
        x2: target.x,
        y2: ty,
        color: '#7c3aed',
        accent: '#38bdf8',
        width: 7,
        life: 0.26,
        maxLife: 0.26,
      }, MAX_BEAMS);
      pushCapped(this.slashes, {
        kind: 'thunder_lance',
        x: target.x,
        y: ty,
        dir: 1,
        radius: 62,
        color: '#0369a1',
        accent: '#7c3aed',
        life: 0.26,
        maxLife: 0.26,
      }, MAX_SLASHES);
      for (const e of this.enemies) {
        if (e.hp > 0 && Math.abs(e.x - target.x) <= 140) {
          const airBonus = e.flying ? 1.22 : 1.0;
          this.applyKnockback(e, 'enemy', 0.95);
          this.damageEnemy(e, Math.round(sigDmg * 1.05 * airBonus), '#7c3aed', true, false, false, false, true);
        }
      }
      this.spawnText(a.x, uy - 50, '🦅 翔翼雷槍衝！', '#c4b5fd', 17);
    }
  }

  resolveProjectileImpact(p) {
    if (!this.running) return;
    if (p.side === 'ally') {
      if (p.spawnFire) {
        const fireTickDmg = p.fireDmgOverride > 0
          ? p.fireDmgOverride
          : Math.round(p.dmg * (p.fireTickRatio ?? 0.34));
        this.spawnFireZone(
          p.x1,
          fireTickDmg,
          p.fireRadius || 76,
          Boolean(p.fireArmorBreak),
          p.fireDuration ?? 3.0,
          Boolean(p.fromCannon),
          p.fireArmorBreakDuration ?? 2.0,
          Boolean(p.fromCombiner)
        );
      }
      if (p.aoe) {
        if (p.kind === 'star_nova') {
          sound.explosion();
          this.spawnShockwave(p.x1, p.y1, '#facc15', p.aoeRadius * 0.92);
          this.spawnShockwave(p.x1, p.y1, '#38bdf8', p.aoeRadius * 0.56);
          this.spawnExplosion(p.x1, p.y1, '#facc15', 14);
          this.spawnExplosion(p.x1, p.y1, '#38bdf8', 7);
        } else if (p.kind === 'plasma_orb' || p.kind === 'astral_plume') {
          this.spawnShockwave(p.x1, p.y1, p.color || '#a855f7', p.aoeRadius * 0.85);
          this.spawnExplosion(p.x1, p.y1, p.accent || '#67e8f9', 9);
        } else if (p.kind === 'prism_dart' || p.kind === 'phoenix_plume') {
          this.spawnShockwave(p.x1, p.y1, p.accent || '#f042c8', p.aoeRadius * 0.82);
          this.spawnExplosion(p.x1, p.y1, p.color || '#facc15', 10);
          this.spawnExplosion(p.x1, p.y1, p.accent || '#f042c8', 6);
        } else if (p.kind === 'volcano_boulder' || p.kind === 'cluster_warhead' || p.kind === 'dino_fang_missile') {
          sound.explosion();
          this.spawnShockwave(p.x1, p.y1, p.accent || '#ffb703', p.aoeRadius * 0.9);
          this.spawnShockwave(p.x1, p.y1, p.color || '#d9531e', p.aoeRadius * 0.55);
          this.spawnExplosion(p.x1, p.y1, p.color || '#ea580c', 12);
          this.spawnExplosion(p.x1, p.y1, p.accent || '#fde047', 6);
        } else {
          sound.explosion();
          this.spawnShockwave(p.x1, p.y1, p.color, p.aoeRadius * 0.85);
          this.spawnExplosion(p.x1, p.y1, p.color, 11);
        }
        const primary = this.enemies.find((e) => e.uid === p.targetUid && e.hp > 0);
        this.enemies.forEach((e) => {
          if (e.hp > 0 && Math.abs(e.x - p.x1) <= p.aoeRadius && (p.antiAir || !e.flying)) {
            this.damageEnemy(e, p.dmg, p.color, Boolean(p.isCrit), Boolean(p.isCrit), false, false, Boolean(p.fromCombiner));
            if (p.slowEffect > 0) this.applyEnemySlow(e, p.slowEffect);
          }
        });
        if (p.chainJumps > 0) {
          this.triggerChainLightning(p.x1, p.y1, primary || null, Math.round(p.dmg * 0.85), p.chainJumps, p.slowEffect || 2.5, '#c084fc', false, Boolean(primary));
        }
        if (p.isCrit && primary) this.triggerCritEffects(primary, p.dmg, false);
        if (p.hitBase) {
          this.damageEnemyBase(p.dmg, false);
        }
      } else {
        const target = this.enemies.find((e) => e.uid === p.targetUid && e.hp > 0);
        if (target) {
          if (p.applyMark) target.markedTimer = Math.max(target.markedTimer || 0, 4.5);
          this.damageEnemy(target, p.dmg, p.color, Boolean(p.isCrit), Boolean(p.isCrit), false, false, Boolean(p.fromCombiner));
          if (p.slowEffect > 0) target.slowTimer = Math.max(target.slowTimer, p.slowEffect);
          if (p.isCrit) this.triggerCritEffects(target, p.dmg, false);

          // Piercing Bolt: hits 1 extra enemy behind primary target
          if (p.pierceBehind) {
            const behind = this.enemies
              .filter((e) => e.uid !== target.uid && e.hp > 0 && e.x > target.x && e.x - target.x <= 150)
              .sort((x, y) => x.x - y.x)[0];
            if (behind) {
              const gy = this.renderer?.groundY || 320;
              const ay = this.renderer?.airY || 145;
              const by = (behind.flying ? ay - 12 : gy - 36) - (behind.kbZ || 0);
              pushCapped(this.beams, { x1: target.x, y1: p.y1, x2: behind.x, y2: by, color: p.accent || '#bef264', width: 3.5, life: 0.16, maxLife: 0.16 }, MAX_BEAMS);
              behind.markedTimer = Math.max(behind.markedTimer || 0, 4.5);
              this.damageEnemy(behind, Math.round(p.dmg * (p.pierceRatio ?? 0.75)), p.color, false, false, false, false, Boolean(p.fromCombiner));
            }
          }
        } else if (p.hitBase) {
          this.damageEnemyBase(p.dmg, false);
        }
        this.spawnExplosion(p.x1, p.y1, p.accent || p.color, p.kind === 'pulse_bolt' ? 5 : 6);
      }
    } else {
      // Enemy projectile impact
      if (p.spawnEnemyFire) {
        pushCapped(this.enemyFireZones, {
          x: p.x1,
          radius: 68,
          dps: Math.max(12, Math.round(p.dmg * 0.24)),
          life: 2.6,
          maxLife: 2.6,
          tickTimer: 0.35,
        }, 6);
      }
      const gy = this.renderer?.groundY || 320;
      const ay = this.renderer?.airY || 145;
      if (p.aoe) {
        sound.explosion();
        const blastColor = p.kind === 'mortar_shell' ? (p.accent || '#fde047') : (p.accent || p.color);
        const sparkColor = p.kind === 'mortar_shell'
          ? (p.accent || '#fde047')
          : p.kind === 'crimson_bomb' && p.color === '#dc2626'
            ? (p.accent || '#ffb300')
            : (p.accent || p.color);
        this.spawnShockwave(p.x1, p.y1, blastColor, p.aoeRadius * 0.8);
        this.spawnExplosion(p.x1, p.y1, sparkColor, 9);
        const attackerRef = p.attacker || (p.armorPierce ? { armorPierce: p.armorPierce } : null);
        this.allies.forEach((a) => {
          if (a.hp > 0 && Math.abs(a.x - p.x1) <= p.aoeRadius && (p.antiAir !== false || !a.flying)) {
            this.damageAlly(a, p.dmg, attackerRef);
            this.applyYokaiDebuffs(a, p, gy, ay);
          }
        });
        if (p.hitBase) this.damagePlayerBase(p.dmg, { armorPierce: p.armorPierce || 0 });
      } else {
        const target = this.allies.find((a) => a.uid === p.targetUid && a.hp > 0);
        const attackerRef = p.attacker || (p.armorPierce ? { armorPierce: p.armorPierce } : null);
        if (target) {
          this.damageAlly(target, p.dmg, attackerRef);
          this.applyYokaiDebuffs(target, p, gy, ay);
          if (p.kind === 'siphon_orb' && p.attacker && p.attacker.hp > 0 && (p.energyDrain || 0) > 0) {
            const capLeft = Math.max(0, (p.attacker.energyDrainCap || 120) - (p.attacker.stolenEnergy || 0));
            const drained = Math.min(p.energyDrain, Math.floor(this.energy), capLeft);
            if (drained > 0) {
              this.energy = Math.max(0, this.energy - drained);
              p.attacker.stolenEnergy = (p.attacker.stolenEnergy || 0) + drained;
              pushCapped(this.cosmicLinks, {
                kind: 'siphon',
                x1: target.x,
                y1: (target.flying ? ay : gy) - 34,
                x2: p.attacker.x,
                y2: (p.attacker.flying ? ay : gy) - 34,
                color: '#ff70a6',
                life: 0.55,
                maxLife: 0.55,
              }, 16);
              this.spawnText(target.x, (target.flying ? ay : gy) - 58, `-${drained}⚡`, '#ff70a6', 14);
            }
          }
        } else if (p.hitBase) {
          this.damagePlayerBase(p.dmg, { armorPierce: p.armorPierce || 0 });
          if (p.kind === 'siphon_orb' && p.attacker && p.attacker.hp > 0 && (p.energyDrain || 0) > 0) {
            const capLeft = Math.max(0, (p.attacker.energyDrainCap || 120) - (p.attacker.stolenEnergy || 0));
            const drained = Math.min(p.energyDrain, Math.floor(this.energy), capLeft);
            if (drained > 0) {
              this.energy = Math.max(0, this.energy - drained);
              p.attacker.stolenEnergy = (p.attacker.stolenEnergy || 0) + drained;
              pushCapped(this.cosmicLinks, {
                kind: 'siphon',
                x1: 78,
                y1: gy - 60,
                x2: p.attacker.x,
                y2: (p.attacker.flying ? ay : gy) - 34,
                color: '#ff70a6',
                life: 0.55,
                maxLife: 0.55,
              }, 16);
              this.spawnText(78, gy - 84, `-${drained}⚡`, '#ff70a6', 14);
            }
          }
        }
        this.spawnExplosion(p.x1, p.y1, p.accent || p.color, 6);
      }
    }
  }

  performAllyAttack(a, target) {
    const gy = this.renderer?.groundY || 320;
    const ay = this.renderer?.airY || 145;
    const vs = this.getAllyVisualScale(a);
    const mx = a.x + Math.round(16 * vs);
    const zeroGLift = !a.flying && this.isZeroGravity() ? 36 : 0;
    const hoverLift = !a.flying ? (a.typeId === 'ace' ? 16 : a.typeId === 'combine_jadewyvern' ? 14 : 0) : 0;
    const uy = a.flying ? ay - 12 : gy - Math.round(42 * vs) - hoverLift - zeroGLift;
    const ty = (target.flying ? ay - 12 : gy - 36) - (target.kbZ || 0);
    const auraMult = this.getAceAuraMult(a);
    const isCrit = this.reactorTimer > 0 && this.rollCrit();
    let formBonusMult = 1;
    // Beast passive: Scar Retaliation consumes rage stacks for burst damage
    if (a.passiveId === 'scar_retaliation' && (a.scarStacks || 0) > 0) {
      formBonusMult += a.scarStacks * 0.18;
      a.scarStacks = 0;
      this.spawnText(a.x, uy - 24, '🔥 反噬！', '#fb923c', 14);
    }
    // Beast passive: Predator Instinct deals +25% vs wounded targets (<60% HP) & heals 4% max HP
    if (a.passiveId === 'predator_instinct' && target.maxHp > 0 && target.hp / target.maxHp < 0.6) {
      formBonusMult += 0.25;
      const heal = Math.max(2, Math.round(a.maxHp * 0.04));
      a.hp = Math.min(a.maxHp, a.hp + heal);
    }
    // Beast passive: Wild Pressure inflicts +20% vulnerability for 3s
    if (a.passiveId === 'wild_pressure') {
      target.wildPressureTimer = Math.max(target.wildPressureTimer || 0, 3.0);
    }
    // Beast Soul frenzy: +30% attack for native beasts, +25% attack for beast_beast combiners
    if (a.beastFrenzyTimer > 0) {
      formBonusMult *= a.isCombiner ? 1.25 : 1.3;
    }
    const rawAtk = a.atk * auraMult * formBonusMult * (isCrit ? 1.65 : 1);
    const effAtk = this.reactorTimer > 0 ? Math.round(rawAtk) : Math.max(1, Math.round(a.atk * 0.25));

    // Helper: c2b Drone Duplication extra homing plasma bolt for ranged/flying units
    const maybeSpawnExtraHomingBolt = () => {
      const c2bRank = this.talentRank('c2b');
      if (c2bRank <= 0 || this.reactorTimer <= 0) return;
      const chance = c2bRank === 1 ? 0.2 : c2bRank === 2 ? 0.35 : 0.5;
      if (Math.random() < chance) {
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
          duration: 0.22,
          radius: 4.5,
          color: '#67e8f9',
          accent: '#a855f7',
          smoke: false,
          dmg: Math.max(8, Math.round(effAtk * 0.6)),
          aoe: false,
          aoeRadius: 0,
          antiAir: true,
          slowEffect: 0,
          targetUid: target.uid,
          hitBase: false,
        });
      }
    };

    if (a.typeId === 'combine_aegisblade') {
      // Pure melee sword-and-shield titan: royal broadsword crescent cleave + hex aegis barrier wave!
      sound.slash();
      this.spawnMuzzleFlash(mx + 6, uy, '#38e8ff', 24, 0.2);
      pushCapped(this.slashes, {
        kind: 'aegis_cleave',
        x: target.x - 6,
        y: ty,
        dir: 1,
        radius: 56,
        color: '#38e8ff',
        accent: '#1d4ed8',
        life: 0.24,
        maxLife: 0.24,
      }, MAX_SLASHES);
      for (const e of this.enemies) {
        if (e.hp > 0 && !e.flying && Math.abs(e.x - target.x) <= a.aoeRadius) {
          this.damageEnemy(e, effAtk, '#38e8ff', isCrit, isCrit, false, false, true);
        }
      }
      return;
    }

    if (a.typeId === 'combine_railcannon') {
      // Pure ranged artillery-sniper titan: EM rail_slug (0.58x) + twin-thruster cluster_warhead (0.47x, True DoT fire 0.24x / 2.7s)!
      sound.laser();
      this.spawnMuzzleFlash(mx + 8, uy, '#84cc16', 22, 0.18);
      target.markedTimer = Math.max(target.markedTimer || 0, 4.5);
      this.projectiles.push({
        side: 'ally',
        kind: 'rail_slug',
        x0: mx + 6,
        y0: uy,
        x1: target.x,
        y1: ty,
        x: mx + 6,
        y: uy,
        angle: 0,
        arcHeight: 0,
        elapsed: 0,
        duration: 0.16,
        radius: 7,
        color: '#ea580c',
        accent: '#bef264',
        smoke: false,
        dmg: Math.round(effAtk * 0.58),
        isCrit,
        aoe: false,
        aoeRadius: 0,
        antiAir: true,
        slowEffect: 0,
        applyMark: true,
        pierceBehind: true,
        pierceRatio: 0.75,
        fromCombiner: true,
        targetUid: target.uid,
        hitBase: false,
      });
      this.projectiles.push({
        side: 'ally',
        kind: 'cluster_warhead',
        x0: mx - 4,
        y0: uy - 22,
        x1: target.x,
        y1: ty,
        x: mx - 4,
        y: uy - 22,
        angle: -0.4,
        arcHeight: 74,
        elapsed: 0,
        duration: 0.34,
        radius: 7.2,
        color: '#ea580c',
        accent: '#ff4d1a',
        smoke: true,
        dmg: Math.round(effAtk * 0.47),
        isCrit: false,
        aoe: true,
        aoeRadius: a.aoeRadius || 96,
        antiAir: target.flying,
        slowEffect: 0,
        spawnFire: !target.flying,
        fireRadius: 96,
        fireTickRatio: 0.24,
        fireDuration: 2.7,
        fireArmorBreak: false,
        fromCombiner: true,
        targetUid: target.uid,
        hitBase: false,
      });
      return;
    }

    if (a.typeId === 'combine_skywing') {
      // Pure aerial twin-cannon + star-wing prism titan: crystalline prism_dart volley (2x 0.53x, 1.05x anti-air, 2.8s slow)!
      sound.laser();
      this.spawnMuzzleFlash(mx + 6, uy - 4, '#f042c8', 20, 0.18);
      const airBonus = target.flying ? 1.05 : 1.0;
      for (let i = 0; i < 2; i++) {
        this.projectiles.push({
          side: 'ally',
          kind: 'prism_dart',
          x0: mx + 4,
          y0: uy - 8 + i * 12,
          x1: target.x,
          y1: ty,
          x: mx + 4,
          y: uy - 8 + i * 12,
          angle: 0,
          arcHeight: i === 0 ? 14 : 6,
          elapsed: 0,
          duration: 0.18,
          radius: 6.2,
          color: '#9333ea',
          accent: '#f042c8',
          glow: 'rgba(240, 66, 200, 0.38)',
          smoke: false,
          dmg: Math.round(effAtk * 0.53 * airBonus),
          isCrit: isCrit && i === 0,
          aoe: true,
          aoeRadius: 68,
          antiAir: true,
          slowEffect: a.slowEffect || 2.8,
          fromCombiner: true,
          targetUid: target.uid,
          hitBase: false,
        });
      }
      return;
    }

    if (a.typeId === 'combine_magmasaur') {
      // 熔岩帝王龍 (beast_beast): dual-range! <=95px tri_horn_crush ram (0.82x + armorBreak 3s + KB 0.65) + volcano_boulder (0.42x); >95px magma_shell (0.80x) + volcano_boulder (0.44x)!
      const dist = Math.abs(target.x - a.x);
      const fireTick = Math.max(6, Math.round(effAtk * 0.125));
      if (dist <= 95) {
        sound.shieldHit();
        this.spawnMuzzleFlash(mx + 6, uy + 4, '#ffb703', 24, 0.2);
        pushCapped(this.slashes, {
          kind: 'tri_horn_crush',
          x: target.x - 8,
          y: gy - 38,
          dir: 1,
          radius: 56,
          color: '#d9531e',
          accent: '#ffb703',
          life: 0.24,
          maxLife: 0.24,
        }, MAX_SLASHES);
        const ramDmg = Math.round(effAtk * 0.82);
        for (const e of this.enemies) {
          if (e.hp > 0 && !e.flying && Math.abs(e.x - target.x) <= 96) {
            e.armorBreakTimer = Math.max(e.armorBreakTimer || 0, 3.0);
            this.applyKnockback(e, 'enemy', 0.65);
            this.damageEnemy(e, ramDmg, '#ffb703', isCrit, isCrit, false, false, true);
          }
        }
        this.projectiles.push({
          side: 'ally',
          kind: 'volcano_boulder',
          x0: mx - 6,
          y0: uy - 24,
          x1: Math.min(935, target.x + 18),
          y1: gy - 26,
          x: mx - 6,
          y: uy - 24,
          angle: -0.45,
          arcHeight: 68,
          elapsed: 0,
          duration: 0.3,
          radius: 7.2,
          color: '#d9531e',
          accent: '#ffb703',
          smoke: true,
          dmg: Math.round(effAtk * 0.42),
          isCrit: false,
          aoe: true,
          aoeRadius: 96,
          antiAir: false,
          slowEffect: 0,
          spawnFire: true,
          fireRadius: 96,
          fireDmgOverride: fireTick,
          fireDuration: 3.0,
          fireArmorBreak: false,
          fromCombiner: true,
          targetUid: target.uid,
          hitBase: false,
        });
      } else {
        this.spawnMuzzleFlash(mx, uy - 18, '#ffb703', 24, 0.2);
        this.projectiles.push({
          side: 'ally',
          kind: 'magma_shell',
          x0: mx,
          y0: uy - 16,
          x1: target.x,
          y1: ty,
          x: mx,
          y: uy - 16,
          angle: -0.38,
          arcHeight: 74,
          elapsed: 0,
          duration: 0.32,
          radius: 8.5,
          color: '#d9531e',
          accent: '#ffb703',
          smoke: true,
          dmg: Math.round(effAtk * 0.8),
          isCrit,
          aoe: true,
          aoeRadius: 102,
          antiAir: false,
          slowEffect: 0,
          spawnFire: true,
          fireRadius: 102,
          fireDmgOverride: fireTick,
          fireDuration: 3.0,
          fireArmorBreak: false,
          fromCombiner: true,
          targetUid: target.uid,
          hitBase: false,
        });
        this.projectiles.push({
          side: 'ally',
          kind: 'volcano_boulder',
          x0: mx - 8,
          y0: uy - 24,
          x1: Math.min(935, target.x + 22),
          y1: ty,
          x: mx - 8,
          y: uy - 24,
          angle: -0.46,
          arcHeight: 88,
          elapsed: 0,
          duration: 0.4,
          radius: 6.8,
          color: '#d9531e',
          accent: '#ffb703',
          smoke: true,
          dmg: Math.round(effAtk * 0.44),
          isCrit: false,
          aoe: true,
          aoeRadius: 96,
          antiAir: false,
          slowEffect: 0,
          spawnFire: false,
          fromCombiner: true,
          targetUid: target.uid,
          hitBase: false,
        });
      }
      return;
    }

    if (a.typeId === 'combine_skyphoenix') {
      // 雷煌朱雀 (beast_beast): twin blazing phoenix_plume volley (2x 0.48x, 1.22x anti-air) + 4 feather-bit chain (2 enemies, 0.28x, wildPressure 3s + slow 2.2s)!
      sound.laser();
      this.spawnMuzzleFlash(mx + 6, uy - 4, '#f2b705', 22, 0.18);
      const airBonus = target.flying ? 1.22 : 1.0;
      for (let i = 0; i < 2; i++) {
        this.projectiles.push({
          side: 'ally',
          kind: 'phoenix_plume',
          x0: mx + 4,
          y0: uy - 8 + i * 14,
          x1: target.x,
          y1: ty,
          x: mx + 4,
          y: uy - 8 + i * 14,
          angle: 0,
          arcHeight: i === 0 ? 12 : 4,
          elapsed: 0,
          duration: 0.16,
          radius: 6.4,
          color: '#f2b705',
          accent: '#e11d8a',
          glow: 'rgba(225, 29, 138, 0.38)',
          smoke: false,
          dmg: Math.round(effAtk * 0.48 * airBonus),
          isCrit: isCrit && i === 0,
          aoe: true,
          aoeRadius: 68,
          antiAir: true,
          slowEffect: 0,
          fromCombiner: true,
          targetUid: target.uid,
          hitBase: false,
        });
      }
      const bitDmg = Math.max(4, Math.round(effAtk * 0.28));
      const chainTargets = [target];
      const secondTarget = this.enemies
        .filter((e) => e.hp > 0 && e.uid !== target.uid && Math.abs(e.x - target.x) <= 220)
        .sort((x, y) => Math.abs(x.x - target.x) - Math.abs(y.x - target.x))[0];
      if (secondTarget) chainTargets.push(secondTarget);
      let prevX = mx;
      let prevY = uy - 10;
      for (const ct of chainTargets) {
        if (ct.hp <= 0) continue;
        const cty = (ct.flying ? ay - 12 : gy - 36) - (ct.kbZ || 0);
        pushCapped(this.chainArcs, {
          x1: prevX,
          y1: prevY,
          x2: ct.x,
          y2: cty,
          color: '#e11d8a',
          life: 0.22,
          maxLife: 0.22,
        }, MAX_CHAIN_ARCS);
        ct.wildPressureTimer = Math.max(ct.wildPressureTimer || 0, 3.0);
        this.applyEnemySlow(ct, a.slowEffect || 2.2);
        this.damageEnemy(ct, bitDmg, '#e11d8a', false, false, false, false, true);
        prevX = ct.x;
        prevY = cty;
      }
      return;
    }

    if (a.typeId === 'combine_jadewyvern') {
      // 翡翠雷翼龍 (beast_beast): <=78px wyvern_tail_whip sweep (1.00x + KB 0.55); ranged jade_rail EM sniper beam (0.92x, anti-air 1.30x, mark 4.5s, pierce 1 behind 0.75x)!
      const dist = Math.abs(target.x - a.x);
      if (!target.flying && dist <= 78) {
        sound.slash();
        this.spawnMuzzleFlash(mx + 4, uy + 4, '#a3e635', 20, 0.18);
        pushCapped(this.slashes, {
          kind: 'wyvern_tail_whip',
          x: target.x - 4,
          y: gy - 38,
          dir: 1,
          radius: 52,
          color: '#a3e635',
          accent: '#0f9d7a',
          life: 0.22,
          maxLife: 0.22,
        }, MAX_SLASHES);
        const tailDmg = Math.round(effAtk * 1.0);
        for (const e of this.enemies) {
          if (e.hp > 0 && !e.flying && Math.abs(e.x - a.x) <= 84) {
            this.applyKnockback(e, 'enemy', 0.55);
            this.damageEnemy(e, tailDmg, '#a3e635', isCrit, isCrit, false, false, true);
          }
        }
        return;
      }
      sound.laser();
      this.spawnMuzzleFlash(mx + 12, uy - 10, '#a3e635', 22, 0.18);
      const isWounded = target.maxHp > 0 && target.hp / target.maxHp < 0.6;
      const woundedMult = isWounded ? 1.2 : 1.0;
      const airBonus = target.flying ? 1.3 : 1.0;
      const shotDmg = Math.round(effAtk * 0.92 * airBonus * woundedMult);
      if (isWounded && this.reactorTimer > 0 && a.hp > 0 && a.hp < a.maxHp) {
        const heal = Math.max(2, Math.round(a.maxHp * 0.03));
        a.hp = Math.min(a.maxHp, a.hp + heal);
      }
      target.markedTimer = Math.max(target.markedTimer || 0, 4.5);
      pushCapped(this.beams, {
        kind: 'jade_rail',
        x1: mx + 10,
        y1: uy - 10,
        x2: target.x,
        y2: ty,
        color: '#a3e635',
        width: 5.8,
        life: 0.2,
        maxLife: 0.2,
      }, MAX_BEAMS);
      this.damageEnemy(target, shotDmg, '#a3e635', isCrit, isCrit, false, false, true);
      if (isCrit) this.triggerCritEffects(target, shotDmg, false);

      // Pierce 1 enemy behind primary target (0.75x)
      const behind = this.enemies
        .filter((e) => e.uid !== target.uid && e.hp > 0 && e.x > target.x && e.x - target.x <= 180)
        .sort((x, y) => x.x - y.x)[0];
      if (behind) {
        const by = (behind.flying ? ay - 12 : gy - 36) - (behind.kbZ || 0);
        pushCapped(this.beams, {
          kind: 'jade_rail',
          x1: target.x,
          y1: ty,
          x2: behind.x,
          y2: by,
          color: '#a3e635',
          width: 4.2,
          life: 0.18,
          maxLife: 0.18,
        }, MAX_BEAMS);
        behind.markedTimer = Math.max(behind.markedTimer || 0, 4.5);
        const behindAir = behind.flying ? 1.3 : 1.0;
        const pierceDmg = Math.round(effAtk * 0.92 * 0.75 * behindAir);
        this.damageEnemy(behind, pierceDmg, '#0f9d7a', false, false, false, false, true);
      }
      return;
    }

    if (a.typeId === 'combine_dragoon') {
      // 緋紅龍騎士 (beast_human): 2-stage combo — dragon_horn_thrust (0.42x, every 3rd hit armorBreak 2.5s) + samurai_crescent (0.60x)!
      a.attackCount = (a.attackCount || 0) + 1;
      const applyBreak = this.reactorTimer > 0 && a.attackCount % 3 === 0;
      sound.slash();
      this.spawnMuzzleFlash(mx + 6, uy, '#38f6ff', 22, 0.18);
      pushCapped(this.slashes, {
        kind: 'dragon_horn_thrust',
        x: target.x - 10,
        y: gy - 32,
        dir: 1,
        radius: 44,
        color: '#dc2638',
        accent: '#38f6ff',
        life: 0.19,
        maxLife: 0.19,
      }, MAX_SLASHES);
      pushCapped(this.slashes, {
        kind: 'samurai_crescent',
        x: target.x - 4,
        y: gy - 44,
        dir: 1,
        radius: 54,
        color: '#38f6ff',
        accent: '#dc2638',
        life: 0.23,
        maxLife: 0.23,
      }, MAX_SLASHES);
      const hornDmg = Math.round(effAtk * 0.42);
      const bladeDmg = Math.round(effAtk * 0.6);
      for (const e of this.enemies) {
        if (e.hp > 0 && !e.flying) {
          const d = Math.abs(e.x - target.x);
          if (d <= 68) {
            if (applyBreak) e.armorBreakTimer = Math.max(e.armorBreakTimer || 0, 2.5);
            this.damageEnemy(e, hornDmg, '#dc2638', false, false, false, false, true);
          }
          if (e.hp > 0 && d <= 76) {
            this.damageEnemy(e, bladeDmg, '#38f6ff', isCrit, isCrit, false, false, true);
          }
        }
      }
      return;
    }

    if (a.typeId === 'combine_rexarmor') {
      // 轟雷暴龍神 (beast_human): snapping rex_jaw_bolt (0.52x, mark 4.5s, pierce 1 behind 0.70x) + tusked dino_fang_missile (0.42x, fire 0.22x / 2.2s)!
      sound.laser();
      this.spawnMuzzleFlash(mx + 8, uy, '#a8e024', 22, 0.18);
      target.markedTimer = Math.max(target.markedTimer || 0, 4.5);
      this.projectiles.push({
        side: 'ally',
        kind: 'rex_jaw_bolt',
        x0: mx + 6,
        y0: uy,
        x1: target.x,
        y1: ty,
        x: mx + 6,
        y: uy,
        angle: 0,
        arcHeight: 0,
        elapsed: 0,
        duration: 0.16,
        radius: 7.2,
        color: '#a8e024',
        accent: '#e85d04',
        glow: 'rgba(168, 224, 36, 0.36)',
        smoke: false,
        dmg: Math.round(effAtk * 0.52),
        isCrit,
        aoe: false,
        aoeRadius: 0,
        antiAir: true,
        slowEffect: 0,
        applyMark: true,
        pierceBehind: true,
        pierceRatio: 0.7,
        fromCombiner: true,
        targetUid: target.uid,
        hitBase: false,
      });
      this.projectiles.push({
        side: 'ally',
        kind: 'dino_fang_missile',
        x0: mx - 6,
        y0: uy - 22,
        x1: target.x,
        y1: ty,
        x: mx - 6,
        y: uy - 22,
        angle: -0.4,
        arcHeight: 70,
        elapsed: 0,
        duration: 0.32,
        radius: 7,
        color: '#e85d04',
        accent: '#ffb703',
        smoke: true,
        dmg: Math.round(effAtk * 0.42),
        isCrit: false,
        aoe: true,
        aoeRadius: a.aoeRadius || 90,
        antiAir: target.flying,
        slowEffect: 0,
        spawnFire: !target.flying,
        fireRadius: 90,
        fireTickRatio: 0.22,
        fireDuration: 2.2,
        fireArmorBreak: false,
        fromCombiner: true,
        targetUid: target.uid,
        hitBase: false,
      });
      return;
    }

    if (a.typeId === 'combine_hawkpaladin') {
      // 翔鷹聖騎士 (beast_human): twin wing paladin_spear javelins (2x 0.41x, 1.22x anti-air) + every 3rd hit thunder_lance thrust (0.64x, 72px, KB 0.55)!
      a.attackCount = (a.attackCount || 0) + 1;
      sound.laser();
      this.spawnMuzzleFlash(mx + 6, uy - 4, '#7c3aed', 20, 0.18);
      const airBonus = target.flying ? 1.22 : 1.0;
      for (let i = 0; i < 2; i++) {
        this.projectiles.push({
          side: 'ally',
          kind: 'paladin_spear',
          x0: mx + 4,
          y0: uy - 8 + i * 12,
          x1: target.x,
          y1: ty,
          x: mx + 4,
          y: uy - 8 + i * 12,
          angle: 0,
          arcHeight: i === 0 ? 10 : 4,
          elapsed: 0,
          duration: 0.16,
          radius: 6.2,
          color: '#0369a1',
          accent: '#7c3aed',
          glow: 'rgba(124, 58, 237, 0.38)',
          smoke: false,
          dmg: Math.round(effAtk * 0.41 * airBonus),
          isCrit: isCrit && i === 0,
          aoe: false,
          aoeRadius: 0,
          antiAir: true,
          slowEffect: 0,
          fromCombiner: true,
          targetUid: target.uid,
          hitBase: false,
        });
      }
      if (a.attackCount % 3 === 0) {
        a.diveAnim = Math.max(a.diveAnim || 0, 0.7);
        sound.shieldHit();
        pushCapped(this.beams, {
          kind: 'lightning',
          x1: mx,
          y1: uy,
          x2: target.x,
          y2: ty,
          color: '#7c3aed',
          accent: '#38bdf8',
          width: 5.5,
          life: 0.2,
          maxLife: 0.2,
        }, MAX_BEAMS);
        pushCapped(this.slashes, {
          kind: 'thunder_lance',
          x: target.x,
          y: ty,
          dir: 1,
          radius: 50,
          color: '#0369a1',
          accent: '#7c3aed',
          life: 0.22,
          maxLife: 0.22,
        }, MAX_SLASHES);
        for (const e of this.enemies) {
          if (e.hp > 0 && Math.abs(e.x - target.x) <= 72) {
            const eAirBonus = e.flying ? 1.22 : 1.0;
            this.applyKnockback(e, 'enemy', 0.55);
            this.damageEnemy(e, Math.round(effAtk * 0.64 * eAirBonus), '#7c3aed', isCrit, isCrit, false, false, true);
          }
        }
      }
      return;
    }

    if (a.typeId === 'missile') {
      // Beast: cel-shaded finned incendiary rocket | Humanoid: precision twin-fin buster_missile!
      const fireRadius = a.evoStage >= 1 ? 102 : 76;
      const missileKind = a.form === 'humanoid' ? 'buster_missile' : 'rocket';
      this.spawnMuzzleFlash(mx, uy - 6, a.form === 'humanoid' ? '#38bdf8' : '#ff4d1a', 20, 0.2);
      this.projectiles.push({
        side: 'ally',
        kind: missileKind,
        x0: mx,
        y0: uy - 6,
        x1: target.x,
        y1: ty,
        x: mx,
        y: uy - 6,
        angle: -0.4,
        arcHeight: a.form === 'humanoid' ? 62 : 74,
        elapsed: 0,
        duration: 0.34,
        radius: 7,
        color: '#f97316',
        accent: '#ff4d1a',
        smoke: true,
        dmg: effAtk,
        isCrit,
        aoe: true,
        aoeRadius: a.evoStage >= 1 ? 102 : (a.aoeRadius || 84),
        antiAir: a.antiAir,
        slowEffect: a.slowEffect,
        spawnFire: true,
        fireRadius,
        fireArmorBreak: a.evoStage >= 2,
        targetUid: target.uid,
        hitBase: false,
      });
      maybeSpawnExtraHomingBolt();
      return;
    }

    if (a.typeId === 'falcon') {
      // Beast: sky_feather supersonic wing-blade | Humanoid: sonic_arrow jet dart!
      sound.laser();
      const isDive = a.diveCd <= 0;
      const antiAirBonus = target.flying ? (a.evoStage >= 2 ? 1.45 : 1.25) : 1.0;
      const baseDmg = Math.round(effAtk * antiAirBonus);
      const featherKind = a.form === 'humanoid' ? 'sonic_arrow' : 'sky_feather';
      if (isDive) {
        a.diveCd = 4.0;
        a.diveAnim = 1;
        this.spawnMuzzleFlash(mx + 4, uy - 6, '#c7d2fe', 22, 0.22);
        this.spawnShockwave(mx + 6, uy - 4, '#6366f1', a.evoStage >= 2 ? 64 : 44);
      } else {
        this.spawnMuzzleFlash(mx, uy - 6, '#6366f1', 16, 0.16);
      }
      const shots = isDive ? 2 : a.evoStage >= 1 ? 2 : 1;
      for (let i = 0; i < shots; i++) {
        const yOff = shots === 2 ? (i === 0 ? -10 : 4) : -4;
        const shotDmg = isDive
          ? Math.round(baseDmg * (a.evoStage >= 2 ? 0.92 : 0.78))
          : shots === 2
            ? Math.round(baseDmg * 0.65)
            : baseDmg;
        this.projectiles.push({
          side: 'ally',
          kind: featherKind,
          x0: mx,
          y0: uy + yOff,
          x1: target.x,
          y1: ty,
          x: mx,
          y: uy + yOff,
          angle: Math.atan2(ty - (uy + yOff), target.x - mx),
          arcHeight: isDive ? 18 : 6,
          elapsed: 0,
          duration: 0.15 + i * 0.03,
          radius: isDive ? 7 : 5.5,
          color: '#eab308',
          accent: '#6366f1',
          smoke: false,
          dmg: shotDmg,
          isCrit: isCrit || isDive,
          aoe: isDive,
          aoeRadius: isDive ? (a.evoStage >= 1 ? 76 : 56) : 0,
          antiAir: true,
          slowEffect: 0,
          targetUid: target.uid,
          hitBase: false,
        });
      }
      maybeSpawnExtraHomingBolt();
      return;
    }

    if (a.typeId === 'funnel') {
      // Humanoid: twin orbiting plasma_orb crystals | Beast: astral_plume phoenix energy orb!
      sound.laser();
      const jumps = a.evoStage >= 1 ? 2 : 1;
      const slowDur = a.slowEffect + (a.evoStage >= 1 ? 0.8 : 0);
      const dmg = a.evoStage >= 2 ? Math.round(effAtk * 1.25) : effAtk;
      const orbKind = a.form === 'beast' ? 'astral_plume' : 'plasma_orb';
      this.spawnMuzzleFlash(mx - 4, uy - 8, a.form === 'beast' ? '#fde047' : '#c026d3', 19, 0.2);
      this.projectiles.push({
        side: 'ally',
        kind: orbKind,
        x0: mx - 4,
        y0: uy - 8,
        x1: target.x,
        y1: ty,
        x: mx - 4,
        y: uy - 8,
        angle: Math.atan2(ty - (uy - 8), target.x - (mx - 4)),
        arcHeight: a.form === 'beast' ? 28 : 36,
        elapsed: 0,
        duration: 0.24,
        radius: 6.5,
        color: '#c026d3',
        accent: '#f472b6',
        smoke: false,
        dmg,
        isCrit,
        aoe: true,
        aoeRadius: a.aoeRadius || 65,
        antiAir: true,
        slowEffect: slowDur,
        chainJumps: jumps,
        targetUid: target.uid,
        hitBase: false,
      });
      maybeSpawnExtraHomingBolt();
      return;
    }

    if (a.typeId === 'beam') {
      // Humanoid: twin precision pulse_bolt | Beast: jagged emerald raptor_dart!
      sound.laser();
      target.markedTimer = Math.max(target.markedTimer || 0, 4.5);
      const beamDmg = a.evoStage >= 1 ? Math.round(effAtk * 1.3) : effAtk;
      const boltKind = a.form === 'beast' ? 'raptor_dart' : 'pulse_bolt';
      this.spawnMuzzleFlash(mx, uy, '#4ade80', 17, 0.16);
      this.projectiles.push({
        side: 'ally',
        kind: boltKind,
        x0: mx,
        y0: uy,
        x1: target.x,
        y1: ty,
        x: mx,
        y: uy,
        angle: Math.atan2(ty - uy, target.x - mx),
        arcHeight: a.form === 'beast' ? 8 : 0,
        elapsed: 0,
        duration: 0.14,
        radius: 5.5,
        color: '#16a34a',
        accent: '#bef264',
        smoke: false,
        dmg: beamDmg,
        isCrit,
        aoe: false,
        aoeRadius: 0,
        antiAir: true,
        slowEffect: 0,
        applyMark: true,
        pierceBehind: a.evoStage >= 2,
        targetUid: target.uid,
        hitBase: false,
      });
      maybeSpawnExtraHomingBolt();
      return;
    }

    if (a.typeId === 'ace') {
      // Royal Star-Nova Cannonball + twin wing-cannon flare streaks (Lv.10 +35% wider impact!)
      sound.laser();
      const aceDmg = a.evoStage >= 2 ? Math.round(effAtk * 1.35) : effAtk;
      this.spawnMuzzleFlash(mx + 4, uy - 4, '#facc15', 24, 0.22);
      this.beams.push({
        x1: mx - 6,
        y1: uy - 18,
        x2: mx + 44,
        y2: uy - 4,
        color: '#fef08a',
        width: a.evoStage >= 2 ? 6 : 4.5,
        life: 0.14,
        maxLife: 0.14,
      });
      this.beams.push({
        x1: mx - 6,
        y1: uy + 14,
        x2: mx + 44,
        y2: uy + 2,
        color: '#f59e0b',
        width: a.evoStage >= 2 ? 6 : 4.5,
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
        radius: a.evoStage >= 2 ? 12.5 : 10.5,
        color: '#f59e0b',
        accent: '#fef08a',
        smoke: false,
        dmg: aceDmg,
        isCrit,
        aoe: true,
        aoeRadius: a.evoStage >= 2 ? 135 : (a.aoeRadius || 115),
        antiAir: true,
        slowEffect: 0,
        targetUid: target.uid,
        hitBase: false,
      });
      maybeSpawnExtraHomingBolt();
      return;
    }

    if (a.typeId === 'saber') {
      sound.slash();
      this.spawnMuzzleFlash(mx + 6, uy, '#ef4444', 19, 0.18);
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
      this.enemies.forEach((e) => {
        if (e.hp > 0 && Math.abs(e.x - target.x) <= a.aoeRadius && !e.flying) {
          this.damageEnemy(e, effAtk, a.color, isCrit, isCrit, false);
          if (e.hp <= 0 && a.evoStage >= 2) {
            a.dashCd = Math.min(a.dashCd, 0.6);
          }
        }
      });
      if (isCrit) this.triggerCritEffects(target, effAtk, false);
      return;
    }

    // Shield Mecha bash (Humanoid: hex shield_bash | Beast: triceratops horn_gore!)
    sound.shieldHit();
    this.spawnMuzzleFlash(mx + 4, uy + 2, a.form === 'beast' ? '#ff9f1c' : '#0284c7', 18, 0.16);
    this.slashes.push({
      kind: a.form === 'beast' ? 'horn_gore' : 'shield_bash',
      x: mx + 8,
      y: uy + 4,
      dir: 1,
      radius: Math.round((a.form === 'beast' ? 34 : 28) * vs),
      color: '#0284c7',
      accent: '#ff9f1c',
      life: 0.19,
      maxLife: 0.19,
    });
    this.damageEnemy(target, effAtk, a.color, isCrit, isCrit, false);
    if (isCrit) this.triggerCritEffects(target, effAtk, false);
  }

  performAllyBaseAttack(a) {
    const gy = this.renderer?.groundY || 320;
    const ay = this.renderer?.airY || 145;
    const vs = this.getAllyVisualScale(a);
    const mx = a.x + Math.round(16 * vs);
    const zeroGLift = !a.flying && this.isZeroGravity() ? 36 : 0;
    const hoverLift = !a.flying ? (a.typeId === 'ace' ? 16 : a.typeId === 'combine_jadewyvern' ? 14 : 0) : 0;
    const uy = a.flying ? ay - 12 : gy - Math.round(42 * vs) - hoverLift - zeroGLift;
    const auraMult = this.getAceAuraMult(a);
    const a3bMult = 1 + this.talentRank('a3b') * 0.2;
    const frenzyMult = this.reactorTimer > 0 && a.beastFrenzyTimer > 0 ? (a.isCombiner ? 1.25 : 1.3) : 1.0;
    const effAtk = this.reactorTimer > 0
      ? Math.round(a.atk * auraMult * a3bMult * frenzyMult)
      : Math.max(1, Math.round(a.atk * 0.25));

    const kindMap = {
      missile: a.form === 'humanoid' ? 'buster_missile' : 'rocket',
      funnel: a.form === 'beast' ? 'astral_plume' : 'plasma_orb',
      beam: a.form === 'beast' ? 'raptor_dart' : 'pulse_bolt',
      falcon: a.form === 'humanoid' ? 'sonic_arrow' : 'sky_feather',
      ace: 'star_nova',
      combine_railcannon: 'rail_slug',
      combine_skywing: 'prism_dart',
      combine_magmasaur: 'magma_shell',
      combine_skyphoenix: 'phoenix_plume',
      combine_jadewyvern: 'jade_rail_dart',
      combine_rexarmor: 'rex_jaw_bolt',
      combine_hawkpaladin: 'paladin_spear',
    };
    const projKind = kindMap[a.typeId];
    if (projKind) {
      const isRocket = projKind === 'rocket' || projKind === 'buster_missile' || projKind === 'magma_shell';
      const isFastDart =
        projKind === 'sky_feather' ||
        projKind === 'sonic_arrow' ||
        projKind === 'prism_dart' ||
        projKind === 'phoenix_plume' ||
        projKind === 'paladin_spear';
      const isBolt =
        projKind === 'pulse_bolt' ||
        projKind === 'raptor_dart' ||
        projKind === 'rail_slug' ||
        projKind === 'jade_rail_dart' ||
        projKind === 'rex_jaw_bolt';
      if (!isRocket) sound.laser();
      this.spawnMuzzleFlash(
        mx,
        uy - (a.flying ? 10 : 4),
        a.typeId === 'ace' ? '#f59e0b' : (a.accent || a.color),
        a.typeId === 'ace' || a.isCombiner ? 22 : 18,
        0.18
      );
      this.projectiles.push({
        side: 'ally',
        kind: projKind,
        x0: mx,
        y0: uy - (a.flying ? 8 : 4),
        x1: 955,
        y1: gy - 64,
        x: mx,
        y: uy - 4,
        angle: -0.25,
        arcHeight: isBolt ? 0 : isFastDart ? 14 : a.typeId === 'ace' ? 24 : 56,
        elapsed: 0,
        duration: isBolt || isFastDart ? 0.16 : a.typeId === 'ace' ? 0.22 : 0.3,
        radius: a.typeId === 'ace' ? 10.5 : isRocket ? 7.5 : 6.4,
        color: a.typeId === 'ace' ? '#f59e0b' : a.color,
        accent: a.typeId === 'ace' ? '#fef08a' : a.accent,
        smoke: isRocket,
        dmg: effAtk,
        aoe: false,
        aoeRadius: 0,
        antiAir: false,
        slowEffect: 0,
        fromCombiner: Boolean(a.isCombiner),
        targetUid: null,
        hitBase: true,
      });
      return;
    }
    if (a.typeId === 'combine_aegisblade') {
      sound.slash();
      this.spawnMuzzleFlash(mx + 6, uy, '#38e8ff', 22, 0.18);
      pushCapped(this.slashes, {
        kind: 'aegis_cleave',
        x: 945,
        y: gy - 54,
        dir: 1,
        radius: Math.round(44 * vs),
        color: '#38e8ff',
        accent: '#1d4ed8',
        life: 0.22,
        maxLife: 0.22,
      }, MAX_SLASHES);
    } else if (a.typeId === 'combine_dragoon') {
      sound.slash();
      this.spawnMuzzleFlash(mx + 6, uy, '#38f6ff', 22, 0.18);
      pushCapped(this.slashes, {
        kind: 'dragon_horn_thrust',
        x: 940,
        y: gy - 42,
        dir: 1,
        radius: Math.round(34 * vs),
        color: '#dc2638',
        accent: '#38f6ff',
        life: 0.19,
        maxLife: 0.19,
      }, MAX_SLASHES);
      pushCapped(this.slashes, {
        kind: 'samurai_crescent',
        x: 948,
        y: gy - 54,
        dir: 1,
        radius: Math.round(42 * vs),
        color: '#38f6ff',
        accent: '#dc2638',
        life: 0.22,
        maxLife: 0.22,
      }, MAX_SLASHES);
    } else if (a.typeId === 'saber') {
      sound.slash();
      this.spawnMuzzleFlash(mx + 6, uy, '#ef4444', 19, 0.18);
      pushCapped(this.slashes, {
        kind: 'cross_slash',
        x: 945,
        y: gy - 54,
        dir: 1,
        radius: Math.round(38 * vs),
        color: '#67e8f9',
        accent: '#ef4444',
        life: 0.2,
        maxLife: 0.2,
      }, MAX_SLASHES);
    } else {
      sound.shieldHit();
      this.spawnMuzzleFlash(mx + 4, uy + 2, a.form === 'beast' ? '#ff9f1c' : '#0284c7', 18, 0.16);
      pushCapped(this.slashes, {
        kind: a.form === 'beast' ? 'horn_gore' : 'shield_bash',
        x: 945,
        y: gy - 46,
        dir: 1,
        radius: Math.round((a.form === 'beast' ? 34 : 28) * vs),
        color: '#0284c7',
        accent: '#ff9f1c',
        life: 0.18,
        maxLife: 0.18,
      }, MAX_SLASHES);
    }
    this.damageEnemyBase(effAtk, false);
    this.spawnExplosion(955, gy - 54, a.color, 6);
  }

  performEnemyAttack(e, target, gy, ay) {
    const ey = (e.flying ? ay : gy) - 36;
    const tx = target ? target.x : 44;
    const ty = target
      ? (target.flying ? ay - 16 : gy - 36) - (target.kbZ || 0)
      : gy - 64;
    const isDemonMob = Boolean(e.isDemonEnemy || this.isDemon);

    // 💥 爆星自爆球 (Nova Bomber): rushes in and self-destructs on contact!
    if (e.selfDestruct) {
      e.selfDestructed = true;
      e.hp = 0;
      const blastX = target ? target.x : 60;
      const blastY = (e.flying ? ay : gy) - 32;
      const rad = e.aoeRadius || 112;
      sound.explosion();
      this.triggerShake(11, 0.25);
      this.spawnShockwave(blastX, blastY, '#b91c48', rad);
      this.spawnShockwave(blastX, blastY, '#ffe14d', rad * 0.65);
      this.spawnExplosion(blastX, blastY, '#ffe14d', 16);
      this.allies.forEach((a) => {
        if (a.hp > 0 && Math.abs(a.x - blastX) <= rad) {
          this.damageAlly(a, e.atk, e);
          if (a.hp > 0 && a.kbTimer <= 0) this.applyKnockback(a, 'ally', 1.15);
        }
      });
      if (!target || blastX <= 110) {
        this.damagePlayerBase(e.atk, { armorPierce: e.armorPierce || 0 });
      }
      this.spawnText(blastX, blastY - 40, '💥 超新星自爆！', '#ffe14d', 18);
      return;
    }

    // 👻 Possessed Allied Mecha (reversed facing left: fires its own corrupted weapons at allies/base!)
    if (e.isPossessedMecha) {
      const mId = e.possessedMechaId;
      if (mId === 'missile') {
        this.spawnMuzzleFlash(e.x - 14, ey - 6, '#c06cff', 18, 0.18);
        this.projectiles.push({
          side: 'enemy',
          kind: 'mortar_shell',
          x0: e.x - 14,
          y0: ey - 6,
          x1: tx,
          y1: ty,
          x: e.x - 14,
          y: ey - 6,
          angle: -2.6,
          arcHeight: 70,
          elapsed: 0,
          duration: 0.36,
          radius: 7,
          color: '#7c3aed',
          accent: '#c06cff',
          smoke: true,
          dmg: e.atk,
          aoe: true,
          aoeRadius: e.aoeRadius || 76,
          targetUid: target?.uid || null,
          hitBase: !target,
        });
        return;
      }
      if (mId === 'beam' || mId === 'falcon' || mId === 'funnel' || mId === 'ace') {
        sound.laser();
        const projKind =
          mId === 'beam' ? 'pulse_bolt' : mId === 'falcon' ? 'sky_feather' : mId === 'ace' ? 'star_nova' : 'plasma_orb';
        this.spawnMuzzleFlash(e.x - 14, ey, '#c06cff', mId === 'ace' ? 22 : 16, 0.16);
        this.projectiles.push({
          side: 'enemy',
          kind: projKind,
          x0: e.x - 14,
          y0: ey,
          x1: tx,
          y1: ty,
          x: e.x - 14,
          y: ey,
          angle: Math.atan2(ty - ey, tx - (e.x - 14)),
          arcHeight: mId === 'beam' ? 0 : mId === 'falcon' ? 8 : 20,
          elapsed: 0,
          duration: mId === 'beam' || mId === 'falcon' ? 0.18 : 0.25,
          radius: mId === 'ace' ? 9.5 : 6,
          color: '#7c3aed',
          accent: '#c06cff',
          smoke: false,
          dmg: e.atk,
          aoe: mId === 'ace' || mId === 'funnel',
          aoeRadius: mId === 'ace' ? 88 : 58,
          targetUid: target?.uid || null,
          hitBase: !target,
        });
        return;
      }
      if (mId === 'saber') {
        sound.slash();
        this.slashes.push({
          kind: 'cross_slash',
          x: tx + 6,
          y: ty,
          dir: -1,
          radius: 38,
          color: '#c06cff',
          accent: '#ef4444',
          life: 0.2,
          maxLife: 0.2,
        });
      } else {
        sound.shieldHit();
        this.slashes.push({
          kind: 'shield_bash',
          x: e.x - 14,
          y: ey + 4,
          dir: -1,
          radius: 28,
          color: '#7c3aed',
          accent: '#c06cff',
          life: 0.18,
          maxLife: 0.18,
        });
      }
      if (target) {
        if (mId === 'saber') {
          this.allies.forEach((a) => {
            if (a.hp > 0 && !a.flying && Math.abs(a.x - target.x) <= (e.aoeRadius || 52)) {
              this.damageAlly(a, e.atk, e);
            }
          });
        } else {
          this.damageAlly(target, e.atk, e);
        }
      } else {
        this.damagePlayerBase(e.atk);
      }
      return;
    }

    // 🔮 吸能光母 (Void Jelly): Rose-pink siphon orb that steals player energy!
    if (e.typeId === 'void_jelly') {
      sound.laser();
      this.spawnMuzzleFlash(e.x - 14, ey + 4, '#ff70a6', 18, 0.18);
      this.projectiles.push({
        side: 'enemy',
        kind: 'siphon_orb',
        x0: e.x - 14,
        y0: ey + 4,
        x1: tx,
        y1: ty,
        x: e.x - 14,
        y: ey + 4,
        angle: Math.atan2(ty - (ey + 4), tx - (e.x - 14)),
        arcHeight: 20,
        elapsed: 0,
        duration: 0.28,
        radius: 7.2,
        color: '#6d28d9',
        accent: '#ff70a6',
        smoke: false,
        dmg: e.atk,
        energyDrain: e.energyDrain || 18,
        attacker: e,
        aoe: false,
        aoeRadius: 0,
        targetUid: target?.uid || null,
        hitBase: !target,
      });
      return;
    }

    // 🛰️ 護盾浮游塔 (Star Pylon): Crisp indigo-gold bolt
    if (e.typeId === 'star_pylon') {
      sound.laser();
      this.spawnMuzzleFlash(e.x - 12, ey, '#ffd166', 16, 0.16);
      this.projectiles.push({
        side: 'enemy',
        kind: 'cosmic_bolt',
        x0: e.x - 12,
        y0: ey,
        x1: tx,
        y1: ty,
        x: e.x - 12,
        y: ey,
        angle: Math.atan2(ty - ey, tx - (e.x - 12)),
        arcHeight: 12,
        elapsed: 0,
        duration: 0.26,
        radius: 6.5,
        color: '#4338ca',
        accent: '#ffd166',
        smoke: false,
        dmg: e.atk,
        aoe: false,
        aoeRadius: 0,
        targetUid: target?.uid || null,
        hitBase: !target,
      });
      return;
    }

    // 🔮 附身面靈機 (Menreiki) fallback spectral orb when no ally is in possession range
    if (e.typeId === 'menreiki') {
      sound.laser();
      this.spawnMuzzleFlash(e.x - 14, ey, '#c06cff', 16, 0.16);
      this.projectiles.push({
        side: 'enemy',
        kind: 'spirit_orb',
        x0: e.x - 14,
        y0: ey,
        x1: tx,
        y1: ty,
        x: e.x - 14,
        y: ey,
        angle: Math.atan2(ty - ey, tx - (e.x - 14)),
        arcHeight: 18,
        elapsed: 0,
        duration: 0.28,
        radius: 7,
        color: '#2e296e',
        accent: '#c06cff',
        smoke: false,
        dmg: e.atk,
        aoe: false,
        aoeRadius: 0,
        targetUid: target?.uid || null,
        hitBase: !target,
      });
      return;
    }

    if (e.typeId === 'artillery') {
      this.spawnMuzzleFlash(e.x - 14, ey - 8, isDemonMob ? '#c026d3' : '#fde047', isDemonMob ? 22 : 18, 0.18);
      this.projectiles.push({
        side: 'enemy',
        kind: isDemonMob ? 'demon_meteor' : 'mortar_shell',
        x0: e.x - 14,
        y0: ey - 8,
        x1: tx,
        y1: ty,
        x: e.x - 14,
        y: ey - 8,
        angle: -2.6,
        arcHeight: isDemonMob ? 84 : 72,
        elapsed: 0,
        duration: 0.42,
        radius: isDemonMob ? 8.5 : 6.5,
        color: isDemonMob ? '#a855f7' : '#556b43',
        accent: isDemonMob ? '#f97316' : '#fde047',
        smoke: true,
        spawnEnemyFire: isDemonMob,
        dmg: e.atk,
        armorPierce: e.armorPierce || 0,
        attacker: e,
        antiAir: false,
        aoe: true,
        aoeRadius: e.aoeRadius || 65,
        targetUid: target?.uid || null,
        hitBase: !target,
      });
      return;
    }

    if (e.typeId === 'bat') {
      // Crimson Bat aerial bomber: drops crimson sonar plasma bomb with AoE blast!
      this.spawnMuzzleFlash(e.x - 10, ey + 8, isDemonMob ? '#e879f9' : '#ffb300', 20, 0.18);
      this.projectiles.push({
        side: 'enemy',
        kind: 'crimson_bomb',
        x0: e.x - 10,
        y0: ey + 8,
        x1: tx,
        y1: ty,
        x: e.x - 10,
        y: ey + 8,
        angle: Math.atan2(ty - (ey + 8), tx - (e.x - 10)),
        arcHeight: 24,
        elapsed: 0,
        duration: 0.3,
        radius: isDemonMob ? 8.5 : 7.2,
        color: isDemonMob ? '#c026d3' : '#dc2626',
        accent: isDemonMob ? '#facc15' : '#ffb300',
        smoke: true,
        dmg: e.atk,
        armorPierce: e.armorPierce || 0,
        attacker: e,
        antiAir: true,
        aoe: true,
        aoeRadius: e.aoeRadius || 64,
        targetUid: target?.uid || null,
        hitBase: !target,
      });
      return;
    }

    if (e.typeId === 'ufo') {
      this.spawnMuzzleFlash(e.x - 10, ey + 6, isDemonMob ? '#c084fc' : '#34d399', isDemonMob ? 19 : 15, 0.16);
      this.projectiles.push({
        side: 'enemy',
        kind: isDemonMob ? 'demon_plasma_ring' : 'ufo_ring',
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
        radius: isDemonMob ? 7.5 : 6,
        color: isDemonMob ? '#a855f7' : '#34d399',
        accent: isDemonMob ? '#facc15' : '#a7f3d0',
        smoke: false,
        dmg: e.atk,
        aoe: false,
        aoeRadius: 0,
        targetUid: target?.uid || null,
        hitBase: !target,
      });
      return;
    }

    // ⚡ 雷鼓機童子 (Raijin): Row-Chaining Thunder Drum Arc (電一排 - distinct from base cannons!)
    if (e.typeId === 'raijin') {
      sound.laser();
      this.spawnMuzzleFlash(e.x - 14, ey, '#f5d936', 20, 0.2);
      this.spawnShockwave(e.x, ey, '#f5d936', 54);
      if (target) {
        const maxChain = e.chainRowMax || 4;
        const maxSpan = e.chainRowSpan || 240;
        const rowTargets = this.allies
          .filter((a) => a.hp > 0 && a.x <= target.x + 28 && target.x - a.x <= maxSpan)
          .sort((a, b) => b.x - a.x)
          .slice(0, maxChain);
        if (rowTargets.length === 0) rowTargets.push(target);
        let prevX = e.x - 14;
        let prevY = ey;
        const falloff = [1.0, 0.85, 0.72, 0.6];
        rowTargets.forEach((ally, idx) => {
          const ayPos = (ally.flying ? ay - 14 : gy - 36) - (ally.kbZ || 0);
          this.chainArcs.push({
            kind: 'yokai_lightning',
            x1: prevX,
            y1: prevY,
            x2: ally.x,
            y2: ayPos,
            color: '#f5d936',
            life: 0.3,
            maxLife: 0.3,
          });
          const hitDmg = Math.max(6, Math.round(e.atk * (falloff[idx] || 0.55)));
          this.damageAlly(ally, hitDmg, e);
          this.applyYokaiDebuffs(ally, { shockDuration: e.shockDuration || 2.0 }, gy, ay);
          this.spawnExplosion(ally.x, ayPos, '#f5d936', 5);
          prevX = ally.x;
          prevY = ayPos;
        });
        this.spawnText(rowTargets[0].x, gy - 82, '⚡ 電一排！', '#f5d936', 16);
      } else {
        this.chainArcs.push({
          kind: 'yokai_lightning',
          x1: e.x - 14,
          y1: ey,
          x2: 44,
          y2: gy - 64,
          color: '#f5d936',
          life: 0.3,
          maxLife: 0.3,
        });
        this.damagePlayerBase(e.atk);
      }
      return;
    }

    // ❄️ 冰霜機雪女 (Yukionna): Cryo-Fan Ice Shard (Freezes ally mecha!)
    if (e.typeId === 'yukionna') {
      sound.laser();
      this.spawnMuzzleFlash(e.x - 14, ey + 2, '#7cd4fd', 18, 0.18);
      this.projectiles.push({
        side: 'enemy',
        kind: 'frost_fan',
        x0: e.x - 14,
        y0: ey + 2,
        x1: tx,
        y1: ty,
        x: e.x - 14,
        y: ey + 2,
        angle: Math.atan2(ty - (ey + 2), tx - (e.x - 14)),
        arcHeight: 16,
        elapsed: 0,
        duration: 0.28,
        radius: 7.5,
        color: '#26408b',
        accent: '#7cd4fd',
        smoke: false,
        dmg: e.atk,
        freezeDuration: e.freezeDuration || 2.6,
        aoe: false,
        aoeRadius: 0,
        targetUid: target?.uid || null,
        hitBase: !target,
      });
      return;
    }

    // 🔥 提燈鬼火靈 (Chochin): Ghost-Fire Orb (Ignites ally mecha!)
    if (e.typeId === 'chochin') {
      this.spawnMuzzleFlash(e.x - 12, ey + 4, '#25a8f5', 17, 0.18);
      this.projectiles.push({
        side: 'enemy',
        kind: 'ghost_fire',
        x0: e.x - 12,
        y0: ey + 4,
        x1: tx,
        y1: ty,
        x: e.x - 12,
        y: ey + 4,
        angle: Math.atan2(ty - (ey + 4), tx - (e.x - 12)),
        arcHeight: 22,
        elapsed: 0,
        duration: 0.28,
        radius: 7,
        color: '#e69b1a',
        accent: '#25a8f5',
        smoke: false,
        dmg: e.atk,
        burnDuration: e.burnDuration || 4.0,
        burnDps: e.inflictBurnDps || 14,
        aoe: false,
        aoeRadius: 0,
        targetUid: target?.uid || null,
        hitBase: !target,
      });
      return;
    }

    // 💧 鐵殼機河童 (Kappa): Corrosive Hydro-Bolt (Temporarily disables defense!)
    if (e.typeId === 'kappa') {
      this.spawnMuzzleFlash(e.x - 14, ey + 6, '#38bdf8', 15, 0.16);
      this.projectiles.push({
        side: 'enemy',
        kind: 'kappa_water',
        x0: e.x - 14,
        y0: ey + 6,
        x1: tx,
        y1: ty,
        x: e.x - 14,
        y: ey + 6,
        angle: Math.atan2(ty - (ey + 6), tx - (e.x - 14)),
        arcHeight: 14,
        elapsed: 0,
        duration: 0.24,
        radius: 6.5,
        color: '#4f8f2e',
        accent: '#d99b26',
        smoke: false,
        dmg: e.atk,
        defBreakDuration: e.defBreakDuration || 3.5,
        aoe: false,
        aoeRadius: 0,
        targetUid: target?.uid || null,
        hitBase: !target,
      });
      return;
    }

    // 🦊 九尾咒狐機 (Kitsune): AoE Curse-Seal Orb (Area Defense Disable!)
    if (e.typeId === 'kitsune') {
      sound.laser();
      this.spawnMuzzleFlash(e.x - 14, ey - 2, '#ff5ca8', 20, 0.2);
      this.projectiles.push({
        side: 'enemy',
        kind: 'kitsune_orb',
        x0: e.x - 14,
        y0: ey - 2,
        x1: tx,
        y1: ty,
        x: e.x - 14,
        y: ey - 2,
        angle: Math.atan2(ty - (ey - 2), tx - (e.x - 14)),
        arcHeight: 42,
        elapsed: 0,
        duration: 0.34,
        radius: 8,
        color: '#c92b6b',
        accent: '#ff5ca8',
        smoke: false,
        dmg: e.atk,
        defBreakDuration: e.defBreakDuration || 4.5,
        aoe: true,
        aoeRadius: e.aoeRadius || 86,
        targetUid: target?.uid || null,
        hitBase: !target,
      });
      return;
    }

    // 🟣 幽靈提燈法師 (Phantom Mage): Floating Purple Lantern Curse Orb (AoE Defense Disable)
    if (e.typeId === 'phantom_mage') {
      sound.laser();
      this.spawnMuzzleFlash(e.x - 14, ey - 4, '#c76bff', 19, 0.2);
      this.projectiles.push({
        side: 'enemy',
        kind: 'kitsune_orb',
        x0: e.x - 14,
        y0: ey - 4,
        x1: tx,
        y1: ty,
        x: e.x - 14,
        y: ey - 4,
        angle: Math.atan2(ty - (ey - 4), tx - (e.x - 14)),
        arcHeight: 36,
        elapsed: 0,
        duration: 0.32,
        radius: 7.5,
        color: '#463278',
        accent: '#c76bff',
        smoke: false,
        dmg: e.atk,
        defBreakDuration: e.defBreakDuration || 4.0,
        aoe: true,
        aoeRadius: e.aoeRadius || 72,
        targetUid: target?.uid || null,
        hitBase: !target,
      });
      return;
    }

    // ⚙️ 發條砲手 (Clockwork Gunner): High-Arc Brass Incendiary Mortar Shell
    if (e.typeId === 'clockwork_gunner') {
      sound.explosion();
      this.spawnMuzzleFlash(e.x - 18, ey - 4, '#ffe066', 20, 0.2);
      this.projectiles.push({
        side: 'enemy',
        kind: 'mortar_shell',
        x0: e.x - 18,
        y0: ey - 4,
        x1: tx,
        y1: ty,
        x: e.x - 18,
        y: ey - 4,
        angle: -0.45,
        arcHeight: 72,
        elapsed: 0,
        duration: 0.36,
        radius: 7,
        color: '#b8763e',
        accent: '#ffe066',
        smoke: true,
        dmg: e.atk,
        armorPierce: e.armorPierce || 0,
        attacker: e,
        antiAir: false,
        burnDuration: e.burnDuration || 4.0,
        burnDps: e.inflictBurnDps || 18,
        aoe: true,
        aoeRadius: e.aoeRadius || 68,
        targetUid: target?.uid || null,
        hitBase: !target,
      });
      return;
    }

    // 🔱 小惡魔槍兵 (Imp Lancer): Aerial Crimson-Spark Trident Chain Strike
    if (e.typeId === 'imp_lancer') {
      sound.laser();
      this.spawnMuzzleFlash(e.x - 14, ey, '#ff758f', 19, 0.18);
      if (target) {
        const maxChain = e.chainRowMax || 3;
        const maxSpan = e.chainRowSpan || 210;
        const rowTargets = this.allies
          .filter((a) => a.hp > 0 && a.x <= target.x + 28 && target.x - a.x <= maxSpan)
          .sort((a, b) => b.x - a.x)
          .slice(0, maxChain);
        if (rowTargets.length === 0) rowTargets.push(target);
        let prevX = e.x - 14;
        let prevY = ey;
        const falloff = [1.0, 0.82, 0.68];
        rowTargets.forEach((ally, idx) => {
          const ayPos = (ally.flying ? ay - 14 : gy - 36) - (ally.kbZ || 0);
          this.chainArcs.push({
            kind: 'yokai_lightning',
            x1: prevX,
            y1: prevY,
            x2: ally.x,
            y2: ayPos,
            color: '#ff758f',
            life: 0.28,
            maxLife: 0.28,
          });
          const hitDmg = Math.max(6, Math.round(e.atk * (falloff[idx] || 0.6)));
          this.damageAlly(ally, hitDmg, e);
          this.applyYokaiDebuffs(ally, { shockDuration: e.shockDuration || 2.0 }, gy, ay);
          this.spawnExplosion(ally.x, ayPos, '#ff758f', 5);
          prevX = ally.x;
          prevY = ayPos;
        });
      } else {
        this.chainArcs.push({
          kind: 'yokai_lightning',
          x1: e.x - 14,
          y1: ey,
          x2: 44,
          y2: gy - 64,
          color: '#ff758f',
          life: 0.28,
          maxLife: 0.28,
        });
        this.damagePlayerBase(e.atk);
      }
      return;
    }

    // 🤖 蒼穹機神王 (Omega Mecha Boss): Piercing Cyan-Gold Plasma Breath Beam + Def-Break & Shock
    if (e.typeId === 'omega_mecha') {
      sound.laser();
      const reachX = Math.max(44, Math.min(tx - 45, e.x - e.range - 55));
      this.spawnMuzzleFlash(e.x - 28, gy - 64, '#00d9ff', 28, 0.24);
      this.beams.push({
        kind: 'demon_breath',
        x1: e.x - 24,
        y1: gy - 60,
        x2: reachX,
        y2: gy - 40,
        color: '#00d9ff',
        width: 20,
        life: 0.34,
        maxLife: 0.34,
      });
      this.spawnShockwave(tx, gy - 40, '#00d9ff', 98);
      const effectSrc = { ...e, isEnemyEntity: true };
      if (target) {
        this.allies.forEach((a) => {
          if (a.hp > 0 && a.x >= reachX - 20 && a.x <= e.x + 15) {
            this.damageAlly(a, e.atk, e);
            this.applyYokaiDebuffs(a, effectSrc, gy, ay);
          }
        });
        this.spawnExplosion(target.x, gy - 36, '#00d9ff', 12);
      } else {
        this.damagePlayerBase(e.atk, { armorPierce: e.armorPierce || 0 });
      }
      return;
    }

    // Demon Obsidian Dragon Emperor: Piercing Black-Crimson Flame Breath Beam!
    if (isDemonMob && e.typeId === 'boss') {
      const reachX = Math.max(44, Math.min(tx - 40, e.x - e.range - 50));
      this.spawnMuzzleFlash(e.x - 28, gy - 62, '#ef4444', 28, 0.22);
      this.beams.push({
        kind: 'demon_breath',
        x1: e.x - 24,
        y1: gy - 58,
        x2: reachX,
        y2: gy - 42,
        color: e.enraged ? '#c026d3' : '#dc2626',
        width: e.enraged ? 24 : 16,
        life: 0.34,
        maxLife: 0.34,
      });
      this.spawnShockwave(tx, gy - 40, e.enraged ? '#c026d3' : '#ef4444', e.enraged ? 118 : 88);
      if (target) {
        this.allies.forEach((a) => {
          if (a.hp > 0 && a.x >= reachX - 20 && a.x <= e.x + 15) {
            this.damageAlly(a, e.atk, e);
          }
        });
        this.spawnExplosion(target.x, gy - 36, '#ef4444', 12);
      } else {
        this.damagePlayerBase(e.atk, { armorPierce: e.armorPierce || 0 });
      }
      return;
    }

    // Demon melee attack VFX variants (magma_fissure for tank, demon_claw for runner/cube)
    if (isDemonMob && e.typeId === 'tank') {
      this.slashes.push({
        kind: 'magma_fissure',
        x: tx + 4,
        y: gy - 12,
        dir: -1,
        radius: e.isBoss ? 64 : 44,
        color: '#f97316',
        accent: '#c026d3',
        life: 0.24,
        maxLife: 0.24,
      });
      this.spawnShockwave(tx, gy - 10, '#f97316', e.isBoss ? 86 : 56);
    } else if (isDemonMob) {
      this.slashes.push({
        kind: 'demon_claw',
        x: tx + 6,
        y: ty,
        dir: -1,
        radius: e.isBoss ? 56 : 34,
        color: '#e879f9',
        accent: '#dc2626',
        life: 0.2,
        maxLife: 0.2,
      });
    } else {
      // Standard Melee / Boss slash VFX synced to unit accent
      this.slashes.push({
        x: tx + 6,
        y: ty,
        dir: -1,
        radius: e.isBoss ? 52 : 28,
        color: e.accent || '#f43f5e',
        accent: e.typeId === 'runner' ? '#e9d5ff' : e.typeId === 'boss' ? '#ff8a2b' : '#fde047',
        life: 0.16,
        maxLife: 0.16,
      });
    }

    if (target) {
      const specialEffectSrc = (e.isYokai || e.isWordArena) ? { ...e, isEnemyEntity: true } : null;
      if (e.aoe) {
        if (e.typeId === 'wanyudo' || e.typeId === 'yokai_gattai' || e.typeId === 'shura_oni') {
          this.spawnShockwave(target.x, gy - 26, e.accent || '#f25c19', e.aoeRadius * 0.9);
        } else if (e.typeId === 'gashadokuro' || e.typeId === 'stone_golem') {
          this.spawnShockwave(target.x, gy - 34, e.accent || '#14c98e', e.aoeRadius * 0.95);
        }
        this.allies.forEach((a) => {
          if (a.hp > 0 && Math.abs(a.x - target.x) <= e.aoeRadius && (!a.flying || e.isBoss || e.isGattai)) {
            this.damageAlly(a, e.atk, e);
            if (specialEffectSrc) this.applyYokaiDebuffs(a, specialEffectSrc, gy, ay);
            if ((e.isGattai || e.typeId === 'shura_oni') && a.hp > 0 && a.kbTimer <= 0) {
              this.applyKnockback(a, 'ally', e.typeId === 'shura_oni' ? 0.55 : 0.65);
            }
          }
        });
        this.spawnExplosion(target.x, gy - 32, isDemonMob ? '#c026d3' : (e.accent || '#f43f5e'), (e.isGattai || e.typeId === 'shura_oni') ? 14 : 8);
      } else {
        this.damageAlly(target, e.atk, e);
        if (specialEffectSrc) this.applyYokaiDebuffs(target, specialEffectSrc, gy, ay);
      }
    } else {
      this.damagePlayerBase(e.atk, { armorPierce: e.armorPierce || 0 });
    }
  }

  findNearestEnemy(fromX, range, canHitAir, onlyFlying = false) {
    const lockedUid = this.lockedTarget?.kind === 'enemy' ? this.lockedTarget.uid : null;
    let bestPriority = null;
    let bestPriorityDist = Infinity;
    let bestTagged = null;
    let bestTaggedDist = Infinity;
    let bestLocked = null;
    let bestLockedDist = Infinity;
    for (const e of this.enemies) {
      if (e.hp <= 0 || e.kbTimer > 0) continue;
      if (e.flying && !canHitAir) continue;
      if (onlyFlying && !e.flying) continue;
      const dist = e.x - fromX;
      if (dist < -35 || dist > range) continue;
      const isLocked = lockedUid !== null && e.uid === lockedUid;
      if (isLocked) {
        if (dist < bestLockedDist) {
          bestLockedDist = dist;
          bestLocked = e;
        }
      } else if (!e.prompt || e.x < 240) {
        if (dist < bestPriorityDist) {
          bestPriorityDist = dist;
          bestPriority = e;
        }
      } else if (dist < bestTaggedDist) {
        bestTaggedDist = dist;
        bestTagged = e;
      }
    }
    return bestPriority || bestTagged || bestLocked;
  }

  findNearestAlly(fromX, range, canHitAir = true) {
    let best = null;
    let bestDist = Infinity;
    for (const a of this.allies) {
      if (a.hp <= 0 || a.kbTimer > 0) continue;
      if (a.flying && !canHitAir) continue;
      const dist = fromX - a.x;
      if (dist >= -30 && dist <= range && dist < bestDist) {
        bestDist = dist;
        best = a;
      }
    }
    return best;
  }

  spawnDemonShards(x, y, count = 9) {
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 75 + Math.random() * 145;
      pushCapped(this.demonShards, {
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 95,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 14,
        size: 5 + Math.random() * 4,
        color: i % 2 === 0 ? '#c084fc' : '#facc15',
        life: 0.55 + Math.random() * 0.25,
        maxLife: 0.8,
      }, 48);
    }
  }

  damageEnemy(e, rawDmg, color = '#ffffff', showNumber = false, isCrit = false, fromTyping = false, bypassBossCap = false, fromCombiner = false, fromCannon = false, ignoreDefense = false) {
    if (e.hp <= 0 || e.reviving) return;
    const optObj = typeof ignoreDefense === 'object' && ignoreDefense ? ignoreDefense : {};
    const trueDmg = Boolean(typeof ignoreDefense === 'object' ? optObj.ignoreDefense : ignoreDefense);
    let dmg = rawDmg;

    // grav_crab mirror shell: typing/cannon shatters it cleanly; normal mecha attacks take -45% and reflect!
    if (e.snipeAiming && (fromTyping || fromCannon)) {
      e.snipeAiming = false;
      e.snipeTimer = 0;
      e.snipeTargetUid = null;
      e.attackCd = Math.max(e.attackCd, 1.4);
      this.spawnText(e.x, (this.renderer?.groundY || 320) - 82, '✨ 打斷狙擊！', '#38bdf8', 16);
    }

    if (e.mirrorActive && !trueDmg) {
      if (fromTyping || fromCannon) {
        e.mirrorActive = false;
        e.mirrorTimer = e.mirrorCycle || 7.0;
        e.freezeTimer = Math.max(e.freezeTimer || 0, 1.5);
        this.spawnShockwave(e.x, (e.flying ? (this.renderer?.airY || 145) : (this.renderer?.groundY || 320)) - 34, '#e2e8f0', 76);
        this.spawnText(e.x, (e.flying ? (this.renderer?.airY || 145) : (this.renderer?.groundY || 320)) - 76, '💥 擊碎反光殼！', '#fde047', 17);
      } else {
        dmg = Math.max(1, Math.round(dmg * 0.55));
        if (!this._mirrorReflecting) {
          this._mirrorReflecting = true;
          const reflectTarget = optObj.attacker || this.findNearestAlly(e.x, Math.max(90, e.range + 60), true);
          if (reflectTarget && reflectTarget.hp > 0) {
            this.damageAlly(reflectTarget, Math.max(6, Math.round(dmg * 0.22)), e);
          }
          this._mirrorReflecting = false;
        }
      }
    }

    // Astral Sovereign orbital satellites reduce incoming damage by 55% until destroyed!
    if (!optObj.bypassSatellite && e.orbitalSatellites > 0 && this.hasActiveBossSatellite(e.uid)) {
      dmg = Math.max(1, Math.round(dmg * 0.45));
    }

    // Armored mitigation reduced by Strength Armor Pen or melted by Armor Break; bypassed by True DoT (burn/fire)
    if (!trueDmg && e.armored && !(e.armorBreakTimer > 0)) {
      const armorMult = Math.min(1.0, 0.68 + 0.32 * this.armorPen);
      dmg = Math.max(4, Math.round(dmg * armorMult));
    }

    // Iron Charge Boss temporary hard armor barrier (Stage 2 Tank Boss ultimate)
    if (!trueDmg && e.bossArmorTimer > 0 && !fromTyping && !(e.armorBreakTimer > 0)) {
      dmg = Math.max(4, Math.round(dmg * 0.55));
    }

    // Strength 10-pt milestone & Shield Breaker (a3b) vs Armored / Boss
    if (e.armored || e.isBoss) {
      let heavyMult = 1.0;
      if (this.atkM10) heavyMult += 0.25;
      heavyMult += this.talentRank('a3b') * 0.2;
      if (heavyMult > 1) dmg = Math.round(dmg * heavyMult);
    }

    // Beam Weakpoint Mark (+25% damage taken!)
    if (e.markedTimer > 0) {
      dmg = Math.round(dmg * 1.25);
    }

    // Beast Wild Pressure (+20% damage taken!)
    if (e.wildPressureTimer > 0) {
      dmg = Math.round(dmg * 1.2);
    }

    // Cryo Vulnerability (c2): extra damage vs slowed / frozen enemies
    const c2Rank = this.talentRank('c2');
    if (c2Rank > 0 && (e.slowTimer > 0 || e.freezeTimer > 0)) {
      const chillMult = c2Rank === 1 ? 1.2 : c2Rank === 2 ? 1.35 : 1.5;
      dmg = Math.round(dmg * chillMult);
    }

    // Stage 5 Shadow Crystal Barrier: reduces incoming enemy damage by 28% while a crystal stands!
    if (this.hasActiveShadowCrystal()) {
      dmg = Math.max(1, Math.round(dmg * 0.72));
    }

    // Boss Duel break-vulnerability boost (1.45×) vs normal armored resistance (0.78×) & saner damage cap
    let duelCapOverride = 0;
    if (this.isBossDuel && e.isDuelPrimaryBoss) {
      if (this.duelBreakVulnTimer > 0) {
        dmg = Math.round(dmg * 1.45);
        duelCapOverride = 0.16;
      } else {
        dmg = Math.max(1, Math.round(dmg * 0.78));
      }
    }

    // Demon-King & high-wave Endless Boss single-hit burst cap (prevents 3-second full-Diablo melts while preserving sustained DPS!)
    const endlessBossCap = this.trainingKind === 'endless' && this.endlessWave >= 20
      ? (this.endlessWave >= 30 ? 0.025 : 0.035)
      : 0;
    if ((this.isDemon || this.isConquest || endlessBossCap > 0) && e.isBoss && !bypassBossCap) {
      const capRatio = duelCapOverride > 0
        ? duelCapOverride
        : (this.isDemon || this.isConquest) && this.stage.bossDamageCapRatio
          ? this.stage.bossDamageCapRatio
          : this.isDemon
            ? 0.08
            : endlessBossCap;
      dmg = Math.min(dmg, Math.max(40, Math.round(e.maxHp * capRatio)));
    }

    const gy = this.renderer?.groundY || 320;
    const ay = this.renderer?.airY || 145;
    const midY = (e.flying ? ay : gy) - 34 - (e.kbZ || 0);
    const baseY = (e.flying ? ay : gy) - 44 - (e.kbZ || 0);

    // Shield barrier absorbs damage before HP (amber phalanx armor vs violet demon hex shield)
    let hpDmg = dmg;
    if ((e.demonShieldHp || 0) > 0) {
      const isPhalanx = e.shieldStyle === 'phalanx';
      const shieldEff = fromTyping || e.armorBreakTimer > 0 || this.armorPen >= 0.2 ? 1.35 : 1.0;
      const shieldDmg = Math.round(dmg * shieldEff);
      if (shieldDmg >= e.demonShieldHp) {
        const overflow = Math.max(0, Math.round((shieldDmg - e.demonShieldHp) / shieldEff));
        e.demonShieldHp = 0;
        hpDmg = overflow;
        sound.bossBreak();
        this.spawnDemonShards(e.x, midY, e.isBoss ? 14 : 9);
        this.spawnShockwave(e.x, midY, isPhalanx ? '#f59e0b' : '#c084fc', e.isBoss ? 88 : 58);
        this.spawnText(
          e.x,
          baseY - 22,
          isPhalanx ? '🛡️ 重甲破盾！' : '💥 魔盾碎裂！',
          isPhalanx ? '#fde047' : '#e879f9',
          16
        );
      } else {
        e.demonShieldHp -= shieldDmg;
        hpDmg = 0;
        e.hitFlash = 0.11;
        if (showNumber) {
          this.spawnText(
            e.x + (Math.random() - 0.5) * 16,
            baseY - 12,
            `🛡️ -${shieldDmg}`,
            isPhalanx ? '#fbbf24' : '#c084fc',
            14
          );
        }
      }
    }

    if (hpDmg > 0 && !fromTyping && hpDmg >= e.hp && this.isLockedExecutionProtected(e)) {
      hpDmg = Math.max(0, e.hp - 1);
    }

    if (hpDmg > 0) {
      e.hp -= hpDmg;
    }
    e.hitFlash = 0.11;

    if (showNumber && hpDmg > 0) {
      this.spawnText(
        e.x + (Math.random() - 0.5) * 18,
        baseY - 12,
        isCrit ? `💥 -${hpDmg}` : `-${hpDmg}`,
        isCrit ? '#fde047' : color,
        isCrit ? 19 : 14
      );
    }

    // Demon Shock Affix: retaliates with purple electric knockback pulse every 5 hits!
    if (e.hp > 0 && e.demonAffix === 'shock') {
      e.shockCharge = (e.shockCharge || 0) + 1;
      if (e.shockCharge >= 5) {
        e.shockCharge = 0;
        this.spawnShockwave(e.x, midY, '#e879f9', 112);
        const pulseDmg = Math.max(12, Math.round(e.atk * 0.48));
        for (const a of this.allies) {
          if (a.hp > 0 && !a.flying && Math.abs(a.x - e.x) <= 115) {
            this.chainArcs.push({
              x1: e.x,
              y1: midY,
              x2: a.x,
              y2: gy - 36,
              color: '#e879f9',
              life: 0.22,
              maxLife: 0.22,
            });
            this.damageAlly(a, pulseDmg, e);
            if (a.hp > 0 && a.kbTimer <= 0) this.applyKnockback(a, 'ally', 0.6);
          }
        }
      }
    }

    // Boss Duel 3-phase transitions OR legacy Demon & Endless W20+ Phase 2 Enrage at <= 50% HP
    if (this.isBossDuel && e.isDuelPrimaryBoss) {
      this.checkBossDuelPhaseTransition(e);
    } else {
      const canBossEnrage = this.isDemon || (this.trainingKind === 'endless' && this.endlessWave >= 20);
      if (canBossEnrage && e.isBoss && !e.enraged && e.hp > 0 && e.hp <= e.maxHp * 0.5) {
        e.enraged = true;
        e.scale = Number((e.scale * 1.12).toFixed(2));
        e.attackInterval = Number((e.attackInterval * 0.78).toFixed(2));
        e.speed = Math.round(e.speed * 1.15);
        e.chargeTimer = Math.min(e.chargeTimer, 3.0);
        e.demonShieldHp = Math.max(e.demonShieldHp || 0, Math.round(e.maxHp * 0.18));
        e.demonShieldMaxHp = Math.max(e.demonShieldMaxHp || 1, e.demonShieldHp);
        sound.bossSpawn();
        this.triggerShake(18, 0.45);
        this.spawnShockwave(e.x, midY, '#ef4444', 180);
        this.spawnShockwave(e.x, midY, '#c026d3', 130);
        this.allies.forEach((a) => {
          if (a.hp > 0 && Math.abs(a.x - e.x) < 260) {
            this.applyKnockback(a, 'ally', 1.25);
          }
        });
        const rally = this.stageTier >= 4 ? ['tank', 'artillery'] : ['runner', 'ufo'];
        rally.forEach((rk, i) => {
          const mob = this.spawnEnemy(rk);
          if (mob) mob.x = Math.min(936, e.x + 35 + i * 24);
        });
        this.spawnText(e.x, baseY - 38, '🔥 魔王狂化！', '#f43f5e', 23);
      }
    }

    // Battle Cats KB threshold check!
    while (e.hp > 0 && e.kbRemaining > 0 && e.hp <= e.nextKbHp) {
      e.kbRemaining -= 1;
      e.nextKbHp = e.maxHp * (e.kbRemaining / e.kbCount);
      this.applyKnockback(e, 'enemy', e.isBoss ? 0.85 : 1.0);
    }

    if (e.hp <= 0) {
      if (!fromTyping && e.prompt) {
        this.recordDeadPromptGrace(e.prompt, 'enemy');
      }
      if (e.possessing) {
        e.possessing = false;
        e.possessTargetUid = null;
        e.possessTimer = 0;
        sound.possessInterrupt();
        this.spawnShockwave(e.x, midY, '#38bdf8', 68);
        this.spawnText(e.x, baseY - 26, '✨ 阻止附身！', '#38bdf8', 18);
      }
      // Gashadokuro (骸骨機武將) Bone-Pile Revive: collapses into white bones & revives once after 3s unless killed by Base Cannon!
      if (e.reviveOnce && !e.revived && !fromCannon) {
        e.hp = 0;
        e.reviving = true;
        e.reviveTimer = e.reviveDelay || 3.0;
        e.reviveMaxTimer = e.reviveTimer;
        e.prompt = null;
        if (this.lockedTarget?.kind === 'enemy' && this.lockedTarget.uid === e.uid) {
          this.lockedTarget = null;
        }
        e.kbTimer = 0;
        e.kbZ = 0;
        e.kbRot = 0;
        e.attackAnim = 0;
        e.freezeTimer = 0;
        e.slowTimer = 0;
        e.burnTimer = 0;
        e.burnFromCannon = false;
        e.markedTimer = 0;
        e.armorBreakTimer = 0;
        e.wildPressureTimer = 0;
        e.charging = false;
        sound.explosion();
        this.spawnExplosion(e.x, (e.flying ? ay : gy) - 28, '#e4e0d5', 12);
        this.spawnExplosion(e.x, (e.flying ? ay : gy) - 34, '#14c98e', 6);
        this.spawnText(e.x, (e.flying ? ay : gy) - 62, '💀 化為白骨！', '#e4e0d5', 16);
        this.syncTargetPrompts();
        return;
      }
      if (e.orbitalSatellites > 0) {
        this.cleanupBossSatellites(e.uid);
      }
      // star_mite splits into 2 fast mini mites on non-cannon death!
      if (e.splitCount > 0 && !e.isSplitChild && !fromCannon && this.enemies.length < 18) {
        for (let i = 0; i < e.splitCount; i++) {
          const child = this.spawnEnemy('star_mite');
          if (child) {
            child.isSplitChild = true;
            child.splitCount = 0;
            child.scale = Number((e.scale * 0.68).toFixed(2));
            child.maxHp = Math.max(35, Math.round(e.maxHp * 0.36));
            child.hp = child.maxHp;
            child.atk = Math.max(8, Math.round(e.atk * 0.65));
            child.speed = Math.round(e.speed * 1.32);
            child.reward = 12;
            child.kbCount = 1;
            child.kbRemaining = 0;
            child.x = Math.max(55, Math.min(935, e.x + (i === 0 ? -18 : 18)));
          }
        }
        this.spawnText(e.x, (e.flying ? ay : gy) - 68, '✨ 裂核分裂！', '#32e0c4', 16);
      } else if (e.splitCount > 0 && !e.isSplitChild && fromCannon) {
        this.spawnText(e.x, (e.flying ? ay : gy) - 72, '💥 徹底消滅！', '#fde047', 16);
      }
      // nova_bomber backfires into surrounding enemies when destroyed early by typing or base cannon!
      if (e.selfDestruct && !e.selfDestructed && (fromTyping || fromCannon) && !this._novaBackfiring) {
        this._novaBackfiring = true;
        const rad = e.backfireRadius || 155;
        const backY = (e.flying ? ay : gy) - 32;
        const backDmg = Math.round(135 * this.atkMult);
        sound.explosion();
        this.spawnShockwave(e.x, backY, '#ffe14d', rad);
        this.spawnShockwave(e.x, backY, '#b91c48', rad * 0.7);
        this.spawnExplosion(e.x, backY, '#ffe14d', 16);
        for (const other of this.enemies) {
          if (other.uid !== e.uid && other.hp > 0 && Math.abs(other.x - e.x) <= rad) {
            this.damageEnemy(other, backDmg, '#ffe14d', true, false, true);
            if (other.hp > 0 && !other.isBoss && other.kbTimer <= 0) {
              this.applyKnockback(other, 'enemy', 1.0);
            }
          }
        }
        this._novaBackfiring = false;
        this.spawnText(e.x, backY - 42, '💥 反炸敵群！', '#ffe14d', 18);
      }
      // void_jelly returns stolen energy (x1.5) + bonus when defeated!
      if (e.energyDrain > 0) {
        const refund = Math.round((e.stolenEnergy || 0) * 1.5 + 25);
        this.addEnergy(refund);
        this.spawnEnergyOrbs(e.x, (e.flying ? ay : gy) - 34, 3);
        this.spawnText(e.x, (e.flying ? ay : gy) - 72, `⚡ 奪回 +${refund}`, '#ffd166', 16);
      }
      this.kills += 1;
      if (e.isGattai || e.typeId === 'yokai_gattai') {
        this.gattaiKills += 1;
        if (this.save) {
          this.save.totalGattaiKills = (this.save.totalGattaiKills || 0) + 1;
        }
        this.callbacks.onAchievementCheck?.({
          maxCombo: this.maxCombo,
          bossBreaks: this.bossBreaks,
          kbMode: this.kbMode,
          gattaiKills: this.gattaiKills,
        });
      }
      if (fromCombiner && (e.isBoss || e.isGattai || e.typeId === 'yokai_gattai')) {
        this.combineTitanKills += 1;
        if (this.save) {
          this.save.totalCombineTitanKills = (this.save.totalCombineTitanKills || 0) + 1;
        }
        this.callbacks.onAchievementCheck?.({
          maxCombo: this.maxCombo,
          bossBreaks: this.bossBreaks,
          kbMode: this.kbMode,
          combineTitanKills: this.combineTitanKills,
        });
      }
      if (this.reactorTimer > 0) {
        for (const a of this.allies) {
          if (a.hp <= 0) continue;
          if (fromCombiner && a.isCombiner && a.fusionClass === 'beast_beast') {
            this.gainBeastSoul(a, 18);
          } else if (a.isBeast && a.track === 'native_beast' && (a.lv || 1) >= FORM_UNLOCK_LEVEL) {
            this.gainBeastSoul(a, 18);
          }
        }
      }
      const energyGain = fromTyping
        ? e.reward
        : (this.reactorTimer > 0 ? Math.max(4, Math.round(e.reward * 0.25)) : 0);
      if (energyGain > 0) {
        this.addEnergy(energyGain);
        if (fromTyping) {
          this.spawnEnergyOrbs(e.x, (e.flying ? ay : gy) - 32, 3);
        }
      }
      // Demon Flame Affix: death nova flame wave!
      if (e.demonAffix === 'flame') {
        const novaDmg = Math.max(15, Math.round(e.atk * 0.58));
        this.spawnShockwave(e.x, midY, '#f97316', 105);
        this.spawnShockwave(e.x, midY, '#c026d3', 72);
        this.spawnExplosion(e.x, midY, '#f97316', 14);
        for (const a of this.allies) {
          if (a.hp > 0 && !a.flying && Math.abs(a.x - e.x) <= 95) {
            this.damageAlly(a, novaDmg, e);
          }
        }
      }
      this.spawnExplosion(e.x, (e.flying ? ay : gy) - 32, e.color, e.isBoss ? 24 : 11);
      this.spawnShockwave(e.x, (e.flying ? ay : gy) - 32, e.accent || '#fde047', e.isBoss ? 90 : 48);
      if (e.reviveOnce && !e.revived && fromCannon) {
        this.spawnText(e.x, (e.flying ? ay : gy) - 76, '💥 大砲粉碎！', '#fde047', 17);
      }
      if (energyGain > 0) {
        this.spawnText(
          e.x,
          (e.flying ? ay : gy) - 56,
          `+${energyGain}⚡`,
          fromTyping ? '#fde047' : '#cbd5e1',
          fromTyping ? 15 : 12
        );
      }
      // Boss Duel sub-boss defeat synergy: breaks primary Boss shield, blasts 12% HP & opens burst window!
      if (this.isBossDuel && e.isDuelSubBoss) {
        this.triggerBossDuelBreak(e.x, gy - 54, 0.12, '💥 破陣重創！');
      }
      // Boss Duel primary Boss defeat: immediate victory!
      if (this.isBossDuel && e.isDuelPrimaryBoss) {
        for (const other of this.enemies) {
          if (other.uid !== e.uid && other.hp > 0) {
            other.hp = 0;
            this.spawnExplosion(other.x, (other.flying ? ay : gy) - 32, other.color || '#f43f5e', 8);
          }
        }
        this.enemyBaseHp = 0;
        if (this.running) {
          this.finishBattle(true);
        }
      }
    }
  }

  gainBeastSoul(a, amount) {
    if (!a || a.hp <= 0 || this.reactorTimer <= 0 || (a.beastFrenzyTimer || 0) > 0) return;
    const isBeastCombiner = Boolean(a.isCombiner && a.fusionClass === 'beast_beast');
    const isNativeBeast = Boolean(a.isBeast && a.track === 'native_beast' && (a.lv || 1) >= FORM_UNLOCK_LEVEL);
    if (!isBeastCombiner && !isNativeBeast) return;
    a.beastSoul = Math.min(100, (a.beastSoul || 0) + amount);
    if (a.beastSoul >= 100) {
      a.beastSoul = 0;
      a.beastFrenzyTimer = 6.0;
      const healRatio = isBeastCombiner ? 0.1 : 0.12;
      a.hp = Math.min(a.maxHp, a.hp + Math.max(4, Math.round(a.maxHp * healRatio)));
      const gySoul = a.flying ? (this.renderer?.airY || 140) : (this.renderer?.groundY || 320);
      this.spawnShockwave(a.x, gySoul - 44, a.accent || '#fb923c', 78);
      this.spawnText(a.x, gySoul - 72, '🔥 獸魂狂化！', '#fb923c', 15);
    }
  }

  damageAlly(a, rawDmg, attacker = null, guardRoll = Math.random(), opts = {}) {
    if (a.invulnTimer > 0 || a.hp <= 0) return null;
    const ignoreDefense = Boolean(opts && opts.ignoreDefense);

    // Shield Mecha, Aegis-Blade & Hawk-Paladin cover: take the highest damage reduction among live guardians
    let auraMult = 1;
    if (!ignoreDefense) {
      if (a.typeId !== 'shield' && a.typeId !== 'combine_aegisblade') {
        const guardedByCombiner = this.allies.some(
          (s) => s.hp > 0 && s.typeId === 'combine_aegisblade' && s.x >= a.x - 12 && s.x - a.x <= 150
        );
        if (guardedByCombiner) {
          auraMult = Math.min(auraMult, 0.75);
        } else {
          const guarded = this.allies.some(
            (s) => s.hp > 0 && s.typeId === 'shield' && s.form !== 'beast' && s.x >= a.x - 10 && s.x - a.x <= 120
          );
          if (guarded) auraMult = Math.min(auraMult, 0.8);
        }
      }
      if (!a.flying && a.typeId !== 'combine_hawkpaladin') {
        const guardedByHawk = this.allies.some(
          (s) => s.hp > 0 && s.typeId === 'combine_hawkpaladin' && Math.abs(s.x - a.x) <= 160
        );
        if (guardedByHawk) auraMult = Math.min(auraMult, 0.82);
      }
    }

    // Pure Humanoid Ace (Lv.2+): Sovereign Resonance grants +8% guard to humanoids, +4% to hybrid combiners (when reactor active)
    let bonusGuard = 0;
    if (!ignoreDefense && !a.isBeast && this.reactorTimer > 0) {
      const hasAceResonance = this._frameCacheValid
        ? this._hasAceResonance
        : this.allies.some(
          (u) => u.hp > 0 && u.passiveId === 'sovereign_resonance' && (u.lv || 1) >= FORM_UNLOCK_LEVEL
        );
      if (hasAceResonance) {
        bonusGuard = a.form === 'hybrid' || a.fusionClass === 'beast_human' ? 0.04 : 0.08;
      }
    }

    // Thick Armor Plating (b1b) & Titan Fortress Keystone (b4)
    const b1bRank = this.talentRank('b1b');
    const plateReduce = b1bRank === 1 ? 0.08 : b1bRank === 2 ? 0.15 : b1bRank >= 3 ? 0.22 : 0;
    const fortressReduce = this.hasTalent('b4') ? 0.15 : 0;
    const pctReduce = ignoreDefense ? 0 : 1 - auraMult * (1 - plateReduce) * (1 - fortressReduce);

    const defDisabled = (a.defBreakTimer || 0) > 0;
    // Resolve defense + guard roll (ignoreDefense bypasses def, guard, pctReduce & shield absorption)
    const res = resolveMechaDefenseDamage({
      rawDmg,
      defense: a.def || 0,
      guardChance: Math.min(0.95, (a.guardChance ?? 0.5) + bonusGuard),
      pctReduce,
      shieldHp: a.shieldHp || 0,
      armorPierce: attacker?.armorPierce || 0,
      defDisabled,
      ignoreDefense,
      roll: guardRoll,
    });

    a.shieldHp = res.remainingShieldHp;
    a.hp -= res.hpDmg;
    if (!ignoreDefense) {
      a.lastGuardSuccess = res.guardSuccess;
    }
    a.hitFlash = 0.1;

    // Form & combiner hit reactions (skipped on ignoreDefense True DoT; gated by active typing reactor)
    if (!ignoreDefense && a.hp > 0 && this.reactorTimer > 0) {
      if (res.guardSuccess) {
        if (a.isCombiner && a.fusionClass === 'human_human' && (a.guardShieldCd || 0) <= 0) {
          a.guardShieldCd = 2.0;
          a.shieldHp = Math.min(a.maxHp, (a.shieldHp || 0) + Math.max(2, Math.round(a.maxHp * 0.04)));
        } else if (a.passiveId === 'tactical_cover') {
          a.shieldHp = Math.min(a.maxHp, (a.shieldHp || 0) + Math.max(2, Math.round(a.maxHp * 0.05)));
        } else if (a.passiveId === 'precision_counter') {
          a.attackCd = Math.max(0, (a.attackCd || 0) * 0.55);
        } else if (a.passiveId === 'armor_regroup') {
          a.hp = Math.min(a.maxHp, a.hp + Math.max(2, Math.round(a.maxHp * 0.04)));
          a.attackCd = Math.max(0, (a.attackCd || 0) * 0.7);
        } else if (a.passiveId === 'aerial_lock') {
          a.attackCd = Math.max(0, (a.attackCd || 0) * 0.65);
          a.diveCd = Math.max(0, (a.diveCd || 0) - 1.2);
        } else if (a.passiveId === 'blast_bulwark') {
          a.hp = Math.min(a.maxHp, a.hp + Math.max(2, Math.round(a.maxHp * 0.04)));
          a.attackCd = Math.max(0, (a.attackCd || 0) * 0.65);
        }
      } else {
        if (a.isCombiner && a.fusionClass === 'beast_beast') {
          this.gainBeastSoul(a, 24);
        } else if (a.passiveId === 'scar_retaliation') {
          a.scarStacks = Math.min(5, (a.scarStacks || 0) + 1);
        } else if (a.isBeast && a.track === 'native_beast' && (a.lv || 1) >= FORM_UNLOCK_LEVEL) {
          this.gainBeastSoul(a, 22);
        }
      }
    }

    if (!ignoreDefense && (a.guardTextCd || 0) <= 0) {
      const gy = a.flying ? (this.renderer?.airY || 140) : (this.renderer?.groundY || 320);
      if (!res.guardSuccess && (a.def || 0) > 0) {
        a.guardTextCd = 0.75;
        this.spawnText(a.x, gy - 62, '💢 破防', '#fb923c', 13);
      } else if (res.guardSuccess && rawDmg - res.hpDmg >= 5) {
        a.guardTextCd = 0.95;
        this.spawnText(a.x, gy - 62, '🛡️ 格擋', '#38bdf8', 13);
      }
    }

    // Thorns Shockwave (b2) on frontline melee allies — skipped on ignoreDefense True DoT
    const b2Rank = this.talentRank('b2');
    if (!ignoreDefense && b2Rank > 0 && attacker && attacker.hp > 0 && a.range < 100 && Math.abs(attacker.x - a.x) <= 135 && this.reactorTimer > 0) {
      const reflectRatio = b2Rank === 1 ? 0.3 : b2Rank === 2 ? 0.55 : 0.8;
      const reflectDmg = Math.max(6, Math.round(rawDmg * reflectRatio));
      this.damageEnemy(attacker, reflectDmg, '#38bdf8', false);
      const splashDmg = Math.max(4, Math.round(reflectDmg * 0.5));
      for (const other of this.enemies) {
        if (other.uid !== attacker.uid && other.hp > 0 && !other.flying && Math.abs(other.x - a.x) <= 130) {
          this.damageEnemy(other, splashDmg, '#38bdf8', false);
        }
      }
    }

    // Lv.5+ Shield Mecha evolution perk: counter-shockwave on hit (skipped on ignoreDefense True DoT)
    if (!ignoreDefense && a.typeId === 'shield' && a.evoStage >= 1 && a.counterCd <= 0 && this.reactorTimer > 0) {
      a.counterCd = 1.1;
      const gy = this.renderer?.groundY || 320;
      this.spawnShockwave(a.x + 16, gy - 38, '#ff9f1c', 68);
      for (const e of this.enemies) {
        if (e.hp > 0 && !e.flying && Math.abs(e.x - a.x) <= 88) {
          this.damageEnemy(e, Math.max(8, Math.round(a.atk * 1.15)), '#0284c7', false);
        }
      }
    }

    while (a.hp > 0 && a.kbRemaining > 0 && a.hp <= a.nextKbHp) {
      a.kbRemaining -= 1;
      a.nextKbHp = a.maxHp * (a.kbRemaining / a.kbCount);
      this.applyKnockback(a, 'ally', 0.9);
    }

    // Unyielding Iron Shield (b1): multi-rank 35% / 55% / 75% survive + shield restore
    const b1Rank = this.talentRank('b1');
    if (a.hp <= 0 && a.typeId === 'shield' && !a.survivedOnce && b1Rank > 0) {
      const chance = b1Rank === 1 ? 0.35 : b1Rank === 2 ? 0.55 : 0.75;
      if (Math.random() < chance) {
        a.hp = 1;
        a.shieldHp = Math.round(a.maxHp * 0.25);
        a.survivedOnce = true;
        a.invulnTimer = 1.5;
        this.spawnText(a.x, (this.renderer?.groundY || 320) - 68, '🛡️ 撐住了！', '#ff9f1c', 15);
      }
    }
    if (a.hp <= 0 && a.isCombiner) {
      this.combineCooldown = COMBINE_COOLDOWN;
    }
    return res;
  }

  triggerEnemyBasePassive() {
    if (!this.enemyBaseSkillConfigs || this.enemyBaseSkillConfigs.length === 0) return null;
    if (this.enemyBaseHp <= 0 || (this.enemyBasePassiveGlobalCd || 0) > 0) return null;
    const gy = this.renderer?.groundY || 320;
    const bossBarrierActive = (this.isDemon || this.isConquest) && this.enemies.some((e) => e.isBoss && e.hp > 0);

    for (let i = 0; i < this.enemyBaseSkillConfigs.length; i++) {
      const cfg = this.enemyBaseSkillConfigs[i];
      if ((this.enemyBaseSkillCds?.[cfg.id] || 0) > 0) continue;
      // Anti-stall lock: never re-stack enemy barrier while shield is up or while Demon Boss barrier is active
      if (cfg.id === 'barrier' && ((this.enemyBaseShieldHp || 0) > 0 || bossBarrierActive)) continue;
      if (this.enemyBaseDefenseRng() >= cfg.procChance) continue;

      this.enemyBaseSkillCds[cfg.id] = cfg.cooldown;
      this.enemyBasePassiveGlobalCd = 2.0;
      this.enemyBasePassiveFlash = 0.32;
      this.enemyBasePassiveTriggers += 1;

      if (cfg.id === 'pulse') {
        const minX = cfg.minAllyX || 680;
        for (const a of this.allies) {
          if (a.hp > 0 && a.x >= minX) {
            this.applyKnockback(a, 'ally', cfg.pushPower || 0.75);
          }
        }
        this.spawnShockwave(908, gy - 54, '#c084fc', 130);
        this.spawnText(845, gy - 128, '🌊 魔震脈衝！', '#c084fc', 18);
        sound.knockback();
        return 'pulse';
      }

      if (cfg.id === 'barrier') {
        const shieldCap = Math.round(this.enemyBaseMaxHp * (cfg.maxShieldRatio || ((this.isDemon || this.isConquest) ? 0.08 : 0.12)));
        const shieldGain = Math.round(this.enemyBaseMaxHp * (cfg.shieldRatio || 0.05));
        this.enemyBaseMaxShieldHp = Math.max(this.enemyBaseMaxShieldHp || 0, shieldCap);
        this.enemyBaseShieldHp = Math.min(shieldCap, (this.enemyBaseShieldHp || 0) + shieldGain);
        this.spawnShockwave(924, gy - 60, '#e879f9', 108);
        this.spawnText(845, gy - 128, '🛡️ 魔盾結界！', '#e879f9', 18);
        sound.summon(true);
        return 'barrier';
      }

      if (cfg.id === 'thunder') {
        const minX = cfg.minAllyX || 600;
        const maxTargets = cfg.maxTargets || 3;
        const targets = this.allies
          .filter((a) => a.hp > 0 && a.x >= minX)
          .sort((a, b) => b.x - a.x)
          .slice(0, maxTargets);
        const originX = 918;
        const originY = gy - 72;
        for (const a of targets) {
          const ty = a.flying ? gy - (a.flyHeight || 115) : gy - 34;
          if (this.chainArcs.length < MAX_CHAIN_ARCS) {
            this.chainArcs.push({
              x1: originX,
              y1: originY,
              x2: a.x,
              y2: ty,
              color: '#f43f5e',
              life: 0.26,
              maxLife: 0.26,
            });
          }
          a.shockTimer = Math.max(a.shockTimer || 0, cfg.shockSec || 1.4);
          this.damageAlly(a, cfg.dmg || 26);
        }
        this.spawnShockwave(908, gy - 64, '#f43f5e', 110);
        this.spawnText(845, gy - 128, '⚡ 魔雷反擊！', '#f43f5e', 18);
        sound.overdrive();
        return 'thunder';
      }
    }
    return null;
  }

  damageEnemyBase(dmg, showNumber = false) {
    if (this.enemyBaseHp <= 0) return;
    let effDmg = dmg;
    if (this.isDemon || this.isConquest) {
      const bossAlive = this.enemies.some((e) => e.isBoss && e.hp > 0);
      if (bossAlive) {
        effDmg = Math.max(10, Math.round(effDmg * 0.3));
      }
      effDmg = Math.min(effDmg, Math.max(80, Math.round(this.enemyBaseMaxHp * 0.03)));
    }

    const defRes = resolveMechaDefenseDamage({
      rawDmg: effDmg,
      defense: this.enemyBaseDef || 0,
      guardChance: this.enemyBaseGuardChance ?? 0.12,
      pctReduce: 0,
      shieldHp: this.enemyBaseShieldHp || 0,
      armorPierce: this.armorPen || 0,
      roll: this.enemyBaseDefenseRng(),
    });
    this.enemyBaseShieldHp = defRes.remainingShieldHp;
    this.enemyBaseHp = Math.max(0, this.enemyBaseHp - defRes.hpDmg);
    this.enemyBaseHitFlash = 0.11;
    if (defRes.guardSuccess && (this.enemyBaseDef || 0) > 0) {
      this.enemyBaseBlockFlash = 0.22;
    }

    if (showNumber) {
      this.spawnText(935, (this.renderer?.groundY || 320) - 96, `-${defRes.hpDmg}`, '#38bdf8', 14);
    }

    if (this.enemyBaseHp > 0) {
      this.triggerEnemyBasePassive();
    }

    if (!this.bossSpawned && this.stage.bossTriggerRatio > 0 && this.enemyBaseHp / this.enemyBaseMaxHp <= this.stage.bossTriggerRatio) {
      this.bossSpawned = true;
      sound.bossSpawn();
      this.triggerShake(16, 0.45);
      this.spawnShockwave(920, (this.renderer?.groundY || 320) - 56, this.isDemon ? '#c026d3' : '#f43f5e', 160);
      this.allies.forEach((a) => {
        this.applyKnockback(a, 'ally', 1.4);
      });
      if (this.stage.doubleBoss) {
        const boost = (this.stage.bossScaleBoost || 1.0) * 0.68;
        const b1 = this.spawnEnemy(this.stage.bossType || 'boss', boost, true);
        const b2 = this.spawnEnemy(this.stage.bossType || 'boss', boost, true);
        if (b1) b1.x = 940;
        if (b2) b2.x = 900;
      } else {
        this.spawnEnemy(this.stage.bossType || 'boss', this.stage.bossScaleBoost || 1.0, true);
      }
      const escorts = this.stage.bossEscorts || [];
      escorts.forEach((typeKey, idx) => {
        const mob = this.spawnEnemy(typeKey);
        if (mob) mob.x = 936 - idx * 18;
      });
      this.spawnText(560, 110, this.isDemon ? '👑 魔王降臨！' : '⚠️ 魔王登場！', this.isDemon ? '#e879f9' : '#f43f5e', 25);
    }

    if (this.enemyBaseHp <= 0) {
      this.finishBattle(true);
    } else {
      this.syncBgmMode();
    }
  }

  triggerBasePassiveDefense() {
    if (!this.baseSkillConfigs || this.baseSkillConfigs.length === 0) return null;
    if (this.playerBaseHp <= 0 || this.reactorTimer <= 0) return null;
    const gy = this.renderer?.groundY || 320;

    for (let i = 0; i < this.baseSkillConfigs.length; i++) {
      const cfg = this.baseSkillConfigs[i];
      if ((this.baseSkillCds?.[cfg.id] || 0) > 0) continue;
      if (this.baseDefenseRng() >= cfg.procChance) continue;

      this.baseSkillCds[cfg.id] = cfg.cooldown;
      if (this.baseSkillFlashes) this.baseSkillFlashes[cfg.id] = 0.45;
      this.playerBasePassiveFlash = 0.32;
      this.basePassiveTriggers += 1;

      if (cfg.id === 'pulse') {
        const rangeX = cfg.rangeX || 400;
        for (const e of this.enemies) {
          if (e.hp > 0 && e.x <= rangeX) {
            this.applyKnockback(e, 'enemy', cfg.pushPower || 1.0);
          }
        }
        this.spawnShockwave(112, gy - 54, '#38bdf8', 135);
        this.spawnText(155, gy - 128, '🌊 護城脈衝！', '#38bdf8', 18);
        sound.knockback();
        return 'pulse';
      }

      if (cfg.id === 'barrier') {
        const shieldCap = Math.round(this.playerBaseMaxHp * (cfg.maxShieldRatio || 0.35));
        const shieldGain = Math.round(this.playerBaseMaxHp * (cfg.shieldRatio || 0.12));
        this.playerBaseMaxShieldHp = Math.max(this.playerBaseMaxShieldHp || 0, shieldCap);
        this.playerBaseShieldHp = Math.min(shieldCap, (this.playerBaseShieldHp || 0) + shieldGain);
        this.spawnShockwave(92, gy - 60, '#22d3ee', 105);
        this.spawnText(155, gy - 128, '🛡️ 光盾結界！', '#22d3ee', 18);
        sound.summon(true);
        return 'barrier';
      }

      if (cfg.id === 'thunder') {
        const rangeX = cfg.rangeX || 440;
        const maxTargets = cfg.maxTargets || 4;
        let targets = this.enemies
          .filter((e) => e.hp > 0 && e.x <= rangeX)
          .sort((a, b) => a.x - b.x)
          .slice(0, maxTargets);
        if (targets.length === 0) {
          targets = this.enemies
            .filter((e) => e.hp > 0)
            .sort((a, b) => a.x - b.x)
            .slice(0, 1);
        }
        const originX = 104;
        const originY = gy - 72;
        for (const e of targets) {
          const ty = e.flying ? gy - (e.flyHeight || 115) : gy - 34;
          if (this.chainArcs.length < MAX_CHAIN_ARCS) {
            this.chainArcs.push({
              x1: originX,
              y1: originY,
              x2: e.x,
              y2: ty,
              color: '#facc15',
              life: 0.26,
              maxLife: 0.26,
            });
          }
          e.slowTimer = Math.max(e.slowTimer || 0, cfg.slowSec || 2.2);
          this.damageEnemy(e, cfg.dmg || 45, '#facc15', true, false, false);
        }
        this.spawnShockwave(110, gy - 64, '#facc15', 110);
        this.spawnText(155, gy - 128, '⚡ 雷網反擊！', '#facc15', 18);
        sound.overdrive();
        return 'thunder';
      }
    }
    return null;
  }

  damagePlayerBase(dmg, opts = {}) {
    if (this.playerBaseHp <= 0) return null;
    // 60s Sprint is pure speed practice — base never collapses so kids finish the full 60s!
    if (this.trainingKind === 'sprint') {
      const sprintDmg = Math.round(dmg * 0.35);
      this.playerBaseHp = Math.max(Math.round(this.playerBaseMaxHp * 0.25), this.playerBaseHp - sprintDmg);
      this.playerBaseHitFlash = 0.11;
      return { blocked: false, guardSuccess: false, effectiveArmorPct: 0, hpDmg: sprintDmg, remainingShieldHp: this.playerBaseShieldHp };
    }

    const defRes = resolveFortressDefenseDamage({
      rawDmg: dmg,
      armorPct: this.playerBaseArmorPct || 0,
      blockChance: this.playerBaseBlockChance || 0,
      blockExtraReduce: this.playerBaseBlockExtraReduce ?? 0.45,
      shieldHp: this.playerBaseShieldHp || 0,
      armorPierce: opts?.armorPierce || 0,
      reactorActive: this.reactorTimer > 0,
      roll: this.baseDefenseRng(),
    });
    this.playerBaseShieldHp = defRes.remainingShieldHp;
    this.playerBaseHp = Math.max(0, this.playerBaseHp - defRes.hpDmg);
    this.playerBaseHitFlash = 0.11;
    if (defRes.blocked) {
      this.playerBaseBlockFlash = 0.22;
      if ((this.playerBaseGuardTextCd || 0) <= 0) {
        this.playerBaseGuardTextCd = 0.8;
        sound.shieldHit();
        const gy = this.renderer?.groundY || 320;
        this.spawnShockwave(66, gy - 64, '#facc15', 56);
        this.spawnText(95, gy - 122, '🛡️ 要塞格擋', '#fde047', 15);
      }
    }
    this.triggerShake(defRes.blocked ? 4 : 6, 0.16);

    // Gold-purchased base passive defense skills (probabilistic, reactor-powered, zero active input)
    if (this.playerBaseHp > 0 && this.reactorTimer > 0) {
      this.triggerBasePassiveDefense();
    }

    // Titan Fortress Keystone (b4): Emergency knockback wave + Rune choice (2 shields OR base/squad heal)
    if (!this.emergencyWaveUsed && this.hasTalent('b4') && this.reactorTimer > 0 && this.playerBaseHp / this.playerBaseMaxHp <= 0.45) {
      this.emergencyWaveUsed = true;
      sound.cannon('knockback');
      this.triggerShake(14, 0.35);
      this.spawnShockwave(120, (this.renderer?.groundY || 320) - 56, '#38bdf8', 160);
      this.enemies.forEach((e) => {
        this.applyKnockback(e, 'enemy', 1.6);
      });
      if (this.keystoneRune('b4') === 'fortress_heal') {
        const baseHeal = Math.round(this.playerBaseMaxHp * 0.25);
        this.playerBaseHp = Math.min(this.playerBaseMaxHp, this.playerBaseHp + baseHeal);
        for (const a of this.allies) {
          if (a.hp > 0) {
            a.hp = Math.min(a.maxHp, a.hp + Math.round(a.maxHp * 0.35));
            a.shieldHp = Math.max(a.shieldHp || 0, Math.round(a.maxHp * 0.25));
          }
        }
        this.spawnText(260, 125, '💚 要塞急救！', '#4ade80', 21);
      } else {
        const shieldDef = MECHA_UNITS.find((u) => u.id === 'shield');
        if (shieldDef) {
          const shieldLv = this.save.unitLevels?.shield || 1;
          const shieldForm = getActiveMechaForm('shield', this.save.unitForms, shieldLv);
          const dropCard = { def: shieldDef, lv: shieldLv, evoStage: getEvolutionStage(shieldLv), form: shieldForm };
          const s1 = this.spawnAlly(dropCard);
          const s2 = this.spawnAlly(dropCard);
          if (s1) s1.x = 120;
          if (s2) s2.x = 165;
        }
        this.spawnText(260, 125, '🏰 鐵衛援軍！', '#38bdf8', 21);
      }
    }

    if (this.playerBaseHp <= 0) {
      this.finishBattle(false);
    } else {
      this.syncBgmMode();
    }
    return defRes;
  }

  setKbMode(nextMode) {
    if (!KB_MODES[nextMode]) return;
    this.kbMode = nextMode;
    const nextDef = KB_MODES[nextMode] || KB_MODES.guide;
    this.typingDmgBonus = 1 + (nextDef.dmgBonus || 0) + (this.conquestBonuses?.typingBonus || 0);
    this.kbCannonChargeBonus = nextDef.cannonChargeBonus || 0;
    this.kbBossArmorBreakBonus = nextDef.bossArmorBreakBonus || 0;
    this.kbFinisherBossBonus = nextDef.finisherBossBonus || 0;
    const spdPts = this.save?.statPointsSpent?.spd || 0;
    const effSpd = spdPts <= 15 ? spdPts : 15 + (spdPts - 15) * 0.5;
    this.critChance = Math.min(0.75, 0.05 + effSpd * 0.03 + (nextDef.critBonus || 0));
    // Track the most lenient keyboard mode used during battle to prevent last-second blind toggling
    if ((KB_MODE_STRICTNESS[nextMode] ?? 0) < (KB_MODE_STRICTNESS[this.worstKbModeUsed] ?? 0)) {
      this.worstKbModeUsed = nextMode;
    }
  }

  finishBattle(victory) {
    if (!this.running) return;
    this.stop();
    this.emitHud();
    this.renderer?.render?.(this);
    sound.setBgmMode('lobby');
    sound.duckBgmForSpeech(1400);
    const resultVictory = this.trainingKind === 'sprint' ? true : Boolean(victory);
    const chestEligible = canClaimMysteryChest({
      victory: resultVictory,
      trainingKind: this.trainingKind,
      hits: this.hits,
      endlessWave: this.endlessWave,
    });
    if (chestEligible) sound.victory();
    else sound.defeat();

    const accuracy = this.hits + this.misses > 0 ? Math.round((this.hits / (this.hits + this.misses)) * 100) : 100;
    const accMult = getAccuracyRewardMult(accuracy);
    let stars = 0;
    if (victory) {
      stars = 1;
      if (this.playerBaseHp / this.playerBaseMaxHp >= 0.6) stars += 1;
      if (accuracy >= 75) stars += 1;
    }

    const multInfo = getRewardMultiplier(this.save, this.worstKbModeUsed);
    const prevStars = this.isConquest
      ? (this.save.conquest?.captured?.[this.stage.conquestNodeId]?.stars || 0)
      : this.isDemon
        ? (this.save.demonStageStars?.[this.stage.demonStageNum] || 0)
        : (this.save.stageStars?.[this.stage.id] || 0);
    const isConquestDefense =
      this.isConquest &&
      this.stage.conquestRunType === 'defense' &&
      Boolean(this.stage.conquestDefenseRewardEligible);
    const isRepeat = !this.isTraining && prevStars > 0 && !isConquestDefense;
    const repeatMult = isConquestDefense ? CONQUEST_DEFENSE_REWARD_MULT : isRepeat ? 0.55 : 1.0;
    const isDailyBounty = Boolean(
      victory &&
      !this.isDemon &&
      !this.isTraining &&
      !this.isConquest &&
      isDailyBountyActive(this.save, this.stage, this.battleDateStr)
    );
    let effectiveRepeatMult = repeatMult;
    const fortuneMult = this.paragonFortuneMult || 1.0;
    const posAccBonus = Math.max(0, accMult - 1);
    const negAccScale = accMult < 1 ? accMult : 1;
    const fortuneBonus = Math.max(0, fortuneMult - 1);
    const calcEffectiveGoldMult = (starBonus = 0) =>
      Math.min(
        MAX_POSITIVE_GOLD_MULT,
        Number((multInfo.totalMult + posAccBonus + starBonus + fortuneBonus).toFixed(4))
      ) * negAccScale;

    let rawBaseGold;
    let baseBonusExp;
    let feverGold = 0;
    let extraStarGold = 0;
    let goldReward;

    if (this.trainingKind === 'sprint') {
      if (this.hits <= 0) {
        rawBaseGold = 0;
        baseBonusExp = 0;
        goldReward = 0;
      } else {
        const trainingTierMult = getProgressRewardScale(this.save);
        const participation = Math.min(1, this.hits / MYSTERY_CHEST_SPRINT_MIN_HITS);
        rawBaseGold = Math.round((25 * participation + Math.min(this.hits, 160) * 0.85) * trainingTierMult);
        baseBonusExp = Math.round(15 * participation + Math.min(this.hits, 200) * 0.35);
        feverGold = Math.round(Math.min(40, this.feverHits) * accMult);
        goldReward = Math.round(rawBaseGold * calcEffectiveGoldMult(0)) + feverGold;
      }
    } else if (this.trainingKind === 'endless') {
      if (this.hits <= 0) {
        rawBaseGold = 0;
        baseBonusExp = 0;
        goldReward = 0;
      } else {
        const trainingTierMult = getProgressRewardScale(this.save);
        const endlessRawCap = Math.round(420 * trainingTierMult);
        const w = Math.max(1, this.endlessWave);
        const w1 = Math.min(w, 5);
        const w2 = Math.max(0, Math.min(w, 12) - 5);
        const w3 = Math.max(0, Math.min(w, 20) - 12);
        const w4 = Math.max(0, w - 20);
        const participation = Math.min(1, this.hits / MYSTERY_CHEST_ENDLESS_MIN_HITS);
        rawBaseGold = Math.min(
          endlessRawCap,
          Math.round((20 + w1 * 24 + w2 * 14 + w3 * 7 + w4 * 2 + Math.min(this.kills, 150) * 0.4) * participation * trainingTierMult)
        );
        baseBonusExp = Math.round((15 + Math.min(w, 20) * 14) * participation);
        feverGold = Math.round(Math.min(60, this.feverHits) * accMult);
        goldReward = Math.round(rawBaseGold * calcEffectiveGoldMult(0)) + feverGold;
      }
    } else if (this.isConquest) {
      rawBaseGold = this.stage.rewardGold;
      const maxNormalBaseBonusExp = 20 + STAGES.length * 8;
      const conquestOrder = Math.max(1, Number(this.stage.conquestOrder) || 1);
      baseBonusExp = victory
        ? Math.round((maxNormalBaseBonusExp + 58 + (conquestOrder - 1) * 3) * CONQUEST_EXP_MULT)
        : 5;
      if (victory) {
        const starBonus = stars === 3 ? 0.05 : 0;
        feverGold = Math.round(Math.min(60, this.feverHits) * accMult);
        if (isRepeat && !isConquestDefense && stars > prevStars) {
          extraStarGold = Math.round(rawBaseGold * 0.25 * (stars - prevStars));
        }
        goldReward =
          Math.round(rawBaseGold * repeatMult * calcEffectiveGoldMult(starBonus)) +
          feverGold +
          extraStarGold;
      } else {
        const participation = Math.min(1, this.hits / 25);
        const baseDamageRatio = this.enemyBaseMaxHp > 0
          ? Math.max(0, Math.min(1, 1 - this.enemyBaseHp / this.enemyBaseMaxHp))
          : 0;
        const killRatio = Math.min(1, (this.kills || 0) / 10);
        const progressFactor = Math.min(1, 0.2 + 0.3 * killRatio + 0.5 * baseDamageRatio);
        goldReward = Math.round(rawBaseGold * 0.18 * participation * progressFactor * accMult * (prevStars > 0 ? 0.55 : 1.0));
      }
    } else {
      rawBaseGold = this.stage.rewardGold;
      const maxNormalBaseBonusExp = 20 + STAGES.length * 8;
      baseBonusExp = victory
        ? (this.isDemon
          ? maxNormalBaseBonusExp + 16 + (this.stageTier - 1) * 14
          : 20 + this.stageTier * 8)
        : 5;
      if (victory) {
        if (isDailyBounty) {
          rawBaseGold = getDailyBountyBaseGold(this.save, this.stage);
          effectiveRepeatMult = 1.0;
        }
        const starBonus = stars === 3 ? 0.05 : 0;
        feverGold = Math.round(Math.min(60, this.feverHits) * accMult);
        if (isRepeat && stars > prevStars) {
          extraStarGold = Math.round(this.stage.rewardGold * 0.25 * (stars - prevStars));
        }
        goldReward = Math.round(rawBaseGold * effectiveRepeatMult * calcEffectiveGoldMult(starBonus)) + feverGold + extraStarGold;
      } else {
        // Defeat consolation scales with typing participation AND actual battle progress (0 hits = 0 gold)
        const participation = Math.min(1, this.hits / 25);
        const baseDamageRatio = this.enemyBaseMaxHp > 0
          ? Math.max(0, Math.min(1, 1 - this.enemyBaseHp / this.enemyBaseMaxHp))
          : 0;
        const killRatio = Math.min(1, (this.kills || 0) / 10);
        const progressFactor = Math.min(1, 0.2 + 0.3 * killRatio + 0.5 * baseDamageRatio);
        goldReward = Math.round(rawBaseGold * 0.18 * participation * progressFactor * accMult * effectiveRepeatMult);
      }
    }

    const baseBonusExpScaled = Math.round(baseBonusExp * multInfo.expTotalMult);
    const bonusExp = victory
      ? Math.round(baseBonusExpScaled * (1 + (this.conquestExpBonus || 0)))
      : baseBonusExpScaled;

    this.callbacks.onBattleEnd({
      victory: resultVictory,
      chestEligible,
      stars,
      goldReward,
      rawBaseGold,
      feverBonusGold: feverGold,
      extraStarGold,
      rewardMult: multInfo.totalMult,
      expMult: multInfo.expTotalMult,
      diffBonus: multInfo.diffBonus,
      kbBonus: multInfo.kbBonus,
      accMult,
      repeatMult: effectiveRepeatMult,
      isRepeat,
      isDailyBounty,
      battleDateStr: this.battleDateStr,
      kbMode: this.worstKbModeUsed,
      earnedExp: this.earnedExp + bonusExp,
      crateBaseExp: this.earnedExp + baseBonusExpScaled,
      bonusExp,
      hits: this.hits,
      misses: this.misses,
      kills: this.kills,
      accuracy,
      maxCombo: this.maxCombo,
      bossBreaks: this.bossBreaks,
      airdropsCollected: this.airdropsCollected,
      cannonsFired: this.cannonsFired,
      gattaiKills: this.gattaiKills,
      combinesTriggered: this.combinesTriggered,
      combineTitanKills: this.combineTitanKills,
      difficulty: this.save?.settings?.difficulty || 'starter',
      lang: this.save?.settings?.lang || 'zh',
      typingZone: this.save?.settings?.typingZone || 'all',
      fullBaseHp: this.playerBaseHp >= this.playerBaseMaxHp,
      isConquest: this.isConquest,
      conquestNodeId: this.stage.conquestNodeId || null,
      conquestRegionId: this.stage.conquestRegionId || null,
      conquestRunType: this.stage.conquestRunType || null,
      conquestFirstCapture: Boolean(this.isConquest && victory && prevStars === 0),
      isDemon: this.isDemon,
      isTraining: this.isTraining,
      trainingKind: this.trainingKind,
      endlessWave: this.endlessWave,
      demonStageNum: this.stage.demonStageNum || 0,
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
    pushCapped(this.shockwaves, {
      x,
      y,
      color,
      maxRadius,
      life: 0.26,
      maxLife: 0.26,
    }, MAX_SHOCKWAVES);
  }

  spawnMuzzleFlash(x, y, color = '#facc15', radius = 18, life = 0.18) {
    pushCapped(this.muzzleFlashes, {
      x,
      y,
      color,
      radius,
      life,
      maxLife: life,
    }, MAX_MUZZLE_FLASHES);
  }

  spawnEnergyOrbs(x, y, count = 1) {
    for (let i = 0; i < count; i++) {
      pushCapped(this.energyOrbs, {
        fromX: x + (i - (count - 1) / 2) * 18,
        fromY: y + (i - (count - 1) / 2) * 8,
        t: -i * 0.08,
        duration: count > 1 ? 0.6 : 0.52,
      }, MAX_ENERGY_ORBS);
    }
  }

  spawnText(x, y, text, color = '#fff', size = 15) {
    pushCapped(this.floatingTexts, { x, y, text, color, size, life: 0.95, maxLife: 0.95 }, MAX_FLOATING_TEXTS);
  }

  emitHud() {
    const primaryPrompt = this.getLockedPrompt();
    const primaryCode = primaryPrompt ? primaryPrompt.keys[primaryPrompt.progress]?.code : null;
    const candidateCodes = this._hudCandidateCodes;
    candidateCodes.clear();

    if (this.airdrop && this.airdrop.prompt) {
      const ac = this.airdrop.prompt.keys[this.airdrop.prompt.progress]?.code;
      if (ac) candidateCodes.add(ac);
    }
    if (this.combineOffer && this.combineOffer.prompt) {
      const cc = this.combineOffer.prompt.keys[this.combineOffer.prompt.progress]?.code;
      if (cc) candidateCodes.add(cc);
    }
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.hp <= 0 || !e.prompt) continue;
      const ec = e.prompt.keys[e.prompt.progress]?.code;
      if (ec) candidateCodes.add(ec);
    }
    if (this.enemyBasePrompt) {
      const bc = this.enemyBasePrompt.keys[this.enemyBasePrompt.progress]?.code;
      if (bc) candidateCodes.add(bc);
    }
    if (this.playerBasePrompt) {
      const pc = this.playerBasePrompt.keys[this.playerBasePrompt.progress]?.code;
      if (pc) candidateCodes.add(pc);
    }

    // Single-pass ally counts by typeId
    const counts = this._allyCountsByType;
    for (let i = 0; i < this.cards.length; i++) {
      counts[this.cards[i].def.id] = 0;
    }
    for (let i = 0; i < this.allies.length; i++) {
      const a = this.allies[i];
      if (a.hp > 0 && counts[a.typeId] !== undefined) {
        counts[a.typeId] += 1;
      }
    }

    if (!this._hudCards || this._hudCards.length !== this.cards.length) {
      this._hudCards = this.cards.map((c) => ({
        def: c.def,
        lv: c.lv,
        evoStage: c.evoStage,
        form: c.form,
        cost: c.cost,
        cooldown: c.cooldown,
        maxCooldown: c.maxCooldown,
        activeCount: 0,
        canAfford: false,
        cdRatio: 0,
      }));
    }
    for (let i = 0; i < this.cards.length; i++) {
      const c = this.cards[i];
      const hc = this._hudCards[i];
      hc.def = c.def;
      hc.lv = c.lv;
      hc.evoStage = c.evoStage;
      hc.form = c.form;
      hc.cost = c.cost;
      hc.cooldown = c.cooldown;
      hc.maxCooldown = c.maxCooldown;
      hc.activeCount = counts[c.def.id] || 0;
      hc.canAfford = this.energy >= c.cost && c.cooldown <= 0;
      hc.cdRatio = c.maxCooldown > 0 ? Math.min(1, c.cooldown / c.maxCooldown) : 0;
    }

    this.callbacks?.onHudUpdate?.({
      energy: Math.floor(this.energy),
      maxEnergy: this.getMaxEnergy(),
      walletLevel: this.walletLevel,
      maxWalletLevel: this.maxWalletLevel,
      walletCost: this.getWalletUpgradeCost(),
      cannonRatio: this.turretDef ? Math.min(1, this.cannonCharge / this.turretDef.chargeTime) : 0,
      cannonReady: Boolean(this.turretDef && this.cannonCharge >= this.turretDef.chargeTime),
      turretDef: this.turretDef,
      playerBaseHp: Math.ceil(this.playerBaseHp),
      playerBaseMaxHp: this.playerBaseMaxHp,
      playerBaseShieldHp: Math.ceil(this.playerBaseShieldHp || 0),
      enemyBaseHp: Math.ceil(this.enemyBaseHp),
      enemyBaseMaxHp: this.enemyBaseMaxHp,
      enemyBaseShieldHp: Math.ceil(this.enemyBaseShieldHp || 0),
      combo: this.combo,
      kills: this.kills,
      hits: this.hits,
      feverTimer: this.feverTimer,
      kbMode: this.kbMode,
      trainingKind: this.trainingKind,
      sprintRemaining: this.sprintRemaining,
      endlessWave: this.endlessWave,
      autoDeploy: this.autoDeploy,
      selectedCardIdx: this.selectedCardIdx,
      unitCapPerType: this.unitCapPerType,
      cards: this._hudCards,
      primaryCode,
      candidateCodes,
      enlargeHint: this.enlargeHint,
      overheatTimer: this.overheatTimer,
      overheatRatio: this.overheatTimer > 0 ? Math.min(1, this.overheatTimer / Math.max(0.1, this.overheatMaxTimer)) : 0,
      overheatHeat: this.overheatHeat,
    });
  }
}
