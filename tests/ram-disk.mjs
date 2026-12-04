// Step E6: m:, the RAM disk, a second volume inside the storage part (docs/STEP_E_PLAN.md section 4, "RAM disk m:"; volume register $CD, command 10).
// The owner's typed test first (real keys, screen text), then the rest.                                              node tests/ram-disk.mjs
"use strict";
import { buildCommands } from '../rom-ext/commands-build.mjs';
import { createMemoryDisk } from '../core/storage-part.js';
import { machine, enter, text, run } from './commands-lib.mjs';
import { machineFor, PRESETS } from '../core/config.js';
import { checker, homeRom, exRom } from './lib.mjs';
import { videoRom } from './commands-lib.mjs';

const { check, done } = checker();
const rom = buildCommands(homeRom).rom;
const fresh = () => machine(rom, { memory: 'plus-128k' });
const last = (s) => s.split(' | ').at(-1);
const ok = (s) => last(s) === '0 OK, 0:1';
const part = (m) => m.added.storage;
const host = (m) => m.added.storage.host;

{ // The owner's typed test.
  const m = fresh();
  let s = enter(m, '{FORMAT} "m:";64');
  check('FORMAT "m:";64: 0 OK', ok(s), s);
  check('m: is 64 KB and empty', part(m).ramInfo()?.size === 65536 && part(m).ramInfo().used === 0);
  s = enter(m, '{SAVE} "m:x" {CODE} 16384,6912');
  check('SAVE "m:x" CODE 16384,6912: 0 OK, no "Start tape" prompt', ok(s) && !/Start tape/.test(s), s);
  s = enter(m, '{CAT} "m:"');
  check('CAT "m:" lists X.TAP and the free bytes of m:', /X\.TAP +69\d\d/.test(s) && /bytes free/.test(s), s);
  const used = part(m).ramInfo().used;
  check('m: holds the file (header + data blocks), c: holds nothing', used > 6912 && host(m).names().length === 0, String(used));
  s = enter(m, '{CAT}');
  check('CAT (c:) does not list it (the line after it is c:\'s free bytes)', /67108864 bytes free \| 0 OK/.test(s), s);
  s = enter(m, '{MOVE} "m:x" {TO} "c:x"');
  check('MOVE "m:x" TO "c:x": 0 OK', ok(s), s);
  check('c: now has X.TAP the same size as m:', host(m).get('X.TAP')?.length === used);
  m.memory.ram.fill(0, 0x4000, 0x4000 + 6912);
  s = enter(m, '{LOAD} "m:x" {CODE}');
  check('LOAD "m:x" CODE: 0 OK', ok(s), s);
  s = enter(m, '{ERASE} "m:x"');
  check('ERASE "m:x": 0 OK', ok(s), s);
  s = enter(m, '{CAT} "m:"');
  check('CAT "m:" is empty now', !/X\.TAP/.test(s), s);
  s = enter(m, '{FORMAT} "m:";0');
  check('FORMAT "m:";0: 0 OK, m: gone', ok(s) && part(m).ramInfo() === null, s);
  s = enter(m, '{SAVE} "m:y" {CODE} 16384,100');
  check('SAVE "m:y" with no m:: J Invalid I/O device', /Invalid I\/O device/.test(s), s);
}
{ // The words on m:: OPEN #, SAVE/LOAD of a program, MERGE, VERIFY, two volumes at once, MOVE every way.
  const m = fresh();
  enter(m, '{FORMAT} "m:";16');
  enter(m, '{OPEN #}4,"m:log"'); enter(m, '{PRINT} #4;"HELLO"');
  let s = enter(m, '{CLOSE #}4');
  check('OPEN #4,"m:log", PRINT #4, CLOSE #4: 0 OK, LOG.TAP is on m:, not on c:', ok(s) && part(m).ramFiles().join() === 'LOG.TAP' && host(m).names().length === 0, s);
  enter(m, '{OPEN #}4,"m:log"'); enter(m, '{INPUT} #4;a$');
  s = enter(m, '{PRINT} a$');
  check('OPEN #4,"m:log", INPUT #4;a$, PRINT a$ shows HELLO', /HELLO \| 0 OK/.test(s), s);
  enter(m, '{CLOSE #}4');
  enter(m, '{OPEN #}4,"c:log"'); enter(m, '{PRINT} #4;"ON C"'); enter(m, '{CLOSE #}4');
  enter(m, '{OPEN #}4,"m:log"'); enter(m, '{OPEN #}5,"c:log"'); enter(m, '{INPUT} #4;a$'); enter(m, '{INPUT} #5;b$');
  s = enter(m, '{PRINT} a$;"/";b$');
  check('m:log and c:log open at once are two files', /HELLO\/ON C/.test(s), s);
  enter(m, '{CLOSE #}4'); enter(m, '{CLOSE #}5');
  enter(m, '10 {PRINT} "PROG"'); enter(m, '{SAVE} "m:prog"'); enter(m, '{NEW}', 200);
  s = enter(m, '{LOAD} "m:prog"');
  check('SAVE "m:prog", NEW, LOAD "m:prog": 0 OK and the program is back', ok(s) && /10 PRINT +"PROG"/.test(enter(m, "{LIST}")), s);
  s = enter(m, '{VERIFY} "m:prog"');
  check('VERIFY "m:prog": 0 OK', ok(s), s);
  enter(m, '{NEW}', 200);
  s = enter(m, '{LOAD} "m:prog"'); enter(m, '{RUN}');
  check('LOAD "m:prog", RUN prints PROG', /PROG/.test(text(m)));
  // MOVE every way
  enter(m, '{MOVE} "c:log" {TO} "m:fromc"');
  check('MOVE "c:log" TO "m:fromc": FROMC.TAP on m: (5 bytes)', part(m).ramFiles().includes('FROMC.TAP'), String(part(m).ramFiles()));
  enter(m, '{MOVE} "m:fromc" {TO} "m:again"');
  check('MOVE "m:fromc" TO "m:again" (inside m:)', part(m).ramFiles().includes('AGAIN.TAP'));
  enter(m, '{MOVE} "m:again" {TO} "c:back"');
  const a = host(m).get('BACK.TAP'), b = host(m).get('LOG.TAP');
  check('MOVE "m:again" TO "c:back": the same bytes as the c: file it came from', a && b && a.length === b.length && a.every((v, i) => v === b[i]));
  enter(m, '{OPEN #}4,"m:log"'); enter(m, '{MOVE} #4 {TO} #2');
  check('MOVE #4 TO #2 from an m: file shows it on the screen', /HELLO/.test(text(m)));
  enter(m, '{CLOSE #}4');
  check('every handle is closed', m.added.storage.handles.every((h) => h.state === 'closed'));
  s = enter(m, '{ERASE} "m:nothere"');
  check('ERASE "m:nothere": F Invalid file name', /Invalid file name/.test(s), s);
  s = enter(m, '{LOAD} "m:nothere"');
  check('LOAD "m:nothere": F', /Invalid file name/.test(s), s);
}
{ // FORMAT: sizes, the cap, other devices, NEW, BREAK-free errors.
  const m = fresh();
  let s = enter(m, '{FORMAT} "m:";1024');
  check('FORMAT "m:";1024 (1 MB, the cap): 0 OK', ok(s) && part(m).ramInfo().size === 1048576, s);
  s = enter(m, '{FORMAT} "m:";1025');
  check('FORMAT "m:";1025: 4 Out of memory', /Out of memory/.test(s), s);
  check('...and m: is as it was (1 MB)', part(m).ramInfo().size === 1048576);
  check('FORMAT "c:" alone: stock\'s syntax error (the ? cursor), as before E6', /FORMAT +"c:"\?/.test(enter(fresh(), '{FORMAT} "c:"')));
  s = enter(m, '{FORMAT} "c:";5');
  check('FORMAT "c:";5: J', /Invalid I\/O device/.test(s), s);
  s = enter(m, '{FORMAT} "t:";5');
  check('FORMAT "t:";5: J', /Invalid I\/O device/.test(s), s);
  check('FORMAT "m:",4 (the comma form) is stock\'s J, as on a stock machine', /Invalid I\/O device/.test(enter(fresh(), '{FORMAT} "m:",4')) && /Invalid I\/O device/.test(enter(fresh(), '{FORMAT} "c:",4')));
  s = enter(m, '{FORMAT} "m:";-1');
  check('FORMAT "m:";-1: B Integer out of range', /Integer out of range/.test(s), s);
  s = enter(m, '{FORMAT} "m:";70000');
  check('FORMAT "m:";70000: B Integer out of range (does not fit 16 bits)', /Integer out of range/.test(s), s);
  check('FORMAT 5;"m:": the ? cursor (a number first), nothing done', /FORMAT +5\?/.test(enter(fresh(), '{FORMAT} 5;"m:"')));
  enter(m, '{FORMAT} "m:";4');
  enter(m, '{SAVE} "m:a" {CODE} 16384,2000');
  s = enter(m, '{SAVE} "m:b" {CODE} 16384,4000');
  check('4 KB m: full: SAVE of 4000 more bytes gives 4 Out of memory', /Out of memory/.test(s), s);
  enter(m, '{NEW}', 200);
  check('NEW keeps m: and its file', part(m).ramFiles().includes('A.TAP'), String(part(m).ramFiles()));
  s = enter(m, '{CAT} "m:"');
  check('CAT "m:" after NEW lists A.TAP', /A\.TAP/.test(s), s);
  enter(m, '{FORMAT} "m:";4');
  check('FORMAT again empties it', part(m).ramFiles().length === 0);
  enter(m, '{OPEN #}4,"m:z"'); 
  s = enter(m, '{FORMAT} "m:";8');
  check('FORMAT with an m: file open: J (the part says wrong state)', /Invalid I\/O device/.test(s), s);
  enter(m, '{CLOSE #}4');
  // a program that does it
  enter(m, '10 {FORMAT} "m:";8: {SAVE} "m:q" {CODE} 16384,100: {CAT} "m:"');
  s = enter(m, '{RUN}');
  check('FORMAT and SAVE and CAT "m:" in a program line', /Q\.TAP/.test(s), s);
}
{ // No storage part: m: is J everywhere.
  const m = machineFor({ ...PRESETS[0].slots, memory: 'plus-128k' }, { home: homeRom, ex: exRom, video: videoRom }, { commandRom: rom, storageHost: null });
  run(m, 200);
  check('(this machine has no storage part)', !m.added?.storage);
  { const r = enter(m, '{FORMAT} "m:";4'); check('FORMAT "m:";4: J', /Invalid I\/O device/.test(r), r); }
  check('SAVE "m:x" CODE: J', /Invalid I\/O device/.test(enter(m, '{SAVE} "m:x" {CODE} 16384,10')));
  check('CAT "m:": J', /Invalid I\/O device/.test(enter(m, '{CAT} "m:"')));
  check('OPEN #4,"m:x": J', /Invalid I\/O device/.test(enter(m, '{OPEN #}4,"m:x"')));
}
{ // The part's volume register goes back to c: after every command: a program that never writes it sees c: whatever bank 3 did last.
  const m = fresh();
  enter(m, '{FORMAT} "m:";8'); enter(m, '{SAVE} "m:x" {CODE} 16384,10'); enter(m, '{CAT} "m:"');
  const ports = m.added.storage;
  check('after CAT "m:" the volume register reads c: (bit 0 clear), m: exists (bit 1)', ports.read(0xCD, 0) === 2, String(ports.read(0xCD, 0)));
}
done();
