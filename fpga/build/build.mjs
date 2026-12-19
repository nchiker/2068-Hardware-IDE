// Builds one design for the Tang Nano 20K once (F1b, ours, MIT). Not a test: it is the synthesis step of a part.
//   node fpga/build/build.mjs tp 0           test pattern, mode 0..4 (4: both rPLLs in a row, 28.224 MHz)
//   node fpga/build/build.mjs tp 2 --elvds   the same with emulated LVDS (ELVDS_OBUF, LVCMOS33D; decision F-8): Gowin only, the open packer refuses it
//   node fpga/build/build.mjs tp 5           clock test, mode 5: the MS5351 on pin 10 into both rPLLs (F-37); `tp 6` is NextNano's clock tree (tpc_top.v)
//   node fpga/build/build.mjs sd             SDRAM tester
//   node fpga/build/build.mjs echo           F5 part 0: the BL616's byte on pin 70 sent back on pin 69 (fpga/boards/tangnano20k/echo_top.v)
//   node fpga/build/build.mjs sd x           the same with its clock from pin 10 x 4 = 112.896 MHz (tester X, F-37; define SD_X)
// Gowin: gw_sh (synthesis, place and route, bitstream). Open: Yosys synth_gowin, nextpnr-himbaechel, gowin_pack. Output in out/fpga/build/NAME/.
// Prints one line of figures per tool. Nothing is loaded into a board.
"use strict";
import { mkdirSync, copyFileSync, writeFileSync, readFileSync, readdirSync, existsSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { have, tool, env, GOWIN } from '../tools.mjs';
import { MODES, derive } from '../modes.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const [design, modeArg, ...flags] = process.argv.slice(2);
const mode = Number(modeArg ?? 0);
const ELVDS = flags.includes('--elvds');
const CLKTEST = design === 'tp' && mode >= 5;      // modes 5 and 6: tpc_top
const SDX = design === 'sd' && modeArg === 'x';
const ECHO = design === 'echo';                   // F5 part 0: pin 70 to pin 69 through one register (does the BL616 pass bytes to pin 70?)
const NAME = ECHO ? 'echo' : design === 'tp' ? 'tp_m' + mode + (ELVDS ? '_elvds' : '') : SDX ? 'sd_x' : 'sd';
const OUT = ROOT + 'out/fpga/build/' + NAME + '/';
const B = ROOT + 'fpga/boards/tangnano20k/';
const R = ROOT + 'fpga/rtl/';
const TPFILES = [R + 'tp_core.v', R + 'ts_screen.v', R + 'ts_tmds.v', R + 'ts_timing.v', R + 'ts_text.v', R + 'ts_writer.v', R + 'ts_font.v', R + 'ts_modes.vh', B + 'dvi_out.v'];
const files = ECHO ? [B + 'echo_top.v'] : design === 'tp'
  ? (CLKTEST ? [...TPFILES, R + 'tp_clk.v', R + 'ts_meas.v', R + 'ts_uart_text.v', R + 'ts_uart_tx.v', R + 'sd_res.vh', B + 'tpc_top.v'] : [...TPFILES, B + 'tp_top.v'])
  : [R + 'sd_core.v', R + 'sd_engine.v', R + 'sd_lines.v', R + 'sd_video.v', R + 'sd_res.vh', R + 'sd_rst.v', R + 'ts_screen.v', R + 'ts_tmds.v', R + 'ts_timing.v', R + 'ts_text.v', R + 'ts_writer.v', R + 'ts_font.v', R + 'ts_uart_tx.v', R + 'ts_modes.vh', B + 'dvi_out.v', B + 'sd_top.v'];
const TOP = ECHO ? 'echo_top' : design === 'tp' ? (CLKTEST ? 'tpc_top' : 'tp_top') : 'sd_top';
const CST = B + (ECHO ? 'echo.cst' : design === 'tp' ? (CLKTEST ? 'tpc.cst' : 'tp.cst') : SDX ? 'sdx.cst' : 'sd.cst');
rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true });
for (const f of files) copyFileSync(f, OUT + f.split('/').pop());
const defs = design === 'tp' ? ['TP_MODE=' + mode] : SDX ? ['SD_X'] : [];
// a build setting is a define line put in front of the copy of the top file (the Gowin scripts have no define option)
for (const x of defs) { const p = OUT + TOP + '.v'; writeFileSync(p, '`define ' + x.replace('=', ' ') + '\n' + readFileSync(p, 'utf8')); }
// a define goes in front of the copy of the file that uses it (the Gowin scripts have no define option)
if (ELVDS) { const p = OUT + 'dvi_out.v'; writeFileSync(p, '`define DVI_ELVDS\n' + readFileSync(p, 'utf8')); }
if (ELVDS) {
  // emulated differential: each pair "NAME 33,34" becomes the p pin alone, of type LVCMOS33D: Gowin gives the n port its neighbour pin itself and refuses a second constraint for it (CT1000, first run); that the neighbour is the pin the board wires as n is U
  const out = [];
  for (const l of readFileSync(CST, 'utf8').split('\n')) {
    const m = /^IO_LOC "(O_tmds_[a-z_]+)(\[\d\])?" (\d+),(\d+);/.exec(l);
    if (m) { const p = m[1] + (m[2] || ''); out.push(`IO_LOC "${p}" ${m[3]};`, `IO_PORT "${p}" IO_TYPE=LVCMOS33D PULL_MODE=NONE DRIVE=8 BANK_VCCIO=3.3;`); }
    else if (/^IO_PORT "O_tmds_/.test(l)) continue;
    else out.push(l);
  }
  writeFileSync(OUT + 'pins.cst', out.join('\n'));
} else copyFileSync(CST, OUT + 'pins.cst');
const log = (...a) => console.log(...a);

// the clocks for the timing file, from the mode table
let sdc;
if (ECHO) {
  sdc = `create_clock -name clk27 -period 37.037 [get_ports {clk27}]\n`;
} else if (CLKTEST) {
  // the four clock groups do not talk to each other except through the registers ts_fcount and ts_xsamp describe: asynchronous
  const d = derive(MODES[mode]);
  sdc = `create_clock -name clk27 -period 37.037 [get_ports {clk27}]
${mode === 5 ? `create_clock -name clk_ms -period ${(1000 / 28.224).toFixed(3)} [get_ports {clk_ms}]\n` : ''}create_clock -name clk_a -period ${(1000 / d.aMHz).toFixed(3)} [get_pins {m${mode}.u_pll_a/CLKOUT}]
create_clock -name clk_mach -period ${(1000 / d.machMHz).toFixed(3)} [get_pins {m${mode}.u_pll_a/CLKOUTD}]
create_clock -name clk_ser -period ${(1000 / d.serialMHz).toFixed(3)} [get_pins {b${mode}.u_pll_b/CLKOUT}]
create_clock -name clk_pix -period ${(1000 / d.pixMHz).toFixed(3)} [get_pins {u_div/CLKOUT}]
set_clock_groups -asynchronous -group [get_clocks {clk27}] ${mode === 5 ? '-group [get_clocks {clk_ms}] ' : ''}-group [get_clocks {clk_a clk_mach}] -group [get_clocks {clk_pix clk_ser}]
`;
} else if (design === 'tp') {
  const d = derive(MODES[mode]);
  sdc = `create_clock -name clk27 -period 37.037 [get_ports {clk27}]
${MODES[mode].pll2 ? `create_clock -name clk_mid -period ${(1000 / d.midMHz).toFixed(3)} [get_pins {u_pll/CLKOUT}]
create_clock -name clk_ser -period ${(1000 / d.serialMHz).toFixed(3)} [get_pins {casc.u_pll2/CLKOUT}]` : `create_clock -name clk_ser -period ${(1000 / d.serialMHz).toFixed(3)} [get_pins {u_pll/CLKOUT}]`}
create_clock -name clk_pix -period ${(1000 / d.pixMHz).toFixed(3)} [get_pins {u_div/CLKOUT}]
`;
} else {
  sdc = readFileSync(B + (SDX ? 'sdx.sdc' : 'sd.sdc'), 'utf8');
}
writeFileSync(OUT + 'c.sdc', sdc);

const figures = {};
if (!flags.includes('--open-only')) {
  if (!existsSync(GOWIN)) { log('Gowin: gw_sh not found'); }
  else {
    const tcl = `set_device GW2AR-LV18QN88C8/I7 -name GW2AR-18C -device_version C
${files.filter((f) => f.endsWith('.v')).map((f) => 'add_file ' + OUT + f.split('/').pop()).join('\n')}
add_file ${OUT}pins.cst
add_file ${OUT}c.sdc
set_option -synthesis_tool gowinsynthesis
set_option -output_base_name ${NAME}
set_option -verilog_std sysv2017
set_option -top_module ${TOP}
set_option -use_sspi_as_gpio 1
${design === 'sd' ? 'set_option -ireg_in_iob 1\nset_option -oreg_in_iob 1\nset_option -ioreg_in_iob 1\nset_option -gen_sdf 1\n' : ''}set_option -use_ready_as_gpio 1
set_option -use_done_as_gpio 1
set_option -use_cpu_as_gpio 1
set_option -gen_text_timing_rpt 1
run all
`;
    writeFileSync(OUT + 'run.tcl', tcl);
    const t0 = Date.now();
    const r = spawnSync(GOWIN, [OUT + 'run.tcl'], { cwd: OUT, encoding: 'utf8', env: process.env, timeout: 1500000 });
    writeFileSync(OUT + 'gw.log', (r.stdout || '') + (r.stderr || ''));
    log('Gowin: exit ' + r.status + ', ' + Math.round((Date.now() - t0) / 1000) + ' s');
    const rpt = OUT + 'impl/pnr/' + NAME + '.rpt.txt', tr = OUT + 'impl/pnr/' + NAME + '.tr';
    if (r.status === 0 && existsSync(rpt)) {
      const t = readFileSync(rpt, 'utf8'), g = (re) => re.exec(t)?.[1];
      log('Gowin figures: logic ' + g(/Logic\s+\|\s+(\d+)\//) + ' (' + g(/--LUT,ALU,ROM16\s+\|\s+\d+\((\d+) LUT/) + ' LUT, ' + g(/\d+ LUT, (\d+) ALU/) + ' ALU, RAM16 ' + g(/--SSRAM\(RAM16\)\s+\|\s+(\d+)/) + '), registers ' +
        g(/Register\s+\|\s+(\d+)\//) + ', slices ' + g(/CLS\s+\|\s+(\d+)\//) + ', block RAM ' + g(/BSRAM\s+\|\s+(\d+)\//) + ', I/O ports ' + g(/I\/O Port\s+\|\s+(\d+)\//));
      const trt = readFileSync(tr, 'utf8');
      log('Gowin Fmax: ' + trt.split('\n').map((l) => /^\s+\d+\s+(\S+)\s+([\d.]+)\(MHz\)\s+([\d.]+)\(MHz\)\s+(\d+)/.exec(l)).filter(Boolean).map((m) => m[1] + ' ' + m[3] + ' MHz (needs ' + m[2] + ', ' + m[4] + ' levels)').join(' | '));
      log('Gowin setup violations: ' + /Numbers of Setup Violated Endpoints>:(\d+)/.exec(trt)?.[1] + ', hold: ' + /Numbers of Hold Violated Endpoints>:(\d+)/.exec(trt)?.[1]);
    }
  }
}
if (ELVDS) log('open flow: skipped (its packer refuses ELVDS on true-LVDS pins)');
else if (!flags.includes('--gowin-only') && have('yosys') && have('nextpnr-himbaechel')) {
  const t0 = Date.now();
  const ys = `read_verilog -sv ${defs.map((x) => '-D' + x).join(' ')} -I${OUT} ${files.filter((f) => f.endsWith('.v')).map((f) => OUT + f.split('/').pop()).join(' ')}
hierarchy -top ${TOP}
synth_gowin -top ${TOP} -json ${OUT}open.json
tee -o ${OUT}open_stat.txt stat
`;
  writeFileSync(OUT + 'open.ys', ys);
  let r = spawnSync(tool('yosys'), ['-q', '-l', OUT + 'yosys.log', OUT + 'open.ys'], { encoding: 'utf8', env: env() });
  log('Yosys: exit ' + r.status + ', ' + Math.round((Date.now() - t0) / 1000) + ' s' + (r.status ? '\n' + (r.stderr || '').split('\n').slice(-5).join('\n') : ''));
  if (r.status === 0) {
    const t1 = Date.now();
    r = spawnSync(tool('nextpnr-himbaechel'), ['--device', 'GW2AR-LV18QN88C8/I7', '--vopt', 'family=GW2A-18C', '--json', OUT + 'open.json', '--vopt', 'cst=' + OUT + 'pins.cst',
      '--freq', design === 'tp' ? '27' : '112.5', '--seed', '1', '--timing-allow-fail', '--write', OUT + 'open_pnr.json', '-l', OUT + 'pnr.log'], { encoding: 'utf8', env: env() });
    log('nextpnr: exit ' + r.status + ', ' + Math.round((Date.now() - t1) / 1000) + ' s' + (existsSync(OUT + 'pnr.log') ? ' | ' + [...new Set(readFileSync(OUT + 'pnr.log', 'utf8').split('\n').filter((l) => /Max frequency for clock/.test(l)).slice(-4).map((l) => l.replace(/^.*Max frequency for clock /, '')))].join(' | ') : ''));
    if (r.status === 0) { r = spawnSync(tool('gowin_pack'), ['-d', 'GW2A-18C', '-o', OUT + 'open.fs', OUT + 'open_pnr.json'], { encoding: 'utf8', env: env() }); log('gowin_pack: exit ' + r.status); }
  }
}
