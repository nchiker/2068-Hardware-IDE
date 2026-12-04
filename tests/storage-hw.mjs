// The storage part, registers $C0-$CF (docs/STORAGE.md, docs/STEP_E_PLAN.md section 2 and 6, step E1).
// The part is driven through the register ports as a program would, with time moved by hand; the last checks fit it
// to a machine, and the demo (demos/storage-hw.tap) runs from the keys the owner types: LOAD "" and ENTER. There is no BASIC
// word yet, so the part is tested as machine code uses it (the plan's "machine-code exception").
//   node tests/storage-hw.mjs
"use strict";
import { createHardwarePorts, SELECT_PORT, DATA_PORT } from '../core/hwregs.js';
import { PENDING, createStoragePart, createMemoryDisk, createSlowDisk, createFailingDisk, storageName, ST, COMMAND, ERROR, STATUS,
  HANDLES, PIECE, BUSY_VT } from '../core/storage-part.js';
import { TICKS_PER_VT } from '../core/clock.js';
import { PRESETS, machineFor } from '../core/config.js';
import { homeRom, exRom, checker } from './lib.mjs';
import { machine, enter, text, loadTape, run } from './commands-lib.mjs';
import { readFileSync } from 'node:fs';

const { check, done } = checker();
const bytesOf = (n, seed = 1) => Uint8Array.from({ length: n }, (_, i) => (i * 7 + (i >> 8) * 13 + seed) & 0xFF);
const ascii = (s) => [...s].map((c) => c.charCodeAt(0));
const same = (a, b) => a !== undefined && a.length === b.length && a.every((v, i) => v === b[i]);

// A part on its own, and what a program does with it. now: master ticks, moved by wait() and by hand.
function rig({ host = createMemoryDisk(), busy = 1 } = {}) {
  const part = createStoragePart(host, { busy });
  const ports = createHardwarePorts([part]);
  const r = { part, ports, host, now: 1000 };
  r.sel = (reg) => ports.portWrite(SELECT_PORT, reg, r.now);
  r.set = (reg, v) => { r.sel(reg); ports.portWrite(DATA_PORT, v, r.now); };
  r.get = (reg) => { r.sel(reg); return ports.portRead(DATA_PORT, r.now); };
  r.status = () => r.get(ST.status);
  r.err = () => (r.status() & STATUS.error ? r.get(ST.error) : 0);
  r.avail = () => r.get(ST.availLow) | (r.get(ST.availHigh) << 8);
  r.size = () => r.get(ST.result) + r.get(ST.result + 1) * 256 + r.get(ST.result + 2) * 65536 + r.get(ST.result + 3) * 16777216;
  r.wait = (limit = 200000) => { let n = 0; while (r.get(ST.status) & STATUS.busy) { r.now += 400; if (++n > limit) throw new Error('stuck BUSY'); } return n; };
  r.bytesIn = (list) => { r.sel(ST.data); for (const v of list) ports.portWrite(DATA_PORT, v, r.now); };
  r.bytesOut = (n) => { r.sel(ST.data); const out = new Uint8Array(n); for (let i = 0; i < n; i++) out[i] = ports.portRead(DATA_PORT, r.now); return out; };
  // Write the name to handle h, then the command; wait; the error code (0 = none).
  r.do = (h, command, name = null) => {
    r.set(ST.handle, h);
    if (name !== null) r.bytesIn([...ascii(name), 0]);
    r.set(ST.command, command);
    r.wait();
    return r.err();
  };
  r.put = (h, bytes) => {                                    // as a program does: wait, ask for room, copy that much
    r.set(ST.handle, h);
    for (let at = 0; at < bytes.length;) {
      r.wait();
      const n = Math.min(r.avail(), bytes.length - at);
      if (n === 0) continue;
      r.bytesIn(bytes.subarray(at, at + n)); at += n;
    }
  };
  r.take = (h, limit = Infinity) => {
    r.set(ST.handle, h);
    const parts = [];
    for (let total = 0; total < limit;) {
      r.wait();
      const n = Math.min(r.avail(), limit - total);
      if (n === 0) break;
      parts.push(r.bytesOut(n)); total += n;
    }
    return Uint8Array.from(parts.flatMap((p) => [...p]));
  };
  return r;
}

// ---- absent, version, status ---------------------------------------------------------------------------------------------------
{
  const bare = createHardwarePorts([]);
  bare.portWrite(SELECT_PORT, ST.version, 0);
  check('part absent: $C0 reads 0 and part bit 7 is clear', bare.portRead(DATA_PORT, 0) === 0 && (() => { bare.portWrite(SELECT_PORT, 4, 0); return (bare.portRead(DATA_PORT, 0) & 0x80) === 0; })());
  const s = rig();
  check('part fitted: $C0 reads 1 and part bit 7 is set', s.get(ST.version) === 1 && (s.get(4) & 0x80) === 0x80);
  check('at rest: MEDIA only; no handle open; $CD-$CF read 0', s.status() === STATUS.media && s.get(0xCD) === 0 && s.get(0xCE) === 0 && s.get(0xCF) === 0);
  check('the registers are in the register map (no clash with another part)', (() => { try { createHardwarePorts([createStoragePart(createMemoryDisk())]); return true; } catch { return false; } })());
}

// ---- names ---------------------------------------------------------------------------------------------------------------------
{
  check('names: 8.3 only, capitals', storageName('hello.tap') === 'HELLO.TAP' && storageName('a') === 'A' && storageName('a_b-1') === 'A_B-1' && storageName('12345678.123') === '12345678.123');
  check('names: bad ones refused', ['', 'a b', 'toolongname', 'toolongname.tap', 'a.toolong', '.tap', 'a.', 'a..b', 'a.b.c', 'a/b', '../x', 'ab$'].every((n) => storageName(n) === null));
  const s = rig();
  check('name written through $C7 then OPEN_WRITE: stored in capitals', s.do(0, COMMAND.openWrite, 'My_file.dat') === 0 && s.host.names().includes('MY_FILE.DAT'));
  s.do(0, COMMAND.close);
  const bad = ['a b', 'toolongname.txt', 'x.toolong', '', '../etc', 'a/b'].map((n) => { const e = s.do(1, COMMAND.openWrite, n); return e; });
  check('bad names give error 3', bad.every((e) => e === ERROR.badName), bad.join());
  check('a name that is too long for the staging buffer gives error 3', s.do(1, COMMAND.openWrite, 'abcdefghijklmnopqrstuvwxyz'.repeat(3)) === ERROR.badName);
  check('a bad name opened nothing', s.host.names().length === 1 && (s.status() & STATUS.open) === 0);
}

