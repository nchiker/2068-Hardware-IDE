// Ours (storage step A, fpga/STORAGE_REDESIGN.md 7), MIT. The whole path once: the board machine (RTL, with ts_romctl's SPI master), the real storage program in bank 2 and the SD card model load one file,
// FILES/HELLO.TAP, at 1x and at 8x. Then a second program saves FILES/SAVE.BIN, at 1x and at 8x: the sectors the card model took are put on a copy of the card, which must pass fsck.fat and hold both files.
// Results are compared (the bytes, the status, the interrupts counted), not ticks. Exit 77 when a needed tool is missing.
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
console.log((failed ? failed + ' failed' : '0 failed') + ' in ' + sec());
process.exit(failed ? 1 : 0);
