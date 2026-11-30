// Tape, printer, streams and the storage words. Needs channels.mjs. See the notes at the top of ../api.mjs.
// The printer is a device INVENTED from the Technical Manual (see channels.mjs).
// A witness cannot see paper or tape: it shows that the reference did what the case is about (a report, what a
// LOAD brought back, or the printer's buffer and column read with PEEK). Paper and tape are compared exactly.
// Not here, because what comes out depends on the frame BREAK lands on, so on speed: BREAK while a SAVE is
// sending data, and BREAK while the printer is printing (so COPY has no E case: BREAK is its only report).
// OPEN # to anything but k, s, p is refused by the stock ROM. CAT FORMAT MOVE ERASE: the stock ROM rejects most
// forms as they are typed and answers the rest with J. So their N case is a refusal.
"use strict";

const SLOW = 6000;                                   // frames: a whole screen takes about 2300
const PRESS = [{ keys: [['ENTER']] }, { check: true }];   // SAVE's "press any key"
const WAIT_FOR_TAPE_END = 700;                       // frames: longer than any short tape here

const enter = (...lines) => lines.map((text) => ({ enter: text }));
const c = (id, covers, kinds, steps, witness) => ({ id: `io-${id}`, covers, kinds, steps, witness });
// A SAVE: lines to set up, then the SAVE line and the key press.
const save = (id, covers, kinds, setUp, command, witness) => c(id, covers, kinds, [...enter(...setUp, command), ...PRESS], witness);
const tape = (from) => ({ tape: { fromSave: `io-${from}` } });
// A tape command that never finds what it wants: wait until the tape is over, then BREAK.
const search = (command) => [{ type: command }, { keys: [['ENTER']] }, { frames: WAIT_FOR_TAPE_END }, { brk: true }, { check: true }];
const BROKE = /^D BREAK - CONT repeats, 0:1$/;
const TAPE_ERROR = /^R Tape loading error, 0:1$/;
const SAVED = { report: /^0 OK, 0:2$/, screen: /^saved$/m };
const REM_AND_PRINT = ['10 {REM} alpha', '20 {PRINT} "beta"'];
const SET_BYTES = '{CLEAR} 59999: {POKE} 60000,11: {POKE} 60001,22: {POKE} 60002,33';
const PEEK3 = (at) => `{PRINT} {PEEK} ${at};" ";{PEEK} ${at + 1};" ";{PEEK} ${at + 2}`;
const SET_NUMBERS = '{DIM} n(3): {LET} n(1)=1.5: {LET} n(3)=-7';
const PICTURE = '{PRINT} "HELLO SCREEN": {PLOT} 100,100: {DRAW} 40,20: {PRINT} {AT} 12,3; {INK} 2; {PAPER} 6;"tint"';

// The two blocks the reference sends for SAVE "prog" of REM_AND_PRINT (copied from its tape output), to be damaged.
const bytes = (text) => text.split(' ').map((h) => parseInt(h, 16));
const HEADER = bytes('00 00 70 72 6f 67 20 20 20 20 20 20 1b 00 00 80 1b 00 8a');
const DATA = bytes('ff 00 0a 09 00 20 ea 20 61 6c 70 68 61 0d 00 14 0a 00 20 f5 20 22 62 65 74 61 22 0d 9b');
const flipped = (block, at) => block.map((b, i) => (i === at ? b ^ 1 : b));
const BAD_CHECKSUM = [HEADER, flipped(DATA, DATA.length - 1)];
const BAD_BYTE = [HEADER, flipped(DATA, 9)];
const SHORT_DATA = [HEADER, DATA.slice(0, 15)];
const BAD_HEADER = [flipped(HEADER, HEADER.length - 1), DATA];

