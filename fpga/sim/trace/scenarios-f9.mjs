// The F9 scenarios (fpga/F9_BRIEF.md part 1 and later): how the JS machine, the F9 fit of tests/fpga-f9-fit.mjs, is set up before it is traced. Written for TS2068 Hardware Lab (MIT).
// Every program runs from RAM with the interrupts off, 4 frames, from the reset state of the HDL. Results go to a chunk the program does not map. Called from scenarios.mjs: f9Setup(name, helpers).
//   f9-slot0 .. f9-slot7   one slot each: the registers (high byte used once, $FF stock whatever the high byte, $E0-$E5, $01xx, $FF01, system RAM $FF00), a bank in the slot over each paging ($F4: DOCK, EXROM), reads, writes, protect, unmap
//   f9-regs                the register map ($04, $10-$1F, $38-$3F) read through the pair, and the scratch of the doors with slot 0 / slot 1 mapped (homeIn)
//   f9-cmd                 slot 1 under a command bank
//   f9-contend             memory rows in a mapped chunk 2/3 are not delayed, in the stock chunk they are (the window of lines 40-231), and every I/O form with its high byte in $40-$7F while chunk 2 and 3 are mapped keeps its waits
//   f9-banks               tests/memory-banks.tap: every bank marked through slot 5 and read back
"use strict";
import { readFileSync } from 'node:fs';
import { tapCode } from '../../../tests/lib.mjs';

export const F9_SCENARIOS = ['f9-mv-sweep', 'f9-mv-cross', 'f9-mv-a', 'f9-mv-b', 'f9-mv-big', 'f9-mv-ovl', 'f9-mv-fill', 'f9-mv-disp', 'f9-dma-int', 'f9-dma-int2', 'f9-dma-go', 'f9-dma-regs', 'f9-door16', 'f9-tape0', 'f9-regs', 'f9-cmd', 'f9-contend', 'f9-banks', ...Array.from({ length: 8 }, (_, c) => 'f9-slot' + c)];

export function f9Setup(name, H) {
  const { f9Machine, Z, assemble, poke, setState, counted } = H;
  const m = counted(f9Machine('classic-f9', {}));
  if (name === 'f9-banks') return banksProgram(m, H);
  const slotM = /^f9-slot([0-7])$/.exec(name);
  const at = slotM && +slotM[1] === 4 ? 0xE000 : 0x8000;
  if (name === 'f9-mv-rb') return mvReadBack(m, H);
  if (name.startsWith('f9-mv-')) return mvSetup(name, m, H);
  if (name === 'f9-dma-int' || name === 'f9-dma-int2') return dmaIntProgram(m, H, name);
  if (name === 'f9-dma-go') return dmaGoProgram(m, H);
  if (name === 'f9-dma-end') return dmaEndProgram(m, H);
  if (name === 'f9-dma-regs') return dmaRegsProgram(m, H);
  if (name === 'f9-door16' || name === 'f9-tape0') return doorProgram(m, name, H);
  let items = slotM ? slotItems(+slotM[1], H) : name === 'f9-regs' ? regsItems(H) : name === 'f9-cmd' ? cmdItems(H) : name === 'f9-contend' ? contendItems(H) : null;
  if (!items) throw new Error('unknown F9 scenario ' + name);
  if (items.labels) { const l = assemble(at, items.items).labels; items = regsItems(H, { back0: l.back0, back1: l.back1 }); }       // the jumps back, now that the labels are known
  const { bytes } = assemble(at, items.items);
  if (bytes.length > (items.limit ?? 0x1000)) throw new Error(name + ': the program is ' + bytes.length + ' bytes, over ' + (items.limit ?? 0x1000));
  poke(m, at, bytes);
  for (const [a, b] of items.pokes ?? []) poke(m, a, b);
  setState(m, { pc: at, sp: 0xFF00, im: 1 });
  return m;
}

// ---- helpers: instruction lists
function kit(H) {
  const { Z } = H;
  const sel = (r) => [Z.ldA(r), Z.outNA(0x27)];
  const wr = (v) => [Z.ldA(v), Z.outNA(0x2F)];
  const rd = () => [Z.inAN(0x2F)];
  const setReg = (r, v) => [...sel(r), ...wr(v)];
  const getReg = (r, res) => [...sel(r), ...rd(), res()];
  return { sel, wr, rd, setReg, getReg };
}
const SLOT = 0x10, HIGH = 0x38, PROTECT = 0x19;

