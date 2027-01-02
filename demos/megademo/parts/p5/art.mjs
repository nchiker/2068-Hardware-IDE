// P5's data: a 128 x 128 map (one byte a place: height 0-63 x 4 + light 0-3), 510 rays of 48 offsets, the screen row
// of each height at each distance (19 pages), the colour of each map byte, and the 48 unrolled steps of the inner loop.
"use strict";
import { writeFileSync } from 'node:fs';
import { clamp, byte, rgbBytes, noise } from '../../lib/art.mjs';

const N = 128, STEPS = 48, DIRS = 510, PER_BANK = 85, ROWS = 88, HOR = 22, CAMH = 66, K = 30, SEA = 8;
const dist = (i) => 7 + i + 0.02 * i * i;
const pageOf = (i) => (i < 8 ? i : i < 20 ? 8 + ((i - 8) >> 1) : Math.min(18, 14 + Math.floor((i - 20) / 6)));

function heights() {                                    // smooth noise that wraps, in octaves
  const rnd = noise(42), h = new Float64Array(N * N);
  for (const [cells, amp] of [[4, 1], [8, 0.5], [16, 0.22], [32, 0.08]]) {
    const g = Array.from({ length: cells * cells }, rnd), step = N / cells;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const gx = Math.floor(x / step), gy = Math.floor(y / step), s = (t) => t * t * (3 - 2 * t), fx = s(x / step - gx), fy = s(y / step - gy);
      const at = (a, b) => g[(b % cells) * cells + (a % cells)];
      h[y * N + x] += amp * ((at(gx, gy) * (1 - fx) + at(gx + 1, gy) * fx) * (1 - fy) + (at(gx, gy + 1) * (1 - fx) + at(gx + 1, gy + 1) * fx) * fy);
    }
  }
  let lo = 9, hi = 0;
  for (const v of h) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  return h.map((v) => Math.max(SEA, Math.round(clamp((v - lo) / (hi - lo)) ** 1.5 * 48)));
}
export function map() {
  const h = heights(), out = new Uint8Array(N * N), rnd = noise(5);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const v = h[y * N + x], slope = v - h[y * N + ((x + 127) % N)] + (v - h[((y + 127) % N) * N + x]);
    const light = v <= SEA ? (rnd() < 0.12 ? 2 : 1) : clamp(Math.round(1.6 + slope * 0.45 + (rnd() - 0.5) * 0.25), 0, 3);
    out[y * N + x] = v * 4 + light;
  }
  return out;
}
export function rays() {                                // 6 banks of 85 rays x 48 words
  const out = new Uint8Array(6 * 8192);
  for (let d = 0; d < DIRS; d++) {
    const a = (d / DIRS) * 2 * Math.PI;
    for (let i = 0; i < STEPS; i++) {
      const off = (Math.round(Math.sin(a) * dist(i)) * N + Math.round(Math.cos(a) * dist(i))) & 0xFFFF;
      const at = Math.floor(d / PER_BANK) * 8192 + (d % PER_BANK) * 96 + i * 2;
      out[at] = off & 255; out[at + 1] = off >> 8;
    }
  }
  return out;
}
// 16 colours: 0 black, 1 the letters, 2-5 sky (top to horizon), 6-7 sea, 8 sand, 9-11 grass, 12-13 rock, 14-15 snow
export const palette = () => rgbBytes([[0, 0, 0], [255, 244, 214], [24, 40, 110], [60, 90, 170], [130, 150, 210], [250, 190, 140],
  [24, 70, 120], [60, 130, 170], [214, 186, 120], [26, 78, 40], [52, 122, 48], [104, 168, 60], [96, 70, 58], [150, 116, 92], [176, 190, 220], [250, 252, 255]]);
function colourPage() {
  const out = new Uint8Array(256);
  for (let v = 0; v < 256; v++) {
    const h = v >> 2, l = v & 3;
    const c = h <= SEA ? (l >= 2 ? 7 : 6) : h <= SEA + 2 ? (l < 1 ? 12 : 8) : h <= 24 ? 9 + Math.min(2, l > 0 ? l - 1 : 0) : h <= 35 ? (l >= 2 ? 13 : 12) : l >= 2 ? 15 : l === 1 ? 14 : 13;
    out[v] = c * 17;                                    // both dots of the byte
  }
  return out;
}
function rowPages() {
  const out = new Uint8Array(19 * 256);
  for (let p = 0; p < 19; p++) {
    const zs = [...Array(STEPS).keys()].filter((i) => pageOf(i) === p).map(dist), z = zs.reduce((a, b) => a + b, 0) / zs.length;
    for (let v = 0; v < 256; v++) out[p * 256 + v] = Math.max(0, Math.min(ROWS, Math.round(HOR + ((CAMH - (v >> 2)) * K) / z)));
  }
  return out;
}
export function include(dir) {
  writeFileSync(dir + 'tables.bin', Buffer.concat([colourPage(), rowPages()]));       // $2C00, then $2D00-$3FFF
  const sky = Array.from({ length: ROWS }, (_, r) => (r < 8 ? 2 : r < 15 ? 3 : r < HOR ? 4 : 5) * 17);
  writeFileSync(dir + 'sky.inc', 'skyrow: db ' + sky.slice(0, 44).join(',') + '\n        db ' + sky.slice(44).join(',') + '\n');
  writeFileSync(dir + 'pal.inc', '        db ' + Array.from(palette()).join(',') + '\n');
  let steps = '';
  for (let i = 0; i < STEPS; i++) steps += `        pop hl
        add hl,bc
        set 7,h
        set 6,h
        ld a,(hl)
        exx
        ld l,a
        ld h,ROWPAGE+${pageOf(i)}
        ld a,(hl)
        cp c
        jr nc,.n${i}
        ld h,COLPAGE
        ld h,(hl)
        ld b,a
        ld a,c
        ld c,b
        sub b
        ld b,a
        ld a,h
.f${i}:    ld (de),a
        dec d
        djnz .f${i}
.n${i}:    exx
`;
  writeFileSync(dir + 'steps.inc', steps);
}
