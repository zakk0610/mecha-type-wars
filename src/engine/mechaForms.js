// Mecha Form System & 5-Axis Star Model (v5.1)
// - Native Beast roster strictly capped near 1/4 (~25%): falcon & missile (2/7 Classic, 1/6 PvZ)
// - Switchable Humanoid (shield, beam, funnel): start in humanoid form; unlock free pre-battle beast toggle at Lv.2
// - Pure Humanoid (saber, ace): unlock squad synergy/aura engine at Lv.2
// - Strict equal star-sum between humanoid & beast forms (tradeoff, never powercreep)
// - Shared active skills + 1 form-exclusive passive + automatic defense-to-offense conversion in beast form

export const FORM_UNLOCK_LEVEL = 2;

export const STAR_KEYS = ['atk', 'hp', 'def', 'block', 'mobility'];

export const STAR_LABELS = {
  atk: '攻擊',
  hp: '血量',
  def: '防禦',
  block: '格擋',
  mobility: '機動',
};

export const TRACK_LABELS = {
  native_beast: '原生獸型',
  switchable_humanoid: '可切換雙形態',
  pure_humanoid: '純人型',
};

export const FORM_PASSIVES = {
  // Switchable Humanoid — Humanoid Passives
  tactical_cover: {
    id: 'tactical_cover',
    name: '戰術掩護',
    form: 'humanoid',
    desc: '幫身後隊友分擔 20% 傷害，且格擋成功時回復 5% 最大血量護盾',
  },
  precision_counter: {
    id: 'precision_counter',
    name: '精密反擊',
    form: 'humanoid',
    desc: '成功格擋時縮短 45% 攻擊冷卻並立即反擊，穩健輸出',
  },
  armor_regroup: {
    id: 'armor_regroup',
    name: '裝甲整頓',
    form: 'humanoid',
    desc: '成功格擋時回復 4% 最大血量並加快電鏈冷卻',
  },

  // Switchable Humanoid — Beast Passives (turn low def / 1-star block into offense)
  scar_retaliation: {
    id: 'scar_retaliation',
    name: '傷痕反噬',
    form: 'beast',
    desc: '受擊未格擋時疊加狂怒（最多 5 層），下次攻擊消耗層數每層增傷 18%',
  },
  predator_instinct: {
    id: 'predator_instinct',
    name: '捕食本能',
    form: 'beast',
    desc: '攻擊血量低於 60% 的目標增傷 25%，並回復自身 4% 最大血量',
  },
  wild_pressure: {
    id: 'wild_pressure',
    name: '野性威壓',
    form: 'beast',
    desc: '命中時附加 3 秒破甲威壓，目標承受傷害 +20%，專剋重甲敵人',
  },

  // Native Beast — Lv.2+ Beast Soul Gauge
  sky_hunt_soul: {
    id: 'sky_hunt_soul',
    name: '獵殺獸魂',
    form: 'beast',
    desc: '2 級解鎖獸魂條：受擊未格擋或擊倒敵人充能，滿條狂化 6 秒（攻 +30%、速 +25%、回血 12%）',
  },
  volcano_rage_soul: {
    id: 'volcano_rage_soul',
    name: '烈焰獸魂',
    form: 'beast',
    desc: '2 級解鎖獸魂條：受擊未格擋或擊倒敵人充能，滿條狂化 6 秒（攻 +30%、速 +25%、回血 12%）',
  },

  // Pure Humanoid — Lv.2+ Squad Synergy Engine
  assault_link: {
    id: 'assault_link',
    name: '突襲連攜',
    form: 'humanoid',
    desc: '2 級解鎖團隊連攜：突刺或橫掃命中時，周圍友軍獲得 3.5 秒攻速 +18%',
  },
  sovereign_resonance: {
    id: 'sovereign_resonance',
    name: '戰皇共振',
    form: 'humanoid',
    desc: '2 級解鎖體系光環：在場時每 3 秒替身旁獸型隊友回復 3% 最大血量、人型隊友格擋 +8%',
  },
};