const SAVES = [
  save('save-program', ['SAVE', 'PRINT'], ['N', 'C'], REM_AND_PRINT, '{SAVE} "prog": {PRINT} "saved"', SAVED),
  save('save-line', ['SAVE', 'LINE', 'PRINT'], ['N', 'C'], ['10 {PRINT} "skipped"', '20 {PRINT} "auto";7'],
    '{SAVE} "auto" {LINE} 20: {PRINT} "saved"', SAVED),
  save('save-line-10000', ['SAVE', 'LINE'], ['B', 'C'], ['10 {REM} x'], '{SAVE} "far" {LINE} 10000: {PRINT} "saved"', SAVED),
  save('save-variables', ['SAVE', 'LET', 'DIM', 'FOR', 'TO'], ['N', 'C'],
    ['10 {REM} holds variables', '{LET} a=42: {LET} t$="kept": {DIM} z(2): {LET} z(2)=9: {FOR} i=1 {TO} 3'],
    '{SAVE} "vars": {PRINT} "saved"', SAVED),
  save('save-ten-letter-name', ['SAVE'], ['B', 'C'], ['10 {REM} x'], '{SAVE} "abcdefghij": {PRINT} "saved"', SAVED),
  save('save-code', ['SAVE', 'CODE', 'CLEAR', 'POKE'], ['N', 'C'], [SET_BYTES], '{SAVE} "code" {CODE} 60000,3: {PRINT} "saved"', SAVED),
  save('save-code-nothing', ['SAVE', 'CODE'], ['B', 'C'], [], '{SAVE} "none" {CODE} 30000,0: {PRINT} "saved"', SAVED),
  save('save-code-top', ['SAVE', 'CODE'], ['B', 'C'], [], '{SAVE} "top" {CODE} 65534,2: {PRINT} "saved"', SAVED),
  c('save-screen', ['SAVE', 'SCREEN$', 'PRINT', 'PLOT', 'DRAW', 'AT', 'INK', 'PAPER'], ['N', 'C'],
    [{ limit: SLOW }, ...enter(PICTURE, '{SAVE} "pic" {SCREEN$}'), ...PRESS], { report: /^0 OK, 0:1$/, screen: /^HELLO SCREEN$/m }),
  save('save-data-numbers', ['SAVE', 'DATA', 'DIM', 'LET'], ['N', 'C'], [SET_NUMBERS], '{SAVE} "nums" {DATA} n(): {PRINT} "saved"', SAVED),
  save('save-data-strings', ['SAVE', 'DATA', 'DIM', 'LET'], ['N', 'C'], ['{DIM} w$(2,4): {LET} w$(1)="ab": {LET} w$(2)="wxyz"'],
    '{SAVE} "strs" {DATA} w$(): {PRINT} "saved"', SAVED),
  save('save-data-plain-string', ['SAVE', 'DATA', 'LET'], ['B', 'C'], ['{LET} p$="plain"'], '{SAVE} "one" {DATA} p$(): {PRINT} "saved"', SAVED),
  save('save-from-program', ['SAVE', 'RUN', 'PRINT'], ['N', 'C'], ['10 {SAVE} "self": {PRINT} "after"'], '{RUN}',
    { report: /^0 OK, 10:2$/, screen: /^after$/m }),
  c('save-two-programs', ['SAVE', 'NEW', 'REM', 'PRINT'], ['N', 'C'],
    [...enter('10 {REM} first one', '{SAVE} "one"'), ...PRESS, ...enter('{NEW}', '10 {REM} second one', '{SAVE} "two": {PRINT} "saved"'), ...PRESS],
    SAVED),
  c('save-code-then-program', ['SAVE', 'CODE', 'CLEAR', 'POKE', 'REM', 'PRINT'], ['N', 'C'],
    [...enter(SET_BYTES, '{SAVE} "code" {CODE} 60000,3'), ...PRESS, ...enter('10 {REM} behind code', '{SAVE} "behind": {PRINT} "saved"'), ...PRESS],
    SAVED),
  // At the prompt every key means "go", BREAK too: the stock ROM saves.
  c('save-break-at-prompt', ['SAVE'], ['B', 'C'],
    [...enter('10 {REM} alpha', '{SAVE} "prog"'), { keys: [['CS', 'SPACE']] }, { check: true }], { report: /^0 OK, 0:1$/ }),
];

const SAVE_REFUSALS = [
  c('save-empty-name', ['SAVE'], ['E'], enter('{SAVE} ""'), { report: /^F Invalid file name, 0:1$/ }),
  c('save-long-name', ['SAVE'], ['E', 'B'], enter('{SAVE} "abcdefghijk"'), { report: /^F Invalid file name, 0:1$/ }),
  c('save-data-no-array', ['SAVE', 'DATA'], ['E'], enter('{SAVE} "a" {DATA} z()'), { report: /^2 Variable not found, 0:1$/ }),
  c('save-line-negative', ['SAVE', 'LINE'], ['E', 'B'], enter('{SAVE} "a" {LINE} -1'), { report: /^B Integer out of range, 0:1$/ }),
  c('save-code-too-high', ['SAVE', 'CODE'], ['E', 'B'], enter('{SAVE} "a" {CODE} 65536,1'), { report: /^B Integer out of range, 0:1$/ }),
  c('save-syntax-bare', ['SAVE'], ['S'], enter('{SAVE}'), { report: /^SAVE \?L$/ }),
  c('save-syntax-number', ['SAVE'], ['S'], enter('{SAVE} 5'), { report: /^SAVE +5\?L$/ }),
  c('save-syntax-code-bare', ['SAVE', 'CODE'], ['S'], enter('{SAVE} "a" {CODE}'), { report: /^SAVE +"a" CODE \?L$/ }),
  c('save-syntax-code-one', ['SAVE', 'CODE'], ['S'], enter('{SAVE} "a" {CODE} 1'), { report: /^SAVE +"a" CODE +1\?L$/ }),
];