// one slot: nine variations
function slotItems(c, H) {
  const { Z } = H, { setReg, getReg } = kit(H);
  const base = c * 0x2000, resBase = c === 4 ? 0xB000 : c === 7 ? 0x9000 : 0xF000;
  let n = 0; const res = () => Z.ldNNA(resBase + (n++));
  const items = [];
  const probe = (offs, v) => offs.flatMap((o, i) => [Z.ldA((v + i * 0x11) & 255), Z.ldNNA(base + o)]);
  const look = (offs) => offs.flatMap((o) => [Z.ldANN(base + o), res()]);
  const OFFS = [0x0000, 0x0123, 0x1FFF];
  // variations: [f4, ff, [hi or null, lo], protect]
  const V = [
    { f4: 0, ff: 0, hi: null, lo: 3, v: 0x30 },
    { f4: 1 << c, ff: 0, hi: null, lo: 0xDF, v: 0x40 },                // bank $DF over the DOCK (empty)
    { f4: 1 << c, ff: 0x80, hi: null, lo: 2, v: 0x50 },                // bank 2 over the EXROM
    { f4: 0, ff: 0, hi: 0xFF, lo: 0x00, v: 0x60 },                     // system RAM
    { f4: 0, ff: 0, hi: null, lo: 0xE0, v: 0x70 },                     // the video window: no memory here
    { f4: 0, ff: 0, hi: 0x01, lo: 0x05, v: 0x80 },                     // high byte $01: no memory
    { f4: 0, ff: 0, hi: 0xFF, lo: 0x01, v: 0x90 },                     // $FF01: no memory
    { f4: 0, ff: 0, hi: 0x07, lo: 0xFF, v: 0xA0 },                     // $FF low byte: stock whatever the high byte
    { f4: 0, ff: 0, hi: null, lo: 3, v: 0xB0, prot: true },            // bank 3 again (kept), protected
    { f4: 0, ff: 0, hi: null, lo: 0xDF, v: 0xC0, noWrite: true },      // bank $DF again (kept from the second)
  ];
  for (const x of V) {
    items.push(Z.xorA);
    items.push(...setReg(0xFF, x.ff), ...setReg(0xF4, x.f4));
    if (x.hi !== null) items.push(...setReg(HIGH + c, x.hi));
    items.push(...getReg(HIGH + c, res));
    items.push(...setReg(SLOT + c, x.lo), ...getReg(SLOT + c, res), ...getReg(HIGH + c, res));
    items.push(...look(OFFS));                                          // what is there (kept RAM, or $FF, or the stock page)
    if (x.prot) items.push(...setReg(PROTECT, 1 << c));
    if (!x.noWrite) items.push(...probe(OFFS, x.v));
    items.push(...look(OFFS));
    if (x.prot) items.push(...getReg(PROTECT, res), ...setReg(PROTECT, 0));
    items.push(...setReg(SLOT + c, 0xFF), ...setReg(0xF4, 0), ...setReg(0xFF, 0));
    items.push(...getReg(SLOT + c, res), ...getReg(HIGH + c, res), ...look([0x0000, 0x0123]));        // back to stock
  }
  // the waiting high byte is used once: hi, then a low write twice
  items.push(...setReg(HIGH + c, 0x02), ...setReg(SLOT + c, 0x04), ...getReg(HIGH + c, res), ...setReg(SLOT + c, 0x04), ...getReg(HIGH + c, res), ...getReg(SLOT + c, res), ...setReg(SLOT + c, 0xFF));
  // a high byte written and a $FF low byte: the waiting byte is cleared too (then a low byte 7 is bank 7)
  items.push(...setReg(HIGH + c, 0x03), ...setReg(SLOT + c, 0xFF), ...setReg(SLOT + c, 0x07), ...getReg(HIGH + c, res), ...getReg(SLOT + c, res), ...setReg(SLOT + c, 0xFF));
  items.push('idle:', { jp: 'idle' });
  return { items };
}

// the registers, and the doors with slot 0 / slot 1 mapped. back0 / back1: where the code written into the banks jumps back to (labels of this program, found by assembling twice)
function regsItems(H, back = { back0: 0x8000, back1: 0x8000 }) {
  const { Z } = H, { setReg, getReg } = kit(H);
  let n = 0; const res = () => Z.ldNNA(0x9000 + (n++));
  const items = ['loop:'];
  for (const r of [0x04, 0x18, 0x19, 0x1A, 0x1B, 0x1C, 0x1D, 0x1E, 0x1F]) items.push(...getReg(r, res));
  for (let r = 0x10; r < 0x18; r++) items.push(...getReg(r, res), ...getReg(r + 0x28, res));
  items.push(...getReg(0x20, res), ...getReg(0x37, res), ...getReg(0x40, res));
  items.push(...setReg(PROTECT, 0xA5), ...getReg(PROTECT, res), ...setReg(PROTECT, 0));
  const put = (bank, at, code) => [...setReg(SLOT + 5, bank), ...code.flatMap((b, i) => [Z.ldA(b), Z.ldNNA(0xA000 + at + i)]), ...setReg(SLOT + 5, 0xFF)];
  const lo = (x) => x & 255, hi = (x) => x >> 8;
  // slot 0 mapped (bank 5, code at $0D31: the start-up door's address; the door must not fire): the scratch is read back inside it
  items.push(...setReg(0x02, 0x6B));
  items.push(...put(5, 0x0D31, [0x3E, 0x02, 0xD3, 0x27, 0xDB, 0x2F, 0x32, 0x00, 0x98, 0xC3, lo(back.back0), hi(back.back0)]));
  items.push(...setReg(SLOT + 0, 5), Z.jp(0x0D31), 'back0:');
  items.push(...setReg(SLOT + 0, 0xFF), ...getReg(0x02, res), ...getReg(SLOT, res));
  // slot 1 mapped (bank 6, code at $3D00: the return door's address; no door: homeIn is false): the fetch reads bank 6
  items.push(...put(6, 0x1D00, [0xC3, lo(back.back1), hi(back.back1)]));
  items.push(...setReg(SLOT + 1, 6), Z.jp(0x3D00), 'back1:');
  items.push(...setReg(SLOT + 1, 0xFF), ...getReg(0x32, res), ...getReg(0x30, res));
  // the scratch ($02) written with another value and read back (the CAT/ERASE word doors under a mapped slot 1 are not run here: f9-door16 and f9-tape0 cover the H16 and exromHas terms)
  items.push(...setReg(0x02, 0x6C), ...getReg(0x02, res));
  return { items: [...items, { jp: 'loop' }], labels: ['back0', 'back1'] };
}

