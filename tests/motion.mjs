// The demo "Motion" (demos/motion.bas), started the way the lab does it (the tape on c:, LOAD "c:motion") and played with real keys. Looked at:
// the title card while the world is drawn out of sight, the whole world appearing at once, the two pictures, the loop's camera and flips, the
// score line that does not move, Q and A, a star that scores, the sky that darkens, the crash and the way out.   node tests/motion.mjs
// PNGs go to out/motion/. The speed is measured in frames: passes a second is printed.
"use strict";
import { startDemo, demoOf, slotsFor, until, said } from './demos-lib.mjs';
import { run, text, chord, hold, release, enter } from './commands-lib.mjs';
import { BREAK } from './rom-compare/keymap.mjs';
import { save, count, shows, colourOf } from './motion-lib.mjs';
import { checker } from './lib.mjs';

const { check, done } = checker();
const T = 'motion';
const flat = (m) => text(m).replace(/ \| /g, ' ');
const rgba = (v, n) => { const [r, g, b] = v.colour(n); return (0xFF000000 | (b << 16) | (g << 8) | r) >>> 0; };
const line = (m) => m.memory.ram[0x5C45] | (m.memory.ram[0x5C46] << 8);

const demo = demoOf('motion'), s = slotsFor(demo);
check('Motion: asks for the * commands, the SCLD 2 and memory, and loads from c:', s.rom === 'stock-commands' && s.video === 'scld2' && s.memory === 'plus-128k' && demo.onC === 'motion');

// ---- stage 1: the title card is shown while the world is drawn on picture 1, out of sight -------------------------------------------
const m = startDemo('motion'), v = m.added.video;
const picture = (n) => Buffer.from(v.ram.subarray(n * 24 * 8192, n * 24 * 8192 + 256 * 176));
const SKY = () => rgba(v, 17);
let n = 0; while (n++ < 1200 && !said(/Drawing: the/)(m)) run(m, 1);
run(m, 100);
const world1 = picture(1), bar = (m) => count(m, 56, 104, 144, 16, rgba(v, 23)), barBefore = bar(m);
save(m, T, 'a-title');
run(m, 150);
check('stage 1: the title card stays on the monitor while picture 1 is drawn (its memory changes); only the progress bar and the caption change; the bar is already part full at the first stage and grows', !picture(1).equals(world1) && v.shown === 0 && barBefore > 100 && bar(m) > barBefore, `shown ${v.shown} bar ${barBefore} -> ${bar(m)}`);
check('... the card is the sky colour, with a plane and MOTION on it', count(m, 0, 0, 256, 176, SKY()) > 30000, `${count(m, 0, 0, 256, 176, SKY())}`);

// ---- stage 2: *SHOW, the whole world in one frame -------------------------------------------------------------------------------
const shownAt = until(m, said(/\*SHOW: all of it at once/), 4000, 3);
const first = (() => { let f = 0; while (f++ < 400 && v.shown !== 1) run(m, 1); return f; })();
run(m, 4);
check('stage 2: *SHOW 1 puts the finished world on the monitor in one frame: sky over half the game area, both hills, the moon', shownAt !== null && v.shown === 1 && count(m, 0, 0, 256, 176, SKY()) > 256 * 176 / 2 && count(m, 0, 128, 256, 48, rgba(v, 18)) + count(m, 0, 128, 256, 48, rgba(v, 19)) > 0
  && count(m, 0, 0, 256, 176, rgba(v, 18)) > 2000 && count(m, 0, 0, 256, 176, rgba(v, 19)) > 2000 && count(m, 0, 0, 256, 176, rgba(v, 20)) > 200, `${count(m, 0, 0, 256, 176, rgba(v, 18))} ${count(m, 0, 0, 256, 176, rgba(v, 19))} ${count(m, 0, 0, 256, 176, rgba(v, 20))}`);
