// *sprites typed with real keys (docs/STEP_P_PLAN.md). The owner's own lines come first. Screens go to out/sprites/.
//   node tests/sprites-words.mjs
"use strict";
import { enter, type, chord, run, hold, release, text, paintLastOnly } from './commands-lib.mjs';
import { BREAK } from './rom-compare/keymap.mjs';
import { save, count, colourOf } from './motion-lib.mjs';
import { lab, rowsOf, bytesOf, sprite } from './sprites-lib.mjs';
import { checker } from './lib.mjs';

const { check, done } = checker();
paintLastOnly();
const RED = colourOf(2);
const OK = /0 OK/;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// RUN, then run on while the program keeps going.
const go = (m, frames) => { type(m, '{RUN}'); chord(m, ['ENTER']); run(m, frames); };
const stop = (m) => { chord(m, BREAK); run(m, 30); return text(m); };

// ---- the owner's lines (the brackets are SYMBOL SHIFT 8 and 9) --------------------------------------------------------
{
  const m = lab(2);
  enter(m, '{INK} 2: *box 0,0,16,16: *shape 1,0,0: {INK} 0: {CLS}');
  enter(m, '10 {DIM} s(8,4): {FOR} i=1 {TO} 8: {LET} s(i,1)=i*24: {LET} s(i,2)=i*16: {LET} s(i,3)=1: {LET} s(i,4)=0: *sprite i-1,0,0,1: {NEXT} i');
  enter(m, '20 *sprites s(): {PAUSE} 0');
  go(m, 150);
  check('the owner\'s program: DIM s(8,4), a shape each, *sprites s(): row i places sprite i-1 and adds dx to x',
    same(rowsOf(m, 's')[0], [25, 16, 1, 0]) && sprite(m, 0).x === 25 && sprite(m, 0).top === 160 - 16 && sprite(m, 0).shape === 1 && sprite(m, 7).x === 193 && sprite(m, 7).top === 160 - 128,
    `${rowsOf(m, 's')[0]} ${sprite(m, 0).x} ${sprite(m, 7).x}`);
  check('... and eight red squares are on the screen', count(m, 0, 0, 256, 176, RED) === 8 * 256, `${count(m, 0, 0, 256, 176, RED)}`);
  save(m, 'sprites', 'p1-1-eight');
  chord(m, ['SPACE']);
  const after = enter(m, '*sprites s()');
  check('typed as a command *sprites s() is OK and moves them on', OK.test(after) && sprite(m, 0).x === 26 && rowsOf(m, 's')[0][0] === 26, after);
}

// The same, to watch: sixteen squares bouncing until BREAK.
{
  const m = lab(2);
  enter(m, '{INK} 2: *box 0,0,16,16: *shape 1,0,0: {INK} 0: {CLS}');
  enter(m, '10 {DIM} s(16,4): {FOR} i=1 {TO} 16: {LET} s(i,1)=i*14: {LET} s(i,2)=i*9: {LET} s(i,3)=3: {LET} s(i,4)=i-8: *sprite i-1,0,0,1: {NEXT} i');
  enter(m, '20 *sprites s(): {GO TO} 20');
  go(m, 600);
  // At some moments every x step points the same way (all 3 at first), so the turns are looked for over a stretch.
  let back = false;
  for (let f = 0; f < 120; f++) { run(m, 1); const x = rowsOf(m, 's').map((r) => r[2]); back ||= x.some((d) => d < 0) && x.some((d) => d > 0); }
  const v = m.added.video, rows = rowsOf(m, 's');
  check('sixteen bouncing: all shown, all inside the edges, steps turned both ways', v.sprites.on && v.sprites.list.length === 16
    && rows.every((r) => r[0] >= 0 && r[0] <= 240 && r[1] >= 0 && r[1] <= 160) && back, JSON.stringify(rows.slice(0, 4)));
  save(m, 'sprites', 'p3-1-sixteen');
  check('... BREAK stops it', /BREAK/.test(stop(m)));
}

