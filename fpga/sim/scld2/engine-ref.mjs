// Ours (engine core measurement, fpga/ENGINE_BRIEF.md sections 5 and 6), MIT. The reference side: core/scld2.js, never changed, run on a stub bus as tests/engine-time.mjs does it, over a sequence of
// accesses (engine-seq.mjs). It writes the expected file the Verilator bench replays: for each access the clocks it was presented and performed at (hold = performed - presented), the value a read
// returned, for each command its P (busy clocks) and tally (the sum of the slot hooks), and after every command the FNV-1a hashes of the state the bench compares (pictures row by row, the rest of video
// memory, record rows, the record space beyond the mode's cells, the 128 window bytes). Nothing here is shared with the RTL: the hash order is the only convention (see stateHashes).
//   node fpga/sim/scld2/engine-ref.mjs SEED [DIR] [kinds]   writes DIR/seq.txt, DIR/mem.bin (default out/fpga/engine/ref)
"use strict";
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createScld2 } from '../../../core/scld2.js';
import { geom, REG, prng } from './engine-seq.mjs';

export const PICTURE_BYTES = 196608, VRAM = 524288, CELLS_MAX = 3072, START = 400;
export const fnv = (a, from, to, h = 0x811C9DC5) => { for (let i = from; i < to; i++) h = Math.imul(h ^ a[i], 0x01000193) >>> 0; return h; };
export const ticksOf = (n) => Math.ceil(n * 252 / 125);

// the order of the hash numbers after each command (the bench computes the same list)
export function hashLayout(mode) {
  const g = geom(mode), out = [];
  for (let p = 0; p < 2; p++) for (let y = 0; y < g.h; y++) out.push(`picture ${p} row ${y}`);
  out.push('video memory outside the pictures');
  for (let p = 0; p < 2; p++) for (let r = 0; r < g.rows; r++) out.push(`records ${p} row ${r}`);
  for (let p = 0; p < 2; p++) out.push(`records ${p} beyond the mode's cells`);
  for (let n = 0; n < 8; n++) out.push(`window ${n} bytes`);
  return out;
}
export function stateHashes(c, ram) {
  const g = geom(c.mode), h = [];
  for (let p = 0; p < 2; p++) for (let y = 0; y < g.h; y++) h.push(fnv(ram, p * PICTURE_BYTES + y * g.lb, p * PICTURE_BYTES + (y + 1) * g.lb));
  let rest = 0x811C9DC5;
  for (let p = 0; p < 2; p++) rest = fnv(ram, p * PICTURE_BYTES + g.h * g.lb, (p + 1) * PICTURE_BYTES, rest);
  h.push(fnv(ram, 2 * PICTURE_BYTES, VRAM, rest));
  const rec = (p, from, to) => { let x = 0x811C9DC5; for (let cell = from; cell < to; cell++) { const r = c.record(cell, p); x = Math.imul(x ^ r.ink, 0x01000193) >>> 0; x = Math.imul(x ^ r.paper, 0x01000193) >>> 0; x = Math.imul(x ^ r.flags, 0x01000193) >>> 0; } return x; };
  for (let p = 0; p < 2; p++) for (let r = 0; r < g.rows; r++) h.push(rec(p, r * g.cols, (r + 1) * g.cols));
  for (let p = 0; p < 2; p++) h.push(rec(p, g.cols * g.rows, CELLS_MAX));
  for (let n = 0; n < 8; n++) { const w = c.windowRecord(n); h.push(fnv(w, 0, 16)); }
  return h;
}

export function initialMemory(seed) {
  const r = prng(seed ^ 0x5CD2), mem = new Uint8Array(VRAM);
  for (let i = 0; i < VRAM; i += 4) { const v = Math.floor(r.next() * 4294967296); mem[i] = v; mem[i + 1] = v >>> 8; mem[i + 2] = v >>> 16; mem[i + 3] = v >>> 24; }
  return mem;
}

// Runs the sequence; returns { lines, mem0, accesses, commands, totals }. accesses[i] = { op, reg, val, presented, performed, hold }, commands[k] = { item, cmd, P, tally, mode }.
export function runRef(seq, { memSeed = seq.seed ?? 1, stopAfter = Infinity } = {}) {
  const bus = { frameStart: 0, ticks: 0, stalledTo: 0, stall(until) { bus.ticks = until; } };
  const stub = { ram: new Uint8Array(0x10000), bus, flashing: false, runTo() {}, follower: null };
  const c = createScld2(stub), ram = c.ram, mem0 = initialMemory(memSeed);
  ram.set(mem0);
  let tally = 0, start = 0, until = 0, called = false;
  const hooks = {
    gfx(n) { tally += n; }, read(a, b) { tally += b > a ? ((b - 1) >> 1) - (a >> 1) + 1 : 0; }, write(a, b) { tally += b > a ? ((b - 1) >> 1) - (a >> 1) + 1 : 0; },
    pixelWrite(colours) { tally += colours === 256 ? 1 : 2; }, pixelRead() { tally += 1; }, paint() {}, engineBegin() { called = true; tally = 0; },
    engineEnd(s, u) { start = s; until = u; },
  };
  c.slotCounter = hooks;
  const lines = [], accesses = [], commands = [];
  let prev = START, cmdAt = new Map(seq.cmds.map((d) => [d.item, d]));
  let waits = 0;
  for (let i = 0; i < seq.items.length && i < stopAfter; i++) {
    const it = seq.items[i], presented = prev + it.gap;
    bus.ticks = presented;
    let val = it.val;
    called = false; start = until = 0; tally = 0;
    if (it.op === 'W') c.write(it.reg, it.val, presented); else val = c.read(it.reg, presented);
    const performed = bus.ticks, hold = performed - presented;
    if (hold) waits++;
    prev = performed;
    accesses.push({ op: it.op, reg: it.reg, val, presented, performed, hold });
    let cls = '-', P = 0, n = 0;
    const isCmd = it.op === 'W' && it.reg === REG.command;
    if (isCmd) {
      const d = cmdAt.get(i), cmd = it.val;
      P = called ? until - start : 0; n = called ? tally : 0;
      if (P !== ticksOf(n)) throw new Error(`access ${i}: P ${P} is not ceil(252 * ${n} / 125)`);
      cls = cmd === 0 ? 's' : (called ? 'c' : 'r');
      commands.push({ item: i, cmd, P, tally: n, mode: c.mode, refused: cls === 'r' });
    }
    lines.push(`A ${it.op} ${it.reg} ${val} ${it.gap} ${hold} ${cls} ${P} ${n}`);
    if (cls === 'c' || cls === 'r') lines.push('K ' + stateHashes(c, ram).join(' '));
  }
  return { lines, mem0, accesses, commands, totals: { waits, ticks: prev } };
}

export function writeExpected(res, dir) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(dir + '/seq.txt', res.lines.join('\n') + '\n');
  writeFileSync(dir + '/mem.bin', res.mem0);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { generate } = await import('./engine-seq.mjs');
  const seed = Number(process.argv[2] ?? 1), dir = process.argv[3] ?? 'out/fpga/engine/ref';
  const kinds = process.argv[4] ? process.argv[4].split(',').map(Number) : null;
  const seq = generate(seed, { kinds });
  const res = runRef(seq); writeExpected(res, dir);
  console.log(`seed ${seed}: ${seq.items.length} accesses, ${res.commands.length} commands, ${res.totals.waits} held, ${res.totals.ticks} clocks -> ${dir}`);
}
