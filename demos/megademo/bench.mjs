#!/usr/bin/env node
// The HDL bench for 2068 Leap: the board's machine (fpga/sim/board/board_machine_top.v: the CPU, the SDRAM port,
// the SCLD 2) in Verilator, started where the loader has finished: the loader at $8000, the show's banks already in
// added memory (everything else there, and video memory, is noise), PC at $8006 with the part's number in A.
//   node demos/megademo/bench.mjs [--show proofs|NAME] [--part N[,M]] [--frames F]
// Only the parts asked for are built. It fails (exit 1) on a late line, on a part's declared figures (parts.mjs), and
// on a picture that should match the lab's and does not, or has no lab picture to match (run verify.mjs first).
// It is a copy of the machine bench, patched here and built under its own name (out/fpga/board/megademo); nothing of
// fpga/ is changed. The trace the bench normally follows is not used: the files it reads are written here.
"use strict";
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, renameSync } from 'node:fs';
import { execFile, execFileSync } from 'node:child_process';
import { build, HERE } from './build.mjs';
import { BANK_SIZE } from './layout.mjs';
import { writeRgb } from './lib/png.mjs';
import { figures, refName } from './checks.mjs';
import { ROOT, buildBench, toolsOk } from '../../fpga/sim/t80/lib.mjs';
import { jt49Files } from '../../fpga/sim/jt49.mjs';
import { boardMachineSource } from '../../fpga/sim/board/machine_build.mjs';
import { buildBoardBench, BOARD_OUT } from '../../fpga/sim/board/build.mjs';
import { makeHeader } from '../../fpga/sim/trace/format.mjs';
import { makeRoms } from '../../fpga/build/roms.mjs';
import { buildBoot } from '../../fpga/build/boot.mjs';

const ADDED = 224 * BANK_SIZE, ROWS_A_FRAME = 58688;

