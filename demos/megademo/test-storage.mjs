#!/usr/bin/env node
// The loader against the REAL storage program: its Z80 code on core/z80.js, its $C0-$CF answered by fpga/store's
// program over a model of ts_store.v's ports (fpga/sim/store/bench.mjs), on a FAT card made by mkfs.fat and mcopy.
// Added to that, the rule of the board's ts_store.v that the lab does not have: a command written while one is still
// running is dropped, unless it is ABORT (here a command runs for the next few looks at the status).
//   node demos/megademo/test-storage.mjs [--loader file.bin]      (needs sjasmplus, mkfs.fat, mmd, mcopy)
"use strict";
import { mkdirSync, rmSync, openSync, ftruncateSync, closeSync, writeFileSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createZ80 } from '../../core/z80.js';
import { createStoreBench } from '../../fpga/sim/store/bench.mjs';
import { buildStore } from '../../fpga/build/store.mjs';
import { makeCard } from '../../fpga/sim/boot/boot-bench.mjs';
import { build, HERE } from './build.mjs';

for (const t of ['mkfs.fat', 'mmd', 'mcopy']) if (spawnSync('which', [t]).status !== 0) { console.log('NOT RUN: ' + t + ' not found'); process.exit(77); }
const at = process.argv.indexOf('--loader');
const made = build('sunrise'), loader = at < 0 ? made.loader.bytes : new Uint8Array(readFileSync(process.argv[at + 1]));
const DIR = HERE + 'gen/storage/', IMG = DIR + 'card.img', HOLD = 4, SENTINEL = 0x1234, FRAME_T = 58688 * 8;
mkdirSync(DIR, { recursive: true });
const run = (cmd, args) => { const r = spawnSync(cmd, args, { encoding: 'utf8' }); if (r.status !== 0) throw new Error(cmd + ': ' + r.stderr); };
rmSync(IMG, { force: true }); const fd = openSync(IMG, 'w'); ftruncateSync(fd, 34000 * 1024); closeSync(fd);
run('mkfs.fat', ['-F', '32', '-s', '1', IMG, '34000']); run('mmd', ['-i', IMG, '::/FILES']);
for (const d of made.dats) { writeFileSync(DIR + d.name, d.bytes); run('mcopy', ['-i', IMG, DIR + d.name, '::/FILES/' + d.name]); }
const prog = buildStore().bin;
let failed = 0;
const check = (ok, what) => { if (!ok) { failed++; console.log('FAIL: ' + what); } };

// one machine with one card: storage's state lasts from one run of the loader to the next, as on the board
function machine() {
  const card = makeCard({ image: IMG }), store = createStoreBench({ prog, card });
  card.now = () => store.T;
  let hold = 0, dropped = 0;
  const io = {                                                  // $C0-$CF with the board's rule for commands
    read(r) { let v = store.io.read(r); if (r === 1 && hold > 0) { hold--; v |= 1; } return v; },
    write(r, v) {
      if (r === 2) { if (hold > 0 && v !== 9) { dropped++; return; } hold = HOLD; }
      store.io.write(r, v);
    },
  };
  return { io, store, dropped: () => dropped, isOpen: () => { io.write(4, 0); return !!(store.io.read(1) & 32); } };
}

