// What did the 2026 fixes (commit 6ccda1d, "T80(d) fixes by Sergey Potapov") change? Builds the bench on T80 as it was at the commit before them
// and runs the same vector files, so the two results can be set side by side. Optional, not a test; needs the clone (default ~/fpga-src/T80,
// untrusted: only `git show` is run on it, never its scripts).
//   node fpga/sim/t80/older.mjs [CLONE] [COMMIT]        COMMIT defaults to f7f776b, the parent of 6ccda1d
// The bench patch refers to Q (added by the 2026 fixes); for the older tree the two Q lines are replaced by constants, so BQ reads 0.
"use strict";
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, copyFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { ROOT, VHDL } from './lib.mjs';

const clone = process.argv[2] ?? homedir() + '/fpga-src/T80', commit = process.argv[3] ?? 'f7f776b';
const base = ROOT + 'out/fpga/t80-older/';
rmSync(base, { recursive: true, force: true });
mkdirSync(base + 'src', { recursive: true }); mkdirSync(base + 'work', { recursive: true });
for (const f of VHDL) writeFileSync(base + 'src/' + f + '.vhd', execFileSync('git', ['-C', clone, 'show', commit + ':' + f + '.vhd']));
// the same patch with the Q lines removed, made by applying it to a scratch copy
const a = base + 'work/a/', b = base + 'work/b/';
mkdirSync(a, { recursive: true }); mkdirSync(b, { recursive: true });
for (const f of VHDL) { copyFileSync(base + 'src/' + f + '.vhd', a + f + '.vhd'); copyFileSync(base + 'src/' + f + '.vhd', b + f + '.vhd'); }
const p = spawnSync('patch', ['-p1', '-s', '-i', ROOT + 'fpga/vendor/t80/patches/0001-bench-register-load-wz-q.patch'], { cwd: b });
if (p.status !== 0) throw new Error('the bench patch does not apply to ' + commit + ': ' + p.stdout + p.stderr);
let t = readFileSync(b + 'T80.vhd', 'utf8');
t = t.replace('Q_now <= DIRQ;', '').replace("Q_touched <= '0';", '').replace('BQ <= Q_now;', "BQ <= '0';");
writeFileSync(b + 'T80.vhd', t);
const d = spawnSync('sh', ['-c', 'for f in T80_Pack.vhd T80.vhd T80s.vhd; do echo "diff -u a/$f b/$f"; diff -u --label a/$f --label b/$f a/$f b/$f; done'], { cwd: base + 'work' });
writeFileSync(base + 'older.patch', d.stdout);
const env = { ...process.env, T80_VENDOR: base + 'src/', T80_OUT: base + 'out/', T80_PATCH: base + 'older.patch' };
const r = spawnSync('node', [ROOT + 'fpga/sim/t80/vectors.mjs', '--json', base + 'result.json'], { env, stdio: 'inherit' });
process.exit(r.status ?? 1);
