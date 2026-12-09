// Step N3: the link between machines ("n:") typed with real keys on two and three machines in one program, with the page's
// own hosts (app/link-host.js) over a pretend network that can lose blocks. docs/NETWORK_PLAN.md section 2.
//                                                                                                  node tests/link.mjs
"use strict";
import { buildCommands } from '../rom-ext/commands-build.mjs';
import { machineFor, PRESETS } from '../core/config.js';
import { createWebHost } from '../app/web-host.js';
import { createLinkHost, createNetHost, unpack, TYPE, TEXT_ROOM } from '../app/link-host.js';
import { createMemoryDisk } from '../core/storage-part.js';
import { PENDING } from '../core/net-part.js';
import { createPretendLan } from './net-lib.mjs';
import { run, chord, type, text, hold, release, videoRom } from './commands-lib.mjs';
import { ENTER } from './rom-compare/keymap.mjs';
import { checker, homeRom, exRom, screenText } from './lib.mjs';

const { check, done } = checker();
const rom = buildCommands(homeRom).rom;
const SHOW = process.argv.includes('--show');
const TIMES = { retryMs: 40, tries: 5, fullMs: 15, listMs: 40, claimMs: 15 };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const turn = () => new Promise((resolve) => setImmediate(resolve));
async function runA(m, frames) { for (let i = 0; i < frames; i++) { run(m, 1); await turn(); } }
const last = (s) => s.split(' | ').at(-1);
const OK = /^0 OK/;
const look = (title, m) => { if (SHOW) console.log(`--- ${title}\n${screenText(m).join('\n').replace(/\n+$/, '')}\n---`); };
// All the machines go on: a program that waits for another needs the other to run.
const frame = (m) => { run(m, 1); for (const s of everyone) if (s.m !== m) run(s.m, 1); };
// A machine that has something to say: its report line is there. Real time passes for the timers between the frames.
const reported = (m) => /^[0-9A-Z] .*, \d+:\d+$/.test(last(text(m)));
async function enter(m, line, most = 1500) {
  type(m, line);
  chord(m, ENTER);
  for (let f = 0; f < most; f++) {
    frame(m);
    if (f > 3 && reported(m)) break;
    await (f % 4 ? turn() : sleep(2));
  }
  await sleep(5);
  return text(m);
}
// The line is typed and left running.
async function start(m, line, frames = 30) { type(m, line); chord(m, ENTER); for (let f = 0; f < frames; f++) { frame(m); await sleep(1); } }
async function finish(m, most = 600) { for (let f = 0; f < most && !reported(m); f++) { frame(m); await sleep(1); } await sleep(5); return text(m); }
async function press(m, keys, most = 200) {
  hold(m, keys);
  for (let f = 0; f < most && !/BREAK/.test(text(m)); f++) { frame(m); await turn(); }
  release(m);
  await runA(m, 10);
  return text(m);
}
const brk = (m) => press(m, ['CS', 'SPACE']);

const everyone = [];
async function station(lan, { on = true, times = TIMES, disk = createMemoryDisk() } = {}) {
  const port = lan.transport();
  const link = createLinkHost({ transport: port, ...times });
  const net = createNetHost(createWebHost({ fetch: async () => new Response('', { status: 404 }) }), link);
  const m = machineFor({ ...PRESETS[0].slots, memory: 'plus-128k' }, { home: homeRom, ex: exRom, video: videoRom }, { commandRom: rom, storageHost: disk, netHost: net });
  run(m, 200); chord(m, ENTER); run(m, 20);
  net.setOn(on);                                    // after the boot, which holds up the timers
  if (on) await sleep(times.claimMs * 4);
  const s = { m, link, net, disk, port };
  everyone.push(s);
  return s;
}
const leaveAll = () => { for (const s of everyone.splice(0)) { s.link.close(); s.port.leave(); } };
const handlesOpen = (s) => s.m.added.net.handles.filter((h) => h.state !== 'closed').length;
const code = (m, at, n) => Array.from({ length: n }, (_, i) => m.bus.peek(at + i));
const poke = (m, at, bytes) => bytes.forEach((v, i) => m.bus.cpuBus.write(at + i, v));
const lines = (m) => screenText(m).filter(Boolean);

