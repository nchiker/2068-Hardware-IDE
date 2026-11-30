// Screen group: colour words, BORDER, PLOT DRAW CIRCLE, CLS, PRINT, INPUT, LIST, scrolling and "scroll?",
// automatic listing, UDGs, block graphics, PAUSE, and the other display modes (reachable only through OUT 255).
// Pixels and attributes are compared byte for byte by the harness; the witnesses read them back with POINT,
// ATTR, SCREEN$ and PEEK so that a mistyped case cannot pass. Error cases print the value they then use.
"use strict";

const RUN = '{RUN}';
const OK = (line, statement) => new RegExp(`^0 OK, ${line}:${statement}$`);
const lines = (...rows) => new RegExp(`^${rows.join('\\n')}$`, 'm');
const literal = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const toStep = (s) => (typeof s === 'string' ? { enter: s } : s);
const make = (name, covers, kinds, steps, report, screen) => ({
  id: `screen-${name}`, covers, kinds, steps: steps.map(toStep),
  witness: { ...(report && { report }), ...(screen && { screen }) },
});
// An error case: `before` prints a tag and the value of v, then `statement` must stop with `report`.
const error = (name, word, value, statement, report, extraKinds = []) => make(
  name, [word], ['E', ...extraKinds],
  [`{LET} v=${value}: {PRINT} "${name} ";v: ${statement}`],
  new RegExp(`^${literal(report)}, 0:3$`), new RegExp(`^${literal(`${name} ${value}`)}$`, 'm'),
);
// A line the editor must refuse: `shown` is the lower screen with the flashing "?" in its place.
const reject = (name, word, text, shown) => make(`reject-${name}`, [word], ['S'], [text], shown);

const numbered = (count) => Array.from({ length: count }, (_, i) => `${(i + 1) * 10} {REM} line ${i + 1}`);
const counter = (last) => `10 {FOR} i=1 {TO} ${last}: {PRINT} "row ";i: {NEXT} i`;
const rows = (from, to) => lines(...Array.from({ length: to - from + 1 }, (_, i) => `row ${from + i}`));

const COLOUR = 'K Invalid color', RANGE = 'B Integer out of range', TOO_BIG = '6 Number too big';
const MISSING = '2 Variable not found';

// ---- colour words --------------------------------------------------------------------------------------
const colours = [
  make('ink-paper', ['INK', 'PAPER', 'PRINT'], ['N', 'C'],
    ['{INK} 2: {PAPER} 5: {PRINT} "A": {PRINT} {ATTR} (0,0);" ";{PEEK} 23693'], OK(0, 4), lines('A', '42 42')),
  make('flash-bright', ['FLASH', 'BRIGHT'], ['N', 'C'],
    ['{FLASH} 1: {BRIGHT} 1: {PRINT} "A": {PRINT} {ATTR} (0,0)'], OK(0, 4), lines('A', '248')),
  make('colour-items-temporary', ['PRINT', 'INK', 'PAPER', 'FLASH', 'BRIGHT'], ['N', 'S', 'C'],
    ['{PRINT} {INK} 1;{PAPER} 6;{FLASH} 1;{BRIGHT} 1;"T";{INK} 3;"U"',
      '{PRINT} "P": {PRINT} {ATTR} (0,0);" ";{ATTR} (0,1);" ";{PEEK} 23693'],
    OK(0, 2), lines('TU', 'P', '241 243 56')),
  make('colour-items-attrs', ['PRINT', 'INK', 'PAPER', 'FLASH', 'BRIGHT'], ['N', 'C'],
    ['{PRINT} {INK} 1;{PAPER} 6;{FLASH} 1;{BRIGHT} 1;"T";{INK} 3;"U": {PRINT} {ATTR} (0,0);" ";{ATTR} (0,1)'],
    OK(0, 2), lines('TU', '241 243')),
  make('colour-8-keeps', ['INK', 'PAPER'], ['B', 'C'],
    ['{PRINT} {AT} 0,0;{INK} 2;{PAPER} 5;"a";{AT} 0,0;{INK} 8;{PAPER} 8;"b": {PRINT} {ATTR} (0,0)'], OK(0, 2), lines('b', '42')),
  make('colour-9-contrast', ['INK', 'PAPER'], ['B', 'C'],
    ['{PRINT} {INK} 6;{PAPER} 9;"a";{PAPER} 1;{INK} 9;"b": {PRINT} {ATTR} (0,0);" ";{ATTR} (0,1)'], OK(0, 2), lines('ab', '6 15')),
  make('flash-bright-8', ['FLASH', 'BRIGHT'], ['B', 'C'],
    ['{FLASH} 8: {BRIGHT} 8: {PRINT} {PEEK} 23693;" ";{PEEK} 23694'], OK(0, 3), lines('56 192')),
  make('ink-rounds', ['INK'], ['B'], ['{INK} 2.5: {PRINT} {PEEK} 23693'], OK(0, 2), lines('59')),
  make('colours-all-permanent', ['INK', 'PAPER', 'FLASH', 'BRIGHT', 'INVERSE', 'OVER'], ['N', 'C'],
    ['{INK} 1: {PAPER} 6: {FLASH} 1: {BRIGHT} 1: {INVERSE} 1: {OVER} 1: {PRINT} {PEEK} 23693;" ";{PEEK} 23694;" ";{PEEK} 23697'],
    OK(0, 7), lines('241 0 15')),
  make('inverse', ['INVERSE', 'PRINT'], ['N', 'C'],
    ['{PRINT} {INVERSE} 1;"A": {PRINT} {PEEK} 16384;" ";{PEEK} 16640;" ";{SCREEN$} (0,0)'], OK(0, 2), lines('A', '255 195 A')),
  make('inverse-0', ['INVERSE'], ['B'],
    ['{INVERSE} 1: {INVERSE} 0: {PRINT} "A": {PRINT} {PEEK} 16384;" ";{PEEK} 16640'], OK(0, 4), lines('A', '0 60')),
  make('over-erases', ['OVER', 'PRINT'], ['N', 'C'],
    ['{PRINT} {AT} 0,0;"A";{AT} 0,0;{OVER} 1;"A": {PRINT} {PEEK} 16640;" ";{SCREEN$} (0,0)=" "'], OK(0, 2), /^0 1$/m),
  make('over-underline', ['OVER'], ['N', 'C'],
    ['{OVER} 1: {PRINT} {AT} 0,0;"o";{AT} 0,0;"_": {OVER} 0: {PRINT} {PEEK} (16384+7*256);" ";{PEEK} (16384+2*256)'], OK(0, 4), /\n255 56$/m),
  error('ink-10', 'INK', 10, '{INK} v', COLOUR, ['B']),
  error('ink-256', 'INK', 256, '{INK} v', RANGE),
  error('ink-minus', 'INK', -1, '{INK} v', RANGE),
  error('paper-10', 'PAPER', 10, '{PAPER} v', COLOUR, ['B']),
  error('paper-256', 'PAPER', 256, '{PAPER} v', RANGE),
  error('flash-2', 'FLASH', 2, '{FLASH} v', COLOUR, ['B']),
  error('flash-minus', 'FLASH', -1, '{FLASH} v', RANGE),
  error('bright-2', 'BRIGHT', 2, '{BRIGHT} v', COLOUR, ['B']),
  error('bright-9', 'BRIGHT', 9, '{BRIGHT} v', COLOUR),
  error('bright-256', 'BRIGHT', 256, '{BRIGHT} v', RANGE),
  error('inverse-2', 'INVERSE', 2, '{INVERSE} v', COLOUR, ['B']),
  error('inverse-256', 'INVERSE', 256, '{INVERSE} v', RANGE),
  error('over-2', 'OVER', 2, '{OVER} v', COLOUR, ['B']),
  error('over-minus', 'OVER', -1, '{OVER} v', RANGE),
  error('print-ink-10', 'INK', 10, '{PRINT} {INK} v;"x"', COLOUR),
  make('ink-no-variable', ['INK'], ['E'], ['{PRINT} "a": {INK} q'], /^2 Variable not found, 0:2$/, lines('a')),
  reject('ink-empty', 'INK', '{INK} ', /^INK +\?/),
  reject('paper-string', 'PAPER', '{PAPER} "a"', /^PAPER +"a"\?/),
  reject('flash-empty', 'FLASH', '{FLASH} ', /^FLASH +\?/),
  reject('bright-semicolon', 'BRIGHT', '{BRIGHT} 1;2', /^BRIGHT +1\?;2/),
  reject('inverse-empty', 'INVERSE', '{INVERSE} ', /^INVERSE +\?/),
  reject('over-two', 'OVER', '{OVER} 1,0', /^OVER +1\?,0/),
];

