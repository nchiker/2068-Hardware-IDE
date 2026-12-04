// Speed of window printing (step D4, docs/STATUS.md "window letters cheaper"): 300 lines of 30 letters printed with
// PRINT #4 into a 32 x 12 window, in modes 2 and 5, timed by the ROM's own frame counter. A measurement: it fails only
// if a run does not finish. The frames of the build before the cheaper letters are in the log (STATUS.md).
//                                                                         node tests/scld2-window-speed.mjs
"use strict";
import { readFileSync } from 'node:fs';
import { machine, enter, run } from './commands-lib.mjs';
import { checker } from './lib.mjs';

const { check, done } = checker();
const rom = new Uint8Array(readFileSync(new URL('../roms/commands.bin', import.meta.url)));
const RESULT = 60000;                                          // low byte, high byte, then 1 when the program is done
const LOOP = '{FOR} i=1 {TO} 300: {PRINT} #4;"TEXT 0123456789 ABCDEFGHIJ KLMNO": {NEXT} i';
const frames = {};
for (const mode of [2, 5]) {
  const m = machine(rom, { memory: 'plus-128k', video: 'scld2' });
  enter(m, `*mode ${mode}`);
  enter(m, '*window #4,0,0,32,12');
  enter(m, `10 {LET} t={PEEK} 23672+256*{PEEK} 23673: ${LOOP}: {LET} d=({PEEK} 23672+256*{PEEK} 23673-t): {IF} d<0 {THEN} {LET} d=d+65536`);
  enter(m, '20 {POKE} 60000,d-256*{INT} (d/256): {POKE} 60001,{INT} (d/256): {POKE} 60002,1');
  enter(m, '{RUN}', 50);
  for (let i = 0; i < 1200 && m.memory.ram[RESULT + 2] !== 1; i++) run(m, 25);
  frames[mode] = m.memory.ram[RESULT] + 256 * m.memory.ram[RESULT + 1];
  check(`mode ${mode}: the loop finished`, m.memory.ram[RESULT + 2] === 1, `${frames[mode]} frames`);
}
console.log('\nFrames counted by the program (300 lines of 30 letters into a window, each line a scroll once it is full):');
for (const mode of [2, 5]) console.log(`  mode ${mode}: ${frames[mode]} frames`);
done();