// ---- the forms ---------------------------------------------------------------------------------------------------------
{
  const m = lab(2);
  enter(m, '{DIM} s(3,2): {LET} s(1,1)=10: {LET} s(1,2)=20: {LET} s(2,1)=-5: {LET} s(2,2)=300: {LET} s(3,1)=1000: {LET} s(3,2)=-7');
  const before = bytesOf(m, 's');
  const r = enter(m, '*sprites s()');
  check('2 columns: places only (x and y as *sprite has them, off screen too); the array is not changed',
    OK.test(r) && sprite(m, 0).x === 10 && sprite(m, 0).top === 140 && sprite(m, 1).x === -5 && sprite(m, 1).top === -140 && sprite(m, 2).x === 1000 && sprite(m, 2).top === 167 && same(bytesOf(m, 's'), before),
    `${r} ${sprite(m, 1).x} ${sprite(m, 1).top}`);
  check('... a sprite that *sprite never placed stays hidden', sprite(m, 0).flags === 0);

  // 6 columns, f, a negative change, and zero written back plain.
  enter(m, '{DIM} t(2,6): {LET} t(1,1)=100: {LET} t(1,2)=50: {LET} t(1,3)=-3: {LET} t(1,4)=-50: {LET} t(1,5)=77: {LET} t(1,6)=88: {LET} t(2,1)=3: {LET} t(2,2)=4: {LET} t(2,3)=-3: {LET} t(2,4)=4');
  const r2 = enter(m, '*sprites t(),40');
  const t = rowsOf(m, 't');
  check('6 columns, f 40: x, y, dx, dy move; the further columns are the program\'s own; sprites 40 and 41',
    OK.test(r2) && same(t[0], [97, 0, -3, -50, 77, 88]) && sprite(m, 40).x === 97 && sprite(m, 40).top === 160 && sprite(m, 41).x === 0 && sprite(m, 41).top === 152, `${r2} ${t[0]} / ${t[1]}`);
  check('... and zero is written back as 0 0 0 0 0', same([...bytesOf(m, 't').slice(5, 10)], [0, 0, 0, 0, 0]) && same([...bytesOf(m, 't').slice(30, 35)], [0, 0, 0, 0, 0]));
  check('... sprite 0 is not touched by f 40', sprite(m, 0).x === 10);
}

// ---- 258 columns (low byte 2) is a moving table ----
{
  const m = lab(2);
  enter(m, '{DIM} s(1,258): {LET} s(1,1)=10: {LET} s(1,2)=20: {LET} s(1,3)=3: {LET} s(1,4)=4: {LET} s(1,258)=9', 200);
  const r = enter(m, '*sprites s()');
  const row = rowsOf(m, 's')[0];
  check('DIM s(1,258) moves: x, y, dx, dy, and the last column is the program\'s own', OK.test(r) && same(row.slice(0, 4), [13, 24, 3, 4]) && row[257] === 9 && sprite(m, 0).x === 13, `${r} ${row.slice(0, 4)}`);
}

// ---- shape, mirror, hidden ---------------------------------------------------------------------------------------------
{
  const m = lab(2);
  enter(m, '*sprite 0,1,1,7,3: *sprite 1,2,2,9: *hide 1');
  enter(m, '{DIM} s(2,4): {LET} s(1,1)=60: {LET} s(2,1)=80: {LET} s(2,3)=5');
  const r = enter(m, '*sprites s()');
  check('shape and mirroring stay as *sprite set them; a hidden sprite stays hidden and its row still moves',
    OK.test(r) && sprite(m, 0).x === 60 && sprite(m, 0).shape === 7 && sprite(m, 0).flags === 7 && sprite(m, 1).x === 85 && sprite(m, 1).flags === 0 && sprite(m, 1).shape === 9 && rowsOf(m, 's')[1][0] === 85, `${r} ${sprite(m, 1).raw}`);
}

// ---- 1 row, 64 rows, other variables of the same letter, and the words beside it ---------------------------------------
{
  const m = lab(2);
  enter(m, '{LET} a=1: {LET} s=5: {DIM} b(3): {DIM} s$(4): {LET} z$="HELLO": {DIM} s(1,2): {LET} s(1,1)=33');
  const one = enter(m, '*sprites s(),63');
  check('one row, f 63, an array that is not first, beside a plain s and s$()', OK.test(one) && sprite(m, 63).x === 33, one);
  check('*sprite is still found', OK.test(enter(m, '*sprite 2,44,0')) && sprite(m, 2).x === 44);
  const many = enter(m, '{DIM} c(64,4): {FOR} i=1 {TO} 64: {LET} c(i,1)=i: {LET} c(i,2)=i: {LET} c(i,3)=1: {LET} c(i,4)=2: {NEXT} i: *sprites c()', 400);
  const rows = rowsOf(m, 'c');
  check('64 rows: every row and every sprite', OK.test(many) && rows.every((r, i) => same(r, [i + 2, i + 3, 1, 2]) && sprite(m, i).x === i + 2 && sprite(m, i).top === 160 - (i + 3)), `${many} ${rows[63]}`);
}

