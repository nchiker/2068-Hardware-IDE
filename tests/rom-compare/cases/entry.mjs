// Line entry and editing, as typed through the ROM's own editor (key codes through LAST_K; the real keys are in
// keys.mjs). Editing codes: {$07} EDIT, {$08} left, {$09} right, {$0A} down, {$0B} up, {$0C} the DELETE key, which
// at a K cursor is the DELETE command instead.
"use strict";

const cases = [];
const add = (id, covers, kinds, steps, witness, observe) => cases.push({ id: `entry-${id}`, covers, kinds, steps, witness, ...(observe && { observe }) });

const CHECK = { check: true };
const NOW = { check: 'now' };
const enter = (...texts) => texts.map((text) => ({ enter: text }));
const typed = (text) => [{ type: text }, CHECK];
const LEFT = '{$08}', RIGHT = '{$09}', DOWN = '{$0A}', UP = '{$0B}', RUBOUT = '{$0C}', EDIT = '{$07}';
const ENTER_KEY = { keys: [['ENTER']] };
const THREE = enter('10 {REM} a', '20 {REM} b', '30 {REM} c');
// The whole upper screen: these rows from the top, then nothing.
const rows = (...lines) => new RegExp(`^${lines.join('\\n')}\\n\\n`);
const a = ' {2}10 REM {2}a', b = ' {2}20 REM {2}b', c = ' {2}30 REM {2}c';
const current = (row) => row.replace(' REM', '> REM');

// ---- insert, replace, delete a line -----------------------------------------------------------------------
add('first-line', ['REM'], ['N'], enter('10 {REM} a'), { screen: rows(current(a)) });
add('out-of-order', ['REM'], ['N'], enter('30 {REM} c', '10 {REM} a', '20 {REM} b', '5 {REM} z'),
  { screen: rows(' {3}5> REM {2}z', a, b, c) });
add('insert-between', ['REM'], ['N'], enter('10 {REM} a', '30 {REM} c', '20 {REM} b'), { screen: rows(a, current(b), c) });
add('replace-longer', ['REM'], ['N'], enter('10 {REM} a', '20 {REM} b', '10 {REM} a much longer line than before'),
  { screen: rows(' {2}10> REM {2}a much longer line th', 'an before', b) });
add('replace-shorter', ['REM', 'PRINT'], ['N'], enter('10 {PRINT} "a long string to start with"', '20 {REM} b', '10 {REM} a'),
  { screen: rows(current(a), b) });
add('delete-by-number-first', ['REM'], ['N'], [...THREE, ...enter('10')], { screen: rows(b, c) });
add('delete-by-number-middle', ['REM'], ['N'], [...THREE, ...enter('20')], { screen: rows(a, c) });
add('delete-by-number-last', ['REM'], ['N'], [...THREE, ...enter('30')], { screen: rows(a, b) });
add('delete-only-line', ['REM', 'LIST'], ['N'], enter('10 {REM} a', '10', '{LIST}'), { report: /^0 OK, 0:1$/, screen: /^\n/ });
add('delete-missing-number', ['REM'], ['B'], [...THREE, ...enter('25')], { screen: rows(a, b, c) });
add('bare-enter-lists', ['REM', 'PRINT'], ['N'], [...THREE, ...enter('{PRINT} "gone"', '')], { screen: rows(a, b, current(c)) });
add('bare-enter-empty', [], ['B'], enter('', ''), { report: /^K$/ });

// ---- line numbers -----------------------------------------------------------------------------------------
add('line-1-and-9999', ['REM', 'LIST'], ['B'], enter('9999 {REM} z', '1 {REM} a', '{LIST}'),
  { screen: rows(' {3}1 REM {2}a', '9999 REM {2}z') });
