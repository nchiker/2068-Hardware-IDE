// SPIKE (throwaway). A COPY of core/scld2.js (step A) with the step B parts the spikes need, as agreed in
// docs/SCLD2_REGISTERS.md: $45 bit 2 (second ROM) and bit 3 (hold), $4A (register set), $50-$53, commands
// 1, 4, 5 and 10, cell records, FLASH done by the display, and the processor waiting for a busy engine.
// Window 0 is the stock view at normal size (the spike does not move or double it). Not the real chip.
"use strict";

import { PALETTE } from '../../core/scld.js';
import { FRAME_W, SCREEN_X } from '../../core/raster.js';
import { BANK_SIZE } from '../../core/mapper.js';
import { MASTER_HZ } from '../../core/clock.js';

export const VID = { version: 0x40, mode: 0x41, entry: 0x42, colour: 0x43, banks: 0x44, link: 0x45, regset: 0x4A,
  pindex: 0x50, pdata: 0x51, command: 0x52, window: 0x53, aindex: 0x56, adata: 0x57, viewLeft: 0x58, viewTop: 0x59, viewScale: 0x5A };
export const LINK = { watch: 1, writeBack: 2, rom: 4, hold: 8 };
const SCREEN = 0x4000, ATTRS = 0x5800, SCREEN_END = 0x5B00;
export const VIDEO_BANKS = 6, VRAM_SIZE = VIDEO_BANKS * BANK_SIZE;
export const MODES = [
  { id: 0, name: 'Stock picture' },
  { id: 1, name: '256×192, 16 colours', width: 256, height: 192, colours: 16, lineBytes: 128 },
  { id: 2, name: '256×192, 256 colours', width: 256, height: 192, colours: 256, lineBytes: 256 },
];
// Engine speed: the plan's invented figures. A letter with OVER reads the picture, so it goes at the copy rate.
export const FILL_RATE = 28e6, COPY_RATE = 14e6;
const ticksFor = (pixels, rate) => Math.ceil(pixels / rate * MASTER_HZ);

const rgbaOf = (r, g, b) => (0xFF000000 | (b << 16) | (g << 8) | r) >>> 0;
export const defaultColour = (n) => (n < 16 ? PALETTE[n]
  : [Math.round((n >> 5) * 255 / 7), Math.round(((n >> 2) & 7) * 255 / 7), (n & 3) * 85]);
const s16 = (lo, hi) => ((hi << 8 | lo) << 16) >> 16;

