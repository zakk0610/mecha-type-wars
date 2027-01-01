// Pure-JS Stage Sprite Preload Planner (headless Node testable, zero .webp imports)

import { resolveMechaVisualVariant } from './mechaForms.js';
import { getEnemyBaseSpriteKey } from '../data/gameData.js';

export const MECHA_SPRITE_IDS = ['shield', 'beam', 'falcon', 'missile', 'saber', 'funnel', 'ace'];
export const MECHA_HUMANOID_IDS = ['shield', 'beam', 'falcon', 'missile', 'funnel'];
export const COMBINER_SPRITE_IDS = [
  'combine_aegisblade',
  'combine_railcannon',
  'combine_skywing',
  'combine_magmasaur',
  'combine_skyphoenix',
  'combine_jadewyvern',
  'combine_dragoon',
  'combine_rexarmor',
  'combine_hawkpaladin',
];
export const ENEMY_SPRITE_IDS = [
  'cube',
  'runner',
  'tank',
  'ufo',
  'bat',
  'artillery',
  'boss',
  'kappa',
  'karakasa',
  'chochin',
  'kamaitachi',
  'wanyudo',
  'yukionna',
  'raijin',
  'kitsune',
  'oni',
  'gashadokuro',
  'gashadokuro_bones',
  'yokai_gattai',
  'menreiki',
  'slime_knight',
  'goblin_rogue',
  'phantom_mage',
  'clockwork_gunner',
  'stone_golem',
  'imp_lancer',
  'shura_oni',
  'omega_mecha',
  'star_mite',
  'star_pylon',
  'grav_crab',
  'void_jelly',
  'star_sniper',
  'nova_bomber',
  'astral_sovereign',
];
export const YOKAI_ENEMY_IDS = new Set([
  'kappa',
  'karakasa',
  'chochin',
  'kamaitachi',
  'wanyudo',
  'yukionna',
  'raijin',
  'kitsune',
  'oni',
  'gashadokuro',
  'menreiki',
]);
export const STAGE_BG_IDS = new Set(['meadow', 'canyon', 'skybridge', 'port', 'fortress', 'shrine', 'sanctuary', 'volcano', 'stargate']);
export const TURRET_IDS = new Set(['knockback', 'freeze', 'burn', 'pierce']);
export const CUTIN_IDS = new Set([
  'default',
  'assault',
  'ironwall',
  'navigator',
  'enemy_fortress',
  'enemy_demon',
  'enemy_meadow',
  'enemy_canyon',
  'enemy_skybridge',
  'enemy_port',
  'enemy_shrine',
  'enemy_shura',
  'enemy_omega',
  'enemy_stargate',
]);

const THEME_TO_ENEMY_CUTIN = {
  meadow: 'enemy_meadow',
  canyon: 'enemy_canyon',
  skybridge: 'enemy_skybridge',
  port: 'enemy_port',
  fortress: 'enemy_fortress',
  shrine: 'enemy_shrine',
  sanctuary: 'enemy_shura',
  volcano: 'enemy_omega',
  stargate: 'enemy_stargate',
};

const MECHA_SET = new Set(MECHA_SPRITE_IDS);
const HUMANOID_SET = new Set(MECHA_HUMANOID_IDS);
const COMBINER_SET = new Set(COMBINER_SPRITE_IDS);
const ENEMY_SET = new Set(ENEMY_SPRITE_IDS);

export function resolveMechaSpriteKey(unitId, evoStage = 0, form = null) {
  if (COMBINER_SET.has(unitId)) return `ally:${unitId}`;
  const variant = resolveMechaVisualVariant(unitId, evoStage, form);
  if (variant === 'humanoid_evo' && HUMANOID_SET.has(unitId)) {
    return `ally:${unitId}:humanoid_evo`;
  }
  if (variant === 'humanoid' && HUMANOID_SET.has(unitId)) {
    return `ally:${unitId}:humanoid`;
  }
  if (variant === 'evo' && MECHA_SET.has(unitId)) {
    return `ally:${unitId}:evo`;
  }
  return `ally:${unitId}`;
}

