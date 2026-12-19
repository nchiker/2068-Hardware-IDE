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
import { isK1Step } from '../fpga/sim/trace/known.mjs';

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
const c0Boot = c.out;
if (c.code !== 0) fail('boot: the compare exited ' + c.code + ':\n' + c.out);
else console.log('boot 5 frames: ' + c.out.split('\n').find((l) => l.startsWith('MATCH')) + '\n  ' + b.stdout.trim());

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
console.log('  ' + b.stdout.trim());
c = cmp('im', 'im-hdl', null);
let baseM5 = 0, imLine = '';
if (c.code !== 0) fail('int-mix: the compare exited ' + c.code + ':\n' + c.out.split('\n').slice(0, 30).join('\n'));
else {
  imLine = c.out.split('\n').find((l) => l.startsWith('MATCH'));
  console.log('int-mix 20 frames (K5 approved, F-20): ' + imLine);
  baseM5 = +(imLine.match(/M5 (\d+) records/) ?? [, 0])[1];
}
// test 3 again on int-mix: it has interrupt acknowledges, HALT and IM 2, and the WAIT_n hold of the register read falls on an acknowledge's T2 edge too
b = bench('im', 'im-noregs', '--no-regs');
if (b.status !== 0) fail('int-mix --no-regs: the bench exited ' + b.status + ': ' + b.stdout + b.stderr);
else {
  const rowsOfIm = (n) => readFileSync(OUT + n + '.rows').subarray(HEADER_BYTES);
  if (Buffer.compare(rowsOfIm('im-hdl'), rowsOfIm('im-noregs')) !== 0) fail('int-mix: the rows with --no-regs differ from the rows with the register reads');
  else console.log('int-mix: the register reads (WAIT_n holds, acknowledges and HALT included) change no row: ' + rowsOfIm('im-hdl').length / 8 + ' rows equal');
}
const rowsOf = (name) => { const d = readFileSync(OUT + name + '.rows'); return d; };
const insOf = (name) => readFileSync(OUT + name + '.ins');
const ackCount = (name) => { const d = insOf(name); let n = 0; for (let o = HEADER_BYTES; o < d.length; o += REC_BYTES) if (d[o + 4] === 1) n++; return n; };
{
  const a = ackCount('im'), h = ackCount('im-hdl');
  if (a !== h || a < 19) fail('int-mix: acknowledge records JS ' + a + ', HDL ' + h + ' (expected equal, at least 19)');
  else console.log('int-mix: ' + a + ' acknowledge records on each side (JS ' + a + ', HDL ' + h + ')');
  const k5 = +(imLine.match(/K5 (\d+)/) ?? [, 0])[1];
  if (!(+(imLine.match(/K1 (\d+)/) ?? [, 0])[1] > 0)) fail('int-mix: K1 was never seen');
  if (!(+(imLine.match(/K2 (\d+)/) ?? [, 0])[1] > 0)) fail('int-mix: K2 was never seen');
  if (k5 !== a) fail('int-mix: K5 is ' + k5 + ', expected one for each of the ' + a + ' acknowledges (all IM 2)');
  else console.log('int-mix: K5 ' + k5 + ' = the acknowledges');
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

// 5b. the two BIT n,(HL) stops: T80's WZ value there is inferred (I), not measured; a scenario that does not stop is a result (fpga/stuck/), not a reason to change the bytes
for (const [scn, frames, want, cycleRow] of [['bitk1', 1, 'K1', 0x8005], ['bitk5', 2, 'K5', 0xA802]]) {
  trace(scn, frames, OUT + scn);
  b = bench(scn, scn + '-hdl');
  if (b.status !== 0) fail(scn + ': the bench exited ' + b.status + ': ' + b.stdout + b.stderr);
  c = cmp(scn, scn + '-hdl', scn + '.json');
  const d = rowsOf(scn); let at = -1;
  for (let o = HEADER_BYTES, k = 0; o < d.length; o += 8, k++) if ((d[o] | (d[o + 1] << 8)) === cycleRow && d[o + 6] === 1 && d[o + 7] === 1) { at = k; break; }
  if (c.code !== 3 || !c.out.includes('KNOWN STOP ' + want) || c.json.row !== at || c.json.kind !== 'regs') fail(scn + ': expected exit 3, KNOWN STOP ' + want + ', kind regs at row ' + at + ' (the fetch of ' + cycleRow.toString(16) + '), got exit ' + c.code + ' row ' + c.json?.row + ' kind ' + c.json?.kind + '\n' + c.out.slice(0, 600));
  else console.log(scn + ': KNOWN STOP ' + want + ' at row ' + at + ' (the fetch of ' + cycleRow.toString(16) + ')');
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
  c = cmp('im', 'im-slip', 'slip.json');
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
    c = cmp('im', 'mut', 'mut.json');
    const j = c.json;
    if (c.code !== 1 || j.kind !== m.kind || j.row !== want) fail('mutation ' + m.name + ': expected exit 1, kind ' + m.kind + ' at row ' + want + '; got exit ' + c.code + ' kind ' + j?.kind + ' row ' + j?.row + '\n' + c.out.slice(0, 400));
    else if (j.context.length !== 20 || !j.registers.js || (m.kind !== 'boundary' && m.kind !== 'length' && !j.registers.hdl)) fail('mutation ' + m.name + ': the report has ' + j.context.length + ' context rows or no registers');
    else if (m.kind === 'length' && (j.rows.js !== nRows || j.rows.hdl !== nRows - 1 || !c.out.includes('length: JS ' + nRows + ' rows, HDL ' + (nRows - 1) + ' rows'))) fail('mutation length: the rows are ' + JSON.stringify(j.rows) + ' or the length line is missing');
    else console.log('mutation ' + m.name + ': found at row ' + j.row + ', kind ' + j.kind + ', 20 context rows, registers of both sides');
  }
}

