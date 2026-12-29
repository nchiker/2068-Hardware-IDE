// The stock video chip (SCLD) and the border. Screen modes are selected by port $FF bits 0-2.
// Which memory each mode shows follows TSRun's paintScreenSpan (TSRun by Josef Jelínek, used with
// permission; see CREDITS.md). Not covered by this project's MIT licence.
"use strict";

import { createRaster, FRAME_W, FRAME_H, TALL_FRAME_H, SCREEN_X, SCREEN_Y, SCREEN_W, SCREEN_H } from './raster.js';

const FILE0 = 0x4000, FILE1 = 0x6000, ATTRIBUTES = 0x1800, FILE_SIZE = 0x1B00;
const IRQ_OFF = 0x40, EXROM_SELECT = 0x80;

// Index bit 0 blue, bit 1 red, bit 2 green, +8 BRIGHT. [r, g, b]
export const PALETTE = Array.from({ length: 16 }, (_, i) => {
  const v = i & 8 ? 255 : 205;
  return [i & 2 ? v : 0, i & 4 ? v : 0, i & 1 ? v : 0];
});
export const PALETTE_RGBA = Uint32Array.from(PALETTE, ([r, g, b]) => (0xFF000000 | (b << 16) | (g << 8) | r) >>> 0);

export function createScld({ ramOf }) {
  let bus, ram, ff = 0, border = 0, frames = 0, watchStart = FILE0, watchEnd = FILE0 + FILE_SIZE, follower = null;
  const raster = createRaster(paintSpan);
  const pixels = raster.rgba;
  let tall = null;                                           // the frame of two rows a line, made when first needed

  // The frame of a picture with two lines for each 2068 line: each line's row, then its second row, which is the same
  // but for the picture area, taken from `second`. Made when the frame is asked for, so other pictures cost nothing.
  function tallFrame(second) {
    tall ??= new Uint32Array(FRAME_W * TALL_FRAME_H);
    for (let y = 0; y < FRAME_H; y++) {
      const from = y * FRAME_W, to = 2 * from, row = pixels.subarray(from, from + FRAME_W);
      tall.set(row, to);
      tall.set(row, to + FRAME_W);
      const sy = y - SCREEN_Y;
      if (sy >= 0 && sy < SCREEN_H) tall.set(second.subarray(from + SCREEN_X, from + SCREEN_X + SCREEN_W), to + FRAME_W + SCREEN_X);
    }
    return tall;
  }

  // Only writes to memory the current mode shows need the beam to catch up. (In mode 0 the ROM keeps
  // working variables at $6000 and writes there constantly.)
  function watchDisplay() {
    const mode = ff & 7;
    watchStart = mode === 1 ? FILE1 : FILE0;
    watchEnd = (mode < 2 ? watchStart : FILE1) + FILE_SIZE;
  }

  const device = {
    name: 'scld', isVideo: true,
    // null, or paint(pixels, y, sy, from, to): something else supplies the picture area (core/scld2.js).
    picture: null,
    // null, or (n) => the RGBA of border colour number n: the SCLD 2 in a picture mode takes it from its palette.
    edge: null,
    // null, or a buffer laid out as the frame, where a picture of two lines for each 2068 line paints the second one.
    secondLines: null,
    // null, or { write(addr, value), frame() }: something else follows the stock screen (core/scld2.js). write
    // comes before the byte is stored; frame at the start of each frame, before the beam draws it.
    get follower() { return follower; },
    set follower(next) { follower = next; },
    get ram() { return ram; },                               // indexed by CPU address
    get bus() { return bus; },
    get flashing() { return (frames & 0x10) !== 0; },
    get portFF() { return ff; },
    get border() { return border; },
    set videoOn(on) { raster.enabled = on; },
    ports: [
      { mask: 0xFF, value: 0xFF, read: true, write: true },
      { mask: 0x01, value: 0x00, write: true },              // border: any even port (as TSRun; not measured)
    ],
    attach(b) { bus = b; ram = ramOf(); },
    reset() { ff = 0; border = 0; frames = 0; watchDisplay(); raster.startFrame(bus.frameStart); },
    portRead: () => ff,                                       // reads back the last write (measured)
    portWrite(port, value, tick) {
      raster.runTo(tick);
      if ((port & 0xFF) !== 0xFF) {                           // the ULA port: border, speaker, tape out
        border = value & 7;
        bus.signals.speaker?.(value, tick);
        return;
      }
      ff = value;
      watchDisplay();
      bus.signals.exrom = (value & EXROM_SELECT) !== 0;
      bus.remap();
    },
    beforeWrite(addr, tick, value) {
      if (addr >= watchStart && addr < watchEnd) raster.runTo(tick);
      if (follower !== null && addr >= FILE0 && addr < FILE0 + FILE_SIZE) {
        raster.runTo(tick);                                  // the follower changes what the beam shows
        follower.write(addr, value);
      }
    },
    runTo: (tick) => raster.runTo(tick),
    nextFrame(tick) {
      frames = (frames + 1) & 0xFF;
      device.follower?.frame();
      raster.startFrame(tick);
    },
    irqEnabled: () => (ff & IRQ_OFF) === 0,
    // 640 x 240, or 640 x 480 while a picture has two lines for each 2068 line. Ask each time: both can change.
    frame: () => (device.secondLines === null ? { width: FRAME_W, height: FRAME_H, rgba: pixels }
      : { width: FRAME_W, height: TALL_FRAME_H, rgba: tallFrame(device.secondLines) }),
  };

  // Paint 8 source pixels, each `wide` columns, clipped to [from, to).
  function cell(row, x, bits, ink, paper, wide, from, to) {
    if (x >= from && x + 8 * wide <= to) {
      let at = row + x;
      for (let mask = 0x80; mask !== 0; mask >>= 1) {
        const colour = bits & mask ? ink : paper;
        pixels[at++] = colour;
        if (wide === 2) pixels[at++] = colour;
      }
      return;
    }
    for (let i = 0, at = x; i < 8; i++) {
      const colour = bits & (0x80 >> i) ? ink : paper;
      for (let w = 0; w < wide; w++, at++) if (at >= from && at < to) pixels[row + at] = colour;
    }
  }

  function paintSpan(y, x0, x1) {
    const mode = ff & 7, row = y * FRAME_W, sy = y - SCREEN_Y;
    // In the 64-column modes bits 3-5 give the ink; paper and border are its complement.
    const hiRes = (mode & 4) !== 0;
    const n = hiRes ? ((ff >> 3) & 7) ^ 7 : border, edge = device.edge === null ? PALETTE_RGBA[n] : device.edge(n);
    if (sy < 0 || sy >= SCREEN_H) { pixels.fill(edge, row + x0, row + x1); return; }
    if (x0 < SCREEN_X) pixels.fill(edge, row + x0, row + Math.min(SCREEN_X, x1));
    if (x1 > SCREEN_X + SCREEN_W) pixels.fill(edge, row + Math.max(SCREEN_X + SCREEN_W, x0), row + x1);
    const from = Math.max(x0, SCREEN_X), to = Math.min(x1, SCREEN_X + SCREEN_W);
    if (to <= from) return;
    if (device.picture !== null) { device.picture(pixels, y, sy, from, to); return; }
    const line = ((sy & 0xC0) << 5) | ((sy & 7) << 8) | ((sy & 0x38) << 2), attributeRow = (sy >> 3) << 5;
    const first = (from - SCREEN_X) >> 4, last = (to - SCREEN_X + 15) >> 4;
    if (hiRes) {
      let left = FILE0 + line, right = FILE1 + line;
      if (mode === 4) right = FILE0 + ATTRIBUTES + attributeRow;
      else if (mode === 5) { left = FILE1 + line; right = FILE1 + ATTRIBUTES + attributeRow; }
      else if (mode === 7) left = right = FILE1 + line;
      const ink = PALETTE_RGBA[(ff >> 3) & 7], paper = PALETTE_RGBA[((ff >> 3) & 7) ^ 7];
      for (let col = first; col < last; col++) {
        const x = SCREEN_X + col * 16;
        cell(row, x, ram[left + col], ink, paper, 1, from, to);
        cell(row, x + 8, ram[right + col], ink, paper, 1, from, to);
      }
      return;
    }
    const base = mode & 1 ? FILE1 : FILE0, bitmap = base + line;
    // Hi-colour: one attribute byte for every pixel line, taken from the other display file.
    const attributes = mode & 2 ? (mode & 1 ? FILE0 : FILE1) + line : base + ATTRIBUTES + attributeRow;
    const flashing = (frames & 0x10) !== 0;                 // also device.flashing
    for (let col = first; col < last; col++) {
      const a = ram[attributes + col], bright = (a & 0x40) >> 3;
      let ink = (a & 7) | bright, paper = ((a >> 3) & 7) | bright;
      if (flashing && a & 0x80) { const swap = ink; ink = paper; paper = swap; }
      cell(row, SCREEN_X + col * 16, ram[bitmap + col], PALETTE_RGBA[ink], PALETTE_RGBA[paper], 2, from, to);
    }
  }
  return device;
}
