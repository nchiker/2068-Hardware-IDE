// Assemble the "*" command banks (rom-ext/commands/; needs sjasmplus). The stock ROM is read, never changed.
//   node rom-ext/commands-build.mjs      saves roms/commands.bin
"use strict";
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('commands/', import.meta.url));
const NAMES = fileURLToPath(new URL('.', import.meta.url));
const OUT = fileURLToPath(new URL('../out/rom-ext/', import.meta.url));
const RET = 0xC9, POP_AF = 0xF1, LEAVE_FROM = 0x3000, BANK = 0x2000, FIRST_BANK = 0xF0;
export const SOURCES = [HERE + 'bank-f0.asm', HERE + 'bank-f1.asm'];
// The first bytes at each stock address the command banks and the hardware rely on.
const RELIED_ON = {
  0x08A6: [0xCD, 0xEA, 0x08],                        // the CLS statement
  0x0008: [0x2A, 0x5D, 0x5C, 0x22, 0x5F, 0x5C],      // the two instructions the gate repeats
  0x0018: [0x2A, 0x5D, 0x5C],                        // this character, past spaces
  0x0020: [0xCD, 0x74, 0x00],                        // next character
  0x0D31: [0x47, 0x3E, 0x07],                        // start-up: the hardware turns new parts off here
  0x11DF: [0xCF, 0x07],                              // "End of file"
  0x1A71: [0xD6, 0xCE, 0xDA, 0xED, 0x1B, 0x4F],      // the hardware watches $1A73 and $1A76
  0x1AB9: [0xCD, 0x09, 0x20],
  0x1ABE: [0xCF, 0x14],                              // "BREAK into program"
  0x1B4A: [0xDF, 0xFE, 0x0D],
  0x1BE5: [0xCD, 0x54, 0x28],
  0x1BED: [0xCF, 0x0B],
  0x3D00: [0, 0, 0, 0, 0, 0, 0, 0],                  // door 2: the shape of the space character
  0x1F29: [0xCF, 0x0A],
  0x2567: [0xCF, 0x12],
  0x3193: [0xCD, 0x60, 0x31],
};

// sources: one .asm file for each bank, from $F0 up. -> { rom, banks, leaveAt, popAfRet, symbols: [per bank] }
export function buildCommands(stockHome, sources = SOURCES) {
  for (const [at, bytes] of Object.entries(RELIED_ON)) {
    if (!bytes.every((v, i) => stockHome[Number(at) + i] === v)) throw new Error(`this HOME ROM is not the stock one: other bytes at $${Number(at).toString(16)}`);
  }
  const leaveAt = stockHome.indexOf(RET, LEAVE_FROM);
  if (leaveAt < 0 || leaveAt >= 0x4000) throw new Error('no RET found for the way out');
  const popAfRet = stockHome.findIndex((v, i) => v === POP_AF && stockHome[i + 1] === RET);
  if (popAfRet < 0) throw new Error('no "POP AF : RET" found for the way out');
  mkdirSync(OUT, { recursive: true });
  const banks = [], symbols = [];
  for (const [n, source] of sources.entries()) {
    const name = source.split('/').at(-1).replace(/\.asm$/, '');
    execFileSync('sjasmplus', ['--nologo', '--msg=err', `--inc=${HERE}`, `--inc=${NAMES}`, `-DLEAVEAT=${leaveAt}`, `-DPOPAFRET=${popAfRet}`,
      `-DBANK=${FIRST_BANK + n}`, `--sym=${name}.sym`, source], { cwd: OUT, stdio: 'inherit' });
    banks.push(Uint8Array.from(readFileSync(`${OUT}${name}.bin`)));
    const table = {};
    for (const [, label, value] of readFileSync(`${OUT}${name}.sym`, 'utf8').matchAll(/^([\w.]+):\s+EQU\s+0x([0-9A-F]+)/gmi)) table[label] = parseInt(value, 16);
    symbols.push(table);
  }
  const { GATE: gate, gateend } = symbols[0];
  const gateBytes = (b) => Buffer.from(b.subarray(gate - BANK, gateend - BANK));
  for (const [n, bank] of banks.entries()) {
    if (symbols[n].gateend !== leaveAt || !gateBytes(bank).equals(gateBytes(banks[0]))) throw new Error(`bank ${n}: its gate is not the same as bank 0's`);
  }
  const rom = new Uint8Array(banks.length * BANK);
  banks.forEach((b, n) => rom.set(b, n * BANK));
  return { rom, banks, leaveAt, popAfRet, gate, symbols };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { rom, banks } = buildCommands(Uint8Array.from(readFileSync(new URL('../roms/ts2068-0.rom', import.meta.url))));
  writeFileSync(new URL('../roms/commands.bin', import.meta.url), rom);
  console.log(`roms/commands.bin: ${banks.length} banks, ${rom.length} bytes`);
}
