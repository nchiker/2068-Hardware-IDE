// Design piece 6: the program words, POKE, PAUSE and RANDOMIZE, line entry limits that make reports, and the
// reports no word of another group raises. Stock is the reference: where it does something odd (marked
// "stock:"), the case keeps it.
// Report codes: functions.mjs provokes 5, A, P, Q and H as well as many below. S (Missing LROS) needs a cartridge.
"use strict";

const make = (id, covers, kinds, steps, witness) => ({
  id: `program-${id}`, covers, kinds,
  steps: steps.map((s) => (typeof s === 'string' ? { enter: s } : s)),
  witness,
});
const ok = (screen, report = /^0 OK, /) => ({ report, screen });
const says = (report, screen) => (screen ? { report, screen } : { report });
const RUN = '{RUN}';
const ENTER = { keys: [['ENTER']] };
// Start a program that does not come back to "ready" by itself.
const START = [{ type: RUN }, ENTER];
const timed = (enter) => ({ enter, timed: true });
const fails = (id, covers, text, report, kinds = ['E']) => make(id, covers, kinds, [text], says(report));
const refused = (id, covers, text, report) => make(id, covers, ['S'], [text], says(report));

// Tape blocks for report R: a CODE header, then data whose checksum is wrong.
const tapeBlock = (flag, bytes, spoil = 0) => [flag, ...bytes, bytes.reduce((a, b) => a ^ b, flag) ^ spoil];
const BAD_TAPE = [
  tapeBlock(0x00, [3, ...Array.from('bad       ', (c) => c.charCodeAt(0)), 4, 0, 0x50, 0xC3, 0x00, 0x80]),
  tapeBlock(0xFF, [1, 2, 3, 4], 0x55),
];
const LONG_REM = `10 {REM} ${'a'.repeat(100)}`;

const stopAndContinue = [
  make('stop', ['STOP'], ['N', 'E'], ['10 {PRINT} 1: {STOP} : {PRINT} 2', '20 {PRINT} 3', RUN],
    says(/^9 STOP statement, 10:2$/, /^1$/m)),
  make('stop-direct', ['STOP'], ['B'], ['{STOP}'], says(/^9 STOP statement, 0:1$/)),
  make('continue-after-stop', ['CONTINUE', 'STOP'], ['N'], ['10 {PRINT} 1: {STOP} : {PRINT} 2', '20 {PRINT} 3', RUN, '{CONTINUE}'],
    ok(/^1\n2\n3$/m, /^0 OK, 20:1$/)),
  // After an error CONTINUE runs the failed statement again.
  make('continue-after-error', ['CONTINUE'], ['N'], ['10 {PRINT} "q=";10/q', RUN, '{LET} q=4', '{CONTINUE}'],
    ok(/^q=q=2\.5$/m, /^0 OK, 10:1$/)),
  make('continue-after-direct', ['CONTINUE', 'STOP'], ['B'],
    ['10 {PRINT} 9: {STOP} : {PRINT} 8', RUN, '{PRINT} 5', '{CONTINUE}'], ok(/^9\n5\n8$/m, /^0 OK, 10:3$/)),
  make('continue-nothing', ['CONTINUE'], ['B'], ['{CONTINUE}'], says(/^0 OK, 0:1$/)),
  make('continue-line-gone', ['CONTINUE'], ['E', 'B'], ['10 {PRINT} 1: {STOP} : {PRINT} 2', RUN, '10', '{CONTINUE}'],
    says(/^N Statement lost, 0:1$/)),
  // No checkpoint between BREAK and CONTINUE: how far the loop got depends on speed.
  make('continue-after-break', ['CONTINUE', 'FOR', 'TO', 'NEXT'], ['N'], [
    '10 {FOR} i=1 {TO} 600: {NEXT} i: {PRINT} "end ";i', ...START, { frames: 30 }, { brk: true }, '{CONTINUE}',
  ], ok(/^end 601$/m, /^0 OK, 10:3$/)),
  make('break', ['GO TO'], ['E'], ['10 {GO TO} 10', ...START, { frames: 30 }, { brk: true }, { check: true }],
    says(/^L BREAK into program, 10:1$/)),
  // "scroll?" answered with N.
  make('scroll-no', [], ['E'], ['10 {FOR} i=1 {TO} 40: {PRINT} "row ";i: {NEXT} i', RUN, { keys: [['N']] }, { check: true }],
    says(/^D BREAK - CONT repeats, 10:2$/, /^row 22$/m)),
  make('scroll-yes', ['FOR', 'TO', 'NEXT'], ['B'], ['10 {FOR} i=1 {TO} 30: {PRINT} "row ";i: {NEXT} i', RUN, { keys: [['Y']] }, { check: true }],
    ok(/^row 30$/m, /^0 OK, 10:3$/)),
  make('stop-in-input', ['STOP', 'INPUT'], ['E'], ['10 {INPUT} a: {PRINT} a', RUN, '{STOP}'], says(/^H STOP in INPUT, 10:1$/)),
  make('stop-in-input-continue', ['STOP', 'CONTINUE', 'INPUT'], ['B'], ['10 {INPUT} a: {PRINT} "got ";a', RUN, '{STOP}', '{CONTINUE}', '31'],
    ok(/^got 31$/m, /^0 OK, 10:2$/)),
  // In a string INPUT the word lands between the quotes and is only text.
  make('stop-in-string-input', ['STOP', 'INPUT'], ['B'], ['10 {INPUT} a$: {PRINT} "[";a$;"]";{CODE} a$', RUN, '{STOP}'],
    ok(/^\[ ?STOP ?\]226$/m, /^0 OK, 10:2$/)),
];

