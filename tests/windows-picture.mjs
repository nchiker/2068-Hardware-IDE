// The owner's typed test for step D4 (docs/STEP_D_RUNBOOK.md), with real key presses, checking what the beam shows
// (the frame is read once for each look): in mode 5 a window, text in it, a scroll, a circle that must stay out of the
// window; then *save "big" screen, *mode 0, *load "" screen. *load in mode 0 of a mode-5 picture does what it does for
// modes 1 and 2: it switches to the picture's mode (5), with every window closed (as *mode does).
//                                                                         node tests/windows-picture.mjs
"use strict";
import { readFileSync } from 'node:fs';
import { machine, enter, run, type, chord } from './commands-lib.mjs';
import { ENTER } from './rom-compare/keymap.mjs';
import { toTap } from '../tools/make-tape.mjs';
import { TICKS_PER_VT } from '../core/clock.js';
import { MODES } from '../core/scld2.js';
import { SCREEN_X, SCREEN_Y, FRAME_W } from '../core/raster.js';
import { checker } from './lib.mjs';

const { check, done } = checker();
const rom = new Uint8Array(readFileSync(new URL('../roms/commands.bin', import.meta.url)));
const m = machine(rom, { memory: 'plus-128k', video: 'scld2' });
const v = m.added.video;
function look(machineNow, paper = 7) {
  const video = machineNow.added.video, mode = MODES[video.mode], frame = machineNow.video.frame(), lineRows = frame.height > 240 ? 2 : 1, { rgba } = frame;
  const [r, g, b] = video.colour(paper), want = (0xFF000000 | (b << 16) | (g << 8) | r) >>> 0, cols = mode.width >> 3;
  const cells = new Uint16Array(cols * (mode.height >> 3)), bytes = new Uint8Array(cols * mode.height);   // bytes: every cell's 8 lines
  for (let y = 0; y < mode.height; y++) {
    const at = (SCREEN_Y * lineRows + y) * FRAME_W + SCREEN_X, base = (y >> 3) * cols;
    for (let x = 0; x < mode.width; x++) if (rgba[at + x] !== want) { cells[base + (x >> 3)]++; bytes[(base + (x >> 3)) * 8 + (y & 7)] |= 0x80 >> (x & 7); }
  }
  return { map: () => Buffer.from(bytes.subarray(0, 46 * cols * 8)).toString('hex')   // the top 46 rows: the bottom two carry the report
    , pat: (r0, c) => Buffer.from(bytes.subarray((r0 * cols + c) * 8, (r0 * cols + c) * 8 + 8)).toString('hex'),
    at: (r0, c) => cells[r0 * cols + c], row: (r0, c0, c1) => Array.from({ length: c1 - c0 }, (_, i) => (cells[r0 * cols + c0 + i] ? '#' : '.')).join('') };
}
// Lit cells inside the window's place (columns 40-59, rows 10-29), and anywhere else.
const litIn = (l) => { let n = 0; for (let r = 10; r < 30; r++) for (let c = 40; c < 60; c++) n += l.at(r, c) ? 1 : 0; return n; };
const litAll = (l) => { let n = 0; for (let r = 0; r < 46; r++) for (let c = 0; c < 64; c++) n += l.at(r, c) ? 1 : 0; return n; };

enter(m, '*mode 5');
enter(m, '*window #4,40,10,20,20');
enter(m, '{PRINT} #4;"HELLO"');
enter(m, '*scroll #4,1');
enter(m, '{PRINT} {AT} 5,2;"HELLO"');                     // the same word by plain PRINT, to compare letters with
enter(m, '{CIRCLE} 256,180,150');
enter(m, '{OUT} 39,72: {OUT} 47,1');                      // the video window base ($48) at 1, not 0: *save must put it back to 1
const BASE = 1;
const hello = (l, r0, c0) => [0, 1, 2, 3, 4].map((i) => l.pat(r0, c0 + i)).join();
let l = look(m);
check('mode 5: HELLO was scrolled to the window\'s second row; the circle stays out of the window', l.row(11, 40, 46) === '#####.' && litIn(l) === 5 && litAll(l) > 60,
  `${l.row(11, 40, 46)} inside ${litIn(l)} all ${litAll(l)}`);
