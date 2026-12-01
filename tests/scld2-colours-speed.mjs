// Speed of step C1 (docs/STATUS.md): the same BASIC in mode 0 (stock) and mode 2, timed by the ROM's frame counter.
// Drawing tells the chip one message a pixel (through the PLOTBC door); colour codes are told too. A measurement, not
// a pass or fail: it fails only if a run does not finish.      node tests/scld2-colours-speed.mjs
"use strict";
import { readFileSync } from 'node:fs';
import { machine, enter, run, text } from './commands-lib.mjs';
import { checker } from './lib.mjs';

const { check, done } = checker();
const rom = new Uint8Array(readFileSync(new URL('../roms/commands.bin', import.meta.url)));
const CASES = [
  ['DRAW: 36 lines across the screen', '{FOR} i=0 {TO} 175 {STEP} 5: {PLOT} 0,i: {DRAW} 255,0: {NEXT} i'],
  ['CIRCLE: 10 circles', '{FOR} i=1 {TO} 10: {CIRCLE} 128,88,8*i: {NEXT} i'],
  ['PRINT INK i: 300 letters, each in its own ink', '{FOR} i=1 {TO} 300: {PRINT} {INK} i-8*{INT} (i/8);"x";: {NEXT} i'],
];
const results = [];
for (const [name, line] of CASES) {
  const row = [name];
  for (const mode of [0, 2]) {
    const m = machine(rom, { memory: 'plus-128k', video: 'scld2' });
    enter(m, `*mode ${mode}`);
    enter(m, `10 {LET} t={PEEK} 23672+256*{PEEK} 23673: ${line}: {LET} u={PEEK} 23672+256*{PEEK} 23673: {PRINT} {AT} 21,0;"DONE ";u-t`);
    enter(m, '{CLS}');
    enter(m, '{RUN}', 50);
    for (let i = 0; i < 400 && !/DONE \d+/.test(text(m)); i++) run(m, 25);
    const found = /DONE (\d+)/.exec(text(m));
    check(`${name}, mode ${mode}: finished`, found !== null, text(m));
    row.push(found ? (Number(found[1]) + 65536) % 65536 : NaN);
  }
  results.push(row);
}
// Step C2: *box and *copy, mode 2 only (mode 0 refuses them). The chip draws at once; the time is stock memory's.
const C2 = [['*box 0,0,255,176', '*box 0,0,255,176'], ['*copy whole bytes, 128 x 176', '*copy 0,0,128,176,128,0'],
  ['*copy pixel by pixel, 127 x 176', '*copy 1,0,127,176,129,0']];
const c2 = [];
for (const [name, line] of C2) {
  const m = machine(rom, { memory: 'plus-128k', video: 'scld2' });
  enter(m, '*mode 2');
  enter(m, `10 {LET} t={PEEK} 23672+256*{PEEK} 23673: ${line}: {LET} u={PEEK} 23672+256*{PEEK} 23673: {PRINT} {AT} 21,0;"DONE ";u-t`);
  enter(m, '{RUN}', 50);
  for (let i = 0; i < 400 && !/DONE \d+/.test(text(m)); i++) run(m, 25);
  const found = /DONE (\d+)/.exec(text(m));
  check(`${name}: finished`, found !== null, text(m));
  c2.push([name, found ? Number(found[1]) : NaN]);
}
console.log('\nFrames counted by the program (the ROM\'s frame counter):');
for (const [name, f0, f2] of results) console.log(`  ${name}: mode 0 ${f0}, mode 2 ${f2} (${((f2 / f0 - 1) * 100).toFixed(0)}% more)`);
for (const [name, f] of c2) console.log(`  ${name}, mode 2: ${f} frames (${(f / 50).toFixed(2)} s)`);
done();