const data = [
  make('read-data', ['READ', 'DATA', 'LET'], ['N'],
    ['10 {DATA} 1,"two",3+4,a*2', '20 {LET} a=5: {READ} x,y$,z,w: {PRINT} x;y$;z;w', RUN], ok(/^1two710$/m, /^0 OK, 20:3$/)),
  make('read-into-array', ['READ', 'DATA', 'DIM', 'FOR', 'TO', 'NEXT'], ['N', 'B'], [
    '10 {DIM} a(3): {DIM} b$(2,3): {FOR} i=1 {TO} 3: {READ} a(i): {NEXT} i: {READ} b$(2),b$(1)( {TO} 2)',
    '20 {PRINT} a(1)+a(2)+a(3);"/";b$(1);b$(2);"/": {DATA} 4,5,6', '30 {DATA} "wxyz","pq"', RUN,
  ], ok(/^15\/pq wxy\/$/m, /^0 OK, 30:1$/)),
  make('read-direct', ['READ', 'DATA'], ['B'], ['10 {DATA} 11,22', '{READ} a,b: {PRINT} a+b'], ok(/^33$/m, /^0 OK, 0:2$/)),
  make('read-out-of-data', ['READ', 'DATA'], ['E'], ['10 {DATA} 1', '20 {READ} a,b', RUN], says(/^E Out of DATA, 20:1$/)),
  fails('read-no-data', ['READ'], '{READ} a', /^E Out of DATA, 0:1$/, ['E', 'B']),
  make('read-string-as-number', ['READ', 'DATA'], ['E'], ['10 {DATA} "s"', '20 {READ} a', RUN], says(/^C Nonsense in BASIC, 20:1$/)),
  make('read-number-as-string', ['READ', 'DATA'], ['E'], ['10 {DATA} 5', '20 {READ} a$', RUN], says(/^C Nonsense in BASIC, 20:1$/)),
  make('data-no-variable', ['READ', 'DATA'], ['E', 'B'], ['10 {DATA} nothing', '20 {READ} a', RUN], says(/^2 Variable not found, 20:1$/)),
  // DATA is stepped over when the program reaches it, even with colons around it.
  make('data-skipped', ['DATA'], ['B'], ['10 {DATA} 1/0,zz: {PRINT} "on";: {DATA} ":",2: {PRINT} "ward"', RUN],
    ok(/^onward$/m, /^0 OK, 10:4$/)),
  make('restore', ['RESTORE', 'READ', 'DATA'], ['N', 'B'], [
    '10 {DATA} 1,2', '20 {DATA} 3',
    '30 {READ} a,b,c: {RESTORE} : {READ} d: {RESTORE} 20: {READ} e: {RESTORE} 15: {READ} f: {PRINT} a;b;c;d;e;f', RUN,
  ], ok(/^123133$/m, /^0 OK, 30:8$/)),
  make('restore-past-end', ['RESTORE', 'READ', 'DATA'], ['E', 'B'], ['10 {DATA} 1', '20 {RESTORE} 9999: {READ} a', RUN],
    says(/^E Out of DATA, 20:2$/)),
  // stock: RESTORE takes line numbers no program can have. (RESTORE 65535 never returns, so it is not a case; values
  // from 32768 up search past the end of the program.)
  make('restore-high', ['RESTORE'], ['B'], ['{RESTORE} 10000: {RESTORE} 32767: {PRINT} "taken"'], ok(/^taken$/m, /^0 OK, 0:3$/)),
  fails('restore-65536', ['RESTORE'], '{RESTORE} 65536', /^B Integer out of range, 0:1$/, ['E', 'B']),
  fails('restore-minus', ['RESTORE'], '{RESTORE} -1', /^B Integer out of range, 0:1$/),
];

