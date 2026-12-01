// Windows in the QL's style (docs/MACHINE_PLAN.md 4.4 B2; decisions in docs/STATUS.md): *window #n opens stream n on a
// window of the SCLD 2; PRINT #n, *cls #n, *scroll #n, *pan #n; the main screen never draws over an open window.
// Typed with real key presses; the chip's picture is checked.      node tests/windows.mjs
"use strict";
import { readFileSync } from 'node:fs';
import { machine, enter, text } from './commands-lib.mjs';
import { checker } from './lib.mjs';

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
}

done();
