// SCLD 2 step D3 (docs/STEP_D_RUNBOOK.md): PLOT, DRAW, CIRCLE, POINT, ATTR and SCREEN$ in modes 3-6, on the whole picture
// (x 0-511; y 0-175 in modes 3 and 4, 0-367 in modes 5 and 6; report B outside). The owner's typed test comes first;
// what is checked is what the beam shows (m.video.frame()), read once for each reading of a picture. Figures drawn in a
// 64-column mode are compared with the same statements run by stock in mode 0, pixel for pixel, where they overlap
// (the figure moved by 256 in x or 192 in y for the other parts of the picture); a DRAW that runs off the screen must
// leave COORDS and report B as stock does, at all four edges, with slanting lines too.      node tests/scld2-draw64.mjs
// Needs the built ROMs (node rom-video/build.mjs; node rom-ext/commands-build.mjs).
"use strict";
import { readFileSync } from 'node:fs';
import { machine, enter, run, text, paintLastOnly } from './commands-lib.mjs';
import { homeRom, checker } from './lib.mjs';
import { SCREEN_X, SCREEN_Y, FRAME_W } from '../core/raster.js';
import { MODES } from '../core/scld2.js';

const { check, done } = checker();
paintLastOnly();
const rom = new Uint8Array(readFileSync(new URL('../roms/commands.bin', import.meta.url)));
const fitted = (mode) => { const m = machine(rom, { memory: 'plus-128k', video: 'scld2' }); if (mode) enter(m, `*mode ${mode}`); return m; };
const YMAX = { 3: 175, 4: 175, 5: 367, 6: 367 };
const ERRNR = 0x5C3A, XCOORD = 0x5C7D;
const peek = (m, a) => m.memory.ram[a];

// ---- reading the picture ----------------------------------------------------------------------------------------------
const rgbaOf = (video, n) => { const [r, g, b] = video.colour(n); return (0xFF000000 | (b << 16) | (g << 8) | r) >>> 0; };
// What the beam shows of a 64-column mode, read once: set(x, y) with y from the top, true where the pixel is not the paper's colour.
function shown(m, paper = 7) {
  const video = m.added.video, mode = MODES[video.mode], want = rgbaOf(video, paper), frame = m.video.frame();
  const lineRows = frame.height > 240 ? 2 : 1, { rgba } = frame;
  const bits = new Uint8Array(mode.width * mode.height);
  for (let y = 0; y < mode.height; y++) for (let x = 0; x < mode.width; x++) bits[y * mode.width + x] = rgba[(SCREEN_Y * lineRows + y) * FRAME_W + SCREEN_X + x] !== want ? 1 : 0;
  return { width: mode.width, height: mode.height, get: (x, y) => bits[y * mode.width + x], bits };
}
// Stock's picture (mode 0): set(x, y) with y from the top.
function stockPicture(m) {
  const ram = m.memory.ram;
  return { get: (x, y) => (ram[0x4000 | ((y & 0xC0) << 5) | ((y & 7) << 8) | ((y & 0x38) << 2) | (x >> 3)] >> (7 - (x & 7))) & 1 };
}
const glyphs = new Map();
for (let c = 32; c < 128; c++) glyphs.set(homeRom.subarray(0x3C00 + c * 8, 0x3C00 + c * 8 + 8).join(), String.fromCharCode(c));
// The letters in the first `cols` cells of row `row`, read from a reading of the picture.
function letters(pic, row, cols = 12) {
  let out = '';
  for (let col = 0; col < cols; col++) {
    const bytes = [];
    for (let y = 0; y < 8; y++) { let b = 0; for (let x = 0; x < 8; x++) b = b * 2 + pic.get(col * 8 + x, row * 8 + y); bytes.push(b); }
    out += bytes.every((b) => b === 0) ? ' ' : glyphs.get(bytes.join()) ?? '?';
  }
  return out.trimEnd();
}
const count = (pic, w, h, y0 = 0) => { let n = 0; for (let y = y0; y < y0 + h; y++) for (let x = 0; x < w; x++) n += pic.get(x, y); return n; };
// The graphics area's lines of the 64-column picture: line y from the bottom is picture line ymax - y.
const areaCount = (pic, ymax) => count(pic, 512, ymax + 1);
// The stock figure's pixels (x 0-255, y 0-175) at the place (dx, dy) of the 64-column picture's area, against the picture.
function same(stock, big, ymax, dx, dy) {
  let wrong = 0, first = '';
  for (let y = 0; y < 176; y++) for (let x = 0; x < 256; x++) {
    const a = stock.get(x, 175 - y), b = big.get(x + dx, ymax - (y + dy));
    if (a !== b) { wrong++; if (!first) first = `(${x},${y}) stock ${a}, here ${b}`; }
  }
  return { wrong, first };
}
const coords = (m) => ({ x: peek(m, XCOORD), y: peek(m, XCOORD + 1), hi: m.added.video?.mode ? m.added.video.coordHigh(1) : 0, err: peek(m, ERRNR) });

