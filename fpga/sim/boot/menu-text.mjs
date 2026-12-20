// Ours (F7 part 2), MIT. Reads a 2068 screen (display RAM bytes) back as text through the boot font (fpga/build/boot.mjs fontBytes: 64 glyphs of 8 bytes, ASCII $20-$5F), and the attribute bytes.
"use strict";
import { fontBytes } from '../../build/boot.mjs';

const F = fontBytes();
const BY_GLYPH = new Map();
for (let g = 0; g < 64; g++) BY_GLYPH.set(Array.from(F.subarray(g * 8, g * 8 + 8)).join(','), String.fromCharCode(32 + g));
const cellAddr = (r, c, l) => 0x4000 + ((r & 0x18) << 8) + (l << 8) + ((r & 7) << 5) + c;
export function cellChar(mem, r, c) {
  const key = Array.from({ length: 8 }, (_, l) => mem[cellAddr(r, c, l)]).join(',');
  return BY_GLYPH.get(key) ?? '#';           // '#' = a cell that is not a glyph of the font
}
export const rowText = (mem, r) => Array.from({ length: 32 }, (_, c) => cellChar(mem, r, c)).join('').replace(/\s+$/, '');
export const screenText = (mem) => Array.from({ length: 24 }, (_, r) => rowText(mem, r));
export const attrRow = (mem, r) => Array.from({ length: 32 }, (_, c) => mem[0x5800 + r * 32 + c]);
// every attribute of a row is the same value? returns it or -1
export const rowAttr = (mem, r) => { const a = attrRow(mem, r); return a.every((x) => x === a[0]) ? a[0] : -1; };
