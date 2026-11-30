// The table of fixes that makes the stock source movable. It holds addresses (always the STOCK address of a
// line), label names and short reasons. No line of the disassembly or of the ROM is copied here.
// Anything the rules in build.mjs cannot decide must be listed, or the build stops.
"use strict";

// Two operands in the text do not give the stock bytes. Both must become $14D8 for an exact rebuild.
export const REBUILD = { home: { 0x14D0: { from: '$14DB', to: '$14D8' }, 0x14D4: { from: '$14DB', to: '$14D8' } } };

// Labels the generator must make even without a numeric reference.
export const SEEDS = { home: {}, ex: { 0x1000: 'RAMBLK' } };

// Filler: the source bytes are dropped and the space is refilled up to `to`. `shift` names the build option
// that moves the end (and so everything after it).
export const FILL = {
  home: [
    { from: 0x3CDC, to: 0x3D00, stock: 0xFF },                       // before the font, which stays at $3D00
  ],
  ex: [
    { from: 0x0FA8, to: 0x1000, stock: 0x00, shift: 'ramShift' },     // before the block copied to RAM
    { from: 0x1624, to: 0x174F, stock: 0x00 },                       // its first 12 bytes are copied to RAM too
    { from: 0x1750, to: 0x1800, stock: 0x00 },
    { from: 0x1800, to: 0x1C00, stock: 0xFF },
    { from: 0x1C00, to: 0x1D00, stock: 0x00, shift: 'fixShift' },     // before the relocation list
    { from: 0x1D7C, to: 0x1ED0, stock: 0x00 },                       // before the service table, fixed at the top
  ],
};

// ---- helpers ----------------------------------------------------------------------------------------------
const at = (list, value) => Object.fromEntries(list.map((a) => [a, value]));
const reasons = (groups) => Object.assign({}, ...groups.map(([why, list]) => at(list, why)));
const cross = (rom, why, list) => Object.fromEntries(list.map(([a, literal]) => [a, { rom, literal, why }]));
const range = (from, to, step) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);

// ---- HOME -------------------------------------------------------------------------------------------------
const home = {
  // LD with a number that is an address in HOME (jumps, calls and offset tables need no entry).
  addresses: new Set([
    0x03FF,                                   // IX for the computed jump into the beeper's delay
    0x046D,                                   // semitone table
    0x0584, 0x058C, 0x0591,                   // next output routine while control codes are collected
    0x0745,                                   // token names
    0x0A86, 0x0A9E, 0x0C96,                   // pushed: editor error handler and return address
    0x0AFB,                                   // base of the editing-key offset table
    0x0C6E, 0x0C76,                           // next input routine
    0x0DA5, 0x0DC6,                           // channel and stream defaults, copied to RAM
    0x0DE7, 0x0F13, 0x0F1A,                   // messages
    0x0DF1,                                   // start-up code copied to RAM
    0x0EC1, 0x1938,                           // pushed: return after a report
    0x1160,                                   // pushed: handler while a line is stored
    0x193C, 0x1A5A,                           // pushed or jumped: end of statement
    0x1A9D,                                   // pushed: syntax table loop
    0x22E4,                                   // pushed: INPUT error return
    0x2859,                                   // expression character table
    0x374D, 0x3756, 0x37DE,                   // calculator jump table, re-entry address, constants
  ]),
  cross: cross('ex', 'EXROM address', [
    [0x0E05, 0x08E7],                         // passed to the RAM routine that enters the EXROM
    [0x0E15, 0x1000],                         // source of the block copied to RAM
    [0x246D, 0x09F4], [0x2487, 0x0C4C],       // pushed, then called through the bank switcher
    [0x25BF, 0x0F09],                         // called after paging in the EXROM; wrong in stock (see mid)
  ]),
  expr: {
    0x038D: { literal: 0x024B, expr: 'EKEYS-3', why: 'key table base, moves with the key tables' },
    0x03AE: { literal: 0x0276, expr: 'SEKEYS+$E', why: 'key table base, moves with the key tables' },
    0x03C7: { literal: 0x0252, expr: 'EKEYS+4', why: 'key table base, moves with the key tables' },
    0x03DF: { literal: 0x0252, expr: 'EKEYS+4', why: 'key table base, moves with the key tables' },
    0x0D69: { literal: 0x3EAF, expr: 'CHRSET+$1AF', why: 'last byte of the letters copied to user graphics' },
    0x0D82: { literal: 0x3C00, expr: 'CHRSET-$100', why: 'CHARS default: font minus 256' },
    0x13B2: { literal: 0x11CF, expr: 'SMINIT+$0E', why: 'index into the stream defaults (not the routine at $11CF)' },
    // An 8-bit one: added to the LOW BYTE of a pointer into the syntax table at PASAVE. Never run by the tests.
    0x251B: { literal: 0xD4, expr: '($D4+$E0-PASAVE)&$FF', why: 'cancels the low byte of the moved PASAVE, as in stock' },
    0x1C0B: { literal: 0x1914, expr: 'PAINK+1-$D9', why: 'syntax table position of INK minus its token code' },
  },
  consts: reasons([
    ['screen position: line and column', [0x08E5, 0x0911]],
    ['count of bytes per screen row', [0x094E]],
    ['screen address step', [0x0999]],
    ['sound length', [0x0A97]],
    ['sound pitch', [0x0BF4, 0x0CD2]],
    ['number of bytes of user graphics', [0x0D6C]],
    ['pitch and length defaults', [0x0D78]],
    ['key repeat delay and period', [0x0DBA]],
    ['length of the block copied to RAM (the block is moved only as a whole)', [0x0E1B]],
    ['screen lines or listing size', [0x150F]],
    ['size of the buffer for a cartridge program line', [0x1841, 0x1870, 0x18CB]],
    ['bank and chunk values for the bank switcher', [0x1885, 0x1DF7]],
    ['token to search for', [0x1E97, 0x2BC6, 0x2BE5]],
    ['stack or memory margin', [0x1F71, 0x1FC2]],
    ['line number 9999', [0x20F5]],
    ['offset in a character set', [0x2894]],
    ['operator code and priority', [0x29F2, 0x2A9D, 0x2AA4, 0x2AB0]],
    ['token code taken from a table base', [0x2AED]],
    ['decimal print step', [0x32AB]],
  ]),
  words: [
    [0x1945, 0x1A27, 'home', 'routine in the syntax tables'],
    [0x3696, 0x371A, 'home', 'calculator jump table'],
  ],
  equates: {},
  substitute: [],
  // Ways into the calculator that are not a RST $28 line: after a RST $28 written as a byte, and after
  // the two calls the series generator makes into the middle of the calculator.
  calculator: [0x3C14, 0x380C, 0x381F],
  // Bytes the disassembly shows as instructions but which are calculator data. Kept as bytes.
  data: [
    [0x1D93, 0x1D95, 'end of a calculator program, reached by its jump'],
    [0x26FC, 0x270F, 'calculator program after a jump'],
    [0x31B0, 0x31B4, 'calculator program'],
    [0x380C, 0x3819, 'calculator program'],
    [0x381F, 0x3829, 'calculator program'],
  ],
  // Instructions the disassembly shows as bytes: the operand is read from the stock ROM.
  code: [[0x29B3, 'JP'], [0x3819, 'CALL']],
  // Addresses held in byte tables: the default channel records.
  pointers: [0x11AA, 0x11AC, 0x11AF, 0x11B1, 0x11B4, 0x11B6, 0x11B9, 0x11BB].map((a) => [a, 'home']),
  // Offset bytes (target = address of the byte + its value) written as plain numbers: expression characters.
  offsets: range(0x294D, 0x2967, 2),
  // Text that is pointed into: rewritten as bytes so that a label fits.
  split: [0x1115, 0x1117],
  // Targets that are not the start of a line: wrong in stock itself. They keep their place in the line.
  mid: new Set([0x255D]),
};

