#!/usr/bin/env node
// Build probes/<name>.asm into tapes/<name>.tap and .wav: a BASIC loader that runs itself, then the code.
//   node probes/build.mjs [paging|ports|ports2|sc3-check]  (needs sjasmplus; default paging). ports2: ports.asm for $37 and $6F
"use strict";
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { toTap, toWav } from '../tools/make-tape.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const ORG = 32768;
const CLEAR = 0xFD, LOAD = 0xEF, CODE = 0xAF, RANDOMIZE = 0xF9, USR = 0xC0, STOP = 0xE2;

const name = process.argv[2] ?? 'paging';
const DEMOS = ['pi-pins', 'storage-hw', 'memory-banks', 'scld2-colours', 'scld2-modes', 'scld2-connect', 'scld2-speed', 'scld2-flip', 'scld2-draw', 'scld2-sprites', 'mouse'];
if (!['paging', 'ports', 'ports2', 'sc3-check', ...DEMOS].includes(name)) throw new Error(`which program: paging, ports, ${DEMOS.join(' or ')}`);
// Probes live here and make tapes/; device demos live in demos/ and make their tape beside the source.
// memory-banks is a test of the added memory (the Added memory demo is BASIC now): its source and tape are in tests/.
const demo = DEMOS.includes(name), SOURCE = name === 'memory-banks' ? HERE + '../tests/' : demo ? HERE + '../demos/' : HERE, TAPES = demo ? SOURCE : HERE + '../tapes/';
const asm = name === 'ports2' ? 'ports' : name;
execFileSync('sjasmplus', ['--nologo', '--msg=war', `--inc=${HERE}../demos/`, ...(name === 'ports2' ? ['-DSECOND'] : []), `${asm}.asm`], { cwd: SOURCE, stdio: 'inherit' });
const code = readFileSync(SOURCE + `${asm}.bin`);
rmSync(SOURCE + `${asm}.bin`);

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
  header(0, name.slice(0, 10), basic.length, 10, basic.length), block(0xFF, basic),
  header(3, `${name}code`.slice(0, 10), code.length, ORG, 32768), block(0xFF, [...code]),
];
writeFileSync(TAPES + `${name}.tap`, toTap(blocks));
const wav = toWav(blocks);
if (!demo) writeFileSync(TAPES + `${name}.wav`, wav);          // demos need hardware a real 2068 lacks
console.log(demo ? `${name}: ${code.length} bytes of code; ${SOURCE.endsWith('tests/') ? 'tests' : 'demos'}/${name}.tap` : `${name}: ${code.length} bytes of code; tapes/${name}.wav is ${((wav.length - 44) / wav.readUInt32LE(24)).toFixed(0)} s`);
