// Ours (engine core measurement, fpga/ENGINE_BRIEF.md section 6), MIT. The sequence generator: a seeded list of CPU accesses to the SCLD 2 registers the front has
// ($41 $47 $4A $50-$59), with the gap before each access, and hand cases. An item is { op: 'W' | 'R', reg, val, gap, tag? }: gap is the clocks from the clock the
// previous access was PERFORMED to the clock this one is presented (never under 12; 160 after a mode write: the front's window sweep is never seen).
// Every class of work the brief's part 0 lists is produced here and counted from the PARAMETERS written (classify), never from the reference's internals.
"use strict";

export const MODES = [null,
  { id: 1, w: 256, h: 192, c256: false, lb: 128, cols: 32, rows: 24 }, { id: 2, w: 256, h: 192, c256: true, lb: 256, cols: 32, rows: 24 },
  { id: 3, w: 512, h: 192, c256: false, lb: 256, cols: 64, rows: 24 }, { id: 4, w: 512, h: 192, c256: true, lb: 512, cols: 64, rows: 24 },
  { id: 5, w: 512, h: 384, c256: false, lb: 256, cols: 64, rows: 48 }, { id: 6, w: 512, h: 384, c256: true, lb: 512, cols: 64, rows: 48 }];
export const geom = (mode) => MODES[mode || 1];
export const REG = { mode: 0x41, drawn: 0x47, regset: 0x4A, pindex: 0x50, pdata: 0x51, command: 0x52, window: 0x53, rindex: 0x54, rdata: 0x55, aindex: 0x56, adata: 0x57, left: 0x58, top: 0x59 };
export const CMD = { stop: 0, clear: 1, scroll: 2, cursorLetter: 3, box: 4, copy: 5, copyKeyed: 6, line: 7, point: 8, letter: 10, grab: 11, point_q: 0x80, cell_q: 0x81, screen_q: 0x82 };
export const QCODE = { 12: 0x80, 13: 0x81, 14: 0x82 };           // a question's number in the sequence (cmd 12-14, as the front numbers them) and the byte written to $52
export const MIN_GAP = 12, MODE_GAP = 160;

export function prng(seed) {                                  // mulberry32
  let s = seed >>> 0;
  const next = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { next, int: (n) => Math.floor(next() * n), range: (a, b) => a + Math.floor(next() * (b - a + 1)), pick: (arr) => arr[Math.floor(next() * arr.length)], chance: (p) => next() < p };
}
const lo = (v) => v & 255, hi = (v) => (v >> 8) & 255;
const s16 = (v) => ((v & 0xFFFF) << 16) >> 16;

// A sequence builder with a model of what the registers hold (just enough to write what a command needs and to classify it).
export function builder() {
  const items = [], cmds = [];
  const m = { mode: 0, regset: 0, drawn: 0, win: [0, 0], windows: Array.from({ length: 8 }, () => new Uint8Array(16)), params: [new Uint8Array(32), new Uint8Array(32)], pidx: [0, 0], ridx: 0 };
  let nextGap = MIN_GAP;
  const emit = (op, reg, val, gap, tag) => { items.push({ op, reg, val, gap: gap ?? nextGap, ...(tag ? { tag } : {}) }); nextGap = MIN_GAP; return items.length - 1; };
  const W = (reg, val, gap, tag) => emit('W', reg, val & 255, gap, tag);
  const R = (reg, gap, tag) => emit('R', reg, 0, gap, tag);
  const resetWindows = (mode) => { const g = geom(mode); m.windows.forEach((w, n) => { w.fill(0); w[2] = n < 2 ? g.cols : 0; w[3] = n < 2 ? g.rows : 0; w[7] = 7; }); };
  resetWindows(0);
  const api = {
    items, cmds, m, W, R,
    gapNext(g) { nextGap = Math.max(nextGap, g); },
    setMode(v) { W(REG.mode, v); m.mode = v >= 1 && v <= 6 ? v : 0; m.drawn = 0; resetWindows(m.mode); nextGap = MODE_GAP; },
    setSet(s) { W(REG.regset, s); m.regset = s & 1; },
    setDrawn(d) { W(REG.drawn, d); m.drawn = d & 1; },
    selWin(n) { W(REG.window, n); m.win[m.regset] = n & 7; },
    // parameters from index `at`, one $50 write and consecutive $51 writes
    params(at, vals) { W(REG.pindex, at); vals.forEach((v, i) => { W(REG.pdata, v); m.params[m.regset][(at + i) & 31] = v & 255; }); },
    // window record bytes of window n from index `at` ($53 changes the current set's window)
    winBytes(n, at, vals) { api.selWin(n); W(REG.rindex, at); vals.forEach((v, i) => { W(REG.rdata, v); m.windows[n][(at + i) & 15] = v & 255; }); },
    command(c, desc) { const i = W(REG.command, c); cmds.push({ item: i, cmd: c, mode: m.mode, set: m.regset, win: m.win[m.regset], drawn: m.drawn, ...desc }); return i; },
  };
  return api;
}

