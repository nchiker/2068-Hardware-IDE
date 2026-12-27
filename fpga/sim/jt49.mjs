// The JT49 files the builds use (F-40): the vendored six, copied to out/fpga/jt49/ with fpga/vendor/jt49/patches/*.patch applied, as T80's patches are
// (fpga/sim/t80/lib.mjs). The vendored files are never edited. A patch that does not apply is an error, never a silent unpatched build.
// `patched: false` gives a copy with no patch in out/fpga/jt49-unpatched/ (only the planted check of the ay unit uses it).
//   node fpga/sim/jt49.mjs [--unpatched]      prints the folder
"use strict";
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, readdirSync, rmSync, renameSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const VENDOR = ROOT + 'fpga/vendor/jt49/', PATCHES = VENDOR + 'patches/';

export const jt49Patches = () => readdirSync(PATCHES).filter((f) => f.endsWith('.patch')).sort().map((f) => PATCHES + f);

// Returns { dir, files, inputs }: the folder, the .v files in it (sorted), and the files whose content decides the copy (for a build's hash).
export function jt49Files({ patched = true } = {}) {
  const dir = ROOT + 'out/fpga/' + (patched ? 'jt49/' : 'jt49-unpatched/');
  const vs = readdirSync(VENDOR).filter((f) => f.endsWith('.v')).sort();
  const patches = patched ? jt49Patches() : [];
  const inputs = [...vs.map((f) => VENDOR + f), ...patches];
  const h = createHash('sha256'); for (const f of inputs) { h.update(f); h.update(readFileSync(f)); }
  const want = h.digest('hex'), files = vs.map((f) => dir + f), done = { dir, files, inputs };
  const current = () => { try { return readFileSync(dir + '.hash', 'utf8') === want; } catch { return false; } };
  if (current()) return done;
  const tmp = dir.slice(0, -1) + '.tmp' + process.pid + '/';
  rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
  for (const f of vs) copyFileSync(VENDOR + f, tmp + f);
  for (const p of patches) {
    for (const extra of [['--dry-run'], []]) {
      const r = spawnSync('patch', ['-p1', '-s', ...extra, '-i', p], { cwd: tmp, encoding: 'utf8' });
      if (r.status !== 0) { rmSync(tmp, { recursive: true, force: true }); throw new Error('the patch ' + p + ' does not apply to the vendored JT49:\n' + r.stdout + r.stderr); }
    }
  }
  writeFileSync(tmp + '.hash', want);
  mkdirSync(ROOT + 'out/fpga', { recursive: true });
  // renamed into place first: only a folder that is there and out of date is removed, never one another process has just made and is reading
  try { renameSync(tmp, dir); return done; } catch { if (current()) { rmSync(tmp, { recursive: true, force: true }); return done; } }
  rmSync(dir, { recursive: true, force: true });
  try { renameSync(tmp, dir); } catch { rmSync(tmp, { recursive: true, force: true }); if (!current()) throw new Error('could not make ' + dir); }   // another process was first
  return done;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(jt49Files({ patched: !process.argv.includes('--unpatched') }).dir);
