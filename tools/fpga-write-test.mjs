#!/usr/bin/env node
// Ours (storage S1), MIT. Makes, or checks, WRITE.TST: the 16 MB file that the card write check (fpga/store/card-check.asm) writes into.
//   node tools/fpga-write-test.mjs FOLDER             writes FOLDER/WRITE.TST (on the PC's own disk; YOU copy it to the card's root)
//   node tools/fpga-write-test.mjs --check FILE       reads a WRITE.TST back after the test and reports
// Every sector holds the mark WRITETST, its own number, the pass that wrote it (0 = the PC) and a pattern that follows from both.
"use strict";
import { openSync, writeSync, readFileSync, closeSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SECTORS = 32768, BYTES = SECTORS * 512;

export function sectorBytes(index, pass = 0, fill = 0x55) {
  const b = Buffer.alloc(512);
  b.write('WRITETST', 0, 'latin1'); b.writeUInt32LE(index, 8); b[12] = pass;
  for (let i = 16; i < 512; i++) b[i] = pass === 4 ? fill : (i * 7 + index + pass) & 255;
  return b;
}

export function makeFile(path) {
  const fd = openSync(path, 'w');
  const block = Buffer.alloc(512 * 1024);
  for (let i = 0; i < SECTORS; i += 1024) {
    for (let k = 0; k < 1024; k++) block.set(sectorBytes(i + k), k * 512);
    writeSync(fd, block);
  }
  closeSync(fd);
}

// { size, passes: {n: count}, bad: [numbers] }
export function checkBytes(data) {
  const passes = {}, bad = [];
  for (let i = 0; i < SECTORS && (i + 1) * 512 <= data.length; i++) {
    const s = data.subarray(i * 512, i * 512 + 512), pass = s[12];
    const want = sectorBytes(i, pass, s[16]);
    if (pass > 4 || (pass === 4 && s[16] !== 0x55 && s[16] !== 0xAA) || !s.equals(want)) bad.push(i);
    else passes[pass] = (passes[pass] ?? 0) + 1;
  }
  return { size: data.length, passes, bad };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const check = args[0] === '--check';
  const target = check ? args[1] : args[0];
  if (!target || args.length !== (check ? 2 : 1)) { console.log('use: node tools/fpga-write-test.mjs FOLDER   |   --check FILE'); process.exit(2); }
  if (resolve(target).startsWith('/dev/')) { console.log('a device, not a folder: refused'); process.exit(2); }
  if (check) {
    const r = checkBytes(readFileSync(target));
    const good = r.size === BYTES && !r.bad.length;
    console.log((good ? 'PASS' : 'FAIL') + ': ' + r.size + ' bytes; sectors by pass (0 PC, 1 sequential, 2 scattered, 3 back and forth, 4 reset test): ' + JSON.stringify(r.passes)
      + '; bad sectors: ' + r.bad.length + (r.bad.length ? ' (first ' + r.bad.slice(0, 8) + ')' : ''));
    process.exit(good ? 0 : 1);
  }
  const out = join(target, 'WRITE.TST');
  if (!statSync(target).isDirectory()) { console.log(target + ' is not a folder'); process.exit(2); }
  makeFile(out);
  console.log('made ' + out + ' (' + BYTES + ' bytes). Copy it to the ROOT of the card that may be overwritten.');
}
