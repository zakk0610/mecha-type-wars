// Mecha Continent Stronghold Conquest — Single-Screen 4-Region Fog-of-War Tactical SVG Map UI
// Features: reused stage tactical backdrops (zero new images, zero backdrop-filter),
// 4 distinct region route topologies, animated SVG nodes/routes/chests, in-place coin bursts,
// flag-bearer mecha cycling, hidden fog caches, anti-AFK frontline supplies, and weekly clear bonus chest.

import {
  CONQUEST_REGIONS,
  CONQUEST_NODE_PERKS,
  CONQUEST_STRONGHOLDS,
} from '../data/conquestData.js';
import {
  ENEMY_TYPES,
  ENEMY_BASE_PASSIVE_SKILLS,
  BOSS_SKILLS,
  getStageGimmickDef,
  getEnemyCannonDef,
} from '../data/gameData.js';
import {
  getConquestNode,
  getConquestRegion,
  getRegionNodes,
  getRegionCaches,
  isNodeCaptured,
  isNodeAvailable,
  getNodeState,
  isRegionUnlocked,
  isRegionCleared,
  getActiveAlertForNode,
  getActiveAlerts,
  getConquestBonuses,
  getConquestSupplyInfo,
  claimConquestSupply,
  getWeeklyAlertClearInfo,
  claimWeeklyAlertClearBonus,
  cycleConquestNodeLeader,
  isCacheRevealed,
  isCacheOpened,
  openConquestCache,
  claimRandomChest,
  buildConquestStageConfig,
  getCapturedCount,
  pickDriftingChestCoords,
} from '../engine/conquest.js';
import { getEvolutionStage, getRewardMultiplier } from '../engine/storage.js';
import { getActiveMechaForm } from '../engine/mechaForms.js';
import { getMechaSpriteUrl, getStageBgUrl } from '../engine/sprites.js';
import { uiIcon, uiStars } from './icons.js';
import { showInfoModal } from './infoModal.js';

const REGION_LAND_PATHS = {
  // R1 蒼穹平原：西側高地延伸到寬廣雙叉草原，東端收束至平原指揮堡
  r1: 'M 42,216 C 72,118 205,58 378,56 C 538,54 702,78 824,132 C 878,158 874,244 804,312 C 692,374 440,382 184,358 C 72,344 18,284 42,216 Z',
  // R2 鋼鐵海灣：北岸碼頭與南岸熔爐交錯的 Z 字港灣大陸
  r2: 'M 38,94 C 138,44 358,42 468,94 C 522,120 456,192 536,204 C 632,218 672,78 784,68 C 864,62 886,158 844,238 C 796,326 638,368 486,364 C 318,360 176,348 154,282 C 138,234 218,214 156,184 C 86,154 8,128 38,94 Z',
  // R3 妖月群島：三座弧形主島跳島相連
  r3: 'M 42,248 C 58,156 168,78 292,72 C 378,68 408,136 376,198 C 344,258 244,344 128,348 C 54,350 28,308 42,248 Z M 332,272 C 354,218 456,210 518,242 C 578,274 568,346 472,360 C 378,374 308,328 332,272 Z M 484,116 C 516,58 634,54 708,96 C 788,142 872,188 854,268 C 836,344 720,352 664,296 C 618,248 594,202 526,188 C 474,178 462,154 484,116 Z',
  // R4 暗星邊境：火山裂谷夾擊中央雙線匯聚王座
  r4: 'M 54,186 C 92,98 228,48 422,52 C 616,56 768,76 854,158 C 892,196 890,224 854,260 C 770,342 622,368 458,368 C 254,368 92,324 54,234 Z',
};

const REGION_DECOR_SVG = {
  r1: `
    <path d="M 118,326 C 248,266 368,208 552,192 C 668,182 746,248 836,274" stroke="#38bdf8" stroke-width="10" fill="none" opacity="0.24" stroke-linecap="round"/>
    <path d="M 244,176 Q 290,144 338,176" stroke="#86efac" stroke-width="3" fill="none" opacity="0.45" stroke-linecap="round"/>
    <path d="M 558,298 Q 612,262 666,298" stroke="#86efac" stroke-width="3" fill="none" opacity="0.42" stroke-linecap="round"/>
    <circle cx="176" cy="144" r="24" fill="none" stroke="#4ade80" stroke-width="2" stroke-dasharray="5 7" opacity="0.32"/>
  `,
  r2: `
    <path d="M 218,172 L 456,172 M 412,228 L 656,228" stroke="#7dd3fc" stroke-width="2.5" stroke-dasharray="8 8" opacity="0.36" stroke-linecap="round"/>
    <path d="M 416,54 C 466,138 418,228 452,346" stroke="#0284c7" stroke-width="20" fill="none" opacity="0.24" stroke-linecap="round"/>
    <rect x="614" y="256" width="52" height="14" rx="4" fill="none" stroke="#38bdf8" stroke-width="2" opacity="0.35"/>
  `,
  r3: `
    <circle cx="728" cy="88" r="38" fill="#fb923c" opacity="0.2"/>
    <path d="M 190,322 L 228,322 M 198,322 L 198,346 M 220,322 L 220,346" stroke="#fdba74" stroke-width="3" opacity="0.45" stroke-linecap="round"/>
    <path d="M 318,200 Q 372,186 410,224" stroke="#f97316" stroke-width="2.5" fill="none" stroke-dasharray="4 7" opacity="0.42"/>
    <path d="M 594,254 Q 652,208 696,262" stroke="#fdba74" stroke-width="2.5" fill="none" opacity="0.36"/>
  `,
  r4: `
    <polygon points="274,116 294,76 314,116" fill="#e879f9" opacity="0.28"/>
    <polygon points="628,334 652,290 676,334" fill="#f43f5e" opacity="0.28"/>
    <path d="M 222,208 L 318,174 L 418,218 L 548,172 L 664,218" stroke="#f43f5e" stroke-width="3.5" fill="none" opacity="0.36" stroke-dasharray="7 7"/>
    <circle cx="765" cy="202" r="58" fill="none" stroke="#e879f9" stroke-width="2" stroke-dasharray="6 9" opacity="0.36"/>
  `,
};

