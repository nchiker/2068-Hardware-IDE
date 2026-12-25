// Ours (storage S0), MIT. The storage program builds, and a visit leaves every register, flag, R and the stack pointer as they were (the JS bench).
"use strict";
import { buildStore } from '../fpga/build/store.mjs';
import { createStoreBench } from '../fpga/sim/store/bench.mjs';

let failed = 0;
const fail = (m) => { failed++; console.log('FAIL ' + m); };
const { bin } = buildStore();
if (bin.toString('latin1', 0, 4) !== 'TSST' || bin.readUInt16LE(4) !== 1 || bin.readUInt16LE(8) !== bin.length) fail('header ' + [...bin.subarray(0, 16)]);
let seed = 1; const rnd = (n) => { seed = (seed * 48271) % 0x7FFFFFFF; return seed % n; };
const KEYS8 = ['a', 'f', 'b', 'c', 'd', 'e', 'h', 'l', 'r', 'i'], KEYS16 = ['af_', 'bc_', 'de_', 'hl_', 'ix', 'iy', 'sp', 'pc'];
const bench = createStoreBench({ prog: bin });
let n = 0;
for (let k = 0; k < 2000 && !failed; k++) {
  const regs = {};
  for (const r of KEYS8) regs[r] = rnd(256);
  for (const r of KEYS16) regs[r] = rnd(65536);
  if (k < 256) regs.r = k;                                      // every R, both values of bit 7
  regs.iff1 = regs.iff2 = !!(k & 1); regs.im = k % 3;
  const before = { ...regs };
  bench.visit(regs, 4);
  for (const r of [...KEYS8, ...KEYS16, 'iff1', 'iff2', 'im']) if (regs[r] !== before[r]) fail('visit ' + k + ': ' + r + ' ' + before[r] + ' -> ' + regs[r]);
  n++;
}
if (bench.maxVisitT > 28224) fail('longest visit ' + bench.maxVisitT + ' T');
console.log((failed ? 'FAILED ' : 'ok ') + n + ' visits, longest ' + bench.maxVisitT + ' T');
process.exit(failed ? 1 : 0);