export function createScld2b() {
  let scld = null, bus = null;
  const ram = new Uint8Array(VRAM_SIZE);
  const palette = new Uint8Array(256 * 3), rgba = new Uint32Array(256);
  // Cell records, 32 x 24 (modes 1 and 2): ink, paper, flags (2 BRIGHT, 3 FLASH).
  const recInk = new Uint8Array(768), recPaper = new Uint8Array(768).fill(7), recFlags = new Uint8Array(768);
  let mode = 0, entry = 0, part = 0, link = 0, regset = 0, viewLeft = 0, viewTop = 0, viewScale = 0;
  const sets = [0, 1].map(() => ({ index: 0, params: new Uint8Array(32), window: 0 }));
  let busyUntil = 0;
  const log = [], seen = { bitmap: 0, attribute: 0, held: 0, redraws: 0, commands: {}, waitTicks: 0, waits: 0, engineTicks: 0 };
  const note = (words) => { log.push(words); if (log.length > 200) log.shift(); };

  const setPixel = (x, y, colour) => {
    if (x < 0 || y < 0 || x >= 256 || y >= 192) return;
    if (MODES[mode].colours === 256) ram[y * 256 + x] = colour;
    else { const at = y * 128 + (x >> 1); ram[at] = x & 1 ? (ram[at] & 0xF0) | (colour & 15) : (ram[at] & 0x0F) | ((colour & 15) << 4); }
  };
  const getPixel = (x, y) => (MODES[mode].colours === 256 ? ram[y * 256 + x] : (ram[y * 128 + (x >> 1)] >> (x & 1 ? 0 : 4)) & 15);

  // ---- the stock view (watch) -------------------------------------------------------------------------------
  // As step A, but FLASH is no longer drawn into the picture: the display does it from the cell record.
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
  const lineAddress = (y) => SCREEN | ((y & 0xC0) << 5) | ((y & 7) << 8) | ((y & 0x38) << 2);
  function setRecordFromAttr(cell, a) {
    if (viewScale || viewLeft || viewTop) return;              // the spike keeps records for the normal view only
    const bright = (a & 0x40) >> 3;
    recInk[cell] = (a & 7) | bright; recPaper[cell] = ((a >> 3) & 7) | bright;
    recFlags[cell] = (a & 0x40 ? 4 : 0) | (a & 0x80 ? 8 : 0);
  }
  function viewCell(cell, attribute) {
    const col = cell & 31, first = (cell >> 5) * 8, stock = scld.ram;
    for (let y = first; y < first + 8; y++) viewByte(col, y, stock[lineAddress(y) + col], attribute);
    setRecordFromAttr(cell, attribute);
  }
  function redrawView() {
    if (!mode || !(link & LINK.watch)) return;
    for (let cell = 0; cell < SCREEN_END - ATTRS; cell++) viewCell(cell, scld.ram[ATTRS + cell]);
    seen.redraws++;
  }
  const follower = {
    write(addr, value) {
      if (link & LINK.hold) { seen.held++; return; }          // hold: the ROM tells the chip itself
      if (addr < ATTRS) {
        const a = addr - SCREEN, col = a & 31, y = ((a >> 5) & 0xC0) | ((a >> 8) & 7) | ((a >> 2) & 0x38);
        viewByte(col, y, value, scld.ram[ATTRS + (y >> 3) * 32 + col]);
        seen.bitmap++;
      } else {
        viewCell(addr - ATTRS, value);
        seen.attribute++;
      }
    },
    flash() {},                                               // the display flashes; nothing is redrawn
  };
  const follow = () => { scld.follower = mode && link & LINK.watch ? follower : null; };

  function setComponent(n, c, value) {
    palette[n * 3 + c] = value;
    rgba[n] = rgbaOf(palette[n * 3], palette[n * 3 + 1], palette[n * 3 + 2]);
  }
  function step() { part = (part + 1) % 3; if (part === 0) entry = (entry + 1) & 0xFF; }

  // FLASH by the display: in a cell whose record has FLASH, in the other phase, paper-coloured pixels show the
  // ink and all others the paper.
  function paint(pixels, y, sy, from, to) {
    const row = y * FRAME_W, line = sy * MODES[mode].lineBytes, flashing = scld.flashing, cellRow = (sy >> 3) * 32;
    for (let at = from; at < to; at++) {
      const x = (at - SCREEN_X) >> 1;
      let colour = mode === 2 ? ram[line + x] : (ram[line + (x >> 1)] >> (x & 1 ? 0 : 4)) & 15;
      if (flashing) { const c = cellRow + (x >> 3); if (recFlags[c] & 8) colour = colour === recPaper[c] ? recInk[c] : recPaper[c]; }
      pixels[row + at] = rgba[colour];
    }
  }

  // ---- tell: the engine ----------------------------------------------------------------------------------------
  const P = () => sets[regset].params;
  // The processor waits while the engine is busy (a write to parameters, the window, or a command).
  function waitForEngine() {
    if (!bus || bus.ticks >= busyUntil) return;
    seen.waits++; seen.waitTicks += busyUntil - bus.ticks;
    bus.ticks = busyUntil;
  }
  function busy(ticks) { const now = bus ? bus.ticks : 0; busyUntil = now + ticks; seen.engineTicks += ticks; }
  const cellOf = (x, y) => (y >> 3) * 32 + (x >> 3);

  function letter() {
    const p = P(), col = p[24], rowN = p[25], ink = p[26], paper = p[27], flags = p[28];
    const inv = flags & 1 ? 0xFF : 0, over = flags & 2;
    if (col >= 32 || rowN >= 24) return;
    const x0 = col * 8, y0 = rowN * 8, cell = rowN * 32 + col, oldPaper = recPaper[cell];
    for (let i = 0; i < 8; i++) {
      const bits = p[16 + i] ^ inv;
      for (let j = 0; j < 8; j++) {
        const set = bits & (0x80 >> j);
        if (over) { if (set) setPixel(x0 + j, y0 + i, getPixel(x0 + j, y0 + i) === oldPaper ? ink : paper); }
        else setPixel(x0 + j, y0 + i, set ? ink : paper);
      }
    }
    recInk[cell] = ink; recPaper[cell] = paper; recFlags[cell] = flags & 0x0C;
    busy(ticksFor(64, over ? COPY_RATE : FILL_RATE));
  }
  function copy() {
    const p = P();
    let x = s16(p[0], p[1]), y = s16(p[2], p[3]), w = s16(p[4], p[5]), h = s16(p[6], p[7]), tx = s16(p[8], p[9]), ty = s16(p[10], p[11]);
    // Read only inside the window (the screen here); write clipped.
    const src = [];
    for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) {
      const sx = x + dx, sy = y + dy;
      src.push(sx >= 0 && sy >= 0 && sx < 256 && sy < 192 ? getPixel(sx, sy) : -1);
    }
    let n = 0;
    for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) { const c = src[n++]; if (c >= 0) setPixel(tx + dx, ty + dy, c); }
    // Records move with a copy on whole cells (NOT in the agreed register text: a spike choice).
    if (![x, y, w, h, tx, ty].some((v) => v & 7)) {
      const recs = [];
      for (let r = 0; r < h / 8; r++) for (let c = 0; c < w / 8; c++) {
        const sr = y / 8 + r, sc = x / 8 + c;
        recs.push(sr >= 0 && sc >= 0 && sr < 24 && sc < 32 ? sr * 32 + sc : -1);
      }
      const copyOf = recs.map((i) => (i < 0 ? null : [recInk[i], recPaper[i], recFlags[i]]));
      let k = 0;
      for (let r = 0; r < h / 8; r++) for (let c = 0; c < w / 8; c++) {
        const v = copyOf[k++], dr = ty / 8 + r, dc = tx / 8 + c;
        if (v && dr >= 0 && dc >= 0 && dr < 24 && dc < 32) [recInk[dr * 32 + dc], recPaper[dr * 32 + dc], recFlags[dr * 32 + dc]] = v;
      }
    }
    busy(ticksFor(w * h, COPY_RATE));
  }
  function box(colour, x, y, w, h) {
    for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) setPixel(x + dx, y + dy, colour);
    busy(ticksFor(w * h, FILL_RATE));
  }
  function command(n) {
    seen.commands[n] = (seen.commands[n] ?? 0) + 1;
    if (!mode) return;
    if (n === 10) letter();
    else if (n === 5) copy();
    else if (n === 1) { box(7, 0, 0, 256, 192); recInk.fill(0); recPaper.fill(7); recFlags.fill(0); }
    else if (n === 4) { const p = P(); box(0, s16(p[0], p[1]), s16(p[2], p[3]), s16(p[4], p[5]), s16(p[6], p[7])); }
    if (log.length < 200 || n !== 10) note(n === 10 ? `letter ${P()[24]},${P()[25]} ink ${P()[26]} paper ${P()[27]} flags ${P()[28]}` : `command ${n}`);
  }

  const device = {
    name: 'SCLD 2 (spike B)', bit: 1, registers: [0x40, 0x7F],
    ram, log, seen, recInk, recPaper, recFlags,
    get mode() { return mode; },
    get link() { return link; },
    get regset() { return regset; },
    get busyUntil() { return busyUntil; },
    onRomSwitch: null,                                        // set by the machine: remap when bit 2 changes
    // scld: the stock video chip this one wraps; b: the bus (for waits).
    bind(s, b) { scld = s; if (b) bus = b; device.reset(); },
    setBus(b) { bus = b; },
    colour: (n) => [palette[n * 3], palette[n * 3 + 1], palette[n * 3 + 2]],
    setColour(n, [r, g, b], tick) { if (tick !== undefined) scld.runTo(tick); [r, g, b].forEach((v, c) => setComponent(n, c, v)); },
    setMode(value, tick) {
      if (tick !== undefined) scld.runTo(tick);
      mode = MODES[value] ? value : 0;
      busyUntil = 0;
      scld.picture = mode ? paint : null;
      viewLeft = viewTop = viewScale = 0;
      follow();
      redrawView();
    },
    setLink(value, tick) {
      if (tick !== undefined) scld.runTo(tick);
      const was = link;
      link = value & (LINK.watch | LINK.rom | LINK.hold);
      follow();
      if (link & ~was & LINK.watch) redrawView();
      if ((link ^ was) & LINK.rom) device.onRomSwitch?.();
    },
    beforeWrite: (tick) => scld.runTo(tick),
    reset() {
      entry = 0; part = 0; regset = 0; busyUntil = 0;
      for (const s of sets) { s.index = 0; s.params.fill(0); s.window = 0; }
      recInk.fill(0); recPaper.fill(7); recFlags.fill(0);
      if (!scld) return;
      device.setLink(0);
      for (let n = 0; n < 256; n++) device.setColour(n, defaultColour(n));
      device.setMode(0);
    },
    read(r) {
      if (r === VID.version) return 2;
      if (r === VID.mode) return mode;
      if (r === VID.entry) return entry;
      if (r === VID.colour) { const v = palette[entry * 3 + part]; step(); return v; }
      if (r === VID.link) return link;
      if (r === VID.regset) return regset;
      if (r === VID.pindex) return sets[regset].index;
      if (r === VID.pdata) { const s = sets[regset], v = s.params[s.index]; s.index = (s.index + 1) & 31; return v; }
      if (r === VID.command) return bus && bus.ticks < busyUntil ? 0x80 : 0;
      if (r === VID.window) return sets[regset].window;
      if (r === VID.viewLeft) return viewLeft;
      if (r === VID.viewTop) return viewTop;
      if (r === VID.viewScale) return viewScale;
      return r === VID.banks ? VIDEO_BANKS : 0;
    },
    write(r, value, tick) {
      if (r === VID.mode) { device.setMode(value, tick); note(`mode ${mode}`); }
      else if (r === VID.entry) { entry = value; part = 0; }
      else if (r === VID.colour) { scld.runTo(tick); setComponent(entry, part, value); step(); }
      else if (r === VID.link) { device.setLink(value, tick); }
      else if (r === VID.regset) regset = value & 1;
      else if (r === VID.pindex) { waitForEngine(); sets[regset].index = value & 31; }
      else if (r === VID.pdata) { waitForEngine(); const s = sets[regset]; s.params[s.index] = value; s.index = (s.index + 1) & 31; }
      else if (r === VID.window) { waitForEngine(); sets[regset].window = value & 7; }
      else if (r === VID.command) {
        if (value === 0) { busyUntil = 0; return; }
        waitForEngine();
        if (scld) scld.runTo(bus ? bus.ticks : tick);
        command(value);
      } else if (r === VID.viewLeft || r === VID.viewTop || r === VID.viewScale) {
        scld.runTo(tick);
        if (r === VID.viewLeft) viewLeft = value; else if (r === VID.viewTop) viewTop = value; else viewScale = value & 3;
        redrawView();
      }
    },
  };
  return device;
}
