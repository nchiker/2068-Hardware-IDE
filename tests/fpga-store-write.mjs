// Ours (storage step C), MIT. The storage program writes (fpga/store/write.inc) on the JS bench, on cards made by the system's own tools, through the registers a 2068 program uses:
// OPEN_WRITE, OPEN_APPEND, FLUSH, CLOSE, DISCARD, ERASE, with one to four files open for writing. After each scene the card as it now is goes to a file: fsck.fat must find nothing, and every file
// must hold what it should. A power cut after every single card write: each file is the old or the new one, whole, and fsck.fat may report only lost clusters, the free count,
// FAT copies that differ, or a chain longer than its file. Also a full card, a folder that grows, read-only cards. No visit over 4 ms. Exit 77 when a tool is missing.
//   node tests/fpga-store-write.mjs
"use strict";
import { mkdirSync, rmSync, openSync, ftruncateSync, closeSync, writeFileSync, readFileSync, copyFileSync, writeSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { buildStore } from '../fpga/build/store.mjs';
import { createStoreBench } from '../fpga/sim/store/bench.mjs';
import { makeCard } from '../fpga/sim/boot/boot-bench.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), DIR = ROOT + 'out/fpga/store/cards/write/';
for (const t of ['mkfs.fat', 'mmd', 'mcopy', 'mdir', 'mattrib', 'fsck.fat']) if (spawnSync('which', [t]).status !== 0) { console.log('NOT RUN: ' + t + ' not found'); process.exit(77); }
const tool = (cmd, args) => { const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 26 }); if (r.status !== 0) throw new Error(cmd + ' ' + args.join(' ') + ': ' + r.stderr + r.stdout); return r.stdout; };
let failed = 0, longest = 0;
const fail = (m) => { failed++; console.log('FAIL ' + m); };
rmSync(DIR, { recursive: true, force: true }); mkdirSync(DIR, { recursive: true });
const data = (n, seed) => Buffer.from(Uint8Array.from({ length: n }, (_, i) => (i * 13 + seed + (i >> 9) * 7) & 255));
const prog = buildStore().bin;
const put = (img, name, bytes, dir = 'FILES/') => { writeFileSync(DIR + 'tmp', bytes); tool('mcopy', ['-o', '-i', img, DIR + 'tmp', '::/' + dir + name]); };

// FAT32 with one sector a cluster (every growth goes through the FAT), FAT16 with four
function image(name, { fat16 = false, kb = fat16 ? 65536 : 34000, folder = true, extra = [] } = {}) {
  const path = DIR + name + '.img';
  rmSync(path, { force: true }); const fd = openSync(path, 'w'); ftruncateSync(fd, kb * 1024); closeSync(fd);
  tool('mkfs.fat', ['-F', fat16 ? '16' : '32', '-s', fat16 ? '4' : '1', ...extra, path, String(kb)]);
  if (folder) tool('mmd', ['-i', path, '::/FILES']);
  return path;
}

// ---- the machine: a program that writes and reads through the registers
function machine(img, cardOptions = {}) {
  const card = makeCard({ image: img, busyCount: 3, writeBusy: 20000, ...cardOptions }), bench = createStoreBench({ prog, card });
  card.now = () => bench.T;
  const log = [], set = card.written.set.bind(card.written);
  card.written.set = (s, d) => { log.push([s, Buffer.from(d)]); return set(s, d); };
  const io = bench.io;
  const status = () => io.read(1);
  const wait = (what) => { for (let n = 0; n < 400000; n++) { if (!(status() & 1)) return true; if (n % 4 === 3) io.tick(); } fail(what + ': BUSY stays'); return false; };
  const command = (c) => { io.write(2, c); wait('command ' + c); longest = Math.max(longest, bench.maxVisitT); return (status() & 2) ? io.read(3) : 0; };
  const name = (n) => { for (const c of n) io.write(7, c.charCodeAt(0)); io.write(7, 0); };
  const open = (n, mode, h = 0) => { io.write(4, h); name(n); return command(mode); };
  const size = () => [0, 1, 2, 3].reduce((a, i) => a + io.read(8 + i) * 2 ** (8 * i), 0);
  // as a program writes: BUSY waited for when the buffer is full; returns the error (0: all taken)
  const writeBytes = (bytes) => {
    const before = status() & 2;                                     // the last command's error stays in $C1 until the next command
    for (let i = 0; i < bytes.length;) {
      if (!wait('write')) return -1;
      if ((status() & 2) > before || (before && !(io.read(5) | io.read(6)) && !(status() & 1))) return io.read(3);
      const room = io.read(5) | (io.read(6) << 8);
      if (!room) { fail('write: no room and not busy'); return -1; }
      for (let k = 0; k < room && i < bytes.length; k++, i++) io.write(7, bytes[i]);
    }
    wait('write'); longest = Math.max(longest, bench.maxVisitT);
    return (status() & 2) > before ? io.read(3) : 0;
  };
  const read = (n) => {
    const out = [];
    while (out.length < n) { if (!wait('read')) break; const a = io.read(5) | (io.read(6) << 8); if (!a) break; for (let i = 0; i < a && out.length < n; i++) out.push(io.read(7)); }
    return Buffer.from(out);
  };
  const erase = (n, h = 0) => { io.write(4, h); name(n); return command(6); };
  return { card, bench, io, log, status, wait, command, name, open, size, writeBytes, read, erase };
}
const OPENR = 1, OPENW = 2, OPENA = 3, CLOSE = 4, FLUSH = 5, DIRC = 7, INFO = 8, ABORT = 9, DISCARD = 11;

