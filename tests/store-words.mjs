// *store and *fetch typed with real keys (docs/STORE_FETCH_PLAN.md). The owner's own lines come first. Screens are
// saved in out/store/.      node tests/store-words.mjs
"use strict";
import { readFileSync } from 'node:fs';
import { machine, enter, run, text } from './commands-lib.mjs';
import { save } from './motion-lib.mjs';
import { checker } from './lib.mjs';

const { check, done } = checker();
const rom = new Uint8Array(readFileSync(new URL('../roms/commands.bin', import.meta.url)));
const lab = (slots = {}) => machine(rom, { memory: 'plus-128k', video: 'scld2', ...slots });
const added = (m) => m.added.memory.ram;
const OK = /0 OK/, TWO = /2 Variable not found/, THREE = /3 Subscript wrong/, B = /B Integer out of range/, J = /J Invalid I\/O device/;
const same = (a, b) => Buffer.from(a).equals(Buffer.from(b));
const VARS = 23627;

// The bytes of a variable as stock holds them: kind 'string', 'chars' (a character array) or 'numbers' (a number array).
function bytesOf(m, letter, kind) {
  const ram = m.memory.ram, word = (a) => ram[a] | (ram[a + 1] << 8);
  const code = letter.toLowerCase().charCodeAt(0) & 31, want = { string: 0x40, chars: 0xC0, numbers: 0x80 }[kind];
  for (let at = word(VARS); ram[at] !== 0x80;) {
    const type = ram[at] & 0xE0;
    if (type === want && (ram[at] & 31) === code) {
      if (kind === 'string') return ram.subarray(at + 3, at + 3 + word(at + 1));
      const dims = ram[at + 3];
      return ram.subarray(at + 4 + 2 * dims, at + 3 + word(at + 1));
    }
    if (type === 0x60) at += 6;
    else if (type === 0xE0) at += 19;
    else if (type === 0xA0) { do at++; while (!(ram[at] & 0x80)); at += 6; }
    else at += 3 + word(at + 1);
  }
  return null;
}
// One statement, then: its report, and (if given) added memory's first bytes.
const say = (m, line, frames = 60) => enter(m, line, frames);

{ // the owner's lines, one after another on one machine
  const m = lab();
  const first = say(m, '{DIM} n$(32): {LET} n$="CHARLIE": *store 0,0,n$', 100);
  check('DIM n$(32): LET n$="CHARLIE": *store 0,0,n$ keeps 32 characters in bank 0', OK.test(first) && Buffer.from(added(m).subarray(0, 33)).toString('latin1') === 'CHARLIE'.padEnd(32) + '\0', first);
  const back = say(m, '{LET} n$="": *fetch 0,0,n$: {PRINT} "[";n$;"]"', 100);
  save(m, 'store', 'typed-1-fetched');
  check('LET n$="": *fetch 0,0,n$: PRINT: the name is back', OK.test(back) && back.includes('[CHARLIE '), back);
  const second = say(m, '{LET} n$="DAY": *store 0,32,n$: *fetch 0,0,n$: {PRINT} n$: *fetch 0,32,n$: {PRINT} n$', 100);
  save(m, 'store', 'typed-2-two-records');
  check('a second record at 32: each comes back', OK.test(second) && second.includes('CHARLIE') && second.includes('DAY'), second);
}

