// What the stock comparisons keep between runs (docs/TEST_SPLIT_PLAN.md 2.3), behind --cache DIR: without it nothing
// is read or written. The reference is stock ROMs on the stock machine, so its result for a case depends only on the
// files rig.mjs reaches, the ROMs and the case. Each entry is stored with a key made of all of those; another key
// means the case is run again. One file per case, written over, so the folder does not grow with each change.
//
// The candidate's result of a case is kept too, with the hash of each command bank the case was SHOWN: the command
// ROM's bytes reach the machine only through mapper.showCommand (core/mapper.js), which the fit watches (shownBanks).
// A change to another bank cannot change what that case did.
//
// Wrong results here would hide a difference from stock. The guard is node tests/run.mjs --everything, which never
// passes --cache.
"use strict";

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deserialize, serialize } from 'node:v8';
import { gunzipSync, gzipSync } from 'node:zlib';
import { threadId } from 'node:worker_threads';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const COMMAND_ROM = join(ROOT, 'roms/commands.bin'), BANK_BYTES = 0x2000;
// What a fit reads through a path the imports do not show.
const VIDEO_ROM = ['ts2068-0-video.rom', 'screen-bank.bin', 'screen-bank-64x24.bin', 'screen-bank-64x48.bin', 'video-doors.json'].map((n) => join(ROOT, 'roms', n));
const IMPORTS = [/\bfrom\s+['"](\.{1,2}\/[^'"$]+)['"]/g, /\bimport\s+['"](\.{1,2}\/[^'"$]+)['"]/g,
  /\bimport\(\s*['"](\.{1,2}\/[^'"$]+)['"]\s*\)/g, /\bnew URL\(\s*['"]([^'"$]+)['"]\s*,\s*import\.meta\.url/g];

// The files these scripts reach through their imports, core/ included. A core file that imports at run time would
// bring in files this cannot see, so that stops the run.
export function reachedBy(files) {
  const seen = new Set(), queue = files.map((f) => resolve(ROOT, f));
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    if (!/\.m?js$/.test(file)) continue;
    const text = readFileSync(file, 'utf8');
    if (relative(ROOT, file).startsWith('core/') && /\bimport\(/.test(text)) throw new Error(`${relative(ROOT, file)} has a dynamic import: the stock cache cannot know its inputs`);
    for (const pattern of IMPORTS) for (const [, path] of text.matchAll(pattern)) {
      const next = resolve(dirname(file), path);
      if (existsSync(next) && statSync(next).isFile()) queue.push(next);
    }
  }
  return [...seen].sort();
}

// One hash of files (by name and contents), bytes and words.
export function keyOf(files, ...more) {
  const hash = createHash('sha256').update(process.version);
  for (const file of files) hash.update(relative(ROOT, file)).update(readFileSync(file));
  for (const item of more) hash.update('\0').update(item instanceof Uint8Array ? item : JSON.stringify(item ?? null));
  return hash.digest('hex');
}

export function createStore(folder) {
  const at = (name) => join(folder, `${name.replace(/[^\w.-]/g, '_')}.gz`);
  return {
    // The stored value, if it was stored with this key.
    get(name, key) {
      try {
        const entry = deserialize(gunzipSync(readFileSync(at(name))));
        return entry.key === key ? entry.value : undefined;
      } catch { return undefined; }                          // absent, or cut short: run it again
    },
    put(name, key, value) {
      mkdirSync(folder, { recursive: true });
      const part = `${at(name)}.${process.pid}-${threadId}`;
      writeFileSync(part, gzipSync(serialize({ key, value }), { level: 1 }));
      renameSync(part, at(name));
    },
  };
}

// The candidate's side. fit: the --fit file or null; module: what it exports; parts: everything else about the candidate
// that is the same for all cases. A fit with no shownBanks means every bank counts.
export function createCandidates(folder, fit, module, parts) {
  const store = createStore(folder), rom = readFileSync(COMMAND_ROM);
  const shown = module?.shownBanks ?? null;
  const files = fit ? reachedBy([fit]).filter((f) => f !== COMMAND_ROM) : [];
  const common = keyOf([...files, ...VIDEO_ROM], ...parts, process.env.VIDEO_ROM_FREE ?? null, rom.length, shown ? 'by bank' : rom);
  const bankHash = (n) => createHash('sha256').update(rom.subarray(n * BANK_BYTES, (n + 1) * BANK_BYTES)).digest('hex');
  let atBoot = [];                                           // shown while booting: counts for every case
  return {
    // Make the candidate's rig inside this.
    booting(make) {
      shown?.clear();
      const rig = make();
      atBoot = [...(shown ?? [])];
      return rig;
    },
    // -> { value, hit, banks: the command banks the case was shown }
    run(name, key, compute) {
      const whole = keyOf([], common, key), kept = store.get(name, whole);
      if (kept && kept.banks.every(([n, hash]) => bankHash(n) === hash)) return { value: kept.value, hit: true, banks: kept.banks.map(([n]) => n) };
      shown?.clear();
      const value = compute();
      const banks = [...new Set([...atBoot, ...(shown ?? [])])].sort((a, b) => a - b);
      store.put(name, whole, { value, banks: banks.map((n) => [n, bankHash(n)]) });
      return { value, hit: false, banks };
    },
  };
}

// "candidate: ..." for the console: what was reused, and which command banks the cases were shown.
export function candidateLine(totals) {
  const banks = Object.keys(totals).filter((k) => k.startsWith('bank')).sort().map((k) => `F${k.slice(4)} ${totals[k]}`);
  return `cache: candidate ${totals.candidateKept ?? 0} kept, ${totals.candidateRun ?? 0} run; ${totals.opened ?? 0} were shown a command bank${banks.length ? ` (${banks.join(', ')})` : ''}`;
}
export function countCandidate(count, { hit, banks }) {
  count(hit ? 'candidateKept' : 'candidateRun');
  if (banks.length) count('opened');
  for (const n of banks) count(`bank${n}`);
}
