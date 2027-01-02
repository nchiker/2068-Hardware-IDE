// The parts the builds are made of: each one's source, length in bars and data. A part's data() gives named blocks;
// build.mjs puts each in banks of its own and gives the part BANK_<name> (the first bank of it).
"use strict";
export const PARTS = {
  dummy1: { asm: 'parts/dummy/part.asm', defines: { VARIANT: 1 }, bars: 2 },
  dummy2: { asm: 'parts/dummy/part.asm', defines: { VARIANT: 2 }, bars: 2 },
};
