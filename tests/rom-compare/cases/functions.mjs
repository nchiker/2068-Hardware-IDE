// Design piece 5: the functions, and the print items, operators and parts of statements. Also number printing,
// the limits of floating point, strings, slicing and operator priority. Stock is the reference: where it does
// something odd (marked "stock:"), the case keeps it.
"use strict";

const make = (id, covers, kinds, steps, witness) => ({
  id: `functions-${id}`, covers, kinds,
  steps: steps.map((s) => (typeof s === 'string' ? { enter: s } : s)),
  witness,
});
const ok = (screen, report = /^0 OK, /) => ({ report, screen });
const says = (report) => ({ report });
const RUN = '{RUN}';
const ENTER = { keys: [['ENTER']] };
// A direct command that must stop with a report.
const fails = (id, covers, text, report, kinds = ['E']) => make(id, covers, kinds, [text], says(report));
// A line the ROM must refuse. The witness shows where it put the flashing "?".
const refused = (id, covers, text, report) => make(id, covers, ['S'], [text], says(report));

const valueCases = [
  // ---- numbers from nowhere ---------------------------------------------------------------------------
  make('rnd', ['RND'], ['N'], ['{PRINT} {RND}: {PRINT} {RND}'], ok(/^\.0011291504\n\.08581543$/m)),
  make('rnd-seed', ['RND', 'RANDOMIZE'], ['N', 'B'], [
    '{RANDOMIZE} 1: {PRINT} {RND};" ";{RND};" ";{PEEK} 23670',
    '{RANDOMIZE} 65535: {PRINT} {RND};" ";{RND}',
  ], ok(/^\.0022735596 0\.17164612 241\n0\.99885559 0\.91416931$/m)),
  make('rnd-range', ['RND'], ['B'], [
    '10 {RANDOMIZE} 1: {LET} b=0: {FOR} i=1 {TO} 100: {LET} r={RND}: {IF} r<0 {OR} r{>=}1 {THEN} {LET} b=b+1',
    '20 {NEXT} i: {PRINT} "bad ";b;" last ";r', RUN,
  ], ok(/^bad 0 last 0\.63148499$/m)),
  make('pi', ['PI'], ['N', 'B'], ['{PRINT} {PI};" ";-{PI};" ";{PI}*1000000'],
    ok(/^3\.1415927 -3\.1415927 3141592\.7$/m)),

  // ---- keyboard, joysticks, ports, memory -------------------------------------------------------------
  make('inkey-none', ['INKEY$'], ['N', 'B'], ['{PRINT} "[";{INKEY$};"]";{LEN} {INKEY$};{CODE} {INKEY$}'], ok(/^\[\]00$/m)),
  make('inkey-held', ['INKEY$'], ['N'], [
    '10 {LET} k$={INKEY$}: {IF} k$="" {THEN} {GO TO} 10',
    '20 {PRINT} "got ";k$;" ";{LEN} k$', { type: RUN }, ENTER, { frames: 10 }, { keys: [['Q']] }, { check: true },
  ], ok(/^got q 1$/m, /^0 OK, 20:1$/)),
  // stock: streams 0 and 1 (the keyboard) give "" when no key is down.
  make('inkey-stream0', ['INKEY$'], ['B'], ['{PRINT} "[";{INKEY$} #0;"][";{INKEY$} #1;"]"'], ok(/^\[\]\[\]$/m)),
  fails('inkey-stream-screen', ['INKEY$'], '{PRINT} {INKEY$} #2', /^J Invalid I\/O device, 0:1$/),
  fails('inkey-stream-closed', ['INKEY$'], '{PRINT} {INKEY$} #4', /^O Invalid stream, 0:1$/),
  fails('inkey-stream-16', ['INKEY$'], '{PRINT} {INKEY$} #16', /^B Integer out of range, 0:1$/, ['E', 'B']),

  make('stick-centre', ['STICK'], ['N'], ['{PRINT} "s ";{STICK} (1,1);{STICK} (1,2);{STICK} (2,1);{STICK} (2,2)'], ok(/^s 0000$/m)),
  make('stick-moved', ['STICK', 'SOUND'], ['N', 'B'], [
    { joystick: [0xFE, 0x77] }, '{PRINT} {STICK} (1,1);" ";{STICK} (1,2);" ";{STICK} (2,1);" ";{STICK} (2,2)',
    // The ROM writes $FF to AY register 7 after every report, which turns the joystick port into an output. The
    // Technical Manual's advice (6.6.3) is to clear bit 6 again before reading.
    { joystick: [0x7B, 0xF5] }, '{SOUND} 7,63: {PRINT} {STICK} (1,1);" ";{STICK} (1,2);" ";{STICK} (2,1);" ";{STICK} (2,2)',
  ], ok(/^1 8 0 1\n4 10 1 0$/m)),
  // stock: the sign of both arguments is ignored, so STICK(-1,-1) is STICK(1,1).
  make('stick-negative', ['STICK'], ['B'], [{ joystick: [0xFE, 0xFF] }, '{PRINT} "n";{STICK} (-1,-1)'], ok(/^n1$/m)),
  fails('stick-what0', ['STICK'], '{PRINT} {STICK} (0,1)', /^A Invalid argument, 0:1$/, ['E', 'B']),
  fails('stick-what3', ['STICK'], '{PRINT} {STICK} (3,1)', /^A Invalid argument, 0:1$/),
  fails('stick-player0', ['STICK'], '{PRINT} {STICK} (1,0)', /^A Invalid argument, 0:1$/),
  fails('stick-player3', ['STICK'], '{PRINT} {STICK} (1,3)', /^A Invalid argument, 0:1$/),
  fails('stick-player300', ['STICK'], '{PRINT} {STICK} (1,300)', /^B Integer out of range, 0:1$/),

  make('free', ['FREE'], ['N'], ['{CLEAR} 40000: {PRINT} "f ";{FREE}'], ok(/^f 13264$/m)),
  make('free-shrinks', ['FREE'], ['N', 'B'], [
    '{CLEAR} 40000: {LET} a={FREE}: {DIM} b(100): {PRINT} "used ";a-{FREE}',
  ], ok(/^used 517$/m)),
  make('free-small', ['FREE'], ['B'], ['{CLEAR} 27000: {PRINT} "left ";{FREE}'], ok(/^left 261$/m)),

  make('peek', ['PEEK'], ['N'], [
    '{CLEAR} 50000: {POKE} 50001,5: {POKE} 50002,6: {PRINT} {PEEK} 50001;{PEEK} 50002;" ";{PEEK} (15616+8*33+1)',
  ], ok(/^56 60$/m)),
  make('peek-rounds', ['PEEK'], ['B'], [
    '{CLEAR} 50000: {POKE} 50001,5: {POKE} 50002,6: {PRINT} "r";{PEEK} 50001.4;{PEEK} 50001.5;" ";{PEEK} 65535.4',
  ], ok(/^r56 0$/m)),
  fails('peek-65536', ['PEEK'], '{PRINT} {PEEK} 65536', /^B Integer out of range, 0:1$/, ['E', 'B']),
  fails('peek-minus', ['PEEK'], '{PRINT} {PEEK} -1', /^B Integer out of range, 0:1$/, ['E', 'B']),
  fails('peek-65535.5', ['PEEK'], '{PRINT} {PEEK} 65535.5', /^B Integer out of range, 0:1$/, ['E', 'B']),

  make('in', ['IN'], ['N', 'B'], ['{PRINT} "in ";{IN} 254;" ";{IN} 31;" ";{IN} 65535'], ok(/^in 255 255 0$/m)),
  make('in-paging', ['IN'], ['N'], ['{PRINT} "p ";{IN} 244;" ";{IN} 255'], ok(/^p 0 0$/m)),
  fails('in-65536', ['IN'], '{PRINT} {IN} 65536', /^B Integer out of range, 0:1$/, ['E', 'B']),
  fails('in-minus', ['IN'], '{PRINT} {IN} -1', /^B Integer out of range, 0:1$/),

  make('usr-udg', ['USR'], ['N', 'B'], ['{PRINT} {USR} "a";" ";{USR} "A";" ";{USR} "u";" ";{USR} "{$90}";" ";{USR} "{$A4}"'],
    ok(/^65368 65368 65528 65368 65528$/m)),
  // LD BC,12345 ; RET
  make('usr-code', ['USR'], ['N'], [
    '{CLEAR} 59999: {POKE} 60000,1: {POKE} 60001,57: {POKE} 60002,48: {POKE} 60003,201: {PRINT} "bc=";{USR} 60000',
  ], ok(/^bc=12345$/m)),
  // BC holds the address on entry.
  make('usr-entry-bc', ['USR'], ['N'], ['{CLEAR} 59999: {POKE} 60000,201: {PRINT} "bc=";{USR} 60000'], ok(/^bc=60000$/m)),
  fails('usr-letter-v', ['USR'], '{PRINT} {USR} "v"', /^A Invalid argument, 0:1$/, ['E', 'B']),
  fails('usr-two-letters', ['USR'], '{PRINT} {USR} "ab"', /^A Invalid argument, 0:1$/),
  fails('usr-empty', ['USR'], '{PRINT} {USR} ""', /^A Invalid argument, 0:1$/),
  fails('usr-digit', ['USR'], '{PRINT} {USR} "1"', /^A Invalid argument, 0:1$/),
  fails('usr-65536', ['USR'], '{PRINT} {USR} 65536', /^B Integer out of range, 0:1$/, ['E', 'B']),
  fails('usr-minus', ['USR'], '{PRINT} {USR} -1', /^B Integer out of range, 0:1$/),

  // ---- reading the screen -----------------------------------------------------------------------------
  make('point', ['POINT', 'PLOT'], ['N', 'B'], [
    '{PLOT} 3,4: {PLOT} 255,175: {PRINT} "p";{POINT} (3,4);{POINT} (4,4);{POINT} (255,175);{POINT} (0,0)',
  ], ok(/^p1010 *·?$/m)),
  // stock: the sign of a coordinate is ignored.
  make('point-negative', ['POINT', 'PLOT'], ['B'], ['{PLOT} 3,4: {PRINT} "n";{POINT} (-3,4);{POINT} (3,-4);{POINT} (-4,4)'], ok(/^n110/m)),
  fails('point-x256', ['POINT'], '{PRINT} {POINT} (256,0)', /^B Integer out of range, 0:1$/, ['E', 'B']),
  fails('point-y176', ['POINT'], '{PRINT} {POINT} (0,176)', /^B Integer out of range, 0:1$/, ['E', 'B']),
  make('screen', ['SCREEN$', 'INVERSE'], ['N'], [
    '{PRINT} "A";{INVERSE} 1;"b";{INVERSE} 0;" {$8F}"',
    '{PRINT} {AT} 5,0;"[";{SCREEN$} (0,0);{SCREEN$} (0,1);{SCREEN$} (0,2);"]";{LEN} {SCREEN$} (0,3);{LEN} {SCREEN$} (3,3)',
  ], ok(/^\[Ab \]11$/m)),
  make('screen-graphics', ['SCREEN$'], ['B'], [
    '{PRINT} "{$90}{$8F}{$7F}"',
    '{PRINT} {AT} 2,0;"g";{LEN} {SCREEN$} (0,0);{LEN} {SCREEN$} (0,1);{CODE} {SCREEN$} (0,2)',
  ], ok(/^g11127$/m)),
  // stock: no range check. Row 24 and column 32 give no error.
  make('screen-outside', ['SCREEN$'], ['B'], [
    '{PRINT} "o";{LEN} {SCREEN$} (24,0);{LEN} {SCREEN$} (0,32);{LEN} {SCREEN$} (23,31)',
  ], ok(/^o011$/m)),
  fails('screen-256', ['SCREEN$'], '{PRINT} {SCREEN$} (256,0)', /^B Integer out of range, 0:1$/),
  make('attr', ['ATTR', 'INK', 'PAPER', 'FLASH', 'BRIGHT'], ['N'], [
    '{PRINT} {INK} 2;{PAPER} 5;{FLASH} 1;{BRIGHT} 1;"x"',
    '{PRINT} {AT} 3,0;{ATTR} (0,0);" ";{ATTR} (23,31);" ";{ATTR} (0,1)',
  ], ok(/^234 56 56$/m)),
  // stock: the sign is ignored, and rows past 23 and columns past 31 are read from the memory that follows.
  make('attr-outside', ['ATTR', 'PAPER'], ['B'], [
    '{PRINT} "a";{AT} 1,1;{PAPER} 3;"b"',
    '{PRINT} {AT} 5,0;{ATTR} (-1,-1);" ";{ATTR} (24,0);" ";{ATTR} (0,33)',
  ], ok(/^24 0 24$/m)),
  fails('attr-256', ['ATTR'], '{PRINT} {ATTR} (256,1)', /^B Integer out of range, 0:1$/, ['E', 'B']),

  // ---- strings ----------------------------------------------------------------------------------------
  make('code', ['CODE'], ['N', 'B'], [
    '{PRINT} {CODE} "";" ";{CODE} "A";" ";{CODE} "abc";" ";{CODE} " ";" ";{CODE} "{PRINT}";" ";{CODE} "{$90}";" ";{CODE} """"',
  ], ok(/^0 65 97 32 245 144 34$/m)),
  make('chr', ['CHR$', 'CODE'], ['N', 'B'], [
    '{PRINT} {CHR$} 65;{CHR$} 255;"/";{CODE} {CHR$} 0;"/";{CODE} {CHR$} 200;"/";{CHR$} 64.5;{CHR$} 65.4;"/";{CODE} {CHR$} 255.4',
  ], ok(/^A COPY \/0\/200\/AA\/255$/m)),
  fails('chr-256', ['CHR$'], '{PRINT} {CHR$} 256', /^B Integer out of range, 0:1$/, ['E', 'B']),
  fails('chr-minus', ['CHR$'], '{PRINT} {CHR$} -1', /^B Integer out of range, 0:1$/),
  fails('chr-255.5', ['CHR$'], '{PRINT} {CHR$} 255.5', /^B Integer out of range, 0:1$/, ['E', 'B']),
  make('len', ['LEN', 'DIM'], ['N', 'B'], [
    '{DIM} a$(700): {PRINT} {LEN} "";" ";{LEN} "abc";" ";{LEN} a$',
    '{PRINT} {LEN} "{PRINT}{TO}";" ";{LEN} """";" ";{LEN} ("ab"+"cde");" ";{LEN} "ab"+1',
  ], ok(/^0 3 700\n2 1 5 3$/m)),
  make('str', ['STR$', 'LEN', 'PI'], ['N', 'B'], [
    '{PRINT} {STR$} 0;"/";{STR$} -1.5;"/";{STR$} .5;"/";{STR$} 1e20;"/";{LEN} {STR$} {PI};"/";{STR$} (2+3)+"x"',
  ], ok(/^0\/-1\.5\/0\.5\/1E\+20\/9\/5x$/m)),
  make('str-small', ['STR$'], ['B'], ['{PRINT} {STR$} .00001;"/";{STR$} 123456789012;"/";{STR$} (-1/3)'],
    ok(/^\.00001\/1\.2345679E\+11\/-0\.33333333$/m)),
  make('val', ['VAL'], ['N', 'B'], ['{LET} x=7: {PRINT} {VAL} "x*x+1";" ";{VAL} "2^{VAL} ""3""";" ";{VAL} " .5 ";" ";{VAL} "007"'],
    ok(/^50 8 0\.5 7$/m)),
  make('val-nested', ['VAL', 'PI', 'LEN'], ['N'], ['{PRINT} {VAL} "{PI}*2";" ";{VAL} "{LEN} ""abc""";" ";{VAL} "{VAL} ""1+1""+1"'],
    ok(/^6\.2831853 3 3$/m)),
  fails('val-unfinished', ['VAL'], '{PRINT} {VAL} "1+"', /^C Nonsense in BASIC, 0:1$/),
  fails('val-empty', ['VAL'], '{PRINT} {VAL} ""', /^C Nonsense in BASIC, 0:1$/, ['E', 'B']),
  fails('val-string', ['VAL'], '{PRINT} {VAL} """a"""', /^C Nonsense in BASIC, 0:1$/),
  fails('val-colon', ['VAL'], '{PRINT} {VAL} "1:2"', /^C Nonsense in BASIC, 0:1$/),
  fails('val-two-numbers', ['VAL'], '{PRINT} {VAL} "1 {PI}"', /^C Nonsense in BASIC, 0:1$/),
  fails('val-no-variable', ['VAL'], '{PRINT} {VAL} "q"', /^2 Variable not found, 0:1$/),
  fails('val-too-big', ['VAL'], '{PRINT} {VAL} "1e38*10"', /^6 Number too big, 0:1$/),
  make('val-str', ['VAL$'], ['N'], ['{LET} a$="b$": {LET} b$="deep": {PRINT} {VAL$} a$;" ";{VAL$} """x""+""y"""'],
    ok(/^deep xy$/m)),
  // VAL$ binds tighter than the slice that follows its argument.
  make('val-str-slice', ['VAL$', 'TO'], ['B'], ['{LET} a$="q": {PRINT} "<";{VAL$} """abc""( {TO} 2)";{VAL$} "a$+a$"( {TO} 2);">"'],
    ok(/^<abq>$/m)),
  fails('val-str-number', ['VAL$'], '{PRINT} {VAL$} "5"', /^C Nonsense in BASIC, 0:1$/),
  // A string variable has a one letter name, so this is not even an expression.
  fails('val-str-long-name', ['VAL$'], '{PRINT} {VAL$} "zz$"', /^C Nonsense in BASIC, 0:1$/),
  fails('val-str-empty', ['VAL$'], '{PRINT} {VAL$} ""', /^C Nonsense in BASIC, 0:1$/, ['E', 'B']),
  fails('val-str-no-variable', ['VAL$'], '{PRINT} {VAL$} "z$"', /^2 Variable not found, 0:1$/),

  // ---- mathematics ------------------------------------------------------------------------------------
  make('sin-cos-tan', ['SIN', 'COS', 'TAN', 'PI'], ['N'], [
    '{PRINT} {SIN} 0;" ";{SIN} ({PI}/2);" ";{SIN} 1;" ";{SIN} -1',
    '{PRINT} {COS} 0;" ";{COS} {PI};" ";{COS} 1;" ";{TAN} 1;" ";{TAN} ({PI}/4)',
  ], ok(/^0 1 0\.84147098 -0\.84147098\n1 -1 0\.54030231 1\.5574077 1$/m)),
  make('sin-cos-tan-big', ['SIN', 'COS', 'TAN'], ['B'], [
    '{PRINT} {SIN} 1000000;" ";{COS} -1000000;" ";{SIN} 1e38;" ";{TAN} 1e-38;" ";{COS} 1e-38',
  ], ok(/^-0\.35021536 0\.9366692 0 1\.846462\n2E-38 1$/m)), // stock: TAN 1e-38 is 1.8464622E-38
  fails('tan-half-pi', ['TAN'], '{PRINT} {TAN} ({PI}/2)', /^6 Number too big, 0:1$/, ['E', 'B']),
  make('arc', ['ASN', 'ACS', 'ATN'], ['N', 'B'], [
    '{PRINT} {ASN} 1;" ";{ASN} -1;" ";{ACS} 1;" ";{ACS} -1;" ";{ACS} 0;" ";{ASN} .5',
    '{PRINT} {ATN} 1;" ";{ATN} 1e38;" ";{ATN} -1e38;" ";{ATN} 0',
  ], ok(/^1\.5707963 -1\.5707963 0 3\.1415927\n 1\.5707963 0\.52359878\n0\.78539816 1\.5707963 -1\.5707963\n0$/m)),
  fails('asn-over', ['ASN'], '{PRINT} {ASN} 1.000001', /^A Invalid argument, 0:1$/, ['E', 'B']),
  fails('asn-under', ['ASN'], '{PRINT} {ASN} -2', /^A Invalid argument, 0:1$/),
  fails('acs-over', ['ACS'], '{PRINT} {ACS} 1.000001', /^A Invalid argument, 0:1$/, ['E', 'B']),
  make('ln-exp', ['LN', 'EXP'], ['N', 'B'], [
    '{PRINT} {LN} 1;" ";{LN} 10;" ";{LN} 1e-38;" ";{LN} 1e38',
    '{PRINT} {EXP} 0;" ";{EXP} 1;" ";{EXP} -1;" ";{EXP} 88;" ";{EXP} -1000',
  ], ok(/^0 2\.3025851 -87\.498234 87\.498234\n1 2\.7182818 0\.36787944 1\.6516362\nE\+38 0$/m)),
  fails('ln-zero', ['LN'], '{PRINT} {LN} 0', /^A Invalid argument, 0:1$/, ['E', 'B']),
  fails('ln-minus', ['LN'], '{PRINT} {LN} -1', /^A Invalid argument, 0:1$/),
  fails('exp-89', ['EXP'], '{PRINT} {EXP} 89', /^6 Number too big, 0:1$/, ['E', 'B']),
  fails('exp-1000', ['EXP'], '{PRINT} {EXP} 1000', /^6 Number too big, 0:1$/),
  make('int', ['INT'], ['N', 'B'], [
    '{PRINT} {INT} 2.9;" ";{INT} -2.1;" ";{INT} -3;" ";{INT} 0;" ";{INT} -.5;" ";{INT} 65536.7;" ";{INT} 1e20',
  ], ok(/^2 -3 -3 0 -1 65536 1E\+20$/m)),
  // stock: the well known -65536 fault.
  make('int-65536', ['INT'], ['B'], ['{PRINT} "i ";{INT} -65536;" ";{INT} -65536.5;" ";{INT} -65535.5'],
    ok(/^i -1 -1 \S+$/m)),
  make('sqr', ['SQR'], ['N', 'B'], ['{PRINT} {SQR} 0;" ";{SQR} 4;" ";{SQR} 2;" ";{SQR} 1e38'],
    ok(/^0 2 1\.4142136 9\.9999999E\+18$/m)),
  fails('sqr-minus', ['SQR'], '{PRINT} {SQR} -1', /^A Invalid argument, 0:1$/, ['E', 'B']),
  make('sgn-abs', ['SGN', 'ABS'], ['N', 'B'], [
    '{PRINT} {SGN} -5;" ";{SGN} 0;" ";{SGN} .001;" ";{SGN} -65536;" ";{ABS} -5;" ";{ABS} 0;" ";{ABS} -65536;" ";{ABS} -1e-38',
  ], ok(/^-1 0 1 -1 5 0 65536 1E-38$/m)),

  // ---- user functions ---------------------------------------------------------------------------------
  make('fn', ['FN', 'DEF FN', 'TO'], ['N'], [
    '10 {DEF FN} a(x,y)=x*10+y: {DEF FN} b$(s$,n)=s$( {TO} n)',
    '20 {DEF FN} c()=42: {DEF FN} d(x)=x+z: {LET} x=100: {LET} z=5',
    '30 {PRINT} {FN} a(1,2);" ";{FN} b$("hello",3);" ";{FN} c();" ";{FN} d(1);" ";x', RUN,
  ], ok(/^12 hel 42 6 100$/m, /^0 OK, 30:1$/)),
  make('fn-nested', ['FN', 'DEF FN'], ['N', 'B'], [
    '10 {DEF FN} f(a)=a*{FN} g(a+1): {DEF FN} g(a)=a+1',
    '20 {PRINT} {FN} f(3);" ";{FN} F(2);" ";{FN} G(0)', RUN,
  ], ok(/^15 8 1$/m, /^0 OK, 20:1$/)),
  make('fn-direct', ['FN', 'DEF FN'], ['N'], ['10 {DEF FN} a(x)=x*x', '{PRINT} {FN} a(9)'], ok(/^81$/m, /^0 OK, 0:1$/)),
  fails('fn-no-def', ['FN'], '{PRINT} {FN} q(1)', /^P FN without DEF, 0:1$/),
  make('fn-too-many', ['FN', 'DEF FN'], ['E'], ['10 {DEF FN} a(x)=x', '20 {PRINT} {FN} a(1,2)', RUN], says(/^Q Parameter error, 20:1$/)),
  make('fn-wrong-type', ['FN', 'DEF FN'], ['E'], ['10 {DEF FN} a(x)=x', '20 {PRINT} {FN} a("s")', RUN], says(/^Q Parameter error, 20:1$/)),
  make('fn-arg-to-none', ['FN', 'DEF FN'], ['E', 'B'], ['10 {DEF FN} a()=1', '20 {PRINT} {FN} a(1)', RUN], says(/^Q Parameter error, 20:1$/)),
  // stock: giving no argument where one is wanted is "Nonsense", not "Parameter error".
  make('fn-too-few', ['FN', 'DEF FN'], ['E', 'B'], ['10 {DEF FN} a(x)=x', '20 {PRINT} {FN} a()', RUN], says(/^C Nonsense in BASIC, 20:1$/)),
  make('fn-body-no-variable', ['FN', 'DEF FN'], ['E'], ['10 {DEF FN} a(x)=x*q', '20 {PRINT} {FN} a(1)', RUN], says(/^2 Variable not found, 20:1$/)),
  // No case for endless FN recursion. stock: it ends with "4 Out of memory", but by then the machine stack has grown
  // down into the system variables and RAMTOP is junk (what is there depends on ROM addresses).
];

