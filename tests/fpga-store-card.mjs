// Ours (storage S1), MIT. The card write check (fpga/store/card-check.asm) on the JS card model, with the faults of fpga/STORAGE_BRIEF.md 13.3, and the PC tool.
// Nothing here touches a real card: the images are files under out/fpga/store/cards, and the model keeps writes in memory.
"use strict";
import { mkdirSync, openSync, ftruncateSync, closeSync, readFileSync, writeFileSync, rmSync, readSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildCheck, STORE_OUT } from '../fpga/build/store.mjs';
import { runCheck } from '../fpga/sim/store/check-bench.mjs';
import { makeCard } from '../fpga/sim/boot/boot-bench.mjs';
import { findTool } from '../fpga/sim/boot/cards.mjs';
import { makeFile, checkBytes, sectorBytes, SECTORS, BYTES } from '../tools/fpga-write-test.mjs';

let failed = 0;
const fail = (m) => { failed++; console.log('FAIL ' + m); };
const DIR = STORE_OUT + 'cards/';
mkdirSync(DIR, { recursive: true });
const run = (tool, args, opts = {}) => execFileSync(findTool(tool), args, { encoding: 'utf8', env: { ...process.env, MTOOLS_SKIP_CHECK: '1' }, ...opts });

// ---- the PC tool
makeFile(DIR + 'WRITE.TST');
{ const r = checkBytes(readFileSync(DIR + 'WRITE.TST'));
  if (r.size !== BYTES || r.bad.length || r.passes[0] !== SECTORS) fail('tool: a new file does not check: ' + JSON.stringify(r).slice(0, 200));
  const b = readFileSync(DIR + 'WRITE.TST'); b[512 * 7 + 100] ^= 1; if (checkBytes(b).bad.join() !== '7') fail('tool: a changed byte not found'); }

// ---- card images, made by system tools only
function image(name, { fat16 = false, mbr = false, file = true, size = BYTES, fragment = false } = {}) {
  const path = DIR + name + '.img', off = mbr ? 2048 : 0, kb = fat16 ? 65536 : 34000;
  rmSync(path, { force: true });
  const fd = openSync(path, 'w'); ftruncateSync(fd, off * 512 + kb * 1024); closeSync(fd);
  if (mbr) run('sfdisk', ['--quiet', path], { input: 'label: dos\nstart=2048, type=c\n' });
  run('mkfs.fat', ['-F', fat16 ? '16' : '32', ...(fat16 ? ['-s', '4'] : ['-s', '1']), ...(off ? ['--offset', String(off)] : []), path, String(kb)]);
  const img = off ? path + '@@' + off * 512 : path;
  if (fragment) {        // (FAT16, 64 MB) a 4 MB file, then a filler that leaves 14 MB, then the first removed: 18 MB free in two pieces, neither 16 MB
    const free = () => Number(/([\d ,.]+) bytes free/.exec(run('mdir', ['-i', img, '::/']))[1].replace(/\D/g, ''));
    writeFileSync(DIR + 'small', Buffer.alloc(4 << 20)); run('mcopy', ['-i', img, DIR + 'small', '::A.BIN']);
    writeFileSync(DIR + 'small', Buffer.alloc(free() - (14 << 20))); run('mcopy', ['-i', img, DIR + 'small', '::B.BIN']);
    run('mdel', ['-i', img, '::A.BIN']);
  }
  if (file) {
    if (size !== BYTES) { writeFileSync(DIR + 'short', readFileSync(DIR + 'WRITE.TST').subarray(0, size)); run('mcopy', ['-i', img, DIR + 'short', '::WRITE.TST']); }
    else run('mcopy', ['-i', img, DIR + 'WRITE.TST', '::WRITE.TST']);
  }
  return path;
}
const FAT32 = image('w32'), FAT16 = image('w16', { fat16: true });      // the fault cases use FAT16: its chain is a quarter as long

const orig = (path, s) => { const fd = openSync(path, 'r'), b = Buffer.alloc(512); readSync(fd, b, 0, 512, s * 512); closeSync(fd); return b; };
// the safety rule of every run: each sector written was a marked sector of WRITE.TST and keeps its mark and number
function onlyTheFile(label, path, card) {
  for (const [s, data] of card.written) {
    const was = orig(path, s);
    if (was.toString('latin1', 0, 8) !== 'WRITETST') return fail(label + ': sector ' + s + ' outside WRITE.TST was written');
    if (data.toString('latin1', 0, 8) !== 'WRITETST' || data.readUInt32LE(8) !== was.readUInt32LE(8)) return fail(label + ': sector ' + s + ' lost its mark or number');
  }
}
const full = buildCheck();
const short = buildCheck({ defines: ['N_TEST=20'], name: 'card-check-short' });
const lines = (r) => r.text().filter((l) => l).map((l) => l.trim());
const has = (r, t) => lines(r).some((l) => l.includes(t));

