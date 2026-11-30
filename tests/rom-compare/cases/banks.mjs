// The bank switching services in OS RAM (Technical Manual 3.3 and 6.5): the routines at their RAM addresses,
// which stay put because their block of the EXROM only moves as one piece, and the function dispatcher, which
// looks routines up in the service table. The user's routine stores what came back at $E100, and BASIC prints it.
// Only values go into the results, never ROM addresses: those may differ in a candidate.
// The addresses are the ones the ROM itself calls. The service table holds $6571, $65CF and $6721, one byte low,
// for the last three, so those are not asked for through the dispatcher.
// Nor for a buffered XFER_BYTES of 1,200 bytes or a downward one: the first reset the machine and the second
// hung it, in this simulator; the cause is not established.
// No case for PUT_WORD: the manual says stock's is broken (6.5.3), and one call to it left this simulator's
// machine unable to get back to BASIC.
"use strict";

import { word, dock, loadSteps, CODE_AT, DATA_AT } from '../code.mjs';

const DISPATCH = 0x6200, GET_WORD = 0x6316, GET_STATUS = 0x6405, GET_NUMBER = 0x645E;
const BANK_ENABLE = 0x6499, GOTO_BANK = 0x6572, CALL_BANK = 0x65D0, XFER_BYTES = 0x6722;
const HOME = 0xFF, EXROM = 0xFE, DOCK = 0x00;
const ALL_HOME = 0x00, ONLY_CHUNK_0 = 0xFE, ONLY_CHUNK_4 = 0xEF;   // memory selection: a 0 bit selects the bank
const GO = 0x8000;                                                 // dispatcher: jump, do not call
// Service codes (the table's order).
const SVC = { getStatus: 14, getNumber: 15, bankEnable: 16, keyboard: 25, beeper: 26, sendTv: 29, setAt: 30, clearLower: 33, cls: 34, findLine: 53 };
const BUFFER = DATA_AT + 0x100;                                    // $E200: where copies go
const STACK_COPY = 0xE600;

// ---- a few instructions as bytes ------------------------------------------------------------------------
const a = (n) => [0x3E, n], bc = (n) => [0x01, ...word(n)], de = (n) => [0x11, ...word(n)], hl = (n) => [0x21, ...word(n)];
const call = (to) => [0xCD, ...word(to)], push = (n) => [...hl(n), 0xE5];
const keepA = (at) => [0x32, ...word(at)], keepHL = (at) => [0x22, ...word(at)];
const keepBC = (at) => [0xED, 0x43, ...word(at)], keepDE = (at) => [0xED, 0x53, ...word(at)];
const loadA = (at) => [0x3A, ...word(at)];
const DI = 0xF3, EI = 0xFB, RET = 0xC9, IN_A = (port) => [0xDB, port];
const out = (n) => DATA_AT + n;

const xfer = ({ from, fromBank = HOME, to, toBank = HOME, length, down = false }) => [
  ...push((fromBank << 8) | toBank), ...push(from), ...push(to), ...push(length), ...push(down ? 0xFFFF : 1), ...call(XFER_BYTES),
];
// service(code, registers): through the dispatcher, with no values on the stack for the routine.
const service = (code, registers = []) => [...push(0), ...push(0), ...push(code), ...registers, ...call(DISPATCH)];

// Run the routine, then print `count` result bytes.
const run = (code, count) => [
  // BC = 1 on the way back: RANDOMIZE takes it, and 0 would take the frame counter, anything else maybe an address.
  ...loadSteps([...code, ...bc(1), RET]),
  { enter: `{RANDOMIZE} {USR} ${CODE_AT}` },
  { enter: `{CLS} : {FOR} i=0 {TO} ${count - 1}: {PRINT} {PEEK} (${DATA_AT}+i);" ";: {NEXT} i` },
];
const bankCase = (name, code, count, expected, extra = {}) => ({
  id: `banks-${name}`, covers: ['USR'], kinds: ['N'], steps: run(code, count),
  witness: { report: /^0 OK, 0:4$/, screen: expected }, ...extra,
});

