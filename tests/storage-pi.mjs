// The Pi side of storage (step E2, docs/STORAGE.md): tools/pi-bridge.py serving a folder as the 2068's c: files, and the page's
// bridge host (app/disk-host.js) driving the storage part through it. A temporary folder stands in for the Pi's small FAT
// partition. Needs python3. Nothing here has run on a Pi 400.      node tests/storage-pi.mjs
"use strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, symlinkSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect } from 'node:net';
import { request } from 'node:http';
import { startBridge } from './bridge-lib.mjs';
import { checker } from './lib.mjs';
import { createHardwarePorts, SELECT_PORT, DATA_PORT } from '../core/hwregs.js';
import { createStoragePart, PENDING, freeName, ST, COMMAND, ERROR, STATUS } from '../core/storage-part.js';
import { createDiskHost, bridgeBacking, FILE_MAX } from '../app/disk-host.js';

const { check, done } = checker();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const bytesOf = (n, seed = 1) => Uint8Array.from({ length: n }, (_, i) => (i * 7 + (i >> 8) * 13 + seed) & 0xFF);
const same = (a, b) => a && b && a.length === b.length && a.every((v, i) => v === b[i]);
const ascii = (s) => [...s].map((c) => c.charCodeAt(0));

const root = mkdtempSync(join(tmpdir(), 'hwlab-files-'));
const folder = join(root, 'card'), outside = join(root, 'outside');
mkdirSync(folder); mkdirSync(outside);
writeFileSync(join(outside, 'secret.txt'), 'SECRET');
const bridge = await startBridge(['--files', folder]);
const port = new URL(bridge.url).port;

// A raw request, so any header or path can be sent exactly as written. Returns { status, body }.
function call(method, path, { headers = {}, body = null, host = `127.0.0.1:${port}`, app = true } = {}) {
  const h = { Host: host, ...(app ? { 'X-TS2068': '1', Origin: `http://${host}` } : {}), ...headers };
  if (body !== null) h['Content-Length'] = String(body.length);
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, method, path, headers: h, setHost: false }, (res) => {
      const parts = [];
      res.on('data', (d) => parts.push(d));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(parts) }));
    });
    req.on('error', reject);
    req.end(body);
  });
}
const put = (name, body) => call('PUT', `/pi/file/${name}`, { body: Buffer.from(body), headers: { 'Content-Type': 'application/octet-stream' } });
const fetcher = (url, options = {}) => fetch(url, { ...options, headers: { ...options.headers, Origin: `http://127.0.0.1:${port}` } });
const files = () => readdirSync(folder).sort();

// ---- the bridge alone ---------------------------------------------------------------------------------------------------
{
  const info = JSON.parse((await call('GET', '/pi/info')).body);
  check('/pi/info says files are on', info.files === true);
  check('the banner names the folder', bridge.banner.includes(folder), bridge.banner);

  const none = await startBridge([]);
  const bare = JSON.parse(await (await fetch(`${none.url}pi/info`)).text());
  const noFiles = await fetch(`${none.url}pi/files`, { headers: { 'X-TS2068': '1' } });
  check('without --files: files off and the routes answer 404', bare.files === false && noFiles.status === 404);
  none.stop();
  const missing = await startBridge(['--files', join(root, 'not-there')]);
  check('a folder that is not there: files off, and the bridge still runs', JSON.parse(await (await fetch(`${missing.url}pi/info`)).text()).files === false && missing.banner.includes('not a folder'));
  missing.stop();
}
{
  const data = bytesOf(5000);
  check('PUT creates a file', (await put('PIC.TAP', data)).status === 200 && same(new Uint8Array(readFileSync(join(folder, 'PIC.TAP'))), data));
  const got = await call('GET', '/pi/file/PIC.TAP');
  check('GET gives the same bytes', got.status === 200 && same(new Uint8Array(got.body), data));
  const list = JSON.parse((await call('GET', '/pi/files')).body);
  check('GET /pi/files lists it with its size, and the free space and the limit', list.files.length === 1 && list.files[0].name === 'PIC.TAP' && list.files[0].size === 5000 && list.free > 0 && list.limit === 16 * 1024 * 1024, JSON.stringify(list));
  check('no temporary file is left behind', files().join() === 'PIC.TAP', files().join());
  await put('PIC.TAP', bytesOf(10, 9));
  check('a second PUT replaces the file whole', readFileSync(join(folder, 'PIC.TAP')).length === 10);
  check('GET of a name that is not there is 404', (await call('GET', '/pi/file/NONE.TAP')).status === 404);
  check('DELETE removes it, and a second DELETE is 404', (await call('DELETE', '/pi/file/PIC.TAP')).status === 200 && !existsSync(join(folder, 'PIC.TAP')) && (await call('DELETE', '/pi/file/PIC.TAP')).status === 404);
  check('an empty file can be put', (await put('EMPTY', '')).status === 200 && readFileSync(join(folder, 'EMPTY')).length === 0);
  await call('DELETE', '/pi/file/EMPTY');
}

