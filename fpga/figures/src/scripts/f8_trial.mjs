// F8 Gowin trials (ours, MIT; fpga/F8_BRIEF.md parts 0 and 1). Synthesis only (gw_sh "run syn"), never a place-and-route, never in out/fpga/build/ts/.
//   flock -w 7200 out/.heavy.lock node fpga/figures/src/scripts/f8_trial.mjs rom9      part 0: the 9-bit ROM trial (out/fpga/build/f8trial/rom9/)
//   flock -w 7200 out/.heavy.lock node fpga/figures/src/scripts/f8_trial.mjs skeleton part 1: the machine with F8's skeleton, per-module cells (out/fpga/build/f8trial/skel/)
// The skeleton copies out/fpga/build/ts/'s file list (run.tcl) but takes the sources from the repository (fpga/rtl, fpga/boards, fpga/vendor), so it never needs the board's folder to be current.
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
if (mode === 'rom9') {
  const OUT = ROOT + 'out/fpga/build/f8trial/rom9/'; rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true });
  const doors = [0x0D31, 0x1A73, 0x1A76, 0x0008, 0x2AAD, 0x2AB0, 0x146C, 0x1472, 0x146E, 0x1A45, 0x25C8, 0x25D4, 0x3D00, 0x3D03, 0x3D06, 0x13CD, 0x0068, 0x00FC, 0x01AB, 0x0236, 0x0238, 0x086B, 0x0898, 0x0055];
  const home = readFileSync(ROOT + 'roms/ts2068-0.rom'), ex = readFileSync(ROOT + 'roms/ts2068-1.rom');
  const hex = (b, tags) => Array.from(b, (v, i) => (v | (tags.has(i) ? 0x100 : 0)).toString(2).padStart(9, '0')).join('\n') + '\n';
  writeFileSync(OUT + 'home9.bin', hex(home, new Set(doors))); writeFileSync(OUT + 'exrom9.bin', hex(ex, new Set([0x0000, 0x0001])));
  copyFileSync(ROOT + 'fpga/sim/board/rom9_trial.v', OUT + 'rom9_trial.v');
  const h = run(OUT, 'rom9', DEV + 'add_file ' + OUT + 'rom9_trial.v\nset_option -synthesis_tool gowinsynthesis\nset_option -output_base_name rom9\nset_option -verilog_std sysv2017\nset_option -top_module rom9_trial\nset_option -use_sspi_as_gpio 1\nset_option -gen_text_timing_rpt 1\nrun syn\n');
  console.log(h.split('\n').filter((l) => /MODULE NAME|rom9_trial|BSRAM|RAM16|SSRAM|LUT/i.test(l)).slice(0, 30).join('\n'));
  const log = readFileSync(OUT + 'gw.log', 'utf8').split('\n').filter((l) => /BSRAM|SSRAM|RAM16|Block RAM|WARN|ERROR/i.test(l)).slice(0, 30); console.log(log.join('\n'));
}
