// F1b part 2: the SDRAM tester in Verilator against an SDRAM model. Exit 77 when Verilator is not found.
// Scenarios: a good chip (what the screen must say; the picture was looked at), a chip with one stuck bit (must be found, by address
// and bits), a slower and a faster chip than the tester's nominal timings (the sweeps must follow the model), a chip too slow for the
// nominal timings (must fail), good chips whose data arrives one or two clocks later or only in part of the clock phases (must still
// PASS, with the capture point and the phase taken from the sweeps: review finding 1, decision F-12), a chip with no working phase
// (must fail), a window that wraps from step 15 to step 0, a window with a hole (HOLES shown, a tie goes to the lowest first step), a chip whose
// sweep B disagrees with sweep C (SWEEPS DISAGREE, must fail), LOCK held low after a phase change (LOCK LOST counted, no reset: the lock drop goes
// through sd_rst.v as on the board, the run must still PASS and finish), and the burst words of F-18 (word 0 of a burst differs from word 1 and
// from what was on the bus). The model's own timing checks count violations: none outside sweeps A and H, in a good run. Sweep H (decision F-35, the held rows): the good chip is
// tRCD 3, tRP 3 (decision F-34), sweep H follows the model in every run; a chip that is quick on fresh rows and slow on old ones ("aged": 1, 1 fresh and 3, 3 aged) passes sweep A in all nine cells and
// sweep H only in the nominal one, with violations of the model's aged-row kinds (bits 10 and 11) and none of bits 1 and 2; one bad word in a control row counts in CONTROL ERR once for each cell and fails.
"use strict";
import { spawn } from 'node:child_process';
import { readFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { have, tool, env } from '../fpga/tools.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
if (!have('verilator')) { console.log('NOT RUN: Verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
let failed = 0;
const fail = (m) => { failed++; console.log('FAIL: ' + m); };
const OUT = ROOT + 'out/fpga/sd/';
mkdirSync(OUT, { recursive: true });
const run = (cmd, args) => new Promise((done) => {
  const c = spawn(cmd, args, { env: env(), cwd: ROOT }); let out = '';
  c.stdout.on('data', (d) => out += d); c.stderr.on('data', (d) => out += d);
  c.on('close', (code) => done({ code, out }));
});
const R = ROOT + 'fpga/rtl/', S = ROOT + 'fpga/sim/';
const rtl = ['sd_core.v', 'sd_engine.v', 'sd_lines.v', 'sd_rst.v', 'sd_video.v', 'ts_screen.v', 'ts_tmds.v', 'ts_timing.v', 'ts_text.v', 'ts_writer.v', 'ts_font.v', 'ts_uart_tx.v'].map((f) => R + f);

// every line of the report is exactly 32 characters: Verilator's width check on the 256-bit wires says so
const lint = await run(tool('verilator'), ['--lint-only', '-Wall', '-Wno-fatal', '--top-module', 'sd_lines', '-I' + R, R + 'sd_lines.v']);
const wide = lint.out.split('\n').filter((l) => /^%Warning-WIDTH/.test(l) && /sd_lines\.v/.test(l) && /(expects|generates) 256 bits/.test(l));
if (wide.length) fail('a report line is not 32 characters:\n' + wide.join('\n'));

const t0 = Date.now();
const b = await run(tool('verilator'), ['--cc', '--exe', '--build', '-j', '2', '-Mdir', OUT + 'b', '--top-module', 'sd_sim_top', '-Wno-fatal', '-Wno-WIDTH', '-Wno-PROCASSINIT',
  '-Wno-DECLFILENAME', '-Wno-UNUSEDSIGNAL', '-Wno-BLKSEQ', '-CFLAGS', '-O2', '-I' + R, S + 'sd_sim_top.v', S + 'sd_model.v', ...rtl, S + 'sd_bench.cpp']);
if (b.code !== 0) { console.log(b.out.split('\n').slice(-20).join('\n')); fail('verilator build'); process.exit(1); }
console.log('built in ' + Math.round((Date.now() - t0) / 1000) + ' s');

const bench = async (mt, mp, fault, render, name, dly = 0, wlo = 0, whi = 15, wrap = 0, hole = 16, badb = 0, lockdrop = 16, atrcd = mt, atrp = mp, faddr = '0x123') => {
  const r = await run(OUT + 'b/Vsd_sim_top', [mt, mp, fault ? 1 : 0, fault ? '0x123' : 0, fault ? '0x100' : 0, render ? 1 : 0, OUT + name + '.ppm', dly, wlo, whi, wrap, hole, badb, lockdrop, atrcd, atrp, fault ? faddr : 0]);
  const v = {}; for (const l of r.out.split('\n')) { const m = /^(\w+)=(.*)$/.exec(l); if (m) v[m[1]] = /^0x/.test(m[2]) ? parseInt(m[2], 16) : /^-?\d+$/.test(m[2]) ? Number(m[2]) : m[2]; }
  return v;
};
// the table the model should produce: swa bit s = (rcd - 1) + 3 (rp - 1) passes when rcd >= the chip's tRCD and rp >= its tRP
const expA = (mt, mp) => { let x = 0; for (let rcd = 1; rcd <= 3; rcd++) for (let rp = 1; rp <= 3; rp++) if (rcd >= mt && rp >= mp) x |= 1 << ((rcd - 1) + 3 * (rp - 1)); return x; };
// sweep B (at the phase sweep C chose): the model holds each word one clock, so one capture point passes at each CAS latency: bit c of CL2 and bit 3 + c of CL3, c = the chip's extra delay
const expB = (dly) => (1 << dly) | (8 << dly);
// sweep C (48 bits, three rows of 16, capture point 0 first): the phases the model's window holds, in row `row`; a plain number sum because JS bit operations are 32-bit
const expC = (lo, hi, row = 0, skip = -1) => { let x = 0; for (let p = lo; p <= hi; p++) if (p !== skip) x += 2 ** (16 * row + p); return x; };
const expCw = (lo, hi) => { let x = 0; for (let p = lo; p < 16; p++) x += 2 ** p; for (let p = 0; p <= hi; p++) x += 2 ** p; return x; };       // a window that wraps: lo to 15 and 0 to hi
// Hand derivation: the old values (capture point 1) were 6 / 9 / 12 and 13 / 16 / 19; the model now has the data one clock earlier, the capture point is 0 (one clock
// less everywhere), and a miss now goes through S_PRE0 (one clock more, review finding 7): 5 / 8 / 12 and 12 / 15 / 19.
const LAT = { hit: 5, empty: 8, miss: 12, bhit: 12, bempty: 15, bmiss: 19 };
const GOLDEN = JSON.parse(readFileSync(S + 'sd-golden.json', 'utf8'));
const same = (what, got, want) => { if (got !== want) fail(what + ': got ' + got + ', wanted ' + want); };
const hex = (n) => '0x' + n.toString(16);

const [good, stuck, slowrcd, slowrp, fast, late1, late2, win, edge, nowin, wrapw, holesw, disag, lockd, aged, ctrl] = await Promise.all([bench(3, 3, false, true, 'good'), bench(3, 3, true, true, 'stuck'), bench(3, 2, false, false, 'rcd3'), bench(2, 4, false, false, 'rp4'), bench(1, 1, false, false, 'fast'),
  bench(2, 2, false, false, 'late1', 1), bench(2, 2, false, false, 'late2', 2), bench(2, 2, false, false, 'win', 0, 5, 11), bench(2, 2, false, false, 'edge', 0, 0, 3), bench(2, 2, false, false, 'nowin', 0, 15, 0), bench(2, 2, false, false, 'wrap', 0, 13, 2, 1), bench(2, 2, false, false, 'holes', 0, 4, 12, 0, 8), bench(2, 2, false, false, 'disagree', 0, 0, 15, 0, 16, 1), bench(2, 2, false, false, 'lock', 0, 0, 15, 0, 16, 0, 3),
  bench(1, 1, false, false, 'aged', 0, 0, 15, 0, 16, 0, 16, 3, 3), bench(3, 3, true, false, 'control', 0, 0, 15, 0, 16, 0, 16, 3, 3, '0x20100')]);

for (const [name, v] of Object.entries({ good, stuck, slowrcd, slowrp, fast, late1, late2, win, edge, nowin, wrapw, holesw, disag, lockd, aged, control: ctrl })) {
  if (v.finished !== 1) { fail(name + ': the tester did not finish'); continue; }
  console.log(name + ': pass=' + v.pass + ' clocks=' + v.done_at + ' errors=' + v.err_data + ' swa=' + hex(v.swa) + ' swh=' + hex(v.swh) + ' controlErr=' + v.hold_err + ' swb=' + hex(v.swb) + ' swc=' + hex(v.swc) + ' holes=' + v.holes + ' disagree=' + v.disagree + ' lockLost=' + v.lock_lost + ' capC=' + v.cap_c + ' cap=' + v.cap_sel + ' phase=' + v.psda + ' window=' + v.win_len + ' hit/empty/miss=' + v.lat_hit + '/' + v.lat_empty + '/' + v.lat_miss +
    ' burst=' + v.bl_hit + '/' + v.bl_empty + '/' + v.bl_miss + ' refresh=' + v.refs + ' violations(model)=' + v.viol_total + (name === 'good' || name === 'stuck' ? ' hash=' + v.frame_hash : ''));
  if (!v.rendered_lines) same(name + ': refreshes counted by the tester against the model (which also sees the 2 of the start-up)', v.nref, v.refs + 2);
}
// a good chip
same('good: verdict', good.pass, 1); same('good: data errors', good.err_data, 0); same('good: burst errors', good.err_burst, 0); same('good: swa', good.swa, expA(3, 3)); same('good: swh', good.swh, expA(3, 3)); same('good: CONTROL ERR', good.hold_err, 0); same('good: swb', good.swb, expB(0)); same('good: swc (the capture points 1 and 2 read word 1 and word 2 and fail: F-18)', good.swc, 0xFFFF); same('good: HOLES', good.holes, 0); same('good: sweeps agree', good.disagree, 0); same('good: LOCK LOST', good.lock_lost, 0);
same('F-18: patterns checked in the bench', good.pattern_checked > 0 ? 1 : 0, 1); same('F-18: word 0 of a burst equals word 1..7, the word before it on the bus or 0 (' + good.pattern_checked + ' bursts x both orders checked)', good.pattern_bad, 0); same('good: sweep C at capture point', good.cap_c, 0); same('good: capture point used', good.cap_sel, 0); same('good: phase used (middle of the 16 passing steps)', good.psda, 7); same('good: window', good.win_len, 16);
// the tester's own clocks at its own settings (hand derivation in the figures file); they say nothing about the chip and are not in the verdict
same('good: hit', good.lat_hit, LAT.hit); same('good: empty', good.lat_empty, LAT.empty); same('good: miss', good.lat_miss, LAT.miss);
same('good: burst hit', good.bl_hit, LAT.bhit); same('good: burst empty', good.bl_empty, LAT.bempty); same('good: burst miss', good.bl_miss, LAT.bmiss);
same('good: violations before sweep A (sweeps B and C and the data test break no rule)', good.viol_A, 0); if (!(good.viol_B > good.viol_A)) fail('good: sweep A should have provoked violations in the model');
same('good: violations after sweep A', good.viol_C, good.viol_B); same('good: violations before sweep H (the latency and burst jobs and the restart break no rule)', good.viol_H, good.viol_C);
if (!(good.viol_D > good.viol_H)) fail('good: sweep H should have provoked violations in the model');
for (const [name, v] of Object.entries({ good, fast })) if (v.viol_mask & 0x100) fail(name + ': the model saw a refresh gap over 1,757 clocks (violation bit 8): a quiet window of sweep H is too long for the simulation');
same('good: model start-up complete', good.inited, 1); console.log('good: the longest gap between two refreshes (after the start-up ones, before sweep H) is ' + good.max_gap_pre + ' clocks (' + (good.max_gap_pre * 8.889 / 1000).toFixed(2) + ' us at 112.5 MHz); samples measured as another kind (a refresh in between) ' + good.kind_err);
for (const [name, v] of Object.entries({ good, stuck, slowrcd, fast, late1, win })) if (!(v.max_gap_pre < 877)) fail(name + ': longest refresh gap before sweep H ' + v.max_gap_pre + ' clocks is over 7.8 us (877 clocks)');
if (good.rendered_lines !== 480) fail('good: picture not captured');
// one stuck bit
same('stuck: verdict', stuck.pass, 0); same('stuck: errors (one word, read twice)', stuck.err_data, 2); same('stuck: first bad address', stuck.bad_addr, 0x123); same('stuck: bits that differ', stuck.bad_xor, 0x100);
// good chips that deliver the data later, or only in part of the clock phases: PASS, the sweeps find where
same('data one clock later: verdict (must not FAIL on a good chip)', late1.pass, 1); same('data one clock later: swb', late1.swb, expB(1)); same('data one clock later: sweep C found its window at capture point', late1.cap_c, 1); same('data one clock later: swc (all of row capture point 1)', late1.swc, expC(0, 15, 1)); same('data one clock later: capture point used', late1.cap_sel, 1); same('data one clock later: errors', late1.err_data, 0);
same('data two clocks later: verdict', late2.pass, 1); same('data two clocks later: swb', late2.swb, expB(2)); same('data two clocks later: sweep C found its window at capture point', late2.cap_c, 2); same('data two clocks later: capture point used', late2.cap_sel, 2); same('data two clocks later: errors', late2.err_data, 0);
same('phase window 5-11: verdict', win.pass, 1); same('phase window 5-11: swc', win.swc, expC(5, 11)); same('phase window 5-11: window', win.win_len, 7); same('phase window 5-11: phase used', win.psda, 8); same('phase window 5-11: errors', win.err_data, 0);
same('phase window 0-3: verdict', edge.pass, 1); same('phase window 0-3: swc', edge.swc, expC(0, 3)); same('phase window 0-3: phase used', edge.psda, 1);
same('phase window 13-2 (wraps round 15 to 0): verdict', wrapw.pass, 1); same('wrapping window: swc', wrapw.swc, expCw(13, 2)); same('wrapping window: length', wrapw.win_len, 6); same('wrapping window: phase used (13 + 2) mod 16', wrapw.psda, 15); same('wrapping window: no HOLES', wrapw.holes, 0);
same('window 4-12 with a hole at 8: verdict (HOLES are shown, not a fail)', holesw.pass, 1); same('window with a hole: swc', holesw.swc, expC(4, 12, 0, 8)); same('window with a hole: HOLES marked on row 0', holesw.holes, 1); same('window with a hole: longest run (4-7, the first of two equal)', holesw.win_len, 4); same('window with a hole: phase used', holesw.psda, 5);
same('sweep B fails where sweep C passed: verdict FAIL', disag.pass, 0); same('sweep B fails where sweep C passed: the sweeps disagree', disag.disagree, 1); same('sweep B fails where sweep C passed: sweep C row', disag.swc, 0xFFFF);
same('LOCK low after the change to phase 3: counted once for each of the three rows', lockd.lock_lost, 3); same('LOCK low: verdict unchanged (not part of it)', lockd.pass, 1);
same('no working phase: verdict', nowin.pass, 0); same('no working phase: swc', nowin.swc, 0); same('no working phase: window', nowin.win_len, 0); if (!(nowin.err_data > 0)) fail('no working phase: data errors not found');
// chips with other timings: the sweeps follow the model
// sweep H follows the model in every run with a working phase (the nowin run reads nothing right)
for (const [name, v, mt, mp] of [['good', good, 3, 3], ['stuck', stuck, 3, 3], ['slow tRCD', slowrcd, 3, 2], ['slow tRP', slowrp, 2, 4], ['fast', fast, 1, 1], ['data one clock later', late1, 2, 2], ['data two clocks later', late2, 2, 2], ['phase window 5-11', win, 2, 2],
  ['phase window 0-3', edge, 2, 2], ['wrapping window', wrapw, 2, 2], ['window with a hole', holesw, 2, 2], ['sweeps disagree', disag, 2, 2], ['LOCK low', lockd, 2, 2], ['control', ctrl, 3, 3]]) same(name + ': swh follows the model', v.swh, expA(mt, mp));
same('fast chip: swh', fast.swh, 0x1FF); same('fast chip: no violation in sweep H', fast.viol_D, fast.viol_H);
// the aged chip: quick on fresh rows (sweep A), slow on old ones (sweep H): the case sweep H exists for
same('aged: swa (fresh rows: all nine cells)', aged.swa, 0x1FF); same('aged: swh (held rows: the nominal cell only)', aged.swh, 0x100); same('aged: verdict (the nominal cell passes)', aged.pass, 1); same('aged: CONTROL ERR', aged.hold_err, 0);
if (!(aged.viol_mask & 0x400)) fail('aged: violation bit 10 (aged tRP) not seen'); if (!(aged.viol_mask & 0x800)) fail('aged: violation bit 11 (aged tRCD) not seen');
if (aged.viol_mask & 0x6) fail('aged: bits 1 or 2 seen (the fresh timings were broken: ' + hex(aged.viol_mask) + ')'); same('aged: no violation before sweep H', aged.viol_H, 0);
// one bad word in a control row (bank 0, row 513, column 0: word 0x20100): data lost at nominal timing after the hold
same('control: CONTROL ERR, one for each of the nine cells', ctrl.hold_err, 9); same('control: verdict', ctrl.pass, 0); same('control: data errors (the fault is outside the data test)', ctrl.err_data, 0); same('control: the test rows are fine', ctrl.swh, expA(3, 3));
same('slow tRCD: swa', slowrcd.swa, expA(3, 2)); same('slow tRCD: verdict (nominal still enough)', slowrcd.pass, 1);
same('fast chip: swa', fast.swa, expA(1, 1)); same('fast chip: model violations', fast.viol_total, 0); same('fast chip: verdict', fast.pass, 1);
same('slow tRP (4 > nominal 3): verdict', slowrp.pass, 0); if (!(slowrp.err_data > 0)) fail('slow tRP: data errors not found'); if (!(slowrp.viol_A > 0)) fail('slow tRP: the model should have seen violations from the start');
// the serial report (ts_uart_tx.v): decoded from the pin by the bench, compared there with the result bus and the 27 screen lines; two reports in a run, none before done
for (const [name, v] of Object.entries({ good, stuck, slowrcd, slowrp, fast, late1, late2, win, edge, nowin, wrapw, holesw, disag, lockd, aged, control: ctrl })) {
  if (v.finished !== 1) continue;
  if (v.uart_msgs < 2) fail(name + ': serial reports seen ' + v.uart_msgs + ', wanted 2'); same(name + ': serial report differs from the result bus or the screen lines (or a framing error)', v.uart_bad, 0);
  same(name + ': serial bytes before done', v.uart_early, 0); same(name + ': serial report length (89 + 27 x 33 + 1)', v.uart_len, 981);
}
console.log('serial report of the good run (hex of the result bus): ' + good.uart_hex);
same('good: the first two hex digits (5 pad bits, done 1, pass 1, ph bit 5 = 1 as PH_END is 32)', String(good.uart_hex).slice(0, 2), '07');
// the pictures were looked at once
for (const [name, v] of [['good', good], ['stuck', stuck]]) {
  if (GOLDEN[name] && v.frame_hash !== GOLDEN[name]) fail(name + ': picture hash ' + v.frame_hash + ' is not the one looked at (' + GOLDEN[name] + ')');
  if (!GOLDEN[name]) console.log('  (no golden hash yet for ' + name + ': ' + v.frame_hash + ')');
}
console.log(failed ? failed + ' failures' : 'all passed');
process.exit(failed ? 1 : 0);
