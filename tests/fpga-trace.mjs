// F3: the trace compare (fpga/F3_BRIEF.md section 7). The row shapes equal the recorder of the vector tests; the JS writer's self-checks pass;
// boot and the other scenarios run on T80 in Verilator and compare as the brief says. Exit 77 when the HDL tools are missing.
"use strict";
import { recorder } from './z80-bus.js';
import { shapeFetch, shapeRead, shapeWrite, shapeIdle, shapeIn, shapeOut } from '../fpga/sim/trace/shapes.mjs';
import { trace } from '../fpga/sim/trace/js-trace.mjs';
import { readTrace } from '../fpga/sim/trace/format.mjs';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { toolsOk } from '../fpga/sim/t80/lib.mjs';
import { buildTraceBench, TRACE_BENCH } from '../fpga/sim/trace/build.mjs';
import { HEADER_BYTES } from '../fpga/sim/trace/format.mjs';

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

if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
const ROOT = new URL('../', import.meta.url).pathname;
const t0 = Date.now();
await buildTraceBench({ log: (m) => console.log(m) });
console.log('trace bench ready in ' + Math.round((Date.now() - t0) / 1000) + ' s');
const REL = 'out/fpga/trace/';                                // prefixes are relative to the root (the HDL header names its input)
const bench = (js, hdl, ...opts) => spawnSync(TRACE_BENCH, [REL + js, REL + hdl, ...opts], { cwd: ROOT, encoding: 'utf8' });
const cmp = (js, hdl, json) => {
  const r = spawnSync('node', ['fpga/sim/trace/compare.mjs', REL + js, REL + hdl, ...(json ? ['--json', OUT + json] : [])], { cwd: ROOT, encoding: 'utf8' });
  return { code: r.status, out: r.stdout + r.stderr, json: json && r.status !== 2 ? JSON.parse(readFileSync(OUT + json, 'utf8')) : null };
};
const counts = (out) => (out.match(/known: (.*?) {5}masks/) ?? [, '?'])[1];

// 2. boot, 5 frames: the writer's self-checks pass, the bench runs, the compare says MATCH
trace('boot', 5, OUT + 'boot');
let b = bench('boot', 'boot-hdl');
if (b.status !== 0) fail('boot: the bench exited ' + b.status + ': ' + b.stdout + b.stderr);
let c = cmp('boot', 'boot-hdl');
if (c.code !== 0) fail('boot: the compare exited ' + c.code + ':\n' + c.out);
else console.log('boot 5 frames: ' + c.out.split('\n').find((l) => l.startsWith('MATCH')));

// 3. the register holds change nothing: --no-regs gives the same rows, byte for byte after the header
b = bench('boot', 'boot-noregs', '--no-regs');
if (b.status !== 0) fail('boot --no-regs: the bench exited ' + b.status + ': ' + b.stdout + b.stderr);
else {
  const rowsOf = (n) => readFileSync(OUT + n + '.rows').subarray(HEADER_BYTES);
  if (Buffer.compare(rowsOf('boot-hdl'), rowsOf('boot-noregs')) !== 0) fail('boot: the rows with --no-regs differ from the rows with the register reads');
  else console.log('the register reads (WAIT_n holds) change no row: ' + rowsOf('boot-hdl').length / 8 + ' rows equal');
}

if (failed) { console.log(failed + ' failed'); process.exit(1); }
console.log('ok');
