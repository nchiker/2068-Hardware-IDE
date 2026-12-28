// Ours (storage: m:), MIT. The real storage program's RAM disk (fpga/store/ram.inc) on the JS bench, held against the lab's part (core/storage-part.js) by the same register
// accesses: where the two are meant to differ (whole 256-byte blocks, 255 files, DIR's order, the old file kept until FLUSH or CLOSE) the board's own figure is checked. No visit over 4 ms (112,896 T at 8x).
// The window hardware here is the bench's model, not ts_mem. With mkfs.fat and mtools a c: card is used too.                  node tests/fpga-store-ram.mjs
"use strict";
import { mkdirSync, rmSync, openSync, ftruncateSync, closeSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { buildStore } from '../fpga/build/store.mjs';
import { createStoreBench, CAUSE } from '../fpga/sim/store/bench.mjs';
import { makeCard } from '../fpga/sim/boot/boot-bench.mjs';
import { createStoragePart, createMemoryDisk } from '../core/storage-part.js';

const prog = buildStore().bin;
let failed = 0, checks = 0, longest = 0;
const check = (what, ok, more = '') => { checks++; if (!ok) { failed++; console.log('FAIL ' + what + (more === '' ? '' : ': ' + more)); } };
const same = (what, a, b) => check(what, JSON.stringify(a) === JSON.stringify(b), JSON.stringify(a).slice(0, 200) + ' / ' + JSON.stringify(b).slice(0, 200));

// ---- one driver for both: the registers $C0-$CF as r = 0..15
function driver(read, write, note = () => {}) {
  const d = {
    r: read, w: write,
    wait() { for (let n = 0; n < 300000; n++) if (!(read(1) & 1)) { note(); return; } throw new Error('BUSY stays'); },
    command(c) { write(2, c); d.wait(); return (read(1) & 2) ? read(3) : 0; },
    arg(v) { for (let i = 0; i < 4; i++) write(8 + i, (v >>> (8 * i)) & 255); },
    result() { return [0, 1, 2, 3].reduce((a, i) => a + read(8 + i) * 2 ** (8 * i), 0); },
    format(kb) { d.arg(kb); return d.command(10); },
    named(c, name, h = 0, ram = true) { write(4, h); for (const ch of name) write(7, ch.charCodeAt(0)); write(7, 0); if (ram) write(13, 1); return d.command(c); },
    put(data, h = 0) {                                        // -> the error, 0 when every byte was taken
      write(4, h);
      for (let i = 0; i < data.length;) {
        d.wait();
        if (read(1) & 2) return read(3);
        const room = read(5) | (read(6) << 8);
        if (!room) return -1;
        for (let k = 0; k < room && i < data.length; k++) write(7, data[i++]);
      }
      d.wait();
      return (read(1) & 2) ? read(3) : 0;
    },
    get(n, h = 0) {
      write(4, h); const out = [];
      while (out.length < n) {
        d.wait(); const avail = read(5) | (read(6) << 8);
        if (!avail) break;
        for (let i = 0; i < avail && out.length < n; i++) out.push(read(7));
      }
      return out;
    },
    close(h = 0) { write(4, h); return d.command(4); },
    save(name, data, h = 0, mode = 2) { const e = d.named(mode, name, h); if (e) return e; const p = d.put(data, h); const c = d.close(h); return p || c; },
    load(name, h = 0) {
      const e = d.named(1, name, h); if (e) return { error: e };
      const size = d.result(), data = d.get(size + 1, h), eof = !!(read(1) & 4), xor = read(12);
      d.close(h);
      return { size, data, eof, xor };
    },
    dir(from = 0, ram = true, h = 0) {
      write(4, h); d.arg(from); if (ram) write(13, 1);
      const e = d.command(7); if (e) return { error: e };
      const avail = read(5) | (read(6) << 8), more = !(read(1) & 4), bytes = [];
      for (let i = 0; i < avail; i++) bytes.push(read(7));
      const entries = [];
      for (let i = 0; i < avail; i += 16) entries.push([String.fromCharCode(...bytes.slice(i, i + 12)).replace(/\0+$/, ''), bytes[i + 12] + bytes[i + 13] * 256 + bytes[i + 14] * 65536 + bytes[i + 15] * 16777216]);
      return { entries, more };
    },
    all(ram = true) { const out = []; for (let from = 0; ; from += 16) { const p = d.dir(from, ram); if (p.error) return p; out.push(...p.entries); if (!p.more) break; } d.close(0); return out.sort((a, b) => (a[0] < b[0] ? -1 : 1)); },
    free() { write(13, 1); const e = d.command(8); return e ? { error: e } : d.result(); },
  };
  return d;
}
// below page 126 of bank 0 is the 2068's RAM and nothing of m:'s: it holds a pattern, looked at again at the end
const LOW = 126 * 0x2000, pattern = (i) => (i * 31 + (i >> 8) + 1) & 255;
const banks = new Set(), boards = [];
const fresh = () => { const m = new Uint8Array(0x200000); for (let i = 0; i < LOW; i++) m[i] = pattern(i); return m; };
function board(options = {}) {
  const bench = createStoreBench({ prog, bank0: fresh(), ...options });
  banks.add(bench.bank0); boards.push(bench);
  if (options.card) options.card.now = () => bench.T;
  const d = driver((r) => bench.io.read(r), (r, v) => { bench.io.write(r, v); }, () => { longest = Math.max(longest, bench.maxVisitT); });
  d.bench = bench;
  d.r(0);                                                     // the first access: the program starts
  return d;
}
function lab() {
  const part = createStoragePart(createMemoryDisk(), { busy: 0 });
  let now = 0;
  const d = driver((r) => part.read(0xC0 + r, now += 100), (r, v) => part.write(0xC0 + r, v, now += 100));
  d.part = part;
  return d;
}
const bytes = (n, seed) => Array.from({ length: n }, (_, i) => (i * 13 + seed + (i >> 8) * 7) & 255);

// ---- no m: yet, FORMAT's sizes, then the same program of accesses on both
const b = board(), l = lab();
const both = (what, f) => { const x = f(b), y = f(l); same(what, x, y); return x; };
both('$CD with no m:', (d) => d.r(13));
for (const [what, f] of [['open read', (d) => d.named(1, 'A')], ['open write', (d) => d.named(2, 'A')], ['append', (d) => d.named(3, 'A')], ['erase', (d) => d.named(6, 'A')], ['dir', (d) => d.dir().error], ['info', (d) => d.free()]]) both(what + ' with no m:', f);
both('FORMAT 1025', (d) => d.format(1025)); both('FORMAT 65536', (d) => d.format(65536));
both('FORMAT 1', (d) => d.format(1)); both('$CD: m: exists', (d) => d.r(13));
both('$CD chosen: MEDIA and not READ-ONLY', (d) => { d.w(13, 1); const v = [d.r(13), d.r(1) & 0x18]; d.w(13, 0); return v; });
same('1 KB free', b.free(), 1024);
both('FORMAT 0', (d) => d.format(0)); both('$CD after FORMAT 0', (d) => d.r(13));
both('open with m: removed', (d) => d.named(2, 'A'));
both('FORMAT 1024', (d) => d.format(1024)); same('1 MB free', b.free(), 1048576);

for (const n of [0, 1, 255, 256, 257, 512, 700, 49152]) {
  const name = 'S' + n, data = bytes(n, n & 255);
  both('save ' + n, (d) => d.save(name, data));
  const got = both('load ' + n, (d) => d.load(name));
  same('the bytes of ' + n, got.data, data);
}
both('DIR', (d) => d.all());
both('not found', (d) => d.named(1, 'NOSUCH'));
both('bad name', (d) => d.named(2, 'BAD NAME'));
both('the same name on c: is not m:\'s', (d) => d.named(1, 'S1', 0, false) !== 0);

// append
both('append', (d) => d.save('S257', bytes(1000, 9), 0, 3));
same('appended bytes', both('load appended', (d) => d.load('S257')).data, [...bytes(257, 1), ...bytes(1000, 9)]);
both('append to a new name', (d) => d.save('NEWA', bytes(300, 4), 0, 3));
both('append to an empty file', (d) => d.save('S0', bytes(10, 5), 0, 3));
both('loads', (d) => [d.load('NEWA').data, d.load('S0').data]);
both('append in two halves of a block', (d) => [d.save('HALF', bytes(100, 1)), d.save('HALF', bytes(100, 2), 0, 3), d.save('HALF', bytes(100, 3), 0, 3), d.load('HALF').data]);
both('overwrite with less', (d) => [d.save('S49152', bytes(20, 6)), d.load('S49152').data]);
const freeNow = () => b.free();

// in use
both('a name being written is not read, written again or erased; FORMAT is refused', (d) => {
  const out = [d.named(2, 'BUSY', 0), d.named(1, 'BUSY', 1), d.named(2, 'BUSY', 1), d.named(6, 'BUSY', 1), d.format(16), d.close(0)];
  return out;
});
both('a name being read may be read again, not written or erased', (d) => [d.named(1, 'S700', 0), d.named(1, 'S700', 1), d.named(2, 'S700', 2), d.named(6, 'S700', 2), d.format(16), d.close(0), d.close(1)]);
both('four handles, two writing in turns', (d) => {
  const e = [d.named(2, 'W0', 0), d.named(2, 'W1', 1)];
  for (let i = 0; i < 4; i++) { e.push(d.put(bytes(300, 20 + i), 0), d.put(bytes(77, 40 + i), 1)); }
  e.push(d.close(0), d.close(1), d.load('W0').data, d.load('W1').data);
  return e;
});

// DISCARD
let before = freeNow();
both('DISCARD of a new file', (d) => [d.named(2, 'GONE'), d.put(bytes(2000, 3)), d.command(11), d.named(1, 'GONE')]);
same('DISCARD gives the blocks back', freeNow(), before);
both('DISCARD of an overwrite keeps the old', (d) => [d.named(2, 'S700'), d.put(bytes(2000, 3)), d.command(11), d.load('S700').data]);
same('blocks after that', freeNow(), before);
both('DISCARD of an append', (d) => [d.named(3, 'S700'), d.put(bytes(2000, 3)), d.command(11), d.load('S700').data]);
same('blocks after that 2', freeNow(), before);
// a difference: on the board FLUSH keeps what was written (as on c:), in the lab's m: a DISCARD drops a new file whole
same('FLUSH keeps, DISCARD keeps what was flushed (the board)', [b.named(2, 'FL'), b.put(bytes(600, 1)), b.command(5), b.put(bytes(900, 2)), b.command(11), b.load('FL').data], [0, 0, 0, 0, 0, bytes(600, 1)]);
same('the same accesses in the lab', [l.named(2, 'FL'), l.put(bytes(600, 1)), l.command(5), l.put(bytes(900, 2)), l.command(11), l.named(1, 'FL')], [0, 0, 0, 0, 0, 2]);
b.save('FL', bytes(600, 1)); l.save('FL', bytes(600, 1));
both('FLUSH, more, CLOSE', (d) => [d.named(2, 'FL2'), d.put(bytes(100, 1)), d.command(5), d.put(bytes(900, 2)), d.command(5), d.put(bytes(5, 3)), d.close(), d.load('FL2').data]);
both('ERASE', (d) => [d.named(6, 'FL'), d.named(6, 'FL2'), d.named(6, 'FL2'), d.named(1, 'FL2')]);
same('ERASE gives the blocks back', freeNow(), before);
both('$CD goes back to c: after one command', (d) => { d.load('S1'); return d.r(13); });
both('DIR at the end', (d) => d.all());
{ const used = b.all().reduce((n, e) => n + Math.ceil(e[1] / 256) * 256, 0); same('INFO on m: the free bytes', b.free(), 1048576 - used); }

// ---- after a reset (a new program over the same SDRAM): m: stays; the blocks of a file that was never closed are free again
const listed = b.all(), free = b.free();
b.named(2, 'HALFWAY'); b.put(bytes(3000, 8));
const b2 = board({ bank0: b.bench.bank0 });
same('m: exists after a reset', b2.r(13), 2);
same('the same files', b2.all(), listed);
same('the unfinished file\'s blocks are free', b2.free(), free);
same('a file read after the reset', b2.load('S700').data, bytes(700, 700 & 255));

// ---- a reset in the middle of an append, or after FLUSH and more writes: the blocks past the entry's size are cut off, so the next append goes where it should
for (const n of [0, 100, 256]) {
  for (const flush of [false, true]) {
    const what = n + ' bytes, ' + (flush ? 'FLUSH and more writes' : 'append') + ', reset', blocks = (len) => Math.ceil(len / 256) * 256;
    const a = board(); a.format(64); a.save('A', bytes(n, 1));
    let kept = bytes(n, 1);
    a.named(3, 'A');
    if (flush) { a.put(bytes(300, 2)); a.command(5); kept = [...kept, ...bytes(300, 2)]; }
    a.put(bytes(700, 3));
    const r1 = board({ bank0: a.bench.bank0 });
    same(what + ': free', r1.free(), 65536 - blocks(kept.length));
    same(what + ': the file', r1.load('A').data, kept);
    same(what + ': append again', r1.save('A', bytes(500, 4), 0, 3), 0);
    const whole = [...kept, ...bytes(500, 4)];
    same(what + ': then the bytes', r1.load('A').data, whole);
    same(what + ': then free', r1.free(), 65536 - blocks(whole.length));
    const r2 = board({ bank0: a.bench.bank0 });
    same(what + ': after one more reset', [r2.load('A').data, r2.free()], [whole, 65536 - blocks(whole.length)]);
  }
}

// ---- full: 4 blocks
{ const d = board(); same('FORMAT 1', d.format(1), 0);
  same('1,024 bytes fit', d.save('A', bytes(1024, 1)), 0); same('nothing is free', d.free(), 0);
  same('one byte more: error 4', d.save('B', [1]), 4); same('A is whole', d.load('A').data, bytes(1024, 1));
  same('B is not there', d.named(1, 'B'), 2);
  same('an empty file fits on a full disk', d.save('E', []), 0);
  same('erase, then 1,025: error 4', [d.named(6, 'A'), d.save('C', bytes(1025, 2)), d.free()], [0, 4, 1024]);
  same('an overwrite needs room for both', [d.save('C', bytes(768, 2)), d.save('C', bytes(768, 3)), d.load('C').data.length, d.load('C').data[0], d.free()], [0, 4, 768, 2, 256]);
}
// ---- 255 files
{ const d = board(); d.format(1024);
  let bad = 0; for (let i = 0; i < 255; i++) if (d.save('F' + i, [i])) bad++;
  same('255 files', bad, 0);
  same('the 256th: error 4', d.named(2, 'F255'), 4);
  same('one of them written again', d.save('F7', [99, 98]), 0);
  const all = d.all(); same('all listed', all.length, 255); same('F254', d.load('F254').data, [254]); same('F7', d.load('F7').data, [99, 98]);
  d.named(6, 'F3'); same('a free entry is used again', d.save('NEW', [1]), 0);
}
// ---- a bitstream without the window: m: stays absent
{ const d = board({ ramWindow: false });
  same('no window: no m:', [d.r(13), d.format(64), d.r(13), d.named(2, 'A')], [0, 10, 0, 1]);
}
// ---- c: and m: at once, both ways; then the card with m: chosen and no card at all
{ const DIR = fileURLToPath(new URL('../out/fpga/store/cards/ram/', import.meta.url)), path = DIR + 'c.img';
  if (['mkfs.fat', 'mmd'].every((t) => spawnSync('which', [t]).status === 0)) {
    mkdirSync(DIR, { recursive: true }); rmSync(path, { force: true }); const fd = openSync(path, 'w'); ftruncateSync(fd, 34000 * 1024); closeSync(fd);
    spawnSync('mkfs.fat', ['-F', '32', '-s', '1', path, '34000']); spawnSync('mmd', ['-i', path, '::/FILES']);
    const d = board({ card: makeCard({ image: path, busyCount: 3 }) });
    same('FORMAT with a card', d.format(64), 0);
    const x = bytes(3000, 11), y = bytes(777, 12);
    same('c: file', [d.named(2, 'X', 0, false), d.put(x), d.close()], [0, 0, 0]);
    const move = (from, fromRam, to, toRam) => {
      const e = [d.named(1, from, 1, fromRam), d.named(2, to, 2, toRam)], size = d.result();
      for (;;) { const piece = d.get(100, 1); if (!piece.length) break; e.push(d.put(piece, 2)); }
      e.push(d.close(1), d.close(2)); return e.filter(Boolean);
    };
    same('c: to m:', move('X', false, 'X', true), []);
    same('m: has it', d.load('X').data, x);
    d.save('Y', y);
    same('m: to c:', move('Y', true, 'Y', false), []);
    same('c: has it', [d.named(1, 'Y', 0, false), d.get(1000), d.close()], [0, y, 0]);
    same('the same name open for writing on both', [d.named(2, 'Z', 0, false), d.named(2, 'Z', 1, true), d.named(1, 'Z', 2, true), d.close(0), d.close(1)], [0, 0, 10, 0, 0]);
    d.named(2, 'R', 3, true); d.put(bytes(500, 1), 3);
    d.bench.visit({ pc: 0x6000, sp: 0x7F00, r: 0 }, 0);
  } else console.log('NOT RUN: c: and m: together (mkfs.fat, mmd)');
}
{ const d = board({ card: makeCard({ noCard: true }) });
  same('no card: m: works', [d.format(16), d.save('A', [1, 2, 3]), d.load('A').data], [0, 0, [1, 2, 3]]);
  same('no card: c: says so', d.named(1, 'A', 0, false), 1);
  const k = d.named(2, 'K', 1), a = d.named(1, 'A', 0, false);   // (the common ERROR bit stays up until the next command)
  d.w(4, 1); d.w(7, 7);
  same('an m: handle stays over a failed card start', [k, a, d.close(1), d.load('K').data], [0, 1, 0, [7]]);
}
// ---- a 100,000-byte file: saved, a reset, appended to, loaded
{ const a = board(); a.format(256); const x = bytes(100000, 21), y = bytes(1000, 22);
  same('100,000 bytes saved', a.save('LONG', x), 0);
  const r = board({ bank0: a.bench.bank0 });
  same('100,000 bytes: appended after a reset', r.save('LONG', y, 0, 3), 0);
  same('100,000 bytes: then loaded', r.load('LONG').data, [...x, ...y]);
  same('100,000 bytes: free', r.free(), 262144 - Math.ceil(101000 / 256) * 256);
}
// ---- NEW: the program starts again with its old work RAM still there
{ const d = board(); d.format(64); d.save('A', bytes(700, 1)); d.save('B', bytes(300, 2));
  const files = d.all(), room = d.free();
  d.named(2, 'HALFWAY'); d.put(bytes(3000, 8));
  for (const h of d.bench.handles) Object.assign(h, { count: 0, state: 0, xor: 0 });     // (the hardware's own reset)
  d.bench.sel = 0;
  d.bench.visit({ pc: 0x6000, sp: 0x7F00, r: 0 }, CAUSE.fresh);
  same('NEW: the free bytes', d.free(), room);
  same('NEW: m: exists', d.r(13), 2);
  same('NEW: the same files', d.all(), files);
  same('NEW: a file read, then one written', [d.load('A').data, d.save('C', [5]), d.load('C').data], [bytes(700, 1), 0, [5]]);
}
// ---- an entry a reset left half written: a size over what the chain has is cut to the chain
{ const DIR = 127 * 0x2000, CHAIN = 126 * 0x2000;
  const a = board(); a.format(64); a.save('A', bytes(1000, 1)); a.save('B', bytes(600, 2)); a.save('C', bytes(300, 3));
  const m = a.bench.bank0, entry = (n) => DIR + n * 32, first = (n) => m[entry(n) + 16] + m[entry(n) + 17] * 256 - 1;
  m[entry(1) + 13] = 5000 & 255; m[entry(1) + 14] = 5000 >> 8;                          // A: its size asks for 20 blocks, its chain has 4
  m[CHAIN + 2 * first(2)] = 0; m[CHAIN + 2 * first(2) + 1] = 0;                        // B: 3 blocks by its size, the chain stops at the first
  m[entry(3) + 16] = 0; m[entry(3) + 17] = 0;                                          // C: a size and no first block
  const r = board({ bank0: m });
  same('cut: free', r.free(), 65536 - 1024 - 256);
  same('cut: the sizes', r.all(), [['A', 1024], ['B', 256], ['C', 0]]);
  same('cut: the bytes', [r.load('A').data.slice(0, 1000), r.load('B').data, r.load('C').data], [bytes(1000, 1), bytes(600, 2).slice(0, 256), []]);
  same('cut: append, then the bytes', [r.save('B', [9, 8], 0, 3), r.save('D', bytes(500, 4)), r.load('B').data, r.load('D').data], [0, 0, [...bytes(600, 2).slice(0, 256), 9, 8], bytes(500, 4)]);
}
// ---- the longest visits: the search for a free block past a long run of used ones, and 255 names that agree in their first 6 letters
{ const a = board(); a.format(1024); same('4,000 blocks used', a.save('BIG', bytes(1024000, 5)), 0);
  const d = board({ bank0: a.bench.bank0 });                                            // (after a reset the search starts at block 0)
  same('a block past them', [d.save('S', [1, 2]), d.load('S').data], [0, [1, 2]]);
  check('long run of used blocks: no visit over 4 ms', d.bench.maxVisitT <= 112896, d.bench.maxVisitT + ' T');
  longest = Math.max(longest, d.bench.maxVisitT);
}
{ const d = board(); d.format(1024); const name = (i) => 'ABCDEF' + i.toString(16).toUpperCase().padStart(2, '0');
  let bad = 0; for (let i = 0; i < 255; i++) if (d.save(name(i), [i])) bad++;
  same('255 like names', bad, 0);
  same('like names: the last, a missing one, written again, erased', [d.load(name(254)).data, d.named(1, name(255)), d.save(name(254), [7]), d.save(name(254), [8], 0, 3), d.load(name(254)).data, d.named(6, name(254)), d.named(1, name(254))], [[254], 2, 0, 0, [7, 8], 0, 2]);
  check('255 like names: no visit over 4 ms', d.bench.maxVisitT <= 112896, d.bench.maxVisitT + ' T');
  longest = Math.max(longest, d.bench.maxVisitT);
}
// ---- a re-save cut by a reset at every write of m: (chain, directory, data): the file is the old one or the new one, never a mixture, and nothing else moves
{ const FROM = 126 * 0x2000, DATA = 128 * 0x2000, KB = 128, blocks = (len) => Math.ceil(len / 256) * 256;
  // every state the memory of m: passes through while f() runs on d: one copy after each instruction that changed it
  const states = (d, f) => {
    const m = d.bench.bank0, cpu = d.bench.cpu, step = cpu.step, view = Buffer.from(m.buffer, m.byteOffset + FROM, DATA + KB * 1024 - FROM), out = [Buffer.from(view)];
    cpu.step = () => { step(); if (!view.equals(out[out.length - 1])) out.push(Buffer.from(view)); };
    f(); cpu.step = step;
    return out;
  };
  const restart = (state) => {
    const m = new Uint8Array(0x200000); m.set(state, FROM);
    const s = createStoreBench({ prog, bank0: m });
    const d = driver((r) => s.io.read(r), (r, v) => { s.io.write(r, v); }, () => { longest = Math.max(longest, s.maxVisitT); });
    d.bench = s;
    return d;
  };
  const other = bytes(600, 77);
  // the used entries whose byte 24 (the re-save's mark) is not 0: there must be none once a save or a start is over
  const marked = (d) => { const m = d.bench.bank0, out = []; for (let n = 1; n < 256; n++) { const e = 127 * 0x2000 + n * 32; if (m[e] === 1 && m[e + 24] !== 0) out.push(n); } return out; };
  // what a new start finds in state: '' when it is the old file or the new one, whole
  const look = (d, was, now) => {
    d.r(0);
    if (marked(d).length) return 'the mark is still set after the start, entry ' + marked(d);
    const a = d.load('A').data, b2 = d.load('B').data, got = JSON.stringify(a), which = got === JSON.stringify(was) ? was : got === JSON.stringify(now) ? now : null;
    if (!which) return 'A is ' + a.length + ' bytes, neither the old ' + was.length + ' nor the new ' + now.length;
    if (JSON.stringify(b2) !== JSON.stringify(other)) return 'B changed';
    const free = d.free(), want = KB * 1024 - blocks(which.length) - blocks(other.length);
    return free === want ? '' : 'free ' + free + ', not ' + want;
  };
  // old: the bytes A holds; save(d): the re-save; now: the bytes it leaves; high: the old file starts past block 255 and the new one does not, so both bytes of the first block differ
  for (const [what, old, now, save, high, first_] of [
    ['300 bytes over 700', bytes(700, 1), bytes(300, 2), (d) => d.save('A', bytes(300, 2))],
    ['700 bytes over 300', bytes(300, 1), bytes(700, 2), (d) => d.save('A', bytes(700, 2))],
    ['nothing over 300', bytes(300, 1), [], (d) => d.save('A', [])],
    ['a first block with both bytes new', bytes(600, 1), bytes(513, 2), (d) => d.save('A', bytes(513, 2)), true],
    ['1 byte appended to 511', bytes(511, 1), [...bytes(511, 1), 9], (d) => d.save('A', [9], 0, 3)],
    ['300 appended to 700', bytes(700, 1), [...bytes(700, 1), ...bytes(300, 2)], (d) => d.save('A', bytes(300, 2), 0, 3)],
    ['a second re-save', bytes(700, 2), bytes(300, 4), (d) => d.save('A', bytes(300, 4)), false, bytes(900, 5)],
  ]) {
    let d = board(); d.format(KB);
    if (high) d.save('FILL', bytes(255 * 256, 3));
    if (first_) { d.save('A', first_); d.save('A', old); same(what + ': no mark after the first re-save', marked(d), []); }
    else d.save('A', old);
    d.save('B', other);
    if (high) { d.named(6, 'FILL'); d = board({ bank0: d.bench.bank0 }); d.r(0); }   // (a new start: the search for a free block begins at block 0 again)
    const all = states(d, () => same(what + ': saved', save(d), 0));
    same(what + ': the new file', d.load('A').data, now);
    same(what + ': no mark after the save', marked(d), []);
    let bad = 0, first = '';
    const note = (at, why) => { if (why && !bad++) first = at + ': ' + why; };
    let last = null;
    all.forEach((state, i) => {
      // a second reset at every write of the start that follows, where that start writes the directory
      const r = restart(state), again = states(r, () => r.r(0));
      note('cut ' + i, look(r, old, now));
      const DIR = 127 * 0x2000 - FROM, dirs = (s) => s.subarray(DIR, DIR + 0x2000);
      if (!dirs(state).equals(dirs(again[again.length - 1]))) again.forEach((s, k) => note('cut ' + i + ', then ' + k, look(restart(s), old, now)));
      last = state;
    });
    check(what + ': every one of ' + all.length + ' cuts leaves the old file or the new one', !bad && last !== null, bad + ' wrong, ' + first);
  }
  // re-saved, erased, and another file in the same entry: a start must not copy the old re-save over it
  { const d = board(); d.format(KB); d.save('A', bytes(700, 1)); d.save('B', other); d.save('A', bytes(300, 2));
    same('slot used again: no mark after the re-save', marked(d), []);
    d.named(6, 'A'); d.save('C', bytes(900, 3));
    const m = d.bench.bank0;
    same('slot used again: C is in A\'s entry', String.fromCharCode(m[127 * 0x2000 + 33]), 'C');
    const r = board({ bank0: m });
    same('slot used again: C and B after a start', [r.load('C').data, r.load('B').data], [bytes(900, 3), other]);
    same('slot used again: free', r.free(), KB * 1024 - blocks(900) - blocks(600));
    same('slot used again: no mark after the start', marked(r), []);
  }
}
check('nothing written below page 126 of bank 0 (the 2068\'s RAM)', [...banks].every((m) => m.subarray(0, LOW).every((v, i) => v === pattern(i))));
{ const odd = [...new Set(boards.flatMap((s) => [...s.pages]))].filter((p) => p !== 0 && p < 126);   // (1-7 are stopped by the hardware, which the bench does not show in bank0)
  same('the window is never asked for a page below 126', odd, []); }
check('no visit over 4 ms at 8x', longest <= 112896, longest + ' T');
console.log(failed + ' failed of ' + checks + ' checks; longest visit ' + longest + ' T');
process.exit(failed ? 1 : 0);
