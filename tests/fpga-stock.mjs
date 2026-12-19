// F4: the stock machine in HDL against the JS machine (fpga/F4_BRIEF.md). One file, one part a unit: node tests/fpga-stock.mjs <mem | video | contend | int | keys | ay>.
// Each part runs scenarios through the JS trace writer (cached under out/fpga/machine/js-cache/), the machine bench (Verilator, the whole HDL machine) and
// the compare (rows and records, and the RAM at the end) or frames.mjs (pictures). Exit 77 when the HDL tools are missing.
"use strict";
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { toolsOk } from '../fpga/sim/t80/lib.mjs';
import { buildMachineBench, MACHINE_BENCH, MACHINE_OUT } from '../fpga/sim/machine/build.mjs';
import { buildAyBench } from '../fpga/sim/ay/build.mjs';
import * as AYM from '../fpga/sim/ay/measure.mjs';
import { traceCached } from '../fpga/sim/trace/js-trace.mjs';
import { compare, exitCodeOf } from '../fpga/sim/trace/compare.mjs';
import * as F from '../fpga/sim/trace/format.mjs';
import { pagingProblems, PAGING, intoffProgram, INTOFF_CASES, INTOFF_FRAME_T, INTOFF_BIT6_T, KEYS_B, KEYS_C, AY_VALUES } from '../fpga/sim/trace/scenarios.mjs';

const ROOT = new URL('../', import.meta.url).pathname;
const RUN = MACHINE_OUT + 'run/';
let failed = 0;
const fail = (m) => { failed++; console.log('FAIL: ' + m); };
const part = process.argv[2];
if (!['mem', 'video', 'contend', 'int', 'keys', 'ay'].includes(part)) { console.error('usage: node tests/fpga-stock.mjs <mem|video|contend|int|keys|ay>'); process.exit(2); }
if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
mkdirSync(RUN, { recursive: true });
const t0 = Date.now();
const built = await buildMachineBench({ log: (m) => console.log(m) });
console.log('machine bench ' + (built.built ? 'built' : 'up to date') + ' in ' + Math.round((Date.now() - t0) / 1000) + ' s (not counted below)');
const t1 = Date.now();
const rate = [];

// the JS trace (stops after, cached), the bench, the compare; returns { js, hdl, result, bench }
function go(tag, scenario, frames, benchArgs, { jsOpts = {} } = {}) {
  const js = traceCached(scenario, frames, { stops: 'after', ...jsOpts });
  const hdl = RUN + tag;
  const b = spawnSync(MACHINE_BENCH, [js.prefix, hdl, ...benchArgs], { cwd: ROOT, encoding: 'utf8' });
  if (b.status !== 0) { fail(tag + ': the bench exited ' + b.status + ': ' + b.stdout + b.stderr); return { js: js.prefix, hdl, result: null, bench: b }; }
  const rps = +(b.stdout.match(/(\d+) rows a second/) ?? [, 0])[1];
  rate.push(rps);
  let result = null;
  try { result = compare(js.prefix, hdl); } catch (e) { fail(tag + ': the compare could not run: ' + e.message); }
  return { js: js.prefix, hdl, result, bench: b, rps };
}
const countsOf = (r) => r.text.split('\n').find((l) => l.startsWith('MATCH')) ?? r.text.split('\n')[0];
const expectMatch = (tag, r) => {
  if (!r.result) return false;
  if (exitCodeOf(r.result) !== 0) { fail(tag + ': the compare did not match:\n' + r.result.text.split('\n').slice(0, 40).join('\n')); return false; }
  console.log(tag + ': ' + countsOf(r.result).slice(0, 190) + '  [' + r.rps + ' rows a second]');
  return true;
};
// the first JS row for which test(row index, flags, o) holds
const jsRows = (prefix) => { const d = readFileSync(prefix + '.rows'); return { d, n: (d.length - F.HEADER_BYTES) / 8, at: (k) => F.unpackRow(d, F.HEADER_BYTES + k * 8) }; };

