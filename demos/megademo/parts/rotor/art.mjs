// ROTOR (plan scene 8): the data. The floor's two textures, the camera of every floor picture (the Z80 only writes
// the row code from it and walks the rows), the 64 balls' formations, turns and sway of every video frame, and their
// shapes and colours.
"use strict";
import { events, beats } from '../../music/score.mjs';
import { ball, mix, smooth } from '../../film/screen.mjs';

const BANK = 8192, LEN = 1152, PICS = LEN / 2, N = 64;
const { kicks } = beats(events('ROTOR'));
const pulse = (f) => { let at = -1e9; for (const x of kicks) { if (x > f) break; at = x; } return Math.max(0, 1 - (f - at) / 10) ** 2; };
const w16 = (v) => { const x = Math.round(v) & 0xFFFF; return [x & 255, x >> 8]; };
const byte = (v) => Math.round(v) & 255;

// ---- the floors: 32 rows of 256, a pattern of 32 x 32 (colours 16-19)
export function floor(maze, flip, turned) {
  const out = new Uint8Array(BANK);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 256; x++) {
    const X = turned ? y : x & 31, Y = turned ? x & 31 : y, u = X & 15, v = Y & 15, odd = ((X >> 4) ^ (Y >> 4)) & 1;
    let c;
    if (!maze) c = odd ? (Math.abs(u - 8) + Math.abs(v - 8) < 4 ? 16 : 17) : (u % 6 < 2 ? 19 : 18);
    else {
      const way = ((X >> 4) + 2 * (Y >> 4)) & 3, [a, b] = way === 0 ? [u, v] : way === 1 ? [v, 15 - u] : way === 2 ? [15 - u, 15 - v] : [15 - v, u];
      c = (a >= 2 && a < 9 && Math.abs(b - 7.5) < 2) || (a >= 9 && a < 15 && Math.abs(b - 7.5) < 15 - a) ? 16 : (u < 1 || v < 1) ? 19 : 17 + ((u + v) >> 2 & 1);
    }
    out[(flip ? 31 - y : y) * 256 + x] = c;
  }
  return out;
}

// ---- a floor picture, 16 bytes. A row is walked from the right (the Z80 writes it with PUSH): du, dv from one texel to
// the next leftwards (8.8; dv never negative: else the texture stored upside down is used), u, v of the first row's
// right end, their steps down a row, flags (bit 0: upside down, bit 1: the maze), the border step, out
export function camera(p) {
  const f = p * 2, t = f / 60, kick = pulse(f), late = f >= 6 * 96;
  const out = f - (LEN - 24), dive = out > 0 ? smooth(out / 18) : 0;
  const zoom = (1.22 + Math.sin(t * 2.1) * 0.68 - kick * 0.36) * (1 - dive) / 2;
  const a = t * 1.6 + Math.sin(t * 2.9) * 0.9;
  const c = Math.cos(a) * zoom, d = Math.sin(a) * zoom;
  // the end: the middle of a square
  const px = (48 + t * 30 * (1 - dive) + Math.sin(t * 3.7) * 22 * (1 - dive)) / 2, py = (16 + t * 11 * (1 - dive) + Math.cos(t * 2.3) * 18 * (1 - dive)) / 2;
  const mx = (px * (1 - dive) + 8.5 * dive), my = (py * (1 - dive) + 8.5 * dive);
  let u = mx + 63 * c + 44 * d, v = my + 63 * d - 44 * c, du = -c, dv = -d, ru = -d, rv = c, flip = 0, turned = 0;
  // v costs the row code three times what u does: the faster of the two is walked as u, in a texture turned over
  if (Math.abs(dv) > Math.abs(du)) { turned = 1; [u, v, du, dv, ru, rv] = [v, u, dv, du, rv, ru]; }
  if (Math.round(dv * 256) < 0) { flip = 1; v = 32 - 1 / 256 - v; dv = -dv; rv = -rv; }
  return { flip, late, bytes: [...w16(du * 256), ...w16(dv * 256), ...w16(u * 256), ...w16(v * 256), ...w16(ru * 256), ...w16(rv * 256), flip | (late ? 2 : 0) | (turned ? 4 : 0), Math.min(23, Math.round((1 - kick) * 23)), 0, 0] };
}
export function path() {
  const out = new Uint8Array(2 * BANK);
  for (let p = 0; p < 1024; p++) out.set(camera(Math.min(p, PICS - 1)).bytes, p * 16);
  return out;
}

