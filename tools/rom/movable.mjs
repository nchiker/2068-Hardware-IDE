#!/usr/bin/env node
// node tools/rom/movable.mjs
// Writes the movable source to out/rom-disasm/movable/, assembles it, and checks it against the stock ROMs.
"use strict";

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ROOT, ROMS, loadStock, generate } from './build.mjs';

const OUT = resolve(ROOT, 'out/rom-disasm/movable');

try {
  const stock = loadStock(resolve(OUT, 'stock'));
  const { bin, report } = generate(stock, OUT);
  let same = true;
  for (const [rom, info] of Object.entries(ROMS)) {
    const want = readFileSync(info.stock);
    const at = bin[rom].findIndex((b, i) => b !== want[i]);
    console.log(`${rom}: ${at < 0 ? 'identical to stock' : `DIFFERS first at $${at.toString(16)}`}`);
    same &&= at < 0;
  }
  const count = (kind) => report.filter((r) => r[4] === kind).length;
  console.log(`numbers: ${count('address')} addresses, ${count('expression')} address expressions, ${count('constant')} constants, ${count('ram')} RAM or above-ROM  (list: ${OUT}/numbers.tsv)`);
  console.log(`source: ${OUT}/rom.asm`);
  process.exitCode = same ? 0 : 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