// ---- BORDER --------------------------------------------------------------------------------------------
const border = [
  make('border-each', ['BORDER'], ['N', 'C'],
    ['10 {FOR} b=0 {TO} 7: {BORDER} b: {PRINT} {PEEK} 23624;" ";{ATTR} (23,0): {NEXT} b', RUN],
    // The lower screen is not repainted while the program runs, so ATTR (23,0) stays 56.
    OK(10, 4), lines('7 56', '15 56', '23 56', '31 56', '32 56', '40 56', '48 56', '56 56')),
  make('border-rounds', ['BORDER'], ['B', 'S', 'C'], ['{BORDER} 5.5: {PRINT} {PEEK} 23624'], OK(0, 2), lines('48')),
  make('border-stays', ['BORDER', 'CLS'], ['N', 'C'],
    ['{BORDER} 2: {PAPER} 5: {CLS} : {PRINT} {ATTR} (0,0);" ";{ATTR} (23,0)'], OK(0, 4), lines('40 23')),
  error('border-8', 'BORDER', 8, '{BORDER} v', COLOUR, ['B']),
  error('border-minus', 'BORDER', -1, '{BORDER} v', RANGE),
  error('border-256', 'BORDER', 256, '{BORDER} v', RANGE),
  make('border-no-variable', ['BORDER'], ['E'], ['{PRINT} "a": {BORDER} q'], /^2 Variable not found, 0:2$/, lines('a')),
  reject('border-empty', 'BORDER', '{BORDER} ', /^BORDER +\?/),
  reject('border-two', 'BORDER', '{BORDER} 1,2', /^BORDER +1\?,2/),
];

