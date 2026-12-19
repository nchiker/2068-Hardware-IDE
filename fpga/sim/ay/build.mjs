// Builds the AY bench (F4_BRIEF.md part 6): ts_ay and JT49 with Verilator into out/fpga/ay/obj/, skipped while the hash of its inputs is unchanged. Under flock, the stamp last.
//   node fpga/sim/ay/build.mjs
"use strict";
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { run, ROOT } from '../t80/lib.mjs';
import { jt49Files } from '../jt49.mjs';
import { tool } from '../../tools.mjs';

// The JT49 files come from fpga/sim/jt49.mjs (the vendored six with the patch applied, F-40). `patched: false` builds the bench without the patch, in out/fpga/ay-unpatched/:
// the planted check of the ay unit needs it to fail.
export const ayOut = (patched = true) => ROOT + 'out/fpga/' + (patched ? 'ay/' : 'ay-unpatched/');
export const ayBench = (patched = true) => ayOut(patched) + 'obj/Vay_bench';
export const AY_OUT = ayOut(), AY_BENCH = ayBench();
const SIM = ROOT + 'fpga/sim/ay/';
const files = (patched) => [ROOT + 'fpga/rtl/stock/ts_ay.v', ...jt49Files({ patched }).inputs, SIM + 'ay_bench.cpp', ROOT + 'fpga/tools.lock'];
const hash = (patched) => { const h = createHash('sha256'); for (const f of files(patched)) { h.update(f); h.update(readFileSync(f)); } return h.digest('hex'); };
const upToDate = (patched) => { try { return readFileSync(ayOut(patched) + 'bench.hash', 'utf8') === hash(patched) && existsSync(ayBench(patched)); } catch { return false; } };

export async function buildAyBench({ log = () => {}, patched = true } = {}) {
  mkdirSync(ayOut(patched), { recursive: true });
  if (upToDate(patched)) return { built: false };
  const r = await run('flock', ['-w', '7200', ayOut(patched) + '.build.lock', process.execPath, fileURLToPath(import.meta.url), '--locked', ...(patched ? [] : ['--unpatched'])]);
  if (r.code !== 0) throw new Error('the AY bench build failed:\n' + r.out.split('\n').slice(-30).join('\n'));
  log('built the AY bench' + (patched ? '' : ' (unpatched)'));
  return { built: r.out.includes('built the bench') };
}
async function buildLocked(patched) {
  const AY_OUT = ayOut(patched);
  if (upToDate(patched)) { console.log('up to date'); return; }
  rmSync(AY_OUT + 'bench.hash', { force: true });
  const v = [ROOT + 'fpga/rtl/stock/ts_ay.v', ...jt49Files({ patched }).files];
  const r = await run(tool('verilator'), ['--cc', '--exe', '--build', '-j', '4', '-Mdir', AY_OUT + 'obj', '--top-module', 'ts_ay', '-Wno-fatal', '-Wno-lint', '-Wno-style', '-O3', '--prefix', 'Vts_ay', '-CFLAGS', '-O2', '-o', 'Vay_bench', ...v, SIM + 'ay_bench.cpp']);
  if (r.code !== 0) { console.error('Verilator build of the AY bench failed:\n' + r.out.split('\n').slice(-40).join('\n')); process.exit(1); }
  writeFileSync(AY_OUT + 'bench.hash', hash(patched));
  console.log('built the bench');
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--locked')) buildLocked(!process.argv.includes('--unpatched')).catch((e) => { console.error(e.message); process.exit(1); });
  else buildAyBench({ log: (m) => console.log(m) }).then((r) => console.log(r.built ? 'built' : 'up to date'), (e) => { console.error(e.message); process.exit(1); });
}