// ---------------------------------------------------------------- part 1: the memory map and paging, the data bus
if (part === 'mem') {      // (a later unit does not repeat these: run.mjs runs every unit whose files changed, and a unit over 30 s is split: brief part 1 test 6)
  const replay = ['--replay', 'stop,int', '--hdl-ports', 'F4,FF,odd'];
  // 1. boot, 5 frames: the compare exits 0 (RAM at the end equal as part of it); the known counts are printed
  let r = go('boot5', 'boot', 5, replay);
  if (expectMatch('boot 5 frames', r)) {
    // the RAM check bites: a copy of the HDL files with one byte of the final RAM flipped is found, kind ram, exit 1; the same copy without its .ramend cannot be compared (exit 2)
    const copy = RUN + 'boot5-ramplant';
    for (const ext of ['rows', 'ins', 'ramend']) copyFileSync(r.hdl + '.' + ext, copy + '.' + ext);
    const d = readFileSync(copy + '.ramend'); d[F.HEADER_BYTES + 0x5123] ^= 1; writeFileSync(copy + '.ramend', d);
    const q = compare(r.js, copy);
    if (exitCodeOf(q) !== 1 || q.kind !== 'ram') fail('planted RAM byte: expected exit 1, kind ram; got ' + q.result + ' ' + q.kind);
    else console.log('planted RAM byte (final RAM, address ' + (0x4000 + 0x5123).toString(16) + '): found, exit 1, kind ram');
    rmSync(copy + '.ramend');
    let threw = false; try { compare(r.js, copy); } catch (e) { threw = /ramend/.test(e.message); }
    if (!threw) fail('a missing HDL .ramend must make the compare fail (exit 2)'); else console.log('missing HDL .ramend: the compare refuses (exit 2)');
  }
  // 2. int-mix, 20 frames: K1, K2, K5 seen, K5 = the acknowledges
  r = go('im20', 'int-mix', 20, replay);
  if (expectMatch('int-mix 20 frames', r)) {
    const k = r.result.knownCounts, ins = readFileSync(r.js + '.ins'); let acks = 0;
    for (let o = F.HEADER_BYTES; o < ins.length; o += F.REC_BYTES) if (ins[o + 4] === 1) acks++;
    if (!(k.K1 > 0 && k.K2 > 0 && k.K5 > 0) || k.K5 !== acks) fail('int-mix: K1 ' + k.K1 + ', K2 ' + k.K2 + ', K5 ' + k.K5 + ' with ' + acks + ' acknowledges (want K1, K2 > 0 and K5 = the acknowledges)');
  }
  // 3. paging, 3 frames: equal, and the JS results are what the scenario expects (EXROM F3 18 46 FF through every chunk, $FF from the DOCK)
  r = go('paging3', 'paging', 3, replay);
  if (expectMatch('paging 3 frames', r)) {
    const ramend = readFileSync(r.js + '.ramend').subarray(F.HEADER_BYTES), ram = new Uint8Array(65536); ram.set(ramend, 0x4000);
    const bad = pagingProblems(ram);
    if (bad.length) fail('paging: the JS results are not what the scenario expects:\n  ' + bad.slice(0, 6).join('\n  '));
    else console.log('paging: ' + PAGING.tests + ' tests (8 chunks x EXROM and DOCK): the JS results show F3 18 46 FF through every chunk paged to the EXROM, FF from the DOCK, no write through a page');
    // 5. planted: the first EXROM read (chunk 0 paged to the EXROM; ext address 4000) comes back with bit 0 flipped: found at that read's row 3, kind din
    const J = jsRows(r.js); let at = -1;
    for (let k = 0; k < J.n && at < 0; k++) { const w = J.at(k); if (w.cycle === F.C_READ && w.pos === 2 && w.addr === 0x0000 && (w.flags & F.RD)) at = k + 1; }
    if (at < 0) fail('planted: no read of address 0 in paging');
    else {
      const p = go('paging-plant', 'paging', 3, [...replay, '--plant-mem', (0x4000 | (J.at(at - 1).addr & 0x1FFF)).toString(16)]);
      if (!p.result || exitCodeOf(p.result) !== 1 || p.result.kind !== 'din' || p.result.row !== at || p.result.context.length !== 20 || !p.result.registers.js || !p.result.registers.hdl) fail('planted memory byte: expected exit 1, kind din at row ' + at + ' with 20 rows and both register sets; got ' + (p.result ? p.result.result + ' ' + p.result.kind + ' row ' + p.result.row : 'no result'));
      else console.log('planted memory byte (EXROM 4000, bit 0): found at row ' + p.result.row + ', kind ' + p.result.kind + ', 20 rows and both register sets');
    }
  }
  // 4. the outside memory's latency (F-30, the 1x simulation contract): 6 ticks and 1 tick
  expectMatch('boot 5 frames, --ext-latency 6', go('boot5-l6', 'boot', 5, [...replay, '--ext-latency', '6']));
  expectMatch('boot 5 frames, --ext-latency 1', go('boot5-l1', 'boot', 5, [...replay, '--ext-latency', '1']));
}

