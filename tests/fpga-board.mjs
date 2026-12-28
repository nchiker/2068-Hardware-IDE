// F5 (fpga/F5_BRIEF.md): the stock machine on the Tang Nano 20K. One file, one part a unit: node tests/fpga-board.mjs <gen | sdram | mem | memmix | video | keys | audio | report | tape | tapeplay | top | boot | programs>
// (a part is added here when it is built). Exit 77 when the HDL tools are missing, for the parts that need them.
//
// sdram (Verilator, about 10 s warm): the SDRAM port and controller (fpga/rtl/board/ts_sdram*.v) on fpga/sim/sd_model.v with F-34's defaults, two clocks (fpga/sim/board/sdram_bench.cpp): a CPU model at 1x for
// 200,000 T-states with the machine edge on each of the 4 SDRAM edges, the second user's 4,096 accesses of bank 1 at the same time, a machine-reset window; byte lanes; a planted fault; the power-up commands.
// mem, memmix (Verilator; F4's machine bench with the board's memory, fpga/sim/board/machine_build.mjs): ts_machine with the ROM in block RAM and the RAM in the SDRAM (through the port and sd_model.v),
// compared with the JS machine row by row as fpga-stock-mem does. mem: boot 5 frames and paging 3 frames, each with the SDRAM clock's alignment to the machine's first edge 0 and 2, the RAM at the end equal,
// planted ROM and RAM bytes found, and the --ram bram build boots 5 frames equal. memmix: int-mix 20 frames. (Split so that each unit stays under 30 s.)
// keys (Verilator, about 20 s): ts_keys (two serial pins, frame parsers, the table lookup, the membrane scanner) on fpga/sim/board/keys_bench.cpp: every usage of the table with no modifier, Shift and Ctrl, six keys at once, release,
// both pins at once (the AND) and a frame split across the pins, the developer frames and the tape frames from either pin, bytes at 115200 x 0.98 and x 1.02, the membrane (a resistor model of the 40-key matrix with ghosting), planted: two columns swapped.
// audio (Verilator, about 15 s): ts_audio on fpga/sim/board/audio_bench.cpp, decoded as the amplifier would: LRCLK and BCLK edge spacing, 16 bits in 32-bit slots with the MSB one BCLK after the LRCLK edge, both slots equal, the level of
// a speaker, MIC, tape and AY square wave and their mixes against the formula of core/sound.js and the worklet, the DC block, no overflow at the largest input, PA enable; planted: the dividers at 639 and 9.
// report (Verilator, about 60 s): the crystal side of the board (ts_board_rst: clock check at 28.224 MHz +-0.1% against the crystal with a 1 ms gate, locks, run, LED 3, S1 with either idle level, resets) and the report chain (ts_readback:
// every line 32 characters, every field equal to its value, per-second figures, CLOCK BAD with the SET line, the screen dump of a display RAM filled by the backdoor, 13,824 bytes) on report_top.v with the crystal and the machine clock as
// independent clocks; the frame CRC in 'video'. Planted: a clock check with the upper limit 28.3 MHz.
// tape (Verilator): a TAP sent as developer frames (57 AB 82 n data sum) through ts_uart_rx and ts_keyframe into ts_tape and the SDRAM port with the chip model, read back through the second user; LEN and SUM; a bad sum counted and the
// resend; 66,000 bytes through the serial pin (the UART divisor shortened) with LEN and SUM. tapeplay: ts_tape's EAR edges for a header and a data block (31.9 million T-states) against the simulator's player (core/tsrun/tape.js), every edge within
// 1 T-state, the pauses, stop and play again. Planted: the pause shortened by 1,000 T-states. tapeplay also plays a tape of exactly 1 MB to its end (tape1m_bench.cpp).
// carrier (Verilator): the friend's carrier board's top (carrier_top.v): lint around ts_top, and a simulation around a stand-in of a key frame on pin 42 and the reset button on pin 73.
// gen (Node only, a few seconds): the generated tables of part 0. The ROM hex reads back to the files byte for byte; every key-table entry equals the simulator's chord for that key and shift
// (the generator drives createPcKeyboard; this test builds its reference from the exported maps, a second route to the same chords) and 22 entries written out by hand agree; the palette equals
// PALETTE; every pin of ts.cst is in the table of brief 4.3, none twice, none of the pins kept free; the report template's lines are 32 characters. Planted: a key table with one wrong entry,
// a table with one pin twice and a template line one character long are each found (a check that cannot fail would pass nothing).
"use strict";
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { PALETTE } from '../core/scld.js';
import { MATRIX_KEY, NAMED_KEYS, STOCK_SYMBOLS } from '../app/pc-keyboard.js';
import { makeRoms, HOME_BYTES, EXROM_BYTES } from '../fpga/build/roms.mjs';
import { makeTable, keysFrom, USAGES, TABLE_SIZE, tableHex, writeTable, CS, SS } from '../fpga/gen-keys.mjs';
import { paletteHex, reportTemplate, REPORT_LINES, SET_LINE, LINE_WIDTH, CST_FILE, PHASE_FILE, CARRIER_CST_FILE, phaseText } from '../fpga/gen-board.mjs';
import { PINS, NOT_USED, SD_PHASE, pinsOf, cstText, carrierCstText } from '../fpga/boards/tangnano20k/pins.mjs';
import { spawnSync } from 'node:child_process';
import { have, tool, env } from '../fpga/tools.mjs';
import { buildBoardBench } from '../fpga/sim/board/build.mjs';
import { buildBoardMachine } from '../fpga/sim/board/machine_build.mjs';
import { traceCached } from '../fpga/sim/trace/js-trace.mjs';
import { compare, exitCodeOf } from '../fpga/sim/trace/compare.mjs';
import * as F from '../fpga/sim/trace/format.mjs';
import { toolsOk } from '../fpga/sim/t80/lib.mjs';
import * as H from '../fpga/hdmi-ref.mjs';
import { mkdirSync, copyFileSync, writeFileSync, existsSync } from 'node:fs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PARTS = ['carrier', 'gen', 'sdram', 'mem', 'memmix', 'video', 'palette', 'keys', 'audio', 'report', 'tape', 'tapeplay', 'tapeauto', 'top', 'boot', 'programs', 'hdmi'];
const part = process.argv[2];
if (!PARTS.includes(part)) { console.error('usage: node tests/fpga-board.mjs <' + PARTS.join('|') + '>   (the other parts of the brief are not built yet)'); process.exit(2); }
let failed = 0;
const fail = (m) => { failed++; console.log('FAIL: ' + m); };
const t0 = Date.now();

