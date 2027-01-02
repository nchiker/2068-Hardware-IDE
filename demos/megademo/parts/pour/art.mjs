// POUR's data, after film/scenes/pour.mjs: the swing tables, the bars' bytes, the colours, the letters, and 32 bytes a
// frame. The second rope is the mirror of the first (the part works it out); they swing so as to stay on the screen.
"use strict";
import { cues, smooth, rgbOf } from '../road/cues.mjs';
import { tiles, glyph, mix, shade } from '../../film/screen.mjs';
import { NAME } from '../../layout.mjs';

const FRAMES = 8 * 96, BEAT = 24, TAU = 2 * Math.PI, ROWS = 176;
const SWING = 52, LEVELS = 9;
const METAL = [0xB8C0D0, 0xD87830, 0x5078B8];
const LETTERS = [...NAME.toUpperCase().replaceAll(' ', '')];
const WIGGLE = (l) => l * 36 / (LEVELS - 1);             // the quick swing's size at level l

// page 0-8: the slow swing at nine sizes; 9-17: the quick swing; 18-20: a row's place in them (rows x 1.26, 1.64, 2.97)
// page 23: the backdrop row; 24: the wave behind (64 colours); 25-26: the metals (4 x 24, the fourth the first again)
export function tables() {
  const out = new Uint8Array(8192), page = (p) => out.subarray(p * 256);
  for (let i = 0; i < 256; i++) {
    const s = Math.sin(i * TAU / 256);
    for (let l = 0; l < LEVELS; l++) { page(l)[i] = Math.round(s * SWING * l / (LEVELS - 1)) & 255; page(9 + l)[i] = Math.round(s * WIGGLE(l)) & 255; }
    page(18)[i] = Math.floor(i * 1.263) & 255; page(19)[i] = Math.floor(i * 1.642) & 255; page(20)[i] = Math.floor(i * 2.973) & 255;
    page(23)[i] = 96 + ((i >> 2) & 31);
  }
  for (let i = 0; i < 64; i++) out.set(rgbOf(mix(0x080418, 0x301858, Math.max(0, Math.sin(i / 32 * TAU)))), 24 * 256 + i * 3);
  for (let m = 0; m < 4; m++) for (let i = 0; i < 24; i++) {
    const across = Math.sin((i + 0.5) / 24 * Math.PI);
    out.set(rgbOf(shade(METAL[m % 3], Math.max(0, across * 0.9 + (i > 5 && i < 9 ? 0.15 : 0) - 0.05))), 25 * 256 + (m * 24 + i) * 3);
  }
  return out;
}
function letter(ch) {                                    // film: pour.mjs
  const on = (x, y) => x >= 0 && y >= 0 && x < 32 && y < 32 && glyph(ch, x >> 2, y >> 1);
  return tiles(2, 2, (x, y) => {
    const X = x - 2, Y = y + 1;
    if (on(X, Y)) return on(X - 1, Y - 1) && on(X + 1, Y + 1) ? 1 + Math.min(5, y >> 2) : 15;
    return on(X - 2, Y) || on(X + 2, Y) || on(X, Y - 2) || on(X, Y + 2) ? 14 : 0;
  });
}
export function shapes() {                               // 4 shapes a letter of the name, in its order
  const out = new Uint8Array(LETTERS.length * 1024);
  LETTERS.forEach((ch, n) => letter(ch).forEach((p, k) => out.set(p.shape, (4 * n + k) * 256)));
  return out;
}
export function path() {
  const c = cues('POUR'), out = new Uint8Array(FRAMES * 32);
  const words = NAME.toUpperCase().split(' ');
  const u = (rad) => Math.floor(rad * 256 / TAU) & 255;
  for (let f = 0; f < FRAMES; f++) {
    const t = f / 60, kick = c.kick(f), wilder = smooth((f - 4 * 96) / 96), o = f - (FRAMES - BEAT);
    const apart = o > 0 ? smooth(o / (BEAT - 5)) : 0, grow = Math.min(1, f / 40), size = grow * (1 - apart * 0.7);
    const centre = Math.round(128 - 12 + apart * 260);
    const w = (v) => [v & 255, (v >> 8) & 255];
    const letters = [];
    words.forEach((word, line) => [...word].forEach((ch, i) => {
      const bounce = Math.abs(Math.sin((f / BEAT + i * 0.22 + line * 0.5) * Math.PI)) * 30;
      const x = Math.round(128 + (i - word.length / 2) * 33 + Math.sin(t * 1.7 + line * 3) * 10);
      const y = Math.round((line ? 118 : 46) - bounce + Math.max(0, 40 - f) * (line ? 5 : -5));
      letters.push(x, Math.max(0, Math.min(255, y + 64)));
    }));
    if (letters.length !== 16) throw new Error('eight letters');
    const size1 = Math.round(size * (44 + 8 * wilder) / SWING * (LEVELS - 1)), size2 = Math.round(Math.min(36, (22 + kick * 14) * size) / 36 * (LEVELS - 1));
    // the rope's left dot; the columns copied from; the swings' phases
    out.set([...w(centre), 24, 0, u(t * (2.9 + wilder)), u(-t * (4.1 - wilder * 1.7)), 0, 0, size1, 9 + size2,
      Math.floor(t * 14) & 31, Math.floor(f / 192) % 3, ...rgbOf(mix(0x100828, 0x8040C0, kick)),
      (f >= 192 ? 1 : 0) | (o > BEAT - 5 ? 4 : 0), ...letters], f * 32);
  }
  return out;
}
export const rows = ROWS;
