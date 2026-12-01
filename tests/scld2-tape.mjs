// SCLD 2 step C3 (decisions in docs/STATUS.md): *save "name" screen writes the new picture to tape (a type-4 header,
// the mode with palette and cell records, then the picture in 8K blocks) through the Extension ROM's own W_TAPE; the
// test decodes the tape signal the program makes, plays it back, and *load "name" screen must rebuild the same
// picture. Typed with real key presses.      node tests/scld2-tape.mjs
"use strict";
import { readFileSync } from 'node:fs';
import { machine, enter, run, type, chord, text } from './commands-lib.mjs';
import { ENTER } from './rom-compare/keymap.mjs';
import { toTap } from '../tools/make-tape.mjs';
import { TICKS_PER_VT } from '../core/clock.js';
import { chartColour } from '../core/scld2.js';
import { FRAME_W, SCREEN_X, SCREEN_Y } from '../core/raster.js';
import { checker } from './lib.mjs';

const { check, done } = checker();
const rom = new Uint8Array(readFileSync(new URL('../roms/commands.bin', import.meta.url)));
const fitted = () => machine(rom, { memory: 'plus-128k', video: 'scld2' });
// The picture's top 176 lines (the bottom two carry the "Start tape" message and the report, as on stock).
const TOP = 176 * 128;
const pictureBytes = (m, mode) => Uint8Array.from(m.added.video.ram.subarray(0, mode === 1 ? 3 * 8192 : 6 * 8192));
const palette = (m) => Uint8Array.from({ length: 768 }, (_, i) => m.added.video.colour(Math.floor(i / 3))[i % 3]);
const records = (m) => Uint8Array.from({ length: 2304 }, (_, i) => { const r = m.added.video.record(Math.floor(i / 3)); return [r.ink, r.paper, r.flags][i % 3]; });
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const firstDiff = (a, b) => a.findIndex((v, i) => v !== b[i]);

// Record the tape output bit (port $FE bit 3) as edge times in T-states.
function recorder(m) {
  const edges = [], signals = m.bus.signals, speaker = signals.speaker;
  let level = -1;
  signals.speaker = (value, tick) => {
    const bit = (value >> 3) & 1;
    if (bit !== level) { edges.push(tick / TICKS_PER_VT); level = bit; }
    speaker(value, tick);
  };
  return edges;
}
// Decode ROM-style blocks: a pilot of long half-cycles, two short sync ones, then a bit per two half-cycles (long = 1).
function decode(edges) {
  const d = edges.slice(1).map((t, i) => t - edges[i]), blocks = [];
  let i = 0;
  while (i < d.length) {
    let pilot = 0;
    while (i < d.length && d[i] > 1900 && d[i] < 2600) { pilot++; i++; }
    if (pilot < 200) { i++; continue; }
    if (!(d[i] < 1000 && d[i + 1] < 1000)) continue;
    i += 2;
    const bits = [];
    while (i + 1 < d.length && d[i] < 2000 && d[i + 1] < 2000) { bits.push(d[i] > 1280 ? 1 : 0); i += 2; }
    const bytes = [];
    for (let b = 0; b + 8 <= bits.length; b += 8) bytes.push(bits.slice(b, b + 8).reduce((v, x) => (v << 1) | x, 0));
    blocks.push(Uint8Array.from(bytes));
  }
  return blocks;
}
const xor = (b) => b.reduce((a, v) => a ^ v, 0);
// Run until the report line shows a report, at most `frames`.
const reported = (m) => /^[0-9A-Z] .*, \d+:\d+$/.test(text(m).split(' | ').at(-1).trim());
function until(m, frames) {
  for (let n = 0; n < frames && !reported(m); n += 50) run(m, 50);
  return text(m);
}
const blk = (flag, data) => { const b = [flag, ...data]; return Uint8Array.from([...b, xor(b)]); };

