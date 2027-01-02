// TUNNEL (plan scene 5): a textured tunnel, 128 x 88 (LEAP_ROWS) doubled, 30 pictures a second, with a spiked mine of
// 36 sprites whose shapes change every picture.
"use strict";
import * as art from './art.mjs';

export default {
  asm: 'parts/tunnel/part.asm', bars: 12, mode: 2, defines: { T0: +(process.env.LEAP_T0 || 0), ROWS: art.ROWS, ...(process.env.LEAP_PROFILE ? { PROFILE: 1 } : {}) },
  data: () => ({ FIELD: art.field(), TEX: art.texture(), MINE: art.mine(), PAL: art.palettes(), CAM: art.path(), FIXED: art.fixed() }),
  // HDL bench: 505 of 524; 512 as MEGAMIX's, whose turned colours go through the framework.
  checks: { rate: 30, budget: 515, at: { pictures: 4, missed: 2, lines: 0 }, same: false },
};
