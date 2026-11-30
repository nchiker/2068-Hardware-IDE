// The "*" proof's hardware, for the stock comparison with it fitted (stock ROMs on both sides; needs sjasmplus):
//   node tests/rom-compare.mjs --home roms/ts2068-0.rom --ex roms/ts2068-1.rom --fit tests/star-fit.mjs
"use strict";
import { readFileSync } from 'node:fs';
import { createMapper } from '../core/mapper.js';
import { createHardwarePorts } from '../core/hwregs.js';
import { fitStarHook } from '../core/star-hook.js';

// The bank as saved (tests/star.mjs checks that it is what the source builds).
const bank = new Uint8Array(readFileSync(new URL('../roms/star.bin', import.meta.url)));
export const hooks = [];                       // so a test can see that the hardware was really used

export default function fit() {
  const mapper = createMapper({ extension: bank });
  return {
    extra: [mapper, createHardwarePorts([mapper])],
    attach(machine) { machine.added = { memory: mapper, video: null }; hooks.push(fitStarHook(machine)); },
  };
}
