// P3's data: a golden eight-armed ring, 24 turns of it (an eighth of a circle, so it goes round for ever) cut into 64
// sprite shapes each; a moonlit sea 512 x 176; the palette; the sea's waves.
"use strict";
import { clamp, mix, ramp, byte, rgbBytes, bayer, noise } from '../../lib/art.mjs';

const TURNS = 24, HORIZON = 84;
function gold(x, y, rot) {                               // -> 0 (nothing) or light 0..1 plus 0.001
  const dx = x - 63.5, dy = y - 63.5, r = Math.hypot(dx, dy), a = Math.atan2(dy, dx) + rot;
  const sect = ((a % (Math.PI / 4)) + Math.PI / 4) % (Math.PI / 4) - Math.PI / 8;        // -pi/8 .. pi/8 about an arm
  let h = -1, nx = 0, ny = 0;
  const tube = (dist, half, ux, uy) => {                 // a round bar: dist from its axis, (ux,uy) the way out of it
    if (Math.abs(dist) > half) return;
    const s = dist / half, z = Math.sqrt(1 - s * s) * half;
    if (z > h) { h = z; nx = ux * s; ny = uy * s; }
  };
  tube(r - 45, 8, dx / r, dy / r);                        // the ring
  const off = r * Math.sin(sect - Math.sin(r / 16) * 0.16);
  if (r > 10 && r < 45) { const t = Math.atan2(dy, dx) - sect; tube(off, 2.5 + 3 * Math.abs(r - 27) / 17, -Math.sin(t), Math.cos(t)); }
  if (r >= 50 && r < 63.5) { const t = Math.atan2(dy, dx) - sect; tube(off, (63.5 - r) * 0.55, -Math.sin(t), Math.cos(t)); }
  tube(r, 13, r ? dx / r : 0, r ? dy / r : 0);             // the boss
  if (h < 0) return 0;
  const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
  const light = clamp(-0.55 * nx - 0.65 * ny + 0.52 * nz);
  return 0.001 + clamp(0.16 + 0.68 * light + 0.5 * Math.pow(light, 9));
}
export function ring() {                                 // 24 x 16K: 64 shapes of 16 x 16, row by row of tiles
  const out = new Uint8Array(TURNS * 16384);
  for (let f = 0; f < TURNS; f++) for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    const v = gold(x, y, (f / TURNS) * (Math.PI / 4));
    if (!v) continue;
    const tile = (y >> 4) * 8 + (x >> 4);
    out[f * 16384 + tile * 256 + (y & 15) * 16 + (x & 15)] = 80 + Math.min(63, Math.floor(v * 63 + bayer(x, y)));
  }
  return out;
}
export function sea() {                                  // 512 x 176: entries 16-79
  const out = new Uint8Array(512 * 176), rnd = noise(7);
  const put = (x, y, v) => { out[y * 512 + x] = 16 + Math.max(0, Math.min(63, Math.floor(v + bayer(x, y)))); };
  const moon = { x: 300, y: 34, r: 17 };
  for (let y = 0; y < 176; y++) for (let x = 0; x < 512; x++) {
    let v;
    if (y < HORIZON) {
      const d = Math.hypot(x - moon.x, y - moon.y);
      v = 2 + 22 * (y / HORIZON) ** 2 + 20 * Math.exp(-d / 30);
      if (d < moon.r) v = 62 - 3 * clamp(Math.sin(x * 0.23 + y * 0.11) * Math.sin(y * 0.19 - x * 0.07) + Math.sin(x * 0.51 - y * 0.37) * 0.4);
      else if (rnd() < 0.004 && y < HORIZON - 8) v = 40 + rnd() * 23;
      const hill = HORIZON - 9 - 6 * Math.sin(x * 0.025) - 3 * Math.sin(x * 0.083);
      if (y > hill && (x < 190 || x > 400)) v = 0;
    } else {
      const t = (y - HORIZON) / (176 - HORIZON);
      v = 20 - 14 * t + 6 * Math.sin(y * 1.9 + Math.sin(x * 0.06) * 3) * t;
      const glint = clamp(1 - Math.abs(x - moon.x) / (12 + 60 * t));
      if (Math.sin(y * 2.7 + x * 0.19) + Math.sin(x * 0.07 - y * 0.9) > 0.9) v += 40 * glint;
    }
    put(x, y, v);
  }
  return out;
}
export function palette() {
  const list = [[0, 0, 0]];
  for (let i = 1; i < 256; i++) {
    let c = [0, 0, 0];
    if (i === 15) c = [255, 244, 214];
    else if (i >= 16 && i < 80) c = ramp([[0, [1, 2, 12]], [0.3, [14, 30, 74]], [0.6, [48, 90, 140]], [0.85, [150, 190, 214]], [1, [255, 250, 230]]], (i - 16) / 63);
    else if (i >= 80 && i < 144) c = ramp([[0, [40, 14, 4]], [0.3, [120, 62, 10]], [0.55, [206, 136, 22]], [0.8, [255, 206, 70]], [1, [255, 252, 220]]], (i - 80) / 63);
    list.push(c);
  }
  return rgbBytes(list);
}
// for the part's row loop: 8 pages of waves (page 0 none), then 176 x (phase, page, source address bytes 1 and 2 of
// the row's start), then a page of slow sine 0-127 for the ring's path
export function waves(seaBank) {
  const out = new Uint8Array(8 * 256 + 176 * 4 + 512);
  for (let p = 0; p < 8; p++) for (let i = 0; i < 256; i++) {
    const s = (i / 256) * 2 * Math.PI;
    out[p * 256 + i] = p ? byte(128 + (3 + p * 5) * Math.sin(s)) : byte(128 + 44 * Math.sin(s));
  }
  for (let y = 0; y < 176; y++) {
    const water = y >= HORIZON, at = seaBank * 8192 + y * 512;
    out.set([water ? (y * y / 9) & 255 : 0, water ? 1 + Math.min(6, Math.floor((y - HORIZON) / 13)) : 0, (at >> 8) & 255, at >> 16], 2048 + y * 4);
  }
  for (let i = 0; i < 256; i++) out[2816 + i] = Math.round(63.5 + 63.5 * Math.sin((i / 256) * 2 * Math.PI));
  return out;
}
