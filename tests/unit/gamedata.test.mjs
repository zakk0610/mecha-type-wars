import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MECHA_UNITS,
  MECHA_COMBINERS,
  BASE_TURRETS,
  TURRET_UPGRADE_COSTS,
  ENEMY_TYPES,
  STAGES,
  ENEMY_CANNONS,
  getEnemyCannonDef,
  PILOT_STATS,
  TALENT_TREES,
  TALENT_TIER_REQ,
  TALENT_POINT_CAP,
  PARAGON_UNLOCK_LEVEL,
  PARAGON_TRACKS,
  KEYSTONE_RUNES,
  BUILD_PRESETS,
  DEMON_AFFIXES,
  DEMON_STAGES,
  ACHIEVEMENTS,
} from '../../src/data/gameData.js';

import {
  MECHA_UNITS as PVZ_MECHA_UNITS,
  ENEMY_TYPES as PVZ_ENEMY_TYPES,
} from '../../src/pvz/gameDataPvz.js';

test('all mecha units have 3 evolution tiers with perks, signature skills, positive stats, and larger scale for stronger tiers', () => {
  assert.equal(MECHA_UNITS.length, 7);
  for (const u of MECHA_UNITS) {
    assert.equal(u.evolutions.length, 3, `Unit ${u.id} must have 3 evolution stages`);
    for (const ev of u.evolutions) {
      assert.ok(ev.title && ev.perk, `Unit ${u.id} evolution lv ${ev.lv} must define title and perk`);
    }
    assert.ok(u.signatureName && u.signatureDesc, `Unit ${u.id} must define signature skill`);
    assert.ok(u.cost > 0 && u.baseHp > 0 && u.baseAtk > 0);
    assert.equal(u.unlockStage, undefined, `Unit ${u.id} must not unlock by stage clear`);
    if (u.id === 'shield' || u.id === 'beam') {
      assert.equal(u.unlockGold, 0, `Starter unit ${u.id} must be free`);
    } else {
      assert.ok(u.unlockGold > 0, `Non-starter unit ${u.id} must require gold purchase`);
    }
  }
  for (const pvzUnit of PVZ_MECHA_UNITS) {
    assert.equal(pvzUnit.unlockStage, undefined, `PvZ unit ${pvzUnit.id} must not unlock by stage clear`);
    if (pvzUnit.id === 'shield' || pvzUnit.id === 'beam') {
      assert.equal(pvzUnit.unlockGold, 0, `PvZ starter unit ${pvzUnit.id} must be free`);
    } else {
      assert.ok(pvzUnit.unlockGold > 0, `PvZ non-starter unit ${pvzUnit.id} must require gold purchase`);
    }
  }
  const funnel = MECHA_UNITS.find((u) => u.id === 'funnel');
  const falcon = MECHA_UNITS.find((u) => u.id === 'falcon');
  assert.equal(funnel.flying, true, 'Funnel mecha must be a true flying unit');
  assert.equal(falcon.flying, true, 'Sonic Falcon mecha must be a true flying unit');
  assert.equal(falcon.antiAir, true, 'Sonic Falcon must target aerial enemies');
  assert.equal(ENEMY_TYPES.bat.flying, true, 'Crimson Bat must be a flying enemy');

  for (const [label, roster] of [['classic', MECHA_UNITS], ['pvz', PVZ_MECHA_UNITS]]) {
    const sortedByCost = [...roster].sort((a, b) => a.cost - b.cost);
    for (let i = 1; i < sortedByCost.length; i++) {
      assert.ok(
        sortedByCost[i].scale > sortedByCost[i - 1].scale,
        `${label}: ${sortedByCost[i].id} (cost ${sortedByCost[i].cost}, scale ${sortedByCost[i].scale}) must be larger than ${sortedByCost[i - 1].id} (scale ${sortedByCost[i - 1].scale})`
      );
    }
  }
  const classicColors = new Set(MECHA_UNITS.map((u) => u.color.toLowerCase()));
  assert.equal(classicColors.size, MECHA_UNITS.length, 'Every mecha unit must have a unique primary color hex');
  const allPaletteHexes = new Set(
    MECHA_UNITS.flatMap((u) => [u.color.toLowerCase(), u.accent.toLowerCase()])
  );
  assert.equal(
    allPaletteHexes.size,
    MECHA_UNITS.length * 2,
    'All 14 mecha color + accent hex codes across the 7 classic units must be 100% unique'
  );

  const classicEnemies = Object.values(ENEMY_TYPES);
  assert.equal(classicEnemies.length, 34, 'Classic roster must define 7 mechanical beasts + 11 Japanese yokai + 1 combiner boss + 8 Word Arena enemies + 7 Cosmic enemies (34 total)');
  const all82RosterHexes = new Set([
    ...MECHA_UNITS.flatMap((u) => [u.color.toLowerCase(), u.accent.toLowerCase()]),
    ...classicEnemies.flatMap((e) => [e.color.toLowerCase(), e.accent.toLowerCase()]),
  ]);
  assert.equal(
    all82RosterHexes.size,
    82,
    'All 82 color + accent hex codes across classic MECHA_UNITS (7x2) and ENEMY_TYPES (34x2) must be 100% unique'
  );
  assert.equal(MECHA_COMBINERS.length, 9, 'Classic roster must define 9 form-locked tri-class dual-mecha combiners (3+3+3)');
  const all100RosterHexes = new Set([
    ...all82RosterHexes,
    ...MECHA_COMBINERS.flatMap((c) => [c.color.toLowerCase(), c.accent.toLowerCase()]),
  ]);
  assert.equal(
    all100RosterHexes.size,
    100,
    'All 100 color + accent hex codes across MECHA_UNITS (7x2), ENEMY_TYPES (34x2), and MECHA_COMBINERS (9x2) must be 100% unique'
  );
  const classCounts = { human_human: 0, beast_beast: 0, beast_human: 0 };
  const beastRosterCovered = new Set();
  const maxSingleUnitScale = Math.max(...MECHA_UNITS.map((u) => u.scale));
  for (const c of MECHA_COMBINERS) {
    assert.ok(
      c.scale > maxSingleUnitScale,
      `Combiner ${c.id} (scale ${c.scale}) must be visually larger than every single mecha unit (max ${maxSingleUnitScale})`
    );
    assert.ok(classCounts[c.fusionClass] !== undefined, `Unknown fusionClass ${c.fusionClass} on ${c.id}`);
    classCounts[c.fusionClass] += 1;
    assert.equal(c.members.length, 2, `${c.id} must have 2 members`);
    const forms = c.members.map((m) => m.form);
    if (c.resultForm === 'humanoid') {
      assert.equal(c.fusionClass, 'human_human', `Humanoid combiner ${c.id} must belong to human_human`);
      assert.ok(
        forms.every((f) => f === 'humanoid'),
        `Humanoid combiner ${c.id} MUST strictly require humanoid + humanoid parents`
      );
    } else if (c.fusionClass === 'beast_beast') {
      assert.equal(c.resultForm, 'beast');
      assert.ok(forms.every((f) => f === 'beast'), `${c.id} must require beast + beast parents`);
      c.members.forEach((m) => beastRosterCovered.add(m.id));
    } else if (c.fusionClass === 'beast_human') {
      assert.equal(c.resultForm, 'hybrid');
      assert.deepEqual([...forms].sort(), ['beast', 'humanoid'], `${c.id} must combine 1 beast + 1 humanoid`);
    }
  }
  assert.deepEqual(classCounts, { human_human: 3, beast_beast: 3, beast_human: 3 });
  assert.deepEqual(
    [...beastRosterCovered].sort(),
    ['beam', 'falcon', 'funnel', 'missile', 'shield'],
    'Beast+Beast combiners must cover all 5 beast-capable mechas'
  );

  const sharedEnemyIds = [
    'cube', 'runner', 'tank', 'ufo', 'artillery', 'boss',
    'kappa', 'karakasa', 'chochin', 'kamaitachi', 'wanyudo',
    'yukionna', 'raijin', 'kitsune', 'oni', 'gashadokuro', 'yokai_gattai',
  ];
  assert.equal(
    Object.keys(PVZ_ENEMY_TYPES).length,
    sharedEnemyIds.length,
    'PvZ roster must define all 17 shared enemies (6 beasts + 10 yokai + 1 combiner)'
  );
  for (const id of sharedEnemyIds) {
    const classicEnemy = ENEMY_TYPES[id];
    const pvzEnemy = PVZ_ENEMY_TYPES[id];
    assert.ok(classicEnemy && pvzEnemy, `Both classic and PvZ rosters must define enemy ${id}`);
    assert.equal(pvzEnemy.color, classicEnemy.color, `Primary color for enemy ${id} must stay synced between classic and PvZ`);
    assert.equal(pvzEnemy.accent, classicEnemy.accent, `Accent color for enemy ${id} must stay synced between classic and PvZ`);
  }

  for (const pvzUnit of PVZ_MECHA_UNITS) {
    const classicUnit = MECHA_UNITS.find((u) => u.id === pvzUnit.id);
    assert.ok(classicUnit, `Classic roster must contain shared mecha ${pvzUnit.id}`);
    assert.deepEqual(
      pvzUnit.evolutions.map(({ lv, title }) => ({ lv, title })),
      classicUnit.evolutions.map(({ lv, title }) => ({ lv, title })),
      `Evolution titles for ${classicUnit.id} must stay synced between classic and multi-lane`
    );
    assert.equal(pvzUnit.color, classicUnit.color, `Primary color for ${classicUnit.id} must stay synced between classic and multi-lane`);
    assert.equal(pvzUnit.accent, classicUnit.accent, `Accent color for ${classicUnit.id} must stay synced between classic and multi-lane`);
  }
});

