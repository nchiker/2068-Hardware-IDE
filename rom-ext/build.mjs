// Assemble the stub and the extension bank (needs sjasmplus) and apply the stub to a copy of the HOME ROM held in
// memory.   node rom-ext/build.mjs   also saves the two pieces the lab uses, as roms/extension*.bin.
// The ROM files are never changed, and a patched ROM is never written to disk. The two assembled pieces,
// which hold none of the stock ROM, are left in out/rom-ext/ (not in git) and overwritten by the next build.
"use strict";
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const OUT = fileURLToPath(new URL('../out/rom-ext/', import.meta.url));
export const PATCHFROM = 0x25DB, WAYIN = 0x25E1, PATCHEND = 0x2601;
// SHA-256 of the stock bytes that may be replaced: any other ROM is refused.
const EXPECTED_STOCK = '7f6371658e2a376e0a87b5667d9e083702f933f025ec845cbe839278c9313bb0';
// The way out needs a RET in the stock ROM, in slot 1, well clear of the bank's other code.
const LEAVE_FROM = 0x3000, LEAVE_BYTES = 8, RET = 0xC9;
// What the bank relies on elsewhere in the stock ROM: the first bytes at each address it calls or returns to.
const RELIED_ON = {
  0x0018: [0x2A, 0x5D, 0x5C],            // get the current character
  0x0020: [0xCD, 0x74, 0x00],            // get the next character
  0x1AB9: [0xCD],                        // end of statement (starts with a CALL)
  0x11DF: [0xCF, 0x07],                  // "End of file"
  0x1B44: [0xCD],                        // entering a line: the statement must end here
  0x2854: [0xDF],                        // read an expression: gets the current character itself
  0x1BE5: [0xCD, 0x54, 0x28],            // read a numeric expression
  0x2567: [0xCF, 0x12],                  // "invalid I/O device"
  0x3160: [0xEF, 0x38, 0x7E, 0xA7],      // number to BC
};
// Places in the bank that the tests look at.
const LABELS = ['arrive', 'command', 'evaluated', 'converted', 'got', 'refuse', 'leave'];
const COMMAND_LABELS = ['copy', 'copied', 'setmode', 'setcolour', 'erase', 'fill', 'filled'];      // not in the probe bank

// probe: the bank for the tests of the way in, the ROM calls and the way out (it reads a number and does nothing).
export function build(stockHome, { probe = false } = {}) {
  for (const [at, bytes] of Object.entries(RELIED_ON)) {
    if (!bytes.every((v, i) => stockHome[Number(at) + i] === v)) throw new Error(`this HOME ROM is not the stock one: other bytes at $${Number(at).toString(16)}`);
  }
  const found = createHash('sha256').update(stockHome.subarray(PATCHFROM, PATCHEND)).digest('hex');
  if (found !== EXPECTED_STOCK) throw new Error('this HOME ROM is not the stock one the stub was made for');
  const leaveAt = stockHome.indexOf(RET, LEAVE_FROM);
  if (leaveAt < 0 || leaveAt >= 0x4000) throw new Error('no RET found for the way out');
  mkdirSync(OUT, { recursive: true });
  const assemble = (source, ...args) => execFileSync('sjasmplus', ['--nologo', '--msg=err', `--inc=${HERE}`, ...args, HERE + source], { cwd: OUT, stdio: 'inherit' });
  assemble('stub.asm', '--sym=stub.sym');
  assemble('extension.asm', `-DLEAVEAT=${leaveAt}`, ...(probe ? ['-DPROBE'] : []), '--sym=extension.sym');
  const symbols = readFileSync(OUT + 'extension.sym', 'utf8');
  const symbol = (table, name) => {
    const found = new RegExp(`^${name}:\\s+EQU\\s+0x([0-9A-F]+)`, 'mi').exec(table);
    if (!found) throw new Error(`there is no label ${name}`);
    return parseInt(found[1], 16);
  };
  const labels = Object.fromEntries([...LABELS, ...(probe ? [] : COMMAND_LABELS)].map((name) => [name, symbol(symbols, name)]));
  const stubEnd = symbol(readFileSync(OUT + 'stub.sym', 'utf8'), 'stubend');
  const stub = Uint8Array.from(readFileSync(OUT + 'stub.bin')), extension = Uint8Array.from(readFileSync(OUT + 'extension.bin'));
  const home = Uint8Array.from(stockHome);
  home.set(stub, PATCHFROM);
  // The stub's last 8 bytes are the way back in from a ROM routine. The line check follows them.
  return { home, extension, stub, stubEnd, labels, wayBack: stubEnd - 8, leaveAt, leaveStart: leaveAt - LEAVE_BYTES };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const roms = fileURLToPath(new URL('../roms/', import.meta.url));
  const { stub, extension } = build(Uint8Array.from(readFileSync(roms + 'ts2068-0.rom')));
  writeFileSync(roms + 'extension-stub.bin', stub);
  writeFileSync(roms + 'extension.bin', extension);
  console.log(`roms/extension-stub.bin (${stub.length} bytes) and roms/extension.bin (${extension.length} bytes)`);
}