// ---- the classes (counted from the parameters) ----
// cmd descriptor fields: x y w h tx ty (copy/box), p13 (rows), p14, p15, line ends in x0 y0 x1 y1, area, set, win, drawn, mode, covered (cells under open windows).
export function windowBox(b, mode, win, set, view, covered) {                          // the box of the JS windowBox(), from the model
  const g = geom(mode), w = b.windows[win];
  if (win === 0) return mode === 1 || mode === 2 ? { left: view.l * 8, top: view.t * 8, width: g.w - view.l * 8, height: g.h - view.t * 8, clipped: true } : { left: 0, top: 0, width: g.w, height: g.h, clipped: true };
  return { left: w[0] * 8, top: w[1] * 8, width: Math.max(0, Math.min(w[2], g.cols - w[0])) * 8, height: Math.max(0, Math.min(w[3], g.rows - w[1])) * 8, clipped: false };
}
export function coveredMap(windows, mode) {
  const g = geom(mode), cov = new Uint8Array(g.cols * g.rows);
  for (let n = 2; n < 8; n++) { const w = windows[n]; for (let r = w[1]; r < Math.min(g.rows, w[1] + w[3]); r++) for (let c = w[0]; c < Math.min(g.cols, w[0] + w[2]); c++) cov[r * g.cols + c] = 1; }
  return cov;
}
// which way a stock-rule line ends, by a walk of its own (x: left the area sideways, y: above or below, end: ran to its end)
function lineStops(d, box) {
  const lines = d.area, height = lines && lines < box.height ? lines : box.height;
  let x = d.x0, y = d.y0; const dx = d.x1 - x, dy = d.y1 - y, across = Math.abs(dx), down = Math.abs(dy), sx = Math.sign(dx), sy = Math.sign(dy), flat = across >= down;
  const long = flat ? across : down, short = flat ? down : across; let sum = long >> 1;
  for (let i = 0; i < long; i++) {
    sum += short; let nx = x, ny = y;
    if (sum >= long) { sum -= long; nx += sx; ny += sy; } else if (flat) nx += sx; else ny += sy;
    if (nx < 0 || nx >= box.width) return 'x';
    if (ny < 0 || ny >= height) return 'y';
    x = nx; y = ny;
  }
  return 'end';
}
export function classify(d, b, view) {
  const g = geom(d.mode), tags = [], box = windowBox(b, d.mode, d.win, d.set, view), cov = d.cov;
  tags.push(`cmd${d.cmd}-m${d.mode}`);
  if (d.cmd === 10) { const lf = d.p28; tags.push('letter'); if (lf & 2) tags.push('letter-over'); if (lf & 1) tags.push('letter-inverse'); if (lf & 0x30) tags.push('letter-keep'); if (d.letterCovered) tags.push('letter-covered'); if (d.letterOut) tags.push('letter-out'); return tags; }
  if (d.cmd === 3) { tags.push('cursor-' + d.cur); return tags; }
  if (d.cmd === 6) { tags.push('keyed'); if (d.keyed256) tags.push('keyed-256'); return tags; }
  if (d.cmd === 14) { tags.push('screen-q'); return tags; }
  if (d.cmd === 11) { tags.push('grab'); if (d.grabEdge) tags.push('grab-edge'); return tags; }
  if (d.cmd === 12) { tags.push('point-q'); if (d.qOut) tags.push('point-q-out'); return tags; }
  if (d.cmd === 13) { tags.push('cell-q'); if (d.qOut) tags.push('cell-q-out'); return tags; }
  const basic = d.win === 0 && d.mode >= 3 && d.set === 1;
  const fills = d.cmd === 1 || d.cmd === 4 || d.cmd === 2;
  let X = d.x, Y = d.y, Wd = d.w, Ht = d.h;
  if (d.cmd === 1) { X = 0; Y = 0; Wd = box.width; Ht = box.height; }
  if (d.cmd === 4 || d.cmd === 1) {
    const from = Math.max(0, X), to = Math.min(box.width, X + Wd), y0 = Math.max(0, Y), y1 = Math.min(box.height, Y + Ht);
    if (!g.c256 && to > from && y1 > y0) { if ((box.left + from) & 1) tags.push('odd-first'); if ((box.left + to) & 1) tags.push('odd-last'); }
    if (to > from && y1 > y0 && box.clipped && cov) {                               // a covered cell inside the box
      let hit = false; for (let py = y0; py < y1 && !hit; py += 8) for (let px = from; px < to && !hit; px += 8) if (cov[((box.top + py) >> 3) * g.cols + ((box.left + px) >> 3)]) hit = true;
      if (hit) tags.push('covered-clip');
    }
    if (!((X | Y | Wd | Ht) & 7) && Wd > 0 && Ht > 0) tags.push('rec-fill');
  }
  if (d.cmd === 5) {
    const x0 = Math.max(0, -d.x, -d.tx), x1 = Math.min(d.w, box.width - d.x, box.width - d.tx), y0 = Math.max(0, -d.y, -d.ty), y1 = Math.min(d.h, box.height - d.y, box.height - d.ty);
    const live = x1 > x0 && y1 > y0, per = g.c256 ? 1 : 2, whole = per === 1 || !(((d.x + x0) | (d.tx + x0) | (x1 - x0)) & 1);
    const fromOther = (d.p14 & 0x80) !== 0 && (d.p14 & 1) !== d.drawn;
    if (live && !fromOther) {
      if (whole) {
        if (d.ty === d.y && d.tx < d.x) tags.push('copy-fwd-same'); if (d.ty === d.y && d.tx > d.x) tags.push('copy-back-same');
        if (d.ty < d.y) tags.push('copy-up'); if (d.ty > d.y) tags.push('copy-down');
        if (box.clipped && cov && cov.some((v) => v)) tags.push('covered-copy');
        if (((d.x + x0) & 1 || (d.tx + x0) & 1) && g.c256) tags.push('copy-odd');
      } else tags.push('copy-pixel');
    }
    if (live && fromOther) tags.push('copy-from');
    if (!((d.x | d.y | d.w | d.h | d.tx | d.ty) & 7) && d.w >= 8 && d.h >= 8) tags.push('rec-copy');
  }
  if (d.cmd === 2) {
    if (d.p13 >= box.height >> 3) tags.push('scroll-rows>=cells');
    // a covered cell inside the scrolled box (Engine 2 end review I6: without this tag a covered scroll counted as "other" in the unit's late split)
    if (box.clipped && cov) { let hit = false; for (let py = 0; py < box.height && !hit; py += 8) for (let px = 0; px < box.width && !hit; px += 8) if (cov[((box.top + py) >> 3) * g.cols + ((box.left + px) >> 3)]) hit = true; if (hit) tags.push('covered-scroll'); }
  }
  if (d.cmd === 7) {
    const flags = basic ? d.p28 : d.wflags;
    if (d.p14 & 1) { const st = lineStops(d, box); tags.push('line-stop-' + st); }
    if (d.area) tags.push('line-area');
    if (flags & 2) tags.push('line-over'); if (flags & 1) tags.push('line-inverse'); if (basic && (d.p28 & 0x30)) tags.push('line-keep');
  }
  return tags;
}

// JS cursorLetter's way through, from the window record (w: its 16 bytes) and the mode's shape: refused, wrap-full, full, scroll, wrap or draw
export function cursorCase(w, win, g) {
  const cols = Math.min(w[2], g.cols - w[0]), rows = Math.min(w[3], g.rows - w[1]);
  if (win < 2 || cols <= 0 || rows <= 0) return 'refused';
  const wrap = w[4] >= cols, row = wrap ? (w[5] + 1) & 255 : w[5];     // the window record is bytes: row 255 plus a wrap is row 0
  if (row >= rows) return (w[8] & 0x10) ? 'scroll' : 'full';
  return wrap ? 'wrap' : 'draw';
}

