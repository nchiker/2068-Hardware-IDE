// Ours (F7 part 2), MIT. Reads a 2068 screen (display RAM bytes) back as text through the boot font (fpga/build/boot.mjs fontBytesFull: glyphs of 8 bytes, ASCII $20-$7A), and the attribute bytes.
"use strict";
import { fontBytesFull } from '../../build/boot.mjs';

const F = fontBytesFull();
const BY_GLYPH = new Map();
for (let g = F.length / 8 - 1; g >= 0; g--) BY_GLYPH.set(Array.from(F.subarray(g * 8, g * 8 + 8)).join(','), String.fromCharCode(32 + g));
const cellAddr = (r, c, l) => 0x4000 + ((r & 0x18) << 8) + (l << 8) + ((r & 7) << 5) + c;
export function cellChar(mem, r, c) {
  const key = Array.from({ length: 8 }, (_, l) => mem[cellAddr(r, c, l)]).join(',');
  return BY_GLYPH.get(key) ?? '#';           // '#' = a cell that is not a glyph of the font
}
export const rowText = (mem, r) => Array.from({ length: 32 }, (_, c) => cellChar(mem, r, c)).join('').replace(/\s+$/, '');
export const screenText = (mem) => Array.from({ length: 24 }, (_, r) => rowText(mem, r));
export const attrRow = (mem, r) => Array.from({ length: 32 }, (_, c) => mem[0x5800 + r * 32 + c]);
// the menu's rows are bars with a margin: cells 1 to 30 one value, the two edge cells plain ($38). Returns the value of the bar, or -1
export const rowAttr = (mem, r) => { const a = attrRow(mem, r), bar = a.slice(1, 31); return a[0] === 0x38 && a[31] === 0x38 && bar.every((x) => x === bar[0]) ? bar[0] : -1; };