test('all stages reference valid enemy types, boss types, and monotonic scaling', () => {
  assert.ok(STAGES.length >= 5);
  let prevHp = 0;
  let prevScale = 0;
  for (const st of STAGES) {
    assert.ok(st.enemyBaseHp > prevHp, `Stage ${st.id} enemyBaseHp must increase monotonically`);
    assert.ok((st.enemyStatScale || 0) >= prevScale, `Stage ${st.id} enemyStatScale must not decrease`);
    prevHp = st.enemyBaseHp;
    prevScale = st.enemyStatScale || 0;
    for (const w of st.waves) {
      assert.ok(ENEMY_TYPES[w.type], `Unknown enemy type ${w.type} in stage ${st.id}`);
    }
    if (st.bossType) {
      assert.ok(ENEMY_TYPES[st.bossType], `Unknown boss type ${st.bossType} in stage ${st.id}`);
    }
  }
  const stageCannonIds = STAGES.map((st) => getEnemyCannonDef(st, false, false).id);
  assert.equal(new Set(stageCannonIds).size, STAGES.length, 'Every normal stage (1-9) must map to its own distinct enemy fortress cannon');
  for (const c of Object.values(ENEMY_CANNONS)) {
    assert.ok(c.name && c.title && c.desc && c.icon && c.effectKind && c.cutinKey, `Enemy cannon ${c.id} missing required metadata`);
  }
});