// slot 1 under a command bank (the bank wins; writes dropped; past the last bank reads $FF)
function cmdItems(H) {
  const { Z } = H, { setReg, getReg } = kit(H);
  let n = 0; const res = () => Z.ldNNA(0x9000 + (n++));
  const look = () => [0x2000, 0x2123, 0x3FFF].flatMap((a) => [Z.ldANN(a), res()]);
  const items = ['loop:', ...setReg(SLOT + 1, 4), Z.ldA(0xA1), Z.ldNNA(0x2000), Z.ldA(0xA2), Z.ldNNA(0x2123), Z.ldA(0xA3), Z.ldNNA(0x3FFF), ...look()];
  for (const b of [1, 0, 5, 0xFE]) items.push(...setReg(0x32, b), ...look(), Z.ldA(0x55), Z.ldNNA(0x2000), Z.ldNNA(0x2123), ...look(), ...getReg(0x32, res));
  items.push(...setReg(0x32, 0xFF), ...look(), ...getReg(HIGH + 1, res), ...getReg(SLOT + 1, res));
  items.push(...setReg(SLOT + 1, 0xFF), ...look());
  return { items: [...items, { jp: 'loop' }] };
}

// contention: memory rows in a mapped chunk 2/3 are not delayed, the stock chunk's are; every I/O form with the high byte in $40-$7F, chunks 2 and 3 mapped
function contendItems(H) {
  const { Z, gwIoForms } = H, { setReg } = kit(H);
  let n = 0; const res = () => Z.ldNNA(0xA000 + (n++));
  const pad = (j) => Array.from({ length: j }, () => Z.ldA(0));
  const memOps = (j) => [pad(j), Z.ldANN(0x4000), Z.ldNNA(0x4123), Z.ldANN(0x6FFF), [0x21, 0x00, 0x50], [0x34], [0x36, 0x55], [0x7E], [0x77], Z.ldSP(0x4801), [0xE5], [0xE1], [0x31, 0x00, 0xFF],
    [0x21, 0x00, 0x60], [0x11, 0x00, 0x68], [0x01, 0x10, 0x00], [0xED, 0xB0], [0x21, 0x10, 0x70], [0xE3], [0x2B], [0x34], [0xCB, 0x46], [0xCB, 0xC6]];
  const items = ['loop:'];
  for (let j = 0; j < 4; j++) items.push(...memOps(j));                                               // stock
  items.push(...setReg(SLOT + 2, 1), ...setReg(SLOT + 3, 2));
  for (let j = 0; j < 4; j++) items.push(...memOps(j));                                               // chunks 2 and 3 mapped
  // the I/O forms with chunks 2 and 3 mapped; the routine at $4020 (its D3 at $4026) is copied into the bank first
  const low = [0, 0, 0, 0, 0, 0, 0xD3, 0x2F, 0xC9];
  items.push(...low.flatMap((b, i) => [Z.ldA(b), Z.ldNNA(0x4020 + i)]));
  items.push(...setReg(0x35, 0).slice(0, 2));
  items.push(Z.ldA(0x35), Z.outNA(0x27));
  let j = 0;
  for (const f of gwIoForms(res)) items.push(pad(j++ & 3), ...f.map((x) => (x && x.call ? Z.call(0x4020) : x)));
  items.push(...setReg(SLOT + 2, 0xFF), ...setReg(SLOT + 3, 0xFF), Z.ldA(0), Z.outNA(0x27));
  return { items: [...items, { jp: 'loop' }], limit: 0x2000 };
}

// tests/memory-banks.tap: every bank marked through slot 5 and read back (the program of the lab's tests/added.mjs); the tape's code block is poked in and run, interrupts off
function banksProgram(m, H) {
  const { org, bytes } = tapCode(new URL('../../../tests/memory-banks.tap', import.meta.url));
  H.poke(m, org, bytes); H.poke(m, 0xFE00, [0x18, 0xFE]); H.poke(m, 0xFDF0, [0x00, 0xFE]);
  H.setState(m, { pc: org, sp: 0xFDF0, im: 1 });
  return m;
}

// f9-door16 / f9-tape0 (F9 mid review I3): slot 0 mapped (bank 5) and slot 1 stock. door16: a fetch at $3D00 is no door (JS homeIn(0b11) is false with chunk 0 mapped): the font's bytes run there.
// tape0: the tape door's conditions (store byte 0 = 1, $FF bit 7, $F4 = 1) are all true but exromHas is false with chunk 0 mapped: JP $0068 runs bank 5. 2 frames.
function doorProgram(m, name, H) {
  const { Z, assemble, poke, setState } = H, { setReg } = kit(H);
  const items = name === 'f9-door16'
    ? [...setReg(SLOT + 0, 5), Z.jp(0x3D00)]
    : [...setReg(0x33, 0), ...setReg(0x34, 1), ...setReg(SLOT + 0, 5), Z.ldA(0x80), Z.outNA(0xFF), Z.ldA(1), Z.outNA(0xF4), Z.jp(0x0068)];
  poke(m, 0x8000, assemble(0x8000, items).bytes); setState(m, { pc: 0x8000, sp: 0xFF00, im: 1 });
  return m;
}

