// SPIKE (throwaway). A machine like core/config.js machineFor (128K added memory, the command ROM, the
// command hardware) but with the spike chip and a second HOME ROM, seen where stock HOME would be while the chip's
// $45 bit 2 is set. Stock memory, cartridges ($F4, DOCK) and mapper slots win over it, in that order.
"use strict";
import { readFileSync } from 'node:fs';
import { createMachine } from '../../core/machine.js';
import { createMapper, BANK_SIZE } from '../../core/mapper.js';
import { createHardwarePorts } from '../../core/hwregs.js';
import { createCommandHardware } from '../../core/command-hw.js';
import { createScld2b, LINK } from './scld2b.js';
import { MATRIX_KEY } from '../../app/pc-keyboard.js';
import { keysFor, ENTER } from '../../tests/rom-compare/keymap.mjs';
import { screenText } from '../../tests/lib.mjs';

export const stockHome = Uint8Array.from(readFileSync(new URL('../../roms/ts2068-0.rom', import.meta.url)));
export const stockEx = Uint8Array.from(readFileSync(new URL('../../roms/ts2068-1.rom', import.meta.url)));

// The part that maps the second HOME. A bus device: put it after stock memory and before the mapper.
export function createSecondHome(image, chip) {
  const views = image ? [image.subarray(0, 0x2000), image.subarray(0x2000, 0x4000)] : null;
  let bus, memory;
  const dev = {
    name: 'second HOME (spike)',
    switches: 0,
    attach(b) { bus = b; memory = b.devices.find((d) => d.name === 'memory'); chip.setBus(b); chip.onRomSwitch = () => { dev.switches++; bus.remap(); }; },
    mapMemory(map) {
      if (!views || !(chip.link & LINK.rom)) return;
      for (let c = 0; c < 2; c++) if ((memory.f4 & (1 << c)) === 0 && !memory.homeCart[c]) map.read[c] = views[c];
    },
  };
  return dev;
}

// home2: the second HOME image or null; commandRom: the banks.
export function spikeMachine({ home2 = null, commandRom, banksKb = 128, home = stockHome } = {}) {
  const chip = createScld2b();
  const mapper = createMapper({ banks: banksKb * 1024 / BANK_SIZE, video: chip, commandRom });
  const command = createCommandHardware({ mapper, others: () => [mapper, chip] });
  const second = createSecondHome(home2, chip);
  const m = createMachine({
    homeRom: home, exRom: stockEx,
    video: (scld) => { chip.bind(scld); return scld; },
    extra: [second, mapper, command, createHardwarePorts([mapper, chip, command])],
  });
  m.added = { memory: mapper, video: chip, commands: command, second };
  return m;
}

// Keys, as tests/commands-lib.mjs.
export const run = (m, n) => { for (let i = 0; i < n; i++) m.runFrame(); };
const hold = (m, names) => { for (const name of names) { const { row, bit } = MATRIX_KEY[name]; m.keyboard.matrix[row] &= ~(1 << bit); } };
const release = (m) => m.keyboard.matrix.fill(0x1F);
export function chord(m, names) { hold(m, names); run(m, 6); release(m); run(m, 6); }
export const text = (m) => screenText(m).filter(Boolean).join(' | ');
export const type = (m, line) => { for (const keys of keysFor(line)) chord(m, keys); };
export function enter(m, line, frames = 80) { type(m, line); chord(m, ENTER); run(m, frames); return text(m); }
export function booted(options) {
  const m = spikeMachine(options);
  run(m, 200);
  chord(m, ENTER);
  run(m, 20);
  return m;
}
export { ENTER };
