'use client';
// Tiny WebAudio synth — no audio files needed.
import { useGame } from './store';

let ctx: AudioContext | null = null;
let eng: { o1: OscillatorNode; o2: OscillatorNode; f: BiquadFilterNode; g: GainNode } | null = null;

function ac() {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const C = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    ctx = new C();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

const muted = () => useGame.getState().muted;

export function sfx(kind: 'select' | 'click' | 'clunk' | 'warn' | 'good') {
  const c = ac();
  if (!c || muted()) return;
  const o = c.createOscillator();
  const g = c.createGain();
  const t = c.currentTime;
  const cfg = {
    select: { type: 'triangle', f0: 660, f1: 880, d: 0.08, v: 0.08 },
    click: { type: 'square', f0: 1200, f1: 600, d: 0.04, v: 0.05 },
    clunk: { type: 'sawtooth', f0: 140, f1: 60, d: 0.22, v: 0.14 },
    warn: { type: 'square', f0: 880, f1: 880, d: 0.35, v: 0.06 },
    good: { type: 'triangle', f0: 523, f1: 1046, d: 0.4, v: 0.1 },
  }[kind] as { type: OscillatorType; f0: number; f1: number; d: number; v: number };
  o.type = cfg.type;
  o.frequency.setValueAtTime(cfg.f0, t);
  o.frequency.exponentialRampToValueAtTime(cfg.f1, t + cfg.d);
  g.gain.setValueAtTime(cfg.v, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + cfg.d);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + cfg.d + 0.02);
}

export function engineOn() {
  const c = ac();
  if (!c || eng) return;
  const o1 = c.createOscillator();
  const o2 = c.createOscillator();
  const f = c.createBiquadFilter();
  const g = c.createGain();
  o1.type = 'sawtooth';
  o2.type = 'square';
  f.type = 'lowpass';
  f.frequency.value = 400;
  g.gain.value = 0;
  o1.connect(f);
  o2.connect(f);
  f.connect(g).connect(c.destination);
  o1.start();
  o2.start();
  eng = { o1, o2, f, g };
}

/** rpm01: 0..~1.5 */
export function engineSet(rpm01: number) {
  if (!eng || !ctx) return;
  const t = ctx.currentTime;
  const r = Math.max(0, rpm01);
  eng.o1.frequency.setTargetAtTime(28 + r * 70, t, 0.08);
  eng.o2.frequency.setTargetAtTime(56 + r * 140, t, 0.08);
  eng.f.frequency.setTargetAtTime(250 + r * 900, t, 0.1);
  eng.g.gain.setTargetAtTime(muted() || r < 0.02 ? 0 : 0.035 + Math.min(r, 1.2) * 0.05, t, 0.1);
}

export function engineOff() {
  if (!eng) return;
  try { eng.o1.stop(); eng.o2.stop(); } catch { /* already stopped */ }
  eng = null;
}

export function crashSound() {
  const c = ac();
  if (!c || muted()) return;
  const len = c.sampleRate * 1.6;
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.2);
  const s = c.createBufferSource();
  s.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 900;
  const g = c.createGain();
  g.gain.value = 0.5;
  s.connect(f).connect(g).connect(c.destination);
  s.start();
}

/** party-popper "pop" + fizz */
export function popSound() {
  const c = ac();
  if (!c || muted()) return;
  const len = Math.floor(c.sampleRate * 0.35);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 6);
  const s = c.createBufferSource();
  s.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'highpass';
  f.frequency.value = 1200;
  const g = c.createGain();
  g.gain.value = 0.35;
  s.connect(f).connect(g).connect(c.destination);
  s.start();
}
