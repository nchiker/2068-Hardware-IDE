// The DMA (core/dma.js; docs/STEP_M_PLAN.md section 7.1, items 1-10). Item 11, the stock comparisons with the part
// fitted, is rom-compare and programs (tests/commands-fit.mjs fits it with the command hardware). Needs sjasmplus.
//   node tests/dma.mjs
"use strict";
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SELECT_PORT, DATA_PORT, REG } from '../core/hwregs.js';
import { DMA, DMA_COMMAND, DMA_STATUS, DMA_ERROR, PLACE, AT, PIECE } from '../core/dma.js';
import { VID, COMMAND, LINK } from '../core/scld2.js';
import { TICKS_PER_FRAME, TICKS_PER_VT } from '../core/clock.js';
import { callCode, checker } from './lib.mjs';
import { machine, enter } from './commands-lib.mjs';

const { check, done } = checker();
const rom = new Uint8Array(readFileSync(new URL('../roms/commands.bin', import.meta.url)));
const DEMOS = fileURLToPath(new URL('../demos/', import.meta.url));
const KB128 = 128 * 1024, VRAM = 512 * 1024;
const { stock: STOCK, added: ADDED, video: VIDEO, fill: FILL } = PLACE;

const full = (extra = {}) => machine(rom, { memory: 'plus-128k', video: 'scld2', ...extra });
// The register ports, written as a program's OUT writes them but taking no processor time of their own.
const ports = (m) => m.bus.devices.find((d) => d.name === 'hardware registers');
const set = (m, r, v) => { ports(m).portWrite(SELECT_PORT, r, m.bus.ticks); ports(m).portWrite(DATA_PORT, v, m.bus.ticks); };
const get = (m, r) => { ports(m).portWrite(SELECT_PORT, r, m.bus.ticks); return ports(m).portRead(DATA_PORT, m.bus.ticks); };
const three = (n) => [n & 255, (n >> 8) & 255, (n >> 16) & 255];
const blockOf = ({ from, source = 0, to, target = 0, length, kept = 0 }) => [from, ...three(source), to, ...three(target), ...three(length), kept];
function describe(m, d) {
  set(m, DMA.index, 0);
  for (const byte of blockOf(d)) set(m, DMA.data, byte);
}
const go = (m) => set(m, DMA.status, DMA_COMMAND.go);
const status = (m) => get(m, DMA.status);
const byteAt = (m, i) => { set(m, DMA.index, i); return get(m, DMA.data); };
const left = (m) => byteAt(m, AT.left) | (byteAt(m, AT.left + 1) << 8) | (byteAt(m, AT.left + 2) << 16);
// A whole transfer. Returns how many goes it took.
function copy(m, d) {
  describe(m, d);
  let goes = 0;
  do { go(m); goes++; } while (status(m) & DMA_STATUS.more && goes < 1000);
  return goes;
}

const memories = (m) => [m.memory.ram, m.added.memory.ram, m.added.video?.ram ?? new Uint8Array(0)];
function scribble(m) {
  memories(m).forEach((buffer, place) => {
    for (let i = place === STOCK ? 0x4000 : 0; i < buffer.length; i++) buffer[i] = (i * 31 + (i >> 8) * 7 + (i >> 16) + place * 85) & 255;
  });
}
const snapshot = (m) => memories(m).map((b) => b.slice());
const same = (a, b) => a.every((buffer, i) => Buffer.from(buffer.buffer, buffer.byteOffset, buffer.length).equals(Buffer.from(b[i].buffer, b[i].byteOffset, b[i].length)));
// What the transfer should leave, worked out without the part.
function expect(snap, { from, source = 0, to, target = 0, length }) {
  if (from === FILL) snap[to].fill(source & 255, target, target + length);
  else if (from === to) snap[to].copyWithin(target, source, source + length);
  else snap[to].set(snap[from].subarray(source, source + length), target);
}
// Does the transfer change all three memories exactly as expected?
function right(m, d) {
  const want = snapshot(m);
  expect(want, d);
  copy(m, d);
  return status(m) === 0 && left(m) === 0 && same(want, memories(m));
}