// ---- names and paths ----------------------------------------------------------------------------------------------------------
{
  const before = JSON.stringify([readdirSync(root).sort(), files(), readdirSync(outside).sort()]);
  const bad = ['..', '%2e%2e', '%2E%2E%2Fsecret.txt', '..%2foutside%2fX', '..%2f..%2fetc%2fpasswd', 'A%2fB', 'A%5cB', '.HIDDEN', 'a.b.c', 'ABCDEFGHI.TAP', 'TOOLONG.TAPE', 'lower.tap',
    'SP%20ACE.TAP', 'A%00B', 'A.BAS%0A', 'A.BAS%0a%0a', '%2e', 'CAF%C3%89.TAP', '', 'A.', '.TAP'];
  const results = [];
  for (const name of bad) {
    for (const [method, body] of [['PUT', Buffer.from('x')], ['GET', null], ['DELETE', null]]) {
      const r = await call(method, `/pi/file/${name}`, { body, headers: body ? { 'Content-Type': 'application/octet-stream' } : {} });
      if (r.status === 200) results.push(`${method} ${name} -> 200`);
    }
  }
  check(`${bad.length} bad names, three methods each: none is taken`, results.length === 0, results.join('; '));
  check('nothing was created in or outside the folder, the outside file is whole', JSON.stringify([readdirSync(root).sort(), files(), readdirSync(outside).sort()]) === before && readFileSync(join(outside, 'secret.txt'), 'utf8') === 'SECRET');
  check('a path that climbs out with a literal dot-dot never reaches a file', (await call('GET', '/pi/file/../../etc/passwd')).status !== 200 && (await call('PUT', '/pi/file/../card/X', { body: Buffer.from('x'), headers: { 'Content-Type': 'application/octet-stream' } })).status !== 200 && !existsSync(join(folder, 'X')));
  check('a name with every legal character is taken', (await put('A_B-9.T-1', 'ok')).status === 200 && existsSync(join(folder, 'A_B-9.T-1')));
  await call('DELETE', '/pi/file/A_B-9.T-1');
}

// ---- a symlink that leads out ---------------------------------------------------------------------------------------------------
{
  symlinkSync(join(outside, 'secret.txt'), join(folder, 'LINK.TXT'));
  symlinkSync(outside, join(folder, 'DIRLINK'));
  const get = await call('GET', '/pi/file/LINK.TXT'), overwrite = await put('LINK.TXT', 'CHANGED'), del = await call('DELETE', '/pi/file/LINK.TXT');
  check('a symlink out of the folder: GET, PUT and DELETE are all refused (403)', get.status === 403 && overwrite.status === 403 && del.status === 403, `${get.status} ${overwrite.status} ${del.status}`);
  check('the file it points to is untouched', readFileSync(join(outside, 'secret.txt'), 'utf8') === 'SECRET');
  const list = JSON.parse((await call('GET', '/pi/files')).body).files.map((f) => f.name);
  check('and it is not listed (nor a symlinked folder)', !list.includes('LINK.TXT') && !list.includes('DIRLINK'), list.join());
  check('a symlinked folder is not a file either', (await call('GET', '/pi/file/DIRLINK')).status === 403);
  rmSync(join(folder, 'LINK.TXT')); rmSync(join(folder, 'DIRLINK'));
}