const printCases = [
  make('at', ['AT'], ['N', 'B'], ['{PRINT} {AT} 5,3;"x";{AT} 0,0;"y";{AT} 10.5,30.4;"zw";{AT} 21,0;"v"'],
    ok(/^y\n(?:\n){4} {3}x(?:\n){6} {30}zw$/m)),
  // stock: the sign is ignored.
  make('at-negative', ['AT'], ['B'], ['{PRINT} {AT} -3,-4;"neg"'], ok(/^\n\n\n {4}neg$/m)),
  make('at-lower', ['AT'], ['B'], ['10 {PRINT} #0;{AT} 1,0;"low": {PAUSE} 0', { type: RUN }, ENTER, { frames: 60 }, { check: 'now' }],
    { screen: /^low$/m }),
  fails('at-row22', ['AT'], '{PRINT} {AT} 22,0;"x"', /^5 Out of screen, 0:1$/, ['E', 'B']),
  fails('at-col32', ['AT'], '{PRINT} {AT} 0,32;"x"', /^B Integer out of range, 0:1$/, ['E', 'B']),
  fails('at-row24', ['AT'], '{PRINT} {AT} 24,0;"x"', /^B Integer out of range, 0:1$/),
  fails('at-row256', ['AT'], '{PRINT} {AT} 256,0;"x"', /^B Integer out of range, 0:1$/),
  make('tab', ['TAB'], ['N', 'B'], ['{PRINT} "a";{TAB} 5;"b";{TAB} 2;"c";{TAB} 35;"d";{TAB} 255;"e";{TAB} 31.6;"q"'],
    ok(/^a {4}b\n {2}cd {27}e\nq$/m)),
  make('tab-65535', ['TAB'], ['B'], ['{PRINT} {TAB} 65535;"x"'], ok(/^ {31}x$/m)),
  fails('tab-minus', ['TAB'], '{PRINT} {TAB} -1;"x"', /^B Integer out of range, 0:1$/, ['E', 'B']),
  fails('tab-65536', ['TAB'], '{PRINT} {TAB} 65536;"x"', /^B Integer out of range, 0:1$/, ['E', 'B']),
  make('separators', ['TAB'], ['N'], ["{PRINT} 1,2,3'4;5;'';6;{TAB} 9,\"z\""],
    ok(/^1 {15}2\n3\n45\n\n6 {15}z$/m)),

  make('not', ['NOT'], ['N', 'B'], ['{PRINT} {NOT} 0;{NOT} 1;{NOT} -7;{NOT} .001;" ";{NOT} 1=2;" ";{NOT} 0+1'], ok(/^1000 1 0$/m)),
  make('and-or', ['AND', 'OR'], ['N', 'B'], [
    '{PRINT} 5 {AND} 3;" ";5 {AND} 0;" ";0 {OR} 3;" ";5 {OR} 3;" ";0 {OR} 0;" [";"abc" {AND} 1;"][";"abc" {AND} 0;"]";1 {OR} 0 {AND} 0',
  ], ok(/^5 0 1 1 0 \[abc\]\[\]1$/m)),
  make('compare-numbers', ['<=', '>=', '<>'], ['N', 'B'], [
    '{PRINT} 1<2;2<1;1>2;2>1;1=1;1=2;"/";1 {<=} 1;2 {<=} 1;1 {>=} 1;0 {>=} 1;1 {<>} 1;1 {<>} 2',
  ], ok(/^100110\/101001$/m)),
  make('compare-close', ['<=', '>=', '<>'], ['B'], [
    '{PRINT} "c";-1 {<=} 1;1e38 {>=} 1e37;1/3*3 {<>} 1;.1+.2 {<>} .3;1e-38 {<>} 0;65536 {>=} 65535.999;-65536 {<=} -65535',
  ], ok(/^c1100111$/m)),
  // stock: numbers are compared by subtracting them, so a comparison can overflow.
  fails('compare-overflow', ['>='], '{PRINT} 1e38 {>=} -1e38', /^6 Number too big, 0:1$/),
  make('compare-strings', ['<=', '>=', '<>'], ['N', 'B'], [
    '{PRINT} "a"<"b";"b"<"a";"a"="a";"a"<"aa";"aa"<"a";""<"a";"A"<"a";"/";"abc" {<=} "abc";"abd" {<=} "abc";"b" {>=} "abc";"" {>=} "a";"x" {<>} "x";"x" {<>} "X"',
  ], ok(/^1011011\/101001$/m)),

  make('bin', ['BIN'], ['N', 'B'], ['{PRINT} {BIN} 0;" ";{BIN} 10110;" ";{BIN} 1111111111111111;" ";{BIN} ;" ";{BIN} 1+1'],
    ok(/^0 22 65535 0 2$/m)),
  make('bin-listed', ['BIN', 'LIST'], ['N'], ['10 {LET} a={BIN} 101', '{LIST} : {PRINT} {VAL} "{BIN} 101"'], ok(/^ +10 LET +a=BIN +101\n5$/m)),
  refused('bin-17-digits', ['BIN'], '{PRINT} {BIN} 11111111111111111', /^PRINT +BIN +1{16}\?1/),
  refused('bin-digit2', ['BIN'], '{PRINT} {BIN} 2', /^PRINT +BIN +\?2/),

  make('then', ['THEN', 'IF'], ['N'], [
    '10 {LET} a=0', '20 {IF} 1 {THEN} {LET} a=a+1: {LET} a=a+10',
    '30 {IF} 0 {THEN} {LET} a=a+100: {LET} a=a+1000', '40 {IF} -.5 {THEN} {IF} a {THEN} {PRINT} "both ";', '50 {PRINT} a', RUN,
  ], ok(/^both 11$/m, /^0 OK, 50:1$/)),

  // A line may end at THEN.
  make('then-nothing', ['THEN', 'IF'], ['B'], ['{IF} 1 {THEN}', '10 {IF} 1 {THEN}', '20 {PRINT} "after then"', RUN],
    ok(/^after then$/m, /^0 OK, 20:1$/)),

  make('slice', ['TO'], ['N', 'B'], [
    '{LET} a$="abcdefgh": {PRINT} a$(3);" ";a$(2 {TO} 4);" ";a$( {TO} 3);" ";a$(6 {TO} );" ";a$( {TO} )',
    '{PRINT} "[";a$(5 {TO} 4);"][";a$(9 {TO} 8);"] ";a$(2 {TO} 7)(2 {TO} 3);" ";"xyz"(2);" ";a$();" [";a$(10 {TO} 2);"]"',
  ], ok(/^c bcd abc fgh abcdefgh\n\[\]\[\] cd y abcdefgh \[\]$/m)),
  make('slice-assign', ['TO', 'LET'], ['N', 'B'], [
    '{LET} a$="abcdefgh": {LET} a$(2 {TO} 4)="XY": {PRINT} "[";a$;"]": {LET} a$(5)="long": {PRINT} a$: {LET} a$(6 {TO} )="123456789": {PRINT} a$;"."',
  ], ok(/^\[aXY efgh\]\naXY lfgh\naXY l123\.$/m)),
  fails('slice-past-end', ['TO'], '{LET} a$="abc": {PRINT} a$(2 {TO} 4)', /^3 Subscript wrong, 0:2$/, ['E', 'B']),
  fails('slice-from-zero', ['TO'], '{LET} a$="abc": {PRINT} a$(0 {TO} 1)', /^3 Subscript wrong, 0:2$/, ['E', 'B']),
  fails('slice-negative', ['TO'], '{LET} a$="abc": {PRINT} a$(1 {TO} -1)', /^B Integer out of range, 0:2$/, ['E', 'B']),
  fails('slice-65536', ['TO'], '{LET} a$="abc": {PRINT} a$(1 {TO} 65536)', /^B Integer out of range, 0:2$/),
  fails('index-past-end', [], '{LET} a$="abc": {PRINT} a$(4)', /^3 Subscript wrong, 0:2$/, ['E', 'B']),
  fails('index-zero', [], '{LET} a$="abc": {PRINT} a$(0)', /^3 Subscript wrong, 0:2$/),
  fails('index-two', [], '{LET} a$="abc": {PRINT} a$(1,2)', /^C Nonsense in BASIC, 0:2$/),

  make('step', ['STEP', 'FOR', 'TO', 'NEXT'], ['N', 'B'], [
    '10 {FOR} i=1 {TO} 10 {STEP} 3: {PRINT} i;" ";: {NEXT} i: {PRINT} "/";i',
    '20 {FOR} j=0 {TO} 1 {STEP} .25: {PRINT} j;",";: {NEXT} j: {PRINT}',
    '30 {FOR} k=3 {TO} 1 {STEP} -1: {PRINT} k;: {NEXT} k: {PRINT} "/";k', RUN,
    // stock: the typed .25 is not exactly a quarter, so the second loop stops after .75.
  ], ok(/^1 4 7 10 \/13\n0,0\.25,0\.5,0\.75,\n321\/0$/m, /^0 OK, 30:4$/)),
  make('step-overflow', ['STEP', 'FOR', 'TO', 'NEXT'], ['E', 'B'], [
    '10 {FOR} i=1e38 {TO} 1.7e38 {STEP} 1e38: {NEXT} i', RUN,
  ], says(/^6 Number too big, 10:2$/)),

  make('line', ['LINE', 'INPUT', 'LEN'], ['N'], [
    '10 {INPUT} {LINE} a$: {PRINT} "<";a$;">";{LEN} a$', RUN, 'he said "hi" a+1',
  ], ok(/^<he said "hi" a\+1>16$/m, /^0 OK, 10:2$/)),
  make('line-prompt', ['LINE', 'INPUT'], ['N'], ['10 {INPUT} "name? ";{LINE} a$: {PRINT} a$+"!"', RUN, 'bob'],
    ok(/^bob!$/m, /^0 OK, 10:2$/)),
  make('line-empty', ['LINE', 'INPUT'], ['B'], ['10 {INPUT} {LINE} a$: {PRINT} "<";a$;">"', RUN, ''],
    ok(/^<>$/m, /^0 OK, 10:2$/)),
  // Cursor down (CAPS SHIFT 6) is the way out of INPUT LINE.
  make('line-stop', ['LINE', 'INPUT'], ['E'], ['10 {INPUT} {LINE} a$: {PRINT} a$', RUN, { keys: [['CS', '6']] }, { check: true }],
    says(/^H STOP in INPUT, 10:1$/)),

  // ---- operator priority ------------------------------------------------------------------------------
  make('priority-sums', [], ['N'], ['{PRINT} 1+2*3;" ";(1+2)*3;" ";2^3^2;" ";-2^2;" ";2*3^2;" ";10-4-3;" ";100/10/5;" ";- -3'],
    ok(/^7 9 64 -4 18 3 2 3$/m)),
  make('priority-logic', ['NOT', 'AND', 'OR', 'ABS', 'SQR'], ['N', 'B'], [
    '{PRINT} 1+1=2;" ";{NOT} 1=1 {AND} 0;" ";1 {OR} 1=2;" ";3>2>1;" ";{ABS} -2^2;" ";{SQR} 16+9;" ";-{SQR} 4',
  ], ok(/^1 0 1 0 4 13 -2$/m)),
  make('priority-functions', ['INT', 'SIN', 'AND', 'OR'], ['B'], [
    '{PRINT} 2=2 {AND} 3<4 {OR} 1=0;" ";{INT} 7/2;" ";-{INT} 2.5;" ";{INT} -2.5;" ";{SIN} 0+1',
  ], ok(/^1 3\.5 -2 -3 1$/m)),

  make('power', [], ['N', 'B'], ['{PRINT} 0^0;" ";0^1;" ";2^-2;" ";0^.5;" ";2^.5;" ";2^126;" ";2^-129'],
    ok(/^1 0 0\.25 0 1\.4142136 8\.5070592E\+\n37 0$/m)),
  fails('power-negative-base', [], '{PRINT} (-8)^2', /^A Invalid argument, 0:1$/),
  fails('power-zero-negative', [], '{PRINT} 0^-1', /^6 Number too big, 0:1$/, ['E', 'B']),
  fails('power-overflow', [], '{PRINT} 2^127', /^6 Number too big, 0:1$/, ['E', 'B']),

  // ---- number printing and the limits of floating point ------------------------------------------------
  make('numbers-plain', [], ['N', 'B'], ['{PRINT} 0\'1/3\'-1/3\'100000000\'123456789\'1234567890\'.00001\'.000001\'1/7*7\'12.5'],
    ok(/^0\n0\.33333333\n-0\.33333333\n1E\+8\n1\.2345679E\+8\n1\.2345679E\+9\n\.00001\n1E-6\n1\n12\.5$/m)),
  make('numbers-exponent', [], ['B'], [
    '{PRINT} 1e7\'1e8\'1e13\'1.5e-5\'1e-4\'-.000012345\'99999999\'999999999\'4294967295\'4294967296\'1E+3\'1E-2\'5.',
  ], ok(/^10000000\n1E\+8\n1E\+13\n\.000015\n\.0001\n-\.000012345\n99999999\n1E\+9\n4\.2949673E\+9\n4\.2949673E\+9\n1000\n\.01\n5$/m)),
  make('numbers-rounding', [], ['B'], ['{PRINT} 3.14159265358979\'.1\'.0001234567891\'123456.789\'1.00000001\'33333333.3\'.1+.2\'.1+.2=.3\'1/3*3=1'],
    ok(/^3\.1415927\n0\.1\n\.00012345679\n123456\.79\n1\n33333333\n0\.3\n1\n1$/m)),
  make('numbers-16-bit', [], ['B'], ['{PRINT} 65535\'65536\'-65535\'-65536\'65535+1\'65536*65536\'256*256-1'],
    ok(/^65535\n65536\n-65535\n-65536\n65536\n4\.2949673E\+9\n65535$/m)),
  // stock: a typed decimal fraction need not equal the same fraction worked out.
  make('numbers-decimal-literal', [], ['B'], ['{PRINT} "d ";.25=1/4;.5=1/2;.75+.25=1;" ";.75+.25-1'],
    ok(/^d 010 4\.6566129E-10$/m)),
  // stock: a sum that lands on -65536 prints as -1E-38.
  make('numbers-minus-65536', [], ['B'], ['{PRINT} "m ";-65535-1'], ok(/^m -1E-38$/m)),
  make('numbers-limits', [], ['B'], ['{PRINT} 1.7e38\'-1.7e38\'2.9e-39\'1e-38*1e-38\'1e-38/1000\'1e-39'],
    ok(/^1\.7E\+38\n-1\.7E\+38\n2\.9387359E-39\n0\n0\n0$/m)),
  fails('overflow-times', [], '{PRINT} 1.7e38*2', /^6 Number too big, 0:1$/, ['E', 'B']),
  fails('overflow-plus', [], '{PRINT} 1.7e38+1.7e38', /^6 Number too big, 0:1$/),
  fails('overflow-minus', [], '{PRINT} -1.7e38-1.7e38', /^6 Number too big, 0:1$/),
  fails('divide-zero-by-zero', [], '{PRINT} 0/0', /^6 Number too big, 0:1$/),
  fails('divide-by-underflow', [], '{PRINT} 1/1e-39', /^6 Number too big, 0:1$/),
  refused('number-1e39', [], '{PRINT} 1e39', /^PRINT +1e39\?/),
  refused('number-lone-point', [], '{PRINT} .', /^PRINT +\.\?/),

  make('strings', ['LEN', 'CODE', 'TO'], ['N'], [
    '{LET} a$="ab": {LET} a$=a$+a$+"": {PRINT} a$;" ";{LEN} (a$+a$);" ";"say ""hi""";" ";{CODE} a$(2 {TO} )',
  ], ok(/^abab 8 say "hi" 98$/m)),
  make('strings-fill-memory', [], ['E', 'B'], [
    '{CLEAR} 29000', '10 {LET} a$="0123456789"', '20 {PRINT} {LEN} a$;" ";: {LET} a$=a$+a$: {GO TO} 20', RUN,
  ], { report: /^4 Out of memory, 20:2$/, screen: /^10 20 40 80 160 320 640$/m }),
  fails('no-number-variable', [], '{PRINT} zz', /^2 Variable not found, 0:1$/),
  fails('no-string-variable', [], '{PRINT} z$', /^2 Variable not found, 0:1$/),
];

