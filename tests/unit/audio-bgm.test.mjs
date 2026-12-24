import test from 'node:test';
import assert from 'node:assert/strict';
import { STAGES } from '../../src/data/gameData.js';
import {
  BGM_TRACKS,
  BGM_TRACK_LIST,
  BGM_PINCH_BPM_MULT,
  BGM_PINCH_CUTOFF_MULT,
  BGM_LOBBY_CUTOFF_HZ,
  midiToFreq,
  getBgmTrackForStage,
} from '../../src/engine/bgmTracks.js';
import { SoundEngine, sound } from '../../src/engine/audio.js';
import { BattleEngine } from '../../src/engine/battle.js';
import { createDefaultSave, exportSaveCode, importSaveCode } from '../../src/engine/storage.js';

function createStubRenderer() {
  return { groundY: 258, airY: 128, render() {} };
}

function createStubCallbacks() {
  return {
    onHudUpdate: () => {},
    onBattleEnd: () => {},
    onKeyFeedback: () => {},
    onExpGain: () => {},
    onAirdropChoices: () => {},
  };
}

test('all 4 BGM tracks have valid 64-step patterns and every stage maps to a valid track', () => {
  assert.equal(BGM_TRACK_LIST.length, 4);
  for (const track of BGM_TRACK_LIST) {
    assert.equal(track.lead.length, 64, `${track.id}.lead must be 64 steps`);
    assert.equal(track.bass.length, 64, `${track.id}.bass must be 64 steps`);
    assert.equal(track.arp.length, 64, `${track.id}.arp must be 64 steps`);
    assert.equal(track.kick.length, 64, `${track.id}.kick must be 64 steps`);
    assert.equal(track.snare.length, 64, `${track.id}.snare must be 64 steps`);
    assert.equal(track.hat.length, 64, `${track.id}.hat must be 64 steps`);
    assert.ok(track.bpm >= 110 && track.bpm <= 160);
    assert.ok(track.baseCutoff >= 1000 && track.baseCutoff <= 2000);
  }

  for (const stage of STAGES) {
    const id = getBgmTrackForStage(stage);
    assert.ok(BGM_TRACKS[id], `Stage ${stage.id} (${stage.theme}) must map to a valid BGM track`);
  }

  assert.equal(Math.round(midiToFreq(69)), 440);
  assert.equal(midiToFreq(0), 0);
});

test('SoundEngine computes Pinch (+7% BPM, 1.25x cutoff) and Lobby (460Hz) parameters safely in headless Node', () => {
  const se = new SoundEngine();
  se.setBgmTrack('meadow');

  se.setBgmMode('battle');
  assert.equal(se.getEffectiveBpm(), BGM_TRACKS.meadow.bpm);
  assert.equal(se.getEffectiveCutoff(), BGM_TRACKS.meadow.baseCutoff);

  se.setBgmMode('pinch');
  assert.equal(se.getEffectiveBpm(), Number((BGM_TRACKS.meadow.bpm * BGM_PINCH_BPM_MULT).toFixed(2)));
  assert.equal(se.getEffectiveCutoff(), Math.round(BGM_TRACKS.meadow.baseCutoff * BGM_PINCH_CUTOFF_MULT));

  se.setBgmMode('lobby');
  assert.equal(se.getEffectiveCutoff(), BGM_LOBBY_CUTOFF_HZ);

  // Headless safety & ducking cleanup
  assert.doesNotThrow(() => {
    se.unlockAudio();
    se.startStageBgm(STAGES[4], 'battle');
    se.duckBgmForSpeech(500);
    assert.equal(se.isDucking, true);
    se.restoreBgmFromSpeech();
    assert.equal(se.isDucking, false);
    se.stopBgm();
  });
});

test('BattleEngine switches BGM mode to pinch on low HP or boss spawn, and muffles during airdrop pause', () => {
  const save = createDefaultSave();
  const engine = new BattleEngine(STAGES[4], save, createStubRenderer(), createStubCallbacks());
  engine.running = true;
  sound.startStageBgm(STAGES[4], 'battle');
  assert.equal(sound.bgmTrackId, 'fortress');
  assert.equal(sound.bgmMode, 'battle');
  assert.equal(engine.isPinchActive(), false);

  // Drop player base HP below 35% -> Pinch activates
  engine.damagePlayerBase(Math.ceil(engine.playerBaseMaxHp * 0.7));
  assert.equal(engine.isPinchActive(), true);
  assert.equal(sound.bgmMode, 'pinch');

  // Airdrop pause muffles to lobby lowpass, picking chip restores pinch
  engine.triggerAirdropSelection();
  assert.equal(sound.bgmMode, 'lobby');
  const firstChip = engine.pendingChipChoices[0];
  engine.selectAirdropChip(firstChip.id);
  assert.equal(sound.bgmMode, engine.isPinchActive() ? 'pinch' : 'battle');

  sound.stopBgm();
});

test('save settings.bgm defaults to true and migrates legacy saves without bgm field', () => {
  const save = createDefaultSave();
  assert.equal(save.settings.bgm, true);

  save.settings.bgm = false;
  const code = exportSaveCode(save);
  const imported = importSaveCode(code);
  assert.equal(imported.settings.bgm, false);

  // Legacy save missing settings.bgm should default to true
  const legacy = { ...createDefaultSave() };
  delete legacy.settings.bgm;
  const legacyCode = exportSaveCode(legacy);
  const migrated = importSaveCode(legacyCode);
  assert.equal(migrated.settings.bgm, true);
});

test('SoundEngine.formatSpeechText skips single English letters and lowercases English words', () => {
  const se = new SoundEngine();
  assert.equal(se.formatSpeechText('A', 'en'), '');
  assert.equal(se.formatSpeechText('z', 'en'), '');
  assert.equal(se.formatSpeechText('CAT', 'en'), 'cat');
  assert.equal(se.formatSpeechText('HI', 'en'), 'hi');
  assert.equal(se.formatSpeechText('OK', 'en'), 'okay');
  assert.equal(se.formatSpeechText('ㄅ', 'zh'), 'ㄅ');
  assert.equal(se.formatSpeechText('光', 'zh'), '光');

  // Single English letter must not trigger BGM ducking
  se.speak('A', 'en');
  assert.equal(se.isDucking, false);
});

