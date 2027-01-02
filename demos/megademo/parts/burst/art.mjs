// BURST (plan scene 1): the data. The Z80 places each of the 64 balls from ready sine pages (64 radii), by a record a
// frame: four radii, four start angles and four steps a ball, so every formation below is only a row of numbers.
"use strict";
import { NAME } from '../../layout.mjs';
import { ball, mix, shade, smooth, rnd } from '../../film/screen.mjs';

const BANK = 8192, LEN = 768, BEAT = 24;
export const CY = 88, TITLE_Y = 52, TITLE_ROWS = 88, ROW = 176;
const rgb = (c) => [c >> 16, (c >> 8) & 255, c & 255];
const u = (v) => Math.round(v) & 255;

// ---- sine pages: page k holds sin(angle) x 2k, angle 0-255
export function sines() {
  const out = new Uint8Array(2 * BANK);
  for (let k = 0; k < 64; k++) for (let a = 0; a < 256; a++) out[k * 256 + a] = u(Math.sin(a / 256 * 6.2832) * 2 * k);
  return out;
}
// ---- the stars' tracks: 64 directions of 64 steps, each a screen address (off the picture: a spare byte)
export const SINK = 0x3FFE;
export function tracks() {
  const out = new Uint8Array(BANK);
  for (let d = 0; d < 64; d++) {
    const a = (d + rnd(d) * 0.8) / 64 * 6.2832, r0 = 8 + rnd(d + 900) * 38;
    for (let p = 0; p < 64; p++) {
      const r = r0 / (1 - p / 66), x = Math.round(128 + Math.cos(a) * r), y = Math.round(CY + Math.sin(a) * r);
      const at = x >= 0 && x < 256 && y >= 0 && y < 160 ? 0x4000 + y * 256 + x : SINK;
      out.set([at & 255, at >> 8], d * 128 + p * 2);
    }
  }
  return out;
}

// ---- the title: 88 rows of 176, the middle of the picture; the value is the block's row (16-22), 24-30 on its top line
const LETTERS = {
  E: '11111100001000011110100001000011111', A: '01110100011000111111100011000110001', L: '10000100001000010000100001000011111',
  P: '11110100011000111110100001000010000', 2: '01110100010000100010001000100011111', 0: '01110100011001110101110011000101110',
  6: '00110010001000011110100011000101110', 8: '01110100011000101110100011000101110',
};
const BLOCKS = [];                                             // x from the middle, y from screen line 96, letter, row
const WORDS = NAME.toUpperCase().split(' ');
let count = 0;
WORDS.forEach((word, line) => [...word].forEach((ch, i) => {
  for (let v = 0; v < 7; v++) for (let c = 0; c < 5; c++) if (LETTERS[ch][v * 5 + c] === '1') BLOCKS.push([(i - word.length / 2) * 32 + c * 5 + 3, -44 + line * 50 + v * 5, count, v]);
  count++;
}));
if (count !== 8) throw new Error('burst: the title should have 8 letters');
export function title() {
  const out = new Uint8Array(2 * BANK);
  for (const [x, y, , v] of BLOCKS) for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) {
    const row = 96 + y + r - TITLE_Y, col = 88 + x + c;
    if (r < 4 && c < 4) out[row * ROW + col] = (r === 0 ? 24 : 16) + v;
    else out[row * ROW + col] = 16 + Math.max(0, v - 2);
  }
  return out;
}

