// SCLD 2 (docs/SCLD2.md; registers: docs/SCLD2_REGISTERS.md; plan: docs/MACHINE_PLAN.md): INVENTED hardware. At
// reset it is the stock video chip. Registers turn on a picture of 256x192, 512x192 or 512x384 (modes 1-6), in 16 or
// 256 colours with no colour clash, from its own 512K of video RAM. It draws through the stock chip's beam, so border,
// frame timing and interrupt are the stock ones.
//
// WATCH (step A): with register $45 bit 0 set, what is written to the stock screen is also drawn into the picture,
// in the "stock view" (place and size: $58-$5A). A write only MARKS its colour cell; marked cells are redrawn from
// stock memory once a frame and before any command, so the picture may lag about a frame (agreed after the
// feasibility review).
// TELL (step B): the video ROM's screen bank (core/video-rom.js) tells the chip what stock memory cannot say: that a
// letter is coming ($4B, with OVER: the chip takes the next 8 pixel rows written to one cell and that cell's colour
// byte as the letter, the shape being the new byte, or old XOR new with OVER, and draws it in its own colours) and
// each scroll (command 5). Command 10 draws a letter told in full (for modes 3-6, which have no stock memory). While the bank is in, the chip uses the ROM's
// register set, and stock screen writes are HELD: drawn from stock memory when the bank closes, unless a letter or
// a copy has drawn their cell meanwhile. Bit 3 of $45 holds writes for machine code: those are not drawn at all.
// COLOURS (step C1): the current colours 0-255 live in the ROM's register set (parameters 26, 27: temporary ink and
// paper; 29, 30: permanent), because stock's colour bytes hold only 0-7. The screen bank tells the chip wherever stock
// changes them: $4D "temporary := permanent" with the stock ATTR_P byte (a permanent colour whose low bits no longer
// match it, as after a POKE, is taken from the byte), $4E "temporary := this stock byte" (the lower lines), $4F small
// operations (permanent := temporary; save and restore temporary, twice; colour bytes drawn in the permanent colours,
// for clears; save and restore the three clearing bytes). The permanent BRIGHT and FLASH are parameter 31 of that
// set: every $4D write sets it from bits 6 and 7 of its byte. A letter coming takes its ink and paper from the temporary colours and BRIGHT and FLASH from the stock
// byte. $4C "a pixel is coming" (PLOT, DRAW, CIRCLE): the next stock write's bit under the mask is the pixel, drawn
// in the temporary ink if set or the cell's recorded paper if clear, when its colour byte is written. BRIGHT picks
// 8-15 for colours 0-7 only, in 16 and 256 colours.
// Each 8x8 cell of the picture has a RECORD: ink, paper, flags (BRIGHT, FLASH). FLASH is done by the display: in a
// flashing cell, in the second phase, pixels of the record's paper show its ink and all others its paper.
// The engine (commands) is busy for the time the RAM slots it takes need, at one invented rate (SLOT_RATE below); a
// register write while it is busy makes the processor wait. Redrawing the watched stock view is charged at the same
// rate, by cell, when the cells are drawn (docs/FPGA_ARCHITECTURE.md 8.1 and 8.2, owner 2026-12-05). Of version 2's
// registers, those not listed under VID read 0.
//
// WINDOWS (step B2): eight window records (window 0 is the stock view; 2-7 programs' windows, opened by *window in the
// QL's style through a channel driver); commands 1 clear, 2 scroll up, 3 a letter at the window's cursor (a new line
// at the bottom waits for the next letter, then the window scrolls if its bit 4 says so), 4 a box in ink or paper.
// While a window 2-7 is open, the stock view draws nothing in its cells.
//
// BIGGER SCREENS (step D1; docs/STEP_D_RUNBOOK.md): modes 3-6. The window at $E0-$E5 shows video memory banks $48 to
// $48+5 of 64 ($49). Cell records and the covered map go by the mode (at most 64 x 48 = 3,072 cells). Window 0 is the
// whole screen; the stock view is a separate thing there, drawn by the watch, doubled to fill the screen. A watched
// write is never held there, so the latest drawing wins; "letter coming", "pixel coming" and colour fill act in modes
// 1 and 2 only. Command 7 is a line with stock DRAWLN's own pixels, command 8 one point. In the ROM's register set,
// window 0, commands 1, 2 and 4 clear in the permanent colours (parameters 29, 30, 31). $5D keeps the coordinates' high bits for the ROM.
// BASIC cannot reach these modes yet (step D2).
// DRAWING COMMANDS (docs/SCLD2_DRAWING_BRIEF.md; lab version 3, the FPGA still has version 2): parameter 15 gives commands
// 4, 7 and 8 the colour rule ("clash") and command 4 OVER, FLIP and outline; $52 bit 5 is "flip pending"; command 12 is
// FILL, whose two work maps are in video banks 56-61. In an FPGA (not designed or measured; brief 11): mostly engine
// program, a spread unit, 384 waiting bits and a few flags; no new block RAM, nothing outside. Not tried on a Pi 400.
// In an FPGA (D1; NOT designed or measured): the pictures in a RAM chip outside the FPGA (192K a picture; a 16-bit
// 10 ns chip is the review's suggestion), shared by the display (two output lines per 2068 line in modes 5 and 6),
// the engine and the processor; a 6-bit bank base register added to the window's bank number; block RAM for the cell
// records (3 bytes x 3,072 cells, twice that with two pictures) and the covered map (3,072 bits); a line state
// machine with 17-bit adders (error term, long side, short side, a step counter) and two 16-bit position counters
// with a clip test; block copies by memory words, with read-modify-write for the odd pixel in 16 colours. How the
// three share that RAM, the video output's clock and the real engine speed are unknown. The clearing colours: on a
// $4D write, two data bits copied into 2 flip-flops (parameter 31's); three more bytes and two operations to save and
// restore the clearing colours. NOT counted: the watched stock view, which the simulator draws for free. In modes 5
// and 6 a marked stock cell is 256 picture pixels; a stock screen rewritten whole every frame is 196,608 pixel writes
// a frame, an ESTIMATE (the D1 code review's) of about 14 ms at the invented copy rate: nearly the whole frame of
// engine and video memory time. Whether a real chip keeps up is unknown. Not tried on a Pi 400.
//
// In an FPGA (steps A and B): the video logic sees the processor's writes to 16384-23295 and marks a cell (768 bits, twice: marked
// and held); for a letter coming it also needs the byte each write replaces (stock RAM inside the FPGA, read first,
// or a copy of the 6K of pixels); a small engine draws marked cells, letters and copies into video RAM; the cell records (768 x 3 bytes)
// sit in block RAM beside the display, which reads them for FLASH. NOT designed or measured in an FPGA: how the
// engine, the display and the processor share video RAM, and how long a wait may be. Not tried on a Pi 400.
"use strict";

import { PALETTE } from './scld.js';
import { FRAME_W, FRAME_H, SCREEN_X, SCREEN_H } from './raster.js';
import { VIDEO_BANK, BANK_SIZE } from './mapper.js';
import { MASTER_HZ, TICKS_PER_VT, VT_PER_LINE, LINES } from './clock.js';

export const VIDEO_PART_BIT = 1, VIDEO_VERSION = 2;
export const VID = {
  version: 0x40, mode: 0x41, entry: 0x42, colour: 0x43, banks: 0x44, link: 0x45, windowBase: 0x48, ramBanks: 0x49,
  regset: 0x4A, coming: 0x4B, pixel: 0x4C, tempFromPerm: 0x4D, tempFromByte: 0x4E, colourOp: 0x4F,
  pindex: 0x50, pdata: 0x51, command: 0x52, window: 0x53, rindex: 0x54, rdata: 0x55, aindex: 0x56, adata: 0x57,
  viewLeft: 0x58, viewTop: 0x59, viewScale: 0x5A, recordIndex: 0x5B, recordData: 0x5C, coordHigh: 0x5D, stringData: 0x5E,
};
export const LINK = { watch: 1, rom: 4, hold: 8 };
export const COMMAND = { stop: 0, clear: 1, scroll: 2, cursorLetter: 3, box: 4, copy: 5, copyKeyed: 6, line: 7, point: 8, letter: 10, grab: 11, fill: 12, string: 13, circle: 14 };
// A string (command 13, then a code a write to $5E; lab version 3; docs/SCLD2_DRAWING_BRIEF.md 6). Parameters: 16 font, 17
// and 18 the first and last code allowed, 19 the flags below; 24-28 as command 10. The answers: letters done, then why it
// closed. The fonts are eight of 2K (256 shapes of 8 bytes) in video memory banks 62-63, from video address $7C000.
export const STRING_FLAGS = { bold: 1, cursor: 2 };
export const STRING_END = { open: 0, rightEdge: 1, code: 2, windowFull: 3 };
export const FONT_BANK = 62, FONT_BYTES = 2048;
const STRING = { font: 16, first: 17, last: 18, flags: 19, column: 24, row: 25 };
const SHAPE_SLOTS = 4;                                        // a letter's 8 shape bytes, read as words
// FILL (command 12, lab version 3; docs/SCLD2_DRAWING_BRIEF.md 5): its two bit maps, W ("may be filled, not reached") and
// then P, lie from video memory bank 56 (banks 56-61 are FILL's; 62-63 are fonts and no FILL touches them). A map row is
// width / 8 bytes, the leftmost dot the top bit of the first byte; it is read and written in 32-bit words. Answers: 1
// finished, 2 stopped.
export const FILL_BANK = 56;
export const FILL_ANSWER = { finished: 1, stopped: 2 };
// Questions (step C2, for machine code; BASIC's POINT, ATTR and SCREEN$ read stock memory in modes 1 and 2): the
// answer is read from $57, from index 0. point x, y: set (not the cell's paper), colour, inside the window; cell
// column, row: 8 bytes (a bit a pixel, set = not paper), ink, paper, flags; screen: width, height (two bytes each),
// columns, rows, colours (two bytes), pictures.
// Registers of step F ($46 shown, $47 drawn, $65 frame counter). Latched values take effect at the start of the line
// before the first picture line (line 39 of the 262), so interrupt code's writes show in the same frame.
export const SPRITE = { select: 0x60, data: 0x61, see: 0x62, background: 0x63, control: 0x64 };
export const SPRITES = 64, SPRITE_SIZE = 16, SPRITES_PER_LINE = 16, SHAPE_BANK = 48;
export const MOTION = { shown: 0x46, drawn: 0x47, frame: 0x65, lineLow: 0x66, lineHigh: 0x67, xLow: 0x68, xHigh: 0x69, yLow: 0x6A, yHigh: 0x6B };
const TALLEST_AREA = 368;                                 // BASIC's lines in modes 5 and 6: no sprite shows below, unless $64 bit 3
const SPRITE_LINES = 384;                                 // ... and then the whole picture's lines
export const LATCH_LINE = 39, TICKS_PER_LINE = VT_PER_LINE * TICKS_PER_VT;
export const QUESTION = { point: 0x80, cell: 0x81, screen: 0x82, touches: 0x83, overlap: 0x84 };
export const STATUS = { busy: 0x80, full: 0x40, flipPending: 0x20, refused: 0x01 };
// The drawing commands' option byte, parameter 15 (docs/SCLD2_DRAWING_BRIEF.md 4.1, 5.1; lab version 3 only). paper:
// command 4 (operation 0) and FILL paint in paper, not ink. rule: the colour rule ("clash"), a cell that gets a dot takes
// the command's ink, paper, BRIGHT and FLASH. operation: command 4's set, OVER, FLIP (3 refused). outline: command 4's
// frame. ruleB: FILL by colour number. Values 0 and 1 are what the chip of version 2 takes.
export const DRAW15 = { paper: 0x01, rule: 0x02, operation: 0x0C, over: 0x04, flip: 0x08, outline: 0x10, ruleB: 0x20 };
const BOX_SET = 0, BOX_OVER = 1, BOX_FLIP = 2, BOX_REFUSED = 3;
// The version of the lab's chip: 3 has the drawing commands of the brief, 2 is the chip the FPGA has (all of the brief off;
// the FPGA comparisons use it until part G4). $40 reads 3 in version 3, VIDEO_VERSION (2) in version 2.
export const LAB_VERSION = 3;
// $4F: permanent := temporary; save temporary in slot 1 or 2, restore it; colour bytes drawn in the permanent colours
// (clears) on, off; save, restore the clearing colours (parameters 29-31, one slot). The ROM's register set parameters
// that hold the current colours. permFlags: the permanent BRIGHT (bit 2) and FLASH (bit 3), as a record's flags.
export const COLOUR_OP = { fillOff: 0, permFromTemp: 1, save1: 2, restore1: 3, save2: 4, restore2: 5, fillOn: 6, saveClear: 7, restoreClear: 8 };
export const COLOURS_AT = { tempInk: 26, tempPaper: 27, permInk: 29, permPaper: 30, permFlags: 31 };
const FLAGS_AT = 28;                                         // parameter 28: flags, as a window record's byte 8
// Parameter 28 bits 4 and 5 (command 10 only): take BRIGHT / FLASH from the cell's own record, not from bits 2 / 3
// (BRIGHT 8 and FLASH 8, "as it was"). In an FPGA: a 2-bit mux on the flag source.
const KEEP_BRIGHT = 0x10, KEEP_FLASH = 0x20;
// Stock's attribute bits 6 (BRIGHT) and 7 (FLASH) as a record's flags bits 2 and 3.
const flagsOfByte = (byte) => (byte >> 4) & 0x0C;
const DEFAULT_INK = 0, DEFAULT_PAPER = 7;
const SCREEN = 0x4000, ATTRS = 0x5800, SCREEN_END = 0x5B00, LOG_LENGTH = 40;
// STOCK_CELLS: the stock screen's 32 x 24. MOST_CELLS: the picture's, 64 x 48 in modes 5 and 6.
const STOCK_CELLS = 768, MOST_CELLS = 64 * 48;
// VIDEO_BANKS: how many banks the window at $E0 shows. $48 is its first bank, 0 to the highest that keeps it inside.
export const VIDEO_BANKS = 6, VIDEO_RAM_BANKS = 64, VRAM_SIZE = VIDEO_RAM_BANKS * BANK_SIZE;
export const HIGHEST_WINDOW_BASE = VIDEO_RAM_BANKS - VIDEO_BANKS;
// Engine speed (INVENTED, docs/FPGA_ARCHITECTURE.md 8.1): RAM slots a second (a slot is one access to one 16-bit word
// of the picture's RAM), the same in every mode and at every CPU speed: 2.016 ticks a slot, 889 slots a 2068 line.
// What a command takes in slots is counted by the rules of core/slot-count.js (and below, in the tally).
export const PICTURE_BYTES = 24 * BANK_SIZE;
export const SLOT_RATE = 14e6;
const ticksOf = (slotCount) => Math.ceil(slotCount * MASTER_HZ / SLOT_RATE);
// lineBytes: one picture line in video RAM, left to right, lines one after another from the top. cols, rows: text
// cells of 8 x 8. view: what a mode write sets the stock view's scale ($5A) to: normal in modes 1 and 2, filling the
// screen in modes 3-6.
const shape = (id, width, height, colours, view = 0) => ({
  id, name: `${width}×${height}, ${colours} colours`, width, height, colours, lineBytes: width * Math.log2(colours) / 8,
  cols: width / 8, rows: height / 8, view,
});
export const MODES = [
  { id: 0, name: 'Stock picture' },
  shape(1, 256, 192, 16), shape(2, 256, 192, 256),
  shape(3, 512, 192, 16, 1), shape(4, 512, 192, 256, 1),
  shape(5, 512, 384, 16, 3), shape(6, 512, 384, 256, 3),
];

