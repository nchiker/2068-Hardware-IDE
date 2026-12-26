// Ours (send from the PC, fpga/SEND.md), MIT. tools/fpga-send.mjs's own protocol code against the real boot program and the real send program on the JS Z80 (fpga/sim/boot/boot-bench.mjs with ts_send's ports),
// on cards made by the system's own tools. After each scene the card as it now is goes to a file: fsck.fat must find nothing and mcopy must give back every file. A power cut after every card write of a
// replacing send: the file is the old or the new one, whole, and fsck.fat reports at most lost clusters, the free count or differing FAT copies. Exit 77 when a tool is missing.
//   node tests/fpga-send.mjs [quick]
"use strict";
import { mkdirSync, rmSync, openSync, ftruncateSync, closeSync, writeFileSync, readFileSync, copyFileSync, writeSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync, spawn } from 'node:child_process';
import { buildBoot } from '../fpga/build/boot.mjs';
import { buildSend } from '../fpga/build/send.mjs';
import { runBoot } from '../fpga/sim/boot/boot-bench.mjs';
import { makeSession, crc32 } from '../tools/fpga-send.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), DIR = ROOT + 'out/fpga/send/test/';
for (const t of ['mkfs.fat', 'mmd', 'mcopy', 'mdir', 'mattrib', 'fsck.fat', 'python3', 'dd', 'stty']) if (spawnSync('which', [t]).status !== 0) { console.log('NOT RUN: ' + t + ' not found'); process.exit(77); }
const tool = (cmd, args) => { const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 26, env: { ...process.env, MTOOLS_SKIP_CHECK: '1' } }); if (r.status !== 0) throw new Error(cmd + ' ' + args.join(' ') + ': ' + r.stderr + r.stdout); return r.stdout; };
let failed = 0; const fail = (m) => { failed++; console.log('FAIL ' + m); };
rmSync(DIR, { recursive: true, force: true }); mkdirSync(DIR, { recursive: true });
buildBoot(); const program = buildSend().bin;
const data = (n, seed) => Buffer.from(Uint8Array.from({ length: n }, (_, i) => (i * 13 + seed * 7 + (i >> 9) * 31 + (i >> 3)) & 255));

function image(name, { fat16 = false, kb = fat16 ? 65536 : 34000, spc = fat16 ? 4 : 1, folders = [] } = {}) {
  const path = DIR + name + '.img';
  rmSync(path, { force: true }); const fd = openSync(path, 'w'); ftruncateSync(fd, kb * 1024); closeSync(fd);
  tool('mkfs.fat', ['-F', fat16 ? '16' : '32', '-s', String(spc), path, String(kb)]);
  for (const f of folders) tool('mmd', ['-i', path, '::/' + f]);
  return path;
}
const put = (img, path, bytes) => { writeFileSync(DIR + 'tmp', bytes); tool('mcopy', ['-o', '-i', img, DIR + 'tmp', '::/' + path]); };
function snapshot(img, log, to) { copyFileSync(img, to); const fd = openSync(to, 'r+'); for (const [s, d] of log) writeSync(fd, d, 0, 512, s * 512); closeSync(fd); return to; }
const fsck = (img) => { const r = spawnSync('fsck.fat', ['-n', img], { encoding: 'utf8' }); return { status: r.status, out: r.stdout + r.stderr }; };
const get = (img, path) => { const to = DIR + 'got'; rmSync(to, { force: true }); const r = spawnSync('mcopy', ['-n', '-i', img, '::/' + path, to], { encoding: 'utf8', env: { ...process.env, MTOOLS_SKIP_CHECK: '1' } }); return r.status === 0 ? readFileSync(to) : null; };
const BAD = /differ|wrong|orphan|Reclaim|unused|Truncat|invalid|Bad|Free cluster summary|Dirty/i;
function check(label, m, want) {
  const s = snapshot(m.img, m.log, DIR + 'snap.img'), f = fsck(s);
  if (f.status !== 0 || BAD.test(f.out)) fail(label + ': fsck: ' + f.out.trim().split('\n').slice(1, 8).join(' | '));
  for (const [p, b] of Object.entries(want)) { const g = get(s, p); if (!g) fail(label + ': ' + p + ' is missing'); else if (!g.equals(b)) fail(label + ': ' + p + ' is ' + g.length + ' bytes, ' + b.length + ' wanted, or differs'); }
}

