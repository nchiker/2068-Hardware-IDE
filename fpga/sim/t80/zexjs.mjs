// Runs a ZEX .com image on our JS Z80 (core/z80.js) and returns its text output and T-state count: the reference for the reduced tests.
// (tests/zex.mjs does the same for the whole program; this takes an image already in memory.)
"use strict";
import { createZ80 } from '../../../core/z80.js';

export function runZexJs(image) {
  const ram = new Uint8Array(0x10000);
  ram.set(image, 0x100); ram[5] = 0xC9; ram[6] = 0x00; ram[7] = 0xF0;
  let t = 0, out = '';
  const cpu = createZ80({
    fetch: (a) => { t += 4; return ram[a]; }, read: (a) => { t += 3; return ram[a]; }, write: (a, v) => { t += 3; ram[a] = v; },
    idle: (a, n) => { t += n; }, in: () => { t += 4; return 0xFF; }, out: () => { t += 4; }, ack: () => 0xFF,
  });
  const s = cpu.state; s.pc = 0x100;
  while (s.pc !== 0) {
    if (s.pc === 5) {
      if (s.c === 2) out += String.fromCharCode(s.e);
      else if (s.c === 9) for (let a = (s.d << 8) | s.e; ram[a] !== 0x24; a = (a + 1) & 0xFFFF) out += String.fromCharCode(ram[a]);
    }
    cpu.step();
  }
  return { out, ticks: t };
}