const rgbaOf = (r, g, b) => (0xFF000000 | (b << 16) | (g << 8) | r) >>> 0;
// At reset: entries 0-15 are the stock colours; entry n from 16 up is n read as RRRGGGBB.
export const defaultColour = (n) => (n < 16 ? PALETTE[n]
  : [Math.round((n >> 5) * 255 / 7), Math.round(((n >> 2) & 7) * 255 / 7), (n & 3) * 85]);
const s16 = (lo, hi) => (((hi << 8) | lo) << 16) >> 16;

export function createScld2(scld, { version = LAB_VERSION } = {}) {
  const drawing = version >= 3;
  const ram = new Uint8Array(VRAM_SIZE);                    // cleared at power-on, kept through Reset
  // Two pictures (step F): picture p is the 196,608 bytes from p x 196,608 (banks 0-23 and 24-47). `pic` is the one
  // drawn on ($47), `shownPic` the one displayed ($46, latched at line 39). FPGA: +24 added to the bank number.
  const pictures = [0, 1].map((p) => ram.subarray(p * PICTURE_BYTES, (p + 1) * PICTURE_BYTES));
  let pic = pictures[0], shownPic = pictures[0], drawn = 0, shown = 0;
  const palette = new Uint8Array(256 * 3), rgba = new Uint32Array(256);
  let mode = 0, entry = 0, part = 0, link = 0, regset = 0, viewLeft = 0, viewTop = 0, viewScale = 0;
  // Two register sets (docs/SCLD2_REGISTERS.md, "Register set"): 0 the programs', 1 the ROM's.
  const sets = [0, 1].map(() => ({ index: 0, params: new Uint8Array(32), window: 0, high: 0 }));
  let windowBase = 0;                                       // $48
  // The engine's own tally of RAM slots, always on (docs/FPGA_ARCHITECTURE.md 8.1): what the command now running has taken, by the
  // rules of core/slot-count.js 2.8. `quiet`: a letter counts its rows itself, not its pixels. The slot counter (core/slot-count.js; a
  // measurement, null unless one is attached) is told the same work, to show it per line; it never changes the time.
  let slots = null, tally = 0, quiet = false, watchWork = 0;
  const countGfx = (n) => { tally += n; if (slots !== null) slots.gfx(n); };
  const countRead = (a, b) => { const n = b > a ? ((b - 1) >> 1) - (a >> 1) + 1 : 0; tally += n; if (slots !== null) slots.read(a, b); };
  const countWrite = (a, b) => { const n = b > a ? ((b - 1) >> 1) - (a >> 1) + 1 : 0; tally += n; if (slots !== null) slots.write(a, b); };
  // The engine is busy for `n` more slots, from now (or when it is free).
  function chargeSlots(n, tick = scld.bus ? scld.bus.ticks : 0) { busyUntil = Math.max(busyUntil, tick) + ticksOf(n); }
  // Cells drawn by the watch (viewCell) are added up, and charged once when a batch of them is done (not a rounding up for each cell): at the
  // end of a flush or a redraw, when the bank closes, or when the engine is next asked or waited for.
  function settleWatch() { if (watchWork > 0) { chargeSlots(watchWork); watchWork = 0; } }
  // The shape drawn in: the mode's. In mode 0, where nothing is drawn, 256 x 192's.
  let shapeNow = MODES[1];
  let bankIn = false, status = 0, busyUntil = 0, rindex = 0, answers = new Uint8Array(0), aindex = 0;
  // Step C3: the cell records read and written in turn ($5B: a write goes back to the first; $5C: ink, paper, flags of
  // cell 0, then cell 1 ...), so a picture's colours can be saved and loaded. FPGA: a second port on the record RAM.
  let recordAt = 0;
  // The string open ($5E writes draw its letters), or null: the answers it keeps (letters done, why it closed).
  let text = null;
  // FILL: worked out at once and its time charged, as every command. Until the time is over, `fill` keeps what each painted
  // cell held, with the times its painting starts and ends, so that command 0 can put back the cells not begun. Null: no
  // FILL is running. The processor cannot wait out a part of it: whatever waits for the engine ends the FILL (waitFree).
  let fill = null;
  const filling = () => fill !== null && (scld.bus ? scld.bus.ticks : 0) < fill.end;
  const FILL_MAPS = FILL_BANK * BANK_SIZE, maps = new DataView(ram.buffer, ram.byteOffset, ram.byteLength);
  const waiting = new Uint8Array(MODES[6].height), lookedAt = new Uint8Array(MODES[6].height);   // a bit a row each
  // A letter coming ($4B): null, or { over, cell, rows } until its colour byte is written.
  let coming = null;
  // A pixel coming ($4C): null, or { mask, cell, on } until its colour byte is written.
  let pixel = null, permFill = false;
  const saved = [new Uint8Array(2), new Uint8Array(2)];      // $4F saves of the temporary colours
  const savedClear = new Uint8Array(3);                      // $4F save of the clearing colours (29-31)
  const told = new Uint8Array(32), stringShape = new Uint8Array(8);   // a letter's parameters, as command 10 takes them
  // Cell records of the picture's cells, row by row (cols x rows of the mode): ink, paper, flags (bit 2 BRIGHT, bit 3
  // FLASH).
  // One set for each picture (step F; FPGA: a second 9,216 byte record RAM). recInk, recPaper, recFlags and cur are
  // the drawn picture's set, swapped by $47; the display reads the shown picture's (shownRec).
  const recSets = [0, 1].map(() => ({ ink: new Uint8Array(MOST_CELLS), paper: new Uint8Array(MOST_CELLS).fill(7), flags: new Uint8Array(MOST_CELLS), flash: 0 }));
  let cur = recSets[0], shownRec = recSets[0], recInk = cur.ink, recPaper = cur.paper, recFlags = cur.flags;
  // $46 and the frame counter. The shown picture is latched at line 39 (latchTo); `latched` says this frame's has happened.
  let shownAsked = 0, pendingShown = 0, shownDirty = false, frames = 0, latched = false;
  // The view offset (step F2): $68-$69 x, $6A-$6B y, 16 bits each, signed; a value commits to the pending copy when its high byte is
  // written, and goes live at the latch with $46. y is counted as the chip's top line (BASIC's *camera writes the negative of PLOT's y).
  // The display shows picture pixel (x + xOffset, line + yOffset) at screen (x, line): x wraps at the width, y at BASIC's lines (the
  // 176 or 368 above the lower screen, which is not moved: docs/STEP_F_PLAN.md 1.4).
  let xAsked = 0, yAsked = 0, xLow = 0, yLow = 0, xPending = 0, yPending = 0, offsetDirty = false, xOffset = 0, yOffset = 0, heldLine = 0;
  // Sprites (step F3; docs/STEP_F_PLAN.md 2.1): 64 records of 8 bytes, a shadow copy the processor writes through $60/$61 and a live copy the
  // display uses, copied at the latch when $64 bit 1 (go) is set. Bytes: 0-1 x, 2-3 y (signed, the line of its top from the top), 4 shape,
  // 5 flags (0 visible, 1 mirrored, 2 upside down). Shapes: 256 bytes each, 16 x 16, one byte a pixel, in video banks 48-55.
  // FPGA: two 512-byte RAMs, a per-line list of 16 built in the line before it is drawn; none of it designed or measured.
  const shadow = new Uint8Array(SPRITES * 8), live = new Uint8Array(SPRITES * 8);
  let spriteAt = 0, seeAsked = 0, bgAsked = 0, ctlAsked = 0, seeLive = 0, bgLive = 0, onLive = false, allLive = false, liveList = [];
  const touchedSprite = new Uint8Array(8), touchedBack = new Uint8Array(8);       // $83: a bit for each sprite, since last asked
  // The simulator's own working copy of the live records, made when they change (not every line): each shown sprite's column, top line,
  // shape start and flips (0 or 15, XORed onto the row or column), and for each picture line the sprites on it, lowest numbers first, 16 at
  // most. The shape pixels are not copied: they are read from video RAM when used, as the chip does.
  const spriteX = new Int32Array(SPRITES), spriteY = new Int32Array(SPRITES), spriteShape = new Int32Array(SPRITES);
  const mirrorOf = new Uint8Array(SPRITES), upsideOf = new Uint8Array(SPRITES);
  const lineCount = new Uint8Array(SPRITE_LINES), lineIds = new Uint8Array(SPRITE_LINES * SPRITES_PER_LINE);
  function listLive() {
    liveList = [];
    lineCount.fill(0);
    for (let n = 0; n < SPRITES; n++) {
      const flags = live[n * 8 + 5];
      if (!(flags & 1)) continue;
      liveList.push(n);
      const y = s16at(live, n, 2);
      spriteX[n] = s16at(live, n, 0); spriteY[n] = y; spriteShape[n] = SHAPE_BANK * BANK_SIZE + live[n * 8 + 4] * 256;
      mirrorOf[n] = flags & 2 ? 15 : 0; upsideOf[n] = flags & 4 ? 15 : 0;
      for (let py = Math.max(y, 0), end = Math.min(y + SPRITE_SIZE, SPRITE_LINES); py < end; py++) {
        if (lineCount[py] < SPRITES_PER_LINE) lineIds[py * SPRITES_PER_LINE + lineCount[py]++] = n;
      }
    }
  }
  function clearSprites() {
    shadow.fill(0); live.fill(0); spriteAt = 0; ctlAsked = 0; onLive = false; allLive = false; liveList = []; lineCount.fill(0);
    touchedSprite.fill(0); touchedBack.fill(0);
  }
  function showNow(p) {
    shown = p; shownAsked = pendingShown = p; shownDirty = false; shownPic = pictures[p]; shownRec = recSets[p];
    xAsked = yAsked = xLow = yLow = xPending = yPending = xOffset = yOffset = 0; offsetDirty = false;
  }
  function applyLatch() {
    const flipNow = shownDirty;
    if (shownDirty) { shown = pendingShown; shownPic = pictures[shown]; shownRec = recSets[shown]; shownDirty = false; }
    // "With flip" ($64 bit 2, set by *FLIP): the offset and the sprite state wait for a frame that also shows a new picture (FPGA: one
    // register bit gating the latch enables).
    if ((ctlAsked & 4) && !flipNow) return;
    if (offsetDirty) { xOffset = xPending; yOffset = yPending; offsetDirty = false; }
    // Sprites (F3): $62, $63 and $64 bit 0 go live; the records too, if "go" ($64 bit 1) was set, and the copy clears it.
    seeLive = seeAsked; bgLive = bgAsked; onLive = (ctlAsked & 1) !== 0; allLive = (ctlAsked & 8) !== 0;
    if (ctlAsked & 2) { live.set(shadow); ctlAsked &= 13; listLive(); }
  }
  // Apply what is waiting if this frame's latch time has come by `tick` (Infinity: the frame is over).
  function latchTo(tick) {
    if (latched || tick < (scld.bus ? scld.bus.frameStart : 0) + LATCH_LINE * TICKS_PER_LINE) return;
    applyLatch();
    latched = true;
  }
  // $47. Marked cells are drawn into the old picture first, as every command does.
  function drawOn(p, flushFirst = true) {
    if (flushFirst) {
      flush();
      // Held cells (a stock write while the bank is in, drawn at release) go into the old picture too, not the new one.
      for (const cell of held) if (marks[cell] === 2) { marks[cell] = 0; if (watching()) viewCell(cell); }
      settleWatch();
    }
    drawn = p; pic = pictures[p]; cur = recSets[p]; recInk = cur.ink; recPaper = cur.paper; recFlags = cur.flags;
  }
  // Marks, by stock cell: 1 marked (redraw from stock memory soon); 2 held (redraw when the bank closes); 3 settled
  // (drawn by a copy while the bank is in: further held writes there are not drawn).
  const marks = new Uint8Array(STOCK_CELLS);
  const marked = [], held = [];
  // For the lab, not part of the machine: what the chip was told, and how much of the stock screen it followed.
  const log = [], seen = { bitmap: 0, attribute: 0, redraws: 0, letters: 0, copies: 0, held: 0, waits: 0, waitTicks: 0, pixels: 0, filled: 0, repainted: 0, points: 0, blockLines: 0 };
  const note = (words) => { log.push(words); if (log.length > LOG_LENGTH) log.shift(); };
  const current = () => sets[regset & 1 || bankIn ? 1 : 0];
  const rom = sets[1].params;                               // the current colours (COLOURS_AT)
  function defaultColours() { rom[26] = rom[29] = DEFAULT_INK; rom[27] = rom[30] = DEFAULT_PAPER; }
  // BRIGHT picks 8-15 for colours 0-7 only (agreed), in both 16 and 256 colours.
  const shade = (c, bright) => (bright && c < 8 ? c | 8 : c) & colourMask();
  // Modes 1 and 2: the stock screen's size. There window 0 is the stock view, and the screen bank's "letter coming",
  // "pixel coming", colour fill and held writes act.
  const stockSized = () => mode === 1 || mode === 2;
  const cellCount = () => shapeNow.cols * shapeNow.rows;

  // ---- pixels and records ------------------------------------------------------------------------------------------
  function setPixel(x, y, colour) {
    const { width, height, lineBytes, colours } = shapeNow;
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    if (!quiet) { const n = colours === 256 ? 1 : 2; tally += n; if (slots !== null) slots.pixelWrite(colours); }
    if (colours === 256) pic[y * lineBytes + x] = colour;
    else {
      const at = y * lineBytes + (x >> 1);
      pic[at] = x & 1 ? (pic[at] & 0xF0) | (colour & 15) : (pic[at] & 0x0F) | ((colour & 15) << 4);
    }
  }
  const pixelOf = (from, x, y) => {
    if (!quiet) { tally += 1; if (slots !== null) slots.pixelRead(); }
    return shapeNow.colours === 256 ? from[y * shapeNow.lineBytes + x] : (from[y * shapeNow.lineBytes + (x >> 1)] >> (x & 1 ? 0 : 4)) & 15;
  };
  const getPixel = (x, y) => pixelOf(pic, x, y);
  // The cell of picture pixel (x, y), which must be on the screen.
  const cellAt = (x, y) => (y >> 3) * shapeNow.cols + (x >> 3);
  function setRecord(cell, ink, paper, flags) {
    if (cell < 0 || cell >= MOST_CELLS) return;
    if (recFlags[cell] & 8) cur.flash--;
    recInk[cell] = ink; recPaper[cell] = paper; recFlags[cell] = flags;
    if (flags & 8) cur.flash++;
  }
  function clearSet(set) { set.ink.fill(0); set.paper.fill(7); set.flags.fill(0); set.flash = 0; }
  function clearRecords() { clearSet(cur); }

  // ---- the stock view ------------------------------------------------------------------------------------------
  // Draw one byte of the stock screen: 8 pixels, from bitmap byte `bits` in colours `attribute`, at stock column
  // col, pixel line y. Fixed stock colour numbers 0-15, so they use palette entries 0-15. FLASH is the display's.
  function viewByte(col, y, bits, attribute, ink = (attribute & 7) | ((attribute & 0x40) >> 3), paper = ((attribute >> 3) & 7) | ((attribute & 0x40) >> 3)) {
    const { width, height, lineBytes, colours, cols } = shapeNow;
    const wide = viewScale & 1 ? 2 : 1, tall = viewScale & 2 ? 2 : 1;
    const left = viewLeft * 8 + col * 8 * wide, top = viewTop * 8 + y * tall;
    for (let dy = 0; dy < tall && top + dy < height; dy++) {
      const line = (top + dy) * lineBytes;
      const rowCells = ((top + dy) >> 3) * cols;
      for (let i = 0, x = left; i < 8 * wide && x < width; i++, x++) {
        if (covered[rowCells + (x >> 3)]) continue;          // an open window lies here
        const colour = bits & (0x80 >> (i >> (wide - 1))) ? ink : paper;
        if (colours === 256) pic[line + x] = colour;
        else { const at = line + (x >> 1); pic[at] = x & 1 ? (pic[at] & 0xF0) | colour : (pic[at] & 0x0F) | (colour << 4); }
      }
    }
  }
  // The stock cell a bitmap address is in.
  const cellOf = (addr) => { const a = addr - SCREEN; return ((((a >> 5) & 0xC0) | ((a >> 2) & 0x38)) >> 3) * 32 + (a & 31); };
  // The address of stock pixel line y (0-191), column 0.
  const lineAddress = (y) => SCREEN | ((y & 0xC0) << 5) | ((y & 7) << 8) | ((y & 0x38) << 2);
  // The picture cell where stock cell (col, row) starts in the view, or -1 if off the picture.
  function pictureCell(col, row) {
    const wide = viewScale & 1 ? 2 : 1, tall = viewScale & 2 ? 2 : 1;
    const c = viewLeft + col * wide, r = viewTop + row * tall;
    return c < shapeNow.cols && r < shapeNow.rows ? r * shapeNow.cols + c : -1;
  }
  // One stock cell from stock memory, and the records of the picture cells it covers. colours: [ink, paper] to draw in
  // instead of the colour byte's (a clear in the permanent colours).
  function viewCell(cell, attribute = scld.ram[ATTRS + cell], colours = null) {
    const col = cell & 31, row = cell >> 5, first = row * 8, stock = scld.ram;
    // The watch redraw is engine work (8.2): rows x words of a row, 16, 32, 32, 64, 64, 128 slots a cell in modes 1-6, charged when drawn.
    const cellSlots = 8 * (viewScale & 2 ? 2 : 1) * (shapeNow.colours === 256 ? 4 : 2) * (viewScale & 1 ? 2 : 1);
    if (slots !== null) slots.gfx(cellSlots);
    watchWork += cellSlots;
    const bright = (attribute & 0x40) >> 3, flags = (attribute & 0x40 ? 4 : 0) | (attribute & 0x80 ? 8 : 0);
    const ink = colours ? colours[0] : (attribute & 7) | bright, paper = colours ? colours[1] : ((attribute >> 3) & 7) | bright;
    for (let y = first; y < first + 8; y++) viewByte(col, y, stock[lineAddress(y) + col], attribute, ink, paper);
    const wide = viewScale & 1 ? 2 : 1, tall = viewScale & 2 ? 2 : 1, at = pictureCell(col, row);
    if (at < 0) return;
    const { cols, rows } = shapeNow;
    for (let dr = 0; dr < tall; dr++) for (let dc = 0; dc < wide; dc++) {
      const cell = at + dr * cols + dc;
      if ((at % cols) + dc < cols && Math.floor(at / cols) + dr < rows && !covered[cell]) setRecord(cell, ink, paper, flags);
    }
  }
  const watching = () => mode !== 0 && (link & LINK.watch) !== 0;
  function redrawView() {
    if (!watching()) return;
    for (let cell = 0; cell < STOCK_CELLS; cell++) viewCell(cell);
    settleWatch();
    marks.fill(0); marked.length = 0; held.length = 0;
    seen.redraws++;
  }
  // Draw the marked cells (not the held ones).
  function flush() {
    if (!marked.length || filling()) return;                 // the watch's cells are drawn after a FILL
    for (const cell of marked) if (marks[cell] === 1) { marks[cell] = 0; if (watching()) viewCell(cell); }
    marked.length = 0;
    settleWatch();
  }
  function mark(cell) {
    // Modes 3-6: never held. The screen bank draws there by commands alone, and each command first draws what is
    // marked, so the latest drawing wins (owner's step D decision 3).
    if (bankIn && stockSized()) {
      if (marks[cell] === 0 || marks[cell] === 1) { if (marks[cell] === 0) held.push(cell); else held.push(cell); marks[cell] = 2; seen.held++; }
      return;
    }
    if (marks[cell] === 0) { marks[cell] = 1; marked.push(cell); }
  }
  // The bank has closed: held cells are drawn from stock memory, settled ones are left.
  function release() {
    coming = null; pixel = null; permFill = false;
    for (const cell of held) {
      if (marks[cell] === 2 && watching()) {
        if (filling()) { marks[cell] = 1; marked.push(cell); continue; }
        viewCell(cell); seen.repainted++;
      }
      marks[cell] = 0;
    }
    held.length = 0;
    settleWatch();
  }
  // A write while a letter is coming: true if it was part of the letter.
  function takeLetter(addr, value) {
    const old = scld.ram[addr];
    if (addr < ATTRS) {
      const a = addr - SCREEN, col = a & 31, y = ((a >> 5) & 0xC0) | ((a >> 8) & 7) | ((a >> 2) & 0x38), cell = (y >> 3) * 32 + col;
      if (coming.cell === -1) coming.cell = cell;
      if (cell !== coming.cell) { coming = null; return false; }
      coming.rows[y & 7] = coming.over ? old ^ value : value;
      return true;
    }
    if (addr - ATTRS !== coming.cell) { coming = null; return false; }
    const cell = coming.cell, bright = value & 0x40;
    told.set(coming.rows, 16);
    told[24] = cell & 31; told[25] = cell >> 5;
    told[26] = rom[COLOURS_AT.tempInk]; told[27] = rom[COLOURS_AT.tempPaper];     // command 10 applies BRIGHT
    told[28] = (coming.over ? 2 : 0) | (value & 0x40 ? 4 : 0) | (value & 0x80 ? 8 : 0);
    coming = null;
    flush();                                                 // the picture up to date before OVER reads it
    settleWatch();
    const tick = scld.bus ? scld.bus.ticks : 0;
    if (slots !== null) slots.engineBegin();
    tally = 0;
    letter(told, STOCK_VIEW);
    if (marks[cell] === 2) marks[cell] = 0;
    endCommand(tick);
    return true;
  }
  // A write while a pixel is coming: true if it was part of it. The pixel byte is held; the colour byte draws the pixel.
  function takePixel(addr, value) {
    if (addr < ATTRS) {
      const cell = cellOf(addr);
      if (pixel.cell !== -1) { pixel = null; return false; }
      const a = addr - SCREEN;
      pixel.cell = cell; pixel.on = (value & pixel.mask) !== 0;
      pixel.x = (a & 31) * 8 + Math.clz32(pixel.mask & 0xFF) - 24;   // the mask's bit, from the left
      pixel.y = ((a >> 5) & 0xC0) | ((a >> 8) & 7) | ((a >> 2) & 0x38);
      return true;
    }
    const cell = addr - ATTRS;
    if (cell !== pixel.cell) { pixel = null; return false; }
    const { on, x, y } = pixel, bright = value & 0x40;
    pixel = null;
    flush();
    const box = windowBox(STOCK_VIEW), px = box.left + x, py = box.top + y, at = (py >> 3) * 32 + (px >> 3);
    if (px < shapeNow.width && py < shapeNow.height && !covered[at]) {
      const ink = shade(rom[COLOURS_AT.tempInk], bright);
      tally = 0;
      setPixel(px, py, on ? ink : recPaper[at]);
      chargeSlots(tally);                                    // the pixel told is a write the chip makes (the counter counts it as watch work)
      setRecord(at, on ? ink : recInk[at], recPaper[at], (value & 0x40 ? 4 : 0) | (value & 0x80 ? 8 : 0));
    }
    if (marks[cell] === 2) marks[cell] = 0;                  // its held write is drawn now
    seen.pixels++;
    return true;
  }
  // A colour byte written while clears are told ($4F fill on): the cell drawn from stock memory in the permanent colours.
  function fillCell(cell, value) {
    flush();
    const bright = value & 0x40;
    viewCell(cell, value, [shade(rom[COLOURS_AT.permInk], bright), shade(rom[COLOURS_AT.permPaper], bright)]);
    if (marks[cell] === 2) marks[cell] = 0;               // (a clear's cells are charged together, when the bank closes or the engine is asked)
    seen.filled++;
  }
  const follower = {
    write(addr, value) {
      if (link & LINK.hold) return;                          // machine code's hold: not drawn at all
      // Nothing is told into a picture a FILL works on: a write is only marked, drawn afterwards. (Writes of $4B-$4F wait
      // for the end, so a letter, pixel or clear told comes after it; one begun before it is given up.)
      if (filling()) { coming = null; pixel = null; mark(addr < ATTRS ? cellOf(addr) : addr - ATTRS); return; }
      // Part of a letter coming: its pixel rows are held like any write; its colour byte draws it (nothing to hold).
      if (coming && bankIn && takeLetter(addr, value)) { if (addr < ATTRS) mark(cellOf(addr)); return; }
      if (pixel && bankIn && takePixel(addr, value)) { if (addr < ATTRS) mark(cellOf(addr)); return; }
      if (permFill && bankIn && addr >= ATTRS) { fillCell(addr - ATTRS, value); return; }
      if (addr < ATTRS) {
        const a = addr - SCREEN, col = a & 31, y = ((a >> 5) & 0xC0) | ((a >> 8) & 7) | ((a >> 2) & 0x38);
        mark((y >> 3) * 32 + col);
        seen.bitmap++;
      } else {
        mark(addr - ATTRS);
        seen.attribute++;
      }
    },
    frame: flush,                                            // once a frame, before the beam draws it
  };
  // The stock chip tells us of writes only while there is something to do.
  const follow = () => { scld.follower = watching() ? follower : null; };

  const edgeColour = (n) => rgba[n];                       // the border: palette entry 0-7 (the stock colour number)
  function setComponent(n, c, value) {
    palette[n * 3 + c] = value;
    rgba[n] = rgbaOf(palette[n * 3], palette[n * 3 + 1], palette[n * 3 + 2]);
  }
  // The entry's three parts go in turn, red green blue, then the next entry: OTIR and INIR work.
  function step() {
    part = (part + 1) % 3;
    if (part === 0) entry = (entry + 1) & 0xFF;
  }

  // One frame row, raster columns from..to, from picture line py. A picture pixel is two columns wide, or one in the
  // modes 512 across.
  // Screen line py shows picture line (py + yOffset) mod A above the lower screen, and the lower screen's own; picture pixel
  // (x + xOffset) mod width at screen x (not in the lower screen). The offset is 0 almost always: the fast path is the old one.
  function paintLine(pixels, row, py, from, to) {
    const { width, lineBytes, colours, cols } = shapeNow, narrow = width === 256 ? 1 : 0, area = areaLines();
    const moved = py < area, source = moved && yOffset !== 0 ? (py + modulo(yOffset, area)) % area : py;
    const xo = moved ? xOffset & (width - 1) : 0;
    const line = source * lineBytes;
    const flashing = shownRec.flash > 0 && scld.flashing, rowCells = (source >> 3) * cols, flags = shownRec.flags;
    const src = shownPic;
    if (xo === 0 && !flashing) {                             // the usual case: no offset, nothing flashing (x never reaches the width here)
      if (colours === 256) {
        if (!narrow) { for (let at = from, i = line + from - SCREEN_X; at < to; at++, i++) pixels[row + at] = rgba[src[i]]; }
        else {                                               // each picture pixel is two columns: look it up once (SCREEN_X is even)
          let at = from;
          if (at & 1 && at < to) { pixels[row + at] = rgba[src[line + ((at - SCREEN_X) >> 1)]]; at++; }
          let i = line + ((at - SCREEN_X) >> 1);
          for (; at + 1 < to; at += 2) { const v = rgba[src[i++]]; pixels[row + at] = v; pixels[row + at + 1] = v; }
          if (at < to) pixels[row + at] = rgba[src[i]];
        }
      }
      else for (let at = from; at < to; at++) { const x = (at - SCREEN_X) >> narrow; pixels[row + at] = rgba[(src[line + (x >> 1)] >> (x & 1 ? 0 : 4)) & 15]; }
      if (onLive && liveList.length) overlay(pixels, row, py, from, to, narrow, width);
      return;
    }
    for (let at = from; at < to; at++) {
      const x = ((at - SCREEN_X) >> narrow) + xo & (width - 1);
      let colour = colours === 256 ? src[line + x] : (src[line + (x >> 1)] >> (x & 1 ? 0 : 4)) & 15;
      if (flashing) {
        const cell = rowCells + (x >> 3);
        if (flags[cell] & 8) colour = colour === shownRec.paper[cell] ? shownRec.ink[cell] : shownRec.paper[cell];
      }
      pixels[row + at] = rgba[colour];
    }
    if (onLive && liveList.length) overlay(pixels, row, py, from, to, narrow, width);
  }
  // ---- sprites on the picture --------------------------------------------------------------------------------------
  const s16at = (rec, n, at) => { const v = rec[n * 8 + at] | (rec[n * 8 + at + 1] << 8); return v & 0x8000 ? v - 0x10000 : v; };
  // The shape pixel of a sprite in `rec` at picture line py, screen column lx (null: outside its 16 x 16, or see-through).
  function shapeColour(rec, n, py, lx, see) {
    const r0 = py - s16at(rec, n, 2), c0 = lx - s16at(rec, n, 0);
    if (r0 < 0 || r0 > 15 || c0 < 0 || c0 > 15) return -1;
    const flags = rec[n * 8 + 5], r = flags & 4 ? 15 - r0 : r0, c = flags & 2 ? 15 - c0 : c0;
    const colour = ram[SHAPE_BANK * BANK_SIZE + rec[n * 8 + 4] * 256 + r * 16 + c];
    return colour === see ? -1 : colour;
  }
  // The lines sprites show on: BASIC's, or with $64 bit 3 the whole picture, the lower screen too.
  const spriteLines = () => (!allLive ? areaLines() : shapeNow.height === 2 * SCREEN_H ? SPRITE_LINES : SCREEN_H);
  // How many sprites are on a picture line (listLive: at most 16, lowest numbers first, those are on top).
  const spritesOn = (py) => (onLive && py < spriteLines() ? lineCount[py] : 0);
  // Draw the sprites on a line of the picture the display has just made (lowest numbers last, so they end on top).
  function overlay(pixels, row, py, from, to, narrow, width) {
    // The picture columns the span [from, to) touches.
    const first = Math.max((from - SCREEN_X) >> narrow, 0), end = Math.min(((to - 1 - SCREEN_X) >> narrow) + 1, width);
    for (let i = spritesOn(py) - 1; i >= 0; i--) {
      const n = lineIds[py * SPRITES_PER_LINE + i], x0 = spriteX[n], mirror = mirrorOf[n];
      const shapeRow = spriteShape[n] + ((py - spriteY[n]) ^ upsideOf[n]) * SPRITE_SIZE;
      for (let lx = Math.max(x0, first), stop = Math.min(x0 + SPRITE_SIZE, end); lx < stop; lx++) {
        const colour = ram[shapeRow + ((lx - x0) ^ mirror)];
        if (colour === seeLive) continue;
        const at = SCREEN_X + (lx << narrow);
        for (let k = 0; k <= narrow; k++) if (at + k >= from && at + k < to) pixels[row + at + k] = rgba[colour];
      }
    }
  }
  // The touch pass, once at the end of each frame, from the live records and the picture that were shown: two drawn sprite pixels in one
  // place touch each other; a sprite pixel over a picture pixel that is not $63 touches the background. It does not depend on painting.
  const occupied = new Int16Array(512);
  function touchPass() {
    if (!mode || !onLive || !liveList.length) return;
    const { width, lineBytes, colours } = shapeNow, area = areaLines(), wide = colours === 256;
    const background = wide ? bgLive : bgLive & 15;          // 16 colours: the low 4 bits of $63
    const down = yOffset !== 0 ? modulo(yOffset, area) : 0, src = shownPic;
    for (let py = 0, end = spriteLines(); py < end; py++) {
      const count = lineCount[py];
      if (!count) continue;
      const moved = py < area;                               // the lower screen has no view offset
      const line = (moved ? (py + down) % area : py) * lineBytes, listAt = py * SPRITES_PER_LINE;       // the picture line shown here (the offset, not flash)
      for (let i = 0; i < count; i++) {
        const n = lineIds[listAt + i], x0 = spriteX[n], mirror = mirrorOf[n];
        const shapeRow = spriteShape[n] + ((py - spriteY[n]) ^ upsideOf[n]) * SPRITE_SIZE;
        for (let lx = Math.max(x0, 0), stop = Math.min(x0 + SPRITE_SIZE, width); lx < stop; lx++) {
          if (ram[shapeRow + ((lx - x0) ^ mirror)] === seeLive) continue;
          const other = occupied[lx] - 1;
          if (other >= 0 && other !== n) { touchedSprite[n >> 3] |= 1 << (n & 7); touchedSprite[other >> 3] |= 1 << (other & 7); continue; }
          occupied[lx] = n + 1;
          // Only the pixel that shows (the lowest sprite number) touches the picture: a pixel hidden under another sprite does not. The
          // display keeps one sprite number a pixel, so this is what an FPGA's line buffer can tell (docs/FPGA_ARCHITECTURE.md).
          const x = (lx + (moved ? xOffset : 0)) & (width - 1);
          const under = wide ? src[line + x] : (src[line + (x >> 1)] >> (x & 1 ? 0 : 4)) & 15;
          if (under !== background) touchedBack[n >> 3] |= 1 << (n & 7);
        }
      }
      for (let i = 0; i < count; i++) { const x0 = spriteX[lineIds[listAt + i]]; occupied.fill(0, Math.max(x0, 0), Math.max(Math.min(x0 + SPRITE_SIZE, width), 0)); }
    }
  }
  // The words of sprite n's shape row at picture line py that columns [x0, x1) of the picture use (a mirrored shape is read from the other end).
  function countShapeRow(n, py, x0, x1) {
    const flags = shadow[n * 8 + 5], r0 = py - s16at(shadow, n, 2), c0 = x0 - s16at(shadow, n, 0), c1 = x1 - s16at(shadow, n, 0);
    const r = flags & 4 ? 15 - r0 : r0, a = flags & 2 ? 16 - c1 : c0, b = flags & 2 ? 16 - c0 : c1;
    const base = SHAPE_BANK * BANK_SIZE + shadow[n * 8 + 4] * 256 + r * 16;
    countRead(base + a, base + b);
  }
  // $84: do sprites n and m, as the processor last wrote them (shadow), overlap now? Answer: overlap, then bit 0 n shown, bit 1 m shown.
  function overlapOf(n, m) {
    n &= 63; m &= 63;
    const nx = s16at(shadow, n, 0), ny = s16at(shadow, n, 2), mx = s16at(shadow, m, 0), my = s16at(shadow, m, 2);
    let hit = 0;
    if (Math.abs(nx - mx) < SPRITE_SIZE && Math.abs(ny - my) < SPRITE_SIZE) {
      for (let y = Math.max(ny, my); y < Math.min(ny, my) + SPRITE_SIZE && !hit; y++) {
        // The shape bytes each sprite's row has in the overlap, read as whole words (8.1: the engine reads two shapes from video memory).
        const x0 = Math.max(nx, mx), x1 = Math.min(nx, mx) + SPRITE_SIZE;
        countShapeRow(n, y, x0, x1); countShapeRow(m, y, x0, x1);
        for (let x = x0; x < x1; x++) {
          if (shapeColour(shadow, n, y, x, seeAsked) >= 0 && shapeColour(shadow, m, y, x, seeAsked) >= 0) { hit = 1; break; }
        }
      }
    }
    return Uint8Array.of(hit, (shadow[n * 8 + 5] & 1) | ((shadow[m * 8 + 5] & 1) << 1));
  }
  // Command 11: the 16 x 16 pixels at x, y (picture, from the top left) of the drawn picture become shape p.
  function grab(p) {
    const x = s16(p[0], p[1]), y = s16(p[2], p[3]), base = SHAPE_BANK * BANK_SIZE + p[8] * 256, { width, height } = shapeNow;
    countGfx(128);                                           // the 256 shape bytes written, as words
    for (let r = 0; r < 16; r++) for (let c = 0; c < 16; c++) {
      const px = x + c, py = y + r;
      ram[base + r * 16 + c] = px < 0 || py < 0 || px >= width || py >= height ? 0 : getPixel(px, py);
    }
  }
  // The stock chip calls this for the picture area, x0..x1 in raster columns, of 2068 line sy. A picture 384 lines
  // high has two lines for it: the second goes to a buffer of its own, which the stock chip puts in the frame's
  // second row (core/scld.js). FPGA: two lines of video output for each 2068 line (not designed).
  let second = null;
  // The slot counter's view of a painted span of 2068 line sy: the words of each picture line the beam shows (two bytes a
  // slot) and the shape words of the sprites on it (8 for each).
  const countArgs = [0, 0, 0, 0];
  function countPaint(sy, from, to) {
    const tall = shapeNow.height === 2 * SCREEN_H, n = tall ? 2 : 1, wordsOfLine = shapeNow.lineBytes >> 1;
    for (let i = 0; i < n; i++) {
      countArgs[2 * i] = wordsOfLine;
      countArgs[2 * i + 1] = spritesOn(n * sy + i) * (SPRITE_SIZE >> 1);
    }
    slots.paint(sy, from, to, countArgs, n);
  }
  function paint(pixels, y, sy, from, to) {
    if (!latched) latchTo(Infinity);                         // painting is always after line 39
    const row = y * FRAME_W;
    if (slots !== null) countPaint(sy, from, to);
    if (shapeNow.height !== 2 * SCREEN_H) { paintLine(pixels, row, sy, from, to); return; }
    paintLine(pixels, row, 2 * sy, from, to);
    paintLine(second, row, 2 * sy + 1, from, to);
  }

  // ---- windows (step B2) -------------------------------------------------------------------------------------------
  // Eight records of 16 bytes (docs/SCLD2_REGISTERS.md, "Windows"): 0 left column, 1 top row, 2 width, 3 height (cells),
  // 4 cursor column, 5 cursor row, 6 ink, 7 paper, 8 flags (0 INVERSE, 1 OVER, 2 BRIGHT, 3 FLASH, 4 scrolls by
  // itself), 9-15 kept for the driver. Window 0 is the stock view in modes 1 and 2 and the whole screen in modes 3-6
  // (BASIC's); 1 is kept; 2-7 are programs' windows, closed (width 0) at reset. While a window 2-7 is open, neither
  // window 0 nor the stock view draws in its cells (the owner's choice for modes 1 and 2, kept for modes 3-6).
  const windows = Array.from({ length: 8 }, () => new Uint8Array(16));
  const covered = new Uint8Array(MOST_CELLS);               // picture cells inside an open window 2-7
  let anyCovered = false;
  function resetWindows() {
    const { cols, rows } = shapeNow;
    windows.forEach((w, n) => { w.fill(0); w[2] = n < 2 ? cols : 0; w[3] = n < 2 ? rows : 0; w[7] = 7; });
    covered.fill(0); anyCovered = false;
  }
  function cover() {
    const { cols, rows } = shapeNow;
    covered.fill(0); anyCovered = false;
    for (let n = 2; n < 8; n++) {
      const w = windows[n];
      for (let r = w[1]; r < Math.min(rows, w[1] + w[3]); r++) for (let c = w[0]; c < Math.min(cols, w[0] + w[2]); c++) { covered[r * cols + c] = 1; anyCovered = true; }
    }
  }
  // The selected window's box on the picture, in pixels, cut to the picture. clipped: it draws nothing in the cells
  // of open windows 2-7.
  function windowBox(n = current().window) {
    const { width, height, cols, rows } = shapeNow;
    if (n === 0) {
      return stockSized() ? { left: viewLeft * 8, top: viewTop * 8, width: width - viewLeft * 8, height: height - viewTop * 8, clipped: true }
        : { left: 0, top: 0, width, height, clipped: true };
    }
    const w = windows[n];
    return { left: w[0] * 8, top: w[1] * 8, width: Math.max(0, Math.min(w[2], cols - w[0])) * 8, height: Math.max(0, Math.min(w[3], rows - w[1])) * 8, clipped: false };
  }
  // The colours commands use are the window record's, except BASIC's: in modes 3-6, with the ROM's register set and
  // window 0, they come from the parameters (docs/STEP_D_REVIEW.md, finding 7). Clears (commands 1, 2, 4) take the
  // permanent colours and flags (parameters 29, 30, 31), as stock's CLS and scroll take ATTR_P; lines and points
  // (7, 8) the temporary ink, with flags from parameter 28, which every letter writes too. Colours not yet shaded by
  // BRIGHT.
  const basicInks = (n) => n === 0 && !stockSized() && current() === sets[1];
  const clearInks = (n) => (basicInks(n) ? { ink: rom[COLOURS_AT.permInk], paper: rom[COLOURS_AT.permPaper], flags: rom[COLOURS_AT.permFlags] & 0x0C }
    : { ink: windows[n][6], paper: windows[n][7], flags: windows[n][8] });
  const drawInks = (n) => (basicInks(n) ? { ink: rom[COLOURS_AT.tempInk], flags: rom[FLAGS_AT] } : { ink: windows[n][6], flags: windows[n][8] & 0x0F });
  const STOCK_VIEW = 0;

  // ---- the engine -------------------------------------------------------------------------------------------------
  // A letter at column, row of window `n`, in ink, paper and flags (0 INVERSE, 1 OVER, 2 BRIGHT, 3 FLASH).
  function drawLetter(n, col, row, pattern, ink, paper, flags) {
    const box = windowBox(n);
    if (col * 8 >= box.width || row * 8 >= box.height) return;
    const x0 = box.left + col * 8, y0 = box.top + row * 8, cell = cellAt(x0, y0);
    if (box.clipped && covered[cell]) return;
    const oldPaper = recPaper[cell], inverse = flags & 1 ? 0xFF : 0, over = flags & 2;
    quiet = true; countGfx(8 * (shapeNow.colours === 256 ? 4 : 2) * (over ? 2 : 1));   // 8 rows of whole words, read too with OVER
    for (let dy = 0; dy < 8; dy++) {
      const bits = pattern[dy] ^ inverse;
      for (let dx = 0; dx < 8; dx++) {
        const on = bits & (0x80 >> dx);
        if (over) { if (on) setPixel(x0 + dx, y0 + dy, getPixel(x0 + dx, y0 + dy) === oldPaper ? ink : paper); }
        else setPixel(x0 + dx, y0 + dy, on ? ink : paper);
      }
    }
    quiet = false;
    setRecord(cell, ink, paper, flags & 0x0C);
    seen.letters++;
  }
  // BASIC's lines: 176 in modes 1-4, 368 in modes 5 and 6; below them the lower screen, which the offset and the sprites leave alone.
  const areaLines = () => (shapeNow.height === 2 * SCREEN_H ? TALLEST_AREA : 176);
  const modulo = (a, n) => ((a % n) + n) % n;
  const colourMask = () => (shapeNow.colours === 256 ? 0xFF : 0x0F);
  // Command 10 (and a letter coming, $4B, always in the stock view): everything in the parameters. BRIGHT (flags bit
  // 2) picks 8-15 for colours 0-7.
  function letter(p, n = current().window) {
    const col = p[24], row = p[25];
    let flags = p[FLAGS_AT] & 0x0F;
    if (p[FLAGS_AT] & (KEEP_BRIGHT | KEEP_FLASH)) {
      const box = windowBox(n), cell = cellAt(box.left + col * 8, box.top + row * 8), own = recFlags[cell] ?? 0;
      if (p[FLAGS_AT] & KEEP_BRIGHT) flags = (flags & ~4) | (own & 4);
      if (p[FLAGS_AT] & KEEP_FLASH) flags = (flags & ~8) | (own & 8);
    }
    const bright = flags & 4;
    // Shaded once, from the colour as given, as everywhere else: shade() cuts it to the mode's colours afterwards.
    drawLetter(n, col, row, p.subarray(16, 24), shade(p[26], bright), shade(p[27], bright), flags);
    // Its held writes are drawn now.
    if (stockSized() && n === STOCK_VIEW && col < 32 && row < 24 && marks[row * 32 + col] === 2) marks[row * 32 + col] = 0;
  }
  // One pixel of window box `box` at (x, y) from its top left, in ink, with flags (0 INVERSE, 1 OVER, 2 BRIGHT, 3
  // FLASH), as stock PLOT chooses and with the record rule of a pixel coming (takePixel): "set" draws the ink and
  // makes it the cell's ink; not set draws the cell's recorded paper. Without OVER, set unless INVERSE. With OVER a
  // pixel counts as set now if it is not the paper: OVER turns it over, OVER with INVERSE leaves it. BRIGHT and FLASH
  // go to the record.
  // clashPaper: null, or with the colour rule the command's paper (not yet shaded): the cell first takes the command's
  // colours (recolour), then the dot is drawn against the new paper, and the record stays the command's.
  function drawPoint(box, x, y, ink, flags, clashPaper = null) {
    if (x < 0 || y < 0 || x >= box.width || y >= box.height) return;
    const px = box.left + x, py = box.top + y, cell = cellAt(px, py);
    if (box.clipped && covered[cell]) return;
    // BRIGHT 8 and FLASH 8 (parameter 28 bits 4, 5): the cell keeps its own flag, as a letter does.
    if (flags & (KEEP_BRIGHT | KEEP_FLASH)) {
      const own = recFlags[cell] ?? 0;
      if (flags & KEEP_BRIGHT) flags = (flags & ~4) | (own & 4);
      if (flags & KEEP_FLASH) flags = (flags & ~8) | (own & 8);
    }
    const colour = shade(ink, flags & 4), clash = clashPaper !== null;
    if (clash && recolour(cell, colour, shade(clashPaper, flags & 4), flags & 0x0C)) countGfx(cellSlots());
    const paper = recPaper[cell], inverse = (flags & 1) !== 0;
    const on = flags & 2 ? (getPixel(px, py) !== paper) === inverse : !inverse;
    setPixel(px, py, on ? colour : paper);
    setRecord(cell, on || clash ? colour : recInk[cell], paper, flags & 0x0C);
    seen.points++;
  }
  // ---- the colour rule (lab version 3) -----------------------------------------------------------------------------
  // The slots of one cell read and written whole: 8 rows of words.
  const cellSlots = () => (shapeNow.colours === 256 ? 64 : 32);
  // The paper of commands 7, 8 and 14 under the colour rule: the window's, or BASIC's temporary paper (parameter 27).
  const paperOf = (n) => (basicInks(n) ? rom[COLOURS_AT.tempPaper] : windows[n][7]);
  const clashOf = (p, n) => (drawing && p[15] & DRAW15.rule ? paperOf(n) : null);
  // A cell whose record is not (ink, paper, flags) is redrawn in them: a dot that is not the RECORDED paper becomes ink,
  // any other paper. Its record follows. True if it was redrawn; the caller charges it.
  function recolour(cell, ink, paper, flags) {
    if (recInk[cell] === ink && recPaper[cell] === paper && recFlags[cell] === flags) return false;
    const old = recPaper[cell], { cols } = shapeNow, x0 = (cell % cols) * 8, y0 = Math.floor(cell / cols) * 8, was = quiet;
    quiet = true;
    for (let y = y0; y < y0 + 8; y++) for (let x = x0; x < x0 + 8; x++) setPixel(x, y, getPixel(x, y) === old ? paper : ink);
    quiet = was;
    setRecord(cell, ink, paper, flags);
    return true;
  }
  // Command 4 with anything of parameter 15 beyond bit 0: the box, or its outline, cell by cell. The colours are those of
  // the plain box (clears'). M, the box's dots in a cell: set (operation 0), turned over between ink and paper (1, OVER),
  // or between the cell's OWN ink and paper (2, FLIP, which changes no record and ignores the colour rule). A cell wholly
  // inside with operation 0 is written only; any other is read and written. With the colour rule the cell first takes the
  // colours (no need when every dot is written anyway), and its record is the command's.
  function boxCells(p, n, x, y, w, h, want) {
    const box = windowBox(n), { cols } = shapeNow, op = (p[15] & DRAW15.operation) >> 2, rule = (p[15] & DRAW15.rule) !== 0 && op !== BOX_FLIP;
    const x0 = Math.max(0, x), x1 = Math.min(box.width, x + w), y0 = Math.max(0, y), y1 = Math.min(box.height, y + h);
    if (x1 <= x0 || y1 <= y0) return;
    const left = box.left + x0, right = box.left + x1, top = box.top + y0, bottom = box.top + y1;
    const { ink, paper, flags } = want, colour = p[15] & DRAW15.paper ? paper : ink;
    for (let cy = top >> 3; cy <= (bottom - 1) >> 3; cy++) for (let cx = left >> 3; cx <= (right - 1) >> 3; cx++) {
      const cell = cy * cols + cx;
      if (box.clipped && covered[cell]) continue;
      const ax = Math.max(left, cx * 8), bx = Math.min(right, cx * 8 + 8), ay = Math.max(top, cy * 8), by = Math.min(bottom, cy * 8 + 8);
      const whole = op === BOX_SET && bx - ax === 8 && by - ay === 8;
      countGfx(whole ? cellSlots() / 2 : cellSlots());
      quiet = true;
      if (rule && !whole) recolour(cell, ink, paper, flags);
      const oldInk = recInk[cell], oldPaper = recPaper[cell];
      for (let py = ay; py < by; py++) for (let px = ax; px < bx; px++) {
        if (op === BOX_SET) setPixel(px, py, colour);
        else setPixel(px, py, getPixel(px, py) === oldPaper ? (op === BOX_OVER ? ink : oldInk) : oldPaper);
      }
      quiet = false;
      if (rule) setRecord(cell, ink, paper, flags);
      else if (op === BOX_OVER) setRecord(cell, ink, oldPaper, flags);
    }
  }
  function drawnBox(p, n) {
    const inks = clearInks(n), flags = inks.flags & 0x0C;
    const want = { ink: shade(inks.ink, flags & 4), paper: shade(inks.paper, flags & 4), flags };
    const x = s16(p[0], p[1]), y = s16(p[2], p[3]), w = s16(p[4], p[5]), h = s16(p[6], p[7]);
    if (!(p[15] & DRAW15.outline)) { boxCells(p, n, x, y, w, h, want); return; }
    if (w <= 0 || h <= 0) return;
    // Up to four boxes one dot thick, each clipped by itself; no dot is in two of them.
    boxCells(p, n, x, y, w, 1, want);
    if (h > 1) boxCells(p, n, x, y + h - 1, w, 1, want);
    if (h > 2) {
      boxCells(p, n, x, y + 1, 1, h - 2, want);
      if (w > 1) boxCells(p, n, x + w - 1, y + 1, 1, h - 2, want);
    }
  }
  // Commands 7 and 8 draw in an area as tall as parameters 12-13 say (0: the window's height): BASIC's graphics area is
  // 176 lines in the 64-column modes (the lower screen is below it), as stock's is. In an FPGA: one comparator, one
  // 16-bit register.
  const areaOf = (box, p) => { const lines = (p[12] | (p[13] << 8)); return lines && lines < box.height ? { ...box, height: lines } : box; };
  // Command 7: a line from x, y to to-x, to-y, the pixels stock DRAWLN ($2813) chooses, with wider numbers. The error
  // term starts at half the long side; each step along the long side adds the short side, and when that reaches the
  // long side takes the long side off and steps along both. The first point is not drawn; the last is. Positions are
  // signed 16 bits, so the sides need 16 bits and the sum 17 (FPGA: 17-bit adders).
  // Parameter 14 bit 0 ("stock's rule", step D3): the line stops at the first point outside the area, as stock DRAW
  // does, and the answers say where it ended: byte 0 is 1 if it stopped early; 1-2 x and 3-4 y (16 bits, from the top)
  // of the last point as stock leaves COORDS: when x is outside, the point before; when y is outside, that point.
  // FPGA: the line state machine stops on the clip test, and holds two 16-bit positions and a flag to read.
  function line(p, n) {
    const box = areaOf(windowBox(n), p), { ink, flags } = drawInks(n), stock = (p[14] & 1) !== 0;
    let x = s16(p[0], p[1]), y = s16(p[2], p[3]);
    const dx = s16(p[8], p[9]) - x, dy = s16(p[10], p[11]) - y, across = Math.abs(dx), down = Math.abs(dy);
    const sx = Math.sign(dx), sy = Math.sign(dy), flat = across >= down;
    const long = flat ? across : down, short = flat ? down : across;
    let sum = long >> 1, stopped = 0;
    const clash = clashOf(p, n);
    for (let i = 0; i < long; i++) {
      sum += short;
      let nx = x, ny = y;
      if (sum >= long) { sum -= long; nx += sx; ny += sy; }
      else if (flat) nx += sx;
      else ny += sy;
      if (stock) {
        if (nx < 0 || nx >= box.width) { stopped = 1; break; }
        if (ny < 0 || ny >= box.height) { x = nx; y = ny; stopped = 1; break; }
      }
      x = nx; y = ny;
      drawPoint(box, x, y, ink, flags, clash);
    }
    if (stock) { answers = Uint8Array.of(stopped, x & 255, (x >> 8) & 255, y & 255, (y >> 8) & 255); aindex = 0; }
  }
  // Command 8: one point at x, y.
  function point(p, n) {
    const { ink, flags } = drawInks(n);
    drawPoint(windowBox(n), s16(p[0], p[1]), s16(p[2], p[3]), ink, flags, clashOf(p, n));
  }
  // Command 14 (lab version 3, brief 7): a circle, centre parameters 0-3, radius 4-5 (negative: nothing), one dot at a
  // time by command 8's rule. The midpoint method; for radius 1-2047 no dot comes twice, so OVER turns each once.
  function circle(p, n) {
    const radius = s16(p[4], p[5]);
    if (radius < 0) return;
    const box = windowBox(n), cx = s16(p[0], p[1]), cy = s16(p[2], p[3]), { ink, flags } = drawInks(n), clash = clashOf(p, n);
    const dot = (x, y) => drawPoint(box, cx + x, cy + y, ink, flags, clash);
    if (radius === 0) { dot(0, 0); return; }
    dot(0, radius); dot(0, -radius); dot(radius, 0); dot(-radius, 0);
    for (let x = 1, y = radius, d = 1 - radius; ; x++) {
      if (d < 0) d += 2 * x + 1;
      else { y--; d += 2 * (x - y) + 1; }
      if (x > y) break;
      dot(x, y); dot(-x, y); dot(x, -y); dot(-x, -y);
      if (x !== y) { dot(y, x); dot(-y, x); dot(y, -x); dot(-y, -x); }
    }
  }
  // Fills and copies move whole bytes where they can (FEASIBILITY_REVIEW.md finding 7); device.perPixel, for the
  // tests, makes them go a pixel at a time, which must give the same picture. FPGA: memory words, the same way.
  // Fill picture line py, pixels from a up to b.
  function fillRun(py, a, b, colour) {
    if (device.perPixel) { for (let px = a; px < b; px++) setPixel(px, py, colour); return; }
    seen.blockLines++;
    const at = py * shapeNow.lineBytes;
    if (shapeNow.colours === 256) { countWrite(at + a, at + b); pic.fill(colour, at + a, at + b); return; }
    if (a & 1) setPixel(a++, py, colour);                    // 16 colours: an odd pixel at either end shares its byte
    if (b & 1 && b > a) setPixel(--b, py, colour);
    countWrite(at + (a >> 1), at + (b >> 1));
    if (b > a) pic.fill((colour & 15) * 17, at + (a >> 1), at + (b >> 1));
  }
  // Fill a box of window n (pixels, from its top left) in colour; whole cells get the colours `inks` as records.
  function fillBox(n, x, y, w, h, colour, inks = clearInks(n)) {
    const box = windowBox(n);
    const from = Math.max(0, x), to = Math.min(box.width, x + w);
    if (to > from) {
      for (let dy = Math.max(0, y); dy < Math.min(box.height, y + h); dy++) {
        const py = box.top + dy;
        if (!box.clipped || !anyCovered) { fillRun(py, box.left + from, box.left + to, colour); continue; }
        for (let px = box.left + from, end = box.left + to; px < end;) {         // a cell's width at a time
          const next = Math.min(end, (px | 7) + 1);
          if (!covered[cellAt(px, py)]) { fillRun(py, px, next, colour); }
          px = next;
        }
      }
    }
    if (!((x | y | w | h) & 7)) {
      const ink = shade(inks.ink, inks.flags & 4), paper = shade(inks.paper, inks.flags & 4);
      for (let r = Math.max(0, y >> 3); r < Math.min(box.height >> 3, (y + h) >> 3); r++) for (let c = Math.max(0, x >> 3); c < Math.min(box.width >> 3, (x + w) >> 3); c++) {
        const cell = cellAt(box.left + c * 8, box.top + r * 8);
        if (!(box.clipped && covered[cell])) setRecord(cell, ink, paper, inks.flags & 0x0C);
      }
    }
  }
  // ---- FILL (command 12, lab version 3) ----------------------------------------------------------------------------
  // Look, spread, paint (brief 5.3), the same steps and the same order of memory words an engine takes, each 32-bit word of
  // a map read or written 2 slots. LOOK at a row when first needed: write W (the dots it may be filled over), clear P.
  // Set P at the seed and its row's waiting bit. SPREAD the waiting rows, down, up, down, until none waits: a word's
  // reached dots (W and P), and the dot carried from the word before, grow sideways through W; they leave W and stay in P;
  // the words above and below get P where their W is set under them. PAINT at the end, cell rows from the top. No list,
  // so none can be full; each spread clears bits of W, so it ends. Returns the painted cells (empty: nothing to do), with
  // what each held and the slots used before and after it.
  function fillPicture(p, n) {
    const { width, height, colours, cols } = shapeNow;
    const sx = s16(p[0], p[1]), sy = s16(p[2], p[3]), painted = [];
    answers = Uint8Array.of(FILL_ANSWER.finished); aindex = 0;
    if (sx < 0 || sy < 0 || sx >= width || sy >= height || covered[cellAt(sx, sy)]) return painted;
    const inks = clearInks(n), flags = inks.flags & 0x0C, ink = shade(inks.ink, flags & 4), paper = shade(inks.paper, flags & 4);
    const colour = p[15] & DRAW15.paper ? paper : ink, rule = (p[15] & DRAW15.rule) !== 0, byColour = (p[15] & DRAW15.ruleB) !== 0;
    const words = width >> 5, stride = words * 4, wMap = FILL_MAPS, pMap = FILL_MAPS + stride * height;
    const wasQuiet = quiet;
    quiet = true;                                           // the slots are counted here, by words
    const seed = getPixel(sx, sy), seedSet = seed !== recPaper[cellAt(sx, sy)];
    waiting.fill(0); lookedAt.fill(0);
    let top = sy, bottom = sy, lowest = sy, highest = sy;    // the rows a sweep goes over; the rows with reached dots
    function look(y) {
      if (lookedAt[y]) return;
      lookedAt[y] = 1;
      countGfx((width * (colours === 256 ? 8 : 4)) / 16 + words * 4);      // the picture's row read; W and P written
      for (let i = 0; i < words; i++) {
        let open = 0;
        for (let x = i * 32; x < i * 32 + 32; x++) {
          const cell = cellAt(x, y);
          const may = !covered[cell] && (byColour ? getPixel(x, y) === seed : (getPixel(x, y) !== recPaper[cell]) === seedSet);
          open = (open << 1) | (may ? 1 : 0);
        }
        maps.setInt32(wMap + y * stride + i * 4, open);
        maps.setInt32(pMap + y * stride + i * 4, 0);
      }
    }
    // One word of a waiting row. carried: a dot coming from the word beside. Returns the dots grown.
    function spreadWord(y, i, carried, again) {
      const at = y * stride + i * 4, reached = maps.getInt32(pMap + at);
      countGfx(2);
      if (!reached && !carried) return 0;
      const open = maps.getInt32(wMap + at);
      countGfx(2);
      let grown = (open & reached) | (carried & open);
      if (!grown) return 0;
      for (let before; before !== grown;) { before = grown; grown = (grown | (grown << 1) | (grown >>> 1)) & open; }
      maps.setInt32(wMap + at, open & ~grown);
      maps.setInt32(pMap + at, reached | grown);
      countGfx(4);
      for (let v = y - 1; v <= y + 1; v += 2) {
        if (v < 0 || v >= height) continue;
        look(v);
        const beside = v * stride + i * 4, w = maps.getInt32(wMap + beside), had = maps.getInt32(pMap + beside), fresh = w & grown & ~had;
        countGfx(4);
        if (!fresh) continue;
        maps.setInt32(pMap + beside, had | fresh);
        countGfx(2);
        waiting[v] = 1;
        if (v < top) top = v;
        if (v > bottom) bottom = v;
      }
      if (grown & 0x80000000 && i > 0) {                     // at the left edge: is the dot left of it open?
        countGfx(2);
        if (maps.getInt32(wMap + at - 4) & 1) {
          const left = maps.getInt32(pMap + at - 4);
          if (!(left & 1)) { maps.setInt32(pMap + at - 4, left | 1); countGfx(4); }
          again.again = true;
        }
      }
      return grown;
    }
    function spreadRow(y) {
      waiting[y] = 0;
      if (y < lowest) lowest = y;
      if (y > highest) highest = y;
      const again = { again: false };
      let carried = 0;
      for (let i = 0; i < words; i++) carried = spreadWord(y, i, carried, again) & 1 ? 0x80000000 | 0 : 0;
      if (!again.again) return;
      carried = 0;                                          // once from right to left
      for (let i = words - 1; i >= 0; i--) carried = spreadWord(y, i, carried, again) & 0x80000000 ? 1 : 0;
    }
    look(sy);
    const seedAt = pMap + sy * stride + (sx >> 5) * 4;
    maps.setInt32(seedAt, maps.getInt32(seedAt) | (0x80000000 >>> (sx & 31)));
    waiting[sy] = 1;
    for (let down = true, any = true; any; down = !down) {
      for (let y = down ? top : bottom; down ? y <= bottom : y >= top; y += down ? 1 : -1) if (waiting[y]) spreadRow(y);
      any = false; top = height; bottom = -1;
      for (let y = 0; y < height; y++) if (waiting[y]) { any = true; if (y < top) top = y; bottom = y; }
    }
    // Paint: cell rows from the top, cells left to right. M, the dots of P in the cell. The maps are never cleared
    // beforehand (at power-on, or after an earlier FILL, they hold anything): a row never looked at counts as empty. The
    // looked-at rows are one unbroken range, so an engine needs its first and last row and a compare.
    for (let cy = lowest >> 3; cy <= highest >> 3; cy++) {
      countGfx(8 * words * 4);                              // the maps' eight rows read
      for (let cx = 0; cx < cols; cx++) {
        const mask = [];
        let any = 0, all = 255;
        for (let dy = 0; dy < 8; dy++) {
          const byte = lookedAt[cy * 8 + dy] ? ram[pMap + (cy * 8 + dy) * stride + cx] : 0;
          mask.push(byte); any |= byte; all &= byte;
        }
        if (!any) continue;
        const cell = cy * cols + cx, x0 = cx * 8, y0 = cy * 8, held = new Uint8Array(64);
        for (let i = 0; i < 64; i++) held[i] = getPixel(x0 + (i & 7), y0 + (i >> 3));
        const before = tally;
        countGfx(cellSlots());
        painted.push({ cell, held, ink: recInk[cell], paper: recPaper[cell], flags: recFlags[cell], before, after: tally });
        if (rule) recolour(cell, ink, paper, flags);
        for (let dy = 0; dy < 8; dy++) for (let dx = 0; dx < 8; dx++) if (mask[dy] & (0x80 >> dx)) setPixel(x0 + dx, y0 + dy, colour);
        if (rule || all === 255) setRecord(cell, ink, paper, flags);     // without the rule only a wholly painted cell
      }
    }
    quiet = wasQuiet;
    return painted;
  }
  // ---- a string (command 13, $5E; lab version 3) --------------------------------------------------------------------
  // Command 13 draws nothing: the count and reason are 0 and the string is open. With the cursor option the window must be
  // one that command 3 takes (2-7, open), else it is refused.
  function openString(p, n) {
    const counted = Uint8Array.of(0, STRING_END.open);       // count and reason 0, also when it is refused
    answers = counted; aindex = 0;
    if (p[STRING.flags] & STRING_FLAGS.cursor && !cursorWindow(n)) { status |= STATUS.refused; return; }
    text = counted;
  }
  function closeString(why) { text[1] = why; text = null; }
  // One code written to $5E. It is read from the parameters in use now: they may change between letters.
  function stringCode(code, tick) {
    const p = current().params, n = current().window;
    if (code < p[STRING.first] || code > p[STRING.last]) { closeString(STRING_END.code); return; }
    const cursor = (p[STRING.flags] & STRING_FLAGS.cursor) !== 0, column = p[STRING.column] + text[0], row = p[STRING.row];
    if (!cursor) {
      const box = windowBox(n);
      if (column * 8 >= box.width || row * 8 >= box.height) { closeString(STRING_END.rightEdge); return; }
    } else if (!cursorWindow(n)) { closeString(STRING_END.windowFull); status |= STATUS.refused; return; }
    flush();                                                 // the picture up to date before it is drawn on
    settleWatch();
    if (slots !== null) slots.engineBegin();
    tally = 0;
    // The shape from the font, bold first (INVERSE is the letter's own, after it).
    const at = FONT_BANK * BANK_SIZE + (p[STRING.font] & 7) * FONT_BYTES + code * 8, shape = stringShape;
    for (let i = 0; i < 8; i++) shape[i] = p[STRING.flags] & STRING_FLAGS.bold ? ram[at + i] | (ram[at + i] >> 1) : ram[at + i];
    countGfx(SHAPE_SLOTS);
    if (cursor) {
      status &= ~STATUS.full;
      told.set(p);
      told.set(shape, 16);
      if (!cursorLetter(told, n)) { closeString(STRING_END.windowFull); endCommand(tick); return; }
    } else {
      told.set(p);
      told.set(shape, 16);
      told[STRING.column] = column; told[STRING.row] = row;
      letter(told, n);
    }
    text[0]++;
    endCommand(tick);
  }
  // Command 0 while a FILL is painting (or before): the cell in work is finished, no other is begun; the rest is put back.
  function stopFill(tick) {
    let until = tick;
    for (const c of fill.painted) {
      if (c.start < tick) { if (c.done > until) until = c.done; continue; }
      const x0 = (c.cell % shapeNow.cols) * 8, y0 = Math.floor(c.cell / shapeNow.cols) * 8, wasQuiet = quiet;
      quiet = true;
      for (let i = 0; i < 64; i++) setPixel(x0 + (i & 7), y0 + (i >> 3), c.held[i]);
      quiet = wasQuiet;
      setRecord(c.cell, c.ink, c.paper, c.flags);
    }
    answers = Uint8Array.of(FILL_ANSWER.stopped); aindex = 0;
    fill = null;
    return until;
  }
  // Copy a box of window n to another place in it; whole cells take their records. Overlaps come out right. What
  // would come from outside the window, or land outside it, is left out.
  // from: { pic, rec } the source picture and its cell records (the drawn picture's own when null); keying: a colour the
  // source's pixels are skipped at (command 6), or -1. A copy from another picture, or keyed, goes pixel by pixel in
  // the window's own rules only where it must: bytes are moved whole when they can be (no keying).
  function copyBox(n, x, y, w, h, tx, ty, from = null, keying = -1) {
    const box = windowBox(n), { left, top, width, height, clipped } = box;
    const srcPic = from ? from.pic : pic, srcRec = from ? from.rec : cur, same = srcPic === pic;
    const free = (dx, dy) => !clipped || !covered[cellAt(left + dx, top + dy)];
    // The part of the box that is inside the window at both places, counted from the box's corner.
    const x0 = Math.max(0, -x, -tx), x1 = Math.min(w, width - x, width - tx);
    const y0 = Math.max(0, -y, -ty), y1 = Math.min(h, height - y, height - ty);
    if (x1 > x0 && y1 > y0) {
      // Whole bytes: any box in 256 colours; in 16, one that starts and ends on a byte at both places.
      const perByte = shapeNow.colours === 256 ? 1 : 2;
      const whole = keying < 0 && !device.perPixel && (perByte === 1 || !(((x + x0) | (tx + x0) | (x1 - x0)) & 1));
      const down = ty > y, back = tx > x;
      for (let i = 0; i < y1 - y0; i++) {
        const dy = down ? y1 - 1 - i : y0 + i;
        if (whole) copyLine(box, x, y + dy, tx, ty + dy, x0, x1, perByte, free, back, srcPic);
        else for (let j = 0; j < x1 - x0; j++) {
          const dx = back ? x1 - 1 - j : x0 + j;
          if (!free(x + dx, y + dy) || !free(tx + dx, ty + dy)) continue;
          const colour = pixelOf(srcPic, left + x + dx, top + y + dy);
          if (colour !== keying) setPixel(left + tx + dx, top + ty + dy, colour);
        }
      }
    }
    if (keying < 0 && !((x | y | w | h | tx | ty) & 7)) {   // whole cells: their records go with them
      const cells = Math.max(w >> 3, 0), lines = Math.max(h >> 3, 0);
      const inside = (px, py) => px >= 0 && py >= 0 && px < width && py < height;
      for (let i = 0; i < lines; i++) {
        const r = ty > y ? lines - 1 - i : i;
        for (let j = 0; j < cells; j++) {
          const c = tx > x ? cells - 1 - j : j;
          const ax = x + c * 8, ay = y + r * 8, bx = tx + c * 8, by = ty + r * 8;
          if (!inside(ax, ay) || !inside(bx, by) || !free(ax, ay) || !free(bx, by)) continue;
          const fromCell = cellAt(left + ax, top + ay), to = cellAt(left + bx, top + by);
          setRecord(to, srcRec.ink[fromCell], srcRec.paper[fromCell], srcRec.flags[fromCell]);
          // Modes 1 and 2, in the stock view: a copy made while the bank is in settles its destination: stock's own
          // moves there are not drawn.
          const stockCell = (by >> 3) * 32 + (bx >> 3);
          if (n === STOCK_VIEW && stockSized() && bankIn && stockCell >= 0 && stockCell < STOCK_CELLS) { if (marks[stockCell] !== 2) held.push(stockCell); marks[stockCell] = 3; }
        }
      }
    }
  }
  // One line of a block copy: columns x0 to x1 of the box from window line sy (at x) to line dyLine (at tx), by bytes.
  // With open windows to keep out of, in pieces that cross no cell edge at either place, taken in the order that
  // reads each piece before it is written over.
  const pieces = [];
  function copyLine(box, x, sy, tx, dyLine, x0, x1, perByte, free, back, srcPic) {
    seen.blockLines++;
    const source = (box.top + sy) * shapeNow.lineBytes, target = (box.top + dyLine) * shapeNow.lineBytes;
    const move = (a, b) => {
      const to = target + (box.left + tx + a) / perByte, at = source + (box.left + x + a) / perByte, end = source + (box.left + x + b) / perByte;
      countRead(at, end); countWrite(to, to + end - at);
      if (srcPic === pic) pic.copyWithin(to, at, end); else pic.set(srcPic.subarray(at, end), to);
    };
    if (!box.clipped || !anyCovered) { move(x0, x1); return; }
    pieces.length = 0;
    for (let a = x0; a < x1;) {
      const b = Math.min(x1, a + 8 - ((x + a) & 7), a + 8 - ((tx + a) & 7));
      if (free(x + a, sy) && free(tx + a, dyLine)) {
        if (pieces.length && pieces[pieces.length - 1] === a) pieces[pieces.length - 1] = b;
        else pieces.push(a, b);
      }
      a = b;
    }
    if (back) for (let i = pieces.length - 2; i >= 0; i -= 2) move(pieces[i], pieces[i + 1]);
    else for (let i = 0; i < pieces.length; i += 2) move(pieces[i], pieces[i + 1]);
  }
  // Commands 5 and 6. Parameter 14: bit 7 "copy from" picture bit 0 (else the drawn picture); command 6 skips the
  // source's pixels of colour parameter 12 and does not take cell records (a keyed copy is not whole cells).
  function copy(p, n = current().window, keyed = false) {
    seen.copies++;
    const q = p[14] & 0x80 ? p[14] & 1 : drawn;
    copyBox(n, s16(p[0], p[1]), s16(p[2], p[3]), s16(p[4], p[5]), s16(p[6], p[7]), s16(p[8], p[9]), s16(p[10], p[11]),
      q === drawn ? null : { pic: pictures[q], rec: recSets[q] }, keyed ? p[12] & colourMask() : -1);
  }
  // Scroll window n up by `rows` cells; the bottom is cleared to its paper.
  function scrollUp(n, rows) {
    const { width, height } = windowBox(n), by = Math.min(rows, height >> 3) * 8, inks = clearInks(n);
    copyBox(n, 0, by, width, height - by, 0, 0);
    fillBox(n, 0, height - by, width, by, shade(inks.paper, inks.flags & 4), inks);
  }
  // True for a window the cursor commands take: 2-7, open.
  const cursorWindow = (n) => n >= 2 && Math.min(windows[n][2], shapeNow.cols - windows[n][0]) > 0 && Math.min(windows[n][3], shapeNow.rows - windows[n][1]) > 0;
  // Command 3: a letter at window n's cursor, which then moves on. A cursor past the right edge goes to the next row;
  // past the bottom, the window scrolls first if it scrolls by itself (bit 4), else "window full" and nothing is
  // drawn. So a new line at the bottom waits for the next letter, as on the QL.
  function cursorLetter(p, n) {
    const w = windows[n], cols = Math.min(w[2], shapeNow.cols - w[0]), rows = Math.min(w[3], shapeNow.rows - w[1]);
    if (n < 2 || cols <= 0 || rows <= 0) { status |= STATUS.refused; return false; }
    if (w[4] >= cols) { w[4] = 0; w[5]++; }
    if (w[5] >= rows) {
      if (!(w[8] & 0x10)) { status |= STATUS.full | STATUS.refused; return false; }
      scrollUp(n, w[5] - rows + 1);
      w[5] = rows - 1;
    }
    const bright = w[8] & 4;
    drawLetter(n, w[4], w[5], p.subarray(16, 24), shade(w[6], bright), shade(w[7], bright), w[8]);
    w[4]++;
    return true;
  }
  // A command is done: the engine is busy for the slots it took (after any watch redraw it waited behind).
  function endCommand(tick) {
    const start = Math.max(tick, busyUntil);
    chargeSlots(tally, tick);
    if (slots !== null) slots.engineEnd(start, busyUntil);
  }
  function command(n, tick) {
    status = 0;
    text = null;                                             // any command closes a string
    if (n === COMMAND.stop) { busyUntil = filling() ? stopFill(tick) : 0; fill = null; return; }
    if (!mode) { status = STATUS.refused; return; }
    flush();                                                 // the picture must be up to date before it is drawn on
    settleWatch();
    if (slots !== null) slots.engineBegin();
    tally = 0;
    const set = current(), p = set.params, w = set.window, rec = windows[w];
    if (n === COMMAND.clear) {
      const { width, height } = windowBox(w), inks = clearInks(w);
      fillBox(w, 0, 0, width, height, shade(inks.paper, inks.flags & 4), inks);
      rec[4] = rec[5] = 0;
    } else if (n === COMMAND.scroll) { scrollUp(w, p[13]); if (rec[5] >= p[13]) rec[5] -= p[13]; status &= ~STATUS.full; }
    else if (n === COMMAND.cursorLetter) cursorLetter(p, w);
    else if (n === COMMAND.box && drawing && p[15] & (DRAW15.rule | DRAW15.operation | DRAW15.outline)) {
      if ((p[15] & DRAW15.operation) >> 2 === BOX_REFUSED) { status = STATUS.refused; if (slots !== null) slots.engineEnd(tick, tick); return; }
      drawnBox(p, w);
    } else if (n === COMMAND.box) {
      const inks = clearInks(w);
      fillBox(w, s16(p[0], p[1]), s16(p[2], p[3]), s16(p[4], p[5]), s16(p[6], p[7]), shade(p[15] & 1 ? inks.paper : inks.ink, inks.flags & 4), inks);
    }
    else if (n === COMMAND.line) line(p, w);
    else if (n === COMMAND.point) point(p, w);
    else if (n === COMMAND.letter) letter(p, w);
    else if (n === COMMAND.copy) copy(p, w);
    else if (n === COMMAND.copyKeyed) copy(p, w, true);
    else if (n === COMMAND.grab) grab(p);
    else if (n === COMMAND.string && drawing) openString(p, w);
    else if (n === COMMAND.circle && drawing) circle(p, w);
    else if (n === COMMAND.fill && drawing) {
      const painted = fillPicture(p, w), t0 = Math.max(tick, busyUntil);
      for (const c of painted) { c.start = t0 + ticksOf(c.before); c.done = t0 + ticksOf(c.after); }
      fill = { painted, end: t0 + ticksOf(tally) };
    }
    else if (n === QUESTION.touches) {
      answers = Uint8Array.of(...touchedSprite, ...touchedBack); aindex = 0;
      touchedSprite.fill(0); touchedBack.fill(0);                // cleared when asked
    }
    else if (n === QUESTION.overlap) { answers = overlapOf(p[0], p[1]); aindex = 0; }
    else if (n === QUESTION.point || n === QUESTION.cell || n === QUESTION.screen) { answers = question(n, p, w); aindex = 0; }
    else { status = STATUS.refused; if (slots !== null) slots.engineEnd(tick, tick); return; }
    endCommand(tick);
    if (n === COMMAND.copy || n === COMMAND.copyKeyed) note(`copy ${s16(p[0], p[1])},${s16(p[2], p[3])} ${s16(p[4], p[5])}x${s16(p[6], p[7])} to ${s16(p[8], p[9])},${s16(p[10], p[11])}`);
  }
  function colourOp(op) {
    const T = COLOURS_AT.tempInk;
    if (op === COLOUR_OP.permFromTemp) { rom[COLOURS_AT.permInk] = rom[T]; rom[COLOURS_AT.permPaper] = rom[T + 1]; }
    else if (op === COLOUR_OP.save1 || op === COLOUR_OP.save2) saved[op === COLOUR_OP.save1 ? 0 : 1].set(rom.subarray(T, T + 2));
    else if (op === COLOUR_OP.restore1 || op === COLOUR_OP.restore2) rom.set(saved[op === COLOUR_OP.restore1 ? 0 : 1], T);
    else if (op === COLOUR_OP.fillOn) permFill = watching() && stockSized();
    else if (op === COLOUR_OP.fillOff) permFill = false;
    else if (op === COLOUR_OP.saveClear) savedClear.set(rom.subarray(COLOURS_AT.permInk, COLOURS_AT.permFlags + 1));
    else if (op === COLOUR_OP.restoreClear) rom.set(savedClear, COLOURS_AT.permInk);
  }
  function question(n, p, w) {
    const { width, height, colours, cols, rows } = shapeNow;
    if (n === QUESTION.screen) return Uint8Array.of(width & 255, width >> 8, height & 255, height >> 8, cols, rows, colours & 255, colours >> 8, 2);
    const box = windowBox(w);
    if (n === QUESTION.point) {
      const x = s16(p[0], p[1]), y = s16(p[2], p[3]);
      if (x < 0 || y < 0 || x >= box.width || y >= box.height) return Uint8Array.of(0, 0, 0);
      const px = box.left + x, py = box.top + y, colour = getPixel(px, py);
      return Uint8Array.of(colour !== recPaper[cellAt(px, py)] ? 1 : 0, colour, 1);
    }
    const col = s16(p[0], p[1]), row = s16(p[2], p[3]), out = new Uint8Array(11);
    if (col < 0 || row < 0 || col * 8 >= box.width || row * 8 >= box.height) return out;
    const x0 = box.left + col * 8, y0 = box.top + row * 8, cell = cellAt(x0, y0);
    for (let dy = 0; dy < 8; dy++) for (let dx = 0; dx < 8; dx++) if (getPixel(x0 + dx, y0 + dy) !== recPaper[cell]) out[dy] |= 0x80 >> dx;
    out[8] = recInk[cell]; out[9] = recPaper[cell]; out[10] = recFlags[cell];
    return out;
  }
  function setWindowBase(value) {
    if (value === windowBase) return;
    windowBase = value;
    device.onWindow?.();
  }
  // A register the engine uses: the processor waits until the engine is free.
  function waitFree(tick) {
    settleWatch();
    if (tick >= busyUntil) fill = null;
    if (tick >= busyUntil || !scld.bus) return;
    fill = null;                                            // the processor waits it out: no stop can come
    seen.waits++; seen.waitTicks += busyUntil - tick;
    scld.bus.stall(busyUntil);
  }

  const device = {
    name: 'SCLD 2', bit: VIDEO_PART_BIT, registers: [0x40, 0x7F],
    ram, log, seen,
    perPixel: false,                                         // for tests: no block copies or fills
    // $48: the first video memory bank the window at $E0 shows. onWindow: told when it changes (the memory part).
    get windowBase() { return windowBase; },
    onWindow: null,
    get mode() { return mode; },
    set slotCounter(counter) { slots = counter; },          // core/slot-count.js: null (off) or a counter
    get link() { return link; },
    get regset() { return regset; },
    record: (cell, picture = drawn) => ({ ink: recSets[picture].ink[cell], paper: recSets[picture].paper[cell], flags: recSets[picture].flags[cell] }),
    get shown() { return shown; },
    get drawn() { return drawn; },
    get frames() { return frames; },
    sprite: (n, liveCopy = false) => Uint8Array.from((liveCopy ? live : shadow).subarray(n * 8, n * 8 + 8)),
    get sprites() { return { on: onLive, see: seeLive, background: bgLive, list: liveList.slice() }; },
    get offset() { return { x: xOffset, y: yOffset }; },
    colours: () => ({ tempInk: rom[26], tempPaper: rom[27], permInk: rom[29], permPaper: rom[30], permFlags: rom[31] }),   // for tests
    windowRecord: (n) => Uint8Array.from(windows[n]),       // for the lab and tests
    coordHigh: (set = 1) => sets[set].high,                 // $5D of a register set (the ROM's is 1), for tests
    // Told by the video ROM part (core/fit): the second ROM switch, and when the screen bank opens and closes.
    onRom: null,
    bankShown(shown) {
      if (shown === bankIn) return;
      bankIn = shown;
      if (!shown) release();
    },
    colour: (n) => [palette[n * 3], palette[n * 3 + 1], palette[n * 3 + 2]],
    // tick: when the change happens, so the beam draws what came before it first. Left out by the lab's tools.
    setColour(n, [r, g, b], tick) {
      if (tick !== undefined) scld.runTo(tick);
      [r, g, b].forEach((value, c) => setComponent(n, c, value));
    },
    setMode(value, tick) {
      if (tick !== undefined) scld.runTo(tick);
      mode = MODES[value] ? value : 0;
      shapeNow = MODES[mode || 1];
      scld.picture = mode ? paint : null;
      scld.edge = mode ? edgeColour : null;
      if (shapeNow.height === 2 * SCREEN_H) {
        second ??= new Uint32Array(FRAME_W * FRAME_H);
        // Coming from a picture of one row a line, perhaps part way down a frame: the lines already shown get their own
        // row twice, so the second rows are never see-through, nor left from an earlier frame of two rows a line.
        if (!scld.secondLines && scld.frame) second.set(scld.frame().rgba);
      }
      scld.secondLines = mode && shapeNow.height === 2 * SCREEN_H ? second : null;
      viewLeft = viewTop = 0;
      viewScale = shapeNow.view;
      fill = null;                                           // a FILL ends; the picture may be part painted
      text = null;
      drawOn(0, false); showNow(0);                          // both pictures' records cleared; the pixels are cleared by *mode (CLS on each)
      clearSet(recSets[1]);
      clearSprites();                                        // sprites hidden, records cleared (shapes stay: they are picture memory)
      busyUntil = 0; recordAt = 0; coming = null; pixel = null; permFill = false;
      for (const s of sets) s.high = 0;
      resetWindows();                                        // a mode write resets all windows
      clearRecords();
      follow();
      redrawView();
    },
    // Register $45. Turning watch on draws the whole stock view. Bit 2 is the second ROM's switch.
    setLink(value, tick) {
      if (tick !== undefined) scld.runTo(tick);
      const was = link;
      link = value & (LINK.watch | LINK.rom | LINK.hold);
      follow();
      if (link & ~was & LINK.watch) redrawView();
      if ((link ^ was) & LINK.rom) device.onRom?.((link & LINK.rom) !== 0);
    },
    beforeWrite(tick) { scld.runTo(tick); flush(); },          // marked cells first, so the write stays on top (F-234)
    // For the DMA: draws what the watch has marked and says when the engine will be free, without stalling (the DMA
    // then stalls once, to the end of its own copy).
    freeAt(tick) {
      scld.runTo(tick);
      fill = null;                                           // the DMA holds the processor until the engine is free: no stop can come
      flush();
      settleWatch();
      if (tick >= busyUntil) return tick;
      seen.waits++; seen.waitTicks += busyUntil - tick;
      return busyUntil;
    },
    // Once a frame, after the frame's end (core/hwregs.js onFrame; the machine calls it after the beam has finished).
    tick() {
      latchTo(Infinity);
      touchPass();                                           // from what this frame showed; values written after line 39 are still waiting
      latched = false;
      frames = (frames + 1) & 0xFF;
    },
    reset() {
      frames = 0; latched = false; seeAsked = bgAsked = seeLive = bgLive = 0;
      entry = 0; part = 0; regset = 0; status = 0; busyUntil = 0; watchWork = 0; recordAt = 0; bankIn = false; coming = null; pixel = null; permFill = false;
      for (const s of sets) { s.index = 0; s.params.fill(0); s.window = 0; }
      setWindowBase(0);
      defaultColours();
      for (const s of saved) s.set([DEFAULT_INK, DEFAULT_PAPER]);
      savedClear.set([DEFAULT_INK, DEFAULT_PAPER, 0]);
      log.length = 0;
      marks.fill(0); marked.length = 0; held.length = 0;
      device.setLink(0);
      for (let n = 0; n < 256; n++) device.setColour(n, defaultColour(n));
      device.setMode(0);
    },
    read(r, tick = 0) {
      if (r === VID.version) return drawing ? LAB_VERSION : VIDEO_VERSION;
      if (r === VID.mode) return mode;
      if (r === VID.entry) return entry;
      if (r === VID.colour) { const value = palette[entry * 3 + part]; step(); return value; }
      if (r === VID.link) return link;
      if (r === VID.regset) return regset;
      if (r === VID.pindex) return current().index;
      if (r === VID.pdata) { const s = current(), v = s.params[s.index]; s.index = (s.index + 1) & 31; return v; }
      if (r === VID.command) {
        settleWatch();
        if (drawing) latchTo(tick);                            // bit 5: a $46 write whose picture is not shown yet
        return status | (tick < busyUntil ? STATUS.busy : 0) | (drawing && shownDirty ? STATUS.flipPending : 0);
      }
      if (r === VID.window) return current().window;
      if (r === VID.rindex) return rindex;
      if (r === VID.rdata) { waitFree(tick); const v = windows[current().window][rindex]; rindex = (rindex + 1) & 15; return v; }
      if (r === VID.aindex) return aindex;
      if (r === VID.adata) { waitFree(tick); const v = answers[aindex] ?? 0; aindex = (aindex + 1) & 0xFF; return v; }
      if (r === VID.viewLeft) return viewLeft;
      if (r === VID.viewTop) return viewTop;
      if (r === VID.viewScale) return viewScale;
      if (r === VID.recordIndex) return 0;
      if (r === MOTION.shown) return shownAsked;
      if (r === MOTION.drawn) return drawn;
      if (r === MOTION.frame) return frames;
      if (r === MOTION.lineLow) { heldLine = Math.floor((tick - (scld.bus ? scld.bus.frameStart : 0)) / TICKS_PER_LINE) % LINES; return heldLine & 255; }   // past the frame's end (an instruction that straddles it): the next frame's line
      if (r === MOTION.lineHigh) return (heldLine >> 8) & 1;
      if (r === SPRITE.select) return spriteAt >> 3;
      if (r === SPRITE.data) { const v = shadow[spriteAt]; spriteAt = (spriteAt + 1) & 511; return v; }
      if (r === SPRITE.see) return seeAsked;
      if (r === SPRITE.background) return bgAsked;
      if (r === SPRITE.control) { latchTo(tick); return ctlAsked; }   // go is clear from line 39, for a program polling it
      if (r === MOTION.xLow) return xAsked & 255;
      if (r === MOTION.xHigh) return (xAsked >> 8) & 255;
      if (r === MOTION.yLow) return yAsked & 255;
      if (r === MOTION.yHigh) return (yAsked >> 8) & 255;
      if (r === VID.recordData) {
        const cell = Math.floor(recordAt / 3), v = [recInk, recPaper, recFlags][recordAt % 3][cell];
        recordAt = (recordAt + 1) % (cellCount() * 3);
        return v;
      }
      if (r === VID.windowBase) return windowBase;
      if (r === VID.ramBanks) return VIDEO_RAM_BANKS;
      if (r === VID.coordHigh) return current().high;
      return r === VID.banks ? VIDEO_BANKS : 0;
    },
    write(r, value, tick = 0) {
      // While a FILL runs a write of $4B-$4F (what the screen bank tells) waits for its end, as a parameter does.
      if (r >= VID.coming && r <= VID.colourOp && filling()) waitFree(tick);
      if (r === VID.mode) { device.setMode(value, tick); note(`mode ${mode}`); }
      else if (r === VID.entry) { entry = value; part = 0; }
      else if (r === VID.colour) {
        scld.runTo(tick);
        setComponent(entry, part, value);
        if (part === 2) note(`colour ${entry} = ${device.colour(entry).join(', ')}`);
        step();
      } else if (r === VID.link) {
        device.setLink(value, tick);
        note(`watch ${link & LINK.watch ? 'on' : 'off'}${link & LINK.rom ? ', video ROM' : ''}${link & LINK.hold ? ', hold' : ''}`);
      } else if (r === VID.regset) regset = value & 1;
      else if (r === VID.coming) { coming = watching() && stockSized() ? { over: (value & 1) !== 0, cell: -1, rows: new Uint8Array(8) } : null; pixel = null; }
      else if (r === VID.pixel) { pixel = watching() && stockSized() && value ? { mask: value, cell: -1, on: false } : null; coming = null; }
      else if (r === VID.windowBase) { if (value <= HIGHEST_WINDOW_BASE) setWindowBase(value); }
      else if (r === VID.coordHigh) current().high = value & 3;
      else if (r === VID.stringData) {
        if (!drawing) return;
        waitFree(tick);                                        // as $51: while the chip is busy
        if (text === null) return;
        scld.runTo(tick);
        stringCode(value, scld.bus ? scld.bus.ticks : tick);
      }
      else if (r === VID.tempFromPerm) {
        // A permanent colour whose low three bits no longer match stock's byte was changed by stock (a POKE): take the byte's.
        if ((rom[COLOURS_AT.permInk] & 7) !== (value & 7)) rom[COLOURS_AT.permInk] = value & 7;
        if ((rom[COLOURS_AT.permPaper] & 7) !== ((value >> 3) & 7)) rom[COLOURS_AT.permPaper] = (value >> 3) & 7;
        rom[COLOURS_AT.tempInk] = rom[COLOURS_AT.permInk]; rom[COLOURS_AT.tempPaper] = rom[COLOURS_AT.permPaper];
        // The permanent BRIGHT and FLASH, which only clears use.
        rom[COLOURS_AT.permFlags] = flagsOfByte(value);
      } else if (r === VID.tempFromByte) { rom[COLOURS_AT.tempInk] = value & 7; rom[COLOURS_AT.tempPaper] = (value >> 3) & 7; }
      else if (r === VID.colourOp) colourOp(value);
      else if (r === VID.pindex) { waitFree(tick); current().index = value & 31; }
      else if (r === VID.pdata) { waitFree(tick); const s = current(); s.params[s.index] = value; s.index = (s.index + 1) & 31; }
      else if (r === VID.command) {
        if (value !== COMMAND.stop) waitFree(tick);
        scld.runTo(tick);
        command(value, scld.bus ? scld.bus.ticks : tick);
      } else if (r === VID.window) { waitFree(tick); current().window = value & 7; }
      else if (r === MOTION.shown) {
        // Waits for the engine, as $47 does: a picture is never shown while a command still draws in it (an FPGA would show it half drawn).
        // The latch then counts from when the engine is free: past line 39, the picture is shown from the next frame.
        const at = Math.max(tick, busyUntil);
        waitFree(tick); latchTo(at); shownAsked = pendingShown = value & 1; shownDirty = true;
      }
      else if (r === SPRITE.select) spriteAt = (value & 63) * 8;
      else if (r === SPRITE.data) { latchTo(tick); shadow[spriteAt] = value; spriteAt = (spriteAt + 1) & 511; }
      else if (r === SPRITE.see) { latchTo(tick); seeAsked = value; }
      else if (r === SPRITE.background) { latchTo(tick); bgAsked = value; }
      else if (r === SPRITE.control) { latchTo(tick); ctlAsked = value & 15; }
      else if (r === MOTION.xLow) xLow = value;
      else if (r === MOTION.yLow) yLow = value;
      else if (r === MOTION.xHigh) { latchTo(tick); xAsked = xPending = s16(xLow, value); offsetDirty = true; }
      else if (r === MOTION.yHigh) { latchTo(tick); yAsked = yPending = s16(yLow, value); offsetDirty = true; }
      else if (r === MOTION.drawn) { waitFree(tick); scld.runTo(tick); drawOn(value & 1); }
      else if (r === VID.rindex) rindex = value & 15;
      else if (r === VID.aindex) aindex = value;
      else if (r === VID.recordIndex) recordAt = 0;
      else if (r === VID.recordData) {
        scld.runTo(tick);
        const cell = Math.floor(recordAt / 3), part = recordAt % 3;
        setRecord(cell, part === 0 ? value : recInk[cell], part === 1 ? value : recPaper[cell], part === 2 ? value & 0x0C : recFlags[cell]);
        recordAt = (recordAt + 1) % (cellCount() * 3);
      }
      else if (r === VID.rdata) {
        waitFree(tick);
        const n = current().window;
        windows[n][rindex] = value;
        if (n >= 2 && rindex < 4) cover();                   // a window 2-7 moved or changed size
        rindex = (rindex + 1) & 15;
      }
      else if (r === VID.viewLeft || r === VID.viewTop || r === VID.viewScale) {
        scld.runTo(tick);
        const next = r === VID.viewScale ? value & 3 : value;
        if (next === (r === VID.viewLeft ? viewLeft : r === VID.viewTop ? viewTop : viewScale)) return;
        if (r === VID.viewLeft) viewLeft = next; else if (r === VID.viewTop) viewTop = next; else viewScale = next;
        clearRecords();
        redrawView();
        note(`stock view: column ${viewLeft}, line ${viewTop}, ${viewScale & 1 ? 'double' : 'normal'} width, ${viewScale & 2 ? 'double' : 'normal'} height`);
      }
    },
  };
  device.reset();
  return device;
}
export const FIRST_VIDEO_BANK = VIDEO_BANK;