// the board on its menu with this card, and the PC's session with it
function machine(img, { serial = {}, card = {} } = {}) {
  const r = runBoot({ boot: ROOT + 'out/fpga/boot/boot.bin', rom: 'card', menuAsked: true, maxT: 4e9, serial, card: { image: img, busyCount: 3, ...card } });
  const log = []; const set = r.card.written.set.bind(r.card.written); r.card.written.set = (s, d) => { log.push([s, Buffer.from(d)]); return set(s, d); };
  r.run(() => r.R.menuFrame0 !== null, 40e6);
  if (r.R.menuFrame0 === null) throw new Error('no menu: ' + r.R.fail.join('; '));
  const notes = [];
  const s = makeSession(r.link, { log: (m) => notes.push(m) });
  return { img, r, s, log, notes, connect: (o = {}) => s.connect(program, { fast: 460800, ...o }) };
}
const ok = (m, label) => { if (!m.r.R.ok) fail(label + ': ' + m.r.R.fail.join('; ')); };
const seconds = (T) => T / 3528000;
async function sendOne(m, path, bytes) { const i = path.lastIndexOf('/'); await m.s.send(bytes, path.slice(i + 1), i < 0 ? '' : path.slice(0, i)); }
async function refused(m, path, bytes, word, label) { try { await sendOne(m, path, bytes); fail(label + ': was not refused'); } catch (e) { if (!e.message.includes(word)) fail(label + ': ' + e.message); } }

async function basic(kind, fat16) {
  const img = image(kind, { fat16, folders: ['FILES', 'TAPES'] }); put(img, 'FILES/KEEP.BIN', data(3000, 1)); put(img, 'FILES/RO.BIN', data(10, 1)); tool('mattrib', ['+r', '-i', img, '::/FILES/RO.BIN']);
  put(img, 'FILES/A long name.bin', data(700, 9));
  const m = machine(img); await m.connect();
  if (m.s.baud !== 460800) fail(kind + ': the speed is ' + m.s.baud);
  const want = { 'FILES/KEEP.BIN': data(3000, 1), 'FILES/A long name.bin': data(700, 9) };
  const times = [];
  for (const [p, n, seed] of [['TAPES/GAME.TAP', 100 * 1024, 2], ['FILES/EMPTY.BIN', 0, 3], ['FILES/ONE.BIN', 1, 3], ['FILES/EXACT.BIN', 1024, 4], ['FILES/ODD.BIN', 4097, 5], ['ROMS/NEWSET/HOME.ROM', 16384, 6], ['ROMS/NEWSET/EXROM.ROM', 8192, 7], ['CARTS/X.DCK', 8201, 8], ['ROOT.TXT', 20, 1]]) {
    const b = data(n, seed), T0 = m.r.T; await sendOne(m, p, b); times.push([p, n, seconds(m.r.T - T0)]); want[p] = b;
  }
  check(kind + ' new files', m, want);
  for (const [p, n, seed] of [['TAPES/GAME.TAP', 30000, 11], ['FILES/KEEP.BIN', 9000, 12], ['FILES/ODD.BIN', 0, 13], ['FILES/EMPTY.BIN', 5000, 14]]) { want[p] = data(n, seed); await sendOne(m, p, want[p]); }
  check(kind + ' replaced', m, want);
  await refused(m, 'FILES/RO.BIN', data(5, 1), 'read-only', kind + ' read-only');
  await refused(m, 'ROMS/NEWSET', data(5, 1), 'folder', kind + ' a folder has the name');
  await refused(m, 'FILES/KEEP.BIN/X', data(5, 1), 'folder', kind + ' a file in the way of a folder');
  const l = await m.s.list('ROMS/NEWSET'), lr = await m.s.list('');
  if (l.map((e) => e.name + ':' + e.size).join() !== 'HOME.ROM:16384,EXROM.ROM:8192') fail(kind + ' list: ' + JSON.stringify(l));
  if (!lr.find((e) => e.name === 'ROMS' && e.dir)) fail(kind + ' list of the root: ' + JSON.stringify(lr));
  try { await m.s.list('NOSUCH'); fail('list of no folder'); } catch {}
  check(kind + ' after the refusals', m, want);
  ok(m, kind);
  for (const [p, n, s] of times) if (n >= 16384) console.log('  ' + kind + ' ' + p + ' ' + n + ' bytes: ' + s.toFixed(2) + ' s of the board (' + (n / 1024 / s).toFixed(1) + ' KB/s at 460800)');
  // a key: back to the menu; the send again (the program is sent again)
  await m.s.bye(); m.r.run(null, 8e6);
  const m2 = m; await m2.s.connect(program, { fast: 115200 });
  if (m2.s.baud !== 115200) fail('second connect speed');
  const T0 = m.r.T; await sendOne(m, 'FILES/SLOW.BIN', data(100 * 1024, 15)); want['FILES/SLOW.BIN'] = data(100 * 1024, 15);
  console.log('  ' + kind + ' 100 KB at 115200: ' + seconds(m.r.T - T0).toFixed(2) + ' s of the board');
  m.r.serial.keys.add('A'); m.r.run(null, 2e6); m.r.serial.keys.clear(); m.r.run(null, 6e6);
  if (await m.s.ping(2)) fail('a key did not leave the send screen');
  check(kind + ' at the end', m, want); ok(m, kind + ' end');
}

