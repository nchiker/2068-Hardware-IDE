#!/usr/bin/env node
// Builds demos/wow/WOW.TAP: node demos/wow/build.mjs   (needs sjasmplus). Writes gen/ (tables), wow.sym, WOW.TAP.
"use strict";
import { writeFileSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { basicTape } from '../basic-tape.mjs';
import { toTap } from '../../tools/make-tape.mjs';
import { CHARS, bigGlyph, widthOf, logo, caption, ball, pack, ramp, mix, boingBall, boingStrips, tiles, shadowImage, grid } from './art.mjs';
import { song, periods, LOOP_TO } from './music.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const GEN = HERE + 'gen/';
mkdirSync(GEN, { recursive: true });
const db = (values) => {
  let s = '';
  for (let i = 0; i < values.length; i += 16) s += '        db ' + values.slice(i, i + 16).map((v) => v & 255).join(',') + '\n';
  return s;
};
const dw = (values) => values.map((v) => '        dw ' + v + '\n').join('');
let inc = '', paged = '';                    // page-aligned tables go first, together, so that only one gap is left
const label = (name, body, align = false) => { if (align) paged += name + ':\n' + body; else inc += name + ':\n' + body; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TAU = Math.PI * 2;

// ---- cold data: unpacked or copied at start-up into added memory, seen in slot 3 ($6000)
const cold = [[]];
function chill(name, bytes) {
  if (cold.at(-1).length + bytes.length > 8192) cold.push([]);
  const chunk = cold.at(-1);
  inc += 'COLD_' + name + ' equ $6000+' + chunk.length + '\nBANK_' + name + ' equ ' + (60 + cold.length - 1) + '\n';
  chunk.push(...bytes);
  return [60 + cold.length - 1, 0x6000 + chunk.length - bytes.length];
}

// ---- the font
const glyphs = CHARS.map((ch) => [ch, bigGlyph(ch)]);
const places = glyphs.map(([, g], i) => {
  // two bits a pixel, four pixels a byte, then run-length packed
  const two = Array.from({ length: 256 }, (_, k) => (g[k * 4] << 6) | (g[k * 4 + 1] << 4) | (g[k * 4 + 2] << 2) | g[k * 4 + 3]);
  return chill('G' + i, pack(two));
});
label('glyphtab', places.map(([b, a]) => '        db ' + b + '\n        dw ' + a + '\n').join(''));
label('widths', db(CHARS.map(widthOf)));
inc += 'GLYPHS equ ' + CHARS.length + '\n';
const code = (s) => [...s].map((c) => { const i = CHARS.indexOf(c); if (i < 0) throw new Error('no glyph ' + c); return i; });
const SCROLL = '        AFTERGLOW   *   A TIMEX SINCLAIR 2068, REBORN IN AN FPGA   *   256 COLOURS FROM 16 MILLION   *   COPPER BARS PAINTED BY THE PALETTE   *   64 HARDWARE SPRITES   *   SIX VOICES OF SOUND   *   Z80 AT 28 MHZ   *   ANY KEY FOR THE NEXT PART   *   Q OR ESC TO EXIT       ';
label('scrolltext', db([...code(SCROLL), 255]));

// ---- the logo and the captions
chill('LOGO', pack(logo('AFTERGLOW')));
const CAPTIONS = [
  ['cap1', 'WARP DRIVE * CHROME BY PALETTE CYCLING', 256],
  ['cap2', 'COPPER BARS * SCROLLER * REFLECTION', 256],
  ['cap3', 'VECTOR BALLS * 36 HARDWARE SPRITES', 256],
  ['cap4', 'SOLID VECTORS * 512 ACROSS * BOX FILLS', 512],
  ['cap5', 'PALETTE PLASMA * HARDWARE CAMERA', 256],
  ['cap6', 'BOING * 50 SPRITES * SPIN BY PALETTE', 256],
  ['cap0', 'Q OR ESC EXITS * OTHER KEYS SKIP', 256],
];
for (const [name, text, width] of CAPTIONS) chill(name, pack(caption(text, width)));
// the letters of the last part, as codes; shapes are made on the machine from the big font
const MESSAGES = [['AFTER', 'GLOW'], ['REAL Z80', 'IN FPGA'], ['SIX AY', 'VOICES'], ['NO', 'TEARING']];        // 5 s each: part 5's length in wow.asm
label('messages', MESSAGES.map((m) => m.map((line) => { if (line.length > 8) throw new Error(line); return db([line.length, ...code(line.padEnd(8))]); }).join('')).join(''));
inc += 'MESSAGES_N equ ' + MESSAGES.length + '\n';

// ---- sprite shapes (16 x 16). Shape numbers: 0-15 vector balls, 20-22 sparks, 23-47 the bouncing ball, 16-19 and 48-63 its
// shadow; 64 up: letters.
const shapes = [];
for (const base of [32, 48]) for (let s = 0; s < 8; s++) shapes.push(...ball(2.6 + s * 0.76, base, 16, 0.55 + s * 0.064));
chill('BALLS', pack(shapes));
chill('SPARK', pack([7.6, 5.6, 3.8].flatMap((r) => [...ball(r, 40, 8, 1.1, 0.5)])));

// ---- the bouncing ball: shapes, its shadow (equal tiles once), the palette strips, and the room behind it
chill('BALL', pack(tiles(boingBall()).flatMap((t) => [...t])));
const SHADOW = 10, shadowTiles = tiles(shadowImage(SHADOW)).map((t) => t.join()), unique = [...new Set(shadowTiles)];
const places0 = [16, 17, 18, 19], places1 = Array.from({ length: 16 }, (_, i) => 48 + i), slots = [...places0, ...places1];
if (unique.length > slots.length || unique.length <= places0.length) throw new Error('shadow tiles: ' + unique.length);
const bytesOf = (list) => list.flatMap((t) => t.split(',').map(Number));
chill('SHADA', pack(bytesOf(unique.slice(0, places0.length))));
chill('SHADB', pack(bytesOf(unique.slice(places0.length))));
label('ballshapes', db(Array.from({ length: 25 }, (_, i) => 23 + i)));
label('shadowshapes', db(shadowTiles.map((t) => slots[unique.indexOf(t)])));
chill('BOINGPAL', boingStrips());
const room = grid();
for (let k = 0; k < 3; k++) chill('GRID' + k, pack(room.subarray(k * 16384, (k + 1) * 16384)));

// ---- sine and multiply tables
label('sine', db(Array.from({ length: 256 }, (_, i) => Math.round(127 * Math.sin(i * TAU / 256)))), true);
const squares = Array.from({ length: 512 }, (_, n) => Math.floor(n * n / 4));
label('sqlo', db(squares.map((v) => v & 255)), true);
label('sqhi', db(squares.map((v) => v >> 8)), true);

// ---- palettes: runs of [first entry, count, rgb...], ended by a count of 0
const runs = (list) => db(list.flatMap(([first, colours]) => [first, colours.length, ...colours.flat()]).concat([0, 0]));
const capInk = (dim, full) => [mix(dim, full, 0.25), mix(dim, full, 0.6), full];
const CAP = capInk([0, 0, 0], [150, 215, 255]);
// part 1: stars 1-8, glow 96-103, outline 104, captions 29-31
label('pal1', runs([
  [1, ramp([[0, [80, 100, 175]], [0.5, [150, 185, 255]], [1, [255, 255, 255]]], 8)],
  [25, capInk([0, 0, 0], [255, 225, 90])],
  [29, CAP],
  [96, ramp([[0, [96, 30, 120]], [0.4, [50, 10, 80]], [1, [6, 0, 14]]], 8)],
  [104, [[8, 2, 24]]],
]));
// chrome: a colour for each of 8 light levels, and the sweep added to it by phase (the machine adds them, with a limit)
label('chrome', db(ramp([[0, [14, 8, 52]], [0.22, [50, 30, 130]], [0.45, [40, 110, 200]], [0.62, [130, 200, 250]], [0.74, [190, 120, 90]], [0.86, [255, 190, 80]], [1, [255, 250, 215]]], 8).flat()));
label('sweep', db(Array.from({ length: 16 }, (_, i) => { const k = [255, 190, 120, 70, 36, 14, 0, 0, 0, 0, 0, 0, 14, 36, 70, 140][i]; return [k * 0.9 | 0, k * 0.8 | 0, k * 0.75 | 0]; }).flat()));
// part 2: font, snake balls, captions 125-127
const fontFull = ramp([[0, [255, 255, 255]], [0.22, [140, 230, 255]], [0.45, [40, 110, 210]], [0.52, [20, 20, 80]], [0.58, [120, 30, 60]], [0.75, [255, 120, 20]], [1, [255, 240, 120]]], 16);
label('pal2', runs([
  [64, fontFull],
  [80, fontFull.map((c) => mix(c, [20, 0, 40], 0.45))],
  [96, [[16, 4, 30]]],
  [97, fontFull.map((c, i) => mix([16, 30, 80], mix(c, [40, 110, 160], 0.5), 0.75 - i * 0.04))],
  [125, capInk([8, 14, 40], [200, 240, 255])],
]));
// copper: the sky and water behind (192 lines), and the bars that are added over the sky
const sky = ramp([[0, [2, 2, 14]], [0.35, [12, 6, 44]], [0.55, [60, 14, 70]], [0.665, [150, 50, 80]], [0.667, [20, 60, 110]], [0.83, [8, 24, 60]], [1, [2, 6, 22]]], 192);
for (let y = 130; y < 176; y++) { const k = Math.sin(y * y * 0.045) > 0.55 ? 22 : 0; sky[y] = sky[y].map((v, c) => clamp(v + k * [0.4, 0.8, 1][c], 0, 255)); }
label('copbase', db(sky.flat()));
const barColours = [[255, 40, 60], [255, 150, 0], [40, 230, 90], [20, 170, 255], [200, 60, 255]];
label('bars', barColours.map((c) => db(Array.from({ length: 16 }, (_, i) => {
  const t = Math.sin((i + 0.5) / 16 * Math.PI) ** 1.6, hi = Math.sin((i + 0.5) / 16 * Math.PI) ** 14;
  return c.map((v) => Math.round(clamp(v * t * 0.72 + 190 * hi, 0, 255)));
}).flat())).join(''));
label('barpath', db(Array.from({ length: 256 }, (_, i) => Math.round(56 + 55 * Math.sin(i * TAU / 256)))), true);
// the scroller's wave: for a column, the high byte of its first address (main: slots 6 and 7 from $C000; reflection: $E000)
const wave = Array.from({ length: 256 }, (_, i) => Math.round(12 + 9 * Math.sin(i * TAU / 256) + 3 * Math.sin(i * TAU * 2 / 256 + 1)));
label('ysin', db([...wave, ...wave].map((v) => 0xC1 + clamp(v, 0, 24))), true);
label('yref', db([...wave, ...wave].map((v) => 0xE0 + 2 + Math.floor((24 - clamp(v, 0, 24)) / 4))), true);
label('lissa', db(Array.from({ length: 256 }, (_, i) => Math.round(120 + 118 * Math.sin(i * TAU / 256)))), true);
label('lissb', db(Array.from({ length: 256 }, (_, i) => Math.round(80 + 78 * Math.sin(i * TAU / 256)))), true);

// the ball's room: grey 1, the line's strengths 2-5, the shadow 10, caption 29-31
label('palb', runs([
  [1, ramp([[0, [170, 170, 176]], [1, [150, 0, 160]]], 5)],
  [10, [[78, 66, 92]]],
  [29, capInk([170, 170, 176], [40, 0, 70])],
]));

// ---- part 1: perspective for the stars
label('starpersp', db(Array.from({ length: 256 }, (_, z) => Math.min(255, Math.round(2600 / (z + 7))))), true);

// ---- part 3: vector balls over a checker floor
const N = 36, shapesPts = [];
const sphere = Array.from({ length: N }, (_, i) => { const y = 1 - 2 * (i + 0.5) / N, r = Math.sqrt(1 - y * y), a = i * 2.399963; return [r * Math.cos(a) * 60, y * 60, r * Math.sin(a) * 60]; });
const torus = Array.from({ length: N }, (_, i) => { const a = i / N * TAU, b = a * 7; const R = 44, r = 18; return [(R + r * Math.cos(b)) * Math.cos(a), r * Math.sin(b), (R + r * Math.cos(b)) * Math.sin(a)]; });
const corners = [];
for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) corners.push([x, y, z]);
const edges = [];
for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) if (corners[i].filter((v, k) => v !== corners[j][k]).length === 1) edges.push([corners[i], corners[j]]);
const cube = edges.flatMap(([a, b]) => [1 / 6, 0.5, 5 / 6].map((t) => mix2(a, b, t).map((v) => v * 37)));
function mix2(a, b, t) { return a.map((v, i) => v + (b[i] - v) * t); }
const helix = Array.from({ length: N }, (_, i) => { const t = Math.floor(i / 2) / (N / 2 - 1), a = t * TAU * 1.6 + (i % 2) * Math.PI; return [40 * Math.cos(a), t * 100 - 50, 40 * Math.sin(a)]; });
for (const s of [sphere, torus, cube, helix]) {
  for (const p of s) if (Math.hypot(...p) > 66) throw new Error('point too far: ' + p);
  shapesPts.push(...s.flatMap((p) => p.map((v) => Math.round(v) & 255)));
}
chill('POINTS', shapesPts);
// by z (signed byte, positive away): the perspective scale in 64ths, and the ball's size 0-7
const signed = (i) => i < 128 ? i : i - 256;
label('persp', db(Array.from({ length: 256 }, (_, i) => Math.round(58 * 220 / (220 + clamp(signed(i), -90, 90))))), true);
label('sizes', db(Array.from({ length: 256 }, (_, i) => clamp(Math.floor((70 - signed(i)) * 8 / 140), 0, 7))), true);
label('pal3', runs([
  [1, ramp([[0, [2, 4, 20]], [0.6, [40, 20, 90]], [0.85, [190, 60, 110]], [1, [255, 170, 90]]], 24)],
  [29, CAP],
  [32, ramp([[0, [0, 12, 30]], [0.4, [0, 90, 160]], [0.7, [60, 220, 255]], [1, [255, 255, 255]]], 16)],
  [48, ramp([[0, [30, 0, 20]], [0.4, [160, 20, 90]], [0.7, [255, 90, 60]], [1, [255, 255, 235]]], 16)],
]));
// floor: 80 rows. Each: step a pixel (8.8; bit 8 is the column's parity), start, depth phase, palette band
const bandOf = (r) => r < 3 ? 0 : r < 7 ? 1 : r < 12 ? 2 : r < 20 ? 3 : r < 34 ? 4 : 5;
const floor = Array.from({ length: 80 }, (_, r) => {
  const du = Math.round(256 / ((r + 4) * 0.62));
  return [du, (-128 * du) & 0xFFFF, Math.floor(1650 / (r + 4)) & 15, bandOf(r)];
});
label('floorrows', floor.map(([du, u0, p, b]) => dw([du, u0]) + db([p, 64 + b * 32])).join(''));
const horizon = [255, 170, 90];
label('floorcols', db([0.82, 0.62, 0.42, 0.24, 0.1, 0].flatMap((fog) => [...mix([24, 4, 60], horizon, fog), ...mix([30, 190, 210], horizon, fog)])));

