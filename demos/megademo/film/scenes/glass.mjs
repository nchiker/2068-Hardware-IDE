// 4 GLASS: a see-through gem, front and back faces mixed where they cross, sparks passing in front and behind.
"use strict";
import { BEAT } from '../music.mjs';
import { rows, span, disc, line, turn, eye, shape, mix, rgb, smooth, caption } from '../screen.mjs';
import { solid, hull, CUBE, GEM } from './solids.mjs';

const ring = (n, y, r, a0 = 0) => Array.from({ length: n }, (_, i) => [Math.cos(i / n * 6.2832 + a0) * r, y, Math.sin(i / n * 6.2832 + a0) * r]);
const CUT = solid([...ring(8, -0.55, 0.62, 0.39), ...ring(8, -0.15, 1.1), [0, 1.15, 0]]);
const CRYSTAL = solid([...ring(6, -0.85, 0.55), ...ring(6, 0.85, 0.55), [0, -1.4, 0], [0, 1.4, 0]]);
const DOUBLE = solid([...ring(4, 0, 1.05), [0, -1.3, 0], [0, 1.3, 0]]);
const SHAPES = [CUT, CUBE, CRYSTAL, DOUBLE];
const HUES = [0x60B8FF, 0xFF5A90, 0x90F040, 0xC8E8FF];
const SPARK = shape((x, y) => (Math.hypot(x - 7.5, y - 7.5) < 1.6 ? 15 : Math.abs(x - 7.5) < 1 && Math.abs(y - 7.5) < 5 || Math.abs(y - 7.5) < 1 && Math.abs(x - 7.5) < 5 ? 14 : 0));
const back = new Uint8Array(256 * 192), front = new Uint8Array(256 * 192);

export function glass(s, f, ctx) {
  const pf = f & ~1, t = pf / 60, kick = ctx.kickAt(pf), which = SHAPES[Math.floor(pf / 192) % 4];
  s.pal[0] = 0x000000; s.pal[14] = 0xFFB0D8; s.pal[15] = 0xFFFFFF;
  // plum bands behind, moving by palette
  for (let y = 0; y < 192; y++) span(s, y, 0, 256, 16 + (y >> 1));
  for (let i = 0; i < 96; i++) s.pal[16 + i] = mix(0x1A0428, 0x702078, Math.max(0, Math.sin(i * 0.21 - t * 5)) ** 3 * 0.9 + Math.max(0, Math.sin(i * 0.09 + t * 3)) * 0.25);
  // 12 face colours (3 shades of 4 hues) front and back, mixed: entries 112..255
  const face = (k) => mix(0x000000, HUES[k >> 2 & 3], 0.35 + 0.22 * (k & 3));
  for (let a = 0; a < 12; a++) for (let b = 0; b < 12; b++) s.pal[112 + a * 12 + b] = mix(face((a / 3 | 0) * 4 + a % 3), face((b / 3 | 0) * 4 + b % 3), 0.42);
  const out = f - (ctx.len - BEAT), spin = out > 0 ? t + out * out * 0.0006 : t;
  const shrink = out > 0 ? Math.max(0, 1 - out / 14) : Math.min(1, 0.2 + f / 30);
  const size = 54 * shrink, sq = 1 + kick * 0.15;
  const cx = 128 + Math.sin(t * 2.0) * 26 * shrink, cy = 88 + Math.sin(t * 2.7) * 12 * shrink;
  const a = spin * 2.1, b = spin * 3.0, c = Math.sin(spin * 1.3) * 0.7;
  const p = which.pts.map((v) => eye(turn([v[0] * size / sq, v[1] * size * sq, v[2] * size / sq], a, b, c), cx, cy));
  back.fill(0); front.fill(0);
  const edges = [];
  which.faces.forEach((fc, i) => {
    const q = fc.at.map((k) => p[k]);
    let area = 0;
    for (let k = 0; k < q.length; k++) area += q[k][0] * q[(k + 1) % q.length][1] - q[(k + 1) % q.length][0] * q[k][1];
    const m = turn(fc.n, a, b, c), mid = turn(which.pts[fc.at[0]].map((x) => x * size), a, b, c);
    const towards = m[0] * mid[0] + m[1] * mid[1] + m[2] * (mid[2] + 420) < 0;
    const light = Math.max(0, Math.abs(m[0] * -0.4 + m[1] * -0.6 + m[2] * -0.69));
    const colour = 1 + (i % 4) * 3 + Math.min(2, Math.floor(light * 3));
    rows(q, 192, (y, l, r) => { const buf = towards ? front : back; buf.fill(colour, y * 256 + Math.max(0, Math.round(l)), y * 256 + Math.min(256, Math.round(r))); });
    if (towards) edges.push(q);
  });
  let pieces = 0;
  for (let y = 0; y < 192; y++) {
    let was = 0;
    for (let x = 0; x < 256; x++) {
      const at = y * 256 + x, F = front[at], B = back[at], key = F || B ? 112 + ((F || B) - 1) * 12 + ((B || F) - 1) : 0;
      if (key) s.pix[at] = key;
      if (key && key !== was) pieces++;
      was = key;
    }
  }
  s.note('pieces', pieces);
  for (const q of edges) for (let k = 0; k < q.length; k++) line(s, q[k][0], q[k][1], q[(k + 1) % q.length][0], q[(k + 1) % q.length][1], 15);
  const st = f / 60;                                              // the sparks move at 60
  for (let i = 0; i < 32; i++) {
    const q = st * 3.1 + i * 6.2832 / 16 * 1.0, tilt = i < 16 ? 0.5 : -0.75;
    const v = turn([Math.cos(q) * 108, 0, Math.sin(q) * 108], tilt, i < 16 ? 0 : st * 0.8, i < 16 ? 0.3 : -0.35);
    const [x, y, z] = eye(v, cx, cy);
    const hidden = z > 0 && front[Math.max(0, Math.min(191, Math.round(y))) * 256 + Math.max(0, Math.min(255, Math.round(x)))];
    if (!hidden && shrink > 0.3) s.sprite(x - 8, y - 8, SPARK);
  }
  if (out > 13) { disc(s, cx, cy, (out - 13) * 5, 0); }
  s.border = 1; s.pal[1] = mix(0x240838, 0xC050C0, kick);
  if (f < 192) caption(s, 'See-through 3D', 176, 15, 0);
}
