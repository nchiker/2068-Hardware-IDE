// Ours (F7 part 6), MIT. Lays out the ROM sets of F7 (brief 4.4) and the storage program in a directory, ready to copy to a FAT32 card.
//   node tools/fpga-card.mjs DIR [--leapnext [PATH]] [--apps [LEAPNEXT]]
//   --apps adds ROMS/APPS/ (LeapNext's app build from LEAPNEXT/out/app/build, default ~/Projects/LeapNext; it runs a compiled .APP from c: with no editor; SPEED.TXT 8) and FILES/DEMO.APP, compiled here from demos/app/APPDEMO.BAS by LEAPNEXT/tools/app-export.mjs, so the two always match. Build LeapNext first (node tools/build.mjs there). An .APP runs only on the set of the build that made it.
//   DIR must not exist or be an empty directory (the tool never opens a device and refuses paths under /dev). It writes ROMS/DEFAULT.TXT (CLASSIC), ROMS/CLASSIC/ (the stock ROM: roms/ts2068-0.rom and -1.rom; a --rom card build cannot start without it), ROMS/STORAGE.BIN (built from fpga/store: c: on the board,
// needs sjasmplus), ROMS/CLASSICX/ (BANKS.BIN = roms/commands.bin, NAME.TXT, NEEDS.TXT COMMANDS), ROMS/LEAPV2/ (HOME.ROM, EXROM.ROM from roms/leap-0.rom and leap-1.rom, NAME.TXT), CARTS/TEST.DCK (demos/cart-test.dck, our test cartridge: the menu's key C; it shows each kind of cartridge page working and times a loop from the cartridge against RAM), and the folder FILES, where c: keeps its files, with DEMO.TAP in it (fpga/store/demo.bas, the demo and speed test: LOAD "c:demo"). With --leapnext, ROMS/LEAPNEXT/ from leapnext-0.rom, leapnext-1.rom and leapnext-banks.bin of PATH (default ~/Projects/LeapNext/out/build, read only: name the path only when the
// owner has said so), NAME.TXT LeapNext (BASIC), NEEDS.TXT COMMANDS 512K SCLD2 DMA SPEED STORAGE (see LEAPNEXT_NEEDS). Every size is checked before anything is written (HOME 16,384, EXROM 8,192, BANKS a whole number of
// 8,192-byte banks, 1 to 228); a wrong one exits 1. Then copy ROMS, CARTS and FILES to the root of the card (FAT32; SDXC cards come exFAT and must be reformatted FAT32). Exports layout() for the unit fpga-card.
"use strict";
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { buildStore } from '../fpga/build/store.mjs';
import { readBas, basicTape } from '../demos/basic-tape.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const HOME_SIZE = 0x4000, EXROM_SIZE = 0x2000, BANK = 0x2000, MAX_BANKS = 228;
export const DEFAULT_LEAPNEXT = homedir() + '/Projects/LeapNext/out/build';
export const DEFAULT_APPS = homedir() + '/Projects/LeapNext';
// LeapNext's NEEDS.TXT. AY2 and KEYS2 are left out: LeapNext says both are optional. SCLD2: picture modes 5 and 6 and DMA to video memory are built (R3b); $84 (HIT) and the screen link for modes 1 to 6 are built too.
export const LEAPNEXT_NEEDS = 'COMMANDS 512K SCLD2 DMA SPEED STORAGE\n';
const rom = (f) => readFileSync(ROOT + 'roms/' + f);
const file = (dir, f) => { const p = resolve(dir, f); if (!existsSync(p)) throw new Error('no such file: ' + p); return readFileSync(p); };

// the sample app, compiled by LeapNext's own export tool from the app build that goes on the card
function sampleApp(repo) {
  const work = mkdtempSync(resolve(tmpdir(), 'fpga-card-app-')), out = resolve(work, 'DEMO.APP');
  try {
    execFileSync(process.execPath, [resolve(repo, 'tools/app-export.mjs'), ROOT + 'demos/app/APPDEMO.BAS', out], { stdio: 'pipe' });
    return readFileSync(out);
  } catch (e) { throw new Error('the sample app did not compile: ' + String(e.stderr ?? e.message).trim()); }
  finally { rmSync(work, { recursive: true, force: true }); }
}

