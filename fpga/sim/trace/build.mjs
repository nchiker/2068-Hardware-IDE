// Builds the trace bench: the Verilog of T80s that fpga/sim/t80/lib.mjs makes (cached there), then Verilator with top T80s, prefix VT80s,
// into out/fpga/trace/obj/. Skipped when the hash of the Verilog, trace_bench.cpp and fpga/tools.lock is unchanged. Under flock, in an emptied obj/, the stamp last (as fpga/sim/t80/lib.mjs).
"use strict";
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { buildBench, run, ROOT } from '../t80/lib.mjs';
import { tool } from '../../tools.mjs';

export const TRACE_OUT = ROOT + 'out/fpga/trace/';
export const TRACE_BENCH = TRACE_OUT + 'obj/Vtrace_bench';
const SRC = ROOT + 'fpga/sim/trace/trace_bench.cpp';

const hashOf = (files) => { const h = createHash('sha256'); for (const f of files) { h.update(f); h.update(readFileSync(f)); } return h.digest('hex'); };

const STAMP = TRACE_OUT + 'bench.hash';
const inputs = (verilog) => hashOf([verilog, SRC, ROOT + 'fpga/tools.lock']);
const upToDate = (verilog) => { try { return readFileSync(STAMP, 'utf8') === inputs(verilog) && existsSync(TRACE_BENCH); } catch { return false; } };

// Returns { built } or throws with the tool's own words. Several callers at once take turns.
export async function buildTraceBench({ log = () => {} } = {}) {
  const { verilog } = await buildBench({ log });
  mkdirSync(TRACE_OUT, { recursive: true });
  if (upToDate(verilog)) return { built: false };
  const r = await run('flock', ['-w', '7200', TRACE_OUT + '.build.lock', process.execPath, fileURLToPath(import.meta.url), '--locked']);
  if (r.code !== 0) throw new Error('the trace bench build failed:\n' + r.out.split('\n').slice(-30).join('\n'));
  const built = r.out.includes('built the trace bench'); if (built) log('built the trace bench');
  return { built };
}
async function buildLocked() {
  const { verilog } = await buildBench({});
  if (upToDate(verilog)) return;
  rmSync(STAMP, { force: true }); rmSync(TRACE_OUT + 'obj', { recursive: true, force: true });
  const r = await run(tool('verilator'), ['--cc', '--exe', '--build', '-j', '4', '-Mdir', TRACE_OUT + 'obj', '--top-module', 'T80s', '-Wno-fatal', '-Wno-lint', '-Wno-style', '-O3',
    '--prefix', 'VT80s', '-CFLAGS', '-O2', '-o', 'Vtrace_bench', verilog, SRC]);
  if (r.code !== 0) throw new Error('Verilator build of the trace bench failed:\n' + r.out.split('\n').slice(-25).join('\n'));
  writeFileSync(STAMP, inputs(verilog)); console.log('built the trace bench');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === '--locked') buildLocked().catch((e) => { console.error(e.message); process.exit(1); });
  else buildTraceBench({ log: (m) => console.log(m) }).then((r) => console.log(r.built ? 'built' : 'up to date'), (e) => { console.error(e.message); process.exit(1); });
}