function patched() {
  let s = boardMachineSource(false, false, true);
  const rep = (a, b) => { if (s.split(a).length !== 2) throw new Error('bench source (megademo): ' + a.slice(0, 60) + ' not found once'); s = s.replace(a, () => b); };
  rep('#include "Vmachine.h"\n', '#include "Vmachine.h"\n#include "Vmachine___024root.h"\n');
  rep('static std::string scDump, scFrame;', `static std::string mdAdded, mdDumpFile, mdRgbFile; static FILE* mdIo = nullptr; static FILE* mdRgb = nullptr; static long mdRows = 0, mdDumpAt = 0, mdDumpLen = 0, mdEvery = 25, mdFirst = 0;
static std::vector<u8> mdA(640 * 480 * 3, 0), mdB(640 * 480 * 3, 0), mdPrevIdx(1280, 0), mdPrevStock(1280, 1); static int mdSel = 0, mdIoWas = 0; static uint32_t mdFrame = 0; static int mdLastLine = -1;
static void md_watch();
static std::string scDump, scFrame;`);
  rep('  scClk++;\n', '  scClk++;\n  md_watch();\n');
  rep('static void ev() {', `static void md_put(std::vector<u8>& v, size_t o, int idx, int stock) {
  uint32_t c;
  if (stock) { int n = idx & 15, on = (n & 8) ? 255 : 205; c = ((n & 2) ? on << 16 : 0) | ((n & 4) ? on << 8 : 0) | ((n & 1) ? on : 0); }
  else c = top->rootp->board_machine_top__DOT__u_sc__DOT__u_pal__DOT__pa[idx & 255];
  v[3 * o] = c >> 16; v[3 * o + 1] = c >> 8; v[3 * o + 2] = c;
}
static void md_watch() {
  const int pins = top->dbg_pins, io = (pins & 8) && (pins & 2);
  if (io && !mdIoWas) {
    const int port = top->dbg_a & 255, v = top->dbg_do;
    if (port == 0x27) mdSel = v;
    else if (mdIo && ((port == 0x2F && (mdSel == 0x88 || mdSel == 0x08)) || port == 0xFE)) fprintf(mdIo, "%ld %d %d %d %d\\n", scClk, port == 0xFE ? 0xFE : mdSel, v, (int)top->so_line, (int)top->so_col);
  }
  mdIoWas = io;
  // reads of $66 (the line): the first read that gives a new number, with where the beam was when it ended
  static int rd = 0, rdv = 0, last66 = -1;
  if ((pins & 8) && (pins & 1) && (top->dbg_a & 255) == 0x2F && mdSel == 0x66) { rd = 1; rdv = top->dbg_di; }
  else if (rd) { rd = 0; if (rdv != last66) { last66 = rdv; if (mdIo) fprintf(mdIo, "%ld %d %d %d %d\\n", scClk, 0x66, rdv, (int)top->so_line, (int)top->so_col); } }
  if (!mdRgb || !top->so_valid) return;
  const int l = top->so_line, c = top->so_col;
  if (l == 16 && mdLastLine != 16) {
    if (mdFrame >= (uint32_t)mdFirst && mdFrame % mdEvery == 0) { fwrite(&mdFrame, 4, 1, mdRgb); fwrite(mdA.data(), 1, mdA.size(), mdRgb); fwrite(mdB.data(), 1, mdB.size(), mdRgb); }
    mdFrame++;
  }
  mdLastLine = l;
  if (c < 64 || c >= 704) return;
  const int x = c - 64, two = top->so_two, sub = two ? top->so_sub : 0;
  // A: the palette as it is when the pixel leaves the SCLD 2. B: one line later, as the board's line doubler looks it up.
  for (int r = sub; r <= (two ? sub : 1); r++) {
    const size_t at = (size_t)x + 640 * r;
    if (l >= 16 && l < 256) md_put(mdA, (size_t)(l - 16) * 1280 + at, top->so_idx, top->so_stock);
    if (l >= 17 && l <= 256) md_put(mdB, (size_t)(l - 17) * 1280 + at, mdPrevIdx[at], mdPrevStock[at]);
    mdPrevIdx[at] = top->so_idx; mdPrevStock[at] = top->so_stock;
  }
}
static void ev() {`);
  rep('    else if (a == "--sc-fill")', `    else if (a == "--md-added" && i + 1 < argc) { mdAdded = argv[++i]; }
    else if (a == "--md-rows" && i + 1 < argc) { mdRows = atol(argv[++i]); }
    else if (a == "--md-io" && i + 1 < argc) { mdIo = fopen(argv[++i], "w"); if (!mdIo) return 2; }
    else if (a == "--md-rgb" && i + 3 < argc) { mdRgb = fopen(argv[++i], "wb"); mdFirst = atol(argv[++i]); mdEvery = atol(argv[++i]); if (!mdRgb) return 2; }
    else if (a == "--md-dump" && i + 3 < argc) { mdDumpAt = strtol(argv[++i], nullptr, 0); mdDumpLen = strtol(argv[++i], nullptr, 0); mdDumpFile = argv[++i]; }
    else if (a == "--sc-fill")`);
  rep('  size_t N = (jr.size() - hr) / ROW_BYTES;', '  if (mdRows) jr.resize(hr + (size_t)mdRows * ROW_BYTES, 0);\n  size_t N = (jr.size() - hr) / ROW_BYTES;');
  rep('  top->sc_fill_we = 0; if (scFill)', `  if (!mdAdded.empty()) { std::vector<u8> a = slurp(mdAdded); auto& mem = top->rootp->board_machine_top__DOT__model__DOT__mem;
    for (size_t n = 0; n + 3 < a.size(); n += 4) mem[(3u << 19) | (n >> 2)] = get32(a.data() + n); }
  top->sc_fill_we = 0; if (scFill)`);
  rep('  std::vector<u8> ramend(49152);\n', `  if (mdIo) fclose(mdIo);
  if (mdRgb) fclose(mdRgb);
  if (!mdDumpFile.empty()) { FILE* f = fopen(mdDumpFile.c_str(), "wb"); if (!f) return 2; auto& mem = top->rootp->board_machine_top__DOT__model__DOT__mem;
    for (long n = mdDumpAt; n < mdDumpAt + mdDumpLen; n++) fputc((mem[(3u << 19) | (n >> 2)] >> (8 * (n & 3))) & 255, f); fclose(f); }
  std::vector<u8> ramend(49152);\n`);
  // without register reading there is nothing to record, and the rows written out are not wanted
  s = s.split('if (newrec) { outRecs.resize').join('if (newrec && !noregs) { outRecs.resize');
  s = s.replace('        if (newrec) {\n          outRecs.resize', '        if (newrec && !noregs) {\n          outRecs.resize');
  rep('fwrite(outRows.data(), 1, outRows.size(), f); ', '');
  return s;
}

