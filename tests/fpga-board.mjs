// F5 (fpga/F5_BRIEF.md): the stock machine on the Tang Nano 20K. One file, one part a unit: node tests/fpga-board.mjs <gen | sdram | mem | memmix | video | keys | audio | report | tape | tapeplay | top | boot | programs>
// (a part is added here when it is built). Exit 77 when the HDL tools are missing, for the parts that need them.
//
// sdram (Verilator, about 10 s warm): the SDRAM port and controller (fpga/rtl/board/ts_sdram*.v) on fpga/sim/sd_model.v with F-34's defaults, two clocks (fpga/sim/board/sdram_bench.cpp): a CPU model at 1x for
// 200,000 T-states with the machine edge on each of the 4 SDRAM edges, the second user's 4,096 accesses of bank 1 at the same time, a machine-reset window; byte lanes; a planted fault; the power-up commands.
// mem, memmix (Verilator; F4's machine bench with the board's memory, fpga/sim/board/machine_build.mjs): ts_machine with the ROM in block RAM and the RAM in the SDRAM (through the port and sd_model.v),
// compared with the JS machine row by row as fpga-stock-mem does. mem: boot 5 frames and paging 3 frames, each with the SDRAM clock's alignment to the machine's first edge 0 and 2, the RAM at the end equal,
// planted ROM and RAM bytes found, and the --ram bram build boots 5 frames equal. memmix: int-mix 20 frames. (Split so that each unit stays under 30 s.)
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
import { makeTable, keysFrom, USAGES, TABLE_SIZE, tableHex } from '../fpga/gen-keys.mjs';
import { paletteHex, reportTemplate, REPORT_LINES, SET_LINE, LINE_WIDTH, CST_FILE, PHASE_FILE, phaseText } from '../fpga/gen-board.mjs';
import { PINS, NOT_USED, SD_PHASE, pinsOf, cstText } from '../fpga/boards/tangnano20k/pins.mjs';
import { spawnSync } from 'node:child_process';
import { have } from '../fpga/tools.mjs';
import { buildBoardBench } from '../fpga/sim/board/build.mjs';
import { buildBoardMachine } from '../fpga/sim/board/machine_build.mjs';
import { traceCached } from '../fpga/sim/trace/js-trace.mjs';
import { compare, exitCodeOf } from '../fpga/sim/trace/compare.mjs';
import * as F from '../fpga/sim/trace/format.mjs';
import { toolsOk } from '../fpga/sim/t80/lib.mjs';
import { mkdirSync, copyFileSync, writeFileSync } from 'node:fs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PARTS = ['gen', 'sdram', 'mem', 'memmix', 'video'];
const part = process.argv[2];
if (!PARTS.includes(part)) { console.error('usage: node tests/fpga-board.mjs <' + PARTS.join('|') + '>   (the other parts of the brief are not built yet)'); process.exit(2); }
let failed = 0;
const fail = (m) => { failed++; console.log('FAIL: ' + m); };
const t0 = Date.now();

