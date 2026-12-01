// A demo tape for step C3: the 256-colour chart as a mode-2 picture, in the format *save "name" screen writes (a
// type-4 header, the mode with palette and cell records, then 6 blocks of 8K). In the lab: ROM "Classic + * commands",
// Video "SCLD 2", insert demos/scld2-picture.tap, then type *load "" screen (it takes about 5 minutes at stock speed:
// watch the picture build up).      node demos/picture-tape.mjs
"use strict";
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { toTap } from '../tools/make-tape.mjs';
import { chartColour, colourCube } from '../core/scld2.js';

const block = (flag, data) => { const b = [flag, ...data]; return Uint8Array.from([...b, b.reduce((a, v) => a ^ v, 0)]); };
export function pictureTape(name = 'colours') {
  const mode = 2, blocks = 6, picture = new Uint8Array(blocks * 8192);
  for (let y = 0; y < 192; y++) for (let x = 0; x < 256; x++) picture[y * 256 + x] = chartColour(x, y);
  const palette = Array.from({ length: 256 }, (_, n) => colourCube(n)).flat();
  const records = Array.from({ length: 768 }, () => [255, 0, 0]).flat();   // ink white, paper black: FLASH and OVER as the chart
  const info = [mode, ...palette, ...records];
  const length = info.length + picture.length;
  const header = [4, ...[...name.padEnd(10).slice(0, 10)].map((c) => c.charCodeAt(0)), length & 255, length >> 8, mode, 0, blocks, 0];
  return toTap([block(0, header), block(0xFF, info), ...Array.from({ length: blocks }, (_, i) => block(0xFF, picture.subarray(i * 8192, (i + 1) * 8192)))]);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(new URL('scld2-picture.tap', import.meta.url), pictureTape());
  console.log('demos/scld2-picture.tap');
}
