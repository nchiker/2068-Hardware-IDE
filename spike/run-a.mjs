// Spike A in Node:  node spike/run-a.mjs
import { readFileSync } from 'node:fs';
import { createMachine } from './machine.js';
import { runBench } from './bench-core.js';
import { writePng } from './png.mjs';

const TSRUN = new URL('../../Leap-IDE/tsrun/', import.meta.url);
const cpuLib = await import(new URL('z80.js', TSRUN));
const home = new Uint8Array(readFileSync(new URL('roms/ts2068-0.rom', TSRUN)));
const ex = new Uint8Array(readFileSync(new URL('roms/ts2068-1.rom', TSRUN)));

const m = createMachine(cpuLib, home, ex);
for (let i = 0; i < 300; i++) m.runFrame();
writePng(new URL('../out/boot.png', import.meta.url).pathname, m.video.frame());
console.log(`boot: PC $${m.cpu.pc.toString(16)}, screen written to out/boot.png`);
console.table(runBench(cpuLib, home, ex));