const LOADS = [
  c('load-program', ['LOAD', 'LIST'], ['N', 'C'], [tape('save-program'), ...enter('{LOAD} ""', '{LIST}')],
    { screen: /^ +10 REM +alpha\n +20 PRINT +"beta"$/m }),
  c('load-replaces-program', ['LOAD', 'LIST', 'LET', 'REM'], ['N', 'C'],
    [...enter('5 {REM} gone', '30 {REM} gone too', '{LET} q=1'), tape('save-program'), ...enter('{LOAD} "prog"', '{LIST}')],
    { screen: /^Program: prog\n +10 REM +alpha\n +20 PRINT +"beta"$/m }),
  c('load-autostart', ['LOAD'], ['N', 'C'], [tape('save-line'), ...enter('{LOAD} ""')],
    { report: /^0 OK, 20:1$/, screen: /^auto7$/m }),
  c('load-line-10000', ['LOAD', 'LIST'], ['B', 'C'], [tape('save-line-10000'), ...enter('{LOAD} ""', '{LIST}')],
    { screen: /^ +10 REM +x$/m }),
  c('load-variables', ['LOAD', 'PRINT'], ['N', 'C'], [tape('save-variables'), ...enter('{LOAD} ""', '{PRINT} a;t$;z(2);i')],
    { screen: /^42kept91$/m }),
  c('load-second-name', ['LOAD', 'LIST'], ['N', 'C'], [tape('save-two-programs'), ...enter('{LOAD} "two"', '{LIST}')],
    { screen: /^Program: one\n+Program: two\n +10 REM +second one$/m }),
  c('load-skips-code', ['LOAD', 'LIST'], ['B', 'C'], [tape('save-code-then-program'), ...enter('{LOAD} ""', '{LIST}')],
    { screen: /^Bytes: code\n+Program: behind\n +10 REM +behind code$/m }),
  c('load-code', ['LOAD', 'CODE', 'CLEAR', 'PRINT', 'PEEK'], ['N', 'C'],
    [tape('save-code'), ...enter('{CLEAR} 59999', '{LOAD} "" {CODE}', PEEK3(60000))], { screen: /^11 22 33$/m }),
  c('load-code-elsewhere', ['LOAD', 'CODE', 'CLEAR', 'PRINT', 'PEEK'], ['N', 'C'],
    [tape('save-code'), ...enter('{CLEAR} 59999', '{LOAD} "code" {CODE} 61000', PEEK3(61000))], { screen: /^11 22 33$/m }),
  c('load-code-longer-limit', ['LOAD', 'CODE', 'CLEAR', 'PRINT', 'PEEK'], ['B', 'C'],
    [tape('save-code'), ...enter('{CLEAR} 59999', '{LOAD} "" {CODE} 61000,4', PEEK3(61000))], { screen: /^11 22 33$/m }),
  c('load-code-short-limit', ['LOAD', 'CODE', 'CLEAR'], ['E', 'B', 'C'],
    [tape('save-code'), ...enter('{CLEAR} 59999', '{LOAD} "" {CODE} 61000,2')], { report: TAPE_ERROR, screen: /^Bytes: code$/m }),
  c('load-screen', ['LOAD', 'SCREEN$', 'CLS'], ['N', 'C'],
    [{ limit: SLOW }, tape('save-screen'), ...enter('{CLS}', '{LOAD} "" {SCREEN$}')], { report: /^0 OK, 0:1$/, screen: /^HELLO SCREEN$/m }),
  c('load-data-numbers', ['LOAD', 'DATA', 'PRINT'], ['N', 'C'],
    [tape('save-data-numbers'), ...enter('{LOAD} "" {DATA} m()', '{PRINT} m(1);" ";m(2);" ";m(3)')], { screen: /^1\.5 0 -7$/m }),
  c('load-data-over-array', ['LOAD', 'DATA', 'DIM', 'LET', 'PRINT'], ['B', 'C'],
    [...enter('{DIM} m(9): {LET} m(9)=5'), tape('save-data-numbers'), ...enter('{LOAD} "" {DATA} m()', '{PRINT} m(3)', '{PRINT} m(9)')],
    { report: /^3 Subscript wrong, 0:1$/, screen: /^-7$/m }),
  c('load-data-strings', ['LOAD', 'DATA', 'PRINT'], ['N', 'C'],
    [tape('save-data-strings'), ...enter('{LOAD} "strs" {DATA} q$()', '{PRINT} "<";q$(1);">";q$(2);">"')], { screen: /^<ab  >wxyz>$/m }),
  c('load-wrong-name', ['LOAD'], ['E', 'C'], [tape('save-program'), ...search('{LOAD} "other"')],
    { report: BROKE, screen: /^Program: prog$/m }),
  c('load-wrong-type', ['LOAD'], ['E', 'C'], [tape('save-code'), ...search('{LOAD} ""')], { report: BROKE, screen: /^Bytes: code$/m }),
  c('load-wrong-array-type', ['LOAD', 'DATA'], ['E', 'C'], [tape('save-data-numbers'), ...search('{LOAD} "" {DATA} q$()')],
    { report: BROKE, screen: /^Number array: nums$/m }),
  c('load-bad-checksum', ['LOAD'], ['E', 'C'], [{ tape: BAD_CHECKSUM }, ...enter('{LOAD} ""')],
    { report: TAPE_ERROR, screen: /^Program: prog$/m }),
  c('load-bad-byte', ['LOAD'], ['E', 'C'], [{ tape: BAD_BYTE }, ...enter('{LOAD} ""')], { report: TAPE_ERROR, screen: /^Program: prog$/m }),
  c('load-short-block', ['LOAD'], ['E', 'C'], [{ tape: SHORT_DATA }, ...enter('{LOAD} ""')],
    { report: TAPE_ERROR, screen: /^Program: prog$/m }),
  // A header with a bad checksum is passed over without a word: the good copy behind it is the one that loads.
  c('load-bad-header', ['LOAD', 'LIST'], ['B', 'C'], [{ tape: [...BAD_HEADER, HEADER, DATA] }, ...enter('{LOAD} ""', '{LIST}')],
    { screen: /^Program: prog\n +10 REM +alpha\n +20 PRINT +"beta"$/m }),
  c('load-break', ['LOAD', 'REM'], ['E'], [...enter('10 {REM} keep'), ...search('{LOAD} ""')], { report: BROKE }),
  c('load-in-program-break', ['LOAD', 'RUN'], ['E'],
    [...enter('10 {LOAD} ""'), { type: '{RUN}' }, { keys: [['ENTER']] }, { frames: 100 }, { brk: true }, { check: true }],
    { report: /^D BREAK - CONT repeats, 10:1$/ }),
  c('load-syntax-bare', ['LOAD'], ['S'], enter('{LOAD}'), { report: /^LOAD \?L$/ }),
  c('load-syntax-code-three', ['LOAD', 'CODE'], ['S'], enter('{LOAD} "a" {CODE} 1,2,3'), { report: /^LOAD +"a" CODE +1,2\?,3L$/ }),
];

