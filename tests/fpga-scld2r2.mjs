// SCLD 2 rest R2 (fpga/SCLD2_REST_PLAN.md section 10), ours, MIT. Sprites: scld2_conn (scld2_spr, scld2_disp, scld2_motion) driven as the machine drives it (fpga/sim/scld2/spr_bench.cpp), frame by frame,
// against core/scld2.js with the same video memory and register writes: every dot of the picture area, every register read back and every $83 answer.
//   node tests/fpga-scld2r2.mjs frame     random frames in modes 1-4: 64 records, more than 16 on a line, mirror, upside down, order, see-through, the edges, camera offsets, the second picture, "with flip",
//                                         a mode write in the middle of a frame; planted ORDER, 17, NOCLEAR, GOSTICK, NOSWEEP
//   node tests/fpga-scld2r2.mjs touch     $83: both kinds, hidden pixels, two frames before a read, 16 colours' $63, asked around the frame's end; a slow memory (lines not finished are counted); planted TOUCHHID, KEEPTOUCH, WALKCOPY
//   node tests/fpga-scld2r2.mjs hit       $84: every mirror pair, the edges of the 16 x 16 reach, 16-bit coordinates, see-through, $62 as written against latched, shown bits, both register sets, asked in a
//                                         picture full of sprites and across the line-39 copy, modes 1-6; planted HITMIR, HITLATCH, HITLOST
//   node tests/fpga-scld2r2.mjs machine   the whole machine in modes 1-4 (the shapes fetched through the SDRAM port): results with $83, video memory and pictures against core/
//   node tests/fpga-scld2r2.mjs load      mode 4, 16 sprites on every line of four bands, the CPU on SDRAM, engine copies and DMA into display RAM, at 1x, 4x and 8x: no late line, no unfinished sprite line;
//                                         planted SLOWJOB (a sprite's row job held back): unfinished lines
// The port that fetches the shapes is the bench's in frame and touch; machine and load have the real one. Exit 77 when a needed tool is missing.
"use strict";
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync, spawn } from 'node:child_process';
import { VID, SPRITE, QUESTION, SHAPE_BANK } from '../core/scld2.js';
import { BANK_SIZE } from '../core/mapper.js';
import { sprScene, sprBench, prng } from '../fpga/sim/scld2/spr-scene.mjs';
import { have } from '../fpga/tools.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), OUT = ROOT + 'out/fpga/scld2r2/';
const part = process.argv[2];
if (!['frame', 'touch', 'hit', 'machine', 'load'].includes(part)) { console.error('usage: node tests/fpga-scld2r2.mjs <frame|touch|hit|machine|load>'); process.exit(2); }
if (!have('verilator')) { console.log('NOT RUN: Verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
let failed = 0; const fail = (m) => { failed++; console.log('FAIL: ' + m); };
const t0 = Date.now(); mkdirSync(OUT, { recursive: true });
const uc = spawnSync(process.execPath, ['fpga/ucasm.mjs'], { cwd: ROOT, encoding: 'utf8' }); if (uc.status !== 0) { console.log(uc.stdout + uc.stderr); process.exit(1); }
const bench = (plant = '') => sprBench(plant);
const { scene, memory, run, differ } = sprScene(OUT);
const locked = async (fn) => {
  const lock = spawn('flock', ['-w', '7200', '/home/charlie.day/Projects/2068-Hardware-IDE/out/.plant.lock', 'sh', '-c', 'echo got; cat']);
  await new Promise((res) => lock.stdout.once('data', res));
  try { await fn(); } finally { lock.stdin.end(); }
};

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
    // $64 bit 3: sprites in the lower screen too (lines 176-191); read back, off again, on without go
    s.ask(); for (let i = 0; i < 24; i++) s.record(i, i * 10 + r.int(5), 160 + r.int(40), r.int(16), 1 + 2 * r.int(4));
    s.w(0x68, r.int(256)); s.w(0x69, 0); s.w(0x6A, r.int(176)); s.w(0x6B, 0);
    s.w(SPRITE.control, 11); s.r(SPRITE.control); s.end(); s.ask(); s.r(SPRITE.control); s.end(); s.w(SPRITE.control, 1); s.end(); s.w(SPRITE.control, 9); s.end(); s.ask(); s.end();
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
    // $64 bit 3: the two in the lower screen touch each other and the picture under them, which has no view offset there
    s.record(5, 60, 176, 0, 1); s.record(6, 66, 180, 0, 1); s.record(7, 300 > (mode >= 3 ? 511 : 255) ? 200 : 300, 177, 0, 1);
    s.w(SPRITE.control, 11); s.ask(); s.end(); s.ask(); s.end(); s.ask(); s.end();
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

// ---- hit ($84) ----
function hitScene(seed) {
  const r = prng(seed), mem = memory(r, 0x11), s = scene(mem, true), SHAPES = SHAPE_BANK * BANK_SIZE;
  const shape = (p, f) => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) mem[SHAPES + p * 256 + y * 16 + x] = f(x, y); };
  for (let p = 8; p < 14; p++) shape(p, () => r.chance(0.04) ? 1 + r.int(255) : 0);        // sparse
  shape(14, (x, y) => (x < 8 ? 5 : y < 3 ? 9 : 0));                                       // two colours, to see through either
  for (let k = 0; k < 16; k++) shape(16 + k, (x, y) => (y === k ? 3 : 0));                 // one row only
  s.k.c.ram.set(mem.subarray(SHAPES, SHAPES + 32 * 256), SHAPES);                          // the lab's chip was filled before these
  let inFrame = 0;
  const params = (n, m) => { s.w(VID.pindex, 0); s.w(VID.pdata, n); s.w(VID.pdata, m); };
  const answer = () => { s.w(VID.aindex, 0); for (let i = 0; i < 3; i++) s.r(VID.adata); s.r(VID.aindex); };
  const ask = (n, m) => { params(n, m); s.w(VID.command, QUESTION.overlap); answer(); };
  const next = () => { if (++inFrame >= 6) { s.end(); inFrame = 0; } };
  const pair = (a, b, n = 1, m = 2) => { s.record(n, ...a); s.record(m, ...b); ask(n, m); next(); };
  for (const mode of [2, 1, 4, 3, 5, 6]) {
    s.mode(mode); s.ask(); s.end(true); s.w(SPRITE.see, 0);
    // every mirror pair
    for (let f = 0; f < 16; f++) pair([100, 80, 8 + (f % 3), 1 | ((f & 3) << 1)], [100 + r.int(7) - 3, 80 + r.int(7) - 3, 11 + (f % 3), 1 | ((f >> 2) << 1)]);
    s.r(VID.command); s.end(); inFrame = 0;
    if (mode !== 2) continue;
    // the reach: full shapes (the answer is the distance alone), then sparse ones
    for (const dx of [-16, -15, 0, 15, 16]) for (const dy of [-16, -15, 0, 15, 16]) pair([60, 60, 0, 1], [60 + dx, 60 + dy, 0, 1]);
    for (let i = 0; i < 60; i++) { const x = r.int(400) - 100, y = r.int(300) - 60; pair([x, y, 8 + r.int(7), 1 + 2 * r.int(4)], [x + r.int(31) - 15, y + r.int(31) - 15, 8 + r.int(7), 1 + 2 * r.int(4)]); }
    // 16-bit coordinates
    for (const [a, b] of [[32767, -32768], [-32768, 32767], [32767, 32752], [32767, 32751], [-32768, -32753], [-32768, -32752], [-1, 0], [-8, 8], [-8, 7], [65, -65]]) { pair([a, 10, 0, 1], [b, 10, 0, 1]); pair([10, a, 0, 1], [10, b, 0, 1]); }
    // see-through only, and $62 as last written (not yet latched)
    for (const see of [0, 5, 9]) { s.w(SPRITE.see, see); for (const dx of [-9, 0, 7, 8, 12]) pair([50, 50, 14, 1], [50 + dx, 52, 14, 3]); pair([50, 50, 15, 1], [50, 50, 0, 1]); }
    s.w(SPRITE.see, 0);
    // shown bits, n = m, sprite numbers above 63
    for (let v = 0; v < 4; v++) pair([30, 30, 0, v & 1], [33, 33, 0, v >> 1]);
    pair([30, 30, 9, 1], [30, 30, 9, 1], 7, 7); s.record(63, 40, 40, 0, 1); s.record(5, 41, 41, 0, 1); ask(255, 69); next();
    // the two register sets have their own parameters 0 and 1
    s.record(1, 10, 10, 0, 1); s.record(2, 12, 12, 0, 1); s.record(3, 200, 100, 0, 1);
    params(1, 2); s.w(VID.regset, 1); params(1, 3); s.w(VID.command, QUESTION.overlap); answer(); s.w(VID.regset, 0); s.w(VID.command, QUESTION.overlap); answer();
    s.w(VID.regset, 1); s.w(VID.command, QUESTION.overlap); answer(); s.w(VID.regset, 0); s.end(); inFrame = 0;
  }
  // a picture full of sprites: 16 on every line of the top 48 lines, the question's rows made between the lines
  for (const mode of [2, 4]) {          // not 5 or 6: with this bench's slow memory 16 sprites a line in both picture lines do not finish
    s.mode(mode); s.ask(); s.end(true); s.w(SPRITE.see, 0); s.w(SPRITE.background, 0x11);
    for (let n = 0; n < 48; n++) s.record(n, (n & 15) * 15, (n >> 4) * 16, n & 7, 1);
    s.w(SPRITE.control, 3); s.ask(); s.end();
    for (let k = 0; k < 16; k += 5) {                      // row k alone holds the hit
      s.at(1);
      for (let j = k; j < Math.min(16, k + 5); j++) { s.record(50, 300, 200, 16 + j, 0); s.record(51, 300, 200, 16 + j, 1); ask(50, 51); }
      ask(50, 52);
      s.end();
    }
    s.at(2); for (let j = 0; j < 8; j++) { s.record(52, 100, 100, 8 + j % 6, 1); s.record(53, 100 + j, 100 - j, 8 + (j + 1) % 6, 7); ask(52, 53); } s.end();
    // the question runs into line 39, where the records are copied
    s.record(54, 10, 10, 31, 1); s.record(55, 10, 10, 31, 1);
    for (let t = 0; t < 12; t++) { s.w(SPRITE.control, 3); params(54, 55); s.script.push('L 38 ' + (1700 + 7 * t)); s.w(VID.command, QUESTION.overlap); answer(); s.end(); }
    s.w(SPRITE.control, 0); s.ask(); s.end();
  }
  s.ask(); s.end();
  return { s, mem };
}

