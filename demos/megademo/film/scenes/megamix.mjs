// 12 MEGAMIX: eight cuts, a bar each, back through the scenes in new colours at their wildest moments.
"use strict";
import { mix } from '../screen.mjs';
import { solids } from './solids.mjs';
import { road } from './road.mjs';
import { glass } from './glass.mjs';
import { tunnel } from './tunnel.mjs';
import { dots } from './dots.mjs';
import { twist } from './twist.mjs';
import { rotor } from './rotor.mjs';
import { thread } from './thread.mjs';

// [scene, its length in bars, the frame its cut starts from]
const CUTS = [[solids, 12, 9 * 96], [tunnel, 12, 9 * 96], [twist, 12, 7 * 96], [dots, 12, 4 * 96 + 60], [glass, 8, 4 * 96], [road, 12, 9 * 96], [rotor, 12, 7 * 96], [thread, 8, 6 * 96]];
const turnHue = (c, n) => { const r = c >> 16, g = (c >> 8) & 255, b = c & 255; return n === 1 ? (g << 16) | (b << 8) | r : (b << 16) | (r << 8) | g; };

export function megamix(s, f, ctx) {
  const i = Math.floor(f / 96), at = f % 96, [scene, bars, from] = CUTS[i], how = 1 + (i % 2);
  // the scene is played on as if its own bar were this one, so that it still moves to the beat
  const start = ctx.start + i * 96 - from;
  scene(s, from + at, ctx.as(start, bars * 96, from + at));
  for (let k = 0; k < 256; k++) if (k !== 15 && k !== 0) s.pal[k] = turnHue(s.pal[k], how);
  if (s.lines) s.lines = s.lines.map((l) => l.map((c) => turnHue(c, how)));
  if (at < 3) { s.clear(15); s.sprites = []; s.lines = null; s.border = 5; s.pal[5] = 0x404050; s.pal[15] = 0x404050; }
}
