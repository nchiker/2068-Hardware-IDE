#!/usr/bin/env node
// Ours (storage step A), MIT. Writes the test files for the board's `c:` into a directory or a mounted card. LOAD "c:HELLO" reads a different file in each ROM set:
// FILES/HELLO.TAP (Classic + * commands: a BASIC program that starts itself at line 10, the two blocks stock SAVE "c:HELLO" LINE 10 writes) and FILES/HELLO.BAS (LeapNext: the program as plain text, CR after
// each line, as its SAVE writes it). Step B adds F01.TXT to F15.TXT (F01: 100 bytes, F15: 1,500), so that FILES holds 17 files and CAT needs two DIR pages.
//   node tools/fpga-card-files.mjs DIR          DIR/FILES/HELLO.TAP, HELLO.BAS, F01.TXT ... F15.TXT
"use strict";
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { toTap } from './make-tape.mjs';

const PRINT = 0xF5, BORDER = 0xE7, NUMBER = 0x0E;
const num = (n) => [...Buffer.from(String(n)), NUMBER, 0, 0, n & 255, n >> 8, 0];
const line = (no, body) => [no >> 8, no & 255, (body.length + 1) & 255, (body.length + 1) >> 8, ...body, 0x0D];
const print = (text) => [PRINT, 0x22, ...Buffer.from(text), 0x22];
const prog = [...line(10, [BORDER, ...num(4)]), ...line(20, print('HELLO FROM THE SD CARD')), ...line(30, print('LOADED BY c:'))];
const block = (flag, data) => { const b = [flag, ...data]; return Uint8Array.from([...b, b.reduce((a, v) => a ^ v, 0)]); };
const header = [0, ...Buffer.from('HELLO'.padEnd(10)), prog.length & 255, prog.length >> 8, 10, 0, prog.length & 255, prog.length >> 8];

const dir = process.argv[2];
if (!dir) { console.log('usage: node tools/fpga-card-files.mjs DIR'); process.exit(2); }
const bytes = toTap([block(0x00, header), block(0xFF, prog)]);
mkdirSync(join(dir, 'FILES'), { recursive: true });
writeFileSync(join(dir, 'FILES', 'HELLO.TAP'), bytes);
console.log(join(dir, 'FILES', 'HELLO.TAP') + ': ' + bytes.length + ' bytes');
const bas = 'BORDER 4\rPRINT "HELLO FROM THE SD CARD"\rPRINT "LOADED BY c:"\r';       // LeapNext's program lines have no numbers
writeFileSync(join(dir, 'FILES', 'HELLO.BAS'), bas);
console.log(join(dir, 'FILES', 'HELLO.BAS') + ': ' + bas.length + ' bytes');
for (let i = 1; i <= 15; i++) writeFileSync(join(dir, 'FILES', 'F' + String(i).padStart(2, '0') + '.TXT'), ('FILE ' + i + '\r').repeat(300).slice(0, i * 100));
console.log(join(dir, 'FILES') + ': F01.TXT to F15.TXT, 17 files in all');
