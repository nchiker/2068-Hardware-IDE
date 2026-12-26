#!/usr/bin/env node
// Turns a photograph into the two files part 8 of LEAPSHOW reads from the card:
//   EARTH.TAP  a LeapNext picture file (LOAD "earth" PICTURE): mode 6, 512x384 in 256 colours, its own palette, dithered
//   EARTH.PAL  the photograph's 224 colours as text, so the program can bring them in one by one
//   node demos/leapnext-show/photo.mjs PATH-TO-as17-148-22727~orig.jpg      (needs ffmpeg; README.md says where it is from)
"use strict";
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultColour } from '../../core/scld2.js';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const MODE = 6, W = 512, H = 384, FIRST = 16, COLOURS = 224;      // entries 16-239 are the photograph's
const EARTH_LINES = 376;                                          // how tall the globe is on the 384-line screen
const DARKEST = 14;                                                  // darker than this is space: entry 0, no dither
// node photo.mjs PHOTO.jpg            the Earth (part 8): EARTH.TAP and EARTH.PAL
// node photo.mjs PHOTO.jpg ts2068     the computer (part 10): TS2068.TAP, the whole picture, nothing left undithered
const MACHINE = process.argv[3] === 'ts2068', NAME = MACHINE ? 'ts2068' : 'earth';
const DARK = MACHINE ? 0 : DARKEST;
if (!process.argv[2]) { console.log('usage: node photo.mjs PHOTO.jpg [ts2068]'); process.exit(2); }
const source = resolve(process.argv[2]);
const ffmpeg = (filter, format) => execFileSync('ffmpeg', ['-v', 'error', '-i', source, '-vf', filter, '-f', 'rawvideo', '-pix_fmt', format, '-'], { maxBuffer: 1 << 28 });

// ---- where the globe is: the box round everything that is not black ------------------------------------------------
const [fullW, fullH] = String(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', source])).trim().split(',').map(Number);
const SMALL = 512, smallH = Math.round(fullH * SMALL / fullW), grey = ffmpeg('scale=' + SMALL + ':' + smallH + ':flags=area', 'gray');
const cols = new Array(SMALL).fill(0), rows = new Array(smallH).fill(0);
for (let y = 0; y < smallH; y++) for (let x = 0; x < SMALL; x++) if (grey[y * SMALL + x] > 40) { cols[x]++; rows[y]++; }
const ends = (a) => [a.findIndex((n) => n > 3), a.length - 1 - [...a].reverse().findIndex((n) => n > 3)];
const [x0, x1] = ends(cols), [y0, y1] = ends(rows), k = fullW / SMALL;
const cx = (x0 + x1 + 1) / 2 * k, cy = (y0 + y1 + 1) / 2 * k, size = (y1 - y0 + 1) * k;
// The screen is 4:3 and so is 512x384: the dots are square.
const cropH = MACHINE ? Math.min(fullH, Math.round(fullW * 3 / 4)) : Math.min(fullH, Math.round(size * H / EARTH_LINES)), cropW = Math.min(fullW, Math.round(cropH * 4 / 3));
const left = MACHINE ? (fullW - cropW) >> 1 : Math.max(0, Math.round(cx - cropW / 2)), top = MACHINE ? (fullH - cropH) >> 1 : Math.max(0, Math.round(cy - cropH / 2));
const rgb = ffmpeg('crop=' + cropW + ':' + cropH + ':' + left + ':' + top + ',scale=' + W + ':' + H + ':flags=area,unsharp=3:3:0.5', 'rgb24');

// ---- 224 colours for this picture: median cut, then a few rounds of k-means ----------------------------------------
const lit = [];
for (let i = 0; i < W * H; i++) { const p = [rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]]; if (Math.max(...p) >= DARK) lit.push(p); }
const range = (box) => [0, 1, 2].map((c) => { let lo = 255, hi = 0; for (const p of box) { if (p[c] < lo) lo = p[c]; if (p[c] > hi) hi = p[c]; } return (hi - lo) * [0.8, 1, 0.6][c]; });
const boxes = [lit.slice()];
while (boxes.length < COLOURS) {
  let best = -1, score = 0, axis = 0;
  boxes.forEach((b, i) => { const r = range(b), w = Math.max(...r), s = w * Math.sqrt(b.length); if (s > score && b.length > 1) { score = s; best = i; axis = r.indexOf(w); } });
  if (best < 0) break;
  const b = boxes[best].sort((p, q) => p[axis] - q[axis]), half = b.length >> 1;
  boxes.splice(best, 1, b.slice(0, half), b.slice(half));
}
const mean = (b) => [0, 1, 2].map((c) => b.reduce((a, p) => a + p[c], 0) / b.length);
let palette = boxes.map(mean);
while (palette.length < COLOURS) palette.push([0, 0, 0]);
const nearest = (r, g, b) => {
  let best = 0, d = Infinity;
  for (let i = 0; i < palette.length; i++) { const p = palette[i], e = 3 * (p[0] - r) ** 2 + 4 * (p[1] - g) ** 2 + 2 * (p[2] - b) ** 2; if (e < d) { d = e; best = i; } }
  return best;
};
for (let round = 0; round < 8; round++) {
  const sum = palette.map(() => [0, 0, 0, 0]);
  for (const p of lit) { const s = sum[nearest(...p)]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++; }
  palette = palette.map((p, i) => (sum[i][3] ? [sum[i][0] / sum[i][3], sum[i][1] / sum[i][3], sum[i][2] / sum[i][3]] : p));
}
// brightest first: the program brings the entries in in this order
const lum = (p) => 0.3 * p[0] + 0.6 * p[1] + 0.1 * p[2];
palette = palette.map((p) => p.map(Math.round)).sort((a, b) => lum(b) - lum(a));

