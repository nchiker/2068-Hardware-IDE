// Step E5: OPEN #n,"c:name" through the $146E door and bank 3's stream driver. The owner's typed test first (real keys, screen text), then
// the errors. docs/STEP_E_PLAN.md section 6 (E5).                                                      node tests/open-files.mjs
"use strict";
import { buildCommands } from '../rom-ext/commands-build.mjs';
import { createMemoryDisk } from '../core/storage-part.js';
import { machineFor, PRESETS } from '../core/config.js';
import { machine, enter, text, videoRom, run, hold, release, type, chord } from './commands-lib.mjs';
import { ENTER } from './rom-compare/keymap.mjs';
import { checker, homeRom, exRom } from './lib.mjs';

const { check, done } = checker();
const rom = buildCommands(homeRom).rom;                      // built from the sources (a stale roms/commands.bin cannot pass; tests/commands-bin.mjs checks the shipped one)
const fresh = () => machine(rom, { memory: 'plus-128k' });
const host = (m) => m.added.storage.host;
const entries = (m) => m.added.commands.seen.entries[7];     // how often the OPEN door was entered
const last = (s) => s.split(' | ').at(-1);
const files = (m) => text(m);

{ // The owner's typed test.
  const m = fresh();
  let s = enter(m, '{OPEN #}4,"c:log"');
  check('OPEN #4,"c:log": 0 OK', last(s) === '0 OK, 0:1', s);
  enter(m, '{PRINT} #4;"HELLO"');
  s = enter(m, '{CLOSE #}4');
  check('PRINT #4;"HELLO", CLOSE #4: 0 OK', last(s) === '0 OK, 0:1', s);
  enter(m, '{OPEN #}4,"c:log"');
  enter(m, '{INPUT} #4;a$');
  s = enter(m, '{PRINT} a$');
  check('OPEN, INPUT #4;a$, PRINT a$ shows HELLO', /HELLO \| 0 OK/.test(s), s);
  enter(m, '{CLOSE #}4');
  s = enter(m, '{CAT}');
  check('CAT lists LOG.TAP 6', /LOG.TAP +6 \|/.test(s), s);
  s = enter(m, '{PRINT} #4;"X"');
  check('PRINT #4 after CLOSE: Invalid stream', /Invalid stream/.test(s), s);
}
{ // Append, direction errors, missing file, bad names, stock's own devices.
  const m = fresh();
  enter(m, '{OPEN #}4,"c:+log"'); enter(m, '{PRINT} #4;"AB"'); enter(m, '{CLOSE #}4');
  enter(m, '{OPEN #}4,"c:+log"'); enter(m, '{PRINT} #4;"CD"'); enter(m, '{CLOSE #}4');
  check('c:+name appends: 6 bytes after two appends', /LOG.TAP +6 \|/.test(enter(m, '{CAT}')));
  enter(m, '{OPEN #}5,"c:log"');
  check('PRINT # to a file open for reading: J', /Invalid I\/O device/.test(enter(m, '{PRINT} #5;"X"')));
  enter(m, '{CLOSE #}5');
  enter(m, '{OPEN #}5,"c:new"');
  check('INPUT # from a file open for writing: J', /Invalid I\/O device/.test(enter(m, '{INPUT} #5;a$')));
  enter(m, '{CLOSE #}5');
  check('a name that is not ours (no prefix): stock J', /Invalid I\/O device/.test(enter(m, '{OPEN #}4,"nonex"')));
  const before = entries(m);
  check('"c:" alone (length 2): stock\'s J, the door was entered once', /Invalid I\/O device/.test(enter(m, '{OPEN #}4,"c:"')) && entries(m) === before + 1, String(entries(m) - before));
  check('"c:waytoolongname": F', /Invalid file name/.test(enter(m, '{OPEN #}4,"c:waytoolongname"')));
  check('"k" (stock one-letter): works as stock', /^0 OK|0 OK/.test(last(enter(m, '{OPEN #}6,"k"')))); enter(m, '{CLOSE #}6');
  enter(m, '{OPEN #}4,"c:a"'); enter(m, '{OPEN #}5,"c:b"'); enter(m, '{OPEN #}6,"c:c"');
  check('a fourth file stream: J', /Invalid I\/O device/.test(enter(m, '{OPEN #}7,"c:d"')));
  enter(m, '{CLOSE #}4'); enter(m, '{CLOSE #}5'); enter(m, '{CLOSE #}6');
  check('after closing, a file opens again', last(enter(m, '{OPEN #}7,"c:d"')) === '0 OK, 0:1');
  enter(m, '{CLOSE #}7');
  const open = m.added.storage.handles.filter((h) => h.state && h.state !== 'closed' && h.state !== 'free').length;
  check('no handle left open', open === 0, String(open));
}
{ // Machine without the storage part: J.
  const m = machineFor({ ...PRESETS[0].slots, memory: 'plus-128k' }, { home: homeRom, ex: exRom, video: videoRom }, { commandRom: rom, storageHost: null });
  const r = enter(m, '{OPEN #}4,"c:x"');
  check('no storage: OPEN # "c:x" is an error, not OK', !/^0 OK|\| 0 OK/.test(r) || /Invalid/.test(r), r);
}
{ // MOVE (docs/STEP_E_FORMAT_MOVE.md): files, streams, replace, errors. The typed test first.
  const m = fresh();
  enter(m, '{OPEN #}4,"c:log"'); enter(m, '{PRINT} #4;"HELLO"'); enter(m, '{CLOSE #}4');
  let s = enter(m, '{MOVE} "c:log" {TO} "c:copy"');
  check('MOVE "c:log" TO "c:copy": 0 OK', last(s) === '0 OK, 0:1', s);
  s = enter(m, '{CAT}');
  check('CAT lists COPY.TAP and LOG.TAP, 6 bytes each', /COPY.TAP +6 \| LOG.TAP +6/.test(s), s);
  s = enter(m, '{MOVE} "c:copy" {TO} #2');
  check('MOVE "c:copy" TO #2 shows HELLO on the screen', /HELLO \| 0 OK/.test(s.slice(s.indexOf('bytes free'))), s);
  enter(m, '{OPEN #}5,"c:copy"'); enter(m, '{OPEN #}6,"c:two"');
  s = enter(m, '{MOVE} #5 {TO} #6');
  enter(m, '{CLOSE #}5'); enter(m, '{CLOSE #}6');
  check('MOVE #5 TO #6 (stream to stream, files): 0 OK and TWO.TAP is 6 bytes', last(s) === '0 OK, 0:1' && /TWO.TAP +6/.test(enter(m, '{CAT}')), s);
  enter(m, '{OPEN #}4,"c:big"'); enter(m, '{PRINT} #4;"A LONGER TEXT THAN BEFORE"'); enter(m, '{CLOSE #}4');
  enter(m, '{MOVE} "c:big" {TO} "c:copy"');
  check('MOVE onto a file that exists replaces it (COPY.TAP is now 26 bytes)', /COPY.TAP +26/.test(enter(m, '{CAT}')));
  s = enter(m, '{MOVE} "c:nothere" {TO} "c:x"');
  check('a missing source: F, and no destination made', /Invalid file name/.test(s) && !/X.TAP/.test(enter(m, '{CAT}')), s);
  check('a closed stream: O Invalid stream', /Invalid stream/.test(enter(m, '{MOVE} "c:copy" {TO} #9')));
  check('stream 99: B Integer out of range', /Integer out of range/.test(enter(m, '{MOVE} "c:copy" {TO} #99')));
  check('tape is not a source: J', /Invalid I\/O device/.test(enter(m, '{MOVE} "t:x" {TO} "c:y"')));
  enter(m, '{OPEN #}4,"c:log"'); enter(m, '{PRINT} #4;"HELLO"'); enter(m, '{CLOSE #}4');
  const open0 = m.added.storage.handles.filter((h) => h.state && h.state !== 'closed' && h.state !== 'free').length;
  void open0;
  enter(m, '10 {MOVE} "c:log" {TO} "c:fromprog"');
  check('in a program line: RUN copies', /0 OK/.test(enter(m, '{RUN}')) && /FROMPROG.TAP +6/.test(enter(m, '{CAT}')));
  const open = m.added.storage.handles.filter((h) => h.state && h.state !== 'closed' && h.state !== 'free').length;
  check('no handle left open', open === 0, String(open));
}
{ // review 6: BREAK for a stream is stock's (CAPS SHIFT + SPACE); SPACE alone does not stop PRINT #, and a BREAK leaves the handle closable.
  const m = fresh();
  enter(m, '{OPEN #}4,"c:long"');
  enter(m, '10 {FOR} i=1 {TO} 600: {PRINT} #4;"XXXXXXXXXX": {NEXT} i');
  enter(m, '{GO TO} 10', 5);
  hold(m, ['SPACE']);
  run(m, 2500);                                              // (at 112 frames for 2,000 characters the 6,600 take about 370)
  release(m); run(m, 20);
  enter(m, '{CLOSE #}4');
  check('SPACE alone does not break a PRINT # loop: all 6,600 bytes are in the file', host(m).get('LONG.TAP')?.length === 6600, String(host(m).get('LONG.TAP')?.length));
  enter(m, '{OPEN #}4,"c:+long"');
  enter(m, '{GO TO} 10', 5);
  hold(m, ['CS', 'SPACE']);
  let t2 = '';
  for (let f = 0; f < 100 && !/BREAK/.test(t2); f++) { run(m, 1); t2 = text(m); }
  release(m); run(m, 20);
  check('CAPS SHIFT + SPACE breaks it: D BREAK', /D BREAK/.test(t2), t2);
  enter(m, '{CLOSE #}4');
  const n2 = host(m).get('LONG.TAP')?.length;
  check('... the file holds the first run and part of the second (CLOSE # still works)', n2 > 6600 && n2 < 13200, String(n2));
  const open = m.added.storage.handles.filter((h) => h.state && h.state !== 'closed' && h.state !== 'free').length;
  check('no handle left open', open === 0, `${open}`);
}
{ // The OPEN door's entries by name length (the way in is $146C then $146E next; a single unknown letter comes by $1486 and is stock's alone), the plan's E5 list.
  const m = fresh();
  const tryName = (name) => { const before = entries(m); const r = enter(m, `{OPEN #}6,"${name}"`); return { r, entered: entries(m) - before }; };
  check('"" (length 0): the door is entered, J', tryName('').entered === 1 && /Invalid I\/O device/.test(text(m)));
  check('"xy" (length 2): the door is entered, J', tryName('xy').entered === 1 && /Invalid I\/O device/.test(text(m)));
  check('"x" (one letter): the door is NOT entered, J', tryName('x').entered === 0 && /Invalid I\/O device/.test(text(m)));
  check('"c" (one letter): the door is NOT entered, J', tryName('c').entered === 0 && /Invalid I\/O device/.test(text(m)));
  check('"c:ok" (a file): the door is entered once, 0 OK', tryName('c:ok').entered === 1 && /0 OK/.test(text(m)));
  const again = enter(m, '{OPEN #}6,"c:ok"');
  check('OPEN on an open stream: O Invalid stream (stock\'s own)', /Invalid stream/.test(again), again);
  enter(m, '{CLOSE #}6');
  enter(m, '{OPEN #}4,"c:one"'); enter(m, '{PRINT} #4;"LINE"'); enter(m, '{CLOSE #}4');
  enter(m, '{OPEN #}4,"c:one"'); enter(m, '{INPUT} #4;a$');
  const eof = enter(m, '{INPUT} #4;b$');
  check('INPUT # at the end of the file: 8 End of file', /End of file/.test(eof), eof);
  enter(m, '{CLOSE #}4');
  enter(m, '10 {PRINT} 1: {PRINT} "LISTED"');
  enter(m, '{OPEN #}4,"c:lst"'); enter(m, '{LIST} #4'); enter(m, '{CLOSE #}4');
  check('LIST #4 writes the program to the file (as tokens, stated)', host(m).get('LST.TAP')?.length > 10, String(host(m).get('LST.TAP')?.length));
}
{ // NEW with a file open closes it; *mode with one open leaves it open.
  const m = fresh();
  enter(m, '{OPEN #}4,"c:keep"'); enter(m, '{PRINT} #4;"ABC"');
  enter(m, '*mode 2', 100);
  check('*mode 2 with a file open: it stays open and PRINT # still works', /0 OK/.test(enter(m, '{PRINT} #4;"DEF"')));
  enter(m, '{CLOSE #}4');
  check('... and it holds both', host(m).get('KEEP.TAP')?.length === 8, String(host(m).get('KEEP.TAP')?.length));
  enter(m, '{OPEN #}4,"c:gone"'); enter(m, '{NEW}', 100);
  const open = m.added.storage.handles.filter((h) => h.state && h.state !== 'closed' && h.state !== 'free').length;
  check('NEW with a file open closes the handle (bytes not yet flushed are lost: stated)', open === 0 && /Invalid stream/.test(enter(m, '{PRINT} #4;"X"')), String(open));
}
{ // Disk full gives 4 and nothing is left open.
  const m = machineFor({ ...PRESETS[0].slots, memory: 'plus-128k' }, { home: homeRom, ex: exRom, video: videoRom }, { commandRom: rom, storageHost: createMemoryDisk({}, { capacity: 600 }) });
  run(m, 200); chord(m, ENTER); run(m, 20);
  enter(m, '{OPEN #}4,"c:full"');
  enter(m, '10 {FOR} i=1 {TO} 200: {PRINT} #4;"0123456789": {NEXT} i');
  enter(m, '{GO TO} 10', 5);
  run(m, 600);
  const t = text(m);
  check('a file bigger than the disk: 4 Out of memory (at the flush or the close)', /Out of memory/.test(t) || /Out of memory/.test(enter(m, '{CLOSE #}4')), t);
  enter(m, '{CLOSE #}4');
  const open = m.added.storage.handles.filter((h) => h.state && h.state !== 'closed' && h.state !== 'free').length;
  check('... no handle left open', open === 0, String(open));
}
{ // A 100K text file written and read back at both ends.
  const m = fresh();
  enter(m, '{OPEN #}4,"c:big"');
  enter(m, '10 {FOR} i=1 {TO} 10000: {PRINT} #4;"012345678": {NEXT} i: {POKE} 60000,1');
  enter(m, '{GO TO} 10', 5);
  for (let f = 0; f < 12000 && m.memory.ram[60000] !== 1; f += 50) run(m, 50);
  enter(m, '{CLOSE #}4', 100);
  const big = host(m).get('BIG.TAP');
  check('a 100,000-byte text file (10,000 lines of 10 bytes)', big?.length === 100000 && big[0] === 0x30 && big[9] === 13 && big[99999] === 13, String(big?.length));
}
{ // A file of many pieces, copied byte for byte (the file-to-file path moves 256 bytes at a time); and to a stream of the screen's text.
  const m = fresh();
  enter(m, '{SAVE} "c:src" {CODE} 16384,5000');
  const src = host(m).get('SRC.TAP');
  check('SAVE ... CODE 16384,5000 made a file of more than 5,000 bytes', src && src.length > 5000, String(src?.length));
  const s = enter(m, '{MOVE} "c:src" {TO} "c:dst"');
  const dst = host(m).get('DST.TAP');
  check('MOVE of a 5K file: 0 OK and every byte the same', last(s) === '0 OK, 0:1' && dst && dst.length === src.length && dst.every((v, i) => v === src[i]), s);
  enter(m, '{MOVE} "c:src" {TO} "c:src"');
  const again = host(m).get('SRC.TAP');
  check('MOVE of a file onto itself leaves it the same', again && again.length === src.length && again.every((v, i) => v === src[i]));
}
{ // An incomplete MOVE is stock's own syntax error, cursor and all (rom-compare io-move-syntax-stream found this).
  for (const line of ['{MOVE} #4', '{MOVE} "c:a"', '{MOVE} "c:a" {TO}', '{MOVE} "c:a" {TO} :']) {
    const ours = enter(fresh(), line, 100), stock = enter(machine(null, { memory: 'plus-128k' }), line, 100);
    check(`${line}: the same screen as stock's`, ours === stock, `${ours} / ${stock}`);
  }
}
{ // A number where a name or # belongs is stock's own syntax error (the ? marker), as for every statement we do not take.
  const m = fresh();
  check('MOVE 1 TO "c:y": stock marks the error', /MOVE +1 \?/.test(enter(m, '{MOVE} 1 {TO} "c:y"')));
}
void host; void files;
done();
