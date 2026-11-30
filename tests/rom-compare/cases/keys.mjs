// Real keys: every chord goes through the key matrix and the ROM's own decoder. Nothing here is injected except
// set-up lines and the "dump" command that makes the ROM show, as numbers, the bytes the keys stored.
// A key table that differs by one entry stores a different byte, so the dump and the program bytes differ.
"use strict";

import { TOKENS } from '../api.mjs';
import {
  keysFor, KEYWORD_KEYS, EXTEND, GRAPHICS, CAPS_LOCK, EDIT, TRUE_VIDEO, INVERSE_VIDEO, LEFT, DOWN, UP, RIGHT,
  DELETE_KEY, BREAK, ENTER, LETTERS, DIGITS, K_WORDS, SYMBOL_WORDS, E_WORDS, E_SHIFT_WORDS, E_DIGIT_WORDS,
  SYMBOL_CHARS, EXTENDED_CHARS,
} from '../keymap.mjs';

const cases = [];
const add = (id, covers, kinds, steps, witness) => cases.push({ id: `keys-${id}`, covers, kinds, steps, witness });

const CHECK = { check: true };
const press = (...chords) => ({ keys: chords });
const typed = (text) => ({ keys: keysFor(text) });
const line = (text) => [{ keys: [...keysFor(text), ENTER] }, CHECK];
const chars = (text) => Array.from(text, (c) => c.charCodeAt(0));
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Print every byte after "1 REM" in the only program line, each followed by "."; the text may wrap anywhere.
const DUMP = '{FOR} i=5+{PEEK} 23635+256*{PEEK} 23636 {TO} {PEEK} 23627+256*{PEEK} 23628-2: {PRINT} {PEEK} i;".";: {NEXT} i';
const dumped = (bytes) => new RegExp(`^${[...bytes.map((b) => `${b}.`).join('')].map(escape).join('\\n?')}(?=\\n\\n|$)`);

// "1 REM" then the chords then ENTER, all real keys; the line must hold exactly `bytes` after REM.
function rem(id, covers, chords, bytes) {
  add(id, covers, ['K'], [
    { limit: 6000 },
    { keys: [['1'], [K_WORDS.REM], ...chords, ENTER] }, CHECK,
    { enter: DUMP },
  ], { screen: dumped(bytes) });
}
const slices = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
const byKey = (table) => Object.fromEntries(Object.entries(table).map(([word, key]) => [key, word]));
const COLON = ['SS', 'Z'];

// ---- keyword mode: every letter at a K cursor (after ":"), alone and with CAPS SHIFT ----------------------
for (const [name, shift] of [['k', []], ['k-capsshift', ['CS']]]) {
  slices(Object.entries(K_WORDS), 7).forEach((group, i) => {
    // PAUSE is claimed by keys-run-pause only: a case that covers it must time the PAUSE.
    rem(`${name}-words-${i + 1}`, group.map(([w]) => w).filter((w) => w !== 'PAUSE'),
      group.flatMap(([, key]) => [COLON, [...shift, key]]),
      group.flatMap(([w]) => [58, TOKENS[w]]));
  });
}
// THEN also gives a K cursor.
rem('k-after-then', ['THEN', 'PRINT', 'CLS'], [['SS', 'G'], ['P'], ['SS', 'G'], ['V']],
  [TOKENS.THEN, TOKENS.PRINT, TOKENS.THEN, TOKENS.CLS]);
// DELETE: CAPS SHIFT + 0 where a command goes.
rem('k-delete-word', ['DELETE'], [COLON, DELETE_KEY, ['A']], [58, TOKENS.DELETE, ...chars('a')]);

// ---- L and C modes: letters, digits, space ----------------------------------------------------------------
rem('l-letters', [], LETTERS.map((k) => [k]), chars('abcdefghijklmnopqrstuvwxyz'));
rem('l-capitals', [], LETTERS.map((k) => ['CS', k]), chars('ABCDEFGHIJKLMNOPQRSTUVWXYZ'));
rem('l-digits-space', [], [...DIGITS.map((k) => [k]), ['SPACE'], ['CS', 'SPACE'], ['SS', 'SPACE'], ['A']],
  chars('0123456789   a'));
