// Ours (F7 part 2), MIT. Builds the boot program (F7_BRIEF.md 5): font.inc from fpga/gen.mjs's glyph table, sjasmplus -> out/fpga/boot/boot.bin (<= 12,288 bytes, padded with $FF), boot.hex ($readmemh),
// boot.lst (the listing, kept), SHA-256 printed. Fails when the listing has DD or FD followed by 03, 0B, 13 or 1B (T80's DD/FD bug of F-19 (a)).
//   node fpga/build/boot.mjs        or  import { buildBoot } from './boot.mjs'
"use strict";
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { GLYPHS } from '../gen.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
export const BOOT_OUT = ROOT + 'out/fpga/boot/';
export const BOOT_SIZE = 12288;      // six 2K block RAMs: $0000-$2FFF of HOME while the boot latch is open

// 64 glyphs x 8 bytes: glyph row k (0-6) is pixel line k + 1 of the cell, glyph bits 4..0 at pixel bits 6..2; line 0 and line 7 blank.
export function fontBytes() {
  const out = [];
  for (let code = 32; code < 96; code++) {
    const rows = GLYPHS[String.fromCharCode(code)].split(' ');
    out.push(0);
    for (let k = 0; k < 7; k++) out.push(parseInt(rows[k], 2) << 2);
  }
  return Uint8Array.from(out);
}

// The lowercase letters (ours), screen rows 0 to 6 of a cell (the baseline is row 6); g, j, p, q and y have an eighth row below it. Only the boot program has them.
const LOWER = {
  a: '00000 00000 01110 00001 01111 10001 01111', b: '10000 10000 11110 10001 10001 10001 11110', c: '00000 00000 01110 10000 10000 10001 01110',
  d: '00001 00001 01111 10001 10001 10001 01111', e: '00000 00000 01110 10001 11111 10000 01110', f: '00110 01001 01000 11100 01000 01000 01000',
  g: '00000 00000 01111 10001 10001 01111 00001 01110', h: '10000 10000 10110 11001 10001 10001 10001', i: '00100 00000 01100 00100 00100 00100 01110',
  j: '00010 00000 00110 00010 00010 00010 10010 01100', k: '10000 10000 10010 10100 11000 10100 10010', l: '01100 00100 00100 00100 00100 00100 01110',
  m: '00000 00000 11010 10101 10101 10101 10101', n: '00000 00000 10110 11001 10001 10001 10001', o: '00000 00000 01110 10001 10001 10001 01110',
  p: '00000 00000 11110 10001 10001 11110 10000 10000', q: '00000 00000 01111 10001 10001 01111 00001 00001', r: '00000 00000 10110 11001 10000 10000 10000',
  s: '00000 00000 01111 10000 01110 00001 11110', t: '01000 01000 11100 01000 01000 01001 00110', u: '00000 00000 10001 10001 10001 10011 01101',
  v: '00000 00000 10001 10001 10001 01010 00100', w: '00000 00000 10001 10001 10101 10101 01010', x: '00000 00000 10001 01010 00100 01010 10001',
  y: '00000 00000 10001 10001 10001 01111 00001 01110', z: '00000 00000 11111 00010 00100 01000 11111',
};
// The boot program's glyphs, ASCII $20-$7A: fontBytes's 64, then ` (drawn as ?) and a to z, 8 bytes each.
export function fontBytesFull() {
  const out = [], caps = fontBytes();
  for (let g = 0; g < 64; g++) out.push(...caps.subarray(g * 8 + 1, g * 8 + 8), 0);      // one line up: rows 0-6, row 7 left for the descenders
  out.push(...out.slice(31 * 8, 32 * 8));
  for (const rows of Object.values(LOWER)) { const r = rows.split(' ').map((x) => parseInt(x, 2) << 2); while (r.length < 8) r.push(0); out.push(...r); }
  return Uint8Array.from(out);
}

// The date on the menu: that of the commit HEAD is (so a build can be repeated), not the clock's.
export function buildDate() {
  try {
    const d = execFileSync('git', ['log', '-1', '--format=%cs'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
  } catch { /* not a git tree */ }
  return '----------';
}

// The boot program's own form of the font: 5 bytes a glyph, one a column (left first), pixel line 1 in bit 7 (shared/text.inc, FONT5).
export function fontColumns() {
  const f = fontBytesFull(), out = [];
  for (let g = 0; g < f.length / 8; g++) for (let x = 6; x >= 2; x--) out.push([0, 1, 2, 3, 4, 5, 6, 7].reduce((n, l) => n | (((f[g * 8 + l] >> x) & 1) << (7 - l)), 0));
  return Uint8Array.from(out);
}

export function buildBoot() {
  mkdirSync(BOOT_OUT, { recursive: true });
  const f = fontColumns();
  let inc = 'S_DATE:   dz "' + buildDate() + '"\nFONT:\n';
  for (let i = 0; i < f.length; i += 5) inc += '        db ' + Array.from(f.subarray(i, i + 5)).map((b) => '$' + b.toString(16).padStart(2, '0')).join(',') + '\n';
  writeFileSync(BOOT_OUT + 'font.inc', inc);
  execFileSync('sjasmplus', ['--nologo', '--msg=war', '--raw=' + BOOT_OUT + 'boot.raw', '--lst=' + BOOT_OUT + 'boot.lst', '--sym=' + BOOT_OUT + 'boot.sym', '-I' + BOOT_OUT, ROOT + 'fpga/boot/boot.asm'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  const raw = readFileSync(BOOT_OUT + 'boot.raw');
  if (raw.length > BOOT_SIZE) throw new Error('the boot image is ' + raw.length + ' bytes, over ' + BOOT_SIZE);
  const bin = Buffer.alloc(BOOT_SIZE, 0xFF); raw.copy(bin);
  // the T80 bug: DD or FD followed by an INC/DEC of BC or DE (03, 0B, 13, 1B) as an instruction (checked on the bytes: no data of ours has these pairs)
  for (let i = 0; i + 1 < raw.length; i++) if ((raw[i] === 0xDD || raw[i] === 0xFD) && [0x03, 0x0B, 0x13, 0x1B].includes(raw[i + 1])) throw new Error('DD/FD followed by ' + raw[i + 1].toString(16) + ' at ' + i.toString(16));
  writeFileSync(BOOT_OUT + 'boot.bin', bin);
  writeFileSync(BOOT_OUT + 'boot.hex', Array.from(bin).map((b) => b.toString(16).padStart(2, '0')).join('\n') + '\n');
  for (let k = 0; k < 6; k++) writeFileSync(BOOT_OUT + 'boot' + k + '.hex', Array.from(bin.subarray(k * 2048, k * 2048 + 2048)).map((b) => b.toString(16).padStart(2, '0')).join('\n') + '\n');     // the six 2K block RAMs of ts_bootrom
  return { bin, used: raw.length, sha256: createHash('sha256').update(bin).digest('hex') };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const r = buildBoot();
  console.log('boot image: ' + r.used + ' of ' + BOOT_SIZE + ' bytes, sha256 ' + r.sha256);
}
