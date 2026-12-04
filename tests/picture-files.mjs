// Step E4: pictures to storage. *save "c:name" screen and *load "c:name" screen in modes 1-6, through bank F1's tapecall switch (the command
// hardware's byte 2) and bank 3's PICOPEN/PICOUT/PICIN. The owner's typed test first, real keys, what the beam shows (the frame is read once for each look).
// docs/STEP_E_PLAN.md section 6 (E4).                                                      node tests/picture-files.mjs
"use strict";
import { readFileSync } from 'node:fs';
import { PRESETS, machineFor } from '../core/config.js';
import { machine, enter, run, type, chord, hold, release, text, videoRom } from './commands-lib.mjs';
import { ENTER } from './rom-compare/keymap.mjs';
import { MODES } from '../core/scld2.js';
import { SCREEN_X, SCREEN_Y, FRAME_W } from '../core/raster.js';
import { TICKS_PER_VT } from '../core/clock.js';
import { homeRom, exRom, checker } from './lib.mjs';

const { check, done } = checker();
const rom = new Uint8Array(readFileSync(new URL('../roms/commands.bin', import.meta.url)));
const SLOTS = { memory: 'plus-128k', video: 'scld2' };
const fresh = () => machine(rom, SLOTS);
const host = (m) => m.added.storage.host;
const idle = (m) => m.added.storage.handles.every((h) => h.state === 'closed' || h.state === undefined || h.state === 'free');
function look(m, paper = 7) {
  const video = m.added.video, mode = MODES[video.mode], frame = m.video.frame(), lineRows = frame.height > 240 ? 2 : 1, { rgba } = frame;
  const [r, g, b] = video.colour(paper), want = (0xFF000000 | (b << 16) | (g << 8) | r) >>> 0, cols = mode.width >> 3;
  const bytes = new Uint8Array(cols * mode.height);
  let lit = 0;
  for (let y = 0; y < mode.height; y++) {
    const at = (SCREEN_Y * lineRows + y) * FRAME_W + SCREEN_X, base = (y >> 3) * cols;
    for (let x = 0; x < mode.width; x++) if (rgba[at + x] !== want) { bytes[(base + (x >> 3)) * 8 + (y & 7)] |= 0x80 >> (x & 7); lit++; }
  }
  const rows = Math.min((mode.height >> 3) - 2, 46) * cols * 8;   // the bottom two rows of cells carry the report
  return { map: Buffer.from(bytes.subarray(0, rows)).toString('hex'), lit };
}
function blocks(file) {
  const list = [];
  for (let i = 0; i + 2 <= file.length;) { const n = file[i] | (file[i + 1] << 8); list.push(file.subarray(i + 2, i + 2 + n)); i += 2 + n; }
  return list;
}
const xor = (b) => b.reduce((x, v) => x ^ v, 0);
const lastLine = (m) => text(m).split(' | ').at(-1);
const frames = (m, f) => { const t = m.bus.frames ?? 0; void t; f(); };

// ---- 1. the owner's typed test: mode 5, a circle, save, mode 0, load ----------------------------------------------------------------------
{
  const m = fresh(), v = m.added.video;
  enter(m, '*mode 5');
  enter(m, '{CIRCLE} 256,180,150');
  const before = look(m);
  type(m, '*save "c:pic" screen');
  chord(m, ENTER);
  run(m, 120);
  check('*save "c:pic" screen: no key pressed, the file is written and closed (the report is in mode 5\'s own text, which the stock screen memory does not hold)', host(m).get('PIC.TAP') !== undefined && idle(m));
  const file = host(m).get('PIC.TAP'), list = file && blocks(file);
  check('the file PIC.TAP holds 16 blocks (header, colours, 2 of cell records, 12 of picture), each XORs to 0, the header is type 4 named "pic"',
    list && list.length === 16 && list.every((b) => xor(b) === 0) && list[0][1] === 4 && Buffer.from(list[0].subarray(2, 12)).toString() === 'pic       ', list && list.map((b) => b.length).join(','));
  check('the handle is free again', idle(m));
  enter(m, '*mode 0');
  check('*mode 0', v.mode === 0);
  enter(m, '*load "c:pic" screen', 200);
  run(m, 60);
  const after = look(m);
  check('*load "c:pic" screen: mode 5 again and the circle is as it was, every pixel of the top 46 rows of cells', v.mode === 5 && before.lit > 500 && before.map === after.map, `mode ${v.mode} lit ${before.lit}/${after.lit}`);
  enter(m, '*mode 0');
  const cat = enter(m, '{CAT}', 100);
  check('CAT shows PIC.TAP and its size (a mode-5 picture: 16 blocks)', /PIC\.TAP +\d+/.test(cat) && /bytes free/.test(cat), cat);
  check('the handle is free after the load', idle(m));
}

