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

export function build(stockHome) {
  const found = createHash('sha256').update(stockHome.subarray(WAYIN, PATCHEND)).digest('hex');
  if (found !== EXPECTED_STOCK) throw new Error('this HOME ROM is not the stock one the stub was made for');
  const leaveAt = stockHome.indexOf(RET, LEAVE_FROM);
  if (leaveAt < 0 || leaveAt >= 0x4000) throw new Error('no RET found for the way out');
  mkdirSync(OUT, { recursive: true });
  const assemble = (source, ...args) => execFileSync('sjasmplus', ['--nologo', '--msg=err', `--inc=${HERE}`, ...args, HERE + source], { cwd: OUT, stdio: 'inherit' });
  assemble('stub.asm');
  assemble('extension.asm', `-DLEAVEAT=${leaveAt}`);
  const stub = Uint8Array.from(readFileSync(OUT + 'stub.bin')), extension = Uint8Array.from(readFileSync(OUT + 'extension.bin'));
  const home = Uint8Array.from(stockHome);
  home.set(stub, WAYIN);
  return { home, extension, stub, leaveAt, leaveStart: leaveAt - LEAVE_BYTES };
}
