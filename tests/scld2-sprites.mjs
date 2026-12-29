// Step F3: sprites in the chip (docs/STEP_F_PLAN.md 2.1): $60-$64, shadow and live records with go, the 16 a line, priority, mirror and flip,
// see-through, the lower screen, touches ($83, once a frame from the live state, with painting on or off), $84 from the shadow, command 11.
//   node tests/scld2-sprites.mjs
"use strict";
import { createScld2, VID, COMMAND, QUESTION, SPRITE, LATCH_LINE, TICKS_PER_LINE, SHAPE_BANK } from '../core/scld2.js';
import { BANK_SIZE } from '../core/mapper.js';
import { TICKS_PER_FRAME } from '../core/clock.js';
import { FRAME_W, SCREEN_X } from '../core/raster.js';
import { checker } from './lib.mjs';

const { check, done } = checker();
const XOFF = 0x68;
function chip() {
  const bus = { frameStart: 0, ticks: 0, stall() {} };
  const stub = { ram: new Uint8Array(0x10000), bus, flashing: false, runTo() {}, follower: null };
  const c = createScld2(stub);
  const k = { c, bus, stub, w: (r, v, t = bus.frameStart + 100) => c.write(r, v, t), r: (r, t = bus.frameStart + 100) => c.read(r, t) };
  k.nextFrame = () => { bus.frameStart += TICKS_PER_FRAME; bus.ticks = bus.frameStart; c.tick(bus.frameStart); };
  k.line = (py) => {
    const px = new Uint32Array(FRAME_W), tall = !!stub.secondLines;
    stub.picture(px, 0, tall ? py >> 1 : py, SCREEN_X, SCREEN_X + 512);
    return tall && py & 1 ? stub.secondLines : px;
  };
  k.wide = () => !!stub.secondLines || c.mode === 3 || c.mode === 4;
  k.at = (py, x, narrow = true) => k.line(py)[SCREEN_X + (narrow ? 2 * x : x)];
  k.shape = (p, fn) => { for (let r = 0; r < 16; r++) for (let q = 0; q < 16; q++) c.ram[SHAPE_BANK * BANK_SIZE + p * 256 + r * 16 + q] = fn(r, q); };
  // A sprite record through $60/$61: x, y (the line of its top), shape, flags; go on and the sprites shown.
  k.sprite = (n, x, y, shape, flags = 1, go = true) => {
    k.w(SPRITE.select, n);
    for (const b of [x & 255, (x >> 8) & 255, y & 255, (y >> 8) & 255, shape, flags, 0, 0]) k.w(SPRITE.data, b);
    if (go) k.w(SPRITE.control, 3);
  };
  k.colour = (n) => { const [r, g, b] = c.colour(n); return (0xFF000000 | (b << 16) | (g << 8) | r) >>> 0; };
  k.asked = () => { k.w(VID.command, QUESTION.touches, k.bus.frameStart + 100); k.w(VID.aindex, 0); return Array.from({ length: 16 }, () => k.r(VID.adata)); };
  return k;
}
const solid = (colour) => () => colour;
const spriteBit = (a, n) => (a[n >> 3] >> (n & 7)) & 1, backBit = (a, n) => (a[8 + (n >> 3)] >> (n & 7)) & 1;

