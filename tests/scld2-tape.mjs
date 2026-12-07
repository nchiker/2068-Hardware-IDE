// SCLD 2 step C3 (decisions in docs/STATUS.md): *save "name" screen writes the new picture to tape (a type-4 header,
// the mode with palette and cell records, then the picture in 8K blocks) through the Extension ROM's own W_TAPE; the
// test decodes the tape signal the program makes, plays it back, and *load "name" screen must rebuild the same
// picture. Typed with real key presses.      node tests/scld2-tape.mjs [real]
// Owner's decision (E4): real tape is used for MODE 1 only (it shows the tape path works; with the argument `real`). Modes 2, 3 and 6 make the same checks
// through files on c: (*save "c:name" screen, bank 3's PICOPEN/PICOUT/PICIN); the file is a .TAP, so its blocks are the tape's blocks.
// The full tape round trips for the other modes stay available: TAPE_MODES=2,3,6 node tests/scld2-tape.mjs (mode 6 is about 17 minutes of
// simulated tape each way). Modes 3, 5 and 6 tape-time speed figures are those already measured (not re-run).
"use strict";
import { readFileSync } from 'node:fs';
import { machine, enter, run, type, chord, text, hold, release, paintLastOnly } from './commands-lib.mjs';
import { ENTER } from './rom-compare/keymap.mjs';
import { toTap } from '../tools/make-tape.mjs';
import { TICKS_PER_VT } from '../core/clock.js';
import { chartColour } from '../core/scld2.js';
import { FRAME_W, SCREEN_X, SCREEN_Y } from '../core/raster.js';
import { checker } from './lib.mjs';

const { check, done } = checker();
paintLastOnly();
const TAPE = new Set((process.env.TAPE_MODES ?? '').split(',').filter(Boolean).map(Number));   // modes done on real tape instead of c:
const via = (mode) => (TAPE.has(mode) ? '' : 'c:');
// A file with a foreign stock CODE block first, as the tape loads have (picin must skip a block that is not asked for).
const FOREIGN = [blkOf(0, [3, ...[...'other     '].map((c) => c.charCodeAt(0)), 4, 0, 0, 0x80, 0, 0x80]), blkOf(0xFF, [1, 2, 3, 4])];
function blkOf(flag, data) { const b = [flag, ...data]; return Uint8Array.from([...b, b.reduce((a, v) => a ^ v, 0)]); }
const withForeign = (file) => Uint8Array.from([...FOREIGN.flatMap((b) => [b.length & 255, b.length >> 8, ...b]), ...file]);
function fileBlocks(file) {
  const list = [];
  for (let i = 0; i + 2 <= file.length;) { const n = file[i] | (file[i + 1] << 8); list.push(file.subarray(i + 2, i + 2 + n)); i += 2 + n; }
  return list;
}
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

// The mode 1 round trip on real tape, a unit of its own (scld2-tape-real, step-end tier): node tests/scld2-tape.mjs real
if (process.argv[2] === 'real') {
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
  done();
}

// ---- mode 2: 6 blocks, saved and loaded again --------------------------------------------------------------------
{
  const m = fitted();
  enter(m, '*mode 2');
  enter(m, '{FOR} i=0 {TO} 21: {PRINT} {INK} i*11; {PAPER} 255-i*11;"MODE 2 PICTURE ON TAPE, LINE ";i: {NEXT} i');
  const top = Uint8Array.from(m.added.video.ram.subarray(0, 176 * 256)), recs = records(m);
  const tape = TAPE.has(2) ? recorder(m) : null;
  type(m, `*save "${via(2)}two" screen`);
  chord(m, ENTER);
  if (tape) { run(m, 60); chord(m, ['A']); }
  const end = until(m, tape ? 25000 : 3000);
  const b2 = tape ? decode(tape) : fileBlocks(m.added.storage.host.get('TWO.TAP') ?? new Uint8Array(0));
  check('mode 2: *save gives 8 blocks (header, colours, 6 of picture), length 3073 + 6 x 8192',
    /0 OK/.test(end) && b2.length === 8 && (b2[0][12] | b2[0][13] << 8) === 3073 + 6 * 8192 && b2[0][14] === 2 && b2[0][16] === 6, `${b2.map((b) => b.length)} ${end.slice(-30)}`);
  if (tape) console.log(`  mode 2 on tape: ${((tape.at(-1) - tape[0]) / 3528000).toFixed(0)} s`);
  const n = fitted();
  if (tape) n.tape.insert(toTap(b2)); else n.added.storage.host.put('TWO.TAP', withForeign(m.added.storage.host.get('TWO.TAP')));
  type(n, `*load "${via(2) ? 'c:two' : ''}" screen`);
  chord(n, ENTER);
  const got = until(n, 30000);
  check('mode 2: *load "" screen takes it back: mode 2, picture and cell records as saved',
    /0 OK/.test(got) && n.added.video.mode === 2 && same(n.added.video.ram.subarray(0, 176 * 256), top) && same(records(n).subarray(0, 22 * 32 * 3), recs.subarray(0, 22 * 32 * 3)),
    `${got.slice(-30)} mode ${n.added.video.mode} first difference ${firstDiff(n.added.video.ram.subarray(0, 176 * 256), top)}`);
}

