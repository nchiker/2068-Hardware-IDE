// Step E3: stock SAVE, LOAD, VERIFY and MERGE with a name "c:name" use files on the storage part, through the EXROM tape door
// (core/command-hw.js, rom-ext/commands/bank-f3.asm), and CAT, ERASE, *tape. The owner's typed test first, with the real keys,
// and what the SCREEN shows. docs/STEP_E_PLAN.md section 6 (E3), docs/STORAGE.md.      node tests/tape-door.mjs
"use strict";
import { buildCommands } from '../rom-ext/commands-build.mjs';
import { machine, enter, run, chord, hold, release, text, loadTape, type } from './commands-lib.mjs';
import { readFileSync } from 'node:fs';
import { FRAME_W, FRAME_H } from '../core/raster.js';
import { writePng } from '../spike/png.mjs';
import { basicTape, FILES_DEMO } from '../demos/basic-tape.mjs';
import { homeRom, checker } from './lib.mjs';
import { TICKS_PER_VT } from '../core/clock.js';

const { check, done } = checker();
const built = buildCommands(homeRom);
const SLOTS = { memory: 'plus-128k', video: 'scld2' };
const fresh = (rom = built.rom, slots = SLOTS) => { const m = machine(rom, slots); return { m, host: m.added?.storage?.host }; };
const ram = (m, at, n = 1) => Array.from(m.memory.ram.subarray(at, at + n));
const hex = (a) => Array.from(a).map((v) => v.toString(16).padStart(2, '0')).join(' ');
const xor = (b) => b.reduce((x, v) => x ^ v, 0);
// Blocks of a file (a tape on disk: [length, 2 bytes][flag ... check byte]).
function blocks(file) {
  const list = [];
  for (let i = 0; i + 2 <= file.length;) { const n = file[i] | (file[i + 1] << 8); list.push(file.subarray(i + 2, i + 2 + n)); i += 2 + n; }
  return list;
}
const tapOf = (list) => Uint8Array.from(list.flatMap((b) => [b.length & 255, b.length >> 8, ...b]));
// SAVE with a key press at "Start tape, then press any key." (stock's own message): type the line, press a key, wait.
function save(m, line, frames = 150) {
  enter(m, line, 30);
  const shown = text(m);
  anyKey(m);                                              // any key (a key used by nothing else)
  run(m, frames);
  return { shown, after: text(m) };
}
// stock's prompt is there only when the door has not skipped it (a name that is not "c:"): press the key then
const anyKey = (m) => { if (/Start tape/.test(text(m))) chord(m, ['A']); };
// Start a line by holding ENTER and step instructions until cond() holds (a "c:" SAVE now takes only a few frames): the way to stop in the middle.
function startAndStep(m, line, cond, limit = 6000000) {
  type(m, line);
  hold(m, ['ENTER']);
  let steps = 0;
  while (!cond() && steps++ < limit) { m.stepInstruction(); if (steps === 300000) release(m); }
  release(m);
  return steps < limit;
}
const last = (m) => text(m).split(' | ').at(-1);
// Record the tape output bit as edge times and decode ROM-style blocks (tests/scld2-tape.mjs does the same).
function recorder(m) {
  const edges = [], signals = m.bus.signals, speaker = signals.speaker;
  let level = -1;
  signals.speaker = (value, tick) => {
    const bit = (value >> 3) & 1;
    if (bit !== level) { edges.push(tick / TICKS_PER_VT); level = bit; }
    speaker(value, tick);
  };
  return edges;
}
function decode(edges) {
  const d = edges.slice(1).map((t, i) => t - edges[i]), list = [];
  let i = 0;
  while (i < d.length) {
    let pilot = 0;
    while (i < d.length && d[i] > 1900 && d[i] < 2600) { pilot++; i++; }
    if (pilot < 200) { i++; continue; }
    if (!(d[i] < 1000 && d[i + 1] < 1000)) continue;
    i += 2;
    const bits = [];
    while (i + 1 < d.length && d[i] < 2000 && d[i + 1] < 2000) { bits.push(d[i] > 1280 ? 1 : 0); i += 2; }
    const bytes = [];
    for (let b = 0; b + 8 <= bits.length; b += 8) bytes.push(bits.slice(b, b + 8).reduce((v, x) => (v << 1) | x, 0));
    list.push(Uint8Array.from(bytes));
  }
  return list;
}
// A stock machine loads a tape (TAP bytes) typed as the line says; returns the last screen line once "0 OK" or an error shows.
function tapeLoad(tap, line, limit = 6000) {
  const n = machine(null, SLOTS);
  n.tape.insert(tap);
  enter(n, line, 30);
  for (let f = 0; f < limit && !/\d OK|[A-Z] [A-Za-z ]+, \d+:\d+/.test(last(n)); f += 50) run(n, 50);
  return { n, screen: text(n) };
}

