#!/usr/bin/env node
// Build probes/paging.asm into tapes/paging.tap and .wav: a BASIC loader that runs itself, then the code.
//   node probes/build.mjs        (needs sjasmplus)
"use strict";
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { toTap, toWav } from '../tools/make-tape.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const ORG = 32768;
const CLEAR = 0xFD, LOAD = 0xEF, CODE = 0xAF, RANDOMIZE = 0xF9, USR = 0xC0, STOP = 0xE2;

execFileSync('sjasmplus', ['--nologo', '--msg=war', 'paging.asm'], { cwd: HERE, stdio: 'inherit' });
const code = readFileSync(HERE + 'paging.bin');
rmSync(HERE + 'paging.bin');

const text = (s) => [...Buffer.from(s)];
const num = (n) => [...text(String(n)), 0x0E, 0, 0, n & 255, n >> 8, 0];     // digits + the stored binary form
const line = (no, body) => [no >> 8, no & 255, (body.length + 1) & 255, (body.length + 1) >> 8, ...body, 0x0D];
const basic = [
  ...line(10, [CLEAR, ...num(ORG - 1), 0x3A, LOAD, 0x22, 0x22, CODE, 0x3A, RANDOMIZE, USR, ...num(ORG)]),
  ...line(20, [STOP]),
];
const block = (flag, data) => {
  const b = [flag, ...data];
  return Uint8Array.from([...b, b.reduce((a, v) => a ^ v, 0)]);
};
const header = (type, name, length, p1, p2) =>
  block(0x00, [type, ...text(name.padEnd(10)), length & 255, length >> 8, p1 & 255, p1 >> 8, p2 & 255, p2 >> 8]);
const blocks = [
  header(0, 'paging', basic.length, 10, basic.length), block(0xFF, basic),
  header(3, 'pagingcode', code.length, ORG, 32768), block(0xFF, [...code]),
];
writeFileSync(HERE + '../tapes/paging.tap', toTap(blocks));
const wav = toWav(blocks);
writeFileSync(HERE + '../tapes/paging.wav', wav);
console.log(`paging: ${code.length} bytes of code; tapes/paging.wav is ${((wav.length - 44) / wav.readUInt32LE(24)).toFixed(0)} s`);
