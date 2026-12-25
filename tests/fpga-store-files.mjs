// Ours (storage S4), MIT. The storage program reads files (fpga/store/fat.inc, files.inc) on the JS bench, from cards made by the system's own tools (mkfs.fat, mmd, mcopy), through the registers a 2068
// program uses: OPEN_READ, the byte stream with its refills, BUSY, EOF, XOR, CLOSE, and the errors. No visit over 4 ms (112,896 T at 8x), reported from 1.5 ms (STORAGE_REDESIGN.md 5). Exit 77 when a tool is missing.
"use strict";
import { mkdirSync, rmSync, openSync, ftruncateSync, closeSync, writeFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { buildStore } from '../fpga/build/store.mjs';
import { createStoreBench } from '../fpga/sim/store/bench.mjs';
import { makeCard } from '../fpga/sim/boot/boot-bench.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), DIR = ROOT + 'out/fpga/store/cards/files/';
for (const t of ['mkfs.fat', 'mmd', 'mcopy', 'mdir']) if (spawnSync('which', [t]).status !== 0) { console.log('NOT RUN: ' + t + ' not found'); process.exit(77); }
const run = (cmd, args) => { const r = spawnSync(cmd, args, { encoding: 'utf8' }); if (r.status !== 0) throw new Error(cmd + ' ' + args.join(' ') + ': ' + r.stderr); };
let failed = 0, longest = 0;
const fail = (m) => { failed++; console.log('FAIL ' + m); };
mkdirSync(DIR, { recursive: true });
const data = (n, seed) => Buffer.from(Uint8Array.from({ length: n }, (_, i) => (i * 13 + seed + (i >> 9) * 7) & 255));
const FILES = { 'EMPTY.BIN': 0, 'ONE.BIN': 1, 'A255.BIN': 255, 'A256.BIN': 256, 'A257.BIN': 257, 'A512.BIN': 512, 'A513.BIN': 513, 'BIG.TAP': 70000, 'readme.txt': 1000, 'X_-9': 30 };
function image(name, { fat16 = false, folder = true } = {}) {
  const path = DIR + name + '.img', kb = fat16 ? 65536 : 34000;
  rmSync(path, { force: true }); const fd = openSync(path, 'w'); ftruncateSync(fd, kb * 1024); closeSync(fd);
  run('mkfs.fat', ['-F', fat16 ? '16' : '32', '-s', fat16 ? '4' : '1', path, String(kb)]);
  if (!folder) return path;
  run('mmd', ['-i', path, '::/FILES']); run('mmd', ['-i', path, '::/FILES/SUB']);
  // a hole in front, so that BIG.TAP lies in two pieces
  const put = (n, b) => { writeFileSync(DIR + 'tmp', b); run('mcopy', ['-o', '-i', path, DIR + 'tmp', '::/FILES/' + n]); };
  put('HOLE.BIN', data(4096, 1)); put('STAY.BIN', data(4096, 2)); run('mdel', ['-i', path, '::/FILES/HOLE.BIN']);
  let seed = 3; for (const [n, size] of Object.entries(FILES)) put(n, data(size, seed++));
  return path;
}
const prog = buildStore().bin;

function machine(cardOptions) {
  const card = makeCard(cardOptions), bench = createStoreBench({ prog, card });
  card.now = () => bench.T;
  const io = bench.io;
  const status = () => io.read(1);
  const wait = (what) => { for (let n = 0; n < 200000; n++) { if (!(status() & 1)) return true; if (n % 4 === 3) io.tick(); } fail(what + ': BUSY stays'); return false; };
  const command = (c) => { io.write(2, c); wait('command ' + c); return (status() & 2) ? io.read(3) : 0; };
  const open = (name, h = 0) => { io.write(4, h); for (const c of name) io.write(7, c.charCodeAt(0)); io.write(7, 0); return command(1); };
  const size = () => [0, 1, 2, 3].reduce((a, i) => a + io.read(8 + i) * 2 ** (8 * i), 0);
  // up to n bytes of the chosen handle
  const read = (n) => {
    const out = [];
    while (out.length < n) {
      if (!wait('read')) break;
      const avail = io.read(5) | (io.read(6) << 8);
      if (!avail) break;
      for (let i = 0; i < avail && out.length < n; i++) out.push(io.read(7));
    }
    return Buffer.from(out);
  };
  const note = () => { longest = Math.max(longest, bench.maxVisitT); };
  return { card, bench, io, status, wait, command, open, size, read, note };
}

const cards = { fat32: image('r32'), fat16: image('r16', { fat16: true }) };
for (const [kind, path] of Object.entries(cards)) {
  const m = machine({ image: path, busyCount: 3 }), { io } = m;
  let seed = 3;
  for (const [n, len] of Object.entries(FILES)) {
    const want = data(len, seed++), label = kind + ' ' + n;
    const e = m.open(n.toUpperCase()); if (e) { fail(label + ': open error ' + e); continue; }
    if (m.size() !== len) fail(label + ': size ' + m.size());
    if (!(m.status() & 32)) fail(label + ': OPEN is not set');
    const got = m.read(len);
    if (!got.equals(want)) { let i = 0; while (i < got.length && got[i] === want[i]) i++; fail(label + ': ' + got.length + ' of ' + len + ' bytes, first difference at ' + i); }
    if (!(m.status() & 4)) fail(label + ': EOF is not set');
    if (m.status() & 1) fail(label + ': BUSY at the end');
    if (io.read(12) !== want.reduce((a, b) => a ^ b, 0)) fail(label + ': XOR ' + io.read(12));
    io.read(7); if (!(m.status() & 2) || io.read(3) !== 8) fail(label + ': a read past the end: error ' + io.read(3));
    if (m.command(4)) fail(label + ': close');
    if (m.status() & 32) fail(label + ': OPEN after CLOSE');
  }
  const errors = [['NOSUCH', 2], ['SUB', 3], ['BAD NAME', 3], ['TOOLONGNAME', 3], ['A.', 3], ['', 3]];
  for (const [n, code] of errors) { const e = m.open(n); if (e !== code) fail(kind + ' open "' + n + '": error ' + e + ', ' + code + ' wanted'); }
  if (m.open('ONE.BIN', 5) !== 7) fail(kind + ': handle 5');
  io.write(4, 1); if (m.command(4) !== 10) fail(kind + ': CLOSE of a closed handle');
  if (m.open('BIG.TAP', 0) || m.open('A513.BIN', 1) || m.open('BIG.TAP', 2)) fail(kind + ': three opens');
  if (m.open('ONE.BIN', 1) !== 10) fail(kind + ': open on an open handle');
  // two handles in turns, across a sector boundary and a gap in the chain
  const big = data(70000, 3 + Object.keys(FILES).indexOf('BIG.TAP')), a513 = data(513, 3 + Object.keys(FILES).indexOf('A513.BIN'));
  let p0 = [], p1 = [];
  for (let i = 0; i < 20; i++) { io.write(4, 0); p0.push(m.read(700)); io.write(4, 1); p1.push(m.read(37)); }
  if (!Buffer.concat(p0).equals(big.subarray(0, 14000))) fail(kind + ': handle 0 in turns');
  if (!Buffer.concat(p1).equals(a513)) fail(kind + ': handle 1 in turns');
  io.write(4, 0); io.write(7, 1); if (!(m.status() & 2) || io.read(3) !== 10) fail(kind + ': a write to a handle open for reading: ' + io.read(3));
  if (m.command(11)) fail(kind + ': DISCARD');
  io.write(4, 2); if (!m.read(256).equals(big.subarray(0, 256))) fail(kind + ': the third handle');
  m.note();
}
{ const m = machine({ image: image('nofiles', { folder: false }) }); if (m.open('ONE.BIN') !== 2) fail('no FILES folder: not "not found"'); m.note(); }
{ const m = machine({ noCard: true }); const e = m.open('ONE.BIN'); if (e !== 1) fail('no card: error ' + e); if (m.status() & 8) fail('no card: MEDIA'); m.note(); }
// the card pulled with a file open, and put back: error 6 for that handle
{ const m = machine({ image: cards.fat16 }); if (m.open('BIG.TAP', 0)) fail('pull: open'); m.read(300); m.card.powerCycle();
  if (m.open('ONE.BIN', 1)) fail('pull: the next open'); m.io.write(4, 0); if (!(m.status() & 2)) fail('pull: the old handle has no error'); m.note(); }
// ---------------------------------------------------------------- step B: DIR, INFO, 17 files, $CD, no card, card pulled
const mtool = (cmd, args) => { const r = spawnSync(cmd, args, { encoding: 'utf8' }); if (r.status !== 0) throw new Error(cmd + ' ' + args.join(' ') + ': ' + r.stderr); return r.stdout; };
// the folder as the PC's own tool reads it, in folder order: the files whose short name the 2068 can write (mdir prints the short name in columns 1-12)
const listed = (img) => mtool('mdir', ['-i', img, '::/FILES']).split('\n').map((l) => /^(.{8}) (.{3}) +(\d+) \d{4}-/.exec(l.toUpperCase())).filter(Boolean)
  .map((x) => ({ name: x[1].trimEnd() + (x[2].trim() ? '.' + x[2].trimEnd() : ''), size: +x[3] })).filter((e) => /^[A-Z0-9_-]{1,8}(\.[A-Z0-9_-]{1,3})?$/.test(e.name));
const freeOf = (img) => Number(/([\d ]+) bytes free/.exec(mtool('mdir', ['-i', img, '::/']))[1].replace(/ /g, ''));
const value = (m) => m.size();
// one page: DIR from 'from' on handle h; -> { error } or { entries, eof, avail }
function page(m, from, h = 0) {
  m.io.write(4, h); for (let i = 0; i < 4; i++) m.io.write(8 + i, (from >>> (8 * i)) & 255);
  const e = m.command(7); if (e) return { error: e };
  const avail = m.io.read(5) | (m.io.read(6) << 8), eof = !!(m.status() & 4), bytes = [];
  for (let i = 0; i < avail; i++) bytes.push(m.io.read(7));
  const entries = [];
  for (let i = 0; i < avail; i += 16) { const b = Buffer.from(bytes.slice(i, i + 16)); entries.push({ name: b.toString('latin1', 0, 12).replace(/\0+$/, ''), size: b.readUInt32LE(12) }); }
  return { entries, eof, avail };
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function info(m) { const e = m.command(8); return e ? { error: e } : { free: value(m) }; }

for (const [kind, path] of Object.entries(cards)) {
  // names the 2068 cannot write (a PC's "~" alias, a space) are not listed; a folder is not listed
  for (const n of ['a long name.txt', 'b c']) { writeFileSync(DIR + 'tmp', 'x'); mtool('mcopy', ['-o', '-i', path, DIR + 'tmp', '::/FILES/' + n]); }
  const m = machine({ image: path, busyCount: 3 }), want = listed(path);
  const p = page(m, 0);
  if (p.error || !same(p.entries, want) || !p.eof) fail(kind + ' DIR: ' + JSON.stringify(p) + ' wanted ' + JSON.stringify(want));
  if (want.length !== Object.keys(FILES).length + 1) fail(kind + ' DIR: ' + want.length + ' names in the folder, the test expects ' + (Object.keys(FILES).length + 1));
  if (!(m.status() & 32)) fail(kind + ': the handle of a DIR is not open');
  m.io.read(7); if (!(m.status() & 2) || m.io.read(3) !== 8) fail(kind + ': a read past a DIR page: error ' + m.io.read(3));
  m.io.write(7, 1); if (!(m.status() & 2) || m.io.read(3) !== 10) fail(kind + ': a write to a DIR handle: error ' + m.io.read(3));
  if (m.command(1) !== 10) fail(kind + ': OPEN on a DIR handle');
  const past = page(m, 100); if (past.error || past.avail !== 0 || !past.eof) fail(kind + ' DIR from 100: ' + JSON.stringify(past));
  const huge = page(m, 0x10000); if (huge.error || huge.avail !== 0) fail(kind + ' DIR from 65536: ' + JSON.stringify(huge));
  if (m.command(4) || (m.status() & 32)) fail(kind + ': CLOSE of a DIR handle');
  if (m.open('ONE.BIN', 1)) fail(kind + ': open beside'); if (page(m, 0, 1).error !== 10) fail(kind + ': DIR on a handle with a file open');
  // $CD: m: is absent for the next command only
  m.io.write(13, 1); if (m.io.read(13) !== 1) fail(kind + ': $CD reads ' + m.io.read(13));
  const mdir = page(m, 0); if (mdir.error !== 1) fail(kind + ' DIR of m:: ' + JSON.stringify(mdir));
  if (m.io.read(13) !== 0 || page(m, 0).error) fail(kind + ': $CD is not used up');
  m.io.write(13, 1); if (info(m).error !== 1) fail(kind + ': INFO of m:'); if (info(m).error) fail(kind + ': INFO after m:');
  m.io.write(13, 1); m.io.write(4, 2); if (m.open('ONE.BIN', 2) !== 1) fail(kind + ': OPEN on m:'); if (m.open('ONE.BIN', 2)) fail(kind + ': OPEN after m:');
  m.io.write(13, 1); m.io.write(13, 0); if (info(m).error) fail(kind + ': $CD written 0');
  // INFO against the PC's tool
  const f = info(m), pc = freeOf(path); if (f.error || f.free !== pc) fail(kind + ' INFO: ' + JSON.stringify(f) + ', the PC says ' + pc);
  if (info(m).free !== pc) fail(kind + ' INFO again');
  m.note();
}
// 17 files and exactly 16; an empty folder; no folder
for (const count of [17, 16, 0]) {
  const path = image('dir' + count, { folder: false }); mtool('mmd', ['-i', path, '::/FILES']);
  for (let i = 1; i <= count; i++) { writeFileSync(DIR + 'tmp', data(i * 3, i)); mtool('mcopy', ['-o', '-i', path, DIR + 'tmp', '::/FILES/F' + String(i).padStart(2, '0') + '.TXT']); }
  const m = machine({ image: path }), want = listed(path), a = page(m, 0);
  if (a.error || !same(a.entries, want.slice(0, 16)) || a.eof !== (count <= 16)) fail(count + ' files, page 1: ' + JSON.stringify(a));
  if (m.status() & 1) fail(count + ' files: BUSY after the page was read');
  if (count === 17) { const b = page(m, 16); if (b.error || !same(b.entries, want.slice(16)) || !b.eof) fail('17 files, page 2: ' + JSON.stringify(b)); }
  if (m.command(4)) fail(count + ' files: close');
  m.note();
}
{ const m = machine({ image: image('nofiles2', { folder: false }) }), p = page(m, 0); if (p.error || p.avail !== 0 || !p.eof) fail('DIR with no FILES folder: ' + JSON.stringify(p)); if (info(m).error) fail('INFO with no FILES folder'); m.note(); }
// INFO without a usable FSInfo count: the FAT is counted, at most 60 frames a call, never too much
for (const [kind, fast] of [['FSInfo unknown', false], ['FSInfo unknown, frames going by', true]]) {
  const path = image('nofsinfo'), pc = freeOf(path), raw = readFileSync(path);
  raw.writeUInt32LE(0xFFFFFFFF, 512 + 0x1E8);
  writeFileSync(path, raw);
  const m = machine({ image: path });
  if (fast) { const read = m.io.read; m.io.read = (r) => { if (r === 1) for (let i = 0; i < 4; i++) m.io.tick(); return read(r); }; }
  let calls = 0, last = 0;
  while (calls < 500) { const f = info(m); calls++; if (f.error) { fail(kind + ': error ' + f.error); break; } if (f.free > pc || f.free < last) { fail(kind + ': ' + f.free + ' after ' + last + ', the PC says ' + pc); break; } last = f.free; if (f.free === pc) break; }
  if (last !== pc) fail(kind + ': ' + last + ' after ' + calls + ' calls, the PC says ' + pc);
  if (fast && calls < 2) fail(kind + ': the count was not cut into calls');
  console.log(kind + ': ' + calls + ' call(s)');
  m.note();
}
// no card at all; a card pulled with a file open, and put back
{ const m = machine({ noCard: true }); if (page(m, 0).error !== 1) fail('no card: DIR'); if (info(m).error !== 1) fail('no card: INFO'); if (m.status() & 8) fail('no card: MEDIA after INFO'); m.note(); }
{ const o = { image: cards.fat32 }, m = machine(o); if (m.open('BIG.TAP', 0)) fail('pulled: open'); if (info(m).error || !(m.status() & 8)) fail('pulled: INFO before');
  m.card.noCard = true; m.card.powerCycle();
  if (page(m, 0, 1).error !== 1) fail('pulled: DIR'); if (m.status() & 8) fail('pulled: MEDIA'); if (info(m).error !== 1) fail('pulled: INFO');
  m.card.noCard = false; m.card.powerCycle();
  if (page(m, 0, 1).error) fail('put back: DIR'); if (!(m.status() & 8)) fail('put back: MEDIA'); if (info(m).error) fail('put back: INFO');
  m.io.write(4, 0); if (!(m.status() & 2) || m.io.read(3) !== 6) fail('put back: the old handle: error ' + m.io.read(3));
  m.io.write(4, 1); if ((m.status() & 2) || m.io.read(3) !== 0) fail('put back: another handle shows the failure');
  m.note(); }
if (longest > 112896) fail('longest visit ' + longest + ' T, over 4 ms');
else if (longest > 42336) console.log('NOTE: longest visit ' + longest + ' T, over 1.5 ms');
console.log((failed ? 'FAILED' : 'ok') + ': longest visit ' + longest + ' T');
process.exit(failed ? 1 : 0);
