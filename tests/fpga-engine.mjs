// Engine core measurement (fpga/ENGINE_BRIEF.md): the SCLD 2 drawing engine core in Verilog against core/scld2.js. One unit a part: node tests/fpga-engine.mjs <ref | unit | plant>.
//
// ref (Node, seconds): the reference side. core/scld2.js (unmodified, stub bus) run twice gives the same expected file; P = ceil(252 * tally / 125) for every command (the runner throws otherwise); the generator
// rules of 6.1 hold (accesses at least 12 clocks apart, the first $52 or $55 access 140 clocks after a mode write, $58/$59 only right after a mode write); every class of work occurs at least 5 times; the seven
// full-screen rows of tests/engine-time.mjs give their busy values.
"use strict";
import { createHash } from 'node:crypto';
import { generate, classCounts, fullRows, FULL_ROWS, REG } from '../fpga/sim/scld2/engine-seq.mjs';
import { runRef, ticksOf } from '../fpga/sim/scld2/engine-ref.mjs';

const part = process.argv[2];
const PARTS = ['ref'];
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
console.log(failed ? `FAILED: ${failed}` : `ref ${Math.round((Date.now() - t0) / 1000)} s ok`);
process.exit(failed ? 1 : 0);
