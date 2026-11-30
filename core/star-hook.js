// Invented hardware for step 2 of docs/ROM_PLAN.md ("H"): the stock ROM stays as it is, and the processor's
// arrival at $0008 (stock's error entry) brings in a bank of our own.
//
// When the processor STARTS an instruction at $0008 (an opcode fetch, not a data read) while the stock HOME ROM
// fills the first 16K:
//   - slot 1 ($2000-$3FFF) shows the extension bank, as if register $11 had been set to $F0;
//   - the three bytes at $0008 read "JP $2000".
// The first slot shows the stock ROM again at the fetch from $2000. The bank leaves slot 1 itself, through
// register $11. With a cartridge or added memory in either slot, nothing happens.
//
// How it could be built: logic that watches M1 and the address bus, drives the data bus for three reads and
// holds the internal ROM off meanwhile. UNKNOWN: whether a real 2068's connectors let an add-on do that.
"use strict";

import { EXTENSION_BANK, MEM, STOCK } from './mapper.js';

export const TRAP = 0x0008, ENTRY = 0x2000;
const JP = 0xC3;

// machine: from createMachine, with the added-memory part holding the extension bank (machine.added.memory).
export function fitStarHook(machine) {
  const { bus, memory: stock } = machine, mapper = machine.added?.memory;
  if (!mapper) throw new Error('the hook needs the extension bank fitted');
  const cpuBus = bus.cpuBus, fetch = cpuBus.fetch, reset = bus.reset;
  let open = false, from = null, patched = null;
  const stockInFirst16K = () => (stock.f4 & 3) === 0 && !stock.homeCart[0] && !stock.homeCart[1] &&
    mapper.slots[0] === STOCK && mapper.slots[1] === STOCK;
  const hook = { fired: 0 };

  cpuBus.fetch = (addr, ir) => {
    if (addr === TRAP && stockInFirst16K()) {
      mapper.write(MEM.slot + 1, EXTENSION_BANK);
      const home = bus.map.read[0];
      if (home !== from) {
        from = home;
        patched = Uint8Array.from(home);
        patched.set([JP, ENTRY & 0xFF, ENTRY >> 8], TRAP);
      }
      bus.map.read[0] = patched;
      open = true;
      hook.fired++;
    } else if (open && addr === ENTRY) {
      open = false;
      bus.remap();
    }
    return fetch(addr, ir);
  };
  bus.reset = () => { open = false; reset(); };
  return hook;
}
