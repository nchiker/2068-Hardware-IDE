// The "*" command hardware (INVENTED; docs/FOUNDATIONS.md, docs/COMMANDS.md). The stock ROM stays as it is.
// It watches the addresses the processor fetches instructions from. It has its own switch that shows a command ROM
// bank over slot 1 (register $32: the bank, 0 up; $FF stock), so nothing a program has left in the slot registers
// can change what the banks switch to. It brings a command bank in through "doors" only. The first two:
//   door 1  a statement started with something that is not a keyword: stock's "JP C" at $1A73. The fetch there is
//           noted, forgotten if the next instruction is the one after ($1A76: not taken), and otherwise acted on
//           at the next $0008 (stock's error entry): the three bytes there read "JP $2000" until the fetch from
//           $2000. The note survives an interrupt in between. No other error opens this door.
//   door 2  a fetch at $3D00, the first byte of stock's character set: letter shapes, which stock reads and does
//           not run. A command calls a stock routine with $3D00 as the place to return to. Nothing is patched: the
//           bank has its own instructions there. An error in the routine goes to stock as usual.
// The function door (step J; docs/STEP_J_PLAN.md sections 2 and 9): "@name" in a sum. Stock's evaluator reaches "JP C,$1BED" at $2AAD with a
// character it does not know. Plain syntax errors come this way too (and a bare CAT's), so the hardware keeps one bit, "the character was @":
// the evaluator reads every character it looks at with the LD A,(HL) at $001B (RST $18) or $007B (RST $20), and the hardware takes the data
// of that read. At $2AAD the note becomes that bit; it is forgotten if the next instruction is the one after ($2AB0: not taken), and otherwise
// acted on at the next $0008, as door 1: "JP $2018" shows there until the fetch from $2018 (bank 0). So no error without an "@" ever brings
// the hardware in. The bank checks the "@" and the name; what is not a function it sends back to $0008, the note spent, so the words door
// below or stock takes it. Limit (shown, docs/STEP_J_END_REVIEW.md 2): a program's own IM 2 routine that reads BASIC text at ANOTHER place with
// RST $18 or $20 (moving CH_ADD) between stock's read of the "@" and $2AAD changes the bit, and the function is refused. A routine that reads
// at CH_ADD or reads no text is safe, as stock's interrupt is.
// This door keeps the note of a CAT, FORMAT, MOVE or ERASE below, and so does door 2
// (a function's stock calls come back through it): a function is only part of a statement. (So a "*" command whose number reads PEEK
// 6470-6473 and then fails goes to stock by way of bank 3: the same report.)
// In an FPGA: two address comparisons and one data comparison ($40) for the bit, two comparisons for $2AAD and $2AB0, one note bit and one
// more target for the patch at $0008.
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
// the data bus (at a patched address) while the ROM is kept from answering. NOT designed or measured in an FPGA. Not tried on a Pi 400.
"use strict";

import { STOCK } from './mapper.js';

export const COMMAND_PART_BIT = 6, COMMAND_VERSION = 3;
export const CMD = { door: 0x30, leave: 0x31, bank: 0x32, index: 0x33, data: 0x34, banks: 0x35, version: 0x36 };
export const DOOR = { statement: 1, stock: 2, channel: 3, close: 4, tape: 5, words: 6, open: 7, function: 8 };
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
// ARMING (the tape door fires only when armed or when its own mode says so, so a name without "c:" / "t:" / "m:" / "w:" / "n:" sees stock unchanged: 0 T-states, no
// stack writes). Stock's SLVM ($01AB, the start of SAVE/LOAD/VERIFY/MERGE) disarms. Stock then copies the name into the header with LDIR at $0236
// (skipped when the name is empty); the hardware takes the data of the read of each of its first two steps (one read after each fetch of $0236) and arms on "c:" / "t:" / "m:" / "w:" / "n:" (either case; "n:" is another machine, bank 4; "w:" is the web, which cannot be saved or loaded: bank 3 refuses it).
// A fetch at $0238 ends the copy. The door's entry (W_TAPE or R_TAPE) disarms. Reset and NEW disarm.
// Two more doors, for an armed "c:", "m:" or "n:" SAVE (and "w:", so its J comes without the question): $086B (stock's "Start tape, then press any key" and the key wait) goes on to $088D, and $0898
// (the 1 s wait between header and data; only when the door's mode is 1, the header written) goes on to $089D. Their bytes are checked as the others.
export const SLVM = 0x01AB, NAME_COPY = 0x0236, NAME_DONE = 0x0238, SAVE_MESSAGE = 0x086B, SAVE_PAUSE = 0x0898;
export const TAPE_S_ENTRY = 0x200F, TAPE_P_ENTRY = 0x2012;
export const EXROM_ARM = { [SLVM]: [0x3A, 0x74, 0x5C, 0x01], [NAME_COPY]: [0xED, 0xB0, 0xDD, 0xE5], [NAME_DONE]: [0xDD, 0xE5, 0xD9, 0x21],
  [SAVE_MESSAGE]: [0xAF, 0x11, 0x89, 0x3C], [SAVE_PAUSE]: [0x06, 0x32, 0x76, 0x10] };