const newRunClear = [
  make('new', ['NEW', 'LIST'], ['N'], ['10 {REM} gone', '{LET} a=1', '{NEW}', '{LIST} : {PRINT} "a=";a'],
    says(/^2 Variable not found, 0:2$/, /^(?![\s\S]*gone)[\s\S]*a=/)),
  // NEW keeps RAMTOP, what is above it, and the UDGs.
  make('new-keeps-top', ['NEW', 'CLEAR', 'POKE', 'PEEK', 'USR'], ['B'], [
    '{CLEAR} 50000: {POKE} 50001,77: {POKE} {USR} "a",9', '{NEW}',
    '{PRINT} {PEEK} 23730+256*{PEEK} 23731;" ";{PEEK} 50001;" ";{PEEK} {USR} "a"',
  ], ok(/^50000 77 9$/m)),
  make('new-in-program', ['NEW'], ['B'], ['10 {NEW}', RUN, '{LIST} : {PRINT} "empty"'], ok(/^empty$/m, /^0 OK, 0:2$/)),
  make('run-from', ['RUN'], ['N'], ['10 {PRINT} "ten"', '20 {PRINT} "twenty"', '{RUN} 20'], ok(/^twenty$/m, /^0 OK, 20:1$/)),
  make('run-between', ['RUN'], ['B'], ['10 {PRINT} "ten"', '30 {PRINT} "thirty"', '{RUN} 15'], ok(/^thirty$/m, /^0 OK, 30:1$/)),
  make('run-past-end', ['RUN'], ['B'], ['10 {PRINT} "ten"', '{RUN} 9999'], says(/^0 OK, 0:1$/)),
  make('run-clears', ['RUN', 'LET'], ['N'], ['10 {PRINT} a', '{LET} a=1: {RUN}'], says(/^2 Variable not found, 10:1$/)),
  make('run-restores', ['RUN', 'READ', 'DATA'], ['N'], ['10 {READ} a: {PRINT} "d";a', '20 {DATA} 77,88', '{READ} q', RUN],
    ok(/^d77$/m, /^0 OK, 20:1$/)),
  fails('run-61440', ['RUN'], '{RUN} 61440', /^B Integer out of range, 0:1$/, ['E', 'B']),
  fails('run-minus', ['RUN'], '{RUN} -1', /^B Integer out of range, 0:1$/),

  make('clear', ['CLEAR', 'PLOT', 'READ', 'DATA'], ['N'], [
    '10 {DATA} 5,6', '{LET} a=1: {READ} b: {PLOT} 1,1: {CLEAR}', '{READ} c: {PRINT} "c=";c;: {PRINT} " a=";a',
  ], says(/^2 Variable not found, 0:3$/, /^c=5 a=$/m)),
  make('clear-ramtop', ['CLEAR', 'PEEK', 'USR'], ['N'], ['{CLEAR} 40000: {PRINT} {PEEK} 23730+256*{PEEK} 23731;" ";{USR} "a"'],
    ok(/^40000 65368$/m)),
  make('clear-zero', ['CLEAR'], ['B'], ['{CLEAR} 40000: {CLEAR} 0: {PRINT} "top ";{PEEK} 23730+256*{PEEK} 23731'], ok(/^top 40000$/m)),
  make('clear-65535', ['CLEAR'], ['B'], ['{CLEAR} 65535: {PRINT} "top ";{PEEK} 23730+256*{PEEK} 23731'], ok(/^top 65535$/m)),
  make('clear-forgets-gosub', ['CLEAR', 'GO SUB', 'RETURN'], ['B'], ['10 {GO SUB} 20', '20 {CLEAR} : {RETURN}', RUN],
    says(/^7 RETURN without GOSUB, 20:2$/)),
  fails('clear-low', ['CLEAR'], '{CLEAR} 100', /^M RAMTOP no good, 0:1$/, ['E', 'B']),
  fails('clear-just-low', ['CLEAR'], '{CLEAR} 26700', /^M RAMTOP no good, 0:1$/, ['E', 'B']),
  fails('clear-65536', ['CLEAR'], '{CLEAR} 65536', /^B Integer out of range, 0:1$/),
  fails('clear-minus', ['CLEAR'], '{CLEAR} -1', /^B Integer out of range, 0:1$/),
];

const jumps = [
  make('goto', ['GO TO'], ['N', 'B'], [
    '10 {GO TO} 40', '20 {PRINT} "no"', '40 {PRINT} "yes": {GO TO} 50+5', '60 {PRINT} "end"', RUN,
  ], ok(/^yes\nend$/m, /^0 OK, 60:1$/)),
  make('goto-direct-keeps-variables', ['GO TO'], ['N'], ['10 {PRINT} "a=";a', '{LET} a=3: {GO TO} 10'], ok(/^a=3$/m, /^0 OK, 10:1$/)),
  make('goto-past-end', ['GO TO'], ['B'], ['10 {PRINT} 1', '{GO TO} 32767'], says(/^0 OK, 0:1$/)),
  fails('goto-61440', ['GO TO'], '{GO TO} 61440', /^B Integer out of range, 0:1$/, ['E', 'B']),
  fails('goto-minus', ['GO TO'], '{GO TO} -1', /^B Integer out of range, 0:1$/),
  make('gosub', ['GO SUB', 'RETURN', 'STOP'], ['N'], [
    '10 {GO SUB} 100: {PRINT} "b";: {GO SUB} 100: {PRINT} "d"', '20 {STOP}',
    '100 {PRINT} "a";: {GO SUB} 200: {RETURN}', '200 {PRINT} "c";: {RETURN}', RUN,
  ], says(/^9 STOP statement, 20:1$/, /^acbacd$/m)),
  make('gosub-direct', ['GO SUB', 'RETURN'], ['B'], ['10 {PRINT} "sub ";: {RETURN}', '{GO SUB} 10: {PRINT} "back"'],
    ok(/^sub back$/m, /^0 OK, 0:2$/)),
  // stock: GO SUB runs out after a fixed, small depth (78 here), however much memory is free.
  make('gosub-too-deep', ['GO SUB'], ['E', 'B'], [
    '10 {LET} n=0', '20 {LET} n=n+1: {GO SUB} 20', RUN, '{PRINT} "depth ";n',
  ], ok(/^depth 78$/m)),
  make('gosub-too-deep-report', ['GO SUB'], ['E'], ['{CLEAR} 40000', '10 {GO SUB} 10', RUN],
    says(/^4 Out of memory, 10:1$/)),
  fails('gosub-61440', ['GO SUB'], '{GO SUB} 61440', /^B Integer out of range, 0:1$/, ['E', 'B']),
  fails('return-alone', ['RETURN'], '{RETURN}', /^7 RETURN without GOSUB, 0:1$/),
  make('return-twice', ['RETURN'], ['E', 'B'], ['10 {GO SUB} 20: {RETURN}', '20 {RETURN}', RUN],
    says(/^7 RETURN without GOSUB, 10:2$/)),
];

