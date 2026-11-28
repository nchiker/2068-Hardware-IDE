#!/usr/bin/env node
// Turn any .tap file into audio for a real TS2068's EAR socket (standard ROM timings).
//   node tools/tap2wav.mjs in.tap out.wav
"use strict";
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { toWav } from './make-tape.mjs';

const [input, output] = process.argv.slice(2);
if (!output) { console.error('usage: tap2wav.mjs in.tap out.wav'); process.exit(2); }
const tap = readFileSync(input), blocks = [];
for (let i = 0; i < tap.length;) {
  const n = tap[i] | (tap[i + 1] << 8);
  if (n < 2 || i + 2 + n > tap.length) throw new Error('not a TAP file: bad block length at byte ' + i);
  blocks.push(tap.subarray(i + 2, i + 2 + n));
  i += 2 + n;
}
mkdirSync(dirname(output), { recursive: true });
const wav = toWav(blocks);
writeFileSync(output, wav);
console.log(`${output}: ${blocks.length} blocks, ${((wav.length - 44) / wav.readUInt32LE(24)).toFixed(0)} s`);
