// ROAD's data, after film/scenes/road.mjs: the wheel at 12 turns (a sixth of a circle: six spokes), a row of road for
// every distance in two bands, a row of sky and hills for every height over the horizon, the tables the row loop adds
// up, and one 16-byte record a frame.
"use strict";
import { writeFileSync } from 'node:fs';
import { cues, smooth, rgbOf } from './cues.mjs';

const TURNS = 12, FRAMES = 12 * 96, BEAT = 24, ROWS = 140, SKY = 100, WIDE = 512;
const DAY = [0x6A1E9A, 0xFF7AB0, 0x2E0F52, 0x54207A, 0x2A9A4A, 0x1C7038, 0x55525E, 0x46434E, 0xFF1830, 0xFFF4F0, 0xFFE060, 0x6A1E9A];
const NIGHT = [0x000010, 0x201060, 0x101038, 0x001858, 0x0A0A2A, 0x1A0048, 0x18181C, 0x000000, 0x00F0FF, 0xFF20C0, 0x80FF20, 0x8080FF];
const mix = (a, b, t) => rgbOf(a).map((v, i) => Math.round(v + (rgbOf(b)[i] - v) * t));

function wheelDot(x, y, spin) {                          // film: wheel()
  const dx = x - 63.5, dy = y - 63.5, r = Math.hypot(dx, dy), a = (((Math.atan2(dy, dx) - spin) % 6.283185) + 6.283185) % 6.283185;
  const light = 0.5 - (dx * 0.5 + dy * 0.7) / 130;
  const tone = (v) => 2 + Math.max(0, Math.min(5, Math.floor((light + v) * 5)));
  if (r > 63.5) return 0;
  if (r > 46) return ((Math.floor(a / (Math.PI / 12)) & 1) && r > 55) ? tone(-0.35) : tone(r > 60 || r < 49 ? 0.35 : 0);
  if (r < 13) return r < 5 ? 14 : tone(0.3);
  const spoke = Math.abs(((a % (Math.PI / 3)) - Math.PI / 6) * r);
  return spoke < 6 ? tone(spoke < 2 ? 0.3 : 0) : 0;
}
export function wheel() {                                // 12 x 16K: 64 shapes, row by row of tiles
  const out = new Uint8Array(TURNS * 16384);
  for (let f = 0; f < TURNS; f++) for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++)
    out[f * 16384 + ((y >> 4) * 8 + (x >> 4)) * 256 + (y & 15) * 16 + (x & 15)] = wheelDot(x, y, (f / TURNS) * (Math.PI / 3));
  return out;
}
// the tiles that are not empty (the four corners are)
const TILES = (() => { const w = wheel(), list = []; for (let n = 0; n < 64; n++) { let used = false; for (let f = 0; f < TURNS; f++) for (let i = 0; i < 256; i++) if (w[f * 16384 + n * 256 + i]) used = true; if (used) list.push(n); } return list; })();
export function shadow() {                               // four shapes: a flat black ellipse 64 x 13
  const out = new Uint8Array(1024);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 64; x++) {
    const u = (x - 31.5) / 32, v = (y - 7.5) / 6.5;
    if (u * u + v * v < 1) out[(x >> 4) * 256 + y * 16 + (x & 15)] = 8;
  }
  return out;
}
const dist = (i) => i + 1.5;
// Rows kept once (memory): the far 32 distances each, then one row for every two; the stars above the hills' sky
// repeat every 24 lines.
const NEAR = 32, ROADROWS = NEAR + (ROWS - NEAR) / 2, STARS = 24, SKYROWS = 40 + STARS;
const roadRow = (i) => (i < NEAR ? i : NEAR + ((i - NEAR) >> 1));
const skyRow = (h) => (h < 40 ? h : 40 + (h - 40) % STARS);
export function roadPicture() {                          // band 0 rows 0..139, then band 1: the road's middle at 256
  const out = new Uint8Array(2 * ROADROWS * WIDE);
  for (let band = 0; band < 2; band++) for (let j = 0; j < ROADROWS; j++) {
    const i = j < NEAR ? j : NEAR + 2 * (j - NEAR) + 0.5;
    const row = out.subarray((band * ROADROWS + j) * WIDE, (band * ROADROWS + j + 1) * WIDE), half = 6 + dist(i) * 1.25, cx = 256;
    const span = (x0, x1, c) => { x0 = Math.max(0, Math.round(x0)); x1 = Math.min(WIDE, Math.round(x1)); if (x1 > x0) row.fill(c, x0, x1); };
    row.fill(20 + band);
    span(cx - half * 1.2, cx + half * 1.2, band ? 24 : 25);
    span(cx - half, cx + half, 22 + band);
    if (band) { span(cx - half * 0.04 - 1, cx + half * 0.04 + 1, 26); span(cx - half * 0.52, cx - half * 0.48, 26); span(cx + half * 0.48, cx + half * 0.52, 26); }
  }
  return out;
}
const W = (2 * Math.PI) / 256;                           // the hills go round in 256 dots
const hill = (x, k) => Math.sin(x * 2 * k * W) * 7 + Math.sin(x * 5 * k * W + 2) * 4 + Math.sin(x * 8 * k * W) * 2;
const rnd = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
export function skyPicture() {                           // row h: h lines over the horizon; entry 27 = a star
  const out = new Uint8Array(SKYROWS * WIDE);
  for (let h = 1; h < SKYROWS; h++) for (let x = 0; x < WIDE; x++) {
    let v = 40 + Math.max(0, Math.min(39, 40 - h));
    if (h >= 40 && rnd((x % 256) * 7 + h * 301) > 0.992) v = 27;
    if (h < 22 + hill(x, 1)) v = 18;
    if (h < 11 + hill(x + 90, 2) * 0.8) v = 19;
    out[h * WIDE + x] = v;
  }
  return out;
}
const clamp = (v, m) => Math.max(-m, Math.min(m, Math.round(v)));
const BENDS = 31, SWAYS = 17, WIGS = 31, DISCS = 9;
export function tables(bank) {
  const out = new Uint8Array(3 * 8192), t0 = out.subarray(0, 8192), t1 = out.subarray(8192, 16384), t2 = out.subarray(16384);
  for (let i = 0; i < ROWS; i++) {
    const d = dist(i), z = 150 / d;
    t0[i] = Math.floor(z / 2.2 * 16) & 255;
    for (let b = 0; b < SWAYS; b++) t0[0x700 + b * 256 + i] = -clamp((b - 8) / 8 * 26 * (d / 110), 20) & 255;
    for (let p = 0; p < WIGS; p++) t1[(p + 1) * 256 + i] = -clamp(Math.sin(z * 0.55 + p / WIGS * 2 * Math.PI) * 46 * (d / 110), 36) & 255;
    for (let b = 0; b < BENDS; b++) t2[b * 256 + i] = -clamp((b - 15) / 15 * 1.9 * z * z * 0.42 * 1.6, 70) & 255;
  }
  for (let page = 0; page < 6; page++) for (let i = 0; i < 256; i++) {   // pages 1-6: the rows' places: road mid 0, hi 0, mid 1, hi 1, sky mid, hi
    const sky = page >= 4, row = sky ? skyRow(Math.min(i, SKY - 1)) : (page >> 1) * ROADROWS + roadRow(Math.min(i, ROWS - 1));
    const at = (sky ? bank.SKYPIC : bank.ROADPIC) * 8192 + row * WIDE;
    t0[256 + page * 256 + i] = page & 1 ? at >> 16 : (at >> 8) & 255;
  }
  for (let n = 0; n < DISCS; n++) {                      // the gold disc of the way out: half-width of each line
    const r = (n + 1) ** 2 * 1.6;
    for (let y = 0; y < 176; y++) t0[0x1800 + n * 176 + y] = Math.min(128, Math.round(Math.sqrt(Math.max(0, r * r - (y - 96) ** 2))));
  }
  return out;
}
export function include(dir) {
  writeFileSync(dir + 'tiles.inc', 'NTILES equ ' + TILES.length + '\n' + TILES.map((n) => '        db ' + (n & 7) * 16 + ',' + (n >> 3) * 16 + ',' + n).join('\n') + '\n');
  const pal = (P, night) => {
    const e = new Array(256).fill(0).map(() => [0, 0, 0]);
    for (let i = 0; i < 6; i++) e[2 + i] = mix(0x5A2800, 0xFFF090, i / 5);
    e[8] = [0, 0, 0]; e[14] = rgbOf(0xFF6000); e[15] = [255, 255, 255];
    P.forEach((c, i) => { e[16 + i] = rgbOf(c); });
    for (let i = 0; i < 40; i++) e[40 + i] = mix(P[0], P[1], (i / 39) ** 1.5);
    if (!night) e[27] = e[40];                           // no stars by day
    e[30] = rgbOf(0xE8A820);
    return e.flat();
  };
  const db = (name, list) => name + ':\n' + Array.from({ length: Math.ceil(list.length / 48) }, (_, i) => '        db ' + list.slice(48 * i, 48 * i + 48).join(',')).join('\n') + '\n';
  writeFileSync(dir + 'pal.inc', db('palday', pal(DAY, false).slice(0, 80 * 3)) + db('palnight', pal(NIGHT, true).slice(0, 80 * 3)));
}

