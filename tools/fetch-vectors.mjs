#!/usr/bin/env node
// Download Z80 per-instruction test vectors (github.com/SingleStepTests/z80, MIT) into test-data/z80/.
// They are read as data only. With no arguments: the spike B set. Not committed (about 800 KB each).
import { writeFile, mkdir, access } from 'node:fs/promises';

const BASE = 'https://raw.githubusercontent.com/SingleStepTests/z80/main/v1/';
const SPIKE = ['00', '09', '10', '18', '20', '34', '36', '3e', '77', '7e', '80', 'c1', 'c3', 'c5', 'c9', 'cd',
  'd3', 'db', 'e3', 'f5', 'cb 46', 'dd 7e', 'ed b0'];
const DIR = new URL('../test-data/z80/', import.meta.url);

await mkdir(DIR, { recursive: true });
for (const name of process.argv.length > 2 ? process.argv.slice(2) : SPIKE) {
  if (!/^[0-9a-f_]{2}( [0-9a-f_]{2})*$/.test(name)) throw new Error('bad opcode name: ' + name);
  const file = new URL(encodeURIComponent(name + '.json'), DIR);
  if (await access(file).then(() => true, () => false)) continue;
  const res = await fetch(BASE + encodeURIComponent(name) + '.json');
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  await writeFile(file, Buffer.from(await res.arrayBuffer()));
  console.log('fetched', name);
}
