// Assemble the stub and the extension bank (needs sjasmplus) and apply the stub to a copy of the HOME ROM held in
// memory. The ROM files are never changed, and a patched ROM is never written to disk. The two assembled pieces,
// which hold none of the stock ROM, are left in out/rom-ext/ (not in git) and overwritten by the next build.
"use strict";
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const OUT = fileURLToPath(new URL('../out/rom-ext/', import.meta.url));
export const WAYIN = 0x25E1, PATCHEND = 0x2601;
// SHA-256 of the stock bytes that may be replaced: any other ROM is refused.
const EXPECTED_STOCK = '506ca87a6e543f05ad96f91389292b84e874d7d49f4fa888267535e18d421326';
// The way out needs a RET in the stock ROM, in slot 1, well clear of the bank's other code.
const LEAVE_FROM = 0x3000, LEAVE_BYTES = 8, RET = 0xC9;
// What the bank relies on elsewhere in the stock ROM: the first bytes at each address it calls or returns to.
const RELIED_ON = {
  0x0018: [0x2A, 0x5D, 0x5C],            // get the current character
  0x1AB9: [0xCD],                        // end of statement (starts with a CALL)
  0x1BE5: [0xCD, 0x54, 0x28],            // read a numeric expression
  0x2567: [0xCF, 0x12],                  // "invalid I/O device"
  0x3160: [0xEF, 0x38, 0x7E, 0xA7],      // number to BC
};
// Places in the bank that the tests look at.
const LABELS = ['arrive', 'command', 'evaluated', 'converted', 'got', 'refuse', 'leave'];

export function build(stockHome) {
  for (const [at, bytes] of Object.entries(RELIED_ON)) {
    if (!bytes.every((v, i) => stockHome[Number(at) + i] === v)) throw new Error(`this HOME ROM is not the stock one: other bytes at $${Number(at).toString(16)}`);
  }
  const found = createHash('sha256').update(stockHome.subarray(WAYIN, PATCHEND)).digest('hex');
  if (found !== EXPECTED_STOCK) throw new Error('this HOME ROM is not the stock one the stub was made for');
  const leaveAt = stockHome.indexOf(RET, LEAVE_FROM);
  if (leaveAt < 0 || leaveAt >= 0x4000) throw new Error('no RET found for the way out');
  mkdirSync(OUT, { recursive: true });
  const assemble = (source, ...args) => execFileSync('sjasmplus', ['--nologo', '--msg=err', `--inc=${HERE}`, ...args, HERE + source], { cwd: OUT, stdio: 'inherit' });
  assemble('stub.asm');
  assemble('extension.asm', `-DLEAVEAT=${leaveAt}`, '--sym=extension.sym');
  const symbols = readFileSync(OUT + 'extension.sym', 'utf8');
  const labels = Object.fromEntries(LABELS.map((name) => {
    const found = new RegExp(`^${name}:\\s+EQU\\s+0x([0-9A-F]+)`, 'mi').exec(symbols);
    if (!found) throw new Error(`the bank has no label ${name}`);
    return [name, parseInt(found[1], 16)];
  }));
  const stub = Uint8Array.from(readFileSync(OUT + 'stub.bin')), extension = Uint8Array.from(readFileSync(OUT + 'extension.bin'));
  const home = Uint8Array.from(stockHome);
  home.set(stub, WAYIN);
  // The stub's last 8 bytes are the way back in from a ROM routine.
  return { home, extension, stub, labels, wayBack: WAYIN + stub.length - 8, leaveAt, leaveStart: leaveAt - LEAVE_BYTES };
}