const loops = [
  make('for-nested', ['FOR', 'TO', 'NEXT'], ['N'],
    ['10 {FOR} a=1 {TO} 3: {FOR} b=a {TO} 3: {PRINT} a;b;" ";: {NEXT} b: {NEXT} a', RUN], ok(/^11 12 13 22 23 33$/m, /^0 OK, 10:5$/)),
  make('for-skip', ['FOR', 'TO', 'NEXT'], ['B'],
    ['10 {FOR} i=1 {TO} 0: {PRINT} "never": {NEXT} i: {PRINT} "skip";i', RUN], ok(/^skip1$/m, /^0 OK, 10:4$/)),
  make('for-step-zero', ['FOR', 'TO', 'STEP', 'NEXT'], ['B'],
    ['10 {LET} c=0', '20 {FOR} i=1 {TO} 5 {STEP} 0: {LET} c=c+1: {IF} c<4 {THEN} {NEXT} i', '30 {PRINT} c;"/";i', RUN],
    ok(/^4\/1$/m, /^0 OK, 30:1$/)),
  make('for-direct', ['FOR', 'TO', 'NEXT'], ['N'], ['{FOR} i=1 {TO} 4: {PRINT} i;: {NEXT} i: {PRINT} "/";i'], ok(/^1234\/5$/m, /^0 OK, 0:4$/)),
  make('for-replaces-variable', ['FOR', 'TO', 'NEXT', 'LET'], ['B'],
    ['{LET} i=9: {LET} z=1: {FOR} i=2 {TO} 3: {NEXT} i: {PRINT} "i=";i;" z=";z'], ok(/^i=4 z=1$/m)),
  make('for-without-next', ['FOR', 'TO'], ['E'], ['10 {FOR} i=2 {TO} 1', RUN], says(/^I FOR without NEXT, 10:1$/)),
  make('for-without-next-direct', ['FOR', 'TO'], ['E'], ['{FOR} i=2 {TO} 1: {PRINT} 5'], says(/^I FOR without NEXT, 0:1$/)),
  fails('next-nothing', ['NEXT'], '{NEXT} i', /^2 Variable not found, 0:1$/),
  fails('next-plain-variable', ['NEXT', 'LET'], '{LET} i=1: {NEXT} i', /^1 NEXT without FOR, 0:2$/),
  // The loop's line is replaced, then NEXT goes looking for it.
  make('next-line-changed', ['NEXT', 'FOR', 'TO', 'STOP', 'REM'], ['B'],
    ['10 {FOR} i=1 {TO} 3: {STOP}', RUN, '10 {REM} gone', '{NEXT} i: {PRINT} "i=";i'], says(/^0 OK, 10:1$/)),
];

