// Ours, MIT. F8 board check 5: out/fpga/gw-readback.tap, a BASIC program that loads and runs demos/gateway-readback.asm, then prints each bank number with its 16-bit sum.
"use strict";
import { writeFileSync, mkdirSync } from 'node:fs';
import { assemble, basicTape } from '../demos/basic-tape.mjs';
const code = assemble('gateway-readback');
const lines = [[10, 'CLEAR 32767: LOAD ""CODE: RANDOMIZE USR 32768'], [20, 'CLS'],
  [30, 'FOR n=0 TO PEEK 32848'], [40, 'PRINT n;" ";PEEK (36864+2*n)+256*PEEK (36865+2*n)'], [50, 'NEXT n'], [60, 'PRINT "DONE"']];
mkdirSync(new URL('../out/fpga/', import.meta.url), { recursive: true });
writeFileSync(new URL('../out/fpga/gw-readback.tap', import.meta.url), basicTape('readback', lines, code, 32768));
console.log('out/fpga/gw-readback.tap, ' + code.length + ' bytes of code');
