// Ours (F5 part 0), MIT. The ROM images as hex text for the board's block RAM (F5_BRIEF.md F-45): HOME (16,384 bytes) and EXROM (8,192 bytes), one byte a line, read by $readmemh.
// The images and everything made from them stay build products in out/ (never committed, never published) until the owner decides (F-45, owner task 4); they are used unchanged.
//   node fpga/build/roms.mjs [--home FILE] [--exrom FILE] [--out DIR]    defaults: roms/ts2068-0.rom, roms/ts2068-1.rom, out/fpga/roms/
// Prints the sizes and SHA-256 of both files (write them in fpga/figures/tangnano20k.md). Exit 1 if a size is wrong.
"use strict";
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { EXROM_TAPE, EXROM_ARM } from '../../core/command-hw.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
export const HOME_BYTES = 16384, EXROM_BYTES = 8192;
export const hexLines = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('\n') + '\n';
export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

// F8 (F8_BRIEF.md 2.4, mid review I4): the doors' exrom_ok assumes the block-RAM EXROM is stock's at the seven places the JS machine checks at run time (28 bytes: core/command-hw.js EXROM_TAPE and
// EXROM_ARM). The build checks that, so the HDL need not: a different EXROM image is refused (returns the problems; makeRoms throws).
export function exromProblems(x) {
  const bad = [];
  for (const table of [EXROM_TAPE, EXROM_ARM]) for (const [at, want] of Object.entries(table)) for (let i = 0; i < want.length; i++) if (x[Number(at) + i] !== want[i]) { bad.push('$' + (Number(at) + i).toString(16).padStart(4, '0') + ' is $' + (x[Number(at) + i] ?? 0).toString(16) + ', stock has $' + want[i].toString(16)); break; }
  return bad;
}

export function makeRoms({ home = ROOT + 'roms/ts2068-0.rom', exrom = ROOT + 'roms/ts2068-1.rom', out = ROOT + 'out/fpga/roms/' } = {}) {
  const h = readFileSync(home), x = readFileSync(exrom);
  if (h.length !== HOME_BYTES) throw new Error(home + ': ' + h.length + ' bytes, HOME must be ' + HOME_BYTES);
  if (x.length !== EXROM_BYTES) throw new Error(exrom + ': ' + x.length + ' bytes, EXROM must be ' + EXROM_BYTES);
  const bad = exromProblems(x); if (bad.length) throw new Error(exrom + ': not the stock EXROM at the door places the machine checks (F8: exrom_ok assumes it): ' + bad.join('; '));
  mkdirSync(out, { recursive: true });
  writeFileSync(out + 'home.hex', hexLines(h)); writeFileSync(out + 'exrom.hex', hexLines(x));
  return { home: { file: home, bytes: h.length, sha256: sha256(h) }, exrom: { file: exrom, bytes: x.length, sha256: sha256(x) }, out };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2), opt = (n) => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : undefined; };
  try {
    const r = makeRoms({ ...(opt('--home') && { home: opt('--home') }), ...(opt('--exrom') && { exrom: opt('--exrom') }), ...(opt('--out') && { out: opt('--out') }) });
    console.log('HOME  ' + r.home.bytes + ' bytes  SHA-256 ' + r.home.sha256 + '  ' + r.home.file);
    console.log('EXROM ' + r.exrom.bytes + ' bytes  SHA-256 ' + r.exrom.sha256 + '  ' + r.exrom.file);
    console.log('written to ' + r.out + ' (home.hex, exrom.hex)');
  } catch (e) { console.error(e.message); process.exit(1); }
}