export async function buildMdBench(log = () => {}) {
  if (!toolsOk()) throw new Error('the FPGA tools are not installed');
  execFileSyncQuiet();
  await makeRoms(); await buildBoot();
  const { verilog } = await buildBench();
  const dir = BOARD_OUT + 'megademo/';
  mkdirSync(dir, { recursive: true });
  const cpp = dir + 'md_bench.cpp', source = patched();
  let old = null;
  try { old = readFileSync(cpp, 'utf8'); } catch { /* the first time */ }
  if (old !== source) { writeFileSync(cpp + '.' + process.pid, source); renameSync(cpp + '.' + process.pid, cpp); }      // another builder's bench may be reading it
  const rtl = (d) => readdirSync(ROOT + d).filter((f) => f.endsWith('.v')).sort().map((f) => d + f);
  const board = ['ts_rom24k', 'ts_bootrom', 'ts_board_mem', 'ts_gw', 'ts_dma', 'ts_dma_mv', 'ts_doors', 'ts_gateway', 'ts_ay2', 'ts_visit', 'ts_store', 'ts_uart_rx', 'ts_net', 'ts_mouseport', 'ts_sdram_port', 'ts_sdram'].map((n) => 'fpga/rtl/board/' + n + '.v');
  const jt = jt49Files();
  const files = [verilog, ...rtl('fpga/rtl/stock/'), ...jt.files, ...board, 'fpga/sim/sd_model.v', 'fpga/sim/board/board_machine_top.v', ...rtl('fpga/rtl/scld2/')];
  const { exe } = await buildBoardBench({ name: 'megademo', top: 'board_machine_top', prefix: 'Vmachine', files, cpp,
    extra: [...jt.inputs, ...rtl('fpga/rtl/stock/').map((f) => ROOT + f), ROOT + 'fpga/sim/machine/machine_bench.cpp'],
    defines: ['TRACE_BENCH', 'BOARD_BENCH', 'SCLD2_SIM'], args: ['-Wno-WIDTH', '-MAKEFLAGS', 'OPT_FAST=-O3', '-MAKEFLAGS', 'OPT_SLOW=-O1'] }, { log });
  return exe;
}
function execFileSyncQuiet() { execFileSync(process.execPath, [ROOT + 'fpga/ucasm.mjs'], { cwd: ROOT, stdio: 'ignore' }); }

// one run: part `part` (1 up) of the build `made` for `frames` frames. Returns the printed figures, the port log, the frames.
export async function run(exe, made, { part = 1, frames = 60, every = 25, first = 0, dumpBank = 8 } = {}) {
  const dir = made.gen + 'bench-' + part + '/';
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  const p = dir + 'j';
  const head = (kind, extra = {}) => makeHeader({ format: 'ts2068-trace', version: 1, kind, side: 'js', scenario: 'md', frames, startTick: 0, ticksPerRow: 8, frameTicks: 469504, firstFrameStart: 0, speed: 1,
    contention: 'measured', irqHold: 32, roms: [], commit: 'x', options: '', ...extra });
  writeFileSync(p + '.rows', head('rows', { machine: { f4: '00', ff: '00', border: '00', flash: '00', aySel: '00', ayRegs: '', vt0: 0, irq: 0 } }));
  const rec = Buffer.alloc(36);
  rec.writeUInt16LE(0x8006, 6); rec.writeUInt16LE(0x7FF0, 8); rec.writeUInt16LE((part - 1) << 8, 10);
  writeFileSync(p + '.ins', Buffer.concat([head('ins'), rec]));
  const ram = Buffer.alloc(49152);
  ram.set(made.loader.bytes, 0x4000);
  writeFileSync(p + '.ram', Buffer.concat([head('ram'), ram]));
  writeFileSync(p + '.inputs', head('inputs'));
  const added = Buffer.alloc(ADDED);
  for (let i = 0; i < ADDED; i++) added[i] = (i * 31 + (i >> 7) * 17 + 0x5A) & 255;
  for (const [n, bytes] of made.banks) added.set(bytes, n * BANK_SIZE);
  writeFileSync(dir + 'added.bin', added);
  const cmd = Buffer.alloc(0x10000 + readFileSync(ROOT + 'roms/commands.bin').length);
  cmd.set(readFileSync(ROOT + 'roms/commands.bin'), 0x10000);
  writeFileSync(dir + 'cmd.b2', cmd.subarray(0, 0x18000));
  const args = [p, dir + 'h', '--replay', 'none', '--hdl-ports', 'all', '--mach-edge', '0', '--banks', '5', '--bank2', dir + 'cmd.b2', '--mem', '1', '--dma', '1', '--speed', '8',
    '--sc-dump', dir + 'sc', '--sc-fill', '--no-regs', '--md-rows', String(frames * ROWS_A_FRAME), '--md-added', dir + 'added.bin', '--md-io', dir + 'io.txt',
    '--md-rgb', dir + 'rgb', String(first), String(every), '--md-dump', String(dumpBank * BANK_SIZE), String(BANK_SIZE), dir + 'bank'];
  const t0 = Date.now();
  const out = await new Promise((resolve, reject) => execFile(exe, args, { cwd: ROOT, maxBuffer: 1 << 26 }, (e, so, se) => (e ? reject(new Error('bench: ' + so.slice(-2000) + se.slice(-2000))) : resolve(so))));
  const num = (re) => { const m = re.exec(out); return m ? +m[1] : NaN; };
  const FRAME = 640 * 480 * 3, rgb = readFileSync(dir + 'rgb'), pictures = [];
  for (let at = 0; at + 4 + 2 * FRAME <= rgb.length; at += 4 + 2 * FRAME) pictures.push({ frame: rgb.readUInt32LE(at), lab: rgb.subarray(at + 4, at + 4 + FRAME), board: rgb.subarray(at + 4 + FRAME, at + 4 + 2 * FRAME) });
  const io = readFileSync(dir + 'io.txt', 'utf8').split('\n').filter(Boolean).map((l) => l.split(' ').map(Number));
  const bank = readFileSync(dir + 'bank');
  for (const f of ['added.bin', 'j.rows', 'rgb', 'h.ins']) rmSync(dir + f, { force: true });
  return { out, dir, secs: (Date.now() - t0) / 1000, late: num(/SCLD late (\d+)/), mvLate: num(/MVFLAGS late (\d+)/), mvBad: num(/MVFLAGS late \d+ bad (\d+)/), unfinished: num(/SCSPR unfinished (\d+)/), pictures, io, bank,
    word: (at) => bank.readUInt16LE(at), result: (at) => bank.readUInt16LE(0x1D00 + at) };
}
export const savePicture = (rgb, path) => writeRgb(path, rgb, 640, 480);

