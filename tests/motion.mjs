// Step F4: the demo "Motion" (demos/commands-motion.tap), loaded with LOAD "" and played with real keys. Looked at frame by frame: the gauge
// in the top left (drawn each frame on the hidden picture, shown by *FLIP) is whole in every frame; the score line in the lower screen
// does not move when the camera does; Q A O P move the ship; a mine scores; the wall ends the game; BREAK leaves a report.   node tests/motion.mjs
"use strict";
import { readFileSync } from 'node:fs';
import { loadTape, run, text, chord, hold, release, enter, type } from './commands-lib.mjs';
import { BREAK, ENTER } from './rom-compare/keymap.mjs';
import { basicTape, MOTION_DEMO } from '../demos/basic-tape.mjs';
import { rom, save, count, shows, colourOf } from './motion-lib.mjs';
import { checker } from './lib.mjs';

const { check, done } = checker();
const T = 'motion';
const BLACK = colourOf(0), BLUE = colourOf(1), YELLOW = colourOf(6);
const shipped = readFileSync(new URL('../demos/commands-motion.tap', import.meta.url));
check('commands-motion: the shipped tape is the one the source makes', shipped.equals(Buffer.from(basicTape('motion', MOTION_DEMO, null))));

// Left alone for 2,000 frames (no key): it keeps running. The gauge's swing once went to -2 and *BOX stopped it with B at about frame 900.
{
  const idle = loadTape(rom, new Uint8Array(shipped), { memory: 'plus-128k', video: 'scld2' }), iv = idle.added.video;
  for (let i = 0; i < 3000 && !(iv.sprites.on && iv.sprites.list.length === 4); i++) run(idle, 1);
  let report = '';
  for (let f = 0; f < 2000 && !report; f += 50) { run(idle, 50); if (/, \d+:\d+/.test(text(idle))) report = text(idle); }
  check('left alone for 2,000 frames the demo keeps running (no report, sprites on)', !report && iv.sprites.on, report.slice(-60));
}
const m = loadTape(rom, new Uint8Array(shipped), { memory: 'plus-128k', video: 'scld2' }), v = m.added.video;
for (let i = 0; i < 3000 && !(v.sprites.on && v.sprites.list.length === 4); i++) run(m, 1);
check('the demo loads by itself (LOAD "" ENTER), draws and shows four sprites in mode 2', v.mode === 2 && v.sprites.list.join() === '0,1,2,3', `${v.mode} ${v.sprites.list}`);
run(m, 20);
save(m, T, 'a-start');

// The ship: where the yellow pixels of the game area are (lines 30-170; the gauge is above them).
const ship = () => { const f = m.video.frame(); let x0 = 999, y1 = 0, n = 0; for (let y = 30; y < 170; y++) for (let x = 0; x < 256; x++) if (shows(m, x, y) === YELLOW) { n++; if (x < x0) x0 = x; if (y > y1) y1 = y; } return { x0, y1, n }; };
// The gauge: screen x 0-59, lines 2-27, is whole (no black in it); the strip to its right (x 60-119, lines 0-29) is clear.
const gauge = () => count(m, 0, 2, 60, 26, BLACK) === 0 && count(m, 0, 2, 60, 26, BLUE) > 600 && count(m, 62, 0, 58, 30, BLACK) === 58 * 30;
let whole = 0, flips = 0, last = v.shown, cameras = new Set(), bandRows = new Set();
const band = () => { let h = ''; for (let y = 176; y < 184; y++) for (let x = 0; x < 40; x++) h += shows(m, x, y) === BLACK ? '0' : '1'; return h; };
for (let f = 0; f < 120; f++) {
  run(m, 1);
  if (gauge()) whole++;
  if (v.shown !== last) { flips++; last = v.shown; }
  cameras.add(v.offset.x);
  bandRows.add(band());
}
// Not every one: *CAMERA and *FLIP are two writes, and when line 39 falls between them one frame shows the new camera over the old picture (the box
// is two columns off; seen at about 1 frame in 100 once the statements got cheaper in step G; the demo remake must close it). A cleared frame is far worse.
check('120 frames of the loop: the gauge is whole (blue box, no cleared frame, the strip beside it clear) in all but the odd frame where the camera and the flip are a frame apart', whole >= 114, `${whole} of 120`);
check('... the pictures flip while it runs, and the camera sways the ground (several offsets seen)', flips > 5 && cameras.size > 4, `${flips} flips, ${cameras.size} offsets`);
check('... the score line in the lower screen does not move with the camera (the same pixels in every frame, the number aside)', bandRows.size <= 3, `${bandRows.size}`);
save(m, T, 'b-running');

// Q A O P
const before = ship();
hold(m, ['P']); for (let f = 0; f < 150; f++) run(m, 1); release(m); run(m, 10);
const after = ship();
check('holding P moves the ship to the right', after.x0 > before.x0 + 12 && after.n > 100, `${before.x0} -> ${after.x0}`);
save(m, T, 'c-moved');
const high = ship().y1; hold(m, ['A']); for (let f = 0; f < 60; f++) run(m, 1); release(m); run(m, 10);
check('holding A moves the ship down the screen', ship().y1 > high + 6 && ship().n > 100, `${high} -> ${ship().y1}`);

// A mine on the ship: BREAK, put mine 1 on it, go on: the score goes up
const scoreOf = () => Number(/SCORE (\d+)/.exec(text(m).replace(/ \| /g, ' '))?.[1] ?? NaN);
chord(m, BREAK); run(m, 12);
check('BREAK in the loop leaves a visible report and the sprites are off', /BREAK/.test(text(m)) && v.sprites.on === false && count(m, 0, 30, 256, 140, YELLOW) === 0, text(m));
save(m, T, 'd-break');
const s0 = scoreOf();
for (const line of ['{LET} s=0: {LET} n=1: {LET} a(1)=x', '{LET} b(1)=y: {LET} a(2)=0', '{LET} a(3)=0: {GO TO} 110']) enter(m, line, 60);   // short lines: a long one grows the lower screen over the wall (stock)
run(m, 60);
check('a mine put on the ship scores: the number on the lower screen goes up', scoreOf() >= 1, `${s0} -> ${scoreOf()} ${text(m)}`);
check('the wall is still there in the picture shown (short typed lines do not blank it)', count(m, 0, 168, 256, 8, colourOf(4)) + count(m, 0, 168, 256, 8, colourOf(5)) > 1500, `${count(m, 0, 168, 256, 8, colourOf(4))}`);
save(m, T, 'e-score');

// The wall
chord(m, BREAK); run(m, 12);
enter(m, '{LET} y=0: {GO TO} 110', 60);
let crashed = false;
for (let f = 0; f < 400 && !/STOP statement/.test(text(m)); f++) { run(m, 1); if (/CRASHED INTO THE WALL/.test(text(m).replace(/ \| /g, ''))) { if (!crashed) save(m, T, 'f-crashed'); crashed = true; } }
run(m, 10);
check('the ship on the wall ends the game: CRASHED INTO THE WALL is shown', crashed);
check('... it stopped: STOP statement, sprites off', /STOP statement/.test(text(m)) && v.sprites.on === false, text(m));
save(m, T, 'f-crash');
done();
