// How fast does THIS computer run the machine? Shared by tests/bench.mjs and the speed page (app/speed.html).
// Each case is run several times; the median is reported as a multiple of real time (below 1 cannot keep up).
"use strict";
import { createMachine } from './machine.js';
import { FRAME_HZ } from './clock.js';

// $8000: ld hl,$4000 / ld (hl),a / ld de,$4001 / ld bc,$17FF / ldir / inc a / out ($FE),a / jr $8000
const HAMMER = [0x21, 0x00, 0x40, 0x77, 0x11, 0x01, 0x40, 0x01, 0xFF, 0x17, 0xED, 0xB0, 0x3C, 0xD3, 0xFE, 0x18, 0xEF];
export const SPEED_CASES = [
  ['stock ROM idle', {}, false],
  ['screen hammer', { contention: 'none' }, true],
  ['screen hammer + contention', {}, true],
  ['screen hammer + contention, 2x CPU', { speed: 2 }, true],
  ['screen hammer + contention, 4x CPU', { speed: 4 }, true],
  ['screen hammer + contention, 8x CPU', { speed: 8 }, true],
];

// A generator, so a page can stay alive: it yields progress before each timed run, and a row after each case.
// fit: () => ({ extra, attach(machine), video?(scld) }) for invented hardware to be fitted, as tests/commands-fit.mjs gives.
export function* speedSteps(homeRom, exRom, { frames = 300, runs = 3, videos = [true, false], fit = null } = {}) {
  for (const [name, options, hammer] of SPEED_CASES) {
    for (const video of videos) {
      const rates = [];
      for (let run = 0; run < runs; run++) {
        yield { progress: `${name}, run ${run + 1} of ${runs}` };
        const added = fit?.();
        const extra = [...(added?.extra ?? [])];
        const fitVideo = added?.video && ((scld) => { extra.push(...added.video(scld)); return scld; });
        const m = createMachine({ homeRom, exRom, ...options, extra, ...(fitVideo ? { video: fitVideo } : {}) });
        added?.attach(m);
        m.video.videoOn = video;
        for (let i = 0; i < 180; i++) m.runFrame();
        if (hammer) { m.memory.ram.set(HAMMER, 0x8000); m.cpu.state.pc = 0x8000; }
        for (let i = 0; i < 120; i++) m.runFrame();
        const t0 = performance.now();
        for (let i = 0; i < frames; i++) m.runFrame();
        rates.push(frames * 1000 / (performance.now() - t0) / FRAME_HZ);
      }
      rates.sort((a, b) => a - b);
      yield { row: { name, video, xReal: +rates[runs >> 1].toFixed(1), slowest: +rates[0].toFixed(1) } };
    }
  }
}
