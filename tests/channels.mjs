// Channels (docs/MACHINE_PLAN.md 2.9, roadmap 4a): streams on channels of ours, through the door part and command
// bank 0, with a test channel "t" (tests/channels-probe.asm) whose driver writes what it is given to the command
// hardware's 256 bytes. Typed with real key presses. Needs sjasmplus.      node tests/channels.mjs
"use strict";
import { fileURLToPath } from 'node:url';
import { buildCommands, SOURCES } from '../rom-ext/commands-build.mjs';
import { machine, enter, text } from './commands-lib.mjs';
import { homeRom, checker } from './lib.mjs';

const { check, done } = checker();
const built = buildCommands(homeRom, [...SOURCES, fileURLToPath(new URL('channels-probe.asm', import.meta.url))]);
const fitted = () => machine(built.rom, { memory: 'plus-128k' });
const word = (m, a) => m.memory.ram[a] | (m.memory.ram[a + 1] << 8);
const stream = (m, n) => word(m, 0x5C10 + (n + 3) * 2);
const PROG = 0x5C53, RECLEN = 10;
// What the test driver was given, as text (codes below 32 as <n>).
const given = (m) => [...m.added.commands.scratch].slice(0, m.added.commands.scratch.indexOf(0) < 0 ? 256 : m.added.commands.scratch.indexOf(0))
  .map((c) => (c < 32 ? `<${c}>` : String.fromCharCode(c))).join('');

{
  const m = fitted();
  const prog = word(m, PROG);
  enter(m, '*tchan 4');
  check('*tchan 4: stream 4 is on a new record, CHANS grew by one record', stream(m, 4) !== 0 && word(m, PROG) === prog + RECLEN, `stream ${stream(m, 4)}, PROG ${word(m, PROG) - prog}`);
  const record = word(m, 0x5C4F) + stream(m, 4) - 1;
  check('... its record: out $3D03, in $3D06, letter t', word(m, record) === 0x3D03 && word(m, record + 2) === 0x3D06 && m.memory.ram[record + 4] === 't'.charCodeAt(0));
  enter(m, '{PRINT} #4;"AB";');
  check('PRINT #4;"AB"; reaches the driver', given(m) === 'AB', given(m));
  enter(m, '{PRINT} #4; {INK} 2;"C"');
  check('colour codes reach it unchanged, then the ENTER that ends PRINT', given(m) === 'AB<16><2>C<13>', given(m));
  const screen = enter(m, '{INPUT} #4;a$: {PRINT} a$');
  check('INPUT #4 reads from it ("HI", ENTER)', /(^|\| )HI( |$)/.test(screen), screen);
  enter(m, '{CLOSE #}4');
  check('CLOSE #4: the driver is told, the stream closed, the record gone', given(m).endsWith('C') && stream(m, 4) === 0 && word(m, PROG) === prog, `${given(m)} stream ${stream(m, 4)} PROG ${word(m, PROG) - prog}`);
  const after = enter(m, '{PRINT} #4;"X"');
  check('PRINT #4 after CLOSE: stock\'s report for a closed stream', /Invalid stream/.test(after), after);
}

{
  const m = fitted();
  enter(m, '*tchan 4');
  enter(m, '*tchan 5');
  const five = stream(m, 5);
  enter(m, '{CLOSE #}4');
  check('closing stream 4 moves stream 5 down with its record', stream(m, 5) === five - RECLEN && stream(m, 4) === 0, `${five} -> ${stream(m, 5)}`);
  const before = given(m).length;
  enter(m, '{PRINT} #5;"Z";');
  check('... and stream 5 still reaches the driver', given(m).slice(before) === 'Z', given(m));
  enter(m, '*tchan 5');
  check('*tchan on a stream already ours: the old channel is closed first', given(m).endsWith('ZC') && stream(m, 5) !== 0, given(m));
  const refused = enter(m, '*tchan 2');
  check('*tchan on stream 2 (the screen, S): "J Invalid I/O device"', /J Invalid I\/O device/.test(refused) && stream(m, 2) !== 0, refused);
  const stockClose = enter(m, '{CLOSE #}3');
  check('CLOSE of a stock stream (3, the printer) works as stock through the close door', /0 OK/.test(stockClose) && m.added.commands.seen.entries[4] === 2, `${stockClose} close door ${m.added.commands.seen.entries[4]}`);
  enter(m, '{NEW}', 200);
  check('NEW: streams back to stock', stream(m, 5) === 0 && stream(m, 4) === 0);
}

{
  const m = fitted();
  enter(m, '10 *tchan 4: {PRINT} #4;"P";: {CLOSE #}4: {PRINT} "DONE"');
  const screen = enter(m, '{RUN}', 120);
  check('in a program: open, print, close, carry on', /DONE/.test(screen) && /0 OK, 10:/.test(screen) && given(m) === 'PC', `${screen} given ${given(m)}`);
  const listed = enter(m, '{LIST}', 80);
  check('the program is unharmed by the record coming and going', /10 \*TCHAN 4/.test(listed.replace(/ +/g, ' ')), listed);
}

{
  const m = fitted();
  const screen = enter(m, '*terr');
  const sel = m.bus.cpuBus.in(0x27);
  check('an error raised inside a command bank (RST 8): reported, slot 1 and the chosen register put back',
    /B Integer out of range/.test(screen) && m.added.memory.command === null && sel !== 0x34 && m.added.commands.seen.errors === 1, `${screen} bank ${m.added.memory.command} chosen ${sel}`);
}

done();