// ---- looking at the card as it now is
function snapshot(img, log, to) { copyFileSync(img, to); const fd = openSync(to, 'r+'); for (const [s, d] of log) writeSync(fd, d, 0, 512, s * 512); closeSync(fd); return to; }
function fsck(img) { const r = spawnSync('fsck.fat', ['-n', img], { encoding: 'utf8' }); return { status: r.status, out: r.stdout + r.stderr }; }
function files(img) {
  const out = DIR + 'files'; rmSync(out, { recursive: true, force: true }); mkdirSync(out);
  const r = spawnSync('mcopy', ['-n', '-s', '-i', img, '::/FILES', out], { encoding: 'utf8' });
  const got = {};
  if (r.status === 0) for (const f of readdirSync(out + '/FILES', { withFileTypes: true })) if (f.isFile()) got[f.name.toUpperCase()] = readFileSync(out + '/FILES/' + f.name);
  return { got, error: r.status ? r.stderr : null };
}
function check(label, img, log, want) {
  const s = snapshot(img, log, DIR + 'snap.img'), f = fsck(s);
  if (f.status !== 0 || /differ|wrong|orphan|Reclaim|unused|Truncat|invalid|Bad|Free cluster summary/i.test(f.out)) fail(label + ': fsck: ' + f.out.trim().split('\n').slice(1, 8).join(' | '));
  const { got, error } = files(s);
  if (error) fail(label + ': ' + error);
  for (const [n, b] of Object.entries(want)) if (!got[n]) fail(label + ': ' + n + ' is missing'); else if (!got[n].equals(b)) { let i = 0; while (i < b.length && got[n][i] === b[i]) i++; fail(label + ': ' + n + ' is ' + got[n].length + ' bytes, ' + b.length + ' wanted, first difference at ' + i); }
  for (const n of Object.keys(got)) if (!(n in want)) fail(label + ': ' + n + ' should not be there');
  return s;
}
const freeOf = (img) => Number(/([\d ]+) bytes free/.exec(tool('mdir', ['-i', img, '::/']))[1].replace(/ /g, ''));

const KEEP = { 'STAY.BIN': data(4096, 2) };
function base(name, opts) {
  const img = image(name, opts);
  if (opts?.folder === false) return img;
  put(img, 'HOLE.BIN', data(1500, 1)); put(img, 'STAY.BIN', KEEP['STAY.BIN']); tool('mdel', ['-i', img, '::/FILES/HOLE.BIN']);
  return img;
}

