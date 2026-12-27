// The screen watch, part 1 (fpga/SCREEN_LINK_REVIEW.md, F-231), ours, MIT. The whole machine with the SCLD 2 (the board bench, SCLD2_SIM) against core/scld2.js on the F9 fit: the results in RAM, video
// memory, palette, and the pictures of the marked steps, compared after two quiet frames with the watch still on. Video memory is filled with other bytes first, on the bench and in the reference.
//   node tests/fpga-scld2r4.mjs watch   modes 1 and 2: CPU and DMA screen writes, hold, watch off and on, windows 2-7, a FILL running, both pictures, views of 32 and more; planted HOLD
//   node tests/fpga-scld2r4.mjs speed   LDIR and DMA over the screen at 1x, 4x and 8x while the sweeps run: no write lost; planted CLRLATE
//   node tests/fpga-scld2r4.mjs order   a command, $83, $84, $47, $46, $5C and a video DMA right after stock writes; what *mode does; answers survive a flush; planted NOFLUSH, GOT, DMAFLUSH
//   node tests/fpga-scld2r4.mjs lost    SC3 (fpga/SC3_BRIEF.md): CPU writes to video memory right after a clear, a scroll and a copy, beside the watch's sweep and a FILL, modes 2 and 4 at 1x, 4x and 8x; planted VW_LOST
//   node tests/fpga-scld2r4.mjs basic   typed: *mode 2, PRINT INK, PLOT, DRAW, LIST, *mode 1, *mode 0: the pictures, video memory and the stock screen
// A clean run of each unit passes and each planted fault is found. Exit 77 when a needed tool is missing.
"use strict";
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), RUN = ROOT + 'out/fpga/scld2r4/run/';
// MEET makes the watch's start meet a $5C access (the start's own stay-away taken out): alone it must pass (R1-1 holds); with PLANT_GOT (R1-1 taken out) it must be found
const PARTS = { watch: ['PLANT_HOLD'], speed: ['PLANT_CLRLATE'], order: ['PLANT_NOFLUSH', 'PLANT_MEET,PLANT_GOT', 'PLANT_DMAFLUSH'], basic: [], lost: ['PLANT_VW_LOST'] };
const part = process.argv[2];
if (!(part in PARTS)) { console.error('usage: node tests/fpga-scld2r4.mjs <' + Object.keys(PARTS).join('|') + '>'); process.exit(2); }
const { toolsOk } = await import('../fpga/sim/t80/lib.mjs');
if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
let failed = 0; const fail = (m) => { failed++; console.log('FAIL: ' + m); };
const t0 = Date.now();
const uc = spawnSync('node', ['fpga/ucasm.mjs'], { cwd: ROOT, encoding: 'utf8' }); if (uc.status !== 0) { console.log(uc.stdout + uc.stderr); process.exit(1); }
const { machineCheck } = await import('../fpga/sim/scld2/machine-check.mjs');
const S = await import('../fpga/sim/trace/scenarios-scld2.mjs');
const { reference, run, check, benchOf } = machineCheck(RUN, part);
// lost: the reference runs the program's lab form (scenarios-scld2.mjs r4LostProgram)
const name = 'r4-' + part, js = reference(part === 'lost' ? name + '-lab' : name);
// lost: the stack is left out ($FE00 up): the table pointer an LDIR leaves there differs by the lab form's extra entries
const region = part === 'basic' ? [0x4000, 0x5B00] : part === 'lost' ? [0xF000, 0xFE00] : undefined;
const extra = 30;                                  // the bench may take longer than the simulator (the memory waits, a FILL)
// speed: the card's ceiling (without it $08 stays at 1x); basic: every port is the machine's own (the typed keys)
const speed = part === 'speed' || part === 'lost' ? ['--speed', 8] : part === 'basic' ? ['--hdl-ports', 'all'] : [];
const one = (bench, tag) => { const hw = run(bench, name, js.frames + extra, tag, speed); return { hw, d: check(hw, js, region) }; };
if (part === 'watch') for (const i of S.R4_BUSY) if (!(js.ram[S.RESULTS - 0x4000 + i] & 0x80)) fail('result ' + i + ': the FILL was not running beside the pokes');
if (part === 'watch' && !S.R4_BUSY.length) fail('no $52 read beside a FILL');
const clean = one(await benchOf(), name);
if (clean.d.length) fail(name + ': ' + clean.d.join('; ')); else console.log(name + ': equal to JS (RAM, video memory, palette, pictures), no late lines, speed up to ' + clean.hw.effMax);
if (part === 'speed' && clean.hw.effMax !== 3) fail('the 8x passes did not run at 8x (effective ' + clean.hw.effMax + ')');
if (part === 'lost') {
  const [n, max, n1, n4, n8] = clean.hw.vhold;
  for (const i of S.LOST_BUSY) if (!(js.ram[S.RESULTS - 0x4000 + i] & 0x80)) fail('result ' + i + ': the FILL was not running after the video write (the CPU was held, or the FILL was over)');
  if (S.LOST_BUSY.length !== 6) fail('FILL reads: ' + S.LOST_BUSY.length);
  if (!(n1 > 0 && n4 > 0 && n8 > 0)) fail('held writes at 1x, 4x, 8x: ' + [n1, n4, n8].join(', '));
  if (clean.hw.lateCnt !== 0) fail('late_cnt ' + clean.hw.lateCnt);
  console.log('held writes ' + n + ' (1x ' + n1 + ', 4x ' + n4 + ', 8x ' + n8 + '), longest wait ' + max + ' machine clocks (a frame is 469504)' + (max > 469504 ? ': ABOVE ONE FRAME' : ''));
}
if (part === 'order') {
  const d = one(await benchOf('PLANT_MEET'), 'meet-' + part).d;
  if (d.length) fail('a start that meets a $5C access: ' + d.join('; ')); else console.log('a start that meets a $5C access: equal to JS');
}
for (const plant of PARTS[part]) {
  let d;
  try { d = one(await benchOf(plant), plant.toLowerCase().replaceAll(',', '-') + '-' + part).d; } catch (e) { d = [e.message.slice(0, 300)]; }
  if (plant === 'PLANT_VW_LOST' && !d.some((x) => x.startsWith('video memory differs'))) fail('planted ' + plant + ': no difference in video memory (' + d.join('; ').slice(0, 200) + ')');
  else if (d.length) console.log('planted ' + plant + ': found (' + d[0].slice(0, 200) + ')'); else fail('planted ' + plant + ' was not found');
}
console.log((failed ? failed + ' FAILURES' : 'ok') + ' in ' + Math.round((Date.now() - t0) / 1000) + ' s');
process.exit(failed ? 1 : 0);
