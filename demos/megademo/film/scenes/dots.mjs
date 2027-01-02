// 6 DOTS: 512 dots in 3D that change shape every two bars, swell on the kick and scatter on the snare.
"use strict";
import { BEAT } from '../music.mjs';
import { turn, eye, mix, dot, rnd, smooth, caption, glyph } from '../screen.mjs';

const N = 512, make = (f) => Array.from({ length: N }, (_, i) => f(i, i / N));
const ball = make((i) => { const y = 1 - 2 * (i + 0.5) / N, r = Math.sqrt(1 - y * y), a = i * 2.39996; return [Math.cos(a) * r * 78, y * 78, Math.sin(a) * r * 78]; });
const ringS = make((i) => { const a = (i >> 3) / 64 * 6.2832, b = (i & 7) / 8 * 6.2832, R = 76 + Math.cos(b) * 20; return [Math.cos(a) * R, Math.sin(b) * 20, Math.sin(a) * R]; });
const cubeS = make((i) => { const x = i % 8, y = (i >> 3) % 8, z = i >> 6; return [(x - 3.5) * 17, (y - 3.5) * 17, (z - 3.5) * 17]; });
const shell = make((i, k) => { const a = k * 37.7 , r = 6 + k * 84; return [Math.cos(a) * r, (k - 0.5) * 120 * (1 - k * 0.4), Math.sin(a) * r]; });
const word = (() => {
  const on = [];
  [...'2068'].forEach((ch, c) => { for (let v = 0; v < 14; v += 2) for (let u = 1; u < 6; u++) if (glyph(ch, u, v)) on.push([c * 6 + u - 1, v / 2]); });
  return make((i) => { const [x, y] = on[i % on.length], l = Math.floor(i / on.length); return [(x - 11) * 9.5 + (l % 3) * 2.2, (y - 3) * 13 + (Math.floor(l / 3) % 3) * 2.6, 0 /* each place a little block */]; });
})();
const SHAPES = [ball, ringS, cubeS, shell, null, word];

export function dots(s, f, ctx) {
  const t = f / 60, kick = ctx.kick(), since = ctx.since(ctx.snares), n = Math.min(5, Math.floor(f / 192)), t1 = (f % 192) / 40;
  const wave = make((i) => { const x = (i % 32 - 15.5) * 6.4, z = ((i >> 5) - 7.5) * 11; return [x, Math.sin(Math.hypot(x, z) * 0.07 - t * 7) * 30, z]; });
  const shapeAt = (k) => SHAPES[k] ?? wave;
  s.pal[0] = 0; s.pal[15] = 0xFFFFFF;
  for (let i = 0; i < 192; i++) {                                // a dark gradient that moves: one entry a line
    const a = Math.sin(i * 0.055 - t * 3.2), b = Math.sin(i * 0.023 + t * 1.7);
    s.pal[16 + i] = mix(mix(0x08001C, 0x38106A, a * a * a), 0x5A1840, Math.max(0, b) ** 2);
  }
  for (let i = 0; i < 8; i++) s.pal[208 + i] = [0x8058D0, 0xA868E8, 0xE070C0, 0xFF8850, 0xFFA820, 0xFFD040, 0xFFF0A0, 0xFFFFFF][i];
  for (let y = 0; y < 192; y++) s.pix.fill(16 + y, y * 256, y * 256 + 256);
  const from = n ? shapeAt(n - 1) : null, to = shapeAt(n), m = smooth(t1);
  const swell = 1 + kick * 0.16, scatter = since < 18 ? Math.sin(since / 18 * Math.PI) * (n === 5 ? 8 : 24) : 0;
  const out = f - (ctx.len - BEAT);
  const spinY = t * 2.2 + Math.sin(t * 0.9), tilt = n === 5 ? Math.sin(t * 2.5) * 0.15 : 0.5 + Math.sin(t * 1.4) * 0.8;
  for (let i = 0; i < N; i++) {
    let v = to[i];
    if (t1 < 1) { const a = from ? from[i] : [(rnd(i) - 0.5) * 700, (rnd(i + 1) - 0.5) * 600, (rnd(i + 2) - 0.5) * 300]; v = [0, 1, 2].map((c) => a[c] + (v[c] - a[c]) * m); }
    v = turn(v, tilt, n === 5 ? Math.sin(spinY * 0.8) * 0.3 : spinY, Math.sin(t * 0.7) * (n === 5 ? 0.06 : 0.3));
    let [x, y, z] = eye(v.map((c, k) => c * swell + (scatter ? (rnd(i * 3 + k) - 0.5) * scatter * 2 : 0)), 128 + Math.sin(t * 1.8) * (n === 5 ? 4 : 22), 92, 320);
    let c = 208 + Math.max(0, Math.min(7, Math.floor(4 - z / 24)));
    if (out > 0) { const q = smooth(out / (BEAT - 6)); x += (128 - x) * q; y += (96 + (i - N / 2) * 0.37 - y) * q; c = 215; }
    // two dots wide, the nearer half two lines tall too: one or three more writes a dot
    dot(s, x, y, c); dot(s, x + 1, y, c);
    if (z < 0) { dot(s, x, y + 1, c); dot(s, x + 1, y + 1, c); }
  }
  s.note('dots', N);
  if (f < 4) { s.clear(15); }
  s.border = 1; s.pal[1] = f < 4 ? 0xFFFFFF : mix(0x10042C, 0x7038A0, kick);
  if (f < 192) caption(s, '512 dots in 3D', 176, 15, 0);
}
