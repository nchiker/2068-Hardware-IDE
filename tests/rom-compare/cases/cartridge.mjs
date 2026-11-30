// Cartridges (Technical Manual 5.1): the start-up search, a BASIC application cartridge run by the ROM's
// cartridge support, a machine code one, a language cartridge, and a header not marked as a cartridge.
// The DOCK images are made here. A cartridge's BASIC lines cannot be typed in: they are written in the form the
// manual gives (5.1.2.1), and the witnesses show the reference ran them.
"use strict";

import { encodeText } from '../rig.mjs';
import { word, dock } from '../code.mjs';

const AROS_AT = 0x8000, AROS_PROGRAM = AROS_AT + 8;
const NOT_CHUNK_4 = 0xEF, NOT_CHUNK_0 = 0xFE;          // chunk specification: a 0 bit means "in use"
const BASIC = 1, MACHINE = 2, LROS = 1, AROS = 2;
const END = 0x80;

// header: language type, cartridge type, start address, chunks, autostart, bytes of RAM to reserve
const arosHeader = ({ language, autostart = 1, start = AROS_PROGRAM, reserve = 0 }) =>
  [language, AROS, ...word(start), NOT_CHUNK_4, autostart, ...word(reserve)];

// One program line. Whole numbers get the hidden five-byte form the ROM's editor would add.
function line(number, text) {
  const body = [];
  let quoted = false;
  const bytes = encodeText(text);
  for (let i = 0; i < bytes.length; i++) {
    body.push(bytes[i]);
    if (bytes[i] === 0x22) quoted = !quoted;
    const digit = (b) => b >= 0x30 && b <= 0x39, letter = (b) => /[A-Za-z]/.test(String.fromCharCode(b));
    if (quoted || !digit(bytes[i]) || digit(bytes[i + 1])) continue;
    let from = i;
    while (digit(bytes[from - 1])) from--;
    if (letter(bytes[from - 1])) continue;                              // part of a name
    body.push(0x0E, 0, 0, ...word(Number(String.fromCharCode(...bytes.slice(from, i + 1)))), 0);
  }
  body.push(0x0D);
  return [number >> 8, number & 0xFF, ...word(body.length), ...body];
}

const basicCartridge = (lines, options = {}) =>
  dock({ 4: [...arosHeader({ language: BASIC, ...options }), ...lines.flatMap(([n, text]) => line(n, text)), END] });

// Draws a message on lower screen row 22 with the font (which stays at $3D00), then waits with interrupts on.
function messageCode(at, message) {
  const text = [...message].map((ch) => ch.charCodeAt(0));
  const build = (textAt) => [
    0x21, ...word(textAt),          //        LD HL,text
    0x11, 0xC0, 0x50,               //        LD DE,$50C0
    0x7E, 0xB7, 0x28, 0x1A,         // next:  LD A,(HL) : OR A : JR Z,done
    0xE5, 0x6F, 0x26, 0x00,         //        PUSH HL : LD L,A : LD H,0
    0x29, 0x29, 0x29,               //        ADD HL,HL x3
    0x01, 0x00, 0x3C, 0x09,         //        LD BC,$3C00 : ADD HL,BC
    0xD5, 0x06, 0x08,               //        PUSH DE : LD B,8
    0x7E, 0x12, 0x23, 0x14, 0x10, 0xFA,   // row: LD A,(HL) : LD (DE),A : INC HL : INC D : DJNZ row
    0xD1, 0x13, 0xE1, 0x23, 0x18, 0xE2,   // POP DE : INC DE : POP HL : INC HL : JR next
    0xDB, 0xF4, 0x32, 0x00, 0x48,   // done:  IN A,($F4) : LD ($4800),A      (shows what is paged in)
    0xDB, 0xFF, 0x32, 0x01, 0x48,   //        IN A,($FF) : LD ($4801),A
    0xFB, 0x18, 0xFE,               //        EI : JR $
  ];
  const length = build(0).length;
  return [...build(at + length), ...text, 0];
}

const machineAros = dock({ 4: [...arosHeader({ language: MACHINE, reserve: 16 }), ...messageCode(AROS_PROGRAM, 'MACHINE AROS RAN')] });

const lrosPage = (() => {
  const page = new Array(0x100).fill(0);
  page.splice(1, 4, LROS, ...word(0x0040), NOT_CHUNK_0);
  page.splice(0x38, 3, 0xFB, 0xED, 0x4D);                                // EI : RETI
  const code = messageCode(0x0040, 'LROS RAN');
  page.splice(0x40, code.length, ...code);
  return page;
})();