const variables = [
  make('let', ['LET'], ['N', 'B'], ['{LET} a=5: {LET} Total Sum=a*2: {LET} a$="s": {PRINT} totalsum;a$;A'], ok(/^10s5$/m, /^0 OK, 0:4$/)),
  make('let-long-names', ['LET'], ['B'], [
    '{LET} my var 2=5: {LET} A b=1: {LET} abcdefghijklmnopqrstuvwxyz0123456789=7: {PRINT} MyVar2;ab;ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',
  ], ok(/^517$/m)),
  // Assigning to a string that exists removes the old one and moves what follows it.
  make('let-strings-move', ['LET'], ['B'], ['{LET} a$="first": {LET} b=2: {LET} a$="second one": {LET} c$=a$: {LET} a$="": {PRINT} "[";a$;c$;"]";b'],
    ok(/^\[second one\]2$/m)),
  fails('let-undefined', ['LET'], '{LET} a=b', /^2 Variable not found, 0:1$/),
  fails('let-no-array', ['LET'], '{LET} z(1)=2', /^2 Variable not found, 0:1$/),
  fails('let-no-string-array', ['LET'], '{LET} z$(1)="a"', /^2 Variable not found, 0:1$/),
  fails('let-subscript', ['LET', 'DIM'], '{DIM} a(2): {LET} a(3)=1', /^3 Subscript wrong, 0:2$/),
  make('let-out-of-memory', ['LET'], ['E', 'B'],
    ['{CLEAR} 28000', '10 {LET} a$="0123456789"', '20 {LET} a$=a$+a$: {GO TO} 20', RUN], says(/^4 Out of memory, 20:1$/)),

  make('dim', ['DIM', 'LET', 'LEN'], ['N'], [
    '10 {DIM} a(3,4): {DIM} b$(3,5): {DIM} c$(6): {DIM} d(2,2,2)',
    '20 {LET} a(3,4)=7: {LET} b$(2)="hello world": {LET} b$(3,2)="Z": {LET} c$="ab": {LET} d(2,1,2)=9',
    '30 {PRINT} a(3,4);a(1,1);"[";b$(2);"][";b$(3);"][";c$;"]";{LEN} c$;d(2,1,2)',
    '40 {PRINT} b$(2,2 {TO} 4);"/";b$(2)(5);"/";{LEN} b$(1)', RUN,
  ], ok(/^70\[hello\]\[ Z {3}\]\[ab {4}\]69\nell\/o\/5$/m, /^0 OK, 40:1$/)),
  make('dim-again', ['DIM'], ['B'], ['{DIM} a(5): {LET} a(5)=1: {DIM} a(5): {PRINT} "z";a(5): {DIM} a(2): {PRINT} a(3)'],
    says(/^3 Subscript wrong, 0:6$/, /^z0$/m)),
  // A number and a number array may share a name; a string array replaces the string of its name.
  make('dim-names', ['DIM', 'LET'], ['B'], ['{LET} a=3: {DIM} a(2): {LET} a(1)=4: {LET} s$="long string": {DIM} s$(3): {PRINT} a;a(1);"[";s$;"]"'],
    ok(/^34\[ {3}\]$/m)),
  make('dim-subscript-rounds', ['DIM', 'LET'], ['B'], ['{DIM} n(3): {LET} n(2.4)=5: {LET} n(2.5)=6: {PRINT} "n";n(2);n(3)'], ok(/^n56$/m)),
  make('dim-string-cut', ['DIM', 'LET'], ['B'], ['{DIM} a$(2,3): {LET} a$(1)="abcdef": {LET} a$(2)="d": {PRINT} "[";a$(1);a$(2);"]"'], ok(/^\[abcd {2}\]$/m)),
  fails('dim-whole-string-array', ['DIM'], '{DIM} a$(2,3): {PRINT} a$', /^3 Subscript wrong, 0:2$/, ['E', 'B']),
  fails('dim-zero', ['DIM'], '{DIM} a(0)', /^3 Subscript wrong, 0:1$/, ['E', 'B']),
  fails('dim-minus', ['DIM'], '{DIM} a(-1)', /^B Integer out of range, 0:1$/),
  fails('dim-65536', ['DIM'], '{DIM} a(65536)', /^B Integer out of range, 0:1$/, ['E', 'B']),
  fails('dim-too-big', ['DIM'], '{DIM} a(10000)', /^4 Out of memory, 0:1$/, ['E', 'B']),
  fails('dim-too-big-two', ['DIM'], '{DIM} a(200,200)', /^4 Out of memory, 0:1$/),
  fails('subscript-over', ['DIM'], '{DIM} a(5): {PRINT} a(6)', /^3 Subscript wrong, 0:2$/),
  fails('subscript-zero', ['DIM'], '{DIM} a(5): {PRINT} a(0)', /^3 Subscript wrong, 0:2$/),
  fails('subscript-minus', ['DIM'], '{DIM} a(5): {PRINT} a(-1)', /^B Integer out of range, 0:2$/),
  fails('subscript-too-many', ['DIM'], '{DIM} a(5): {PRINT} a(1,1)', /^3 Subscript wrong, 0:2$/),
  fails('subscript-too-few', ['DIM'], '{DIM} a(5,5): {PRINT} a(1)', /^3 Subscript wrong, 0:2$/),
  fails('array-without-subscript', ['DIM'], '{DIM} a(5): {PRINT} a', /^2 Variable not found, 0:2$/),

  make('def-fn', ['DEF FN', 'FN'], ['N'], [
    '10 {DEF FN} h$(a$,b$)=a$+" "+b$: {DEF FN} m(a,b)=a*(a>b)+b*(b {>=} a)', '20 {PRINT} {FN} h$("hi","you");" ";{FN} m(3,9)', RUN,
  ], ok(/^hi you 9$/m, /^0 OK, 20:1$/)),
  // A definition may stand after its use and is passed over when reached.
  make('def-fn-later', ['DEF FN', 'FN'], ['B'], ['10 {PRINT} "v";{FN} k()', '20 {DEF FN} k()=8: {PRINT} "w"', RUN],
    ok(/^v8\nw$/m, /^0 OK, 20:2$/)),
  make('def-fn-direct', ['DEF FN'], ['B'], ['{DEF FN} a(x)=1: {PRINT} "past"'], ok(/^past$/m, /^0 OK, 0:2$/)),
  make('def-fn-other-name', ['DEF FN', 'FN'], ['E'], ['10 {DEF FN} a(x)=1', '20 {PRINT} {FN} b(1)', RUN], says(/^P FN without DEF, 20:1$/)),

  make('rem', ['REM'], ['N', 'B', 'S'], ['10 {REM} {PRINT} "no": {PRINT} "x" )( ??', '20 {PRINT} "yes": {REM} :: junk )(', RUN],
    ok(/^yes$/m, /^0 OK, 20:2$/)),
  make('rem-direct', ['REM'], ['B'], ['{PRINT} "one": {REM} ) : {PRINT} "two"'], ok(/^(?![\s\S]*two)one$/m, /^0 OK, 0:2$/)),

  make('if', ['IF', 'THEN'], ['N'], ['{IF} 1=1 {THEN} {PRINT} "T";: {PRINT} "U"'], ok(/^TU$/m, /^0 OK, 0:3$/)),
  make('if-false', ['IF', 'THEN'], ['N', 'B'], ['10 {PRINT} "a";: {IF} 1=2 {THEN} {PRINT} "T";: {PRINT} "U"', '20 {PRINT} "b"', RUN],
    ok(/^ab$/m, /^0 OK, 20:1$/)),
  make('if-values', ['IF', 'THEN'], ['B'], [
    '10 {IF} 1e-38 {THEN} {PRINT} "tiny ";', '20 {IF} -1e38 {THEN} {PRINT} "minus ";', '30 {IF} .5-.5 {THEN} {PRINT} "zero ";', '40 {PRINT} "end"', RUN,
  ], ok(/^tiny minus end$/m)),
  fails('if-no-variable', ['IF', 'THEN'], '{IF} q {THEN} {PRINT} 1', /^2 Variable not found, 0:1$/),
];