// ---- the swarm: four formations of 64, world units (film units / 1.8)
const S = 1 / 1.8;
const FORM = [
  (i) => { const a = i / N * 6.2832; return [Math.cos(a) * 100, Math.sin(a * 3) * 30, Math.sin(a) * 100]; },
  (i) => { const a = i * 0.39 + (i % 2) * Math.PI; return [Math.cos(a) * 62, (i - 32) * 3, Math.sin(a) * 62]; },
  (i) => [((i & 3) - 1.5) * 50, (((i >> 2) & 3) - 1.5) * 50, ((i >> 4) - 1.5) * 50],
  (i) => { const a = i / N * 6.2832; return [Math.sin(a) * 112, Math.sin(a * 2) * 64, Math.cos(a) * 46]; },
  (i) => { const a = i / N * 6.2832; return [Math.cos(a * 5) * 30 + Math.cos(a) * 30, -112 + Math.sin(a * 7) * 8, Math.sin(a) * 60]; },   // where they come from
];
const LEVELS = 16;
const kAt = (l) => 1.7 * 480 / (480 + 1.7 * (l * 8 - 64 + 4));
// persp: 16 depths of 256 values; forms at 4096; the ball shapes at 5376; colours at 6144
export function data() {
  const out = new Uint8Array(BANK);
  for (let l = 0; l < LEVELS; l++) for (let v = 0; v < 256; v++) { const s = (v << 24) >> 24; out[l * 256 + v] = byte(Math.max(-128, Math.min(127, s * kAt(l)))); }
  FORM.forEach((f, n) => { for (let i = 0; i < N; i++) out.set([...f(i).map((c) => byte(c * S)), 0], 4096 + n * 256 + i * 4); });
  [ball(4.5, 2, 6), ball(6, 2, 6), ball(7.5, 2, 6)].forEach((sh, i) => out.set(sh, 5376 + i * 256));
  const rgb = (c) => [c >> 16, (c >> 8) & 255, c & 255];
  const pals = [
    [0x500000, 0x900808, 0xD01810, 0xFF4830, 0xFFA080, 0xFFFFFF],          // balls: red ...
    [0x001860, 0x0048B0, 0x2080E0, 0x70C0FF, 0xC0E8FF, 0xFFFFFF],          // ... then blue
    [0xF8C800, 0x181000, 0x302400, 0x806000],                              // floor: black and yellow ...
    [0xFF70B0, 0x70C8FF, 0x4898E0, 0x281050],                              // ... then pink and sky blue
  ];
  pals.flatMap((p) => p.flatMap(rgb)).forEach((b, i) => { out[6144 + i] = b; });       // 18 + 18 + 12 + 12
  for (let late = 0; late < 2; late++) for (let i = 0; i < 24; i++) out.set(rgb(mix(late ? 0x100020 : 0x100800, late ? 0xFF70B0 : 0xF8C800, (1 - i / 23))), 6144 + 128 + late * 72 + i * 3);
  // by depth (z signed): which of the 16 perspective pages
  for (let z = 0; z < 256; z++) out[7168 + z] = 0xE0 + Math.max(0, Math.min(15, (((z << 24) >> 24) + 64) >> 3));
  return out;
}

// ---- a video frame of the swarm, 16 bytes: cos b, sin b, cos a, sin a (8.8), formation from and to, weight of `to`
// (0-256), the middle (x, y), hidden
export function swarmRec(f) {
  const t = f / 60, n = Math.floor(f / 192) % 4, t1 = f % 192;
  const w = t1 < 40 ? Math.round(256 * smooth(t1 / 36)) : 256;
  const from = f < 192 ? 4 : (n + 3) % 4;
  const tilt = 0.55 + Math.sin(t * 1.9) * 0.4, spin = t * 2.4;
  const out = f - (LEN - 24);
  return { bytes: [...w16(Math.cos(spin) * 256), ...w16(Math.sin(spin) * 256), Math.round((tilt - 0.15) / 0.8 * 31), 0, 0, 0, from, n, ...w16(w),
    byte(120 + Math.sin(t * 2.6) * 24), byte(80 + Math.sin(t * 3.4) * 10), out >= 0 ? 1 : 0, 0] };
}
export function swarm() {
  const out = new Uint8Array(3 * BANK);
  for (let f = 0; f < 1536; f++) out.set(swarmRec(Math.min(f, LEN - 1)).bytes, f * 16);
  return out;
}

// the tilt's two tables (cos a x v, sin a x v) for 32 angles from 0.15 to 0.95: 512 bytes each
export function tilts() {
  const out = new Uint8Array(2 * BANK);
  for (let k = 0; k < 32; k++) {
    const a = 0.15 + k / 31 * 0.8;
    [Math.cos(a), Math.sin(a)].forEach((c, t) => { for (let v = 0; v < 256; v++) out[k * 512 + t * 256 + v] = ((((v << 24) >> 24) * Math.round(c * 256) + 128) >> 8) & 255; });
  }
  return out;
}

// the morph's weights: page k holds v x k / 16, k = 0 to 16
export function weights() {
  const out = new Uint8Array(BANK);
  for (let k = 0; k <= 16; k++) for (let v = 0; v < 256; v++) out[k * 256 + v] = ((((v << 24) >> 24) * k + 8) >> 4) & 255;
  return out;
}
