// Speed of step D2 (docs/STATUS.md): the same print-heavy BASIC loop in modes 0 (stock), 2, 3 and 5, timed by the ROM's
// own frame counter (the program reads it before and after and POKEs the difference where this test reads it).
// A measurement: it fails only if a run does not finish or a 64-column run is more than 15% slower than mode 0 of
// the same machine.      node tests/scld2-text64-speed.mjs
"use strict";
import { readFileSync } from 'node:fs';
import { machine, enter, run } from './commands-lib.mjs';
import { checker } from './lib.mjs';

const { check, done } = checker();
const rom = new Uint8Array(readFileSync(new URL('../roms/commands.bin', import.meta.url)));
const RESULT = 60000;                                          // low byte, high byte, then 1 when the program is done
const LOOP = '{FOR} i=1 {TO} 300: {POKE} 23692,255: {PRINT} "TEXT 0123456789 ABCDEFGHIJ KLMNO": {NEXT} i';
const frames = {};
for (const mode of [0, 2, 3, 5]) {
  const m = machine(rom, { memory: 'plus-128k', video: 'scld2' });
  enter(m, `*mode ${mode}`);
  enter(m, `10 {LET} t={PEEK} 23672+256*{PEEK} 23673: ${LOOP}: {LET} d=({PEEK} 23672+256*{PEEK} 23673-t): {IF} d<0 {THEN} {LET} d=d+65536`);
  enter(m, '20 {POKE} 60000,d-256*{INT} (d/256): {POKE} 60001,{INT} (d/256): {POKE} 60002,1');
  enter(m, '{RUN}', 50);
  for (let i = 0; i < 1200 && m.memory.ram[RESULT + 2] !== 1; i++) run(m, 25);
  const done_ = m.memory.ram[RESULT + 2] === 1;
  frames[mode] = m.memory.ram[RESULT] + 256 * m.memory.ram[RESULT + 1];
  check(`mode ${mode}: the loop finished`, done_, `${frames[mode]} frames`);
}
console.log('\nFrames counted by the program (300 lines of 30 letters, each line a scroll once the screen is full, so every mode scrolls the same number of lines):');
for (const mode of [0, 2, 3, 5]) console.log(`  mode ${mode}: ${frames[mode]} frames (${(frames[mode] / frames[0] * 100 - 100).toFixed(1)}% against mode 0)`);
for (const mode of [3, 5]) check(`mode ${mode} is within 15% of mode 0`, frames[mode] <= frames[0] * 1.15, `${frames[mode]} against ${frames[0]}`);
done();
