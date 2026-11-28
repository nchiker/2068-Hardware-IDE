// The stock machine against TSRun with contention off and TSRun's interrupt rule.
//  1. Boot, one instruction at a time: PC and T-states identical at every instruction.
//  2. Frame by frame, with typing and screen-mode changes: registers, T-states, RAM and every pixel.
// TSRun lacks MEMPTR and Q, so F bits 3 and 5 can differ (also where AF was pushed): counted, then copied.
//   node tests/machine-vs-tsrun.mjs
import { createMachine } from '../core/machine.js';
import { TICKS_PER_VT } from '../core/clock.js';
import { PALETTE_RGBA } from '../core/scld.js';
import { TSRUN, homeRom, exRom, checker, screenText } from './lib.mjs';

const M = await import(new URL('machine.js', TSRUN));
const Z = await import(new URL('z80.js', TSRUN));
const T_PER_FRAME = 58688;
const { check, done } = checker();

function pair() {
  const ours = createMachine({ homeRom, exRom, contention: 'none', irqHold: 0 });
  const keys = new Uint8Array(9).fill(0x1F), theirs = M.createMachine(keys, new Uint8Array(2).fill(0xFF));
  for (const e of [M.setHomeRom(theirs, homeRom), M.setExRom(theirs, exRom)]) if (e) throw new Error(e);
  M.resetMachine(theirs);
  const s = ours.cpu.state, c = theirs.cpu;
  Object.assign(s, { a: c.a, f: c.f, b: c.b, c: c.c, d: c.d, e: c.e, h: c.h, l: c.l, sp: c.sp, ix: (c.xh << 8) | c.xl, iy: (c.yh << 8) | c.yl });
  theirs.ram.set(ours.memory.ram);
  // TSRun starts the sound chip's mixer register at $3F; we clear every register at reset, as we understand the
  // AY datasheet (not measured). The ROM reads it back during boot, so start both the same.
  theirs.ay.regs.fill(0);
  return { ours, theirs, keys };
}
let bits35 = 0, haltTails = 0;
function difference(ours, theirs) {
  const s = ours.cpu.state, c = theirs.cpu;
  for (const k of ['a', 'b', 'c', 'd', 'e', 'h', 'l', 'sp', 'pc', 'i', 'r', 'im']) if (s[k] !== c[k]) return `${k}: ours ${s[k]} TSRun ${c[k]}`;
  if (s.ix !== ((c.xh << 8) | c.xl) || s.iy !== ((c.yh << 8) | c.yl)) return 'ix/iy';
  const t = ours.bus.ticks / TICKS_PER_VT;
  if (t !== theirs.tstates) return `T-states: ours ${t} TSRun ${theirs.tstates}`;
  if (s.f !== c.f) { if ((s.f ^ c.f) & ~0x28) return `F: ours ${s.f} TSRun ${c.f}`; c.f = s.f; bits35++; }
  return '';
}

// ---- 1. every instruction of the boot ---------------------------------------------------------------
{
  const { ours, theirs } = pair();
  let n = 0, why = '', frames = 0;
  while (frames < 150 && !why) {
    // Drive TSRun an instruction at a time, doing at each frame end what its runFrame does.
    const pc = ours.cpu.state.pc;
    const code = [0, 1, 2].map((i) => ours.bus.peek(pc + i).toString(16)).join(' ') + ` BC=${((ours.cpu.state.b << 8) | ours.cpu.state.c).toString(16)}`;
    ours.stepInstruction();
    Z.runZ80(theirs.cpu, theirs.bus, theirs.cpu.halted ? 4 : 1, theirs);
    if (theirs.tstates >= theirs.frameStart + T_PER_FRAME) {
      if ((theirs.portFF & 0x40) === 0) theirs.tstates += Z.irqZ80(theirs.cpu, theirs.bus);
      theirs.frameStart += T_PER_FRAME;
      theirs.beamT = theirs.frameStart;
      frames++;
    }
    n++;
    why = difference(ours, theirs);
    if (why) why += ` after $${pc.toString(16)}: ${code} (instruction ${n}, frame ${frames})`;
  }
  check('boot: PC, registers and T-states equal at every instruction', !why, why || `${n} instructions, ${frames} frames`);
}