// ---- 1: absent and present ----
{
  const without = machine(null, { memory: 'plus-128k' });
  check('without the "*" commands: no DMA, $F0 reads 0, $04 bit 4 is clear', without.added.dma === null && get(without, DMA.version) === 0 && (get(without, REG.parts) & 0x10) === 0);
  const m = machine(rom);
  check('with them: $F0 reads 1, $04 bit 4 is set', get(m, DMA.version) === 1 && (get(m, REG.parts) & 0x10) !== 0, `${get(m, DMA.version)} ${get(m, REG.parts)}`);
  check('$F4-$FF read 0 and writing them does nothing', [...Array(12).keys()].every((i) => (set(m, 0xF4 + i, 0xFF), get(m, 0xF4 + i) === 0)) && status(m) === 0);
  set(m, DMA.index, 14);
  set(m, DMA.data, 9); set(m, DMA.data, 9);                     // read only bytes: ignored, but the index steps
  check('the index steps through bytes 12-15, which ignore writes, and 15 goes to 0', get(m, DMA.index) === 0 && byteAt(m, 14) === 0 && byteAt(m, 15) === 0);
}

const m = full();
scribble(m);

// ---- 2: every source and target, fill, lengths ----
{
  const base = { [STOCK]: [0x9000, 0xC000], [ADDED]: [100, 70001], [VIDEO]: [3, 300007], [FILL]: [0xA5] };
  const bad = [];
  for (const from of [STOCK, ADDED, VIDEO, FILL]) {
    for (const to of [STOCK, ADDED, VIDEO]) {
      if (!right(m, { from, source: base[from][0], to, target: base[to][1], length: 5001 })) bad.push(`${from}>${to}`);
    }
  }
  check('every source (own RAM, added, video, fill) to every target copies the right bytes and no others', bad.length === 0, bad.join(' '));
  check('into the screen and across $8000: the right bytes', right(m, { from: ADDED, source: 5, to: STOCK, target: 0x4000, length: 0x5000 }));
  check('a fill with only the low byte of the address as the value', right(m, { from: FILL, source: 0x1234C3, to: ADDED, target: 0, length: 300 }));
  for (const [length, goes] of [[0, 1], [1, 1], [PIECE, 1], [PIECE + 1, 2], [3 * PIECE, 3]]) {
    const d = { from: ADDED, source: 0, to: VIDEO, target: 1000, length };
    const want = snapshot(m);
    expect(want, d);
    const took = copy(m, d);
    check(`length ${length}: ${goes} go(es) in the simulator's model (programs loop on MORE and count nothing), copied exactly`, took === goes && status(m) === 0 && same(want, memories(m)), `${took}`);
  }
  describe(m, { from: ADDED, to: ADDED, target: 50000, length: PIECE + 1 });
  go(m);
  check('after one go of 4,097: MORE, and 1 byte left (the simulator\'s model)', status(m) === DMA_STATUS.more && left(m) === 1, `${status(m)} ${left(m)}`);
  go(m);
  const want = snapshot(m);
  go(m);
  check('GO after the end repeats the transfer (the descriptor is unchanged)', status(m) === DMA_STATUS.more && left(m) === 1 && same(want, memories(m)));
  set(m, DMA.index, 1); set(m, DMA.data, 0);
  check('writing a descriptor byte abandons it: MORE clear, nothing left', status(m) === 0 && left(m) === 0);
  describe(m, { from: ADDED, to: ADDED, target: 50000, length: PIECE + 1 }); go(m);
  set(m, DMA.status, DMA_COMMAND.stop);
  check('so does STOP', status(m) === 0 && left(m) === 0);
  set(m, DMA.status, 7);
  check('another command value is ignored', status(m) === 0 && left(m) === 0);
}

// ---- 3: overlap ----
{
  scribble(m);
  const bad = [];
  for (const place of [STOCK, ADDED, VIDEO]) {
    const at = place === STOCK ? 0x6000 : 20000;                // own RAM: through the screen and across $8000
    for (const shift of [1, -1, 63, -65, 5000, -5000]) {
      const d = { from: place, source: at, to: place, target: at + shift, length: 12345 };
      if (!right(m, d)) bad.push(`place ${place} by ${shift}`);
    }
  }
  check('overlapping copies up and down, by 1 byte and by more than a piece, in places 0, 1 and 2, are as copyWithin', bad.length === 0, bad.join(', '));
}