// RANDOMIZE USR 32768, until it returns to BASIC or starts the framework. keys(T, reads) -> the keys held
function load(m, { ceiling = 3, keys = () => [] } = {}) {
  const ram = new Uint8Array(0x10000), banks = new Uint8Array(224 * 8192), regs = new Uint8Array(256);
  ram.set(loader, 0x8000);
  ram[0x7F00] = SENTINEL & 255; ram[0x7F01] = SENTINEL >> 8;
  regs[0] = 0x4C; regs[4] = 0xFF; regs[8] = ceiling; regs[9] = ceiling; regs[0x15] = 0xFF;
  let select = 0, T = 0, reads = 0;
  const slot = (a) => (a >= 0xA000 && a < 0xC000 && regs[0x15] !== 0xFF ? regs[0x15] * 8192 + a - 0xA000 : -1);
  const read = (a) => { const b = slot(a); return b < 0 ? ram[a] : banks[b]; };
  const HELD = { Q: [0xFB, 1], SPACE: [0x7F, 1] };
  const bus = {
    fetch(a) { T += 4; return read(a); },
    read(a) { T += 3; return read(a); },
    write(a, v) { T += 3; const b = slot(a); if (b < 0) ram[a] = v; else banks[b] = v; },
    idle(a, n) { T += n; },
    ack() { return 0xFF; },
    in(port) {
      T += 4;
      const lo = port & 255;
      if (lo === 0x27) return 0;
      if (lo === 0x2F) {
        if (select >= 0xC0 && select <= 0xCF) { if (select === 0xC7) reads++; return m.io.read(select & 15); }
        if (select === 3) return regs[2] ^ 0xFF;
        if (select === 0x65) return Math.floor(T / FRAME_T) & 255;
        return regs[select];
      }
      if (lo === 0xFE) { let v = 0x1F; for (const k of keys(T, reads)) if (!(port >> 8 & ~HELD[k][0] & 255)) v &= ~HELD[k][1]; return v | 0xA0; }
      return 0xFF;
    },
    out(port, v) {
      T += 4;
      const lo = port & 255;
      if (lo === 0x27) select = v;
      else if (lo === 0x2F) { if (select >= 0xC0 && select <= 0xCF) m.io.write(select & 15, v); else regs[select] = v; }
    },
  };
  const cpu = createZ80(bus);
  Object.assign(cpu.state, { pc: 0x8000, sp: 0x7F00 });
  let steps = 0;
  while (cpu.state.pc !== SENTINEL && cpu.state.pc !== 0 && steps++ < 3e7) cpu.step();
  const text = (addr, n) => Buffer.from(ram.subarray(addr, addr + n));
  return { end: cpu.state.pc === 0 ? 'show' : cpu.state.pc === SENTINEL ? 'basic' : 'hung at ' + cpu.state.pc.toString(16), banks, reads, regs, text };
}
const rightBanks = (r, what) => { for (const [n, bytes] of made.banks) if (n !== 8) check(Buffer.from(r.banks.subarray(n * 8192, n * 8192 + 8192)).equals(Buffer.from(bytes)), what + ': bank ' + n + ' differs'); };

// 1. a load; then Q in the middle of one, and the next load must work
{
  const m = machine();
  let r = load(m); check(r.end === 'show', 'first load: ' + r.end); rightBanks(r, 'first load');
  check(!m.isOpen(), 'first load left the file open');
  let pressed = 0;
  r = load(m, { keys: (T, reads) => { if (reads > 3000 && !pressed) pressed = T; return pressed && T < pressed + 3e6 ? ['Q'] : []; } });
  check(r.end === 'basic' && r.reads < 40000, 'Q while loading: ' + r.end + ', ' + r.reads + ' bytes read');
  check(!m.isOpen(), 'Q while loading left the file open');
  r = load(m); check(r.end === 'show', 'the load after Q: ' + r.end); rightBanks(r, 'the load after Q');
  console.log('Q while loading, then a load: ' + r.end + ' (' + m.dropped() + ' commands dropped while busy)');
}
// 2. a file left open by a run that was broken off (the reset button): the next load must work
{
  const m = machine();
  m.io.write(4, 0); for (const c of 'SUN1.DAT') m.io.write(7, c.charCodeAt(0)); m.io.write(7, 0); m.io.write(2, 1);
  for (let n = 0; n < 1000 && (m.io.read(1) & 1); n++) m.store.io.tick();
  check(m.isOpen(), 'the test could not leave a file open');
  const r = load(m); check(r.end === 'show', 'a load with a file left open: ' + r.end); rightBanks(r, 'a load with a file left open');
  console.log('a file left open, then a load: ' + r.end);
}
// 3. a speed ceiling under 8x: refused with the reason, nothing read
{
  const m = machine();
  let r = load(m, { ceiling: 0, keys: (T) => (T > 3e7 && T < 3.3e7 ? ['SPACE'] : []) });
  check(r.end === 'basic' && r.reads === 0, 'ceiling 1x: ' + r.end + ', ' + r.reads + ' bytes read');
  check(r.regs[8] === 0, 'ceiling 1x: the speed register was written');
  console.log('ceiling 1x: ' + r.end + ', ' + r.reads + ' bytes read');
}
console.log(failed ? failed + ' checks failed' : 'all checks passed');
process.exitCode = failed ? 1 : 0;
