// Shared Mecha Defense & Guard Resolution Formula
// - Every mecha has defense (def) and guard success probability (guardChance).
// - On guard success: full defense + full damage-reduction apply, and energy shield absorbs up to 75%.
// - On guard failure: defense & damage-reduction are discounted to 40% (打四折), and shield absorbs up to 45%.
// - Minimum damage floor (20% of rawDmg, at least 1) and shield bleed-through guarantee
//   monsters always deal at least 1 HP damage on a valid hit (no zero-damage invulnerability).

export const DEFENSE_RULES = {
  failDefenseMult: 0.4,
  minDamageRatio: 0.2,
  maxPctReduce: 0.55,
  shieldAbsorbOnGuard: 0.75,
  shieldAbsorbOnFail: 0.45,
  shieldAbsorbOnDisabled: 0.2,
};

export const FORTRESS_DEFENSE_RULES = {
  maxArmorPct: 0.5,
  maxBlockChance: 0.5,
  defaultBlockExtraReduce: 0.45,
  minDamageRatio: 0.25,
  shieldAbsorbOnBlock: 0.75,
  shieldAbsorbOnNormal: 0.45,
};

/**
 * Resolve incoming damage to a mecha with defense value, guard roll, discount on failure,
 * temporary defense disable (防禦失效), true-damage bypass (ignoreDefense for burn/fire DoT),
 * minimum damage floor, and partial shield bleed-through.
 *
 * @param {object} params
 * @param {number} params.rawDmg - Raw monster attack damage before defense.
 * @param {number} [params.defense=0] - Mecha flat defense value.
 * @param {number} [params.guardChance=0.5] - Probability [0, 1] of guard success.
 * @param {number} [params.pctReduce=0] - Additional percentage damage reduction (auras/talents), capped at 55%.
 * @param {number} [params.shieldHp=0] - Current energy shield HP on the mecha.
 * @param {number} [params.armorPierce=0] - Attacker armor penetration ratio [0, 0.85].
 * @param {boolean} [params.defDisabled=false] - Temporary defense disable debuff (防禦失效): zeroes defense, guard & pctReduce.
 * @param {boolean} [params.ignoreDefense=false] - True DoT mode (burn/fire zones): bypasses defense, guard, pctReduce & shield absorption.
 * @param {number} [params.roll=Math.random()] - Deterministic roll in [0, 1) for testing.
 * @returns {{
 *   guardSuccess: boolean,
 *   defDisabled: boolean,
 *   ignoredDefense: boolean,
 *   effectiveDef: number,
 *   effectivePctReduce: number,
 *   mitigatedDmg: number,
 *   shieldAbsorbed: number,
 *   hpDmg: number,
 *   remainingShieldHp: number
 * }}
 */
export function resolveMechaDefenseDamage({
  rawDmg,
  defense = 0,
  guardChance = 0.5,
  pctReduce = 0,
  shieldHp = 0,
  armorPierce = 0,
  defDisabled = false,
  ignoreDefense = false,
  roll = Math.random(),
}) {
  const incoming = Math.max(0, Number(rawDmg) || 0);
  const isDisabled = Boolean(defDisabled);
  const isIgnored = Boolean(ignoreDefense);
  if (incoming <= 0) {
    return {
      guardSuccess: !isDisabled && !isIgnored,
      defDisabled: isDisabled,
      ignoredDefense: isIgnored,
      effectiveDef: isDisabled || isIgnored ? 0 : Math.max(0, Math.round(defense)),
      effectivePctReduce: 0,
      mitigatedDmg: 0,
      shieldAbsorbed: 0,
      hpDmg: 0,
      remainingShieldHp: Math.max(0, shieldHp || 0),
    };
  }

  if (isIgnored) {
    const trueDmg = Math.max(1, Math.round(incoming));
    return {
      guardSuccess: false,
      defDisabled: isDisabled,
      ignoredDefense: true,
      effectiveDef: 0,
      effectivePctReduce: 0,
      mitigatedDmg: trueDmg,
      shieldAbsorbed: 0,
      hpDmg: trueDmg,
      remainingShieldHp: Math.max(0, shieldHp || 0),
    };
  }

  const parsedChance = guardChance === undefined || guardChance === null ? 0.5 : Number(guardChance);
  const clampedChance = Number.isFinite(parsedChance) ? Math.max(0, Math.min(0.95, parsedChance)) : 0.5;
  const guardSuccess = isDisabled || clampedChance <= 0 ? false : roll < clampedChance;
  const defFactor = isDisabled ? 0 : (guardSuccess ? 1 : DEFENSE_RULES.failDefenseMult);
  const pierceMult = isDisabled ? 0 : (1 - Math.max(0, Math.min(0.85, Number(armorPierce) || 0)));

  const basePctReduce = Math.max(0, Math.min(DEFENSE_RULES.maxPctReduce, Number(pctReduce) || 0));
  const effectivePctReduce = isDisabled ? 0 : basePctReduce * defFactor * pierceMult;
  const effectiveDef = isDisabled ? 0 : Math.max(0, Math.round((Number(defense) || 0) * defFactor * pierceMult));

  const minDmg = Math.max(1, Math.round(incoming * DEFENSE_RULES.minDamageRatio));
  const reduced = isDisabled ? incoming : Math.round(incoming * (1 - effectivePctReduce)) - effectiveDef;
  const mitigatedDmg = isDisabled ? Math.max(1, Math.round(incoming)) : Math.max(minDmg, reduced);

  let remainingShieldHp = Math.max(0, shieldHp || 0);
  let shieldAbsorbed = 0;
  let hpDmg = mitigatedDmg;

  if (remainingShieldHp > 0) {
    const absorbRatio = isDisabled
      ? DEFENSE_RULES.shieldAbsorbOnDisabled
      : guardSuccess
        ? DEFENSE_RULES.shieldAbsorbOnGuard
        : DEFENSE_RULES.shieldAbsorbOnFail;
    const maxAbsorb = Math.min(Math.max(0, mitigatedDmg - 1), Math.floor(mitigatedDmg * absorbRatio));
    shieldAbsorbed = Math.min(remainingShieldHp, maxAbsorb);
    remainingShieldHp -= shieldAbsorbed;
    hpDmg = Math.max(1, mitigatedDmg - shieldAbsorbed);
  } else {
    hpDmg = Math.max(1, mitigatedDmg);
  }

  return {
    guardSuccess,
    defDisabled: isDisabled,
    ignoredDefense: false,
    effectiveDef,
    effectivePctReduce,
    mitigatedDmg,
    shieldAbsorbed,
    hpDmg,
    remainingShieldHp,
  };
}

