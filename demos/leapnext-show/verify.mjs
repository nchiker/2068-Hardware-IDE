#!/usr/bin/env node
// Runs LEAPSHOW.BAS in the lab's machine with the keys the owner types: load "leapshow" ENTER, ENTER, run ENTER.
//   node demos/leapnext-show/verify.mjs [--rom DIR] [--speed 8] [--shots DIR] [--skip] [--break]
// DIR holds leapnext-0.rom, leapnext-1.rom, leapnext-banks.bin (default out/board-session/leapnext-font).
// Prints each part's length and how often the picture changed. --skip: press a key in each part. --break: BREAK in each.
"use strict";
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { machineFor } from '../../core/config.js';
import { MATRIX_KEY } from '../../app/pc-keyboard.js';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const args = process.argv.slice(2);
const opt = (name, other) => (args.includes(name) ? args[args.indexOf(name) + 1] : other);
const romDir = opt('--rom', HERE + '../../out/board-session/leapnext-font') + '/';
const speed = +opt('--speed', 8);
const shots = opt('--shots', HERE + 'shots');
const PART_AT = 31000;                  // the program POKEs its part number here
const PARTS = ['', 'title', 'strings', 'tunnel', 'sprites', 'solid', 'land', 'windows', 'photo', 'ending', 'machine'];
const SHOTS_AT = [[], [2, 6, 20], [1, 5, 14], [2, 9], [3, 9, 18, 22], [2, 9], [2, 6, 15], [3, 9, 20], [1, 3, 9], [2, 8], [3, 9]];   // seconds into a part
mkdirSync(shots, { recursive: true });

const rd = (n) => new Uint8Array(readFileSync(romDir + n));
export const m = machineFor({ rom: 'leapnext', speed, contention: 'measured', memory: 'plus-1792k', video: 'scld2', sound: 'ay-8912', extras: 'none' },
  { home: rd('leapnext-0.rom'), ex: rd('leapnext-1.rom') }, { commandRom: rd('leapnext-banks.bin') });
let frame = 0;
const run = (n) => { for (let i = 0; i < n; i++) { m.runFrame(); frame++; } };
const chord = (names) => {
  for (const name of names) { const { row, bit } = MATRIX_KEY[name]; m.keyboard.matrix[row] &= ~(1 << bit); }
  run(5); m.keyboard.matrix.fill(0x1F); run(5);
};
const type = (text) => {
  for (const c of text) chord(c === '"' ? ['SS', 'P'] : c === ' ' ? ['SPACE'] : c === '\n' ? ['ENTER'] : [c.toUpperCase()]);
  run(20);
};

export function png(name) {
  const f = m.video.frame(), twice = f.height <= 240 ? 2 : 1, height = f.height * twice, raw = Buffer.alloc((f.width * 3 + 1) * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < f.width; x++) {
    const v = f.rgba[Math.floor(y / twice) * f.width + x], at = y * (f.width * 3 + 1) + 1 + x * 3;
    raw[at] = v & 255; raw[at + 1] = (v >> 8) & 255; raw[at + 2] = (v >> 16) & 255;
  }
  const chunk = (type_, data) => {
    const body = Buffer.concat([Buffer.from(type_), data]), out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(f.width, 0); head.writeUInt32BE(height, 4); head.set([8, 2, 0, 0, 0], 8);
  writeFileSync(shots + '/' + name + '.png', Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}
const sum = () => { const p = m.video.frame().rgba; let h = 0; for (let i = 0; i < p.length; i += 1) h = (Math.imul(h, 31) + p[i]) | 0; return h; };

run(300);
m.sound.listen(22050);                  // so that the sound chips' output can be looked at
for (const f of ['LEAPSHOW.BAS', 'EARTH.TAP', 'EARTH.PAL', 'TS2068.TAP']) if (!(args.includes('--no-photo') && f !== 'LEAPSHOW.BAS')) m.added.storage.host.put(f, new Uint8Array(readFileSync(HERE + f)));
type('load "leapshow"\n'); run(400); png('00-loaded');
chord(['ENTER']); run(30);              // the key that clears LOADED
type('run\n');
const started = frame;
m.memory.ram[PART_AT] = 0;
run(60); png('00-getting-ready');

let part = 0, partStart = frame, changes = 0, last = 0, taken = 0, seen = 0, loops = 0;
let perSecond = [];
const heard = { a2: 0, b2: 0, c2: 0 };  // frames in which each voice of the second AY made a signal
const listen = () => {
  const s = m.sound.take();
  for (const k of Object.keys(heard)) { const p = s[k]; for (let i = 1; i < s.n; i++) if (p[i] !== p[0]) { heard[k]++; break; } }
};
const rates = (a) => Array.from(a, (n) => Math.round((n || 0) / 3)).join(' ');
const skipping = args.includes('--skip'), breaking = args.includes('--break');
while (seen < 12 && frame - started < 60 * 600) {
  run(1);
  const now = m.memory.ram[PART_AT];
  if (now !== part) {
    if (part) {
      const secs = (frame - partStart) / 60;
      console.log(part + ' ' + PARTS[part] + ': ' + secs.toFixed(1) + ' s' + (skipping ? '' : ', picture changed ' + (changes / secs).toFixed(1) + ' times a second, by 3 s ' + rates(perSecond) + ', frames with each voice ' + Object.values(heard).join('/')));
    } else console.log('run to first part: ' + ((frame - started) / 60).toFixed(1) + ' s');
    if (part === 9) loops++;
    for (const k in heard) heard[k] = 0;
    part = now; partStart = frame; perSecond = []; changes = 0; taken = 0; seen++;
  }
  if (!part) { if (frame - started > 60 * 90) break; continue; }
  listen();
  const h = sum(); if (h !== last) { changes++; last = h; const s = Math.floor((frame - partStart) / 180); perSecond[s] = (perSecond[s] || 0) + 1; }
  const t = (frame - partStart) / 60;
  if (!skipping && !breaking && SHOTS_AT[part][taken] !== undefined && t >= SHOTS_AT[part][taken] && !loops) { png(part + '-' + PARTS[part] + '-' + String(SHOTS_AT[part][taken]).padStart(2, '0')); taken++; }
  if (skipping && t >= 5) { chord(['M']); run(30); }
  if (breaking && part === +opt('--break', 1) && t >= +opt('--at', 4)) { chord(['CS', 'SPACE']); run(180); png('break-' + PARTS[part]);
    chord(['ENTER']); run(60); png('break-' + PARTS[part] + '-editor');
    m.memory.ram[PART_AT] = 0; type('run\n'); let n = 0; while (m.memory.ram[PART_AT] !== 1 && n < 1500) { run(1); n++; }
    run(300); png('break-' + PARTS[part] + '-rerun'); console.log('BREAK in ' + PARTS[part] + ', run again: ' + (m.memory.ram[PART_AT] === 1 ? 'title after ' + (n / 60).toFixed(1) + ' s' : 'FAILED')); break; }
  if (t > 90) { png('stuck-' + PARTS[part]); console.log('stuck in part ' + part); break; }
  if (loops && t > 3) break;
}
png('zz-end');
if (!breaking) console.log('loops back to the title: ' + loops + ', speed ' + speed + 'x');
