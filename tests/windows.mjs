// Windows in the QL's style (docs/MACHINE_PLAN.md 4.4 B2; decisions in docs/STATUS.md): *window #n opens stream n on a
// window of the SCLD 2; PRINT #n, *cls #n, *scroll #n, *pan #n; the main screen never draws over an open window.
// Typed with real key presses; the chip's picture is checked.      node tests/windows.mjs
"use strict";
import { readFileSync } from 'node:fs';
import { machine, enter, text } from './commands-lib.mjs';
import { checker } from './lib.mjs';
import { SCREEN_X, SCREEN_Y, FRAME_W } from '../core/raster.js';
import { MODES } from '../core/scld2.js';

const { check, done } = checker();
const rom = new Uint8Array(readFileSync(new URL('../roms/commands.bin', import.meta.url)));
const fitted = (mode = 2) => { const m = machine(rom, { memory: 'plus-128k', video: 'scld2' }); enter(m, `*mode ${mode}`); return m; };
const word = (m, a) => m.memory.ram[a] | (m.memory.ram[a + 1] << 8);
const stream = (m, n) => word(m, 0x5C10 + (n + 3) * 2);
// Pixels of picture cell (row, col) that are not its paper; and the ink a cell was drawn in.
function lit(m, row, col) {
  const v = m.added.video, paper = v.record(row * 32 + col).paper;
  let n = 0;
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if (v.ram[(row * 8 + y) * 256 + col * 8 + x] !== paper) n++;
  return n;
}
const row = (m, r, c0, c1) => Array.from({ length: c1 - c0 }, (_, i) => (lit(m, r, c0 + i) ? '#' : '.')).join('');

{
  const m = fitted();
  enter(m, '*window #4,2,2,10,4');
  const w = m.added.video.windowRecord(2);
  check('*window #4,2,2,10,4: chip window 2 at column 2, row 2, 10 x 4; stream 4 on a channel "w"',
    w[0] === 2 && w[1] === 2 && w[2] === 10 && w[3] === 4 && stream(m, 4) !== 0, [...w.slice(0, 4)].join());
  enter(m, '{PRINT} #4;"HELLO";');
  check('PRINT #4;"HELLO"; draws in the window, from its top left', row(m, 2, 1, 9) === '.#####..', row(m, 2, 0, 12));
  enter(m, '{PRINT} #4; {INK} 2;"A";');
  enter(m, '{PRINT} #4;"B";');
  check('a window keeps its colours: B is still in INK 2', m.added.video.record(2 * 32 + 8).ink === 2 && m.added.video.record(2 * 32 + 7).ink === 2);
  enter(m, '{CLS}');
  enter(m, '{PRINT} {AT} 2,0;"main screen text over the window"');
  check('the main screen does not draw over the open window (CLS, PRINT)', row(m, 2, 2, 9) === '#######' && m.added.video.record(2 * 32 + 2).ink === 0,
    row(m, 2, 0, 14));
  enter(m, '{PRINT} #4; {AT} 3,3;"Q";');
  check('AT 3,3 in the window: row 5, column 5 of the picture', lit(m, 5, 5) > 0);
  const atError = enter(m, '{PRINT} #4; {AT} 4,0;"x"');
  check('AT outside the window: "B Integer out of range"', /B Integer out of range/.test(atError), atError);
  const inkError = enter(m, '{PRINT} #4; {INK} 8;"x"'), ink16 = enter(m, '{PRINT} #4; {INK} 256;"x"');
  check('INK 8 in a window is a plain colour in mode 2 (step C); INK 256 is report B', !/Invalid colou?r/.test(inkError) && /B Integer out of range/.test(ink16), `${inkError} / ${ink16}`);
  const input = enter(m, '{INPUT} #4;a$');
  check('INPUT #4: "J Invalid I/O device" (window input not built)', /J Invalid I\/O device/.test(input), input);
  enter(m, '*cls #4,3');
  check('*cls #4,3 clears the cursor line only', lit(m, 5, 5) === 0 && row(m, 2, 2, 7) === '#####');
  enter(m, '*cls #4');
  check('*cls #4 clears the window', [2, 3, 4, 5].every((r) => row(m, r, 2, 12) === '..........'));
}

