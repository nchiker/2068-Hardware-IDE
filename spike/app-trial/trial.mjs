// Throwaway (docs/APP_FILES_PLAN.md step 1a): is the region list right? Save at the entry point, restore into a second
// machine with different junk, run, and compare with an ordinary RUN. The program goes through a file on c: and
// loader.asm puts it back.
//   node spike/app-trial/trial.mjs [name ...]     DROP=code|cells  leaves a region out (the control)
//   OLD=1: the second machine holds a large old program     ZERO=1: its source banks are zeroed, not junk
//   FIXERR=1 (with ZERO=1): its ROM no longer loads the failing source line after a run-time error
"use strict";
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { H, SY, S, BANK, LN, boot, toEntry, finish } from './lib.mjs';
import { CASES } from './cases.mjs';
import { fileOf, load } from './z80.mjs';

const { createMemoryDisk } = await import(LN + '/vendor/hw-core/core/storage-part.js');

const { chain } = await import(LN + '/tools/srcstore.mjs');
const CELLS = [0xE000, 0xF800];                  // the fixed cells; the machine stack above is left alone
const banksFitted = 224, SHIM = 223;
const DROP = process.env.DROP ?? '';

// The rule a Z80 could follow: every bank the manager says is claimed, but not the program's source or the shim's copy.
export function save(t) {
  const ram = t.m.memory.ram, src = new Set(chain(t.m, S).banks), list = [];
  for (let b = 0; b < banksFitted; b++) {
    const free = (ram[S('MGR_BITMAP') + (b >> 3)] >> (b & 7)) & 1;
    if (!free && !src.has(b) && b !== SHIM && b !== 217 && b !== 218)   list.push({ bank: b, bytes: t.banks.slice(b * BANK, (b + 1) * BANK) }); // not 217, 218: the data windows are not needed
  }
  return { cells: ram.slice(...CELLS), banks: list };
}

// Puts the file on the second machine's c: and runs the loader. DROP puts the second machine's own bytes in the file.
export function restore(t, image) {
  const own = {
    cells: DROP === 'cells' ? t.m.memory.ram.slice(...CELLS) : image.cells,
    banks: DROP === 'code' ? image.banks.map(({ bank }) => ({ bank, bytes: t.banks.slice(bank * BANK, (bank + 1) * BANK) })) : image.banks,
  };
  const bottom = image.cells[S('RT_BOT') - CELLS[0]] | (image.cells[S('RT_BOT') - CELLS[0] + 1] << 8);
  if (bottom < 0xC400) throw new Error('the tables would reach the loader: RT_BOT ' + bottom.toString(16));
  t.disk.put('APP.APP', fileOf(own));
  const r = load(t);
  if (r.refused !== undefined) throw new Error('refused: ' + r.refused);
  t.loadTicks = r.ticks;
}

// The screen's text where it can be read as text, and always a hash of the picture and its colours.
function seen(t, rows) {
  const v = t.m.added.video; v.freeAt(t.m.bus.ticks);
  // only the pixels the mode shows: the rest of the picture's 192K is never drawn and keeps whatever was there
  const width = v.mode >= 3 ? 512 : 256, height = v.mode >= 5 ? 384 : 192, shown = width * height / (v.mode % 2 ? 2 : 1);
  const h = createHash('sha256').update(v.ram.subarray(v.drawn * 196608, v.drawn * 196608 + shown));
  for (let i = 0; i < 256; i++) h.update(String(v.colour(i)));
  return { mode: v.mode, picture: h.digest('hex').slice(0, 12), rows };
}

function ordinary(c) {
  const t = boot(0x5A);
  t.F.setProgram(c.lines);
  t.F.type('RUN');
  return seen(t, t.F.rows().filter(Boolean).join(' | '));
}

// bytes left after dropping trailing zeros from each region: a floor for the file's size
const packed = (image) => [image.cells, ...image.banks.map((x) => x.bytes)].reduce((n, r) => { let e = r.length; while (e && !r[e - 1]) e--; return n + e; }, 0);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
const only = process.argv.slice(2);
let failed = 0;
for (const c of CASES.filter((x) => !only.length || only.includes(x.name))) {
  try {
    const want = ordinary(c);
    if (c.expect && !want.rows.includes(c.expect)) throw new Error(`the ordinary RUN printed "${want.rows}", expected "${c.expect}"`);
    const a = toEntry(boot(0x5A), c.lines), image = save(a);
    const disk = createMemoryDisk({}), b = toEntry(boot(0xA7, disk, process.env.FIXERR), process.env.OLD ? CASES.find((x) => x.name === 'many-banks').lines : ['REM x']);
    b.disk = disk;
    b.m.memory.ram.fill(0xB7, 0xA320, 0xE000);   // the run-time tables' area: a cold start on the board does not clear it
    const old = chain(b.m, S).banks;           // the second machine's own program text: junk, so nothing can lean on source
    restore(b, image);
    for (const n of old) if (!image.banks.some((x) => x.bank === n)) b.banks.fill(process.env.ZERO ? 0 : 0xC3, n * BANK, (n + 1) * BANK);
    const got = seen((finish(b), b), b.F.rows().filter(Boolean).join(' | '));
    const same = got.mode === want.mode && got.picture === want.picture && got.rows === want.rows;
    if (!same) failed++;
    console.log(`${same ? 'PASS' : 'FAIL'} ${c.name}: ${packed(image)} bytes used of ${image.cells.length + image.banks.length * BANK}, ${image.banks.length} banks [${image.banks.map((x) => x.bank)}]` +
      (b.loadTicks ? `, loaded in ${(b.loadTicks / 469504 / 60.1145).toFixed(2)} s at 1x` : '') +
      (same ? ` "${want.rows.slice(0, 60)}"` : `\n  ordinary ${JSON.stringify(want)}\n  restored ${JSON.stringify(got)}`));
  } catch (e) { failed++; console.log(`FAIL ${c.name}: ${e.message.slice(0, 300)}`); }
}
console.log(failed ? `${failed} failed` : 'all passed');
process.exitCode = failed ? 1 : 0;
}
