// SCLD 2 step C1 (docs/STEP_C_REVIEW.md; decisions in docs/STATUS.md): in modes 1 and 2, INK and PAPER take 0-15 or
// 0-255; letters, clears, PLOT, DRAW and CIRCLE draw in them with no colour clash, and stock memory still holds what
// stock writes. Typed with real key presses; the chip's picture is checked.      node tests/scld2-colours.mjs
"use strict";
import { readFileSync } from 'node:fs';
import { machine, enter, run, text, chord } from './commands-lib.mjs';
import { ENTER } from './rom-compare/keymap.mjs';
import { checker } from './lib.mjs';

const { check, done } = checker();
const rom = new Uint8Array(readFileSync(new URL('../roms/commands.bin', import.meta.url)));
const fitted = (mode = 2) => { const m = machine(rom, { memory: 'plus-128k', video: 'scld2' }); enter(m, `*mode ${mode}`); return m; };
// Picture colours of cell (row, col), modes 1 and 2.
function cell(m, row, col) {
  const { ram, mode } = m.added.video, out = [];
  for (let y = row * 8; y < row * 8 + 8; y++) for (let x = col * 8; x < col * 8 + 8; x++) out.push(mode === 2 ? ram[y * 256 + x] : (ram[y * 128 + (x >> 1)] >> (x & 1 ? 0 : 4)) & 15);
  return out;
}
const pixel = (m, x, y) => cell(m, y >> 3, x >> 3)[(y & 7) * 8 + (x & 7)];
const colours = (list) => [...new Set(list)].sort((a, b) => a - b).join(',');
const count = (list, v) => list.filter((x) => x === v).length;
// Stock pixel (x, y from the top) set?
const stockBit = (m, x, y) => (m.memory.ram[0x4000 | ((y & 0xC0) << 5) | ((y & 7) << 8) | ((y & 0x38) << 2) | (x >> 3)] >> (7 - (x & 7))) & 1;
// Every pixel of the top 22 lines: stock bit set <=> the picture shows ink, the picture's colour for set and clear.
function sameShape(m, ink, paper) {
  let wrong = 0, set = 0;
  for (let y = 0; y < 176; y++) for (let x = 0; x < 256; x++) {
    const bit = stockBit(m, x, y), p = pixel(m, x, y);
    if (bit) set++;
    if (p !== (bit ? ink : paper)) wrong++;
  }
  return { wrong, set };
}

// Letters and clears in colours above 7.
{
  const m = fitted(2);
  enter(m, '{INK} 200: {PAPER} 100: {CLS} : {PRINT} {AT} 0,0;"A"');
  const a = cell(m, 0, 0), plain = cell(m, 10, 10);
  check('mode 2: INK 200: PAPER 100: CLS: PRINT "A": the letter in 200 on 100, the cleared screen 100', colours(a) === '100,200' && colours(plain) === '100', `A ${colours(a)}, blank ${colours(plain)}`);
  check('... the cell record says ink 200, paper 100', m.added.video.record(0).ink === 200 && m.added.video.record(0).paper === 100);
  check('... stock memory holds the low three bits (ink 0, paper 4)', m.memory.ram[0x5800] === ((100 & 7) << 3 | (200 & 7)) && (m.memory.ram[0x5C8D] & 0x3F) === m.memory.ram[0x5800]);
  check('... the lower lines keep stock\'s border colours (paper 7)', colours(cell(m, 23, 20)) === '7', colours(cell(m, 23, 20)));
  enter(m, '{PRINT} {AT} 1,0; {INK} 33;"B": {PRINT} {AT} 1,1;"C"');
  check('PRINT INK 33;"B": B in 33; the next PRINT\'s C in the permanent 200', colours(cell(m, 1, 0)) === '33,100' && colours(cell(m, 1, 1)) === '100,200',
    `${colours(cell(m, 1, 0))} / ${colours(cell(m, 1, 1))}`);
  enter(m, '{PRINT} {AT} 2,0; {BRIGHT} 1; {INK} 3;"D"; {INK} 20;"E"');
  check('BRIGHT 1 makes ink 3 into 11, and leaves 20 as 20', colours(cell(m, 2, 0)).split(',').includes('11') && colours(cell(m, 2, 1)).split(',').includes('20'),
    `${colours(cell(m, 2, 0))} / ${colours(cell(m, 2, 1))}`);
}

// Mode 1: 0-15; 16 is report K.
{
  const m = fitted(1);
  const k = enter(m, '{INK} 16');
  check('mode 1: INK 16 gives report K', /K Invalid colou?r/i.test(k), k);
  enter(m, '{INK} 9: {PAPER} 14: {CLS} : {PRINT} "x"');
  check('mode 1: INK 9: PAPER 14: plain colours 9 on 14 (not stock\'s contrast)', colours(cell(m, 0, 0)) === '9,14', colours(cell(m, 0, 0)));
}

