// Builds one design for the Tang Nano 20K once (F1b, ours, MIT). Not a test: it is the synthesis step of a part.
//   node fpga/build/build.mjs tp 0           test pattern, mode 0..4 (4: both rPLLs in a row, 28.224 MHz)
//   node fpga/build/build.mjs tp 2 --elvds   the same with emulated LVDS (ELVDS_OBUF, LVCMOS33D; decision F-8): Gowin only, the open packer refuses it
//   node fpga/build/build.mjs tp 2 --hdmi    F6: modes 2, 3 and 5 with a tone through the HDMI audio path (ts_hdmi, ts_tone); out/fpga/build/tp_m2_hdmi/ (HDMI_AUDIO define)
//   node fpga/build/build.mjs tp 5           clock test, mode 5: the MS5351 on pin 10 into both rPLLs (F-37); `tp 6` is NextNano's clock tree (tpc_top.v)
//   node fpga/build/build.mjs ts             F6 part 6: the machine with sound over the HDMI cable by default (ts_hdmi, ts_hdmi_xs; define HDMI_AUDIO); out/fpga/build/ts/
//   node fpga/build/build.mjs ts --lean      Task 0: the machine without the tape player, the second key decoder and the per-second report counters (define LEAN); out/fpga/build/ts_lean/ (figures: fpga/figures/budget-by-module.md)
//   node fpga/build/build.mjs ts --release   the release build, what the fit is judged on (ts_top.v: RELEASE); out/fpga/build/ts_release/
//   node fpga/build/build.mjs ts --rom card|bram   RS: where the stock ROM lives. card (default): loaded from ROMS/CLASSIC on the SD card into SDRAM; bram: in 12 block RAMs (the build starts without a card). --ram bram implies bram.
//   node fpga/build/build.mjs ts --carrier   the release build for the friend's carrier board (carrier_top.v around ts_top.v, carrier.cst); out/fpga/build/ts_carrier/
//   node fpga/build/build.mjs ts --stamp A1B2C3D4   the same design with another commit stamp (a second or third place-and-route); the folder's name ends in the stamp
//   node fpga/build/build.mjs ts --release --place 1   the same with Gowin's other placement algorithm (the network E3 release: setup slack 1.35 ns against 0.15 ns without it)
//   node fpga/build/build.mjs ts --dvi       the DVI machine (no HDMI sound, the HD report line reads HD OFF); out/fpga/build/ts_dvi/
//   node fpga/build/build.mjs sd             SDRAM tester
//   node fpga/build/build.mjs echo           F5 part 0: the BL616's byte on pin 70 sent back on pin 69 (fpga/boards/tangnano20k/echo_top.v)
//   node fpga/build/build.mjs ts [--ram bram] [--static-phase] [--home F --exrom F]   F5: the stock machine (fpga/boards/tangnano20k/ts_top.v, ts.cst, ts.sdc); out/fpga/build/ts[_bram|_static]/ (HDMI sound unless --dvi: then ts_dvi[...]/)
//   node fpga/build/build.mjs sd x           the same with its clock from pin 10 x 4 = 112.896 MHz (tester X, F-37; define SD_X)
// Gowin: gw_sh (synthesis, place and route, bitstream). Open: Yosys synth_gowin, nextpnr-himbaechel, gowin_pack. Output in out/fpga/build/NAME/.
// Prints one line of figures per tool. Nothing is loaded into a board.
"use strict";
import { mkdirSync, copyFileSync, writeFileSync, readFileSync, readdirSync, existsSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { have, tool, env, GOWIN } from '../tools.mjs';
import { MODES, derive } from '../modes.mjs';
import { jt49Files } from '../sim/jt49.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const ARGS = process.argv.slice(2);
const TS = ARGS[0] === 'ts';                                      // F5: the board top; its arguments are all flags
const [design, modeArg, ...flags] = TS ? [ARGS[0], undefined, ...ARGS.slice(1)] : ARGS;
const mode = Number(modeArg ?? 0);
const ELVDS = flags.includes('--elvds');
const HDMI = TS ? !flags.includes('--dvi') : flags.includes('--hdmi');      // F6: the tone test patterns (tp 2, 3, 5 --hdmi) with HDMI sound; the machine (ts) has it unless --dvi (part 6)
if (HDMI && !(ARGS[0] === 'ts' || (design === 'tp' && [2, 3, 5].includes(Number(modeArg))))) { console.error('--hdmi: only ts, tp 2, tp 3 and tp 5'); process.exit(2); }
const CLKTEST = design === 'tp' && mode >= 5;      // modes 5 and 6: tpc_top
const SDX = design === 'sd' && modeArg === 'x';
const ECHO = design === 'echo';                   // F5 part 0: pin 70 to pin 69 through one register (does the BL616 pass bytes to pin 70?)
const TS_RAM_BRAM = TS && flags.includes('--ram') && flags[flags.indexOf('--ram') + 1] === 'bram', TS_STATIC = TS && flags.includes('--static-phase');
const ROMARG = TS && flags.includes('--rom') ? flags[flags.indexOf('--rom') + 1] : 'card';
if (TS && !['card', 'bram'].includes(ROMARG)) { console.error('--rom wants card or bram'); process.exit(2); }
const ROM_BRAM = TS && (ROMARG === 'bram' || TS_RAM_BRAM);
const LEAN = TS && flags.includes('--lean');
const LEAN_REPORT = TS && flags.includes('--lean-report');       // F-152: the report's running counters are not built; out/fpga/build/ts_leanrep/
const CARRIER = TS && flags.includes('--carrier');               // the carrier board's build: the release form behind carrier_top.v
const RELEASE = TS && (flags.includes('--release') || CARRIER);  // the release build (ts_top.v): no report, no pin 70, no developer frames; out/fpga/build/ts_release/
if (RELEASE && (LEAN || LEAN_REPORT)) { console.error('--release does not combine with --lean or --lean-report'); process.exit(2); }
const CARDCHECK = TS && flags.includes('--card-check');          // storage S1: the card write check (fpga/store/card-check.asm) in the boot ROM in place of the boot program; out/fpga/build/ts_cardcheck/
if (CARDCHECK && (RELEASE || LEAN || LEAN_REPORT)) { console.error('--card-check is a debug build of its own'); process.exit(2); }
const STAMP = TS && flags.includes('--stamp') ? flags[flags.indexOf('--stamp') + 1] : null;       // the report's commit stamp replaced (8 hex digits): another place-and-route of the same design, in its own folder
const PLACE = flags.includes('--place') ? flags[flags.indexOf('--place') + 1] : null;       // Gowin's placement algorithm (set_option -place_option); a timing retry, same design and folder
if (PLACE !== null && !/^[0-4]$/.test(PLACE)) { console.error('--place wants 0 to 4'); process.exit(2); }
if (STAMP !== null && !/^[0-9A-Fa-f]{8}$/.test(STAMP)) { console.error('--stamp wants 8 hex digits'); process.exit(2); }
const NAME = TS ? (HDMI ? 'ts' : 'ts_dvi') + (CARDCHECK ? '_cardcheck' : LEAN ? '_lean' : LEAN_REPORT ? '_leanrep' : CARRIER ? '_carrier' : RELEASE ? '_release' : '') + (TS_RAM_BRAM ? '_bram' : ROM_BRAM ? '_rombram' : '') + (TS_STATIC ? '_static' : '') + (STAMP ? '_' + STAMP : '') : ECHO ? 'echo' : design === 'tp' ? 'tp_m' + mode + (ELVDS ? '_elvds' : '') + (HDMI ? '_hdmi' : '') : SDX ? 'sd_x' : 'sd';
const OUT = ROOT + 'out/fpga/build/' + NAME + '/';
const B = ROOT + 'fpga/boards/tangnano20k/';
const R = ROOT + 'fpga/rtl/';
const TPFILES = [...(HDMI ? [R + 'ts_hdmi.v', R + 'ts_tone.v'] : []), R + 'tp_core.v', R + 'ts_screen.v', R + 'ts_tmds.v', R + 'ts_timing.v', R + 'ts_text.v', R + 'ts_writer.v', R + 'ts_font.v', R + 'ts_modes.vh', B + 'dvi_out.v'];
const T80V = ['T80_Pack', 'T80_Reg', 'T80_MCode', 'T80_ALU', 'T80', 'T80s'].map((f) => ROOT + 'out/fpga/stock_t80/' + f + '.vhd');
const lsv = (d) => readdirSync(ROOT + d).filter((f) => f.endsWith('.v')).sort().map((f) => ROOT + d + f);
if (TS) {      // the machine's sources are made from the repo first: T80 with patch 0002, JT49 with its patches, the ROM and palette tables (F-45, fpga/gen-board.mjs)
  for (const [cmd, args] of [['node', ['fpga/figures/src/scripts/stock_prep.mjs']], ['node', ['fpga/build/roms.mjs', ...flags.filter((f, i) => ['--home', '--exrom'].includes(f) || ['--home', '--exrom'].includes(flags[i - 1]))]], ['node', ['fpga/build/boot.mjs']], ['node', ['fpga/gen-board.mjs']], ['node', ['fpga/gen-keys.mjs']], ['node', ['fpga/ucasm.mjs']]]) {
    const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8' }); if (r.status !== 0) { console.error(cmd + ' ' + args.join(' ') + ' failed:\n' + r.stdout + r.stderr); process.exit(1); }
  }
}
const files = TS ? [...T80V, ...jt49Files().files, ...lsv('fpga/rtl/stock/'), ...lsv('fpga/rtl/board/'), ...lsv('fpga/rtl/scld2/'), R + 'ts_tmds.v', ...(HDMI ? [R + 'ts_hdmi.v', R + 'ts_hdmi_xs.v'] : []), R + 'ts_meas.v', R + 'ts_uart_tx.v', R + 'sd_res.vh', B + 'dvi_out.v', B + 'ts_phase.vh', B + 'ts_top.v', ...(CARRIER ? [B + 'carrier_top.v'] : [])] : ECHO ? [B + 'echo_top.v'] : design === 'tp'
  ? (CLKTEST ? [...TPFILES, R + 'tp_clk.v', R + 'ts_meas.v', R + 'ts_uart_text.v', R + 'ts_uart_tx.v', R + 'sd_res.vh', B + 'tpc_top.v'] : [...TPFILES, B + 'tp_top.v'])
  : [R + 'sd_core.v', R + 'sd_engine.v', R + 'sd_lines.v', R + 'sd_video.v', R + 'sd_res.vh', R + 'sd_rst.v', R + 'ts_screen.v', R + 'ts_tmds.v', R + 'ts_timing.v', R + 'ts_text.v', R + 'ts_writer.v', R + 'ts_font.v', R + 'ts_uart_tx.v', R + 'ts_modes.vh', B + 'dvi_out.v', B + 'sd_top.v'];
const TOP = TS ? (CARRIER ? 'carrier_top' : 'ts_top') : ECHO ? 'echo_top' : design === 'tp' ? (CLKTEST ? 'tpc_top' : 'tp_top') : 'sd_top';
const CST = B + (TS ? (CARRIER ? 'carrier.cst' : 'ts.cst') : ECHO ? 'echo.cst' : design === 'tp' ? (CLKTEST ? 'tpc.cst' : 'tp.cst') : SDX ? 'sdx.cst' : 'sd.cst');
rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true });
for (const f of files) copyFileSync(f, OUT + f.split('/').pop());
const defs = TS ? [...(HDMI ? ['HDMI_AUDIO'] : []), ...(LEAN ? ['LEAN'] : []), ...(LEAN_REPORT ? ['LEAN_REPORT'] : []), ...(RELEASE ? ['RELEASE'] : []), ...(TS_RAM_BRAM ? ['NO_LOADER'] : []), ...(ROM_BRAM ? ['ROM_BRAM'] : [])] : design === 'tp' ? ['TP_MODE=' + mode, ...(HDMI ? ['HDMI_AUDIO'] : [])] : SDX ? ['SD_X'] : [];
// a build setting is a define line put in front of the copy of the top file (the Gowin scripts have no define option)
for (const x of defs) { const p = OUT + (TS ? 'ts_top' : TOP) + '.v'; writeFileSync(p, '`define ' + x.replace('=', ' ') + '\n' + readFileSync(p, 'utf8')); }
// a define goes in front of the copy of the file that uses it (the Gowin scripts have no define option)
if (TS) {
  // paths of the build-time tables are absolute (Gowin runs in the build folder); --ram bram is a define in front of the memory file
  for (const f of ['ts_rom24k.v', 'ts_bootrom.v', 'ts_board_mem.v', 'ts_doubler.v', 'ts_report.v', 'ts_hidkeys.v', 'ts_keys.v', 'ts_readback.v', 'scld2_conn.v', 'scld2_engine.v', 'scld2_mc.v', 'scld2_mc_rom.v']) { const p = OUT + f; writeFileSync(p, readFileSync(p, 'utf8').replaceAll('"out/fpga/', '"' + ROOT + 'out/fpga/')); }
  if (CARDCHECK) {      // the boot ROM's contents are the check image's
    const r = spawnSync('node', ['-e', "import('" + ROOT + "fpga/build/store.mjs').then((m) => m.buildCheck())"], { cwd: ROOT, encoding: 'utf8' });
    if (r.status !== 0) { console.error('the card check image did not build:\n' + r.stderr); process.exit(1); }
    const p = OUT + 'ts_board_mem.v'; let t = readFileSync(p, 'utf8'); for (let k = 0; k < 6; k++) t = t.replaceAll('out/fpga/boot/boot' + k + '.hex', 'out/fpga/store/card-check' + k + '.hex'); if (!t.includes('store/card-check0.hex')) { console.error('ts_board_mem.v: the hex names were not found'); process.exit(1); } writeFileSync(p, t);
  }
  if (TS_RAM_BRAM) { const p = OUT + 'ts_board_mem.v'; writeFileSync(p, '`define RAM_BRAM\n' + readFileSync(p, 'utf8')); }
  if (TS_STATIC) { const p = OUT + 'ts_top.v'; writeFileSync(p, '`define STATIC_PHASE\n' + readFileSync(p, 'utf8')); }
  // the report's first line shows the commit the build was made from: 7 hex digits of HEAD, then one digit that is 0 for a clean tree and F for a dirty one
  // (changes not committed, so the commit is the parent of what was built; a build from a clean tree ends in 0)
  { const g = spawnSync('git', ['rev-parse', '--short=7', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).stdout.trim(), s = spawnSync('git', ['status', '--porcelain', '--untracked-files=no'], { cwd: ROOT, encoding: 'utf8' }).stdout.trim();
    if (/^[0-9a-f]{7}$/.test(g)) { const p = OUT + 'ts_top.v'; writeFileSync(p, '`define TS_GIT 32\'h' + (STAMP ?? g + (s ? 'F' : '0')) + '\n' + readFileSync(p, 'utf8')); } }
}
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
} else if (TS) {
  // the constraints of the ports the top file has (the skeleton of part 3b has not all of them)
  const top = readFileSync(B + TOP + '.v', 'utf8'), head = top.slice(0, top.indexOf(');', top.indexOf('module ' + TOP))), keep = [];
  const lines = readFileSync(CST, 'utf8').split('\n');
  for (const l of lines) { const m = /^IO_(?:LOC|PORT) "([A-Za-z0-9_]+)(?:\[\d+\])?"/.exec(l); if (!m) { if (!l.startsWith('//') && l.trim()) keep.push(l); continue; } if (new RegExp('\\b' + m[1] + '\\b').test(head)) keep.push(l); }
  writeFileSync(OUT + 'pins.cst', keep.join('\n') + '\n');
} else copyFileSync(CST, OUT + 'pins.cst');
const log = (...a) => console.log(...a);