if (part === 'top') {
  // the board top: Verilator lint of ts_top with stand-ins for the Gowin primitives (every port of every block connected, widths agreeing), and the generated constraint file against the top's ports. The Gowin run itself is a check, not a unit (PLAN rule 5).
  if (!have('verilator')) { console.log('NOT RUN: Verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
  await import('node:child_process'); const gen = spawnSync('node', ['fpga/gen-board.mjs'], { cwd: ROOT, encoding: 'utf8' }); if (gen.status !== 0) fail('gen-board.mjs: ' + gen.stderr);
  const { buildBench } = await import('../fpga/sim/t80/lib.mjs'), { jt49Files } = await import('../fpga/sim/jt49.mjs'); const { verilog } = await buildBench({ log: () => {} });          // the T80 as Verilog (GHDL), the JT49 with its patches: the same sources the F4 benches use
  const { readdirSync } = await import('node:fs'); const fl = (d) => readdirSync(ROOT + d).filter((f) => f.endsWith('.v')).sort().map((f) => ROOT + d + f);
  const args = ['--lint-only', '-Wall', '-Wno-fatal', '--top-module', 'ts_top', '-I' + ROOT + 'fpga/rtl', '-I' + ROOT + 'fpga/boards/tangnano20k', ROOT + 'fpga/sim/board/gowin_stubs.v', verilog.startsWith('/') ? verilog : ROOT + verilog, ...jt49Files().files.map((f) => (f.startsWith('/') ? f : ROOT + f)), ...fl('fpga/rtl/stock/'), ...fl('fpga/rtl/board/'), ...fl('fpga/rtl/scld2/'), ROOT + 'fpga/rtl/ts_tmds.v', ROOT + 'fpga/rtl/ts_hdmi.v', ROOT + 'fpga/rtl/ts_meas.v', ROOT + 'fpga/rtl/ts_uart_tx.v', ROOT + 'fpga/boards/tangnano20k/dvi_out.v', ROOT + 'fpga/boards/tangnano20k/ts_top.v'];
  // the default build, then the --ram bram build (NO_LOADER, RAM_BRAM: no bank 2, no loader; F7 mid review), then the --lean-report build (F-152: the report's running counters off)
  for (const defs of [[], ['-DNO_LOADER', '-DRAM_BRAM'], ['-DLEAN_REPORT'], ['-DRELEASE']]) {
  const r = spawnSync(process.env.VERILATOR || tool('verilator'), [...defs, ...args], { cwd: ROOT, env: env(), encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.error || r.status === null) { fail('lint: Verilator did not run: ' + (r.error?.message ?? 'killed')); continue; }     // until C4 a bare "verilator" not on PATH passed here without linting
  const text = (r.stdout || '') + (r.stderr || ''); const bad = text.split('\n').filter((l) => /%Error|PINMISSING|PINNOCONNECT|WIDTHEXPAND|WIDTHTRUNC|IMPLICIT|UNDRIVEN|MULTIDRIVEN|BLKSEQ/.test(l) && /ts_top\.v|rtl\/board\//.test(l) && !/BLKSEQ.*ts_romctl\.v/.test(l));     // ts_romctl's frame parser uses blocking locals on purpose
  if (r.status !== 0 && /%Error/.test(text) && !bad.length) fail('lint: ' + text.split('\n').filter((l) => /%Error/.test(l)).slice(0, 5).join(' | ')); else if (bad.length) fail('lint: ' + bad.slice(0, 8).join(' | ')); else console.log('lint of ts_top' + (defs.length ? ' (' + defs.map((d) => d.slice(2)).join(', ') + ')' : '') + ' with the stand-ins: no error, no missing or empty port, no width mismatch on the board blocks');
  }
  // F-160: the board's top speed is one localparam in ts_top, passed to the machine, the memory and the ROM controller
  { const tv = readFileSync(ROOT + 'fpga/boards/tangnano20k/ts_top.v', 'utf8'); const n = (tv.match(/localparam\s+TOP\s*=\s*3\s*;/g) || []).length;
    if (n !== 1 || (tv.match(/localparam\s+TOP\b/g) || []).length !== 1) fail('ts_top: want exactly one localparam TOP = 3 (F-160; 4x since 4X-1, 8x since W3)');
    for (const m of ['ts_machine', 'ts_board_mem', 'ts_romctl']) if (!new RegExp(m + '\\s*#\\([^;]*\\.TOP\\(TOP\\)').test(tv)) fail('ts_top: ' + m + ' does not get .TOP(TOP) (F-160)');
    if (!failed) console.log('ts_top: TOP = 3 (8x) passed to ts_machine, ts_board_mem and ts_romctl'); }
  // F7 (2.6): the S1 long press is 2.000 s on the board: ts_top passes no LONG, so ts_board_rst's default stands, and that default is 54,000,000 crystal clocks
  { const rst = readFileSync(ROOT + 'fpga/rtl/board/ts_board_rst.v', 'utf8'), m = /parameter GATE[^)]*LONG=(\d+)\)/.exec(rst), topv = readFileSync(ROOT + 'fpga/boards/tangnano20k/ts_top.v', 'utf8');
    if (!m || Number(m[1]) !== 54000000) fail('ts_board_rst LONG is ' + (m && m[1]) + ', want 54000000'); else if (/ts_board_rst\s*#/.test(topv)) fail('ts_top overrides the parameters of ts_board_rst'); else console.log('S1 long press: ts_top uses ts_board_rst\'s LONG = 54,000,000 crystal clocks (2.000 s at 27 MHz)'); }
  // mid review finding 8: the SCLD 2's late lines reach the report, in the LATE field of the debug build; R2 (F-215 e): sprite lines not finished count there too
  if (!/\.late_cnt\(`TS_LR \? 16'd0 : late_cnt \| \{8'd0, sc_late \| sp_unfin\}\)/.test(readFileSync(ROOT + 'fpga/boards/tangnano20k/ts_top.v', 'utf8'))) fail('ts_top: the report\'s LATE field does not take sc_late');
  // the constraints against the ports
  const top = readFileSync(ROOT + 'fpga/boards/tangnano20k/ts_top.v', 'utf8'), head = top.slice(top.indexOf('module ts_top'), top.indexOf(');', top.indexOf('module ts_top')));
  const ports = [...head.matchAll(/(?:input|output|inout)\s*(?:\[[^\]]*\])?\s*([A-Za-z0-9_]+)/g)].map((m) => m[1]);
  const cst = readFileSync(ROOT + 'fpga/boards/tangnano20k/ts.cst', 'utf8'), cports = new Set([...cst.matchAll(/^IO_LOC "([A-Za-z0-9_]+)/gm)].map((m) => m[1]));
  const missing = ports.filter((p) => !cports.has(p) && !/^(O_sdram|IO_sdram|O_tmds_.*_n$)/.test(p)), extra = [...cports].filter((p) => !ports.includes(p));
  if (missing.length || extra.length) fail('constraints and ports differ: no constraint for ' + missing.join(',') + '; no port for ' + extra.join(','));
  else console.log('constraints: all ' + ports.filter((p) => !/sdram/.test(p)).length + ' non-SDRAM ports of ts_top have a pin and every constrained port exists (the SDRAM is in the package: no pin lines)');
}
if (part === 'palette') {
  if (!have('verilator')) { console.log('NOT RUN: Verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
  const gen = spawnSync('node', ['fpga/gen-board.mjs'], { cwd: ROOT, encoding: 'utf8' }); if (gen.status !== 0) fail('gen-board.mjs: ' + gen.stderr);
  const files = ['fpga/sim/board/dbl_top.v', 'fpga/rtl/board/ts_doubler.v', 'fpga/rtl/scld2/scld2_pal.v', 'fpga/rtl/ts_tmds.v', 'fpga/rtl/ts_hdmi.v'];
  const mk = (name, args) => buildBoardBench({ name, top: 'dbl_top', prefix: 'Vdbl_top', files, cpp: 'fpga/sim/board/dbl_bench.cpp', args: ['-Wno-fatal', '-Wno-WIDTH', ...args], extra: [ROOT + 'out/fpga/palette.hex'] });
  const run = async (name, args) => { const b = await mk(name, ['-GPAL_FILE="' + ROOT + 'out/fpga/palette.hex"', ...args]), r = spawnSync(b.exe, [ROOT + 'out/fpga/palette.hex'], { cwd: ROOT, encoding: 'utf8' }); const m = /^DBL checked (\d+) bad (\d+) slip (\d+)/m.exec(r.stdout); return { m, out: r.stdout + r.stderr }; };
  const c = await run('dbl', []);
  if (!c.m || +c.m[1] < 2 * 640 * 480 - 640 || +c.m[2] !== 0 || +c.m[3] !== 0) fail('the SCLD 2 pixels at the doubler: ' + c.out.slice(-400));
  else console.log('doubler with the palette: ' + c.m[1] + ' active RGB words of two raster frames (stock pixels, palette pixels, changes inside a line) equal the colours expected, 0 slips');
  const p = await run('dbl-pallate', ['-DPLANT_PAL_LATE']);
  if (!p.m || +p.m[2] === 0) fail('planted PLANT_PAL_LATE was not found: ' + p.out.slice(-300)); else console.log('planted PLANT_PAL_LATE (the palette word one clock late): found (' + p.m[2] + ' words differ)');
}
if (part === 'carrier') {
  // The friend's carrier board (fpga/PICO_BRIDGE.md): carrier_top is linted around the real ts_top, then simulated around a stand-in (fpga/sim/board/carrier_stub.v) for the key stream on pin 42 and the reset button on pin 73. The pins are checked in 'gen'.
  if (!have('verilator')) { console.log('NOT RUN: Verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
  const { buildBench } = await import('../fpga/sim/t80/lib.mjs'), { jt49Files } = await import('../fpga/sim/jt49.mjs'); const { verilog } = await buildBench({ log: () => {} });
  const { readdirSync, mkdirSync: mk } = await import('node:fs'); const fl = (d) => readdirSync(ROOT + d).filter((f) => f.endsWith('.v')).sort().map((f) => ROOT + d + f);
  const abs = (f) => (f.startsWith('/') ? f : ROOT + f);
  const verilate = (args) => spawnSync(process.env.VERILATOR || tool('verilator'), args, { cwd: ROOT, env: env(), encoding: 'utf8', maxBuffer: 1 << 26 });
  const lint = verilate(['--lint-only', '-Wall', '-Wno-fatal', '-DRELEASE', '-DHDMI_AUDIO', '--top-module', 'carrier_top', '-I' + ROOT + 'fpga/rtl', '-I' + ROOT + 'fpga/boards/tangnano20k', ROOT + 'fpga/sim/board/gowin_stubs.v', abs(verilog), ...jt49Files().files.map(abs),
    ...fl('fpga/rtl/stock/'), ...fl('fpga/rtl/board/'), ...fl('fpga/rtl/scld2/'), ...['ts_tmds', 'ts_hdmi', 'ts_hdmi_xs', 'ts_meas', 'ts_uart_tx'].map((f) => ROOT + 'fpga/rtl/' + f + '.v'), ...['dvi_out', 'ts_top', 'carrier_top'].map((f) => ROOT + 'fpga/boards/tangnano20k/' + f + '.v')]);
  const text = (lint.stdout || '') + (lint.stderr || ''), bad = text.split('\n').filter((l) => /%Error|PINMISSING|PINNOCONNECT|WIDTHEXPAND|WIDTHTRUNC|IMPLICIT|UNDRIVEN|MULTIDRIVEN/.test(l) && /carrier_top\.v/.test(l));
  if (lint.status === null || bad.length || /%Error/.test(text)) fail('lint of carrier_top: ' + (bad.length ? bad : text.split('\n').filter((l) => /%Error/.test(l))).slice(0, 6).join(' | '));
  else console.log('lint of carrier_top around ts_top (release, HDMI sound): no error, no missing port, no width mismatch in carrier_top');
  const table = writeTable(), dir = ROOT + 'out/fpga/board/carrier/'; mk(dir, { recursive: true });
  const lit = (a) => "112'h" + a.map((x) => x.toString(16).padStart(2, '0')).join('');
  const kb = (us) => [0x57, 0xAB, 0x01, 0, 0, ...us, ...Array(6 - us.length).fill(0)];
  const b = verilate(['--binary', '--timing', '-j', '4', '-Wno-fatal', '-Wno-lint', '-Wno-style', '-Mdir', dir + 'obj', '--top-module', 'carrier_tb', '-o', 'Vcarrier', '-DFRAME_DOWN=' + lit(kb([4])), '-DFRAME_UP=' + lit(kb([])),
    ...['sim/board/carrier_tb', 'sim/board/carrier_stub', 'boards/tangnano20k/carrier_top', ...['uart_rx', 'keyframe', 'kbframe', 'hidkeys', 'membrane', 'keys', 'board_rst'].map((f) => 'rtl/board/ts_' + f), 'rtl/ts_meas'].map((f) => ROOT + 'fpga/' + f + '.v')]);
  if (b.status !== 0) fail('carrier bench build: ' + (b.stderr || '').split('\n').slice(0, 12).join(' | '));
  else {
    const r = spawnSync(dir + 'obj/Vcarrier', [], { cwd: ROOT, encoding: 'utf8' });
    const steps = { start: [] }; let cur = 'start'; for (const l of r.stdout.split('\n')) { const m = /^step (.*)$/.exec(l); if (m) steps[cur = m[1]] = []; else if (/^(run|reset|menu|keys |pa_en )/.test(l)) steps[cur].push(l); }
    let v = 0n; for (const k of keysFrom(table, 0, [4])) { const [row, bit] = String(k).split(',').map(Number); v |= 1n << BigInt(5 * row + bit); }
    const want = { start: ['run'], 'held-at-start-released': [], keys: ['keys ' + v.toString(16).padStart(10, '0')], release: ['keys 0000000000'], glitch: [], press: ['reset'], long: ['menu'], s1: ['reset', 'pa_en 0'] };
    for (const [name, w] of Object.entries(want)) if (JSON.stringify(steps[name]) !== JSON.stringify(w)) fail('carrier sim, step ' + name + ': got ' + JSON.stringify(steps[name]) + ', want ' + JSON.stringify(w));
    if (!failed) console.log('carrier sim: key A on pin 42 pressed and released (keys ' + v.toString(16) + '); button on pin 73: held at start ignored, glitch ignored, press = one reset, 2 s = the menu and no reset; S1 as before; pa_en low');
  }
}
if (part === 'gen') {
  // 0. the carrier board's pins: the list written out here by hand (pin and direction), against carrier.cst and carrier_top.v
  { const want = { clk27: ['4', 'input'], clk_ms: ['10', 'input'], uart_tx: ['69', 'output'], key_rx_dev: ['70', 'input'], key_rx_zero: ['42', 'input'], reset_n: ['73', 'input'], pa_en: ['51', 'output'], wifi_rxd: ['54', 'input'], wifi_txd: ['56', 'input'], spk_lrck: ['55', 'input'],
      zero_gp10: ['76', 'input'], zero_gp11: ['80', 'input'], clk_scl: ['16', 'input'], clk_sda: ['27', 'input'], sd_dat1: ['85', 'input'], btn_s1: ['88', 'input'], sd_cs_n: ['81', 'output'], sd_mosi: ['82', 'output'], sd_sck: ['83', 'output'], sd_miso: ['84', 'input'],
      'O_led[2]': ['17', 'output'], 'O_led[3]': ['18', 'output'], 'O_led[4]': ['19', 'output'], 'O_led[5]': ['20', 'output'], O_tmds_clk_p: ['33,34', 'output'], 'O_tmds_data_p[0]': ['35,36', 'output'], 'O_tmds_data_p[1]': ['37,38', 'output'], 'O_tmds_data_p[2]': ['39,40', 'output'] };
    const problems = (cst, top) => {
      const q = [], head = top.slice(top.indexOf('module carrier_top'), top.indexOf(');', top.indexOf('module carrier_top')));
      const dirs = new Map([...head.matchAll(/(input|output|inout)\s*(?:\[[^\]]*\])?\s*([A-Za-z0-9_]+)/g)].map((m) => [m[2], m[1]]));
      const loc = new Map([...cst.matchAll(/^IO_LOC "([^"]+)" ([\d,]+);/gm)].map((m) => [m[1], m[2]])), set = new Map([...cst.matchAll(/^IO_PORT "([^"]+)" (.*);/gm)].map((m) => [m[1], m[2]]));
      for (const [port, [pin, dir]] of Object.entries(want)) {
        const base = port.replace(/\[\d\]$/, '');
        if (loc.get(port) !== pin) q.push(port + ' is on pin ' + loc.get(port) + ', want ' + pin);
        if (dirs.get(base) !== dir) q.push(port + ' is ' + dirs.get(base) + ' in carrier_top, want ' + dir);
        if (dir === 'input' && /DRIVE=/.test(set.get(port) ?? '')) q.push(port + ' is an input with a drive strength');
      }
      for (const [port, pins] of loc) if (!(port in want)) q.push(port + ' (pin ' + pins + ') is not in the carrier list');
      for (const port of dirs.keys()) if (!/sdram|^O_tmds_.*_n$/.test(port) && !Object.keys(want).some((w) => w.replace(/\[\d\]$/, '') === port)) q.push('carrier_top port ' + port + ' has no pin in the carrier list');
      for (const pin of ['54', '56', '76', '80', '16', '27']) for (const [port, pins] of loc) if (pins.split(',').includes(pin) && dirs.get(port.replace(/\[\d\]$/, '')) !== 'input') q.push('pin ' + pin + ' can be driven (' + port + ')');
      return q;
    };
    const cst = readFileSync(CARRIER_CST_FILE, 'utf8'), top = readFileSync(ROOT + 'fpga/boards/tangnano20k/carrier_top.v', 'utf8');
    if (cst !== carrierCstText()) fail('carrier.cst differs from pins.mjs: run node fpga/gen-board.mjs');
    const q = problems(cst, top); if (q.length) fail('carrier pins: ' + q.join('; '));
    if (!/assign pa_en = 1'b0;/.test(top)) fail('carrier_top does not hold pa_en low');
    const swapped = cst.replace('IO_LOC "wifi_rxd" 54;', 'IO_LOC "wifi_rxd" 57;').replace('IO_LOC "sd_mosi" 82;', 'IO_LOC "sd_mosi" 54;');
    if (swapped === cst || !problems(swapped, top).some((x) => x.startsWith('pin 54 can be driven'))) fail('planted: an output of ours on pin 54 not found');
    const driven = top.replace('input wifi_rxd', 'output wifi_rxd');
    if (driven === top || !problems(cst, driven).some((x) => x.startsWith('pin 54 can be driven'))) fail('planted: pin 54 made an output in carrier_top not found');
    if (!failed) console.log('carrier pins: ' + Object.keys(want).length + ' ports on their pins with their direction; 54, 56, 76, 80, 16, 27 are inputs; planted output on pin 54 (in the .cst and in the top) found'); }
  // 1. ROM hex
  const tmp = mkdtempSync(tmpdir() + '/fpga-roms-');
  try {
    const r = makeRoms({ out: tmp + '/' });
    for (const [name, file, size] of [['home.hex', 'roms/ts2068-0.rom', HOME_BYTES], ['exrom.hex', 'roms/ts2068-1.rom', EXROM_BYTES]]) {
      const want = readFileSync(ROOT + file), got = readFileSync(tmp + '/' + name, 'utf8').trim().split('\n').map((l) => parseInt(l, 16));
      if (want.length !== size || got.length !== size || want.some((b, i) => b !== got[i])) fail(name + ' does not read back to ' + file + ' byte for byte');
    }
    console.log('ROM hex: HOME ' + r.home.bytes + ' and EXROM ' + r.exrom.bytes + ' bytes read back equal (SHA-256 ' + r.home.sha256.slice(0, 12) + '..., ' + r.exrom.sha256.slice(0, 12) + '...)');
    let threw = false; try { makeRoms({ home: ROOT + 'roms/ts2068-1.rom', out: tmp + '/' }); } catch { threw = true; }
    if (!threw) fail('a HOME file of the wrong size must be refused');
  } finally { rmSync(tmp, { recursive: true, force: true }); }

  // 2. the key table
  const key = (n) => MATRIX_KEY[n], at = (k) => k.row + ',' + k.bit;
  const chordSet = (names) => new Set(names.map((n) => at(key(n))));
  const chordOf = (keys) => new Set(keys.map(at));
  // the reference: the simulator's rules written from its exported maps, not through createPcKeyboard
  const lettersDigits = /^[A-Za-z0-9]$/;
  function reference(usage, shift, ctrl) {
    const u = USAGES[usage]; if (!u) return { keys: new Set(), character: 0 };
    const [code, plain, shifted] = u, ch = shift ? shifted : plain;
    if (plain in NAMED_KEYS) return { keys: chordOf(NAMED_KEYS[plain]), character: 0 };         // a named key first, with or without Ctrl
    if (ctrl) return code.startsWith('Key') || code.startsWith('Digit') || code === 'Space' ? { keys: chordSet([code === 'Space' ? 'SPACE' : code.slice(code.startsWith('Key') ? 3 : 5)]), character: 0 } : { keys: new Set(), character: 0 };
    if (ch === ' ') return { keys: chordSet(['SPACE']), character: 0 };
    if (/^[a-zA-Z]$/.test(ch)) return { keys: chordSet(shift ? ['CS', ch.toUpperCase()] : [ch.toUpperCase()]), character: 1 };
    if (/^[0-9]$/.test(ch)) return { keys: chordSet([ch]), character: 1 };
    return STOCK_SYMBOLS[ch] ? { keys: chordSet(['SS', STOCK_SYMBOLS[ch]]), character: 1 } : { keys: new Set(), character: 0 };
  }
  const decode = (e) => { const s = new Set(); if (e & 0x40) s.add(((e >> 3) & 7) + ',' + (e & 7)); if (e & 0x4000) s.add(((e >> 11) & 7) + ',' + ((e >> 8) & 7)); return s; };
  const eq = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));
  const tableProblems = (t) => {
    const p = [];
    if (t.length !== TABLE_SIZE) p.push('table size ' + t.length);
    for (let ctrl = 0; ctrl < 2; ctrl++) for (let shift = 0; shift < 2; shift++) for (let usage = 0; usage < 128; usage++) {
      const e = t[ctrl * 256 + shift * 128 + usage], ref = reference(usage, !!shift, !!ctrl);
      if (ref.keys.has('0,0')) ref.character = 1;     // a chord that already holds CAPS SHIFT: Shift adds nothing of its own
      if (!eq(decode(e), ref.keys)) p.push('usage 0x' + usage.toString(16) + ' shift ' + shift + ' ctrl ' + ctrl + ': keys differ');
      else if (ref.keys.size && ((e >> 7) & 1) !== ref.character) p.push('usage 0x' + usage.toString(16) + ' shift ' + shift + ' ctrl ' + ctrl + ': character bit');
      if (e & 0x8000) p.push('usage 0x' + usage.toString(16) + ': bit 15 set');
    }
    return p;
  };
  // 22 entries by hand (rows and bits from the Technical Manual's matrix: A8 CS Z X C V, A9 A S D F G, A10 Q W E R T, A11 1-5, A12 0 9 8 7 6, A13 P O I U Y, A14 ENTER L K J H, A15 SPACE SS M N B)
  const H = [
    ['A', 0, [0x04], ['1,0']], ['Z', 0, [0x1D], ['0,1']], ['1', 0, [0x1E], ['3,0']], ['0', 0, [0x27], ['4,0']], ['Enter', 0, [0x28], ['6,0']], ['Space', 0, [0x2C], ['7,0']],
    ['Backspace = CS+0', 0, [0x2A], ['0,0', '4,0']], ['Esc = CS+SPACE', 0, [0x29], ['0,0', '7,0']], ['Tab = CS+1', 0, [0x2B], ['0,0', '3,0']],
    ['Left = CS+5', 0, [0x50], ['0,0', '3,4']], ['Down = CS+6', 0, [0x51], ['0,0', '4,4']], ['Up = CS+7', 0, [0x52], ['0,0', '4,3']], ['Right = CS+8', 0, [0x4F], ['0,0', '4,2']],
    ['Shift+2 = SS+2', 0x02, [0x1F], ['7,1', '3,1']], ['Shift+quote = SS+P', 0x02, [0x34], ['7,1', '5,0']], ['Ctrl+P = SS+P', 0x01, [0x13], ['7,1', '5,0']],
    ['Shift+; = SS+Z', 0x02, [0x33], ['7,1', '0,1']], [', = SS+N', 0, [0x36], ['7,1', '7,3']], ['. = SS+M', 0, [0x37], ['7,1', '7,2']], ['/ = SS+V', 0, [0x38], ['7,1', '0,4']],
    ['Alt alone = CS+SS', 0x04, [], ['0,0', '7,1']], ['Shift+A = CS+A (no CAPS SHIFT of its own twice)', 0x02, [0x04], ['0,0', '1,0']],
  ];
  const handProblems = (t) => H.flatMap(([name, mods, us, want]) => { const got = keysFrom(t, mods, us); return eq(got, new Set(want)) ? [] : [name + ': got ' + [...got].join(' ') + ', want ' + want.join(' ')]; });
  const t = makeTable();
  let p = tableProblems(t);
  if (p.length) fail('key table against the simulator\'s map: ' + p.length + ' differences, first: ' + p[0]);
  p = handProblems(t);
  if (p.length) fail('hand-written entries: ' + p.join('; '));
  console.log('key table: ' + t.filter((v) => v).length + ' of ' + TABLE_SIZE + ' entries used, equal to the reference for every usage, shift and ctrl; ' + H.length + ' hand-written chords right');
  // planted: one wrong entry (the key A moved one bit), found by both checks
  const bad = Uint16Array.from(t); bad[0x04] ^= 1;
  if (!tableProblems(bad).length) fail('planted wrong key-table entry not found by the reference check');
  if (!handProblems(bad).length) fail('planted wrong key-table entry not found by the hand-written check');
  console.log('planted: a wrong key-table entry (A, one key bit) is found by both checks');
  // 3. the palette
  const pal = paletteHex().trim().split('\n');
  if (pal.length !== 16 || PALETTE.some((c, i) => pal[i] !== c.map((v) => v.toString(16).padStart(2, '0')).join(''))) fail('palette.hex does not equal PALETTE');
  else console.log('palette: 16 colours equal to core/scld.js PALETTE');
  // 4. pins
  const pinProblems = (table, cst) => {
    const q = [], seen = new Map();
    for (const e of table) for (const n of pinsOf(e)) {
      if (n < 1 || n > 88 || !Number.isInteger(n)) q.push('pin ' + n + ' (' + e.port + ') is not a pin of the package');
      if (NOT_USED.includes(n)) q.push('pin ' + n + ' (' + e.port + ') is one of the pins kept free');
      if (seen.has(n)) q.push('pin ' + n + ' used by ' + seen.get(n) + ' and ' + e.port); else seen.set(n, e.port);
    }
    const locs = [...cst.matchAll(/^IO_LOC "([^"]+)" ([\d,]+);/gm)].map((m) => [m[1], m[2]]);
    for (const [port, pins] of locs) { const e = table.find((x) => x.port === port); if (!e) q.push('ts.cst has a port not in the table: ' + port); else if (e.pins !== pins) q.push('ts.cst: ' + port + ' on ' + pins + ', table says ' + e.pins); }
    for (const e of table) if (!locs.some(([port]) => port === e.port)) q.push('ts.cst lacks ' + e.port);
    if (locs.length !== new Set(locs.map((l) => l[0])).size) q.push('ts.cst has a port twice');
    return q;
  };
  const cst = readFileSync(CST_FILE, 'utf8');
  if (cst !== cstText()) fail('ts.cst differs from pins.mjs (run node fpga/gen-board.mjs)');
  if (readFileSync(PHASE_FILE, 'utf8') !== phaseText()) fail('ts_phase.vh differs from pins.mjs (run node fpga/gen-board.mjs)');
  if (SD_PHASE !== 10) fail('SD_PHASE is ' + SD_PHASE + ', the board read gave 10 (figures/tangnano20k.md)');
  p = pinProblems(PINS, cst);
  if (p.length) fail('pins: ' + p.join('; '));
  else console.log('pins: ' + PINS.length + ' ports, ' + PINS.reduce((n, e) => n + pinsOf(e).length, 0) + ' pins, none twice, none of ' + NOT_USED.join(' ') + '; ts.cst equals the table; SD_PHASE ' + SD_PHASE);
  { const want = { sd_cs_n: '81', sd_mosi: '82', sd_sck: '83', sd_miso: '84' }, q = Object.entries(want).filter(([port, pin]) => PINS.find((e) => e.port === port)?.pins !== pin);
    if (q.length) fail('the microSD pins (F7 2.3, CS 81, MOSI 82, SCK 83, MISO 84): wrong or missing: ' + q.map((x) => x[0]).join(' ')); else console.log('microSD pins: CS 81, MOSI 82, SCK 83, MISO 84 (C, NextNano .cst), MISO pulled up'); }
  const dup = PINS.map((e) => ({ ...e })); dup[3].pins = dup[0].pins;
  if (!pinProblems(dup, cst).length) fail('planted duplicate pin not found');
  const kept = PINS.map((e) => ({ ...e })); kept.find((e) => e.port === 'btn_s1').pins = '13';
  if (!pinProblems(kept, cst).length) fail('planted use of pin 13 not found');
  console.log('planted: a pin used twice and a pin kept free (13) are each found');
  // 5. the report template
  const tp = reportTemplate();
  const textOf = (bytes) => bytes.reduce((acc, b) => { if (b === 0x0A) { acc.push(''); } else acc[acc.length - 1] += b >= 0x80 ? '#' : String.fromCharCode(b); return acc; }, ['']);
  const lines = textOf(tp.bytes);
  const lineProblems = (ls) => { const q = ls.slice(0, REPORT_LINES.length).map((l, i) => (l.length !== LINE_WIDTH ? 'line ' + i + ' has ' + l.length + ' characters' : '')).filter(Boolean); if (ls[REPORT_LINES.length] !== '' || ls.length !== REPORT_LINES.length + 2) q.push('the block does not end with an empty line'); return q; };
  p = lineProblems(lines);
  if (p.length) fail('report template: ' + p.join('; '));
  if (SET_LINE.length !== LINE_WIDTH) fail('the CLOCK BAD set line is ' + SET_LINE.length + ' characters, must be ' + LINE_WIDTH);
  if (!lines[0].startsWith('TS2068 FPGA ')) fail('the first report line does not start with TS2068 FPGA');
  for (const f of tp.fields) if (tp.bytes.filter((b) => b === f.code).length !== f.chars) fail('field ' + f.name + ': code count differs from its width');
  for (const need of ['MACH', 'IN', 'PIX', 'LKA', 'LKB', 'LOSTA', 'LOSTB', 'RUN', 'RESETS', 'FRAMES', 'SLIP', 'CRC', 'PC', 'RD', 'WR', 'REF', 'GAP', 'LATE', 'KEYS', 'HID', 'AUD', 'PEAK', 'LEN', 'SUM', 'HDAS', 'HDACR', 'HDUR', 'HDOV']) if (!tp.fields.some((f) => f.name === need || f.name === need + 'F')) fail('report field ' + need + ' missing');
  const short = lines.slice(); short[2] = short[2].slice(1);
  if (!lineProblems(short).length) fail('planted short report line not found');
  console.log('report template: ' + REPORT_LINES.length + ' lines of ' + LINE_WIDTH + ' characters, ' + tp.fields.length + ' fields, set line ' + SET_LINE.length + ' characters; planted short line found');
}
if (part === 'sdram') {
  if (!have('verilator')) { console.log('NOT RUN: Verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
  const tb = Date.now();
  const SDRAM_FILES = ['fpga/rtl/board/ts_sdram.v', 'fpga/rtl/board/ts_sdram_port.v', 'fpga/sim/sd_model.v', 'fpga/sim/board/sdram_top.v'];
  const b = await buildBoardBench({ name: 'sdram', top: 'sdram_top', files: SDRAM_FILES, cpp: 'fpga/sim/board/sdram_bench.cpp' });
  console.log('sdram bench ' + (b.built ? 'built' : 'up to date') + ' in ' + Math.round((Date.now() - tb) / 1000) + ' s (not counted below)');
  const t1 = Date.now();
  const bench = (args) => { const r = spawnSync(b.exe, args.map(String), { cwd: ROOT, encoding: 'utf8' }); const o = {}; for (const l of r.stdout.split('\n')) { const m = /^(\w+)=(.*)$/.exec(l); if (m) o[m[1]] = m[2]; } return { status: r.status, out: r.stdout, o }; };
  const n = (r, k) => Number(r.o[k]);
  const T = 200000, SECOND = 4096;
  // 3 (F9 part 3): the DMA's word jobs. Bursts of a word read at phase 0 and a word write at phase 6 of every T-state (banks 0 and 3, all 16 masks) with the second user running; every word read equals the reference,
  // LATE 0 for the CPU traffic between the bursts, refresh gap under F-46's 1,757. Planted: the DMA ignores slot_want (the refresh slot is lost for good): the gap must reach 1,757.
  for (let e = 0; e < 4; e++) {
    const r = bench([60000, 40 + e, e, '--dma', 40, '--second', 2000]), tag = 'dma edge ' + e + ': ';
    if (r.status !== 0) fail(tag + 'bench exit ' + r.status + ':\n' + r.out.split('\n').slice(0, 12).join('\n'));
    if (n(r, 'errors') !== 0 || n(r, 'dma_errors') !== 0) fail(tag + n(r, 'errors') + ' wrong CPU bytes, ' + n(r, 'dma_errors') + ' wrong DMA words');
    if (n(r, 'late') !== 0) fail(tag + 'LATE ' + r.o.late);
    if (n(r, 'viol') !== 0) fail(tag + 'the model reported violations ' + r.o.viol);
    if (n(r, 'model_max_gap') >= 1757 || n(r, 'port_gap_max') >= 1757) fail(tag + 'refresh gap ' + r.o.model_max_gap + ' / ' + r.o.port_gap_max + ' reaches 1757');
    if (n(r, 'dma_masks_seen') !== 16 || n(r, 'dma_writes') < 5000 || n(r, 'dma_reads') < 3000) fail(tag + 'too little DMA traffic: ' + r.o.dma_writes + ' writes, ' + r.o.dma_reads + ' reads, ' + r.o.dma_masks_seen + ' of 16 masks');
    if (n(r, 'second_done') !== 2000 || n(r, 'second_errors') !== 0) fail(tag + 'second user: ' + r.o.second_done + ' done, ' + r.o.second_errors + ' wrong');
    console.log(tag + r.o.dma_bursts + ' bursts, ' + r.o.dma_reads + ' word reads (' + r.o.dma_reads_skipped + ' left out for slot_want), ' + r.o.dma_writes + ' word writes, 16 masks, 0 wrong; CPU LATE ' + r.o.late + '; refresh gap model ' + r.o.model_max_gap + ' port ' + r.o.port_gap_max + ' (limit 1757)');
  }
  { const r = bench([60000, 44, 0, '--dma', 40, '--second', 2000, '--dma-noskip']);
    const found = r.status !== 0 || n(r, 'model_max_gap') >= 1757 || n(r, 'port_gap_max') >= 1757 || n(r, 'late') !== 0;
    console.log('planted (the DMA ignores slot_want): ' + (found ? 'found (exit ' + r.status + ', refresh gap model ' + r.o.model_max_gap + ' port ' + r.o.port_gap_max + ', LATE ' + r.o.late + ')' : 'NOT FOUND')); if (!found) fail('the ignored slot_want was not found'); }
  // 1 and 2: the CPU model for 200,000 T-states with the machine edge on each of the 4 SDRAM edges, the second user at the same time, a machine reset in the middle
  const loads = [];
  for (let e = 0; e < 4; e++) {
    const r = bench([T, 10 + e, e, '--second', SECOND, '--mrst-at', 100000, '--mrst-len', 3600]);
    const tag = 'edge ' + e + ': ';
    if (r.status !== 0) fail(tag + 'bench exit ' + r.status + ':\n' + r.out.split('\n').slice(0, 12).join('\n'));
    if (n(r, 'errors') !== 0) fail(tag + n(r, 'errors') + ' wrong bytes');
    if (n(r, 'late') !== 0) fail(tag + 'LATE ' + r.o.late);
    if (n(r, 'viol') !== 0 || n(r, 'inited') !== 1) fail(tag + 'the model reported violations ' + r.o.viol + ' (mask ' + r.o.viol_mask + ') or never started');
    if (n(r, 'read_load_clock_min') !== n(r, 'read_load_clock_max') || n(r, 'read_load_clock_max') > 23) fail(tag + 'the read byte arrives at clock ' + r.o.read_load_clock_min + ' to ' + r.o.read_load_clock_max + ' (must be one clock, at most 23)');
    if (n(r, 'model_max_gap') >= 1757 || n(r, 'port_gap_max') >= 1757) fail(tag + 'refresh gap ' + r.o.model_max_gap + ' / ' + r.o.port_gap_max + ' reaches 1757');
    if (n(r, 'second_done') !== SECOND || n(r, 'second_errors') !== 0) fail(tag + 'second user: ' + r.o.second_done + ' done, ' + r.o.second_errors + ' wrong');
    if (n(r, 'reads') < 10000 || n(r, 'writes') < 3000) fail(tag + 'too little traffic: ' + r.o.reads + ' reads, ' + r.o.writes + ' writes');
    if (n(r, 'cnt_rd') !== n(r, 'reads') || n(r, 'cnt_wr') !== n(r, 'writes')) fail(tag + 'the port counted ' + r.o.cnt_rd + ' reads and ' + r.o.cnt_wr + ' writes, the bench sent ' + r.o.reads + ' and ' + r.o.writes);
    const want = Math.floor(n(r, 'sd_clocks') / 640 * 0.9);
    if (n(r, 'model_nref') < want) fail(tag + 'too few refreshes: ' + r.o.model_nref);
    loads.push(n(r, 'read_load_clock_max'));
    console.log(tag + r.o.tstates + ' T-states, ' + r.o.reads + ' reads, ' + r.o.writes + ' writes, ' + r.o.rom_reads + ' ROM reads ignored, 0 wrong bytes; read byte in rd_q at SDRAM clock ' + r.o.read_load_clock_max + ' of the T-state (every read), ram_q at 24; LATE ' + r.o.late +
      '; model violations ' + r.o.viol + '; refresh gap model ' + r.o.model_max_gap + ' port ' + r.o.port_gap_max + ' (limit 1757), ' + r.o.model_nref + ' refreshes; slots ' + r.o.slots + ', lost ' + r.o.slots_lost + ', longest run lost ' + r.o.slot_lost_run_max +
      '; second user ' + r.o.second_done + ' of ' + SECOND + ' right');
    if (e === 0) {
      // the second user's traffic must not move the CPU's read clock: the same run without it
      const q = bench([T, 10, 0]);
      if (n(q, 'read_load_clock_min') !== n(r, 'read_load_clock_min') || n(q, 'read_load_clock_max') !== n(r, 'read_load_clock_max')) fail('the second user moved the CPU read clock: ' + q.o.read_load_clock_min + '-' + q.o.read_load_clock_max + ' alone, ' + r.o.read_load_clock_min + '-' + r.o.read_load_clock_max + ' with it');
      else console.log('CPU reads alone (no second user): the same SDRAM clock ' + q.o.read_load_clock_max + ' in every read');
    }
    if (e === 0) {                 // 5. power-up (the log of the first run)
      const first = (k) => (r.o['cmd' + k] ?? '');
      const clk = (s) => Number(/@(\d+)/.exec(s)?.[1]);
      if (n(r, 'powerup_commands_before_22500') !== 0) fail('a command before 22,500 clocks');
      if (!first(0).startsWith('PRECHARGE') || !first(0).includes('a=0x400') || clk(first(0)) < 22500) fail('first command is not PRECHARGE ALL at 22,500 or later: ' + first(0));
      if (!first(1).startsWith('REFRESH') || !first(2).startsWith('REFRESH') || !first(3).startsWith('MODE') || !first(3).includes('a=0x30')) fail('power-up sequence is not precharge all, 2 refreshes, mode register CL 3 BL 1: ' + [0, 1, 2, 3].map(first).join(', '));
      console.log('power-up: ' + [0, 1, 2, 3].map(first).join(', ') + '; no command (only NOP) before 22,500 clocks');
    }
  }
  // A short reset keeps the SDRAM (promised to LeapNext and the storage work): S1's machine reset holds mrst for 1 ms (ts_board_rst HOLD = 27,000 crystal clocks = 3,528 T-states); it does not touch rst_sd_n, so the chip is
  // not started again and refresh goes on. What the design does clear at that reset is not memory contents: a CPU read or deferred write under way is dropped (above 1x only), the SCLD 2's colour records in block RAM, the
  // mapper's and other registers. The ROM that then runs clears RAM of its own accord (stock and LeapNext at cold start): that is software, not this test.
  { const keep = (exe) => { const r = spawnSync(exe, ['1', '9', '1', '--keep', '256', '--mrst-len', '3528'], { cwd: ROOT, encoding: 'utf8' }); const o = {}; for (const l of r.stdout.split('\n')) { const m = /^(\w+)=(.*)$/.exec(l); if (m) o[m[1]] = m[2]; } return { status: r.status, out: r.stdout, o }; };
    const r = keep(b.exe);
    if (r.status !== 0 || n(r, 'keep_wrong') !== 0 || n(r, 'keep_read') !== 1024 || n(r, 'viol') !== 0) fail('reset keeps memory: exit ' + r.status + ', ' + r.o.keep_wrong + ' of ' + r.o.keep_read + ' bytes wrong, violations ' + r.o.viol + '\n' + r.out.slice(0, 600));
    if (!(n(r, 'reset_refreshes') >= 30)) fail('reset keeps memory: only ' + r.o.reset_refreshes + ' refreshes during the 1 ms reset');
    if (n(r, 'model_max_gap') >= 1757) fail('reset keeps memory: refresh gap ' + r.o.model_max_gap);
    console.log('reset keeps memory: ' + r.o.keep_read + ' bytes (256 each in HOME RAM, video memory, added memory in 4 pages, bank 2) unchanged after a 1 ms machine reset, ' + r.o.reset_refreshes + ' refreshes during it');
    const bad = await buildBoardBench({ name: 'sdram-rstwipe', top: 'sdram_top', files: SDRAM_FILES, cpp: 'fpga/sim/board/sdram_bench.cpp', defines: ['PLANT_RSTWIPE'] });
    const p = keep(bad.exe);
    if (p.status !== 1 || !(n(p, 'keep_wrong_home') > 0 && n(p, 'keep_wrong_video') > 0 && n(p, 'keep_wrong_added') > 0)) fail('planted wipe at reset: exit ' + p.status + ', wrong HOME ' + p.o.keep_wrong_home + ' video ' + p.o.keep_wrong_video + ' added ' + p.o.keep_wrong_added);
    else console.log('planted: zeros written during the reset are found (' + p.o.keep_wrong_home + ' HOME, ' + p.o.keep_wrong_video + ' video, ' + p.o.keep_wrong_added + ' added bytes wrong, exit 1, as expected)'); }
  // F7 (F-62): bank-2 reads (a ROM region from bank 2 through rd_sd and rd_b2) and bank-2 writes (w2_wr) in the same traffic, at two machine edges; the byte of every read in rd_q at the same clock, LATE 0, the refresh gap under 1,757
  for (const e of [0, 2]) {
    const r = bench([T, 30 + e, e, '--second', SECOND, '--bank2']), tag = 'bank 2, edge ' + e + ': ';
    if (r.status !== 0 || n(r, 'errors') !== 0) fail(tag + 'bench exit ' + r.status + ', ' + r.o.errors + ' wrong bytes');
    if (n(r, 'late') !== 0) fail(tag + 'LATE ' + r.o.late);
    if (n(r, 'viol') !== 0) fail(tag + 'the model reported violations ' + r.o.viol);
    if (n(r, 'read_load_clock_min') !== n(r, 'read_load_clock_max') || n(r, 'read_load_clock_max') > 23) fail(tag + 'the read byte arrives at clock ' + r.o.read_load_clock_min + ' to ' + r.o.read_load_clock_max);
    if (n(r, 'model_max_gap') >= 1757 || n(r, 'port_gap_max') >= 1757) fail(tag + 'refresh gap ' + r.o.model_max_gap + ' / ' + r.o.port_gap_max + ' reaches 1757');
    if (n(r, 'slot_lost_run_max') > 1) fail(tag + 'the longest run of lost slots is ' + r.o.slot_lost_run_max + ' (limit 1)');
    if (n(r, 'reads_b2') < 1500 || n(r, 'writes_b2') < 1500) fail(tag + 'too little bank-2 traffic: ' + r.o.reads_b2 + ' reads, ' + r.o.writes_b2 + ' writes');
    if (n(r, 'cnt_rd') !== n(r, 'reads') + n(r, 'reads_b2') || n(r, 'cnt_wr') !== n(r, 'writes') + n(r, 'writes_b2')) fail(tag + 'the port counted ' + r.o.cnt_rd + ' reads and ' + r.o.cnt_wr + ' writes');
    if (n(r, 'second_done') !== SECOND || n(r, 'second_errors') !== 0) fail(tag + 'second user: ' + r.o.second_done + ' done, ' + r.o.second_errors + ' wrong');
    console.log(tag + r.o.reads + ' RAM reads, ' + r.o.writes + ' RAM writes, ' + r.o.reads_b2 + ' bank-2 reads, ' + r.o.writes_b2 + ' bank-2 writes, 0 wrong bytes; rd_q at SDRAM clock ' + r.o.read_load_clock_max + ' (every read); LATE ' + r.o.late + '; refresh gap model ' + r.o.model_max_gap + ' port ' + r.o.port_gap_max +
      ' (limit 1757); longest run of lost slots ' + r.o.slot_lost_run_max + '; second user right');
  }
  // 3. byte lanes: 500 words, each byte written alone and all four read back
  { const r = bench([100000, 77, 2, '--lanes', 500]);
    if (r.status !== 0 || n(r, 'errors') !== 0 || n(r, 'writes') !== 2000 || n(r, 'reads') !== 8000) fail('byte lanes: exit ' + r.status + ', errors ' + r.o.errors + ', ' + r.o.writes + ' writes, ' + r.o.reads + ' reads');
    else console.log('byte lanes: 500 words, 2,000 single-byte writes, 8,000 reads, 0 wrong (the other three bytes of each word unchanged: DQM)'); }
  // 4. planted: the model flips one bit of one word on every read; the bench must find that byte
  { const r = bench([20000, 5, 1, '--plant', 0x23]);
    if (r.status !== 1 || n(r, 'errors') < 1 || r.o.first_error_offset !== r.o.plant_offset) fail('planted data error: exit ' + r.status + ', errors ' + r.o.errors + ', first at ' + r.o.first_error_offset + ', planted ' + r.o.plant_offset);
    else console.log('planted: a flipped bit at offset ' + r.o.plant_offset + ' found there (' + r.o.errors + ' wrong reads, exit 1, as expected)'); }
  console.log('bench time ' + ((Date.now() - t1) / 1000).toFixed(1) + ' s');
}
if (part === 'mem' || part === 'memmix' || part === 'boot' || part === 'programs') {
  if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
  makeRoms();                                                         // out/fpga/roms/*.hex for the ROM's $readmemh
  const RUN = ROOT + 'out/fpga/board/run/'; mkdirSync(RUN, { recursive: true });
  const tb = Date.now();
  const benches = { sdram: await buildBoardMachine({ ram: 'sdram', bootRun: part === 'boot' }), ...(part === 'memmix' ? { bram: await buildBoardMachine({ ram: 'bram' }) } : {}) };
  console.log('machine benches ' + Object.values(benches).map((b) => (b.built ? 'built' : 'up to date')).join(', ') + ' in ' + Math.round((Date.now() - tb) / 1000) + ' s (not counted below)');
  const t1 = Date.now(); const replay = ['--replay', 'stop,int', '--hdl-ports', 'F4,FF,odd'];
  const go = (tag, scenario, frames, extra = [], ram = 'sdram', pic = false) => {
    const js = traceCached(scenario, frames, pic ? { stops: 'after', frames: true } : { stops: 'after' });
    const hdl = RUN + tag;
    const b = spawnSync(benches[ram].exe, [js.prefix, hdl, ...replay, ...extra, ...(pic ? ['--frames'] : [])], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
    if (b.status !== 0) { fail(tag + ': the bench exited ' + b.status + ': ' + b.stdout + b.stderr); return { js: js.prefix, hdl, result: null, bench: b }; }
    if (process.env.BOARD_DEBUG) console.log(tag + ' stderr: ' + b.stderr.trim());
    const rps = +(b.stdout.match(/(\d+) rows a second/) ?? [, 0])[1];
    let result = null; try { result = compare(js.prefix, hdl); } catch (e) { fail(tag + ': the compare could not run: ' + e.message); }
    return { js: js.prefix, hdl, result, bench: b, rps };
  };
  const countsOf = (r) => r.text.split('\n').find((l) => l.startsWith('MATCH')) ?? r.text.split('\n')[0];
  const expectMatch = (tag, r) => {
    if (!r.result) return false;
    if (exitCodeOf(r.result) !== 0) { fail(tag + ': the compare did not match:\n' + r.result.text.split('\n').slice(0, 40).join('\n')); return false; }
    console.log(tag + ': ' + countsOf(r.result).slice(0, 190) + '  [' + r.rps + ' rows a second]'); return true;
  };
  // the pictures of a run with --frames: every frame equal pixel for pixel (fpga/sim/trace/frames.mjs), the files removed after a pass
  const pics = (tag, r) => { if (!r.result) return; const f = spawnSync('node', [ROOT + 'fpga/sim/trace/frames.mjs', r.js, r.hdl], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
    if (f.status !== 0) fail(tag + ': the pictures differ (files kept ' + r.hdl + '*):\n' + (f.stdout + f.stderr).split('\n').slice(0, 20).join('\n')); else console.log(tag + ': pictures ' + f.stdout.trim().split('\n')[0]); };
  const clean = (r) => { for (const e of ['rows', 'ins', 'frames', 'ram', 'ramend', 'inputs', 'audio']) rmSync(r.hdl + '.' + e, { force: true }); };
  if (part === 'boot') {
    // step end: 300 frames of boot (the copyright screen is frame 299), the board's memory (the ROM in block RAM, the RAM in the SDRAM and the chip model), rows, RAM at the end and every picture equal
    // F7 part 5: BOOT_RUN (the real boot.bin, ts_romctl, no card): the bench first free-runs the boot program to the hand-over (the unit's 2.1 rule: BC, DE, HL, IX, IY and the alternates 0, $F4, $FF, border and PC 0 at the first fetch), then the trace compare
    // from that fetch on (the bench's own reset, the JS machine's first-record registers) for 300 frames
    await import('../fpga/build/boot.mjs').then((m) => m.buildBoot());
    const r = go('b-boot300', 'boot', 300, ['--mach-edge', 0], 'sdram', true);
    { const l = (r.bench.stdout.split('\n').find((x) => x.startsWith('BOOTRUN ')) ?? ''), o = Object.fromEntries(l.slice(8).split(' ').map((w) => w.split('=')));
      const bad = []; if (!l) bad.push('no BOOTRUN line'); else { for (const k of ['fetch_pc', 'f4', 'ff', 'border', 'regs_bad']) if (o[k] !== '0') bad.push(k + ' ' + o[k] + (k === 'regs_bad' ? ' (' + o.names + ')' : ' (want 0)')); if (o.state !== '1' || o.home_sd !== '0' || o.ex_sd !== '0' || o.banks !== '0' || o.src !== '0') bad.push('map: state ' + o.state + ' home_sd ' + o.home_sd + ' ex_sd ' + o.ex_sd + ' banks ' + o.banks + ' src ' + o.src + ' (want Classic: 1 0 0 0 0)'); }
      if (bad.length) fail('boot run, no card: ' + bad.join('; ')); else console.log('boot run, no card: hand-over at machine clock ' + o.hand + ' (' + Number(o.hand_T).toLocaleString('en') + ' T-states from reset), first fetch ' + Number(o.first_T).toLocaleString('en') + ' T; at the fetch PC 0, $F4 0, $FF 0, border 0, BC DE HL IX IY and the alternates 0; map 0, banks 0, src BRAM, no SD block read (' + o.blocks + ')'); }
    if (expectMatch('boot 300 frames after the hand-over, SDRAM edge 0', r)) { pics('boot 300 frames', r); if (!failed) clean(r); }
  } else if (part === 'programs') {
    const { PROGRAMS } = await import('./programs/manifest.mjs'), { pathOf } = await import('./programs/files.mjs'), e = PROGRAMS.find((p) => p.id === 'androids');
    if (!e || !existsSync(pathOf(e))) { console.log('NOT RUN: program files missing (androids): node tests/programs/fetch.mjs'); process.exit(77); }
    const a = go('b-androids', 'prog:androids', 150, ['--mach-edge', 0], 'sdram', true);
    if (expectMatch('androids 150 frames from its snapshot, SDRAM edge 0', a)) { pics('androids 150 frames', a); if (!failed) clean(a); }
    const b = go('b-im20-e2', 'int-mix', 20, ['--mach-edge', 2]); expectMatch('int-mix 20 frames, SDRAM edge 2', b);
  } else if (part === 'mem') {
    let boot0 = null;
    for (const e of [0, 2]) {
      const rb = go('b-boot5-e' + e, 'boot', 5, ['--mach-edge', e]); expectMatch('boot 5 frames, SDRAM edge ' + e, rb); if (e === 0) boot0 = rb;
      const r = go('b-paging3-e' + e, 'paging', 3, ['--mach-edge', e]);
      if (expectMatch('paging 3 frames, SDRAM edge ' + e, r) && e === 0) {
        // planted ROM byte (the first EXROM read of the paging scenario, as fpga-stock-mem), found at that read's row, kind din
        const d = readFileSync(r.js + '.rows'); const hdr = F.HEADER_BYTES; let at = -1;
        for (let k = 0; k < (d.length - hdr) / 8 && at < 0; k++) { const w = F.unpackRow(d, hdr + k * 8); if (w.cycle === F.C_READ && w.pos === 2 && w.addr === 0x0000 && (w.flags & F.RD)) at = k + 1; }
        if (at < 0) fail('planted: no read of address 0 in paging');
        else {
          const p = go('b-paging-plant', 'paging', 3, ['--plant-mem', (0x4000 | (F.unpackRow(d, hdr + (at - 1) * 8).addr & 0x1FFF)).toString(16)]);
          if (!p.result || exitCodeOf(p.result) !== 1 || p.result.kind !== 'din' || p.result.row !== at) fail('planted ROM byte: expected exit 1, kind din at row ' + at + '; got ' + (p.result ? p.result.result + ' ' + p.result.kind + ' row ' + p.result.row : 'no result'));
          else console.log('planted ROM byte (EXROM 4000, bit 0, the block RAM image): found at row ' + p.result.row + ', kind ' + p.result.kind);
        }
      }
    }
    // the RAM check bites: one byte of the model's array changed at the end is found (the compare reads the model through the backdoor)
    { const r = boot0;
      if (r && r.result) {
        const copy = RUN + 'b-boot5-ramplant2'; for (const ext of ['rows', 'ins', 'ramend']) copyFileSync(r.hdl + '.' + ext, copy + '.' + ext);
        const dd = readFileSync(copy + '.ramend'); dd[F.HEADER_BYTES + 0x5123] ^= 1; writeFileSync(copy + '.ramend', dd);
        const q = compare(r.js, copy);
        if (exitCodeOf(q) !== 1 || q.kind !== 'ram') fail('planted RAM byte: expected exit 1, kind ram; got ' + q.result + ' ' + q.kind); else console.log('planted RAM byte in the end image (read through the model): found, exit 1, kind ram');
      } }
  } else {
    // the block RAM build (--ram bram): boots 5 frames equal
    expectMatch('boot 5 frames, --ram bram', go('b-boot5-bram', 'boot', 5, [], 'bram'));
    expectMatch('int-mix 20 frames, SDRAM edge 0', go('b-im20', 'int-mix', 20, ['--mach-edge', 0]));
  }
  console.log('bench time ' + ((Date.now() - t1) / 1000).toFixed(1) + ' s');
}
if (part === 'video') {
  if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
  makeRoms(); mkdirSync(ROOT + 'out/fpga', { recursive: true }); writeFileSync(ROOT + 'out/fpga/palette.hex', paletteHex());
  const RUN = ROOT + 'out/fpga/board/run/'; mkdirSync(RUN, { recursive: true });
  const tb = Date.now(); const bench = await buildBoardMachine({ video: true });
  console.log('video bench ' + (bench.built ? 'built' : 'up to date') + ' in ' + Math.round((Date.now() - tb) / 1000) + ' s (not counted below)');
  const t1 = Date.now(); const FT = 896 * 524, PAL = paletteHex().trim().split('\n').map((h) => [0, 2, 4].map((k) => parseInt(h.slice(k, k + 2), 16)));
  const runVideo = (tag, scenario, frames, extra) => {
    const js = traceCached(scenario, frames, { stops: 'after', frames: true });
    const hdl = RUN + tag;
    const b = spawnSync(bench.exe, [js.prefix, hdl, '--replay', 'stop,int', '--hdl-ports', 'F4,FF,odd', '--no-regs', ...extra], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
    if (b.status !== 0) { fail(tag + ': the bench exited ' + b.status + ': ' + b.stdout.slice(-600) + b.stderr.slice(-600)); return null; }
    const V = { frames: [], text: b.stdout };
    for (const l of b.stdout.split('\n')) {
      let m;
      if ((m = l.match(/^VIDEO frame (\d+) origin (-?\d+) whole (\d) length (-?\d+) syncerrors (-?\d+) first (-?\d+)/))) V.frames[+m[1]] = { origin: +m[2], whole: +m[3], length: +m[4], syncerrors: +m[5], first: +m[6] };
      else if ((m = l.match(/^VIDEO slip (\d+)/))) V.slip = +m[1];
      else if ((m = l.match(/^VIDEO crc (\d+) ([0-9a-f]{8})/))) (V.crc ??= [])[+m[1]] = m[2];
      else if ((m = l.match(/^VIDEO badtokens (\d+) dropped (\d+) clocks (\d+)/))) { V.bad = +m[1]; V.dropped = +m[2]; V.clocks = +m[3]; }
      else if ((m = l.match(/^VIDEO mark_hc (\d+) (\d+) pulses (\d+)/))) { V.mkMin = +m[1]; V.mkMax = +m[2]; V.pulses = +m[3]; }
      else if ((m = l.match(/^VIDEO margin_next (\d+) margin_prev (\d+) reads (\d+)/))) { V.next = +m[1]; V.prev = +m[2]; V.reads = +m[3]; }
    }
    // the pictures: each whole DVI frame against the JS window frame of the same number, every row twice, through the palette
    const dvi = readFileSync(hdl + '.dvi'), jsf = F.readFileKind(js.prefix + '.frames', 'frames'), nWhole = V.frames.length;
    V.jsCrc = []; for (let i = 0; i * 153600 + 153600 <= jsf.length; i++) V.jsCrc.push(crc32(jsf.subarray(i * 153600, i * 153600 + 153600)));
    V.diff = [], V.diff1 = [];      // pictures differing: all pixels, and those outside row 0
    for (let i = 0; i < nWhole; i++) {
      let d = 0, d1 = 0;
      if (i * 153600 + 153600 > jsf.length) { V.diff.push(-1); V.diff1.push(-1); continue; }
      for (let y = 0; y < 480; y++) for (let x = 0; x < 640; x++) {
        const c = PAL[jsf[i * 153600 + (y >> 1) * 640 + x]], o = i * 921600 + (y * 640 + x) * 3;
        if (dvi[o] !== c[0] || dvi[o + 1] !== c[1] || dvi[o + 2] !== c[2]) { d++; if (y > 0) d1++; }
      }
      V.diff.push(d); V.diff1.push(d1);
    }
    return V;
  };
  // the frame CRC of the report (ts_framecrc): CRC-32 (IEEE) over the window pixels, colour 8 folded to 0, against the same CRC taken from the JS machine's .frames
  const CT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xEDB88320 : c >>> 1; return c; });
  const crc32 = (buf) => { let c = -1; for (let i = 0; i < buf.length; i++) c = CT[(c ^ (buf[i] === 8 ? 0 : buf[i])) & 255] ^ (c >>> 8); return ((c ^ -1) >>> 0).toString(16).padStart(8, '0'); };
  const show = (tag, V) => console.log(tag + ': frames ' + V.frames.length + ' (whole ' + V.frames.filter((f) => f.whole).length + '), lengths ' + V.frames.map((f) => f.length).join('/') + ', sync errors ' + V.frames.map((f) => f.syncerrors).join('/') + ', picture differences ' + V.diff.join('/') + ' (outside row 0: ' + V.diff1.join('/') + ')' + ', SLIP ' + V.slip + ', mark at hc ' + V.mkMin + '-' + V.mkMax + ', margin ' + V.next + '/' + V.prev + ', bad tokens ' + V.bad + ', dropped ' + V.dropped);
  // checks. Frame 0 starts where the first mark loaded the counters: the raster begins MK_HC + 1 = 4 clocks into its first line (no hsync before it, so that row is not placed by a monitor), so frame 0 may differ in row 0 and
  // have up to 4 syncerrors; the same holds for the frame after a slip. Everything else must be exact.
  const common = (tag, V, plant) => {
    if (!V) return false;
    let ok = true; const bad = (m) => { fail(tag + ': ' + m); ok = false; };
    if (V.bad !== 0) bad('bad tokens ' + V.bad);
    if (V.next < 300 || V.prev < 300) bad('line buffer margin ' + V.next + ' / ' + V.prev + ' clocks, want over 300');
    V.frames.forEach((f, i) => {
      if (i === 0 || (plant && (i === 2 || i === 3))) { if (f.syncerrors > 4) bad('frame ' + i + ': ' + f.syncerrors + ' sync errors (at most 4 after a load)'); }
      else if (f.syncerrors !== 0) bad('frame ' + i + ': ' + f.syncerrors + ' sync errors, first at raster position ' + f.first);
      if (V.diff1[i] !== 0) bad('frame ' + i + ': ' + V.diff1[i] + ' pixels differ outside row 0');
      if (i > 0 && !(plant && i === 3) && V.diff[i] !== 0) bad('frame ' + i + ': ' + V.diff[i] + ' pixels differ');
      if (i > 0 && !(plant && (i === 2 || i === 3)) && f.length !== FT && f.length !== -1) bad('frame ' + i + ' has ' + f.length + ' clocks, want ' + FT);
    });
    return ok;
  };
  const R1 = runVideo('v-boot-p0', 'boot', 3, ['--pix-phase', '0']), R2 = runVideo('v-boot-p12', 'boot', 3, ['--pix-phase', '12']), R3 = runVideo('v-modes-p28', 'modes', 5, ['--pix-phase', '28']);
  for (const [tag, V] of [['boot 3 frames, clk_pix phase 0', R1], ['boot 3 frames, phase 3/8', R2], ['modes 5 frames, phase 7/8', R3]]) {
    if (common(tag, V, false)) {
      const nc = Math.min((V.crc ?? []).length, V.jsCrc.length);
      if (nc < 2) fail(tag + ': only ' + nc + ' frame CRCs to compare');
      for (let i = 0; i < nc; i++) if (V.crc[i] !== V.jsCrc[i]) fail(tag + ': frame ' + i + ' CRC ' + V.crc[i] + ' (HDL) against ' + V.jsCrc[i] + ' (from the JS frame)');
      if (V.slip !== 0) fail(tag + ': SLIP ' + V.slip + ', want 0');
      if (V.mkMin < 2 || V.mkMax > 3) fail(tag + ': the mark came at counter ' + V.mkMin + '-' + V.mkMax + ', want 2-3 (the tolerance is -4 to +4 around 3)');
      show(tag, V); console.log(tag + ': frame CRCs of the report, ' + Math.min((V.crc ?? []).length, V.jsCrc.length) + ' frames, equal to the CRC of the JS frames (' + (V.crc ?? [])[Math.min(4, (V.crc ?? []).length - 1)] + ' for frame ' + Math.min(4, (V.crc ?? []).length - 1) + ')');
    }
  }
  { const f0 = readFileSync(RUN + 'v-boot-p0.dvi'); void f0; const jf = F.readFileKind(traceCached('boot', 3, { stops: 'after', frames: true }).prefix + '.frames', 'frames'); const mut = Uint8Array.from(jf.subarray(0, 153600)); mut[77777] ^= 1; if (crc32(mut) === crc32(jf.subarray(0, 153600))) fail('planted: one changed pixel gave the same CRC'); }
  // 3. planted: 8 clk_pix edges dropped in frame 2: SLIP 1 and the frame after has the picture again; one edge dropped: SLIP 0 (inside the tolerance)
  const R4 = runVideo('v-drop8', 'boot', 5, ['--drop', '2,8']), R5 = runVideo('v-drop1', 'boot', 5, ['--drop', '2,1']);
  if (common('8 edges dropped in frame 2', R4, true)) {
    if (R4.dropped !== 8 || R4.slip !== 1) fail('8 edges dropped: dropped ' + R4.dropped + ', SLIP ' + R4.slip + ', want 8 and 1');
    else if (R4.frames.length < 4 || R4.diff1[3] !== 0 || R4.diff[3] > 8) fail('8 edges dropped: the frame after is not the picture again (' + R4.diff[3] + ' pixels differ)');
    else console.log('8 edges dropped in frame 2: SLIP 1 (the mark came at counter ' + R4.mkMax + ' of 896), the next frame equals the picture again but for ' + R4.diff[3] + ' pixels of its first row (the load starts the raster 4 clocks into it); margin ' + R4.next + '/' + R4.prev);
  }
  if (common('1 edge dropped in frame 2', R5, false)) {
    if (R5.dropped !== 1 || R5.slip !== 0) fail('1 edge dropped: dropped ' + R5.dropped + ', SLIP ' + R5.slip + ', want 1 and 0');
    else console.log('1 edge dropped in frame 2: SLIP 0 (inside the 4-clock tolerance), every frame equal; the mark came at counter ' + R5.mkMin + '-' + R5.mkMax);
  }
  // 4. a machine reset in frame 2 (the dev reset frame): the machine restarts, the doubler loads its raster again from the next mark and does not count it: SLIP 0; the last frames are whole again
  { const R6 = runVideo('v-reset', 'boot', 6, ['--reset', '2']);
    if (R6) {
      const nf = R6.frames.length, last = R6.frames[nf - 1], prev = R6.frames[nf - 2];
      if (R6.bad !== 0) fail('machine reset in frame 2: bad tokens ' + R6.bad);
      else if (R6.slip !== 0) fail('machine reset in frame 2: SLIP ' + R6.slip + ', want 0 (a reset is not a slip)');
      else if (nf < 5 || !prev.whole || prev.syncerrors !== 0 || prev.length !== FT) fail('machine reset in frame 2: the frames after it are not whole and exact (' + R6.frames.map((f) => f.length + '/' + f.syncerrors).join(' ') + ')');
      else console.log('machine reset in frame 2: SLIP 0, ' + nf + ' frames, lengths ' + R6.frames.map((f) => f.length).join('/') + ', sync errors ' + R6.frames.map((f) => f.syncerrors).join('/'));
    } }
  console.log('bench time ' + ((Date.now() - t1) / 1000).toFixed(1) + ' s');
}
if (part === 'hdmi') {
  // F6 part 2 (fpga/F6_BRIEF.md): the video bench with ts_doubler at HDMI = 1, ts_hdmi_xs and a sample counter in clk_mach (a new sample every 640 clocks) in place of ts_audio. The bench dumps every word
  // of the three channels; the decode and the checks are fpga/hdmi-ref.mjs's. Boot 3 frames at clk_pix phases 0 and 3/8, modes 3 frames at 7/8: the decoded pictures equal the JS window frames with every row
  // twice, SLIP 0, every sample once and in order, UR 0, OV 0, the decode checks of part 1 on the stream. Planted: sample 300 changed 8 clocks after the toggle (n-1 repeated, n missing); a machine reset in frame 2 leaves UR and OV at 0.
  if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
  makeRoms(); mkdirSync(ROOT + 'out/fpga', { recursive: true }); writeFileSync(ROOT + 'out/fpga/palette.hex', paletteHex());
  const RUN = ROOT + 'out/fpga/board/run/'; mkdirSync(RUN, { recursive: true });
  const tb = Date.now(); const bench = await buildBoardMachine({ hdmi: true });
  console.log('hdmi bench ' + (bench.built ? 'built' : 'up to date') + ' in ' + Math.round((Date.now() - tb) / 1000) + ' s (not counted below)');
  const t1 = Date.now(), FT = 896 * 524, P = H.rasterOf(H.MACHINE_RASTER), PAL = paletteHex().trim().split('\n').map((h) => [0, 2, 4].map((k) => parseInt(h.slice(k, k + 2), 16)));
  const CTLS = new Set(H.CTL);
  const runH = (tag, scenario, frames, extra) => {
    const js = traceCached(scenario, frames, { stops: 'after', frames: true }), hdl = RUN + tag;
    const b = spawnSync(bench.exe, [js.prefix, hdl, '--replay', 'stop,int', '--hdl-ports', 'F4,FF,odd', '--no-regs', '--hdmi-dump', hdl + '.words', ...extra], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
    if (b.status !== 0) { fail(tag + ': the bench exited ' + b.status + ': ' + b.stdout.slice(-500) + b.stderr.slice(-500)); return null; }
    const V = { tag, js };
    let m; if ((m = b.stdout.match(/VIDEO slip (\d+)/))) V.slip = +m[1];
    if ((m = b.stdout.match(/VIDEO hdmi smp (\d+) acr (\d+) ur (\d+) ov (\d+) made (\d+)/))) { V.smp = +m[1]; V.acr = +m[2]; V.ur = +m[3]; V.ov = +m[4]; V.made = +m[5]; }
    const buf = readFileSync(hdl + '.words'), u = new Uint16Array(buf.buffer, buf.byteOffset, buf.length / 2), n = u.length / 3;
    V.n = n; V.u = u; return V;
  };
  // the stream of whole frames: it starts at the first character that is not a control token (the first pixel, 4 clocks into line 0), and the checks take that offset as pos0
  const analyse = (V, from = 0) => {
    let f0 = from; while (f0 < V.n && CTLS.has(V.u[3 * f0]) && CTLS.has(V.u[3 * f0 + 1]) && CTLS.has(V.u[3 * f0 + 2])) f0++;
    const nF = Math.floor((V.n - f0 + 4) / FT), len = nF * FT - 4;
    const w = [0, 1, 2].map((c) => { const a = new Uint16Array(len); for (let i = 0; i < len; i++) a[i] = V.u[3 * (f0 + i) + c]; return a; });
    V.nF = nF; V.dec = H.decode(w, { start: 'video' });
    V.chk = H.checkDecoded(P, V.dec, { vic: 0, N: 6272, CTS: 31360, nFrames: nF, pos0: 4 });
    return V;
  };
  const seqErrors = (got) => { const e = []; for (let i = 1; i < got.length; i++) if (got[i].l !== ((got[0].l + i) & 0xFFFF) || got[i].r !== got[i].l) { e.push('sample ' + i + ' is ' + got[i].l + '/' + got[i].r + ', want ' + ((got[0].l + i) & 0xFFFF)); break; } return e; };
  const check = (V) => {
    const tag = V.tag; let ok = true; const bad = (m) => { fail(tag + ': ' + m); ok = false; };
    if (V.nF < 2) bad('only ' + V.nF + ' whole frames in the dump');
    for (const m of V.chk.errors.slice(0, 4)) bad('decode: ' + m);
    for (const m of seqErrors(V.chk.samples)) bad(m);
    const need = Math.floor((V.nF * FT - 4) / 640) - 6;
    if (V.chk.samples.length < need) bad('only ' + V.chk.samples.length + ' samples in packets, want at least ' + need);
    if (V.slip !== 0) bad('SLIP ' + V.slip + ', want 0');
    if (V.ur !== 0 || V.ov !== 0) bad('UR ' + V.ur + ' OV ' + V.ov + ', want 0 and 0');
    // the pictures: every decoded frame against the JS window frame of the same number, every row twice, through the palette
    const jsf = F.readFileKind(V.js.prefix + '.frames', 'frames'); let diff = 0, diff1 = 0, shown = 0;
    for (let i = 0; i < V.nF; i++) {
      if (i * 153600 + 153600 > jsf.length) break;
      for (let y = 0; y < 480; y++) for (let x = 0; x < 640; x++) {
        const pos = i * FT - 4 + y * 896 + x; if (pos < 0) continue;
        const c = PAL[jsf[i * 153600 + (y >> 1) * 640 + x]], d = V.dec.rgb[pos], got = [(d >> 16) & 255, (d >> 8) & 255, d & 255];
        if (V.dec.kind[pos] !== 2 || got[0] !== c[0] || got[1] !== c[1] || got[2] !== c[2]) { diff++; if (y > 0) diff1++; shown++; }
      }
    }
    if (diff1 !== 0) bad(diff1 + ' picture pixels differ outside row 0');
    if (!ok) return;
    console.log(tag + ': ' + V.nF + ' whole frames, ' + V.dec.packets.length + ' packets, ' + V.chk.samples.length + ' samples in order (first ' + V.chk.samples[0].l + '), AS ' + V.smp + ' ACR ' + V.acr + ' UR ' + V.ur + ' OV ' + V.ov + ', SLIP ' + V.slip + ', pictures equal (row 0 of frame 0 differs in ' + diff + ' pixels: the load starts the raster 4 clocks into it)');
  };
  for (const [tag, sc, fr, ph] of [['h-boot-p0', 'boot', 3, '0'], ['h-boot-p12', 'boot', 3, '12'], ['h-modes-p28', 'modes', 3, '28']]) { const V = runH(tag, sc, fr, ['--pix-phase', ph]); if (V) check(analyse(V)); }
  // planted: sample 300 changes 8 clocks after the toggle: the sample taken is 299 again and 300 is missing
  { const V = runH('h-late', 'boot', 3, ['--late', '300']);
    if (V) { analyse(V); const g = V.chk.samples, k = g.findIndex((s, i) => i > 0 && s.l === 299 && g[i - 1].l === 299), has300 = g.some((s) => s.l === 300), seq = seqErrors(g);
      if (k > 0 && !has300 && seq.length) console.log('planted: the sample changed 8 clocks after the toggle is found (299 twice at packet sample ' + k + ', 300 missing; ' + seq[0] + ') (the unit expects it)');
      else fail('planted late sample not found as expected (299 twice at ' + k + ', 300 present ' + has300 + ', ' + seq.join()); } }
  // a machine reset in frame 2: the doubler loads again, ts_hdmi restarts clear: UR and OV stay 0, SLIP 0
  // The words after the restart are decoded and checked like a load: the restart is the end of the last long run of control words (the counters sit at (0, 0) while hrst is high), the frames
  // from there are whole (analyse from that point), the samples in packets run in order from the first one after the restart, and every island of the stream decodes with syndrome 0.
  { const V = runH('h-reset', 'boot', 6, ['--reset', '2']);
    if (V) {
      let run = 0, from = -1, nruns = 0;
      for (let i = 0; i < V.n; i++) { if (CTLS.has(V.u[3 * i]) && CTLS.has(V.u[3 * i + 1]) && CTLS.has(V.u[3 * i + 2])) run++; else { if (run >= 5000) { from = i; nruns++; } run = 0; } }
      if (V.ur !== 0 || V.ov !== 0 || V.slip !== 0) fail('after a machine reset in frame 2: UR ' + V.ur + ' OV ' + V.ov + ' SLIP ' + V.slip + ', want 0 0 0');
      else if (nruns < 2) fail('machine reset in frame 2: found ' + nruns + ' long control run(s), want the load and the restart');
      else {
        analyse(V, from); const g = V.chk.samples, n0 = Math.ceil((from + 4) / 640), bad = [...V.chk.errors.slice(0, 3), ...seqErrors(g)];
        const nulls = V.dec.packets.filter((p) => p.bytes.every((b) => b === 0)).length, badSynd = V.dec.packets.filter((p) => p.synd.some((s) => s)).length;
        if (bad.length) fail('machine reset in frame 2, frames after the restart: ' + bad.join(' | '));
        else if (V.nF < 2) fail('machine reset in frame 2: only ' + V.nF + ' whole frames after the restart');
        else if (badSynd) fail('machine reset in frame 2: ' + badSynd + ' packets after the restart with a bad syndrome');
        else if (!g.length || Math.abs(g[0].l - n0) > 2) fail('machine reset in frame 2: first sample after the restart is ' + (g.length ? g[0].l : 'none') + ', want about ' + n0);
        else console.log('machine reset in frame 2: UR 0 OV 0 SLIP 0; ' + V.nF + ' whole frames from the restart (char ' + from + '), decode clean, ' + V.dec.packets.length + ' packets all with syndrome 0 (' + nulls + ' null), ' + g.length + ' samples in order from ' + g[0].l + ' (about ' + n0 + ' expected) (AS ' + V.smp + ' ACR ' + V.acr + ' counted since the restart)');
      }
    } }
  console.log('bench time ' + ((Date.now() - t1) / 1000).toFixed(1) + ' s');
}
if (part === 'keys') {
  if (!have('verilator')) { console.log('NOT RUN: Verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
  const table = writeTable();      // out/fpga/keys.hex, the table the RTL reads
  const tb = Date.now();
  const b = await buildBoardBench({ name: 'keys', top: 'ts_keys', prefix: 'Vts_keys', files: ['uart_rx', 'keyframe', 'kbframe', 'hidkeys', 'membrane', 'keys'].map((f) => 'fpga/rtl/board/ts_' + f + '.v'), cpp: 'fpga/sim/board/keys_bench.cpp', extra: [ROOT + 'out/fpga/keys.hex'] });
  console.log('keys bench ' + (b.built ? 'built' : 'up to date') + ' in ' + Math.round((Date.now() - tb) / 1000) + ' s (not counted below)');
  const t1 = Date.now();
  const RUN = ROOT + 'out/fpga/board/run/'; mkdirSync(RUN, { recursive: true });
  const hex = (a) => a.map((x) => x.toString(16).padStart(2, '0')).join(' ');
  const idx = (k) => 5 * k.row + k.bit;
  if (idx(CS) !== 0 || idx(SS) !== 36) fail('CAPS SHIFT / SYMBOL SHIFT are at key bits ' + idx(CS) + ' and ' + idx(SS) + ', the RTL has 0 and 36');
  const maskOf = (set) => { let v = 0n; for (const s of set) { const [r, bt] = s.split(',').map(Number); v |= 1n << BigInt(5 * r + bt); } return v; };
  const hex10 = (v) => v.toString(16).padStart(10, '0');
  const kbFrame = (mods, us) => [0x57, 0xAB, 0x01, mods, 0, ...us, ...Array(6 - us.length).fill(0)];
  const bench = (name, lines, args = []) => {
    const f = RUN + 'keys-' + name + '.script'; writeFileSync(f, lines.join('\n') + '\n');
    const r = spawnSync(b.exe, [f, ...args], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
    const qs = []; for (const l of r.stdout.split('\n')) { if (!l.startsWith('keys=')) continue; const o = {}; for (const w of l.split(' ')) { const [k, v] = w.split('='); o[k] = v ?? ''; } qs.push(o); }
    return { status: r.status, qs, out: r.stdout };
  };
  const usages = Object.keys(USAGES).map(Number);
  let seed = 12345; const rnd = (n) => { seed = (seed * 1103515245 + 12345) >>> 0; return (seed >>> 8) % n; };
  // 1. every usage with no modifier, with Shift, with Ctrl; six keys at once; modifiers alone; release
  { const cases = [];
    for (const u of usages) for (const mods of [0, 0x02, 0x01]) cases.push([mods, [u]]);
    for (const u of [0x84, 0x9E, 0xE1, 0xFF]) for (const mods of [0, 0x02]) cases.push([mods, [u]]);   // usages with bit 7 set press nothing (no alias onto 0 to 127)
    for (const mods of [0x20, 0x10, 0x04, 0x40, 0x03, 0x22]) cases.push([mods, []]);
    for (const mods of [0x04, 0x20]) cases.push([mods, [4]]);
    for (let i = 0; i < 60; i++) { const n = 1 + rnd(6); cases.push([[0, 0x02, 0x01, 0x20, 0x10, 0x22, 0x04][rnd(7)], Array.from({ length: n }, () => usages[rnd(usages.length)])]); }
    cases.push([0, []]);
    const lines = []; for (const [mods, us] of cases) lines.push('B 0 245 ' + hex(kbFrame(mods, us)), 'I 200', 'Q');
    const r = bench('table', lines); let bad = 0;
    if (r.status !== 0 || r.qs.length !== cases.length) fail('table: bench exit ' + r.status + ', ' + r.qs.length + ' of ' + cases.length + ' readings');
    else cases.forEach(([mods, us], i) => { const want = hex10(maskOf(keysFrom(table, mods, us))); if (r.qs[i].keys !== want) { if (bad++ < 5) fail('table: mods ' + mods.toString(16) + ' usages ' + us.join(',') + ': keys ' + r.qs[i].keys + ', want ' + want); } });
    if (!bad && r.qs.length) console.log('table: ' + cases.length + ' frames (every usage with no modifier, Shift, Ctrl; usages 128 and above press nothing; modifiers alone; 60 random frames of up to six keys; release) all equal to the generated reference; HID ' + r.qs[r.qs.length - 1].hid + ' err ' + r.qs[r.qs.length - 1].err);
  }
  // 2. both pins at once: keys_n is the AND (the down sets are or-ed); a frame is never mixed across pins
  { const A = kbFrame(0x02, [4, 5]), B = kbFrame(0x01, [0x1E]), want = (m1, u1, m2, u2) => hex10(maskOf(keysFrom(table, m1, u1)) | maskOf(keysFrom(table, m2, u2)));
    const lines = ['BB 245 ' + hex(A) + ' / ' + hex(B), 'I 200', 'Q',
      'B 0 245 ' + hex(kbFrame(0, [])), 'I 200', 'Q',                                   // pin 0 released: only pin 71's keys
      'B 1 245 ' + hex(kbFrame(0, [])), 'I 200', 'Q',                                   // both released
      'B 0 245 ' + hex(A.slice(0, 6)), 'B 1 245 ' + hex(B), 'B 0 245 ' + hex(A.slice(6)), 'I 200', 'Q'];   // pin 0's frame split around pin 1's whole frame
    const r = bench('pins', lines); const wants = [want(0x02, [4, 5], 0x01, [0x1E]), want(0, [], 0x01, [0x1E]), want(0, [], 0, []), want(0x02, [4, 5], 0x01, [0x1E])];
    if (r.status !== 0 || r.qs.length !== 4) fail('pins: bench exit ' + r.status);
    else { wants.forEach((w, i) => { if (r.qs[i].keys !== w) fail('pins: reading ' + i + ' keys ' + r.qs[i].keys + ', want ' + w); }); console.log('both pins: the AND of two frames sent at once, each released alone, and a frame split around the other pin\'s whole frame: right (' + r.qs.map((q) => q.keys).join(' ') + ')'); }
  }
  // 3. developer frames from either pin; tape frames
  { const rnd8 = (n) => Array.from({ length: n }, () => rnd(256)); const sum = (a) => a.reduce((x, y) => x + y, 0) & 255;
    const lines = []; const tapes = [rnd8(1), rnd8(17), rnd8(255)];
    for (const pin of [0, 1]) for (const t of [0x81, 0x83, 0x84, 0x85, 0x86]) lines.push('B ' + pin + ' 245 57 ab ' + t.toString(16), 'I 30000', 'Q');
    for (const pin of [0, 1]) for (const d of tapes) lines.push('B ' + pin + ' 245 ' + hex([0x57, 0xAB, 0x82, d.length, ...d, sum(d)]), 'I 20000', 'Q');
    lines.push('B 0 245 ' + hex([0x57, 0xAB, 0x82, 5, 1, 2, 3, 4, 5, 99]), 'I 2000', 'Q');                         // a bad sum: nothing delivered, terr + 1
    const r = bench('dev', lines, ['--tape-ready', 7]);
    if (r.status !== 0 || r.qs.length !== 10 + 6 + 1) fail('dev frames: bench exit ' + r.status + ', ' + r.qs.length + ' readings');
    else {
      let ok = true; const names = { 0x81: 'rst', 0x83: 'clr', 0x84: 'play', 0x85: 'stop', 0x86: 'dump' };
      [0, 1].forEach((pin, pi) => [0x81, 0x83, 0x84, 0x85, 0x86].forEach((t, ti) => {
        const q = r.qs[pi * 5 + ti]; const k = names[t];
        for (const n of ['rst', 'clr', 'play', 'stop', 'dump']) { const want = n === k ? (n === 'rst' ? 28224 : 1) : 0; const got = Number(q[n]); if (n === 'rst' ? Math.abs(got - want) > 2 : got !== want) { ok = false; fail('dev frame ' + t.toString(16) + ' on pin ' + (70 + pin) + ': ' + n + ' = ' + got + ', want ' + want); } }
      }));
      [0, 1].forEach((pin, pi) => tapes.forEach((d, di) => { const q = r.qs[10 + pi * 3 + di]; if (q.tape !== d.map((x) => x.toString(16).padStart(2, '0')).join('')) { ok = false; fail('tape frame of ' + d.length + ' bytes on pin ' + (70 + pin) + ': delivered ' + q.tape.length / 2 + ' bytes, not equal'); } }));
      const lastq = r.qs[16], before = r.qs[15];
      if (lastq.tape !== '' || Number(lastq.terr) !== Number(before.terr) + 1) { ok = false; fail('a tape frame with a bad sum: delivered "' + lastq.tape + '", terr ' + before.terr + ' -> ' + lastq.terr + ' (want nothing and +1)'); }
      if (ok) console.log('developer frames on both pins: reset 1 ms (28,224 clocks), clear, play, stop, dump one pulse each and nothing else; tape frames of 1, 17 and 255 bytes delivered in order (port ready one clock in 7); a bad sum delivers nothing and counts TAPE ERR ' + lastq.terr);
    }
  }
  // 3b. F7 frames (brief 2.6, 4.2): 87 t (select), 88 and 89 (bytes with their destination), 8B (menu), both pins; bad sums count in IERR (img_bad), not TAPE ERR; a bad t counts ERR; P71 counts pin 71 alone
  { const sum = (a) => a.reduce((x, y) => x + y, 0) & 255; const h2 = (n) => n.toString(16).padStart(2, '0');
    const d88 = [1, 2, 3, 0xFF, 0x80], f88 = [0x57, 0xAB, 0x88, d88.length, ...d88, sum(d88)];
    const d89 = [0x03, 0x05, ...Array.from('CLASSIC ', (c) => c.charCodeAt(0))], f89 = [0x57, 0xAB, 0x89, 10, ...d89, sum(d89)];
    const lines = [];
    for (const pin of [0, 1]) lines.push('B ' + pin + ' 245 57 ab 8b', 'I 3000', 'Q');                              // 0, 1: menu
    for (const t of [1, 2, 3]) lines.push('B 0 245 57 ab 87 ' + h2(t), 'I 3000', 'Q');                               // 2-4
    lines.push('B 1 245 57 ab 87 02', 'I 3000', 'Q');                                                               // 5: pin 71
    lines.push('B 0 245 57 ab 87 00', 'I 3000', 'Q', 'B 0 245 57 ab 87 05', 'I 3000', 'Q');                          // 6, 7: bad t, ERR (4 is the storage program's place)
    lines.push('B 0 245 ' + hex(f88), 'I 20000', 'Q', 'B 1 245 ' + hex(f88), 'I 20000', 'Q');                         // 8, 9: bytes dst 1
    lines.push('B 0 245 ' + hex(f89), 'I 20000', 'Q');                                                              // 10: dst 2
    lines.push('B 0 245 ' + hex([...f88.slice(0, -1), f88[f88.length - 1] ^ 1]), 'I 20000', 'Q');                    // 11: bad sum
    lines.push('B 0 245 ' + hex([0x57, 0xAB, 0x89, 9, 1, 2, 3, 4, 5, 6, 7, 8, 9, 45]), 'I 20000', 'Q');             // 12: 89 with n = 9
    lines.push('B 0 245 ' + hex(f88), 'I 20000', 'Q');                                                              // 13: a good one after
    const r = bench('f7', lines, ['--tape-ready', 7]);
    if (r.status !== 0 || r.qs.length !== 14) fail('F7 frames: bench exit ' + r.status + ', ' + r.qs.length + ' readings');
    else {
      let ok = true; const chk = (c, m) => { if (!c) { ok = false; fail('F7 frames: ' + m); } };
      const q = r.qs; chk(q[0].menu === '1' && q[1].menu === '1', 'menu frames: ' + q[0].menu + ' ' + q[1].menu);
      [1, 2, 3].forEach((t, i) => chk(q[2 + i].sel === String(t), 'select ' + t + ' read ' + q[2 + i].sel));
      chk(q[5].sel === '2', 'select on pin 71'); chk(Number(q[5].hid) === Number(q[4].hid), 'select is no keyboard frame');
      chk(q[6].sel === '' && Number(q[6].err) === Number(q[5].err) + 1 && q[7].sel === '' && Number(q[7].err) === Number(q[5].err) + 2, 'bad t: ERR ' + q[5].err + ' ' + q[6].err + ' ' + q[7].err);
      const want88 = d88.map((x, i) => '1:' + h2(x) + (i === 0 ? 'f' : '')).join(',') + ',';
      chk(q[8].img === want88 && q[9].img === want88 && q[8].tape === '', 'frame 88 bytes: "' + q[8].img + '" and "' + q[9].img + '", want "' + want88 + '"');
      chk(q[10].img === d89.map((x, i) => '2:' + h2(x) + (i === 0 ? 'f' : '')).join(',') + ',', 'frame 89 bytes: "' + q[10].img + '"');
      chk(q[11].img === '' && q[11].bad === '1' && q[11].terr === q[10].terr, 'bad sum of an 88: nothing delivered, bad ' + q[11].bad + ', terr ' + q[11].terr);
      chk(q[12].img === '' && q[12].bad === '1', 'an 89 with n 9: bad ' + q[12].bad + ' img "' + q[12].img + '"');
      chk(q[13].img === want88, 'a good 88 after the faults'); chk(Number(q[13].p71) === Number(q[9].p71) && Number(q[13].err) === Number(q[7].err), 'counts after');
      if (ok) console.log('F7 frames on both pins: 8B menu, 87 select (t 1-3 on either pin; t 0 and 5 count ERR), 88 and 89 deliver their bytes with destination 1 and 2 and the first byte marked, a bad sum or an 89 with n not 10 counts as img_bad and nothing is delivered (TAPE ERR unchanged)');
    }
  }
  // gap rule, framing error and unknown types: each drops its frame, counts ERR and the next frame works
  { const A = kbFrame(0x02, [4]), want = hex10(maskOf(keysFrom(table, 0x02, [4])));
    const lines = ['B 0 245 ' + hex(A.slice(0, 7)), 'I 60000', 'B 0 245 ' + hex(A), 'I 200', 'Q',       // a gap of more than 2 ms inside a frame: dropped (the tail restarts nothing), err 1; then a whole frame
      'E 0 245 55', 'I 100', 'B 0 245 ' + hex(A), 'I 200', 'Q',                                         // a framing error between frames: err 2
      'B 0 245 57 ab 7e', 'B 0 245 ' + hex(A), 'I 200', 'Q'];                                            // an unknown type: err 3
    const r = bench('err', lines);
    if (r.status !== 0 || r.qs.length !== 3) fail('errors: bench exit ' + r.status);
    else { r.qs.forEach((q, i) => { if (q.keys !== want) fail('errors: reading ' + i + ' keys ' + q.keys + ', want ' + want); if (Number(q.err) !== i + 1) fail('errors: reading ' + i + ' ERR ' + q.err + ', want ' + (i + 1)); }); console.log('gap over 2 ms, framing error, unknown type: each counted in ERR (' + r.qs.map((q) => q.err).join(' ') + ') and the next frame is taken'); }
  }
  // 4. a rate 2% off
  for (const ratio of [0.98, 1.02]) {
    const cases = Array.from({ length: 30 }, () => [[0, 0x02, 0x01][rnd(3)], Array.from({ length: 1 + rnd(6) }, () => usages[rnd(usages.length)])]);
    const lines = [], pins = [], last = [0n, 0n]; for (const [mods, us] of cases) { const p = rnd(2); pins.push(p); lines.push('B ' + p + ' ' + (245 * ratio) + ' ' + hex(kbFrame(mods, us)), 'I 200', 'Q'); }
    const r = bench('rate' + ratio, lines); let bad = 0;
    if (r.status !== 0 || r.qs.length !== 30) fail('rate ' + ratio + ': bench exit ' + r.status);
    else cases.forEach(([mods, us], i) => { last[pins[i]] = maskOf(keysFrom(table, mods, us)); if (r.qs[i].keys !== hex10(last[0] | last[1])) bad++; });
    if (bad) fail('bytes at 115200 x ' + ratio + ': ' + bad + ' of 30 frames wrong'); else console.log('bytes at 115200 x ' + ratio + ': 30 frames right');
  }
  // 5. the membrane: a resistor model of the matrix, keys pressed and released at random; every column of a row that is connected to it through pressed keys reads low (ghosting: the stock keyboard has no diodes)
  { const components = (pressed) => {   // keys_n down set from the pressed set: row r reads column c low iff c is in r's connected component
      const keys = []; for (let r = 0; r < 8; r++) for (let c = 0; c < 5; c++) if (pressed >> BigInt(5 * r + c) & 1n) keys.push([r, c]);
      let down = 0n;
      for (let r = 0; r < 8; r++) { const rows = new Set([r]), cols = new Set(); let grow = true; while (grow) { grow = false; for (const [kr, kc] of keys) { if (rows.has(kr) && !cols.has(kc)) { cols.add(kc); grow = true; } if (cols.has(kc) && !rows.has(kr)) { rows.add(kr); grow = true; } } } for (const c of cols) down |= 1n << BigInt(5 * r + c); }
      return down; };
    const sets = [0n]; let ghosts = 0, clean = 0;
    for (let i = 0; i < 40; i++) { let m = 0n; const n = 1 + rnd(5); for (let k = 0; k < n; k++) m |= 1n << BigInt(rnd(40)); sets.push(m, 0n); }
    sets.push(0x01n | 0x02n | 0x20n, 1n << 36n);                 // an L of three keys (a ghost), then SYMBOL SHIFT alone
    const lines = []; for (const s of sets) lines.push('M ' + s.toString(16), 'I 9500', 'Q');
    const r = bench('membrane', lines); let bad = 0;
    if (r.status !== 0 || r.qs.length !== sets.length) fail('membrane: bench exit ' + r.status);
    else sets.forEach((s, i) => { const want = components(s); if (want !== s) ghosts++; else if (s) clean++; if (r.qs[i].keys !== hex10(want)) { if (bad++ < 5) fail('membrane: pressed ' + hex10(s) + ' read ' + r.qs[i].keys + ', want ' + hex10(want)); } });
    if (!bad && r.qs.length) console.log('membrane: ' + sets.length + ' changes (' + clean + ' clean sets equal the pressed set, ' + ghosts + ' with ghosting equal the connected-component rule, the rest releases) read right within one scan (9,500 clocks of 8,192 + settle)');
    // planted: columns D1 and D2 swapped in the wiring; the same sets must read wrong
    const p = bench('membrane-planted', lines, ['--swap-cols']); let wrong = 0;
    if (p.status !== 0 || p.qs.length !== sets.length) fail('membrane planted: bench exit ' + p.status);
    else sets.forEach((s, i) => { if (p.qs[i].keys !== hex10(components(s))) wrong++; });
    if (wrong < 10) fail('planted: columns D1 and D2 swapped differ in only ' + wrong + ' of ' + sets.length + ' readings (want many)'); else console.log('planted: columns D1 and D2 swapped: ' + wrong + ' of ' + sets.length + ' readings differ (found, as expected)');
  }
  // 6. the release build (RELEASE = 1): pin 71 takes key frames by the same table; pin 70, every developer frame and the tape frames on either pin do nothing; a dropped frame (gap, framing error) leaves the next one working
  { const br = await buildBoardBench({ name: 'keys-release', top: 'ts_keys', prefix: 'Vts_keys', files: ['uart_rx', 'keyframe', 'kbframe', 'hidkeys', 'membrane', 'keys'].map((f) => 'fpga/rtl/board/ts_' + f + '.v'), cpp: 'fpga/sim/board/keys_bench.cpp', args: ['-GRELEASE=1'], extra: [ROOT + 'out/fpga/keys.hex'] });
    const none = hex10(0n), A = kbFrame(0x02, [4, 5]), wantA = hex10(maskOf(keysFrom(table, 0x02, [4, 5])));
    const dev = [0x81, 0x83, 0x84, 0x85, 0x86, 0x8B].map((t) => [0x57, 0xAB, t]).concat([[0x57, 0xAB, 0x87, 1], [0x57, 0xAB, 0x88, 2, 1, 2, 3], [0x57, 0xAB, 0x82, 3, 1, 2, 3, 6], [0x57, 0xAB, 0x8C, 2]]);
    const lines = ['B 1 245 ' + hex(A), 'I 200', 'Q', 'B 0 245 ' + hex(kbFrame(0, [6])), 'I 200', 'Q', 'B 1 245 ' + hex(kbFrame(0, [])), 'I 200', 'Q'];
    for (const pin of [0, 1]) for (const d of dev) lines.push('B ' + pin + ' 245 ' + hex(d), 'I 30000', 'Q');
    lines.push('B 1 245 ' + hex(A.slice(0, 7)), 'I 60000', 'B 1 245 ' + hex(A), 'I 200', 'Q', 'B 1 245 ' + hex(kbFrame(0, [])), 'E 1 245 55', 'I 200', 'B 1 245 ' + hex(A), 'I 200', 'Q');
    const f = RUN + 'keys-release.script'; writeFileSync(f, lines.join('\n') + '\n');
    const r = spawnSync(br.exe, [f], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 }), qs = [];
    for (const l of r.stdout.split('\n')) { if (!l.startsWith('keys=')) continue; const o = {}; for (const w of l.split(' ')) { const [k, v] = w.split('='); o[k] = v ?? ''; } qs.push(o); }
    if (r.status !== 0 || qs.length !== 3 + 2 * dev.length + 2) fail('release form: bench exit ' + r.status + ', ' + qs.length + ' readings');
    else {
      let ok = true; const chk = (c, m) => { if (!c) { ok = false; fail('release form: ' + m); } };
      chk(qs[0].keys === wantA, 'a key frame on pin 71 read ' + qs[0].keys + ', want ' + wantA); chk(qs[1].keys === wantA, 'a frame on pin 70 changed the keys: ' + qs[1].keys); chk(qs[2].keys === none, 'release frame: ' + qs[2].keys);
      for (let i = 3; i < 3 + 2 * dev.length; i++) { const q = qs[i]; chk(['rst', 'clr', 'play', 'stop', 'dump'].every((n) => Number(q[n]) === 0) && (q.menu ?? '0') !== '1' && !q.sel && !q.img && !q.tape && q.keys === none, 'a developer frame did something: ' + JSON.stringify(q)); }
      chk(qs[qs.length - 2].keys === wantA, 'after a gap inside a frame: ' + qs[qs.length - 2].keys); chk(qs[qs.length - 1].keys === wantA, 'after a framing error: ' + qs[qs.length - 1].keys);
      if (ok) console.log('release form: key frames on pin 71 by the same table; pin 70 and ' + dev.length + ' kinds of developer and tape frames on both pins do nothing; a gap or a framing error drops the frame and the next works');
    }
  }
  console.log('bench time ' + ((Date.now() - t1) / 1000).toFixed(1) + ' s');
}
if (part === 'audio') {
  if (!have('verilator')) { console.log('NOT RUN: Verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
  const tb = Date.now();
  const files = ['fpga/rtl/board/ts_audio.v'];
  const b = await buildBoardBench({ name: 'audio', top: 'ts_audio', prefix: 'Vts_audio', files, cpp: 'fpga/sim/board/audio_bench.cpp' });
  const bp = await buildBoardBench({ name: 'audio-planted', top: 'ts_audio', prefix: 'Vts_audio', files, cpp: 'fpga/sim/board/audio_bench.cpp', args: ['-GLR=639', '-GBC=9'] });
  console.log('audio benches ' + (b.built || bp.built ? 'built' : 'up to date') + ' in ' + Math.round((Date.now() - tb) / 1000) + ' s (not counted below)');
  const t1 = Date.now(); const RUN = ROOT + 'out/fpga/board/run/'; mkdirSync(RUN, { recursive: true });
  const bench = (exe, name, lines) => { const f = RUN + 'audio-' + name + '.script'; writeFileSync(f, lines.join('\n') + '\n'); const r = spawnSync(exe, [f], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });
    const samples = [], q = []; for (const l of r.stdout.split('\n')) { let m; if ((m = /^S ([0-9a-f]{4}) ([0-9a-f]{4})/.exec(l))) { const s = (h) => { const v = parseInt(h, 16); return v > 32767 ? v - 65536 : v; }; samples.push([s(m[1]), s(m[2])]); } else if (l.startsWith('Q ')) { const w = l.split(' '); q.push({ lr: [+w[2], +w[3]], bh: [+w[5], +w[6]], bl: [+w[8], +w[9]], frames: +w[11], lrDiff: +w[13], pad: +w[15], pa: +w[17], peak: +w[19], ticks: +w[21] }); } }
    return { status: r.status, samples, q }; };
  // the formula (core/sound.js: TAPE_MIX 0.25 and the speaker XOR MIC; app/tsrun/sound.worklet.js: the AY's 47 kOhm and the SCLD's 100 kOhm, mono pan 0.5)
  const ayR = 100000 / 47000, ulaG = 0.95 / (1.5 * ayR + 1.25), ayG = ulaG * ayR;
  const level = (u, ay) => 32767 * (ulaG * u + ayG * 0.5 * (ay / 255));
  console.log('weights (worklet): ulaPathGain ' + ulaG.toFixed(5) + ', ayPathGain ' + ayG.toFixed(5) + ' (each AY channel at 0.5 in mono); full scale 32767 = 1.0; speaker 1.0 gives ' + level(1, 0).toFixed(0) + ', tape 0.25 gives ' + level(0.25, 0).toFixed(0) + ', the AY at 765 (three channels at 1.0) gives ' + level(0, 765).toFixed(0));
  // 1. format and edge spacing (a speaker square wave running)
  const edge = (r) => { const q = r.q[0]; const bad = []; if (q.lr[0] !== 320 || q.lr[1] !== 320) bad.push('LRCLK edges ' + q.lr.join('-') + ' clocks apart, want 320'); if (q.bh[0] !== 5 || q.bh[1] !== 5 || q.bl[0] !== 5 || q.bl[1] !== 5) bad.push('BCLK high ' + q.bh.join('-') + ' low ' + q.bl.join('-') + ', want 5 and 5'); if (q.pad !== 0) bad.push(q.pad + ' non-zero padding bits'); if (q.lrDiff !== 0) bad.push(q.lrDiff + ' frames with unequal slots'); if (q.frames < 190) bad.push('only ' + q.frames + ' frames'); return bad; };
  const base = ['RUN 1', 'SET 0 0 0 0', 'SQ spk 3000 1 150000', 'SQ spk 3000 1 128000', 'Q'];
  { const r = bench(b.exe, 'edges', base); const bad = r.status === 0 && r.q.length ? edge(r) : ['bench exit ' + r.status];
    if (bad.length) fail('format: ' + bad.join('; ')); else console.log('format: LRCLK edges exactly 320 clocks apart (44,100 Hz), BCLK 5 high and 5 low, 16 bits in 32-bit slots with the MSB one BCLK after the LRCLK edge (padding zero), both slots equal, ' + r.q[0].frames + ' frames, ' + r.q[0].ticks + ' sample ticks; PA enable ' + r.q[0].pa);
    const off = bench(b.exe, 'pa-off', ['RUN 0', 'W 2000', 'Q']); if (off.q[0]?.pa !== 0 || r.q[0].pa !== 1) fail('PA enable does not follow run (run 0: ' + off.q[0]?.pa + ', run 1: ' + r.q[0].pa + ')'); }
  // 2. steady levels: a square wave of one source, 50% duty, half period 10 frames; after the DC block has settled the plateaus are +-D/2
  // the middle of each plateau: 10 frames from a sign change (the amplifier's filter takes about 3 frames to settle after an edge and the DC block droops slowly, so the middle three frames are taken)
  const plateaus = (r) => { const l = r.samples.map((s) => s[0]); const pos = [], neg = [];
    for (let i = 1; i + 7 < l.length; i++) if ((l[i - 1] > 0) !== (l[i] > 0) || (l[i - 1] < 0) !== (l[i] < 0)) { if (l[i - 1] * l[i] > 0) continue; const mid = (l[i + 4] + l[i + 5] + l[i + 6]) / 3; (mid > 0 ? pos : neg).push(mid); i += 8; }
    const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0); return { hi: Math.round(avg(pos)), lo: Math.round(avg(neg)), n: pos.length + neg.length }; };
  const cases = [
    ['speaker', 'SET 0 0 0 0', 'spk', 1, 4, 0], ['MIC', 'SET 0 0 0 0', 'mic', 1, 4, 0], ['tape', 'SET 0 0 0 0', 'tape', 1, 1, 0], ['AY at 600', 'SET 0 0 0 0', 'ay', 600, 0, 600], ['AY at 765', 'SET 0 0 0 0', 'ay', 765, 0, 765],
    ['speaker + tape (tape square, speaker held)', 'SET 1 0 0 0', 'tape', 1, null, 0], ['speaker XOR MIC (MIC held, speaker square: the speaker bit lowers the level, the same size)', 'SET 0 1 0 0', 'spk', 1, null, 0],
    ['speaker + AY (speaker square, AY held at 300)', 'SET 0 0 0 300', 'spk', 1, null, 0],
  ];
  for (const [name, set, which, amp, u4, ay] of cases) {
    const lines = ['RUN 1', set, 'SQ ' + which + ' 6400 ' + amp + ' 1100000 80', 'Q'];
    const r = bench(b.exe, 'lvl', lines); if (r.status !== 0 || !r.samples.length) { fail(name + ': bench exit ' + r.status); continue; }
    const p = plateaus(r);
    // the expected swing: the output of the high state minus the low state (the DC block takes the mean away: the plateaus are +-D/2 at 50% duty)
    let D;
    if (name.startsWith('speaker + tape')) D = level(1.25, 0) - level(1, 0);
    else if (name.startsWith('speaker XOR')) D = level(1, 0);       // MIC held at 1: the speaker bit turns the level between 1 and 0 (the higher state is the positive plateau)
    else if (name.startsWith('speaker + AY')) D = level(1, 300) - level(0, 300);
    else D = level(u4 / 4, ay);
    const want = D / 2, hi = p.hi, lo = p.lo;
    const tol = Math.abs(want) * 0.015 + 12;
    if (Math.abs(hi - want) > tol || Math.abs(lo + want) > tol) fail(name + ': plateaus ' + p.hi + ' / ' + p.lo + ', want +-' + Math.abs(want).toFixed(0) + ' (tolerance ' + tol.toFixed(0) + ')');
    else console.log(name + ': plateaus ' + p.hi + ' / ' + p.lo + ' (formula +-' + Math.abs(want).toFixed(0) + ')');
  }
  // 3. the DC block: a constant input gives 0 within 1 s (44,100 frames)
  { const r = bench(b.exe, 'dc', ['RUN 1', 'SET 1 0 1 400', 'W 28224000', 'DUMP 20', 'Q']); const m = Math.max(...r.samples.map((s) => Math.abs(s[0])));
    if (r.status !== 0 || !r.samples.length || m > 1) fail('DC block: after 1 s of a constant input the samples reach ' + m + ' (want 0)'); else console.log('DC block: a constant input (speaker, tape and AY held) gives samples of at most ' + m + ' after 1 s'); }
  // 4. no overflow at the largest input: speaker, tape and the AY at 765 against all off, square wave; the largest sample and peak
  { const r = bench(b.exe, 'big', ['RUN 1', 'SET 1 0 1 765', 'SQ spk 6400 0 20', 'W 1000000', 'PCLR', 'SET 0 0 0 0', 'SQ spk 6400 1 100000', 'SET 1 0 1 765', 'W 640000', 'SET 0 0 0 0', 'W 640000', 'SET 1 0 1 765', 'DUMP 60', 'Q']);
    const peak = r.q[0]?.peak, mx = Math.max(...r.samples.map((s) => Math.abs(s[0])));
    const full = level(1.25, 765);
    if (r.status !== 0 || !r.samples.length) fail('overflow: bench exit ' + r.status);
    else if (peak > 32767 || mx > 32767 || mx > full + 10) fail('overflow: peak ' + peak + ', largest sample ' + mx + ', the formula\'s full scale ' + full.toFixed(0));
    else console.log('largest input (speaker, tape, AY at 765) switched on and off: largest sample ' + mx + ', peak ' + peak + ', full scale of the formula ' + full.toFixed(0) + ' (no wrap)'); }
  // 5. planted: LRCLK divider 639 and BCLK divider 9: the same edge test must fail
  { const r = bench(bp.exe, 'planted', base); const bad = r.status === 0 && r.q.length ? edge(r) : ['bench exit ' + r.status];
    if (!bad.length) fail('planted: the dividers at 639 and 9 passed the edge test'); else console.log('planted: dividers 639 and 9: found (' + bad.join('; ') + ')'); }
  console.log('bench time ' + ((Date.now() - t1) / 1000).toFixed(1) + ' s');
}
if (part === 'report') {
  if (!have('verilator')) { console.log('NOT RUN: Verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
  const tb = Date.now(); const gen = await import('../fpga/gen-board.mjs'); const tpl = gen.writeAll(); const RUN = ROOT + 'out/fpga/board/run/'; mkdirSync(RUN, { recursive: true });
  const files = ['fpga/sim/board/report_top.v', ...['board_rst', 'readback', 'report', 'xfer_m', 'stats', 'framecrc'].map((f) => 'fpga/rtl/board/ts_' + f + '.v'), 'fpga/rtl/ts_meas.v', 'fpga/rtl/ts_uart_tx.v', 'fpga/rtl/stock/ts_mem.v', 'fpga/rtl/stock/ts_dpram16k.v'];
  const mk = (name, args) => buildBoardBench({ name, top: 'report_top', prefix: 'Vreport_top', files, cpp: 'fpga/sim/board/report_bench.cpp', defines: ['TRACE_BENCH'], args: ['-I' + ROOT + 'fpga/rtl', '-Wno-WIDTH', ...args], extra: [ROOT + 'out/fpga/report.hex', ROOT + 'out/fpga/report_fields.hex'] });
  const [b, bd, bp, bl] = [await mk('report', []), await mk('report-dump', ['-GDIV=4']), await mk('report-planted', ['-GCHI=28300']), await mk('report-long', ['-GLONG=3000'])];
  console.log('report benches ' + ([b, bd, bp, bl].some((x) => x.built) ? 'built' : 'up to date') + ' in ' + Math.round((Date.now() - tb) / 1000) + ' s (not counted below)');
  const t1 = Date.now(); let nrun = 0;
  const bench = (exe, lines, args = []) => { const n = ++nrun, f = RUN + 'report-' + n + '.script', o = RUN + 'report-' + n + '.out'; writeFileSync(f, lines.join('\n') + '\n');
    const r = spawnSync(exe, [f, '--out', o, ...args], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 }); const qs = [];
    for (const l of r.stdout.split('\n')) if (l.startsWith('Q ')) { const q = {}; for (const w of l.slice(2).split(' ')) { const [k, v] = w.split('='); q[k] = Number(v); } qs.push(q); }
    let txt = ''; try { txt = readFileSync(o, 'latin1'); } catch {} return { status: r.status, qs, txt, out: r.stdout }; };
  const GATE = 27000;
  // 1. the clock check: 1 ms gate, so the machine clock gives 28,224 counts; the limits 28,196 to 28,252 (28.224 MHz +-0.1%)
  const chk = (exe, hz, a = 1, bb = 1, wait = 60000) => bench(exe, ['HZ mach ' + hz, 'LOCK ' + a + ' ' + bb, 'W ' + wait, 'Q']).qs[0];
  const cases = [[28224000, 1, 1, true, 'at 28.224 MHz'], [28200000, 1, 1, true, 'at 28.200 MHz'], [28247000, 1, 1, true, 'at 28.247 MHz'], [28180000, 1, 1, false, 'at 28.180 MHz'], [28190000, 1, 1, false, 'at 28.190 MHz'], [28256000, 1, 1, false, 'at 28.256 MHz'],
    [28270000, 1, 1, false, 'at 28.270 MHz'], [28224000, 0, 1, false, 'with LOCK A low'], [28224000, 1, 0, false, 'with LOCK B low'], [28224000, 0, 0, false, 'with both locks low']];
  const done1 = [];
  for (const [hz, a, bb, want, name] of cases) {
    const q = chk(b.exe, hz, a, bb);
    if (!q) { fail('clock check ' + name + ': the bench gave no state'); continue; }
    if (q.run !== (want ? 1 : 0) || q.chk_ok !== (want ? 1 : 0) || q.led_bad !== (want ? 0 : 1) || q.chk_valid !== 1) fail('clock check ' + name + ': run ' + q.run + ', chk_ok ' + q.chk_ok + ', LED 3 ' + q.led_bad + ' (want ' + (want ? 'run 1, ok 1, LED off' : 'run 0, ok 0, LED on') + '; count ' + q.hz_m + ')');
    else done1.push(name + (want ? ' run' : ' held'));
    if (want && q.first_run > 2 * (GATE + 1000) + 100) fail('clock check ' + name + ': run came at crystal clock ' + q.first_run + ', want inside the second check (about ' + (2 * (GATE + 1000) + 502) + '; the first gate starts before the locks have been seen)');
  }
  console.log('clock check (gate 1 ms, limits 28,196 to 28,252 counts): ' + done1.join('; '));
  // locks lost after run: counted, run stays, the check turns bad
  { const q = bench(b.exe, ['W 60000', 'LOCK 0 1', 'W 60000', 'LOCK 1 1', 'W 60000', 'LOCK 1 0', 'W 60000', 'Q']).qs[0];
    if (q.run !== 1 || q.lost_a !== 1 || q.lost_b !== 1 || q.chk_ok !== 0 || q.led_bad !== 1) fail('lock losses after run: run ' + q.run + ' lost A ' + q.lost_a + ' B ' + q.lost_b + ', check ' + q.chk_ok + ' LED ' + q.led_bad + ' (want run 1, 1, 1, check bad while B is low, LED on)'); else console.log('lock lost after run: run stays 1, LOST A 1 B 1 counted, the check says bad while a lock is low (counted, not acted on)'); }
  // 2. S1, both idle levels: one reset per press (on release), none for a short blip; resets counted
  for (const idle of [0, 1]) {
    const nl = 1 - idle, q = bench(b.exe, ['S1 ' + idle, 'W 60000', 'S1 ' + nl, 'W 100', 'S1 ' + idle, 'W 300', 'Q', 'S1 ' + nl, 'W 5000', 'Q', 'S1 ' + idle, 'W 300', 'Q', 'S1 ' + nl, 'W 800', 'S1 ' + idle, 'W 300', 'Q']).qs;
    if (q[0].s1pulses !== 0 || q[1].s1pulses !== 0 || q[2].s1pulses !== 1 || q[3].s1pulses !== 2 || q[2].s1max < 26 || q[2].s1max > 29) fail('S1 idle ' + idle + ': pulses ' + q.map((x) => x.s1pulses).join('/') + ' longest ' + q[2].s1max + ', want 0/0/1/2 and 27 +-1 (a blip of 100 clocks is no press, a press of 5000 gives its reset at the release)');
    else console.log('S1 with idle level ' + idle + ': a 100-clock blip: no reset; a long press: one reset of ' + q[2].s1max + ' crystal clocks (1 ms scaled) at the release; the next press: one more');
  }
  // F7 (2.6): a press of LONG or more clocks (2 s on the board, 3,000 scaled) gives the menu level (1 ms) at the release and no reset; DEB to under LONG the reset and no menu; under DEB nothing
  for (const idle of [0, 1]) {
    const nl = 1 - idle, seq = [['S1 ' + nl, 'W 2900', 'S1 ' + idle, 'W 300', 'Q'], ['S1 ' + nl, 'W 3100', 'S1 ' + idle, 'W 300', 'Q'], ['S1 ' + nl, 'W 6000', 'S1 ' + idle, 'W 300', 'Q'], ['S1 ' + nl, 'W 300', 'S1 ' + idle, 'W 300', 'Q'], ['S1 ' + nl, 'W 3000', 'S1 ' + idle, 'W 300', 'Q'], ['S1 ' + nl, 'W 2999', 'S1 ' + idle, 'W 300', 'Q']];     // F8 M4: exactly LONG clocks asks for the menu, LONG - 1 does not
    const q = bench(bl.exe, ['S1 ' + idle, 'W 60000', ...seq.flat()]).qs;
    const rs = q.map((x, i) => x.s1pulses - (i ? q[i - 1].s1pulses : 0)), ms = q.map((x, i) => x.menu - (i ? q[i - 1].menu : 0));
    if (rs.join() !== '1,0,0,0,0,1' || ms.join() !== '0,1,1,0,1,0') fail('S1 long press, idle ' + idle + ': resets ' + rs.join('/') + ' menus ' + ms.join('/') + ', want 1/0/0/0/0/1 and 0/1/1/0/1/0 (presses of 2,900, 3,100, 6,000, 300, 3,000 and 2,999 clocks, LONG 3,000, DEB 540: the 300 is under DEB, so a blip)'); else console.log('S1 long press with idle level ' + idle + ': 2,900 clocks (under LONG) one reset and no menu; 3,000 (exactly LONG), 3,100 and 6,000 one menu level and no reset; 2,999 (LONG - 1) one reset and no menu; a 300-clock blip nothing');
  }
  { const q = bench(b.exe, ['W 60000', 'MRST 1', 'W 3000', 'MRST 0', 'W 3000', 'MRST 1', 'W 3000', 'MRST 0', 'W 3000', 'Q']).qs[0]; if (q.resets !== 2) fail('RESETS ' + q.resets + ', want 2 (two machine resets after run)'); else console.log('RESETS counts the two machine resets after run (power-on is not counted)'); }
  // planted: the upper limit at 28.300 MHz: 28.27 MHz passes there, where the check above says it must fail
  { const q = chk(bp.exe, 28270000); if (q.run === 1) console.log('planted: with the upper limit at 28,300 counts 28.270 MHz runs (run ' + q.run + '), which the 28.270 MHz case above refuses on the real limit: found'); else fail('planted: the loosened limit did not let 28.270 MHz through, so the 28.270 MHz case cannot find a loosened limit'); }
  // 3. the report text. Values set for every machine-side figure; the crystal side from the real blocks. A 1 ms gate makes the second of the per-second figures 28,224 machine clocks.
  const fieldsByName = Object.fromEntries(tpl.fields.map((f) => [f.name, f]));
  const parseBlocks = (txt) => { const out = []; let i = 0; for (;;) { const a = txt.indexOf('TS2068 FPGA ', i); if (a < 0) break; const e = txt.indexOf('\n\n', a); if (e < 0) break; out.push(txt.slice(a, e + 1)); i = e + 2; } return out; };
  const colOf = (name) => { const L = tpl.lines.findIndex((l) => l.includes('#') && tpl.bytes); return L; };
  void colOf;
  // template position of each field: line and column
  const pos = {}; { let ln = 0, col = 0; for (const by of tpl.bytes) { if (by === 10) { ln++; col = 0; continue; } if (by & 0x80) { const nm = tpl.fields[by - 0x80].name; (pos[nm] ??= { ln, col, n: 0 }).n++; if (pos[nm].n === 1) { pos[nm].ln = ln; pos[nm].col = col; } } col++; } }
  const cut = (lines, nm) => lines[pos[nm].ln].slice(pos[nm].col, pos[nm].col + pos[nm].n);
  const dec = (v, n) => String(v).padStart(n, '0').slice(-n), hexs = (v, n) => v.toString(16).toUpperCase().padStart(n, '0').slice(-n);
  const script2 = ['SET m1_addr 0x1234', 'SET late_cnt 7', 'SET gap_max 712', 'SET hid_cnt 12', 'SET err_cnt 3', 'SET peak 12345', 'SET tape_len 66000', 'SET tape_sum 0xBEEF', 'SET tape_err 2', 'SET tape_play 1', 'SET ff 0xC5', 'SET border 5', 'SET rc_name 0x4D595F524F4D3031', 'SET rc_src 2', 'SET rc_banks 42', 'SET rc_st 1', 'SET img_t 3', 'SET img_len 1234567', 'SET img_sum 0xABCD', 'SET img_err 9', 'SET gw_on 1', 'SET gw_bank 0x2D', 'SET gw_door 6', 'SET gw_ent 0x1A2B', 'SET dma_n 0x0012', 'SET dma_left 0x00ABCD', 'SET dma_err 2', 'SET spd_c 2', 'SET spd_s 1', 'SET spd_e 1', 'SET spd_t 1', 'SET spd_n 0x1A2B', 'SET p71_cnt 321', 'SET e71_cnt 4', 'SET hd_ur 7', 'SET hd_ov 130', 'RATE hd_smp 1', 'RATE hd_acr 2',
    'SET keys_n 0xFFFFFFF5F0', 'SET slip 5', 'RATE cnt_rd 3', 'RATE cnt_wr 1', 'RATE cnt_ref 2', 'FT 640', 'FS 100000', 'W 4500000', 'Q'];
  { const r = bench(b.exe, script2); const q = r.qs[0], blocks = parseBlocks(r.txt);
    if (r.status !== 0 || !q || blocks.length < 2) fail('report: ' + blocks.length + ' blocks received (want 2 or more), bench exit ' + r.status);
    else {
      const blk = blocks[blocks.length - 1], lines = blk.split('\n').slice(0, -1);
      const bad = []; if (lines.length !== 19) bad.push(lines.length + ' lines'); lines.forEach((l, i) => { if (l.length !== 32) bad.push('line ' + i + ' has ' + l.length + ' characters'); });
      if (!blocks.every((x) => x.split('\n').slice(0, -1).every((l) => l.length === 32))) bad.push('a block has a line that is not 32 characters');
      const lit = tpl.lines.map((l, i) => lines[i] && l.replace(/#+/g, (m) => lines[i].slice(l.indexOf(m), l.indexOf(m) + m.length)).padEnd(32)); void lit;
      // literal text: everything outside the fields equals the template's
      const mask = tpl.lines.map((l) => l.padEnd(32)); lines.forEach((l, i) => { for (let c = 0; c < 32; c++) if (mask[i][c] !== '#' && l[c] !== mask[i][c]) { bad.push('line ' + i + ' column ' + c + ': \'' + l[c] + '\' for \'' + mask[i][c] + '\''); break; } });
      const got = (nm) => cut(lines, nm), near = (nm, want, tol) => { const v = Number(got(nm)); if (!(Math.abs(v - want) <= tol)) bad.push(nm + ' ' + got(nm) + ', want ' + want + ' +-' + tol); };
      const eq = (nm, want) => { if (got(nm) !== want) bad.push(nm + ' ' + got(nm) + ', want ' + want); };
      eq('GIT', '0123ABCD'); eq('CHK', 'OK '); eq('LKA', '1'); eq('LKB', '1'); eq('LOSTA', '0000'); eq('LOSTB', '0000'); eq('RUN', '1'); eq('RESETS', '0000'); eq('SLIP', '0005'); eq('CRC', '00000000'); eq('PC', '1234'); eq('GAP', '0712'); eq('LATE', '0007');
      eq('KEYS', '0000000A0F'); eq('HID', '0012'); eq('KERR', '03'); eq('PEAK', '12345'); eq('LEN', '066000'); eq('SUM', 'BEEF'); eq('TERR', '02'); eq('PLAY', '1');
      eq('NAMEA', 'MY_R'); eq('NAMEB', 'OM01'); eq('SRCA', 'SER'); eq('SRCB', 'IAL'); eq('BANKS', '2A'); eq('ST', '1'); eq('IMGT', 'B'); eq('ILEN', '1234567'); eq('ISUM', 'ABCD'); eq('IERR', '09'); eq('P71', '0321'); eq('E71', '04'); eq('GWON', '1'); eq('GWBANK', '2D'); eq('GWDOOR', '6'); eq('GWENT', '1A2B'); eq('DMAN', '0012'); eq('DMAL', '00ABCD'); eq('DMAE', '2'); eq('SPDC', '2'); eq('SPDS', '1'); eq('SPDE', '1'); eq('SPDT', '1'); eq('SPDN', '1A2B');
      const hzm = Number(got('MACH') + got('MACHF')), hzi = Number(got('IN') + got('INF')), hzp = Number(got('PIX') + got('PIXF'));
      for (const [nm, v] of [['MACH', hzm], ['IN', hzi], ['PIX', hzp]]) if (Math.abs(v - 28224) > 2) bad.push(nm + ' frequency digits ' + v + ', want 28224 +-2 (a 1 ms gate)');
      const mc = 28000 * 28.224 / 27;      // machine clocks in one gate period (GATE + LOW crystal clocks: the second of the per-second figures; 1.000037 s on the board)
      near('RD', 3 * mc, 12); near('WR', mc, 6); near('REF', 2 * mc, 12); if (![Math.floor(mc / 640), Math.ceil(mc / 640)].includes(Number(got('AUD')))) bad.push('AUD ' + got('AUD') + ', want ' + Math.floor(mc / 640) + ' or ' + Math.ceil(mc / 640) + ' (a frame every 640 machine clocks in one gate period)');
      { const as = Number(got('HDAS')), ac = Number(got('HDACR')); if (![Math.floor(mc / 640), Math.ceil(mc / 640)].includes(as)) bad.push('HDAS ' + got('HDAS') + ', want ' + Math.floor(mc / 640) + ' or ' + Math.ceil(mc / 640) + ' (the total goes up 1 every 640 machine clocks)'); if (!(Math.abs(ac - 2 * mc / 640) <= 2)) bad.push('HDACR ' + got('HDACR') + ', want ' + Math.round(2 * mc / 640) + ' +-2 (up 2 every 640 clocks)'); eq('HDUR', '07'); eq('HDOV', '82'); }
      near('FRAMES', Math.round(q.bytes ? 28 : 28), 40); if (Number(got('FRAMES')) < 1) bad.push('FRAMES ' + got('FRAMES') + ' not counting'); near('SECS', q.secs, 90); if (Number(got('SECS')) < 1) bad.push('SECS ' + got('SECS'));
      if (bad.length) fail('report: ' + bad.join('; ')); else console.log('report: ' + blocks.length + ' blocks of 19 lines of 32 characters at DIV 234, every literal as the template, every field as set (GIT, PC, GAP, LATE, KEYS, HID, ERR, PEAK, LEN, SUM, TERR, P exact; RD ' + got('RD') + ', WR ' + got('WR') + ', REF ' + got('REF') + ', AUD ' + got('AUD') + ', FRAMES ' + got('FRAMES') + ', SECS ' + got('SECS') + ' as counted)');
      console.log(blk.split('\n').slice(0, 16).join('\n'));
    } }
  // 4. CLOCK BAD: the SET line before the block's empty line, and the report goes on every second
  { const r = bench(b.exe, ['HZ mach 28180000', 'W 3300000', 'Q']), blocks = parseBlocks(r.txt);
    if (blocks.length < 2) fail('CLOCK BAD: ' + blocks.length + ' blocks received'); else { const ls = blocks[1].split('\n').slice(0, -1);
      if (ls.length !== 20 || !ls[1].startsWith('CLOCK BAD') || ls[19] !== gen.SET_LINE || ls.some((l) => l.length !== 32)) fail('CLOCK BAD block: ' + JSON.stringify(ls.slice(0, 3)) + ' ... ' + ls.length + ' lines, last ' + JSON.stringify(ls[ls.length - 1]));
      else console.log('CLOCK BAD: ' + blocks.length + ' blocks, each with CLOCK BAD and the 32-character line "' + ls[16] + '" before the empty line; the machine stays held (run ' + r.qs[0].run + ')'); } }
  // 5. the screen dump: a display RAM filled through the backdoor with a xorshift sequence, DIV 4, 13,824 bytes
  { const xs = (x) => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; return x >>> 0; }; const ram = []; { let x = 12345; for (let a = 0; a < 16384; a++) { ram.push(x & 255); x = xs(x); } }
    const r = bench(bd.exe, ['BDFILL 12345', 'SET ff 0xC5', 'SET border 5', 'W 100000', 'EVDUMP', 'W 1800000', 'Q'], ['--div', '4']);
    const a = r.txt.indexOf('DUMP FF '), e = r.txt.indexOf('END\n\n', a);
    if (a < 0 || e < 0) fail('dump: ' + (a < 0 ? 'no header' : 'no END') + ' in ' + r.txt.length + ' received characters'); else {
      const body = r.txt.slice(a, e + 5).split('\n'), hdr = body[0], lines = body.slice(1, -3);
      const bad = []; if (hdr !== 'DUMP FF C5 BORDER 5') bad.push('header ' + JSON.stringify(hdr)); if (lines.length !== 432) bad.push(lines.length + ' lines, want 432');
      let wrong = 0, first = -1; lines.forEach((l, i) => { if (l.length !== 64) { wrong++; if (first < 0) first = i; return; } for (let j = 0; j < 32; j++) { const addr = (i < 216 ? 0 : 0x2000) + (i % 216) * 32 + j; if (parseInt(l.slice(2 * j, 2 * j + 2), 16) !== ram[addr]) { wrong++; if (first < 0) first = i; } } });
      if (wrong) bad.push(wrong + ' wrong bytes or lines, the first in line ' + first);
      if (body.slice(-3).join('|') !== 'END||') bad.push('the end is ' + JSON.stringify(body.slice(-3)));
      { const df = RUN + 'dump-report.txt'; writeFileSync(df, r.txt.slice(a, e + 4)); const sc = spawnSync(process.execPath, ['tools/fpga-screen.mjs', '--from', df, '--png', RUN + 'dump-report.png'], { cwd: ROOT, encoding: 'utf8' });
        let c = -1; for (const x of [...ram.slice(0, 6912), ...ram.slice(0x2000, 0x2000 + 6912)]) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xEDB88320 : c >>> 1; } const want = ((c ^ -1) >>> 0).toString(16).toUpperCase().padStart(8, '0');
        if (sc.status !== 0 || !sc.stdout.includes('display RAM CRC ' + want) || !sc.stdout.includes('PNG ')) bad.push('tools/fpga-screen.mjs on the dump: exit ' + sc.status + ', ' + sc.stdout.split('\n')[0] + ' (want display RAM CRC ' + want + ')'); }
      if (bad.length) fail('dump: ' + bad.join('; ')); else console.log('dump (also read by tools/fpga-screen.mjs: display RAM CRC equal): header "' + hdr + '", 432 lines of 64 hex digits, all 13,824 bytes equal to the display RAM ($4000 file then $6000 file), END and an empty line');
    }
    // a dump asked for while the machine is held in reset is dropped, and the report goes on
    const r2 = bench(bd.exe, ['BDFILL 777', 'W 100000', 'MRST 1', 'W 2000', 'EVDUMP', 'W 20000', 'MRST 0', 'W 600000', 'Q'], ['--div', '4']);
    if (r2.txt.includes('DUMP FF ') || parseBlocks(r2.txt).length < 3) fail('dump in reset: ' + (r2.txt.includes('DUMP FF ') ? 'a dump was sent' : 'only ' + parseBlocks(r2.txt).length + ' blocks')); else console.log('a dump asked for in reset is dropped; the reports go on (' + parseBlocks(r2.txt).length + ' blocks)'); }
  console.log('bench time ' + ((Date.now() - t1) / 1000).toFixed(1) + ' s');
}
if (part === 'tape' || part === 'tapeplay' || part === 'tapeauto') {
  if (!have('verilator')) { console.log('NOT RUN: Verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
  const { writeTable } = await import('../fpga/gen-keys.mjs'); writeTable(); const { testProgram, toTap } = await import('../tools/make-tape.mjs');
  const { parseTape, createTape, startTape, earLevel } = await import('../core/tsrun/tape.js');
  const RUN = ROOT + 'out/fpga/board/run/'; mkdirSync(RUN, { recursive: true }); const tb = Date.now();
  const files = ['fpga/sim/board/tape_top.v', ...['tape', 'romctl', 'spi', 'keys', 'uart_rx', 'keyframe', 'kbframe', 'hidkeys', 'membrane'].map((f) => 'fpga/rtl/board/ts_' + f + '.v'), 'fpga/rtl/board/ts_sdram_port.v', 'fpga/rtl/board/ts_sdram.v', 'fpga/sim/sd_model.v', 'fpga/sim/board/sdram_top.v'];
  const mk = (name, args) => buildBoardBench({ name, top: 'tape_top', prefix: 'Vtape_top', files, cpp: 'fpga/sim/board/tape_bench.cpp', args: ['-I' + ROOT + 'fpga/rtl', '-Wno-WIDTH', ...args], extra: [ROOT + 'out/fpga/keys.hex'] });
  const tap = toTap(testProgram()); writeFileSync(RUN + 'lab.tap', tap); const sumOf = (a) => a.reduce((x, y) => (x + y) & 0xFFFF, 0);
  let nrun = 0; const bench = (exe, lines, args = []) => { const n = ++nrun, f = RUN + 'tape-' + n + '.script'; writeFileSync(f, lines.join('\n') + '\n'); const r = spawnSync(exe, [f, ...args], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
    const q = []; let rb = null; for (const l of r.stdout.split('\n')) { if (l.startsWith('Q ')) { const o = {}; for (const w of l.slice(2).split(' ')) { const [k, v] = w.split('='); o[k] = Number(v); } q.push(o); } else if (l.startsWith('R ')) rb = l.slice(2).trim().split(' ').map((h) => parseInt(h, 16)); }
    return { status: r.status, q, rb, out: r.stdout }; };
  if (part === 'tapeplay') {
    // a tape of exactly 1 MB, the player's limit, to its end (fpga/sim/board/tape1m_bench.cpp: the player alone, its timer hurried)
    const big = await buildBoardBench({ name: 'tape-1m', top: 'ts_tape', prefix: 'Vtape1m', files: ['fpga/rtl/board/ts_tape.v'], cpp: 'fpga/sim/board/tape1m_bench.cpp', args: ['-Wno-WIDTH', '--public-flat-rw'] });
    const r = spawnSync(big.exe, [], { cwd: ROOT, encoding: 'utf8' });
    if (r.status !== 0) fail('1 MB tape: ' + (r.stdout || '') + (r.stderr || '')); else console.log(r.stdout.trim());
  }
  if (part === 'tape') {
    const bsd = await mk('tape-sdram', ['-GSDRAM=1']), bbig = await mk('tape-big', ['-GSDRAM=0', '-GDIV=20']);
    console.log('tape benches ' + ([bsd, bbig].some((x) => x.built) ? 'built' : 'up to date') + ' in ' + Math.round((Date.now() - tb) / 1000) + ' s (not counted below)');
    let DELIVER = 0; const t1 = Date.now(); const hex = (a) => Array.from(a, (x) => x.toString(16).padStart(2, '0')).join(' ');
    // 1. the TAP as frames into the SDRAM, read back; frames of 255 and of 17 bytes; a clear in between
    for (const chunk of [255, 17]) {
      const r = bench(bsd.exe, ['SEND 57 AB 83', 'W 3000', 'TAP ' + RUN + 'lab.tap ' + chunk, 'WSEND', 'Q', 'READ 0 ' + tap.length, 'Q'], ['--sdram']);
      const q = r.q[0];
      if (r.status !== 0 || !q) { fail('tape (frames of ' + chunk + '): bench exit ' + r.status + ' ' + r.out.slice(-200)); continue; }
      if (q.len !== tap.length || q.sum !== sumOf(tap) || q.tape_err !== 0 || q.err !== 0) fail('tape (frames of ' + chunk + '): LEN ' + q.len + ' SUM ' + q.sum + ' TAPE ERR ' + q.tape_err + ' ERR ' + q.err + ', want ' + tap.length + ' ' + sumOf(tap) + ' 0 0');
      else if (!r.rb || r.rb.length !== tap.length || r.rb.some((x, i) => x !== tap[i])) fail('tape (frames of ' + chunk + '): the bytes read back from the SDRAM model differ from the file (' + (r.rb ? r.rb.filter((x, i) => x !== tap[i]).length : 'none read') + ' wrong)');
      else console.log('tape, frames of ' + chunk + ' bytes: ' + tap.length + ' bytes through the serial pin into the SDRAM, read back equal; LEN ' + q.len + ', SUM ' + q.sum.toString(16).toUpperCase() + ' (the file\'s); viol ' + q.viol);
    }
    // how long a frame of 255 bytes takes from its last serial byte to the last write (the pause the tool must leave between frames: while a frame is delivered the parser does not listen)
    { const f255 = new Uint8Array(255).map((_, i) => (i * 7 + 1) & 255); writeFileSync(RUN + 'f255.bin', f255);
      const r = bench(bsd.exe, ['SEND 57 AB 83', 'W 3000', 'TAP ' + RUN + 'f255.bin 255', 'WSEND0', 'LENWAIT 255', 'Q'], ['--sdram']); const L = Number((/^L (\d+)/m.exec(r.out) ?? [])[1]), q = r.q[0];
      if (!q || q.len !== 255) fail('delivery time: LEN ' + q?.len); else { console.log('a frame of 255 bytes is stored ' + L + ' machine clocks (' + (L / 28224).toFixed(2) + ' ms) after its last serial byte (SDRAM, one byte at a time through the second user)'); DELIVER = L; } }
    // frames of 255 bytes back to back at the real divisor (DIV 245): 600 bytes, none lost
    { const d600 = new Uint8Array(600).map((_, i) => (i * 13 + (i >> 3)) & 255); writeFileSync(RUN + 'f600.bin', d600);
      const r = bench(bsd.exe, ['SEND 57 AB 83', 'W 3000', 'TAP ' + RUN + 'f600.bin 255', 'WSEND', 'Q', 'READ 0 600'], ['--sdram']), q = r.q[0];
      if (!q || q.len !== 600 || q.sum !== sumOf(d600) || q.err !== 0 || q.tape_err !== 0 || !r.rb || r.rb.some((x, i) => x !== d600[i])) fail('600 bytes back to back: ' + JSON.stringify(q)); else console.log('600 bytes in three frames of 255 and 90 sent back to back at DIV 245: none lost, read back equal, LEN 600 SUM ' + q.sum.toString(16).toUpperCase()); }
    // 2. a frame with a bad sum: nothing stored, TAPE ERR 1; the resend of the whole file gives LEN and SUM right
    { const r = bench(bsd.exe, ['SEND 57 AB 83', 'W 3000', 'TAPBAD ' + RUN + 'lab.tap 30', 'WSEND', 'Q', 'SEND 57 AB 83', 'W 3000', 'TAP ' + RUN + 'lab.tap 30', 'WSEND', 'Q'], ['--sdram']);
      const [a, bq] = r.q; if (!a || !bq) fail('bad sum: no state'); else {
        const firstFrame = Math.min(30, tap.length), want1 = tap.length - firstFrame;           // the first frame (30 bytes) is dropped, the rest stored
        if (a.tape_err !== 1 || a.len !== want1 || a.sum !== sumOf(tap.subarray(firstFrame))) fail('bad sum: TAPE ERR ' + a.tape_err + ' (want 1), LEN ' + a.len + ' (want ' + want1 + ' the frames after the bad one), SUM ' + a.sum);
        else if (bq.len !== tap.length || bq.sum !== sumOf(tap)) fail('resend: LEN ' + bq.len + ' SUM ' + bq.sum + ', want ' + tap.length + ' ' + sumOf(tap)); else console.log('bad sum: the frame of 30 bytes was dropped and counted (TAPE ERR 1), the others stored; after a clear and the resend LEN ' + bq.len + ' SUM ' + bq.sum.toString(16).toUpperCase() + ' right'); } }
    // 3. 66,000 bytes through the serial pin (the divisor shortened to 20), frames of 255: LEN and SUM
    { const big = new Uint8Array(66000); let x = 12345; for (let i = 0; i < big.length; i++) { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; big[i] = x & 255; } writeFileSync(RUN + 'big.tap', big);
      const r = bench(bbig.exe, ['SEND 57 AB 83', 'W 3000', 'TAP ' + RUN + 'big.tap 255 12000', 'WSEND', 'Q'], ['--div', '20']), q = r.q[0];
      if (!q || q.len !== 66000 || q.sum !== sumOf(big) || q.tape_err !== 0 || q.err !== 0) fail('66,000 bytes: ' + JSON.stringify(q) + ', want LEN 66000 SUM ' + sumOf(big)); else console.log('66,000 bytes in frames of 255 through the serial pin (DIV 20): LEN ' + q.len + ' SUM ' + q.sum.toString(16).toUpperCase() + ' equal to the file\'s, TAPE ERR 0, ERR 0 (' + q.hid + ' HID)'); }
    // 4. 1 MB at most (mid review finding 3: the SCLD 2's video memory starts at 1 MB of the same bank): byte 1,048,577 and on are dropped, what is above 1 MB is unchanged, and the pin still takes frames
    { const n = 1048576 + 300, over = new Uint8Array(n).map((_, i) => (i * 5 + 1) & 255); writeFileSync(RUN + 'over.tap', over);
      const r = bench(bbig.exe, ['FILL 1048576 1024 90', 'SEND 57 AB 83', 'W 3000', 'TAP ' + RUN + 'over.tap 255 4000', 'WSEND', 'Q', 'PEEK 1048576 320', 'SEND 57 AB 01 00 00 04 00 00 00 00 00', 'W 3000', 'Q', 'SEND 57 AB 83', 'W 3000', 'Q'], ['--div', '20']), [a, b2, c2] = r.q;
      if (!a || a.len !== 1048576 || a.sum !== sumOf(over.subarray(0, 1048576))) fail('1 MB limit: LEN ' + a?.len + ' SUM ' + a?.sum + ', want 1048576 ' + sumOf(over.subarray(0, 1048576)));
      else if (!r.rb || r.rb.length !== 320 || r.rb.some((x) => x !== 90)) fail('1 MB limit: the memory above 1 MB was written');
      else if (!b2 || b2.hid !== a.hid + 1 || !c2 || c2.len !== 0) fail('1 MB limit: the key stream stopped after the tape filled (HID ' + b2?.hid + ' after ' + a.hid + ', LEN after a clear ' + c2?.len + ')');
      else console.log('1 MB limit: ' + n + ' bytes sent, LEN 1048576, the bytes past it dropped, memory above 1 MB unchanged, the pin still takes a key frame and a clear'); }
    console.log('bench time ' + ((Date.now() - t1) / 1000).toFixed(1) + ' s');
  } else if (part === 'tapeauto') {
    // RS (F-172): the card's tape. ts_romctl writes it ($CD bit 23, $CF, $C2), ts_tape starts and stops it by itself; the fetch at $00FF and the port reads are the bench's (the rule over the real ROMs: tests/fpga-rom.mjs taperule)
    const mkA = (name, extra = [], defines = []) => buildBoardBench({ name, top: 'tape_top', prefix: 'Vtape_top', files, cpp: 'fpga/sim/board/tape_bench.cpp', args: ['-I' + ROOT + 'fpga/rtl', '-Wno-WIDTH', '-GSDRAM=0', '-GDIV=20', ...extra], defines, extra: [ROOT + 'out/fpga/keys.hex'] });
    const full = await mkA('tapeauto'), short = await mkA('tapeauto-short', ['-GPAUSE=200000']), nol = await mkA('tapeauto-nolisten', ['-GPAUSE=200000'], ['PLANT_NOLISTEN']), anyex = await mkA('tapeauto-anyex', ['-GPAUSE=200000'], ['PLANT_ANYEX']);
    const bank = await mkA('tapeauto-tapebank', ['-GPAUSE=200000'], ['PLANT_TAPEBANK']), twom = await mkA('tapeauto-tape2m', ['-GPAUSE=200000'], ['PLANT_TAPE2M']);
    const bsd = await buildBoardBench({ name: 'tape-sdram', top: 'tape_top', prefix: 'Vtape_top', files, cpp: 'fpga/sim/board/tape_bench.cpp', args: ['-I' + ROOT + 'fpga/rtl', '-Wno-WIDTH', '-GSDRAM=1'], extra: [ROOT + 'out/fpga/keys.hex'] });
    console.log('tapeauto benches built in ' + Math.round((Date.now() - tb) / 1000) + ' s (not counted below)');
    const t1 = Date.now();
    const block = (data) => { let x = 0xFF; for (const b of data) x ^= b; const body = [0xFF, ...data, x]; return [body.length & 255, body.length >> 8, ...body]; };
    const one = Uint8Array.from(block([1, 2, 3])), two = Uint8Array.from(block([4, 5, 6, 7, 8])), both = Uint8Array.from([...one, ...two]);
    writeFileSync(RUN + 'both.bin', both);
    const out = (p, v) => 'OUT ' + p + ' ' + v.toString(16);
    // load the tape as the boot program does: the address $800000, the bytes to $CF (the padding to 16 too), the true length to $CD, $C2 to $C5
    const load = (bytes) => [out('CD', 0x80), out('CD', 0), out('CD', 0), ...[...bytes, 0, 0, 0].map((b) => out('CF', b)), out('CD', 0), out('CD', bytes.length >> 8), out('CD', bytes.length & 255), out('C5', 0xC2)];
    const run = (exe, lines, tag) => { const ef = RUN + 'tapeauto-' + tag + '.edges', r = bench(exe, lines, [...(exe === bsd.exe ? ['--sdram'] : ['--div', '20']), '--edges', ef]); let e = []; try { e = readFileSync(ef, 'utf8').trim().split('\n').map((l) => l.split(' ').map(Number)).slice(1); } catch { } const c7 = [...r.out.matchAll(/^C7 (\d+)/gm)].map((x) => Number(x[1])); return { ...r, e, c7 }; };
    const simEdges = (bytes) => { const p = parseTape(bytes); if (p.err) throw new Error(p.err); const tape = createTape(p.entries, p.format, 0); startTape(tape, 0); const e = []; let last = 1, lastTe = 0, t = 0;
      while (tape.state === 'playing') { earLevel(tape, t, (te, l) => { lastTe = te; if (l !== last) { e.push([te, l]); last = l; } }); t += 500000; } if (last !== 1) e.push([lastTe, 1]); return e; };
    const same = (rtl, ref) => { if (rtl.length !== ref.length) return rtl.length + ' edges, wanted ' + ref.length; const c0 = rtl[0][0]; for (let i = 0; i < ref.length; i++) if (Math.abs((rtl[i][0] - c0) / 8 - (ref[i][0] - ref[0][0])) > 1 || rtl[i][1] !== ref[i][1]) return 'edge ' + i + ' differs'; return ''; };
    const n1 = simEdges(one).length, n2 = simEdges(two).length;
    // 1. the load: bytes in tape space, none to bank 2, LEN the true length, $C7 bit 1
    { const r = run(full.exe, ['C7', ...load(both), 'Q', 'C7', 'PEEK 0 ' + both.length], 'load'), q = r.q[0];
      if (!q || q.len !== both.length || q.tw !== both.length + 3 || q.b2 !== 0 || r.c7[0] !== 0 || r.c7[1] !== 2 || !r.rb || r.rb.some((x, i) => x !== both[i])) fail('1 load: ' + JSON.stringify(q) + ' C7 ' + r.c7);
      else console.log('1: $CD bit 23, $CF, $C2: ' + both.length + ' bytes in tape space, none to bank 2, LEN the true length, $C7 bit 1 set'); }
    { const r = run(bsd.exe, ['SEND 57 AB 83', 'W 3000', ...load(both), 'Q', 'READ 0 ' + both.length], 'sdram');
      if (!r.rb || r.rb.length !== both.length || r.rb.some((x, i) => x !== both[i])) fail('1 SDRAM: the tape read back from bank 1 differs: ' + (r.rb ? Array.from(r.rb) : r.out.slice(-200))); else console.log('1: the same through the SDRAM port: read back from bank 1'); }
    // 2. stock's EXROM, a listening loader: starts on the fetch, both blocks, the edges of tape.js (real pause)
    { const r = run(full.exe, [...load(both), 'STD 1', 'LISTEN 472 7F', 'W 100000', 'FETCH FC', 'W 2000', 'Q', 'FETCH', 'WPLAY 250000000', 'Q', 'EDGES'], 'std'), [a, b] = r.q, d = same(r.e, simEdges(both));
      if (!a || a.playing !== 0 || !b || b.playing !== 0 || d) fail('2 stock start: ' + d + ' ' + JSON.stringify([a, b])); else console.log('2: nothing until the fetch at $00FF; then both blocks, ' + r.e.length + ' edges equal to tape.js'); }
    // 3. nobody listening at the end of the pause: stops, keeps the place; the next fetch plays the second block; a reset rewinds
    const listenOff = ['W 200000', 'LISTEN 0 0'];                       // listens while the block starts, then stops
    const script = [...load(both), 'STD 1', 'LISTEN 472 7F', 'FETCH', 'W 2000', 'LISTEN 0 0', 'WPLAY 150000000', 'Q'];
    { const r = run(short.exe, [...script, 'EDGES'], 'stop');
      if (!r.q[0] || r.q[0].playing !== 0 || r.e.length !== n1) fail('3 stop: ' + r.e.length + ' edges, wanted the first block\'s ' + n1 + ' ' + JSON.stringify(r.q[0])); else console.log('3: nobody listening: stops at the end of the first block\'s pause');
      const s = run(short.exe, [...script, 'LISTEN 472 7F', 'W 100000', 'FETCH', 'WPLAY 150000000', 'Q', 'EDGES'], 'resume');
      if (s.e.length !== n1 + n2) fail('3 resume: ' + s.e.length + ' edges, wanted ' + (n1 + n2)); else console.log('3: the next fetch plays the second block (' + n2 + ' edges)');
      const w = run(short.exe, [...script, 'MRST 1', 'W 100', 'MRST 0', 'LISTEN 472 7F', 'W 100000', 'FETCH', 'W 2000', 'LISTEN 0 0', 'WPLAY 150000000', 'Q', 'EDGES'], 'rewind');
      if (w.e.length !== 2 * n1) fail('3 rewind: ' + w.e.length + ' edges, wanted ' + 2 * n1); else console.log('3: after a reset the next fetch plays the first block again'); }
    // 3b. a LOAD whose fetch comes 0.1 ms before the pause ends, when no window has counted its reads yet: the tape goes on
    { const c = run(short.exe, [...load(both), 'STD 1', 'LISTEN 472 7F', 'Q', 'FETCH', 'W 2000', 'LISTEN 0 0', 'WPLAY 150000000', 'Q'], 'when'), at = c.q[1].clocks - c.q[0].clocks - 1001;
      const l = run(short.exe, [...load(both), 'STD 1', 'LISTEN 472 7F', 'FETCH', 'W 2000', 'LISTEN 0 0', 'W ' + (at - 5004), 'Q', 'FETCH', 'LISTEN 472 7F', 'W 3000000', 'Q'], 'late');
      if (l.q[0]?.playing !== 1 || l.q[1]?.playing !== 1) fail('3b late LOAD: ' + JSON.stringify(l.q)); else console.log('3b: a LOAD in the last 0.1 ms of the pause: the tape goes on'); }
    // 4. another EXROM: $00FF starts nothing; 8 windows of the row $7F start it; 7 do not; the keyboard scan and another row do not
    { const w = 32768;
      const no = run(short.exe, [...load(both), 'STD 0', 'FETCH', 'W 100000', 'Q'], 'other-fetch');
      const seven = run(short.exe, [...load(both), 'STD 0', 'LISTEN 472 7F', 'W ' + 7 * w, 'LISTEN 0 0', 'W ' + 3 * w, 'Q'], 'other-7');
      const eight = run(short.exe, [...load(both), 'STD 0', 'LISTEN 472 7F', 'W ' + 10 * w, 'Q'], 'other-8');
      const row = run(short.exe, [...load(both), 'STD 0', 'LISTEN 472 FE', 'W ' + 20 * w, 'Q'], 'other-row');
      const scan = run(short.exe, [...load(both), 'STD 0', 'SCAN 4', 'Q'], 'other-scan');
      if (no.q[0]?.playing !== 0 || seven.q[0]?.playing !== 0 || eight.q[0]?.playing !== 1 || row.q[0]?.playing !== 0 || scan.q[0]?.playing !== 0) fail('4 other EXROM: ' + [no, seven, eight, row, scan].map((r) => r.q[0]?.playing));
      else console.log('4: another EXROM: the fetch starts nothing; 8 windows of row $7F reads start it, 7 do not, another row and the keyboard scan do not'); }
    // 5. planted faults
    { const a = run(nol.exe, [...script, 'EDGES'], 'p-nolisten'); if (a.e.length === n1) fail('planted PLANT_NOLISTEN not found'); else console.log('5: planted PLANT_NOLISTEN: found (' + a.e.length + ' edges, not ' + n1 + ')');
      const b = run(anyex.exe, [...load(both), 'STD 0', 'FETCH', 'W 100000', 'Q'], 'p-anyex'); if (b.q[0]?.playing !== 1) fail('planted PLANT_ANYEX not found'); else console.log('5: planted PLANT_ANYEX: found ($00FF started a tape with another EXROM)');
      const c = run(bank.exe, [...load(both), 'Q'], 'p-bank'); if (c.q[0]?.tw !== 0 || !(c.q[0]?.b2 > 0)) fail('planted PLANT_TAPEBANK not found'); else console.log('5: planted PLANT_TAPEBANK: found (' + c.q[0]?.b2 + ' bytes to bank 2)');
      const at = [out('CD', 0x90), out('CD', 0), out('CD', 0), out('CF', 0x5A), 'PEEK 1048576 1', 'PEEK 0 1'];                    // 1 MB and on: wraps to 0, never above 1 MB
      const good = run(short.exe, at, 'wrap'), d = run(twom.exe, at, 'p-2m');
      if (!/R 00\nR 5a/.test(good.out)) fail('5 wrap: ' + good.out.trim()); else if (!/R 5a\nR 00/.test(d.out)) fail('planted PLANT_TAPE2M not found: ' + d.out.trim()); else console.log('5: a tape write at 1 MB wraps to 0; planted PLANT_TAPE2M: found (the byte landed in the video memory)'); }
    console.log('bench time ' + ((Date.now() - t1) / 1000).toFixed(1) + ' s');
  } else {
    const bp = await mk('tape-big', ['-GSDRAM=0', '-GDIV=20']), bpl = await mk('tape-planted', ['-GSDRAM=0', '-GDIV=20', '-GPAUSE=3523472']);
    console.log('tapeplay benches ' + ([bp, bpl].some((x) => x.built) ? 'built' : 'up to date') + ' in ' + Math.round((Date.now() - tb) / 1000) + ' s (not counted below)');
    const t1 = Date.now();
    // the simulator's edges for the same TAP (TSRun's player, driven from outside core/): the ear level changes, and the return to 1 at the end of the last pause
    const simEdges = (bytes) => { const p = parseTape(bytes); if (p.err) throw new Error(p.err); const tape = createTape(p.entries, p.format, 0); startTape(tape, 0); const e = []; let last = 1, lastTe = 0, t = 0;
      while (tape.state === 'playing') { earLevel(tape, t, (te, l) => { lastTe = te; if (l !== last) { e.push([te, l]); last = l; } }); t += 500000; }
      if (last !== 1) e.push([lastTe, 1]); return e; };
    const sim = simEdges(tap);
    const rtlEdges = (file) => { const raw = readFileSync(file, 'utf8').trim().split('\n').map((l) => l.split(' ').map(Number)).slice(1); return raw; };      // [clock, level] without the initial level
    const compare = (rtl, ref) => { const bad = []; if (rtl.length !== ref.length) bad.push(rtl.length + ' edges, the simulator has ' + ref.length); const c0 = rtl[0]?.[0] ?? 0; let worst = 0, firstBad = -1;
      for (let i = 0; i < Math.min(rtl.length, ref.length); i++) { const T = (rtl[i][0] - c0) / 8, d = Math.abs(T - ref[i][0]); worst = Math.max(worst, d); if ((d > 1 || rtl[i][1] !== ref[i][1]) && firstBad < 0) firstBad = i; }
      if (firstBad >= 0) bad.push('first mismatch at edge ' + firstBad + ' (RTL ' + (((rtl[firstBad][0] - c0) / 8)) + ' T level ' + rtl[firstBad][1] + ', simulator ' + ref[firstBad][0] + ' T level ' + ref[firstBad][1] + ')'); return { bad, worst }; };
    const play = (exe, tag, file = 'lab.tap') => { const ef = RUN + 'tapeplay-' + tag + '.edges'; const lines = ['SEND 57 AB 83', 'W 3000', 'TAP ' + RUN + file + ' 255', 'WSEND', 'SEND 57 AB 84', 'WSEND', 'WPLAY 400000000', 'Q', 'EDGES'];
      const r = bench(exe, lines, ['--div', '20', '--edges', ef]); return { r, edges: r.status === 0 ? rtlEdges(ef) : [] }; };
    const P = play(bp.exe, 'real'), c = compare(P.edges, sim), q = P.r.q[0];
    if (!q || q.playing !== 0) fail('tapeplay: the tape still plays after 320 million clocks (' + JSON.stringify(q) + ')');
    else if (c.bad.length) fail('tapeplay: ' + c.bad.join('; ')); else console.log('tapeplay: ' + P.edges.length + ' EAR edges of the header and the data block (pilots of 8,063 and 3,223 pulses, syncs, data bits, the 1 ms tails, two 1 s pauses and the return to 1) equal the simulator\'s player, the worst difference ' + c.worst + ' T-states');
    // planted: the pause 1,000 T-states short (one data block, 10.5 million T-states; the same block on the real build must be right first)
    { const mini = Uint8Array.from([5, 0, 0xFF, 1, 2, 3, 0xFF ^ 1 ^ 2 ^ 3]); writeFileSync(RUN + 'mini.tap', mini); const ref = simEdges(mini), G = play(bp.exe, 'mini', 'mini.tap'), gc = compare(G.edges, ref);
      if (gc.bad.length) fail('tapeplay, one data block: ' + gc.bad.join('; '));
      const Q = play(bpl.exe, 'planted', 'mini.tap'), cc = compare(Q.edges, ref); if (!cc.bad.length) fail('planted: a pause 1,000 T-states short was not found'); else console.log('planted: the pause shortened by 1,000 T-states: found (' + cc.bad[0] + ')'); }
    // stop and play again: the stop gives EAR 1 at once; the second play starts the first block again
    { const ef = RUN + 'tapeplay-stop.edges', lines = ['SEND 57 AB 83', 'W 3000', 'TAP ' + RUN + 'lab.tap 255', 'WSEND', 'SEND 57 AB 84', 'WSEND', 'W 400000', 'Q', 'SEND 57 AB 85', 'WSEND', 'Q', 'W 40000', 'SEND 57 AB 84', 'WSEND', 'W 400000', 'Q', 'EDGES'];
      const r = bench(bp.exe, lines, ['--div', '20', '--edges', ef]), [a, b2, c2] = r.q, e = rtlEdges(ef);
      const second = e.findIndex((x, i) => i > 0 && x[1] === 0 && e[i - 1][1] === 1 && i > 5);          // the edge that starts the second play (EAR 1 -> 0 after the stop)
      const spacing = second >= 0 ? (e[second + 1][0] - e[second][0]) / 8 : -1;
      if (!a || a.playing !== 1 || b2.playing !== 0 || c2.playing !== 1 || second < 0 || e[second - 1][1] !== 1 || spacing !== 2168) fail('stop: playing ' + [a?.playing, b2?.playing, c2?.playing].join('/') + ' (want 1/0/1), restart edge ' + second + ', first pulse ' + spacing + ' T (want 2168)'); else console.log('stop: dev frame 85 gives EAR 1 and playing 0 at once; the next play starts the block again (EAR 0, then pilot pulses of 2,168 T-states)'); }
    console.log('bench time ' + ((Date.now() - t1) / 1000).toFixed(1) + ' s');
  }
}
console.log((failed ? 'FAILED ' + failed : 'PASSED') + ' (' + part + ', ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s)');
process.exit(failed ? 1 : 0);
