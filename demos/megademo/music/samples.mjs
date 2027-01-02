// TWIST's sampled drums and shouted chords, our own synthesis: one unsigned byte a line (262 a frame, 15.75 kHz),
// 128 the middle. The part turns a byte into the second AY's three volumes with lib/ay.mjs's volumeTables()
// ($88, $89, $8A), with the second AY's mixer $87 = $3F, as proof P2 does.
//
// A part starts reading at (F_NOW - F_BEGIN) * 262, so that it stays on the beat however long its init took.
//
//   twistSamples(bars, entry)  the whole entry in one run: bars * 25,152 bytes (12 bars: 36.8 banks)
//   twistBars()                the same with each different bar once: { bytes, order, mix }. Bar k of the section
//                              is at order[k] * BAR_BYTES in bytes; mix is MEGAMIX's bar. Fewer banks.
"use strict";
import { FRAMES_A_BAR } from '../layout.mjs';
import { entry, midi, hz, STEP } from './score.mjs';

export const LINES_A_FRAME = 262, BAR_BYTES = FRAMES_A_BAR * LINES_A_FRAME;
export const SAMPLE_HZ = 60.11 * LINES_A_FRAME;

// a fixed noise, so that the same hit is the same bytes in every bar
const noise = (seed) => () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 2147483648 - 1; };
const sound = (frames, f) => {
  const n = frames * LINES_A_FRAME, out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = f(i / SAMPLE_HZ, i) * Math.min(1, (n - i) / 200);
  return out;
};
const kick = () => { const w = noise(11); return sound(16, (t) => Math.sin(2 * Math.PI * (46 * t + 4.4 * (1 - Math.exp(-t * 30)))) * Math.exp(-t * 10) * 1.15 + w() * 0.35 * Math.exp(-t * 300)); };
const snare = () => {
  const w = noise(23);
  let last = 0;
  return sound(13, (t) => { const x = w(), hi = x - last * 0.6; last = x; return (hi * 0.55 * Math.exp(-t * 16) + (Math.sin(2 * Math.PI * 188 * t) + 0.5 * Math.sin(2 * Math.PI * 331 * t)) * 0.45 * Math.exp(-t * 24)) * 1.1; });
};
const hat = (frames, decay, seed) => () => { const w = noise(seed); let last = 0; return sound(frames, (t) => { const x = w(), v = (x - last) * 0.5; last = x; return v * Math.exp(-t * decay); }); };
const crash = () => { const w = noise(47); let last = 0; return sound(80, (t) => { const x = w(), v = x - last * 0.5; last = x; return v * 0.42 * Math.exp(-t * 3.2); }); };
// a few voices shouting "hey" on the chord: harmonics weighted by the vowel's formants, which slide from "e" to "i"
function stab(root, third) {
  const formant = (f, g) => Math.exp(-(((f - (600 - 220 * g)) / 160) ** 2)) + 0.7 * Math.exp(-(((f - (1750 + 400 * g)) / 220) ** 2)) + 0.25 * Math.exp(-(((f - 2700) / 300) ** 2)) + 0.05;
  const voices = [0, third, 7, 12].flatMap((k, v) => [0.994, 1.005].map((d, j) => ({ f: hz(root + k) * d, phase: v * 1.7 + j * 2.9 })));
  const w = noise(59);
  return sound(22, (t) => {
    const g = Math.min(1, t * 3.5), fall = 1 - 0.05 * t * t * 8;
    let x = 0;
    for (const { f, phase } of voices) for (let h = 1; h <= 14 && f * h < 3600; h++) x += formant(f * h, g) / h ** 0.45 * Math.sin(2 * Math.PI * f * h * fall * t + phase * h);
    return (x * 0.16 + (t < 0.03 ? w() * 0.4 : 0)) * Math.min(1, t * 70) * Math.exp(-t * 5.5);
  });
}

function mixdown(e) {
  const { events: ev } = e, out = new Float64Array(ev.bars * BAR_BYTES);
  const add = (at, s, gain) => { for (let i = 0, o = at * LINES_A_FRAME; i < s.length && o < out.length; i++, o++) out[o] += s[i] * gain; };
  const drum = { kick: kick(), snare: snare(), hat: hat(3, 90, 31)(), open: hat(9, 24, 37)() }, cym = crash();
  for (const h of ev.hits) add(h.at, drum[h.kind === 'roll' ? 'snare' : h.kind], h.kind === 'snare' ? 0.5 + 0.5 * h.vol : h.kind === 'kick' ? 1 : h.kind === 'open' ? 0.4 : 0.28);
  for (const x of ev.fx) if (x.kind === 'crash') add(x.at, cym, 0.8);
  // stabs on steps 6 and 14 of every second bar (in the MEGAMIX bar: on 6), on that bar's chord
  const CH = [['D', 3], ['A#', 4], ['F', 4], ['C', 4]], one = ev.name === 'MEGAMIX';
  for (let b = 0; b < ev.bars; b++) {
    if (!one && b % 2 !== 1) continue;
    const [name, third] = CH[(one ? e.from : b) % 4], s = stab(midi(name + (name === 'A#' ? 3 : 4)), third);
    for (const k of one ? [6] : [6, 14]) add(b * FRAMES_A_BAR + k * STEP, s, 0.95);
  }
  return Uint8Array.from(out, (v) => Math.max(1, Math.min(255, Math.round(128 + 127 * Math.tanh(v * 0.9)))));
}

export const twistSamples = (bars = 12, e = {}) => mixdown(entry(bars, { ...e, name: 'TWIST' }));

export function twistBars() {
  const whole = twistSamples(12), one = twistSamples(1, { variant: 1 });
  const kept = [], index = (bytes) => { let i = kept.findIndex((k) => Buffer.from(k).equals(Buffer.from(bytes))); if (i < 0) i = kept.push(bytes) - 1; return i; };
  const order = Array.from({ length: 12 }, (_, b) => index(whole.subarray(b * BAR_BYTES, (b + 1) * BAR_BYTES))), mix = index(one);
  const bytes = new Uint8Array(kept.length * BAR_BYTES);
  kept.forEach((k, i) => bytes.set(k, i * BAR_BYTES));
  return { bytes, order, mix };
}