// ---------------------------------------------------------------- part 2: the display
const FRAMES_CLI = ROOT + 'fpga/sim/trace/frames.mjs';
function goFrames(tag, scenario, frames, extra = []) {
  const js = traceCached(scenario, frames, { stops: 'after', frames: true });
  const hdl = RUN + tag;
  const b = spawnSync(MACHINE_BENCH, [js.prefix, hdl, '--replay', 'stop,int', '--hdl-ports', 'F4,FF,odd', '--frames', ...extra], { cwd: ROOT, encoding: 'utf8' });
  if (b.status !== 0) { fail(tag + ': the bench exited ' + b.status + ': ' + b.stdout + b.stderr); return null; }
  rate.push(+(b.stdout.match(/(\d+) rows a second/) ?? [, 0])[1]);
  const f = spawnSync('node', [FRAMES_CLI, js.prefix, hdl], { cwd: ROOT, encoding: 'utf8' });
  return { js: js.prefix, hdl, code: f.status, text: f.stdout + f.stderr, rows: compare(js.prefix, hdl) };
}
if (part === 'video') {
  // 1. boot, 5 frames: pictures equal (and the rows)
  for (const [tag, sc, n, what] of [['v-boot5', 'boot', 5, 'boot 5 frames'], ['v-modes', 'modes', 18, 'modes 18 frames (8 modes, FLASH swapped at frames 16-17)'], ['v-raster', 'raster', 3, 'raster 3 frames (border, mode and display writes at every beam position)']]) {
    const r = goFrames(tag, sc, n);
    if (!r) continue;
    if (r.code !== 0) fail(what + ': pictures differ:\n' + r.text.split('\n').slice(0, 25).join('\n'));
    else if (exitCodeOf(r.rows) !== 0) fail(what + ': the rows differ:\n' + r.rows.text.split('\n').slice(0, 25).join('\n'));
    else console.log(what + ': ' + r.text.trim().split('\n')[0] + ', rows ' + r.rows.text.split('\n')[0].slice(0, 60));
  }
  // 4. a planted pixel (frame 1, x 100, y 50): found by frames.mjs, exit 1, with the position
  const p = goFrames('v-plant', 'modes', 18, ['--plant-pix', '1,100,50']);
  if (p && (p.code !== 1 || !/frame 1\b/.test(p.text) || !/100/.test(p.text) || !/50/.test(p.text))) fail('planted pixel: expected exit 1 naming frame 1, x 100, y 50; got ' + p.code + ': ' + p.text.split('\n').slice(0, 8).join(' | '));
  else if (p) console.log('planted pixel (frame 1, x 100, y 50): found, exit 1');
}

