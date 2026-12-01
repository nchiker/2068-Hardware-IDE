// The "*" command hardware (INVENTED; docs/FOUNDATIONS.md, docs/COMMANDS.md). The stock ROM stays as it is.
// It watches the addresses the processor fetches instructions from. It has its own switch that shows a command ROM
// bank over slot 1 (register $32: the bank, 0 up; $FF stock), so nothing a program has left in the slot registers
// can change what the banks switch to. It brings command bank 0 in through two "doors" only:
//   door 1  a statement started with something that is not a keyword: stock's "JP C" at $1A73. The fetch there is
//           noted, forgotten if the next instruction is the one after ($1A76: not taken), and otherwise acted on
//           at the next $0008 (stock's error entry): the three bytes there read "JP $2000" until the fetch from
//           $2000. The note survives an interrupt in between. No other error opens this door.
//   door 2  a fetch at $3D00, the first byte of stock's character set: letter shapes, which stock reads and does
//           not run. A command calls a stock routine with $3D00 as the place to return to. Nothing is patched: the
//           bank has its own instructions there. An error in the routine goes to stock as usual.
// Doors count only while the stock HOME ROM fills the first 16K. Entering: bank 0 shows and the chosen register
// number is remembered.
// Leaving (register $31): the switch is off AND the chosen register is as it was, in one write. Written outside a
// command it only turns the switch off.
// An opcode fetch means M1 with MREQ: an interrupt acknowledge (M1 with IORQ) or a refresh must not open a door.
// "NEW turns new parts off" is a part of its own: core/startup-reset.js.
//
// How it could be built in an FPGA: comparisons on the address during instruction fetches, a few bits of state,
// a byte to remember the register number, 256 bytes of on-chip RAM, and logic that puts three bytes of its own on
// the data bus (door 1 only) while the ROM is kept from answering. NOT designed or measured in an FPGA. Not tried on a Pi 400.
"use strict";

import { STOCK } from './mapper.js';

export const COMMAND_PART_BIT = 6, COMMAND_VERSION = 2;
export const CMD = { door: 0x30, leave: 0x31, bank: 0x32, index: 0x33, data: 0x34, banks: 0x35, version: 0x36 };
export const DOOR = { statement: 1, stock: 2 };
export const TRAP = 0x0008, ENTRY = 0x2000, RETURN_DOOR = 0x3D00;
// Stock's "statement does not start with a keyword" jump, and the instruction after it.
export const NOT_A_WORD = 0x1A73, WAS_A_WORD = 0x1A76;
const JP = 0xC3;

// mapper: the added-memory part holding the command banks.
export function createCommandHardware({ mapper }) {
  const scratch = new Uint8Array(256);
  let bus, stock, ports = null;
  let open = false, noted = false, inside = false, door = 0, saved = 0, index = 0;
  let from = null, patched = null;
  const seen = { entries: [0, 0, 0] };                    // by door, for tests

  const stockInFirst16K = () => (stock.f4 & 3) === 0 && !stock.homeCart[0] && !stock.homeCart[1] &&
    mapper.slots[0] === STOCK && mapper.slots[1] === STOCK && mapper.command === null;
  const forget = () => { open = false; noted = false; inside = false; door = 0; };

  function enter(which) {
    door = which;
    noted = false;
    seen.entries[which]++;
    saved = ports?.selected ?? 0;
    inside = true;
    open = which === DOOR.statement;                       // only that door patches the bytes at $0008
    mapper.showCommand(0);                                 // remaps: mapMemory below puts the three bytes in
  }

  function fetched(addr) {
    if (addr === NOT_A_WORD) { if (stockInFirst16K()) noted = true; }
    else if (addr === WAS_A_WORD) noted = false;
    else if (addr === TRAP) {
      if (noted && stockInFirst16K()) enter(DOOR.statement);
    } else if (addr === RETURN_DOOR) {
      if (stockInFirst16K()) enter(DOOR.stock);
    } else if (addr === ENTRY) {
      if (open) { open = false; bus.remap(); }
    }
  }

  return {
    name: 'command hardware', bit: COMMAND_PART_BIT, registers: [0x30, 0x37],
    seen, scratch,
    // Bus device.
    attach(b) {
      bus = b;
      stock = b.devices.find((d) => d.name === 'memory');
      b.watchFetches([TRAP, ENTRY, RETURN_DOOR, NOT_A_WORD, WAS_A_WORD], fetched);
    },
    mapMemory(map) {
      if (!open) return;
      const home = map.read[0];
      if (home !== from) {
        from = home;
        patched = Uint8Array.from(home);
        patched.set([JP, ENTRY & 0xFF, ENTRY >> 8], TRAP);
      }
      map.read[0] = patched;
    },
    // Register part. connect: the port pair lets this part remember and put back the chosen register number.
    connect(pair) { ports = pair; },
    reset() { forget(); saved = 0; index = 0; scratch.fill(0); },
    read(r) {
      if (r === CMD.door) return door;
      if (r === CMD.bank) return mapper.command ?? STOCK;
      if (r === CMD.index) return index;
      if (r === CMD.data) { const value = scratch[index]; index = (index + 1) & 0xFF; return value; }
      if (r === CMD.banks) return mapper.romBanks;
      return r === CMD.version ? COMMAND_VERSION : 0;
    },
    write(r, value) {
      if (r === CMD.leave) {
        mapper.showCommand(null);
        if (inside && ports) ports.selected = saved;
        inside = false;
      } else if (r === CMD.bank) mapper.showCommand(value === STOCK ? null : value);
      else if (r === CMD.index) index = value;
      else if (r === CMD.data) { scratch[index] = value; index = (index + 1) & 0xFF; }
    },
  };
}
