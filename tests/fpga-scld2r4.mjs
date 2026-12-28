// The screen watch (fpga/SCREEN_LINK_REVIEW.md F-231, fpga/SCREEN_LINK_PART2.md F-236), ours, MIT. The whole machine with the SCLD 2 (the board bench, SCLD2_SIM) against core/scld2.js on the F9 fit: the
// results in RAM, video memory, palette, and the pictures of the marked steps, compared after the quiet frames with the watch still on. Video memory is filled with other bytes first, on the bench and in
// the reference. The reference has no video ROM (stock HOME), also where *mode writes $45 = 5.
//   node tests/fpga-scld2r4.mjs watch   modes 1 to 6, one program each: CPU and DMA screen writes, hold, watch off and on, windows 2-7, a FILL running, both pictures, views; planted HOLD, HALF, TALL
//   node tests/fpga-scld2r4.mjs view    $58-$5A: scales, places (skipped runs, wraps), records cleared, $5A read back, the run counter; planted VIEWNOWAIT, VIEWNOCLR, CLRBOTH, NOSKIP, RUNKEEP
//   node tests/fpga-scld2r4.mjs speed   LDIR and DMA over the screen at 1x, 4x and 8x while the sweeps run, modes 2, 4 and 6: no write lost; planted CLRLATE
//   node tests/fpga-scld2r4.mjs order   a command, $83, $84, $47, $46, $5C, a video DMA and view writes right after stock writes, modes 2 and 6; planted NOFLUSH, DMAFLUSH; records written and views
//                                       changed while a redraw, or a frame's sweep held back by the engine, is due (r4-recwait); planted RECWAIT, FRWAIT
//   node tests/fpga-scld2r4.mjs lost    SC3 (fpga/SC3_BRIEF.md): CPU writes to video memory right after a clear, a scroll and a copy, beside the watch's sweep and a FILL, modes 2 and 4 at 1x, 4x and 8x;
//                                       with the watch on in modes 4 and 6, in each run of a cell and during a whole redraw (the longest wait is the redraw's time); planted VW_LOST
//   node tests/fpga-scld2r4.mjs basic   typed: *mode 1 to 6, PRINT INK, PLOT, DRAW, CIRCLE, LIST scroll, CLS, *mode 0: the pictures, video memory and the stock screen
// A clean run of each program passes and each planted fault is found. Exit 77 when a needed tool is missing.
"use strict";
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { availableParallelism } from 'node:os';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), RUN = ROOT + 'out/fpga/scld2r4/run/';
// jobs: [program, plants of that program]
const PARTS = {
  watch: [['r4-watch-1', ['PLANT_HOLD']], ['r4-watch-2', []], ['r4-watch-3', ['PLANT_HALF']], ['r4-watch-4', []], ['r4-watch-5', ['PLANT_TALL']], ['r4-watch-6', []]],
  view: [['r4-view-2', []], ['r4-view-3', ['PLANT_NOSKIP']], ['r4-view-6', ['PLANT_VIEWNOWAIT']], ['r4-view-records', ['PLANT_VIEWNOCLR', 'PLANT_CLRBOTH']], ['r4-view-run-3', []], ['r4-view-run-6', ['PLANT_RUNKEEP']]],
  speed: [['r4-speed', ['PLANT_CLRLATE']], ['r4-speed-4', []], ['r4-speed-6', []]],
  order: [['r4-order', ['PLANT_NOFLUSH', 'PLANT_DMAFLUSH']], ['r4-order-6', []], ['r4-recwait-2', ['PLANT_RECWAIT', 'PLANT_FRWAIT']], ['r4-recwait-6', []]],
  basic: [['r4-basic', []]],
  lost: [['r4-lost', ['PLANT_VW_LOST']], ['r4-lost-4', []], ['r4-lost-6', []]],
};
const part = process.argv[2];
if (!(part in PARTS)) { console.error('usage: node tests/fpga-scld2r4.mjs <' + Object.keys(PARTS).join('|') + '>'); process.exit(2); }
const only = process.argv[3];                      // a program of the part, for work on one (not a unit)
const { toolsOk } = await import('../fpga/sim/t80/lib.mjs');
if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
let failed = 0; const fail = (m) => { failed++; console.log('FAIL: ' + m); };
const t0 = Date.now();
const uc = spawnSync('node', ['fpga/ucasm.mjs'], { cwd: ROOT, encoding: 'utf8' }); if (uc.status !== 0) { console.log(uc.stdout + uc.stderr); process.exit(1); }
const { machineCheck } = await import('../fpga/sim/scld2/machine-check.mjs');
const S = await import('../fpga/sim/trace/scenarios-scld2.mjs');
const { reference, runAsync, check, benchOf } = machineCheck(RUN, part);
const region = part === 'basic' ? [0x4000, 0x5B00] : undefined;
// the bench may take longer than the simulator (the memory waits, a FILL, a redraw in modes 5 and 6)
const extra = 80;
// speed: the card's ceiling (without it $08 stays at 1x); basic: every port is the machine's own (the typed keys)
const speedArgs = part === 'speed' || part === 'lost' ? ['--speed', 8] : part === 'basic' ? ['--hdl-ports', 'all'] : [];
const tagOf = (name, plant) => (plant ? plant.toLowerCase() + '-' : '') + name;