// ---- part 4: an icosahedron
const phi = (1 + Math.sqrt(5)) / 2;
const verts = [];
for (const [a, b] of [[-1, -phi], [-1, phi], [1, -phi], [1, phi]]) verts.push([0, a, b], [a, b, 0], [b, 0, a]);
const length = Math.hypot(1, phi), d2 = (a, b) => a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0);
const faces = [];
for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) for (let k = j + 1; k < 12; k++) {
  if ([d2(verts[i], verts[j]), d2(verts[i], verts[k]), d2(verts[j], verts[k])].every((v) => Math.abs(v - 4) < 0.01)) faces.push([i, j, k]);
}
if (faces.length !== 20) throw new Error('faces ' + faces.length);
label('icov', db(verts.flatMap((v) => v.map((c) => Math.round(c / length * 72)))));
label('icof', db(faces.flat()));
label('icon', db(faces.flatMap((f) => { const c = [0, 1, 2].map((k) => f.reduce((s, i) => s + verts[i][k], 0)), l = Math.hypot(...c); return c.map((v) => Math.round(v / l * 120)); })));
// light: 0..127 to a colour. Two ramps, used by the faces in turn
const lit1 = ramp([[0, [14, 4, 46]], [0.3, [20, 40, 140]], [0.62, [0, 170, 220]], [0.85, [150, 250, 240]], [1, [255, 255, 255]]], 64);
const lit2 = ramp([[0, [30, 0, 40]], [0.3, [120, 0, 110]], [0.62, [240, 40, 110]], [0.85, [255, 170, 90]], [1, [255, 250, 220]]], 64);
label('light1', db(lit1.flat()));
label('light2', db(lit2.flat()));
label('pal4', runs([
  [1, ramp([[0, [1, 1, 8]], [0.55, [14, 6, 40]], [1, [70, 20, 80]]], 22)],
  [29, CAP],
  [40, ramp([[0, [60, 20, 0]], [0.5, [255, 150, 20]], [1, [255, 255, 220]]], 8)],
]));

