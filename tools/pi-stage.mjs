// What goes on a Pi card or card image, and the form it takes there: the one list for tools/pi-kit.mjs and
// tools/pi-image-build.sh (and tests/run.mjs, tests/pi-image.mjs). Node only, no packages.
//
//   node tools/pi-stage.mjs FOLDER [--machine FILE] [--release N]
//                                                       the committed lab into FOLDER/2068-Hardware-IDE (FOLDER empty),
//                                                       and FOLDER/ts2068-machine.json if a machine file is given;
//                                                       --release N writes the line "release N" into VERSION (the update's number)
"use strict";
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { configFromText, configToText } from '../core/config.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
// What goes on the card, from the committed files only.
export const INCLUDE = ['index.html', 'app', 'core', 'roms', 'demos', 'manual', 'pi', 'tools/pi-bridge.py', 'tools/pi_net.py', 'LICENSE', 'CREDITS.md'];
export const NAME = '2068-Hardware-IDE';
export const MACHINE_FILE = 'ts2068-machine.json';            // beside the lab's folder; pi/labwc/autostart looks for it

// A stop with a message for the person: nothing wrong with the program.
export class Stop extends Error {}
const stop = (message) => { throw new Stop(message); };

export const gitIn = (repo) => (...args) => execFileSync('git', ['-C', repo, ...args], { maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });

// The card is FAT: no links, names ignore case, some characters are not allowed.
function checkNamesForFat(entries) {
  const seen = new Map();
  for (const { mode, path } of entries) {
    if (mode !== '100644' && mode !== '100755') stop(`cannot copy: ${path} is a link or not an ordinary file (the card is FAT). Nothing was done.`);
    if (/[<>:"\\|?*\x00-\x1f]/.test(path) || path.split('/').some((part) => /[. ]$/.test(part))) stop(`cannot copy: the card (FAT) does not allow the name "${path}". Nothing was done.`);
    const parts = path.split('/');
    for (let n = 1; n <= parts.length; n++) {
      const name = parts.slice(0, n).join('/'), lower = name.toLowerCase();
      if (seen.has(lower) && seen.get(lower) !== name) stop(`cannot copy: "${name}" and "${seen.get(lower)}" differ only in capitals (the card is FAT). Nothing was done.`);
      seen.set(lower, name);
    }
  }
}

// HEAD's files into the empty `folder`, with VERSION and MANIFEST.sha256. `release`: the number of a release (the helper on the card
// compares it with the lab it runs; it is the second line of VERSION, the first line stays as it was).
export function stageFolder(repo, folder, release = null) {
  const git = gitIn(repo);
  const entries = git('ls-tree', '-r', '-z', 'HEAD', '--', ...INCLUDE).toString().split('\0').filter(Boolean)
    .map((line) => ({ mode: line.slice(0, 6), path: line.slice(line.indexOf('\t') + 1) }));
  checkNamesForFat(entries);
  const archive = git('archive', '--format=tar', 'HEAD', '--', ...INCLUDE);
  try {
    execFileSync('tar', ['-xf', '-', '-C', folder], { input: archive, stdio: ['pipe', 'ignore', 'pipe'] });
  } catch (error) {
    stop(`could not make the copy on this computer: ${error.stderr ?? error.message}`);
  }
  const version = git('log', '-1', '--abbrev=12', '--format=%h %cs').toString().trim();
  if (release !== null && !/^[1-9][0-9]{0,5}$/.test(String(release))) stop(`the release number must be a whole number from 1 to 999999, not "${release}"`);
  writeFileSync(join(folder, 'VERSION'), `${version}\n${release === null ? '' : `release ${release}\n`}`);
  const files = ['VERSION', ...entries.map((e) => e.path)];
  const manifest = files.map((path) => `${createHash('sha256').update(readFileSync(join(folder, path))).digest('hex')}  ${path}\n`).join('');
  writeFileSync(join(folder, 'MANIFEST.sha256'), manifest);
  return { version, files, manifest, dirty: git('status', '--porcelain').toString().trim() !== '' };
}

// A file from the lab's "Save machine", checked, as the text that goes on the card.
export function machineText(file) {
  if (!existsSync(file)) stop(`there is no file ${file}. Nothing was done.`);
  const { config, error } = configFromText(readFileSync(file, 'utf8'));
  if (error) stop(`${file}: ${error}. Nothing was done.`);
  if (config.roms.home || config.roms.exrom) stop(`${file} uses your own ROM files, which the card does not have. Nothing was done.`);
  return { name: config.name, text: configToText(config) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [folder, ...options] = process.argv.slice(2);
    let file = null, release = null;
    for (let i = 0; i < options.length; i += 2) {
      if (options[i] === '--machine' && options[i + 1] && file === null) file = options[i + 1];
      else if (options[i] === '--release' && options[i + 1] && release === null) release = options[i + 1];
      else stop('use: node tools/pi-stage.mjs FOLDER [--machine FILE] [--release N]');
    }
    if (!folder) stop('use: node tools/pi-stage.mjs FOLDER [--machine FILE] [--release N]');
    if (readdirSync(folder).length) stop(`${folder} is not empty. Nothing was done.`);
    const machine = file ? machineText(file) : null;          // checked before anything is written
    mkdirSync(join(folder, NAME));
    const staged = stageFolder(process.env.TS2068_REPO ?? ROOT, join(folder, NAME), release);
    if (machine) writeFileSync(join(folder, MACHINE_FILE), machine.text);
    if (staged.dirty) console.error(`Warning: there are changes not committed. Only commit ${staged.version} is copied.`);
    console.log(staged.version);
    if (machine) console.error(`powers on as: ${machine.name}`);
  } catch (error) {
    console.error(error instanceof Stop ? error.message : String(error.stack ?? error));
    process.exitCode = 1;
  }
}