// PLOT no longer clashes; DRAW and CIRCLE give stock's pixels, in the chip's colours.
{
  const m = fitted(2);
  enter(m, '{PRINT} {AT} 0,0; {INK} 5;"O": {PLOT} {INK} 2;7,175');
  const c = cell(m, 0, 0);
  check('PLOT INK 2 in a cell holding an ink-5 O: only that pixel is 2, the O stays 5 (no clash)', pixel(m, 7, 0) === 2 && count(c, 5) > 5 && count(c, 2) === 1, colours(c));
  enter(m, '{INK} 200: {PAPER} 100: {CLS} : {PLOT} 0,0: {DRAW} 255,175: {PLOT} 30,30: {DRAW} 100,20: {CIRCLE} 128,88,60');
  const same = sameShape(m, 200, 100);
  check('DRAW and CIRCLE in INK 200: every stock pixel shown in 200, every other in 100 (pixel for pixel as stock)', same.wrong === 0 && same.set > 500, `${same.wrong} wrong of ${same.set} set`);
  enter(m, '{PLOT} {INVERSE} 1;0,175');
  check('PLOT INVERSE 1 on a lit pixel: cleared in the cell\'s paper (100)', stockBit(m, 0, 0) === 0 && pixel(m, 0, 0) === 100, `${stockBit(m, 0, 0)} ${pixel(m, 0, 0)}`);
}

// A POKE to ATTR_P wins over the chip's colour; *mode starts from stock's colours.
{
  const m = fitted(2);
  enter(m, '{INK} 200: {POKE} 23693,7*8+2: {CLS} : {PRINT} "z"');
  check('INK 200, then POKE 23693,58: CLS and PRINT use ink 2 on 7', colours(cell(m, 0, 0)) === '2,7', colours(cell(m, 0, 0)));
  enter(m, '{INK} 200: {PAPER} 100');
  enter(m, '*mode 1');
  enter(m, '{PRINT} "a"');
  check('INK 200 in mode 2, then *mode 1: stock\'s ink 0 and paper 4, nothing left of 200 or 100', colours(cell(m, 0, 0)) === '0,4', colours(cell(m, 0, 0)));
}

// The chip's permanent BRIGHT and FLASH (parameter 31, for the 64-column clears of step D2): when ATTR_P reaches it.
// PAUSE 0 holds the program, so that nothing else has told the chip anything since.
{
  const m = fitted(2);
  const flags = () => m.added.video.colours().permFlags, attrP = () => m.memory.ram[0x5C8D];
  enter(m, '10 {BRIGHT} 1: {FLASH} 1: {PAUSE} 0');
  enter(m, '{RUN}');
  check('BRIGHT 1: FLASH 1: the chip has both as soon as the statement has run', flags() === 12 && (attrP() & 0xC0) === 0xC0, `chip ${flags()}, ATTR_P ${attrP()}`);
  chord(m, ENTER); run(m, 80);
  enter(m, '10 {BRIGHT} 0: {FLASH} 0: {PAUSE} 0');
  enter(m, '{RUN}');
  check('... and loses both the same way', flags() === 0 && (attrP() & 0xC0) === 0, `chip ${flags()}, ATTR_P ${attrP()}`);
  chord(m, ENTER); run(m, 80);
  enter(m, '10 {POKE} 23693,120: {PAUSE} 0: {PRINT} ;: {PAUSE} 0');
  enter(m, '{RUN}');
  const poked = [flags(), attrP()].join();
  chord(m, ENTER); run(m, 40);
  check('POKE 23693,120 (BRIGHT) does not reach the chip by itself; the next PRINT sends it (DO_ATTS)', poked === '0,120' && flags() === 4, `${poked}, then ${flags()}`);
}

// Colours across a scroll.
{
  const m = fitted(2);
  enter(m, '10 {POKE} 23692,255: {FOR} i=1 {TO} 30: {PRINT} {INK} 150+i;i: {NEXT} i');
  enter(m, '{RUN}', 200);
  // The last line printed (30) sits at row 21; its ink is 180.
  check('30 lines in INK 151-180, scrolled: the last one still in 180, one above in 179', colours(cell(m, 21, 0)).includes('180') && colours(cell(m, 20, 0)).includes('179'),
    `${colours(cell(m, 21, 0))} / ${colours(cell(m, 20, 0))}`);
}

// Windows: colours follow the mode; a colour statement after PRINT #4 goes to the main screen.
{
  const m = fitted(2);
  enter(m, '*window #4,20,0,10,4');
  enter(m, '{PRINT} #4; {INK} 200;"w";');
  check('window, mode 2: PRINT #4; INK 200 draws in 200', colours(cell(m, 0, 20)).includes('200'), colours(cell(m, 0, 20)));
  const f = enter(m, '{PRINT} #4; {FLASH} 8;"f";');
  check('window: FLASH 8 is taken ("as it was"), no report', !/Invalid colou?r/i.test(f) && cell(m, 0, 21).some((v) => v === 200), f);
  enter(m, '10 {PRINT} #4;"x";: {INK} 2: {PRINT} {AT} 10,0;"y"');
  enter(m, '{RUN}');
  check('after PRINT #4, INK 2 alone goes to the main screen: y in ink 2', colours(cell(m, 10, 0)).includes('2'), colours(cell(m, 10, 0)));
  enter(m, '{PRINT} #4;"z";');
  check('... and the window keeps its own ink 200', colours(cell(m, 0, 23)).includes('200'), colours(cell(m, 0, 23)));
}
{
  const m = fitted(1);
  enter(m, '*window #4,20,0,10,4');
  const k = enter(m, '{PRINT} #4; {INK} 16;"w";');
  check('window, mode 1: INK 16 gives report K', /Invalid colou?r/i.test(k), k);
}

done();