// the clocks for the timing file, from the mode table
let sdc;
if (TS) sdc = readFileSync(B + 'ts.sdc', 'utf8').replaceAll('get_pins {', CARRIER ? 'get_pins {u_ts/' : 'get_pins {');     // carrier_top holds ts_top as u_ts
else if (ECHO) {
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
${files.filter((f) => f.endsWith('.v') || f.endsWith('.vhd')).map((f) => 'add_file ' + OUT + f.split('/').pop()).join('\n')}
add_file ${OUT}pins.cst
add_file ${OUT}c.sdc
set_option -synthesis_tool gowinsynthesis
set_option -output_base_name ${NAME}
set_option -verilog_std sysv2017
${TS ? 'set_option -vhdl_std vhd2008\n' : ''}set_option -top_module ${TOP}
set_option -use_sspi_as_gpio 1
${PLACE !== null ? 'set_option -place_option ' + PLACE + '\n' : ''}${design === 'sd' || TS ? 'set_option -ireg_in_iob 1\nset_option -oreg_in_iob 1\nset_option -ioreg_in_iob 1\nset_option -gen_sdf 1\n' : ''}set_option -use_ready_as_gpio 1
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
else if (!TS && !flags.includes('--gowin-only') && have('yosys') && have('nextpnr-himbaechel')) {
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
