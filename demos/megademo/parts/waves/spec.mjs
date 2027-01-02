// WAVES (plan section 3, scene 11; proof Q8): 20 new colours on every line, the left ten and the right ten from two
// fields that slide against each other, the border striped a write a line, and big letters of sprites with their
// mirror image riding across.
"use strict";
import * as art from './art.mjs';
import { skip } from '../road/cues.mjs';

export default {
  asm: 'parts/waves/part.asm', bars: 16, mode: 2, defines: { SKIP: skip() },
  data: () => ({ FIELD: art.field(), PIC: art.picture(), SHAPE: art.shapes(), PATH: art.path(), BLOW: art.blow() }),
  include: (dir) => art.include(dir),
  checks: { rate: 60, at: { pictures: 4, late: 0 }, same: false },
};
