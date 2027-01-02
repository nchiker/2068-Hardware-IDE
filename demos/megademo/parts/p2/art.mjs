// P2's data: the ribbon (256 twist angles x 16 strips x RGB), the sine and address tables, the picture of strips, and
// a short choir for the sample player (our own synthesis).
"use strict";
import { clamp, mix, byte } from '../../lib/art.mjs';
import { volumeTables } from '../../lib/ay.mjs';

export const LINE_HZ = 60.11 * 262, SAMPLE_BYTES = 16 * 8192;
const FACES = [[255, 180, 60], [80, 170, 255], [255, 90, 130], [110, 230, 160]];

// 256 x 48 bytes: a square column seen from the front, at each angle of its twist
export function ribbon() {
  const out = new Uint8Array(256 * 48);
  for (let p = 0; p < 256; p++) {
    const th = (p / 256) * 2 * Math.PI;
    for (let i = 0; i < 16; i++) {
      const x = ((i + 0.5) / 16) * 2 - 1;
      let c = [14, 8, 28];
      for (let f = 0; f < 4; f++) {
        const a = Math.sin(th + f * Math.PI / 2), b = Math.sin(th + (f + 1) * Math.PI / 2);
        if (a < b && x >= a && x <= b) {
          const facing = clamp(Math.cos(th + f * Math.PI / 2 + Math.PI / 4)), edge = Math.min(x - a, b - x);
          c = mix([20, 10, 30], FACES[f], 0.22 + 0.78 * facing);
          if (edge < 0.07) c = mix(c, [255, 255, 255], 0.45 * facing);
          if (facing > 0.93) c = mix(c, [255, 255, 255], (facing - 0.93) * 6);
        }
      }
      out.set(c.map(byte), p * 48 + i * 3);
    }
  }
  return out;
}
// one 8K bank: $0000 the three volume tables, $300 a sine (0-127), $400 / $500 the low and high bytes of the address
// of ribbon row n in slots 2-3, $600 the background's colour of each of 192 lines (3 bytes)
export function tables() {
  const out = new Uint8Array(0x900);
  out.set(volumeTables(), 0);
  for (let i = 0; i < 256; i++) {
    out[0x300 + i] = Math.round(63.5 + 63.5 * Math.sin((i / 256) * 2 * Math.PI));
    const at = 0x4000 + i * 48; out[0x400 + i] = at & 255; out[0x500 + i] = at >> 8;
  }
  for (let y = 0; y < 192; y++) {
    const bar = Math.pow(Math.abs(Math.sin((y / 192) * Math.PI * 4)), 3), hue = y < 96 ? [40, 30, 120] : [110, 30, 90];
    out.set(mix([2, 2, 12], hue, bar).map(byte), 0x600 + y * 3);
  }
  return out;
}
// mode 2: 16 strips of 12 dots, each row using its own set of 16 entries (64 + 16 * (y & 3)), 0 beside them
export function picture() {
  const out = new Uint8Array(256 * 192);
  for (let y = 0; y < 192; y++) for (let i = 0; i < 16; i++) out.fill(64 + 16 * (y & 3) + i, y * 256 + 32 + 12 * i, y * 256 + 44 + 12 * i);
  return out;
}
// four voices singing "ah" (a D major chord), each twice with a little detune; every pitch a whole number of cycles
// in the loop, so it goes round without a click
export function choir() {
  const n = SAMPLE_BYTES, secs = n / LINE_HZ, x = new Float64Array(n);
  const formant = (f) => Math.exp(-(((f - 750) / 130) ** 2)) + 0.6 * Math.exp(-(((f - 1180) / 160) ** 2)) + 0.22 * Math.exp(-(((f - 2600) / 300) ** 2)) + 0.06;
  const whole = (hz) => Math.round(hz * secs) / secs;
  let v = 0;
  for (const base of [146.83, 220.0, 293.66, 369.99]) for (const detune of [0.997, 1.004]) {
    const f0 = whole(base * detune), vib = whole(4.6 + v * 0.23);
    for (let h = 1; h <= 20 && f0 * h < 3400; h++) {
      const a = formant(f0 * h) / Math.pow(h, 0.7), ph = (v * 2.4 + h * h * 0.7) % (2 * Math.PI);
      for (let i = 0; i < n; i++) { const t = i / LINE_HZ; x[i] += a * Math.sin(2 * Math.PI * f0 * h * t + ph + h * 0.9 * Math.sin(2 * Math.PI * vib * t)); }
    }
    v++;
  }
  let most = 0;
  for (const s of x) most = Math.max(most, Math.abs(s));
  return Uint8Array.from(x, (s) => byte(128 + (s / most) * 127));
}
