// The connected stage's skeleton, synthesised alone (ours, MIT; fpga/SCLD2_CONNECT_BRIEF.md 7 part C3, F-156 (2)). Not a test. Builds w_scld2c (scld2_conn with the engine, scld2_regs, scld2_pal, scld2_rec, scld2_disp) with Gowin
// (synthesis, place and route) once per stamp and prints the per-module rows (own cells = LUT + ALU + 6 x RAM16, medians of the stamps) against the limits, the engine and wrapper rows apart (the engine included, and the new files
// alone: both printed), the figures of place and route, and the projection against 95% of the slices.
//   flock -w 7200 /home/charlie.day/Projects/2068-Hardware-IDE/out/.heavy.lock node fpga/figures/src/scripts/scld2c_build.mjs [--stamps 11111111,A1B2C3D4,5EED0003]
"use strict";
import { mkdirSync, copyFileSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { GOWIN } from '../../../tools.mjs';

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url)), S = ROOT + 'fpga/figures/src/scripts/', R = ROOT + 'fpga/rtl/scld2/';
const argv = process.argv.slice(2), STAMPS = (argv.includes('--stamps') ? argv[argv.indexOf('--stamps') + 1] : '11111111,A1B2C3D4,5EED0003').split(',');
const FILES = ['scld2_conn.v', 'scld2_ebuf.v', 'scld2_engine.v', 'scld2_front.v', 'scld2_cover.v', 'scld2_pace.v', 'scld2_mc.v', 'scld2_mc_rom.v', 'scld2_mc_seq.v', 'scld2_mc_alu.v', 'scld2_mc_mem.v', 'scld2_mc_data.v', 'scld2_mc_word.v', 'scld2_regs.v', 'scld2_pal.v', 'scld2_rec.v', 'scld2_motion.v', 'scld2_disp.v', 'scld2_spr.v', 'scld2_watch.v'];
const LIMITS = { u_regs: 210, u_disp: 410, u_rec: 100, u_conn: 180 }, TOTAL = 880;
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };

