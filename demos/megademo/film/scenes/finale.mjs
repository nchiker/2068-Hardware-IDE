// 13 FINALE: everything at once: bars, a gem, 256 dots in rings and 64 balls that spell the last words.
"use strict";
import { BEAT } from '../music.mjs';
import { ball, turn, eye, mix, dot, ramp, glyph, smooth } from '../screen.mjs';
import { draw, bars, solid, GEM, CUBE } from './solids.mjs';

const BALL = ball(3.8, 2, 5);
const spell = (word) => {                                        // 64 places on our letters, 5 x 7
  const on = [];
  [...word].forEach((ch, c) => { for (let v = 0; v < 7; v++) for (let u = 0; u < 5; u++) if (glyph(ch, u + 1, v * 2)) on.push([c * 6 + u, v]); });
  const w = word.length * 6 - 1;
  return Array.from({ length: 64 }, (_, i) => { const [x, y] = on[Math.floor(i * on.length / 64)]; return [(x - (w - 1) / 2) * 13, (y - 3) * 14]; });
};
const WORDS = [spell('SEE'), spell('YOU'), spell('BYE')];
const LOOK = [[0x101868, 0xD89018, 0x14C8B8, 0xFF9030], [0x28043C, 0xC02878, 0x90F040, 0xFF5A90], [0x180800, 0xC06018, 0x60B8FF, 0x40E0C8], [0x100828, 0x4858D0, 0xF8C800, 0xFF3828]];

export function finale(s, f, ctx) {
  const t = f / 60, kick = ctx.kick(), [base, bar, body, balls] = LOOK[Math.floor(f / 192) % 4];
  const fall = smooth((f - 11 * 96) / (96 - BEAT - 4));
  s.pal[0] = 0; s.pal[15] = 0xFFFFFF;
  ramp(s.pal, 2, 5, balls);
  bars(s, f, base, bar, 1.6);
  ramp(s.pal, 120, 24, body);
  for (let i = 0; i < 4; i++) s.pal[150 + i] = [0x8090C0, 0xC0C0E0, 0xFFF0A0, 0xFFFFFF][i];
  const bar4 = Math.floor(f / 96), words = bar4 === 3 || bar4 === 7 || bar4 >= 9;
  const into = words ? smooth((f - (bar4 >= 9 ? 9 : bar4) * 96) / 30) : 0;
  const size = (48 + kick * 16) * (1 - fall) * (1 - 0.75 * into) * Math.min(1, 0.3 + f / 30);   // the gem makes room for the words
  const ring = (k, i) => turn([Math.cos(i / 128 * 6.2832 + t * (k ? -2 : 2)) * 108 * (1 - fall), 0, Math.sin(i / 128 * 6.2832 + t * (k ? -2 : 2)) * 108 * (1 - fall)], (k ? -0.45 : 0.45) + Math.sin(t * 1.7 + k) * 0.25, 0, k ? -0.4 : 0.4);
  const both = [];
  for (let k = 0; k < 2; k++) for (let i = 0; i < 128; i++) both.push(eye(ring(k, i), 128, 92));
  for (const [x, y, z] of both) if (z > 0) dot(s, x, y, z > 60 ? 150 : 151);
  if (size > 2) s.note('solid rows', Math.round(draw(s, Math.floor(f / 384) % 2 ? CUBE : GEM, size, 128, 92, t * 2.2, t * 2.9, t, 120, 24)));
  for (const [x, y, z] of both) if (z <= 0) { dot(s, x, y, z < -60 ? 153 : 152); dot(s, x + 1, y, 152); }
  // 64 balls: round in a figure, then in the words
  const word = WORDS[bar4 === 3 ? 0 : bar4 === 7 ? 1 : 2];
  for (let i = 0; i < 64; i++) {
    const a = i / 64 * 6.2832 + t * 1.7;
    let x = Math.sin(a * 1 + t) * 118, y = Math.sin(a * 2 - t * 2.3) * 74;
    if (words) { x += (word[i][0] - x) * into; y += (word[i][1] + Math.sin(t * 7 + word[i][0] * 0.05) * 5 - y) * into; }
    x *= 1 - fall; y *= 1 - fall;
    s.sprite(120 + x, 84 + y, BALL);
  }
  s.border = 1; s.pal[1] = mix(base, bar, kick);
  if (f >= ctx.len - BEAT - 4) { s.clear(0); s.sprites = []; s.border = 0; }
}
