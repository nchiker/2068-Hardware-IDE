// HISTORY (C0, 2026-12): this M0 build named the old engine's files (scld2_engine.v, scld2_rect.v, scld2_line.v, scld2_point.v), deleted at the connected stage's cleanup. Its build is not rerun; the list below is the record.
// M0, the packing build (ours, MIT; fpga/ENGINE2_BRIEF.md section 8). Not a test, not part of the machine.
//   flock -w 7200 /home/charlie.day/Projects/2068-Hardware-IDE/out/.heavy.lock node fpga/figures/src/scripts/m0_build.mjs
// Copies the sources, pins.cst and c.sdc of the last default machine build (out/fpga/build/ts/) into out/fpga/build/m0/, adds the present
// engine core (front, engine, rect, line, point, pace) and the wrapper w_engine as dead weight, patches only the COPY of ts_top.v so the wrapper's
// one output reaches an LED (so nothing is pruned), and runs gw_sh. It never runs build.mjs and never writes into out/fpga/build/ts/.
// Reads (V): PnR cells, registers, block RAM, slices, Fmax, worst setup slack per clock, violations (those inside u_m0 listed apart).
"use strict";
import { mkdirSync, copyFileSync, writeFileSync, readFileSync, existsSync, rmSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { GOWIN } from '../../../tools.mjs';

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url)), SRC = ROOT + 'out/fpga/build/ts/', OUT = ROOT + 'out/fpga/build/m0/';
const S2 = ROOT + 'fpga/rtl/scld2/', FIG = ROOT + 'fpga/figures/src/';
if (!existsSync(SRC + 'ts_top.v') || !existsSync(SRC + 'run.tcl') || !existsSync(SRC + 'pins.cst') || !existsSync(SRC + 'c.sdc')) { console.log('M0: out/fpga/build/ts/ is missing: the orchestrator rebuilds it (never run build.mjs from here)'); process.exit(2); }
const PARSE_ONLY = !!process.env.M0_PARSE_ONLY;   // re-read an existing out/fpga/build/m0/ without building
if (!PARSE_ONLY) { rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true });
for (const f of readdirSync(SRC)) if (/\.(v|vhd|vh|cst|sdc)$/.test(f) || f === 'sd_res.vh') copyFileSync(SRC + f, OUT + f);
const added = ['scld2_front.v', 'scld2_engine.v', 'scld2_rect.v', 'scld2_line.v', 'scld2_point.v', 'scld2_pace.v'];
for (const f of added) copyFileSync(S2 + f, OUT + f);
copyFileSync(FIG + 'w_engine.v', OUT + 'w_engine.v');