// ---- part 5: plasma
chill('PLTAB', [
  ...Array.from({ length: 256 }, (_, x) => Math.round(56 + 36 * Math.sin(x * TAU * 2 / 256) + 20 * Math.sin(x * TAU * 3 / 256 + 2))),
  ...Array.from({ length: 256 }, (_, y) => Math.round(56 + 48 * Math.sin(y * TAU * 2 / 176 + 1))),
  ...Array.from({ length: 256 }, (_, v) => Math.round(56 + 55 * Math.sin(v * TAU * 2 / 256))),
  ...Array.from({ length: 256 }, (_, y) => Math.round(60 * Math.sin(y * TAU / 176) + 30 * Math.sin(y * TAU * 3 / 176))),
].map((v) => v & 255));
const loop = [[0, [8, 0, 40]], [0.14, [90, 0, 130]], [0.27, [240, 40, 110]], [0.38, [255, 170, 30]], [0.46, [255, 250, 180]], [0.55, [40, 220, 160]], [0.68, [0, 110, 200]], [0.8, [20, 20, 110]], [0.9, [130, 80, 230]], [1, [8, 0, 40]]];
const cyc = ramp(loop, 225).slice(0, 224);
chill('PLPAL', [...cyc, ...cyc].flat());
label('pal5', runs([
  [1, ramp([[0, [255, 255, 255]], [0.45, [255, 230, 120]], [0.55, [255, 120, 60]], [1, [255, 255, 230]]], 16)],
  [17, ramp([[0, [120, 110, 140]], [1, [110, 40, 60]]], 4)],
  [24, [[2, 0, 10]]],
  [29, CAP],
]));