// the whole flow: Y, the three tests, read back, the reset test ended by SPACE, the card out and back
function flow({ other = false } = {}) {
  return [
    { when: 'PRESS Y', key: 'Y' },
    { when: 'PRESS RESET', key: 'SPACE' },
    { when: 'PULL CARD OUT', key: 'P', do: (c, R) => { c.dead = true; R.writesAtPull = c.writes.length; } },
    { when: 'PUT CARD BACK', key: 'I', do: (c) => { c.powerCycle(); if (other) c.otherId(); } },
  ];
}
function check(label, path, { bin = short.bin, card = {}, script = flow(), maxT, resetAt } = {}) {
  const c = makeCard({ image: path, ...card });
  c.otherId = () => { c.cidByte = true; };
  const t0 = Date.now();
  const r = runCheck({ bin, card: c, script, maxT, resetAt });
  console.log('  [' + label + ': ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s, ' + (r.T / 1e6).toFixed(0) + 'M T]');
  if (r.fail.length) fail(label + ': ' + r.fail[0]);
  onlyTheFile(label, path, c);
  if (r.writesAtPull !== null && c.writes.length !== r.writesAtPull) fail(label + ': written after the pull-out prompt');
  return r;
}
const stops = (label, r, message, { writes = null } = {}) => {
  if (!has(r, message)) fail(label + ': no "' + message + '", screen ' + JSON.stringify(lines(r).slice(-6)));
  if (writes !== null && r.card.writes.length !== writes) fail(label + ': ' + r.card.writes.length + ' writes, expected ' + writes);
};

// 1. the full run of 1,000 each, a usual card with busy times that differ ('quick' leaves it out: for work on the unit)
if (process.argv[2] !== 'quick') { const r = check('full', FAT32, { bin: full.bin, maxT: 1.5e9, card: { writeBusy: (n) => 3000 + (n % 7) * 4000 } });
  if (!has(r, 'DONE. PASS') || !has(r, 'SAME CARD ID') || !has(r, 'READBACK BAD: 0') || has(r, 'STOP')) fail('full: ' + JSON.stringify(lines(r)));
  console.log('full run: ' + r.card.writes.length + ' writes, ' + r.T + ' T'); console.log(lines(r).join('\n')); }