{ // The owner's lines: sent before the other side asks.
  const lan = createPretendLan();
  const a = await station(lan), b = await station(lan);
  check('the first machine is number 1, the second 2', a.link.number() === 1 && b.link.number() === 2, `${a.link.number()} ${b.link.number()}`);
  let s = await enter(a.m, '{OPEN #}4,"n:2": {PRINT} #4;"HELLO": {CLOSE #}4');
  check('machine 1: OPEN #4,"n:2": PRINT #4;"HELLO": CLOSE #4 is 0 OK', OK.test(last(s)), s);
  look('the sender', a.m);
  s = await enter(b.m, '{OPEN #}4,"n:1": {INPUT} #4;{LINE} a$: {PRINT} a$');
  check('machine 2, typed afterwards: INPUT #4;LINE a$: PRINT a$ shows HELLO', lines(b.m).includes('HELLO') && OK.test(last(s)), s);
  look('the receiver', b.m);
  s = await enter(b.m, '{INPUT} #4;{LINE} a$');
  check('the next INPUT # reads the end mark: 8 End of file', /^8 End of file/.test(last(s)), s);
  check('... which is used up: the mailbox holds nothing', b.link.held.every((h) => !h.lines && !h.program), JSON.stringify(b.link.held));
  await start(b.m, '{INPUT} #4;{LINE} b$: {PRINT} "got ";b$');
  check('after it INPUT # waits for more', !reported(b.m), text(b.m));
  await enter(a.m, '{OPEN #}5,"n:2": {PRINT} #5;"again","and"; "more"');
  s = await finish(b.m);
  check('... and gets the next line when it comes (a comma of PRINT is a space)', /got again andmore/.test(s), s);
  // Both ways on one stream, quotes and keywords and all.
  await enter(b.m, '{PRINT} #4;"say ""yes"" to ";{CHR$} 144;{CHR$} 16;"x"');
  s = await enter(a.m, '{INPUT} #5;{LINE} r$: {PRINT} r$;"/";{LEN} r$;"/";{CODE} r$(14 {TO} )');
  check('both ways on one stream: quotes stay, a graphic stays, a colour code is "?"', /say "yes" to .*\?x\/16\/144/.test(s), s);
  await enter(a.m, '{CLOSE #}5');
  await enter(b.m, '{CLOSE #}4');
  check('closed: nothing left open on either', handlesOpen(a) === 0 && handlesOpen(b) === 0, `${handlesOpen(a)} ${handlesOpen(b)}`);
  s = await enter(a.m, '{OPEN #}4,"n:2": {PRINT} #4;"A";: {CLOSE #}4');
  s = await enter(b.m, '{OPEN #}4,"n:1": {INPUT} #4;{LINE} a$');
  check('the end mark left by the earlier CLOSE #5 is read in its place', /^8 End of file/.test(last(s)), s);
  s = await enter(b.m, '{INPUT} #4;{LINE} a$: {PRINT} "[";a$;"]"');
  check('a line with no end goes at CLOSE', /\[A\]/.test(s), s);
  // $D4 put back.
  a.m.added.net.write(0xD4, 2);
  await enter(a.m, '{CAT} "n:"');
  check('$D4 is the program\'s again after the link words', a.m.added.net.read(0xD4) === 2);
  leaveAll();
}
{ // Who is there, and numbers.
  const lan = createPretendLan();
  const a = await station(lan), b = await station(lan), c = await station(lan);
  let s = await enter(a.m, '{CAT} "n:"');
  check('CAT "n:": this machine and the others', /n:1 +this machine \| n:2 \| n:3 \| 0 OK/.test(s), s);
  look('CAT', a.m);
  s = await enter(b.m, '{FORMAT} "n:";12');
  check('FORMAT "n:";12 takes the number', OK.test(last(s)) && b.link.number() === 12, `${s} ${b.link.number()}`);
  s = await enter(c.m, '{FORMAT} "n:";12');
  check('... a taken number is J', /^J /.test(last(s)) && c.link.number() === 3, `${s} ${c.link.number()}`);
  for (const n of [0, 65, 300]) check(`FORMAT "n:";${n}: B Integer out of range`, /^B Integer/.test(last(await enter(c.m, `{FORMAT} "n:";${n}`))));
  s = await enter(a.m, '{CAT} "n:"');
  check('CAT shows the new number', /n:1 +this machine \| n:3 \| n:12 /.test(s), s);
  b.net.reset();
  await sleep(80);
  check('a reset gives a chosen number up', b.link.number() === 2, b.link.number());
  leaveAll();
}
{ // Two machines claiming at once: one gives way.
  const lan = createPretendLan();
  const hosts = [lan.transport(), lan.transport()].map((transport) => createLinkHost({ transport, ...TIMES }));
  for (const h of hosts) h.setOn(true);
  await sleep(150);
  const numbers = hosts.map((h) => h.number()).sort();
  check('two switched on in the same moment end up as 1 and 2, the lower id keeping 1', String(numbers) === '1,2' && hosts.find((h) => h.number() === 1).id === Math.min(...hosts.map((h) => h.id)), String(numbers));
  for (const h of hosts) h.close();
}
{ // Nobody there; BREAK; an error half way through a line.
  const lan = createPretendLan();
  const a = await station(lan), b = await station(lan);
  let s = await enter(a.m, '{OPEN #}4,"n:9"');
  check('OPEN does not look whether the machine is there', OK.test(last(s)), s);
  const before = Date.now();
  s = await enter(a.m, '{PRINT} #4;"x"');
  check('... PRINT # to a number nobody has: J, after all the tries', /^J /.test(last(s)) && Date.now() - before >= TIMES.retryMs * TIMES.tries - 20, `${s} ${Date.now() - before}`);
  s = await enter(a.m, '{CLOSE #}4');
  check('... and CLOSE is 0 OK', OK.test(last(s)) && handlesOpen(a) === 0, s);
  s = await enter(a.m, '{OPEN #}5,"n:9": {PRINT} #5;"X";: {CLOSE #}5');
  check('CLOSE # whose last line is not delivered: J, and the stream is still open', /^J /.test(last(s)) && handlesOpen(a) === 1, s);
  s = await enter(a.m, '{OPEN #}6,"n:9": {CLOSE #}6');
  check('... another OPEN meanwhile takes another handle, and closing it leaves the first', OK.test(last(s)) && handlesOpen(a) === 1, s);
  s = await enter(a.m, '{CLOSE #}5');
  check('... CLOSE # again closes it without a word', OK.test(last(s)) && handlesOpen(a) === 0, s);
  await enter(a.m, '{OPEN #}5,"n:9": {PRINT} #5;"X";');
  await start(a.m, '{CLOSE #}5', 3);
  s = await brk(a.m);
  check('BREAK while CLOSE # waits: D', /D BREAK/.test(s), s);
  s = await enter(a.m, '{CLOSE #}5');
  check('... and CLOSE # again closes it', OK.test(last(s)) && handlesOpen(a) === 0, s);
  await enter(a.m, '{OPEN #}5,"n:2": {PRINT} #5;"said"');
  await enter(a.m, '{OPEN #}6,"n:2"');
  b.net.setOn(false);
  s = await enter(a.m, '{CLOSE #}5');
  check('CLOSE # whose end mark is not delivered: J', /^J /.test(last(s)) && handlesOpen(a) === 2, s);
  s = await enter(a.m, '{CLOSE #}5');
  check('... again: 0 OK', OK.test(last(s)) && handlesOpen(a) === 1, s);
  a.net.setOn(false);
  s = await enter(a.m, '{CLOSE #}6');
  check('a stream that sent nothing closes with the network off', OK.test(last(s)) && handlesOpen(a) === 0, s);
  a.net.setOn(true);                                  // one at a time: 1, then 2
  await sleep(100);
  b.net.setOn(true);
  await sleep(100);
  for (const bad of ['"n:65"', '"n:x"', '"n:123"']) check(`OPEN #4,${bad}: J`, /^J /.test(last(await enter(a.m, `{OPEN #}4,${bad}`))));
  await enter(a.m, '{OPEN #}4,"n:2"');
  await enter(a.m, '{PRINT} #4;"AB";: {PRINT} 1/0');
  await enter(a.m, '{PRINT} #4;"CD"');
  s = await enter(b.m, '{OPEN #}4,"n:1": {INPUT} #4;{LINE} a$: {PRINT} "[";a$;"]"');
  check('an error half way through a line: what was written of it is not sent', /\[CD\]/.test(s), s);
  await enter(a.m, '{PRINT} #4;"EF";');
  await enter(a.m, '{PRINT} #4;"GH"');
  s = await enter(b.m, '{INPUT} #4;{LINE} a$: {PRINT} "[";a$;"]"');
  check('... while a line made by two PRINTs is one line', /\[EFGH\]/.test(s), s);
  await start(b.m, '{INPUT} #4;{LINE} z$');
  s = await brk(b.m);
  check('BREAK while INPUT # waits: D, and the stream stays', /D BREAK/.test(s) && handlesOpen(b) === 1, s);
  await enter(a.m, '{PRINT} #4;"after"');
  s = await enter(b.m, '{INPUT} #4;{LINE} z$: {PRINT} "[";z$;"]"');
  check('... nothing was taken from the mailbox meanwhile', /\[after\]/.test(s), s);
  leaveAll();
}
{ // Full: that sender waits until room is made; BREAK ends it; others are not held up.
  const lan = createPretendLan();
  const a = await station(lan), b = await station(lan), c = await station(lan);
  await enter(a.m, '10 {OPEN #}4,"n:2": {FOR} i=1 {TO} 6: {PRINT} #4;{STR$} i;a$: {NEXT} i: {PRINT} "sent"');
  await enter(a.m, '{DIM} a$(999)');
  await start(a.m, '{GO TO} 10');
  for (let f = 0; f < 3000 && !a.m.added.net.host.waiting(a.m.added.net.handles[0].link); f++) { run(a.m, 1); await sleep(1); }
  const held = b.link.held[0];
  check('the sender of more than 4 KB waits', !reported(a.m) && held.bytes <= TEXT_ROOM && held.lines === 4 && a.m.added.net.handles[0].tx === 'send', JSON.stringify([b.link.held, text(a.m)]));
  check('... the status says WAITING', (a.m.added.net.read(0xD1) & 0x10) !== 0 || (await sleep(20), (a.m.added.net.read(0xD1) & 0x10) !== 0));
  let s = await enter(c.m, '{OPEN #}4,"n:2": {PRINT} #4;"from c"');
  check('... another sender is not held up', OK.test(last(s)), s);
  await enter(b.m, '10 {OPEN #}4,"n:1": {FOR} i=1 {TO} 6: {INPUT} #4;{LINE} a$: {PRINT} a$( {TO} 1);: {NEXT} i');
  s = await enter(b.m, '{RUN}');
  check('the reader takes all six, in order', /123456/.test(s), s);
  s = await finish(a.m);
  check('... and the sender goes on', /sent/.test(s) && OK.test(last(s)), s);
  await enter(a.m, '{CLOSE #}4');
  await start(a.m, '{GO TO} 10', 600);
  s = await brk(a.m);
  check('BREAK while the other end is full: D', /D BREAK/.test(s), s);
  leaveAll();
}
{ // SAVE and LOAD: a program, bytes, an array, a screen; VERIFY and MERGE.
  const lan = createPretendLan();
  const a = await station(lan), b = await station(lan);
  await enter(a.m, '10 {PRINT} "I came from 1"');
  let s = await enter(a.m, '{SAVE} "n:2" {LINE} 10');
  check('SAVE "n:2" LINE 10: 0 OK, no "Start tape"', OK.test(last(s)) && !/Start tape/.test(s) && b.link.held[0].program > 20, `${s} ${JSON.stringify(b.link.held)}`);
  s = await enter(b.m, '{LOAD} "n:1"');
  check('LOAD "n:1" on 2 loads it and runs it from line 10', /I came from 1/.test(s), s);
  look('LOAD', b.m);
  check('... and uses it up', !b.link.held[0].program && handlesOpen(b) === 0, JSON.stringify(b.link.held));
  await start(b.m, '{LOAD} "n:1"');
  check('LOAD before anything is sent waits', !reported(b.m) && !/BREAK/.test(text(b.m)), text(b.m));
  await enter(a.m, '{SAVE} "n:2"');
  s = await finish(b.m);
  check('... and loads it when it comes', OK.test(last(s)), s);
  await start(b.m, '{LOAD} "n:1"');
  s = await press(b.m, ['SPACE']);
  check('SPACE ends the wait: D', /D BREAK/.test(s) && handlesOpen(b) === 0, s);
  const bytes = Array.from({ length: 3000 }, (_, i) => (i * 13 + 5) & 0xFF);
  poke(a.m, 40000, bytes);
  await enter(a.m, '{SAVE} "n:2" {CODE} 40000,3000');
  s = await enter(b.m, '{LOAD} "n:1" {CODE} 45000');
  check('CODE: 3,000 bytes, every one the same', OK.test(last(s)) && String(code(b.m, 45000, 3000)) === String(bytes), s);
  await enter(a.m, '{SAVE} "n:2" {CODE} 40000,3000');
  s = await enter(b.m, '{VERIFY} "n:1" {CODE} 45000');
  check('VERIFY: the same is 0 OK', OK.test(last(s)), s);
  await enter(a.m, '{SAVE} "n:2" {CODE} 40000,3000');
  poke(b.m, 45100, [0]);
  s = await enter(b.m, '{VERIFY} "n:1" {CODE} 45000');
  check('... a difference is R', /^R Tape loading/.test(last(s)), s);
  await enter(a.m, '{DIM} n(3): {LET} n(2)=42: {SAVE} "n:2" {DATA} n()');
  s = await enter(b.m, '{LOAD} "n:1" {DATA} m(): {PRINT} m(2)');
  check('DATA: an array arrives', /42/.test(s), s);
  await enter(a.m, '{CLS} : {PRINT} {AT} 0,0;"PICTURE": {SAVE} "n:2" {SCREEN$}');
  s = await enter(b.m, '{LOAD} "n:1" {SCREEN$}');
  check('SCREEN$: the picture arrives', /PICTURE/.test(s), s);
  await enter(b.m, '{NEW}');
  await sleep(20);
  await enter(a.m, '{SAVE} "n:2"');
  await enter(b.m, '20 {PRINT} "here before"');
  s = await enter(b.m, '{MERGE} "n:1"');
  s = await enter(b.m, '{LIST}');
  check('MERGE puts the two together', /10 PRINT +"I came from 1"/.test(s) && /20 PRINT +"here before"/.test(s), s);
  s = await enter(a.m, '{SAVE} "n:9"');
  check('SAVE to a number nobody has: J', /^J /.test(last(s)) && handlesOpen(a) === 0, s);
  s = await enter(a.m, '{SAVE} "n:0"');
  check('SAVE "n:0": J', /^J /.test(last(s)), s);
  s = await enter(b.m, '{LOAD} "n:0"');
  check('LOAD "n:0": J', /^J /.test(last(s)), s);
  s = await enter(a.m, '{SAVE} "n:"');
  check('SAVE "n:": J', /^J /.test(last(s)), s);
  s = await enter(a.m, '*save "n:2" screen');
  check('*save screen "n:": J', /^J /.test(last(s)), s);
  // Files on c: still work after all this.
  s = await enter(a.m, '{SAVE} "c:after": {VERIFY} "c:after"');
  check('SAVE and VERIFY on c: are as before', OK.test(last(s)) && a.disk.get('AFTER.TAP')?.length > 20, s);
  leaveAll();
}
{ // MOVE a whole program file with two parts: the loader's own LOAD "" gets the second.
  const lan = createPretendLan();
  const a = await station(lan), b = await station(lan);
  poke(a.m, 40000, [1, 2, 3, 4, 5, 6, 7, 8]);
  await enter(a.m, '10 {LOAD} "" {CODE} : {PRINT} "both parts ";{PEEK} 40007');
  await enter(a.m, '{SAVE} "c:game" {LINE} 10');
  await enter(a.m, '{SAVE} "c:part2" {CODE} 40000,8');
  const whole = [...a.disk.get('GAME.TAP'), ...a.disk.get('PART2.TAP')];
  a.disk.put('GAME.TAP', Uint8Array.from(whole));
  let s = await enter(a.m, '{MOVE} "c:game" {TO} "n:2"');
  check('MOVE "c:game" TO "n:2": 0 OK, the whole file', OK.test(last(s)) && b.link.held[0].program === whole.length, `${s} ${JSON.stringify(b.link.held)}`);
  s = await enter(b.m, '{LOAD} "n:1"');
  check('LOAD "n:1": the program runs and its LOAD "" CODE takes the second part', /both parts 8/.test(s) && handlesOpen(b) === 0, s);
  const big = Uint8Array.from({ length: 50000 }, (_, i) => (i * 7 + (i >> 8)) & 0xFF);
  a.disk.put('BIG.TAP', big);
  s = await enter(a.m, '{MOVE} "c:big" {TO} "n:2"', 4000);
  check('50,000 bytes cross in blocks and arrive whole', OK.test(last(s)) && b.link.held[0].program === 50000, `${s} ${JSON.stringify(b.link.held)}`);
  a.disk.put('HUGE.TAP', new Uint8Array(70000));
  s = await enter(a.m, '{MOVE} "c:huge" {TO} "n:2"', 4000);
  check('over 64 KB: 4 Out of memory, and the one there stays', /^4 Out of memory/.test(last(s)) && b.link.held[0].program === 50000, `${s} ${JSON.stringify(b.link.held)}`);
  for (const line of ['{MOVE} "c:game" {TO} "n:0"', '{MOVE} "n:1" {TO} "c:x"', '{MOVE} #2 {TO} "n:2"', '{MOVE} "w:a.example/x" {TO} "n:2"', '{ERASE} "n:x"', '{MOVE} "c:game" {TO} "n:"']) {
    check(`${line}: J`, /^J /.test(last(await enter(a.m, line))));
  }
  s = await enter(a.m, '{MOVE} "c:nothere" {TO} "n:2"');
  check('MOVE of a file that is not there: F', /^F /.test(last(s)) && handlesOpen(a) === 0, s);
  check('nothing left open', handlesOpen(a) === 0 && a.disk.openFiles === 0);
  leaveAll();
}
{ // Lost blocks, repeats, BREAK in mid-send, the sender restarted.
  const lan = createPretendLan();
  const a = await station(lan), b = await station(lan);
  const typeOf = (p) => unpack(p)?.type;
  let n = 0;
  lan.lose = (p) => [TYPE.text, TYPE.program, TYPE.end, TYPE.taken].includes(typeOf(p)) && ++n % 3 === 0;
  const bytes = Array.from({ length: 5000 }, (_, i) => (i * 29) & 0xFF);
  poke(a.m, 40000, bytes);
  let s = await enter(a.m, '{SAVE} "n:2" {CODE} 40000,5000', 4000);
  check('every third block or answer lost: SAVE is still 0 OK', OK.test(last(s)), s);
  s = await enter(b.m, '{LOAD} "n:1" {CODE} 45000');
  check('... and the bytes are right', OK.test(last(s)) && String(code(b.m, 45000, 5000)) === String(bytes), s);
  // The answer lost once: the line is sent again and kept once.
  let lost = 0;
  lan.lose = (p) => typeOf(p) === TYPE.taken && lost++ === 0;
  s = await enter(a.m, '{OPEN #}4,"n:2": {PRINT} #4;"once"');
  check('an answer lost: sent again, kept once', OK.test(last(s)) && b.link.held[0].lines === 1 && lan.sent.filter((p) => typeOf(p) === TYPE.text).length >= 2, `${s} ${JSON.stringify(b.link.held)}`);
  // BREAK while a program is half way.
  lan.lose = (p) => typeOf(p) === TYPE.program && unpack(p).block >= 2;
  await start(a.m, '{SAVE} "n:2" {CODE} 40000,5000', 20);
  check('half a program is not seen by the reader', b.link.held[0].partial === 2048 && !b.link.held[0].program, JSON.stringify(b.link.held));
  s = await press(a.m, ['SPACE']);
  await sleep(30);
  check('BREAK in mid-send: D, and the half is dropped at the other end too', /D BREAK/.test(s) && b.link.held[0].partial === 0 && handlesOpen(a) === 1, `${s} ${JSON.stringify(b.link.held)}`);
  lan.lose = () => false;
  // The sender is switched off and on: a new machine, the same number.
  a.link.close(); a.port.leave();
  const a2 = await station(lan);
  check('a restarted sender takes number 1 again', a2.link.number() === 1, a2.link.number());
  await enter(a2.m, '{OPEN #}4,"n:2": {PRINT} #4;"back"');
  s = await enter(b.m, '{OPEN #}4,"n:1": {INPUT} #4;{LINE} a$: {INPUT} #4;{LINE} b$: {PRINT} a$;" ";b$');
  check('what it sent before and after are both read, in order', /once back/.test(s), s);
  leaveAll();
}
{ // To all.
  const lan = createPretendLan();
  const a = await station(lan), b = await station(lan), c = await station(lan);
  let s = await enter(a.m, '{OPEN #}4,"n:0": {PRINT} #4;"to all": {CLOSE #}4');
  check('PRINT # to n:0 does not wait', OK.test(last(s)), s);
  for (const [who, st] of [['2', b], ['3', c]]) {
    s = await enter(st.m, '{OPEN #}4,"n:0": {INPUT} #4;{LINE} a$: {PRINT} a$');
    check(`machine ${who} reads it from n:0`, /to all/.test(s), s);
  }
  check('... with no end mark', b.link.held[0].lines === 0, JSON.stringify(b.link.held));
  await enter(a.m, '{OPEN #}5,"n:2": {PRINT} #5;"for 2"');
  await start(b.m, '{INPUT} #4;{LINE} a$');
  check('n:0 reads only what was sent to all', !reported(b.m), text(b.m));
  await brk(b.m);
  s = await enter(b.m, '{OPEN #}5,"n:1": {INPUT} #5;{LINE} a$: {PRINT} a$');
  check('... the other line is machine 1\'s', /for 2/.test(s), s);
  leaveAll();
}
// A transport whose deliveries to one side can be held back and given later.
function holdingLan() {
  const ports = [];
  return () => {
    let fn = () => {};
    const port = { held: null,
      post(p) { for (const o of ports) if (o !== port) { const copy = p.slice(); if (o.held) o.held.push(copy); else setImmediate(() => o.give(copy)); } },
      listen(f) { fn = f; }, give(p) { fn(p); } };
    ports.push(port);
    return port;
  };
}
const pair = async (make) => {
  const ends = [make(), make()], hosts = ends.map((transport) => createLinkHost({ transport, ...TIMES }));
  for (const h of hosts) { h.setOn(true); await sleep(60); }
  return { ends, hosts };
};
const sendLine = async (h, link, words) => {
  for (const c of `${words}\r`) h.push(link, c.charCodeAt(0));
  h.send(link);
  for (let i = 0; i < 200 && typeof h.sent(link) === 'symbol'; i++) await sleep(5);
  return h.sent(link);
};
const readLines = (h, link) => {
  let all = '';
  for (;;) { const r = h.receive(link, 256); if (!(r instanceof Uint8Array)) return all; all += String.fromCharCode(...r); }
};
{ // Lines to all have a room of their own: unread, they never make an addressed line wait.
  const { hosts: [a, b] } = await pair(holdingLan());
  const all = a.link(0, false);
  for (let i = 0; i < 60; i++) await sendLine(a, all, `${i}`.padEnd(100, '.'));
  check('60 unread lines to all: only the newest are kept, in their own room', b.held[0].shouts <= 32 && b.held[0].shouts > 5 && b.held[0].bytes === 0, JSON.stringify(b.held));
  check('... and a line to this machine is taken at once', await sendLine(a, a.link(2, false), 'direct') === true);
  check('... read apart from them', readLines(b, b.link(1, false)) === 'direct\r');
  const shouted = readLines(b, b.link(0, false)).split('\r').filter(Boolean);
  check('n:0 reads the newest, the oldest gone', parseInt(shouted.at(-1), 10) === 59 && parseInt(shouted[0], 10) > 40, shouted.map((l) => parseInt(l, 10)).join());
  a.close(); b.close();
}
{ // A late copy of an earlier message is not stored again.
  const { ends: [, pb], hosts: [a, b] } = await pair(holdingLan());
  const link = a.link(2, false);
  await sendLine(a, link, 'ONE');
  pb.held = [];
  const two = sendLine(a, link, 'TWO');
  await sleep(10);
  const late = pb.held;
  pb.held = null;
  await two;
  await sendLine(a, link, 'THREE');
  for (const p of late) pb.give(p);
  await sleep(30);
  const got = readLines(b, b.link(1, false));
  check('a late copy of an earlier line is answered and not stored twice', late.length > 0 && got === 'ONE\rTWO\rTHREE\r', JSON.stringify(got));
  a.close(); b.close();
}
{ // One number, two machines: the one that has had it a while keeps it, whatever the ids.
  const make = holdingLan();
  const old = createLinkHost({ transport: make(), id: 900, ...TIMES });
  old.setOn(true);
  await sleep(80);
  const port = make();
  let lost = 0;
  const give = port.give;
  port.give = (p) => { if (!(unpack(p).type === TYPE.here && lost++ === 0)) give(p); };      // the answer to its question is lost
  const newcomer = createLinkHost({ transport: port, id: 5, ...TIMES });
  newcomer.setOn(true);
  await sleep(150);
  check('a newcomer that missed the answer gives way: the one that had the number keeps it, though its id is the higher',
    lost >= 2 && old.number() === 1 && newcomer.number() === 2, `${lost} ${old.number()} ${newcomer.number()}`);
  old.close(); newcomer.close();
}
{ // Five senders: the one heard longest ago gives up its room.
  const lan = createPretendLan();
  const hub = createLinkHost({ transport: lan.transport(), ...TIMES });
  hub.setOn(true);
  await sleep(50);
  const senders = [];
  for (let i = 0; i < 5; i++) {
    const h = createLinkHost({ transport: lan.transport(), ...TIMES });
    h.setOn(true);
    await sleep(50);
    const link = h.link(1, false);
    h.push(link, 65 + i); h.push(link, 13); h.send(link);
    await sleep(30);
    senders.push(h);
  }
  check('four rooms: the fifth sender takes the oldest', hub.held.length === 4 && String(hub.held.map((h) => h.from).sort()) === '3,4,5,6', JSON.stringify(hub.held));
  hub.close(); for (const h of senders) h.close();
}
{ // The switch, NEW and reset.
  const lan = createPretendLan();
  const a = await station(lan), b = await station(lan);
  await enter(a.m, '{OPEN #}4,"n:2": {PRINT} #4;"kept"');
  await enter(b.m, '{NEW}');
  await sleep(30);
  check('NEW keeps the mailbox', b.link.held[0]?.lines === 1, JSON.stringify(b.link.held));
  b.net.reset();
  check('reset empties it', b.link.held.length === 0 && b.link.number() === 2);
  await enter(a.m, '{PRINT} #4;"more"');
  b.net.setOn(false);
  check('network off empties it and gives the number up', b.link.held.length === 0 && b.link.number() === 0);
  for (const line of ['{CAT} "n:"', '{OPEN #}4,"n:1"', '{SAVE} "n:1"', '{LOAD} "n:1"', '{FORMAT} "n:";3']) {
    const s = await enter(b.m, line);
    check(`off: ${line} is J`, /^J /.test(last(s)), s);
  }
  const s = await enter(a.m, '{PRINT} #4;"x"');
  check('... and the sender finds nobody: J', /^J /.test(last(s)), s);
  leaveAll();
}
{ // Step S1 (docs/STEP_S_PLAN.md): INKEY$ #n does not wait. PRINT #, CLOSE # and INPUT # straight after an empty one.
  const lan = createPretendLan();
  const a = await station(lan), b = await station(lan);
  await enter(a.m, '{OPEN #}4,"n:2"');
  await enter(b.m, '{OPEN #}4,"n:1"');
  const ask = '{LET} k$={INKEY$} #4: {PRINT} "[";k$;"]";{LEN} k$';
  let s = await enter(b.m, ask);
  check('INKEY$ #4 with nothing sent: "" at once', /\[\]0/.test(s) && OK.test(last(s)), s);
  look('empty INKEY$ #4', b.m);
  s = await enter(b.m, `${ask}: {PRINT} #4;"yo": {PRINT} "sent"`);
  check('PRINT #4 straight after an empty INKEY$ #4: sent, 0 OK', /sent/.test(s) && OK.test(last(s)), s);
  s = await enter(a.m, '{INPUT} #4;{LINE} r$: {PRINT} "=";r$');
  check('... and it arrives', /=yo/.test(s), s);
  s = await enter(b.m, `{PRINT} #4;"ha";: ${ask}: {PRINT} #4;"lf";: ${ask}: {PRINT} #4;"!"`);
  check('a half-written line is not lost by an empty INKEY$ #4', OK.test(last(s)), s);
  s = await enter(a.m, '{INPUT} #4;{LINE} r$: {PRINT} "=";r$');
  check('... the whole line arrives', /=half!/.test(s), s);
  await enter(b.m, '10 {LET} k$={INKEY$} #4: {IF} k$="" {THEN} {GO TO} 10');
  await enter(b.m, '20 {PRINT} {CODE} k$;".";: {IF} {CODE} k${<>}13 {THEN} {GO TO} 10');
  await start(b.m, '{RUN}');
  check('a loop on INKEY$ #4 goes on running', !reported(b.m), text(b.m));
  await enter(a.m, '{PRINT} #4;"HI"');
  s = await finish(b.m);
  check('... and takes H, I and ENTER, one a call', /72\.73\.13\./.test(s) && OK.test(last(s)), s);
  look('INKEY$ loop', b.m);
  // A part that answers late: nothing for the first 40 looks although the line is there.
  const real = b.net.receive;
  let late = 40;
  b.net.receive = (link, n) => (late-- > 0 ? PENDING : real(link, n));
  await enter(a.m, '{PRINT} #4;"K"');
  s = await enter(b.m, '{CLS} : {RUN}');
  check('a part that answers late: the loop still gets the line', /75\.13\./.test(s) && OK.test(last(s)) && late <= 0, `${s} ${late}`);
  late = 1e9;
  s = await enter(b.m, `${ask}: {PRINT} #4;"during"`);
  check('PRINT #4 while the part has not answered: 0 OK', OK.test(last(s)), s);
  s = await enter(b.m, `${ask}: {CLOSE #}4`);
  check('CLOSE #4 straight after an empty INKEY$ #4: 0 OK, the handle free', OK.test(last(s)) && handlesOpen(b) === 0, `${s} ${handlesOpen(b)}`);
  b.net.receive = real;
  // INPUT # still waits, also after an empty INKEY$ #; an end mark read by INKEY$ # gives "".
  await enter(a.m, '{INPUT} #4;{LINE} r$: {INPUT} #4;{LINE} r$');
  await enter(b.m, '{NEW}');
  await enter(b.m, '{OPEN #}4,"n:1"');
  await start(b.m, `${ask}: {INPUT} #4;{LINE} w$: {PRINT} "got ";w$`);
  check('INPUT #4 after an empty INKEY$ #4 waits', !reported(b.m), text(b.m));
  await enter(a.m, '{PRINT} #4;"now": {CLOSE #}4');
  s = await finish(b.m);
  check('... and gets the line', /got now/.test(s) && OK.test(last(s)), s);
  s = await enter(b.m, `{PAUSE} 20: ${ask}`);
  check('INKEY$ #4 reading the end mark: ""', /\[\]0/.test(s) && OK.test(last(s)), s);
  s = await enter(b.m, `${ask}: {PRINT} #4;"x";`);
  check('... and PRINT #4 after it does not wait', OK.test(last(s)), s);
  leaveAll();
}
{ // INKEY$ # after ON ERR trapped an error inside INPUT # (FLAGX stays set), and MOVE from a stream waits as before.
  const lan = createPretendLan();
  const a = await station(lan), b = await station(lan);
  await enter(a.m, '{OPEN #}4,"n:2": {PRINT} #4;"one": {CLOSE #}4');
  await enter(b.m, '5 {ON ERR} {GO TO} 100');
  await enter(b.m, '10 {OPEN #}4,"n:1": {INPUT} #4;{LINE} a$: {INPUT} #4;{LINE} a$');
  await enter(b.m, '100 {ON ERR} {RESET} : {LET} k$={INKEY$} #4: {PRINT} "after[";k$;"]"');
  let s = await enter(b.m, '{RUN}');
  check('INKEY$ #4 after ON ERR trapped 8 End of file: "" at once', /after\[\]/.test(s) && OK.test(last(s)), s);
  await enter(b.m, '{NEW}');
  await enter(b.m, '{OPEN #}4,"n:1"');
  await start(b.m, '{MOVE} #4 {TO} #2');
  check('MOVE #4 TO #2 waits', !reported(b.m), text(b.m));
  await enter(a.m, '{OPEN #}4,"n:2": {PRINT} #4;"moved"');
  for (let f = 0; f < 200; f++) { frame(b.m); await sleep(1); }
  s = await brk(b.m);
  check('... shows what comes, and BREAK stops it: D', /moved/.test(s) && /D BREAK/.test(s), s);
  s = await enter(b.m, '{PRINT} #4;"after break"');
  check('... PRINT #4 then works', OK.test(last(s)), s);
  leaveAll();
}
{ // LPRINT to another machine: OPEN #3,"n:2".
  const lan = createPretendLan();
  const a = await station(lan), b = await station(lan);
  let s = await enter(a.m, '{OPEN #}3,"n:2": {LPRINT} "by lprint": {CLOSE #}3: {LPRINT} "paper"');
  check('OPEN #3,"n:2": LPRINT: CLOSE #3, then LPRINT to paper: 0 OK', OK.test(last(s)), s);
  s = await enter(b.m, '{OPEN #}4,"n:1": {INPUT} #4;{LINE} a$: {PRINT} "=";a$');
  check('... the other machine reads the line', /=by lprint/.test(s), s);
  leaveAll();
}
{ // Speed: what one empty INKEY$ #4 costs.
  const lan = createPretendLan();
  const a = await station(lan);
  await enter(a.m, '{OPEN #}4,"n:2"');
  const timed = async (expr) => {
    await enter(a.m, `10 {FOR} i=1 {TO} 200: {LET} k$=${expr}: {NEXT} i: {POKE} 60000,1`);
    a.m.memory.ram[60000] = 0;
    type(a.m, '{RUN}'); chord(a.m, ENTER);
    let n = 12;
    while (a.m.memory.ram[60000] !== 1 && n < 3000) { run(a.m, 1); n++; }
    return n;
  };
  const withStream = await timed('{INKEY$} #4'), plain = await timed('""');
  check('200 empty INKEY$ #4 finish', withStream < 3000, String(withStream));
  console.log(`  one empty INKEY$ #4: about ${((withStream - plain) * 1000 / 60.1145 / 200).toFixed(1)} ms over LET k$=""`);
  leaveAll();
}
done();
