// Step G speed (docs/STEP_G_PLAN.md): what each "*" statement adds to a loop, by stock's frame counter, against a LET in the same loop, with the
// numbers from before step G (the plan's profile, ROM of af9e464, T-states of one statement) kept here as data. The only pass or fail: every
// statement costs no more than before (a frame of slack), and `*sprite 0,i,50,0` is under a LET with four numbers.   node tests/fast-speed.mjs
// Not tried on a Pi 400 (these are T-states at 3.528 MHz in the simulator).
"use strict";
import { enter, type, run, hold, release } from './commands-lib.mjs';
import { checker } from './lib.mjs';
import { fitted } from './motion-lib.mjs';

const { check, done } = checker();
const TPMS = 3528;
const FRAME_MS = 58688 / TPMS;           // a frame of the machine (the counter FRAMES ticks once a frame)
// The ROM of af9e464 (before step G): T-states of one statement run from a stored line, profiled instruction by instruction (STEP_G_PLAN.md section 2).
const BEFORE = { '*draw 0': 8838, '*show 0': 9124, '*hide 0': 10995, '*camera i,0': 16160, '*hit 60000,0,1': 22752, '*touch 60000': 24288,
  '*sprite 0,5,50,0': 34990, '*sprite 0,i,50,0': 35795, '{LET} a=1': 7704, '{LET} a=i+50+0+1': 19389 };

// Milliseconds of 2068 time a pass of FOR i=1 TO n: body: NEXT i takes, by whole frames of the frame counter from the first POKE to the last.
const loopMs = (body, n = 200) => {
  const m = fitted(2), ram = m.memory.ram;
  enter(m, `10 {POKE} 60001,1: {FOR} i=1 {TO} ${n}: ${body}: {NEXT} i: {POKE} 60000,1`);
  ram[60000] = 0; ram[60001] = 0;
  type(m, '{RUN}'); hold(m, ['ENTER']);
  let begun = -1, k = 0;
  for (; k < 8000 && ram[60000] !== 1; k++) { run(m, 1); if (begun < 0 && ram[60001] === 1) begun = k; if (k === 6) release(m); }
  release(m);
  return ram[60000] === 1 ? (k - begun) * FRAME_MS / n : NaN;
};

const base = loopMs('{LET} b=1');                   // the loop with a LET that every body below also has: only what it adds counts
console.log(`${'statement'.padEnd(22)}${'before'.padStart(10)}${'now'.padStart(10)}   (ms added to a loop pass by the statement; a frame is ${FRAME_MS.toFixed(1)} ms, 200 passes)`);
let ok = true;
const now = {};
for (const [body, name] of [['*draw 0', '*draw 0'], ['*show 0', '*show 0'], ['*hide 0', '*hide 0'], ['*camera i,0', '*camera i,0'], ['*hit 60000,0,1', '*hit 60000,0,1'], ['*touch 60000', '*touch 60000'],
  ['*sprite 0,5,50,0', '*sprite 0,5,50,0'], ['*sprite 0,i,50,0', '*sprite 0,i,50,0'], ['{LET} a=i+50+0+1', '{LET} a=i+50+0+1']]) {
  const ms = loopMs(`{LET} b=1: ${body}`) - base;
  now[name] = ms;
  const before = BEFORE[name] / TPMS;
  console.log(`${name.padEnd(22)}${before.toFixed(1).padStart(10)}${ms.toFixed(1).padStart(10)}`);
  if (!(ms <= before + FRAME_MS / 200 * 2 + 0.1)) ok = false;
}
check('every statement adds no more to a loop pass than before step G', ok);
check('*sprite 0,i,50,0 costs less than a LET with four numbers (a=i+50+0+1)', now['*sprite 0,i,50,0'] < now['{LET} a=i+50+0+1'], `${now['*sprite 0,i,50,0'].toFixed(1)} against ${now['{LET} a=i+50+0+1'].toFixed(1)} ms`);
done();
