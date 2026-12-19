// Builds the AY bench (F4_BRIEF.md part 6): ts_ay and JT49 with Verilator into out/fpga/ay/obj/, skipped while the hash of its inputs is unchanged. Under flock, the stamp last.
//   node fpga/sim/ay/build.mjs
"use strict";
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { run, ROOT } from '../t80/lib.mjs';
import { tool } from '../../tools.mjs';

export const AY_OUT = ROOT + 'out/fpga/ay/';
export const AY_BENCH = AY_OUT + 'obj/Vay_bench';
const SIM = ROOT + 'fpga/sim/ay/', VENDOR = ROOT + 'fpga/vendor/jt49/';
const files = () => [ROOT + 'fpga/rtl/stock/ts_ay.v', ...readdirSync(VENDOR).filter((f) => f.endsWith('.v')).sort().map((f) => VENDOR + f), SIM + 'ay_bench.cpp', ROOT + 'fpga/tools.lock'];
const hash = () => { const h = createHash('sha256'); for (const f of files()) { h.update(f); h.update(readFileSync(f)); } return h.digest('hex'); };
const upToDate = () => { try { return readFileSync(AY_OUT + 'bench.hash', 'utf8') === hash() && existsSync(AY_BENCH); } catch { return false; } };

export async function buildAyBench({ log = () => {} } = {}) {
  mkdirSync(AY_OUT, { recursive: true });
  if (upToDate()) return { built: false };
  const r = await run('flock', ['-w', '7200', AY_OUT + '.build.lock', process.execPath, fileURLToPath(import.meta.url), '--locked']);
  if (r.code !== 0) throw new Error('the AY bench build failed:\n' + r.out.split('\n').slice(-30).join('\n'));
  log('built the AY bench');
  return { built: r.out.includes('built the bench') };
}
async function buildLocked() {
  if (upToDate()) { console.log('up to date'); return; }
  rmSync(AY_OUT + 'bench.hash', { force: true });
  const v = files().filter((f) => f.endsWith('.v'));
  const r = await run(tool('verilator'), ['--cc', '--exe', '--build', '-j', '4', '-Mdir', AY_OUT + 'obj', '--top-module', 'ts_ay', '-Wno-fatal', '-Wno-lint', '-Wno-style', '-O3', '--prefix', 'Vts_ay', '-CFLAGS', '-O2', '-o', 'Vay_bench', ...v, SIM + 'ay_bench.cpp']);
  if (r.code !== 0) { console.error('Verilator build of the AY bench failed:\n' + r.out.split('\n').slice(-40).join('\n')); process.exit(1); }
  writeFileSync(AY_OUT + 'bench.hash', hash());
  console.log('built the bench');
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--locked')) buildLocked().catch((e) => { console.error(e.message); process.exit(1); });
  else buildAyBench({ log: (m) => console.log(m) }).then((r) => console.log(r.built ? 'built' : 'up to date'), (e) => { console.error(e.message); process.exit(1); });
}
