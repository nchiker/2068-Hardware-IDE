// 1 BURST: rings of balls burst from the centre through stars, rush in as the title, which turns edge-on and flies at
// the viewer; one ball fills the screen.
"use strict";
import { BEAT } from '../music.mjs';
import { NAME } from '../../layout.mjs';
import { span, disc, dot, ball, shape, caption, ramp, mix, rnd, smooth } from '../screen.mjs';

const BALLS = [ball(3, 4, 4), ball(4.5, 4, 4), ball(6, 4, 4), ball(7.9, 4, 4)];
const HOT = [ball(3, 8, 4), ball(4.5, 8, 4), ball(6, 8, 4), ball(7.9, 8, 4)];
const LETTERS = {                                              // 5 x 7
  S: '01111100001000001110000010000111110',
  E: '11111100001000011110100001000011111',
  C: '01111100001000010000100001000001111',
  O: '01110100011000110001100011000101110',
  N: '10001110011100110101100111001110001',
  D: '11110100011000110001100011000111110',
  U: '10001100011000110001100011000101110',
  R: '11110100011000111110101001001010001',
  I: '11111001000010000100001000010011111',
  L: '10000100001000010000100001000011111',
  A: '01110100011000111111100011000110001',
  P: '11110100011000111110100001000010000',
  '2': '01110100010000100010001000100011111',
  '0': '01110100011001110101110011000101110',
  '6': '00110010001000011110100011000101110',
  '8': '01110100011000101110100011000101110',
};
const TITLE = [];                                              // blocks of 5 x 5 dots: x, y from the middle, and the letter's number
const WORDS = NAME.toUpperCase().split(' ');
let count = 0;                                                 // letters in all
WORDS.forEach((word, line) => [...word].forEach((ch, i) => {
  const bits = LETTERS[ch];
  for (let v = 0; v < 7; v++) for (let u = 0; u < 5; u++) if (bits[v * 5 + u] === '1') TITLE.push([(i - word.length / 2) * 32 + u * 5 + 3, -44 + line * 50 + v * 5, count, v]);
  count++;
}));

export function burst(s, f, ctx) {
  const kick = ctx.kick();
  s.pal.set([0x000000, 0x2A2440, 0x6A6080, 0xE8E0FF], 0);
  ramp(s.pal, 4, 4, 0xFF8A10); ramp(s.pal, 8, 4, 0xFFE0A0);
  ramp(s.pal, 16, 8, 0xFF7A18);
  s.pal[3] = mix(0x000000, 0xC04800, kick);                    // the border pulses, on an entry no ball uses
  s.border = 3; s.pal[4] = 0x5A1800;
  s.clear(0);
  for (let i = 0; i < 256; i++) {                               // stars flying out
    const z = 1 - ((rnd(i) + f * (0.004 + 0.006 * (f > 4 * 96))) % 1), a = rnd(i + 500) * 6.2832, r = (8 + rnd(i + 900) * 40) / z;
    dot(s, 128 + Math.cos(a) * r, 96 + Math.sin(a) * r, z > 0.6 ? 1 : z > 0.3 ? 2 : 11);
  }
  if (f < 4 * 96) {                                             // a ring every second beat, each bigger, turning the other way
    const n = Math.floor(f / (2 * BEAT)), t = (f % (2 * BEAT)) / (2 * BEAT), dir = n % 2 ? -1 : 1, size = Math.min(3, n >> 1);
    const R = (1 - (1 - t) ** 3) * (100 + n * 12) + t * 24;
    for (let i = 0; i < 64; i++) {
      const two = n >= 2 && i % 2, a = i / 64 * 6.2832 + dir * t * (2.2 + n * 0.2) * (two ? -1 : 1), r = R * (two ? 0.55 : 1);
      s.sprite(120 + Math.cos(a) * r * 1.15, 88 + Math.sin(a) * r * 0.86, (i % 8 < 4 ? BALLS : HOT)[size]);
    }
  } else if (f < 6 * 96) {                                      // the title arrives, two letters or so a beat
    const t = f - 4 * 96, group = Math.floor(t / BEAT), in1 = (t % BEAT) / BEAT;
    const groupOf = (l) => Math.min(7, Math.floor(l * 8 / count));
    for (const [x, y, l, v] of TITLE) {
      const g = groupOf(l);
      if (g > group || (g === group && in1 < 0.6)) continue;
      const wave = Math.sin(t * 0.14 + y * 0.09) * 3.5;           // every row of the title by itself
      for (let r = 0; r < 5; r++) span(s, 96 + y + r, 128 + x + wave, 128 + x + wave + 5, 16 + Math.min(7, 2 + ((v + (t >> 3)) % 6) + (r === 0 ? 1 : 0)));
    }
    const mine = TITLE.filter((b) => groupOf(b[2]) === group);
    for (let i = 0; i < 40 && mine.length; i++) {                // balls rushing in to where the next blocks will be
      const [x, y] = mine[Math.floor(i * mine.length / 40)], a = rnd(i + group * 64) * 6.2832, d = (1 - smooth(in1 / 0.75)) * 170;
      if (in1 < 0.75) s.sprite(128 + x - 5 + Math.cos(a + in1 * 3) * d, 96 + y - 5 + Math.sin(a + in1 * 3) * d, HOT[1]);
    }
    for (let i = 0; i < 24; i++) { const a = i / 24 * 6.2832 + t * 0.045; s.sprite(120 + Math.cos(a) * 118, 88 + Math.sin(a) * 78, BALLS[1 + (Math.sin(a) > 0)]); }
  } else {                                                       // edge-on, then at the viewer
    const t = f - 6 * 96;
    if (t < 72) {
      const c = Math.cos(t / 72 * Math.PI / 2 * 5);              // turns over about its long axis
      for (const [x, y, , v] of TITLE) for (let r = 0; r < 5; r++) {
        const yy = (y + r) * c;
        span(s, Math.round(96 + yy), 128 + x * (1 + 0.04 * Math.sin(t * 0.2)), 128 + x + 5, 16 + (c > 0 ? 3 + (v % 5) : 1 + (v % 3)));
      }
      for (let i = 0; i < 64; i++) { const a = i / 64 * 6.2832 - t * 0.05; s.sprite(120 + Math.cos(a) * 122, 88 + Math.sin(a) * 40 * c + Math.sin(a * 3 + t * 0.1) * 30, (i % 2 ? BALLS : HOT)[1]); }
    } else {
      for (let i = 0; i < 64; i++) {                              // balls from where the title was, coming at us, round and round
        const [x, y] = TITLE[Math.floor(i * TITLE.length / 64)];
        const z = ((t - 72) / 72 + rnd(i) * 0.9) % 1, k = 0.25 + z * z * 2.6;
        s.sprite(120 + (x + (rnd(i + 7) - 0.5) * 20) * k, 88 + y * k, (i % 3 ? BALLS : HOT)[Math.min(3, Math.floor(z * 4))]);
      }
    }
  }
  const out = f - (ctx.len - BEAT);
  if (out >= 0) { disc(s, 128, 96, 8 + (out / (BEAT - 5)) ** 2 * 170, 11); if (out > BEAT - 5) { s.clear(11); s.sprites = []; s.border = 5; s.pal[5] = s.pal[11]; } }
  if (f < 192) caption(s, '64 sprites, 60 times a second', 176, 15, 0);
}
