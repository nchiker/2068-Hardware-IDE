// 11 WAVES: 20 new colours on every line, two halves sliding against each other; letters ride a deep wave, mirrored.
"use strict";
import { BEAT } from '../music.mjs';
import { hsv, mix, smooth, rnd } from '../screen.mjs';
import { letter } from './pour.mjs';

const slot = new Uint8Array(256 * 192);
for (let y = 0; y < 192; y++) for (let x = 0; x < 256; x++) {
  const left = x < 128 + Math.sin(y * 0.065) * 22;
  const q = (x + Math.sin(y * 0.09) * 14 + Math.sin(x * 0.05 + y * 0.03) * 10) / 13;
  slot[y * 256 + x] = (left ? 0 : 10) + ((Math.floor(q) % 10) + 10) % 10;
}
const colourOf = (set, y, i, t, dir) => {
  const half = i < 10 ? 1 : -1, k = i % 10;
  const hue = set * 0.23 + 0.16 * Math.sin(y * 0.031 - t * 2.1 * half * dir) + k * 0.035 * half + t * 0.06 * half + (half < 0 ? 0.33 : 0);
  const v = 0.28 + 0.72 * Math.max(0, Math.sin(k / 10 * 6.2832 + y * 0.085 * half * dir - t * 7 * half)) ** 1.5;
  return hsv(Math.round(hue * 180) / 180, 0.85 - 0.3 * (v > 0.9), v);
};
export const COLOURS = (() => { const seen = new Set(); for (let y = 0; y < 192; y++) for (let i = 0; i < 20; i++) seen.add(colourOf(0, y, i, 2, 1)); return seen.size; })();
const TEXT = ' HELLO!  ' + COLOURS.toLocaleString('en-US') + ' COLOURS  THE TS2068 IN AN FPGA  THANKS FOR WATCHING';
const letters = {};
const up = (ch) => (letters[ch] ??= letter(ch, (y) => (y < 14 ? 15 : y < 20 ? 13 : 12), 14));
const down = {};
const mirror = (ch) => (down[ch] ??= letter(ch, (y) => (y < 12 ? 11 : y < 22 ? 10 : 9), 14));

export function waves(s, f, ctx) {
  const t = f / 60, kick = ctx.kick(), set = Math.floor(f / 384), dir = set % 2 ? -1 : 1;
  s.pal.set([0, 0, 0, 0, 0, 0, 0, 0, 0, 0x303040, 0x505068, 0x707090, 0x60A0FF, 0xB0D8FF, 0x080008, 0xFFFFFF], 0);
  s.lines = [];
  for (let y = 0; y < 192; y++) s.lines.push(Array.from({ length: 20 }, (_, i) => colourOf(set, y, i, t, dir)));
  for (let i = 0; i < 256 * 192; i++) s.pix[i] = 16 + slot[i];
  for (let i = 1; i < 8; i++) s.pal[i] = hsv(set * 0.23 + i * 0.04 + t * 0.15, 0.9, 0.25 + 0.6 * Math.max(0, Math.sin(i * 0.9 - t * 7)));
  s.borderLines = Array.from({ length: 240 }, (_, l) => 1 + (((l * dir + f) >> 3) % 7 + 7) % 7);      // one border write a line
  const out = f - (ctx.len - BEAT), blow = out > 0 ? out * out * 0.5 : 0;
  const scroll = f * 1.6 - 220;
  for (let i = 0; i < TEXT.length; i++) {
    const x = i * 36 - scroll;
    if (x <= -32 || x >= 256 || TEXT[i] === ' ') continue;
    const y = 40 + Math.sin(x * 0.024 + t * 3.3) * 22 - kick * 6;
    const fly = (k) => [blow * (rnd(i * 4 + k) - 0.5) * 2, blow * (rnd(i * 4 + k + 99) - 0.5) * 2];
    up(TEXT[i]).forEach((p, k) => { const [dx, dy] = fly(k); s.sprite(x + p.dx + dx, y + p.dy + dy, p.shape); });
    // the mirror row: the same shapes upside down, below the line at 100
    mirror(TEXT[i]).forEach((p, k) => { const [dx, dy] = fly(k); s.sprite(x + p.dx + dx, 168 - y + (16 - p.dy) + dy, p.shape, 2); });
  }
}
