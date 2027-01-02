// 7 TWIST: a four-sided column, one row a line by DMA, five colours on every line, sampled drums; balls wind round it.
"use strict";
import { BEAT } from '../music.mjs';
import { span, ball, mix, smooth, caption } from '../screen.mjs';

const BALL = [ball(3.5, 1, 4), ball(5, 5, 4), ball(6.5, 5, 4)];
const SETS = [[0xE87828, 0x20C8B8, 0xFFB060, 0x108878], [0xA8F020, 0x9040F0, 0xE0FF80, 0x5828B0]];

export function twist(s, f, ctx) {
  const t = f / 60, kick = ctx.kick(), snares = ctx.count(ctx.snares, ctx.start, ctx.start + f);
  const set = SETS[Math.floor(snares / 2) % 2], flip = snares % 2;
  s.pal.set([0, 0x401808, 0x905020, 0xD88830, 0xFFD080, 0x104840, 0x189080, 0x40E0C8, 0xC8FFF0], 0);
  s.pal[15] = 0xFFFFFF;
  const rubber = f >= 6 * 96 ? smooth((f - 6 * 96) / 48) : 0;
  const out = f - (ctx.len - BEAT), face = out > 0 ? smooth(out / (BEAT - 6)) : 0;
  s.lines = [];
  const edges = [];
  for (let y = 0; y < 192; y++) {
    const a = (t * 2.6 + Math.sin(t * 1.7) * 2 + y * 0.018 * Math.sin(t * 2.3) + Math.sin(y * 0.031 - t * 3) * 0.7) * (1 - face) + 0.785 * face;
    const turnStep = Math.round(a / (Math.PI / 2) * 32) * (Math.PI / 2) / 32;        // 32 drawn turns of a quarter
    const grow = f < 20 ? smooth(f / 20) : 1;
    const R = 50 * grow * (1 + kick * 0.1) + face * 41;      // never wider than the 128-dot row
    const sway = (Math.sin(t * 3.1 + y * 0.012) * 34 + Math.sin(t * 5 + y * 0.06) * 30 * rubber) * (1 - face);
    const xs = [0, 1, 2, 3].map((i) => 128 + sway + Math.max(-64, Math.min(64, Math.cos(turnStep + i * Math.PI / 2) * R)));
    const band = (Math.floor((y + f * 2) / 14) & 1) ^ flip;
    const cols = [0, 1, 2, 3].map((i) => mix(set[i], 0x000000, band * 0.42));
    const back = mix(mix(0x100404, 0x582008, Math.max(0, Math.sin(y * 0.045 + t * 4)) ** 2), 0x063830, Math.max(0, Math.sin(y * 0.027 - t * 2.4)) ** 2);
    s.lines.push([back, ...cols]);                                                    // 16 behind, 17-20 the faces
    span(s, y, 0, 256, 16);
    let l = 256, r = 0;
    s.note('column width', Math.round(Math.max(...xs) - Math.min(...xs)));
    for (let i = 0; i < 4; i++) {
      const x0 = xs[i], x1 = xs[(i + 1) % 4];
      if (x1 >= x0) continue;
      const w = x0 - x1;
      span(s, y, x1, x0, 17 + i);
      for (let k = 0; k < 4; k += 1) span(s, y, x1 + w * (k / 4 + 0.08), x1 + w * (k / 4 + 0.17), 17 + ((i + 2) & 3));    // the face's stripes
      span(s, y, x1, x1 + 1, 16);
      l = Math.min(l, x1); r = Math.max(r, x0);
    }
    edges.push([l, r, sway]);
  }
  for (let i = 0; i < 48; i++) {                                 // a ribbon of balls winding round, behind and in front
    const y = ((i * 4 + f * 0.9) % 192), q = y * 0.052 - t * 3.4 + (i % 2) * Math.PI;
    const [, , sway] = edges[Math.floor(y)], x = 128 + sway + Math.sin(q) * (76 + Math.sin(t * 1.3) * 14), z = Math.cos(q);
    const [l, r] = edges[Math.floor(y)];
    if (face || f < 20 || (z < 0 && x > l - 4 && x < r + 4)) continue;
    s.sprite(x - 8, y - 8, BALL[z < -0.3 ? 0 : z < 0.5 ? 1 : 2]);
  }
  s.border = 0; s.pal[0] = mix(0x180804, flip ? 0x20A090 : 0xC06018, kick);
  if (f < 192) { for (let y = 176; y < 192; y++) s.lines[y] = [0x000000]; caption(s, 'Sampled drums, a step every line', 176, 15, 16); }
}
