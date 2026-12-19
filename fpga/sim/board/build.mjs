// Ours (F5 part 0), MIT. Builds a board bench with Verilator (F5_BRIEF.md 4.1), as fpga/sim/machine/build.mjs builds the machine bench: a bench is a Verilog top, its files and one C++ file, built into
// out/fpga/board/NAME/obj/Vbench; skipped while the hash of every input file and fpga/tools.lock is unchanged; the build runs under its own flock and the hash stamp is written last, so two test processes
// never build at once and an interrupted build is never taken for a finished one.
//   import { buildBoardBench } from '../fpga/sim/board/build.mjs';
//   const { exe } = await buildBoardBench({ name: 'sdram', top: 'sdram_top', files: [...], cpp: 'fpga/sim/board/sdram_bench.cpp', defines: ['X=1'] });
// files and cpp are paths from the repository root (the hash covers them, the harness header, and fpga/tools.lock). T80's Verilog (a build product, fpga/sim/t80/lib.mjs buildBench) is added by the caller.
"use strict";
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { run, ROOT } from '../t80/lib.mjs';
import { tool } from '../../tools.mjs';

export const BOARD_OUT = ROOT + 'out/fpga/board/';
const abs = (f) => (f.startsWith('/') ? f : ROOT + f);
const hashOf = (files) => { const h = createHash('sha256'); for (const f of files) { h.update(f); h.update(readFileSync(f)); } return h.digest('hex'); };

export function benchInputs({ files, cpp, extra = [] }) { return [...files.map(abs), abs(cpp), ...extra, ROOT + 'fpga/sim/board/harness.h', ROOT + 'fpga/tools.lock']; }

export async function buildBoardBench(spec, { log = () => {} } = {}) {
  const dir = BOARD_OUT + spec.name + '/', exe = dir + 'obj/Vbench', stamp = dir + 'bench.hash';
  mkdirSync(dir, { recursive: true });
  const want = () => hashOf(benchInputs(spec)) + '|' + JSON.stringify([spec.top, spec.defines ?? [], spec.args ?? []]);
  const upToDate = () => { try { return readFileSync(stamp, 'utf8') === want() && existsSync(exe); } catch { return false; } };
  if (upToDate()) return { exe, built: false };
  const r = await run('flock', ['-w', '7200', dir + '.build.lock', process.execPath, fileURLToPath(import.meta.url), '--locked', JSON.stringify(spec)]);
  if (r.code !== 0) throw new Error('the bench build ' + spec.name + ' failed:\n' + r.out.split('\n').slice(-40).join('\n'));
  log('built bench ' + spec.name);
  return { exe, built: r.out.includes('built the bench') };
}

async function buildLocked(spec) {
  const dir = BOARD_OUT + spec.name + '/', exe = dir + 'obj/Vbench', stamp = dir + 'bench.hash';
  const want = hashOf(benchInputs(spec)) + '|' + JSON.stringify([spec.top, spec.defines ?? [], spec.args ?? []]);
  try { if (readFileSync(stamp, 'utf8') === want && existsSync(exe)) { console.log('up to date'); return; } } catch {}
  rmSync(stamp, { force: true });
  const r = await run(tool('verilator'), ['--cc', '--exe', '--build', '-j', '4', '-Mdir', dir + 'obj', '--top-module', spec.top, '-Wno-fatal', '-Wno-lint', '-Wno-style', '-O3', '--prefix', spec.prefix ?? 'Vtop',
    '-CFLAGS', '-O2 -I' + ROOT + 'fpga/sim/board', ...(spec.defines ?? []).map((d) => '-D' + d), ...(spec.args ?? []), '-o', 'Vbench', ...spec.files.map(abs), abs(spec.cpp)]);
  if (r.code !== 0) { console.error('Verilator build of bench ' + spec.name + ' failed:\n' + r.out.split('\n').slice(-40).join('\n')); process.exit(1); }
  writeFileSync(stamp, want);       // last
  console.log('built the bench');
}

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] === '--locked') buildLocked(JSON.parse(process.argv[3])).catch((e) => { console.error(e.message); process.exit(1); });