// ---------------------------------------------------------------- write, replace, append, flush, discard, erase
for (const [kind, fat16] of [['fat32', false], ['fat16', true]]) {
  const img = base(kind, { fat16 }), m = machine(img), { io } = m, want = { ...KEEP };
  const step = (label) => check(kind + ' ' + label, img, m.log, want);
  const save = (n, bytes, mode = OPENW, label = n) => {
    let e = m.open(n, mode); if (e) return fail(kind + ' ' + label + ': open error ' + e);
    e = m.writeBytes(bytes); if (e) return fail(kind + ' ' + label + ': write error ' + e);
    const x = io.read(12); if (x !== bytes.reduce((a, b) => a ^ b, 0)) fail(kind + ' ' + label + ': XOR ' + x);
    e = m.command(CLOSE); if (e) return fail(kind + ' ' + label + ': close error ' + e);
    if (m.status() & 33) fail(kind + ' ' + label + ': OPEN or BUSY after CLOSE');
  };
  let seed = 20;
  for (const len of [0, 1, 255, 256, 257, 511, 512, 513, 2048, 70000]) { const n = 'N' + len + '.BIN', b = data(len, seed++); save(n, b); want[n] = b; }
  step('new files');
  // the same machine reads them back
  for (const n of ['N0.BIN', 'N513.BIN', 'N70000.BIN']) { if (m.open(n, OPENR, 1)) fail(kind + ' read ' + n); if (m.size() !== want[n].length || !m.read(want[n].length).equals(want[n])) fail(kind + ' read back ' + n); m.command(CLOSE); }
  // replace: longer, shorter, empty
  for (const [n, len] of [['N1.BIN', 3000], ['N70000.BIN', 5], ['STAY.BIN', 0], ['STAY.BIN', 4096]]) { const b = data(len, seed++); save(n, b); want[n] = b; }
  step('replaced');
  // append at every kind of place: in a sector, on a sector's end, on a cluster's end, on an empty file, on a missing one
  for (const [n, len] of [['N257.BIN', 10], ['N512.BIN', 700], ['N2048.BIN', 3000], ['N0.BIN', 300], ['NEW.LOG', 100], ['NEW.LOG', 2000], ['N511.BIN', 1], ['N511.BIN', 1]]) {
    const b = data(len, seed++), before = want[n] ?? Buffer.alloc(0);
    if (m.open(n, OPENA)) { fail(kind + ' append ' + n + ': open'); continue; }
    if (m.size() !== before.length) fail(kind + ' append ' + n + ': size ' + m.size() + ', ' + before.length);
    if (m.writeBytes(b) || m.command(CLOSE)) fail(kind + ' append ' + n);
    want[n] = Buffer.concat([before, b]);
  }
  step('appended');
  // FLUSH keeps; more is written; CLOSE keeps the rest
  { const a = data(1234, seed++), b = data(3000, seed++);
    if (m.open('LOG.TXT', OPENW) || m.writeBytes(a) || m.command(FLUSH)) fail(kind + ' flush');
    check(kind + ' after FLUSH', img, m.log.slice(), { ...want, 'LOG.TXT': a }).length;
    if (m.writeBytes(b) || m.command(CLOSE)) fail(kind + ' after flush');
    want['LOG.TXT'] = Buffer.concat([a, b]); step('flushed and closed'); }
  // DISCARD: a new file is gone, a replaced one is the old one, an appended one too; what FLUSH kept stays
  for (const [n, mode] of [['GONE.BIN', OPENW], ['N513.BIN', OPENW], ['N513.BIN', OPENA], ['N0.BIN', OPENA]]) {
    if (m.open(n, mode) || m.writeBytes(data(5000, seed++)) || m.command(DISCARD)) fail(kind + ' discard ' + n + ' ' + mode);
    if (m.status() & 34) fail(kind + ' discard: status ' + m.status());
    step('discard ' + n + ' mode ' + mode);
  }
  { const a = data(700, seed++); if (m.open('KEPT.BIN', OPENW) || m.writeBytes(a) || m.command(FLUSH) || m.writeBytes(data(9000, seed++)) || m.command(DISCARD)) fail(kind + ' discard after flush'); want['KEPT.BIN'] = a; step('discard after FLUSH'); }
  // ERASE
  for (const n of ['N70000.BIN', 'N0.BIN', 'LOG.TXT']) { if (m.erase(n)) fail(kind + ' erase ' + n); delete want[n]; }
  step('erased');
  if (m.erase('N0.BIN') !== 2) fail(kind + ' erase of a missing file: not error 2');
  // INFO against the PC's tool
  for (let i = 0; i < 200; i++) { if (m.command(INFO)) fail(kind + ' INFO'); }             // FAT16 counts over several calls
  if (m.command(INFO)) fail(kind + ' INFO'); else if (m.size() !== freeOf(snapshot(img, m.log, DIR + 'snap.img'))) fail(kind + ' INFO ' + m.size() + ', the PC says ' + freeOf(DIR + 'snap.img'));
  // a name in use; a read handle beside a writer
  if (m.open('W.BIN', OPENW, 0)) fail(kind + ' writer');
  if (m.open('W.BIN', OPENR, 1) !== 10) fail(kind + ' reading a file being written: not 10');
  if (m.open('W.BIN', OPENW, 1) !== 10) fail(kind + ' writing a file being written: not 10');
  if (m.erase('W.BIN', 1) !== 10) fail(kind + ' erasing a file being written: not 10');
  if (m.open('STAY.BIN', OPENR, 1)) fail(kind + ' reading beside a writer');
  if (m.erase('STAY.BIN', 2) !== 10) fail(kind + ' erasing an open file: not 10');
  if (m.open('STAY.BIN', OPENW, 2) !== 10) fail(kind + ' writing over an open file: not 10');
  { const b = data(3000, seed++); m.io.write(4, 0); if (m.writeBytes(b.subarray(0, 1000))) fail(kind + ' writer beside reader');
    m.io.write(4, 1); if (!m.read(600).equals(want['STAY.BIN'].subarray(0, 600))) fail(kind + ' reader beside writer');
    m.io.write(4, 0); if (m.writeBytes(b.subarray(1000))) fail(kind + ' writer goes on');
    m.io.read(7); if (!(m.status() & 2) || m.io.read(3) !== 10) fail(kind + ' a read of a write handle: ' + m.io.read(3));
    if (m.command(DIRC) !== 10) fail(kind + ' DIR on a write handle: not 10');
    m.io.write(13, 1); if (m.command(CLOSE)) fail(kind + ' CLOSE leaves $CD alone'); want['W.BIN'] = b;
    if (m.open('V.BIN', OPENW, 2) !== 1) fail(kind + ' OPEN_WRITE on m:: not 1');
    m.io.write(4, 1); m.command(CLOSE); }
  for (const [n, code] of [['BAD NAME', 3], ['', 3]]) if (m.open(n, OPENW) !== code) fail(kind + ' open "' + n + '"');
  m.io.write(4, 3); if (m.command(FLUSH) !== 10) fail(kind + ' FLUSH of a closed handle');
  if (m.command(ABORT) !== 10) fail(kind + ' ABORT with nothing running changes the error');
  step('names in use');
}

