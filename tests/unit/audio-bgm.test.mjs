import test from 'node:test';
import assert from 'node:assert/strict';
import { STAGES } from '../../src/data/gameData.js';
import {
  BGM_TRACKS,
  BGM_TRACK_LIST,
  BGM_PINCH_BPM_MULT,
  BGM_PINCH_CUTOFF_MULT,
  BGM_LOBBY_CUTOFF_HZ,
  BGM_STEPS,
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

test('all 10 FM orchestral BGM tracks have valid 256-step (16-bar) patterns and every stage maps to a unique track', () => {
  assert.equal(BGM_TRACK_LIST.length, 10);
  assert.equal(BGM_STEPS, 256);
  for (const track of BGM_TRACK_LIST) {
    assert.equal(track.lead.length, 256, `${track.id}.lead must be 256 steps`);
    assert.equal(track.harmony.length, 256, `${track.id}.harmony must be 256 steps`);
    assert.equal(track.bass.length, 256, `${track.id}.bass must be 256 steps`);
    assert.equal(track.arp.length, 256, `${track.id}.arp must be 256 steps`);
    assert.equal(track.pads.length, 256, `${track.id}.pads must be 256 steps`);
    assert.equal(track.timpani.length, 256, `${track.id}.timpani must be 256 steps`);
    assert.equal(track.timpaniRoots.length, 16, `${track.id}.timpaniRoots must have 16 bars`);
    assert.equal(track.snare.length, 256, `${track.id}.snare must be 256 steps`);
    assert.equal(track.hat.length, 256, `${track.id}.hat must be 256 steps`);
    assert.equal(track.crash.length, 256, `${track.id}.crash must be 256 steps`);
    assert.ok(track.leadVoice === 'fmBrass' || track.leadVoice === 'fmFlute');
    assert.ok(track.padVoice === 'strings' || track.padVoice === 'organ');
    assert.ok(track.bpm >= 110 && track.bpm <= 160);
    assert.ok(track.baseCutoff >= 3000 && track.baseCutoff <= 4500);
    assert.ok(track.lead.filter(Boolean).length >= 80, `${track.id} must have rich 16-bar lead melody`);
    assert.ok(track.harmony.filter(Boolean).length >= 50, `${track.id} must have dual-horn harmony`);
    assert.ok(track.pads.filter(Boolean).length >= 16, `${track.id} must have sustaining strings/organ pads`);
  }

  const stageTrackIds = new Set();
  for (const stage of STAGES) {
    const id = getBgmTrackForStage(stage);
    assert.ok(BGM_TRACKS[id], `Stage ${stage.id} (${stage.theme}) must map to a valid BGM track`);
    stageTrackIds.add(id);
  }
  assert.equal(stageTrackIds.size, STAGES.length, 'Every stage should have its own dedicated BGM track');

  assert.equal(Math.round(midiToFreq(69)), 440);
  assert.equal(midiToFreq(0), 0);
});

test('SoundEngine computes Pinch, dedicated Lobby vs battle-pause cutoff, and Combo tiers safely in headless Node', () => {
  const se = new SoundEngine();

  // Dedicated lobby track stays crisp in lobby mode
  se.setBgmTrack('lobby');
  se.setBgmMode('lobby');
  assert.equal(se.getEffectiveCutoff(), BGM_TRACKS.lobby.lobbyCutoff);

  // Battle track in lobby mode (battle end / modal) muffles to 460Hz
  se.setBgmTrack('meadow');
  se.setBgmMode('battle');
  assert.equal(se.getEffectiveBpm(), BGM_TRACKS.meadow.bpm);
  assert.equal(se.getEffectiveCutoff(), BGM_TRACKS.meadow.baseCutoff);

  se.setBgmMode('pinch');
  assert.equal(se.getEffectiveBpm(), Number((BGM_TRACKS.meadow.bpm * BGM_PINCH_BPM_MULT).toFixed(2)));
  assert.equal(se.getEffectiveCutoff(), Math.min(5800, Math.round(BGM_TRACKS.meadow.baseCutoff * BGM_PINCH_CUTOFF_MULT)));

  se.setBgmMode('lobby');
  assert.equal(se.getEffectiveCutoff(), BGM_LOBBY_CUTOFF_HZ);

  // Combo tiers: 0 (<5), 1 (5..9), 2 (>=10)
  se.setBgmCombo(0);
  assert.equal(se.getBgmComboTier(), 0);
  se.setBgmCombo(5);
  assert.equal(se.getBgmComboTier(), 1);
  se.setBgmCombo(10);
  assert.equal(se.getBgmComboTier(), 2);
  se.setBgmCombo(-3);
  assert.equal(se.bgmCombo, 0);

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

test('BattleEngine switches BGM mode to pinch, syncs BGM combo tier, and restores lobby on finish', () => {
  const save = createDefaultSave();
  const engine = new BattleEngine(STAGES[4], save, createStubRenderer(), createStubCallbacks());
  engine.running = true;
  sound.setBgmCombo(0);
  sound.startStageBgm(STAGES[4], 'battle');
  assert.equal(sound.bgmTrackId, 'fortress');
  assert.equal(sound.bgmMode, 'battle');
  assert.equal(engine.isPinchActive(), false);

  // Typing 5 correct keystrokes raises BGM combo tier to 1; wrong keystroke resets it
  const stubPrompt = { keys: ['KeyA', 'KeyB', 'KeyC', 'KeyD', 'KeyE', 'KeyF'].map((c) => ({ code: c, label: c })), progress: 0, speakText: '', mode: 'en' };
  engine.enemyBasePrompt = stubPrompt;
  engine.lockedTarget = { kind: 'base' };
  for (let i = 0; i < 5; i++) {
    engine.onCorrectKeystroke(stubPrompt.keys[i].code, stubPrompt);
  }
  assert.equal(sound.bgmCombo, 5);
  assert.equal(sound.getBgmComboTier(), 1);
  engine.onWrongKeystroke('KeyZ', 'KeyF');
  assert.equal(sound.bgmCombo, 0);
  assert.equal(sound.getBgmComboTier(), 0);

  // Drop player base HP below 35% -> Pinch activates
  engine.damagePlayerBase(Math.ceil(engine.playerBaseMaxHp * 0.7));
  assert.equal(engine.isPinchActive(), true);
  assert.equal(sound.bgmMode, 'pinch');

  // Shootable airdrop does not pause or interrupt battle/pinch BGM
  engine.spawnAirdrop();
  assert.equal(engine.paused, false);
  assert.equal(sound.bgmMode, 'pinch');

  // Battle end transitions BGM back to lobby lowpass
  engine.finishBattle(true);
  assert.equal(sound.bgmMode, 'lobby');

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