function build(stamp) {
  const NAME = 'scld2c', TAG = '_' + stamp.toLowerCase(), OUT = ROOT + 'out/fpga/build/' + NAME + TAG + '/';
  const REUSE = argv.includes('--reuse') && existsSync(OUT + 'impl/pnr/' + NAME + '.rpt.txt');       // --reuse: read the figures of a finished build again
  if (!REUSE) rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  if (!REUSE) {
  const uc = spawnSync('node', [ROOT + 'fpga/ucasm.mjs'], { cwd: ROOT, encoding: 'utf8' }); if (uc.status !== 0) { console.log(uc.stdout + uc.stderr); process.exit(1); }
  copyFileSync(ROOT + 'out/fpga/engine2/ucode.hex', OUT + 'ucode.hex'); copyFileSync(ROOT + 'out/fpga/engine2/ucode_b.hex', OUT + 'ucode_b.hex');
  let tcl = 'set_device GW2AR-LV18QN88C8/I7 -name GW2AR-18C -device_version C\n';
  for (const f of FILES) { writeFileSync(OUT + f, readFileSync(R + f, 'utf8').replaceAll('"out/fpga/engine2/ucode.hex"', '"' + OUT + 'ucode.hex"').replaceAll('"out/fpga/engine2/ucode_b.hex"', '"' + OUT + 'ucode_b.hex"')); tcl += 'add_file ' + OUT + f + '\n'; }
  writeFileSync(OUT + 'w_scld2c.v', '`define W_STAMP 32\'h' + stamp + '\n' + readFileSync(S + '../w_scld2c.v', 'utf8')); tcl += 'add_file ' + OUT + 'w_scld2c.v\n';
  copyFileSync(S + '../engine.cst', OUT + 'engine.cst'); copyFileSync(S + 'engine_gowin.sdc', OUT + 'engine_gowin.sdc'); tcl += 'add_file ' + OUT + 'engine.cst\nadd_file ' + OUT + 'engine_gowin.sdc\n';
  tcl += 'set_option -synthesis_tool gowinsynthesis\nset_option -output_base_name ' + NAME + '\nset_option -verilog_std sysv2017\nset_option -top_module w_scld2c\nset_option -use_sspi_as_gpio 1\nset_option -gen_text_timing_rpt 1\nrun all\n';
  writeFileSync(OUT + 'run.tcl', tcl);
  }
  const t0 = Date.now(), r = REUSE ? { status: 0 } : spawnSync(GOWIN, [OUT + 'run.tcl'], { cwd: OUT, encoding: 'utf8', env: process.env, timeout: 1500000 });
  if (!REUSE) writeFileSync(OUT + 'gw.log', (r.stdout || '') + (r.stderr || ''));
  const rpt = OUT + 'impl/pnr/' + NAME + '.rpt.txt', tr = OUT + 'impl/pnr/' + NAME + '.tr', html = OUT + 'impl/gwsynthesis/' + NAME + '_syn_resource.html';
  if (r.status !== 0 || !existsSync(rpt) || !existsSync(html)) { console.log('stamp ' + stamp + ': no report, see ' + OUT + 'gw.log'); process.exit(1); }
  const t = readFileSync(rpt, 'utf8'), g = (re) => re.exec(t)?.[1], trt = readFileSync(tr, 'utf8');
  const fm = trt.split('\n').map((l) => /^\s+\d+\s+(\S+)\s+([\d.]+)\(MHz\)\s+([\d.]+)\(MHz\)\s+(\d+)/.exec(l)).filter(Boolean).map((m) => ({ clk: m[1], fmax: +m[3] }));
  const h = readFileSync(html, 'utf8').replace(/<[^>]+>/g, '|').replace(/\|\s*(\|\s*)+/g, '|').replace(/&nbsp;/g, ' '); writeFileSync(OUT + 'syn_modules.txt', h);
  const rows = {}, re = /(?:--|\|)([A-Za-z_0-9]+)\s+\([^)]*\)\|([-\d]+)\|([-\d]+)\|([-\d]+)\|([-\d]+)\|([-\d]+)\|([-\d]+)\|([-\d]+)\|/g; let m; const n = (x) => (x === '-' ? 0 : +x);
  while ((m = re.exec(h))) rows[m[1]] = { reg: n(m[2]), alu: n(m[3]), lut: n(m[4]), bsram: n(m[6]), ssram: n(m[7]), cells: n(m[4]) + n(m[3]) + 6 * n(m[7]) };
  const cap = +(/CLS\s+\|\s+\d+\/(\d+)/.exec(t)?.[1] ?? 10368);
  return { stamp, secs: Math.round((Date.now() - t0) / 1000), rows, logic: +g(/Logic\s+\|\s+(\d+)\//), reg: +g(/Register\s+\|\s+(\d+)\//), slices: +g(/CLS\s+\|\s+(\d+)\//), cap, bsram: +g(/BSRAM\s+\|\s+(\d+)\//), fmax: fm,
    setup: +/Numbers of Setup Violated Endpoints>:(\d+)/.exec(trt)?.[1], hold: +/Numbers of Hold Violated Endpoints>:(\d+)/.exec(trt)?.[1], dir: OUT };
}
const res = STAMPS.map((s) => { const b = build(s); console.log('stamp ' + s + ': Gowin ' + b.secs + ' s; logic ' + b.logic + ', registers ' + b.reg + ', slices ' + b.slices + ' of ' + b.cap + ', block RAM ' + b.bsram + ', Fmax ' + b.fmax.map((f) => f.clk + ' ' + f.fmax + ' MHz').join(' | ') + ', violations setup ' + b.setup + ' hold ' + b.hold); return b; });
const names = Object.keys(res[0].rows);
console.log('\nper module, own cells (LUT + ALU + 6 x RAM16) by stamp and the median; registers; block RAM:');
const med = {};
for (const nm of names) { const c = res.map((b) => b.rows[nm]?.cells ?? 0); med[nm] = median(c); console.log('  ' + nm.padEnd(10) + c.join(' / ') + '  median ' + med[nm] + '  registers ' + res.map((b) => b.rows[nm]?.reg ?? 0).join(' / ') + '  BSRAM ' + res.map((b) => b.rows[nm]?.bsram ?? 0).join('/')); }
// the engine = u_e2 and everything below it; the new files = u_conn, u_regs, u_pal, u_rec, u_disp
const NEW = ['u_conn', 'u_regs', 'u_pal', 'u_rec', 'u_disp'], newTot = res.map((b) => NEW.reduce((a, k) => a + (b.rows[k]?.cells ?? 0), 0)), eng = res.map((b) => Object.entries(b.rows).filter(([k]) => !NEW.includes(k) && k !== 'w_scld2c').reduce((a, [, v]) => a + v.cells, 0));
console.log('\nthe new files alone (engine as a black box): ' + newTot.join(' / ') + ', median ' + median(newTot) + ' against the limit ' + TOTAL + (median(newTot) <= TOTAL ? ': MET' : ': OVER'));
console.log('the engine included (u_e2 and below, every other row): ' + eng.join(' / ') + ', median ' + median(eng) + '; the whole w_scld2c PnR logic ' + res.map((b) => b.logic).join(' / ') + ', median ' + median(res.map((b) => b.logic)));
let over = 0;
for (const [k, lim] of Object.entries(LIMITS)) { const v = med[k]; const ok = v <= lim; if (!ok) over++; console.log('  ' + k + ': median ' + v + ' against ' + lim + (ok ? ' MET' : ' OVER')); }
if (median(newTot) > TOTAL) over++;
const fmin = Math.min(...res.flatMap((b) => b.fmax.map((f) => f.fmax))); console.log('Fmax, the lowest of every clock in every stamp: ' + fmin + ' MHz; violations: ' + res.map((b) => b.setup + '/' + b.hold).join(', '));
// the projection (E): F10's machine as then known + CS's engine + C3's rows + the C6 rows at their limits, slices at 0.49 to 0.62 a cell for the added logic against 95% of the slices
const MACHINE = 11484, ENGINE = median(eng), C6 = 90 + 200 + 300, added = ENGINE + median(newTot) + C6, cap = res[0].cap, base = Math.round(MACHINE * 8836 / 14544);
console.log('\nprojection (E): machine ' + MACHINE + ' cells (F10 part 3, median) + engine ' + ENGINE + ' + new files ' + median(newTot) + ' + C6 rows at their limits ' + C6 + ' = ' + (MACHINE + added) + ' cells; the machine alone at the M0 ratio 0.607 slices a cell = ' + base + ' slices, the added ' + added + ' cells at 0.49 to 0.62 = ' + Math.round(added * 0.49) + ' to ' + Math.round(added * 0.62) + ' slices');
console.log('  total slices ' + (base + Math.round(added * 0.49)) + ' to ' + (base + Math.round(added * 0.62)) + ' of ' + cap + ' = ' + (100 * (base + added * 0.49) / cap).toFixed(1) + '% to ' + (100 * (base + added * 0.62) / cap).toFixed(1) + '%, against 95% = ' + Math.round(0.95 * cap) + ' slices');
console.log(over ? '\nOVER A LIMIT: write fpga/stuck/C-n.md and stop' : '\nevery C3 limit met');
process.exit(0);
