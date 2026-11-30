// Benchmarks: small machine-code programs timed in the SIMULATED machine's own time, so two machines can be
// compared. Each runs with interrupts off, from the stock start-up state, until it reaches its last jr $.
"use strict";

import { machineFor } from './config.js';
import { MASTER_HZ } from './clock.js';

// ld d,3 ; outer: ld bc,0 ; inner: add hl,bc : dec bc : ld a,b : or c : jr nz,inner ; dec d : jr nz,outer
const ARITHMETIC = [0xF3, 0x16, 0x03, 0x01, 0x00, 0x00, 0x09, 0x0B, 0x78, 0xB1, 0x20, 0xFA, 0x15, 0x20, 0xF4, 0x18, 0xFE];
// xor a ; loop: ld hl,$4000 : ld (hl),a : ld de,$4001 : ld bc,$17FF : ldir : inc a : cp 24 : jr nz,loop
const FILL = [0xF3, 0xAF, 0x21, 0x00, 0x40, 0x77, 0x11, 0x01, 0x40, 0x01, 0xFF, 0x17, 0xED, 0xB0, 0x3C, 0xFE, 0x18, 0x20, 0xEF, 0x18, 0xFE];

// ld a,2 : out ($27),a : then 20,000 times: ld a,0 : out ($2F),a  (register 2 is the scratch register).
// The value written stays 0: OUT (n),A puts it on the high address byte, which can change the port's delay.
const REGISTER_WRITES = [0xF3, 0x3E, 0x02, 0xD3, 0x27, 0x11, 0x20, 0x4E, 0x3E, 0x00, 0xD3, 0x2F, 0x1B, 0x7A, 0xB3, 0x20, 0xF7, 0x18, 0xFE];

// 20,000 writes of bank 0 to the slot register for $A000: ld a,$15 : out ($27),a, then as above.
const BANK_SWITCHES = [0xF3, 0x3E, 0x15, ...REGISTER_WRITES.slice(3)];
// Six banks from $E0, shown at $A000 in turn, each filled with one LDIR: a 48K SCLD 2 picture.
const VIDEO_FILL = [0xF3, 0x3E, 0x15, 0xD3, 0x27, 0x06, 0xE0,
  0x78, 0xD3, 0x2F, 0xC5, 0x21, 0x00, 0xA0, 0x36, 0x55, 0x11, 0x01, 0xA0, 0x01, 0xFF, 0x1F, 0xED, 0xB0, 0xC1,
  0x04, 0x78, 0xFE, 0xE6, 0x20, 0xE8, 0x18, 0xFE];
// SCLD 2 mode 2 with watch on (ld a,n : out ($27),a / out ($2F),a), then the whole stock screen, colour bytes too,
// filled 24 times. The 2068's own time is that of the plain fill: what to compare is how fast the simulator ran.
const FOLLOW_FILL = [0xF3, 0x3E, 0x41, 0xD3, 0x27, 0x3E, 0x02, 0xD3, 0x2F, 0x3E, 0x45, 0xD3, 0x27, 0x3E, 0x01, 0xD3, 0x2F,
  0xAF, 0x21, 0x00, 0x40, 0x77, 0x11, 0x01, 0x40, 0x01, 0xFF, 0x1A, 0xED, 0xB0, 0x3C, 0xFE, 0x18, 0x20, 0xEF, 0x18, 0xFE];

export const BENCHMARKS = [
  { id: 'arithmetic', name: 'Arithmetic', about: 'Sums in upper RAM, where the video chip never delays the CPU.', at: 0x8000, code: ARITHMETIC },
  { id: 'arithmetic-slow-ram', name: 'Arithmetic in screen RAM', about: 'The same sums from $7000, in the RAM the video chip shares.', at: 0x7000, code: ARITHMETIC },
  { id: 'register-writes', name: 'New-hardware writes', about: '20,000 writes to port $2F. Fitted new hardware gets no video delays; an empty port does.', at: 0x8000, code: REGISTER_WRITES },
  { id: 'fill', name: 'Screen fill', about: 'Fills the whole picture 24 times.', at: 0x8000, code: FILL },
  { id: 'bank-switches', name: 'Bank switching', about: '20,000 changes of one memory slot. With no added memory the writes go nowhere.', at: 0x8000, code: BANK_SWITCHES },
  { id: 'video-fill', name: 'SCLD 2 screen fill', about: 'Fills 48K of video RAM, 8K at a time. Without an SCLD 2 the same work goes to ordinary RAM.', at: 0x8000, code: VIDEO_FILL },
  { id: 'screen-follow', name: 'SCLD 2 following the stock screen', about: 'Fills the stock screen and its colours 24 times in mode 2, each write drawn by the SCLD 2. See how fast the simulator ran. Without an SCLD 2 it is a plain fill.', at: 0x8000, code: FOLLOW_FILL },
];

const BOOT_FRAMES = 200, SLICE = 20000, LIMIT_SECONDS = 120;

// A run that can be advanced a slice at a time, so a page stays alive. step() returns the result when finished.
export function createRun(benchmark, slots, stockRoms) {
  const m = machineFor(slots, stockRoms);
  for (let i = 0; i < BOOT_FRAMES; i++) m.runFrame();
  m.video.videoOn = false;
  const end = benchmark.at + benchmark.code.length - 2, state = m.cpu.state;
  m.memory.ram.set(benchmark.code, benchmark.at);
  Object.assign(state, { pc: benchmark.at, sp: 0xFF00, halted: 0, iff1: 0, iff2: 0 });
  const startTick = m.bus.ticks;
  let hostMs = 0;
  return {
    step() {
      const t0 = performance.now();
      for (let i = 0; i < SLICE && state.pc !== end; i++) m.stepInstruction();
      hostMs += performance.now() - t0;
      const seconds = (m.bus.ticks - startTick) / MASTER_HZ;
      if (state.pc === end) return { seconds, hostSeconds: hostMs / 1000 };
      if (seconds > LIMIT_SECONDS) throw new Error(`${benchmark.name} did not finish in ${LIMIT_SECONDS} simulated seconds`);
      return null;
    },
    machine: m,
  };
}

export function runBenchmark(benchmark, slots, stockRoms) {
  const run = createRun(benchmark, slots, stockRoms);
  for (;;) { const result = run.step(); if (result) return result; }
}
