// ROAD (plan section 3, scene 3): 176 rows, each its own DMA from a road or sky picture, and a wheel of 60 sprites with
// new shapes every frame (P3's method).
"use strict";
import * as art from './art.mjs';
import { skip } from './cues.mjs';

export default {
  asm: 'parts/road/part.asm', bars: 12, mode: 2, defines: { SKIP: skip() },
  data: () => ({ WHEEL: art.wheel(), ROADPIC: art.roadPicture(), SKYPIC: art.skyPicture(), TAB: art.tables, PATH: art.path(), SHADOW: art.shadow() }),
  include: (dir) => art.include(dir),
  checks: { rate: 60, budget: 205, at: { pictures: 4, missed: 2, lines: 0 }, same: false },
};
