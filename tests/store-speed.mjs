// Speed of *fetch against LOAD "m:..." DATA (docs/STORE_FETCH_PLAN.md; numbers in docs/COMMANDS.md): BASIC loops timed by
// the machine's own clock at 1x and 8x, an empty loop taken off. Not by @frames: LOAD holds interrupts off, so FRAMES
// does not count that time. A measurement of the SIMULATOR's invented times: it fails only if a program does not finish
// or what comes back is wrong. Nothing here was measured on a real board or a Pi 400.      node tests/store-speed.mjs
"use strict";
import { readFileSync } from 'node:fs';
import { machine, enter, run, text } from './commands-lib.mjs';
import { checker } from './lib.mjs';
import { TICKS_PER_FRAME } from '../core/clock.js';

const { check, done } = checker();
const rom = new Uint8Array(readFileSync(new URL('../roms/commands.bin', import.meta.url)));
const FRAME_MS = 1000 / 60.1145;
const TIMES = 100;
const CLEAR = '{CLS}: ';                              // in every loop: LOAD prints the name, which would end in "scroll?"

const JOBS = [
  ['empty', ''],
  ['fetch32', '*fetch 0,0,n$: '],
  ['row32', '*fetch 0,0,t$(7): '],
  ['load32', '{LOAD} "m:r" {DATA} n$(): '],
  ['fetch8k', '*fetch 1,0,t$: '],
  ['load8k', '{LOAD} "m:t" {DATA} t$(): '],
];
const times = {};
for (const speed of [1, 8]) {
  const m = machine(rom, { memory: 'plus-128k', speed }, false);
  const t = times[speed] = {};
  enter(m, '{FORMAT} "m:";64', 100);
  const setUp = enter(m, '{DIM} n$(32): {LET} n$="ONE RECORD": {DIM} t$(256,32): {LET} t$(256)="THE LAST ROW": {SAVE} "m:r" {DATA} n$(): {SAVE} "m:t" {DATA} t$(): *store 0,0,n$: *store 1,0,t$', 600);
  check(`${speed}x: the files and the banks are written`, /0 OK/.test(setUp), setUp);
  for (const [name, body] of JOBS) {
    // (the same line number each time: one loop in the program)
    enter(m, `10 {FOR} i=1 {TO} ${TIMES}: ${CLEAR}${body}{NEXT} i`, 30);
    const start = m.bus.ticks;
    enter(m, '{GO TO} 10', 0);
    const ended = () => /0 OK, 10:/.test(text(m));
    for (let f = 0; f < 20000 && !ended(); f++) run(m, 1);
    check(`${speed}x: ${name} finishes`, ended(), text(m));
    t[name] = (m.bus.ticks - start) / TICKS_PER_FRAME * FRAME_MS / TIMES;
    run(m, 20);
  }
  // Each way into an emptied variable.
  enter(m, '{DIM} n$(32): {DIM} t$(256,32): {CLS}: *fetch 0,0,n$: {PRINT} n$: {LOAD} "m:t" {DATA} t$(): {PRINT} t$(256)', 300);
  const back = text(m);
  check(`${speed}x: what comes back is what was kept, by either way`, back.includes('ONE RECORD') && back.includes('THE LAST ROW'), back);
}
const less = (speed, name) => Math.max(0, times[speed][name] - times[speed].empty).toFixed(1);
console.log('\n| Job (simulator time, ms for one, the empty loop taken off) | 1x | 8x |\n|---|---|---|');
for (const [name, label] of [['fetch32', '`*fetch` of a 32 byte string'], ['row32', '`*fetch` of a row, `t$(7)`, 32 bytes'], ['load32', '`LOAD "m:r" DATA n$()`, 32 bytes'],
  ['fetch8k', '`*fetch` of `t$`, 8,192 bytes'], ['load8k', '`LOAD "m:t" DATA t$()`, 8,192 bytes']]) console.log(`| ${label} | ${less(1, name)} | ${less(8, name)} |`);
done();
