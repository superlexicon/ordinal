// Procedural WebAudio 3D Battlefield Sound Synthesizer & Spoken Radio Chief-of-Staff (v4.0)
// Zero external audio files required — works 100% offline on Desktop and Meta Quest 3!

export class BattleAudioEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.voiceEnabled = false;
    this.lastCannonAt = 0;
    this.lastSalvoAt = 0;
    this.lastChatterAt = 0;
    this.lastDroneAt = 0;
  }

  ensureContext() {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggleAudio() {
    this.enabled = !this.enabled;
    if (this.enabled) {
      this.ensureContext();
      this.playUiPing(980);
    } else if (window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    return this.enabled;
  }

  toggleVoice() {
    this.voiceEnabled = !this.voiceEnabled;
    if (this.voiceEnabled) {
      this.speak('AI Chief of Staff online.');
    } else if (window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    return this.voiceEnabled;
  }

  speak(text) {
    if (!this.enabled || !this.voiceEnabled || !window.speechSynthesis || !text) return;
    try {
      const clean = text.replace(/[^\w\s.,!%-]/g, '').trim();
      if (!clean) return;
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(clean);
      u.rate = 1.08;
      u.pitch = 0.96;
      u.volume = 0.85;
      window.speechSynthesis.speak(u);
    } catch (_) {}
  }

  playUiPing(freq = 880) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.35, now + 0.09);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  playVictoryChord(stars = 3) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = stars >= 3 ? [523.25, 659.25, 783.99, 1046.5] : [440, 554.37, 659.25];
    notes.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + i * 0.06);
      gain.gain.setValueAtTime(0.07, now + i * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.42);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + i * 0.06);
      osc.stop(now + i * 0.06 + 0.44);
    });
  }

  playSalvoBoom() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastSalvoAt < 0.65) return;
    this.lastSalvoAt = now;

    // Deep distant artillery sub-thump
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.exponentialRampToValueAtTime(26, now + 0.34);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.38);

    this._noiseBurst(0.28, 340, 'lowpass', 0.08);
  }

  playTankCannon() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastCannonAt < 0.48) return;
    this.lastCannonAt = now;
    this._noiseBurst(0.14, 780, 'bandpass', 0.07);
  }

  playSmokeWhoosh() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this._noiseBurst(0.45, 520, 'bandpass', 0.06);
  }

  triggerCombatTick(cues = {}) {
    this.playAmbientCombatTick({
      hasSalvo: !!cues.hasArtillery || !!cues.hasSamLaunch,
      hasArmorFire: !!cues.hasTankFire,
      hasRifleFire: !!cues.hasAutocannon,
    });
    const ctx = this.ctx;
    if (ctx && ctx.state === 'running' && cues.hasDroneBuzz && ctx.currentTime - this.lastDroneAt > 0.9 && Math.random() < 0.05) {
      this.lastDroneAt = ctx.currentTime;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(215, now);
      osc.frequency.linearRampToValueAtTime(260, now + 0.18);
      gain.gain.setValueAtTime(0.018, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.24);
    }
  }

  playAmbientCombatTick({ hasSalvo, hasArmorFire, hasRifleFire }) {
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (hasSalvo && Math.random() < 0.06) {
      this.playSalvoBoom();
    } else if (hasArmorFire && Math.random() < 0.07) {
      this.playTankCannon();
    } else if (hasRifleFire && now - this.lastChatterAt > 0.32 && Math.random() < 0.08) {
      this.lastChatterAt = now;
      this._noiseBurst(0.05, 1400, 'bandpass', 0.028);
    }
  }

  _noiseBurst(durationSec, filterHz, filterType, volume) {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const len = Math.max(256, Math.floor(ctx.sampleRate * durationSec));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.45));
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filt = ctx.createBiquadFilter();
    filt.type = filterType;
    filt.frequency.setValueAtTime(filterHz, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
    src.connect(filt).connect(gain).connect(ctx.destination);
    src.start(now);
  }
}
