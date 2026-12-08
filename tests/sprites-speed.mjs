// Speed of *sprites against the BASIC loop of *sprite (docs/STEP_P_PLAN.md; numbers in docs/COMMANDS.md): frames of 1/60 s
// for one pass, in mode 2, by the machine's own clock, an empty loop taken off. A measurement of the SIMULATOR's times; it
// fails if a program does not finish, or 64 sprites take more than 4 frames at 1x. Not tried on a Pi 400.
//   node tests/sprites-speed.mjs
"use strict";
import { enter, run, text } from './commands-lib.mjs';
import { lab } from './sprites-lib.mjs';
import { TICKS_PER_FRAME } from '../core/clock.js';
import { checker } from './lib.mjs';

const { check, done } = checker();
const TIMES = 100;
const LIMIT = 4;                              // frames for 64 at 1x
const SPEEDS = [1, 4, 8], COUNTS = [16, 64];

// Frames for one pass of "body", with the arrays that "setup" makes.
function frames(m, body) {
  enter(m, `10 {FOR} j=1 {TO} ${TIMES}: ${body}{NEXT} j`, 30);
  const start = m.bus.ticks;
  enter(m, '{GO TO} 10', 0);
  const ended = () => /0 OK, 10:/.test(text(m));
  for (let f = 0; f < 40000 && !ended(); f++) run(m, 1);
  check(`${body || 'empty'} finishes`, ended(), text(m));
  const t = (m.bus.ticks - start) / TICKS_PER_FRAME / TIMES;
  run(m, 20);
  return t;
}
const table = {};
for (const speed of SPEEDS) for (const n of COUNTS) {
  const m = lab(2, { speed }, false);
  const made = enter(m, `{DIM} s(${n},4): {FOR} i=1 {TO} ${n}: {LET} s(i,1)=i*3: {LET} s(i,2)=i*2: {LET} s(i,3)=1: {LET} s(i,4)=-1: {NEXT} i`, 300);
  check(`${speed}x ${n}: the table is made`, /0 OK/.test(made), made);
  const empty = frames(m, '');
  table[`${speed} ${n} word`] = frames(m, '*sprites s(): ') - empty;
  // The same table of fractions: they are rounded once, so each pass starts from them again (the copy is taken off).
  const parts = enter(m, `{DIM} f(${n},4): {FOR} i=1 {TO} ${n}: {LET} f(i,1)=i+.3: {LET} f(i,2)=i+.7: {LET} f(i,3)=1.2: {LET} f(i,4)=-1.2: {NEXT} i`, 300);
  check(`${speed}x ${n}: the table of fractions is made`, /0 OK/.test(parts), parts);
  enter(m, '*store 0,0,f()');
  const copy = frames(m, '*fetch 0,0,f(): ');
  table[`${speed} ${n} fraction`] = frames(m, '*fetch 0,0,f(): *sprites f(): ') - copy;
}
console.log('\n| Frames for one pass (simulator) | 1x | 4x | 8x |\n|---|---|---|---|');
for (const [kind, what] of [['word', 'whole numbers'], ['fraction', 'all fractions']]) {
  for (const n of COUNTS) console.log(`| \`*sprites s()\`, ${n} rows of x,y,dx,dy, ${what} | ${SPEEDS.map((s) => table[`${s} ${n} ${kind}`].toFixed(2)).join(' | ')} |`);
}
check(`64 sprites at 1x in ${LIMIT} frames or fewer`, table['1 64 word'] <= LIMIT, table['1 64 word'].toFixed(2));
done();