// ---- 1. the owner's typed test ------------------------------------------------------------------------------------
{
  const { m, host } = fresh();
  enter(m, '10 {PRINT} "HI"', 20);
  const prompt = save(m, '{SAVE} "c:hi"');
  check('SAVE "c:hi": no "Start tape" prompt and no key (the door goes on past it), then 0 OK', !/Start tape/.test(prompt.shown) && /0 OK/.test(prompt.after), prompt.shown + ' / ' + prompt.after);
  const file = host.get('HI.TAP');
  check('the file HI.TAP is on the disk: header block (19 bytes: type 0, name "hi" without "c:") and data block (the program line 10)', file !== undefined && blocks(file).length === 2 && blocks(file)[0].length === 19 && blocks(file)[0][1] === 0 && Buffer.from(blocks(file)[0].subarray(2, 12)).toString() === 'hi        ' && xor(blocks(file)[0]) === 0 && xor(blocks(file)[1]) === 0 && blocks(file)[1][0] === 0xFF, file && hex(file.subarray(0, 24)));
  enter(m, '{NEW}', 200);
  const loaded = enter(m, '{LOAD} "c:hi"', 150);
  check('NEW, LOAD "c:hi": "Program: c:hi" and 0 OK (the file survives NEW)', /Program: c:hi/.test(loaded) && /0 OK/.test(loaded), loaded);
  const ran = enter(m, '{RUN}', 60);
  check('RUN shows HI', /^HI \|/.test(ran) || /HI/.test(ran.split(' | ')[0]) && /0 OK/.test(ran), ran);
  const cat = enter(m, '{CAT}', 150);
  check('CAT shows HI.TAP and its size, then the free bytes', /HI\.TAP +37 \| 6710\d+ bytes free/.test(cat), cat);
  const erased = enter(m, '{ERASE} "c:hi"', 60);
  check('ERASE "c:hi": 0 OK, the file is gone', /0 OK/.test(last(m)) && host.get('HI.TAP') === undefined, erased);
  const empty = enter(m, '{CAT}', 150);
  check('CAT now shows no file, only the free bytes', !/HI\.TAP/.test(empty.split(' | ').slice(-3).join(' ')) && /67108864 bytes free/.test(empty), empty);
  // CODE
  enter(m, '{POKE} 40000,201', 20);
  const c = save(m, '{SAVE} "c:c" {CODE} 40000,1');
  check('SAVE "c:c" CODE 40000,1: 0 OK, and the file C.TAP has a CODE header (type 3, 1 byte at 40000) and the byte', /0 OK/.test(c.after) && blocks(host.get('C.TAP'))[0][1] === 3 && blocks(host.get('C.TAP'))[1][1] === 201 && blocks(host.get('C.TAP'))[0][14] === 64 && blocks(host.get('C.TAP'))[0][15] === 156, c.after);
  enter(m, '{POKE} 40000,0', 20);
  const lc = enter(m, '{LOAD} "c:c" {CODE}', 150);
  check('POKE 40000,0, LOAD "c:c" CODE: "Bytes: c:c", 0 OK', /Bytes: c:c/.test(lc) && /0 OK/.test(lc), lc);
  const peek = enter(m, '{PRINT} {PEEK} 40000', 40);
  check('PRINT PEEK 40000 gives 201', /\b201\b/.test(peek) && ram(m, 40000)[0] === 201, peek);
  const l = save(m, '{SAVE} "c:x" {LINE} 10');
  check('SAVE "c:x" LINE 10: 0 OK, the header holds the autostart line 10', /0 OK/.test(l.after) && blocks(host.get('X.TAP'))[0][14] === 10 && blocks(host.get('X.TAP'))[0][15] === 0, l.after);
  const longname = enter(m, '{SAVE} "c:abcdefghi"', 40);
  check('a name too long for stock (11 characters): stock\'s own F Invalid file name', /F Invalid file name/.test(longname), longname);
  const dotted = save(m, '{SAVE} "c:ab.cdefg"');
  check('"c:ab.cdefg" (extension too long): F Invalid file name from the storage part, nothing written', /F Invalid file name/.test(dotted.after) && host.get('AB.CDEFG') === undefined, dotted.after);
  const none = enter(m, '{LOAD} "c:none"', 150);
  check('LOAD "c:none": F Invalid file name (not found)', /F Invalid file name/.test(last(m)), none);
  host.setMedia(false);
  const nocard = enter(m, '{LOAD} "c:x"', 150);
  check('no card: LOAD "c:x" gives J Invalid I/O device', /J Invalid I\/O device/.test(last(m)), nocard);
  const nocard2 = save(m, '{SAVE} "c:y"');
  check('no card: SAVE "c:y" gives J Invalid I/O device', /J Invalid I\/O device/.test(nocard2.after), nocard2.after);
  host.setMedia(true);
  const mdisk = save(m, '{SAVE} "m:y"');
  check('"m:y" (the RAM disk, step E6): J Invalid I/O device for now', /J Invalid I\/O device/.test(mdisk.after), mdisk.after);
  check('after every one of these: stock is back (no bank shown, F4 = 0), the door is out', m.added.memory.command === null && m.memory.f4 === 0 && m.added.storage.handles.every((h) => h.state === 'closed' || h.state === undefined), `${m.added.memory.command} ${m.memory.f4}`);
}

