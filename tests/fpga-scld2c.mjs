// Ours (connected stage C1, fpga/SCLD2_CONNECT_BRIEF.md 7), MIT. The display and the palette registers of the connected SCLD 2 on the bench (Verilator, fpga/sim/scld2c/c1_top.v) against core/scld2.js.
//   node tests/fpga-scld2c.mjs disp     the display: a video memory image and a palette, modes 1-4 (the testPicture chart or bars, random pictures, the reset palette; memory models A and B), every pixel of the
//                                       picture's 512 x 192 window against the simulator's paintLine, every other pixel the stock colour; modes 0, 5 and 6 all stock; 0 late lines
//   node tests/fpga-scld2c.mjs regs     $40 $42 $43 $44 $48 $49 $65 $66 $67 and the others (read 0): the reset palette entry by entry, a random mix of writes and reads against the simulator, the loader's wait, the frame count and the line
//   node tests/fpga-scld2c.mjs plant    planted faults NIBBLE, PALSTEP, LATE (brief 7.1), each found at its expected item; the clean build passes the same sequences
//   node tests/fpga-scld2c.mjs join    (C2) scld2_conn on the bench (fpga/sim/scld2c/c2_bench.cpp): the scripted program (mode 4, palette, boxes, 64 letters, $81, $80, a copy, mode 1, mode 0) against core/scld2.js with the
//                                       memory models A and B: video memory, records, windows, answers and the displayed frames equal, 0 late lines; the engine's time against the pace per kind (SC4)
//   node tests/fpga-scld2c.mjs jplant   planted faults RECCLR, SLOTPRI, WAIT (brief 7.1), each found; the clean build passes the same script
// Exit 77 when Verilator is missing.
"use strict";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createScld2, testPicture, VID } from '../core/scld2.js';
import { PALETTE } from '../core/scld.js';
import { buildBoardBench } from '../fpga/sim/board/build.mjs';
import { have } from '../fpga/tools.mjs';
import { builder, REG, QCODE, prng as prng2 } from '../fpga/sim/scld2/engine-seq.mjs';
import { runRef, stateHashes } from '../fpga/sim/scld2/engine-ref.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), OUT = ROOT + 'out/fpga/scld2c/';
const part = process.argv[2];
if (!['disp', 'regs', 'plant', 'join', 'jplant'].includes(part)) { console.error('usage: node tests/fpga-scld2c.mjs <disp|regs|plant|join|jplant>'); process.exit(2); }
if (!have('verilator')) { console.log('NOT RUN: Verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
let failed = 0; const fail = (m) => { failed++; console.log('FAIL: ' + m); };
const t0 = Date.now();
const runExe = (exe, args) => new Promise((res) => { const c = spawn(exe, args, { cwd: ROOT }); let out = ''; c.stdout.on('data', (d) => (out += d)); c.stderr.on('data', (d) => (out += d)); c.on('close', (code) => res({ code, out })); });
const RTL = ['fpga/sim/scld2c/c1_top.v', 'fpga/rtl/scld2/scld2_regs.v', 'fpga/rtl/scld2/scld2_pal.v', 'fpga/rtl/scld2/scld2_disp.v'];
const bench = (plant) => buildBoardBench({ name: 'scld2c-c1' + (plant ? '-' + plant : ''), top: 'c1_top', files: RTL, cpp: 'fpga/sim/scld2c/c1_bench.cpp', defines: plant ? ['PLANT_' + plant] : [], prefix: 'Vtop' });
const prng = (seed) => { let s = (seed * 2654435761 + 1) >>> 0 || 1; const next = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s; }; return { next, int: (n) => next() % n }; };

// ---- the simulator side
function jsDevice() {
  const bus = { frameStart: 0, ticks: 0, stalledTo: 0, stall(until) { bus.ticks = until; } };
  const stub = { ram: new Uint8Array(0x10000), bus, flashing: false, runTo() {}, follower: null };
  const c = createScld2(stub); return { c, stub };
}
const stockRgb = (n) => PALETTE[n];
const stockAt = (line, col) => (7 * line + 3 * col + (line >> 3)) & 15;      // c1_bench.cpp's stream
// the expected window (640 x 240 x 3) for a mode and the video memory and palette operations
function expectedFrame(mode, mem, palOps) {
  const { c, stub } = jsDevice();
  if (mode >= 1 && mode <= 4) c.write(VID.mode, mode);
  c.ram.set(mem);
  for (const [r, v] of palOps) c.write(r, v);
  const px = new Uint32Array(640 * 240);
  const exp = new Uint8Array(640 * 240 * 3);
  if (mode >= 1 && mode <= 4) for (let sy = 0; sy < 192; sy++) stub.picture(px, sy + 24, sy, 64, 576);
  for (let r = 0; r < 240; r++) for (let col = 0; col < 640; col++) {
    const o = (r * 640 + col) * 3;
    if (mode >= 1 && mode <= 4 && r >= 24 && r < 216 && col >= 64 && col < 576) { const v = px[r * 640 + col]; exp[o] = v & 255; exp[o + 1] = (v >> 8) & 255; exp[o + 2] = (v >> 16) & 255; }
    else { const s = stockRgb(stockAt(16 + r, 64 + col)); exp[o] = s[0]; exp[o + 1] = s[1]; exp[o + 2] = s[2]; }
  }
  return exp;
}
const palScript = (palOps) => palOps.map(([r, v]) => 'W ' + r.toString(16) + ' ' + v).join('\n') + '\n';

// ---- the cases
function cases() {
  const out = [], r = prng(7);
  for (const m of [1, 2, 3, 4]) {
    const { c } = jsDevice(); testPicture(c, m);
    const ops = []; for (let n = 0; n < 256; n++) { const col = c.colour(n); ops.push([VID.entry, n], [VID.colour, col[0]], [VID.colour, col[1]], [VID.colour, col[2]]); }
    out.push({ name: 'chart mode ' + m, mode: m, mem: Uint8Array.from(c.ram), ops, model: 'A' });
    const mem = new Uint8Array(524288); for (let i = 0; i < mem.length; i += 4) { const v = r.next(); mem[i] = v; mem[i + 1] = v >>> 8; mem[i + 2] = v >>> 16; mem[i + 3] = v >>> 24; }
    const ops2 = []; for (let k = 0; k < 24; k++) { ops2.push([VID.entry, r.int(256)]); for (let p = 0; p < 3 + 3 * r.int(2); p++) ops2.push([VID.colour, r.int(256)]); }
    out.push({ name: 'random mode ' + m + ' (model B, 24 palette edits)', mode: m, mem, ops: ops2, model: 'B' });
    out.push({ name: 'reset palette mode ' + m, mode: m, mem, ops: [], model: 'A' });
  }
  const mem0 = new Uint8Array(524288); for (let i = 0; i < mem0.length; i++) mem0[i] = r.int(256);
  for (const m of [0, 5, 6]) out.push({ name: 'stock mode ' + m, mode: m, mem: mem0, ops: [], model: 'A' });
  return out;
}
function writeCase(cs, dir) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(dir + 'mem.bin', cs.mem); writeFileSync(dir + 'script.txt', palScript(cs.ops));
}
async function runCase(exe, cs, dir, extra = []) {
  writeCase(cs, dir);
  const r = await runExe(exe, ['--mem', dir + 'mem.bin', '--mode', String(cs.mode), '--script', dir + 'script.txt', '--model', cs.model, '--frames', '1', '--dump', dir + 'dump.bin', ...extra]);
  return r;
}
function compare(cs, dir, r) {
  const lines = r.out.split('\n'), problems = [];
  if (r.code !== 0 || !lines.includes('RESULT ok')) { problems.push('the bench exited ' + r.code + ': ' + lines.slice(-3).join(' | ')); return problems; }
  const late = +lines.find((l) => l.startsWith('LATE '))?.slice(5);
  if (late !== 0) problems.push('late lines ' + late);
  const got = readFileSync(dir + 'dump.bin'), exp = expectedFrame(cs.mode, cs.mem, cs.ops);
  let bad = 0, first = '';
  for (let i = 0; i < exp.length; i += 3) if (got[i] !== exp[i] || got[i + 1] !== exp[i + 1] || got[i + 2] !== exp[i + 2]) {
    if (bad++ === 0) { const p = i / 3; first = 'first at row ' + Math.floor(p / 640) + ' column ' + (p % 640) + ': got ' + [...got.slice(i, i + 3)] + ', expected ' + [...exp.slice(i, i + 3)]; }
  }
  if (bad) problems.push(bad + ' pixels differ; ' + first);
  return problems;
}

