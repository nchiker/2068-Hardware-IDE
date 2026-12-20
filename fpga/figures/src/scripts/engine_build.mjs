// The engine core's one Gowin build (ours, MIT; fpga/ENGINE_BRIEF.md part 4). Not a test. Copies engine_gowin.tcl to out/fpga/build/engine/ and runs gw_sh there (top w_engine, GowinSynthesis, default options).
//   flock -w 7200 out/.heavy.lock node fpga/figures/src/scripts/engine_build.mjs
// Prints the place-and-route figures, Fmax, slacks, and every row of the per-module synthesis report. Nothing is loaded into a board.
"use strict";
import { mkdirSync, copyFileSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { GOWIN } from '../../../tools.mjs';

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url)), OUT = ROOT + 'out/fpga/build/engine/', S = ROOT + 'fpga/figures/src/scripts/';
rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true });
copyFileSync(S + 'engine_gowin.tcl', OUT + 'run.tcl');
const t0 = Date.now();
const r = spawnSync(GOWIN, [OUT + 'run.tcl'], { cwd: OUT, encoding: 'utf8', env: process.env, timeout: 1500000 });
writeFileSync(OUT + 'gw.log', (r.stdout || '') + (r.stderr || ''));
console.log('Gowin: exit ' + r.status + ', ' + Math.round((Date.now() - t0) / 1000) + ' s');
const rpt = OUT + 'impl/pnr/engine.rpt.txt', tr = OUT + 'impl/pnr/engine.tr';
if (r.status !== 0 || !existsSync(rpt)) { console.log('no place-and-route report'); process.exit(1); }
const t = readFileSync(rpt, 'utf8'), g = (re) => re.exec(t)?.[1];
console.log('PnR: logic ' + g(/Logic\s+\|\s+(\d+)\//) + ' (' + g(/--LUT,ALU,ROM16\s+\|\s+\d+\((\d+) LUT/) + ' LUT, ' + g(/\d+ LUT, (\d+) ALU/) + ' ALU, RAM16 ' + g(/--SSRAM\(RAM16\)\s+\|\s+(\d+)/) + '), registers ' + g(/Register\s+\|\s+(\d+)\//) +
  ', slices ' + g(/CLS\s+\|\s+(\d+)\//) + ', block RAM ' + g(/BSRAM\s+\|\s+(\d+)\//) + ', DSP ' + (g(/(?:MULT|DSP)[^|]*\|\s+(\d+)\//) ?? 'none listed') + ', I/O ' + g(/I\/O Port\s+\|\s+(\d+)\//));
const trt = readFileSync(tr, 'utf8');
console.log('Fmax: ' + trt.split('\n').map((l) => /^\s+\d+\s+(\S+)\s+([\d.]+)\(MHz\)\s+([\d.]+)\(MHz\)\s+(\d+)/.exec(l)).filter(Boolean).map((m) => m[1] + ' ' + m[3] + ' MHz (needs ' + m[2] + ', ' + m[4] + ' levels)').join(' | '));
console.log('violations: setup ' + /Numbers of Setup Violated Endpoints>:(\d+)/.exec(trt)?.[1] + ', hold ' + /Numbers of Hold Violated Endpoints>:(\d+)/.exec(trt)?.[1]);
// the per-module synthesis report: text rows of the html table (module, registers, ALU, LUT, RAM16, BSRAM, DSP ...)
const html = OUT + 'impl/gwsynthesis/engine_syn_resource.html';
if (existsSync(html)) {
  const h = readFileSync(html, 'utf8').replace(/<[^>]+>/g, '|').replace(/\|\s*(\|\s*)+/g, '|').replace(/&nbsp;/g, ' ');
  writeFileSync(OUT + 'syn_modules.txt', h);
  console.log('per-module report text: ' + OUT + 'syn_modules.txt');
}
