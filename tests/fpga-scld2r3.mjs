// SCLD 2 rest plan R3b (fpga/SCLD2_REST_PLAN.md section 11), ours, MIT. Picture modes 5 and 6 (512 x 384, two picture lines for each screen line) on the FPGA, against core/scld2.js.
//   node tests/fpga-scld2r3.mjs frame56   whole frames (both picture lines of every screen line) in modes 5 and 6: random pictures, sprites with more than 16 on a picture line, the edges, the camera past the
//                                         368-line wrap, the second picture, FLASH, $83; planted ODDEVEN, AREA176
//   node tests/fpga-scld2r3.mjs dbl       the doubler: a line with two monitor lines of its own gives each to one DVI line, other lines give the same to both; planted ODDEVEN_DBL
//   node tests/fpga-scld2r3.mjs engine56  the whole machine: the engine's drawing commands in modes 5 and 6 on the Z80, with the pictures, video memory and results against core/
//   node tests/fpga-scld2r3.mjs sprites56 the whole machine: the sprites (R2's programs) and the camera in modes 5 and 6, pictures against core/
//   node tests/fpga-scld2r3.mjs load56    mode 6, 16 sprites on every line of four bands, the CPU on SDRAM, engine copies and DMA into display RAM, at 1x, 4x and 8x: no late line, no unfinished sprite line
// Exit 77 when a needed tool is missing.
"use strict";
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync, spawn } from 'node:child_process';
import { VID, SPRITE } from '../core/scld2.js';
import { sprScene, sprBench, prng } from '../fpga/sim/scld2/spr-scene.mjs';
import { buildBoardBench } from '../fpga/sim/board/build.mjs';
import { have } from '../fpga/tools.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), OUT = ROOT + 'out/fpga/scld2r3/';
const PARTS = ['frame56', 'dbl', 'engine56', 'sprites56', 'load56'];
const part = process.argv[2];
if (!PARTS.includes(part)) { console.error('usage: node tests/fpga-scld2r3.mjs <' + PARTS.join('|') + '>'); process.exit(2); }
if (!have('verilator')) { console.log('NOT RUN: Verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
let failed = 0; const fail = (m) => { failed++; console.log('FAIL: ' + m); };
const t0 = Date.now(); mkdirSync(OUT, { recursive: true });
const uc = spawnSync(process.execPath, ['fpga/ucasm.mjs'], { cwd: ROOT, encoding: 'utf8' }); if (uc.status !== 0) { console.log(uc.stdout + uc.stderr); process.exit(1); }
const done = () => { console.log((failed ? failed + ' FAILURES' : 'ok') + ' in ' + Math.round((Date.now() - t0) / 1000) + ' s'); process.exit(failed ? 1 : 0); };
const locked = async (fn) => {
  const lock = spawn('flock', ['-w', '7200', '/home/charlie.day/Projects/2068-Hardware-IDE/out/.plant.lock', 'sh', '-c', 'echo got; cat']);
  await new Promise((res) => lock.stdout.once('data', res));
  try { await fn(); } finally { lock.stdin.end(); }
};

if (part === 'frame56') {
  const { scene, memory, run, differ } = sprScene(OUT);
  const r = prng(0x3856), mem = memory(r, 0x11), s = scene(mem, true);
  const coordX = () => r.chance(0.3) ? r.pick([-32768, -17, -16, -1, 0, 255, 256, 496, 511, 512, 32767]) : r.int(540) - 20;
  const coordY = () => r.chance(0.25) ? r.pick([-32768, -15, -1, 0, 351, 367, 368, 369, 383, 32767]) : r.int(400) - 12;
  const view = (x, y) => { s.w(0x68, x & 255); s.w(0x69, (x >> 8) & 255); s.w(0x6A, y & 255); s.w(0x6B, (y >> 8) & 255); };
  // records of the first 6 rows of both pictures: random colours, some flashing
  const records = () => { for (const p of [0, 1]) { s.w(0x47, p); s.w(0x5B, 0); for (let i = 0; i < 384; i++) { s.w(0x5C, r.int(256)); s.w(0x5C, r.int(256)); s.w(0x5C, r.chance(0.4) ? 8 : r.int(16)); } } s.w(0x47, 0); };
  for (const mode of [6, 5, 6]) {
    s.mode(mode); view(0, 0); s.ask(); s.end(true);
    records(); s.end(true);
    s.w(SPRITE.see, 0); s.w(SPRITE.background, mode === 5 ? 0xF1 : 0x11);
    const cam = [[0, 0], [0, 1], [3, 367], [-1, -1], [511, 183], [100, 368]];
    for (let f = 0; f < 6; f++) {
      s.ask();
      const cluster = f === 1 || f === 4, row = r.int(340), many = f === 0 ? 64 : 24 + r.int(30);
      for (let i = 0; i < many; i++) {
        const n = f === 0 ? i : r.int(64);
        if (cluster && i < 24) s.record(i, coordX(), row + r.int(5), r.int(16), 1 + 2 * r.int(4));
        else s.record(n, coordX(), coordY(), r.int(16), r.chance(0.85) ? 1 + 2 * r.int(4) : r.int(256) & ~1);
      }
      view(...cam[f]); s.flash(f & 1);
      if (f === 3) s.w(0x46, 1);
      s.w(SPRITE.control, f === 5 ? 1 : 3);
      s.end(); s.ask(); s.end();
    }
    // $64 bit 3: sprites on all 384 lines, the lower screen's 368-383 too
    s.flash(0); view(3, 5); s.ask(); for (let i = 0; i < 24; i++) s.record(i, coordX(), 352 + r.int(36), r.int(16), 1 + 2 * r.int(4));
    s.w(SPRITE.control, 11); s.end(); s.ask(); s.r(SPRITE.control); s.end();
    s.flash(0); view(0, 0); s.w(0x46, 0); s.w(SPRITE.control, 0); s.end();
  }
  const check = (hw) => differ(s, hw);
  const clean = await sprBench('', 'scld2r3');
  const d = check(run(clean.exe, part, s, mem, 24, true));
  if (d) fail(part + ': ' + d); else console.log(part + ': ' + s.frames.length + ' frames and ' + s.reads.length + ' reads equal to core/scld2.js (both picture lines), no late lines');
  if (!failed && !process.argv.includes('--no-plants')) await locked(async () => {
    for (const plant of ['PLANT_ODDEVEN', 'PLANT_AREA176']) {
      const p = check(run((await sprBench(plant, 'scld2r3')).exe, part + '-' + plant.toLowerCase(), s, mem, 24, true));
      if (p) console.log('planted ' + plant + ': found (' + p + ')'); else fail('planted ' + plant + ' was not found');
    }
  });
  done();
}

if (part === 'dbl') {
  const g = spawnSync(process.execPath, ['fpga/gen-board.mjs'], { cwd: ROOT, encoding: 'utf8' }); if (g.status !== 0) { console.log(g.stdout + g.stderr); process.exit(1); }
  const files = ['fpga/sim/board/dbl_top.v', 'fpga/rtl/board/ts_doubler.v', 'fpga/rtl/scld2/scld2_pal.v', 'fpga/rtl/ts_tmds.v', 'fpga/rtl/ts_hdmi.v'];
  const mk = (name, args) => buildBoardBench({ name, top: 'dbl_top', prefix: 'Vdbl_top', files, cpp: 'fpga/sim/board/dbl_bench.cpp', args: ['-Wno-fatal', '-Wno-WIDTH', ...args], extra: [ROOT + 'out/fpga/palette.hex'] });
  const one = async (exe) => spawnSync(exe, ['out/fpga/palette.hex', 'two'], { cwd: ROOT, encoding: 'utf8' });
  const c = await one((await mk('scld2r3-dbl', [])).exe), m = /DBL checked (\d+) bad (\d+) slip (\d+) two (\d+)/.exec(c.stdout);
  if (!m || +m[2] || !+m[4] || +m[1] < 600000) fail('dbl: ' + c.stdout.slice(0, 400)); else console.log('dbl: ' + m[1] + ' DVI pixels right, ' + m[4] + ' of them on lines with two monitor lines of their own');
  if (!failed) await locked(async () => {
    const p = await one((await mk('scld2r3-dbl-plant', ['-DPLANT_ODDEVEN_DBL'])).exe), n = /DBL checked (\d+) bad (\d+)/.exec(p.stdout);
    if (n && +n[2] > 0) console.log('planted PLANT_ODDEVEN_DBL: found (' + n[2] + ' pixels)'); else fail('planted PLANT_ODDEVEN_DBL was not found');
  });
  done();
}

// ---- the whole machine ----
const { toolsOk } = await import('../fpga/sim/t80/lib.mjs');
if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
const { machineCheck } = await import('../fpga/sim/scld2/machine-check.mjs');
const m = machineCheck(OUT + 'run/', part), b = await m.benchOf();
const SPEEDS = { 'r3-load-1x': 0, 'r3-load-4x': 2, 'r3-load-8x': 3 };
const NAMES = { engine56: ['r3-draw-5', 'r3-draw-6'], sprites56: ['r3-spr-5', 'r3-spr-6', 'r3-camera-5', 'r3-camera-6'], load56: Object.keys(SPEEDS) }[part];
const ceil = (n) => SPEEDS[n] ? ['--speed', 1 << SPEEDS[n]] : [];
for (const n of NAMES) {
  const js = m.reference(n), hw = m.run(b, n, js.frames + (part === 'engine56' ? 400 : 10), n, ceil(n)), d = m.check(hw, js);
  if (part === 'load56' && hw.effMax !== SPEEDS[n]) d.push('the machine reached speed code ' + hw.effMax + ', wanted ' + SPEEDS[n]);
  if (d.length) fail(n + ': ' + d.join('; ')); else console.log(n + ': equal to JS (results, video memory, palette' + (part === 'load56' ? '' : ', pictures') + '), ' + hw.late + ' late lines, ' + hw.unfinished + ' unfinished sprite lines, ' + js.frames + ' frames');
}
done();
