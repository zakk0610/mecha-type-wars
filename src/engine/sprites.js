// Preloaded 2D Cel-Shaded WebP Sprite Registry (Vite-bundled for both Pages & Single-File builds)

import { resolveMechaVisualVariant } from './mechaForms.js';
import {
  parseMechaAttackSpritePath,
  getMechaAttackFallbackKeys,
} from './mechaAnimRenderer.js';
import { getEnemyBaseSpriteKey } from '../data/gameData.js';
import { collectBattleSpriteKeys } from './spritePlanner.js';
export { getEnemyBaseSpriteKey };
export { collectBattleSpriteKeys } from './spritePlanner.js';

import mechaShieldUrl from '../assets/sprites/mecha_shield.webp';
import mechaBeamUrl from '../assets/sprites/mecha_beam.webp';
import mechaFalconUrl from '../assets/sprites/mecha_falcon.webp';
import mechaMissileUrl from '../assets/sprites/mecha_missile.webp';
import mechaSaberUrl from '../assets/sprites/mecha_saber.webp';
import mechaFunnelUrl from '../assets/sprites/mecha_funnel.webp';
import mechaAceUrl from '../assets/sprites/mecha_ace.webp';

import mechaShieldHumanoidUrl from '../assets/sprites/mecha_shield_humanoid.webp';
import mechaBeamHumanoidUrl from '../assets/sprites/mecha_beam_humanoid.webp';
import mechaFalconHumanoidUrl from '../assets/sprites/mecha_falcon_humanoid.webp';
import mechaMissileHumanoidUrl from '../assets/sprites/mecha_missile_humanoid.webp';
import mechaFunnelHumanoidUrl from '../assets/sprites/mecha_funnel_humanoid.webp';

import mechaShieldHumanoidEvoUrl from '../assets/sprites/mecha_shield_humanoid_evo.webp';
import mechaBeamHumanoidEvoUrl from '../assets/sprites/mecha_beam_humanoid_evo.webp';
import mechaFalconHumanoidEvoUrl from '../assets/sprites/mecha_falcon_humanoid_evo.webp';
import mechaMissileHumanoidEvoUrl from '../assets/sprites/mecha_missile_humanoid_evo.webp';
import mechaFunnelHumanoidEvoUrl from '../assets/sprites/mecha_funnel_humanoid_evo.webp';

import mechaShieldEvoUrl from '../assets/sprites/mecha_shield_evo.webp';
import mechaBeamEvoUrl from '../assets/sprites/mecha_beam_evo.webp';
import mechaFalconEvoUrl from '../assets/sprites/mecha_falcon_evo.webp';
import mechaMissileEvoUrl from '../assets/sprites/mecha_missile_evo.webp';
import mechaSaberEvoUrl from '../assets/sprites/mecha_saber_evo.webp';
import mechaFunnelEvoUrl from '../assets/sprites/mecha_funnel_evo.webp';
import mechaAceEvoUrl from '../assets/sprites/mecha_ace_evo.webp';

import mechaCombineAegisbladeUrl from '../assets/sprites/mecha_combine_aegisblade.webp';
import mechaCombineRailcannonUrl from '../assets/sprites/mecha_combine_railcannon.webp';
import mechaCombineSkywingUrl from '../assets/sprites/mecha_combine_skywing.webp';
import mechaCombineMagmasaurUrl from '../assets/sprites/mecha_combine_magmasaur.webp';
import mechaCombineSkyphoenixUrl from '../assets/sprites/mecha_combine_skyphoenix.webp';
import mechaCombineJadewyvernUrl from '../assets/sprites/mecha_combine_jadewyvern.webp';
import mechaCombineDragoonUrl from '../assets/sprites/mecha_combine_dragoon.webp';
import mechaCombineRexarmorUrl from '../assets/sprites/mecha_combine_rexarmor.webp';
import mechaCombineHawkpaladinUrl from '../assets/sprites/mecha_combine_hawkpaladin.webp';