// f9-dma-regs (F9 part 2): the DMA's registers and the checks of core/dma.js refused(), every case ends before anything moves (an error, or length 0): no hold, so the rows equal the JS F9 fit's.
// Each case writes the 12 descriptor bytes, goes, then reads $F1, the index, and bytes 12 to 15 (error, left). The first part reads the registers as reset leaves them.
// [source place, source, target place, target, length, byte 11]; the checks in order: error 1 (byte 11, places, target or source at or past the size), then error 2 (place 0 below $4000, a range past the size).
const DMA_CASES = [
  [0, 0x4000, 0, 0x8000, 0, 0],            // length 0: fine, nothing to move
  [0, 0x4000, 1, 0x0000, 0, 0],            // the same into place 1
  [4, 0x55, 0, 0x6000, 0, 0],              // a fill of length 0
  [0, 0x4000, 0, 0x8000, 0, 1],            // byte 11 not 0: error 1
  [0, 0x4000, 2, 0x0000, 0, 0],            // target place 2 (video): error 1
  [0, 0x4000, 3, 0x0000, 0, 0],            // place 3
  [0, 0x4000, 4, 0x0000, 0, 0],            // place 4 as a target
  [2, 0x4000, 0, 0x8000, 0, 0],            // source place 2
  [3, 0x4000, 0, 0x8000, 0, 0],            // source place 3
  [5, 0x4000, 0, 0x8000, 0, 0],            // source place 5
  [0, 0x4000, 0, 0x10000, 0, 0],           // target = size(0)
  [0, 0x4000, 1, 0x1C0000, 0, 0],          // target = size(1)
  [0, 0x4000, 1, 0x1BFFFF, 0, 0],          // the last byte of place 1: fine (length 0)
  [0, 0x10000, 0, 0x8000, 0, 0],           // source = size(0)
  [1, 0x1C0000, 0, 0x8000, 0, 0],          // source = size(1)
  [4, 0x1C0000, 0, 0x8000, 0, 0],          // a fill has no source range
  [0, 0x4000, 0, 0x3FFF, 5, 0],            // error 2: target below $4000
  [0, 0x3FFF, 0, 0x8000, 5, 0],            // error 2: source below $4000
  [0, 0x4000, 0, 0xFFF0, 0x11, 0],         // error 2: target + length = size + 1
  [0, 0x4000, 1, 0x1BFFF0, 0x11, 0],       // error 2 in place 1
  [0, 0xFFF0, 0, 0x8000, 0x11, 0],         // error 2: source + length past the size
  [1, 0x1BFFF0, 1, 0x4000, 0x11, 0],       // the same in place 1
  [4, 0x77, 0, 0xFFF0, 0x11, 0],           // a fill past the size
  [0, 0x4000, 2, 0x0000, 0x20000, 1],      // errors 1 and 2 at once: 1
  [0, 0x3000, 0, 0x2000, 5, 1],            // byte 11 and ranges: 1
  [0, 0x3000, 0, 0x2000, 5, 0],            // ranges only: 2
  [0, 0x4000, 1, 0x1C0000, 0x20, 0],       // target past the size and a length: 1
];
function dmaRegsProgram(m, H) {
  const { Z, assemble, poke, setState } = H, { sel, wr, rd, setReg, getReg } = kit(H);
  let n = 0; const res = () => Z.ldNNA(0xC000 + (n++));
  const items = ['loop:'];
  for (const r of [0xF0, 0xF1, 0xF2, 0xF4, 0xFF]) items.push(...getReg(r, res));
  // $F3 at the reset state: the 16 descriptor bytes (12 to 15 read the error and left, 0)
  items.push(...setReg(0xF2, 0), ...sel(0xF3)); for (let i = 0; i < 16; i++) items.push(...rd(), res());
  const le3 = (v) => [v & 255, (v >> 8) & 255, (v >> 16) & 255];
  for (const [sp, src, tp, tgt, len, kept] of DMA_CASES) {
    const d = [sp, ...le3(src), tp, ...le3(tgt), ...le3(len), kept];
    items.push(...setReg(0xF2, 0), ...sel(0xF3)); for (const b of d) items.push(...wr(b));
    items.push(...setReg(0xF1, 1), ...getReg(0xF1, res), ...getReg(0xF2, res), ...setReg(0xF2, 11), ...sel(0xF3)); for (let i = 0; i < 5; i++) items.push(...rd(), res());
  }
  // stop clears the error; the index wraps at 16; a write at index 12 to 15 is dropped (the index steps)
  items.push(...setReg(0xF2, 0), ...sel(0xF3), ...wr(0), ...wr(0), ...wr(0), ...wr(0), ...wr(0), ...wr(0), ...wr(0), ...wr(0), ...wr(0), ...wr(0), ...wr(0), ...wr(1));    // byte 11 = 1
  items.push(...setReg(0xF1, 1), ...getReg(0xF1, res), ...setReg(0xF2, 12), ...sel(0xF3), ...rd(), res());
  items.push(...setReg(0xF1, 0), ...getReg(0xF1, res), ...setReg(0xF2, 12), ...sel(0xF3), ...rd(), res());
  items.push(...setReg(0xF2, 0x1F), ...getReg(0xF2, res), ...setReg(0xF2, 12), ...sel(0xF3), ...wr(0x55), ...wr(0x66), ...wr(0x77), ...wr(0x88), ...getReg(0xF2, res), ...setReg(0xF2, 12), ...sel(0xF3));
  for (let i = 0; i < 4; i++) items.push(...rd(), res());
  items.push({ jp: 'loop' });
  const bytes = assemble(0x8000, items).bytes; if (bytes.length > 0x3000) throw new Error('f9-dma-regs: ' + bytes.length + ' bytes');
  poke(m, 0x8000, bytes); setState(m, { pc: 0x8000, sp: 0xFF00, im: 1 });
  return m;
}

