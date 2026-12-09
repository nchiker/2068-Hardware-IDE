// Step S1 (docs/STEP_S_PLAN.md): LPRINT and LLIST into a file: OPEN #3,"c:+log" while stream 3 is still on the printer,
// CLOSE #3 gives the printer back. Typed with real keys. "n:" on stream 3 is in tests/link.mjs.      node tests/print-file.mjs
"use strict";
import { buildCommands } from '../rom-ext/commands-build.mjs';
import { machine, enter, run, text } from './commands-lib.mjs';
import { checker, homeRom, screenText } from './lib.mjs';

const { check, done } = checker();
const rom = buildCommands(homeRom).rom;
const SHOW = process.argv.includes('--show');
const fresh = (slots = {}) => machine(rom, { memory: 'plus-128k', ...slots });
const host = (m) => m.added.storage.host;
const last = (s) => s.split(' | ').at(-1);
const OK = /^0 OK/;
const printerStream = (m) => m.bus.peek(0x5C1C) | (m.bus.peek(0x5C1D) << 8);
const bytes = (m, name) => [...(host(m).get(name) ?? [])];
const chars = (m, name) => String.fromCharCode(...bytes(m, name));
const look = (title, m) => { if (SHOW) console.log(`--- ${title}\n${screenText(m).join('\n').replace(/\n+$/, '')}\n---`); };
const openHandles = (m) => m.added.storage.handles.filter((h) => h.state && h.state !== 'closed' && h.state !== 'free').length;