// ---- PLOT, DRAW, CIRCLE (and POINT as the check) -------------------------------------------------------
const COORDS = '{PEEK} 23677;" ";{PEEK} 23678';
const graphics = [
  make('plot-corners', ['PLOT'], ['N', 'B', 'C'],
    [`{PLOT} 0,0: {PLOT} 255,175: {PRINT} {POINT} (0,0);{POINT} (255,175);{POINT} (1,0);" ";${COORDS}`], OK(0, 3), /^110 255 175/m),
  make('plot-negative-is-absolute', ['PLOT'], ['B', 'C'],
    [`{PLOT} -5,-3: {PRINT} {POINT} (5,3);" ";${COORDS}`], OK(0, 2), /^1 5 3$/m),
  make('plot-rounds', ['PLOT'], ['B', 'C'], [`{PLOT} 10.5,20.4: {PRINT} {POINT} (11,20);" ";${COORDS}`], OK(0, 2), /^1 11 20$/m),
  make('plot-over-inverse', ['PLOT', 'OVER', 'INVERSE'], ['N', 'C'],
    ['{PLOT} 10,10: {PRINT} {POINT} (10,10): {PLOT} {OVER} 1;10,10: {PRINT} {POINT} (10,10): {PLOT} {OVER} 1;10,10: {PRINT} {POINT} (10,10): {PLOT} {INVERSE} 1;10,10: {PRINT} {POINT} (10,10): {PLOT} {INVERSE} 1;{OVER} 1;10,10: {PRINT} {POINT} (10,10)'],
    OK(0, 10), lines('1', '0', '1', '0', '0')),
  make('plot-colour', ['PLOT', 'INK', 'PAPER', 'BRIGHT'], ['N', 'C'],
    ['{PLOT} {INK} 3;{PAPER} 5;{BRIGHT} 1;100,100: {PRINT} {ATTR} (9,12);" ";{ATTR} (9,13)'], OK(0, 2), /^107 56$/m),
  make('plot-comma-after-colour', ['PLOT', 'INK'], ['S', 'C'],
    ['{PLOT} {INK} 2,9,9: {PRINT} {POINT} (9,9);" ";{ATTR} (20,1)'], OK(0, 2), /^1 58$/m),
  error('plot-x', 'PLOT', 256, '{PLOT} v,0', RANGE, ['B']),
  error('plot-y', 'PLOT', 176, '{PLOT} 0,v', RANGE, ['B']),
  make('plot-too-big', ['PLOT'], ['E'], ['{PRINT} "big": {PLOT} 1e38*10,0'], new RegExp(`^${TOO_BIG}, 0:2$`), lines('big')),
  make('plot-no-variable', ['PLOT'], ['E'], ['{PRINT} "a": {PLOT} q,0'], new RegExp(`^${MISSING}, 0:2$`), lines('a')),
  reject('plot-one', 'PLOT', '{PLOT} 1', /^PLOT +1\?/),
  reject('plot-semicolon', 'PLOT', '{PLOT} 1;2', /^PLOT +1\?;2/),

  make('draw-line', ['DRAW', 'PLOT'], ['N', 'S', 'C'],
    [`{PLOT} 0,0: {DRAW} 100,50: {PRINT} {POINT} (100,50);{POINT} (50,25);{POINT} (50,40);" ";${COORDS}`], OK(0, 3), /^110 100 50/m),
  make('draw-negative', ['DRAW'], ['N', 'C'],
    [`{PLOT} 200,150: {DRAW} -100,-100: {PRINT} {POINT} (150,100);{POINT} (100,50);" ";${COORDS}`], OK(0, 3), /^11 100 50$/m),
  make('draw-edges', ['DRAW'], ['B', 'C'],
    [`{PLOT} 0,0: {DRAW} 255,175: {DRAW} -255,0: {DRAW} 0,-175: {PRINT} {AT} 10,0;{POINT} (0,175);{POINT} (0,0);{POINT} (128,175);" ";${COORDS}`],
    OK(0, 5), /111 0 0/),
  make('draw-over-erases', ['DRAW', 'OVER', 'PLOT'], ['N', 'C'],
    ['{PLOT} {OVER} 1;0,0: {DRAW} {OVER} 1;50,0: {DRAW} {OVER} 1;-50,0: {PRINT} {POINT} (0,0);{POINT} (25,0);{POINT} (50,0)'], OK(0, 4), lines('001')),
  make('draw-colour', ['DRAW', 'INK'], ['S', 'C'],
    ['{DRAW} {INK} 2;10,10: {PRINT} {ATTR} (21,0);" ";{POINT} (10,10)'], OK(0, 2), /^58 1$/m),
  make('draw-arc', ['DRAW', 'PI'], ['N', 'C'],
    [`{PLOT} 50,80: {DRAW} 100,0,{PI}: {PRINT} {POINT} (100,30);{POINT} (100,130);{POINT} (100,80);" ";${COORDS}`], OK(0, 3), /^100 150 80$/m),
  make('draw-arc-clockwise', ['DRAW', 'PI'], ['N', 'C'],
    [`{PLOT} 50,80: {DRAW} 100,0,-{PI}: {PRINT} {POINT} (100,30);{POINT} (100,130);{POINT} (100,80);" ";${COORDS}`], OK(0, 3), /^010 150 80$/m),
  make('draw-arc-many-turns', ['DRAW'], ['B', 'C'], [`{PLOT} 128,88: {DRAW} 10,10,1000: {PRINT} ${COORDS}`], OK(0, 3), lines('138 98')),
  make('draw-arc-zero', ['DRAW'], ['B', 'C'],
    [`{PLOT} 10,10: {DRAW} 40,40,0: {PRINT} {POINT} (30,30);" ";${COORDS}`], OK(0, 3), /^1 50 50$/m),
  make('draw-arc-out', ['DRAW', 'PI'], ['E', 'C'],
    ['{PRINT} "arc out": {PLOT} 128,88: {DRAW} 100,100,1.9*{PI}'], new RegExp(`^${RANGE}, 0:3$`), lines('arc out')),
  error('draw-right', 'DRAW', 300, '{DRAW} v,0', RANGE, ['B']),
  error('draw-left', 'DRAW', -1, '{DRAW} v,0', RANGE, ['B']),
  // The line is drawn as far as the edge, over the tag.
  make('draw-up', ['DRAW'], ['E', 'B', 'C'], ['{LET} v=176: {PRINT} {AT} 0,1;"draw-up ";v: {DRAW} 0,v'],
    new RegExp(`^${RANGE}, 0:3$`), /raw-up 176$/m),
  make('draw-too-big', ['DRAW'], ['E'], ['{PRINT} "big": {DRAW} 0,1e38*10'], new RegExp(`^${TOO_BIG}, 0:2$`), lines('big')),
  reject('draw-one', 'DRAW', '{DRAW} 1', /^DRAW +1\?/),
  reject('draw-four', 'DRAW', '{DRAW} 1,2,3,4', /^DRAW +1,2,3\?,4/),

  make('circle', ['CIRCLE'], ['N', 'S', 'C'],
    [`{CIRCLE} 100,80,30: {PRINT} {POINT} (130,80);{POINT} (70,80);{POINT} (100,110);{POINT} (100,50);{POINT} (100,80);" ";${COORDS}`],
    OK(0, 2), /^10110 130 75$/m),
  make('circle-negative-radius', ['CIRCLE'], ['B', 'C'],
    ['{CIRCLE} 128,88,-20: {PRINT} {POINT} (148,88);{POINT} (128,88)'], OK(0, 2), lines('10')),
  make('circle-tiny', ['CIRCLE'], ['B', 'C'],
    ['{CIRCLE} 100,80,0: {CIRCLE} 150,80,.4: {PRINT} {POINT} (100,80);{POINT} (150,80);{POINT} (101,80)'], OK(0, 3), lines('110')),
  make('circle-sizes', ['CIRCLE'], ['N', 'C'],
    ['10 {FOR} r=1 {TO} 87 {STEP} 7: {CIRCLE} 128,88,r: {NEXT} r: {PRINT} {AT} 0,0;{POINT} (213,88);" ";r', RUN], OK(10, 4), /^1 92 /m),
  make('circle-colour', ['CIRCLE', 'INK'], ['N', 'S', 'C'],
    ['{CIRCLE} {INK} 2;100,80,10: {PRINT} {ATTR} (11,13);" ";{ATTR} (0,31)'], OK(0, 2), /^58 56$/m),
  make('circle-over-twice', ['CIRCLE', 'OVER'], ['N', 'C'],
    ['{CIRCLE} {OVER} 1;100,80,20: {PRINT} {PEEK} 23677;: {CIRCLE} {OVER} 1;100,80,20: {PRINT} {AT} 1,0;"gone ";{POINT} (80,80)'], OK(0, 4), /^120\ngone 0$/m),
  make('circle-off-edge', ['CIRCLE'], ['E', 'B', 'C'],
    ['{PRINT} "edge": {CIRCLE} 10,10,20'], new RegExp(`^${RANGE}, 0:2$`), /^edge$/m),
  error('circle-centre', 'CIRCLE', 300, '{CIRCLE} v,88,1', RANGE),
  error('circle-radius', 'CIRCLE', 100000, '{CIRCLE} 128,88,v', RANGE),
  make('circle-too-big', ['CIRCLE'], ['E'], ['{PRINT} "big": {CIRCLE} 128,88,1e38*10'], new RegExp(`^${TOO_BIG}, 0:2$`), lines('big')),
  reject('circle-two', 'CIRCLE', '{CIRCLE} 1,2', /^CIRCLE +1,2\?/),
  reject('circle-semicolons', 'CIRCLE', '{CIRCLE} 1;2;3', /^CIRCLE +1\?;2;3/),

  make('point-negative-is-absolute', ['POINT', 'PLOT'], ['B'],
    ['{PLOT} 1,0: {PRINT} {POINT} (-1,0);{POINT} (1,-0.4);{POINT} (0,0)'], OK(0, 2), lines('110')),
  make('point-out', ['POINT'], ['E'], ['{PRINT} "pt": {PRINT} {POINT} (0,176)'], new RegExp(`^${RANGE}, 0:2$`), lines('pt')),
  // Stock does not check the line number: line 24 reads $5B00 (the printer buffer).
  make('attr-line-24', ['ATTR', 'POKE'], ['B'], ['{POKE} 23296,99: {PRINT} {ATTR} (24,0);" ";{ATTR} (23,31)'], OK(0, 2), lines('99 56')),
  make('attr-column-out', ['ATTR'], ['E'], ['{PRINT} "at": {PRINT} {ATTR} (0,256)'], new RegExp(`^${RANGE}, 0:2$`), lines('at')),
  make('screen$-checks', ['SCREEN$', 'PRINT', 'INVERSE'], ['N', 'B'],
    ['{PRINT} "Q";{INVERSE} 1;"z";{INVERSE} 0;"{$8F}{$81}": {PRINT} {SCREEN$} (0,0);{SCREEN$} (0,1);{CODE} {SCREEN$} (0,2);" ";{LEN} {SCREEN$} (0,3);" ";{CODE} {SCREEN$} (0,32)'],
    OK(0, 2), /\nQz32 0 81$/m),
];

