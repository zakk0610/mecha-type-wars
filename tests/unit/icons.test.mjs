import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ICON_NAMES,
  EMOJI_TO_ICON_NAME,
  uiIcon,
  uiStars,
  splitLeadingIcon,
} from '../../src/ui/icons.js';
import {
  BASE_TURRETS,
  PILOT_STATS,
  TALENT_TREES,
  BUILD_PRESETS,
  ACHIEVEMENTS,
  DEMON_AFFIXES,
} from '../../src/data/gameData.js';

import {
  BASE_TURRETS as PVZ_TURRETS,
  PILOT_STATS as PVZ_STATS,
  TALENT_TREES as PVZ_TALENTS,
} from '../../src/pvz/gameDataPvz.js';

test('every custom UI SVG icon renders valid static cel-shaded markup without GPU-blocking filters or <g> animations', () => {
  assert.ok(ICON_NAMES.length >= 42, 'Expected rich custom icon set covering both Classic and Guard Mode UI roles');
  for (const name of ICON_NAMES) {
    const svg = uiIcon(name, { size: 20 });
    assert.ok(svg.startsWith('<svg '), `Icon ${name} must return an <svg> element`);
    assert.ok(svg.includes('viewBox="0 0 24 24"'), `Icon ${name} must use canonical 24x24 viewBox`);
    assert.ok(svg.endsWith('</svg>'), `Icon ${name} must close </svg>`);
    assert.equal(svg.includes('<filter'), false, `Icon ${name} must not embed SVG <filter>`);
    assert.equal(svg.includes('<animate'), false, `Icon ${name} must not embed SMIL <animate>`);
  }
});

test('all Classic and Guard Mode gameData icons, title badges, talent trees, presets, and affixes map to dedicated SVG icons', () => {
  for (const t of [...BASE_TURRETS, ...PVZ_TURRETS]) {
    assert.ok(EMOJI_TO_ICON_NAME[t.icon], `Turret ${t.id} icon ${t.icon} must map to an SVG icon`);
  }
  for (const st of [...PILOT_STATS, ...PVZ_STATS]) {
    assert.ok(EMOJI_TO_ICON_NAME[st.icon], `Pilot stat ${st.id} icon ${st.icon} must map to an SVG icon`);
  }
  for (const a of ACHIEVEMENTS) {
    assert.ok(EMOJI_TO_ICON_NAME[a.icon], `Achievement ${a.id} icon ${a.icon} must map to an SVG icon`);
    if (a.titleBadge) {
      assert.ok(EMOJI_TO_ICON_NAME[a.titleBadge], `Title badge ${a.titleBadge} must map to an SVG icon`);
    }
  }
  for (const af of Object.values(DEMON_AFFIXES)) {
    assert.ok(EMOJI_TO_ICON_NAME[af.icon], `Demon affix ${af.id} icon ${af.icon} must map to an SVG icon`);
  }
  for (const p of BUILD_PRESETS) {
    const parsed = splitLeadingIcon(p.name);
    assert.ok(parsed.iconKey, `Build preset ${p.id} (${p.name}) must have a mapped leading icon`);
    assert.ok(parsed.text.length > 0);
  }
  for (const tree of [...TALENT_TREES, ...PVZ_TALENTS]) {
    const parsed = splitLeadingIcon(tree.name);
    assert.ok(parsed.iconKey, `Talent tree ${tree.branch} (${tree.name}) must have a mapped leading icon`);
    const keystone = tree.nodes.find((n) => n.isKeystone);
    if (keystone) {
      const parsedKeystone = splitLeadingIcon(keystone.name);
      assert.ok(parsedKeystone.iconKey, `Keystone ${keystone.id} (${keystone.name}) must have a mapped leading icon`);
    }
  }
  for (const pvzEmoji of ['🌊', '🔧', '🛞']) {
    assert.ok(EMOJI_TO_ICON_NAME[pvzEmoji], `Guard Mode icon ${pvzEmoji} must map to an SVG icon`);
  }
});

test('uiStars renders exact counts of filled and empty cel-shaded SVG stars', () => {
  const twoOfThree = uiStars(2, 3, 16);
  assert.equal((twoOfThree.match(/ui-star-on/g) || []).length, 2);
  assert.equal((twoOfThree.match(/ui-star-off/g) || []).length, 1);

  const threeDiff = uiStars(3, 3, 15);
  assert.equal((threeDiff.match(/ui-star-on/g) || []).length, 3);
  assert.equal((threeDiff.match(/ui-star-off/g) || []).length, 0);
});

test('4 conquest region icons map to distinct dedicated SVG icons', () => {
  const regionPairs = [
    ['🌿', 'meadow'],
    ['⚓', 'anchor'],
    ['🏮', 'torii'],
    ['🌋', 'volcano'],
  ];
  const mapped = new Set();
  for (const [emoji, expectedKey] of regionPairs) {
    assert.equal(EMOJI_TO_ICON_NAME[emoji], expectedKey, `${emoji} must map to dedicated icon ${expectedKey}`);
    assert.ok(ICON_NAMES.includes(expectedKey), `ICON_NAMES must include ${expectedKey}`);
    mapped.add(expectedKey);
  }
  assert.equal(mapped.size, 4);
});
