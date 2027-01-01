import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { getStarHelpContent, openStarHelpModal, closeStarHelpModal } from '../../src/ui/starHelpModal.js';

const USER_FACING_FILES = [
  'index.html',
  'pvz.html',
  'src/main.js',
  'src/data/gameData.js',
  'src/data/conquestData.js',
  'src/data/wordBanks.js',
  'src/ui/battleHud.js',
  'src/ui/keyboard.js',
  'src/ui/icons.js',
  'src/ui/infoModal.js',
  'src/ui/mechaPreviewModal.js',
  'src/ui/sharedSaveTab.js',
  'src/ui/cloudConflictModal.js',
  'src/ui/starHelpModal.js',
  'src/ui/conquestMap.js',
  'src/engine/renderer.js',
  'src/engine/cannonCutinRenderer.js',
  'src/engine/mechaForms.js',
  'src/engine/battle.js',
  'src/engine/cloudSave.js',
  'src/engine/conquest.js',
  'src/engine/storage.js',
  'src/engine/audio.js',
  'src/engine/bgmTracks.js',
  'src/pvz/mainPvz.js',
  'src/pvz/gameDataPvz.js',
  'src/pvz/rendererPvz.js',
  'src/pvz/battlePvz.js',
  'src/pvz/storagePvz.js',
];

const FORBIDDEN_PATTERNS = [
  /OVERDRIVE/,
  /引繼/,
  /洗點/,
  /免費重置/,
  /能量錢包/,
  /\bLv\./,
  /\bBOSS\b/,
  /\bEXP\b/,
  /\(6歲\)/,
  /\(7-9歲\)/,
  /\(10-12歲\)/,
  /蛋頭盾牌機/,
  /豆豆光束機/,
  /圓肚飛彈機/,
  /天線寶寶機/,
  /🤖 裝備/,
  /多線試玩/,
  /專克/,
  /遠程/,
  /刷新/,
  /通關/,
  /進化形態/,
  /單個/,
  /失敗時防禦打四折/,
  /經驗 ×0\.5/,
  /最高 ×1\.70/,
  /每多買 1 台/,
  /附帶目標血量百分比/,
  /純人型/,
  /扛線最穩/,
  /挨打沒擋住/,
  /出戰前可免費切換/,
  /另一形態/,
  /形態被動/,
  /兩種星星有什麼不同/,
  /大魔王/,
  /有機會撐住/,
  /前排挨打/,
  /合體成員/,
  /百鬼合體警報/,
  /（非大砲）/,
  /純妖怪/,
  /純百鬼/,
  /人型獸型不限/,
  /鋼鐵要塞/,
  /泰坦堡壘/,
  /找準/,
  /單屏/,
  /一屏/,
  /首屏/,
  /大熊貓/,
  /關卡卡/,
  /難度盲打/,
  /點燃灼燒/,
  /主砲極致強化/,
];

test('user-facing UI copy contains zero forbidden jargon or age-labeled difficulty strings', () => {
  for (const rel of USER_FACING_FILES) {
    const content = fs.readFileSync(path.resolve(rel), 'utf8');
    const nonCommentLines = content
      .split('\n')
      .map((line, idx) => ({ line: line.replace(/\/\/.*$/, ''), num: idx + 1 }))
      .filter(({ line }) => line.trim().length > 0 && !line.trim().startsWith('*'));

    for (const { line, num } of nonCommentLines) {
      for (const re of FORBIDDEN_PATTERNS) {
        assert.equal(
          re.test(line),
          false,
          `Forbidden copy pattern ${re} found in ${rel}:${num} -> ${line.trim()}`
        );
      }
    }
  }
});

test('both Classic and PvZ lobbies use 整備 tab and collapse dense card details behind ? help buttons', () => {
  assert.ok(
    fs.readFileSync(path.resolve('index.html'), 'utf8').includes('鍵盤機甲戰'),
    'index.html must title the game as 鍵盤機甲戰'
  );
  assert.ok(
    fs.readFileSync(path.resolve('pvz.html'), 'utf8').includes('守城模式'),
    'pvz.html must title the multi-lane mode as 守城模式'
  );
  for (const rel of ['src/main.js', 'src/pvz/mainPvz.js']) {
    const content = fs.readFileSync(path.resolve(rel), 'utf8');
    assert.ok(content.includes('鍵盤機甲戰'), `${rel} must title the game as 鍵盤機甲戰`);
    assert.ok(content.includes('守城模式'), `${rel} must label multi-lane mode as 守城模式`);
    assert.ok(
      content.includes('<span>整備</span>'),
      `${rel} must label hangar tab as 整備`
    );
    assert.ok(
      content.includes('天賦・剩餘'),
      `${rel} must unify talent section title as 天賦・剩餘`
    );
    for (const attr of ['data-stat-info', 'data-talent-info', 'data-unit-info', 'data-turret-info', 'data-stage-info']) {
      assert.ok(content.includes(attr), `${rel} must provide ? detail trigger ${attr}`);
    }
    for (const removedCls of ['class="stat-desc"', 'class="talent-node-desc"', 'class="milestone-pill', 'class="evo-perk-pill', 'class="hangar-unit-role"']) {
      assert.equal(content.includes(removedCls), false, `${rel} must not inline dense small text block ${removedCls}`);
    }
  }
});

