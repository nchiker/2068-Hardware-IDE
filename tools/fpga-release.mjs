#!/usr/bin/env node
"use strict";
// Ours, MIT. Makes the files the FPGA page offers, in site/fpga/: ts2068-card.zip (what goes on the SD card) and the .sha256 files.
//   node tools/fpga-release.mjs [--leapnext PATH] [--leapg PATH] [BITSTREAM.fs]
// --leapg takes a built LeapG-Next checkout (node tools/build-desk.mjs there): its ROM set goes to ROMS/LEAPG/ (with its licence), its programs and WELCOME.WRI to FILES/.
// The card is tools/fpga-card.mjs's (with --leapnext, LeapNext's built ROM from PATH and ROMS/LEAPNEXT/SPEED.TXT), plus the 2068 Leap demo in FILES/, TAPES/ with four demo tapes and ROMS/CLASSICX/SPEED.TXT (allows *speed 8).
// With BITSTREAM.fs, it is also copied to site/fpga/ts2068-fpga.fs and its checksum written. Needs sjasmplus and zip; no npm.
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { write } from './fpga-card.mjs';
import { build as buildLeap } from '../demos/megademo/build.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(ROOT, 'site', 'fpga');
const ZIP_NAME = 'ts2068-card.zip', FS_NAME = 'ts2068-fpga.fs';
// The board's tape list shows 8.3 names, so the demos go on the card under short ones.
const TAPES = { 'CHIPS.TAP': 'chips.tap', 'SPRITES.TAP': 'scld2-sprites.tap', 'FLIP.TAP': 'scld2-flip.tap', 'PICTURE.TAP': 'scld2-picture.tap' };
const SPEED_CEILING = '8\n';
// Demos for the card's FILES folder. The second set needs LeapNext.
const DEMOS = ['wow/WOW.TAP'], LEAPNEXT_DEMOS = ['leapnext-show/LEAPSHOW.BAS', 'leapnext-show/EARTH.TAP', 'leapnext-show/EARTH.PAL', 'leapnext-show/TS2068.TAP'];

function checksum(name) {
  const hash = createHash('sha256').update(readFileSync(join(OUT, name))).digest('hex');
  writeFileSync(join(OUT, name + '.sha256'), hash + '  ' + name + '\n');
  console.log(hash + '  ' + name);
}

function makeZip(leapnext, leapg) {
  const work = mkdtempSync(join(tmpdir(), 'fpga-release-'));
  try {
    const card = join(work, 'card');
    write(card, { leapnext });
    if (leapnext !== null) {
      writeFileSync(join(card, 'ROMS', 'LEAPNEXT', 'SPEED.TXT'), SPEED_CEILING);
      copyFileSync(join(ROOT, 'roms', 'LICENSE-LEAPNEXT.txt'), join(card, 'ROMS', 'LEAPNEXT', 'LICENSE.TXT'));
    }
    mkdirSync(join(card, 'TAPES'));
    for (const [to, from] of Object.entries(TAPES)) copyFileSync(join(ROOT, 'demos', from), join(card, 'TAPES', to));
    for (const demo of leapnext === null ? DEMOS : [...DEMOS, ...LEAPNEXT_DEMOS]) copyFileSync(join(ROOT, 'demos', demo), join(card, 'FILES', demo.split('/')[1]));
    writeFileSync(join(card, 'ROMS', 'CLASSICX', 'SPEED.TXT'), SPEED_CEILING);
    // 2068 Leap (demos/megademo): LOAD "c:leap" reads the tape and its four data files from FILES
    buildLeap('leap');
    const leap = join(ROOT, 'demos', 'megademo', 'gen', 'leap');
    for (const f of readdirSync(leap).filter((n) => /^LEAP\d*\.(TAP|DAT)$/.test(n))) copyFileSync(join(leap, f), join(card, 'FILES', f));
    if (leapg !== null) {
      cpSync(join(leapg, 'build', 'card', 'ROMS', 'LEAPG'), join(card, 'ROMS', 'LEAPG'), { recursive: true });
      copyFileSync(join(leapg, 'LICENSE'), join(card, 'ROMS', 'LEAPG', 'LICENSE.TXT'));
      const programs = join(leapg, 'build', 'lgp');
      for (const f of readdirSync(programs)) copyFileSync(join(programs, f), join(card, 'FILES', f));
    }
    const zip = join(OUT, ZIP_NAME);
    rmSync(zip, { force: true });                       // zip adds to an existing file
    execFileSync('zip', ['-q', '-r', '-X', zip, '.'], { cwd: card, stdio: 'inherit' });
  } finally { rmSync(work, { recursive: true, force: true }); }
}

const args = process.argv.slice(2);
let leapnext = null; const li = args.indexOf('--leapnext');
if (li >= 0) leapnext = args.splice(li, 2)[1] ?? '';
let leapg = null; const gi = args.indexOf('--leapg');
if (gi >= 0) leapg = args.splice(gi, 2)[1] ?? '';
if (args.length > 1 || leapnext === '' || leapg === '') { console.log('usage: node tools/fpga-release.mjs [--leapnext PATH] [--leapg PATH] [BITSTREAM.fs]'); process.exit(2); }
try {
  if (args.length === 1) {
    const from = resolve(args[0]), to = join(OUT, FS_NAME);
    if (from !== to) copyFileSync(from, to);
    checksum(FS_NAME);
  }
  makeZip(leapnext, leapg);
  checksum(ZIP_NAME);
} catch (e) { console.error('fpga-release: ' + e.message); process.exit(1); }