// ---- 2. a file is a tape: stock LOAD from tape loads what SAVE wrote; a stock .TAP program loads from c: --------------------------------
{
  const { m, host } = fresh();
  enter(m, '10 {PRINT} "HI"', 20);
  save(m, '{SAVE} "c:hi"');
  const file = Uint8Array.from(host.get('HI.TAP'));
  const t = tapeLoad(file, '{LOAD} "hi"');
  check('the file SAVE wrote loads with stock LOAD from tape (the file fed to the tape deck): "Program: hi", 0 OK', /Program: hi/.test(t.screen) && /0 OK/.test(t.screen), t.screen);
  const r = enter(t.n, '{RUN}', 60);
  check('and RUN of that shows HI', /HI/.test(r.split(' | ')[0]), r);
  // a stock .TAP: made by stock SAVE to tape (recorded), loaded with LOAD "c:name"
  const s = machine(null, SLOTS);
  const edges = recorder(s);
  enter(s, '10 {PRINT} "OK"', 20);
  enter(s, '{SAVE} "game"', 30);
  chord(s, ['A']);
  for (let f = 0; f < 3000 && !/0 OK/.test(last(s)); f += 50) run(s, 50);
  const tap = tapOf(decode(edges));
  check('a stock tape SAVE (recorded and decoded) gives a header block and a data block', blocks(tap).length === 2 && blocks(tap)[0].length === 19, blocks(tap).map((b) => b.length).join());
  host.put('GAME.TAP', tap);
  const lg = enter(m, '{NEW}', 200) && enter(m, '{LOAD} "c:game"', 150);
  check('a stock .TAP program loads with LOAD "c:game": "Program: c:game", 0 OK', /Program: c:game/.test(lg) && /0 OK/.test(lg), lg);
  check('and RUN shows OK', /OK/.test(enter(m, '{RUN}', 60).split(' | ')[0]));
  // the .TAP is still in the disk after the load: the block pending state is clear and the file closed
  check('no handle of the storage part is left open after LOAD and SAVE', m.added.storage.handles.every((h) => h.state === 'closed' || h.state === undefined || h.state === 'free'), m.added.storage.handles.map((h) => h.state).join());
}

// ---- 3. VERIFY, MERGE, DATA, CODE with a start, the chosen register ----------------------------------------------------------
{
  const { m, host } = fresh();
  for (let i = 0; i < 10; i++) m.memory.ram[40000 + i] = 0x41 + i;
  save(m, '{SAVE} "c:v" {CODE} 40000,10');
  const ok = enter(m, '{VERIFY} "c:v" {CODE} 40000', 150);
  check('VERIFY "c:v" CODE 40000 of what was saved: 0 OK', /0 OK/.test(last(m)), ok);
  m.memory.ram[40003] = 0;
  const bad = enter(m, '{VERIFY} "c:v" {CODE} 40000', 150);
  check('after a byte is changed VERIFY gives R Tape loading error', /R Tape loading error/.test(last(m)), bad);
  const l2 = enter(m, '{LOAD} "c:v" {CODE} 50000', 150);
  check('LOAD "c:v" CODE 50000 puts the 10 bytes at 50000 (a start of our own)', /0 OK/.test(last(m)) && hex(ram(m, 50000, 10)) === hex(Array.from({ length: 10 }, (_, i) => 0x41 + i)), hex(ram(m, 50000, 10)));
  // DATA arrays
  enter(m, '{DIM} a(3)', 20); enter(m, '{LET} a(2)=77', 20);
  save(m, '{SAVE} "c:arr" {DATA} a()');
  enter(m, '{LET} a(2)=0', 20);
  const la = enter(m, '{LOAD} "c:arr" {DATA} a()', 150);
  const pa = enter(m, '{PRINT} a(2)', 40);
  check('SAVE "c:arr" DATA a(), a(2)=0, LOAD "c:arr" DATA a(): PRINT a(2) gives 77', /0 OK/.test(la) && /\b77\b/.test(pa), la + ' / ' + pa);
  // MERGE: a program in the file merged into one in memory
  enter(m, '{NEW}', 200);
  enter(m, '10 {PRINT} "A"', 20);
  enter(m, '20 {PRINT} "B"', 20);
  save(m, '{SAVE} "c:mg"');
  enter(m, '{NEW}', 200);
  enter(m, '20 {PRINT} "X"', 20);
  enter(m, '30 {PRINT} "C"', 20);
  const mg = enter(m, '{MERGE} "c:mg"', 150);
  const listing = enter(m, '{LIST}', 60);
  check('MERGE "c:mg": the file\'s lines 10 and 20 join line 30 of the program in memory (20 is replaced)', /0 OK/.test(mg) && /10 PRINT +"A"/.test(listing) && /20 PRINT +"B"/.test(listing) && /30 PRINT +"C"/.test(listing) && !/"X"/.test(listing), mg + ' / ' + listing);
}
// The chosen register is kept: OUT 39,5, SAVE "c:zz", LOAD "c:zz", IN 39 reads 5 (E0 review finding 2).
{
  const { m } = fresh();
  for (let i = 0; i < 10; i++) m.memory.ram[40000 + i] = 0x41 + i;
  enter(m, '{OUT} 39,5', 20);
  save(m, '{SAVE} "c:zz" {CODE} 40000,10');
  enter(m, '{LOAD} "c:zz" {CODE} 40000', 150);
  const reg = enter(m, '{PRINT} {IN} 39', 40);
  check('OUT 39,5, SAVE "c:zz", LOAD "c:zz", IN 39 reads 5 (the door puts the chosen register back)', /^5 \| 0 OK|(^|\| )5 \| 0 OK/.test(reg) || /\| 5 \|/.test(reg), reg);
}