// A line the machine does not know is not taken: it stays being typed, with stock's "?" mark, and nothing runs.
{
  for (const [line, shown] of [['*spritesx s()', 'SPRITESX'], ['*sprites s', 'sprites s'], ['*sprites s(1)', 'sprites s(']]) {
    const n = lab(2);
    const t = enter(n, line);
    check(`${line} is refused as the line is typed`, !OK.test(t) && t.toUpperCase().includes(shown.toUpperCase()) && t.includes('?'), t);
  }
}

// ---- all in one frame ---------------------------------------------------------------------------------------------------
{
  const m = lab(2);
  enter(m, '10 {DIM} s(64,4): {FOR} i=1 {TO} 64: {LET} s(i,3)=1: {NEXT} i');
  enter(m, '20 *sprites s(): {GO TO} 20');
  type(m, '{RUN}'); hold(m, ['ENTER']); run(m, 8); release(m);
  const seen = new Set();
  let torn = 0;
  for (let f = 0; f < 200; f++) {
    run(m, 1);
    const xs = new Set(Array.from({ length: 64 }, (_, n) => sprite(m, n, true).x));
    if (xs.size > 1) torn++;
    seen.add(sprite(m, 63, true).x);
  }
  check('the 64 live records always agree: all the sprites change in the same frame', torn === 0 && seen.size > 5, `${torn} torn, ${seen.size} places`);
  stop(m);
}
// ---- a change is not dropped by the next statement ---------------------------------------------------------------------
// Go is off while the records are written. A PAUSE 1 loop starts each pass before line 39, where the chip takes a change,
// so a pass that ran past line 39 dropped the one before, every time: the sprites stood still while the array moved.
for (const [speed, rows] of [[4, 8], [4, 16], [8, 64]]) {
  const m = lab(2, { speed }, false);
  enter(m, `10 {DIM} s(${rows},4): {FOR} i=1 {TO} ${rows}: {LET} s(i,3)=1: *sprite i-1,0,0,1: {NEXT} i`);
  enter(m, '20 *sprites s(): {PAUSE} 1: {GO TO} 20');
  go(m, 300);
  const seen = new Set();
  for (let f = 0; f < 60; f++) { run(m, 1); seen.add(sprite(m, 0, true).x); }
  check(`${speed}x, ${rows} rows, *sprites s(): PAUSE 1 in a loop: what is shown moves every frame`, seen.size > 50, `${seen.size} places in 60 frames`);
  stop(m);
}
// Two tables in one pass still change in the same frame.
{
  const m = lab(2, { speed: 4 }, false);
  enter(m, '10 {DIM} a(8,4): {DIM} b(8,4): {FOR} i=1 {TO} 8: {LET} a(i,3)=1: {LET} b(i,3)=1: *sprite i-1,0,0,1: *sprite i+7,0,0,1: {NEXT} i');
  enter(m, '20 *sprites a(): *sprites b(),8: {PAUSE} 1: {GO TO} 20');
  go(m, 300);
  const seen = new Set();
  let apart = 0;
  for (let f = 0; f < 60; f++) {
    run(m, 1);
    if (sprite(m, 0, true).x !== sprite(m, 15, true).x) apart++;
    seen.add(sprite(m, 0, true).x);
  }
  check('two tables in a PAUSE 1 loop: both move every frame, together', apart === 0 && seen.size > 50, `${apart} frames apart, ${seen.size} places`);
  stop(m);
}
// *flip returns before line 39, where its picture is taken: the sprites' change waits with it and must not be dropped.
for (const [speed, rows] of [[4, 8], [4, 16], [8, 64]]) {
  const m = lab(2, { speed }, false);
  enter(m, `10 {DIM} s(${rows},4): {FOR} i=1 {TO} ${rows}: {LET} s(i,3)=1: *sprite i-1,0,0,1: {NEXT} i`);
  enter(m, '20 *sprites s(): *flip: {GO TO} 20');
  go(m, 300);
  const seen = new Set();
  for (let f = 0; f < 60; f++) { run(m, 1); seen.add(sprite(m, 0, true).x); }
  check(`${speed}x, ${rows} rows, *sprites s(): *flip in a loop: what is shown moves`, seen.size > 25, `${seen.size} places in 60 frames`);
  stop(m);
}
// Statements of one pass share the change waiting from that pass: they are shown in the same frame.
for (const [what, setup, line, other] of [
  ['*sprites a(): *sprites b(),8', '{DIM} a(8,4): {DIM} b(8,4): {FOR} i=1 {TO} 8: {LET} a(i,3)=1: {LET} b(i,3)=1: *sprite i-1,0,0,1: *sprite i+7,0,0,1: {NEXT} i', '*sprites a(): *sprites b(),8: {PAUSE} 2', 8],
  ['*sprite 0: *sprites s(),1', '{LET} x=0: {DIM} s(8,4): {FOR} i=1 {TO} 8: {LET} s(i,3)=1: *sprite i,0,0,1: {NEXT} i', '{LET} x=x+1: *sprite 0,x,0,1: *sprites s(),1: {PAUSE} 2', 1],
]) {
  const m = lab(2, { speed: 8 }, false);
  enter(m, `10 ${setup}`);
  enter(m, `20 ${line}: {GO TO} 20`);
  go(m, 300);
  const seen = new Set();
  let apart = 0;
  for (let f = 0; f < 60; f++) {
    run(m, 1);
    if (sprite(m, 0, true).x !== sprite(m, other, true).x) apart++;
    seen.add(sprite(m, other, true).x);
  }
  check(`8x, ${what}: PAUSE 2 in a loop: both move, in the same frame`, apart === 0 && seen.size > 25, `${apart} frames apart, ${seen.size} places`);
  stop(m);
}
// "With flip" the change waits for *flip, so *sprites does not wait for it.
{
  const m = lab(2);
  enter(m, '{DIM} s(1,4): {LET} s(1,3)=1: *sprite 0,0,0,1: *flip');
  const r = enter(m, '*sprites s(): *sprites s(): *sprites s()');
  check('after *flip, *sprites with no flip between does not stop', OK.test(r) && rowsOf(m, 's')[0][0] === 3, r);
}

