// Engine core measurement (fpga/ENGINE_BRIEF.md): the SCLD 2 drawing engine core in Verilog against core/scld2.js. One unit a part: node tests/fpga-engine.mjs <ref | unit | plant>.
//
// ref (Node, seconds): the reference side. core/scld2.js (unmodified, stub bus) run twice gives the same expected file; P = ceil(252 * tally / 125) for every command (the runner throws otherwise); the generator
// rules of 6.1 hold (accesses at least 12 clocks apart, the first $52 or $55 access 140 clocks after a mode write, $58/$59 only right after a mode write); every class of work occurs at least 5 times; the seven
// full-screen rows of tests/engine-time.mjs give their busy values.
"use strict";
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { generate, classCounts, classify, fullRows, FULL_ROWS, REG, passRuleApplies, planted, handCases, tightShapes, m4Cases, m4PlantNames, lookCases } from '../fpga/sim/scld2/engine-seq.mjs';
import { runRef, ticksOf, writeExpected, explain } from '../fpga/sim/scld2/engine-ref.mjs';
import { have } from '../fpga/tools.mjs';
import { buildBoardBench } from '../fpga/sim/board/build.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const part = process.argv[2];
const PARTS = ['ref', 'unit', 'plant', 'ucasm'];
// the command kinds the RTL built so far runs (part 1: 1 and 4; part 2: 1, 2, 4, 5; part 3: every kind)
const KINDS = [1, 2, 4, 5, 7, 8];
const PLANTS = ['EDGE', 'NIBBLE', 'CLIP', 'COVER', 'RECORD', 'PACE', 'TALLY', 'REFUSE', 'NOWAIT', 'SET', 'DIR', 'MERGE', 'CURSOR', 'RECCOPY', 'STOP', 'LINE', 'STOCK', 'CACHE'];
// The engine is the microcoded core (C0, 2026-12: the old engine and its ifdefs are gone; unit and plant were unit2 and plant2).
const E2 = part === 'unit' || part === 'plant';
const RTL2 = ['fpga/sim/scld2/engine_top.v', 'fpga/rtl/scld2/scld2_engine.v', 'fpga/rtl/scld2/scld2_front.v', 'fpga/rtl/scld2/scld2_cover.v', 'fpga/rtl/scld2/scld2_pace.v', ...['', '_seq', '_rom', '_alu', '_mem', '_data', '_word', '_fill'].map((x) => `fpga/rtl/scld2/scld2_mc${x}.v`)];
const M4KINDS = [3, 6, 10, 11, 12, 13, 14];                             // M4: the new kinds whose programs exist (the generator's option m4; M4-5 adds 11)
const PLANTS2 = [...PLANTS, ...m4PlantNames, 'COVROW', 'COVRUN', 'ROWSRC', 'ROWDST'];   // M3b: the 18; M4-4: the eight of the letter and the questions; F-211: the row and run queries
const MICRO_PLANTS = new Set(['CLIP', 'RECORD', 'DIR', 'RECCOPY', 'COVER', 'MERGE', 'CURSOR', 'LINE', 'STOCK', 'CACHE', 'LCOVER', 'POINTQ', 'KEEP', 'GRABOUT', 'ROWSRC', 'ROWDST']);          // faults in the program: a separate hex (ucode-PLANT_NAME.hex), the rest are ifdefs
const SUB2 = process.env.E2SUB ? JSON.parse(process.env.E2SUB) : (E2 ? { m4: M4KINDS } : {}), in2 = SUB2.kinds ? (mode, cmd) => SUB2.modes.includes(mode) && SUB2.kinds.includes(cmd) : null;      // M3b: unit2 runs everything; E2SUB narrows it for development only
if (!PARTS.includes(part)) { console.error('usage: node tests/fpga-engine.mjs <' + PARTS.join('|') + '>'); process.exit(2); }
let failed = 0;
const fail = (m) => { failed++; console.log('FAIL: ' + m); };
const SEEDS = [1, 2, 3];
const EVERY_ROW_CLOCKS = 30000;                       // F-211: the look cases' copy of 256 x 64 with a window in its last column on every row
const t0 = Date.now();

