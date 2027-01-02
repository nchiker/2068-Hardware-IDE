// P1's picture: a dawn whose sky and sea get their colours line by line. Machine line y (two picture rows in mode 6)
// uses palette entries 16 + 20 * (y mod 12) + k, k = 0-19 across the line, dithered; the ring writes that set's
// colours two lines before the line is shown. The sun, the headlands and the birds use the fixed entries 0-15.
"use strict";
import { clamp, mix, ramp, byte, rgbBytes, bayer, noise } from '../../lib/art.mjs';

const W = 512, LINES = 192, HORIZON = 132, SUN = { x: 256, y: 120, r: 30 };
export const FIXED = [
  [0, 0, 0], [16, 16, 70], [150, 20, 30], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0],
  [18, 8, 30], [44, 16, 44], [96, 34, 52], [255, 250, 225], [255, 226, 130], [255, 186, 74], [255, 130, 52], [255, 244, 214],
];
function colour(y, x) {
  const dx = (x - SUN.x) / 2, d = Math.hypot(dx, y - SUN.y);
  if (y < HORIZON) {
    let c = ramp([[0, [8, 6, 40]], [0.32, [44, 22, 96]], [0.55, [126, 40, 120]], [0.74, [224, 76, 96]], [0.9, [255, 148, 70]], [1, [255, 210, 120]]], y / HORIZON);
    c = mix(c, [255, 240, 180], Math.exp(-d / 46) * 0.85);
    // thin clouds
    const band = Math.sin(y * 0.37 + Math.sin(x * 0.021) * 2.4) * Math.sin(y * 0.091 + x * 0.013);
    if (y > 20 && y < 112 && band > 0.35) c = mix(c, [255, 120 + y / 2, 120], (band - 0.35) * 0.9);
    return c;
  }
  const t = (y - HORIZON) / (LINES - HORIZON);
  let c = ramp([[0, [190, 84, 100]], [0.25, [86, 40, 100]], [1, [6, 10, 44]]], t);
  const glint = clamp(1 - Math.abs(x - SUN.x) / (34 + 190 * t)) * (0.55 + 0.45 * Math.sin(y * 2.1 + x * 0.07 * (1.2 - t)));
  return mix(c, [255, 214, 130], glint * (1 - t * 0.6));
}
export function stream() {                              // 192 lines x 20 colours x 3
  const list = [];
  for (let y = 0; y < LINES; y++) for (let k = 0; k < 20; k++) list.push(colour(y, (k * (W - 1)) / 19));
  return rgbBytes(list);
}
function headland(x, y) {                               // 0 = sky or sea, else a fixed entry
  const left = 96 + 58 * Math.pow(x / 150, 2) + 5 * Math.sin(x * 0.09) + 3 * Math.sin(x * 0.27);
  const right = 114 + 40 * Math.pow((W - x) / 130, 2) + 4 * Math.sin(x * 0.13) + 2 * Math.sin(x * 0.41);
  if (x < 190 && y >= left && y < 160 - x / 14) return y < left + 2 ? 10 : 8;
  if (x > 360 && y >= right && y < 156 - (W - x) / 16) return y < right + 2 ? 10 : 9;
  return 0;
}
// tall: 384 rows (mode 6), else 192 (mode 4)
export function picture(tall) {
  const rows = tall ? 2 : 1, out = new Uint8Array(W * LINES * rows);
  for (let row = 0; row < LINES * rows; row++) for (let x = 0; x < W; x++) {
    const y = row / rows, line = Math.floor(y);
    let v = headland(x, y);
    const d = Math.hypot((x - SUN.x) / 2, y - SUN.y);
    if (!v && y < HORIZON && d < SUN.r) {
      const band = (y - (SUN.y - SUN.r)) / (2 * SUN.r) * 3;
      v = 11 + Math.min(3, Math.floor(band + bayer(x, row) * 0.9));
      if (y > SUN.y && (Math.floor(y - SUN.y) % 5) === 0) v = 0;          // bars of haze across the lower disc
    }
    if (!v) v = 16 + 20 * (line % 12) + Math.min(19, Math.floor(x * 19 / (W - 1) + bayer(x, row)));
    out[row * W + x] = v;
  }
  return out;
}
// eight 16 x 16 birds (two wing positions), entry 8; see-through 0
export function shapes() {
  const out = new Uint8Array(2 * 256);
  for (let f = 0; f < 2; f++) for (let x = 0; x < 16; x++) {
    const a = Math.abs(x - 7.5), y = Math.round(f ? 9 - a * 0.6 + a * a * 0.03 : 5 + Math.sin(a / 7.5 * Math.PI) * -3 + a * 0.45);
    for (const dy of a < 2 ? [0, 1, 2] : [0, 1]) if (y + dy >= 0 && y + dy < 16) out[f * 256 + (y + dy) * 16 + x] = 8;
  }
  return out;
}
export const fixed = () => rgbBytes(FIXED);
export function distinct() {                            // colours that can be on the screen together
  const s = stream(), set = new Set();
  for (let i = 0; i < s.length; i += 3) set.add((s[i] << 16) | (s[i + 1] << 8) | s[i + 2]);
  FIXED.forEach((c) => set.add((c[0] << 16) | (c[1] << 8) | c[2]));
  return set.size;
}