{ // each form
  const m = lab();
  const forms = [];
  const send = (line) => { const s = say(m, line, 60); if (!OK.test(s)) forms.push(`${line} -> ${s}`); return s; };
  send('{LET} s$="HELLO": *store 0,0,s$');
  const s = added(m).slice(0, 6);
  send('{LET} s$="-----": *fetch 0,0,s$');
  check('a simple string: its length, and back', Buffer.from(s).toString('latin1') === 'HELLO\0' && Buffer.from(bytesOf(m, 's', 'string')).toString() === 'HELLO', `${s} ${bytesOf(m, 's', 'string')}`);
  added(m).fill(0, 0, 100);
  send('*store 0,0,s$()');
  check('a$() on a simple string is the whole string', Buffer.from(added(m).subarray(0, 6)).toString('latin1') === 'HELLO\0');

  send('{DIM} a$(4,8): {LET} a$(1)="ONE": {LET} a$(3)="THREE": *store 0,100,a$()');
  check('a$(): the whole array, 32 bytes', same(added(m).subarray(100, 132), bytesOf(m, 'a', 'chars')) && added(m)[132] === 0 && Buffer.from(added(m).subarray(116, 121)).toString() === 'THREE');
  added(m).fill(0, 100, 140);
  send('*store 0,100,a$');
  check('a$ on a character array: the whole array', same(added(m).subarray(100, 132), bytesOf(m, 'a', 'chars')) && added(m)[132] === 0);
  added(m).fill(0, 0, 200);
  send('*store 0,0,a$(3)');
  check('a$(i): row i only', Buffer.from(added(m).subarray(0, 9)).toString('latin1') === 'THREE   \0', `${added(m).subarray(0, 9)}`);
  const row = say(m, '*fetch 0,0,a$(2): {PRINT} "[";a$(2);a$(3);"]"', 60);
  save(m, 'store', 'forms-1-rows');
  check('*fetch into a$(2): that row and no other', row.includes('[THREE   THREE   ]') && Buffer.from(bytesOf(m, 'a', 'chars')).toString() === 'ONE     THREE   THREE           ', row);

  added(m).fill(0, 0, 40);
  send('{DIM} c$(5): {LET} c$="VWXYZ": *store 0,0,c$(4)');
  check('a$(i) of one dimension: one character', Buffer.from(added(m).subarray(0, 2)).toString('latin1') === 'Y\0', `${added(m).subarray(0, 3)}`);

  send('{DIM} b(4): {LET} b(1)=11: {LET} b(2)=22: {LET} b(4)=44: *store 0,0,b()');
  check('b(): every element, 20 bytes', same(added(m).subarray(0, 20), bytesOf(m, 'b', 'numbers')));
  const nums = say(m, '{LET} b(1)=0: {LET} b(4)=0: *fetch 0,0,b(): {PRINT} b(1);",";b(4)', 60);
  check('*fetch b(): the numbers are back', nums.includes('11,44'), nums);
  added(m).fill(0, 0, 40);
  send('*store 0,0,b(2)');
  check('b(i) of one dimension: one number', [...added(m).subarray(0, 6)].join() === '0,0,22,0,0,0', `${added(m).subarray(0, 6)}`);
  const one = say(m, '*fetch 0,0,b( 3 ): {PRINT} b(1);",";b(2);",";b(3);",";b(4)', 60);
  check('*fetch b( 3 ): that element only', one.includes('11,22,22,44'), one);
  added(m).fill(0, 0, 40);
  send('*store 0,0,b( )');
  check('b( ) with a space is b()', same(added(m).subarray(0, 20), bytesOf(m, 'b', 'numbers')));

  send('{DIM} d(3,4,5): {LET} d(2,1,1)=7: {LET} d(2,4,5)=9: *store 1,0,d(2)');
  const cube = bytesOf(m, 'd', 'numbers');
  check('a 3-D array: part i of the first dimension, 20 numbers', cube.length === 300 && same(added(m).subarray(8192, 8292), cube.subarray(100, 200)) && added(m)[8292] === 0);
  const three = say(m, '*fetch 1,0,d(3): {PRINT} d(3,1,1);",";d(3,4,5);",";d(2,4,5)', 60);
  check('*fetch into part 3', three.includes('7,9,9'), three);

  added(m).fill(0, 0, 100);
  send('{LET} i=2: *store 0,0,a$(i+1)');
  check('a variable in the subscript', Buffer.from(added(m).subarray(0, 5)).toString() === 'THREE');

  const upper = say(m, '*FETCH 0,0,C$: {PRINT} "[";c$;"]"', 60);
  check('either case, word and variable', upper.includes('[THREE]'), upper);

  send('*fetch 254,65,c$');
  check('*fetch 254,65: the variable is filled with the byte', Buffer.from(bytesOf(m, 'c', 'chars')).toString() === 'AAAAA');
  check('every form above ended 0 OK', forms.length === 0, forms.join(' | '));
}

{ // number, array and FOR b all present; DIM a$ after LET a$
  const m = lab();
  say(m, '{DIM} b(3): {LET} b(2)=5: {LET} b=99: {LET} bb=1', 60);
  const number = say(m, '*store 0,0,b()', 60);
  check('b() with a number b too: the array', OK.test(number) && same(added(m).subarray(0, 15), bytesOf(m, 'b', 'numbers')) && added(m)[15] === 0, number);
  added(m).fill(0, 0, 40);
  const loop = say(m, '{FOR} b=1 {TO} 2: *store 0,0,b(2): {NEXT} b', 80);
  check('and with a FOR b: still the array', OK.test(loop) && [...added(m).subarray(0, 5)].join() === '0,0,5,0,0', loop);
  added(m).fill(0, 50, 80);
  const dim = say(m, '{LET} a$="LONGER THAN SIX": {DIM} a$(6): {LET} a$="WXYZ": *store 0,50,a$', 60);
  check('DIM a$ after LET a$: the array', OK.test(dim) && Buffer.from(added(m).subarray(50, 57)).toString('latin1') === 'WXYZ  \0', dim);
}

