// Step F1: two pictures in the chip (docs/STEP_F_PLAN.md sections 1.1, 1.3, 1.5, 2.1): bases, record sets, $46 shown (latched at
// line 39), $47 drawn, command 6 and copy-from, $65 and the frame hook, $82 = 2.   node tests/scld2-pictures.mjs
"use strict";
import { createScld2, VID, COMMAND, QUESTION, LATCH_LINE, TICKS_PER_LINE, PICTURE_BYTES } from '../core/scld2.js';
import { TICKS_PER_FRAME } from '../core/clock.js';
import { FRAME_W, SCREEN_X } from '../core/raster.js';
import { checker } from './lib.mjs';
import { fitted, rom } from './motion-lib.mjs';
import { enter, run } from './commands-lib.mjs';

const { check, done } = checker();
const SHOWN = 0x46, DRAWN = 0x47, FRAME = 0x65;

// A chip on its own, with a bus that has a frame start and no time. `at` is the tick of every register access.
function chip() {
  const stock = new Uint8Array(0x10000), bus = { frameStart: 0, ticks: 0, stall(until) { bus.stalledTo = until; }, stalledTo: 0 };
  const stub = { ram: stock, bus, flashing: false, runTo() {}, follower: null };
  const c = createScld2(stub);
  const api = { c, stub, bus, stock, w: (r, v, t = bus.ticks) => c.write(r, v, t), r: (r, t = bus.ticks) => c.read(r, t) };
  api.params = (at, bytes) => { api.w(VID.pindex, at); for (const b of bytes) api.w(VID.pdata, b); };
  api.signed = (v) => [v & 255, (v >> 8) & 255];
  api.command = (n) => api.w(VID.command, n);
  // One display line (py of the picture) as the beam asks for it: the colours of picture pixels x..x+w.
  api.line = (py, flashing = false) => { const pixels = new Uint32Array(FRAME_W); stub.flashing = flashing; stub.picture(pixels, 0, py, SCREEN_X, SCREEN_X + 512); return pixels; };
  api.colour = (py, x) => api.line(py)[SCREEN_X + 2 * x];
  api.nextFrame = () => { bus.frameStart += TICKS_PER_FRAME; bus.ticks = bus.frameStart; c.tick(bus.frameStart); };
  api.mode = (m) => api.w(VID.mode, m);
  api.fill = (p, colour, lines = 192, width = 256) => c.ram.fill(colour, p * PICTURE_BYTES, p * PICTURE_BYTES + lines * width);
  return api;
}