// A cartridge that is neither kind of software, so BASIC starts as usual: a routine and some bytes at $8000.
const DOCK_ROUTINE = 0x8010;
const dockPage = (() => {
  const page = new Array(0x40).fill(0);
  page.splice(0, 8, 0, 0, 20, 6, 8, 21, 11, 99);
  const routine = [...IN_A(0xF4), ...keepA(out(0)), ...a(77), ...keepA(out(1)), RET];
  page.splice(DOCK_ROUTINE - 0x8000, routine.length, ...routine);
  return dock({ 4: page });
})();

export default [
  bankCase('status', [
    0x06, HOME, ...call(GET_STATUS), ...keepBC(out(0)),
    0x06, EXROM, ...call(GET_STATUS), ...keepBC(out(2)),
    0x06, DOCK, ...call(GET_STATUS), ...keepBC(out(4)),
    ...hl(0x0000), ...call(GET_NUMBER), ...keepA(out(6)),
    ...hl(0x4000), ...call(GET_NUMBER), ...keepA(out(7)),
    ...hl(0xC000), ...call(GET_NUMBER), ...keepA(out(8)),
  ], 9, /^0 0 0 255 0 255 255 255 255$/m),
  bankCase('enable-exrom', [
    DI, ...bc((EXROM << 8) | ONLY_CHUNK_0), ...call(BANK_ENABLE),
    ...loadA(0x0038), ...keepA(out(0)), ...loadA(0x0039), ...keepA(out(1)),   // F5 F3: PUSH AF, DI
    ...IN_A(0xF4), ...keepA(out(2)), ...IN_A(0xFF), ...keepA(out(3)),
    0x06, EXROM, ...call(GET_STATUS), ...keepBC(out(4)),
    ...hl(0x0000), ...call(GET_NUMBER), ...keepA(out(6)),
    ...bc((HOME << 8) | ALL_HOME), ...call(BANK_ENABLE),
    ...loadA(0x0038), ...keepA(out(7)), ...IN_A(0xF4), ...keepA(out(8)), ...IN_A(0xFF), ...keepA(out(9)), EI,
  ], 10, /^245 243 1 128 0 254 0 245 0 0$/m),
  bankCase('words', [
    0x06, EXROM, ...hl(0x0038), ...call(GET_WORD), ...keepHL(out(0)),
    0x06, HOME, ...hl(0x3D08), ...call(GET_WORD), ...keepHL(out(2)),
    ...IN_A(0xF4), ...keepA(out(4)), ...IN_A(0xFF), ...keepA(out(5)),
  ], 6, /^245 243 0 16 0 0$/m),
  bankCase('move-exrom-to-ram', [
    ...xfer({ from: 0x0038, fromBank: EXROM, to: out(0), length: 6 }),
    ...IN_A(0xF4), ...keepA(out(6)), ...IN_A(0xFF), ...keepA(out(7)),
  ], 8, /^245 243 58 194 92 167 0 0$/m),
  bankCase('move-long', [
    // 700 bytes of the font, more than the routine's buffer, then the same inside RAM both ways with overlap.
    ...xfer({ from: 0x3D00, to: BUFFER, length: 700 }),
    ...xfer({ from: BUFFER, to: BUFFER + 100, length: 500, down: false }),
    ...xfer({ from: BUFFER + 699, to: BUFFER + 899, length: 600, down: true }),
    ...[9, 609, 699, 899].flatMap((n, i) => [...loadA(BUFFER + n), ...keepA(out(i))]),
  ], 4, /^16 16 0 146$/m),
  bankCase('move-exrom-to-screen', [
    // Chunk 0 of the EXROM to chunk 2: different chunks. Only bytes that stay put ($0038 is the fielder).
    ...xfer({ from: 0x0038, fromBank: EXROM, to: 0x4000, length: 8 }),
    ...loadA(0x4000), ...keepA(out(0)), ...loadA(0x4005), ...keepA(out(1)),
  ], 2, /^245 167$/m),
  bankCase('call-home', [
    // The called routine is the second part of this code, at CODE_AT + $40.
    ...push(CODE_AT + 0x40), ...push((HOME << 8) | ALL_HOME), ...push(0), ...push(0), ...call(CALL_BANK),
    ...a(2), ...keepA(out(1)), ...bc(1), RET,
    ...new Array(0x40 - 25).fill(0),
    ...a(1), ...keepA(out(0)),
  ], 2, /^1 2$/m),
  bankCase('goto-home', [
    // GOTO_BANK does not come back to the caller: the target's RET goes where the stack says, here to USR's caller.
    ...push(CODE_AT + 0x40), ...push((HOME << 8) | ALL_HOME), ...call(GOTO_BANK),
    ...new Array(0x40 - 11).fill(RET),
    ...a(5), ...keepA(out(0)),
  ], 1, /^5$/m),
  bankCase('dock-call', [
    ...push(DOCK_ROUTINE), ...push((DOCK << 8) | ONLY_CHUNK_4), ...push(0), ...push(0), ...call(CALL_BANK),
    ...IN_A(0xF4), ...keepA(out(2)),
    0x06, DOCK, ...call(GET_STATUS), ...keepBC(out(3)),
  ], 5, /^16 77 0 0 255$/m, { cartridge: dockPage }),
  bankCase('dock-move', [
    ...xfer({ from: 0x8000, fromBank: DOCK, to: out(0), length: 8 }),
    0x06, DOCK, ...hl(0x8004), ...call(GET_WORD), ...keepHL(out(8)),
    DI, ...bc((DOCK << 8) | ONLY_CHUNK_4), ...call(BANK_ENABLE),
    ...loadA(0x8002), ...keepA(out(10)), ...hl(0x8000), ...call(GET_NUMBER), ...keepA(out(11)),
    ...bc((HOME << 8) | ALL_HOME), ...call(BANK_ENABLE), EI,
  ], 12, /^0 0 20 6 8 21 11 99 8 21 20 0$/m, { cartridge: dockPage }),
  // Source and destination in the same chunk of different banks: the ROM goes through a buffer on its stack.
  bankCase('dock-move-same-chunk', [
    ...xfer({ from: 0x8000, fromBank: DOCK, to: 0x8000, length: 8 }),
    ...hl(0x8000), ...de(out(0)), ...bc(8), 0xED, 0xB0,
  ], 8, /^0 0 20 6 8 21 11 99$/m, { cartridge: dockPage }),
  bankCase('dispatch-ram', [
    ...service(SVC.getStatus, [0x06, HOME]), ...keepBC(out(0)),
    ...service(SVC.getNumber, hl(0x4000)), ...keepA(out(2)),
    ...service(SVC.bankEnable, bc((HOME << 8) | ALL_HOME)),
    ...a(1), ...keepA(out(3)),
  ], 4, /^0 0 255 1$/m),
  bankCase('dispatch-screen', [
    ...service(SVC.cls), ...service(SVC.setAt, bc(0x1210)), ...service(SVC.sendTv, a(0x41)),
    ...service(SVC.clearLower), ...service(SVC.keyboard),
    ...a(1), ...keepA(out(0)),
  ], 1, /^1$/m),
  bankCase('dispatch-sound', [
    ...service(SVC.beeper, [...hl(0x0300), ...de(0x0060)]),
    ...a(1), ...keepA(out(0)),
  ], 1, /^1$/m),
  bankCase('dispatch-find-line', [
    ...service(SVC.findLine, hl(9000)), ...keepHL(out(0)), ...keepDE(out(2)),
  ], 4, /^86 104 86 104$/m),
  bankCase('dispatch-goto', [
    ...hl(CODE_AT + 0x40),
    ...push(GO | SVC.cls), ...call(DISPATCH),
    ...a(9), ...keepA(out(0)),
  ], 1, /^9$/m),
];