rem('c-capslock', [], [CAPS_LOCK, ...LETTERS.map((k) => [k]), ['CS', 'Q'], ...DIGITS.map((k) => [k]), ['SS', 'P'], ['SS', 'N'],
  CAPS_LOCK, ['A']], chars('ABCDEFGHIJKLMNOPQRSTUVWXYZQ0123456789",a'));
// CAPS LOCK changes letters only: keywords, Extended Mode and symbols stay.
rem('c-capslock-words', ['PRINT', 'SIN', 'ASN', 'NOT'], [CAPS_LOCK, COLON, ['P'], EXTEND, ['Q'], EXTEND, ['SS', 'Q'], ['SS', 'S'], ['B'], CAPS_LOCK, ['B']],
  [58, TOKENS.PRINT, TOKENS.SIN, TOKENS.ASN, TOKENS.NOT, ...chars('Bb')]);

// ---- SYMBOL SHIFT -----------------------------------------------------------------------------------------
const symbolWordAt = byKey(SYMBOL_WORDS), symbolCharAt = byKey(SYMBOL_CHARS);
const symbolByte = (key) => (symbolWordAt[key] ? TOKENS[symbolWordAt[key]] : symbolCharAt[key].charCodeAt(0));
slices(LETTERS, 13).forEach((group, i) => {
  rem(`sym-letters-${i + 1}`, group.flatMap((k) => symbolWordAt[k] ?? []), group.map((k) => ['SS', k]), group.map(symbolByte));
});
rem('sym-digits', [], DIGITS.map((k) => ['SS', k]), DIGITS.map(symbolByte));

// ---- Extended Mode ----------------------------------------------------------------------------------------
const eAt = byKey(E_WORDS), eShiftAt = byKey(E_SHIFT_WORDS), eDigitAt = byKey(E_DIGIT_WORDS), extCharAt = byKey(EXTENDED_CHARS);
slices(LETTERS, 9).forEach((group, i) => {
  rem(`e-letters-${i + 1}`, group.map((k) => eAt[k]), group.flatMap((k) => [EXTEND, [k]]), group.map((k) => TOKENS[eAt[k]]));
});
for (const [name, shift] of [['e-symshift', 'SS'], ['e-capsshift', 'CS']]) {
  slices(LETTERS, 9).forEach((group, i) => {
    rem(`${name}-letters-${i + 1}`, group.flatMap((k) => eShiftAt[k] ?? []), group.flatMap((k) => [EXTEND, [shift, k]]),
      group.map((k) => (eShiftAt[k] ? TOKENS[eShiftAt[k]] : extCharAt[k].charCodeAt(0))));
  });
}
rem('e-symshift-digits', DIGITS.map((k) => eDigitAt[k]), DIGITS.flatMap((k) => [EXTEND, ['SS', k]]), DIGITS.map((k) => TOKENS[eDigitAt[k]]));
// Extended Mode with a digit stores a colour control and its number: 16 INK, 17 PAPER, 18 FLASH, 19 BRIGHT.
const COLOURS = [...'01234567'];
rem('e-digits-paper', [], COLOURS.flatMap((k) => [EXTEND, [k]]), COLOURS.flatMap((k) => [17, Number(k)]));
rem('e-digits-ink', [], COLOURS.flatMap((k) => [EXTEND, ['CS', k]]), COLOURS.flatMap((k) => [16, Number(k)]));
rem('e-digits-bright-flash', [], [EXTEND, ['8'], EXTEND, ['9'], EXTEND, ['CS', '8'], EXTEND, ['CS', '9']],
  [19, 0, 19, 1, 18, 0, 18, 1]);
