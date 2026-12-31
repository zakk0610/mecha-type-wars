// Mecha Continent Stronghold Conquest — Single-Screen 4-Region Fog-of-War Tactical SVG Map UI
// Features: top 4-region continent route bar, per-region 920x400 single-screen SVG map (large touch nodes),
// fog-of-war '?' discovery with dual-branch paths, leader mecha flag badges, hidden fog caches,
// post-battle drifting treasure chests, anti-AFK frontline supplies, and zero-penalty weekly counterattacks.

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
  isCacheRevealed,
  isCacheOpened,
  openConquestCache,
  claimRandomChest,
  buildConquestStageConfig,
  getCapturedCount,
} from '../engine/conquest.js';
import { getEvolutionStage, getRewardMultiplier } from '../engine/storage.js';
import { getActiveMechaForm } from '../engine/mechaForms.js';
import { getMechaSpriteUrl, getStageBgUrl } from '../engine/sprites.js';
import { uiIcon, uiStars } from './icons.js';
import { showInfoModal } from './infoModal.js';

const REGION_LAND_PATHS = {
  r1: 'M 62,158 C 110,64 265,42 440,54 C 618,64 785,84 845,168 C 885,224 855,318 742,354 C 585,392 315,386 150,342 C 62,315 28,236 62,158 Z',
  r2: 'M 54,174 C 95,78 242,48 415,58 C 520,64 590,118 675,92 C 765,68 852,118 866,204 C 878,284 800,352 692,356 C 565,360 475,326 365,356 C 228,386 85,342 54,254 Z',
  r3: 'M 66,184 C 102,94 218,66 346,62 C 474,58 552,118 656,102 C 762,84 854,132 864,212 C 874,296 786,356 668,360 C 525,364 446,374 308,354 C 170,334 38,268 66,184 Z',
  r4: 'M 70,152 C 142,60 315,44 480,58 C 668,74 818,104 856,192 C 886,262 824,344 708,362 C 538,388 308,382 152,334 C 52,302 24,218 70,152 Z',
};

