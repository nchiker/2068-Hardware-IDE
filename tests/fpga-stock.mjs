// F4: the stock machine in HDL against the JS machine (fpga/F4_BRIEF.md). One file, one part a unit: node tests/fpga-stock.mjs <mem | video | contend | int | keys | ay>.
// Each part runs scenarios through the JS trace writer (cached under out/fpga/machine/js-cache/), the machine bench (Verilator, the whole HDL machine) and
// the compare (rows and records, and the RAM at the end) or frames.mjs (pictures). Exit 77 when the HDL tools are missing.
"use strict";
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { toolsOk } from '../fpga/sim/t80/lib.mjs';
import { buildMachineBench, MACHINE_BENCH, MACHINE_OUT } from '../fpga/sim/machine/build.mjs';
import { traceCached } from '../fpga/sim/trace/js-trace.mjs';
import { compare, exitCodeOf } from '../fpga/sim/trace/compare.mjs';
import * as F from '../fpga/sim/trace/format.mjs';
import { pagingProblems, PAGING } from '../fpga/sim/trace/scenarios.mjs';

const ROOT = new URL('../', import.meta.url).pathname;
const RUN = MACHINE_OUT + 'run/';
let failed = 0;
const fail = (m) => { failed++; console.log('FAIL: ' + m); };
const part = process.argv[2];
if (!['mem', 'video', 'contend', 'int', 'keys', 'ay'].includes(part)) { console.error('usage: node tests/fpga-stock.mjs <mem|video|contend|int|keys|ay>'); process.exit(2); }
if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
mkdirSync(RUN, { recursive: true });
const t0 = Date.now();
const built = await buildMachineBench({ log: (m) => console.log(m) });
console.log('machine bench ' + (built.built ? 'built' : 'up to date') + ' in ' + Math.round((Date.now() - t0) / 1000) + ' s (not counted below)');
const t1 = Date.now();
const rate = [];

// the JS trace (stops after, cached), the bench, the compare; returns { js, hdl, result, bench }
function go(tag, scenario, frames, benchArgs, { jsOpts = {} } = {}) {
  const js = traceCached(scenario, frames, { stops: 'after', ...jsOpts });
  const hdl = RUN + tag;
  const b = spawnSync(MACHINE_BENCH, [js.prefix, hdl, ...benchArgs], { cwd: ROOT, encoding: 'utf8' });
  if (b.status !== 0) { fail(tag + ': the bench exited ' + b.status + ': ' + b.stdout + b.stderr); return { js: js.prefix, hdl, result: null, bench: b }; }
  const rps = +(b.stdout.match(/(\d+) rows a second/) ?? [, 0])[1];
  rate.push(rps);
  let result = null;
  try { result = compare(js.prefix, hdl); } catch (e) { fail(tag + ': the compare could not run: ' + e.message); }
  return { js: js.prefix, hdl, result, bench: b, rps };
}
const countsOf = (r) => r.text.split('\n').find((l) => l.startsWith('MATCH')) ?? r.text.split('\n')[0];
const expectMatch = (tag, r) => {
  if (!r.result) return false;
  if (exitCodeOf(r.result) !== 0) { fail(tag + ': the compare did not match:\n' + r.result.text.split('\n').slice(0, 40).join('\n')); return false; }
  console.log(tag + ': ' + countsOf(r.result).slice(0, 190) + '  [' + r.rps + ' rows a second]');
  return true;
};
// the first JS row for which test(row index, flags, o) holds
const jsRows = (prefix) => { const d = readFileSync(prefix + '.rows'); return { d, n: (d.length - F.HEADER_BYTES) / 8, at: (k) => F.unpackRow(d, F.HEADER_BYTES + k * 8) }; };

