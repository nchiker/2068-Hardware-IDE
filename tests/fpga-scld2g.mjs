// The SCLD 2 drawing commands on the FPGA (G1 to G4; docs/SCLD2_DRAWING_BRIEF.md), ours, MIT, against core/scld2.js version 3.
//   node tests/fpga-scld2g.mjs flip      $52 bit 5 on the board bench against JS; planted FLIPBIT
// A clean run passes and each planted fault is found. Exit 77 when a needed tool is missing.
"use strict";
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { have } from '../fpga/tools.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), OUT = ROOT + 'out/fpga/scld2g/';
const part = process.argv[2];
const PARTS = ['flip'];
if (!PARTS.includes(part)) { console.error('usage: node tests/fpga-scld2g.mjs <' + PARTS.join('|') + '>'); process.exit(2); }
if (!have('verilator')) { console.log('NOT RUN: Verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
let failed = 0; const fail = (m) => { failed++; console.log('FAIL: ' + m); };
const t0 = Date.now();
const exec = (exe, args) => spawnSync(exe, args.map(String), { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
// planted faults are built under the one plant lock
const locked = async (fn) => {
  const lock = spawn('flock', ['-w', '7200', '/home/charlie.day/Projects/2068-Hardware-IDE/out/.plant.lock', 'sh', '-c', 'echo got; cat']);
  await new Promise((res) => lock.stdout.once('data', res));
  try { await fn(); } finally { lock.stdin.end(); }
};
const assembleUcode = () => { const uc = exec(process.execPath, ['fpga/ucasm.mjs']); if (uc.status !== 0) { console.log(uc.stdout + uc.stderr); process.exit(1); } };

// runs machine programs on the board bench, each against JS version 3; plants: [PLANT_ name, program]
async function machine(programs, plants) {
  const { toolsOk } = await import('../fpga/sim/t80/lib.mjs');
  if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
  assembleUcode();
  const { machineCheck } = await import('../fpga/sim/scld2/machine-check.mjs');
  const M = machineCheck(OUT + part + '/', part, 3), refs = new Map(programs.map((n) => [n, M.reference(n)]));
  const one = async (name, plant, tag) => { const js = refs.get(name), hw = M.run(await M.benchOf(plant), name, js.frames + 10, tag); return M.check(hw, js); };
  for (const n of programs) { const d = await one(n, '', n); if (d.length) fail(n + ': ' + d.join('; ')); else console.log(n + ': results, records, video memory and palette equal to JS, no late lines'); }
  await locked(async () => {
    for (const [plant, name] of plants) {
      const d = await one(name, plant, plant.toLowerCase());
      if (d.length) console.log('planted ' + plant + ': found (' + d[0] + ')'); else fail('planted ' + plant + ' was not found');
    }
  });
}
if (part === 'flip') await machine(['g-flip'], [['PLANT_FLIPBIT', 'g-flip']]);
console.log((failed ? failed + ' FAILURES' : 'ok') + ' in ' + Math.round((Date.now() - t0) / 1000) + ' s');
process.exit(failed ? 1 : 0);