// ---- the owner's typed test, in each of modes 3-6 -----------------------------------------------------------------------
for (const mode of [3, 4, 5, 6]) {
  const ymax = YMAX[mode], m = fitted(mode), v = m.added.video;
  // The same figures, to the corners of the picture. Mode 5: PLOT 500,360 / DRAW -400,-300 / CIRCLE 256,180,150 / POINT.
  const top = mode >= 5 ? 360 : 170, left = mode >= 5 ? -300 : -150, circ = mode >= 5 ? 150 : 60, cy = mode >= 5 ? 180 : 90;
  enter(m, `{PLOT} 500,${top}`);
  enter(m, `{DRAW} -400,${left}`);
  enter(m, `{CIRCLE} 256,${cy},${circ}`);
  enter(m, `{PRINT} {POINT} (500,${top}); {POINT} (100,${top + left}); {POINT} (300,${top})`);
  const pic = shown(m);
  check(`mode ${mode}: PLOT 500,${top} shows a pixel at x 500, ${ymax - top} from the top (${v.mode === mode ? 'mode right' : 'wrong mode'})`, pic.get(500, ymax - top) === 1);
  check(`mode ${mode}: the line from 500,${top} ends at 100,${top + left} and the line's pixels show`, pic.get(100, ymax - (top + left)) === 1 && pic.get(300, ymax - Math.round(top + left * 0.5)) === 1);
  check(`mode ${mode}: the circle of radius ${circ} at 256,${cy} shows at its four ends`, [[256 + circ, cy], [256 - circ, cy], [256, cy + circ], [256, cy - circ]].every(([x, y]) => [0, 1, -1].some((d) => pic.get(x, ymax - y + d) === 1 || pic.get(x + d, ymax - y) === 1)));
  check(`mode ${mode}: PRINT POINT (500,${top}); POINT (100,${top + left}); POINT (300,${top}) prints "110"`, letters(pic, 0) === '110', letters(pic, 0));
  check(`mode ${mode}: COORDS are the last point of the circle, a whole circle ends where it began (${peek(m, XCOORD)}, ${peek(m, XCOORD + 1)}; high bits ${v.coordHigh(1)})`, peek(m, ERRNR) === 255);
}

// ---- a figure in mode 5 against stock's in mode 0 ---------------------------------------------------------------------
// Lines from one place in all directions and circles round it, at the corner of the stock figure's place: (0,0) and, for
// the other parts of the picture, (256,192). The numbers come out the same, so the pixels must.
const PROGRAM = ['10 {FOR} i=1 {TO} 10', '20 {PLOT} a+128,b+88: {DRAW} 110*{SIN} (i*.6),70*{COS} (i*.6)', '30 {CIRCLE} a+128,b+88,i*8', '40 {NEXT} i', '50 {POKE} 60000,1'];
const stock = fitted(0);
for (const l of PROGRAM) enter(stock, l, 20);
enter(stock, '{LET} a=0: {LET} b=0');
enter(stock, '{GO TO} 10', 400);
for (let i = 0; i < 300 && peek(stock, 60000) !== 1; i++) run(stock, 10);
run(stock, 10);
const stockFigure = stockPicture(stock);
const stockCount = count(stockFigure, 256, 176);
check('stock (mode 0): the figure was drawn (lines and circles)', stockCount > 700, `${stockCount} pixels`);
for (const [mode, a, b] of [[5, 0, 0], [5, 256, 192], [3, 0, 0], [3, 256, 0], [4, 128, 0], [6, 0, 192]]) {
  const m = fitted(mode);
  for (const l of PROGRAM) enter(m, l, 20);
  enter(m, `{LET} a=${a}: {LET} b=${b}`);
  enter(m, '{GO TO} 10', 400);
  for (let i = 0; i < 300 && peek(m, 60000) !== 1; i++) run(m, 10);
  run(m, 10);
  const pic = shown(m), ymax = YMAX[mode], r = same(stockFigure, pic, ymax, a, b);
  check(`mode ${mode}: the figure drawn at (${a},${b}) is pixel for pixel stock's (lines and circles), nothing else in the area`, r.wrong === 0 && areaCount(pic, ymax) === stockCount, `${r.wrong} different, first ${r.first}; ${areaCount(pic, ymax)} set against ${stockCount}`);
}