// a frame: horizon, sway page, bend page, wiggle page, band speed, sky offset, wheel x, wheel top (2), wheel turn,
// border red green blue, flags (1 night, 2 no caption, 4 disc, 8 all gold), disc number, spare
export function path() {
  const c = cues('ROAD'), out = new Uint8Array(FRAMES * 16);
  for (let f = 0; f < FRAMES; f++) {
    const t = f / 60, kick = c.kick(f), night = f >= 4 * 96, twist = f >= 8 * 96, o = f - (FRAMES - BEAT);
    const horizon = Math.round(66 + Math.sin(t * 1.9) * 16 + Math.sin(t * 0.83) * 8);
    const bend = (twist ? 1.9 : 1) * Math.sin(t * 1.3);
    const sway = Math.sin(t * 2.3);
    const wig = twist ? 1 + Math.floor((((t * 5) / (2 * Math.PI)) % 1) * WIGS) % WIGS : 0;
    const hop = (f % (2 * BEAT)) / (2 * BEAT), wx = 128 + Math.sin(t * 2.6) * 58, wy = 108 - Math.sin(hop * Math.PI) * 52;
    const rush = o > 0 ? smooth(o / 14) : 0, enter = Math.min(1, 0.2 + f / 30);      // the wheel drops in from above
    const x = wx + (128 - wx) * rush - 64, y = Math.round((wy + (96 - wy) * rush) - 64 - (1 - enter) * 150);
    const spin = ((t * 5.5) % (Math.PI / 3)) / (Math.PI / 3);
    const disc = o > 10 && o < 20;
    const colour = night ? mix(0x100020, 0xFF20C0, kick) : mix(0x4A1470, 0xFF80A0, kick);
    out.set([horizon,
      0xC7 + 8 + Math.round(sway * 8),
      0xE0 + 15 + Math.round(bend / 1.9 * 15),
      0xA0 + wig,
      Math.floor(t * 16 / 2.2 * 16) & 255,
      Math.floor(t * 40) & 255,
      Math.max(0, Math.round(x)),
      y & 255, (y >> 8) & 255,
      Math.floor(spin * TURNS) % TURNS,
      ...colour,
      (night ? 1 : 0) | (f >= 192 ? 2 : 0) | (disc ? 4 : 0) | (o >= 20 ? 8 : 0) | (o > 0 ? 16 : 0),
      disc ? o - 11 : 0, 0], f * 16);
  }
  return out;
}
