// SCLD 2 rest R5 (fpga/LEAPNEXT_WINDOWS_ANSWER.md), ours, MIT. The covered cells of windows 2-7 (fpga/rtl/scld2/scld2_cover.v) against core/scld2.js, and the board's zero answer to the refused questions $83, $84.
//   node tests/fpga-scld2r5.mjs map       scld2_cover alone: 500 window sets in modes 1-6, every cell, every row and runs both ways (the row and run queries, F-211) and any_cov against the lab (window 0 cleared, the cells it left alone); planted COVOLD, COVEDGE, COVMODE, COVROW, COVRUN
//   node tests/fpga-scld2r5.mjs engine    the engine bench (every command against the lab, windows open)
//                                         then the refused commands (9, 13, 15, $83-$85, $FF) in modes 1-6 and 0: refused, not busy, picture unchanged, $57 zeros for $84 and the old bytes for the rest; planted ELSE, OLDANS
//   node tests/fpga-scld2r5.mjs machine   the connected machine (board bench, SCLD2_SIM): programs that draw in window 0 and windows 2-7 in modes 1, 2, 4, 6, then ask $83, $84; planted COVEDGE, OLDANS
// A clean run of each unit passes and each planted fault is found. Exit 77 when a needed tool is missing.
"use strict";
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createScld2, VID } from '../core/scld2.js';
import { builder, QCODE, geom, generate, classCounts, REG, prng } from '../fpga/sim/scld2/engine-seq.mjs';
import { runRef, writeExpected, explain } from '../fpga/sim/scld2/engine-ref.mjs';
import { buildBoardBench } from '../fpga/sim/board/build.mjs';
import { have } from '../fpga/tools.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), OUT = ROOT + 'out/fpga/scld2r5/';
const part = process.argv[2];
if (!['map', 'engine', 'machine'].includes(part)) { console.error('usage: node tests/fpga-scld2r5.mjs <map|engine|machine>'); process.exit(2); }
if (!have('verilator')) { console.log('NOT RUN: Verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
let failed = 0; const fail = (m) => { failed++; console.log('FAIL: ' + m); };
const t0 = Date.now(); mkdirSync(OUT, { recursive: true });
const exec = (exe, args) => spawnSync(exe, args.map(String), { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
const line = (r, start) => r.stdout.split('\n').find((l) => l.startsWith(start));
// planted faults are built under the one plant lock
const locked = async (fn) => {
  const { spawn } = await import('node:child_process');
  const lock = spawn('flock', ['-w', '7200', '/home/charlie.day/Projects/2068-Hardware-IDE/out/.plant.lock', 'sh', '-c', 'echo got; cat']);
  await new Promise((res) => lock.stdout.once('data', res));
  try { await fn(); } finally { lock.stdin.end(); }
};

// ---- map ----
// The reference is the lab's own drawing: the windows are written through the registers, window 0 is cleared, and a cell the clear left alone is a covered one.
function mapInput() {
  const r = prng(0x5C05), bus = { frameStart: 0, ticks: 0, stalledTo: 0, stall(u) { bus.ticks = u; } };
  const stub = { ram: new Uint8Array(0x10000), bus, flashing: false, runTo() {}, follower: null };
  const c = createScld2(stub, { version: 3 }), out = [];
  let tick = 1000, mode = 0, covered = 0, clear = 0, empty = 0;
  const w = (reg, val) => { tick += 4000000; bus.ticks = tick; c.write(reg, val, tick); };
  const rec = (n, i, v) => { w(VID.window, n); w(VID.rindex, i); w(VID.rdata, v); out.push('W ' + (n * 16 + i) + ' ' + v); };
  for (let set = 0; set < 500; set++) {
    const next = set % 8 === 0 || !mode ? 1 + r.int(6) : mode;
    if (next !== mode) {
      mode = next; w(REG.mode, mode); out.push('M ' + mode);
      for (let n = 0; n < 8; n++) for (let i = 0; i < 4; i++) out.push('W ' + (n * 16 + i) + ' 0');          // as the front's sweep does (the open windows 0 and 1 are not looked at)
    }
    const g = geom(mode);
    const value = (i) => { const most = i & 1 ? g.rows : g.cols; return r.chance(0.06) ? r.int(256) : r.chance(0.15) ? 0 : i < 2 ? r.int(most + 3) : 1 + r.int(r.chance(0.8) ? 14 : most + 3); };
    if (r.chance(0.04)) for (let n = 2; n < 8; n++) rec(n, 2, 0);                                            // all closed
    else for (let k = 0, most = 1 + r.int(12); k < most; k++) {
      const n = 2 + r.int(6);
      if (r.chance(0.6)) for (let i = 0; i < 4; i++) rec(n, i, value(i)); else { const i = r.int(4); rec(n, i, value(i)); }
      if (r.chance(0.2)) rec(r.int(8), 4 + r.int(12), r.int(256));                                           // other bytes and windows change nothing
    }
    const bytes = g.lb;                                                                                      // one picture line in bytes
    c.ram.fill(0x11, 0, bytes * g.h);
    w(VID.window, 0); w(REG.command, 1);
    const per = bytes / g.cols;
    let any = 0;
    for (let row = 0; row < g.rows; row++) {
      let inRow = 0; const cells = [];
      for (let col = 0; col < g.cols; col++) {
        const cov = c.ram[row * 8 * bytes + col * per] === 0x11 ? 1 : 0;
        cells.push(cov); any |= cov; inRow |= cov; if (cov) covered++; else clear++;
        out.push('Q ' + (row * g.cols + col) + ' ' + cov);
      }
      out.push('R ' + (row * g.cols + (row * 7 + set) % g.cols) + ' ' + inRow);   // the row query (F-211), asked at any column of the row
      for (const [col, desc] of [[(row * 11 + set) % g.cols, 0], [(row * 5 + set * 3) % g.cols, 1], [row & 1 ? 0 : g.cols - 1, row >> 1 & 1]]) {   // the run query: the cells that answer as this one does
        let n = 0; for (let x = col + (desc ? -1 : 1); x >= 0 && x < g.cols && cells[x] === cells[col]; x += desc ? -1 : 1) n++;
        out.push('U ' + (row * g.cols + col) + ' ' + desc + ' ' + cells[col] + ' ' + n);
      }
    }
    if (!any) empty++;
    out.push('A ' + any);
  }
  if (covered < 1000 || clear < 1000 || empty < 5) throw new Error('the window sets are not varied enough: ' + [covered, clear, empty]);
  writeFileSync(OUT + 'map.txt', out.join('\n') + '\n');
  console.log('500 window sets: ' + covered + ' covered and ' + clear + ' clear cells, ' + empty + ' sets with nothing covered');
}
if (part === 'map') {
  mapInput();
  const bench = (plant = '') => buildBoardBench({ name: 'scld2r5-cover' + (plant ? '-' + plant : ''), top: 'scld2_cover', files: ['fpga/rtl/scld2/scld2_cover.v'], cpp: 'fpga/sim/scld2/cover_bench.cpp', defines: plant ? [plant] : [] });
  const c = exec((await bench()).exe, [OUT + 'map.txt']);
  if (c.status !== 0 || !c.stdout.includes('RESULT fails=0')) fail('map: ' + (line(c, 'FAIL') ?? 'the bench exited ' + c.status)); else console.log('map: ' + line(c, 'checks') + ', no difference');
  await locked(async () => {
    for (const plant of ['PLANT_COVOLD', 'PLANT_COVEDGE', 'PLANT_COVMODE', 'PLANT_COVROW', 'PLANT_COVRUN']) {
      const p = exec((await bench(plant)).exe, [OUT + 'map.txt']);
      if (p.status === 1 && line(p, 'FAIL')) console.log('planted ' + plant + ': found (' + line(p, 'FAIL') + ')'); else fail('planted ' + plant + ' was not found');
    }
  });
}

// ---- engine ----
if (part === 'engine') {
  const uc = exec(process.execPath, ['fpga/ucasm.mjs']); if (uc.status !== 0) { console.log(uc.stdout + uc.stderr); process.exit(1); }
  const files = ['fpga/sim/scld2/engine_top.v', 'fpga/rtl/scld2/scld2_engine.v', 'fpga/rtl/scld2/scld2_front.v', 'fpga/rtl/scld2/scld2_cover.v', 'fpga/rtl/scld2/scld2_pace.v', ...['', '_seq', '_rom', '_alu', '_mem', '_data', '_word', '_fill'].map((x) => 'fpga/rtl/scld2/scld2_mc' + x + '.v')];
  const { exe } = await buildBoardBench({ name: 'engine2-cover', top: 'engine_top', prefix: 'Vengine_top', files, cpp: 'fpga/sim/scld2/engine_bench.cpp', defines: [], args: [] });
  for (const [seed, model] of [[1, 'A'], [2, 'B']]) {
    const dir = OUT + 'unit' + seed + '/', seq = generate(seed, { m4: [3, 6, 10, 11, 12, 13, 14] }), ref = runRef(seq);
    writeExpected(ref, dir);
    const r = exec(exe, [dir + 'seq.txt', dir + 'mem.bin', '--model', model, '--seed', 5, '--dump', dir + 'dump.bin']);
    const bad = line(r, 'FAIL'), cc = classCounts(seq), covered = ['covered-clip', 'covered-copy', 'covered-scroll', 'letter-covered'].map((k) => k + '=' + (cc.get(k) ?? 0)).join(' ');
    if (bad || r.status !== 0 || !r.stdout.includes('RESULT fails=0')) { fail('seed ' + seed + ': ' + (bad ?? 'the bench exited ' + r.status)); if (bad) console.log(explain(seq, bad, dir + 'dump.bin')); }
    else console.log('seed ' + seed + ', model ' + model + ': ' + ref.commands.length + ' commands, no difference (' + covered + ')');
    if (!(cc.get('covered-clip') && cc.get('covered-copy'))) fail('seed ' + seed + ' has no covered command: ' + covered);
  }
}

// ---- refused commands (part of engine) ----
// The reference is the lab, which answers $83 and $84 (there they are questions): it is given $85, a code it refuses, in their place, and the reads after them are then set to what the board must say.
const REFUSED = [9, 13, 15, 0x84, 0x85, 0xFF];                                  // 13, the string, is a command in the lab (version 3) and not built here                        // $83 is answered by the sprites since R2 (tests/fpga-scld2r2.mjs)
function refusedSequence() {
  const b = builder(), R = (reg) => b.R(reg), zero = new Set();                   // zero: items of $83 / $84 command writes
  for (const mode of [1, 2, 3, 4, 5, 6, 0]) {                                     // mode 0 last, so that a fault is met in a picture mode first
    b.setMode(mode); b.params(0, [8, 0, 8, 0, 40, 0, 16, 0]); b.command(4, {});
    for (const code of REFUSED) {
      b.params(0, [16, 0, 8, 0]); b.command(QCODE[13], {}); b.W(REG.aindex, 0, 20); R(REG.adata); R(REG.adata);   // an answer of 11 bytes, two of them read
      const i = b.command(code, {});
      if (mode && (code === 0x83 || code === 0x84)) zero.add(i);
      R(REG.command); R(REG.adata); R(REG.adata); R(REG.adata); R(REG.aindex); R(REG.command);
    }
  }
  return { seq: { items: b.items, cmds: b.cmds, windowsModel: b.m, view: { l: 0, t: 0 }, seed: 11 }, zero };
}
function refusedExpected(dir) {
  const { seq, zero } = refusedSequence();
  const asLab = { ...seq, items: seq.items.map((it, i) => (zero.has(i) || (it.op === 'W' && it.reg === REG.command && it.val === 13) ? { ...it, val: 0x85 } : it)) };
  const ref = runRef(asLab);
  let item = 0, zeros = false, count = 0, mode = 0;
  ref.lines = ref.lines.map((l) => {
    if (!l.startsWith('A ')) return l;
    const f = l.split(' '), it = seq.items[item], i = item++;
    if (it.op === 'W' && it.reg === REG.mode) mode = it.val;
    if (it.op === 'W' && it.reg === REG.command) {
      zeros = zero.has(i); count = 0; f[3] = String(it.val);
      if (mode && REFUSED.includes(it.val)) { f[6] = 'r'; f[7] = '0'; f[8] = '0'; }        // the lab books an empty command; the board refuses at once
    } else if (zeros && it.op === 'R' && it.reg === REG.adata) { f[3] = '0'; count++; }
    else if (zeros && it.op === 'R' && it.reg === REG.aindex) f[3] = String(count);
    return f.join(' ');
  });
  if (item !== seq.items.length) throw new Error('the reference has ' + item + ' accesses for ' + seq.items.length);
  writeExpected(ref, dir);
  return ref;
}
if (part === 'engine') {
  const dir = OUT + 'refused/', ref = refusedExpected(dir);
  const files = ['fpga/sim/scld2/engine_top.v', 'fpga/rtl/scld2/scld2_engine.v', 'fpga/rtl/scld2/scld2_front.v', 'fpga/rtl/scld2/scld2_cover.v', 'fpga/rtl/scld2/scld2_pace.v', ...['', '_seq', '_rom', '_alu', '_mem', '_data', '_word', '_fill'].map((x) => 'fpga/rtl/scld2/scld2_mc' + x + '.v')];
  const bench = (plant = '') => buildBoardBench({ name: 'engine2-cover' + (plant ? '-' + plant : ''), top: 'engine_top', prefix: 'Vengine_top', files, cpp: 'fpga/sim/scld2/engine_bench.cpp', defines: [...(plant ? [plant] : [])], args: [] });
  const run = async (plant) => exec((await bench(plant)).exe, [dir + 'seq.txt', dir + 'mem.bin', '--model', 'A', '--dump', dir + 'dump' + (plant ?? '') + '.bin']);
  const c = await run('');
  if (c.status !== 0 || !c.stdout.includes('RESULT fails=0')) fail('refused commands: ' + (line(c, 'FAIL') ?? 'the bench exited ' + c.status)); else console.log('refused commands, modes 1-6 and 0: ' + ref.commands.length + ' commands, no difference');
  await locked(async () => {
    for (const plant of ['PLANT_ELSE', 'PLANT_OLDANS']) {
      const p = await run(plant);
      if (p.status === 1 && line(p, 'FAIL')) console.log('planted ' + plant + ': found (' + line(p, 'FAIL') + ')'); else fail('planted ' + plant + ' was not found');
    }
  });
}

// ---- machine ----
if (part === 'machine') {
  const { toolsOk } = await import('../fpga/sim/t80/lib.mjs');
  if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
  const uc = exec(process.execPath, ['fpga/ucasm.mjs']); if (uc.status !== 0) { console.log(uc.stdout + uc.stderr); process.exit(1); }
  const { makeRoms } = await import('../fpga/build/roms.mjs'), { buildBoot } = await import('../fpga/build/boot.mjs');
  const { buildBoardMachine } = await import('../fpga/sim/board/machine_build.mjs');
  const { traceCached } = await import('../fpga/sim/trace/js-trace.mjs');
  const S = await import('../fpga/sim/trace/scenarios-scld2.mjs');
  makeRoms(); buildBoot();
  const cmd = readFileSync(ROOT + 'roms/commands.bin'), pages = Buffer.alloc(0x10000 + cmd.length); cmd.copy(pages, 0x10000); const b2 = OUT + 'cmd.b2'; writeFileSync(b2, pages);
  // the reference: the program on core/ with the video memory filled (SC17: nothing clears it at power-on), to its end
  const reference = (name) => {
    const m = S.scld2Machine(), v = m.added.video;
    for (let a = 0; a < v.ram.length; a++) v.ram[a] = (a * 7 + (a >> 9) + 0x5A) & 255;
    S.loadProgram(m, name, (mm, given) => Object.assign(mm.cpu.state, given));
    let f = 0;
    while (m.memory.ram[S.DONE] !== 0xA5) { m.runFrame(); if (++f > 3000) throw new Error('the JS reference of ' + name + ' does not end'); }
    const pal = new Uint8Array(768); for (let n = 0; n < 256; n++) pal.set(v.colour(n), 3 * n);
    // $84 (result bytes 26 to 41 of the program): the lab compares the two sprites' shapes even when neither is shown (here the filled video memory, so it answers 1); the board has no sprites and answers zeros
    const ram = m.memory.ram.slice(0x4000, 0x10000); ram.fill(0, S.RESULTS - 0x4000 + 26, S.RESULTS - 0x4000 + 42);
    return { video: v.ram, pal, ram, frames: f };
  };
  const difference = (bench, name, js, tag) => {
    const trace = traceCached('sc4-' + name, js.frames + 10, { stops: 'after' }), out = OUT + tag;
    const b = exec(bench.exe, [trace.prefix, out, '--replay', 'none', '--hdl-ports', 'F4,FF,odd', '--mach-edge', '0', '--banks', 5, '--bank2', b2, '--mem', 1, '--dma', 1, '--sc-dump', out + '.sc', '--sc-fill', '--no-regs']);
    if (b.status !== 0) throw new Error(tag + ': the bench exited ' + b.status + ': ' + b.stdout.slice(-300) + b.stderr.slice(-300));
    const dump = readFileSync(out + '.sc'), ramFile = readFileSync(out + '.ramend'), ram = ramFile.subarray(ramFile.length - 49152), video = dump.subarray(0, 524288), pal = dump.subarray(524288);
    const first = (a, c, lo, hi) => { for (let i = lo; i < hi; i++) if (a[i] !== c[i]) return i; return -1; };
    if (ram[S.DONE - 0x4000] !== 0xA5) return 'the program did not end on the bench';
    const r = first(ram, js.ram, S.RESULTS - 0x4000, 0xFF00 - 0x4000); if (r >= 0) return 'results differ at $' + (r + 0x4000).toString(16) + ' (' + ram[r] + ', JS ' + js.ram[r] + ')';
    const v = first(video, js.video, 0, 524288); if (v >= 0) return 'video memory differs at $' + v.toString(16);
    const p = first(pal, js.pal, 0, 768); if (p >= 0) return 'palette differs at entry ' + (p / 3 | 0);
    const late = +/^SCLD late (\d+)/m.exec(b.stdout)[1]; if (late) return late + ' late lines';
    return '';
  };
  const refs = new Map(['r5-m1', 'r5-m2', 'r5-m4', 'r5-m6'].map((n) => [n, reference(n)]));
  const bench = (plant = '') => buildBoardMachine({ ram: 'sdram', scld2: true, plant });
  const clean = await bench();
  for (const [n, js] of refs) { const d = difference(clean, n, js, n); if (d) fail(n + ': ' + d); else console.log(n + ': results, records, video memory and palette equal to JS, no late lines'); }
  await locked(async () => {
    for (const [plant, name] of [['PLANT_COVEDGE', 'r5-m4'], ['PLANT_OLDANS', 'r5-m1']]) {
      const d = difference(await bench(plant), name, refs.get(name), plant.toLowerCase());
      if (d) console.log('planted ' + plant + ': found (' + d + ')'); else fail('planted ' + plant + ' was not found');
    }
  });
}
console.log((failed ? failed + ' FAILURES' : 'ok') + ' in ' + Math.round((Date.now() - t0) / 1000) + ' s');
process.exit(failed ? 1 : 0);
