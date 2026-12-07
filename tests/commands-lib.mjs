// Shared by the "*" command tests: a machine with the command hardware, typed lines.
"use strict";
import { PRESETS, machineFor } from '../core/config.js';
import { MATRIX_KEY } from '../app/pc-keyboard.js';
import { keysFor, ENTER } from './rom-compare/keymap.mjs';
import { homeRom, exRom, screenText } from './lib.mjs';
import { readFileSync } from 'node:fs';

// The video ROM the lab fits with the "*" commands and an SCLD 2 (rom-video/build.mjs): *mode 1 and 2 turn it on.
const romFile = (name) => readFileSync(new URL(`../roms/${name}`, import.meta.url));
export const videoRom = { image: new Uint8Array(romFile('ts2068-0-video.rom')), bank: new Uint8Array(romFile('screen-bank.bin')),
  bigBanks: [new Uint8Array(romFile('screen-bank-64x24.bin')), new Uint8Array(romFile('screen-bank-64x48.bin'))], table: JSON.parse(romFile('video-doors.json')) };

// Painting is most of a frame's time in the big modes. A test that looks at the picture only between runs calls
// paintLastOnly(): then only the last PAINTED frames of a longer run are painted. The beam moves and the machine answers
// the same either way (core/raster.js); what frame() gives after a run is the same.
const PAINTED = 3;
let sparing = false;
export const paintLastOnly = () => { sparing = true; };
export const run = (m, n) => {
  const painting = m.video.videoOn;           // a machine made not to paint stays so
  for (let i = 0; i < n; i++) {
    if (sparing && n > PAINTED) m.video.videoOn = painting && i >= n - PAINTED;
    m.runFrame();
  }
};
export const hold = (m, names) => { for (const name of names) { const { row, bit } = MATRIX_KEY[name]; m.keyboard.matrix[row] &= ~(1 << bit); } };
export const release = (m) => m.keyboard.matrix.fill(0x1F);
export function chord(m, names) { hold(m, names); run(m, 6); release(m); run(m, 6); }
export const text = (m) => screenText(m).filter(Boolean).join(' | ');
// A machine that has just been told LOAD "" with this tape in.
export function loadTape(rom, bytes, slots = {}) {
  const m = machineFor({ ...PRESETS[0].slots, ...slots }, { home: homeRom, ex: exRom, video: videoRom }, rom ? { commandRom: rom } : {});
  run(m, 200);
  const error = m.tape.insert(bytes);
  if (error) throw new Error(error);
  const press = (...keys) => { for (const [r, b] of keys) m.keyboard.matrix[r] &= ~(1 << b); run(m, 6); release(m); run(m, 6); };
  press([6, 3]); press([7, 1], [5, 0]); press([7, 1], [5, 0]); press([6, 0]);       // LOAD "" ENTER
  return m;
}
// rom: the command banks, or null for a stock machine. draw false: no picture is painted (memory, ports and the chip's answers are the same).
export function machine(rom, slots = {}, draw = true) {
  const m = machineFor({ ...PRESETS[0].slots, ...slots }, { home: homeRom, ex: exRom, video: videoRom }, rom ? { commandRom: rom } : {});
  m.video.videoOn = draw;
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