// ---- 4: errors, and the exact ends ----
{
  scribble(m);
  const bare = machine(rom);                                    // the "*" commands only: no added memory, no SCLD 2
  const refusals = (machine_, cases, code) => {
    const before = snapshot(machine_), bad = [];
    for (const [name, d] of cases) {
      const ticks = machine_.bus.ticks;
      describe(machine_, d);
      go(machine_);
      if (status(machine_) !== DMA_STATUS.error || byteAt(machine_, AT.error) !== code || left(machine_) !== 0 || machine_.bus.ticks !== ticks) bad.push(`${name}: ${status(machine_)} ${byteAt(machine_, AT.error)}`);
    }
    return { bad, kept: same(before, memories(machine_)) };
  };
  const ok = { from: ADDED, to: ADDED, target: 100, length: 10 };
  const one = refusals(m, [
    ['unknown source place', { ...ok, from: 5 }], ['unknown target place', { ...ok, to: 200 }],
    ['place 3 as source', { ...ok, from: 3 }], ['place 3 as target', { ...ok, to: 3 }],
    ['fill as target', { ...ok, to: FILL }], ['byte 11 not 0', { ...ok, kept: 1 }],
    ['source starts beyond added memory', { ...ok, source: KB128 }], ['target starts beyond video memory', { ...ok, to: VIDEO, target: VRAM }],
    ['source starts beyond $FFFF', { ...ok, from: STOCK, source: 0x10000 }],
  ], DMA_ERROR.place);
  check('error 1: unknown or kept place, fill as target, byte 11, a start beyond the place; nothing moved, no time taken', one.bad.length === 0 && one.kept, one.bad.join(', '));
  const none = refusals(bare, [['no added memory', ok], ['no SCLD 2', { from: FILL, to: VIDEO, length: 1 }], ['no SCLD 2 as source', { from: VIDEO, to: STOCK, target: 0x8000, length: 1 }]], DMA_ERROR.place);
  check('error 1: nothing fitted there', none.bad.length === 0 && none.kept, none.bad.join(', '));
  const two = refusals(m, [
    ['past the end of own RAM', { ...ok, from: STOCK, source: 0xFFFF, length: 2 }], ['past the end of added memory', { ...ok, target: KB128 - 1, length: 2 }],
    ['past the end of video memory', { ...ok, from: VIDEO, source: VRAM - 10, length: 11 }], ['a long fill', { from: FILL, to: ADDED, length: KB128 + 1 }],
    ['own RAM source below $4000', { ...ok, from: STOCK, source: 0x3FFF }], ['own RAM target below $4000', { ...ok, to: STOCK, target: 0 }],
  ], DMA_ERROR.range);
  check('error 2: past the end of a place, or own RAM below $4000; nothing moved', two.bad.length === 0 && two.kept, two.bad.join(', '));
  const ends = [[STOCK, 0x10000], [ADDED, KB128], [VIDEO, VRAM]];
  check('the last byte of each place can be read and written', ends.every(([place, end]) => right(m, { from: FILL, source: 0x77, to: place, target: end - 1, length: 1 })
    && right(m, { from: place, source: end - 1, to: ADDED, target: 0, length: 1 }) && right(m, { from: FILL, source: 1, to: place, target: end - 5000, length: 5000 })));
  check('and $4000 is the first of own RAM', right(m, { from: STOCK, source: 0x4000, to: ADDED, target: 0, length: 1 }));
  describe(m, { ...ok, kept: 1 }); go(m);
  describe(m, ok); go(m);
  check('a good GO after a refused one clears ERROR and the code', status(m) === 0 && byteAt(m, AT.error) === 0);
}

// ---- 5: paging and write protection change nothing ----
{
  scribble(m);
  set(m, 0x15, 3); set(m, 0x19, 1 << 5);                        // slot 5 ($A000) shows bank 3, write protected
  const bank = m.added.memory.ram.slice(3 * 8192, 4 * 8192);
  const ok = right(m, { from: FILL, source: 0x3C, to: STOCK, target: 40960, length: 100 });
  check('slot 5 paged and protected: place 0 at 40960 still reaches the 2068\'s own RAM, and the bank is unchanged', ok && m.memory.ram[40960] === 0x3C && Buffer.from(bank).equals(Buffer.from(m.added.memory.ram.slice(3 * 8192, 4 * 8192))) && m.bus.peek(40960) !== 0x3C);
  set(m, 0x19, 0); set(m, 0x15, 0xFF);
}

