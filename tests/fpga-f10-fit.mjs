// The F10 fit (fpga/F10_BRIEF.md 2.6, F-99), ours, MIT: the reference machine for CPU speed on the board. The F9 fit (tests/fpga-f9-fit.mjs, F-81) built with core/'s own `speed` option: the ceiling is
// the machine's speed (the lab's panel); `$08` and `$09` are the register pair's own (core/hwregs.js), the slow door and the tape's 1x are core/'s (core/bus.js, slow-door.js). Nothing in core/ changes.
//   machine(choice, { speed }): the F9 fit with the CPU ceiling `speed` (1, 2, 4 or 8). choice: 'classic-f10' (the F9 fit + speed) or 'classic-speed' (Classic with no register part:
//   JS's "a machine without the register ports runs at the ceiling": createMachine({ homeRom, exRom, speed })).
//   default export: the form rom-compare --fit takes, at ceiling 1.
"use strict";
import { readFileSync } from 'node:fs';
import { createMachine } from '../core/machine.js';
import { machine as f9Machine, default as f9Fit } from './fpga-f9-fit.mjs';

const rom = (n) => new Uint8Array(readFileSync(new URL('../roms/' + n, import.meta.url)));
export const BOARD_SPEEDS = [1, 2, 4, 8];       // the multiples this build holds (W3: the board's top is 8x, TOP = 3; the ceiling register holds 0-3)

export function machine(choice = 'classic-f10', { speed = 1, ...options } = {}) {
  if (!BOARD_SPEEDS.includes(speed)) throw new Error('the F10 fit holds the speeds ' + BOARD_SPEEDS.join(', ') + ' (got ' + speed + ')');
  if (choice === 'classic-speed') return createMachine({ homeRom: rom('ts2068-0.rom'), exRom: rom('ts2068-1.rom'), speed, ...options });
  if (choice !== 'classic-f10') throw new Error('the F10 fit has the choices classic-f10 and classic-speed (got ' + choice + ')');
  return f9Machine('classic-f9', { speed, ...options });
}
export default f9Fit;