await basic('fat32', false);
await basic('fat16', true);

// ---- one bad read of a FAT sector while a full folder is walked: no file in it is lost (each read of the FAT's first sector spoiled in turn)
{
  const img = image('badfat', { folders: ['FILES'] }), want = {};
  for (let i = 0; i < 46; i++) { const p = 'FILES/P' + i + '.BIN'; want[p] = data(300 + i, i); put(img, p, want[p]); }          // 3 clusters, the last full
  const FAT = 32, nu = data(600, 1);
  const dry = machine(img); await dry.connect(); const n0 = dry.r.card.reads.length; await sendOne(dry, 'FILES/NEW.BIN', nu);
  const at = dry.r.card.reads.slice(n0).map((s, i) => (s === FAT ? i : -1)).filter((i) => i >= 0);
  if (at.length < 3) fail('bad FAT read: only ' + at.length + ' reads of the FAT sector seen');
  let saved = 0, refusedN = 0;
  for (const target of at) {
    const m = machine(img); await m.connect(); const base = m.r.card.reads.length, w = m.r.card.written, has = w.has.bind(w), get0 = w.get.bind(w); let hit = false;
    w.has = (s) => { if (m.r.card.reads.length - base === target && s === FAT) { hit = true; return true; } return has(s); };
    w.get = (s) => { if (hit) { hit = false; return Buffer.alloc(512, 0xFF); } return get0(s); };
    let ok1 = true; try { await sendOne(m, 'FILES/NEW.BIN', nu); saved++; } catch { ok1 = false; refusedN++; }
    w.has = has; w.get = get0;
    const s = snapshot(img, m.log, DIR + 'snap.img');
    const lost = Object.keys(want).filter((p) => !get(s, p)?.equals(want[p]));
    if (lost.length) fail('bad FAT read ' + target + ': ' + lost.length + ' old files lost');
    if (ok1 && !get(s, 'FILES/NEW.BIN')?.equals(nu)) fail('bad FAT read ' + target + ': reported saved, the file is not there');
  }
  console.log('one bad FAT read, ' + at.length + ' places: ' + saved + ' saved, ' + refusedN + ' refused, no file lost');
}