// ---- 2. whole frames, with typing -------------------------------------------------------------------
{
  const { ours, theirs, keys } = pair();
  const index = new Map(Array.from(PALETTE_RGBA, (v, i) => [v, i]));
  const SYM = [7, 1], CAPS = [0, 0];
  // PRINT 1/3+6*2 ENTER, then: BORDER 2 ENTER
  const chords = [[[5, 0]], [[3, 0]], [SYM, [0, 4]], [[3, 2]], [SYM, [6, 2]], [[4, 4]], [SYM, [7, 4]], [[3, 1]], [[6, 0]],
    [[7, 4]], [[3, 1]], [[6, 0]]];
  const black = (c) => (c === 8 ? 0 : c);                       // both blacks look the same in our RGBA
  index.set(PALETTE_RGBA[0], 0);
  let why = '', ramBits = 0, compared = 0, stillFrames = 0, last = '';
  // Note any change of border or screen mode during a frame, even one undone before the frame ends.
  let changed = false;
  const portWrite = ours.video.portWrite;
  ours.video.portWrite = (port, value, tick) => {
    const before = `${ours.video.portFF},${ours.video.border}`;
    portWrite(port, value, tick);
    if (`${ours.video.portFF},${ours.video.border}` !== before) changed = true;
  };
  for (let frame = 0; frame < 700 && !why; frame++) {
    changed = false;
    ours.keyboard.matrix.fill(0x1F); keys.fill(0x1F);
    const at = frame - 200;
    if (at >= 0 && at % 12 < 6) for (const [r, b] of chords[Math.floor(at / 12)] ?? []) { ours.keyboard.matrix[r] &= ~(1 << b); keys[r] &= ~(1 << b); }
    ours.runFrame();
    M.runFrame(theirs);
    // A halted TSRun cuts the frame's last 4 T no-op short when only 1-3 T remain. A real Z80 finishes it
    // before taking the interrupt, as ours does. Give TSRun the rest of that cycle.
    const short = ours.bus.ticks / TICKS_PER_VT - theirs.tstates;
    if (short >= 1 && short <= 3 && ((ours.cpu.state.r - theirs.cpu.r) & 0x7F) === 1) {
      theirs.tstates += short;
      theirs.cpu.r = ours.cpu.state.r;
      haltTails++;
    }
    why = difference(ours, theirs);
    for (let a = 0x4000; a < 0x10000 && !why; a++) {
      const x = ours.memory.ram[a], y = theirs.ram[a];
      if (x === y) continue;
      if ((x ^ y) & ~0x28) why = `RAM $${a.toString(16)}: ours ${x} TSRun ${y}`;
      else { theirs.ram[a] = x; ramBits++; }
    }
    // Pixels can only be compared when nothing on screen changed during the frame: TSRun applies a change from
    // the start of the instruction that makes it, we from the cycle that makes it.
    // (The typing stays in mode 0, which shows $4000-$5AFF only; the ROM works in RAM at $6000.)
    const picture = `${ours.video.portFF},${ours.video.border},${ours.memory.ram.subarray(0x4000, 0x5B00).join()}`;
    const still = picture === last && !changed;
    last = picture;
    if (still && !why) {
      stillFrames++;
      const shown = ours.video.frame().rgba;
      for (let i = 0; i < shown.length && !why; i++) {
        if (index.get(shown[i]) !== black(theirs.pixels[i] & 15)) why = `pixel ${i % 640},${(i / 640) | 0}: ours ${index.get(shown[i])} TSRun ${theirs.pixels[i]}`;
      }
    }
    if (why) why = `frame ${frame}: ${why}`;
    compared++;
  }
  check('frames: registers, T-states and all RAM equal; every pixel on still frames', !why && stillFrames > 100, why || `${compared} frames, pixels compared on ${stillFrames}`);
  const text = screenText(ours);
  check('the typed lines ran', text.some((l) => l.includes('0 OK')), JSON.stringify(text.filter(Boolean)));
}
console.log(`expected differences: F bits 3/5 copied across ${bits35} times; HALT cycle finished for TSRun ${haltTails} times`);
done();
