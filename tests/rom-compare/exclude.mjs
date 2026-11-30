// Everything that is NOT compared, in this one file, each with its reason. There are no per-case ignores.
// Add to it only after looking at a real difference and deciding that no BASIC user can depend on it.
"use strict";

// System variables (by the names in observe.mjs SYSVARS) left out of the comparison.
export const EXCLUDED_VARS = Object.freeze({
  KSTATE: 'key scan debounce and repeat state: depends on how the decoder is written and on timing',
  LAST_K: 'the last key code: written by the harness when it types, and by the key decoder',
  ERR_SP: 'machine stack address (design: machine stack may differ)',
  LIST_SP: 'machine stack address used by automatic listing',
  T_ADDR: 'points into the syntax tables in ROM while a line is run; also used as a tape command number',
  MEMBOT: 'calculator scratch memory: leftovers of the last calculation (design: calculator leftovers)',
  BREG: 'calculator B register: a command starts it with the high byte of its own ROM address (PUSH BC, RET), so it ' +
    'follows where code sits. Reviewed 2026-11-30; tools/rom/residual.mjs checks that exact pattern for moved ROMs',
  FRAMES: 'frame counter: speed and start time (design: FRAMES may differ)',
  SYSCON: 'address of an OS table in OS RAM (design: OS RAM may differ)',
  MSTBOT: 'address of the top of the machine stack (design: machine stack may differ)',
});

// RAM the "is it ready?" rule ignores. [first, last, reason]
export const QUIET_IGNORE = Object.freeze([
  [0x5C78, 0x5C7A, 'FRAMES counts while the ROM is idle'],
  [0x6000, 0x61FF, 'the machine stack: the interrupt routine uses it while the ROM is idle'],
]);

// For the record: memory and ports that no observation reads. observe.mjs only reads what the design lists, so
// these are exclusions by omission, written down so they can be reviewed.
export const NOT_OBSERVED = Object.freeze([
  ['RAM $5B00-$5BFF', 'printer buffer: what reaches paper is the printer channel'],
  ['RAM $5CCC-$5FFF', 'unused or OS-private area above the system variables'],
  ['RAM $6000-$7FFF in video mode 0', 'machine stack, OS RAM code, CHANS (holds ROM routine addresses), start of BASIC area; PROG..E_LINE inside it IS compared'],
  ['RAM from E_LINE up to RAMTOP', 'edit line, workspace, calculator stack leftovers, free memory, GO SUB stack'],
  ['ROM contents', 'only through behaviour; the font is compared through the screen pixels it draws'],
  ['port $F4 and port $FF bits 6-7', 'the ROM\'s own paging and interrupt control; the video mode bits 0-5 are compared'],
  ['the tape-out bit, below 32 changes', 'the ROM moves it with every beep and border change; 32 or more is tape output'],
  ['times of port, AY and border events', 'speed alone never fails; only order and values count (BEEP and timed steps excepted)'],
  ['silence between beeps', 'interpreter speed'],
  ['border stripes while tape runs', 'they follow tape bits; with tape activity only the border at the checkpoint is compared'],
]);
