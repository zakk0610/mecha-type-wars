// Mecha Continent Stronghold Conquest Engine
// Handles save sanitization, fog-of-war discovery, zero-penalty weekly counterattacks,
// anti-AFK frontline supplies, hidden/drifting treasure chests, permanent bonuses & battle stage building.

import {
  CONQUEST_UNLOCK_DEMON_STAGE,
  CONQUEST_AFFIXES,
  CONQUEST_REGIONS,
  CONQUEST_NODE_PERKS,
  CONQUEST_STRONGHOLDS,
  CONQUEST_CACHES,
  CONQUEST_SUPPLY_MIN_HITS,
  CONQUEST_SUPPLY_MIN_WIN_HITS,
  CONQUEST_SUPPLY_MIN_ACCURACY,
  CONQUEST_SUPPLY_BASE_GOLD,
  CONQUEST_SUPPLY_PER_NODE_GOLD,
  CONQUEST_SUPPLY_PER_REGION_GOLD,
  CONQUEST_SUPPLY_CAP_GOLD,
  CONQUEST_WEEKLY_DEFENSE_CAP,
  CONQUEST_WEEKLY_CHEST_CAP,
  CONQUEST_CHEST_MIN_HITS,
  CONQUEST_CHEST_MIN_ACCURACY,
  CONQUEST_WEEKLY_CLEAR_BONUS_BASE,
  CONQUEST_WEEKLY_CLEAR_BONUS_PER_REGION,
  CONQUEST_WEEKLY_CLEAR_BONUS_CAP,
} from '../data/conquestData.js';
import { MECHA_UNITS } from '../data/gameData.js';
import { clampInt, isDevModeActive } from './saveCodec.js';

const NODE_MAP = new Map(CONQUEST_STRONGHOLDS.map((n) => [n.id, n]));
const REGION_MAP = new Map(CONQUEST_REGIONS.map((r) => [r.id, r]));
const CACHE_MAP = new Map(CONQUEST_CACHES.map((c) => [c.id, c]));
const AFFIX_IDS = Object.keys(CONQUEST_AFFIXES);
const VALID_AFFIXES = new Set(AFFIX_IDS);
const VALID_UNIT_IDS = new Set(MECHA_UNITS.map((u) => u.id));
const UNIT_ORDER_MAP = new Map(MECHA_UNITS.map((u, idx) => [u.id, idx]));

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const WEEK_RE = /^\d{4}-W\d{2}$/;

export function getConquestNode(nodeId) {
  return NODE_MAP.get(nodeId) || null;
}

export function getConquestRegion(regionId) {
  return REGION_MAP.get(regionId) || null;
}

export function getRegionNodes(regionId) {
  return CONQUEST_STRONGHOLDS.filter((n) => n.regionId === regionId);
}

export function getRegionCaches(regionId) {
  return CONQUEST_CACHES.filter((c) => c.regionId === regionId);
}

/**
 * Computes ISO week key 'YYYY-Www' from a local Date object or 'YYYY-MM-DD' string.
 */
