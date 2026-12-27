// Builds the owner's board check programs into out/owner-check/: CHECK.TAP (fpga/store/check.bas with the SC3 probe as a CODE block, for Classic + * commands:
// LOAD "c:check") and CHECKLN.BAS (fpga/store/check-ln.bas, plain text for LeapNext: LOAD "c:checkln"), which go to the card's FILES
// folder, and SPEED.TXT. What the owner types: docs/OWNER_CHECK.md.
//   node fpga/store/owner-check-build.mjs      (needs sjasmplus)
"use strict";
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readBas, basicTape } from '../../demos/basic-tape.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const ROOT = fileURLToPath(new URL('../..', import.meta.url));
export const CODE_AT = 53248;                      // check.bas: USR 53248, above CLEAR 52999
export function build(out = ROOT + 'out/owner-check') {
  const work = mkdtempSync(join(tmpdir(), 'owner-check-'));
  let code;
  try {
    execFileSync('sjasmplus', ['--nologo', '--msg=war', '--inc=' + ROOT + 'demos', '--inc=' + ROOT + 'probes', HERE + 'check-sc3.asm'], { cwd: work, stdio: 'inherit' });
    code = readFileSync(join(work, 'check-sc3.bin'));
  } finally { rmSync(work, { recursive: true, force: true }); }
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'CHECK.TAP'), basicTape('check', readBas(HERE + 'check.bas'), code, CODE_AT));
  writeFileSync(join(out, 'CHECKLN.BAS'), readFileSync(HERE + 'check-ln.bas'));
  writeFileSync(join(out, 'SPEED.TXT'), '8');          // for ROMS/CLASSICX and ROMS/LEAPNEXT: without it a set stays at 1x
  return out;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log('built CHECK.TAP and CHECKLN.BAS in ' + build());