{
  const m = fitted();
  enter(m, '*window #4,0,0,6,3');
  enter(m, '10 {FOR} i=1 {TO} 7: {PRINT} #4;"L";i: {NEXT} i');
  const screen = enter(m, '{RUN}', 120);
  check('a full window scrolls silently: no scroll? and the last three lines show', !/scroll\?/.test(screen) && /0 OK, 10:/.test(screen)
    && row(m, 0, 0, 3) === '##.' && row(m, 2, 0, 2) === '##', `${screen} | ${row(m, 0, 0, 6)} ${row(m, 1, 0, 6)} ${row(m, 2, 0, 6)}`);
  check('... the new line after the last waits: no empty last row', lit(m, 2, 0) > 0);
  enter(m, '*cls #4');
  enter(m, '{PRINT} #4;"AB";');
  enter(m, '*scroll #4,1');
  check('*scroll #4,1 moves the contents down a row', row(m, 0, 0, 2) === '..' && row(m, 1, 0, 2) === '##');
  enter(m, '*scroll #4,-1');
  check('*scroll #4,-1 moves them back up', row(m, 0, 0, 2) === '##' && row(m, 1, 0, 2) === '..');
  enter(m, '*pan #4,2');
  check('*pan #4,2 moves them right 2 columns, the paper filling in', row(m, 0, 0, 4) === '..##');
}

{
  const m = fitted();
  enter(m, '*window #4,0,0,8,2');
  enter(m, '*window #5,10,0,8,2');
  enter(m, '{PRINT} #4;"one";');
  enter(m, '{PRINT} #5;"two";');
  check('two windows at once, each with its own cursor', row(m, 0, 0, 4) === '###.' && row(m, 0, 10, 14) === '###.');
  enter(m, '{CLOSE #}4');
  const after = enter(m, '{PRINT} #4;"x"');
  check('CLOSE #4: the window freed, its pixels left (as the QL), the stream closed', m.added.video.windowRecord(2)[2] === 0 && row(m, 0, 0, 3) === '###'
    && /Invalid stream/.test(after) && stream(m, 4) === 0, after);
  enter(m, '{PRINT} #5;"!";');
  check('... the other window carries on', row(m, 0, 10, 14) === '####');
  const refused = enter(m, '*window #2,0,0,4,4');
  check('*window on stream 2 (the screen): "J Invalid I/O device"', /J Invalid I\/O device/.test(refused), refused);
  enter(m, '*mode 0');
  check('*mode closes every window and its stream', stream(m, 5) === 0 && m.added.video.windowRecord(3)[2] === 0);
  const mode0 = enter(m, '*window #4,0,0,4,4');
  check('*window in mode 0: "J Invalid I/O device"', /J Invalid I\/O device/.test(mode0), mode0);
  // F0 reads the statement in every mode and refuses mode 0 itself: a program line is accepted, and runs in mode 5.
  const line0 = enter(m, '10 *window #4,0,0,10,5');
  const prog = word(m, 0x5C53);
  check('a line "10 *window #4,0,0,10,5" typed in mode 0 is accepted: stored as line 10, no syntax error', m.memory.ram[prog] === 0 && m.memory.ram[prog + 1] === 10 && !/Nonsense/.test(line0), line0);
  enter(m, '*mode 5');
  enter(m, '{RUN}');
  const w5 = m.added.video.windowRecord(2);
  check('RUN after *mode 5 opens the window: chip window 2 at 0,0, 10 x 5; stream 4 open', w5[0] === 0 && w5[1] === 0 && w5[2] === 10 && w5[3] === 5 && stream(m, 4) !== 0, [...w5.slice(0, 4)].join());
}

