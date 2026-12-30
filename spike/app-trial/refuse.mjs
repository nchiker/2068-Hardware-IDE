// Throwaway: the loader refuses a bad file and writes nothing.  node spike/app-trial/refuse.mjs
"use strict";
import { boot, toEntry, LN } from './lib.mjs';
import { save } from './trial.mjs';
import { fileOf, load } from './z80.mjs';

const { createMemoryDisk } = await import(LN + '/vendor/hw-core/core/storage-part.js');
const good = fileOf(save(toEntry(boot(0x5A), ['PRINT "x"'])));
const change = (at, v) => { const f = Buffer.from(good); f[at] = v; return f; };
const bad = [['no file', null, 1], ['not an app', change(0, 0x58), 2], ['another memory size', change(4, 64), 3], ['another build', change(6, good[6] ^ 1), 4],
  ['cut short', good.subarray(0, good.length - 1), 2], ['header only', good.subarray(0, 7), 2]];
let failed = 0;
for (const [name, file, want] of bad) {
  const disk = createMemoryDisk({}), t = toEntry(boot(0xA7, disk), ['REM x']);
  if (file) disk.put('APP.APP', file);
  const cells = Buffer.from(t.m.memory.ram.subarray(0xE000, 0xF800)), banks = Buffer.from(t.banks);
  const r = load(t);
  const untouched = cells.equals(Buffer.from(t.m.memory.ram.subarray(0xE000, 0xF800))) && banks.equals(Buffer.from(t.banks));
  const ok = r.refused === want && untouched;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: ${JSON.stringify(r)}${untouched ? '' : ', memory was written'}`);
}
// a bank number out of range is found part way: the cells are written, the bank is not
{
  const disk = createMemoryDisk({}), t = toEntry(boot(0xA7, disk), ['REM x']);
  disk.put('APP.APP', change(10 + 0x1800, 223));
  const bank = Buffer.from(t.banks.subarray(223 * 0x2000, 224 * 0x2000));
  const r = load(t), ok = r.refused === 5 && bank.equals(Buffer.from(t.banks.subarray(223 * 0x2000, 224 * 0x2000)));
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} bank number out of range: ${JSON.stringify(r)}`);
}
process.exitCode = failed ? 1 : 0;