import enemyCubeUrl from '../assets/sprites/enemy_cube.webp';
import enemyRunnerUrl from '../assets/sprites/enemy_runner.webp';
import enemyTankUrl from '../assets/sprites/enemy_tank.webp';
import enemyUfoUrl from '../assets/sprites/enemy_ufo.webp';
import enemyBatUrl from '../assets/sprites/enemy_bat.webp';
import enemyArtilleryUrl from '../assets/sprites/enemy_artillery.webp';
import enemyBossUrl from '../assets/sprites/enemy_boss.webp';
import enemyKappaUrl from '../assets/sprites/enemy_kappa.webp';
import enemyKarakasaUrl from '../assets/sprites/enemy_karakasa.webp';
import enemyChochinUrl from '../assets/sprites/enemy_chochin.webp';
import enemyKamaitachiUrl from '../assets/sprites/enemy_kamaitachi.webp';
import enemyWanyudoUrl from '../assets/sprites/enemy_wanyudo.webp';
import enemyYukionnaUrl from '../assets/sprites/enemy_yukionna.webp';
import enemyRaijinUrl from '../assets/sprites/enemy_raijin.webp';
import enemyKitsuneUrl from '../assets/sprites/enemy_kitsune.webp';
import enemyOniUrl from '../assets/sprites/enemy_oni.webp';
import enemyGashadokuroUrl from '../assets/sprites/enemy_gashadokuro.webp';
import enemyGashadokuroBonesUrl from '../assets/sprites/enemy_gashadokuro_bones.webp';
import enemyYokaiGattaiUrl from '../assets/sprites/enemy_yokai_gattai.webp';
import enemyMenreikiUrl from '../assets/sprites/enemy_menreiki.webp';
import enemySlimeKnightUrl from '../assets/sprites/enemy_slime_knight.webp';
import enemyGoblinRogueUrl from '../assets/sprites/enemy_goblin_rogue.webp';
import enemyPhantomMageUrl from '../assets/sprites/enemy_phantom_mage.webp';
import enemyClockworkGunnerUrl from '../assets/sprites/enemy_clockwork_gunner.webp';
import enemyStoneGolemUrl from '../assets/sprites/enemy_stone_golem.webp';
import enemyImpLancerUrl from '../assets/sprites/enemy_imp_lancer.webp';
import enemyShuraOniUrl from '../assets/sprites/enemy_shura_oni.webp';
import enemyOmegaMechaUrl from '../assets/sprites/enemy_omega_mecha.webp';
import enemyStarMiteUrl from '../assets/sprites/enemy_star_mite.webp';
import enemyStarPylonUrl from '../assets/sprites/enemy_star_pylon.webp';
import enemyGravCrabUrl from '../assets/sprites/enemy_grav_crab.webp';
import enemyVoidJellyUrl from '../assets/sprites/enemy_void_jelly.webp';
import enemyStarSniperUrl from '../assets/sprites/enemy_star_sniper.webp';
import enemyNovaBomberUrl from '../assets/sprites/enemy_nova_bomber.webp';
import enemyAstralSovereignUrl from '../assets/sprites/enemy_astral_sovereign.webp';

import basePlayerUrl from '../assets/sprites/base_player.webp';
import basePlayerEvo1Url from '../assets/sprites/base_player_evo1.webp';
import basePlayerEvo2Url from '../assets/sprites/base_player_evo2.webp';
import baseEnemyUrl from '../assets/sprites/base_enemy.webp';
import baseEnemyCanyonUrl from '../assets/sprites/base_enemy_canyon.webp';
import baseEnemySkybridgeUrl from '../assets/sprites/base_enemy_skybridge.webp';
import baseEnemyPortUrl from '../assets/sprites/base_enemy_port.webp';
import baseEnemyFortressUrl from '../assets/sprites/base_enemy_fortress.webp';
import baseEnemyDemonUrl from '../assets/sprites/base_enemy_demon.webp';
import baseEnemyStargateUrl from '../assets/sprites/base_enemy_stargate.webp';

import turretKnockbackUrl from '../assets/sprites/turret_knockback.webp';
import turretFreezeUrl from '../assets/sprites/turret_freeze.webp';
import turretBurnUrl from '../assets/sprites/turret_burn.webp';
import turretPierceUrl from '../assets/sprites/turret_pierce.webp';