const VERIFIES = [
  c('verify-program', ['VERIFY', 'PRINT'], ['N', 'C'], [...enter(...REM_AND_PRINT), tape('save-program'), ...enter('{VERIFY} "prog": {PRINT} "same"')],
    { report: /^0 OK, 0:2$/, screen: /^Program: prog\n+same$/m }),
  c('verify-program-differs', ['VERIFY'], ['E', 'C'], [...enter('10 {REM} alphb', '20 {PRINT} "beta"'), tape('save-program'), ...enter('{VERIFY} "prog"')],
    { report: TAPE_ERROR, screen: /^Program: prog$/m }),
  c('verify-program-shorter', ['VERIFY'], ['E', 'B', 'C'], [...enter('10 {REM} alpha'), tape('save-program'), ...enter('{VERIFY} ""')],
    { report: TAPE_ERROR, screen: /^Program: prog$/m }),
  c('verify-bad-checksum', ['VERIFY'], ['E', 'C'], [...enter(...REM_AND_PRINT), { tape: BAD_CHECKSUM }, ...enter('{VERIFY} ""')],
    { report: TAPE_ERROR, screen: /^Program: prog$/m }),
  c('verify-code', ['VERIFY', 'CODE', 'PRINT'], ['N', 'C'], [...enter(SET_BYTES), tape('save-code'), ...enter('{VERIFY} "" {CODE}: {PRINT} "same"')],
    { report: /^0 OK, 0:2$/, screen: /^Bytes: code\n+same$/m }),
  c('verify-code-differs', ['VERIFY', 'CODE', 'POKE'], ['E', 'C'],
    [...enter(SET_BYTES, '{POKE} 60001,23'), tape('save-code'), ...enter('{VERIFY} "" {CODE} 60000')], { report: TAPE_ERROR, screen: /^Bytes: code$/m }),
  c('verify-data', ['VERIFY', 'DATA', 'DIM', 'LET', 'PRINT'], ['N', 'C'],
    [...enter(SET_NUMBERS), tape('save-data-numbers'), ...enter('{VERIFY} "" {DATA} n(): {PRINT} "same"')],
    { report: /^0 OK, 0:2$/, screen: /^Number array: nums\n+same$/m }),
  c('verify-data-differs', ['VERIFY', 'DATA', 'LET'], ['E', 'C'],
    [...enter(SET_NUMBERS, '{LET} n(1)=2.5'), tape('save-data-numbers'), ...enter('{VERIFY} "" {DATA} n()')],
    { report: TAPE_ERROR, screen: /^Number array: nums$/m }),
  // The "Bytes:" message changes the screen that was saved, so the stock ROM cannot verify it.
  c('verify-screen', ['VERIFY', 'SCREEN$', 'PRINT', 'PLOT', 'DRAW', 'AT', 'INK', 'PAPER'], ['B', 'E', 'C'],
    [{ limit: SLOW }, ...enter(PICTURE), tape('save-screen'), ...enter('{VERIFY} "" {SCREEN$}')], { report: TAPE_ERROR, screen: /^Bytes: pic/m }),
  c('verify-wrong-name', ['VERIFY'], ['E', 'C'], [...enter(...REM_AND_PRINT), tape('save-program'), ...search('{VERIFY} "other"')],
    { report: BROKE, screen: /^Program: prog$/m }),
  c('verify-break', ['VERIFY'], ['E'], search('{VERIFY} ""'), { report: BROKE }),
  c('verify-syntax-bare', ['VERIFY'], ['S'], enter('{VERIFY}'), { report: /^VERIFY \?L$/ }),
];