// 8. the rules of K1, K5 and the masks do not over-match: planted changes in the registers of copies of int-mix (F-20: a carry hides only a WZ that has not changed)
{
  const jIns = insOf('im'), hIns = insOf('im-hdl'), hRows = rowsOf('im-hdl');
  const RO = (n) => HEADER_BYTES + n * REC_BYTES, u16 = (d, o) => d[o] | (d[o + 1] << 8);
  const WZ = 30, AF = 10;
  const typeOf = (d, n) => d[RO(n) + 4], stateOf = (d, n) => d[RO(n) + 5];
  const regs = (n) => ((stateOf(jIns, n) | stateOf(hIns, n)) & 128) === 0;
  const wzOf = (d, n) => u16(d, RO(n) + WZ), afOf = (d, n) => u16(d, RO(n) + AF);
  const nRec = recRows.length;
  const bytesOf = (n) => { const out = []; for (let k = recRows[n]; k < recRows[n] + 80 && k < nRows && out.length < 3; k++) if (cycleOf(jsRows, k) === 1 && posOf(jsRows, k) === 3) out.push(jsRows[R(k) + 3]); return out; };
  const firstAck = (() => { for (let n = 0; n < nRec; n++) if (typeOf(jIns, n) === 1) return n; return -1; })();
  const find = (from, test) => { for (let n = from; n < nRec; n++) if (test(n)) return n; return -1; };
  const prevOk = (n) => regs(n - 1) && typeOf(jIns, n - 1) === 0 && typeOf(hIns, n - 1) === 0;
  const plant = (name, at, edit, want) => {
    if (at < 0) { fail('planted ' + name + ': no record found'); return; }
    const hi2 = Buffer.from(hIns), ji2 = Buffer.from(jIns);
    edit(hi2, ji2, at);
    writeFileSync(OUT + 'pl.rows', hRows); writeFileSync(OUT + 'pl.ins', hi2);
    writeFileSync(OUT + 'pj.rows', readFileSync(OUT + 'im.rows')); writeFileSync(OUT + 'pj.ins', ji2);
    const r = cmp('pj', 'pl', 'pl.json'), j = r.json;
    if (want.kind === 'MATCH') {
      const m5 = +(r.out.match(/M5 (\d+) records/) ?? [, -1])[1];
      if (r.code !== 0 || m5 !== baseM5 + 1) fail('planted ' + name + ': expected MATCH with M5 ' + (baseM5 + 1) + ', got exit ' + r.code + ' M5 ' + m5 + '\n' + r.out.slice(0, 500));
      else console.log('planted ' + name + ': MATCH, M5 ' + m5 + ' (one more than ' + baseM5 + ')');
    } else if (r.code !== 1 || j.kind !== want.kind || j.row !== recRows[want.rec ?? at]) fail('planted ' + name + ': expected exit 1, kind ' + want.kind + ' at row ' + recRows[want.rec ?? at] + '; got exit ' + r.code + ' kind ' + j?.kind + ' row ' + j?.row + '\n' + r.out.slice(0, 500));
    else console.log('planted ' + name + ': found at row ' + j.row + ', kind ' + j.kind);
  };
  const setWz = (d, n, v) => { d[RO(n) + WZ] = v & 255; d[RO(n) + WZ + 1] = v >> 8; };
  // a K1 carry is running (WZ differs at the record before), the JS WZ changed in the step before, T80's WZ equals the JS one: set it to the JS one xor 1
  plant('WZ wrong inside a carry', find(1000, (n) => prevOk(n) && regs(n) && wzOf(hIns, n - 1) !== wzOf(jIns, n - 1) && wzOf(jIns, n) !== wzOf(jIns, n - 1) && wzOf(hIns, n) === wzOf(jIns, n) && !isK1Step(bytesOf(n - 1))),
    (h, j, n) => setWz(h, n, wzOf(jIns, n) ^ 1), { kind: 'memptr' });
  // no carry, the step before is no K1 step and no acknowledge: a flipped bit is memptr
  plant('WZ bit 0, no carry', find(1000, (n) => prevOk(n) && regs(n) && wzOf(hIns, n - 1) === wzOf(jIns, n - 1) && wzOf(hIns, n) === wzOf(jIns, n) && !isK1Step(bytesOf(n - 1))),
    (h, j, n) => { h[RO(n) + WZ] ^= 1; }, { kind: 'memptr' });
  plant('IFF2', find(1000, (n) => regs(n) && typeOf(hIns, n) !== 1), (h, j, n) => { h[RO(n) + 5] ^= 2; }, { kind: 'iff_im' });
  plant('EI bit', find(1000, (n) => regs(n) && typeOf(hIns, n) !== 1), (h, j, n) => { h[RO(n) + 5] ^= 16; }, { kind: 'ei' });
  plant('Q cleared where the JS has it set', find(1000, (n) => regs(n) && (stateOf(jIns, n) & 32) !== 0 && (stateOf(hIns, n) & 32) !== 0), (h, j, n) => { h[RO(n) + 5] &= ~32; }, { kind: 'q' });
  plant('Q set where the JS has none and F is not 0', find(1000, (n) => regs(n) && (stateOf(jIns, n) & 32) === 0 && (stateOf(hIns, n) & 32) === 0 && (afOf(jIns, n) & 255) !== 0), (h, j, n) => { h[RO(n) + 5] |= 32; }, { kind: 'q' });
  plant('Q set where the JS has none and F is 0 (M5)', find(1000, (n) => regs(n) && (stateOf(jIns, n) & 32) === 0 && (stateOf(hIns, n) & 32) === 0 && (afOf(jIns, n) & 255) === 0), (h, j, n) => { h[RO(n) + 5] |= 32; }, { kind: 'MATCH' });
  // the JS acknowledge record says IM 1: the WZ difference after it is not K5
  plant('first acknowledge as IM 1 (JS copy)', firstAck, (h, j, n) => { j[RO(n) + 5] = (j[RO(n) + 5] & ~12) | 4; }, { kind: 'memptr', rec: firstAck + 1 });
  // the JS value must be the handler address (F-20): JS WZ not equal to JS PC after the acknowledge
  plant('first acknowledge, JS WZ is not the handler', firstAck, (h, j, n) => { j[RO(n + 1) + WZ] ^= 1; }, { kind: 'memptr', rec: firstAck + 1 });
}

