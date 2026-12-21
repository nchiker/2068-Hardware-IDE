// The engine core's one Gowin build (ours, MIT; fpga/ENGINE_BRIEF.md part 4). Not a test. Copies engine_gowin.tcl to out/fpga/build/engine/ and runs gw_sh there (top w_engine, GowinSynthesis, default options).
//   flock -w 7200 out/.heavy.lock node fpga/figures/src/scripts/engine_build.mjs
// Engine 2 (fpga/ENGINE2_BRIEF.md 8 M1): `--engine2 [--random SEED]` builds w_engine with `define ENGINE2 (scld2_mc and its modules, the front, the pace) in out/fpga/build/engine2/, the
// microprogram from fpga/ucasm.mjs (--random: 1,536 random words; otherwise fpga/rtl/scld2/scld2_mc.uc) with its path made absolute; `--rom-only` is the synthesis-only run of scld2_mc_rom alone
// (out/fpga/build/e2rom/), the first check of M1 (exactly 3 block RAM, 1,536 x 36 in two arrays).
// Prints the place-and-route figures, Fmax, slacks, and every row of the per-module synthesis report. Nothing is loaded into a board.
"use strict";
import { mkdirSync, copyFileSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { GOWIN } from '../../../tools.mjs';

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url)), S = ROOT + 'fpga/figures/src/scripts/';
const argv = process.argv.slice(2), E2 = argv.includes('--engine2'), ROMONLY = argv.includes('--rom-only'), RAND = argv.includes('--random') ? argv[argv.indexOf('--random') + 1] : undefined;
// --stamp HEX (M4-3, as f9_trial.mjs): a 32-bit constant the wrapper folds into its output reduction, so each stamp is a different netlist for place-and-route (cells and Fmax are medians of three stamps); --out-name NAME keeps a stamp's output apart
const STAMP = argv.includes('--stamp') ? argv[argv.indexOf('--stamp') + 1] : undefined, TAG = argv.includes('--tag') ? argv[argv.indexOf('--tag') + 1] : '';
const ONLY = argv.includes('--only') ? argv[argv.indexOf('--only') + 1] : undefined;   // M4-3: --only MODULE = synthesis of one module alone (its file scld2_<name>.v, ports as inputs: no cells move across its boundary), out/fpga/build/e2only_MODULE/
const NAME = ONLY ? 'e2only_' + ONLY : ROMONLY ? 'e2rom' : E2 ? 'engine2' : 'engine', OUT = ROOT + 'out/fpga/build/' + NAME + TAG + '/';
rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true });
if (E2 || ROMONLY || ONLY) {
  const uc = spawnSync('node', [ROOT + 'fpga/ucasm.mjs', ...(RAND !== undefined || ROMONLY || ONLY ? ['--random', RAND ?? '1'] : [])], { cwd: ROOT, encoding: 'utf8' });
  console.log((uc.stdout || '') + (uc.stderr || '')); if (uc.status !== 0) process.exit(1);
  copyFileSync(ROOT + 'out/fpga/engine2/ucode.hex', OUT + 'ucode.hex'); copyFileSync(ROOT + 'out/fpga/engine2/ucode_b.hex', OUT + 'ucode_b.hex');
  const R = ROOT + 'fpga/rtl/scld2/', fix = (f, to) => writeFileSync(OUT + (to ?? f.split('/').pop()), readFileSync(f, 'utf8').replaceAll('"out/fpga/engine2/ucode.hex"', '"' + OUT + 'ucode.hex"').replaceAll('"out/fpga/engine2/ucode_b.hex"', '"' + OUT + 'ucode_b.hex"'));
  const files = ONLY ? [ONLY + '.v'] : ROMONLY ? ['scld2_mc_rom.v'] : ['scld2_front.v', 'scld2_pace.v', 'scld2_e2_top.v', 'scld2_mc.v', 'scld2_mc_rom.v', 'scld2_mc_seq.v', 'scld2_mc_alu.v', 'scld2_mc_mem.v', 'scld2_mc_data.v', 'scld2_mc_word.v'];
  for (const f of files) fix(R + f);
  let tcl = 'set_device GW2AR-LV18QN88C8/I7 -name GW2AR-18C -device_version C\n';
  for (const f of files) tcl += 'add_file ' + OUT + f + '\n';
  if (!ROMONLY && !ONLY) {
    writeFileSync(OUT + 'w_engine.v', '`define ENGINE2\n' + (STAMP !== undefined ? "`define W_STAMP 32'h" + STAMP + '\n' : '') + readFileSync(S + '../w_engine.v', 'utf8')); tcl += 'add_file ' + OUT + 'w_engine.v\n';
    copyFileSync(S + '../engine.cst', OUT + 'engine.cst'); copyFileSync(S + 'engine_gowin.sdc', OUT + 'engine_gowin.sdc'); tcl += 'add_file ' + OUT + 'engine.cst\nadd_file ' + OUT + 'engine_gowin.sdc\n';
  }
  tcl += `set_option -synthesis_tool gowinsynthesis\nset_option -output_base_name ${NAME}\nset_option -verilog_std sysv2017\nset_option -top_module ${ONLY ?? (ROMONLY ? 'scld2_mc_rom' : 'w_engine')}\nset_option -use_sspi_as_gpio 1\nset_option -gen_text_timing_rpt 1\n${ROMONLY || ONLY ? 'run syn' : 'run all'}\n`;
  writeFileSync(OUT + 'run.tcl', tcl);
} else copyFileSync(S + 'engine_gowin.tcl', OUT + 'run.tcl');
const t0 = Date.now();
const r = spawnSync(GOWIN, [OUT + 'run.tcl'], { cwd: OUT, encoding: 'utf8', env: process.env, timeout: 1500000 });
writeFileSync(OUT + 'gw.log', (r.stdout || '') + (r.stderr || ''));
console.log('Gowin: exit ' + r.status + ', ' + Math.round((Date.now() - t0) / 1000) + ' s');
if (ROMONLY || ONLY) {   // synthesis only: the per-module report is the result
  const html = OUT + 'impl/gwsynthesis/' + NAME + '_syn_resource.html';
  if (r.status !== 0 || !existsSync(html)) { console.log('no synthesis report: see ' + OUT + 'gw.log'); process.exit(1); }
  const h = readFileSync(html, 'utf8').replace(/<[^>]+>/g, '|').replace(/\|\s*(\|\s*)+/g, '|').replace(/&nbsp;/g, ' '); writeFileSync(OUT + 'syn_modules.txt', h);
  console.log(h.split('\n').filter((l) => /MODULE NAME|scld2_mc_rom|scld2_mc_word/.test(l) || (ONLY && l.includes(ONLY))).join('\n')); console.log('per-module report text: ' + OUT + 'syn_modules.txt'); process.exit(0);
}
const rpt = OUT + 'impl/pnr/' + NAME + '.rpt.txt', tr = OUT + 'impl/pnr/' + NAME + '.tr';
if (r.status !== 0 || !existsSync(rpt)) { console.log('no place-and-route report'); process.exit(1); }
const t = readFileSync(rpt, 'utf8'), g = (re) => re.exec(t)?.[1];
console.log('PnR: logic ' + g(/Logic\s+\|\s+(\d+)\//) + ' (' + g(/--LUT,ALU,ROM16\s+\|\s+\d+\((\d+) LUT/) + ' LUT, ' + g(/\d+ LUT, (\d+) ALU/) + ' ALU, RAM16 ' + g(/--SSRAM\(RAM16\)\s+\|\s+(\d+)/) + '), registers ' + g(/Register\s+\|\s+(\d+)\//) +
  ', slices ' + g(/CLS\s+\|\s+(\d+)\//) + ', block RAM ' + g(/BSRAM\s+\|\s+(\d+)\//) + ', DSP ' + (g(/(?:MULT|DSP)[^|]*\|\s+(\d+)\//) ?? 'none listed') + ', I/O ' + g(/I\/O Port\s+\|\s+(\d+)\//));
const trt = readFileSync(tr, 'utf8');
console.log('Fmax: ' + trt.split('\n').map((l) => /^\s+\d+\s+(\S+)\s+([\d.]+)\(MHz\)\s+([\d.]+)\(MHz\)\s+(\d+)/.exec(l)).filter(Boolean).map((m) => m[1] + ' ' + m[3] + ' MHz (needs ' + m[2] + ', ' + m[4] + ' levels)').join(' | '));
console.log('violations: setup ' + /Numbers of Setup Violated Endpoints>:(\d+)/.exec(trt)?.[1] + ', hold ' + /Numbers of Hold Violated Endpoints>:(\d+)/.exec(trt)?.[1]);
// the per-module synthesis report: text rows of the html table (module, registers, ALU, LUT, RAM16, BSRAM, DSP ...)
const html = OUT + 'impl/gwsynthesis/' + NAME + '_syn_resource.html';
if (existsSync(html)) {
  const h = readFileSync(html, 'utf8').replace(/<[^>]+>/g, '|').replace(/\|\s*(\|\s*)+/g, '|').replace(/&nbsp;/g, ' ');
  writeFileSync(OUT + 'syn_modules.txt', h);
  console.log('per-module report text: ' + OUT + 'syn_modules.txt');
}