// ---------------------------------------------------------------- several files open for writing (REMAINING_PLAN.md A)
// pieces[h] bytes at a time go to handle h, in turn, until every file has been sent; returns false after a failure
function inTurn(m, label, list, piece) {
  const at = list.map(() => 0);
  for (let more = true; more;) {
    more = false;
    for (let i = 0; i < list.length; i++) {
      const { h, bytes } = list[i]; if (at[i] >= bytes.length) continue;
      const n = Math.min(piece(i), bytes.length - at[i]);
      m.io.write(4, h); const e = m.writeBytes(bytes.subarray(at[i], at[i] + n));
      if (e) { fail(label + ': handle ' + h + ' error ' + e + ' at ' + at[i]); return false; }
      at[i] += n; more = true;
    }
  }
  return true;
}
const closeH = (m, h, cmd = CLOSE) => { m.io.write(4, h); return m.command(cmd); };
for (const [kind, fat16] of [['fat32', false], ['fat16', true]]) {
  // two in turn, 256 bytes at a time, both new: their entries lie in one folder sector. No FILES folder yet, so the first CLOSE makes it.
  { const img = image('two' + kind, { fat16, folder: false }), m = machine(img), a = data(20 * 256, 60), b = data(20 * 256, 61);
    if (m.open('ONE', OPENW, 0) || m.open('TWO', OPENW, 1)) fail(kind + ' two: open');
    const from = m.log.length;
    inTurn(m, kind + ' two', [{ h: 0, bytes: a }, { h: 1, bytes: b }], () => 256);
    if (closeH(m, 0) || closeH(m, 1)) fail(kind + ' two: close');
    check(kind + ' two in turn', img, m.log, { ONE: a, TWO: b });
    console.log(kind + ': two files of ' + a.length + ' bytes in turn: ' + (m.log.length - from) + ' sector writes');
  }
  // four, random sizes and pieces; one replaces, one appends, one is new, one is discarded while the others go on; then all four handles again
  { const img = base('four' + kind, { fat16 }), m = machine(img), old = data(900, 62), lf = data(1300, 63), want = { ...KEEP };
    put(img, 'REPL.BIN', old); put(img, 'APP.BIN', lf);
    let r = 7; const rnd = (n) => { r = (r * 48271) % 0x7FFFFFFF; return r % n; };
    for (let round = 0; round < 3; round++) {
      const list = [0, 1, 2, 3].map((h) => ({ h, bytes: data(1 + rnd(9000), 70 + round * 4 + h) }));
      const names = ['REPL.BIN', 'APP.BIN', 'NEW' + round, 'GONE' + round], before = want['APP.BIN'] ?? lf;
      for (const h of [0, 1, 2, 3]) if (m.open(names[h], h === 1 ? OPENA : OPENW, h)) fail(kind + ' four: open ' + names[h]);
      const half = list.map(({ h, bytes }) => ({ h, bytes: bytes.subarray(0, bytes.length >> 1) })), rest = list.map(({ h, bytes }) => ({ h, bytes: bytes.subarray(bytes.length >> 1) }));
      inTurn(m, kind + ' four', half, () => 1 + rnd(700));
      if (closeH(m, 3, DISCARD)) fail(kind + ' four: discard');
      inTurn(m, kind + ' four', rest.slice(0, 3), () => 1 + rnd(700));
      for (const h of [2, 0, 1]) if (closeH(m, h)) fail(kind + ' four: close ' + h);
      want['REPL.BIN'] = list[0].bytes; want['APP.BIN'] = Buffer.concat([before, list[1].bytes]); want[names[2]] = list[2].bytes;
      check(kind + ' four, round ' + round, img, m.log, want);
    }
  }
  // the card runs full with two open: each says 4 or keeps its file whole, and closing frees what a failed one had taken
  { const img = base('full2' + kind, { fat16, kb: fat16 ? 10240 : 34000 }), m = machine(img), want = { ...KEEP };
    put(img, 'BIG.BIN', Buffer.alloc(freeOf(img) - 8 * (fat16 ? 2048 : 512), 7)); want['BIG.BIN'] = readFileSync(DIR + 'tmp');
    const a = data(512, 64), b = data(40000, 65);
    if (m.open('A.BIN', OPENW, 0) || m.open('B.BIN', OPENW, 1)) fail(kind + ' full two: open');
    m.io.write(4, 0); if (m.writeBytes(a)) fail(kind + ' full two: A');
    m.io.write(4, 1); const e = m.writeBytes(b); if (e !== 4) fail(kind + ' full two: error ' + e + ', 4 wanted');
    const cb = closeH(m, 1); if (cb !== 4) fail(kind + ' full two: CLOSE of the full one says ' + cb);
    const ca = closeH(m, 0); if (ca) fail(kind + ' full two: CLOSE of the other says ' + ca); want['A.BIN'] = a;
    check(kind + ' full card with two open', img, m.log, want);
  }
}
// the card pulled with two files being written: both handles fail, nothing goes to the card put in its place
{ const img = base('pull2', {}), m = machine(img);
  if (m.open('A.BIN', OPENW, 0) || m.open('B.BIN', OPENW, 1) || !inTurn(m, 'pull two', [{ h: 0, bytes: data(2000, 1) }, { h: 1, bytes: data(2000, 2) }], () => 256)) fail('pull two: write');
  const before = m.log.length; m.card.powerCycle();
  for (const h of [0, 1]) { const e = closeH(m, h); if (e !== 6) fail('pull two: CLOSE ' + h + ' says ' + e); if (m.status() & 32) fail('pull two: handle ' + h + ' stays open'); }
  if (m.log.length !== before) fail('pull two: ' + (m.log.length - before) + ' sectors written after the card was pulled'); }

// ---------------------------------------------------------------- a command that comes while a full buffer is still being written (the program did not wait)
{ const img = base('race', {}), m = machine(img, { writeBusy: 200000 }), a = data(1024, 50), want = { ...KEEP, 'R.BIN': a };
  if (m.open('R.BIN', OPENW, 0)) fail('race: open');
  for (let i = 0; i < 1024; i++) { if (i % 256 === 0) m.wait('race'); m.io.write(7, a[i]); }
  if (!(m.status() & 1)) fail('race: the card is not busy any more: the test tries nothing');
  if (m.command(CLOSE)) fail('race: CLOSE while busy');
  if (m.open('S.BIN', OPENW, 0)) fail('race: open 2'); for (let i = 0; i < 512; i++) { if (i % 256 === 0) m.wait('race'); m.io.write(7, a[i]); }
  if (m.open('STAY.BIN', OPENR, 1)) fail('race: a read open while the writer is busy'); if (!m.read(4096).equals(KEEP['STAY.BIN'])) fail('race: read beside');
  m.io.write(4, 0); if (m.command(CLOSE)) fail('race: close 2'); want['S.BIN'] = a.subarray(0, 512);
  if (m.command(DIRC) !== 0) fail('race: DIR'); m.command(CLOSE);
  check('race', img, m.log, want); }

