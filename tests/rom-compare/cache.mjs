// What the stock comparisons keep between runs (docs/TEST_SPLIT_PLAN.md 2.3), behind --cache DIR: without it nothing
// is read or written. The reference is stock ROMs on the stock machine, so its result for a case depends only on the
// files rig.mjs reaches, the ROMs and the case. Each entry is stored with a key made of all of those; another key
// means the case is run again. One file per case, written over, so the folder does not grow with each change.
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
