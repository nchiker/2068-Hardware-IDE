// Ours, MIT. Sequences for the drawing commands (G2: the colour rule and command 4's operations and outline), for the engine bench against core/scld2.js version 3 (tests/fpga-scld2g.mjs).
// A sequence is engine-seq.mjs's: items the CPU does and the commands among them. Colours come from a small set, so that a cell's record is often the wanted one already.
"use strict";
import { builder, prng, geom, REG } from './engine-seq.mjs';      // FILL's sequence: fillSequence below

const COLOURS = [0, 1, 2, 7, 9, 15, 200];
const P15 = [2, 4, 6, 8, 10, 12, 16, 17, 18, 19, 20, 22, 24, 26, 3];
const lo = (v) => v & 255, hi = (v) => (v >> 8) & 255, two = (v) => [lo(v), hi(v)];

export function drawSequence(seed, { modes = [1, 2, 3, 4, 5, 6], perMode = 90 } = {}) {
  const r = prng(seed), b = builder(), { W, R, m } = b, count = new Map();
  const tag = (t) => count.set(t, (count.get(t) ?? 0) + 1);
  const colour = () => r.pick(COLOURS);
  const colours = () => {
    const win = m.win[m.regset];
    if (r.chance(0.6)) b.winBytes(win, 6, [colour(), colour(), r.pick([0, 0, 4, 8, 12, 1, 2, 3])]);
    b.params(26, [colour(), colour(), r.pick([0, 0, 1, 2, 3, 4, 8, 12, 0x10, 0x20, 0x34, 6]), colour(), colour(), r.pick([0, 4, 8, 12])]);
  };
  for (const mode of modes) {
    const g = geom(mode);
    b.selWin(0); b.setMode(mode); b.setSet(0);
    if (mode <= 2 && r.chance(0.5)) { W(REG.left, r.int(4)); W(REG.top, r.int(3)); }
    for (let k = r.int(3); k > 0; k--) b.winBytes(r.range(2, 7), 0, [r.int(g.cols), r.int(g.rows), r.range(1, 8), r.range(1, 6), 0, 0, 7, 0, 0]);
    b.winBytes(1, 0, [r.int(8), r.int(8), r.range(4, g.cols), r.range(4, g.rows), 0, 0, colour(), colour(), r.int(16)]);
    for (let i = 0; i < perMode; i++) {
      if (r.chance(0.15)) b.setSet(r.int(2));
      if (r.chance(0.15)) b.selWin(r.chance(0.6) ? 0 : r.chance(0.5) ? 1 : r.range(2, 7));
      if (r.chance(0.08)) b.setDrawn(r.int(2));
      if (r.chance(0.4)) colours();
      const kind = r.pick([4, 4, 4, 7, 7, 8, 1, 10]);
      const at = () => [r.range(-12, g.w + 8), r.range(-12, g.h + 8)];
      if (kind === 4) {
        const big = r.chance(0.08), [x, y] = r.chance(0.3) ? [r.int(12) * 8, r.int(10) * 8] : at();
        const w = r.chance(0.25) ? r.range(1, 8) * 8 : r.range(-2, big ? g.w : 60), h = r.chance(0.25) ? r.range(1, 5) * 8 : r.range(-2, big ? g.h : 40);
        const p15 = r.chance(0.1) ? r.int(64) : r.pick(P15);
        b.params(0, [...two(x), ...two(y), ...two(w), ...two(h)]); b.params(15, [p15]);
        tag(p15 & 0x1E ? 'box-op' + ((p15 >> 2) & 3) + (p15 & 16 ? '-outline' : '') + (p15 & 2 ? '-rule' : '') : 'box-plain');
        b.command(4, {});
      } else if (kind === 7 || kind === 8) {
        const [x, y] = at(), p15 = r.chance(0.7) ? 2 : 0;
        b.params(0, [...two(x), ...two(y)]);
        if (kind === 7) b.params(8, [...two(x + r.range(-50, 50)), ...two(y + r.range(-40, 40)), 0, 0, r.chance(0.2) ? 1 : 0, p15]);
        else b.params(15, [p15]);
        tag((kind === 7 ? 'line' : 'point') + (p15 ? '-rule' : ''));
        b.command(kind, {});
      } else if (kind === 1) { tag('clear'); b.command(1, {}); }
      else {
        b.params(16, [...Array.from({ length: 8 }, () => r.int(256)), r.int(g.cols), r.int(g.rows), colour(), colour(), r.pick([0, 1, 2, 4, 8, 12])]);
        tag('letter'); b.command(10, {});
      }
      if (r.chance(0.1)) R(REG.command, r.pick([12, 40, 400]));
    }
  }
  return { seq: { items: b.items, cmds: b.cmds, windowsModel: m, view: { l: 0, t: 0 }, seed, version: 3 }, count };
}

