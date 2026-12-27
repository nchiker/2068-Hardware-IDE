// Ours (storage step A, fpga/STORAGE_REDESIGN.md 7), MIT. The whole path once: the board machine (RTL, with ts_romctl's SPI master), the real storage program in bank 2 and the SD card model load one file,
// FILES/HELLO.TAP, at 1x and at 8x. Then a second program saves FILES/SAVE.BIN, at 1x and at 8x: the sectors the card model took are put on a copy of the card, which must pass fsck.fat and hold both files.
// Results are compared (the bytes, the status, the interrupts counted), not ticks. Exit 77 when a needed tool is missing.
// The third part is the RAM disk m: at 1x and 8x, with two planted faults.
//   node tests/fpga-store-load.mjs
"use strict";
import { mkdirSync, writeFileSync, readFileSync, rmSync, openSync, ftruncateSync, closeSync, writeSync, copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), RUN = ROOT + 'out/fpga/store/load/';
const { toolsOk } = await import('../fpga/sim/t80/lib.mjs');
if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
for (const t of ['mkfs.fat', 'mmd', 'mcopy', 'fsck.fat']) if (spawnSync('which', [t]).status !== 0) { console.log('NOT RUN: ' + t + ' not found'); process.exit(77); }
const { buildBoardMachine } = await import('../fpga/sim/board/machine_build.mjs');
const { trace } = await import('../fpga/sim/trace/js-trace.mjs');
const { buildStore } = await import('../fpga/build/store.mjs');
mkdirSync(RUN, { recursive: true });
let failed = 0; const fail = (m) => { failed++; console.log('FAIL: ' + m); };
const t0 = Date.now(), sec = () => Math.round((Date.now() - t0) / 1000) + ' s';

const want = Buffer.from(Uint8Array.from({ length: 1300 }, (_, i) => (i * 13 + 5 + (i >> 8) * 7) & 255));
const img = RUN + 'card.img', run = (cmd, args) => { const r = spawnSync(cmd, args, { encoding: 'utf8' }); if (r.status !== 0) throw new Error(cmd + ' ' + args.join(' ') + ': ' + r.stderr); };
rmSync(img, { force: true }); const fd = openSync(img, 'w'); ftruncateSync(fd, 34000 * 1024); closeSync(fd);
run('mkfs.fat', ['-F', '32', '-s', '1', img, '34000']); run('mmd', ['-i', img, '::/FILES']);
writeFileSync(RUN + 'HELLO.TAP', want); run('mcopy', ['-i', img, RUN + 'HELLO.TAP', '::/FILES/HELLO.TAP']);
const stor = buildStore().bin, cmd = readFileSync(ROOT + 'roms/commands.bin'), b2 = Buffer.alloc(0x1F8000 + stor.length);
cmd.copy(b2, 0x10000); stor.copy(b2, 0x1F8000); writeFileSync(RUN + 'bank2.bin', b2);