import bgMeadowUrl from '../assets/backgrounds/bg_meadow.webp';
import bgCanyonUrl from '../assets/backgrounds/bg_canyon.webp';
import bgSkybridgeUrl from '../assets/backgrounds/bg_skybridge.webp';
import bgPortUrl from '../assets/backgrounds/bg_port.webp';
import bgFortressUrl from '../assets/backgrounds/bg_fortress.webp';
import bgShrineUrl from '../assets/backgrounds/bg_shrine.webp';
import bgSanctuaryUrl from '../assets/backgrounds/bg_sanctuary.webp';
import bgVolcanoUrl from '../assets/backgrounds/bg_volcano.webp';
import bgStargateUrl from '../assets/backgrounds/bg_stargate.webp';
import bgTalentAssaultUrl from '../assets/backgrounds/bg_talent_assault.webp';
import bgTalentIronwallUrl from '../assets/backgrounds/bg_talent_ironwall.webp';
import bgTalentNavigatorUrl from '../assets/backgrounds/bg_talent_navigator.webp';

import mapR1PlainsUrl from '../assets/backgrounds/map_r1_plains.webp';
import mapR2HarborUrl from '../assets/backgrounds/map_r2_harbor.webp';
import mapR3IslandsUrl from '../assets/backgrounds/map_r3_islands.webp';
import mapR4AbyssUrl from '../assets/backgrounds/map_r4_abyss.webp';

import cutinDefaultUrl from '../assets/cutins/cutin_default.webp';
import cutinAssaultUrl from '../assets/cutins/cutin_assault.webp';
import cutinIronwallUrl from '../assets/cutins/cutin_ironwall.webp';
import cutinNavigatorUrl from '../assets/cutins/cutin_navigator.webp';
import cutinEnemyFortressUrl from '../assets/cutins/cutin_enemy_fortress.webp';
import cutinEnemyDemonUrl from '../assets/cutins/cutin_enemy_demon.webp';
import cutinEnemyMeadowUrl from '../assets/cutins/cutin_enemy_meadow.webp';
import cutinEnemyCanyonUrl from '../assets/cutins/cutin_enemy_canyon.webp';
import cutinEnemySkybridgeUrl from '../assets/cutins/cutin_enemy_skybridge.webp';
import cutinEnemyPortUrl from '../assets/cutins/cutin_enemy_port.webp';
import cutinEnemyShrineUrl from '../assets/cutins/cutin_enemy_shrine.webp';
import cutinEnemyShuraUrl from '../assets/cutins/cutin_enemy_shura.webp';
import cutinEnemyOmegaUrl from '../assets/cutins/cutin_enemy_omega.webp';
import cutinEnemyStargateUrl from '../assets/cutins/cutin_enemy_stargate.webp';

export const MECHA_SPRITE_URLS = {
  shield: mechaShieldUrl,
  beam: mechaBeamUrl,
  falcon: mechaFalconUrl,
  missile: mechaMissileUrl,
  saber: mechaSaberUrl,
  funnel: mechaFunnelUrl,
  ace: mechaAceUrl,
};

export const MECHA_EVO_SPRITE_URLS = {
  shield: mechaShieldEvoUrl,
  beam: mechaBeamEvoUrl,
  falcon: mechaFalconEvoUrl,
  missile: mechaMissileEvoUrl,
  saber: mechaSaberEvoUrl,
  funnel: mechaFunnelEvoUrl,
  ace: mechaAceEvoUrl,
};

// All 5 dual-form mechas (shield, beam, falcon, missile, funnel) preserve v4.6 humanoid sprites
// plus dedicated Lv.5+ humanoid awakening sprites in humanoid form, and v5.0 beast (+ evo) sprites in beast form.
export const MECHA_HUMANOID_SPRITE_URLS = {
  shield: mechaShieldHumanoidUrl,
  beam: mechaBeamHumanoidUrl,
  falcon: mechaFalconHumanoidUrl,
  missile: mechaMissileHumanoidUrl,
  funnel: mechaFunnelHumanoidUrl,
};