export const MECHA_FORM_SPECS = {
  shield: {
    id: 'shield',
    track: 'switchable_humanoid',
    isNativeBeast: false,
    unlockLv: FORM_UNLOCK_LEVEL,
    defaultForm: 'humanoid',
    forms: {
      humanoid: {
        label: '人型・重盾騎士',
        passiveId: 'tactical_cover',
        stars: { atk: 2, hp: 4, def: 5, block: 3, mobility: 1 }, // 15★
        mods: { hpMult: 1, atkMult: 1, defMult: 1, speedMult: 1, guardChance: 0.72 },
      },
      beast: {
        label: '獸型・三角盾龍',
        passiveId: 'scar_retaliation',
        stars: { atk: 4, hp: 5, def: 3, block: 1, mobility: 2 }, // 15★
        mods: { hpMult: 1.3, atkMult: 1.45, defMult: 0.55, speedMult: 1.15, guardChance: 0.16 },
      },
    },
  },
  beam: {
    id: 'beam',
    track: 'switchable_humanoid',
    isNativeBeast: false,
    unlockLv: FORM_UNLOCK_LEVEL,
    defaultForm: 'humanoid',
    forms: {
      humanoid: {
        label: '人型・狙擊遊俠',
        passiveId: 'precision_counter',
        stars: { atk: 3, hp: 3, def: 3, block: 3, mobility: 3 }, // 15★
        mods: { hpMult: 1, atkMult: 1, defMult: 1, speedMult: 1, guardChance: 0.45 },
      },
      beast: {
        label: '獸型・翡翠迅猛龍',
        passiveId: 'predator_instinct',
        stars: { atk: 4, hp: 4, def: 2, block: 1, mobility: 4 }, // 15★
        mods: { hpMult: 1.28, atkMult: 1.32, defMult: 0.6, speedMult: 1.18, guardChance: 0.14 },
      },
    },
  },
  funnel: {
    id: 'funnel',
    track: 'switchable_humanoid',
    isNativeBeast: false,
    unlockLv: FORM_UNLOCK_LEVEL,
    defaultForm: 'humanoid',
    forms: {
      humanoid: {
        label: '人型・銀翼空騎',
        passiveId: 'armor_regroup',
        stars: { atk: 3, hp: 3, def: 3, block: 3, mobility: 4 }, // 16★
        mods: { hpMult: 1, atkMult: 1, defMult: 1, speedMult: 1, guardChance: 0.48 },
      },
      beast: {
        label: '獸型・星際鳳凰',
        passiveId: 'wild_pressure',
        stars: { atk: 5, hp: 4, def: 2, block: 1, mobility: 4 }, // 16★
        mods: { hpMult: 1.25, atkMult: 1.38, defMult: 0.55, speedMult: 1, guardChance: 0.14 },
      },
    },
  },
  falcon: {
    id: 'falcon',
    track: 'native_beast',
    isNativeBeast: true,
    unlockLv: FORM_UNLOCK_LEVEL,
    defaultForm: 'beast',
    forms: {
      beast: {
        label: '原生獸型・超音巨鷹',
        passiveId: 'sky_hunt_soul',
        stars: { atk: 4, hp: 4, def: 2, block: 1, mobility: 5 }, // 16★
        mods: { hpMult: 1, atkMult: 1, defMult: 1, speedMult: 1, guardChance: 0.15 },
      },
    },
  },
  missile: {
    id: 'missile',
    track: 'native_beast',
    isNativeBeast: true,
    unlockLv: FORM_UNLOCK_LEVEL,
    defaultForm: 'beast',
    forms: {
      beast: {
        label: '原生獸型・暴龍重砲',
        passiveId: 'volcano_rage_soul',
        stars: { atk: 5, hp: 5, def: 2, block: 1, mobility: 3 }, // 16★
        mods: { hpMult: 1, atkMult: 1, defMult: 1, speedMult: 1, guardChance: 0.15 },
      },
    },
  },
  saber: {
    id: 'saber',
    track: 'pure_humanoid',
    isNativeBeast: false,
    unlockLv: FORM_UNLOCK_LEVEL,
    defaultForm: 'humanoid',
    forms: {
      humanoid: {
        label: '純人型・疾風武士',
        passiveId: 'assault_link',
        stars: { atk: 4, hp: 3, def: 2, block: 3, mobility: 4 }, // 16★
        mods: { hpMult: 1, atkMult: 1, defMult: 1, speedMult: 1, guardChance: 0.55 },
      },
    },
  },
  ace: {
    id: 'ace',
    track: 'pure_humanoid',
    isNativeBeast: false,
    unlockLv: FORM_UNLOCK_LEVEL,
    defaultForm: 'humanoid',
    forms: {
      humanoid: {
        label: '純人型・銀河戰皇',
        passiveId: 'sovereign_resonance',
        stars: { atk: 4, hp: 4, def: 3, block: 3, mobility: 3 }, // 17★
        mods: { hpMult: 1, atkMult: 1, defMult: 1, speedMult: 1, guardChance: 0.65 },
      },
    },
  },
};

export function getMechaFormSpec(unitId) {
  return MECHA_FORM_SPECS[unitId] || null;
}

export function isSwitchableMecha(unitId) {
  return MECHA_FORM_SPECS[unitId]?.track === 'switchable_humanoid';
}

export function isNativeBeastMecha(unitId) {
  return Boolean(MECHA_FORM_SPECS[unitId]?.isNativeBeast);
}

export function canSwitchMechaForm(unitId, level = 1) {
  const spec = MECHA_FORM_SPECS[unitId];
  if (!spec || spec.track !== 'switchable_humanoid') return false;
  return (Number(level) || 1) >= (spec.unlockLv || FORM_UNLOCK_LEVEL);
}