const MERGES = [
  c('merge-program', ['MERGE', 'LIST', 'REM'], ['N', 'C'],
    [...enter('10 {REM} old ten', '15 {REM} fifteen', '30 {REM} thirty'), tape('save-program'), ...enter('{MERGE} "prog"', '{LIST}')],
    { screen: /^ +10 REM +alpha\n +15 REM +fifteen\n +20 PRINT +"beta"\n +30 REM +thirty$/m }),
  c('merge-into-nothing', ['MERGE', 'LIST'], ['B', 'C'], [tape('save-program'), ...enter('{MERGE} ""', '{LIST}')],
    { screen: /^ +10 REM +alpha\n +20 PRINT +"beta"$/m }),
  c('merge-no-autostart', ['MERGE', 'LIST', 'REM', 'PRINT'], ['B', 'C'],
    [...enter('10 {REM} old', '30 {PRINT} "x"'), tape('save-line'), ...enter('{MERGE} ""', '{LIST}')],
    { screen: /^ +10 PRINT +"skipped"\n +20 PRINT +"auto";7\n +30 PRINT +"x"$/m }),
  c('merge-variables', ['MERGE', 'LET', 'PRINT'], ['N', 'C'],
    [...enter('{LET} a=1: {LET} own=5'), tape('save-variables'), ...enter('{MERGE} ""', '{PRINT} a;" ";own;" ";t$')],
    { screen: /^42 5 kept$/m }),
  c('merge-bad-checksum', ['MERGE', 'REM'], ['E', 'C'], [...enter('10 {REM} keep'), { tape: BAD_CHECKSUM }, ...enter('{MERGE} ""')],
    { report: TAPE_ERROR, screen: /^Program: prog$/m }),
  c('merge-wrong-name', ['MERGE'], ['E', 'C'], [tape('save-program'), ...search('{MERGE} "other"')],
    { report: BROKE, screen: /^Program: prog$/m }),
  c('merge-code-tape', ['MERGE'], ['E', 'C'], [tape('save-code'), ...search('{MERGE} ""')], { report: BROKE, screen: /^Bytes: code$/m }),
  c('merge-break', ['MERGE'], ['E'], search('{MERGE} ""'), { report: BROKE }),
  c('merge-syntax-bare', ['MERGE'], ['S'], enter('{MERGE}'), { report: /^MERGE \?L$/ }),
  c('merge-syntax-code', ['MERGE', 'CODE'], ['S'], enter('{MERGE} "a" {CODE}'), { report: /^MERGE +"a" \?CODE L$/ }),
];

