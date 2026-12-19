// F3: the trace compare. Part 1: the row shapes equal the recorder of the vector tests; the JS writer's self-checks pass on boot and int-mix.
"use strict";
import { recorder } from './z80-bus.js';
import { shapeFetch, shapeRead, shapeWrite, shapeIdle, shapeIn, shapeOut } from '../fpga/sim/trace/shapes.mjs';
import { trace } from '../fpga/sim/trace/js-trace.mjs';
import { readTrace } from '../fpga/sim/trace/format.mjs';
import { mkdirSync } from 'node:fs';

let failed = 0;
const fail = (m) => { failed++; console.log('FAIL: ' + m); };
const OUT = new URL('../out/fpga/trace/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

// 1. shapes.mjs rows equal tests/z80-bus.js recorder rows, one call of each kind
{
  const cases = [
    ['fetch', (r, e) => { r.fetch(0x1234, 0x5A07); shapeFetch(0x1234, 0x5A07, 0x00, e); }, [[0x1234, 0x00], [0x5A07, 0x00]]],
    ['read', (r, e) => { r.read(0x4000); shapeRead(0x4000, 0x00, e); }, [[0x4000, 0x00]]],
    ['write', (r, e) => { r.write(0x8000, 0x42); shapeWrite(0x8000, 0x42, e); }, [[0x8000, 0x00]]],
    ['idle 3', (r, e) => { r.idle(0x1234, 3); shapeIdle(0x1234, 3, e); }, []],
    ['in', (r, e) => { r.in(0x12FE); shapeIn(0x12FE, 0x77, e); }, [[0x12FE, 0x77, 'r']]],
    ['out', (r, e) => { r.out(0x12FE, 0x07); shapeOut(0x12FE, 0x07, e); }, [[0x12FE, 0x07, 'w']]],
  ];
  for (const [name, go] of cases) {
    // fresh recorder holding the same bytes the shape is given
    const ram = name === 'fetch' ? [[0x1234, 0x00]] : name === 'read' ? [[0x4000, 0x00]] : [];
    const ports = name === 'in' ? [[0x12FE, 0x77, 'r']] : name === 'out' ? [[0x12FE, 0x07, 'w']] : [];
    const rec = recorder(ram, ports), mine = [];
    go(rec, (a, d, pins) => mine.push([a, d, pins]));
    // the recorder was called inside go; the shapes' own rows are in mine, the recorder's in rec.rows
    if (JSON.stringify(mine) !== JSON.stringify(rec.rows)) fail('shape of ' + name + ': ' + JSON.stringify(mine) + ' is not the recorder\'s ' + JSON.stringify(rec.rows));
  }
  console.log('shapes: 6 call kinds equal the vector recorder');
}

// the JS writer: its self-checks (rows x 8 equal the bus ticks per call, the INT rows) pass on boot and on int-mix
for (const [scenario, frames] of [['boot', 5], ['int-mix', 20]]) {
  try {
    const r = trace(scenario, frames, OUT + 'p1-' + scenario);
    const t = readTrace(OUT + 'p1-' + scenario);
    if (t.rows.count !== r.rows || t.ins.count !== r.records) fail(scenario + ': file counts differ from the writer\'s');
    if (r.rows < frames * 58688) fail(scenario + ': fewer rows than ' + frames + ' frames');
    console.log(scenario + ': ' + r.rows + ' rows, ' + r.records + ' records, ' + r.seconds.toFixed(1) + ' s (' + Math.round(r.rows / r.seconds) + ' rows a second)');
  } catch (e) { fail(scenario + ': ' + e.message); }
}
if (failed) { console.log(failed + ' failed'); process.exit(1); }
console.log('ok');