// ---------------------------------------------------------------- a PC's folder and files: a subfolder, a read-only file, a long name
{ const img = base('pc', {}), want = { ...KEEP };
  tool('mmd', ['-i', img, '::/FILES/SUB']);
  put(img, 'LOCKED.TXT', data(100, 9)); tool('mattrib', ['-i', img, '+r', '::/FILES/LOCKED.TXT']); want['LOCKED.TXT'] = data(100, 9);
  // long names, one of them over a sector boundary of the folder: their short names are what the registers use
  for (let i = 0; i < 6; i++) { const b = data(200 + i, i); put(img, 'a rather long file name number ' + i + ' of six.text', b); }
  const shorts = tool('mdir', ['-i', img, '::/FILES']).split('\n').map((l) => /^([A-Z0-9_~-]{1,8}) +TEX /.exec(l)).filter(Boolean).map((x) => x[1]);
  const m = machine(img);
  for (const [op, n, code] of [[OPENW, 'SUB', 3], [OPENA, 'SUB', 3], [OPENW, 'LOCKED.TXT', 5], [OPENA, 'LOCKED.TXT', 5]]) { const e = m.open(n, op); if (e !== code) fail('pc open ' + n + ' ' + op + ': ' + e + ', ' + code + ' wanted'); }
  if (m.erase('SUB') !== 3) fail('pc erase of a folder'); if (m.erase('LOCKED.TXT') !== 5) fail('pc erase of a read-only file');
  if (shorts.length !== 6) fail('pc: the long names: ' + shorts.length);
  if (m.log.length) fail('pc: a refused command wrote ' + m.log.length + ' sectors');
  // the short names have "~": the registers cannot write them, so the LFN removal is tried on names the PC gave in lower case
  for (let i = 0; i < 20; i++) put(img, 'mxCs' + i + '.Txt', data(10 + i, i));
  const m2 = machine(img);
  for (let i = 0; i < 20; i++) { const e = m2.erase('MXCS' + i + '.TXT'); if (e) fail('pc erase with a long name ' + i + ': error ' + e); }
  const s = snapshot(img, m2.log, DIR + 'snap.img'), f = fsck(s);
  if (f.status !== 0 || /orphan|long file name|Reclaim|unused|Free cluster/i.test(f.out)) fail('pc: fsck after erasing names with long-name entries: ' + f.out.trim().split('\n').slice(1, 8).join(' | '));
  if (/mxCs/i.test(tool('mdir', ['-i', s, '::/FILES']))) fail('pc: an erased name is still listed');
}

// ---------------------------------------------------------------- no FILES folder: the first write makes it; a folder that grows (FAT32 one sector a cluster: 16 entries each)
for (const [kind, fat16] of [['fat32', false], ['fat16', true]]) {
  const img = image('nof' + kind, { fat16, folder: false }), m = machine(img), want = {};
  if (m.erase('A') !== 2) fail(kind + ' erase with no folder');
  if (m.log.length) fail(kind + ' erase with no folder wrote');
  for (let i = 0; i < 40; i++) { const n = 'F' + i + '.TXT', b = data(i * 7, i); if (m.open(n, OPENW) || m.writeBytes(b) || m.command(CLOSE)) { fail(kind + ' folder: ' + n); break; } want[n] = b; }
  check(kind + ' folder made and grown', img, m.log, want);
}
// the FAT32 root itself grows when FILES must go into a full one
{ const img = image('fullroot', { folder: false });
  for (let i = 0; i < 16; i++) put(img, 'R' + i, data(1, i), '');
  const m = machine(img); if (m.open('A', OPENW) || m.writeBytes(data(5, 1)) || m.command(CLOSE)) fail('full root');
  check('full root', img, m.log, { A: data(5, 1) });
}

// ---------------------------------------------------------------- a full card
for (const [kind, fat16, kb] of [['fat32', false, 34000], ['fat16', true, 10240]]) {
  const img = base('full' + kind, { fat16, kb }), m = machine(img), want = { ...KEEP };
  put(img, 'BIG.BIN', Buffer.alloc(freeOf(img) - 6 * (fat16 ? 2048 : 512), 7)); want['BIG.BIN'] = readFileSync(DIR + 'tmp');
  if (m.open('FULL.BIN', OPENW)) fail(kind + ' full: open');
  const e = m.writeBytes(data(40000, 3)); if (e !== 4) fail(kind + ' full: error ' + e + ', 4 wanted');
  const c = m.command(CLOSE); if (c !== 4) fail(kind + ' full: CLOSE says ' + c);
  if (m.status() & 32) fail(kind + ' full: still open');
  check(kind + ' full card after CLOSE', img, m.log, want);
  // the same with DISCARD, and a file that does fit then
  if (m.open('FULL.BIN', OPENW) || m.writeBytes(data(40000, 3)) !== 4 || m.command(DISCARD)) fail(kind + ' full: discard');
  const fits = data(1000, 4); if (m.open('FITS.BIN', OPENW) || m.writeBytes(fits) || m.command(CLOSE)) fail(kind + ' full: a file that fits'); want['FITS.BIN'] = fits;
  check(kind + ' full card', img, m.log, want);
}
// the folder cannot grow on a card with nothing left (16 entries to its one cluster)
{ const img = base('fulldir', {}), want = { ...KEEP };
  for (let i = 0; i < 12; i++) { put(img, 'S' + i, data(1, i)); want['S' + i] = data(1, i); }
  put(img, 'BIG.BIN', Buffer.alloc(freeOf(img), 7)); want['BIG.BIN'] = readFileSync(DIR + 'tmp');
  const m = machine(img); if (m.open('MORE', OPENW)) fail('full folder: open');
  const e = m.command(CLOSE); if (e !== 4) fail('full folder: CLOSE says ' + e + ', 4 wanted');
  check('full folder', img, m.log, want); }