// ---- a card with a partition table and 32 KB clusters
{
  const kb = 2300 * 1024, raw = image('big', { kb, spc: 64, folders: ['FILES', 'CARTS'] }), want = {};
  for (let i = 0; i < 4; i++) { want['FILES/P' + i + '.BIN'] = data(40000 + i, i); put(raw, 'FILES/P' + i + '.BIN', want['FILES/P' + i + '.BIN']); }
  const img = DIR + 'mbr.img', fd = openSync(img, 'w'), mbr = Buffer.alloc(512);
  mbr[446 + 4] = 0x0C; mbr.writeUInt32LE(2048, 446 + 8); mbr.writeUInt32LE(kb * 2, 446 + 12); mbr[510] = 0x55; mbr[511] = 0xAA; writeSync(fd, mbr, 0, 512, 0); closeSync(fd);
  const dd = (a) => tool('dd', [...a, 'bs=1M', 'conv=sparse,notrunc', 'status=none']);
  dd(['if=' + raw, 'of=' + img, 'seek=1']);
  const m = machine(img); await m.connect();
  for (const [p, n, seed] of [['FILES/P1.BIN', 100000, 9], ['ROMS/A/B/HOME.ROM', 16384, 5], ['FILES/N2.BIN', 32769, 7], ['FILES/P2.BIN', 0, 3], ['CARTS/X.DCK', 300001, 8]]) { want[p] = data(n, seed); await sendOne(m, p, want[p]); }
  const whole = snapshot(img, m.log, DIR + 'snap.img'), part = DIR + 'part.img'; rmSync(part, { force: true });
  dd(['if=' + whole, 'of=' + part, 'skip=1']);
  const f = fsck(part); if (f.status !== 0 || BAD.test(f.out)) fail('partitioned: fsck: ' + f.out.trim());
  for (const [p, b] of Object.entries(want)) if (!get(part, p)?.equals(b)) fail('partitioned: ' + p);
  ok(m, 'partitioned'); console.log('partitioned card, 32 KB clusters: all files right');
}

// ---- only the PC-to-board way carries 460800: both ends come back to 115200
{
  const m = machine(image('oneway', { folders: ['FILES'] }));
  m.r.serial.corrupt = { tx: (n, b) => (m.r.serial.div === 61 ? 0xA7 : b) };
  await m.connect();
  if (m.s.baud !== 115200 || m.r.serial.div !== 245) fail('one-way fast line: PC ' + m.s.baud + ', board divisor ' + m.r.serial.div);
  await sendOne(m, 'FILES/F.BIN', data(3000, 2)); check('one-way fast line', m, { 'FILES/F.BIN': data(3000, 2) }); ok(m, 'oneway');
  console.log('460800 only towards the board: both back to 115200');
}

// ---- the card fails after the new file is in place: saved, with a warning
{
  const img = image('warn', { folders: ['FILES'] }); put(img, 'FILES/A.BIN', data(5000, 1));
  const m = machine(img); await m.connect();
  const w = m.r.card.written, set = w.set.bind(w); let entry = false;
  w.set = (s, d) => { if (entry) return set(s, Buffer.alloc(512, 0x5A)); if (Buffer.from(d).includes('A       BIN')) entry = true; return set(s, d); };          // every write after the folder entry's goes wrong
  const r = await m.s.send(data(7000, 2), 'A.BIN', 'FILES').catch((e) => e);
  if (!r.warning) fail('late failure: ' + (r.message ?? 'no warning'));
  w.set = set;
  const s = snapshot(img, m.log.filter((e) => e[1][0] !== 0x5A || !e[1].equals(Buffer.alloc(512, 0x5A))), DIR + 'snap.img');
  if (!get(s, 'FILES/A.BIN')?.equals(data(7000, 2))) fail('late failure: the new file is not there');
  console.log('a failure after the switch: saved, with a warning');
}

