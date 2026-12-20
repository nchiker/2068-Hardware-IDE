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
import { generate, classCounts, classify, fullRows, FULL_ROWS, REG, passRuleApplies, planted, handCases } from '../fpga/sim/scld2/engine-seq.mjs';
import { runRef, ticksOf, writeExpected, explain } from '../fpga/sim/scld2/engine-ref.mjs';
import { have } from '../fpga/tools.mjs';
import { buildBoardBench } from '../fpga/sim/board/build.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const part = process.argv[2];
const PARTS = ['ref', 'unit', 'plant'];
// the command kinds the RTL built so far runs (part 1: 1 and 4; part 2: 1, 2, 4, 5; part 3: every kind)
const KINDS = [1, 2, 4, 5, 7, 8];
const PLANTS = ['EDGE', 'NIBBLE', 'CLIP', 'COVER', 'RECORD', 'PACE', 'TALLY', 'REFUSE', 'NOWAIT', 'SET', 'DIR', 'MERGE', 'CURSOR', 'RECCOPY', 'STOP', 'LINE', 'STOCK', 'CACHE'];
const RTL = ['fpga/sim/scld2/engine_top.v', 'fpga/rtl/scld2/scld2_front.v', 'fpga/rtl/scld2/scld2_engine.v', 'fpga/rtl/scld2/scld2_pace.v', 'fpga/rtl/scld2/scld2_rect.v', 'fpga/rtl/scld2/scld2_line.v', 'fpga/rtl/scld2/scld2_point.v'];
if (!PARTS.includes(part)) { console.error('usage: node tests/fpga-engine.mjs <' + PARTS.join('|') + '>'); process.exit(2); }
let failed = 0;
const fail = (m) => { failed++; console.log('FAIL: ' + m); };
const SEEDS = [1, 2, 3];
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
}

const bench = (name, defines = []) => buildBoardBench({ name, top: 'engine_top', prefix: 'Vengine_top', files: RTL, cpp: 'fpga/sim/scld2/engine_bench.cpp', defines });
const runExe = (exe, args) => new Promise((res) => { const c = spawn(exe, args, { cwd: ROOT }); let out = ''; c.stdout.on('data', (d) => (out += d)); c.stderr.on('data', (d) => (out += d)); c.on('close', (code) => res({ code, out })); });
const prep = (dir, seq) => { const r = runRef(seq); writeExpected(r, dir); return r; };

if (part === 'unit' || part === 'plant') {
  if (!have('verilator')) { console.log('NOT RUN: Verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
}
if (part === 'unit') {
  const b = await bench('engine');
  console.log('bench ' + (b.built ? 'built' : 'up to date'));
  const seed = 1, dir = ROOT + 'out/fpga/engine/unit' + seed + '/';
  const seq = generate(seed, { kinds: KINDS });
  const ref = prep(dir, seq);
  const real = seq.cmds.filter((d) => d.cmd !== 0);
  // a second seed (mid-step review I7): the same sequence rules, model B (random stalls), run alongside the first seed's three models
  const dir2 = ROOT + 'out/fpga/engine/unit2/', seq2 = generate(2, { kinds: KINDS }), ref2 = prep(dir2, seq2);
  const run2 = runExe(b.exe, [dir2 + 'seq.txt', dir2 + 'mem.bin', '--model', 'B', '--seed', '9', '--dump', dir2 + 'dump.bin']);
  // the hand cases (the seven full-screen rows of tests/engine-time.mjs; the mid-step review's reset colours, stop and mode-write cases), model A: no difference
  const hands = [['full rows', fullRows()], ['hand cases', handCases()]].map(([name, s], i) => { const hd = ROOT + 'out/fpga/engine/hand' + i + '/'; prep(hd, s); return [name, s, hd]; });
  const handRuns = Promise.all(hands.map(([, , hd]) => runExe(b.exe, [hd + 'seq.txt', hd + 'mem.bin', '--model', 'A', '--dump', hd + 'dump.bin'])));
  const runs = await Promise.all(['A', 'B', 'C'].map((model) => runExe(b.exe, [dir + 'seq.txt', dir + 'mem.bin', '--model', model, '--seed', '5', '--stats', '--cmds', '--dump', dir + 'dump-' + model + '.bin'])));
  (await handRuns).forEach((r, i) => { const [name, s, hd] = hands[i], bad = r.out.split('\n').find((l) => l.startsWith('FAIL'));
    if (bad || r.code !== 0) { fail(`${name}: ${bad ?? 'the bench exited ' + r.code}`); if (bad) console.log(explain(s, bad, hd + 'dump.bin')); } else console.log(`${name}: ${s.cmds.length} commands, no difference`); });
  const table = [];
  ['A', 'B', 'C'].forEach((model, i) => {
    const r = runs[i], lines = r.out.split('\n');
    const bad = lines.filter((l) => l.startsWith('FAIL'));
    if (bad.length || r.code !== 0 || !lines.includes('RESULT fails=0')) { fail(`model ${model}: ${bad[0] ?? 'the bench exited ' + r.code}`); if (bad[0]) console.log(explain(seq, bad[0], dir + 'dump-' + model + '.bin')); return; }
    console.log(`model ${model}: ${ref.commands.length} commands, no difference; ${lines.find((l) => l.startsWith('LATE'))}`);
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
  const out = [], clean = bench('engine');
  await Promise.all(PLANTS.map(async (name) => {
    const b = await bench('engine-PLANT_' + name, ['PLANT_' + name]);
    const seq = planted(name), dir = ROOT + 'out/fpga/engine/plant-' + name + '/';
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
  }));
  // the bench side: model B drops one write
  { const b = await bench('engine'); const dir = ROOT + 'out/fpga/engine/plant-lose/'; prep(dir, generate(1, { kinds: KINDS }));
    const r = await runExe(b.exe, [dir + 'seq.txt', dir + 'mem.bin', '--model', 'B', '--lose-write', '--dump', dir + 'dump-lose.bin']);
    const f = r.out.split('\n').find((l) => l.startsWith('FAIL '));
    out.push('planted --lose-write: ' + (f && /^FAIL picture/.test(f) ? `found (${f})` : 'NOT FOUND (' + f + ')'));
    if (!(f && /^FAIL picture/.test(f))) fail('--lose-write was not found'); }
  console.log(out.sort().join('\n'));
}
console.log(failed ? `FAILED: ${failed}` : `${part} ${Math.round((Date.now() - t0) / 1000)} s ok`);
process.exit(failed ? 1 : 0);
