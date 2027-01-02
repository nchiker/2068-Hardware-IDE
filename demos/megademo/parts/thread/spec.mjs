// 10 THREAD (docs/MEGADEMO_PLAN.md): glowing wire in 512 x 384, drawn by the chip's lines, with a fading trail.
"use strict";
import { bank, frames } from './art.mjs';

export default {
  asm: 'parts/thread/part.asm', bars: 8, mode: 6, scratch: 1, defines: { START: +(process.env.MD_START || 0) },
  data: () => ({ WIRE: bank(), KNOTS: frames() }),
  // HDL bench, with the real music: the plan said 450; 503 of 524 at most of the last 76 frames, the shake's
  // included (each wire drawn once there).
  checks: { rate: 30, budget: 510, at: { pictures: 4, missed: 2, lines: 0 }, same: false },
};
