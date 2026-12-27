// Ours (storage S0), MIT. Builds the storage program (fpga/STORAGE_BRIEF.md 9, 10): sjasmplus -> out/fpga/store/STORAGE.BIN, with the header's length and sum
// filled in. Fails when the image has DD or FD followed by 03, 0B, 13 or 1B (T80's bug, F-19 (a)) or is over 32K.
//   node fpga/build/store.mjs        or  import { buildStore } from './store.mjs'
"use strict";
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fontBytes } from './boot.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
export const STORE_OUT = ROOT + 'out/fpga/store/';
export const STORE_MAX = 0x8000, STORE_ENTRY = 0x0010, STORE_VERSION = 1;

export const STUB_ASM = ROOT + 'fpga/store/stub.asm';
// STORAGE.BIN is built with NET (the network registers, fpga/store/net.inc; step E3).
export function buildStore({ source = ROOT + 'fpga/store/store.asm', name = 'STORAGE', defines = name === 'STORAGE' ? ['NET'] : [] } = {}) {
  mkdirSync(STORE_OUT, { recursive: true });
  const raw = STORE_OUT + name + '.raw';
  execFileSync('sjasmplus', ['--nologo', '--msg=war', ...defines.map((d) => '-D' + d), '--raw=' + raw, '--lst=' + STORE_OUT + name + '.lst', '--sym=' + STORE_OUT + name + '.sym', '-I' + ROOT + 'fpga/store', '-I' + ROOT + 'fpga/boot', source], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  const bin = Buffer.from(readFileSync(raw));
  if (bin.length > STORE_MAX) throw new Error('the storage program is ' + bin.length + ' bytes, over ' + STORE_MAX);
  for (let i = 0; i + 1 < bin.length; i++) if ((bin[i] === 0xDD || bin[i] === 0xFD) && [0x03, 0x0B, 0x13, 0x1B].includes(bin[i + 1])) throw new Error('DD/FD followed by ' + bin[i + 1].toString(16) + ' at ' + i.toString(16));
  let sum = 0; for (let i = STORE_ENTRY; i < bin.length; i++) sum = (sum + bin[i]) & 0xFFFF;
  bin.writeUInt16LE(bin.length, 8); bin.writeUInt16LE(sum, 10);
  writeFileSync(STORE_OUT + name + '.BIN', bin);
  return { bin, sum, sha256: createHash('sha256').update(bin).digest('hex') };
}

// S1: the card write check, a test boot image in place of boot.bin (6,144 bytes, padded with $FF; the .hex files are the ones ts_bootrom reads)
export const CHECK_SIZE = 8192;
export function buildCheck({ defines = [], name = 'card-check' } = {}) {
  mkdirSync(STORE_OUT, { recursive: true });
  const f = fontBytes();
  let inc = 'FONT:\n';
  for (let i = 0; i < f.length; i += 8) inc += '        db ' + Array.from(f.subarray(i, i + 8)).map((b) => '$' + b.toString(16).padStart(2, '0')).join(',') + '\n';
  writeFileSync(STORE_OUT + 'font.inc', inc);
  const raw = STORE_OUT + name + '.raw';
  execFileSync('sjasmplus', ['--nologo', '--msg=war', ...defines.map((d) => '-D' + d), '--raw=' + raw, '--lst=' + STORE_OUT + name + '.lst', '--sym=' + STORE_OUT + name + '.sym', '-I' + STORE_OUT, '-I' + ROOT + 'fpga/store', '-I' + ROOT + 'fpga/boot', ROOT + 'fpga/store/card-check.asm'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  const code = readFileSync(raw);
  if (code.length > CHECK_SIZE) throw new Error('the check image is ' + code.length + ' bytes, over ' + CHECK_SIZE);
  const bin = Buffer.alloc(CHECK_SIZE, 0xFF); code.copy(bin);
  // (a bench-only planted build is not held to it: the check is by bytes, and an address can look like the pair)
  if (!defines.includes('PLANT_BASE')) for (let i = 0; i + 1 < code.length; i++) if ((code[i] === 0xDD || code[i] === 0xFD) && [0x03, 0x0B, 0x13, 0x1B].includes(code[i + 1])) throw new Error('DD/FD followed by ' + code[i + 1].toString(16) + ' at ' + i.toString(16));
  const hex = (b) => Array.from(b).map((x) => x.toString(16).padStart(2, '0')).join('\n') + '\n';
  writeFileSync(STORE_OUT + name + '.bin', bin);
  writeFileSync(STORE_OUT + name + '.hex', hex(bin));
  const rom = Buffer.alloc(6 * 2048, 0xFF); bin.copy(rom);
  for (let k = 0; k < 6; k++) writeFileSync(STORE_OUT + name + k + '.hex', hex(rom.subarray(k * 2048, k * 2048 + 2048)));       // the six 2K block RAMs of ts_bootrom (build.mjs --card-check)
  return { bin, used: code.length, sha256: createHash('sha256').update(bin).digest('hex') };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const r = buildStore(), c = buildCheck();
  console.log('storage program: ' + r.bin.length + ' bytes, sha256 ' + r.sha256);
  console.log('card check boot image: ' + c.used + ' of ' + CHECK_SIZE + ' bytes, sha256 ' + c.sha256);
}