export const MECHA_HUMANOID_EVO_SPRITE_URLS = {
  shield: mechaShieldHumanoidEvoUrl,
  beam: mechaBeamHumanoidEvoUrl,
  falcon: mechaFalconHumanoidEvoUrl,
  missile: mechaMissileHumanoidEvoUrl,
  funnel: mechaFunnelHumanoidEvoUrl,
};

export const MECHA_COMBINER_SPRITE_URLS = {
  combine_aegisblade: mechaCombineAegisbladeUrl,
  combine_railcannon: mechaCombineRailcannonUrl,
  combine_skywing: mechaCombineSkywingUrl,
  combine_magmasaur: mechaCombineMagmasaurUrl,
  combine_skyphoenix: mechaCombineSkyphoenixUrl,
  combine_jadewyvern: mechaCombineJadewyvernUrl,
  combine_dragoon: mechaCombineDragoonUrl,
  combine_rexarmor: mechaCombineRexarmorUrl,
  combine_hawkpaladin: mechaCombineHawkpaladinUrl,
};

// Optional Frame-2 Attack-Pose Auto-Discovery Registry (Vite-bundled for Pages & Single-File).
// Drop any `mecha_<id>[_humanoid][_evo]_atk.webp` or `mecha_combine_<name>_atk.webp`
// into src/assets/sprites/ and both renderers will automatically switch to it during strike frames.
const _discoveredAttackSprites =
  typeof import.meta.glob === 'function'
    ? import.meta.glob('../assets/sprites/mecha_*_atk.webp', { eager: true, import: 'default' })
    : {};

export const MECHA_ATTACK_SPRITE_URLS = {};
for (const [filePath, url] of Object.entries(_discoveredAttackSprites)) {
  const key = parseMechaAttackSpritePath(filePath);
  if (key && url) {
    MECHA_ATTACK_SPRITE_URLS[key] = url;
  }
}

export function getMechaAttackSpriteKey(unitId, evoStage = 0, form = null, baseKey = null) {
  return `${baseKey || getMechaSpriteKey(unitId, evoStage, form)}:atk`;
}

export function getMechaAttackSpriteUrl(unitId, evoStage = 0, form = null, baseKey = null) {
  const resolvedBase = baseKey || getMechaSpriteKey(unitId, evoStage, form);
  const candidates = getMechaAttackFallbackKeys(unitId, resolvedBase);
  for (let i = 0; i < candidates.length; i++) {
    const url = MECHA_ATTACK_SPRITE_URLS[candidates[i]];
    if (url) return url;
  }
  return '';
}

export function registerMechaAttackSprite(key, url) {
  if (!key || !url) return null;
  MECHA_ATTACK_SPRITE_URLS[key] = url;
  SPRITE_URL_REGISTRY.set(key, url);
  return loadImg(key, url);
}

export function getCombinerSpriteUrl(combinerId) {
  return MECHA_COMBINER_SPRITE_URLS[combinerId] || '';
}

export function getMechaSpriteUrl(unitId, evoStage = 0, form = null) {
  if (MECHA_COMBINER_SPRITE_URLS[unitId]) {
    return MECHA_COMBINER_SPRITE_URLS[unitId];
  }
  const variant = resolveMechaVisualVariant(unitId, evoStage, form);
  if (variant === 'humanoid_evo' && MECHA_HUMANOID_EVO_SPRITE_URLS[unitId]) {
    return MECHA_HUMANOID_EVO_SPRITE_URLS[unitId];
  }
  if (variant === 'humanoid' && MECHA_HUMANOID_SPRITE_URLS[unitId]) {
    return MECHA_HUMANOID_SPRITE_URLS[unitId];
  }
  if (variant === 'evo' && MECHA_EVO_SPRITE_URLS[unitId]) {
    return MECHA_EVO_SPRITE_URLS[unitId];
  }
  return MECHA_SPRITE_URLS[unitId] || '';
}