// ---- the printer -------------------------------------------------------------------------------------------
// P_POSN is 23679 (33 = left edge). The printer buffer is at 23296: 8 rows of 32 bytes.
const COLUMN = '{PEEK} 23679';
const CHARSET = '10 {FOR} i=32 {TO} 127: {LPRINT} {CHR$} i;: {NEXT} i';
const PRINTERS = [
  c('lprint-letters', ['LPRINT', 'PRINT', 'PEEK'], ['N', 'C'], enter(`{LPRINT} "ABC";: {PRINT} ${COLUMN};" ";{PEEK} 23392`),
    { report: /^0 OK, 0:2$/, screen: /^30 66$/m }),
  c('lprint-character-set', ['LPRINT', 'FOR', 'TO', 'NEXT', 'CHR$', 'RUN', 'PRINT'], ['N', 'B', 'C'],
    enter(CHARSET, '20 {PRINT} "i=";i', '{RUN}'), { report: /^0 OK, 20:1$/, screen: /^i=128$/m }),
  c('lprint-graphics-and-udg', ['LPRINT', 'FOR', 'TO', 'NEXT', 'CHR$', 'RUN', 'PRINT', 'PEEK'], ['B', 'C'],
    enter('10 {FOR} i=128 {TO} 164: {LPRINT} {CHR$} i;: {NEXT} i', `20 {PRINT} ${COLUMN}`, '{RUN}'), { screen: /^28$/m }),
  c('lprint-keyword-codes', ['LPRINT', 'CHR$', 'PRINT', 'PEEK'], ['B', 'C'], enter(`{LPRINT} {CHR$} 245;{CHR$} 165;: {PRINT} ${COLUMN}`),
    { screen: /^23$/m }),
  c('lprint-numbers-and-separators', ['LPRINT'], ['N', 'C'], enter('{LPRINT} 1/3,-2\'"next line";1e10\'{PI}'), { report: /^0 OK, 0:1$/ }),
  c('lprint-wraps', ['LPRINT', 'PRINT', 'PEEK'], ['B', 'C'], enter(`{LPRINT} "0123456789012345678901234567890123456789";: {PRINT} ${COLUMN}`),
    { screen: /^25$/m }),
  c('lprint-tab', ['LPRINT', 'TAB', 'PRINT', 'PEEK'], ['N', 'C'], enter(`{LPRINT} {TAB} 10;"x";: {PRINT} ${COLUMN}`), { screen: /^22$/m }),
  c('lprint-at', ['LPRINT', 'AT', 'PRINT', 'PEEK'], ['B', 'C'], enter(`{LPRINT} {AT} 5,7;"x";: {PRINT} ${COLUMN}`), { screen: /^25$/m }),
  c('lprint-inverse', ['LPRINT', 'INVERSE', 'PRINT', 'PEEK'], ['N', 'C'],
    enter('{LPRINT} {INVERSE} 1;"A";: {PRINT} {PEEK} 23392;" ";{PEEK} 23424'), { screen: /^189 129$/m }),
  c('lprint-over-and-colours', ['LPRINT', 'OVER', 'INK', 'PAPER', 'FLASH', 'BRIGHT'], ['B', 'C'],
    enter('{LPRINT} {INK} 2; {PAPER} 5; {FLASH} 1; {BRIGHT} 1; {OVER} 1;"AB"'), { report: /^0 OK, 0:1$/ }),
  c('lprint-to-screen-stream', ['LPRINT'], ['B', 'C'], enter('{LPRINT} #2;"to the screen"'), { screen: /^to the screen$/m }),
  c('lprint-nothing', ['LPRINT'], ['B', 'C'], enter('{LPRINT}'), { report: /^0 OK, 0:1$/ }),
  c('lprint-no-variable', ['LPRINT'], ['E', 'C'], enter('{LPRINT} "before";zz'), { report: /^2 Variable not found, 0:1$/ }),
  c('lprint-at-off-paper', ['LPRINT', 'AT'], ['E', 'B'], enter('{LPRINT} {AT} 0,32;1'), { report: /^B Integer out of range, 0:1$/ }),
  c('lprint-syntax', ['LPRINT'], ['S'], enter('{LPRINT} 1)'), { report: /^LPRINT +1\?\)L$/ }),
  c('llist-program', ['LLIST', 'PRINT', 'REM', 'FOR', 'TO', 'NEXT', 'PEEK'], ['N', 'C'],
    enter('10 {REM} one', '20 {FOR} i=1 {TO} 3: {PRINT} i;" a long line that has to wrap on paper": {NEXT} i', `{LLIST} : {PRINT} "listed ";${COLUMN}`),
    { report: /^0 OK, 0:2$/, screen: /^listed 33$/m }),
  c('llist-from-line', ['LLIST', 'REM', 'PRINT', 'PEEK'], ['N', 'B', 'C'],
    enter('10 {REM} one', '20 {REM} two', '30 {REM} three', '{LLIST} 20: {PRINT} {PEEK} 23625+256*{PEEK} 23626'),
    { report: /^0 OK, 0:2$/, screen: /^20$/m }),
  c('llist-long', ['LLIST', 'REM', 'STOP'], ['B', 'C'],
    enter(...Array.from({ length: 26 }, (_, i) => `${(i + 1) * 10} {REM} row ${i + 1}`), '{LLIST} : {STOP}'),
    { report: /^9 STOP statement, 0:2$/ }),
  c('llist-empty', ['LLIST', 'STOP'], ['B', 'C'], enter('{LLIST} : {STOP}'), { report: /^9 STOP statement, 0:2$/ }),
  c('llist-to-screen-stream', ['LLIST', 'REM'], ['B', 'C'], enter('10 {REM} shown', '{LLIST} #2'), { screen: /^ +10 REM +shown$/m }),
  c('llist-out-of-range', ['LLIST'], ['E', 'B'], enter('{LLIST} 70000'), { report: /^B Integer out of range, 0:1$/ }),
  c('llist-syntax', ['LLIST'], ['S'], enter('{LLIST} 1)'), { report: /^LLIST +1\?\)L$/ }),
  c('copy-picture', ['COPY', 'PRINT', 'PLOT', 'DRAW', 'AT', 'INK', 'PAPER'], ['N', 'C'], enter(`${PICTURE}: {COPY}`),
    { report: /^0 OK, 0:5$/, screen: /^HELLO SCREEN$/m }),
  // 22 rows are copied; the two lower rows are not.
  c('copy-edge-rows', ['COPY', 'PRINT', 'AT', 'PLOT', 'INVERSE', 'RUN'], ['B', 'C'],
    enter('10 {PRINT} "first row": {PRINT} {AT} 21,22; {INVERSE} 1;"last cell!";: {PLOT} 255,0: {COPY}: {PRINT} {AT} 10,0;"copied"', '{RUN}'),
    { screen: /^first row[^]*^copied$/m }),
  c('copy-blank', ['COPY', 'CLS', 'STOP'], ['B', 'C'], enter('{CLS} : {COPY} : {STOP}'), { report: /^9 STOP statement, 0:3$/ }),
  c('copy-syntax', ['COPY'], ['S'], enter('{COPY} 1'), { report: /^COPY +\?1L$/ }),
];