// ---- who may ask --------------------------------------------------------------------------------------------------------------
{
  check('no X-TS2068 header: refused', (await call('GET', '/pi/files', { app: false })).status === 403);
  check('a PUT without the page\'s own Origin: refused, nothing written', (await call('PUT', '/pi/file/EVIL.TAP', { body: Buffer.from('x'), headers: { 'X-TS2068': '1', 'Content-Type': 'application/octet-stream' }, app: false })).status === 403 && !existsSync(join(folder, 'EVIL.TAP')));
  check('a DELETE from another origin: refused', (await call('DELETE', '/pi/file/EVIL.TAP', { headers: { 'X-TS2068': '1', Origin: 'http://evil.example' }, app: false })).status === 403);
  await put('KEEP.TAP', 'keep');
  check('a Host that is not this computer: refused', (await call('GET', '/pi/file/KEEP.TAP', { host: 'evil.example' })).status === 403);
  check('a PUT with the wrong content type: refused', (await call('PUT', '/pi/file/EVIL.TAP', { body: Buffer.from('x'), headers: { 'Content-Type': 'application/json' } })).status === 400 && !existsSync(join(folder, 'EVIL.TAP')));
}

// ---- half-sent, too big ----------------------------------------------------------------------------------------------------------
{
  const old = bytesOf(3000, 4);
  await put('HALF.TAP', old);
  // The headers promise 1,000,000 bytes; 100 arrive; the connection closes.
  await new Promise((resolve) => {
    const socket = connect(Number(port), '127.0.0.1', () => {
      socket.write(`PUT /pi/file/HALF.TAP HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nOrigin: http://127.0.0.1:${port}\r\nX-TS2068: 1\r\nContent-Type: application/octet-stream\r\nContent-Length: 1000000\r\n\r\n`);
      socket.write(Buffer.alloc(100, 0x55), () => socket.destroy());
    });
    socket.on('close', resolve); socket.on('error', resolve);
  });
  await sleep(300);
  check('a PUT that stops half way leaves the old file whole', same(new Uint8Array(readFileSync(join(folder, 'HALF.TAP'))), old));
  check('and no temporary file', files().filter((n) => n.startsWith('.')).length === 0, files().join());
  const big = await new Promise((resolve) => {
    const socket = connect(Number(port), '127.0.0.1', () => socket.write(`PUT /pi/file/BIG.TAP HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nOrigin: http://127.0.0.1:${port}\r\nX-TS2068: 1\r\nContent-Type: application/octet-stream\r\nContent-Length: ${16 * 1024 * 1024 + 1}\r\n\r\n`));
    let text = '';
    socket.on('data', (d) => { text += d; if (text.includes('\r\n\r\n')) { socket.destroy(); resolve(text); } });
  });
  check('a file over 16 MB is refused before it is read (413)', big.startsWith('HTTP/1.0 413') || big.startsWith('HTTP/1.1 413'), big.split('\r\n')[0]);
  const sixteen = Buffer.alloc(16 * 1024 * 1024, 7);
  check('a file of exactly 16 MB is taken', (await put('SIXTEEN', sixteen)).status === 200 && readFileSync(join(folder, 'SIXTEEN')).length === sixteen.length);
  await call('DELETE', '/pi/file/SIXTEEN');
  writeFileSync(join(folder, 'HUGE.BIN'), Buffer.alloc(16 * 1024 * 1024 + 1));
  const names = JSON.parse((await call('GET', '/pi/files')).body).files.map((f) => f.name);
  check('a file a PC put there that is over 16 MB is not listed, and not read', !names.includes('HUGE.BIN') && (await call('GET', '/pi/file/HUGE.BIN')).status === 404);
  rmSync(join(folder, 'HUGE.BIN'));
  await call('DELETE', '/pi/file/HALF.TAP'); await call('DELETE', '/pi/file/KEEP.TAP');
}