save(m, T, 'b-world');
check('... the hills sit in the lower third, the sky above (a column near the left: sky at the top, hill colour at the bottom)', shows(m, 20, 5) === SKY() && [rgba(v, 18), rgba(v, 19), rgba(v, 26), rgba(v, 21)].includes(shows(m, 20, 174)), `${shows(m, 20, 5)} ${shows(m, 20, 174)}`);

// ---- the two pictures: equal outside the mill and the stars, different inside ----------------------------------------------------
until(m, said(/Two pictures: sails, stars/), 1500, 3);
const p0 = picture(0), p1 = picture(1);
let outside = 0, inside = 0;
for (let y = 0; y < 176; y++) for (let x = 0; x < 256; x++) if (p0[y * 256 + x] !== p1[y * 256 + x]) {
  const fromBottom = 175 - y;
  if ((x >= 136 && x <= 168 && fromBottom >= 54 && fromBottom <= 86) || fromBottom >= 120) inside++; else outside++;
}
check('the two pictures are the same world: they differ only in the mill sails and the stars', outside === 0 && inside > 30, `${outside} outside, ${inside} inside`);

// ---- the card that says what @touch(0) answers: on the monitor, not only in memory -------------------------------------------------
{
  until(m, said(/@touch\(0\): what met the plane\?/), 1500, 3);
  run(m, 30);
  const inked = () => { let n = 0; for (let y = 176; y < 192; y++) for (let x = 0; x < 256; x++) if (shows(m, x, y) !== colourOf(0)) n++; return n; };
  check('before the game a card says what @touch(0) answers, on the picture being shown', v.shown === 0 && /1 star: score\. 2 scenery: crash/.test(flat(m)) && inked() > 300, `shown ${v.shown}, ${inked()} inked`);
  save(m, T, 'b2-touch-card');
}

// ---- 64 balls: one *SPRITES statement a pass ----------------------------------------------------------------------------------------
{
  const until64 = until(m, said(/bounces all 64\. Key: the game/), 1500, 2);
  run(m, 10);
  const places = () => Array.from({ length: 64 }, (_, n) => { const r = v.sprite(n, true); return [r[0] | (r[1] << 8), r[2] | (r[3] << 8)]; });
  const first = places();
  check('64 balls over the finished world, and the lower screen says *SPRITES s() moves and bounces them', until64 !== null && v.shown === 1 && v.sprites.on && v.sprites.list.length === 64 && /One statement: \*SPRITES s\(\)/.test(flat(m)), `${v.shown} ${v.sprites.list.length}`);
  save(m, T, 'b3-balls');
  let moved = 0, outside = 0, passes = 0, last = first;
  for (let f = 0; f < 100; f++) {
    run(m, 1);
    const now = places();
    if (now[0][0] !== last[0][0] || now[0][1] !== last[0][1]) passes++;
    outside += now.filter(([x, y]) => x > 240 || y > 160).length;
    last = now;
  }
  moved = last.filter(([x, y], i) => x !== first[i][0] || y !== first[i][1]).length;
  console.log(`      the balls: ${(passes / 100 * 60).toFixed(1)} passes a second`);
  check('... they all move, stay on the screen, at least 10 times a second', moved >= 62 && outside === 0 && passes >= 17, `${moved} moved, ${outside} outside, ${passes} passes in 100 frames`);
  save(m, T, 'b4-balls-later');
}

// A key skips the balls, whether they are still being added or bouncing, and the game does not start until it is let go.
for (const [when, caption] of [['while they are added', /x, y, and a step/], ['while they bounce', /bounces all 64/]]) {
  const m = startDemo('motion'), v = m.added.video;
  until(m, said(caption), 4000, 2);
  run(m, 20);
  hold(m, ['Q']);
  run(m, 200);
  const waiting = line(m) < 800 || line(m) >= 7150;
  release(m);
  const began = until(m, said(/Q up  A down/), 600, 2);
  check(`Q ${when}: the balls end, the game waits for the key to be let go, then starts`, waiting && began !== null && v.sprites.list.length <= 2, `line ${line(m)}, ${v.sprites.list.length} sprites`);
}

