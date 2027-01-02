// BURST (plan scene 1): 64 sprites in figures that burst from the centre through 256 stars, then the title, which turns
// edge-on and flies at the viewer. 60 pictures a second.
"use strict";
import { writeFileSync } from 'node:fs';
import * as art from './art.mjs';

export default {
  asm: 'parts/burst/part.asm', bars: 8, mode: 2, defines: { T0: +(process.env.LEAP_T0 || 0), ...(process.env.LEAP_PROFILE ? { PROFILE: 1 } : {}) },
  data: () => ({ SINE: art.sines(), TRACKS: art.tracks(), TITLE: art.title(), REC: art.path(), BEATS: art.beats_(), TURN: art.turnRows(), MISC: art.misc(), DISC: art.disc() }),
  include: (dir) => writeFileSync(dir + 'final.inc', 'final:  db ' + art.FINAL.join(',') + '\n'),
  // HDL bench, with the real music: the plan said 120; 131 measured as the title flies apart, of 262.
  checks: { rate: 60, budget: 135, at: { pictures: 4, missed: 2, lines: 0 }, same: false },
};