// ---- music
const { order, patterns } = song();
label('songorder', db(order.flat()));
inc += 'ORDER_N equ ' + order.length + '\nORDER_LOOP equ ' + LOOP_TO + '\n';
label('patterns', db(patterns.flat()));
label('periods', dw(periods()));

writeFileSync(GEN + 'tables.inc', '        align 256\n' + paged + inc);
if (cold.length > 9) throw new Error('cold data: ' + cold.length + ' banks');
const coldBytes = cold.flatMap((c, i) => i === cold.length - 1 ? c : [...c, ...Array(8192 - c.length).fill(0)]);
rmSync(GEN + 'wow.bin', { force: true });
execFileSync('sjasmplus', ['--nologo', '--msg=war', '--sym=' + GEN + 'wow.sym', '--raw=' + GEN + 'wow.bin', 'wow.asm'], { cwd: HERE, stdio: 'inherit' });
const bin = readFileSync(GEN + 'wow.bin');
if (bin.length > 0x4000) throw new Error('program too long: ' + bin.length);
// The tape: the BASIC line, the art (moved to added memory, banks 60 up, by *DMA), then the program.
const block = (flag, data) => { const b = [flag, ...data]; return Uint8Array.from([...b, b.reduce((a, v) => a ^ v, 0)]); };
const codeBlocks = (name, bytes) => [block(0x00, [3, ...Buffer.from(name.padEnd(10)), bytes.length & 255, bytes.length >> 8, 0, 128, 0, 128]), block(0xFF, [...bytes])];
// The art loads above RAMTOP three banks at a time. After the demo returns: RAMTOP and the stock colours back.
const PIECE = 3 * 8192, pieces = [];
for (let at = 0; at < coldBytes.length; at += PIECE) pieces.push(coldBytes.slice(at, at + PIECE));
const art = pieces.map((p, i) => ': LOAD ""CODE : *DMA 255,32768,' + (60 + 3 * i) + ',0,' + p.length + ' ').join('');
const line = 'BORDER 0: PAPER 0: INK 0: CLS : CLEAR 32767' + art + ': LOAD ""CODE : RANDOMIZE USR 32768: CLEAR 65367: BORDER 7: PAPER 7: INK 0: CLS';
const tape = Buffer.concat([basicTape('wow', [[10, line]], null), toTap([...pieces.flatMap((p) => codeBlocks('art', p)), ...codeBlocks('program', bin)])]);
writeFileSync(HERE + 'WOW.TAP', tape);
console.log('program ' + bin.length + ' bytes, art ' + coldBytes.length + ', WOW.TAP ' + tape.length);