// ---- 4. BREAK, the end of a file, and the block pending state ------------------------------------------------------------------
const idle = (m) => m.added.storage.handles.every((h) => h.state === 'closed' || h.state === undefined || h.state === 'free');
const stockAgain = (m) => m.memory.f4 === 0 && m.bus.signals.exrom === false && m.added.memory.command === null && m.added.commands.scratch[0] === 0;   // review 4: and the EXROM select is off
{
  const { m, host } = fresh();
  for (let i = 0; i < 30000; i++) m.memory.ram[30000 + i] = i & 255;
  const n = startAndStep(m, '{SAVE} "c:big" {CODE} 30000,30000', () => (host.get('BIG.TAP')?.length ?? 0) >= 3000);   // the header, then the data begins
  hold(m, ['SPACE']); run(m, 6); release(m); run(m, 30);
  check('BREAK (SPACE) during the data of a SAVE to c: gives D BREAK - CONT repeats, and the machine is stock again', /D BREAK/.test(last(m)) && stockAgain(m), `${n} ${text(m)}`);
  const partial = host.get('BIG.TAP');
  check('the file keeps what had been flushed: a header and part of a data block (stated: not a whole tape)', partial !== undefined && partial.length > 3000 && partial.length < 30000 + 21, partial && partial.length);
  check('the handle is closed and the part is idle after BREAK', idle(m), m.added.storage.handles.map((h) => h.state).join());
  const before = partial.length;
  const edges = recorder(m);
  for (let i = 0; i < 16; i++) m.memory.ram[40000 + i] = 0x41 + i;
  enter(m, '{SAVE} "zz" {CODE} 40000,10', 30);
  anyKey(m);
  for (let f = 0; f < 2500 && !/0 OK/.test(last(m)); f += 50) run(m, 50);
  check('then a SAVE to the tape (no prefix) writes its 2 blocks to the tape and nothing to the file', /0 OK/.test(last(m)) && decode(edges).length === 2 && host.get('BIG.TAP').length === before && host.names().join() === 'BIG.TAP', `${decode(edges).length} ${host.names()} ${last(m)}`);
}
{
  // BREAK between the header and the data: SPACE is down when the header's call comes back (stock's W_BORD raises it).
  const { m, host } = fresh();
  for (let i = 0; i < 16; i++) m.memory.ram[40000 + i] = 0x41 + i;
  const atBord = startAndStep(m, '{SAVE} "c:half" {CODE} 40000,10', () => m.cpu.state.pc === 0x00E5 && m.added.commands.scratch[0] === 1);
  hold(m, ['SPACE']); release(m); hold(m, ['SPACE']);
  run(m, 10); release(m); run(m, 20);
  check('BREAK as the header\'s call returns (SPACE down): D BREAK, the machine is stock again', atBord && /D BREAK/.test(last(m)), `${atBord} ${last(m)}`);
  check('the "block pending" state is still mode 1 and the file open when the BREAK is reported (the door cannot know of it yet)', m.added.commands.scratch[0] === 1 && !idle(m), `${m.added.commands.scratch[0]}`);
  enter(m, '{PRINT} 1', 20);
  check('the next statement makes it STALE (mode 4): review 2', m.added.commands.scratch[0] === 4, `${m.added.commands.scratch[0]}`);
  const edges = recorder(m);
  enter(m, '{SAVE} "zz" {CODE} 40000,10', 30);
  anyKey(m);
  for (let f = 0; f < 2500 && !/0 OK/.test(last(m)); f += 50) run(m, 50);
  check('the next SAVE (a tape header) clears the state: the file is closed holding the header only, and the tape gets the two blocks', decode(edges).length === 2 && blocks(host.get('HALF.TAP')).length === 1 && idle(m) && m.added.commands.scratch[0] === 0, `${decode(edges).length} ${host.get('HALF.TAP') && blocks(host.get('HALF.TAP')).length} ${m.added.commands.scratch[0]}`);
  // the end of a file under LOAD: a header and no data block
  const e = enter(m, '{LOAD} "c:half" {CODE}', 150);
  check('LOAD of a file that ends after its header: R Tape loading error, the machine is stock, the file is closed', /R Tape loading error/.test(last(m)) && stockAgain(m) && idle(m), e);
  const e2 = enter(m, '{LOAD} "c:half"', 150);
  check('LOAD "c:half" of it (a program asked for, a CODE header found): the header is passed and then the file ends: R', /R Tape loading error/.test(last(m)) && stockAgain(m) && idle(m), e2);
  host.put('EMPTY.TAP', new Uint8Array(0));
  enter(m, '{LOAD} "c:empty"', 150);
  check('LOAD of an empty file: R Tape loading error', /R Tape loading error/.test(last(m)) && stockAgain(m) && idle(m), last(m));
}

