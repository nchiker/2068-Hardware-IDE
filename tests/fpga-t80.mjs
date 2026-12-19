// F2 part 1: the T80 bench builds and works. The vendored T80 gets the bench-only patch in out/, is converted to Verilog with Yosys and the GHDL plugin,
// and is built with Verilator; a few of the per-instruction vector files and the interrupt scenarios are run on it. Exit 77 when a tool is missing.
// The full run (all 1,604 vector files, the CEN-stall check) is tests/fpga-t80-vectors.mjs, ZEXDOC and ZEXALL are tests/fpga-t80-zex.mjs: step-end.
"use strict";
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { toolsOk, buildBench, runVectors, listVectorFiles, KINDS, ROOT, OUT, BENCH, run } from '../fpga/sim/t80/lib.mjs';
import { SCENARIOS, bench_text, reference, parseBench, compareFields } from '../fpga/sim/t80/interrupts.mjs';

if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
let failed = 0;
const fail = (m) => { failed++; console.log('FAIL: ' + m); };
const kindsOf = (f) => KINDS.map((k, i) => (f.kinds[i] ? k + '=' + f.kinds[i] : '')).filter(Boolean).join(',') || 'none';

// the vendored files are the pinned commit's, byte for byte (SOURCE.md)
const sums = readFileSync(ROOT + 'fpga/vendor/t80/SHA256SUMS', 'utf8').trim().split('\n');
for (const l of sums) {
  const [h, f] = l.split(/\s+/);
  if (createHash('sha256').update(readFileSync(ROOT + 'fpga/vendor/t80/' + f)).digest('hex') !== h) fail(f + ' differs from SHA256SUMS (vendored files are never edited; changes are patch files)');
}

const t0 = Date.now();
await buildBench({ log: (m) => console.log(m) });
console.log('bench ready in ' + Math.round((Date.now() - t0) / 1000) + ' s');

// Files whose result is known: the first group passes everything; the others fail in exactly one kind (see fpga/figures/t80-vectors.md).
const EXPECT = {
  '00': 'none', '76': 'none', 'c6': 'none', '09': 'none', 'cb 00': 'none', 'ed 44': 'none', 'dd 21': 'none', 'fd 36': 'none', 'dd cb __ 06': 'none', 'ed b0': 'none', '27': 'none', '37': 'none',
  '22': 'memptr=1000', 'c9': 'memptr=996', 'ed a1': 'memptr=1000', 'ed 57': 'p=1000',
  'db': 'bus_pins=1000', 'd3': 'memptr=4,bus_pins=1000', 'ed 40': 'bus_pins=1000',
  'dd 13': 'regs=1000',
};
const names = Object.keys(EXPECT);
const have = new Set(listVectorFiles());
for (const n of names) if (!have.has(n)) fail('vector file ' + n + ' is missing (node tools/fetch-vectors.mjs)');
if (!failed) {
  const a = await runVectors(names, { jobs: 4 });
  const b = await runVectors(names, { jobs: 4, stall: 12345 });
  for (const f of a.files) {
    if (kindsOf(f) !== EXPECT[f.name]) fail(f.name + ': ' + kindsOf(f) + ', expected ' + EXPECT[f.name]);
    const g = b.files.find((x) => x.name === f.name);
    if (kindsOf(g) !== kindsOf(f)) fail(f.name + ': with the clock enable stalled at random the result is ' + kindsOf(g) + ', without ' + kindsOf(f));
  }
  console.log(a.files.length + ' files, ' + a.files.reduce((s, f) => s + f.vectors, 0) + ' vectors, each also run with CEN stalled at random');
}

// interrupts: the same scenarios on the JS Z80 and on T80; they must agree except where the difference is the known one (P/V after LD A,I)
writeFileSync(OUT + 'int.txt', bench_text());
const r = await run(BENCH, ['int', OUT + 'int.txt']);
const got = parseBench(r.out);
const KNOWN_INT = { ld_a_i_int: ['f'] };
for (const s of SCENARIOS) {
  const ref = reference(s), g = got.find((x) => x.name === s.name);
  if (!g) { fail('interrupt scenario ' + s.name + ' gave no result'); continue; }
  const diff = compareFields(s).filter((k) => ref[k] !== g[k]);
  const want = KNOWN_INT[s.name] ?? [];
  if (diff.join() !== want.join()) fail('interrupt scenario ' + s.name + ': differs in [' + diff + '], expected [' + want + '] (JS ' + JSON.stringify(ref) + ', T80 ' + JSON.stringify(g) + ')');
}
writeFileSync(OUT + 'interrupts.json', JSON.stringify(SCENARIOS.map((s) => ({ name: s.name, note: s.note, js: reference(s), t80: got.find((x) => x.name === s.name), compared: compareFields(s) }))));
console.log(SCENARIOS.length + ' interrupt scenarios compared with the JS Z80');
if (failed) { console.log(failed + ' failed'); process.exit(1); }
console.log('ok');
