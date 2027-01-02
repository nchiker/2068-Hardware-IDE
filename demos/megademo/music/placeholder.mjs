// A click track with a bass note a bar, so that the parts change on the bar and the player is exercised. Step B1
// writes the real score; it has to give the same shape: for each part, an array of frames of [register, value] pairs,
// its first frame setting every register it relies on.
"use strict";
import { FRAMES_A_BAR } from '../layout.mjs';

const BEAT = FRAMES_A_BAR / 4;
const ROOTS = [146.83, 110.00, 116.54, 98.00];                          // D A Bb G
const period = (hz) => Math.round(1773400 / (16 * hz));                // the first AY's clock, as the 2068's

export function part(bars) {
  const frames = [];
  for (let f = 0; f < bars * FRAMES_A_BAR; f++) {
    const regs = [], at = f % FRAMES_A_BAR, beat = Math.floor(at / BEAT), tick = at % BEAT;
    const note = (chan, hz) => { const p = period(hz); regs.push([2 * chan, p & 255], [2 * chan + 1, p >> 8]); };
    if (f === 0) for (let r = 0; r <= 10; r++) regs.push([r, r === 7 ? 0x38 : 0]);      // three tones, no noise
    if (tick === 0) {                                                                   // the click, higher on the bar
      note(2, beat === 0 ? 1174.66 : 587.33); regs.push([10, 11]);
    }
    if (tick === 3) regs.push([10, 0]);
    if (at === 0) { note(0, ROOTS[Math.floor(f / FRAMES_A_BAR) % 4]); regs.push([8, 10]); }
    if (at === BEAT * 3) regs.push([8, 7]);
    if (tick === 0 && beat % 2 === 1) { note(1, ROOTS[Math.floor(f / FRAMES_A_BAR) % 4] * 3); regs.push([9, 8]); }
    if (tick === 12 && beat % 2 === 1) regs.push([9, 0]);
    frames.push(regs);
  }
  return frames;
}