// ---------------------------------------------------------------- part 3: the contention and the clock stop
if (part === 'contend') {
  const hdlStops = ['--replay', 'int', '--hdl-ports', 'F4,FF,odd'];     // the stops come from the HDL; the INT rows are replayed (part 4 makes them in HDL)
  // 1. boot 5 frames and int-mix 20 frames: exit 0 with the stop flag compared on every row
  expectMatch('boot 5 frames, stops from the HDL', go('c-boot5', 'boot', 5, hdlStops));
  expectMatch('int-mix 20 frames, stops from the HDL', go('c-im20', 'int-mix', 20, hdlStops));
  // 1b. paging, 3 frames: EXROM or an empty DOCK at $4000-$7FFF is delayed like RAM (the delay is by address alone)
  expectMatch('paging 3 frames, stops from the HDL', go('c-paging', 'paging', 3, hdlStops));
  // 2. contend, 3 frames
  const c = go('c-contend', 'contend', 3, hdlStops);
  if (expectMatch('contend 3 frames, stops from the HDL', c)) {
    const J = jsRows(c.js), stopRuns = [];
    for (let k = 1; k < J.n; k++) {
      const r = J.at(k);
      if ((r.flags & F.STOP) && !(J.at(k - 1).flags & F.STOP)) { let e = k; while (e < J.n && (J.at(e).flags & F.STOP)) e++; stopRuns.push({ k: k - 1, len: e - k, p: J.at(k - 1) }); }
    }
    // the kinds of points, from the JS rows' cycle and pos (not from HDL pins: T80 shows IORQ already in R2, K2); len = the stop length = 6 - ((lt + 1) & 7)
    const kindOf = (p) => (p.cycle === F.C_FETCH ? 'fetch T1' : p.cycle === F.C_READ ? 'read T1' : p.cycle === F.C_WRITE ? 'write T1' : p.cycle === F.C_IDLE ? 'idle'
      : p.cycle === F.C_IN || p.cycle === F.C_OUT ? (p.pos === 1 ? 'port R1 (high byte delayed)' : 'port ULA wait') : 'other (' + F.CYCLE_NAMES[p.cycle] + ')');
    const table = {};
    for (const s of stopRuns) { const key = kindOf(s.p); (table[key] ??= Array(7).fill(0))[s.len]++; }
    const want = ['fetch T1', 'read T1', 'write T1', 'idle', 'port R1 (high byte delayed)', 'port ULA wait'];
    for (const key of want) {
      const t = table[key] ?? Array(7).fill(0);
      console.log('  ' + key.padEnd(28) + ' stops of 1..6 T: ' + t.slice(1).join(' '));
      for (let n = 1; n <= 6; n++) if (!t[n]) fail('contend: no "' + key + '" point with a stop of ' + n + ' T (phase (lt + 1) & 7 = ' + (6 - n) + ')');
    }
    for (const key of Object.keys(table)) if (!want.includes(key)) fail('contend: a stop after an unexpected row kind: ' + key);
    // 4. interrupts in the delayed area (H1): the 7 acknowledge rows have no stop, the pushes and the IM 2 vector read do
    let acks = 0, ackStops = 0, pushStops = 0, vecStops = 0, im1 = 0, im2 = 0;
    for (let k = 1; k < J.n; k++) {
      const r = J.at(k);
      if (r.cycle === F.C_ACK && J.at(k - 1).cycle !== F.C_ACK) { acks++; for (let q = k + 7; q < k + 30; q++) if (J.at(q).cycle === F.C_READ && J.at(q).addr === 0x40FF) { im2++; break; } else if (J.at(q).cycle === F.C_FETCH && J.at(q).addr === 0x0038) { im1++; break; } }
    }
    for (const s of stopRuns) {
      const prevAck = Array.from({ length: 24 }, (_, i) => J.at(Math.max(0, s.k - i)).cycle).includes(F.C_ACK) && !(s.p.cycle === F.C_FETCH);
      if (s.p.cycle === F.C_ACK) ackStops++;
      if (prevAck && s.p.cycle === F.C_WRITE && (s.p.addr === 0x61FF || s.p.addr === 0x61FE)) pushStops++;
      if (prevAck && s.p.cycle === F.C_READ && (s.p.addr === 0x40FF || s.p.addr === 0x4100)) vecStops++;
    }
    console.log('  interrupts: ' + acks + ' acknowledges (' + im2 + ' IM 2, ' + im1 + ' IM 1); stops on acknowledge rows ' + ackStops + ', on push rows ' + pushStops + ', on IM 2 vector reads ' + vecStops);
    if (acks !== 2 || im2 !== 1 || im1 !== 1) fail('contend: expected one IM 2 and one IM 1 acknowledge; found ' + im2 + ' IM 2 and ' + im1 + ' IM 1');
    if (ackStops !== 0) fail('contend: ' + ackStops + ' stops on acknowledge rows (there must be none)');
    if (pushStops < 1) fail('contend: no stop on an interrupt push row'); if (vecStops < 1) fail('contend: no stop on the IM 2 vector read');
    // 3. planted: drop the 10th stop row; found at that row, kind stop
    let seen = 0, R10 = -1;
    for (let k = 0; k < J.n && R10 < 0; k++) if (J.at(k).flags & F.STOP && ++seen === 10) R10 = k;
    const p = go('c-plant', 'contend', 3, [...hdlStops, '--plant-stop', String(R10)]);
    if (!p.result || exitCodeOf(p.result) !== 1 || p.result.kind !== 'stop' || p.result.row !== R10) fail('planted stop (row ' + R10 + '): expected exit 1, kind stop at that row; got ' + (p.result ? p.result.kind + ' row ' + p.result.row + ' exit ' + exitCodeOf(p.result) : 'no result'));
    else console.log('planted stop (the 10th stop row, ' + R10 + '): found at row ' + p.result.row + ', kind ' + p.result.kind);
    // --no-regs: the rows are the same bytes as the normal run's
    const n = go('c-noregs', 'contend', 3, [...hdlStops, '--no-regs']);
    if (!readFileSync(n.hdl + '.rows').subarray(F.HEADER_BYTES).equals(readFileSync(c.hdl + '.rows').subarray(F.HEADER_BYTES))) fail('--no-regs: the rows differ from the normal run');
    else console.log('--no-regs: the rows are the same bytes as the run with registers');
  }
}

