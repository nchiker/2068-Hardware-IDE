// The F9 fit (fpga/F9_BRIEF.md 2.1, F-81), ours, MIT: the reference machine for added memory and the DMA on the board. The F8 fit with the mapper as a register part (224 banks of new RAM, 1 system bank) and the DMA,
// composed from core/'s own factories in fitNewParts' order, with only the parts F9 builds (no SCLD 2, no storage, no network; the second AY and the new keys as core/config.js fits them). Nothing in core/ changes.
//   default export: the form rom-compare --fit takes: () => ({ extra, attach(machine) }), the devices made fresh per call.
//   machine(choice): a JS machine for the trace writer and fpga-screen.mjs --compare-js ('classic-f9' is the only choice).
"use strict";
import { readFileSync } from 'node:fs';
import { createMachine } from '../core/machine.js';
import { createMapper } from '../core/mapper.js';
import { createDoors } from '../core/doors.js';
import { createCommandHardware } from '../core/command-hw.js';
import { createHardwarePorts } from '../core/hwregs.js';
import { createDmaPart } from '../core/dma.js';
import { createMouse } from '../core/mouse.js';
import { soundAndKeys } from './fpga-f8-fit.mjs';

const rom = (n) => new Uint8Array(readFileSync(new URL('../roms/' + n, import.meta.url)));
export const commandRom = rom('commands.bin');
export const BANKS = 224;
// Part 1 of F9 builds the memory part alone ($04 = $41); the DMA joins the fit when the DMA is built (part 2 on: $04 = $51). F9_BRIEF.md part 1.
export const WITH_DMA = true;

// The four devices of the F9 fit, in fitNewParts' order with the absent parts left out. `scld` is the machine's stock video chip (the DMA writes the display RAM through it): the machine is made first
// (createMachine's `video` hook gives it, as core/config.js does).
export function f9Parts(scld, banks = commandRom, { sound = null, keyboard = null } = {}) {
  let ports = null;                                                                  // made last; the start-up closure reads it at run time
  const mapper = createMapper({ banks: BANKS, systemBanks: 1, commandRom: banks });  // a register part now: ports.reset() resets it
  const extra = soundAndKeys(sound, keyboard);
  const doors = createDoors({ mapper, startup: () => { ports.reset(); extra.startup(); } });
  extra.doors(doors);
  const commands = createCommandHardware({ mapper, doors });
  const dma = WITH_DMA ? createDmaPart({ scld, mapper, video: null }) : null;
  ports = createHardwarePorts([mapper, commands, extra.second, dma, extra.keys].filter(Boolean));                              // fitNewParts' order: memory, (video), (pi), commands, ..., dma
  const mouse = createMouse();                                                      // as the F8 fit: not plugged
  return { mapper, doors, commands, dma, ports, mouse, devices: [mapper, commands, ports, mouse, doors] };
}

// Every command bank any machine of this fit was shown (the stock comparisons' cache reads it, as for tests/commands-fit.mjs).
export const shownBanks = new Set();
const watch = (mapper) => { const show = mapper.showCommand; mapper.showCommand = (n) => { if (n !== null) shownBanks.add(n); show(n); }; };

// The form rom-compare --fit takes: the video hook gives the stock video chip to the DMA, as the lab's core/config.js does.
export default function fit(banks = commandRom) {
  let p = null;
  return {
    extra: [],
    video(scld, sound, keyboard) { p = f9Parts(scld, banks, { sound, keyboard }); watch(p.mapper); return p.devices; },
    attach(machine) { machine.added = { memory: p.mapper, commands: p.commands, doors: p.doors, ports: p.ports, dma: p.dma, mouse: p.mouse }; },
  };
}

// options.banks: another command ROM (a test: LeapNext's bank file); every other option goes to createMachine
export function machine(choice = 'classic-f9', { banks = commandRom, ...options } = {}) {
  if (choice !== 'classic-f9') throw new Error('the F9 fit has one choice, classic-f9 (got ' + choice + ')');
  const f = fit(banks), extra = [];
  const m = createMachine({ homeRom: rom('ts2068-0.rom'), exRom: rom('ts2068-1.rom'), extra, video: (scld, sound, keyboard) => { extra.push(...f.video(scld, sound, keyboard)); return scld; }, ...options });
  f.attach(m);
  return m;
}
