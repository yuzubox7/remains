// REMAINS — sound. Small WebAudio synth, no assets.
let ctx = null;
let master = null;
let muted = false;
let noiseBuf = null;

export function initAudio() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);
  const len = Math.floor(ctx.sampleRate * 1.2);
  noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return ctx;
}

export function setMuted(v) {
  muted = v;
  if (master) master.gain.value = v ? 0 : 0.5;
}
export function isMuted() { return muted; }

function now() { return ctx.currentTime; }

function env(gain, t0, a, d, peak = 1) {
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(peak, t0 + a);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
}

function tone({ type = 'sine', f0 = 220, f1 = f0, dur = 0.2, gain = 0.3, attack = 0.005, delay = 0 }) {
  if (!ctx) return;
  const t0 = now() + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f0, t0);
  if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + attack + dur);
  env(g, t0, attack, dur, gain);
  osc.connect(g).connect(master);
  osc.start(t0);
  osc.stop(t0 + attack + dur + 0.05);
}

function noise({ dur = 0.2, gain = 0.25, type = 'bandpass', f0 = 900, f1 = f0, q = 1.2, delay = 0, attack = 0.004 }) {
  if (!ctx || !noiseBuf) return;
  const t0 = now() + delay;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const filt = ctx.createBiquadFilter();
  filt.type = type;
  filt.frequency.setValueAtTime(f0, t0);
  if (f1 !== f0) filt.frequency.exponentialRampToValueAtTime(Math.max(60, f1), t0 + attack + dur);
  filt.Q.value = q;
  const g = ctx.createGain();
  env(g, t0, attack, dur, gain);
  src.connect(filt).connect(g).connect(master);
  src.start(t0);
  src.stop(t0 + attack + dur + 0.05);
}

const SOUNDS = {
  step() { noise({ dur: 0.05, gain: 0.06, f0: 2600, q: 0.8 }); tone({ type: 'sine', f0: 190, f1: 150, dur: 0.06, gain: 0.05 }); },
  deny() { tone({ type: 'square', f0: 150, f1: 110, dur: 0.08, gain: 0.06 }); },
  strike() {
    noise({ dur: 0.12, gain: 0.22, f0: 2400, f1: 700, q: 0.9 });
    tone({ type: 'sawtooth', f0: 160, f1: 60, dur: 0.16, gain: 0.16 });
  },
  kill() {
    tone({ type: 'sine', f0: 90, f1: 38, dur: 0.3, gain: 0.34 });
    noise({ dur: 0.24, gain: 0.2, f0: 1500, f1: 220, q: 0.7, delay: 0.01 });
    noise({ dur: 0.1, gain: 0.1, f0: 5200, q: 2, delay: 0.05 });
  },
  hurt() {
    tone({ type: 'sawtooth', f0: 140, f1: 55, dur: 0.34, gain: 0.3 });
    noise({ dur: 0.2, gain: 0.14, f0: 500, f1: 120, type: 'lowpass', q: 0.5 });
  },
  shatter() {
    noise({ dur: 0.3, gain: 0.24, f0: 3200, f1: 400, q: 0.6 });
    tone({ type: 'triangle', f0: 320, f1: 90, dur: 0.22, gain: 0.14 });
  },
  wave() {
    tone({ type: 'sine', f0: 55, f1: 55, dur: 1.1, gain: 0.3, attack: 0.25 });
    tone({ type: 'sine', f0: 82.5, f1: 82, dur: 1.0, gain: 0.16, attack: 0.3 });
    noise({ dur: 1.0, gain: 0.05, f0: 300, f1: 120, type: 'lowpass', attack: 0.4 });
  },
  heal() {
    tone({ type: 'triangle', f0: 440, dur: 0.16, gain: 0.13 });
    tone({ type: 'triangle', f0: 660, dur: 0.2, gain: 0.11, delay: 0.09 });
    tone({ type: 'triangle', f0: 880, dur: 0.26, gain: 0.09, delay: 0.18 });
  },
  chain() {
    tone({ type: 'sine', f0: 1046, dur: 0.3, gain: 0.14, delay: 0.02 });
    tone({ type: 'sine', f0: 1568, dur: 0.34, gain: 0.1, delay: 0.1 });
  },
  death() {
    tone({ type: 'sine', f0: 220, f1: 40, dur: 1.2, gain: 0.3 });
    tone({ type: 'triangle', f0: 110, f1: 30, dur: 1.4, gain: 0.2, delay: 0.1 });
    noise({ dur: 1.2, gain: 0.1, f0: 800, f1: 80, type: 'lowpass', q: 0.4 });
  },
  dash() { noise({ dur: 0.2, gain: 0.18, f0: 1800, f1: 300, q: 1.4 }); },
  shoot() { tone({ type: 'sawtooth', f0: 620, f1: 180, dur: 0.16, gain: 0.14 }); },
  spawn() { tone({ type: 'sine', f0: 70, f1: 120, dur: 0.2, gain: 0.1 }); },
};

export function play(name) {
  if (!ctx || muted) return;
  const s = SOUNDS[name];
  if (s) { try { s(); } catch (e) { /* a failed sound must never break the game */ } }
}