// ---- Floyd-Steinberg, back and forth --------------------------------------------------------------------------------
const pixels = new Uint8Array(W * H), work = Float32Array.from(rgb);
for (let y = 0; y < H; y++) {
  const way = y & 1 ? -1 : 1;
  for (let n = 0; n < W; n++) {
    const x = way > 0 ? n : W - 1 - n, at = (y * W + x) * 3;
    if (Math.max(rgb[at], rgb[at + 1], rgb[at + 2]) < DARK) continue;      // space stays entry 0
    const want = [0, 1, 2].map((c) => Math.max(0, Math.min(255, work[at + c])));
    const i = nearest(...want);
    pixels[y * W + x] = FIRST + i;
    for (let c = 0; c < 3; c++) {
      const e = (want[c] - palette[i][c]) * 0.9;
      const add = (dx, dy, part) => { const u = x + dx * way, v = y + dy; if (u >= 0 && u < W && v < H) work[(v * W + u) * 3 + c] += e * part / 16; };
      add(1, 0, 7); add(-1, 1, 3); add(0, 1, 5); add(1, 1, 1);
    }
  }
}

// ---- the picture file, as LeapNext's SAVE ... PICTURE writes it (its src/banks/ln_pic.inc) ---------------------------
const block = (flag, data) => {
  const out = Buffer.alloc(data.length + 4);
  out.writeUInt16LE(data.length + 2, 0); out[2] = flag; out.set(data, 3);
  let x = flag; for (const b of data) x ^= b;
  out[out.length - 1] = x;
  return out;
};
const colours = Buffer.alloc(768);
for (let n = 0; n < 256; n++) colours.set(defaultColour(n), n * 3);
palette.forEach((p, i) => colours.set(p, (FIRST + i) * 3));
colours.set([255, 255, 255, 18, 14, 44, 255, 200, 70], 240 * 3);          // the three caption colours the program uses
const header = Buffer.from([4, ...Buffer.from(NAME.padEnd(10)), 0, 0x20, MODE, 0, 24, 0]);
const parts = [block(0, header), block(0xFF, Buffer.concat([Buffer.from([MODE]), colours])), block(0xFF, Buffer.alloc(4608)), block(0xFF, Buffer.alloc(4608))];
for (let i = 0; i < 24; i++) parts.push(block(0xFF, pixels.subarray(i * 8192, (i + 1) * 8192)));
const tap = Buffer.concat(parts);
writeFileSync(HERE + NAME.toUpperCase() + '.TAP', tap);

const three = (v) => String(v).padStart(3, '0');
let text = '';
for (let i = 0; i < COLOURS; i += 28) text += palette.slice(i, i + 28).map((p) => p.map(three).join('')).join('') + '\r';
if (!MACHINE) writeFileSync(HERE + 'EARTH.PAL', text);
console.log('source ' + fullW + 'x' + fullH + ', cut ' + cropW + 'x' + cropH + ' at ' + left + ',' + top);
console.log(NAME.toUpperCase() + '.TAP ' + tap.length + ' bytes');