// ---------------------------------------------------------------- part 4: the interrupt
if (part === 'int') {
  const hdlInt = ['--hdl-ports', 'F4,FF,odd'];     // stops and INT both from the HDL; the keyboard and the other ports' data come from the JS rows
  const headerOf = (prefix) => F.readTrace(prefix).rows.header;
  // 1. boot 5 frames, int-mix 20 frames: acknowledges 19 on both sides, K5 = 19
  expectMatch('boot 5 frames, interrupt from the HDL', go('i-boot5', 'boot', 5, hdlInt));
  const im = go('i-im20', 'int-mix', 20, hdlInt);
  if (expectMatch('int-mix 20 frames, interrupt from the HDL', im)) {
    const count = (p) => { const ins = readFileSync(p + '.ins'); let n = 0; for (let o = F.HEADER_BYTES; o < ins.length; o += F.REC_BYTES) if (ins[o + 4] === 1) n++; return n; };
    const aj = count(im.js), ah = count(im.hdl);
    if (aj !== 19 || ah !== 19 || im.result.knownCounts.K5 !== 19) fail('int-mix: acknowledges JS ' + aj + ', HDL ' + ah + ', K5 ' + im.result.knownCounts.K5 + ' (want 19, 19, 19)');
    else console.log('int-mix: 19 acknowledges on both sides, K5 = 19');
    // 4. planted: frame 3's request held off for its first T: found at that frame's first row, kind int
    const h = headerOf(im.js), row = (3 * h.frameTicks + h.firstFrameStart - h.startTick) / 8;
    const p = go('i-plant', 'int-mix', 6, [...hdlInt, '--plant-int', '3']);     // 6 frames are enough: the plant is in frame 3 and the compare stops there (the unit's time, F4 end review)
    if (!p.result || exitCodeOf(p.result) !== 1 || p.result.kind !== 'int' || p.result.row !== row) fail('planted interrupt (frame 3): expected exit 1, kind int at row ' + row + '; got ' + (p.result ? p.result.kind + ' row ' + p.result.row + ' exit ' + exitCodeOf(p.result) : 'no result'));
    else console.log('planted interrupt (frame 3 held off for its first T): found at row ' + p.result.row + ', kind ' + p.result.kind);
  }
  // 2. intoff, 12 frames: equal; and the JS rows show the scenario's cases (each EI at its T, taken or not as the window says, none in the frame that starts with the enable off)
  const io = go('i-intoff', 'intoff', 12, hdlInt);
  if (expectMatch('intoff 12 frames, interrupt from the HDL', io)) {
    const J = jsRows(io.js), h = headerOf(io.js), prog = intoffProgram();
    const vt = (k) => { const s = h.startTick + k * 8 - h.firstFrameStart; return [Math.floor(s / h.frameTicks), (s % h.frameTicks) / 8]; };
    const eiAt = (addr) => { for (let k = 0; k < J.n; k++) { const r = J.at(k); if (r.cycle === F.C_FETCH && r.pos === 1 && r.addr === addr) return k; } return -1; };
    const acks = []; for (let k = 1; k < J.n; k++) if (J.at(k).cycle === F.C_ACK && J.at(k - 1).cycle !== F.C_ACK) acks.push(vt(k));
    const ackIn = (frame) => acks.filter((a) => a[0] === frame).map((a) => a[1]);
    const eis = INTOFF_CASES.map((c, i) => eiAt(prog.labels['ei' + i]));
    const bad = [];
    let lastFrame = 1;
    INTOFF_CASES.forEach((c, i) => {
      const [fr, t] = eis[i] < 0 ? [-1, -1] : vt(eis[i]);
      if (t !== c.x || fr !== lastFrame + 1) bad.push('case ' + i + ': EI at frame ' + fr + ' T ' + t + ', planned frame ' + (lastFrame + 1) + ' T ' + c.x);
      else {
        const inWin = ackIn(fr).filter((x) => x >= t), wantHere = c.x + 8 <= 31;
        if (wantHere !== (inWin.length === 1) || (!wantHere && inWin.length)) bad.push('case ' + i + ' (T ' + c.x + '): ' + (inWin.length ? 'taken at T ' + inWin : 'not taken') + ', the window says ' + (wantHere ? 'taken' : 'not taken'));
      }
      lastFrame = fr;
    });
    const caseFrames = acks.length;
    // the enable case: the frame after the last HALT's has no acknowledge, the one after it has
    const lastCaseFrame = lastFrame, noAck = lastCaseFrame + 2, again = lastCaseFrame + 3;
    if (ackIn(lastCaseFrame + 1).length !== 1) bad.push('the HALT of the last case: want one acknowledge in frame ' + (lastCaseFrame + 1) + ', got ' + ackIn(lastCaseFrame + 1).length);
    if (ackIn(noAck).length) bad.push('frame ' + noAck + ' starts with $FF bit 6 set: it must have no acknowledge, got ' + ackIn(noAck));
    if (ackIn(again).length !== 1) bad.push('frame ' + again + ': want one acknowledge after the bit is cleared, got ' + ackIn(again).length);
    const clr = eiAt(prog.labels.clr); const [cf, ct] = clr < 0 ? [-1, -1] : vt(clr);
    if (cf !== noAck || ct !== INTOFF_BIT6_T) bad.push('the clear of bit 6 at frame ' + cf + ' T ' + ct + ', planned frame ' + noAck + ' T ' + INTOFF_BIT6_T);
    if (bad.length) fail('intoff: the JS rows are not the scenario planned:\n  ' + bad.join('\n  '));
    else console.log('intoff: EI at T ' + INTOFF_CASES.map((c) => c.x).join(', ') + ' as planned; acknowledges (frame, T) ' + acks.map((a) => a.join(':')).join(' ') + '; no request in the frame that starts with bit 6 set');
  }
  // 3. dd13, 1 frame: KNOWN STOP K3 at the row of the NOP after DD 13, as F3 (the known stops still work with the HDL's own interrupt)
  const dd = go('i-dd13', 'dd13', 1, hdlInt);
  { let want = -1; const J = jsRows(dd.js);
    for (let k = 0; k < J.n && want < 0; k++) { const w = J.at(k); if (w.addr === 0x8008 && w.cycle === F.C_FETCH && w.pos === 1) want = k; }
    if (!dd.result || exitCodeOf(dd.result) !== 3 || dd.result.row !== want || !/K3/.test(dd.result.text)) fail('dd13: expected exit 3, KNOWN STOP K3 at row ' + want + '; got ' + (dd.result ? exitCodeOf(dd.result) + ' row ' + dd.result.row : 'no result'));
    else console.log('dd13: KNOWN STOP K3 at row ' + want + ' (the NOP after DD 13)'); }
}