// ---- the page's bridge host, with the part on top, as a program uses it -----------------------------------------------------------
// The host answers PENDING while a request is out, so the rig lets time pass for real between looks.
async function rig({ backing = bridgeBacking(`${bridge.url}pi/`, { fetcher }) } = {}) {
  const host = await createDiskHost(backing);
  const part = createStoragePart(host);
  const ports = createHardwarePorts([part]);
  const r = { part, ports, host, now: 1000 };
  r.sel = (reg) => ports.portWrite(SELECT_PORT, reg, r.now);
  r.set = (reg, v) => { r.sel(reg); ports.portWrite(DATA_PORT, v, r.now); };
  r.get = (reg) => { r.sel(reg); return ports.portRead(DATA_PORT, r.now); };
  r.err = () => (r.get(ST.status) & STATUS.error ? r.get(ST.error) : 0);
  r.avail = () => r.get(ST.availLow) | (r.get(ST.availHigh) << 8);
  r.wait = async () => { for (let n = 0; r.get(ST.status) & STATUS.busy; n++) { r.now += 400; await sleep(1); if (n > 20000) throw new Error('stuck BUSY'); } };
  r.bytesIn = (list) => { r.sel(ST.data); for (const v of list) ports.portWrite(DATA_PORT, v, r.now); };
  r.bytesOut = (n) => { r.sel(ST.data); return Uint8Array.from({ length: n }, () => ports.portRead(DATA_PORT, r.now)); };
  r.do = async (h, command, name = null) => {
    r.set(ST.handle, h);
    if (name !== null) r.bytesIn([...ascii(name), 0]);
    r.set(ST.command, command);
    await r.wait();
    return r.err();
  };
  r.put = async (h, bytes) => {
    r.set(ST.handle, h);
    for (let at = 0; at < bytes.length;) { await r.wait(); const n = Math.min(r.avail(), bytes.length - at); if (n) { r.bytesIn(bytes.subarray(at, at + n)); at += n; } else r.now += 400; }
  };
  r.take = async (h) => {
    r.set(ST.handle, h);
    const out = [];
    for (;;) { await r.wait(); const n = r.avail(); if (n === 0) break; out.push(...r.bytesOut(n)); }
    return Uint8Array.from(out);
  };
  return r;
}
{
  const r = await rig();
  const data = bytesOf(700, 3);
  check('OPEN_WRITE through the bridge host', (await r.do(0, COMMAND.openWrite, 'PIC.TAP')) === 0);
  await r.put(0, data.subarray(0, 600));                                          // two full buffers go out by themselves
  await sleep(100);
  check('PUT only at CLOSE and FLUSH: 600 bytes written (two automatic flushes), no file in the folder yet', !existsSync(join(folder, 'PIC.TAP')), files().join());
  check('FLUSH puts the file as it is: 600 bytes in the folder', (await r.do(0, COMMAND.flush)) === 0 && existsSync(join(folder, 'PIC.TAP')) && readFileSync(join(folder, 'PIC.TAP')).length === 600);
  await r.put(0, data.subarray(600));
  check('more bytes written after FLUSH are not in the folder until CLOSE', readFileSync(join(folder, 'PIC.TAP')).length === 600);
  check('CLOSE puts the whole file', (await r.do(0, COMMAND.close)) === 0 && same(new Uint8Array(readFileSync(join(folder, 'PIC.TAP'))), data));
  check('the host holds no open file after CLOSE', r.host.openFiles === 0);
  await r.do(0, COMMAND.openRead, 'PIC.TAP');
  check('OPEN_READ gives the bytes back, size 700', same(await r.take(0), data) && r.get(ST.result) + r.get(ST.result + 1) * 256 === 700);
  await r.do(0, COMMAND.close);

  writeFileSync(join(folder, 'FROM_PC.TXT'), 'hello from a computer');
  writeFileSync(join(folder, 'low.tap'), 'lower case on disk');
  writeFileSync(join(folder, 'a long file name.txt'), 'skipped');
  writeFileSync(join(folder, '._MAC.TAP'), 'skipped');
  mkdirSync(join(folder, 'SUB'));
  await r.do(0, COMMAND.openRead, 'FROM_PC.TXT');
  check('a file put in the folder by a PC opens at once (the folder is read at OPEN)', new TextDecoder().decode(await r.take(0)) === 'hello from a computer');
  await r.do(0, COMMAND.close);
  check('a file whose name is lower case on disk opens as the capitals', (await r.do(0, COMMAND.openRead, 'LOW.TAP')) === 0 && new TextDecoder().decode(await r.take(0)) === 'lower case on disk');
  await r.do(0, COMMAND.close);
  // DIR: the folder is read every time.
  r.set(ST.handle, 0);
  check('DIR', (await r.do(0, COMMAND.dir)) === 0);
  const listed = r.bytesOut(r.avail());
  const names = [];
  for (let i = 0; i < listed.length; i += 16) names.push(String.fromCharCode(...listed.subarray(i, i + 12).filter((c) => c)));
  check('DIR lists the 8.3 files only, in order, lower case shown as capitals; the long name, the Mac file and a folder are skipped', names.join() === 'FROM_PC.TXT,LOW.TAP,PIC.TAP', names.join());
  await r.do(0, COMMAND.close);
  check('INFO gives the free space of the folder', (await r.do(0, COMMAND.info)) === 0 && (r.get(ST.result) | r.get(ST.result + 1) << 8 | r.get(ST.result + 2) << 16) > 0);
  check('ERASE deletes the file from the folder', (await r.do(0, COMMAND.erase, 'PIC.TAP')) === 0 && !existsSync(join(folder, 'PIC.TAP')));
  check('ERASE of a file that is not there: error 2', (await r.do(0, COMMAND.erase, 'PIC.TAP')) === ERROR.notFound);
  check('OPEN_READ of a file that is not there: error 2', (await r.do(0, COMMAND.openRead, 'NOPE.TAP')) === ERROR.notFound);
  check('OPEN_APPEND adds to what the folder holds', (await r.do(1, COMMAND.openAppend, 'FROM_PC.TXT')) === 0 && (await (async () => { await r.put(1, Uint8Array.from(ascii('!!'))); return r.do(1, COMMAND.close); })()) === 0 && readFileSync(join(folder, 'FROM_PC.TXT'), 'utf8') === 'hello from a computer!!');
  check('OPEN_WRITE alone does not touch the old file until the first FLUSH or CLOSE', (await r.do(0, COMMAND.openWrite, 'FROM_PC.TXT')) === 0 && readFileSync(join(folder, 'FROM_PC.TXT'), 'utf8').length === 23);
  const closed = await r.do(0, COMMAND.close);
  check('CLOSE of a write with nothing written leaves an empty file', closed === 0 && readFileSync(join(folder, 'FROM_PC.TXT')).length === 0, `error ${closed}, ${readFileSync(join(folder, 'FROM_PC.TXT')).length} bytes`);
  for (const n of ['FROM_PC.TXT', 'low.tap', 'a long file name.txt', '._MAC.TAP']) rmSync(join(folder, n), { force: true });
  rmSync(join(folder, 'SUB'), { recursive: true });
}