add('line-0', ['REM'], ['B', 'E'], enter('0 {REM} z'), { report: /^C Nonsense in BASIC, 0:1$/ });
add('line-0-print', ['PRINT'], ['B', 'E'], enter('0 {PRINT} 1'), { report: /^C Nonsense in BASIC, 0:1$/ });
add('line-0-alone-keeps-program', ['REM'], ['B'], [...THREE, ...enter('0')], { screen: rows(a, b, current(c)) });
add('line-10000', ['REM'], ['B', 'S'], enter('10000 {REM} z'), { report: /^10000\? REM {2}zL$/ });
add('line-10000-alone', ['REM'], ['B', 'S'], enter('10 {REM} k', '10000'), { report: /^10000\?K$/, screen: /^ +10> REM +k\n/ });
add('line-61440', ['REM'], ['B', 'S'], enter('61440 {REM} z'), { report: /^61440\? REM {2}zL$/ });
add('line-65536', ['REM'], ['B', 'S'], enter('65536 {REM} a'), { report: /^65536\? REM {2}aL$/ });
add('line-exponent', ['REM'], ['S'], enter('1e2 {REM} a'), { report: /^1e\?2 REM {2}aL$/ });
add('line-number-with-space', ['REM'], ['S'], enter('1 0 {REM} a'), { report: /^1 0 \? REM {2}aL$/ });
add('line-leading-zeros-and-spaces', ['REM', 'PRINT', 'LIST'], ['B'], enter('0010 {REM} a', '  20   {PRINT}    1  +  2', '{LIST}'),
  { screen: rows(a, ' {2}20 {3}PRINT {5}1 {2}\\+ {2}2') });
add('stored-numbers', ['LET', 'BIN', 'LIST', 'PRINT'], ['N', 'B'],
  enter('10 {LET} a=1.5+65535+65536+1e10+.001+{BIN} 101+0.5e-3: {PRINT} a', '{LIST}'), { screen: /^ {2}10 LET {2}a=1\.5\+65535\+65536\+1e10\n\+\.001\+BIN {2}101\+0\.5e-3: PRINT {2}a\n/ });
add('keywords-in-a-string', ['PRINT', 'GO TO', 'STOP', 'RUN'], ['N'], enter('10 {PRINT} "{GO TO}{STOP}"', '{RUN}'),
  { report: /^0 OK, 10:1$/, screen: /^ GO TO STOP$/m });

// ---- long lines -------------------------------------------------------------------------------------------
const TEN = '0123456789';
add('long-line', ['REM', 'LIST'], ['B'], [{ limit: 12000 }, ...enter(`10 {REM} ${TEN.repeat(30)}`, '{LIST}')],
  { report: /^0 OK, 0:1$/, screen: /^ {2}10 REM {2}0123456789012345678901\n23456789012345678901234567890123\n/ });
// Longer than the screen: the edit line scrolls, and so does the listing that follows.
add('line-longer-than-screen', ['REM'], ['B'], [{ limit: 60000 }, ...enter(`10 {REM} ${TEN.repeat(70)}abc`)],
  { screen: /456789abc\n/ });
add('long-direct-command', ['PRINT'], ['B'], [{ limit: 8000 }, ...enter(`{PRINT} "${'x'.repeat(199)}y"`)],
  { report: /^0 OK, 0:1$/, screen: /^(x{32}\n){6}x{7}y\n\n/ });
add('long-line-edit', ['REM', 'LIST'], ['B'], [
  { limit: 12000 }, ...enter(`10 {REM} ${TEN.repeat(12)}`), { type: EDIT }, CHECK,
  { type: RIGHT.repeat(40) + 'Q' }, ...enter('', '{LIST}'),
], { screen: /^ {2}10 REM {2}0123456789012345678901\n234567890123456Q78901234567890/ });

// ---- memory full ------------------------------------------------------------------------------------------
// CLEAR leaves only a few hundred bytes.
add('full-line-refused', ['CLEAR', 'REM'], ['E', 'B'], enter('{CLEAR} 26900', `10 {REM} ${'x'.repeat(40)}`, `20 {REM} ${'y'.repeat(40)}`),
  { report: /^G No room for line, 0:1$/, screen: /^ {2}10> REM {2}x{21}\nx{19}\n\n/ });