// Extended Mode lasts for one key, and a second EXTEND leaves it.
rem('e-one-key', ['SIN'], [EXTEND, ['Q'], ['W'], EXTEND, EXTEND, ['Q'], EXTEND, ['SPACE'], ['Q']],
  [TOKENS.SIN, ...chars('wq q')]);
rem('video-keys', [], [TRUE_VIDEO, ['A'], INVERSE_VIDEO, ['B'], TRUE_VIDEO, ['C']], [20, 0, 97, 20, 1, 98, 20, 0, 99]);

// ---- graphics mode ----------------------------------------------------------------------------------------
const MOSAIC_KEYS = [...'12345678'];
const MOSAIC = [0x81, 0x82, 0x83, 0x84, 0x85, 0x86, 0x87, 0x80];
rem('g-mosaic', [], [GRAPHICS, ...MOSAIC_KEYS.map((k) => [k]), GRAPHICS, ['A']], [...MOSAIC, 97]);
for (const [name, shift] of [['capsshift', 'CS'], ['symshift', 'SS']]) {
  rem(`g-mosaic-${name}`, [], [GRAPHICS, ...MOSAIC_KEYS.map((k) => [shift, k]), ['9'], ['A']], [...MOSAIC.map((b) => b ^ 0x0F), 97]);
}
// A to U are the user graphics 144-164; V to Z carry on into the first five keyword codes.
const graphicByte = (key) => 0x90 + LETTERS.indexOf(key);
for (const [name, shift] of [['', []], ['-capsshift', ['CS']], ['-symshift', ['SS']]]) {
  slices(LETTERS, 13).forEach((group, i) => {
    rem(`g-letters${name}-${i + 1}`, i ? ['RND', 'INKEY$', 'PI', 'FN', 'POINT'] : [],
      [GRAPHICS, ...group.map((k) => [...shift, k]), GRAPHICS], group.map(graphicByte));
  });
}
rem('g-delete-and-exit', [], [GRAPHICS, ['A'], ['B'], ['0'], ['C'], ['9'], ['A'], GRAPHICS, ['D'], GRAPHICS, ['D']],
  [0x90, 0x92, 97, 0x93, 100]);

// CAPS SHIFT or SYMBOL SHIFT with ENTER is ENTER.
add('enter-shifted', ['REM'], ['K'], [
  press(['1'], ['E'], ['A'], ['CS', 'ENTER']), CHECK,
  press(['2'], ['E'], ['B'], ['SS', 'ENTER']), CHECK,
], { screen: /^ +1 REM a\n +2>REM b$/m });

