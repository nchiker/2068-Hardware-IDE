#!/usr/bin/env node
// Records one round of 2068 Leap from the lab (not the board) to an MP4 with its sound. Needs ffmpeg.
//   node demos/megademo/video.mjs [--out FILE.mp4]
// The lab draws hardware lines and boxes faster than the board, and says nothing about budgets: bench.mjs does.
// TWIST's sampled drums are in the sound as the part writes them, one step a line.
"use strict";
import { mkdirSync, createWriteStream, rmSync, readFileSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { TICKS_PER_FRAME, MASTER_HZ } from '../../core/clock.js';
import { build } from './build.mjs';
import { boot } from './lab.mjs';
import { labRgb } from './lib/png.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const args = process.argv.slice(2), opt = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const out = opt('--out', ROOT + 'out/videos/2068-leap.mp4');
mkdirSync(out.slice(0, out.lastIndexOf('/') + 1) || '.', { recursive: true });
const silent = out + '.video.mp4', pcm = out + '.pcm';
const WIDTH = 640, HEIGHT = 480, RATE = 48000, FPS = MASTER_HZ + '/' + TICKS_PER_FRAME;
// the lab's mix (app/tsrun/sound.worklet.js), in mono, as tools/demo-video.mjs does it
const ULA_OHMS = 100000, AY_OHMS = +/ayInputOhms = (\d+)/.exec(readFileSync(ROOT + 'app/tsrun/sound.worklet.js', 'utf8'))[1];
const RATIO = ULA_OHMS / AY_OHMS, ULA_GAIN = 0.95 / (1.5 * RATIO + 1.25), AY_GAIN = ULA_GAIN * RATIO;

const made = build('leap', { log: console.log });
const t = boot(made);
t.type('{LOAD} "c:' + made.show.tap.toLowerCase() + '"');
while (!t.inShow()) t.run(1);
const video = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', WIDTH + 'x' + HEIGHT, '-r', FPS, '-i', '-',
  '-vf', 'scale=1280:960:flags=neighbor', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', silent], { stdio: ['pipe', 'inherit', 'inherit'] });
const audio = createWriteStream(pcm);
t.m.sound.listen(RATE);
let last = 0, frames = 0;
while (t.inShow()) {
  t.run(1, true);
  const now = t.now();
  if (now < last || frames > made.end + 600) break;                     // round again: done
  last = now;
  const s = t.m.sound.take(), mix = new Float32Array(s.n);
  for (let i = 0; i < s.n; i++) {
    let ay = s.a[i] + s.b[i] + s.c[i];
    if (s.a2) ay += s.a2[i] + s.b2[i] + s.c2[i];
    mix[i] = s.ula[i] * ULA_GAIN + ay * 0.5 * AY_GAIN;
  }
  audio.write(Buffer.from(mix.buffer));
  frames++;
  if (!video.stdin.write(Buffer.from(labRgb(t.m)))) await once(video.stdin, 'drain');
}
video.stdin.end(); audio.end();
await Promise.all([once(video, 'close'), once(audio, 'finish')]);
const joined = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', silent, '-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', pcm,
  '-c:v', 'copy', '-af', 'highpass=f=20,volume=1.25', '-c:a', 'aac', '-b:a', '192k', '-shortest', out], { stdio: 'inherit' });
rmSync(silent, { force: true }); rmSync(pcm, { force: true });
if (joined.status) process.exit(1);
console.log(out + ': ' + frames + ' frames');
