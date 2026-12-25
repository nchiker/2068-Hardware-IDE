// Ours, MIT. Sequences for the drawing commands (G2: the colour rule and command 4's operations and outline), for the engine bench against core/scld2.js version 3 (tests/fpga-scld2g.mjs).
// A sequence is engine-seq.mjs's: items the CPU does and the commands among them. Colours come from a small set, so that a cell's record is often the wanted one already.
"use strict";
import { builder, prng, geom, REG } from './engine-seq.mjs';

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