// ---- the tool itself on a serial port (a pty whose other end answers as the board): it ends by itself, with 0 or 1
{
  const py = 'import os,pty,select,sys,tty\nm,s=pty.openpty(); tty.setraw(s)\nsys.stderr.write(os.ttyname(s)+"\\n"); sys.stderr.flush()\nwhile True:\n r=select.select([m,0],[],[],60)[0]\n if not r: break\n if m in r: os.write(1,os.read(m,4096))\n if 0 in r:\n  d=os.read(0,4096)\n  if not d: break\n  os.write(m,d)\n';
  const reply = (status, seq, body = []) => { const b = Buffer.from([status, seq, body.length & 255, body.length >> 8, ...body]), c = Buffer.alloc(4); c.writeUInt32LE(crc32(b)); return Buffer.concat([Buffer.from('tx'), b, c]); };
  writeFileSync(DIR + 'cli.bin', data(2000, 1));
  for (const [label, beginStatus, wantCode] of [['a send', 0, 0], ['a refused send', 4, 1]]) {
    const board = spawn('python3', ['-c', py], { stdio: ['pipe', 'pipe', 'pipe'] });
    const port = await new Promise((res) => board.stderr.once('data', (d) => res(String(d).trim())));
    let buf = Buffer.alloc(0), running = false;
    board.stdout.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      for (;;) {
        if (buf.length < 4) return;
        if (buf[0] === 0x54 && buf[1] === 0x53) { const n = buf.readUInt16LE(2) + 8; if (buf.length < n) return; buf = buf.subarray(n); running = true; board.stdin.write(reply(0, 0xFF, [1])); continue; }
        if (buf[0] === 0x54 && buf[1] === 0x58) { if (buf.length < 6) return; const n = buf.readUInt16LE(4) + 10; if (buf.length < n) return; const op = buf[2], seq = buf[3]; buf = buf.subarray(n); if (running) board.stdin.write(reply(op === 4 ? beginStatus : 0, seq, op === 6 ? [0] : [])); continue; }
        buf = buf.subarray(1);
      }
    });
    const t0 = Date.now();
    const cli = spawn(process.execPath, [ROOT + 'tools/fpga-send.mjs', DIR + 'cli.bin', '--port', port], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = ''; cli.stdout.on('data', (d) => (out += d)); cli.stderr.on('data', (d) => (out += d));
    const timer = setTimeout(() => cli.kill('SIGKILL'), 30000);
    const [code, sig] = await new Promise((res) => cli.on('close', (c, g) => res([c, g])));
    clearTimeout(timer); board.kill();
    if (code !== wantCode || sig) fail('the tool, ' + label + ': exit ' + code + ' ' + (sig ?? '') + ': ' + out.trim());
    else console.log('the tool, ' + label + ': exit ' + code + ' after ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
  }
}

// ---- damaged and lost bytes, both ways; a link without the fast speed
{
  const img = image('noisy', { folders: ['FILES'] });
  const m = machine(img, { serial: { corrupt: { rx: (n, b) => (n > 9000 && n % 2711 === 0 ? b ^ 0x40 : b), tx: (n, b) => (n % 397 === 0 ? b ^ 1 : b) }, dropTx: (n) => n % 911 === 0 } });
  await m.connect(); const b = data(60000, 21); await sendOne(m, 'FILES/NOISY.BIN', b);
  check('noisy line', m, { 'FILES/NOISY.BIN': b }); ok(m, 'noisy');
  console.log('noisy line: ' + m.notes.length + ' repeats, the file is right');
  if (!m.notes.length) fail('noisy: nothing was repeated');
  const n = machine(image('slowlink', { folders: ['FILES'] }), { serial: { noFast: true } });
  await n.connect(); if (n.s.baud !== 115200) fail('a link without the fast speed: ' + n.s.baud);
  await sendOne(n, 'FILES/F.BIN', data(3000, 2)); check('slow link', n, { 'FILES/F.BIN': data(3000, 2) }); ok(n, 'slow link'); console.log('a link without 460800: falls back to 115200');
}

// ---- a card read that answers wrongly: the file is not put in its place
{
  const img = image('verify', { folders: ['FILES'] }); put(img, 'FILES/OLD.BIN', data(2000, 1));
  const m = machine(img); await m.connect();
  const b = data(20000, 4);
  // one data sector comes back different at the read-back
  const set = m.r.card.written.set.bind(m.r.card.written); let n = 0;
  m.r.card.written.set = (s, d) => { n++; if (n === 7) { const e = Buffer.from(d); e[100] ^= 1; return set(s, e); } return set(s, d); };
  await refused(m, 'FILES/OLD.BIN', b, 'other bytes', 'verify');
  m.r.card.written.set = set; check('a bad sector is found before anything changes', m, { 'FILES/OLD.BIN': data(2000, 1) });
  await sendOne(m, 'FILES/OLD.BIN', b); check('and the next send is right', m, { 'FILES/OLD.BIN': b }); ok(m, 'verify');
}

