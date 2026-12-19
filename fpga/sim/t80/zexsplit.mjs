// ZEXDOC / ZEXALL run many tests one after another; the list is a table of 16-bit pointers (zexall.src: "ld hl,tests", then
// "ld a,(hl); inc hl; or (hl); jp z,done"). To run the tests on several cores, each test gets its own copy of the program
// whose table holds that one test and the terminating zero. The copy is a file in out/, never committed.
"use strict";
import { readFileSync } from 'node:fs';

// Returns { table: address of the table, pointers: [..] } for a .com image (loaded at 0x100).
export function findTable(com) {
  for (let i = 0; i < com.length - 4; i++) {
    if (com[i] === 0x7E && com[i + 1] === 0x23 && com[i + 2] === 0xB6 && com[i + 3] === 0xCA) {      // ld a,(hl); inc hl; or (hl); jp z
      for (let j = i - 1; j > i - 12 && j >= 0; j--) {
        if (com[j] !== 0x21) continue;                                                         // ld hl,nn
        const table = com[j + 1] | (com[j + 2] << 8), pointers = [];
        for (let k = table - 0x100; k + 1 < com.length; k += 2) {
          const p = com[k] | (com[k + 1] << 8);
          if (!p) break;
          pointers.push(p);
        }
        if (pointers.length > 10) return { table, pointers };
      }
    }
  }
  throw new Error('the table of tests was not found in the program');
}

// The program with only test number `index` in its table.
export function onlyTest(com, index) {
  const { table, pointers } = findTable(com);
  const out = Buffer.from(com), t = table - 0x100;
  out[t] = pointers[index] & 255; out[t + 1] = pointers[index] >> 8; out[t + 2] = 0; out[t + 3] = 0;
  return out;
}
export const readCom = (path) => readFileSync(path);

// The tests that cost most (zexall: aluop a,<b,c,d,e,h,l,(hl),a> about 20 billion T-states, the two other aluop tests 10 and 5): on a Verilated T80 at about a
// million T-states a second they take hours. For those, `reduceTest` clears k of the bits the test's counter runs through (its second 20-byte block, the "counter mask"),
// which divides the iterations by 2^k; the same changed program then runs on our JS Z80 and the two CRCs the exerciser reports must be equal.
export const GIANTS = [5, 6, 7];
export function reduceTest(com, index, k) {
  const { table, pointers } = findTable(com);
  const out = onlyTest(com, index), p = pointers[index] - 0x100;
  const mask = p + 1 + 20;                         // flag mask byte, then the template (20 bytes), then the counter mask (20 bytes)
  let left = k;
  for (let i = mask + 19; i >= mask && left > 0; i--) for (let b = 0; b < 8 && left > 0; b++) if (out[i] & (1 << b)) { out[i] &= ~(1 << b); left--; }
  if (left) throw new Error('the counter mask of test ' + index + ' has fewer than ' + k + ' bits');
  return out;
}
