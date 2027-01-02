// 10 THREAD's data: a bank of tables and colours at $C000, and the knot's frames (five knots, each reached from the
// one before in nine steps) in three banks shown at $E000. A frame is 161 points of x, y, z (127 = 1.5).
"use strict";
import { maths } from '../../shared/3d.mjs';
import { rgbBytes, mix, noise } from '../../lib/art.mjs';

export const N = 160, STEPS = 9, PER_BANK = 16, SCALE = 1.5;
const TAU = 2 * Math.PI;
const KNOTS = [
  (u) => { const a = u * TAU, r = 1 + 0.42 * Math.cos(3 * a); return [r * Math.cos(2 * a), 0.55 * Math.sin(3 * a), r * Math.sin(2 * a)]; },
  (u) => { const a = u * TAU, r = 1.2 + 0.12 * Math.sin(12 * a); return [r * Math.cos(a), r * Math.sin(a), 0.12 * Math.cos(12 * a)]; },     // ring
  (u) => { const a = u * TAU * 7, r = 0.15 + 1.25 * Math.sin(Math.PI * u); return [r * Math.cos(a), (u - 0.5) * 1.5, r * Math.sin(a)]; },        // shell (closed by its point)
  (u) => { const a = u * TAU, r = 0.55 + 0.9 * Math.abs(((u * 14) % 2) - 1); return [r * Math.cos(a), r * Math.sin(a), 0.3 * Math.sin(5 * a)]; },  // star
  (u) => { const a = u * TAU, r = 0.4 + 1.05 * Math.abs(Math.sin(4 * a)); return [r * Math.cos(a), r * Math.sin(a), 0.45 * Math.cos(8 * a)]; },      // flower
];
const smooth = (t) => t * t * (3 - 2 * t);

export function frames() {
  const out = new Uint8Array(3 * 8192);
  for (let q = 0; q < 5; q++) for (let s = 0; s < STEPS; s++) {
    const m = smooth(s / (STEPS - 1)), f = q * STEPS + s, at = Math.floor(f / PER_BANK) * 8192 + (f % PER_BANK) * 3 * (N + 1);
    for (let i = 0; i <= N; i++) {
      const u = (i % N) / N, to = KNOTS[q](u), from = KNOTS[(q + 4) % 5](u);
      let v = to.map((x, c) => (from[c] + (x - from[c]) * m) / SCALE);
      const len = Math.hypot(...v);
      if (len > 1) v = v.map((x) => x / len);
      out.set(v.map((x) => Math.round(x * 127) & 255), at + 3 * i);
    }
  }
  return out;
}

const hex = (c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
export function bank() {
  const out = new Uint8Array(8192), put = (at, bytes) => out.set(bytes, at);
  put(0, maths());
  // the trail: newest first, green then white to blue
  put(0x800, rgbBytes([0xB8FF98, 0x50F048, 0x20C050, 0x108840].map(hex)));
  put(0x80C, rgbBytes([0xFFFFFF, 0x80C8FF, 0x4880FF, 0x2848C8].map(hex)));
  // the border's flash: 16 steps, green then blue
  for (const [at, lo, hi] of [[0x820, 0x021004, 0x20A030], [0x850, 0x040818, 0x3050C0]]) put(at, rgbBytes(Array.from({ length: 16 }, (_, i) => mix(hex(lo), hex(hi), Math.exp(-(15 - i) / 8)))));
  // and the background's tint on the same steps: black, up to a deep green or blue
  for (const [at, hi] of [[0xD00, 0x0C2C14], [0xD30, 0x101848]]) put(at, rgbBytes(Array.from({ length: 16 }, (_, i) => mix([0, 0, 0], hex(hi), Math.exp(-(15 - i) / 6)))));
  const fixed = Array.from({ length: 16 }, () => [0, 0, 0]);
  fixed[12] = hex(0x80FF60); fixed[13] = hex(0x70C0FF); fixed[14] = hex(0xC0FFB0); fixed[15] = hex(0xFFFFFF);
  put(0x880, rgbBytes(fixed));
  // the beads: a round spot, white inside, green (shape 0) or blue (shape 1) round it
  for (let k = 0; k < 2; k++) put(0x900 + 256 * k, Uint8Array.from({ length: 256 }, (_, i) => {
    const d = Math.hypot((i & 15) - 7.5, (i >> 4) - 7.5);
    return d < 1.9 ? 15 : d < 3.2 ? 14 : d < 5 && (((i & 15) + (i >> 4)) & 1) ? 12 + k : 0;
  }));
  const rnd = noise(11);
  put(0xB00, Uint8Array.from({ length: 512 }, () => Math.floor(rnd() * 256)));        // the shake
  return out;
}