const onErr = [
  // PEEK 23739 is the error number (6 here), 23736 the line, 23738 the statement.
  make('on-err-goto', ['ON ERR', 'GO TO'], ['N'], [
    '10 {ON ERR} {GO TO} 100', '20 {PRINT} "a": {PRINT} 1/0: {PRINT} "b"', '30 {STOP}',
    '100 {PRINT} "caught ";{PEEK} 23739;" ";{PEEK} 23736+256*{PEEK} 23737;" ";{PEEK} 23738', RUN,
  ], ok(/^a\ncaught 6 20 2$/m, /^0 OK, 100:1$/)),
  // ON ERR CONTINUE goes back to the statement that failed.
  make('on-err-continue', ['ON ERR', 'GO TO', 'CONTINUE', 'RESET'], ['N'], [
    '10 {ON ERR} {GO TO} 100', '20 {PRINT} "v=";10/d: {PRINT} "after"', '30 {ON ERR} {RESET} : {STOP}',
    '100 {LET} d=2: {PRINT} "fix": {ON ERR} {CONTINUE}', RUN,
  ], says(/^9 STOP statement, 30:2$/, /^v=fix\nv=5\nafter$/m)),
  make('on-err-reset', ['ON ERR', 'GO TO', 'RESET'], ['N'], [
    '10 {ON ERR} {GO TO} 100', '20 {ON ERR} {RESET}', '30 {PRINT} 1/0', '100 {PRINT} "caught"', RUN,
  ], says(/^6 Number too big, 30:1$/)),
  make('on-err-continue-no-error', ['ON ERR', 'CONTINUE'], ['B'], ['10 {ON ERR} {CONTINUE} : {PRINT} "went on"', RUN],
    ok(/^went on$/m, /^0 OK, 10:2$/)),
  make('on-err-stop', ['ON ERR', 'GO TO', 'STOP', 'RESET'], ['B'], [
    '10 {ON ERR} {GO TO} 100', '20 {STOP}', '100 {PRINT} "caught ";{PEEK} 23739: {ON ERR} {RESET}', RUN,
  ], ok(/^caught 9$/m, /^0 OK, 100:2$/)),
  make('on-err-break', ['ON ERR', 'GO TO', 'RESET'], ['B'], [
    '10 {ON ERR} {GO TO} 100', '20 {GO TO} 20', '100 {PRINT} "caught ";{PEEK} 23739: {ON ERR} {RESET}',
    ...START, { frames: 30 }, { brk: true }, { check: true },
  ], ok(/^caught 21$/m, /^0 OK, 100:2$/)),
  make('on-err-second-error', ['ON ERR', 'GO TO', 'RESET'], ['B'], [
    '10 {ON ERR} {GO TO} 100: {STOP}', '100 {PRINT} "t": {ON ERR} {RESET} : {PRINT} 1/0', RUN,
  ], says(/^6 Number too big, 100:3$/, /^t$/m)),
  // stock: the trap stays set after the program ends and catches errors in direct commands.
  make('on-err-direct', ['ON ERR', 'GO TO', 'RESET'], ['B'], [
    '100 {PRINT} "trapped ";{PEEK} 23739: {ON ERR} {RESET}', '{ON ERR} {GO TO} 100: {PRINT} 1/0',
  ], ok(/^trapped 6$/m, /^0 OK, 100:2$/)),
  // stock: no range check on the line number.
  make('on-err-70000', ['ON ERR', 'GO TO'], ['B'], ['{ON ERR} {GO TO} 70000: {PRINT} "taken"'], ok(/^taken$/m)),
  make('on-err-no-variable', ['ON ERR', 'GO TO'], ['E'], ['{ON ERR} {GO TO} q'], says(/^2 Variable not found, 0:1$/)),

  // RESET with no cartridge or bank device does nothing that BASIC can see.
  make('reset', ['RESET'], ['N'], ['10 {PRINT} "one": {RESET} : {PRINT} "two"', RUN], ok(/^one\ntwo$/m, /^0 OK, 10:3$/)),
  make('reset-forms', ['RESET'], ['B'], ['{LET} a=1: {RESET} : {RESET} *: {RESET} #0: {RESET} #2: {PRINT} "kept ";a'], ok(/^kept 1$/m, /^0 OK, 0:6$/)),
  fails('reset-stream-closed', ['RESET'], '{RESET} #4', /^O Invalid stream, 0:1$/),
  fails('reset-stream-17', ['RESET'], '{RESET} #17', /^O Invalid stream, 0:1$/, ['E', 'B']),
  // stock: 16, one past the last stream, is not refused.
  make('reset-stream-16', ['RESET'], ['B'], ['{RESET} #16: {PRINT} "taken"'], ok(/^taken$/m, /^0 OK, 0:2$/)),
];

