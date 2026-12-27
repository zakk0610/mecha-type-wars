// Preloaded 2D Cel-Shaded WebP Sprite Registry (Vite-bundled for both Pages & Single-File builds)

import mechaShieldUrl from '../assets/sprites/mecha_shield.webp';
import mechaBeamUrl from '../assets/sprites/mecha_beam.webp';
import mechaFalconUrl from '../assets/sprites/mecha_falcon.webp';
import mechaMissileUrl from '../assets/sprites/mecha_missile.webp';
import mechaSaberUrl from '../assets/sprites/mecha_saber.webp';
import mechaFunnelUrl from '../assets/sprites/mecha_funnel.webp';
import mechaAceUrl from '../assets/sprites/mecha_ace.webp';

import enemyCubeUrl from '../assets/sprites/enemy_cube.webp';
import enemyRunnerUrl from '../assets/sprites/enemy_runner.webp';
import enemyTankUrl from '../assets/sprites/enemy_tank.webp';
import enemyUfoUrl from '../assets/sprites/enemy_ufo.webp';
import enemyBatUrl from '../assets/sprites/enemy_bat.webp';
import enemyArtilleryUrl from '../assets/sprites/enemy_artillery.webp';
import enemyBossUrl from '../assets/sprites/enemy_boss.webp';

import basePlayerUrl from '../assets/sprites/base_player.webp';
import basePlayerEvo1Url from '../assets/sprites/base_player_evo1.webp';
import basePlayerEvo2Url from '../assets/sprites/base_player_evo2.webp';
import baseEnemyUrl from '../assets/sprites/base_enemy.webp';
import baseEnemyDemonUrl from '../assets/sprites/base_enemy_demon.webp';

import bgMeadowUrl from '../assets/backgrounds/bg_meadow.webp';
import bgCanyonUrl from '../assets/backgrounds/bg_canyon.webp';
import bgSkybridgeUrl from '../assets/backgrounds/bg_skybridge.webp';
import bgPortUrl from '../assets/backgrounds/bg_port.webp';
import bgFortressUrl from '../assets/backgrounds/bg_fortress.webp';

import cutinDefaultUrl from '../assets/cutins/cutin_default.webp';
import cutinAssaultUrl from '../assets/cutins/cutin_assault.webp';
import cutinIronwallUrl from '../assets/cutins/cutin_ironwall.webp';
import cutinNavigatorUrl from '../assets/cutins/cutin_navigator.webp';

export const MECHA_SPRITE_URLS = {
  shield: mechaShieldUrl,
  beam: mechaBeamUrl,
  falcon: mechaFalconUrl,
  missile: mechaMissileUrl,
  saber: mechaSaberUrl,
  funnel: mechaFunnelUrl,
  ace: mechaAceUrl,
};

export const ENEMY_SPRITE_URLS = {
  cube: enemyCubeUrl,
  runner: enemyRunnerUrl,
  tank: enemyTankUrl,
  ufo: enemyUfoUrl,
  bat: enemyBatUrl,
  artillery: enemyArtilleryUrl,
  boss: enemyBossUrl,
};

export const BASE_SPRITE_URLS = {
  player: basePlayerUrl,
  player_evo1: basePlayerEvo1Url,
  player_evo2: basePlayerEvo2Url,
  enemy: baseEnemyUrl,
  enemy_demon: baseEnemyDemonUrl,
};

export const STAGE_BG_URLS = {
  meadow: bgMeadowUrl,
  canyon: bgCanyonUrl,
  skybridge: bgSkybridgeUrl,
  port: bgPortUrl,
  fortress: bgFortressUrl,
};

export const CUTIN_SPRITE_URLS = {
  default: cutinDefaultUrl,
  assault: cutinAssaultUrl,
  ironwall: cutinIronwallUrl,
  navigator: cutinNavigatorUrl,
};

export function getStageBgUrl(theme) {
  if (!theme) return STAGE_BG_URLS.meadow;
  const baseKey = theme.startsWith('demon_') ? theme.slice(6) : theme;
  return STAGE_BG_URLS[baseKey] || STAGE_BG_URLS.meadow;
}

const imageCache = new Map();

function loadImg(key, url) {
  if (typeof Image === 'undefined') return null;
  if (imageCache.has(key)) return imageCache.get(key);
  const img = new Image();
  img.src = url;
  imageCache.set(key, img);
  return img;
}

export function preloadAllSprites() {
  Object.entries(MECHA_SPRITE_URLS).forEach(([k, url]) => loadImg(`ally:${k}`, url));
  Object.entries(ENEMY_SPRITE_URLS).forEach(([k, url]) => loadImg(`enemy:${k}`, url));
  Object.entries(BASE_SPRITE_URLS).forEach(([k, url]) => loadImg(`base:${k}`, url));
  Object.entries(STAGE_BG_URLS).forEach(([k, url]) => loadImg(`bg:${k}`, url));
  Object.entries(CUTIN_SPRITE_URLS).forEach(([k, url]) => loadImg(`cutin:${k}`, url));
}

export function getSprite(key) {
  const img = imageCache.get(key);
  if (img && img.complete && img.naturalWidth > 0) return img;
  return null;
}
