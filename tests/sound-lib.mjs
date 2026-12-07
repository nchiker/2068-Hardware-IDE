// Shared by the second AY's tests: listen to a machine and measure what its channels did.
"use strict";

export const RATE = 44100;
const CHANNELS = ['ula', 'a', 'b', 'c', 'a2', 'b2', 'c2'];

// Run `frames` frames and return every channel's samples (a plain array each).
export function hear(m, frames, each = null) {
  m.sound.listen(RATE);
  const heard = Object.fromEntries(CHANNELS.map((n) => [n, []]));
  for (let i = 0; i < frames; i++) {
    m.runFrame();
    const chunk = m.sound.take();
    for (const n of CHANNELS) for (let j = 0; chunk[n] && j < chunk.n; j++) heard[n].push(chunk[n][j]);
    each?.(i);
  }
  return heard;
}
export const loud = (samples) => samples.some((v) => v > 0.01);
// Silent: the level does not move. (A channel with its tone and noise off holds its volume as a level, which is not heard.)
export const still = (samples) => { let low = 1e9, high = -1e9; for (const v of samples) { if (v < low) low = v; if (v > high) high = v; } return high - low < 0.01; };
// Rising crossings of half the highest level, over the stretch between the first and the last: the tone's Hz.
export function pitch(samples, rate = RATE) {
  let high = 0;
  for (const v of samples) if (v > high) high = v;
  const rises = [];
  for (let i = 1; i < samples.length; i++) if (samples[i - 1] <= high / 2 && samples[i] > high / 2) rises.push(i);
  return rises.length > 1 ? (rises.length - 1) * rate / (rises.at(-1) - rises[0]) : 0;
}