// ---- write, read back, close ---------------------------------------------------------------------------------------------------
{
  const s = rig(), data = bytesOf(100);
  check('OPEN_WRITE ok, size 0, handle open', s.do(0, COMMAND.openWrite, 'one.dat') === 0 && s.size() === 0 && (s.status() & STATUS.open) !== 0);
  check('write: AVAIL starts at 256 (room)', s.avail() === 256);
  s.put(0, data);
  check('write: AVAIL falls with each byte', s.avail() === 156);
  check('nothing reaches the host before FLUSH or CLOSE (buffer not full)', s.host.get('ONE.DAT').length === 0);
  check('FLUSH writes the buffer now', s.do(0, COMMAND.flush) === 0 && same(s.host.get('ONE.DAT'), data) && s.avail() === 256);
  s.put(0, data.subarray(0, 10));
  check('CLOSE flushes the rest and closes', s.do(0, COMMAND.close) === 0 && s.host.get('ONE.DAT').length === 110 && (s.status() & STATUS.open) === 0 && s.host.openFiles === 0);
  check('OPEN_READ: size after open, buffer filled, handle open', s.do(0, COMMAND.openRead, 'ONE.DAT') === 0 && s.size() === 110 && s.avail() === 110 && (s.status() & STATUS.open) !== 0);
  check('read: EOF is set when no more bytes follow the buffer', (s.status() & STATUS.eof) !== 0);
  const back = s.bytesOut(110);
  check('read: the bytes come back in order', same(back, Uint8Array.from([...data, ...data.subarray(0, 10)])));
  check('read: AVAIL 0 and EOF at the end, no error', s.avail() === 0 && (s.status() & STATUS.eof) !== 0 && s.err() === 0);
  s.bytesOut(1);
  check('underrun: a read at AVAIL 0 sets error 8 and reads 0', s.err() === ERROR.underrun && s.bytesOut(1)[0] === 0);
  check('CLOSE of a read handle', s.do(0, COMMAND.close) === 0 && (s.status() & STATUS.open) === 0);
  check('the last command reads back', s.get(ST.command) === COMMAND.close);
  s.do(0, COMMAND.openWrite, 'one.dat');
  s.do(0, COMMAND.close);
  check('OPEN_WRITE empties an existing file', s.host.get('ONE.DAT').length === 0);
  s.do(0, COMMAND.openWrite, 'two.dat'); s.put(0, data); s.do(0, COMMAND.close);
  check('OPEN_APPEND opens at the end; its size is the old size', s.do(0, COMMAND.openAppend, 'two.dat') === 0 && s.size() === 100);
  s.put(0, bytesOf(50, 9)); s.do(0, COMMAND.close);
  check('append: old bytes then new', same(s.host.get('TWO.DAT'), Uint8Array.from([...data, ...bytesOf(50, 9)])));
  s.do(0, COMMAND.openWrite, 'empty.dat'); s.do(0, COMMAND.close);
  check('an empty file: size 0, EOF at once, nothing to read', s.do(0, COMMAND.openRead, 'empty.dat') === 0 && s.size() === 0 && s.avail() === 0 && (s.status() & STATUS.eof) !== 0);
}

