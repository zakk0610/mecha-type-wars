import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  initHoverTooltips,
  hideHoverTooltip,
  resolveTooltipText,
} from '../../src/ui/hoverTooltip.js';

test('hoverTooltip helpers are headless-safe and resolve text with proper priority', () => {
  assert.doesNotThrow(() => initHoverTooltips());
  assert.doesNotThrow(() => hideHoverTooltip());

  assert.equal(resolveTooltipText(null), '');
  assert.equal(
    resolveTooltipText({
      getAttribute: (k) => (k === 'data-tip' ? '  主要提示  ' : k === 'title' ? '次要提示' : null),
      dataset: { nativeTitle: '保留提示' },
    }),
    '主要提示'
  );
  assert.equal(
    resolveTooltipText({
      getAttribute: (k) => (k === 'title' ? '按鈕說明' : null),
      dataset: { nativeTitle: '保留提示' },
    }),
    '按鈕說明'
  );
  assert.equal(
    resolveTooltipText({
      getAttribute: () => null,
      dataset: { nativeTitle: '已暫存的提示' },
    }),
    '已暫存的提示'
  );
});

test('Classic lobby renders dedicated sortie mode tabs, collapsible zone drawer, and topbar cannon cutin toggle', () => {
  const src = fs.readFileSync(path.resolve('src/main.js'), 'utf8');

  assert.ok(src.includes('initHoverTooltips()'), 'src/main.js must initialize global hover tooltips');
  assert.ok(src.includes('hideHoverTooltip()'), 'src/main.js must hide lingering hover tooltips on render/startBattle');

  const topbarSlice = src.slice(src.indexOf('<header class="topbar">'), src.indexOf('</header>'));
  assert.ok(
    topbarSlice.includes('id="btn-cannon-cutin"'),
    'Classic topbar must host #btn-cannon-cutin next to audio buttons'
  );

  const stagesStart = src.indexOf('function renderStagesTab');
  const stagesEnd = src.indexOf('if (isConquestTab && conquestUnlocked)', stagesStart);
  const stagesSlice = src.slice(stagesStart, stagesEnd);

  assert.ok(stagesSlice.includes('class="sortie-mode-tabs'), 'renderStagesTab must render dedicated .sortie-mode-tabs row');
  for (const mode of ['normal', 'conquest', 'training', 'demon']) {
    assert.ok(
      stagesSlice.includes(`data-stage-mode="${mode}"`),
      `renderStagesTab must include ${mode} tab in .sortie-mode-tabs`
    );
  }
  assert.ok(stagesSlice.includes('id="btn-toggle-zone-drawer"'), 'renderStagesTab must include zone drawer toggle');
  assert.ok(stagesSlice.includes('id="sortie-zone-drawer"'), 'renderStagesTab must include collapsible zone drawer');
  assert.equal(stagesSlice.includes('class="zone-bar"'), false, 'old standalone .zone-bar must be replaced');
  assert.equal(stagesSlice.includes('id="btn-cannon-cutin"'), false, '#btn-cannon-cutin must not remain inside renderStagesTab');
});

test('PvZ lobby places cannon cutin toggle in topbar and initializes hover tooltips', () => {
  const src = fs.readFileSync(path.resolve('src/pvz/mainPvz.js'), 'utf8');
  assert.ok(src.includes('initHoverTooltips()'), 'src/pvz/mainPvz.js must initialize global hover tooltips');

  const topbarSlice = src.slice(src.indexOf('<header class="topbar">'), src.indexOf('</header>'));
  assert.ok(
    topbarSlice.includes('id="btn-cannon-cutin"'),
    'PvZ topbar must host #btn-cannon-cutin next to audio buttons'
  );

  const stagesStart = src.indexOf('function renderStagesTab');
  const stagesEnd = src.indexOf('<div class="stage-grid">', stagesStart);
  const stagesSlice = src.slice(stagesStart, stagesEnd);
  assert.equal(
    stagesSlice.includes('id="btn-cannon-cutin"'),
    false,
    'PvZ renderStagesTab must not duplicate #btn-cannon-cutin'
  );
});

test('style.css defines sortie mode tabs, compact config bar, and floating tooltip without forbidden CSS rules', () => {
  const css = fs.readFileSync(path.resolve('src/style.css'), 'utf8');
  const sectionStart = css.indexOf('Sortie Mode Tabs, Compact Config Bar & Floating Hover Tooltip');
  assert.ok(sectionStart >= 0, 'src/style.css must include Sortie layout & tooltip CSS section');
  const section = css.slice(sectionStart);

  for (const cls of ['.sortie-mode-tabs', '.sortie-mode-btn', '.sortie-config-bar', '.ui-hover-tooltip']) {
    assert.ok(section.includes(cls), `new CSS section must define ${cls}`);
  }
  assert.equal(/backdrop-filter\s*:/i.test(section), false, 'new CSS section must not use backdrop-filter');
  assert.equal(/font-weight\s*:\s*800\b/.test(section), false, 'new CSS section must not use unloaded font-weight 800');
  assert.equal(/filter\s*:\s*saturate\(/i.test(section), false, 'new CSS section must not saturate text containers');
});
