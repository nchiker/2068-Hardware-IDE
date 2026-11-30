// SCLD 2 (docs/SCLD2.md; registers: docs/SCLD2_REGISTERS.md): INVENTED hardware. At reset it is the stock video
// chip. Registers turn on a 256x192 picture, in 16 or 256 colours with no colour clash, from its own 48K of video
// RAM. It draws through the stock chip's beam, so border, frame timing and interrupt are the stock ones.
//
// WATCH (build step A): with register $45 bit 0 set, what is written to the stock screen is also drawn into the
// picture, in the "stock view": a place and size chosen by $58-$5A. The picture then follows the stock ROM, POKE
// and machine code with no change to them. Of version 2's registers only these are built; the rest read 0.
// In an FPGA: the video logic sees the processor's writes to 16384-23295, and draws 8 pixels for a bitmap byte or
// 64 for a colour byte (up to 4 times that with a doubled view), reading the other byte from stock RAM. A change
// of FLASH phase redraws the flashing cells (up to 768). NOT designed or measured in an FPGA: in particular how
// writes that come close together wait their turn. Here the drawing takes no time.
"use strict";

import { PALETTE } from './scld.js';
import { FRAME_W, SCREEN_X } from './raster.js';
import { VIDEO_BANK, BANK_SIZE } from './mapper.js';

export const VIDEO_PART_BIT = 1, VIDEO_VERSION = 2;
export const VID = { version: 0x40, mode: 0x41, entry: 0x42, colour: 0x43, banks: 0x44, link: 0x45, viewLeft: 0x58, viewTop: 0x59, viewScale: 0x5A };
export const LINK = { watch: 1 };
const SCREEN = 0x4000, ATTRS = 0x5800, SCREEN_END = 0x5B00, LOG_LENGTH = 40;
export const VIDEO_BANKS = 6, VRAM_SIZE = VIDEO_BANKS * BANK_SIZE;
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

