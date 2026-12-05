// The drawing engine's time (docs/FPGA_ARCHITECTURE.md 8.1 and 8.2; owner's decision 2026-12-05): a command keeps the engine busy for the RAM
// slots it takes at 14 million slots a second (2.016 ticks a slot), the same in every mode; the watch redraw is charged the same way, by cell
// (16, 32, 32, 64, 64, 128 slots in modes 1-6), when the cells are drawn. Each expected time is worked out here from the slots, by hand:
// ticks = ceil(slots x 28,224,000 / 14,000,000). And the slot counter, when attached, agrees with the engine's charge.
//   node tests/engine-time.mjs
"use strict";
import { createScld2, VID, COMMAND, QUESTION, SPRITE, COLOUR_OP, LINK, SLOT_RATE } from '../core/scld2.js';
import { createSlotCounter } from '../core/slot-count.js';
import { TICKS_PER_FRAME } from '../core/clock.js';
import { checker } from './lib.mjs';

const { check, done } = checker();
const ticksOf = (slots) => Math.ceil(slots * 28224000 / 14e6);
const IDLE = 10 * TICKS_PER_FRAME;
const ATTRS = 0x5800;

function chip(mode, counted = false) {
  const bus = { frameStart: 0, ticks: IDLE, stalledTo: 0, stall(until) { bus.stalledTo = until; } };
  const stub = { ram: new Uint8Array(0x10000), bus, flashing: false, runTo() {}, follower: null };
  const c = createScld2(stub), counter = counted ? createSlotCounter({ video: c }).attach() : null;
  const k = { c, bus, stub, counter, w: (r, v) => c.write(r, v, bus.ticks) };
  k.params = (...values) => { k.w(VID.pindex, 0); for (const v of values) k.w(VID.pdata, v); };
  // How many ticks from now the engine stays busy (a register write while it is busy waits for it).
  k.busy = () => { bus.stalledTo = 0; k.w(VID.pindex, 0); return bus.stalledTo ? bus.stalledTo - bus.ticks : 0; };
  k.idle = () => { bus.ticks += IDLE; };
  k.signed = (v) => [v & 255, (v >> 8) & 255];
  k.w(VID.mode, mode);
  k.idle();
  return k;
}
const W = { 1: 256, 2: 256, 5: 512, 6: 512 }, H = { 1: 192, 2: 192, 5: 384, 6: 384 };
const box = (k, m) => { k.params(0, 0, 0, 0, ...k.signed(W[m]), ...k.signed(H[m])); k.w(VID.command, COMMAND.box); };
const copy = (k, m) => { k.params(0, 0, 0, 0, ...k.signed(W[m]), ...k.signed(H[m]), 0, 0, 0, 0); k.w(VID.command, COMMAND.copy); };

check('the engine rate is 14 million slots a second', SLOT_RATE === 14e6);
// ---- 8.1: the table's rows, slots worked out by hand ----
const rows = [
  ['full-screen fill, mode 6: 384 lines x 256 words', 6, box, 98304],
  ['full-screen fill, mode 2: 192 lines x 128 words', 2, box, 24576],
  ['full-screen fill, mode 5 (16 colours): 384 lines x 128 words', 5, box, 49152],
  ['full-screen fill, mode 1 (16 colours): 192 lines x 64 words', 1, box, 12288],
  ['full-screen copy, mode 6: 384 lines x (256 read + 256 written)', 6, copy, 196608],
  ['full-screen copy, mode 2: 192 lines x (128 + 128)', 2, copy, 49152],
  ['full-screen copy, mode 5: 384 lines x (128 + 128)', 5, copy, 98304],
];
for (const [name, m, draw, slots] of rows) {
  const k = chip(m); draw(k, m);
  check(`${name} = ${slots} slots: busy ${ticksOf(slots)} ticks`, k.busy() === ticksOf(slots), `${k.busy()}`);
}
check('mode 6 fill is 7.0 ms (98,304 slots), mode 2 fill 1.8 ms, mode 5 fill 3.5 ms, mode 6 copy 14.0 ms',
  [98304, 24576, 49152, 196608].map((n) => (ticksOf(n) / 28224).toFixed(1)).join(' ') === '7.0 1.8 3.5 14.0');