// ---- CLS and PRINT -------------------------------------------------------------------------------------
const printing = [
  make('cls', ['CLS'], ['N', 'C'],
    ['{PRINT} "abc": {PLOT} 100,100: {PAPER} 1: {INK} 7: {CLS} : {PRINT} {CODE} {SCREEN$} (0,0);" ";{POINT} (100,100);" ";{ATTR} (10,10)'],
    OK(0, 6), lines('32 0 15')),
  make('cls-in-program', ['CLS'], ['N', 'S'],
    ['10 {PRINT} "old": {CLS} : {PRINT} "new"', RUN], OK(10, 3), /^new\n\n/),
  make('cls-resets-position', ['CLS', 'PLOT'], ['B'],
    [`{PLOT} 90,90: {PRINT} {AT} 10,10;"x": {CLS} : {PRINT} ${COORDS};" ";{PEEK} 23689`], OK(0, 4), /^0 0 24$/m),
  reject('cls-argument', 'CLS', '{CLS} 1', /^CLS +\?1/),
  reject('cls-stream', 'CLS', '{CLS} #2', /^CLS +\?#2/),

  make('print-separators', ['PRINT'], ['N', 'S', 'C'],
    ['{PRINT} "a","b","c": {PRINT} 1;2;-3\'4: {PRINT} \'\'"h",: {PRINT} "i";: {PRINT} "j"'], OK(0, 5),
    lines('a {15}b', 'c', '12-3', '4', '', '', 'h {15}ij')),
  make('print-nothing', ['PRINT'], ['B', 'S'], ['{PRINT} "a": {PRINT} : {PRINT} ;;: {PRINT} "b"'], OK(0, 4), lines('a', '', 'b')),
  make('print-at-tab', ['PRINT', 'AT', 'TAB'], ['N', 'B'],
    ['{PRINT} "d";{TAB} 10;"e";{TAB} 5;"f": {PRINT} {TAB} 37;"g": {PRINT} {AT} 21,31;"z";{AT} 10,5;"m"'], OK(0, 3),
    /^d {9}e\n {5}f\n {5}g\n[\s\S]*\n {5}m\n[\s\S]*\n {31}z$/m),
  make('print-wrap', ['PRINT'], ['B'], ['{PRINT} "abcdefghijklmnopqrstuvwxyz0123456789"'], OK(0, 1),
    lines('abcdefghijklmnopqrstuvwxyz012345', '6789')),
  make('print-control-codes', ['PRINT', 'CHR$'], ['N', 'C'],
    ['{PRINT} {CHR$} 16;{CHR$} 2;{CHR$} 17;{CHR$} 6;"c";{CHR$} 22;{CHR$} 2;{CHR$} 3;"d";{CHR$} 23;{CHR$} 20;{CHR$} 0;"e": {PRINT} {ATTR} (0,0)'],
    OK(0, 2), lines('c', '', ' {3}d {16}e', '50')),
  make('print-control-cursor', ['PRINT', 'CHR$'], ['B', 'C'],
    ['{PRINT} "ab";{CHR$} 8;"c";{CHR$} 13;"d";{CHR$} 6;"e";{CHR$} 0;{CHR$} 24'], OK(0, 1), /^ac\nd {15}e\?\?$/m),
  make('print-token-codes', ['PRINT', 'CHR$'], ['B'],
    ['{PRINT} {CHR$} 165;"/";{CHR$} 255'], OK(0, 1), /^RND\/ COPY/m),
  make('print-streams', ['PRINT'], ['N', 'C'],
    ['{PRINT} #2;"upper": {PRINT} #3;"none": {PRINT} "done"'], OK(0, 3), lines('upper', 'done')),
  // PAUSE 0 holds the lower-screen text on show; without it the report overwrites it.
  make('print-lower-screen', ['PRINT'], ['N', 'C'],
    ['10 {PRINT} #1;{AT} 0,0;"low msg": {PRINT} "up": {PAUSE} 0', RUN], /^low msg$/, lines('up')),
  make('print-stream-0', ['PRINT'], ['N', 'C'],
    ['10 {PRINT} #0;"low0": {PRINT} "up0": {PAUSE} 0', RUN], /^low0$/, lines('up0')),
  error('print-at-22', 'AT', 22, '{PRINT} {AT} v,0;1', '5 Out of screen', ['B']),
  error('print-at-column', 'AT', 32, '{PRINT} {AT} 0,v;1', RANGE, ['B']),
  error('print-at-big-line', 'AT', 256, '{PRINT} {AT} v,0;1', RANGE),
  error('print-tab-big', 'TAB', 70000, '{PRINT} {TAB} v;1', RANGE, ['B']),
  error('print-stream-4', 'PRINT', 4, '{PRINT} #v;1', 'O Invalid stream'),
  error('print-stream-16', 'PRINT', 16, '{PRINT} #v;1', 'O Invalid stream'),
  error('print-chr-colour', 'CHR$', 10, '{PRINT} {CHR$} 16;{CHR$} v', COLOUR),
  error('print-chr-at', 'CHR$', 30, '{PRINT} {CHR$} 22;{CHR$} v;{CHR$} 0', RANGE),
  make('print-no-variable', ['PRINT'], ['E'], ['{PRINT} "a": {PRINT} q$'], new RegExp(`^${MISSING}, 0:2$`), lines('a')),
  reject('print-two-numbers', 'PRINT', '{PRINT} 1 2', /^PRINT +1 \?2/),
  reject('print-at-semicolon', 'AT', '{PRINT} {AT} 1;2', /^PRINT +AT +1\?;2/),
  reject('print-tab-empty', 'TAB', '{PRINT} {TAB} ', /^PRINT +TAB +\?/),
];

// ---- scrolling and "scroll?" ---------------------------------------------------------------------------
const scrolling = [
  make('scroll-prompt', ['PRINT'], ['N', 'B'], [counter(30), RUN], /^scroll\?$/, rows(1, 22)),
  make('scroll-yes', ['PRINT'], ['N'], [counter(30), RUN, { type: 'y' }, { check: true }], OK(10, 3), rows(9, 30)),
  make('scroll-enter-key', ['PRINT'], ['N'], [counter(30), RUN, { keys: [['ENTER']] }, { check: true }], OK(10, 3), rows(9, 30)),
  make('scroll-twice', ['PRINT'], ['N'],
    [counter(60), RUN, { type: 'y' }, { check: true }, { type: 'y' }, { check: true }], OK(10, 3), rows(39, 60)),
  make('scroll-second-prompt', ['PRINT'], ['N'], [counter(60), RUN, { type: 'y' }, { check: true }], /^scroll\?$/, rows(23, 44)),
  make('scroll-no', ['PRINT'], ['E'], [counter(30), RUN, { type: 'n' }, { check: true }], /^D BREAK - CONT repeats, 10:2$/, rows(1, 22)),
  make('scroll-space', ['PRINT'], ['E'], [counter(30), RUN, { type: ' ' }, { check: true }], /^D BREAK - CONT repeats, 10:2$/, rows(1, 22)),
  make('scroll-stop-token', ['PRINT'], ['E', 'B'], [counter(30), RUN, { type: '{STOP}' }, { check: true }], /^D BREAK - CONT repeats, 10:2$/, rows(1, 22)),
  make('scroll-break-keys', ['PRINT'], ['E'], [counter(30), RUN, { keys: [['CS', 'SPACE']] }, { check: true }], /^D BREAK - CONT repeats, 10:2$/, rows(1, 22)),
  make('scroll-continue', ['PRINT', 'CONTINUE'], ['N'],
    [counter(30), RUN, { type: 'n' }, { check: true }, '{CONTINUE}'], OK(10, 3), rows(9, 30)),
  make('scroll-count-poked', ['PRINT', 'POKE'], ['N', 'B'],
    ['10 {FOR} i=1 {TO} 40: {POKE} 23692,255: {PRINT} "row ";i: {NEXT} i', RUN], OK(10, 4), rows(19, 40)),
  make('scroll-from-last-cell', ['PRINT', 'AT'], ['B'], ['{PRINT} {AT} 21,31;"ab"'], /^scroll\?$/, /^ {31}a$/m),
  make('scroll-attributes', ['PRINT', 'PAPER', 'POKE'], ['N', 'C'],
    ['10 {FOR} i=0 {TO} 29: {POKE} 23692,9: {PRINT} {PAPER} (i-7*{INT} (i/7));"row ";i: {NEXT} i', '20 {PRINT} {AT} 0,0;{ATTR} (0,0);" ";{ATTR} (20,0)', RUN],
    OK(20, 1), /^8 0 8\nrow 9\nrow 10\n/),
];

// ---- LIST and the automatic listing --------------------------------------------------------------------
const listLines = (...numbers) => new RegExp(`^${numbers.map((n) => `${String(n * 10).padStart(4)}>? +REM +line ${n}`).join('\\n')}$`, 'm');
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const listing = [
  make('list-all', ['LIST'], ['N', 'S'], [...numbered(5), '{CLS} : {LIST}'], OK(0, 2), listLines(...range(1, 5))),
  make('list-from', ['LIST'], ['N'], [...numbered(8), '{CLS} : {LIST} 50'], OK(0, 2), /^ {2}50> REM +line 5\n[\s\S]*\n {2}80 REM +line 8\n\n/),
  make('list-between-lines', ['LIST'], ['B'], [...numbered(8), '{CLS} : {LIST} 55'], OK(0, 2), /^ {2}60 REM +line 6\n {2}70 REM +line 7\n {2}80 REM +line 8\n\n/),
  make('list-past-end', ['LIST'], ['B'], [...numbered(3), '{CLS} : {LIST} 9999: {PRINT} "end"'], OK(0, 3), /^end\n\n/),
  make('list-10000', ['LIST'], ['B'], [...numbered(3), '{CLS} : {LIST} 10000: {PRINT} "after"'], OK(0, 3), /^after\n\n/),
  make('list-empty', ['LIST'], ['B'], ['{LIST} : {PRINT} "empty"'], OK(0, 2), /^empty\n\n/),
  make('list-stream-2', ['LIST'], ['N', 'S'], [...numbered(5), '{CLS} : {LIST} #2,30'], OK(0, 2), /^ {2}30> REM +line 3\n {2}40 REM +line 4\n {2}50 REM +line 5\n\n/),
  make('list-in-program', ['LIST'], ['N'], ['10 {REM} a', '20 {LIST} : {PRINT} "next"', RUN], OK(20, 2), /^ {2}10 REM +a\n {2}20 LIST +: PRINT +"next"\nnext$/m),
  // Every screen, sound and port word listed back from its token.
  make('list-tokens', ['LIST'], ['N'],
    ['10 {PRINT} {INK} 2;{PAPER} 1;{FLASH} 1;{BRIGHT} 1;{INVERSE} 1;{OVER} 1;"a": {BORDER} 3',
      '20 {IF} a{<=}1 {THEN} {BEEP} 1,2: {SOUND} 1,2;3,4: {PRINT} {STICK} (1,1)+{FREE}',
      '30 {CIRCLE} 1,2,3: {PLOT} 4,5: {DRAW} 6,7: {INPUT} {LINE} a$: {OUT} 31,1: {PAUSE} 0: {CLS}',
      '{CLS} : {LIST}'],
    OK(0, 2), /30 CIRCLE +1,2,3: PLOT +4,5: D[\s\S]*PAUSE +0: +CLS/),
  make('list-graphics-chars', ['LIST', 'PRINT'], ['B'], ['10 {PRINT} "{$8F}{$80}{$90}{$A4}"', '{CLS} : {LIST}'], OK(0, 2), /10 PRINT +" {2}AU"/),
  make('list-long-needs-scroll', ['LIST'], ['N', 'B'], [...numbered(30), '{LIST}'], /^scroll\?$/, listLines(...range(1, 22))),
  make('list-long-yes', ['LIST'], ['N'], [...numbered(30), '{LIST}', { type: 'y' }, { check: true }], OK(0, 1), listLines(...range(9, 30))),
  make('list-long-no', ['LIST'], ['E'], [...numbered(30), '{LIST}', { type: 'n' }, { check: true }], /^D BREAK - CONT repeats, 0:1$/, listLines(...range(1, 22))),
  make('list-sets-current-line', ['LIST'], ['N'], [...numbered(5), '{LIST} 30', ''], /^K$/, /^ {2}20 REM +line 2\n {2}30> REM +line 3\n {2}40 REM/m),
  make('autolist-short', [], ['N'], numbered(3), /^K$/, /^ {2}10 REM +line 1\n {2}20 REM +line 2\n {2}30> REM +line 3$/m),
  make('autolist-long', [], ['N', 'B'], numbered(30), /^K$/, /^ {2}90 REM +line 9\n[\s\S]*\n 300> REM +line 30(\n|$)/),
  make('autolist-long-enter', [], ['N'], [...numbered(30), ''], /^K$/, /^ 100 REM +line 10\n[\s\S]*\n 300> REM +line 30(\n|$)/),
  make('autolist-jumps-back', [], ['N', 'B'], [...numbered(30), '15 {REM} inserted'], /^K$/, /^ {2}15> REM +inserted\n {2}20 REM +line 2\n/),
  make('autolist-after-run', ['PRINT', 'RUN'], ['N'], ['10 {PRINT} "ran"', RUN, ''], /^K$/, /^ {2}10> PRINT +"ran"\n\n/),
  error('list-negative', 'LIST', -1, '{LIST} v', RANGE, ['B']),
  error('list-65536', 'LIST', 65536, '{LIST} v', RANGE, ['B']),
  error('list-stream-4', 'LIST', 4, '{LIST} #v', 'O Invalid stream'),
  reject('list-range', 'LIST', '{LIST} 20,40', /^LIST +20\?,40/),
  reject('list-string', 'LIST', '{LIST} "a"', /^LIST +"a"\?/),
  reject('list-two-numbers', 'LIST', '{LIST} 1 2', /^LIST +1 \?2/),
];

// ---- INPUT ---------------------------------------------------------------------------------------------
const asking = (name, kinds, program, answers, report, screen, covers = ['INPUT']) =>
  make(`input-${name}`, covers, kinds, [program, RUN, ...answers], report, screen);
const input = [
  asking('prompt-waits', ['N'], '10 {INPUT} "age? ";a: {PRINT} a', [], /^age\? ?L$/),
  asking('two-prompts', ['N', 'S'], '10 {INPUT} "age? ";a;" name? ";b$: {PRINT} a+1;b$', ['41', 'bob'], OK(10, 2), lines('42bob')),
  asking('number-expression', ['N'], '10 {INPUT} a: {PRINT} a', ['2*3+{SQR} 16'], OK(10, 2), lines('10')),
  asking('variable-expression', ['N'], '10 {LET} k=7: {INPUT} a: {PRINT} a', ['k*6'], OK(10, 3), lines('42')),
  asking('string-shows-quotes', ['N'], '10 {INPUT} a$', [], /^"L"$/),
  asking('string', ['N'], '10 {INPUT} a$: {PRINT} "<";a$;">";{LEN} a$', ['two words'], OK(10, 2), lines('<two words>9')),
  asking('string-empty', ['B'], '10 {INPUT} a$: {PRINT} "<";a$;">";{LEN} a$', [''], OK(10, 2), lines('<>0')),
  asking('string-stop-word', ['B'], '10 {INPUT} a$: {PRINT} "<";a$;">"', ['{STOP}'], OK(10, 2), /^<[ ]?STOP ?>$/m),
  asking('line', ['N', 'S'], '10 {INPUT} {LINE} a$: {PRINT} "<";a$;">";{LEN} a$', ['say "hi"'], OK(10, 2), lines('<say "hi">8'), ['INPUT', 'LINE']),
  asking('line-empty', ['B'], '10 {INPUT} {LINE} a$: {PRINT} "<";a$;">";{LEN} a$', [''], OK(10, 2), lines('<>0'), ['INPUT', 'LINE']),
  asking('line-prompt', ['N'], '10 {INPUT} "cmd: "; {LINE} a$', [], /^cmd: ?L$/, undefined, ['INPUT', 'LINE']),
  asking('long-answer', ['B'], '10 {INPUT} a$: {PRINT} {LEN} a$;" ";a$( {LEN} a$-3 {TO} )', ['abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyz'], OK(10, 2), lines('52 wxyz')),
  asking('comma-apostrophe', ['N', 'S'], '10 {INPUT} "x",,a\'b: {PRINT} a*10+b', ['3', '4'], OK(10, 2), lines('34')),
  asking('computed-prompt', ['N', 'S'], '10 {INPUT} ("v="+{STR$} (2+3));a', [], /^v=5 ?L$/),
  asking('items', ['N'], '10 {INPUT} {AT} 1,0;{INK} 2;{PAPER} 6;"ink";a', [], /ink ?L/, undefined, ['INPUT', 'AT', 'INK', 'PAPER']),
  asking('at-high', ['B'], '10 {INPUT} {AT} 3,0;"high";a: {PRINT} a*2', ['5'], OK(10, 2), lines('10'), ['INPUT', 'AT']),
  asking('array-and-slice', ['N'],
    '10 {DIM} a(3): {DIM} b$(2,4): {LET} c$="abcd": {INPUT} a(2),b$(1),c$(2 {TO} 3): {PRINT} a(2);"/";b$(1);"/";c$',
    ['7', 'longword', 'xyz'], OK(10, 5), lines('7/long/axyd')),
  asking('stream-0', ['N', 'S'], '10 {INPUT} #0;"q";a: {PRINT} a*3', ['6'], OK(10, 2), lines('18')),
  make('input-immediate', ['INPUT'], ['N'], ['{INPUT} z', '4321', '{PRINT} z+1'], OK(0, 1), lines('4322')),
  make('input-scrolls-upper', ['INPUT', 'PRINT'], ['N', 'B', 'C'],
    ['10 {PRINT} "top": {FOR} i=1 {TO} 18: {PRINT} "row ";i: {NEXT} i', `20 {INPUT} "${'x'.repeat(100)}";a`, RUN, '3'],
    OK(20, 1), /^row 1\n/),
  asking('stop', ['E'], '10 {INPUT} a: {PRINT} a', ['{STOP}'], /^H STOP in INPUT, 10:1$/, undefined, ['INPUT', 'STOP']),
  asking('unknown-variable', ['E'], '10 {INPUT} a: {PRINT} a', ['zz'], new RegExp(`^${MISSING}, 10:1$`)),
  asking('too-big', ['E'], '10 {INPUT} a: {PRINT} a', ['1e38*10'], new RegExp(`^${TOO_BIG}, 10:1$`)),
  reject('input-line-number', 'LINE', '10 {INPUT} {LINE} a', /^10 INPUT +LINE +a\?/),
  asking('stream-2', ['E'], '10 {INPUT} #2;a', [], /^J Invalid I\/O device, 10:1$/),
  asking('stream-5', ['E'], '10 {INPUT} #5;a', [], /^O Invalid stream, 10:1$/),
  asking('at-out', ['E'], '10 {INPUT} {AT} 30,0;a', [], new RegExp(`^${RANGE}, 10:1$`), undefined, ['INPUT', 'AT']),
  asking('bad-number-syntax', ['S'], '10 {INPUT} a: {PRINT} a', ['1+'], /^1\+\?/),
  asking('empty-number', ['S', 'B'], '10 {INPUT} a: {PRINT} a', [''], /^\?L$/),
  asking('bad-quote', ['S'], '10 {INPUT} a$: {PRINT} a$', ['1+"x'], /1\+"\?x/),
  reject('input-empty', 'INPUT', '{INPUT} ', /^INPUT +\?/),
  reject('input-expression', 'INPUT', '{INPUT} a+1', /^INPUT +a\?\+1/),
  reject('input-line-empty', 'LINE', '{INPUT} {LINE} ', /^INPUT +LINE +\?/),
];

// ---- UDGs and block graphics ---------------------------------------------------------------------------
const CELL = '{FOR} i=0 {TO} 7: {PRINT} {PEEK} (16384+256*i);" ";: {NEXT} i';
const characters = [
  make('udg-defaults', ['PRINT'], ['N'],
    ['{PRINT} "{$90}{$91}{$92}{$93}{$94}{$95}{$96}{$97}{$98}{$99}{$9A}{$9B}{$9C}{$9D}{$9E}{$9F}{$A0}{$A1}{$A2}{$A3}{$A4}"'],
    OK(0, 1), lines('ABCDEFGHIJKLMNOPQRSTU')),
  make('udg-define', ['POKE', 'USR', 'PRINT', 'PEEK'], ['N', 'C'],
    [`{FOR} i=0 {TO} 7: {POKE} {USR} "b"+i,i*i+1: {NEXT} i: {PRINT} "{$91}": ${CELL}`], OK(0, 7), /\n1 2 5 10 17 26 37 50$/m),
  make('udg-last-and-addresses', ['USR', 'POKE', 'PRINT'], ['B'],
    ['{POKE} {USR} "u",170: {PRINT} "{$A4}": {PRINT} {PEEK} 16384;" ";{USR} "a";" ";{USR} "U";" ";{USR} "{$91}"'],
    OK(0, 3), /\n170 65368 65528 65376$/m),
  make('udg-beyond-u', ['USR'], ['E'], ['{PRINT} "udg": {PRINT} {USR} "v"'], /^A Invalid argument, 0:2$/, lines('udg')),
  make('udg-two-letters', ['USR'], ['E'], ['{PRINT} "two": {PRINT} {USR} "ab"'], /^A Invalid argument, 0:2$/, lines('two')),
  make('udg-moved', ['CLEAR', 'POKE', 'PRINT', 'PEEK'], ['N'],
    ['{CLEAR} 60000: {FOR} i=0 {TO} 7: {POKE} 61000+i,200+i: {NEXT} i: {POKE} 23675,72: {POKE} 23676,238',
      `{PRINT} "{$90}": ${CELL}`], OK(0, 4), /\n200 201 202 203 204 205 206 207$/m),
  make('udg-survives-clear', ['CLEAR', 'POKE', 'USR', 'PRINT'], ['B'],
    ['{POKE} {USR} "a",129: {CLEAR} : {PRINT} "{$90}": {PRINT} {PEEK} 16384'], OK(0, 4), /\n129$/m),
  // Reads the four quarters of each of the 16 block characters. Letter = 'A' + top left 1, top right 2,
  // bottom left 4, bottom right 8.
  make('block-graphics', ['PRINT', 'CHR$', 'POINT'], ['N', 'C'],
    ['10 {FOR} c=0 {TO} 15: {PRINT} {CHR$} (128+c);: {NEXT} c',
      '20 {FOR} c=0 {TO} 15: {LET} x=8*c+1: {PRINT} {AT} 2,c;{CHR$} (65+{POINT} (x,174)+2*{POINT} (x+5,174)+4*{POINT} (x,169)+8*{POINT} (x+5,169));: {NEXT} c', RUN],
    OK(20, 4), lines('ACBDIKJLEGFHMONP')),
  make('block-graphics-colour', ['PRINT', 'INK', 'PAPER', 'INVERSE', 'OVER'], ['C'],
    ['{PRINT} {INK} 1;{PAPER} 6;"{$85}";{INVERSE} 1;"{$85}";{INVERSE} 0;{OVER} 1;{AT} 0,0;"{$8A}": {PRINT} {PEEK} 16384;" ";{PEEK} 16385;" ";{ATTR} (0,1)'],
    OK(0, 2), /\n255 240 49$/m),
];

// ---- PAUSE ---------------------------------------------------------------------------------------------
const timed = (text) => ({ enter: text, timed: true });
const pauses = [
  make('pause-1', ['PAUSE'], ['N', 'B'], [timed('{PAUSE} 1: {PRINT} "p1"')], OK(0, 2), lines('p1')),
  make('pause-long', ['PAUSE'], ['N'], [timed('{PAUSE} 250: {PRINT} "p250"')], OK(0, 2), lines('p250')),
  make('pause-rounds', ['PAUSE'], ['B', 'S'], [timed('{LET} t=99.6: {PAUSE} t: {PRINT} t')], OK(0, 3), lines('99\\.6')),
  make('pause-in-loop', ['PAUSE'], ['N'],
    ['10 {FOR} i=1 {TO} 5: {PAUSE} 20: {PRINT} i;: {NEXT} i', timed(RUN)], OK(10, 4), lines('12345')),
  make('pause-0-waits', ['PAUSE'], ['N', 'B'],
    [timed('{PAUSE} 5'), '10 {PRINT} "waiting": {PAUSE} 0: {PRINT} "gone"', { type: RUN }, { keys: [['ENTER']] }, { frames: 100 }, { check: 'now' }],
    undefined, /^waiting\n+$/),
  make('pause-0-key', ['PAUSE'], ['N'],
    [timed('{PAUSE} 5'), { type: '{PAUSE} 0: {PRINT} "after0"' }, { keys: [['ENTER']] }, { frames: 100 }, { keys: [['A']] }, { check: true }],
    OK(0, 2), lines('after0')),
  make('pause-65535-key', ['PAUSE'], ['B'],
    [timed('{PAUSE} 5'), { type: '{PAUSE} 65535: {PRINT} "cut"' }, { keys: [['ENTER']] }, { frames: 100 }, { keys: [['A']] }, { check: true }],
    OK(0, 2), lines('cut')),
  make('pause-break', ['PAUSE'], ['E'],
    [timed('{PAUSE} 5'), '10 {PAUSE} 0: {PRINT} "no"', { type: RUN }, { keys: [['ENTER']] }, { frames: 60 }, { brk: true }, { check: true }],
    /^L BREAK into program, 10:1$/),
  make('pause-negative', ['PAUSE'], ['E', 'B'], [timed('{PRINT} "neg": {PAUSE} -1')], new RegExp(`^${RANGE}, 0:2$`), lines('neg')),
  make('pause-65536', ['PAUSE'], ['E', 'B'], [timed('{PRINT} "big": {PAUSE} 65536')], new RegExp(`^${RANGE}, 0:2$`), lines('big')),
  make('pause-too-big', ['PAUSE'], ['E'], [timed('{PRINT} "huge": {PAUSE} 1e38*10')], new RegExp(`^${TOO_BIG}, 0:2$`), lines('huge')),
  make('pause-reject-empty', ['PAUSE'], ['S'], [timed('{PAUSE} ')], /^PAUSE +\?/),
  make('pause-reject-two', ['PAUSE'], ['S'], [timed('{PAUSE} 1,2')], /^PAUSE +1\?,2/),
];

// ---- other display modes -------------------------------------------------------------------------------
// BASIC has no word for them; OUT 255 is the way. Each line switches back before the checkpoint: in another
// mode $6000-$7AFF is compared as the second screen, and in mode 0 it holds the stack and OS code.
const mode = (n) => make(`video-mode-${n}`, ['OUT', 'IN', 'PRINT'], ['N', 'B', 'C'],
  [`{OUT} 255,${n}: {PRINT} "in mode ";{IN} 255: {OUT} 255,0: {PRINT} "back ";{IN} 255`],
  OK(0, 4), lines(`in mode ${n}`, 'back 0'));
const modes = [1, 2, 6, 14, 62].map(mode);

export default [...colours, ...border, ...graphics, ...printing, ...scrolling, ...listing, ...input,
  ...characters, ...pauses, ...modes];