export function getIsoWeekKey(dateOrStr = new Date()) {
  let d;
  if (typeof dateOrStr === 'string' && DATE_RE.test(dateOrStr)) {
    const [y, m, day] = dateOrStr.split('-').map(Number);
    d = new Date(Date.UTC(y, m - 1, day));
  } else {
    const src = dateOrStr instanceof Date ? dateOrStr : new Date();
    d = new Date(Date.UTC(src.getFullYear(), src.getMonth(), src.getDate()));
  }
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function stableHash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createDefaultConquestSave() {
  return {
    captured: {}, // { c1_outpost: { stars: 3, leader: 'shield' } }
    openedCaches: [], // ['cache_r1_1', ...]
    supplyLastClaimDate: '',
    supplyProgressDate: '',
    supplyTodayHits: 0,
    supplyTodayWin: false,
    alertWeekKey: '',
    activeAlerts: [], // [{ id, affix, cleared }]
    weeklyAlertClearClaimedWeek: '',
    totalWeeklyClearClaims: 0,
    weeklyDefenses: 0,
    totalDefenses: 0,
    randomChest: null, // { nodeId, regionId, gold } | null
    weeklyChestWeekKey: '',
    weeklyChestsFound: 0,
    totalChestsOpened: 0,
  };
}

export function normalizeConquestSave(raw) {
  const def = createDefaultConquestSave();
  if (!raw || typeof raw !== 'object') return def;

  const captured = {};
  if (raw.captured && typeof raw.captured === 'object' && !Array.isArray(raw.captured)) {
    for (const [id, entry] of Object.entries(raw.captured)) {
      if (!NODE_MAP.has(id)) continue;
      let stars = 0;
      let leader = 'shield';
      if (typeof entry === 'number') {
        stars = clampInt(entry, 0, 3, 0);
      } else if (entry && typeof entry === 'object') {
        stars = clampInt(entry.stars, 0, 3, 0);
        if (typeof entry.leader === 'string' && VALID_UNIT_IDS.has(entry.leader)) {
          leader = entry.leader;
        }
      }
      if (stars >= 1) {
        captured[id] = { stars, leader };
      }
    }
  }

  const openedCaches = Array.isArray(raw.openedCaches)
    ? [...new Set(raw.openedCaches)].filter((id) => CACHE_MAP.has(id))
    : [];

  const supplyLastClaimDate =
    typeof raw.supplyLastClaimDate === 'string' && DATE_RE.test(raw.supplyLastClaimDate)
      ? raw.supplyLastClaimDate
      : '';
  const supplyProgressDate =
    typeof raw.supplyProgressDate === 'string' && DATE_RE.test(raw.supplyProgressDate)
      ? raw.supplyProgressDate
      : '';
  const supplyTodayHits = clampInt(raw.supplyTodayHits, 0, 99999, 0);
  const supplyTodayWin = Boolean(raw.supplyTodayWin);

  const alertWeekKey =
    typeof raw.alertWeekKey === 'string' && WEEK_RE.test(raw.alertWeekKey) ? raw.alertWeekKey : '';

  const weeklyAlertClearClaimedWeek =
    typeof raw.weeklyAlertClearClaimedWeek === 'string' && WEEK_RE.test(raw.weeklyAlertClearClaimedWeek)
      ? raw.weeklyAlertClearClaimedWeek
      : '';
  const totalWeeklyClearClaims = Math.max(
    weeklyAlertClearClaimedWeek ? 1 : 0,
    clampInt(raw.totalWeeklyClearClaims, 0, 99999, 0)
  );

  const seenAlertIds = new Set();
  const activeAlerts = [];
  if (Array.isArray(raw.activeAlerts)) {
    for (const item of raw.activeAlerts) {
      if (!item || typeof item !== 'object') continue;
      if (!captured[item.id] || seenAlertIds.has(item.id)) continue;
      if (!VALID_AFFIXES.has(item.affix)) continue;
      seenAlertIds.add(item.id);
      activeAlerts.push({
        id: item.id,
        affix: item.affix,
        cleared: Boolean(item.cleared),
      });
      if (activeAlerts.length >= 2) break;
    }
  }

  const weeklyDefenses = clampInt(raw.weeklyDefenses, 0, CONQUEST_WEEKLY_DEFENSE_CAP, 0);
  const totalDefenses = clampInt(raw.totalDefenses, 0, 99999, 0);

  let randomChest = null;
  if (raw.randomChest && typeof raw.randomChest === 'object') {
    const node = NODE_MAP.get(raw.randomChest.nodeId);
    if (node && captured[node.id]) {
      const gold = clampInt(raw.randomChest.gold, 150, 950, 400);
      randomChest = {
        nodeId: node.id,
        regionId: node.regionId,
        gold,
      };
    }
  }

  const weeklyChestWeekKey =
    typeof raw.weeklyChestWeekKey === 'string' && WEEK_RE.test(raw.weeklyChestWeekKey)
      ? raw.weeklyChestWeekKey
      : '';
  const weeklyChestsFound = clampInt(raw.weeklyChestsFound, 0, CONQUEST_WEEKLY_CHEST_CAP, 0);
  const totalChestsOpened = Math.max(
    openedCaches.length,
    clampInt(raw.totalChestsOpened, 0, 99999, openedCaches.length)
  );

  return {
    captured,
    openedCaches,
    supplyLastClaimDate,
    supplyProgressDate,
    supplyTodayHits,
    supplyTodayWin,
    alertWeekKey,
    activeAlerts,
    weeklyAlertClearClaimedWeek,
    totalWeeklyClearClaims,
    weeklyDefenses,
    totalDefenses,
    randomChest,
    weeklyChestWeekKey,
    weeklyChestsFound,
    totalChestsOpened,
  };
}

export function isConquestUnlocked(save) {
  if (isDevModeActive()) return true;
  if (!save) return false;
  const demonStars = save.demonStageStars || {};
  for (const [k, v] of Object.entries(demonStars)) {
    if (Number(k) >= CONQUEST_UNLOCK_DEMON_STAGE && Number(v) > 0) return true;
  }
  if (Object.keys(save.conquest?.captured || {}).length > 0) return true;
  return false;
}

export function isNodeCaptured(save, nodeId) {
  return Boolean(save?.conquest?.captured?.[nodeId]?.stars >= 1);
}

export function getCapturedCount(save) {
  return Object.keys(save?.conquest?.captured || {}).length;
}

/**
 * A stronghold is revealed/available once any prerequisite node is captured (or it has no prerequisites).
 */
export function isNodeAvailable(save, nodeOrId) {
  const node = typeof nodeOrId === 'string' ? NODE_MAP.get(nodeOrId) : nodeOrId;
  if (!node) return false;
  if (isDevModeActive()) return true;
  if (!isConquestUnlocked(save)) return false;
  if (isNodeCaptured(save, node.id)) return true;
  if (!Array.isArray(node.requires) || node.requires.length === 0) return true;
  return node.requires.some((reqId) => isNodeCaptured(save, reqId));
}

export function getNodeState(save, nodeOrId) {
  const node = typeof nodeOrId === 'string' ? NODE_MAP.get(nodeOrId) : nodeOrId;
  if (!node) return 'fog';
  if (isNodeCaptured(save, node.id)) {
    const alert = getActiveAlertForNode(save, node.id);
    return alert ? 'alert' : 'captured';
  }
  return isNodeAvailable(save, node) ? 'available' : 'fog';
}

export function isRegionUnlocked(save, regionOrId) {
  const region = typeof regionOrId === 'string' ? REGION_MAP.get(regionOrId) : regionOrId;
  if (!region || !isConquestUnlocked(save)) return false;
  return isNodeAvailable(save, region.entryNodeId) || getRegionNodes(region.id).some((n) => isNodeCaptured(save, n.id));
}

export function isRegionCleared(save, regionOrId) {
  const region = typeof regionOrId === 'string' ? REGION_MAP.get(regionOrId) : regionOrId;
  if (!region) return false;
  const nodes = getRegionNodes(region.id);
  return nodes.length > 0 && nodes.every((n) => isNodeCaptured(save, n.id));
}

export function getClearedRegions(save) {
  return CONQUEST_REGIONS.filter((r) => isRegionCleared(save, r));
}

export function getActiveAlertForNode(save, nodeId) {
  const list = save?.conquest?.activeAlerts;
  if (!Array.isArray(list)) return null;
  return list.find((a) => a && a.id === nodeId && !a.cleared) || null;
}

export function getActiveAlerts(save) {
  const list = save?.conquest?.activeAlerts;
  if (!Array.isArray(list)) return [];
  return list.filter((a) => a && !a.cleared && isNodeCaptured(save, a.id));
}

/**
 * Ensures weekly counterattack alerts are initialized for the current ISO week.
 * Monotonic week check: backwards system clock changes never re-roll or revoke alerts.
 * Zero-penalty guarantee: ignoring alerts NEVER revokes captured strongholds or stars.
 */
export function ensureConquestState(save, todayStr) {
  if (!save) return null;
  if (!save.conquest || typeof save.conquest !== 'object') {
    save.conquest = createDefaultConquestSave();
  }
  const cq = save.conquest;
  const weekKey = getIsoWeekKey(todayStr);

  // Sync weekly counterattack rotation strictly forward
  if (!cq.alertWeekKey || weekKey > cq.alertWeekKey) {
    cq.alertWeekKey = weekKey;
    cq.weeklyDefenses = 0;
    cq.activeAlerts = generateWeeklyAlerts(save, weekKey);
  } else {
    // Prune any invalid alerts and top up if player just crossed 2 captured nodes this week
    cq.activeAlerts = (cq.activeAlerts || []).filter(
      (a) => a && isNodeCaptured(save, a.id) && VALID_AFFIXES.has(a.affix)
    );
    const capCount = getCapturedCount(save);
    if (capCount >= 2 && cq.activeAlerts.length === 0 && cq.weeklyDefenses === 0) {
      cq.activeAlerts = generateWeeklyAlerts(save, weekKey);
    }
  }

  // Sync weekly drifting chest quota strictly forward
  if (!cq.weeklyChestWeekKey || weekKey > cq.weeklyChestWeekKey) {
    cq.weeklyChestWeekKey = weekKey;
    cq.weeklyChestsFound = 0;
  }

  return cq;
}

function generateWeeklyAlerts(save, weekKey, excludeNodeId = null) {
  const capturedIds = CONQUEST_STRONGHOLDS
    .map((n) => n.id)
    .filter((id) => isNodeCaptured(save, id));
  if (capturedIds.length < 2) return [];
  const eligibleIds = excludeNodeId
    ? capturedIds.filter((id) => id !== excludeNodeId)
    : capturedIds;
  if (eligibleIds.length === 0) return [];
  const targetCount = Math.min(eligibleIds.length, capturedIds.length >= 8 ? 2 : 1);

  // Deterministic seeded pick for this week + roster of eligible captured strongholds
  const scored = eligibleIds.map((id) => ({
    id,
    score: stableHash(`${weekKey}:node:${id}`),
  }));
  scored.sort((a, b) => a.score - b.score);

  const chosen = scored.slice(0, targetCount);
  return chosen.map((item, idx) => {
    const node = NODE_MAP.get(item.id);
    // Avoid picking twin_boss on Region 1 early nodes so kids aren't overwhelmed
    const allowedAffixes = node?.regionId === 'r1'
      ? ['air_raid', 'heavy_phalanx', 'swift_ambush']
      : AFFIX_IDS;
    const affixIdx = stableHash(`${weekKey}:affix:${item.id}:${idx}`) % allowedAffixes.length;
    return {
      id: item.id,
      affix: allowedAffixes[affixIdx],
      cleared: false,
    };
  });
}

/**
 * Picks the highest-level valid mecha from the player's current deck as the default stronghold flag bearer.
 */
export function pickDefaultConquestLeader(save) {
  const deck = Array.isArray(save?.deck) ? save.deck.filter((id) => VALID_UNIT_IDS.has(id)) : [];
  const pool = deck.length > 0 ? deck : ['shield'];
  let bestId = pool[0];
  let bestLv = save?.unitLevels?.[bestId] || 1;
  let bestOrder = UNIT_ORDER_MAP.get(bestId) ?? 0;
  for (let i = 1; i < pool.length; i++) {
    const id = pool[i];
    const lv = save?.unitLevels?.[id] || 1;
    const order = UNIT_ORDER_MAP.get(id) ?? 0;
    if (lv > bestLv || (lv === bestLv && order > bestOrder)) {
      bestId = id;
      bestLv = lv;
      bestOrder = order;
    }
  }
  return bestId;
}

/**
 * Cycles the display flag-bearer mecha on a captured stronghold through unlocked units (deck first).
 */
export function cycleConquestNodeLeader(save, nodeId) {
  const entry = save?.conquest?.captured?.[nodeId];
  if (!entry) return null;
  const deck = Array.isArray(save?.deck) ? save.deck.filter((id) => VALID_UNIT_IDS.has(id)) : [];
  const unlocked = Array.isArray(save?.unlockedUnits)
    ? save.unlockedUnits.filter((id) => VALID_UNIT_IDS.has(id))
    : [];
  const roster = [...new Set([...deck, ...unlocked])];
  if (roster.length <= 1) return entry.leader || roster[0] || 'shield';
  const curIdx = roster.indexOf(entry.leader);
  const nextId = roster[(curIdx + 1) % roster.length];
  entry.leader = nextId;
  return nextId;
}

/**
 * Computes weekly counterattack full-clear bonus chest status.
 */
export function getWeeklyAlertClearInfo(save, todayStr) {
  const cq = save?.conquest || createDefaultConquestSave();
  const weekKey = getIsoWeekKey(todayStr);
  const alerts = Array.isArray(cq.activeAlerts)
    ? cq.activeAlerts.filter((a) => a && isNodeCaptured(save, a.id))
    : [];
  const totalAlerts = alerts.length;
  const clearedAlerts = alerts.filter((a) => a.cleared).length;
  const allCleared = totalAlerts > 0 && clearedAlerts >= totalAlerts;
  const claimedThisWeek = Boolean(cq.weeklyAlertClearClaimedWeek && weekKey <= cq.weeklyAlertClearClaimedWeek);
  const clearedRegions = getClearedRegions(save).length;
  const gold = Math.min(
    CONQUEST_WEEKLY_CLEAR_BONUS_CAP,
    CONQUEST_WEEKLY_CLEAR_BONUS_BASE + clearedRegions * CONQUEST_WEEKLY_CLEAR_BONUS_PER_REGION
  );
  return {
    totalAlerts,
    clearedAlerts,
    allCleared,
    claimedThisWeek,
    gold,
    canClaim: allCleared && !claimedThisWeek,
  };
}

export function claimWeeklyAlertClearBonus(save, todayStr) {
  if (!save) return null;
  const cq = ensureConquestState(save, todayStr);
  const info = getWeeklyAlertClearInfo(save, todayStr);
  if (!info.canClaim || info.gold <= 0) return null;
  cq.weeklyAlertClearClaimedWeek = getIsoWeekKey(todayStr);
  cq.totalWeeklyClearClaims = (cq.totalWeeklyClearClaims || 0) + 1;
  cq.totalChestsOpened = (cq.totalChestsOpened || 0) + 1;
  save.gold += info.gold;
  return { gold: info.gold };
}

/**
 * Computes active permanent bonuses from captured strongholds & region mastery.
 * Active counterattack alerts ONLY pause the single attacked stronghold's minor perk
 * (region mastery bonuses and all other strongholds remain 100% active).
 */
export function getConquestBonuses(save) {
  const pausedIds = new Set(getActiveAlerts(save).map((a) => a.id));
  let atkBonus = 0;
  let hpBonus = 0;
  let typingBonus = 0;
  let cannonDmgBonus = 0;
  let cannonNodes = 0;
  let fortuneBonus = 0;
  let expBonus = 0;
  let activeCapturedCount = 0;
  let totalCapturedCount = 0;

  for (const node of CONQUEST_STRONGHOLDS) {
    if (!isNodeCaptured(save, node.id)) continue;
    totalCapturedCount += 1;
    if (pausedIds.has(node.id)) continue;
    activeCapturedCount += 1;
    const perk = CONQUEST_NODE_PERKS[node.perkKind];
    if (!perk) continue;
    if (perk.type === 'atk') atkBonus += perk.value;
    else if (perk.type === 'hp') hpBonus += perk.value;
    else if (perk.type === 'typing') typingBonus += perk.value;
    else if (perk.type === 'cannon') {
      cannonDmgBonus += perk.value;
      cannonNodes += 1;
    }
  }

  let clearedRegionCount = 0;
  for (const region of CONQUEST_REGIONS) {
    if (!isRegionCleared(save, region)) continue;
    clearedRegionCount += 1;
    if (region.bonusType === 'atk') atkBonus += region.bonusValue;
    else if (region.bonusType === 'hp') hpBonus += region.bonusValue;
    else if (region.bonusType === 'typing_cannon') {
      typingBonus += region.bonusValue;
      cannonDmgBonus += region.cannonValue || 0;
    } else if (region.bonusType === 'fortune') {
      fortuneBonus += region.bonusValue;
      expBonus += region.bonusValue;
    }
  }

  // Every 2 active energy/cannon strongholds grants +1 extra energy per correct keystroke (max +2)
  const keyEnergyBonus = Math.min(2, Math.floor(cannonNodes / 2));

  return {
    atkBonus: Number(Math.min(0.08, atkBonus).toFixed(4)),
    hpBonus: Number(Math.min(0.11, hpBonus).toFixed(4)),
    typingBonus: Number(Math.min(0.08, typingBonus).toFixed(4)),
    cannonDmgBonus: Number(Math.min(0.12, cannonDmgBonus).toFixed(4)),
    keyEnergyBonus,
    fortuneBonus: Number(Math.min(0.08, fortuneBonus).toFixed(4)),
    expBonus: Number(Math.min(0.08, expBonus).toFixed(4)),
    activeCapturedCount,
    totalCapturedCount,
    clearedRegionCount,
    pausedCount: pausedIds.size,
  };
}

/**
 * Frontline Supply Chest:
 * - Strictly monotonic date check (todayStr > supplyLastClaimDate) prevents clock-rewind abuse.
 * - Requires genuine typing today (cumulative >= 40 hits across >= 70% accuracy battles,
 *   OR 1 victory / sprint finish today with >= 25 hits and >= 70% accuracy).
 * - Hard-capped at CONQUEST_SUPPLY_CAP_GOLD G/day.
 */
export function getConquestSupplyInfo(save, todayStr) {
  const bonuses = getConquestBonuses(save);
  const effectiveNodes = bonuses.activeCapturedCount;
  const totalNodes = bonuses.totalCapturedCount;
  const gold = totalNodes <= 0
    ? 0
    : Math.min(
        CONQUEST_SUPPLY_CAP_GOLD,
        CONQUEST_SUPPLY_BASE_GOLD +
          effectiveNodes * CONQUEST_SUPPLY_PER_NODE_GOLD +
          bonuses.clearedRegionCount * CONQUEST_SUPPLY_PER_REGION_GOLD
      );

  const cq = save?.conquest || createDefaultConquestSave();
  const claimedToday = Boolean(cq.supplyLastClaimDate && todayStr <= cq.supplyLastClaimDate);
  const isSameProgressDay = cq.supplyProgressDate === todayStr;
  const todayHits = isSameProgressDay ? (cq.supplyTodayHits || 0) : 0;
  const todayWin = isSameProgressDay ? Boolean(cq.supplyTodayWin) : false;
  const qualifiedToday = todayWin || todayHits >= CONQUEST_SUPPLY_MIN_HITS;
  const canClaim = totalNodes > 0 && !claimedToday && qualifiedToday;

  return {
    gold,
    totalNodes,
    effectiveNodes,
    claimedToday,
    todayHits,
    targetHits: CONQUEST_SUPPLY_MIN_HITS,
    qualifiedToday,
    canClaim,
  };
}

export function claimConquestSupply(save, todayStr) {
  if (!save) return null;
  ensureConquestState(save, todayStr);
  const info = getConquestSupplyInfo(save, todayStr);
  if (!info.canClaim || info.gold <= 0) return null;
  save.conquest.supplyLastClaimDate = todayStr;
  save.gold += info.gold;
  return { gold: info.gold };
}

/**
 * Records a finished battle's typing effort toward today's Frontline Supply qualification
 * and rolls for a drifting treasure chest on captured territory (capped at 3/week).
 */
export function recordConquestBattleActivity(save, res, todayStr, rng = Math.random) {
  if (!save || !res) return { spawnedChest: null, supplySkippedLowAccuracy: false };
  const cq = ensureConquestState(save, todayStr);
  const hits = Number(res.hits) || 0;
  const accuracy = res.accuracy === undefined ? 100 : Number(res.accuracy);

  // Track today's genuine typing progress (reset cleanly when calendar day advances)
  if (!cq.supplyProgressDate || todayStr > cq.supplyProgressDate) {
    cq.supplyProgressDate = todayStr;
    cq.supplyTodayHits = 0;
    cq.supplyTodayWin = false;
  }
  const beforeSupply = getConquestSupplyInfo(save, todayStr);
  let supplySkippedLowAccuracy = false;
  if (cq.supplyProgressDate === todayStr && hits > 0) {
    if (accuracy >= CONQUEST_SUPPLY_MIN_ACCURACY) {
      cq.supplyTodayHits = Math.min(9999, (cq.supplyTodayHits || 0) + hits);
      if (res.victory && hits >= CONQUEST_SUPPLY_MIN_WIN_HITS) {
        cq.supplyTodayWin = true;
      }
    } else if (beforeSupply.totalNodes > 0 && !beforeSupply.claimedToday && !beforeSupply.qualifiedToday) {
      supplySkippedLowAccuracy = true;
    }
  }

  // Chance to spawn a drifting treasure chest on captured territory after a genuine typing battle
  let spawnedChest = null;
  const capturedIds = CONQUEST_STRONGHOLDS
    .map((n) => n.id)
    .filter((id) => isNodeCaptured(save, id));
  const qualifiesForChest =
    capturedIds.length >= 1 &&
    !cq.randomChest &&
    (cq.weeklyChestsFound || 0) < CONQUEST_WEEKLY_CHEST_CAP &&
    hits >= CONQUEST_CHEST_MIN_HITS &&
    accuracy >= CONQUEST_CHEST_MIN_ACCURACY;

  if (qualifiesForChest) {
    const chance = res.conquestFirstCapture ? 0.35 : 0.25;
    if (rng() < chance) {
      const pickedId = capturedIds[Math.floor(rng() * capturedIds.length)];
      const node = NODE_MAP.get(pickedId);
      const regionOrder = REGION_MAP.get(node.regionId)?.order || 1;
      const baseGold = 400 + (regionOrder - 1) * 140;
      const jitter = Math.floor(rng() * 101);
      cq.randomChest = {
        nodeId: node.id,
        regionId: node.regionId,
        gold: Math.min(950, baseGold + jitter),
      };
      spawnedChest = cq.randomChest;
    }
  }

  return { spawnedChest, supplySkippedLowAccuracy };
}

export function isCacheRevealed(save, cacheOrId) {
  const cache = typeof cacheOrId === 'string' ? CACHE_MAP.get(cacheOrId) : cacheOrId;
  if (!cache || !save) return false;
  if (isDevModeActive()) return true;
  return isNodeCaptured(save, cache.revealAfter);
}

export function isCacheOpened(save, cacheId) {
  return Array.isArray(save?.conquest?.openedCaches) && save.conquest.openedCaches.includes(cacheId);
}

export function openConquestCache(save, cacheId) {
  const cache = CACHE_MAP.get(cacheId);
  if (!save || !cache) return null;
  if (!save.conquest) save.conquest = createDefaultConquestSave();
  if (!isCacheRevealed(save, cache) || isCacheOpened(save, cache.id)) return null;
  save.conquest.openedCaches.push(cache.id);
  save.conquest.totalChestsOpened = Math.max(
    save.conquest.openedCaches.length,
    (save.conquest.totalChestsOpened || 0) + 1
  );
  save.gold += cache.gold;
  return { id: cache.id, name: cache.name, gold: cache.gold };
}

export function claimRandomChest(save, todayStr) {
  if (!save) return null;
  const cq = ensureConquestState(save, todayStr);
  if (!cq.randomChest) return null;
  if ((cq.weeklyChestsFound || 0) >= CONQUEST_WEEKLY_CHEST_CAP) {
    cq.randomChest = null;
    return null;
  }
  const reward = { ...cq.randomChest };
  cq.randomChest = null;
  cq.weeklyChestsFound = Math.min(CONQUEST_WEEKLY_CHEST_CAP, (cq.weeklyChestsFound || 0) + 1);
  cq.totalChestsOpened = (cq.totalChestsOpened || 0) + 1;
  save.gold += reward.gold;
  return reward;
}

/**
 * Records victory on a conquest stronghold battle (capture, defense, or replay).
 */
export function applyConquestVictory(save, stage, res, todayStr) {
  if (!save || !stage?.isConquest || !res?.victory) {
    return {
      firstCapture: false,
      defenseCleared: false,
      regionJustCleared: null,
      newlyRevealedIds: [],
      newlyRevealedCaches: [],
    };
  }
  const cq = ensureConquestState(save, todayStr);
  const node = NODE_MAP.get(stage.conquestNodeId);
  if (!node) {
    return {
      firstCapture: false,
      defenseCleared: false,
      regionJustCleared: null,
      newlyRevealedIds: [],
      newlyRevealedCaches: [],
    };
  }

  const prevRegions = new Set(getClearedRegions(save).map((r) => r.id));
  const prevAvailable = new Set(
    CONQUEST_STRONGHOLDS.filter((n) => isNodeAvailable(save, n)).map((n) => n.id)
  );

  const prevEntry = cq.captured[node.id];
  const firstCapture = !prevEntry;
  const leaderId = prevEntry && VALID_UNIT_IDS.has(prevEntry.leader)
    ? prevEntry.leader
    : pickDefaultConquestLeader(save);
  cq.captured[node.id] = {
    stars: Math.max(prevEntry?.stars || 0, Math.max(1, res.stars || 1)),
    leader: leaderId,
  };

  let defenseCleared = false;
  if (stage.conquestRunType === 'defense') {
    const alert = (cq.activeAlerts || []).find((a) => a.id === node.id && !a.cleared);
    if (alert) {
      alert.cleared = true;
      defenseCleared = true;
      cq.weeklyDefenses = Math.min(CONQUEST_WEEKLY_DEFENSE_CAP, (cq.weeklyDefenses || 0) + 1);
      cq.totalDefenses = (cq.totalDefenses || 0) + 1;
    }
  }

  const newlyRevealedIds = CONQUEST_STRONGHOLDS
    .filter((n) => !prevAvailable.has(n.id) && isNodeAvailable(save, n))
    .map((n) => n.id);

  const newlyRevealedCaches = firstCapture
    ? CONQUEST_CACHES.filter((c) => c.revealAfter === node.id && !isCacheOpened(save, c.id))
    : [];

  let regionJustCleared = null;
  for (const r of getClearedRegions(save)) {
    if (!prevRegions.has(r.id)) {
      regionJustCleared = r;
      break;
    }
  }

  // If player just hit 2+ captured nodes and hasn't had any alerts this week, roll initial alert on an OLDER node
  if (firstCapture && getCapturedCount(save) >= 2 && cq.activeAlerts.length === 0 && cq.weeklyDefenses === 0) {
    cq.activeAlerts = generateWeeklyAlerts(save, cq.alertWeekKey || getIsoWeekKey(todayStr), node.id);
  }

  return { firstCapture, defenseCleared, regionJustCleared, newlyRevealedIds, newlyRevealedCaches };
}

/**
 * Builds a clean BattleEngine stage config for a conquest stronghold without leaking isDemon or stage.id traps.
 */
export function buildConquestStageConfig(save, nodeOrId, { forceReplay = false } = {}) {
  const node = typeof nodeOrId === 'string' ? NODE_MAP.get(nodeOrId) : nodeOrId;
  if (!node) return null;

  const captured = isNodeCaptured(save, node.id);
  const activeAlert = !forceReplay ? getActiveAlertForNode(save, node.id) : null;
  const canRewardDefense =
    Boolean(activeAlert) && (save?.conquest?.weeklyDefenses || 0) < CONQUEST_WEEKLY_DEFENSE_CAP;
  const runType = !captured ? 'capture' : activeAlert ? 'defense' : 'replay';
  const activeAffix = activeAlert ? activeAlert.affix : node.affix || null;
  const affixDef = activeAffix ? CONQUEST_AFFIXES[activeAffix] || null : null;
  const useDoubleBoss = activeAlert
    ? activeAffix === 'twin_boss'
    : Boolean(node.doubleBoss || activeAffix === 'twin_boss');

  // Clone waves and adapt slightly for air_raid / swift_ambush without mutating static definitions
  const waves = node.waves.map((w) => ({
    ...w,
    interval: activeAffix === 'swift_ambush' ? Number(Math.max(0.85, w.interval * 0.86).toFixed(2)) : w.interval,
  }));

  if (activeAffix === 'air_raid') {
    const regionOrder = REGION_MAP.get(node.regionId)?.order || 1;
    const airType = regionOrder >= 3 ? 'imp_lancer' : regionOrder === 2 ? 'bat' : 'ufo';
    waves.push(
      { delay: 4.5, type: airType, count: 3, interval: 2.6 },
      { delay: 14.5, type: 'chochin', count: 3, interval: 2.8 }
    );
  } else if (activeAffix === 'swift_ambush') {
    const regionOrder = REGION_MAP.get(node.regionId)?.order || 1;
    const fastType = regionOrder >= 3 ? 'kamaitachi' : 'runner';
    waves.push({ delay: 6.5, type: fastType, count: 4, interval: 2.0 });
  }

  return {
    id: node.numId,
    isConquest: true,
    isDemon: false,
    isTraining: false,
    conquestNodeId: node.id,
    conquestRegionId: node.regionId,
    conquestRunType: runType,
    conquestDefenseRewardEligible: canRewardDefense,
    conquestAffix: activeAffix,
    conquestAffixDef: affixDef,
    conquestTier: node.stageTier,
    conquestOrder: node.conquestOrder || 1,
    bossDamageCapRatio: node.bossDamageCapRatio || null,
    name: activeAlert ? `🚨 ${node.name}` : node.name,
    subtitle: node.subtitle,
    theme: node.theme,
    enemyBaseScale: node.enemyBaseScale,
    gimmick: node.gimmick,
    gimmickLevel: node.gimmickLevel || 1,
    gimmickBadge: node.gimmickBadge || null,
    gimmickDesc: node.gimmickDesc || null,
    gimmickConfig: node.gimmickConfig ? { ...node.gimmickConfig } : null,
    enemyBaseHp: node.enemyBaseHp,
    enemyBaseDef: node.enemyBaseDef,
    enemyBaseGuardChance: node.enemyBaseGuardChance,
    enemyBaseSkills: { ...(node.enemyBaseSkills || {}) },
    enemyStatScale: node.enemyStatScale,
    swarmThreshold: node.swarmThreshold,
    enemyUltCooldown: node.enemyUltCooldown,
    superUltThreshold: node.superUltThreshold,
    endlessInterval: node.endlessInterval,
    rewardGold: node.rewardGold,
    bossTriggerRatio: node.bossTriggerRatio,
    bossType: node.bossType,
    doubleBoss: useDoubleBoss,
    bossScaleBoost: node.bossScaleBoost,
    bossEscorts: [...(node.bossEscorts || [])],
    counterPushSquad: [...(node.counterPushSquad || [])],
    waves,
  };
}

export function pointToSegmentDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 0.0001) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