// A letter (command 10): 8 rows of words: 32 slots in mode 2, 16 in mode 5, 64 with OVER in mode 2.
const letterParams = (k, over) => { k.params(...new Array(16).fill(0), 255, 0, 255, 0, 255, 0, 255, 0, 0, 0, 1, 7, 0, 0, 0, 0); if (over) { k.w(VID.pindex, 28); k.w(VID.pdata, 2); } k.w(VID.command, COMMAND.letter); };
for (const [name, m, over, slots] of [['mode 2', 2, false, 32], ['mode 5', 5, false, 16], ['mode 2 with OVER', 2, true, 64]]) {
  const k = chip(m); letterParams(k, over);
  check(`a letter, ${name}: ${slots} slots: busy ${ticksOf(slots)} ticks`, k.busy() === ticksOf(slots), `${k.busy()}`);
}
// The same at the same time whatever the CPU speed is: the chip never hears of it (one rate), so a repeat is the same.
{ const a = chip(2), b = chip(2); box(a, 2); b.bus.ticks += 12345; box(b, 2); check('the same command takes the same time at another moment', a.busy() === b.busy()); }

// ---- the slot counter agrees with the engine's charge: busy ticks = ceil(counted slots x 2.016) ----
for (const [name, m, draw] of [['mode 2 fill', 2, box], ['mode 5 fill', 5, box], ['mode 6 copy', 6, copy], ['mode 1 copy', 1, copy]]) {
  const k = chip(m, true); draw(k, m);
  const busy = k.busy();
  k.counter.frameEnd(k.bus.ticks + TICKS_PER_FRAME - 100);                                           // the counter adds the spans up
  const counted = k.counter.last.sum.engine;
  check(`${name}: the engine's ${busy} ticks = ceil(${counted} counted slots x 2.016)`, busy === ticksOf(counted), `${busy} ${ticksOf(counted)}`);
}
for (const [name, fn] of [['a letter', (k) => letterParams(k, false)], ['a letter with OVER', (k) => letterParams(k, true)],
  ['a short line', (k) => { k.params(0, 0, 0, 0, 0, 0, 0, 0, 100, 0, 50, 0); k.w(VID.command, COMMAND.line); }], ['a point', (k) => { k.params(5, 0, 5, 0); k.w(VID.command, COMMAND.point); }]]) {
  const k = chip(2, true); fn(k);
  const busy = k.busy();
  k.counter.frameEnd(k.bus.ticks + TICKS_PER_FRAME - 100);                                           // the counter adds the spans up
  const counted = k.counter.last.sum.engine;
  check(`${name} in mode 2: the engine's ${busy} ticks = ceil(${counted} counted slots x 2.016)`, busy === ticksOf(counted) && counted > 0, `${busy} ${ticksOf(counted)}`);
}

// $84 overlap: the shapes of two sprites read from video memory, a row at a time, the words the overlap uses of each. Two sprites at the same
// place with empty shapes never hit: 16 rows x (8 + 8 words) = 256 slots. Offset by 8 across: 4 + 4 words a row = 128.
for (const [name, dx, slots] of [['on top of each other', 0, 256], ['8 across', 8, 128]]) {
  const k = chip(2, true);
  const spr = (n, x) => { k.w(SPRITE.select, n); for (const b of [x & 255, x >> 8, 100, 0, 0, 1, 0, 0]) k.w(SPRITE.data, b); };
  spr(0, 50); spr(1, 50 + dx);
  k.params(0, 1); k.w(VID.command, QUESTION.overlap);
  const busy = k.busy();
  k.counter.frameEnd(k.bus.ticks + TICKS_PER_FRAME - 100);
  check(`overlap of two empty sprites ${name}: ${slots} slots read: busy ${ticksOf(slots)} ticks, the counter counts the same`,
    busy === ticksOf(slots) && k.counter.last.sum.engine === slots, `${busy} ${k.counter.last.sum.engine}`);
}
// The touches and screen questions read no video memory: no time.
{ const k = chip(2); k.w(VID.command, QUESTION.touches); const a = k.busy(); k.w(VID.command, QUESTION.screen); check('the touches and screen questions take 0 slots', a === 0 && k.busy() === 0); }
// A pixel told through the chip's PLOT path: a write the chip makes, charged as the counter counts it (1 slot in 256 colours, 2 in 16).
for (const [m, slots] of [[2, 1], [1, 2]]) {
  const k = chip(m, true); k.w(VID.link, LINK.watch); k.idle(); k.c.bankShown(true); k.counter.reset();
  k.w(VID.pixel, 0x80);
  k.stub.follower.write(0x4000, 0x80); k.stub.follower.write(ATTRS, 7);
  const busy = k.busy();
  k.counter.frameEnd(k.bus.ticks + TICKS_PER_FRAME - 100);
  check(`a pixel told in mode ${m}: ${slots} slot${slots > 1 ? 's' : ''}: busy ${ticksOf(slots)} ticks, the counter's watch count agrees`,
    busy === ticksOf(slots) && k.counter.last.sum.watch === slots, `${busy} ${k.counter.last.sum.watch}`);
}