// how much of the picture area (and of the whole frame) is the same in two 640 x 480 pictures, in percent
export function same(a, b) {
  let inside = 0, all = 0;
  for (let y = 0; y < 480; y++) for (let x = 0; x < 640; x++) {
    const at = 3 * (640 * y + x), eq = [0, 1, 2].every((i) => Math.abs(a[at + i] - b[at + i]) < 9);
    if (eq) { all++; if (x >= 64 && x < 576 && y >= 48 && y < 432) inside++; }
  }
  return { picture: 100 * inside / (512 * 384), frame: 100 * all / (640 * 480) };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf(n); return i < 0 ? d : args[i + 1]; };
  const showName = opt('--show', 'leap'), parts = String(opt('--part', 1)).split(',').map(Number), frames = +opt('--frames', 60);
  const builds = parts.map((part) => build(showName, { part, log: console.log }));       // each part built alone
  const exe = await buildMdBench(console.log);
  mkdirSync(HERE + 'shots', { recursive: true });
  let failed = 0;
  await Promise.all(builds.map(async (made) => {                     // one run a part, side by side
    const r = await run(exe, made, { part: 1, frames, every: +opt('--every', 25), first: +opt('--first', 1) });
    const name = refName(made, 0), c = made.parts[0].spec.checks, fails = [], lines = [];
    const begin = (r.word(0x1C04) + made.parts[0].skip) & 0xFFFF, now = r.word(0x1C00);
    if (begin !== made.starts[0].frame) fails.push('ran past the part\'s end: fewer --frames');
    const f = figures(c, r.result, now - begin, { budgets: true });
    fails.push(...f.fails);
    for (const [what, v] of [['engine late lines', r.late], ['mover late', r.mvLate], ['mover bad', r.mvBad], ['sprite lines unfinished', r.unfinished]]) if (v !== 0) fails.push(what + ' ' + v);
    for (const pic of r.pictures) savePicture(pic.board, HERE + 'shots/bench-' + name + '-f' + pic.frame + '.png');
    if (!r.pictures.length) fails.push('no picture was taken: --frames, --every, --first');
    if (c.same === false) lines.push('  not compared with the lab: the part moves (same: false)');
    else {
      let lab = null;
      try { lab = readFileSync(HERE + 'shots/' + name + '.rgb'); } catch { fails.push('no lab picture shots/' + name + '.rgb to compare with: run verify.mjs for this build first'); }
      for (const pic of lab ? r.pictures : []) {
        const board = same(lab, pic.board).picture;
        lines.push('  frame ' + pic.frame + ' against the lab: ' + board.toFixed(2) + '% of the picture');
        if (!(board >= c.same)) fails.push('frame ' + pic.frame + ' is ' + board.toFixed(2) + '% the lab\'s picture, ' + c.same + '% wanted');
      }
    }
    console.log(name + ': ' + frames + ' frames in ' + r.secs.toFixed(0) + ' s; ' + f.text + '; engine late ' + r.late + ', mover late ' + r.mvLate + ' bad ' + r.mvBad + ', sprite lines unfinished ' + r.unfinished
      + '\n' + lines.join('\n'));
    for (const fail of fails) console.log('FAIL: ' + name + ': ' + fail);
    failed += fails.length;
  }));
  console.log(failed ? failed + ' checks failed' : 'all checks passed');
  process.exitCode = failed ? 1 : 0;
}
