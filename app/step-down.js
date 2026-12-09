"use strict";
// When the computer cannot hold the speed that was chosen (a Pi 400 at 8x), the page runs slower for this visit only.
// The choice itself is never changed and never saved: another computer, or the same one tomorrow, has its own answer.
//
// The decision is made from what one drawn frame costs (the machine's work plus the drawing, in milliseconds): the median over
// the last `seconds`, which one slow frame (a collection pause, a tab switch) does not move. It is "too slow" when that
// median is above LIMIT of one real frame, or when the frames made in those seconds were under SHORT of what a real 2068 makes
// (the sound card asked for more than the computer gave). Nothing is decided before the watch has had its seconds.

export const LIMIT = 1.0;             // of one frame's time: a frame dearer than the time it has cannot be kept up (a Pi 400 at 4x idle is about 0.7, a heavy program more)
export const SHORT = 0.97;            // of real time: fewer frames than this a second is a machine that is behind
export const WATCH_SECONDS = 10;
export const SLOWER = { 8: 4, 4: 2, 2: 1 };

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[sorted.length >> 1] : 0;
};

/**
 * @param {{ frameMs: number, seconds?: number, limit?: number, short?: number, now?: () => number }} options
 *   frameMs: one frame of a real 2068, in milliseconds.
 */
export function createStepDown({ frameMs, seconds = WATCH_SECONDS, limit = LIMIT, short = SHORT, now = () => performance.now() }) {
  let seen = [], since = now();            // seen: { ms, at } for each frame in the last `seconds`

  return {
    // `made` frames were made, together costing `ms` each (machine and drawing).
    note(ms, made = 1) {
      const at = now();
      for (let i = 0; i < made; i++) seen.push({ ms, at });
      const from = at - seconds * 1000;
      let drop = 0;
      while (drop < seen.length && seen[drop].at < from) drop++;
      if (drop) seen.splice(0, drop);
    },
    // Start looking again: the machine changed, or the page was not running (paused, in the lab, loading, hidden).
    reset() { seen = []; since = now(); },
    // The reason the speed is too much for this computer, or '' (not yet known, or fine).
    verdict() {
      if (now() - since < seconds * 1000) return '';
      const expected = seconds * 1000 / frameMs, cost = median(seen.map((s) => s.ms));
      if (seen.length >= 30 && cost > limit * frameMs) return `each frame takes ${cost.toFixed(1)} ms of ${frameMs.toFixed(1)}`;
      if (seen.length < expected * short) return `${Math.round(seen.length / expected * 100)}% of real time`;
      return '';
    },
    get median() { return median(seen.map((s) => s.ms)); },
  };
}

// The speed to run at: the one chosen, or the step down kept for this visit (cap), whichever is lower.
export const runningSpeed = (chosen, cap) => (cap ? Math.min(chosen, cap) : chosen);