// ---- syntax: what the ROM takes, as stored program lines, and what it refuses --------------------------
const syntaxCases = [
  make('syntax-functions', [
    'SIN', 'COS', 'TAN', 'ASN', 'ACS', 'ATN', 'LN', 'EXP', 'INT', 'SQR', 'SGN', 'ABS', 'PEEK', 'IN', 'USR', 'VAL', 'LEN',
    'VAL$', 'STR$', 'CODE', 'CHR$',
  ], ['S'], [
    '10 {PRINT} {SIN} x+{COS} (y)*{TAN} -z^{ASN} {ACS} {ATN} {LN} {EXP} {INT} {SQR} {SGN} {ABS} {PEEK} {IN} {USR} 1',
    '20 {PRINT} {VAL} a$+{LEN} {VAL$} {STR$} 1+{CODE} {CHR$} 2;{USR} a$',
  ], { screen: /10 PRINT +SIN +x\+COS +\(y\)\*TAN[\s\S]*20> ?PRINT +VAL +a\$\+LEN +VAL\$/ }),
  make('syntax-functions-2', ['RND', 'PI', 'FREE', 'STICK', 'POINT', 'ATTR', 'SCREEN$', 'INKEY$', 'FN'], ['S'], [
    '30 {PRINT} {RND}+{PI}+{FREE}+{STICK} (a,b)+{POINT} (a,b)+{ATTR} (1,2)',
    '40 {PRINT} {SCREEN$} (1,2);{INKEY$};{INKEY$} #0;{INKEY$} ();{FN} a(1,"x");{FN} b$()',
  ], { screen: /30 PRINT +RND\+PI\+ FREE \+ STICK\n[\s\S]*40> PRINT +SCREEN\$ +\(1,2\);INKE\nY\$;INKEY\$ #0;INKEY\$ \(\);FN +a\(1,"\nx"\);FN +b\$\(\)/ }),
  make('syntax-items', ['AT', 'TAB', 'NOT', 'AND', 'OR', '<=', '>=', '<>', 'BIN'], ['S'], [
    '10 {PRINT} {AT} a,b;{TAB} c,{NOT} d {AND} e {OR} f {<=} g {>=} h {<>} {BIN} 1',
    '20 {PRINT} a$ {AND} (b$ {<>} c$);d$ {<=} e$;f$ {>=} g$',
  ], { screen: /10 PRINT +AT +a,b;TAB +c,NOT[\s\S]*20> PRINT +a\$ AND +\(b\$ <> c\$\)/ }),
  make('syntax-parts', ['LINE', 'THEN', 'TO', 'STEP', 'INPUT', 'IF', 'FOR'], ['S'], [
    '10 {INPUT} {LINE} a$;"p",{LINE} b$(2 {TO} )',
    '20 {IF} a {THEN}',
    '30 {FOR} i=a {TO} b {STEP} -c',
  ], { screen: /10 INPUT +LINE +a\$;"p", LINE\nb\$\(2 TO +\)\n +20 IF +a THEN\n +30> FOR +i=a TO +b STEP +-c/ }),

  refused('refuse-rnd', ['RND'], '{PRINT} {RND} (1)', /^PRINT +RND +\?\(1\)/),
  refused('refuse-pi', ['PI'], '{PRINT} {PI} 2', /^PRINT +PI +\?2/),
  refused('refuse-inkey', ['INKEY$'], '{PRINT} {INKEY$} #"a"', /^PRINT +INKEY\$ *#"a"\?/),
  refused('refuse-fn', ['FN'], '{PRINT} {FN} 1(2)', /^PRINT +FN +\?1\(2\)/),
  refused('refuse-point', ['POINT'], '{PRINT} {POINT} 1,2', /^PRINT +POINT +\?1,2/),
  refused('refuse-screen', ['SCREEN$'], '{PRINT} {SCREEN$} (1)', /^PRINT +SCREEN\$ +\(1\?\)/),
  refused('refuse-attr', ['ATTR'], '{PRINT} {ATTR} (1,2,3)', /^PRINT +ATTR +\(1,2\?,3\)/),
  refused('refuse-val-str', ['VAL$'], '{PRINT} {VAL$} 5', /^PRINT +VAL\$ +5\?/),
  refused('refuse-code', ['CODE'], '{PRINT} {CODE} 5', /^PRINT +CODE +5\?/),
  refused('refuse-val', ['VAL'], '{PRINT} {VAL} 5', /^PRINT +VAL +5\?/),
  refused('refuse-len', ['LEN'], '{PRINT} {LEN} 5', /^PRINT +LEN +5\?/),
  // LEN takes only "ab", so a string is added to a number.
  refused('refuse-len-priority', ['LEN'], '{PRINT} {LEN} "ab"+"c"', /^PRINT +LEN +"ab"\+"c"\?/),
  refused('refuse-sin', ['SIN'], '{PRINT} {SIN} "a"', /^PRINT +SIN +"a"\?/),
  refused('refuse-cos', ['COS'], '{PRINT} {COS} ,', /^PRINT +COS +\?,/),
  refused('refuse-tan', ['TAN'], '{PRINT} {TAN} )', /^PRINT +TAN +\?\)/),
  refused('refuse-asn', ['ASN'], '{PRINT} {ASN} a$', /^PRINT +ASN +a\$\?/),
  refused('refuse-acs', ['ACS'], '{PRINT} {ACS}', /^PRINT +ACS +\?/),
  refused('refuse-atn', ['ATN'], '{PRINT} {ATN} ""', /^PRINT +ATN +""\?/),
  refused('refuse-ln', ['LN'], '{PRINT} {LN} a$', /^PRINT +LN +a\$\?/),
  refused('refuse-exp', ['EXP'], '{PRINT} {EXP} "1"', /^PRINT +EXP +"1"\?/),
  refused('refuse-int', ['INT'], '{PRINT} {INT} "1"', /^PRINT +INT +"1"\?/),
  refused('refuse-sqr', ['SQR'], '{PRINT} {SQR} "4"', /^PRINT +SQR +"4"\?/),
  refused('refuse-sgn', ['SGN'], '{PRINT} {SGN} "4"', /^PRINT +SGN +"4"\?/),
  refused('refuse-abs', ['ABS'], '{PRINT} {ABS} "4"', /^PRINT +ABS +"4"\?/),
  refused('refuse-peek', ['PEEK'], '{PRINT} {PEEK} a$', /^PRINT +PEEK +a\$\?/),
  refused('refuse-in', ['IN'], '{PRINT} {IN} "a"', /^PRINT +IN +"a"\?/),
  refused('refuse-usr', ['USR'], '{PRINT} {USR} +', /^PRINT +USR +\+\?/),
  refused('refuse-str', ['STR$'], '{PRINT} {STR$} "a"', /^PRINT +STR\$ +"a"\?/),
  // STR$ takes only -1, so a string is divided.
  refused('refuse-str-priority', ['STR$'], '{PRINT} {STR$} -1/3', /^PRINT +STR\$ +-1\?\/3/),
  refused('refuse-chr', ['CHR$'], '{PRINT} {CHR$} "a"', /^PRINT +CHR\$ +"a"\?/),
  refused('refuse-stick', ['STICK'], '{PRINT} {STICK} (1)', /^PRINT +STICK +\(1\?\)/),
  refused('refuse-free', ['FREE'], '{PRINT} {FREE} ()', /^PRINT +FREE +\?\(\)/),

  refused('refuse-at', ['AT'], '{PRINT} {AT} 1;"x"', /^PRINT +AT +1\?;"x"/),
  refused('refuse-tab', ['TAB'], '{PRINT} {TAB} ;"x"', /^PRINT +TAB +\?;"x"/),
  refused('refuse-not', ['NOT'], '{PRINT} {NOT} "a"', /^PRINT +NOT +"a"\?/),
  refused('refuse-or', ['OR'], '{PRINT} 1 {OR} "a"', /^PRINT +1 OR +"a"\?/),
  refused('refuse-and', ['AND'], '{PRINT} 1 {AND} "a"', /^PRINT +1 AND +"a"\?/),
  refused('refuse-le', ['<='], '{PRINT} 1 {<=} "a"', /^PRINT +1 ?<= ?"a"\?/),
  refused('refuse-ge', ['>='], '{PRINT} "a" {>=} 1', /^PRINT +"a" ?>= ?1\?/),
  refused('refuse-ne', ['<>'], '{PRINT} 1 {<>} ', /^PRINT +1 ?<> ?\?/),
  refused('refuse-line', ['LINE'], '{INPUT} {LINE} a', /^INPUT +LINE +a\?/),
  refused('refuse-then', ['THEN'], '{IF} 1 {PRINT} {THEN} 2', /^IF +1 ?\? ?PRINT/),
  refused('refuse-to', ['TO'], '{PRINT} 1 {TO} 2', /^PRINT +1 ?\? ?TO +2/),
  refused('refuse-step', ['STEP'], '{FOR} a=1 {STEP} 2', /^FOR +a=1 ?\? ?STEP +2/),
  refused('refuse-string-minus', [], '{PRINT} "a"-"b"', /^PRINT +"a"\?-"b"/),
  refused('refuse-string-plus-number', [], '{PRINT} "a"+1', /^PRINT +"a"\+1\?/),
  refused('refuse-open-bracket', [], '{PRINT} (1', /^PRINT +\(1\?/),
  refused('refuse-open-quote', [], '{PRINT} "abc', /^PRINT +"abc\?/),
  refused('refuse-no-keyword', [], 'a=1', /^a\?=1/),
];

export default [...valueCases, ...printCases, ...syntaxCases];
