// Procedural Web Audio API Sound Effects + Dynamic 64-Step BGM + Web Speech TTS Ducking
// Zero external audio assets; iPadOS / Safari audioSession & unlock ready; Node headless safe.

import {
  BGM_TRACKS,
  BGM_PINCH_BPM_MULT,
  BGM_PINCH_CUTOFF_MULT,
  BGM_LOBBY_CUTOFF_HZ,
  midiToFreq,
  getBgmTrackForStage,
} from './bgmTracks.js';

const SCHEDULER_INTERVAL_MS = 25;
const LOOKAHEAD_SEC = 0.12;
const BGM_VOLUME_BATTLE = 0.28;
const BGM_VOLUME_LOBBY = 0.2;
const DUCK_TARGET_GAIN = 0.24;

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.bgmEnabled = true;
    this.ttsEnabled = true;

    // Audio bus nodes (lazily created with AudioContext)
    this.bgmFilter = null;
    this.bgmDuckGain = null;
    this.bgmMasterGain = null;
    this.noiseBuffer = null;

    // BGM sequencer state
    this.bgmPlaying = false;
    this.bgmWantPlay = false;
    this.bgmTrackId = 'meadow';
    this.bgmMode = 'lobby'; // 'lobby' | 'battle' | 'pinch'
    this.bgmStep = 0;
    this.bgmNextNoteTime = 0;
    this.bgmTimerId = null;

    // TTS ducking state
    this.isDucking = false;
    this.duckRestoreTimer = null;

    // Gesture unlock & visibility handlers
    this.unlocked = false;
    this.visibilityBound = false;
    this.pausedByVisibility = false;
  }

  getEffectiveBpm(track = BGM_TRACKS[this.bgmTrackId] || BGM_TRACKS.meadow) {
    if (this.bgmMode === 'pinch') {
      return Number((track.bpm * BGM_PINCH_BPM_MULT).toFixed(2));
    }
    return track.bpm;
  }

  getEffectiveCutoff(track = BGM_TRACKS[this.bgmTrackId] || BGM_TRACKS.meadow) {
    if (this.bgmMode === 'lobby') return BGM_LOBBY_CUTOFF_HZ;
    if (this.bgmMode === 'pinch') return Math.round(track.baseCutoff * BGM_PINCH_CUTOFF_MULT);
    return track.baseCutoff;
  }

  unlockAudio() {
    if (typeof window === 'undefined') return null;

    // iPadOS / iOS Safari silent-switch bypass via AudioSession API when supported
    try {
      if (typeof navigator !== 'undefined' && navigator.audioSession && navigator.audioSession.type !== 'playback') {
        navigator.audioSession.type = 'playback';
      }
    } catch {
      // Ignore on browsers without audioSession support
    }

    const ctx = this.ensureCtx(true);
    if (!ctx) return null;

    if (!this.unlocked) {
      try {
        const silentBuf = ctx.createBuffer(1, 1, ctx.sampleRate || 22050);
        const src = ctx.createBufferSource();
        src.buffer = silentBuf;
        src.connect(ctx.destination);
        src.start(0);
      } catch {
        // Ignore unlock buffer errors
      }
      this.unlocked = true;
    }

    if (ctx.state === 'suspended') {
      ctx.resume().then(() => {
        if (this.bgmWantPlay && !this.bgmPlaying && !this.muted && this.bgmEnabled) {
          this._startScheduler();
        }
      }).catch(() => {});
    } else if (this.bgmWantPlay && !this.bgmPlaying && !this.muted && this.bgmEnabled) {
      this._startScheduler();
    }

    return ctx;
  }

  bindVisibilityGuard() {
    if (this.visibilityBound || typeof document === 'undefined') return;
    this.visibilityBound = true;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (this.bgmPlaying) {
          this.pausedByVisibility = true;
          this._stopScheduler();
        }
      } else if (this.pausedByVisibility) {
        this.pausedByVisibility = false;
        if (this.bgmWantPlay && !this.muted && this.bgmEnabled) {
          this.unlockAudio();
          this._startScheduler();
        }
      }
    });
  }

  ensureCtx(allowWhenMuted = false) {
    if ((!allowWhenMuted && this.muted) || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this._initBgmBus(this.ctx);
      this.bindVisibilityGuard();
    }
    if (this.ctx && this.ctx.state === 'suspended' && !this.muted) {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  _initBgmBus(ctx) {
    this.bgmFilter = ctx.createBiquadFilter();
    this.bgmFilter.type = 'lowpass';
    this.bgmFilter.frequency.setValueAtTime(this.getEffectiveCutoff(), ctx.currentTime);
    this.bgmFilter.Q.setValueAtTime(0.9, ctx.currentTime);

    this.bgmDuckGain = ctx.createGain();
    this.bgmDuckGain.gain.setValueAtTime(1.0, ctx.currentTime);

    this.bgmMasterGain = ctx.createGain();
    const initVol = this.bgmMode === 'lobby' ? BGM_VOLUME_LOBBY : BGM_VOLUME_BATTLE;
    this.bgmMasterGain.gain.setValueAtTime(this.muted || !this.bgmEnabled ? 0.0001 : initVol, ctx.currentTime);

    this.bgmFilter.connect(this.bgmDuckGain);
    this.bgmDuckGain.connect(this.bgmMasterGain);
    this.bgmMasterGain.connect(ctx.destination);

    // Pre-generate 0.5s white noise buffer once for zero-allocation drum synthesis
    const sampleRate = ctx.sampleRate || 44100;
    const len = Math.floor(sampleRate * 0.5);
    const buffer = ctx.createBuffer(1, len, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  _applyBusParams(rampSec = 0.22) {
    if (!this.ctx || !this.bgmFilter || !this.bgmMasterGain) return;
    const now = this.ctx.currentTime;
    const targetCutoff = this.getEffectiveCutoff();
    const targetQ = this.bgmMode === 'pinch' ? 1.5 : 0.9;
    const targetGain = this.muted || !this.bgmEnabled
      ? 0.0001
      : this.bgmMode === 'lobby'
        ? BGM_VOLUME_LOBBY
        : BGM_VOLUME_BATTLE;

    try {
      this.bgmFilter.frequency.cancelScheduledValues(now);
      this.bgmFilter.frequency.setTargetAtTime(targetCutoff, now, Math.max(0.03, rampSec * 0.45));
      this.bgmFilter.Q.setTargetAtTime(targetQ, now, Math.max(0.03, rampSec * 0.45));

      this.bgmMasterGain.gain.cancelScheduledValues(now);
      this.bgmMasterGain.gain.setTargetAtTime(targetGain, now, Math.max(0.03, rampSec * 0.35));
    } catch {
      // Ignore scheduling errors in mocked contexts
    }
  }

  // ============================================================
  // Dynamic BGM Control API
  // ============================================================
  setMuted(isMuted) {
    this.muted = Boolean(isMuted);
    this._applyBusParams(0.08);
    if (this.muted) {
      this._stopScheduler();
    } else if (this.bgmWantPlay && this.bgmEnabled) {
      this.unlockAudio();
      this._startScheduler();
    }
  }

  setBgmEnabled(enabled) {
    this.bgmEnabled = Boolean(enabled);
    this._applyBusParams(0.12);
    if (!this.bgmEnabled) {
      this._stopScheduler();
    } else if (this.bgmWantPlay && !this.muted) {
      this.unlockAudio();
      this._startScheduler();
    }
  }

  setBgmTrack(trackId) {
    const resolved = BGM_TRACKS[trackId] ? trackId : 'meadow';
    if (this.bgmTrackId === resolved) return;
    this.bgmTrackId = resolved;
    this.bgmStep = 0;
    this._applyBusParams(0.18);
  }

  setBgmMode(mode) {
    const nextMode = mode === 'pinch' || mode === 'battle' || mode === 'lobby' ? mode : 'battle';
    if (this.bgmMode === nextMode) return;
    this.bgmMode = nextMode;
    this._applyBusParams(nextMode === 'pinch' ? 0.16 : 0.28);
  }

  startBgm(trackId = this.bgmTrackId, mode = this.bgmMode) {
    this.bgmWantPlay = true;
    const resolved = BGM_TRACKS[trackId] ? trackId : 'meadow';
    if (this.bgmTrackId !== resolved) {
      this.bgmTrackId = resolved;
      this.bgmStep = 0;
    }
    this.bgmMode = mode === 'pinch' || mode === 'battle' || mode === 'lobby' ? mode : 'battle';

    if (this.muted || !this.bgmEnabled) {
      this._stopScheduler();
      return;
    }

    const ctx = this.ensureCtx();
    if (!ctx) return;
    this._applyBusParams(0.2);

    if (ctx.state === 'running') {
      this._startScheduler();
    }
  }

  startStageBgm(stage, mode = 'battle') {
    this.startBgm(getBgmTrackForStage(stage), mode);
  }

  stopBgm() {
    this.bgmWantPlay = false;
    this.pausedByVisibility = false;
    this._stopScheduler();
    this._clearDuckTimer();
    if (this.ctx && this.bgmMasterGain) {
      try {
        this.bgmMasterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.06);
      } catch {
        // Ignore
      }
    }
  }

  _startScheduler() {
    if (this.bgmPlaying || !this.ctx || this.muted || !this.bgmEnabled) return;
    if (typeof setInterval === 'undefined') return;
    this.bgmPlaying = true;
    this.bgmNextNoteTime = this.ctx.currentTime + 0.04;
    this._applyBusParams(0.15);
    this.bgmTimerId = setInterval(() => this._schedulerTick(), SCHEDULER_INTERVAL_MS);
  }

  _stopScheduler() {
    this.bgmPlaying = false;
    if (this.bgmTimerId !== null) {
      clearInterval(this.bgmTimerId);
      this.bgmTimerId = null;
    }
  }

  _schedulerTick() {
    if (!this.bgmPlaying || !this.ctx || this.muted || !this.bgmEnabled) {
      this._stopScheduler();
      return;
    }
    if (this.ctx.state !== 'running') return;

    const track = BGM_TRACKS[this.bgmTrackId] || BGM_TRACKS.meadow;
    const stepDur = 60 / this.getEffectiveBpm(track) / 4; // 16th-note duration

    // Prevent runaway scheduling if tab stalled briefly
    if (this.bgmNextNoteTime < this.ctx.currentTime - 0.2) {
      this.bgmNextNoteTime = this.ctx.currentTime + 0.03;
    }

    while (this.bgmNextNoteTime < this.ctx.currentTime + LOOKAHEAD_SEC) {
      this._scheduleStep(track, this.bgmStep, this.bgmNextNoteTime, stepDur);
      this.bgmNextNoteTime += stepDur;
      this.bgmStep = (this.bgmStep + 1) % 64;
    }
  }

  _scheduleStep(track, step, time, stepDur) {
    const ctx = this.ctx;
    const dest = this.bgmFilter;
    if (!ctx || !dest) return;

    const isPinch = this.bgmMode === 'pinch';

    // 1. Lead melody (warm layered synth, avoids harsh 1–3 kHz buzz)
    const leadNote = track.lead[step];
    if (leadNote > 0) {
      const freq = midiToFreq(leadNote);
      const dur = stepDur * 1.85;
      this._playBgmOsc(freq, time, dur, track.leadWave, 0.16, dest, 0.012);
      if (track.leadLayerWave && track.leadLayerMix > 0) {
        this._playBgmOsc(freq * 1.003, time, dur * 0.9, track.leadLayerWave, 0.16 * track.leadLayerMix, dest, 0.015);
      }
    }

    // 2. Bassline (warm low-end punch)
    const bassNote = track.bass[step];
    if (bassNote > 0) {
      const bassFreq = midiToFreq(bassNote);
      this._playBgmOsc(bassFreq, time, stepDur * 1.35, track.bassWave || 'triangle', 0.2, dest, 0.006);
    }

    // 3. 16th-note background arpeggio (slightly more energetic in Pinch mode)
    const arpNote = track.arp[step];
    if (arpNote > 0 && (isPinch || step % 2 === 0)) {
      const arpFreq = midiToFreq(arpNote);
      this._playBgmOsc(arpFreq, time, stepDur * 0.85, track.arpWave || 'sine', isPinch ? 0.075 : 0.052, dest, 0.008);
    }

    // 4. Warm sustaining pad chords on bar starts
    if (track.chords) {
      for (let i = 0; i < track.chords.length; i++) {
        const ch = track.chords[i];
        if (ch.step === step) {
          const padDur = stepDur * ch.dur;
          for (let n = 0; n < ch.notes.length; n++) {
            this._playBgmOsc(midiToFreq(ch.notes[n]), time, padDur, 'triangle', 0.034, dest, 0.04);
          }
        }
      }
    }

    // 5. Drums (punchy kick, tight snare, crisp high-frequency hat outside TTS vocal band)
    if (track.kick[step]) this._playKick(time, dest, isPinch ? 0.34 : 0.28);
    if (track.snare[step]) this._playSnare(time, dest, isPinch ? 0.16 : 0.13);
    if (track.hat[step]) this._playHat(time, dest, isPinch ? 0.065 : 0.05);
  }

  _playBgmOsc(freq, time, dur, type, peakGain, dest, attack = 0.01) {
    if (!freq || !this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, time);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(peakGain, time + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + Math.max(attack + 0.02, dur));

    osc.connect(gain);
    gain.connect(dest);
    osc.start(time);
    osc.stop(time + Math.max(attack + 0.03, dur) + 0.01);
  }

  _playKick(time, dest, vol) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(148, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.11);

    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.14);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(time);
    osc.stop(time + 0.15);
  }

  _playSnare(time, dest, vol) {
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1250, time);
      filter.Q.setValueAtTime(1.1, time);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(vol, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.11);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      src.start(time);
      src.stop(time + 0.12);
    }

    const body = this.ctx.createOscillator();
    const bodyGain = this.ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(190, time);
    body.frequency.exponentialRampToValueAtTime(95, time + 0.07);
    bodyGain.gain.setValueAtTime(vol * 0.55, time);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, time + 0.08);

    body.connect(bodyGain);
    bodyGain.connect(dest);
    body.start(time);
    body.stop(time + 0.09);
  }

  _playHat(time, dest, vol) {
    if (!this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(7200, time);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.04);

    src.connect(hp);
    hp.connect(gain);
    gain.connect(dest);
    src.start(time);
    src.stop(time + 0.045);
  }

  // ============================================================
  // TTS Ducking (duckBgmForSpeech)
  // ============================================================
  _clearDuckTimer() {
    if (this.duckRestoreTimer !== null) {
      clearTimeout(this.duckRestoreTimer);
      this.duckRestoreTimer = null;
    }
  }

  duckBgmForSpeech(durationMs = 1200) {
    this.isDucking = true;
    this._clearDuckTimer();

    if (this.ctx && this.bgmDuckGain) {
      const now = this.ctx.currentTime;
      try {
        this.bgmDuckGain.gain.cancelScheduledValues(now);
        this.bgmDuckGain.gain.setTargetAtTime(DUCK_TARGET_GAIN, now, 0.025);
      } catch {
        // Ignore
      }
    }

    const safeMs = Math.max(300, Math.min(3500, Math.round(durationMs)));
    this.duckRestoreTimer = setTimeout(() => {
      this.restoreBgmFromSpeech();
    }, safeMs);
  }

  restoreBgmFromSpeech() {
    this._clearDuckTimer();
    this.isDucking = false;
    if (this.ctx && this.bgmDuckGain) {
      const now = this.ctx.currentTime;
      try {
        this.bgmDuckGain.gain.cancelScheduledValues(now);
        this.bgmDuckGain.gain.setTargetAtTime(1.0, now, 0.09);
      } catch {
        // Ignore
      }
    }
  }

  // ============================================================
  // Procedural Sound Effects (SFX)
  // ============================================================
  playTone(freq, duration, type = 'sine', volume = 0.12, endFreq = null) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  keyHit(combo = 1) {
    const pitch = 520 + Math.min(combo, 12) * 35;
    this.playTone(pitch, 0.09, 'triangle', 0.14, pitch * 1.25);
  }

  keyMiss() {
    this.playTone(190, 0.12, 'sine', 0.08, 145);
  }

  summon(isAce = false) {
    if (isAce) {
      this.playTone(330, 0.12, 'sawtooth', 0.12, 660);
      setTimeout(() => this.playTone(554, 0.14, 'triangle', 0.14, 880), 80);
      setTimeout(() => this.playTone(660, 0.25, 'triangle', 0.15, 1320), 170);
    } else {
      this.playTone(440, 0.1, 'triangle', 0.12, 740);
      setTimeout(() => this.playTone(660, 0.12, 'sine', 0.1, 880), 60);
    }
  }

  overdrive() {
    this.playTone(580, 0.14, 'sawtooth', 0.11, 1160);
    setTimeout(() => this.playTone(880, 0.18, 'triangle', 0.13, 1480), 75);
  }

  laser() {
    this.playTone(980, 0.08, 'sawtooth', 0.06, 320);
  }

  explosion() {
    this.playTone(160, 0.22, 'sawtooth', 0.12, 42);
  }

  cannon(type = 'knockback') {
    if (type === 'freeze') {
      this.playTone(1200, 0.35, 'sine', 0.14, 420);
    } else {
      this.playTone(220, 0.4, 'sawtooth', 0.16, 65);
      setTimeout(() => this.playTone(640, 0.25, 'square', 0.1, 180), 70);
    }
  }

  bossSpawn() {
    this.playTone(140, 0.55, 'sawtooth', 0.18, 55);
    setTimeout(() => this.playTone(110, 0.5, 'square', 0.15, 45), 220);
  }

  bossBreak() {
    this.playTone(440, 0.12, 'triangle', 0.16, 880);
    setTimeout(() => this.playTone(660, 0.14, 'triangle', 0.16, 1100), 90);
    setTimeout(() => this.playTone(880, 0.3, 'sawtooth', 0.14, 1560), 180);
  }

  knockback() {
    this.playTone(260, 0.12, 'triangle', 0.12, 520);
  }

  airdrop() {
    this.playTone(587, 0.1, 'triangle', 0.13, 880);
    setTimeout(() => this.playTone(880, 0.16, 'sine', 0.14, 1175), 90);
  }

  victory() {
    const notes = [523, 659, 784, 1046];
    notes.forEach((n, i) => {
      setTimeout(() => this.playTone(n, 0.22, 'triangle', 0.15), i * 110);
    });
  }

  defeat() {
    const notes = [392, 349, 311, 261];
    notes.forEach((n, i) => {
      setTimeout(() => this.playTone(n, 0.25, 'sine', 0.12), i * 140);
    });
  }

  formatSpeechText(text, lang = 'zh') {
    const trimmed = String(text ?? '').trim();
    if (!trimmed) return '';
    if (lang === 'en') {
      const lower = trimmed.toLowerCase();
      if (/^[a-z]$/.test(lower)) return '';
      return lower === 'ok' ? 'okay' : lower;
    }
    return trimmed;
  }

  speak(text, lang = 'zh') {
    if (!this.ttsEnabled || this.muted) return;
    const spoken = this.formatSpeechText(text, lang);
    if (!spoken) return;
    if (typeof window === 'undefined' || !window.speechSynthesis) return;
    try {
      const estDurationMs = Math.max(850, spoken.length * 360 + 450);
      this.duckBgmForSpeech(estDurationMs);
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(spoken);
      u.lang = lang === 'zh' ? 'zh-TW' : 'en-US';
      u.rate = lang === 'zh' ? 1.15 : 1.05;
      u.volume = 0.9;
      u.onend = () => this.restoreBgmFromSpeech();
      u.onerror = () => this.restoreBgmFromSpeech();
      window.speechSynthesis.speak(u);
    } catch {
      this.restoreBgmFromSpeech();
    }
  }
}

export const sound = new SoundEngine();
