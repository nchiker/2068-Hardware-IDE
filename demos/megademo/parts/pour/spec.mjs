// POUR (plan section 3, scene 9; proof Q6): each row is the row above (a DMA copy) plus two 24-dot bars, so the bars
// pour as ropes; behind them a slow wave by palette, in front the demo's name bouncing in big sprite letters.
"use strict";
import * as art from './art.mjs';
import { skip } from '../road/cues.mjs';

export default {
  asm: 'parts/pour/part.asm', bars: 8, mode: 2, defines: { SKIP: skip() },
  data: () => ({ TAB: art.tables(), SHAPE: art.shapes(), PATH: art.path() }),
  // HDL bench, with the real music: both ropes, 235 of 262.
  checks: { rate: 60, budget: 240, at: { pictures: 4, missed: 2, lines: 0 }, same: false },
};
