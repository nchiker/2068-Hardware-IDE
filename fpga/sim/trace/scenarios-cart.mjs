// Ours (cartridges, F-223), MIT. The scenarios of the cartridge compare: the lab with a cartridge inserted (core/memory.js insertCartridge) against the HDL with the same pages in bank 2.
//   cart-pages: a cartridge made here (DOCK and EXROM bank, ROM, writable RAM with and without data, absent pages) and a program at $E100/$C100 that, for every chunk in both banks, reads the page, writes at
//   both its ends and reads back, pages it out and reads what is under; then all of it again (a write stays in its own page), then runs a routine inside a DOCK page. Results from $9100 ($A100) up.
//   cart-real:<id>: a downloaded cartridge of tests/programs/manifest.mjs, from reset.
"use strict";

import { readFileSync } from 'node:fs';
import { parseDck } from '../../../core/tsrun/dock.js';
import { PROGRAMS } from '../../../tests/programs/manifest.mjs';
import { loadProgram } from '../../../tests/programs/files.mjs';

const PAGE = 0x2000, BLOCK = 0x60, ROUTINE = 0x10, RAN_AT = 0xA500, RAN = 0x99;
const lo = (v) => v & 255, hi = (v) => v >> 8;
// the page types of the two banks, chunks 0-7: 0 absent, 1 RAM, 2 ROM, 3 RAM with data
const DOCK = [2, 1, 0, 0, 2, 3, 0, 3], EXBANK = [1, 0, 2, 3, 0, 0, 2, 0];
const slotByte = (slot, o) => (o ^ (o >> 8) ^ (0x11 * slot + 0x23)) & 255;          // slot = {exrom, chunk}
const resAt = (i) => ((i >> 1 & 7) === 4 ? 0xA100 : 0x9100) + 16 * (i & 15) + (i >= 16 ? 0x200 : 0);
const codeAt = (i) => ((i >> 1 & 7) === 7 ? 0xC100 : 0xE100) + BLOCK * i;
const under = (c) => 0xC0 | c;
const EXECUTE = 32;                                                                 // the block that runs the routine in DOCK chunk 4
const backAt = codeAt(EXECUTE) + 9;                                                 // after LD A,n ; OUT ($F4),A ; LD A,n ; OUT ($FF),A ; JP (3 bytes) minus the order below

function pageData(slot) {
  const d = new Uint8Array(PAGE);
  for (let o = 0; o < PAGE; o++) d[o] = slotByte(slot, o);
  if (slot === 4) d.set([0x3E, RAN, 0x32, lo(RAN_AT), hi(RAN_AT), 0xC3, lo(backAt), hi(backAt)], ROUTINE);   // LD A,$99 ; LD ($A500),A ; JP back
  return d;
}
export function testCartridge() {
  const out = [];
  for (const [bank, kinds, base] of [[0, DOCK, 0], [254, EXBANK, 8]]) {
    out.push(bank, ...kinds);
    kinds.forEach((k, c) => { if (k >= 2) out.push(...pageData(base + c)); });
  }
  return Uint8Array.from(out);
}
export const cartridgeOf = (name) => {
  if (name === 'cart-own') return new Uint8Array(readFileSync(new URL('../../../demos/cart-test.dck', import.meta.url)));
  if (name.startsWith('cart-pages')) return testCartridge();
  const id = name.slice('cart-real:'.length).split('@')[0], entry = PROGRAMS.find((p) => p.id === id);
  if (!entry) throw new Error('no such cartridge: ' + id);
  return loadProgram(entry);
};

// What the board holds for a .DCK: bit {exrom, chunk} of on (the page is there) and of wr (writable), and the 16 pages of bank 2 from page 236. A HOME page is not this kind.
export function cartPages(bytes) {
  const parsed = parseDck(bytes);
  if (parsed.err !== null) throw new Error(parsed.err);
  let on = 0, wr = 0; const data = Buffer.alloc(16 * PAGE);
  for (const { bank, chunks } of parsed.blocks) {
    if (bank === 255) { if (chunks.some((c) => c.kind !== 0)) throw new Error('HOME pages: not this kind'); continue; }
    chunks.forEach(({ kind, data: d }, c) => {
      if (kind === 0) return;
      const slot = (bank === 254 ? 8 : 0) + c;
      on |= 1 << slot; wr = (kind === 1 || kind === 3) ? wr | (1 << slot) : wr & ~(1 << slot);
      data.set(d, slot * PAGE);
    });
  }
  return { on, wr, data };
}

