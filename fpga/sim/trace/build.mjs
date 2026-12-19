// Builds the trace bench: the Verilog of T80s that fpga/sim/t80/lib.mjs makes (cached there), then Verilator with top T80s, prefix VT80s,
// into out/fpga/trace/obj/. Skipped when the hash of the Verilog, trace_bench.cpp and fpga/tools.lock is unchanged.
"use strict";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { buildBench, run, ROOT } from '../t80/lib.mjs';
import { tool } from '../../tools.mjs';

export const TRACE_OUT = ROOT + 'out/fpga/trace/';
export const TRACE_BENCH = TRACE_OUT + 'obj/Vtrace_bench';
const SRC = ROOT + 'fpga/sim/trace/trace_bench.cpp';

const hashOf = (files) => { const h = createHash('sha256'); for (const f of files) { h.update(f); h.update(readFileSync(f)); } return h.digest('hex'); };

// Returns { built } or throws with the tool's own words.
export async function buildTraceBench({ log = () => {} } = {}) {
  const { verilog } = await buildBench({ log });
  mkdirSync(TRACE_OUT, { recursive: true });
  const hash = hashOf([verilog, SRC, ROOT + 'fpga/tools.lock']);
  const stamp = TRACE_OUT + 'bench.hash';
  let same = false;
  try { same = readFileSync(stamp, 'utf8') === hash; } catch { /* no stamp yet */ }
  if (same && existsSync(TRACE_BENCH)) return { built: false };
  const r = await run(tool('verilator'), ['--cc', '--exe', '--build', '-j', '4', '-Mdir', TRACE_OUT + 'obj', '--top-module', 'T80s', '-Wno-fatal', '-Wno-lint', '-Wno-style', '-O3',
    '--prefix', 'VT80s', '-CFLAGS', '-O2', '-o', 'Vtrace_bench', verilog, SRC]);
  if (r.code !== 0) throw new Error('Verilator build of the trace bench failed:\n' + r.out.split('\n').slice(-25).join('\n'));
  writeFileSync(stamp, hash); log('built the trace bench');
  return { built: true };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  buildTraceBench({ log: (m) => console.log(m) }).then((r) => console.log(r.built ? 'built' : 'up to date'), (e) => { console.error(e.message); process.exit(1); });
}
