// F-37 clock tests (Verilator): the frequency counter against model clocks, the lock-lost count, the elapsed-seconds count, the decimal conversion, the text rows and the serial report
// (the serial line decoded as a UART would be), for the two builds (modes 5 and 6 of fpga/modes.mjs), and the build files' literals against the mode table. Exit 77 when Verilator is not found.
// The gate is 270,000 crystal clocks here (10 ms), not the board's 27,000,000 (1 s): the counts are then 1/100 of the board's for the same frequencies; the board's constants are checked by text.
"use strict";
import { spawnSync, spawn } from 'node:child_process';
import { readFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { have, tool, env } from '../fpga/tools.mjs';
import { MODES, derive } from '../fpga/modes.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
if (!have('verilator')) { console.log('NOT RUN: Verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
let failed = 0;
const fail = (m) => { failed++; console.log('FAIL: ' + m); };
const OUT = ROOT + 'out/fpga/clk/';
mkdirSync(OUT, { recursive: true });
const run = (cmd, args, opts = {}) => new Promise((done) => {
  const c = spawn(cmd, args, { env: env(), cwd: ROOT, ...opts }); let out = '';
  c.stdout.on('data', (d) => out += d); c.stderr.on('data', (d) => out += d);
  c.on('close', (code) => done({ code, out }));
});
const verilate = (dir, top, files, bench, extra = []) => run(tool('verilator'), ['--cc', '--exe', '--build', '-j', '2', '-Mdir', dir, '--top-module', top,
  '-Wno-fatal', '-Wno-WIDTH', '-Wno-PROCASSINIT', '-Wno-DECLFILENAME', '-Wno-UNUSEDSIGNAL', '-CFLAGS', '-O2', '-I' + ROOT + 'fpga/rtl', ...extra, ...files.map((f) => ROOT + 'fpga/rtl/' + f), ROOT + 'fpga/sim/' + bench]);

// what the build files say, against the mode table (a string or a constant cannot come from the generated macros)
const top = readFileSync(ROOT + 'fpga/boards/tangnano20k/tpc_top.v', 'utf8');
for (const m of MODES.filter((x) => x.plla)) {
  const d = derive(m);
  const aIn = String(m.ref || 27), bIn = String(m.pllin === 'a' ? d.machMHz : (m.ref || 27));
  const blk = (name) => (top.split('begin : ' + name)[1] || '').split(/\bend else\b|\bendgenerate\b/)[0];
  const mA = blk('m' + m.id), mB = blk('b' + m.id);
  if (!mA.includes('.FCLKIN("' + aIn + '")')) fail('tpc_top.v mode ' + m.id + ': rPLL A has no FCLKIN "' + aIn + '"');
  if (!mB.includes('.FCLKIN("' + bIn + '")')) fail('tpc_top.v mode ' + m.id + ': rPLL B has no FCLKIN "' + bIn + '"');
  // the divisors, as the generated macros the file uses, make the figures the screen says
  const serial = (m.pllin === 'a' ? d.machMHz : (m.ref || 27)) * m.pll.fbdiv / m.pll.idiv;
  if (Math.abs(serial - d.serialMHz) > 1e-9 || Math.abs(d.pixMHz * 5 - d.serialMHz) > 1e-9) fail('mode ' + m.id + ': serial clock figures disagree');
  if (m.plla.sdiv !== 4) fail('mode ' + m.id + ': the machine clock is not CLKOUTD / 4');
}
if (!/tp_meas #\(MODE, 27000000, 1000, 27000000, 234, \(MODE == 5\)\)/.test(top)) fail('tpc_top.v: tp_meas is not the board constants (gate 27,000,000, low 1000, second 27,000,000, 234 clocks a bit, pin 10 counted in mode 5 only)');
if (Math.floor(27e6 / 115200) !== 234) fail('234 clocks a bit is not 27 MHz / 115200');

const jobs = [
  verilate(OUT + 'm5', 'tp_meas', ['tp_clk.v', 'ts_meas.v', 'ts_uart_text.v', 'ts_uart_tx.v'], 'clk_bench.cpp', ['-GMODE=5', '-GGATE=270000', '-GLOW=1000', '-GSEC=270000', '-GDIV=234', '-GHAS_IN=1']),
  verilate(OUT + 'm6', 'tp_meas', ['tp_clk.v', 'ts_meas.v', 'ts_uart_text.v', 'ts_uart_tx.v'], 'clk_bench.cpp', ['-GMODE=6', '-GGATE=270000', '-GLOW=1000', '-GSEC=270000', '-GDIV=234', '-GHAS_IN=0']),
  verilate(OUT + 'bcd', 'ts_bcd', ['ts_meas.v'], 'bcd_bench.cpp', ['-GW=30', '-GD=9']),
];
const built = await Promise.all(jobs);
built.forEach((b, i) => { if (b.code !== 0) fail('verilator build ' + ['mode 5', 'mode 6', 'bcd'][i] + ' failed:\n' + b.out.split('\n').slice(-15).join('\n')); });
if (failed) { console.log(failed + ' failures'); process.exit(1); }

const bcd = spawnSync(OUT + 'bcd/Vts_bcd', { encoding: 'utf8' });
console.log('ts_bcd: ' + bcd.stdout.trim());
if (bcd.status !== 0) fail('ts_bcd bench');

// model clocks, picoseconds: the crystal 27 MHz, the clock into the PLLs 28.224 MHz, the machine clock 28.125 MHz, the pixel clock 28.200 MHz (all different, so each counter is shown to count its own)
const P27 = 37037, PIN = 35431, PMACH = 35556, PPIX = 35461, CYCLES = 2500000, DIP = 1200000, GATE = 270000, DIV = 234;
const gatePs = GATE * P27;
const pad = (s) => s.padEnd(32, ' ');
for (const mode of [5, 6]) {
  const m = MODES[mode], d = derive(m);
  const t0 = Date.now();
  const r = spawnSync(OUT + 'm' + mode + '/Vtp_meas', [P27, PIN, PMACH, PPIX, CYCLES, DIP, DIV].map(String), { encoding: 'utf8', maxBuffer: 1 << 24 });
  if (r.status !== 0) { fail('mode ' + mode + ' bench exit ' + r.status); continue; }
  const text = r.stdout.split('@@END')[0];
  const blocks = text.split('\n\n').slice(0, -1).map((b) => b.split('\n'));      // the piece after the last empty line is a report the run stopped in the middle of
  const bad = [];
  console.log('mode ' + mode + ': ' + blocks.length + ' reports in ' + (Date.now() - t0) + ' ms');
  if (blocks.length < 3) { fail('mode ' + mode + ': ' + blocks.length + ' serial reports, expected at least 3'); continue; }
  blocks.forEach((rows, bi) => { if (rows.length !== 10 || rows.some((l) => l.length !== 32 || /[^ -~]/.test(l))) bad.push('report ' + (bi + 1) + ': ' + rows.length + ' rows, widths ' + rows.map((l) => l.length).join(',')); });
  if (bad.length) { bad.forEach(fail); continue; }
  const need = (cond, msg) => { if (!cond) fail('mode ' + mode + ': ' + msg); };
  const val = (row) => { const mm = /^[A-Z]+\s+([0-9. ]+) MHZ/.exec(row); return mm ? Math.round(parseFloat(mm[1]) * 1e6) : NaN; };
  const [b1, b2, b3] = blocks;
  const fixed = d.lines.slice(0, 4).map(pad);
  for (const [bi, rows] of [[1, b1], [2, b2], [3, b3]]) for (let i = 0; i < 4; i++) need(rows[i] === fixed[i], 'report ' + bi + ' row ' + i + ' is "' + rows[i] + '", expected "' + fixed[i] + '"');
  // report 1 is taken before any gate has finished: zeros
  need(val(b1[5]) === 0 && val(b1[6]) === 0, 'report 1 counts are not zero: ' + b1[5] + ' / ' + b1[6]);
  // report 2: after one full gate: each count is its clock's frequency times the gate (within 3 counts: the gate's edges against that clock)
  const want = { in: gatePs / PIN, mach: gatePs / PMACH, pix: gatePs / PPIX };
  for (const [bi, rows] of [[2, b2], [3, b3]]) {
    if (mode === 5) need(Math.abs(val(rows[4]) - want.in) <= 3, 'report ' + bi + ' IN counted ' + val(rows[4]) + ', expected ' + want.in.toFixed(1));
    else need(rows[4] === pad('XTAL  27.000000 MHZ'), 'report ' + bi + ' row 4 is "' + rows[4] + '"');
    need(Math.abs(val(rows[5]) - want.mach) <= 3, 'report ' + bi + ' MACH counted ' + val(rows[5]) + ', expected ' + want.mach.toFixed(1));
    need(Math.abs(val(rows[6]) - want.pix) <= 3, 'report ' + bi + ' PIX counted ' + val(rows[6]) + ', expected ' + want.pix.toFixed(1));
    need(rows[4].length === 32 && rows[5].startsWith('MACH   ') && rows[6].startsWith('PIX    '), 'report ' + bi + ' row labels');
  }
  // the formatting: nine digits of Hz as MHz with six decimals, blanks for leading zeros: 282,240 Hz is "  0.282240"
  need(b2[5].startsWith('MACH    0.28') || b2[5].startsWith('MACH    0.27'), 'MACH row format: "' + b2[5] + '"');
  // elapsed seconds (270,000 crystal clocks each): report 2 starts at crystal clock 813,000 (three gate cycles of 271,000), report 3 at 1,626,000
  need(b2[8] === pad('ELAPSED 000003 S'), 'report 2 elapsed "' + b2[8] + '"');
  need(b3[8] === pad('ELAPSED 000006 S'), 'report 3 elapsed "' + b3[8] + '"');
  // lock lost: lock A dropped once at crystal clock 1,200,000
  need(b2[7] === pad('LOST A 0000 B 0000 LOCK A1 B1'), 'report 2 lock row "' + b2[7] + '"');
  need(b3[7] === pad('LOST A 0001 B 0000 LOCK A1 B1'), 'report 3 lock row "' + b3[7] + '"');
  // the frame counter's value comes over from the pixel clock's domain
  need(b2[9] === pad('FRAME COUNT 0001A2') && b3[9] === pad('FRAME COUNT 0001A2'), 'frame row "' + b2[9] + '"');
  console.log('  report 2:\n    ' + b2.map((l) => l.trimEnd()).join('\n    '));
  console.log('  report 3 lock row: ' + b3[7].trimEnd() + ', elapsed: ' + b3[8].trimEnd());
}
console.log(failed ? failed + ' failures' : 'all passed');
process.exit(failed ? 1 : 0);
