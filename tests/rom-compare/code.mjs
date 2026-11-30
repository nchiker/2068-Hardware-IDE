// Helpers for cases that run their own machine code or a cartridge. Not a case file.
// The code is written here as bytes, so the suite still needs no assembler. Only RAM and font addresses that
// are the same in every candidate may appear in it: a candidate may have moved its ROM code (docs/ROM_MOVABLE.md).
"use strict";

export const word = (n) => [n & 0xFF, (n >> 8) & 0xFF];

// The user code area: CLEAR below it, POKE it from DATA, call it with USR.
export const CODE_AT = 0xE000, DATA_AT = 0xE100;

// Steps that put `bytes` at CODE_AT. DATA is kept in lines from 9000 so a case's own program can sit below.
export function loadSteps(bytes) {
  if (bytes.length > DATA_AT - CODE_AT) throw new Error(`user code is ${bytes.length} bytes, too long`);
  const lines = [];
  for (let i = 0; i < bytes.length; i += 40) lines.push({ enter: `${9000 + lines.length} {DATA} ${bytes.slice(i, i + 40).join(',')}` });
  return [
    { enter: `{CLEAR} ${CODE_AT - 1}` },
    ...lines,
    { enter: `{RESTORE} 9000: {FOR} i=0 {TO} ${bytes.length - 1}: {READ} a: {POKE} ${CODE_AT}+i,a: {NEXT} i` },
  ];
}

// A .dck image with pages in the DOCK. pages: { chunk: bytes (up to 8K, padded with $FF) }.
export function dock(pages) {
  const kinds = new Array(8).fill(0), data = [];
  for (const chunk of Object.keys(pages).map(Number).sort((a, b) => a - b)) {
    kinds[chunk] = 2;
    const page = new Uint8Array(0x2000).fill(0xFF);
    page.set(pages[chunk]);
    data.push(...page);
  }
  return Uint8Array.from([0, ...kinds, ...data]);
}

// The manual's interface routine to CHG_V (figure 3.2.2-2), assembled for address `at`. It takes the mode from
// MODE_AT. CHG_V is found in the service table, which stays put: entry 8, at $1FEE, holds CHG_V+$15.
export const MODE_AT = 0xE0F0;
const SAVED_HS = 0xE0F1, VIDMOD = 0x5CC2, CHG_V_ENTRY = 0x1FEE, ENTRY_PAST = 0x15;
export function videoRoutine(at) {
  const CALL_AT = 0x35;                                   // where the JP (HL) below sits
  const bytes = [
  0xF3,                                   // DI
  0xDB, 0xFF, 0xCB, 0xFF, 0xD3, 0xFF,     // IN A,($FF) : SET 7,A : OUT ($FF),A     EXROM, not DOCK
  0xDB, 0xF4, 0x32, ...word(SAVED_HS),    // IN A,($F4) : LD (saved),A
  0x3E, 0x01, 0xD3, 0xF4,                 // LD A,1 : OUT ($F4),A                   chunk 0
  0x2A, ...word(CHG_V_ENTRY),             // LD HL,($1FEE)
  0x11, ...word(0x10000 - ENTRY_PAST),    // LD DE,-$15
  0x19,                                   // ADD HL,DE
  0x3A, ...word(MODE_AT),                 // LD A,(mode)
  0xCD, ...word(at + CALL_AT),       // CALL (HL)
  0xF3,                                   // DI
  0x3A, ...word(SAVED_HS), 0xD3, 0xF4,    // LD A,(saved) : OUT ($F4),A
  0xDB, 0xFF, 0xCB, 0xBF, 0xD3, 0xFF,     // IN A,($FF) : RES 7,A : OUT ($FF),A
  0x3A, ...word(MODE_AT), 0xFE, 0x80,     // LD A,(mode) : CP $80
  0x20, 0x03, 0x32, ...word(VIDMOD),      // JR NZ,+3 : LD (VIDMOD),A             the manual's fix for mode $80
  0xFB, 0xC9,                             // EI : RET
  0xE9,                                   // JP (HL)
  ];
  if (bytes[CALL_AT] !== 0xE9 || bytes.length !== CALL_AT + 1) throw new Error('code.mjs: the call address is wrong');
  return bytes;
}