// ---- EXROM ------------------------------------------------------------------------------------------------
const ex = {
  addresses: new Set([
    0x005A,                                   // start-up code copied to RAM
    0x0068, 0x0104,                           // pushed: tape routines return through the border restore
    0x0A5C, 0x0A81, 0x0AB0, 0x0B09, 0x0B2A,   // bank probe: reads this ROM byte, compares with a bank's byte
    0x0A8B, 0x0B37, 0x0B58,                   // bank probe, second address
    0x0DE8, 0x0E48,                           // list of addresses to relocate when the RAM code moves
  ]),
  cross: {
    ...cross('home', 'HOME restart, called through the bank switcher', [0x025F, 0x02BA, 0x02D5, 0x0301, 0x033E, 0x03D8, 0x0460].map((a) => [a, 0x0020])),
    ...cross('home', 'HOME routine, called through the bank switcher', [[0x08DA, 0x1BED]]),
    ...cross('home', 'call or jump into HOME', [[0x0055, 0x0D31], [0x0F47, 0x255D]]),
    ...cross('home', 'tape message in HOME', [[0x086C, 0x3C89]]),
  },
  expr: {
    0x0511: { literal: 0x3CA8, expr: '@h.SEPRMT+$1F', why: 'a later message in the HOME tape messages' },
  },
  consts: reasons([
    ['tape pulse counts and delays', [0x006C, 0x0073, 0x009C, 0x0117]],
    ['interrupt vector address in a cartridge bank (fixed by the Z80)', [0x0ADE]],
    ['chunk size 8K', [0x0AFC]],
    ['length of the second-screen RAM area', [0x0DC5, 0x0DE3, 0x0E43, 0x0E7F, 0x0EA2]],
    ['stack space needed for the video change', [0x0E9D, 0x0F22]],
  ]),
  words: [
    [0x1D00, 0x1D7C, null, 'offset inside the RAM block, or end of list'],
    [0x1ED0, 0x1FEC, 'home', 'service table: HOME routine'],
    [0x1FEC, 0x2000, 'ex', 'service table: EXROM routine'],
  ],
  equates: {
    LED18: { rom: 'home', why: 'HOME main loop' },
    UPD_K: { rom: 'home', why: 'HOME keyboard scan, called from the RAM interrupt code' },
  },
  // The RAM block was assembled with RAM addresses written as ROM position plus a constant.
  substitute: [['$6200+$-$1000', 'RAMOFF+$'], ['$E9C0', '(RAMOFF+$97C0)'], ['$5200', 'RAMOFF']],
  data: [],
  code: [],
  pointers: [],
  offsets: [],
  split: [],
  mid: new Set([0x0EA3, 0x0F09]),
};

export const TABLE = { home, ex };

// Extra definitions at the top of a ROM's file.
export const PRELUDE = { home: [], ex: ['RAMOFF EQU $6200-RAMBLK'] };