// ---- a frame's record, 16 bytes: four sine pages (x1 x2 y1 y2), four start angles, four steps, the centre, the
// first of the ball shapes, what to do (0 formation, 1 title arriving, 2 title turning, 3 flight, 4 the disc)
const page = (r) => 0xA0 + Math.max(0, Math.min(63, Math.round(Math.abs(r) / 2)));
const turned = (r) => (r < 0 ? 128 : 0);
function rec(x1, x2, y1, y2, ph, step, cx, cy, shape, what) {
  return [page(x1), page(x2), page(y1), page(y2), u(ph[0] + turned(x1)), u(ph[1] + turned(x2)), u(ph[2] + turned(y1)), u(ph[3] + turned(y2)), ...step.map(u), u(cx), u(cy), shape, what];
}
const COS = 64;                                                // a start angle that makes a sine a cosine
export function frameRec(f) {
  if (f < 4 * 96) {                                            // a burst every second beat, each another figure
    const n = Math.floor(f / (2 * BEAT)), t = (f % (2 * BEAT)) / (2 * BEAT), out = 1 - (1 - Math.min(1, t * 1.6)) ** 3;
    const R = out * 104 + t * 20, turn = t * 95, size = [0, 1, 1, 2, 2, 2, 3, 3][n];
    const ring = (dir) => { const w = turn * dir; return [w + COS, 0, w, 0]; };
    switch (n) {
      case 0: return rec(R, 0, R * 0.74, 0, ring(1), [4, 0, 4, 0], 120, CY - 8, size, 0);
      case 1: return rec(R * 0.72, R * 0.3, R * 0.54, R * 0.22, [-turn + COS, turn * 2 + COS, -turn, turn * 2], [4, 128 + 4, 4, 128 + 4], 120, CY - 8, size, 0);   // two rings, one inside the other
      case 2: return rec(R * 0.68, R * 0.36, R * 0.5, R * 0.28, [turn + COS, -turn * 2 + COS, turn, -turn * 2], [4, -20, 4, -20], 120, CY - 8, size, 0);          // a flower of six
      case 3: return rec(R, 0, R * 0.7, 0, [turn + COS, 0, turn * 2, 0], [4, 0, 8, 0], 120, CY - 8, size, 0);                                                      // a figure of eight
      case 4: return rec(R * 0.6, R * 0.5, R * 0.45, R * 0.36, [turn * 1.5 + COS, turn + COS, turn * 1.5, turn], [4, 32, 4, 32], 120, CY - 8, size, 0);           // eight little loops
      case 5: return rec(R * 0.9, R * 0.2, R * 0.72, 0, [-turn * 2 + COS, turn * 3 + COS, -turn, 0], [12, 4, 8, 0], 120, CY - 8, size, 0);                        // a woven band
      case 6: return rec(R * 0.76, R * 0.3, R * 0.56, R * 0.22, [turn + COS, turn + COS, turn, turn + 128], [4, -12, 4, -12], 120, CY - 8, size, 0);              // a square
      default: {                                               // spin out, then everything rushes back in
        const q = t < 0.5 ? out : 1 - smooth((t - 0.5) * 2), w = turn * 3;
        return rec(q * 90, q * 34, q * 70, q * 26, [w + COS, -w + COS, w, -w], [8, -12, 8, -12], 120, CY - 8, 3, 0);
      }
    }
  }
  if (f < 6 * 96) {                                            // the title: balls rush in to each next letter pair
    const t = f - 4 * 96, in1 = (t % BEAT) / BEAT, d = (1 - smooth(in1 / 0.72)) * 126;
    return rec(d, 118, d * 0.8, 78, [in1 * 120 + COS, t * 1.8 + COS, in1 * 120, t * 1.8], [37, 11, 37, 11], 120, CY - 8, in1 < 0.72 ? 5 : 4, 1);
  }
  const t = f - 6 * 96;
  if (t < 72) {                                                // edge on
    const c = Math.cos(t / 72 * Math.PI / 2 * 5);
    return rec(122, 0, 44 * c, 30, [-t * 2 + COS, 0, -t * 2, t * 4], [4, 0, 4, 12], 120, CY, 1, 2);
  }
  // flight: x1 carries the clock; the last beat is the disc
  const out = f - (LEN - BEAT);
  return [u((t - 72) * 3.5), u(Math.max(0, out)), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 120, CY, 0, out >= 0 ? 4 : 3];
}
export function path() {
  const out = new Uint8Array(2 * BANK);
  for (let f = 0; f < 1024; f++) out.set(frameRec(Math.min(f, LEN - 1)), f * 16);
  return out;
}

// ---- the sparks' radius and the colours, a frame each, 8 bytes: radius, their colour, border (3), the ring turn
export function beats_() {
  const out = new Uint8Array(BANK);
  for (let f = 0; f < 1024; f++) {
    const beat = f % (2 * BEAT), t = beat / (2 * BEAT), kick = Math.max(0, 1 - (f % (f < 4 * 96 ? 2 * BEAT : BEAT)) / 10) ** 2;
    const r = f < 4 * 96 ? Math.round((1 - (1 - t) ** 2) * 45) * 2 : 0;
    out.set([r, beat < 14 ? 11 : beat < 30 ? 7 : 5, ...rgb(mix(0x000000, 0xC04800, kick)), (f * 1) & 255, 0, 0], f * 8);
  }
  return out;
}