// ---------------------------------------------------------------- part 5: the keyboard and $FE
if (part === 'keys') {
  const all = ['--hdl-ports', 'F4,FF,odd,even'];    // everything from the HDL except $F6 (the AY, part 6): the keyboard, EAR and the border port
  // 1. keys, 10 frames: every keyboard read's din compared
  const k = go('k-keys', 'keys', 10, all);
  if (expectMatch('keys 10 frames, keyboard from the HDL', k)) {
    // the scenario's own coverage, from the JS side: key events press each of the 40 keys, several rows at once; reads with one and several address lines low, even ports other than $FE
    const inp = readFileSync(k.js + '.inputs').subarray(F.HEADER_BYTES), down = new Set(); let multi = 0, events = 0;
    for (let o = 0; o < inp.length; o += F.INPUT_BYTES) {
      if (inp[o + 4] !== 0) continue; events++;
      let rowsDown = 0; for (let r = 0; r < 8; r++) { const v = inp[o + 5 + r] & 0x1F; if (v !== 0x1F) rowsDown++; for (let c = 0; c < 5; c++) if (!(v & (1 << c))) down.add(r * 5 + c); }
      if (rowsDown >= 2) multi++;
    }
    if (down.size !== 40) fail('keys: the events press ' + down.size + ' of the 40 keys');
    if (multi < 2) fail('keys: only ' + multi + ' events press several rows at once');
    const J = jsRows(k.js), seen = new Set(), pressedRead = new Set(); let reads = 0;
    for (let q = 0; q < J.n; q++) { const r = J.at(q); if (r.cycle === F.C_IN && r.pos === 1) { reads++; seen.add(r.addr); const hi = r.addr >> 8, lowv = r.addr & 255; if (lowv === 0xFE) for (let row = 0; row < 8; row++) if (hi === (~(1 << row) & 255)) for (let c = 0; c < 5; c++) if (!(r.din & (1 << c))) pressedRead.add(row * 5 + c); } }
    const miss = []; for (const c of KEYS_C) for (const b of KEYS_B) if (!seen.has((b << 8) | c)) miss.push(((b << 8) | c).toString(16));
    if (miss.length) fail('keys: reads not made: ' + miss.slice(0, 8).join(' '));
    if (pressedRead.size !== 40) fail('keys: a read with one address line low saw ' + pressedRead.size + ' of the 40 keys down');
    console.log('keys: ' + events + ' key events (' + multi + ' with several rows down) press all 40 keys; ' + reads + ' keyboard reads at ' + seen.size + ' ports, and ' + pressedRead.size + ' keys seen down by a one-row read');
    // 3. speaker and MIC: the bench's log of changes equals the even-port OUT rows of the JS trace (bits 4 and 3 of dout at the call's third row; the change shows from the next row)
    let spk = 0, mic = 0; const want = [];
    for (let q = 0; q < J.n; q++) {
      const r = J.at(q);
      if (r.cycle === F.C_OUT && r.pos === 3 && (r.flags & F.WR)) {
        const low = r.addr & 255; if ((low & 1) || low === 0xF4 || low === 0xF6) continue;
        const s = (r.dout >> 4) & 1, mm = (r.dout >> 3) & 1;
        if (s !== spk || mm !== mic) { want.push((q + 1) + ' ' + s + ' ' + mm); spk = s; mic = mm; }
      }
    }
    const got = readFileSync(k.hdl + '.audio', 'utf8').trim().split('\n').filter(Boolean);
    if (want.length < 8 || got.join('|') !== want.join('|')) fail('speaker and MIC: ' + got.length + ' changes in the HDL log, ' + want.length + ' from the JS OUT rows' + (got.join('|') === want.join('|') ? '' : '; first difference: HDL "' + (got.find((g, i) => g !== want[i]) ?? '(end)') + '", JS "' + (want.find((w, i) => w !== got[i]) ?? '(end)') + '"'));
    else console.log('speaker and MIC: ' + want.length + ' changes, each at the row after the write\'s third row, as the JS OUT rows');
  }
  // 2. boot, 5 frames: the ROM scans the keyboard every frame
  expectMatch('boot 5 frames, keyboard from the HDL', go('k-boot5', 'boot', 5, all));
}

