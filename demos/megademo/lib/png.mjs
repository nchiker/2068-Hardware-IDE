// PNG out: from packed RGB rows, or from the lab machine's frame.
"use strict";
import { writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';

export function writeRgb(path, rgb, width, height) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) Buffer.from(rgb.buffer, rgb.byteOffset + y * width * 3, width * 3).copy(raw, y * (width * 3 + 1) + 1);
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head.set([8, 2, 0, 0, 0], 8);
  writeFileSync(path, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}
// the lab's frame as 640 x 480 RGB (a frame of 240 lines is shown twice each)
export function labRgb(m) {
  const f = m.video.frame(), twice = f.height <= 240 ? 2 : 1, out = new Uint8Array(640 * 480 * 3);
  for (let y = 0; y < 480; y++) for (let x = 0; x < 640; x++) {
    const v = f.rgba[Math.floor(y / twice) * 640 + x], at = (y * 640 + x) * 3;
    out[at] = v & 255; out[at + 1] = (v >> 8) & 255; out[at + 2] = (v >> 16) & 255;
  }
  return out;
}
export const saveLab = (m, path) => { const rgb = labRgb(m); writeRgb(path, rgb, 640, 480); writeFileSync(path.replace(/png$/, 'rgb'), rgb); };      // .rgb: bench.mjs compares