// ---------------------------------------------------------------- a full card says so soon, not after seconds (code review 5): 66,920 clusters. A visit is the measure; LeapNext gives up at 180 frames
for (const [label, known, limit] of [['count not known', false, 2400], ['the card says 0 free', true, 150]]) {
  const img = base('fulltime', {}), want = { ...KEEP };
  put(img, 'BIG.BIN', Buffer.alloc(freeOf(img), 7)); want['BIG.BIN'] = readFileSync(DIR + 'tmp');
  if (!known) { const raw = readFileSync(img); raw.fill(0xFF, 512 + 0x1E8, 512 + 0x1EC); raw.writeUInt32LE(2, 512 + 0x1EC); writeFileSync(img, raw); }      // FSInfo: free count unknown, search from the start
  const m = machine(img); if (m.open('FULL.BIN', OPENW)) fail(label + ': open');
  const visits = () => m.bench.visits, before = visits();
  if (m.writeBytes(data(600, 3)) !== 4) fail(label + ': not error 4');
  const first = visits() - before; if (first > limit) fail('full card, ' + label + ': ' + first + ' visits, ' + limit + ' allowed');
  m.command(DISCARD);
  if (m.open('FULL.BIN', OPENW)) fail(label + ': open again'); const again = visits(); if (m.writeBytes(data(600, 3)) !== 4) fail(label + ': not error 4 again');
  if (visits() - again > 150) fail('full card, ' + label + ', again: ' + (visits() - again) + ' visits');
  console.log('full card, ' + label + ': ' + first + ' visits, then ' + (visits() - again));
}

// ---------------------------------------------------------------- the FAT copies differ (a command stopped between the two writes): copy 1 goes over copy 2 (F-218), unless it holds an entry no FAT can hold
for (const [label, copy, good] of [['copy 2 behind', 1, true], ['copy 1 impossible', 0, false]]) {
  const img = base('differ' + copy, {}), raw = readFileSync(img), rsv = raw.readUInt16LE(14), fatsz = raw.readUInt32LE(36);
  raw.writeUInt32LE(1, (rsv + copy * fatsz) * 512 + 100 * 4); writeFileSync(img, raw);       // the entry of cluster 100: 1 is nothing a FAT holds
  const m = machine(img);
  let code = m.open('A', OPENW); if (!code) code = m.writeBytes(data(600, 1)) || m.command(CLOSE);
  if (good) { if (code) fail(label + ': error ' + code); check(label, img, m.log, { ...KEEP, A: data(600, 1) }); }
  else {
    if (code !== 5) fail(label + ': error ' + code + ', 5 wanted');
    if (!(m.status() & 16)) fail(label + ': READ-ONLY is not set');
    if (m.log.length) fail(label + ': ' + m.log.length + ' sectors written');
  }
}

// ---------------------------------------------------------------- a program that stops looking in the middle of a command and then NEW (code review 3): after every look; a save then works and no file is torn
for (const [kind, fat16] of [['fat32', false], ['fat16', true]]) for (const what of ['erase', 'close']) {
  const img = base('new' + kind + what, { fat16 }), big = data(20000, 60), fresh = data(9000, 61), after = data(1500, 62);
  put(img, 'GONE.BIN', big);
  let stops = 0, refused = 0;
  for (let k = 0, running = true; running && k < 400; k++) {
    const m = machine(img);
    if (what === 'erase') { m.io.write(4, 0); m.name('GONE.BIN'); m.io.write(2, 6); }
    else { if (m.open('NEW.BIN', OPENW) || m.writeBytes(fresh)) fail(kind + ' NEW in ' + what + ': write'); m.io.write(2, CLOSE); }
    for (let i = 0; i < k && running; i++) running = !!(m.status() & 1);
    const left = snapshot(img, m.log, DIR + 'left.img'), m2 = machine(left);      // NEW: the program's state is gone, the card is as it was left
    let e = m2.open('AFTER.BIN', OPENW); if (!e) e = m2.writeBytes(after) || m2.command(CLOSE);
    if (e) { refused++; continue; }
    const s = snapshot(left, m2.log, DIR + 'snap.img'), f = fsck(s), { got, error } = files(s);
    if (f.status > 1 || /differ|cross|invalid|Bad |shar|Duplicate/i.test(f.out)) fail(kind + ' NEW after look ' + k + ' in ' + what + ': fsck: ' + f.out.trim().split('\n').slice(1, 8).join(' | '));
    if (error) { fail(error); continue; }
    if (!got['AFTER.BIN']?.equals(after) || !got['STAY.BIN']?.equals(KEEP['STAY.BIN'])) fail(kind + ' NEW after look ' + k + ' in ' + what + ': AFTER or STAY is wrong');
    if (got['GONE.BIN'] ? !got['GONE.BIN'].equals(big) : what !== 'erase') fail(kind + ' NEW after look ' + k + ' in ' + what + ': GONE is torn or missing');
    if (got['NEW.BIN'] && !got['NEW.BIN'].equals(fresh)) fail(kind + ' NEW after look ' + k + ' in ' + what + ': NEW is torn');
    stops++;
  }
  if (refused) fail(kind + ' NEW in ' + what + ': saving was refused after ' + refused + ' stopping places');
  console.log(kind + ' ' + what + ' then NEW: ' + stops + ' stopping places');
}

// ---------------------------------------------------------------- while CLOSE runs (code review 6): OPEN already reads 0, and a name written for another handle stays
{ const img = base('during', {}), m = machine(img);
  if (m.open('W.BIN', OPENW, 0) || m.writeBytes(data(700, 70))) fail('during CLOSE: write');
  m.io.write(2, CLOSE);
  const st = m.status(); if (!(st & 1) || (st & 32)) fail('during CLOSE: status ' + st + ', BUSY and not OPEN wanted');
  m.io.write(4, 1); m.name('STAY.BIN'); m.wait('during CLOSE');
  if (m.command(OPENR)) fail('during CLOSE: the name was lost'); else if (!m.read(100).equals(KEEP['STAY.BIN'].subarray(0, 100))) fail('during CLOSE: the file read is wrong');
  check('during CLOSE', img, m.log, { ...KEEP, 'W.BIN': data(700, 70) }); }

