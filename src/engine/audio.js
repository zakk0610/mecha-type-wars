// Procedural Web Audio API Sound Effects + Web Speech TTS Pronunciation

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.ttsEnabled = true;
  }

  ensureCtx() {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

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

  speak(text, lang = 'zh') {
    if (!this.ttsEnabled || this.muted) return;
    if (typeof window === 'undefined' || !window.speechSynthesis) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lang === 'zh' ? 'zh-TW' : 'en-US';
      u.rate = lang === 'zh' ? 1.15 : 1.05;
      u.volume = 0.85;
      window.speechSynthesis.speak(u);
    } catch {
      // Ignore TTS failures in restricted browsers
    }
  }
}

export const sound = new SoundEngine();