/**
 * Pure transform/opacity coin-pop burst anchored directly over a clicked chest or supply button.
 * Zero blocking modal dialogs — players stay immersed on the map.
 */
function spawnInPlaceCoinBurst(anchorEl, { gold, label = '', accent = '#facc15' } = {}) {
  if (typeof document === 'undefined' || !anchorEl?.getBoundingClientRect) return;
  const rect = anchorEl.getBoundingClientRect();
  const cx = Math.round(rect.left + rect.width * 0.5);
  const cy = Math.round(rect.top + rect.height * 0.5);
  const wrap = document.createElement('div');
  wrap.className = 'cq-coin-burst';
  wrap.style.left = `${cx}px`;
  wrap.style.top = `${cy}px`;
  wrap.style.setProperty('--burst-accent', accent);

  const sparks = [0, 45, 90, 135, 180, 225, 270, 315]
    .map((deg, i) => {
      const rad = (deg * Math.PI) / 180;
      const dist = i % 2 === 0 ? 44 : 30;
      const tx = Math.round(Math.cos(rad) * dist);
      const ty = Math.round(Math.sin(rad) * dist);
      return `<span class="cq-spark" style="--tx:${tx}px;--ty:${ty}px;"></span>`;
    })
    .join('');

  wrap.innerHTML = `
    ${sparks}
    <div class="cq-coin-pop">
      <span class="cq-coin-amount">+${gold} ${uiIcon('gold', { size: 17 })}</span>
      ${label ? `<span class="cq-coin-label">${label}</span>` : ''}
    </div>
  `;
  document.body.appendChild(wrap);
  window.setTimeout(() => {
    wrap.remove();
  }, 1050);
}

function getRegionBadgeCounts(save, regionId) {
  const nodes = getRegionNodes(regionId);
  const captured = nodes.filter((n) => isNodeCaptured(save, n.id)).length;
  const alerts = getActiveAlerts(save).filter((a) => getConquestNode(a.id)?.regionId === regionId).length;
  const hiddenCaches = getRegionCaches(regionId).filter(
    (c) => isCacheRevealed(save, c) && !isCacheOpened(save, c.id)
  ).length;
  const hasRandom = save?.conquest?.randomChest?.regionId === regionId;
  return {
    captured,
    total: nodes.length,
    alerts,
    chests: hiddenCaches + (hasRandom ? 1 : 0),
  };
}

function pickDefaultSelectedNode(save, regionId, currentSelectedId) {
  const nodes = getRegionNodes(regionId);
  if (currentSelectedId) {
    const existing = nodes.find((n) => n.id === currentSelectedId);
    if (existing && getNodeState(save, existing) !== 'fog') {
      return existing.id;
    }
  }
  const alerted = nodes.find((n) => getNodeState(save, n) === 'alert');
  if (alerted) return alerted.id;
  const available = nodes.find((n) => getNodeState(save, n) === 'available');
  if (available) return available.id;
  const lastCaptured = [...nodes].reverse().find((n) => isNodeCaptured(save, n.id));
  if (lastCaptured) return lastCaptured.id;
  return nodes[0]?.id || null;
}

function openConquestHelpModal(save) {
  const bonuses = getConquestBonuses(save);
  const activeLines = [];
  if (bonuses.atkBonus > 0) activeLines.push('⚔️ 全軍攻擊已強化');
  if (bonuses.hpBonus > 0) activeLines.push('🛡️ 全軍機甲耐打度已強化');
  if (bonuses.typingBonus > 0) activeLines.push('🎯 打字狙擊威力已強化');
  if (bonuses.cannonDmgBonus > 0) activeLines.push('🔥 基地大砲威力與打字回能已強化');
  if (bonuses.fortuneBonus > 0) activeLines.push('💰 戰後金幣與經驗加成已啟用');

  showInfoModal({
    title: '🗺️ 機甲大陸',
    badge: `已佔領 ${bonuses.totalCapturedCount}/${CONQUEST_STRONGHOLDS.length}`,
    accent: '#38bdf8',
    summary: '在機甲大陸逐一攻佔據點、揭開迷霧航道並插上我方旗幟，讓全軍越來越強！',
    items: [
      {
        label: '❓ 迷霧探索與寶箱',
        text: '佔領據點後會點亮前方的分叉航道，並有機會揭開藏在角落的隱藏寶箱。',
        state: 'accent',
      },
      {
        label: '🎁 前線補給',
        text: '每天準確打字累積鍵數或打贏一場，就能領取前線金幣補給；佔領越多領地補給越豐富。',
        state: 'active',
      },
      {
        label: '🚨 每週反攻警報',
        text: '敵軍每週會隨機偷襲舊領地，擊退就能拿額外金幣；全數擊退還能再領每週守衛箱！',
        state: 'neutral',
      },
      {
        label: '✨ 目前領地強化',
        text: activeLines.length > 0 ? activeLines.join('・') : '佔領第 1 座據點後就會啟動永久領地強化！',
        state: activeLines.length > 0 ? 'active' : 'neutral',
      },
    ],
    note: '整區據點全數佔領後，還會額外啟動區域制霸強化！',
  });
}