if (part === 'machine' || part === 'load') {
  const { toolsOk } = await import('../fpga/sim/t80/lib.mjs');
  if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
  const { machineCheck } = await import('../fpga/sim/scld2/machine-check.mjs');
  const m = machineCheck(OUT + 'run/', part), b = await m.benchOf();
  const SPEEDS = { 'r2-load-1x': 0, 'r2-load-4x': 2, 'r2-load-8x': 3 };     // the speed code the bench must reach (the card's ceiling is --speed)
  const ceil = (n) => part === 'machine' ? ['--speed', 8] : SPEEDS[n] ? ['--speed', 1 << SPEEDS[n]] : [];     // machine: $84 after GRAB is asked at 8x
  for (const n of part === 'machine' ? ['r2-m1', 'r2-m2', 'r2-m3', 'r2-m4'] : Object.keys(SPEEDS)) {
    const js = m.reference(n), hw = m.run(b, n, js.frames + 10, n, ceil(n)), d = m.check(hw, js);
    if (part === 'load' && hw.effMax !== SPEEDS[n]) d.push('the machine reached speed code ' + hw.effMax + ', wanted ' + SPEEDS[n]);
    if (d.length) fail(n + ': ' + d.join('; ')); else console.log(n + ': equal to JS (results, video memory, palette' + (part === 'machine' ? ', pictures' : '') + '), no late lines, ' + hw.unfinished + ' unfinished sprite lines, ' + js.frames + ' frames, the longest $84 held ' + hw.held + ' machine clocks');
  }
  if (part === 'machine' && !failed) await locked(async () => {
    const n = 'r2-m2', js = m.reference(n), d = m.check(m.run(await m.benchOf('PLANT_HITBUSY'), n, js.frames + 10, 'plant-hitbusy', ceil(n)), js);
    if (d.length) console.log('planted PLANT_HITBUSY: found (' + d[0] + ')'); else fail('planted PLANT_HITBUSY was not found');
  });
  if (part === 'load' && !failed) await locked(async () => {
    const n = 'r2-load-4x', js = m.reference(n), d = m.check(m.run(await m.benchOf('PLANT_SLOWJOB'), n, js.frames + 10, 'plant-slowjob', ceil(n)), js);
    const found = d.find((x) => x.includes('unfinished sprite lines'));
    if (found) console.log('planted PLANT_SLOWJOB: found (' + found + ')'); else fail('planted PLANT_SLOWJOB was not found: ' + (d.join('; ') || 'no difference'));
  });
  console.log((failed ? failed + ' FAILURES' : 'ok') + ' in ' + Math.round((Date.now() - t0) / 1000) + ' s');
  process.exit(failed ? 1 : 0);
}