if (part === 'ref') {
  const sha = (res) => createHash('sha256').update(res.lines.join('\n')).digest('hex');
  const total = new Map();
  let held = 0, commands = 0;
  for (const seed of SEEDS) {
    const seq = generate(seed);
    const a = runRef(seq), b = runRef(seq);
    if (sha(a) !== sha(b)) fail(`seed ${seed}: the reference run twice gives different expected files`);
    held += a.totals.waits; commands += a.commands.length;
    // generator rules (checked on the reference's own presented and performed clocks)
    let lastMode = -1e9, modePending = false, sinceMode = false;
    seq.items.forEach((it, i) => {
      const ac = a.accesses[i];
      if (it.gap < 12) fail(`seed ${seed}: access ${i} is ${it.gap} clocks after the previous one (under 12)`);
      if (it.op === 'W' && it.reg === REG.mode) { lastMode = ac.performed; modePending = true; }
      else if ((it.reg === REG.command || it.reg === REG.rdata) && ac.presented < lastMode + 140 && lastMode > 0) fail(`seed ${seed}: access ${i} (reg ${it.reg.toString(16)}) only ${ac.presented - lastMode} clocks after a mode write`);
      if (it.op === 'W' && (it.reg === REG.left || it.reg === REG.top) && !modePending) fail(`seed ${seed}: $58/$59 written at access ${i} not right after a mode write`);
      if (it.op === 'W' && (it.reg === REG.command || it.reg === REG.drawn)) modePending = false;
    });
    for (const [k, v] of classCounts(seq)) total.set(k, (total.get(k) ?? 0) + v);
  }
  total.set('held (waits)', held);
  const need = ['odd-first', 'odd-last', 'covered-clip', 'covered-copy', 'rec-fill', 'rec-copy', 'copy-fwd-same', 'copy-back-same', 'copy-up', 'copy-down', 'copy-pixel', 'copy-from', 'scroll-rows>=cells', 'line-stop-x', 'line-stop-y', 'line-area', 'line-over', 'line-inverse', 'line-keep', 'held (waits)'];
  for (const cmd of [1, 2, 4, 5, 7, 8]) for (let m = 1; m <= 6; m++) need.push(`cmd${cmd}-m${m}`);
  for (const k of need) if ((total.get(k) ?? 0) < 5) fail(`class ${k} occurs only ${total.get(k) ?? 0} times in seeds ${SEEDS.join(',')}`);
  console.log(`${SEEDS.length} seeds, ${commands} commands, ${need.length} classes each at least 5 times (smallest: ${Math.min(...need.map((k) => total.get(k) ?? 0))}), ${held} held accesses`);
  // the seven hand rows: their slots and busy as in tests/engine-time.mjs
  const fr = fullRows(), res = runRef(fr);
  FULL_ROWS.forEach(([name, , , slots], i) => {
    const c = res.commands.filter((x) => !x.refused && x.cmd !== 0)[i];
    if (!c || c.tally !== slots || c.P !== ticksOf(slots)) fail(`${name}: tally ${c?.tally} P ${c?.P}, wanted ${slots} and ${ticksOf(slots)}`);
  });
  console.log('seven full-screen rows: tally and busy ticks as tests/engine-time.mjs');
  // M4 (brief 6): the new kinds' sequences. The default sequences above never contain them (generate's option m4 is off); with it on, every kind occurs, P is ceil(252 * tally / 125) (runRef throws otherwise)
  // and the tally is the slot count of the reference's own charge: a letter 8 * (4 or 2 words) * (2 with OVER), a cell question 64, a point question 1, each or 0 when nothing is drawn or asked inside the box.
  {
    const seq = generate(1, { m4: M4KINDS }), res = runRef(seq), cc = classCounts(seq), cc2 = classCounts(generate(2, { m4: M4KINDS })), g = (m) => (m === 2 || m === 4 || m === 6 ? 4 : 2);
    for (const k of ['letter', 'letter-over', 'letter-keep', 'letter-inverse', 'cell-q', 'point-q', 'cell-q-out', 'point-q-out', 'grab', 'grab-edge', 'cursor-refused', 'cursor-full', 'cursor-scroll', 'cursor-wrap', 'cursor-draw', 'keyed', 'keyed-256', 'screen-q']) if ((cc.get(k) ?? 0) + (cc2.get(k) ?? 0) < 4) fail(`class ${k} occurs only ${(cc.get(k) ?? 0) + (cc2.get(k) ?? 0)} times in the M4 sequences of seeds 1 and 2`);
    let n = 0, drawn = 0;
    for (const d of seq.cmds) {
      if (![10, 11, 12, 13, 14].includes(d.cmd)) continue;                              // command 3's tally (a letter and perhaps a scroll) is the bench's to compare
      const c = res.commands.find((x) => x.item === d.item); n++;
      const want = d.cmd === 10 ? [0, 8 * g(d.mode) * (d.p28 & 2 ? 2 : 1)] : d.cmd === 12 ? [0, 1] : d.cmd === 14 ? [0] : d.cmd === 11 ? Array.from({ length: 257 }, (_, i) => 128 + i) : [0, 64];
      if (!want.includes(c.tally)) fail(`M4 command at access ${d.item} (kind ${d.cmd}, mode ${d.mode}): tally ${c.tally}, expected one of ${want.join(' or ')}`); else if (c.tally) drawn++;
    }
    const hand = runRef(m4Cases());
    console.log(`M4 sequence of seed 1: ${n} letters and questions (${drawn} with work), classes and tallies as the reference charges; hand cases ${hand.commands.length} commands`);
  }
}

const bench = (name, defines = []) => buildBoardBench({ name, top: 'engine_top', prefix: 'Vengine_top', files: RTL2, cpp: 'fpga/sim/scld2/engine_bench.cpp', defines, args: [] });
// at most `n` of the jobs at once (a Verilator build takes about 1 GB or more: all the plants at once ran a 15 GB machine out of memory, 2026-12-20)
const pool = async (items, n, fn) => { let next = 0; await Promise.all(Array.from({ length: n }, async () => { while (next < items.length) await fn(items[next++]); })); };
const runExe = (exe, args) => new Promise((res) => { const c = spawn(exe, args, { cwd: ROOT }); let out = ''; c.stdout.on('data', (d) => (out += d)); c.stderr.on('data', (d) => (out += d)); c.on('close', (code) => res({ code, out })); });
const prep = (dir, seq) => { const r = runRef(seq); writeExpected(r, dir); return r; };