// ---- a DRAW off the screen, at all four edges --------------------------------------------------------------------------
// Statements, run one at a time by stock (mode 0) and by a 64-column mode; after each one the report, COORDS and (at the end
// of a group) the picture must agree. The group's place in the bigger picture: (dx, dy). Stock leaves y at 176 above the top
// and 255 below the bottom; in the 9-bit modes these are 176 + dy above the top (176, or 368 in modes 5 and 6) and 511 below.
const GROUPS = {
  bottom: ['{PLOT} 10,5: {DRAW} 0,-20', '{DRAW} 0,3', '{PLOT} 100,20: {DRAW} 30,-40', '{DRAW} 0,5', '{PLOT} 100,3: {DRAW} -50,-10', '{PLOT} 200,10: {DRAW} -80,-30', '{PLOT} 30,40: {DRAW} 90,-60', '{DRAW} 2,2'],
  top: ['{PLOT} 10,170: {DRAW} 0,20', '{DRAW} 0,-3', '{PLOT} 60,150: {DRAW} 40,60', '{DRAW} 0,-2', '{PLOT} 200,160: {DRAW} -30,40', '{PLOT} 128,172: {DRAW} 0,3', '{PLOT} 20,100: {DRAW} 100,90', '{DRAW} -3,-3'],
  left: ['{PLOT} 5,100: {DRAW} -20,0', '{DRAW} 4,0', '{PLOT} 8,50: {DRAW} -30,15', '{PLOT} 3,120: {DRAW} -10,-40', '{PLOT} 40,80: {DRAW} -100,-20', '{PLOT} 3,3: {DRAW} -10,-10'],
  right: ['{PLOT} 250,100: {DRAW} 20,0', '{DRAW} -4,0', '{PLOT} 240,50: {DRAW} 30,15', '{PLOT} 253,120: {DRAW} 10,-40', '{PLOT} 200,80: {DRAW} 100,20', '{PLOT} 252,172: {DRAW} 10,10'],
};
const PLACE = { 3: { bottom: [0, 0], top: [0, 0], left: [0, 0], right: [256, 0] }, 5: { bottom: [0, 0], top: [0, 192], left: [0, 0], right: [256, 0] } };
// A statement's numbers moved to the group's place: PLOT x,y and DRAW dx,dy (DRAW's are relative: not moved).
const moved = (s, dx, dy) => s.replace(/\{PLOT\} (\d+),(\d+)/g, (_, x, y) => `{PLOT} ${+x + dx},${+y + dy}`);
for (const mode of [3, 5]) {
  const m = fitted(mode), ymax = YMAX[mode], s0 = fitted(0), seen = { stock: 0, same: 0 };
  for (const [group, list] of Object.entries(GROUPS)) {
    const [dx, dy] = PLACE[mode][group];
    let ok = true, why = '';
    for (const s of list) {
      enter(s0, s, 24); enter(m, moved(s, dx, dy), 24);
      const a = coords(s0), b = coords(m);
      const wantY = a.y === 255 ? 511 : a.y + dy, wantX = a.x + dx;
      const gotY = b.y + 256 * ((b.hi >> 1) & 1), gotX = b.x + 256 * (b.hi & 1);
      seen.stock += a.err === 10 ? 1 : 0;
      if (a.err !== b.err || gotX !== wantX || gotY !== wantY) { ok = false; why += ` [${s}: stock x ${a.x} y ${a.y} err ${a.err}; here x ${gotX} y ${gotY} err ${b.err}, wanted ${wantX},${wantY}]`; }
      else seen.same++;
    }
    const r = same(stockPicture(s0), shown(m), ymax, dx, dy), stray = areaCount(shown(m), ymax) - count(stockPicture(s0), 256, 176);
    check(`mode ${mode}, ${group} edge: each report and COORDS (9 bits) as stock's, and the picture is stock's pixel for pixel`, ok && r.wrong === 0 && stray === 0, `${why} ${r.wrong} different, first ${r.first}; ${stray} stray`);
    enter(s0, '{CLS}', 10); enter(m, '{CLS}', 10);
  }
  check(`mode ${mode}: the cases did leave a report B (${seen.stock} of them) and the others none`, seen.stock >= 12, `${seen.stock}`);
}