if (part === 'disp') {
  const b = await bench(); console.log('bench ' + (b.built ? 'built' : 'up to date'));
  const cs = cases(); let n = 0;
  const res = await Promise.all(cs.map((c, i) => runCase(b.exe, c, OUT + 'disp' + i + '/')));
  cs.forEach((c, i) => { const p = compare(c, OUT + 'disp' + i + '/', res[i]); if (p.length) fail(c.name + ': ' + p.join('; ')); else { n++; console.log(c.name + ': 512 x 192 picture window and the stock pixels equal, 0 late lines'); } });
  console.log(n + ' of ' + cs.length + ' cases equal to core/scld2.js');
}

// ---- the registers
function regsCase() {
  const r = prng(11), { c } = jsDevice(), lines = [], expect = [];       // expect[k]: the value the k-th read must return (null: checked apart)
  const W = (reg, v) => { lines.push('W ' + reg.toString(16) + ' ' + v); c.write(reg, v); };
  const R = (reg, exp) => { lines.push('R ' + reg.toString(16)); expect.push({ reg, exp }); };
  // the reset palette, entry by entry (the first read waits for the loader)
  R(0x42, 0);                                                          // the first access is held by the loader
  for (let n = 0; n < 256; n++) { W(0x42, n); for (let p = 0; p < 3; p++) R(0x43, c.read(0x43)); }
  // a random mix
  const regs = [0x40, 0x42, 0x43, 0x43, 0x43, 0x44, 0x48, 0x49, 0x7F, 0x6E, 0x4B];
  for (let k = 0; k < 900; k++) {
    const reg = regs[r.int(regs.length)], wr = r.int(2) === 0;
    if (reg === 0x7F || reg === 0x6E || reg === 0x4B) { if (wr) lines.push('W ' + reg.toString(16) + ' ' + r.int(256)); else R(reg, 0); continue; }
    if (wr) { const v = reg === 0x48 ? r.int(70) : r.int(256); if (reg === 0x40 || reg === 0x44 || reg === 0x49) lines.push('W ' + reg.toString(16) + ' ' + v); else W(reg, v); }
    else R(reg, reg === 0x43 ? c.read(0x43) : c.read(reg));
  }
  return { lines, expect };
}
if (part === 'regs') {
  const b = await bench(); console.log('bench ' + (b.built ? 'built' : 'up to date'));
  const rc = regsCase(), dir = OUT + 'regs/'; mkdirSync(dir, { recursive: true });
  // timed reads of the frame count and the line: mid-line clocks of frames 0, 1 and one in lines 256-261
  const per = 896 * 262 * 2, at = [2 * (896 * 100 + 300), per + 2 * (896 * 7 + 40), per + 2 * (896 * 258 + 50)], timed = [];
  for (const a of at) timed.push('@' + a + ' R 65', '@' + (a + 8) + ' R 66', '@' + (a + 200) + ' R 67', '@' + (a + 250) + ' R 66');
  writeFileSync(dir + 'script.txt', rc.lines.join('\n') + '\n' + timed.join('\n') + '\n'); writeFileSync(dir + 'mem.bin', new Uint8Array(524288));
  const r = await runExe(b.exe, ['--mem', dir + 'mem.bin', '--mode', '0', '--script', dir + 'script.txt', '--frames', '2', '--dump', dir + 'dump.bin']);
  const out = r.out.split('\n'), reads = out.filter((l) => l.startsWith('READ ')).map((l) => l.split(' ').slice(1).map(Number));
  if (r.code !== 0 || !out.includes('RESULT ok')) fail('the bench exited ' + r.code + ': ' + out.slice(-3).join(' | '));
  else {
    // the reads are in the RTL's hex register field: parse again with hex
    const rd = out.filter((l) => l.startsWith('READ ')).map((l) => { const f = l.split(' '); return { reg: parseInt(f[1], 16), val: +f[2], hold: +f[3], line: +f[4], frame: +f[5] }; });
    const nScript = rc.expect.length;
    if (rd.length !== nScript + timed.length / 1) { if (rd.length !== nScript + at.length * 4) fail('read count ' + rd.length + ', expected ' + (nScript + at.length * 4)); }
    let bad = 0;
    rc.expect.forEach((e, i) => { const g = rd[i]; if (!g || g.reg !== e.reg || g.val !== e.exp) { if (bad++ < 5) fail('read ' + i + ' of $' + e.reg.toString(16) + ': got ' + g?.val + ', expected ' + e.exp); } });
    if (!bad) console.log(nScript + ' reads of $40 $42 $43 $44 $48 $49 and the unanswered registers equal to the simulator (the reset palette included)');
    if (!(rd[0].hold > 0 && rd[0].hold < 300)) fail('the first $42 read was not held by the loader (hold ' + rd[0].hold + ')'); else console.log('the first palette access waited ' + rd[0].hold + ' clocks for the loader');
    const t = rd.slice(nScript);
    for (let i = 0; i < at.length; i++) {
      const [f, l1, h, l2] = t.slice(4 * i, 4 * i + 4), fr = Math.floor(at[i] / 2 / (896 * 262)) + 1, ln = f.line;
      if (f.val !== fr) fail('$65 read ' + f.val + ' in frame ' + (fr - 1) + ', expected ' + fr);
      if (l1.val !== (l1.line & 255)) fail('$66 read ' + l1.val + ' at line ' + l1.line);
      if (h.val !== ((l1.line >> 8) & 1)) fail('$67 read ' + h.val + ' after $66 at line ' + l1.line + ' (it must hold bit 8 of that line)');
      if (l2.val !== (l2.line & 255)) fail('$66 read ' + l2.val + ' at line ' + l2.line);
    }
    if (!failed) console.log('$65 counts the frames, $66 is the line at the access and $67 holds its bit 8 (lines 100, 7 and 258 checked)');
    const wb = +out.find((l) => l.startsWith('WBASE '))?.slice(6);
    console.log('$48 ends at ' + wb);
  }
}