export function createScld2(scld) {
  const ram = new Uint8Array(VRAM_SIZE);                    // cleared at power-on, kept through Reset
  const palette = new Uint8Array(256 * 3), rgba = new Uint32Array(256);
  let mode = 0, entry = 0, part = 0, link = 0, viewLeft = 0, viewTop = 0, viewScale = 0;
  // For the lab, not part of the machine: what the chip was told, and how much of the stock screen it followed.
  const log = [], seen = { bitmap: 0, attribute: 0, redraws: 0 };
  const note = (words) => { log.push(words); if (log.length > LOG_LENGTH) log.shift(); };

  // ---- the stock view ------------------------------------------------------------------------------------------
  // Draw one byte of the stock screen: 8 pixels, from bitmap byte `bits` in colours `attribute`, at stock column
  // col, pixel line y. Fixed stock colour numbers 0-15, so they use palette entries 0-15.
  function viewByte(col, y, bits, attribute) {
    const { width, height, lineBytes, colours } = MODES[mode];
    const bright = (attribute & 0x40) >> 3;
    let ink = (attribute & 7) | bright, paper = ((attribute >> 3) & 7) | bright;
    if (attribute & 0x80 && scld.flashing) { const swap = ink; ink = paper; paper = swap; }
    const wide = viewScale & 1 ? 2 : 1, tall = viewScale & 2 ? 2 : 1;
    const left = viewLeft * 8 + col * 8 * wide, top = viewTop * 8 + y * tall;
    for (let dy = 0; dy < tall && top + dy < height; dy++) {
      const line = (top + dy) * lineBytes;
      for (let i = 0, x = left; i < 8 * wide && x < width; i++, x++) {
        const colour = bits & (0x80 >> (i >> (wide - 1))) ? ink : paper;
        if (colours === 256) ram[line + x] = colour;
        else {
          const at = line + (x >> 1);
          ram[at] = x & 1 ? (ram[at] & 0xF0) | colour : (ram[at] & 0x0F) | (colour << 4);
        }
      }
    }
  }
  // The address of stock pixel line y (0-191), column 0.
  const lineAddress = (y) => SCREEN | ((y & 0xC0) << 5) | ((y & 7) << 8) | ((y & 0x38) << 2);
  // One colour cell from stock memory. attribute: its colour byte (it may not be stored yet).
  function viewCell(cell, attribute) {
    const col = cell & 31, first = (cell >> 5) * 8, stock = scld.ram;
    for (let y = first; y < first + 8; y++) viewByte(col, y, stock[lineAddress(y) + col], attribute);
  }
  function redrawView() {
    if (!mode || !(link & LINK.watch)) return;
    for (let cell = 0; cell < SCREEN_END - ATTRS; cell++) viewCell(cell, scld.ram[ATTRS + cell]);
    seen.redraws++;
  }
  const follower = {
    write(addr, value) {
      if (addr < ATTRS) {
        const a = addr - SCREEN, col = a & 31, y = ((a >> 5) & 0xC0) | ((a >> 8) & 7) | ((a >> 2) & 0x38);
        viewByte(col, y, value, scld.ram[ATTRS + (y >> 3) * 32 + col]);
        seen.bitmap++;
      } else {
        viewCell(addr - ATTRS, value);
        seen.attribute++;
      }
    },
    flash() {
      for (let cell = 0; cell < SCREEN_END - ATTRS; cell++) {
        const attribute = scld.ram[ATTRS + cell];
        if (attribute & 0x80) viewCell(cell, attribute);
      }
    },
  };
  // The stock chip tells us of writes only while there is something to do.
  const follow = () => { scld.follower = mode && link & LINK.watch ? follower : null; };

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
    const row = y * FRAME_W, line = sy * MODES[mode].lineBytes;
    for (let at = from; at < to; at++) {
      const x = (at - SCREEN_X) >> 1;
      const colour = mode === 2 ? ram[line + x] : (ram[line + (x >> 1)] >> (x & 1 ? 0 : 4)) & 15;
      pixels[row + at] = rgba[colour];
    }
  }

  const device = {
    name: 'SCLD 2', bit: VIDEO_PART_BIT, registers: [0x40, 0x7F],
    ram, log, seen,
    get mode() { return mode; },
    get link() { return link; },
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
      follow();
      redrawView();
    },
    // Register $45. Turning watch on draws the whole stock view.
    setLink(value, tick) {
      if (tick !== undefined) scld.runTo(tick);
      const was = link;
      link = value & LINK.watch;
      follow();
      if (link & ~was) redrawView();
    },
    beforeWrite: (tick) => scld.runTo(tick),
    reset() {
      entry = 0; part = 0;
      log.length = 0;
      device.setLink(0);
      for (let n = 0; n < 256; n++) device.setColour(n, defaultColour(n));
      device.setMode(0);
    },
    read(r) {
      if (r === VID.version) return VIDEO_VERSION;
      if (r === VID.mode) return mode;
      if (r === VID.entry) return entry;
      if (r === VID.colour) { const value = palette[entry * 3 + part]; step(); return value; }
      if (r === VID.link) return link;
      if (r === VID.viewLeft) return viewLeft;
      if (r === VID.viewTop) return viewTop;
      if (r === VID.viewScale) return viewScale;
      return r === VID.banks ? VIDEO_BANKS : 0;
    },
    write(r, value, tick) {
      if (r === VID.mode) { device.setMode(value, tick); note(`mode ${mode}`); }
      else if (r === VID.entry) { entry = value; part = 0; }
      else if (r === VID.colour) {
        scld.runTo(tick);
        setComponent(entry, part, value);
        if (part === 2) note(`colour ${entry} = ${device.colour(entry).join(', ')}`);
        step();
      } else if (r === VID.link) { device.setLink(value, tick); note(`watch ${link & LINK.watch ? 'on' : 'off'}`); }
      else if (r === VID.viewLeft || r === VID.viewTop || r === VID.viewScale) {
        scld.runTo(tick);
        const next = r === VID.viewScale ? value & 3 : value;
        if (next === (r === VID.viewLeft ? viewLeft : r === VID.viewTop ? viewTop : viewScale)) return;
        if (r === VID.viewLeft) viewLeft = next; else if (r === VID.viewTop) viewTop = next; else viewScale = next;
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
