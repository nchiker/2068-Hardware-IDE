// F4 step-end unit: 300 frames of boot, the JS machine against the whole HDL machine with everything from the HDL (every port, the clock stop, the interrupt, the keyboard, the AY): rows and records
// equal, the RAM at the end equal, frames 0-299 equal pixel for pixel, and the traced JS machine shows "Timex Computer" (the copyright screen is frame 299 on both sides). About 17.6 million rows a side.
// Run once at the step's end, under the heavy lock: flock -w 7200 out/.heavy.lock node tests/run.mjs fpga-stock-boot. The files are kept only on failure. Exit 77 when the HDL tools are missing.
"use strict";
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { toolsOk } from '../fpga/sim/t80/lib.mjs';
import { buildMachineBench, MACHINE_BENCH, MACHINE_OUT } from '../fpga/sim/machine/build.mjs';
import { trace } from '../fpga/sim/trace/js-trace.mjs';
import { compare, exitCodeOf } from '../fpga/sim/trace/compare.mjs';
import { screenText } from './lib.mjs';

if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
const ROOT = new URL('../', import.meta.url).pathname, OUT = MACHINE_OUT + 'run/';
const FRAMES = 300;
mkdirSync(OUT, { recursive: true });
const t0 = Date.now(), lap = (what) => console.log(what + ' (' + Math.round((Date.now() - t0) / 1000) + ' s)');
await buildMachineBench({ log: (m) => console.log(m) });
const js = OUT + 'bootfull', hdl = OUT + 'bootfull-hdl';
const w = trace('boot', FRAMES, js, { stops: 'after', frames: true });
lap('JS trace: ' + w.rows + ' rows, ' + w.records + ' records, ' + Math.round(w.rows / w.seconds) + ' rows a second');
const text = [screenText(w.machine)].flat().join('\n');
if (!text.includes('Timex Computer')) { console.log('FAIL: after ' + FRAMES + ' frames the traced JS machine does not show "Timex Computer":\n' + text); process.exit(1); }
lap('the traced JS machine shows "Timex Computer" after ' + FRAMES + ' frames');
const b = spawnSync(MACHINE_BENCH, [js, hdl, '--hdl-ports', 'all', '--frames'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
if (b.status !== 0) { console.log('FAIL: the bench exited ' + b.status + ': ' + b.stdout + b.stderr); process.exit(1); }
lap(b.stdout.trim());
const r = compare(js, hdl);
console.log(r.text.split('\n').slice(0, 30).join('\n'));
lap('compare exit ' + exitCodeOf(r));
if (exitCodeOf(r) !== 0) { console.log('FAIL: the rows differ (files kept: ' + js + '*, ' + hdl + '*)'); process.exit(1); }
const f = spawnSync('node', [ROOT + 'fpga/sim/trace/frames.mjs', js, hdl], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
console.log(f.stdout + f.stderr);
lap('frames exit ' + f.status);
if (f.status !== 0) { console.log('FAIL: the pictures differ (files kept)'); process.exit(1); }
for (const p of [js, hdl]) for (const e of ['rows', 'ins', 'frames', 'ram', 'ramend', 'inputs', 'audio']) rmSync(p + '.' + e, { force: true });
console.log('ok');