// ---- a window's letters are the font's letters (modes 1 and 2: the cell's 8 lines; modes 3-6 below, from the frame).
// "A!zq Q": a capital, "!" (the font's second letter), "z" and "q" (high in the font), a space, a letter after a space.
// ("~" has no key; CHR$ 126 on the main screen printed a blank next to a window's tilde: not looked into.)
// The same string printed by plain PRINT is the reference, and the window's letters must not all be one block.
const LETTERS = 'A!zq Q', LETTERS_EXPR = '"A!zq Q"', BLANK = '0000000000000000';
function glyphChecks(say, again, c0, r0, plainRow, plainCol, m) {      // again(): the picture read afresh, as pat(row, col)
  let pat = again();
  const win = [...LETTERS].map((_, i) => pat(r0, c0 + i)), plain = [...LETTERS].map((_, i) => pat(plainRow, plainCol + i));
  check(say('window letters are the plain PRINT letters (A ! z q space Q), pixel for pixel'), win.join() === plain.join(), `${win.join(' ')} | ${plain.join(' ')}`);
  check(say('... and are real letters: A, !, z, q lit, not full blocks; the space is blank'), [0, 1, 2, 3].every((i) => win[i] !== BLANK && win[i] !== 'ffffffffffffffff') && win[4] === BLANK, win.join(' '));
  enter(m, '{PRINT} #4;{AT} 0,0;" ";');
  pat = again();
  check(say('a space over a letter blanks the cell'), pat(r0, c0) === BLANK, pat(r0, c0));
}
for (const mode of [1, 2]) {
  const m = fitted(mode), say = (t) => `mode ${mode}: ${t}`;
  enter(m, '*window #4,10,2,12,4');
  enter(m, `{PRINT} #4;${LETTERS_EXPR};`);
  enter(m, `{PRINT} {AT} 10,0;${LETTERS_EXPR}`);
  glyphChecks(say, () => look(m).pat, 10, 2, 10, 0, m);
}

