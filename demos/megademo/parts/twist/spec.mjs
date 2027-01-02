// TWIST (plan section 3, scene 7): a four-sided column, one 128-dot row a line by DMA, five new colours on every line,
// sampled drums (a sample on every one of the 262 lines) and 48 balls winding round it. Proof Q2.
"use strict";
import * as art from './art.mjs';
import { skip } from '../road/cues.mjs';

export default {
  asm: 'parts/twist/part.asm', bars: 12, mode: 2, defines: { SKIP: skip() }, samples: true,
  data: () => ({ ROWS: art.rows(), TAB: art.tables, SMP: art.samples(), PATH: art.path, SHAPE: art.shapes() }),
  checks: { rate: 60, at: { pictures: 4, late: 0 }, same: false },
};
