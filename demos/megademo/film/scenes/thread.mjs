// 10 THREAD: glowing wire in 512 x 384, drawn by the chip's lines; old positions stay as a fading trail.
"use strict";
import { BEAT } from '../music.mjs';
import { turn, eye, line, mix, rnd, smooth, span, caption } from '../screen.mjs';

const N = 160;
const KNOTS = [
  (u) => { const a = u * 6.2832, r = 1 + 0.42 * Math.cos(3 * a); return [r * Math.cos(2 * a), 0.55 * Math.sin(3 * a), r * Math.sin(2 * a)]; },
  (u) => { const a = u * 6.2832, r = 1.2 + 0.12 * Math.sin(12 * a); return [r * Math.cos(a), r * Math.sin(a), 0.12 * Math.cos(12 * a)]; },
  (u) => { const a = u * 6.2832 * 7, r = 0.15 + 1.25 * u; return [r * Math.cos(a), (u - 0.5) * 1.5, r * Math.sin(a)]; },
  (u) => { const a = u * 6.2832, i = u * 14, k = i % 2, q = Math.abs((i % 2) - 1), r = 0.55 + 0.9 * q; return [r * Math.cos(a), r * Math.sin(a), 0.3 * Math.sin(5 * a)]; },
  (u) => { const a = u * 6.2832, r = 0.4 + 1.05 * Math.abs(Math.sin(4 * a)); return [r * Math.cos(a), r * Math.sin(a), 0.45 * Math.cos(8 * a)]; },
];
function knot(s, k, colour) {                                    // picture number k (at 30 a second) of the wire
  const t = k / 30, n = Math.floor(k * 2 / 96), m = smooth((k * 2 % 96) / 40);
  const pts = (which, off) => Array.from({ length: N + 1 }, (_, i) => {
    const u = i / N, to = KNOTS[which % 5](u), from = KNOTS[(which + 4) % 5](u);
    let v = to.map((x, c) => from[c] + (x - from[c]) * (n ? m : 1));
    const two = k * 2 >= 6 * 96;
    v = turn(v, t * 2.3 + off, t * 1.7 + off, t * 0.9);
    const size = two ? 82 : 128;
    return eye([v[0] * size, v[1] * size, v[2] * size], 256 + (two ? Math.cos(t * 2.4 + off) * 112 : Math.sin(t * 2.2) * 60), 176 + (two ? Math.sin(t * 2.4 + off) * 70 : Math.sin(t * 3.1) * 26), 460);
  });
  let dots = 0;
  const wires = k * 2 >= 6 * 96 ? [pts(n, 0), pts(n + 2, Math.PI)] : [pts(n, 0)];
  const shake = Math.min(13, Math.max(0, k * 2 - (8 * 96 - BEAT)) * 2.2);   // the last beat: one line only, to stay in budget
  for (const p of wires) for (let i = 0; i < N; i++) for (const [ox, oy] of shake ? [[0, 0]] : [[0, 0], [1, 0], [0, 1]]) {     // a thick wire: three lines
    const j = (n) => (rnd(n) - 0.5) * shake;
    dots += line(s, p[i][0] + ox + j(i + k), p[i][1] + oy + j(i + k + 9), p[i + 1][0] + ox + j(i + 1 + k), p[i + 1][1] + oy + j(i + k + 10), colour);
  }
  return dots;
}

export function thread(s, f, ctx) {
  s.mode(true);
  const k = f >> 1, kick = ctx.kick(), white = k * 2 >= 4 * 96;
  s.pal[0] = 0; s.pal[15] = 0xFFFFFF;
  s.clear(0);
  // a screen holds the wires of every second picture: ours, and three older ones in it (the other screen shows the rest)
  for (let age = 6; age >= 0; age -= 2) {
    const p = k - age;
    if (p < 0) continue;
    const dots = knot(s, p, 16 + p % 8);
    if (!age) { s.note('wire dots', dots); if (dots > 11000) throw new Error('wire of ' + dots + ' dots'); }
    s.pal[16 + p % 8] = [white ? 0xF0FAFF : 0x60FF40, 0, white ? 0x58A8FF : 0x20C030, 0, white ? 0x2858E0 : 0x108030, 0, white ? 0x182890 : 0x064820][age];
  }
  const out = f - (ctx.len - BEAT);
  if (out > BEAT - 9) { s.pal[30] = 0x3868D0; for (let y = 0; y < 384; y++) span(s, y, 0, 512, ((y + f * 2) >> 4) & 1 ? 30 : 0); }
  s.border = 1; s.pal[1] = mix(white ? 0x040818 : 0x021004, white ? 0x3050C0 : 0x20A030, kick);
  if (f < 192) caption(s, '512 x 384, drawn by the chip', 360, 15, 0);
}
