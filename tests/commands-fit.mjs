// What the lab's "Classic + * commands" fits, for the stock comparison with it fitted (stock ROMs on both sides):
// the "*" command hardware and its banks, 128K of added memory, the SCLD 2 and the NEW reset.
//   node tests/rom-compare.mjs --home roms/ts2068-0.rom --ex roms/ts2068-1.rom --fit tests/commands-fit.mjs
"use strict";
import { readFileSync } from 'node:fs';
import { createMapper, BANK_SIZE } from '../core/mapper.js';
import { createHardwarePorts } from '../core/hwregs.js';
import { createCommandHardware } from '../core/command-hw.js';
import { createStartupReset } from '../core/startup-reset.js';
import { createScld2 } from '../core/scld2.js';

// The banks as saved (tests/commands.mjs checks that they are what the source builds).
const rom = new Uint8Array(readFileSync(new URL('../roms/commands.bin', import.meta.url)));
const ADDED_BANKS = 128 * 1024 / BANK_SIZE;
export const fitted = [];                     // each machine's command hardware, so a test can see it was used

export default function fit() {
  let added = null;
  return {
    extra: [],
    video(scld) {
      const video = createScld2(scld);
      const mapper = createMapper({ banks: ADDED_BANKS, video, commandRom: rom });
      const command = createCommandHardware({ mapper });
      const parts = [mapper, video, command];
      added = { memory: mapper, video, commands: command };
      return [mapper, command, createHardwarePorts(parts), createStartupReset({ parts: () => parts, mapper })];
    },
    attach(machine) { machine.added = added; fitted.push(added.commands); },
  };
}
