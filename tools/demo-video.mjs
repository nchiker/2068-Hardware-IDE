#!/usr/bin/env node
// Records a demo from the lab (not the board) to an MP4 with its sound. Needs ffmpeg.
//   node tools/demo-video.mjs wow|leapshow [--out FILE.mp4] [--rom DIR]
// wow: AFTERGLOW, one round. leapshow: LeapShow under LeapNext, title to ending. DIR holds the LeapNext ROM files.
"use strict";
import { readFileSync, mkdirSync, createWriteStream, rmSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { PRESETS, machineFor } from '../core/config.js';
import { TICKS_PER_FRAME, MASTER_HZ } from '../core/clock.js';
import { MATRIX_KEY } from '../app/pc-keyboard.js';
import { keysFor, ENTER } from '../tests/rom-compare/keymap.mjs';
import { homeRom, exRom } from '../tests/lib.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(name) ? args[args.indexOf(name) + 1] : other);
const which = args[0];
if (which !== 'wow' && which !== 'leapshow') { console.error('usage: node tools/demo-video.mjs wow|leapshow [--out FILE.mp4] [--rom DIR]'); process.exit(1); }
const out = opt('--out', ROOT + 'out/videos/' + (which === 'wow' ? 'afterglow' : 'leapshow') + '.mp4');
mkdirSync(out.slice(0, out.lastIndexOf('/') + 1) || '.', { recursive: true });
const silent = out + '.video.mp4', pcm = out + '.pcm';

const WIDTH = 640, HEIGHT = 480, RATE = 48000, FPS = MASTER_HZ + '/' + TICKS_PER_FRAME;
// The lab's mix of the beeper and the AY channels (app/tsrun/sound.worklet.js), in mono.
const ULA_OHMS = 100000, AY_OHMS = +/ayInputOhms = (\d+)/.exec(readFileSync(ROOT + 'app/tsrun/sound.worklet.js', 'utf8'))[1];
const RATIO = ULA_OHMS / AY_OHMS, ULA_GAIN = 0.95 / (1.5 * RATIO + 1.25), AY_GAIN = ULA_GAIN * RATIO;

let m, recording = false, recorded = 0;
const video = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', WIDTH + 'x' + HEIGHT, '-r', FPS, '-i', '-',
  '-vf', 'scale=1280:960:flags=neighbor', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', silent], { stdio: ['pipe', 'inherit', 'inherit'] });
const audio = createWriteStream(pcm);
const picture = Buffer.alloc(WIDTH * HEIGHT * 4), pixels = new Uint32Array(picture.buffer, picture.byteOffset, WIDTH * HEIGHT);

async function frame() {
  m.video.videoOn = true;
  m.runFrame();
  const s = m.sound.take();
  if (!recording) return;
  const f = m.video.frame();
  for (let y = 0; y < HEIGHT; y++) {
    const from = Math.floor(y * f.height / HEIGHT) * f.width;
    for (let x = 0; x < WIDTH; x++) pixels[y * WIDTH + x] = f.rgba[from + Math.floor(x * f.width / WIDTH)];
  }
  const mix = new Float32Array(s.n);
  for (let i = 0; i < s.n; i++) {
    let ay = s.a[i] + s.b[i] + s.c[i];
    if (s.a2) ay += s.a2[i] + s.b2[i] + s.c2[i];
    mix[i] = s.ula[i] * ULA_GAIN + ay * 0.5 * AY_GAIN;
  }
  audio.write(Buffer.from(mix.buffer));
  recorded++;
  if (!video.stdin.write(Buffer.from(picture))) await once(video.stdin, 'drain');
}
const run = async (n) => { for (let i = 0; i < n; i++) await frame(); };
async function chord(names, held = 6) {
  for (const name of names) { const { row, bit } = MATRIX_KEY[name]; m.keyboard.matrix[row] &= ~(1 << bit); }
  await run(held); m.keyboard.matrix.fill(0x1F); await run(held);
}
const record = () => { m.sound.listen(RATE); recording = true; };

async function wow() {
  const HERE = ROOT + 'demos/wow/';
  const { sym } = await import('../demos/wow/lab.mjs');
  const rom = new Uint8Array(readFileSync(ROOT + 'roms/commands.bin'));
  m = machineFor({ ...PRESETS[0].slots, rom: 'stock-commands', speed: 8, video: 'scld2', memory: 'plus-1792k' }, { home: homeRom, ex: exRom }, { commandRom: rom });
  const byte = (name) => m.memory.ram[sym[name]];
  await run(200);
  m.added.storage.host.put('WOW.TAP', new Uint8Array(readFileSync(HERE + 'WOW.TAP')));
  for (const keys of keysFor('{LOAD} "c:wow"')) await chord(keys);
  await chord(ENTER);
  for (let i = 0; m.cpu.state.i !== 0x5E; i++) { if (i > 1200) throw new Error('AFTERGLOW did not start'); await run(1); }
  record();
  for (let i = 0; byte('rounds') < 1; i++) { if (i > 60 * 400) throw new Error('no end of the round after 400 s'); await run(1); }
}

async function leapshow() {
  const HERE = ROOT + 'demos/leapnext-show/', dir = opt('--rom', ROOT + 'roms') + '/', PART_AT = 31000;
  const rd = (n) => new Uint8Array(readFileSync(dir + n));
  m = machineFor({ rom: 'leapnext', speed: 8, contention: 'measured', memory: 'plus-1792k', video: 'scld2', sound: 'ay-8912', extras: 'none' },
    { home: rd('leapnext-0.rom'), ex: rd('leapnext-1.rom') }, { commandRom: rd('leapnext-banks.bin') });
  const type = async (text) => {
    for (const c of text) await chord(c === '"' ? ['SS', 'P'] : c === ' ' ? ['SPACE'] : c === '\n' ? ['ENTER'] : [c.toUpperCase()], 5);
    await run(20);
  };
  await run(300);
  for (const f of ['LEAPSHOW.BAS', 'EARTH.TAP', 'EARTH.PAL', 'TS2068.TAP']) m.added.storage.host.put(f, new Uint8Array(readFileSync(HERE + f)));
  await type('load "leapshow"\n'); await run(400);
  await chord(['ENTER'], 5); await run(30);
  await type('run\n');
  m.memory.ram[PART_AT] = 0;
  for (let i = 0; m.memory.ram[PART_AT] !== 1; i++) { if (i > 60 * 90) throw new Error('LeapShow did not start'); await run(1); }
  record();
  let ended = false;
  for (let i = 0; !(ended && m.memory.ram[PART_AT] !== 9); i++) {
    if (i > 60 * 600) throw new Error('no end after 600 s; in part ' + m.memory.ram[PART_AT]);
    if (m.memory.ram[PART_AT] === 9) ended = true;
    await run(1);
  }
}

await (which === 'wow' ? wow() : leapshow());
const done = Promise.all([once(video, 'close'), once(audio, 'close')]);
video.stdin.end(); audio.end();
const [[code]] = await done;
if (code) throw new Error('ffmpeg failed');
const mux = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', silent, '-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', pcm,
  '-af', 'highpass=f=20,loudnorm=I=-16:TP=-1.5', '-ar', String(RATE), '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', out], { stdio: 'inherit' });
if (mux.status) throw new Error('ffmpeg failed to add the sound');
rmSync(silent); rmSync(pcm);
console.log(out + ': ' + (recorded * TICKS_PER_FRAME / MASTER_HZ).toFixed(1) + ' s');
