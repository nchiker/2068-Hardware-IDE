// Assemble the "*" command banks (rom-ext/commands/; needs sjasmplus). The stock ROM is read, never changed.
//   node rom-ext/commands-build.mjs      saves roms/commands.bin
"use strict";
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { EXROM_TAPE, EXROM_ARM } from '../core/command-hw.js';

const HERE = fileURLToPath(new URL('commands/', import.meta.url));
const NAMES = fileURLToPath(new URL('.', import.meta.url));
const DEMOS = fileURLToPath(new URL('../demos/', import.meta.url));      // storage.inc: the storage part's registers, shared with the demo
const OUT_ROOT = fileURLToPath(new URL('../out/rom-ext/', import.meta.url));
const BANK = 0x2000, HOME_BYTES = 0x4000;
// The way out of the gate uses two places in HOME, chosen on purpose: any HOME ROM the banks run with must have
// them. A "RET" in slot 1, and a "POP AF : RET" in slot 0.
export const LEAVE_AT = 0x3045, POP_AF_RET = 0x0A00;
export const SOURCES = [HERE + 'bank-f0.asm', HERE + 'bank-f1.asm', HERE + 'bank-f2.asm', HERE + 'bank-f3.asm', HERE + 'bank-f4.asm'];
// The first bytes at each stock address the command banks and the hardware rely on.
const RELIED_ON = {
  0x08A6: [0xCD, 0xEA, 0x08],                        // the CLS statement
  0x0008: [0x2A, 0x5D, 0x5C, 0x22, 0x5F, 0x5C],      // the two instructions the gate repeats
  0x000E: [0x18, 0x43],                              // and where stock goes after them
  0x0053: [0xE1, 0x6E, 0xFD, 0x75, 0x00],            // the error handler, where the gate passes an error on
  [POP_AF_RET]: [0xF1, 0xC9],                        // the way out
  [LEAVE_AT]: [0xC9],
  0x0018: [0x2A, 0x5D, 0x5C, 0x7E],                  // this character, past spaces: the hardware takes the read at $001B
  0x0078: [0x22, 0x5D, 0x5C, 0x7E],                  // TC_HL under NEXTCH: and the one at $007B
  0x0020: [0xCD, 0x74, 0x00],                        // next character
  0x0D31: [0x47, 0x3E, 0x07],                        // start-up: the hardware turns new parts off here
  0x11DF: [0xCF, 0x07],                              // "End of file"
  0x1A71: [0xD6, 0xCE, 0xDA, 0xED, 0x1B, 0x4F],      // the hardware watches $1A73 and $1A76
  0x1AB9: [0xCD, 0x09, 0x20],
  0x1ABE: [0xCF, 0x14],                              // "BREAK into program"
  0x1B4A: [0xDF, 0xFE, 0x0D],
  0x0A82: [0x2A, 0x3D, 0x5C, 0xE5, 0x21, 0xE5, 0x0B, 0xE5],   // the line editor puts $0BE5 on the error stack: our channels know INPUT by it
  0x0BE5: [0xFD, 0xCB, 0x30, 0x66],
  0x1BE5: [0xCD, 0x54, 0x28],
  0x1BED: [0xCF, 0x0B],
  0x2AAB: [0xD6, 0xAF, 0xDA, 0xED, 0x1B],            // the evaluator's unknown character: the hardware watches $2AAD and $2AB0
  0x2AD0: [0xDF, 0xFE, 0x28, 0x20, 0x0C],            // OPTEST: where a function goes back to
  0x134E: [0x2A, 0x61, 0x5C],                        // X_CALC
  0x1946: [0xD0, 0xC0, 0xC4, 0xC8],                  // the keyword table's offsets for CAT, FORMAT, MOVE, ERASE: the hardware notes a read of each
  0x1A45: [0xCD, 0x4E, 0x13],                        // the start of a statement: the hardware forgets the note
  0x11E1: [0xD9, 0xE5],                              // INCH: EXX, PUSH HL
  0x25C8: [0x06, 0xCF],                              // CAT's routine (class 5): LD B,$CF
  0x25D4: [0x06, 0xD2],                              // ERASE's routine (class 5): LD B,$D2
  0x146C: [0x28, 0x04, 0xCF, 0x12, 0xCF, 0x0E],      // OPCHAN: JR Z (a one-letter name), then RST 8 "J" (the OPEN door, $146E) and RST 8 "F"
  0x146E: [0xCF, 0x12],                              // the OPEN door: RST 8 "J Invalid I/O device"
  0x25D6: [0xCD],                                    // after them: CALL INTPTQ (a class 5 word we hand back goes on here with B = its token)
  0x3D00: [0, 0, 0, 0, 0, 0, 0, 0],                  // door 2: the shape of the space character
  0x1F29: [0xCF, 0x0A],
  0x2567: [0xCF, 0x12],
  0x3193: [0xCD, 0x60, 0x31],
  0x3160: [0xEF, 0x38, 0x7E],                        // FP2BC (step D3: *box and *copy in modes 3-6)
  0x23EE: [0xCF, 0x13],                              // "K Invalid colour" (window colours)
  0x30E6: [0x4F, 0x06, 0x00],                        // STKA (*cls's part when it is left out)
  // Step C3 (*save/*load "name" screen): a string expression, a message, and raising a report.
  0x2854: [0xDF, 0x06, 0x00, 0xC5],                  // EXPRN
  0x1230: [0x87, 0xC6, 0x16, 0x6F],                  // SELECT
  0x0010: [0xC3, 0xED, 0x11],                        // RST $10: print A
  0x0055: [0xFD, 0x75, 0x00],                        // the error handler from LD (IY+ERRNR),L: report L
  // Channels: bank 0's open and close, and the close door ($13CD, LD HL,CSTRTA) the hardware watches.
  0x12BB: [0xE5, 0xCD, 0xBB, 0x1F],                  // INSERT
  0x1720: [0xE5, 0x7E, 0xFE, 0x40, 0x38, 0x17, 0xCB, 0x6F, 0x28, 0x14, 0x87, 0xFA, 0x2F, 0x17, 0x3F, 0x01, 0x05, 0x00, 0x30, 0x02, 0x0E, 0x12, 0x17,
    0x23, 0x7E, 0x30, 0xFB, 0x18, 0x06, 0x23, 0x23, 0x4E, 0x23, 0x46, 0x23, 0x09, 0xD1, 0xA7, 0xED, 0x52, 0x44, 0x4D, 0x19, 0xEB, 0xC9],   // RECLEN, all of it to $174C: *store and *fetch call it directly
  0x1750: [0xC5, 0x78, 0x2F, 0x47],                  // DELREC
  0x140D: [0xE1, 0xC9],                              // CLOSTR
  0x1407: [0x4B, 0x05, 0x53, 0x03, 0x50, 0x01],      // CSTRTA: K, S, P
  0x13CD: [0x21, 0x07, 0x14],                        // the close door: LD HL,CSTRTA
  0x13D0: [0xCD, 0x6B, 0x13],                        // CLOSEGOON: CALL SEARCH
};

