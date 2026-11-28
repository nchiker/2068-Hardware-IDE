#!/usr/bin/env node
// Download the Z80 per-instruction test vectors (github.com/SingleStepTests/z80, MIT) into test-data/z80/.
// All 1604 opcode files, about 1.37 GB, pinned to one commit. Read as data only; never committed.
//   node tools/fetch-vectors.mjs             (everything; skips files already there)
//   node tools/fetch-vectors.mjs "cb 46" 00  (just these)
import { writeFile, mkdir, stat, rename } from 'node:fs/promises';

const SHA = 'ebe1875d48f374bcfd4b505d8eb8ee751568b5f7';
const RAW = `https://raw.githubusercontent.com/SingleStepTests/z80/${SHA}/v1/`;
const DIR = new URL('../test-data/z80/', import.meta.url);
const NAME = /^[0-9a-f]{2}( ([0-9a-f]{2}|__))*$/;

async function allNames() {
  const get = async (url) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    return res.json();
  };
  const root = await get(`https://api.github.com/repos/SingleStepTests/z80/git/trees/${SHA}`);
  const v1 = await get(root.tree.find((e) => e.path === 'v1').url);
  if (v1.truncated) throw new Error('file list was truncated');
  return v1.tree.map((e) => e.path.replace(/\.json$/, ''));
}

await mkdir(DIR, { recursive: true });
const names = process.argv.length > 2 ? process.argv.slice(2) : await allNames();
for (const n of names) if (!NAME.test(n)) throw new Error('unexpected file name: ' + JSON.stringify(n));
let next = 0, fetched = 0;
await Promise.all(Array.from({ length: 8 }, async () => {
  while (next < names.length) {
    const name = names[next++];
    const file = new URL(encodeURIComponent(name + '.json'), DIR);
    if (await stat(file).then((s) => s.size > 0, () => false)) continue;
    for (let attempt = 1; ; attempt++) {
      try {
        const res = await fetch(RAW + encodeURIComponent(name) + '.json', { signal: AbortSignal.timeout(120000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const part = new URL(encodeURIComponent(name + '.json.part'), DIR);
        await writeFile(part, Buffer.from(await res.arrayBuffer()));
        await rename(part, file);                 // a broken download never looks complete
        fetched++;
        break;
      } catch (e) {
        if (attempt === 3) throw new Error(`${name}: ${e.message}`);
      }
    }
  }
}));
console.log(`${names.length} files wanted, ${fetched} fetched now`);
