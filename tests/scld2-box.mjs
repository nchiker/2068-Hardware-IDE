// SCLD 2 step C2 (decisions in docs/STATUS.md): *box x,y,w,h and *copy x,y,w,h,tx,ty in modes 1 and 2, from the
// bottom left as PLOT, clipped at the edges; drawn by the chip and also written to stock memory, so POINT and SCREEN$
// see them. And the chip's questions for machine code ($80 point, $81 cell, $82 screen). Typed with real key presses.
//   node tests/scld2-box.mjs
"use strict";
import { readFileSync } from 'node:fs';
import { machine, enter } from './commands-lib.mjs';
import { checker } from './lib.mjs';

const { check, done } = checker();
const rom = new Uint8Array(readFileSync(new URL('../roms/commands.bin', import.meta.url)));
const fitted = (mode = 2) => { const m = machine(rom, { memory: 'plus-128k', video: 'scld2' }); enter(m, `*mode ${mode}`); return m; };
const pixel = (m, x, y) => { const { ram, mode } = m.added.video; return mode === 2 ? ram[y * 256 + x] : (ram[y * 128 + (x >> 1)] >> (x & 1 ? 0 : 4)) & 15; };
const address = (x, y) => 0x4000 | ((y & 0xC0) << 5) | ((y & 7) << 8) | ((y & 0x38) << 2) | (x >> 3);
const bit = (ram, x, y) => (ram[address(x, y)] >> (7 - (x & 7))) & 1;
const bits = (m) => Array.from({ length: 176 }, (_, y) => Array.from({ length: 256 }, (_, x) => bit(m.memory.ram, x, y)));
// Top 176 lines: picture ink where stock's bit is set, paper where it is clear. And stock bits against a picture.
function agree(m, ink, paper) {
  let wrong = 0;
  for (let y = 0; y < 176; y++) for (let x = 0; x < 256; x++) if (pixel(m, x, y) !== (bit(m.memory.ram, x, y) ? ink : paper)) wrong++;
  return wrong;
}
function differs(m, want) {
  let wrong = 0;
  for (let y = 0; y < 176; y++) for (let x = 0; x < 256; x++) if (bit(m.memory.ram, x, y) !== want[y][x]) wrong++;
  return wrong;
}
// What *copy should leave in stock memory (from the bottom left, clipped), worked out from a copy of the bits.
function copied(before, x, y, w, h, tx, ty) {
  const after = before.map((r) => [...r]);
  w = Math.min(w, 256 - x, 256 - tx); h = Math.min(h, 176 - y, 176 - ty);
  const sy = 176 - y - h, dy = 176 - ty - h;
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) after[dy + r][tx + c] = before[sy + r][x + c];
  return after;
}

{
  const m = fitted(2);
  enter(m, '{INK} 200: {PAPER} 100: {CLS} : *box 10,20,30,40');
  let inside = 0, wrongIn = 0;
  for (let y = 116; y < 156; y++) for (let x = 10; x < 40; x++) { inside++; if (pixel(m, x, y) !== 200 || !bit(m.memory.ram, x, y)) wrongIn++; }
  check('*box 10,20,30,40 in INK 200: pixels 10-39, lines 116-155 from the top (bottom left as PLOT), in the chip and in stock memory',
    wrongIn === 0 && agree(m, 200, 100) === 0, `${wrongIn} of ${inside} wrong inside; ${agree(m, 200, 100)} disagree on the screen`);
  const seen = enter(m, '{PRINT} {AT} 0,0;{POINT} (10,20);{POINT} (39,59);{POINT} (9,20);{POINT} (40,59)');
  check('POINT sees the box: 1, 1 inside, 0, 0 just outside', /^1100/.test(seen), seen);
  const k = enter(m, '*box 250,170,20,20');
  check('*box 250,170,20,20: clipped at the edges, no report', /0 OK/.test(k) && pixel(m, 255, 0) === 200 && pixel(m, 249, 0) === 100 && pixel(m, 250, 5) === 200, k);
}
{
  const m = fitted(1);
  enter(m, '{INK} 9: {PAPER} 14: {CLS} : *box 0,0,8,8');
  check('mode 1: *box in INK 9', pixel(m, 0, 175) === 9 && pixel(m, 8, 175) === 14 && agree(m, 9, 14) === 0);
}
{
  const m = machine(rom, { memory: 'plus-128k', video: 'scld2' });
  const j = enter(m, '*box 0,0,8,8');
  check('mode 0: *box gives "J Invalid I/O device"', /J Invalid I\/O device/.test(j), j);
}

