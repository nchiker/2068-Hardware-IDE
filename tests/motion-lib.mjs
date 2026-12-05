// Shared by the step F tests (docs/STEP_F_PLAN.md): a machine with the "*" commands, the video ROM and an SCLD 2; reading the
// frame the way a person looks at it (screen x, y and colour); frames saved as PNG files for looking at.
"use strict";
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import { dirname } from 'node:path';
import { machine, enter } from './commands-lib.mjs';
import { PALETTE_RGBA } from '../core/scld.js';
import { SCREEN_X, SCREEN_Y, SCREEN_W, SCREEN_H, FRAME_W } from '../core/raster.js';

export const rom = new Uint8Array(readFileSync(new URL('../roms/commands.bin', import.meta.url)));
// A machine in mode `mode` (1-6; 0 leaves the stock screen).
export function fitted(mode = 2) {
  const m = machine(rom, { memory: 'plus-128k', video: 'scld2' });
  if (mode) enter(m, `*mode ${mode}`);
  return m;
}
export const colourOf = (n) => PALETTE_RGBA[n];
// The mode's width and height in picture pixels.
const SIZE = [null, [256, 192], [256, 192], [512, 192], [512, 192], [512, 384], [512, 384]];
// The frame's colour at picture pixel (x, y) of the screen (y from the top, as the display shows it).
export function shows(m, x, y) {
  const f = m.video.frame(), [w, h] = SIZE[m.added.video.mode];
  const column = SCREEN_X + (w === 256 ? 2 * x : x), tall = f.height > 240;
  const row = tall ? 2 * (SCREEN_Y + (y >> 1)) + (y & 1) : SCREEN_Y + y;
  return f.rgba[row * FRAME_W + column];
}
// How many pixels of a rectangle of the picture show colour `want` (a palette entry's rgba).
export function count(m, x, y, w, h, want) {
  let n = 0;
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (shows(m, i, j) === want) n++;
  return n;
}
// The whole frame as a PNG at out/<test>/<name>.png
export function save(m, test, name) {
  // A frame of 240 lines is 512 wide in dots (modes 0-2 double the dots): each line is written twice, so the PNG's dots are square as on the monitor.
  const f = m.video.frame(), twice = f.height <= 240 ? 2 : 1, height = f.height * twice, raw = Buffer.alloc((f.width * 3 + 1) * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < f.width; x++) {
    const v = f.rgba[Math.floor(y / twice) * f.width + x], at = y * (f.width * 3 + 1) + 1 + x * 3;
    raw[at] = v & 255; raw[at + 1] = (v >> 8) & 255; raw[at + 2] = (v >> 16) & 255;
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(f.width, 0); head.writeUInt32BE(height, 4); head.set([8, 2, 0, 0, 0], 8);
  const path = new URL(`../out/${test}/${name}.png`, import.meta.url).pathname;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
  return path;
}
export { SCREEN_W, SCREEN_H };