// The first bytes at each Extension ROM address the tape door relies on (step E3; the hardware checks the same ones, core/command-hw.js).
export const RELIED_ON_EXROM = {
  ...EXROM_TAPE, ...EXROM_ARM,                                     // W_TAPE $0068: LD HL,W_BORD : PUSH HL; R_TAPE $00FC: INC D : EX AF,AF' : DEC D : DI
  0x00E5: [0xF5, 0x3A, 0x48, 0x5C],                  // W_BORD: where a handled call returns to (border, interrupts on, BREAK)
  0x0077: [0x13, 0xDD, 0x2B],                        // W_TAPE after its first instructions: INC DE : DEC IX
  0x00FF: [0xF3, 0x3E, 0x0F],                        // R_TAPE after its first instructions: DI : LD A,$0F
};
export function checkExrom(ex) {
  for (const [at, bytes] of Object.entries(RELIED_ON_EXROM)) {
    if (!bytes.every((v, i) => ex[Number(at) + i] === v)) throw new Error(`this Extension ROM will not do: other bytes at $${Number(at).toString(16)}`);
  }
}

// The space above the gate (step E0, decision 14): a bank's code may run from the gate's end to $3C88 (the owner's limit; stock's own tape messages
// are at $3C89-$3CDB). From $3D00 up, stock reads the letter shapes: banks that print themselves keep a copy there (F0 from $3D10 after its
// door bytes, F2 from $3D00); in the others the bytes are $FF. A byte test cannot tell code from filler, so this checks what must be
// filler or font; the banks' own ASSERTs check that code ends at the limit and does not overlap the gate. Out: free bytes above the gate.
export const UPPER_START = LEAVE_AT + 1, UPPER_LIMIT = 0x3C88, FONT_AT = 0x3D00;
export function checkUpper(banks, symbols, stockHome, fontBanks) {
  const free = [];
  banks.forEach((bank, n) => {
    const at = (a) => a - BANK, filler = (from, to) => bank.subarray(at(from), at(to + 1)).every((v) => v === 0xFF);
    if (!filler(UPPER_LIMIT + 1, FONT_AT - 1)) throw new Error(`bank ${n}: code or data between $${(UPPER_LIMIT + 1).toString(16)} and $3CFF`);
    const font = fontBanks[n];                                 // where the font copy starts in this bank, or undefined
    if (font === undefined) { if (!filler(FONT_AT, 0x3FFF)) throw new Error(`bank ${n}: bytes in $3D00-$3FFF, where only a font copy belongs`); }
    else if (!Buffer.from(bank.subarray(at(font), at(0x4000))).equals(Buffer.from(stockHome.subarray(font, 0x4000)))) throw new Error(`bank ${n}: the font copy from $${font.toString(16)} is not stock's`);
    let top = UPPER_LIMIT;
    while (top >= UPPER_START && bank[at(top)] === 0xFF) top--;
    free.push(UPPER_LIMIT - Math.max(top, UPPER_START - 1));
  });
  return free;
}

