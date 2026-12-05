// "With flip" ($64 bit 2, set by *FLIP): the camera and sprite changes of a pass show with that pass's picture, never before it (the owner's
// design, 2026-12-05; before, line 39 could fall between *CAMERA and *FLIP and about 1 frame in 100 showed the new camera over the old picture).
// A loop draws its pass number (as a colour 1-6) into a pixel of the hidden picture, then `*camera p,0: *sprite 0,p,10,0: *flip`; at the end of
// every frame the shown picture's number, the live view offset and the live sprite's x must all be the same pass.   node tests/motion-flip.mjs
"use strict";
import { enter, type, chord, run } from './commands-lib.mjs';
import { checker } from './lib.mjs';
import { fitted } from './motion-lib.mjs';

const { check, done } = checker();
const FRAMES = 1500, PICTURE = 196608, LINE = 128;

// The pass number drawn into the shown picture: the one pixel of column 255 that is not paper (7) or clear, as colour 1-6; 0 if none or several.
function marked(v) {
  let found = 0, n = 0;
  for (let y = 0; y < 192; y++) { const c = v.ram[v.shown * PICTURE + y * LINE + 127] & 15; if (c >= 1 && c <= 6) { found = c; n++; } }
  return n === 1 ? found : 0;
}
{
  const m = fitted(2), v = m.added.video;
  m.video.videoOn = false;
  enter(m, '10 {FOR} p=0 {TO} 199: {INK} p-6*{INT} (p/6)+1: {PLOT} 255,100: {FOR} d=1 {TO} p*3-30*{INT} (p/10): {NEXT} d: *camera p,0: *sprite 0,p,10,0: *flip: {NEXT} p: {GO TO} 10');
  enter(m, '{RUN}', 10);
  let torn = 0, seen = 0, changes = 0, last = -1;
  const six = (x) => x - 6 * Math.floor(x / 6) + 1;
  for (let f = 0; f < FRAMES; f++) {
    m.runFrame();
    const pic = marked(v), x = v.offset.x, r = v.sprite(0, true), sx = r[0] | (r[1] << 8);
    if (!pic || !(r[5] & 1)) continue;
    seen++;
    if (pic !== last) { changes++; last = pic; }
    if (six(x) !== pic || six(sx) !== pic) torn++;
  }
  check(`*camera, *sprite, *flip in a loop, ${FRAMES} frames: the shown picture, the view offset and the live sprite are the same pass in every one of ${seen} frames`, torn === 0 && seen > FRAMES * 0.9 && changes > 100, `${torn} torn of ${seen}, ${changes} changes`);
  check('$64 has bit 2 (with flip) set while the program runs', (v.read(0x64) & 4) === 4, `$64 = ${v.read(0x64)}`);
  // BREAK: the report clears with flip; a typed *camera takes effect at the next frame (typed lines are never held back)
  chord(m, ['CS', 'SPACE']); run(m, 20);
  check('after BREAK: $64 bit 2 is clear', (v.read(0x64) & 4) === 0, `$64 = ${v.read(0x64)}`);
  enter(m, '*camera 5,0');
  m.runFrame(); m.runFrame();
  check('after BREAK: a typed *camera 5,0 is live at the next frame', v.offset.x === 5, `${v.offset.x}`);
}
{
  // A program that ends ("0 OK"): sprites and the camera of the last pass stay, with flip clears, and a typed *camera shows at the next frame.
  const m = fitted(2), v = m.added.video;
  m.video.videoOn = false;
  enter(m, '10 {FOR} p=1 {TO} 4: *camera p,0: *sprite 0,p,10,0: *flip: {NEXT} p');
  enter(m, '{RUN}', 10);
  run(m, 20);
  check('after the program ends ("0 OK"): with flip clear, sprites still shown ($64 bit 0)', (v.read(0x64) & 5) === 1, `$64 = ${v.read(0x64)}`);
  enter(m, '*camera 5,0');
  m.runFrame(); m.runFrame();
  check('after "0 OK": a typed *camera 5,0 is live at the next frame', v.offset.x === 5, `${v.offset.x}`);
  enter(m, '*sprite 0,40,40,0');
  m.runFrame(); m.runFrame();
  check('... and a typed *sprite is too', (v.sprite(0, true)[0]) === 40);
}
done();
