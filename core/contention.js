// How the video chip holds up the CPU. See docs/ACCURACY.md.
"use strict";

import { VT_PER_FRAME, VT_PER_LINE, TICKS_PER_VT } from './clock.js';

const SCREEN_LINES = 192, FIRST_SCREEN_LINE = 40, DELAYED_VT = 128;
const PATTERN = [6, 5, 4, 3, 2, 1, 0, 0];

// The first delayed T-state of the frame, counted from the interrupt. NOT measured. Every value tried from
// 8967 to 9186 gave probe counts within 1 of the real machine's and none matched all of them, so the probes
// cannot choose one (tests/hardware-probes.mjs --sweep). This is the value that lines up with where the
// picture starts (T 8992, as TSRun); Fuse uses 9168.
export const DEFAULT_FIRST_VT = FIRST_SCREEN_LINE * VT_PER_LINE + 31;

function delayTable(firstVT) {
  const table = new Uint8Array(VT_PER_FRAME);
  for (let line = 0; line < SCREEN_LINES; line++) {
    for (let i = 0; i < DELAYED_VT; i++) table[firstVT + line * VT_PER_LINE + i] = PATTERN[i & 7];
  }
  return table;
}

// A model: which addresses are delayed (by address alone, whatever bank is paged there), the delay for each
// video T-state, and which port low bytes behave like the 48K "ULA ports".
export function createContention(name, firstVT = DEFAULT_FIRST_VT) {
  if (name === 'none') return null;
  if (name !== 'measured' && name !== 'fuse') throw new Error('unknown contention model: ' + name);
  const ulaPort = new Uint8Array(256);
  // Measured: every low byte tried ($FB $FE $FF $F4) behaved alike; untested ones are assumed the same.
  for (let low = 0; low < 256; low++) ulaPort[low] = name === 'measured' || low === 0xF4 || low === 0xFE || low === 0xFF ? 1 : 0;
  return { name, chunks: Uint8Array.from([0, 0, 1, 1, 0, 0, 0, 0]), table: delayTable(firstVT), ulaPort };
}

// Ticks the CPU waits for an access that starts at `tick` in a frame that began at `frameStart`.
// The wait ends where the pattern's delay would end at stock speed. For a faster CPU that is an ASSUMPTION
// of ours (no such machine exists): it waits for the same free slot of the unchanged video chip.
export function waitTicks(table, tick, frameStart) {
  const since = tick - frameStart;
  let vt = (since / TICKS_PER_VT) | 0;
  if (vt >= VT_PER_FRAME) vt -= VT_PER_FRAME;
  const d = table[vt];
  return d === 0 ? 0 : d * TICKS_PER_VT - (since & (TICKS_PER_VT - 1));
}
