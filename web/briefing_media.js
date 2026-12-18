// ============================================================================
// ORDINAL × CARDINAL v10.4 — Photorealistic 2.5D Digital-Human Video &
// 24 kHz Studio Neural Voice Briefing & After-Action Review Engine
//
// Eliminates robotic speech & robotic cutout animation via:
//   1. Full-range 24 kHz Neural Human Voices (`en-SG-WayneNeural`,
//      `en-US-AndrewMultilingualNeural`, `en-US-AvaMultilingualNeural`,
//      `en-GB-RyanNeural` + local offline `Kokoro-82M` ONNX) with zero tinny filters.
//   2. Millisecond word-boundary & phonetic viseme timelines (`rest`/`M-B-P`,
//      `open`, `narrow`, `round`) coarticulated with smooth muscle damping.
//   3. 478-landmark skull-aligned multi-viseme & closed-eyelid blink patch atlases
//      composited over separated Officer Foreground + War-Room Background layers
//      for true 2.5D head-nod/tilt camera parallax and natural human eye-blinks.
// ============================================================================

const OFFICER_PROFILES = {
  neutral_saf_cmdr: {
    key: 'neutral_saf_cmdr',
    rigKey: 'saf_cmdr',
    rankName: 'LTG K. W. Tan',
    billet: 'Joint Force Commander · Joint Operations Command',
    accentColor: '#34d399',
    voiceProfile: 'neutral_cmdr',
    isSingaporeVoice: false,
    rateWpm: 168,
    pitch: 0.97,
  },
  neutral_cmdr: {
    key: 'neutral_cmdr',
    rigKey: 'coalition_cmdr',
    rankName: 'GEN M. H. Vance',
    billet: 'Commanding General · Joint Task Force',
    accentColor: '#38bdf8',
    voiceProfile: 'neutral_cmdr',
    isSingaporeVoice: false,
    rateWpm: 168,
    pitch: 0.97,
  },
  neutral_aar_victory: {
    key: 'neutral_aar_victory',
    rigKey: 'aar_victory',
    rankName: 'GEN E. R. Chen',
    billet: 'Chief of Directing Staff · Command Review',
    accentColor: '#34d399',
    voiceProfile: 'neutral_aar_victory',
    isSingaporeVoice: false,
    rateWpm: 170,
    pitch: 1.0,
  },
  neutral_aar_defeat: {
    key: 'neutral_aar_defeat',
    rigKey: 'aar_defeat',
    rankName: 'GEN R. D. Kowalski',
    billet: 'Senior Reviewing General · Operations Debrief',
    accentColor: '#f87171',
    voiceProfile: 'neutral_aar_defeat',
    isSingaporeVoice: false,
    rateWpm: 164,
    pitch: 0.96,
  },
  saf_cmdr: {
    key: 'saf_cmdr',
    rigKey: 'saf_cmdr',
    rankName: 'LTG K. W. Tan',
    billet: 'Joint Force Commander · Combined Joint Task Force',
    accentColor: '#34d399',
    voiceProfile: 'saf_cmdr',
    isSingaporeVoice: true,
    rateWpm: 176,
    pitch: 0.96,
  },
  saf_cmdr_ind: {
    key: 'saf_cmdr_ind',
    rigKey: 'saf_cmdr',
    rankName: 'BG R. Krishnan',
    billet: 'Joint Operations Commander · Combined Joint Task Force',
    accentColor: '#34d399',
    voiceProfile: 'saf_cmdr_ind',
    isSingaporeVoice: true,
    rateWpm: 174,
    pitch: 0.96,
  },
  sg_aar_victory: {
    key: 'sg_aar_victory',
    rigKey: 'aar_victory',
    rankName: 'MG E. R. Tan',
    billet: 'Chief of Directing Staff · Joint Command & Staff College',
    accentColor: '#34d399',
    voiceProfile: 'sg_aar_victory',
    isSingaporeVoice: true,
    rateWpm: 174,
    pitch: 0.99,
  },
  sg_aar_defeat: {
    key: 'sg_aar_defeat',
    rigKey: 'aar_defeat',
    rankName: 'LG R. Krishnan',
    billet: 'Senior Reviewing General · Joint Operations Review Board',
    accentColor: '#f87171',
    voiceProfile: 'sg_aar_defeat',
    isSingaporeVoice: true,
    rateWpm: 168,
    pitch: 0.94,
  },
  coalition_cmdr: {
    key: 'coalition_cmdr',
    rigKey: 'coalition_cmdr',
    rankName: 'GEN M. H. Vance',
    billet: 'Commanding General · Joint Task Force',
    accentColor: '#38bdf8',
    voiceProfile: 'coalition_cmdr',
    isSingaporeVoice: false,
    rateWpm: 166,
    pitch: 0.95,
  },
  aar_victory: {
    key: 'aar_victory',
    rigKey: 'aar_victory',
    rankName: 'GEN E. R. Chen',
    billet: 'Chief of Directing Staff · Command Review',
    accentColor: '#34d399',
    voiceProfile: 'aar_victory',
    isSingaporeVoice: false,
    rateWpm: 168,
    pitch: 1.0,
  },
  aar_defeat: {
    key: 'aar_defeat',
    rigKey: 'aar_defeat',
    rankName: 'GEN R. D. Kowalski',
    billet: 'Senior Reviewing General · Operations Debrief',
    accentColor: '#f87171',
    voiceProfile: 'aar_defeat',
    isSingaporeVoice: false,
    rateWpm: 158,
    pitch: 0.92,
  },
};

const RIG_KEYS = ['saf_cmdr', 'coalition_cmdr', 'aar_victory', 'aar_defeat'];

const assetBundleCache = new Map();
let rigsMetadataPromise = null;
let rigsMetadata = null;

function ensureRigsLoaded() {
  if (!rigsMetadataPromise) {
    rigsMetadataPromise = fetch('/assets/officers/officer_rigs.json')
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        rigsMetadata = data;
        return data;
      })
      .catch(() => null);
  }
  return rigsMetadataPromise;
}

function loadImg(url) {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = url;
  return img;
}

function getOfficerAssets(key) {
  if (!assetBundleCache.has(key)) {
    assetBundleCache.set(key, {
      fallback: loadImg(`/assets/officers/officer_${key}.jpg`),
      bg: loadImg(`/assets/officers/${key}_bg.jpg`),
      fg: loadImg(`/assets/officers/${key}_fg.webp`),
      atlas: loadImg(`/assets/officers/${key}_atlas.webp`),
    });
  }
  return assetBundleCache.get(key);
}

function preloadAllOfficers() {
  ensureRigsLoaded();
  RIG_KEYS.forEach(k => getOfficerAssets(k));
}

function formatSpokenHClock(signChar, hours, mins, secs, hWord) {
  const dir = signChar === '-' ? 'minus' : 'plus';
  const h = Math.max(0, Number(hours) || 0);
  const m = Math.max(0, Number(mins) || 0);
  const s = Math.max(0, Number(secs) || 0);
  if (h === 0 && m === 0 && s === 0) {
    return `${hWord}-Hour`;
  }
  const parts = [];
  if (h > 0) parts.push(`${h} ${h === 1 ? 'hour' : 'hours'}`);
  if (m > 0) parts.push(`${m} ${m === 1 ? 'minute' : 'minutes'}`);
  if (s > 0 && h === 0) parts.push(`${s} ${s === 1 ? 'second' : 'seconds'}`);
  return `${hWord} ${dir} ${parts.join(' ')}`;
}

/**
 * Normalizes military text into natural, conversational spoken English
 * (with authentic Singaporean SAF / Straits phonetics and strict H-Hour = Hours military notation).
 */
