// Check the paging probe in the spike machine: load the real .wav through the EAR bit with the stock ROM,
// then read the result screen back as text, in four situations.
//   node probes/build.mjs && node probes/test-paging.mjs
import { readFileSync } from 'node:fs';
import { createMachine } from '../spike/machine.js';
import { MASTER_HZ } from '../spike/bus.js';
import { sampleContention } from '../spike/bench-core.js';
import { writePng } from '../spike/png.mjs';

const TSRUN = new URL('../../Leap-IDE/tsrun/', import.meta.url);
const cpuLib = await import(new URL('z80.js', TSRUN));
const home = new Uint8Array(readFileSync(new URL('roms/ts2068-0.rom', TSRUN)));
const ex = new Uint8Array(readFileSync(new URL('roms/ts2068-1.rom', TSRUN)));
const wav = readFileSync(new URL('../tapes/paging.wav', import.meta.url));
const samples = wav.subarray(44), rate = wav.readUInt32LE(24);

function run(setup, contention) {
  const m = createMachine(cpuLib, home, ex, { contention });
  setup(m);
  m.bus.remap();
  const frames = (n) => { for (let i = 0; i < n; i++) m.runFrame(); };
  const press = (...keys) => {
    for (const [r, b] of keys) m.keyboard.matrix[r] &= ~(1 << b);
    frames(6); m.keyboard.matrix.fill(0x1F); frames(6);
  };
  frames(300);
  press([6, 3]); press([7, 1], [5, 0]); press([7, 1], [5, 0]); press([6, 0]);        // LOAD "" ENTER
  frames(30);
  const start = m.bus.now();
  m.keyboard.ear = (t) => { const i = Math.floor((t - start) * rate / MASTER_HZ); return i < samples.length && samples[i] > 128 ? 1 : 0; };
  frames(Math.ceil(samples.length / rate * 60.1145) + 600);
  return m;
}

// Read the screen as text by matching each cell against the ROM's font.
function screenText(m) {
  const ram = m.memory.ram, font = ((ram[0x5C36] | (ram[0x5C37] << 8)) + 256) & 0xFFFF;
  const glyphs = new Map();
  for (let c = 32; c < 128; c++) glyphs.set(home.subarray(font + (c - 32) * 8, font + (c - 31) * 8).join(), String.fromCharCode(c));
  return Array.from({ length: 24 }, (_, row) => Array.from({ length: 32 }, (_, col) => {
    const at = 0x4000 + ((row & 0x18) << 8) + ((row & 7) << 5) + col;
    return glyphs.get(Array.from({ length: 8 }, (_, y) => ram[at + y * 256]).join()) ?? '?';
  }).join('').trimEnd());
}

const everywhere = {                       // delay by address, whatever is paged into $4000-$7FFF
  name: 'by-address', mapMemory(map) { map.contended[2] = map.contended[3] = 1; },
};
const hex = (b) => [...b].map((v) => v.toString(16).toUpperCase().padStart(2, '0')).join('');
const cases = [
  ['no delays at all', () => {}, null, 'SWITCHED', 'TIMING CANNOT TELL'],
  ['delay by address', (m) => m.bus.devices.push(everywhere), sampleContention, 'SWITCHED', 'TIMES LIKE 4000 (SLOW)'],
  ['delay HOME RAM only', () => {}, sampleContention, 'SWITCHED', 'TIMES LIKE 8000 (FAST)'],
  // The stock ROM needs paging to load the tape, so break it only for code running in the probe.
  ['broken: probe\'s port $F4 writes ignored', (m) => {
    const real = m.memory.portWrite;
    m.memory.portWrite = (port, v, t) => { if (m.cpu.pc < 0x8000 || m.cpu.pc >= 0x9200) real(port, v, t); };
  }, sampleContention, 'SWITCH NOT SHOWN', null],
];

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); if (!ok) failed++; };
for (const [i, [name, setup, contention, switched, speed]] of cases.entries()) {
  const m = run(setup, contention), text = screenText(m);
  writePng(new URL(`../out/paging-${i}.png`, import.meta.url).pathname, m.video.frame());
  console.log(`\n== ${name}\n${text.map((l) => '  | ' + l).join('\n')}`);
  for (const [row, label] of [[18, 'EXROM'], [20, 'DOCK ']]) {
    check(`${label} verdict: ${switched}`, text[row] === label + ' ' + switched, `"${text[row]}"`);
    if (speed) check(`${label} timing: ${speed}`, text[row + 1].trim() === speed, `"${text[row + 1].trim()}"`);
  }
  check('returned to BASIC', text.some((l) => l.includes('STOP statement')));
  if (contention === null) {
    check('EXROM bytes on screen are the ROM file\'s', text[4].includes(hex(ex.subarray(0, 8))) && text[6].includes(hex(ex.subarray(0, 8))));
    check('control: HOME write is detected', /^HOME .*YES \(CONTROL\)$/.test(text[9]));
    check('writes while paged did not reach HOME', / NO$/.test(text[10]) && / NO$/.test(text[11]));
  }
}
console.log(`\n${failed ? failed + ' check(s) FAILED' : 'All checks passed'}`);
process.exit(failed ? 1 : 0);
