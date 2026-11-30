// A checkpoint's picture as a PNG, made from the observation, so that looking never changes a run's timing.
// Standard mode only (256 x 192 with attributes; FLASH not shown). Another video mode is drawn from the first
// display file and the file name says so.
"use strict";

import { deflateSync, crc32 } from 'node:zlib';

const BORDER = 24, WIDTH = 256 + 2 * BORDER, HEIGHT = 192 + 2 * BORDER;

function colour(code, bright) {
  const v = bright ? 255 : 205;
  return [code & 2 ? v : 0, code & 4 ? v : 0, code & 1 ? v : 0];
}

function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4);
  Buffer.from(data).copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

export function pngOf(obs) {
  const rows = Buffer.alloc((WIDTH * 3 + 1) * HEIGHT);
  const put = (x, y, rgb) => rows.set(rgb, y * (WIDTH * 3 + 1) + 1 + x * 3);
  for (let y = 0; y < HEIGHT; y++) for (let x = 0; x < WIDTH; x++) put(x, y, colour(obs.border, false));
  for (let y = 0; y < 192; y++) {
    const line = ((y & 0xC0) << 5) | ((y & 7) << 8) | ((y & 0x38) << 2);
    for (let x = 0; x < 256; x++) {
      const a = obs.attrs[(y >> 3) * 32 + (x >> 3)], on = obs.screen[line + (x >> 3)] & (0x80 >> (x & 7));
      put(x + BORDER, y + BORDER, colour(on ? a & 7 : (a >> 3) & 7, (a & 0x40) !== 0));
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(WIDTH, 0);
  header.writeUInt32BE(HEIGHT, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}