export function normalizeMilitarySpeechText(rawText, isSingaporeVoice = false) {
  if (!rawText) return '';
  let s = String(rawText)
    .replace(/[\u{1F1E6}-\u{1F1FF}]/gu, '')
    .replace(/[\u{1F300}-\u{1FAFF}]/gu, '')
    .replace(/[\u{2600}-\u{27BF}]/gu, '')
    .replace(/[★☆▾▸•·]/g, ' ')
    .replace(/[—–]/g, ', ')
    .replace(/&amp;/g, ' and ')
    .replace(/<[^>]*>/g, ' ');

  const hWord = isSingaporeVoice ? 'Haitch' : 'H';
  // 1. H+HH:MM:SS or H-HH:MM:SS (Hours : Minutes : Seconds)
  s = s.replace(/\bH([+-])(\d+):(\d{2}):(\d{2})\b/gi, (_, sign, hh, mm, ss) =>
    formatSpokenHClock(sign, hh, mm, ss, hWord)
  );
  // 2. H+HH:MM or H-HH:MM (Hours : Minutes — in military H-Hour notation, first field is ALWAYS hours!)
  s = s.replace(/\bH([+-])(\d+):(\d{2})\b/gi, (_, sign, hh, mm) =>
    formatSpokenHClock(sign, hh, mm, 0, hWord)
  );
  // 3. Explicit H+01h30m / H+2h 15m
  s = s.replace(/\bH([+-])(\d+)\s*(?:h|hr|hrs)\s*(\d+)\s*(?:m|min|mins)\b/gi, (_, sign, hh, mm) =>
    formatSpokenHClock(sign, hh, mm, 0, hWord)
  );
  // 4. Explicit minutes-only suffix: H+15m / H-5min
  s = s.replace(/\bH([+-])(\d+)\s*(?:m|min|mins)\b/gi, (_, sign, mm) =>
    formatSpokenHClock(sign, 0, mm, 0, hWord)
  );
  // 5. Explicit seconds-only suffix: H+72s / H-30s
  s = s.replace(/\bH([+-])(\d+)\s*(?:s|sec|secs)\b/gi, (_, sign, ss) =>
    formatSpokenHClock(sign, 0, 0, ss, hWord)
  );
  // 6. Bare H+89 or H+12h / H+2hr (ALWAYS Hours after H-Hour!)
  s = s.replace(/\bH([+-])(\d+)\s*(?:h|hr|hrs|hours?)?\b/gi, (_, sign, hh) =>
    formatSpokenHClock(sign, hh, 0, 0, hWord)
  );
  s = s.replace(/\bH-Hour\b/gi, `${hWord}-Hour`);
  s = s.replace(/\b(\d+(?:\.\d+)?)\s*[×x]\b/gi, '$1 times');
  s = s.replace(/\b([1-9]):([1-9])\b/g, '$1 to $2');
  s = s.replace(/\bOP\s+([A-Z][A-Z0-9]*)/g, (_, w) => `Operation ${w.charAt(0)}${w.slice(1).toLowerCase()}`);
  s = s.replace(/\bOBJ\s+/g, 'Objective ');
  s = s.replace(/\bFms\b/g, 'formations');
  s = s.replace(/\bBde\b/gi, 'Brigade');
  s = s.replace(/\bBdes\b/gi, 'Brigades');
  s = s.replace(/\bDiv\b/gi, 'Division');
  s = s.replace(/\bRegt\b/gi, 'Regiment');
  s = s.replace(/\bSqdn\b/gi, 'Squadron');
  s = s.replace(/\bSBF\b/g, 'support by fire');
  s = s.replace(/\bMSR\b/g, 'main supply route');
  s = s.replace(/\bQRF\b/g, 'quick reaction force');
  s = s.replace(/\bIADS\b/g, 'air defence network');
  s = s.replace(/\bSHORAD\b/g, 'short-range air defence');
  s = s.replace(/\bA2\/AD\b/g, 'anti-access defence');
  s = s.replace(/\bMLRS\b/g, 'rocket artillery');
  s = s.replace(/\bHIMARS\b/gi, 'High-Mars');
  s = s.replace(/\bPrSM\b/g, 'precision strike missiles');
  s = s.replace(/\bASTROS\s*II\b/gi, 'Astros rockets');
  s = s.replace(/\bPT-91M\b/gi, 'P T ninety-one armour');
  s = s.replace(/\bF-35B\b/gi, 'F thirty-five B');
  s = s.replace(/\bCH-47F\b/gi, 'Chinook');
  s = s.replace(/\bAH-64D\b/gi, 'Apache');
  s = s.replace(/\bATGM\b/g, 'anti-tank missile');
  s = s.replace(/\bATGMs\b/g, 'anti-tank missiles');
  s = s.replace(/\bSEAD\b/g, 'air-defence suppression');
  s = s.replace(/\bEMCON\b/g, 'radar silence');
  s = s.replace(/\bNVG\b/g, 'night vision');
  s = s.replace(/\bMUM-T\b/g, 'unmanned drone');
  s = s.replace(/\bMRCV\b/g, 'M R C V mothership');
  s = s.replace(/\bJB\b/g, 'Johor Bahru');
  s = s.replace(/\bSGP\b/g, 'Singapore');
  s = s.replace(/\bMYS\b/g, 'Malaysia');
  if (isSingaporeVoice) {
    s = s.replace(/\bTanjung\b/gi, 'Tanjong');
    s = s.replace(/\brecce\b/gi, 'rekki');
    s = s.replace(/\breconnaissance\b/gi, 'rekki');
    s = s.replace(/\bSAF\b/g, 'S A F');
    s = s.replace(/\bRSN\b/g, 'R S N');
    s = s.replace(/\bRSAF\b/g, 'R S A F');
    s = s.replace(/\bDIS\b/g, 'D I S');
    s = s.replace(/\bSAR\b/g, 'S A R');
    s = s.replace(/\bSIR\b/g, 'S I R');
    s = s.replace(/\barmor\b/g, 'armour');
    s = s.replace(/\barmored\b/g, 'armoured');
    s = s.replace(/\bdefense\b/g, 'defence');
  }
  // Remove parenthetical technical numbers like "(+28s C2 delay)" or "(-72% ATGM fire)" that sound robotic aloud
  s = s.replace(/\(\s*[+-]?\d+[^)]{0,24}\)/g, '');
  s = s.replace(/\s+([.,;:!?])/g, '$1');
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

/**
 * Client-side phonetic viseme fallback when running untethered offline on Quest 3 Android TTS.
 */
