// Step F2: the view offset in the chip (docs/STEP_F_PLAN.md 1.4, 1.5, 2): $68-$6B latched at line 39, each value committing on its own high byte,
// wrap at the width and at BASIC's lines (176 / 368), the lower screen unmoved, 16 colours with odd offsets, FLASH, $66/$67.   node tests/scld2-offset.mjs
"use strict";
import { createScld2, VID, LATCH_LINE, TICKS_PER_LINE } from '../core/scld2.js';
import { TICKS_PER_FRAME } from '../core/clock.js';
import { FRAME_W, SCREEN_X } from '../core/raster.js';
import { checker } from './lib.mjs';

const { check, done } = checker();
const XL = 0x68, XH = 0x69, YL = 0x6A, YH = 0x6B, LINE = 0x66, LINEH = 0x67;
function chip() {
  const bus = { frameStart: 0, ticks: 0, stall() {} };
  const stub = { ram: new Uint8Array(0x10000), bus, flashing: false, runTo() {}, follower: null };
  const c = createScld2(stub);
  const k = { c, bus, w: (r, v, t = bus.frameStart + 100) => c.write(r, v, t), r: (r, t = bus.frameStart + 100) => c.read(r, t) };
  // The picture is looked at in frames of its own (the harness paints when asked): next frame, then writes, then paint.
  k.nextFrame = () => { bus.frameStart += TICKS_PER_FRAME; c.tick(bus.frameStart); };
  // Picture line py as the display shows it. In modes 5 and 6 a 2068 line paints two picture lines: the odd one goes to stub.secondLines.
  k.line = (py, flashing = false) => {
    const px = new Uint32Array(FRAME_W), tall = !!stub.secondLines;
    stub.flashing = flashing;
    stub.picture(px, 0, tall ? py >> 1 : py, SCREEN_X, SCREEN_X + 512);
    return tall && py & 1 ? stub.secondLines : px;
  };
  k.x = (py, x, narrow) => k.line(py)[SCREEN_X + (narrow ? 2 * x : x)];
  k.offsetX = (v, t) => { k.w(XL, v & 255, t); k.w(XH, (v >> 8) & 255, t); };
  k.offsetY = (v, t) => { k.w(YL, v & 255, t); k.w(YH, (v >> 8) & 255, t); };
  return k;
}
// Picture mode 2 where pixel (x, line) = (x + 7 * line) & 255 and the colour 0 is skipped: every pixel tells where it came from.
function marked(k, mode = 2) {
  k.w(VID.mode, mode);
  const { width, height, lineBytes } = [0, 0, { width: 256, height: 192, lineBytes: 256 }, { width: 512, height: 192, lineBytes: 256 }, { width: 512, height: 192, lineBytes: 512 }, { width: 512, height: 384, lineBytes: 256 }, { width: 512, height: 384, lineBytes: 512 }][mode] ?? { width: 256, height: 192, lineBytes: 128 };
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (mode === 2) k.c.ram[y * 256 + x] = (x + 7 * y) & 255; else k.c.ram[y * lineBytes + x] = (x + 7 * y) & 255;
  }
}
{
  const k = chip();
  marked(k, 2);
  const col = (n) => k.c.colour(n).join();
  const seen = (py, x) => { const p = k.x(py, x, true); return [p & 255, (p >> 8) & 255, (p >> 16) & 255].join(); };
  const picture = (x, line) => col((x + 7 * line) & 255);
  const frame = () => k.nextFrame();
  frame();
  check('no offset: the screen is the picture', seen(10, 20) === picture(20, 10) && seen(100, 255) === picture(255, 100));
  frame();
  k.offsetX(5);                                           // before line 39
  check('x offset 5, written before line 39: screen x 20 shows picture x 25; x 252 wraps to picture x 1', seen(10, 20) === picture(25, 10) && seen(10, 252) === picture(1, 10));
  frame();
  k.offsetX(-3);
  check('x offset -3: screen x 0 shows picture x 253', seen(10, 0) === picture(253, 10) && seen(10, 5) === picture(2, 10));
  frame();
  k.offsetX(0); k.offsetY(8);
  check('y offset 8 (the chip\'s top line): screen line 0 shows picture line 8; line 175 shows 7 (wrap at 176, not 192)', seen(0, 30) === picture(30, 8) && seen(175, 30) === picture(30, 7) && seen(168, 30) === picture(30, 0));
  check('the lower screen (lines 176-191) never moves', seen(176, 30) === picture(30, 176) && seen(191, 30) === picture(30, 191));
  frame();
  k.offsetY(-8);
  check('y offset -8: screen line 0 shows picture line 168', seen(0, 30) === picture(30, 168));
  frame();
  k.offsetX(300); k.offsetY(0);
  check('x offset 300 wraps at 256: the same as 44', seen(10, 0) === picture(44, 10));
  // Latch at line 39 and a pair on each high byte
  frame();
  k.offsetX(7, k.bus.frameStart + LATCH_LINE * TICKS_PER_LINE + 5);
  check('written after line 39 it shows from the next frame only', seen(10, 0) === picture(44, 10));
  frame();
  check('... next frame', seen(10, 0) === picture(7, 10));
  frame();
  // x pair committed, y pair half written (low byte only) at the latch: only x moves
  k.w(XL, 50, k.bus.frameStart + 100); k.w(XH, 0, k.bus.frameStart + 100);
  k.w(YL, 9, k.bus.frameStart + 100);
  check('a value commits when its high byte is written: x moved, the y low byte alone does not move y', seen(10, 0) === picture(50, 10) && seen(0, 0) === picture(50, 0));
  k.w(YH, 0, k.bus.frameStart + LATCH_LINE * TICKS_PER_LINE + 10);
  frame();
  check('... and y moves when its high byte is written (in time for the next latch)', seen(0, 0) === picture(50, 9));
  check('$68-$6B read back what was written', k.r(XL) === 50 && k.r(XH) === 0 && k.r(YL) === 9 && k.r(YH) === 0);
  k.w(VID.mode, 2);
  check('a mode write sets the offset to 0 at once', k.c.offset.x === 0 && k.c.offset.y === 0 && k.r(XL) === 0);
}
// Modes 5 and 6: wrap at 368 and 512; the second output line of a 2068 line has its own picture line
{
  const k = chip();
  marked(k, 6);
  const col = (n) => k.c.colour(n).join();
  const seen = (py, x) => { const p = k.x(py, x, false); return [p & 255, (p >> 8) & 255, (p >> 16) & 255].join(); };
  const picture = (x, line) => col((x + 7 * line) & 255);
  k.nextFrame();
  k.offsetX(-1); k.offsetY(20);
  k.nextFrame();
  check('mode 6, x offset -1 (wraps at 512), y offset 20 (wraps at 368): the top left shows picture (511, 20); line 347 shows line 367; 348 shows line 0',
    seen(0, 0) === picture(511, 20) && seen(347, 5) === picture(4, 367) && seen(348, 5) === picture(4, 0), `${seen(0, 0)} ${picture(511, 20)}`);
  check('... the odd picture lines (the second output line) move too', seen(1, 9) === picture(8, 21));
  check('... the lower screen (368-383) is not moved', seen(368, 9) === picture(9, 368) && seen(383, 100) === picture(100, 383));
}
// 16 colours with odd offsets
{
  const k = chip();
  k.w(VID.mode, 1);
  for (let y = 0; y < 192; y++) for (let b = 0; b < 128; b++) k.c.ram[y * 128 + b] = (((b * 2) & 15) << 4) | ((b * 2 + 1) & 15);   // pixel x has colour x & 15
  const seen = (py, x) => { const p = k.x(py, x, true); return p; };
  k.nextFrame();
  const base = [0, 1, 2, 3].map((x) => seen(0, x));
  k.offsetX(1);
  k.nextFrame();
  check('16 colours, odd x offset 1: screen x 0 shows picture pixel 1 (the low half of its byte), x 255 shows pixel 0', seen(0, 0) === base[1] && seen(0, 1) === base[2] && seen(0, 255) === base[0]);
}
// FLASH follows the wrapped cell
{
  const k = chip();
  k.w(VID.mode, 2);
  k.c.ram.fill(3, 0, 49152);
  k.w(VID.recordIndex, 0); k.w(0x5C, 4); k.w(0x5C, 3); k.w(0x5C, 8);       // cell 0: ink 4, paper 3, FLASH
  k.nextFrame(); k.offsetX(8); k.nextFrame();
  const a = k.line(2, true)[SCREEN_X + 2 * 248], b = k.line(2, false)[SCREEN_X + 2 * 248], c = k.line(2, true)[SCREEN_X + 2 * 4], d = k.line(2, false)[SCREEN_X + 2 * 4];
  check('FLASH with an offset: cell 0 (picture x 0-7) flashes at screen x 248-255 and not at x 0-7', a !== b && c === d);
}
// $66/$67: the current line, 1,792 ticks a line
{
  const k = chip();
  k.nextFrame();
  const at = (line, extra = 0) => { const t = k.bus.frameStart + line * TICKS_PER_LINE + extra; const low = k.c.read(LINE, t), high = k.c.read(LINEH, t + TICKS_PER_LINE * 3); return low | (high << 8); };
  check('$66/$67 read the line: 0 at the frame start, 1 a line later, 40 at the first picture line, 261 at the last', at(0) === 0 && at(1) === 1 && at(40, 1791) === 40 && at(261) === 261, `${at(0)} ${at(1)} ${at(40, 1791)} ${at(261)}`);
  check('... reading $66 holds $67: a read of $67 later gives the high bit of the line read first', (() => { const t = k.bus.frameStart + 258 * TICKS_PER_LINE; k.c.read(LINE, t); return k.c.read(LINEH, t + 5 * TICKS_PER_LINE) === 1; })());
}
{
  const k = chip();
  k.w(VID.mode, 2);
  const f = k.r(0x65);
  k.nextFrame(); k.nextFrame();
  check('$65 counts frames', k.r(0x65) === f + 2);
}
done();
