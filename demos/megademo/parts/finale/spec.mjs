// 13 FINALE (docs/MEGADEMO_PLAN.md): everything at once. A big lit solid in the middle of two tilted rings of 128
// dots, 64 sprites that fly a ring and gather into the last words, rolling bars behind. 60 pictures a second.
// START=n (environment) begins the part n frames in, to bench a later section.
"use strict";
import { bank } from '../solids/art.mjs';
import * as art from './art.mjs';

export default {
  asm: 'parts/finale/part.asm', bars: 12, mode: 2, scratch: 1, defines: { START: +(process.env.MD_START || 0) },
  data: () => ({ SOLIDS: bank(), PATH: art.path(), SHAPE: art.shapes() }),
  include: (dir) => art.include(dir),
  // HDL bench, with the real music: the plan said 225; 233 measured with the star, of 262.
  checks: { rate: 60, budget: 240, at: { pictures: 4, missed: 2, lines: 0 }, same: false },
};
