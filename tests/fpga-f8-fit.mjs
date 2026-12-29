// The F8 fit (fpga/F8_BRIEF.md 2.1, F-74), ours, MIT: the reference machine for the gateway on the board. The stock ROMs plus roms/commands.bin, composed from core/'s own factories with only the
// parts F8 builds: the command hardware, the door part, the register pair; no memory part, no DMA, no storage, no network. The second AY and the new keys (fpga/REMAINING_PLAN.md part B) are in it, fitted as
// core/config.js fits them. Nothing in core/ changes.
//   default export: the form rom-compare --fit takes: () => ({ extra: devices, attach(machine) }), the devices made fresh per call.
//   machine(choice): a JS machine for the trace writer and fpga-screen.mjs --compare-js ('classic-f8' is the only choice).
"use strict";
import { readFileSync } from 'node:fs';
import { createMachine } from '../core/machine.js';
import { createMapper } from '../core/mapper.js';
import { createDoors } from '../core/doors.js';
import { createCommandHardware } from '../core/command-hw.js';
import { createHardwarePorts } from '../core/hwregs.js';
import { createKeysPart } from '../core/keyboard.js';
import { createMouse } from '../core/mouse.js';
import { REPORT_PATH } from '../core/sound.js';

const rom = (n) => new Uint8Array(readFileSync(new URL('../roms/' + n, import.meta.url)));
export const commandRom = rom('commands.bin');

// The second AY and the new keys' registers of a fit, as core/config.js's fitNewParts fits them (every fit of the board uses this). sound, keyboard: the machine's (createMachine's video hook gives them);
// without them there is neither. second goes before the DMA in the register parts, keys after it.
export function soundAndKeys(sound, keyboard) {
  const second = sound ? sound.secondChip() : null, keys = keyboard ? createKeysPart(keyboard) : null;
  return {
    second, keys,
    startup: () => { if (second) sound.startupSilence(); },
    doors(doors) {
      if (second) doors.add({ at: [REPORT_PATH], home: 0b01, fn: () => sound.reportSilence() });
      if (keys) doors.add({ at: [REPORT_PATH], home: 0b01, fn: () => keys.reset() });
    },
  };
}

// The four devices of the F8 fit, in fitNewParts' order with the absent parts left out. banks: the command ROM (default: roms/commands.bin).
export function f8Parts(banks = commandRom, { sound = null, keyboard = null } = {}) {
  let ports = null;                                                                  // made last; the start-up closure reads it at run time
  const mapper = createMapper({ banks: 0, systemBanks: 0, commandRom: banks });       // holds the banks (showCommand); NOT a register part
  const extra = soundAndKeys(sound, keyboard);
  const doors = createDoors({ mapper, startup: () => { ports.reset(); mapper.reset(); extra.startup(); } });   // mapper.reset(): as the lab's machine (there the mapper is a register part and ports.reset() resets it)
  extra.doors(doors);
  const commands = createCommandHardware({ mapper, doors });
  ports = createHardwarePorts([commands, extra.second, extra.keys].filter(Boolean)); // $04 = $4C, $10-$17 read $FF, other unowned registers 0
  const mouse = createMouse();                                                      // not plugged unless a scenario plugs it: its ports read $FF
  return { mapper, doors, commands, ports, mouse, devices: [mapper, commands, ports, mouse, doors] };
}

// Every command bank any machine of this fit was shown (the stock comparisons' cache reads it, as for tests/commands-fit.mjs).
export const shownBanks = new Set();
export default function fit(banks = commandRom) {
  let p = null;
  return {
    extra: [],
    video(scld, sound, keyboard) {
      p = f8Parts(banks, { sound, keyboard });
      const show = p.mapper.showCommand;
      p.mapper.showCommand = (n) => { if (n !== null) shownBanks.add(n); show(n); };
      return p.devices;
    },
    attach(machine) { machine.added = { memory: p.mapper, commands: p.commands, doors: p.doors, ports: p.ports, mouse: p.mouse }; },
  };
}

// options.banks: another command ROM (a test: LeapNext's bank file); every other option goes to createMachine
export function machine(choice = 'classic-f8', { banks = commandRom, ...options } = {}) {
  if (choice !== 'classic-f8') throw new Error('the F8 fit has one choice, classic-f8 (got ' + choice + ')');
  const f = fit(banks), extra = [];
  const m = createMachine({ homeRom: rom('ts2068-0.rom'), exRom: rom('ts2068-1.rom'), extra, video: (scld, sound, keyboard) => { extra.push(...f.video(scld, sound, keyboard)); return scld; }, ...options });
  f.attach(m);
  return m;
}