/**
 * Picks the clearest drifting treasure chest position around `anchorNode`,
 * avoiding all stronghold circles/stars/labels, hidden caches, route lines, and next-region portal.
 */
export function pickDriftingChestCoords(regionNodes, regionCaches, anchorNode, portalPos = null) {
  if (!anchorNode) return { x: 460, y: 200 };
  const offsets = [
    [98, -76],
    [-98, -76],
    [106, 20],
    [-106, 20],
    [98, 86],
    [-98, 86],
    [138, -28],
    [-138, -28],
    [0, -108],
    [0, 118],
  ];
  const nodeMap = new Map(regionNodes.map((n) => [n.id, n]));
  const segments = [];
  for (const n of regionNodes) {
    for (const reqId of n.requires || []) {
      const src = nodeMap.get(reqId);
      if (src) segments.push([src.x, src.y, n.x, n.y]);
    }
  }
  if (portalPos && regionNodes.length > 0) {
    const boss = regionNodes.find((n) => n.isRegionBoss);
    if (boss) segments.push([boss.x, boss.y, portalPos.x, portalPos.y]);
  }

  let best = { x: Math.min(846, Math.max(66, anchorNode.x + 98)), y: Math.min(324, Math.max(58, anchorNode.y - 76)) };
  let bestScore = -Infinity;

  for (const [dx, dy] of offsets) {
    const x = Math.min(846, Math.max(66, anchorNode.x + dx));
    const y = Math.min(320, Math.max(58, anchorNode.y + dy));
    let minClearance = Infinity;

    for (const n of regionNodes) {
      const r = n.isRegionBoss ? 40 : 35;
      const dBody = Math.hypot(x - n.x, y - n.y) - (r + 30);
      const dLabel = Math.hypot(x - n.x, y - (n.y + r + 20)) - 60;
      const dStars = Math.hypot(x - n.x, y - (n.y - r - 12)) - 34;
      minClearance = Math.min(minClearance, dBody, dLabel, dStars);
    }

    for (const c of regionCaches || []) {
      minClearance = Math.min(minClearance, Math.hypot(x - c.x, y - c.y) - 62);
    }

    for (const [x1, y1, x2, y2] of segments) {
      minClearance = Math.min(minClearance, pointToSegmentDist(x, y, x1, y1, x2, y2) - 34);
    }

    if (portalPos) {
      minClearance = Math.min(minClearance, Math.hypot(x - portalPos.x, y - portalPos.y) - 62);
    }

    if (minClearance > bestScore) {
      bestScore = minClearance;
      best = { x: Math.round(x), y: Math.round(y) };
    }
  }

  return best;
}