// ---- save in mode 1 ----------------------------------------------------------------------------------------------
const source = fitted();
enter(source, '*mode 1');
enter(source, '*palette 5,10,200,30: {INK} 9: {PAPER} 14: {CLS} : {CIRCLE} {INK} 3;128,88,50: {PRINT} {AT} 0,0; {INK} 12; {FLASH} 1;"HI"; {INK} 5;" THERE"');
const want = { picture: pictureBytes(source, 1), palette: palette(source), records: records(source) };
const edges = recorder(source);
type(source, '*save "pic" screen');
chord(source, ENTER);
run(source, 60);
const asked = text(source);
check('*save "pic" screen asks as stock SAVE does', /Start tape, then press any key/.test(asked), asked);
chord(source, ['A']);
const saved = until(source, 12000);
check('... and ends with 0 OK', /0 OK/.test(saved), saved.slice(-60));
const blocks = decode(edges);
check('the tape holds 5 blocks: header, colours, 3 of picture', blocks.length === 5, blocks.map((b) => b.length).join(','));
const [header, info, ...picture] = blocks;
check('header: type 4, "pic", the length of all the data, mode 1, 3 blocks; good checksums everywhere',
  header?.[0] === 0 && header[1] === 4 && String.fromCharCode(...header.subarray(2, 12)) === 'pic       '
  && (header[12] | header[13] << 8) === 3073 + 3 * 8192 && header[14] === 1 && header[16] === 3 && blocks.every((b) => xor(b) === 0),
  header && [...header].join(','));
check('colours block: mode, palette, cell records as the chip has them',
  info?.[0] === 0xFF && info[1] === 1 && same(info.subarray(2, 770), want.palette) && same(info.subarray(770, 770 + 2304), want.records));
const onTape = Uint8Array.from(picture.flatMap((b) => [...b.subarray(1, 8193)]));
check('picture blocks: video memory as shown (top 176 lines)', picture.length === 3 && same(onTape.subarray(0, TOP), want.picture.subarray(0, TOP)), `${firstDiff(onTape, want.picture)}`);

// ---- load it back on another machine, starting in mode 0 ----------------------------------------------------------
{
  const m = fitted();
  const stockBlocks = [blk(0, [3, ...[...'other     '].map((c) => c.charCodeAt(0)), 4, 0, 0, 0x80, 0, 0x80]), blk(0xFF, [1, 2, 3, 4])];
  const error = m.tape.insert(toTap([...stockBlocks, ...blocks]));
  check('the decoded tape (after a stock CODE block) can be inserted', !error, error);
  type(m, '*load "pic" screen');
  chord(m, ENTER);
  const loaded = until(m, 15000);
  const v = m.added.video;
  check('*load "pic" screen: passes the stock block by, ends with 0 OK, mode 1', /0 OK/.test(loaded) && v.mode === 1, `${loaded.slice(-60)} mode ${v.mode}`);
  const pic = pictureBytes(m, 1);
  check('... the picture is the saved one, byte for byte (top 176 lines; the report prints below)', same(pic.subarray(0, TOP), onTape.subarray(0, TOP)) && same(pic.subarray(0, TOP), want.picture.subarray(0, TOP)), `first difference at ${firstDiff(pic, onTape)}`);
  check('... and its palette and cell records (FLASH included)', same(palette(m), want.palette) && same(records(m), want.records), `${firstDiff(records(m), want.records)}`);
  check('... the slot it borrowed is back to stock', m.added.memory.slots.every((s) => s === 0xFF), m.added.memory.slots.join(','));
  const after = enter(m, '{PRINT} 6*7');
  check('BASIC carries on: PRINT 6*7', /42/.test(after), after);
}

const seconds = (edges.at(-1) - edges[0]) / 3528000;
console.log(`  mode 1 on tape: ${seconds.toFixed(0)} s from the first edge to the last (stock speed)`);

