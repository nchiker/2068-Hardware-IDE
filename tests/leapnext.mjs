// LeapNext as a dev ROM choice (LeapNext PLAN 8, part H1): the choice exists, its needs rule, the three bundled files match
// roms/README.md, no video ROM comes with it, and it boots to its editor on the lab's machine.   node tests/leapnext.mjs
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { SLOTS, ROM_LABELS, leapNextNeeds, machineFor, configFromText, configToText, makeConfig } from '../core/config.js';
import { MATRIX_KEY } from '../app/pc-keyboard.js';
import { leapText, checker } from './lib.mjs';

const { check, done } = checker();
const rd = (n) => new Uint8Array(readFileSync(new URL(`../roms/${n}`, import.meta.url)));
const FILES = ['leapnext-0.rom', 'leapnext-1.rom', 'leapnext-banks.bin'];
const base = { rom: 'leapnext', speed: 1, contention: 'measured', memory: 'stock-48k', video: 'scld', sound: 'ay-8912', extras: 'none' };

// ---- the choice ----------------------------------------------------------------------------------------------
check('LeapNext is a ROM choice, with a label', SLOTS.rom.includes('leapnext') && ROM_LABELS.leapnext === 'LeapNext (new Leap V2)');
check('a machine file with the LeapNext ROM is accepted', !configFromText(configToText(makeConfig('x', { ...base, memory: 'plus-512k', video: 'scld2' }))).error);

// ---- the needs rule: the SCLD 2 and at least 512K added ------------------------------------------------------------
const need = (s) => leapNextNeeds({ ...base, ...s });
check('48K becomes 512K, and the stock SCLD becomes the SCLD 2', need({}).slots.memory === 'plus-512k' && need({}).slots.video === 'scld2' && need({}).added.length === 2);
check('128K becomes 512K', need({ memory: 'plus-128k', video: 'scld2' }).slots.memory === 'plus-512k');
check('512K and 1,792K stay as they are, the SCLD 2 stays, and nothing is said', ['plus-512k', 'plus-1792k'].every((memory) => {
  const r = need({ memory, video: 'scld2' }); return r.slots.memory === memory && r.slots.video === 'scld2' && r.added.length === 0; }));
check('only memory and video change', JSON.stringify({ ...need({}).slots, memory: 0, video: 0 }) === JSON.stringify({ ...base, memory: 0, video: 0 }));
check('another ROM is left alone', ['stock', 'stock-commands', 'leap-v2'].every((rom) => { const s = { ...base, rom }; return leapNextNeeds(s).slots === s && leapNextNeeds(s).added.length === 0; }));

// ---- the files and what the README says of them ------------------------------------------------------------------------
const readme = readFileSync(new URL('../roms/README.md', import.meta.url), 'utf8');
for (const name of FILES) {
  const sha = createHash('sha256').update(rd(name)).digest('hex');
  check(`roms/README.md gives the SHA-256 of ${name}`, readme.includes(sha), sha);
}
check('the banks file is whole 8K banks (1 to 255)', rd(FILES[2]).length % 8192 === 0 && rd(FILES[2]).length > 0);
check('HOME is 16K and EXROM 8K', rd(FILES[0]).length === 16384 && rd(FILES[1]).length === 8192);

// ---- no video ROM, and a boot to the editor ------------------------------------------------------------------------------
const roms = { home: rd(FILES[0]), ex: rd(FILES[1]), commands: rd(FILES[2]) };
const slots = { ...base, memory: 'plus-512k', video: 'scld2' };
// The lab's bundled LeapNext has no `video` entry (app/main.js), so the machine fits none.
check('a LeapNext machine is built with no video ROM', machineFor(slots, roms).added.videoRom === null);
const m = machineFor(slots, roms);
for (let i = 0; i < 400; i++) m.runFrame();
const v = m.added.video, leapHome = rd('leap-0.rom');
// The chip's picture read as Leap's text: the editor is 64x24 (mode 4: 256 colours, 512 bytes a line), read as two 32-column halves.
// A pixel that is not the cell's paper is set.
function half(first) {
  v.freeAt(m.bus.ticks);
  const img = new Uint8Array(6912), at0 = v.drawn * 196608;
  for (let row = 0; row < 24; row++) for (let col = 0; col < 32; col++) {
    const r = v.record(row * 64 + first + col);
    for (let k = 0; k < 8; k++) {
      const y = row * 8 + k, at = ((y & 0xC0) << 5) | ((y & 7) << 8) | ((y & 0x38) << 2) | col;
      let b = 0;
      for (let x = 0; x < 8; x++) if (v.ram[at0 + y * 512 + (first + col) * 8 + x] !== r.paper) b |= 0x80 >> x;
      img[at] = b;
    }
  }
  const ram = new Uint8Array(0x10000); ram.set(img, 0x4000);
  return leapText({ memory: { ram } }, leapHome);
}
const text = () => { const l = half(0), r = half(32); return l.map((line, i) => (line.padEnd(32) + r[i]).trimEnd()); };
const first = text();
check('LeapNext starts in the chip mode 4 (64 columns) and shows the editor status row', v.mode === 4 && first[23] === '2068 LEAP V2.1.2', JSON.stringify(first[23]));
for (const key of ['P', 'R']) {           // two keys typed: the editor takes them
  const { row, bit } = MATRIX_KEY[key];
  m.keyboard.matrix[row] &= ~(1 << bit); for (let i = 0; i < 8; i++) m.runFrame();
  m.keyboard.matrix[row] |= 1 << bit; for (let i = 0; i < 8; i++) m.runFrame();
}
const typed = text();
check('typed keys appear in the editor, and the status row counts the line', typed[0] === 'pr' && typed[23] === 'LINE 1/0'.padEnd(53) + 'COL 3', `${JSON.stringify(typed[0])} ${JSON.stringify(typed[23])}`);
done();
