// ChessAnalyx — Moteur audio 100 % original (Web Audio API, aucune ressource externe).
// Les réglages (activation, volume) sont gérés uniquement depuis la page Paramètres.

let audioCtx = null;
let muted = false;
let volume = 0.35;

try {
  muted = localStorage.getItem('ca-mute') === '1';
  const storedVol = localStorage.getItem('ca-volume');
  if (storedVol !== null) volume = Math.max(0, Math.min(1, Number(storedVol) || 0));
} catch {}

function ensureAudioContext() {
  if (typeof AudioContext === 'undefined' && typeof webkitAudioContext === 'undefined') return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function isSoundMuted() {
  return muted || volume <= 0;
}

export function getSoundVolume() {
  return volume;
}

export function setSoundSettings({ isMuted, nextVolume } = {}) {
  if (typeof isMuted === 'boolean') {
    muted = isMuted;
    try { localStorage.setItem('ca-mute', muted ? '1' : '0'); } catch {}
  }
  if (typeof nextVolume === 'number' && !Number.isNaN(nextVolume)) {
    volume = Math.max(0, Math.min(1, nextVolume));
    if (volume > 0 && isMuted === undefined) {
      muted = false;
      try { localStorage.setItem('ca-mute', '0'); } catch {}
    }
    try { localStorage.setItem('ca-volume', String(volume)); } catch {}
  }
}

function scheduleTone(ctx, dest, { freq, endFreq = freq, duration = 0.08, delay = 0, type = 'triangle', gain = 0.25, at = null }) {
  const start = (at ?? ctx.currentTime) + delay;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (endFreq !== freq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + duration);
  }
  amp.gain.setValueAtTime(0.0001, start);
  amp.gain.linearRampToValueAtTime(Math.max(0.0001, gain), start + 0.006);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(amp).connect(dest);
  osc.start(start);
  osc.stop(start + duration + 0.015);
}

function scheduleNoiseBurst(ctx, dest, { duration = 0.045, delay = 0, filterFreq = 900, gain = 0.18, at = null }) {
  const start = (at ?? ctx.currentTime) + delay;
  const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * duration));
  const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < sampleCount; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleCount * 0.35));
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(filterFreq, start);
  filter.Q.setValueAtTime(1.4, start);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(Math.max(0.0001, gain), start);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  src.connect(filter).connect(amp).connect(dest);
  src.start(start);
}

/**
 * Joue un son d'échecs original sur n'importe quel AudioContext (live ou enregistrement vidéo).
 */
