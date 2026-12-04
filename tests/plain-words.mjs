// Step E3, last part (decision 17): plain CAT and ERASE through the syntax-error door (core/command-hw.js "The plain words", rom-ext/commands/bank-f3.asm
// "plain words"). Typed with the real keys; what the SCREEN shows. FORMAT and MOVE stay stock's.      node tests/plain-words.mjs
"use strict";
import { buildCommands } from '../rom-ext/commands-build.mjs';
import { machine, enter, run, text, videoRom } from './commands-lib.mjs';
import { PRESETS, machineFor } from '../core/config.js';
import { chord } from './commands-lib.mjs';
import { ENTER } from './rom-compare/keymap.mjs';
import { homeRom, exRom, checker } from './lib.mjs';

const { check, done } = checker();
const built = buildCommands(homeRom);
const SLOTS = { memory: 'plus-128k', video: 'scld2' };
// A machine with the file HI.TAP on c: (10 PRINT "HI", SAVE "c:hi", NEW). Lines are typed one after the other; the last screen is returned.
function session(lines, { rom = built.rom, seed = true } = {}) {
  const m = machine(rom, SLOTS);
  if (seed) for (const l of ['10 {PRINT} "HI"', '{SAVE} "c:hi"', '{NEW}']) enter(m, l, 120);
  let out = '';
  for (const l of lines) out = enter(m, l, 150);
  return { m, out };
}
const word = (m, a) => m.memory.ram[a] | (m.memory.ram[a + 1] << 8);
const last = (s) => s.split(' | ').at(-1);
const listing = /HI\.TAP +37 \| 6710\d+ bytes free/;

// ---- CAT -------------------------------------------------------------------------------------------------------------------
check('CAT typed alone and entered (no syntax error): the file, the free bytes, 0 OK', listing.test(session(['{CAT}']).out) && /0 OK, 0:1/.test(session(['{CAT}']).out), session(['{CAT}']).out);
check('CAT "c:": the same', listing.test(session(['{CAT} "c:"']).out), session(['{CAT} "c:"']).out);
{
  const { out } = session(['10 {CAT}', '{LIST}', '{RUN}']);
  check('10 CAT is accepted as a program line, LIST shows it, RUN lists the files (line 10 reported by 0 OK, 10:1)', listing.test(out) && /0 OK, 10:1/.test(out), out);
}
{
  const { out } = session(['{CAT} : {PRINT} "X"']);
  check('CAT : PRINT "X": the list, then X, in one line', /bytes free \| X \| 0 OK, 0:2/.test(out), out);
}
{
  const { out } = session(['20 {PRINT} "A": {CAT} : {PRINT} "Z"', '{RUN}']);
  check('in a program line of three statements: A, the list, Z, 0 OK, 20:3', /^A \| HI\.TAP +37 \| \d+ bytes free \| Z \| 0 OK, 20:3/.test(out), out);
}
{
  const { out } = session(['30 {IF} 1 {THEN} {CAT}', '{RUN}']);
  check('IF 1 THEN CAT in a program: the list, 0 OK, 30:2', listing.test(out) && /0 OK, 30:/.test(out), out);
}
{
  const { out } = session(['{PRINT} ":": {CAT}']);
  check('a colon inside a string does not end the statement: PRINT ":": CAT lists', /^: \| HI\.TAP/.test(out) || /: \| HI\.TAP/.test(out), out);
}
{
  const { out } = session(['{PRINT} 1+2: {PRINT} 5: {CAT}']);
  check('hidden number copies in the line (PRINT 1+2: PRINT 5: CAT)', /^3 \| 5 \| HI\.TAP/.test(out) || /3 \| 5 \| HI\.TAP/.test(out), out);
}
{
  const { out } = session(['10 {PRINT} "A"', '20 {REM} x: {CAT}', '30 {CAT}', '{RUN}']);
  check('REM hides what follows (line 20: REM x: CAT does nothing); line 30 CAT lists', /^A \| HI\.TAP/.test(out) && /0 OK, 30:1/.test(out) && (out.match(/HI\.TAP/g) ?? []).length === 1, out);
}
{
  const { out } = session(['{CAT} "c:",1']);
  check('CAT "c:",1 typed: stock accepts it (comma and a second argument), so it is stock\'s; RUN-time: the bank takes it (a device prefix) and refuses: C Nonsense', /0 OK/.test(out) || /C Nonsense/.test(out), out);
  const r = session(['{CAT} "c:",1']).out, st = session(['{CAT} "c:",1'], { rom: null, seed: false }).out;
  check('CAT "c:",1 typed is accepted exactly as on stock', !/\?/.test(r) || r === st, `${r} / ${st}`);
}
{
  const { out } = session(['{CAT} 5']);
  check('CAT 5 (a number): refused when typed', !/HI\.TAP/.test(out) && !/0 OK/.test(out), out);
}
{
  const stockSame = (line) => { const a = session([line], { seed: false }).out, b = session([line], { rom: null, seed: false }).out; return [a === b, `${a} / ${b}`]; };
  for (const line of ['{CAT} "x"', '{CAT} 1,2', '{CAT} "a","b"', '{CAT} "c"+":"', '{ERASE} "a"', '{ERASE} "x"', '{ERASE} 1,2', '{ERASE} "a","b"', '{CAT} "x",1', '{ERASE} "x",1']) {
    const [ok, d] = stockSame(line);
    check(`${line}: no device prefix, so exactly stock's result`, ok, d);
  }
  const prog = (line) => { const a = session(['10 ' + line, '{RUN}'], { seed: false }).out, b = session(['10 ' + line, '{RUN}'], { rom: null, seed: false }).out; return [a === b, `${a} / ${b}`]; };
  for (const line of ['{CAT} "a","b"', '{ERASE} "a","b"', '{CAT} 1,2']) { const [ok, d] = prog(line); check(`10 ${line} then RUN: stock's result`, ok, d); }
}
check('CAT "m:" (the RAM disk, E6): J', /J Invalid I\/O device/.test(session(['{CAT} "m:"']).out));
{
  const { out } = session(['{LET} a$="c:"', '{CAT} a$']);
  check('CAT a$ (a variable that holds "c:"): the list', listing.test(out), out);
}

