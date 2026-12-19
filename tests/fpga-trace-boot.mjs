// F3 step-end unit: 300 frames of boot, the JS machine against T80 driven by the same inputs (fpga/F3_BRIEF.md section 7). Run it once at the
// end of the step, under the heavy lock: flock -w 7200 out/.heavy.lock node tests/run.mjs fpga-trace-boot. About 140 MB a side; the files are
// kept only on failure. Exit 77 when the HDL tools are missing.
"use strict";
import { mkdirSync, rmSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { toolsOk } from '../fpga/sim/t80/lib.mjs';
import { buildTraceBench, TRACE_BENCH } from '../fpga/sim/trace/build.mjs';
import { trace } from '../fpga/sim/trace/js-trace.mjs';
import { screenText } from './lib.mjs';
import { HEADER_BYTES, REC_BYTES } from '../fpga/sim/trace/format.mjs';

if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
const ROOT = new URL('../', import.meta.url).pathname, OUT = ROOT + 'out/fpga/trace/', REL = 'out/fpga/trace/';
const FRAMES = 300;
mkdirSync(OUT, { recursive: true });
const t0 = Date.now(), lap = (what) => console.log(what + ' (' + Math.round((Date.now() - t0) / 1000) + ' s)');

await buildTraceBench({ log: (m) => console.log(m) });
const w = trace('boot', FRAMES, OUT + 'bootfull');
lap('JS trace: ' + w.rows + ' rows, ' + w.records + ' records, ' + Math.round(w.rows / w.seconds) + ' rows a second');
// the trace is known to cover the boot: the traced machine itself, 300 frames in, shows the banner
const text = [screenText(w.machine)].flat().join('\n');
if (!text.includes('Timex Computer')) { console.log('FAIL: after ' + FRAMES + ' frames the traced JS machine does not show "Timex Computer":\n' + text); process.exit(1); }
lap('the traced JS machine shows "Timex Computer" after ' + FRAMES + ' frames');
const b = spawnSync(TRACE_BENCH, [REL + 'bootfull', REL + 'bootfull-hdl'], { cwd: ROOT, encoding: 'utf8' });
if (b.status !== 0) { console.log('FAIL: the bench exited ' + b.status + ': ' + b.stdout + b.stderr); process.exit(1); }
lap(b.stdout.trim());
const cmp = (...extra) => spawnSync('node', ['fpga/sim/trace/compare.mjs', REL + 'bootfull', REL + 'bootfull-hdl', ...extra], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
const r = cmp();
console.log(r.stdout + r.stderr);
lap('compare exit ' + r.status);
if (r.status !== 0) { console.log('FAIL: the compare exited ' + r.status + ' (the files are kept in out/fpga/trace/bootfull*)'); process.exit(1); }
const ackCount = (name) => { const d = readFileSync(OUT + name + '.ins'); let n = 0; for (let o = HEADER_BYTES; o < d.length; o += REC_BYTES) if (d[o + 4] === 1) n++; return n; };
console.log('interrupt acknowledge records: JS ' + ackCount('bootfull') + ', HDL ' + ackCount('bootfull-hdl'));
for (const f of ['bootfull.rows', 'bootfull.ins', 'bootfull-hdl.rows', 'bootfull-hdl.ins']) rmSync(OUT + f, { force: true });
console.log('ok');