// f9-dma-go (F9 part 2: the writer's stall rows, unit fpga-dma-stall; part 4 compares it with the HDL): copies of place 0 ($C000 to $E000) of 1, 2, 3, 5, 64, 4,096 and 6,000 bytes (two goes), a fill, and the status after each.
export const DMA_GO_LENGTHS = [1, 2, 3, 5, 64, 4096, 6000];
export const DMA_GO_GOES = [1, 1, 1, 1, 1, 1, 2];            // goes a length takes (a piece is 4,096 bytes)
function dmaGoProgram(m, H) {
  const { Z, assemble, poke, setState } = H, { sel, wr, setReg, getReg } = kit(H);
  let n = 0; const res = () => Z.ldNNA(0xB000 + (n++));
  const le3 = (v) => [v & 255, (v >> 8) & 255, (v >> 16) & 255];
  const items = [];
  DMA_GO_LENGTHS.forEach((len, k) => {
    items.push(...setReg(0xF2, 0), ...sel(0xF3)); for (const b of [0, ...le3(0xC000), 0, ...le3(0xE000), ...le3(len), 0]) items.push(...wr(b));
    for (let g = 0; g < DMA_GO_GOES[k]; g++) items.push(...setReg(0xF1, 1), ...getReg(0xF1, res));
  });
  items.push(...setReg(0xF2, 0), ...sel(0xF3)); for (const b of [4, 0x5A, 0, 0, 0, ...le3(0xE000), ...le3(300), 0]) items.push(...wr(b));      // a fill of 300 bytes with $5A
  items.push(...setReg(0xF1, 1), ...getReg(0xF1, res), 'idle:', { jp: 'idle' });
  poke(m, 0xC000, Uint8Array.from({ length: 6000 }, (_, i) => (i * 37 + 11 + (i >> 8) * 5) & 255));      // part 4b: a pattern to copy (the RAM was zero: the end RAM proved nothing)
  poke(m, 0x8000, assemble(0x8000, items).bytes); setState(m, { pc: 0x8000, sp: 0xFF00, im: 1 });
  return m;
}

// f9-dma-int / f9-dma-int2 (F9 part 4): goes of 4,096 bytes (place 0 $C000 to $E000) over many frames. int: interrupts enabled (IM 1), the request must last as machine.js keeps it when a go's stall crosses the frame end, and be taken after the go.
// int2: DI, a go, EI in the next instruction, a few NOPs, so that the request rose during the go's instruction is taken or lost as JS has it (a go in a later instruction does not extend it).
function dmaIntProgram(m, H, name) {
  const { Z, assemble, poke, setState } = H, { sel, wr, setReg } = kit(H);
  const le3 = (v) => [v & 255, (v >> 8) & 255, (v >> 16) & 255];
  const items = [...setReg(0xF2, 0), ...sel(0xF3)]; for (const b of [0, ...le3(0xC000), 0, ...le3(0xE000), ...le3(name === 'f9-dma-int' ? 4096 : 700), 0]) items.push(...wr(b));
  items.push('loop:');
  if (name === 'f9-dma-int') items.push(Z.ei, ...setReg(0xF1, 1), { jp: 'loop' });
  else items.push(Z.di, ...setReg(0xF1, 1), Z.ei, Z.nop, Z.nop, Z.nop, Z.nop, Z.nop, Z.nop, Z.nop, Z.nop, Z.nop, Z.nop, ...setReg(0xF1, 1), Z.di, { jp: 'loop' });
  poke(m, 0x8000, assemble(0x8000, items).bytes); setState(m, { pc: 0x8000, sp: 0xFF00, im: 1 });
  return m;
}

// ---- F9 part 4b: the movers' scenarios (table-driven: the program writes each descriptor with OTIR from a table and goes) ----