const bench = await buildBoardMachine({ ram: 'sdram', card: true, log: console.log });
console.log('bench built, ' + sec());
const FRAMES = +(process.argv[2] ?? 12), SAVE_FRAMES = +(process.argv[3] ?? 40), CARD_BUSY = 2000;      // busy after each write, in bytes on SPI: about 2 ms
for (const speed of [1, 8]) {
  const js = RUN + 'js-' + speed, out = RUN + 'hdl-' + speed, name = speed === 1 ? 'store-load' : 'store-load@' + speed;
  trace(name, FRAMES, js, { stops: 'after', ticks: true });
  const b = spawnSync(bench.exe, [js, out, '--hdl-ports', 'F4,FF,odd,even', '--mach-edge', '0', '--banks', '5', '--mem', '1', '--dma', '1', '--bank2', RUN + 'bank2.bin', '--speed', String(speed), '--stor', '--visit-every', '0', '--card', img], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26, timeout: 900000 });
  if (b.status !== 0) { fail(speed + 'x: the bench exited ' + b.status + ': ' + (b.stdout + b.stderr).slice(-600)); continue; }
  const ram = readFileSync(out + '.ramend'), at = (a) => ram.length - 49152 + a - 0x4000, st = [...ram.subarray(at(0x9F00), at(0x9F05))], got = ram.subarray(at(0xA000), at(0xA000) + want.length);
  let same = 0; while (same < want.length && got[same] === want[same]) same++;
  const visits = /^VISITS (\d+) max (\d+)/m.exec(b.stdout), card = /^CARD reads (\d+) writes (\d+)/m.exec(b.stdout), end = st[3] | (st[4] << 8);
  console.log(speed + 'x: done ' + st[0] + ', error ' + st[2] + ', ' + same + ' of ' + want.length + ' bytes equal, end $' + end.toString(16) + ', ' + st[1] + ' interrupts, ' + visits?.[1] + ' visits (longest ' + visits?.[2] + ' ticks), card ' + card?.[1] + ' reads ' + card?.[2] + ' writes, ' + sec());
  if (st[0] !== 1 || st[2] !== 0 || same !== want.length || end !== 0xA000 + want.length) fail(speed + 'x: the file did not load');
  if (+card?.[2] !== 0) fail(speed + 'x: the card was written');
}
// the save: the same card, written to by the board
for (const speed of [1, 8]) {
  const js = RUN + 'js-save-' + speed, out = RUN + 'hdl-save-' + speed, name = speed === 1 ? 'store-save' : 'store-save@' + speed, label = 'save ' + speed + 'x';
  trace(name, SAVE_FRAMES, js, { stops: 'after', ticks: true });
  const b = spawnSync(bench.exe, [js, out, '--hdl-ports', 'F4,FF,odd,even', '--mach-edge', '0', '--banks', '5', '--mem', '1', '--dma', '1', '--bank2', RUN + 'bank2.bin', '--speed', String(speed), '--stor', '--visit-every', '0', '--card', img, '--card-busy', String(CARD_BUSY), '--card-out', out + '.sectors'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26, timeout: 1800000 });
  if (b.status !== 0) { fail(label + ': the bench exited ' + b.status + ': ' + (b.stdout + b.stderr).slice(-600)); continue; }
  const ram = readFileSync(out + '.ramend'), at = (a) => ram.length - 49152 + a - 0x4000, st = [...ram.subarray(at(0x9F00), at(0x9F05))];
  const visits = /^VISITS (\d+) max (\d+)/m.exec(b.stdout), card = /^CARD reads (\d+) writes (\d+)/m.exec(b.stdout);
  console.log(label + ': done ' + st[0] + ', error ' + st[2] + ', ' + st[1] + ' interrupts, ' + visits?.[1] + ' visits (longest ' + visits?.[2] + ' ticks), card ' + card?.[1] + ' reads ' + card?.[2] + ' writes, ' + sec());
  if (st[0] !== 1 || st[2] !== 0) fail(label + ': the program did not finish without an error');
  const after = RUN + 'after-' + speed + '.img', sectors = readFileSync(out + '.sectors');
  copyFileSync(img, after); const afd = openSync(after, 'r+'); for (let o = 0; o + 516 <= sectors.length; o += 516) writeSync(afd, sectors, o + 4, 512, sectors.readUInt32LE(o) * 512); closeSync(afd);
  const f = spawnSync('fsck.fat', ['-n', after], { encoding: 'utf8' });
  if (f.status !== 0 || /differ|orphan|Reclaim|unused|Free cluster summary/i.test(f.stdout)) fail(label + ': fsck: ' + (f.stdout + f.stderr).trim().split('\n').slice(1, 8).join(' | '));
  for (const file of ['SAVE.BIN', 'HELLO.TAP']) {
    const to = RUN + 'back-' + file; rmSync(to, { force: true });
    const r = spawnSync('mcopy', ['-n', '-i', after, '::/FILES/' + file, to], { encoding: 'utf8' });
    if (r.status !== 0 || !readFileSync(to).equals(want)) fail(label + ': ' + file + ' on the card is not what was saved');
  }
}
// the RAM disk m: (fpga/RAMDISK_HIT_DESIGN.md 1.6): format, write and read back through ts_mem, the SDRAM port and its model; the 2068's RAM unchanged, the file in bank 0. The program is built with WINPROBE (it
// also writes through page 2, which the guard must keep off the 2068's RAM). Then two planted faults, each of which must be found: the page guard off; m: in the wrong bank.
const winb2 = Buffer.from(b2), probe = buildStore({ name: 'STORAGE-winprobe', defines: ['NET', 'WINPROBE'] }).bin;
const ramBank2 = RUN + 'bank2-ram.bin', full = Buffer.alloc(0x1F8000 + probe.length); winb2.copy(full, 0, 0, 0x1F8000); probe.copy(full, 0x1F8000); writeFileSync(ramBank2, full);
const RAM_FRAMES = +(process.argv[4] ?? 30);
function ramRun(exe, speed, tag) {
  const js = RUN + 'js-ram-' + speed, out = RUN + 'hdl-ram-' + tag, name = speed === 1 ? 'store-ram' : 'store-ram@' + speed, bad = [];
  trace(name, RAM_FRAMES, js, { stops: 'after', ticks: true });
  const b = spawnSync(exe, [js, out, '--hdl-ports', 'F4,FF,odd,even', '--mach-edge', '0', '--banks', '5', '--mem', '1', '--dma', '1', '--bank2', ramBank2, '--speed', String(speed), '--stor', '--visit-every', '0', '--card', img, '--bank0-out', out + '.bank0'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26, timeout: 900000 });
  if (b.status !== 0) return ['the bench exited ' + b.status + ': ' + (b.stdout + b.stderr).slice(-600)];
  const ram = readFileSync(out + '.ramend'), at = (a) => ram.length - 49152 + a - 0x4000, st = [...ram.subarray(at(0x9F00), at(0x9F03))], got = ram.subarray(at(0xB000), at(0xB000) + want.length);
  const visits = /^VISITS (\d+) max (\d+)/m.exec(b.stdout), card = /^CARD reads (\d+) writes (\d+)/m.exec(b.stdout);
  console.log('m: ' + tag + ': done ' + st[0] + ', error ' + st[2] + ', ' + st[1] + ' interrupts, ' + visits?.[1] + ' visits (longest ' + visits?.[2] + ' ticks), ' + sec());
  if (st[0] !== 1 || st[2] !== 0) bad.push('the program did not finish without an error');
  if (!got.equals(want)) bad.push('what was read back is not what was saved');
  let changed = 0; for (let i = 0; i < 16384; i++) if (ram[at(0xC000) + i] !== ((i * 7 + 1 + (i >> 8)) & 255)) changed++;
  if (changed) bad.push("the 2068's RAM changed (" + changed + ' bytes of $C000-$FFFF)');
  if (+card?.[2] !== 0) bad.push('the card was written');
  const bank0 = readFileSync(out + '.bank0'), data = bank0.subarray(0x4000);
  if (bank0.toString('latin1', 0x2000, 0x2004) !== 'RMD1') bad.push("no m: head in bank 0's page 127");
  let found = -1; for (let o = 0; o + 256 <= data.length; o += 256) if (data.subarray(o, o + 256).equals(want.subarray(0, 256))) { found = o; break; }
  if (found < 0) bad.push("the file's first block is not in bank 0 from $100000");
  return bad;
}
for (const speed of [1, 8]) for (const m of ramRun(bench.exe, speed, speed + 'x')) fail('m: ' + speed + 'x: ' + m);
for (const [plant, sign] of [['PLANT_RAM_NOGUARD', /RAM changed/], ['PLANT_RAM_BANK', /bank 0/]]) {
  const p = await buildBoardMachine({ ram: 'sdram', card: true, plant, log: console.log });
  const bad = ramRun(p.exe, 1, plant);
  if (!bad.some((m) => sign.test(m))) fail(plant + ' was not found' + (bad.length ? ': ' + bad.join('; ') : ''));
  else console.log(plant + ' found: ' + bad.join('; '));
}
console.log((failed ? failed + ' failed' : '0 failed') + ' in ' + sec());
process.exit(failed ? 1 : 0);
