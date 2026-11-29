// SCLD 2, the first step (docs/SCLD2.md): INVENTED hardware. At reset it is the stock video chip. Registers
// turn on a 256x192 picture, in 16 or 256 colours with no colour clash, from its own 48K of video RAM.
// It draws through the stock chip's beam, so border, frame timing and interrupt are the stock ones.
"use strict";

import { PALETTE } from './scld.js';
import { FRAME_W, SCREEN_X } from './raster.js';
import { VIDEO_BANK, BANK_SIZE } from './mapper.js';

export const VIDEO_PART_BIT = 1, VIDEO_VERSION = 1;
export const VID = { version: 0x40, mode: 0x41, entry: 0x42, colour: 0x43, banks: 0x44 };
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
  let mode = 0, entry = 0, part = 0;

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
    ram,
    get mode() { return mode; },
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
    },
    beforeWrite: (tick) => scld.runTo(tick),
    reset() {
      entry = 0; part = 0;
      for (let n = 0; n < 256; n++) device.setColour(n, defaultColour(n));
      device.setMode(0);
    },
    read(r) {
      if (r === VID.version) return VIDEO_VERSION;
      if (r === VID.mode) return mode;
      if (r === VID.entry) return entry;
      if (r === VID.colour) { const value = palette[entry * 3 + part]; step(); return value; }
      return r === VID.banks ? VIDEO_BANKS : 0;
    },
    write(r, value, tick) {
      if (r === VID.mode) device.setMode(value, tick);
      else if (r === VID.entry) { entry = value; part = 0; }
      else if (r === VID.colour) { scld.runTo(tick); setComponent(entry, part, value); step(); }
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
