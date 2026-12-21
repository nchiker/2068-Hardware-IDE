// F10 scenarios (fpga/F10_BRIEF.md): programs for the JS machine (the F9 fit at the ceiling given by the name: f10-regs1 at 1x) and the HDL benches. Same conventions as scenarios-f9.mjs: the program runs from RAM at $8000 with the
// interrupts off, from the reset state of the HDL; results go to $9000 on.
//   f10-loop      a RAM loop at $8000: reads and writes $9000-$9FFF (part 4 a)
//   f10-pic       a loop reading and writing the display RAM and the system variables ($4000-$5CFF) from RAM at $8000 (part 4 b)
//   f10-refresh   the refresh worst case: INC (IX+d) over the picture area, nothing else (part 4 h)
//   f10-exrom     the EXROM paged into chunk 2 ($4000) and read in a loop, the contended window (part 4 g)
//   f10-bank3     code in added-memory bank 3 mapped in slot 5, copied there and run, with reads of the display RAM (part 4 g)
//   f10-sweep     f10-pic's loop as eight short blocks, block k led by k NOPs, so the loops start at every video phase the stops and the 4-tick grid allow (mid review: the 8-phase sweep)
//   f10-drop      code at $6000 (contended) writes $08 = 0 and goes back to the top speed ($08 = 2, clamped to the ceiling), with 0 to 7 NOPs of padding in front of each drop so the next fetch starts at every video phase; the drop's entry fetch is a contention point (mid review I1)
//   f10-tape      (F-161) a RAM loop at $8000 reads $08 through the pair and EAR (IN $FE) twice, storing both in RAM; the writer starts the tape flag at an instruction boundary half a frame in, stops it 2 frames later, and the loop runs on 1 frame more. The EAR
//                 level while the flag is up is a square wave of the tick (a stand-in for the deck's pilot: only EAR's level matters, F-161 2); 1x from the first fetch after the start, $08 = 0 while it plays, the setting after
//   f10-regs1   $08 and $09 read through the pair with the ceiling at 1x: both read 0; writes of 0, 1, 2, 3 and 200 to $08 change nothing ($08 still 0, $09 still 0); the pair's other registers are unharmed ($02 scratch)
"use strict";

export const F10_SCENARIOS = ['f10-tape-lo0', 'f10-tape-lo1', 'f10-tape-lo2', 'f10-tape-lo3', 'f10-tape', 'f10-sweep', 'f10-drop', 'f10-regs1', 'f10-loop', 'f10-pic', 'f10-refresh', 'f10-exrom', 'f10-bank3'];

// The writer's boundary hook for f10-tape (js-trace.mjs): 1 (start) half a frame in, 0 (stop) 2.5 frames in, once each. State is per run: the first call (step 0) resets it.
const TAPE_FRAME = 469504, TAPE_ON = TAPE_FRAME >> 1, TAPE_OFF = TAPE_FRAME * 5 >> 1;
export function f10TapeBoundary(extra = 0, pick = false) {      // extra: the start is that many ticks later (f10-tape-lo: chosen so that the boundary it starts on follows an INC L (an instruction ending in an internal cycle: the next T1 is a contention point), at video phase 0, tick 47 to 143 of the line (the contention window), lines 131 to 135)
  let t0 = null, state = 0, prevOp = -1;
  return (m, step) => {
    if (step === 0) { t0 = m.bus.ticks; state = 0; prevOp = -1; }
    const dt = m.bus.ticks - t0, rel = m.bus.ticks - m.bus.frameStart, lastOp = prevOp; prevOp = m.memory.ram[m.cpu.state.pc];
    // pick: the start is the first boundary after the offset that follows an INC L (the next T1 is a contention point), at video phase 0, tick 40 to 150 of the line
    if (state === 0 && dt >= TAPE_ON + extra && (!pick || (lastOp === 0x2C && rel % 8 === 0 && ((rel % 1792) >> 3) >= 40 && ((rel % 1792) >> 3) <= 150))) { state = 1; return 1; }
    if (state === 1 && dt >= TAPE_OFF + extra) { state = 2; return 0; }
    return null;
  };
}