// The plain words CAT and ERASE (step E3, last part; owner's decision 17, 2026-12-04; docs/STEP_E_PLAN.md section 7). Stock's syntax table needs a comma after a
// word's first argument (class A or 10, ',', class 5), so plain `CAT` and `ERASE "c:x"` are syntax errors on stock. Interface 1's way: catch the error.
// The hardware NOTES a memory READ (not a fetch) of a word's offset in the keyword table: $1946 CAT, $1947 FORMAT, $1948 MOVE, $1949 ERASE (stock reads it once a
// statement, to find the word's syntax). The note is forgotten at the start of the next statement (a fetch at $1A45), at reset and NEW, and when a door acts. If stock
// then reaches its error entry $0008 before the statement ends, or the class-5 routine of CAT ($25C8) or ERASE ($25D4) (reached with a comma and a second argument),
// bank 3 comes in (the tape door's bank) and reads and runs the whole statement itself, as door 1 does for "*": the three bytes at $0008 (or at the word's address in
// chunk 1: over the bank shown there) read "JP $2015", "JP $2018" or "JP $201B" until the fetch from there. The bank decides: a statement that is not CAT or ERASE
// (FORMAT and MOVE for now) goes on to stock's error exactly as stock would have; without this hardware: stock exactly.
export const WORD_OFFSETS = [0x1946, 0x1947, 0x1948, 0x1949], STATEMENT_START = 0x1A45;
export const CAT_WORD = 0x25C8, ERASE_WORD = 0x25D4, WORDS_ENTRY = 0x2015, WORDS_CAT = 0x2018, WORDS_ERASE = 0x201B;
// The OPEN door (step E5; docs/STEP_E_PLAN.md section 4): OPCHAN's "RST 8 Invalid I/O device" at $146E, reached by a name of 0 or 2 or more letters: the fetch at $146C
// (the JR Z of a one-letter name) is noted, forgotten by the fetch at $1472 (the JR taken), and the fetch at $146E that follows it shows "JP $202D" over $146E-$1470 and
// brings in bank 3 (the stream's place on top of the stack, DE the text, BC the length less one). Any other way to $146E (a single unknown letter, through $1486) is not
// noted and goes to stock. The bank decides: a name that starts "c:" is a file; anything else goes on to stock's error.
export const OPEN_NOTE = 0x146C, OPEN_DOOR = 0x146E, OPEN_SKIP = 0x1472, OPEN_ENTRY = 0x202D;
// Stock's error handler after it has read the error number: an error raised inside a command bank (a plain RST 8)
// leaves through here with the bank still in. Slot 1 and the chosen register are put back (the review's insurance).
export const ERROR_READ = 0x0055;
const OK_CODE = 0xFF, STOP_CODE = 8;
// Stock's "statement does not start with a keyword" jump, and the instruction after it.
export const NOT_A_WORD = 0x1A73, WAS_A_WORD = 0x1A76;
// The evaluator's "not a character I know" jump, the instruction after it, and where bank 0 takes it ($2018 is also WORDS_CAT, in bank 3,
// which is how it is watched). CHAR_READS: the two LD A,(HL) with which stock reads a character of BASIC (RST $18, RST $20).
export const FN_NOTE = 0x2AAD, FN_SKIP = 0x2AB0, FN_ENTRY = 0x2018;
export const CHAR_READS = [0x001B, 0x007B], AT_SIGN = 0x40;
const JP = 0xC3;