// ---- bounce: the four edges, exactly on an edge, starting outside, a change of 0 --------------------------------------
// Rows are x, y, dx, dy before, and after one *sprites. The edges are W-16 and L-16.
const set = (m, name, rows) => {
  enter(m, `{DIM} ${name}(${rows.length},4)`);
  rows.forEach((row, i) => enter(m, row.map((v, j) => `{LET} ${name}(${i + 1},${j + 1})=${v}`).join(': '), 40));
};
for (const [mode, right, high] of [[1, 240, 160], [2, 240, 160], [3, 496, 160], [4, 496, 160], [5, 496, 352], [6, 496, 352]]) {
  const m = lab(mode);
  const cases = [
    ['past the left edge', [2, 50, -5, 0], [0, 50, 5, 0]],
    ['past the right edge', [right - 2, 50, 5, 0], [right, 50, -5, 0]],
    ['past the bottom', [50, 1, 0, -4], [50, 0, 0, 4]],
    ['past the top', [50, high - 1, 0, 4], [50, high, 0, -4]],
    ['reaching the corner exactly is not past it', [right - 3, high - 3, 3, 3], [right, high, 3, 3]],
    ['reaching 0 exactly is not past it', [3, 3, -3, -3], [0, 0, -3, -3]],
    ['outside, change 0: snaps to the edge', [900, -900, 0, 0], [right, 0, 0, 0]],
    ['outside and going further: edge, turned', [-100, 1000, -2, 7], [0, high, 2, -7]],
    ['outside and coming back: edge, still coming back', [1000, -50, -2, 7], [right, 0, -2, 7]],
    ['far outside: 32767 + 255 does not wrap', [32767, -32768, 255, -255], [right, 0, -255, 255]],
  ];
  set(m, 'e', cases.map((c) => c[1]));
  const r = enter(m, '*sprites e()');
  const got = rowsOf(m, 'e');
  const wrong = cases.filter((c, i) => !same(got[i], c[2]) || sprite(m, i).x !== c[2][0] || sprite(m, i).top !== high - c[2][1]);
  // In the 64-column modes there is no stock screen to read the report from: ERR_NR (23610) is 255 for "0 OK".
  check(`mode ${mode} (edges ${right} and ${high}): ${cases.map((c) => c[0]).join('; ')}`, m.memory.ram[23610] === 255 && wrong.length === 0,
    `${r} ${wrong.map((c) => `${c[0]}: ${got[cases.indexOf(c)]}`).join(' / ')}`);
}

