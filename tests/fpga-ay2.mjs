// The second AY on the board (fpga/REMAINING_PLAN.md part B1), Verilator: the gateway, the first chip and the sound mix (fpga/sim/board/ay2_top.v) against core/sound.js. Every register of chip 2 written and
// read; chip 1's writes unchanged; a report and NEW with chip 1 sounding and not; a tone on chip 2 alone; both chips loud (clipped, not wrapped); $24 set, and cleared by a report and NEW; new keys held in $20-$23. Two planted faults.
// Exit 77 without the HDL tools. Usage: node tests/fpga-ay2.mjs
"use strict";
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { toolsOk } from '../fpga/sim/t80/lib.mjs';
import { buildBoardBench } from '../fpga/sim/board/build.mjs';
import { jt49Files } from '../fpga/sim/jt49.mjs';
import { periodOf } from '../fpga/sim/ay/measure.mjs';
import { createSound, REPORT_PATH } from '../core/sound.js';
import { STARTUP } from '../core/doors.js';

if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
const ROOT = fileURLToPath(new URL('..', import.meta.url)), RUN = ROOT + 'out/fpga/board/run/'; mkdirSync(RUN, { recursive: true });
let failed = 0; const fail = (m) => { failed++; console.log('FAIL: ' + m); };
const files = [...['ay2_top'].map((f) => 'fpga/sim/board/' + f + '.v'), ...['gateway', 'gw', 'doors', 'dma', 'dma_mv', 'ay2', 'audio'].map((f) => 'fpga/rtl/board/ts_' + f + '.v'), 'fpga/rtl/stock/ts_ay.v', ...jt49Files().files];
const spec = (name, defines = []) => ({ name, top: 'ay2_top', prefix: 'Vay2_top', files, cpp: 'fpga/sim/board/ay2_bench.cpp', defines });
const bench = await buildBoardBench(spec('ay2'));