// mapper: the added-memory part holding the command banks. doors: the door part (core/doors.js), which watches the
// fetches and says whether HOME fills the first 16K.
export function createCommandHardware({ mapper, doors }) {
  const scratch = new Uint8Array(256);
  let bus, ports = null;
  let noted = false, inside = false, door = 0, saved = 0, index = 0;
  // The three bytes put over a HOME address until the fetch from their target: { at, target }, or null.
  let patch = null, from = null, patched = null, chunk0 = null, word = false, openNote = false, fnNote = false, atSign = false;
  // Armed: 0, or the letter of the device the name began with ("c", "t", "m", "w", "n"). names: the first two bytes of the name copy; taking: the read hook is in.
  let armed = 0, count = 0, first = 0, taking = false, cpuRead = null;
  const seen = { entries: [0, 0, 0, 0, 0, 0, 0, 0, 0], errors: 0 };   // by door, for tests
  let onError = null;                                    // told of every report that is a failure (the network part)

  const HOME_16K = 0b11;
  const stockInFirst16K = () => doors.homeIn(HOME_16K);
  const forget = () => { patch = null; noted = false; inside = false; door = 0; armed = 0; count = 0; word = false; openNote = false; fnNote = false; atSign = false; stopTaking(); };
  const LETTERS = { 0x63: 0x63, 0x43: 0x63, 0x74: 0x74, 0x54: 0x74, 0x6D: 0x6D, 0x4D: 0x6D, 0x77: 0x77, 0x57: 0x77, 0x6E: 0x6E, 0x4E: 0x6E };   // c, t, m, w, n in either case
  function stopTaking() { if (taking) { bus.cpuBus.read = cpuRead; taking = false; } }
  // The data of a read is what the data bus carries: the first two reads of the name copy.
  function startTaking() {
    if (taking) return;
    cpuRead = bus.cpuBus.read;
    taking = true;
    bus.cpuBus.read = (addr) => {
      const value = cpuRead(addr);
      // One read for each fetch of the LDIR at $0236 (it is fetched again for every byte it copies): an interrupt between two of its steps runs other
      // code, whose reads are not taken (review E3-E5, finding 5). The hook is put in again at the next fetch of $0236.
      if (count === 0) { first = value; count = 1; }
      else { count = 2; armed = value === 0x3A ? (LETTERS[first] ?? 0) : 0; }
      stopTaking();
      return value;
    };
  }
  const exromHas = (addr, table) => doors.exromInChunk0() && mapper.command === null && chunk0 !== null && table[addr].every((v, i) => chunk0[addr + i] === v);

  // The tape door acts only in the state above, and only with the Extension ROM the door was made for.
  function tapeDoor(addr) {
    return mapper.romBanks > TAPE_BANK && (armed !== 0 || scratch[0] !== 0) && exromHas(addr, EXROM_TAPE);
  }

  function enter(which, at = 0, target = 0, bank = 0) {
    door = which;
    noted = false;
    fnNote = false;
    if (which !== DOOR.function && which !== DOOR.stock) word = false;      // a function inside CAT or ERASE keeps their note
    seen.entries[which]++;
    saved = ports?.selected ?? 0;
    inside = true;
    patch = which === DOOR.statement ? { at: TRAP, target: ENTRY } : which === DOOR.close ? { at: CLOSE_DOOR, target: CLOSE_ENTRY }
      : which === DOOR.tape || which === DOOR.words || which === DOOR.open || which === DOOR.function ? { at, target } : null;
    mapper.showCommand(bank);                                 // remaps: mapMemory below puts the three bytes in
  }

  // Modes 1 and 3 (a tape header was served and its data block is to come) belong to one statement. A new statement or an error in between makes the state
  // STALE (mode 4): the next door entry closes the file first and goes on as a new call (review E3-E5, finding 2).
  const stale = () => { if (scratch[0] === 1 || scratch[0] === 3) scratch[0] = 4; };

  function fetched(addr) {
    if (addr === NOT_A_WORD) { if (stockInFirst16K()) noted = true; }
    else if (addr === WAS_A_WORD) noted = false;
    else if (addr === TRAP) {
      if (noted && stockInFirst16K()) enter(DOOR.statement);
      else if (fnNote && stockInFirst16K()) enter(DOOR.function, TRAP, FN_ENTRY);
      else if (word && stockInFirst16K() && mapper.romBanks > TAPE_BANK) enter(DOOR.words, TRAP, WORDS_ENTRY, TAPE_BANK);
    } else if (addr === FN_NOTE) {
      fnNote = stockInFirst16K() && atSign;
    } else if (addr === FN_SKIP) {
      fnNote = false;
    } else if (addr === OPEN_NOTE) {
      openNote = stockInFirst16K();
    } else if (addr === OPEN_SKIP) {
      openNote = false;
    } else if (addr === OPEN_DOOR) {
      const act = openNote && stockInFirst16K() && mapper.romBanks > TAPE_BANK;
      openNote = false;
      if (act) enter(DOOR.open, OPEN_DOOR, OPEN_ENTRY, TAPE_BANK);
    } else if (addr === STATEMENT_START) {
      word = false;
      stale();
    } else if (addr === CAT_WORD || addr === ERASE_WORD) {
      if (word && stockInFirst16K() && mapper.romBanks > TAPE_BANK) enter(DOOR.words, addr, addr === CAT_WORD ? WORDS_CAT : WORDS_ERASE, TAPE_BANK);
    } else if (addr === RETURN_DOOR) {
      if (stockInFirst16K()) enter(DOOR.stock);
    } else if (addr === CHANNEL_OUT || addr === CHANNEL_IN) {
      if (stockInFirst16K()) enter(DOOR.channel);
    } else if (addr === CLOSE_DOOR) {
      if (stockInFirst16K()) enter(DOOR.close);
    } else if (addr === W_TAPE || addr === R_TAPE) {
      if (tapeDoor(addr)) { armed = 0; enter(DOOR.tape, addr, addr === W_TAPE ? TAPE_W_ENTRY : TAPE_R_ENTRY, TAPE_BANK); }
    } else if (addr === SLVM) {
      if (exromHas(addr, EXROM_ARM)) { armed = 0; count = 0; stopTaking(); }
    } else if (addr === NAME_COPY) {
      if (count < 2 && exromHas(addr, EXROM_ARM)) startTaking();
    } else if (addr === NAME_DONE) {
      stopTaking();
    } else if (addr === SAVE_MESSAGE) {
      if ((armed === 0x63 || armed === 0x6D || armed === 0x77 || armed === 0x6E) && mapper.romBanks > TAPE_BANK && exromHas(addr, EXROM_ARM)) enter(DOOR.tape, addr, TAPE_S_ENTRY, TAPE_BANK);
    } else if (addr === SAVE_PAUSE) {
      if (scratch[0] === 1 && mapper.romBanks > TAPE_BANK && exromHas(addr, EXROM_ARM)) enter(DOOR.tape, addr, TAPE_P_ENTRY, TAPE_BANK);
    } else if (addr === ERROR_READ) {
      stale();
      // L is the report's code less one: $FF "0 OK" and 8 "STOP" are no failure.
      if (onError !== null) { const { l } = bus.cpu.state; if (l !== OK_CODE && l !== STOP_CODE) onError(); }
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
    set onError(fn) { onError = fn; },
    // Bus device.
    attach(b) {
      bus = b;
      bus.watchReads(WORD_OFFSETS, () => { if (doors.homeIn(0b01)) word = true; });
      doors.add({ at: [TRAP, ENTRY, RETURN_DOOR, NOT_A_WORD, WAS_A_WORD, CHANNEL_OUT, CHANNEL_IN, CLOSE_DOOR, CLOSE_ENTRY, ERROR_READ, W_TAPE, R_TAPE, TAPE_W_ENTRY, TAPE_R_ENTRY, TAPE_S_ENTRY, TAPE_P_ENTRY, WORDS_ENTRY, WORDS_CAT, WORDS_ERASE, OPEN_NOTE, OPEN_DOOR, OPEN_SKIP, OPEN_ENTRY, STATEMENT_START, CAT_WORD, ERASE_WORD, SLVM, NAME_COPY, NAME_DONE, SAVE_MESSAGE, SAVE_PAUSE, FN_NOTE, FN_SKIP], home: 0, fn: fetched });
      // A door of its own: these are the busiest addresses of BASIC and must not walk the chain in fetched. The instruction there is
      // LD A,(HL), so the byte at HL is the data its read carries (an FPGA takes it off the data bus).
      doors.add({ at: CHAR_READS, home: 0b01, fn: () => { const { h, l } = bus.cpu.state; atSign = bus.peek((h << 8) | l) === AT_SIGN; } });
    },
    mapMemory(map) {
      chunk0 = map.read[0];
      if (patch === null) return;
      const c = patch.at >>> 13, home = map.read[c];
      if (home !== from || patched.at !== patch.at || patched.target !== patch.target) {
        from = home;
        patched = Uint8Array.from(home);
        patched.at = patch.at;
        patched.target = patch.target;
        patched.set([JP, patch.target & 0xFF, patch.target >> 8], patch.at & 0x1FFF);
      }
      map.read[c] = patched;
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
