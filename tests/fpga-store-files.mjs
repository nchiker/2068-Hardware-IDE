// Ours (storage S4), MIT. The storage program reads files (fpga/store/fat.inc, files.inc) on the JS bench, from cards made by the system's own tools (mkfs.fat, mmd, mcopy), through the registers a 2068
// program uses: OPEN_READ, the byte stream with its refills, BUSY, EOF, XOR, CLOSE, and the errors. No visit over 4 ms (112,896 T at 8x), reported from 1.5 ms (STORAGE_REDESIGN.md 5). Exit 77 when a tool is missing.
"use strict";
import { mkdirSync, rmSync, openSync, ftruncateSync, closeSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { buildStore } from '../fpga/build/store.mjs';
import { createStoreBench } from '../fpga/sim/store/bench.mjs';
import { makeCard } from '../fpga/sim/boot/boot-bench.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), DIR = ROOT + 'out/fpga/store/cards/files/';
for (const t of ['mkfs.fat', 'mmd', 'mcopy']) if (spawnSync('which', [t]).status !== 0) { console.log('NOT RUN: ' + t + ' not found'); process.exit(77); }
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
if (longest > 112896) fail('longest visit ' + longest + ' T, over 4 ms');
else if (longest > 42336) console.log('NOTE: longest visit ' + longest + ' T, over 1.5 ms');
console.log((failed ? 'FAILED' : 'ok') + ': longest visit ' + longest + ' T');
process.exit(failed ? 1 : 0);