// ---------------------------------------------------------------- CLOSE with a full buffer still in it (count bit 8): the driver is busy refilling a reader on handle 1 when the writer's 256th byte and CLOSE come
{ const img = base('pending', {}), m = machine(img), a = data(256, 73);
  if (m.open('W.BIN', OPENW, 0) || m.open('STAY.BIN', OPENR, 1)) fail('pending: open');
  m.read(255); m.io.read(7);                                    // the reader's 256th byte: a refill starts
  m.io.write(4, 0); for (const b of a) m.io.write(7, b);
  if (m.bench.handles[0].count !== 256) fail('pending: the case tries nothing, ' + m.bench.handles[0].count + ' bytes in the buffer at CLOSE');
  if (m.command(CLOSE)) fail('pending: CLOSE');
  check('pending', img, m.log, { ...KEEP, 'W.BIN': a }); }

// ---------------------------------------------------------------- a damaged file that is only read does not end a write (code review 7)
{ const img = base('badchain', {}); put(img, 'BAD.BIN', data(3000, 71));
  const first = +/<(\d+)/.exec(tool('mshowfat', ['-i', img, '::/FILES/BAD.BIN']))[1], raw = readFileSync(img), rsv = raw.readUInt16LE(14), fatsz = raw.readUInt32LE(36);
  for (const copy of [0, 1]) raw.writeUInt32LE(1, (rsv + copy * fatsz) * 512 + first * 4);
  writeFileSync(img, raw);
  const m = machine(img), a = data(1000, 72);
  if (m.open('W.BIN', OPENW, 0) || m.writeBytes(a.subarray(0, 600))) fail('bad chain: the writer');
  let e = m.open('BAD.BIN', OPENR, 1); if (!e) { m.read(3000); e = m.status() & 2 ? m.io.read(3) : 0; }
  if (e !== 6) fail('bad chain: error ' + e + ', 6 wanted');
  m.io.write(4, 0); if (m.writeBytes(a.subarray(600)) || m.command(CLOSE)) fail('bad chain: the writer was ended with it');
  const s = snapshot(img, m.log, DIR + 'snap.img'), fixed = readFileSync(s);      // (mtools refuses the whole card while the bad entry is in it: it is made a chain's end in the copy)
  for (const copy of [0, 1]) fixed.writeUInt32LE(0x0FFFFFFF, (rsv + copy * fatsz) * 512 + first * 4);
  writeFileSync(s, fixed); tool('mcopy', ['-n', '-o', '-i', s, '::/FILES/W.BIN', DIR + 'tmp']);
  if (!readFileSync(DIR + 'tmp').equals(a)) fail('bad chain: W.BIN is wrong'); }

// ---------------------------------------------------------------- cards that are not written to
for (const [label, opts, mk] of [['one FAT', {}, { extra: ['-f', '1'] }], ['card takes a wrong CRC', { crcIgnored: true }, {}], ['card without CRC', { noCmd59: true }, {}]]) {
  const img = base('ro', mk), m = machine(img, opts);
  let code = m.open('A', OPENW); if (!code) code = m.writeBytes(data(600, 1)) || m.command(CLOSE);
  if (code !== 5) fail(label + ': error ' + code + ', 5 wanted');
  if (label !== 'card takes a wrong CRC' && m.log.length) fail(label + ': ' + m.log.length + ' sectors written');
  if (m.erase('STAY.BIN', 1) !== 5) fail(label + ': ERASE is not refused');
  if (m.open('STAY.BIN', OPENR, 1) || !m.read(100).equals(KEEP['STAY.BIN'].subarray(0, 100))) fail(label + ': it cannot be read either');
}
// the card pulled with a file being written: that handle fails, nothing goes to the card put in its place
{ const img = base('pull', {}), m = machine(img);
  if (m.open('A.BIN', OPENW) || m.writeBytes(data(2000, 1))) fail('pull: write');
  const before = m.log.length; m.card.powerCycle();
  const e = m.command(CLOSE); if (e !== 6) fail('pull: CLOSE says ' + e);
  if (m.log.length !== before) fail('pull: ' + (m.log.length - before) + ' sectors written after the card was pulled');
  if (m.status() & 32) fail('pull: the handle stays open');
  if (m.open('B.BIN', OPENW) || m.writeBytes(data(100, 2)) || m.command(CLOSE)) fail('pull: the card again');
  m.card.powerCycle(); }

// ---------------------------------------------------------------- a start-up on a card that is still writing (a reset): CMD0 waits for it (code review 1)
{ const img = base('busystart', {}), m = machine(img);
  m.card.spi = true; m.card.ready = true;
  const ex = m.card.exchange; let armed = false; m.card.exchange = (b) => { if (!armed) { armed = true; m.card.busyEnd = m.bench.T + 500000; } return ex(b); };      // busy from the first byte on, about 140 ms: many visits
  if (m.open('STAY.BIN', OPENR, 1) || !m.read(100).equals(KEEP['STAY.BIN'].subarray(0, 100))) fail('busy start: the file is not read');
  if (m.card.cmd0Busy) fail('busy start: ' + m.card.cmd0Busy + ' CMD0 to the busy card'); }