test('star help modal copy clearly distinguishes difficulty stars and stage stars in classic and pvz modes', () => {
  const classic = getStarHelpContent('classic');
  const pvz = getStarHelpContent('pvz');

  assert.equal(classic.difficulty.items.length, 3);
  assert.equal(classic.stage.items.length, 3);
  assert.ok(classic.stage.items.some((it) => it.desc.includes('60%')));
  assert.ok(classic.stage.items.some((it) => it.desc.includes('75%')));

  assert.equal(pvz.difficulty.items.length, 3);
  assert.equal(pvz.stage.items.length, 3);
  assert.ok(pvz.stage.note.includes('清道輪'));
  assert.ok(pvz.stage.items.every((it) => it.desc.includes('清道輪') || it.desc.includes('出動')));

  // Headless safety in Node environment (no DOM)
  assert.doesNotThrow(() => openStarHelpModal({ mode: 'classic', focus: 'difficulty' }));
  assert.doesNotThrow(() => closeStarHelpModal());

  for (const rel of ['src/main.js', 'src/pvz/mainPvz.js']) {
    const src = fs.readFileSync(path.resolve(rel), 'utf8');
    assert.ok(src.includes('id="btn-star-help"'), `${rel} should render topbar star help button`);
    assert.ok(src.includes('id="btn-typing-help"'), `${rel} should render difficulty help button`);
    assert.ok(src.includes('data-star-help'), `${rel} should allow clicking stage stars for help`);
  }
});

test('both Classic and PvZ lobbies display the feedback email footer', () => {
  for (const rel of ['src/main.js', 'src/pvz/mainPvz.js']) {
    const src = fs.readFileSync(path.resolve(rel), 'utf8');
    assert.ok(src.includes('class="lobby-footer"'), `${rel} must render lobby-footer`);
    assert.ok(src.includes('意見回饋：'), `${rel} must display 意見回饋： label`);
    assert.ok(src.includes('mailto:zakk0610@gmail.com'), `${rel} must include mailto feedback link`);
  }
});

test('both Classic and PvZ lobbies wire the command hangar backdrop without backdrop-filter perf regressions', () => {
  assert.ok(
    fs.existsSync(path.resolve('src/assets/backgrounds/bg_lobby_hangar.webp')),
    'bg_lobby_hangar.webp must exist in src/assets/backgrounds/'
  );
  for (const cssPath of ['src/style.css', 'src/pvz/stylePvz.css']) {
    const css = fs.readFileSync(path.resolve(cssPath), 'utf8');
    assert.equal(
      /backdrop-filter\s*:/i.test(css),
      false,
      `${cssPath} must not use backdrop-filter (tablet GPU perf guardrail)`
    );
  }
  const styleCss = fs.readFileSync(path.resolve('src/style.css'), 'utf8');
  assert.ok(
    styleCss.includes('bg_lobby_hangar.webp'),
    'src/style.css must reference bg_lobby_hangar.webp for lobby backdrop'
  );
  for (const name of ['bg_talent_assault.webp', 'bg_talent_ironwall.webp', 'bg_talent_navigator.webp']) {
    const fp = path.resolve('src/assets/backgrounds', name);
    assert.ok(fs.existsSync(fp), `Missing talent branch background asset: ${name}`);
    assert.ok(fs.statSync(fp).size > 5000, `Talent background asset ${name} appears unexpectedly empty`);
    assert.ok(styleCss.includes(name), `src/style.css must wire ${name} onto talent branch cards`);
  }
  const logoPath = path.resolve('src/assets/brand_logo.webp');
  assert.ok(fs.existsSync(logoPath), 'src/assets/brand_logo.webp must exist');
  assert.ok(fs.statSync(logoPath).size > 2000, 'brand_logo.webp appears unexpectedly empty');
  for (const rel of ['src/main.js', 'src/pvz/mainPvz.js']) {
    const src = fs.readFileSync(path.resolve(rel), 'utf8');
    assert.ok(src.includes('brand_logo.webp'), `${rel} must use brand_logo.webp for title emblem`);
    assert.ok(src.includes("classList.remove('in-battle')"), `${rel} must remove in-battle in lobby`);
    assert.ok(src.includes("classList.add('in-battle')"), `${rel} must add in-battle when starting battle`);
    assert.ok(src.includes('dataset.lobbyTab'), `${rel} must sync body.dataset.lobbyTab for lobby ambient tint`);
  }
});

