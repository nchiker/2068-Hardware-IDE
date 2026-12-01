// SCLD 2 (docs/SCLD2.md; registers: docs/SCLD2_REGISTERS.md; plan: docs/MACHINE_PLAN.md): INVENTED hardware. At
// reset it is the stock video chip. Registers turn on a 256x192 picture, in 16 or 256 colours with no colour clash,
// from its own 48K of video RAM. It draws through the stock chip's beam, so border, frame timing and interrupt are
// the stock ones.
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
// Each 8x8 cell of the picture has a RECORD: ink, paper, flags (BRIGHT, FLASH). FLASH is done by the display: in a
// flashing cell, in the second phase, pixels of the record's paper show its ink and all others its paper.
// The engine (commands) is busy for the time its pixels take at the invented rates below; a register write while it
// is busy makes the processor wait. Of version 2's registers, those not listed under VID read 0.
//
// In an FPGA: the video logic sees the processor's writes to 16384-23295 and marks a cell (768 bits, twice: marked
// and held); for a letter coming it also needs the byte each write replaces (stock RAM inside the FPGA, read first,
// or a copy of the 6K of pixels); a small engine draws marked cells, letters and copies into video RAM; the cell records (768 x 3 bytes)
// sit in block RAM beside the display, which reads them for FLASH. NOT designed or measured in an FPGA: how the
// engine, the display and the processor share video RAM, and how long a wait may be. Not tried on a Pi 400.
"use strict";

import { PALETTE } from './scld.js';
import { FRAME_W, SCREEN_X } from './raster.js';
import { VIDEO_BANK, BANK_SIZE } from './mapper.js';
import { MASTER_HZ } from './clock.js';

export const VIDEO_PART_BIT = 1, VIDEO_VERSION = 2;
export const VID = {
  version: 0x40, mode: 0x41, entry: 0x42, colour: 0x43, banks: 0x44, link: 0x45, regset: 0x4A, coming: 0x4B,
  pindex: 0x50, pdata: 0x51, command: 0x52, window: 0x53, aindex: 0x56, adata: 0x57,
  viewLeft: 0x58, viewTop: 0x59, viewScale: 0x5A,
};
export const LINK = { watch: 1, rom: 4, hold: 8 };
export const COMMAND = { stop: 0, copy: 5, letter: 10 };
export const STATUS = { busy: 0x80, full: 0x40, refused: 0x01 };
const SCREEN = 0x4000, ATTRS = 0x5800, SCREEN_END = 0x5B00, LOG_LENGTH = 40, CELLS = 768;
export const VIDEO_BANKS = 6, VRAM_SIZE = VIDEO_BANKS * BANK_SIZE;
// Engine speed (INVENTED, SCLD2_PLAN.md section 6): pixels a second. A letter with OVER reads the picture, so letters
// go at the copy rate.
export const FILL_RATE = 28e6, COPY_RATE = 14e6;
const ticksFor = (pixels, rate) => Math.ceil(pixels / rate * MASTER_HZ);
// lineBytes: one picture line in video RAM, left to right, lines one after another from the top.
export const MODES = [
  { id: 0, name: 'Stock picture' },
  { id: 1, name: '256×192, 16 colours', width: 256, height: 192, colours: 16, lineBytes: 128 },
  { id: 2, name: '256×192, 256 colours', width: 256, height: 192, colours: 256, lineBytes: 256 },
];

const rgbaOf = (r, g, b) => (0xFF000000 | (b << 16) | (g << 8) | r) >>> 0;
// At reset: entries 0-15 are the stock colours; entry n from 16 up is n read as RRRGGGBB.
export const defaultColour = (n) => (n < 16 ? PALETTE[n]
  : [Math.round((n >> 5) * 255 / 7), Math.round(((n >> 2) & 7) * 255 / 7), (n & 3) * 85]);
const s16 = (lo, hi) => (((hi << 8) | lo) << 16) >> 16;