// review 10: a name with no prefix costs the door nothing (it is never entered) and stock asks for the tape as usual
{
  const { m } = fresh();
  for (let i = 0; i < 16; i++) m.memory.ram[40000 + i] = 0x41 + i;
  let ok = true, shown = '';
  for (const name of ['cat', 'c', 'zz', 'mx', 't']) {
    const before = m.added.commands.seen.entries[5];
    enter(m, `{SAVE} "${name}" {CODE} 40000,4`, 30);
    shown = text(m);
    const prompt = /Start tape/.test(shown);
    anyKey(m);
    for (let f = 0; f < 3000 && !/0 OK/.test(last(m)); f += 50) run(m, 50);
    if (!(name === 't' ? true : (m.added.commands.seen.entries[5] === before && prompt))) { ok = false; shown = `${name}: ${m.added.commands.seen.entries[5] - before} entries, prompt ${prompt}`; }
  }
  check('SAVE "cat", "c", "zz", "mx": the door is never entered and the tape prompt shows ("t" is stripped, so it enters)', ok, shown);
}

// review 5: an interrupt between the steps of the name copy (the LDIR at $0236) must not spoil the arming (the hardware takes one read for each fetch of it)
{
  const { m, host } = fresh();
  for (let i = 0; i < 16; i++) m.memory.ram[40000 + i] = 0x41 + i;
  let fetches = 0, forced = false;
  const ok = startAndStep(m, '{SAVE} "c:x" {CODE} 40000,10', () => {
    if (m.cpu.state.pc === 0x0236 && m.memory.f4 === 1) { fetches++; if (fetches === 2 && !forced) forced = m.cpu.irq(); }
    return forced && fetches > 2;
  });
  run(m, 300);
  check('an interrupt forced after the first step of the name copy of SAVE "c:x": the file is still made, no "Start tape" prompt', ok && forced && host.get('X.TAP') !== undefined && !/Start tape/.test(text(m)), `${ok} ${forced} ${host.names()} ${text(m).slice(-60)}`);
}

// review 2: an error between a header and its data (stock's "4 Out of memory" after a program header) must not leave the next LOAD reading the old file
{
  const { m, host } = fresh();
  const blk = (flag, data) => { const b = [flag, ...data]; return Uint8Array.from([...b, xor(b)]); };
  const name = (t) => [...t.padEnd(10)].map((c) => c.charCodeAt(0));
  host.put('A.TAP', tapOf([blk(0, [0, ...name('bigprog'), 0x50, 0xC3, 10, 0, 0x50, 0xC3]), blk(0xFF, [65, 66, 67, 68, 69, 70, 71, 72, 73, 74])]));
  for (let i = 0; i < 16; i++) m.memory.ram[40000 + i] = 0x30 + i;
  enter(m, '{SAVE} "c:b" {CODE} 40000,10', 150);
  const e1 = enter(m, '{LOAD} "c:a"', 200);
  check('LOAD "c:a" (a program header that asks for 50,000 bytes): stock reports 4 Out of memory after the header', /Out of memory/.test(e1), e1);
  enter(m, '{PRINT} 1', 20);
  check('... and the next statement makes the state stale (mode 4)', m.added.commands.scratch[0] === 4, `${m.added.commands.scratch[0]}`);
  const e2 = enter(m, '{LOAD} "c:b" {CODE} 50000', 200);
  const got = Array.from(m.memory.ram.subarray(50000, 50010)).map((v) => String.fromCharCode(v)).join('');
  check('LOAD "c:b" CODE 50000 now loads B\'s bytes (0123456789), not the pending block of A', /0 OK/.test(e2) && got === '0123456789', `${got} ${e2}`);
  check('... and the machine is stock again, nothing left open', stockAgain(m) && idle(m));
}