// 9. F4 part 0: stops after (F-25). The same scenarios with the waits drawn after the T-state that causes them: the compare equals the stops-before runs
// above (every known count the same: the move changes nothing T80 can see), and the stop rows are compared (M4 lifted).
{
  const counts2 = (out) => (out.match(/known: (.*)$/m) ?? [, '?'])[1];
  for (const [scn, frames, tag, before] of [['boot', 5, 'ba', counts2(c0Boot.split('\n').find((l) => l.startsWith('MATCH')) ?? '')], ['int-mix', 20, 'ia', counts2(imLine)]]) {
    trace(scn, frames, OUT + tag, { stops: 'after', frames: scn === 'boot' });
    b = bench(tag, tag + '-hdl');
    if (b.status !== 0) { fail(scn + ' stops after: the bench exited ' + b.status + ': ' + b.stdout + b.stderr); continue; }
    c = cmp(tag, tag + '-hdl', null);
    if (c.code !== 0) { fail(scn + ' stops after: the compare exited ' + c.code + ':\n' + c.out.split('\n').slice(0, 30).join('\n')); continue; }
    const line = c.out.split('\n').find((l) => l.startsWith('MATCH')), now = counts2(line);
    if (now !== before) fail(scn + ' stops after: the known counts differ from the stops-before run:\n  before: ' + before + '\n  after:  ' + now);
    else console.log(scn + ' ' + frames + ' frames, stops after: MATCH, every known count equal to the stops-before run (' + now.slice(0, 60) + '...)');
  }
  // (b) a stop row whose outputs are those of the row before its point (what a wait drawn before the point would show) is found: M4 is lifted
  const jsRowsA = rowsOf('ia'), hdlA = readFileSync(OUT + 'ia-hdl.rows'), nA = (jsRowsA.length - HEADER_BYTES) / 8;
  let s = -1;
  for (let k = 200000; k < nA && s < 0; k++) {
    const isSt = (d, q) => (flagsOf(d, q) & 512) !== 0;
    if (isSt(jsRowsA, k) && !isSt(jsRowsA, k - 1) && !isSt(jsRowsA, k - 2) && addrOf(jsRowsA, k - 1) !== addrOf(jsRowsA, k - 2) && isSt(hdlA, k) && cycleOf(jsRowsA, k - 1) !== 7) s = k;
  }
  if (s < 0) fail('stops after: no stop row found for the M4 check');
  else {
    const mut = Buffer.from(hdlA), o = HEADER_BYTES + s * 8, q = HEADER_BYTES + (s - 2) * 8;
    mut[o] = hdlA[q]; mut[o + 1] = hdlA[q + 1]; mut[o + 4] = (mut[o + 4] & 0x80) | (hdlA[q + 4] & 0x7F);       // the outputs of the row before the point row
    writeFileSync(OUT + 'ma.rows', mut); writeFileSync(OUT + 'ma.ins', readFileSync(OUT + 'ia-hdl.ins'));
    c = cmp('ia', 'ma', 'ma.json');
    if (c.code !== 1 || c.json.row !== s || !['bus_addr', 'pins'].includes(c.json.kind)) fail('stops after, a stop row moved before its point at row ' + s + ': expected exit 1 at that row, kind bus_addr or pins; got exit ' + c.code + ' row ' + c.json?.row + ' kind ' + c.json?.kind + '\n' + c.out.slice(0, 500));
    else console.log('stops after: a stop row with the outputs of the row before its point, at row ' + s + ': found at row ' + c.json.row + ', kind ' + c.json.kind + ' (M4 lifted)');
  }
  // (c) the writer's new files read back: sizes, headers, the machine field
  const sizeOf = (n) => readFileSync(OUT + n).length;
  const hdrOf = (n) => JSON.parse(readFileSync(OUT + n).subarray(0, HEADER_BYTES).toString('utf8'));
  const want = [['ba.ram', 'ram', HEADER_BYTES + 49152], ['ba.ramend', 'ramend', HEADER_BYTES + 49152], ['ba.inputs', 'inputs', HEADER_BYTES], ['ba.frames', 'frames', HEADER_BYTES + 5 * 640 * 240]];
  for (const [n, kind, size] of want) { if (sizeOf(n) !== size || hdrOf(n).kind !== kind) fail(n + ': size ' + sizeOf(n) + ' (want ' + size + '), kind ' + hdrOf(n).kind); }
  const hm = hdrOf('ba.rows');
  if (hm.stops !== 'after' || !hm.machine || hm.machine.fresh !== true || hm.machine.vt0 !== 0 || hm.machine.f4 !== '00' || hm.machine.ayRegs.length !== 32) fail('the rows header lacks stops after or the machine field: ' + JSON.stringify(hm.machine));
  else console.log('the writer\'s new files read back: .ram .ramend .inputs .frames sizes and kinds, rows header stops "after" and machine ' + JSON.stringify(hm.machine));
}

console.log('total ' + Math.round((Date.now() - t0) / 1000) + ' s');

if (failed) { console.log(failed + ' failed'); process.exit(1); }
console.log('ok');
