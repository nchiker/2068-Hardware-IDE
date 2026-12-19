// F2 part 3 (step-end, slow): Frank Cringle's ZEXALL and ZEXDOC (GPL-2.0, fetched into test-data/zex/ by tests/zex.mjs, never part of this repository) on T80.
// Each of the 67 tests runs in its own process (fpga/sim/t80/zexsplit.mjs), in parallel. At about a million T-states a second on the Verilated T80 the whole of
// ZEXALL (46.7 billion T-states on the JS Z80) would take about 13 hours of one core, and three tests make up three quarters of it (aluop a,<b,c,d,e,h,l,(hl),a> 20 billion,
// aluop a,<ixh,ixl,iyh,iyl> 10, aluop a,(<ix,iy>+1) 5). So: the 64 other tests run complete and must say OK; those three run with some of their counter bits
// cleared (2^6, 2^5 and 2^4 times fewer iterations) and the same changed program runs on the JS Z80: the CRCs the two report must be equal.
//   node tests/fpga-t80-zex.mjs [zexall] [zexdoc] [--jobs N] [--full]       default: both programs; --full runs the three long tests whole (hours)
"use strict";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { toolsOk, buildBench, runZex, OUT, ROOT } from '../fpga/sim/t80/lib.mjs';
import { findTable, reduceTest, GIANTS } from '../fpga/sim/t80/zexsplit.mjs';
import { runZexJs } from '../fpga/sim/t80/zexjs.mjs';

if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
const SHA = '319f7f9';
const args = process.argv.slice(2);
const programs = args.filter((a) => a === 'zexall' || a === 'zexdoc'); if (!programs.length) programs.push('zexall', 'zexdoc');
const jobs = +(args[args.indexOf('--jobs') + 1] || 4) || 4, full = args.includes('--full');
const K = { 5: 6, 6: 5, 7: 4 };
let failed = 0;
const fail = (m) => { failed++; console.log('FAIL: ' + m); };
const dir = ROOT + 'test-data/zex/';
mkdirSync(dir, { recursive: true });
for (const p of programs) {
  if (!existsSync(dir + p + '.com')) {
    const res = await fetch('https://raw.githubusercontent.com/agn453/ZEXALL/' + SHA + '/' + p + '.com');
    if (!res.ok) { console.log('NOT RUN: cannot fetch ' + p + '.com (HTTP ' + res.status + ')'); process.exit(77); }
    writeFileSync(dir + p + '.com', Buffer.from(await res.arrayBuffer()));
  }
}
await buildBench({ log: console.log });
const found = (text) => (text.match(/found:\s*([0-9a-f]{8})/i) ?? [])[1] ?? null;
const summary = {};
for (const p of programs) {
  const com = readFileSync(dir + p + '.com'), n = findTable(com).pointers.length;
  const idx = Array.from({ length: n }, (_, i) => i).filter((i) => full || !GIANTS.includes(i));
  const t0 = Date.now();
  const res = await runZex(dir + p + '.com', { jobs, only: idx, onTest: (e) => console.log(p + ' test ' + e.index + ' ' + (e.ok ? 'OK' : 'FAIL') + ' (' + e.seconds.toFixed(0) + ' s, ' + (e.ticks / 1e6).toFixed(0) + ' M T) ' + e.name) });
  for (const e of res) if (!e.ok) fail(p + ' test ' + e.index + ' (' + e.name + '): ' + e.output);
  const reduced = [];
  if (!full) {
    const img = (c, i) => reduceTest(c, i, K[i]);
    const r2 = await runZex(dir + p + '.com', { jobs, only: GIANTS, image: img, onTest: (e) => console.log(p + ' reduced test ' + e.index + ' (' + (e.ticks / 1e6).toFixed(0) + ' M T, ' + e.seconds.toFixed(0) + ' s)') });
    for (const e of r2) {
      const js = runZexJs(reduceTest(com, e.index, K[e.index])), a = found(e.output), b = found(js.out);
      const ok = a !== null && a === b;
      reduced.push({ index: e.index, bits: K[e.index], t80: a, js: b, ok, ticks: e.ticks, jsTicks: js.ticks });
      console.log(p + ' reduced test ' + e.index + ': T80 CRC ' + a + ', JS CRC ' + b + (ok ? ' (equal)' : ' DIFFERENT') + '; ' + (js.ticks / 1e6).toFixed(0) + ' M T on JS');
      if (!ok) fail(p + ' reduced test ' + e.index + ': CRC T80 ' + a + ' JS ' + b);
    }
  }
  const ok = res.filter((e) => e.ok).length;
  summary[p] = { tests: n, complete: res.length, ok, failed: res.length - ok, reduced, seconds: (Date.now() - t0) / 1000, totalTicks: res.reduce((s, e) => s + e.ticks, 0), results: res.map(({ index, name, ok, seconds, ticks, summary }) => ({ index, name, ok, seconds, ticks, summary })) };
  console.log(p + ': ' + ok + ' of ' + res.length + ' complete tests OK' + (reduced.length ? ', ' + reduced.filter((r) => r.ok).length + ' of ' + reduced.length + ' reduced tests agree with the JS Z80' : '') + ' in ' + Math.round(summary[p].seconds) + ' s');
}
mkdirSync(OUT, { recursive: true });
writeFileSync(OUT + 'zex-' + programs.join('-') + '.json', JSON.stringify(summary));
if (failed) { console.log(failed + ' failed'); process.exit(1); }
console.log('ok');
