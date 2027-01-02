// Sample playback on an AY with tone and noise off: the three volume registers are the level. The levels of one
// channel by volume 0-15 as the board's sound chip gives them (fpga/vendor/jt49).
"use strict";
export const LEVELS = [0, 1, 2, 3, 4, 6, 9, 13, 22, 31, 45, 63, 90, 127, 180, 255];
// three 256-byte tables: for sample s, the volumes of channels A, B, C whose sum is nearest 3 s
export function volumeTables() {
  const sums = [];
  for (let a = 0; a < 16; a++) for (let b = 0; b <= a; b++) for (let c = 0; c <= b; c++) sums.push([LEVELS[a] + LEVELS[b] + LEVELS[c], a, b, c]);
  const out = new Uint8Array(768);
  for (let s = 0; s < 256; s++) {
    let best = sums[0];
    for (const x of sums) if (Math.abs(x[0] - 3 * s) < Math.abs(best[0] - 3 * s)) best = x;
    out[s] = best[1]; out[256 + s] = best[2]; out[512 + s] = best[3];
  }
  return out;
}
