// 8 ROTOR: a floor that spins, zooms and lurches at 30, 128 x 88 doubled, under 64 glass balls in formation at 60.
"use strict";
import { BEAT } from '../music.mjs';
import { ball, turn, eye, mix, smooth, caption } from '../screen.mjs';

const T = 64, checks = new Uint8Array(T * T), maze = new Uint8Array(T * T);
for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
  const u = x & 31, v = y & 31;
  checks[y * T + x] = (((x >> 5) ^ (y >> 5)) & 1) ? (Math.abs(u - 16) + Math.abs(v - 16) < 7 ? 16 : 17) : (u % 12 < 4 ? 19 : 18);
  const way = ((x >> 5) + 2 * (y >> 5)) & 3, [a, b] = way === 0 ? [u, v] : way === 1 ? [v, 31 - u] : way === 2 ? [31 - u, 31 - v] : [31 - v, u];
  const arrow = (a >= 4 && a < 18 && Math.abs(b - 16) < 4) || (a >= 18 && a < 29 && Math.abs(b - 16) < 29 - a);
  maze[y * T + x] = arrow ? 16 : (u < 3 || v < 3) ? 19 : 17 + ((u + v) >> 4 & 1);
}
const BALL = [ball(4.5, 2, 6), ball(6, 2, 6), ball(7.5, 2, 6)];
const N = 64;
const FORM = [
  (i) => { const a = i / N * 6.2832; return [Math.cos(a) * 100, Math.sin(a * 3) * 26, Math.sin(a) * 100]; },
  (i) => { const a = i * 0.39 + (i % 2) * Math.PI; return [Math.cos(a) * 62, (i - 32) * 2.7, Math.sin(a) * 62]; },
  (i) => [((i & 3) - 1.5) * 46, (((i >> 2) & 3) - 1.5) * 46, ((i >> 4) - 1.5) * 46],
  (i) => { const a = i / N * 6.2832; return [Math.sin(a) * 112, Math.sin(a * 2) * 58, Math.cos(a) * 46]; },
];

export function rotor(s, f, ctx) {
  const pf = f & ~1, t = pf / 60, kick = ctx.kickAt(pf), late = pf >= 6 * 96;
  const floor = late ? [0xFF70B0, 0x70C8FF, 0x4898E0, 0x281050] : [0xF8C800, 0x181000, 0x302400, 0x806000];
  s.pal.set([0, 0, ...(late ? [0x001860, 0x0048B0, 0x2080E0, 0x70C0FF, 0xC0E8FF, 0xFFFFFF] : [0x500000, 0x900808, 0xD01810, 0xFF4830, 0xFFA080, 0xFFFFFF])], 0);
  s.pal[15] = 0xFFFFFF; s.pal.set(floor, 16);
  const out = f - (ctx.len - BEAT), dive = out > 0 ? smooth(out / (BEAT - 6)) : 0;
  const zoom = (1.5 + Math.sin(t * 2.1) * 0.9 - kick * 0.45) * (1 - dive * 0.985), a = t * 1.6 + Math.sin(t * 2.9) * 0.9;
  const c = Math.cos(a) * zoom, d = Math.sin(a) * zoom;
  const px = 48 + t * 30 * (1 - dive) + Math.sin(t * 3.7) * 22 * (1 - dive), py = 16 + t * 11 * (1 - dive) + (dive ? 0 : Math.cos(t * 2.3) * 18);
  const tex = late ? maze : checks;
  for (let y = 0; y < 88; y++) for (let x = 0; x < 128; x++) {
    const dx = x - 64, dy = y - 44, u = Math.floor(px + dx * c - dy * d) & (T - 1), v = Math.floor(py + dx * d + dy * c) & (T - 1);
    const colour = tex[v * T + u], at = y * 512 + x * 2;
    s.pix[at] = s.pix[at + 1] = s.pix[at + 256] = s.pix[at + 257] = colour;
  }
  s.pix.fill(0, 176 * 256, 192 * 256);
  const ft = f / 60, n = Math.floor(f / 192), m = smooth((f % 192) / 36), now = FORM[n % 4], was = FORM[(n + 3) % 4];
  const list = [];
  for (let i = 0; i < N && !dive; i++) {
    let p = now(i);
    if (m < 1) { const q = n ? was(i) : [p[0] * 4, p[1] * 4 - 200, p[2]]; p = p.map((x, k) => q[k] + (x - q[k]) * m); }
    p = turn(p, 0.55 + Math.sin(ft * 1.9) * 0.4, ft * 2.4, Math.sin(ft * 1.2) * 0.5);
    list.push(eye(p, 128 + Math.sin(ft * 2.6) * 24, 88 + Math.sin(ft * 3.4) * 10, 300));
  }
  list.sort((p, q) => p[2] - q[2]);                               // the nearest first: they lie on top
  for (const [x, y, z] of list) s.sprite(x - 8, y - 8, BALL[z < -40 ? 2 : z < 40 ? 1 : 0]);
  if (out > BEAT - 5) { s.clear(16); s.border = 1; s.pal[1] = s.pal[16]; }
  else { s.border = 1; s.pal[1] = mix(0x100800, late ? 0xFF70B0 : 0xF8C800, kick); }
  if (f < 192) caption(s, 'CPU spin and zoom, 64 sprites', 176, 15, 0);
}
