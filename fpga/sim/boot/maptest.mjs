// Ours (F7 part 3), MIT. Builds fpga/sim/boot/maptest.asm (the bench-only boot image of the unit fpga-rom-map) with sjasmplus into out/fpga/rom/maptest.bin (padded with $FF to 12,288; marker bytes in blocks 3, 4 and 5) and maptest0-5.hex
// (the six block RAM files of ts_bootrom), and returns the pattern the image writes into bank 2: [{ at, bytes }] (P0 at 0, SEG1 at $2000, SEG2 at $4000, SEG3 at $10000).
"use strict";
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
export const MAP_OUT = ROOT + 'out/fpga/rom/';
export function buildMapTest() {
  mkdirSync(MAP_OUT, { recursive: true });
  execFileSync('sjasmplus', ['--nologo', '--msg=war', '--raw=' + MAP_OUT + 'maptest.raw', '--sym=' + MAP_OUT + 'maptest.sym', ROOT + 'fpga/sim/boot/maptest.asm'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  const raw = readFileSync(MAP_OUT + 'maptest.raw');
  if (raw.length > 0x1800) throw new Error('maptest is ' + raw.length + ' bytes');
  const bin = Buffer.alloc(12288, 0xFF); raw.copy(bin); bin[0x1800] = 0x5A; bin[0x2000] = 0x3C; bin[0x2FFF] = 0xC3;      // block 3 is read, block 4's first byte, and the last byte of the ROM
  writeFileSync(MAP_OUT + 'maptest.bin', bin);
  for (let k = 0; k < 6; k++) writeFileSync(MAP_OUT + 'maptest' + k + '.hex', Array.from(bin.subarray(k * 2048, k * 2048 + 2048)).map((b) => b.toString(16).padStart(2, '0')).join('\n') + '\n');
  const sym = {}; for (const l of readFileSync(MAP_OUT + 'maptest.sym', 'utf8').split('\n')) { const m = /^([A-Za-z0-9_.]+): EQU 0x([0-9A-Fa-f]+)/.exec(l); if (m) sym[m[1]] = parseInt(m[2], 16); }
  for (const k of ['P0IMG', 'P0LEN', 'SEG1', 'SEG2', 'SEG3']) if (sym[k] === undefined) throw new Error('maptest.sym has no ' + k);
  const seg = (at, from, n) => ({ at, bytes: Uint8Array.from(bin.subarray(from, from + n)) });
  return { bin, sym, pattern: [seg(0, sym.P0IMG, sym.P0LEN), seg(0x2000, sym.SEG1, 256), seg(0x4000, sym.SEG2, 256), seg(0x10000, sym.SEG3, 256)] };
}
