// Step N2: the web ("w:") typed with real keys, with the page's own host (app/web-host.js) over a PRETEND fetch: OPEN #,
// INPUT #, MOVE, J for the other words, the switch, every refused form of address, and the limits. No test reaches the
// real internet. docs/NETWORK_PLAN.md sections 1, 3 and 4.                                          node tests/web.mjs
"use strict";
import { buildCommands } from '../rom-ext/commands-build.mjs';
import { machineFor, PRESETS } from '../core/config.js';
import { createWebHost, webUrl, MOST_BYTES } from '../app/web-host.js';
import { PENDING, NET_ERROR } from '../core/net-part.js';
import { createMemoryDisk } from '../core/storage-part.js';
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
  const disk2 = createMemoryDisk();
  const m2 = machineFor({ ...PRESETS[0].slots }, { home: homeRom, ex: exRom, video: videoRom }, { commandRom: rom, storageHost: disk2, netHost: bad });
  run(m2, 200); chord(m2, ENTER); run(m2, 20);
  const s = await enter(m2, '{MOVE} "w:a.example/f" {TO} "c:f"', 200);
  check('a failure half way: J, nothing open (the file holds what came, as MOVE does for any source)', /^J /.test(last(s)) && disk2.get('F.TAP')?.length === 512 && disk2.openFiles === 0 && bad.log.live.size === 0, `${s} ${disk2.get('F.TAP')?.length}`);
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
    'router', 'intranet/x', '[::1]', '[2001:db8::1]/x', '[::ffff:127.0.0.1]',
    '127.0.0.1', '127.1', '127.0.1', '2130706433', '0x7f.0.0.1', '0177.0.0.1', '10.1.2.3', '10.1', '172.16.0.1', '172.31.255.255', '192.168.1.1',
    '169.254.169.254', '0.0.0.0', '0.1.2.3', '100.64.0.1', '192.0.0.1', '198.18.0.1', '224.0.0.1', '255.255.255.255',
    'a example', 'a.example/a b', ' a.example', 'a.example\t', 'a.example\r', 'a.example\x00', 'a.example/\x7f', 'a.example/`', 'a.exampl\xe9', 'a.example/\x90',
    'a.example\\x', '\\\\a.example', '/a.example', '//a.example', '', '?x', '#x', '1.2.3.4.5', 'a..%00',
  ];
  const passed = refused.filter((a) => webUrl(a) !== null);
  check(`every refused form is refused (${refused.length})`, passed.length === 0, JSON.stringify(passed.map((a) => [a, webUrl(a)])));
  const fine = { 'a.example': 'https://a.example/', 'A.Example/Path?q=1#f': 'https://a.example/Path?q=1#f', 'raw.githubusercontent.com/x/y/z.txt': 'https://raw.githubusercontent.com/x/y/z.txt',
    '8.8.8.8': 'https://8.8.8.8/', '172.32.0.1/x': 'https://172.32.0.1/x', '172.15.0.1': 'https://172.15.0.1/', '11.0.0.1': 'https://11.0.0.1/',
    'a.example/~u/@x:1.': 'https://a.example/~u/@x:1.', 'localhost.example.com': 'https://localhost.example.com/', 'my.lan.example': 'https://my.lan.example/' };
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
done();