export function createScld2(scld) {
  const ram = new Uint8Array(VRAM_SIZE);                    // cleared at power-on, kept through Reset
  const palette = new Uint8Array(256 * 3), rgba = new Uint32Array(256);
  let mode = 0, entry = 0, part = 0, link = 0, regset = 0, viewLeft = 0, viewTop = 0, viewScale = 0;
  // Two register sets (docs/SCLD2_REGISTERS.md, "Register set"): 0 the programs', 1 the ROM's.
  const sets = [0, 1].map(() => ({ index: 0, params: new Uint8Array(32), window: 0 }));
  let bankIn = false, status = 0, busyUntil = 0;
  // A letter coming ($4B): null, or { over, cell, rows } until its colour byte is written.
  let coming = null;
  const told = new Uint8Array(32);                          // a letter's parameters, as command 10 takes them
  // Cell records of the picture's 32 x 24 cells: ink, paper, flags (bit 2 BRIGHT, bit 3 FLASH).
  const recInk = new Uint8Array(CELLS), recPaper = new Uint8Array(CELLS).fill(7), recFlags = new Uint8Array(CELLS);
  let flashCells = 0;
  // Marks, by stock cell: 1 marked (redraw from stock memory soon); 2 held (redraw when the bank closes); 3 settled
  // (drawn by a copy while the bank is in: further held writes there are not drawn).
  const marks = new Uint8Array(CELLS);
  const marked = [], held = [];
  // For the lab, not part of the machine: what the chip was told, and how much of the stock screen it followed.
  const log = [], seen = { bitmap: 0, attribute: 0, redraws: 0, letters: 0, copies: 0, held: 0, waits: 0, waitTicks: 0 };
  const note = (words) => { log.push(words); if (log.length > LOG_LENGTH) log.shift(); };
  const current = () => sets[regset & 1 || bankIn ? 1 : 0];

  // ---- pixels and records ------------------------------------------------------------------------------------------
  function setPixel(x, y, colour) {
    const { width, height, lineBytes, colours } = MODES[mode];
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    if (colours === 256) ram[y * lineBytes + x] = colour;
    else {
      const at = y * lineBytes + (x >> 1);
      ram[at] = x & 1 ? (ram[at] & 0xF0) | (colour & 15) : (ram[at] & 0x0F) | ((colour & 15) << 4);
    }
  }
  const getPixel = (x, y) => (MODES[mode].colours === 256 ? ram[y * 256 + x] : (ram[y * 128 + (x >> 1)] >> (x & 1 ? 0 : 4)) & 15);
  function setRecord(cell, ink, paper, flags) {
    if (cell < 0 || cell >= CELLS) return;
    if (recFlags[cell] & 8) flashCells--;
    recInk[cell] = ink; recPaper[cell] = paper; recFlags[cell] = flags;
    if (flags & 8) flashCells++;
  }
  function clearRecords() { recInk.fill(0); recPaper.fill(7); recFlags.fill(0); flashCells = 0; }

  // ---- the stock view ------------------------------------------------------------------------------------------
  // Draw one byte of the stock screen: 8 pixels, from bitmap byte `bits` in colours `attribute`, at stock column
  // col, pixel line y. Fixed stock colour numbers 0-15, so they use palette entries 0-15. FLASH is the display's.
  function viewByte(col, y, bits, attribute) {
    const { width, height, lineBytes, colours } = MODES[mode];
    const bright = (attribute & 0x40) >> 3;
    const ink = (attribute & 7) | bright, paper = ((attribute >> 3) & 7) | bright;
    const wide = viewScale & 1 ? 2 : 1, tall = viewScale & 2 ? 2 : 1;
    const left = viewLeft * 8 + col * 8 * wide, top = viewTop * 8 + y * tall;
    for (let dy = 0; dy < tall && top + dy < height; dy++) {
      const line = (top + dy) * lineBytes;
      for (let i = 0, x = left; i < 8 * wide && x < width; i++, x++) {
        const colour = bits & (0x80 >> (i >> (wide - 1))) ? ink : paper;
        if (colours === 256) ram[line + x] = colour;
        else { const at = line + (x >> 1); ram[at] = x & 1 ? (ram[at] & 0xF0) | colour : (ram[at] & 0x0F) | (colour << 4); }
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
    return c < 32 && r < 24 ? r * 32 + c : -1;
  }
  // One stock cell from stock memory, and the records of the picture cells it covers.
  function viewCell(cell) {
    const col = cell & 31, row = cell >> 5, first = row * 8, stock = scld.ram, attribute = stock[ATTRS + cell];
    for (let y = first; y < first + 8; y++) viewByte(col, y, stock[lineAddress(y) + col], attribute);
    const bright = (attribute & 0x40) >> 3, flags = (attribute & 0x40 ? 4 : 0) | (attribute & 0x80 ? 8 : 0);
    const wide = viewScale & 1 ? 2 : 1, tall = viewScale & 2 ? 2 : 1, at = pictureCell(col, row);
    if (at < 0) return;
    for (let dr = 0; dr < tall; dr++) for (let dc = 0; dc < wide; dc++) {
      if ((at & 31) + dc < 32 && (at >> 5) + dr < 24) setRecord(at + dr * 32 + dc, (attribute & 7) | bright, ((attribute >> 3) & 7) | bright, flags);
    }
  }
  const watching = () => mode !== 0 && (link & LINK.watch) !== 0;
  function redrawView() {
    if (!watching()) return;
    for (let cell = 0; cell < CELLS; cell++) viewCell(cell);
    marks.fill(0); marked.length = 0; held.length = 0;
    seen.redraws++;
  }
  // Draw the marked cells (not the held ones).
  function flush() {
    if (!marked.length) return;
    for (const cell of marked) if (marks[cell] === 1) { marks[cell] = 0; if (watching()) viewCell(cell); }
    marked.length = 0;
  }
  function mark(cell) {
    if (bankIn) {
      if (marks[cell] === 0 || marks[cell] === 1) { if (marks[cell] === 0) held.push(cell); else held.push(cell); marks[cell] = 2; seen.held++; }
      return;
    }
    if (marks[cell] === 0) { marks[cell] = 1; marked.push(cell); }
  }
  // The bank has closed: held cells are drawn from stock memory, settled ones are left.
  function release() {
    coming = null;
    for (const cell of held) {
      if (marks[cell] === 2 && watching()) viewCell(cell);
      marks[cell] = 0;
    }
    held.length = 0;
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
    const cell = coming.cell, bright = (value & 0x40) >> 3;
    told.set(coming.rows, 16);
    told[24] = cell & 31; told[25] = cell >> 5;
    told[26] = (value & 7) | bright; told[27] = ((value >> 3) & 7) | bright;
    told[28] = (coming.over ? 2 : 0) | (value & 0x40 ? 4 : 0) | (value & 0x80 ? 8 : 0);
    coming = null;
    flush();                                                 // the picture up to date before OVER reads it
    letter(told);
    if (marks[cell] === 2) marks[cell] = 0;
    if (scld.bus) busyUntil = scld.bus.ticks + ticksFor(64, COPY_RATE);
    return true;
  }
  const follower = {
    write(addr, value) {
      if (link & LINK.hold) return;                          // machine code's hold: not drawn at all
      // Part of a letter coming: its pixel rows are held like any write; its colour byte draws it (nothing to hold).
      if (coming && bankIn && takeLetter(addr, value)) { if (addr < ATTRS) mark(cellOf(addr)); return; }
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

  function setComponent(n, c, value) {
    palette[n * 3 + c] = value;
    rgba[n] = rgbaOf(palette[n * 3], palette[n * 3 + 1], palette[n * 3 + 2]);
  }
  // The entry's three parts go in turn, red green blue, then the next entry: OTIR and INIR work.
  function step() {
    part = (part + 1) % 3;
    if (part === 0) entry = (entry + 1) & 0xFF;
  }

  // The stock chip calls this for the picture area, x0..x1 in raster columns (two per pixel).
  function paint(pixels, y, sy, from, to) {
    const row = y * FRAME_W, { lineBytes } = MODES[mode], line = sy * lineBytes;
    const flashing = flashCells > 0 && scld.flashing, rowCells = (sy >> 3) * 32;
    for (let at = from; at < to; at++) {
      const x = (at - SCREEN_X) >> 1;
      let colour = mode === 2 ? ram[line + x] : (ram[line + (x >> 1)] >> (x & 1 ? 0 : 4)) & 15;
      if (flashing) {
        const cell = rowCells + (x >> 3);
        if (recFlags[cell] & 8) colour = colour === recPaper[cell] ? recInk[cell] : recPaper[cell];
      }
      pixels[row + at] = rgba[colour];
    }
  }

  // ---- the engine -------------------------------------------------------------------------------------------------
  // Window 0 is the stock view at normal size (B2 adds the others and doubled views).
  const windowBox = () => ({ left: viewLeft * 8, top: viewTop * 8, width: 256, height: 192 });
  function letter(p) {
    const { left, top } = windowBox(), col = p[24], row = p[25];
    const mask = MODES[mode].colours === 256 ? 0xFF : 0x0F;
    const ink = p[26] & mask, paper = p[27] & mask, flags = p[28];
    if (col >= 32 || row >= 24) return;
    const x0 = left + col * 8, y0 = top + row * 8, cell = (y0 >> 3) * 32 + (x0 >> 3);
    if (x0 >= 256 || y0 >= 192) return;
    const oldPaper = recPaper[cell], inverse = flags & 1 ? 0xFF : 0, over = flags & 2;
    for (let dy = 0; dy < 8; dy++) {
      const bits = p[16 + dy] ^ inverse;
      for (let dx = 0; dx < 8; dx++) {
        const on = bits & (0x80 >> dx);
        if (over) { if (on) setPixel(x0 + dx, y0 + dy, getPixel(x0 + dx, y0 + dy) === oldPaper ? ink : paper); }
        else setPixel(x0 + dx, y0 + dy, on ? ink : paper);
      }
    }
    setRecord(cell, ink, paper, flags & 0x0C);
    const stockCell = row * 32 + col;                        // its held stock writes are drawn now
    if (marks[stockCell] === 2) marks[stockCell] = 0;
    seen.letters++;
    return 64;
  }
  // Copy a box of the window to another place in it; whole cells take their records. Overlaps come out right.
  function copy(p) {
    const { left, top, width, height } = windowBox();
    const x = s16(p[0], p[1]), y = s16(p[2], p[3]), w = s16(p[4], p[5]), h = s16(p[6], p[7]);
    const tx = s16(p[8], p[9]), ty = s16(p[10], p[11]);
    const inside = (px, py) => px >= 0 && py >= 0 && px < width && py < height;
    const rows = [...Array(Math.max(h, 0)).keys()], cols = [...Array(Math.max(w, 0)).keys()];
    if (ty > y) rows.reverse();
    if (tx > x) cols.reverse();
    for (const dy of rows) for (const dx of cols) {
      if (!inside(x + dx, y + dy) || !inside(tx + dx, ty + dy)) continue;
      setPixel(left + tx + dx, top + ty + dy, getPixel(left + x + dx, top + y + dy));
    }
    if (!((x | y | w | h | tx | ty) & 7)) {                  // whole cells: their records go with them
      const cr = [...Array(Math.max(h >> 3, 0)).keys()], cc = [...Array(Math.max(w >> 3, 0)).keys()];
      if (ty > y) cr.reverse();
      if (tx > x) cc.reverse();
      for (const r of cr) for (const c of cc) {
        const from = ((top + y) / 8 + r) * 32 + (left + x) / 8 + c, to = ((top + ty) / 8 + r) * 32 + (left + tx) / 8 + c;
        if (!inside(x + c * 8, y + r * 8) || !inside(tx + c * 8, ty + r * 8)) continue;
        setRecord(to, recInk[from], recPaper[from], recFlags[from]);
        // A copy made while the bank is in settles its destination: stock's own moves there are not drawn.
        const stockCell = (ty / 8 + r) * 32 + tx / 8 + c;
        if (bankIn && stockCell >= 0 && stockCell < CELLS) { if (marks[stockCell] !== 2) held.push(stockCell); marks[stockCell] = 3; }
      }
    }
    seen.copies++;
    return Math.max(w, 0) * Math.max(h, 0);
  }
  function command(n, tick) {
    status = 0;
    if (n === COMMAND.stop) { busyUntil = 0; return; }
    if (!mode) { status = STATUS.refused; return; }
    flush();                                                 // the picture must be up to date before it is drawn on
    const p = current().params;
    let pixels;
    if (n === COMMAND.letter) pixels = letter(p) ?? 0;
    else if (n === COMMAND.copy) pixels = copy(p);
    else { status = STATUS.refused; return; }
    busyUntil = tick + ticksFor(pixels, COPY_RATE);
    if (n === COMMAND.copy) note(`copy ${s16(p[0], p[1])},${s16(p[2], p[3])} ${s16(p[4], p[5])}x${s16(p[6], p[7])} to ${s16(p[8], p[9])},${s16(p[10], p[11])}`);
  }
  // A register the engine uses: the processor waits until the engine is free.
  function waitFree(tick) {
    if (tick >= busyUntil || !scld.bus) return;
    seen.waits++; seen.waitTicks += busyUntil - tick;
    scld.bus.stall(busyUntil);
  }

  const device = {
    name: 'SCLD 2', bit: VIDEO_PART_BIT, registers: [0x40, 0x7F],
    ram, log, seen,
    get mode() { return mode; },
    get link() { return link; },
    get regset() { return regset; },
    record: (cell) => ({ ink: recInk[cell], paper: recPaper[cell], flags: recFlags[cell] }),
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
      scld.picture = mode ? paint : null;
      viewLeft = viewTop = viewScale = 0;
      busyUntil = 0;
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
    beforeWrite: (tick) => scld.runTo(tick),
    reset() {
      entry = 0; part = 0; regset = 0; status = 0; busyUntil = 0; bankIn = false; coming = null;
      for (const s of sets) { s.index = 0; s.params.fill(0); s.window = 0; }
      log.length = 0;
      marks.fill(0); marked.length = 0; held.length = 0;
      device.setLink(0);
      for (let n = 0; n < 256; n++) device.setColour(n, defaultColour(n));
      device.setMode(0);
    },
    read(r, tick = 0) {
      if (r === VID.version) return VIDEO_VERSION;
      if (r === VID.mode) return mode;
      if (r === VID.entry) return entry;
      if (r === VID.colour) { const value = palette[entry * 3 + part]; step(); return value; }
      if (r === VID.link) return link;
      if (r === VID.regset) return regset;
      if (r === VID.pindex) return current().index;
      if (r === VID.pdata) { const s = current(), v = s.params[s.index]; s.index = (s.index + 1) & 31; return v; }
      if (r === VID.command) return status | (tick < busyUntil ? STATUS.busy : 0);
      if (r === VID.window) return current().window;
      if (r === VID.adata) { waitFree(tick); return 0; }        // answers: step C
      if (r === VID.viewLeft) return viewLeft;
      if (r === VID.viewTop) return viewTop;
      if (r === VID.viewScale) return viewScale;
      return r === VID.banks ? VIDEO_BANKS : 0;
    },
    write(r, value, tick = 0) {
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
      else if (r === VID.coming) coming = watching() ? { over: (value & 1) !== 0, cell: -1, rows: new Uint8Array(8) } : null;
      else if (r === VID.pindex) { waitFree(tick); current().index = value & 31; }
      else if (r === VID.pdata) { waitFree(tick); const s = current(); s.params[s.index] = value; s.index = (s.index + 1) & 31; }
      else if (r === VID.command) {
        if (value !== COMMAND.stop) waitFree(tick);
        scld.runTo(tick);
        command(value, scld.bus ? scld.bus.ticks : tick);
      } else if (r === VID.window) { waitFree(tick); current().window = value & 7; }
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
export function testPicture(video, mode) {
  const { lineBytes, height, colours } = MODES[mode];
  for (let n = 0; n < colours; n++) video.setColour(n, mode === 2 ? colourCube(n) : defaultColour(n));
  video.setLink(0);                                          // or stock screen writes would draw over it
  for (let y = 0; y < height; y++) {
    for (let i = 0; i < lineBytes; i++) video.ram[y * lineBytes + i] = mode === 2 ? chartColour(i, y) : (i >> 3) * 17;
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
