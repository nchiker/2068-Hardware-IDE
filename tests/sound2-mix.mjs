// The second AY's samples to the speaker (docs/STEP_I_PLAN.md, I2): the app's own pushSound and worklet, run in Node.
//   node tests/sound2-mix.mjs
"use strict";
import { checker } from './lib.mjs';
import { RATE } from './sound-lib.mjs';

// What the worklet needs of an audio thread.
globalThis.sampleRate = RATE;
globalThis.currentTime = 0;
let Processor = null;
globalThis.AudioWorkletProcessor = class { constructor() { this.port = { postMessage() {}, onmessage: null }; } };
globalThis.registerProcessor = (name, make) => { Processor = make; };
await import('../app/tsrun/sound.worklet.js');
const { pushSound, setSoundStereo } = await import('../app/tsrun/sound.js');

const { check, done } = checker();
const FRAME = 736;
// Square waves, 0..1, as the chips put them out.
const square = (half, phase = 0) => Float32Array.from({ length: FRAME }, (_, i) => (Math.floor((i + phase) / half) & 1));
const flat = () => new Float32Array(FRAME);

// Frames of one chunk through pushSound and the worklet: [left, right].
function play(chunk, { stereo = false, frames = 4 } = {}) {
  const node = new Processor();
  const port = { postMessage: (message) => node.port.onmessage({ data: message }) };
  const sfx = { node: { port }, pool: [], frameSampleCount: FRAME, queuedSamples: 0, sentSamples: 0 };
  setSoundStereo(sfx, stereo);
  const left = [], right = [];
  for (let i = 0; i < frames; i++) {
    pushSound(sfx, { n: FRAME, ...chunk });
    for (let at = 0; at < FRAME; at += 128) {
      const ol = new Float32Array(128), or = new Float32Array(128);
      node.process([], [[ol, or]]);
      left.push(...ol); right.push(...or);
    }
  }
  return [left, right];
}
const peak = (samples) => samples.reduce((most, v) => Math.max(most, Math.abs(v)), 0);
const same = (x, y) => x.length === y.length && x.every((v, i) => v === y[i]);

const one = { ula: flat(), a: square(34), b: square(21), c: square(55) };
const silentTwo = { ...one, a2: flat(), b2: flat(), c2: flat() };
for (const stereo of [false, true]) {
  const name = stereo ? 'stereo' : 'mono';
  const before = play(one, { stereo }), after = play(silentTwo, { stereo });
  check(`${name}: one chip alone sounds as before with the second fitted and silent`, same(before[0], after[0]) && same(before[1], after[1]));
  // The same tone on one chip or the other comes out the same: same places, same level.
  const first = play({ ula: flat(), a: square(34), b: flat(), c: flat() }, { stereo });
  const second = play({ ula: flat(), a: flat(), b: flat(), c: flat(), a2: square(34), b2: flat(), c2: flat() }, { stereo });
  check(`${name}: channel A of the second chip is placed and as loud as channel A of the first`, same(first[0], second[0]) && same(first[1], second[1]) && peak(first[0]) > 0.05);
}
for (const [ch, first, second] of [['B', 'b', 'b2'], ['C', 'c', 'c2']]) {
  const silent = { ula: flat(), a: flat(), b: flat(), c: flat() };
  const one = play({ ...silent, [first]: square(34) }, { stereo: true });
  const two = play({ ...silent, a2: flat(), b2: flat(), c2: flat(), [second]: square(34) }, { stereo: true });
  check(`stereo: channel ${ch} of the second chip is placed and as loud as channel ${ch} of the first`, same(one[0], two[0]) && same(one[1], two[1]) && peak(one[0]) > 0.05);
  if (ch === 'C') check('stereo: the second chip\'s C leans right', peak(two[1]) > 3 * peak(two[0]), `${peak(two[0]).toFixed(2)} ${peak(two[1]).toFixed(2)}`);
}
{
  const [left, right] = play({ ula: flat(), a: flat(), b: flat(), c: flat(), a2: square(34), b2: flat(), c2: flat() }, { stereo: true });
  check('stereo: the second chip\'s A leans left, as the first chip\'s does', peak(left) > 3 * peak(right), `${peak(left).toFixed(2)} ${peak(right).toFixed(2)}`);
}
{ // everything on at once, in step: the output stays in range
  const loud = () => square(40);
  const all = (level) => Object.fromEntries(['ula', 'a', 'b', 'c', 'a2', 'b2', 'c2'].map((n) => [n, loud().map((v) => v * level)]));
  const [left, right] = play(all(1), { stereo: true });
  // Before the limit everything is linear, so half the input, doubled, is what the limit was given.
  const raw = 2 * peak(play(all(0.5), { stereo: true })[0]);
  check('both chips and the speaker loud together would pass full scale, and are limited to it', raw > 1 && peak(left) === 1 && peak(right) <= 1, `before the limit ${raw.toFixed(3)}, after ${peak(left).toFixed(3)}`);
  const [quiet] = play({ ula: flat(), a: loud(), b: flat(), c: flat(), a2: loud(), b2: flat(), c2: flat() });
  const [single] = play({ ula: flat(), a: loud(), b: flat(), c: flat() });
  check('two channels at once are twice as loud as one (nothing turned down)', Math.abs(peak(quiet) - 2 * peak(single)) < 0.01, `${peak(quiet).toFixed(3)} ${peak(single).toFixed(3)}`);
}
done();