// ---- errors and states -------------------------------------------------------------------------------------------------------------
{
  const s = rig();
  check('not found: error 2', s.do(0, COMMAND.openRead, 'none') === ERROR.notFound && (s.status() & STATUS.open) === 0);
  check('ERROR clears at the next command', s.do(0, COMMAND.info) === 0 && (s.status() & STATUS.error) === 0);
  s.do(0, COMMAND.openWrite, 'a.dat');
  check('a handle that is open cannot be opened again (error 10)', s.do(0, COMMAND.openWrite, 'b.dat') === ERROR.state);
  check('a file open for write cannot be opened on another handle (error 10)', s.do(1, COMMAND.openRead, 'a.dat') === ERROR.state && s.do(1, COMMAND.openWrite, 'a.dat') === ERROR.state);
  check('ERASE of an open file: error 10', s.do(1, COMMAND.erase, 'a.dat') === ERROR.state);
  check('reading $C7 of a write handle: error 10, reads 0', (() => { s.set(ST.handle, 0); const v = s.bytesOut(1)[0]; return v === 0 && s.err() === ERROR.state; })());
  s.do(0, COMMAND.close);
  check('CLOSE of a closed handle: error 10', s.do(0, COMMAND.close) === ERROR.state);
  check('FLUSH of a closed handle: error 10', s.do(0, COMMAND.flush) === ERROR.state);
  check('commands 0 and 11-15 are kept: error 10 (10 is FORMAT_VOLUME since E6)', [0, 11, 15, 99].every((c) => s.do(0, c) === ERROR.state));
  s.do(0, COMMAND.openRead, 'a.dat'); s.do(1, COMMAND.openRead, 'a.dat');
  check('two readers of one file are fine', s.err() === 0 && (s.status() & STATUS.open) !== 0 && s.host.openFiles === 2);
  s.do(0, COMMAND.close); s.do(1, COMMAND.close);
  check('ERASE removes a file; a second ERASE: error 2', s.do(0, COMMAND.erase, 'a.dat') === 0 && s.host.names().length === 0 && s.do(0, COMMAND.erase, 'a.dat') === ERROR.notFound);
  check('ERASE with a bad name: error 3', s.do(0, COMMAND.erase, 'a b') === ERROR.badName);
}
{
  const s = rig({ host: createMemoryDisk({ 'OLD.DAT': [1, 2, 3] }) });
  s.host.setReadOnly(true);
  check('READ-ONLY shows in the status', (s.status() & STATUS.readOnly) !== 0);
  check('read-only: OPEN_WRITE, OPEN_APPEND, ERASE give error 5', [s.do(0, COMMAND.openWrite, 'new'), s.do(0, COMMAND.openAppend, 'old.dat'), s.do(0, COMMAND.erase, 'old.dat')].every((e) => e === ERROR.readOnly));
  check('read-only: reading still works', s.do(0, COMMAND.openRead, 'old.dat') === 0 && same(s.bytesOut(3), Uint8Array.from([1, 2, 3])));
}
{
  const s = rig({ host: createMemoryDisk({ 'OLD.DAT': [1, 2, 3] }, { capacity: 1000 }) });
  check('INFO: free bytes in the result', s.do(0, COMMAND.info) === 0 && s.size() === 997);
  s.do(0, COMMAND.openWrite, 'big.dat');
  s.put(0, bytesOf(700));
  check('a 700 byte file fits in 1,000 (no error)', s.do(0, COMMAND.flush) === 0 && s.do(0, COMMAND.close) === 0);
  s.do(0, COMMAND.openWrite, 'big2.dat');
  s.put(0, bytesOf(PIECE * 2));
  s.now += 4 * BUSY_VT.piece * TICKS_PER_VT;                  // the second piece is written in the background; its error shows when it is done
  check('disk full during a stream: error 4 in the status, set by the host', s.err() === ERROR.full, String(s.err()));
  s.put(0, bytesOf(10));
  s.do(0, COMMAND.close);
  check('after the failed handle is closed the part goes on: a new file opens and works', s.do(0, COMMAND.close) !== ERROR.tooMany && s.do(0, COMMAND.openWrite, 'ok.dat') === 0 && (s.put(0, Uint8Array.from([1, 2, 3])), s.do(0, COMMAND.close) === 0) && same(s.host.get('OK.DAT'), Uint8Array.from([1, 2, 3])));
}
{
  const s = rig();
  s.host.setMedia(false);
  check('no card: MEDIA is 0', (s.status() & STATUS.media) === 0);
  check('no card: OPEN_READ, OPEN_WRITE, ERASE, DIR, INFO all give error 1',
    [s.do(0, COMMAND.openRead, 'a'), s.do(0, COMMAND.openWrite, 'a'), s.do(0, COMMAND.erase, 'a'), s.do(0, COMMAND.dir), s.do(0, COMMAND.info)].every((e) => e === ERROR.noMedia));
  s.host.setMedia(true);
  check('card back: MEDIA is 1 and OPEN works', (s.status() & STATUS.media) !== 0 && s.do(0, COMMAND.openWrite, 'a') === 0);
  s.host.setMedia(false);
  s.put(0, bytesOf(PIECE));
  s.now += 4 * BUSY_VT.piece * TICKS_PER_VT;
  check('card pulled while a file is open: the piece being flushed fails with error 1', s.err() === ERROR.noMedia, String(s.err()));
  s.set(ST.handle, 1); s.set(ST.handle, 0);
  check('a failed write handle shows ERROR whenever it is chosen, and refuses further bytes', (s.status() & STATUS.error) !== 0 && (s.bytesIn([1, 2, 3]), s.err() === ERROR.noMedia));
  s.host.setMedia(true);
  check('CLOSE closes it but ends with the error (the data was lost), the file is short', s.do(0, COMMAND.close) === ERROR.noMedia && (s.status() & STATUS.open) === 0 && s.host.get('A').length === 0);
}
{
  const failing = createFailingDisk(createMemoryDisk({ 'A.DAT': bytesOf(1000) }), { method: 'read', after: 2 });
  const s = rig({ host: failing });
  s.do(0, COMMAND.openRead, 'a.dat');
  const got = s.take(0);
  check('read failure: the first piece is fine, the refill fails with error 6', got.length === 256 && s.err() === ERROR.failed, `${got.length} bytes, error ${s.err()}`);
  check('after a failed refill the handle shows ERROR, not just AVAIL 0 (a copy loop can stop), and reads give 0', (s.status() & STATUS.error) !== 0 && s.avail() === 0 && (s.status() & STATUS.eof) === 0);
  check('another handle\'s command does not wipe the failure', s.do(1, COMMAND.info) === 0 && (s.set(ST.handle, 0), s.err()) === ERROR.failed);
  check('CLOSE of the failed handle closes it and reports the failure', s.do(0, COMMAND.close) === ERROR.failed && (s.status() & STATUS.open) === 0 && s.host.inner.openFiles === 0);
  const failW = rig({ host: createFailingDisk(createMemoryDisk(), { method: 'write', after: 1 }) });
  failW.do(0, COMMAND.openWrite, 'w.dat'); failW.put(0, bytesOf(30));
  check('write failure at FLUSH: error 6', failW.do(0, COMMAND.flush) === ERROR.failed);
  const failO = rig({ host: createFailingDisk(createMemoryDisk(), { method: 'open', code: ERROR.failed }) });
  check('open failure: error 6, handle closed', failO.do(0, COMMAND.openWrite, 'x') === ERROR.failed && (failO.status() & STATUS.open) === 0);
}

// ---- BUSY: a slow host, and the invented times ---------------------------------------------------------------------------------
{
  const delay = 300 * TICKS_PER_VT * 100;                     // a host 100 times slower than a card is guessed to be
  const disk = createMemoryDisk({ 'S.DAT': bytesOf(600) });
  const s = rig({ host: createSlowDisk(disk, delay) });
  s.set(ST.handle, 0); s.bytesIn([...ascii('s.dat'), 0]); s.set(ST.command, COMMAND.openRead);
  check('slow host: BUSY right after the command', (s.status() & STATUS.busy) !== 0);
  check('slow host: a command written while a command runs is ignored, and sets no error', (s.set(ST.command, COMMAND.info), s.err() === 0) && s.get(ST.command) === COMMAND.openRead);
  const polls = s.wait();
  check('slow host: BUSY ends after polling, and the open worked', polls > 10 && s.size() === 600 && s.avail() === 256, `${polls} polls`);
  check('slow host: the OPEN that worked shows no error (the ignored write did not touch it)', (s.status() & STATUS.error) === 0);
  const bytes = s.take(0);
  check('slow host: 600 bytes arrive complete and in order', same(bytes, disk.get('S.DAT')), String(bytes.length));
  s.do(0, COMMAND.close);
  const w = rig({ host: createSlowDisk(createMemoryDisk(), delay) });
  w.do(0, COMMAND.openWrite, 'w.dat');
  w.set(ST.handle, 0);
  w.bytesIn(bytesOf(PIECE));
  check('write double buffer: a full buffer is handed over, so AVAIL is 256 again at once', w.avail() === 256, String(w.avail()));
  w.bytesIn(bytesOf(PIECE));
  const wasBusy = (w.status() & STATUS.busy) !== 0, room = w.avail();
  check('write: a second full buffer while the first is still being written: room 0, BUSY', room === 0 && wasBusy, `room ${room}, busy ${wasBusy}`);
  w.wait();
  check('write: then the room returns and all 512 bytes arrive', w.avail() === 256 && (w.do(0, COMMAND.close), w.host.inner.get('W.DAT').length === 512));
}
{
  const instant = rig({ busy: 0 });
  instant.set(ST.handle, 0); instant.bytesIn([...ascii('i.dat'), 0]); instant.set(ST.command, COMMAND.openWrite);
  check('busy time 0: the command is done at once', (instant.status() & STATUS.busy) === 0 && (instant.status() & STATUS.open) !== 0);
  const timed = rig();
  timed.set(ST.handle, 0); timed.bytesIn([...ascii('i.dat'), 0]); timed.set(ST.command, COMMAND.openWrite);
  let ticks = 0;
  while (timed.status() & STATUS.busy) { timed.now += TICKS_PER_VT; ticks += TICKS_PER_VT; }
  check('invented open time is 4,000 T (BUSY_VT.open)', Math.abs(ticks / TICKS_PER_VT - BUSY_VT.open) <= 5, `${ticks / TICKS_PER_VT} T`);
  check('and the first refill after a read OPEN adds one piece time (1,500 T)', (() => {
    const t = rig({ host: createMemoryDisk({ 'R.DAT': bytesOf(1000) }) });
    t.set(ST.handle, 0); t.bytesIn([...ascii('r.dat'), 0]); t.set(ST.command, COMMAND.openRead);
    let vt = 0; while (t.status() & STATUS.busy) { t.now += TICKS_PER_VT; vt++; }
    return Math.abs(vt - (BUSY_VT.open + BUSY_VT.piece)) <= 5;
  })());
}