// ---- modes 3-6 (step D4): 64 columns, 24 or 48 rows. The frame is read ONCE for each look (m.video.frame() is slow in
// modes 5 and 6); `look(m)` gives, for every cell, how many of its pixels are not the paper's.
const ERRNR = 0x5C3A;
const YMAX = { 3: 175, 4: 175, 5: 367, 6: 367 };
function look(m, paper = 7) {
  const video = m.added.video, mode = MODES[video.mode], frame = m.video.frame(), lineRows = frame.height > 240 ? 2 : 1, { rgba } = frame;
  const [r, g, b] = video.colour(paper), want = (0xFF000000 | (b << 16) | (g << 8) | r) >>> 0, cols = mode.width >> 3, sx = mode.width === 256 ? 2 : 1;   // modes 1-2: each picture pixel is 2 wide in the frame
  const cells = new Uint16Array(cols * (mode.height >> 3)), bytes = new Uint8Array(cols * mode.height);   // bytes: a cell's 8 lines
  for (let y = 0; y < mode.height; y++) {
    const at = (SCREEN_Y * lineRows + y) * FRAME_W + SCREEN_X, rowBase = (y >> 3) * cols;
    for (let x = 0; x < mode.width; x++) if (rgba[at + x * sx] !== want) { cells[rowBase + (x >> 3)]++; bytes[(rowBase + (x >> 3)) * 8 + (y & 7)] |= 0x80 >> (x & 7); }
  }
  return { pat: (r0, c) => Array.from(bytes.subarray((r0 * cols + c) * 8, (r0 * cols + c) * 8 + 8), (v) => v.toString(16).padStart(2, '0')).join(''), at: (r0, c) => cells[r0 * cols + c], row: (r0, c0, c1) => Array.from({ length: c1 - c0 }, (_, i) => (cells[r0 * cols + c0 + i] ? '#' : '.')).join('') };
}
for (const mode of [3, 4, 5, 6]) {
  const ymax = YMAX[mode], rows = mode >= 5 ? 48 : 24, m = fitted(mode), say = (t) => `mode ${mode}: ${t}`;
  const open = enter(m, '*window #4,44,2,16,6');
  const w = m.added.video.windowRecord(2);
  check(say('*window #4,44,2,16,6 opens window 2 at column 44, row 2'), w[0] === 44 && w[1] === 2 && w[2] === 16 && w[3] === 6 && stream(m, 4) !== 0 && !/Invalid|Integer/.test(open), `${[...w.slice(0, 4)]} ${open}`);
  enter(m, `{PRINT} #4;${LETTERS_EXPR};`);
  enter(m, `{PRINT} {AT} 20,30;${LETTERS_EXPR}`);
  glyphChecks(say, () => look(m).pat, 44, 2, 20, 30, m);
  enter(m, '*cls #4');
  enter(m, '{PRINT} #4;{AT} 0,0;"HELLO";');
  enter(m, '{PRINT} {AT} 3,46;"XXXX";{AT} 3,30;"ok"');
  const y = ymax - 40;                                    // picture line 40 (cell row 5, inside the window's rows)
  enter(m, `{PLOT} 300,${y}: {DRAW} 200,0`);
  let l = look(m);
  check(say('PRINT #4 draws in the window, from its top left'), l.row(2, 43, 51) === '.#####..', l.row(2, 40, 56));
  check(say('BASIC text over the window is not drawn; text beside it is'), l.row(3, 44, 60) === '................' && l.row(3, 30, 32) === '##', `${l.row(3, 28, 62)}`);
  check(say('a DRAW across the window stays out of it: lit at columns 37-43 and 60-62, not 44-59'), l.row(5, 36, 64) === '.#######................###.', l.row(5, 36, 64));
  enter(m, '*scroll #4,1');
  l = look(m);
  check(say('*scroll #4,1 moves HELLO down a row'), l.row(2, 44, 50) === '......' && l.row(3, 44, 50) === '#####.', `${l.row(2, 44, 50)} ${l.row(3, 44, 50)}`);
  enter(m, '*scroll #4,-1');
  enter(m, '*pan #4,2');
  l = look(m);
  check(say('*scroll #4,-1 moves it back up; *pan #4,2 moves it right 2 columns'), l.row(2, 44, 52) === '..#####.', l.row(2, 44, 52));
  enter(m, '*pan #4,-2');
  enter(m, '{PRINT} #4;{AT} 1,0;"BBBB";{AT} 2,0;"CCCC";{AT} 3,0;"DDDD";{AT} 2,2;');
  // The window's rows 0-5 are picture rows 2-7: HELLO 2, BBBB 3, CCCC 4, DDDD 5; the cursor at row 4, column 2.
  enter(m, '*cls #4,4');
  l = look(m);
  check(say('*cls #4,4 clears from the cursor to the end of its line (CC is left of CCCC)'), [2, 3, 4, 5].map((r) => l.row(r, 44, 50)).join(' ') === '#####. ####.. ##.... ####..', [2, 3, 4, 5].map((r) => l.row(r, 44, 50)).join(' '));
  enter(m, '*cls #4,3');
  l = look(m);
  check(say('*cls #4,3 clears the cursor line only'), [2, 3, 4, 5].map((r) => l.row(r, 44, 50)).join(' ') === '#####. ####.. ...... ####..', [2, 3, 4, 5].map((r) => l.row(r, 44, 50)).join(' '));
  enter(m, '*cls #4,1');
  l = look(m);
  check(say('*cls #4,1 clears the lines above the cursor line'), [2, 3, 4, 5].map((r) => l.row(r, 44, 50)).join(' ') === '...... ...... ...... ####..', [2, 3, 4, 5].map((r) => l.row(r, 44, 50)).join(' '));
  enter(m, '{PRINT} #4;{AT} 5,0;"EEEE";{AT} 0,0;"FFFF";{AT} 3,0;');
  enter(m, '*cls #4,2');
  l = look(m);
  check(say('*cls #4,2 clears the lines below the cursor line (picture row 5)'), [2, 5, 6, 7].map((r) => l.row(r, 44, 48)).join(' ') === '#### #### .... ....', [2, 5, 6, 7].map((r) => l.row(r, 44, 48)).join(' '));
  enter(m, '*cls #4');
  l = look(m);
  check(say('*cls #4 clears the window'), [2, 3, 4, 5, 6, 7].every((r) => l.row(r, 44, 60) === '................'));
  // A window as wide as the picture, 16-bit pixel sizes: 60 columns is 480 pixels.
  const wide = enter(m, `*window #5,2,10,60,${rows >= 48 ? 30 : 12}`);
  enter(m, '{PRINT} #5;"Z";');
  enter(m, '*pan #5,59');
  l = look(m);
  check(say('a 60-column window: *pan #5,59 takes Z to its last column'), l.at(10, 2) === 0 && l.at(10, 61) > 0 && !/Integer|Invalid/.test(wide), `${l.at(10, 2)} ${l.at(10, 61)} ${wide}`);
  enter(m, '*pan #5,-58');
  enter(m, '*scroll #5,2');
  l = look(m);
  check(say('*pan #5,-58, *scroll #5,2: Z is at column 3 of the window, row 2'), l.at(12, 3) > 0 && l.at(10, 61) === 0 && l.at(10, 3) === 0, `${l.at(12, 3)} ${l.at(10, 61)}`);
  enter(m, '*pan #5,70');
  l = look(m);
  check(say('*pan #5,70 (more than its width) clears all of it'), l.row(12, 2, 62) === '.'.repeat(60));
  if (mode === 3) {
    // A window as wide as the picture and 2 high: *pan moves every column by d, and 64 or more clears it all.
    enter(m, '{CLOSE #}5');
    enter(m, '*window #8,0,17,64,2');
    enter(m, '{PRINT} #8;"A";{AT} 0,30;"B";');
    enter(m, '*pan #8,1');
    let t = look(m);
    check(say('64 x 2 window: *pan #8,1 moves the text at column 0 and at column 30 one column right'), t.row(17, 0, 64) === '.#' + '.'.repeat(28) + '.#' + '.'.repeat(32), t.row(17, 0, 64));
    enter(m, '{PRINT} #8;{AT} 0,63;"Z";');                  // one in the last column too
    enter(m, '*pan #8,64');
    t = look(m);
    check(say('*pan #8,64 on a 64-wide window clears all of it'), t.row(17, 0, 64) === '.'.repeat(64) && t.row(18, 0, 64) === '.'.repeat(64), t.row(17, 0, 64));
    enter(m, '{PRINT} #8;{AT} 0,5;"A";{AT} 0,30;"B";');
    enter(m, '*pan #8,-1');
    t = look(m);
    check(say('*pan #8,-1 moves the text at columns 5 and 30 one column left'), t.row(17, 0, 64) === '....#' + '.'.repeat(24) + '#' + '.'.repeat(34), t.row(17, 0, 64));
    enter(m, '*pan #8,-64');
    t = look(m);
    check(say('*pan #8,-64 clears all of it'), t.row(17, 0, 64) === '.'.repeat(64), t.row(17, 0, 64));
    enter(m, '{CLOSE #}8');
  }
  // The limits of a window: 64 columns, 24 or 48 rows.
  const errOf = (line) => { m.memory.ram[ERRNR] = 255; enter(m, line); return m.memory.ram[ERRNR]; };   // 255: no report; 10: B
  const got = [`*window #6,50,${rows - 2},14,2`, '*window #7,50,0,15,2', `*window #7,0,${rows - 1},2,2`, '*window #7,0,0,0,2'].map(errOf);
  check(say(`*window #6,50,${rows - 2},14,2 fits; 15 wide at 50, 2 high at row ${rows - 1}, and 0 wide are report B`), got.join() === '255,10,10,10', got.join());
  enter(m, '*mode 0');
  check(say('*mode 0 closes every window'), stream(m, 4) === 0 && stream(m, 5) === 0 && m.added.video.windowRecord(2)[2] === 0);
}

done();