// ---- the cursor letter ------------------------------------------------------------------------------------
for (const [name, chords, shown] of [
  ['cursor-k', [['1'], ['E'], COLON], /^1 REM :K$/],
  ['cursor-l', [['1'], ['E'], ['A']], /^1 REM aL$/],
  ['cursor-c', [['E'], ['A'], CAPS_LOCK], /^REM aC$/],
  ['cursor-e', [['E'], ['A'], EXTEND], /^REM aE$/],
  ['cursor-g', [['E'], ['A'], GRAPHICS], /^REM aG$/],
  ['cursor-k-after-then', [['E'], ['A'], ['SS', 'G']], /^REM a THEN K$/],
  ['cursor-l-in-quotes', [['E'], ['SS', 'P'], COLON], /^REM ":L$/],
]) add(name, [], ['K'], [press(...chords), CHECK], { report: shown });

// ---- whole statements, run --------------------------------------------------------------------------------
// covers lists only the words the keys leave in a stored line; direct commands (RUN, CONTINUE, DELETE) are
// proved by their effect, and by the keyword-mode cases above.
add('run-pause', ['PAUSE'], ['K', 'N'], [...line('10{PAUSE} 150'), { enter: '{RUN}', timed: true }], { report: /^0 OK, 10:1$/ });
add('run-expression', ['PRINT', 'SIN', 'LEN', '<=', 'AND', 'NOT', 'CHR$'], ['K', 'N'], [
  ...line('10{PRINT} {SIN} 0+{LEN} "ab";" ";2{<=}3 {AND} {NOT} 0;" ";{CHR$} 65'),
  ...line('{RUN}'),
], { screen: /^2 1 A$/m });
add('run-functions', ['PRINT', 'INT', 'ABS', 'SGN', 'SQR', 'VAL', 'CODE', 'STR$', 'USR', 'PEEK', 'LN', 'EXP', 'COS', 'TAN', 'ATN', 'PI', 'ASN', 'ACS', 'VAL$'], ['K', 'N'], [
  { limit: 4000 },
  ...line("10{PRINT} {INT} 3.7'{ABS} -2'{SGN} -9'{SQR} 16'{VAL} \"5+2\"'{CODE} \"A\"'{STR$} 12+\"z\"'{USR} \"b\"-{USR} \"a\"'{PEEK} 15616"),
  ...line("20{PRINT} {LN} 1'{EXP} 0'{COS} 0'{TAN} 0'{ATN} 0'{INT} (1000*{PI})'{ASN} 0'{ACS} 1'{VAL$} \"\"\"q\"\"\""),
  ...line('{RUN}'),
], { screen: /^0\n1\n1\n0\n0\n3141\n0\n0\nq$/m });
add('run-for-if-then', ['FOR', 'TO', 'STEP', 'IF', 'THEN', 'PRINT', 'NEXT'], ['K', 'N'], [
  ...line('10{FOR} i=5 {TO} 1 {STEP} -2'),
  ...line('20{IF} i{<>}3 {THEN} {PRINT} "n";i'),
  ...line('30{NEXT} i'),
  ...line('{RUN}'),
], { screen: /^n5\nn1$/m });
add('run-gosub-data', ['GO SUB', 'RETURN', 'READ', 'DATA', 'RESTORE', 'STOP', 'GO TO', 'LET', 'DIM', 'CLS'], ['K', 'N'], [
  ...line('10{DIM} a(2): {GO SUB} 100: {GO TO} 40'),
  ...line('40{STOP} '),
  ...line('100{READ} a(1): {RESTORE} : {READ} a(2): {LET} b=a(1)+a(2): {CLS} : {PRINT} "sum=";b: {RETURN} '),
  ...line('110{DATA} 21'),
  ...line('{RUN}'),
], { report: /^9 STOP statement, 40:1$/, screen: /^sum=42$/m });
add('run-def-fn', ['DEF FN', 'FN', 'PRINT'], ['K', 'N'], [
  ...line('10{DEF FN} s(x)=x*x: {PRINT} {FN} s(12)'),
  ...line('{RUN}'),
], { screen: /^144$/m });
add('run-screen-words', ['BORDER', 'INK', 'PAPER', 'FLASH', 'BRIGHT', 'INVERSE', 'OVER', 'CLS', 'PLOT', 'DRAW', 'CIRCLE', 'PRINT', 'ATTR', 'POINT', 'SCREEN$', 'AT', 'TAB'], ['K', 'N'], [
  { limit: 4000 },
  ...line('10{BORDER} 5: {INK} 1: {PAPER} 6: {FLASH} 0: {BRIGHT} 1: {INVERSE} 0: {OVER} 0: {CLS} '),
  ...line('20{PLOT} 10,10: {DRAW} 20,0: {CIRCLE} 128,88,30'),
  ...line('30{PRINT} {AT} 1,0;{ATTR} (0,0)\'{POINT} (20,10)\'{TAB} 3;"t"\'{SCREEN$} (3,3)'),
  ...line('{RUN}'),
], { screen: /^\n113\n1\n {3}t\nt$/m });
add('run-poke-etc', ['CLEAR', 'POKE', 'BIN', 'RANDOMIZE', 'OUT', 'PRINT', 'PEEK', 'RND', 'IN', '>=', 'FREE', 'STICK'], ['K', 'N'], [
  { limit: 4000 },
  ...line('10{CLEAR} 60000: {POKE} 60001,{BIN} 1010'),
  ...line('20{RANDOMIZE} 1: {OUT} 95,7'),
  ...line("30{PRINT} {PEEK} 60001'{RND} '{IN} 95{>=}0'{FREE} {>=}1000'{STICK} (1,1)"),
  ...line('{RUN}'),
], { screen: /^10\n\.0022735596\n1\n1\n0$/m });
add('run-new', ['REM'], ['K', 'N'], [
  ...line('10{REM} x'),
  { limit: 3000 },
  ...line('{NEW} '),
  ...line('10{REM} y'),
  ...line('{LIST} '),
], { screen: /^ +10 REM +y\n\n/ });
add('run-sound-beep', ['SOUND', 'BEEP', 'PRINT'], ['K', 'N', 'C'], [
  ...line('10{SOUND} 7,62;8,0: {BEEP} .1,5: {PRINT} "ok"'),
  ...line('{RUN}'),
], { screen: /^ok$/m });
add('run-on-err-reset', ['ON ERR', 'RESET', 'GO TO', 'PRINT'], ['K', 'N'], [
  ...line('10{ON ERR} {GO TO} 40'),
  ...line('20{PRINT} 1/0'),
  ...line('40{PRINT} "caught": {ON ERR} {RESET} '),
  ...line('{RUN}'),
], { report: /^0 OK, 40:2$/, screen: /^caught$/m });
add('delete-command', [], ['K', 'N'], [
  { enter: '10 {REM} a' }, { enter: '20 {REM} b' }, { enter: '30 {REM} c' },
  press(DELETE_KEY, ['1'], ['0'], ['SS', 'N'], ['2'], ['0'], ENTER), CHECK,
  ...line('{LIST} '),
], { screen: /^ +30 REM +c\n\n/ });

// ---- editing with the real keys ---------------------------------------------------------------------------
rem('edit-delete-key', [], [['A'], ['B'], ['C'], LEFT, DELETE_KEY, ['D']], chars('adc'));
rem('edit-left-right', [], [['A'], ['B'], LEFT, LEFT, ['C'], RIGHT, ['D'], RIGHT, RIGHT, RIGHT, ['E']], chars('cadbe'));
rem('edit-delete-keyword-whole', [], [['A'], ['SS', 'S'], DELETE_KEY, ['B']], chars('ab'));
// A K cursor turns the DELETE key into the DELETE command, also straight after a line number (stock behaviour);
// the next press, now at an L cursor, takes it away again.
add('delete-key-at-k', [], ['K'], [press(['1'], ['0'], DELETE_KEY), CHECK], { report: /^10 DELETE L$/ });
add('delete-key-at-k-twice', [], ['K'], [press(['1'], ['0'], DELETE_KEY, DELETE_KEY), CHECK], { report: /^10K$/ });
const TWO_LINES = [{ enter: '10 {PRINT} 12' }, { enter: '20 {REM} x' }];
add('edit-key', [], ['K'], [...TWO_LINES, press(EDIT), CHECK], { report: /^20K REM +x$/ });
add('edit-up-key', [], ['K'], [...TWO_LINES, press(UP), CHECK, press(EDIT), CHECK], { report: /^10K PRINT +12$/ });
add('edit-down-key', [], ['K'], [...TWO_LINES, press(UP), CHECK, press(DOWN), CHECK, press(EDIT), CHECK], { report: /^20K REM +x$/ });
add('edit-change-line', ['PRINT'], ['K', 'N'], [
  ...TWO_LINES, press(UP), CHECK, press(EDIT), CHECK,
  press(RIGHT, RIGHT, RIGHT, RIGHT, LEFT, ['3'], ENTER), CHECK,
], { screen: /^ +10> PRINT +312\n +20 REM +x$/m });
add('edit-clears-new-text', [], ['K'], [...TWO_LINES, typed('zzz'), CHECK, press(EDIT), CHECK], { report: /^20K REM +x$/ });

// ---- BREAK, CONTINUE, STOP in INPUT -----------------------------------------------------------------------
const startRun = [{ type: '{RUN}' }, press(ENTER), { frames: 30 }];
add('break-loop', [], ['K', 'E'], [{ enter: '10 {GO TO} 10' }, ...startRun, press(BREAK), CHECK], { report: /^L BREAK into program, 10:1$/ });
add('break-then-continue', [], ['K', 'N'], [
  { enter: '10 {GO TO} 20' }, { enter: '20 {GO TO} 10' }, ...startRun, press(BREAK), CHECK,
  typed('{CONTINUE}'), press(ENTER), { frames: 30 }, { check: 'now' },
  press(BREAK), CHECK,
], { report: /^L BREAK into program, [12]0:1$/ });
// SPACE, CAPS SHIFT or SYMBOL SHIFT + SPACE alone must not stop a program.
add('break-needs-both', [], ['K'], [
  { enter: '10 {LET} a=0' }, { enter: '20 {IF} {INKEY$}{<>}"z" {THEN} {GO TO} 20' }, { enter: '30 {PRINT} "ran on"' }, ...startRun,
  press(['SPACE'], ['CS'], ['SS'], ['SS', 'SPACE'], ['CS', 'Z'], ['SS', 'Z']), { frames: 20 }, { check: 'now' },
  press(['Z']), CHECK,
], { report: /^0 OK, 30:1$/, screen: /^ran on$/m });
add('break-pause', [], ['K', 'E'], [{ enter: '10 {PAUSE} 0: {PRINT} "go"' }, ...startRun, press(BREAK), CHECK],
  { report: /^L BREAK into program, 10:1$/ });
add('pause-ends-on-key', [], ['K'], [{ enter: '10 {PAUSE} 0: {PRINT} "go"' }, ...startRun, press(['Q']), CHECK],
  { report: /^0 OK, 10:2$/, screen: /^go$/m });
// INKEY$ for plain, shifted and editing keys: 97 a, 65 A, 226 STOP, 32, 53, 34 ", 8 cursor left, 13 ENTER.
add('inkey', ['INKEY$'], ['K', 'N'], [
  { enter: '10 {FOR} i=1 {TO} 8' }, { enter: '20 {IF} {INKEY$}{<>}"" {THEN} {GO TO} 20' },
  { enter: '30 {LET} a$={INKEY$}: {IF} a$="" {THEN} {GO TO} 30' }, { enter: '40 {PRINT} {CODE} a$;".";: {NEXT} i' },
  { type: '{RUN}' }, press(ENTER), { frames: 20 },
  press(['A'], ['CS', 'A'], ['SS', 'A'], ['SPACE'], ['5'], ['SS', 'P'], ['CS', '5'], ENTER), { frames: 60 }, CHECK,
], { screen: /^97\.65\.226\.32\.53\.34\.8\.13\.$/m });

const ASK = [{ enter: '10 {INPUT} a$: {PRINT} "[";a$;"]"' }, { enter: '{RUN}' }];
add('input-typing', [], ['K'], [...ASK, press(['A'], ['CS', 'B'], ['SS', 'K'], ['C'], DELETE_KEY, ['D'], LEFT, ['E'], ENTER), CHECK],
  { screen: /^\[aB\+ed\]$/m });
add('input-break-is-a-space', [], ['K'], [...ASK, press(['A'], BREAK, ['B'], ENTER), CHECK], { screen: /^\[a b\]$/m });
add('input-stop', [], ['K', 'E'], [
  { enter: '10 {INPUT} a' }, { enter: '{RUN}' }, press(['SS', 'A'], ENTER), CHECK,
], { report: /^H STOP in INPUT, 10:1$/ });
add('input-line-down-stops', [], ['K', 'E'], [
  { enter: '10 {INPUT} {LINE} a$' }, { enter: '{RUN}' }, press(['A'], DOWN), CHECK,
], { report: /^H STOP in INPUT, 10:1$/ });

// ---- "scroll?" --------------------------------------------------------------------------------------------
const SCROLLER = [{ enter: '10 {FOR} i=1 {TO} 30: {PRINT} i: {NEXT} i' }, { type: '{RUN}' }, press(ENTER), CHECK];
for (const [name, chord] of [['y', ['Y']], ['enter', ENTER], ['other', ['A']]]) {
  add(`scroll-${name}-goes-on`, [], ['K'], [...SCROLLER, press(chord), CHECK], { report: /^0 OK, 10:3$/, screen: /^30$/m });
}
for (const [name, chord] of [['n', ['N']], ['space', ['SPACE']], ['break', BREAK], ['stop', ['SS', 'A']]]) {
  add(`scroll-${name}-stops`, [], ['K', 'E'], [...SCROLLER, press(chord), CHECK], { report: /^D BREAK - CONT repeats, 10:2$/ });
}

// ---- auto-repeat ------------------------------------------------------------------------------------------
// A chord is held for only 6 frames, less than the normal delay of 35, so these shorten REPDEL (23561) and set
// REPPER (23562). With a long period a held key gives exactly two characters; with period 2, three.
add('repeat-defaults', ['PRINT', 'PEEK'], ['N'], [{ enter: '{PRINT} {PEEK} 23561;" ";{PEEK} 23562' }], { screen: /^35 5$/m });
add('repeat-none-by-default', [], ['K'], [press(['E'], ['A'], ['SS', 'S']), CHECK], { report: /^REM aNOT L$/ });
const quickRepeat = (period) => [{ enter: '{POKE} 23561,3' }, { enter: `{POKE} 23562,${period}` }];
// REM itself, a K cursor keyword (code 206 or more), does not repeat. TO (204) does.
add('repeat-keys', [], ['K'], [...quickRepeat(100), press(['E'], ['A'], ['SS', 'F'], ['M'], ['1']), CHECK],
  { report: /^REM aa TO TO mm11L$/ });
add('repeat-faster', [], ['K'], [...quickRepeat(2), press(['E'], ['1'], ['2'], ['3']), CHECK], { report: /^REM 111222333L$/ });
// EXTEND itself repeats, so Extended Mode is only left on if it comes an odd number of times (period 2: three).
// Codes from 206 (DEF FN) upwards never repeat; STEP (205) does.
add('repeat-stops-at-206', [], ['K'], [...quickRepeat(2), press(['E'], ['SS', 'D'], EXTEND, ['SS', '1'], EXTEND, ['CS', 'Z']), CHECK],
  { report: /^REM STEP STEP STEP DEF FN BEEP L$/ });
add('repeat-extended-word', [], ['K'], [...quickRepeat(2), press(['E'], EXTEND, ['Q'], ['A']), CHECK],
  { report: /^REM SIN SIN SIN aaaL$/ });
// Two repeats cancel EXTEND, so SYMBOL SHIFT + 1 is then just "!".
add('repeat-extend-twice-cancels', [], ['K'], [...quickRepeat(100), press(['E'], EXTEND, ['SS', '1']), CHECK],
  { report: /^REM !!L$/ });
add('repeat-delete', [], ['K'], [...quickRepeat(100), press(['E'], ['1'], ['2'], ['3'], DELETE_KEY), CHECK], { report: /^REM 1122L$/ });

// Every word of keymap.mjs must be covered by a case above; this fails loudly if the tables and cases drift.
const reached = new Set(cases.flatMap((c) => c.covers));
const missing = Object.keys(KEYWORD_KEYS).filter((w) => !reached.has(w));
if (missing.length || Object.keys(KEYWORD_KEYS).length !== Object.keys(TOKENS).length) {
  throw new Error(`keys.mjs: words without a real-key case: ${missing.join(', ')}`);
}

export default cases;
