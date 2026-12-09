// Makes the update files of a release (docs/STEP_T_PLAN.md, T2/T3b) from the committed lab: the lab's tarball and update.json
// (release number, size, SHA-256, the system version it needs, one line of notes). It does NOT sign: signing is done later, by hand,
// on the owner's computer (tools/release-sign.sh, docs/RELEASING.md). GitHub's workflow runs this and holds no key.
//
//   node tools/release-assets.mjs --release N --out FOLDER [--notes "one line"] [--commit SHA]
//     writes FOLDER/ts2068-lab-N.tar.gz and FOLDER/update.json (FOLDER must exist and be empty). --commit: the lab of that commit
//     (40 hex digits, in this repository) instead of HEAD: the owner's computer rebuilds the draft's files from the commit the
//     draft was made from, and signs only when the bytes are the same (tools/release-sign.sh, docs/RELEASING.md).
// The same files make the same bytes whatever the user, umask, time or computer's folder order: modes 644/755, sorted names, time 0,
// owner 0, LC_ALL=C, gzip without a name or time (tests/pi-release.mjs builds twice, under two umasks).
// Node only, and tar. Not tried on a Pi 400.
"use strict";
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NAME, Stop, stageFolder } from './pi-stage.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const stop = (message) => { throw new Stop(message); };

// The system version the helper on the card has (the committed helper, as the lab's files are): an update that needs a newer one says "Needs a new card".
export function systemVersion(repo = ROOT) {
  const found = execFileSync('git', ['-C', repo, 'show', 'HEAD:pi/system/helper'], { maxBuffer: 16 * 1024 * 1024 }).toString().match(/^SYSTEM_VERSION = (\d+)$/m);
  if (!found) stop('could not read SYSTEM_VERSION from pi/system/helper');
  return Number(found[1]);
}

// One line of printable ASCII, at most 200 characters (the page shows it as text).
export function cleanNotes(text) {
  return String(text ?? '').replace(/[^ -~]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
}

// A copy of the repository's history with HEAD on `commit` and no files checked out (stageFolder reads HEAD's tree from git).
function cloneAt(repo, commit, into) {
  if (!/^[0-9a-f]{40}$/.test(commit)) stop('--commit needs the full commit name (40 hex digits)');
  const clone = join(into, 'repo');
  try {
    execFileSync('git', ['clone', '-q', '--local', '--no-checkout', repo, clone], { stdio: ['ignore', 'pipe', 'pipe'] });
    execFileSync('git', ['-C', clone, 'cat-file', '-e', `${commit}^{commit}`], { stdio: ['ignore', 'pipe', 'pipe'] });
    execFileSync('git', ['-C', clone, 'update-ref', '--no-deref', 'HEAD', commit], { stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (error) {
    stop(`the commit ${commit} is not in this repository (run "git fetch origin" first): ${String(error.stderr ?? error.message).trim()}`);
  }
  return clone;
}

export function makeAssets({ repo = ROOT, release, out, notes = '', commit = null }) {
  if (!/^[1-9][0-9]{0,5}$/.test(String(release))) stop('--release needs a whole number from 1 to 999999');
  if (readdirSync(out).length) stop(`${out} is not empty. Nothing was done.`);
  const stageParent = mkdtempSync(join(tmpdir(), 'ts2068-release-'));
  try {
    const lab = join(stageParent, NAME);
    mkdirSync(lab);
    if (commit !== null) repo = cloneAt(repo, commit, stageParent);
    stageFolder(repo, lab, release);
    const tarball = join(out, `ts2068-lab-${release}.tar.gz`);
    // The same bytes for the same files: sorted names, no owner, no time of the day, modes 644 (755 for what is executable) whatever
    // the umask the files were unpacked under, gzip without a name or time.
    const entries = readdirSync(lab).sort();
    const env = { PATH: process.env.PATH, LC_ALL: 'C' };
    const tar = execFileSync('tar', ['--sort=name', '--mtime=@0', '--owner=0', '--group=0', '--numeric-owner', '--mode=u=rwX,go=rX', '--format=ustar', '-C', lab, '-cf', '-', ...entries], { maxBuffer: 256 * 1024 * 1024, env });
    const gz = execFileSync('gzip', ['-n', '-9', '-c'], { input: tar, maxBuffer: 256 * 1024 * 1024, env });
    writeFileSync(tarball, gz);
    const json = { number: Number(release), size: statSync(tarball).size, sha256: createHash('sha256').update(gz).digest('hex'), system: systemVersion(repo), notes: cleanNotes(notes) };
    writeFileSync(join(out, 'update.json'), `${JSON.stringify(json)}\n`);
    return json;
  } finally {
    rmSync(stageParent, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    const take = (name) => { const i = args.indexOf(name); return i < 0 ? null : args[i + 1] ?? stop(`${name} needs a value`); };
    const known = ['--release', '--out', '--notes', '--commit'];
    if (args.length % 2 || args.some((a, i) => i % 2 === 0 && !known.includes(a))) stop('use: node tools/release-assets.mjs --release N --out FOLDER [--notes "one line"] [--commit SHA]');
    const release = take('--release'), out = take('--out');
    if (!release || !out) stop('use: node tools/release-assets.mjs --release N --out FOLDER [--notes "one line"] [--commit SHA]');
    const json = makeAssets({ release, out: resolve(out), notes: take('--notes') ?? '', commit: take('--commit') });
    console.log(`ts2068-lab-${release}.tar.gz ${json.size} bytes, sha256 ${json.sha256}, needs system ${json.system}`);
  } catch (error) {
    console.error(error instanceof Stop ? error.message : String(error.stack ?? error));
    process.exitCode = 1;
  }
}