// ---- the limits, and what a point or cell answers -------------------------------------------------------------------------
for (const mode of [3, 5]) {
  const m = fitted(mode), ymax = YMAX[mode];
  const err = (line) => { enter(m, line, 30); return peek(m, ERRNR); };
  check(`mode ${mode}: PLOT 511,${ymax} is taken (the far corner)`, err(`{PLOT} 511,${ymax}`) === 255 && shown(m).get(511, 0) === 1);
  check(`mode ${mode}: PLOT 512,0 is "B Integer out of range"`, err('{PLOT} 512,0') === 10);
  check(`mode ${mode}: PLOT 0,${ymax + 1} is "B Integer out of range" (COORDS written first, as stock)`, err(`{PLOT} 0,${ymax + 1}`) === 10 && peek(m, XCOORD) === 0);
  check(`mode ${mode}: POINT (0,${ymax + 1}) and POINT (512,0) are report B`, err(`{PRINT} {POINT} (0,${ymax + 1})`) === 10 && err('{PRINT} {POINT} (512,0)') === 10);
  check(`mode ${mode}: DRAW 512,0 is report B and draws nothing; DRAW 511,0 from 0,0 runs the width`, err('{PLOT} 0,0: {DRAW} 512,0') === 10 && err('{PLOT} 0,0: {DRAW} 511,0') === 255 && shown(m).get(511, ymax) === 1);
  check(`mode ${mode}: CIRCLE with a centre of 600 is report B; PLOT -5,10 plots at 5,10 as stock does (the sign is not looked at)`, err('{CIRCLE} 600,10,5') === 10 && err('{PLOT} -5,10') === 255 && shown(m).get(5, ymax - 10) === 1);
}
{
  // POINT, ATTR and SCREEN$, in mode 5 and in stock.
  const ask = '{PRINT} {POINT} (20,100); {POINT} (21,100);" ";{ATTR} (5,10);" ";{ATTR} (6,10);" ";{SCREEN$} (5,10)';
  const prepare = ['{CLS}', '{INK} 2: {PAPER} 6: {PRINT} {AT} 5,10;"A"', '{BRIGHT} 1: {FLASH} 1: {PRINT} {AT} 6,10;"B"', '{PLOT} 20,100: {PRINT} {AT} 0,0;'];
  const s0 = fitted(0), m = fitted(5);
  for (const l of prepare) { enter(s0, l, 24); enter(m, l, 24); }
  enter(s0, '{INK} 0: {PAPER} 7: {BRIGHT} 0: {FLASH} 0: ' + ask, 40); enter(m, '{INK} 0: {PAPER} 7: {BRIGHT} 0: {FLASH} 0: ' + ask, 40);
  const want = '10 50 242 A', got = letters(shown(m), 0, 20);
  check('mode 5: POINT (20,100), POINT (21,100), ATTR (5,10), ATTR (6,10) with BRIGHT and FLASH, SCREEN$ (5,10) print "10 50 242 A", as stock does', got === want, `${got}`);
  const stockText = text(s0).split(' | ')[0];
  check('stock (mode 0) prints the same line', stockText === want, stockText);
  enter(m, '{PRINT} {ATTR} (0,64);{ATTR} (47,63)', 30);
  check('mode 5: ATTR (0,64) is report B (the cells are 64 across and 48 down: 0-63, 0-47)', peek(m, ERRNR) === 10);
  enter(m, '{PRINT} {SCREEN$} (48,0)', 30);
  check('mode 5: SCREEN$ (48,0) is report B', peek(m, ERRNR) === 10);
}
{
  // CLS puts COORDS at 0,0 and its high bits too: a DRAW from there runs from the corner.
  const m = fitted(5);
  enter(m, '{PLOT} 500,300', 30);
  const high = m.added.video.coordHigh(1);
  enter(m, '{CLS}', 30);
  check('mode 5: CLS clears COORDS and the high bits of x and y ($5D)', high === 3 && m.added.video.coordHigh(1) === 0 && peek(m, XCOORD) === 0 && peek(m, XCOORD + 1) === 0, `${high}`);
  enter(m, '{DRAW} 100,50', 30);
  check('mode 5: DRAW 100,50 after CLS goes from 0,0 to 100,50', shown(m).get(100, 367 - 50) === 1 && peek(m, XCOORD) === 100);
}