// No case for an AROS header with an unknown language type (the manual says report S): the stock ROM did not
// reach a ready state with one in this simulator (docs/ROM_TESTS_DESIGN.md, section 8).
const PROGRAM = [
  [10, '{LET} t=0'],
  [20, '{FOR} i=1 {TO} 4: {READ} a: {LET} t=t+a: {NEXT} i'],
  [30, '{PRINT} "total ";t'],
  [40, '{GO SUB} 100: {GO SUB} 100'],
  [50, '{RESTORE} 210: {READ} a$,b: {PRINT} a$;" ";b'],
  [60, '{DIM} z(20): {LET} z(20)=t*3: {PRINT} z(20);" ";{SQR} 144'],
  [70, '{IF} t>1 {THEN} {GO TO} 90'],
  [80, '{PRINT} "not skipped"'],
  [90, '{PRINT} "done": {STOP}'],
  [100, '{PRINT} "sub": {RETURN}'],
  [200, '{DATA} 11,22,33,44'],
  [210, '{DATA} "again",77'],
];
const RAN = /^total 110$[\s\S]*^sub$\n^sub$\n^again 77$\n^330 12$\n^done$/m;
const check = { check: true };

export default [
  {
    id: 'cartridge-basic-autostart', covers: [], kinds: ['N'], cartridge: basicCartridge(PROGRAM),
    steps: [check], witness: { report: /^9 STOP statement, 90:2$/, screen: RAN },
  },
  {
    id: 'cartridge-basic-run', covers: ['RUN', 'GO TO'], kinds: ['N'], cartridge: basicCartridge(PROGRAM, { autostart: 0 }),
    steps: [check, { enter: '{RUN}' }, { enter: '{CLS} : {GO TO} 50' }],
    witness: { report: /^9 STOP statement, 90:2$/, screen: /^again 77\n330 12\ndone\n/ },
  },
  {
    id: 'cartridge-basic-error', covers: [], kinds: ['E'],
    cartridge: basicCartridge([[10, '{PRINT} "first"'], [20, '{PRINT} 1/0']]),
    steps: [check, { enter: '{PRINT} 2+2' }],
    witness: { report: /^0 OK, 0:1$/, screen: /^4$/m },
  },
  {
    id: 'cartridge-basic-no-line', covers: [], kinds: ['B'],
    cartridge: basicCartridge([[10, '{GO TO} 500'], [20, '{PRINT} "no"'], [600, '{PRINT} "after the gap"']]),
    steps: [check], witness: { screen: /^after the gap$/m },
  },
  {
    id: 'cartridge-basic-long-lines', covers: [], kinds: ['B'],
    cartridge: basicCartridge([
      [10, `{PRINT} "${'a'.repeat(300)}"`],
      [20, `{PRINT} "${'b'.repeat(40)}"`],
      [30, `{READ} a$: {PRINT} {LEN} a$`],
      [40, `{DATA} "${'d'.repeat(250)}"`],
    ]),
    steps: [check], witness: { report: /^0 OK, 40:1$/, screen: /^250$/m },
  },
  {
    id: 'cartridge-basic-input', covers: [], kinds: ['N'],
    cartridge: basicCartridge([[10, '{INPUT} n$'], [20, '{PRINT} "hello ";n$']]),
    steps: [check, { enter: 'you' }], witness: { screen: /^hello you$/m },
  },
  {
    id: 'cartridge-machine', covers: [], kinds: ['N'], cartridge: machineAros,
    steps: [check], witness: { screen: /^MACHINE AROS RAN$/m },
  },
  {
    id: 'cartridge-lros', covers: [], kinds: ['N'], cartridge: dock({ 0: lrosPage }),
    steps: [check], witness: { screen: /^LROS RAN$/m },
  },
  {
    id: 'cartridge-not-one', covers: ['PRINT', 'PEEK'], kinds: ['B'],
    cartridge: dock({ 4: [BASIC, 7, ...word(AROS_PROGRAM), NOT_CHUNK_4, 1, 0, 0] }),   // not marked as an AROS
    steps: [check, { enter: '{PRINT} {PEEK} 23750;" ";2+2' }], witness: { report: /^0 OK, 0:1$/, screen: /^\d+ 4$/m },
  },
];