// ---- modes 3-6 (step D4): the picture is 6, 12, 12 or 24 blocks of 8K; the cell records have blocks of their own (4,608
// bytes: 1 block in modes 3, 4 and 2 in modes 5, 6); the header holds the block size (8192) and the block count. The
// program that saves or loads ends by POKEing 60000 (a 64-column screen has no stock text to read the report from).
// Mode 3 and mode 6 are each saved and loaded once (mode 6 is about 17.5 minutes of simulated tape each way).
const GEOMETRY = { 3: { blocks: 6, cells: 1536, lines: 176, lineBytes: 256, recBlocks: 1 }, 6: { blocks: 24, cells: 3072, lines: 368, lineBytes: 512, recBlocks: 2 } };
const RESULT = 60000, ERRNR = 0x5C3A, VWBASE = 0x48;
const bigRecords = (m, cells) => Uint8Array.from({ length: cells * 3 }, (_, i) => { const r = m.added.video.record(Math.floor(i / 3)); return [r.ink, r.paper, r.flags][i % 3]; });
function finished(m, frames) {
  for (let n = 0; n < frames && m.memory.ram[RESULT] !== 1; n += 50) run(m, 50);
  return m.memory.ram[RESULT] === 1 && m.memory.ram[ERRNR] === 255;
}
for (const mode of (process.env.BIG_MODES ?? '3,6').split(',').map(Number)) {
  const g = GEOMETRY[mode], started = Date.now();
  const m = fitted();
  enter(m, `*mode ${mode}`);
  enter(m, mode === 3 ? '{INK} 9: {PAPER} 14: {CLS} : {CIRCLE} {INK} 3;256,88,70: {PRINT} {AT} 0,0; {INK} 12; {FLASH} 1;"HI"; {INK} 5;" THERE"'
    : '{INK} 200: {PAPER} 100: {CLS} : {CIRCLE} {INK} 3;256,180,150: {PRINT} {AT} 0,0; {INK} 12; {FLASH} 1;"HI"; {INK} 5;" THERE"');
  m.added.video.write(VWBASE, 3);                           // the video window's base as the command finds it: it must be put back
  const edges = TAPE.has(mode) ? recorder(m) : null;
  enter(m, `10 *save "${via(mode)}big" screen: {POKE} ${RESULT},1`);
  m.memory.ram[RESULT] = 0;
  enter(m, '{GO TO} 10', 60);                                // (the editor lists the program at the top: the picture is taken after)
  const cut = g.lines * g.lineBytes, bytes = g.blocks * 8192, cutCells = g.cells - 2 * 64;
  const want = { picture: Uint8Array.from(m.added.video.ram.subarray(0, bytes)), palette: palette(m), records: bigRecords(m, g.cells) };
  if (edges) chord(m, ['A']);
  const ok = finished(m, edges ? g.blocks * 3400 + 10000 : 3000);
  const b = edges ? decode(edges) : fileBlocks(m.added.storage.host.get('BIG.TAP') ?? new Uint8Array(0));
  const expectBlocks = 2 + g.recBlocks + g.blocks;
  check(`mode ${mode}: *save "big" screen finishes, the video window base is back at 3`, ok && m.added.video.windowBase === 3 && m.added.memory.slots.every((x) => x === 0xFF), `${ok} base ${m.added.video.windowBase}`);
  check(`mode ${mode}: the tape holds ${expectBlocks} blocks: header, colours, ${g.recBlocks} of cell records, ${g.blocks} of picture; checksums good`,
    b.length === expectBlocks && b.every((x) => xor(x) === 0), b.map((x) => x.length).join(','));
  const [header, info, ...rest] = b;
  check(`mode ${mode}: header: type 4, "big", block size 8192, mode ${mode}, ${g.blocks} blocks`,
    header?.[0] === 0 && header[1] === 4 && String.fromCharCode(...header.subarray(2, 12)) === 'big       ' && (header[12] | header[13] << 8) === 8192 && header[14] === mode && header[16] === g.blocks,
    header && [...header].join(','));
  check(`mode ${mode}: colours block holds the mode and the palette only`, info?.length === 771 && info[1] === mode && same(info.subarray(2, 770), want.palette), `${info?.length}`);
  const recBytes = Uint8Array.from(rest.slice(0, g.recBlocks).flatMap((x) => [...x.subarray(1, x.length - 1)]));
  check(`mode ${mode}: the cell records are in ${g.recBlocks} block(s) of 4,608 bytes`, rest.slice(0, g.recBlocks).every((x) => x.length === 4610) && same(recBytes, want.records), `${firstDiff(recBytes, want.records)}`);
  const pic = rest.slice(g.recBlocks), onTape = Uint8Array.from(pic.flatMap((x) => [...x.subarray(1, 8193)]));
  check(`mode ${mode}: picture blocks: video memory as shown (top ${g.lines} lines)`, pic.length === g.blocks && same(onTape.subarray(0, cut), want.picture.subarray(0, cut)), `${firstDiff(onTape, want.picture)}`);
  console.log(`  mode ${mode}: save took ${((Date.now() - started) / 1000).toFixed(0)} s in Node; ${edges ? ((edges.at(-1) - edges[0]) / 3528000).toFixed(0) + ' s of tape' : 'through c:'}`);
  // back, on another machine that starts in mode 0
  const t1 = Date.now();
  const n = fitted();
  n.added.video.write(VWBASE, 5);
  const stockBlocks = [blk(0, [3, ...[...'other     '].map((c) => c.charCodeAt(0)), 4, 0, 0, 0x80, 0, 0x80]), blk(0xFF, [1, 2, 3, 4])];
  const error = edges ? n.tape.insert(toTap([...stockBlocks, ...b])) : (n.added.storage.host.put('BIG.TAP', withForeign(m.added.storage.host.get('BIG.TAP'))), '');
  check(`mode ${mode}: the ${edges ? 'decoded tape' : 'file on c:'} (after a stock CODE block) can be ${edges ? 'inserted' : 'copied'}`, !error, error);
  enter(n, `10 *load "${edges ? '' : 'c:big'}" screen: {POKE} ${RESULT},1`);
  n.memory.ram[RESULT] = 0;
  enter(n, '{GO TO} 10', 60);
  const loaded = finished(n, edges ? g.blocks * 3400 + 10000 : 3000);
  const v = n.added.video, got = Uint8Array.from(v.ram.subarray(0, bytes));
  check(`mode ${mode}: *load "" screen in mode 0: report 0 OK, mode ${mode}, window base back at 5, borrowed slot back`, loaded && v.mode === mode && v.windowBase === 5 && n.added.memory.slots.every((x) => x === 0xFF), `${loaded} mode ${v.mode} base ${v.windowBase}`);
  check(`mode ${mode}: ... the picture is the saved one (top ${g.lines} lines), byte for byte`, same(got.subarray(0, cut), want.picture.subarray(0, cut)), `first difference at ${firstDiff(got, want.picture)}`);
  check(`mode ${mode}: ... and its palette and cell records (FLASH included)`, same(palette(n), want.palette) && same(bigRecords(n, g.cells).subarray(0, cutCells * 3), want.records.subarray(0, cutCells * 3)), `${firstDiff(bigRecords(n, g.cells), want.records)}`);
  n.memory.ram[RESULT] = 0;
  enter(n, `{POKE} ${RESULT},{PEEK} ${RESULT}+6*7-42+1`);
  check(`mode ${mode}: BASIC carries on after the load`, n.memory.ram[RESULT] === 1);
  console.log(`  mode ${mode}: load took ${((Date.now() - t1) / 1000).toFixed(0)} s in Node`);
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

// BREAK part way through a save of a picture of 12 blocks (mode 4), after the video window base has been stepped on
// to 6 (the 7th block): the base goes back to what it was (1 here), the window and the borrowed slot are put back,
// BASIC carries on. (Mode 3 has 6 blocks: the base is never stepped.)
{
  const m = fitted(), v = m.added.video;
  enter(m, '*mode 4');
  enter(m, '{OUT} 39,72: {OUT} 47,1');
  const before = v.windowBase;
  type(m, '*save "x" screen');
  chord(m, ENTER);
  run(m, 60);
  chord(m, ['A']);
  let stepped = -1;
  for (let n = 0; n < 40000 && v.windowBase !== 6; n += 20) run(m, 20);
  stepped = v.windowBase;
  run(m, 100);                                              // a little way into the 7th block
  m.memory.ram[0x5C3A] = 255;                                // ERR_NR: no report yet (mode 4: the screen text is not readable)
  hold(m, ['CS', 'SPACE']);
  let report = 255, n = 0;                                   // held until the report shows (the tape routine looks now and then)
  for (; n < 3000 && report === 255; n++) { run(m, 1); report = m.memory.ram[0x5C3A]; }
  release(m);
  console.log('  BREAK taken after', n, 'frames');
  run(m, 100);
  enter(m, '{POKE} 60000,42');
  check('BREAK in the 7th block of a mode-4 save (base stepped to 6): report D, base put back to 1, window and slots as they were, BASIC carries on',
    before === 1 && stepped === 6 && report === 12 && v.windowBase === 1 && m.added.memory.slots.every((x) => x === 0xFF) && v.windowRecord(2)[2] === 0
      && m.memory.ram[60000] === 42, `before ${before} stepped ${stepped} report ${report} now ${v.windowBase} slots ${m.added.memory.slots.join(',')}`);
}

{
  const m = fitted();
  const c = enter(m, '*save "x" circle');
  check('*save "x" circle: the line is refused as stock refuses nonsense (the ? marker)', /\*SAVE "x" \?circle/.test(c), c);
}

done();