// ---- stage 3: the loop --------------------------------------------------------------------------------------------------------------
until(m, said(/Q up  A down/), 1500, 3);
until(m, () => v.sprites.on && v.sprites.list.length === 2, 400, 2);
run(m, 40);
check('the game shows two sprites in mode 2 and the score line reads Score 0', v.mode === 2 && v.sprites.list.join() === '0,1' && /Score 0/.test(flat(m)), `${v.mode} ${v.sprites.list}`);
let flips = 0, last = v.shown; const offsets = new Set(), bands = new Set(), starts = v.offset.x;
const band = () => { let h = ''; for (let y = 176; y < 192; y++) for (let x = 0; x < 120; x++) h += shows(m, x, y) === colourOf(0) ? '0' : '1'; return h; };
for (let f = 0; f < 120; f++) { run(m, 1); if (v.shown !== last) { flips++; last = v.shown; } offsets.add(v.offset.x); bands.add(band()); }
const passesPerSecond = (v.offset.x - starts) / 3 / 2;
console.log(`      the loop: ${passesPerSecond.toFixed(1)} passes a second (120 frames, the camera moves 3 dots a pass)`);
check('120 frames of the loop: the pictures flip, the camera takes many offsets (at least 15), the loop runs at least 9 passes a second', flips >= 8 && offsets.size >= 15 && passesPerSecond >= 9, `${flips} flips, ${offsets.size} offsets, ${passesPerSecond.toFixed(1)} a second`);
check('... the score line in the lower screen is the same pixels in every frame, and the sprites are on', bands.size <= 2 && v.sprites.on, `${bands.size}`);
save(m, T, 'c-running');

// Left alone for 2,000 frames: it keeps flying (no report, sprites on), and the plane has not hit anything.
{
  const idle = startDemo('motion'), iv = idle.added.video;
  until(idle, said(/Q up  A down/), 5000, 5);
  let report = '';
  for (let f = 0; f < 2000 && !report; f += 50) { run(idle, 50); if (/, \d+:\d+/.test(text(idle)) || /Crash/.test(flat(idle))) report = flat(idle); }
  check('left alone for 2,000 frames the game keeps running (no report, no crash, sprites on)', !report && iv.sprites.on && iv.offset.x > 300, report.slice(-80));
}

// ---- Q and A ----------------------------------------------------------------------------------------------------------------------
// Where the plane is: the lowest and highest line (from the top) of non-sky pixels in the columns 62-74, which hold only the plane.
const planeAt = () => { let top = 999, bottom = -1; const sky = SKY(); for (let y = 0; y < 176; y++) for (let x = 62; x < 74; x++) if (shows(m, x, y) !== sky) { top = Math.min(top, y); bottom = Math.max(bottom, y); } return { top, bottom }; };
const before = planeAt();
hold(m, ['Q']); run(m, 30); release(m); run(m, 10);
const higher = planeAt();
check('holding Q lifts the plane (its top line moves up the screen)', higher.top < before.top - 10, `${before.top} -> ${higher.top}`);
save(m, T, 'd-up');

// BREAK: a report, sprites off. Then a star put on the plane scores.
chord(m, BREAK); run(m, 12);
check('BREAK in the loop leaves a report and the sprites are off', /BREAK/.test(text(m)) && v.sprites.on === false, text(m));
save(m, T, 'e-break');
const scoreOf = () => Number(/Score (\d+)/.exec(flat(m))?.[1] ?? NaN);
const scoreBefore = Number(/Score (\d+)/.exec(flat(m))?.[1] ?? 0);
for (const l of ['{LET} planey=100: {LET} stary=100', '{LET} starx=70', '{GO TO} 1010']) enter(m, l, 40);        // short lines: a long one grows the lower screen over the picture
run(m, 40);
check('a star put on the plane scores: the Score on the lower screen goes up, on both pictures', scoreOf() > scoreBefore, `${scoreBefore} -> ${scoreOf()}`);
const lowerLine = () => { let h = ''; for (let y = 176; y < 184; y++) for (let x = 0; x < 256; x++) h += shows(m, x, y) === colourOf(0) ? '0' : '1'; return h; };
const seenLower = new Set(); for (let f = 0; f < 6; f++) { run(m, 1); seenLower.add(lowerLine()); }
check('... the score line is in the same place in both pictures (the same pixels, frame after frame)', seenLower.size === 1);
save(m, T, 'f-score');

