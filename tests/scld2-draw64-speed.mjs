// Speed of step D3 (docs/STATUS.md): DRAW and CIRCLE in modes 0 (stock), 2 and 5, timed by the ROM's own frame counter (the
// program reads it before and after and POKEs the difference where this test reads it), as tests/scld2-text64-speed.mjs does.
// Frames are 20 ms of a real machine's time. A measurement: it fails only if a run does not finish.
//   node tests/scld2-draw64-speed.mjs
"use strict";
import { readFileSync } from 'node:fs';
import { machine, enter, run } from './commands-lib.mjs';
import { checker } from './lib.mjs';

const { check, done } = checker();
const rom = new Uint8Array(readFileSync(new URL('../roms/commands.bin', import.meta.url)));
const RESULT = 60000;                                          // low byte, high byte, then 1 when the program is done
const LOOPS = {
  'DRAW (60 lines of about 150 pixels)': '{FOR} i=1 {TO} 60: {PLOT} 10,10: {DRAW} 120+i,60+i: {NEXT} i',
  'CIRCLE (30 circles, radius 2 to 60)': '{FOR} i=1 {TO} 30: {CIRCLE} 128,88,i*2: {NEXT} i',
};
const frames = {};
for (const [name, loop] of Object.entries(LOOPS)) {
  frames[name] = {};
  for (const mode of (process.env.MODES ? process.env.MODES.split(',').map(Number) : [0, 2, 5])) {
    const m = machine(rom, { memory: 'plus-128k', video: 'scld2' });
    enter(m, `*mode ${mode}`);
    enter(m, `10 {LET} t={PEEK} 23672+256*{PEEK} 23673: ${loop}: {LET} d=({PEEK} 23672+256*{PEEK} 23673-t): {IF} d<0 {THEN} {LET} d=d+65536`);
    enter(m, '20 {POKE} 60000,d-256*{INT} (d/256): {POKE} 60001,{INT} (d/256): {POKE} 60002,1');
    enter(m, '{RUN}', 50);
    for (let i = 0; i < 1500 && m.memory.ram[RESULT + 2] !== 1; i++) run(m, 25);
    check(`${name}, mode ${mode}: the loop finished`, m.memory.ram[RESULT + 2] === 1);
    frames[name][mode] = m.memory.ram[RESULT] + 256 * m.memory.ram[RESULT + 1];
  }
}
console.log('\nFrames counted by the program:');
for (const [name, f] of Object.entries(frames)) console.log(`  ${name}: mode 0 ${f[0]}, mode 2 ${f[2]} (${(f[2] / f[0] * 100 - 100).toFixed(1)}%), mode 5 ${f[5]} (${(f[5] / f[0] * 100 - 100).toFixed(1)}%)`);
done();