// ---- four handles, and the fifth -------------------------------------------------------------------------------------------------
{
  const s = rig();
  for (let h = 0; h < HANDLES; h++) { s.do(h, COMMAND.openWrite, `f${h}.dat`); s.put(h, bytesOf(300, h)); }
  check('4 handles open at once, each with its own buffers (44 bytes in each still unflushed)', [0, 1, 2, 3].every((h) => (s.set(ST.handle, h), s.status() & STATUS.open) !== 0 && s.avail() === PIECE - 44 && s.get(ST.xor) === bytesOf(300, h).reduce((x, v) => x ^ v, 0)));
  const e5 = s.do(4, COMMAND.openWrite, 'f4.dat');
  check('the 5th (handle 4): error 7, nothing opened', e5 === ERROR.tooMany && s.host.openFiles === 4, String(e5));
  check('the 5th: AVAIL is 0 and OPEN bit clear', s.avail() === 0 && (s.status() & STATUS.open) === 0);
  for (let h = 0; h < HANDLES; h++) s.do(h, COMMAND.close);
  check('each file holds its own 300 bytes', [0, 1, 2, 3].every((h) => same(s.host.get(`F${h}.DAT`), bytesOf(300, h))));
  for (let h = 0; h < HANDLES; h++) s.do(h, COMMAND.openRead, `f${h}.dat`);
  const back = [0, 1, 2, 3].map((h) => s.take(h));
  check('4 handles read their own files, interleaved with each other', back.every((b, h) => same(b, bytesOf(300, h))));
  // Interleaved bytes: one byte from each in turn.
  for (let h = 0; h < HANDLES; h++) s.do(h, COMMAND.close);
  for (let h = 0; h < HANDLES; h++) s.do(h, COMMAND.openRead, `f${h}.dat`);
  const woven = [[], [], [], []];
  for (let i = 0; i < 300; i++) for (let h = 0; h < HANDLES; h++) { s.set(ST.handle, h); s.wait(); woven[h].push(s.bytesOut(1)[0]); }
  check('and one byte at a time in turn', woven.every((b, h) => same(Uint8Array.from(b), bytesOf(300, h))));
}

// ---- DIR ------------------------------------------------------------------------------------------------------------------------
{
  const files = { 'NOTE.TXT': [1, 2, 3], 'long file name.txt': [1], '._MACJUNK': [1], 'bad name': [1] };
  for (let i = 0; i < 45; i++) files[`F${String(i).padStart(2, '0')}.DAT`] = new Uint8Array(i * 1000);
  const s = rig({ host: createMemoryDisk(files) });
  const listed = [];
  let from = 0, rounds = 0;
  for (;;) {
    s.set(ST.result, from & 255); s.set(ST.result + 1, from >> 8);
    if (s.do(0, COMMAND.dir) !== 0) break;
    const n = s.avail();
    const data = s.bytesOut(n);
    for (let i = 0; i < n; i += 16) {
      const name = String.fromCharCode(...data.subarray(i, i + 12).filter((c) => c)), size = data[i + 12] + data[i + 13] * 256 + data[i + 14] * 65536 + data[i + 15] * 16777216;
      listed.push([name, size]);
    }
    rounds++; from += n / 16;
    if (s.status() & STATUS.eof) break;
    if (rounds > 10) break;
  }
  check('DIR over 46 entries: three calls of 16, 16 and 14', rounds === 3 && listed.length === 46, `${rounds} calls, ${listed.length} entries`);
  check('DIR: names and 32-bit sizes are right, sorted', listed[0][0] === 'F00.DAT' && listed[44][0] === 'F44.DAT' && listed[44][1] === 44000 && listed[45][0] === 'NOTE.TXT' && listed[45][1] === 3);
  check('DIR skips host files that do not fit 8.3', !listed.some(([n]) => /long|MAC|BAD/i.test(n)));
  s.set(ST.result, 60); s.do(0, COMMAND.dir);
  check('DIR from past the end: no entries, EOF', s.avail() === 0 && (s.status() & STATUS.eof) !== 0);
  s.set(ST.result, 0); s.do(0, COMMAND.dir);
  check('DIR leaves the handle open as a directory until CLOSE', (s.status() & STATUS.open) !== 0 && s.do(0, COMMAND.close) === 0 && (s.status() & STATUS.open) === 0);
  s.do(0, COMMAND.openWrite, 'x'); 
  check('DIR on a handle with a file open: error 10', s.do(0, COMMAND.dir) === ERROR.state);
}

