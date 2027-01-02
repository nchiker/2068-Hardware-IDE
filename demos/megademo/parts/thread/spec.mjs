// 10 THREAD (docs/MEGADEMO_PLAN.md): glowing wire in 512 x 384, drawn by the chip's lines, with a fading trail.
"use strict";
import { bank, frames } from './art.mjs';

export default {
  asm: 'parts/thread/part.asm', bars: 8, mode: 6, scratch: 1, defines: { START: +(process.env.MD_START || 0) },
  data: () => ({ WIRE: bank(), KNOTS: frames() }),
  checks: { rate: 30, budget: 450, at: { pictures: 4, missed: 2, lines: 0 }, same: false },
};