export const MV_FRAMES = { 'f9-mv-a': 4, 'f9-mv-b': 4, 'f9-mv-big': 4, 'f9-mv-ovl': 4, 'f9-mv-fill': 4, 'f9-mv-disp': 8, 'f9-mv-sweep': 30, 'f9-mv-cross': 4 };
const le3b = (v) => [v & 255, (v >> 8) & 255, (v >> 16) & 255];
const dsc = (sp, src, tp, tgt, len) => [sp, ...le3b(src), tp, ...le3b(tgt), ...le3b(len), 0];
const pat = (n, k = 0) => Uint8Array.from({ length: n }, (_, i) => (i * 37 + 11 + (i >> 8) * 5 + k) & 255);
// entries1: one go each; entries2: two goes each. The program, then 'idle'.
function mvProgram(m, H, entries1, entries2, pokes, at = 0x8000, tab = 0x8800) {
  const { Z, assemble, poke, setState } = H, { sel, wr, setReg } = kit(H);
  const t1 = tab, t2 = tab + entries1.length * 12;
  const items = [...(entries1.length ? [Z.ldHL(t1), [0x1E, entries1.length], 'l1:', ...setReg(0xF2, 0), ...sel(0xF3), Z.ldBn(12), Z.ldCn(0x2F), [0xED, 0xB3], ...sel(0xF1), ...wr(1), [0x1D], { jr: 'nz', to: 'l1' }] : []),
    ...(entries2.length ? [Z.ldHL(t2), [0x1E, entries2.length], 'l2:', ...setReg(0xF2, 0), ...sel(0xF3), Z.ldBn(12), Z.ldCn(0x2F), [0xED, 0xB3], ...sel(0xF1), ...wr(1), Z.outNA(0x2F), [0x1D], { jr: 'nz', to: 'l2' }] : []), 'idle:', { jp: 'idle' }];
  const { bytes } = assemble(at, items); if (bytes.length > 0x700) throw new Error('mv program ' + bytes.length);
  poke(m, at, bytes);
  poke(m, t1, entries1.flat()); poke(m, t2, entries2.flat());
  for (const [a, b] of pokes) poke(m, a, b);
  setState(m, { pc: at, sp: 0xFF00, im: 1 });
  return m;
}
const P1S = 0x30000;
function mvSmall(m, H, place1) {
  const PAT = 0xA000, LENS = [1, 2, 3, 5, 64], e1 = [dsc(0, PAT, 1, P1S, 0x200)];
  const ents = (srcP, srcBase, tgtP, tgtBase) => { let idx = 0; for (const n of LENS) for (let sa = 0; sa < 4; sa++) for (let ta = 0; ta < 4; ta++, idx++) e1.push(dsc(srcP, srcBase + sa + 8 * (idx % 8), tgtP, tgtBase + idx * 72 + ta, n)); };
  const e2 = [];
  if (!place1) { ents(0, PAT, 0, 0xB000); ents(1, P1S, 0, 0xC700); }
  else { ents(0, PAT, 1, 0x40000); ents(1, P1S, 1, 0x50000); e2.push(dsc(1, 0x40000, 0, 0xB000, 5760), dsc(1, 0x50000, 0, 0xC800, 5760)); }
  return mvProgram(m, H, e1, e2, [[PAT, pat(0x200)]]);
}
// f9-mv-short (F10 part 6): 250 short gos from the SDRAM to the display file (unaligned, 1 to 15 bytes: the refresh is deferred inside such a piece)
function mvShort(m, H) {
  const PAT = 0xA000, LENS = [1, 2, 3, 5, 9, 15], e1 = [];
  for (let i = 0; i < 250; i++) e1.push(dsc(0, PAT + (i * 5) % 64 + 1, 0, 0x4100 + i * 9 + (i % 3), LENS[i % 6]));
  return mvProgram(m, H, e1, [], [[PAT, pat(0x200)]], 0x8000, 0x8800);
}
// f9-mv-ref (F10 part 6): the same short go (3 bytes, SDRAM to SDRAM, unaligned) 200 times, the loop 481 T-states long: the refresh comes every 160 ticks (80 T-states at 4x, 40 at 2x, 20 at 1x), so the go moves
// L ticks against it each turn (80, 40 or 20 turns for a whole round): over the rounds the refresh falls before, inside and after the go's jobs.
function mvRef(m, H) {
  const { Z, assemble, poke, setState } = H, { sel, wr, setReg } = kit(H), TAB = 0x8800;
  const goCode = [Z.ldHL(TAB), ...setReg(0xF2, 0), ...sel(0xF3), Z.ldBn(12), Z.ldCn(0x2F), [0xED, 0xB3], ...sel(0xF1), ...wr(1)];
  const items = [[0x1E, 200], 'loop:', ...goCode, ...exactDelay(481 - 378 - 16, 'dl1'), [0x1D], { jr: 'nz', to: 'loop' }, 'idle:', { jp: 'idle' }];
  const { bytes } = assemble(0x8000, items); if (bytes.length > 0x700) throw new Error('mv ref ' + bytes.length);
  poke(m, 0x8000, bytes); poke(m, TAB, dsc(0, 0xA001, 0, 0xB001, 3)); poke(m, 0xA000, pat(0x20)); setState(m, { pc: 0x8000, sp: 0xFF00, im: 1 });
  return m;
}
function mvBig(m, H) {
  const S = 0x8800, e1 = [dsc(0, S + 1, 1, 0x40002, 4096), dsc(1, 0x40002, 1, 0x50003, 4096), dsc(1, 0x50003, 0, 0xB802, 4096), dsc(1, 0x40002, 0, 0xC900, 4096), dsc(0, S, 0, 0xE800, 4096)];
  const e2 = [dsc(0, S + 3, 0, 0xA001, 6000), dsc(0, S, 1, 0x60000, 6000), dsc(1, 0x60000, 0, 0xD000, 6000)];
  return mvProgram(m, H, e1, e2, [[S, pat(6016)]], 0x8000, 0x8200);
}
function mvOvl(m, H) {
  const PAT = 0xA000, D = [1, 2, 3, 4, 5, 7, 16, 33], e1 = [];
  let j = 0;
  for (const base of [0, 1, 2]) for (const d of D) for (const dir of [0, 1]) {
    const up = dir === 0, n = 256;
    if (base === 0) { const slot = 0xB000 + j * 0x180; e1.push(dsc(0, PAT, 0, slot, 288), up ? dsc(0, slot + d, 0, slot, n) : dsc(0, slot, 0, slot + d, n)); }
    else if (base === 1) { const slot = 0x80000 + j * 0x180; e1.push(dsc(0, PAT, 1, slot, 288), up ? dsc(1, slot + d, 1, slot, n) : dsc(1, slot, 1, slot + d, n), dsc(1, slot, 0, 0xE000 + (j - 16) * 0x140, 320)); }
    else { const slot = 0x4000 + (j - 32) * 0x180; e1.push(dsc(0, PAT, 0, slot, 288), up ? dsc(0, slot + d, 0, slot, n) : dsc(0, slot, 0, slot + d, n)); }
    j++;
  }
  return mvProgram(m, H, e1, [], [[PAT, pat(0x400)]], 0x8000, 0x8400);
}
function mvFill(m, H) {
  const LENS = [1, 2, 3, 5, 64, 300], e1 = [], e2 = [];
  let idx = 0;
  for (const n of LENS) for (let ta = 0; ta < 4; ta++, idx++) {
    const v = (idx * 29 + 7) & 255;
    e1.push(dsc(4, v, 0, 0xB000 + idx * 0x140 + ta, n), dsc(4, v ^ 0x55, 0, 0x4000 + idx * 0x140 + ta, n), dsc(4, v ^ 0xAA, 1, 0x80000 + idx * 0x140 + ta, n));
  }
  e2.push(dsc(1, 0x80000, 0, 0xD000, 7680));
  return mvProgram(m, H, e1, e2, [], 0x8000, 0x8200);
}
// f9-mv-cross (F9 end review): goes in place 0 whose source or target crosses $8000 inside one piece, where the movers change between the display RAM (port A) and the SDRAM: the first SDRAM word read
// ahead from $8000 while display bytes move (ts_dma_mv S_INIT), a down copy reading on below $8000, the display pacing after fast SDRAM bytes, a fill, place 1 to and from the edge, two goes down across it.
// The program sits at $E000 (above every target). Each go is compared by the end RAM ($4000-$FFFF) and the MVFLAGS (late 0, bad 0).
function mvCross(m, H) {
  const P = 0xA000, e1 = [
    dsc(0, P, 0, 0x7E00, 0x400),          // up, the target crosses (display, then SDRAM); lays a pattern over $7E00-$81FF
    dsc(0, 0x7F03, 0, 0xB001, 0x123),     // up, the source crosses (display, then the SDRAM word read ahead)
    dsc(0, 0x7FE1, 0, 0x7FF5, 64),        // down, both cross
    dsc(0, 0x7FC3, 0, 0x7F80, 200),       // up with overlap (target below source), both cross
    dsc(0, 0x7F00, 0, 0x8000, 0x180),     // down, the source crosses, the target all SDRAM
    dsc(0, 0x7F02, 1, 0x40001, 0x1FF),    // place 0 to 1, the source crosses
    dsc(1, 0x40001, 0, 0xC003, 0x1FF),    // and back (the end RAM shows it)
    dsc(1, 0x40001, 0, 0x7F11, 0x150),    // place 1 to 0, the target crosses
    dsc(4, 0x5A, 0, 0x7FF9, 20),          // a fill across
    dsc(0, 0x7F80, 0, 0x7FC3, 256),       // down, the target's SDRAM bytes first, then the display bytes at their times
    dsc(0, 0x7400, 0, 0xC400, 4096),      // 4,096 bytes, the source crosses at byte $C00
    dsc(0, P, 0, 0x7800, 4096)];          // 4,096 bytes, the target crosses at byte $800
  const e2 = [dsc(0, 0x7900, 0, 0x7A03, 6000)];   // two goes down, both cross
  return mvProgram(m, H, e1, e2, [[P, pat(0x1000, 3)]], 0xE000, 0xE800);
}
function mvDisp(m, H) {
  const { Z, assemble, poke, setState } = H, { sel, wr, setReg } = kit(H);
  const SCR = 0xC000, img = Uint8Array.from({ length: 6912 }, (_, i) => i < 6144 ? ((i * 13) ^ (i >> 5) ^ (i >> 8)) & 255 : ((i >> 2) * 7 + 3) & 255);
  const delay = (T) => { const c = Math.max(1, Math.round(T / 26)); return [Z.ldBC(c), 'd' + (delay.k = (delay.k ?? 0) + 1) + ':', [0x0B], [0x78], [0xB1], { jr: 'nz', to: 'd' + delay.k }]; };
  const cp = (d) => [...setReg(0xF2, 0), ...sel(0xF3), ...d.flatMap((b) => wr(b)), ...sel(0xF1), ...wr(1), Z.outNA(0x2F)];
  const items = [...delay(12000),
    ...cp(dsc(0, SCR, 0, 0x4000, 6912)), ...delay(20000),
    ...cp(dsc(0, 0x4000, 0, 0xD000, 6912)), ...delay(9000),
    ...cp(dsc(0, SCR + 0x300, 1, 0x20000, 6000)), ...cp(dsc(1, 0x20000, 0, 0x4000, 4096)), ...delay(30000),
    ...cp(dsc(0, 0x4020, 0, 0x4000, 6112)), ...cp(dsc(0, 0x4000, 0, 0x4020, 4096)), ...delay(11000),
    ...cp(dsc(4, 0x47, 0, 0x5800, 768)), ...cp(dsc(0, SCR, 0, 0x4005, 3000)),
    'idle:', { jp: 'idle' }];
  const { bytes } = assemble(0x8000, items); if (bytes.length > 0x800) throw new Error('mv disp ' + bytes.length);
  poke(m, 0x8000, bytes); poke(m, SCR, img); setState(m, { pc: 0x8000, sp: 0xFF00, im: 1 });
  return m;
}
// f9-mv-rb (F10 part 6): the next instruction reading the last display byte back. Gos of 1, 2, 3 and 5 bytes into the display file ($4000 on, unaligned source and target), each led by fillers of 0, 6, 7 and 13 T-states (none touches HL)
// so that t0 sits at every phase the speed's grid allows; right after the OUT an LD A,(HL) of the last byte and a store to $B000 on: the byte must be the new one (the display byte lands by then).
function mvReadBack(m, H) {
  const { Z, assemble, poke, setState } = H, { sel, wr, setReg } = kit(H), PAT = 0xA000, FILL = [[], [[0x03]], [[0x3E, 0]], [[0x3E, 0], [0x03]]];
  const items = []; let idx = 0;
  for (const n of [1, 2, 3, 5]) for (let v = 0; v < 4; v++, idx++) {
    const sa = (n + v) % 4, ta = (n * 3 + v + 1) % 4, tg = 0x4100 + idx * 16 + ta;
    items.push(...setReg(0xF2, 0), ...sel(0xF3), ...dsc(0, PAT + sa + idx * 8, 0, tg, n).flatMap((b) => wr(b)), Z.ldHL(tg + n - 1), ...sel(0xF1), ...FILL[v], ...wr(1), [0x7E], [0x32, idx, 0xB0]);
  }
  items.push('idle:', { jp: 'idle' });
  const { bytes } = assemble(0x8000, items); if (bytes.length > 0x800) throw new Error('mv rb ' + bytes.length);
  poke(m, 0x8000, bytes); poke(m, PAT, pat(0x200)); setState(m, { pc: 0x8000, sp: 0xFF00, im: 1 });
  return m;
}