// ---- the random sequence ----
export function generate(seed, opts = {}) {
  const r = prng(seed), b = builder(), { W, R, m } = b;
  // r2: the mid-step review's additions (stops, mode writes while the engine is busy) draw from their own stream, so r's sequence is the same as before them
  const r2 = prng(seed ^ 0x2F0E);
  const perMode = opts.perMode ?? 150, modes = opts.modes ?? [1, 2, 3, 4, 5, 6], kinds = opts.kinds ?? null;       // kinds: a set of command numbers to use (null: all)
  const view = { l: 0, t: 0 };
  const allowed = (c) => !kinds || kinds.includes(c);
  const rd = (n) => r.int(n);
  // Engine 2 M4 (opts.m4: the new kinds to use, from 3 6 10 11 12 13 14): they draw from r3 only, so with the option off the default sequences are byte-identical
  const m4 = opts.m4 ?? null, r3 = prng(seed ^ 0x4D34);
  // mode 0: refusals
  b.setMode(0);
  for (const c of [1, 2, 4, 5, 7, 8, 0, 4]) { b.params(0, [0, 0, 0, 0, 8, 0, 8, 0]); b.command(c, { refused: true, cmd: c }); R(REG.command, rd(3) ? 12 : 60); }
  R(REG.mode); R(REG.drawn); R(REG.pindex); R(REG.window); R(REG.aindex);
  const coords = (g, lim) => ({ x: r.range(-40, g.w + 40), y: r.range(-40, g.h + 40), w: r.range(-40, g.w + 40), h: r.range(-40, g.h + 40) });
  for (const mode of modes) {
    const g = geom(mode);
    // half the time settle the engine first (a $53 write waits for it); else the mode write may come while the engine is busy: in the reference it never waits and
    // ends busy; in the RTL it waits while run is high (the bench's "mode during run") and clears the debt
    if (r2.chance(0.5)) b.selWin(m.win[m.regset]);
    b.setMode(mode);
    view.l = view.t = 0;
    if (mode <= 2 && r.chance(0.7)) { view.l = rd(32); view.t = rd(24); if (r.chance(0.2)) { view.l = 0; } W(REG.left, view.l); W(REG.top, view.t); }
    // windows 2-7 opened at random cells (0 to 3 of them); some cut (w[0] + w[2] > cols) and some with w[0] >= cols (width 0)
    const nwin = rd(4);
    for (let k = 0; k < nwin; k++) {
      const n = r.range(2, 7), w0 = r.chance(0.1) ? g.cols + rd(4) : rd(g.cols), w1 = rd(g.rows), w2 = r.chance(0.25) ? g.cols - w0 + r.range(1, 6) : r.range(1, Math.min(10, g.cols)), w3 = r.range(1, 10);
      const wv = [w0, w1, w2, w3, rd(4), rd(5), rd(256), rd(256), rd(32)];
      if (opts.windows !== false) b.winBytes(n, 0, wv);                // Engine 2 M2 (windows: false): the draws happen, windows 2 to 7 stay closed
    }
    if (r.chance(0.5)) { const n = 1; b.winBytes(n, 0, [rd(g.cols), rd(g.rows), r.range(0, g.cols), r.range(0, g.rows), rd(3), rd(3), rd(256), rd(256), rd(16)]); }
    for (const n of [0, 1]) b.winBytes(n, 6, [rd(256), rd(256), rd(16)]);
    b.selWin(0);
    if (r.chance(0.5)) b.setSet(0);
    for (let i = 0; i < perMode; i++) step(mode, g);
  }
  // one step: maybe change the set, window, colours and the drawn picture, then write the parameters and the command
  function m4step(mode, g) {
    const c = r3.pick(m4), win = m.win[m.regset], cov = coveredMap(m.windows, mode), set = m.regset;
    if (r3.chance(0.1)) b.setSet(m.regset ^ 1);
    if (r3.chance(0.3)) b.selWin(r3.chance(0.7) ? 0 : r3.int(8));
    if (r3.chance(0.1)) b.setDrawn(m.drawn ^ 1);
    if (c === 3 && r3.chance(0.95)) {
      const open = [2, 3, 4, 5, 6, 7].filter((n) => m.windows[n][2] > 0 && m.windows[n][3] > 0 && m.windows[n][0] < g.cols && m.windows[n][1] < g.rows);
      b.selWin(open.length && r3.chance(0.85) ? r3.pick(open) : r3.chance(0.8) ? r3.range(2, 7) : r3.int(2));
    }
    const win2 = m.win[m.regset], wbox = windowBox(m, mode, win2, m.regset, view);
    const common = { cov, set: m.regset, win: win2, drawn: m.drawn, windowsAt: m.windows.map((w) => Uint8Array.from(w)) };
    const inside = (lim, step8) => (r3.chance(0.8) ? r3.range(0, Math.max(0, Math.ceil(lim / step8) - 1)) : r3.range(-3, Math.ceil(lim / step8) + 3));
    const d = { ...common, cmd: c, mode, view: { ...view } };
    let byte = c;
    if (c === 10) {
      const col = inside(wbox.width, 8), row = inside(wbox.height, 8), pat = Array.from({ length: 8 }, () => r3.int(256)), flags = r3.chance(0.3) ? r3.int(64) : r3.pick([0, 1, 2, 3, 4, 8, 12, 0x10, 0x20, 0x30, 0x1C, 0x2E]);
      b.params(16, [...pat, col & 255, row & 255, r3.int(256), r3.int(256), flags]);
      Object.assign(d, { p28: flags & 0x3F, col: col & 255, row: row & 255 });
    } else if (c === 3) {
      const wr = m.windows[win2], wc = Math.max(0, Math.min(wr[2], g.cols - wr[0])), wrw = Math.max(0, Math.min(wr[3], g.rows - wr[1]));
      if (r3.chance(0.7)) b.winBytes(win2, 4, [r3.chance(0.3) ? wc + r3.int(2) : r3.int(Math.max(1, wc)), r3.chance(0.35) ? wrw + r3.int(3) : r3.int(Math.max(1, wrw))]);
      if (r3.chance(0.5)) b.winBytes(win2, 8, [r3.chance(0.5) ? 0x10 | r3.int(16) : r3.int(16)]);
      b.params(16, Array.from({ length: 8 }, () => r3.int(256)));
      Object.assign(d, { cur: cursorCase(m.windows[win2], win2, g), win: win2 });
    } else if (c === 6) {
      const span = { w: Math.max(wbox.width, 8), h: Math.max(wbox.height, 8) }, pr = new Uint8Array(16), put = (at, v) => { pr[at] = lo(v); pr[at + 1] = hi(v); };
      const x = r3.range(-6, span.w - 4), y = r3.range(-6, span.h - 4), w = r3.range(1, Math.min(span.w, 48)), h = r3.range(1, Math.min(span.h, 20));
      const tx = r3.chance(0.5) ? x + r3.range(-9, 9) : r3.range(-6, span.w), ty = r3.chance(0.5) ? y + r3.range(-5, 5) : r3.range(-6, span.h);
      put(0, x); put(2, y); put(4, w); put(6, h); put(8, tx); put(10, ty); pr[12] = r3.int(256); pr[14] = r3.chance(0.25) ? 0x80 | r3.int(2) : 0;
      b.params(0, Array.from(pr));
      Object.assign(d, { x, y, w, h, tx, ty, p14: pr[14], keyed256: geom(mode).c256 });
    } else if (c === 14) {
      byte = QCODE[14];
    } else if (c === 12 || c === 13) {
      const q = c === 13 ? 8 : 1, x = inside(wbox.width, q), y = inside(wbox.height, q), pr = new Uint8Array(4);
      pr[0] = lo(x); pr[1] = hi(x); pr[2] = lo(y); pr[3] = hi(y);
      b.params(0, Array.from(pr));
      const out = x < 0 || y < 0 || x * q >= wbox.width || y * q >= wbox.height;
      Object.assign(d, { qx: x, qy: y, qOut: out }); byte = QCODE[c];
    } else if (c === 11) {
      const gw = geom(mode), x = r3.chance(0.75) ? r3.range(-20, gw.w + 4) : r3.range(0, gw.w - 16), y = r3.chance(0.75) ? r3.range(-20, gw.h + 4) : r3.range(0, gw.h - 16), pr = new Uint8Array(9);
      pr[0] = lo(x); pr[1] = hi(x); pr[2] = lo(y); pr[3] = hi(y); pr[8] = r3.int(256);
      b.params(0, Array.from(pr));
      Object.assign(d, { gx: x, gy: y, grabEdge: x < 0 || y < 0 || x + 16 > gw.w || y + 16 > gw.h });
    } else throw new Error('engine-seq: kind ' + c + ' has no generator yet');
    d.p28 = d.p28 ?? 0;
    const ci = b.command(byte, d);
    if (c === 14) { b.W(REG.aindex, 0, 20); for (let i = 0; i < 12; i++) R(REG.adata); R(REG.aindex); R(REG.command); }
    else if (c === 3) { b.R(REG.command, r3.pick([0, 12, 12, 30, 90])); if (r3.chance(0.3)) { b.W(REG.rindex, 4); b.R(REG.rdata); b.R(REG.rdata); } }
    else if (c === 12 || c === 13) { b.W(REG.aindex, 0, 20); for (let i = 0; i < 16; i++) R(REG.adata); R(REG.aindex); R(REG.command); }
    else if (r3.chance(0.3)) R(REG.command, r3.chance(0.5) ? 12 : r3.range(12, 400));
    b.cmds[b.cmds.length - 1] = d; d.item = ci; d.cmdNo = c;
  }
  function step(mode, g) {
    if (m4 && r3.chance(opts.m4rate ?? 0.5)) { m4step(mode, g); return; }
    if (r.chance(0.1)) b.setSet(m.regset ^ 1);
    if (r.chance(0.3)) b.selWin(r.chance(0.8) ? 0 : r.int(8));
    if (r.chance(0.1)) b.setDrawn(m.drawn ^ 1);
    if (r.chance(0.15)) { const n = r.int(8); b.winBytes(n, 6, [rd(256), rd(256), r.chance(0.5) ? rd(16) : rd(32)]); }
    if (r.chance(0.4)) { const keep = r.chance(0.6) ? (rd(4) << 4) : 0; const set = m.regset; m.regset = 1; b.W(REG.regset, 1); b.params(26, [rd(256), rd(256), rd(16) | keep, rd(256), rd(256), rd(16)]); m.regset = set; b.W(REG.regset, set); }
    let c = r.pick([4, 4, 4, 1, 2, 2, 5, 5, 5, 5, 7, 7, 8, 8]);
    if (!allowed(c)) c = kinds[rd(kinds.length)];
    const win = m.win[m.regset], cov = coveredMap(m.windows, mode), set = m.regset;
    const common = { cov, set, win, drawn: m.drawn, windowsAt: m.windows.map((w) => Uint8Array.from(w)) };
    const p = new Uint8Array(16), put16 = (at, v) => { p[at] = lo(v); p[at + 1] = hi(v); };
    const align = () => r.chance(0.3);
    const rnd = (a, bnd) => { const v = r.range(a, bnd); return align() ? (v & ~7) : v; };
    const wbox = windowBox(m, mode, win, set, view);
    const span = { w: Math.max(wbox.width, 8), h: Math.max(wbox.height, 8) };
    const d = { ...common, cmd: c, mode };
    if (c === 1) { /* clear: no box parameters */ }
    else if (c === 4 || c === 5 || c === 2) {
      const odd = !g.c256 && r.chance(0.7), ckind = rd(5);
      let x = rnd(-40, span.w + 40), y = rnd(-40, span.h + 40), w = rnd(-40, span.w + 40), h = rnd(-40, span.h + 40);
      if (c === 4 && odd) { x |= 1; w = Math.min(Math.max(w, 2), span.w - x - 3); w = (w & ~1) | (r.chance(0.25) ? 1 : 0); }
      if (c === 5 && ckind === 3) { x &= ~7; y &= ~7; w &= ~7; h &= ~7; }
      if (r.chance(0.2) && !(c === 4 && odd)) { w = span.w - x + r.range(-3, 40); }
      // most boxes have work to do (mid-step review I7): inside the box with a size that fits, about 60% of them
      if (r2.chance(0.85) && !(c === 4 && odd) && !(c === 5 && ckind === 3)) { x = rnd(0, span.w - 8); y = rnd(0, span.h - 8); w = r2.range(1, Math.min(span.w - x, 120)); h = r2.range(1, Math.min(span.h - y, 60)); if (c === 4 && g.c256 === false && r2.chance(0.5)) w |= 1; }
      put16(0, x); put16(2, y); put16(4, w); put16(6, h);
      Object.assign(d, { x, y, w, h });
      if (c === 4) { p[15] = rd(2); d.p15 = p[15]; }
      if (c === 5) {
        let tx, ty;
        const kind = ckind;
        if (kind === 0) { tx = x + r.range(-9, 9); ty = y; }                          // overlap on the same rows
        else if (kind === 1) { tx = x + r.range(-9, 9); ty = y + (r.chance(0.5) ? 1 : -1) * r.range(1, 8); }
        else if (kind === 2) { tx = rnd(-40, span.w + 40); ty = rnd(-40, span.h + 40); }
        else if (kind === 3) { tx = x + (rd(2) ? 8 : -8) * r.range(0, 3); ty = y + (rd(2) ? 8 : -8) * r.range(0, 3); }
        else { tx = (x & ~7) + 8 * r.range(-2, 2); ty = y; if (!g.c256 && r.chance(0.5)) tx |= 1; }
        if (!g.c256 && r.chance(0.35)) { tx = (tx & ~1) | (x & 1); }                 // same parity: the whole-byte path in 16 colours
        put16(8, tx); put16(10, ty);
        Object.assign(d, { tx, ty });
        p[14] = r.chance(0.2) ? (0x80 | rd(2)) : (r.chance(0.3) ? rd(2) : 0);                // copy-from the other picture, or noise in bit 0 without bit 7
        d.p14 = p[14];
      }
      if (c === 2) { p[13] = r.chance(0.2) ? r.range(0, 60) : r.range(0, 12); d.p13 = p[13]; }
    } else if (c === 7) {
      const big = r.chance(0.05);
      const x0 = big ? r.range(-30000, 30000) : r.range(-600, 1100), y0 = big ? r.range(-30000, 30000) : r.range(-600, 1100), x1 = big ? r.range(-30000, 30000) : r.range(-600, 1100), y1 = big ? r.range(-30000, 30000) : r.range(-600, 1100);
      const near = !big && r.chance(0.9);
      const X0 = near ? r.range(-20, span.w + 20) : x0, Y0 = near ? r.range(-20, span.h + 20) : y0, X1 = near ? r.range(-20, span.w + 20) : x1, Y1 = near ? r.range(-20, span.h + 20) : y1;
      put16(0, X0); put16(2, Y0); put16(8, X1); put16(10, Y1);
      const area = r.chance(0.4) ? r.range(0, 450) : 0; p[12] = lo(area); p[13] = hi(area);
      p[14] = r.chance(0.5) ? 1 : 0;
      Object.assign(d, { x0: X0, y0: Y0, x1: X1, y1: Y1, area, p14: p[14] });
    } else if (c === 8) {
      const x = r2.chance(0.85) ? r2.range(0, span.w - 1) : r.range(-8, span.w + 8), y = r2.chance(0.85) ? r2.range(0, span.h - 1) : r.range(-8, span.h + 8); put16(0, x); put16(2, y); Object.assign(d, { x, y });
    }
    // parameters p0-p15 in one run ($50 then sixteen $51 writes), or just the first eight
    b.params(0, Array.from(p));
    d.p28 = m.params[1][28]; d.wflags = m.windows[win][8] & 0x0F;
    // reads that never wait, sometimes
    if (r.chance(0.1)) { R(REG.pindex); R(REG.pdata); }
    const ci = b.command(c, d);
    // a stop: 12 clocks after (the engine still loads: "stop during run"), the status read when the work has surely finished; or at any time, perhaps while only paced
    const z = r2.int(16), later = () => Math.round(100 * 2 ** (r2.next() * 9));          // 100 to 51,200 clocks, spread evenly on a log scale (between R and P for some)
    if (z === 0) { W(REG.command, 0, 12); R(REG.command, later()); }
    else if (z === 1) { W(REG.command, 0, later()); R(REG.command, 12); }
    // what follows: status, answers of a stock-rule line, window cursor bytes, or the next write at once (a held access)
    const k = rd(8);
    if (k === 0) R(REG.status ?? REG.command, rd(2) ? 12 : r.range(12, 400));
    if (c === 7 && (d.p14 & 1)) { b.W(REG.aindex, 0, 400); for (let i = 0; i < 6; i++) R(REG.adata); R(REG.aindex); }
    else if (k === 1) { b.W(REG.aindex, rd(8)); R(REG.adata); R(REG.aindex); }
    if (k === 2) { b.W(REG.rindex, 4); R(REG.rdata); R(REG.rdata); }
    if (k === 3) { R(REG.window); R(REG.regset); R(REG.drawn); R(REG.mode); R(REG.left); R(REG.top); }
    if (k === 4) { b.W(REG.regset, m.regset, 12); }                                                         // a set write right after the command (not a wait)
    if (k === 5) { b.params(0, [0, 0, 0, 0, 0, 0, 0, 0]); }                                                 // a waiting access follows at 12 clocks
    d.tags = null;
    b.cmds[b.cmds.length - 1] = d; d.item = ci; d.cmdNo = c;
    d.view = { ...view };
  }
  return { items: b.items, cmds: b.cmds, windowsModel: m, view, seed };
}