function openNodeDetailModal(save, node) {
  const stage = buildConquestStageConfig(save, node);
  if (!stage) return;
  const capturedEntry = save?.conquest?.captured?.[node.id] || null;
  const stars = capturedEntry?.stars || 0;
  const starStr = stars > 0 ? '⭐'.repeat(stars) + '☆'.repeat(3 - stars) : '⚔️ 尚未佔領';
  const alert = getActiveAlertForNode(save, node.id);
  const gimmickDef = getStageGimmickDef(stage);
  const enemyCannon = getEnemyCannonDef(stage, false, false);
  const bossSkill = stage.bossType ? BOSS_SKILLS[stage.bossType] : null;
  const perk = CONQUEST_NODE_PERKS[node.perkKind];
  const enemyBaseBriefMap = {
    pulse: '震開前排',
    barrier: '展開魔盾',
    thunder: '魔雷電擊',
  };
  const enemyBasePassives = stage.enemyBaseSkills
    ? ENEMY_BASE_PASSIVE_SKILLS
      .filter((s) => (Number(stage.enemyBaseSkills[s.id]) || 0) > 0)
      .map((s) => `${s.name}（${enemyBaseBriefMap[s.id] || ''}）`)
    : [];

  const stageEnemyIds = Array.from(
    new Set([
      ...(stage.waves || []).map((w) => w.type),
      ...(stage.bossType ? [stage.bossType] : []),
      ...(stage.bossEscorts || []),
      ...(stage.counterPushSquad || []),
    ])
  );
  const specialEnemies = stageEnemyIds
    .map((id) => ENEMY_TYPES[id])
    .filter((e) => e && (e.isYokai || e.isWordArena) && e.skillName && e.skillDesc);

  const items = [
    ...(stage.conquestAffixDef
      ? [{
        label: `${stage.conquestAffixDef.icon} ${alert ? '反攻戰況' : '據點戰況'}・${stage.conquestAffixDef.name}`,
        text: stage.conquestAffixDef.desc,
        state: 'active',
      }]
      : []),
    ...(gimmickDef
      ? [{
        label: `${gimmickDef.icon} 場地特色・${gimmickDef.badge}`,
        text: gimmickDef.desc,
        state: 'accent',
      }]
      : []),
    ...(perk
      ? [{
        label: `${perk.icon} 佔領強化`,
        text: alert ? `${perk.label}（擊退反攻後立即恢復）` : perk.label,
        state: capturedEntry && !alert ? 'active' : 'neutral',
      }]
      : []),
    ...(enemyCannon
      ? [{
        label: `${enemyCannon.icon} ${enemyCannon.badge}・${enemyCannon.name}`,
        text: enemyCannon.desc,
        state: 'neutral',
      }]
      : []),
    ...(enemyBasePassives.length > 0
      ? [{
        label: '🏰 敵堡反擊技',
        text: `被攻擊時有機率發動：${enemyBasePassives.join('、')}`,
        state: 'neutral',
      }]
      : []),
    ...(bossSkill
      ? [{
        label: `${bossSkill.icon} 首領大招・${bossSkill.name}`,
        text: bossSkill.desc,
        state: 'active',
      }]
      : []),
    {
      label: '💰 基礎獎勵',
      text: `${stage.rewardGold} 金幣起`,
      state: 'accent',
    },
  ];

  const collapsibleSections = specialEnemies.length > 0
    ? [{
      label: '👹 敵軍技能',
      summary: `共 ${specialEnemies.length} 種`,
      items: specialEnemies.map((sp) => ({
        label: `${sp.name}・${sp.skillName}`,
        text: sp.skillDesc,
        state: sp.isBoss ? 'accent' : 'neutral',
      })),
    }]
    : [];

  showInfoModal({
    title: node.name,
    badge: starStr,
    accent: alert ? '#f97316' : '#38bdf8',
    summary: node.subtitle,
    items,
    collapsibleSections,
  });
}

