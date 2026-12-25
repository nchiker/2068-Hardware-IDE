// SCLD 2 rest plan R1 (fpga/SCLD2_REST_PLAN.md section 8), ours, MIT. The second picture, the camera and FLASH on the connected machine (the board bench with SCLD2_SIM), against core/scld2.js on the F9 fit.
// Video memory is filled with other bytes before every run, on the bench (--sc-fill) and in the reference, so both pictures hold something (nothing clears it at power-on: SC17).
//   node tests/fpga-scld2r1.mjs latch     $46 written at lines 38, 39, 40, with "with flip" off and on: the frames in which the picture changes; planted LATCH40, FLIPGATE
//   node tests/fpga-scld2r1.mjs camera    x and y of 0, 1, 7, -1, 175, 176, 177, 367, 368, 32767, -32768 in modes 1-4; planted WRAP192
//   node tests/fpga-scld2r1.mjs flash     both flash phases, 16 and 256 colours, with an offset, on both pictures; planted FLASHINV
//   node tests/fpga-scld2r1.mjs records   $5B/$5C round both pictures, the wrap, a mode write clears both, the other R1 registers read back; planted REC0
//   node tests/fpga-scld2r1.mjs draw1     the engine draws on picture 1, with command 6 and copy-from-picture; planted REC0
// A clean run of each unit passes and each planted fault is found. Exit 77 when a needed tool is missing.
"use strict";
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), RUN = ROOT + 'out/fpga/scld2r1/run/';
const PARTS = { latch: ['PLANT_LATCH40', 'PLANT_FLIPGATE'], camera: ['PLANT_WRAP192'], flash: ['PLANT_FLASHINV'], records: ['PLANT_REC0'], draw1: ['PLANT_REC0'] };
const part = process.argv[2];
if (!(part in PARTS)) { console.error('usage: node tests/fpga-scld2r1.mjs <' + Object.keys(PARTS).join('|') + '>'); process.exit(2); }
const { toolsOk } = await import('../fpga/sim/t80/lib.mjs');
if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
let failed = 0; const fail = (m) => { failed++; console.log('FAIL: ' + m); };
const t0 = Date.now();
const uc = spawnSync('node', ['fpga/ucasm.mjs'], { cwd: ROOT, encoding: 'utf8' }); if (uc.status !== 0) { console.log(uc.stdout + uc.stderr); process.exit(1); }
const { machineCheck } = await import('../fpga/sim/scld2/machine-check.mjs');
const { reference, run, check, benchOf } = machineCheck(RUN, part);
const NAMES = { latch: ['r1-latch'], camera: ['r1-camera-1', 'r1-camera-2', 'r1-camera-3', 'r1-camera-4'], flash: ['r1-flash'], records: ['r1-records'], draw1: ['r1-draw1'] }[part];
const refs = new Map(NAMES.map((n) => [n, reference(n)]));
for (const n of NAMES) {
  const js = refs.get(n), d = check(run(await benchOf(), n, js.frames + 10, n), js);
  if (d.length) fail(n + ': ' + d.join('; ')); else console.log(n + ': equal to JS (results, video memory, palette, pictures), no late lines');
}
const PROBE = { PLANT_LATCH40: 'r1-latch', PLANT_FLIPGATE: 'r1-latch', PLANT_WRAP192: 'r1-camera-2', PLANT_FLASHINV: 'r1-flash', PLANT_REC0: part === 'draw1' ? 'r1-draw1' : 'r1-records' };
for (const plant of PARTS[part]) {
  const n = PROBE[plant], js = refs.get(n), d = check(run(await benchOf(plant), n, js.frames + 10, plant.toLowerCase() + '-' + part), js);
  if (d.length) console.log('planted ' + plant + ': found (' + d[0] + ')'); else fail('planted ' + plant + ' was not found');
}
console.log((failed ? failed + ' FAILURES' : 'ok') + ' in ' + Math.round((Date.now() - t0) / 1000) + ' s');
process.exit(failed ? 1 : 0);