// ---- both pictures keep their bytes; records are separate -------------------------------------------------------------------------------
// Window n's record from byte 0: left, top, width, height (cells), cursor column, cursor row, ink, paper, flags.
const window = (k, n, bytes) => { k.w(VID.window, n); k.w(VID.rindex, 0); for (const b of bytes) k.w(VID.rdata, b); k.w(VID.window, n); };
const box = (k, x, y, w, h, paper = 0) => { k.params(0, [...k.signed(x), ...k.signed(y), ...k.signed(w), ...k.signed(h)]); k.params(15, [paper]); k.command(COMMAND.box); };
{
  const k = chip();
  k.mode(2);
  window(k, 2, [0, 0, 32, 24, 0, 0, 3, 5, 0]);
  box(k, 0, 0, 16, 16);
  k.w(DRAWN, 1);
  box(k, 96, 96, 16, 16);
  const p0 = k.c.ram.subarray(0, 49152), p1 = k.c.ram.subarray(PICTURE_BYTES, PICTURE_BYTES + 49152);
  check('a box drawn on picture 0 is not in picture 1, and the other way round', p0[5 * 256 + 5] === 3 && p1[5 * 256 + 5] === 0 && p1[100 * 256 + 100] === 3 && p0[100 * 256 + 100] === 0);
  check('$47 reads what was written; the cell records are separate: picture 1 has the second box\'s cell (12, 12), picture 0 only the first',
    k.r(DRAWN) === 1 && k.c.record(12 * 32 + 12, 1).ink === 3 && k.c.record(12 * 32 + 12, 0).ink === 0 && k.c.record(0, 0).ink === 3 && k.c.record(0, 1).ink === 0);
  check('$82 answers 2 pictures', (() => { k.w(DRAWN, 0); k.command(QUESTION.screen); k.w(VID.aindex, 0); const a = Array.from({ length: 9 }, () => k.r(0x57)); return a[8] === 2; })());
  k.w(DRAWN, 1); k.w(SHOWN, 1);
  k.mode(2);
  check('a mode write puts shown and drawn to 0 and clears both pictures\' records', k.r(DRAWN) === 0 && k.r(SHOWN) === 0 && k.c.record(0, 0).ink === 0 && k.c.record(12 * 32 + 12, 1).ink === 0);
}
// ---- the latch at line 39 --------------------------------------------------------------------------------------------------------------------
// The harness paints a line when it asks, so a frame's pictures are looked at in a frame of their own, after the writes of the one before.
{
  const k = chip();
  k.mode(2);
  k.fill(0, 1); k.fill(1, 2);
  const at = () => k.line(40)[SCREEN_X + 20];
  const zero = at();                                                      // frame 0 shows picture 0
  k.nextFrame();                                                          // frame 1
  k.w(SHOWN, 1, k.bus.frameStart + 100);                                  // before line 39 of frame 1: it shows in frame 1
  const early = at();
  k.nextFrame();                                                          // frame 2: picture 1 is shown
  const stays = at();
  k.nextFrame();                                                          // frame 3
  k.w(SHOWN, 0, k.bus.frameStart + LATCH_LINE * TICKS_PER_LINE - 1);     // one tick before the latch point: still in time
  const justBefore = at();
  k.nextFrame();
  k.w(SHOWN, 1, k.bus.frameStart + LATCH_LINE * TICKS_PER_LINE + 1);     // one tick after: the next frame
  const justAfter = at();
  k.nextFrame();
  const next = at();
  check('$46 written before line 39 shows in that frame (and stays); one tick before the latch point still does', early !== zero && stays === early && justBefore === zero, `${zero} ${early} ${stays} ${justBefore}`);
  check('... written one tick after line 39 it shows from the next frame only', justAfter === zero && next === early, `${justAfter} ${next}`);
  check('$46 reads the value asked for, not the live one', (() => { k.w(SHOWN, 0, k.bus.frameStart + LATCH_LINE * TICKS_PER_LINE + 5); return k.r(SHOWN) === 0 && at() === next; })());
}
// ---- FLASH follows the shown picture's records --------------------------------------------------------------------------------------------
{
  const k = chip();
  k.mode(2);
  k.fill(0, 3); k.fill(1, 3);
  k.w(VID.recordIndex, 0); k.w(0x5C, 4); k.w(0x5C, 3); k.w(0x5C, 8);        // picture 0, cell 0: ink 4, paper 3, FLASH
  const flashes = () => k.line(2, true)[SCREEN_X + 2] !== k.line(2, false)[SCREEN_X + 2];
  const first = flashes();
  k.nextFrame();
  k.w(SHOWN, 1, k.bus.frameStart + 5);
  k.nextFrame();
  const second = flashes();
  check('FLASH: picture 0\'s flashing cell flashes while picture 0 is shown, and not while picture 1 (no flash record) is', first && !second, `${first} ${second}`);
}
// ---- $47: marked cells go to the old picture first ------------------------------------------------------------------------------------------
{
  const k = chip();
  k.mode(1);
  k.w(0x45, 1);                                                          // watch on
  k.stock.fill(0, 0x4000, 0x5B00);
  k.stub.follower.write(0x5800, 0x38 | 2);                              // mark cell 0 (ink 2 on paper 7)
  k.stock[0x5800] = 0x38 | 2;
  k.w(DRAWN, 1);                                                        // draws what is marked into picture 0 first
  const second = PICTURE_BYTES;
  k.stub.follower.write(0x5801, 0x30); k.stock[0x5801] = 0x30;          // a later write: picture 1
  k.stub.follower.frame();
  const ram = k.c.ram;
  check('a watched write before $47 := 1 lands in picture 0 (16 colours: byte 0 = 7,7); one after it in picture 1 (byte 4 = 6,6); not the other way',
    ram[0] === 0x77 && ram[second] === 0 && ram[second + 4] === 0x66 && ram[4] === 0, `${ram[0]} ${ram[second]} ${ram[second + 4]} ${ram[4]}`);
  const cell0 = k.c.record(0, 0), cell1 = k.c.record(1, 1);
  check('... and the records follow: cell 0 of picture 0 has paper 7, cell 1 of picture 1 has paper 6', cell0.paper === 7 && cell1.paper === 6, JSON.stringify([cell0, cell1]));
}
// A write held while the screen bank is in (machine code writing $47 then): drawn into the old picture, not at release into the new one
{
  const k = chip();
  k.mode(1);
  k.w(0x45, 1);
  k.stock.fill(0, 0x4000, 0x5B00);
  k.c.bankShown(true);
  k.stub.follower.write(0x5800, 0x38 | 2); k.stock[0x5800] = 0x38 | 2;   // held
  k.w(DRAWN, 1);
  k.c.bankShown(false);                                                  // release
  k.stub.follower.frame();
  const ram = k.c.ram;
  check('a held write before $47 := 1 is drawn into picture 0 (byte 0 = 7,7), and picture 1 stays empty', ram[0] === 0x77 && ram[PICTURE_BYTES] === 0, `${ram[0]} ${ram[PICTURE_BYTES]}`);
}
// ---- window clip with covered cells on both pictures ----------------------------------------------------------------------------------------
{
  const k = chip();
  k.mode(2);
  window(k, 2, [4, 4, 4, 4, 0, 0, 3, 5, 0]);                              // window 2 is open: it covers cells 4-7 of rows 4-7
  window(k, 0, [0, 0, 32, 24, 0, 0, 9, 5, 0]);                            // the stock view, ink 9
  for (const p of [0, 1]) { k.w(DRAWN, p); box(k, 0, 0, 256, 192); }
  const covered = (p) => k.c.ram[PICTURE_BYTES * p + 40 * 256 + 40], outside = (p) => k.c.ram[PICTURE_BYTES * p + 10 * 256 + 10];
  check('window clip: the covered cells of an open window are left alone on both pictures', covered(0) === 0 && covered(1) === 0 && outside(0) === 9 && outside(1) === 9, `${covered(0)} ${covered(1)} ${outside(0)} ${outside(1)}`);
}
// ---- command 6 (copy skipping the see-through colour) and copy-from ---------------------------------------------------------------------------
{
  const k = chip();
  k.mode(2);
  const put = (p, x, y, colour) => { k.c.ram[PICTURE_BYTES * p + y * 256 + x] = colour; };
  for (let x = 0; x < 16; x++) for (let y = 0; y < 16; y++) put(0, x, y, x < 8 ? 9 : 4);       // left half 9, right half 4
  for (let x = 0; x < 16; x++) for (let y = 0; y < 16; y++) put(1, x + 32, y, 7);                 // picture 1: 7 where the copy goes
  window(k, 0, [0, 0, 32, 24, 0, 0, 9, 5, 0]);
  k.w(DRAWN, 1);
  k.params(0, [...k.signed(0), ...k.signed(0), ...k.signed(16), ...k.signed(16), ...k.signed(32), ...k.signed(0)]);
  k.params(12, [4, 0, 0x80 | 0]);                                       // see-through 4; copy from picture 0
  k.command(6);
  const get = (x, y) => k.c.ram[PICTURE_BYTES + y * 256 + x];
  check('command 6 from picture 0: pixels of the see-through colour are skipped, others copied', get(32, 5) === 9 && get(39, 5) === 9 && get(40, 5) === 7 && get(47, 5) === 7, `${get(32, 5)} ${get(40, 5)}`);
  check('... and it takes no cell records (a keyed copy is not whole cells)', k.c.record(4, 1).ink === 0 && k.c.record(4, 1).paper === 7);
  k.command(COMMAND.copy);
  check('command 5 from picture 0 copies it all (colour 4 too)', get(40, 5) === 4 && get(47, 15) === 4);
  // copy-from takes the records of picture q
  k.w(DRAWN, 0);
  window(k, 0, [0, 0, 32, 24, 0, 0, 6, 2, 4]);                          // ink 6, paper 2, BRIGHT
  box(k, 0, 0, 8, 8, 0);                                                // picture 0 cell 0 gets those colours (box in ink: record ink 14 paper 10 flags 4)
  const own = k.c.record(0, 0);
  k.w(DRAWN, 1);
  k.params(0, [...k.signed(0), ...k.signed(0), ...k.signed(8), ...k.signed(8), ...k.signed(64), ...k.signed(0)]);
  k.params(14, [0x80]);
  k.command(COMMAND.copy);
  const rec = k.c.record(8, 1);
  check('copy-from: the cell records come from picture q\'s set (cell 8 of picture 1 now has picture 0 cell 0\'s record)', own.ink !== 0 && rec.ink === own.ink && rec.paper === own.paper && rec.flags === own.flags, JSON.stringify([own, rec]));
  k.params(14, [0]);
  k.params(0, [...k.signed(0), ...k.signed(0), ...k.signed(8), ...k.signed(8), ...k.signed(128), ...k.signed(0)]);
  k.command(COMMAND.copy);
  check('with parameter 14 back to 0 a copy is within the drawn picture again', k.c.record(16, 1).ink !== own.ink);
}
// ---- $47 written while the engine is busy waits ---------------------------------------------------------------------------------------------
{
  const k = chip();
  k.mode(2);
  k.w(VID.window, 0);
  k.params(0, [...k.signed(0), ...k.signed(0), ...k.signed(256), ...k.signed(192)]); k.params(15, [0]);
  k.command(COMMAND.box);
  k.bus.stalledTo = 0;
  k.w(DRAWN, 1, 0);
  check('a write to $47 while a command runs makes the processor wait for it', k.bus.stalledTo > 0, `${k.bus.stalledTo}`);
}
// ---- $46 waits for the engine too, and a flip never shows a picture the engine is still drawing ------------------------------------------------
{
  const k = chip();
  k.mode(6);                                                             // a whole-picture fill: 98,304 slots, 198,000 ticks (8.1)
  k.w(VID.window, 0);
  k.params(0, [...k.signed(0), ...k.signed(0), ...k.signed(512), ...k.signed(384)]); k.params(15, [0]);
  k.command(COMMAND.box);                                                // busy past line 39 of this frame
  k.bus.stalledTo = 0;
  k.w(SHOWN, 1, 0);
  check('a write to $46 while a command runs makes the processor wait for it', k.bus.stalledTo > LATCH_LINE * TICKS_PER_LINE, `${k.bus.stalledTo}`);
  k.nextFrame();
  check('... and the picture is not shown in a frame whose line 39 came before the engine was free', k.c.shown === 0, `${k.c.shown}`);
  k.nextFrame();
  check('... it is shown in the next frame', k.c.shown === 1, `${k.c.shown}`);
}
// ---- the frame hook and reset ----------------------------------------------------------------------------------------------------------
{
  const k = chip();
  k.mode(2);
  const f0 = k.r(FRAME);
  k.nextFrame(); k.nextFrame(); k.nextFrame();
  check('$65 counts frames through the frame hook, 0-255 wrapping', k.r(FRAME) === f0 + 3);
  for (let i = 0; i < 253; i++) k.nextFrame();
  check('... wrapping at 256', k.r(FRAME) === 0);
  k.c.ram[5] = 77; k.c.ram[PICTURE_BYTES + 5] = 78; k.w(DRAWN, 1); k.w(SHOWN, 1);
  k.c.reset();
  check('a reset puts shown and drawn to 0 and keeps the bytes of both pictures', k.r(DRAWN) === 0 && k.r(SHOWN) === 0 && k.c.ram[5] === 77 && k.c.ram[PICTURE_BYTES + 5] === 78 && k.r(FRAME) === 0);
}

