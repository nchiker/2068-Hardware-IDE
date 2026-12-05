// Step H speed (docs/STEP_H_PLAN.md): the host cost of the speed in effect and the slow door, from tests/bench.mjs's cases (x real time on this
// computer), and the demo loop's frames at each *speed. Pass or fail: the loop takes fewer frames at each higher speed, and the BEEP's length
// is the same at each.   node tests/speed-door-speed.mjs      Not tried on a Pi 400 (host figures are for this computer; frames are T-states in
// the simulator at 3.528 MHz).
"use strict";
import { runBench } from './bench-run.js';
import { homeRom, exRom, checker } from './lib.mjs';
import { startDemo, until, said, text, run } from './demos-lib.mjs';
import { TICKS_PER_VT } from '../core/clock.js';

const { check, done } = checker();
console.log('Host cost: x real time (higher is faster), as tests/bench.mjs. Rows 0 and 1 are the 1x ceiling (only `if (gate)` is added per fetch); the rest are above 1x. Run it with nothing else running.');
console.table(runBench(homeRom, exRom, {}).filter((r) => /contention/.test(r.name)));

const m = startDemo('speed', { speed: 8 });
const edges = [], out = m.bus.cpuBus.out;
m.bus.cpuBus.out = (port, value) => { if ((port & 0xFF) === 0xFE) edges.push(m.bus.ticks / TICKS_PER_VT); out(port, value); };
const finished = until(m, said(/Your own loops run fast/), 6000);
const frames = [...text(m).replace(/ \| /g, ' ').matchAll(/(\d)x[^a-z0-9]*(\d+) frames/g)].map((x) => [Number(x[1]), Number(x[2])]);
console.log(`      the demo's loop (300 passes of FOR/NEXT), frames at each *speed: ${frames.map(([x, f]) => `${x}x ${f}`).join(', ')}`);
check('the demo ran to the end', finished !== null);
check('each higher *speed takes fewer frames', frames.length === 4 && frames.every((f, i) => i === 0 || f[1] < frames[i - 1][1]));
const notes = [];
edges.forEach((e, i) => { if (i === 0 || e - edges[i - 1] > 20000) notes.push([]); notes.at(-1).push(e); });
const lengths = notes.map((n) => n.at(-1) - n[0]);
console.log(`      the four BEEPs, in video T-states from first to last edge: ${lengths.join(', ')}`);
check('the BEEP is as long at each speed (within 100 T-states)', notes.length === 4 && lengths.every((l) => Math.abs(l - lengths[0]) <= 100));
done();
