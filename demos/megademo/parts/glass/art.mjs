// 4 GLASS's data: one bank at $C000 (the 3D tables, the four gems, the sparks' rings, colours) and two of the plum
// bands' palettes, 56 steps of one cycle, shown at $E000.
"use strict";
import { maths, model, hull } from '../../shared/3d.mjs';
import { rgbBytes, mix } from '../../lib/art.mjs';

const hex = (c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
const HUES = [0x60B8FF, 0xFF5A90, 0x90F040, 0xC8E8FF];
export const PHASES = 56;

const ring = (n, y, r, a0 = 0) => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * 6.2832 + a0) * r, y, Math.sin((i / n) * 6.2832 + a0) * r]);
const cube = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => [x * 0.75, y * 0.75, z * 0.75])));
export const SHAPES = [
  [...ring(8, -0.55, 0.62), ...ring(8, -0.15, 1.1), [0, 1.15, 0]],          // cut gem
  cube,
  [...ring(6, -0.85, 0.55), ...ring(6, 0.85, 0.55), [0, -1.4, 0], [0, 1.4, 0]],    // long crystal
  [...ring(4, 0, 1.05), [0, -1.3, 0], [0, 1.3, 0]],                                // double pyramid
];

// corners (3d's form), then db faces ; a face: colour hue x 3 + 1, nx, ny, nz, three of its corners
//                     then db edges ; an edge: corner a, corner b, face A (which goes a to b), face B
function gemBytes(pts) {
  const faces = hull(pts);
  const head = model(pts, []);
  const out = [...head.slice(0, head.length - 1), faces.length];
  faces.forEach((f, i) => out.push((i % 4) * 3 + 1, ...f.n.map((v) => Math.round(v * 127) & 255), f.at[0], f.at[1], f.at[2]));
  const edges = new Map();
  faces.forEach((f, i) => f.at.forEach((a, k) => {
    const b = f.at[(k + 1) % f.at.length], key = Math.min(a, b) + ':' + Math.max(a, b);
    if (edges.has(key)) edges.get(key)[3] = i; else edges.set(key, [a, b, i, -1]);
  }));
  const list = [...edges.values()];
  if (list.some((e) => e[3] < 0) || list.length > 48 || faces.length > 32 || pts.length > 32) throw new Error('glass: a shape is not closed or too big');
  out.push(list.length, ...list.flat());
  return Uint8Array.from(out);
}

function rings() {                                   // two tilted rings, 256 steps each: dx, dy, behind
  const out = new Uint8Array(2 * 1024);
  [[0.5, 0.3], [-0.75, -0.35]].forEach(([tilt, roll], r) => {
    for (let i = 0; i < 256; i++) {
      const q = (i / 256) * 2 * Math.PI, R = 98;
      let x = Math.cos(q) * R, y = 0, z = Math.sin(q) * R, t;
      t = y * Math.cos(tilt) - z * Math.sin(tilt); z = y * Math.sin(tilt) + z * Math.cos(tilt); y = t;
      t = x * Math.cos(roll) - y * Math.sin(roll); y = x * Math.sin(roll) + y * Math.cos(roll); x = t;
      const k = 420 / (420 + z);
      out.set([Math.round(x * k) & 255, Math.round(y * k) & 255, z > 0 ? 1 : 0, 0], r * 1024 + i * 4);
    }
  });
  return out;
}

export function bank() {
  const out = new Uint8Array(8192), put = (at, bytes) => out.set(bytes, at);
  put(0, maths());
  put(0x800, rings());
  // entries 0-15, then 112..255: front and back colours mixed, 12 by 12
  const fixed = Array.from({ length: 16 }, () => [0, 0, 0]);
  fixed[1] = hex(0x240838); fixed[14] = hex(0xFFB0D8); fixed[15] = hex(0xFFFFFF);
  put(0x1000, rgbBytes(fixed));
  const face = (k) => mix([0, 0, 0], hex(HUES[(k / 3) | 0]), 0.35 + 0.22 * (k % 3));
  put(0x1040, rgbBytes(Array.from({ length: 144 }, (_, i) => mix(face((i / 12) | 0), face(i % 12), 0.42))));
  put(0x11F0, rgbBytes(Array.from({ length: 16 }, (_, i) => mix(hex(0x240838), hex(0xC050C0), Math.exp(-(15 - i) / 8)))));
  put(0x1220, Uint8Array.from({ length: 13 }, (_, k) => (k ? 111 + (k - 1) * 12 : 0)));   // + back colour 1-12
  put(0x1230, Uint8Array.from({ length: 256 }, (_, i) => {                                // the spark
    const x = (i & 15) - 7.5, y = (i >> 4) - 7.5;
    return Math.hypot(x, y) < 1.6 ? 15 : (Math.abs(x) < 1 && Math.abs(y) < 6) || (Math.abs(y) < 1 && Math.abs(x) < 6) ? 14 : 0;
  }));
  let at = 0x1400;
  SHAPES.forEach((pts, i) => { const m = gemBytes(pts); out[0x1330 + 2 * i] = (0xC000 + at) & 255; out[0x1331 + 2 * i] = (0xC000 + at) >> 8; put(at, m); at += m.length; });
  if (at > 0x2000) throw new Error('glass: the shapes are too long');
  return out;
}

export function plum() {                             // PHASES palettes of the 96 bands, 28 a bank
  const out = new Uint8Array(2 * 8192), tau = 2 * Math.PI;
  for (let p = 0; p < PHASES; p++) {
    const cols = Array.from({ length: 96 }, (_, i) => mix(hex(0x1A0428), hex(0x702078),
      Math.max(0, Math.sin((i / 30) * tau - (p / PHASES) * tau)) ** 3 * 0.9 + Math.max(0, Math.sin((i / 68) * tau + (p / PHASES) * tau)) * 0.25));
    out.set(rgbBytes(cols), ((p / 28) | 0) * 8192 + (p % 28) * 288);
  }
  return out;
}