// ---- a bridge that is stopped, a slow one, and ABORT -------------------------------------------------------------------------------
{
  // A backing that answers when told to: a request that is still out is PENDING; the frame tick alone finishes the work.
  const slow = (inner, gate) => ({ ...inner,
    write: async (name, bytes) => { await gate.promise; return inner.write(name, bytes); },
    read: async (name) => { await gate.promise; return inner.read(name); } });
  const real = bridgeBacking(`${bridge.url}pi/`, { fetcher });
  let release; const gate = { promise: new Promise((r) => { release = r; }) };
  const r = await rig({ backing: slow(real, gate) });
  await r.do(0, COMMAND.openWrite, 'SLOW.TAP').catch(() => 0);      // write open never waits on the backing
  r.set(ST.handle, 0); r.bytesIn(ascii('abc'));
  r.set(ST.command, COMMAND.close);
  check('CLOSE with the bridge not answering: BUSY (the part waits, the program is not held)', (r.get(ST.status) & STATUS.busy) !== 0);
  release();
  for (let i = 1; i < 100 && !existsSync(join(folder, 'SLOW.TAP')); i++) { await sleep(50); r.part.tick(r.now + i * 100000); }      // the frame tick only: no register is read
  await sleep(50); r.part.tick(r.now + 20000000);
  check('the frame tick alone finishes it, and the file is in the folder', existsSync(join(folder, 'SLOW.TAP')) && r.host.openFiles === 0, `${files().join()} open ${r.host.openFiles} status ${r.get(ST.status)}`);
  rmSync(join(folder, 'SLOW.TAP'), { force: true });

  // ABORT while the OPEN's fetch is out: the open must not finish later.
  writeFileSync(join(folder, 'LATE.TAP'), 'late');
  let go; const gate2 = { promise: new Promise((res) => { go = res; }) };
  const r2 = await rig({ backing: slow(real, gate2) });
  r2.set(ST.handle, 0); r2.bytesIn([...ascii('LATE.TAP'), 0]); r2.set(ST.command, COMMAND.openRead);
  r2.set(ST.command, COMMAND.abort);
  go(); await sleep(200); r2.part.tick(r2.now + 500000);
  check('ABORT while an open is out: the host has no open file afterwards, and the handle stays closed', r2.host.openFiles === 0 && (r2.get(ST.status) & STATUS.open) === 0, `open ${r2.host.openFiles} status ${r2.get(ST.status)}`);
  // reset the same way
  let go3; const gate3 = { promise: new Promise((res) => { go3 = res; }) };
  const r3 = await rig({ backing: slow(real, gate3) });
  r3.set(ST.handle, 0); r3.bytesIn([...ascii('LATE.TAP'), 0]); r3.set(ST.command, COMMAND.openRead);
  r3.part.reset(); go3(); await sleep(200); r3.part.tick(r3.now + 500000);
  check('reset while an open is out: nothing opens later either', r3.host.openFiles === 0 && (r3.get(ST.status) & STATUS.open) === 0);
  rmSync(join(folder, 'LATE.TAP'), { force: true });
}
{
  // The bridge goes away: errors are the part's error 6, not a hang.
  const second = await startBridge(['--files', folder]);
  const r = await rig({ backing: bridgeBacking(`${second.url}pi/`, { fetcher: (url, o = {}) => fetch(url, { ...o, headers: { ...o.headers, Origin: second.url.slice(0, -1) } }) }) });
  second.stop();
  await sleep(200);
  const code = await Promise.race([r.do(0, COMMAND.openRead, 'GONE.TAP'), sleep(5000).then(() => 'hang')]);
  check('the bridge gone: OPEN_READ ends with error 6, not a hang', code === ERROR.failed, String(code));
}