/**
 * Computes notification badge summary for the Lobby '據點' tab button.
 */
export function getConquestNoticeSummary(save, todayStr) {
  if (!isConquestUnlocked(save)) {
    return {
      hasNotice: false,
      needsFirstVisit: false,
      alertCount: 0,
      supplyReady: false,
      unclaimedCaches: 0,
      hasRandomChest: false,
      weeklyClearReady: false,
    };
  }
  const alerts = getActiveAlerts(save);
  const supply = getConquestSupplyInfo(save, todayStr);
  const unclaimedCaches = CONQUEST_CACHES.filter(
    (c) => isCacheRevealed(save, c) && !isCacheOpened(save, c.id)
  ).length;
  const hasRandomChest = Boolean(save?.conquest?.randomChest);
  const needsFirstVisit = getCapturedCount(save) === 0;
  const weeklyClearReady = getWeeklyAlertClearInfo(save, todayStr).canClaim;
  const hasNotice =
    needsFirstVisit ||
    alerts.length > 0 ||
    supply.canClaim ||
    unclaimedCaches > 0 ||
    hasRandomChest ||
    weeklyClearReady;
  return {
    hasNotice,
    needsFirstVisit,
    alertCount: alerts.length,
    supplyReady: supply.canClaim,
    unclaimedCaches,
    hasRandomChest,
    weeklyClearReady,
  };
}
