// Ours (connected stage C1, fpga/SCLD2_CONNECT_BRIEF.md 7), MIT. The display and the palette registers of the connected SCLD 2 on the bench (Verilator, fpga/sim/scld2c/c1_top.v) against core/scld2.js.
//   node tests/fpga-scld2c.mjs disp     the display: a video memory image and a palette, modes 1-4 (the testPicture chart or bars, random pictures, the reset palette; memory models A and B), every pixel of the
//                                       picture's 512 x 192 window against the simulator's paintLine, every other pixel the stock colour; modes 0, 5 and 6 all stock; 0 late lines
//   node tests/fpga-scld2c.mjs regs     $40 $42 $43 $44 $48 $49 $65 $66 $67 and the others (read 0): the reset palette entry by entry, a random mix of writes and reads against the simulator, the loader's wait, the frame count and the line
//   node tests/fpga-scld2c.mjs plant    planted faults NIBBLE, PALSTEP, LATE (brief 7.1), each found at its expected item; the clean build passes the same sequences
// Exit 77 when Verilator is missing.
"use strict";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createScld2, testPicture, VID } from '../core/scld2.js';
import { PALETTE } from '../core/scld.js';
import { buildBoardBench } from '../fpga/sim/board/build.mjs';
import { have } from '../fpga/tools.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), OUT = ROOT + 'out/fpga/scld2c/';
const part = process.argv[2];
if (!['disp', 'regs', 'plant'].includes(part)) { console.error('usage: node tests/fpga-scld2c.mjs <disp|regs|plant>'); process.exit(2); }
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
console.log(part + ' ' + Math.round((Date.now() - t0) / 1000) + ' s ' + (failed ? 'FAILED: ' + failed : 'ok'));
process.exit(failed ? 1 : 0);