// ---- 300K both ways in 256-byte pieces, and the XOR register ----------------------------------------------------------------------
{
  const big = bytesOf(300 * 1024 + 77, 5), s = rig();
  s.do(0, COMMAND.openWrite, 'big.dat');
  s.set(ST.xor, 0);
  s.put(0, big);
  const sentXor = s.get(ST.xor), expect = big.reduce((a, v) => a ^ v, 0);
  check('XOR register: the XOR of every byte written through $C7', sentXor === expect, `${sentXor} against ${expect}`);
  check('300K written in 256-byte pieces: close flushes the rest', s.do(0, COMMAND.close) === 0 && same(s.host.get('BIG.DAT'), big), `${s.host.get('BIG.DAT').length} bytes`);
  s.do(1, COMMAND.openRead, 'big.dat');
  check('size of 300K+77 is a 32-bit number', s.size() === big.length);
  s.set(ST.xor, 0);
  const back = s.take(1);
  check('300K read back in 256-byte pieces, equal', same(back, big));
  check('XOR register on reading equals the one on writing; any write clears it', s.get(ST.xor) === expect && (s.set(ST.xor, 1), s.get(ST.xor)) === 0);
  s.do(1, COMMAND.close);
  s.do(0, COMMAND.openWrite, 'blk.dat'); s.set(ST.xor, 0); s.bytesIn([0xFF, 1, 2, 3]);
  check('XOR of a tape-style block (flag, data) is what the block check byte needs', s.get(ST.xor) === (0xFF ^ 1 ^ 2 ^ 3));
  s.do(0, COMMAND.close);
}

// ---- ABORT -----------------------------------------------------------------------------------------------------------------------
{
  const s = rig({ host: createSlowDisk(createMemoryDisk({ 'A.DAT': bytesOf(100) }), 1e7) });
  s.set(ST.handle, 0); s.bytesIn([...ascii('a.dat'), 0]); s.set(ST.command, COMMAND.openRead);
  check('a host that never answers: BUSY stays', (s.now += 3e6, s.status() & STATUS.busy) !== 0);
  s.set(ST.command, COMMAND.abort);
  check('ABORT: BUSY drops, error 9, the handle stayed closed', (s.status() & STATUS.busy) === 0 && s.err() === ERROR.aborted && (s.status() & STATUS.open) === 0);
  const next = s.do(0, COMMAND.info);
  check('after ABORT the part works again (a new command clears the error)', next === 0 && (s.status() & STATUS.error) === 0);
  const idle = rig();
  idle.set(ST.command, COMMAND.abort);
  check('ABORT with nothing running does nothing', idle.err() === 0);
}
{
  // Abort while a handle is open and a refill is waiting: the handle stays, the data in its buffer is still readable.
  const disk = createMemoryDisk({ 'A.DAT': bytesOf(1000) }), slow = createSlowDisk(disk, 2e6), s = rig({ host: slow });
  s.do(0, COMMAND.openRead, 'a.dat');
  s.bytesOut(256);
  check('a refill is pending behind the program: AVAIL 0 and BUSY', s.avail() === 0 && (s.status() & STATUS.busy) !== 0);
  s.set(ST.command, COMMAND.abort);
  check('ABORT drops the refill; handles stay as they were (open)', (s.status() & STATUS.busy) === 0 && (s.status() & STATUS.open) !== 0 && s.err() === ERROR.aborted);
  check('the aborted handle shows ERROR 9 whenever it is chosen; reads give nothing', (s.status() & STATUS.error) !== 0 && (s.bytesOut(1)[0] === 0) && s.err() === ERROR.aborted);
  check('CLOSE works after ABORT, reports 9, and no host file is left', s.do(0, COMMAND.close) === ERROR.aborted && s.host.inner.openFiles === 0);
}

// ---- reset ----------------------------------------------------------------------------------------------------------------------------
{
  const s = rig();
  s.do(0, COMMAND.openWrite, 'keep.dat'); s.put(0, bytesOf(PIECE + 20)); s.wait();
  s.do(1, COMMAND.openWrite, 'half.dat'); s.put(1, bytesOf(30));
  s.set(ST.handle, 1);
  s.set(ST.command, COMMAND.info); s.set(ST.command, COMMAND.info);                // an ignored write sets ERROR on the way
  s.ports.reset();
  check('reset: all handles closed, ERROR and BUSY clear, host files closed', [0, 1, 2, 3].every((h) => (s.set(ST.handle, h), (s.status() & (STATUS.open | STATUS.error | STATUS.busy)) === 0)) && s.host.openFiles === 0);
  check('reset: handle 0 is chosen again, the argument and result are 0', (s.set(ST.handle, 3), s.ports.reset(), s.get(ST.handle) === 0 && s.size() === 0));
  check('reset: what the host had flushed is kept (one piece), the rest is lost', s.host.get('KEEP.DAT').length === PIECE && s.host.get('HALF.DAT').length === 0);
  check('reset: a new session can open again', s.do(0, COMMAND.openRead, 'keep.dat') === 0 && s.size() === PIECE);
  const slow = rig({ host: createSlowDisk(createMemoryDisk(), 1e9) });
  slow.set(ST.handle, 0); slow.bytesIn([...ascii('q'), 0]); slow.set(ST.command, COMMAND.openWrite);
  slow.ports.reset();
  check('reset drops a stuck BUSY', (slow.status() & STATUS.busy) === 0);
}

// ---- the chosen register is kept ($27) ----------------------------------------------------------------------------------------------
// The part never sees $27 (the register ports part owns it), so this proves the hooks around it (the frame tick, completions, ABORT) leave it alone.
// The door-level test (OUT 39,5, SAVE "c:zz", LOAD "c:zz", IN 39 reads 5) comes with the tape door in E3.
{
  const disk = createMemoryDisk({ 'R.DAT': bytesOf(700) }), s = rig({ host: createSlowDisk(disk, 40000) });
  s.do(0, COMMAND.openRead, 'r.dat');
  s.sel(0x05);
  for (let i = 0; i < 50; i++) { s.now += 2000; s.ports.onFrame(s.now); }
  s.sel(0x05);
  s.part.write(ST.command, COMMAND.abort, s.now);
  s.ports.onFrame(s.now + 1e6);
  check('the frame tick, background refills and ABORT leave the chosen register ($27) alone', s.ports.portRead(SELECT_PORT, s.now) === 5);
}

