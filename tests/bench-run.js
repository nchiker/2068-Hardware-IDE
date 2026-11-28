// Speed of the real machine, shared by Node (bench.mjs) and the browser page (bench.html).
// Each case is run three times; the median is reported as a multiple of real time.
"use strict";
import { createMachine } from '../core/machine.js';
import { FRAME_HZ } from '../core/clock.js';

// $8000: ld hl,$4000 / ld (hl),a / ld de,$4001 / ld bc,$17FF / ldir / inc a / out ($FE),a / jr $8000
const HAMMER = [0x21, 0x00, 0x40, 0x77, 0x11, 0x01, 0x40, 0x01, 0xFF, 0x17, 0xED, 0xB0, 0x3C, 0xD3, 0xFE, 0x18, 0xEF];
const CASES = [
  ['stock ROM idle', {}, false],
  ['screen hammer', { contention: 'none' }, true],
  ['screen hammer + contention', {}, true],
  ['screen hammer + contention, 4x CPU', { speed: 4 }, true],
  ['screen hammer + contention, 8x CPU', { speed: 8 }, true],
];

export function runBench(homeRom, exRom, { frames = 300 } = {}) {
  const rows = [];
  for (const [name, options, hammer] of CASES) {
    for (const video of [true, false]) {
      const rates = [];
      for (let run = 0; run < 3; run++) {
        const m = createMachine({ homeRom, exRom, ...options });
        m.video.videoOn = video;
        for (let i = 0; i < 180; i++) m.runFrame();
        if (hammer) { m.memory.ram.set(HAMMER, 0x8000); m.cpu.state.pc = 0x8000; }
        for (let i = 0; i < 120; i++) m.runFrame();
        const t0 = performance.now();
        for (let i = 0; i < frames; i++) m.runFrame();
        rates.push(frames * 1000 / (performance.now() - t0) / FRAME_HZ);
      }
      rates.sort((a, b) => a - b);
      rows.push({ name, video, xReal: +rates[1].toFixed(1), slowest: +rates[0].toFixed(1) });
    }
  }
  return rows;
}