export function getActiveMechaForm(unitId, unitForms = null, level = 1) {
  const spec = MECHA_FORM_SPECS[unitId];
  if (!spec) return 'humanoid';
  if (spec.track === 'native_beast') return 'beast';
  if (spec.track === 'pure_humanoid') return 'humanoid';
  if (!canSwitchMechaForm(unitId, level)) return 'humanoid';
  return unitForms?.[unitId] === 'beast' ? 'beast' : 'humanoid';
}

export function getFormDetail(unitId, form = null) {
  const spec = MECHA_FORM_SPECS[unitId];
  if (!spec) return null;
  const resolved = form && spec.forms[form] ? form : spec.defaultForm;
  const data = spec.forms[resolved];
  return {
    form: resolved,
    ...data,
    passive: FORM_PASSIVES[data.passiveId] || null,
  };
}

export function getStarTotal(stars) {
  if (!stars) return 0;
  return STAR_KEYS.reduce((sum, key) => sum + (Number(stars[key]) || 0), 0);
}

export function renderStarString(count) {
  const n = Math.max(1, Math.min(5, Math.round(Number(count) || 1)));
  return '★'.repeat(n) + '☆'.repeat(5 - n);
}

/**
 * Compute star comparison rows for UI display.
 * When a switchable mecha is viewing beast form, highlights deltas vs humanoid:
 *  delta > 0 -> 'up' (green + ▲)
 *  delta < 0 -> 'down' (orange-red + ▼)
 *  delta === 0 -> 'same'
 */
export function getStarRows(unitId, activeForm = null) {
  const spec = MECHA_FORM_SPECS[unitId];
  if (!spec) return [];
  const form = activeForm && spec.forms[activeForm] ? activeForm : spec.defaultForm;
  const currentStars = spec.forms[form].stars;
  const baseStars = spec.track === 'switchable_humanoid' ? spec.forms.humanoid.stars : null;

  return STAR_KEYS.map((key) => {
    const value = currentStars[key];
    const delta = baseStars && form === 'beast' ? value - baseStars[key] : 0;
    const trend = delta > 0 ? 'up' : delta < 0 ? 'down' : 'same';
    const arrows = delta > 0 ? '▲'.repeat(Math.min(3, delta)) : delta < 0 ? '▼'.repeat(Math.min(3, -delta)) : '';
    return {
      key,
      label: STAR_LABELS[key],
      value,
      starsText: renderStarString(value),
      delta,
      trend,
      arrows,
    };
  });
}

/**
 * Resolve effective combat stats for a mecha given its base definition, level, form,
 * and pilot multipliers.
 *
 * Anti-friction guardrail (防雷二):
 * When deployed in 'beast' form, pilot defense investment (defMult > 1) is partially
 * converted (60%) into bonus attack multiplier so players never feel penalized for
 * switching to beast form without respeccing pilot defense points.
 */
export function resolveEffectiveMechaStats(unitDef, {
  level = 1,
  form = null,
  lvStep = 0.14,
  hpMult = 1,
  atkMult = 1,
  defMult = 1,
  chipAtkMult = 1,
} = {}) {
  const spec = MECHA_FORM_SPECS[unitDef.id];
  const resolvedForm = form || spec?.defaultForm || 'humanoid';
  const formData = spec?.forms?.[resolvedForm] || null;
  const mods = formData?.mods || {
    hpMult: 1,
    atkMult: 1,
    defMult: 1,
    speedMult: 1,
    guardChance: unitDef.guardChance ?? 0.5,
  };

  const lv = Math.max(1, Number(level) || 1);
  const lvMult = 1 + (lv - 1) * lvStep;
  const defLvMult = 1 + (lv - 1) * 0.1;

  // Anti-friction conversion: in beast form, excess pilot defense investment boosts offense
  const excessDef = Math.max(0, (Number(defMult) || 1) - 1);
  const beastOffenseConvert = resolvedForm === 'beast' ? 1 + excessDef * 0.6 : 1;

  const maxHp = Math.max(1, Math.round(unitDef.baseHp * lvMult * mods.hpMult * hpMult));
  const atk = Math.max(1, Math.round(unitDef.baseAtk * lvMult * mods.atkMult * atkMult * chipAtkMult * beastOffenseConvert));
  const def = Math.max(
    1,
    Math.round((unitDef.baseDef || 0) * defLvMult * mods.defMult * (1 + excessDef * 0.6))
  );
  const speed = Math.max(10, Math.round((unitDef.speed || 50) * mods.speedMult));
  const guardChance = mods.guardChance ?? unitDef.guardChance ?? 0.5;
  const passiveId = formData?.passiveId || null;

  return {
    form: resolvedForm,
    isBeast: resolvedForm === 'beast',
    track: spec?.track || 'pure_humanoid',
    passiveId,
    passive: passiveId ? FORM_PASSIVES[passiveId] : null,
    maxHp,
    atk,
    def,
    speed,
    guardChance,
    beastOffenseConvert,
  };
}