test('base turrets, Diablo milestone stats, 3x4-tier talent trees, runes, paragon, and presets are well-formed', () => {
  assert.equal(BASE_TURRETS.length, 4);
  assert.equal(TURRET_UPGRADE_COSTS.length, 9, 'TURRET_UPGRADE_COSTS must cover Lv.1->10');
  for (let i = 1; i < TURRET_UPGRADE_COSTS.length; i++) {
    assert.ok(TURRET_UPGRADE_COSTS[i] > TURRET_UPGRADE_COSTS[i - 1], 'Turret upgrade cost must strictly increase');
  }
  for (const t of BASE_TURRETS) {
    assert.equal(t.unlockStage, undefined, `turret ${t.id} must be gold-only purchase (no free stage unlock)`);
    assert.ok(t.unlockGold > 0, `turret ${t.id} must define positive unlockGold`);
    assert.equal(t.evolutions?.length, 3, `Turret ${t.id} must define 1/5/10 evolutions`);
  }
  const burnTurret = BASE_TURRETS.find((t) => t.id === 'burn');
  assert.ok(burnTurret, 'BASE_TURRETS must include burn turret (烈焰砲)');
  assert.equal(PILOT_STATS.length, 4);
  for (const st of PILOT_STATS) {
    assert.equal(st.milestones.length, 3, `Stat ${st.id} must define 5-pt, 10-pt, and 20-pt milestones`);
  }
  assert.equal(TALENT_POINT_CAP, 30);
  assert.equal(PARAGON_UNLOCK_LEVEL, 31);
  assert.equal(PARAGON_TRACKS.length, 4);
  assert.equal(TALENT_TREES.length, 3);
  assert.deepEqual(TALENT_TIER_REQ, { 1: 0, 2: 3, 3: 6, 4: 9 });
  for (const branch of TALENT_TREES) {
    assert.equal(branch.nodes.length, 7, `Branch ${branch.branch} must have 7 Diablo nodes across 4 tiers`);
    const keystones = branch.nodes.filter((n) => n.isKeystone);
    assert.equal(keystones.length, 1, `Branch ${branch.branch} must have exactly 1 Tier 4 Keystone`);
    assert.equal(keystones[0].tier, 4);
    assert.equal(keystones[0].maxRank, 1);
    assert.equal(KEYSTONE_RUNES[keystones[0].id]?.length, 2, `Keystone ${keystones[0].id} must define 2 selectable runes`);
  }
  assert.equal(BUILD_PRESETS.length, 3);
  const ironwallTree = TALENT_TREES.find((t) => t.branch === 'ironwall');
  const ironwallPreset = BUILD_PRESETS.find((p) => p.id === 'ironwall');
  assert.equal(ironwallTree?.name, '🛡️ 鐵壁大軍');
  assert.equal(ironwallTree?.name, ironwallPreset?.name, 'ironwall branch and preset names should stay aligned');
  const ironwallKeystone = ironwallTree?.nodes.find((n) => n.id === 'b4');
  assert.equal(ironwallKeystone?.name, '🛡️ 泰坦鐵壁');
  assert.ok(ironwallKeystone?.desc.includes('所有機甲'), 'b4 keystone copy must state it boosts all mechas');
});