// ---- stock is exactly stock where our hardware or the bank has no say -------------------------------------------------------
{
  const mine = session(['{FORMAT} "m"', '{MOVE} "a"'], { seed: false }), stock = session(['{FORMAT} "m"', '{MOVE} "a"'], { rom: null, seed: false });
  const a = session(['{FORMAT} "m"'], { seed: false }).out, b = session(['{FORMAT} "m"'], { rom: null, seed: false }).out;
  check('FORMAT "m" (stock refuses it: the comma): the same screen with the hardware as without', a === b && /\?/.test(a), `${a} / ${b}`);
  const c = session(['{MOVE} "a"'], { seed: false }).out, d = session(['{MOVE} "a"'], { rom: null, seed: false }).out;
  check('MOVE "a": the same', c === d, `${c} / ${d}`);
  const e = session(['{FORMAT} "m",1'], { seed: false }).out, f = session(['{FORMAT} "m",1'], { rom: null, seed: false }).out;
  check('FORMAT "m",1 (stock accepts it, J when run): the same', e === f && /J Invalid I\/O device/.test(e), `${e} / ${f}`);
  const g = session(['{MOVE} "a","b"'], { seed: false }).out, h = session(['{MOVE} "a","b"'], { rom: null, seed: false }).out;
  check('MOVE "a","b": the same', g === h && /J Invalid I\/O device/.test(g), `${g} / ${h}`);
  void mine; void stock;
}
{
  const a = session(['{PRINT} {PEEK} 6470'], { seed: false }).out, b = session(['{PRINT} {PEEK} 6470'], { rom: null, seed: false }).out;
  check('PEEK 6470 (reads $1946 in a statement that is not CAT): 208 as on stock', a === b && /208/.test(a), `${a} / ${b}`);
  const c = session(['{PRINT} {PEEK} 6470/0'], { seed: false }).out, d = session(['{PRINT} {PEEK} 6470/0'], { rom: null, seed: false }).out;
  check('PEEK 6470/0 (an error with the note set): the same report as on stock, "6 Number too big"', c === d && /6 Number too big/.test(c), `${c} / ${d}`);
  const e = session(['{PRINT} {PEEK} 6470', '{PRINT} 1/0'], { seed: false }).out, f = session(['{PRINT} {PEEK} 6470', '{PRINT} 1/0'], { rom: null, seed: false }).out;
  check('the note is forgotten at the next statement: an error in a later line is stock\'s own', e === f, `${e} / ${f}`);
}
{
  const a = session(['{CAT}'], { rom: null, seed: false }).out;
  check('on a stock machine (no command hardware) plain CAT is refused when typed, as before', !/bytes free/.test(a) && !/0 OK/.test(a), a);
}

