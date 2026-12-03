// Draws the Pi's boot logo (pi/plymouth/ts2068/logo.png) in the 2068's own letters, taken from the home ROM's font.
//   node tools/make-boot-logo.mjs
"use strict";
import { readFileSync, writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';

const ROM = new URL('../roms/ts2068-0.rom', import.meta.url);
const OUT = new URL('../pi/plymouth/ts2068/logo.png', import.meta.url);
const FONT_AT = 0x3D00;        // character 32 (space); 8 bytes a character, top row first
const rom = readFileSync(ROM);
// 960 x 300: half the width of a 1920 x 1080 screen, so the boot logo and the background that follows it match exactly there
const WIDTH = 960, HEIGHT = 330;
const pixels = new Uint8Array(WIDTH * HEIGHT * 3);   // black

function text(str, scale, y, [r, g, b]) {
  const x0 = Math.floor((WIDTH - str.length * 8 * scale) / 2);
  [...str].forEach((ch, i) => {
    for (let row = 0; row < 8; row++) {
      const bits = rom[FONT_AT + (ch.charCodeAt(0) - 32) * 8 + row];
      for (let col = 0; col < 8; col++) {
        if (!(bits & (0x80 >> col))) continue;
        for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) {
          const at = ((y + row * scale + dy) * WIDTH + x0 + (i * 8 + col) * scale + dx) * 3;
          pixels[at] = r; pixels[at + 1] = g; pixels[at + 2] = b;
        }
      }
    }
  });
}
text('TS2068', 20, 20, [255, 255, 255]);
text('HARDWARE LAB', 7, 196, [170, 170, 170]);

// Three bars across the full width, in the 2068's own bright colours (red, yellow, green): change them here.
const BARS = [[255, 0, 0], [255, 255, 0], [0, 255, 0]], BAR_TOP = 276, BAR_HEIGHT = 10, BAR_GAP = 4;
BARS.forEach(([r, g, b], i) => {
  for (let y = BAR_TOP + i * (BAR_HEIGHT + BAR_GAP); y < BAR_TOP + i * (BAR_HEIGHT + BAR_GAP) + BAR_HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) { const at = (y * WIDTH + x) * 3; pixels[at] = r; pixels[at + 1] = g; pixels[at + 2] = b; }
  }
});

const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
};
const header = Buffer.alloc(13);
header.writeUInt32BE(WIDTH, 0); header.writeUInt32BE(HEIGHT, 4); header[8] = 8; header[9] = 2;   // 8-bit RGB
const raw = Buffer.alloc((WIDTH * 3 + 1) * HEIGHT);
for (let y = 0; y < HEIGHT; y++) Buffer.from(pixels.buffer, y * WIDTH * 3, WIDTH * 3).copy(raw, y * (WIDTH * 3 + 1) + 1);
writeFileSync(OUT, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
console.log('wrote', OUT.pathname, WIDTH + 'x' + HEIGHT);
