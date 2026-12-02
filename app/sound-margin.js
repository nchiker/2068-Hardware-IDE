"use strict";
// How much sound the lab keeps queued ahead of the speakers, and how that follows the sound device.
//
// Some devices (the Pi 400's HDMI output measured 2026-12-02) take sound in bursts: Chromium asked for 2,048 samples
// (42.7 ms) at a time while the lab kept 2 frames (1,596 samples). One burst could drain the whole margin, so the queue
// ran dry (silence) and then overfilled (audio thrown away): a pop or thump every few frames. The margin has to
// cover a burst. Measured on the Pi 400: 5 frames lost nothing; 3 frames filled silence; the stock 2 lost 58 ms of
// audio every second. Not tried on any other device.
//
// The sound code (app/tsrun/sound.js, from TSRun) sets the marks itself and is not changed; this only sends it new
// ones, as its own "queue-samples" message allows.

export const MIN_LOW_FRAMES = 2;      // the stock margin, kept where the device's bursts are no bigger than one frame
export const MAX_LOW_FRAMES = 8;      // at most 8 frames (about 133 ms) of delay, however large the device's bursts
export const SPARE_FRAMES = 2;        // spare frames on top of one burst

/**
 * The marks, in frames of sound: the queue asks for more below `low`, and throws the oldest away above `cap`.
 * @param {number} burstSamples   samples the device takes at once (the context's base latency, in samples)
 * @param {number} frameSamples   samples in one emulated frame
 * @param {number} catchUpFrames  most frames the lab runs in one go (a refill can add this many above `low`)
 * @returns {{ low: number, cap: number }}
 */
export function queueMarks(burstSamples, frameSamples, catchUpFrames) {
  let low = MIN_LOW_FRAMES;
  if (Number.isFinite(burstSamples) && burstSamples > frameSamples && frameSamples > 0) {
    low = Math.min(Math.ceil(burstSamples / frameSamples) + SPARE_FRAMES, MAX_LOW_FRAMES);
  }
  return { low, cap: low + catchUpFrames };
}

/**
 * Give a started sound output the margin its device needs.
 * @param {{ context: { baseLatency?: number, sampleRate: number }, frameSampleCount: number, lowSamples: number,
 *           node: { port: { postMessage(m: object): void } } }} sfx
 * @param {number} catchUpFrames
 * @returns {{ low: number, cap: number }} the marks, in frames
 */
export function applyQueueMarks(sfx, catchUpFrames) {
  const burst = (sfx.context.baseLatency ?? 0) * sfx.context.sampleRate;
  const marks = queueMarks(burst, sfx.frameSampleCount, catchUpFrames);
  sfx.lowSamples = marks.low * sfx.frameSampleCount;
  sfx.node.port.postMessage({ type: 'queue-samples', low: sfx.lowSamples, cap: marks.cap * sfx.frameSampleCount });
  return marks;
}