// ---- mode 2: 6 blocks, saved and loaded again --------------------------------------------------------------------
{
  const m = fitted();
  enter(m, '*mode 2');
  enter(m, '{FOR} i=0 {TO} 21: {PRINT} {INK} i*11; {PAPER} 255-i*11;"MODE 2 PICTURE ON TAPE, LINE ";i: {NEXT} i');
  const top = Uint8Array.from(m.added.video.ram.subarray(0, 176 * 256)), recs = records(m);
  const tape = recorder(m);
  type(m, '*save "two" screen');
  chord(m, ENTER);
  run(m, 60);
  chord(m, ['A']);
  const end = until(m, 25000);
  const b2 = decode(tape);
  check('mode 2: *save gives 8 blocks (header, colours, 6 of picture), length 3073 + 6 x 8192',
    /0 OK/.test(end) && b2.length === 8 && (b2[0][12] | b2[0][13] << 8) === 3073 + 6 * 8192 && b2[0][14] === 2 && b2[0][16] === 6, `${b2.map((b) => b.length)} ${end.slice(-30)}`);
  console.log(`  mode 2 on tape: ${((tape.at(-1) - tape[0]) / 3528000).toFixed(0)} s`);
  const n = fitted();
  n.tape.insert(toTap(b2));
  type(n, '*load "" screen');
  chord(n, ENTER);
  const got = until(n, 30000);
  check('mode 2: *load "" screen takes it back: mode 2, picture and cell records as saved',
    /0 OK/.test(got) && n.added.video.mode === 2 && same(n.added.video.ram.subarray(0, 176 * 256), top) && same(records(n).subarray(0, 22 * 32 * 3), recs.subarray(0, 22 * 32 * 3)),
    `${got.slice(-30)} mode ${n.added.video.mode} first difference ${firstDiff(n.added.video.ram.subarray(0, 176 * 256), top)}`);
}

// ---- the demo tape (demos/scld2-picture.tap), as the owner would load it ----------------------------------------
{
  const m = fitted();
  m.tape.insert(new Uint8Array(readFileSync(new URL('../demos/scld2-picture.tap', import.meta.url))));
  type(m, '*load "" screen');
  chord(m, ENTER);
  const got = until(m, 30000);
  let wrong = 0;
  for (let y = 0; y < 176; y++) for (let x = 0; x < 256; x++) if (m.added.video.ram[y * 256 + x] !== chartColour(x, y)) wrong++;
  const shown = new Set();
  const { rgba } = m.video.frame();
  for (let y = 0; y < 176; y++) for (let x = 0; x < 256; x++) shown.add(rgba[(SCREEN_Y + y) * FRAME_W + SCREEN_X + 2 * x]);
  // The chart's top 176 lines hold 240 of its 256 colours (16 are only in the bottom lines, under the report).
  const want = new Set();
  for (let y = 0; y < 176; y++) for (let x = 0; x < 256; x++) want.add(chartColour(x, y));
  check('the demo tape: *load "" screen shows the 256-colour chart (mode 2), every colour of its top 176 lines on the screen', /0 OK/.test(got) && m.added.video.mode === 2 && wrong === 0 && shown.size === want.size,
    `${got.slice(-30)} mode ${m.added.video.mode}, ${wrong} wrong, ${shown.size} colours shown`);
}

// ---- refusals and BREAK -------------------------------------------------------------------------------------------
{
  const m = fitted();
  const j = enter(m, '*save "x" screen');
  check('mode 0: *save "x" screen gives "J Invalid I/O device"', /J Invalid I\/O device/.test(j), j);
  enter(m, '*mode 2');
  type(m, '*load "nothing" screen');
  chord(m, ENTER);
  run(m, 100);
  chord(m, ['CS', 'SPACE']);
  const broken = until(m, 200);
  check('BREAK while *load waits for a tape: report D, the borrowed slot back, BASIC carries on',
    /D BREAK/.test(broken) && m.added.memory.slots.every((s) => s === 0xFF) && /42/.test(enter(m, '{PRINT} 6*7')), `${broken.slice(-50)} slots ${m.added.memory.slots.join(',')}`);
}

{
  const m = fitted();
  const c = enter(m, '*save "x" circle');
  check('*save "x" circle: the line is refused as stock refuses nonsense (the ? marker)', /\*SAVE "x" \?circle/.test(c), c);
}

done();
