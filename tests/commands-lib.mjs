// Shared by the "*" command tests: a machine with the command hardware, typed lines.
"use strict";
import { PRESETS, machineFor } from '../core/config.js';
import { MATRIX_KEY } from '../app/pc-keyboard.js';
import { keysFor, ENTER } from './rom-compare/keymap.mjs';
import { homeRom, exRom, screenText } from './lib.mjs';

export const run = (m, n) => { for (let i = 0; i < n; i++) m.runFrame(); };
export const hold = (m, names) => { for (const name of names) { const { row, bit } = MATRIX_KEY[name]; m.keyboard.matrix[row] &= ~(1 << bit); } };
export const release = (m) => m.keyboard.matrix.fill(0x1F);
export function chord(m, names) { hold(m, names); run(m, 6); release(m); run(m, 6); }
export const text = (m) => screenText(m).filter(Boolean).join(' | ');
// A machine that has just been told LOAD "" with this tape in.
export function loadTape(rom, bytes, slots = {}) {
  const m = machineFor({ ...PRESETS[0].slots, ...slots }, { home: homeRom, ex: exRom }, rom ? { commandRom: rom } : {});
  run(m, 200);
  const error = m.tape.insert(bytes);
  if (error) throw new Error(error);
  const press = (...keys) => { for (const [r, b] of keys) m.keyboard.matrix[r] &= ~(1 << b); run(m, 6); release(m); run(m, 6); };
  press([6, 3]); press([7, 1], [5, 0]); press([7, 1], [5, 0]); press([6, 0]);       // LOAD "" ENTER
  return m;
}
// rom: the command banks, or null for a stock machine.
export function machine(rom, slots = {}) {
  const m = machineFor({ ...PRESETS[0].slots, ...slots }, { home: homeRom, ex: exRom }, rom ? { commandRom: rom } : {});
  run(m, 200);
  chord(m, ENTER);                          // past the start-up screen
  run(m, 20);
  return m;
}
export const type = (m, line) => { for (const keys of keysFor(line)) chord(m, keys); };
export function enter(m, line, frames = 80) {
  type(m, line);
  chord(m, ENTER);
  run(m, frames);
  return text(m);
}
