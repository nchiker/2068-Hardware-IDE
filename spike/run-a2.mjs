// Spike A again with the real per-cycle CPU (core/z80.js) on the spike's device bus, in Node.
//   node spike/run-a2.mjs
import { readFileSync } from 'node:fs';
import { createZ80 } from '../core/z80.js';
import { createBus, TICKS_PER_FRAME } from './bus.js';
import { createMemory, createScld, createKeyboard } from './devices.js';
import { HAMMER, sampleContention } from './bench-core.js';
import { writePng } from './png.mjs';

const ROMS = new URL('../../Leap-IDE/tsrun/roms/', import.meta.url);
const home = new Uint8Array(readFileSync(new URL('ts2068-0.rom', ROMS)));
const ex = new Uint8Array(readFileSync(new URL('ts2068-1.rom', ROMS)));

function machine({ clockDiv = 4, contention = null } = {}) {
  let memory;
  const scld = createScld(() => memory);
  memory = createMemory(home, ex);
  const bus = createBus([memory, scld, createKeyboard()], { clockDiv, contention });
  const io = bus.cpuBus, clock = bus.clock;
  let t = 0;                                      // CPU T-states
  // The spike bus asks for the time through its clock, so set it before every cycle.
  const at = () => { clock.tstates = t; bus.lastT = -1; };
  const after = (n) => { t = clock.tstates + n; };
  const cpu = createZ80({
    fetch(a) { at(); const v = io.read(a); after(4); return v; },
    read(a) { at(); const v = io.read(a); after(3); return v; },
    write(a, v) { at(); io.write(a, v); after(3); },
    idle(a, n) {
      if (contention === null || !bus.map.contended[a >> 13]) { t += n; return; }
      while (n--) { at(); t += contention(bus.now()) + 1; }
    },
    in(p) { at(); const v = io.ioRead(p); after(4); return v; },
    out(p, v) { at(); io.ioWrite(p, v); after(4); },
    ack() { t += 7; return 0xFF; },
  });
  const perFrame = TICKS_PER_FRAME / clockDiv;
  let frameEnd = perFrame;
  return {
    cpu, memory, scld,
    runFrame() {
      while (t < frameEnd) cpu.step();
      scld.runTo(frameEnd * clockDiv);
      scld.nextFrame();
      if (scld.irqEnabled()) cpu.irq();
      frameEnd += perFrame;
    },
  };
}

const boot = machine({ contention: sampleContention });
for (let i = 0; i < 300; i++) boot.runFrame();
writePng(new URL('../out/boot-core.png', import.meta.url).pathname, boot.scld.frame());

const rows = [], FRAMES = 600;
for (const [name, options, hammer] of [
  ['stock ROM idle', {}, false], ['screen hammer', {}, true],
  ['screen hammer + contention', { contention: sampleContention }, true],
  ['screen hammer, 14.112 MHz', { clockDiv: 1 }, true],
]) {
  for (const video of [true, false]) {
    const rates = [];
    for (let run = 0; run < 3; run++) {
      const m = machine(options);
      m.scld.videoOn = video;
      for (let i = 0; i < 180; i++) m.runFrame();
      if (hammer) { m.memory.ram.set(HAMMER, 0x8000); m.cpu.state.pc = 0x8000; }
      for (let i = 0; i < 120; i++) m.runFrame();
      const t0 = performance.now();
      for (let i = 0; i < FRAMES; i++) m.runFrame();
      rates.push(FRAMES * 1000 / (performance.now() - t0) / 60.1145);
    }
    rates.sort((a, b) => a - b);
    rows.push({ name, video, 'x real (median of 3)': +rates[1].toFixed(1), slowest: +rates[0].toFixed(1) });
  }
}
console.table(rows);
