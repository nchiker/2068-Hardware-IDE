// The beat for B3's scenes (ROAD, TWIST, POUR, WAVES), baked into their per-frame tables. Taken from the film's rough
// score; when the real score's cues exist, only this file changes.
"use strict";
import { score, SECTIONS, pulse } from '../../film/music.mjs';

let sc = null;
export function cues(name) {
  sc ??= score();
  const s = SECTIONS.find((x) => x.name === name);
  return {
    start: s.start, frames: s.frames, sc,
    kick: (f) => pulse(sc.kicks, s.start + f),
    snares: (f) => sc.snares.filter((x) => x >= s.start && x <= s.start + f).length,
  };
}
export const smooth = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
export const rgbOf = (c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
// LEAP_SKIP=n builds a scene that starts at its frame n: to bench and look at its later bars
export const skip = () => +(process.env.LEAP_SKIP ?? 0);