// ---- on a whole machine ---------------------------------------------------------------------------------------------------------------
{
  const m = fitted(2), v = m.added.video, ram = m.memory.ram;
  // $65 with watch off, from the machine's own frame end
  v.write(0x45, 0, 0);
  const a = v.read(FRAME);
  run(m, 7);
  check('on a machine: $65 advances once a frame with watch off', (v.read(FRAME) - a + 256) % 256 === 7, `${a} -> ${v.read(FRAME)}`);
  // An IM 2 handler flips $46 at every interrupt; with the line-39 latch the picture it asks for is the one painted in the same frame.
  v.ram.fill(1, 0, 49152); v.ram.fill(2, PICTURE_BYTES, PICTURE_BYTES + 49152);
  const code = [0xF5, 0x3E, 0x46, 0xD3, 0x27, 0x3A, 0x00, 0xF0, 0xEE, 0x01, 0x32, 0x00, 0xF0, 0xD3, 0x2F, 0xF1, 0xFB, 0xED, 0x4D];
  ram.set(code, 0xFDFD);
  ram.fill(0xFD, 0xFC00, 0xFD01);
  ram[0xF000] = 0;
  ram.set([0xFB, 0x18, 0xFE], 0xF100);
  const s = m.cpu.state;
  s.pc = 0xF100; s.i = 0xFC; s.im = 2; s.iff1 = s.iff2 = 1; s.sp = 0xFB00; s.halted = 0;
  const seen = [];
  for (let i = 0; i < 8; i++) { m.runFrame(); seen.push({ asked: v.read(SHOWN), colour: m.video.frame().rgba[(24 + 100) * FRAME_W + SCREEN_X + 200] }); }
  const frames = seen.slice(2);
  check('an IM 2 handler flipping $46 at each interrupt: every frame shows the picture the handler asked for in that frame (the latch is before the picture, after the interrupt)',
    frames.every((f) => (f.asked === 1) === (f.colour !== frames.find((g) => g.asked === 0).colour)) && frames.some((f) => f.asked === 0) && frames.some((f) => f.asked === 1), JSON.stringify(seen));
}
done();