add('full-delete-makes-room', ['CLEAR', 'REM', 'LET', 'LIST'], ['E', 'N'],
  enter('{CLEAR} 26900', `10 {REM} ${'x'.repeat(30)}`, '20 {LET} a=1', '10', '20 {LET} a=1', '{LIST}'),
  { screen: rows(' {2}20 LET {2}a=1') });
// With almost nothing free the editor stops taking characters.
add('full-while-typing', ['CLEAR', 'REM'], ['E', 'B'], [
  ...enter('{CLEAR} 26820'), { limit: 8000 }, { type: `10 {REM} ${'x'.repeat(60)}` }, NOW,
  { frames: 200 }, ENTER_KEY, { frames: 200 }, NOW,
], { report: /^G No room for line, 0:1$/ });
add('full-out-of-memory', ['CLEAR', 'DIM'], ['E'], enter('{CLEAR} 26900', '{DIM} a(100)'), { report: /^4 Out of memory, 0:1$/ });

// ---- EDIT ---------------------------------------------------------------------------------------------------
add('edit-current', ['REM'], ['N'], [...THREE, ...typed(EDIT)], { report: /^30K REM {2}c$/ });
add('edit-empty-program', [], ['B'], typed(EDIT), { report: /^K$/ });
add('edit-replaces-typing', ['REM'], ['N'], [...THREE, ...typed('junk'), ...typed(EDIT)], { report: /^30K REM {2}c$/ });
add('edit-after-delete-line', ['REM'], ['B'], [...THREE, ...enter('20'), ...typed(EDIT)], { report: /^30K REM {2}c$/ });
add('edit-after-list-n', ['REM', 'LIST'], ['N'], [...THREE, ...enter('{LIST} 20'), ...typed(EDIT)], { report: /^20K REM {2}b$/ });
add('edit-change-number-in-line', ['LET', 'RUN', 'PRINT'], ['N'], [
  ...enter('10 {LET} a=5'), { type: EDIT }, { type: RIGHT.repeat(30) + RUBOUT + '7' }, ...enter('', '{RUN}', '{PRINT} a'),
], { screen: /^7$/m });
add('edit-copies-line', ['REM', 'LIST'], ['N'], [
  ...enter('10 {REM} a'), { type: EDIT }, { type: RIGHT.repeat(2) }, CHECK, { type: LEFT.repeat(2) + '5' }, ...enter('', '{LIST}'),
], { screen: rows(a, ' 105>? REM {2}a') });
add('edit-line-9999', ['REM'], ['B'], [...enter('9999 {REM} z'), { type: EDIT }, { type: RIGHT.repeat(30) + 'y' }, ...enter('')],
  { screen: /^9999> REM {2}zy\n\n/ });

// ---- cursor movement and the DELETE key -------------------------------------------------------------------
add('cursor-insert', ['PRINT'], ['N'], enter(`10 {PRINT} "ac"${LEFT}${LEFT}b`), { screen: /^ {2}10> PRINT {2}"abc"\n/ });
add('cursor-delete-inside', ['PRINT'], ['N'], enter(`10 {PRINT} "abXc"${LEFT}${LEFT}${RUBOUT}`), { screen: /^ {2}10> PRINT {2}"abc"\n/ });
add('cursor-stops-at-ends', ['REM'], ['B'], enter(`${LEFT.repeat(3)}10 {REM} q${RIGHT.repeat(3)}z`), { screen: /^ {2}10> REM {2}qz\n/ });
add('cursor-over-keyword', ['PRINT', 'CLS'], ['N'], enter(`10 {PRINT} 1: {CLS}${LEFT}z${RUBOUT}`),
  { screen: /^ {2}10> PRINT {2}1: CLS *\n/ });
