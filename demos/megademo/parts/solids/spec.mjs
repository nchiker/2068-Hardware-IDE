// 2 SOLIDS (docs/MEGADEMO_PLAN.md): three filled solids swing round each other over rolling bars, then one star.
// START=n (environment) begins the part n frames in, to bench a later section.
"use strict";
import { bank, gems } from './art.mjs';

export default {
  asm: 'parts/solids/part.asm', bars: 12, mode: 2, defines: { START: +(process.env.MD_START || 0) },
  data: () => ({ SOLIDS: bank(), GEMS: gems() }),
  checks: { rate: 60, budget: 215, at: { pictures: 4, missed: 2, lines: 0 }, same: false },
};
