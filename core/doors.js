// The door part (INVENTED; docs/MACHINE_PLAN.md, section 2.3). Every place where new hardware watches the addresses
// the processor fetches instructions from, in one part with one table, so the doors share one rule for "the HOME ROM
// is there" and one order. Other parts add their doors here; this part owns two of its own:
//   start-up  a fetch at $0D31, stock's start-up (NEW, reset, USR 0), with HOME in chunk 0, resets every new part
//             (they keep their RAM). The command doors, the screen bank doors and the rest belong to their parts.
//   IM 2      the two bytes of an IM 2 vector are read from what slot 1 shows WITHOUT a command bank over it, so a
//             program's vector table in $2000-$3FFF keeps working while a "*" command runs.
// "HOME is there" in a chunk: no $F4 paging, no cartridge, no memory slot, and in chunk 1 no command bank. Which
// HOME image (stock, or later the video ROM) does not matter.
//
// How it could be built in an FPGA: address comparators on instruction fetches (M1 with MREQ, never an interrupt
// acknowledge or a refresh), or a tag bit beside each ROM byte marking a door address (block RAM is 9 bits wide);
// a reset line to the new parts; for IM 2, the memory decoder told to ignore the bank over slot 1 for the two reads
// after an acknowledge. NOT designed or measured in an FPGA. Not tried on a Pi 400.
"use strict";

import { STOCK } from './mapper.js';

export const STARTUP = 0x0D31;
const SLOT1 = 1;

// startup(): resets every new part (the register ports part's reset does). mapper: the added-memory part, or null.
export function createDoors({ startup = () => {}, mapper = null } = {}) {
  let bus = null, stock = null;
  const pending = [];                                         // doors added before the bus was attached
  const seen = { startups: 0, vectors: 0 };                   // for tests

  // Is a HOME ROM what the processor sees in every chunk named in mask (bit n: chunk n)? withCommand: a command bank
  // over slot 1 counts as "not HOME" (the command doors want that); the video ROM asks without it.
  function homeIn(mask, withCommand = true) {
    for (let c = 0; c < 2; c++) {
      if (!(mask & (1 << c))) continue;
      if ((stock.f4 & (1 << c)) !== 0 || stock.homeCart[c]) return false;
      if (mapper !== null && (mapper.slots[c] !== STOCK || (withCommand && c === SLOT1 && mapper.command !== null))) return false;
    }
    return true;
  }

  // Does the processor see the EXROM (not HOME, a memory slot or a cartridge) in chunk 0, and nothing else paged there? The
  // tape door's condition (core/command-hw.js): $F4 exactly 1 (chunk 0 only; stock's tape code writes 1) and the EXROM signal.
  function exromInChunk0() {
    return stock.f4 === 1 && bus.signals.exrom && !stock.exCart[0] && (mapper === null || mapper.slots[0] === STOCK);
  }

  // A door: fn(addr) before the fetch at any of these addresses. home: the chunks that must show HOME for it to act
  // (0: always; the part then decides).
  const install = ({ at, home, fn }) => bus.watchFetches(at, home ? (addr) => { if (homeIn(home)) fn(addr); } : fn);

  function watchVectors() {
    const cpuBus = bus.cpuBus, ack = cpuBus.ack;
    cpuBus.ack = () => {
      const data = ack();
      if (bus.cpu.state.im === 2 && mapper?.command != null) {
        const read = cpuBus.read;
        let left = 2;
        cpuBus.read = (addr) => {
          if (--left === 0) cpuBus.read = read;
          if (addr >>> 13 !== SLOT1) return read(addr);
          seen.vectors++;
          mapper.hideCommand(true);
          const value = read(addr);
          mapper.hideCommand(false);
          return value;
        };
      }
      return data;
    };
  }

  const doors = {
    name: 'doors',
    seen,
    homeIn,
    exromInChunk0,
    add(door) { if (bus) install(door); else pending.push(door); },
    attach(b) {
      bus = b;
      stock = b.devices.find((d) => d.name === 'memory');
      install({ at: [STARTUP], home: 0b01, fn: () => { seen.startups++; startup(); bus.remap(); } });
      for (const door of pending.splice(0)) install(door);
      if (mapper !== null) watchVectors();
    },
  };
  return doors;
}
