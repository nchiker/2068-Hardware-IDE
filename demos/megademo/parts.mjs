// The parts the builds are made of: each one's source, length in bars and data. A part's data() gives named blocks;
// build.mjs puts each in banks of its own and gives the part BANK_<name> (the first bank of it).
"use strict";
import * as p1 from './parts/p1/art.mjs';
import * as p2 from './parts/p2/art.mjs';
import * as p3 from './parts/p3/art.mjs';
import * as p5 from './parts/p5/art.mjs';

const dawn = (tall) => () => ({ PIC: p1.picture(tall), STREAM: p1.stream(), SHAPE: p1.shapes(), FIXED: p1.fixed() });
export const PARTS = {
  dummy1: { asm: 'parts/dummy/part.asm', defines: { VARIANT: 1 }, bars: 2 },
  dummy2: { asm: 'parts/dummy/part.asm', defines: { VARIANT: 2 }, bars: 2 },
  p1: { asm: 'parts/p1/part.asm', defines: { MODE: 6 }, bars: 8, data: dawn(true) },
  p1b: { asm: 'parts/p1/part.asm', defines: { MODE: 4 }, bars: 8, data: dawn(false) },
  p2: { asm: 'parts/p2/part.asm', bars: 8, data: () => ({ RIBBON: p2.ribbon(), TAB: p2.tables(), PIC: p2.picture(), SAMPLE: p2.choir() }) },
  // (SEA's bank is needed inside WAVES: build.mjs calls a block that is a function with the banks given so far)
  p3: { asm: 'parts/p3/part.asm', bars: 8, data: () => ({ RING: p3.ring(), SEA: p3.sea(), WAVES: (bank) => p3.waves(bank.SEA), PAL: p3.palette() }) },
  p5: { asm: 'parts/p5/part.asm', bars: 8, data: () => ({ RAYS: p5.rays(), MAP: p5.map() }), include: p5.include },
};