const insideBefore = litIn(l), allBefore = litAll(l), mapBefore = l.map();
check('mode 5: the window\'s HELLO has the plain PRINT\'s letters, pixel for pixel; the base is 1', hello(l, 11, 40) === hello(l, 5, 2) && l.pat(11, 40) !== '0'.repeat(16) && v.windowBase === BASE,
  `${hello(l, 11, 40)} | ${hello(l, 5, 2)} base ${v.windowBase}`);

const edges = [];
{
  const signals = m.bus.signals, speaker = signals.speaker;
  let level = -1;
  signals.speaker = (value, tick) => { const bit = (value >> 3) & 1; if (bit !== level) { edges.push(tick / TICKS_PER_VT); level = bit; } speaker(value, tick); };
}
const started = Date.now();
type(m, '*save "big" screen');
chord(m, ENTER);
run(m, 60);
chord(m, ['A']);
for (let last = -1, quiet = 0; quiet < 6 && edges.length < 30e6;) { run(m, 100); if (edges.length === last && edges.length > 100) quiet++; else quiet = 0; last = edges.length; }
console.log(`  mode 5: save took ${((Date.now() - started) / 1000).toFixed(0)} s in Node, ${((edges.at(-1) - edges[0]) / 3528000).toFixed(0)} s of tape`);
// decode the blocks as scld2-tape.mjs does
const d = edges.slice(1).map((t, i) => t - edges[i]), blocks = [];
for (let i = 0; i < d.length;) {
  let pilot = 0;
  while (i < d.length && d[i] > 1900 && d[i] < 2600) { pilot++; i++; }
  if (pilot < 200) { i++; continue; }
  if (!(d[i] < 1000 && d[i + 1] < 1000)) continue;
  i += 2;
  const bytes = []; let acc = 0, n = 0;
  while (i + 1 < d.length && d[i] < 2000 && d[i + 1] < 2000) { acc = (acc << 1) | (d[i] > 1280 ? 1 : 0); i += 2; if (++n === 8) { bytes.push(acc); acc = 0; n = 0; } }
  blocks.push(Uint8Array.from(bytes));
}
check('*save "big" screen in mode 5: 16 blocks (header, colours, 2 of cell records, 12 of picture), the video window base put back to 1',
  blocks.length === 16 && blocks.every((b) => b.reduce((a, x) => a ^ x, 0) === 0) && v.windowBase === BASE, blocks.map((b) => b.length).join(','));

enter(m, '*mode 0');
check('*mode 0 closes the window', v.mode === 0 && v.windowRecord(2)[2] === 0);
check('the tape is inserted', !m.tape.insert(toTap(blocks)));
const t1 = Date.now();
type(m, '*load "" screen');
chord(m, ENTER);
for (let n = 0; n < 60000 && !(v.mode === 5 && m.tape.state !== 'playing'); n += 100) run(m, 100);
run(m, 200);
console.log(`  mode 5: load took ${((Date.now() - t1) / 1000).toFixed(0)} s in Node`);
l = look(m);
const mapAfter = l.map();
check('*load "" screen in mode 0: the mode-5 picture comes back (it switches to mode 5, windows closed): HELLO on row 11, the video window base put back to 1',
  v.mode === 5 && v.windowRecord(2)[2] === 0 && l.row(11, 40, 46) === '#####.' && hello(l, 11, 40) === hello(l, 5, 2) && v.windowBase === BASE,
  `mode ${v.mode} ${l.row(11, 40, 46)} base ${v.windowBase}`);
let differ = 0;
for (let i = 0; i < mapBefore.length; i += 2) if (mapBefore.slice(i, i + 2) !== mapAfter.slice(i, i + 2)) differ++;
check('... and the whole picture is as it was before the save: every pixel of the top 46 rows of cells (the cell map)', mapBefore === mapAfter, `${differ} bytes differ of ${mapBefore.length / 2}`);
done();