// ---- more from the review: prefix, folders, look-alikes, case ---------------------------------------------------------------------
{
  const odd = await put('A.BAS%0A', 'x');
  check('a trailing newline in a name is refused and nothing is made', odd.status === 400 && !files().some((n) => n.startsWith('A.BAS')), files().join());
  check('a PUT whose path is not /pi/file/ is 404, nothing is made', (await call('PUT', '/xx/file/C.BAS', { body: Buffer.from('x'), headers: { 'Content-Type': 'application/octet-stream' } })).status === 404 && !existsSync(join(folder, 'C.BAS')));
  mkdirSync(join(folder, 'SUBDIR'));
  const folderDelete = await call('DELETE', '/pi/file/SUBDIR'), folderPut = await put('SUBDIR', 'x');
  check('DELETE and PUT of a real folder are refused (403) and it stays', folderDelete.status === 403 && folderPut.status === 403 && existsSync(join(folder, 'SUBDIR')), `${folderDelete.status} ${folderPut.status}`);
  rmSync(join(folder, 'SUBDIR'), { recursive: true });
  writeFileSync(join(folder, 'b.bas'), 'lower'); writeFileSync(join(folder, 'B.BAS'), 'UPPER');
  writeFileSync(join(folder, '\u017f.TXT'), 'long s'); writeFileSync(join(folder, '\u0131.TXT'), 'dotless i');
  const names = JSON.parse((await call('GET', '/pi/files')).body).files.map((f) => f.name);
  check('on a case-sensitive disk each capital name is listed once; non-ASCII names are not shown as 8.3 ones', names.filter((n) => n === 'B.BAS').length === 1 && !names.includes('S.TXT') && !names.includes('I.TXT'), names.join());
  check('and a non-ASCII file is not reached by the name it looks like', (await call('GET', '/pi/file/S.TXT')).status === 404);
  for (const n of ['b.bas', 'B.BAS', '\u017f.TXT', '\u0131.TXT']) rmSync(join(folder, n), { force: true });
}