/**
 * Resolve incoming damage to the player's fortress (castle) with 0-default armor & block:
 * - Lv.0 fortress has 0% armor reduction and 0% block chance (zero default defense/block).
 * - While the typing reactor is inactive (AFK standby), fortress armor & block deactivate.
 * - Armor percentage reduction is weakened by enemy armorPierce.
 * - Minimum damage floor (25% of rawDmg, at least 1) and shield bleed-through guarantee
 *   every valid enemy hit deals at least 1 HP damage.
 */
export function resolveFortressDefenseDamage({
  rawDmg,
  armorPct = 0,
  blockChance = 0,
  blockExtraReduce = FORTRESS_DEFENSE_RULES.defaultBlockExtraReduce,
  shieldHp = 0,
  armorPierce = 0,
  reactorActive = true,
  roll = Math.random(),
}) {
  const incoming = Math.max(0, Number(rawDmg) || 0);
  let remainingShieldHp = Math.max(0, Number(shieldHp) || 0);
  if (incoming <= 0) {
    return {
      blocked: false,
      guardSuccess: false,
      effectiveArmorPct: 0,
      mitigatedDmg: 0,
      shieldAbsorbed: 0,
      hpDmg: 0,
      remainingShieldHp,
    };
  }

  let effectiveArmorPct = 0;
  let blocked = false;
  let mitigatedDmg = Math.max(1, Math.round(incoming));

  if (reactorActive) {
    const pierceMult = 1 - Math.max(0, Math.min(0.85, Number(armorPierce) || 0));
    const clampedArmor = Math.max(0, Math.min(FORTRESS_DEFENSE_RULES.maxArmorPct, Number(armorPct) || 0));
    effectiveArmorPct = clampedArmor * pierceMult;
    const clampedBlock = Math.max(0, Math.min(FORTRESS_DEFENSE_RULES.maxBlockChance, Number(blockChance) || 0));
    blocked = clampedBlock > 0 && roll < clampedBlock;
    const extraReduce = Math.max(0, Math.min(0.75, Number(blockExtraReduce) || 0));

    const minDmg = Math.max(1, Math.round(incoming * FORTRESS_DEFENSE_RULES.minDamageRatio));
    const afterArmor = incoming * (1 - effectiveArmorPct);
    const afterBlock = blocked ? afterArmor * (1 - extraReduce) : afterArmor;
    mitigatedDmg = Math.max(minDmg, Math.round(afterBlock));
  }

  let shieldAbsorbed = 0;
  let hpDmg = mitigatedDmg;
  if (remainingShieldHp > 0) {
    const absorbRatio = blocked
      ? FORTRESS_DEFENSE_RULES.shieldAbsorbOnBlock
      : FORTRESS_DEFENSE_RULES.shieldAbsorbOnNormal;
    const maxAbsorb = Math.min(Math.max(0, mitigatedDmg - 1), Math.floor(mitigatedDmg * absorbRatio));
    shieldAbsorbed = Math.min(remainingShieldHp, maxAbsorb);
    remainingShieldHp -= shieldAbsorbed;
    hpDmg = Math.max(1, mitigatedDmg - shieldAbsorbed);
  }

  return {
    blocked,
    guardSuccess: blocked,
    effectiveArmorPct,
    mitigatedDmg,
    shieldAbsorbed,
    hpDmg,
    remainingShieldHp,
  };
}
