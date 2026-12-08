// Shared by the *sprites tests (docs/STEP_P_PLAN.md): a lab with the "*" commands and an SCLD 2, reading a BASIC number
// array out of memory, and the sprite records.
"use strict";
import { readFileSync } from 'node:fs';
import { machine, enter } from './commands-lib.mjs';

export const rom = new Uint8Array(readFileSync(new URL('../roms/commands.bin', import.meta.url)));
const VARS = 23627;
export const lab = (mode = 2, slots = {}, draw = true) => {
  const m = machine(rom, { memory: 'plus-128k', video: 'scld2', ...slots }, draw);
  if (mode) enter(m, `*mode ${mode}`);
  return m;
};
// A number array: { dims: [...], at: the address of its first element }, or null.
export function arrayAt(m, letter) {
  const ram = m.memory.ram, word = (a) => ram[a] | (ram[a + 1] << 8);
  const code = letter.charCodeAt(0) & 31;
  for (let at = word(VARS); ram[at] !== 0x80;) {
    const type = ram[at] & 0xE0;
    if (type === 0x80 && (ram[at] & 31) === code) {
      const dims = Array.from({ length: ram[at + 3] }, (_, i) => word(at + 4 + 2 * i));
      return { dims, at: at + 4 + 2 * dims.length };
    }
    if (type === 0x60) at += 6;
    else if (type === 0xE0) at += 19;
    else if (type === 0xA0) { do at++; while (!(ram[at] & 0x80)); at += 6; }
    else at += 3 + word(at + 1);
  }
  return null;
}
// The five bytes of a number as a value (stock's two forms).
export function valueOf(bytes) {
  const [e, s, lo, hi, last] = bytes;
  if (e === 0) return (lo | (hi << 8)) - (s & 0x80 ? 65536 : 0);
  const mantissa = ((s | 0x80) * 2 ** 24) + (lo << 16) + (hi << 8) + last;
  return (s & 0x80 ? -1 : 1) * mantissa * 2 ** (e - 128 - 32);
}
// Every element's five bytes, and its rows of values.
export const bytesOf = (m, letter) => {
  const a = arrayAt(m, letter), n = a.dims.reduce((p, d) => p * d, 1) * 5;
  return m.memory.ram.slice(a.at, a.at + n);
};
export function rowsOf(m, letter) {
  const a = arrayAt(m, letter), [rows, columns] = a.dims;
  return Array.from({ length: rows }, (_, i) => Array.from({ length: columns }, (_, j) => valueOf(m.memory.ram.subarray(a.at + (i * columns + j) * 5, a.at + (i * columns + j + 1) * 5))));
}
// Sprite n's record: x, the line of its top, shape, flags.
export function sprite(m, n, live = false) {
  const r = m.added.video.sprite(n, live), s16 = (i) => ((r[i] | (r[i + 1] << 8)) << 16) >> 16;
  return { x: s16(0), top: s16(2), shape: r[4], flags: r[5], raw: [...r] };
}
