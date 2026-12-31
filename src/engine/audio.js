// Procedural Web Audio API Sound Effects + 16-Bar 90s DOS FM Orchestral March BGM + Web Speech TTS Ducking
// Zero external audio assets; 2-op FM Brass/Flute/Harpsichord + Pipe Organ + Timpani + Hall Reverb.
// iPadOS / Safari audioSession & unlock ready; Node headless safe.

import {
  BGM_TRACKS,
  BGM_PINCH_BPM_MULT,
  BGM_PINCH_CUTOFF_MULT,
  BGM_LOBBY_CUTOFF_HZ,
  BGM_STEPS,
  midiToFreq,
  getBgmTrackForStage,
} from './bgmTracks.js';

const SCHEDULER_INTERVAL_MS = 25;
const LOOKAHEAD_SEC = 0.12;
const BGM_VOLUME_BATTLE = 0.34;
const BGM_VOLUME_LOBBY = 0.25;
const DUCK_TARGET_GAIN = 0.24;
const MAX_ACTIVE_SFX = 20;

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.bgmEnabled = true;
    this.ttsEnabled = true;

    // Audio bus nodes & waves (lazily created with AudioContext)
    this.waves = {};
    this.bgmMasterBus = null;
    this.reverbSend = null;
    this.reverbWetGain = null;
    this.bgmFilter = null;
    this.bgmDuckGain = null;
    this.bgmMasterGain = null;
    this.noiseBuffer = null;
    this.panBuses = new Map();

    // BGM sequencer state
    this.bgmPlaying = false;
    this.bgmWantPlay = false;
    this.bgmTrackId = 'lobby';
    this.bgmMode = 'lobby'; // 'lobby' | 'battle' | 'pinch'
    this.bgmCombo = 0;
    this.bgmStep = 0;
    this.bgmNextNoteTime = 0;
    this.bgmTimerId = null;

    // TTS ducking & voice cache state
    this.isDucking = false;
    this.duckRestoreTimer = null;
    this.speechSeq = 0;
    this._activeUtterance = null;
    this._voiceCache = { zh: null, en: null };
    this._voicesLoaded = false;
    this._voicesBound = false;

    // Gesture unlock & visibility handlers
    this.unlocked = false;
    this.visibilityBound = false;
    this.pausedByVisibility = false;

    // SFX throttling & voice budgeting (prevents clipping & audio-thread stalls during dense battles)
    this._sfxLastPlayed = new Map();
    this._activeSfxCount = 0;
  }

  getBgmComboTier() {
    if (this.bgmCombo >= 10) return 2;
    if (this.bgmCombo >= 5) return 1;
    return 0;
  }

  setBgmCombo(combo = 0) {
    const next = Math.max(0, Math.floor(Number(combo) || 0));
    this.bgmCombo = next;
  }

  getEffectiveBpm(track = BGM_TRACKS[this.bgmTrackId] || BGM_TRACKS.meadow) {
    if (this.bgmMode === 'pinch') {
      return Number((track.bpm * BGM_PINCH_BPM_MULT).toFixed(2));
    }
    return track.bpm;
  }

  getEffectiveCutoff(track = BGM_TRACKS[this.bgmTrackId] || BGM_TRACKS.meadow) {
    if (this.bgmMode === 'lobby') {
      return track.isLobbyTrack ? (track.lobbyCutoff || track.baseCutoff) : BGM_LOBBY_CUTOFF_HZ;
    }
    if (this.bgmMode === 'pinch') {
      return Math.min(5800, Math.round(track.baseCutoff * BGM_PINCH_CUTOFF_MULT));
    }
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
        if (this.ctx && this.ctx.state === 'running' && typeof this.ctx.suspend === 'function') {
          this.ctx.suspend().catch(() => {});
        }
      } else {
        if (this.ctx && this.ctx.state === 'suspended' && !this.muted && typeof this.ctx.resume === 'function') {
          this.ctx.resume().catch(() => {});
        }
        if (this.pausedByVisibility) {
          this.pausedByVisibility = false;
          if (this.bgmWantPlay && !this.muted && this.bgmEnabled) {
            this.unlockAudio();
            this._startScheduler();
          }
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

  _createOrganWave(ctx) {
    if (typeof ctx.createPeriodicWave !== 'function') return null;
    // Cathedral pipe organ drawbar harmonics (8', 4', 2-2/3', 2', 1-3/5')
    const real = new Float32Array(13);
    const imag = new Float32Array(13);
    imag[1] = 1.0;
    imag[2] = 0.62;
    imag[3] = 0.42;
    imag[4] = 0.34;
    imag[5] = 0.16;
    imag[6] = 0.22;
    imag[8] = 0.14;
    return ctx.createPeriodicWave(real, imag);
  }

  _createHallReverbIR(ctx, duration = 1.3, decay = 2.7) {
    const sr = ctx.sampleRate || 44100;
    const len = Math.floor(sr * duration);
    const buf = ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const env = (1 - i / len) ** decay;
        const raw = (Math.random() * 2 - 1) * env;
        lp = lp * 0.68 + raw * 0.32;
        data[i] = lp;
      }
    }
    return buf;
  }

  _getPanBus(panValue = 0, sendReverb = true) {
    if (!this.ctx || !this.bgmMasterBus) return null;
    const rounded = Math.round(panValue * 100) / 100;
    const key = `${rounded}|${sendReverb ? 1 : 0}`;
    let bus = this.panBuses.get(key);
    if (!bus) {
      if (typeof this.ctx.createStereoPanner === 'function') {
        bus = this.ctx.createStereoPanner();
        bus.pan.setValueAtTime(rounded, this.ctx.currentTime);
      } else {
        bus = this.ctx.createGain();
        bus.gain.setValueAtTime(1.0, this.ctx.currentTime);
      }
      bus.connect(this.bgmMasterBus);
      if (sendReverb && this.reverbSend) bus.connect(this.reverbSend);
      this.panBuses.set(key, bus);
    }
    return bus;
  }

  _initBgmBus(ctx) {
    this.waves.organ = this._createOrganWave(ctx);
    this.panBuses = new Map();

    this.bgmMasterBus = ctx.createGain();
    this.bgmMasterBus.gain.setValueAtTime(1.0, ctx.currentTime);

    // Procedural Concert Hall Stereo Reverb (warm lowpassed)
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.setValueAtTime(1.0, ctx.currentTime);
    this.reverbWetGain = ctx.createGain();
    this.reverbWetGain.gain.setValueAtTime(0.25, ctx.currentTime);

    if (typeof ctx.createConvolver === 'function') {
      try {
        const convolver = ctx.createConvolver();
        convolver.buffer = this._createHallReverbIR(ctx, 1.3, 2.7);
        const revFilter = ctx.createBiquadFilter();
        revFilter.type = 'lowpass';
        revFilter.frequency.setValueAtTime(2600, ctx.currentTime);
        this.reverbSend.connect(convolver);
        convolver.connect(revFilter);
        revFilter.connect(this.reverbWetGain);
      } catch {
        // Fallback silently to dry-only in mocked AudioContext
      }
    }

    this.bgmFilter = ctx.createBiquadFilter();
    this.bgmFilter.type = 'lowpass';
    this.bgmFilter.frequency.setValueAtTime(this.getEffectiveCutoff(), ctx.currentTime);
    this.bgmFilter.Q.setValueAtTime(0.7, ctx.currentTime);

    this.bgmDuckGain = ctx.createGain();
    this.bgmDuckGain.gain.setValueAtTime(1.0, ctx.currentTime);

    this.bgmMasterGain = ctx.createGain();
    const initVol = this.bgmMode === 'lobby' ? BGM_VOLUME_LOBBY : BGM_VOLUME_BATTLE;
    this.bgmMasterGain.gain.setValueAtTime(this.muted || !this.bgmEnabled ? 0.0001 : initVol, ctx.currentTime);

    this.bgmMasterBus.connect(this.bgmFilter);
    this.reverbWetGain.connect(this.bgmFilter);
    this.bgmFilter.connect(this.bgmDuckGain);

    if (typeof ctx.createDynamicsCompressor === 'function') {
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.setValueAtTime(-14, ctx.currentTime);
      comp.knee.setValueAtTime(14, ctx.currentTime);
      comp.ratio.setValueAtTime(3.5, ctx.currentTime);
      comp.attack.setValueAtTime(0.006, ctx.currentTime);
      comp.release.setValueAtTime(0.14, ctx.currentTime);
      this.bgmDuckGain.connect(comp);
      comp.connect(this.bgmMasterGain);
    } else {
      this.bgmDuckGain.connect(this.bgmMasterGain);
    }
    this.bgmMasterGain.connect(ctx.destination);

    // Pre-generate 0.7s white noise buffer once for zero-allocation drum/crash synthesis
    const sampleRate = ctx.sampleRate || 44100;
    const len = Math.floor(sampleRate * 0.7);
    const buffer = ctx.createBuffer(1, len, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;

    // Pre-create shared fixed-pan buses so per-note scheduling never allocates StereoPannerNodes
    for (const [panVal, wet] of [
      [-0.45, true], [-0.35, true], [-0.18, true], [-0.08, true], [-0.06, true],
      [0, true], [0.22, false], [0.3, true], [0.35, true], [0.45, true],
    ]) {
      this._getPanBus(panVal, wet);
    }
  }

  _applyBusParams(rampSec = 0.22) {
    if (!this.ctx || !this.bgmFilter || !this.bgmMasterGain) return;
    const now = this.ctx.currentTime;
    const track = BGM_TRACKS[this.bgmTrackId] || BGM_TRACKS.meadow;
    const targetCutoff = this.getEffectiveCutoff(track);
    const targetQ = this.bgmMode === 'pinch' ? 1.1 : 0.7;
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

      if (this.reverbWetGain) {
        const reverbMix = track.reverbMix ?? 0.25;
        this.reverbWetGain.gain.setTargetAtTime(reverbMix, now, 0.08);
      }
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
    const totalSteps = track.lead?.length || BGM_STEPS;
    const stepDur = 60 / this.getEffectiveBpm(track) / 4; // 16th-note duration

    // Prevent runaway scheduling if tab stalled briefly
    if (this.bgmNextNoteTime < this.ctx.currentTime - 0.25) {
      this.bgmNextNoteTime = this.ctx.currentTime + 0.03;
    }

    while (this.bgmNextNoteTime < this.ctx.currentTime + LOOKAHEAD_SEC) {
      const curStep = this.bgmStep % totalSteps;
      this._scheduleStep(track, curStep, this.bgmNextNoteTime, stepDur);
      this.bgmNextNoteTime += stepDur;
      this.bgmStep = (curStep + 1) % totalSteps;
    }
  }

  _scheduleStep(track, step, time, stepDur) {
    const ctx = this.ctx;
    const dest = this.bgmMasterBus;
    if (!ctx || !dest) return;

    const isPinch = this.bgmMode === 'pinch';
    const isChorus = step >= 128;
    const comboTier = track.isLobbyTrack ? 0 : this.getBgmComboTier();

    // 1. Lead Voice (FM Heroic Brass or FM Singing Flute)
    const leadEv = track.lead[step];
    if (leadEv && leadEv.midi > 0) {
      const dur = stepDur * (leadEv.gate || 1.6);
      if (track.leadVoice === 'fmFlute') {
        this._playFmVoice('flute', leadEv.midi, time, dur, 0.21 * (leadEv.vel || 1), -0.06, Boolean(leadEv.vib));
      } else {
        this._playFmVoice('brass', leadEv.midi, time, dur, (isChorus ? 0.22 : 0.19) * (leadEv.vel || 1), -0.08, Boolean(leadEv.vib));
      }
    }

    // 2. Dual French Horn / Brass Counter-Harmony (Chorus B, Pinch, or Combo >= 5)
    const harmEv = track.harmony?.[step];
    if (harmEv && harmEv.midi > 0 && (isChorus || isPinch || comboTier >= 1)) {
      const dur = stepDur * (harmEv.gate || 1.5);
      this._playFmVoice('horn', harmEv.midi, time, dur, isChorus ? 0.135 : 0.11, 0.3, Boolean(harmEv.vib));
    }

    // 3. FM Harpsichord Baroque Arpeggio (full 16ths at Combo >= 10 or Pinch; 8ths in Chorus / Combo >= 5)
    const arpMidi = track.arp?.[step] || 0;
    const playArp = arpMidi > 0 && (
      comboTier >= 2 || isPinch || ((comboTier >= 1 || isChorus) && step % 2 === 0)
    );
    if (playArp) {
      this._playFmVoice(
        'harpsichord',
        arpMidi,
        time,
        stepDur * 1.15,
        (comboTier >= 2 || isPinch) ? 0.078 : 0.06,
        (step % 2 === 0) ? -0.45 : 0.45,
      );
    }

    // 4. Warm Orchestral Strings or Cathedral Pipe Organ Pad
    const padEv = track.pads?.[step];
    if (padEv && padEv.notes?.length) {
      this._playPad(
        padEv.notes,
        time,
        stepDur * (padEv.dur || 15),
        track.padVoice === 'organ',
        isChorus ? 0.048 : 0.038,
      );
    }

    // 5. Orchestral Bass
    const bassEv = track.bass?.[step];
    if (bassEv && bassEv.midi > 0) {
      this._playBassVoice(bassEv.midi, time, stepDur * (bassEv.gate || 1.25), 0.21);
    }

    // 6. Tuned Orchestral Timpani, Military March Snare, Hi-Hat, Concert Crash
    const tp = track.timpani?.[step];
    const sn = track.snare?.[step];
    const ht = track.hat?.[step];
    const cr = track.crash?.[step];

    if (tp === 'T' || tp === 't') {
      const barIdx = Math.floor(step / 16);
      const rootEntry = track.timpaniRoots?.[barIdx] ?? 48;
      const rootMidi = Array.isArray(rootEntry) ? (step % 16 < 8 ? rootEntry[0] : rootEntry[1]) : rootEntry;
      const vol = tp === 'T' ? 0.3 : 0.2;
      this._playTimpani(rootMidi, time, isPinch ? vol * 1.08 : vol);
    }
    if (sn === 'S' || sn === 's') {
      const vol = sn === 'S' ? 0.15 : 0.065;
      this._playMarchSnare(time, dest, isPinch ? vol * 1.1 : vol);
    }
    if (ht === 'x' || ht === 'X' || ht === 'o') {
      const open = ht === 'o';
      const vol = ht === 'X' ? 0.056 : open ? 0.054 : 0.036;
      this._playHat(time, dest, isPinch ? vol * 1.1 : vol, open);
    }
    if (cr === 'C') {
      this._playCrash(time, dest, 0.12);
    }
  }

  // --- Unified 2-op FM Voice (brass / horn / flute / harpsichord) ---
  _playFmVoice(preset, midi, time, dur, gain, pan = 0, vibrato = false) {
    const freq = midiToFreq(midi);
    if (!freq || !this.ctx || !this.bgmMasterBus) return;
    const ctx = this.ctx;

    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const env = ctx.createGain();
    const panBus = this._getPanBus(pan, true);

    carrier.frequency.setValueAtTime(freq, time);
    mod.type = 'sine';
    let stopAt;

    if (preset === 'harpsichord') {
      carrier.type = 'triangle';
      mod.frequency.setValueAtTime(freq * 3.0, time);
      modGain.gain.setValueAtTime(freq * 2.2, time);
      modGain.gain.exponentialRampToValueAtTime(freq * 0.08, time + 0.11);

      stopAt = time + Math.max(0.09, dur) + 0.03;
      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(gain, time + 0.004);
      env.gain.exponentialRampToValueAtTime(0.0001, stopAt);

      carrier.connect(env);
    } else if (preset === 'flute') {
      carrier.type = 'sine';
      mod.frequency.setValueAtTime(freq * 2.0, time);
      modGain.gain.setValueAtTime(freq * 0.65, time);
      modGain.gain.exponentialRampToValueAtTime(freq * 0.14, time + 0.07);

      if (vibrato || dur > 0.24) {
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        lfo.type = 'sine';
        lfo.frequency.setValueAtTime(5.6, time);
        lfoGain.gain.setValueAtTime(0.0001, time);
        lfoGain.gain.setValueAtTime(0.0001, time + 0.12);
        lfoGain.gain.linearRampToValueAtTime(freq * 0.009, time + 0.26);
        lfo.connect(lfoGain);
        lfoGain.connect(carrier.frequency);
        lfo.start(time);
        lfo.stop(time + dur + 0.05);
      }

      stopAt = time + Math.max(0.07, dur) + 0.04;
      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(gain, time + 0.032);
      env.gain.setValueAtTime(gain * 0.82, time + Math.max(0.05, dur * 0.82));
      env.gain.exponentialRampToValueAtTime(0.0001, stopAt);

      carrier.connect(env);
    } else {
      // 'brass' or 'horn' (Sound Blaster OPL2/OPL3 style)
      const warmHorn = preset === 'horn';
      carrier.type = 'sawtooth';
      mod.frequency.setValueAtTime(freq * (warmHorn ? 1.0 : 2.0), time);

      const peakMod = freq * (warmHorn ? 0.85 : 1.35);
      modGain.gain.setValueAtTime(freq * 0.15, time);
      modGain.gain.linearRampToValueAtTime(peakMod, time + 0.045);
      modGain.gain.exponentialRampToValueAtTime(Math.max(10, peakMod * 0.38), time + Math.max(0.09, dur * 0.75));

      if (vibrato && dur > 0.26) {
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        lfo.type = 'sine';
        lfo.frequency.setValueAtTime(5.4, time);
        lfoGain.gain.setValueAtTime(0.0001, time);
        lfoGain.gain.setValueAtTime(0.0001, time + 0.14);
        lfoGain.gain.linearRampToValueAtTime(freq * 0.0075, time + 0.28);
        lfo.connect(lfoGain);
        lfoGain.connect(carrier.frequency);
        lfo.start(time);
        lfo.stop(time + dur + 0.05);
      }

      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.Q.setValueAtTime(1.2, time);
      filt.frequency.setValueAtTime(1100, time);
      filt.frequency.linearRampToValueAtTime(warmHorn ? 2700 : 3800, time + 0.045);
      filt.frequency.exponentialRampToValueAtTime(warmHorn ? 1600 : 2100, time + Math.max(0.1, dur));

      stopAt = time + Math.max(0.06, dur) + 0.04;
      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(gain, time + 0.026);
      env.gain.setValueAtTime(gain * 0.78, time + Math.max(0.04, dur * 0.8));
      env.gain.exponentialRampToValueAtTime(0.0001, stopAt);

      carrier.connect(filt);
      filt.connect(env);
    }

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    env.connect(panBus);

    carrier.start(time);
    mod.start(time);
    carrier.stop(stopAt + 0.01);
    mod.stop(stopAt + 0.01);
  }

  // --- Warm Orchestral Strings OR Cathedral Pipe Organ Pad ---
  _playPad(notes, time, dur, isOrgan, gainPerNote) {
    if (!this.ctx || !this.bgmMasterBus) return;
    const ctx = this.ctx;
    const stopAt = time + dur + 0.1;
    for (let i = 0; i < notes.length; i++) {
      const freq = midiToFreq(notes[i]);
      if (!freq) continue;
      const osc = ctx.createOscillator();
      if (isOrgan && this.waves.organ) {
        osc.setPeriodicWave(this.waves.organ);
      } else {
        osc.type = 'sawtooth';
      }
      osc.frequency.setValueAtTime(freq * (i % 2 === 0 ? 0.9985 : 1.0015), time);

      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(isOrgan ? 2400 : 1550, time);

      const env = ctx.createGain();
      const atk = isOrgan ? 0.025 : 0.11;
      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(gainPerNote, time + atk);
      env.gain.setValueAtTime(gainPerNote * 0.85, time + Math.max(atk + 0.05, dur * 0.82));
      env.gain.exponentialRampToValueAtTime(0.0001, stopAt);

      const panBus = this._getPanBus(i % 2 === 0 ? -0.35 : 0.35, true);

      osc.connect(filt);
      filt.connect(env);
      env.connect(panBus);

      osc.start(time);
      osc.stop(stopAt + 0.02);
    }
  }

  // --- Orchestral Bass ---
  _playBassVoice(midi, time, dur, gain) {
    const freq = midiToFreq(midi);
    if (!freq || !this.ctx || !this.bgmMasterBus) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);

    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(620, time);

    const env = ctx.createGain();
    const stopAt = time + Math.max(0.05, dur) + 0.02;
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(gain, time + 0.008);
    env.gain.setValueAtTime(gain * 0.82, time + Math.max(0.02, dur * 0.72));
    env.gain.exponentialRampToValueAtTime(0.0001, stopAt);

    osc.connect(filt);
    filt.connect(env);
    env.connect(this.bgmMasterBus);
    osc.start(time);
    osc.stop(stopAt + 0.01);
  }

  // --- Tuned Orchestral Timpani (Kettledrum) ---
  _playTimpani(rootMidi, time, vol) {
    const freq = midiToFreq(rootMidi);
    if (!freq || !this.ctx || !this.bgmMasterBus) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq * 1.28, time);
    osc.frequency.exponentialRampToValueAtTime(freq, time + 0.055);

    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(420, time);
    filt.frequency.exponentialRampToValueAtTime(160, time + 0.34);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.36);

    osc.connect(filt);
    filt.connect(gain);
    gain.connect(this.bgmMasterBus);
    if (this.reverbSend) gain.connect(this.reverbSend);
    osc.start(time);
    osc.stop(time + 0.38);
  }

  _playMarchSnare(time, dest, vol) {
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2400, time);
      filter.Q.setValueAtTime(1.3, time);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(vol, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.095);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      if (this.reverbSend) gain.connect(this.reverbSend);
      src.start(time);
      src.stop(time + 0.11);
    }

    const body = this.ctx.createOscillator();
    const bodyGain = this.ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(245, time);
    body.frequency.exponentialRampToValueAtTime(120, time + 0.055);
    bodyGain.gain.setValueAtTime(vol * 0.55, time);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, time + 0.07);

    body.connect(bodyGain);
    bodyGain.connect(dest);
    body.start(time);
    body.stop(time + 0.08);
  }

  _playHat(time, dest, vol, open = false) {
    if (!this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(open ? 6400 : 7800, time);

    const decay = open ? 0.13 : 0.036;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + decay);

    const panBus = this._getPanBus(0.22, false);
    src.connect(hp);
    hp.connect(gain);
    gain.connect(panBus || dest);
    src.start(time);
    src.stop(time + decay + 0.01);
  }

  _playCrash(time, dest, vol) {
    if (!this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(3800, time);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.0008, time + 0.62);

    const panBus = this._getPanBus(-0.18, true);
    src.connect(hp);
    hp.connect(gain);
    gain.connect(panBus || dest);
    src.start(time);
    src.stop(time + 0.65);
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
  // Procedural Sound Effects (SFX) — scheduled on AudioContext clock + throttled
  // ============================================================
  _nowMs() {
    return typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();
  }

  _canPlaySfx(tag, minGapMs = 0) {
    if (this.muted) return false;
    if (minGapMs > 0) {
      const now = this._nowMs();
      const prev = this._sfxLastPlayed.get(tag) || -Infinity;
      if (now - prev < minGapMs) return false;
      this._sfxLastPlayed.set(tag, now);
    }
    return true;
  }

  playTone(freq, duration, type = 'sine', volume = 0.12, endFreq = null, delaySec = 0) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    if (this._activeSfxCount >= MAX_ACTIVE_SFX) return;
    const start = ctx.currentTime + Math.max(0, delaySec);
    const stopAt = start + Math.max(0.01, duration);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), stopAt);
    }
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, stopAt);
    osc.connect(gain);
    gain.connect(ctx.destination);
    this._activeSfxCount += 1;
    osc.onended = () => {
      this._activeSfxCount = Math.max(0, this._activeSfxCount - 1);
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {
        // Ignore
      }
    };
    osc.start(start);
    osc.stop(stopAt);
  }

  keyHit(combo = 1) {
    if (!this._canPlaySfx('keyHit', 20)) return;
    const pitch = 520 + Math.min(combo, 12) * 35;
    this.playTone(pitch, 0.09, 'triangle', 0.14, pitch * 1.25);
  }

  keyMiss() {
    if (!this._canPlaySfx('keyMiss', 35)) return;
    this.playTone(190, 0.12, 'sine', 0.08, 145);
  }

  overheat() {
    if (!this._canPlaySfx('overheat', 120)) return;
    this.playTone(420, 0.28, 'sawtooth', 0.12, 110);
    this.playTone(260, 0.34, 'triangle', 0.09, 75);
    const ctx = this.ensureCtx();
    if (!ctx || !this.noiseBuffer) return;
    // Reuse pre-allocated noiseBuffer for filtered steam hiss
    const dur = 0.32;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1900, now);
    filter.frequency.exponentialRampToValueAtTime(650, now + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.onended = () => {
      try {
        src.disconnect();
        filter.disconnect();
        gain.disconnect();
      } catch {
        // Ignore
      }
    };
    src.start(now, 0, dur);
  }

  overheatJam() {
    if (!this._canPlaySfx('overheatJam', 65)) return;
    this.playTone(135, 0.08, 'triangle', 0.09, 82);
  }

  summon(isAce = false) {
    if (!this._canPlaySfx('summon', 60)) return;
    if (isAce) {
      this.playTone(330, 0.12, 'sawtooth', 0.12, 660, 0);
      this.playTone(554, 0.14, 'triangle', 0.14, 880, 0.08);
      this.playTone(660, 0.25, 'triangle', 0.15, 1320, 0.17);
    } else {
      this.playTone(440, 0.1, 'triangle', 0.12, 740, 0);
      this.playTone(660, 0.12, 'sine', 0.1, 880, 0.06);
    }
  }

  overdrive() {
    if (!this._canPlaySfx('overdrive', 90)) return;
    this.playTone(580, 0.14, 'sawtooth', 0.11, 1160, 0);
    this.playTone(880, 0.18, 'triangle', 0.13, 1480, 0.075);
  }

  laser() {
    if (!this._canPlaySfx('laser', 55)) return;
    this.playTone(980, 0.08, 'sawtooth', 0.06, 320);
  }

  slash() {
    if (!this._canPlaySfx('slash', 55)) return;
    this.playTone(760, 0.09, 'sawtooth', 0.09, 210, 0);
    this.playTone(520, 0.06, 'triangle', 0.07, 150, 0.03);
  }

  shieldHit() {
    if (!this._canPlaySfx('shieldHit', 55)) return;
    this.playTone(240, 0.09, 'triangle', 0.1, 110);
  }

  sniperKill(combo = 1) {
    if (!this._canPlaySfx('sniperKill', 40)) return;
    const base = 360 + Math.min(combo, 12) * 28;
    this.playTone(base, 0.11, 'sawtooth', 0.14, base * 1.65, 0);
    this.playTone(150, 0.18, 'sawtooth', 0.14, 48, 0.035);
    this.playTone(base * 1.5, 0.13, 'triangle', 0.12, base * 2.1, 0.065);
  }

  explosion() {
    if (!this._canPlaySfx('explosion', 65)) return;
    this.playTone(160, 0.22, 'sawtooth', 0.12, 42);
  }

  cannonCutin(type = 'knockback', branch = 'default') {
    const startFreq = type === 'freeze' ? 520 : type === 'burn' ? 280 : type === 'pierce' ? 240 : 320;
    const endFreq = branch === 'navigator' ? 1480 : branch === 'assault' ? 1120 : 1260;
    this.playTone(startFreq, 0.22, 'sawtooth', 0.12, endFreq);
    this.playTone(startFreq * 1.5, 0.18, 'triangle', 0.1, endFreq * 1.25);
  }

  cannon(type = 'knockback') {
    if (type === 'freeze') {
      this.playTone(1320, 0.35, 'sine', 0.14, 460, 0);
      this.playTone(1760, 0.22, 'triangle', 0.09, 880, 0.055);
    } else if (type === 'burn') {
      this.playTone(185, 0.45, 'sawtooth', 0.16, 72, 0);
      this.playTone(460, 0.32, 'sawtooth', 0.11, 140, 0.065);
    } else {
      this.playTone(220, 0.4, 'sawtooth', 0.16, 65, 0);
      this.playTone(640, 0.25, 'square', 0.1, 180, 0.07);
    }
  }

  enemyCannonCutin(type = 'gale', isSuper = false) {
    const startFreq = isSuper
      ? 140
      : type === 'storm'
        ? 440
        : type === 'barrage'
          ? 620
          : type === 'omega'
            ? 520
            : type === 'void'
              ? 165
              : type === 'yokai'
                ? 260
                : type === 'shura'
                  ? 210
                  : type === 'lava'
                    ? 185
                    : 300;
    const endFreq = isSuper
      ? 720
      : type === 'storm'
        ? 1180
        : type === 'barrage'
          ? 980
          : type === 'omega'
            ? 1260
            : type === 'void'
              ? 640
              : type === 'yokai'
                ? 780
                : type === 'shura'
                  ? 680
                  : type === 'gale'
                    ? 780
                    : 580;
    const wave = type === 'gale' ? 'triangle' : type === 'storm' ? 'sine' : 'sawtooth';
    this.playTone(startFreq, 0.25, wave, isSuper ? 0.15 : 0.12, endFreq, 0);
    this.playTone(startFreq * 0.78, 0.22, 'square', isSuper ? 0.12 : 0.085, endFreq * 0.68, 0.055);
  }

  enemyCannon(type = 'gale', isSuper = false) {
    if (isSuper || type === 'super') {
      this.playTone(135, 0.58, 'sawtooth', 0.19, 38, 0);
      this.playTone(540, 0.36, 'square', 0.13, 120, 0.06);
      this.playTone(210, 0.42, 'sawtooth', 0.14, 48, 0.15);
    } else if (type === 'gale') {
      this.playTone(260, 0.34, 'triangle', 0.14, 740, 0);
      this.playTone(340, 0.3, 'sine', 0.12, 160, 0.09);
      this.playTone(420, 0.28, 'triangle', 0.11, 210, 0.19);
    } else if (type === 'lava') {
      this.playTone(145, 0.42, 'sawtooth', 0.16, 56, 0);
      this.playTone(210, 0.26, 'sawtooth', 0.13, 68, 0.12);
      this.playTone(175, 0.28, 'sawtooth', 0.13, 52, 0.23);
    } else if (type === 'storm') {
      this.playTone(1240, 0.32, 'sine', 0.13, 380, 0);
      this.playTone(620, 0.22, 'square', 0.12, 130, 0.06);
      this.playTone(1580, 0.24, 'triangle', 0.1, 660, 0.14);
    } else if (type === 'barrage') {
      this.playTone(980, 0.09, 'square', 0.11, 980, 0);
      this.playTone(760, 0.22, 'sawtooth', 0.13, 210, 0.08);
      this.playTone(680, 0.22, 'sawtooth', 0.12, 180, 0.165);
      this.playTone(580, 0.24, 'sawtooth', 0.12, 150, 0.25);
    } else if (type === 'void') {
      this.playTone(320, 0.38, 'sawtooth', 0.15, 72, 0);
      this.playTone(190, 0.32, 'triangle', 0.13, 52, 0.11);
      this.playTone(880, 0.26, 'sine', 0.12, 260, 0.22);
    } else if (type === 'yokai') {
      this.playTone(220, 0.42, 'sawtooth', 0.15, 76, 0);
      this.playTone(980, 0.24, 'square', 0.11, 320, 0.055);
      this.playTone(520, 0.3, 'triangle', 0.11, 140, 0.115);
    } else if (type === 'shura') {
      this.playTone(160, 0.44, 'sawtooth', 0.17, 54, 0);
      this.playTone(460, 0.24, 'sawtooth', 0.13, 140, 0.08);
      this.playTone(360, 0.28, 'square', 0.12, 95, 0.18);
    } else if (type === 'omega') {
      this.playTone(940, 0.24, 'sawtooth', 0.15, 220, 0);
      this.playTone(180, 0.48, 'sawtooth', 0.17, 46, 0.07);
      this.playTone(1320, 0.26, 'triangle', 0.12, 420, 0.16);
    } else {
      this.playTone(185, 0.42, 'sawtooth', 0.16, 52, 0);
      this.playTone(480, 0.24, 'square', 0.1, 145, 0.065);
    }
  }

  bossSpawn() {
    this.playTone(140, 0.55, 'sawtooth', 0.18, 55, 0);
    this.playTone(110, 0.5, 'square', 0.15, 45, 0.22);
  }

  bossBreak() {
    this.playTone(440, 0.12, 'triangle', 0.16, 880, 0);
    this.playTone(660, 0.14, 'triangle', 0.16, 1100, 0.09);
    this.playTone(880, 0.3, 'sawtooth', 0.14, 1560, 0.18);
  }

  knockback() {
    if (!this._canPlaySfx('knockback', 55)) return;
    this.playTone(260, 0.12, 'triangle', 0.12, 520);
  }

  possessChant() {
    // Eerie rising Japanese-scale spirit chime signaling 3-second possession chant
    this.playTone(440, 0.18, 'sine', 0.11, 587, 0);
    this.playTone(622, 0.22, 'triangle', 0.11, 466, 0.095);
    this.playTone(330, 0.28, 'sine', 0.09, 494, 0.21);
  }

  possessInterrupt() {
    // Crisp bright dispel chime when player interrupts the 3-second chant
    this.playTone(587, 0.1, 'triangle', 0.14, 988, 0);
    this.playTone(880, 0.16, 'sine', 0.13, 1318, 0.07);
  }

  possessSuccess() {
    // Dramatic eerie takeover chord when an allied mecha turns around!
    this.playTone(466, 0.24, 'sawtooth', 0.13, 196, 0);
    this.playTone(311, 0.28, 'square', 0.11, 138, 0.075);
    this.playTone(207, 0.36, 'sawtooth', 0.12, 92, 0.165);
  }

  airdrop() {
    this.playTone(587, 0.1, 'triangle', 0.13, 880, 0);
    this.playTone(880, 0.16, 'sine', 0.14, 1175, 0.09);
  }

  combineStart() {
    // Crisp metallic mecha latch-lock + rising hero energy surge
    this.playTone(220, 0.08, 'square', 0.14, 330, 0);
    this.playTone(330, 0.09, 'square', 0.14, 494, 0.09);
    this.playTone(440, 0.36, 'sawtooth', 0.12, 880, 0.19);
    this.playTone(659, 0.32, 'triangle', 0.14, 1046, 0.34);
  }

  combineFinish() {
    // Super-robot heroic arrival brass fanfare + impact boom
    this.playTone(130, 0.28, 'sawtooth', 0.16, 65, 0);
    this.playTone(523, 0.22, 'triangle', 0.16, null, 0);
    this.playTone(659, 0.22, 'triangle', 0.16, null, 0.07);
    this.playTone(784, 0.26, 'triangle', 0.17, null, 0.14);
    this.playTone(1046, 0.42, 'triangle', 0.19, null, 0.21);
  }

  victory() {
    const notes = [523, 659, 784, 1046];
    notes.forEach((n, i) => {
      this.playTone(n, 0.22, 'triangle', 0.15, null, i * 0.11);
    });
  }

  defeat() {
    const notes = [392, 349, 311, 261];
    notes.forEach((n, i) => {
      this.playTone(n, 0.25, 'sine', 0.12, null, i * 0.14);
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

  _refreshVoiceCache() {
    if (typeof window === 'undefined' || !window.speechSynthesis || typeof window.speechSynthesis.getVoices !== 'function') {
      return;
    }
    const voices = window.speechSynthesis.getVoices();
    if (!Array.isArray(voices) || voices.length === 0) return;
    this._voiceCache.zh = voices.find((v) => /zh[-_]tw/i.test(v.lang)) || voices.find((v) => /^zh/i.test(v.lang)) || null;
    this._voiceCache.en = voices.find((v) => /en[-_]us/i.test(v.lang)) || voices.find((v) => /^en/i.test(v.lang)) || null;
    this._voicesLoaded = true;
  }

  _getCachedVoice(lang) {
    if (typeof window === 'undefined' || !window.speechSynthesis) return null;
    if (!this._voicesBound) {
      this._voicesBound = true;
      const onChanged = () => this._refreshVoiceCache();
      if (typeof window.speechSynthesis.addEventListener === 'function') {
        window.speechSynthesis.addEventListener('voiceschanged', onChanged);
      } else {
        window.speechSynthesis.onvoiceschanged = onChanged;
      }
    }
    if (!this._voicesLoaded) {
      this._refreshVoiceCache();
    }
    return lang === 'en' ? this._voiceCache.en : this._voiceCache.zh;
  }

  speak(text, lang = 'zh') {
    if (!this.ttsEnabled || this.muted) return;
    const spoken = this.formatSpeechText(text, lang);
    if (!spoken) return;
    if (typeof window === 'undefined' || !window.speechSynthesis) return;
    const seq = ++this.speechSeq;
    try {
      if (this._activeUtterance) {
        this._activeUtterance.onend = null;
        this._activeUtterance.onerror = null;
        this._activeUtterance = null;
      }
      window.speechSynthesis.cancel();
      const estDurationMs = Math.max(850, spoken.length * 360 + 450);
      this.duckBgmForSpeech(estDurationMs);
      const u = new SpeechSynthesisUtterance(spoken);
      u.lang = lang === 'zh' ? 'zh-TW' : 'en-US';
      const picked = this._getCachedVoice(lang);
      if (picked) u.voice = picked;
      u.rate = lang === 'zh' ? 1.15 : 1.05;
      u.volume = 0.9;
      u.onend = () => {
        if (this.speechSeq === seq) {
          this._activeUtterance = null;
          this.restoreBgmFromSpeech();
        }
      };
      u.onerror = () => {
        if (this.speechSeq === seq) {
          this._activeUtterance = null;
          this.restoreBgmFromSpeech();
        }
      };
      this._activeUtterance = u;
      window.speechSynthesis.speak(u);
    } catch {
      if (this.speechSeq === seq) {
        this._activeUtterance = null;
        this.restoreBgmFromSpeech();
      }
    }
  }
}

export const sound = new SoundEngine();
