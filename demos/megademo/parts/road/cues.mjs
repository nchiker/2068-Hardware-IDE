// The beat for B3's scenes (ROAD, TWIST, POUR, WAVES), from the score (music/score.mjs), baked into their per-frame
// tables.
"use strict";
import { events, beats, window, MIX } from '../../music/score.mjs';

// how hard the last beat of a list still rings at frame f: 1 on the beat, falling to 0
const pulse = (list, f, decay = 8) => { let at = null; for (const x of list) { if (x > f) break; at = x; } return at === null ? 0 : Math.exp(-(f - at) / decay); };
const of = (b) => {
  return {
    kick: (f) => pulse(b.kicks, f),
    snares: (f) => b.snares.filter((x) => x <= f).length,
  };
};
export const cues = (name) => of(beats(events(name)));
// the beats of the scene's one bar of MEGAMIX
export const mixCues = (name) => of(beats(window(events('MEGAMIX'), MIX.indexOf(name), 1)));
export const smooth = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
export const rgbOf = (c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
// LEAP_SKIP=n builds a scene that starts at its frame n: to bench and look at its later bars
export const skip = () => +(process.env.LEAP_SKIP ?? 0);