// ---- ERASE -------------------------------------------------------------------------------------------------------------------
{
  const { m, out } = session(['{ERASE} "c:hi"']);
  const host = m.added.storage.host;
  check('ERASE "c:hi": 0 OK and the file is gone from the disk', /0 OK, 0:1/.test(out) && host.get('HI.TAP') === undefined, out);
  check('CAT after it: no file, only the free bytes', /^67108864 bytes free/.test(enter(m, '{CAT}', 150)));
}
{
  const { m, out } = session(['{LET} a$="hi"', '{ERASE} "c:"+a$']);
  check('ERASE "c:"+a$: 0 OK and the file is gone', /0 OK/.test(out) && m.added.storage.host.get('HI.TAP') === undefined, out);
}
{
  const { m, out } = session(['10 {ERASE} "c:hi"', '{LIST}', '{RUN}']);
  check('10 ERASE "c:hi" in a program: accepted, listed, RUN erases', /0 OK, 10:1/.test(out) && m.added.storage.host.get('HI.TAP') === undefined, out);
}
{
  const { m, out } = session(['{ERASE} "c:hi" : {CAT}']);
  check('ERASE "c:hi" : CAT: the file goes, then the list shows none', /^67108864 bytes free/.test(out) && m.added.storage.host.get('HI.TAP') === undefined, out);
}
check('ERASE "c:nothere": F Invalid file name (not found)', /F Invalid file name/.test(session(['{ERASE} "c:nothere"']).out), session(['{ERASE} "c:nothere"']).out);
check('ERASE "c:a.b.c" (a bad name): F Invalid file name', /F Invalid file name/.test(session(['{ERASE} "c:a.b.c"']).out), session(['{ERASE} "c:a.b.c"']).out);
check('ERASE "c:toolongname1": F Invalid file name', /F Invalid file name/.test(session(['{ERASE} "c:toolongname1"']).out));
{
  const { m, out } = session(['{ERASE} "c:hi",1']);
  check('ERASE "c:hi",1 (comma, class 5): stock accepts it typed; run, the bank takes it (device prefix) and refuses: C Nonsense, the file stays', /C Nonsense/.test(out) && m.added.storage.host.get('HI.TAP') !== undefined, out);
}
{
  const { out } = session(['{ERASE}']);
  check('ERASE alone: refused when typed', /\?/.test(out) && !/0 OK/.test(out), out);
}
{
  const { out } = session(['{ERASE} "c:"+b$']);
  check('ERASE "c:"+b$ with b$ not defined: stock\'s "2 Variable not found"', /2 Variable not found/.test(out), out);
}
{
  const m = machineFor({ ...PRESETS[0].slots, ...SLOTS }, { home: homeRom, ex: exRom, video: videoRom }, { commandRom: built.rom, storageHost: null });
  run(m, 200); chord(m, ENTER); run(m, 20);
  const out = enter(m, '{CAT}', 100);
  check('no storage part fitted: CAT is J Invalid I/O device', /J Invalid I\/O device/.test(out), out);
}
// ---- review 1: a number in the argument is stored once (stock has already put its hidden copy into the line when it refuses the statement) -----------
{
  const { m, out } = session(['10 {ERASE} "c:h"+{CHR$} 105']);
  const bytes = []; for (let a = word(m, 0x5C53); a < word(m, 0x5C4B); a++) bytes.push(m.memory.ram[a]);
  const hidden = bytes.filter((b) => b === 0x0E).length;
  check('10 ERASE "c:h"+CHR$ 105 typed: the line holds ONE hidden number (not two)', hidden === 1, `${hidden} ${bytes.join(',')}`);
  const lst = enter(m, '{LIST}', 150);
  check('... LIST shows it plainly', /ERASE +"c:h"\+CHR\$ +105/.test(lst) && !/\?/.test(lst), lst);
  enter(m, '{RUN}', 300);
  const after = (enter(m, '{CAT}', 150), text(m));
  check('... RUN erases HI.TAP ("c:h" + CHR$ 105): CAT shows no file', !/HI\.TAP/.test(after) && /bytes free/.test(after), after);
  void out;
}
{
  const { m } = session([]);
  const r = enter(m, '{ERASE} "c:h"+{CHR$} 105', 200);
  check('typed directly: ERASE "c:h"+CHR$ 105 erases HI.TAP (0 OK)', /0 OK/.test(r) && !/HI\.TAP/.test(enter(m, '{CAT}', 150)), r);
}

done();