// Class counts of a generated sequence (from the parameters). The generator keeps windows in a model, so classify gets the model at the time: it was stored as d.cov.
export function classCounts(seq) {
  const counts = new Map();
  for (const d of seq.cmds) {
    if (d.refused) { counts.set('refused', (counts.get('refused') ?? 0) + 1); continue; }
    const fake = { windows: d.windowsAt ?? seq.windowsModel.windows };
    const tags = classify(d, fake, d.view);
    for (const t of tags) counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  return counts;
}

// ---- the hand cases ----
// The seven full-screen rows of tests/engine-time.mjs: [mode, command, slots] (their busy is ticksOf(slots)).
export const FULL_ROWS = [['full-screen fill, mode 6', 6, 4, 98304], ['full-screen fill, mode 2', 2, 4, 24576], ['full-screen fill, mode 5', 5, 4, 49152], ['full-screen fill, mode 1', 1, 4, 12288],
  ['full-screen copy, mode 6', 6, 5, 196608], ['full-screen copy, mode 2', 2, 5, 49152], ['full-screen copy, mode 5', 5, 5, 98304]];
export function fullRows(only = null) {                  // only: a filter (mode, cmd) for the Engine 2 M2 subset; null takes all seven
  const b = builder(); b.setMode(0);
  for (const [name, mode, cmd, slots] of FULL_ROWS) {
    if (only && !only(mode, cmd)) continue;
    const g = geom(mode); b.selWin(0); b.setMode(mode);
    const prm = [0, 0, 0, 0, lo(g.w), hi(g.w), lo(g.h), hi(g.h), 0, 0, 0, 0, 0, 0, 0, 0];
    b.params(0, prm); b.command(cmd, { cmd, mode, set: 0, win: 0, drawn: 0, hand: name, slots, x: 0, y: 0, w: g.w, h: g.h, tx: 0, ty: 0, p14: 0, p15: 0, p13: 0, cov: null, view: { l: 0, t: 0 } });
    b.R(REG.command, 60);
  }
  return { items: b.items, cmds: b.cmds, windowsModel: b.m, view: { l: 0, t: 0 }, hand: true };
}

// Hand cases of the mid-step review (fpga/ENGINE_MID_REVIEW.md): the ROM set's papers at reset (p27 = p30 = 7), a stop while the engine runs (busy must fall with run),
// a mode write while only paced (busy ends at once). A correct RTL passes them with no difference.
export function handCases(only = null) {                 // only: a filter (mode, cmd); null takes every case. Engine 2 M2 drops the mode 3 reset-colours case (16 colours)
  const b = builder(), { m } = b;
  const box = (x, y, w, h, cmd = 4) => { const p = new Uint8Array(16); p[0] = lo(x); p[1] = hi(x); p[2] = lo(y); p[3] = hi(y); p[4] = lo(w); p[5] = hi(w); p[6] = lo(h); p[7] = hi(h); b.params(0, Array.from(p)); b.command(cmd, { cmd, mode: m.mode, set: m.regset, win: m.win[m.regset], drawn: m.drawn, hand: 'hand' }); };
  if (!only || only(3, 1)) { b.setMode(3); b.setSet(1); b.command(1, { cmd: 1, mode: 3, set: 1, win: 0, drawn: 0, hand: 'reset colours' }); b.W(REG.pindex, 27); b.R(REG.pdata); b.W(REG.pindex, 30); b.R(REG.pdata); b.setSet(0); }
  b.setMode(2); box(0, 0, 64, 64); b.W(REG.command, 0, 12); b.R(REG.command, 3000); b.R(REG.command, 12);
  box(0, 0, 64, 64); b.W(REG.mode, 2, 2000); b.gapNext(MODE_GAP); b.R(REG.command); box(8, 8, 16, 16);
  // Engine 2 mid review (fpga/ENGINE2_MID_REVIEW.md B1, I4): aligned boxes whose clip is empty with a negative width or height after clipping (no record may be written), and a copy shifted
  // 6 bytes right within one row over a striped source (an ascending funnel is not overlap-safe there, so a copy that ignores its direction fails it)
  box(264, 0, 8, 8); box(0, -16, 8, 8); box(16, 16, -8, 8);
  const cmd = (c, prm) => { const p = new Uint8Array(16); for (const [at, v] of prm) p[at] = v; b.params(0, Array.from(p)); b.command(c, { cmd: c, mode: m.mode, set: m.regset, win: m.win[m.regset], drawn: m.drawn, hand: 'hand' }); };
  for (const [x, w] of [[1, 2], [5, 1], [9, 3], [15, 2], [22, 4], [30, 1], [35, 3]]) cmd(4, [[0, x], [4, w], [6, 2], [15, 1]]);
  cmd(5, [[4, 40], [6, 2], [8, 6]]);
  return { items: b.items, cmds: b.cmds, windowsModel: m, view: { l: 0, t: 0 }, hand: true };
}

// Engine 2 M3b (mid review I2, brief M3b rules): the two tight 256-colour copy shapes, in window 1 (no covered cell, so the model A pass rule applies to them): 4 rows of 8 words and 3 rows of 10 words,
// both word-aligned (destination 64 and 72 pixels right; no shifted variant: end review M1). P of the first is 259 and of the second 242 (V); a clock added to the copy's set-up fails them.
export function tightShapes() {
  const b = builder(), { m } = b;
  b.setMode(0); b.setMode(2); b.winBytes(1, 0, [2, 2, 26, 12, 0, 0, 3, 7, 0]); b.selWin(1);
  const copy = (w, h, tx) => {
    const p = new Uint8Array(16), w16 = (at, v) => { p[at] = lo(v); p[at + 1] = hi(v); };
    w16(0, 0); w16(2, 0); w16(4, w); w16(6, h); w16(8, tx); w16(10, 0);
    b.params(0, Array.from(p));
    b.command(5, { cmd: 5, mode: 2, set: 0, win: 1, drawn: 0, hand: 'tight', x: 0, y: 0, w, h, tx, ty: 0, p14: 0, cov: null, windowsAt: m.windows.map((x) => Uint8Array.from(x)), view: { l: 0, t: 0 } });
    b.R(REG.command, 3000);
  };
  copy(32, 4, 64); copy(40, 3, 72);
  return { items: b.items, cmds: b.cmds, windowsModel: m, view: { l: 0, t: 0 }, hand: true };
}

// F-211 (C1): copies and scrolls of window 0 past open windows, where a pixel row that no window crosses moves in one piece. Every copy has a covered cell in its box, so the engine takes the
// look path; its rows are clear, crossed in the source only, crossed in the destination only, or both. The last two commands (`speed`: the numbers of the pair in the CMD lines) are the same copy with a
// window in its last column, first 1 cell high and then as high as the copy: the first must take clearly fewer clocks.
export function lookCases() {
  const b = builder(), { m } = b;
  const run = (cmd, x, y, w, h, tx = 0, ty = 0, rows = 0) => {
    const p = new Uint8Array(16), w16 = (at, v) => { p[at] = lo(v); p[at + 1] = hi(v); };
    w16(0, x); w16(2, y); w16(4, w); w16(6, h); w16(8, tx); w16(10, ty); p[13] = rows;
    b.params(0, Array.from(p)); b.selWin(0);
    b.command(cmd, { cmd, mode: m.mode, set: m.regset, win: 0, drawn: m.drawn, hand: 'look', x, y, w, h, tx, ty, p13: rows, p14: 0, cov: coveredMap(m.windows, m.mode), windowsAt: m.windows.map((z) => Uint8Array.from(z)), view: { l: 0, t: 0 } });
    b.R(REG.command, 60000);
  };
  const open = (list) => { for (let n = 2; n < 8; n++) b.winBytes(n, 0, [...(list[n - 2] ?? [0, 0, 0, 0]), 0, 0, 0, 7, 0]); b.selWin(0); };
  b.setMode(0);
  for (const mode of [1, 4, 6]) {
    b.setMode(mode);
    const g = geom(mode), W = g.cols * 8, H = g.rows * 8;
    // pictures that differ from row to row and cell to cell are already there (mem.bin); one window in the middle
    open([[10, 8, 4, 3]]);
    run(2, 0, 0, 0, 0, 0, 0, 1);                                   // the scroll: rows crossed in the source only (above the window) and in the destination only (below it)
    run(5, 0, 40, W, 48, 0, 64);                                   // down, overlapping, the destination across the window
    run(5, 0, 64, W, 48, 0, 16);                                   // up, the source across the window
    run(5, 16, 64, 160, 32, 24, 64);                               // right in the window's rows (descending)
    run(5, 24, 64, 160, 32, 16, 64);                               // left in the window's rows
    run(5, 3, 60, 171, 40, 14, 69);                                // half cells both ways: the source and destination rows cross different cells
    // the window at each edge of the picture, then six windows
    for (const win of [[0, 0, 3, 2], [g.cols - 3, 0, 3, 2], [0, g.rows - 2, 3, 2], [g.cols - 3, g.rows - 2, 9, 9], [5, 0, 2, g.rows], [0, 5, g.cols, 1]]) {
      open([win]);
      run(2, 0, 0, 0, 0, 0, 0, 1);
      run(5, 0, 0, W - 8, H - 8, 8, 8);
    }
    open([[2, 1, 3, 2], [20, 1, 2, 4], [9, 6, 1, 1], [14, 9, 6, 2], [1, 15, 2, 3], [25, 20, 4, 4]]);
    run(2, 0, 0, 0, 0, 0, 0, 1);
    run(5, 5, 3, W - 16, H - 24, 12, 17);
  }
  b.setMode(2);
  open([[31, 9, 1, 1]]); run(5, 0, 64, 256, 64, 0, 128);           // one pixel row in eight of the copy is crossed
  const short = b.cmds.length - 1;
  open([[31, 8, 1, 8]]); run(5, 0, 64, 256, 64, 0, 128);           // every row is crossed
  return { items: b.items, cmds: b.cmds, windowsModel: m, view: { l: 0, t: 0 }, hand: true, speed: [short, b.cmds.length - 1] };
}

// ---- the pass rule (brief 4.6): kinds 1, 2, 4, 5 with P >= 256, at least 8 destination words a row on average and no covered cell in the box must have R <= P ----
export function passRuleApplies(d, P) {
  if (![1, 2, 4, 5].includes(d.cmd) || P < 256 || d.refused) return false;
  const g = geom(d.mode), view = d.view ?? { l: 0, t: 0 }, box = windowBox({ windows: d.windowsAt }, d.mode, d.win, d.set, view), cov = d.cov;
  const pxw = g.c256 ? 4 : 8;
  const hit = (from, to, y0, y1) => { if (!box.clipped || !cov) return false; for (let py = y0; py < y1; py += 8) for (let px = from; px < to; px += 8) if (cov[((box.top + py) >> 3) * g.cols + ((box.left + px) >> 3)]) return true; return false; };
  const fillOf = (X, Y, Wd, Ht) => {
    const from = Math.max(0, X), to = Math.min(box.width, X + Wd), y0 = Math.max(0, Y), y1 = Math.min(box.height, Y + Ht);
    return { live: to > from && y1 > y0, words: (to - from) / pxw, hit: hit(Math.max(from - 8, 0), to + 8, Math.max(y0 - 8, 0), y1 + 8) };
  };
  let f;
  if (d.cmd === 1) f = fillOf(0, 0, box.width, box.height);
  else if (d.cmd === 4) f = fillOf(d.x, d.y, d.w, d.h);
  else if (d.cmd === 5) {
    const x0 = Math.max(0, -d.x, -d.tx), x1 = Math.min(d.w, box.width - d.x, box.width - d.tx), y0 = Math.max(0, -d.y, -d.ty), y1 = Math.min(d.h, box.height - d.y, box.height - d.ty);
    f = { live: x1 > x0 && y1 > y0, words: (x1 - x0) / pxw, hit: hit(0, box.width, 0, box.height) };
  } else { const by = Math.min(d.p13, box.height >> 3) * 8; f = { live: box.height > by, words: box.width / pxw, hit: hit(0, box.width, 0, box.height) }; }
  return f.live && f.words >= 8 && !f.hit;
}

// ---- planted faults (brief part 1-3): each is a short hand sequence that a correct RTL passes and the RTL built with one PLANT_* define must fail at the named command and item ----
export function planted(name) {
  const b = builder(), { m } = b;
  const box = (x, y, w, h, o = {}) => { const p = new Uint8Array(16); const w16 = (at, v) => { p[at] = lo(v); p[at + 1] = hi(v); }; w16(0, x); w16(2, y); w16(4, w); w16(6, h); w16(8, o.tx ?? 0); w16(10, o.ty ?? 0); p[13] = o.rows ?? 0; p[14] = o.p14 ?? 0; p[15] = o.p15 ?? 0; b.params(0, Array.from(p)); b.command(o.cmd ?? 4, { cmd: o.cmd ?? 4, mode: m.mode, set: m.regset, win: m.win[m.regset], drawn: m.drawn, hand: name }); };
  const done = (expect) => (expect.item ??= 0, { items: b.items, cmds: b.cmds, windowsModel: m, view: { l: 0, t: 0 }, hand: name, expect, seed: 7 });
  switch (name) {
    case 'EDGE': b.setMode(2); box(0, 0, 11, 4); return done({ kind: 'picture', cmd: 0 });
    case 'NIBBLE': b.setMode(1); box(1, 0, 2, 2); return done({ kind: 'picture', cmd: 0 });
    case 'CLIP': b.setMode(2); box(3, 0, 10, 4); return done({ kind: 'picture', cmd: 0 });
    case 'COVER': b.setMode(2); b.winBytes(2, 0, [1, 0, 2, 2, 0, 0, 0, 7, 0]); b.selWin(0); box(0, 0, 64, 16); return done({ kind: 'picture', cmd: 0 });
    case 'RECORD': b.setMode(2); b.winBytes(0, 6, [2, 7, 4]); box(0, 0, 16, 16); return done({ kind: 'record', cmd: 0, item: 2 * 192 + 1 });
    case 'PACE': b.setMode(2); box(0, 0, 64, 64); return done({ kind: 'P', cmd: 0 });
    case 'TALLY': b.setMode(1); box(1, 0, 4, 3); return done({ kind: 'tally', cmd: 0 });
    case 'REFUSE': b.setMode(0); box(0, 0, 8, 8); b.R(REG.command); return done({ kind: 'read', cmd: 0 });
    case 'NOWAIT': b.setMode(2); box(0, 0, 64, 64); b.W(REG.pdata, 5); b.W(REG.pdata, 5); return done({ kind: 'hold', cmd: 0 });
    case 'SET': {
      b.setMode(2); b.setSet(0); b.params(0, [0, 0, 0, 0, 16, 0, 16, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
      b.setSet(1); b.params(0, [0, 0, 0, 0, 16, 0, 16, 0, 0, 0, 0, 0, 0, 0, 0, 1]); b.setSet(0);
      b.command(4, { cmd: 4, mode: 2, set: 0, win: 0, drawn: 0, hand: name }); b.W(REG.regset, 1, 12); b.R(REG.command);
      return done({ kind: 'picture', cmd: 0 });
    }
    case 'DIR': b.setMode(2); box(0, 0, 40, 2, { cmd: 5, tx: 4, ty: 0 }); return done({ kind: 'picture', cmd: 0 });
    case 'MERGE': b.setMode(2); b.winBytes(2, 0, [4, 0, 1, 1, 0, 0, 0, 7, 0]); b.selWin(0); box(0, 0, 64, 8, { cmd: 5, tx: 3, ty: 0 }); return done({ kind: 'tally', cmd: 0 });
    case 'CURSOR': b.setMode(2); b.winBytes(0, 4, [0, 9]); box(0, 0, 0, 0, { cmd: 2, rows: 2 }); return done({ kind: 'window', cmd: 0, item: 2 * 192 + 1 + 2 * 24 + 2 });
    case 'STOP': b.setMode(2); box(0, 0, 64, 64); b.W(REG.command, 0, 12); b.R(REG.command, 3000); return done({ kind: 'read', cmd: 0 });
    case 'RECCOPY': b.setMode(2); for (let i = 0; i < 3; i++) { b.winBytes(0, 6, [i + 1, 7, 0]); box(8 * i, 0, 8, 8); } box(0, 0, 16, 8, { cmd: 5, tx: 8, ty: 0 }); return done({ kind: 'record', cmd: 3, item: 2 * 192 + 1 });
    case 'LINE': case 'STOCK': case 'CACHE': {
      b.setMode(2); b.winBytes(0, 6, [2]);
      const ends = name === 'STOCK' ? [10, 0, 0x2C, 1] : [20, 0, 7, 0];
      const q = name === 'CACHE' ? [3, 0, 3, 0] : [0, 0, 0, 0];
      b.params(0, [...q, 0, 0, 0, 0, ...(name === 'CACHE' ? [0, 0, 0, 0] : [ends[0], 0, ends[2], ends[3]]), 0, 0, name === 'STOCK' ? 1 : 0, 0]);
      b.command(name === 'CACHE' ? 8 : 7, { cmd: name === 'CACHE' ? 8 : 7, mode: m.mode, set: m.regset, win: m.win[m.regset], drawn: m.drawn, hand: name, x0: q[0], y0: q[2], x1: ends[0], y1: ends[2] === 7 ? 7 : 300, p14: name === 'STOCK' ? 1 : 0, area: 0 });
      if (name === 'CACHE') b.R(REG.command, 400);
      if (name === 'STOCK') { b.W(REG.aindex, 0, 400); for (let i = 0; i < 6; i++) b.R(REG.adata); }
      return done({ kind: name === 'STOCK' ? 'read' : name === 'CACHE' ? 'record' : 'picture', cmd: 0, ...(name === 'CACHE' ? { item: 2 * 192 + 1 } : {}) });
    }
    // F-211: a window-0 copy whose one crossed row is the cover block's answer (COVROW: one row off), the source's (ROWSRC) or the destination's (ROWDST); or whose run of free cells is one too long (COVRUN); the first picture row that differs is the item
    case 'COVROW': b.setMode(2); b.winBytes(2, 0, [2, 0, 2, 2, 0, 0, 0, 7, 0]); b.selWin(0); box(0, 64, 256, 8, { cmd: 5, tx: 0, ty: 8 }); return done({ kind: 'picture', cmd: 0, item: 8 });
    case 'ROWSRC': b.setMode(2); b.winBytes(2, 0, [2, 0, 2, 1, 0, 0, 0, 7, 0]); b.selWin(0); box(0, 0, 256, 8, { cmd: 5, tx: 0, ty: 32 }); return done({ kind: 'picture', cmd: 0, item: 32 });
    case 'ROWDST': b.setMode(2); b.winBytes(2, 0, [2, 0, 2, 1, 0, 0, 0, 7, 0]); b.selWin(0); box(0, 32, 256, 8, { cmd: 5, tx: 0, ty: 0 }); return done({ kind: 'picture', cmd: 0 });
    case 'COVRUN': b.setMode(2); b.winBytes(2, 0, [4, 0, 2, 1, 0, 0, 0, 7, 0]); b.selWin(0); box(0, 32, 256, 8, { cmd: 5, tx: 0, ty: 0 }); return done({ kind: 'picture', cmd: 0 });
    default: if (m4PlantNames.includes(name)) return m4Planted(name); throw new Error('no planted sequence ' + name);
  }
}

// ---- Engine 2 M4 (fpga/ENGINE2_M4_BRIEF.md 6): LeapNext-shaped hand cases and the planted faults of M4-4 --------------------------------------------------------------------------------------
function m4Helpers() {
  const b = builder(), { m } = b;
  const desc = (extra) => ({ mode: m.mode, set: m.regset, win: m.win[m.regset], drawn: m.drawn, hand: 'm4', cov: coveredMap(m.windows, m.mode), windowsAt: m.windows.map((w) => Uint8Array.from(w)), view: { l: 0, t: 0 }, ...extra });
  const letter = (col, row, pat, ink, paper, flags, gap = 60) => { b.params(16, [...pat, col & 255, row & 255, ink, paper, flags]); b.command(10, desc({ cmd: 10, p28: flags & 63, col, row })); b.R(REG.command, gap); };
  const ask = (c, x, y, n = 16) => { b.params(0, [lo(x), hi(x), lo(y), hi(y)]); b.command(QCODE[c], desc({ cmd: c, qx: x, qy: y })); b.W(REG.aindex, 0, 20); for (let i = 0; i < n; i++) b.R(REG.adata); b.R(REG.aindex); };
  const box = (x, y, w, h, p15 = 0, cmd = 4) => { const p = new Uint8Array(16); const w16 = (at, v) => { p[at] = lo(v); p[at + 1] = hi(v); }; w16(0, x); w16(2, y); w16(4, w); w16(6, h); p[15] = p15; b.params(0, Array.from(p)); b.command(cmd, desc({ cmd, x, y, w, h, p15 })); };
  const grab = (x, y, n) => { b.params(0, [lo(x), hi(x), lo(y), hi(y), 0, 0, 0, 0, n]); b.command(11, desc({ cmd: 11, gx: x, gy: y })); b.R(REG.command, 200); };
  const keyed = (x, y, w, h, tx, ty, key, p14 = 0, gap = 100) => { const p = new Uint8Array(16), w16 = (at, v) => { p[at] = lo(v); p[at + 1] = hi(v); }; w16(0, x); w16(2, y); w16(4, w); w16(6, h); w16(8, tx); w16(10, ty); p[12] = key; p[14] = p14; b.params(0, Array.from(p)); b.command(6, desc({ cmd: 6, x, y, w, h, tx, ty, p14, keyed256: geom(m.mode).c256 })); b.R(REG.command, gap); };
  const screenq = () => { b.command(QCODE[14], desc({ cmd: 14 })); b.W(REG.aindex, 0, 20); for (let i = 0; i < 12; i++) b.R(REG.adata); b.R(REG.aindex); };
  const cursor = (pat, gap = 40) => { const win = m.win[m.regset]; b.params(16, pat); b.command(3, desc({ cmd: 3, win, cur: cursorCase(m.windows[win], win, geom(m.mode)) })); b.R(REG.command, gap); };
  const stockLine = () => { b.params(0, [0, 0, 0, 0, 0, 0, 0, 0, 10, 0, 0x2C, 1, 0, 0, 1, 0]); b.command(7, desc({ cmd: 7, x0: 0, y0: 0, x1: 10, y1: 300, p14: 1, area: 0 })); b.W(REG.aindex, 0, 400); for (let i = 0; i < 16; i++) b.R(REG.adata); b.R(REG.aindex); };
  const done = (name, extra = {}) => ({ items: b.items, cmds: b.cmds, windowsModel: m, view: { l: 0, t: 0 }, hand: name, seed: 7, ...extra });
  const pats = (seed, n) => { const r = prng(seed); return Array.from({ length: n }, () => Array.from({ length: 8 }, () => r.int(256))); };
  return { b, m, letter, ask, box, grab, cursor, keyed, screenq, stockLine, done, pats };
}
export function m4Cases() {
  const { b, m, letter, ask, box, grab, cursor, keyed, screenq, stockLine, done, pats } = m4Helpers();
  b.setMode(0);
  // a line of 64 letters in mode 4 (LeapNext bank4-text.asm 829: row 3, ink 15 paper 4, no flags), then the same line with OVER over a filled box
  b.setMode(4); b.winBytes(0, 6, [2, 7, 0]); b.selWin(0);
  pats(11, 64).forEach((p, i) => letter(i, 3, p, 15, 4, 0, i === 63 ? 120 : 12));
  box(0, 16, 512, 32, 0); box(256, 16, 128, 32, 1);
  pats(12, 64).forEach((p, i) => letter(i, 3, p, 9, 5, 2, i === 63 ? 120 : 12));
  // KEEP_BRIGHT and KEEP_FLASH, both ways (the cell has BRIGHT and FLASH, or neither)
  letter(5, 5, pats(13, 1)[0], 1, 2, 0x0C); letter(5, 5, pats(14, 1)[0], 3, 0, 0x30); letter(5, 5, pats(15, 1)[0], 3, 5, 0x10); letter(5, 5, pats(16, 1)[0], 3, 5, 0x20);
  letter(6, 5, pats(17, 1)[0], 3, 5, 0x3C); letter(6, 5, pats(18, 1)[0], 3, 5, 0x03); letter(7, 5, pats(19, 1)[0], 6, 1, 0x0F);
  // $81 and $80: the cell under a letter, in 256 and 16 colours, outside, then stale bytes past the length (an 11-byte answer, a 3-byte one, a stock-rule line's six)
  ask(13, 5, 5); ask(13, 6, 5); ask(13, 0, 3); ask(13, 63, 3); ask(13, 64, 3); ask(13, -1, 3); ask(13, 0, 24); ask(13, 5, 5);
  ask(12, 44, 40); ask(12, 0, 0); ask(12, 511, 191); ask(12, 512, 0); ask(12, 0, 192); ask(12, -1, 0); ask(12, 3, -5); ask(13, 5, 5); ask(12, 44, 40); stockLine(); ask(13, 5, 5);
  // a window with a cell of its own: the question and letters in window 1 and in an open window 2 (which covers window 0's cells), a letter in a covered cell of window 0 (nothing drawn, no tally)
  b.winBytes(1, 0, [2, 2, 20, 6, 0, 0, 4, 6, 0]); b.winBytes(2, 0, [30, 1, 3, 2, 0, 0, 9, 3, 0]); b.selWin(1);
  letter(0, 0, pats(21, 1)[0], 5, 6, 0); letter(19, 5, pats(22, 1)[0], 5, 6, 2); letter(20, 0, pats(23, 1)[0], 5, 6, 0); ask(13, 0, 0); ask(13, 19, 5); ask(12, 3, 3); ask(12, 160, 0);
  b.selWin(2); letter(0, 0, pats(24, 1)[0], 12, 13, 0x01); ask(13, 0, 0); b.selWin(0); letter(31, 1, pats(25, 1)[0], 7, 1, 0); letter(31, 0, pats(26, 1)[0], 7, 1, 0); ask(13, 31, 1); ask(12, 255, 12);
  // 16 colours (mode 3), with and without OVER; and mode 5 (tall), where the rows run on
  b.setMode(3); b.selWin(0); b.winBytes(0, 6, [3, 7, 0]);
  pats(31, 16).forEach((p, i) => letter(i * 4, i, p, 12, 5, i & 7)); letter(2, 2, pats(32, 1)[0], 3, 1, 0x1C); letter(2, 2, pats(33, 1)[0], 2, 1, 0x30); ask(13, 2, 2); ask(13, 12, 3); ask(12, 20, 5); ask(12, 16, 8);
  b.setMode(5); b.selWin(0); letter(3, 40, pats(34, 1)[0], 1, 2, 0x06); ask(13, 3, 40); letter(63, 47, pats(35, 1)[0], 14, 3, 0x0E); ask(13, 63, 47); ask(13, 63, 48); ask(12, 511, 383);
  grab(10, 10, 5); grab(-4, -6, 6); grab(500, 180, 7); grab(250, 376, 8); grab(0, 0, 9); b.setMode(4); grab(100, 30, 10); grab(-15, 100, 11); grab(504, 170, 12); b.setMode(3); grab(33, 7, 13); grab(-1, -1, 14); b.setMode(5);
  // command 3: text through a window of 5 x 3 cells that scrolls by itself (flags bit 4), wraps and goes on; a window that does not scroll fills up (full, refused) and stays full until the next command; windows 0 and 1, a window with no columns
  // or no rows, and one whose cursor is below the rows (a scroll of more than a row); in 256 and 16 colours; the status read at once, after 5 clocks, 40, and after a stop
  b.setMode(2); b.winBytes(2, 0, [2, 1, 5, 3, 0, 0, 3, 6, 0x10]); b.winBytes(3, 0, [10, 2, 4, 2, 0, 0, 5, 1, 0x04]); b.winBytes(4, 0, [0, 0, 0, 4, 0, 0, 1, 2, 0x10]); b.winBytes(5, 0, [20, 10, 6, 4, 2, 7, 9, 3, 0x1B]); b.winBytes(6, 0, [4, 20, 3, 0, 0, 0, 1, 2, 0]);
  b.selWin(2); pats(41, 13).forEach((p, i) => cursor(p, [0, 5, 12, 40, 400][i % 5]));
  b.selWin(3); pats(42, 10).forEach((p, i) => cursor(p, i % 3 ? 12 : 0)); box(8, 8, 8, 8, 0); b.R(REG.command, 12);
  b.selWin(4); cursor(pats(43, 1)[0]); b.selWin(5); cursor(pats(44, 1)[0], 5); cursor(pats(45, 1)[0], 0); b.selWin(6); cursor(pats(46, 1)[0]); b.selWin(1); cursor(pats(47, 1)[0], 0); b.selWin(0); cursor(pats(48, 1)[0], 12);
  b.selWin(3); cursor(pats(49, 1)[0], 0); b.W(REG.command, 0, 5); b.R(REG.command, 12); b.R(REG.command, 80); b.selWin(3); cursor(pats(50, 1)[0], 12); b.W(REG.command, 0, 30); b.R(REG.command, 12);
  // I1 (end review): a cursor at row 255 with a wrap goes to row 0 and draws there (JS keeps the record in bytes), with and without auto-scroll
  b.winBytes(7, 0, [2, 1, 5, 3, 5, 255, 3, 6, 0x10]); b.selWin(7); cursor(pats(53, 1)[0], 12); cursor(pats(54, 1)[0], 12);
  b.winBytes(7, 0, [2, 1, 5, 3, 7, 255, 4, 6, 0]); cursor(pats(55, 1)[0], 12); cursor(pats(56, 1)[0], 40);
  b.setMode(3); b.winBytes(2, 0, [3, 3, 6, 4, 0, 3, 5, 9, 0x13]); b.selWin(2); pats(51, 30).forEach((p, i) => cursor(p, i % 4 ? 12 : 0));
  b.setMode(5); b.winBytes(2, 0, [60, 44, 6, 5, 5, 4, 2, 6, 0x1E]); b.selWin(2); pats(52, 8).forEach((p) => cursor(p, 0)); b.selWin(0); b.setMode(5);
  // command 6: boxes of two colours, then keyed copies of them: with the key a colour of the box, overlapping both ways (up, down, left, right), from the other picture, in 256 and 16 colours, in odd columns,
  // and across a covered cell of window 0; the screen question in every mode
  for (const mode of [2, 3, 4, 5]) {
    b.setMode(mode); b.winBytes(0, 6, [5, 7, 0]); b.selWin(0);
    box(0, 0, 24, 16, 0); box(4, 4, 9, 7, 1); box(30, 2, 5, 5, 0); b.winBytes(0, 6, [12, 3, 0]); box(40, 0, 10, 10, 0);
    keyed(0, 0, 24, 16, 60, 3, 5); keyed(0, 0, 24, 16, 3, 2, 7); keyed(0, 0, 24, 16, 0, 0, 5); keyed(1, 1, 23, 14, 0, 5, 12); keyed(0, 0, 50, 16, 5, 0, 7); keyed(0, 0, 50, 16, -4, 0, 7); keyed(3, 3, 17, 9, 4, 4, 99);
    keyed(0, 0, 30, 12, 20, 1, 5, 0x81); keyed(0, 0, 30, 12, 20, 1, 7, 0x80); keyed(-5, -3, 20, 20, 8, 8, 5); keyed(10, 10, 600, 300, 12, 12, 5); keyed(0, 0, 0, 5, 3, 3, 5); keyed(0, 0, 5, 0, 3, 3, 5);
    b.winBytes(2, 0, [1, 0, 3, 2, 0, 0, 0, 7, 0]); b.selWin(0); keyed(0, 0, 40, 16, 2, 1, 7); keyed(8, 0, 20, 8, 0, 0, 12); b.setDrawn(1); keyed(0, 0, 24, 16, 5, 5, 5, 0x80); b.setDrawn(0);
    screenq();
  }
  b.setMode(5);
  b.setDrawn(1); letter(1, 1, pats(36, 1)[0], 4, 6, 0x0A); grab(7, 9, 15); ask(13, 1, 1); ask(12, 9, 9); b.setDrawn(0); ask(13, 1, 1);
  return done('m4 hand');
}
const M4_PLANTS = {
  LINV: ['picture', 0], OVER: ['picture', 1], KEEP: ['picture', 1], KEY: ['picture', 0, 20], FULL: ['read', 1], STOPST: ['hold', 0], STATREL: ['read', 0], GRABOUT: ['memory', 0], GRAB16: ['memory', 2], ROWB: ['read', 1], ANS16: ['read', 0], POINTQ: ['tally', 0], LCOVER: ['picture', 0], ASTALE: ['read', 2],
};
export const m4PlantNames = Object.keys(M4_PLANTS);
export function m4Planted(name) {
  const { b, letter, ask, box, grab, cursor, keyed, done, pats } = m4Helpers();
  const p0 = [0xFF, 0x81, 0xA5, 0x99, 0x99, 0xA5, 0x81, 0xFF];
  b.setMode(0);
  switch (name) {
    case 'LINV': b.setMode(2); b.winBytes(0, 6, [2, 7, 0]); letter(0, 0, p0, 2, 5, 1); break;                                           // INVERSE: the pattern's complement
    case 'OVER': b.setMode(2); b.winBytes(0, 6, [2, 7, 0]); box(0, 0, 16, 16, 1); letter(0, 0, p0, 3, 6, 2); break;                     // OVER on a cell whose pixels are its paper: ink where the pattern is set
    case 'KEEP': b.setMode(2); b.winBytes(0, 6, [2, 7, 0]); letter(0, 0, p0, 1, 2, 0x04); letter(0, 0, p0, 1, 2, 0x10); break;          // the second takes BRIGHT from the cell (ink 1 becomes 9), not from its own flags
    case 'ROWB': b.setMode(2); b.winBytes(0, 6, [2, 7, 0]); letter(0, 0, [0xF0, 0x0F, 0xAA, 0x55, 0x80, 0x01, 0x3C, 0xC3], 2, 5, 0); ask(13, 0, 0); break;
    case 'ANS16': b.setMode(2); ask(13, 0, 0); break;                                                                                 // sixteen reads: past eight the index must go on
    case 'POINTQ': b.setMode(2); ask(12, 5, 400); break;                                                                              // below the box (192 high): zeros (the plant removes the last bounds test)
    case 'LCOVER': b.setMode(2); b.winBytes(2, 0, [0, 0, 2, 2, 0, 0, 0, 7, 0]); b.selWin(0); letter(0, 0, p0, 2, 5, 0); break;          // a covered cell of window 0: nothing drawn
    case 'ASTALE': b.setMode(2); b.winBytes(0, 6, [2, 7, 0]); letter(0, 0, p0, 2, 5, 0); ask(13, 0, 0); ask(12, 400, 5); break;       // a 3-byte answer after an 11-byte one: bytes 3-15 read 0
    case 'FULL': b.setMode(2); b.winBytes(2, 0, [2, 1, 3, 1, 3, 1, 3, 6, 0]); b.selWin(2); cursor(pats(1, 1)[0], 40); box(0, 0, 8, 8); b.R(REG.command, 40); break;                          // a full window, then another command: $52 reads 0 again
    case 'STOPST': b.setMode(2); b.winBytes(2, 0, [2, 1, 3, 1, 3, 1, 3, 6, 0]); b.selWin(2); b.params(16, pats(2, 1)[0]); b.command(3, { cmd: 3, mode: 2, win: 2, cur: 'full' }); b.W(REG.command, 0, 5); b.R(REG.command, 12); break;   // a stop right after a full status: the late act is ignored
    case 'STATREL': b.setMode(2); b.winBytes(2, 0, [2, 1, 3, 1, 3, 1, 3, 6, 0]); b.selWin(2); cursor(pats(3, 1)[0], 0); b.R(REG.command, 12); break;   // a refused (full) command 3 read at once: busy must read clear ($41), as JS; a stpend released at the status act reads $C1
    case 'KEY': b.setMode(2); keyed(0, 0, 40, 8, 50, 20, 0x55); break;                                                           // 256 colours: a source pixel whose low half equals the key's is skipped though the key differs
    case 'GRABOUT': b.setMode(2); grab(-4, -3, 1); break;                                                                          // pixels outside the picture are 0
    case 'GRAB16': b.setMode(3); b.winBytes(0, 6, [2, 7, 0]); letter(0, 0, p0, 5, 9, 0); letter(1, 0, [0xAA, 0x55, 0xF0, 0x0F, 0x3C, 0xC3, 0x81, 0x7E], 6, 3, 0); grab(0, 0, 2); break;   // 16 colours: the left pixel of a byte is its high half
    default: throw new Error('no planted M4 sequence ' + name);
  }
  const [kind, cmd, row] = M4_PLANTS[name];
  return done(name, { expect: { kind, cmd, item: kind === 'memory' ? 2 * 192 : row ?? 0 } });      // row: the picture row the fault shows first (KEY: the destination's first row, 20)      // memory: the hash of video memory outside the pictures comes after 2 x 192 picture rows (modes 2 and 3)
}
