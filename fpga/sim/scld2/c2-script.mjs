// Ours (connected stage C2, fpga/SCLD2_CONNECT_BRIEF.md 7), MIT. The scripted program of the connected SCLD 2: mode 4, palette, boxes, 64 letters, $81, $80, a copy, mode 1, mode 0. Used by the C2 bench
// (tests/fpga-scld2c.mjs join) and, run as Z80 code, by the machine bench (fpga/sim/trace/scenarios-scld2.mjs, C4).
"use strict";
import { builder, REG, QCODE, prng as prng2 } from './engine-seq.mjs';

export function c2Script() {
  const b = builder(), marks = [], lo = (v) => v & 255, hi = (v) => (v >> 8) & 255;
  const pats = (seed, n) => { const r = prng2(seed); return Array.from({ length: n }, () => Array.from({ length: 8 }, () => r.int(256))); };
  const mark = (n) => marks.push({ after: b.items.length, n });
  const letter = (col, row, pat, ink, paper, flags, gap = 60) => { b.params(16, [...pat, col & 255, row & 255, ink, paper, flags]); b.command(10, {}); b.R(REG.command, gap); };
  const ask = (c, x, y, n = 16) => { b.params(0, [lo(x), hi(x), lo(y), hi(y)]); b.command(QCODE[c], {}); b.W(REG.aindex, 0, 20); for (let i = 0; i < n; i++) b.R(REG.adata); b.R(REG.aindex); };
  const box = (x, y, w, h, p15 = 0) => { const p = new Uint8Array(16), w16 = (at, v) => { p[at] = lo(v); p[at + 1] = hi(v); }; w16(0, x); w16(2, y); w16(4, w); w16(6, h); p[15] = p15; b.params(0, Array.from(p)); b.command(4, {}); };
  const copy = (x, y, w, h, tx, ty) => { const p = new Uint8Array(16), w16 = (at, v) => { p[at] = lo(v); p[at + 1] = hi(v); }; w16(0, x); w16(2, y); w16(4, w); w16(6, h); w16(8, tx); w16(10, ty); b.params(0, Array.from(p)); b.command(5, {}); b.R(REG.command, 100); };
  const colour = (n, r, g, bl) => { b.W(0x42, n); b.W(0x43, r); b.W(0x43, g); b.W(0x43, bl); };
  b.setMode(4); b.winBytes(0, 6, [2, 7, 0]); b.selWin(0);
  colour(15, 255, 128, 0); colour(4, 10, 200, 30); colour(130, 1, 2, 3); colour(255, 255, 255, 255);
  b.W(0x42, 15); b.R(0x43); b.R(0x43); b.R(0x43); b.R(0x42);
  pats(11, 64).forEach((p, i) => letter(i, 3, p, 15, 4, 0, i === 63 ? 120 : 12));
  box(0, 16, 512, 32, 0); box(256, 16, 128, 32, 1);
  pats(12, 64).forEach((p, i) => letter(i, 3, p, 9, 5, 2, i === 63 ? 120 : 12));
  ask(13, 5, 5); ask(13, 63, 3); ask(12, 44, 40); ask(12, 511, 191);
  copy(0, 8, 200, 24, 100, 60); copy(300, 100, 100, 30, 10, 90);
  mark(1);
  colour(9, 200, 20, 90); colour(5, 0, 255, 255); b.W(0x42, 9); b.R(0x43);
  mark(2);
  b.setMode(1); b.selWin(0);
  pats(13, 32).forEach((p, i) => letter(i, 2, p, 5, 2, i & 2, 12));
  letter(3, 2, pats(14, 1)[0], 7, 1, 0x02); box(0, 8, 96, 40, 1); box(40, 20, 100, 30, 0);
  ask(13, 3, 2); ask(12, 9, 9);
  mark(3);
  b.setMode(0); b.selWin(0);
  box(8, 8, 40, 24, 1); letter(2, 5, pats(15, 1)[0], 3, 6, 0); ask(13, 2, 5);
  mark(4);
  return { items: b.items, cmds: b.cmds, windowsModel: b.m, view: { l: 0, t: 0 }, hand: 'c2 script', seed: 7, marks };
}
