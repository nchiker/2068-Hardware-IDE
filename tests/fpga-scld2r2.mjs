// SCLD 2 rest R2 (fpga/SCLD2_REST_PLAN.md section 10), ours, MIT. Sprites: scld2_conn (scld2_spr, scld2_disp, scld2_motion) driven as the machine drives it (fpga/sim/scld2/spr_bench.cpp), frame by frame,
// against core/scld2.js with the same video memory and register writes: every dot of the picture area, every register read back and every $83 answer.
//   node tests/fpga-scld2r2.mjs frame     random frames in modes 1-4: 64 records, more than 16 on a line, mirror, upside down, order, see-through, the edges, camera offsets, the second picture, "with flip",
//                                         a mode write in the middle of a frame; planted ORDER, 17, NOCLEAR, GOSTICK, NOSWEEP
//   node tests/fpga-scld2r2.mjs touch     $83: both kinds, hidden pixels, two frames before a read, 16 colours' $63, asked around the frame's end; a slow memory (lines not finished are counted); planted TOUCHHID, KEEPTOUCH, WALKCOPY
//   node tests/fpga-scld2r2.mjs machine   the whole machine in modes 1-4 (the shapes fetched through the SDRAM port): results with $83, video memory and pictures against core/
//   node tests/fpga-scld2r2.mjs load      mode 4, 16 sprites on every line of four bands, the CPU on SDRAM, engine copies and DMA into display RAM, at 1x, 4x and 8x: no late line, no unfinished sprite line;
//                                         planted SLOWJOB (a sprite's row job held back): unfinished lines
// The port that fetches the shapes is the bench's in frame and touch; machine and load have the real one. Exit 77 when a needed tool is missing.
"use strict";
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync, spawn } from 'node:child_process';
import { createScld2, VID, QUESTION, SPRITE, SHAPE_BANK } from '../core/scld2.js';
import { BANK_SIZE } from '../core/mapper.js';
import { TICKS_PER_FRAME } from '../core/clock.js';
import { FRAME_W, SCREEN_X } from '../core/raster.js';
import { buildBoardBench } from '../fpga/sim/board/build.mjs';
import { prng } from '../fpga/sim/scld2/engine-seq.mjs';
import { have } from '../fpga/tools.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), OUT = ROOT + 'out/fpga/scld2r2/';
const part = process.argv[2];
if (!['frame', 'touch', 'machine', 'load'].includes(part)) { console.error('usage: node tests/fpga-scld2r2.mjs <frame|touch|machine|load>'); process.exit(2); }
if (!have('verilator')) { console.log('NOT RUN: Verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
let failed = 0; const fail = (m) => { failed++; console.log('FAIL: ' + m); };
const t0 = Date.now(); mkdirSync(OUT, { recursive: true });
const uc = spawnSync(process.execPath, ['fpga/ucasm.mjs'], { cwd: ROOT, encoding: 'utf8' }); if (uc.status !== 0) { console.log(uc.stdout + uc.stderr); process.exit(1); }
const files = ['fpga/sim/scld2/spr_top.v', ...['conn', 'ebuf', 'engine', 'front', 'cover', 'pace', 'mc', 'mc_seq', 'mc_rom', 'mc_alu', 'mc_mem', 'mc_data', 'mc_word', 'mc_fill', 'regs', 'pal', 'rec', 'motion', 'disp', 'spr'].map((x) => 'fpga/rtl/scld2/scld2_' + x + '.v')];
const bench = (plant = '') => buildBoardBench({ name: 'scld2r2' + (plant ? '-' + plant : ''), top: 'spr_top', prefix: 'Vtop', files, cpp: 'fpga/sim/scld2/spr_bench.cpp', defines: plant ? [plant] : [] });
const locked = async (fn) => {
  const lock = spawn('flock', ['-w', '7200', '/home/charlie.day/Projects/2068-Hardware-IDE/out/.plant.lock', 'sh', '-c', 'echo got; cat']);
  await new Promise((res) => lock.stdout.once('data', res));
  try { await fn(); } finally { lock.stdin.end(); }
};

// ---- the reference: core/scld2.js, the script for the bench written beside it ----------------------------------------------------------------------------------------------------------------------------
const VBYTES = 524288, PIC1 = 0x30000, SHAPES = SHAPE_BANK * BANK_SIZE, DOTS = 192 * 512;
function chip(mem) {
  const bus = { frameStart: 0, ticks: 0, stall() {} };
  const stub = { ram: new Uint8Array(0x10000), bus, flashing: false, runTo() {}, follower: null };
  const c = createScld2(stub);
  c.ram.set(mem.subarray(0, c.ram.length));
  return { c, bus, stub };
}
function scene(mem) {
  const k = chip(mem), script = [], frames = [], reads = [];
  let tick = 100, painted = 0, rgbaOf = null;
  const px = new Uint32Array(FRAME_W);
  let dots = new Uint32Array(DOTS);
  const paintTo = (y) => { for (; painted < y; painted++) { k.stub.picture(px, 0, painted, SCREEN_X, SCREEN_X + 512); dots.set(px.subarray(SCREEN_X, SCREEN_X + 512), painted * 512); } };
  const s = {
    k, script, frames, reads,
    w(reg, v) { script.push('W ' + reg + ' ' + v); tick += 40; k.c.write(reg, v, k.bus.frameStart + tick); },
    r(reg) { script.push('R ' + reg); tick += 40; reads.push({ reg, v: k.c.read(reg, k.bus.frameStart + tick), frame: frames.length }); },
    // the accesses after this start at machine line 40 + y: the lab has painted y picture lines
    at(y) { paintTo(y); script.push('L ' + (40 + y)); tick = (40 + y) * 224 * 2; },
    // the accesses after this start n clocks before the frame tick
    late(n) { script.push('L 261 ' + (1792 - n)); tick = TICKS_PER_FRAME - 400; },
    end(skip = false) {
      paintTo(192); frames.push({ dots, skip }); script.push('E'); dots = new Uint32Array(DOTS); painted = 0;
      k.bus.frameStart += TICKS_PER_FRAME; k.bus.ticks = k.bus.frameStart; k.c.tick(k.bus.frameStart); tick = 100;
    },
    mode(m) { s.w(VID.mode, m); },
    record(n, x, y, shape, flags) { s.w(SPRITE.select, n); for (const b of [x & 255, (x >> 8) & 255, y & 255, (y >> 8) & 255, shape, flags, 0, 0]) s.w(SPRITE.data, b); },
    ask() { s.w(VID.command, QUESTION.touches); s.w(VID.aindex, 0); for (let i = 0; i < 16; i++) s.r(VID.adata); s.r(VID.aindex); },
  };
  return s;
}
// video memory: pictures mostly of one colour (the $63 of the scene), shapes 0-15 with holes
function memory(r, bg) {
  const mem = new Uint8Array(VBYTES);
  for (let a = 0; a < PIC1 * 2; a++) mem[a] = r.chance(0.03) ? r.int(256) : bg;
  for (let p = 0; p < 16; p++) for (let i = 0; i < 256; i++) mem[SHAPES + p * 256 + i] = p === 15 ? 0 : r.chance(p === 0 ? 0 : 0.4) ? 0 : 1 + r.int(255);
  return mem;
}

function run(exe, name, s, mem, lat) {
  writeFileSync(OUT + name + '.txt', s.script.join('\n') + '\n'); writeFileSync(OUT + name + '.mem', mem);
  const b = spawnSync(exe, [OUT + name + '.txt', OUT + name + '.pic', OUT + name + '.mem', '--lat', String(lat)], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
  if (b.status !== 0) return { error: 'the bench exited ' + b.status + ': ' + (b.stdout.split('\n').find((l) => l.startsWith('FAIL')) ?? b.stderr.slice(-300)) };
  const data = readFileSync(OUT + name + '.pic'), end = /late (\d+) unfinished (\d+)/.exec(b.stdout);
  return { pic: new Uint16Array(data.buffer, data.byteOffset, data.length / 2), got: b.stdout.split('\n').filter((l) => l.startsWith('r ')).map((l) => +l.slice(2)), late: +end[1], unfinished: +end[2] };
}
const abgr = (k, n) => { const [r, g, b] = k.c.colour(n); return (0xFF000000 | (b << 16) | (g << 8) | r) >>> 0; };
// the differences of a run from the lab; '' = equal
function differ(s, hw) {
  if (hw.error) return hw.error;
  const rgb = Uint32Array.from({ length: 256 }, (_, n) => abgr(s.k, n));
  if (hw.pic.length !== s.frames.length * DOTS) return 'the bench wrote ' + hw.pic.length / DOTS + ' frames, the lab ' + s.frames.length;
  if (hw.got.length !== s.reads.length) return 'the bench read ' + hw.got.length + ' values, the lab ' + s.reads.length;
  for (let i = 0; i < s.reads.length; i++) if (hw.got[i] !== s.reads[i].v) return 'frame ' + s.reads[i].frame + ': read ' + i + ' of $' + s.reads[i].reg.toString(16) + ' gives ' + hw.got[i] + ', the lab ' + s.reads[i].v;
  for (let f = 0; f < s.frames.length; f++) {
    if (s.frames[f].skip) continue;
    let n = 0, at = -1;
    for (let d = 0; d < DOTS; d++) { const v = hw.pic[f * DOTS + d]; if (v > 255 || rgb[v] !== s.frames[f].dots[d]) { n++; if (at < 0) at = d; } }
    if (n) return 'frame ' + f + ': ' + n + ' dots differ, the first at line ' + (at >> 9) + ' column ' + (at & 511) + ' (' + hw.pic[f * DOTS + at] + ')';
  }
  if (hw.late) return hw.late + ' late display lines';
  return '';
}

// ---- frame ----
function frameScene(seed) {
  const r = prng(seed), mem = memory(r, 0x11), s = scene(mem);
  const coordX = (wide) => r.chance(0.3) ? r.pick([-32768, -17, -16, -15, -1, 0, 254, 255, 256, 257, 497, 511, 512, 32767]) : r.int(wide ? 540 : 290) - 20;
  const coordY = () => r.chance(0.25) ? r.pick([-32768, -16, -15, -1, 0, 160, 175, 176, 177, 32767]) : r.int(200) - 12;
  for (const mode of [2, 1, 4, 3, 2]) {
    const wide = mode >= 3;
    s.mode(mode); s.ask(); s.end(true);
    s.w(SPRITE.see, 0); s.w(SPRITE.background, 0x11);
    for (let f = 0; f < 6; f++) {
      s.ask();
      const cluster = f === 1 || f === 4, row = r.int(150), many = f === 0 ? 64 : 20 + r.int(30);
      for (let i = 0; i < many; i++) {
        const n = f === 0 ? i : r.int(64);
        if (cluster && i < 24) s.record(i, coordX(wide), row + r.int(5), r.int(16), 1 + 2 * r.int(4));
        else s.record(n, coordX(wide), coordY(), r.int(16), r.chance(0.85) ? 1 + 2 * r.int(4) : r.int(256) & ~1);
      }
      s.w(SPRITE.select, r.int(64)); s.r(SPRITE.select); for (let i = 0; i < 9; i++) s.r(SPRITE.data);
      if (f === 2) { s.w(0x68, r.int(256)); s.w(0x69, r.chance(0.3) ? 255 : 0); s.w(0x6A, r.int(176)); s.w(0x6B, 0); }
      if (f === 3) s.w(0x46, 1);
      s.w(SPRITE.see, f === 5 ? r.int(256) : 0); s.r(SPRITE.see); s.r(SPRITE.background);
      s.w(SPRITE.control, f === 4 ? 1 : f === 5 ? 2 : 3); s.r(SPRITE.control);
      s.end();
      s.ask(); s.r(SPRITE.control); s.end();                        // nothing written: the go bit has cleared, the same picture again
    }
    // "with flip": nothing goes live until a picture is shown
    s.ask(); s.record(0, 100, 80, 0, 1); s.w(SPRITE.control, 7); s.end(); s.r(SPRITE.control); s.end(); s.w(0x46, 0); s.end(); s.r(SPRITE.control); s.end();
    // off, then a mode write in the middle of a frame and the sprites on again: nothing of before shows
    s.ask(); for (let i = 0; i < 16; i++) s.record(i, i * 14, 100, 1, 1); s.w(SPRITE.control, 3); s.end();
    s.w(SPRITE.control, 0); s.end();
    s.at(108); s.mode(mode); s.end(true);
    s.ask(); s.record(1, 40, 20, 0, 1); s.w(SPRITE.control, 3); s.end();
    s.ask(); s.end();
  }
  return { s, mem };
}
// ---- touch ----
function touchScene(seed) {
  const r = prng(seed), mem = memory(r, 0x11), s = scene(mem);
  for (const mode of [2, 1, 3, 4]) {
    s.mode(mode); s.ask(); s.end(true);
    s.w(SPRITE.see, 0); s.w(SPRITE.background, mode === 1 || mode === 3 ? 0xF1 : 0x11);
    // by hand: two that meet, one alone, one wholly under another, 17 on a line, two in the lower screen
    s.record(0, 100, 80, 0, 1); s.record(1, 108, 88, 0, 1); s.record(2, 200, 150, 1, 1); s.record(3, 30, 30, 0, 1); s.record(4, 30, 30, 1, 1); s.record(5, 60, 176, 0, 1); s.record(6, 60, 176, 0, 1);
    for (let n = 10; n < 27; n++) s.record(n, 150 + (n & 1), 130, 0, 1);
    s.w(SPRITE.control, 3); s.ask(); s.end(); s.ask(); s.ask(); s.end(); s.end(); s.ask(); s.end();
    for (let f = 0; f < 12; f++) {
      if (f % 3 !== 2) s.ask();
      for (let n = 0; n < 64; n++) {
        const spread = r.chance(0.5);
        s.record(n, r.int(spread ? (mode >= 3 ? 500 : 250) : 90), r.int(spread ? 170 : 60), r.int(16), r.chance(f % 4 === 0 ? 0.1 : 0.4) ? 1 + 2 * r.int(4) : 0);
      }
      if (f === 5) { s.w(0x68, r.int(256)); s.w(0x69, 0); s.w(0x6A, r.int(176)); s.w(0x6B, 0); }
      s.w(SPRITE.background, r.chance(0.7) ? 0x11 : r.int(256)); s.w(SPRITE.control, 3); s.end();
      s.end();
    }
    s.ask(); s.w(SPRITE.control, 0); s.end(); s.ask(); s.end(); s.ask(); s.end();
    // $83 around the walker: three pairs that touch are shown for one frame, then asked for n clocks before the next tick (the copy takes 128)
    for (let n = 0; n < 64; n++) s.record(n, 0, 0, 0, 0);
    for (const [a, x, y] of [[2, 40, 30], [20, 100, 80], [40, 160, 130]]) { s.record(a, x, y, 0, 1); s.record(a + 1, x + 6, y + 6, 0, 1); }
    s.w(SPRITE.background, 0x11); s.ask(); s.end();
    for (const n of [1, 15, 30, 60, 75, 100, 127, 128, 129, 200]) {
      s.w(SPRITE.control, 3); s.ask(); s.end();
      s.w(SPRITE.control, 0); s.late(n); s.ask(); s.end();
      s.ask(); s.end();
    }
  }
  return { s, mem };
}

if (part === 'machine' || part === 'load') {
  const { toolsOk } = await import('../fpga/sim/t80/lib.mjs');
  if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
  const { machineCheck } = await import('../fpga/sim/scld2/machine-check.mjs');
  const m = machineCheck(OUT + 'run/', part), b = await m.benchOf();
  const SPEEDS = { 'r2-load-1x': 0, 'r2-load-4x': 2, 'r2-load-8x': 3 };     // the speed code the bench must reach (the card's ceiling is --speed)
  const ceil = (n) => SPEEDS[n] ? ['--speed', 1 << SPEEDS[n]] : [];
  for (const n of part === 'machine' ? ['r2-m1', 'r2-m2', 'r2-m3', 'r2-m4'] : Object.keys(SPEEDS)) {
    const js = m.reference(n), hw = m.run(b, n, js.frames + 10, n, ceil(n)), d = m.check(hw, js);
    if (part === 'load' && hw.effMax !== SPEEDS[n]) d.push('the machine reached speed code ' + hw.effMax + ', wanted ' + SPEEDS[n]);
    if (d.length) fail(n + ': ' + d.join('; ')); else console.log(n + ': equal to JS (results, video memory, palette' + (part === 'machine' ? ', pictures' : '') + '), no late lines, ' + hw.unfinished + ' unfinished sprite lines, ' + js.frames + ' frames');
  }
  if (part === 'load' && !failed) await locked(async () => {
    const n = 'r2-load-4x', js = m.reference(n), d = m.check(m.run(await m.benchOf('PLANT_SLOWJOB'), n, js.frames + 10, 'plant-slowjob', ceil(n)), js);
    const found = d.find((x) => x.includes('unfinished sprite lines'));
    if (found) console.log('planted PLANT_SLOWJOB: found (' + found + ')'); else fail('planted PLANT_SLOWJOB was not found: ' + (d.join('; ') || 'no difference'));
  });
  console.log((failed ? failed + ' FAILURES' : 'ok') + ' in ' + Math.round((Date.now() - t0) / 1000) + ' s');
  process.exit(failed ? 1 : 0);
}

const clean = await bench();
const { s, mem } = part === 'frame' ? frameScene(0x2068) : touchScene(0x83);
{
  const d = differ(s, run(clean.exe, part, s, mem, 60));
  if (d) fail(part + ': ' + d); else console.log(part + ': ' + s.frames.length + ' frames and ' + s.reads.length + ' reads equal to core/scld2.js, no late lines');
}
if (part === 'touch') {
  // a memory too slow for 16 sprites a line: lines are dropped and counted, nothing else goes wrong
  const hw = run(clean.exe, 'slow', s, mem, 400);
  if (hw.error || !hw.unfinished || hw.late) fail('slow memory: ' + (hw.error ?? 'unfinished ' + hw.unfinished + ', late ' + hw.late)); else console.log('slow memory: unfinished sprite lines counted (' + hw.unfinished + ')');
}
if (!failed && !process.argv.includes('--no-plants')) await locked(async () => {
  for (const plant of part === 'frame' ? ['PLANT_ORDER', 'PLANT_17', 'PLANT_NOCLEAR', 'PLANT_GOSTICK', 'PLANT_NOSWEEP'] : ['PLANT_TOUCHHID', 'PLANT_KEEPTOUCH', 'PLANT_WALKCOPY']) {
    const d = differ(s, run((await bench(plant)).exe, part + '-' + plant.toLowerCase(), s, mem, 60));
    if (d) console.log('planted ' + plant + ': found (' + d + ')'); else fail('planted ' + plant + ' was not found');
  }
});
console.log((failed ? failed + ' FAILURES' : 'ok') + ' in ' + Math.round((Date.now() - t0) / 1000) + ' s');
process.exit(failed ? 1 : 0);
