// F1b part 2: the SDRAM tester in Verilator against an SDRAM model. Exit 77 when Verilator is not found.
// Scenarios: a good chip (what the screen must say; the picture was looked at), a chip with one stuck bit (must be found, by address
// and bits), a slower and a faster chip than the tester's nominal timings (the sweeps must follow the model), a chip too slow for the
// nominal timings (must fail). The model's own timing checks count violations: none outside the sweeps, in a good run.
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
const rtl = ['sd_core.v', 'sd_engine.v', 'sd_lines.v', 'sd_video.v', 'ts_screen.v', 'ts_tmds.v', 'ts_timing.v', 'ts_text.v', 'ts_writer.v', 'ts_font.v'].map((f) => R + f);

// every line of the report is exactly 32 characters: Verilator's width check on the 256-bit wires says so
const lint = await run(tool('verilator'), ['--lint-only', '-Wall', '-Wno-fatal', '--top-module', 'sd_lines', '-I' + R, R + 'sd_lines.v']);
const wide = lint.out.split('\n').filter((l) => /^%Warning-WIDTH/.test(l) && /sd_lines\.v/.test(l) && /(expects|generates) 256 bits/.test(l));
if (wide.length) fail('a report line is not 32 characters:\n' + wide.join('\n'));

const t0 = Date.now();
const b = await run(tool('verilator'), ['--cc', '--exe', '--build', '-j', '2', '-Mdir', OUT + 'b', '--top-module', 'sd_sim_top', '-Wno-fatal', '-Wno-WIDTH', '-Wno-PROCASSINIT',
  '-Wno-DECLFILENAME', '-Wno-UNUSEDSIGNAL', '-Wno-BLKSEQ', '-CFLAGS', '-O2', '-I' + R, S + 'sd_sim_top.v', S + 'sd_model.v', ...rtl, S + 'sd_bench.cpp']);
if (b.code !== 0) { console.log(b.out.split('\n').slice(-20).join('\n')); fail('verilator build'); process.exit(1); }
console.log('built in ' + Math.round((Date.now() - t0) / 1000) + ' s');

const bench = async (mt, mp, fault, render, name) => {
  const r = await run(OUT + 'b/Vsd_sim_top', [mt, mp, fault ? 1 : 0, fault ? '0x123' : 0, fault ? '0x100' : 0, render ? 1 : 0, OUT + name + '.ppm']);
  const v = {}; for (const l of r.out.split('\n')) { const m = /^(\w+)=(.*)$/.exec(l); if (m) v[m[1]] = /^0x/.test(m[2]) ? parseInt(m[2], 16) : /^-?\d+$/.test(m[2]) ? Number(m[2]) : m[2]; }
  return v;
};
// the table the model should produce: swa bit s = (rcd - 1) + 3 (rp - 1) passes when rcd >= the chip's tRCD and rp >= its tRP
const expA = (mt, mp) => { let x = 0; for (let rcd = 1; rcd <= 3; rcd++) for (let rp = 1; rp <= 3; rp++) if (rcd >= mt && rp >= mp) x |= 1 << ((rcd - 1) + 3 * (rp - 1)); return x; };
const EXPB = 0x12;      // only capture point 1 (the nominal one) sees the one clock the model holds the data, at both CAS latencies
const GOLDEN = JSON.parse(readFileSync(S + 'sd-golden.json', 'utf8'));
const same = (what, got, want) => { if (got !== want) fail(what + ': got ' + got + ', wanted ' + want); };
const hex = (n) => '0x' + n.toString(16);

const [good, stuck, slowrcd, slowrp, fast] = await Promise.all([bench(2, 2, false, true, 'good'), bench(2, 2, true, true, 'stuck'), bench(3, 2, false, false, 'rcd3'), bench(2, 4, false, false, 'rp4'), bench(1, 1, false, false, 'fast')]);

for (const [name, v] of Object.entries({ good, stuck, slowrcd, slowrp, fast })) {
  if (v.finished !== 1) { fail(name + ': the tester did not finish'); continue; }
  console.log(name + ': pass=' + v.pass + ' clocks=' + v.done_at + ' errors=' + v.err_data + ' swa=' + hex(v.swa) + ' swb=' + hex(v.swb) + ' hit/empty/miss=' + v.lat_hit + '/' + v.lat_empty + '/' + v.lat_miss +
    ' burst=' + v.bl_hit + '/' + v.bl_empty + '/' + v.bl_miss + ' refresh=' + v.refs + ' violations(model)=' + v.viol_total + (name === 'good' || name === 'stuck' ? ' hash=' + v.frame_hash : ''));
  if (!v.rendered_lines) same(name + ': refreshes counted by the tester against the model (which also sees the 2 of the start-up)', v.nref, v.refs + 2);
}
// a good chip
same('good: verdict', good.pass, 1); same('good: data errors', good.err_data, 0); same('good: burst errors', good.err_burst, 0); same('good: swa', good.swa, expA(2, 2)); same('good: swb', good.swb, EXPB);
same('good: hit', good.lat_hit, 6); same('good: empty', good.lat_empty, 9); same('good: miss', good.lat_miss, 12);
same('good: burst hit', good.bl_hit, 13); same('good: burst empty', good.bl_empty, 16); same('good: burst miss', good.bl_miss, 19);
same('good: violations before the sweeps', good.viol_A, 0); if (!(good.viol_B > good.viol_A)) fail('good: the sweeps should have provoked violations in the model');
same('good: violations after sweep A (CL and capture sweeps break no timing rule)', good.viol_C, good.viol_B); same('good: violations after the sweeps', good.viol_D, good.viol_C);
same('good: model start-up complete', good.inited, 1); const every = good.done_at / good.refs; console.log('good: a refresh every ' + every.toFixed(0) + ' clocks on average (' + (every * 8.889 / 1000).toFixed(2) + ' us at 112.5 MHz); samples measured as another kind (a refresh in between) ' + good.kind_err);
if (!(every < 877)) fail('good: refresh interval ' + every.toFixed(0) + ' clocks is over 7.8 us');
if (good.rendered_lines !== 480) fail('good: picture not captured');
// one stuck bit
same('stuck: verdict', stuck.pass, 0); same('stuck: errors (one word, read twice)', stuck.err_data, 2); same('stuck: first bad address', stuck.bad_addr, 0x123); same('stuck: bits that differ', stuck.bad_xor, 0x100);
// chips with other timings: the sweeps follow the model
same('slow tRCD: swa', slowrcd.swa, expA(3, 2)); same('slow tRCD: verdict (nominal still enough)', slowrcd.pass, 1);
same('fast chip: swa', fast.swa, expA(1, 1)); same('fast chip: model violations', fast.viol_total, 0); same('fast chip: verdict', fast.pass, 1);
same('slow tRP (4 > nominal 3): verdict', slowrp.pass, 0); if (!(slowrp.err_data > 0)) fail('slow tRP: data errors not found'); if (!(slowrp.viol_A > 0)) fail('slow tRP: the model should have seen violations from the start');
// the pictures were looked at once
for (const [name, v] of [['good', good], ['stuck', stuck]]) {
  if (GOLDEN[name] && v.frame_hash !== GOLDEN[name]) fail(name + ': picture hash ' + v.frame_hash + ' is not the one looked at (' + GOLDEN[name] + ')');
  if (!GOLDEN[name]) console.log('  (no golden hash yet for ' + name + ': ' + v.frame_hash + ')');
}
console.log(failed ? failed + ' failures' : 'all passed');
process.exit(failed ? 1 : 0);
