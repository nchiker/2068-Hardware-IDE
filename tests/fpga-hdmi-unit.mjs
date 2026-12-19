// F6 part 1: ts_hdmi alone (fpga/F6_BRIEF.md). Called by tests/fpga-hdmi.mjs unit. Verilator bench fpga/sim/hdmi/hdmi_bench.cpp writes every word of the three channels; the decode and the expected
// stream are fpga/hdmi-ref.mjs's (it reads nothing of the RTL). Machine raster 3 frames, modes 2 and 3 one frame each: every word equals expectedLine (first difference printed), the checks of
// checkDecoded, the totals, video words equal plain ts_tmds. Planted (each passes only because the failure is found): one ACR bit flipped in frame 2 (-DPLANT_ACR), one strobe dropped.
"use strict";
import { spawn } from 'node:child_process';
import { readFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { have, tool, env } from '../fpga/tools.mjs';
import * as H from '../fpga/hdmi-ref.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
if (!have('verilator')) { console.log('NOT RUN: Verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
let failed = 0; const fail = (m) => { failed++; console.log('FAIL: ' + m); }; const ok = (m) => console.log('ok: ' + m);
const t0 = Date.now(), OUT = ROOT + 'out/fpga/hdmi/'; mkdirSync(OUT, { recursive: true });
const run = (cmd, args) => new Promise((done) => { const c = spawn(cmd, args, { env: env(), cwd: ROOT }); let out = ''; c.stdout.on('data', (d) => out += d); c.stderr.on('data', (d) => out += d); c.on('close', (code) => done({ code, out })); });
const CFG = {
  machine: { r: H.MACHINE_RASTER, frames: 3, vic: 0, cts: 31360 },
  mode2: { r: { HA: 640, HF: 16, HS: 96, HB: 48, VA: 480, VF: 10, VS: 2, VB: 33 }, frames: 1, vic: 1, cts: 28000 },
  mode3: { r: { HA: 720, HF: 16, HS: 62, HB: 60, VA: 480, VF: 9, VS: 6, VB: 30 }, frames: 1, vic: 2, cts: 30000 },
};
const dims = (r) => ({ HT: r.HA + r.HF + r.HS + r.HB, VT: r.VA + r.VF + r.VS + r.VB });
const build = (name, cfg, extra = []) => { const { HT, VT } = dims(cfg.r), d = OUT + name;
  return run(tool('verilator'), ['--cc', '--exe', '--build', '-j', '2', '-Mdir', d, '--top-module', 'hdmi_top', '-Wno-fatal', '-Wno-WIDTH', '-Wno-PROCASSINIT', '-Wno-DECLFILENAME', '-Wno-UNUSEDSIGNAL', '-CFLAGS', '-O2',
    '-GHA=' + cfg.r.HA, '-GHT=' + HT, '-GVA=' + cfg.r.VA, '-GVT=' + VT, '-GVIC=' + cfg.vic, '-GCTS=' + cfg.cts, ...extra,
    ROOT + 'fpga/rtl/ts_hdmi.v', ROOT + 'fpga/rtl/ts_tmds.v', ROOT + 'fpga/sim/hdmi/hdmi_top.v', ROOT + 'fpga/sim/hdmi/hdmi_bench.cpp']); };
const jobs = [['machine', CFG.machine, []], ['mode2', CFG.mode2, []], ['mode3', CFG.mode3, []], ['plant', CFG.machine, ['-DPLANT_ACR']]];
const built = await Promise.all(jobs.map((j) => build(...j)));
built.forEach((b, i) => { if (b.code !== 0) fail('verilator build ' + jobs[i][0] + ':\n' + b.out.split('\n').slice(-15).join('\n')); });
if (failed) { console.log('FAILED: ' + failed); process.exit(1); }
console.log('built in ' + Math.round((Date.now() - t0) / 1000) + ' s');

async function simulate(name, bin, cfg, drop = -1) {
  const r = cfg.r, pre = OUT + name + '_run';
  const res = await run(OUT + bin + '/Vhdmi_top', [r.HA, r.HF, r.HS, r.HB, r.VA, r.VF, r.VS, r.VB, cfg.frames, pre, drop].map(String));
  if (res.code !== 0) throw new Error('bench ' + name + ': ' + res.out);
  const buf = readFileSync(pre + '.bin'), u = new Uint16Array(buf.buffer, buf.byteOffset, buf.length / 2), n = u.length / 6;
  const w = [new Uint16Array(n), new Uint16Array(n), new Uint16Array(n)], pl = [new Uint16Array(n), new Uint16Array(n), new Uint16Array(n)];
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { w[c][i] = u[6 * i + c]; pl[c][i] = u[6 * i + 3 + c]; }
  const strobes = readFileSync(pre + '.strobes', 'utf8').trim().split('\n').map((l) => { const [f, vc, hc, lv, rv] = l.split(' ').map(Number); return { f, vc, hc, l: lv, r: rv }; });
  const [n_smp, n_acr, n_ur, n_ov] = readFileSync(pre + '.totals', 'utf8').trim().split(' ').map(Number);
  return { w, pl, strobes, totals: { n_smp, n_acr, n_ur, n_ov } };
}
// every word against expectedLine; returns the first difference text or null
function firstDiff(P, stream, w) {
  for (const ln of stream.lines) { const e = H.expectedLine(P, ln.vc, ln.slots);
    for (let hc = 0; hc < P.HT; hc++) for (let c = 0; c < 3; c++) if (w[c][ln.L * P.HT + hc] !== e[c][hc]) return 'line ' + ln.L + ' (frame ' + ln.f + ' vc ' + ln.vc + ') hc ' + hc + ' channel ' + c + ': expected ' + e[c][hc].toString(2).padStart(10, '0') + ', got ' + w[c][ln.L * P.HT + hc].toString(2).padStart(10, '0'); }
  return null;
}
const sampleOf = (n) => ({ l: n & 0xFFFF, r: (0x8000 ^ n) & 0xFFFF });
for (const name of ['machine', 'mode2', 'mode3']) {
  const cfg = CFG[name], P = H.rasterOf(cfg.r), s = await simulate(name, name, cfg);
  const stream = H.makeStream(P, s.strobes, cfg.frames, { vic: cfg.vic, CTS: cfg.cts });
  const d = firstDiff(P, stream, s.w); if (d) fail(name + ': ' + d); else ok(name + ': every word of ' + cfg.frames + ' frame(s) equals expectedLine');
  const dec = H.decode(s.w, { start: 'video' });
  const chk = H.checkDecoded(P, dec, { vic: cfg.vic, N: 6272, CTS: cfg.cts, nFrames: cfg.frames, ecpAny: name === 'mode3', expect: s.strobes.map((_, n) => sampleOf(n)) });
  if (chk.errors.length) fail(name + ' decode: ' + chk.errors.slice(0, 3).join(' | ')); else ok(name + ': decode checks pass (' + dec.packets.length + ' packets, ' + chk.samples.length + ' samples in order, UR/OV below)');
  const t = stream.totals, g = s.totals;
  if (g.n_smp !== t.n_smp || g.n_acr !== t.n_acr || g.n_ur !== 0 || g.n_ov !== 0 || t.n_ur || t.n_ov) fail(name + ' totals: got ' + JSON.stringify(g) + ', reference ' + JSON.stringify(t)); else ok(name + ': totals ' + JSON.stringify(g));
  let bad = 0; for (let i = 0; i < dec.kind.length; i++) if (dec.kind[i] === 2) for (let c = 0; c < 3; c++) if (s.w[c][i] !== s.pl[c][i]) bad++;
  if (bad) fail(name + ': ' + bad + ' video words differ from plain ts_tmds'); else ok(name + ': video words equal plain ts_tmds');
}
// planted 1: one ACR bit flipped in frame 2
{
  const cfg = CFG.machine, P = H.rasterOf(cfg.r), s = await simulate('plant', 'plant', cfg), stream = H.makeStream(P, s.strobes, cfg.frames, { vic: 0 });
  const d = firstDiff(P, stream, s.w), dec = H.decode(s.w, { start: 'video' }), badp = dec.packets.filter((p) => p.synd.some((x) => x));
  const line = 2 * P.VT + 2;   // the first ACR line of frame 2 (line 1050 = 30 x 35)
  if (d && /^line 1050 /.test(d) && badp.length === 1 && Math.floor(badp[0].start / P.HT) === line && badp[0].synd[0] !== 0 && badp[0].synd.slice(1).every((x) => !x)) ok('planted: the ACR bit flipped in frame 2 is found at line 1050, block 0 only, first word difference "' + d.slice(0, 40) + '..." (the unit expects it)');
  else fail('planted ACR flip not found as expected: ' + d + ' / ' + badp.length + ' bad packets');
}
// planted 2: one strobe dropped (number 100): the reference fed the strobe list still agrees, the sample-order check finds the gap
{
  const cfg = CFG.machine, P = H.rasterOf(cfg.r), s = await simulate('drop', 'machine', cfg, 100), stream = H.makeStream(P, s.strobes, cfg.frames, { vic: 0 });
  const dec = H.decode(s.w, { start: 'video' }), chk = H.checkDecoded(P, dec, { vic: 0, N: 6272, CTS: 31360, nFrames: cfg.frames, expect: Array.from({ length: s.strobes.length + 1 }, (_, n) => sampleOf(n)) });
  if (!firstDiff(P, stream, s.w) && chk.errors.some((m) => /sample 100 /.test(m))) ok('planted: a dropped strobe is found at sample 100 by the order check (the unit expects it)'); else fail('planted dropped strobe not found: ' + chk.errors.slice(0, 2));
}
console.log((failed ? 'FAILED: ' + failed : 'PASSED') + ' (' + ((Date.now() - t0) / 1000).toFixed(1) + ' s)');
process.exit(failed ? 1 : 0);