export function f10Setup(name, H) {
  const { f9Machine, Z, assemble, poke, setState, counted } = H;
  const m = counted(f9Machine('classic-f9', {}));
  const run = (items, at = 0x8000) => { const { bytes } = assemble(at, items); poke(m, at, bytes); setState(m, { pc: at, sp: 0xFF00, im: 1 }); return m; };
  if (name === 'f10-sweep') {
    const items = ['loop:'];
    for (let k = 0; k < 8; k++) items.push(...Array.from({ length: k }, () => Z.nop), Z.ldHL(0x4000), 's' + k + ':', Z.ldAmHL, Z.incA, Z.ldmHLA, Z.incHL, Z.ldAL, Z.cpN(0x10), { jr: 'nz', to: 's' + k });
    items.push({ jp: 'loop' });
    return run(items);
  }
  if (name === 'f10-drop') {
    const sel = (r) => [Z.ldA(r), Z.outNA(0x27)], wr = (v) => [Z.ldA(v), Z.outNA(0x2F)], items = [...sel(0x08), ...wr(2), 'loop:'];
    for (let k = 0; k < 8; k++) items.push(...Array.from({ length: k }, () => Z.nop), ...sel(0x08), ...wr(0), Z.nop, Z.nop, Z.nop, ...wr(2), Z.nop);
    items.push({ jp: 'loop' });
    return run(items, 0x6000);
  }
  if (name === 'f10-loop') return run(['loop:', Z.ldHL(0x9000), 'l2:', Z.ldAmHL, Z.incA, Z.ldmHLA, Z.incHL, Z.ldAH, Z.cpN(0xA0), { jr: 'nz', to: 'l2' }, { jp: 'loop' }]);
  if (name === 'f10-pic') return run(['loop:', Z.ldHL(0x4000), 'l2:', Z.ldAmHL, Z.incA, Z.ldmHLA, Z.incHL, Z.ldAH, Z.cpN(0x5D), { jr: 'nz', to: 'l2' }, Z.ldHL(0x5C00), Z.ldAmHL, Z.incC, Z.ldmHLA, Z.nop, { jp: 'loop' }]);
  if (name === 'f10-refresh') return run(['loop:', [0xDD, 0x21, 0x00, 0x41], ...Array.from({ length: 32 }, (_, i) => [0xDD, 0x34, i]), { jp: 'loop' }]);
  if (name === 'f10-exrom') return run([Z.ldA(0x80), Z.outNA(0xFF), Z.ldA(0x04), Z.outNA(0xF4), 'loop:', Z.ldHL(0x4000), 'l2:', Z.ldAmHL, Z.incC, Z.ldAmHL, Z.incHL, Z.ldAH, Z.cpN(0x42), { jr: 'nz', to: 'l2' }, Z.ldANN(0x5F00), Z.ldANN(0x4123), { jp: 'loop' }]);
  if (name === 'f10-bank3') {
    const bank = assemble(0xA000, ['bl:', Z.ldHL(0xA200), [0x34], Z.ldANN(0x4000), Z.ldNNA(0xA201), Z.ldANN(0x5C78), Z.ldNNA(0xA202), Z.ldHL(0x4100), [0x34], { jp: 'bl' }]).bytes;
    poke(m, 0x9000, bank);
    const sel = (r) => [Z.ldA(r), Z.outNA(0x27)], wr = (v) => [Z.ldA(v), Z.outNA(0x2F)];
    return run([...sel(0x15), ...wr(2), Z.ldHL(0x9000), Z.ldDE(0xA000), Z.ldBC(bank.length), Z.ldir, Z.jp(0xA000)]);
  }
  if (name === 'f10-tape') {
    m.tape.runTo = () => {};      // the deck's once-a-frame call would clear the bus's tape flag (followClock); the writer's boundary hook owns the flag here
    m.keyboard.ear = (port, tick, idle) => (m.bus.tapePlaying ? (tick >> 12) & 1 : idle);      // the level JS returns while the flag is up (a pilot-like square wave: 4096 ticks a half period)
    return run(['sel:', Z.ldHL(0x9000), 'loop:', Z.ldA(0x08), Z.outNA(0x27), Z.inAN(0x2F), Z.ldNNA(0x9100), Z.inAN(0xFE), Z.ldmHLA, Z.incL, Z.inAN(0xFE), Z.ldmHLA, Z.incL, { jp: 'loop' }]);
  }
  if (/^f10-tape-lo[0-3]$/.test(name)) {      // F10 end review I2: f10-tape with the loop at $6000 (contended), so the entry fetch of the tape's 1x can start on phase 0 of a contended address; the loop is led by 0 to 3 padding instructions of 7 T-states (28 ticks at 2x: another start phase each)
    m.tape.runTo = () => {};
    m.keyboard.ear = (port, tick, idle) => (m.bus.tapePlaying ? (tick >> 12) & 1 : idle);
    const k = +name.slice(-1);
    return run([...Array.from({ length: k }, () => Z.ldA(0)), 'sel:', Z.ldHL(0x9000), 'loop:', Z.ldA(0x08), Z.outNA(0x27), Z.inAN(0x2F), Z.ldNNA(0x9100), Z.inAN(0xFE), Z.ldmHLA, Z.incL, Z.inAN(0xFE), Z.ldmHLA, Z.incL, { jp: 'loop' }], 0x6000);
  }
  if (name !== 'f10-regs1') throw new Error('unknown F10 scenario ' + name);
  const sel = (r) => [Z.ldA(r), Z.outNA(0x27)], wr = (v) => [Z.ldA(v), Z.outNA(0x2F)], rd = () => [Z.inAN(0x2F)];
  const setReg = (r, v) => [...sel(r), ...wr(v)], getReg = (r, res) => [...sel(r), ...rd(), res()];
  let n = 0; const res = () => Z.ldNNA(0x9000 + (n++));
  const items = ['loop:', ...getReg(0x08, res), ...getReg(0x09, res)];
  for (const v of [0, 1, 2, 3, 200, 255]) items.push(...setReg(0x08, v), ...getReg(0x08, res), ...getReg(0x09, res));
  items.push(...setReg(0x09, 2), ...getReg(0x09, res), ...getReg(0x08, res), ...setReg(0x02, 0x5A), ...getReg(0x02, res), { jp: 'loop' });
  const { bytes } = assemble(0x8000, items);
  poke(m, 0x8000, bytes);
  setState(m, { pc: 0x8000, sp: 0xFF00, im: 1 });
  return m;
}