function buildFallbackVisemesFromText(cleanText, totalDurSec) {
  const tokenMatches = [];
  const rx = /\S+/g;
  let m;
  while ((m = rx.exec(cleanText)) !== null) {
    tokenMatches.push({ rawW: m[0], charStart: m.index, charEnd: m.index + m[0].length });
  }
  if (!tokenMatches.length) return { words: [], visemes: [{ t: 0, v: 'rest', w: 0 }] };
  const totalChars = Math.max(1, tokenMatches.reduce((a, tk) => a + tk.rawW.length + (/[.,;!?]$/.test(tk.rawW) ? 4 : 1), 0));
  let cur = 0.08;
  const usable = Math.max(1.0, totalDurSec - 0.2);
  const visemes = [{ t: 0, v: 'rest', w: 0 }];
  const wordOut = [];

  for (const tk of tokenMatches) {
    const rawW = tk.rawW;
    const hasPause = /[.,;!?]$/.test(rawW);
    const w = rawW.replace(/[^a-zA-Z0-9']/g, '').toLowerCase();
    const slot = usable * ((rawW.length + (hasPause ? 4 : 1)) / totalChars);
    const wDur = Math.max(0.08, slot * (hasPause ? 0.65 : 0.88));
    if (w) {
      wordOut.push({
        t: cur,
        d: wDur,
        w,
        charStart: tk.charStart,
        charEnd: tk.charEnd,
        stress: Math.min(1.0, 0.42 + w.length * 0.07),
      });
      const steps = Math.min(4, Math.max(1, Math.ceil(w.length / 2.4)));
      for (let s = 0; s < steps; s++) {
        const sub = w.slice(Math.floor((s * w.length) / steps), Math.floor(((s + 1) * w.length) / steps));
        let vk = 'narrow';
        let vw = 0.56;
        if (/[mbp]/.test(sub)) { vk = 'rest'; vw = 0.0; }
        else if (/oo|ou|ow|w|u|or/.test(sub)) { vk = 'round'; vw = 0.78; }
        else if (/[ao]/.test(sub)) { vk = 'open'; vw = 0.84; }
        visemes.push({ t: cur + (s / steps) * wDur, v: vk, w: vw });
      }
    }
    if (hasPause) {
      visemes.push({ t: cur + wDur + 0.03, v: 'rest', w: 0.0 });
    }
    cur += slot;
  }
  visemes.push({ t: totalDurSec, v: 'rest', w: 0.0 });
  return { words: wordOut, visemes };
}

function base64ToArrayBuffer(b64) {
  const bin = atob(b64);
  const len = bin.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

export class CommandVideoBriefingEngine {
  constructor() {
    preloadAllOfficers();
    this.audioCtx = null;
    this.analyser = null;
    this.timeData = null;
    this.activeSource = null;
    this.keepAliveNode = null;
    this.htmlAudioEl = null;
    this.audioBlobUrl = null;
    this.usingHtmlAudio = false;
    this.waitingForAudioUnlock = false;
    this.recordDest = null;

    // Offscreen 640x480 compositor for seamless foreground + viseme + blink blending
    this.compCanvas = document.createElement('canvas');
    this.compCanvas.width = 640;
    this.compCanvas.height = 480;
    this.compCtx = this.compCanvas.getContext('2d');

    this.canvas = null;
    this.ctx2d = null;
    this.subtitleEl = null;
    this.statusEl = null;
    this.playBtnEl = null;

    this.currentSpec = null;
    this.isPlaying = false;
    this.isPaused = false;
    this.usingDecodedAudio = false;
    this.audioBuffer = null;
    this.segPromises = [];
    this.segBundles = [];
    this.activeSegIdx = 0;
    this.overallProgressFrac = 0;
    this.visemeTimeline = [];
    this.wordTimeline = [];

    this.bufferOffsetSec = 0;
    this.playStartedCtxTime = 0;
    this.playStartedPerfMs = 0;
    this.totalDurationSec = 10.0;
    this.elapsedSec = 0;
    this.lastFramePerfMs = 0;

    // Smooth human articulatory & prosodic state variables
    this.wOpen = 0;
    this.wNarrow = 0;
    this.wRound = 0;
    this.wBlink = 0;
    this.headNodPx = 0;
    this.headTiltRad = 0;
    this.headSwayPx = 0;
    this.nextBlinkAtSec = 1.8;
    this.blinkStartSec = -10;

    this.rafId = 0;
    this.sessionToken = 0;
    this.mediaRecorder = null;
    this.recordedChunks = [];

    this.autoVoiceEnabled = true;
    this.voicePreference = 'neutral';
    try {
      const saved = localStorage.getItem('cardinal_briefing_autovoice');
      if (saved === '0') this.autoVoiceEnabled = false;
      const savedVoice = localStorage.getItem('cardinal_briefing_voice_v107');
      if (savedVoice) this.voicePreference = savedVoice;
    } catch (_) {}

    // Permanently unlock WebAudio on the user's very first tap/click/key anywhere in the app
    // so async Storyline fetches & end-of-battle AAR briefings play immediately with full sound!
    if (typeof window !== 'undefined') {
      const onGesture = () => this.unlockAudioContextFromGesture();
      ['pointerdown', 'touchstart', 'mousedown', 'click', 'keydown'].forEach(evt => {
        window.addEventListener(evt, onGesture, { capture: true, passive: true });
      });
      window.onOrdinalNativeTtsRange = (charStart, charEnd) => {
        this.onNativeTtsWordBoundary(Number(charStart) || 0, Number(charEnd) || 0);
      };
      window.onOrdinalNativeTtsDone = () => {
        if (this.isPlaying && !this.usingDecodedAudio) {
          this.finishTransmission(this.sessionToken);
        }
      };
    }
  }

  onNativeTtsWordBoundary(charStart, _charEnd) {
    if (!this.isPlaying || this.usingDecodedAudio || !this.wordTimeline || !this.wordTimeline.length) {
      return;
    }
    let best = null;
    let bestDist = 1e9;
    for (let i = 0; i < this.wordTimeline.length; i++) {
      const w = this.wordTimeline[i];
      if (typeof w.charStart === 'number') {
        const d = Math.abs(w.charStart - charStart);
        if (d < bestDist) {
          bestDist = d;
          best = w;
        }
      }
    }
    if (best && bestDist <= 18) {
      // Phase-lock viseme clock directly to Quest 3 Android UtteranceProgressListener.onRangeStart word boundary!
      this.playStartedPerfMs = performance.now() - best.t * 1000.0;
      this.elapsedSec = best.t;
    }
  }

  setAutoVoiceEnabled(enabled) {
    this.autoVoiceEnabled = !!enabled;
    try {
      localStorage.setItem('cardinal_briefing_autovoice', this.autoVoiceEnabled ? '1' : '0');
    } catch (_) {}
  }

  setVoicePreference(pref) {
    this.voicePreference = pref || 'neutral';
    try {
      localStorage.setItem('cardinal_briefing_voice_v107', this.voicePreference);
    } catch (_) {}
  }

  isSingaporeVoiceActive(_blueNationCode) {
    return (
      this.voicePreference === 'saf_cmdr' ||
      this.voicePreference === 'saf_cmdr_ind' ||
      this.voicePreference === 'sg_aar_victory'
    );
  }

  ensureAudioContext() {
    if (!this.audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) {
        this.audioCtx = new Ctx();
        this.analyser = this.audioCtx.createAnalyser();
        this.analyser.fftSize = 256;
        this.analyser.smoothingTimeConstant = 0.55;
        this.timeData = new Uint8Array(this.analyser.fftSize);
      }
    }
    if (this.audioCtx && !this.keepAliveNode) {
      try {
        // Zero-gain keep-alive prevents mobile Chromium / Quest WebView from auto-suspending
        // AudioContext during async network TTS fetches or multi-minute battles before AAR!
        const zeroGain = this.audioCtx.createGain();
        zeroGain.gain.value = 0.0;
        zeroGain.connect(this.audioCtx.destination);
        if (typeof this.audioCtx.createConstantSource === 'function') {
          const cs = this.audioCtx.createConstantSource();
          cs.offset.value = 0.0;
          cs.connect(zeroGain);
          cs.start(0);
          this.keepAliveNode = cs;
        }
      } catch (_) {}
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  unlockAudioContextFromGesture() {
    const ctx = this.ensureAudioContext();
    if (ctx) {
      if (ctx.state !== 'running') {
        try {
          const silentBuf = ctx.createBuffer(1, 1, 22050);
          const s = ctx.createBufferSource();
          s.buffer = silentBuf;
          s.connect(ctx.destination);
          s.start(0);
        } catch (_) {}
        ctx.resume().catch(() => {});
      }
    }
    if (this.waitingForAudioUnlock && this.currentSpec && !this.isPlaying) {
      this.waitingForAudioUnlock = false;
      const token = ++this.sessionToken;
      this.startPlayback(token);
    }
  }

  stopAudioOnly() {
    if (this.activeSource) {
      try {
        this.activeSource.onended = null;
        this.activeSource.stop();
        this.activeSource.disconnect();
      } catch (_) {}
      this.activeSource = null;
    }
    if (this.htmlAudioEl) {
      try {
        this.htmlAudioEl.onended = null;
        this.htmlAudioEl.pause();
        this.htmlAudioEl.removeAttribute('src');
      } catch (_) {}
      this.htmlAudioEl = null;
    }
    this.usingHtmlAudio = false;
    if (window.OrdinalQuestBridge && typeof window.OrdinalQuestBridge.stopBriefing === 'function') {
      try { window.OrdinalQuestBridge.stopBriefing(); } catch (_) {}
    }
    if (window.speechSynthesis) {
      try { window.speechSynthesis.cancel(); } catch (_) {}
    }
  }

  stop() {
    this.sessionToken++;
    this.stopAudioOnly();
    this.isPlaying = false;
    this.isPaused = false;
    this.wOpen = 0;
    this.wNarrow = 0;
    this.wRound = 0;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try { this.mediaRecorder.stop(); } catch (_) {}
    }
    this.syncControlButtons();
  }

  selectOfficerProfile(mode, blueNationCode, isVictory = true) {
    const pref = this.voicePreference || 'neutral';
    if (pref === 'saf_cmdr_ind') {
      if (mode === 'aar') {
        return isVictory
          ? { ...OFFICER_PROFILES.sg_aar_victory, voiceProfile: 'saf_cmdr_ind', rankName: 'BG R. Krishnan', rigKey: 'saf_cmdr' }
          : OFFICER_PROFILES.sg_aar_defeat;
      }
      return OFFICER_PROFILES.saf_cmdr_ind;
    }
    if (pref === 'saf_cmdr') {
      if (mode === 'aar') {
        return isVictory
          ? { ...OFFICER_PROFILES.saf_cmdr, billet: 'Chief Reviewing Officer · Joint Command & Staff College' }
          : { ...OFFICER_PROFILES.saf_cmdr, rigKey: 'aar_defeat', accentColor: '#f87171', billet: 'Senior Reviewing General · Joint Operations Review Board' };
      }
      return OFFICER_PROFILES.saf_cmdr;
    }
    if (pref === 'sg_aar_victory') {
      return {
        ...OFFICER_PROFILES.sg_aar_victory,
        accentColor: mode === 'aar' && !isVictory ? '#f87171' : '#34d399',
      };
    }
    if (pref === 'coalition') {
      if (mode === 'aar') {
        return isVictory ? OFFICER_PROFILES.aar_victory : OFFICER_PROFILES.aar_defeat;
      }
      return OFFICER_PROFILES.coalition_cmdr;
    }

    // Default: Clean Neutral-Accent Studio Voice (`neutral`)
    if (mode === 'aar') {
      return isVictory ? OFFICER_PROFILES.neutral_aar_victory : OFFICER_PROFILES.neutral_aar_defeat;
    }
    const b = String(blueNationCode || '').toUpperCase();
    if (b === 'SGP' || b === 'MYS' || b === 'TWN' || b === 'KOR' || b === 'JPN') {
      return OFFICER_PROFILES.neutral_saf_cmdr;
    }
    return OFFICER_PROFILES.neutral_cmdr;
  }

  async loadAndPlay(spec) {
    this.stop();
    const myToken = ++this.sessionToken;
    await ensureRigsLoaded();
    if (myToken !== this.sessionToken) return;

    this.canvas = spec.canvas;
    this.ctx2d = this.canvas ? this.canvas.getContext('2d') : null;
    this.subtitleEl = spec.subtitleEl || null;
    this.statusEl = spec.statusEl || null;
    this.playBtnEl = spec.playBtnEl || null;

    const prof = this.selectOfficerProfile(spec.mode, spec.blueNationCode, spec.isVictory);
    getOfficerAssets(prof.rigKey || prof.key);

    const isSgVoice = !!prof.isSingaporeVoice;
    const segments = (spec.segments || []).filter(s => s && s.spokenText);
    const fullSpoken = segments.map(s => normalizeMilitarySpeechText(s.spokenText, isSgVoice)).filter(Boolean).join(' ');

    const totalChars = Math.max(1, segments.reduce((acc, s) => acc + (s.spokenText?.length || 10), 0));
    let cursorFrac = 0;
    const timedSegments = segments.map((s, idx) => {
      const span = idx === segments.length - 1
        ? (1.0 - cursorFrac)
        : Math.max(0.15, (s.spokenText?.length || 10) / totalChars);
      const item = {
        ...s,
        cleanText: normalizeMilitarySpeechText(s.spokenText, isSgVoice),
        startFrac: cursorFrac,
        endFrac: Math.min(1.0, cursorFrac + span),
      };
      cursorFrac = item.endFrac;
      return item;
    });

    const estSec = Math.max(5.5, (fullSpoken.split(/\s+/).length / (prof.rateWpm / 60.0)) + 0.8);
    const fb = buildFallbackVisemesFromText(fullSpoken, estSec);

    this.currentSpec = {
      ...spec,
      profile: prof,
      fullSpoken,
      timedSegments,
    };
    this.revokeSegmentBlobs();
    this.audioBuffer = null;
    this.segPromises = [];
    this.segBundles = new Array(timedSegments.length).fill(null);
    this.activeSegIdx = 0;
    this.overallProgressFrac = 0;
    this.usingDecodedAudio = false;
    this.usingHtmlAudio = false;
    this.waitingForAudioUnlock = false;
    this.totalDurationSec = estSec;
    this.visemeTimeline = fb.visemes;
    this.wordTimeline = fb.words;
    this.elapsedSec = 0;
    this.nextBlinkAtSec = 1.4 + Math.random() * 1.6;
    this.blinkStartSec = -10;

    // Immediately kick off parallel per-segment neural voice synthesis (~0.8-1.2s for Segment 0!)
    // even before playback begins so Segment 0 starts almost instantaneously and Segments 1..N
    // decode seamlessly in the background while Segment 0 is speaking!
    this.launchSegmentPipeline(timedSegments, prof);

    this.renderHumanVideoFrame(0.0, 0.016, true);
    if (this.subtitleEl && timedSegments[0]) {
      this.subtitleEl.textContent = timedSegments[0].captionText || timedSegments[0].cleanText;
    }
    if (this.statusEl) {
      this.statusEl.textContent = spec.autoPlay ? '🎙️ Connecting Higher Command voice briefing…' : '⏸ Ready — press ▶ Brief Me';
    }

    // Start living idle portrait breathing/blinking immediately even while Segment 0 synthesizes (~0.9s)!
    this.startIdleLivingLoop(myToken);

    if (spec.autoPlay) {
      await this.startPlayback(myToken);
    }
  }

  revokeSegmentBlobs() {
    if (this.audioBlobUrl) {
      try { URL.revokeObjectURL(this.audioBlobUrl); } catch (_) {}
      this.audioBlobUrl = null;
    }
    if (Array.isArray(this.segBundles)) {
      for (const b of this.segBundles) {
        if (b && b.blobUrl) {
          try { URL.revokeObjectURL(b.blobUrl); } catch (_) {}
        }
      }
    }
  }

  launchSegmentPipeline(timedSegments, prof) {
    this.segBundles = new Array(timedSegments.length).fill(null);
    if (!timedSegments.length) {
      this.segPromises = [];
      return;
    }
    // Priority-fetch Segment 0 solo first so the Commander starts speaking in ~1.0s,
    // then immediately pipeline Segments 1..N concurrently while Segment 0 plays aloud!
    const p0 = this.fetchNeuralBriefingMedia(timedSegments[0].cleanText, prof).then(b0 => {
      if (b0) this.segBundles[0] = b0;
      return b0;
    });
    this.segPromises = timedSegments.map((seg, idx) => {
      if (idx === 0) return p0;
      return p0.then(() =>
        this.fetchNeuralBriefingMedia(seg.cleanText, prof).then(bundle => {
          if (bundle) this.segBundles[idx] = bundle;
          return bundle;
        })
      );
    });
  }

  prewarmSegments(rawSegments, blueNationCode = 'SGP', mode = 'storyline', isVictory = true) {
    const prof = this.selectOfficerProfile(mode, blueNationCode, isVictory);
    const isSg = !!prof.isSingaporeVoice;
    for (const seg of (rawSegments || []).slice(0, 2)) {
      const clean = normalizeMilitarySpeechText(seg?.spokenText || '', isSg);
      if (clean) {
        this.fetchNeuralBriefingMedia(clean, prof, true).catch(() => {});
      }
    }
  }

  startIdleLivingLoop(token) {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.lastFramePerfMs = performance.now();
    const tickIdle = (nowMs) => {
      if (token !== this.sessionToken || this.isPlaying) return;
      const dt = Math.min(0.05, Math.max(0.005, (nowMs - this.lastFramePerfMs) * 0.001));
      this.lastFramePerfMs = nowMs;
      const tIdle = nowMs * 0.001;
      this.updateBlinkState(tIdle);
      this.wOpen *= Math.exp(-dt / 0.05);
      this.wNarrow *= Math.exp(-dt / 0.05);
      this.wRound *= Math.exp(-dt / 0.05);
      this.headNodPx *= Math.exp(-dt / 0.18);
      this.headTiltRad = Math.sin(tIdle * 0.42) * 0.006;
      this.headSwayPx = Math.sin(tIdle * 0.35) * 1.4;
      this.renderHumanVideoFrame(tIdle, dt, true);
      this.rafId = requestAnimationFrame(tickIdle);
    };
    this.rafId = requestAnimationFrame(tickIdle);
  }

  async fetchNeuralBriefingMedia(spokenChunk, prof, prewarmOnly = false) {
    if (!spokenChunk) return null;
    const ctx = prewarmOnly ? null : this.ensureAudioContext();

    const endpoints = [];
    const onQuestStandalonePort = !!(window.location && window.location.port === '18080');
    try {
      if (
        window.OrdinalQuestBridge &&
        typeof window.OrdinalQuestBridge.getLanServerUrl === 'function'
      ) {
        const lanBase = String(window.OrdinalQuestBridge.getLanServerUrl() || '').replace(/\/+$/, '');
        if (lanBase) endpoints.push(`${lanBase}/v1/briefing/media`);
      }
    } catch (_) {}
    if (onQuestStandalonePort) {
      const fallbackLan = 'http://192.168.50.230:8080/v1/briefing/media';
      if (!endpoints.includes(fallbackLan)) endpoints.push(fallbackLan);
    }
    if (!endpoints.includes('/v1/briefing/media')) {
      if (onQuestStandalonePort) endpoints.push('/v1/briefing/media');
      else endpoints.unshift('/v1/briefing/media');
    }

    const payload = JSON.stringify({
      text: spokenChunk,
      voice_profile: prof.voiceProfile,
      rate_wpm: prof.rateWpm,
    });

    for (const url of endpoints) {
      try {
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = ctrl ? setTimeout(() => ctrl.abort(), 20000) : 0;
        const resp = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload,
          signal: ctrl ? ctrl.signal : undefined,
        });
        if (timer) clearTimeout(timer);
        if (!resp.ok || resp.status === 204) continue;
        const media = await resp.json();
        if (!media || !media.audio_base64) continue;
        if (prewarmOnly) {
          return { prewarmed: true };
        }
        const rawBuf = base64ToArrayBuffer(media.audio_base64);
        const blobUrl = URL.createObjectURL(
          new Blob([rawBuf.slice(0)], { type: media.audio_mime || 'audio/mpeg' })
        );
        let decoded = null;
        if (ctx) {
          try {
            decoded = await ctx.decodeAudioData(rawBuf);
          } catch (_) {}
        }
        return {
          decoded,
          blobUrl,
          durationSec: Math.max(0.8, decoded ? decoded.duration : (Number(media.duration_sec) || 4.0)),
          visemes: Array.isArray(media.visemes) && media.visemes.length ? media.visemes : null,
          words: Array.isArray(media.words) && media.words.length ? media.words : null,
          engine: media.engine || 'neural',
        };
      } catch (_) {
        // Try next neural endpoint (e.g., LAN host server when Quest 3 is running untethered on Wi-Fi)
      }
    }
    return null;
  }

  async startPlayback(token = this.sessionToken, startSegIdx = 0, startOffsetSec = 0) {
    if (!this.currentSpec) return;
    this.stopAudioOnly();
    const { fullSpoken, profile, timedSegments } = this.currentSpec;

    if (!this.segPromises || this.segPromises.length !== timedSegments.length) {
      this.launchSegmentPipeline(timedSegments, profile);
    }

    // Wait ONLY for the target starting segment (~0.8-1.2s cold, 0.00s cached/replayed)!
    const firstBundle = timedSegments.length > startSegIdx
      ? (this.segBundles[startSegIdx] || await this.segPromises[startSegIdx])
      : null;
    if (token !== this.sessionToken) return;

    if (firstBundle && (firstBundle.decoded || firstBundle.blobUrl)) {
      this.usingDecodedAudio = true;
      const started = await this.playPipelineSegment(startSegIdx, startOffsetSec, token);
      if (token !== this.sessionToken) return;
      if (!started) {
        this.isPlaying = false;
        this.isPaused = true;
        this.waitingForAudioUnlock = true;
        if (this.statusEl) this.statusEl.textContent = '🔊 Tap anywhere or ▶ Brief Me to start audio';
        this.syncControlButtons();
        this.startIdleLivingLoop(token);
        return;
      }
      if (this.statusEl) this.statusEl.textContent = `🎙️ ${profile.rankName} · Live Briefing`;
      this.syncControlButtons();
      this.runAnimationLoop(token);
      return;
    }

    // Offline fallback when neither local nor Wi-Fi LAN neural worker is reachable:
    // Build full phonetic viseme + character-indexed word timeline and phase-lock via Quest 3 UtteranceProgressListener!
    const estWords = Math.max(1, fullSpoken.trim().split(/\s+/).length);
    const estDur = Math.max(2.4, estWords / 2.65);
    const fb = buildFallbackVisemesFromText(fullSpoken, estDur);
    this.usingDecodedAudio = false;
    this.totalDurationSec = estDur;
    this.visemeTimeline = fb.visemes;
    this.wordTimeline = fb.words;
    this.isPlaying = true;
    this.isPaused = false;
    this.waitingForAudioUnlock = false;
    this.activeSegIdx = 0;
    this.elapsedSec = 0;
    this.overallProgressFrac = 0;
    this.playStartedPerfMs = performance.now();
    this.lastFramePerfMs = this.playStartedPerfMs;
    if (this.subtitleEl) {
      this.subtitleEl.textContent = timedSegments[0]?.captionText || fullSpoken;
    }
    this.startFallbackNativeOrWebSpeech(fullSpoken, profile, token);
    if (this.statusEl) this.statusEl.textContent = `🎙️ ${profile.rankName} · On-Device Briefing`;
    this.syncControlButtons();
    this.runAnimationLoop(token);
  }

  async playPipelineSegment(segIdx, offsetSec, token) {
    const segs = this.currentSpec?.timedSegments || [];
    if (segIdx >= segs.length) {
      this.finishTransmission(token);
      return true;
    }
    const bundle = this.segBundles[segIdx] || await this.segPromises[segIdx];
    if (token !== this.sessionToken) return false;
    if (!bundle || (!bundle.decoded && !bundle.blobUrl)) {
      // Advance gracefully if an individual segment failed
      return this.playPipelineSegment(segIdx + 1, 0, token);
    }

    this.activeSegIdx = segIdx;
    this.audioBuffer = bundle.decoded || null;
    this.audioBlobUrl = bundle.blobUrl || null;
    this.totalDurationSec = Math.max(0.8, bundle.durationSec || 4.0);
    if (bundle.visemes) {
      this.visemeTimeline = bundle.visemes;
    } else {
      const fb = buildFallbackVisemesFromText(segs[segIdx].cleanText, this.totalDurationSec);
      this.visemeTimeline = fb.visemes;
    }
    this.wordTimeline = bundle.words || [];
    this.elapsedSec = offsetSec;
    this.bufferOffsetSec = offsetSec;
    this.isPlaying = true;
    this.isPaused = false;
    this.waitingForAudioUnlock = false;
    this.lastFramePerfMs = performance.now();

    if (this.subtitleEl && segs[segIdx]) {
      this.subtitleEl.textContent = segs[segIdx].captionText || segs[segIdx].cleanText;
    }

    return this.startBufferSourceAt(offsetSec, token, () => {
      if (token !== this.sessionToken || this.isPaused) return;
      if (segIdx + 1 < segs.length) {
        this.playPipelineSegment(segIdx + 1, 0, token);
      } else {
        this.finishTransmission(token);
      }
    });
  }

  async startBufferSourceAt(offsetSec, token, onSegmentEnded = null) {
    const ctx = this.ensureAudioContext();
    if (ctx && ctx.state !== 'running') {
      try { await ctx.resume(); } catch (_) {}
    }

    const handleEnded = onSegmentEnded || (() => {
      if (token !== this.sessionToken || this.isPaused) return;
      this.finishTransmission(token);
    });

    // Primary path: Warm studio WebAudio BufferSource when AudioContext is unlocked & running
    if (ctx && ctx.state === 'running' && this.audioBuffer) {
      this.usingHtmlAudio = false;
      const src = ctx.createBufferSource();
      src.buffer = this.audioBuffer;

      // Warm, full-range natural studio human voice — NO tinny highpass or metallic radio EQ!
      const warmShelf = ctx.createBiquadFilter();
      warmShelf.type = 'lowshelf';
      warmShelf.frequency.value = 165;
      warmShelf.gain.value = 1.4;

      src.connect(warmShelf);
      warmShelf.connect(this.analyser);
      this.analyser.connect(ctx.destination);
      if (this.recordDest) {
        this.analyser.connect(this.recordDest);
      }

      this.bufferOffsetSec = offsetSec;
      this.playStartedCtxTime = ctx.currentTime;
      this.activeSource = src;

      src.onended = handleEnded;
      src.start(0, offsetSec);
      return true;
    }

    // Secondary path: HTMLAudioElement Blob playback (works immediately on Meta Quest 3 WebView
    // where setMediaPlaybackRequiresUserGesture(false) allows <audio> even before any WebAudio gesture!)
    if (this.audioBlobUrl) {
      try {
        const el = new Audio(this.audioBlobUrl);
        el.preload = 'auto';
        el.volume = 1.0;
        if (offsetSec > 0.05) {
          try { el.currentTime = offsetSec; } catch (_) {}
        }
        el.onended = handleEnded;
        this.htmlAudioEl = el;
        this.usingHtmlAudio = true;
        this.bufferOffsetSec = offsetSec;
        this.playStartedPerfMs = performance.now();
        await el.play();
        return true;
      } catch (_) {
        this.htmlAudioEl = null;
        this.usingHtmlAudio = false;
      }
    }

    return false;
  }

  startFallbackNativeOrWebSpeech(text, profile, token) {
    if (
      window.OrdinalQuestBridge &&
      typeof window.OrdinalQuestBridge.hasNativeTts === 'function' &&
      window.OrdinalQuestBridge.hasNativeTts()
    ) {
      try {
        window.OrdinalQuestBridge.speakBriefing(text, profile.pitch || 0.98, 0.98);
        return;
      } catch (_) {}
    }

    if (window.speechSynthesis && typeof window.SpeechSynthesisUtterance !== 'undefined') {
      try {
        window.speechSynthesis.cancel();
        const utt = new SpeechSynthesisUtterance(text);
        utt.rate = 0.98;
        utt.pitch = profile.pitch || 0.98;
        const voices = window.speechSynthesis.getVoices() || [];
        const pref =
          voices.find(v => /Natural|Neural|Premium|Enhanced/i.test(v.name) && /^en/i.test(v.lang)) ||
          voices.find(v => /^en/i.test(v.lang));
        if (pref) utt.voice = pref;
        utt.onboundary = (ev) => {
          if (token === this.sessionToken && typeof ev.charIndex === 'number') {
            this.onNativeTtsWordBoundary(ev.charIndex, ev.charIndex + (ev.charLength || 4));
          }
        };
        utt.onend = () => {
          if (token === this.sessionToken && this.isPlaying) {
            this.finishTransmission(token);
          }
        };
        window.speechSynthesis.speak(utt);
      } catch (_) {}
    }
  }

  finishTransmission(token) {
    if (token !== this.sessionToken) return;
    this.isPlaying = false;
    this.isPaused = false;
    this.elapsedSec = this.totalDurationSec;
    this.overallProgressFrac = 1.0;
    if (this.statusEl) {
      this.statusEl.textContent = '✓ Briefing complete — press 🔄 Replay anytime';
    }
    if (this.mediaRecorder && this.mediaRecorder.state === 'recording') {
      try { this.mediaRecorder.stop(); } catch (_) {}
    }
    this.syncControlButtons();
    this.startIdleLivingLoop(token);
  }

  async togglePlayPause() {
    if (!this.currentSpec) return;
    this.unlockAudioContextFromGesture();
    if (this.isPlaying) {
      this.isPaused = true;
      this.isPlaying = false;
      if (this.usingHtmlAudio && this.htmlAudioEl) {
        this.elapsedSec = Math.min(this.totalDurationSec, this.htmlAudioEl.currentTime || this.elapsedSec);
      } else if (this.usingDecodedAudio && this.audioCtx) {
        this.elapsedSec = Math.min(
          this.totalDurationSec,
          this.bufferOffsetSec + (this.audioCtx.currentTime - this.playStartedCtxTime)
        );
      }
      this.stopAudioOnly();
      if (this.statusEl) this.statusEl.textContent = '⏸ Briefing paused';
      this.syncControlButtons();
      this.startIdleLivingLoop(this.sessionToken);
    } else if (this.isPaused && this.usingDecodedAudio && !this.waitingForAudioUnlock) {
      const token = ++this.sessionToken;
      const resumeOffset = this.elapsedSec < this.totalDurationSec - 0.25 ? this.elapsedSec : 0;
      const resumeIdx = this.elapsedSec < this.totalDurationSec - 0.25 ? this.activeSegIdx : 0;
      await this.startPlayback(token, resumeIdx, resumeOffset);
    } else {
      const token = ++this.sessionToken;
      await this.startPlayback(token, 0, 0);
    }
  }

  replay() {
    if (!this.currentSpec) return;
    this.unlockAudioContextFromGesture();
    const token = ++this.sessionToken;
    this.startPlayback(token, 0, 0);
  }

  syncControlButtons() {
    if (!this.playBtnEl) return;
    if (this.isPlaying) {
      this.playBtnEl.innerHTML = '⏸ Pause';
    } else if (this.isPaused) {
      this.playBtnEl.innerHTML = '▶ Resume';
    } else {
      this.playBtnEl.innerHTML = '▶ Brief Me';
    }
  }

  sampleLiveAudioRms() {
    if (this.usingHtmlAudio) return 0.76;
    if (!this.usingDecodedAudio || !this.analyser || !this.timeData) return 0.55;
    this.analyser.getByteTimeDomainData(this.timeData);
    let sumSq = 0;
    for (let i = 0; i < this.timeData.length; i++) {
      const v = (this.timeData[i] - 128) / 128.0;
      sumSq += v * v;
    }
    return Math.min(1.0, Math.sqrt(sumSq / this.timeData.length) * 4.2);
  }

  updateBlinkState(tSec, inBreathGap = false) {
    if (tSec >= this.nextBlinkAtSec || (inBreathGap && tSec - this.blinkStartSec > 1.7 && Math.random() < 0.08)) {
      this.blinkStartSec = tSec;
      this.nextBlinkAtSec = tSec + 2.6 + Math.random() * 2.5;
    }
    const bAge = tSec - this.blinkStartSec;
    if (bAge < 0 || bAge > 0.21) {
      this.wBlink = 0;
    } else if (bAge < 0.055) {
      // Fast natural eyelid closure (55ms)
      const u = bAge / 0.055;
      this.wBlink = u * u;
    } else if (bAge < 0.080) {
      this.wBlink = 1.0;
    } else {
      // Smooth eyelid opening (130ms)
      const u = 1.0 - (bAge - 0.080) / 0.130;
      this.wBlink = Math.max(0, u * u);
    }
  }

  updateVisemeAndProsodyWeights(tSec, dt) {
    const tl = this.visemeTimeline;
    let curV = { t: 0, v: 'rest', w: 0 };
    let nxtV = curV;
    for (let i = 0; i < tl.length; i++) {
      if (tl[i].t <= tSec) {
        curV = tl[i];
        nxtV = tl[Math.min(tl.length - 1, i + 1)];
      } else {
        break;
      }
    }

    const span = Math.max(0.015, nxtV.t - curV.t);
    const alpha = Math.max(0, Math.min(1, (tSec - curV.t) / span));
    // Smooth cosine coarticulation curve between consecutive phonetic visemes
    const blend = 0.5 - 0.5 * Math.cos(alpha * Math.PI);

    const rms = this.sampleLiveAudioRms();
    const energyGate = this.usingDecodedAudio ? (rms < 0.035 ? 0.0 : (0.68 + 0.36 * rms)) : 0.92;

    let tOpen = 0;
    let tNarrow = 0;
    let tRound = 0;
    const addV = (kind, weight) => {
      if (kind === 'open') tOpen += weight;
      else if (kind === 'narrow') tNarrow += weight;
      else if (kind === 'round') tRound += weight;
    };
    addV(curV.v, curV.w * (1.0 - blend) * energyGate);
    addV(nxtV.v, nxtV.w * blend * energyGate);

    // Human articulatory muscle inertia (38ms opening, 60ms closing — smooth, never robotic or twitchy!)
    const smooth = (cur, target) => {
      const tau = target > cur ? 0.038 : 0.060;
      const k = 1.0 - Math.exp(-dt / tau);
      return cur + (target - cur) * k;
    };
    this.wOpen = smooth(this.wOpen, Math.min(0.96, tOpen));
    this.wNarrow = smooth(this.wNarrow, Math.min(0.92, tNarrow));
    this.wRound = smooth(this.wRound, Math.min(0.92, tRound));

    // Active word prosody -> natural conversational head nod, micro-tilt, and phrase-gap blink cue!
    let activeWord = null;
    for (let i = 0; i < this.wordTimeline.length; i++) {
      const w = this.wordTimeline[i];
      if (tSec >= w.t && tSec <= w.t + w.d) {
        activeWord = w;
        break;
      }
    }
    const inBreathGap = !activeWord && (tOpen + tNarrow + tRound < 0.08);
    this.updateBlinkState(tSec, inBreathGap);

    const wordStress = activeWord ? (activeWord.stress || 0.5) : 0.0;
    const targetNod = wordStress > 0.62 ? (wordStress - 0.5) * 5.2 * Math.sin(Math.min(1, (tSec - (activeWord?.t || 0)) / Math.max(0.12, activeWord?.d || 0.2)) * Math.PI) : 0.0;
    this.headNodPx += (targetNod - this.headNodPx) * (1.0 - Math.exp(-dt / 0.095));

    const targetTilt = Math.sin(tSec * 0.75) * 0.009 + Math.cos(tSec * 0.43) * 0.005;
    this.headTiltRad += (targetTilt - this.headTiltRad) * (1.0 - Math.exp(-dt / 0.16));

    const targetSway = Math.sin(tSec * 0.52) * 2.2 + Math.cos(tSec * 0.31) * 1.1;
    this.headSwayPx += (targetSway - this.headSwayPx) * (1.0 - Math.exp(-dt / 0.18));
  }

  runAnimationLoop(token) {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    const step = (nowMs) => {
      if (token !== this.sessionToken || !this.isPlaying) return;
      const dt = Math.min(0.05, Math.max(0.004, (nowMs - this.lastFramePerfMs) * 0.001));
      this.lastFramePerfMs = nowMs;

      if (this.usingHtmlAudio && this.htmlAudioEl) {
        this.elapsedSec = this.htmlAudioEl.currentTime || 0;
      } else if (this.usingDecodedAudio && this.audioCtx) {
        this.elapsedSec = this.bufferOffsetSec + (this.audioCtx.currentTime - this.playStartedCtxTime);
      } else {
        this.elapsedSec = (nowMs - this.playStartedPerfMs) * 0.001;
        if (this.elapsedSec >= this.totalDurationSec) {
          const questStillTalking =
            window.OrdinalQuestBridge &&
            typeof window.OrdinalQuestBridge.isBriefingSpeaking === 'function' &&
            window.OrdinalQuestBridge.isBriefingSpeaking();
          if (!questStillTalking) {
            this.finishTransmission(token);
            return;
          }
        }
      }

      this.updateVisemeAndProsodyWeights(this.elapsedSec, dt);

      const segs = this.currentSpec?.timedSegments || [];
      if (this.usingDecodedAudio && segs.length > 0) {
        const segFrac = Math.max(0, Math.min(1.0, this.elapsedSec / Math.max(0.5, this.totalDurationSec)));
        this.overallProgressFrac = Math.min(1.0, (this.activeSegIdx + segFrac) / segs.length);
      } else {
        const frac = Math.max(0, Math.min(1.0, this.elapsedSec / Math.max(1, this.totalDurationSec)));
        this.overallProgressFrac = frac;
        const activeSeg = segs.find(s => frac >= s.startFrac && frac <= s.endFrac) || segs[segs.length - 1];
        if (activeSeg && this.subtitleEl) {
          const nextTxt = activeSeg.captionText || activeSeg.cleanText;
          if (this.subtitleEl.textContent !== nextTxt) {
            this.subtitleEl.textContent = nextTxt;
          }
        }
      }

      this.renderHumanVideoFrame(this.elapsedSec, dt, false);
      this.rafId = requestAnimationFrame(step);
    };
    this.rafId = requestAnimationFrame(step);
  }

  async recordAndDownloadVideoClip(filenamePrefix = 'cardinal_briefing') {
    if (!this.canvas || typeof this.canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      return false;
    }
    const ctx = this.ensureAudioContext();
    this.recordDest = ctx ? ctx.createMediaStreamDestination() : null;
    const canvasStream = this.canvas.captureStream(30);
    const tracks = [...canvasStream.getVideoTracks()];
    if (this.recordDest) {
      tracks.push(...this.recordDest.stream.getAudioTracks());
    }
    const combined = new MediaStream(tracks);
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
      ? 'video/webm;codecs=vp9,opus'
      : 'video/webm';

    this.recordedChunks = [];
    const rec = new MediaRecorder(combined, { mimeType: mime });
    this.mediaRecorder = rec;
    rec.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) this.recordedChunks.push(ev.data);
    };
    rec.onstop = () => {
      this.recordDest = null;
      if (!this.recordedChunks.length) return;
      const blob = new Blob(this.recordedChunks, { type: 'video/webm' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${filenamePrefix}_${Date.now()}.webm`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 6000);
    };

    rec.start(150);
    const token = ++this.sessionToken;
    await this.startPlayback(token);
    return true;
  }

  renderHumanVideoFrame(tSec, _dt, idleStandby = false) {
    const ctx = this.ctx2d;
    const cv = this.canvas;
    if (!ctx || !cv || !this.currentSpec) return;

    const W = cv.width;
    const H = cv.height;
    const spec = this.currentSpec;
    const prof = spec.profile;
    const rigKey = prof.rigKey || prof.key;
    const assets = getOfficerAssets(rigKey);
    const rig = rigsMetadata ? rigsMetadata[rigKey] : null;
    const frac = idleStandby ? 0 : Math.max(0, Math.min(1.0, this.overallProgressFrac || 0));

    ctx.save();
    ctx.fillStyle = '#070d18';
    ctx.fillRect(0, 0, W, H);

    const hasRigLayers =
      rig &&
      assets.bg.complete && assets.bg.naturalWidth > 16 &&
      assets.fg.complete && assets.fg.naturalWidth > 16 &&
      assets.atlas.complete && assets.atlas.naturalWidth > 16;

    if (hasRigLayers) {
      const srcW = rig.width || 640;
      const srcH = rig.height || 480;
      const coverScale = Math.max(W / srcW, H / srcH) * 1.035;
      const baseDw = srcW * coverScale;
      const baseDh = srcH * coverScale;
      const baseDx = (W - baseDw) * 0.5;
      const baseDy = (H - baseDh) * 0.20;

      // 1. LAYER 0 — Independent War-Room Depth-of-Field Background (Subtle optical camera drift)
      const bgPanX = Math.sin(tSec * 0.21) * 1.8;
      const bgPanY = Math.cos(tSec * 0.17) * 1.2;
      ctx.drawImage(assets.bg, baseDx + bgPanX, baseDy + bgPanY, baseDw, baseDh);

      // 2. LAYER 1 — Offscreen Officer Foreground + Multi-Viseme Coarticulation + Natural Eyelid Blinks
      const cctx = this.compCtx;
      cctx.clearRect(0, 0, srcW, srcH);
      cctx.globalAlpha = 1.0;
      cctx.drawImage(assets.fg, 0, 0, srcW, srcH);

      const [mx, my, mw, mh] = rig.mouth_box;
      const rects = rig.atlas_rects;

      // Normalize active speaking viseme blend so stacked alpha never exceeds natural skin opacity
      const totalV = this.wOpen + this.wNarrow + this.wRound;
      if (totalV > 0.015) {
        const capScale = totalV > 1.0 ? (1.0 / totalV) : 1.0;
        const aNarrow = this.wNarrow * capScale;
        const aRound = this.wRound * capScale;
        const aOpen = this.wOpen * capScale;

        if (aNarrow > 0.015) {
          const r = rects.narrow;
          cctx.globalAlpha = Math.min(1.0, aNarrow);
          cctx.drawImage(assets.atlas, r[0], r[1], r[2], r[3], mx, my, mw, mh);
        }
        if (aRound > 0.015) {
          const r = rects.round;
          cctx.globalAlpha = Math.min(1.0, aRound);
          cctx.drawImage(assets.atlas, r[0], r[1], r[2], r[3], mx, my, mw, mh);
        }
        if (aOpen > 0.015) {
          const r = rects.open;
          cctx.globalAlpha = Math.min(1.0, aOpen);
          cctx.drawImage(assets.atlas, r[0], r[1], r[2], r[3], mx, my, mw, mh);
        }
      }

      // Natural human eyelid blink patch
      if (this.wBlink > 0.02) {
        const [ex, ey, ew, eh] = rig.eyes_box;
        const rb = rects.blink;
        cctx.globalAlpha = Math.min(1.0, this.wBlink);
        cctx.drawImage(assets.atlas, rb[0], rb[1], rb[2], rb[3], ex, ey, ew, eh);
      }
      cctx.globalAlpha = 1.0;

      // 3. LAYER 2 — Draw Living Officer over War-Room Background with Natural Breathing, Prosodic Head Nods & Parallax!
      const breathY = Math.sin(tSec * 1.48) * 1.1;
      const breathScale = 1.0 + 0.0025 * Math.sin(tSec * 1.48);
      const pivX = baseDx + (rig.head_pivot_xy[0] / srcW) * baseDw;
      const pivY = baseDy + (rig.head_pivot_xy[1] / srcH) * baseDh;

      ctx.save();
      ctx.translate(pivX + this.headSwayPx, pivY + breathY + this.headNodPx);
      ctx.rotate(this.headTiltRad);
      ctx.scale(1.0, breathScale);
      ctx.translate(-pivX, -pivY);
      ctx.drawImage(this.compCanvas, baseDx, baseDy, baseDw, baseDh);
      ctx.restore();
    } else if (assets.fallback.complete && assets.fallback.naturalWidth > 16) {
      const iw = assets.fallback.naturalWidth;
      const ih = assets.fallback.naturalHeight;
      const scale = Math.max(W / iw, H / ih) * 1.03;
      const dw = iw * scale;
      const dh = ih * scale;
      ctx.drawImage(assets.fallback, (W - dw) * 0.5, (H - dh) * 0.20, dw, dh);
    }

    // 4. Clean Cinema Vignette & Understated Documentary Lower-Third Title Plate (Zero Robotic HUD Clutter!)
    const vig = ctx.createRadialGradient(W * 0.5, H * 0.44, W * 0.28, W * 0.5, H * 0.5, W * 0.78);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(4,8,16,0.52)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);

    const botGrad = ctx.createLinearGradient(0, H - 56, 0, H);
    botGrad.addColorStop(0, 'rgba(5, 10, 20, 0)');
    botGrad.addColorStop(1, 'rgba(5, 10, 20, 0.86)');
    ctx.fillStyle = botGrad;
    ctx.fillRect(0, H - 56, W, 56);

    // Sleek cinema lower-third officer name & billet
    ctx.fillStyle = prof.accentColor;
    ctx.fillRect(12, H - 36, 2.5, 22);

    ctx.font = '600 11.5px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillStyle = 'rgba(248, 250, 252, 0.96)';
    ctx.fillText(prof.rankName, 20, H - 24);

    ctx.font = '500 9px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillStyle = 'rgba(186, 230, 253, 0.82)';
    ctx.fillText(prof.billet, 20, H - 13);

    // Subtle top-right operation tag pill
    if (spec.codename) {
      ctx.font = '600 8.8px ui-monospace, SFMono-Regular, Menlo, monospace';
      const tagTxt = spec.codename;
      const tw = ctx.measureText(tagTxt).width + 14;
      ctx.fillStyle = 'rgba(8, 15, 28, 0.56)';
      ctx.beginPath();
      ctx.roundRect(W - tw - 10, 9, tw, 18, 9);
      ctx.fill();
      ctx.fillStyle = 'rgba(226, 232, 240, 0.88)';
      ctx.fillText(tagTxt, W - tw - 3, 21);
    }

    // Thin 2.5px playback progress line along bottom edge
    if (!idleStandby) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.fillRect(0, H - 2.5, W, 2.5);
      ctx.fillStyle = prof.accentColor;
      ctx.fillRect(0, H - 2.5, W * frac, 2.5);
    }

    ctx.restore();
  }
}