// the references and the benches first (one after another), then the runs, several at once
const jobs = [];
for (const [name, plants] of PARTS[part]) {
  if (only && name !== only) continue;
  const js = reference(name);
  if (name.startsWith('r4-watch')) {
    const busy = S.R4_BUSY;
    for (const i of busy) if (!(js.ram[S.RESULTS - 0x4000 + i] & 0x80)) fail(name + ': result ' + i + ': the FILL was not running beside the pokes');
    if (!busy.length) fail(name + ': no $52 read beside a FILL');
  }
  if (name === 'r4-lost') {
    for (const i of S.LOST_BUSY) if (!(js.ram[S.RESULTS - 0x4000 + i] & 0x80)) fail('result ' + i + ': the FILL was not running after the video write (the CPU was held, or the FILL was over)');
    if (S.LOST_BUSY.length !== 6) fail('FILL reads: ' + S.LOST_BUSY.length);
  }
  for (const plant of ['', ...plants]) jobs.push({ name, plant, js });
}
for (const j of jobs) j.bench = await benchOf(j.plant);
const width = Math.max(1, Math.min(4, availableParallelism() >> 1));
let next = 0;
await Promise.all(Array.from({ length: width }, async () => {
  for (let j; (j = jobs[next++]);) {
    try { j.hw = await runAsync(j.bench, j.name, j.js.frames + extra, tagOf(j.name, j.plant), speedArgs); j.d = check(j.hw, j.js, region); } catch (e) { j.d = [e.message.slice(0, 300)]; }
    console.log(tagOf(j.name, j.plant) + ': run done, ' + Math.round((Date.now() - t0) / 1000) + ' s');
  }
}));

for (const { name, plant, hw, d } of jobs) {
  if (plant) {
    if (plant === 'PLANT_VW_LOST' && !d.some((x) => x.startsWith('video memory differs'))) fail('planted ' + plant + ': no difference in video memory (' + d.join('; ').slice(0, 200) + ')');
    else if (d.length) console.log('planted ' + plant + ': found (' + d[0].slice(0, 200) + ')'); else fail('planted ' + plant + ' was not found');
    continue;
  }
  if (d.length) { fail(name + ': ' + d.join('; ')); continue; }
  console.log(name + ': equal to JS (RAM, video memory, palette, pictures), no late lines, speed up to ' + hw.effMax);
  if (part === 'speed' && hw.effMax !== 3) fail(name + ': the 8x passes did not run at 8x (effective ' + hw.effMax + ')');
  if (part === 'lost') {
    const [n, max, n1, n4, n8] = hw.vhold;
    // at each speed: r4-lost, one for each of the 14 command cases and the 3 marked-cell writes (none beside a FILL); with the watch on, one for each run of a cell (2 in mode 4, 4 in mode 6) and one during a whole redraw
    const each = { 'r4-lost': 17, 'r4-lost-4': 3, 'r4-lost-6': 5 }[name];
    // the longest wait: a whole redraw with the CPU held is about 260,000 clocks in mode 4 and 530,000 in mode 6 (computed from the review)
    const bound = { 'r4-lost': 200000, 'r4-lost-4': 400000, 'r4-lost-6': 800000 }[name];
    if (!(n1 === each && n4 === each && n8 === each && n === 3 * each)) fail(name + ': held writes at 1x, 4x, 8x: ' + [n1, n4, n8].join(', ') + ' (all ' + n + '), expected ' + each + ' each');
    if (!(max <= bound)) fail(name + ': longest wait ' + max + ' machine clocks, over ' + bound);
    if (hw.lateCnt !== 0) fail(name + ': late_cnt ' + hw.lateCnt);
    console.log(name + ': held writes ' + n + ' (1x ' + n1 + ', 4x ' + n4 + ', 8x ' + n8 + '), longest wait ' + max + ' machine clocks (a frame is 469504)' + (max > 469504 ? ': ABOVE ONE FRAME' : ''));
  }
}
console.log((failed ? failed + ' FAILURES' : 'ok') + ' in ' + Math.round((Date.now() - t0) / 1000) + ' s');
process.exit(failed ? 1 : 0);