export function getMechaSpriteKey(unitId, evoStage = 0, form = null) {
  if (MECHA_COMBINER_SPRITE_URLS[unitId]) {
    return `ally:${unitId}`;
  }
  const variant = resolveMechaVisualVariant(unitId, evoStage, form);
  if (variant === 'humanoid_evo' && MECHA_HUMANOID_EVO_SPRITE_URLS[unitId]) {
    return `ally:${unitId}:humanoid_evo`;
  }
  if (variant === 'humanoid' && MECHA_HUMANOID_SPRITE_URLS[unitId]) {
    return `ally:${unitId}:humanoid`;
  }
  if (variant === 'evo' && MECHA_EVO_SPRITE_URLS[unitId]) {
    return `ally:${unitId}:evo`;
  }
  return `ally:${unitId}`;
}

export const ENEMY_SPRITE_URLS = {
  cube: enemyCubeUrl,
  runner: enemyRunnerUrl,
  tank: enemyTankUrl,
  ufo: enemyUfoUrl,
  bat: enemyBatUrl,
  artillery: enemyArtilleryUrl,
  boss: enemyBossUrl,
  kappa: enemyKappaUrl,
  karakasa: enemyKarakasaUrl,
  chochin: enemyChochinUrl,
  kamaitachi: enemyKamaitachiUrl,
  wanyudo: enemyWanyudoUrl,
  yukionna: enemyYukionnaUrl,
  raijin: enemyRaijinUrl,
  kitsune: enemyKitsuneUrl,
  oni: enemyOniUrl,
  gashadokuro: enemyGashadokuroUrl,
  gashadokuro_bones: enemyGashadokuroBonesUrl,
  yokai_gattai: enemyYokaiGattaiUrl,
  menreiki: enemyMenreikiUrl,
  slime_knight: enemySlimeKnightUrl,
  goblin_rogue: enemyGoblinRogueUrl,
  phantom_mage: enemyPhantomMageUrl,
  clockwork_gunner: enemyClockworkGunnerUrl,
  stone_golem: enemyStoneGolemUrl,
  imp_lancer: enemyImpLancerUrl,
  shura_oni: enemyShuraOniUrl,
  omega_mecha: enemyOmegaMechaUrl,
  star_mite: enemyStarMiteUrl,
  star_pylon: enemyStarPylonUrl,
  grav_crab: enemyGravCrabUrl,
  void_jelly: enemyVoidJellyUrl,
  star_sniper: enemyStarSniperUrl,
  nova_bomber: enemyNovaBomberUrl,
  astral_sovereign: enemyAstralSovereignUrl,
};

export const BASE_SPRITE_URLS = {
  player: basePlayerUrl,
  player_evo1: basePlayerEvo1Url,
  player_evo2: basePlayerEvo2Url,
  enemy: baseEnemyUrl,
  enemy_canyon: baseEnemyCanyonUrl,
  enemy_skybridge: baseEnemySkybridgeUrl,
  enemy_port: baseEnemyPortUrl,
  enemy_fortress: baseEnemyFortressUrl,
  enemy_demon: baseEnemyDemonUrl,
  enemy_stargate: baseEnemyStargateUrl,
};

export const TURRET_SPRITE_URLS = {
  knockback: turretKnockbackUrl,
  freeze: turretFreezeUrl,
  burn: turretBurnUrl,
  pierce: turretPierceUrl,
};

export function getTurretSpriteUrl(turretId) {
  return TURRET_SPRITE_URLS[turretId] || TURRET_SPRITE_URLS.knockback;
}

export const STAGE_BG_URLS = {
  meadow: bgMeadowUrl,
  canyon: bgCanyonUrl,
  skybridge: bgSkybridgeUrl,
  port: bgPortUrl,
  fortress: bgFortressUrl,
  shrine: bgShrineUrl,
  sanctuary: bgSanctuaryUrl,
  volcano: bgVolcanoUrl,
  stargate: bgStargateUrl,
};

export const TALENT_BG_URLS = {
  assault: bgTalentAssaultUrl,
  ironwall: bgTalentIronwallUrl,
  navigator: bgTalentNavigatorUrl,
};

export const CONQUEST_MAP_BG_URLS = {
  r1: mapR1PlainsUrl,
  r2: mapR2HarborUrl,
  r3: mapR3IslandsUrl,
  r4: mapR4AbyssUrl,
};

