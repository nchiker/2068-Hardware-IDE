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
done();
