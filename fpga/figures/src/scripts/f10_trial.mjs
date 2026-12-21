// F10 Gowin trial (ours, MIT; fpga/F10_BRIEF.md part 3; made from f9_trial.mjs). Synthesis only (gw_sh "run syn"), never a place-and-route, never in out/fpga/build/ts/ (F8's I6).
//   flock -w 7200 out/.heavy.lock node fpga/figures/src/scripts/f10_trial.mjs skeleton   the machine with F9's skeleton so far (the memory part, later the DMA), per-module cells (out/fpga/build/f10trial/skel/)
// As f8_trial.mjs: the sources come from the repository, the file list is the board build's.
"use strict";
import { mkdirSync, copyFileSync, writeFileSync, readFileSync, existsSync, rmSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { GOWIN } from '../../../tools.mjs';
const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const mode = process.argv[2];
const DEV = 'set_device GW2AR-LV18QN88C8/I7 -name GW2AR-18C -device_version C\n';
function run(OUT, NAME, tcl) {
  writeFileSync(OUT + 'run.tcl', tcl);
  const t0 = Date.now();
  const r = spawnSync(GOWIN, [OUT + 'run.tcl'], { cwd: OUT, encoding: 'utf8', env: process.env, timeout: 3000000 });
  writeFileSync(OUT + 'gw.log', (r.stdout || '') + (r.stderr || ''));
  console.log('Gowin: exit ' + r.status + ', ' + Math.round((Date.now() - t0) / 1000) + ' s');
  const html = OUT + 'impl/gwsynthesis/' + NAME + '_syn_resource.html';
  if (!existsSync(html)) { console.log('no synthesis report: see ' + OUT + 'gw.log'); process.exit(1); }
  const h = readFileSync(html, 'utf8').replace(/<[^>]+>/g, '|').replace(/\|\s*(\|\s*)+/g, '|').replace(/&nbsp;/g, ' ');
  writeFileSync(OUT + 'syn_modules.txt', h); console.log('per-module report text: ' + OUT + 'syn_modules.txt');
  return h;
}
if (mode === 'skeleton') {
  // the machine of build.mjs ts (HDMI sound, the same file list) built from the repository's sources into its own folder, synthesis only ("run syn"): the per-module cells and registers of the report
  const OUT = ROOT + 'out/fpga/build/f10trial/skel/'; rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true });
  for (const [cmd, args] of [['node', ['fpga/figures/src/scripts/stock_prep.mjs']], ['node', ['fpga/build/roms.mjs']], ['node', ['fpga/build/boot.mjs']], ['node', ['fpga/gen-board.mjs']], ['node', ['fpga/gen-keys.mjs']]]) {
    const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8' }); if (r.status !== 0) { console.error(cmd + ' ' + args.join(' ') + ' failed:\n' + r.stdout + r.stderr); process.exit(1); }
  }
  const R = ROOT + 'fpga/rtl/', B = ROOT + 'fpga/boards/tangnano20k/';
  const lsv = (d) => readdirSync(ROOT + d).filter((f) => f.endsWith('.v')).sort().map((f) => ROOT + d + f);
  const T80V = ['T80_Pack', 'T80_Reg', 'T80_MCode', 'T80_ALU', 'T80', 'T80s'].map((f) => ROOT + 'out/fpga/stock_t80/' + f + '.vhd');
  const jt = spawnSync('node', ['-e', "import('./fpga/sim/jt49.mjs').then(m=>console.log(JSON.stringify(m.jt49Files().files)))"], { cwd: ROOT, encoding: 'utf8' });
  const files = [...T80V, ...JSON.parse(jt.stdout), ...lsv('fpga/rtl/stock/'), ...lsv('fpga/rtl/board/'), R + 'ts_tmds.v', R + 'ts_hdmi.v', R + 'ts_hdmi_xs.v', R + 'ts_meas.v', R + 'ts_uart_tx.v', R + 'sd_res.vh', B + 'dvi_out.v', B + 'ts_phase.vh', B + 'ts_top.v'];
  for (const f of files) copyFileSync(f, OUT + f.split('/').pop());
  for (const f of ['ts_rom24k.v', 'ts_bootrom.v', 'ts_board_mem.v', 'ts_doubler.v', 'ts_report.v', 'ts_hidkeys.v', 'ts_keys.v', 'ts_readback.v']) { const p = OUT + f; writeFileSync(p, readFileSync(p, 'utf8').replaceAll('"out/fpga/', '"' + ROOT + 'out/fpga/')); }
  // --stamp HEX (F9 mid review): the report's 32-bit commit constant; Gowin's totals move by up to about 180 cells with it alone, so a delta is measured as the median over a few stamps
  const si = process.argv.indexOf('--stamp'), stamp = si > 0 ? process.argv[si + 1] : null;
  if (stamp !== null && !/^[0-9a-fA-F]{1,8}$/.test(stamp)) { console.error('--stamp takes up to 8 hex digits'); process.exit(2); }
  { const p = OUT + 'ts_top.v'; writeFileSync(p, '`define HDMI_AUDIO\n`define TS_DMA_ON 1\'b1\n' + (stamp !== null ? '`define TS_GIT 32\'h' + stamp + '\n' : '') + readFileSync(p, 'utf8')); }
  const PINS = process.env.F10_PINS_DIR ?? ROOT + 'out/fpga/build/ts/';      // the board build's pins.cst and c.sdc (a worktree has no out/fpga/build/ts: F10_PINS_DIR names the main checkout's)
  copyFileSync(PINS + 'pins.cst', OUT + 'pins.cst'); copyFileSync(PINS + 'c.sdc', OUT + 'c.sdc');
  const tcl = DEV + files.filter((f) => /\.(v|vhd)$/.test(f)).map((f) => 'add_file ' + OUT + f.split('/').pop()).join('\n') + '\nadd_file ' + OUT + 'pins.cst\nadd_file ' + OUT + 'c.sdc\nset_option -synthesis_tool gowinsynthesis\nset_option -output_base_name skel\nset_option -verilog_std sysv2017\nset_option -vhdl_std vhd2008\nset_option -top_module ts_top\nset_option -use_sspi_as_gpio 1\nset_option -ireg_in_iob 1\nset_option -oreg_in_iob 1\nset_option -ioreg_in_iob 1\nset_option -use_ready_as_gpio 1\nset_option -use_done_as_gpio 1\nset_option -use_cpu_as_gpio 1\nrun syn\n';
  const h = run(OUT, 'skel', tcl);
  console.log(h.split('\n').filter((l) => /ts_speed|ts_irq|ts_mapper|ts_dma|ts_gw|ts_doors|ts_gateway|ts_machine|ts_contend|ts_mem\b|ts_ports|ts_romctl|ts_keyframe|ts_keys|ts_board_mem|ts_sdram_port|ts_top|T80|Total|BSRAM|Register|LUT/i.test(l)).slice(0, 80).join('\n'));
}