// f9-dma-end (F10 part 6): 700-byte gos (DI, go, k NOPs, EI, 2 NOPs) in nine blocks of k = 28 to 36, the whole loop over and over: the frame end falls inside a hold in most frames, the request is paused for the hold
// and ends 255 or 256 ticks after it; the NOPs before the EI put the boundary that can accept the request at the tick the request ends (the instruction after the OUT starts at requestUntil, F10 brief 2.3).
function dmaEndProgram(m, H) {
  const { Z, assemble, poke, setState } = H, { sel, wr, setReg } = kit(H), le3 = (v) => [v & 255, (v >> 8) & 255, (v >> 16) & 255];
  const items = [...setReg(0xF2, 0), ...sel(0xF3)]; for (const b of [0, ...le3(0xC000), 0, ...le3(0xE000), ...le3(700), 0]) items.push(...wr(b));
  items.push('loop:');
  for (let k = 28; k <= 36; k++) items.push(Z.di, ...setReg(0xF1, 1), ...Array(k).fill(Z.nop), Z.ei, Z.nop, Z.nop);
  items.push({ jp: 'loop' });
  const { bytes } = assemble(0x8000, items); if (bytes.length > 0x700) throw new Error('dma end ' + bytes.length);
  poke(m, 0x8000, bytes); setState(m, { pc: 0x8000, sp: 0xFF00, im: 1 });
  return m;
}

