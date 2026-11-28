#!/usr/bin/env node
// Make a tape for a real TS2068: a one-line BASIC program as .tap and as .wav for the EAR socket.
//   node tools/make-tape.mjs [outDir]
"use strict";
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Standard ROM tape timings, in T-states of the 3.5 MHz clock they are defined against.
const REF_HZ = 3500000, PILOT = 2168, SYNC1 = 667, SYNC2 = 735, BIT0 = 855, BIT1 = 1710;
const PILOT_HEADER = 8063, PILOT_DATA = 3223, RATE = 44100, LOW = 38, HIGH = 218, SILENT = 128;
const TOKEN_PRINT = 0xF5;

export function testProgram(message = 'HARDWARE LAB TAPE OK', name = 'labtest') {
  const body = [TOKEN_PRINT, 0x22, ...Buffer.from(message), 0x22, 0x0D];
  const prog = [0, 10, body.length & 255, body.length >> 8, ...body];       // line 10
  const header = [0, ...Buffer.from(name.padEnd(10).slice(0, 10)),
    prog.length & 255, prog.length >> 8, 10, 0, prog.length & 255, prog.length >> 8]; // runs line 10
  return [block(0x00, header), block(0xFF, prog)];
}
function block(flag, data) {
  const b = [flag, ...data];
  return Uint8Array.from([...b, b.reduce((a, v) => a ^ v, 0)]);
}
export function toTap(blocks) {
  return Uint8Array.from(blocks.flatMap((b) => [b.length & 255, b.length >> 8, ...b]));
}
export function toWav(blocks) {
  const samples = [];
  let t = 0, level = 0;
  const silence = (seconds) => { for (let i = 0; i < seconds * RATE; i++) samples.push(SILENT); t = samples.length * REF_HZ / RATE; };
  const pulse = (len) => {
    t += len; level ^= 1;
    while (samples.length * REF_HZ / RATE < t) samples.push(level ? HIGH : LOW);
  };
  silence(1);
  for (const b of blocks) {
    for (let i = b[0] < 128 ? PILOT_HEADER : PILOT_DATA; i > 0; i--) pulse(PILOT);
    pulse(SYNC1); pulse(SYNC2);
    for (const byte of b) for (let m = 0x80; m; m >>= 1) { const n = byte & m ? BIT1 : BIT0; pulse(n); pulse(n); }
    pulse(PILOT);                                          // closes the last bit
    silence(1);
  }
  const wav = Buffer.alloc(44 + samples.length);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + samples.length, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(RATE, 24); wav.writeUInt32LE(RATE, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34);
  wav.write('data', 36); wav.writeUInt32LE(samples.length, 40); wav.set(samples, 44);
  return wav;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2] ?? fileURLToPath(new URL('../tapes/', import.meta.url));
  mkdirSync(dir, { recursive: true });
  const blocks = testProgram();
  writeFileSync(join(dir, 'labtest.tap'), toTap(blocks));
  const wav = toWav(blocks);
  writeFileSync(join(dir, 'labtest.wav'), wav);
  console.log(`${dir}labtest.wav: ${((wav.length - 44) / RATE).toFixed(1)} s`);
}
