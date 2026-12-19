// F1b part 1: the test pattern in Verilator. Reads only the TMDS words (as a monitor would), rebuilds raster and picture for
// each of the five modes and checks them; also the TMDS encoder alone against a decoder. Exit 77 when Verilator is not found.
"use strict";
import { spawnSync, spawn } from 'node:child_process';
import { readFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { have, tool, env } from '../fpga/tools.mjs';
import { FILES } from '../fpga/gen.mjs';
import { MODES, derive } from '../fpga/modes.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
if (!have('verilator')) { console.log('NOT RUN: Verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
let failed = 0;
const fail = (m) => { failed++; console.log('FAIL: ' + m); };

// the generated files are the tables' output
for (const [path, text] of Object.entries(FILES())) if (readFileSync(ROOT + path, 'utf8') !== text) fail(path + ' is not what fpga/gen.mjs writes: run node fpga/gen.mjs');

// the second rPLL's FCLKIN string in tp_top.v is the first stage's output as fpga/modes.mjs works it out (a string cannot come from the generated macros)
for (const m of MODES) if (m.pll2) {
  const top = readFileSync(ROOT + 'fpga/boards/tangnano20k/tp_top.v', 'utf8'), want = String(27 * m.pll.fbdiv / m.pll.idiv);
  if (want !== m.pll2.fclk2) fail('mode ' + m.id + ': modes.mjs says the first stage makes ' + want + ' MHz but fclk2 is ' + m.pll2.fclk2);
  if (!top.includes('.FCLKIN("' + m.pll2.fclk2 + '")')) fail('tp_top.v: the second rPLL has no FCLKIN "' + m.pll2.fclk2 + '"');
}
const OUT = ROOT + 'out/fpga/tp/';
mkdirSync(OUT, { recursive: true });
const RTL = ['tp_core.v', 'ts_screen.v', 'ts_tmds.v', 'ts_timing.v', 'ts_text.v', 'ts_writer.v', 'ts_font.v', 'tp_clk.v', 'ts_meas.v'].map((f) => ROOT + 'fpga/rtl/' + f);
const run = (cmd, args, opts = {}) => new Promise((done) => {
  const c = spawn(cmd, args, { env: env(), cwd: ROOT, ...opts }); let out = '';
  c.stdout.on('data', (d) => out += d); c.stderr.on('data', (d) => out += d);
  c.on('close', (code) => done({ code, out }));
});
const verilate = (dir, top, files, bench, extra = []) => run(tool('verilator'), ['--cc', '--exe', '--build', '-j', '2', '-Mdir', dir, '--top-module', top,
  '-Wno-fatal', '-Wno-WIDTH', '-Wno-PROCASSINIT', '-Wno-DECLFILENAME', '-Wno-UNUSEDSIGNAL', '-CFLAGS', '-O2', '-I' + ROOT + 'fpga/rtl', ...extra, ...files, ROOT + 'fpga/sim/' + bench]);

const start = Date.now();
const jobs = [
  verilate(OUT + 'tmds', 'ts_tmds', [ROOT + 'fpga/rtl/ts_tmds.v'], 'tmds_bench.cpp'),
  ...MODES.map((m) => verilate(OUT + 'm' + m.id, 'tp_core', RTL, 'tp_bench.cpp', ['-GMODE=' + m.id])),
];
const built = await Promise.all(jobs);
built.forEach((b, i) => { if (b.code !== 0) fail('verilator build ' + (i ? 'mode ' + (i - 1) : 'tmds') + ' failed:\n' + b.out.split('\n').slice(-15).join('\n')); });
if (failed) { console.log(failed + ' failures'); process.exit(1); }
console.log('built in ' + Math.round((Date.now() - start) / 1000) + ' s');

const t = spawnSync(OUT + 'tmds/Vts_tmds', { encoding: 'utf8' });
console.log('ts_tmds: ' + t.stdout.trim().split('\n').join('\n  '));
if (t.status !== 0) fail('ts_tmds bench');

// Frame 1 hash of each mode after the images were looked at (fill in from the first run).
const GOLDEN = JSON.parse(readFileSync(ROOT + 'fpga/sim/tp-golden.json', 'utf8'));
for (const m of MODES) {
  const d = derive(m);
  const args = [m.ha, m.hf, m.hs, m.hb, m.va, m.vf, m.vs, m.vb, m.hneg, m.vneg, (m.ha - 512) / 2, OUT + 'mode' + m.id];
  const r = spawnSync(OUT + 'm' + m.id + '/Vtp_core', args.map(String), { encoding: 'utf8' });
  console.log('mode ' + m.id + ' (' + m.what + ', ' + d.pixMHz.toFixed(3) + ' MHz, ' + d.frameHz.toFixed(2) + ' Hz):\n  ' + r.stdout.trim().split('\n').join('\n  '));
  if (r.status !== 0) fail('mode ' + m.id + ' bench');
  const h = /frame1 hash ([0-9a-f]+)/.exec(r.stdout)?.[1];
  if (GOLDEN[m.id] && h !== GOLDEN[m.id]) fail('mode ' + m.id + ': picture hash ' + h + ' is not the one looked at (' + GOLDEN[m.id] + ')');
  if (!GOLDEN[m.id]) console.log('  (no golden hash yet for mode ' + m.id + ')');
}
console.log(failed ? failed + ' failures' : 'all passed');
process.exit(failed ? 1 : 0);
