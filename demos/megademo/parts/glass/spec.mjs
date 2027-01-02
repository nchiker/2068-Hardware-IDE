// 4 GLASS (docs/MEGADEMO_PLAN.md): see-through cut gems, front and back faces mixed, sparks in front and behind.
"use strict";
import { bank, plum } from './art.mjs';

export default {
  asm: 'parts/glass/part.asm', bars: 8, mode: 2, defines: { START: +(process.env.MD_START || 0) },
  data: () => ({ GEMS: bank(), PLUM: plum() }),
  // HDL bench, with the real music: the plan said 375; the two gems of bars 5-8 take 466 of the 524 a picture has at 30 a second.
  checks: { rate: 30, budget: 480, at: { pictures: 4, missed: 2, lines: 0 }, same: false },
};