const pokePauseRandomize = [
  make('poke', ['POKE', 'CLEAR', 'PEEK'], ['N', 'B'], [
    '{CLEAR} 50000: {POKE} 50001,255: {POKE} 50002,-1: {POKE} 50003,-255: {POKE} 50004.4,3.5: {POKE} 50005,0',
    '{PRINT} {PEEK} 50001;" ";{PEEK} 50002;" ";{PEEK} 50003;" ";{PEEK} 50004;" ";{PEEK} 50005',
  ], ok(/^255 255 1 4 0$/m)),
  make('poke-top', ['POKE', 'CLEAR'], ['B'], ['{CLEAR} 65534: {POKE} 65535,7: {PRINT} "p";{PEEK} 65535'], ok(/^p7$/m)),
  // A byte of the first text cell and its colour. The "A" loses its top line to a bar.
  make('poke-screen', ['POKE'], ['N'], ['{PRINT} "A": {POKE} 16384,255: {POKE} 22528,2: {PRINT} "poked ";{PEEK} 16384;{PEEK} 22528'],
    ok(/^·\npoked 2552$/m)),
  fails('poke-256', ['POKE'], '{POKE} 50000,256', /^B Integer out of range, 0:1$/, ['E', 'B']),
  fails('poke-minus-256', ['POKE'], '{POKE} 50000,-256', /^B Integer out of range, 0:1$/, ['E', 'B']),
  fails('poke-address-65536', ['POKE'], '{POKE} 65536,0', /^B Integer out of range, 0:1$/, ['E', 'B']),
  fails('poke-address-minus', ['POKE'], '{POKE} -1,0', /^B Integer out of range, 0:1$/),

  make('pause', ['PAUSE'], ['N'], [timed('{PAUSE} 50: {PRINT} "rested"')], ok(/^rested$/m, /^0 OK, 0:2$/)),
  make('pause-1', ['PAUSE'], ['B'], [timed('{PAUSE} 1: {PRINT} "one"')], ok(/^one$/m)),
  make('pause-fraction', ['PAUSE'], ['B'], [timed('{PAUSE} 25.6: {PRINT} "part"')], ok(/^part$/m)),
  make('pause-long', ['PAUSE'], ['B'], [timed('{PAUSE} 600: {PRINT} "long"')], ok(/^long$/m)),
  make('pause-0', ['PAUSE'], ['N', 'B'], [
    timed('{PAUSE} 10'), '10 {PAUSE} 0: {PRINT} "go"', ...START, { frames: 100 }, { check: 'now' }, { keys: [['A']] }, { check: true },
  ], ok(/^go$/m, /^0 OK, 10:2$/)),
  // 65535 also waits for ever.
  make('pause-65535', ['PAUSE'], ['B'], [
    timed('{PAUSE} 10'), '10 {PAUSE} 65535: {PRINT} "woke"', ...START, { frames: 100 }, { check: 'now' }, { keys: [['A']] }, { check: true },
  ], ok(/^woke$/m, /^0 OK, 10:2$/)),
  make('pause-key-cuts', ['PAUSE'], ['N'], [
    timed('{PAUSE} 10'), '10 {PAUSE} 5000: {PRINT} "cut"', ...START, { frames: 100 }, { keys: [['A']] }, { check: true },
  ], ok(/^cut$/m, /^0 OK, 10:2$/)),
  make('pause-break', ['PAUSE'], ['E'], [
    timed('{PAUSE} 10'), '10 {PAUSE} 0: {PRINT} "no"', ...START, { frames: 30 }, { brk: true }, { check: true },
  ], says(/^L BREAK into program, 10:1$/)),
  make('pause-65536', ['PAUSE'], ['E', 'B'], [timed('{PAUSE} 65536')], says(/^B Integer out of range, 0:1$/)),
  make('pause-minus', ['PAUSE'], ['E'], [timed('{PAUSE} -1')], says(/^B Integer out of range, 0:1$/)),

  make('randomize-number', ['RANDOMIZE', 'RND', 'PEEK'], ['N'], [
    '{RANDOMIZE} 42: {PRINT} {PEEK} 23670+256*{PEEK} 23671;" ";{RND};" ";{PEEK} 23670+256*{PEEK} 23671',
  ], ok(/^42 \.049194336 3224$/m)),
  make('randomize-top', ['RANDOMIZE'], ['B'], ['{RANDOMIZE} 65535: {PRINT} "s";{PEEK} 23670;" ";{PEEK} 23671'], ok(/^s255 255$/m)),
  // Without a number the seed comes from FRAMES. The rule is checked, then the values are made fixed again.
  make('randomize-frames', ['RANDOMIZE', 'PEEK'], ['N', 'B'], [
    '{RANDOMIZE} : {LET} s={PEEK} 23670+256*{PEEK} 23671: {LET} f={PEEK} 23672+256*{PEEK} 23673: {PRINT} "rule ";(f-s<3 {AND} f-s {>=} 0);" ";s>0: {RANDOMIZE} 5: {LET} s=0: {LET} f=0',
  ], ok(/^rule 1 1$/m)),
  make('randomize-0', ['RANDOMIZE', 'PEEK'], ['B'], [
    '{RANDOMIZE} 7: {RANDOMIZE} 0: {PRINT} "changed ";{PEEK} 23670+256*{PEEK} 23671 {<>} 7: {RANDOMIZE} 5',
  ], ok(/^changed 1$/m)),
  fails('randomize-65536', ['RANDOMIZE'], '{RANDOMIZE} 65536', /^B Integer out of range, 0:1$/, ['E', 'B']),
  fails('randomize-minus', ['RANDOMIZE'], '{RANDOMIZE} -1', /^B Integer out of range, 0:1$/),
];

// Reports that need a word from another group, a full memory, a tape or a channel of one's own.
const otherReports = [
  make('report-no-room-for-line', [], ['E', 'B'], ['{CLEAR} 26900: {PRINT} "free ";{FREE}', LONG_REM],
    says(/^G No room for line, 0:1$/, /^free 161$/m)),
  fails('report-file-name-empty', [], '{SAVE} ""', /^F Invalid file name, 0:1$/),
  fails('report-file-name-long', [], '{SAVE} "elevenchars"', /^F Invalid file name, 0:1$/),
  fails('report-io-print', [], '{INPUT} #2;a', /^J Invalid I\/O device, 0:1$/),
  fails('report-colour', [], '{PRINT} {INK} 10;"x"', /^K Invalid colou?r, 0:1$/),
  fails('report-stream', [], '{PRINT} #4;"x"', /^O Invalid stream, 0:1$/),
  fails('report-stream-16', [], '{PRINT} #16;"x"', /^O Invalid stream, 0:1$/),
  // No stock channel reports "End of file", so one is made: stream 2's input routine (found through CHANS) is
  // pointed at OR 1 : RET, "no character and never will be".
  make('report-end-of-file', ['INPUT'], ['E'], [
    '{CLEAR} 59999: {POKE} 60000,246: {POKE} 60001,1: {POKE} 60002,201',
    '{LET} c={PEEK} 23631+256*{PEEK} 23632: {POKE} c+7,96: {POKE} c+8,234: {INPUT} #2;a',
  ], says(/^8 End of file, 0:4$/)),
  make('report-tape-loading', [], ['E'], ['{CLEAR} 49999', { tape: BAD_TAPE }, '{LOAD} "" {$AF}'],
    says(/^R Tape loading error, 0:1$/, /^Bytes: bad/m)),
];

