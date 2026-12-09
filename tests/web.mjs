// Step N2: the web ("w:") typed with real keys, with the page's own host (app/web-host.js) over a PRETEND fetch: OPEN #,
// INPUT #, MOVE, J for the other words, the switch, every refused form of address, and the limits. No test reaches the
// real internet. docs/NETWORK_PLAN.md sections 1, 3 and 4.                                          node tests/web.mjs
"use strict";
import { buildCommands } from '../rom-ext/commands-build.mjs';
import { machineFor, PRESETS } from '../core/config.js';
import { createWebHost, webUrl, MOST_BYTES } from '../app/web-host.js';
import { PENDING, NET_ERROR } from '../core/net-part.js';
import { createMemoryDisk } from '../core/storage-part.js';
import { createDiskHost } from '../app/disk-host.js';
import { createPretendWeb } from './net-lib.mjs';
import { run, chord, type, text, hold, release, videoRom } from './commands-lib.mjs';
import { ENTER } from './rom-compare/keymap.mjs';
import { checker, homeRom, exRom, screenText } from './lib.mjs';

const { check, done } = checker();
const rom = buildCommands(homeRom).rom;
const SHOW = process.argv.includes('--show');               // print the screens, to look at

// ---- the pretend internet: a fetch that never leaves this program --------------------------------------------------
const HELLO = 'HELLO FROM THE WEB\nSECOND LINE\r\nTHIRD';
const big = Uint8Array.from({ length: 5000 }, (_, i) => (i * 11 + (i >> 8)) & 0xFF);
const asked = [];
const SITE = {
  'https://pretend.example/hello.txt': () => new Response(HELLO),
  'https://pretend.example/big.bin': () => new Response(big),
  'https://pretend.example/gone': () => new Response('', { status: 410 }),
  'https://pretend.example/broken': () => new Response('', { status: 500 }),
  'https://pretend.example/empty204': () => new Response(null, { status: 204 }),
  'https://pretend.example/huge': () => new Response(new Uint8Array(MOST_BYTES + 1)),
  'https://pretend.example/most': () => new Response(new Uint8Array(MOST_BYTES)),
  // never answers; a real fetch ends when its signal says so
  'https://pretend.example/never': (signal) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')))),
  // one piece, then silence
  'https://pretend.example/stall': () => new Response(new ReadableStream({ start(c) { c.enqueue(new Uint8Array(10)); } })),
};
async function pretendFetch(url, options) {
  asked.push({ url, options });
  const page = SITE[url];
  return page ? page(options.signal) : new Response('', { status: 404 });
}
const turn = () => new Promise((resolve) => setImmediate(resolve));
async function runA(m, frames) { for (let i = 0; i < frames; i++) { run(m, 1); await turn(); } }
async function enter(m, line, frames = 80) { type(m, line); chord(m, ENTER); await runA(m, frames); return text(m); }
const lines = (m) => screenText(m).filter(Boolean);
const look = (title, m) => { if (SHOW) console.log(`--- ${title}\n${screenText(m).join('\n').replace(/\n+$/, '')}\n---`); };
const last = (s) => s.split(' | ').at(-1);
const OK = /^0 OK/;

function fresh({ on = true, storage = createMemoryDisk(), ...options } = {}) {
  const web = createWebHost({ fetch: pretendFetch, ...options });
  web.setOn(on);
  const m = machineFor({ ...PRESETS[0].slots, memory: 'plus-128k' }, { home: homeRom, ex: exRom, video: videoRom }, { commandRom: rom, storageHost: storage, netHost: web });
  run(m, 200); chord(m, ENTER); run(m, 20);
  return { m, web, disk: storage };
}
// CAPS SHIFT + SPACE until the report is up (a key still down afterwards would clear it).
async function breakIt(m) {
  hold(m, ['CS', 'SPACE']);
  for (let f = 0; f < 100 && !/BREAK/.test(text(m)); f++) await runA(m, 1);
  release(m);
  await runA(m, 20);
}
const openHandles = (m) => m.added.net.handles.filter((h) => h.state !== 'closed').length;

