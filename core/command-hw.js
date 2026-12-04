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
// Channels (roadmap 4a): a channel record of ours has output and input addresses $3D03 and $3D06 (font bytes of the
// space letter): a fetch there brings bank 0 in, which has a JP at each; CLOSE passes $13CD, where three bytes of
// ours ("JP $2009") show until bank 0 is reached; an error read at $0055 while a bank is in puts slot 1 and the
// chosen register back. In an FPGA these are more address comparisons on M1 fetches and one more patch address.
// The tape door (step E3; docs/STORAGE.md, docs/STEP_E_PLAN.md section 4): the Extension ROM's own tape routines W_TAPE ($0068) and
// R_TAPE ($00FC) are called by stock SAVE, LOAD, VERIFY and MERGE. A fetch at either, with $F4 exactly 1 (the EXROM in chunk 0,
// nothing else paged), the EXROM signal on, no cartridge there, no memory slot over chunk 0, NO COMMAND BANK SHOWN (F1's tapecall calls
// W_TAPE with a bank in; E0 review finding 1) and the EXROM bytes as expected, shows "JP $2009" / "JP $200C" over those bytes IN THE EXROM
// IMAGE (whatever chunk 0 shows) and brings in bank 3 (the storage bank). It enters through enter(), so the chosen register is kept
// (E0 review finding 2). Bank 3 decides: a name that starts "c:" goes to the storage part, anything else is passed on to the EXROM.
// In an FPGA: two more address comparators on M1 fetches, gated by $F4 = 1, the EXROM signal and "no bank shown", and two more
// three-byte patches (the same logic as the close door).
// "NEW turns new parts off" and the fetch watching itself are the door part's: core/doors.js.
//
// How it could be built in an FPGA: comparisons on the address during instruction fetches, a few bits of state,
// a byte to remember the register number, 256 bytes of on-chip RAM, and logic that puts three bytes of its own on
// the data bus (door 1 only) while the ROM is kept from answering. NOT designed or measured in an FPGA. Not tried on a Pi 400.
"use strict";

import { STOCK } from './mapper.js';

export const COMMAND_PART_BIT = 6, COMMAND_VERSION = 2;
export const CMD = { door: 0x30, leave: 0x31, bank: 0x32, index: 0x33, data: 0x34, banks: 0x35, version: 0x36 };
export const DOOR = { statement: 1, stock: 2, channel: 3, close: 4, tape: 5 };
export const TRAP = 0x0008, ENTRY = 0x2000, RETURN_DOOR = 0x3D00;
// Channels (docs/MACHINE_PLAN.md 2.9, docs/CHANNELS_REVIEW.md): a channel record's output and input addresses are
// these two font bytes of the space letter (stock never fetches there); bank 0 has a JP at each. CLOSE on any
// stream passes $13CD, where stock looks up the letter: there the three bytes read "JP $2009" (bank 0's close)
// until the fetch from $2009, as door 1 does at $0008.
export const CHANNEL_OUT = 0x3D03, CHANNEL_IN = 0x3D06, CLOSE_DOOR = 0x13CD, CLOSE_ENTRY = 0x2009;
// The tape door: the Extension ROM's W_TAPE and R_TAPE, and where bank 3 (storage, bank-f3.asm) has its entries. EXROM_TAPE: the bytes
// the door relies on at those addresses (checked when it acts; the build checks the same, commands-build.mjs).
export const W_TAPE = 0x0068, R_TAPE = 0x00FC, TAPE_BANK = 3, TAPE_W_ENTRY = 0x2009, TAPE_R_ENTRY = 0x200C;
export const EXROM_TAPE = { [W_TAPE]: [0x21, 0xE5, 0x00, 0xE5], [R_TAPE]: [0x14, 0x08, 0x15, 0xF3] };
// Stock's error handler after it has read the error number: an error raised inside a command bank (a plain RST 8)
// leaves through here with the bank still in. Slot 1 and the chosen register are put back (the review's insurance).
export const ERROR_READ = 0x0055;
// Stock's "statement does not start with a keyword" jump, and the instruction after it.
export const NOT_A_WORD = 0x1A73, WAS_A_WORD = 0x1A76;
const JP = 0xC3;