// the base: the TS_GIT stamp of the copied top, as found
let top = readFileSync(OUT + 'ts_top.v', 'utf8');
const stamp = /^`define TS_GIT 32'h([0-9a-f]{7})([0-9A-F])/.exec(top);
console.log('base build stamp: ' + (stamp ? stamp[1] + stamp[2] + (stamp[2] === 'F' ? ' (built from uncommitted changes on top of ' + stamp[1] + ')' : ' (clean)') : 'none found') + (/gw\b|ts_gw/.test(top) ? ' | NOTE: top mentions gw (an F8 machine?)' : ''));
// two anchored edits, each exactly once
const count = (s, a) => s.split(a).length - 1;
const a1 = 'endmodule', a2 = 'assign O_led = ~{ready_m, fcnt[5], led_bad, run27};';
const lastEnd = top.lastIndexOf(a1);
if (lastEnd < 0 || count(top, a2) !== 1) { console.log('M0: anchor not found exactly once'); process.exit(2); }
top = top.slice(0, lastEnd) + '  wire m0_so; w_engine u_m0 (.clk(clk_mach), .si(fcnt[0]), .so(m0_so));\n' + top.slice(lastEnd);
top = top.replace(a2, 'assign O_led = ~{ready_m, fcnt[5] ^ m0_so, led_bad, run27};');
if (!top.includes('fcnt[5] ^ m0_so') || count(top, 'u_m0 (') !== 1) { console.log('M0: patch did not apply'); process.exit(2); }
writeFileSync(OUT + 'ts_top.v', top);

// run.tcl: the base build's, with its folder and name changed and the new files added
let tcl = readFileSync(SRC + 'run.tcl', 'utf8').replaceAll('/out/fpga/build/ts/', '/out/fpga/build/m0/').replace('-output_base_name ts', '-output_base_name m0');
tcl = tcl.replace('add_file ' + OUT + 'pins.cst', [...added, 'w_engine.v'].map((f) => 'add_file ' + OUT + f).join('\n') + '\nadd_file ' + OUT + 'pins.cst');
if (!tcl.includes('w_engine.v') || !tcl.includes('-output_base_name m0')) { console.log('M0: run.tcl edit failed'); process.exit(2); }
writeFileSync(OUT + 'run.tcl', tcl);

const t0 = Date.now();
const r = spawnSync(GOWIN, [OUT + 'run.tcl'], { cwd: OUT, encoding: 'utf8', env: process.env, timeout: 3000000 });
writeFileSync(OUT + 'gw.log', (r.stdout || '') + (r.stderr || ''));
console.log('Gowin: exit ' + r.status + ', ' + Math.round((Date.now() - t0) / 1000) + ' s'); }
const rpt = OUT + 'impl/pnr/m0.rpt.txt', tr = OUT + 'impl/pnr/m0.tr';
if (!existsSync(rpt)) { console.log('no place-and-route report (not placed or not routed): see ' + OUT + 'gw.log'); process.exit(1); }
const t = readFileSync(rpt, 'utf8'), g = (re) => re.exec(t)?.[1];
console.log('PnR: logic ' + g(/Logic\s+\|\s+(\d+)\//) + ' (' + g(/--LUT,ALU,ROM16\s+\|\s+\d+\((\d+) LUT/) + ' LUT, ' + g(/\d+ LUT, (\d+) ALU/) + ' ALU, RAM16 ' + g(/--SSRAM\(RAM16\)\s+\|\s+(\d+)/) + '), registers ' + g(/Register\s+\|\s+(\d+)\//) +
  ', slices ' + g(/CLS\s+\|\s+(\d+)\//) + ' (' + (/CLS\s+\|\s+\d+\/\d+\s+\|\s+(\d+)%/.exec(t)?.[1]) + '%), block RAM ' + g(/BSRAM\s+\|\s+(\d+)\//) + ', DSP ' + (g(/(?:MULT|DSP)[^|]*\|\s+(\d+)\//) ?? 'none listed'));
if (!existsSync(tr)) { console.log('no timing report'); process.exit(1); }
const trt = readFileSync(tr, 'utf8');
console.log('Fmax: ' + trt.split('\n').map((l) => /^\s+\d+\s+(\S+)\s+([\d.]+)\(MHz\)\s+([\d.]+)\(MHz\)\s+(\d+)/.exec(l)).filter(Boolean).map((m) => m[1] + ' ' + m[3] + ' MHz (needs ' + m[2] + ', ' + m[4] + ' levels)').join(' | '));
console.log('violations: setup ' + /Numbers of Setup Violated Endpoints>:(\d+)/.exec(trt)?.[1] + ', hold ' + /Numbers of Hold Violated Endpoints>:(\d+)/.exec(trt)?.[1]);
// the worst 25 setup and hold paths, split by whether either end is inside u_m0
for (const kind of ['Setup', 'Hold']) {
  const i = trt.lastIndexOf('3.1.' + (kind === 'Setup' ? '1' : '2') + ' ' + kind + ' Paths Table'), j = trt.indexOf('\n3.', i + 10);
  const rows = trt.slice(i, j < 0 ? i + 6000 : j).split('\n').map((l) => /^\s+(\d+)\s+(-?[\d.]+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(\S+)/.exec(l)).filter(Boolean).map((m) => ({ slack: +m[2], from: m[3], to: m[4], fc: m[5], tc: m[6], inside: /u_m0\//.test(m[3] + m[4]) }));
  const worst = (f) => { const o = {}; for (const x of rows.filter(f)) { const k = x.tc; if (o[k] === undefined || x.slack < o[k]) o[k] = x.slack; } return o; };
  console.log(kind + ' worst slack per capture clock, outside u_m0 (of the 25 worst paths listed): ' + JSON.stringify(worst((x) => !x.inside)) + '; inside u_m0: ' + JSON.stringify(worst((x) => x.inside)) + '; listed paths ' + rows.length + ', inside u_m0 ' + rows.filter((x) => x.inside).length + ', negative ' + rows.filter((x) => x.slack < 0).length + ' (inside ' + rows.filter((x) => x.slack < 0 && x.inside).length + ')');
}
const html = OUT + 'impl/gwsynthesis/m0_syn_resource.html';
if (existsSync(html)) { writeFileSync(OUT + 'syn_modules.txt', readFileSync(html, 'utf8').replace(/<[^>]+>/g, '|').replace(/\|\s*(\|\s*)+/g, '|').replace(/&nbsp;/g, ' ')); console.log('per-module report text: ' + OUT + 'syn_modules.txt'); }
