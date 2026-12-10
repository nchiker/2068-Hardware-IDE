"use strict";
// When the computer cannot hold the speed that was chosen (a Pi 400 at 8x), the page runs slower for this visit only.
// The choice itself is never changed and never saved: another computer, or the same one tomorrow, has its own answer.
//
// The decision is made from what one drawn frame costs (the machine's work plus the drawing, in milliseconds): the median over
// the last `seconds`, which one slow frame (a collection pause, a tab switch) does not move. It is "too slow" when that
// median is above LIMIT of one real frame, or when the frames made in those seconds were under SHORT of what a real 2068 makes
// (the sound card asked for more than the computer gave), or when the sound ran dry for more than DROPOUT_MS in those seconds
// (music missing, even if the frame count looks nearly right). Nothing is decided before the watch has had its seconds.
//
// A program can hold the processor below the speed chosen for a while (the Showcase demo sets the speed itself and loads from tape).
// That time is not looked at, but it does not start the watch again: hold() sets it aside, so the watch counts only time the machine
// ran at the speed chosen, however often the program holds it back (reset() is for a real change: a new machine, a pause, the lab).

export const LIMIT = 1.0;             // of one frame's time: a frame dearer than the time it has cannot be kept up (a Pi 400 at 4x idle is about 0.7, a heavy program more)
export const SHORT = 0.97;            // of real time: fewer frames than this a second is a machine that is behind
export const DROPOUT_MS = 100;        // of silence the sound card had to fill in one watch: music is missing
export const WATCH_SECONDS = 10;
export const START_SETTLE_SECONDS = 45;   // after a machine starts (a demo, a new page): the browser is still compiling the core and a heavy demo's painting is going on; a Pi 400 held 4x in the Christmas demo once warm, but stepped down to 2x in its first half minute
export const SETTLE_SECONDS = 20;     // before the first look, and after each step down: a page just started (or a machine just changed) is slow for a while (loading, the browser compiling the core), and that is not its speed
export const SLOWER = { 8: 4, 4: 2, 2: 1 };

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[sorted.length >> 1] : 0;
};

/**
 * @param {{ frameMs: number, seconds?: number, limit?: number, short?: number, now?: () => number }} options
 *   frameMs: one frame of a real 2068, in milliseconds.
 */
export function createStepDown({ frameMs, seconds = WATCH_SECONDS, settle = SETTLE_SECONDS, limit = LIMIT, short = SHORT, now = () => performance.now() }) {
  let seen = [], since = now() + settle * 1000;            // seen: { ms, at } for each frame in the last `seconds`
  let heard = [], heldAt = null;           // heard: { gap, at }, the sound's total silence so far; heldAt: when a hold began
  const shift = (by) => { since += by; for (const f of seen) f.at += by; for (const h of heard) h.at += by; };
  const cut = (list, from) => { let drop = 0; while (drop < list.length && list[drop].at < from) drop++; if (drop) list.splice(0, drop); };

  return {
    // `made` frames were made, together costing `ms` each (machine and drawing).
    note(ms, made = 1) {
      if (heldAt !== null) { shift(now() - heldAt); heldAt = null; }
      const at = now();
      for (let i = 0; i < made; i++) seen.push({ ms, at });
      cut(seen, at - seconds * 1000);
    },
    // The sound's total silence so far, in ms (a number that only grows), once for each refresh that is being watched.
    heard(totalGapMs) {
      const at = now();
      heard.push({ gap: totalGapMs, at });
      cut(heard, at - seconds * 1000 - 1000);
    },
    // The program holds the speed down (or a tape plays): set the time aside; the watch goes on when frames are noted again.
    hold() { if (heldAt === null) heldAt = now(); },
    // Start looking again: the machine changed, or the page was not running (paused, in the lab, loading, hidden).
    // `settling`: also wait first: true = the settle time (after a step down), or a number of seconds (a machine just started).
    reset(settling = false) { seen = []; heard = []; heldAt = null; since = now() + (settling === true ? settle : settling || 0) * 1000; },
    // The reason the speed is too much for this computer, or '' (not yet known, or fine).
    verdict() {
      if (heldAt !== null || now() - since < seconds * 1000) return '';
      const expected = seconds * 1000 / frameMs, cost = median(seen.map((s) => s.ms));
      if (seen.length >= 30 && cost > limit * frameMs) return `each frame takes ${cost.toFixed(1)} ms of ${frameMs.toFixed(1)}`;
      if (seen.length < expected * short) return `${Math.round(seen.length / expected * 100)}% of real time`;
      if (heard.length > 1) {
        const lost = heard[heard.length - 1].gap - heard[0].gap;
        if (lost > DROPOUT_MS) return `the sound lost ${Math.round(lost)} ms in ${seconds} s`;
      }
      return '';
    },
    get median() { return median(seen.map((s) => s.ms)); },
  };
}

// The speed to run at: the one chosen, or the step down kept for this visit (cap), whichever is lower.
export const runningSpeed = (chosen, cap) => (cap ? Math.min(chosen, cap) : chosen);
