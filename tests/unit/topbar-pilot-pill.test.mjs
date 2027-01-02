import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { expForNextLevel } from '../../src/engine/saveCodec.js';
import { refreshHoverTooltipIfActive } from '../../src/ui/hoverTooltip.js';
import {
  buildTopbarPilotTooltip,
  renderTopbarPilotPillHtml,
  updateTopbarPilotCloudStatus,
} from '../../src/ui/sharedSaveTab.js';

test('buildTopbarPilotTooltip formats logged-out and logged-in multi-line tooltips', () => {
  const save = { level: 3, exp: 10 };
  const remaining = expForNextLevel(3) - 10;

  // Logged out or cloud unavailable -> only next-level progress
  assert.equal(
    buildTopbarPilotTooltip({ save, session: null, cloudAvailable: true }),
    `再 ${remaining} 點升到 4 級`
  );
  assert.equal(
    buildTopbarPilotTooltip({
      save,
      session: { handle: '小宇77', lastSyncedAt: { classic: '2027-01-02T06:30:00.000Z' } },
      status: 'synced',
      mode: 'classic',
      cloudAvailable: false,
    }),
    `再 ${remaining} 點升到 4 級`
  );

  // Logged in synced with timestamp
  const syncedTip = buildTopbarPilotTooltip({
    save,
    session: {
      handle: '小宇77',
      sharedDevice: false,
      lastSyncedAt: { classic: '2027-01-02T06:30:00.000Z' },
    },
    status: 'synced',
    mode: 'classic',
    cloudAvailable: true,
  });
  const syncedLines = syncedTip.split('\n');
  assert.equal(syncedLines.length, 2);
  assert.match(syncedLines[0], /^小宇77・已同步（\d{2}\/\d{2} \d{2}:\d{2}）$/);
  assert.equal(syncedLines[1], `再 ${remaining} 點升到 4 級`);
  assert.equal(syncedTip.includes('點擊'), false);
  assert.equal(syncedTip.includes('管理存檔'), false);

  // Logged in syncing without timestamp -> omit parentheses
  const syncingTip = buildTopbarPilotTooltip({
    save,
    session: { handle: '星翼', sharedDevice: false, lastSyncedAt: {} },
    status: 'syncing',
    mode: 'pvz',
    cloudAvailable: true,
  });
  assert.equal(syncingTip, `星翼・同步中…\n再 ${remaining} 點升到 4 級`);

  // Shared device adds third line
  const sharedTip = buildTopbarPilotTooltip({
    save,
    session: { handle: '小宇77', sharedDevice: true, lastSyncedAt: {} },
    status: 'pending',
    mode: 'classic',
    cloudAvailable: true,
  });
  assert.equal(
    sharedTip,
    `小宇77・待同步\n再 ${remaining} 點升到 4 級\n共用電腦（關分頁登出）`
  );
});

test('renderTopbarPilotPillHtml keeps non-clickable span and escapes handle safely', () => {
  const save = { level: 12, exp: 5 };

  const loggedOutHtml = renderTopbarPilotPillHtml({
    save,
    badgeIcon: 'pilot',
    mode: 'classic',
    cloudAvailable: true,
    session: null,
  });
  assert.ok(loggedOutHtml.startsWith('<span '));
  assert.ok(loggedOutHtml.endsWith('</span>'));
  assert.equal(loggedOutHtml.includes('<button'), false);
  assert.equal(loggedOutHtml.includes('has-cloud-handle'), false);
  assert.equal(loggedOutHtml.includes('pilot-sync-dot'), false);
  assert.ok(loggedOutHtml.includes('id="topbar-pilot-pill"'));
  assert.ok(loggedOutHtml.includes('12 級'));

  const loggedInHtml = renderTopbarPilotPillHtml({
    save,
    badgeIcon: 'pilot',
    mode: 'pvz',
    cloudStatus: 'synced',
    cloudAvailable: true,
    session: {
      handle: 'A<b>&"1',
      sharedDevice: true,
      lastSyncedAt: { pvz: '2027-01-02T06:30:00.000Z' },
    },
  });
  assert.ok(loggedInHtml.startsWith('<span '));
  assert.equal(loggedInHtml.includes('<button'), false);
  assert.ok(loggedInHtml.includes('has-cloud-handle'));
  assert.ok(loggedInHtml.includes('pilot-sync-dot is-synced'));
  assert.ok(loggedInHtml.includes('A&lt;b&gt;&amp;&quot;1'));
  assert.ok(loggedInHtml.includes('pilot-lv-sep'));
  assert.ok(loggedInHtml.includes('12 級'));
  assert.ok(loggedInHtml.includes('&#10;'));
  assert.equal(loggedInHtml.includes('點擊'), false);
});

test('topbar status updater and tooltip refresher are headless-safe', () => {
  assert.doesNotThrow(() => updateTopbarPilotCloudStatus({ status: 'syncing', save: { level: 1, exp: 0 }, mode: 'classic' }));
  assert.doesNotThrow(() => refreshHoverTooltipIfActive(null));
});

test('Classic, PvZ, and style.css wire topbar pilot pill, live status sync, and multi-line tooltip styles', () => {
  for (const rel of ['src/main.js', 'src/pvz/mainPvz.js']) {
    const src = fs.readFileSync(path.resolve(rel), 'utf8');
    assert.ok(src.includes('renderTopbarPilotPillHtml('), `${rel} must render topbar pilot pill`);
    assert.ok(src.includes('updateTopbarPilotCloudStatus('), `${rel} must update topbar pilot cloud status`);
  }
  const classicSrc = fs.readFileSync(path.resolve('src/main.js'), 'utf8');
  assert.ok(
    classicSrc.includes('cloudAvailable: DEV_MODE ? false : undefined'),
    'src/main.js must hide cloud handle in topbar during DEV_MODE'
  );

  const css = fs.readFileSync(path.resolve('src/style.css'), 'utf8');
  assert.ok(css.includes('white-space: pre-line;'), 'style.css must enable multi-line tooltip rendering');
  assert.ok(css.includes('.pilot-sync-dot'), 'style.css must define .pilot-sync-dot');
  assert.ok(css.includes('.pilot-handle-text'), 'style.css must define .pilot-handle-text');
});