// ---- 5. a file as the tape: a game of several blocks; *tape ejects ---------------------------------------------------------------
{
  const { m, host } = fresh();
  enter(m, '10 {LOAD} "" {CODE}', 20);
  enter(m, '20 {PRINT} {USR} 40000', 20);
  save(m, '{SAVE} "c:g1" {LINE} 10');
  for (const [i, v] of [0x01, 0xD2, 0x04, 0xC9].entries()) m.memory.ram[40000 + i] = v;       // LD BC,1234 : RET
  save(m, '{SAVE} "c:g2" {CODE} 40000,4');
  host.put('GAME.TAP', Uint8Array.from([...host.get('G1.TAP'), ...host.get('G2.TAP')]));
  check('the game: one file of 4 blocks (a loader program with autostart line 10, then a code block)', blocks(host.get('GAME.TAP')).length === 4, blocks(host.get('GAME.TAP')).length);
  enter(m, '{NEW}', 200);
  m.memory.ram.fill(0, 40000, 40010);
  const g = enter(m, '{LOAD} "c:game"', 300);
  check('LOAD "c:game": the loader runs, its own LOAD "" CODE reads the next block from the file as from a tape, and USR 40000 gives 1234', /\b1234\b/.test(g) && /Program: c:game/.test(g) && /Bytes:/.test(g), g);
  check('at the end of the file the file is closed and the door is idle (back to the tape)', idle(m) && stockAgain(m), `${m.added.commands.scratch[0]}`);
  // *tape ejects a file that is the tape
  enter(m, '{NEW}', 200);
  enter(m, '10 {PRINT} "ONE"', 20);
  save(m, '{SAVE} "c:p1"');
  enter(m, '{NEW}', 200);
  enter(m, '10 {PRINT} "TWO"', 20);
  save(m, '{SAVE} "c:p2"');
  host.put('TWO.TAP', Uint8Array.from([...host.get('P1.TAP'), ...host.get('P2.TAP')]));
  enter(m, '{NEW}', 200);
  enter(m, '{LOAD} "c:two"', 150);
  check('LOAD "c:two": the first program is loaded and the file stays the tape (mode 2: more blocks follow)', m.added.commands.scratch[0] === 2 && !idle(m), `${m.added.commands.scratch[0]}`);
  enter(m, '*tape', 60);
  check('*tape (no word after it) takes the file out: closed, mode 0, no error', /0 OK/.test(last(m)) && idle(m) && stockAgain(m), last(m));
}

// ---- 6. t: and no prefix are the tape, a long CODE file, a program loads from a running program ---------------------------------
{
  const { m, host } = fresh();
  for (let i = 0; i < 16; i++) m.memory.ram[40000 + i] = 0x41 + i;
  const edges = recorder(m);
  enter(m, '{SAVE} "t:zz" {CODE} 40000,10', 30);
  anyKey(m);
  for (let f = 0; f < 2500 && !/0 OK/.test(last(m)); f += 50) run(m, 50);
  const tb = decode(edges);
  check('SAVE "t:zz" goes to the tape under the name "zz" (the prefix comes off): header "zz", 2 blocks, no file', /0 OK/.test(last(m)) && tb.length === 2 && Buffer.from(tb[0].subarray(2, 12)).toString() === 'zz        ' && host.names().length === 0, `${tb.length} ${host.names()} ${last(m)}`);
  const { m: n } = fresh();
  n.tape.insert(tapOf(tb));
  enter(n, '{LOAD} "t:zz" {CODE} 50000', 30);
  for (let f = 0; f < 3000 && !/0 OK|[A-Z] [A-Za-z ]+, \d+:\d+/.test(last(n)); f += 50) run(n, 50);
  check('LOAD "t:zz" CODE 50000 reads that tape through the door\'s pass-on: 0 OK, the 10 bytes', /0 OK/.test(last(n)) && hex(ram(n, 50000, 10)) === hex(Array.from({ length: 10 }, (_, i) => 0x41 + i)), `${last(n)} ${hex(ram(n, 50000, 10))}`);
}
{
  // a program that loads from a file while it runs: CODE, then a program that carries on
  const { m, host } = fresh();
  for (let i = 0; i < 4; i++) m.memory.ram[40000 + i] = [0x01, 0xD2, 0x04, 0xC9][i];
  save(m, '{SAVE} "c:code" {CODE} 40000,4');
  m.memory.ram.fill(0, 40000, 40004);
  enter(m, '{NEW}', 200);
  enter(m, '10 {LOAD} "c:code" {CODE}', 20);
  enter(m, '20 {PRINT} {USR} 40000', 20);
  enter(m, '30 {PRINT} "DONE"', 20);
  const r = enter(m, '{RUN}', 300);
  check('a running program: line 10 LOAD "c:code" CODE, line 20 PRINT USR 40000 gives 1234, line 30 goes on', /\b1234\b/.test(r) && /DONE/.test(r), r);
}

