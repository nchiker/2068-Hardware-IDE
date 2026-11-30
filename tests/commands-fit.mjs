// The "*" command hardware and its banks, for the stock comparison with them fitted (stock ROMs on both sides):
//   node tests/rom-compare.mjs --home roms/ts2068-0.rom --ex roms/ts2068-1.rom --fit tests/commands-fit.mjs
"use strict";
import { readFileSync } from 'node:fs';
import { createMapper } from '../core/mapper.js';
import { createHardwarePorts } from '../core/hwregs.js';
import { createCommandHardware } from '../core/command-hw.js';

// The banks as saved (tests/commands.mjs checks that they are what the source builds).
const rom = new Uint8Array(readFileSync(new URL('../roms/commands.bin', import.meta.url)));
export const fitted = [];                     // each machine's command hardware, so a test can see it was used

export default function fit() {
  const mapper = createMapper({ commandRom: rom });
  const command = createCommandHardware({ mapper, others: () => [mapper] });
  return {
    extra: [mapper, command, createHardwarePorts([mapper, command])],
    attach(machine) { machine.added = { memory: mapper, video: null, commands: command }; fitted.push(command); },
  };
}