// ---- edge on: for each of 72 frames, the title row each screen line 52-139 shows (88: none)
export function turnRows() {
  const out = new Uint8Array(72 * TITLE_ROWS).fill(TITLE_ROWS);
  for (let t = 0; t < 72; t++) {
    const c = Math.cos(t / 72 * Math.PI / 2 * 5);
    if (Math.abs(c) < 0.03) continue;
    for (let y = 0; y < TITLE_ROWS; y++) {
      const src = Math.round((y + TITLE_Y - 96) / c) + 96 - TITLE_Y;
      if (src >= 0 && src < TITLE_ROWS) out[t * TITLE_ROWS + y] = src;
    }
  }
  return out;
}

// ---- one bank of small things, at these places
export function misc() {
  const out = new Uint8Array(BANK);
  // 0: the eight ball shapes (orange 4-7, white hot 8-11)
  [3, 4.5, 6, 7.9].forEach((r, i) => { out.set(ball(r, 4, 4), i * 256); out.set(ball(r, 8, 4), 1024 + i * 256); });
  // 2048: 40 targets (x, y from the middle) for each of 8 letters
  for (let g = 0; g < 8; g++) {
    const mine = BLOCKS.filter((b) => b[2] === g);
    for (let i = 0; i < 40; i++) { const [x, y] = mine[Math.floor(i * mine.length / 40)]; out.set([u(x + 3), u(y - 5 + 8)], 2048 + g * 80 + i * 2); }
  }
  // 3072: 64 balls of the flight: x angle, y angle (sine pages turn them into x0 x radius / 64), depth
  for (let i = 0; i < 64; i++) {
    const [x, y] = BLOCKS[Math.floor(i * BLOCKS.length / 64)];
    const asin = (v) => u(Math.asin(Math.max(-1, Math.min(1, v / 70))) / 6.2832 * 256);
    out.set([asin(x + (rnd(i + 7) - 0.5) * 16), asin(y + 3), Math.floor(rnd(i) * 256), 0], 3072 + i * 4);
  }
  // 3328, 3584: by depth, the sine page and the shape's size
  for (let z = 0; z < 256; z++) {
    const k = 0.25 + (z / 256) ** 2 * 1.75;
    out[3328 + z] = page(70 * k);
    out[3584 + z] = Math.min(3, Math.floor(z / 64));
  }
  // 3840: the title's colours: 6 turns of entries 16-31
  for (let k = 0; k < 6; k++) for (let e = 0; e < 16; e++) {
    const v = e & 7, level = Math.min(7, 2 + ((v + k) % 6) + (e >= 8 ? 2 : 0));
    out.set(rgb(shade(0xFF7A18, level / 7)), 3840 + k * 48 + e * 3);
  }
  // 4128: entries 0-15: black, two stars, the border, orange 4-7, white hot 8-11
  const base = [0x000000, 0x706898, 0xB8B0E0, 0x000000];
  for (let i = 0; i < 4; i++) base[4 + i] = shade(0xFF8A10, i / 3);
  for (let i = 0; i < 4; i++) base[8 + i] = shade(0xFFE0A0, i / 3);
  base[12] = base[13] = base[14] = 0; base[15] = 0xFFFFFF;
  base.forEach((c, i) => out.set(rgb(c), 4128 + i * 3));
  return out;
}
export const FINAL = rgb(shade(0xFFE0A0, 1));

// ---- the disc: for each of 24 frames the half width of each line (0-128)
export function disc() {
  const out = new Uint8Array(BANK);
  for (let f = 0; f < 24; f++) {
    const r = 8 + (f / (BEAT - 5)) ** 2 * 170;
    for (let y = 0; y < 192; y++) { const d = r * r - (y - CY) ** 2; out[f * 256 + y] = d > 0 ? Math.min(128, Math.round(Math.sqrt(d))) : 0; }
  }
  return out;
}