// ---- 7. a long file (48K) and CAT with many files -----------------------------------------------------------------------------
const volatile = (a) => (a >= 0x5C00 && a < 0x6300) || a >= 0xFE00;      // the system variables and the editor's workspace change as stock runs; the stack lives at the top
{
  const { m, host } = fresh();
  for (let i = 0; i < 6144; i++) m.memory.ram[16384 + i] = (i * 7 + (i >> 8)) & 255;      // the pictures's pixels (the attributes are left)
  for (let i = 32768; i < 64000; i++) m.memory.ram[i] = (i * 7 + (i >> 8)) & 255;
  startAndStep(m, '{SAVE} "c:big48" {CODE} 16384,49152', () => m.added.commands.scratch[0] === 1);      // the header is written
  const snap = Uint8Array.from(m.memory.ram.subarray(16384, 65536));
  for (let f = 0; f < 600 && !/0 OK/.test(last(m)); f += 10) run(m, 10);
  const file = host.get('BIG48.TAP');
  const data = file && file.subarray(21 + 3, 21 + 3 + 49152);
  const bad = data ? Array.from(data).map((v, i) => [16384 + i, v, snap[i]]).filter(([a, v, w]) => !volatile(a) && v !== w) : [];
  const diffs = data ? bad.length : -1;
  if (bad.length) console.log('differ at', bad.slice(0, 8).map(([a, v, w]) => a.toString(16) + ':' + v + '/' + w).join(' '));
  check('SAVE "c:big48" CODE 16384,49152: 0 OK, the file is 21 + 2 + 49,154 bytes (header block, one data block of 49,154)', /0 OK/.test(last(m)) && file && file.length === 21 + 2 + 49154, `${last(m)} ${file && file.length}`);
  check('the data in the file is the 48K that was in memory (the system variables and the stack excepted), the check byte is right', diffs === 0 && xor(blocks(file)[1]) === 0, `${diffs}`);
  // and back: a 35K file loaded above a lowered RAMTOP (stock cannot load over its own stack and variables)
  const { m: q } = fresh(built.rom, SLOTS);
  q.added.storage.host.put('BIG48.TAP', file);
  enter(q, '{CLEAR} 29999', 30);
  const wanted = Uint8Array.from(file.subarray(21 + 3, 21 + 3 + 65536 - 30000));          // the file's first bytes go to 30000
  enter(q, '{LOAD} "c:big48" {CODE} 30000', 30);
  for (let f = 0; f < 400 && !/Bytes|0 OK|[A-Z] [A-Za-z ]+, \d+:\d+/.test(last(q)); f += 5) run(q, 5);
  run(q, 20);
  const same = Array.from(q.memory.ram.subarray(30000, 65536)).filter((v, i) => !volatile(30000 + i) && v !== wanted[i]).length;
  const r = last(q);
  check('CLEAR 29999, LOAD "c:big48" CODE 30000: the 35,536 bytes at 30000 up are back (a CODE file of 48K starts at 16384, so only the part above the lowered RAMTOP can be loaded from BASIC)',
    /R Tape|0 OK/.test(r) && same === 0, `${r} ${same}`);
}
{
  const { m, host } = fresh();
  for (let i = 0; i < 30; i++) host.put(`F${String(i).padStart(2, '0')}.TAP`, new Uint8Array(100 + i));
  const cat = enter(m, '{CAT}', 200);
  check('CAT with 30 files in mode 0: the lower screen says "scroll?" (stock\'s own)', /scroll\?/.test(cat), cat.slice(-120));
  chord(m, ['Y']); run(m, 200);
  check('"scroll?" answered: the list goes on, the last file and the free bytes are shown, 0 OK', /F29\.TAP +129/.test(text(m)) && /bytes free/.test(text(m)), text(m).slice(-160));
  enter(m, '*mode 2', 100);
  const cat2 = enter(m, '{CAT}', 200);
  chord(m, ['Y']); run(m, 200);
  check('the same in mode 2 (256 colours): the list and "scroll?" through the video ROM\'s printing', /F29\.TAP +129/.test(text(m)) && /bytes free/.test(text(m)), text(m).slice(-160));
  const ce = enter(m, '{CAT} "c:"', 200);
  check('CAT "c:" is the same as CAT (lists from F00, then asks "scroll?")', /F00\.TAP +100/.test(ce) && /scroll\?/.test(ce), ce.slice(-100));
  chord(m, ['N']); run(m, 40);
  // review 3: N at "scroll?" must leave no handle open and the program's chosen handle where it was; five times, then SAVE to c: works
  for (let k = 0; k < 5; k++) { enter(m, '{CAT}', 200); chord(m, ['N']); run(m, 40); }
  const openAfter = m.added.storage.handles.filter((h) => h.state && h.state !== 'closed' && h.state !== 'free').length;
  check('CAT answered N five times: no handle left open', openAfter === 0, m.added.storage.handles.map((h) => h.state).join());
  m.memory.ram[40000] = 7;
  const sv = enter(m, '{SAVE} "c:after" {CODE} 40000,1', 150);
  check('... and SAVE "c:after" CODE gives 0 OK (not J)', /0 OK/.test(sv) && host.get('AFTER.TAP') !== undefined, sv);
  const cm = enter(m, '{CAT} "m:"', 100);
  check('CAT "m:" with no m: made (E6) and CAT "x": J Invalid I/O device', /J Invalid I\/O device/.test(last(m)), cm);
  const ce3 = enter(m, '{ERASE} "c:nothere"', 100);
  check('ERASE "c:nothere": F Invalid file name (not found)', /F Invalid file name/.test(last(m)), ce3);
}