// ---------------------------------------------------------------- part 6: the AY port pair with JT49
if (part === 'ay') {
  const all = ['--hdl-ports', 'all'];               // every port from the HDL, including $F6
  const a = go('a-ay', 'ay', 3, all);
  if (expectMatch('ay 3 frames, every port from the HDL', a)) {
    // the scenario's coverage, from the JS rows: each value written to each register, reads of every register, register 14 at the four A8/A9 combinations with both sticks changing, deselected selects, a $F5 read
    const J = jsRows(a.js); const seenW = new Set(), seenR = new Set(), seen14 = new Set(); let sel = 0, f5reads = 0, deselW = 0, deselR = 0; const vals14 = new Set();
    for (let q = 0; q < J.n; q++) {
      const r = J.at(q); if (r.pos !== 1 && !(r.cycle === F.C_OUT && r.pos === 3)) continue;
      const low = r.addr & 255;
      if (r.cycle === F.C_OUT && r.pos === 3 && (r.flags & F.WR)) { if (low === 0xF5) sel = r.dout; else if (low === 0xF6) { if (sel < 16) seenW.add(sel * 256 + r.dout); else deselW++; } }
      if (r.cycle === F.C_IN && r.pos === 1) { if (low === 0xF5) f5reads++; if (low === 0xF6) { if (sel >= 16) { deselR++; if (r.din !== 0xFF) fail('ay: a deselected register read ' + r.din.toString(16)); } else { seenR.add(sel); if (sel === 14) { seen14.add(r.addr >> 8 & 3); vals14.add(r.din); } } } }
    }
    let missW = 0; for (let s = 0; s < 16; s++) for (const v of AY_VALUES) if (!seenW.has(s * 256 + v)) missW++;
    if (missW) fail('ay: ' + missW + ' register/value writes not made'); if (seenR.size !== 16) fail('ay: reads of ' + seenR.size + ' of 16 registers');
    if (seen14.size < 4) fail('ay: register 14 read at ' + seen14.size + ' of the 4 A8/A9 combinations'); if (!f5reads || !deselW || !deselR) fail('ay: no $F5 read or no deselected select');
    for (const v of [0xEF, 0xF7, 0x5A, 0xC3]) if (![...vals14].some((x) => x === v || (x & v) === x)) fail('ay: the stick value ' + v.toString(16) + ' was never seen on register 14');
    console.log('ay: ' + seenW.size + ' register/value writes, all 16 registers read back, register 14 at 4 A8/A9 combinations (' + vals14.size + ' distinct values with the sticks changing), ' + deselW + ' writes and ' + deselR + ' reads of a deselected chip, ' + f5reads + ' reads of $F5');
  }
  // 2. boot 5 frames: every port from the HDL
  expectMatch('boot 5 frames, every port from the HDL', go('a-boot5', 'boot', 5, all));
  // 3. ts_ay alone (ay_bench, JT49) against the datasheet's arithmetic and ay.js with the same writes; a sample is one ay.js tick = 8 AY clocks
  await buildAyBench({ log: (m) => console.log(m) });
  for (const t of [1, 2, 0x123, 0xFFF, 0].map(AYM.tone)) {
    if (t.hdl !== t.arithmetic || t.js !== t.arithmetic) fail('tone period ' + t.tp + ': JT49 ' + t.hdl + ' ticks, ay.js ' + t.js + ', datasheet ' + t.arithmetic + ' (16 x TP AY clocks = 2 x TP ticks, 0 counted as 1)');
  }
  console.log('tone periods 1, 2, $123, $FFF and 0: JT49 = ay.js = 16 x TP AY clocks (0 counted as 1: MUTE_NULL_PERIOD 0)');
  for (const n of [1, 31].map(AYM.noise)) {
    if (n.found < 0 || n.agree !== n.total) fail('noise period ' + n.np + ': JT49\'s bits are not ay.js\'s sequence complemented (' + n.agree + ' of ' + n.total + ' agree, found at ' + n.found + ')');
    else console.log('noise period ' + n.np + ': JT49 gives ay.js\'s 17-bit sequence complemented (' + n.total + ' of ' + n.total + ' bits, offset ' + n.found + ' steps); the shift is every 16 x NP AY clocks as ay.js');
  }
  for (const ep of [1, 16]) {
    const s = AYM.stepInfo(ep);
    if (s.hdlPeriodTicks !== s.expectedPeriodTicks) fail('envelope EP ' + ep + ': JT49 period ' + s.hdlPeriodTicks + ' ticks, datasheet 256 x EP clocks = ' + s.expectedPeriodTicks);
    if (s.hdlSteps !== 16 || s.jsSteps !== 16 || s.hdlStepTicks !== 2 * ep || s.jsStepTicks !== 2 * ep) fail('envelope EP ' + ep + ': JT49 ' + s.hdlSteps + ' steps of ' + s.hdlStepTicks + ' ticks, ay.js ' + s.jsSteps + ' of ' + s.jsStepTicks + ' (want 16 of ' + 2 * ep + ' on both: 16 x EP AY clocks, F-40)');
    else console.log('envelope EP ' + ep + ': period ' + s.hdlPeriodTicks + ' ticks = 256 x EP AY clocks, 16 steps of ' + s.hdlStepTicks + ' ticks (2 x EP) on both JT49 (with the F-40 patch) and ay.js');
  }
  const bad = AYM.shapes().filter((s) => s.hdl !== s.js);
  if (bad.length) fail('envelope shapes whose direction pattern differs: ' + bad.map((s) => s.shape + ' JT49 "' + s.hdl + '" ay.js "' + s.js + '"').join('; '));
  else console.log('envelope: all 16 shapes have the same pattern of rises, falls and holds in JT49 and ay.js');
  // F-40: sample for sample, ay.js's level through JT49's table (COMP 0), EP 4, two periods from the second step on, at one fixed lag per shape
  const ex = Array.from({ length: 16 }, (_, s) => AYM.exact(s, 4));
  const noMatch = ex.filter((x) => x.lag === null);
  if (noMatch.length) fail('envelope, sample for sample at EP 4: shapes ' + noMatch.map((x) => x.shape).join(', ') + ' differ from ay.js at every lag of 0-7 ticks');
  else console.log('envelope, EP 4, all 16 shapes: JT49 equals ay.js sample for sample over two periods from the second step (lag in ticks per shape: ' + ex.map((x) => x.lag).join(' ') + ')');
  // planted: a bench built without the patch must fail both checks (else they prove nothing)
  await buildAyBench({ log: (m) => console.log(m), patched: false });
  const plantSteps = [1, 16].map((ep) => AYM.stepInfo(ep, false)), plantExact = Array.from({ length: 16 }, (_, s) => AYM.exact(s, 4, false));
  const stepsCaught = plantSteps.every((s) => s.hdlSteps === 32), exactCaught = plantExact.every((x) => x.lag === null);
  if (!stepsCaught || !exactCaught) fail('planted: the bench without the patch was not caught (steps ' + plantSteps.map((s) => s.hdlSteps) + ', shapes matching ' + plantExact.filter((x) => x.lag !== null).length + ')');
  else console.log('planted: the bench built without the patch fails both checks (' + plantSteps[0].hdlSteps + ' steps, 0 of 16 shapes equal)');
  const vol = AYM.volumes();
  console.log('volume curves (not compared, U against a real chip) JT49 ' + vol.hdl.map((x) => x.toFixed(3)).join(' ') + '\n  ay.js ' + vol.js.map((x) => x.toFixed(3)).join(' '));
}

const secs = (Date.now() - t1) / 1000;
console.log('rows a second (bench): ' + (rate.length ? Math.round(rate.reduce((a, b) => a + b, 0) / rate.length) : 0) + ' mean over ' + rate.length + ' runs; the unit ran ' + secs.toFixed(1) + ' s after the build' + (secs > 30 ? '  (OVER 30 s)' : ''));
if (failed) { console.log(failed + ' failed'); process.exit(1); }
console.log('ok');