test('Demon-King endgame stages and 16 achievements are well-formed with monotonic scaling and valid affixes', () => {
  assert.equal(DEMON_STAGES.length, 6);
  const validAffixes = new Set(Object.keys(DEMON_AFFIXES));
  assert.ok(validAffixes.has('flame') && validAffixes.has('shield') && validAffixes.has('shock'));

  let prevHp = 0;
  let prevScale = 0;
  for (let i = 0; i < DEMON_STAGES.length; i++) {
    const st = DEMON_STAGES[i];
    assert.equal(st.isDemon, true);
    assert.equal(st.demonStageNum, i + 1);
    assert.ok(st.theme.startsWith('demon_'));
    assert.ok(st.enemyBaseHp > prevHp, `Demon stage ${st.demonStageNum} enemyBaseHp must increase monotonically`);
    assert.ok(st.enemyStatScale > prevScale, `Demon stage ${st.demonStageNum} enemyStatScale must increase monotonically`);
    assert.ok(st.bossDamageCapRatio > 0 && st.bossDamageCapRatio <= 0.1);
    prevHp = st.enemyBaseHp;
    prevScale = st.enemyStatScale;
    for (const af of st.affixPool) {
      assert.ok(validAffixes.has(af), `Unknown demon affix ${af}`);
    }
    for (const w of st.waves) {
      assert.ok(ENEMY_TYPES[w.type], `Unknown enemy type ${w.type} in demon stage ${st.demonStageNum}`);
    }
    assert.ok(ENEMY_TYPES[st.bossType], `Unknown boss type ${st.bossType} in demon stage ${st.demonStageNum}`);
  }

  assert.equal(ACHIEVEMENTS.length, 48);
  const ids = new Set();
  const badges = new Set();
  for (const a of ACHIEVEMENTS) {
    assert.ok(a.id && !ids.has(a.id), `Duplicate or missing achievement id ${a.id}`);
    ids.add(a.id);
    assert.ok(a.name && a.desc && a.icon && a.category);
    assert.ok(a.rewardGold > 0);
    if (a.titleBadge) {
      assert.equal(badges.has(a.titleBadge), false, `Duplicate titleBadge ${a.titleBadge} on ${a.id}`);
      badges.add(a.titleBadge);
    }
  }
});