// mapper: the added-memory part holding the command banks. doors: the door part (core/doors.js), which watches the
// fetches and says whether HOME fills the first 16K.
export function createCommandHardware({ mapper, doors }) {
  const scratch = new Uint8Array(256);
  let bus, ports = null;
  let noted = false, inside = false, door = 0, saved = 0, index = 0;
  // The three bytes put over a HOME address until the fetch from their target: { at, target }, or null.
  let patch = null, from = null, patched = null, chunk0 = null;
  const seen = { entries: [0, 0, 0, 0, 0, 0], errors: 0 };   // by door, for tests

  const HOME_16K = 0b11;
  const stockInFirst16K = () => doors.homeIn(HOME_16K);
  const forget = () => { patch = null; noted = false; inside = false; door = 0; };

  // The tape door acts only in the state above, and only with the Extension ROM the door was made for.
  function tapeDoor(addr) {
    return doors.exromInChunk0() && mapper.command === null && mapper.romBanks > TAPE_BANK && chunk0 !== null
      && EXROM_TAPE[addr].every((v, i) => chunk0[addr + i] === v);
  }

  function enter(which, at = 0, target = 0, bank = 0) {
    door = which;
    noted = false;
    seen.entries[which]++;
    saved = ports?.selected ?? 0;
    inside = true;
    patch = which === DOOR.statement ? { at: TRAP, target: ENTRY } : which === DOOR.close ? { at: CLOSE_DOOR, target: CLOSE_ENTRY }
      : which === DOOR.tape ? { at, target } : null;
    mapper.showCommand(bank);                                 // remaps: mapMemory below puts the three bytes in
  }

  function fetched(addr) {
    if (addr === NOT_A_WORD) { if (stockInFirst16K()) noted = true; }
    else if (addr === WAS_A_WORD) noted = false;
    else if (addr === TRAP) {
      if (noted && stockInFirst16K()) enter(DOOR.statement);
    } else if (addr === RETURN_DOOR) {
      if (stockInFirst16K()) enter(DOOR.stock);
    } else if (addr === CHANNEL_OUT || addr === CHANNEL_IN) {
      if (stockInFirst16K()) enter(DOOR.channel);
    } else if (addr === CLOSE_DOOR) {
      if (stockInFirst16K()) enter(DOOR.close);
    } else if (addr === W_TAPE || addr === R_TAPE) {
      if (tapeDoor(addr)) enter(DOOR.tape, addr, addr === W_TAPE ? TAPE_W_ENTRY : TAPE_R_ENTRY, TAPE_BANK);
    } else if (addr === ERROR_READ) {
      if (inside) {
        seen.errors++;
        mapper.showCommand(null);
        if (ports) ports.selected = saved;
        inside = false; patch = null; door = 0;
      }
    }
    if (patch !== null && addr === patch.target) { patch = null; bus.remap(); }
  }

  return {
    name: 'command hardware', bit: COMMAND_PART_BIT, registers: [0x30, 0x37],
    seen, scratch,
    // Bus device.
    attach(b) {
      bus = b;
      doors.add({ at: [TRAP, ENTRY, RETURN_DOOR, NOT_A_WORD, WAS_A_WORD, CHANNEL_OUT, CHANNEL_IN, CLOSE_DOOR, CLOSE_ENTRY, ERROR_READ, W_TAPE, R_TAPE, TAPE_W_ENTRY, TAPE_R_ENTRY], home: 0, fn: fetched });
    },
    mapMemory(map) {
      chunk0 = map.read[0];
      if (patch === null) return;
      const home = map.read[0];
      if (home !== from || patched.at !== patch.at) {
        from = home;
        patched = Uint8Array.from(home);
        patched.at = patch.at;
        patched.set([JP, patch.target & 0xFF, patch.target >> 8], patch.at);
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
