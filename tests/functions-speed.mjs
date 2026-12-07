// Step J speed (docs/STEP_J_PLAN.md, J3): what a "@" call adds to a loop, by stock's frame counter, against PEEK and against the "*" word
// with a PEEK that did the same work before. Pass or fail only: @touch and @hit cost less than *touch and *hit with their PEEK.
//   node tests/functions-speed.mjs
// Not tried on a Pi 400 (these are T-states at 3.528 MHz in the simulator, at 1x).
"use strict";
import { enter, type, run, hold, release } from './commands-lib.mjs';
import { checker } from './lib.mjs';
import { fitted } from './motion-lib.mjs';

const { check, done } = checker();
const TPMS = 3528;
const FRAME_MS = 58688 / TPMS;
const PASSES = 500;

// Milliseconds of 2068 time a pass of FOR i=1 TO n: body: NEXT i takes, by whole frames from the first POKE to the last.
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
console.log(`ms added to a loop pass of "LET b=1" (a frame is ${FRAME_MS.toFixed(1)} ms; ${PASSES} passes, so about ${(FRAME_MS / PASSES).toFixed(2)} ms either way)`);
for (const body of ['{LET} a=1', '{LET} a={PI}', '{LET} a={PEEK} 60002', '{LET} a=@speed', '{LET} a=@max', '{LET} a=@banks', '{LET} a=@frames', '{LET} a=@touch(1)', '{LET} a=@hit(1,2)',
  '*touch 60000: {LET} a={PEEK} 60001', '*hit 60000,1,2: {LET} a={PEEK} 60000']) {
  cost[body] = loopMs(`{LET} b=1: ${body}`) - empty;
  console.log(`  ${body.replace(/[{}]/g, '').padEnd(34)}${cost[body].toFixed(2).padStart(7)}`);
}
check('every loop finished', Object.values(cost).every((v) => v > 0), JSON.stringify(cost));
for (const [fn, word] of [['{LET} a=@touch(1)', '*touch 60000: {LET} a={PEEK} 60001'], ['{LET} a=@hit(1,2)', '*hit 60000,1,2: {LET} a={PEEK} 60000']]) {
  check(`${fn.replace(/[{}]/g, '')} costs less than ${word.replace(/[{}]/g, '')}`, cost[fn] < cost[word], `${cost[fn].toFixed(2)} against ${cost[word].toFixed(2)} ms`);
}
done();
