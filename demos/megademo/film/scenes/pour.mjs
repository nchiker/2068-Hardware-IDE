// 9 POUR: each row is the row above plus a bar, so the bars pour as ropes; the name bounces in big sprite letters.
"use strict";
import { BEAT } from '../music.mjs';
import { NAME } from '../../layout.mjs';
import { tiles, glyph, mix, shade, smooth, caption } from '../screen.mjs';

const letters = {};
export function letter(ch, body = (y) => 1 + Math.min(5, y >> 2), edge = 14) {           // 32 x 32 from our 8 x 16 letters, outlined
  const on = (x, y) => x >= 0 && y >= 0 && x < 32 && y < 32 && glyph(ch, x >> 2, y >> 1);
  return tiles(2, 2, (x, y) => {
    const X = x - 2, Y = y + 1;
    if (on(X, Y)) return on(X - 1, Y - 1) && on(X + 1, Y + 1) ? body(y) : 15;
    return on(X - 2, Y) || on(X + 2, Y) || on(X, Y - 2) || on(X, Y + 2) ? edge : 0;
  });
}
const METAL = [0xB8C0D0, 0xD87830, 0x5078B8];
const row = new Uint8Array(256);

export function pour(s, f, ctx) {
  const t = f / 60, kick = ctx.kick(), split = smooth((f - 4 * 96) / 96);
  s.pal[0] = 0; for (let i = 0; i < 6; i++) s.pal[1 + i] = mix(0xFFF090, 0xE02060, i / 5);
  s.pal[14] = 0x100818; s.pal[15] = 0xFFFFFF;
  const metal = Math.floor(f / 192) % 3;
  for (let k = 0; k < 2; k++) for (let i = 0; i < 24; i++) {
    const across = Math.sin((i + 0.5) / 24 * Math.PI);
    s.pal[32 + k * 24 + i] = shade(METAL[(metal + k) % 3], Math.max(0, across * 0.9 + (i > 5 && i < 9 ? 0.15 : 0) - 0.05));
  }
  for (let i = 0; i < 32; i++) s.pal[96 + i] = mix(0x080418, 0x301858, Math.max(0, Math.sin((i + t * 14) / 32 * 6.2832)));    // the slow wave behind
  for (let x = 0; x < 256; x++) row[x] = 96 + ((x >> 2) & 31);
  const out = f - (ctx.len - BEAT), apart = out > 0 ? smooth(out / (BEAT - 5)) : 0;
  const draw = (x, k) => { x = Math.round(x); for (let i = 0; i < 24; i++) if (x + i - 12 >= 0 && x + i - 12 < 256) row[x + i - 12] = 32 + k * 24 + i; };
  for (let y = 0; y < 176; y++) {
    const grow = Math.min(1, f / 40);
    for (let k = 0; k < 2; k++) {
      const side = k ? 1 : -1;
      const x = 128 + side * (split * 44 + apart * 150) + (Math.sin(y * 0.031 * (1 + k * 0.3) + t * (2.9 + k)) * 56 + Math.sin(y * 0.073 - t * (4.1 - k * 1.7)) * (26 + kick * 20)) * side * grow * (1 - apart * 0.7);
      draw(x, k);
    }
    s.pix.set(row, y * 256);
  }
  s.pix.fill(0, 176 * 256, 192 * 256);
  NAME.toUpperCase().split(' ').forEach((word, line) => [...word].forEach((ch, i) => {
    const key = ch; letters[key] ??= letter(ch);
    const bounce = Math.abs(Math.sin((f / BEAT + i * 0.22 + line * 0.5) * Math.PI)) * 30;
    const x = 128 + (i - word.length / 2) * 33 + Math.sin(t * 1.7 + line * 3) * 10, y = (line ? 118 : 46) - bounce + Math.max(0, 40 - f) * (line ? 5 : -5);
    for (const p of letters[key]) s.sprite(x + p.dx, y + p.dy, p.shape);
  }));
  if (out > BEAT - 5) { s.sprites = []; s.clear(0); }
  s.border = 7; s.pal[7] = mix(0x100828, 0x8040C0, kick);
  if (f < 192) caption(s, 'Each row: the one above + a bar', 176, 15, 0);
}