// 2. card kinds that must pass
for (const [label, path, card] of [['FAT16', FAT16, {}], ['partition table', image('wmbr', { mbr: true }), {}], ['SDSC v1', FAT32, { v1: true }], ['8 bytes before the answer', FAT32, { ncr: 8 }], ['busy 250 ms', FAT32, { writeBusy: 882000 }]]) {
  const r = check(label, path, { card: { writeBusy: 2000, ...card } });
  if (!has(r, 'DONE. PASS') || has(r, 'STOP') || !has(r, 'READBACK BAD: 0')) fail(label + ': ' + JSON.stringify(lines(r).slice(-8)));
  if (label === 'busy 250 ms' && !lines(r).some((l) => /OVER 2 10 50 250MS: 20 20 20/.test(l))) fail('busy 250 ms: the counts ' + JSON.stringify(lines(r).filter((l) => l.startsWith('OVER'))));
}
// 3. refusals before any write
stops('no card', check('no card', FAT16, { card: { noCard: true } }), 'STOP: NO CARD', { writes: 0 });
stops('never ready', check('never ready', FAT16, { card: { neverReady: true } }), 'STOP: CARD DID NOT START', { writes: 0 });
stops('no file', check('no file', image('wnone', { file: false }), {}), 'STOP: NO WRITE.TST', { writes: 0 });
stops('short file', check('short file', image('wshort', { size: BYTES - 512 }), {}), 'STOP: WRITE.TST NOT 16MB', { writes: 0 });
stops('file in pieces', check('pieces', image('wfrag', { fat16: true, fragment: true }), {}), 'STOP: WRITE.TST IN PIECES', { writes: 0 });
stops('wrong data start', check('wrong data start', FAT16, { bin: buildCheck({ defines: ['N_TEST=20', 'PLANT_BASE'], name: 'card-check-plant' }).bin }), 'STOP: SECTOR HAS NO MARK', { writes: 0 });
// 4. faults while writing: the program stops and writes nothing more
stops('busy for ever', check('busy for ever', FAT16, { card: { writeBusy: (n) => (n === 5 ? 1e15 : 100) } }), 'STOP: BUSY OVER 1 S', { writes: 5 });
stops('write refused, CRC', check('crc', FAT16, { card: { writeResp: { 3: 0xEB } } }), 'STOP: WRITE REFUSED', { writes: 3 });
stops('write refused, error', check('werr', FAT16, { card: { writeResp: { 3: 0xED } } }), 'STOP: WRITE REFUSED', { writes: 3 });
stops('command refused', check('cmd24', FAT16, { card: { refuseCmd24: 0x20 } }), 'STOP: WRITE REFUSED', { writes: 0 });
stops('status bad', check('status', FAT16, { card: { status: 4 } }), 'STOP: BAD STATUS', { writes: 1 });
stops('power cut after write 4', check('cut', FAT16, { card: { deadAfterWrite: 4 } }), 'STOP: WRITE REFUSED', { writes: 4 });
{ const c = check('read error', FAT16, { card: {} }); const target = c.card.writes[2]; stops('read error', check('read error', FAT16, { card: { errSector: target } }), 'STOP: CARD READ ERROR', { writes: 2 }); }
stops('torn sector', check('torn', FAT16, { card: { tornWrite: 6 } }), 'DONE. PASS', {});
if (!has(check('torn', FAT16, { card: { tornWrite: 6 } }), 'READBACK BAD: 1')) fail('torn sector: not found by the read back');
// 5. card out during the run, and another card back after the pull-out test
{ const script = [{ when: 'PRESS Y', key: 'Y' }, { when: 'SEQ ', do: (c) => { c.dead = true; } }];
  const r = check('card out in the tests', FAT16, { script }); if (!has(r, 'STOP:') || has(r, 'DONE. PASS')) fail('card out: ' + JSON.stringify(lines(r).slice(-4))); }
{ const cid = [9, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
  const c = makeCard({ image: FAT16 }); let other = false; const c2 = makeCard({ image: FAT16, cid });
  const ex = c.exchange; c.exchange = (b) => (other ? c2.exchange(b) : ex(b));
  const sel = c.select; c.select = (v) => (other ? c2.select(v) : sel(v));
  const script = flow(); script[3].do = () => { other = true; };
  const r = runCheck({ bin: short.bin, card: c, script }); if (!has(r, 'OTHER CARD ID')) fail('other card: ' + JSON.stringify(lines(r).slice(-4))); if (c2.writes.length) fail('other card: written'); }
// 6. the reset button in the middle of a sector's write: the card waits for the rest of its block; the next start ends it with a wrong CRC, the old sector stays and is whole
const resetAfter = (label, cut, bin = short.bin) => {
  const c = makeCard({ image: FAT16 });
  const hit = () => (cut === 'token' ? c.rx && !c.rx.data && !c.out.length : c.rx?.data?.length === cut);
  const first = runCheck({ bin, card: c, script: [{ when: 'PRESS Y', key: 'Y' }], resetAt: (R) => c.writes.length > 62 && hit() && R.text().join('').includes('PRESS RESET') });      // (cheap tests first: the screen is read once a write)
  if (!first.reset) fail(label + ': never pressed');
  const sector = c.rx?.sector, badBefore = c.badCrc;
  return { c, sector, badBefore, second: () => runCheck({ bin, card: c, script: flow() }) };
};
for (const cut of [0, 10, 300, 345, 500, 513, 'token']) {
  const label = 'reset at ' + cut, x = resetAfter(label, cut), second = x.second();
  if (!has(second, 'RESET TEST: SECTOR WHOLE') || !has(second, 'DONE. PASS')) fail(label + ': ' + JSON.stringify(lines(second)));
  if (x.c.badCrc - x.badBefore !== 2) fail(label + ': ' + (x.c.badCrc - x.badBefore) + ' blocks refused for their CRC, 2 wanted (the cut one and the next start\'s proof)');
  onlyTheFile(label, FAT16, x.c);
}
// a sector without its mark is MIXED, whatever its pass byte says
{ const x = resetAfter('no mark', 300), damaged = Buffer.from(orig(FAT16, x.sector)); damaged.fill(0xFF, 0, 16); x.c.rx = null; x.c.written.set(x.sector, damaged);
  const second = x.second(); if (!has(second, 'RESET TEST: SECTOR MIXED')) fail('no mark: not called mixed: ' + JSON.stringify(lines(second))); }
// without the recovery (planted) the cut block takes the next start's bytes
{ const bin = buildCheck({ defines: ['N_TEST=20', 'PLANT_NOFLUSH'], name: 'card-check-noflush' }).bin, x = resetAfter('planted no flush', 10, bin), second = x.second();
  if (has(second, 'RESET TEST: SECTOR WHOLE') && has(second, 'DONE. PASS')) fail('planted no flush: not found'); else console.log('planted no flush: found'); }
// a card without CRC is not written to
stops('no CMD59', check('no cmd59', FAT16, { card: { noCmd59: true } }), 'STOP: CARD HAS NO CRC', { writes: 0 });
stops('CRC ignored', check('crc ignored', FAT16, { card: { crcIgnored: true } }), 'STOP: CARD TAKES A WRONG CRC', { writes: 1 });

// 6b. a reset while the card programs a sector: the next start-up waits for the data line before CMD0 (code review 1; SD 3.01, 7.2.4). The card is busy for 17 ms, its longest measured 16.1.
for (const [label, bin, wanted] of [['start on a busy card', short.bin, 0], ['planted no busy wait', buildCheck({ defines: ['N_TEST=20', 'PLANT_NOBUSYWAIT'], name: 'card-check-nobusywait' }).bin, 1]]) {
  const c = makeCard({ image: FAT16 }); c.spi = true; c.ready = true;
  const ex = c.exchange; let armed = false; c.exchange = (b) => { if (!armed) { armed = true; c.busyEnd = c.now() + 60000; } return ex(b); };      // busy from the program's first byte on
  let n = 0;
  const r = runCheck({ bin, card: c, script: [], maxT: 3e7, resetAt: (R) => ++n % 20000 === 0 && R.text().join('').includes('PRESS Y') });      // (the screen is read now and then: it is slow)
  if (!has(r, 'PRESS Y') || r.fail.length) fail(label + ': ' + (r.fail[0] ?? JSON.stringify(lines(r))));
  if (wanted ? !c.cmd0Busy : c.cmd0Busy) fail(label + ': ' + c.cmd0Busy + ' CMD0 to the busy card');
}

// 7. both card models: what the program did on the JS card is replayed into the bit-level C++ card; every byte the same
{ const exe = STORE_OUT + 'card_replay';
  execFileSync('g++', ['-O2', '-std=c++17', '-I' + fileURLToPath(new URL('../fpga/sim/spi', import.meta.url)), '-o', exe, fileURLToPath(new URL('../fpga/sim/store/card_replay.cpp', import.meta.url))], { stdio: 'inherit' });
  const cases = [['usual', {}, []], ['SDSC', { v1: true }, ['v1=1']], ['8 bytes before the answer', { ncr: 8 }, ['ncr=8']], ['busy 300 bytes', { writeBusy: 300 }, ['busy=300']],
    ['write refused', { writeResp: { 3: 0xEB } }, ['resp=3:235']], ['command refused', { refuseCmd24: 0x20 }, ['refuse=32']], ['status bad', { status: 4 }, ['status=4']],
    ['torn', { tornWrite: 6 }, ['torn=6']], ['dead after a write', { deadAfterWrite: 4 }, ['deadafter=4']], ['read error', { errSector: -2 }, []]];
  let target = null;
  for (const [label, cardOptions, args] of cases) {
    if (label === 'read error') { cardOptions.errSector = target; args.push('errsector=' + target); }
    const c = makeCard({ image: FAT16, ...cardOptions }); let R = null;
    const script = flow(); const pull = script[2].do, back = script[3].do;
    script[2].do = (card, run) => { run.mark('dead'); pull(card, run); }; script[3].do = (card, run) => { run.mark('cycle'); back(card, run); };
    R = runCheck({ bin: short.bin, card: c, script, record: true, byteBusy: true });
    if (label === 'usual') target = c.writes[2];
    writeFileSync(DIR + 'trace.txt', R.trace.join('\n') + '\n');
    let out = ''; try { out = execFileSync(exe, [FAT16, DIR + 'trace.txt', ...args], { encoding: 'utf8' }); } catch (e) { fail('C++ card, ' + label + ': ' + String(e.stdout).trim()); continue; }
    if (!out.includes(', ' + c.writes.length + ' writes')) fail('C++ card, ' + label + ': ' + out.trim() + ', the JS card had ' + c.writes.length);
    console.log('C++ card, ' + label + ': ' + out.trim());
  } }

console.log(failed ? failed + ' FAILED' : 'ok: card write check on the JS card model');
process.exit(failed ? 1 : 0);