// ---- syntax -------------------------------------------------------------------------------------------------
const syntax = [
  make('syntax-data', ['DEF FN', 'READ', 'DATA', 'RESTORE', 'STOP', 'CONTINUE', 'NEW', 'RUN'], ['S'], [
    '10 {DEF FN} a$(b$,c)=b$( {TO} c): {READ} x,y$(2),z(1,2): {DATA} 1,"a",x+1',
    '20 {RESTORE} : {RESTORE} x*10: {STOP} : {CONTINUE} : {NEW} : {RUN} : {RUN} x',
  ], { screen: /10 DEF FN +a\$\(b\$,c\)=b\$\( TO +c\)\n: READ +x,y\$\(2\),z\(1,2\): DATA +1,\n"a",x\+1\n +20> RESTORE +: RESTORE +x\*10:\nSTOP +: CONTINUE +: NEW +: RUN\n: RUN +x$/m }),
  make('syntax-flow', ['FOR', 'TO', 'STEP', 'NEXT', 'GO TO', 'GO SUB', 'RETURN', 'IF', 'THEN', 'CLEAR'], ['S'], [
    '10 {FOR} i=a {TO} b {STEP} c: {NEXT} i: {GO TO} a*2: {GO SUB} b',
    '20 {RETURN} : {IF} a$="" {THEN} {RETURN} : {CLEAR} : {CLEAR} a+1',
  ], { screen: /10 FOR +i=a TO +b STEP +c: NEX\nT +i: GO TO +a\*2: GO SUB +b\n +20> RETURN +: IF +a\$="" THEN\nRETURN +: CLEAR +: CLEAR +a\+1$/m }),
  make('syntax-values', ['LET', 'DIM', 'POKE', 'PAUSE', 'RANDOMIZE', 'RESET', 'ON ERR', 'GO TO', 'CONTINUE'], ['S'], [
    timed('{PAUSE} 1'),
    '10 {LET} a$(2 {TO} 3)="x": {DIM} a$(b,c): {POKE} a,b: {PAUSE} a: {RANDOMIZE} : {RANDOMIZE} a',
    '20 {ON ERR} {GO TO} a*10: {ON ERR} {CONTINUE} : {ON ERR} {RESET} : {RESET} : {RESET} *: {RESET} #a',
  ], { screen: /10 LET +a\$\(2 TO +3\)="x": ?DIM[\s\S]*20> ?ON ERR[\s\S]*RESET +#a/ }),

  refused('refuse-def-fn', ['DEF FN'], '10 {DEF FN} (x)=x', /^10 DEF FN +\?\(x\)=x/),
  refused('refuse-def-fn-equals', ['DEF FN'], '10 {DEF FN} a(x) x', /^10 DEF FN +a\(x\) +\?x/),
  refused('refuse-def-fn-long-name', ['DEF FN'], '10 {DEF FN} ab(x)=1', /^10 DEF FN +a\?b\(x\)=1/),
  refused('refuse-def-fn-type', ['DEF FN'], '10 {DEF FN} a$()=5', /^10 DEF FN +a\$\(\)=5\?/),
  refused('refuse-stop', ['STOP'], '{STOP} 1', /^STOP +\?1/),
  refused('refuse-read', ['READ'], '{READ} 1', /^READ +\?1/),
  refused('refuse-data', ['DATA'], '10 {DATA}', /^10 DATA +\?/),
  refused('refuse-restore', ['RESTORE'], '{RESTORE} "a"', /^RESTORE +"a"\?/),
  refused('refuse-new', ['NEW'], '{NEW} 1', /^NEW +\?1/),
  refused('refuse-continue', ['CONTINUE'], '{CONTINUE} 10', /^CONTINUE +\?10/),
  refused('refuse-dim', ['DIM'], '{DIM} a', /^DIM +a\?/),
  refused('refuse-dim-long-name', ['DIM'], '{DIM} ab(2)', /^DIM +ab\?\(2\)/),
  refused('refuse-for-string', ['FOR'], '{FOR} a$=1 {TO} 2', /^FOR +a\$\?=1 TO +2/),
  refused('refuse-for-long-name', ['FOR'], '{FOR} ab=1 {TO} 2', /^FOR +ab\?=1 TO +2/),
  refused('refuse-goto', ['GO TO'], '{GO TO} "a"', /^GO TO +"a"\?/),
  refused('refuse-gosub', ['GO SUB'], '{GO SUB}', /^GO SUB +\?/),
  refused('refuse-let', ['LET'], '{LET} 1=2', /^LET +\?1=2/),
  refused('refuse-let-type', ['LET'], '{LET} a$=1', /^LET +a\$=1\?/),
  refused('refuse-next', ['NEXT'], '{NEXT} 1', /^NEXT +\?1/),
  refused('refuse-run', ['RUN'], '{RUN} "a"', /^RUN +"a"\?/),
  refused('refuse-if', ['IF'], '{IF} "a" {THEN} {PRINT} 1', /^IF +"a" ?\? ?THEN/),
  refused('refuse-clear', ['CLEAR'], '{CLEAR} "a"', /^CLEAR +"a"\?/),
  refused('refuse-return', ['RETURN'], '{RETURN} 10', /^RETURN +\?10/),
  refused('refuse-on-err', ['ON ERR', 'STOP'], '10 {ON ERR} {STOP}', /^10 ON ERR +\? ?STOP/),
  refused('refuse-on-err-alone', ['ON ERR'], '10 {ON ERR}', /^10 ON ERR +\?/),
  refused('refuse-reset', ['RESET'], '{RESET} 5', /^RESET +\?5/),
  refused('refuse-poke', ['POKE'], '{POKE} 1', /^POKE +1\?/),
  refused('refuse-poke-semicolon', ['POKE'], '{POKE} 1;2', /^POKE +1\?;2/),
  make('refuse-pause', ['PAUSE'], ['S'], [timed('{PAUSE}')], says(/^PAUSE +\?/)),
  refused('refuse-randomize', ['RANDOMIZE'], '{RANDOMIZE} "a"', /^RANDOMIZE +"a"\?/),
];

export default [
  ...stopAndContinue, ...data, ...newRunClear, ...jumps, ...loops, ...variables, ...onErr, ...pokePauseRandomize,
  ...otherReports, ...syntax,
];
