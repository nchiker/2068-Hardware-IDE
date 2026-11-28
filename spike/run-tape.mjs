// Check tapes/labtest.wav against the stock ROM: type LOAD "" and feed the samples to the EAR bit.
//   node spike/run-tape.mjs
import { readFileSync } from 'node:fs';
import { createMachine } from './machine.js';
import { MASTER_HZ } from './bus.js';
import { writePng } from './png.mjs';

const TSRUN = new URL('../../Leap-IDE/tsrun/', import.meta.url);
const cpuLib = await import(new URL('z80.js', TSRUN));
const home = new Uint8Array(readFileSync(new URL('roms/ts2068-0.rom', TSRUN)));
const ex = new Uint8Array(readFileSync(new URL('roms/ts2068-1.rom', TSRUN)));
const wav = readFileSync(new URL('../tapes/labtest.wav', import.meta.url));
const samples = wav.subarray(44), rate = wav.readUInt32LE(24);
let failed = 0;

for (const [label, invert] of [['as made', false], ['inverted', true]]) {
  const m = createMachine(cpuLib, home, ex);
  const run = (n) => { for (let i = 0; i < n; i++) m.runFrame(); };
  const press = (...keys) => {
    for (const [r, b] of keys) m.keyboard.matrix[r] &= ~(1 << b);
    run(6);
    m.keyboard.matrix.fill(0x1F);
    run(6);
  };
  run(300);
  press([6, 3]);                       // J = LOAD
  press([7, 1], [5, 0]);               // symbol shift + P = "
  press([7, 1], [5, 0]);
  press([6, 0]);                       // ENTER
  run(30);
  const start = m.bus.now();
  m.keyboard.ear = (tick) => {
    const i = Math.floor((tick - start) * rate / MASTER_HZ);
    return i < samples.length && (samples[i] > 128) !== invert ? 1 : 0;
  };
  run(Math.ceil(samples.length / rate * 60.1145) + 120);
  const f = m.video.frame();
  writePng(new URL(`../out/tape-${invert ? 'inverted' : 'normal'}.png`, import.meta.url).pathname, f);
  const text = Buffer.from(m.memory.ram.subarray(0x6800, 0x10000)).includes('HARDWARE LAB TAPE OK');
  console.log(`${text ? 'PASS' : 'FAIL'}  ${label}: program text is in RAM after LOAD ""`);
  if (!text) failed++;
}
process.exit(failed ? 1 : 0);
