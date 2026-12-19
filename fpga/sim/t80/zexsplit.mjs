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
