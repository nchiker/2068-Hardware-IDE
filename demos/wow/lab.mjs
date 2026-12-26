// What the checks in this folder share: the program's symbols and a picture saved as PNG.
"use strict";
import { readFileSync, writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import { fileURLToPath } from 'node:url';

export const HERE = fileURLToPath(new URL('.', import.meta.url));
export const sym = Object.fromEntries(readFileSync(HERE + 'gen/wow.sym', 'utf8').split('\n').map((l) => /^(\S+): EQU 0x([0-9A-F]+)/.exec(l)).filter(Boolean).map((m) => [m[1], parseInt(m[2], 16)]));

export function savePng(m, path) {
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
  writeFileSync(path, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}

