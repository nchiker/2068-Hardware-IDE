// Makes the update files of a release (docs/STEP_T_PLAN.md, T2/T3b) from the committed lab: the lab's tarball and update.json
// (release number, size, SHA-256, the system version it needs, one line of notes). It does NOT sign: signing is done later, by hand,
// on the owner's computer (tools/release-sign.sh, docs/RELEASING.md). GitHub's workflow runs this and holds no key.
//
//   node tools/release-assets.mjs --release N --out FOLDER [--notes "one line"]
//     writes FOLDER/ts2068-lab-N.tar.gz and FOLDER/update.json (FOLDER must exist and be empty)
// Node only, and tar. Not tried on a Pi 400.
"use strict";
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NAME, Stop, stageFolder } from './pi-stage.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const stop = (message) => { throw new Stop(message); };

// The system version the helper on the card has: an update that needs a newer one says "Needs a new card".
export function systemVersion(repo = ROOT) {
  const found = readFileSync(join(repo, 'pi/system/helper'), 'utf8').match(/^SYSTEM_VERSION = (\d+)$/m);
  if (!found) stop('could not read SYSTEM_VERSION from pi/system/helper');
  return Number(found[1]);
}

// One line of printable ASCII, at most 200 characters (the page shows it as text).
export function cleanNotes(text) {
  return String(text ?? '').replace(/[^ -~]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
}

export function makeAssets({ repo = ROOT, release, out, notes = '' }) {
  if (!/^[1-9][0-9]{0,5}$/.test(String(release))) stop('--release needs a whole number from 1 to 999999');
  if (readdirSync(out).length) stop(`${out} is not empty. Nothing was done.`);
  const stageParent = mkdtempSync(join(tmpdir(), 'ts2068-release-'));
  try {
    const lab = join(stageParent, NAME);
    mkdirSync(lab);
    stageFolder(repo, lab, release);
    const tarball = join(out, `ts2068-lab-${release}.tar.gz`);
    // The same bytes for the same files: sorted names, no owner, no time of the day, gzip without a name or time.
    const entries = readdirSync(lab).sort();
    const tar = execFileSync('tar', ['--sort=name', '--mtime=@0', '--owner=0', '--group=0', '--numeric-owner', '--format=ustar', '-C', lab, '-cf', '-', ...entries], { maxBuffer: 256 * 1024 * 1024 });
    const gz = execFileSync('gzip', ['-n', '-9', '-c'], { input: tar, maxBuffer: 256 * 1024 * 1024 });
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
    const known = ['--release', '--out', '--notes'];
    if (args.length % 2 || args.some((a, i) => i % 2 === 0 && !known.includes(a))) stop('use: node tools/release-assets.mjs --release N --out FOLDER [--notes "one line"]');
    const release = take('--release'), out = take('--out');
    if (!release || !out) stop('use: node tools/release-assets.mjs --release N --out FOLDER [--notes "one line"]');
    const json = makeAssets({ release, out: resolve(out), notes: take('--notes') ?? '' });
    console.log(`ts2068-lab-${release}.tar.gz ${json.size} bytes, sha256 ${json.sha256}, needs system ${json.system}`);
  } catch (error) {
    console.error(error instanceof Stop ? error.message : String(error.stack ?? error));
    process.exitCode = 1;
  }
}