// Does this HOME ROM hold what the banks and the hardware rely on? For the stock ROM, and for every other HOME
// the banks are to run with. Throws, saying where, if not.
export function checkHome(home) {
  for (const [at, bytes] of Object.entries(RELIED_ON)) {
    if (!bytes.every((v, i) => home[Number(at) + i] === v)) throw new Error(`this HOME ROM will not do: other bytes at $${Number(at).toString(16)}`);
  }
  // Every stock address a bank can name must be checked above.
  for (const [, name, hex] of readFileSync(NAMES + 'names-stock.inc', 'utf8').matchAll(/^(\w+)\s+equ\s+\$([0-9A-F]+)/gmi)) {
    const at = parseInt(hex, 16);
    if (at < HOME_BYTES && !RELIED_ON[at]) throw new Error(`${name} ($${hex}) in names-stock.inc is not checked`);
  }
}

// sources: one .asm file for each bank, from 0 up. -> { rom, banks, leaveAt, popAfRet, symbols: [per bank] }
export function buildCommands(stockHome, sources = SOURCES, stockEx = null) {
  checkHome(stockHome);
  if (stockEx) checkExrom(stockEx);
  const leaveAt = LEAVE_AT, popAfRet = POP_AF_RET;
  // A folder of its own for each call: tests that run at the same time must not overwrite each other's .bin and .sym files.
  mkdirSync(OUT_ROOT, { recursive: true });
  const OUT = mkdtempSync(OUT_ROOT) + '/';
  const banks = [], symbols = [];
  try {
  // Bank F2 first: bank F1 hands modes 1 and 2 over to its window commands (step D4), and needs their addresses.
  const f2n = sources.findIndex((s) => /bank-f2\.asm$/.test(s));
  if (f2n < 0) throw new Error('no bank-f2.asm among the sources');
  const order = sources.map((_, n) => n).sort((a, b) => (b === f2n) - (a === f2n) || a - b);
  const F2_ENTRIES = { cls: 'F2_CLS', scroll: 'F2_SCROLL', pan: 'F2_PAN', needwin: 'F2_NEEDWIN', streamrec: 'F2_STREAMREC', driver: 'F2_DRIVER' };
  for (const n of order) {
    const source = sources[n];
    const name = source.split('/').at(-1).replace(/\.asm$/, '');
    const f2 = symbols[f2n] ? Object.entries(F2_ENTRIES).map(([label, def]) => {
      if (symbols[f2n][label] === undefined) throw new Error(`bank-f2.asm has no label "${label}" (for -D${def})`);
      return `-D${def}=${symbols[f2n][label]}`;
    }) : [];
    execFileSync('sjasmplus', ['--nologo', '--msg=err', `--inc=${HERE}`, `--inc=${NAMES}`, `--inc=${DEMOS}`, `-DLEAVEAT=${leaveAt}`, `-DPOPAFRET=${popAfRet}`,
      `-DBANK=${n}`, ...(n === f2n ? [] : f2), `--sym=${name}.sym`, source], { cwd: OUT, stdio: 'inherit' });
    banks[n] = Uint8Array.from(readFileSync(`${OUT}${name}.bin`));
    const table = {};
    for (const [, label, value] of readFileSync(`${OUT}${name}.sym`, 'utf8').matchAll(/^([\w.]+):\s+EQU\s+0x([0-9A-F]+)/gmi)) table[label] = parseInt(value, 16);
    symbols[n] = table;
  }
  const { GATE: gate, gateend } = symbols[0];
  const gateBytes = (b) => Buffer.from(b.subarray(gate - BANK, gateend - BANK));
  for (const [n, bank] of banks.entries()) {
    if (symbols[n].gateend !== leaveAt || !gateBytes(bank).equals(gateBytes(banks[0]))) throw new Error(`bank ${n}: its gate is not the same as bank 0's`);
  }
  // F0 and F2 keep a font copy; the other banks, and a test's extra one, follow the same rule without it.
  const fontBanks = { 0: 0x3D10, [f2n]: 0x3D00 };
  const freeAbove = checkUpper(banks, symbols, stockHome, fontBanks);
  const rom = new Uint8Array(banks.length * BANK);
  banks.forEach((b, n) => rom.set(b, n * BANK));
  return { rom, banks, leaveAt, popAfRet, gate, symbols, freeAbove };
  } finally { rmSync(OUT, { recursive: true, force: true }); }   // also when a bank does not assemble or a check throws
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { rom, banks, symbols, freeAbove } = buildCommands(Uint8Array.from(readFileSync(new URL('../roms/ts2068-0.rom', import.meta.url))), SOURCES,
    Uint8Array.from(readFileSync(new URL('../roms/ts2068-1.rom', import.meta.url))));
  writeFileSync(new URL('../roms/commands.bin', import.meta.url), rom);
  console.log(`roms/commands.bin: ${banks.length} banks, ${rom.length} bytes`);
  console.log('free bytes above the gate ($3046-$3C88): ' + freeAbove.map((v, n) => `F${n} ${v}`).join(', '));
  console.log('free bytes before the gate: ' + symbols.map((t, n) => `F${n} ${t.GATE - t.codeend}`).join(', '));
}