if (part === 'gen') {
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
  for (const need of ['MACH', 'IN', 'PIX', 'LKA', 'LKB', 'LOSTA', 'LOSTB', 'RUN', 'RESETS', 'FRAMES', 'SLIP', 'CRC', 'PC', 'RD', 'WR', 'REF', 'GAP', 'LATE', 'KEYS', 'HID', 'AUD', 'PEAK', 'LEN', 'SUM']) if (!tp.fields.some((f) => f.name === need || f.name === need + 'F')) fail('report field ' + need + ' missing');
  const short = lines.slice(); short[2] = short[2].slice(1);
  if (!lineProblems(short).length) fail('planted short report line not found');
  console.log('report template: ' + REPORT_LINES.length + ' lines of ' + LINE_WIDTH + ' characters, ' + tp.fields.length + ' fields, set line ' + SET_LINE.length + ' characters; planted short line found');
}
if (part === 'sdram') {
  if (!have('verilator')) { console.log('NOT RUN: Verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
  const tb = Date.now();
  const b = await buildBoardBench({ name: 'sdram', top: 'sdram_top', files: ['fpga/rtl/board/ts_sdram.v', 'fpga/rtl/board/ts_sdram_port.v', 'fpga/sim/sd_model.v', 'fpga/sim/board/sdram_top.v'], cpp: 'fpga/sim/board/sdram_bench.cpp' });
  console.log('sdram bench ' + (b.built ? 'built' : 'up to date') + ' in ' + Math.round((Date.now() - tb) / 1000) + ' s (not counted below)');
  const t1 = Date.now();
  const bench = (args) => { const r = spawnSync(b.exe, args.map(String), { cwd: ROOT, encoding: 'utf8' }); const o = {}; for (const l of r.stdout.split('\n')) { const m = /^(\w+)=(.*)$/.exec(l); if (m) o[m[1]] = m[2]; } return { status: r.status, out: r.stdout, o }; };
  const n = (r, k) => Number(r.o[k]);
  const T = 200000, SECOND = 4096;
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
if (part === 'mem' || part === 'memmix') {
  if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
  makeRoms();                                                         // out/fpga/roms/*.hex for the ROM's $readmemh
  const RUN = ROOT + 'out/fpga/board/run/'; mkdirSync(RUN, { recursive: true });
  const tb = Date.now();
  const benches = { sdram: await buildBoardMachine({ ram: 'sdram' }), ...(part === 'memmix' ? { bram: await buildBoardMachine({ ram: 'bram' }) } : {}) };
  console.log('machine benches ' + Object.values(benches).map((b) => (b.built ? 'built' : 'up to date')).join(', ') + ' in ' + Math.round((Date.now() - tb) / 1000) + ' s (not counted below)');
  const t1 = Date.now(); const replay = ['--replay', 'stop,int', '--hdl-ports', 'F4,FF,odd'];
  const go = (tag, scenario, frames, extra = [], ram = 'sdram') => {
    const js = traceCached(scenario, frames, { stops: 'after' });
    const hdl = RUN + tag;
    const b = spawnSync(benches[ram].exe, [js.prefix, hdl, ...replay, ...extra], { cwd: ROOT, encoding: 'utf8' });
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
  if (part === 'mem') {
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
      else if ((m = l.match(/^VIDEO badtokens (\d+) dropped (\d+) clocks (\d+)/))) { V.bad = +m[1]; V.dropped = +m[2]; V.clocks = +m[3]; }
      else if ((m = l.match(/^VIDEO mark_hc (\d+) (\d+) pulses (\d+)/))) { V.mkMin = +m[1]; V.mkMax = +m[2]; V.pulses = +m[3]; }
      else if ((m = l.match(/^VIDEO margin_next (\d+) margin_prev (\d+) reads (\d+)/))) { V.next = +m[1]; V.prev = +m[2]; V.reads = +m[3]; }
    }
    // the pictures: each whole DVI frame against the JS window frame of the same number, every row twice, through the palette
    const dvi = readFileSync(hdl + '.dvi'), jsf = F.readFileKind(js.prefix + '.frames', 'frames'), nWhole = V.frames.length;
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
  const R1 = runVideo('v-boot-p0', 'boot', 3, ['--pix-phase', '0']), R2 = runVideo('v-boot-p12', 'boot', 3, ['--pix-phase', '12']), R3 = runVideo('v-modes-p28', 'modes', 4, ['--pix-phase', '28']);
  for (const [tag, V] of [['boot 3 frames, clk_pix phase 0', R1], ['boot 3 frames, phase 3/8', R2], ['modes 4 frames, phase 7/8', R3]]) {
    if (common(tag, V, false)) {
      if (V.slip !== 0) fail(tag + ': SLIP ' + V.slip + ', want 0');
      if (V.mkMin < 2 || V.mkMax > 3) fail(tag + ': the mark came at counter ' + V.mkMin + '-' + V.mkMax + ', want 2-3 (the tolerance is -4 to +4 around 3)');
      show(tag, V);
    }
  }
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
console.log((failed ? 'FAILED ' + failed : 'PASSED') + ' (' + part + ', ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s)');
process.exit(failed ? 1 : 0);