// ---- 6: times, by hand ----
{
  const took = (machine_, d) => {
    describe(machine_, d);
    const start = Math.ceil(machine_.bus.ticks / 8) * 8 + 3;      // 3 ticks past a video T-state edge
    machine_.bus.ticks = start;
    go(machine_);
    return machine_.bus.ticks - start;
  };
  // 4 ticks a byte, then up to the next multiple of 8: from edge + 3, 400 ticks end at edge + 403 -> edge + 408.
  const cases = [['100 bytes copied', { from: ADDED, to: ADDED, target: 9000, length: 100 }, 405], ['100 bytes filled', { from: FILL, to: ADDED, length: 100 }, 405],
    ['1 byte', { from: FILL, to: ADDED, length: 1 }, 5], ['a full piece of 4,096', { from: FILL, to: VIDEO, length: 20000 }, 16389], ['nothing', { from: FILL, to: ADDED, length: 0 }, 0]];
  const fast = full({ speed: 8 });
  for (const [name, d, ticks] of cases) {
    const slow = took(m, d), quick = took(fast, d);
    check(`${name}: ${ticks} ticks from 3 past an edge, the same at 1x and 8x`, slow === ticks && quick === ticks, `${slow} ${quick}`);
  }
  took(m, cases[0][1]);
  check('the processor goes on at a video T-state edge', m.bus.ticks % TICKS_PER_VT === 0);
  // The same from machine code: LD A,1 (7 T) and OUT ($2F),A (11 T; the part sees it after 8 of them) around a go of 100
  // bytes. From an edge: at 1x the write is at 120, the hold ends at 520, then 3 T more = 544. At 8x: 15, 416, 419.
  for (const [name, machine_, ticks] of [['1x', m, 544], ['8x', fast, 419]]) {
    describe(machine_, { from: FILL, to: ADDED, length: 100 });
    ports(machine_).portWrite(SELECT_PORT, DMA.status, machine_.bus.ticks);
    const s = machine_.cpu.state;
    machine_.memory.ram.set([0x3E, DMA_COMMAND.go, 0xD3, DATA_PORT], 0xFE00);
    s.pc = 0xFE00; s.halted = 0; s.iff1 = 0;
    const start = machine_.bus.ticks = Math.ceil(machine_.bus.ticks / 8) * 8;
    machine_.cpu.step(); machine_.cpu.step();
    check(`a Z80 GO of 100 bytes at ${name}: ${ticks} ticks for the two instructions and the hold`, machine_.bus.ticks - start === ticks, `${machine_.bus.ticks - start}`);
  }
}

// Assembles a program around demos/dma.inc.
function assemble(source) {
  const work = mkdtempSync(join(tmpdir(), 'dma-'));
  try {
    writeFileSync(join(work, 'p.asm'), `        org $8000\n${source}\n        include "dma.inc"\n`);
    execFileSync('sjasmplus', ['--nologo', '--msg=war', `--inc=${DEMOS}`, '--raw=p.bin', 'p.asm'], { cwd: work, stdio: 'inherit' });
    return { org: 0x8000, bytes: new Uint8Array(readFileSync(join(work, 'p.bin'))) };
  } finally { rmSync(work, { recursive: true, force: true }); }
}
const db = (d) => `        db ${blockOf(d).join(',')}`;