// ---- fractions: floor(v + 0.5), as *sprite rounds them, written back whole --------------------------------------------------------------------
{
  const m = lab(2);
  set(m, 'f', [['10/2', '0.5', '-2.5', '0'], ['100.49', '100.5', '1.5', '-1.5'], ['2/3', '50', '-0.5', '0.4'], ['100', '100', '-0.51', '254.6']]);
  const r = enter(m, '*sprites f()');
  const got = rowsOf(m, 'f');
  // (5,1) then dx -2; (100,101) with (2,-1); (1,50) with (0,0); (100,100) with (-1,255) bounced off the top
  check('10/2, 0.5, -2.5 and their kind are rounded, floor(v+0.5), moved, and written back whole',
    OK.test(r) && same(got, [[3, 1, -2, 0], [102, 100, 2, -1], [1, 50, 0, 0], [99, 160, -1, -255]]), `${r} ${JSON.stringify(got)}`);
  check('... as stock\'s whole numbers (the first byte of each is 0)', [...bytesOf(m, 'f')].filter((_, i) => i % 5 === 0).every((b) => b === 0));
  const values = ['32767.4', '-32768.5', '-0.2', '1/1000000', '12345.678', '-12345.678', '255.5', '-1.4999'];
  enter(m, '{DIM} g(8,2)');
  values.forEach((v, i) => enter(m, `{LET} g(${i + 1},1)=${v}`, 40));
  const r2 = enter(m, '*sprites g()');
  const xs = values.map((_, i) => sprite(m, i).x);
  check('the ends of the range and small numbers', OK.test(r2) && same(xs, [32767, -32768, 0, 0, 12346, -12346, 256, -1]), `${r2} ${xs}`);
  // A table of two columns holding fractions is only read.
  const before = [...bytesOf(m, 'g')];
  enter(m, '*sprites g()');
  check('a 2-column table of fractions is left unchanged', same([...bytesOf(m, 'g')], before) && before.some((b, i) => i % 5 === 0 && b !== 0));
}
// ---- the same rounding as *sprite -------------------------------------------------------------------------------------
{
  const m = lab(2);
  const halves = ['-2.5', '2.5', '-0.5', '0.5', '-1.5', '-100.5', '-2.4999', '-2.5001', '7.4999'];
  enter(m, `{DIM} h(${halves.length},2)`);
  halves.forEach((v, i) => enter(m, `{LET} h(${i + 1},1)=${v}: {LET} h(${i + 1},2)=0: *sprite ${20 + i},h(${i + 1},1),0`, 60));
  enter(m, '*sprites h()');
  const mine = halves.map((_, i) => sprite(m, i).x), theirs = halves.map((_, i) => sprite(m, 20 + i).x);
  check(`*sprites rounds ${halves.join(', ')} as *sprite does`, same(mine, theirs) && theirs[0] === -2, `${mine} / ${theirs}`);
}