// ---- *box and *copy with 16-bit numbers in modes 3-6 ---------------------------------------------------------------------
// Pixels from the bottom left on BASIC's lines, as PLOT; inside the picture's area only; what is outside is left out, no report.
{
  const colourAt = (m, x, y) => { const f = m.video.frame(), lineRows = f.height > 240 ? 2 : 1; return f.rgba[(SCREEN_Y * lineRows + y) * FRAME_W + SCREEN_X + x]; };
  // How many pixels of the lower 16 lines (the lower screen's, below BASIC's graphics) are in the box's colour.
  const redBelow = (m, ymax) => { const f = m.video.frame(), lineRows = f.height > 240 ? 2 : 1, red = rgbaOf(m.added.video, 2); let n = 0; for (let y = ymax + 1; y < ymax + 17; y++) for (let x = 0; x < 512; x++) n += f.rgba[(SCREEN_Y * lineRows + y) * FRAME_W + SCREEN_X + x] === red ? 1 : 0; return n; };
  for (const mode of [3, 5, 6]) {
    const m = fitted(mode), v = m.added.video, ymax = YMAX[mode];
    enter(m, '{INK} 2: {PAPER} 5: {CLS} : *box 100,50,300,60');
    let pic = shown(m, 5);
    let inside = 0, edge = 0;
    for (let y = 0; y <= ymax; y++) for (let x = 0; x < 512; x++) { const into = x >= 100 && x < 400 && y >= 50 && y < 110; inside += pic.get(x, ymax - y) === (into ? 1 : 0) ? 0 : 1; }
    check(`mode ${mode}: *box 100,50,300,60 fills pixels x 100-399, y 50-109 from the bottom in the ink, and nothing else in the area`, inside === 0 && colourAt(m, 399, ymax - 50) === rgbaOf(v, 2) && peek(m, ERRNR) === 255, `${inside} wrong`);
    enter(m, '*copy 100,50,300,60,150,200');
    pic = shown(m, 5);
    let wrong = 0;
    for (let y = 0; y <= ymax; y++) for (let x = 0; x < 512; x++) { const a = x >= 100 && x < 400 && y >= 50 && y < 110, b = x >= 150 && x < 450 && y >= 200 && y < 260; wrong += pic.get(x, ymax - y) === ((a || b) ? 1 : 0) ? 0 : 1; }
    check(`mode ${mode}: *copy 100,50,300,60,150,200 copies the box to x 150-449, y 200-259 (a place over 255, overlapping nothing)`, wrong === 0 && peek(m, ERRNR) === 255, `${wrong} wrong`);
    enter(m, '{CLS} : *box 400,' + (ymax - 20) + ',500,500');
    pic = shown(m, 5);
    check(`mode ${mode}: *box 400,${ymax - 20},500,500 is clipped at the right and the top (112 x 21 pixels), the lower 16 lines untouched`, count(pic, 512, ymax + 1) === 112 * 21 && redBelow(m, ymax) === 0 && peek(m, ERRNR) === 255, `${count(pic, 512, ymax + 1)}`);
    enter(m, '*box 600,10,5,5: *box 10,600,5,5: *box 10,10,0,5');
    check(`mode ${mode}: a box wholly outside, or of no size, does nothing and says nothing`, count(shown(m, 5), 512, ymax + 1) === 112 * 21 && peek(m, ERRNR) === 255);
    enter(m, '*box -1,0,5,5');
    check(`mode ${mode}: *box -1,0,5,5 is "B Integer out of range"`, peek(m, ERRNR) === 10);
    enter(m, '{CLS} : *box 0,0,512,' + (ymax + 1) + ': *copy 0,0,100,100,100,100');
    pic = shown(m, 5);
    check(`mode ${mode}: *box over the whole area fills it (${512 * (ymax + 1)} pixels) and not the lower 16 lines; a copy over itself leaves it`, count(pic, 512, ymax + 1) === 512 * (ymax + 1) && redBelow(m, ymax) === 0);
  }
}
done();