// ---- the planted faults
if (part === 'plant') {
  const clean = await bench(), all = cases(), pick = (n) => all.filter((c) => n.includes(c.name));
  // the display plants run one 16-colour case, the palette plant a 256-colour case with palette writes
  const checks = {
    NIBBLE: { cases: ['random mode 1 (model B, 24 palette edits)', 'random mode 3 (model B, 24 palette edits)'], find: (p) => p.some((x) => x.includes('pixels differ')) },
    LATE: { cases: ['chart mode 4'], find: (p) => p.some((x) => x.includes('late lines')) },
    PALSTEP: { cases: ['chart mode 2'], find: (p) => p.some((x) => x.includes('pixels differ')) },
  };
  const lockHolder = spawn('flock', ['-w', '7200', '/home/charlie.day/Projects/2068-Hardware-IDE/out/.plant.lock', 'sh', '-c', 'echo got; cat']);
  await new Promise((res) => lockHolder.stdout.once('data', res));
  try {
    for (const [plant, spec] of Object.entries(checks)) {
      const cb = await bench(plant), cl = pick(spec.cases);
      for (const cs of cl) {
        const dir = OUT + 'plant-' + plant + '/' + cs.name.replace(/\W+/g, '_') + '/';
        const [rp, rc] = await Promise.all([runCase(cb.exe, cs, dir), runCase(clean.exe, cs, dir + 'clean/')]);
        const p = compare(cs, dir, rp), pc = compare(cs, dir + 'clean/', rc);
        if (pc.length) fail('the clean build fails ' + cs.name + ': ' + pc.join('; '));
        if (spec.find(p)) console.log('planted ' + plant + ': found at ' + cs.name + ' (' + p[0] + ')'); else fail('planted ' + plant + ' not found at ' + cs.name + ' (' + (p.join('; ') || 'no difference') + ')');
      }
    }
  } finally { lockHolder.stdin.end(); lockHolder.kill(); }
}

