// Assemble the bank for "*fill n" (rom-ext/star.asm; needs sjasmplus). The stock ROM is read, never changed.
//   node rom-ext/star-build.mjs      saves roms/star.bin
"use strict";
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const OUT = fileURLToPath(new URL('../out/rom-ext/', import.meta.url));
const RET = 0xC9, POP_AF = 0xF1, LEAVE_FROM = 0x3000, LEAVE_BYTES = 14;
// The first bytes at each stock address the bank relies on (names-stock.inc).
const RELIED_ON = {
  0x0008: [0x2A, 0x5D, 0x5C, 0x22, 0x5F, 0x5C],      // the two instructions the bank repeats
  0x0018: [0x2A, 0x5D, 0x5C],                        // this character, past spaces
  0x0020: [0xCD, 0x74, 0x00],                        // next character
  0x1A71: [0xD6, 0xCE, 0xDA, 0xED, 0x1B, 0x4F],      // the hardware watches $1A73 and $1A76 (core/star-hook.js)
  0x1AB9: [0xCD, 0x09, 0x20],
  0x1B4A: [0xDF, 0xFE, 0x0D],
  0x1BE5: [0xCD, 0x54, 0x28],
  0x1BED: [0xCF, 0x0B],
  0x1F29: [0xCF, 0x0A],
  0x3193: [0xCD, 0x60, 0x31],
};

export function buildStar(stockHome) {
  for (const [at, bytes] of Object.entries(RELIED_ON)) {
    if (!bytes.every((v, i) => stockHome[Number(at) + i] === v)) throw new Error(`this HOME ROM is not the stock one: other bytes at $${Number(at).toString(16)}`);
  }
  if (stockHome[1] === 0xCF) throw new Error('a stock RST 8 at $0001 would look like a routine returning');
  const leaveAt = stockHome.indexOf(RET, LEAVE_FROM);
  if (leaveAt < 0 || leaveAt >= 0x4000) throw new Error('no RET found for the way out');
  const popAfRet = stockHome.findIndex((v, i) => v === POP_AF && stockHome[i + 1] === RET);
  if (popAfRet < 0) throw new Error('no "POP AF : RET" found for the way out');
  mkdirSync(OUT, { recursive: true });
  execFileSync('sjasmplus', ['--nologo', '--msg=err', `--inc=${HERE}`, `-DLEAVEAT=${leaveAt}`, `-DPOPAFRET=${popAfRet}`, '--sym=star.sym', HERE + 'star.asm'], { cwd: OUT, stdio: 'inherit' });
  return { bank: Uint8Array.from(readFileSync(OUT + 'star.bin')), leaveAt, popAfRet, leaveStart: leaveAt - LEAVE_BYTES };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { bank } = buildStar(Uint8Array.from(readFileSync(new URL('../roms/ts2068-0.rom', import.meta.url))));
  writeFileSync(new URL('../roms/star.bin', import.meta.url), bank);
  console.log('roms/star.bin');
}