// Pictures for FILL (those of tests/scld2-draw.mjs, brief 5.5) in a 256-colour mode (2, 4 or 6): the picture is laid straight into video memory (open dots colour 0, walls colour 7), then one FILL
// from the brief's seed with rule B and the colour rule. stop: command 0 written that many clocks after command 12. The answer is read after it (the read waits for the end).
export const FILL_PICTURES = {
  blank: () => () => 0,
  'snake of columns': (w, h) => (x, y) => (x & 1) === 0 || y === (x & 2 ? 0 : h - 1),
  zigzag: (w, h) => (x, y) => {
    const band = y >> 2, r = y & 3, q = x & 3;
    if (r === 3) return band < (h >> 2) - 1 && x === (band & 1 ? 0 : w - 1);
    return q === 0 || q === 2 || (q === 1 ? r === 2 : r === 0) || x === w - 1;
  },
  comb: (w, h) => (x, y) => (x & 1) === 0 || y === h - 1,
  room: () => (x, y) => !(x % 40 === 20 && y > 40),            // a few walls (the lab test's stop picture)
};
const FILL_SEEDS = { blank: (w, h) => [w >> 1, h >> 1], zigzag: (w, h) => [w >> 1, (h >> 3) << 2] };
export function pictureSequence(mode, name, { stop = 0, fill = true } = {}) {
  const g = geom(mode), b = builder(), { W, R } = b, open = FILL_PICTURES[name](g.w, g.h), mem = new Uint8Array(524288);
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) mem[y * g.lb + x] = open(x, y) ? 0 : 7;
  b.selWin(0); b.setMode(mode); b.setSet(0);
  b.winBytes(0, 6, [2, 5, 4]);
  const [x, y] = (FILL_SEEDS[name] ?? (() => [0, 0]))(g.w, g.h);
  b.params(0, [...two(x), ...two(y)]); b.params(15, [34]);
  if (fill) {
    b.command(12, {});
    if (stop) { W(REG.command, 0, stop); }
    R(REG.adata);
  }
  return { seq: { items: b.items, cmds: b.cmds, windowsModel: b.m, view: { l: 0, t: 0 }, seed: 1, version: 3 }, mem };
}

// FILL (G3): scenes of boxes, lines and letters in every mode, then fills from random seeds with every option, on either picture, with cells covered by open windows; the answer is read (it waits).
export function fillSequence(seed, { modes = [1, 2, 3, 4, 5, 6], scenes = 3, fills = 4, big = [1, 2, 3, 4] } = {}) {
  const r = prng(seed ^ 0xF111), b = builder(), { W, R, m } = b, count = new Map();
  const tag = (t) => count.set(t, (count.get(t) ?? 0) + 1);
  const colour = () => r.pick(COLOURS);
  for (const mode of modes) {
    const g = geom(mode);
    b.selWin(0); b.setMode(mode); b.setSet(0);
    for (let s = 0; s < (big.includes(mode) ? scenes : 1); s++) {
      for (let n = 2; n < 8; n++) b.winBytes(n, 0, [0, 0, 0, 0]);
      b.setDrawn(r.int(2)); b.selWin(0);
      b.winBytes(0, 6, [colour(), 7, r.pick([0, 0, 4, 8])]);
      b.command(1, {});
      if (r.chance(0.5)) b.winBytes(r.range(2, 7), 0, [r.int(g.cols - 4), r.int(g.rows - 4), r.range(1, 8), r.range(1, 6), 0, 0, 7, 0, 0]);
      for (let k = r.range(3, 14); k > 0; k--) {
        b.selWin(0); b.winBytes(0, 6, [colour(), colour(), r.pick([0, 4, 8, 12])]);
        const x = r.int(g.w), y = r.int(g.h);
        if (r.chance(0.5)) { b.params(0, [...two(x), ...two(y), ...two(r.range(4, g.w / 2)), ...two(r.range(4, g.h / 2))]); b.params(15, [r.pick([16, 18, 0, 2])]); b.command(4, {}); }
        else { b.params(0, [...two(x), ...two(y)]); b.params(8, [...two(x + r.range(-200, 200)), ...two(y + r.range(-120, 120)), 0, 0, 0, r.pick([0, 2])]); b.command(7, {}); }
      }
      for (let k = r.range(1, 5); k > 0; k--) {        // circles (G4): every kind of radius, centres in and around the picture, with and without the colour rule
        b.selWin(r.chance(0.6) ? 0 : 1);
        b.winBytes(m.win[m.regset], 6, [colour(), colour(), r.pick([0, 4, 8, 12])]);
        const cx = r.chance(0.2) ? r.range(-300, g.w + 300) : r.int(g.w), cy = r.chance(0.2) ? r.range(-300, g.h + 300) : r.int(g.h);
        const rad = r.pick([-1, 0, 1, 2, 3, r.range(4, 40), r.range(4, 40), r.range(40, 200), r.range(200, 700)]);
        b.params(0, [...two(cx), ...two(cy), ...two(rad)]); b.params(15, [r.pick([0, 2, 2])]);
        tag('circle-m' + mode);
        b.command(14, {});
      }
      for (let f = 0; f < fills; f++) {
        if (r.chance(0.3)) b.setSet(r.int(2));
        b.selWin(r.chance(0.7) ? 0 : 1);
        b.winBytes(m.win[m.regset], 6, [colour(), colour(), r.pick([0, 4, 8, 12])]);
        b.params(26, [colour(), colour(), r.pick([0, 4, 8]), colour(), colour(), r.pick([0, 4])]);
        const x = r.chance(0.08) ? r.pick([-1, g.w, 2000]) : r.int(g.w), y = r.chance(0.08) ? r.pick([-3, g.h]) : r.int(g.h), p15 = r.pick([0, 1, 2, 3, 2, 32, 34, 33]);
        b.params(0, [...two(x), ...two(y)]); b.params(15, [p15]);
        tag('fill-m' + mode + '-' + p15);
        b.command(12, {});
        R(REG.adata); R(REG.aindex); R(REG.command);
        W(REG.aindex, 0);
      }
    }
  }
  return { seq: { items: b.items, cmds: b.cmds, windowsModel: m, view: { l: 0, t: 0 }, seed, version: 3 }, count };
}
