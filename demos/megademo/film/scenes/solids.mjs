// 2 SOLIDS: three filled solids swing round each other over rolling bars; then one huge star that punches on the kick.
"use strict";
import { BEAT } from '../music.mjs';
import { poly, rows, turn, eye, shape, ramp, mix, rgb, rnd, smooth, caption } from '../screen.mjs';

const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
// faces of a convex solid from its corners: every plane through three corners with all others on one side
export function hull(pts) {
  const faces = [], seen = new Set();
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) for (let k = j + 1; k < pts.length; k++) {
    const u = pts[j].map((x, a) => x - pts[i][a]), v = pts[k].map((x, a) => x - pts[i][a]);
    const n = norm([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
    const side = pts.map((p) => n.reduce((a, x, c) => a + x * (p[c] - pts[i][c]), 0));
    if (side.some((d) => d > 1e-6) && side.some((d) => d < -1e-6)) continue;
    const on = side.map((d, a) => Math.abs(d) < 1e-6 ? a : -1).filter((a) => a >= 0), key = on.join();
    if (seen.has(key)) continue;
    seen.add(key);
    const out = side.some((d) => d > 1e-6) ? n.map((x) => -x) : n;
    const mid = [0, 1, 2].map((c) => on.reduce((a, p) => a + pts[p][c], 0) / on.length);
    const e0 = norm(pts[on[0]].map((x, c) => x - mid[c])), e1 = [out[1] * e0[2] - out[2] * e0[1], out[2] * e0[0] - out[0] * e0[2], out[0] * e0[1] - out[1] * e0[0]];
    const angle = (p) => Math.atan2(e1.reduce((a, x, c) => a + x * (pts[p][c] - mid[c]), 0), e0.reduce((a, x, c) => a + x * (pts[p][c] - mid[c]), 0));
    faces.push({ at: on.sort((a, b) => angle(a) - angle(b)), n: out });
  }
  return faces;
}
export const solid = (pts) => ({ pts, faces: hull(pts) });
const cube = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => [x * 0.7, y * 0.7, z * 0.7])));
export const CUBE = solid(cube);
export const PYRAMID = solid([[0, -1.15, 0], [-0.9, 0.6, -0.9], [0.9, 0.6, -0.9], [0.9, 0.6, 0.9], [-0.9, 0.6, 0.9]]);
export const GEM = solid([[1.15, 0, 0], [-1.15, 0, 0], [0, 1.15, 0], [0, -1.15, 0], [0, 0, 1.15], [0, 0, -1.15]]);
const TETRA = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]];
const STAR = [solid(TETRA.map((p) => p.map((x) => x * 0.72))), solid(TETRA.map((p) => p.map((x) => -x * 0.72)))];
const LIGHT = norm([-0.5, -0.7, -0.6]);

// draws the faces towards us, shaded from `n` entries at `first`; returns the silhouette's lines
export function draw(s, body, size, cx, cy, a, b, c, first, n) {
  const p = body.pts.map((v) => eye(turn(v.map((x) => x * size), a, b, c), cx, cy));
  let top = 999, bot = -999;
  for (const q of p) { top = Math.min(top, q[1]); bot = Math.max(bot, q[1]); }
  for (const face of body.faces) {
    const q = face.at.map((i) => p[i]), m = turn(face.n, a, b, c);
    // facing us: the projected outline turns the same way as an outward normal towards the eye
    const mid = turn(body.pts[face.at[0]].map((x) => x * size), a, b, c), view = [mid[0], mid[1], mid[2] + 420];
    if (m[0] * view[0] + m[1] * view[1] + m[2] * view[2] >= 0) continue;
    const light = Math.max(0, m[0] * LIGHT[0] + m[1] * LIGHT[1] + m[2] * LIGHT[2]);
    poly(s, q, first + Math.min(n - 1, Math.floor((0.15 + 0.85 * light) * n)));
  }
  return Math.max(0, Math.min(bot, s.h) - Math.max(top, 0));
}
const SPARK = shape((x, y) => (Math.abs(x - 7.5) + Math.abs(y - 7.5) < 3 ? 15 : Math.abs(x - 7.5) + Math.abs(y - 7.5) < 5 ? 14 : 0));

