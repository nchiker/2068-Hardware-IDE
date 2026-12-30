// What differs, at the entry point, between a machine holding a one-line program and one holding a real one.
"use strict";
import { H, SY, S, BANK, boot, toEntry, finish, diff } from './lib.mjs';

const real = ['DIM a(100)', 'DIM s$(5,10)', 's$(2) = "hello"', 't = 0', 'FOR i = 1 TO 100', 'a(i) = i * i', 't = t + a(i)', 'NEXT i', 'CALL p(7)', 'x$ = "ab" + "cd"', 'PRINT t; " "; s$(2); " "; x$; " "; r', 'END', 'PROC p(n):', 'r = n * 6', 'ENDP'];
const A = toEntry(boot(0x5A), real), B = toEntry(boot(0x5A), ['REM x']);
const sA = A.m.cpu.state, sB = B.m.cpu.state;
console.log('SP', sA.sp.toString(16), sB.sp.toString(16), 'PC', sA.pc.toString(16), sB.pc.toString(16));
console.log('slots', [...A.m.added.memory.slots].join(), '|', [...B.m.added.memory.slots].join());
const hex = (n) => n.toString(16);
console.log('stock RAM:', diff(A.m.memory.ram, B.m.memory.ram, 0x4000, 0x10000).map(([a, b]) => hex(a) + '+' + (b - a)).join(' '));
for (let n = 0; n < 224; n++) {
  const d = diff(A.banks.subarray(n * BANK, (n + 1) * BANK), B.banks.subarray(n * BANK, (n + 1) * BANK));
  if (d.length) console.log('bank', n, ':', d.length, 'runs,', d.reduce((t, [a, b]) => t + b - a, 0), 'bytes, first', hex(d[0][0]), 'end', hex(d.at(-1)[1]));
}
console.log(finish(A));