// ================= part C2: the join =================
const RTL2 = ['fpga/sim/scld2c/c2_top.v', 'fpga/rtl/scld2/scld2_conn.v', 'fpga/rtl/scld2/scld2_e2_top.v', 'fpga/rtl/scld2/scld2_front.v', 'fpga/rtl/scld2/scld2_pace.v', ...['', '_seq', '_rom', '_alu', '_mem', '_data', '_word'].map((x) => `fpga/rtl/scld2/scld2_mc${x}.v`),
  'fpga/rtl/scld2/scld2_regs.v', 'fpga/rtl/scld2/scld2_pal.v', 'fpga/rtl/scld2/scld2_rec.v', 'fpga/rtl/scld2/scld2_disp.v'];
const bench2 = (plant) => buildBoardBench({ name: 'scld2c-c2' + (plant ? '-' + plant : ''), top: 'c2_top', prefix: 'Vc2_top', files: RTL2, cpp: 'fpga/sim/scld2c/c2_bench.cpp', defines: plant ? ['PLANT_' + plant] : [] });
// the program of the brief: mode 4, palette, boxes, 64 letters, $81, $80, a copy, mode 1, mode 0; marks are the snapshot points
function c2Script() {
  const b = builder(), marks = [], lo = (v) => v & 255, hi = (v) => (v >> 8) & 255;
  const pats = (seed, n) => { const r = prng2(seed); return Array.from({ length: n }, () => Array.from({ length: 8 }, () => r.int(256))); };
  const mark = (n) => marks.push({ after: b.items.length, n });
  const letter = (col, row, pat, ink, paper, flags, gap = 60) => { b.params(16, [...pat, col & 255, row & 255, ink, paper, flags]); b.command(10, {}); b.R(REG.command, gap); };
  const ask = (c, x, y, n = 16) => { b.params(0, [lo(x), hi(x), lo(y), hi(y)]); b.command(QCODE[c], {}); b.W(REG.aindex, 0, 20); for (let i = 0; i < n; i++) b.R(REG.adata); b.R(REG.aindex); };
  const box = (x, y, w, h, p15 = 0) => { const p = new Uint8Array(16), w16 = (at, v) => { p[at] = lo(v); p[at + 1] = hi(v); }; w16(0, x); w16(2, y); w16(4, w); w16(6, h); p[15] = p15; b.params(0, Array.from(p)); b.command(4, {}); };
  const copy = (x, y, w, h, tx, ty) => { const p = new Uint8Array(16), w16 = (at, v) => { p[at] = lo(v); p[at + 1] = hi(v); }; w16(0, x); w16(2, y); w16(4, w); w16(6, h); w16(8, tx); w16(10, ty); b.params(0, Array.from(p)); b.command(5, {}); b.R(REG.command, 100); };
  const colour = (n, r, g, bl) => { b.W(0x42, n); b.W(0x43, r); b.W(0x43, g); b.W(0x43, bl); };
  b.setMode(4); b.winBytes(0, 6, [2, 7, 0]); b.selWin(0);
  colour(15, 255, 128, 0); colour(4, 10, 200, 30); colour(130, 1, 2, 3); colour(255, 255, 255, 255);
  b.W(0x42, 15); b.R(0x43); b.R(0x43); b.R(0x43); b.R(0x42);
  pats(11, 64).forEach((p, i) => letter(i, 3, p, 15, 4, 0, i === 63 ? 120 : 12));
  box(0, 16, 512, 32, 0); box(256, 16, 128, 32, 1);
  pats(12, 64).forEach((p, i) => letter(i, 3, p, 9, 5, 2, i === 63 ? 120 : 12));
  ask(13, 5, 5); ask(13, 63, 3); ask(12, 44, 40); ask(12, 511, 191);
  copy(0, 8, 200, 24, 100, 60); copy(300, 100, 100, 30, 10, 90);
  mark(1);
  colour(9, 200, 20, 90); colour(5, 0, 255, 255); b.W(0x42, 9); b.R(0x43);
  mark(2);
  b.setMode(1); b.selWin(0);
  pats(13, 32).forEach((p, i) => letter(i, 2, p, 5, 2, i & 2, 12));
  letter(3, 2, pats(14, 1)[0], 7, 1, 0x02); box(0, 8, 96, 40, 1); box(40, 20, 100, 30, 0);
  ask(13, 3, 2); ask(12, 9, 9);
  mark(3);
  b.setMode(0); b.selWin(0);
  box(8, 8, 40, 24, 1); letter(2, 5, pats(15, 1)[0], 3, 6, 0); ask(13, 2, 5);
  mark(4);
  return { items: b.items, cmds: b.cmds, windowsModel: b.m, view: { l: 0, t: 0 }, hand: 'c2 script', seed: 7, marks };
}
function expectedFrame2(items, upto, ram) {
  const { c, stub } = jsDevice();
  for (let i = 0; i < upto; i++) { const it = items[i]; if (it.reg !== 0x41 && it.reg !== 0x42 && it.reg !== 0x43) continue; if (it.op === 'W') c.write(it.reg, it.val); else c.read(it.reg); }
  c.ram.set(ram);
  const mode = c.mode, px = new Uint32Array(640 * 240), exp = new Uint8Array(640 * 240 * 3);
  if (mode >= 1 && mode <= 4) for (let sy = 0; sy < 192; sy++) stub.picture(px, sy + 24, sy, 64, 576);
  for (let r = 0; r < 240; r++) for (let col = 0; col < 640; col++) {
    const o = (r * 640 + col) * 3;
    if (mode >= 1 && mode <= 4 && r >= 24 && r < 216 && col >= 64 && col < 576) { const v = px[r * 640 + col]; exp[o] = v & 255; exp[o + 1] = (v >> 8) & 255; exp[o + 2] = (v >> 16) & 255; }
    else { const s = stockRgb(stockAt(16 + r, 64 + col)); exp[o] = s[0]; exp[o + 1] = s[1]; exp[o + 2] = s[2]; }
  }
  return exp;
}
function prepC2(dir) {
  const seq = c2Script(), res = runRef(seq), lines = [], frames = new Map();
  mkdirSync(dir, { recursive: true });
  let item = 0; const at = new Map(seq.marks.map((m) => [m.after, m]));
  const mk = (m) => { const r = runRef(seq, { stopAfter: m.after }); lines.push('S ' + m.n, 'K ' + stateHashes(r.device, r.ram).join(' ')); frames.set(m.n, expectedFrame2(seq.items, m.after, r.ram)); };
  for (const l of res.lines) { if (l[0] === 'A') { if (at.has(item)) mk(at.get(item)); item++; } lines.push(l); }
  if (at.has(item)) mk(at.get(item));
  writeFileSync(dir + 'seq.txt', lines.join('\n') + '\n'); writeFileSync(dir + 'mem.bin', res.mem0);
  return { seq, res, frames };
}
function checkC2(out, frames, dir) {
  const lines = out.out.split('\n'), problems = [];
  const f = lines.find((l) => l.startsWith('FAIL')); if (f) problems.push(f);
  if (!f && (out.code !== 0 || !lines.includes('RESULT fails=0'))) problems.push('the bench exited ' + out.code + ': ' + lines.slice(-3).join(' | '));
  if (!f) {
    for (const l of lines) { const m = l.match(/^SNAP (\d+) late=(\d+)/); if (!m) continue; const got = readFileSync(dir + '.' + m[1] + '.bin'), exp = frames.get(+m[1]); let bad = 0, first = '';
      for (let i = 0; i < exp.length; i += 3) if (got[i] !== exp[i] || got[i + 1] !== exp[i + 1] || got[i + 2] !== exp[i + 2]) { if (bad++ === 0) { const p = i / 3; first = 'first at row ' + Math.floor(p / 640) + ' column ' + (p % 640); } }
      if (bad) problems.push('snapshot ' + m[1] + ': ' + bad + ' displayed pixels differ; ' + first); }
    const late = +lines.find((l) => l.startsWith('LATE '))?.slice(5); if (late !== 0) problems.push('late lines ' + late);
  }
  return problems;
}
if (part === 'join' || part === 'jplant') {
  const r0 = await runExe(process.execPath, ['fpga/ucasm.mjs']); if (r0.code !== 0) { fail('the microassembler refused the program'); process.exit(1); }
  const clean = await bench2(); console.log('bench ' + (clean.built ? 'built' : 'up to date'));
  const base = OUT + 'join/', dir = ROOT + base; const { seq, res, frames } = prepC2(dir);
  console.log('script: ' + seq.items.length + ' accesses, ' + res.commands.length + ' commands, ' + frames.size + ' snapshots');
  if (part === 'join') {
    const runs = await Promise.all(['A', 'B'].map((model) => runExe(clean.exe, [dir + 'seq.txt', dir + 'mem.bin', '--model', model, '--seed', '5', '--cmds', '--dump', dir + 'dump-' + model])));
    ['A', 'B'].forEach((model, i) => {
      const p = checkC2(runs[i], frames, dir + 'dump-' + model);
      if (p.length) fail('model ' + model + ': ' + p.join('; ')); else console.log('model ' + model + ': ' + res.commands.length + ' commands, video memory, records, windows, answers and ' + frames.size + ' displayed frames equal to core/scld2.js, 0 late lines');
    });
    // SC4: the engine's time against the pace, by kind and mode (model A)
    const per = new Map();
    for (const l of runs[0].out.split('\n')) { const m = l.match(/^CMD (\d+) cmd=(\d+) mode=(\d+) P=(\d+) R=(\d+) tally=(\d+)/); if (!m || !+m[6]) continue; const k = 'cmd ' + m[2] + ' mode ' + m[3], e = per.get(k) ?? { n: 0, P: 0, R: 0, t: 0 }; e.n++; e.P += +m[4]; e.R += +m[5]; e.t += +m[6]; per.set(k, e); }
    console.log('SC4, the engine against the pace (model A; clocks): ' + [...per].sort().map(([k, e]) => `${k}: ${e.n} commands, R ${e.R} P ${e.P} (R/P ${(e.R / e.P).toFixed(2)}, ${(e.R / e.t).toFixed(1)} clocks a slot)`).join('; '));
  }
  if (part === 'jplant') {
    const lock = spawn('flock', ['-w', '7200', '/home/charlie.day/Projects/2068-Hardware-IDE/out/.plant.lock', 'sh', '-c', 'echo got; cat']);
    await new Promise((res2) => lock.stdout.once('data', res2));
    try {
      const cr = await runExe(clean.exe, [dir + 'seq.txt', dir + 'mem.bin', '--dump', dir + 'dump-clean']);
      const cp = checkC2(cr, frames, dir + 'dump-clean'); if (cp.length) fail('the clean build fails the script: ' + cp.join('; '));
      const want = { RECCLR: (p) => /FAIL (record|picture)/.test(p.join(' ')), WAIT: (p) => /FAIL wait/.test(p.join(' ')), SLOTPRI: (p) => p.some((x) => x.includes('late lines')) };
      for (const plant of ['RECCLR', 'WAIT', 'SLOTPRI']) {
        const pb = plant === 'SLOTPRI' ? clean : await bench2(plant), pd = dir + 'plant-' + plant;
        const r = await runExe(pb.exe, [dir + 'seq.txt', dir + 'mem.bin', ...(plant === 'SLOTPRI' ? ['--plant', 'SLOTPRI'] : []), '--dump', pd]);
        const p = checkC2(r, frames, pd);
        if (want[plant](p)) console.log('planted ' + plant + ': found (' + p[0] + ')'); else fail('planted ' + plant + ' not found (' + (p.join('; ') || 'no difference') + ')');
      }
    } finally { lock.stdin.end(); lock.kill(); }
  }
}
console.log(part + ' ' + Math.round((Date.now() - t0) / 1000) + ' s ' + (failed ? 'FAILED: ' + failed : 'ok'));
process.exit(failed ? 1 : 0);