export function collectBattleSpriteKeys(stage, save = null, options = {}) {
  const keys = new Set();
  const rawTheme = stage?.theme || 'meadow';
  const baseTheme = rawTheme.startsWith('demon_') ? rawTheme.slice(6) : rawTheme;
  if (STAGE_BG_IDS.has(baseTheme)) keys.add(`bg:${baseTheme}`);

  // Player & stage-specific enemy bases
  const clampFortressLv = (v, max) => Math.max(0, Math.min(max, Math.floor(Number(v) || 0)));
  const fl = save?.fortressLevels && typeof save.fortressLevels === 'object' ? save.fortressLevels : null;
  const baseHpLv = fl
    ? clampFortressLv(fl.hp, 20)
    : clampFortressLv(save?.baseHpLevel ?? save?.baseLevel, 20);
  const baseDefLv = fl
    ? clampFortressLv(fl.def, 15)
    : clampFortressLv(save?.baseDefLevel, 15);
  const baseBlockLv = fl
    ? clampFortressLv(fl.block, 10)
    : clampFortressLv(save?.baseBlockLevel, 10);
  const totalBaseLv = baseHpLv + baseDefLv + baseBlockLv;
  keys.add('base:player');
  if (totalBaseLv >= 30) keys.add('base:player_evo2');
  else if (totalBaseLv >= 15) keys.add('base:player_evo1');
  keys.add(getEnemyBaseSpriteKey(rawTheme, Boolean(stage?.isDemon)));
  keys.add(stage?.isDemon ? 'base:enemy_demon' : 'base:enemy');

  // Equipped turret sprite
  const turretId = save?.equippedTurret || 'knockback';
  if (TURRET_IDS.has(turretId)) keys.add(`turret:${turretId}`);

  // Deck mechas (active form + evo stage + optional attack pose, plus base fallback)
  const deckIds = Array.isArray(options.deckIds)
    ? options.deckIds
    : Array.isArray(save?.deck) && save.deck.length > 0
      ? save.deck
      : MECHA_SPRITE_IDS;
  const unitLevels = save?.unitLevels || {};
  const unitForms = save?.unitForms || {};
  for (const unitId of deckIds) {
    if (!MECHA_SET.has(unitId) && !COMBINER_SET.has(unitId)) continue;
    const lv = Number(unitLevels[unitId] || 1);
    const evoStage = lv >= 10 ? 2 : lv >= 5 ? 1 : 0;
    const form = unitForms[unitId] || null;
    const primaryKey = resolveMechaSpriteKey(unitId, evoStage, form);
    keys.add(primaryKey);
    keys.add(`${primaryKey}:atk`);
    keys.add(`ally:${unitId}`);
  }

  // Unlocked combiners that can fuse during battle
  if (Array.isArray(save?.unlockedCombiners)) {
    for (const cid of save.unlockedCombiners) {
      if (COMBINER_SET.has(cid)) {
        keys.add(`ally:${cid}`);
        keys.add(`ally:${cid}:atk`);
      }
    }
  }

  // Stage enemies (Classic waves, PvZ waves, boss escorts, and training pools)
  let hasYokai = false;
  let hasGashadokuro = false;
  const addEnemy = (typeId) => {
    if (!typeId || !ENEMY_SET.has(typeId)) return;
    keys.add(`enemy:${typeId}`);
    if (YOKAI_ENEMY_IDS.has(typeId)) hasYokai = true;
    if (typeId === 'gashadokuro') hasGashadokuro = true;
  };
  if (stage?.trainingKind === 'endless') {
    for (const id of ENEMY_SPRITE_IDS) addEnemy(id);
  } else if (stage?.trainingKind === 'sprint') {
    ['cube', 'runner', 'ufo'].forEach(addEnemy);
  } else {
    if (Array.isArray(stage?.waves)) {
      for (const w of stage.waves) {
        if (w?.type) addEnemy(w.type);
        if (Array.isArray(w?.spawns)) {
          for (const sp of w.spawns) addEnemy(sp?.type);
        }
      }
    }
    if (stage?.bossType) addEnemy(stage.bossType);
    if (stage?.bossDuelConfig) {
      const cfg = stage.bossDuelConfig;
      for (const id of cfg.escortPool || []) addEnemy(id);
      for (const id of cfg.phase2Escorts || []) addEnemy(id);
      for (const id of cfg.phase3Escorts || []) addEnemy(id);
      if (cfg.phase2SummonSubBoss?.type) addEnemy(cfg.phase2SummonSubBoss.type);
    }
    if (Array.isArray(stage?.bossEscorts)) {
      for (const esc of stage.bossEscorts) addEnemy(esc?.type || esc);
    }
    if (Array.isArray(stage?.counterPushSquad)) {
      for (const u of stage.counterPushSquad) addEnemy(u?.type || u);
    }
    if (hasYokai || stage?.isDemon) addEnemy('yokai_gattai');
    if (hasGashadokuro || stage?.isDemon) addEnemy('gashadokuro_bones');
  }

  // Relevant cannon cut-ins only (1 player branch + 1 stage enemy cut-in)
  const branch = options.dominantBranch || 'default';
  keys.add(CUTIN_IDS.has(branch) ? `cutin:${branch}` : 'cutin:default');
  keys.add('cutin:default');
  const stageEnemyCutin = stage?.enemyCannonCutin || THEME_TO_ENEMY_CUTIN[baseTheme] || 'enemy_fortress';
  if (CUTIN_IDS.has(stageEnemyCutin)) keys.add(`cutin:${stageEnemyCutin}`);
  keys.add('cutin:enemy_fortress');
  if (stage?.isDemon) keys.add('cutin:enemy_demon');

  return [...keys];
}
