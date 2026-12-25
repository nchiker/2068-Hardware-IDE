// The SCLD 2 drawing commands on the FPGA (G1 to G4; docs/SCLD2_DRAWING_BRIEF.md), ours, MIT, against core/scld2.js version 3.
//   node tests/fpga-scld2g.mjs engine    the colour rule and command 4's operations and outline on the engine bench (random sequences, modes 1-6); planted RECEQ
//   node tests/fpga-scld2g.mjs draw      boxes, lines, points, FILL, its stop and the writes that wait for it, from the Z80 on the board bench (modes 2 and 4); planted RECEQ
//   node tests/fpga-scld2g.mjs flip      $52 bit 5 on the board bench against JS; planted FLIPBIT
// A clean run passes and each planted fault is found. Exit 77 when a needed tool is missing.
"use strict";
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { have } from '../fpga/tools.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), OUT = ROOT + 'out/fpga/scld2g/';
const part = process.argv[2];
const PARTS = ['engine', 'draw', 'flip'];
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
  const one = async (name, plant, tag) => { const js = refs.get(name), hw = M.run(await M.benchOf(plant), name, js.frames + (part === 'draw' ? 60 : 10), tag); return M.check(hw, js); };      // draw: FILL on the board takes longer than the lab charges
  for (const n of programs) { const d = await one(n, '', n); if (d.length) fail(n + ': ' + d.join('; ')); else console.log(n + ': results, records, video memory and palette equal to JS, no late lines'); }
  await locked(async () => {
    for (const [plant, name] of plants) {
      const d = await one(name, plant, plant.toLowerCase());
      if (d.length) console.log('planted ' + plant + ': found (' + d[0] + ')'); else fail('planted ' + plant + ' was not found');
    }
  });
}
// ---- engine: the drawing commands against the lab, access by access ----
if (part === 'engine') {
  const { buildBoardBench } = await import('../fpga/sim/board/build.mjs');
  const { runRef, writeExpected, explain } = await import('../fpga/sim/scld2/engine-ref.mjs');
  const { drawSequence, fillSequence } = await import('../fpga/sim/scld2/draw-seq.mjs');
  assembleUcode();
  const files = ['fpga/sim/scld2/engine_top.v', 'fpga/rtl/scld2/scld2_engine.v', 'fpga/rtl/scld2/scld2_front.v', 'fpga/rtl/scld2/scld2_cover.v', 'fpga/rtl/scld2/scld2_pace.v', ...['', '_seq', '_rom', '_alu', '_mem', '_data', '_word', '_fill'].map((x) => 'fpga/rtl/scld2/scld2_mc' + x + '.v')];
  const bench = (plant = '') => buildBoardBench({ name: 'engine2-cover' + (plant ? '-' + plant : ''), top: 'engine_top', prefix: 'Vengine_top', files, cpp: 'fpga/sim/scld2/engine_bench.cpp', defines: ['COVER_RTL', ...(plant ? [plant] : [])], args: [] });
  mkdirSync(OUT, { recursive: true });
  const run = async (dir, plant, model) => exec((await bench(plant)).exe, [dir + 'seq.txt', dir + 'mem.bin', '--model', model, '--seed', 5, '--dump', dir + 'dump' + plant + '.bin']);
  const line = (r, head) => r.stdout.split('\n').find((l) => l.startsWith(head));
  for (const [seed, model, make, name] of [[1, 'A', drawSequence, 'unit1'], [2, 'B', drawSequence, 'unit2'], [3, 'A', fillSequence, 'fill3'], [4, 'B', fillSequence, 'fill4']]) {
    const dir = OUT + name + '/', { seq, count } = make(seed), ref = runRef(seq);
    writeExpected(ref, dir);
    const r = await run(dir, '', model), bad = line(r, 'FAIL');
    if (bad || r.status !== 0 || !r.stdout.includes('RESULT fails=0')) { fail('seed ' + seed + ': ' + (bad ?? 'the bench exited ' + r.status + ' ' + r.stderr.slice(-300))); if (bad) console.log(explain(seq, bad, dir + 'dump.bin')); }
    else console.log('seed ' + seed + ', model ' + model + ': ' + ref.commands.length + ' commands, no difference; ' + [...count].sort().map(([k, v]) => k + '=' + v).join(' '));
  }
  await locked(async () => {
    for (const [plant, dir] of [['PLANT_RECEQ', 'unit1'], ['PLANT_FILLGROW', 'fill3']]) {
      const p = await run(OUT + dir + '/', plant, 'A');
      if (p.status === 1 && line(p, 'FAIL')) console.log('planted ' + plant + ': found (' + line(p, 'FAIL') + ')'); else fail('planted ' + plant + ' was not found');
    }
  });
}
if (part === 'draw') await machine(['g-draw-2', 'g-draw-4'], [['PLANT_RECEQ', 'g-draw-2']]);
if (part === 'flip') await machine(['g-flip'], [['PLANT_FLIPBIT', 'g-flip']]);
console.log((failed ? failed + ' FAILURES' : 'ok') + ' in ' + Math.round((Date.now() - t0) / 1000) + ' s');
process.exit(failed ? 1 : 0);