// ---- a full card; a write-protected card; no card
{
  const img = image('full', { kb: 34000, folders: ['FILES'] }); put(img, 'FILES/BIG.BIN', data(32 * 1024 * 1024, 1));
  put(img, 'FILES/KEEP.BIN', data(100, 2));
  const m = machine(img); await m.connect();
  await refused(m, 'FILES/TOOBIG.BIN', data(1536 * 1024, 1), 'full', 'full card');
  check('full card', m, { 'FILES/KEEP.BIN': data(100, 2) });
  await refused(m, 'FILES/HUGE.BIN', data(1900 * 1024, 1), 'full', 'full card again'); ok(m, 'full');
  const w = machine(image('wp', { folders: ['FILES'] }), { card: { noCmd59: true } }); await w.connect();
  await refused(w, 'FILES/A.BIN', data(100, 1), 'may not be written', 'no CRC card'); check('card without CRC', w, {}); ok(w, 'wp');
  const big = image('toobig', { folders: ['FILES'] }); const t = machine(big); await t.connect();
  await refused(t, 'FILES/A.BIN', data(4097 * 512, 1), 'too big', 'too many clusters'); ok(t, 'toobig');
}

// ---- a folder that grows; a full root on FAT16 is refused
{
  const img = image('grow', { folders: ['FILES'] }); const m = machine(img); await m.connect(); const want = {};
  for (let i = 0; i < 40; i++) { const p = 'FILES/F' + i + '.BIN'; want[p] = data(600 + i, i); await sendOne(m, p, want[p]); }
  check('a folder that grows', m, want); ok(m, 'grow');
  const r = image('root16', { fat16: true }); tool('mmd', ['-i', r, '::/X']); const n = machine(r); await n.connect();
  for (let i = 0; i < 520; i++) { try { await sendOne(n, 'R' + i + '.B', Buffer.alloc(0)); } catch (e) { if (!e.message.includes('full') || i < 500) fail('root16 at ' + i + ': ' + e.message); else console.log('FAT16 root full after ' + i + ' files: refused'); break; } }
  check('full root', n, {}); ok(n, 'root16');
}

// ---- a power cut after every card write of sends that replace a file and make a folder
for (const [kind, fat16] of [['fat32', false], ['fat16', true]]) {
  const img = image('cut-' + kind, { fat16, folders: ['FILES'] }); const old = data(5000, 1), nu = data(7000, 2), other = data(3000, 3); put(img, 'FILES/A.BIN', old); put(img, 'FILES/B.BIN', other);
  const m = machine(img); await m.connect();
  await sendOne(m, 'FILES/A.BIN', nu); await sendOne(m, 'ROMS/SET/HOME.ROM', data(2000, 4));
  ok(m, 'cut ' + kind);
  let states = { old: 0, new: 0 }, bad = 0;
  for (let k = 0; k <= m.log.length; k++) {
    const s = snapshot(img, m.log.slice(0, k), DIR + 'cut.img'), a = get(s, 'FILES/A.BIN'), b = get(s, 'FILES/B.BIN'), h = get(s, 'ROMS/SET/HOME.ROM');
    if (!b?.equals(other)) { fail(kind + ' cut ' + k + ': B.BIN is damaged'); bad++; }
    if (a?.equals(old)) states.old++; else if (a?.equals(nu)) states.new++; else { fail(kind + ' cut ' + k + ': A.BIN is neither the old nor the new one'); bad++; }
    if (h && !h.equals(data(2000, 4))) { fail(kind + ' cut ' + k + ': HOME.ROM is half a file'); bad++; }
    const f = fsck(s).out.split('\n').filter((l) => BAD.test(l) && !/differ|Free cluster summary|Reclaimed|unused|orphan|Dirty/i.test(l));
    if (f.length) { fail(kind + ' cut ' + k + ': ' + f.join(' | ')); bad++; }
    if (bad > 5) break;
  }
  console.log(kind + ': a cut after each of ' + m.log.length + ' card writes: A.BIN old ' + states.old + ' times, new ' + states.new + ', nothing damaged: ' + (bad ? 'NO' : 'yes'));
}

console.log(failed ? 'FAILED: ' + failed : 'all passed');
process.exit(failed ? 1 : 0);