// ---- the review's fixes (STEP_E1_REVIEW.md) -------------------------------------------------------------------------------------------
{
  // 1. FLUSH on an empty buffer must not stop later writes.
  for (const busy of [1, 0]) {
    const s = rig({ busy }), data = bytesOf(PIECE + 600, 3);
    s.do(0, COMMAND.openWrite, 'f.dat');
    s.do(0, COMMAND.flush);
    s.put(0, data.subarray(0, PIECE));                       // the automatic flush takes the full buffer
    s.do(0, COMMAND.flush);                                  // nothing is left to write
    s.put(0, data.subarray(PIECE));
    check(`FLUSH on an empty buffer, then 600 more bytes (busy ${busy}): nothing hangs, nothing is lost`, s.do(0, COMMAND.close) === 0 && same(s.host.get('F.DAT'), data));
  }
  // 2. A failed write handle refuses bytes: a full disk found while writing stops the copy.
  {
    const s = rig({ host: createMemoryDisk({}, { capacity: 300 }) });
    s.do(0, COMMAND.openWrite, 'x.dat');
    s.put(0, bytesOf(600));
    s.now += 8 * BUSY_VT.piece * TICKS_PER_VT;
    check('a handle that failed shows ERROR whenever chosen (error 4)', (s.status() & STATUS.error) !== 0 && s.err() === ERROR.full);
    s.do(1, COMMAND.info); s.set(ST.handle, 0);
    check('... and an INFO on another handle does not clear it', (s.status() & STATUS.error) !== 0 && s.get(ST.error) === ERROR.full);
    check('... CLOSE reports 4', s.do(0, COMMAND.close) === ERROR.full);
  }
  // 3a. Read-ahead: the refill hides behind the program's use of the other buffer (two buffers).
  {
    const s = rig({ host: createMemoryDisk({ 'R.DAT': bytesOf(PIECE * 9) }) }), drain = 5376 * TICKS_PER_VT;
    s.do(0, COMMAND.openRead, 'r.dat');
    let waited = 0;
    for (let i = 0; i < 8; i++) {
      const t0 = s.now; s.wait(); waited += s.now - t0;        // asks for the next piece at once, as a tight copy loop does
      s.set(ST.handle, 0); s.bytesOut(PIECE - 1);
      s.now += drain;                                          // the INIR takes this long; the refill of the next piece runs meanwhile
      s.bytesOut(1);
    }
    check('two buffers: 8 pieces read with the refills hidden, the program waits for none of them', waited === 0, `${waited / TICKS_PER_VT} T waited`);
  }
  // 3b. EOF is for the end of the file, not the end of one buffer.
  for (const size of [0, 1, 255, 256, 257, 511, 512, 513, 768]) {
    const s = rig({ host: createMemoryDisk({ 'E.DAT': bytesOf(size) }) });
    s.do(0, COMMAND.openRead, 'e.dat'); s.now += 20 * BUSY_VT.piece * TICKS_PER_VT;
    const seen = [], got = [];
    for (let guard = 0; guard < 10; guard++) {
      s.wait();
      const n = s.avail(), eof = (s.status() & STATUS.eof) !== 0;
      seen.push([n, eof]);
      if (n === 0) break;
      got.push(...s.bytesOut(n)); s.now += 20 * BUSY_VT.piece * TICKS_PER_VT;
    }
    // EOF may be set only when the buffer being read is the last one: the count of bytes still to come after it is 0
    let readSoFar = 0, bad = false;
    for (const [n, eof] of seen) { if (eof && readSoFar + n !== size) bad = true; if (!eof && readSoFar + n === size && n > 0) bad = true; readSoFar += n; }
    check(`EOF at size ${size}: set exactly while the last buffer is being read`, !bad && got.length === size, JSON.stringify(seen));
  }
  // 3c. ABORT drops the queue: an open that was waiting never completes later.
  {
    const slow = createSlowDisk(createMemoryDisk({ 'A.DAT': bytesOf(10) }), 3e6), s = rig({ host: slow });
    s.set(ST.handle, 0); s.bytesIn([...ascii('a.dat'), 0]); s.set(ST.command, COMMAND.openRead);
    s.now += 1e6; s.set(ST.command, COMMAND.abort);
    for (let t = 0; t < 40; t++) { s.now += 1e6; s.part.tick(s.now); }
    check('ABORT: the dropped open never completes later (handle closed, no host file open)', (s.status() & STATUS.open) === 0 && slow.inner.openFiles === 0 && (s.status() & STATUS.busy) === 0);
  }
  // 3d. The XOR register starts at 0 after OPEN and after DIR, without the program clearing it.
  {
    const s = rig({ host: createMemoryDisk({ 'X.DAT': [1, 2, 4, 8] }) });
    s.do(0, COMMAND.openRead, 'x.dat');
    check('XOR is 0 right after OPEN_READ', s.get(ST.xor) === 0);
    s.bytesOut(3);
    check('XOR of the 3 bytes read', s.get(ST.xor) === (1 ^ 2 ^ 4));
    s.do(1, COMMAND.openWrite, 'y.dat');
    check('XOR is 0 right after OPEN_WRITE on another handle', s.get(ST.xor) === 0);
    s.set(ST.handle, 2); s.do(2, COMMAND.dir); s.bytesOut(5); s.do(2, COMMAND.dir);
    check('XOR is 0 after a second DIR on a handle that was read', s.get(ST.xor) === 0);
  }
  // 4. A slow host is asked again on the frame tick, with no register access by the program.
  {
    const disk = createMemoryDisk(), slow = createSlowDisk(disk, 100000), s = rig({ host: slow });
    s.do(0, COMMAND.openWrite, 't.dat');
    s.set(ST.handle, 0); s.bytesIn(bytesOf(PIECE));            // the last byte queues a flush; the program now never touches the part
    for (let t = 0; t < 40; t++) { s.now += 50000; s.ports.onFrame(s.now); }
    check('the program does not poll: the frame tick still gets the flush to the slow host', disk.get('T.DAT').length === PIECE);
  }
  // 6. An ignored command must not hurt the one that is running.
  {
    const s = rig({ host: createSlowDisk(createMemoryDisk(), 100000) });
    s.set(ST.handle, 0); s.bytesIn([...ascii('n.dat'), 0]); s.set(ST.command, COMMAND.openWrite);
    s.set(ST.command, COMMAND.erase); s.set(ST.command, COMMAND.close);
    const e = s.wait() >= 0 && s.err();
    check('commands written while OPEN runs are ignored; OPEN ends with no error and the handle is open', e === 0 && (s.status() & STATUS.open) !== 0 && s.get(ST.command) === COMMAND.openWrite);
  }
  // 9. A name that was never used by a command is dropped by the next command.
  {
    const s = rig({ host: createMemoryDisk({ 'A': [1], 'B': [2, 2] }) });
    s.set(ST.handle, 0); s.bytesIn([...ascii('a'), 0]); s.set(ST.command, COMMAND.info); s.wait();
    s.bytesIn([...ascii('b'), 0]);
    check('a second name replaces an unused first one', s.do(0, COMMAND.openRead, null) === 0 && s.size() === 2);
  }
  // 8. A first fill that fails leaves nothing open.
  {
    const s = rig({ host: createFailingDisk(createMemoryDisk({ 'F.DAT': bytesOf(10) }), { method: 'read', after: 1 }) });
    const e = s.do(0, COMMAND.openRead, 'f.dat');
    check('OPEN_READ whose first read fails: error 6, handle closed, host file closed, can try again', e === ERROR.failed && (s.status() & STATUS.open) === 0 && s.host.inner.openFiles === 0 && s.do(0, COMMAND.openRead, 'f.dat') !== ERROR.state);
  }
}