// ---- 1b. pictures to m: (E6): the same file on the second volume ------------------------------------------------------------------------------
{
  const m = fresh(), v = m.added.video, part = m.added.storage;
  enter(m, '{FORMAT} "m:";200');
  enter(m, '*mode 5');
  enter(m, '{CIRCLE} 256,180,150');
  const before = look(m);
  type(m, '*save "m:pic" screen');
  chord(m, ENTER);
  run(m, 120);
  check('*save "m:pic" screen: PIC.TAP is on m: (16 blocks), nothing on c:, handle free', part.ramFiles().join() === 'PIC.TAP' && host(m).names().length === 0 && idle(m), String(part.ramFiles()));
  const used = part.ramInfo().used;
  enter(m, '*mode 0');
  enter(m, '*load "m:pic" screen', 200);
  run(m, 60);
  const after = look(m);
  check('*load "m:pic" screen: mode 5 and the circle as it was, every pixel', v.mode === 5 && before.lit > 500 && before.map === after.map, `mode ${v.mode} lit ${before.lit}/${after.lit}`);
  enter(m, '*mode 0');
  enter(m, '{MOVE} "m:pic" {TO} "c:pic"', 200);
  const f = host(m).get("PIC.TAP");
  check('MOVE "m:pic" TO "c:pic": c: has the same bytes (' + used + ')', f && f.length === used);
  enter(m, '*load "c:pic" screen', 200); run(m, 60);
  const l2 = look(m); check('the copy on c: loads the same picture', l2.map === before.map, `mode ${v.mode} lit ${before.lit}/${l2.lit} ${text(m)}`);
  enter(m, '*mode 0');
  const none = enter(m, '*load "m:none" screen', 100);
  check('*load "m:none" screen: F', /F Invalid file name/.test(none) && idle(m), none);
}

// ---- 2. errors ------------------------------------------------------------------------------------------------------------------------------
{
  const m = fresh();
  enter(m, '*mode 1');
  check('*load "c:none" screen: F Invalid file name (not found)', /F Invalid file name/.test(enter(m, '*load "c:none" screen', 100)));
  check('... and the handle is free, no file made', idle(m) && host(m).names().length === 0);
  check('*save "c:" screen (no name): F', /F Invalid file name/.test(enter(m, '*save "c:" screen', 100)));
  check('*save "m:x" screen (the RAM disk, E6): J', /J Invalid I\/O device/.test(enter(m, '*save "m:x" screen', 100)));
  enter(m, '*save "c:ok" screen', 150);
  const good = host(m).get('OK.TAP');
  check('*save "c:ok" screen in mode 1: 5 blocks (header, colours, 3 of picture)', good && blocks(good).length === 5 && blocks(good).every((b) => xor(b) === 0), good && blocks(good).map((b) => b.length).join(','));
  // a half-read file: the first three blocks only
  const half = good.subarray(0, blocks(good).slice(0, 3).reduce((n, b) => n + b.length + 2, 0));
  host(m).put('HALF.TAP', half);
  check('*load "c:half" screen (a file cut short): R Tape loading error', /R Tape loading error/.test(enter(m, '*load "c:half" screen', 150)));
  check('... and the handle is free', idle(m));
  const bad = Uint8Array.from(good); bad[bad.length - 5] ^= 0xFF;
  host(m).put('BAD.TAP', bad);
  check('*load "c:bad" screen (a flipped byte in the last block): R', /R Tape loading error/.test(enter(m, '*load "c:bad" screen', 150)));
  check('*load "c:ok" screen still works after the errors', /0 OK/.test(enter(m, '*load "c:ok" screen', 150)) && idle(m));
}
{
  const m = machineFor({ ...PRESETS[0].slots, ...SLOTS }, { home: homeRom, ex: exRom, video: videoRom }, { commandRom: rom, storageHost: null });
  run(m, 200); chord(m, ENTER); run(m, 20);
  enter(m, '*mode 1');
  check('no storage fitted: *save "c:x" screen is J', /J Invalid I\/O device/.test(enter(m, '*save "c:x" screen', 100)));
}

// ---- 3. BREAK during a save: D, the file closed, the handle free ---------------------------------------------------------------------------------
{
  const m = fresh();
  enter(m, '*mode 2');
  type(m, '*save "c:brk" screen');
  hold(m, ['ENTER']);
  for (let n = 0; n < 3000000 && idle(m); n++) m.stepInstruction();        // until the file is open
  release(m);
  hold(m, ['SPACE']);
  run(m, 30);
  const shown = text(m);
  release(m);
  run(m, 40);
  check('BREAK (SPACE) during *save "c:brk" screen: D BREAK, the handle free', /D BREAK/.test(shown) && idle(m), shown);
  check('... and a later *save to a file works (the device byte is not stuck), 8 blocks in mode 2', /0 OK/.test(enter(m, '*save "c:two" screen', 150)) && blocks(host(m).get('TWO.TAP')).length === 8, '');
}

