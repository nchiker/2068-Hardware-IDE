// Ours (F7 part 2), MIT. Card images for the boot program's bench, made only by system tools (mkfs.fat, sfdisk, mmd, mcopy, mdel, mdir, mshowfat; F7_BRIEF.md 0 and 6 part 2). Never a FAT writer of our own.
// Images go to out/fpga/cards/NAME.img, cached by a hash of the recipe and of the files it copies. Every FAT32 volume is `mkfs.fat -F 32 -s 1` on 34,000 KB (about 66,900 clusters, above 65,525).
//   C1  FAT32, no partition table, no ROMS            C9  blank (zeros)
//   C2  MBR (partition 1, type 0c, from sector 2048) + FAT32; ROMS with BADHOME CLASSICX EMPTY LEAPV2 LNXTEST (BANKS.BIN fragmented), DEFAULT.TXT = leapv2
//   C3  FAT32, folders S01-S12 with a BANKS.BIN of 8,192 bytes     C4  FAT32, LEAPV2 only     C5  FAT16, 64 MB, LEAPV2 only (FAT16 is fitted: F-73)
//   CL  FAT32, LEAPV2 only and DEFAULT.TXT leapv2 (the step-end unit fpga-rom-leap)
//   T0 T1 T9 T12 TL T5 (RS)  CLASSIC and a folder TAPES: no .TAP, one of 700 bytes, nine, twelve, one of 1 MB and one a byte longer, FAT16 with two
//   G0 G1 G2 G3 G5 (F-223)  CLASSIC and a folder CARTS: no .DCK; our test cartridge, the compare's and six files that are refused (with a tape and LEAPV2); eleven; ours alone (the run of the board); the five downloaded ones
//   C6  FAT32, the BANKS.BIN size limits (mid review): BIG (229 banks: refused), MAX (228 banks: loads up to the cartridge's pages), ODD (8,193 bytes: not whole banks)
"use strict";
import { mkdirSync, writeFileSync, readFileSync, existsSync, statSync, rmSync, openSync, closeSync, ftruncateSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { testCartridge } from '../trace/scenarios-cart.mjs';
import { PROGRAMS } from '../../../tests/programs/manifest.mjs';
import { loadProgram } from '../../../tests/programs/files.mjs';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
export const CARD_DIR = ROOT + 'out/fpga/cards/';
const PATHS = ['/usr/sbin', '/sbin', '/usr/bin', '/bin', '/usr/local/bin'];
export function findTool(name) { for (const d of PATHS) if (existsSync(d + '/' + name)) return d + '/' + name; return null; }
export const TOOLS = ['mkfs.fat', 'sfdisk', 'mmd', 'mcopy', 'mdel', 'mdir', 'mshowfat'];
export const missingTools = () => TOOLS.filter((t) => !findTool(t));
const run = (tool, args, opts = {}) => execFileSync(findTool(tool), args, { encoding: 'utf8', env: { ...process.env, MTOOLS_SKIP_CHECK: '1' }, stdio: [opts.input ? 'pipe' : 'ignore', 'pipe', 'pipe'], ...opts });
const rom = (n) => ROOT + 'roms/' + n;
const SECTOR = 512, KB34 = 34000;

function volume(file, { offsetSectors = 0, fat = 32, kb = KB34 }) {
  const total = offsetSectors * SECTOR + kb * 1024;
  { const fd = openSync(file, 'w'); ftruncateSync(fd, total); closeSync(fd); }
  if (offsetSectors) { run('sfdisk', ['--quiet', file], { input: 'label: dos\nstart=' + offsetSectors + ', type=c\n' }); }
  const a = ['-F', String(fat), ...(fat === 32 ? ['-s', '1'] : []), '-n', 'BOOTTEST'];
  if (offsetSectors) a.push('--offset', String(offsetSectors));
  a.push(file, String(kb));
  run('mkfs.fat', a);
  return offsetSectors ? file + '@@' + offsetSectors * SECTOR : file;
}
const md = (img, dir) => run('mmd', ['-i', img, '::' + dir]);
const cp = (img, src, dst) => run('mcopy', ['-i', img, src, '::' + dst]);
const putText = (img, tmp, dst, text) => { writeFileSync(tmp, text); cp(img, tmp, dst); };
const freeBytes = (img) => { const o = run('mdir', ['-i', img, '::/']); const m = /([\d ,.]+) bytes free/.exec(o); return Number(m[1].replace(/\D/g, '')); };

// each recipe: (img path, spec string -> list of [source file, dest]) built by name
const RECIPES = {
  C1: { fat32: true, files: [] },
  C9: { blank: true },
  C3: { fat32: true, folders12: true },
  C4: { fat32: true, files: [['ROMS/LEAPV2/HOME.ROM', rom('leap-0.rom')], ['ROMS/LEAPV2/EXROM.ROM', rom('leap-1.rom')], ['ROMS/LEAPV2/NAME.TXT', 'Leap V2 (MIT)']] },
  C5: { fat16: true, files: [['ROMS/LEAPV2/HOME.ROM', rom('leap-0.rom')], ['ROMS/LEAPV2/EXROM.ROM', rom('leap-1.rom')], ['ROMS/LEAPV2/NAME.TXT', 'Leap V2 (MIT)']] },
  CL: { fat32: true, files: [['ROMS/LEAPV2/HOME.ROM', rom('leap-0.rom')], ['ROMS/LEAPV2/EXROM.ROM', rom('leap-1.rom')], ['ROMS/LEAPV2/NAME.TXT', 'Leap V2 (MIT)'], ['ROMS/DEFAULT.TXT', 'leapv2']] },
  C2: { fat32: true, mbr: true },
  // RS: the stock ROM as a set. K1: CLASSIC alone. K2: CLASSIC, CLASSICX (banks only) and LEAPV2. K3: CLASSIC with one byte of the EXROM changed. K4: CLASSIC without EXROM.ROM
  K1: { fat32: true, files: [['ROMS/CLASSIC/HOME.ROM', rom('ts2068-0.rom')], ['ROMS/CLASSIC/EXROM.ROM', rom('ts2068-1.rom')]] },
  K2: { fat32: true, files: [['ROMS/CLASSIC/HOME.ROM', rom('ts2068-0.rom')], ['ROMS/CLASSIC/EXROM.ROM', rom('ts2068-1.rom')], ['ROMS/CLASSICX/BANKS.BIN', rom('commands.bin')], ['ROMS/LEAPV2/HOME.ROM', rom('leap-0.rom')], ['ROMS/LEAPV2/EXROM.ROM', rom('leap-1.rom')], ['ROMS/LEAPV2/NAME.TXT', 'Leap V2 (MIT)']] },
  K3: { fat32: true, badEx: true, files: [['ROMS/CLASSIC/HOME.ROM', rom('ts2068-0.rom')]] },
  K5: { fat16: true, files: [['ROMS/CLASSIC/HOME.ROM', rom('ts2068-0.rom')], ['ROMS/CLASSIC/EXROM.ROM', rom('ts2068-1.rom')]] },
  K4: { fat32: true, files: [['ROMS/CLASSIC/HOME.ROM', rom('ts2068-0.rom')], ['ROMS/CLASSICX/BANKS.BIN', rom('commands.bin')], ['ROMS/LEAPV2/HOME.ROM', rom('leap-0.rom')], ['ROMS/LEAPV2/EXROM.ROM', rom('leap-1.rom')]] },
  C6: { fat32: true, banksLimits: true },
  T0: { fat32: true, taps: [], files: [['ROMS/CLASSIC/HOME.ROM', rom('ts2068-0.rom')], ['ROMS/CLASSIC/EXROM.ROM', rom('ts2068-1.rom')], ['TAPES/NOTE.TXT', 'no tapes']] },
  T1: { fat32: true, taps: [['CONNECT', 700]], files: [['ROMS/CLASSIC/HOME.ROM', rom('ts2068-0.rom')], ['ROMS/CLASSIC/EXROM.ROM', rom('ts2068-1.rom')], ['TAPES/NOTE.TXT', 'x']] },
  T9: { fat32: true, taps: Array.from({ length: 9 }, (_, i) => ['A' + (i + 1), 300 + i]), files: [['ROMS/CLASSIC/HOME.ROM', rom('ts2068-0.rom')], ['ROMS/CLASSIC/EXROM.ROM', rom('ts2068-1.rom')], ['TAPES/NOTE.TXT', 'x']] },
  T12: { fat32: true, taps: Array.from({ length: 12 }, (_, i) => ['B' + (i + 1), 500 + 511 * i]), files: [['ROMS/CLASSIC/HOME.ROM', rom('ts2068-0.rom')], ['ROMS/CLASSIC/EXROM.ROM', rom('ts2068-1.rom')], ['TAPES/NOTE.TXT', 'x']] },
  TL: { fat32: true, taps: [['HUGE', 1048577], ['FULL', 1048576]], files: [['ROMS/CLASSIC/HOME.ROM', rom('ts2068-0.rom')], ['ROMS/CLASSIC/EXROM.ROM', rom('ts2068-1.rom')], ['TAPES/NOTE.TXT', 'x']] },
  T5: { fat16: true, taps: [['CONNECT', 700], ['FLIP', 1024]], files: [['ROMS/CLASSIC/HOME.ROM', rom('ts2068-0.rom')], ['ROMS/CLASSIC/EXROM.ROM', rom('ts2068-1.rom')], ['TAPES/NOTE.TXT', 'x']] },
  // the menu's widest screen: nine sets with long names (cut with ".."), and a DEFAULT.TXT naming one of them, so the countdown line is at its longest
  C7: { fat32: true, files: [...Array.from({ length: 9 }, (_, i) => ['ROMS/SET' + (i + 1) + '/BANKS.BIN', rom('commands.bin')]),
    ...['A very long name of a ROM set', 'Leap V2 (MIT)', 'Another name that runs past it', 'Exactly twenty-six letters', 'Twenty-seven letters here!!', 'Short', 'Words and a space at the end ok', 'Nine', 'The last of the nine sets here'].map((n, i) => ['ROMS/SET' + (i + 1) + '/NAME.TXT', n]), ['ROMS/DEFAULT.TXT', 'set1']] },
  // F10 part 7: the same LEAPV2 set with a SPEED.TXT of 1, 2, 4, 8, x (anything else) and none (card S0), for the ceiling and the boot's T-states
  S1: { fat32: true, files: [['ROMS/LEAPV2/HOME.ROM', rom('leap-0.rom')], ['ROMS/LEAPV2/EXROM.ROM', rom('leap-1.rom')], ['ROMS/LEAPV2/NAME.TXT', 'Leap V2 (MIT)'], ['ROMS/LEAPV2/SPEED.TXT', '1']] },
  S2: { fat32: true, files: [['ROMS/LEAPV2/HOME.ROM', rom('leap-0.rom')], ['ROMS/LEAPV2/EXROM.ROM', rom('leap-1.rom')], ['ROMS/LEAPV2/NAME.TXT', 'Leap V2 (MIT)'], ['ROMS/LEAPV2/SPEED.TXT', '2']] },
  S4: { fat32: true, files: [['ROMS/LEAPV2/HOME.ROM', rom('leap-0.rom')], ['ROMS/LEAPV2/EXROM.ROM', rom('leap-1.rom')], ['ROMS/LEAPV2/NAME.TXT', 'Leap V2 (MIT)'], ['ROMS/LEAPV2/SPEED.TXT', '4']] },
  S8: { fat32: true, files: [['ROMS/LEAPV2/HOME.ROM', rom('leap-0.rom')], ['ROMS/LEAPV2/EXROM.ROM', rom('leap-1.rom')], ['ROMS/LEAPV2/NAME.TXT', 'Leap V2 (MIT)'], ['ROMS/LEAPV2/SPEED.TXT', '8']] },
  Sx: { fat32: true, files: [['ROMS/LEAPV2/HOME.ROM', rom('leap-0.rom')], ['ROMS/LEAPV2/EXROM.ROM', rom('leap-1.rom')], ['ROMS/LEAPV2/NAME.TXT', 'Leap V2 (MIT)'], ['ROMS/LEAPV2/SPEED.TXT', 'x']] },
  S0: { fat32: true, files: [['ROMS/LEAPV2/HOME.ROM', rom('leap-0.rom')], ['ROMS/LEAPV2/EXROM.ROM', rom('leap-1.rom')], ['ROMS/LEAPV2/NAME.TXT', 'Leap V2 (MIT)']] },
};
// the .DCK files of the cartridge cards: what a name in a recipe's carts list holds
const head = (bank, ...kinds) => Buffer.from([bank, ...Array.from({ length: 8 }, (_, c) => kinds[c] ?? 0)]);
export function cartFile(what) {
  if (what === 'own') return readFileSync(ROOT + 'demos/cart-test.dck');
  if (what === 'pages') return Buffer.from(testCartridge());
  if (what === 'short') return Buffer.concat([head(0, 2), Buffer.alloc(8191)]);            // a page one byte short
  if (what === 'head') return head(0, 1).subarray(0, 5);                                   // half a block's head
  if (what === 'tail') return Buffer.concat([head(0, 1), head(254, 1).subarray(0, 8)]);    // a good block, then one a byte short
  if (what === 'bank') return head(7, 1);
  if (what === 'type') return head(0, 1, 4);
  if (what === 'empty') return Buffer.alloc(0);
  if (what === 'home') return Buffer.concat([head(0, 0, 0, 0, 0, 1), head(255, 0, 0, 2), Buffer.alloc(8192, 1)]);
  return Buffer.from(loadProgram(PROGRAMS.find((p) => p.id === what)));
}
export const FIVE = ['cart-flight', 'cart-chess', 'cart-toolkit', 'cart-budgeter', 'cart-mterm'];
const CLASSIC = [['ROMS/CLASSIC/HOME.ROM', rom('ts2068-0.rom')], ['ROMS/CLASSIC/EXROM.ROM', rom('ts2068-1.rom')], ['CARTS/NOTE.TXT', 'x']];
RECIPES.G0 = { fat32: true, files: CLASSIC };
RECIPES.G1 = { fat32: true, taps: [['CONNECT', 700]], carts: [['TEST', 'own'], ['PAGES', 'pages'], ['SHORT', 'short'], ['HEAD', 'head'], ['TAIL', 'tail'], ['BANK', 'bank'], ['TYPE', 'type'], ['HOMEPG', 'home'], ['EMPTY', 'empty']],
  files: [...CLASSIC, ['TAPES/NOTE.TXT', 'x'], ['ROMS/LEAPV2/HOME.ROM', rom('leap-0.rom')], ['ROMS/LEAPV2/EXROM.ROM', rom('leap-1.rom')]] };
RECIPES.G2 = { fat16: true, carts: Array.from({ length: 11 }, (_, i) => ['K' + (i + 1), i === 10 ? 'own' : 'type']), files: CLASSIC };
RECIPES.G3 = { fat32: true, carts: [['TEST', 'own']], files: CLASSIC };
RECIPES.G4 = { fat32: true, carts: [['TEST', 'own']], files: [['ROMS/LEAPV2/HOME.ROM', rom('leap-0.rom')], ['ROMS/LEAPV2/EXROM.ROM', rom('leap-1.rom')], ['CARTS/NOTE.TXT', 'x']] };      // no ROMS/CLASSIC: a cartridge cannot start
RECIPES.G5 = { fat32: true, carts: FIVE.map((id) => [id.slice(5, 13).toUpperCase(), id]), files: CLASSIC };

// the bytes of a BANKS.BIN of n bytes for C6: every 8K bank different, so a bank written at the wrong place is seen
export const banksBytes = (n) => { const b = Buffer.alloc(n); for (let i = 0; i < n; i++) b[i] = (i * 7 + (i >> 13) * 31 + (i >> 9)) & 255; return b; };
function inputsKey(name) {
  const h = createHash('sha256'); h.update(JSON.stringify(RECIPES[name])); h.update('v4');
  for (const f of ['ts2068-0.rom', 'ts2068-1.rom', 'leap-0.rom', 'leap-1.rom', 'commands.bin', 'leapnext-0.rom', 'leapnext-1.rom', 'leapnext-banks.bin']) h.update(readFileSync(rom(f)));
  h.update(readFileSync(fileURLToPath(import.meta.url)));
  for (const [, what] of (RECIPES[name].carts ?? [])) h.update(cartFile(what));
  return h.digest('hex');
}
export function makeCard(name) {
  mkdirSync(CARD_DIR, { recursive: true });
  const file = CARD_DIR + name + '.img', keyf = CARD_DIR + name + '.key';
  const key = inputsKey(name);
  if (existsSync(file) && existsSync(keyf) && readFileSync(keyf, 'utf8') === key) return file;
  rmSync(keyf, { force: true });
  const r = RECIPES[name], tmp = CARD_DIR + 'tmp.txt';
  if (r.blank) { const fd = openSync(file, 'w'); ftruncateSync(fd, 1 << 20); closeSync(fd); writeFileSync(keyf, key); return file; }
  const img = volume(file, { offsetSectors: r.mbr ? 2048 : 0, fat: r.fat16 ? 16 : 32, kb: r.fat16 ? 65536 : KB34 });
  if (r.files) {
    const dirs = new Set();
    for (const [dst] of r.files) { const parts = dst.split('/'); parts.pop(); let p = ''; for (const d of parts) { p += (p ? '/' : '') + d; if (!dirs.has(p)) { md(img, p); dirs.add(p); } } }
    for (const [dst, src] of r.files) { if (src.startsWith('/')) cp(img, src, dst); else putText(img, tmp, dst, src); }
  }
  for (const [n, what] of (r.carts ?? [])) { writeFileSync(tmp, cartFile(what)); cp(img, tmp, 'CARTS/' + n + '.DCK'); }
  for (const [n, size] of (r.taps ?? [])) { writeFileSync(tmp, banksBytes(size)); cp(img, tmp, 'TAPES/' + n + '.TAP'); }
  if (r.badEx) { const x = Buffer.from(readFileSync(rom('ts2068-1.rom'))); x[0x00FC] ^= 1; writeFileSync(tmp, x); cp(img, tmp, 'ROMS/CLASSIC/EXROM.ROM'); }
  if (r.folders12) { md(img, 'ROMS'); for (let i = 1; i <= 12; i++) { const n = 'S' + String(i).padStart(2, '0'); md(img, 'ROMS/' + n); const b = Buffer.alloc(8192, i); writeFileSync(tmp, b); cp(img, tmp, 'ROMS/' + n + '/BANKS.BIN'); } }
  if (r.banksLimits) {
    md(img, 'ROMS');
    for (const [dir, n] of [['BIG', 229 * 8192], ['MAX', 228 * 8192], ['ODD', 8193]]) { md(img, 'ROMS/' + dir); writeFileSync(tmp, banksBytes(n)); cp(img, tmp, 'ROMS/' + dir + '/BANKS.BIN'); }
  }
  if (r.mbr) {
    md(img, 'ROMS');
    md(img, 'ROMS/BADHOME'); writeFileSync(tmp, readFileSync(rom('leap-0.rom')).subarray(0, 16383)); cp(img, tmp, 'ROMS/BADHOME/HOME.ROM');
    md(img, 'ROMS/CLASSICX'); cp(img, rom('commands.bin'), 'ROMS/CLASSICX/BANKS.BIN'); putText(img, tmp, 'ROMS/CLASSICX/NEEDS.TXT', 'COMMANDS');
    md(img, 'ROMS/EMPTY'); putText(img, tmp, 'ROMS/EMPTY/NAME.TXT', 'EMPTY SET');
    md(img, 'ROMS/LEAPV2'); cp(img, rom('leap-0.rom'), 'ROMS/LEAPV2/HOME.ROM'); cp(img, rom('leap-1.rom'), 'ROMS/LEAPV2/EXROM.ROM'); putText(img, tmp, 'ROMS/LEAPV2/NAME.TXT', 'Leap V2 (MIT)');
    putText(img, tmp, 'ROMS/DEFAULT.TXT', 'leapv2');
    md(img, 'ROMS/LNXTEST'); cp(img, rom('leapnext-0.rom'), 'ROMS/LNXTEST/HOME.ROM'); cp(img, rom('leapnext-1.rom'), 'ROMS/LNXTEST/EXROM.ROM');
    // BANKS.BIN last and fragmented: a 20-cluster hole, then a filler that leaves 100 free clusters, then the hole is freed
    writeFileSync(tmp, Buffer.alloc(10240, 0x55)); cp(img, tmp, 'HOLE.BIN');
    const free = freeBytes(img), fill = free - 100 * SECTOR;
    if (fill < 0 || fill % SECTOR) throw new Error('the card recipe: free bytes ' + free + ' do not allow a filler');
    writeFileSync(tmp, Buffer.alloc(fill, 0xAA)); cp(img, tmp, 'FILL.BIN');
    run('mdel', ['-i', img, '::HOLE.BIN']);
    cp(img, rom('leapnext-banks.bin'), 'ROMS/LNXTEST/BANKS.BIN');
    const chain = run('mshowfat', ['-i', img, '::ROMS/LNXTEST/BANKS.BIN']);
    if ((chain.match(/</g) || []).length < 2) throw new Error('not fragmented: ' + chain.slice(0, 200));
    writeFileSync(CARD_DIR + 'C2.chain.txt', chain);
  }
  rmSync(tmp, { force: true });
  writeFileSync(keyf, key);
  return file;
}
export const fragmentRuns = (name = 'C2') => (readFileSync(CARD_DIR + name + '.chain.txt', 'utf8').match(/</g) || []).length;

// F7 part 6 (unit fpga-card): a FAT32 volume (34,000 KB, no partition table) with the folder DIR/ROMS copied in whole by `mcopy -s` (a system tool), image out/fpga/cards/NAME.img
export function makeCardFromDir(name, dir) {
  mkdirSync(CARD_DIR, { recursive: true });
  const file = CARD_DIR + name + '.img';
  volume(file, { offsetSectors: 0, fat: 32, kb: KB34 });
  run('mcopy', ['-s', '-i', file, dir + '/ROMS', '::']);
  if (existsSync(dir + '/FILES')) run('mcopy', ['-s', '-i', file, dir + '/FILES', '::']);
  return file;
}