add('cursor-visible-mid-line', ['REM'], ['N'], [...typed(`10 {REM} abcd${LEFT}${LEFT}`)], { report: /^10 REM {2}abLcd$/ });
// One press takes a whole keyword, and the K cursor is back: the next code typed is a keyword again.
add('delete-key-takes-keyword', ['PRINT', 'RUN'], ['N'], enter(`10 {PRINT} 1: {CLS}${RUBOUT}{RUN}`), { screen: /^ {2}10> PRINT {2}1: RUN *\n\n/ });
add('up-twice', ['REM'], ['N'], [...THREE, ...typed(UP), ...typed(UP), ...typed(EDIT)], { report: /^10K REM {2}a$/ });
add('up-moves-marker', ['REM'], ['N'], [...THREE, ...typed(UP)], { screen: rows(a, current(b), c) });
add('up-past-top', ['REM'], ['B'], [...THREE, ...typed(UP.repeat(5)), ...typed(EDIT)], { report: /^10K REM {2}a$/ });
add('down-after-up', ['REM'], ['N'], [...THREE, ...typed(UP + UP), ...typed(DOWN), ...typed(EDIT)], { report: /^20K REM {2}b$/ });
add('down-past-bottom', ['REM'], ['B'], [...THREE, ...typed(DOWN + DOWN), ...typed(EDIT)], { report: /^30K REM {2}c$/ });
// At a K cursor, also just after a line number, the DELETE key gives the DELETE command (stock behaviour).
add('delete-key-at-k-cursor', [], ['B'], typed(`10${RUBOUT}`), { report: /^10 DELETE L$/ });
add('delete-key-empties-after-keyword', ['REM'], ['B'], typed(`10 {REM}${RUBOUT}${RUBOUT}${RUBOUT}`), { report: /^10 K$/ });

// ---- the DELETE command -----------------------------------------------------------------------------------
const del = (id, kinds, command, witness) => add(`delete-${id}`, ['DELETE', 'REM'], kinds, [...THREE, ...enter(command)], witness);
// An accepted DELETE reports 0 OK; LIST then shows what is left, and nothing else.
const delLeaves = (id, kinds, command, ...left) => add(`delete-${id}`, ['DELETE', 'REM', 'LIST'], kinds,
  [...THREE, ...enter(command, '{LIST}')], { report: /^0 OK, 0:1$/, screen: rows(...left) });
delLeaves('range', ['N'], '{DELETE} 10,20', ' {2}30>? REM {2}c');
delLeaves('one-line', ['B'], '{DELETE} 20,20', ' {2}10>? REM {2}a', ' {2}30>? REM {2}c');
delLeaves('between', ['B'], '{DELETE} 11,29', ' {2}10>? REM {2}a', ' {2}30>? REM {2}c');
delLeaves('from', ['B', 'N'], '{DELETE} 20,', ' {2}10>? REM {2}a');
delLeaves('to', ['B', 'N'], '{DELETE} ,20', ' {2}30>? REM {2}c');
delLeaves('past-end', ['B'], '{DELETE} 20,9999', ' {2}10>? REM {2}a');
add('delete-expressions', ['DELETE', 'REM', 'LIST', 'LET'], ['N'], [...THREE, ...enter('{LET} n=10: {DELETE} n*2,n*3', '{LIST}')],
  { report: /^0 OK, 0:1$/, screen: rows(' {2}10>? REM {2}a') });
delLeaves('negative-start', ['B'], '{DELETE} -1,20', ' {2}30>? REM {2}c');
// A range that holds no line is refused.
del('empty-range', ['E', 'B'], '{DELETE} 21,29', { report: /^C Nonsense in BASIC, 0:1$/ });
add('delete-everything', ['DELETE', 'REM', 'LIST'], ['B'], [...THREE, ...enter('{DELETE} ,', '{LIST}')],
  { report: /^0 OK, 0:1$/, screen: /^\n/ });
