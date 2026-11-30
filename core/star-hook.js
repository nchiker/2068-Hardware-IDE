// Invented hardware for steps 2 and 2b of docs/ROM_PLAN.md ("H"): the stock ROM stays as it is, and a bank of our
// own comes in at $0008 (stock's error entry), but ONLY in these two cases:
//   1. A STATEMENT STARTED WITH SOMETHING THAT IS NOT A KEYWORD. Stock has one jump for that, "JP C" at $1A73.
//      The hardware notes the fetch at $1A73, forgets it if the next instruction is the one after ($1A76: the
//      jump was not taken), and otherwise acts at the next fetch at $0008. The note survives an interrupt
//      between the two. No other "Nonsense in BASIC", and no other error, is touched.
//   2. THE BANK ASKED, by writing 1 to register $1C before it calls a stock routine. That routine "returns" to
//      $0008, or fails and reaches $0008 as an error. The request works once.
// Both count only while the stock HOME ROM fills the first 16K: with a cartridge or added memory in either slot
// nothing is noted and nothing happens. Then, at the fetch from $0008:
//   - slot 1 ($2000-$3FFF) shows the extension bank, as if register $11 had been set to $F0;
//   - the three bytes at $0008 read "JP $2000".
// The first slot shows the stock ROM again at the fetch from $2000. The bank leaves slot 1 itself, through
// register $11.
//
// How it could be built: in an FPGA machine (the target), logic that watches M1 and the address bus (three
// addresses and a one-bit note), puts its own three bytes on the data bus and keeps the ROM from answering.
// NOT designed or measured in an FPGA.
"use strict";

import { EXTENSION_BANK, MEM, STOCK } from './mapper.js';

export const TRAP = 0x0008, ENTRY = 0x2000;
// Stock's "statement does not start with a keyword" jump, and the instruction after it.
export const NOT_A_WORD = 0x1A73, WAS_A_WORD = 0x1A76;
const JP = 0xC3;

// machine: from createMachine, with the added-memory part holding the extension bank (machine.added.memory).
export function fitStarHook(machine) {
  const { bus, memory: stock } = machine, mapper = machine.added?.memory;
  if (!mapper) throw new Error('the hook needs the extension bank fitted');
  const cpuBus = bus.cpuBus, fetch = cpuBus.fetch, reset = bus.reset;
  let open = false, noted = false, from = null, patched = null;
  const stockInFirst16K = () => (stock.f4 & 3) === 0 && !stock.homeCart[0] && !stock.homeCart[1] &&
    mapper.slots[0] === STOCK && mapper.slots[1] === STOCK;
  // fired: every time the bank came in. statements: how many of those were case 1.
  const hook = { fired: 0, statements: 0 };

  cpuBus.fetch = (addr, ir) => {
    if (addr === NOT_A_WORD) { if (stockInFirst16K()) noted = true; }
    else if (addr === WAS_A_WORD) noted = false;
    else if (addr === TRAP && stockInFirst16K()) {
      if (noted || mapper.latch.catchNext) {
        if (noted) hook.statements++;
        noted = false;
        mapper.latch.catchNext = 0;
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
      }
    } else if (open && addr === ENTRY) {
      open = false;
      bus.remap();
    }
    return fetch(addr, ir);
  };
  bus.reset = () => { open = false; noted = false; reset(); };
  return hook;
}