// ---- 7: no interrupt is lost ----
const frames = (machine_) => machine_.memory.ram[0x5C78] | (machine_.memory.ram[0x5C79] << 8) | (machine_.memory.ram[0x5C7A] << 16);
{
  const big = machine(rom, { memory: 'plus-512k' });
  const REPEATS = 20, length = 512 * 1024;
  const program = assemble(`        ld b,${REPEATS}
again:  push bc
        ld hl,block
        call dmarun
        pop bc
        djnz again
        ret
block:
${db({ from: FILL, source: 0x5A, to: ADDED, length })}`);
  const before = frames(big), ticks = big.bus.ticks;
  callCode(big, program, 300);
  const elapsed = (big.bus.ticks - ticks) / TICKS_PER_FRAME, counted = frames(big) - before;
  check(`${REPEATS} fills of 512K from machine code: FRAMES counted ${counted} in ${elapsed.toFixed(1)} frames of time`, elapsed > REPEATS * 4 && Math.abs(counted - elapsed) <= 1.01, `${counted} ${elapsed}`);
  check('and the memory is filled', big.added.memory.ram.every((v) => v === 0x5A));
}
for (const speed of [1, 8]) {
  // A video copy asked for while a mode 6 *copy still draws, the frame ending inside the wait: one stall from the GO.
  const v = full({ speed });
  const s = v.cpu.state;
  v.memory.ram[0xFE00] = 0x18; v.memory.ram[0xFE01] = 0xFE;          // jr $
  s.pc = 0xFE00; s.sp = 0xFDF0; s.halted = 0;
  set(v, VID.mode, 6);
  v.runFrame(); v.runFrame();
  while (v.bus.ticks - v.bus.frameStart < TICKS_PER_FRAME - 100000) v.stepInstruction();
  set(v, VID.pindex, 0);
  for (const byte of [0, 0, 0, 0, 0, 2, 128, 1, 0, 0, 0, 0]) set(v, VID.pdata, byte);   // 512 x 384 from 0,0 to 0,0
  set(v, VID.command, COMMAND.copy);
  describe(v, { from: VIDEO, to: ADDED, length: 100 });
  const end = v.bus.frameStart + TICKS_PER_FRAME, asked = v.bus.ticks, before = frames(v);
  go(v);
  check(`${speed}x: the GO is before the frame's end and the processor goes on well after it (the engine's wait)`, asked < end && v.bus.ticks > end + 32 * TICKS_PER_VT && v.bus.stallFrom === asked, `${asked - end} ${v.bus.ticks - end} ${v.bus.stallFrom - asked}`);
  v.runFrame();                                                     // ends the frame the wait crossed
  for (let i = 0; i < 200; i++) v.stepInstruction();
  check(`${speed}x: the frame's interrupt still comes`, frames(v) === before + 1, `${frames(v) - before}`);
}

// ---- 8: the SCLD 2 ----
{
  const v = full();
  set(v, VID.mode, 2);
  set(v, VID.link, LINK.watch);
  copy(v, { from: FILL, source: 0xFF, to: STOCK, target: 0x4000, length: 6144 });
  copy(v, { from: FILL, source: 2, to: STOCK, target: 0x5800, length: 768 });     // red ink
  v.runFrame();
  const picture = () => v.added.video.ram.subarray(0, 256 * 192);
  check('mode 2: a copy into the stock screen appears in the picture (watch)', picture().every((p) => p === 2), `${picture().filter((p) => p !== 2).length} wrong`);
  set(v, VID.link, LINK.watch | LINK.hold);
  copy(v, { from: FILL, source: 4, to: STOCK, target: 0x5800, length: 768 });
  v.runFrame();
  check('with hold ($45 bit 3) it does not', v.memory.ram[0x5800] === 4 && picture().every((p) => p === 2));
  // Marked cells are drawn before video memory is read, with no frame in between.
  set(v, VID.link, LINK.watch);
  copy(v, { from: FILL, source: 5, to: STOCK, target: 0x5800, length: 32 });
  copy(v, { from: VIDEO, to: ADDED, length: 256 });
  check('a copy from video memory first draws what the watch has marked', v.added.memory.ram.subarray(0, 256).every((p) => p === 5), `${v.added.memory.ram[0]}`);
  // Downwards into the screen (overlapping upwards): the watch is told of every byte, so the picture is what a whole
  // redraw of the same stock memory gives.
  set(v, VID.link, 0);
  for (let i = 0; i < 6144; i++) v.memory.ram[0x4000 + i] = (i * 37 + (i >> 5)) & 255;
  set(v, VID.link, LINK.watch);                                     // draws the whole stock view
  const before = picture().slice(), screen = v.memory.ram.slice(0x4000, 0x5800);
  screen.copyWithin(1, 0, 6143);
  copy(v, { from: STOCK, source: 0x4000, to: STOCK, target: 0x4001, length: 6143 });
  copy(v, { from: FILL, source: 0x0E, to: STOCK, target: 0x5800, length: 768 });
  v.runFrame();
  const followed = picture().slice();
  set(v, VID.link, 0);
  set(v, VID.link, LINK.watch);
  check('a downward copy into the screen with the watch on: the picture is a whole redraw of the same memory', Buffer.from(screen).equals(Buffer.from(v.memory.ram.subarray(0x4000, 0x5800))) && Buffer.from(followed).equals(Buffer.from(picture())) && !Buffer.from(followed).equals(Buffer.from(before)));
  set(v, VID.link, 0);
  v.runFrame(); v.runFrame();
  set(v, VID.pindex, 0);
  for (const byte of [0, 0, 0, 0, 0, 1, 192, 0, 0, 0, 0, 0, 0, 0, 0, 1]) set(v, VID.pdata, byte);   // a box 256 x 192, in the paper colour
  copy(v, { from: FILL, source: 0, to: ADDED, length: 49152 });
  set(v, VID.command, COMMAND.box);
  const asked = v.bus.ticks;
  copy(v, { from: VIDEO, to: ADDED, length: 49152 });
  const box = v.added.memory.ram.subarray(0, 49152);
  check('a copy from video memory right after a box command contains the box, and waited for the engine', box.every((p) => p === box[0]) && box[0] !== 0 && v.added.video.seen.waits > 0 && v.bus.ticks - asked >= 49000 + 49152 * 4, `${box[0]} ${v.bus.ticks - asked}`);
}

