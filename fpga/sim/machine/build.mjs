// Builds the machine bench (F4_BRIEF.md 4.1): the Verilog of T80s that fpga/sim/t80/lib.mjs makes (both patches), the stock machine's files
// (fpga/rtl/stock/*.v), the simulation top and the outside-memory model, and machine_bench.cpp, with Verilator (top machine_top, -DTRACE_BENCH) into
// out/fpga/machine/obj/. The ROM images are written as hex text first (the model reads them with $readmemh). Skipped while the hash of every input file
// and fpga/tools.lock is unchanged. The build runs under flock out/fpga/machine/.build.lock, and the hash stamp is written last, so two test processes
// never build at once and an interrupted build is never taken for a finished one (F4 brief review finding H2).
//   node fpga/sim/machine/build.mjs
"use strict";
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { buildBench, run, ROOT } from '../t80/lib.mjs';
import { jt49Files } from '../jt49.mjs';
import { tool } from '../../tools.mjs';

export const MACHINE_OUT = ROOT + 'out/fpga/machine/';
export const MACHINE_BENCH = MACHINE_OUT + 'obj/Vmachine_bench';
const LOCK = MACHINE_OUT + '.build.lock';
const SIM = ROOT + 'fpga/sim/machine/', STOCK = ROOT + 'fpga/rtl/stock/';
const hexFile = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('\n') + '\n';
const listOf = (dir, ext) => readdirSync(dir).filter((f) => f.endsWith(ext)).sort().map((f) => dir + f);
const hashOf = (files) => { const h = createHash('sha256'); for (const f of files) { h.update(f); h.update(readFileSync(f)); } return h.digest('hex'); };
// JT49 (from part 6): the vendored six with the F-40 patch applied, made by fpga/sim/jt49.mjs; the hash takes the vendored files and the patch
const inputs = (verilog) => [verilog, ...listOf(STOCK, '.v'), ...jt49Files().inputs, ...listOf(SIM, '.v'), SIM + 'machine_bench.cpp', ROOT + 'roms/ts2068-0.rom', ROOT + 'roms/ts2068-1.rom', ROOT + 'fpga/tools.lock'];
const upToDate = (verilog) => {
  try { return readFileSync(MACHINE_OUT + 'bench.hash', 'utf8') === hashOf(inputs(verilog)) && existsSync(MACHINE_BENCH); } catch { return false; }
};

// Returns { built } or throws with the tool's own words. Several callers at once: the lock makes them take turns, the second finds the stamp and does nothing.
export async function buildMachineBench({ log = () => {} } = {}) {
  const { verilog } = await buildBench({ log });
  mkdirSync(MACHINE_OUT, { recursive: true });
  if (upToDate(verilog)) return { built: false };
  const r = await run('flock', ['-w', '7200', LOCK, process.execPath, fileURLToPath(import.meta.url), '--locked']);
  if (r.code !== 0) throw new Error('the machine bench build failed:\n' + r.out.split('\n').slice(-30).join('\n'));
  log('built the machine bench');
  return { built: r.out.includes('built the bench') };
}

async function buildLocked() {
  const { verilog } = await buildBench({});
  if (upToDate(verilog)) { console.log('up to date'); return; }
  const stamp = MACHINE_OUT + 'bench.hash';
  rmSync(stamp, { force: true });                       // never a stale stamp beside a half-made build
  const rom0 = readFileSync(ROOT + 'roms/ts2068-0.rom'), rom1 = readFileSync(ROOT + 'roms/ts2068-1.rom');
  writeFileSync(MACHINE_OUT + 'rom0.hex', hexFile(rom0)); writeFileSync(MACHINE_OUT + 'rom1.hex', hexFile(rom1));
  const files = [verilog, ...listOf(STOCK, '.v'), ...jt49Files().files, ...listOf(SIM, '.v')];
  const r = await run(tool('verilator'), ['--cc', '--exe', '--build', '-j', '4', '-Mdir', MACHINE_OUT + 'obj', '--top-module', 'machine_top', '-DTRACE_BENCH', '-Wno-fatal', '-Wno-lint', '-Wno-style', '-O3',
    '--prefix', 'Vmachine', '-CFLAGS', '-O2', '-o', 'Vmachine_bench', ...files, SIM + 'machine_bench.cpp']);
  if (r.code !== 0) { console.error('Verilator build of the machine bench failed:\n' + r.out.split('\n').slice(-40).join('\n')); process.exit(1); }
  writeFileSync(stamp, hashOf(inputs(verilog)));      // last
  console.log('built the bench');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--locked')) buildLocked().catch((e) => { console.error(e.message); process.exit(1); });
  else buildMachineBench({ log: (m) => console.log(m) }).then((r) => console.log(r.built ? 'built' : 'up to date'), (e) => { console.error(e.message); process.exit(1); });
}