// Entry n read as RRRGGGBB: 256 different colours. (The reset palette has fewer, 249: its first 16 are the stock
// colours, and seven of those come up again further on.)
export const colourCube = (n) => [Math.round((n >> 5) * 255 / 7), Math.round(((n >> 2) & 7) * 255 / 7), (n & 3) * 85];

// Where the 256-colour chart shows colour n at picture pixel (x, y): four blocks, one for each blue level, each
// with red rising to the right and green rising downwards, 8 x 8 squares of 16 x 12 with a black line between.
export function chartColour(x, y) {
  if (x % 16 === 15 || y % 12 === 11) return 0;
  return (((x >> 4) & 7) << 5) | (Math.floor((y % 96) / 12) << 2) | (y >= 96 ? 2 : 0) | (x >= 128 ? 1 : 0);
}

// A picture to look at without any 2068 program: every colour of the mode. It sets the palette it needs.
// In 256 colours the chart, as large as the screen; in 16, a bar of each colour across it.
export function testPicture(video, mode) {
  const { width, lineBytes, height, colours } = MODES[mode], all = colours === 256;
  for (let n = 0; n < colours; n++) video.setColour(n, all ? colourCube(n) : defaultColour(n));
  video.setLink(0);                                          // or stock screen writes would draw over it
  const across = width / 256, down = height / 192;
  for (let y = 0; y < height; y++) {
    for (let i = 0; i < lineBytes; i++) video.ram[y * lineBytes + i] = all ? chartColour(Math.floor(i / across), Math.floor(y / down)) : Math.floor(i * 16 / lineBytes) * 17;
  }
  video.setMode(mode);
}

// What a screen of a given shape would cost, built or not. copySeconds: one LDIR of the whole picture, 21 T a
// byte, ignoring interrupts, video delays and bank switching.
export const RESOLUTIONS = [[256, 192], [512, 192], [512, 384], [640, 480]];
export const COLOURS = [16, 256];
export function screenCost(width, height, colours, cpuHz) {
  const bytes = width * height * Math.log2(colours) / 8;
  const built = MODES.find((m) => m.width === width && m.height === height && m.colours === colours);
  return { bytes, banks: Math.ceil(bytes / BANK_SIZE), copySeconds: bytes * 21 / cpuHz, mode: built?.id ?? null };
}