{ // reports: stock's own for the same subscript, and a refused statement moves nothing
  const m = lab();
  say(m, '{DIM} b(3): {DIM} a$(3,4): {LET} s$="TEXT": {LET} q=1: {LET} b$="KEEP": *fetch 254,9,b(): *fetch 254,7,a$', 100);
  const stock = [];
  for (const sub of ['0', '-1', '4', '70000']) {
    const own = say(m, `{PRINT} b(${sub})`, 60).split(' | ').pop();
    const ours = say(m, `*store 0,0,b(${sub})`, 60).split(' | ').pop();
    const theirs = say(m, `*fetch 0,0,b(${sub})`, 60).split(' | ').pop();
    stock.push([sub, own.slice(0, 22), ours.slice(0, 22), theirs.slice(0, 22)]);
  }
  check('b(0), b(-1), b(4), b(70000): the report stock gives', stock.every(([, own, ours, theirs]) => own === ours && own === theirs), JSON.stringify(stock));
  const vars = () => [bytesOf(m, 'b', 'numbers'), bytesOf(m, 'a', 'chars'), bytesOf(m, 's', 'string')].map((v) => Buffer.from(v).toString('hex')).join();
  const before = vars();
  for (let i = 0; i < 16384; i++) added(m)[i] = (i * 7) & 255;
  const kept = added(m).slice();
  const bad = [];
  for (const [line, want] of [
    ['*fetch 0,0,z$', TWO], ['*store 0,0,z()', TWO], ['*fetch 0,0,z(1)', TWO], ['*store 0,0,q()', TWO], ['*fetch 0,0,q(1)', TWO],
    ['*fetch 0,0,s$(1)', THREE], ['*store 0,0,s$(0)', THREE], ['*fetch 0,0,a$(4)', THREE], ['*store 0,0,a$(0)', THREE],
    ['*store 254,0,a$', B], ['*fetch 254,256,a$', B], ['*fetch 224,0,a$', B], ['*store 255,16383,a$', B], ['*fetch 0,65536,a$', B], ['*store -1,0,a$', B],
    ['*fetch 15,8185,b()', B], ['*store 15,8185,b()', B],
    ['*fetch 16,0,a$', J], ['*store 16,0,a$', J], ['*fetch 0,0,z$(1)', TWO],
  ]) {
    const screen = say(m, line);
    if (!want.test(screen)) bad.push(`${line} -> ${screen}`);
  }
  save(m, 'store', 'reports-1');
  check('2 not found, 3 subscript, B out of range or past the end, J not fitted', bad.length === 0, bad.join(' | '));
  check('a refused statement moves nothing', vars() === before && same(kept, added(m)));

  const empty = say(m, '{LET} e$="": *store 0,0,e$: *fetch 0,0,e$', 60);
  check('a zero length moves nothing', OK.test(empty) && same(kept, added(m)) && bytesOf(m, 'e', 'string').length === 0, empty);
  check('but the bank is still checked: J', J.test(say(m, '*store 16,0,e$')));
  check('and the address: B', B.test(say(m, '*fetch 255,0,e$')));
  check('*store 254 with a zero length: B', B.test(say(m, '*store 254,0,e$')));
}

{ // in a program: a table, expressions, capitals, a line naming a variable that does not exist yet
  const m = lab();
  say(m, '10 {DIM} n$(32): {FOR} i=1 {TO} 300: {LET} n$="NAME "+{STR$} i: *store 0,(i-1)*32,n$: {NEXT} i', 40);
  say(m, '20 {LET} i=257: *fetch 0,(i-1)*32,n$: {PRINT} "[";n$( {TO} 10);"]": {LET} i=3: *fetch 0,(i-1)*32,n$: {PRINT} n$: {STOP}', 40);
  const listed = say(m, '{LIST}', 80);
  check('stored and listed in capitals', listed.replaceAll(' | ', '').includes('*STORE 0,(i-1)*32,n$') && listed.replaceAll(' | ', '').includes('*FETCH 0,(i-1)*32,n$'), listed);
  say(m, '{RUN}', 0);
  for (let f = 0; f < 6000 && !/STOP statement/.test(text(m)); f += 20) run(m, 20);
  const ran = text(m);
  save(m, 'store', 'program-1-table');
  check('300 records of 32 characters, one fetched from the second bank', ran.includes('[NAME 257  ]') && ran.includes('NAME 3') && /STOP statement/.test(ran), ran);
  const undefinedLine = say(m, '30 *fetch 0,0,y$: *store 0,0,y(1)', 60);
  check('a typed line naming an undefined variable is accepted', !undefinedLine.includes('?'), undefinedLine);
  const reg = say(m, '{OUT} 39,5: *store 0,0,n$: {PRINT} "REG "; {IN} 39', 60);
  check('register $27 is as the program left it', reg.includes('REG 5'), reg);
}

for (const line of ['*store', '*fetch 0,0', '*store 0,0,n', '*store 0,0,ab$', '*fetch 0,0,ab(1)', '*store 0,0,a$(1 {TO} 2)', '*store 0,0,a$( {TO} 2)',
  '*store 0,0,a$(1,2)', '*store 0,0,b(1,2)', '*fetch 0,0,"x"', '*fetch 0,0,5', '*store 0,0,a$+b$', '*store 0,0,a$,1', '*fetch 0,0,a$(1)(2)', '*store 0,0,b("1")']) {
  const m = lab();
  const screen = say(m, `10 ${line}`);
  check(`refused when typed: ${line}`, screen.includes('?'), screen);
}
{
  const bare = lab({ memory: 'stock-48k' });
  check('without added memory: J', J.test(say(bare, '{LET} a$="X": *store 0,0,a$', 80)));
}
done();