del('reversed', ['E', 'B'], '{DELETE} 30,10', { report: /^C Nonsense in BASIC, 0:1$/ });
del('beyond-program', ['E', 'B'], '{DELETE} 50,60', { report: /^C Nonsense in BASIC, 0:1$/ });
del('no-arguments', ['S'], '{DELETE}', { report: /^DELETE \?L$/ });
del('one-number-only', ['S'], '{DELETE} 20', { report: /^DELETE {2}20\?L$/ });
add('delete-in-program', ['DELETE', 'PRINT', 'REM', 'RUN', 'LIST'], ['N'],
  [...enter('10 {DELETE} 30,30', '20 {PRINT} "x"', '30 {REM} z', '{RUN}', '{LIST}')],
  { report: /^0 OK, 0:1$/, screen: rows('x', ' {2}10 DELETE {2}30,30', ' {2}20>? PRINT {2}"x"') });

// ---- the syntax "?" ---------------------------------------------------------------------------------------
add('syntax-missing-operand', ['PRINT'], ['S'], enter('10 {PRINT} 1+'), { report: /^10 PRINT {2}1\+\?L$/ });
add('syntax-open-bracket', ['PRINT'], ['S'], enter('10 {PRINT} (1+2'), { report: /^10 PRINT {2}\(1\+2\?L$/ });
add('syntax-open-string', ['PRINT'], ['S'], enter('10 {PRINT} "abc'), { report: /^10 PRINT {2}"abc\?L$/ });
add('syntax-mid-line', ['PRINT'], ['S'], enter('10 {PRINT} )'), { report: /^10 PRINT {2}\?\)L$/ });
add('syntax-second-statement', ['PRINT', 'LET'], ['S'], enter('10 {PRINT} 1: {LET} =2: {PRINT} 3'),
  { report: /^10 PRINT {2}1: LET {2}\?=2: PRINT {2}3L$/ });
add('syntax-no-keyword', [], ['S'], enter('abc'), { report: /^a\?bcL$/ });
add('syntax-no-keyword-assign', [], ['S'], enter('a=1'), { report: /^a\?=1L$/ });
add('syntax-fix-by-typing', ['PRINT', 'LIST'], ['S'], [...enter('10 {PRINT} 1+'), { type: '2' }, ...enter('', '{LIST}')],
  { report: /^0 OK, 0:1$/, screen: rows(' {2}10>? PRINT {2}1\\+2') });
add('syntax-fix-by-cursor', ['PRINT', 'LIST'], ['S'], [...enter('10 {PRINT} (1+2)*)'), { type: LEFT + RUBOUT + RUBOUT }, ...enter('', '{LIST}')],
  { report: /^0 OK, 0:1$/, screen: rows(' {2}10>? PRINT {2}\\(1\\+2\\)') });
add('syntax-clear-with-edit', ['PRINT'], ['S'], [...enter('10 {PRINT} )'), { type: EDIT }, ...enter('{PRINT} 5')],
  { report: /^0 OK, 0:1$/, screen: /^5\n/ });

// ---- direct commands --------------------------------------------------------------------------------------
add('direct-statements', ['LET', 'PRINT'], ['N'], enter('{LET} a=2: {LET} b=3: {PRINT} a*b'), { report: /^0 OK, 0:3$/, screen: /^6\n/ });
add('direct-error', ['PRINT'], ['E'], enter('{PRINT} q'), { report: /^2 Variable not found, 0:1$/ });
add('direct-keeps-program', ['REM', 'PRINT'], ['N'], [...THREE, ...enter('{PRINT} 7')], { report: /^0 OK, 0:1$/, screen: /^7\n\n/ });
add('direct-keeps-variables-over-entry', ['LET', 'REM', 'PRINT'], ['N'], enter('{LET} v=41', '10 {REM} a', '{PRINT} v+1'),
  { screen: /^42\n/ });
add('direct-go-to', ['GO TO', 'PRINT'], ['N'], enter('10 {PRINT} "ten"', '20 {PRINT} "twenty"', '{GO TO} 20'),
  { report: /^0 OK, 20:1$/, screen: /^twenty\n\n/ });
add('direct-new', ['NEW', 'LIST', 'REM'], ['N'], [...THREE, ...enter('{NEW}', '{LIST}')], { report: /^0 OK, 0:1$/, screen: /^\n/ });

// ---- LIST and the automatic listing -----------------------------------------------------------------------
add('list', ['LIST', 'REM'], ['N'], [...THREE, ...enter('{LIST}')], { report: /^0 OK, 0:1$/, screen: rows(a, b, c) });
add('list-from', ['LIST', 'REM'], ['N'], [...THREE, ...enter('{LIST} 20')], { screen: rows(current(b), c) });
add('list-from-between', ['LIST', 'REM'], ['B'], [...THREE, ...enter('{LIST} 15')], { screen: rows(' {2}20>? REM {2}b', c) });
add('list-past-end', ['LIST', 'REM'], ['B'], [...THREE, ...enter('{LIST} 100')], { report: /^0 OK, 0:1$/, screen: /^\n/ });
add('list-out-of-range', ['LIST', 'REM'], ['E', 'B'], [...THREE, ...enter('{LIST} 70000')], { report: /^B Integer out of range, 0:1$/ });
add('list-empty', ['LIST'], ['B'], enter('{LIST}'), { report: /^0 OK, 0:1$/, screen: /^\n/ });
add('list-in-program', ['LIST', 'PRINT', 'REM', 'RUN'], ['N'], enter('10 {LIST} 20: {PRINT} "after"', '20 {REM} b', '{RUN}'),
  { report: /^0 OK, 20:1$/, screen: /^ {2}20>? REM {2}b\nafter\n/ });
add('list-then-enter', ['LIST', 'REM'], ['N'], [...THREE, ...enter('{LIST} 30', '')], { screen: rows(a, b, current(c)) });

// Thirty lines are more than a screen: the automatic listing moves its window to keep the current line in view.
const thirty = Array.from({ length: 30 }, (_, i) => ({ enter: `${(i + 1) * 10} {REM} line ${i + 1}` }));
add('auto-list-at-end', ['REM'], ['N'], thirty, { screen: /^ {2}90 REM {2}line 9\n(.*\n){20} 300> REM {2}line 30\n/ });
add('auto-list-top-after-end', ['REM'], ['N'], [...thirty, ...enter('5 {REM} top')], { screen: /^ {3}5> REM {2}top\n {2}10 REM {2}line 1\n/ });
add('auto-list-near-end', ['REM'], ['N'], [...thirty, ...enter('5 {REM} top', '255 {REM} near end')],
  { screen: /^ {2}50 REM {2}line 5\n(.*\n){20} 255> REM {2}near end\n/ });
add('auto-list-middle', ['REM'], ['N'], [...thirty, ...enter('150 {REM} changed')], { screen: /^ 100 REM {2}line 10\n(.*\n){4} 150> REM {2}changed\n/ });
add('auto-list-after-delete', ['REM', 'DELETE'], ['N'], [...thirty, ...enter('{DELETE} 20,290', '')],
  { screen: rows(' {2}10 REM {2}line 1', ' 300>? REM {2}line 30') });
add('auto-list-cursor-walk', ['REM'], ['N'], [...thirty, { limit: 8000 }, { type: UP.repeat(28) }, CHECK, { type: EDIT }, CHECK],
  { report: /^20K REM {2}line 2$/ });

const longList = [...thirty, { type: '{LIST}' }, ENTER_KEY, CHECK];
add('list-scroll-asks', ['LIST', 'REM'], ['N'], longList, { report: /^scroll\?$/, screen: /^ {2}10 REM {2}line 1\n/ });
add('list-scroll-yes', ['LIST', 'REM'], ['N'], [...longList, { keys: [['Y']] }, CHECK], { report: /^0 OK, 0:1$/, screen: /300 REM {2}line 30/ });
add('list-scroll-no', ['LIST', 'REM'], ['E'], [...longList, { keys: [['N']] }, CHECK], { report: /^D BREAK - CONT repeats, 0:1$/ });

export default cases;
