// Procedural Web Audio API Sound Effects + 16-Bar Mario × Mega Man Chiptune BGM + Web Speech TTS Ducking
// Zero external audio assets; iPadOS / Safari audioSession & unlock ready; Node headless safe.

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
const BGM_VOLUME_BATTLE = 0.3;
const BGM_VOLUME_LOBBY = 0.22;
const DUCK_TARGET_GAIN = 0.24;

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.bgmEnabled = true;
    this.ttsEnabled = true;

    // Audio bus nodes & periodic waves (lazily created with AudioContext)
    this.waves = {};
    this.bgmMasterBus = null;
    this.echoSend = null;
    this.echoDelayL = null;
    this.echoDelayR = null;
    this.echoWetGain = null;
    this.bgmFilter = null;
    this.bgmDuckGain = null;
    this.bgmMasterGain = null;
    this.noiseBuffer = null;

    // BGM sequencer state
    this.bgmPlaying = false;
    this.bgmWantPlay = false;
    this.bgmTrackId = 'lobby';
    this.bgmMode = 'lobby'; // 'lobby' | 'battle' | 'pinch'
    this.bgmCombo = 0;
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
      return Math.min(5200, Math.round(track.baseCutoff * BGM_PINCH_CUTOFF_MULT));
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

  _createPulseWave(ctx, duty) {
    if (typeof ctx.createPeriodicWave !== 'function') return null;
    const harmonics = 28;
    const real = new Float32Array(harmonics + 1);
    const imag = new Float32Array(harmonics + 1);
    for (let n = 1; n <= harmonics; n++) {
      const lanczos = Math.sin((n * Math.PI) / harmonics) / ((n * Math.PI) / harmonics);
      imag[n] = (2 / (n * Math.PI)) * Math.sin(n * Math.PI * duty) * lanczos;
    }
    return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
  }

  _createNesTriangleWave(ctx) {
    if (typeof ctx.createPeriodicWave !== 'function') return null;
    const harmonics = 12;
    const real = new Float32Array(harmonics + 1);
    const imag = new Float32Array(harmonics + 1);
    for (let n = 1; n <= harmonics; n++) {
      if (n % 2 === 1) {
        const sign = ((n - 1) / 2) % 2 === 0 ? 1 : -1;
        imag[n] = (sign * 1.0) / (n * n);
      } else if (n === 2) {
        imag[n] = 0.14;
      }
    }
    return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
  }

  _createPanner(ctx, panValue = 0) {
    if (typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.setValueAtTime(panValue, ctx.currentTime);
      return p;
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(1.0, ctx.currentTime);
    return g;
  }

  _initBgmBus(ctx) {
    this.waves.pulse12 = this._createPulseWave(ctx, 0.125);
    this.waves.pulse25 = this._createPulseWave(ctx, 0.25);
    this.waves.pulse50 = this._createPulseWave(ctx, 0.5);
    this.waves.nesTri = this._createNesTriangleWave(ctx);

    this.bgmMasterBus = ctx.createGain();
    this.bgmMasterBus.gain.setValueAtTime(1.0, ctx.currentTime);

    // Classic tempo-synced stereo ping-pong echo (warm lowpassed)
    this.echoSend = ctx.createGain();
    this.echoSend.gain.setValueAtTime(1.0, ctx.currentTime);
    this.echoWetGain = ctx.createGain();
    this.echoWetGain.gain.setValueAtTime(0.18, ctx.currentTime);

    if (typeof ctx.createDelay === 'function') {
      this.echoDelayL = ctx.createDelay(1.0);
      this.echoDelayR = ctx.createDelay(1.0);
      this.echoDelayL.delayTime.setValueAtTime(0.28, ctx.currentTime);
      this.echoDelayR.delayTime.setValueAtTime(0.42, ctx.currentTime);

      const echoFbL = ctx.createGain();
      const echoFbR = ctx.createGain();
      echoFbL.gain.setValueAtTime(0.26, ctx.currentTime);
      echoFbR.gain.setValueAtTime(0.22, ctx.currentTime);

      const echoLP = ctx.createBiquadFilter();
      echoLP.type = 'lowpass';
      echoLP.frequency.setValueAtTime(2200, ctx.currentTime);

      const panL = this._createPanner(ctx, -0.52);
      const panR = this._createPanner(ctx, 0.52);

      this.echoSend.connect(echoLP);
      echoLP.connect(this.echoDelayL);
      this.echoDelayL.connect(echoFbL);
      echoFbL.connect(this.echoDelayR);
      this.echoDelayR.connect(echoFbR);
      echoFbR.connect(this.echoDelayL);
      this.echoDelayL.connect(panL);
      this.echoDelayR.connect(panR);
      panL.connect(this.echoWetGain);
      panR.connect(this.echoWetGain);
    }

    this.bgmFilter = ctx.createBiquadFilter();
    this.bgmFilter.type = 'lowpass';
    this.bgmFilter.frequency.setValueAtTime(this.getEffectiveCutoff(), ctx.currentTime);
    this.bgmFilter.Q.setValueAtTime(0.75, ctx.currentTime);

    this.bgmDuckGain = ctx.createGain();
    this.bgmDuckGain.gain.setValueAtTime(1.0, ctx.currentTime);

    this.bgmMasterGain = ctx.createGain();
    const initVol = this.bgmMode === 'lobby' ? BGM_VOLUME_LOBBY : BGM_VOLUME_BATTLE;
    this.bgmMasterGain.gain.setValueAtTime(this.muted || !this.bgmEnabled ? 0.0001 : initVol, ctx.currentTime);

    this.bgmMasterBus.connect(this.bgmFilter);
    this.echoWetGain.connect(this.bgmFilter);
    this.bgmFilter.connect(this.bgmDuckGain);

    if (typeof ctx.createDynamicsCompressor === 'function') {
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.setValueAtTime(-14, ctx.currentTime);
      comp.knee.setValueAtTime(12, ctx.currentTime);
      comp.ratio.setValueAtTime(4, ctx.currentTime);
      comp.attack.setValueAtTime(0.005, ctx.currentTime);
      comp.release.setValueAtTime(0.12, ctx.currentTime);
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
  }

  _applyBusParams(rampSec = 0.22) {
    if (!this.ctx || !this.bgmFilter || !this.bgmMasterGain) return;
    const now = this.ctx.currentTime;
    const track = BGM_TRACKS[this.bgmTrackId] || BGM_TRACKS.meadow;
    const targetCutoff = this.getEffectiveCutoff(track);
    const targetQ = this.bgmMode === 'pinch' ? 1.2 : 0.75;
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

      if (this.echoWetGain) {
        const echoMix = track.echoMix ?? 0.18;
        this.echoWetGain.gain.setTargetAtTime(echoMix, now, 0.08);
      }
      if (this.echoDelayL && this.echoDelayR) {
        const stepDur = 60 / this.getEffectiveBpm(track) / 4;
        const steps = track.echoSteps || 3;
        this.echoDelayL.delayTime.setTargetAtTime(stepDur * steps, now, 0.06);
        this.echoDelayR.delayTime.setTargetAtTime(stepDur * steps * 1.5, now, 0.06);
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

    // 1. Lead melody (25% / 50% pulse wave with filter snap, optional slide & vibrato, stereo echo)
    const leadEv = track.lead[step];
    if (leadEv && leadEv.midi > 0) {
      this._playRetroVoice({
        midi: leadEv.midi,
        time,
        dur: stepDur * (leadEv.gate || 1.5),
        wave: track.leadDuty || 'pulse25',
        gain: 0.2 * (leadEv.vel || 1),
        pan: -0.08,
        slide: leadEv.slide || 0,
        vibrato: Boolean(leadEv.vib),
        toEcho: true,
        pluckHz: isChorus ? 5000 : 4100,
      });
    }

    // 2. Dual-voice Harmony (activates in Chorus B, Pinch, or Combo >= 5)
    const harmEv = track.harmony?.[step];
    const harmEnabled = isChorus || isPinch || comboTier >= 1;
    if (harmEv && harmEv.midi > 0 && harmEnabled) {
      const harmVol = isChorus ? 0.13 : 0.1;
      this._playRetroVoice({
        midi: harmEv.midi,
        time,
        dur: stepDur * (harmEv.gate || 1.3),
        wave: track.harmDuty || 'pulse50',
        gain: harmVol,
        pan: 0.3,
        vibrato: Boolean(harmEv.vib),
        toEcho: true,
        pluckHz: 3500,
      });
    }

    // 3. 12.5% Pulse Sparkling Stereo Arpeggio (full 16ths at Combo >= 10 or Pinch; 8ths in Chorus / Combo >= 5)
    const arpMidi = track.arp?.[step] || 0;
    const playArp = arpMidi > 0 && (
      comboTier >= 2 || isPinch || ((comboTier >= 1 || isChorus) && step % 2 === 0)
    );
    if (playArp) {
      this._playRetroVoice({
        midi: arpMidi,
        time,
        dur: stepDur * 0.72,
        wave: track.arpDuty || 'pulse12',
        gain: (comboTier >= 2 || isPinch) ? 0.058 : 0.042,
        pan: (step % 2 === 0) ? -0.44 : 0.44,
        toEcho: false,
        pluckHz: 4400,
      });
    }

    // 4. NES Triangle Bouncy / Galloping Bass
    const bassEv = track.bass?.[step];
    if (bassEv && bassEv.midi > 0) {
      this._playBassVoice(bassEv.midi, time, stepDur * (bassEv.gate || 1.25), 0.27);
    }

    // 5. Expressive Retro Drums (Velocity Kick/Snare, Closed/Open Hat, Toms, Crash)
    const k = track.kick?.[step];
    const s = track.snare?.[step];
    const h = track.hat?.[step];
    const tm = track.tom?.[step];
    const cr = track.crash?.[step];

    if (k === 'K' || k === 'k') {
      const baseVol = k === 'K' ? 0.34 : 0.23;
      this._playKick(time, dest, isPinch ? baseVol * 1.1 : baseVol);
    }
    if (s === 'S' || s === 's') {
      const baseVol = s === 'S' ? 0.16 : 0.075;
      this._playSnare(time, dest, isPinch ? baseVol * 1.1 : baseVol);
    }
    if (h === 'x' || h === 'X' || h === 'o') {
      const open = h === 'o';
      const vol = h === 'X' ? 0.065 : open ? 0.062 : 0.042;
      this._playHat(time, dest, isPinch ? vol * 1.12 : vol, open);
    }
    if (tm === '3' || tm === '2' || tm === '1') {
      this._playTom(time, dest, Number(tm), 0.21);
    }
    if (cr === 'C') {
      this._playCrash(time, dest, 0.12);
    }
  }

  _playRetroVoice({ midi, time, dur, wave, gain, pan = 0, slide = 0, vibrato = false, toEcho = false, pluckHz = 4000 }) {
    const freq = midiToFreq(midi);
    if (!freq || !this.ctx || !this.bgmMasterBus) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    if (this.waves[wave]) {
      osc.setPeriodicWave(this.waves[wave]);
    } else {
      osc.type = wave === 'pulse12' || wave === 'pulse25' || wave === 'pulse50' ? 'square' : wave;
    }

    if (slide !== 0) {
      const startFreq = midiToFreq(midi + slide);
      osc.frequency.setValueAtTime(startFreq, time);
      osc.frequency.exponentialRampToValueAtTime(freq, time + 0.028);
    } else {
      osc.frequency.setValueAtTime(freq, time);
    }

    // Natural delayed vibrato on sustained hero notes
    if (vibrato && dur > 0.22) {
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(5.8, time);
      lfoGain.gain.setValueAtTime(0.0001, time);
      lfoGain.gain.setValueAtTime(0.0001, time + 0.11);
      lfoGain.gain.linearRampToValueAtTime(freq * 0.008, time + 0.24);
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      lfo.start(time);
      lfo.stop(time + dur + 0.04);
    }

    const vFilter = ctx.createBiquadFilter();
    vFilter.type = 'lowpass';
    vFilter.frequency.setValueAtTime(pluckHz, time);
    vFilter.frequency.exponentialRampToValueAtTime(Math.max(1200, pluckHz * 0.55), time + Math.min(0.18, dur));

    const env = ctx.createGain();
    const atk = 0.007;
    const holdEnd = Math.max(time + atk + 0.015, time + dur * 0.78);
    const stopAt = time + Math.max(0.045, dur) + 0.02;
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(gain, time + atk);
    env.gain.setTargetAtTime(gain * 0.68, time + atk, 0.045);
    env.gain.setValueAtTime(gain * 0.62, holdEnd);
    env.gain.exponentialRampToValueAtTime(0.0001, stopAt);

    const panner = this._createPanner(ctx, pan);

    osc.connect(vFilter);
    vFilter.connect(env);
    env.connect(panner);
    panner.connect(this.bgmMasterBus);
    if (toEcho && this.echoSend) panner.connect(this.echoSend);

    osc.start(time);
    osc.stop(stopAt + 0.01);
  }

  _playBassVoice(midi, time, dur, gain) {
    const freq = midiToFreq(midi);
    if (!freq || !this.ctx || !this.bgmMasterBus) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    if (this.waves.nesTri) {
      osc.setPeriodicWave(this.waves.nesTri);
    } else {
      osc.type = 'triangle';
    }
    osc.frequency.setValueAtTime(freq, time);

    const env = ctx.createGain();
    const stopAt = time + Math.max(0.05, dur) + 0.015;
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(gain, time + 0.005);
    env.gain.setValueAtTime(gain * 0.85, time + Math.max(0.02, dur * 0.7));
    env.gain.exponentialRampToValueAtTime(0.0001, stopAt);

    osc.connect(env);
    env.connect(this.bgmMasterBus);
    osc.start(time);
    osc.stop(stopAt + 0.01);
  }

  _playKick(time, dest, vol) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(165, time);
    osc.frequency.exponentialRampToValueAtTime(44, time + 0.1);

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
      filter.frequency.setValueAtTime(1950, time);
      filter.Q.setValueAtTime(0.95, time);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(vol, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.12);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      src.start(time);
      src.stop(time + 0.13);
    }

    const body = this.ctx.createOscillator();
    const bodyGain = this.ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(215, time);
    body.frequency.exponentialRampToValueAtTime(105, time + 0.065);
    bodyGain.gain.setValueAtTime(vol * 0.65, time);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, time + 0.08);

    body.connect(bodyGain);
    bodyGain.connect(dest);
    body.start(time);
    body.stop(time + 0.09);
  }

  _playHat(time, dest, vol, open = false) {
    if (!this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(open ? 6200 : 7600, time);

    const decay = open ? 0.14 : 0.038;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + decay);

    const pan = this._createPanner(this.ctx, 0.22);
    src.connect(hp);
    hp.connect(gain);
    gain.connect(pan);
    pan.connect(dest);
    src.start(time);
    src.stop(time + decay + 0.01);
  }

  _playTom(time, dest, level, vol) {
    const freqs = { 3: [290, 145, -0.25], 2: [215, 108, 0.05], 1: [155, 72, 0.3] };
    const [f0, f1, p] = freqs[level] || freqs[2];
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const pan = this._createPanner(this.ctx, p);
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(f0, time);
    osc.frequency.exponentialRampToValueAtTime(f1, time + 0.11);
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.13);

    osc.connect(gain);
    gain.connect(pan);
    pan.connect(dest);
    osc.start(time);
    osc.stop(time + 0.14);
  }

  _playCrash(time, dest, vol) {
    if (!this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(4200, time);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.0008, time + 0.52);

    const pan = this._createPanner(this.ctx, -0.18);
    src.connect(hp);
    hp.connect(gain);
    gain.connect(pan);
    pan.connect(dest);
    src.start(time);
    src.stop(time + 0.56);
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

  slash() {
    this.playTone(760, 0.09, 'sawtooth', 0.09, 210);
    setTimeout(() => this.playTone(520, 0.06, 'triangle', 0.07, 150), 30);
  }

  shieldHit() {
    this.playTone(240, 0.09, 'triangle', 0.1, 110);
  }

  sniperKill(combo = 1) {
    const base = 360 + Math.min(combo, 12) * 28;
    this.playTone(base, 0.11, 'sawtooth', 0.14, base * 1.65);
    setTimeout(() => this.playTone(150, 0.18, 'sawtooth', 0.14, 48), 35);
    setTimeout(() => this.playTone(base * 1.5, 0.13, 'triangle', 0.12, base * 2.1), 65);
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
      const voices = typeof window.speechSynthesis.getVoices === 'function' ? window.speechSynthesis.getVoices() : [];
      if (voices.length > 0) {
        const picked = lang === 'zh'
          ? voices.find((v) => /zh[-_]tw/i.test(v.lang)) || voices.find((v) => /^zh/i.test(v.lang))
          : voices.find((v) => /en[-_]us/i.test(v.lang)) || voices.find((v) => /^en/i.test(v.lang));
        if (picked) u.voice = picked;
      }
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