export function renderConquestView(container, opts) {
  const {
    save,
    todayStr,
    activeRegionId,
    selectedNodeId,
    fogHintMsg,
    recentAnim = null,
    sound,
    onSelectRegion,
    onSelectNode,
    onFogHint,
    onLaunchBattle,
    onSaveChanged,
  } = opts;

  const region = getConquestRegion(activeRegionId) && isRegionUnlocked(save, activeRegionId)
    ? getConquestRegion(activeRegionId)
    : CONQUEST_REGIONS[0];
  const nodes = getRegionNodes(region.id);
  const regionCaches = getRegionCaches(region.id);
  const resolvedSelectedId = pickDefaultSelectedNode(save, region.id, selectedNodeId);
  const selectedNode = getConquestNode(resolvedSelectedId) || nodes[0];
  const selectedState = selectedNode ? getNodeState(save, selectedNode) : 'fog';

  const supply = getConquestSupplyInfo(save, todayStr);
  const weeklyClear = getWeeklyAlertClearInfo(save, todayStr);
  const activeAlerts = getActiveAlerts(save);
  const totalCaptured = getCapturedCount(save);
  const multInfo = getRewardMultiplier(save);
  const regionCleared = isRegionCleared(save, region);
  const mapBgUrl = getStageBgUrl(region.mapBgTheme || region.theme);

  const revealedNodeSet = new Set(recentAnim?.revealedNodeIds || []);
  const revealedCacheSet = new Set(recentAnim?.revealedCacheIds || []);

  // Build SVG route edges between prerequisites and nodes within this region
  const routeLinesHtml = [];
  for (const node of nodes) {
    const targetState = getNodeState(save, node);
    const justRevealed = revealedNodeSet.has(node.id);
    for (const reqId of node.requires || []) {
      const src = getConquestNode(reqId);
      if (!src || src.regionId !== region.id) continue;
      const srcCaptured = isNodeCaptured(save, src.id);
      const isLit = srcCaptured && targetState !== 'fog';
      const isCompleted = srcCaptured && isNodeCaptured(save, node.id);
      const mx = (src.x + node.x) * 0.5;
      const my = (src.y + node.y) * 0.5 + (src.y === node.y ? 0 : (node.y < src.y ? -24 : 24));
      const stroke = isCompleted ? '#facc15' : isLit ? '#38bdf8' : '#64748b';
      const dash = isCompleted ? '' : isLit ? 'stroke-dasharray="10 7"' : 'stroke-dasharray="5 9"';
      const width = isCompleted ? 6 : isLit ? 5 : 3.5;
      const opacity = isLit ? 0.96 : 0.45;
      const routeCls = `${isLit && !isCompleted ? 'cq-route-lit' : ''} ${justRevealed ? 'cq-route-just-lit' : ''}`.trim();
      routeLinesHtml.push(
        `<path d="M ${src.x},${src.y} Q ${mx},${my} ${node.x},${node.y}" fill="none" stroke="#0f172a" stroke-width="${width + 4.5}" stroke-linecap="round" opacity="${opacity * 0.78}" ${dash}/>`,
        `<path class="${routeCls}" d="M ${src.x},${src.y} Q ${mx},${my} ${node.x},${node.y}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" opacity="${opacity}" ${dash}/>`
      );
    }
  }

  // Right-edge sea/sky portal aligned cleanly with this region's boss node
  const nextRegion = region.nextRegionId ? getConquestRegion(region.nextRegionId) : null;
  const bossNode = getConquestNode(region.bossNodeId);
  const nextUnlocked = Boolean(nextRegion && isNodeCaptured(save, region.bossNodeId));
  const portalPos = nextRegion && bossNode
    ? { x: 866, y: Math.max(96, Math.min(286, bossNode.y)) }
    : null;
  let nextPortalSvg = '';
  if (nextRegion && bossNode && portalPos) {
    const px = portalPos.x;
    const py = portalPos.y;
    nextPortalSvg = `
      <line class="${nextUnlocked ? 'cq-route-lit' : ''}" x1="${bossNode.x + 38}" y1="${bossNode.y}" x2="${px - 28}" y2="${py}" stroke="${nextUnlocked ? '#facc15' : '#64748b'}" stroke-width="${nextUnlocked ? 5 : 3}" stroke-dasharray="${nextUnlocked ? '10 6' : '4 8'}" opacity="${nextUnlocked ? 0.96 : 0.5}"/>
      <g class="cq-portal ${nextUnlocked ? 'is-open' : 'is-locked'}" data-cq-jump-region="${nextRegion.id}" ${nextUnlocked ? 'tabindex="0" role="button"' : 'aria-disabled="true"'}>
        <circle cx="${px}" cy="${py}" r="27" fill="${nextUnlocked ? '#0f172a' : '#1e293b'}" stroke="${nextUnlocked ? '#facc15' : '#64748b'}" stroke-width="3.5"/>
        <text x="${px}" y="${py + 6}" text-anchor="middle" font-size="22" font-weight="900" fill="${nextUnlocked ? '#fde047' : '#94a3b8'}">${nextUnlocked ? '➔' : '?'}</text>
        <text x="${px}" y="${py + 44}" text-anchor="middle" font-size="13" font-weight="900" fill="${nextUnlocked ? '#fef08a' : '#cbd5e1'}">${nextUnlocked ? nextRegion.name : '未知區域'}</text>
      </g>
    `;
  }

  // Stronghold nodes (large >= 72px touch circles on 920x400 single-screen SVG)
  const clipDefs = [];
  const nodesSvgHtml = nodes.map((node) => {
    const state = getNodeState(save, node);
    const isSelected = node.id === selectedNode?.id && state !== 'fog';
    const entry = save?.conquest?.captured?.[node.id] || null;
    const radius = node.isRegionBoss ? 40 : 35;
    const justCapturedCls = recentAnim?.capturedNodeId === node.id ? 'cq-just-captured' : '';
    const justRevealedCls = revealedNodeSet.has(node.id) ? 'cq-just-revealed' : '';

    if (state === 'fog') {
      return `
        <g class="cq-node cq-node-fog" data-cq-fog="${node.id}" aria-disabled="true">
          <circle cx="${node.x}" cy="${node.y}" r="${radius - 4}" fill="#0f172a" fill-opacity="0.86" stroke="#64748b" stroke-width="3" stroke-dasharray="6 5"/>
          <text x="${node.x}" y="${node.y + 10}" text-anchor="middle" font-size="28" font-weight="900" fill="#cbd5e1">?</text>
          <rect x="${node.x - 42}" y="${node.y + radius + 4}" width="84" height="22" rx="11" fill="#0f172a" fill-opacity="0.82" stroke="#475569" stroke-width="1.5"/>
          <text x="${node.x}" y="${node.y + radius + 19}" text-anchor="middle" font-size="12" font-weight="800" fill="#cbd5e1">未探索</text>
        </g>
      `;
    }

    let spriteSvg = '';
    if ((state === 'captured' || state === 'alert') && entry) {
      const leaderLv = save.unitLevels?.[entry.leader] || 1;
      const leaderEvo = getEvolutionStage(leaderLv);
      const leaderForm = getActiveMechaForm(entry.leader, save.unitForms, leaderLv);
      const spriteUrl = getMechaSpriteUrl(entry.leader, leaderEvo, leaderForm);
      const clipId = `cq-clip-${node.id}`;
      clipDefs.push(`<clipPath id="${clipId}"><circle cx="${node.x}" cy="${node.y}" r="${radius - 5}"/></clipPath>`);
      spriteSvg = spriteUrl
        ? `<image href="${spriteUrl}" x="${node.x - (radius - 4)}" y="${node.y - (radius - 4)}" width="${(radius - 4) * 2}" height="${(radius - 4) * 2}" clip-path="url(#${clipId})" preserveAspectRatio="xMidYMid meet"/>`
        : `<text x="${node.x}" y="${node.y + 9}" text-anchor="middle" font-size="26">🚩</text>`;
    } else {
      spriteSvg = `<text x="${node.x}" y="${node.y + 10}" text-anchor="middle" font-size="${node.isRegionBoss ? 28 : 24}">⚔️</text>`;
    }

    const ringColor = state === 'alert'
      ? '#f97316'
      : state === 'captured'
        ? '#facc15'
        : '#38bdf8';
    const fillBg = state === 'alert'
      ? '#431407'
      : state === 'captured'
        ? '#0c2748'
        : '#172554';

    const starsDots = entry
      ? [0, 1, 2].map((i) => {
          const sx = node.x + (i - 1) * 14;
          const sy = node.y - radius - 10;
          const lit = i < entry.stars;
          return `<circle cx="${sx}" cy="${sy}" r="4.5" fill="${lit ? '#facc15' : '#334155'}" stroke="#0f172a" stroke-width="1.4"/>`;
        }).join('')
      : '';

    const flagTag = state === 'alert'
      ? `<g transform="translate(${node.x + radius - 6}, ${node.y - radius + 4})">
           <circle cx="0" cy="0" r="14" fill="#ea580c" stroke="#0f172a" stroke-width="2.2"/>
           <text x="0" y="5" text-anchor="middle" font-size="14" font-weight="900" fill="#ffffff">!</text>
         </g>`
      : state === 'captured'
        ? `<g transform="translate(${node.x + radius - 6}, ${node.y - radius + 4})">
             <circle cx="0" cy="0" r="13" fill="#0284c7" stroke="#fef08a" stroke-width="2"/>
             <text x="0" y="4.5" text-anchor="middle" font-size="13">🚩</text>
           </g>`
        : '';

    const labelWidth = Math.max(92, node.name.length * 16 + 22);

    return `
      <g class="cq-node cq-node-${state} ${isSelected ? 'is-selected' : ''} ${justCapturedCls} ${justRevealedCls}" data-cq-node="${node.id}" tabindex="0" role="button" aria-label="${node.name}">
        ${isSelected ? `<circle class="cq-select-ring" cx="${node.x}" cy="${node.y}" r="${radius + 9}" fill="none" stroke="#fef08a" stroke-width="3.5"/>` : ''}
        ${state === 'alert' ? `<circle class="cq-alert-pulse" cx="${node.x}" cy="${node.y}" r="${radius + 6}" fill="none" stroke="#fb923c" stroke-width="3"/>` : ''}
        <circle cx="${node.x}" cy="${node.y}" r="${radius}" fill="${fillBg}" stroke="#0f172a" stroke-width="6"/>
        <circle cx="${node.x}" cy="${node.y}" r="${radius}" fill="${fillBg}" stroke="${ringColor}" stroke-width="3.5"/>
        ${spriteSvg}
        ${starsDots}
        ${flagTag}
        <rect x="${node.x - labelWidth / 2}" y="${node.y + radius + 5}" width="${labelWidth}" height="24" rx="12" fill="#0f172a" fill-opacity="0.94" stroke="${isSelected ? '#fef08a' : ringColor}" stroke-width="2"/>
        <text x="${node.x}" y="${node.y + radius + 21}" text-anchor="middle" font-size="13.5" font-weight="900" fill="#f8fafc">${node.name}</text>
      </g>
    `;
  }).join('');

  // Revealed hidden caches in this region
  const cachesSvgHtml = regionCaches
    .filter((c) => isCacheRevealed(save, c) && !isCacheOpened(save, c.id))
    .map((c) => `
      <g class="cq-chest cq-chest-drift ${revealedCacheSet.has(c.id) ? 'cq-just-revealed' : ''}" data-cq-cache="${c.id}" tabindex="0" role="button" aria-label="${c.name}">
        <circle cx="${c.x}" cy="${c.y}" r="24" fill="#422006" stroke="#facc15" stroke-width="3"/>
        <text x="${c.x}" y="${c.y + 8}" text-anchor="middle" font-size="22">🎁</text>
        <rect x="${c.x - 42}" y="${c.y + 26}" width="84" height="20" rx="10" fill="#0f172a" stroke="#facc15" stroke-width="1.6"/>
        <text x="${c.x}" y="${c.y + 40}" text-anchor="middle" font-size="11.5" font-weight="900" fill="#fef08a">隱藏寶箱</text>
      </g>
    `).join('');

  // Drifting random treasure chest on captured territory (clearance-scored away from routes, stars & labels)
  let randomChestSvg = '';
  const rc = save?.conquest?.randomChest;
  if (rc && rc.regionId === region.id) {
    const anchor = getConquestNode(rc.nodeId);
    if (anchor) {
      const { x: rx, y: ry } = pickDriftingChestCoords(nodes, regionCaches, anchor, portalPos);
      randomChestSvg = `
        <g class="cq-chest cq-chest-drift" data-cq-random-chest="1" tabindex="0" role="button" aria-label="漂流寶箱">
          <circle cx="${rx}" cy="${ry}" r="24" fill="#172554" stroke="#38bdf8" stroke-width="3"/>
          <text x="${rx}" y="${ry + 8}" text-anchor="middle" font-size="22">✨</text>
          <rect x="${rx - 42}" y="${ry + 26}" width="84" height="20" rx="10" fill="#0f172a" stroke="#38bdf8" stroke-width="1.6"/>
          <text x="${rx}" y="${ry + 40}" text-anchor="middle" font-size="11.5" font-weight="900" fill="#bae6fd">漂流寶箱</text>
        </g>
      `;
    }
  }

  // Selected stronghold action card
  let detailHtml = '';
  if (selectedNode && selectedState !== 'fog') {
    const stagePreview = buildConquestStageConfig(save, selectedNode);
    const alert = getActiveAlertForNode(save, selectedNode.id);
    const capturedEntry = save?.conquest?.captured?.[selectedNode.id] || null;
    const gimmickDef = getStageGimmickDef(stagePreview);
    const perk = CONQUEST_NODE_PERKS[selectedNode.perkKind];
    const bgUrl = getStageBgUrl(selectedNode.theme);
    const rewardFactor = stagePreview.conquestRunType === 'defense'
      ? (stagePreview.conquestDefenseRewardEligible ? 0.75 : 0.55)
      : stagePreview.conquestRunType === 'replay'
        ? 0.55
        : 1.0;
    const previewGold = Math.round(stagePreview.rewardGold * rewardFactor * multInfo.totalMult);
    const btnLabel = alert ? '擊退反攻' : capturedEntry ? '再次挑戰' : '出擊攻佔';
    const btnIcon = alert ? 'shield' : capturedEntry ? 'swords' : 'rocket';
    const btnCls = alert ? 'btn-demon' : 'btn-primary';

    let leaderSwitchHtml = '';
    if (capturedEntry) {
      const lv = save.unitLevels?.[capturedEntry.leader] || 1;
      const evo = getEvolutionStage(lv);
      const form = getActiveMechaForm(capturedEntry.leader, save.unitForms, lv);
      const leaderUrl = getMechaSpriteUrl(capturedEntry.leader, evo, form);
      const canCycle = new Set([...(save.deck || []), ...(save.unlockedUnits || [])]).size > 1;
      if (canCycle) {
        leaderSwitchHtml = `
          <button type="button" class="cq-leader-btn ui-inline" id="btn-cq-cycle-leader" title="切換這個據點展示的旗手機甲">
            ${leaderUrl ? `<img class="cq-leader-thumb" src="${leaderUrl}" alt="" />` : uiIcon('flag', { size: 13 })}
            <span>換旗手</span>
          </button>
        `;
      }
    }

    detailHtml = `
      <div class="conquest-detail-card ${alert ? 'is-alert' : capturedEntry ? 'is-captured' : ''}">
        <div class="conquest-detail-bg" style="background-image:url('${bgUrl}')"></div>
        <div class="conquest-detail-body">
          <div class="conquest-detail-main">
            <div class="conquest-detail-head">
              <span class="conquest-detail-title">${selectedNode.name}</span>
              ${capturedEntry
                ? `<span class="conquest-detail-stars ui-inline">${uiStars(capturedEntry.stars, 3, 15)}</span>`
                : `<span class="conquest-state-pill">⚔️ 未佔領</span>`
              }
              ${alert ? `<span class="conquest-alert-pill">🚨 敵軍偷襲</span>` : ''}
              ${leaderSwitchHtml}
              <button type="button" class="help-btn help-btn-sm" id="btn-cq-node-info" aria-label="${selectedNode.name}說明">?</button>
            </div>
            <div class="conquest-detail-tags">
              ${stagePreview.conquestAffixDef
                ? `<span class="stage-gimmick-pill" style="--gimmick-color:${stagePreview.conquestAffixDef.color};">${stagePreview.conquestAffixDef.icon} ${stagePreview.conquestAffixDef.name}</span>`
                : ''
              }
              ${gimmickDef
                ? `<span class="stage-gimmick-pill" style="--gimmick-color:${gimmickDef.color};">${gimmickDef.icon} ${gimmickDef.badge}</span>`
                : ''
              }
              ${perk
                ? `<span class="conquest-perk-pill">${perk.icon} ${alert ? '打贏恢復強化' : perk.label}</span>`
                : ''
              }
            </div>
          </div>
          <div class="conquest-detail-cta">
            <span class="stage-reward-gold ui-inline">${uiIcon('gold', { size: 16 })}<span>${previewGold}${multInfo.totalMult > 1 ? '+' : ''}</span></span>
            <button type="button" class="${btnCls} ui-inline" id="btn-cq-launch">${uiIcon(btnIcon, { size: 17 })}<span>${btnLabel}</span></button>
          </div>
        </div>
      </div>
    `;
  }

  // Supply chip / button HTML
  let supplyHtml = '';
  if (supply.canClaim) {
    supplyHtml = `<button type="button" class="btn-gold btn-sm ui-inline conquest-supply-ready" id="btn-cq-supply">${uiIcon('gift', { size: 15 })}<span>領前線補給 +${supply.gold}</span></button>`;
  } else if (supply.claimedToday) {
    supplyHtml = `<span class="conquest-chip is-done ui-inline">${uiIcon('check', { size: 14 })}<span>今日補給已領</span></span>`;
  } else if (supply.totalNodes === 0) {
    supplyHtml = `<span class="conquest-chip ui-inline">${uiIcon('gift', { size: 14 })}<span>佔領據點開啟補給</span></span>`;
  } else {
    supplyHtml = `<button type="button" class="conquest-chip conquest-chip-btn ui-inline" id="btn-cq-supply-info" title="今天準確打字累積鍵數或打贏一場就能領前線補給">${uiIcon('gift', { size: 14 })}<span>前線補給 ${Math.min(supply.todayHits, supply.targetHits)}/${supply.targetHits} 鍵</span></button>`;
  }

  // Weekly counterattack full-clear bonus chest
  let weeklyClearHtml = '';
  if (weeklyClear.canClaim) {
    weeklyClearHtml = `<button type="button" class="btn-gold btn-sm ui-inline conquest-supply-ready" id="btn-cq-weekly-clear">${uiIcon('trophy', { size: 15 })}<span>領每週守衛箱 +${weeklyClear.gold}</span></button>`;
  } else if (weeklyClear.allCleared && weeklyClear.claimedThisWeek) {
    weeklyClearHtml = `<span class="conquest-chip is-done ui-inline">${uiIcon('check', { size: 14 })}<span>本週守衛箱已領</span></span>`;
  }

  container.innerHTML = `
    <div class="conquest-shell">
      <div class="conquest-route-bar" role="tablist" aria-label="機甲大陸區域">
        ${CONQUEST_REGIONS.map((r, idx) => {
          const unlocked = isRegionUnlocked(save, r);
          const cleared = isRegionCleared(save, r);
          const counts = getRegionBadgeCounts(save, r.id);
          const hasPing = unlocked && (counts.alerts > 0 || counts.chests > 0);
          return `
            ${idx > 0 ? `<span class="conquest-route-link ${unlocked ? 'is-lit' : ''}" aria-hidden="true"></span>` : ''}
            <button
              type="button"
              class="conquest-region-pill ${r.id === region.id ? 'active' : ''} ${cleared ? 'is-cleared' : ''} ${!unlocked ? 'is-locked' : ''}"
              data-cq-region="${r.id}"
              ${!unlocked ? 'disabled aria-disabled="true"' : ''}
              style="--region-color:${r.color};"
            >
              <span class="ui-inline">
                ${unlocked ? uiIcon(r.icon, { size: 15 }) : uiIcon('lock', { size: 14 })}
                <span>${unlocked ? r.name : '未知區域'}</span>
              </span>
              <span class="conquest-region-prog">${unlocked ? (cleared ? '✓' : `${counts.captured}/${counts.total}`) : '?'}</span>
              ${hasPing ? `<span class="conquest-ping-dot ${counts.alerts > 0 ? 'is-alert' : 'is-chest'}" aria-hidden="true"></span>` : ''}
            </button>
          `;
        }).join('')}
      </div>

      <div class="conquest-status-strip">
        <span class="conquest-chip is-flag ui-inline">${uiIcon('flag', { size: 15 })}<span>佔領 ${totalCaptured}/${CONQUEST_STRONGHOLDS.length}</span></span>
        ${supplyHtml}
        ${weeklyClearHtml}
        ${activeAlerts.length > 0
          ? `<button type="button" class="conquest-alert-jump ui-inline" id="btn-cq-jump-alert">${uiIcon('warn', { size: 14 })}<span>反攻警報 ×${activeAlerts.length}</span></button>`
          : ''
        }
        ${regionCleared
          ? `<span class="conquest-chip is-cleared ui-inline">${uiIcon('star', { size: 14 })}<span>${region.name}制霸・${region.bonusLabel}</span></span>`
          : ''
        }
        <button type="button" class="help-btn help-btn-sm" id="btn-conquest-help" title="機甲大陸說明" aria-label="機甲大陸說明">?</button>
      </div>

      <div class="conquest-map-wrap" style="--map-water:${region.waterTint};--map-accent:${region.color};">
        <div class="conquest-map-bg" style="background-image:url('${mapBgUrl}')" aria-hidden="true"></div>
        <div class="conquest-map-tint" aria-hidden="true"></div>
        ${fogHintMsg ? `<div class="conquest-fog-hint ui-inline ui-inline-center" role="status">${uiIcon('sparkle', { size: 14 })}<span>${fogHintMsg}</span></div>` : ''}
        <svg class="conquest-map-svg" viewBox="0 0 920 400" role="img" aria-label="${region.name}據點地圖">
          <defs>
            ${clipDefs.join('')}
            <pattern id="cq-tactical-grid" width="46" height="46" patternUnits="userSpaceOnUse">
              <path d="M 46 0 L 0 0 0 46" fill="none" stroke="#94a3b8" stroke-width="0.7" opacity="0.16"/>
            </pattern>
          </defs>
          <rect x="0" y="0" width="920" height="400" fill="url(#cq-tactical-grid)"/>
          <path d="${REGION_LAND_PATHS[region.id] || REGION_LAND_PATHS.r1}" fill="${region.landFill}" fill-opacity="0.38" stroke="#0f172a" stroke-width="8" stroke-linejoin="round"/>
          <path d="${REGION_LAND_PATHS[region.id] || REGION_LAND_PATHS.r1}" fill="none" stroke="${region.landStroke}" stroke-width="2.8" stroke-linejoin="round" opacity="0.72"/>
          ${REGION_DECOR_SVG[region.id] || ''}
          ${routeLinesHtml.join('')}
          ${nextPortalSvg}
          ${nodesSvgHtml}
          ${cachesSvgHtml}
          ${randomChestSvg}
        </svg>
      </div>

      ${detailHtml}
    </div>
  `;

  // Bind region tabs
  container.querySelectorAll('[data-cq-region]').forEach((btn) => {
    btn.onclick = () => {
      const targetId = btn.dataset.cqRegion;
      if (!isRegionUnlocked(save, targetId)) return;
      sound.keyHit(3);
      onSelectRegion(targetId, null);
    };
  });

  // Bind right-edge portal
  container.querySelectorAll('[data-cq-jump-region]').forEach((el) => {
    el.onclick = () => {
      const targetId = el.dataset.cqJumpRegion;
      if (!isRegionUnlocked(save, targetId)) {
        sound.keyMiss();
        onFogHint('攻下本區首領據點即可開啟航道！');
        return;
      }
      sound.keyHit(5);
      onSelectRegion(targetId, null);
    };
  });

  // Bind fog nodes (floating overlay hint, zero map layout jump)
  container.querySelectorAll('[data-cq-fog]').forEach((el) => {
    el.onclick = () => {
      sound.keyMiss();
      onFogHint('先佔領相鄰據點就能揭開這片迷霧！');
    };
  });

  // Bind interactive nodes
  container.querySelectorAll('[data-cq-node]').forEach((el) => {
    const pick = () => {
      const nodeId = el.dataset.cqNode;
      sound.keyHit(4);
      onSelectNode(nodeId);
    };
    el.onclick = pick;
    el.onkeydown = (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        pick();
      }
    };
  });

  // Bind hidden fog caches (in-place coin burst, zero blocking modal)
  container.querySelectorAll('[data-cq-cache]').forEach((el) => {
    const open = () => {
      const opened = openConquestCache(save, el.dataset.cqCache);
      if (!opened) return;
      sound.summon(true);
      spawnInPlaceCoinBurst(el, { gold: opened.gold, label: opened.name, accent: '#facc15' });
      onSaveChanged();
    };
    el.onclick = open;
    el.onkeydown = (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        open();
      }
    };
  });

  // Bind drifting random chest (in-place coin burst, zero blocking modal)
  container.querySelectorAll('[data-cq-random-chest]').forEach((el) => {
    const open = () => {
      const reward = claimRandomChest(save, todayStr);
      if (!reward) return;
      sound.summon(true);
      spawnInPlaceCoinBurst(el, { gold: reward.gold, label: '漂流寶箱', accent: '#38bdf8' });
      onSaveChanged();
    };
    el.onclick = open;
    el.onkeydown = (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        open();
      }
    };
  });

  // Bind supply chest (in-place coin burst, zero blocking modal)
  const supplyBtn = document.getElementById('btn-cq-supply');
  if (supplyBtn) {
    supplyBtn.onclick = () => {
      const claimed = claimConquestSupply(save, todayStr);
      if (!claimed) return;
      sound.summon(true);
      spawnInPlaceCoinBurst(supplyBtn, { gold: claimed.gold, label: '前線補給', accent: '#facc15' });
      onSaveChanged();
    };
  }

  // Bind supply info chip for clarity
  const supplyInfoBtn = document.getElementById('btn-cq-supply-info');
  if (supplyInfoBtn) {
    supplyInfoBtn.onclick = () => {
      sound.keyHit(2);
      onFogHint(`準確打字累積 ${supply.targetHits} 鍵（或打贏一場）即可領取前線補給！`);
    };
  }

  // Bind weekly counterattack full-clear bonus chest
  const weeklyClearBtn = document.getElementById('btn-cq-weekly-clear');
  if (weeklyClearBtn) {
    weeklyClearBtn.onclick = () => {
      const claimed = claimWeeklyAlertClearBonus(save, todayStr);
      if (!claimed) return;
      sound.summon(true);
      spawnInPlaceCoinBurst(weeklyClearBtn, { gold: claimed.gold, label: '每週守衛箱', accent: '#facc15' });
      onSaveChanged();
    };
  }

  // Bind flag-bearer mecha cycle button
  const cycleLeaderBtn = document.getElementById('btn-cq-cycle-leader');
  if (cycleLeaderBtn && selectedNode) {
    cycleLeaderBtn.onclick = () => {
      const next = cycleConquestNodeLeader(save, selectedNode.id);
      if (!next) return;
      sound.keyHit(4);
      onSaveChanged();
    };
  }

  // Bind alert jump button
  const jumpAlertBtn = document.getElementById('btn-cq-jump-alert');
  if (jumpAlertBtn && activeAlerts.length > 0) {
    jumpAlertBtn.onclick = () => {
      const firstAlert = activeAlerts[0];
      const node = getConquestNode(firstAlert.id);
      if (!node) return;
      sound.keyHit(5);
      onSelectRegion(node.regionId, node.id);
    };
  }

  // Bind help modal
  const helpBtn = document.getElementById('btn-conquest-help');
  if (helpBtn) {
    helpBtn.onclick = () => openConquestHelpModal(save);
  }

  // Bind selected node info & launch
  const nodeInfoBtn = document.getElementById('btn-cq-node-info');
  if (nodeInfoBtn && selectedNode) {
    nodeInfoBtn.onclick = () => openNodeDetailModal(save, selectedNode);
  }
  const launchBtn = document.getElementById('btn-cq-launch');
  if (launchBtn && selectedNode && isNodeAvailable(save, selectedNode)) {
    launchBtn.onclick = () => {
      const stage = buildConquestStageConfig(save, selectedNode);
      if (stage) onLaunchBattle(stage);
    };
  }
}
