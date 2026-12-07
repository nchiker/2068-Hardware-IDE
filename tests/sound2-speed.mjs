// What the second AY costs this computer (a measurement; docs/STEP_I_PLAN.md).   node tests/sound2-speed.mjs
// The same machine, both with the "*" command hardware, listening at 44,100 Hz and sending each frame through the app's
// own pushSound: once without the second chip and once with it, every channel playing. Node, not a browser; not tried
// on a Pi 400.
"use strict";
import { readFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { createMachine } from '../core/machine.js';
import { fitNewParts } from '../core/config.js';
import { FRAME_HZ } from '../core/clock.js';
import { pushSound } from '../app/tsrun/sound.js';
import { homeRom, exRom, checker } from './lib.mjs';
import { RATE } from './sound-lib.mjs';

const { check, done } = checker();
const rom = new Uint8Array(readFileSync(new URL('../roms/commands.bin', import.meta.url)));
const FRAMES = 600, RUNS = 5;

function frameMs(second) {
  let added = null;
  const extra = [];
  const m = createMachine({ homeRom, exRom, extra, video: (scld, sound) => {
    const fitted = fitNewParts({ scld, sound: second ? sound : null, commandRom: rom });
    extra.push(...fitted.devices);
    added = fitted.added;
    return scld;
  } });
  for (let i = 0; i < 200; i++) m.runFrame();
  const write = (select, data, base) => {
    for (const [r, v] of [[0, 170], [1, 0], [2, 100], [3, 1], [4, 40], [5, 0], [6, 16], [7, 0], [8, 15], [9, 12], [10, 16], [11, 0], [12, 4], [13, 10]]) { m.bus.cpuBus.out(select, base + r); m.bus.cpuBus.out(data, v); }
  };
  write(0xF5, 0xF6, 0);
  if (second) write(0x27, 0x2F, 0x80);
  const sfx = { node: { port: { postMessage: (message) => sfx.pool.push(message.samples ?? undefined) } }, pool: [], frameSampleCount: Math.round(RATE / FRAME_HZ), queuedSamples: 0, sentSamples: 0 };
  m.sound.listen(RATE);
  m.video.videoOn = false;
  const start = performance.now();
  for (let i = 0; i < FRAMES; i++) { m.runFrame(); pushSound(sfx, m.sound.take()); }
  const ms = (performance.now() - start) / FRAMES;
  if ((added.sound2 !== null) !== second) throw new Error('the second chip was not fitted as asked');
  return ms;
}

const median = (values) => values.sort((a, b) => a - b)[values.length >> 1];
const one = [], two = [];
for (let i = 0; i < RUNS; i++) { one.push(frameMs(false)); two.push(frameMs(true)); }
const [a, b] = [median(one), median(two)];
console.log(`load average ${loadavg()[0].toFixed(1)}. One frame is ${(1000 / FRAME_HZ).toFixed(1)} ms of the 2068's time.`);
console.log(`one chip   ${a.toFixed(3)} ms a frame\ntwo chips  ${b.toFixed(3)} ms a frame\nthe second chip: ${(b - a).toFixed(3)} ms a frame (median of ${RUNS} runs of ${FRAMES} frames, video not painted)`);
check('both ran faster than real time', a < 1000 / FRAME_HZ && b < 1000 / FRAME_HZ);
done();
