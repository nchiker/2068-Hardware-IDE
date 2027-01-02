// 2068 Leap: the one place that says which added-memory bank holds what, and which parts each build has.
// build.mjs writes the constants the assembler sees (gen/<show>/layout.inc) from here.
"use strict";

export const BANK_SIZE = 8192;
export const FRAMES_A_BAR = 96;              // 24 frames a beat, 4 beats a bar (150 BPM)

// Fixed places, the same in every build (the framework knows them).
export const BANKS = {
  frame: 8,                                  // the framework: slot 0
  code: [9, 10, 11, 12, 13, 14, 15, 36, 37, 38, 39, 40, 41],   // a part's code, slot 1: one bank for each of the 13 scenes
  music: 16,                                 // 16-31
  savedPalette: 33,                          // BASIC's palette while the show runs (32 is kept, unused: nothing of BASIC's RAM is written)
  font: 34,                                  // 34-35: our letters
  tables: [42, 43],                          // shared tables (sines, multiplying, perspective); none yet
  data: 44,                                  // 44 up: the parts' data
  last: 223,
};
export const FILE_BANKS = 52;                // at most 416K a .DAT
export const FILES_MOST = 4;

// The finished show, scene by scene (docs/MEGADEMO_PLAN.md section 3): length in bars, pictures a second, banks of
// data (estimates; build.mjs gives the banks out from BANKS.data in this order).
export const SCENES = [
  ['BURST', 8, 60, 4], ['SOLIDS', 12, 60, 2], ['ROAD', 12, 60, 66], ['GLASS', 8, 30, 2], ['TUNNEL', 12, 30, 25],
  ['DOTS', 12, 60, 4], ['TWIST', 12, 60, 42], ['ROTOR', 12, 30, 7], ['POUR', 8, 60, 2], ['THREAD', 8, 30, 2],
  ['WAVES', 16, 60, 12], ['MEGAMIX', 8, 0, 0], ['FINALE', 12, 60, 4],
].map(([name, bars, rate, banks]) => ({ name, bars, rate, banks }));

// The name and the words a viewer reads, easy to change.
export const NAME = '2068 Leap';           // the loader's title and the film's big letters come from here
export const CREDIT = 'Made for the TS2068 FPGA';

// The builds: tape name, data files' prefix, parts in order. An entry is a part's name, or { part, variant, bars }:
// a part may be listed more than once, and reads which time it is at F_VARIANT; skip: its own clock starts there.
export const SHOWS = {
  leap: { tap: 'LEAP', prefix: 'LEAP', showtime: false, parts: [
    'burst', 'solids', 'road', 'glass', 'tunnel', 'dots', 'twist', 'rotor', 'pour', 'thread', 'waves',
    // MEGAMIX: a bar each, each scene again from its wildest moment (skip: the frame of the scene it starts at), in
    // the order the score plays them (music/score.mjs, MIX)
    ...Object.entries({ solids: 9 * 96, tunnel: 8 * 96, twist: 12 * 96, dots: 10 * 96, glass: 5 * 96, road: 9 * 96, rotor: 8 * 96, thread: 5 * 96 })
      .map(([part, skip]) => ({ part, variant: 1, bars: 1, skip })),
    'finale'] },
  proofs: { tap: 'PROOFS', prefix: 'PRF', parts: ['p1', 'p1b', 'p2', 'p3', 'p5'], showtime: true },
  loadtime: { tap: 'LOADTIME', prefix: 'LDT', parts: ['dummy1'], showtime: true, fill: 4 * 52 },      // P4: four full files
};