// ---- the disk host on its own, with a backing that answers when told to (the review's cases) --------------------------------------------
function fakeBacking({ fetches = true } = {}) {
  const store = new Map(), gates = [];
  const wait = () => new Promise((resolve) => gates.push(resolve));
  const b = { store, gates, hold: false, failWrite: null, release() { for (const g of gates.splice(0)) g(); },
    async write(name, bytes) { if (b.hold) await wait(); if (b.failWrite) throw b.failWrite; store.set(name, bytes.slice()); },
    async remove(name) { if (b.hold) await wait(); return store.delete(name); } };
  if (fetches) {
    b.read = async (name) => { if (b.hold) await wait(); return store.has(name) ? store.get(name).slice() : null; };
    b.list = async () => ({ entries: [...store].map(([name, bytes]) => ({ name, size: bytes.length })), free: 1e9 });
  } else b.load = async () => [...store];
  return b;
}
const settle = async (host, n = 5) => { for (let i = 0; i < n; i++) await sleep(5); return host; };
{
  // finding 2: ABORT after the fetch came back but before the part asked again
  const back = fakeBacking(); back.store.set('A.TAP', Uint8Array.of(1, 2, 3));
  const host = await createDiskHost(back);
  check('OPEN of a fetched file answers PENDING', host.open('A.TAP', 'read', 0) === PENDING);
  await settle(host);
  host.abort();
  await settle(host);
  check('ABORT after the fetch returned: the host opened nothing (nothing to close later)', host.openFiles === 0);
  check('and the next OPEN works and gives the file', await (async () => { let r; for (let i = 0; i < 50 && (r = host.open('A.TAP', 'read', 0)) === PENDING; i++) await sleep(5); return r.size === 3 && host.openFiles === 1; })());
  host.reset();

  // finding 3: an answer nobody took is not given to a later call
  const b2 = fakeBacking(); b2.store.set('B.TAP', Uint8Array.of(9));
  const h2 = await createDiskHost(b2);
  b2.hold = true;
  h2.erase('B.TAP', 0);                                                    // waits at the backing
  h2.setMedia(false); b2.release(); await settle(h2);                       // it finishes with nobody to take it
  check('Media off while an ERASE waits: the next call gets error 1', h2.erase('B.TAP', 0).error === ERROR.noMedia);
  h2.setMedia(true); b2.hold = false; b2.store.set('B.TAP', Uint8Array.of(7, 7));
  let r2 = PENDING; for (let i = 0; i < 50 && r2 === PENDING; i++) { r2 = h2.erase('B.TAP', 0); await sleep(5); }
  check('and a later ERASE of a new file of that name erases it (it does not get the old answer)', r2 === true && !b2.store.has('B.TAP'), String(r2?.error ?? r2));

  // FLUSH the same
  const b3 = fakeBacking(); const h3 = await createDiskHost(b3);
  const f1 = h3.open('F.TAP', 'write', 0).file; h3.write(f1, Uint8Array.of(1, 2));
  h3.flush(f1, 0); await settle(h3);                                        // a flush nobody took
  h3.abort();
  h3.write(f1, Uint8Array.of(3));
  let rf = PENDING; for (let i = 0; i < 50 && rf === PENDING; i++) { rf = h3.flush(f1, 0); await sleep(5); }
  check('FLUSH twice with an ABORT between: the second keeps the new bytes too', rf === true && b3.store.get('F.TAP').join() === '1,2,3', [...(b3.store.get('F.TAP') ?? [])].join());
  check('FLUSH with nothing new written does not write again', (() => { const before = b3.store.get('F.TAP'); return h3.flush(f1, 0) === true && b3.store.get('F.TAP') === before; })());
  // DIR keys carry from and n
  const b4 = fakeBacking(); for (const n of ['A.A', 'B.B', 'C.C']) b4.store.set(n, Uint8Array.of(1));
  const h4 = await createDiskHost(b4);
  const dir = async (from, n) => { let r = PENDING; for (let i = 0; i < 50 && r === PENDING; i++) { r = h4.dir(from, n, 0); await sleep(5); } return r; };
  await dir(0, 1);
  check('DIR of another page of entries does not get the last answer', (await dir(1, 1)).entries[0].name === 'B.B');
}
{
  // finding 14, 13, 12, 5 and the open file
  const back = fakeBacking({ fetches: false });
  const host = await createDiskHost(back);
  const f = host.open('Q.TAP', 'write', 0).file; host.write(f, Uint8Array.of(1));
  back.failWrite = Object.assign(new Error('quota'), { name: 'QuotaExceededError' });
  let r = PENDING; for (let i = 0; i < 50 && r === PENDING; i++) { r = host.close(f, 0); await sleep(5); }
  check('a store that is out of room gives error 4 (full), not 6', r.error === ERROR.full, JSON.stringify(r));
  check('after a failed CLOSE the browser list says the file is not kept', (await host.files()).find((e) => e.name === 'Q.TAP')?.unsaved === true);
  back.failWrite = null;
  await host.importFile('Q.TAP', Uint8Array.of(5, 5));
  check('a later import of it clears that', (await host.files()).find((e) => e.name === 'Q.TAP')?.unsaved !== true);
  const g = host.open('BIG.TAP', 'write', 0).file;
  check('a write that takes a file past 16 MB gives error 4', host.write(g, new Uint8Array(FILE_MAX)) === true && host.write(g, new Uint8Array(1)).error === ERROR.full);
  host.reset();
  let importError = null;
  await host.importFile('HUGE.BIN', new Uint8Array(FILE_MAX + 1)).catch((e) => { importError = e; });
  check('an import over 16 MB is refused as too big', importError?.big === true && importError.code === ERROR.full);
  const h = host.open('OPEN.TAP', 'write', 0).file;
  let a = null, d = null;
  await host.importFile('OPEN.TAP', Uint8Array.of(1)).catch((e) => { a = e; });
  await host.deleteFile('OPEN.TAP').catch((e) => { d = e; });
  check('import over and Delete of a file the 2068 has open are refused (in use)', a?.code === ERROR.state && d?.code === ERROR.state);
  host.close(h, 0);
  const taken = new Set(['VERYLONG.TAP', 'VERYLON1.TAP']);
  check('freeName: VERYLONG.TAP taken gives VERYLON2.TAP; a short name gets a digit; a free one is kept', freeName('VERYLONG.TAP', taken) === 'VERYLON2.TAP' && freeName('A', new Set(['A'])) === 'A1' && freeName('B.TAP', taken) === 'B.TAP'
    && freeName('ABCDEFGH', new Set(['ABCDEFGH'])) === 'ABCDEFG1');
}

bridge.stop();
rmSync(root, { recursive: true, force: true });
done();
