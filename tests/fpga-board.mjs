// F5 (fpga/F5_BRIEF.md): the stock machine on the Tang Nano 20K. One file, one part a unit: node tests/fpga-board.mjs <gen | sdram | mem | memmix | video | keys | audio | report | tape | tapeplay | top | boot | programs>
// (a part is added here when it is built). Exit 77 when the HDL tools are missing, for the parts that need them.
//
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

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PARTS = ['gen'];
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
console.log((failed ? 'FAILED ' + failed : 'PASSED') + ' (' + part + ', ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s)');
process.exit(failed ? 1 : 0);