// the card as it is after every single write: each file the old or the new one, whole
function powerCuts(kind, img, m, ops) {
  const work = DIR + 'cut.img'; copyFileSync(img, work);
  const fd = openSync(work, 'r+');
  let cuts = 0;
  for (let k = 0; k <= m.log.length; k++) {
    if (k) writeSync(fd, m.log[k - 1][1], 0, 512, m.log[k - 1][0] * 512);
    const o = ops.find((x) => k >= x.from && k <= x.to) ?? ops[ops.length - 1];
    const f = fsck(work), lines = f.out.split('\n');
    const bad = lines.filter((l) => /differs|differ\b/.test(l) ? false : /orphan|cross|invalid|Bad |Start of chain|Contains a free|has a bad|Duplicate|shar/i.test(l));
    if (f.status > 1 || bad.length) fail(kind + ' cut after write ' + k + ' (' + o.label + '): fsck: ' + (bad.join(' | ') || f.out));
    const { got, error } = files(work);
    if (error) { fail(kind + ' cut ' + k + ' (' + o.label + '): ' + error); continue; }
    for (const n of new Set([...Object.keys(o.before), ...Object.keys(o.after), ...Object.keys(got)])) {
      const is = got[n], was = o.before[n], will = o.after[n];
      const same = (w) => (w === undefined ? is === undefined : !!is && is.equals(w));
      if (!same(was) && !same(will)) fail(kind + ' cut after write ' + k + ' (' + o.label + '): ' + n + ' is neither the old nor the new file (' + is?.length + ' bytes)');
    }
    cuts++;
  }
  closeSync(fd);
  console.log(kind + ': ' + cuts + ' cut points, ' + m.log.length + ' sector writes');
}

// ---------------------------------------------------------------- a power cut after every single write
for (const [kind, fat16] of [['fat32', false], ['fat16', true]]) {
  const img = base('cut' + kind, { fat16 }), old = data(3000, 5), lf = data(700, 6);
  put(img, 'REPL.BIN', old); put(img, 'APP.BIN', lf); put(img, 'Erase Me.Txt', data(900, 8));
  const m = machine(img), a = data(2100, 30), b = data(6000, 31), c = data(1500, 32), f1 = data(600, 33), f2 = data(900, 34);
  // [first write of the operation, what may be there before it, and after it]
  const ops = [], now = { ...KEEP, 'REPL.BIN': old, 'APP.BIN': lf, 'ERASE ME.TXT': data(900, 8) };
  const names = () => ({ ...now });
  const op = (label, run, change) => { const from = m.log.length, before = names(); if (run()) fail(kind + ' cut scene: ' + label); change(); ops.push({ label, from, to: m.log.length, before, after: names() }); };
  op('new', () => m.open('NEW.BIN', OPENW) || m.writeBytes(a) || m.command(CLOSE), () => { now['NEW.BIN'] = a; });
  op('replace', () => m.open('REPL.BIN', OPENW) || m.writeBytes(b) || m.command(CLOSE), () => { now['REPL.BIN'] = b; });
  op('append', () => m.open('APP.BIN', OPENA) || m.writeBytes(c) || m.command(CLOSE), () => { now['APP.BIN'] = Buffer.concat([lf, c]); });
  op('flush', () => m.open('LOG.BIN', OPENW) || m.writeBytes(f1) || m.command(FLUSH), () => { now['LOG.BIN'] = f1; });
  op('close after flush', () => m.writeBytes(f2) || m.command(CLOSE), () => { now['LOG.BIN'] = Buffer.concat([f1, f2]); });
  op('erase', () => m.erase('NEW.BIN'), () => { delete now['NEW.BIN']; });
  op('discard', () => m.open('D.BIN', OPENW) || m.writeBytes(data(3000, 40)) || m.command(DISCARD), () => {});
  check(kind + ' cut scene, no cut', img, m.log, now);
  powerCuts(kind, img, m, ops);
}

// the same with two files open: one new and one replaced, FLUSH and CLOSE between each other's writes
for (const [kind, fat16] of [['fat32', false], ['fat16', true]]) {
  const img = base('cut2' + kind, { fat16 }), old = data(1800, 80), a1 = data(700, 81), a2 = data(900, 82), b1 = data(1100, 83), b2 = data(500, 84);
  put(img, 'REPL.BIN', old);
  const m = machine(img), ops = [], now = { ...KEEP, 'REPL.BIN': old };
  const op = (label, run, change) => { const from = m.log.length, before = { ...now }; if (run()) fail(kind + ' two-file cut scene: ' + label); change(); ops.push({ label, from, to: m.log.length, before, after: { ...now } }); };
  const write = (h, bytes) => { m.io.write(4, h); return m.writeBytes(bytes); };
  op('both written, flush new', () => m.open('NEW.BIN', OPENW, 0) || m.open('REPL.BIN', OPENW, 1) || write(0, a1) || write(1, b1) || closeH(m, 0, FLUSH), () => { now['NEW.BIN'] = a1; });
  op('close replaced', () => write(0, a2) || write(1, b2) || closeH(m, 1), () => { now['REPL.BIN'] = Buffer.concat([b1, b2]); });
  op('close new', () => closeH(m, 0), () => { now['NEW.BIN'] = Buffer.concat([a1, a2]); });
  check(kind + ' two-file cut scene, no cut', img, m.log, now);
  powerCuts(kind + ' two files', img, m, ops);
}

if (longest > 112896) fail('longest visit ' + longest + ' T, over 4 ms');
else if (longest > 42336) console.log('NOTE: longest visit ' + longest + ' T, over 1.5 ms');
console.log((failed ? 'FAILED ' + failed : 'ok') + ': longest visit ' + longest + ' T');
process.exit(failed ? 1 : 0);
