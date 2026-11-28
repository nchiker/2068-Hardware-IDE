// Our machine and TSRun side by side, contention off and TSRun's interrupt rule, started in the same state.
import { createMachine } from '../core/machine.js';
import { TICKS_PER_VT } from '../core/clock.js';
import { TSRUN, homeRom, exRom } from './lib.mjs';

export const M = await import(new URL('machine.js', TSRUN));
export const Z = await import(new URL('z80.js', TSRUN));

export function createPair() {
  const ours = createMachine({ homeRom, exRom, contention: 'none', irqHold: 0 });
  const keys = new Uint8Array(9).fill(0x1F), sticks = new Uint8Array(2).fill(0xFF);
  const theirs = M.createMachine(keys, sticks);
  for (const e of [M.setHomeRom(theirs, homeRom), M.setExRom(theirs, exRom)]) if (e) throw new Error(e);
  M.resetMachine(theirs);
  const s = ours.cpu.state, c = theirs.cpu;
  Object.assign(s, { a: c.a, f: c.f, b: c.b, c: c.c, d: c.d, e: c.e, h: c.h, l: c.l, sp: c.sp, ix: (c.xh << 8) | c.xl, iy: (c.yh << 8) | c.yl });
  theirs.ram.set(ours.memory.ram);
  // TSRun starts the sound chip's mixer register at $3F; we clear every register at reset, as we understand the
  // AY datasheet (not measured). The ROM reads it back during boot, so start both the same.
  theirs.ay.regs.fill(0);
  const expected = { bits35: 0, haltTails: 0 };

  // '' when registers and T-states agree.
  function difference() {
    for (const k of ['a', 'b', 'c', 'd', 'e', 'h', 'l', 'sp', 'pc', 'i', 'r', 'im']) if (s[k] !== c[k]) return `${k}: ours ${s[k]} TSRun ${c[k]}`;
    if (s.ix !== ((c.xh << 8) | c.xl) || s.iy !== ((c.yh << 8) | c.yl)) return 'ix/iy';
    const t = ours.bus.ticks / TICKS_PER_VT;
    if (t !== theirs.tstates) return `T-states: ours ${t} TSRun ${theirs.tstates}`;
    // TSRun has no MEMPTR or Q, so F bits 3 and 5 can differ.
    if (s.f !== c.f) { if ((s.f ^ c.f) & ~0x28) return `F: ours ${s.f} TSRun ${c.f}`; c.f = s.f; expected.bits35++; }
    return '';
  }

  // One frame on both, then registers, T-states and RAM compared.
  function runFrame() {
    ours.runFrame();
    M.runFrame(theirs);
    // A halted TSRun cuts the frame's last 4 T no-op short when only 1-3 T remain. A real Z80 finishes it
    // before taking the interrupt, as ours does. Give TSRun the rest of that cycle.
    const short = ours.bus.ticks / TICKS_PER_VT - theirs.tstates;
    if (short >= 1 && short <= 3 && ((s.r - c.r) & 0x7F) === 1) { theirs.tstates += short; c.r = s.r; expected.haltTails++; }
    let why = difference();
    for (let a = 0x4000; a < 0x10000 && !why; a++) {
      const x = ours.memory.ram[a], y = theirs.ram[a];
      if (x === y) continue;
      if ((x ^ y) & ~0x28) why = `RAM $${a.toString(16)}: ours ${x} TSRun ${y}`;
      else theirs.ram[a] = x;                                // F bits 3/5 that were pushed onto the stack
    }
    return why;
  }
  return { ours, theirs, keys, sticks, expected, difference, runFrame };
}
