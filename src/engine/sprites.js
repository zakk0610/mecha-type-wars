// Preloaded 2D Cel-Shaded WebP Sprite Registry (Vite-bundled for both Pages & Single-File builds)

import mechaShieldUrl from '../assets/sprites/mecha_shield.webp';
import mechaBeamUrl from '../assets/sprites/mecha_beam.webp';
import mechaMissileUrl from '../assets/sprites/mecha_missile.webp';
import mechaSaberUrl from '../assets/sprites/mecha_saber.webp';
import mechaFunnelUrl from '../assets/sprites/mecha_funnel.webp';
import mechaAceUrl from '../assets/sprites/mecha_ace.webp';

import enemyCubeUrl from '../assets/sprites/enemy_cube.webp';
import enemyRunnerUrl from '../assets/sprites/enemy_runner.webp';
import enemyTankUrl from '../assets/sprites/enemy_tank.webp';
import enemyUfoUrl from '../assets/sprites/enemy_ufo.webp';
import enemyArtilleryUrl from '../assets/sprites/enemy_artillery.webp';
import enemyBossUrl from '../assets/sprites/enemy_boss.webp';

import basePlayerUrl from '../assets/sprites/base_player.webp';
import baseEnemyUrl from '../assets/sprites/base_enemy.webp';

export const MECHA_SPRITE_URLS = {
  shield: mechaShieldUrl,
  beam: mechaBeamUrl,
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
  artillery: enemyArtilleryUrl,
  boss: enemyBossUrl,
};

export const BASE_SPRITE_URLS = {
  player: basePlayerUrl,
  enemy: baseEnemyUrl,
};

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
}

export function getSprite(key) {
  const img = imageCache.get(key);
  if (img && img.complete && img.naturalWidth > 0) return img;
  return null;
}
