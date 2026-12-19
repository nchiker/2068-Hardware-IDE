// F2 part 2 (step-end): T80 against all 1,604 per-instruction vector files (1,604,000 vectors): registers with MEMPTR, Q and the EI flag, memory, ports and every
// T-state on the bus. F2 passes when every vector has run and every difference is sorted into a kind (flags, memptr, bus timing, ...): a vector that
// differs always lands in at least one kind, so this test checks that every vector ran, that the result is the one in fpga/sim/t80/vectors-golden.json (a
// change in T80, the bench or the patch shows up as a changed count), and that stalling the clock enable at random changes nothing.
//   node tests/fpga-t80-vectors.mjs [--write]     --write also rewrites the golden file and fpga/figures/t80-vectors.md (run after a deliberate change)
"use strict";
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { toolsOk, ROOT, OUT, EXPECTED_FILES } from '../fpga/sim/t80/lib.mjs';
import { runAll, totals, kindsOf } from '../fpga/sim/t80/vectors.mjs';

if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
const write = process.argv.includes('--write');
let failed = 0;
const fail = (m) => { failed++; console.log('FAIL: ' + m); };

const [a, b] = [await runAll({ jobs: 4, log: console.log }), await runAll({ jobs: 4, stall: 20261218, log: console.log })];
const ta = totals(a.files), tb = totals(b.files);
console.log(ta.files + ' files, ' + ta.vectors + ' vectors, ' + ta.failed + ' differ, in ' + a.seconds.toFixed(0) + ' s (' + b.seconds.toFixed(0) + ' s with the clock enable stalled)');
if (ta.files !== EXPECTED_FILES || ta.vectors !== EXPECTED_FILES * 1000) fail('expected ' + EXPECTED_FILES + ' files of 1000 vectors, ran ' + ta.files + ' files, ' + ta.vectors + ' vectors');
for (const f of a.files) { if (f.vectors !== 1000) fail(f.name + ': ' + f.vectors + ' vectors ran'); }
// the clock enable stalled at random must change nothing (this is how the SCLD will hold the CPU)
for (const f of a.files) { const g = b.files.find((x) => x.name === f.name); if (!g || kindsOf(g) !== kindsOf(f)) fail(f.name + ': stalled CEN gives ' + (g ? kindsOf(g) : 'nothing') + ', not ' + kindsOf(f)); }
const summary = { files: ta.files, vectors: ta.vectors, failed: ta.failed, kinds: ta.kinds, failing: ta.failing };
mkdirSync(OUT, { recursive: true });
writeFileSync(OUT + 'vectors.json', JSON.stringify({ a, b, totals: ta }));
const goldenPath = ROOT + 'fpga/sim/t80/vectors-golden.json';
if (write) {
  writeFileSync(goldenPath, JSON.stringify(summary, null, 1) + '\n');
  const { writeReport } = await import('../fpga/sim/t80/report.mjs');
  writeReport(ta, a.sigs ?? [], 'verilator 5.055, yosys 0.72+25, ghdl 7.0.0-dev (fpga/tools.lock)');
}
else {
  let golden; try { golden = JSON.parse(readFileSync(goldenPath, 'utf8')); } catch { fail('no ' + goldenPath + ' (run with --write)'); }
  if (golden && JSON.stringify(golden) !== JSON.stringify(summary)) {
    for (const k of Object.keys(summary.kinds)) if (golden.kinds[k] !== summary.kinds[k]) fail('kind ' + k + ': ' + summary.kinds[k] + ' vectors, golden ' + golden.kinds[k]);
    for (const k of new Set([...Object.keys(golden.failing), ...Object.keys(summary.failing)])) if (JSON.stringify(golden.failing[k]) !== JSON.stringify(summary.failing[k])) fail('files that differ as "' + k + '": ' + (summary.failing[k] ?? []).join(',') + ' (golden ' + (golden.failing[k] ?? []).join(',') + ')');
    if (!failed) fail('the result differs from the golden file');
  }
}
if (failed) { console.log(failed + ' failed'); process.exit(1); }
console.log('ok');