// ---- a host's flush hook (step E2): called by the FLUSH command, never for a full buffer going out -------------------------------------
{
  const inner = createMemoryDisk(), calls = [];
  const host = { ...inner, status: () => inner.status(), open: (...a) => inner.open(...a), write: (...a) => { calls.push('write'); return inner.write(...a); },
    close: (...a) => inner.close(...a), flush: () => { calls.push('flush'); return true; } };
  const r = rig({ host });
  r.do(0, COMMAND.openWrite, 'F.TAP');
  r.put(0, bytesOf(600));
  r.wait();
  check('a full buffer goes to the host by write, with no flush call', calls.filter((c) => c === 'flush').length === 0 && calls.filter((c) => c === 'write').length >= 2, calls.join());
  check('the FLUSH command writes the rest and then calls the host\'s flush, once', r.do(0, COMMAND.flush) === 0 && calls.filter((c) => c === 'flush').length === 1 && calls.at(-1) === 'flush', calls.join());
  const slow = { ...host, flush: (() => { let n = 0; return () => (++n < 3 ? PENDING : { error: ERROR.failed }); })() };
  const q = rig({ host: slow });
  q.do(0, COMMAND.openWrite, 'G.TAP'); q.put(0, bytesOf(10));
  q.set(ST.command, COMMAND.flush);
  check('a flush that answers PENDING keeps BUSY; one that fails sets error 6 on the handle', q.wait() > 0 && q.err() === ERROR.failed);
}

// ---- fitted to a machine ------------------------------------------------------------------------------------------------------------
{
  const rom = new Uint8Array(readFileSync(new URL('../roms/commands.bin', import.meta.url)));
  const stock = machineFor(PRESETS[0].slots, { home: homeRom, ex: exRom }), plain = stock.bus.devices.find((d) => d.name === 'hardware registers');
  check('a stock machine has no storage part', plain === undefined && stock.added?.storage == null);
  const m = machine(rom);
  const dev = m.bus.devices.find((d) => d.name === 'hardware registers');
  const reg = (r) => { dev.portWrite(SELECT_PORT, r, m.bus.ticks); return dev.portRead(DATA_PORT, m.bus.ticks); };
  check('with the command ROM: storage is fitted (part bit 7, $C0 = 1) with a memory disk', reg(4) & 0x80 && reg(ST.version) === 1 && m.added.storage && m.added.storage.host.names);
  const part = m.added.storage;
  const write = (r, v) => { dev.portWrite(SELECT_PORT, r, m.bus.ticks); dev.portWrite(DATA_PORT, v, m.bus.ticks); };
  write(ST.handle, 0); for (const c of [...ascii('keep.dat'), 0]) write(ST.data, c); write(ST.command, COMMAND.openWrite);
  for (let i = 0; i < 20 && (reg(ST.status) & 1); i++) m.runFrame();
  write(ST.data, 0x41);
  check('a file opened by register writes in a running machine', (reg(ST.status) & STATUS.open) !== 0 && reg(ST.availLow) === 255);
  const f = enter(m, '{NEW}', 200);
  check('NEW (the start-up door) closes the handle and keeps the host files', (reg(ST.status) & STATUS.open) === 0 && part.host.names().includes('KEEP.DAT'), f);
  const without = machineFor(PRESETS[0].slots, { home: homeRom, ex: exRom, video: null }, { commandRom: rom, storageHost: null });
  check('storageHost: null leaves the part out', without.added.storage === null);
  const mine = createMemoryDisk({ 'X.DAT': [1] }), custom = machineFor(PRESETS[0].slots, { home: homeRom, ex: exRom }, { commandRom: rom, storageHost: mine });
  check('a given host is the one used', custom.added.storage.host === mine);
}

