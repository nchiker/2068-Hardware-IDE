// Spike A workloads and timing, shared by Node and the browser page.
"use strict";

import { createMachine } from './machine.js';

// DI is not used: the stock interrupt keeps running. Fills the bitmap over and over and
// writes the border, the worst case for lazy video (every write makes the beam catch up).
//   $8000: ld hl,$4000 / ld (hl),a / ld de,$4001 / ld bc,$17FF / ldir / inc a / out ($FE),a / jr $8000
export const HAMMER = [0x21, 0x00, 0x40, 0x77, 0x11, 0x01, 0x40, 0x01, 0xFF, 0x17, 0xED, 0xB0, 0x3C, 0xD3, 0xFE, 0x18, 0xEF];

// A stand-in contention model with the 48K shape, only to price the per-access check.
export function sampleContention(tick) {
  const t = (tick % (262 * 896)) >> 2, line = (t / 224) | 0, col = t % 224;
  if (line < 40 || line >= 232 || col < 32 || col >= 160) return 0;
  const k = (col - 32) & 7;
  return k < 6 ? 6 - k : 0;
}

export function runBench(cpuLib, home, ex, { frames = 600, now = () => performance.now() } = {}) {
  const rows = [];
  const cases = [
    ['stock ROM idle', {}, false],
    ['screen hammer', {}, true],
    ['screen hammer + contention', { contention: sampleContention }, true],
    ['screen hammer, 14.112 MHz', { clockDiv: 1 }, true],
  ];
  for (const [name, opts, hammer] of cases) {
    for (const videoOn of [true, false]) {
      const m = createMachine(cpuLib, home, ex, opts);
      m.video.videoOn = videoOn;
      for (let i = 0; i < 180; i++) m.runFrame();           // boot (also warms the JIT)
      if (hammer) { m.memory.ram.set(HAMMER, 0x8000); m.cpu.pc = 0x8000; }
      for (let i = 0; i < 120; i++) m.runFrame();
      const t0 = now();
      for (let i = 0; i < frames; i++) m.runFrame();
      const fps = frames * 1000 / (now() - t0);
      rows.push({ name, video: videoOn, fps: Math.round(fps), xReal: +(fps / 60.1145).toFixed(1) });
    }
  }
  return rows;
}
