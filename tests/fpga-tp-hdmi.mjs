// F6 part 3: the test pattern with a tone through the HDMI audio path (fpga/F6_BRIEF.md part 3). Called by tests/fpga-hdmi.mjs tp. A Verilator bench (fpga/sim/hdmi/tp_hdmi_bench.cpp) of tp_core at HDMI = 1,
// SEG = 440 (one whole tone sequence is 1,320 samples), modes 2, 3 and 5, 4 frames each, writes every word of the three channels; the decode and the checks are fpga/hdmi-ref.mjs's, the tone sequence is
// computed here from the brief's rule (a second route, not the RTL's counters). Checked per mode: the decode has no error; from the second frame on (whole frames) every check of checkDecoded passes with the
// mode's VIC and CTS (N 6272); the decoded samples are the tone sequence, none lost or repeated, from the sample number the slice starts at; the strobe count is exactly floor(clocks x NUM / DEN) and exact at a
// whole number of DEN periods; the decoded sample rate is the pixel clock's x NUM / DEN within 0.5%; UR 0, OV 0; the picture of the second frame hashes to the golden of fpga/sim/tp-golden.json (key h2, h3, h5; looked at once).
// Planted: mode 2 built with NUM 8 (-DTONE_NUM_PLANT) must fail the strobe count and the sample rate (the unit passes only because it expects them to fail).
"use strict";
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { have, tool, env } from '../fpga/tools.mjs';
import { MODES, derive } from '../fpga/modes.mjs';
import * as H from '../fpga/hdmi-ref.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
if (!have('verilator')) { console.log('NOT RUN: Verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
let failed = 0; const fail = (m) => { failed++; console.log('FAIL: ' + m); }; const ok = (m) => console.log('ok: ' + m);
const t0 = Date.now(), OUT = ROOT + 'out/fpga/tphdmi/'; mkdirSync(OUT, { recursive: true });
const SEG = 440, FRAMES = 4;
const run = (cmd, args) => new Promise((done) => { const c = spawn(cmd, args, { env: env(), cwd: ROOT }); let out = ''; c.stdout.on('data', (d) => out += d); c.stderr.on('data', (d) => out += d); c.on('close', (code) => done({ code, out })); });
const RTL = ['tp_core.v', 'ts_screen.v', 'ts_tmds.v', 'ts_timing.v', 'ts_text.v', 'ts_writer.v', 'ts_font.v', 'tp_clk.v', 'ts_meas.v', 'ts_hdmi.v', 'ts_tone.v'].map((f) => ROOT + 'fpga/rtl/' + f);
const build = (name, mode, extra = []) => run(tool('verilator'), ['--cc', '--exe', '--build', '-j', '2', '-Mdir', OUT + name, '--top-module', 'tp_core', '-Wno-fatal', '-Wno-WIDTH', '-Wno-PROCASSINIT', '-Wno-DECLFILENAME', '-Wno-UNUSEDSIGNAL',
  '-CFLAGS', '-O2', '-I' + ROOT + 'fpga/rtl', '-GMODE=' + mode, '-GHDMI=1', '-GTONE_SEG=' + SEG, ...extra, ...RTL, ROOT + 'fpga/sim/hdmi/tp_hdmi_bench.cpp']);
const jobs = [['m2', 2, []], ['m3', 3, []], ['m5', 5, []], ['plant', 2, ['-DTONE_NUM_PLANT']]];
const built = await Promise.all(jobs.map((j) => build(...j)));
built.forEach((b, i) => { if (b.code !== 0) fail('verilator build ' + jobs[i][0] + ':\n' + b.out.split('\n').slice(-15).join('\n')); });
if (failed) { console.log('FAILED: ' + failed); process.exit(1); }
console.log('built in ' + Math.round((Date.now() - t0) / 1000) + ' s');

// the tone of the brief, part 3: SEG samples of a square wave of period 100 on the left (+8192 first), SEG/2 silent, SEG of period 50 on the right, SEG/2 silent
const sq = (k, period) => ((k % period) < period / 2 ? 8192 : -8192) & 0xFFFF;
function tone(n) {
  const m = n % (3 * SEG);
  if (m < SEG) return { l: sq(m, 100), r: 0 };
  if (m < 1.5 * SEG) return { l: 0, r: 0 };
  if (m < 2.5 * SEG) return { l: 0, r: sq(m - 1.5 * SEG, 50) };
  return { l: 0, r: 0 };
}
const GOLDEN_FILE = ROOT + 'fpga/sim/tp-golden.json', GOLDEN = JSON.parse(readFileSync(GOLDEN_FILE, 'utf8'));
const fnv = (px) => { let h = 1469598103934665603n; for (const p of px) { h ^= BigInt(p); h = (h * 1099511628211n) & 0xFFFFFFFFFFFFFFFFn; } return h.toString(16).padStart(16, '0'); };

async function simulate(name, mode, o = {}) {
  const m = MODES[mode], d = derive(m), HT = d.ht, VT = d.vt, h = m.hdmi, pre = OUT + name + '_run';
  const res = await run(OUT + name + '/Vtp_core', [FRAMES, HT, VT, h.den, pre].map(String));
  if (res.code !== 0) throw new Error('bench ' + name + ': ' + res.out);
  const buf = readFileSync(pre + '.bin'), u = new Uint16Array(buf.buffer, buf.byteOffset, buf.length / 2), n = u.length / 3;
  const w = [0, 1, 2].map((c) => { const a = new Uint16Array(n); for (let i = 0; i < n; i++) a[i] = u[3 * i + c]; return a; });
  const [clocks, tone_n, n_smp, n_acr, n_ur, n_ov] = readFileSync(pre + '.totals', 'utf8').trim().split(' ').map(Number);
  const [cden, nden] = readFileSync(pre + '.den', 'utf8').trim().split(' ').map(Number);
  const P = H.rasterOf({ HA: m.ha, HF: m.hf, HS: m.hs, HB: m.hb, VA: m.va, VF: m.vf, VS: m.vs, VB: m.vb });
  return { m, d, h, HT, VT, P, w, clocks, tone_n, n_smp, n_acr, n_ur, n_ov, cden, nden };
}
// everything that can be checked for one run; returns the list of failures, split into the rate checks and the rest, so the plant can expect the first
function analyse(S, name) {
  const rate = [], rest = [], { m, h, HT, VT, P } = S, FT = HT * VT;
  const want = Math.floor(S.clocks * h.num / h.den);
  if (S.tone_n !== want) rate.push('strobe count ' + S.tone_n + ' after ' + S.clocks + ' clocks, want floor(clocks x ' + h.num + ' / ' + h.den + ') = ' + want);
  if (S.cden % h.den !== 0 || S.nden * h.den !== S.cden * h.num) rate.push('strobes ' + S.nden + ' at clock ' + S.cden + ' (a whole number of ' + h.den + ' clocks): not ' + (S.cden * h.num / h.den));
  const full = H.decode(S.w, { start: 'video' });
  for (const e of full.errors.slice(0, 3)) rest.push('decode: ' + e);
  // the second frame onward: the first video period after a gap of at least 30 lines without video is the first pixel of a whole frame
  const vid = full.periods.filter((p) => p.kind === 'video');
  let P0 = -1; for (let i = 1; i < vid.length; i++) if (vid[i].start - (vid[i - 1].start + vid[i - 1].len) > 30 * HT) { P0 = vid[i].start + 2; break; }
  if (P0 < 0) { rest.push('no frame start found in the decode'); return { rate, rest }; }
  const nF = Math.floor((S.w[0].length - P0 + 4) / FT) , len = nF * FT - 4;
  if (nF < 2) { rest.push('only ' + nF + ' whole frames after the first'); return { rate, rest }; }
  const sl = S.w.map((a) => a.subarray(P0, P0 + len)), dec = H.decode(sl, { start: 'video' });
  let smp0 = 0; for (const p of full.packets) if (p.start < P0 && p.bytes[0] === 2) { const pr = p.bytes[1] & 15; smp0 += (pr & 1) + ((pr >> 1) & 1) + ((pr >> 2) & 1) + ((pr >> 3) & 1); }
  const exp = []; for (let i = 0; i < 4000; i++) exp.push(tone(smp0 + i));
  const acr0 = Math.floor((dec.packets.find((p) => p.bytes[0] === 1)?.start ?? 0) / HT);          // the first ACR line of the slice: the cadence is 35 lines from the reset, a frame is VT lines
  if (acr0 >= 35) rest.push('the first ACR packet of the slice is on line ' + acr0);
  const chk = H.checkDecoded(P, dec, { acr0, vic: h.vic, N: 6272, CTS: h.cts, nFrames: nF, pos0: 0, smp0, ecpAny: m.id === 3, expect: exp, allowShort: true });
  for (const e of chk.errors.slice(0, 4)) rest.push(e);
  if (S.n_ur !== 0 || S.n_ov !== 0) rest.push('UR ' + S.n_ur + ' OV ' + S.n_ov + ', want 0 0');
  // the decoded sample rate
  const total = chk.samples.length, seconds = len / (S.d.pixMHz * 1e6), rt = total / seconds;
  if (Math.abs(rt / 44100 - 1) > 0.005) rate.push('decoded sample rate ' + rt.toFixed(0) + ' a second, want 44,100 within 0.5%');
  // the picture of the first whole frame
  const px = []; for (let y = 0; y < m.va; y++) for (let x = 0; x < m.ha; x++) px.push(dec.rgb[y * HT + x]);
  const bad = px.filter((_, i) => dec.kind[Math.floor(i / m.ha) * HT + (i % m.ha)] !== 2).length;
  if (bad) rest.push(bad + ' picture pixels are not video data');
  return { rate, rest, hash: fnv(px), px, nF, smp0, total, chk, dec, P0, full };
}
function ppm(S, A, file) { const m = S.m, b = Buffer.alloc(m.ha * m.va * 3); A.px.forEach((p, i) => { b[3 * i] = (p >> 16) & 255; b[3 * i + 1] = (p >> 8) & 255; b[3 * i + 2] = p & 255; }); writeFileSync(file, Buffer.concat([Buffer.from('P6\n' + m.ha + ' ' + m.va + '\n255\n'), b])); }
const WRITE_GOLDEN = process.argv.includes('--write-golden');
for (const [name, mode] of [['m2', 2], ['m3', 3], ['m5', 5]]) {
  const S = await simulate(name, mode), A = analyse(S, name);
  for (const e of [...A.rate, ...A.rest]) fail('mode ' + mode + ': ' + e);
  if (!A.px) continue;
  ppm(S, A, OUT + 'mode' + mode + '.ppm');
  const key = 'h' + mode;
  if (WRITE_GOLDEN) GOLDEN[key] = A.hash;
  else if (!GOLDEN[key]) fail('mode ' + mode + ': no golden hash ' + key + ' yet (picture hash ' + A.hash + ')');
  else if (GOLDEN[key] !== A.hash) fail('mode ' + mode + ': picture hash ' + A.hash + ' is not the one looked at (' + GOLDEN[key] + ')');
  if (!A.rate.length && !A.rest.length) ok('mode ' + mode + ' (' + S.m.what + ', VIC ' + S.h.vic + ', CTS ' + S.h.cts + '): ' + A.nF + ' whole frames, ' + A.dec.packets.length + ' packets, ' + A.total + ' samples = the tone from sample ' + A.smp0 + ', strobes ' + S.tone_n + ' in ' + S.clocks + ' clocks (exact), AS rate ' + (A.total / (A.dec.kind.length / (S.d.pixMHz * 1e6))).toFixed(0) + ', UR ' + S.n_ur + ' OV ' + S.n_ov + ', picture ' + A.hash);
}
if (WRITE_GOLDEN) writeFileSync(GOLDEN_FILE, JSON.stringify(GOLDEN, null, 1) + '\n');
// planted: mode 2 with NUM 8
{ const S = await simulate('plant', 2), A = analyse(S, 'plant');
  if (A.rate.length >= 2 && A.rate.some((e) => /strobe count/.test(e)) && A.rate.some((e) => /sample rate/.test(e))) ok('planted: NUM 8 in mode 2 fails the strobe count and the sample rate (' + A.rate[0].slice(0, 70) + '...) (the unit expects it)');
  else fail('planted NUM 8 not found as expected: ' + JSON.stringify(A.rate)); }
console.log(failed ? 'FAILED: ' + failed : 'PASSED (' + ((Date.now() - t0) / 1000).toFixed(1) + ' s)');
process.exit(failed ? 1 : 0);
