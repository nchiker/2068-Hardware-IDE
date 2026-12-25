// The SCLD 2 drawing commands on the FPGA (G1 to G4; docs/SCLD2_DRAWING_BRIEF.md), ours, MIT, against core/scld2.js version 3.
//   node tests/fpga-scld2g.mjs engine    the colour rule and command 4's operations and outline on the engine bench (random sequences, modes 1-6); FILL's time on the brief's zigzag and snake, and command 0
//                                        at 20 points of one FILL (whole cells, in order, records, answer 2); planted RECEQ, FILLGROW, FILLONEWAY, FILLLONG, FILLNOBITS, FILLHALF

//   node tests/fpga-scld2g.mjs draw      boxes, lines, points, FILL, its stop and the writes that wait for it, from the Z80 on the board bench (modes 2 and 4); planted RECEQ
//   node tests/fpga-scld2g.mjs flip      $52 bit 5 on the board bench against JS; planted FLIPBIT
// A clean run passes and each planted fault is found. Exit 77 when a needed tool is missing.
"use strict";
import { mkdirSync, readFileSync } from 'node:fs';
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
  const { drawSequence, fillSequence, pictureSequence } = await import('../fpga/sim/scld2/draw-seq.mjs');
  assembleUcode();
  const files = ['fpga/sim/scld2/engine_top.v', 'fpga/rtl/scld2/scld2_engine.v', 'fpga/rtl/scld2/scld2_front.v', 'fpga/rtl/scld2/scld2_cover.v', 'fpga/rtl/scld2/scld2_pace.v', ...['', '_seq', '_rom', '_alu', '_mem', '_data', '_word', '_fill'].map((x) => 'fpga/rtl/scld2/scld2_mc' + x + '.v')];
  const MICRO = ['PLANT_FILLONEWAY', 'PLANT_FILLLONG', 'PLANT_FILLNOBITS'];      // planted in the microprogram: the bench loads ucasm.mjs's planted hex files
  const hexOf = (plant) => (MICRO.includes(plant) ? [`UCODE_HEX="out/fpga/engine2/ucode-${plant}.hex"`, `UCODE_HEX_B="out/fpga/engine2/ucode-${plant}_b.hex"`] : []);
  const bench = (plant = '') => buildBoardBench({ name: 'engine2-cover' + (plant ? '-' + plant : ''), top: 'engine_top', prefix: 'Vengine_top', files, cpp: 'fpga/sim/scld2/engine_bench.cpp', defines: ['COVER_RTL', ...(plant ? [plant, ...hexOf(plant)] : [])], args: [] });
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
  // ---- FILL on the brief's pictures, memory answering at once ----
  const prepare = (name, mode, picture, opts) => {
    const dir = OUT + name + '/', p = pictureSequence(mode, picture, opts);
    writeExpected(runRef(p.seq, { mem: p.mem }), dir);
    return dir;
  };
  const pictureRun = async (dir, plant, extra = []) => exec((await bench(plant)).exe, [dir + 'seq.txt', dir + 'mem.bin', '--model', 'A', '--cmds', '--dump', dir + 'dump' + plant + '.bin', ...extra]);
  const clocksOf = (r) => Number((r.stdout.match(/cmd=12 mode=\d+ P=\d+ R=(\d+)/) ?? [])[1] ?? NaN);
  // The time: FILL charges no slots, so nothing else would tell a FILL that has become many times slower. The limits are about 20 % over what was measured (5.79 M and 6.39 M clocks; the lab: 1.16 M and 2.10 M).
  const LIMITS = { zigzag: 7000000, 'snake of columns': 7700000 };
  const times = {};
  for (const [picture, limit] of Object.entries(LIMITS)) {
    const dir = times[picture] = prepare('time-' + picture.split(' ')[0], 2, picture), r = await pictureRun(dir, ''), clocks = clocksOf(r);
    if (line(r, 'FAIL') || r.status !== 0) fail(picture + ': ' + (line(r, 'FAIL') ?? r.stderr.slice(-300)));
    else if (!(clocks <= limit)) fail(picture + ', mode 2: ' + clocks + ' clocks, the limit is ' + limit);
    else console.log(picture + ', mode 2: no difference; ' + clocks + ' clocks (limit ' + limit + ')');
  }
  const long = prepare('long', 6, 'comb');                               // the maps of 512 x 384 end where bank 62 begins (the bench compares all video memory); the comb reaches row 383 after row 0
  { const r = await pictureRun(long, ''); if (line(r, 'FAIL') || r.status !== 0) fail('comb, mode 6: ' + (line(r, 'FAIL') ?? r.stderr.slice(-300))); else console.log('comb, mode 6: no difference; ' + clocksOf(r) + ' clocks'); }
  // ---- command 0 at 20 points of one FILL (brief 12) ----
  // Every cell wholly as before or wholly as the finished FILL leaves it, those finished being the first ones in paint order; nothing else written (but the maps); answer 2 while a cell is left.
  const MODE = 2, COLS = 32, ROWS = 24, VRAM = 524288, MAPS = [56 * 8192, 62 * 8192];
  const stopRun = async (plant, stop, fill = true) => {
    const dir = prepare('stop-' + stop + (fill ? '' : '-none'), MODE, 'room', { stop, fill }), r = await pictureRun(dir, plant, ['--free', '--dumpall']);
    if (line(r, 'FAIL') || r.status !== 0) throw new Error(line(r, 'FAIL') ?? r.stderr.slice(-300));
    return { dump: readFileSync(dir + 'dump' + plant + '.bin'), answer: Number((r.stdout.match(/READ 57 (\d+)/) ?? [])[1]), clocks: clocksOf(r) };
  };
  const cellOf = (d, c) => { const out = []; for (let y = 0; y < 8; y++) out.push(...d.subarray(((c / COLS | 0) * 8 + y) * 256 + (c % COLS) * 8, ((c / COLS | 0) * 8 + y) * 256 + (c % COLS) * 8 + 8)); out.push(...d.subarray(VRAM + c * 3, VRAM + c * 3 + 3)); return Buffer.from(out); };
  const stops = async (plant) => {
    const none = await stopRun(plant, 0, false), done = await stopRun(plant, 0), seen = { unchanged: 0, part: 0, finished: 0 };
    const changed = [...Array(COLS * ROWS).keys()].filter((c) => !cellOf(none.dump, c).equals(cellOf(done.dump, c)));
    for (let i = 1; i <= 20; i++) {
      const at = Math.round(done.clocks * i / 21), s = await stopRun(plant, at);
      let painted = 0, rest = false;
      for (let c = 0; c < COLS * ROWS; c++) {
        const is = cellOf(s.dump, c), old = is.equals(cellOf(none.dump, c)), fin = is.equals(cellOf(done.dump, c));
        if (!old && !fin) return { wrong: 'stop at clock ' + at + ': cell ' + (c % COLS) + ', ' + (c / COLS | 0) + ' is neither old nor finished' };
        if (old && fin) continue;
        if (fin && rest) return { wrong: 'stop at clock ' + at + ': cell ' + (c % COLS) + ', ' + (c / COLS | 0) + ' is painted after one that is not' };
        if (old) rest = true; else painted++;
      }
      for (let a = 256 * 192; a < s.dump.length; a++) if (s.dump[a] !== none.dump[a] && !(a >= MAPS[0] && a < MAPS[1]) && !(a >= VRAM && a < VRAM + COLS * ROWS * 3)) return { wrong: 'stop at clock ' + at + ': byte ' + a + ' of the dump changed' };
      if (painted < changed.length ? s.answer !== 2 : s.answer !== 1 && s.answer !== 2) return { wrong: 'stop at clock ' + at + ': answer ' + s.answer + ' with ' + painted + ' of ' + changed.length + ' cells painted' };
      seen[painted === 0 ? 'unchanged' : painted < changed.length ? 'part' : 'finished']++;
    }
    return { seen, cells: changed.length };
  };
  { const got = await stops('');
    if (got.wrong) fail(got.wrong);
    else if (got.seen.unchanged < 1 || got.seen.part < 5) fail('the 20 stops do not cover spread and paint: ' + JSON.stringify(got.seen));
    else console.log('20 stops of one FILL of ' + got.cells + ' cells: whole cells in order, answer 2; ' + JSON.stringify(got.seen)); }
  // ---- the planted faults ----
  await locked(async () => {
    for (const [plant, dir] of [['PLANT_RECEQ', 'unit1'], ['PLANT_FILLGROW', 'fill3'], ['PLANT_FILLONEWAY', 'fill3']]) {
      const p = await run(OUT + dir + '/', plant, 'A');
      if (p.status === 1 && line(p, 'FAIL')) console.log('planted ' + plant + ': found (' + line(p, 'FAIL') + ')'); else fail('planted ' + plant + ' was not found');
    }
    const l = await pictureRun(long, 'PLANT_FILLLONG');
    if (l.status === 1 && line(l, 'FAIL')) console.log('planted PLANT_FILLLONG: found (' + line(l, 'FAIL') + ')'); else fail('planted PLANT_FILLLONG was not found');
    const n = await pictureRun(times.zigzag, 'PLANT_FILLNOBITS', ['--free', '--hang', 3 * LIMITS.zigzag]), slow = clocksOf(n);
    if (slow > LIMITS.zigzag || line(n, 'FAIL hang')) console.log('planted PLANT_FILLNOBITS: found (' + (slow || 'over ' + 3 * LIMITS.zigzag) + ' clocks)'); else fail('planted PLANT_FILLNOBITS was not found: ' + slow + ' clocks ' + (line(n, 'FAIL') ?? ''));
    const half = await stops('PLANT_FILLHALF');
    if (half.wrong) console.log('planted PLANT_FILLHALF: found (' + half.wrong + ')'); else fail('planted PLANT_FILLHALF was not found');
  });
}
if (part === 'draw') await machine(['g-draw-2', 'g-draw-4'], [['PLANT_RECEQ', 'g-draw-2']]);
if (part === 'flip') await machine(['g-flip'], [['PLANT_FLIPBIT', 'g-flip']]);
console.log((failed ? failed + ' FAILURES' : 'ok') + ' in ' + Math.round((Date.now() - t0) / 1000) + ' s');
process.exit(failed ? 1 : 0);