{ // The owner's lines.
  const m = fresh();
  enter(m, '10 {PRINT} "hi": {REM} x');
  let s = enter(m, '{OPEN #}3,"c:+log"');
  check('OPEN #3,"c:+log": 0 OK', OK.test(last(s)), s);
  enter(m, '{LPRINT} "AB";{TAB} 5;"C"');
  enter(m, '{LPRINT} "d",12');
  s = enter(m, '{LLIST}');
  check('LPRINT and LLIST with the file open: 0 OK', OK.test(last(s)), s);
  s = enter(m, '{CLOSE #}3');
  check('CLOSE #3: 0 OK and stream 3 is on the printer again', OK.test(last(s)) && printerStream(m) === 16, `${s} ${printerStream(m)}`);
  const file = chars(m, 'LOG.TAP');
  check('the file holds the LPRINT text (TAB as its three codes, ENTER as 13)', file.startsWith('AB\x17\x05\x00C\rd\x0612\r'), JSON.stringify(file));
  check('... and the listing in 2068 codes (PRINT and REM as one byte each)', file.endsWith('  10 \xf5 "hi": \xea x\r'), JSON.stringify(file));
  enter(m, '{CLS}');
  s = enter(m, '{MOVE} "c:log" {TO} #2');
  look('MOVE "c:log" TO #2', m);
  check('MOVE "c:log" TO #2 shows what was printed', /AB +C \| d +12 \| +10 PRINT +"hi": REM +x/.test(s), s);
  s = enter(m, '{LPRINT} "to paper"');
  check('LPRINT after CLOSE #3 goes to the printer: 0 OK, the file unchanged', OK.test(last(s)) && chars(m, 'LOG.TAP') === file, s);
  enter(m, '{OPEN #}3,"c:+log"'); enter(m, '{LPRINT} "again"'); enter(m, '{CLOSE #}3');
  check('"+" appends', chars(m, 'LOG.TAP') === `${file}again\r`, JSON.stringify(chars(m, 'LOG.TAP')));
  check('no handle left open', openHandles(m) === 0);
  enter(m, '{OPEN #}3,"c:log"'); s = enter(m, '{LPRINT} "plain"'); enter(m, '{CLOSE #}3');
  check('OPEN #3,"c:log" (no +) opens for writing too: LPRINT is not J, appended', OK.test(last(s)) && chars(m, 'LOG.TAP') === `${file}again\rplain\r`, `${s} ${JSON.stringify(chars(m, 'LOG.TAP'))}`);
}
{ // What stays refused, and a second file beside it.
  const m = fresh({ video: 'scld2' });
  for (const n of [0, 1, 2]) { const s = enter(m, `{OPEN #}${n},"c:+a"`); check(`OPEN #${n},"c:+a": J`, /^J /.test(last(s)), s); }
  enter(m, '{OPEN #}3,"s"');
  let s = enter(m, '{OPEN #}3,"c:+a"');
  check('after OPEN #3,"s", stream 3 stays refused: J', /^J /.test(last(s)), s);
  enter(m, '{CLOSE #}3');
  s = enter(m, '{OPEN #}3,"c:+a"');
  check('after CLOSE #3 it opens', OK.test(last(s)), s);
  s = enter(m, '{OPEN #}3,"c:+b"');
  check('OPEN #3 on an open file: O Invalid stream', /Invalid stream/.test(s), s);
  enter(m, '{OPEN #}4,"c:+b"');
  enter(m, '{LPRINT} "to a"'); enter(m, '{PRINT} #4;"to b"'); enter(m, '{LPRINT} "a too"');
  enter(m, '{CLOSE #}3'); enter(m, '{PRINT} #4;"b too"'); enter(m, '{CLOSE #}4');
  check('another file stream beside it: each gets its own', chars(m, 'A.TAP') === 'to a\ra too\r' && chars(m, 'B.TAP') === 'to b\rb too\r', JSON.stringify([chars(m, 'A.TAP'), chars(m, 'B.TAP')]));
  enter(m, '*mode 2');
  s = enter(m, '*window #3,0,0,8,2');
  check('*window #3 is still J', /^J /.test(last(s)), s);
  s = enter(m, '{OPEN #}3,"w:a.example/x"');
  check('OPEN #3,"w:...": refused (the web is read only)', !OK.test(last(s)), s);
}
{ // An error and NEW with #3 open.
  const m = fresh();
  enter(m, '{OPEN #}3,"c:+log"'); enter(m, '{LPRINT} "X"'); enter(m, '{PRINT} 1/0'); enter(m, '{LPRINT} "Y"'); enter(m, '{CLEAR}'); enter(m, '{LPRINT} "Z"');
  enter(m, '{CLOSE #}3');
  check('an error and CLEAR leave the file open: all three lines are in it', chars(m, 'LOG.TAP') === 'X\rY\rZ\r', JSON.stringify(chars(m, 'LOG.TAP')));
  enter(m, '{OPEN #}3,"c:+gone"'); enter(m, '{LPRINT} "lost"');
  enter(m, '{NEW}', 200);
  check('NEW with #3 open: stream 3 back on the printer, the file has 0 bytes (as every file stream)', printerStream(m) === 16 && bytes(m, 'GONE.TAP').length === 0,
    `${printerStream(m)} ${bytes(m, 'GONE.TAP').length}`);
  const s = enter(m, '{LPRINT} "paper"');
  check('... LPRINT goes to the printer', OK.test(last(s)), s);
}
{ // A program saved, LLISTed to m: and to c:, and read back.
  const m = fresh();
  enter(m, '10 {FOR} i=1 {TO} 3: {PRINT} i: {NEXT} i');
  enter(m, '20 {LPRINT} "end"');
  enter(m, '{SAVE} "c:prog"', 200);
  enter(m, '{FORMAT} "m:";16');
  enter(m, '{OPEN #}3,"m:+l"'); enter(m, '{LLIST}'); enter(m, '{RUN}', 150); enter(m, '{CLOSE #}3');
  enter(m, '{MOVE} "m:l" {TO} "c:frm"');
  enter(m, '{OPEN #}3,"c:+toc"'); enter(m, '{LLIST}'); enter(m, '{RUN}', 150); enter(m, '{CLOSE #}3');
  check('LLIST and the program\'s LPRINT into m: and c: give the same bytes', chars(m, 'FRM.TAP') === chars(m, 'TOC.TAP') && chars(m, 'TOC.TAP').endsWith('end\r'),
    JSON.stringify([chars(m, 'FRM.TAP'), chars(m, 'TOC.TAP')]));
  enter(m, '{NEW}', 200);
  enter(m, '{LOAD} "c:prog"', 200);
  enter(m, '{CLS}');
  const s = enter(m, '{MOVE} "m:l" {TO} #2', 150);
  look('the listing read back from m:', m);
  check('read back from m: on the screen', /10 FOR +i=1 TO +3: PRINT +i: N \| EXT +i \| +20 LPRINT +"end" \| end/.test(s), s);
}
{ // Speed: one LPRINT line of 19 characters to m:, by the machine's frames (100 lines).
  const m = fresh(), RESULT = 60000;
  enter(m, '{FORMAT} "m:";16'); enter(m, '{OPEN #}3,"m:+s"');
  enter(m, `10 {FOR} i=1 {TO} 100: {LPRINT} "ABCDEFGHIJKLMNOPQRS": {NEXT} i: {POKE} ${RESULT},1`);
  m.memory.ram[RESULT] = 0;
  enter(m, '{GO TO} 10', 2);
  let n = 2;
  while (m.memory.ram[RESULT] !== 1 && n < 5000) { run(m, 1); n++; }
  check('100 LPRINT lines to m: finish', m.memory.ram[RESULT] === 1, text(m));
  console.log(`  100 lines of 19 characters, LPRINT to m:: ${n} frames (about ${(n * 1000 / 60.1145 / 100).toFixed(1)} ms a line)`);
}
done();