// the sets, as [folder, {file: bytes or text}]; sizes are checked here (a wrong one throws)
export function layout({ leapnext = null, apps = null } = {}) {
  const sets = [
    ['CLASSIC', { 'HOME.ROM': rom('ts2068-0.rom'), 'EXROM.ROM': rom('ts2068-1.rom') }],      // RS: the stock ROM, the menu's row 0; a set without its own HOME or EXROM takes them from here
    ['CLASSICX', { 'BANKS.BIN': rom('commands.bin'), 'NAME.TXT': 'Classic + * commands\n', 'NEEDS.TXT': 'COMMANDS\n' }],
    ['LEAPV2', { 'HOME.ROM': rom('leap-0.rom'), 'EXROM.ROM': rom('leap-1.rom'), 'NAME.TXT': 'Leap V2\n' }],
  ];
  if (leapnext !== null) {
    const rd = (f) => file(leapnext, f);
    sets.push(['LEAPNEXT', { 'HOME.ROM': rd('leapnext-0.rom'), 'EXROM.ROM': rd('leapnext-1.rom'), 'BANKS.BIN': rd('leapnext-banks.bin'), 'NAME.TXT': 'LeapNext (BASIC)\n', 'NEEDS.TXT': LEAPNEXT_NEEDS }]);
  }
  let demoApp = null;
  if (apps !== null) {
    const rd = (f) => file(resolve(apps, 'out/app/build'), f);
    sets.push(['APPS', { 'HOME.ROM': rd('leapnext-0.rom'), 'EXROM.ROM': rd('leapnext-1.rom'), 'BANKS.BIN': rd('leapnext-banks.bin'), 'NAME.TXT': 'LeapNext apps\n', 'NEEDS.TXT': LEAPNEXT_NEEDS, 'SPEED.TXT': '8\n' }]);
    demoApp = sampleApp(apps);
  }
  for (const [name, files] of sets) {
    const h = files['HOME.ROM'], e = files['EXROM.ROM'], b = files['BANKS.BIN'];
    if (h && h.length !== HOME_SIZE) throw new Error(name + '/HOME.ROM is ' + h.length + ' bytes, want ' + HOME_SIZE);
    if (e && e.length !== EXROM_SIZE) throw new Error(name + '/EXROM.ROM is ' + e.length + ' bytes, want ' + EXROM_SIZE);
    if (b && (b.length === 0 || b.length % BANK !== 0 || b.length / BANK > MAX_BANKS)) throw new Error(name + '/BANKS.BIN is ' + b.length + ' bytes, want a whole number of 8,192-byte banks, 1 to ' + MAX_BANKS);
  }
  return { 'DEFAULT.TXT': 'CLASSIC\n', 'STORAGE.BIN': buildStore().bin, 'DEMO.TAP': basicTape('demo', readBas(ROOT + 'fpga/store/demo.bas'), null), 'TEST.DCK': readFileSync(ROOT + 'demos/cart-test.dck'), sets: Object.fromEntries(sets), ...(demoApp && { 'DEMO.APP': demoApp }) };
}

export function write(dir, opts = {}) {
  const d = resolve(dir);
  if (d === '/dev' || d.startsWith('/dev/')) throw new Error('refusing a path under /dev: this tool writes a directory, never a device');
  if (existsSync(d) && (!statSync(d).isDirectory() || readdirSync(d).length > 0)) throw new Error(d + ' exists and is not an empty directory');
  const lay = layout(opts);                                          // all sizes checked before anything is written
  mkdirSync(d + '/ROMS', { recursive: true });
  mkdirSync(d + '/FILES');
  mkdirSync(d + '/CARTS');
  writeFileSync(d + '/CARTS/TEST.DCK', lay['TEST.DCK']);
  writeFileSync(d + '/FILES/DEMO.TAP', lay['DEMO.TAP']);
  writeFileSync(d + '/ROMS/DEFAULT.TXT', lay['DEFAULT.TXT']);
  writeFileSync(d + '/ROMS/STORAGE.BIN', lay['STORAGE.BIN']);
  const out = ['ROMS/STORAGE.BIN (' + lay['STORAGE.BIN'].length + ' bytes)', 'FILES/DEMO.TAP (' + lay['DEMO.TAP'].length + ' bytes)', 'CARTS/TEST.DCK (' + lay['TEST.DCK'].length + ' bytes)'];
  if (lay['DEMO.APP']) { writeFileSync(d + '/FILES/DEMO.APP', lay['DEMO.APP']); out.push('FILES/DEMO.APP (' + lay['DEMO.APP'].length + ' bytes)'); }
  for (const [name, files] of Object.entries(lay.sets)) {
    mkdirSync(d + '/ROMS/' + name, { recursive: true });
    for (const [f, data] of Object.entries(files)) { writeFileSync(d + '/ROMS/' + name + '/' + f, data); out.push('ROMS/' + name + '/' + f + ' (' + data.length + ' bytes)'); }
  }
  return { dir: d, files: out };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2); let leapnext = null; const li = args.indexOf('--leapnext');
  if (li >= 0) { args.splice(li, 1); leapnext = DEFAULT_LEAPNEXT; if (args[li] && !args[li].startsWith('--')) leapnext = args.splice(li, 1)[0]; }
  let apps = null; const ai = args.indexOf('--apps');
  if (ai >= 0) { args.splice(ai, 1); apps = DEFAULT_APPS; if (args[ai] && !args[ai].startsWith('--') && args.length > 1) apps = args.splice(ai, 1)[0]; }
  if (args.length !== 1) { console.log('usage: node tools/fpga-card.mjs DIR [--leapnext [PATH]] [--apps [LEAPNEXT]]'); process.exit(2); }
  try { const r = write(args[0], { leapnext, apps }); console.log(r.files.join('\n')); console.log('Copy the whole ROMS folder, CARTS, and FILES if the card has none, from ' + r.dir + ' to the root of the card (FAT32; an SDXC card comes exFAT and must be reformatted FAT32).' + (apps ? ' With --apps, also copy FILES/DEMO.APP into the card\'s FILES folder, even if it has one.' : '')); }
  catch (e) { console.log('fpga-card: ' + e.message); process.exit(1); }
}
