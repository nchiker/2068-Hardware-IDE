// F10 scenarios (fpga/F10_BRIEF.md): programs for the JS machine (the F9 fit at the ceiling given by the name: f10-regs1 at 1x) and the HDL benches. Same conventions as scenarios-f9.mjs: the program runs from RAM at $8000 with the
// interrupts off, from the reset state of the HDL; results go to $9000 on.
//   f10-loop      a RAM loop at $8000: reads and writes $9000-$9FFF (part 4 a)
//   f10-pic       a loop reading and writing the display RAM and the system variables ($4000-$5CFF) from RAM at $8000 (part 4 b)
//   f10-refresh   the refresh worst case: INC (IX+d) over the picture area, nothing else (part 4 h)
//   f10-miss      (W2) sixteen reads 128 bytes apart, all on one line of the read buffer: every data read is an SDRAM read (PLANT_SPD_SLOT1X needs reads for a refresh to meet)
//   f10-beep      (W3) a program calling the ROM's beeper (PARP, $03F3) with two pitches: the slow door from the top speed
//   f10-exrom     the EXROM paged into chunk 2 ($4000) and read in a loop, the contended window (part 4 g)
//   f10-bank3     code in added-memory bank 3 mapped in slot 5, copied there and run, with reads of the display RAM (part 4 g)
//   f10-sweep     f10-pic's loop as eight short blocks, block k led by k NOPs, so the loops start at every video phase the stops and the 4-tick grid allow (mid review: the 8-phase sweep)
//   f10-drop      code at $6000 (contended) writes $08 = 0 and goes back to the top speed ($08 = 2, clamped to the ceiling), with 0 to 7 NOPs of padding in front of each drop so the next fetch starts at every video phase; the drop's entry fetch is a contention point (mid review I1)
//   f10-tape      (F-161) a RAM loop at $8000 reads $08 through the pair and EAR (IN $FE) twice, storing both in RAM; the writer starts the tape flag at an instruction boundary half a frame in, stops it 2 frames later, and the loop runs on 1 frame more. The EAR
//                 level while the flag is up is a square wave of the tick (a stand-in for the deck's pilot: only EAR's level matters, F-161 2); 1x from the first fetch after the start, $08 = 0 while it plays, the setting after
//   f10-regs1   $08 and $09 read through the pair with the ceiling at 1x: both read 0; writes of 0, 1, 2, 3 and 200 to $08 change nothing ($08 still 0, $09 still 0); the pair's other registers are unharmed ($02 scratch)
"use strict";