test('lobby screens define properly encoded mecha tactical SVG cursors scoped outside battle', () => {
  const styleCss = fs.readFileSync(path.resolve('src/style.css'), 'utf8');
  for (const [varName, fallback] of [
    ['--cursor-mecha-default', 'auto'],
    ['--cursor-mecha-pointer', 'pointer'],
    ['--cursor-mecha-disabled', 'not-allowed'],
  ]) {
    const match = styleCss.match(new RegExp(`${varName}:\\s*url\\("([^"]+)"\\)\\s+\\d+\\s+\\d+,\\s*${fallback};`));
    assert.ok(match, `src/style.css must define ${varName} with inline SVG hotspot and ${fallback} fallback`);
    assert.ok(match[1].startsWith('data:image/svg+xml,'), `${varName} must use inline SVG data URI`);
    assert.equal(match[1].includes('#'), false, `${varName} SVG data URI must percent-encode # as %23`);
  }
  assert.ok(
    styleCss.includes('body:not(.in-battle) {\n  cursor: var(--cursor-mecha-default);'),
    'mecha default cursor must be scoped to body:not(.in-battle)'
  );
  assert.ok(
    styleCss.includes('cursor: var(--cursor-mecha-pointer);'),
    'interactive lobby controls must switch to mecha target reticle cursor'
  );
  assert.ok(
    styleCss.includes('cursor: var(--cursor-mecha-disabled) !important;'),
    'disabled/locked lobby controls must use mecha locked cursor'
  );
  assert.ok(
    styleCss.includes("body:not(.in-battle) input[type='text']"),
    'lobby text inputs must keep native text cursor for save code editing'
  );
});

test('all 13 cannon cut-in artworks exist and cannon renderers maintain zero-shadowBlur invariant', () => {
  for (const name of [
    'cutin_default.webp',
    'cutin_assault.webp',
    'cutin_ironwall.webp',
    'cutin_navigator.webp',
    'cutin_enemy_fortress.webp',
    'cutin_enemy_demon.webp',
    'cutin_enemy_meadow.webp',
    'cutin_enemy_canyon.webp',
    'cutin_enemy_skybridge.webp',
    'cutin_enemy_port.webp',
    'cutin_enemy_shrine.webp',
    'cutin_enemy_shura.webp',
    'cutin_enemy_omega.webp',
  ]) {
    const filePath = path.resolve('src/assets/cutins', name);
    assert.ok(fs.existsSync(filePath), `Missing cannon cut-in asset: ${name}`);
    assert.ok(fs.statSync(filePath).size > 5000, `Cut-in asset ${name} appears unexpectedly empty`);
  }
  for (const rel of ['src/engine/cannonCutinRenderer.js', 'src/engine/turretRenderer.js', 'src/engine/vfxRenderer.js']) {
    const src = fs.readFileSync(path.resolve(rel), 'utf8');
    assert.equal(
      /shadowBlur\s*=/.test(src),
      false,
      `${rel} must never assign ctx.shadowBlur (Canvas hot-loop perf invariant)`
    );
  }
});

test('stage info modal hides monster skill list behind a collapsed ? toggle by default', () => {
  const modalSrc = fs.readFileSync(path.resolve('src/ui/infoModal.js'), 'utf8');
  assert.ok(modalSrc.includes('collapsibleSections'), 'infoModal must support collapsibleSections');
  assert.ok(modalSrc.includes('aria-expanded="false"'), 'collapsible section must start collapsed');
  assert.ok(modalSrc.includes('info-collapsible-body" id="info-collapsible-body-${idx}" hidden'), 'collapsible body must be hidden by default');

  for (const rel of ['src/main.js', 'src/pvz/mainPvz.js']) {
    const src = fs.readFileSync(path.resolve(rel), 'utf8');
    assert.ok(src.includes('collapsibleSections'), `${rel} must place stage enemy skills inside collapsibleSections`);
    assert.equal(src.includes('百鬼合體警報'), false, `${rel} must not inline gattai member spoiler alert`);
  }
});

test('classic lobby reward multiplier pill clearly labels gold rewards and exposes hover tooltip + modal', () => {
  const mainSrc = fs.readFileSync(path.resolve('src/main.js'), 'utf8');
  assert.ok(
    mainSrc.includes('id="btn-reward-mult"') && mainSrc.includes('獎勵 ×${multLabel}'),
    'src/main.js must clearly label the reward multiplier pill as 獎勵 ×...'
  );
  assert.ok(
    mainSrc.includes('目前金幣獎勵倍率：') && mainSrc.includes('title="${rewardMultTip}"'),
    'src/main.js must provide a hover title tooltip explaining the gold reward multiplier'
  );
});


