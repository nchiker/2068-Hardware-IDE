// What the lab's "Classic + * commands" fits, for the stock comparison with it fitted (stock ROMs on both sides):
// the "*" command hardware and its banks, 128K of added memory, the SCLD 2 and the door part (NEW reset). Fitted by
// the same function as the lab (core/config.js, fitNewParts).
//   node tests/rom-compare.mjs --home roms/ts2068-0.rom --ex roms/ts2068-1.rom --fit tests/commands-fit.mjs
"use strict";
import { readFileSync } from 'node:fs';
import { BANK_SIZE } from '../core/mapper.js';
import { fitNewParts } from '../core/config.js';

// The banks as saved (tests/commands.mjs checks that they are what the source builds).
const rom = new Uint8Array(readFileSync(new URL('../roms/commands.bin', import.meta.url)));
const ADDED_BANKS = 128 * 1024 / BANK_SIZE;
export const fitted = [];                     // each machine's command hardware, so a test can see it was used
// Every command bank any machine of this fit was shown (the stock comparisons' cache clears and reads it).
export const shownBanks = new Set();
function watchBanks({ memory }) {
  const show = memory.showCommand;
  memory.showCommand = (n) => { if (n !== null) shownBanks.add(n); show(n); };
}

export default function fit() {
  let added = null;
  return {
    extra: [],
    video(scld, sound, keyboard) {
      const parts = fitNewParts({ scld, sound, keyboard, banks: ADDED_BANKS, scld2: true, commandRom: rom });
      added = parts.added;
      watchBanks(added);
      return parts.devices;
    },
    attach(machine) { machine.added = added; fitted.push(added.commands); },
  };
}
