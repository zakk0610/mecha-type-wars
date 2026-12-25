import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const USER_FACING_FILES = [
  'index.html',
  'pvz.html',
  'src/main.js',
  'src/data/gameData.js',
  'src/ui/keyboard.js',
  'src/engine/renderer.js',
  'src/engine/battle.js',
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
