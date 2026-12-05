// *speed (docs/STEP_H_PLAN.md, H3), typed with real keys.   node tests/speed-cmd.mjs
import { buildCommands } from '../rom-ext/commands-build.mjs';
import { TICKS_PER_VT } from '../core/clock.js';
import { homeRom, checker } from './lib.mjs';
import { machine, type, chord, run, text } from './commands-lib.mjs';
import { ENTER } from './rom-compare/keymap.mjs';

const { check, done } = checker();
const built = buildCommands(homeRom);
const line = (m, s, frames = 60) => { type(m, s); chord(m, ENTER); run(m, frames); return text(m); };
const bus = (m) => m.bus;
// Ticks a short loop in RAM takes, run by hand between frames (the BASIC program is not disturbed: state is put back).
function ramLoop(m) {
  const s = m.cpu.state, saved = { ...s }, keep = m.memory.ram.slice(0xFE00, 0xFE10);
  m.memory.ram.set([0x01, 0x00, 0x01, 0x0B, 0x78, 0xB1, 0x20, 0xFB, 0x18, 0xFE], 0xFE00);
  Object.assign(s, { pc: 0xFE00, iff1: 0, iff2: 0, halted: 0 });
  m.bus.ticks = Math.ceil(m.bus.ticks / TICKS_PER_VT) * TICKS_PER_VT;
  const start = m.bus.ticks;
  while (s.pc !== 0xFE08) m.cpu.step();
  const took = m.bus.ticks - start;
  Object.assign(s, saved); m.memory.ram.set(keep, 0xFE00);
  return took;
}

{ // the owner's typed test: at an 8x panel, *speed 1 and a loop, then *speed 8 and the same loop
  const m = machine(built.rom, { speed: 8 });
  check('the panel says 8x and the CPU is at 8x', bus(m).speed === 8 && bus(m).base === 8);
  line(m, '10 {POKE} 23672,0: {FOR} i=1 {TO} 500: {NEXT} i: {PRINT} {PEEK} 23672');
  const shown = line(m, '*speed 1');
  check('*speed 1: "0 OK" and the CPU at 1x (register $08 reads 0, status "1x of 8x")', shown.includes('0 OK') && bus(m).base === 1);
  const slow = Number(/\b(\d+)\b(?=[^\d]*$)/.exec(line(m, '{RUN}', 300).replace(/0 OK.*$/, ''))?.[1]);
  const slowText = text(m);
  line(m, '*speed 8');
  check('*speed 8: the CPU at 8x', bus(m).base === 8);
  line(m, '{RUN}', 120);
  const fastText = text(m);
  const num = (t) => Number(/^\D*(\d+)/.exec(t.split(' | ')[0])?.[1]);
  const [slowFrames, fastFrames] = [num(slowText), num(fastText)];
  console.log(`      screen at 1x: ${slowText}\n      screen at 8x: ${fastText}`);
  check('the loop takes about 8 times the frames at 1x (a number on the screen)', slowFrames > 0 && fastFrames > 0 && slowFrames / fastFrames > 5 && slowFrames / fastFrames < 11, `${slowFrames} frames at 1x, ${fastFrames} at 8x`);
}
{ // the forms
  const m = machine(built.rom, { speed: 4 });
  line(m, '*speed 2');
  check('*speed 2 under a 4x panel', bus(m).base === 2 && bus(m).clockDiv === 4);
  line(m, '*speed');
  check('*speed alone goes back to the ceiling', bus(m).base === 4);
  const above = line(m, '*speed 8');
  check('above the ceiling: the ceiling, silently', bus(m).base === 4 && above.includes('0 OK'), above);
  for (const bad of ['*speed 3', '*speed 0', '*speed 16', '*speed 1.5e3']) {
    const shown = line(m, bad);
    check(`${bad}: B Integer out of range, speed unchanged`, shown.includes('B Integer out of range') && bus(m).base === 4, shown);
  }
  line(m, '*speed 1');
  line(m, '{NEW}', 200);                                       // typed with real keys
  check('NEW puts the speed back to the ceiling: $08 reads it and the CPU runs at it', bus(m).base === 4 && bus(m).clockDiv === 2);
  const ceilingTime = ramLoop(m);
  line(m, '*speed 1');
  check('a RAM loop takes 4 times as long at *speed 1 as at the ceiling (4x)', ramLoop(m) === 4 * ceilingTime);
  line(m, '{NEW}', 200);
  check('and again at the ceiling after NEW', ramLoop(m) === ceilingTime);
  line(m, '10 *speed 2: {PRINT} 5');
  { const t = line(m, '{LIST}'); check('a stored line lists as typed', /10 \*speed 2/i.test(t), t); }
  line(m, '{RUN}');
  check('and runs: the CPU at 2x', bus(m).base === 2);
}
{ // BEEP sounds the same at *speed 1 and *speed 8 (gaps between edges, T-states)
  const gaps = (speed) => {
    const m = machine(built.rom, { speed: 8, contention: 'none' });
    line(m, `*speed ${speed}`);
    type(m, '{BEEP} 0.3,0');
    const edges = [], original = m.bus.cpuBus.out;
    m.bus.cpuBus.out = (port, value) => { if ((port & 0xFF) === 0xFE) edges.push(m.bus.ticks / TICKS_PER_VT); original(port, value); };
    chord(m, ENTER); run(m, 60);
    return edges.slice(2).map((t, i, a) => (i ? t - a[i - 1] : 0));
  };
  const one = gaps(1), eight = gaps(8);
  check('BEEP 0.3,0 gives edges', one.length > 100, `${one.length}`);
  check('BEEP at *speed 8 has the same edge gaps as at *speed 1 (the slow door)', one.length === eight.length && one.every((g, i) => g === eight[i]));
}
done();