const clean = await bench();
const { s, mem } = part === 'frame' ? frameScene(0x2068) : part === 'touch' ? touchScene(0x83) : hitScene(0x84);
const tall = part === 'hit';
{
  const hw = run(clean.exe, part, s, mem, 60, tall), d = differ(s, hw);
  if (d) fail(part + ': ' + d); else console.log(part + ': ' + s.frames.length + ' frames and ' + s.reads.length + ' reads equal to core/scld2.js, no late lines');
  if (part === 'hit' && !d) { if (hw.unfinished) fail('hit: ' + hw.unfinished + ' unfinished sprite lines'); else console.log('hit: no unfinished sprite line; the longest $84 held the CPU ' + hw.held + ' machine clocks'); }
}
if (part === 'touch') {
  // a memory too slow for 16 sprites a line: lines are dropped and counted, nothing else goes wrong
  const hw = run(clean.exe, 'slow', s, mem, 400);
  if (hw.error || !hw.unfinished || hw.late) fail('slow memory: ' + (hw.error ?? 'unfinished ' + hw.unfinished + ', late ' + hw.late)); else console.log('slow memory: unfinished sprite lines counted (' + hw.unfinished + ')');
}
if (!failed && !process.argv.includes('--no-plants')) await locked(async () => {
  const PLANTS = { frame: ['PLANT_ORDER', 'PLANT_17', 'PLANT_NOCLEAR', 'PLANT_GOSTICK', 'PLANT_NOSWEEP'], touch: ['PLANT_TOUCHHID', 'PLANT_KEEPTOUCH', 'PLANT_WALKCOPY'], hit: ['PLANT_HITMIR', 'PLANT_HITLATCH', 'PLANT_HITLOST'] };
  for (const plant of PLANTS[part]) {
    const d = differ(s, run((await bench(plant)).exe, part + '-' + plant.toLowerCase(), s, mem, 60, tall));
    if (d) console.log('planted ' + plant + ': found (' + d + ')'); else fail('planted ' + plant + ' was not found');
  }
});
console.log((failed ? failed + ' FAILURES' : 'ok') + ' in ' + Math.round((Date.now() - t0) / 1000) + ' s');
process.exit(failed ? 1 : 0);
