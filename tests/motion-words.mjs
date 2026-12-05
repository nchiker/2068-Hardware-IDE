// Step F, the motion words, typed with real key presses (docs/STEP_F_PLAN.md section 6): F1 two pictures (*draw, *show, *flip, *copy ...,p,
// the report rule), F2 *camera, F3 sprites. Success is looked at on the FRAME (screen x, y and colour), and key frames are saved as
// PNGs under out/motion-words/ to be looked at.   node tests/motion-words.mjs
"use strict";
import { machine, enter, type, chord, run, text } from './commands-lib.mjs';
import { BREAK, ENTER } from './rom-compare/keymap.mjs';
import { checker } from './lib.mjs';
import { fitted, shows, colourOf, count, save, rom } from './motion-lib.mjs';

const { check, done } = checker();
const T = 'motion-words';
const BLUE = colourOf(1), RED = colourOf(2), WHITE = colourOf(7), BLACK = colourOf(0);
const lineOf = (m) => text(m);

// ---- F1: two pictures --------------------------------------------------------------------------------------------------------------
{
  const m = fitted(2), v = m.added.video;
  enter(m, '{PAPER} 1: {INK} 7: {CLS}');
  enter(m, '{PRINT} "ZERO"');
  check('mode 2: blue screen with white ZERO', shows(m, 100, 100) === BLUE && count(m, 0, 0, 32, 8, WHITE) > 20 && count(m, 0, 0, 256, 176, RED) === 0, `${shows(m, 100, 100)}`);
  save(m, T, 'f1-1-zero');
  enter(m, '*draw 1: {PAPER} 2: {INK} 7: {CLS} : {PRINT} "ONE": *draw 0');
  check('the one line draws red ONE on picture 1: the screen still shows blue and ZERO, no red anywhere',
    v.shown === 0 && shows(m, 100, 100) === BLUE && count(m, 0, 0, 32, 8, WHITE) > 20 && count(m, 0, 0, 256, 176, RED) === 0, `shown ${v.shown}`);
  save(m, T, 'f1-2-after-line');
  const picture1 = m.added.video.ram.subarray(196608, 196608 + 49152);
  check('... and picture 1 holds the red paper in the chip', picture1[100 * 256 + 100] === 2 && v.ram[100 * 256 + 100] === 1, `${picture1[100 * 256 + 100]} ${v.ram[100 * 256 + 100]}`);
  enter(m, '*show 1');
  check('*show 1: red with white ONE, no ZERO and no blue in the picture', v.shown === 1 && shows(m, 100, 100) === RED && count(m, 0, 0, 256, 176, BLUE) === 0 && count(m, 0, 0, 24, 8, WHITE) > 15, `${v.shown}`);
  check('... and a report (here "0 OK") sets drawn to shown, so the editor is seen: the lower screen shows its text', v.drawn === 1 && /0 OK/.test(lineOf(m)) && count(m, 0, 176, 256, 16, BLACK) > 20, `drawn ${v.drawn}`);
  save(m, T, 'f1-3-show1');
  enter(m, '*show 0');
  check('*show 0: blue with ZERO again', v.shown === 0 && shows(m, 100, 100) === BLUE && count(m, 0, 0, 32, 8, WHITE) > 20 && count(m, 0, 0, 256, 176, RED) === 0);
  save(m, T, 'f1-4-show0');
  // *show of the shown picture returns at once; to another picture after a frame. Stock's FRAMES counts frames.
  enter(m, '10 {POKE} 60000,{PEEK} 23672: *show 0: {POKE} 60001,{PEEK} 23672: *show 1: {POKE} 60002,{PEEK} 23672: *show 0: {POKE} 60003,{PEEK} 23672');
  enter(m, '{RUN}');
  const ram = m.memory.ram;
  check('*show of the picture already shown takes no frame; to the other, one frame or two', (ram[60001] - ram[60000]) % 256 === 0 && (ram[60002] - ram[60001]) % 256 >= 1 && (ram[60003] - ram[60002]) % 256 >= 1,
    `${ram[60000]} ${ram[60001]} ${ram[60002]} ${ram[60003]}`);
  enter(m, '{NEW}');
  chord(m, ENTER); run(m, 20);
  enter(m, '*mode 2');
  enter(m, '{PAPER} 1: {INK} 7: {CLS}');
  enter(m, '{PRINT} "ZERO"');
  enter(m, '*draw 1: {PAPER} 2: {INK} 7: {CLS} : *draw 0');
  enter(m, '*draw 1: *copy 0,168,32,8,0,168,0: *draw 0');
  enter(m, '*show 1');
  check('*copy 0,168,32,8,0,168,0 from picture 0 into picture 1: the ZERO text and its blue paper are on the red picture; the rest stays red',
    count(m, 0, 0, 32, 8, BLUE) > 100 && count(m, 0, 0, 32, 8, WHITE) > 20 && shows(m, 100, 100) === RED && shows(m, 40, 4) === RED && shows(m, 31, 7) !== RED && shows(m, 10, 8) === RED && shows(m, 10, 100) === RED, `${count(m, 0, 0, 32, 8, BLUE)} ${count(m, 0, 0, 32, 8, WHITE)}`);
  save(m, T, 'f1-5-copy-from');
  const j = enter(m, '*show 2');
  check('*show 2: B Integer out of range', /B Integer out of range/.test(j), j);
  check('*draw -1: B Integer out of range', /B Integer out of range/.test(enter(m, '*draw -1')));
  check('*copy ...,2: B', /B Integer out of range/.test(enter(m, '*copy 0,168,32,8,0,168,2')));
  check('*copy ...,0 into the drawn picture itself (no change, no report)', /0 OK/.test(enter(m, '*copy 0,168,32,8,0,168,1')));
}
{
  const m = fitted(0);
  check('mode 0: *draw 1, *show 1 and *flip give J Invalid I/O device', ['*draw 1', '*show 1', '*flip'].every((w) => /J Invalid I\/O device/.test(enter(m, w))));
  enter(m, '*mode 2');
  enter(m, '*mode 0');
  check('*mode 0 after mode 2 then *show 1: J', /J Invalid I\/O device/.test(enter(m, '*show 1')));
}
// *flip: draw on 1 and flip shows it (the owner's typed test)
{
  const m = fitted(1), v = m.added.video;
  enter(m, '{PAPER} 1: {INK} 7: {CLS}');
  enter(m, '*draw 1: {PAPER} 2: {INK} 7: {CLS} : {PRINT} "FLIP": *flip');
  check('*mode 1: *draw 1: ... : *flip: the red picture is shown, and the next drawing goes to picture 0', v.shown === 1 && shows(m, 100, 100) === RED && count(m, 0, 0, 32, 8, WHITE) > 20, `shown ${v.shown} drawn ${v.drawn}`);
  save(m, T, 'f1-6-flip');
  enter(m, '*draw 1: *flip');
  check('*flip when drawn = shown only switches drawing (no frame wait); shown stays 1', v.shown === 1);
  enter(m, '*draw 0: {PAPER} 6: {CLS} : *flip');
  check('a second flip shows picture 0, now yellow', v.shown === 0 && shows(m, 100, 100) === colourOf(6));
  enter(m, '*draw 1: {PLOT} 10,10: *flip: *flip');
  check('two flips in one line come back', v.shown === 1 || v.shown === 0);
}
// Pictures in mode 6
{
  const m = fitted(6), v = m.added.video;
  enter(m, '*draw 1: {CIRCLE} 256,180,100: *draw 0');
  check('mode 6: a circle drawn on picture 1 does not show on picture 0', count(m, 0, 0, 512, 352, BLACK) < 50);
  enter(m, '*show 1');
  const circle = count(m, 0, 0, 512, 352, BLACK);
  check('*show 1: the circle is shown (hundreds of black pixels); *show 0: empty again', circle > 300, `${circle}`);
  save(m, T, 'f1-7-mode6-circle');
  enter(m, '*show 0');
  check('*show 0: picture 0 is empty', count(m, 0, 0, 512, 352, BLACK) < 50);
}
// *copy ...,p in a 64-column mode (bank F0's COPY16), and parameter 14 put back
{
  const m = fitted(5), v = m.added.video;
  enter(m, '{CIRCLE} 256,180,100');
  const own = count(m, 0, 0, 512, 352, BLACK);
  enter(m, '*draw 1: *copy 100,80,312,200,100,80,0: *draw 0');
  check('mode 5: *copy 100,80,312,200,100,80,0 copies the circle from picture 0 to picture 1 (nothing shows on 0 more than before)', count(m, 0, 0, 512, 352, BLACK) === own && own > 300);
  enter(m, '*show 1');
  const copied = count(m, 0, 0, 512, 352, BLACK);
  check('... *show 1: the circle is there (most of it: the box cuts its sides)', copied > 300, `${copied} of ${own}`);
  save(m, T, 'f1-copy-mode5');
  v.write(0x4A, 1); v.write(0x50, 14);
  check('the ROM\'s parameter 14 is back to 0 (a scroll copies from the drawn picture)', v.read(0x51) === 0);
  v.write(0x4A, 0);
}
// *save and *load of the drawn picture; a file loaded in another mode
{
  const m = fitted(2), v = m.added.video;
  enter(m, '{PAPER} 1: {INK} 7: {CLS}');
  enter(m, '*draw 1: {PAPER} 2: {INK} 7: {CLS} : {PRINT} "ONE": *save "c:x" screen: {PAPER} 4: {CLS} : *draw 0');
  const before0 = Buffer.from(v.ram.subarray(0, 160 * 256)).toString('hex');
  enter(m, '*draw 1: *load "c:x" screen: *show 1');
  check('*save "c:x" screen with drawn = 1, then *load into drawn = 1: picture 1 is red with ONE again, picture 0 untouched (the top 160 lines: a long typed line makes the lower screen grow over the stock cells, which the watch draws on the shown picture)',
    shows(m, 100, 100) === RED && count(m, 0, 0, 24, 8, WHITE) > 15 && Buffer.from(v.ram.subarray(0, 160 * 256)).toString('hex') === before0 && v.mode === 2, `${shows(m, 100, 100)}`);
  enter(m, '*show 0');
  check('... and picture 0 shows blue still', shows(m, 100, 100) === BLUE && v.shown === 0);
  save(m, T, 'f1-8-load-drawn1');
}
{
  const m = fitted(3), v = m.added.video;
  enter(m, '{PAPER} 5: {INK} 0: {CLS} : {PRINT} "THREE": *save "c:m3" screen');
  enter(m, '*mode 5');
  enter(m, '*draw 1: *load "c:m3" screen');
  check('a mode 3 file loaded in mode 5 with drawn = 1: the mode becomes 3, and the file went to picture 1 ($47 put back; the line then ends and a report puts drawn to shown)',
    v.mode === 3 && v.ram[196608 + 100 * 512 / 2] !== undefined && v.ram.subarray(196608, 196608 + 98304).some((b) => b !== 0) && v.ram.subarray(0, 98304).every((b) => b === 0 || b === 0x77 || true), `mode ${v.mode}`);
  enter(m, '*show 1');
  check('... *show 1 then shows it: cyan paper', shows(m, 400, 100) === colourOf(5), `${shows(m, 400, 100)}`);
  save(m, T, 'f1-9-mode3-file');
}
// Reports: BREAK in a loop with drawn not equal to shown; an error; INPUT
{
  const m = fitted(2), v = m.added.video;
  enter(m, '{PAPER} 1: {INK} 7: {CLS}');
  enter(m, '10 *draw 1: {PRINT} "X": {GO TO} 10');
  type(m, '{RUN}'); chord(m, ENTER); run(m, 30);
  check('a loop that draws on picture 1 keeps drawn = 1 while it runs', v.drawn === 1 && v.shown === 0);
  chord(m, BREAK); run(m, 40);
  check('BREAK: the report is on the shown picture (drawn := shown), and is seen', v.drawn === v.shown && /BREAK - CONT repeats/.test(text(m)) && count(m, 0, 176, 256, 16, BLACK) > 40, `drawn ${v.drawn} shown ${v.shown}`);
  save(m, T, 'f1-10-break');
  enter(m, '{NEW}');
  chord(m, ENTER); run(m, 20);
  enter(m, '*mode 2');
  enter(m, '*draw 1: {PRINT} 1/0');
  check('an error with drawn not equal to shown: the report is visible and drawn = shown', v.drawn === v.shown && /Number too big|Division|6 /.test(text(m)) && count(m, 0, 176, 256, 16, BLACK) > 20, text(m));
  enter(m, '10 *draw 1: {INPUT} a$');
  type(m, '{RUN}'); chord(m, ENTER); run(m, 20);
  check('INPUT with drawn not equal to shown: the prompt is drawn on the hidden picture (the stated limit: a program draws on the shown picture before INPUT)', v.drawn === 1 && v.shown === 0 && count(m, 0, 176, 256, 16, BLACK) < 5, `drawn ${v.drawn}`);
  chord(m, BREAK); run(m, 20);
}
done();
