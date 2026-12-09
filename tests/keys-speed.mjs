// Step Q3 speed (docs/STEP_Q_PLAN.md): what a key question adds to a loop, by stock's frame counter: @key(n) against INKEY$ and the
// register read by OUT and IN. Pass or fail only: @key costs less than a whole-register read in BASIC.      node tests/keys-speed.mjs
// Not tried on a Pi 400 (T-states at 3.528 MHz in the simulator, at 1x).
"use strict";
import { enter, type, run, hold, release } from './commands-lib.mjs';
import { checker } from './lib.mjs';
import { fitted } from './motion-lib.mjs';

const { check, done } = checker();
const FRAME_MS = 58688 / 3528;
const PASSES = 500;

// Milliseconds a pass of FOR i=1 TO n: body: NEXT i takes, by whole frames from the first POKE to the last.
const loopMs = (body) => {
  const m = fitted(2), ram = m.memory.ram;
  enter(m, `10 {POKE} 60001,1: {FOR} i=1 {TO} ${PASSES}: ${body}: {NEXT} i: {POKE} 60000,1`);
  ram[60000] = 0; ram[60001] = 0;
  type(m, '{RUN}'); hold(m, ['ENTER']);
  let begun = -1, k = 0;
  for (; k < 20000 && ram[60000] !== 1; k++) { run(m, 1); if (begun < 0 && ram[60001] === 1) begun = k; if (k === 6) release(m); }
  release(m);
  return ram[60000] === 1 ? (k - begun) * FRAME_MS / PASSES : NaN;
};

const empty = loopMs('{LET} b=1'), cost = {};
console.log(`ms added to a loop pass of "LET b=1" (${PASSES} passes, so about ${(FRAME_MS / PASSES).toFixed(2)} ms either way)`);
const KEY = '{LET} a=@key(0)', INKEY = '{LET} a$={INKEY$}', TEST = '{LET} a={INKEY$}="q"', REGISTER = '{OUT} 39,32: {LET} a={IN} 47';
for (const body of ['{LET} a=1', KEY, INKEY, TEST, REGISTER]) {
  cost[body] = loopMs(`{LET} b=1: ${body}`) - empty;
  console.log(`  ${body.replace(/[{}]/g, '').padEnd(24)}${cost[body].toFixed(2).padStart(7)}`);
}
check('every loop finished', Object.values(cost).every((v) => v > 0), JSON.stringify(cost));
check('@key costs less than reading a register with OUT and IN', cost[KEY] < cost[REGISTER], `${cost[KEY].toFixed(2)} against ${cost[REGISTER].toFixed(2)} ms`);
done();
