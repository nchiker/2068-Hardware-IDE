// SECOND SUNRISE: the one place that says which added-memory bank holds what, and which parts each build has.
// build.mjs writes the constants the assembler sees (gen/<show>/layout.inc) from here.
"use strict";

export const BANK_SIZE = 8192;
export const FRAMES_A_BAR = 96;              // 24 frames a beat, 4 beats a bar (150 BPM)

// Fixed places, the same in every build (the framework knows them).
export const BANKS = {
  frame: 8,                                  // the framework: slot 0
  code: 9,                                   // 9-15: a part's code, slot 1 (banks 9-13 here; 9-15 in the finished show)
  music: 16,                                 // 16-31
  savedPalette: 33,                          // BASIC's palette while the show runs (32 is kept, unused: nothing of BASIC's RAM is written)
  font: 34,                                  // 34-35: our letters
  data: 36,                                  // 36 up: the parts' data
  last: 223,
};
export const FILE_BANKS = 52;                // at most 416K a .DAT
export const FILES_MOST = 4;

// The finished show's table (docs/MEGADEMO_PLAN.md section 3); step B fills it in. The builds of step A give their data
// banks in order from BANKS.data instead.
export const PLAN = { part1: [36, 81], part2: [82, 94], part3: [95, 105], part4: [106, 165], part5: [166, 168], part6: [169, 186], part7: [187, 212], spare: [213, 223] };

// The name and the words a viewer reads, easy to change.
export const NAME = 'SECOND SUNRISE';
export const CREDIT = 'Made for the TS2068 FPGA';

// The builds: tape name, data files' prefix, parts in order.
export const SHOWS = {
  sunrise: { tap: 'SUNRISE', prefix: 'SUN', parts: ['dummy1', 'dummy2'], showtime: false },
  proofs: { tap: 'PROOFS', prefix: 'PRF', parts: ['p1', 'p1b', 'p2', 'p3', 'p5'], showtime: true },
  loadtime: { tap: 'LOADTIME', prefix: 'LDT', parts: ['dummy1'], showtime: true, fill: 4 * 52 },      // P4: four full files
};
