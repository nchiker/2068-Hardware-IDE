// ROTOR (plan scene 8): a CPU spin and zoom floor, 128 x 88 doubled, 30 pictures a second, under 64 glass balls at 60.
"use strict";
import * as art from './art.mjs';

export default {
  asm: 'parts/rotor/part.asm', bars: 12, mode: 2, defines: { T0: +(process.env.LEAP_T0 || 0), ...(process.env.LEAP_PROFILE ? { PROFILE: 1 } : {}) },
  data: () => ({
    // eight floors in banks in a row: bit 0 upside down, bit 1 the maze, bit 2 turned over (u and v changed places)
    FLOOR: Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 7].flatMap((n) => [...art.floor(n & 2, n & 1, n & 4)])),
    ART: art.data(), CAM: art.path(), SWARM: art.swarm(), TILT: art.tilts(), WEIGHT: art.weights(),
  }),
  // HDL bench: 401 of 524; 417 in MEGAMIX's bar.
  checks: { rate: 30, budget: 420, at: { pictures: 4, missed: 2, lines: 0 }, same: false },
};