// ---- the demo, loaded from tape by LOAD "" ENTER (machine code, so these are the keys) ----------------------------------------------
{
  const rom = new Uint8Array(readFileSync(new URL('../roms/commands.bin', import.meta.url)));
  const tap = new Uint8Array(readFileSync(new URL('../demos/storage-hw.tap', import.meta.url)));
  const until = (m, re, limit = 6000) => { for (let i = 0; i < limit; i += 10) { run(m, 10); if (re.test(text(m))) return i; } return -1; };
  const m = loadTape(rom, tap);
  const frames = until(m, /THE PICTURE IS THE SAME|DIFFERS|ERROR|NO STORAGE|NO CARD/);
  const shown = text(m);
  check('demo: saves, clears, reads back and says the picture is the same', /SAVED AND READ 06912 BYTES/.test(shown) && /THE PICTURE IS THE SAME/.test(shown), shown.slice(0, 120));
  const file = m.added.storage.host.get('SCREEN.SCR'), original = m.memory.ram.slice(0xA000, 0xA000 + 6912);
  check('demo: the file is the 6,912 bytes of the screen as it was', file?.length === 6912 && same(file, original));
  check('demo: the handle is closed and no host file is left open', m.added.storage.host.openFiles === 0 && (m.added.storage.handles.every((h) => h.state === 'closed')));
  check('demo: the screen was read back onto the screen (the title is there again, the picture from the third line on)', /STORAGE DEMO/.test(shown) && same(m.memory.ram.slice(0x4100, 0x4100 + 0x600), original.slice(0x100, 0x700)));
  console.log(`      (the demo ran in ${frames} frames, tape load included)`);
  const none = loadTape(rom, tap);
  none.added.storage.host.setMedia(false);
  until(none, /NO CARD|ERROR|SAME/);
  check('demo: with no card (Media off) it says so and shows error 001, and writes nothing', /NO CARD: MEDIA IS OFF/.test(text(none)) && /ERROR/.test(text(none)) && none.added.storage.host.names().length === 0);
  check('demo: the error shown is the part\'s code 1 (no card)', /ERROR\s+001/.test(text(none)));
  const bare = loadTape(null, tap);
  until(bare, /NO STORAGE FITTED/, 3000);
  check('demo: on a machine without the part it says so and stops', /NO STORAGE FITTED/.test(text(bare)), text(bare).slice(0, 80));
}
// ---- m: a second volume inside the part (E6): $CD, command 10 ---------------------------------------------------------------------------
{
  const s = rig();
  const FORMAT = 10, VOL = 0xCD;
  const fmt = (kb) => { s.set(ST.result, kb & 255); s.set(ST.result + 1, kb >> 8); s.set(ST.result + 2, 0); s.set(ST.result + 3, 0); return s.do(0, FORMAT); };
  const onM = (h, command, name) => { s.set(VOL, 1); return s.do(h, command, name); };
  check('m: not formatted: $CD reads 0, an OPEN on it is error 1 (no media), and $CD is back to c: afterwards', s.get(VOL) === 0 && (s.set(VOL, 1), s.get(VOL)) === 1 && onM(0, 2, 'x') === ERROR.noMedia && s.get(VOL) === 0);
  check('FORMAT_VOLUME 64: m: exists ($CD bit 1), its free space is 65,536', fmt(64) === 0 && s.get(VOL) === 2 && (s.set(VOL, 1), s.do(1, 8) === 0) && s.size() === 65536);
  check('over 1,024 KB: error 4 (full); 1,024 itself is allowed', fmt(1025) === ERROR.full && fmt(1024) === 0 && (s.set(VOL, 1), s.do(1, 8) === 0) && s.size() === 1048576 && fmt(64) === 0);
  const data = Uint8Array.from({ length: 700 }, (_, i) => (i * 7 + 3) & 255);
  check('write m:A.TAP and close; c: does not have it', onM(0, 2, 'A.TAP') === 0 && (s.put(0, data), s.do(0, 4)) === 0 && s.host.names().length === 0 && s.part.ramFiles().join() === 'A.TAP');
  const e5 = onM(0, 1, 'A.TAP'), z5 = s.size(), v5 = s.get(VOL), back = s.take(0, 700), c5 = s.do(0, 4);
  check('the handle remembers its volume: read m:A.TAP back, byte for byte, with $CD at c:', e5 === 0 && z5 === 700 && (v5 & 1) === 0 && same(back, data) && c5 === 0, `${e5} ${z5} ${v5} ${back.length} ${c5}`);
  check('the same name on c: is another file (not found); a c: file of that name does not touch m:', s.do(0, 1, 'A.TAP') === ERROR.notFound && (s.do(0, 2, 'A.TAP') === 0) && (s.put(0, Uint8Array.from([1, 2, 3])), s.do(0, 4)) === 0 && s.host.get('A.TAP').length === 3 && s.part.ramFiles().join() === 'A.TAP');
  check('both volumes open at once on handles 0 (c:) and 1 (m:)', s.do(0, 1, 'A.TAP') === 0 && onM(1, 1, 'A.TAP') === 0 && s.size() === 700 && same(s.take(0, 3), Uint8Array.from([1, 2, 3])) && same(s.take(1, 700), data) && s.do(0, 4) === 0 && s.do(1, 4) === 0);
  s.set(VOL, 1); s.set(ST.handle, 0);
  s.set(ST.result, 0); s.set(ST.result + 1, 0);
  const e8 = s.do(0, 7), n8 = s.get(ST.availLow), l8 = s.bytesOut(16), c8 = s.do(0, 4), i8 = (s.set(VOL, 1), s.do(0, 8)), f8 = s.size();
  check('DIR on m: lists A.TAP with 700; INFO on m: gives 65,536 - 700', e8 === 0 && n8 === 16 && same(l8.slice(0, 5), ascii('A.TAP')) && c8 === 0 && i8 === 0 && f8 === 65536 - 700, `${e8} ${n8} ${[...l8]} ${c8} ${i8} ${f8}`);
  check('ERASE on m: removes it; the c: one stays', (s.set(VOL, 1), s.do(0, 6, 'A.TAP')) === 0 && s.part.ramFiles().length === 0 && s.host.names().join() === 'A.TAP');
  check('full: a write past 64 KB gives error 4 on the flush', (onM(0, 2, 'BIG') === 0) && (() => { s.put(0, new Uint8Array(65536 + 512)); s.wait(); return s.err() === ERROR.full || s.do(0, 4) === ERROR.full; })());
  s.do(0, 4);
  check('FORMAT with an m: handle open is error 10; closed, it works and empties m:', onM(0, 2, 'KEEP') === 0 && fmt(32) === ERROR.state && s.do(0, 4) === 0 && fmt(32) === 0 && s.part.ramFiles().length === 0 && s.part.ramInfo().size === 32768);
  fmt(32);
  check('$CD=1 survives a CLOSE of another handle: the next OPEN goes to m:', s.do(2, 2, 'ZC') === 0 && (s.set(VOL, 1), s.do(2, 4)) === 0 && (s.get(VOL) & 1) === 1 && s.do(1, 2, 'ONM') === 0 && s.do(1, 4) === 0 && s.part.ramFiles().includes('ONM') && !s.host.names().includes('ONM') && (s.get(VOL) & 1) === 0, String(s.part.ramFiles()));
  fmt(32);
  check('reset and NEW keep m: (and its files); $CD goes back to c:', (onM(0, 2, 'KEEP') === 0 && s.do(0, 4) === 0) && (s.set(VOL, 1), s.part.reset(), s.get(VOL)) === 2 && s.part.ramFiles().join() === 'KEEP');
  check('FORMAT_VOLUME 0 removes m:; an OPEN on it is error 1 again', fmt(0) === 0 && s.get(VOL) === 0 && onM(0, 2, 'Y') === ERROR.noMedia && s.part.ramInfo() === null);
  const slow = rig({ busy: 1 }); slow.set(VOL, 0);
  const t = (r) => { const t0 = r.now; r.set(ST.handle, 0); r.bytesIn([...ascii('Q'), 0]); r.set(ST.command, 2); r.wait(); return r.now - t0; };
  const slowF = (kb) => { slow.set(ST.result, kb); slow.do(0, FORMAT); };
  slowF(8);
  const tc = t(slow); slow.do(0, 4); slow.set(VOL, 1); const tm = t(slow);
  check('m: is RAM: its OPEN takes less of the invented busy time than c:', tm < tc, `${tc} against ${tm}`);
}
done();
