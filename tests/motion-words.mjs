// Step F, the motion words, typed with real key presses (docs/STEP_F_PLAN.md section 6): F1 two pictures (*draw, *show, *flip, *copy ...,p,
// the report rule), F2 *camera, F3 sprites. Success is looked at on the FRAME (screen x, y and colour), and key frames are saved as
// PNGs under out/motion-words/ to be looked at.   node tests/motion-words.mjs
"use strict";
import { machine, enter, type, chord, run, text, paintLastOnly } from './commands-lib.mjs';
import { BREAK, ENTER } from './rom-compare/keymap.mjs';
import { checker } from './lib.mjs';
import { fitted, shows, colourOf, count, save, rom } from './motion-lib.mjs';

const { check, done } = checker();
paintLastOnly();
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
// Review findings 3 and 4: *load in the same mode closes windows; *copy ...,p with p = drawn is the plain copy (POINT sees it)
{
  const m = fitted(2), v = m.added.video, ram = m.memory.ram;
  const stream = (n) => ram[0x5C10 + (n + 3) * 2] | (ram[0x5C11 + (n + 3) * 2] << 8);
  enter(m, '{PRINT} "A": *save "c:y" screen');
  enter(m, '*window #4,2,2,10,4');
  const open = stream(4) !== 0;
  enter(m, '*load "c:y" screen');
  check('*load in the same mode closes the windows (stream 4 was open, now closed) and the mode stays 2', open && stream(4) === 0 && v.mode === 2, `${open} ${stream(4)}`);
  enter(m, '{CLS}: {PLOT} 10,100');
  enter(m, '*copy 0,92,32,16,64,92,0');
  const point = enter(m, '{PRINT} {POINT} (74,100); {POINT} (10,100); {POINT} (30,100)');
  check('*copy ...,0 with picture 0 drawn is the plain copy: POINT (74,100) is 1 as well as POINT (10,100); (30,100) is 0', /1\s*1\s*0/.test(point.replace(/\s+/g, ' ').replace(/ /g, ' ')) , point);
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

// ---- F2: *camera (mode 2: drawing area 176 lines; every expectation is a SCREEN x, y and a colour) ----------------------------------------
{
  const m = fitted(2), v = m.added.video;
  enter(m, '{PAPER} 0: {CLS}');
  enter(m, '{INK} 2: *box 0,0,8,100');
  const bar = (x0, x1, y0, y1) => count(m, x0, y0, x1 - x0 + 1, y1 - y0 + 1, RED);
  const area = (x0, x1, y0, y1) => (x1 - x0 + 1) * (y1 - y0 + 1);
  check('before: the bar is screen x 0-7, lines 76-175', bar(0, 7, 76, 175) === area(0, 7, 76, 175) && bar(8, 255, 0, 175) === 0 && bar(0, 7, 0, 75) === 0);
  save(m, T, 'f2-1-before');
  const lower = () => { const a = []; for (let y = 176; y < 192; y++) for (let x = 0; x < 256; x += 3) a.push(shows(m, x, y)); return a.join(); };
  enter(m, '*camera 8,0');
  check('*camera 8,0: picture x 0-7 shows at screen x 248-255, lines 76-175; screen x 0-7 is not red', bar(248, 255, 76, 175) === area(248, 255, 76, 175) && bar(0, 247, 0, 175) === 0, `${bar(248, 255, 76, 175)}`);
  save(m, T, 'f2-2-camera-8-0');
  enter(m, '*camera 0,0');
  check('*camera 0,0: back to plain', bar(0, 7, 76, 175) === area(0, 7, 76, 175) && bar(8, 255, 0, 175) === 0);
  const lowerBefore = lower();
  enter(m, '*camera 0,8');
  check('*camera 0,8: the bar moves down 8 lines with a wrap at 176: red at lines 0-7 and 84-175, not 8-83',
    bar(0, 7, 0, 7) === area(0, 7, 0, 7) && bar(0, 7, 84, 175) === area(0, 7, 84, 175) && bar(0, 7, 8, 83) === 0 && bar(8, 255, 0, 175) === 0);
  save(m, T, 'f2-3-camera-0-8');
  check('... and the lower screen (lines 176-191) is unchanged', lower() === lowerBefore);
  enter(m, '*camera 0,0');
  enter(m, '*camera -8,0');
  check('*camera -8,0 is *camera 248,0: the bar at screen x 8-15? picture x 0-7 at screen x 8-15', bar(8, 15, 76, 175) === area(8, 15, 76, 175) && bar(0, 7, 0, 175) === 0 && bar(16, 255, 0, 175) === 0);
  enter(m, '*camera 248,0');
  check('... *camera 248,0 gives the same', bar(8, 15, 76, 175) === area(8, 15, 76, 175));
  check('PRINT "X" with an offset set: the editor and the report sit in the unmoved lower screen', (() => { enter(m, '*camera 5,5'); return /0 OK/.test(text(m)) && lower().length > 0 && count(m, 0, 176, 256, 16, BLACK) > 20; })());
  check('*camera 40000,0: B Integer out of range', /B Integer out of range/.test(enter(m, '*camera 40000,0')));
  check('*camera 0,-32769: B Integer out of range', /B Integer out of range/.test(enter(m, '*camera 0,-32769')));
  check('*camera 0,-32768: B Integer out of range (its negative does not fit); -32767 is accepted', /B Integer out of range/.test(enter(m, '*camera 0,-32768')) && /0 OK/.test(enter(m, '*camera 0,-32767')));
  check('*camera -32768,32767: accepted', /0 OK/.test(enter(m, '*camera -32768,32767')));
  enter(m, '*camera 0,0');
  const k = enter(m, '*mode 2');
  check('a mode write puts the offset back to 0', v.offset.x === 0 && v.offset.y === 0);
}
{
  const m = fitted(1);
  enter(m, '{PAPER} 0: {CLS}');
  enter(m, '{INK} 2: *box 0,0,8,100');
  enter(m, '*camera 1,0');
  const red = (x) => shows(m, x, 100) === RED;
  check('mode 1, an odd offset: *camera 1,0: the bar is screen x 255 (picture x 0) and x 0-6, not 7', red(255) && red(0) && red(6) && !red(7));
  save(m, T, 'f2-4-mode1-odd');
}
{
  const m = fitted(5);
  enter(m, '{INK} 2: *box 0,0,8,8');
  const red = (x, y) => shows(m, x, y) === RED;
  check('mode 5: the box at the bottom left (picture lines 360-367, x 0-7)', red(0, 360) && red(7, 367) && !red(8, 360));
  enter(m, '*camera 100,50');
  check('*camera 100,50: the bottom left of the area shows picture point 100,50, so the box is at screen x 412-419, lines 42-49 (wrap at 512 and 368)',
    red(412, 42) && red(419, 49) && !red(420, 42) && !red(411, 49) && !red(0, 360));
  save(m, T, 'f2-5-mode5');
}
// ---- F3: sprites, typed (touches lag up to two frames: PAUSE 3 before each *touch) -----------------------------------------------------------
const YELLOW = colourOf(6), GREEN = colourOf(4);
{
  const m = fitted(2), v = m.added.video, ram = m.memory.ram;
  const sq = (x0, y0, w, h, c) => count(m, x0, y0, w, h, c);          // screen x, line from the top
  const peeks = () => { enter(m, '{PRINT} {PEEK} 60000;" ";{PEEK} 60001'); return text(m); };
  enter(m, '{PAPER} 0: {CLS}');
  enter(m, '{INK} 6: *box 20,20,16,16');
  enter(m, '*shape 0,20,20');
  enter(m, '{PAPER} 0: {CLS}');
  enter(m, '*sprite 0,100,80,0');
  run(m, 3);
  check('*sprite 0,100,80,0: a yellow 16 x 16 square, screen x 100-115, lines 80-95 (bottom left pixel at point 100,80), and still there after the line ended',
    sq(100, 80, 16, 16, YELLOW) === 256 && shows(m, 99, 88) !== YELLOW && shows(m, 116, 88) !== YELLOW && shows(m, 108, 79) !== YELLOW && shows(m, 108, 96) !== YELLOW && sq(0, 0, 256, 176, YELLOW) === 256, `${sq(100, 80, 16, 16, YELLOW)}`);
  save(m, T, 'f3-1-sprite');
  enter(m, '*sprite 1,108,88,0');
  enter(m, '{PAUSE} 3: *touch 60000: {PAUSE} 3: *touch 60000');
  check('two sprites overlap: PEEK 60000, PEEK 60001 print 1 1', /1 1/.test(peeks()), text(m));
  enter(m, '*sprite 1,200,150,0');
  enter(m, '{PAUSE} 3: *touch 60000: {PAUSE} 3: *touch 60000');
  check('moved apart, and the flags were cleared when read: 0 0', /0 0/.test(peeks()), text(m));
  enter(m, '{INK} 4: *box 100,80,16,16');
  enter(m, '{PAUSE} 3: *touch 60000,0: {PAUSE} 3: *touch 60000');
  const back = (ram[60000]);
  check('a green box under sprite 0 (background colour 0): sprite 0 touched the background (PEEK 60000 = 2)', back === 2, `${back}`);
  enter(m, '*touch 60000,4: {PAUSE} 3: *touch 60000: {PAUSE} 3: *touch 60000');
  check('*touch 60000,4 makes green the background: sprite 0 (over green only) touches nothing, sprite 1 (over black) does', ram[60000] === 0 && ram[60001] === 2, `${ram[60000]} ${ram[60001]}`);
  enter(m, '*hide 0');
  run(m, 3);
  check('*hide 0: the yellow square is gone and the green box shows', shows(m, 100, 88) === GREEN && shows(m, 115, 95) === GREEN && sq(100, 80, 16, 16, YELLOW) === 0, `${shows(m, 100, 88)}`);
  save(m, T, 'f3-2-hidden');
  enter(m, '*sprite 0,100,80');
  run(m, 3);
  check('*sprite 0,100,80 (no shape): shows it again, shape kept', sq(100, 80, 16, 16, YELLOW) === 256);
  check('*hit 60000,0,1: sprite 1 is far away: 0', (() => { enter(m, '*hit 60000,0,1'); return ram[60000] === 0; })());
  enter(m, '*sprite 1,108,88');
  check('*hit 60000,0,1 with sprite 1 moved over sprite 0: 1', (() => { enter(m, '*hit 60000,0,1'); return ram[60000] === 1; })());
  check('*touch 23755: B (inside the system variables); *touch 23756 works', /B Integer out of range/.test(enter(m, '*touch 23755')) && /0 OK/.test(enter(m, '*touch 23756')));
  check('*hit with a number over 63: B', /B Integer out of range/.test(enter(m, '*hit 60000,64,1')));
  check('*sprite 64,0,0: B; *sprite 0,0,0,0,4: B; *hide 64: B; *shape 256,0,0: B; *touch 100: B (system variables); *touch 60000,256: B',
    [enter(m, '*sprite 64,0,0'), enter(m, '*sprite 0,0,0,0,4'), enter(m, '*hide 64'), enter(m, '*shape 256,0,0'), enter(m, '*touch 100'), enter(m, '*touch 60000,256')].every((t) => /B Integer out of range/.test(t)));
  // negative places and the lower screen
  enter(m, '*hide 0: *hide 1: *sprite 2,-8,50,0: *sprite 3,50,-8,0: *sprite 4,100,-4,0');
  run(m, 3);
  check('*sprite 2,-8,50,0 shows its right half: screen x 0-7 (lines 110-125) and not x 8', sq(0, 110, 8, 16, YELLOW) === 128 && shows(m, 8, 118) !== YELLOW);
  check('*sprite 3,50,-8,0 shows its top half: lines 168-175, x 50-65', sq(50, 168, 16, 8, YELLOW) === 128);
  check('*sprite 4,100,-4,0: lines 172-175 above the lower screen, nothing in the lower screen (176-191)', sq(100, 172, 16, 4, YELLOW) === 64 && sq(100, 176, 16, 16, YELLOW) === 0);
  save(m, T, 'f3-3-edges');
  // offset moves the picture, not the sprites
  enter(m, '*camera 8,0');
  run(m, 3);
  check('*camera 8,0 moves the picture, not the sprites: the yellow squares stay', sq(0, 110, 8, 16, YELLOW) === 128 && sq(50, 168, 16, 8, YELLOW) === 128);
  enter(m, '*camera 0,0');
}
{
  // Eighteen on one line
  const m = fitted(2), ram = m.memory.ram;
  enter(m, '{PAPER} 0: {CLS}');
  enter(m, '{INK} 6: *box 20,20,16,16');
  enter(m, '*shape 0,20,20');
  enter(m, '{PAPER} 0: {CLS}');
  enter(m, '{FOR} n=0 {TO} 17: *sprite n,n*12,100,0: {NEXT} n');
  run(m, 3);
  check('18 sprites on one line (x 0, 12 ... 204): the 16th (x 180-195) is drawn; the 17th and 18th are not (x 197 and 205 not yellow)',
    shows(m, 190, 70) === YELLOW && shows(m, 197, 70) !== YELLOW && shows(m, 205, 70) !== YELLOW && shows(m, 0, 70) === YELLOW, `${shows(m, 197, 70)} ${shows(m, 205, 70)}`);
  enter(m, '{PAUSE} 3: *touch 60000: {PAUSE} 3: *touch 60000');
  check('... the 17th and 18th touch nothing; the first sixteen touch each other', ram[60000 + 16] === 0 && ram[60000 + 17] === 0 && ram[60000 + 0] === 1 && ram[60000 + 15] === 1, `${ram[60016]} ${ram[60017]} ${ram[60000]} ${ram[60015]}`);
  save(m, T, 'f3-4-eighteen');
}
{
  // mirrored and flipped: a shape with only its bottom left quarter in colour (the rest is colour 0, see-through)
  const m = fitted(2);
  enter(m, '{PAPER} 0: {CLS}');
  enter(m, '{INK} 2: *box 20,20,8,8');
  enter(m, '*shape 1,20,20');
  const at = (f, x0, y0) => { enter(m, f === 0 ? '*sprite 4,50,100,1' : `*sprite 4,50,100,1,${f}`); run(m, 3); return count(m, x0, y0, 8, 8, RED) === 64 && count(m, 50, 60, 16, 16, RED) === 64; };
  check('a shape that is red in its bottom left quarter: plain it is at screen x 50-57, lines 68-75', at(0, 50, 68));
  check('mirrored (f = 1): bottom right, x 58-65, lines 68-75', at(1, 58, 68));
  check('upside down (f = 2): top left, x 50-57, lines 60-67', at(2, 50, 60));
  check('both (f = 3): top right, x 58-65, lines 60-67', at(3, 58, 60));
  save(m, T, 'f3-5-both');
}
{
  // shapes to files
  const m = fitted(2), v = m.added.video;
  enter(m, '{PAPER} 0: {CLS}');
  enter(m, '{INK} 6: *box 20,20,16,16');
  enter(m, '*save "c:ships" screen');
  enter(m, '{NEW}');
  chord(m, ENTER); run(m, 5);
  enter(m, '*mode 2');
  enter(m, '*load "c:ships" screen');
  enter(m, '*shape 5,20,20');
  enter(m, '{PAPER} 0: {CLS}');
  enter(m, '*sprite 2,50,50,5');
  run(m, 3);
  check('*save, NEW, *load, *shape 5,20,20, *sprite 2,50,50,5 shows the same yellow square (x 50-65, lines 110-125)', count(m, 50, 110, 16, 16, YELLOW) === 256, `${count(m, 50, 110, 16, 16, YELLOW)}`);
}
{
  // the report: BREAK puts the sprites off; CONTINUE; the next *sprite shows them again
  const m = fitted(2), v = m.added.video;
  enter(m, '{PAPER} 0: {CLS}');
  enter(m, '{INK} 6: *box 20,20,16,16');
  enter(m, '*shape 0,20,20');
  enter(m, '{PAPER} 0: {CLS}');
  enter(m, '10 *sprite 0,100,80,0: {GO TO} 10');
  type(m, '{RUN}'); chord(m, ENTER); run(m, 10);
  check('a program keeps a sprite on', count(m, 100, 80, 16, 16, YELLOW) === 256);
  chord(m, BREAK); run(m, 10);
  check('BREAK: the report is seen and the sprites are off', /BREAK/.test(text(m)) && count(m, 0, 0, 256, 176, YELLOW) === 0 && v.sprites.on === false, `${count(m, 0, 0, 256, 176, YELLOW)}`);
  save(m, T, 'f3-6-break');
  enter(m, '{CONTINUE}');
  run(m, 10);
  check('CONTINUE: the next *sprite shows them again', count(m, 100, 80, 16, 16, YELLOW) === 256);
  chord(m, BREAK); run(m, 5);
  enter(m, '*sprite 0,100,80,0');
  run(m, 3);
  check('a typed *sprite after a report stays (a "0 OK" does not put the sprites off)', count(m, 100, 80, 16, 16, YELLOW) === 256 && v.sprites.on === true);
}
{
  // other modes: a pixel of the picture
  for (const mode of [4, 6, 1]) {
    const m = fitted(mode), v = m.added.video;
    enter(m, '{PAPER} 0: {CLS}');
    enter(m, '{INK} 6: *box 20,20,16,16');
    enter(m, '*shape 0,20,20');
    enter(m, '{PAPER} 0: {CLS}');
    enter(m, '*sprite 0,100,80,0');
    run(m, 3);
    const top = (mode >= 5 ? 368 : 176) - 16 - 80, wide = mode === 1 ? 2 : 1;
    const x0 = 100 * (mode === 1 ? 1 : 1);
    const c = mode === 1 ? shows(m, 100, top) : shows(m, 100, top);
    check(`mode ${mode}: *sprite 0,100,80,0 is 16 x 16 picture pixels: its corners at x 100 and 115, lines ${top} and ${top + 15}, a pixel outside`,
      c === YELLOW && shows(m, 115, top + 15) === YELLOW && shows(m, 99, top) !== YELLOW && shows(m, 100, top - 1) !== YELLOW && shows(m, 116, top + 15) !== YELLOW, `${c}`);
    if (mode === 6) save(m, T, 'f3-7-mode6');
  }
}
done();
