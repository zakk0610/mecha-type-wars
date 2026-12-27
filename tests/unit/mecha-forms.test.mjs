import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { MECHA_UNITS, STAGES } from '../../src/data/gameData.js';
import { MECHA_UNITS as PVZ_MECHA_UNITS } from '../../src/pvz/gameDataPvz.js';
import {
  FORM_UNLOCK_LEVEL,
  MECHA_FORM_SPECS,
  getActiveMechaForm,
  canSwitchMechaForm,
  getStarTotal,
  getStarRows,
  resolveEffectiveMechaStats,
} from '../../src/engine/mechaForms.js';
import { resolveMechaDefenseDamage } from '../../src/engine/defense.js';
import {
  createDefaultSave,
  exportSaveCode,
  importSaveCode,
  toggleUnitForm,
} from '../../src/engine/storage.js';
import {
  createDefaultSave as createPvzDefaultSave,
  toggleUnitForm as togglePvzUnitForm,
} from '../../src/pvz/storagePvz.js';
import { BattleEngine } from '../../src/engine/battle.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

describe('v5.1 Beast Roster Ratio & Equal-Star Form Switching System', () => {
  it('keeps native beast ratio near 25% across Classic (2/7) and PvZ (1/6) rosters', () => {
    const classicNativeBeasts = MECHA_UNITS.filter((u) => u.isNativeBeast);
    assert.equal(classicNativeBeasts.length, 2, 'Classic 7-mecha roster must have exactly 2 native beasts (~28.6%, closest to 1/4)');
    assert.deepEqual(
      classicNativeBeasts.map((u) => u.id).sort(),
      ['falcon', 'missile']
    );

    const pvzNativeBeasts = PVZ_MECHA_UNITS.filter((u) => u.isNativeBeast);
    assert.equal(pvzNativeBeasts.length, 1, 'PvZ 6-mecha roster must have 1 native beast (1/6 <= 25%)');
    assert.equal(pvzNativeBeasts[0].id, 'missile');

    const switchables = MECHA_UNITS.filter((u) => u.track === 'switchable_humanoid');
    assert.deepEqual(
      switchables.map((u) => u.id).sort(),
      ['beam', 'funnel', 'shield']
    );

    const pureHumanoids = MECHA_UNITS.filter((u) => u.track === 'pure_humanoid');
    assert.deepEqual(
      pureHumanoids.map((u) => u.id).sort(),
      ['ace', 'saber']
    );
  });

  it('enforces strict equal 5-axis star total and clear beast tradeoff (HP/ATK up, DEF/BLOCK down to 1★)', () => {
    for (const id of ['shield', 'beam', 'funnel']) {
      const spec = MECHA_FORM_SPECS[id];
      assert.equal(spec.track, 'switchable_humanoid');
      const hStars = spec.forms.humanoid.stars;
      const bStars = spec.forms.beast.stars;

      assert.equal(
        getStarTotal(hStars),
        getStarTotal(bStars),
        `${id}: humanoid (${getStarTotal(hStars)}★) and beast (${getStarTotal(bStars)}★) must have strictly equal star totals`
      );
      assert.ok(bStars.atk > hStars.atk, `${id}: beast ATK stars must exceed humanoid`);
      assert.ok(bStars.hp > hStars.hp, `${id}: beast HP stars must exceed humanoid`);
      assert.ok(bStars.def < hStars.def, `${id}: beast DEF stars must be lower than humanoid`);
      assert.equal(bStars.block, 1, `${id}: beast BLOCK stars must drop to 1★`);
      assert.ok(bStars.block < hStars.block, `${id}: beast BLOCK stars must be lower than humanoid`);

      const rows = getStarRows(id, 'beast');
      assert.equal(rows.find((r) => r.key === 'atk').trend, 'up');
      assert.equal(rows.find((r) => r.key === 'hp').trend, 'up');
      assert.equal(rows.find((r) => r.key === 'def').trend, 'down');
      assert.equal(rows.find((r) => r.key === 'block').trend, 'down');
    }

    for (const id of ['falcon', 'missile']) {
      const spec = MECHA_FORM_SPECS[id];
      assert.equal(spec.isNativeBeast, true);
      assert.equal(spec.forms.beast.stars.block, 1, `${id}: native beast must have 1★ block`);
      assert.ok(spec.forms.beast.stars.atk >= 4 && spec.forms.beast.stars.hp >= 4);
    }
  });

  it('has valid restored v4.6 humanoid WebP sprites on disk for all 3 switchable mechas', () => {
    for (const id of ['shield', 'beam', 'funnel']) {
      const fp = path.join(ROOT, 'src/assets/sprites', `mecha_${id}_humanoid.webp`);
      assert.ok(fs.existsSync(fp), `Missing humanoid sprite: ${fp}`);
      const buf = fs.readFileSync(fp);
      assert.ok(buf.length > 512);
      assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF');
      assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP');
    }
  });

  it('gates form switching at Lv.2 and sanitizes tampered save codes back to humanoid when below Lv.2', () => {
    const save = createDefaultSave();
    assert.equal(canSwitchMechaForm('shield', 1), false);
    assert.equal(toggleUnitForm(save, 'shield'), false, 'Lv.1 switchable mecha must not toggle to beast');
    assert.equal(getActiveMechaForm('shield', save.unitForms, 1), 'humanoid');

    // Tamper save to force beast at Lv.1 -> importSaveCode must sanitize back to humanoid
    save.unitForms.shield = 'beast';
    const importedLv1 = importSaveCode(exportSaveCode(save));
    assert.equal(importedLv1.unitForms.shield, 'humanoid', 'Sanitizer must revert beast form when unit Lv < 2');

    // Upgrade to Lv.2 -> free toggle works and persists across export/import
    importedLv1.unitLevels.shield = FORM_UNLOCK_LEVEL;
    assert.equal(toggleUnitForm(importedLv1, 'shield'), true);
    assert.equal(importedLv1.unitForms.shield, 'beast');
    const importedLv2 = importSaveCode(exportSaveCode(importedLv1));
    assert.equal(importedLv2.unitForms.shield, 'beast');

    // PvZ save helper also enforces Lv.2 gate
    const pvzSave = createPvzDefaultSave();
    assert.equal(togglePvzUnitForm(pvzSave, 'beam'), false);
    pvzSave.unitLevels.beam = FORM_UNLOCK_LEVEL;
    assert.equal(togglePvzUnitForm(pvzSave, 'beam'), true);
    assert.equal(pvzSave.unitForms.beam, 'beast');
  });

  it('converts pilot defense investment into beast offense (anti-friction guardrail) and respects armorPierce', () => {
    const shieldDef = MECHA_UNITS.find((u) => u.id === 'shield');
    const beastNoDef = resolveEffectiveMechaStats(shieldDef, { level: 3, form: 'beast', defMult: 1.0 });
    const beastWithDef = resolveEffectiveMechaStats(shieldDef, { level: 3, form: 'beast', defMult: 1.5 });
    assert.ok(beastWithDef.atk > beastNoDef.atk, 'Pilot defense investment must partially convert to beast ATK');

    // Armor-piercing hit reduces defense mitigation compared to normal hit
    const normalHit = resolveMechaDefenseDamage({ rawDmg: 100, defense: 30, guardChance: 1.0, armorPierce: 0, roll: 0 });
    const pierceHit = resolveMechaDefenseDamage({ rawDmg: 100, defense: 30, guardChance: 1.0, armorPierce: 0.45, roll: 0 });
    assert.ok(pierceHit.hpDmg > normalHit.hpDmg, 'Armor-piercing attacks must deal higher damage against high-DEF humanoids');
  });

  it('wires form-exclusive passives & native beast soul frenzy in Classic BattleEngine', () => {
    const save = createDefaultSave();
    save.unlockedUnits = ['shield', 'beam', 'missile', 'ace'];
    save.deck = ['shield', 'beam', 'missile', 'ace'];
    save.unitLevels.shield = 3;
    save.unitLevels.beam = 3;
    save.unitLevels.missile = 3;
    save.unitLevels.ace = 3;
    save.unitForms.shield = 'beast';
    save.unitForms.beam = 'humanoid';

    const engine = new BattleEngine(STAGES[0], save, null, {
      onHudUpdate() {},
      onBattleEnd() {},
    });
    engine.reactorTimer = 6;

    const shieldCard = engine.cards.find((c) => c.def.id === 'shield');
    const missileCard = engine.cards.find((c) => c.def.id === 'missile');
    const beamCard = engine.cards.find((c) => c.def.id === 'beam');
    assert.equal(shieldCard.form, 'beast');
    assert.equal(beamCard.form, 'humanoid');
    assert.equal(missileCard.form, 'beast');

    // Shield Beast: failed guard builds Scar Retaliation stacks (no starting shield barrier)
    const shieldBeast = engine.spawnAlly(shieldCard);
    assert.equal(shieldBeast.shieldHp, 0, 'Beast shield form drops inherent energy barrier');
    assert.equal(shieldBeast.passiveId, 'scar_retaliation');
    engine.damageAlly(shieldBeast, 20, null, 0.99); // roll 0.99 -> guard fail
    assert.equal(shieldBeast.scarStacks, 1);

    // Beam Humanoid: successful guard triggers Precision Counter CD reduction
    const beamHum = engine.spawnAlly(beamCard);
    beamHum.attackCd = 1.0;
    engine.damageAlly(beamHum, 20, null, 0.01); // roll 0.01 -> guard success
    assert.ok(beamHum.attackCd < 0.6, 'Precision Counter must shorten attack cooldown on guard success');

    // Native Beast Missile (Lv.3): repeated unguarded hits fill Beast Soul to 100 and trigger frenzy + % heal
    const missileBeast = engine.spawnAlly(missileCard);
    missileBeast.hp = Math.round(missileBeast.maxHp * 0.5);
    for (let i = 0; i < 5; i++) {
      engine.damageAlly(missileBeast, 10, null, 0.99);
    }
    assert.ok(missileBeast.beastFrenzyTimer > 0, 'Native beast must trigger Beast Soul frenzy at 100 charge');
  });
});