export function bars(s, f, base, bar, speed = 1) {               // 88 bands whose colours move: only the palette changes
  for (let y = 0; y < 192; y++) s.pix.fill(16 + (y >> 1), y * 256, y * 256 + 256);
  for (let i = 0; i < 96; i++) {
    let c = mix(base, 0x000000, Math.abs(i - 48) / 80);
    for (let k = 0; k < 4; k++) {
      const at = 44 + 40 * Math.sin(f * 0.033 * speed + k * 1.1) + 8 * Math.sin(f * 0.09 + k), d = Math.abs(i - at);
      if (d < 7) c = mix(mix(bar, 0x402000, k * 0.18), 0xFFF0C0, d < 1.5 ? 0.7 : 0) , c = mix(c, base, (d / 7) ** 2);
    }
    s.pal[16 + i] = c;
  }
}

export function solids(s, f, ctx) {
  const kick = ctx.kick(), snare = ctx.snare(), t = f / 60, part = Math.floor(f / (4 * 96));
  s.pal.set([0x000000], 0);
  s.pal[14] = 0xFFB030; s.pal[15] = 0xFFFFE8;
  bars(s, f, 0x101868, 0xD89018);
  s.pal[1] = mix(0x101868, 0x30D0C0, kick); s.border = 1;
  ramp(s.pal, 120, 24, 0x14C8B8); ramp(s.pal, 144, 24, 0xE01890); ramp(s.pal, 168, 24, 0xE8D8F0);
  let lines = 0;
  const centres = [];
  const grow = f < 24 ? smooth(f / 24) : 1;
  if (part < 2) {
    const shapes = part === 0 ? [CUBE, CUBE, CUBE] : [PYRAMID, GEM, PYRAMID];
    const list = [0, 1, 2].map((i) => { const a = t * 2.1 + i * 2.0944; return { i, x: 128 + Math.cos(a) * 74, y: 94 + Math.sin(a * 1.3) * 36 + Math.sin(a) * 12, z: Math.sin(a) }; });
    list.sort((a, b) => b.z - a.z);
    for (const o of list) {
      const size = (36 - o.z * 9 + kick * 6) * grow;
      lines += draw(s, shapes[o.i], size, o.x, o.y, t * (1.7 + o.i * 0.4), t * (2.3 - o.i * 0.3), t * 0.7 + o.i, [120, 144, 120 + 48][o.i], 24);
      centres.push([o.x, o.y]);
    }
  } else {
    const out = f - (ctx.len - BEAT), zoom = out > 0 ? 1 + (out / 16) ** 3 * 5 : 1;
    const size = (54 + kick * 30) * zoom * Math.min(1, 0.4 + (f - 2 * 4 * 96) / 40), x = 128 + Math.sin(t * 2.2) * 30 * (zoom === 1), y = 92 + Math.sin(t * 3.1) * 14 * (zoom === 1);
    const a = t * 1.9, b = t * 2.4, c = t * 0.8;
    lines += draw(s, STAR[0], size, x, y, a, b, c, 120, 24);
    lines += draw(s, STAR[1], size, x, y, a, b, c, 144, 24) * 0.5;
    draw(s, STAR[0], size * 0.62, x, y, a, b, c, 168, 24);
    centres.push([x, y]);
    for (let i = 0; i < 2; i++) { const q = t * 3 + i * Math.PI; lines += draw(s, GEM, 16 + kick * 5, x + Math.cos(q) * 104, y + Math.sin(q) * 40, t * 4, t * 3, i, 168, 24); }
    if (out > BEAT - 5) { s.clear(140); s.border = 1; s.pal[1] = s.pal[140]; }
  }
  s.note('solid rows', Math.round(lines));
  const since = ctx.since(ctx.snares);                           // sparks fly off on the snare
  if (since < 22 && f < ctx.len - BEAT) for (let i = 0; i < 32; i++) {
    const [cx, cy] = centres[i % centres.length], a = rnd(i) * 6.2832, v = 4 + rnd(i + 40) * 5;
    s.sprite(cx - 8 + Math.cos(a) * v * since, cy - 8 + Math.sin(a) * v * since + since * since * 0.12, SPARK);
  }
  if (f < 192) caption(s, 'Solid 3D, 60 pictures a second', 176, 15, 0);
}
