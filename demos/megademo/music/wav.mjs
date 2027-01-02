#!/usr/bin/env node
// The score as a sound file, for listening: the register writes played on the lab's own AY chips (core/tsrun/ay.js,
// both, mono) with TWIST's samples as the second AY's volumes would give them. Not the board.
//   node demos/megademo/music/wav.mjs [SCENE ...]      music/out/leap-music.wav (or only those scenes: leap-<scene>.wav)
"use strict";
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createAy, ayWriteReg, ayRunTo, ayTakeSample } from '../../../core/tsrun/ay.js';
import { LEVELS, volumeTables } from '../lib/ay.mjs';
import { FRAMES_A_BAR } from '../layout.mjs';
import { SECTIONS, part } from './score.mjs';
import { twistSamples, LINES_A_FRAME, SAMPLE_HZ } from './samples.mjs';

const RATE = 44100, T_HZ = 3528000, T_A_SAMPLE = T_HZ / RATE, T_A_FRAME = T_HZ / 60.11, TAU = T_HZ * 680000 * 20e-12;

// scenes: names in the show's order
export function wav(scenes = SECTIONS.map((s) => s.name)) {
  const writes = [], sampled = [];                               // a frame each
  for (const name of scenes) {
    const sec = SECTIONS.find((s) => s.name === name);
    const frames = part(sec.bars, { name });
    if (name === 'TWIST') sampled.push({ at: writes.length, bytes: twistSamples(sec.bars) });
    writes.push(...frames);
  }
  const chips = [createAy(16, TAU), createAy(16, TAU)], vols = volumeTables();
  const n = Math.floor(writes.length * T_A_FRAME / T_A_SAMPLE), out = new Float64Array(n), ch = [0, 1, 2].map(() => new Float32Array(1));
  for (let i = 0, f = 0; i < n; i++) {
    const t = (i + 1) * T_A_SAMPLE;
    while (f < writes.length && f * T_A_FRAME < t) {
      for (const c of chips) ayRunTo(c, Math.round(f * T_A_FRAME));
      for (const [r, v] of writes[f]) ayWriteReg(chips[r >> 7], r & 15, v);
      f++;
    }
    let v = 0;
    for (const c of chips) { ayRunTo(c, t); ayTakeSample(c, T_A_SAMPLE, ch[0], ch[1], ch[2], 0); v += ch[0][0] + ch[1][0] + ch[2][0]; }
    for (const s of sampled) {
      const at = Math.floor((i / RATE - s.at / 60.11) * SAMPLE_HZ);
      if (at >= 0 && at < s.bytes.length) { const b = s.bytes[at]; v += (LEVELS[vols[b]] + LEVELS[vols[256 + b]] + LEVELS[vols[512 + b]]) / 255; }
    }
    out[i] = v;
  }
  // the amplifier blocks the steady part; then to full scale
  let low = 0, peak = 0;
  for (let i = 0; i < n; i++) { low += (out[i] - low) * 0.003; out[i] -= low; peak = Math.max(peak, Math.abs(out[i])); }
  const data = Buffer.alloc(44 + n * 2), g = 30000 / peak;
  data.write('RIFF', 0); data.writeUInt32LE(36 + n * 2, 4); data.write('WAVEfmt ', 8); data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22);
  data.writeUInt32LE(RATE, 24); data.writeUInt32LE(RATE * 2, 28); data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34); data.write('data', 36); data.writeUInt32LE(n * 2, 40);
  let power = 0;
  for (let i = 0; i < n; i++) { data.writeInt16LE(Math.round(out[i] * g), 44 + 2 * i); power += (out[i] / peak) ** 2; }
  // loudness by scene, for the balance that cannot be heard here
  const rms = [];
  let at = 0;
  for (const name of scenes) {
    const len = SECTIONS.find((s) => s.name === name).bars * FRAMES_A_BAR;
    const a = Math.floor(at * T_A_FRAME / T_A_SAMPLE), z = Math.min(n, Math.floor((at + len) * T_A_FRAME / T_A_SAMPLE));
    let p = 0;
    for (let i = a; i < z; i++) p += (out[i] / peak) ** 2;
    rms.push([name, 10 * Math.log10(p / (z - a))]);
    at += len;
  }
  return { data, seconds: n / RATE, rms, mean: 10 * Math.log10(power / n) };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const only = process.argv.slice(2).map((s) => s.toUpperCase());
  const dir = fileURLToPath(new URL('out/', import.meta.url));
  mkdirSync(dir, { recursive: true });
  const { data, seconds, rms, mean } = wav(only.length ? only : undefined);
  const path = dir + (only.length ? 'leap-' + only.join('-').toLowerCase() : 'leap-music') + '.wav';
  writeFileSync(path, data);
  console.log(path + ' ' + seconds.toFixed(1) + ' s, ' + data.length + ' bytes; loudness ' + mean.toFixed(1) + ' dB of full scale');
  console.log(rms.map(([n, d]) => n + ' ' + d.toFixed(1)).join(', '));
}