export function mvSetup(name, m, H) {
  if (name === 'f9-mv-a') return mvSmall(m, H, false);
  if (name === 'f9-mv-b') return mvSmall(m, H, true);
  if (name === 'f9-mv-big') return mvBig(m, H);
  if (name === 'f9-mv-ref') return mvRef(m, H);
  if (name === 'f9-mv-short') return mvShort(m, H);
  if (name === 'f9-mv-ovl') return mvOvl(m, H);
  if (name === 'f9-mv-fill') return mvFill(m, H);
  if (name === 'f9-mv-disp') return mvDisp(m, H);
  if (name === 'f9-mv-sweep') return mvSweep(m, H);
  if (name === 'f9-mv-cross') return mvCross(m, H);
  return null;
}

// f9-mv-sweep (D-F9-3): ONE display byte ($4000, the first bitmap byte of the picture, white on black) is filled with $FF and $00 by a one-byte go once a frame; the go's period is a frame plus one T-state, so each frame the
// go lands 8 ticks later against the raster: over SWEEP.frames frames the write walks across the tick the picture reads that byte (a group of 4 pixels at x = 64..67). The HDL's writes are 24 ticks later than the JS's;
// the pictures differ only in the groups painted up to 16 ticks after a JS write (24 after the go's t0; JS writes at t0 + 8): the sweep shows that window and a one T-state later landing (D = 32) falls outside it.
const SWEEP_STEP = +(process.env.SWEEP_STEP ?? 1);
export const SWEEP = { frames: 28, lead: +(process.env.SWEEP_LEAD ?? 8615), period: 58688 + SWEEP_STEP, goT: 411 };
// T-states of a delay loop (BC counts down: 26 a turn, 21 the last, 10 the load) and nops/inc/ld fills so that a delay of exactly t T-states
function exactDelay(t, label) {
  for (let n = Math.floor((t - 5) / 26); n >= 1; n--) {
    let r = t - (26 * n + 5);
    for (let c7 = 0; c7 <= 3 && r - 7 * c7 >= 0; c7++) for (let c6 = 0; c6 <= 4 && r - 7 * c7 - 6 * c6 >= 0; c6++) if ((r - 7 * c7 - 6 * c6) % 4 === 0) {
      const c4 = (r - 7 * c7 - 6 * c6) / 4;
      return [[0x01, n & 255, n >> 8], label + ':', [0x0B], [0x78], [0xB1], { jr: 'nz', to: label }, ...Array(c4).fill([0x00]), ...Array(c6).fill([0x23]), ...Array(c7).fill([0x3E, 0])];
    }
  }
  throw new Error('delay ' + t);
}
function mvSweep(m, H) {
  const { Z, assemble, poke, setState } = H, { sel, wr, setReg } = kit(H), TAB = 0x8800;
  // per frame: the go (set up with an OTIR from TAB, then the value toggled), then a delay to the period
  const goCode = [Z.ldHL(TAB), ...setReg(0xF2, 0), ...sel(0xF3), Z.ldBn(12), Z.ldCn(0x2F), [0xED, 0xB3], ...sel(0xF1), ...wr(1),
    [0x3A, 0x01, 0x88], [0xEE, 0xFF], [0x32, 0x01, 0x88]];
  const goBytes = assemble(0x8000, goCode).bytes.length, sw = SWEEP;
  const items = [[0xF3], ...exactDelay(sw.lead, 'dl0'), [0x1E, sw.frames], 'loop:', ...goCode, ...exactDelay(sw.period - sw.goT, 'dl1'), [0x1D], { jr: 'nz', to: 'loop' }, 'idle:', { jp: 'idle' }];
  void goBytes;
  const { bytes } = assemble(0x8000, items); if (bytes.length > 0x700) throw new Error('mv sweep ' + bytes.length);
  poke(m, 0x8000, bytes); poke(m, TAB, [4, 0xFF, 0, 0, 0, 0, 0x40, 0, 1, 0, 0, 0]);
  poke(m, 0x5800, new Uint8Array(768).fill(0x07));
  setState(m, { pc: 0x8000, sp: 0xFF00, im: 1 });
  return m;
}