// ---- 4. a mode-3 picture loaded while in mode 5; the file's blocks are the tape's ---------------------------------------------------------------
{
  const m = fresh(), v = m.added.video;
  enter(m, '*mode 3');
  enter(m, '{CIRCLE} 100,80,60');
  const before = look(m);
  enter(m, '*save "c:p3" screen', 200);
  enter(m, '*mode 5');
  enter(m, '*load "c:p3" screen', 200);
  run(m, 40);
  check('a mode-3 picture loaded while in mode 5: the screen is mode 3 again and the same', v.mode === 3 && look(m).map === before.map, `mode ${v.mode}`);
}
{
  // The same picture to a file and to tape (mode 1: 5 blocks): the file's blocks are the tape's blocks.
  const m = fresh();
  enter(m, '*mode 1');
  enter(m, '{CIRCLE} 100,80,60');
  enter(m, '*save "c:same" screen', 150);
  const file = host(m).get('SAME.TAP');
  const edges = [], signals = m.bus.signals, speaker = signals.speaker;
  let level = -1;
  signals.speaker = (value, tick) => { const bit = (value >> 3) & 1; if (bit !== level) { edges.push(tick / TICKS_PER_VT); level = bit; } speaker(value, tick); };
  type(m, '*save "same" screen');
  chord(m, ENTER);
  run(m, 60);
  check('*save "same" screen (no prefix) still asks "Start tape" and goes to the tape', /Start tape/.test(text(m)), text(m));
  chord(m, ['A']);
  for (let last = -1, quiet = 0; quiet < 6 && edges.length < 30e6;) { run(m, 100); if (edges.length === last && edges.length > 100) quiet++; else quiet = 0; last = edges.length; }
  const d = edges.slice(1).map((t, i) => t - edges[i]), tape = [];
  for (let i = 0; i < d.length;) {
    let pilot = 0;
    while (i < d.length && d[i] > 1900 && d[i] < 2600) { pilot++; i++; }
    if (pilot < 200) { i++; continue; }
    if (!(d[i] < 1000 && d[i + 1] < 1000)) continue;
    i += 2;
    const bytes = []; let acc = 0, n = 0;
    while (i + 1 < d.length && d[i] < 2000 && d[i + 1] < 2000) { acc = (acc << 1) | (d[i] > 1280 ? 1 : 0); i += 2; if (++n === 8) { bytes.push(acc); acc = 0; n = 0; } }
    tape.push(Uint8Array.from(bytes));
  }
  const fb = blocks(file);
  const firstDiff = tape.findIndex((b, i) => i < 4 &&  !Buffer.from(b).equals(Buffer.from(fb[i])));
  check('the file\'s blocks are the tape\'s blocks, byte for byte (mode 1: 5 blocks; the last holds the lower screen, where the two saves print different text, so only its length is compared)', tape.length === fb.length && tape.every((b, i) => i === 4 ? b.length === fb[i].length : Buffer.from(b).equals(Buffer.from(fb[i]))), `${tape.length} / ${fb.length} first differing block ${firstDiff}: ${firstDiff >= 0 ? Buffer.from(tape[firstDiff].subarray(0, 24)).toString('hex') + ' / ' + Buffer.from(fb[firstDiff].subarray(0, 24)).toString('hex') : ''}`);
  check('*save "t:t" screen is the tape too (the prefix comes off)', (() => { enter(m, '*save "t:t" screen', 30); return /Start tape/.test(text(m)); })(), text(m));
}

// ---- 5. mode 6 round trip, and the speed of each mode (frames, against the tape's 397 / 763 / 1,189 s for modes 3, 5, 6) -------------------------
{
  const m = fresh(), v = m.added.video;
  const speed = [];
  for (const mode of [3, 5, 6]) {
    enter(m, `*mode ${mode}`);
    enter(m, '{CIRCLE} 200,100,80');
    const before = look(m);
    let f = 0;
    type(m, `*save "c:m${mode}" screen`); chord(m, ENTER);
    while (!(host(m).get(`M${mode}.TAP`) && idle(m)) && f < 3000) { run(m, 1); f++; }
    const save = f; f = 0;
    enter(m, '*mode 1', 5);
    type(m, `*load "c:m${mode}" screen`); chord(m, ENTER);
    let opened = false;
    while (!(opened && idle(m) && v.mode === mode) && f < 3000) { run(m, 1); f++; if (!idle(m)) opened = true; }
    run(m, 30);
    speed.push(`mode ${mode}: save ${save} frames, load ${f} frames`);
    check(`mode ${mode}: the picture comes back after a save and a load of a file, every pixel`, v.mode === mode && look(m).map === before.map, `mode ${v.mode}`);
  }
  console.log('  speed (frames; the 2068 runs 60.1145 a second): ' + speed.join('; '));
}
done();