// ---- streams -------------------------------------------------------------------------------------------------
const NO_STREAM = /^O Invalid stream, 0:1$/;
const NO_DEVICE = /^J Invalid I\/O device, 0:1$/;
const STREAMS = [
  c('open-printer-stream', ['OPEN #', 'PRINT', 'PEEK'], ['N', 'C'],
    enter('{OPEN #} 5,"p": {PRINT} #5;"AB";: {PRINT} #2;' + COLUMN + ';" ";{PEEK} 23393'),
    { report: /^0 OK, 0:3$/, screen: /^31 124$/m }),
  c('open-screen-stream', ['OPEN #', 'PRINT'], ['N'], enter('{OPEN #} 4,"s"', '{PRINT} #4;"through four"'), { screen: /^through four$/m }),
  c('open-capital-letter', ['OPEN #', 'PRINT'], ['B'], enter('{OPEN #} 15,"S"', '{PRINT} #15;"fifteen"'), { screen: /^fifteen$/m }),
  c('open-keyboard-stream', ['OPEN #', 'INPUT', 'PRINT', 'RUN'], ['N'],
    enter('10 {OPEN #} 4,"k": {INPUT} #4;a$: {PRINT} #2;"got ";a$', '{RUN}', 'typed'), { report: /^0 OK, 10:3$/, screen: /^got typed$/m }),
  c('open-lower-screen', ['OPEN #', 'PRINT', 'RUN'], ['N'],
    enter('10 {OPEN #} 4,"k": {PRINT} #4;"down low";: {PRINT} #2; {CODE} {INKEY$} #4', '{RUN}'), { report: /^0 OK, 10:3$/, screen: /^0$/m }),
  c('open-over-stream-2', ['OPEN #', 'PRINT'], ['B', 'C'], enter('{OPEN #} 2,"p"', '{PRINT} "on paper"', '{OPEN #} 2,"s"', '{PRINT} "on screen"'),
    { screen: /^on screen$/m }),
  c('open-printer-stream-to-screen', ['OPEN #', 'LPRINT'], ['B'], enter('{OPEN #} 3,"s"', '{LPRINT} "lp on screen"'), { screen: /^lp on screen$/m }),
  c('open-again', ['OPEN #', 'PRINT'], ['B', 'C'], enter('{OPEN #} 4,"s"', '{OPEN #} 4,"p"', '{PRINT} #4;"which": {PRINT} "done"'), { screen: /^done$/m }),
  c('open-list-and-print', ['OPEN #', 'LIST', 'REM', 'PRINT'], ['N', 'C'],
    enter('10 {REM} to paper', '{OPEN #} 7,"p"', '{LIST} #7: {PRINT} "sent"'), { report: /^0 OK, 0:2$/, screen: /^sent$/m }),
  c('stream-switching', ['PRINT'], ['N', 'C'], enter('{PRINT} #2;"a";#3;"b";#2;"c"'), { screen: /^ac$/m }),
  c('stream-lower-print', ['PRINT'], ['N'], enter('{PRINT} #1;"low line"'), { report: /^0 OK, 0:1$/ }),
  c('stream-inkey-keyboard', ['PRINT', 'INKEY$'], ['N'], enter('{PRINT} "<";{INKEY$} #1;">"'), { screen: /^<>$/m }),
  c('stream-input', ['INPUT', 'PRINT', 'RUN'], ['N'], enter('10 {INPUT} #1;a$: {PRINT} "got ";a$', '{RUN}', 'word'),
    { report: /^0 OK, 10:2$/, screen: /^got word$/m }),
  c('stream-inkey-screen', ['PRINT', 'INKEY$'], ['E'], enter('{PRINT} "<";{INKEY$} #2;">"'), { report: NO_DEVICE, screen: /^<$/m }),
  c('stream-input-screen', ['INPUT', 'RUN'], ['E'], enter('10 {INPUT} #2;a$', '{RUN}'), { report: /^J Invalid I\/O device, 10:1$/ }),
  c('stream-print-unopened', ['PRINT'], ['E'], enter('{PRINT} #5;1'), { report: NO_STREAM }),
  c('stream-list-unopened', ['LIST', 'REM'], ['E'], enter('10 {REM} x', '{LIST} #4'), { report: NO_STREAM }),
  c('stream-number-too-big', ['PRINT'], ['E', 'B'], enter('{PRINT} #16;1'), { report: NO_STREAM }),
  c('open-unknown-channel', ['OPEN #'], ['E'], enter('{OPEN #} 4,"x"'), { report: NO_DEVICE }),
  c('open-r-channel', ['OPEN #'], ['E', 'B'], enter('{OPEN #} 4,"r"'), { report: NO_DEVICE }),
  c('open-empty-name', ['OPEN #'], ['E', 'B'], enter('{OPEN #} 4,""'), { report: NO_DEVICE }),
  c('open-long-name', ['OPEN #'], ['E', 'B'], enter('{OPEN #} 4,"sc"'), { report: NO_DEVICE }),
  c('open-stream-16', ['OPEN #'], ['E', 'B'], enter('{OPEN #} 16,"s"'), { report: NO_STREAM }),
  c('open-negative-stream', ['OPEN #'], ['E', 'B'], enter('{OPEN #} -1,"s"'), { report: /^B Integer out of range, 0:1$/ }),
  c('open-syntax-no-channel', ['OPEN #'], ['S'], enter('{OPEN #} 4'), { report: /^OPEN # 4\?L$/ }),
  c('open-syntax-number-channel', ['OPEN #'], ['S'], enter('{OPEN #} 4,5'), { report: /^OPEN # 4,5\?L$/ }),
  c('close-opened', ['CLOSE #', 'OPEN #', 'PRINT'], ['N', 'E'], enter('{OPEN #} 4,"s"', '{PRINT} #4;"open"', '{CLOSE #} 4', '{PRINT} #4;"shut"'),
    { report: NO_STREAM, screen: /^open$/m }),
  c('close-unopened', ['CLOSE #', 'STOP'], ['B'], enter('{CLOSE #} 9: {STOP}'), { report: /^9 STOP statement, 0:2$/ }),
  c('close-restores-screen', ['CLOSE #', 'OPEN #', 'PRINT'], ['N', 'B', 'C'],
    enter('{OPEN #} 2,"p"', '{PRINT} "on paper"', '{CLOSE #} 2', '{PRINT} "back"'), { screen: /^back$/m }),
  c('close-restores-printer', ['CLOSE #', 'OPEN #', 'LPRINT', 'PRINT'], ['B', 'C'],
    enter('{OPEN #} 3,"s"', '{CLOSE #} 3', '{LPRINT} "paper again": {PRINT} "done"'), { screen: /^done$/m }),
  c('close-standard-stream', ['CLOSE #', 'PRINT'], ['B'], enter('{CLOSE #} 0: {CLOSE #} 1', '{PRINT} #1;"": {PRINT} "still here"'),
    { report: /^0 OK, 0:2$/, screen: /^still here$/m }),
  c('close-stream-16', ['CLOSE #'], ['E', 'B'], enter('{CLOSE #} 16'), { report: NO_STREAM }),
  c('close-negative-stream', ['CLOSE #'], ['E', 'B'], enter('{CLOSE #} -1'), { report: /^B Integer out of range, 0:1$/ }),
  c('close-syntax-bare', ['CLOSE #'], ['S'], enter('{CLOSE #}'), { report: /^CLOSE #\?L$/ }),
  c('close-syntax-string', ['CLOSE #'], ['S'], enter('{CLOSE #} "a"'), { report: /^CLOSE # "a"\?L$/ }),
];

// ---- storage words ---------------------------------------------------------------------------------------------
// The same shape for all four: a string, a comma, anything more -> accepted, then J. Everything else is rejected.
const STORAGE = ['CAT', 'FORMAT', 'MOVE', 'ERASE'].flatMap((word) => {
  const name = word.toLowerCase();
  const rejected = (id, text, report) => c(`${name}-syntax-${id}`, [word], ['S'], enter(`{${word}}${text}`), { report });
  return [
    c(`${name}-two-strings`, [word], ['N', 'E'], enter(`{${word}} "a","b"`), { report: NO_DEVICE }),
    c(`${name}-string-and-number`, [word], ['E', 'B'], enter(`{${word}} "a",1`), { report: NO_DEVICE }),
    c(`${name}-three-in-program`, [word, 'PRINT', 'RUN'], ['E', 'B'],
      enter(`10 {PRINT} "before": {${word}} "a","b","c": {PRINT} "after"`, '{RUN}'),
      { report: /^J Invalid I\/O device, 10:2$/, screen: /^before$/m }),
    rejected('bare', '', new RegExp(`^${word} \\?L$`)),
    rejected('one-string', ' "a"', new RegExp(`^${word} +"a"\\?L$`)),
    rejected('stream', ' #4', new RegExp(`^${word} +\\?#4L$`)),
    rejected('number-first', ' 1,2', new RegExp(`^${word} +1\\?,2L$`)),
  ];
});

export default [...SAVES, ...SAVE_REFUSALS, ...LOADS, ...VERIFIES, ...MERGES, ...PRINTERS, ...STREAMS, ...STORAGE];