const hx = (v) => v.toString(16);
const run = (exe, name, lines) => {
  const f = RUN + 'ay2-' + name + '.script'; writeFileSync(f, lines.join('\n') + '\n');
  const r = spawnSync(exe, [f], { encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(name + ': the bench exited ' + r.status + ': ' + r.stderr);
  return r.stdout.trim().split('\n').map((l) => l.split(' '));
};
// the script and, beside it, the same on core/sound.js: every read carries the lab's value
function pair() {
  const bus = { ticks: 0, signals: {} }, sound = createSound(); sound.attach(bus);
  const second = sound.secondChip(); sound.reset();          // fitted before the reset, as core/config.js's machine is
  const lines = [], want = [], names = [];
  const p = {
    lines, want, names,
    w2(r, v) { lines.push('W 27 ' + hx(0x80 + r), 'W 2F ' + hx(v)); second.write(0x80 + r, v, 0); },
    r2(r, why) { lines.push('W 27 ' + hx(0x80 + r), 'R 2F'); want.push(second.read(0x80 + r)); names.push(why + ': chip 2 register ' + r); },
    w1(r, v) { lines.push('W f5 ' + hx(r), 'W f6 ' + hx(v)); sound.portWrite(0xF5, r, 0); sound.portWrite(0xF6, v, 0); },
    d1(v) { lines.push('W f6 ' + hx(v)); sound.portWrite(0xF6, v, 0); },                       // the data port alone: the register chosen before
    r1(r, why) { lines.push('W f5 ' + hx(r), 'R f6'); sound.portWrite(0xF5, r, 0); want.push(sound.portRead(0xF6, 0)); names.push(why + ': chip 1 register ' + r); },
    all(why) { for (let r = 0; r < 16; r++) { p.r1(r, why); p.r2(r, why); } },
    report(f4 = 0) { lines.push('F ' + hx(REPORT_PATH) + ' ' + f4); if (!f4) sound.reportSilence(); },
    neu() { lines.push('F ' + hx(STARTUP) + ' 0'); sound.startupSilence(); },
  };
  return p;
}
let seed = 2068; const rnd = (n) => { seed = (seed * 1103515245 + 12345) >>> 0; return (seed >>> 8) % n; };
const check = (exe, name, p) => {
  const got = run(exe, name, p.lines).filter((l) => l[0] === 'R').map((l) => parseInt(l[1], 16)), bad = [];
  p.want.forEach((w, i) => { if (got[i] !== w) bad.push(p.names[i] + ' reads ' + got[i] + ', the lab ' + w); });
  return bad;
};

function registers() {
  const p = pair();
  p.all('after reset');
  for (const v of [0xFF, 0x00, 0x55, 0xAA]) { for (let r = 0; r < 16; r++) { p.w2(r, v); p.w1(r, v ^ 0x0F); } p.all('pattern ' + v); }
  for (let i = 0; i < 200; i++) { if (rnd(2)) p.w2(rnd(16), rnd(256)); else p.w1(rnd(16), rnd(256)); if (i % 40 === 39) p.all('random ' + i); }
  p.lines.push('W 27 90', 'R 2F', 'W 27 9f', 'R 2F', 'W 27 4', 'R 2F'); p.want.push(0, 0, 0x4C); p.names.push('register $90', 'register $9F', 'register $04');
  return p;
}
function quiet() {
  const p = pair();
  // [name, chip 1's registers 7 to 10]: sounding and not
  const states = [['idle', 0, 0, 0, 0], ['tone', 0x7E, 15, 0, 0], ['noise on C', 0x5F, 0, 0, 9], ['envelope, tone and noise off', 0x3F, 0x10, 0, 0], ['envelope on B and C', 0xFF, 3, 0x1F, 0x10], ['volume but tone and noise off', 0x3F, 15, 15, 15], ['tone on, volume 0', 0x38, 0, 0, 0]];
  for (let i = 0; i < 24; i++) states.push(['random ' + i, rnd(256), rnd(32), rnd(32), rnd(32)]);
  const load = (s) => { for (let r = 0; r < 14; r++) { p.w2(r, rnd(256)); p.w1(r, rnd(256)); } for (const [k, r] of [7, 8, 9, 10].entries()) { p.w1(r, s[k + 1]); p.w2(r, s[k + 1]); } };
  for (const s of states) {
    load(s); p.report(); p.all('report, ' + s[0]);
    load(s); p.report(1); p.all('fetch at $0EC8 without HOME, ' + s[0]);
    load(s); p.w1(2, 0x21); p.neu(); p.d1(0x5A); p.all('NEW, ' + s[0]);                          // the select is not changed: $5A goes to register 2
  }
  // $24 reads 1 once set (bit 0 alone), and 0 after a report and after NEW
  for (const [why, addr, v] of [['a report', hx(REPORT_PATH), 1], ['NEW', hx(STARTUP), 0xFF]]) {
    p.lines.push('W 27 24', 'W 2F ' + hx(v), 'R 2F', 'F ' + addr + ' 0', 'W 27 24', 'R 2F'); p.want.push(1, 0); p.names.push('$24 written ' + v, '$24 after ' + why);
  }
  // the new keys held, $20-$23: four different bytes, then all held ($23 bits 4-7 read 0)
  for (const k of [0x9C35A71, 0xFFFFFFF, 0]) {
    p.lines.push('K ' + hx(k));
    for (let i = 0; i < 4; i++) { p.lines.push('W 27 ' + hx(0x20 + i), 'R 2F'); p.want.push((k >>> (8 * i)) & 255); p.names.push('keys ' + hx(k) + ' held: register $' + hx(0x20 + i)); }
  }
  return p;
}
for (const [name, p] of [['registers', registers()], ['quiet', quiet()]]) {
  const bad = check(bench.exe, name, p);
  if (bad.length) fail(name + ': ' + bad.length + ' of ' + p.want.length + ' reads differ; first: ' + bad.slice(0, 5).join('; '));
  else console.log(name + ': ' + p.want.length + ' reads equal to core/sound.js' + (name === 'quiet' ? ' (report and NEW over 31 states of chip 1, sounding and not; $24 set and cleared; new keys held in $20-$23)' : ' (every register of both chips; $90-$9F read 0)'));
}

// a tone on chip 2 alone: its period is 2 x TP samples, chip 1 stays silent
for (const tp of [1, 60, 700]) {
  const out = run(bench.exe, 'tone', ['RST', 'W 27 87', 'W 2F 3e', 'W 27 80', 'W 2F ' + hx(tp & 255), 'W 27 81', 'W 2F ' + hx(tp >> 8), 'W 27 88', 'W 2F f', 'S ' + (12 * tp + 40)]).filter((l) => l[0] === 'S');
  const per = periodOf(out.map((l) => (+l[2] > 0 ? 1 : 0))), loud = out.some((l) => +l[1] !== 0);
  if (per === null || Math.abs(per - 2 * tp) > 0.01 || loud) fail('tone TP ' + tp + ' on chip 2: period ' + per + ' samples (want ' + 2 * tp + '), chip 1 ' + (loud ? 'sounds' : 'silent'));
  else console.log('tone on chip 2 alone, TP ' + tp + ': period ' + per + ' samples as 16 x TP AY clocks; chip 1 silent');
}
// loud: all three channels of a chip with tone and noise off (their output stays high), switched between volume 0 and 15: the step through the DC block is the level
function step(both) {
  const lines = ['RST'];
  const w = (r, v) => { lines.push('W 27 ' + hx(0x80 + r), 'W 2F ' + hx(v)); if (both) lines.push('W f5 ' + hx(r), 'W f6 ' + hx(v)); };
  const volumes = (v) => { for (const r of [8, 9, 10]) w(r, v); };
  w(7, 0x3F); volumes(0); lines.push('A 1500'); volumes(15); lines.push('A 1500'); volumes(0); lines.push('A 100');
  const s = run(bench.exe, 'loud', lines).filter((l) => l[0] === 'A').map((l) => +l[1]);
  return { up: s[1502] - s[1499], down: s[3002] - s[2999] };
}
{ const one = step(false), two = step(true), single = 32767 * (0.95 / (1.5 * 100 / 47 + 1.25)) * (100 / 47) * 0.5 * 3;
  if (Math.abs(one.up - single) > 500) fail('one chip loud: a step of ' + one.up + ', want about ' + single.toFixed(0));
  if (!(two.up > 32000 && two.up <= 32767 && two.down < -31500 && two.down >= -32767)) fail('both chips loud: steps ' + two.up + ' and ' + two.down + ', want the clip at 32767');
  else console.log('loud: one chip steps ' + one.up + ' (' + single.toFixed(0) + ' by the formula), both ' + two.up + ' up and ' + two.down + ' down: clipped, not wrapped'); }
// planted: a report not seen
{ const bad = check((await buildBoardBench(spec('ay2-planted', ['PLANT_AY2_NOREPORT']))).exe, 'planted', quiet());
  if (!bad.length) fail('planted (the report is not seen) was not found'); else console.log('planted (the report is not seen): found, ' + bad.length + ' reads differ'); }
// planted: $24 cannot be set
{ const bad = check((await buildBoardBench(spec('ay2-planted-24', ['PLANT_GW_NOQUIETSET']))).exe, 'planted-24', quiet());
  if (!bad.length) fail('planted ($24 cannot be set) was not found'); else console.log('planted ($24 cannot be set): found, ' + bad.length + ' reads differ'); }
console.log(failed ? 'FAIL' : 'PASS fpga-ay2');
process.exit(failed ? 1 : 0);
