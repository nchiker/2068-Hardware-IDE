// Spike C:  node spike/run-c.mjs
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createMachine } from './machine.js';
import { createToy256 } from './toyvideo.js';
import { writePng } from './png.mjs';

const TSRUN = new URL('../../Leap-IDE/tsrun/', import.meta.url);
const cpuLib = await import(new URL('z80.js', TSRUN));
const home = new Uint8Array(readFileSync(new URL('roms/ts2068-0.rom', TSRUN)));
const ex = new Uint8Array(readFileSync(new URL('roms/ts2068-1.rom', TSRUN)));
const out = (n) => new URL('../out/' + n, import.meta.url).pathname;
let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail}`); if (!ok) failed++; };
const hash = (b) => createHash('sha256').update(b).digest('hex').slice(0, 16);
const colours = (f) => { const s = new Set(); for (let y = 24; y < 216; y++) for (let x = 64; x < 576; x++) s.add(f.rgba[y * f.width + x]); return s.size; };
const toPng = (name, f) => {
  const list = [...new Set(f.rgba)], index = new Map(list.map((v, i) => [v, i]));
  writePng(out(name), { width: f.width, height: f.height, pixels: Array.from(f.rgba, (v) => index.get(v)),
    palette: list.map((v) => [v & 255, (v >> 8) & 255, (v >> 16) & 255]) });
};

const stock = createMachine(cpuLib, home, ex);
const toy = createMachine(cpuLib, home, ex, { video: createToy256 });
for (let i = 0; i < 300; i++) { stock.runFrame(); toy.runFrame(); }
check('stock ROM boots with Toy256 fitted: RAM identical to the stock machine', hash(stock.memory.ram) === hash(toy.memory.ram), hash(toy.memory.ram));
const tf = toy.video.frame();
toPng('toy-boot.png', tf);
check('compatible mode shows the boot screen (ink and paper present)', colours(tf) === 2, `${colours(tf)} colours`);

toy.memory.ram.set(readFileSync(new URL('demo256.bin', import.meta.url)), 0x8000);
toy.cpu.pc = 0x8000;
for (let i = 0; i < 120; i++) toy.runFrame();
const f = toy.video.frame();
toPng('toy-256.png', f);
check('demo shows 256 colours', colours(f) === 256, `${colours(f)} colours`);
const first = hash(new Uint8Array(f.rgba.buffer));
for (let i = 0; i < 60; i++) toy.runFrame();
check('picture is stable', hash(new Uint8Array(toy.video.frame().rgba.buffer)) === first, first);
process.exit(failed ? 1 : 0);