// ---------------------------------------------------------------- part 1: the memory map and paging, the data bus
if (part === 'mem') {
  const replay = ['--replay', 'stop,int', '--hdl-ports', 'F4,FF,odd'];
  // 1. boot, 5 frames: the compare exits 0 (RAM at the end equal as part of it); the known counts are printed
  let r = go('boot5', 'boot', 5, replay); expectMatch('boot 5 frames', r);
  // 2. int-mix, 20 frames: K1, K2, K5 seen, K5 = the acknowledges
  r = go('im20', 'int-mix', 20, replay);
  if (expectMatch('int-mix 20 frames', r)) {
    const k = r.result.knownCounts, ins = readFileSync(r.js + '.ins'); let acks = 0;
    for (let o = F.HEADER_BYTES; o < ins.length; o += F.REC_BYTES) if (ins[o + 4] === 1) acks++;
    if (!(k.K1 > 0 && k.K2 > 0 && k.K5 > 0) || k.K5 !== acks) fail('int-mix: K1 ' + k.K1 + ', K2 ' + k.K2 + ', K5 ' + k.K5 + ' with ' + acks + ' acknowledges (want K1, K2 > 0 and K5 = the acknowledges)');
  }
  // 3. paging, 3 frames: equal, and the JS results are what the scenario expects (EXROM F3 18 46 FF through every chunk, $FF from the DOCK)
  r = go('paging3', 'paging', 3, replay);
  if (expectMatch('paging 3 frames', r)) {
    const ramend = readFileSync(r.js + '.ramend').subarray(F.HEADER_BYTES), ram = new Uint8Array(65536); ram.set(ramend, 0x4000);
    const bad = pagingProblems(ram);
    if (bad.length) fail('paging: the JS results are not what the scenario expects:\n  ' + bad.slice(0, 6).join('\n  '));
    else console.log('paging: ' + PAGING.tests + ' tests (8 chunks x EXROM and DOCK): the JS results show F3 18 46 FF through every chunk paged to the EXROM, FF from the DOCK, no write through a page');
    // 5. planted: the first EXROM read (chunk 0 paged to the EXROM; ext address 4000) comes back with bit 0 flipped: found at that read's row 3, kind din
    const J = jsRows(r.js); let at = -1;
    for (let k = 0; k < J.n && at < 0; k++) { const w = J.at(k); if (w.cycle === F.C_READ && w.pos === 2 && w.addr === 0x0000 && (w.flags & F.RD)) at = k + 1; }
    if (at < 0) fail('planted: no read of address 0 in paging');
    else {
      const p = go('paging-plant', 'paging', 3, [...replay, '--plant-mem', '4000']);
      if (!p.result || exitCodeOf(p.result) !== 1 || p.result.kind !== 'din' || p.result.row !== at || p.result.context.length !== 20 || !p.result.registers.js || !p.result.registers.hdl) fail('planted memory byte: expected exit 1, kind din at row ' + at + ' with 20 rows and both register sets; got ' + (p.result ? p.result.result + ' ' + p.result.kind + ' row ' + p.result.row : 'no result'));
      else console.log('planted memory byte (EXROM 4000, bit 0): found at row ' + p.result.row + ', kind ' + p.result.kind + ', 20 rows and both register sets');
    }
  }
  // 4. the outside memory's latency (F-30, the 1x simulation contract): 6 ticks and 1 tick
  expectMatch('boot 5 frames, --ext-latency 6', go('boot5-l6', 'boot', 5, [...replay, '--ext-latency', '6']));
  expectMatch('boot 5 frames, --ext-latency 1', go('boot5-l1', 'boot', 5, [...replay, '--ext-latency', '1']));
}

const secs = (Date.now() - t1) / 1000;
console.log('rows a second (bench): ' + (rate.length ? Math.round(rate.reduce((a, b) => a + b, 0) / rate.length) : 0) + ' mean over ' + rate.length + ' runs; the unit ran ' + secs.toFixed(1) + ' s after the build' + (secs > 30 ? '  (OVER 30 s)' : ''));
if (failed) { console.log(failed + ' failed'); process.exit(1); }
console.log('ok');