export function cartSetup(name, m, { Z, cat, poke, setState }) {
  const bytes = cartridgeOf(name), error = m.insertCartridge(bytes);
  if (error !== null) throw new Error(name + ': ' + error);
  if (!name.startsWith('cart-pages')) return m;
  for (let i = 0; i < 32; i++) {
    const c = (i >> 1) & 7, mode = (i & 1) === 0 ? 1 : 0, base = c * PAGE, res = resAt(i), end = base + PAGE - 1, v = 0x40 + i;
    const code = cat(Z.ldA(mode << 7), Z.outNA(0xFF), Z.ldA(1 << c), Z.outNA(0xF4), Z.inAN(0xF4), Z.ldNNA(res), Z.inAN(0xFF), Z.ldNNA(res + 1),
      Z.ldHL(base), Z.ldDE(res + 2), Z.ldBC(8), Z.ldir, Z.ldA(v), Z.ldNNA(base), Z.ldNNA(end), Z.ldANN(base), Z.ldNNA(res + 10), Z.ldANN(end), Z.ldNNA(res + 14),
      Z.xorA, Z.outNA(0xF4), Z.ldANN(base), Z.ldNNA(res + 11), Z.inAN(0xF4), Z.ldNNA(res + 12), Z.inAN(0xFF), Z.ldNNA(res + 13), Z.xorA, Z.outNA(0xFF),
      Z.jp(codeAt(i + 1)));
    if (code.length > BLOCK) throw new Error('cart-pages block ' + i + ' is ' + code.length + ' bytes');
    poke(m, codeAt(i), code);
  }
  // the last block: DOCK chunk 4 shown, a jump into it, and back to stop
  const enter = cat(Z.ldA(1 << 4), Z.outNA(0xF4), Z.jp(4 * PAGE + ROUTINE));
  poke(m, codeAt(EXECUTE), enter);
  if (codeAt(EXECUTE) + enter.length > backAt) throw new Error('cart-pages: the way back overlaps the way in');
  poke(m, backAt, cat(Z.xorA, Z.outNA(0xF4), Z.jrSelf));
  for (let c = 2; c < 8; c++) poke(m, c * PAGE, [under(c)]);
  setState(m, { pc: codeAt(0), sp: 0xFF00, im: 1 });
  return m;
}

// What the results must be, worked out from the cartridge alone: [] when all is as expected. ram: indexed by CPU address.
export function cartProblems(ram, exRom, homeRom) {
  const bad = [], pages = Array.from({ length: 16 }, (_, s) => { const k = s < 8 ? DOCK[s] : EXBANK[s - 8]; return k === 0 ? null : { writable: k !== 2, d: k === 1 ? new Uint8Array(PAGE) : pageData(s) }; });
  for (let i = 0; i < 32; i++) {
    const c = (i >> 1) & 7, exrom = (i & 1) === 0, p = pages[(exrom ? 8 : 0) + c], res = resAt(i), v = 0x40 + i;
    const see = (o) => (p ? p.d[o] : exrom ? exRom[o] : 0xFF);
    const before = Array.from({ length: 8 }, (_, o) => see(o));
    if (p && p.writable) { p.d[0] = v; p.d[PAGE - 1] = v; }
    const want = [1 << c, exrom ? 0x80 : 0, ...before, see(0), c < 2 ? homeRom[c * PAGE] : under(c), 0, exrom ? 0x80 : 0, see(PAGE - 1)];
    const got = Array.from(ram.subarray(res, res + 15));
    if (got.join() !== want.join()) bad.push('block ' + i + ' (chunk ' + c + (exrom ? ' EXROM' : ' DOCK') + '): ' + got.map((x) => x.toString(16)).join(' ') + ', wanted ' + want.map((x) => x.toString(16)).join(' '));
  }
  if (ram[RAN_AT] !== RAN) bad.push('the routine in the DOCK page did not run');
  return bad;
}
