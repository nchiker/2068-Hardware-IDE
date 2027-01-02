// DOTS (plan scene 6): 512 dots in 3D, 60 pictures a second.
"use strict";
import * as art from './art.mjs';

export default {
  asm: 'parts/dots/part.asm', bars: 12, mode: 2, defines: { T0: +(process.env.LEAP_T0 || 0), ...(process.env.LEAP_PROFILE ? { PROFILE: 1 } : {}) },
  data: () => ({ PERSP: art.persp(), SHAPES: art.shapes(), GRAD: art.grad(), PATH: art.path() }),
  // HDL bench, with the real music: the plan said 215; 227 measured as the cube and shell change, of 262.
  checks: { rate: 60, budget: 230, at: { pictures: 4, missed: 2, lines: 0 }, same: false },
};