// *copy of whole cells: pixels and colours go with them, in the chip and in stock memory.
{
  const m = fitted(2);
  enter(m, '{PRINT} {AT} 0,0; {INK} 3;"A"; {INK} 210;"B"');
  const before = bits(m);
  enter(m, '*copy 0,168,16,8,64,96');
  const row = (176 - 96 - 8) / 8, v = m.added.video;
  check('*copy 0,168,16,8,64,96: "AB" to cells row 9, columns 8-9, with both inks (3, 210), in stock memory too',
    differs(m, copied(before, 0, 168, 16, 8, 64, 96)) === 0 && v.record(row * 32 + 8).ink === 3 && v.record(row * 32 + 9).ink === 210
      && [...Array(64).keys()].every((i) => pixel(m, 64 + (i & 15), row * 8 + (i >> 4) % 8) === pixel(m, i & 15, (i >> 4) % 8)),
    `ink ${v.record(row * 32 + 8).ink}, ${v.record(row * 32 + 9).ink}`);
  check('... the colour bytes moved too (ATTR reads them)', m.memory.ram[0x5800 + row * 32 + 8] === m.memory.ram[0x5800] && m.memory.ram[0x5800 + row * 32 + 9] === m.memory.ram[0x5801]);
}

// *copy pixel by pixel and a byte at a time, overlapping, both ways: stock memory as worked out, and the chip agreeing with it.
for (const [x, y, w, h, tx, ty] of [[20, 30, 100, 80, 23, 27], [23, 27, 100, 80, 20, 30], [8, 3, 64, 50, 40, 20], [40, 20, 64, 50, 8, 3], [5, 5, 200, 150, 9, 12], [100, 100, 200, 200, 3, 90]]) {
  const m = fitted(2);
  enter(m, '{INK} 200: {PAPER} 100: {CLS} : {CIRCLE} 100,80,60: {DRAW} 150,90: {PLOT} 7,3: {DRAW} 240,170');
  const before = bits(m);
  const report = enter(m, `*copy ${x},${y},${w},${h},${tx},${ty}`, 200);
  check(`*copy ${x},${y},${w},${h},${tx},${ty}: stock memory as worked out, the picture agrees`,
    /0 OK/.test(report) && differs(m, copied(before, x, y, w, h, tx, ty)) === 0 && agree(m, 200, 100) === 0,
    `${differs(m, copied(before, x, y, w, h, tx, ty))} bits wrong, ${agree(m, 200, 100)} pixels disagree; ${report.slice(-20)}`);
}

// The chip's questions, as machine code would ask them (the programs' register set, window 0).
{
  const m = fitted(2);
  enter(m, '{INK} 200: {PAPER} 100: {CLS} : {PRINT} {AT} 1,2;"X"');
  const v = m.added.video, ask = (n, values) => {
    v.write(0x53, 0); v.write(0x50, 0); for (const b of values) v.write(0x51, b);
    v.write(0x52, n); v.write(0x56, 0); return Array.from({ length: 11 }, () => v.read(0x57));
  };
  const X = Array.from({ length: 8 }, (_, i) => m.bus.peek(0x3D00 + ('X'.charCodeAt(0) - 32) * 8 + i));
  const lit = X.findIndex((b) => b), litX = 16 + Math.clz32(X[lit]) - 24, litY = 8 + lit;
  const p1 = ask(0x80, [litX, 0, litY, 0]), p0 = ask(0x80, [0, 0, 0, 0]), out = ask(0x80, [0, 1, 0, 0]);
  check('question $80 point: a lit pixel of X is 1, colour 200, inside; a blank one 0, 100; outside the screen 0, 0, 0',
    p1.slice(0, 3).join() === '1,200,1' && p0.slice(0, 3).join() === '0,100,1' && out.slice(0, 3).join() === '0,0,0', `${p1.slice(0, 3)} / ${p0.slice(0, 3)} / ${out.slice(0, 3)}`);
  const c = ask(0x81, [2, 0, 1, 0]);
  check('question $81 cell: X\'s 8 rows of bits, then ink 200, paper 100', c.slice(0, 8).join() === X.join() && c[8] === 200 && c[9] === 100, c.join());
  const sc = ask(0x82, []);
  check('question $82 screen: 256 x 192, 32 x 24 cells, 256 colours, 2 pictures (step F)', sc.slice(0, 9).join() === '0,1,192,0,32,24,0,1,2', sc.join());
}

done();
