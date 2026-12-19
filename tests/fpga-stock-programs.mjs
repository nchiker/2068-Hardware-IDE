// F4 step-end unit: three programs from tests/programs (the files are other people's work, fetched by node tests/programs/fetch.mjs into out/programs/), started from a snapshot taken from the JS
// machine after their tape has loaded and 50 more frames (F4_BRIEF.md 6.6), run for 150 frames: the JS machine against the whole HDL machine (every port, the clock stop and the interrupt from the
// HDL), rows and records, the RAM at the end and every frame's picture. One BASIC program (hangman), one machine-code game (androids), one graphics program (plot3d). A program that stops on
// KNOWN STOP K3 or does not load is replaced by another of its kind and the figures say which. Exit 77 when the HDL tools or the program files are missing. Run once, under the heavy lock:
// flock -w 7200 out/.heavy.lock node tests/run.mjs fpga-stock-programs. Trace files are kept only on failure.
"use strict";
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { toolsOk } from '../fpga/sim/t80/lib.mjs';
import { buildMachineBench, MACHINE_BENCH, MACHINE_OUT } from '../fpga/sim/machine/build.mjs';
import { traceCached } from '../fpga/sim/trace/js-trace.mjs';
import { compare, exitCodeOf } from '../fpga/sim/trace/compare.mjs';
import { PROGRAMS } from './programs/manifest.mjs';
import { pathOf } from './programs/files.mjs';
import * as F from '../fpga/sim/trace/format.mjs';

if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
const ROOT = new URL('../', import.meta.url).pathname, RUN = MACHINE_OUT + 'run/';
const FRAMES = +(process.env.STOCK_PROGRAM_FRAMES ?? 150);
const IDS = (process.env.STOCK_PROGRAMS ?? 'hangman,androids,plot3d').split(',');
const missing = IDS.filter((id) => { const e = PROGRAMS.find((p) => p.id === id); return !e || !existsSync(pathOf(e)); });
if (missing.length) { console.log('NOT RUN: program files missing (' + missing.join(', ') + '): node tests/programs/fetch.mjs'); process.exit(77); }
mkdirSync(RUN, { recursive: true });
await buildMachineBench({ log: (m) => console.log(m) });
let failed = 0; const fail = (m) => { failed++; console.log('FAIL: ' + m); };
const t0 = Date.now();
for (const id of IDS) {
  const t1 = Date.now();
  const js = traceCached('prog:' + id, FRAMES, { stops: 'after', frames: true });
  const tJs = (Date.now() - t1) / 1000, hdl = RUN + 'p-' + id;
  const b = spawnSync(MACHINE_BENCH, [js.prefix, hdl, '--hdl-ports', 'all', '--frames'], { cwd: ROOT, encoding: 'utf8' });
  if (b.status !== 0) { fail(id + ': the bench exited ' + b.status + ': ' + b.stdout + b.stderr); continue; }
  const rate = +(b.stdout.match(/(\d+) rows a second/) ?? [, 0])[1];
  let r; try { r = compare(js.prefix, hdl); } catch (e) { fail(id + ': the compare could not run: ' + e.message); continue; }
  const f = spawnSync('node', [ROOT + 'fpga/sim/trace/frames.mjs', js.prefix, hdl], { cwd: ROOT, encoding: 'utf8' });
  if (exitCodeOf(r) !== 0) { fail(id + ': the rows differ (exit ' + exitCodeOf(r) + '; files kept ' + hdl + '*):\n' + r.text.split('\n').slice(0, 30).join('\n')); continue; }
  if (f.status !== 0) { fail(id + ': the pictures differ (files kept):\n' + (f.stdout + f.stderr).split('\n').slice(0, 25).join('\n')); continue; }
  // the tape is out: every keyboard read in the trace has EAR (bit 6) set
  const J = readFileSync(js.prefix + '.rows'); let reads = 0, earLow = 0;
  for (let o = F.HEADER_BYTES; o < J.length; o += 8) { if (J[o + 6] === F.C_IN && J[o + 7] === 1 && (J[o] & 1) === 0 && J[o] !== 0xF4 && J[o] !== 0xF6) { reads++; if (!(J[o + 3] & 0x40)) earLow++; } }
  if (!reads || earLow) { fail(id + ': ' + reads + ' keyboard reads, ' + earLow + ' with EAR (bit 6) clear: the tape is not out'); continue; }
  const hd = JSON.parse(J.subarray(0, F.HEADER_BYTES).toString('latin1').replace(/\0+$/, '').trim());
  console.log(id + ': ' + FRAMES + ' frames MATCH ' + r.text.split('\n')[0].slice(0, 170) + '; pictures: ' + f.stdout.trim().split('\n')[0] + '; snapshot vt0 ' + hd.machine.vt0 + ', irq ' + hd.machine.irq + '; JS trace ' + tJs.toFixed(0) + ' s, bench ' + rate + ' rows a second, ' + ((Date.now() - t1) / 1000).toFixed(0) + ' s in all');
  for (const e of ['rows', 'ins', 'frames', 'ram', 'ramend', 'inputs', 'audio']) rmSync(hdl + '.' + e, { force: true });
}
console.log('programs: ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s');
if (failed) { console.log(failed + ' failed'); process.exit(1); }
console.log('ok');