const REGION_DECOR_SVG = {
  r1: `
    <path d="M 190,118 Q 240,92 292,118" stroke="#4ade80" stroke-width="3" fill="none" opacity="0.35" stroke-linecap="round"/>
    <path d="M 548,296 Q 604,264 660,296" stroke="#4ade80" stroke-width="3" fill="none" opacity="0.35" stroke-linecap="round"/>
    <path d="M 118,288 C 260,248 395,212 580,235 C 668,246 735,274 804,264" stroke="#38bdf8" stroke-width="9" fill="none" opacity="0.22" stroke-linecap="round"/>
  `,
  r2: `
    <path d="M 480,76 C 535,148 525,244 468,334" stroke="#0284c7" stroke-width="18" fill="none" opacity="0.25" stroke-linecap="round"/>
    <path d="M 176,120 L 222,120 M 628,128 L 690,128" stroke="#7dd3fc" stroke-width="3" opacity="0.35" stroke-linecap="round"/>
  `,
  r3: `
    <circle cx="722" cy="96" r="34" fill="#f97316" opacity="0.16"/>
    <path d="M 218,320 L 252,320 M 224,320 L 224,344 M 246,320 L 246,344" stroke="#fb923c" stroke-width="3" opacity="0.4" stroke-linecap="round"/>
    <path d="M 612,136 Q 664,110 718,136" stroke="#fdba74" stroke-width="3" fill="none" opacity="0.3" stroke-linecap="round"/>
  `,
  r4: `
    <polygon points="278,104 294,76 310,104" fill="#e879f9" opacity="0.24"/>
    <polygon points="642,328 662,292 682,328" fill="#f43f5e" opacity="0.24"/>
    <path d="M 225,244 L 315,212 L 420,248 L 542,196 L 672,240" stroke="#c026d3" stroke-width="3" fill="none" opacity="0.28" stroke-dasharray="6 8"/>
  `,
};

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
        text: '佔領據點後，每天打字熱身就能領取一次前線金幣補給；佔領越多補給越豐富。',
        state: 'active',
      },
      {
        label: '🚨 每週反攻警報',
        text: '敵軍每週會隨機偷襲我方領地，擊退就能拿額外金幣並恢復強化；城上主旗永遠穩穩插著不會丟！',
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
  const resolvedSelectedId = pickDefaultSelectedNode(save, region.id, selectedNodeId);
  const selectedNode = getConquestNode(resolvedSelectedId) || nodes[0];
  const selectedState = selectedNode ? getNodeState(save, selectedNode) : 'fog';

  const supply = getConquestSupplyInfo(save, todayStr);
  const activeAlerts = getActiveAlerts(save);
  const totalCaptured = getCapturedCount(save);
  const multInfo = getRewardMultiplier(save);
  const regionCleared = isRegionCleared(save, region);

  // Build SVG route edges between prerequisites and nodes within this region
  const routeLinesHtml = [];
  for (const node of nodes) {
    const targetState = getNodeState(save, node);
    for (const reqId of node.requires || []) {
      const src = getConquestNode(reqId);
      if (!src || src.regionId !== region.id) continue;
      const srcCaptured = isNodeCaptured(save, src.id);
      const isLit = srcCaptured && targetState !== 'fog';
      const isCompleted = srcCaptured && isNodeCaptured(save, node.id);
      const mx = (src.x + node.x) * 0.5;
      const my = (src.y + node.y) * 0.5 + (src.y === node.y ? 0 : (node.y < src.y ? -22 : 22));
      const stroke = isCompleted ? '#facc15' : isLit ? '#38bdf8' : '#475569';
      const dash = isCompleted ? '' : isLit ? 'stroke-dasharray="10 7"' : 'stroke-dasharray="5 9"';
      const width = isCompleted ? 6 : isLit ? 5 : 3.5;
      const opacity = isLit ? 0.92 : 0.45;
      routeLinesHtml.push(
        `<path d="M ${src.x},${src.y} Q ${mx},${my} ${node.x},${node.y}" fill="none" stroke="#0f172a" stroke-width="${width + 4}" stroke-linecap="round" opacity="${opacity * 0.65}" ${dash}/>`,
        `<path d="M ${src.x},${src.y} Q ${mx},${my} ${node.x},${node.y}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" opacity="${opacity}" ${dash}/>`
      );
    }
  }

  // Right-edge sea/sky portal to next region
  const nextRegion = region.nextRegionId ? getConquestRegion(region.nextRegionId) : null;
  const bossNode = getConquestNode(region.bossNodeId);
  const nextUnlocked = Boolean(nextRegion && isNodeCaptured(save, region.bossNodeId));
  let nextPortalSvg = '';
  if (nextRegion && bossNode) {
    const px = 868;
    const py = 205;
    nextPortalSvg = `
      <line x1="${bossNode.x + 36}" y1="${bossNode.y}" x2="${px - 28}" y2="${py}" stroke="${nextUnlocked ? '#facc15' : '#475569'}" stroke-width="${nextUnlocked ? 5 : 3}" stroke-dasharray="${nextUnlocked ? '10 6' : '4 8'}" opacity="${nextUnlocked ? 0.95 : 0.45}"/>
      <g class="cq-portal ${nextUnlocked ? 'is-open' : 'is-locked'}" data-cq-jump-region="${nextRegion.id}" ${nextUnlocked ? 'tabindex="0" role="button"' : 'aria-disabled="true"'}>
        <circle cx="${px}" cy="${py}" r="28" fill="${nextUnlocked ? '#0f172a' : '#1e293b'}" stroke="${nextUnlocked ? '#facc15' : '#475569'}" stroke-width="3.5"/>
        <text x="${px}" y="${py + 6}" text-anchor="middle" font-size="22" font-weight="900" fill="${nextUnlocked ? '#fde047' : '#64748b'}">${nextUnlocked ? '➔' : '?'}</text>
        <text x="${px}" y="${py + 44}" text-anchor="middle" font-size="13" font-weight="900" fill="${nextUnlocked ? '#fef08a' : '#94a3b8'}">${nextUnlocked ? nextRegion.name : '未知區域'}</text>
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

    if (state === 'fog') {
      return `
        <g class="cq-node cq-node-fog" data-cq-fog="${node.id}" aria-disabled="true">
          <circle cx="${node.x}" cy="${node.y}" r="${radius - 4}" fill="#0f172a" fill-opacity="0.82" stroke="#475569" stroke-width="3" stroke-dasharray="6 5"/>
          <text x="${node.x}" y="${node.y + 10}" text-anchor="middle" font-size="28" font-weight="900" fill="#94a3b8">?</text>
          <rect x="${node.x - 42}" y="${node.y + radius + 4}" width="84" height="22" rx="11" fill="#0f172a" fill-opacity="0.72" stroke="#334155" stroke-width="1.5"/>
          <text x="${node.x}" y="${node.y + radius + 19}" text-anchor="middle" font-size="12" font-weight="800" fill="#94a3b8">未探索</text>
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
      <g class="cq-node cq-node-${state} ${isSelected ? 'is-selected' : ''}" data-cq-node="${node.id}" tabindex="0" role="button" aria-label="${node.name}">
        ${isSelected ? `<circle class="cq-select-ring" cx="${node.x}" cy="${node.y}" r="${radius + 9}" fill="none" stroke="#fef08a" stroke-width="3.5"/>` : ''}
        ${state === 'alert' ? `<circle class="cq-alert-pulse" cx="${node.x}" cy="${node.y}" r="${radius + 6}" fill="none" stroke="#fb923c" stroke-width="3"/>` : ''}
        <circle cx="${node.x}" cy="${node.y}" r="${radius}" fill="${fillBg}" stroke="#0f172a" stroke-width="6"/>
        <circle cx="${node.x}" cy="${node.y}" r="${radius}" fill="${fillBg}" stroke="${ringColor}" stroke-width="3.5"/>
        ${spriteSvg}
        ${starsDots}
        ${flagTag}
        <rect x="${node.x - labelWidth / 2}" y="${node.y + radius + 5}" width="${labelWidth}" height="24" rx="12" fill="#0f172a" fill-opacity="0.92" stroke="${isSelected ? '#fef08a' : ringColor}" stroke-width="2"/>
        <text x="${node.x}" y="${node.y + radius + 21}" text-anchor="middle" font-size="13.5" font-weight="900" fill="#f8fafc">${node.name}</text>
      </g>
    `;
  }).join('');

  // Revealed hidden caches in this region
  const cachesSvgHtml = getRegionCaches(region.id)
    .filter((c) => isCacheRevealed(save, c) && !isCacheOpened(save, c.id))
    .map((c) => `
      <g class="cq-chest" data-cq-cache="${c.id}" tabindex="0" role="button" aria-label="${c.name}">
        <circle cx="${c.x}" cy="${c.y}" r="24" fill="#422006" stroke="#facc15" stroke-width="3"/>
        <text x="${c.x}" y="${c.y + 8}" text-anchor="middle" font-size="22">🎁</text>
        <rect x="${c.x - 42}" y="${c.y + 26}" width="84" height="20" rx="10" fill="#0f172a" stroke="#facc15" stroke-width="1.6"/>
        <text x="${c.x}" y="${c.y + 40}" text-anchor="middle" font-size="11.5" font-weight="900" fill="#fef08a">隱藏寶箱</text>
      </g>
    `).join('');

  // Drifting random treasure chest on captured territory (offset clear of node stars, flags & labels)
  let randomChestSvg = '';
  const rc = save?.conquest?.randomChest;
  if (rc && rc.regionId === region.id) {
    const anchor = getConquestNode(rc.nodeId);
    if (anchor) {
      const dx = anchor.x > 640 ? -96 : 92;
      const dy = anchor.y > 220 ? -66 : 66;
      const rx = Math.min(858, Math.max(62, anchor.x + dx));
      const ry = Math.min(330, Math.max(54, anchor.y + dy));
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

  // Supply button HTML
  let supplyHtml = '';
  if (supply.canClaim) {
    supplyHtml = `<button type="button" class="btn-gold btn-sm ui-inline conquest-supply-ready" id="btn-cq-supply">${uiIcon('gift', { size: 15 })}<span>領前線補給 +${supply.gold}</span></button>`;
  } else if (supply.claimedToday) {
    supplyHtml = `<span class="conquest-chip is-done ui-inline">${uiIcon('check', { size: 14 })}<span>今日補給已領</span></span>`;
  } else if (supply.totalNodes === 0) {
    supplyHtml = `<span class="conquest-chip ui-inline">${uiIcon('gift', { size: 14 })}<span>佔領據點開啟補給</span></span>`;
  } else {
    supplyHtml = `<span class="conquest-chip ui-inline" title="今天打字累積按鍵或打贏一場就能領前線補給">${uiIcon('gift', { size: 14 })}<span>前線補給 ${Math.min(supply.todayHits, supply.targetHits)}/${supply.targetHits} 鍵</span></span>`;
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

      ${fogHintMsg ? `<div class="conquest-fog-hint ui-inline ui-inline-center">${uiIcon('sparkle', { size: 14 })}<span>${fogHintMsg}</span></div>` : ''}

      <div class="conquest-map-wrap" style="--map-water:${region.waterTint};--map-accent:${region.color};">
        <svg class="conquest-map-svg" viewBox="0 0 920 400" role="img" aria-label="${region.name}據點地圖">
          <defs>
            ${clipDefs.join('')}
          </defs>
          <rect x="0" y="0" width="920" height="400" rx="18" fill="${region.waterTint}"/>
          <path d="${REGION_LAND_PATHS[region.id] || REGION_LAND_PATHS.r1}" fill="${region.landFill}" stroke="#0f172a" stroke-width="8" stroke-linejoin="round"/>
          <path d="${REGION_LAND_PATHS[region.id] || REGION_LAND_PATHS.r1}" fill="${region.landFill}" stroke="${region.landStroke}" stroke-width="3" stroke-linejoin="round" opacity="0.88"/>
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

  // Bind fog nodes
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

  // Bind hidden fog caches
  container.querySelectorAll('[data-cq-cache]').forEach((el) => {
    el.onclick = () => {
      const opened = openConquestCache(save, el.dataset.cqCache);
      if (!opened) return;
      sound.summon(true);
      onSaveChanged();
      showInfoModal({
        title: `🎁 發現${opened.name}！`,
        badge: `💰 +${opened.gold}`,
        accent: '#facc15',
        summary: '在迷霧角落挖出隱藏寶箱，裝滿閃亮金幣！',
      });
    };
  });

  // Bind drifting random chest
  container.querySelectorAll('[data-cq-random-chest]').forEach((el) => {
    el.onclick = () => {
      const reward = claimRandomChest(save, todayStr);
      if (!reward) return;
      sound.summon(true);
      onSaveChanged();
      showInfoModal({
        title: '✨ 撿到漂流寶箱！',
        badge: `💰 +${reward.gold}`,
        accent: '#38bdf8',
        summary: '巡邏機甲在領地旁撈到一顆閃亮寶箱！',
      });
    };
  });

  // Bind supply chest
  const supplyBtn = document.getElementById('btn-cq-supply');
  if (supplyBtn) {
    supplyBtn.onclick = () => {
      const claimed = claimConquestSupply(save, todayStr);
      if (!claimed) return;
      sound.summon(true);
      onSaveChanged();
      showInfoModal({
        title: '🎁 收到前線補給！',
        badge: `💰 +${claimed.gold}`,
        accent: '#facc15',
        summary: '前線領地送來今天的戰備金幣！',
      });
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