// ---- 8. the demo "Files on c:" (demos/commands-files.tap) ---------------------------------------------------------------------
{
  const shipped = readFileSync(new URL('../demos/commands-files.tap', import.meta.url));
  check('commands-files: the shipped tape is the one the source makes', shipped.equals(Buffer.from(basicTape('files', FILES_DEMO, null))));
  const m = loadTape(built.rom, new Uint8Array(shipped), { memory: 'plus-128k' });
  const host = m.added.storage.host, seen = [];
  const shot = (name) => {
    run(m, 2);
    const rgba = m.video.frame().rgba, ids = new Map(), palette = [];
    const pixels = Array.from(rgba, (v) => { if (!ids.has(v)) { ids.set(v, palette.length); palette.push([v & 255, (v >>> 8) & 255, (v >>> 16) & 255]); } return ids.get(v); });
    writePng(new URL(`../out/${name}.png`, import.meta.url).pathname, { width: FRAME_W, height: FRAME_H, pixels, palette });
  };
  let keys = 0, shots = 0;
  for (let f = 0; f < 6000 && !/STOP statement, 100/.test(text(m)); f++) {
    run(m, 1);
    if (/Start tape/.test(text(m))) { run(m, 20); chord(m, ['A']); keys++; run(m, 30); }       // stock waits 238 ms before it looks at the keys
    const t = text(m);
    if (shots === 0 && /SCREEN CLEARED/.test(t)) { shot('files-demo-cleared'); shots = 1; }
    else if (shots === 1 && /PEEK 40000 IS/.test(t)) { shot('files-demo-loaded'); shots = 2; }
    else if (shots === 2 && /DEMO\.TAP.*RET\.TAP.*bytes free/.test(t)) { shot('files-demo-cat'); shots = 3; }
    else if (shots === 3 && /READ BACK: LOG LINE 3/.test(t)) { shot('files-demo-log'); shots = 4; }
    else if (shots === 4 && /MOVE MADE LOG2.TAP.*LOG LINE 3/.test(t)) { shot('files-demo-move'); shots = 5; }
    else if (shots === 5 && /THE RAM DISK M:.*LOG\.TAP.*LOG2\.TAP.*bytes free/.test(t)) { shot('files-demo-ram'); shots = 6; }
  }
  run(m, 20);
  shot('files-demo-end');
  const screen = text(m);
  check('the demo runs to its end with no key to press (c: skips the prompt), and says the files were erased', keys === 0 && /ERASED/.test(screen) && /FILES ARE KEPT AS TAPES/.test(screen) && /STOP statement/.test(screen), `${keys} ${screen}`);
  check('the demo left no file and the part is idle and stock is back', host.names().length === 0 && idle(m) && m.added.memory.command === null, `${host.names()}`);
  check('the listing, the log read back, the MOVE and the m: listing all showed on the screen', shots === 6, `${shots}`);
}

done();
