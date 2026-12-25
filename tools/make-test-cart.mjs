#!/usr/bin/env node
// Ours (cartridges, F-223), MIT. Builds the test cartridge demos/cart-test.dck from demos/cart-test.asm (sjasmplus). The file is committed: the lab loads it as any .DCK, and tools/fpga-card.mjs puts it in CARTS.
//   node tools/make-test-cart.mjs
"use strict";
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fontBytes } from '../fpga/build/boot.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), OUT = ROOT + 'out/cart/';
const PAGE = 0x2000, ROM = 2, RAM = 1, RAM_DATA = 3, NONE = 0;

export function buildTestCart() {
  mkdirSync(OUT, { recursive: true });
  const f = fontBytes(); let inc = 'FONT:\n';
  for (let i = 0; i < f.length; i += 8) inc += '        db ' + Array.from(f.subarray(i, i + 8)).join(',') + '\n';
  writeFileSync(OUT + 'cart-font.inc', inc);
  execFileSync('sjasmplus', ['--nologo', '--msg=war', '--raw=' + OUT + 'cart-test.raw', '--lst=' + OUT + 'cart-test.lst', '-I' + OUT, ROOT + 'demos/cart-test.asm'], { stdio: ['ignore', 'pipe', 'pipe'] });
  const code = readFileSync(OUT + 'cart-test.raw'); if (code.length > PAGE) throw new Error('the program is ' + code.length + ' bytes, over one page');
  const page = (bytes, fill = 0) => { const p = Buffer.alloc(PAGE, fill); Buffer.from(bytes).copy(p); return p; };
  // a block: the bank byte, the eight page types, then 8,192 bytes for each type 2 and 3
  const block = (bank, pages) => { const kinds = Array.from({ length: 8 }, (_, c) => pages[c]?.[0] ?? NONE); return Buffer.concat([Buffer.from([bank, ...kinds]), ...Object.values(pages).filter(([k]) => k >= ROM).map(([, d]) => d)]); };
  return Buffer.concat([
    block(0, { 4: [ROM, page(code, 0xFF)], 5: [RAM_DATA, page([0xC3])], 6: [RAM] }),
    block(254, { 6: [ROM, page([0xE7], 0xFF)] }),
  ]);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const d = buildTestCart(); writeFileSync(ROOT + 'demos/cart-test.dck', d);
  console.log('demos/cart-test.dck: ' + d.length + ' bytes');
}
