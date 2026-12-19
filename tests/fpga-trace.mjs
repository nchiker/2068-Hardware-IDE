// F3: the trace compare (fpga/F3_BRIEF.md section 7). The row shapes equal the recorder of the vector tests; the JS writer's self-checks pass;
// boot and the other scenarios run on T80 in Verilator and compare as the brief says. Exit 77 when the HDL tools are missing.
"use strict";
import { recorder } from './z80-bus.js';
import { shapeFetch, shapeRead, shapeWrite, shapeIdle, shapeIn, shapeOut } from '../fpga/sim/trace/shapes.mjs';
import { trace } from '../fpga/sim/trace/js-trace.mjs';
import { readTrace } from '../fpga/sim/trace/format.mjs';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { toolsOk } from '../fpga/sim/t80/lib.mjs';
import { buildTraceBench, TRACE_BENCH } from '../fpga/sim/trace/build.mjs';
import { HEADER_BYTES, REC_BYTES } from '../fpga/sim/trace/format.mjs';

let failed = 0;
const fail = (m) => { failed++; console.log('FAIL: ' + m); };
const OUT = new URL('../out/fpga/trace/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

// 1. shapes.mjs rows equal tests/z80-bus.js recorder rows, one call of each kind
{
  const cases = [
    ['fetch', (r, e) => { r.fetch(0x1234, 0x5A07); shapeFetch(0x1234, 0x5A07, 0x00, e); }, [[0x1234, 0x00], [0x5A07, 0x00]]],
    ['read', (r, e) => { r.read(0x4000); shapeRead(0x4000, 0x00, e); }, [[0x4000, 0x00]]],
    ['write', (r, e) => { r.write(0x8000, 0x42); shapeWrite(0x8000, 0x42, e); }, [[0x8000, 0x00]]],
    ['idle 3', (r, e) => { r.idle(0x1234, 3); shapeIdle(0x1234, 3, e); }, []],
    ['in', (r, e) => { r.in(0x12FE); shapeIn(0x12FE, 0x77, e); }, [[0x12FE, 0x77, 'r']]],
    ['out', (r, e) => { r.out(0x12FE, 0x07); shapeOut(0x12FE, 0x07, e); }, [[0x12FE, 0x07, 'w']]],
  ];
  for (const [name, go] of cases) {
    // fresh recorder holding the same bytes the shape is given
    const ram = name === 'fetch' ? [[0x1234, 0x00]] : name === 'read' ? [[0x4000, 0x00]] : [];
    const ports = name === 'in' ? [[0x12FE, 0x77, 'r']] : name === 'out' ? [[0x12FE, 0x07, 'w']] : [];
    const rec = recorder(ram, ports), mine = [];
    go(rec, (a, d, pins) => mine.push([a, d, pins]));
    // the recorder was called inside go; the shapes' own rows are in mine, the recorder's in rec.rows
    if (JSON.stringify(mine) !== JSON.stringify(rec.rows)) fail('shape of ' + name + ': ' + JSON.stringify(mine) + ' is not the recorder\'s ' + JSON.stringify(rec.rows));
  }
  console.log('shapes: 6 call kinds equal the vector recorder');
}

// the JS writer: its self-checks (rows x 8 equal the bus ticks per call, the INT rows) pass on boot and on int-mix
for (const [scenario, frames] of [['boot', 5], ['int-mix', 20]]) {
  try {
    const r = trace(scenario, frames, OUT + 'p1-' + scenario);
    const t = readTrace(OUT + 'p1-' + scenario);
    if (t.rows.count !== r.rows || t.ins.count !== r.records) fail(scenario + ': file counts differ from the writer\'s');
    if (r.rows < frames * 58688) fail(scenario + ': fewer rows than ' + frames + ' frames');
    console.log(scenario + ': ' + r.rows + ' rows, ' + r.records + ' records, ' + r.seconds.toFixed(1) + ' s (' + Math.round(r.rows / r.seconds) + ' rows a second)');
  } catch (e) { fail(scenario + ': ' + e.message); }
}
if (failed) { console.log(failed + ' failed'); process.exit(1); }

if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
const ROOT = new URL('../', import.meta.url).pathname;
const t0 = Date.now();
await buildTraceBench({ log: (m) => console.log(m) });
console.log('trace bench ready in ' + Math.round((Date.now() - t0) / 1000) + ' s');
const REL = 'out/fpga/trace/';                                // prefixes are relative to the root (the HDL header names its input)
const bench = (js, hdl, ...opts) => spawnSync(TRACE_BENCH, [REL + js, REL + hdl, ...opts], { cwd: ROOT, encoding: 'utf8' });
// K5 is a candidate that Opus has not approved (fpga/stuck/F3-1.md): the tests that need the run to get past the first interrupt ask for it.
const cmp = (js, hdl, json, ...extra) => {
  const r = spawnSync('node', ['fpga/sim/trace/compare.mjs', REL + js, REL + hdl, ...(json ? ['--json', OUT + json] : []), ...extra], { cwd: ROOT, encoding: 'utf8' });
  return { code: r.status, out: r.stdout + r.stderr, json: json && r.status !== 2 ? JSON.parse(readFileSync(OUT + json, 'utf8')) : null };
};
const counts = (out) => (out.match(/known: (.*?) {5}masks/) ?? [, '?'])[1];

// 2. boot, 5 frames: the writer's self-checks pass, the bench runs, the compare says MATCH
trace('boot', 5, OUT + 'boot');
let b = bench('boot', 'boot-hdl');
if (b.status !== 0) fail('boot: the bench exited ' + b.status + ': ' + b.stdout + b.stderr);
let c = cmp('boot', 'boot-hdl');
if (c.code !== 0) fail('boot: the compare exited ' + c.code + ':\n' + c.out);
else console.log('boot 5 frames: ' + c.out.split('\n').find((l) => l.startsWith('MATCH')));

// 3. the register holds change nothing: --no-regs gives the same rows, byte for byte after the header
b = bench('boot', 'boot-noregs', '--no-regs');
if (b.status !== 0) fail('boot --no-regs: the bench exited ' + b.status + ': ' + b.stdout + b.stderr);
else {
  const rowsOf = (n) => readFileSync(OUT + n + '.rows').subarray(HEADER_BYTES);
  if (Buffer.compare(rowsOf('boot-hdl'), rowsOf('boot-noregs')) !== 0) fail('boot: the rows with --no-regs differ from the rows with the register reads');
  else console.log('the register reads (WAIT_n holds) change no row: ' + rowsOf('boot-hdl').length / 8 + ' rows equal');
}


// 4. int-mix, 20 frames: the compare says MATCH (K1 and K2 both seen, so the known marking works on real T80 output); the acknowledges agree
trace('int-mix', 20, OUT + 'im');
b = bench('im', 'im-hdl');
if (b.status !== 0) fail('int-mix: the bench exited ' + b.status + ': ' + b.stdout + b.stderr);
c = cmp('im', 'im-hdl', 'im-open.json');
if (c.code !== 1 || c.json.kind !== 'memptr') fail('int-mix without the K5 candidate: expected exit 1, kind memptr (WZ after the first acknowledge, fpga/stuck/F3-1.md), got exit ' + c.code + ' kind ' + c.json?.kind);
else console.log('int-mix without K5: first unknown difference is WZ after the first acknowledge (row ' + c.json.row + '), as fpga/stuck/F3-1.md says');
c = cmp('im', 'im-hdl', null, '--candidate', 'K5');
if (c.code !== 0) fail('int-mix: the compare exited ' + c.code + ':\n' + c.out.split('\n').slice(0, 30).join('\n'));
else {
  const line = c.out.split('\n').find((l) => l.startsWith('MATCH'));
  console.log('int-mix 20 frames (with K5): ' + line);
  const num = (id) => +(line.match(new RegExp(id + ' (\\d+)')) ?? [, 0])[1];
  if (!(num('K1') > 0)) fail('int-mix: K1 was never seen');
  if (!(num('K2') > 0)) fail('int-mix: K2 was never seen');
}
const rowsOf = (name) => { const d = readFileSync(OUT + name + '.rows'); return d; };
const insOf = (name) => readFileSync(OUT + name + '.ins');
const ackCount = (name) => { const d = insOf(name); let n = 0; for (let o = HEADER_BYTES; o < d.length; o += REC_BYTES) if (d[o + 4] === 1) n++; return n; };
{
  const a = ackCount('im'), h = ackCount('im-hdl');
  if (a !== h || a < 19) fail('int-mix: acknowledge records JS ' + a + ', HDL ' + h + ' (expected equal, at least 19)');
  else console.log('int-mix: ' + a + ' acknowledge records on each side');
}

// 5. dd13, 1 frame: the compare stops with KNOWN STOP K3, at the record after DD 13 (the row of the NOP's fetch)
trace('dd13', 1, OUT + 'dd');
b = bench('dd', 'dd-hdl');
if (b.status !== 0) fail('dd13: the bench exited ' + b.status + ': ' + b.stdout + b.stderr);
c = cmp('dd', 'dd-hdl', 'dd.json');
{
  const d = rowsOf('dd'); let want = -1;
  for (let o = HEADER_BYTES, k = 0; o < d.length; o += 8, k++) if ((d[o] | (d[o + 1] << 8)) === 0x8008 && d[o + 6] === 1 && d[o + 7] === 1) { want = k; break; }
  if (c.code !== 3 || !c.out.includes('KNOWN STOP K3') || c.json.row !== want) fail('dd13: expected exit 3, KNOWN STOP K3 at row ' + want + ', got exit ' + c.code + ' row ' + c.json?.row + '\n' + c.out.slice(0, 600));
  else console.log('dd13: KNOWN STOP K3 at row ' + want + ' (the NOP after DD 13)');
}

// 6. the deliberate one-cycle change, end to end
const jsRows = rowsOf('im'), nRows = (jsRows.length - HEADER_BYTES) / 8;
const R = (k) => HEADER_BYTES + k * 8;
const addrOf = (d, k) => d[R(k)] | (d[R(k) + 1] << 8), flagsOf = (d, k) => d[R(k) + 4] | (d[R(k) + 5] << 8);
const isStop = (d, k) => (flagsOf(d, k) & 512) !== 0;
const cycleOf = (d, k) => d[R(k) + 6], posOf = (d, k) => d[R(k) + 7];
const recRows = [];
{ const d = insOf('im'); for (let o = HEADER_BYTES; o < d.length; o += REC_BYTES) recRows.push(d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | (d[o + 3] << 24)); }
let slipRow = -1;
for (const k of recRows) {
  if (k >= 600000 && !isStop(jsRows, k) && !isStop(jsRows, k - 1) && cycleOf(jsRows, k) !== 7 && cycleOf(jsRows, k - 1) !== 7 && addrOf(jsRows, k) !== addrOf(jsRows, k - 1)) { slipRow = k; break; }
}
if (slipRow < 0) fail('no row found for the slip');
else {
  b = bench('im', 'im-slip', '--slip', String(slipRow));
  if (b.status !== 0) fail('slip: the bench exited ' + b.status + ': ' + b.stdout + b.stderr);
  c = cmp('im', 'im-slip', 'slip.json', '--candidate', 'K5');
  if (c.code !== 1 || c.json.row !== slipRow || !['bus_addr', 'pins'].includes(c.json.kind)) fail('slip at row ' + slipRow + ': expected exit 1 at that row, kind bus_addr or pins; got exit ' + c.code + ' row ' + c.json?.row + ' kind ' + c.json?.kind + '\n' + c.out.slice(0, 500));
  else console.log('one T-state slipped at row ' + slipRow + ': found at row ' + c.json.row + ', kind ' + c.json.kind);
}

// 7. each kind is found where it was put (mutations of copies of the int-mix HDL files)
{
  const hRows = rowsOf('im-hdl'), hIns = insOf('im-hdl');
  const recType = (n) => hIns[HEADER_BYTES + n * REC_BYTES + 4], recState = (n) => hIns[HEADER_BYTES + n * REC_BYTES + 5];
  // the record that a row belongs to (last record at or before it); its HDL registers must have been read for the report to hold them
  const recOfRow = (k) => { let lo = 0, hi = recRows.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (recRows[m] <= k) { r = m; lo = m + 1; } else hi = m - 1; } return r; };
  const plain = (k) => !isStop(jsRows, k) && cycleOf(jsRows, k) !== 7 && (recState(recOfRow(k)) & 128) === 0;
  const findRow = (from, test) => { for (let k = from; k < nRows; k++) if (test(k)) return k; return -1; };
  const cases = [
    { name: 'bus_addr', kind: 'bus_addr', at: findRow(200000, (k) => plain(k) && cycleOf(jsRows, k) === 1 && posOf(jsRows, k) === 1),
      mutate: (rows, ins, k) => { rows[R(k)] ^= 0x01; } },
    { name: 'bus_data', kind: 'bus_data', at: findRow(300000, (k) => plain(k) && cycleOf(jsRows, k) === 3 && posOf(jsRows, k) === 2),
      mutate: (rows, ins, k) => { rows[R(k) + 2] ^= 0xFF; } },
    { name: 'pins (IORQ on a read)', kind: 'pins', at: findRow(400000, (k) => plain(k) && cycleOf(jsRows, k) === 2 && posOf(jsRows, k) === 2),
      mutate: (rows, ins, k) => { rows[R(k) + 4] |= 8; } },
    { name: 'pins (an out without IORQ)', kind: 'pins', at: findRow(500000, (k) => plain(k) && cycleOf(jsRows, k) === 6 && posOf(jsRows, k) === 2),
      mutate: (rows, ins, k) => { rows[R(k) + 4] = 0x02; } },
    { name: 'regs', kind: 'regs', rec: true, at: (() => { for (let n = 40000; n < recRows.length; n++) if (hIns[HEADER_BYTES + n * REC_BYTES + 4] === 0 && (recState(n) & 128) === 0) return n; return -1; })(),
      mutate: (rows, ins, n) => { ins[HEADER_BYTES + n * REC_BYTES + 6 + 2 * 3 + 1] ^= 0x01; } },
    { name: 'boundary', kind: 'boundary', rec: true, at: (() => { for (let n = 60000; n < recRows.length; n++) if (hIns[HEADER_BYTES + n * REC_BYTES + 4] === 0) return n; return -1; })(),
      mutate: (rows, ins, n) => 'drop-record' },
    { name: 'input', kind: 'input', at: findRow(700000, (k) => plain(k)),
      mutate: (rows, ins, k) => { rows[R(k) + 5] |= 0x02; } },
    { name: 'length', kind: 'length', at: nRows - 2, mutate: () => 'cut-row' },
  ];
  for (const m of cases) {
    if (m.at < 0) { fail('mutation ' + m.name + ': no row found'); continue; }
    let rows = Buffer.from(hRows), ins = Buffer.from(hIns);
    const r = m.mutate(rows, ins, m.at);
    let want = m.rec ? recRows[m.at] : m.at;
    if (r === 'drop-record') { const o = HEADER_BYTES + m.at * REC_BYTES; ins = Buffer.concat([ins.subarray(0, o), ins.subarray(o + REC_BYTES)]); }
    if (r === 'cut-row') { rows = rows.subarray(0, rows.length - 8); want = nRows - 2; }
    writeFileSync(OUT + 'mut.rows', rows); writeFileSync(OUT + 'mut.ins', ins);
    c = cmp('im', 'mut', 'mut.json', '--candidate', 'K5');
    const j = c.json;
    if (c.code !== 1 || j.kind !== m.kind || j.row !== want) fail('mutation ' + m.name + ': expected exit 1, kind ' + m.kind + ' at row ' + want + '; got exit ' + c.code + ' kind ' + j?.kind + ' row ' + j?.row + '\n' + c.out.slice(0, 400));
    else if (j.context.length !== 20 || !j.registers.js || (m.kind !== 'boundary' && m.kind !== 'length' && !j.registers.hdl)) fail('mutation ' + m.name + ': the report has ' + j.context.length + ' context rows or no registers');
    else console.log('mutation ' + m.name + ': found at row ' + j.row + ', kind ' + j.kind + ', 20 context rows, registers of both sides');
  }
}

console.log('total ' + Math.round((Date.now() - t0) / 1000) + ' s');

if (failed) { console.log(failed + ' failed'); process.exit(1); }
console.log('ok');
