// 3 ROAD: every row of the road is its own copy from a road picture; a golden wheel of 64 sprites spins and leaps.
"use strict";
import { BEAT } from '../music.mjs';
import { span, disc, tiles, rnd, mix, caption, smooth } from '../screen.mjs';

const DAY = [0x6A1E9A, 0xFF7AB0, 0x2E0F52, 0x54207A, 0x2A9A4A, 0x1C7038, 0x55525E, 0x46434E, 0xFF1830, 0xFFF4F0, 0xFFE060, 0xFFFFFF];
const NIGHT = [0x000010, 0x201060, 0x101038, 0x001858, 0x0A0A2A, 0x1A0048, 0x18181C, 0x000000, 0x00F0FF, 0xFF20C0, 0x80FF20, 0x8080FF];

function wheel(spin) {                                          // 128 dots across: a thick tyre, six spokes, a hub
  return tiles(8, 8, (x, y) => {
    const dx = x - 63.5, dy = y - 63.5, r = Math.hypot(dx, dy), a = (((Math.atan2(dy, dx) - spin) % 6.283185) + 6.283185) % 6.283185;
    const light = 0.5 - (dx * 0.5 + dy * 0.7) / 130;
    const tone = (v) => 2 + Math.max(0, Math.min(5, Math.floor((light + v) * 5)));
    if (r > 63.5) return 0;
    if (r > 46) return ((Math.floor(a / (Math.PI / 12)) & 1) && r > 55) ? tone(-0.35) : tone(r > 60 || r < 49 ? 0.35 : 0);
    if (r < 13) return r < 5 ? 14 : tone(0.3);
    const spoke = Math.abs(((a % (Math.PI / 3)) - Math.PI / 6) * r);
    return spoke < 6 ? tone(spoke < 2 ? 0.3 : 0) : 0;
  });
}
const hill = (x, k) => Math.sin(x * 0.049 * k) * 7 + Math.sin(x * 0.0123 * k * 8 + 2) * 4 + Math.sin(x * 0.19 * k) * 2;

export function road(s, f, ctx) {
  const kick = ctx.kick(), t = f / 60, night = f >= 4 * 96, twist = f >= 8 * 96;
  const P = night ? NIGHT : DAY;
  for (let i = 0; i < 6; i++) s.pal[2 + i] = mix(0x5A2800, 0xFFF090, i / 5);
  s.pal[14] = 0xFF6000; s.pal[15] = 0xFFFFFF;
  s.pal.set(P, 16);                                               // 16 sky, 17 horizon, 18 far hill, 19 near hill, 20-21 grass, 22-23 road, 24 kerb, 25 kerb, 26 line, 27 star
  for (let i = 0; i < 40; i++) s.pal[40 + i] = mix(P[0], P[1], (i / 39) ** 1.5);
  const horizon = Math.round(66 + Math.sin(t * 1.9) * 16 + Math.sin(t * 0.83) * 8);
  for (let y = 0; y < horizon; y++) {                           // sky and hills: one offset a row, since a row is one copy
    span(s, y, 0, 256, 40 + Math.max(0, Math.min(39, y - horizon + 40)));
    for (let x = 0; x < 256; x++) {
      if (night && rnd(((x + Math.floor(t * 40)) % 1024) * 7 + y * 301) > 0.994) s.pix[y * 256 + x] = 27;
      if (y > horizon - 22 + hill(x + Math.floor(t * 40), 1)) s.pix[y * 256 + x] = 18;
      if (y > horizon - 11 + hill(x + Math.floor(t * 40) + 90, 2) * 0.8) s.pix[y * 256 + x] = 19;
    }
  }
  const speed = t * 16, bend = (twist ? 1.9 : 1) * Math.sin(t * 1.3);
  for (let y = horizon; y < 176; y++) {                          // one copy a row, each from its own place
    const d = y - horizon + 1.5, z = 150 / d, phase = z + speed;
    const curve = bend * z * z * 0.42 + (twist ? Math.sin(z * 0.55 + t * 5) * 46 * (d / 110) : 0);
    const cx = 128 + Math.max(-300, Math.min(300, curve * 1.6)) + Math.sin(t * 2.3) * 26 * (d / 110);
    const half = 6 + d * 1.25, band = Math.floor(phase / 2.2) & 1;
    span(s, y, 0, 256, 20 + band);
    span(s, y, cx - half * 1.2, cx + half * 1.2, band ? 24 : 25);
    span(s, y, cx - half, cx + half, 22 + band);
    if (band) { span(s, y, cx - half * 0.04 - 1, cx + half * 0.04 + 1, 26); span(s, y, cx - half * 0.52, cx - half * 0.48, 26); span(s, y, cx + half * 0.48, cx + half * 0.52, 26); }
  }
  span(s, 176, 0, 0, 0);
  for (let y = 176; y < 192; y++) span(s, y, 0, 256, 0);
  s.pal[0] = 0x000000;
  const out = f - (ctx.len - BEAT);
  const hop = (f % (2 * BEAT)) / (2 * BEAT), wx = 128 + Math.sin(t * 2.6) * 58, wy = 108 - Math.sin(hop * Math.PI) * 52;
  const rush = out > 0 ? smooth(out / 14) : 0;
  const enter = Math.min(1, 0.2 + f / 30);
  for (const p of wheel(t * 5.5)) s.sprite((wx + (128 - wx) * rush) - 64 + p.dx, (wy + (96 - wy) * rush) - 64 + p.dy + (1 - enter) * 150, p.shape);
  if (!twist || out < 0) { const w = 52 - (108 - wy) * 0.5; for (let i = -6; i <= 6; i++) span(s, 168 + i, wx - w * Math.sqrt(1 - (i / 7) ** 2), wx + w * Math.sqrt(1 - (i / 7) ** 2), 0); }   // its shadow
  if (out > 10) { disc(s, 128, 96, (out - 10) ** 2 * 1.6, 30); s.pal[30] = 0xE8A820; if (out > BEAT - 5) { s.clear(30); s.sprites = []; } }
  s.border = 1; s.pal[1] = night ? mix(0x100020, 0xFF20C0, kick) : mix(0x4A1470, 0xFF80A0, kick);
  if (f < 192) caption(s, 'Every row moves by itself', 176, 15, 0);
}
