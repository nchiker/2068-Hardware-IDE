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

export const F9_SCENARIOS = ['f9-regs', 'f9-cmd', 'f9-contend', 'f9-banks', ...Array.from({ length: 8 }, (_, c) => 'f9-slot' + c)];

export function f9Setup(name, H) {
  const { f9Machine, Z, assemble, poke, setState, counted } = H;
  const m = counted(f9Machine('classic-f9', {}));
  if (name === 'f9-banks') return banksProgram(m, H);
  const slotM = /^f9-slot([0-7])$/.exec(name);
  const at = slotM && +slotM[1] === 4 ? 0xE000 : 0x8000;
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
  // slot 1 mapped with the command bank NOT shown and $F4 = 2 (DOCK/EXROM chunk 1 under the slot): the door at $25C8 (CAT word door) cannot fire either: read it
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