if (part === 'unit' || part === 'plant') {
  if (!have('verilator')) { console.log('NOT RUN: Verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
}
if (E2) {                                                    // the program first: out/fpga/engine2/ucode.hex and one ucode-PLANT_NAME.hex per microcode plant
  const r = await runExe(process.execPath, ['fpga/ucasm.mjs']);
  console.log(r.out.trim());
  if (r.code !== 0) { fail('the microassembler refused the program'); process.exit(1); }
  if (part === 'plant') { const c = await runExe(process.execPath, ['fpga/sim/scld2/cross_program.mjs']); console.log(c.out.trim()); if (c.code !== 0) { fail('the crossing copy was not built'); process.exit(1); } }
}
if (part === 'unit') {
  const b = await bench(E2 ? 'engine2' : 'engine');
  console.log('bench ' + (b.built ? 'built' : 'up to date'));
  const OUT = E2 ? 'out/fpga/engine2/' : 'out/fpga/engine/', GEN = E2 ? SUB2 : { kinds: KINDS };
  const seed = +(process.env.E2SEED ?? 1), dir = ROOT + OUT + 'unit' + seed + '/';
  const seq = generate(seed, GEN);
  const ref = prep(dir, seq);
  const real = seq.cmds.filter((d) => d.cmd !== 0);
  // a second seed (mid-step review I7): the same sequence rules, model B (random stalls), run alongside the first seed's three models
  const dir2 = ROOT + OUT + 'unit2/', seq2 = generate(+(process.env.E2SEED2 ?? 2), GEN), ref2 = prep(dir2, seq2);
  const run2 = runExe(b.exe, [dir2 + 'seq.txt', dir2 + 'mem.bin', '--model', 'B', '--seed', '9', '--dump', dir2 + 'dump.bin']);
  // the hand cases (the seven full-screen rows of tests/engine-time.mjs; the mid-step review's reset colours, stop and mode-write cases), model A: no difference
  const hands = [['full rows', fullRows(in2)], ['hand cases', handCases(in2)], ...(E2 && !SUB2.kinds ? [['M4 hand cases', m4Cases()]] : [])].map(([name, s], i) => { const hd = ROOT + OUT + 'hand' + i + '/'; prep(hd, s); return [name, s, hd]; });
  const handRuns = Promise.all(hands.map(([, , hd]) => runExe(b.exe, [hd + 'seq.txt', hd + 'mem.bin', '--model', 'A', '--dump', hd + 'dump.bin'])));
  const runs = await Promise.all(['A', 'B', 'C'].map((model) => runExe(b.exe, [dir + 'seq.txt', dir + 'mem.bin', '--model', model, '--seed', '5', '--stats', '--cmds', '--dump', dir + 'dump-' + model + '.bin'])));
  (await handRuns).forEach((r, i) => { const [name, s, hd] = hands[i], bad = r.out.split('\n').find((l) => l.startsWith('FAIL'));
    if (bad || r.code !== 0) { fail(`${name}: ${bad ?? 'the bench exited ' + r.code}`); if (bad) console.log(explain(s, bad, hd + 'dump.bin')); } else console.log(`${name}: ${s.cmds.length} commands, no difference`); });
  if (E2) {                                                // the tight 256-colour copy shapes (mid review I2): the model A pass rule applies and no clock may be added
    const ts = tightShapes(), td = ROOT + OUT + 'tight/'; prep(td, ts);
    const r = await runExe(b.exe, [td + 'seq.txt', td + 'mem.bin', '--model', 'A', '--cmds', '--dump', td + 'dump.bin']), lines = r.out.split('\n');
    if (r.code !== 0 || !lines.includes('RESULT fails=0')) fail('tight shapes: ' + (lines.find((l) => l.startsWith('FAIL')) ?? 'the bench exited ' + r.code));
    const real2 = ts.cmds.filter((d) => d.cmd !== 0); let n = 0, bad = 0, worst = '';
    for (const l of lines) { const mm = l.match(/^CMD (\d+) cmd=(\d+) mode=(\d+) P=(\d+) R=(\d+) tally=(\d+) late=(\d)/); if (!mm) continue; const d = real2[+mm[1]]; if (!d) continue; n++;
      if (+mm[7]) { bad++; fail(`tight shape ${mm[1]} is late: P ${mm[4]} R ${mm[5]}`); }       // R above P (the second shape has P 242: under the pass rule's 256, but its margin is what is tested)
      worst += ` [P ${mm[4]} R ${mm[5]}]`; }
    console.log(`tight copy shapes (window 1, 256 colours): ${n} commands, ${bad} late;${worst}`);
  }
  if (E2) {                                                // F-211: copies past open windows against the lab, and the rows no window crosses must go faster
    const lk = lookCases(), ld = ROOT + OUT + 'look/', res = prep(ld, lk);
    const r = await runExe(b.exe, [ld + 'seq.txt', ld + 'mem.bin', '--model', 'A', '--cmds', '--dump', ld + 'dump.bin']), lines = r.out.split('\n'), bad = lines.find((l) => l.startsWith('FAIL'));
    if (bad || r.code !== 0 || !lines.includes('RESULT fails=0')) { fail('look cases: ' + (bad ?? 'the bench exited ' + r.code)); if (bad) console.log(explain(lk, bad, ld + 'dump.bin')); }
    else {
      const real = lk.cmds.filter((d) => d.cmd !== 0).length, clocks = new Map(lines.map((l) => l.match(/^CMD (\d+) .* R=(\d+)/)).filter(Boolean).map((m) => [+m[1], +m[2]]));
      const [few, all] = [clocks.get(real - 2), clocks.get(real - 1)];
      console.log(`look cases: ${res.commands.length} commands, no difference; a copy with 1 row in 8 crossed takes ${few} clocks, with every row crossed ${all}`);
      if (!(few < 0.85 * all)) fail(`look cases: the rows no window crosses are not faster (${few} against ${all} clocks)`);
      // the crossed rows go in runs (C2): 23,074 clocks as built, 58,274 cell by cell (C1)
      if (!(all < EVERY_ROW_CLOCKS)) fail(`look cases: the copy with every row crossed takes ${all} clocks, the limit is ${EVERY_ROW_CLOCKS}`);
    }
  }
  const table = [];
  ['A', 'B', 'C'].forEach((model, i) => {
    const r = runs[i], lines = r.out.split('\n');
    const bad = lines.filter((l) => l.startsWith('FAIL'));
    if (bad.length || r.code !== 0 || !lines.includes('RESULT fails=0')) { fail(`model ${model}: ${bad[0] ?? 'the bench exited ' + r.code}`); if (bad[0]) console.log(explain(seq, bad[0], dir + 'dump-' + model + '.bin')); return; }
    console.log(`model ${model}: ${ref.commands.length} commands, no difference; ${lines.find((l) => l.startsWith('LATE'))}`);
    { const d14 = lines.find((l) => l.startsWith('D14')); console.log(`model ${model}: D14 ${d14 ? d14.slice(4) : 'no held status reads'} (the bound is 64)`); }
    if (model === 'A') {
      // the pass rule (brief 4.6): kinds 1, 2, 4, 5 with P >= 256, at least 8 destination words a row on average, no covered cell in the box: R <= P
      let applies = 0, bad2 = 0;
      for (const l of lines) { const m = l.match(/^CMD (\d+) cmd=(\d+) mode=(\d+) P=(\d+) R=(\d+) tally=(\d+) late=(\d)/); if (!m) continue; const d = real[+m[1]]; if (!d) continue;
        if (passRuleApplies(d, +m[4])) { applies++; if (+m[7]) { bad2++; if (bad2 <= 5) fail(`model A pass rule: command ${m[1]} (kind ${m[2]}, mode ${m[3]}) P ${m[4]} R ${m[5]}`); } } }
      console.log(`model A pass rule: ${applies} commands to which it applies, ${bad2} late`);
      // I8: per kind, how many commands had P compared exactly (run fell before busy) and the split of the late ones
      const per = new Map();
      for (const l of lines) { const m = l.match(/^CMD (\d+) cmd=(\d+) mode=(\d+) P=(\d+) R=(\d+) tally=(\d+) late=(\d)/); if (!m) continue; const d = real[+m[1]]; if (!d) continue;
        const e = per.get(+m[2]) ?? { n: 0, work: 0, exact: 0, empty: 0, covered: 0, pixel: 0, narrow: 0, other: 0 }; e.n++; if (+m[6] > 0) e.work++;
        if (!+m[7]) e.exact++;
        else if (!+m[6]) e.empty++;
        else { const tags = classify(d, { windows: d.windowsAt ?? seq.windowsModel.windows }, d.view); if (tags.some((t) => t.startsWith('covered'))) e.covered++; else if (tags.includes('copy-pixel')) e.pixel++; else if (+m[4] < 256) e.narrow++; else e.other++; }
        per.set(+m[2], e); }
      console.log('P compared exactly (on time) and the late ones, by kind: ' + [...per].sort((a, b) => a[0] - b[0]).map(([k, e]) => `kind ${k}: ${e.n} commands (${e.work} with work), ${e.exact} exact, late ${e.n - e.exact} (empty ${e.empty}, covered ${e.covered}, pixel path ${e.pixel}, small P ${e.narrow}, other ${e.other})`).join('; '));
      // F-87 (M3a): "write to the first request" (brief 5.3, at most 64): clocks from the command write to the first memory request, per kind, over the commands that made one (model A)
      const firsts = new Map();
      for (const l of lines) { const m = l.match(/^CMD \d+ cmd=(\d+) mode=(\d+) .* first=(-?\d+)/); if (!m || +m[3] < 0) continue; const k = `kind ${m[1]} mode ${m[2]}`; (firsts.get(k) ?? firsts.set(k, []).get(k)).push(+m[3]); }
      if (firsts.size) console.log('write to the first request (clocks, model A; n min median max): ' + [...firsts].sort().map(([k, v]) => { v.sort((x, y) => x - y); return `${k}: ${v.length} ${v[0]} ${v[v.length >> 1]} ${v[v.length - 1]}`; }).join('; '));
      // M4 (F-125): letters are expected to be later than the pace (D11, printed); a fail is R > 2P + 256 (a broken loop). Questions and grabs are reported
      { const worst = new Map(); let bad3 = 0;
        for (const l of lines) { const m = l.match(/^CMD (\d+) cmd=(\d+) mode=(\d+) P=(\d+) R=(\d+) tally=(\d+)/); if (!m || +m[2] !== 10 || !+m[6]) continue; const k = `mode ${m[3]}${real[+m[1]]?.p28 & 2 ? ' OVER' : ''}`, P = +m[4], R = +m[5];
          const e = worst.get(k) ?? { n: 0, p: P, r: 0 }; e.n++; if (R > e.r) { e.r = R; e.p = P; } worst.set(k, e); if (R > 2 * P + 256) { bad3++; if (bad3 <= 5) fail(`letter: R ${R} over 2P + 256 (P ${P}, mode ${m[3]})`); } }
        console.log('D11, letters later than the pace (model A; worst R and its P, clocks): ' + [...worst].sort().map(([k, e]) => `${k}: ${e.n} letters, R ${e.r}, P ${e.p}`).join('; ')); }
      const live = [...per.values()].reduce((a, e) => a + e.work, 0);
      const all = [...per.values()].reduce((a, e) => a + e.n, 0); console.log(`boxes with work: ${live} of ${all} commands (${Math.round(100 * live / all)}%)`);
      
      const cc = classCounts(seq); for (const [k, v] of classCounts(seq2)) cc.set(k, (cc.get(k) ?? 0) + v); const want = ['odd-first', 'odd-last', 'covered-clip', 'covered-copy', 'rec-fill', 'rec-copy', 'copy-fwd-same', 'copy-back-same', 'copy-up', 'copy-down', 'copy-pixel', 'copy-from', 'scroll-rows>=cells', 'line-stop-x', 'line-stop-y', 'line-area', 'line-over', 'line-keep'];
      const thin = want.filter((k) => (cc.get(k) ?? 0) < 3);
      console.log('classes on the unit sequences (seeds 1 and 2): ' + want.map((k) => k + '=' + (cc.get(k) ?? 0)).join(' '));
      if (thin.length) fail('classes under 3 on the unit sequence: ' + thin.join(', '));
    }
    for (const l of lines) if (l.startsWith('STAT')) table.push(model + ' ' + l);
  });
  { const r = await run2, bad = r.out.split('\n').find((l) => l.startsWith('FAIL'));
    if (bad || r.code !== 0 || !r.out.includes('RESULT fails=0')) { fail('seed 2, model B: ' + (bad ?? 'the bench exited ' + r.code)); if (bad) console.log(explain(seq2, bad, dir2 + 'dump.bin')); }
    else console.log(`seed 2, model B: ${ref2.commands.length} commands, no difference`); }
  console.log('throughput table (clocks a slot; paced rate 2.016):\n' + table.join('\n'));
  writeFileSync(dir + 'table.txt', table.join('\n') + '\n');
}
if (part === 'plant') {
  const out = [], clean = bench(E2 ? 'engine2' : 'engine'), OUT = E2 ? 'out/fpga/engine2/' : 'out/fpga/engine/';
  await clean;                                             // the clean build first, alone (F-132 I2), then the pool of 2 under one lock: fpga-engine-plant and fpga-engine2-plant together never run more than 2 builds
  const lock = spawn('flock', ['-w', '7200', '/home/charlie.day/Projects/2068-Hardware-IDE/out/.plant.lock', 'sh', '-c', 'echo got; cat']);
  await new Promise((res) => { lock.stdout.once('data', res); });
  await pool(E2 ? PLANTS2 : PLANTS, 2, async (name) => {
    const b = await bench((E2 ? 'engine2' : 'engine') + '-PLANT_' + name, E2 && MICRO_PLANTS.has(name) ? ['PLANT_' + name, `UCODE_HEX="out/fpga/engine2/ucode-PLANT_${name}.hex"`, `UCODE_HEX_B="out/fpga/engine2/ucode-PLANT_${name}_b.hex"`] : ['PLANT_' + name]);
    const seq = planted(name), dir = ROOT + OUT + 'plant-' + name + '/';
    prep(dir, seq);
    const r = await runExe(b.exe, [dir + 'seq.txt', dir + 'mem.bin', '--dump', dir + 'dump.bin']);
    const f = r.out.split('\n').find((l) => l.startsWith('FAIL '));
    const want = seq.expect, m = f && f.match(/^FAIL (\w+) cmd=(-?\d+) access=\d+ item=(\d+)/);
    const ok = m && m[1] === want.kind && +m[2] === want.cmd && +m[3] === want.item;
    // the same sequence on the clean RTL: no difference (so the failure is the planted fault's, not the sequence's)
    const c = await runExe((await clean).exe, [dir + 'seq.txt', dir + 'mem.bin', '--dump', dir + 'dump-clean.bin']);
    const cleanOk = c.code === 0 && c.out.split('\n').includes('RESULT fails=0');
    out.push(`planted ${name}: ` + (ok ? `found (${f})` : `NOT FOUND (wanted ${want.kind} at command ${want.cmd} item ${want.item}, got ${f ?? 'no failure'})`) + (cleanOk ? '' : '; the clean RTL fails it too'));
    if (!ok) fail(`planted fault ${name} was not found where expected`);
    if (!cleanOk) fail(`planted sequence ${name} fails on the clean RTL`);
  });
  // ROMPAGE (M4-2, brief 6): the select register one clock late can only be found by a program that crosses arrays: the crossing copy (r_pbases at word 1,024, fpga/sim/scld2/cross_program.mjs). The copy passes seed 1 clean.
  if (E2) {
    const X = ['UCODE_HEX="out/fpga/engine2/cross/ucode.hex"', 'UCODE_HEX_B="out/fpga/engine2/cross/ucode_b.hex"'];
    const [cb, pb] = await Promise.all([bench('engine2-cross', X), bench('engine2-cross-PLANT_ROMPAGE', ['PLANT_ROMPAGE', ...X])]);
    const dir = ROOT + OUT + 'plant-ROMPAGE/'; prep(dir, generate(1, SUB2));
    const [c, p] = await Promise.all([cb, pb].map((x) => runExe(x.exe, [dir + 'seq.txt', dir + 'mem.bin', '--dump', dir + 'dump.bin'])));
    const cleanOk = c.code === 0 && c.out.split('\n').includes('RESULT fails=0'), f = p.out.split('\n').find((l) => l.startsWith('FAIL '));
    out.push('planted ROMPAGE: ' + (f ? `found (${f})` : 'NOT FOUND') + (cleanOk ? '' : '; the crossing copy fails clean'));
    if (!f) fail('planted fault ROMPAGE was not found'); if (!cleanOk) fail('the crossing copy fails seed 1 on the clean RTL');
  }
  // the bench side: model B drops one write
  { const b = await bench(E2 ? 'engine2' : 'engine'); const dir = ROOT + OUT + 'plant-lose/'; prep(dir, generate(1, E2 ? SUB2 : { kinds: KINDS }));
    const r = await runExe(b.exe, [dir + 'seq.txt', dir + 'mem.bin', '--model', 'B', '--lose-write', '--dump', dir + 'dump-lose.bin']);
    const f = r.out.split('\n').find((l) => l.startsWith('FAIL '));
    out.push('planted --lose-write: ' + (f && /^FAIL (picture|memory)/.test(f) ? `found (${f})` : 'NOT FOUND (' + f + ')'));
    if (!(f && /^FAIL (picture|memory)/.test(f))) fail('--lose-write was not found'); }
  lock.stdin.end();
  console.log(out.sort().join('\n'));
}

// ucasm (Node, seconds; Engine 2, fpga/ENGINE2_BRIEF.md 6): the microassembler fpga/ucasm.mjs. The golden encodings below were worked out BY HAND from the table of brief 4.1
// (seq 35:33, cond 32:29, op 28:26, d 25:22, rb 21:18, bm 17:15, act 14:10, K 9:0), never produced by the assembler; then each refusal on a bad snippet with its named rule, the program
// assembled twice (identical), each plant against the clean program (only its tagged words differ), and the --random program's coverage.
if (part === 'ucasm') {
  const { assemble, randomCoverage } = await import('../fpga/ucasm.mjs');
  const HEAD = '.reg A 1\n.reg B 2\n.reg R0 0\n';
  // a snippet's word 0, with labels T (at 16), T5 (at 5), T26 (at 26), T511 (at 511), T600 (at 600) and T1023 (at 1023) defined after it
  const TAIL = '\n.org 5\nT5: NOP\n.org 16\nT: NOP\n.org 26\nT26: NOP\n.org 32\nT32: NOP\n.org 511\nT511: NOP\n.org 600\nT600: NOP\n.org 1023\nT1023: NOP\n.org 1100\nT1100: NOP\n.org 2047\nT2047: JMP T1023\n';
  const one = (line) => assemble(HEAD + line + TAIL).hex[0];
  const golden = [
    ['NOP', '000000000'], ['JMP T511', '2000001FF'], ['MOV A, B', '004480000'], ['BT FL3, T5', '460000205'], ['CALL T26', '80000001A'], ['RET', 'A00000000'], ['DONE', 'E00000000'],
    ['BF NZ, T', '620000010'], ['JMPD T32', 'C00000020'],
    // F-87 (M3a), by hand: JMP and CALL carry K[9:0] whole (K[9] is no longer a flag), JMPD is seq 6 = 6 << 33 = C_0000_0000 with K = 0x010 (label 32: K[9:5] = 1; G1: the command number is 5 bits)
    ['JMP T1023', '2000003FF'], ['JMP T600', '200000258'], ['CALL T600', '800000258'],
    // F-121 (M4-2), by hand: a target of 1,024-1,535 sets cond[0] (bit 29 = 0x20000000) and K = target - 1,024: JMP 1024 = 1<<33 | 1<<29; CALL 2047 = 4<<33 | 1<<29 | 1023; CALL 1100 K = 76 = 0x4C
    ['JMP 1024', '220000000'], ['CALL T2047', '8200003FF'], ['CALL T1100', '82000004C'],
    ['ADD A, B', '008480000'], ['SUB A, B', '00C480000'], ['CMP A, B', '010480000'], ['AND A, B', '014480000'], ['OR A, B', '018480000'], ['MOVC.N A, B', '05C480000'],
    ['MOV A, 5', '004408005'], ['MOV A, -1', '0044083FF'], ['MOV A, BYTE[P14]', '00441000E'], ['MOV A, BYTE[WH3]', '004410063'], ['MOV A, CONST LB2', '004418005'],
    ['MOV A, B<<c', '0044A0000'], ['MOV A, B>>3', '0044A8000'], ['MOV A, B<<3', '0044B0000'], ['MOV A, FUNC SHR2(B)', '0044B8002'],
    ['RD R0', '000000400'], ['RD1 R0', '000000800'], ['RDS R0', '000000C00'], ['RDS1 R0', '000001000'], ['WRF R0', '000001400'], ['WRC R0', '000001800'], ['WRP R0', '000001C00'], ['WRX R0', '000002000'],
    ['RRD R0', '000002400'], ['RWRF R0', '000002800'], ['RWRR R0', '000002C00'], ['COVQ R0', '000003000'], ['COVQ R0, ROW', '000003001'], ['COVQ R0, RUN', '000003002'], ['COVQ R0, RUND', '000003006'], ['LDCNT', '000003400'], ['LDFM', '000003800'], ['LDLM', '000003C00'], ['LDR', '000004000'],
    ['LDFCOL', '000004400'], ['LDREC', '000004800'], ['LDPFL', '000004C00'], ['SLOT', '000005000'], ['LDFL 0', '000005400'], ['DECN', '000005800'], ['WWR R0, 0', '000005C00'], ['ANSW R0, R0', '000006000'],
    ['MOV R0, BYTE[P14] ; ANSCLR', '00401640E'],
    // M4-4 (F-122, F-129), by hand: act n is n << 10, K as the act uses it (LDPAT the parameter index, ANSB index | source << 4 with ROWB = 2, GWB the flags, STAT the bits); BT with a condition of 27 or more keeps K[9] and the low four bits
    ['NOP ; LDPAT 16', '000006810'], ['NOP ; LDLC R0, R0', '000006C00'], ['WRL R0', '000007000'], ['NOP ; ANSB ROWB, 3', '000007423'], ['NOP ; GWB R0, 1', '000007801'], ['NOP ; STAT 3', '000007C03'],
    ['NOP ; ANSB PIXEL, 1, A', '000047461'.replace('000047461', '000407461')], ['BT KEEPB, T5', '560000205'], ['BT ROWDONE, T5', '5C0000205'], ['NOP ; ANSB H.A, 2', '000407412'],
  ];
  // BT and BF keep K[9] as condition bit 4 and K[8:0] as the offset inside their own 512-word page (600 - 512 = 88 = 0x58; 700 - 512 = 188 = 0xBC; 513 - 512 = 1), by hand
  const at = (src) => assemble(HEAD + '.org 513\nP1A: NOP\n.org 600\n' + src + '\n.org 700\nP1: NOP\n.org 1023\nZ1: NOP\n').hex[600];
  const pageGolden = [['BT Z, P1', '4000000BC'], ['BF NZ, P1A', '620000001'], ['BT FL3, P1', '4600002BC'], ['BF Z, P1', '6000000BC']];
  let ngold = 0;
  for (const [src, want] of pageGolden) { let got; try { got = at(src); } catch (e) { got = 'error ' + e.message; } ngold++; if (got !== want) fail(`golden in page 1: "${src}" gave ${got}, wanted ${want} (worked out by hand)`); }
  { const u = assemble(HEAD + 'NOP\n'); if (u.hex[1] !== '2000003FF' || u.hex[1023] !== '2000003FF' || u.hex[2559] !== '2000003FF' || u.hex.length !== 2560) fail('an unwritten word is not JMP 1023 or the image is not 2,560 words'); }
  { const g = assemble(HEAD + '.org 1100\nBT Z, P2\n.org 1200\nP2: NOP\n').hex[1100]; if (g !== '4000000B0') fail(`golden in page 2: BT gave ${g}, wanted 4000000B0 (1200 - 1024 = 176, by hand)`); }
  for (const [src, want] of golden) { let got; try { got = one(src); } catch (e) { got = 'error ' + e.message; } ngold++; if (got !== want) fail(`golden: "${src}" gave ${got}, wanted ${want} (worked out by hand)`); }
  // every seq code, op, bm and act has a golden vector
  console.log(`${ngold} golden encodings (every seq, op, bm, act; a condition of 16 or more; the dispatch)`);
  // the refusals: [rule, source]
  const bad = [
    ['K-BRANCH', 'MOV A, 5 ; JMP T'], ['K-BRANCH', 'MOV A, BYTE[P3] ; BT Z, T'], ['K-BRANCH', 'MOV A, 5 ; JMPD T'], ['MOVC-JMP', 'MOVC.N A, B ; JMP T'], ['MOVC-JMP', 'MOVC.N A, B ; CALL T'], ['MOVC-JMP', 'MOVC.N A, B ; JMPD T'],
    ['PAGE', 'BT Z, T600'], ['PAGE', 'BF NZ, T600'], ['PAGE', '!.org 5\nL5: NOP\n.org 600\nBT Z, L5'], ['PAGE', '!.org 511\nL511: NOP\n.org 700\nBF LE, L511'], ['PAGE', '!.org 511\nBT Z, L512\n.org 512\nL512: NOP'], ['COND0', 'JMP 2560'], ['COND0', 'CALL 2600'], ['PAGE', 'BT Z, T1100'], ['PAGE', '!.org 1000\nL1000: NOP\n.org 1100\nBF NZ, L1000'], ['FALLOFF', '!.org 2559\nNOP'],
    ['DONE-ACT', 'RRD A ; DONE'], ['DONE-ACT', 'RWRF A ; DONE'], ['DONE-ACT', 'RWRR A ; DONE'], ['DONE-ACT', 'DECN ; DONE'], ['DONE-ACT', 'COVQ A ; DONE'], ['MOVC-BRANCH', 'MOVC.N A, B ; BT Z, T'], ['MOVC-COND', 'MOVC.FL3 A, B'], ['COND-HI', 'BT KEYHIT, T ; MOV A, B'],
    ['NOP-ONLY', 'MOV A, B ; LDFL 1'], ['NOP-ONLY', 'MOV R0, B ; WWR R0, 1'], ['NOP-ONLY', 'ADD R0, B ; ANSW R0, R0'], ['ANSCLR-B', 'MOV A, B ; ANSCLR'], ['ANSCLR-B', 'MOV A, BYTE[P13] ; ANSCLR'],
    ['COV-ADJ', 'NOP\nBT COV, T'], ['COV-ADJ', 'COVQ A\nRD A ; BT COV, T'], ['COV-ADJ', 'COVQ A ; RET\nBT COV, T'], ['DONE-MEM', 'RD A ; DONE'], ['DONE-MEM', 'SLOT ; DONE'],
    ['REC-ADJ', 'RRD A\nWRP A'], ['REC-ADJ', 'RRD A\nRWRR A'], ['REC-ADJ', 'RRD A\nRRD B'],
    ['LABEL', 'JMP nowhere'], ['LABEL', 'x: NOP\nx: NOP'], ['SIZE', Array(2561).fill('NOP').join('\n')],
    ['CALL-DEPTH', 'CALL a\n.routine a\nCALL b\nRET\n.end\n.routine b\nCALL c\nRET\n.end\n.routine c\nCALL d\nRET\n.end\n.routine d\nCALL e\nRET\n.end\n.routine e\nRET\n.end'],
    ['RECURSION', '.routine a\nCALL a\nRET\n.end'], ['RECURSION', '.routine a\nCALL b\nRET\n.end\n.routine b\nCALL a\nRET\n.end'],
    ['RESERVED', 'ACT 32'], ['RESERVED', 'SEQ 8, T'], ['RESERVED', 'MOV A, FUNC 7(B)'], ['COND', 'BT 32, T'],
    ['K-ACT', 'MOV A, 5 ; LDPAT 3'], ['K-ACT', 'MOV A, BYTE[P3] ; ANSB ROWB, 1'], ['NOP-ONLY', 'MOV A, B ; LDLC A, B'], ['DONE-ACT', 'ANSB ROWB, 1 ; DONE'], ['DONE-ACT', 'NOP ; LDLC A, B ; DONE'], ['DONE-MEM', 'WRL A ; DONE'], ['DONE-MEM', 'GWB A, 1 ; DONE'],
    ['K-COVQ', 'COVQ A ; ADD A, 5'], ['K-COVQ', 'COVQ A ; BT Z, T'], ['K-COVQ', 'COVQ A ; JMP T'], ['K-ACT', 'COVQ A, RUN ; ADD A, B'], ['K-ACT', 'COVQ A, ROW ; ADD A, 5'], ['K-BRANCH', 'COVQ A, ROW ; BT Z, T'], ['FORMAT', 'COVQ A, COL'], ['RUN-ACT', 'ADD A, BYTE[RUN] ; SLOT'], ['K-BRANCH', 'ADD A, BYTE[RUN] ; JMP T'],
    ['REGISTER', 'MOV Q, B'], ['DISPATCH', 'JMPD T5'], ['DISPATCH', 'JMPD T600'], ['DISPATCH', 'JMPD T1100'], ['IMM', 'MOV A, 600'], ['ORG', '.org 5\nNOP\n.org 3'],
  ];
  for (const [rule, src] of bad) {
    let msg = null; const bang = src[0] === '!'; try { assemble(HEAD + (bang ? src.slice(1) : src) + (bang || rule === 'SIZE' || rule === 'CALL-DEPTH' || rule === 'RECURSION' || rule === 'ORG' ? '' : TAIL)); } catch (e) { msg = e.message; }
    if (msg === null) fail(`refusal ${rule}: "${src.split('\n')[0]}..." was accepted`);
    else if (!msg.includes(rule + ':')) fail(`refusal ${rule}: "${src.split('\n')[0]}..." gave "${msg}" (wanted the rule named ${rule})`);
  }
  for (const [name, opts] of [['an unknown plant name', { plant: 'NOPE' }]]) { let m = null; try { assemble(HEAD + 'NOP ;@PLANT ONE: MOV A, B\n', opts); } catch (e) { m = e.message; } if (!m || !m.includes('PLANT-NAME:')) fail(`refusal PLANT-NAME: ${name} gave ${m}`); }
  { let m = null; try { assemble(HEAD + 'MOV A, B ;@PLANT SAME: MOV A, B\n', { plant: 'SAME' }); } catch (e) { m = e.message; } if (!m || !m.includes('PLANT-NOOP:')) fail(`refusal PLANT-NOOP: a plant that changes no word gave ${m}`); }
  console.log(`${bad.length + 2} refusals, each with its rule named`);
  // the program assembled twice, and the plants
  const prog2 = HEAD + '.org 16\nJMP e1\n.org 20\ne1: MOV A, 3 ; LDCNT ;@PLANT CNT: MOV A, 4 ; LDCNT\nw: WRF A ; ADD A, B ; BF LAST, w\nCOVQ A\nBT COV, w ;@PLANT NOCOV: NOP\nDONE\n.org 1023\nidle: NOP ; JMP idle\n';
  const a = assemble(prog2), b = assemble(prog2);
  if (a.hex.join() !== b.hex.join() || a.listing.join() !== b.listing.join()) fail('the program assembled twice gave different files');
  if (a.hex.length !== 2560 || !a.hex.every((h) => /^[0-9A-F]{9}$/.test(h))) fail('the image is not 2,560 lines of 9 hex digits');
  for (const pl of a.plantNames) {
    const p = assemble(prog2, { plant: pl }), tagged = new Set(a.plantWords.get(pl)), diff = a.hex.map((h, i) => (h !== p.hex[i] ? i : -1)).filter((i) => i >= 0);
    if (!diff.length || diff.some((i) => !tagged.has(i))) fail(`plant ${pl}: differs at ${diff.join(',')}, tagged words ${[...tagged].join(',')}`);
  }
  console.log(`program twice identical; ${a.plantNames.length} plants each change only their tagged words`);
  // --random: 512 words, every value of every field present (K: every bit both ways), the same for the same seed
  const r1 = assemble('', { random: 1 }), r1b = assemble('', { random: 1 }), r2 = assemble('', { random: 2 });
  if (r1.hex.length !== 2560 || r1.hex.join() !== r1b.hex.join() || r1.hex.join() === r2.hex.join()) fail('--random: not 2,560 words, not repeatable, or the seed makes no difference');
  const miss = randomCoverage(r1.words); if (miss.length) fail('--random coverage lacks ' + miss.join(', '));
  console.log('--random: 2,560 words, every field value present, repeatable');
}
console.log(failed ? `FAILED: ${failed}` : `${part} ${Math.round((Date.now() - t0) / 1000)} s ok`);
process.exit(failed ? 1 : 0);