export const F10_SCENARIOS = ['f10-wdma', 'f10-wdma4', 'f10-wdmad', 'f10-wbuf', 'f10-wbuf4', 'f10-wcheck', 'f10-wint', 'f10-tape-lo0', 'f10-tape-lo1', 'f10-tape-lo2', 'f10-tape-lo3', 'f10-tape', 'f10-sweep', 'f10-drop', 'f10-regs1', 'f10-loop', 'f10-miss', 'f10-beep', 'f10-pic', 'f10-refresh', 'f10-exrom', 'f10-bank3'];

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
  if (name === 'f10-miss') return run(['loop:', ...Array.from({ length: 16 }, (_, i) => Z.ldANN(0x9000 + 0x80 * i)), { jp: 'loop' }]);
  if (name === 'f10-beep') { m.cpu.state.iy = 0; run(['loop:', Z.ldHL(0x0080), Z.ldDE(8), [0xCD, 0xF3, 0x03], Z.ldHL(0x0040), Z.ldDE(16), [0xCD, 0xF3, 0x03], { jp: 'loop' }]); m.cpu.state.iy = 0x5C3A; return m; }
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
  // W1 (fpga/MEMORY_WAIT_DESIGN.md 5): f10-wcheck: back-to-back writes, EX (SP),HL, CALL/RET runs, LDIR, a write read back at once and a byte written and executed at once, all from RAM above $8000 (the SDRAM), each
  // checked by the program itself: WCHECK_ERRS counts wrong values, WCHECK_ITER the rounds. f10-wint: the same with the interrupts on (the ROM's IM 1 routine).
  if (name === 'f10-wcheck' || name === 'f10-wint') {
    poke(m, 0x9300, [0, 0, 0, 0]);
    poke(m, 0x8100, [0xE5, 0x21, 0x00, 0x93, 0x34, 0xE1, 0xC9]);                                       // err: push hl : ld hl,$9300 : inc (hl) : pop hl : ret
    poke(m, 0x8110, [0xC5, 0xCD, 0x20, 0x81, 0xC1, 0xC9]); poke(m, 0x8120, [0xC9]);
    const ERR = [0xC4, 0x00, 0x81], at = 0x8000, c = [];
    c.push(0x31, 0x00, 0xC0, 0x2A, 0x02, 0x93, 0xE5, 0xE5, 0xE3, 0xD1, 0xC1);                           // sp : hl = iter : push hl twice : ex (sp),hl : pop de : pop bc
    c.push(0xB7, 0xED, 0x52, ...ERR, 0x60, 0x69, 0xB7, 0xED, 0x52, ...ERR);                             // hl = de ? bc = de ?
    c.push(0x21, 0x00, 0x94, 0x3A, 0x02, 0x93, 0x06, 0x20, 0x77, 0x3C, 0x23, 0x10, 0xFB);               // 32 bytes at $9400
    c.push(0x21, 0x00, 0x94, 0x11, 0x00, 0xA4, 0x01, 0x20, 0x00, 0xED, 0xB0);                           // ldir to $A400
    c.push(0x21, 0x00, 0xA4, 0x3A, 0x02, 0x93, 0x06, 0x20, 0xBE, ...ERR, 0x3C, 0x23, 0x10, 0xF8);       // verify
    c.push(0xCD, 0x10, 0x81);                                                                           // calls
    { c.push(0x21, 0, 0, 0xAF, 0x36, 0x3C); const smc = at + c.length, fix = c.length - 5; c[fix] = smc & 255; c[fix + 1] = smc >> 8; c.push(0x00, 0x36, 0x00, 0xFE, 0x01, ...ERR); }      // ld (hl),INC A : the next fetch
    c.push(0x3A, 0x02, 0x93, 0x32, 0x04, 0x93, 0x47, 0x3A, 0x04, 0x93, 0xB8, ...ERR);                   // ld (nn),a : ld a,(nn)
    c.push(0x2A, 0x02, 0x93, 0x23, 0x22, 0x02, 0x93, 0xC3, at & 255, at >> 8);
    poke(m, at, c);
    setState(m, { pc: at, sp: 0xC000, im: 1, ...(name === 'f10-wint' ? { iy: 0x5C3A, iff1: 1, iff2: 1 } : {}) });
    return m;
  }
  // W1 (review 5): a DMA whose last word is the next instruction: 16 bytes copied over the 12 bytes before the go's OUT ends (the same bytes) and the 4 after it (INC B or INC C, chosen by the round), which the CPU
  // fetches as soon as the hold ends; the program counts the rounds in which the old instruction ran.
  // f10-wdma4: the same with the SCLD 2 put in mode 4 first (the DMA hold then waits for the movers to be idle): for the bench with the SCLD 2 joined, where the program's own count is the check
  // f10-wdmad: f10-wdma with the program in the display RAM, so the copy's last bytes, the next instructions, are display bytes: they land at their fixed time, not through the SDRAM port
  if (name === 'f10-wdma' || name === 'f10-wdma4' || name === 'f10-wdmad') {
    const at = name === 'f10-wdmad' ? 0x6000 : 0x8000, c = [], sel = (r, v) => c.push(0x3E, r, 0xD3, 0x27, 0x3E, v, 0xD3, 0x2F), ERR = [0xC4, 0x00, 0x81];
    poke(m, 0x9300, [0, 0, 0, 0]); poke(m, 0x8100, [0xE5, 0x21, 0x00, 0x93, 0x34, 0xE1, 0xC9]);
    c.push(0x31, 0x00, 0xC0);
    // the target: tgt is the first 4-byte boundary after the go's OUT; the 16 bytes copied are tgt - 12 to tgt + 3
    if (name === 'f10-wdma4') sel(0x41, 4);
    const head = c.length;
    c.push(0x01, 0x00, 0x00, 0x3A, 0x02, 0x93, 0xE6, 0x01, 0x87, 0x87, 0x87, 0x87, 0x57);                   // ld bc,0 : ld a,(iter) : and 1 : a * 16 : ld d,a
    sel(0xF2, 0); sel(0xF3, 0); c.push(0x3E, 0xF3, 0xD3, 0x27, 0x7A, 0xD3, 0x2F); sel(0xF3, 0x90); sel(0xF3, 0);      // source place 0, address $9000 + d
    const tgtAt = c.length;                                                                                  // the target address is patched below
    sel(0xF3, 0); sel(0xF3, 0); sel(0xF3, 0); sel(0xF3, 0); sel(0xF3, name === 'f10-wdmad' ? 13 : 16); sel(0xF3, 0); sel(0xF3, 0); sel(0xF3, 0);      // target place 0, address (patched), 16 bytes (wdmad: 13, so the copy's last byte is the instruction fetched first)
    c.push(0x3E, 0xF1, 0xD3, 0x27);
    while ((at + c.length + 4) % 4) c.push(0x00);
    c.push(0x3E, 0x01, 0xD3, 0x2F);
    const tgt = at + c.length, start = tgt - 12;
    c[tgtAt + 8 + 5] = start & 255; c[tgtAt + 16 + 5] = start >> 8;
    c.push(0x00, 0x00, 0x00, 0x00);
    // round even: INC B ran (b 1, c 0); round odd: INC C
    c.push(0x3A, 0x02, 0x93, 0xE6, 0x01, 0x28, 0x03, 0x41, 0x0E, 0x00, 0x78, 0xFE, 0x01, ...ERR, 0x79, 0xB7, ...ERR);
    c.push(0x2A, 0x02, 0x93, 0x23, 0x22, 0x02, 0x93, 0xC3, (at + head) & 255, (at + head) >> 8);
    poke(m, at, c);
    for (const [k, op] of [[0, 0x04], [1, 0x0C]]) poke(m, 0x9000 + 16 * k, [...c.slice(start - at, start - at + 12), op, 0, 0, 0]);
    setState(m, { pc: at, sp: 0xC000, im: 1 });
    return m;
  }
  // W2 (fpga/W2_CODE_REVIEW.md 1): f10-wbuf: a byte of the target is read twice (above 1x the second read comes from the 128-byte read buffer), a DMA copies 16 bytes over it from one of two sources in turn, and it is
  // read again: the program counts the rounds in which it is not the source's byte. The target's line is one no other read between the first read and the last uses (32 lines of 4 bytes, index address bits 6:2), so
  // a buffer that the DMA's go does not empty still holds the old byte. f10-wbuf4: the same with the SCLD 2 in mode 4, for the bench with the SCLD 2 joined.
  if (name === 'f10-wbuf' || name === 'f10-wbuf4') {
    const c = [], at = 0x8000, sel = (r, v) => c.push(0x3E, r, 0xD3, 0x27, 0x3E, v, 0xD3, 0x2F), ERR = [0xC4, 0x00, 0x81];
    poke(m, 0x9300, [0, 0, 0, 0]); poke(m, 0x8100, [0xE5, 0x21, 0x00, 0x93, 0x34, 0xE1, 0xC9]);
    c.push(0x31, 0x00, 0xC0);
    if (name === 'f10-wbuf4') sel(0x41, 4);
    const head = c.length;
    c.push(0x3A, 0x02, 0x93, 0xE6, 0x01, 0x87, 0x87, 0x87, 0x87, 0x57, 0x3A, 0x02, 0x93, 0xE6, 0x01, 0xC6, 0x11, 0x5F);      // d = (iter and 1) * 16 ; e = the byte the DMA brings: $11 or $12
    sel(0xF2, 0); sel(0xF3, 0); c.push(0x3E, 0xF3, 0xD3, 0x27, 0x7A, 0xD3, 0x2F); sel(0xF3, 0x90); sel(0xF3, 0);             // source place 0, address $9000 + d
    const tgtAt = c.length;
    sel(0xF3, 0); sel(0xF3, 0); sel(0xF3, 0); sel(0xF3, 0); sel(0xF3, 16); sel(0xF3, 0); sel(0xF3, 0); sel(0xF3, 0);          // target place 0, address (patched), 16 bytes
    c.push(0x3E, 0xF1, 0xD3, 0x27);
    const from = c.length;
    const reads = [];
    reads.push(c.length); c.push(0x3A, 0, 0); reads.push(c.length); c.push(0x3A, 0, 0);
    c.push(0x3E, 0x01, 0xD3, 0x2F);                                                                                         // go
    reads.push(c.length); c.push(0x3A, 0, 0); c.push(0xBB, ...ERR);                                                          // cp e
    const to = c.length;
    c.push(0x2A, 0x02, 0x93, 0x23, 0x22, 0x02, 0x93, 0xC3, (at + head) & 255, (at + head) >> 8);
    const used = new Set([(0x9302 >> 2) & 31]);
    for (let a = from; a <= to; a++) used.add(((at + a) >> 2) & 31);
    let line = 31; while (used.has(line)) line--;
    const tgt = 0x9800 + 4 * line;
    for (const p of reads) { c[p + 1] = tgt & 255; c[p + 2] = tgt >> 8; }
    c[tgtAt + 8 + 5] = tgt & 255; c[tgtAt + 16 + 5] = tgt >> 8;
    poke(m, at, c);
    for (const k of [0, 1]) poke(m, 0x9000 + 16 * k, Array.from({ length: 16 }, (_, i) => 0x11 + k + 16 * i & 255));
    setState(m, { pc: at, sp: 0xC000, im: 1 });
    return m;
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