export function renderChessSound(ctx, dest, kind = 'move', vol = 0.4, at = null) {

  // Bruit de bois court, inspiré des sites d'échecs (synthèse originale)
  if (['move','capture','castle','check'].includes(kind)) {
    const t0 = at ?? ctx.currentTime;
    const knock = (d, freq, gain) => {
      const len = Math.floor(ctx.sampleRate * 0.07), buf = ctx.createBuffer(1, len, ctx.sampleRate), data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.009));
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 1.6; g.gain.value = gain * vol * 3;
      src.connect(f); f.connect(g); g.connect(dest); src.start(t0 + d);
    };
    if (kind === 'capture') { knock(0, 1900, 1.3); knock(0.015, 750, 1); }
    else if (kind === 'castle') { knock(0, 900, 1); knock(0.11, 1000, 1); }
    else { knock(0, 1000, 1); if (kind === 'check') knock(0.03, 2600, 1); }
    return;
  }
  const v = Math.max(0.001, Math.min(1, vol));
  switch (kind) {
    case 'capture':
      scheduleNoiseBurst(ctx, dest, { duration: 0.055, filterFreq: 1350, gain: 0.35 * v, at });
      scheduleTone(ctx, dest, { freq: 260, endFreq: 115, duration: 0.075, type: 'triangle', gain: 0.32 * v, at });
      break;
    case 'check':
      scheduleTone(ctx, dest, { freq: 620, endFreq: 540, duration: 0.11, type: 'sine', gain: 0.24 * v, at });
      scheduleTone(ctx, dest, { freq: 930, endFreq: 880, duration: 0.14, delay: 0.04, type: 'triangle', gain: 0.18 * v, at });
      break;
    case 'castle':
      scheduleNoiseBurst(ctx, dest, { duration: 0.035, filterFreq: 820, gain: 0.22 * v, at });
      scheduleTone(ctx, dest, { freq: 200, endFreq: 145, duration: 0.06, type: 'triangle', gain: 0.28 * v, at });
      scheduleNoiseBurst(ctx, dest, { duration: 0.035, delay: 0.095, filterFreq: 900, gain: 0.22 * v, at });
      scheduleTone(ctx, dest, { freq: 235, endFreq: 165, duration: 0.06, delay: 0.095, type: 'triangle', gain: 0.26 * v, at });
      break;
    case 'promote':
      scheduleTone(ctx, dest, { freq: 440, duration: 0.08, delay: 0, type: 'sine', gain: 0.22 * v, at });
      scheduleTone(ctx, dest, { freq: 554, duration: 0.08, delay: 0.06, type: 'sine', gain: 0.24 * v, at });
      scheduleTone(ctx, dest, { freq: 659, duration: 0.12, delay: 0.12, type: 'triangle', gain: 0.26 * v, at });
      break;
    case 'end':
      scheduleTone(ctx, dest, { freq: 392, duration: 0.16, delay: 0, type: 'sine', gain: 0.22 * v, at });
      scheduleTone(ctx, dest, { freq: 494, duration: 0.18, delay: 0.09, type: 'sine', gain: 0.22 * v, at });
      scheduleTone(ctx, dest, { freq: 587, duration: 0.28, delay: 0.18, type: 'triangle', gain: 0.25 * v, at });
      break;
    case 'brilliant':
      scheduleTone(ctx, dest, { freq: 587, duration: 0.09, delay: 0, type: 'sine', gain: 0.22 * v, at });
      scheduleTone(ctx, dest, { freq: 880, duration: 0.14, delay: 0.06, type: 'sine', gain: 0.24 * v, at });
      scheduleTone(ctx, dest, { freq: 1174, duration: 0.22, delay: 0.12, type: 'triangle', gain: 0.22 * v, at });
      break;
    case 'blunder':
      scheduleTone(ctx, dest, { freq: 240, endFreq: 165, duration: 0.18, delay: 0, type: 'sawtooth', gain: 0.14 * v, at });
      break;
    case 'lesson':
      scheduleTone(ctx, dest, { freq: 523, duration: 0.11, delay: 0, type: 'sine', gain: 0.20 * v, at });
      scheduleTone(ctx, dest, { freq: 659, duration: 0.12, delay: 0.09, type: 'sine', gain: 0.22 * v, at });
      break;
    case 'puzzle':
      scheduleTone(ctx, dest, { freq: 587, duration: 0.11, delay: 0, type: 'sine', gain: 0.20 * v, at });
      scheduleTone(ctx, dest, { freq: 784, duration: 0.12, delay: 0.09, type: 'sine', gain: 0.22 * v, at });
      break;
    case 'level':
      scheduleTone(ctx, dest, { freq: 523, duration: 0.1, delay: 0, type: 'sine', gain: 0.2 * v, at });
      scheduleTone(ctx, dest, { freq: 659, duration: 0.1, delay: 0.09, type: 'sine', gain: 0.2 * v, at });
      scheduleTone(ctx, dest, { freq: 784, duration: 0.1, delay: 0.18, type: 'sine', gain: 0.2 * v, at });
      scheduleTone(ctx, dest, { freq: 1046, duration: 0.22, delay: 0.27, type: 'triangle', gain: 0.24 * v, at });
      break;
    case 'move':
    default:
      scheduleNoiseBurst(ctx, dest, { duration: 0.032, filterFreq: 780, gain: 0.20 * v, at });
      scheduleTone(ctx, dest, { freq: 195, endFreq: 120, duration: 0.055, type: 'triangle', gain: 0.28 * v, at });
      break;
  }
}

export function playChessSound(kind = 'move') {
  if (isSoundMuted()) return;
  try {
    const ctx = ensureAudioContext();
    if (!ctx) return;
    renderChessSound(ctx, ctx.destination, kind, volume);
  } catch {}
}

export function soundKindForMove(move) {
  if (!move) return 'move';
  if (move.promotion) return 'promote';
  if (move.san?.includes('+') || move.san?.includes('#')) return 'check';
  if (move.captured) return 'capture';
  if (move.san?.includes('O-O')) return 'castle';
  return 'move';
}

window.addEventListener('chessanalyx:progress', event => {
  if (isSoundMuted()) return;
  const detail = event.detail || {};
  const levelUp = Number(detail.xp || 0) > 0 && Number(detail.xp || 0) % 250 < Number(detail.amount || 0);
  playChessSound(levelUp ? 'level' : (detail.reason === 'lesson' ? 'lesson' : detail.reason === 'puzzle' ? 'puzzle' : 'end'));
});

window.ChessAnalyxSound = {
  play: playChessSound,
  kindForMove: soundKindForMove,
  renderOnContext: renderChessSound,
  isMuted: isSoundMuted,
  getVolume: getSoundVolume,
  setSettings: setSoundSettings
};
