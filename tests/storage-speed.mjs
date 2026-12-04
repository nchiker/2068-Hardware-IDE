// Speed of the storage part's stream register (docs/STORAGE.md, step E1): a Z80 program reads a 192K file (the size of a
// mode 6 picture) in 256-byte pieces with INIR, in frames. Three ways with interrupts. A measurement: it fails only if
// the program does not finish or gets wrong bytes. The busy times are invented (BUSY_VT in core/storage-part.js); nothing
// here was measured on a real card or on a Pi 400.      node tests/storage-speed.mjs   (needs sjasmplus)
"use strict";
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { machine, videoRom, run, chord } from './commands-lib.mjs';
import { ENTER } from './rom-compare/keymap.mjs';
import { callCode, checker } from './lib.mjs';
import { createMemoryDisk, createSlowDisk, BUSY_VT } from '../core/storage-part.js';
import { machineFor, PRESETS } from '../core/config.js';
import { homeRom, exRom } from './lib.mjs';
import { VT_PER_FRAME, TICKS_PER_VT } from '../core/clock.js';

const { check, done } = checker();
const HERE = fileURLToPath(new URL('.', import.meta.url)), OUT = fileURLToPath(new URL('../out/', import.meta.url));
const rom = new Uint8Array(readFileSync(new URL('../roms/commands.bin', import.meta.url)));
const SIZE = 192 * 1024, PIECES = SIZE / 256;
const big = Uint8Array.from({ length: SIZE }, (_, i) => ((i * 31) ^ (i >> 7) ^ (i % 251)) & 0xFF);
const expectXor = big.reduce((a, v) => a ^ v, 0);
if (expectXor === 0) throw new Error('the test data must have an XOR that is not 0');
mkdirSync(OUT, { recursive: true });

function program(variant) {
  execFileSync('sjasmplus', ['--nologo', '--msg=war', `-DVARIANT=${variant}`, 'storage-speed.asm'], { cwd: HERE, stdio: 'inherit' });
  const bytes = new Uint8Array(readFileSync(HERE + 'storage-speed.bin'));
  execFileSync('rm', [HERE + 'storage-speed.bin']);
  return { org: 0x8000, bytes };
}
const PIECE_VT = BUSY_VT.piece;
function machineWith(storageHost) {
  const m = machineFor({ ...PRESETS[0].slots }, { home: homeRom, ex: exRom, video: videoRom }, { commandRom: rom, storageHost });
  run(m, 200); chord(m, ENTER); run(m, 20);
  return m;
}
const frames = (m) => m.memory.ram[0x5C78] | (m.memory.ram[0x5C79] << 8);

const rows = [];
for (const [variant, label] of [[0, 'interrupts on'], [1, 'DI around each piece'], [2, 'DI for the whole transfer']]) {
  const m = machine(rom);
  m.added.storage.host.put('BIG.DAT', big);
  const before = frames(m);
  const took = callCode(m, program(variant), 600);
  const counted = (frames(m) - before + 65536) % 65536;
  const ram = m.memory.ram, r = (a) => ram[0xF000 + a];
  const pieces = r(0) | (r(1) << 8);
  check(`${label}: finished, ${PIECES} pieces, XOR register right, last piece right, no error`, pieces === PIECES && r(2) === expectXor && r(3) === 0 && r(4) === 1 && ram.slice(0xA000, 0xA100).every((v, i) => v === big[SIZE - 256 + i]), `pieces ${pieces}, xor ${r(2)} against ${expectXor}, error ${r(3)}`);
  rows.push({ label, took, counted });
}
// The other way: 192K written with OTIR, then CLOSE. The file must be the buffer repeated 768 times.
{
  const m = machine(rom), ram = m.memory.ram;
  const ramp = Uint8Array.from({ length: 256 }, (_, i) => (i * 5 + 3) & 0xFF);
  ram.set(ramp, 0xA000);
  const took = callCode(m, program(3), 600), r = (a) => ram[0xF000 + a];
  const file = m.added.storage.host.get('OUT.DAT');
  check('192K written with OTIR: 768 pieces, a file of 196,608 bytes that is the buffer repeated, no error', r(4) === 1 && r(3) === 0 && file?.length === SIZE && file.every((v, i) => v === ramp[i & 255]), `${file?.length} bytes, error ${r(3)}`);
  rows.push({ label: 'WRITE 192K with OTIR, interrupts on', took, counted: NaN });
}
// The same with a host 100 times slower than the invented busy time (a piece takes 150,000 T instead of 1,500 T): the program waits on BUSY.
{
  const m = machineWith(createSlowDisk(createMemoryDisk({ 'BIG.DAT': big }), PIECE_VT * 100 * TICKS_PER_VT));
  const took = callCode(m, program(0), 4000), r = (a) => m.memory.ram[0xF000 + a];
  check('a host 100 times slower: the program waits on BUSY and still reads everything right', (r(0) | (r(1) << 8)) === PIECES && r(2) === expectXor && r(3) === 0 && r(4) === 1);
  rows.push({ label: 'READ with a host 100 times slower than the invented 1,500 T a piece', took, counted: NaN });
}
console.log('\n192K in 256-byte pieces (768 pieces), INIR to read and OTIR to write; a frame is 1/60.1145 s:');
for (const { label, took, counted } of rows) {
  console.log(`  ${label}: ${took} frames (${(took / 60.1145).toFixed(2)} s)${Number.isNaN(counted) ? '' : `; the ROM's frame counter advanced ${counted}`}`);
}
console.log(`  INIR alone: 21 T a byte, 5,376 T a piece, ${(768 * 5376 / VT_PER_FRAME).toFixed(1)} frames for 768 pieces, plus the program's loop`);
done();