// ---- the registers --------------------------------------------------------------------------------------------------------------------------
{
  const k = chip();
  k.w(VID.mode, 2);
  k.w(SPRITE.select, 3);
  for (let i = 0; i < 8; i++) k.w(SPRITE.data, 10 + i);
  for (let i = 0; i < 3; i++) k.w(SPRITE.data, 90 + i);                  // runs on into sprite 4
  k.w(SPRITE.select, 3);
  const back = Array.from({ length: 8 }, () => k.r(SPRITE.data)), next = [k.r(SPRITE.data), k.r(SPRITE.data), k.r(SPRITE.data)];
  check('$60 selects and resets the byte pointer; $61 steps it on writes and reads; reads give the shadow; after 8 bytes it goes on to the next sprite',
    back.join() === '10,11,12,13,14,15,16,17' && next.join() === '90,91,92' && k.r(SPRITE.select) === 4, `${back} ${next} ${k.r(SPRITE.select)}`);
  k.w(SPRITE.see, 7); k.w(SPRITE.background, 9); k.w(SPRITE.control, 3);
  check('$62, $63, $64 read back what was written', k.r(SPRITE.see) === 7 && k.r(SPRITE.background) === 9 && k.r(SPRITE.control) === 3);
  check('nothing is live before the latch', k.c.sprite(3, true).every((b) => b === 0) && k.c.sprites.on === false);
  k.nextFrame();
  check('at the next latch the records, $62, $63 and shown go live (go set), and the go bit clears', k.c.sprite(3, true).join() === '10,11,12,13,14,15,16,17' && k.c.sprites.see === 7 && k.c.sprites.background === 9 && k.r(SPRITE.control) === 1);
  k.w(SPRITE.select, 3); k.w(SPRITE.data, 99);
  k.nextFrame(); k.nextFrame();
  check('a record written without go does not go live', k.c.sprite(3, true)[0] === 10 && k.c.sprite(3)[0] === 99);
  k.w(SPRITE.control, 3); k.nextFrame();
  check('... until go is set again', k.c.sprite(3, true)[0] === 99);
  k.w(VID.mode, 2);
  check('a mode write hides the sprites and clears the records, and keeps the shapes', k.c.sprite(3)[0] === 0 && k.c.sprite(3, true)[0] === 0 && k.r(SPRITE.control) === 0);
  k.shape(9, solid(5)); k.w(VID.mode, 2);
  check('... shapes are picture memory: a mode write leaves them', k.c.ram[SHAPE_BANK * BANK_SIZE + 9 * 256 + 17] === 5);
}
// ---- the latch ------------------------------------------------------------------------------------------------------------------------------
{
  const k = chip();
  k.w(VID.mode, 2);
  k.shape(0, solid(5));
  k.nextFrame();
  k.sprite(0, 50, 50, 0, 1, true);                                        // before line 39: shows in this frame
  check('written before line 39 the sprite shows in that frame', k.at(55, 55) === k.colour(5));
  k.nextFrame();
  k.sprite(1, 80, 50, 0, 1, false);
  k.w(SPRITE.control, 3, k.bus.frameStart + LATCH_LINE * TICKS_PER_LINE + 10);   // after line 39
  check('written after line 39 it waits for the next frame', k.at(55, 85) !== k.colour(5));
  k.nextFrame();
  check('... and shows then', k.at(55, 85) === k.colour(5));
  // A program polling go: no write and nothing painted since, so the read of $64 itself has to find the latch done.
  k.nextFrame();
  k.w(SPRITE.control, 3);
  const line = (n) => k.bus.frameStart + n * TICKS_PER_LINE;
  const before = k.r(SPRITE.control, line(LATCH_LINE) - 1), after = k.r(SPRITE.control, line(LATCH_LINE));
  check('$64 read: go stands up to line 39 and is clear from line 39, with no write or painting in between', before === 3 && after === 1, `${before} ${after}`);
}
// ---- display: corners, see-through, mirror, flip, priority, the band, negative places ------------------------------------------------------------
{
  const k = chip();
  k.w(VID.mode, 2);
  k.shape(0, solid(5));
  k.shape(1, (r, c) => (r === 0 && c === 0 ? 6 : r === 0 && c === 15 ? 7 : r === 15 && c === 0 ? 8 : 0));   // corners marked, colour 0 see-through
  k.w(SPRITE.see, 0);
  k.sprite(0, 100, 80, 0);
  k.nextFrame();
  const c = (py, x) => k.at(py, x);
  check('a sprite is 16 x 16 pixels (32 columns wide in a 256 mode): its four corners and a pixel just outside', c(80, 100) === k.colour(5) && c(80, 115) === k.colour(5) && c(95, 100) === k.colour(5) && c(95, 115) === k.colour(5) && c(79, 100) !== k.colour(5) && c(96, 100) !== k.colour(5) && c(80, 99) !== k.colour(5) && c(80, 116) !== k.colour(5));
  check('a 256-wide mode draws each sprite pixel two columns wide', k.line(85)[SCREEN_X + 200] === k.colour(5) && k.line(85)[SCREEN_X + 201] === k.colour(5) && k.line(85)[SCREEN_X + 199] !== k.colour(5));
  k.w(SPRITE.select, 0); for (let i = 0; i < 4; i++) k.w(SPRITE.data, [100, 0, 80, 0][i]); k.w(SPRITE.data, 1); k.w(SPRITE.data, 1);
  k.sprite(0, 100, 80, 1, 1);
  k.nextFrame();
  check('shape 1 plain: corner colours 6 (top left), 7 (top right), 8 (bottom left); the rest is see-through', c(80, 100) === k.colour(6) && c(80, 115) === k.colour(7) && c(95, 100) === k.colour(8) && c(95, 115) !== k.colour(5) && c(85, 105) !== k.colour(6));
  k.sprite(0, 100, 80, 1, 3);
  k.nextFrame();
  check('mirrored: top left 7, top right 6, bottom right 8', c(80, 100) === k.colour(7) && c(80, 115) === k.colour(6) && c(95, 115) === k.colour(8));
  k.sprite(0, 100, 80, 1, 5);
  k.nextFrame();
  check('upside down: bottom left 6, bottom right 7, top left 8', c(95, 100) === k.colour(6) && c(95, 115) === k.colour(7) && c(80, 100) === k.colour(8));
  k.sprite(0, 100, 80, 1, 7);
  k.nextFrame();
  check('both: bottom right 6, bottom left 7, top right 8', c(95, 115) === k.colour(6) && c(95, 100) === k.colour(7) && c(80, 115) === k.colour(8));
  // priority
  k.shape(2, solid(9));
  k.sprite(0, 100, 80, 0); k.sprite(1, 108, 88, 2);
  k.nextFrame();
  check('a lower number is on top: sprite 0 (colour 5) over sprite 1 (colour 9) where they meet; sprite 1 shows outside', c(90, 110) === k.colour(5) && c(100, 120) === k.colour(9));
  k.sprite(1, 100, 80, 0, 0);                                             // hidden
  k.sprite(0, 100, 80, 0, 0);
  k.nextFrame();
  check('a record with the visible bit clear shows nothing', c(85, 105) !== k.colour(5));
  // negative places and the band
  k.sprite(0, -8, 50, 0);
  k.sprite(1, 50, -8, 0);
  k.sprite(2, 100, 168, 0);                                               // 8 lines in the band (area 176)
  k.sprite(3, 250, 50, 0);
  k.nextFrame();
  check('x -8: its right half shows at screen x 0-7; the left half is off the screen', c(55, 0) === k.colour(5) && c(55, 7) === k.colour(5) && c(55, 8) !== k.colour(5));
  check('y -8: its bottom half shows (lines 0-7), nothing above', c(0, 55) === k.colour(5) && c(7, 55) === k.colour(5) && c(8, 55) !== k.colour(5));
  check('a sprite reaching into the lower screen (lines 176-191) is drawn only above it', c(175, 105) === k.colour(5) && c(176, 105) !== k.colour(5) && c(183, 105) !== k.colour(5));
  check('x 250: only columns 250-255 show', c(55, 255) === k.colour(5) && c(55, 249) !== k.colour(5));
}
// ---- the sixteen a line -----------------------------------------------------------------------------------------------------------------------
{
  const k = chip();
  k.w(VID.mode, 2);
  k.shape(0, solid(5));
  for (let n = 0; n < 18; n++) k.sprite(n, n * 12, 40, 0, 1, n === 17);
  k.nextFrame();
  const c = (x) => k.at(45, x);
  check('18 sprites on one line: the first 16 are drawn, the 17th and 18th (x 192, 204) are not', c(16 * 12 - 12 + 1) === k.colour(5) && c(16 * 12 + 4) !== k.colour(5) && c(17 * 12 + 4) !== k.colour(5) && c(0) === k.colour(5));
  check('on a line below the first sprites\' reach the 17th and 18th are alone and do show', (() => { k.sprite(16, 190, 56, 0); k.nextFrame(); return k.at(60, 195) === k.colour(5); })());
}
// ---- touches, painting on and off ---------------------------------------------------------------------------------------------------------------
// One chip is painted every frame; the other never (videoOn false). The answers are the same.
for (const painting of [true, false]) {
  const k = chip(), name = painting ? 'painting on' : 'painting off';
  k.w(VID.mode, 2);
  k.shape(0, solid(5));
  k.shape(1, solid(6));
  k.c.ram.fill(0, 0, 49152);
  const frame = () => { if (painting) for (let y = 0; y < 192; y += 8) k.line(y); k.nextFrame(); };
  k.sprite(0, 100, 80, 0); k.sprite(1, 108, 88, 1); k.sprite(2, 200, 150, 1);
  frame(); frame();
  let a = k.asked();
  check(`touches (${name}): sprites 0 and 1 overlap and each touches a sprite; sprite 2 alone does not; no background touch (picture and $63 are 0)`,
    spriteBit(a, 0) === 1 && spriteBit(a, 1) === 1 && spriteBit(a, 2) === 0 && backBit(a, 0) === 0 && backBit(a, 2) === 0, a.join());
  check(`... cleared when read (${name})`, k.asked().every((b) => b === 0));
  k.sprite(1, 200, 20, 1); frame(); frame(); k.asked(); frame();
  check(`moved apart: no touches (${name})`, k.asked().every((b) => b === 0));
  // background: a picture pixel that is not $63
  k.c.ram[85 * 256 + 105] = 3;                                          // picture pixel under sprite 0 (mode 2: 1 byte a pixel, 256 a line)
  frame(); frame();
  a = k.asked();
  check(`a sprite over a picture pixel that is not $63 touches the background (${name})`, backBit(a, 0) === 1 && backBit(a, 1) === 0 && spriteBit(a, 0) === 0, a.join());
  // Only the pixel that shows touches the picture: sprite 1 wholly under sprite 0 (lower numbers are on top) touches sprite 0, not the picture.
  k.sprite(1, 100, 80, 1); frame(); frame(); k.asked(); frame();
  a = k.asked();
  check(`a sprite hidden under a lower-numbered one does not touch the picture; the one on top does; both touch a sprite (${name})`,
    backBit(a, 0) === 1 && backBit(a, 1) === 0 && spriteBit(a, 0) === 1 && spriteBit(a, 1) === 1, a.join());
  k.sprite(1, 200, 20, 1); frame(); frame(); k.asked();
  k.c.ram.fill(3, 0, 49152); k.w(SPRITE.background, 3); frame(); k.asked(); frame();
  a = k.asked();
  check(`... with the whole picture 3 and $63 = 3: the background, no touch (${name})`, backBit(a, 0) === 0, a.join());
  // see-through colour is not a sprite pixel
  k.shape(3, (r, c) => (c < 8 ? 0 : 5));
  k.sprite(4, 150, 40, 3); k.sprite(5, 142, 40, 3);                      // 5's right half is over 4's left half (see-through): no touch
  frame(); frame(); k.asked(); frame();
  a = k.asked();
  check(`see-through pixels touch nothing: sprites 4 and 5 meet only where 4 is see-through (${name})`, spriteBit(a, 4) === 0 && spriteBit(a, 5) === 0, a.join());
}
{
  const k = chip();
  k.w(VID.mode, 2);
  k.shape(0, solid(5));
  for (let n = 0; n < 17; n++) k.sprite(n, 100, 40, 0, 1, n === 16);
  k.nextFrame(); k.nextFrame();
  const a = k.asked();
  check('a sprite left out by the limit of 16 touches nothing (17th: sprite 16 at the same place as the others)', spriteBit(a, 16) === 0 && spriteBit(a, 0) === 1 && spriteBit(a, 15) === 1, a.join());
  const q = chip();
  q.w(VID.mode, 2); q.shape(0, solid(5));
  q.sprite(0, 100, 176, 0); q.sprite(1, 108, 176, 0);
  q.nextFrame(); q.nextFrame();
  check('two sprites wholly in the lower screen (lines 176-191) touch nothing', q.asked().every((b) => b === 0));
}
// $64 bit 3: sprites on the whole picture, the lower screen too
for (const [mode, lines, narrow] of [[2, 192, true], [6, 384, false]]) {
  const k = chip(), low = lines - 8, where = `mode ${mode}`;
  k.w(VID.mode, mode); k.shape(0, solid(5));
  const shown = () => k.at(low, 100, narrow) === k.colour(5);
  k.sprite(0, 100, lines - 16, 0); k.nextFrame(); k.nextFrame();
  check(`${where}: without bit 3 a sprite in the lower screen does not show`, !shown());
  k.w(SPRITE.control, 9);
  check(`${where}: $64 reads back bit 3`, k.r(SPRITE.control) === 9);
  k.nextFrame();
  check(`${where}: with bit 3, latched at line 39, it shows`, shown());
  k.w(SPRITE.control, 11); k.nextFrame(); k.nextFrame();
  check(`${where}: "go" clears bit 1 and keeps bit 3`, k.r(SPRITE.control) === 9 && shown());
  k.w(SPRITE.control, 1); k.nextFrame(); k.nextFrame();
  check(`${where}: bit 3 off again: gone`, !shown());
  k.w(SPRITE.control, 9); k.w(VID.mode, mode);
  check(`${where}: a mode write clears $64`, k.r(SPRITE.control) === 0);
}
// the touch pass in the lower screen reads the background with no view offset
{
  const k = chip();
  k.w(VID.mode, 2); k.shape(0, solid(5));
  k.c.ram.fill(0, 0, 49152);
  k.c.ram[180 * 256 + 105] = 3;                                          // a pixel of the lower screen under the sprite
  k.w(XOFF, 40); k.w(XOFF + 1, 0); k.w(XOFF + 2, 30); k.w(XOFF + 3, 0);
  k.sprite(0, 100, 176, 0); k.w(SPRITE.control, 11);
  k.nextFrame(); k.nextFrame(); k.asked(); k.nextFrame();
  check('bit 3: a sprite in the lower screen touches the pixel really under it, whatever the view offset', backBit(k.asked(), 0) === 1);
}
// 16 colours: $63 is compared by its low 4 bits
{
  const k = chip();
  k.w(VID.mode, 1);
  k.shape(0, solid(5));
  k.c.ram.fill(0x33, 0, 192 * 128);                                       // the picture is colour 3 everywhere
  k.sprite(0, 100, 80, 0);
  k.w(SPRITE.background, 0xF3);                                           // low 4 bits 3
  k.nextFrame(); k.nextFrame(); k.asked(); k.nextFrame();
  check('mode 1 (16 colours): $63 = 0xF3 is colour 3 for the touches: a sprite over a colour 3 picture does not touch the background', backBit(k.asked(), 0) === 0);
  k.w(SPRITE.background, 0xF4); k.nextFrame(); k.asked(); k.nextFrame();
  check('... $63 = 0xF4 is colour 4: it does', backBit(k.asked(), 0) === 1);
}
// A value written after line 39 is still waiting at the frame end and does not count
{
  const k = chip();
  k.w(VID.mode, 2);
  k.shape(0, solid(5));
  k.sprite(0, 100, 80, 0); k.sprite(1, 300 - 200, 150, 0);
  k.nextFrame();
  k.sprite(1, 108, 88, 0, 1, false);                                      // would overlap sprite 0
  k.w(SPRITE.control, 3, k.bus.frameStart + LATCH_LINE * TICKS_PER_LINE + 10);
  k.nextFrame();                                                           // the frame that showed them apart ends: no touch
  check('a record that goes live after line 39 does not count in the frame that ended', k.asked().every((b) => b === 0));
  k.nextFrame();
  check('... it counts in the next', spriteBit(k.asked(), 0) === 1);
}
// ---- $84 from the shadow records ---------------------------------------------------------------------------------------------------------------
{
  const k = chip();
  k.w(VID.mode, 2);
  k.shape(0, solid(5));
  k.shape(1, (r, c) => (c === 0 ? 5 : 0));
  const ask = (n, m) => { k.w(VID.window, 0); k.w(VID.pindex, 0); k.w(VID.pdata, n); k.w(VID.pdata, m); k.w(VID.command, QUESTION.overlap); k.w(VID.aindex, 0); return [k.r(VID.adata), k.r(VID.adata)]; };
  k.sprite(0, 100, 80, 0, 0, false); k.sprite(1, 110, 90, 0, 0, false);       // hidden, never gone live
  check('$84 answers from the shadow records, hidden or not: overlapping boxes 1, bit 0 and 1 (shown) 0', ask(0, 1).join() === '1,0', ask(0, 1).join());
  k.sprite(1, 116, 90, 1, 1, false);                                          // shape 1: only its first column is a pixel; x 116 = column 15 of sprite 0 ... overlap needs x 115
  check('$84 looks at shape pixels, not boxes: sprite 1\'s pixel column is at x 116, outside sprite 0 (x 100-115): 0; and both shown bits', ask(0, 1).join() === '0,2', ask(0, 1).join());
  k.sprite(1, 115, 90, 1, 1, false);
  check('... at x 115 the pixel column is inside: overlap', ask(0, 1)[0] === 1);
  k.sprite(1, 130, 90, 1, 1, false);
  check('boxes that do not meet: 0', ask(0, 1)[0] === 0);
}
// ---- command 11 --------------------------------------------------------------------------------------------------------------------------------
{
  const k = chip();
  k.w(VID.mode, 2);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) k.c.ram[(40 + y) * 256 + 60 + x] = 20 + ((x + y) & 7);
  k.w(VID.window, 0);
  k.w(VID.pindex, 0);
  for (const b of [60, 0, 40, 0, 0, 0, 0, 0, 13]) k.w(VID.pdata, b);
  k.w(VID.command, COMMAND.grab);
  const base = SHAPE_BANK * BANK_SIZE + 13 * 256;
  check('command 11 takes the 16 x 16 pixels at x, y of the drawn picture into shape p (parameter 8)', k.c.ram[base] === 20 && k.c.ram[base + 17] === 22 && k.c.ram[base + 255] === 26, `${k.c.ram[base]} ${k.c.ram[base + 17]} ${k.c.ram[base + 255]}`);
  const mode1 = chip();
  mode1.w(VID.mode, 1);
  for (let y = 0; y < 16; y++) for (let b = 0; b < 8; b++) mode1.c.ram[(30 + y) * 128 + 4 + b] = 0x9A;      // 16 colours: pixels 9, 10, 9, 10 ...
  mode1.w(VID.window, 0); mode1.w(VID.pindex, 0);
  for (const b of [8, 0, 30, 0, 0, 0, 0, 0, 2]) mode1.w(VID.pdata, b);
  mode1.w(VID.command, COMMAND.grab);
  const b1 = SHAPE_BANK * BANK_SIZE + 2 * 256;
  check('in 16 colours a pixel is its colour number 0-15 (9, 10, 9, 10 ...)', mode1.c.ram[b1] === 9 && mode1.c.ram[b1 + 1] === 10 && mode1.c.ram[b1 + 255] === 10, `${mode1.c.ram[b1]} ${mode1.c.ram[b1 + 1]}`);
}
// ---- modes 5 and 6: sprites on the second output line of a 2068 line ----------------------------------------------------------------------
{
  const k = chip();
  k.w(VID.mode, 6);
  k.shape(0, solid(5));
  k.sprite(0, 100, 81, 0);                                                // top line 81: odd, the second output line of 2068 line 40
  k.nextFrame();
  const at = (py, x) => k.line(py)[SCREEN_X + x];
  check('mode 6: a sprite is 16 picture lines; its top is on an odd line (second row of a 2068 line): lines 81-96 yes, 80 and 97 no',
    at(81, 100) === k.colour(5) && at(96, 115) === k.colour(5) && at(80, 100) !== k.colour(5) && at(97, 100) !== k.colour(5) && at(82, 116) !== k.colour(5), `${at(81, 100)}`);
  k.sprite(1, 100, 360, 0);                                               // lines 360-375: 368 is the area
  k.nextFrame();
  check('mode 6: nothing in the lower screen, lines 368-383; 360-367 yes', at(367, 100) === k.colour(5) && at(368, 100) !== k.colour(5));
}
// ---- the interrupt rule -----------------------------------------------------------------------------------------------------------------------
{
  const k = chip();
  k.w(VID.mode, 2);
  k.shape(0, solid(5));
  k.sprite(0, 10, 10, 0);
  k.nextFrame();
  // An interrupt handler runs just after the frame end, before line 39: it moves sprite 0 (all of it, then go) and the frame shows it.
  k.sprite(0, 120, 100, 0);
  check('a handler that moves sprite 0 (records, then go) at the start of a frame shows it in that frame: all at once', k.at(105, 125) === k.colour(5) && k.at(15, 15) !== k.colour(5));
}
// ---- "with flip" ($64 bit 2): the offset and the sprite state wait for a frame that also applies a new $46 ------------------------------------
{
  const k = chip();
  k.w(VID.mode, 2);
  k.shape(0, solid(5));
  k.nextFrame();
  k.w(SPRITE.control, 5);                                                  // with flip, sprites shown
  k.w(0x6A, 0); k.w(0x6B, 0); k.w(XOFF, 7); k.w(XOFF + 1, 0);              // x offset 7
  k.sprite(0, 20, 20, 0, 1, false); k.w(SPRITE.control, 7); k.w(SPRITE.see, 3);
  check('$64 reads back bit 2', k.r(SPRITE.control) === 7);
  k.nextFrame(); k.nextFrame();
  check('with flip and no $46 write: after two latches the offset, the sprite state, $62 and the records have not gone live; go stays set',
    k.c.offset.x === 0 && k.c.sprites.on === false && k.c.sprites.see === 0 && k.c.sprite(0, true).every((b) => b === 0) && (k.r(SPRITE.control) & 2) === 2, `${k.c.offset.x} ${k.r(SPRITE.control)}`);
  k.w(0x46, 1);                                                            // a new shown picture
  k.nextFrame();
  check('the next $46 write latches them all together: picture, offset, sprite on, $62, the record; go clears, bit 2 stays',
    k.c.shown === 1 && k.c.offset.x === 7 && k.c.sprites.on === true && k.c.sprites.see === 3 && k.c.sprite(0, true)[0] === 20 && k.r(SPRITE.control) === 5, `${k.c.shown} ${k.c.offset.x} ${k.r(SPRITE.control)}`);
  k.w(XOFF, 9); k.w(XOFF + 1, 0); k.nextFrame();
  check('a later offset write waits again (picture unchanged)', k.c.offset.x === 7);
  k.w(SPRITE.control, 1);                                                  // bit 2 cleared by a write (as *draw/*show/a report do)
  k.nextFrame();
  check('with bit 2 clear the waiting offset goes live at the next latch, as before', k.c.offset.x === 9);
  k.w(SPRITE.control, 5); k.w(XOFF, 3); k.w(XOFF + 1, 0);
  k.w(VID.mode, 2);
  check('a $41 mode write clears $64 (bit 2 too)', k.r(SPRITE.control) === 0);
}
{
  const k = chip();                                                        // bit 2 clear: today's behaviour, no $46 needed
  k.w(VID.mode, 2);
  k.w(XOFF, 5); k.w(XOFF + 1, 0); k.sprite(0, 30, 30, 0);
  k.nextFrame();
  check('bit 2 clear: the offset and the sprite go live at the next latch without a $46 write', k.c.offset.x === 5 && k.c.sprites.on === true && k.c.sprite(0, true)[0] === 30);
}
{
  const k = chip();                                                        // a $46 write that comes after line 39 serves the next frame
  k.w(VID.mode, 2); k.nextFrame();
  k.w(SPRITE.control, 5); k.w(XOFF, 4); k.w(XOFF + 1, 0);
  k.w(0x46, 1, k.bus.frameStart + (LATCH_LINE + 5) * TICKS_PER_LINE);      // past line 39: this frame's latch has happened (nothing waiting for it)
  check('a $46 and an offset written after line 39: not live in this frame', k.c.shown === 0 && k.c.offset.x === 0);
  k.nextFrame(); k.line(100);                                              // painting past line 39 makes the latch
  check('... both live together at the next latch', k.c.shown === 1 && k.c.offset.x === 4);
}
done();