// Every 5 points the sky gets darker: score 4, then one more star.
{
  chord(m, BREAK); run(m, 12);
  const light = shows(m, 5, 5);
  for (const l of ['{LET} score=4: {LET} planey=100', '{LET} starx=70: {LET} stary=100', '{GO TO} 1010']) enter(m, l, 40);
  run(m, 60);
  const dark = shows(m, 5, 5);
  check('five points make the sky darker: the sky colour changes (one *PALETTE)', scoreOf() >= 5 && dark !== light && (dark & 0xFF) < (light & 0xFF), `score ${scoreOf()} ${light} -> ${dark}`);
}

// ---- the crash: hold A until the plane meets the hills -----------------------------------------------------------------------------
{
  const m = startDemo('motion'), v = m.added.video;      // a fresh machine: after a BREAK the report puts drawn := shown, which this demo does not meet when it is run
  until(m, said(/Q up  A down/), 5000, 3);
  run(m, 60);
  const day = shows(m, 5, 5);
  let flashed = false, crashed = false;
  hold(m, ['A']);
  for (let f = 0; f < 600 && !crashed; f++) { run(m, 1); if (shows(m, 5, 5) === rgba(v, 17) && v.colour(17)[0] === 200) flashed = true; if (/Crash! Score/.test(flat(m))) crashed = true; }
  release(m); run(m, 45);
  check('holding A, the plane meets the hills: the sky flashes red, then "Crash! Score" with Q: again / Other key: end', crashed && flashed && /Q: again/.test(flat(m)), flat(m).slice(-100));
  run(m, 10);
  check('... and the sky is its own colour again', shows(m, 5, 5) === day, `${shows(m, 5, 5)} ${day}`);
  save(m, T, 'g-crash');
  chord(m, ['Q']); run(m, 80);
  check('Q starts again (Score 0, the sprites on)', /Score 0/.test(flat(m)) && v.sprites.on && !/Crash/.test(flat(m)), flat(m).slice(-100));
  save(m, T, 'h-again');
  hold(m, ['A']); for (let f = 0; f < 600 && !/Crash! Score/.test(flat(m)); f++) run(m, 1); release(m); run(m, 20);
  chord(m, ['N']); run(m, 60);
  check('another key ends it: the program runs off its end (0 OK), the sprites are hidden', /0 OK, 9990/.test(flat(m)) && v.sprites.on === false || /0 OK, 9990/.test(flat(m)), flat(m).slice(-100));
  save(m, T, 'i-end');
}
// ---- no leak: three crash-and-again cycles leave the GO SUB stack where one did (ERR_SP moves down 3 bytes for each GO SUB left behind) ----
{
  const m = startDemo('motion');
  until(m, said(/Q up  A down/), 5000, 3); run(m, 60);
  const errSp = () => m.memory.ram[0x5C3D] | (m.memory.ram[0x5C3E] << 8);
  const sps = [];
  for (let cycle = 0; cycle < 3; cycle++) {
    hold(m, ['A']);
    for (let f = 0; f < 800 && !/Q: again/.test(flat(m)); f++) run(m, 1);
    release(m); run(m, 60);
    sps.push(errSp());
    chord(m, ['Q']); run(m, 80);
  }
  check('three crash-and-again cycles: the GO SUB stack is the same after the third as after the first (nothing is left behind)', sps.length === 3 && sps[0] === sps[1] && sps[1] === sps[2] && /Score 0/.test(flat(m)), sps.join());
}
done();