// ---- 8.2: the watch redraw, charged by cell when it is drawn ----
function watched(m) {
  const k = chip(m);
  k.w(VID.link, LINK.watch);                       // watch on: the whole stock view drawn (charged), then left idle
  k.idle(); k.c.bankShown(false);
  return k;
}
const rewrite = (k, cells) => { for (let i = 0; i < cells; i++) k.stub.follower.write(ATTRS + i, 7 + i); };   // each colour byte marks its cell
const CELL = { 1: 16, 2: 32, 3: 32, 4: 64, 5: 64, 6: 128 };
for (const m of [2, 6]) {
  const k = watched(m);
  rewrite(k, 768);
  check(`mode ${m}: before the frame's flush the cells are marked, nothing drawn yet: not busy`, k.busy() === 0, `${k.busy()}`);
  k.stub.follower.frame();
  const slots = 768 * CELL[m];
  check(`mode ${m}: a whole-screen rewrite = 768 cells x ${CELL[m]} = ${slots} slots: engine busy ${ticksOf(slots)} ticks (${(ticksOf(slots) / 28224).toFixed(1)} ms) after the flush`, k.busy() === ticksOf(slots), `${k.busy()}`);
}
{
  const k = watched(6); rewrite(k, 768); k.stub.follower.frame(); const first = k.busy();
  k.params(0, 0, 0, 0, ...k.signed(8), ...k.signed(8));
  k.w(VID.command, COMMAND.box);
  check('a command after a rewrite waits behind it: its time is added (the processor waits for the redraw first)', k.busy() > first, `${k.busy()} ${first}`);
}
{
  const k = watched(6); rewrite(k, 768);
  k.params(0, 0, 0, 0, ...k.signed(8), ...k.signed(8)); k.w(VID.command, COMMAND.box);           // a command draws the marked cells first
  check('mode 6: a command draws the marked cells first: busy = 768 x 128 slots + the box (64 pixels = 32 words)', k.busy() === ticksOf(768 * 128 + 32), `${k.busy()}`);
}
for (const m of [2, 6]) {
  const k = watched(m); rewrite(k, 20); k.stub.follower.frame();
  check(`mode ${m}: 20 changed cells = ${20 * CELL[m]} slots: ${ticksOf(20 * CELL[m])} ticks`, k.busy() === ticksOf(20 * CELL[m]), `${k.busy()}`);
}
{
  // CLS in mode 2: the stock CLS writes every colour byte with clears told ($4F fill on) and the bank in: the chip fills each of the 768 cells.
  const k = watched(2);
  k.w(VID.colourOp, COLOUR_OP.fillOn); k.c.bankShown(true);
  rewrite(k, 768);
  check('CLS in mode 2: 768 cells filled = 24,576 slots: busy 49,546 ticks (1.8 ms)', k.busy() === ticksOf(24576) && ticksOf(24576) === 49546, `${k.busy()}`);
}
{
  const k = chip(2); k.w(VID.link, LINK.watch);
  check('watch on in mode 2: the whole stock view drawn is charged: 24,576 slots', k.busy() === ticksOf(24576), `${k.busy()}`);
}
{
  const a = chip(2, true); a.w(VID.link, LINK.watch);
  const watch = a.counter.last, busy = a.busy();
  a.counter.frameEnd(a.bus.ticks + TICKS_PER_FRAME);
  check('the counter shows the same watch slots as the engine charged (24,576)', a.counter.last.sum.watch === 24576 && busy === ticksOf(24576) && watch === null, `${a.counter.last.sum.watch}`);
}
done();