// ---- 9: reset and NEW ----
{
  const cleared = (machine_) => get(machine_, DMA.index) === 0 && status(machine_) === 0 && [...Array(16).keys()].every((i) => byteAt(machine_, i) === 0);
  const begin = (machine_) => {
    describe(machine_, { from: FILL, source: 0x11, to: ADDED, length: 3 * PIECE });
    go(machine_);
    set(machine_, DMA.index, 5);
    return status(machine_) === DMA_STATUS.more;
  };
  const r = full();
  check('a transfer in progress', begin(r));
  r.reset();
  check('reset clears the index, status and all 16 bytes', cleared(r));
  check('and what was copied stays', r.added.memory.ram[PIECE - 1] === 0x11 && r.added.memory.ram[PIECE] === 0);
  const n = full();
  begin(n);
  enter(n, '{NEW}', 250);
  check('NEW does too, and abandons the transfer', cleared(n));
  go(n);
  check('GO then moves nothing (all zeroes names own RAM at address 0: error 2)', status(n) === DMA_STATUS.error && byteAt(n, AT.error) === DMA_ERROR.range && left(n) === 0 && n.added.memory.ram[PIECE] === 0);
}

// ---- 10: from machine code, with demos/dma.inc ----
{
  const z = full();
  scribble(z);
  const copied = { from: ADDED, source: 123, to: STOCK, target: 0xA000, length: 10000 };
  const filled = { from: FILL, source: 0x42, to: VIDEO, target: 200000, length: 5000 };
  const program = assemble(`        ld hl,one
        call dmarun
        sbc a,a
        ld ($9000),a
        ld hl,two
        call dmarun
        sbc a,a
        ld ($9001),a
        ld hl,bad
        call dmarun
        sbc a,a
        ld ($9002),a
        ret
one:
${db(copied)}
two:
${db(filled)}
bad:
${db({ from: STOCK, source: 0, to: ADDED, length: 1 })}`);
  const want = snapshot(z);
  expect(want, copied);
  expect(want, filled);
  callCode(z, program, 100);
  const results = [...z.memory.ram.slice(0x9000, 0x9003)];
  check('a Z80 program: carry clear for a copy and a fill, set for a refused one', results.join() === '0,0,255', results.join());
  check('and the bytes are right', want[ADDED].every((v, i) => v === z.added.memory.ram[i]) && want[VIDEO].every((v, i) => v === z.added.video.ram[i]) && want[STOCK].subarray(0xA000, 0xA000 + 10000).every((v, i) => v === z.memory.ram[0xA000 + i]));
}

done();