export function getConquestMapBgUrl(regionId) {
  return CONQUEST_MAP_BG_URLS[regionId] || CONQUEST_MAP_BG_URLS.r1;
}

export const CUTIN_SPRITE_URLS = {
  default: cutinDefaultUrl,
  assault: cutinAssaultUrl,
  ironwall: cutinIronwallUrl,
  navigator: cutinNavigatorUrl,
  enemy_fortress: cutinEnemyFortressUrl,
  enemy_demon: cutinEnemyDemonUrl,
  enemy_meadow: cutinEnemyMeadowUrl,
  enemy_canyon: cutinEnemyCanyonUrl,
  enemy_skybridge: cutinEnemySkybridgeUrl,
  enemy_port: cutinEnemyPortUrl,
  enemy_shrine: cutinEnemyShrineUrl,
  enemy_shura: cutinEnemyShuraUrl,
  enemy_omega: cutinEnemyOmegaUrl,
  enemy_stargate: cutinEnemyStargateUrl,
};

export function getPlayerBaseSpriteUrl(evoStage = 0) {
  const evo = Number(evoStage) || 0;
  if (evo >= 2) return BASE_SPRITE_URLS.player_evo2 || BASE_SPRITE_URLS.player;
  if (evo === 1) return BASE_SPRITE_URLS.player_evo1 || BASE_SPRITE_URLS.player;
  return BASE_SPRITE_URLS.player || '';
}

export function getStageBgUrl(theme) {
  if (!theme) return STAGE_BG_URLS.meadow;
  const baseKey = theme.startsWith('demon_') ? theme.slice(6) : theme;
  return STAGE_BG_URLS[baseKey] || STAGE_BG_URLS.meadow;
}

export function getTalentBgUrl(branch) {
  return TALENT_BG_URLS[branch] || '';
}

const imageCache = new Map();
const SPRITE_URL_REGISTRY = new Map();
for (const [k, url] of Object.entries(MECHA_SPRITE_URLS)) SPRITE_URL_REGISTRY.set(`ally:${k}`, url);
for (const [k, url] of Object.entries(MECHA_EVO_SPRITE_URLS)) SPRITE_URL_REGISTRY.set(`ally:${k}:evo`, url);
for (const [k, url] of Object.entries(MECHA_HUMANOID_SPRITE_URLS)) SPRITE_URL_REGISTRY.set(`ally:${k}:humanoid`, url);
for (const [k, url] of Object.entries(MECHA_HUMANOID_EVO_SPRITE_URLS)) SPRITE_URL_REGISTRY.set(`ally:${k}:humanoid_evo`, url);
for (const [k, url] of Object.entries(MECHA_COMBINER_SPRITE_URLS)) SPRITE_URL_REGISTRY.set(`ally:${k}`, url);
for (const [key, url] of Object.entries(MECHA_ATTACK_SPRITE_URLS)) SPRITE_URL_REGISTRY.set(key, url);
for (const [k, url] of Object.entries(ENEMY_SPRITE_URLS)) SPRITE_URL_REGISTRY.set(`enemy:${k}`, url);
for (const [k, url] of Object.entries(BASE_SPRITE_URLS)) SPRITE_URL_REGISTRY.set(`base:${k}`, url);
for (const [k, url] of Object.entries(TURRET_SPRITE_URLS)) SPRITE_URL_REGISTRY.set(`turret:${k}`, url);
for (const [k, url] of Object.entries(STAGE_BG_URLS)) SPRITE_URL_REGISTRY.set(`bg:${k}`, url);
for (const [k, url] of Object.entries(TALENT_BG_URLS)) SPRITE_URL_REGISTRY.set(`talent_bg:${k}`, url);
for (const [k, url] of Object.entries(CONQUEST_MAP_BG_URLS)) SPRITE_URL_REGISTRY.set(`map:${k}`, url);
for (const [k, url] of Object.entries(CUTIN_SPRITE_URLS)) SPRITE_URL_REGISTRY.set(`cutin:${k}`, url);

function loadImg(key, url) {
  if (typeof Image === 'undefined' || !url) return null;
  if (imageCache.has(key)) return imageCache.get(key);
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  imageCache.set(key, img);
  return img;
}

