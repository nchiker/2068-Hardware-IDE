// SPIKE S3 (throwaway): the cost of a character and of a scroll. Stock HOME in mode 0 (stock), stock HOME in mode 2
// (step A: watch only), the hooked second HOME in mode 2. T-states by the simulator's clock, interrupts off; host
// time by the wall clock over a printing BASIC loop.      node spike/scld2-b/s3.mjs
"use strict";
import { performance } from 'node:perf_hooks';
import { buildHome, buildBanks } from './build.mjs';
import { booted, enter, run } from './machine.mjs';

const built = buildHome('hooks');
const { rom } = buildBanks(built.home, built.sym);
const SETUPS = [
  { name: 'stock, mode 0', home2: null, mode: null },
  { name: 'step A, mode 2 (stock HOME, watch)', home2: null, mode: 2 },
  { name: 'hooked HOME, mode 2', home2: built.home, mode: 2 },
];
const T = (m, ticks) => ticks / m.bus.clockDiv;

// Machine code at 60000: DI, select the main screen, print the character N times (or call SCRL1 N times), RET.
function measure(m, { chars = 0, scrolls = 0, over = 0 }) {
  const code = [0xF3, 0x3E, 0xFE, 0xCD, 0x30, 0x12];                        // di; ld a,$FE; call SELECT
  if (over) code.push(0x3E, 0x01, 0x32, 0x91, 0x5C);                        // ld a,1; ld (PFLAG),a: OVER 1
  if (chars) code.push(0x06, chars, 0xC5, 0x3E, 0x41, 0xD7, 0xC1, 0x10, 0xF9);   // ld b,n; push bc; ld a,'A'; rst $10; pop bc; djnz
  if (scrolls) code.push(0x06, scrolls, 0xC5, 0xCD, 0x39, 0x09, 0xC1, 0x10, 0xF9); // ld b,n; push bc; call SCRL1; pop bc; djnz
  code.push(0xFB, 0xC9);                                                      // ei; ret
  const ram = m.memory.ram, s = m.cpu.state, STUB = 0xFE00, STACK = 0xFDF0;
  ram.set(code, 60000);
  ram[STUB] = 0x18; ram[STUB + 1] = 0xFE;
  ram[STACK] = STUB & 255; ram[STACK + 1] = STUB >> 8;
  s.sp = STACK; s.pc = 60000; s.halted = 0;
  const start = m.bus.ticks, waits = m.added.video.seen.waitTicks;
  while (!(s.pc >= STUB && s.pc <= STUB + 2)) m.stepInstruction();
  return { t: T(m, m.bus.ticks - start), wait: T(m, m.added.video.seen.waitTicks - waits) };
}

function setupMachine(setup) {
  const m = booted({ home2: setup.home2, commandRom: rom });
  if (setup.mode) enter(m, `*mode ${setup.mode}`, 60);
  enter(m, '{CLS}', 20);
  return m;
}

console.log('T-states (CPU, interrupts off, including the chip\'s waits):');
const base = {};
for (const setup of SETUPS) {
  const one = (job, n) => { const m = setupMachine(setup); const a = measure(m, { ...job, chars: 0, scrolls: 0 }), b = measure(m, job); return { t: (b.t - a.t) / n, wait: b.wait / n }; };
  const ch = one({ chars: 100 }, 100), chOver = one({ chars: 100, over: 1 }, 100), sc = one({ scrolls: 10 }, 10);
  base[setup.name] = { ch: ch.t, sc: sc.t };
  console.log(`  ${setup.name.padEnd(36)} a character ${ch.t.toFixed(0).padStart(5)} T (wait ${ch.wait.toFixed(1)}), with OVER ${chOver.t.toFixed(0).padStart(5)} T, a scroll ${sc.t.toFixed(0).padStart(7)} T (wait ${sc.wait.toFixed(0)})`);
}
const s0 = base[SETUPS[0].name], h = base[SETUPS[2].name];
console.log(`  hooked / stock: a character ${(h.ch / s0.ch).toFixed(2)} x (+${(h.ch - s0.ch).toFixed(0)} T), a scroll ${(h.sc / s0.sc).toFixed(3)} x (+${(h.sc - s0.sc).toFixed(0)} T)`);

// Host time: a BASIC loop that prints and scrolls, the same frames for each.
console.log('\nHost time (this computer, Node), 1500 frames of: 10 PRINT "THE QUICK BROWN FOX ";: GO TO 10  (scroll? answered by POKE 23692,255)');
for (const setup of SETUPS) {
  const m = setupMachine(setup);
  enter(m, '10 {POKE} 23692,255: {PRINT} {INK} 2;"THE QUICK BROWN FOX ";: {GO TO} 10', 20);
  enter(m, '{RUN}', 10);
  const seen = m.added.video.seen, c0 = seen.commands[10] ?? 0;
  run(m, 100);                                               // warm up
  const t0 = performance.now(), b0 = seen.bitmap + seen.attribute + seen.held;
  run(m, 1500);
  const ms = performance.now() - t0;
  console.log(`  ${setup.name.padEnd(36)} ${(ms / 1500).toFixed(3)} ms a frame (a frame lasts 16.6 ms); letters told ${(seen.commands[10] ?? 0) - c0}, screen writes seen ${seen.bitmap + seen.attribute + seen.held - b0}`);
}

// Waits and the interrupt: a machine-code loop sends a whole-screen box (command 4) again and again, so each
// parameter write waits for the last box. Does FRAMES still count every frame?
console.log('\nWaits against the interrupt: 300 frames of back-to-back whole-screen boxes, interrupts on');
for (const fillRate of [true, false]) {
  const m = setupMachine(SETUPS[1]);
  const code = [0xFB,                                                       // ei
    0x3E, 0x50, 0xD3, 0x27, 0xAF, 0xD3, 0x2F,                              // index 0 (waits while busy)
    0x3E, 0x51, 0xD3, 0x27, 0xAF, 0xD3, 0x2F, 0xD3, 0x2F, 0xD3, 0x2F, 0xD3, 0x2F, // x 0, y 0
    0xD3, 0x2F, 0x3E, 0x01, 0xD3, 0x2F, 0x3E, fillRate ? 0xC0 : 0x01, 0xD3, 0x2F, 0xAF, 0xD3, 0x2F, // w 256, h 192 (or 1)
    0x3E, 0x52, 0xD3, 0x27, 0x3E, 0x04, 0xD3, 0x2F,                        // command 4: box
    0x18, 0xD3];                                                            // jr back to the index write
  code[code.length - 1] = (1 - (code.length - 1)) & 0xFF;                   // jr to offset 1
  const ram = m.memory.ram, s = m.cpu.state;
  ram.set(code, 60000);
  s.sp = 0xFDF0; s.pc = 60000; s.halted = 0;
  const frames0 = ram[0x5C78] | (ram[0x5C79] << 8), w0 = m.added.video.seen.waitTicks;
  run(m, 300);
  const counted = ((ram[0x5C78] | (ram[0x5C79] << 8)) - frames0) & 0xFFFF;
  console.log(`  box ${fillRate ? '256 x 192 (1.76 ms of engine time each)' : '256 x 1 (9 us each)        '}: FRAMES counted ${counted} of 300; CPU waited ${(T(m, m.added.video.seen.waitTicks - w0) / 300).toFixed(0)} T a frame`);
}
