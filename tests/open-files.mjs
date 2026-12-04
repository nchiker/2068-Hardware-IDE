// Step E5: OPEN #n,"c:name" through the $146E door and bank 3's stream driver. The owner's typed test first (real keys, screen text), then
// the errors. docs/STEP_E_PLAN.md section 6 (E5).                                                      node tests/open-files.mjs
"use strict";
import { readFileSync } from 'node:fs';
import { machineFor, PRESETS } from '../core/config.js';
import { machine, enter, text, videoRom } from './commands-lib.mjs';
import { checker, homeRom, exRom } from './lib.mjs';

const { check, done } = checker();
const rom = new Uint8Array(readFileSync(new URL('../roms/commands.bin', import.meta.url)));
const fresh = () => machine(rom, { memory: 'plus-128k' });
const host = (m) => m.added.storage.host;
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
  check('"c:" alone: F', /Invalid file name/.test(enter(m, '{OPEN #}4,"c:"')) || /Invalid I\/O device/.test(text(m)));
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
{ // A number where a name or # belongs is stock's own syntax error (the ? marker), as for every statement we do not take.
  const m = fresh();
  check('MOVE 1 TO "c:y": stock marks the error', /MOVE +1 \?/.test(enter(m, '{MOVE} 1 {TO} "c:y"')));
}
void host; void files;
done();