export function preloadSpriteKey(key) {
  const url = SPRITE_URL_REGISTRY.get(key);
  if (!url) return null;
  return loadImg(key, url);
}

export function preloadBattleSprites(stage, save = null, options = {}) {
  const keys = collectBattleSpriteKeys(stage, save, options);
  for (const key of keys) {
    preloadSpriteKey(key);
  }
  return keys;
}

export function preloadAllSprites() {
  Object.entries(MECHA_SPRITE_URLS).forEach(([k, url]) => loadImg(`ally:${k}`, url));
  Object.entries(MECHA_EVO_SPRITE_URLS).forEach(([k, url]) => loadImg(`ally:${k}:evo`, url));
  Object.entries(MECHA_HUMANOID_SPRITE_URLS).forEach(([k, url]) => loadImg(`ally:${k}:humanoid`, url));
  Object.entries(MECHA_HUMANOID_EVO_SPRITE_URLS).forEach(([k, url]) => loadImg(`ally:${k}:humanoid_evo`, url));
  Object.entries(MECHA_COMBINER_SPRITE_URLS).forEach(([k, url]) => loadImg(`ally:${k}`, url));
  Object.entries(MECHA_ATTACK_SPRITE_URLS).forEach(([key, url]) => loadImg(key, url));
  Object.entries(ENEMY_SPRITE_URLS).forEach(([k, url]) => loadImg(`enemy:${k}`, url));
  Object.entries(BASE_SPRITE_URLS).forEach(([k, url]) => loadImg(`base:${k}`, url));
  Object.entries(TURRET_SPRITE_URLS).forEach(([k, url]) => loadImg(`turret:${k}`, url));
  Object.entries(STAGE_BG_URLS).forEach(([k, url]) => loadImg(`bg:${k}`, url));
  Object.entries(TALENT_BG_URLS).forEach(([k, url]) => loadImg(`talent_bg:${k}`, url));
  Object.entries(CONQUEST_MAP_BG_URLS).forEach(([k, url]) => loadImg(`map:${k}`, url));
  Object.entries(CUTIN_SPRITE_URLS).forEach(([k, url]) => loadImg(`cutin:${k}`, url));
}

export function getSprite(key) {
  let img = imageCache.get(key);
  if (!img) {
    img = preloadSpriteKey(key);
  }
  if (img && img.complete && img.naturalWidth > 0) return img;
  return null;
}

export function getTurretSprite(turretId) {
  return getSprite(`turret:${turretId}`);
}

export function getEnemyBaseSprite(theme = 'meadow', isDemon = false) {
  const key = getEnemyBaseSpriteKey(theme, isDemon);
  return getSprite(key) || (isDemon ? getSprite('base:enemy_demon') : null) || getSprite('base:enemy');
}

export function getMechaSprite(unitId, evoStage = 0, form = null, cachedKey = null) {
  const key = cachedKey || getMechaSpriteKey(unitId, evoStage, form);
  return (
    getSprite(key) ||
    (key.endsWith(':humanoid_evo') ? getSprite(`ally:${unitId}:humanoid`) : null) ||
    getSprite(`ally:${unitId}`)
  );
}

export function getMechaAttackSprite(unitId, evoStage = 0, form = null, cachedKey = null) {
  const baseKey = cachedKey || getMechaSpriteKey(unitId, evoStage, form);
  const exact = getSprite(`${baseKey}:atk`);
  if (exact) return exact;
  if (baseKey.endsWith(':humanoid_evo')) {
    return getSprite(`ally:${unitId}:humanoid:atk`);
  }
  if (baseKey.endsWith(':evo')) {
    return getSprite(`ally:${unitId}:atk`);
  }
  return null;
}

export function getMechaPoseSprite(unitId, evoStage = 0, form = null, cachedKey = null, useAttackPose = false) {
  if (useAttackPose) {
    const atkImg = getMechaAttackSprite(unitId, evoStage, form, cachedKey);
    if (atkImg) return atkImg;
  }
  return getMechaSprite(unitId, evoStage, form, cachedKey);
}