// ---- reports: nothing is changed --------------------------------------------------------------------------------------
{
  const TWO = /2 Variable not found/, THREE = /3 Subscript wrong/, B = /B Integer out of range/, J = /J Invalid I\/O device/;
  const m = lab(2);
  enter(m, '*sprite 0,11,12,3: *sprite 1,21,22,4: *sprite 63,31,32,5');
  const records = () => [0, 1, 63].map((n) => sprite(m, n).raw.join()).join(' ');
  const before = records();
  const refused = (line, report, name, array = null) => {
    const was = array && bytesOf(m, array);
    const t = enter(m, line, 200);
    check(`${name}: ${line}`, report.test(t) && records() === before && (!array || same(bytesOf(m, array), was)), t);
  };
  enter(m, '{LET} q=1: {DIM} q$(4,4)');
  refused('*sprites q()', TWO, 'no such number array (a plain q and q$() do not count)');
  enter(m, '{DIM} a(4): {DIM} b(2,2,4): {DIM} c(2,1): {DIM} d(2,3): {DIM} e(65,2): {DIM} h(2,4)', 200);
  refused('*sprites a()', THREE, 'one dimension', 'a');
  refused('*sprites b()', THREE, 'three dimensions', 'b');
  refused('*sprites c()', THREE, '1 column', 'c');
  refused('*sprites d()', THREE, '3 columns', 'd');
  refused('*sprites e()', THREE, '65 rows', 'e');
  refused('*sprites h(),63', THREE, 'f+n over 64', 'h');
  refused('*sprites h(),64', B, 'f over 63', 'h');
  refused('*sprites h(),-1', B, 'f negative', 'h');
  for (const [what, value] of [['x over 32767', '32767.5'], ['x under -32768', '-32768.51'], ['x huge', '1e9'], ['x -40000', '-40000']]) {
    // (the bad number is in the LAST row: the first is not moved either)
    enter(m, `{LET} h(1,1)=100: {LET} h(1,3)=1: {LET} h(2,1)=${value}`);
    refused('*sprites h()', B, what, 'h');
  }
  for (const [what, value] of [['dx 256', '256'], ['dx -256', '-256'], ['dx 255.5', '255.5'], ['dx -255.6', '-255.6']]) {
    enter(m, `{LET} h(2,1)=0: {LET} h(2,3)=${value}`);
    refused('*sprites h()', B, what, 'h');
  }
  // 320 rows: the low byte of the count is 64.
  enter(m, '{DIM} e(320,2)', 300);
  refused('*sprites e()', THREE, '320 rows', 'e');
  const fine = enter(m, '{LET} h(2,3)=-255.5: *sprites h()');
  check('dx -255.5 rounds to -255, which is allowed', OK.test(fine) && rowsOf(m, 'h')[1][2] === 255, fine);
}
for (const [name, make] of [['mode 0', () => lab(0)], ['no SCLD 2', () => lab(0, { video: 'scld' })]]) {
  const m = make();
  enter(m, '{DIM} s(2,4): {LET} s(1,3)=1');
  const t = enter(m, '*sprites s()');
  check(`${name}: J Invalid I/O device, the array unchanged`, /J Invalid I\/O device/.test(t) && same(rowsOf(m, 's')[0], [0, 0, 1, 0]), t);
}

// ---- BREAK, CONTINUE, ON ERR ------------------------------------------------------------------------------------------
{
  const m = lab(2);
  enter(m, '*sprite 0,0,0,1');
  enter(m, '10 {DIM} s(1,4): {LET} s(1,3)=1');
  enter(m, '20 *sprites s(): {GO TO} 20');
  go(m, 100);
  const t = stop(m);
  const v = m.added.video;
  check('BREAK in the loop: the report puts the sprites off', /BREAK/.test(t) && v.sprites.on === false, t);
  enter(m, '{CONTINUE}', 60);
  check('CONTINUE: they are shown again', v.sprites.on === true);
  stop(m);
}
{
  const m = lab(2);
  enter(m, '10 {ON ERR} {GO TO} 100: {DIM} s(2,3)');
  enter(m, '20 *sprites s(): {STOP}');
  enter(m, '100 {ON ERR} {RESET}: {PRINT} "CAUGHT": {DIM} s(2,2): *sprites s(): {STOP}');
  const t = enter(m, '{RUN}', 150);
  check('ON ERR catches report 3, and the word works in the handler', t.includes('CAUGHT') && /STOP statement, 100:5/.test(t), t);
}

// ---- with *flip: the sprites change in the frame of the picture --------------------------------------------------------
{
  const m = lab(2);
  const v = m.added.video;
  enter(m, '*sprite 0,0,0,1');
  enter(m, '10 {DIM} s(1,4): {LET} s(1,3)=4: *draw 1');
  enter(m, '20 *sprites s(): {PAUSE} 5: *flip: {GO TO} 20');
  type(m, '{RUN}'); hold(m, ['ENTER']); run(m, 8); release(m);
  run(m, 40);
  let lastShown = v.shown, lastX = sprite(m, 0, true).x, together = 0, apart = 0;
  for (let f = 0; f < 150; f++) {
    run(m, 1);
    const x = sprite(m, 0, true).x, shown = v.shown;
    if (x !== lastX && shown !== lastShown) together++; else if (x !== lastX || shown !== lastShown) apart++;
    lastX = x; lastShown = shown;
  }
  check('after *flip, *sprites waits for the next flip: the sprite moves only in the frame the picture changes', together > 5 && apart === 0, `${together} together, ${apart} apart`);
  stop(m);
}
done();