{ // The owner's lines, typed one at a time.
  const { m, web } = fresh();
  let s = await enter(m, '{OPEN #}4,"w:pretend.example/hello.txt"');
  check('OPEN #4,"w:pretend.example/hello.txt": 0 OK', OK.test(last(s)), s);
  check('... one GET of https://, no cookies, no referrer, redirects refused, nothing cached',
    asked.at(-1).url === 'https://pretend.example/hello.txt' && asked.at(-1).options.method === 'GET' && asked.at(-1).options.credentials === 'omit'
    && asked.at(-1).options.referrerPolicy === 'no-referrer' && asked.at(-1).options.redirect === 'error' && asked.at(-1).options.cache === 'no-store', JSON.stringify(asked.at(-1)));
  await enter(m, '{INPUT} #4;a$');
  s = await enter(m, '{PRINT} a$');
  check('INPUT #4;a$: PRINT a$ shows the first line', lines(m).includes('HELLO FROM THE WEB'), s);
  look('the first line', m);
  await enter(m, '{INPUT} #4;b$'); await enter(m, '{INPUT} #4;c$');
  s = await enter(m, '{PRINT} b$\'c$');
  check('... then SECOND LINE (CR LF) and THIRD (no end of line)', /SECOND LINE \| THIRD/.test(s), s);
  s = await enter(m, '{INPUT} #4;d$');
  check('... then 8 End of file', /8 End of file/.test(s), s);
  look('the end', m);
  s = await enter(m, '{CLOSE #}4');
  check('CLOSE #4: 0 OK, nothing left open', OK.test(last(s)) && openHandles(m) === 0 && web.open === 0, `${s} ${web.open}`);
  s = await enter(m, '{MOVE} "w:pretend.example/hello.txt" {TO} "c:hello"');
  check('MOVE "w:..." TO "c:hello": 0 OK', OK.test(last(s)), s);
}
{ // A program, the address in a variable, and MOVE to each kind of place: byte for byte.
  const { m, web, disk } = fresh();
  await enter(m, '10 {OPEN #}4,"w:pretend.example/hello.txt"');
  await enter(m, '20 {INPUT} #4;a$: {PRINT} a$: {GO TO} 20');
  const s = await enter(m, '{RUN}', 200);
  check('a program reads every line and ends with 8', /HELLO FROM THE WEB \| SECOND LINE \| THIRD \| 8 End of file/.test(s), s);
  look('the program', m);
  await enter(m, '{CLOSE #}4');
  await enter(m, '{LET} u$="w:pretend.example/big.bin"');
  let r = await enter(m, '{MOVE} u$ {TO} "c:big"', 200);
  const got = disk.get('BIG.TAP');
  check('MOVE u$ TO "c:big": 5,000 bytes, every one the same', OK.test(last(r)) && got?.length === 5000 && got.every((v, i) => v === big[i]), `${r} ${got?.length}`);
  await enter(m, '{MOVE} "w:pretend.example/hello.txt" {TO} "c:h"', 100);
  check('MOVE changes nothing (LF and CR LF stay)', String.fromCharCode(...disk.get('H.TAP')) === HELLO, JSON.stringify(disk.get('H.TAP')));
  await enter(m, '{FORMAT} "m:";64');
  r = await enter(m, '{MOVE} u$ {TO} "m:big"', 200);
  r = await enter(m, '{CAT} "m:"');
  check('MOVE to m:', /BIG.TAP +5000/.test(r), r);
  r = await enter(m, '{MOVE} "w:pretend.example/hello.txt" {TO} #2', 120);
  check('MOVE to #2 puts the text on the screen', /HELLO FROM THE WEB/.test(r), r);
  look('MOVE to #2', m);
  await enter(m, '{OPEN #}5,"c:viastr"');
  await enter(m, '{MOVE} "w:pretend.example/hello.txt" {TO} #5', 200);
  await enter(m, '{CLOSE #}5');
  check('MOVE to a file stream: the same bytes', String.fromCharCode(...(disk.get('VIASTR.TAP') ?? [])) === HELLO, JSON.stringify(disk.get('VIASTR.TAP')));
  r = await enter(m, '{CLOSE #}4: {MOVE} "w:pretend.example/nothing" {TO} "c:h"');
  check('a page that is not there: F, and the file of that name is left alone', /F Invalid file name/.test(r) && disk.get('H.TAP').length === HELLO.length, r);
  check('no handle left open, no request left at the host, no storage file open', openHandles(m) === 0 && web.open === 0 && disk.openFiles === 0, `${openHandles(m)} ${web.open} ${disk.openFiles}`);
}
{ // MOVE from a web stream, and what stops a MOVE before or after it asks.
  const { m, web, disk } = fresh();
  await enter(m, '{OPEN #}4,"w:pretend.example/hello.txt"');
  await enter(m, '{MOVE} #4 {TO} "c:text"', 200);
  check('MOVE #4 TO "c:text" takes the stream as INPUT # reads it', String.fromCharCode(...(disk.get('TEXT.TAP') ?? [])) === 'HELLO FROM THE WEB\rSECOND LINE\rTHIRD\r', JSON.stringify(disk.get('TEXT.TAP')));
  await enter(m, '{CLOSE #}4');
  const tried = asked.length;
  let s = await enter(m, '{MOVE} "w:pretend.example/hello.txt" {TO} #9');
  check('MOVE to a closed stream: O, nothing asked', /Invalid stream/.test(s) && asked.length === tried, s);
  disk.setMedia(false);
  s = await enter(m, '{MOVE} "w:pretend.example/hello.txt" {TO} "c:x"');
  check('MOVE with no card: J, the web handle is freed', /^J /.test(last(s)) && openHandles(m) === 0 && web.open === 0, s);
}
{ // A host that sends a file bit by bit (the page's does not): BREAK and a failure in the middle.
  const slow = createPretendWeb({ 'a.example/s': 'ONE\n'.repeat(200) }, { stallAfter: 1, piece: 2 });
  const disk = createMemoryDisk();
  const m = machineFor({ ...PRESETS[0].slots }, { home: homeRom, ex: exRom, video: videoRom }, { commandRom: rom, storageHost: disk, netHost: slow });
  run(m, 200); chord(m, ENTER); run(m, 20);
  await enter(m, '{OPEN #}4,"w:a.example/s"');
  type(m, '{INPUT} #4;a$'); chord(m, ENTER); await runA(m, 60);
  check('INPUT # waits while nothing has come', openHandles(m) === 1 && !/OK|BREAK/.test(text(m)), text(m));
  await breakIt(m);
  check('... BREAK is D and the stream stays open', /D BREAK/.test(text(m)) && openHandles(m) === 1, text(m));
  await enter(m, '{CLOSE #}4');
  check('... CLOSE # ends it at the host', openHandles(m) === 0 && slow.log.live.size === 0);
  type(m, '{MOVE} "w:a.example/s" {TO} "c:s"'); chord(m, ENTER); await runA(m, 60);
  await breakIt(m);
  check('BREAK while MOVE waits for the next piece: D, nothing left open', /D BREAK/.test(text(m)) && openHandles(m) === 0 && slow.log.live.size === 0 && disk.openFiles === 0, text(m));
  const bad = createPretendWeb({ 'a.example/f': 'x'.repeat(1000) }, { failRead: 3 });
  const disk2 = createMemoryDisk({ 'F.TAP': [1, 2, 3] });
  const m2 = machineFor({ ...PRESETS[0].slots }, { home: homeRom, ex: exRom, video: videoRom }, { commandRom: rom, storageHost: disk2, netHost: bad });
  run(m2, 200); chord(m2, ENTER); run(m2, 20);
  const s = await enter(m2, '{MOVE} "w:a.example/f" {TO} "c:f"', 200);
  check('a failure half way: J, nothing open, the old file of that name is as it was', /^J /.test(last(s)) && String([...disk2.get('F.TAP')]) === '1,2,3' && disk2.openFiles === 0 && bad.log.live.size === 0, `${s} ${disk2.get('F.TAP')?.length}`);
  const t = await enter(m2, '{MOVE} "w:a.example/f" {TO} "c:new"', 200);
  check('... and a file MOVE would have made is not there', /^J /.test(last(t)) && disk2.get('NEW.TAP') === undefined && disk2.openFiles === 0, `${t} ${disk2.names()}`);
}
{ // The switch goes off in the middle of a piece: the zeros read after it never reach a file.
  const web = createPretendWeb({ 'a.example/f': 'x'.repeat(1000) }, { piece: 100 });
  const read = web.read;
  let reads = 0;
  web.read = (...args) => { if (++reads === 3) web.setOn(false); return read(...args); };
  const disk = createMemoryDisk({ 'F.TAP': [9] });
  const m = machineFor({ ...PRESETS[0].slots }, { home: homeRom, ex: exRom, video: videoRom }, { commandRom: rom, storageHost: disk, netHost: web });
  run(m, 200); chord(m, ENTER); run(m, 20);
  const s = await enter(m, '{MOVE} "w:a.example/f" {TO} "c:f"', 200);
  check('switched off during MOVE: J, the old file stays', /^J /.test(last(s)) && String([...disk.get('F.TAP')]) === '9' && web.log.live.size === 0 && disk.openFiles === 0, `${s} ${disk.get('F.TAP')?.length}`);
}
{ // Text mode and INPUT #n;LINE: quotes stay, TAB is a space, control bytes cannot colour or move anything.
  SITE['https://pretend.example/ctl.txt'] = () => new Response(Uint8Array.from([...'say "hi"\tthere', '\x10', ...'x\x00y\n"\n', 'e', 'n', 'd'].join(''), (c) => c.charCodeAt(0)));
  const { m } = fresh();
  await enter(m, '{OPEN #}4,"w:pretend.example/ctl.txt"');
  await enter(m, '{INPUT} #4;{LINE} a$'); await enter(m, '{INPUT} #4;{LINE} b$'); await enter(m, '{INPUT} #4;{LINE} c$');
  const s = await enter(m, '{PRINT} a$\'b$\'c$\'{LEN} a$');
  check('INPUT #4;LINE: a quote line, TAB as a space, byte 16 and byte 0 as "?"', s.includes('say "hi" there?x?y | " | end | 18'), s);
  look('control bytes', m);
}
{ // The switch off and on again between two looks: what was open is still stopped.
  const { m, web } = fresh();
  await enter(m, '{OPEN #}4,"w:pretend.example/hello.txt"');
  web.setOn(false); web.setOn(true);
  const s = await enter(m, '{INPUT} #4;{LINE} a$');
  check('off and on again at once: the bytes already received are not readable (J)', /^J /.test(last(s)), s);
}
{ // ON ERR around OPEN and INPUT.
  const { m, web } = fresh();
  await enter(m, '10 {ON ERR} {GO TO} 100');
  await enter(m, '20 {OPEN #}4,"w:pretend.example/nothing"');
  await enter(m, '30 {STOP}');
  await enter(m, '100 {ON ERR} {GO TO} 200: {PRINT} "A";{PEEK} 23610: {OPEN #}5,"w:pretend.example/hello.txt"');
  await enter(m, '110 {INPUT} #5;{LINE} a$: {LET} n=n+1: {GO TO} 110');
  await enter(m, '200 {ON ERR} {RESET}: {PRINT} "B";{PEEK} 23610;"C";n: {CLOSE #}5');
  await enter(m, '{LET} n=0');
  const s = await enter(m, '{GO TO} 10', 400);
  check('ON ERR catches the F of OPEN # and the end of INPUT # after three lines, and nothing is left open', /A\d+ \| B\d+C3 \| 0 OK, 200/.test(s) && openHandles(m) === 0 && web.open === 0, s);
  look('ON ERR', m);
}
{ // MOVE into or out of a stream that raises: nothing of MOVE's stays open and the old file stays.
  const disk = createMemoryDisk({ 'OLD.TAP': [7, 7], 'SRC.TAP': [65, 66] });
  const { m, web } = fresh({ storage: disk });
  await enter(m, '{OPEN #}4,"w:pretend.example/hello.txt"');
  let s = await enter(m, '{MOVE} "w:pretend.example/hello.txt" {TO} #4', 150);
  check('MOVE from the web into a web stream: J, and only the stream\'s handle is left', /^J /.test(last(s)) && openHandles(m) === 1 && web.open === 1, `${s} ${openHandles(m)} ${web.open}`);
  s = await enter(m, '{MOVE} "c:src" {TO} #4', 150);
  check('MOVE from a file into a web stream: J, the file is closed', /^J /.test(last(s)) && disk.openFiles === 0, `${s} ${disk.openFiles}`);
  s = await enter(m, '{MOVE} #2 {TO} "c:old"', 150);
  check('MOVE from a stream that cannot be read: J, the old file stays, nothing open', /^J /.test(last(s)) && String([...disk.get('OLD.TAP')]) === '7,7' && disk.openFiles === 0, `${s} ${disk.get('OLD.TAP')}`);
  s = await enter(m, '{MOVE} "c:src" {TO} "c:old"', 150);
  check('... and a MOVE that works replaces it', OK.test(last(s)) && String([...disk.get('OLD.TAP')]) === '65,66', `${s} ${disk.get('OLD.TAP')}`);
}
{ // A deep machine stack (many GO SUBs): MOVE copies byte by byte and stays inside the stack's 512 bytes.
  const { m, disk } = fresh();
  await enter(m, '10 {LET} n=n+1: {IF} n<70 {THEN} {GO SUB} 10');
  await enter(m, '20 {IF} n=70 {THEN} {MOVE} "w:pretend.example/big.bin" {TO} "c:deep": {STOP}');
  await enter(m, '{LET} n=0');
  const below = () => Array.from({ length: 0x100 }, (_, i) => m.bus.peek(0x5F00 + i));
  const before = below();
  const s = await enter(m, '{GO TO} 10', 1500);
  const got = disk.get('DEEP.TAP');
  check('MOVE under 69 GO SUBs: 5,000 bytes right, nothing written under the stack', /STOP/.test(s) && got?.length === 5000 && got.every((v, i) => v === big[i]) && String(below()) === String(before), `${s} ${got?.length}`);
}
{ // The program's chosen handle ($D4) is put back.
  const { m, disk } = fresh();
  const chosenAfter = async (line, frames) => { m.added.net.write(0xD4, 2); const s = await enter(m, line, frames); return [m.added.net.read(0xD4), last(s)]; };
  const got = [];
  for (const line of ['{OPEN #}4,"w:pretend.example/hello.txt"', '{INPUT} #4;{LINE} a$', '{MOVE} "w:pretend.example/hello.txt" {TO} "c:d"', '{MOVE} "w:pretend.example/hello.txt" {TO} #4', '{CLOSE #}4', '{OPEN #}4,"w:pretend.example/nothing"', '{MOVE} "w:pretend.example/nothing" {TO} "c:d"']) got.push(await chosenAfter(line));
  check('$D4 is the program\'s again after OPEN, INPUT, MOVE (done, failed, caught) and CLOSE', got.every(([d4]) => d4 === 2), JSON.stringify(got));
}
{ // No room for the channel record (INSERT's own "4", inside stock, after the fetch): the handle is not left taken.
  // The room is taken away while the machine waits for the page: RAMTOP comes down to just above the calculator's stack.
  let m = null;
  SITE['https://pretend.example/full'] = () => {
    const end = m.bus.peek(23653) + 256 * m.bus.peek(23654) + 20;
    m.bus.cpuBus.write(23730, end & 0xFF); m.bus.cpuBus.write(23731, end >> 8);
    return new Response('X');
  };
  const made = fresh();
  m = made.m;
  const tried = asked.length;
  const s = last(await enter(m, '{OPEN #}4,"w:pretend.example/full"', 150));
  check('OPEN # with no memory for its channel: 4, no handle or request left', /^4 Out of memory/.test(s) && asked.length === tried + 1 && openHandles(m) === 0 && made.web.open === 0, `${s} ${openHandles(m)} ${made.web.open}`);
}
{ // DISCARD in the page's storage host: with a store of its own and with a folder (the Pi's way).
  for (const folder of [false, true]) {
    const kept = new Map([['A.TAP', Uint8Array.of(1, 2)]]);
    const backing = { write: async (n, b) => void kept.set(n, b), remove: async (n) => kept.delete(n),
      ...(folder ? { read: async (n) => kept.get(n) ?? null, list: async () => ({ entries: [...kept].map(([name, b]) => ({ name, size: b.length })), free: 100 }) }
        : { load: async () => [...kept] }) };
    const host = await createDiskHost(backing);
    const a = host.open('A.TAP', 'write'), b = host.open('B.TAP', 'write');
    host.write(a.file, Uint8Array.of(3, 4, 5)); host.write(b.file, Uint8Array.of(6));
    host.discard(a.file); host.discard(b.file);
    const names = (await host.files()).map((e) => `${e.name}:${e.size}`).join();
    check(`discard (${folder ? 'a folder' : 'the browser\'s store'}): the old file stays, the new one is not there, nothing written`,
      names === 'A.TAP:2' && String([...await host.fileBytes('A.TAP')]) === '1,2' && kept.size === 1 && host.openFiles === 0, names);
  }
}
{ // Not found, other answers, size.
  const { m, web, disk } = fresh();
  const say = async (name, frames) => last(await enter(m, `{OPEN #}4,"w:pretend.example/${name}"`, frames));
  check('404: F Invalid file name', /^F Invalid file name/.test(await say('nothing')));
  check('410: F', /^F /.test(await say('gone')));
  check('500: J Invalid I/O device', /^J Invalid I\/O/.test(await say('broken')));
  check('204: J', /^J /.test(await say('empty204')));
  check('over 1 MB: 4 Out of memory', /^4 Out of memory/.test(await say('huge', 150)));
  check('1 MB exactly is taken', OK.test(await say('most', 150)));
  await enter(m, '{CLOSE #}4');
  const s = last(await enter(m, '{MOVE} "w:pretend.example/huge" {TO} "c:huge"', 150));
  check('MOVE of too much: 4, and no file made', /^4 Out of memory/.test(s) && !disk.get('HUGE.TAP'), s);
  check('nothing left open', openHandles(m) === 0 && web.open === 0, `${web.open}`);
}
{ // The words that are J: the web is read only.
  const { m, web } = fresh();
  const tried = asked.length;
  const J = async (line, what = line, frames = 80) => { const s = await enter(m, line, frames); check(`${what}: J`, /^J Invalid I\/O/.test(last(s)), s); };
  await J('{SAVE} "w:a.com"');
  const long = await enter(m, '{SAVE} "w:a.example"');
  check('SAVE with a name over 10 characters is stock\'s own F, as for c:', /^F Invalid file name/.test(last(long)), long);
  await J('{SAVE} "w:x" {CODE} 16384,10');
  await J('{LOAD} "w:a.example"');
  await J('{LOAD} "W:a.example/a.long/name"');
  await J('{VERIFY} "w:x"');
  await J('{MERGE} "w:x"');
  await J('{ERASE} "w:x"');
  await J('{CAT} "w:"');
  await J('{FORMAT} "w:";1');
  await J('{MOVE} "c:x" {TO} "w:a.example/y"');
  await J('{MOVE} "w:pretend.example/hello.txt" {TO} "w:a.example/y"');
  await J('{MOVE} "w:" {TO} "c:y"');
  await J('{MOVE} "w:pretend.example/hello.txt" {TO} "t:y"');
  await J('*save "w:x" screen');
  await J('*load "w:x" screen');
  await J('{OPEN #}4,"w:"');
  check('... none of these asked the web for anything', asked.length === tried, asked.slice(tried).map((a) => a.url).join());
  await enter(m, '{OPEN #}4,"w:pretend.example/hello.txt"');
  await J('{PRINT} #4;"X"');
  await enter(m, '10 {REM}');
  await J('{LIST} #4');
  let s = await enter(m, '{OPEN #}4,"w:pretend.example/hello.txt"');
  check('OPEN on a stream that is in use: stock\'s own error, nothing new asked', !OK.test(last(s)), s);
  await enter(m, '{OPEN #}5,"w:pretend.example/hello.txt"'); await enter(m, '{OPEN #}6,"w:pretend.example/hello.txt"');
  await J('{OPEN #}7,"w:pretend.example/hello.txt"', 'a fourth web stream');
  s = await enter(m, '{MOVE} "w:pretend.example/hello.txt" {TO} "c:four"');
  check('... MOVE still has its own handle with three streams open', OK.test(last(s)), s);
  await enter(m, '{INPUT} #6;a$'); s = await enter(m, '{PRINT} a$');
  check('... and the third stream reads its own file', lines(m).includes('HELLO FROM THE WEB'), s);
  await enter(m, '{CLOSE #}4'); await enter(m, '{CLOSE #}5'); await enter(m, '{CLOSE #}6');
  check('closed: nothing left', openHandles(m) === 0 && web.open === 0, `${openHandles(m)} ${web.open}`);
  await enter(m, '{OPEN #}4,"w:pretend.example/hello.txt"');
  await enter(m, '{NEW}', 120);
  check('NEW closes a web stream', openHandles(m) === 0 && web.open === 0);
  check('... and the stream is closed for BASIC', /Invalid stream/.test(await enter(m, '{INPUT} #4;a$')));
}
{ // The switch.
  const { m, web, disk } = fresh({ on: false });
  const tried = asked.length;
  let s = await enter(m, '{OPEN #}4,"w:pretend.example/hello.txt"');
  check('network off: OPEN # is J', /^J /.test(last(s)), s);
  look('off', m);
  s = await enter(m, '{MOVE} "w:pretend.example/hello.txt" {TO} "c:no"');
  check('... MOVE is J, no file made, nothing asked', /^J /.test(last(s)) && !disk.get('NO.TAP') && asked.length === tried, s);
  web.setOn(true);
  s = await enter(m, '{OPEN #}4,"w:pretend.example/hello.txt"');
  check('switched on: it opens', OK.test(last(s)), s);
  web.setOn(false);
  await runA(m, 2);
  web.setOn(true);
  s = await enter(m, '{INPUT} #4;a$');
  check('what was open when it went off stays stopped: J', /^J /.test(last(s)), s);
  s = await enter(m, '{CLOSE #}4');
  check('... and closes', OK.test(last(s)) && web.open === 0, s);
  const bridge = createWebHost({ fetch: pretendFetch, available: false });
  bridge.setOn(true);
  check('served by the bridge (no web route yet): off whatever the switch says', bridge.status().on === false);
}
{ // Waiting: the machine runs on; BREAK is D; silence and the whole time are J.
  const { m, web } = fresh({ silenceMs: 1e6, totalMs: 1e6 });
  type(m, '{OPEN #}4,"w:pretend.example/never"'); chord(m, ENTER);
  await runA(m, 100);
  check('a site that does not answer: the statement waits', openHandles(m) === 1 && !/OK|Invalid/.test(text(m)), text(m));
  hold(m, ['SPACE']); await runA(m, 20);
  check('SPACE alone does not stop it', openHandles(m) === 1);
  release(m);
  await breakIt(m);
  check('CAPS SHIFT + SPACE: D BREAK, and the fetch is given up', /D BREAK/.test(text(m)) && openHandles(m) === 0 && web.open === 0 && asked.at(-1).options.signal.aborted, `${text(m)} ${web.open}`);
  type(m, '{MOVE} "w:pretend.example/never" {TO} "c:n"'); chord(m, ENTER);
  await runA(m, 60);
  await breakIt(m);
  check('BREAK in MOVE: D, nothing left', /D BREAK/.test(text(m)) && openHandles(m) === 0 && web.open === 0, text(m));
}
for (const [what, name, limits] of [['silence', 'never', { silenceMs: 50 }], ['silence after a first piece', 'stall', { silenceMs: 50 }], ['the whole time', 'stall', { silenceMs: 1e6, totalMs: 50 }]]) {
  const { m, web } = fresh(limits);
  type(m, `{OPEN #}4,"w:pretend.example/${name}"`); chord(m, ENTER);
  await runA(m, 30);
  await new Promise((resolve) => setTimeout(resolve, 150));
  await runA(m, 30);
  check(`${what} runs out: J`, /J Invalid I\/O/.test(text(m)) && openHandles(m) === 0 && web.open === 0, text(m));
}
{ // Every refused form of address (section 4), and what is let through.
  const refused = [
    'a.example:443', 'a.example:80/x', 'user@a.example', '@a.example', 'u:p@a.example', 'a.example.', 'a.example./x', '127.0.0.1.', 'a.example%2e',
    'localhost', 'localhost/x', 'x.localhost', 'LOCALHOST', 'printer.local', 'PC.LAN', 'router.lan/x', 'home.arpa', 'nas.home.arpa',
    'router', 'intranet/x', 'x.localdomain', 'db.internal', 'nas.home', 'wiki.intranet', 'a.corp', 'a.private', 'fritz.box', 'nas.fritz.box', '[::1]', '[2001:db8::1]/x', '[::ffff:127.0.0.1]',
    '127.0.0.1', '127.1', '127.0.1', '2130706433', '0x7f.0.0.1', '0177.0.0.1', '10.1.2.3', '10.1', '172.16.0.1', '172.31.255.255', '192.168.1.1',
    '169.254.169.254', '0.0.0.0', '0.1.2.3', '100.64.0.1', '192.0.0.1', '198.18.0.1', '224.0.0.1', '255.255.255.255',
    'a example', 'a.example/a b', ' a.example', 'a.example\t', 'a.example\r', 'a.example\x00', 'a.example/\x7f', 'a.example/`', 'a.exampl\xe9', 'a.example/\x90',
    'a.example\\x', '\\\\a.example', '/a.example', '//a.example', '', '?x', '#x', '1.2.3.4.5', 'a..%00',
  ];
  const passed = refused.filter((a) => webUrl(a) !== null);
  check(`every refused form is refused (${refused.length})`, passed.length === 0, JSON.stringify(passed.map((a) => [a, webUrl(a)])));
  const fine = { 'a.example': 'https://a.example/', 'A.Example/Path?q=1#f': 'https://a.example/Path?q=1#f', 'raw.githubusercontent.com/x/y/z.txt': 'https://raw.githubusercontent.com/x/y/z.txt',
    '8.8.8.8': 'https://8.8.8.8/', '172.32.0.1/x': 'https://172.32.0.1/x', '172.15.0.1': 'https://172.15.0.1/', '11.0.0.1': 'https://11.0.0.1/',
    'a.example/~u/@x:1.': 'https://a.example/~u/@x:1.', 'localhost.example.com': 'https://localhost.example.com/', 'my.lan.example': 'https://my.lan.example/',
    'box.example': 'https://box.example/', 'myfritz.box': 'https://myfritz.box/', 'internal.example.com': 'https://internal.example.com/' };
  const wrong = Object.entries(fine).filter(([a, url]) => webUrl(a) !== url);
  check('public names and addresses pass, as https', wrong.length === 0, JSON.stringify(wrong.map(([a]) => [a, webUrl(a)])));
  const web = createWebHost({ fetch: pretendFetch });
  web.setOn(true);
  const tried = asked.length;
  const request = web.web('192.168.1.1/admin');
  check('the host refuses before any fetch', web.opened(request)?.error === NET_ERROR.refused && asked.length === tried && web.opened(web.web('pretend.example/hello.txt')) === PENDING);
  web.reset();
  check('reset (another machine) drops every request', web.open === 0);
}
{ // Refused addresses typed: J and nothing asked.
  const { m } = fresh();
  const tried = asked.length;
  for (const line of ['{OPEN #}4,"w:192.168.1.1"', '{OPEN #}4,"w:127.1"', '{OPEN #}4,"w:router.local"', '{OPEN #}4,"w:a.example:8080"', '{OPEN #}4,"w:a b.com"', '{OPEN #}4,"w:a.example/`"']) {
    const s = await enter(m, line);
    check(`${line}: J`, /^J Invalid I\/O/.test(last(s)), s);
  }
  check('... and nothing was asked of the web', asked.length === tried && openHandles(m) === 0);
}
{ // A machine without the storage part reads the web; one without the network part says J.
  const { m } = fresh({ storage: null });
  await enter(m, '{OPEN #}4,"w:pretend.example/hello.txt"');
  await enter(m, '{INPUT} #4;a$');
  const s = await enter(m, '{PRINT} a$');
  check('no storage part: w: still reads', /HELLO FROM THE WEB/.test(s), s);
  const bare = machineFor({ ...PRESETS[0].slots }, { home: homeRom, ex: exRom, video: videoRom }, { commandRom: rom, netHost: null });
  run(bare, 200); chord(bare, ENTER); run(bare, 20);
  const r = await enter(bare, '{OPEN #}4,"w:pretend.example/hello.txt"');
  check('no network part: J', /J Invalid I\/O/.test(r), r);
}
{ // Step S1: INKEY$ #4 on a web stream: a character, or "" at once while nothing has come.
  const { m } = fresh();
  await enter(m, '{OPEN #}4,"w:pretend.example/hello.txt"');
  let s = await enter(m, '{PRINT} {INKEY$} #4;{INKEY$} #4;"."');
  check('INKEY$ #4 twice gives the first two characters', /HE\./.test(s) && OK.test(last(s)), s);
  // A host that gives a web file in pieces (as a Pi's helper might): two bytes, then nothing.
  const slow = createPretendWeb({ 'a.example/s': 'ONE' }, { stallAfter: 1, piece: 2 });
  const part = machineFor({ ...PRESETS[0].slots, memory: 'plus-128k' }, { home: homeRom, ex: exRom, video: videoRom }, { commandRom: rom, netHost: slow });
  run(part, 200); chord(part, ENTER); run(part, 20);
  await enter(part, '{OPEN #}4,"w:a.example/s"');
  s = await enter(part, '{PRINT} {INKEY$} #4;{INKEY$} #4;"[";{LEN} {INKEY$} #4;"]"');
  check('INKEY$ #4 while the rest has not come: "" at once', /ON\[0\]/.test(s) && OK.test(last(s)), s);
}
done();
