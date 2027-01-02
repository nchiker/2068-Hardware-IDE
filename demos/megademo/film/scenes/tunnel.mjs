// 5 TUNNEL: a twisting ribbed tunnel at 128 x 88 doubled, its far end swinging, and a spiked mine of 36 sprites.
"use strict";
import { BEAT } from '../music.mjs';
import { tiles, turn, mix, rgb, caption, smooth } from '../screen.mjs';

const W = 200, H = 150, angle = new Float32Array(W * H), depth = new Float32Array(W * H);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const dx = x - W / 2 + 0.5, dy = y - H / 2 + 0.5;
  angle[y * W + x] = Math.atan2(dy, dx) / 6.2832 + 0.5; depth[y * W + x] = 900 / (Math.hypot(dx, dy) + 2);
}
const SPIKES = [];
for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) for (const c of [-1, 0, 1]) { const n = Math.abs(a) + Math.abs(b) + Math.abs(c); if (n === 1 || n === 3) { const l = Math.hypot(a, b, c); SPIKES.push([a / l, b / l, c / l]); } }

function mine(t) {
  const img = new Uint8Array(96 * 96);
  const dirs = SPIKES.map((v) => turn(v, t * 2.3, t * 3.1, t)).sort((a, b) => b[2] - a[2]);
  const spike = (d) => { for (let r = 14; r < 46; r += 0.7) { const w = (46 - r) / 6, x = 48 + d[0] * r, y = 48 + d[1] * r;
    for (let v = -Math.ceil(w); v <= w; v++) for (let u = -Math.ceil(w); u <= w; u++) if (u * u + v * v <= w * w + 0.3) { const X = Math.round(x + u), Y = Math.round(y + v); if (X >= 0 && X < 96 && Y >= 0 && Y < 96) img[Y * 96 + X] = r > 41 ? 15 : 2 + Math.max(0, Math.min(4, Math.round(2 - d[2] * 2 - (u + v) * 0.5))); } } };
  dirs.filter((d) => d[2] >= 0).forEach(spike);
  for (let y = 0; y < 96; y++) for (let x = 0; x < 96; x++) {
    const dx = (x - 47.5) / 23, dy = (y - 47.5) / 23, q = dx * dx + dy * dy;
    if (q < 1) { const l = Math.max(0, -dx * 0.5 - dy * 0.6 + Math.sqrt(1 - q) * 0.65); img[y * 96 + x] = 7 + Math.min(6, Math.floor(l * 7)); }
  }
  dirs.filter((d) => d[2] < 0).forEach(spike);
  return tiles(6, 6, (x, y) => img[y * 96 + x]);
}

export function tunnel(s, f, ctx) {
  const pf = f & ~1, t = pf / 60, kick = ctx.kickAt(pf), lava = pf >= 4 * 96, fast = pf >= 8 * 96;
  for (let i = 0; i < 5; i++) s.pal[2 + i] = mix(0x181820, 0x9098A8, i / 4);
  for (let i = 0; i < 7; i++) s.pal[7 + i] = mix(0x180000, 0xFF3020, i / 6);
  s.pal[14] = 0xFFC040; s.pal[15] = 0xFFFFFF; s.pal[0] = 0;
  // 4 materials x 24 depths of light: dark near the eye's edge, bright at the far end
  const base = lava ? [0x501008, 0xD84808, 0x802000, 0xFFC830] : [0x203848, 0x5898B8, 0x102028, 0xA8F0FF];
  const white = f - (ctx.len - BEAT);
  for (let m = 0; m < 4; m++) for (let d = 0; d < 24; d++) {
    let c = mix(base[m], 0x000000, Math.max(0, (8 - d) / 11));
    c = mix(c, lava ? 0xFFF0B0 : 0xF0FFFF, Math.max(0, (d - 15) / 9));
    if (white > 0) c = mix(c, 0xFFFFFF, white / 18);
    s.pal[32 + m * 24 + d] = c;
  }
  const spin = fast ? -(t - 12.8) * 0.5 + 1.28 : t * 0.1, travel = fast ? 5.12 * 14 + (t - 12.8) * 28 : lava ? t * 14 : t * 14;
  const ox = Math.round(W / 2 - 64 + Math.sin(t * 2.1) * 22), oy = Math.round(H / 2 - 44 + Math.cos(t * 1.7) * 16);
  const flash = (ctx.since(ctx.kicks, pf) / 24);
  for (let y = 0; y < 88; y++) for (let x = 0; x < 128; x++) {
    const i = (y + oy) * W + x + ox, z = depth[i], v = z / 5 + travel, u = angle[i] * 12 + spin * 12 + Math.sin(z * 0.09 + t * 2) * 1.5;
    const rib = (v % 1 + 1) % 1 < 0.22;
    let m = rib ? 3 : ((Math.floor(u) + Math.floor(v)) & 1) ? 1 : 0;
    if (!rib && ((u % 1 + 1) % 1 < 0.12)) m = 2;
    let d = Math.max(0, Math.min(23, Math.round(z / 3.4)));
    if (Math.abs(z - (80 - flash * 85)) < 4) d = Math.min(23, d + 10);   // a flash running towards us on the beat
    const c = 32 + m * 24 + d, at = y * 512 + x * 2;
    s.pix[at] = s.pix[at + 1] = s.pix[at + 256] = s.pix[at + 257] = c;
  }
  s.note('texture dots', 128 * 88);
  s.pix.fill(0, 176 * 256, 192 * 256);
  const dodge = Math.sin(t * 2.9) * 60, mx = 128 + dodge + Math.sin(t * 5.3) * 16, my = 88 + Math.cos(t * 3.7) * 36 - kick * 14;
  if (f > 12) for (const p of mine(t)) s.sprite(mx - 48 + p.dx, my - 48 + p.dy + Math.max(0, 40 - f) * 4, p.shape);
  if (white > BEAT - 5) { s.clear(15); s.sprites = []; }
  s.border = 1; s.pal[1] = white > 0 ? mix(0, 0xFFFFFF, white / 18) : mix(0x081018, lava ? 0xC04000 : 0x3080A0, kick);
  if (f < 192) caption(s, '11,000 texture dots, 30 a second', 176, 15, 0);
}
