// 2 SOLIDS' data, one bank shown at $C000: the 3D tables, the bars, the border's flash, the sparks, the solids.
"use strict";
import { maths, model, convex, hull } from '../../shared/3d.mjs';
import { rgbBytes, mix } from '../../lib/art.mjs';

const hex = (c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
// dark to the colour to near white, as the film shades
const shade = (colour, t) => (t < 0.75 ? mix([0, 0, 0], hex(colour), 0.18 + 0.82 * t / 0.75) : mix(hex(colour), [255, 255, 255], (t - 0.75) * 3));
const ramp = (colour) => Array.from({ length: 24 }, (_, i) => shade(colour, i / 23));
export const TEAL = 120, ROSE = 144, LILAC = 168;

const BASE = 0x101868, BAR = 0xD89018;
const base = () => Array.from({ length: 96 }, (_, i) => mix(hex(BASE), [0, 0, 0], Math.abs(i - 48) / 80));
// 13 bands of one bar (the middle is 6), each bar a little browner than the one before
const profile = (k) => Array.from({ length: 13 }, (_, i) => {
  const d = Math.abs(i - 6);
  const c = mix(mix(hex(BAR), hex(0x402000), k * 0.18), hex(0xFFF0C0), d < 1.5 ? 0.7 : 0);
  return mix(c, hex(BASE), (d / 7) ** 2);
});

function sparks() {                                        // 22 steps of 32 sparks: x and y from the centre, halved
  const rnd = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const out = new Uint8Array(22 * 64), half = (v) => Math.max(-127, Math.min(127, Math.round(v / 2))) & 255;
  for (let t = 0; t < 22; t++) for (let i = 0; i < 32; i++) {
    const a = rnd(i) * 6.2832, v = 4 + rnd(i + 40) * 5;
    out[t * 64 + 2 * i] = half(Math.cos(a) * v * t);
    out[t * 64 + 2 * i + 1] = half(Math.sin(a) * v * t + t * t * 0.12);
  }
  return out;
}

const cube = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => [x * 0.7, y * 0.7, z * 0.7])));
const pyramid = [[0, -1.15, 0], [-0.9, 0.6, -0.9], [0.9, 0.6, -0.9], [0.9, 0.6, 0.9], [-0.9, 0.6, 0.9]];
const gem = [[1.15, 0, 0], [-1.15, 0, 0], [0, 1.15, 0], [0, -1.15, 0], [0, 0, 1.15], [0, 0, -1.15]];
// the eight-pointed star: eight spikes on an octahedron's faces; teal and rose as the two tetrahedra they make up
function star() {
  const k = 0.72, pts = [[k, 0, 0], [-k, 0, 0], [0, k, 0], [0, -k, 0], [0, 0, k], [0, 0, -k]], groups = [];
  for (const sx of [1, -1]) for (const sy of [1, -1]) for (const sz of [1, -1]) {
    const apex = pts.length;
    pts.push([sx * k, sy * k, sz * k]);
    const spike = [sx > 0 ? 0 : 1, sy > 0 ? 2 : 3, sz > 0 ? 4 : 5, apex];
    const faces = hull(spike.map((i) => pts[i])).map((f) => ({ at: f.at.map((i) => spike[i]), n: f.n, colour: sx * sy * sz > 0 ? TEAL : ROSE }))
      .filter((f) => f.at.includes(apex));                  // the base is inside the solid
    groups.push({ key: apex, faces });
  }
  return model(pts, groups);
}

// the two small gems of the star's bars: an octahedron leaning to the viewer, 8 steps of its quarter turn (after that
// it looks the same), each 3 x 3 sprite shapes of the lilac ramp
export function gems() {
  const out = new Uint8Array(3 * 8192), R = 21, tilt = 0.5, light = [-0.47, -0.66, -0.57];
  for (let f = 0; f < 8; f++) {
    const b = (f / 8) * (Math.PI / 2);
    const turned = gem.map(([x, y, z]) => {
      const X = x * Math.cos(b) + z * Math.sin(b), Z = -x * Math.sin(b) + z * Math.cos(b);
      return [(X * R) / 1.15, ((y * Math.cos(tilt) - Z * Math.sin(tilt)) * R) / 1.15, ((y * Math.sin(tilt) + Z * Math.cos(tilt)) * R) / 1.15];
    });
    const faces = hull(turned).filter((q) => q.n[2] < 0);
    for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) {
      const p = [x - 23.5, y - 23.5];
      for (const q of faces) {
        const inside = q.at.every((a, i) => { const u = turned[a], v = turned[q.at[(i + 1) % q.at.length]]; return (v[0] - u[0]) * (p[1] - u[1]) - (v[1] - u[1]) * (p[0] - u[0]) >= 0; });
        if (!inside) continue;
        const lit = Math.max(0, q.n[0] * light[0] + q.n[1] * light[1] + q.n[2] * light[2]);
        const tile = (y >> 4) * 3 + (x >> 4);
        out[(f * 9 + tile) * 256 + (y & 15) * 16 + (x & 15)] = LILAC + 4 + Math.round(lit * 19);
        break;
      }
    }
  }
  return out.subarray(0, 72 * 256);
}

export function bank() {
  const out = new Uint8Array(8192), put = (at, bytes) => out.set(bytes, at);
  put(0, maths());
  put(0x800, rgbBytes(base()));
  for (let k = 0; k < 4; k++) put(0xA00 + k * 64, rgbBytes(profile(k)));
  put(0xB00, rgbBytes(Array.from({ length: 16 }, (_, i) => mix(hex(BASE), hex(0x30D0C0), Math.exp(-(15 - i) / 8)))));
  put(0xC00, sparks());
  // entries 0-15, then the solids' three ramps
  const fixed = Array.from({ length: 16 }, () => [0, 0, 0]);
  fixed[1] = hex(BASE); fixed[14] = hex(0xFFB030); fixed[15] = hex(0xFFFFE8);
  put(0x1180, rgbBytes(fixed));
  put(0x1200, rgbBytes([...ramp(0x14C8B8), ...ramp(0xE01890), ...ramp(0xE8D8F0)]));
  const models = [
    convex(cube, () => TEAL), convex(cube, () => ROSE), convex(cube, () => LILAC),
    convex(pyramid, () => TEAL), convex(gem, () => ROSE), convex(pyramid, () => LILAC),
    star(), convex(gem, () => LILAC),
  ];
  let at = 0x1300;
  models.forEach((m, i) => { out[0x12E0 + 2 * i] = (0xC000 + at) & 255; out[0x12E1 + 2 * i] = (0xC000 + at) >> 8; put(at, m); at += m.length; });
  if (at > 0x1F00) throw new Error('solids: the models are too long');
  put(0x1F00, Uint8Array.from({ length: 256 }, (_, i) => { const d = Math.abs((i & 15) - 7.5) + Math.abs((i >> 4) - 7.5); return d < 3 ? 15 : d < 5 ? 14 : 0; }));
  return out;
}
