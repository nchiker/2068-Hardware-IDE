// The drawing commands of docs/SCLD2_DRAWING_BRIEF.md (parts L1 to L4; the demo has tests/scld2-draw-demo.mjs): the colour rule (parameter 15 bit 1) for commands 4, 7 and 8, command 4's OVER, FLIP and
// outline, $52 bit 5 "flip pending", commands 12 (FILL), 13 (the string) and 14 (CIRCLE). The chip is compared with plain models written here from the brief (they share no code with the chip),
// the old values of parameter 15 with the chip as it was (read from git), and planted faults (a copy of core/scld2.js with one change) must each be found.
//   node tests/scld2-draw.mjs
"use strict";
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createScld2, VID, COMMAND, STATUS, DRAW15, SLOT_RATE, PICTURE_BYTES, COLOUR_OP, LATCH_LINE, TICKS_PER_LINE, MODES } from '../core/scld2.js';
import { MASTER_HZ, TICKS_PER_FRAME } from '../core/clock.js';
import { checker } from './lib.mjs';

const { check, done } = checker();
const ROOT = fileURLToPath(new URL('..', import.meta.url)), OUT = ROOT + 'out/tests/scld2-draw';
const OLD_COMMIT = '3f02eb0';                              // core/scld2.js before the drawing commands
mkdirSync(OUT, { recursive: true });

// ---- loading changed copies of the chip -------------------------------------------------------------------------------
const rewrite = (source) => source.replace(/from '\.\//g, `from '${new URL('../core/', import.meta.url).href}`);
async function chipFrom(name, source) {
  const file = `${OUT}/${name}.mjs`;
  writeFileSync(file, rewrite(source));
  return (await import(file)).createScld2;
}
const SOURCE = readFileSync(ROOT + 'core/scld2.js', 'utf8');
// A planted fault: each [from, to] must be found exactly once.
async function planted(name, ...changes) {
  let source = SOURCE;
  for (const [from, to] of changes) {
    const parts = source.split(from);
    if (parts.length !== 2) throw new Error(`plant ${name}: "${from}" found ${parts.length - 1} times`);
    source = parts.join(to);
  }
  return chipFrom(`plant-${name}`, source);
}
const oldSource = execFileSync('git', ['show', `${OLD_COMMIT}:core/scld2.js`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 24 });
const createOld = await chipFrom('before', oldSource);

// ---- a chip driven as a program drives it ----------------------------------------------------------------------------
function chipOf(create, options) {
  const bus = { frameStart: 0, ticks: 0, stall(to) { bus.ticks = Math.max(bus.ticks, to); } };
  const stub = { ram: new Uint8Array(0x10000), bus, flashing: false, runTo() {}, follower: null };
  const c = create(stub, options);
  const k = { c, bus, stub,
    w: (r, v) => c.write(r, v, bus.ticks), r: (r) => c.read(r, bus.ticks),
    params(at, bytes) { k.w(VID.pindex, at); for (const b of bytes) k.w(VID.pdata, b); },
    words(at, values) { k.params(at, values.flatMap((v) => [v & 255, (v >> 8) & 255])); },
    window(n, bytes, from = 0) { k.w(VID.window, n); k.w(VID.rindex, from); for (const b of bytes) k.w(VID.rdata, b); },
    run(n) { k.w(VID.command, n); },
    // The slots the engine is busy for (the engine free first).
    slots(n) {
      bus.ticks = Math.max(bus.ticks, c.freeAt(bus.ticks));
      const from = bus.ticks; k.run(n);
      return (c.freeAt(from) - from) * SLOT_RATE / MASTER_HZ;
    },
  };
  return k;
}
const slotsOk = (measured, slots) => Math.abs(measured - slots) < 1 || Math.abs(measured - Math.ceil(slots * MASTER_HZ / SLOT_RATE) * SLOT_RATE / MASTER_HZ) < 1e-6;
let seed = 1;
const random = (n) => { seed = (seed * 1103515245 + 12345) & 0x7FFFFFFF; return (seed >> 8) % n; };
const pick = (list) => list[random(list.length)];

// ---- the plain model --------------------------------------------------------------------------------------------------
const PIX = (mode) => MODES[mode];
// A picture as colour numbers, one a byte, and a record a cell.
function modelOf(mode) {
  const { width, height, colours, cols, rows } = PIX(mode);
  return { mode, width, height, colours, cols, rows, mask: colours === 256 ? 255 : 15,
    dots: new Uint8Array(width * height), rec: Array.from({ length: cols * rows }, () => ({ ink: 0, paper: 7, flags: 0 })), covered: new Set() };
}
const shade = (m, c, bright) => (bright && c < 8 ? c + 8 : c) & m.mask;
// Load a model's picture and records into a chip (the picture straight into video memory, picture 0).
function load(k, m, p = 0) {
  const base = p * PICTURE_BYTES;
  if (m.colours === 256) k.c.ram.set(m.dots, base);
  else for (let i = 0; i < m.dots.length; i += 2) k.c.ram[base + i / 2] = (m.dots[i] << 4) | m.dots[i + 1];
  k.w(VID.recordIndex, 0);
  for (const r of m.rec) { k.w(VID.recordData, r.ink); k.w(VID.recordData, r.paper); k.w(VID.recordData, r.flags); }
}
function dotsOf(k, m, p = 0) {
  const base = p * PICTURE_BYTES;
  if (m.colours === 256) return k.c.ram.slice(base, base + m.dots.length);
  const out = new Uint8Array(m.dots.length);
  for (let i = 0; i < out.length; i += 2) { out[i] = k.c.ram[base + i / 2] >> 4; out[i + 1] = k.c.ram[base + i / 2] & 15; }
  return out;
}
// '' or what differs, in picture p.
function compare(k, m, p = 0) {
  const got = dotsOf(k, m, p);
  for (let i = 0; i < got.length; i++) if (got[i] !== m.dots[i]) return `dot ${i % m.width},${i / m.width | 0} is ${got[i]}, not ${m.dots[i]}`;
  for (let n = 0; n < m.rec.length; n++) {
    const a = k.c.record(n, p), b = m.rec[n];
    if (a.ink !== b.ink || a.paper !== b.paper || a.flags !== b.flags) return `record ${n} is ${a.ink},${a.paper},${a.flags}, not ${b.ink},${b.paper},${b.flags}`;
  }
  return '';
}
// A picture of blocks and speckle in a few colours, and records that match some cells only.
function scramble(m, colours) {
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) m.dots[y * m.width + x] = random(5) === 0 ? pick(colours) : colours[((x >> 3) + (y >> 3)) % colours.length];
  for (const r of m.rec) { r.ink = pick(colours); r.paper = pick(colours); r.flags = pick([0, 0, 4, 8, 12]); }
}
const PALE = [0, 1, 3, 7, 9, 12, 14, 15];
const cellDots = (m, cell) => { const out = [], x0 = (cell % m.cols) * 8, y0 = (cell / m.cols | 0) * 8; for (let y = y0; y < y0 + 8; y++) for (let x = x0; x < x0 + 8; x++) out.push(y * m.width + x); return out; };
const cellOf = (m, x, y) => (y >> 3) * m.cols + (x >> 3);
// Brief 3.1 step 4: a cell whose record is not want is redrawn in its two colours.
function take(m, cell, want) {
  const r = m.rec[cell];
  if (r.ink === want.ink && r.paper === want.paper && r.flags === want.flags) return false;
  for (const i of cellDots(m, cell)) m.dots[i] = m.dots[i] === r.paper ? want.paper : want.ink;
  m.rec[cell] = { ...want };
  return true;
}
// Brief 3.1 steps 1-5 for one dot of command 7 or 8. box: the window's, in dots; h: the area's height for a line.
function modelPoint(m, box, x, y, ink, paper, flags, rule, height) {
  if (x < 0 || y < 0 || x >= box.width || y >= height) return;
  const px = box.left + x, py = box.top + y, cell = cellOf(m, px, py);
  if (box.clipped && m.covered.has(cell)) return;
  if (flags & 0x10) flags = (flags & ~4) | (m.rec[cell].flags & 4);
  if (flags & 0x20) flags = (flags & ~8) | (m.rec[cell].flags & 8);
  const want = { ink: shade(m, ink, flags & 4), paper: shade(m, paper, flags & 4), flags: flags & 12 };
  if (rule) take(m, cell, want);
  const r = m.rec[cell], at = py * m.width + px, set = m.dots[at] !== r.paper;
  let on;
  if (flags & 2) on = (flags & 1) ? set : !set;
  else on = !(flags & 1);
  m.dots[at] = on ? want.ink : r.paper;
  m.rec[cell] = rule ? want : { ink: on ? want.ink : r.ink, paper: r.paper, flags: want.flags };
}
// Brief 4: command 4. The dots of the box (or its frame) that are inside the window, cell by cell.
function modelBox(m, box, x, y, w, h, p15, inks) {
  const flags = inks.flags & 12, want = { ink: shade(m, inks.ink, flags & 4), paper: shade(m, inks.paper, flags & 4), flags };
  const op = (p15 >> 2) & 3, rule = (p15 & 2) !== 0 && op !== 2, outline = (p15 & 16) !== 0;
  const cells = new Map();
  if (w > 0 && h > 0) for (let dy = Math.max(y, 0); dy < Math.min(y + h, box.height); dy++) for (let dx = Math.max(x, 0); dx < Math.min(x + w, box.width); dx++) {
    if (outline && dx !== x && dx !== x + w - 1 && dy !== y && dy !== y + h - 1) continue;
    const px = box.left + dx, py = box.top + dy, cell = cellOf(m, px, py);
    if (box.clipped && m.covered.has(cell)) continue;
    if (!cells.has(cell)) cells.set(cell, []);
    cells.get(cell).push(py * m.width + px);
  }
  for (const [cell, dots] of cells) {
    if (rule) take(m, cell, want);
    const r = m.rec[cell];
    for (const at of dots) {
      if (op === 0) m.dots[at] = p15 & 1 ? want.paper : want.ink;
      else if (op === 1) m.dots[at] = m.dots[at] === r.paper ? want.ink : r.paper;
      else m.dots[at] = m.dots[at] === r.paper ? r.ink : r.paper;
    }
    if (rule) m.rec[cell] = { ...want };
    else if (op === 1) m.rec[cell] = { ink: want.ink, paper: r.paper, flags };
  }
}
// Brief 7's line: stock DRAWLN's points, the first left out: the short side after i steps is floor((L/2 + i x S) / L).
function linePoints(x0, y0, x1, y1) {
  const dx = x1 - x0, dy = y1 - y0, across = Math.abs(dx), down = Math.abs(dy), long = Math.max(across, down), short = Math.min(across, down), out = [];
  for (let i = 1; i <= long; i++) {
    const s = Math.floor((Math.floor(long / 2) + i * short) / long);
    out.push(across >= down ? [x0 + Math.sign(dx) * i, y0 + Math.sign(dy) * s] : [x0 + Math.sign(dx) * s, y0 + Math.sign(dy) * i]);
  }
  return out;
}

// ---- L1: the colour rule and the box operations, against the model ----------------------------------------------------
// One random scene: windows, register set, parameters; the commands the chip and the model both do.
function scene(create, mode, run, trials, filter = () => true) {
  seed = run * 977 + mode * 31 + 5;
  const m = modelOf(mode), k = chipOf(create);
  k.w(VID.mode, mode);
  const colours = m.colours === 256 ? [...PALE, 5, 200] : PALE;
  // Window 0's record; window 3 inside the picture; window 2 open in the middle (its cells are covered for window 0).
  const w0 = [0, 0, m.cols, m.rows, 0, 0, pick(colours), pick(colours), random(16)];
  const w3 = [1, 1, 14, 11, 0, 0, pick(colours), pick(colours), random(16)];
  const w2 = [4, 3, 6, 5];
  k.window(0, w0.slice(4), 4); k.window(3, w3); k.window(2, w2);
  for (const [left, top, width, height] of [w3, w2]) for (let r = top; r < top + height; r++) for (let c = left; c < left + width; c++) m.covered.add(r * m.cols + c);   // both are open windows 2-7
  const regset = run & 1, n = run & 2 ? 3 : 0;
  k.w(VID.regset, regset);
  const rom = { 26: pick(colours), 27: pick(colours), 28: random(64), 29: pick(colours), 30: pick(colours), 31: pick([0, 4, 8, 12]) };
  k.params(26, [26, 27, 28, 29, 30, 31].map((i) => rom[i]));
  k.w(VID.window, n);
  scramble(m, colours);
  load(k, m);
  const basic = regset === 1 && n === 0 && mode >= 3;
  const record = n === 3 ? w3 : w0;
  // Window 0 is the whole screen in every mode here (the stock view's place is 0, 0); window 3 is its own box.
  const box = n === 0 ? { left: 0, top: 0, width: m.width, height: m.height, clipped: true } : { left: 8, top: 8, width: w3[2] * 8, height: w3[3] * 8, clipped: false };
  const clears = basic ? { ink: rom[29], paper: rom[30], flags: rom[31] } : { ink: record[6], paper: record[7], flags: record[8] };
  const draws = basic ? { ink: rom[26], paper: rom[27], flags: rom[28] } : { ink: record[6], paper: record[7], flags: record[8] & 15 };
  const span = (size) => random(size + 40) - 20;
  for (let trial = 0; trial < trials; trial++) {
    const what = pick([4, 4, 7, 8, 8]);
    if (!filter(what)) continue;
    const p15 = pick([2, 2, 6, 10, 18, 22, 26, 4, 8, 16, 20, 24, 3, 19]);
    let said;
    if (what === 4) {
      const x = span(box.width), y = span(box.height), w = random(3) === 0 ? random(3) : random(60), h = random(3) === 0 ? random(3) : random(40);
      k.words(0, [x, y, w, h]); k.params(15, [p15]); k.run(COMMAND.box);
      modelBox(m, box, x, y, w, h, p15, clears);
      said = `box ${x},${y} ${w}x${h} 15=${p15}`;
    } else {
      const rule = (p15 & 2) !== 0, x = span(box.width), y = span(box.height);
      k.params(15, [p15]);
      if (what === 8) {
        k.words(0, [x, y]); k.run(COMMAND.point);
        modelPoint(m, box, x, y, draws.ink, draws.paper, draws.flags, rule, box.height);
        said = `point ${x},${y} 15=${p15}`;
      } else {
        const tx = x + random(81) - 40, ty = y + random(61) - 30, area = random(3) === 0 ? random(box.height) : 0;
        k.words(0, [x, y]); k.words(8, [tx, ty]); k.words(12, [area]); k.params(14, [0]); k.params(15, [p15]); k.run(COMMAND.line);
        for (const [px, py] of linePoints(x, y, tx, ty)) modelPoint(m, box, px, py, draws.ink, draws.paper, draws.flags, rule, area && area < box.height ? area : box.height);
        said = `line ${x},${y} to ${tx},${ty} area ${area} 15=${p15}`;
      }
    }
    const wrong = compare(k, m);
    if (wrong) return `mode ${mode}, set ${regset}, window ${n}, ${said}: ${wrong}`;
  }
  return '';
}
const rules = (create, filter) => {
  for (let mode = 1; mode <= 6; mode++) for (let run = 0; run < 4; run++) {
    const wrong = scene(create, mode, run, mode < 5 ? 60 : 25, filter);
    if (wrong) return wrong;
  }
  return '';
};
{
  const wrong = rules(createScld2);
  check('commands 4, 7, 8 with parameter 15 (colour rule, OVER, FLIP, outline, both register sets, windows 0 and 3, covered cells, area height), modes 1-6: every dot and record as the plain model', wrong === '', wrong);
}

// The box's edges: outline 1 x 1, 1 x n, n x 1, 2 x 2, each edge off the window, sizes of 0 and less; FLIP twice gives the picture back.
function boxEdges(create) {
  for (const mode of [2, 3]) {
    seed = 99 + mode;
    const m = modelOf(mode), k = chipOf(create);
    k.w(VID.mode, mode); scramble(m, PALE); load(k, m);
    k.window(0, [1, 6, 0], 6);
    const box = { left: 0, top: 0, width: m.width, height: m.height, clipped: true }, inks = { ink: 1, paper: 6, flags: 0 };
    const cases = [[5, 5, 1, 1], [20, 3, 1, 30], [3, 20, 30, 1], [40, 40, 2, 2], [8, 8, 8, 8], [16, 16, 8, 1], [-5, 10, 20, 20], [m.width - 10, 10, 20, 20], [10, -5, 20, 20],
      [10, m.height - 10, 20, 20], [-4, -4, m.width + 8, m.height + 8], [30, 30, 0, 5], [30, 30, 5, -1], [30, 30, -5, -5]];
    for (const [x, y, w, h] of cases) for (const p15 of [16, 18, 20, 22, 24, 4, 6, 8]) {
      k.words(0, [x, y, w, h]); k.params(15, [p15]); k.run(COMMAND.box);
      modelBox(m, box, x, y, w, h, p15, inks);
      const wrong = compare(k, m);
      if (wrong) return `mode ${mode}, box ${x},${y} ${w}x${h} 15=${p15}: ${wrong}`;
    }
    // FLIP twice, over cells of two colours only, gives the same picture and records.
    const two = modelOf(mode);
    for (let i = 0; i < two.dots.length; i++) two.dots[i] = random(2) ? 2 : 6;
    for (const r of two.rec) { r.ink = 2; r.paper = 6; }
    load(k, two);
    k.words(0, [3, 5, 101, 77]); k.params(15, [8]); k.run(COMMAND.box); k.run(COMMAND.box);
    const wrong = compare(k, two);
    if (wrong) return `FLIP twice, mode ${mode}: ${wrong}`;
    // Operation 3 is refused and draws nothing.
    k.params(15, [12]); k.run(COMMAND.box);
    if (!(k.r(VID.command) & STATUS.refused)) return 'operation 3 is not refused';
    if (compare(k, two)) return 'operation 3 drew something';
  }
  return '';
}
{ const wrong = boxEdges(createScld2); check('command 4: outline 1 x 1, 1 x n, n x 1, each edge off the screen, width or height 0 or less; FLIP twice gives the picture back; operation 3 refused', wrong === '', wrong); }

// The charges of brief 3.3 and 4.5.
function charges(create) {
  const wrong = [];
  const chip = (mode) => { const k = chipOf(create); k.w(VID.mode, mode); k.window(0, [2, 5, 0], 6); return k; };
  const box = (mode, p15, expected, w = PIX(mode).width, h = PIX(mode).height) => {
    const k = chip(mode); k.words(0, [0, 0, w, h]); k.params(15, [p15]);
    const got = k.slots(COMMAND.box);
    if (!slotsOk(got, expected)) wrong.push(`box mode ${mode} 15=${p15}: ${got.toFixed(1)} slots, not ${expected}`);
  };
  box(2, 2, 24576); box(2, 6, 49152); box(2, 8, 49152); box(4, 8, 98304); box(2, 18, 7168); box(2, 22, 7168); box(1, 2, 768 * 16);
  box(2, 2, 64, 1, 1);                                     // a cell part of the way: read and written
  // A line of 256 dots over 32 new cells in mode 2: 32 x 64 + 256 = 2,304; again on the same cells: the dots alone.
  const k = chip(2); k.words(0, [-1, 4]); k.words(8, [255, 4]); k.words(12, [0]); k.params(14, [0]); k.params(15, [2]);
  const first = k.slots(COMMAND.line), again = k.slots(COMMAND.line);
  if (!slotsOk(first, 2304) || !slotsOk(again, 256)) wrong.push(`line: ${first.toFixed(1)} then ${again.toFixed(1)} slots, not 2304 and 256`);
  return wrong.join('; ');
}
{ const wrong = charges(createScld2); check('charges: whole-screen BLOCK 24,576, INVERT 49,152 (mode 4: 98,304), FRAME 7,168; a line over 32 new cells 2,304 slots', wrong === '', wrong); }

// Parameter 15 = 0 and 1 (all a program could write before) and lines and points with them left behind: as the chip before, picture, records and time. In version 2
// every value of parameter 15 behaves as before.
function asBefore(create, options, values, boxes) {
  seed = 4242;
  for (let mode = 1; mode <= 6; mode++) {
    const a = chipOf(createOld), b = chipOf(create, options), both = [a, b];
    const m = modelOf(mode); scramble(m, PALE);
    for (const k of both) { k.w(VID.mode, mode); load(k, m); k.window(2, [3, 3, 4, 4]); k.w(VID.window, 0); k.window(0, [1, 5, 4], 6); }
    for (let n = 0; n < boxes; n++) {
      const x = random(m.width + 40) - 20, y = random(m.height + 40) - 20, w = random(80), h = random(60), p15 = pick(values);
      const round = random(3) === 0 ? (v) => v & ~7 : (v) => v;
      const what = n % 4 === 3 ? pick([COMMAND.line, COMMAND.point]) : COMMAND.box;
      let times = [];
      for (const k of both) {
        k.words(0, [round(x), round(y), round(w), round(h)]); k.words(8, [x + 17, y - 9]); k.words(12, [0]); k.params(14, [0]); k.params(15, [p15]);
        times.push(k.slots(what));
      }
      if (times[0] !== times[1]) return `mode ${mode}, command ${what}, 15=${p15}: ${times[1]} slots, ${times[0]} before`;
      if (n % 25 === 24 || n === boxes - 1) {
        const len = a.c.ram.length;
        for (let i = 0; i < len; i++) if (a.c.ram[i] !== b.c.ram[i]) return `mode ${mode}, step ${n}: video memory differs at ${i}`;
        for (let i = 0; i < m.rec.length; i++) if (JSON.stringify(a.c.record(i)) !== JSON.stringify(b.c.record(i))) return `mode ${mode}, step ${n}: record ${i} differs`;
      }
    }
  }
  return '';
}
{
  const wrong = asBefore(createScld2, undefined, [0, 1], 500);
  check(`500 random boxes, lines and points in each mode with parameter 15 = 0 and 1: picture, records and time as the chip of ${OLD_COMMIT}`, wrong === '', wrong);
  const all = asBefore(createScld2, { version: 2 }, [0, 1, 2, 6, 8, 16, 18, 32, 255], 120);
  check(`version 2 of the lab's chip: every value of parameter 15 behaves as the chip of ${OLD_COMMIT}`, all === '', all);
}

// $52 bit 5, flip pending.
function flipBit(create) {
  const k = chipOf(create), pending = () => (k.r(VID.command) & STATUS.flipPending) !== 0;
  const at = (line, frame = 0) => { k.bus.frameStart = frame * TICKS_PER_FRAME; k.bus.ticks = k.bus.frameStart + line * TICKS_PER_LINE; };
  for (const mode of [1, 2, 3, 4, 5, 6]) {
    at(2); k.w(VID.mode, mode);
    if (pending()) return 'set after a mode write';
    k.w(0x46, 1);
    if (!pending()) return `mode ${mode}: not set by a write of $46`;
    if (!pending()) return 'cleared by reading';
    at(LATCH_LINE - 1);
    if (!pending()) return 'cleared before line 39';
    at(LATCH_LINE);
    if (pending()) return 'still set at line 39';
    at(60); k.w(0x46, 1);                                 // the picture already shown, after line 39: waits for the next frame's
    if (!pending()) return 'not set for the picture already shown';
    k.c.tick(); at(10, 1);
    if (!pending()) return 'cleared before the next frame reaches line 39';
    at(LATCH_LINE + 1, 1);
    if (pending()) return 'still set in the next frame';
    k.c.tick(); at(5, 2); k.w(0x46, 0); k.w(VID.command, COMMAND.stop);
    if (!pending()) return 'command 0 cleared it';
    k.w(VID.mode, mode);
    if (pending()) return 'a mode write does not clear it';
    k.c.tick(); at(3, 3);
  }
  const old = chipOf(create, { version: 2 }); old.w(VID.mode, 2); old.w(0x46, 1);
  if (old.r(VID.command) & STATUS.flipPending) return 'version 2 sets it';
  return '';
}
{ const wrong = flipBit(createScld2); check('$52 bit 5: set by a write of $46 (also for the picture shown), until line 39 changes the picture; not cleared by reading or command 0; a mode write clears it; 0 in version 2', wrong === '', wrong); }

// Version 2 has none of the commands of the brief.
{
  const k = chipOf(createScld2, { version: 2 }); k.w(VID.mode, 2); k.run(12);
  check('version 2: command 12 is refused; $40 reads 2 in version 2 and 3 in version 3', (k.r(VID.command) & STATUS.refused) !== 0 && k.r(VID.version) === 2 && chipOf(createScld2).r(VID.version) === 3);
}

// ---- L1: planted faults -----------------------------------------------------------------------------------------------
const plantsL1 = [
  ['paper not taken', rules, ['clash = clashPaper !== null;\n    if (clash && recolour', 'clash = clashPaper !== null;\n    if (clash) clashPaper = recPaper[cell];\n    if (clash && recolour']],
  ['old dots tested with the new paper', rules, ['setPixel(x, y, getPixel(x, y) === old ? paper : ink);', 'setPixel(x, y, getPixel(x, y) === paper ? paper : ink);']],
  ['one flag left out of the compare', rules, ['recFlags[cell] === flags) return false;', '(recFlags[cell] & 4) === (flags & 4)) return false;']],
  ['a clipped dot touches its cell', rules, ['if (x < 0 || y < 0 || x >= box.width || y >= box.height) return;\n    const px', 'if (x < 0 || y < 0 || x >= box.width || y >= box.height) { if (clashPaper !== null && x >= 0 && y >= 0 && x < box.width) recolour(cellAt(box.left + x, Math.min(box.top + y, shapeNow.height - 1)), shade(ink, flags & 4), shade(clashPaper, flags & 4), flags & 0x0C); return; }\n    const px']],
  ['a corner drawn twice', boxEdges, ['boxCells(p, n, x, y + 1, 1, h - 2, want);', 'boxCells(p, n, x, y, 1, h, want);']],
  ['FLIP changes the record', boxEdges, ["else if (op === BOX_OVER) setRecord(cell, ink, oldPaper, flags);", "else if (op === BOX_OVER) setRecord(cell, ink, oldPaper, flags);\n      else if (op === BOX_FLIP) setRecord(cell, oldPaper, oldInk, flags);"]],
  ['flip pending cleared by reading', flipBit, ['return status | (tick < busyUntil ? STATUS.busy : 0) | (drawing && shownDirty ? STATUS.flipPending : 0);', 'const was = drawing && shownDirty; shownDirty = false; return status | (tick < busyUntil ? STATUS.busy : 0) | (was ? STATUS.flipPending : 0);']],
];
for (const [name, test, ...changes] of plantsL1) {
  const wrong = test(await planted(name.replace(/\W+/g, '-'), ...changes));
  check(`planted fault found: ${name}`, wrong !== '', wrong.slice(0, 160));
}

// ---- L2: FILL (command 12) --------------------------------------------------------------------------------------------
const FILL_SEED = (k, x, y, p15) => { k.words(0, [x, y]); k.params(15, [p15]); };
// Brief 5.2 and 5.3 step 5 as a plain flood fill: neighbours left, right, up, down; covered cells are walls. The painted cells, in painting order, each a
// function that paints it in the model.
function modelFillCells(m, sx, sy, p15, inks) {
  if (sx < 0 || sy < 0 || sx >= m.width || sy >= m.height || m.covered.has(cellOf(m, sx, sy))) return [];
  const byColour = (p15 & DRAW15.ruleB) !== 0, seedColour = m.dots[sy * m.width + sx];
  const isSet = (i) => m.dots[i] !== m.rec[cellOf(m, i % m.width, i / m.width | 0)].paper;
  const seedSet = isSet(sy * m.width + sx);
  const open = (i) => !m.covered.has(cellOf(m, i % m.width, i / m.width | 0)) && (byColour ? m.dots[i] === seedColour : isSet(i) === seedSet);
  const reached = new Uint8Array(m.dots.length), stack = new Int32Array(m.dots.length);
  let top = 0;
  stack[top++] = sy * m.width + sx; reached[sy * m.width + sx] = 1;
  while (top) {
    const i = stack[--top], x = i % m.width, y = i / m.width | 0;
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const nx = x + dx, ny = y + dy, n = ny * m.width + nx;
      if (nx < 0 || ny < 0 || nx >= m.width || ny >= m.height || reached[n] || !open(n)) continue;
      reached[n] = 1; stack[top++] = n;
    }
  }
  const flags = inks.flags & 12, want = { ink: shade(m, inks.ink, flags & 4), paper: shade(m, inks.paper, flags & 4), flags };
  const colour = p15 & 1 ? want.paper : want.ink, rule = (p15 & 2) !== 0, out = [];
  for (let cell = 0; cell < m.rec.length; cell++) {
    const dots = cellDots(m, cell).filter((i) => reached[i]);
    if (!dots.length) continue;
    out.push(() => {
      if (rule) take(m, cell, want);
      for (const i of dots) m.dots[i] = colour;
      if (rule || dots.length === 64) m.rec[cell] = { ...want };
    });
  }
  return out;
}
function modelFill(m, sx, sy, p15, inks) {
  const cells = modelFillCells(m, sx, sy, p15, inks);
  for (const paint of cells) paint();
  return cells.length;
}
// The memory slots of brief 5.3 and 5.5, counted by a second working of the method on a byte a dot (before the model paints): every 32-dot word of W or P
// read or written 2 slots, a row looked at its picture words and its words of both maps, a painted cell row its eight rows of both maps, a painted cell 64 or 32.
function modelSlots(m, sx, sy, p15) {
  if (sx < 0 || sy < 0 || sx >= m.width || sy >= m.height || m.covered.has(cellOf(m, sx, sy))) return 0;
  const { width, height } = m, words = width / 32, bits = m.colours === 256 ? 8 : 4;
  const byColour = (p15 & DRAW15.ruleB) !== 0, seedColour = m.dots[sy * width + sx], setAt = (x, y) => m.dots[y * width + x] !== m.rec[cellOf(m, x, y)].paper;
  const seedSet = setAt(sx, sy);
  const rows = new Map(), waiting = new Set(), used = new Set();
  let slots = 0;
  const look = (y) => {
    if (rows.has(y)) return rows.get(y);
    slots += width * bits / 16 + words * 4;
    const open = new Uint8Array(width);
    for (let x = 0; x < width; x++) open[x] = !m.covered.has(cellOf(m, x, y)) && (byColour ? m.dots[y * width + x] === seedColour : setAt(x, y) === seedSet) ? 1 : 0;
    const row = { open, got: new Uint8Array(width) };
    rows.set(y, row);
    return row;
  };
  const any = (a, from) => { for (let x = from; x < from + 32; x++) if (a[x]) return true; return false; };
  // carried: 0, or the column (first or last of the word) a dot comes in at, as the column plus 1.
  const word = (y, i, carried, state) => {
    const { open, got } = rows.get(y), from = i * 32;
    slots += 2;
    if (!any(got, from) && !carried) return [];
    slots += 2;
    const grown = new Uint8Array(32), stack = [];
    for (let x = from; x < from + 32; x++) if (open[x] && (got[x] || carried === x + 1)) stack.push(x);
    while (stack.length) {
      const x = stack.pop();
      if (grown[x - from]) continue;
      grown[x - from] = 1;
      for (const n of [x - 1, x + 1]) if (n >= from && n < from + 32 && open[n] && !grown[n - from]) stack.push(n);
    }
    const list = [];
    for (let k = 0; k < 32; k++) if (grown[k]) list.push(from + k);
    if (!list.length) return list;
    for (const x of list) { open[x] = 0; got[x] = 1; }
    slots += 4;
    for (const v of [y - 1, y + 1]) {
      if (v < 0 || v >= height) continue;
      const beside = look(v);
      slots += 4;
      const fresh = list.filter((x) => beside.open[x] && !beside.got[x]);
      if (!fresh.length) continue;
      for (const x of fresh) beside.got[x] = 1;
      slots += 2;
      waiting.add(v);
    }
    if (grown[0] && i > 0) {
      slots += 2;
      if (open[from - 1]) { if (!got[from - 1]) { got[from - 1] = 1; slots += 4; } state.again = true; }
    }
    return list;
  };
  const spread = (y) => {
    waiting.delete(y); used.add(y);
    const state = { again: false };
    let carried = 0;
    for (let i = 0; i < words; i++) carried = word(y, i, carried, state).includes(i * 32 + 31) && i + 1 < words ? (i + 1) * 32 + 1 : 0;
    if (!state.again) return;
    carried = 0;
    for (let i = words - 1; i >= 0; i--) carried = word(y, i, carried, state).includes(i * 32) && i > 0 ? i * 32 : 0;
  };
  look(sy).got[sx] = 1;
  waiting.add(sy);
  for (let down = true; waiting.size; down = !down) for (let y = down ? 0 : height - 1; y >= 0 && y < height; y += down ? 1 : -1) if (waiting.has(y)) spread(y);
  const lines = [...used], first = Math.min(...lines) >> 3, last = Math.max(...lines) >> 3;
  slots += (last - first + 1) * 8 * words * 4;
  const painted = new Set();
  for (const [y, { got }] of rows) for (let x = 0; x < width; x++) if (got[x]) painted.add(cellOf(m, x, y));
  return slots + painted.size * (m.colours === 256 ? 64 : 32);
}
const answerOf = (k) => { k.w(VID.aindex, 0); return k.r(VID.adata); };
// Video memory, the maps among it, holds anything at power-on; and it holds what an earlier FILL left.
const JUNK = (() => { const bytes = new Uint8Array(64 * 8192); let s = 12345; for (let i = 0; i < bytes.length; i++) { s = (Math.imul(s, 1103515245) + 12345) >>> 0; bytes[i] = s >>> 16; } return bytes; })();
function soil(k, m, earlier) {
  k.c.ram.set(JUNK);
  if (!earlier) return;
  k.c.ram.fill(0, 0, m.width * m.height * (m.colours === 256 ? 2 : 1) / 2);
  FILL_SEED(k, 0, 0, DRAW15.ruleB);
  k.run(COMMAND.fill);
  k.c.freeAt(k.bus.ticks);
}

// A random picture with walls: blocks and speckle of two or three colours, records random, windows open in places.
function fillScene(create, mode, run, earlier) {
  seed = run * 131 + mode * 7 + 3;
  const m = modelOf(mode), k = chipOf(create);
  k.w(VID.mode, mode);
  const colours = [7, 1, 2].slice(0, 2 + (run & 1)), density = [3, 8, 20][run % 3];
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) m.dots[y * m.width + x] = random(density) === 0 ? colours[1] : colours[(run & 2) && ((x >> 4) + (y >> 4)) % 3 === 0 ? colours.length - 1 : 0];
  for (const r of m.rec) { r.ink = pick([1, 2, 4]); r.paper = pick([7, 7, 7, 1]); r.flags = pick([0, 4, 8]); }
  soil(k, m, earlier);
  load(k, m);
  const regset = (run >> 2) & 1, n = run % 4 === 3 ? 3 : 0;
  k.w(VID.regset, regset);
  const rom = [pick(PALE), pick(PALE), pick(PALE), pick(PALE), 0, pick(PALE)];
  k.params(29, [rom[0], rom[1], pick([0, 4, 8, 12])]);
  const w0 = [pick(PALE), pick(PALE), random(16)], w3 = [pick(PALE), pick(PALE), random(16)];
  k.window(0, w0, 6); k.window(3, w3, 6);
  if (run % 5 === 0) {                                     // open windows: walls
    for (const [at, shape] of [[2, [3, 2, 9, 7]], [5, [14, 8, 8, 10]]]) {
      k.window(at, shape);
      for (let r = shape[1]; r < shape[1] + shape[3]; r++) for (let c = shape[0]; c < shape[0] + shape[2]; c++) m.covered.add(r * m.cols + c);
    }
  }
  k.w(VID.window, n);
  const basic = regset === 1 && n === 0 && mode >= 3;
  const record = n === 3 ? w3 : w0;
  k.w(VID.pindex, 29);
  const perm = [k.r(VID.pdata), k.r(VID.pdata), k.r(VID.pdata)];
  const inks = basic ? { ink: perm[0], paper: perm[1], flags: perm[2] } : { ink: record[0], paper: record[1], flags: record[2] };
  const x = random(10) === 0 ? random(m.width + 20) - 10 : random(m.width), y = random(10) === 0 ? random(m.height + 20) - 10 : random(m.height);
  const p15 = pick([0, 1, 2, 3, 32, 34, 33]);
  return { m, k, x, y, p15, inks };
}
function fills(create) {
  for (let mode = 1; mode <= 6; mode++) for (let run = 0; run < (mode < 3 ? 24 : mode < 5 ? 16 : 8); run++) for (const earlier of [false, true]) {
    const { m, k, x, y, p15, inks } = fillScene(create, mode, run, earlier);
    FILL_SEED(k, x, y, p15);
    const slots = k.slots(COMMAND.fill), expected = modelSlots(m, x, y, p15);
    modelFill(m, x, y, p15, inks);
    const said = `mode ${mode}, run ${run}${earlier ? ' after an earlier FILL' : ''}, seed ${x},${y}, 15=${p15}`;
    const wrong = compare(k, m);
    if (wrong) return `${said}: ${wrong}`;
    if (!slotsOk(slots, expected)) return `${said}: ${slots.toFixed(1)} slots, the model counts ${expected}`;
    if (answerOf(k) !== 1) return `${said}: the answer is ${answerOf(k)}, not 1 (finished)`;
  }
  return '';
}
{ const wrong = fills(createScld2); check('FILL: rules A and B, both seeds, colour rule on and off, ink and paper, seeds off the picture and in covered cells, open windows as walls, both register sets, modes 1-6: every dot and record as a plain flood fill, answer 1', wrong === '', wrong); }

// The pictures of brief 5.5: open dots are drawn in ink 0 on paper 7. Each is filled at small (256 x 192) and full (512 x 384, 256 colours) size.
const spiral = (w, h) => {
  const on = new Uint8Array(w * h), at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : on[y * w + x]);
  let x = 0, y = 0, dx = 1, dy = 0, turns = 0;
  on[0] = 1;
  for (;;) {
    const nx = x + dx, ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= w || ny >= h || at(nx + dx, ny + dy)) { [dx, dy] = [-dy, dx]; if (++turns > 1) break; continue; }
    turns = 0; x = nx; y = ny; on[y * w + x] = 1;
  }
  return (px, py) => on[py * w + px];
};
let noise = 7;
const PICTURES = {
  blank: () => () => true,
  'box 20 x 20': () => (x, y) => x > 99 && x < 120 && y > 79 && y < 100,
  checkerboard: () => (x, y) => (x + y) & 1,
  comb: (w, h) => (x, y) => (x & 1) === 0 || y === h - 1,
  'snake of columns': (w, h) => (x, y) => (x & 1) === 0 || y === (x & 2 ? 0 : h - 1),
  'snake of rows': (w) => (x, y) => (y & 1) === 0 || x === (y & 2 ? 0 : w - 1),
  zigzag: (w, h) => (x, y) => {
    const band = y >> 2, r = y & 3, q = x & 3;
    if (r === 3) return band < (h >> 2) - 1 && x === (band & 1 ? 0 : w - 1);
    return q === 0 || q === 2 || (q === 1 ? r === 2 : r === 0) || x === w - 1;
  },
  spiral,
  random: (w, h) => { noise = 7; const r = Uint8Array.from({ length: w * h }, () => ((noise = (Math.imul(noise, 1103515245) + 12345) >>> 0) / 4294967296 < 0.63 ? 1 : 0)); return (x, y) => r[y * w + x] || x < 2; },
};
const SEEDS = { 'box 20 x 20': () => [110, 90], checkerboard: () => [1, 0], blank: (w, h) => [w / 2, h / 2], zigzag: (w, h) => [w / 2, (h >> 3) << 2] };
function pictureCase(create, mode, name) {
  const m = modelOf(mode), k = chipOf(create);
  k.w(VID.mode, mode);
  const open = PICTURES[name](m.width, m.height);
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) m.dots[y * m.width + x] = open(x, y) ? 0 : 7;
  soil(k, m, false);
  load(k, m);
  k.window(0, [2, 5, 4], 6);
  const [sx, sy] = (SEEDS[name] ?? (() => [0, 0]))(m.width, m.height);
  return { m, k, sx, sy, inks: { ink: 2, paper: 5, flags: 4 } };
}
// The slots of brief 5.5 (256 x 192 in mode 2, 512 x 384 in mode 6), colour rule on.
const SLOTS_55 = { blank: [116312, 466096], 'box 20 x 20': [5502, 10110], checkerboard: [666, 1258], comb: [122380, 484396], 'snake of columns': [1041760, 6531776],
  'snake of rows': [105082, 417530], zigzag: [574930, 3498994], spiral: [429094, 2450442] };   // random is not in the brief's table: compared only
function pictures(create, names = Object.keys(PICTURES), modes = [2, 6]) {
  for (const mode of modes) for (const name of names) {
    const { m, k, sx, sy, inks } = pictureCase(create, mode, name);
    FILL_SEED(k, sx, sy, DRAW15.rule | DRAW15.ruleB);
    const slots = k.slots(COMMAND.fill), expected = modelSlots(m, sx, sy, DRAW15.rule | DRAW15.ruleB);
    modelFill(m, sx, sy, DRAW15.rule | DRAW15.ruleB, inks);
    const wrong = compare(k, m);
    if (wrong) return `${name}, mode ${mode}: ${wrong}`;
    if (!slotsOk(slots, expected)) return `${name}, mode ${mode}: ${Math.round(slots)} slots, the model counts ${expected}`;
    if (!SLOTS_55[name]) continue;
    const want = SLOTS_55[name][mode === 2 ? 0 : 1];
    if (!slotsOk(slots, want)) return `${name}, mode ${mode}: ${Math.round(slots)} slots, the brief says ${want}`;
  }
  return '';
}
{ const wrong = pictures(createScld2); check('FILL: the pictures of brief 5.5 at 256 x 192 and 512 x 384 in 256 colours: as the plain fill, and their memory slots as the brief says (zigzag 3,498,994, under 0.26 s)', wrong === '', wrong); }

// Host time of the worst picture in Node, and the lab's time for it.
{
  const times = [];
  let slots = 0;
  for (let i = 0; i < 5; i++) {
    const { k, sx, sy } = pictureCase(createScld2, 6, 'snake of columns');
    FILL_SEED(k, sx, sy, 34);
    const from = performance.now();
    k.run(COMMAND.fill);
    times.push(performance.now() - from);
    slots = (k.c.freeAt(0)) * SLOT_RATE / MASTER_HZ;
  }
  check(`the worst picture tried (snake of columns, 512 x 384): ${(slots / SLOT_RATE * 1000).toFixed(0)} ms of the machine's time; host time in Node ${times.map((t) => t.toFixed(0)).join(', ')} ms`, slots > 6e6);
}

// Stop: command 0. A picture where every painted cell changes, so whole old, whole new and a mix can be told apart.
function stopCase(create) {
  const k = chipOf(create);
  k.w(VID.mode, 4);
  const m = modelOf(4);
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) m.dots[y * m.width + x] = x % 40 === 20 && y > 40 ? 1 : 7;   // a few walls
  soil(k, m, false);
  load(k, m);
  k.window(0, [2, 5, 0], 6);
  FILL_SEED(k, 1, 1, DRAW15.rule);
  const after = modelOf(4);
  after.dots.set(m.dots); after.rec = m.rec.map((r) => ({ ...r }));
  const cells = modelFill(after, 1, 1, DRAW15.rule, { ink: 2, paper: 5, flags: 0 });
  return { k, before: m, after, cells };
}
function stops(create) {
  // The whole time, from a FILL left to finish.
  const { k: whole } = stopCase(create);
  const total = whole.slots(COMMAND.fill) / SLOT_RATE * MASTER_HZ, cellTicks = 64 / SLOT_RATE * MASTER_HZ + 2;
  let previous = -1;
  const times = [0, 1, ...Array.from({ length: 18 }, (_, i) => Math.floor(total * (i + 1) / 19)), Math.ceil(total) - 1, Math.ceil(total) + 5];
  const seen = new Set();
  for (const at of times) {
    const { k, before, after, cells } = stopCase(create);
    k.bus.ticks = 1000;
    k.run(COMMAND.fill);
    k.bus.ticks = 1000 + at;
    k.w(VID.command, COMMAND.stop);
    const finished = at >= total;
    // Busy at most to the end of the cell in work.
    k.bus.ticks = 1000 + at + cellTicks;
    if (k.r(VID.command) & STATUS.busy) return `stop at ${at}: still busy a cell later`;
    const answer = answerOf(k);
    if (answer !== (finished ? 1 : 2)) return `stop at ${at} of ${total.toFixed(0)}: answer ${answer}`;
    // Cells in painting order: whole new ones, then whole old ones.
    let done = 0, old = false;
    const got = dotsOf(k, before);
    for (let cell = 0; cell < before.rec.length; cell++) {
      const dots = cellDots(before, cell), r = k.c.record(cell), matches = (m) => dots.every((i) => got[i] === m.dots[i]) && r.ink === m.rec[cell].ink && r.paper === m.rec[cell].paper && r.flags === m.rec[cell].flags;
      const same = dots.every((i) => before.dots[i] === after.dots[i]) && JSON.stringify(before.rec[cell]) === JSON.stringify(after.rec[cell]);
      if (matches(after) && !same) { if (old) return `stop at ${at}: cell ${cell} painted after one left out`; done++; }
      else if (matches(before)) { if (!same) old = true; }
      else return `stop at ${at}: cell ${cell} is neither old nor new (half a cell)`;
    }
    if (done < previous) return `stop at ${at}: ${done} cells painted, ${previous} at an earlier stop`;
    if (finished && done !== cells) return `stop after the end: ${done} of ${cells} cells`;
    previous = done;
    seen.add(done);
  }
  if (seen.size < 8) return `only ${seen.size} different stops`;
  // A stop before the painting starts leaves the picture as it was and is free at once.
  const { k, before } = stopCase(create);
  k.run(COMMAND.fill); k.bus.ticks += 100; k.w(VID.command, COMMAND.stop);
  if (k.r(VID.command) & STATUS.busy) return 'stopped while spreading: still busy';
  return compare(k, before);
}
{ const wrong = stops(createScld2); check('FILL stopped at 22 times: whole cells only, painted from the top, the rest as before (dots and record), free within the cell in work, answer 2 (1 after the end); stopped while spreading it changes nothing', wrong === '', wrong); }

// What ends a FILL for good, and what leaves it: reading $52 does not wait; a register write that waits ends it; so does a mode write. The watch waits.
function others(create) {
  const { k, after } = stopCase(create);
  k.run(COMMAND.fill);
  if (!(k.r(VID.command) & STATUS.busy)) return 'not busy';
  if (k.bus.ticks !== 0) return 'reading $52 waited';
  k.w(0x46, 1);                                             // waits for the end
  k.w(VID.command, COMMAND.stop);
  if (compare(k, after)) return `a stop after $46 waited: ${compare(k, after)}`;
  const dma = stopCase(create);
  dma.k.run(COMMAND.fill);
  const free = dma.k.c.freeAt(0);
  dma.k.w(VID.command, COMMAND.stop);
  if (!(free > 0) || compare(dma.k, dma.after)) return 'the DMA path does not end the FILL';
  const mode = stopCase(create);
  mode.k.run(COMMAND.fill); mode.k.w(VID.mode, 4);
  if (mode.k.r(VID.command) & STATUS.busy) return 'busy after a mode write';
  // The watch: a stock write while a FILL runs is drawn after it (modes 1 and 2).
  const watched = chipOf(create);
  watched.w(VID.mode, 2); watched.w(VID.link, 1);
  watched.window(0, [2, 5, 0], 6);
  FILL_SEED(watched, 100, 100, DRAW15.rule | DRAW15.ruleB);
  watched.run(COMMAND.fill);
  watched.stub.ram[0x4000] = 0xFF; watched.stub.ram[0x5800] = 0x39; watched.stub.follower.write(0x4000, 0xFF);
  watched.stub.follower.frame();
  const during = watched.c.ram[0];
  watched.bus.ticks = 1e9; watched.stub.follower.frame();
  if (during === 1 || watched.c.ram[0] !== 1) return `watched cell during the FILL ${during}, after it ${watched.c.ram[0]}`;
  // A stop after a watched write and a frame: the FILL's cells are put back, and the watched cell is drawn at the next frame.
  const cut = chipOf(create);
  cut.w(VID.mode, 2); cut.w(VID.link, 1); cut.window(0, [2, 5, 0], 6);
  const blank = cut.c.ram.slice(0, 256 * 192);
  FILL_SEED(cut, 100, 100, DRAW15.rule | DRAW15.ruleB); cut.run(COMMAND.fill);
  cut.stub.ram[0x4000] = 0xFF; cut.stub.ram[0x5800] = 0x39; cut.stub.follower.write(0x4000, 0xFF); cut.stub.follower.frame();
  cut.bus.ticks = 100; cut.w(VID.command, COMMAND.stop); cut.stub.follower.frame();
  for (let i = 0; i < blank.length; i++) { const x = i % 256, y = i >> 8; if (cut.c.ram[i] !== (x < 8 && y === 0 ? 1 : x < 8 && y < 8 ? 7 : blank[i])) return `stop after a watched write: dot ${x},${y} is ${cut.c.ram[i]}`; }
  return '';
}
{ const wrong = others(createScld2); check('FILL: polling $52 does not wait; a waiting register, the DMA and a mode write end it; a watched write is drawn after it', wrong === '', wrong); }

// Only the painted cells, the maps (banks 56-61) change: the other picture, the shapes and the fonts (62-63) stay.
function fonts(create) {
  const { k, sx, sy } = pictureCase(create, 6, 'snake of columns');
  const BANK = 8192;
  k.c.ram.fill(0xA5, 48 * BANK, 56 * BANK);
  k.c.ram.fill(0xA5, 62 * BANK, 64 * BANK);
  const pictureOne = k.c.ram.slice(24 * BANK, 48 * BANK);
  FILL_SEED(k, sx, sy, 34);
  k.run(COMMAND.fill);
  for (const [from, to] of [[48, 56], [62, 64]]) for (let i = from * BANK; i < to * BANK; i++) if (k.c.ram[i] !== 0xA5) return `video memory at $${i.toString(16)} (bank ${i / BANK | 0}) was written`;
  for (let i = 0; i < pictureOne.length; i++) if (k.c.ram[24 * BANK + i] !== pictureOne[i]) return 'the other picture was written';
  return '';
}
{ const wrong = fonts(createScld2); check('FILL writes its picture and banks 56-61 only: the shapes, the fonts in banks 62-63 and the other picture stay', wrong === '', wrong); }

// The program of brief 5.6, polling $52 with interrupts on: the frames counted while it waits.
async function pollFrames(create) {
  const { machineFor } = await import('../core/config.js');
  const { homeRom, exRom, callCode } = await import('./lib.mjs');
  const m = machineFor({ speed: 1, contention: 'none', memory: 'plus-128k', video: 'scld2', extras: 'none' }, { home: homeRom, ex: exRom, commands: null });
  for (let i = 0; i < 300; i++) m.runFrame();
  const video = m.added.video, tick = () => m.bus.ticks;
  video.write(VID.mode, 6, tick());
  const snake = PICTURES['snake of columns'](512, 384);
  for (let y = 0; y < 384; y++) for (let x = 0; x < 512; x++) video.ram[y * 512 + x] = snake(x, y) ? 0 : 7;
  const out = (reg, value) => [0x3E, reg, 0xD3, 0x27, 0x3E, value, 0xD3, 0x2F];
  const code = [...out(VID.pindex, 0), 0x3E, VID.pdata, 0xD3, 0x27, 0xAF, 0xD3, 0x2F, 0xD3, 0x2F, 0xD3, 0x2F, 0xD3, 0x2F,
    ...out(VID.pindex, 15), ...out(VID.pdata, DRAW15.rule | DRAW15.ruleB),
    0x2A, 0x78, 0x5C, 0x22, 0x00, 0x90, ...out(VID.command, COMMAND.fill),
    0xDB, 0x2F, 0x07, 0x38, 0xFB,                            // IN A,($2F) : RLCA : JR C
    0x2A, 0x78, 0x5C, 0x22, 0x02, 0x90, 0xC9];
  callCode(m, { org: 0x8000, bytes: code }, 200);
  const ram = m.memory.ram, word = (a) => ram[a] | (ram[a + 1] << 8);
  return (word(0x9002) - word(0x9000)) & 0xFFFF;
}
{
  const frames = await pollFrames();
  check(`a program that only polls $52 while the worst FILL runs counts its interrupts: ${frames} frames (467 ms of 60 a second is 28)`, frames >= 27 && frames <= 29);
}

// The reviewer's case (mode 2): FILL the screen, CLEAR, draw a frame 20 x 20, FILL inside it. Only the inside changes, and the maps of the first FILL are not painted.
function twoFills(create) {
  for (const mode of [2, 4, 6]) {
    const m = modelOf(mode), k = chipOf(create);
    k.w(VID.mode, mode); soil(k, m, false); k.window(0, [2, 5, 0], 6);
    load(k, m);
    FILL_SEED(k, 0, 0, DRAW15.rule | DRAW15.ruleB); k.run(COMMAND.fill);
    modelFill(m, 0, 0, DRAW15.rule | DRAW15.ruleB, { ink: 2, paper: 5, flags: 0 });
    k.run(COMMAND.clear);
    const box = { left: 0, top: 0, width: m.width, height: m.height, clipped: true }, inks = { ink: 2, paper: 5, flags: 0 };
    modelBox(m, box, 0, 0, m.width, m.height, 1, inks);
    for (const r of m.rec.keys()) m.rec[r] = { ink: 2, paper: 5, flags: 0 };
    k.words(0, [100, 80, 20, 20]); k.params(15, [18]); k.run(COMMAND.box);
    modelBox(m, box, 100, 80, 20, 20, 18, inks);
    FILL_SEED(k, 110, 90, DRAW15.rule); k.run(COMMAND.fill);
    modelFill(m, 110, 90, DRAW15.rule, inks);
    const wrong = compare(k, m);
    if (wrong) return `mode ${mode}: ${wrong}`;
  }
  return '';
}
{ const wrong = twoFills(createScld2); check('FILL after an earlier FILL (fill the screen, clear, frame 20 x 20, fill inside) paints the inside only, modes 2, 4, 6', wrong === '', wrong); }

// A letter as command 10 draws it, plainly.
function modelLetter(m, box, col, row, shape, ink, paper, flags) {
  if (col * 8 >= box.width || row * 8 >= box.height) return;
  const x0 = box.left + col * 8, y0 = box.top + row * 8, cell = cellOf(m, x0, y0);
  if (box.clipped && m.covered.has(cell)) return;
  const own = m.rec[cell];
  if (flags & 16) flags = (flags & ~4) | (own.flags & 4);
  if (flags & 32) flags = (flags & ~8) | (own.flags & 8);
  const colours = { ink: shade(m, ink, flags & 4), paper: shade(m, paper, flags & 4), flags: flags & 12 };
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const at = (y0 + y) * m.width + x0 + x, on = ((shape[y] ^ (flags & 1 ? 0xFF : 0)) & (0x80 >> x)) !== 0;
    if (!(flags & 2)) m.dots[at] = on ? colours.ink : colours.paper;
    else if (on) m.dots[at] = m.dots[at] === own.paper ? colours.ink : colours.paper;
  }
  m.rec[cell] = colours;
}

// One chip, a random sequence: both pictures ($47), strings, circles, boxes (every parameter 15, sizes up to past 32,767), points, lines, FILL (some stopped), windows partly off the
// picture, the stock view moved (modes 1, 2), both register sets, video memory full of junk to start with. After every step both pictures and records against the model.
function sequence(create, seeds = 48) {
  for (let n = 0; n < seeds; n++) {
    seed = n * 7919 + 11;
    const mode = [1, 2, 3, 4, 1, 2, 5, 6][n % 8], k = chipOf(create), steps = mode < 5 ? 14 : 6;
    k.w(VID.mode, mode);
    k.c.ram.set(JUNK);
    const colours = PALE, pictures = [0, 1].map(() => modelOf(mode)), { cols, rows, width, height } = pictures[0];
    // The stock view (window 0 in modes 1 and 2): moving it clears the drawn picture's records, so first.
    const view = mode < 3 && random(3) === 0 ? [random(8), random(6)] : [0, 0];
    k.w(VID.viewLeft, view[0]); k.w(VID.viewTop, view[1]);
    for (const p of [0, 1]) { k.w(0x47, p); scramble(pictures[p], colours.slice(0, 2 + random(6))); load(k, pictures[p], p); }
    const windows = [0, 1, 2, 3].map((w) => [w === 0 ? 0 : random(cols), w === 0 ? 0 : random(rows), w === 0 ? cols : 1 + random(20), w === 0 ? rows : 1 + random(14), 0, 0, pick(colours), pick(colours), random(16)]);
    windows.forEach((w, at) => k.window(at, w));
    const covered = new Set();
    for (const w of windows.slice(2)) for (let r = w[1]; r < Math.min(rows, w[1] + w[3]); r++) for (let c = w[0]; c < Math.min(cols, w[0] + w[2]); c++) covered.add(r * cols + c);
    for (const m of pictures) m.covered = covered;
    const kept = k.c.ram.slice(48 * 8192, 56 * 8192), fonts = k.c.ram.slice(62 * 8192);
    const rom = { 26: 1, 27: 7, 28: 0, 29: 2, 30: 6, 31: 0 };
    let drawn = 1;
    for (let step = 0; step < steps; step++) {
      if (random(5) === 0) drawn ^= 1;
      k.w(0x47, drawn);
      const m = pictures[drawn], regset = random(2), at = random(4), w = windows[at];
      k.w(VID.regset, regset);
      for (const i of Object.keys(rom)) rom[i] = i === '28' ? random(64) : i === '31' ? pick([0, 4, 8, 12]) : pick(colours);
      k.params(26, [26, 27, 28, 29, 30, 31].map((i) => rom[i]));
      k.w(VID.window, at);
      const basic = regset === 1 && at === 0 && mode >= 3;
      const clears = basic ? { ink: rom[29], paper: rom[30], flags: rom[31] } : { ink: w[6], paper: w[7], flags: w[8] };
      const draws = basic ? { ink: rom[26], paper: rom[27], flags: rom[28] } : { ink: w[6], paper: w[7], flags: w[8] & 15 };
      const box = at === 0 ? (mode < 3 ? { left: view[0] * 8, top: view[1] * 8, width: width - view[0] * 8, height: height - view[1] * 8, clipped: true } : { left: 0, top: 0, width, height, clipped: true })
        : { left: w[0] * 8, top: w[1] * 8, width: Math.max(0, Math.min(w[2], cols - w[0])) * 8, height: Math.max(0, Math.min(w[3], rows - w[1])) * 8, clipped: false };
      const what = pick(['box', 'box', 'box', 'point', 'line', 'fill', 'fill', 'string', 'circle', 'circle']), near = (size) => random(size + 30) - 15;
      let said = what;
      if (what === 'box') {
        const x = near(box.width), y = near(box.height), p15 = random(32);
        const size = (most) => pick([0, 1, 2, 8, 16, random(90), most + 20, 32767, 40000, 65535, 65533]), w2 = size(width), h2 = size(height);
        k.words(0, [x, y, w2, h2]); k.params(15, [p15]); k.run(COMMAND.box);
        said = `box ${x},${y} ${w2}x${h2} 15=${p15}`;
        const signed = (v) => (v > 32767 ? v - 65536 : v);
        if (((p15 >> 2) & 3) !== 3) {
          // The plain box (0, 1 in bits 0-4) gives records only for whole cells: x, y, width, height all multiples of 8.
          if (!(p15 & 30)) {
            const flags = clears.flags & 12, want = { ink: shade(m, clears.ink, flags & 4), paper: shade(m, clears.paper, flags & 4), flags };
            const before = m.rec.map((r) => ({ ...r }));
            modelBox(m, box, x, y, signed(w2), signed(h2), p15, clears);
            m.rec = before;
            if (!((x | y | signed(w2) | signed(h2)) & 7)) {
              for (let cy = Math.max(0, y >> 3); cy < Math.min(box.height >> 3, (y + signed(h2)) >> 3); cy++) for (let cx = Math.max(0, x >> 3); cx < Math.min(box.width >> 3, (x + signed(w2)) >> 3); cx++) {
                const cell = cellOf(m, box.left + cx * 8, box.top + cy * 8);
                if (!(box.clipped && covered.has(cell))) m.rec[cell] = { ...want };
              }
            }
          } else modelBox(m, box, x, y, signed(w2), signed(h2), p15, clears);
        }
      } else if (what === 'fill') {
        const x = random(8) ? random(width) : near(width), y = random(8) ? random(height) : near(height), p15 = pick([0, 1, 2, 3, 32, 34, 33]);
        k.bus.ticks = Math.max(k.bus.ticks, k.c.freeAt(k.bus.ticks));
        const from = k.bus.ticks;
        FILL_SEED(k, x, y, p15); k.run(COMMAND.fill);
        const cells = modelFillCells(m, x, y, p15, clears);
        said = `FILL ${x},${y} 15=${p15}`;
        if (random(2)) {                                    // stopped somewhere
          let low = from, high = from + 3e7;
          while (low < high) { const middle = Math.floor((low + high) / 2); if (k.c.read(VID.command, middle) & STATUS.busy) low = middle + 1; else high = middle; }
          k.bus.ticks = from + pick([0, 1, random(low - from + 1), Math.max(0, low - from - random(2000)), low - from]);
          const late = k.bus.ticks >= low;
          k.w(VID.command, COMMAND.stop);
          said += ` stopped at ${k.bus.ticks - from} of ${low - from}`;
          if (answerOf(k) !== (late ? 1 : 2)) return `seed ${n}, step ${step}, ${said}: answer ${answerOf(k)}`;
          // Cells are painted in turn until the picture is the chip's (none, some or all).
          let done = 0;
          while (compare(k, m, drawn) && done < cells.length) cells[done++]();
          if (late && done < cells.length) while (done < cells.length) cells[done++]();
        } else for (const paint of cells) paint();
      } else if (what === 'string') {
        const font = random(8), bold = random(2), column = random(Math.max(1, box.width >> 3)), row = random(Math.max(1, box.height >> 3));
        const inks = [pick(colours), pick(colours), random(64)];
        k.params(16, [font, 0, 255, bold, 0, 0, 0, 0, column, row, ...inks]);
        k.run(COMMAND.string);
        let count = 0;
        const length = 1 + random(6);
        for (let i = 0; i < length; i++) {
          const code = random(256);
          k.w(VID.stringData, code);
          if (column + count >= box.width >> 3 || row >= box.height >> 3) break;
          const shape = Array.from(k.c.ram.subarray(62 * 8192 + font * 2048 + code * 8, 62 * 8192 + font * 2048 + code * 8 + 8), (v) => (bold ? v | (v >> 1) : v));
          modelLetter(m, box, column + count, row, shape, ...inks);
          count++;
        }
        said = `string at ${column},${row}, ${length} codes, flags ${inks[2]}, bold ${bold}`;
        k.w(VID.aindex, 0);
        if (k.r(VID.adata) !== count) return `seed ${n}, step ${step}, ${said}: count not ${count}`;
      } else if (what === 'circle') {
        const x = near(box.width), y = near(box.height), r = pick([0, 1, 5, random(40), random(200)]), p15 = random(32), rule = (p15 & 2) !== 0;
        const area = pick([0, 8, box.height >> 1]);          // the line's area height: CIRCLE has none
        k.words(0, [x, y, r]); k.words(12, [area]); k.params(15, [p15]); k.run(COMMAND.circle);
        for (const [px, py] of circlePoints(r)) modelPoint(m, box, x + px, y + py, draws.ink, draws.paper, draws.flags, rule, box.height);
        said = `circle ${x},${y} r ${r} 15=${p15} area ${area}`;
      } else {
        const x = near(box.width), y = near(box.height), p15 = random(32), rule = (p15 & 2) !== 0;
        k.words(0, [x, y]); k.params(15, [p15]);
        if (what === 'point') {
          k.run(COMMAND.point);
          modelPoint(m, box, x, y, draws.ink, draws.paper, draws.flags, rule, box.height);
          said = `point ${x},${y} 15=${p15}`;
        } else {
          const tx = near(box.width), ty = near(box.height), area = pick([0, 0, 8, box.height >> 1, 5000]);
          k.words(8, [tx, ty]); k.words(12, [area]); k.params(14, [0]); k.run(COMMAND.line);
          for (const [px, py] of linePoints(x, y, tx, ty)) modelPoint(m, box, px, py, draws.ink, draws.paper, draws.flags, rule, area && area < box.height ? area : box.height);
          said = `line ${x},${y} to ${tx},${ty} area ${area} 15=${p15}`;
        }
      }
      for (const p of [0, 1]) {
        const wrong = compare(k, pictures[p], p);
        if (wrong) return `seed ${n}, mode ${mode}, view ${view}, window ${at}, set ${regset}, step ${step} on picture ${drawn}, ${said}: picture ${p} ${wrong}`;
      }
    }
    for (let i = 0; i < kept.length; i++) if (k.c.ram[48 * 8192 + i] !== kept[i]) return `seed ${n}: the shapes changed`;
    for (let i = 0; i < fonts.length; i++) if (k.c.ram[62 * 8192 + i] !== fonts[i]) return `seed ${n}: banks 62-63 changed`;
  }
  return '';
}
{ const wrong = sequence(createScld2); check('random sequences on one chip of boxes, points, lines, strings, circles and FILL (some stopped), both pictures, moved stock view, windows partly off, sizes past 32,767, junk in video memory', wrong === '', wrong); }

// Writes of $4B-$4F wait while a FILL runs: a letter, a pixel and a clear told then keep their colours. A letter begun before the FILL is given up and drawn
// afterwards from stock memory, whole.
function told(create) {
  const chip = () => {
    const k = chipOf(create);
    k.w(VID.mode, 2); k.w(VID.link, 1);
    k.c.bankShown(true);
    k.w(VID.regset, 1); k.params(26, [200, 77, 0, 200, 77, 0]);
    k.window(0, [2, 5, 0], 6); k.w(VID.window, 0);
    return k;
  };
  const stockWrite = (k, addr, value) => { k.stub.ram[addr] = value; k.stub.follower.write(addr, value); };
  const rowAddr = (cell, y) => 0x4000 + (((cell >> 5) & 0x18) << 8) + (y << 8) + ((cell >> 5) & 7) * 32 + (cell & 31);
  const cell = 40, shape = [0xFF, 0x81, 0x81, 0x81, 0x81, 0x81, 0x81, 0xFF];
  const startFill = (k) => { k.w(VID.regset, 0); FILL_SEED(k, 250, 190, DRAW15.rule | DRAW15.ruleB); k.run(COMMAND.fill); k.w(VID.regset, 1); };
  const picture = (k) => k.c.ram.slice(0, 256 * 40).join(), at = (k) => Array.from({ length: 64 }, (_, i) => k.c.ram[(1 * 8 + (i >> 3)) * 256 + 8 * 8 + (i & 7)]);
  const letter = (k) => { for (let y = 0; y < 8; y++) stockWrite(k, rowAddr(cell, y), shape[y]); stockWrite(k, 0x5800 + cell, 0x38); };
  const cases = {
    letter: (k) => { k.w(VID.coming, 0); letter(k); },
    pixel: (k) => { k.w(VID.pixel, 0x10); stockWrite(k, rowAddr(cell, 3), 0x10); stockWrite(k, 0x5800 + cell, 0x38); },
    clear: (k) => { k.w(VID.colourOp, COLOUR_OP.fillOn); stockWrite(k, 0x5800 + cell, 0x38); },
  };
  for (const [name, run] of Object.entries(cases)) {
    const plain = chip(), busy = chip();
    startFill(plain); plain.bus.ticks = plain.c.freeAt(0);
    run(plain);
    startFill(busy);
    run(busy);
    plain.c.bankShown(false); busy.c.bankShown(false);
    if (picture(busy) !== picture(plain)) return `a ${name} told while a FILL runs is not as told after it`;
    if (name === 'letter' && at(busy)[0] !== 200) return 'the letter told during a FILL lost its colour';
  }
  // Begun before the FILL: the rows during it are only marked; drawn afterwards from stock memory, whole.
  const k = chip();
  k.w(VID.coming, 0);
  for (let y = 0; y < 4; y++) stockWrite(k, rowAddr(cell, y), shape[y]);
  startFill(k);
  for (let y = 4; y < 8; y++) stockWrite(k, rowAddr(cell, y), shape[y]);
  k.bus.ticks = 1e9;
  stockWrite(k, 0x5800 + cell, 0x38);
  k.c.bankShown(false);
  // Stock's colour byte $38: ink 0 on paper 7, every row of the shape.
  const got = at(k).join(), want = shape.flatMap((row) => Array.from({ length: 8 }, (_, x) => (row & (0x80 >> x) ? 0 : 7))).join();
  if (got !== want) return `a letter cut by a FILL is not whole: ${got}`;
  return '';
}
{ const wrong = told(createScld2); check('a letter, a pixel and a clear told while a FILL runs wait and keep their colours; a letter cut by a FILL is drawn whole from stock memory', wrong === '', wrong); }

// ---- L2: planted faults ----------------------------------------------------------------------------------------------
const plantsL2 = [
  ['rows not looked at painted from the old map', twoFills, ['const byte = lookedAt[cy * 8 + dy] ? ram[pMap + (cy * 8 + dy) * stride + cx] : 0;', 'const byte = ram[pMap + (cy * 8 + dy) * stride + cx];']],
  ['the same, found by the random sequences', sequence, ['const byte = lookedAt[cy * 8 + dy] ? ram[pMap + (cy * 8 + dy) * stride + cx] : 0;', 'const byte = ram[pMap + (cy * 8 + dy) * stride + cx];']],
  ['$4B-$4F do not wait for a FILL', told, ['if (r >= VID.coming && r <= VID.colourOp && filling()) waitFree(tick);', '']],
  ['a letter begun before a FILL goes on after it', told, ['if (filling()) { coming = null; pixel = null; mark(', 'if (filling()) { mark(']],
  ['no pass from right to left', fills, ['if (!again.again) return;', 'return;']],
  ['stops after the second sweep', (create) => pictures(create, ['zigzag', 'spiral'], [2]), ['for (let down = true, any = true; any; down = !down) {', 'for (let down = true, any = true, sweeps = 0; any && sweeps < 2; down = !down, sweeps++) {']],
  ['the waiting bits not used', (create) => pictures(create, ['zigzag'], [6]), ['if (waiting[y]) spreadRow(y);', 'if (waiting[y]) spreadRow(y); else countGfx(words * 2);']],
  ['a stop leaves half a cell', stops, ['if (c.start < tick) { if (c.done > until) until = c.done; continue; }', 'if (c.start < tick) { if (c.done > until) until = c.done; if (c.done > tick) { quiet = true; for (let i = 32; i < 64; i++) setPixel((c.cell % shapeNow.cols) * 8 + (i & 7), Math.floor(c.cell / shapeNow.cols) * 8 + (i >> 3), c.held[i]); quiet = false; } continue; }']],
  ['the maps one byte too long into bank 62', fonts, ['maps.setInt32(pMap + y * stride + i * 4, 0);', 'maps.setInt32(pMap + y * stride + i * 4, 0); ram[pMap + (y + 1) * stride] = 0;']],
];
for (const [name, test, ...changes] of plantsL2) {
  const wrong = test(await planted(name.replace(/\W+/g, '-'), ...changes));
  check(`planted fault found: ${name}`, wrong !== '', wrong.slice(0, 160));
}
{
  const { k, sx, sy } = pictureCase(await planted('waiting-time', ['if (waiting[y]) spreadRow(y);', 'if (waiting[y]) spreadRow(y); else countGfx(words * 2);']), 6, 'zigzag');
  FILL_SEED(k, sx, sy, 34);
  const seconds = k.slots(COMMAND.fill) / SLOT_RATE;
  check(`... without the waiting bits the zigzag takes ${seconds.toFixed(2)} s of the machine's time (over 5 s; with them about 0.25 s)`, seconds > 5);
}

// ---- L3: the string (brief 6) ------------------------------------------------------------------------------------------
const FONTS_AT = 62 * 8192;
const stringAnswers = (k) => { k.w(VID.aindex, 0); return [k.r(VID.adata), k.r(VID.adata)]; };
// The slots one $5E write keeps the engine busy.
function codeSlots(k, code) {
  k.bus.ticks = Math.max(k.bus.ticks, k.c.freeAt(k.bus.ticks));
  const from = k.bus.ticks;
  k.w(VID.stringData, code);
  return (k.c.freeAt(from) - from) * SLOT_RATE / MASTER_HZ;
}
const sameMemory = (a, b) => { for (let i = 0; i < 48 * 8192; i++) if (a.c.ram[i] !== b.c.ram[i]) return `video byte ${i} is ${a.c.ram[i]}, not ${b.c.ram[i]}`; return ''; };
function sameRecords(a, b, cells) {
  for (let n = 0; n < cells; n++) { const x = a.c.record(n), y = b.c.record(n); if (x.ink !== y.ink || x.paper !== y.paper || x.flags !== y.flags) return `record ${n} is ${JSON.stringify(x)}, not ${JSON.stringify(y)}`; }
  return '';
}
// The string on one chip against command 10, one letter a time with the shape worked out here, on another.
function strings(create, runs = 30) {
  for (let mode = 1; mode <= 6; mode++) for (let run = 0; run < (mode < 5 ? runs : runs / 3 | 0); run++) {
    seed = mode * 1000 + run + 5;
    const m = modelOf(mode), a = chipOf(create), b = chipOf(create), { cols, rows } = m;
    const at = random(4), regset = random(2);
    const window = [2 + random(cols - 8), random(rows - 6), 1 + random(12), 1 + random(5), 0, 0, 2, 5, 0];
    const cover = [random(cols - 10), random(rows - 8), 1 + random(9), 1 + random(7), 0, 0, 1, 6, 0];
    scramble(m, PALE.slice(0, 3 + random(5)));
    const font = random(8), codes = new Uint8Array(16384);
    for (let i = 0; i < codes.length; i++) codes[i] = random(256);
    for (const k of [a, b]) {
      k.w(VID.mode, mode);
      k.c.ram.set(codes, FONTS_AT);
      load(k, m);
      if (at === 3) k.window(3, window);
      k.window(at === 2 ? 3 : 2, cover);
      k.w(VID.regset, regset);
      k.w(VID.window, at);
    }
    const [wc, wr] = at === 0 ? [cols, rows] : at === 1 ? [cols, 0] : at === 2 ? [0, 0] : [window[2], window[3]];
    const [boxCols, boxRows] = at === 1 || at === 2 ? [a.c.windowRecord(at)[2], a.c.windowRecord(at)[3]] : [Math.min(wc, cols - (at === 3 ? window[0] : 0)), Math.min(wr, rows - (at === 3 ? window[1] : 0))];
    const flags = random(64), bold = random(2), first = pick([0, 32]), last = pick([255, 126]);
    const column = random(3) ? random(Math.max(1, boxCols)) : boxCols - 2 + random(4), row = random(4) ? random(Math.max(1, boxRows)) : boxRows - 1 + random(3);
    const inks = [pick(PALE), pick(PALE), flags];
    const p = [font | (random(2) << 6), first, last, bold, 0, 0, 0, 0, column & 255, row & 255, ...inks];
    a.params(16, p); a.run(COMMAND.string);
    b.params(26, inks);
    const said = `mode ${mode}, run ${run}, window ${at}, set ${regset}, at ${column},${row}, flags ${flags}, bold ${bold}`;
    let count = 0, why = 0;
    const length = random(14);
    for (let i = 0; i < length; i++) {
      const code = random(5) ? first + random(last - first + 1) : pick([31, 32, 126, 127, 0, 255]);
      if (random(5) === 0) { inks[0] = pick(PALE); a.params(26, [inks[0]]); b.params(26, [inks[0]]); }
      let expected = 0;
      if (!why) {
        if (code < first || code > last) why = 2;
        else if ((column & 255) + count >= boxCols || (row & 255) >= boxRows) why = 1;
        else {
          const shape = Array.from(codes.subarray(font * 2048 + code * 8, font * 2048 + code * 8 + 8), (v) => (bold ? v | (v >> 1) : v));
          b.params(16, shape); b.params(24, [(column & 255) + count, row & 255]);
          expected = b.slots(COMMAND.letter) + 4;
          count++;
        }
      }
      const slots = codeSlots(a, code);
      // A code that closes the string costs nothing.
      if (Math.abs(slots - expected) >= 1) return `${said}: code ${code} took ${slots.toFixed(1)} slots, not ${expected.toFixed(1)}`;
      const wrong = sameMemory(a, b) || sameRecords(a, b, m.rec.length);
      if (wrong) return `${said}: letter ${i} (code ${code}): ${wrong}`;
      const [n, w] = stringAnswers(a);
      if (n !== count || w !== why) return `${said}: letter ${i} (code ${code}): answers ${n},${w}, not ${count},${why}`;
    }
  }
  return '';
}
{ const wrong = strings(createScld2); check('string: as command 10 letter by letter (fonts 0-7, bold before INVERSE, OVER, BRIGHT and FLASH kept, codes at the ends of the range, right edge, rows outside, covered cells, ink changed mid-string, windows, register sets, modes 1-6), count and reason after every code, charge command 10 plus 4 slots, nothing once closed', wrong === '', wrong); }

function stringCharges(create) {
  for (const [mode, flags, want] of [[2, 0, 36], [1, 0, 20], [2, 2, 68], [1, 2, 36], [6, 0, 36], [5, 2, 36]]) {
    const k = chipOf(create);
    k.w(VID.mode, mode);
    k.params(16, [0, 0, 255, 0, 0, 0, 0, 0, 0, 0, 1, 6, flags]);
    k.run(COMMAND.string);
    const slots = codeSlots(k, 65);
    if (!slotsOk(slots, want)) return `mode ${mode}, flags ${flags}: ${slots} slots, not ${want}`;
  }
  // 8x: the CPU writes faster than the chip draws; each code waits for the letter before it, the answers for the last.
  const k = chipOf(create);
  k.w(VID.mode, 2);
  k.params(16, [0, 0, 255, 0, 0, 0, 0, 0, 0, 0, 1, 6, 0]);
  k.run(COMMAND.string);
  const letterTicks = Math.ceil(36 * MASTER_HZ / SLOT_RATE);
  k.bus.ticks = 0;
  let from = 0;
  for (let i = 0; i < 20; i++) { const before = k.bus.ticks; k.w(VID.stringData, 65); if (i > 1 && k.bus.ticks - from < letterTicks - 1) return `letter ${i} did not wait: ${k.bus.ticks - from}`; from = k.bus.ticks; k.bus.ticks += 3; }
  const before = k.bus.ticks, [n] = stringAnswers(k);
  if (n !== 20 || k.bus.ticks <= before) return `the answer read did not wait for the last letter (${n} letters)`;
  return '';
}
{ const wrong = stringCharges(createScld2); check('string: 36 slots a letter in 256 colours, 20 in 16, 68 and 36 with OVER; codes written faster wait for the letter before, and a read of the answers for the last', wrong === '', wrong); }

// What closes a string, and version 2.
function stringCloses(create) {
  const open = () => {
    const k = chipOf(create);
    k.w(VID.mode, 2);
    k.c.ram.fill(0xFF, FONTS_AT);
    k.params(16, [0, 32, 126, 0, 0, 0, 0, 0, 0, 0, 1, 6, 0]);
    k.run(COMMAND.string);
    k.w(VID.stringData, 65);
    return k;
  };
  const picture = (k) => k.c.ram.slice(0, 256 * 8).join();
  const closers = { 'command 0': (k) => k.run(0), 'another command': (k) => { k.words(0, [0, 100, 1, 1]); k.run(COMMAND.point); }, 'a refused command': (k) => k.run(200), 'a mode write': (k) => k.w(VID.mode, 2), reset: (k) => { k.c.reset(); k.w(VID.mode, 2); } };
  for (const [name, close] of Object.entries(closers)) {
    const k = open();
    k.bus.ticks = 1e6;
    close(k);
    k.bus.ticks = 2e6;
    const before = picture(k);
    if (codeSlots(k, 65) !== 0 || picture(k) !== before) return `a code after ${name} was drawn or charged`;
  }
  const k = open();
  if (stringAnswers(k).join() !== '1,0') return 'answers after one letter: ' + stringAnswers(k);
  k.w(VID.aindex, 1); k.run(COMMAND.string);
  if (k.r(VID.adata) !== 0 || stringAnswers(k).join() !== '0,0') return 'command 13 does not set the count, reason and answer index to 0';
  k.w(VID.stringData, 65); k.params(19, [2]); k.run(COMMAND.string);
  if (!(k.r(VID.command) & STATUS.refused) || stringAnswers(k).join() !== '0,0') return 'a refused command 13 leaves the answers of the string before';
  const old = chipOf(create, { version: 2 });
  old.w(VID.mode, 2); old.c.ram.fill(0xFF, FONTS_AT);
  old.params(16, [0, 0, 255, 0, 0, 0, 0, 0, 0, 0, 1, 6, 0]);
  old.run(COMMAND.string);
  if (!(old.r(VID.command) & STATUS.refused)) return 'version 2 did not refuse command 13';
  if (codeSlots(old, 65) !== 0 || old.c.ram[0] !== 0) return 'version 2 drew a code';
  return '';
}
{ const wrong = stringCloses(createScld2); check('string: any other command, a mode write and a reset close it (later codes cost nothing); command 13 starts the answers afresh; version 2 refuses it', wrong === '', wrong); }

// A string with the watch on: what stock writes between command 13 and the code is drawn first, the letter over it.
function stringWatched(create) {
  for (const mode of [1, 2]) for (const flags of [0, 2]) {
    const k = chipOf(create);
    k.w(VID.mode, mode); k.w(VID.link, 1); k.window(0, [0, 7, 0], 6);
    for (let i = 0; i < 8; i++) k.c.ram[FONTS_AT + 65 * 8 + i] = 0x3C;
    k.params(16, [0, 0, 255, 0, 0, 0, 0, 0, 0, 0, 2, 5, flags]);
    k.run(COMMAND.string);
    for (let y = 0; y < 8; y++) { const addr = 0x4000 + y * 256; k.stub.ram[addr] = 0xF0; k.stub.follower.write(addr, 0xF0); }
    k.stub.ram[0x5800] = 0x31; k.stub.follower.write(0x5800, 0x31);       // ink 1 on paper 6
    k.w(VID.stringData, 65);
    k.stub.follower.frame();
    const width = 256;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const at = y * width + x, got = mode === 2 ? k.c.ram[at] : (k.c.ram[at >> 1] >> (at & 1 ? 0 : 4)) & 15;
      const was = x < 4 ? 1 : 6, on = x >= 2 && x < 6, want = flags ? (on ? (was === 6 ? 2 : 5) : was) : on ? 2 : 5;
      // OVER turns a dot by the recorded paper (6): paper becomes the ink (2), anything else the string's paper (5).
      if (got !== want) return `mode ${mode}, flags ${flags}: dot ${x},${y} is ${got}, not ${want}`;
    }
  }
  return '';
}
{ const wrong = stringWatched(createScld2); check('string with the watch on: a stock write between command 13 and the code is drawn first, the letter over it and it stays', wrong === '', wrong); }

// A write of $5E waits for a FILL (brief 6.1), and after the wait no stop can follow.
function stringWaits(create) {
  const k = chipOf(create);
  k.w(VID.mode, 2); k.window(0, [2, 5, 0], 6);
  FILL_SEED(k, 0, 0, DRAW15.rule | DRAW15.ruleB); k.run(COMMAND.fill);
  k.w(VID.stringData, 65);
  if (k.bus.ticks < 1000 || k.r(VID.command) & STATUS.busy) return `a code written during a FILL did not wait (at ${k.bus.ticks} ticks)`;
  k.w(VID.command, COMMAND.stop);
  return answerOf(k) === 1 ? '' : 'a stop after the wait changed the answer';
}
{ const wrong = stringWaits(createScld2); check('a write of $5E waits for a FILL to end', wrong === '', wrong); }

// The cursor option (6.3) against command 3, letter by letter: wrap, scroll, a full window.
function stringCursor(create) {
  for (let mode = 1; mode <= 6; mode++) for (let run = 0; run < 6; run++) {
    seed = mode * 77 + run;
    const m = modelOf(mode), a = chipOf(create), b = chipOf(create), scroll = run % 2 ? 0x10 : 0;
    const window = [1 + random(5), 1 + random(5), 2 + random(6), 2 + random(3), 0, 0, pick(PALE), pick(PALE), pick([0, 1, 2, 4, 8]) | scroll];
    scramble(m, PALE.slice(0, 4));
    const codes = new Uint8Array(2048);
    for (let i = 0; i < codes.length; i++) codes[i] = random(256);
    const n = 2 + random(6);
    for (const k of [a, b]) { k.w(VID.mode, mode); k.c.ram.set(codes, FONTS_AT); load(k, m); k.window(n, window); }
    a.params(16, [0, 0, 255, 3, 0, 0, 0, 0, 200, 200, 9, 9, 9]);
    a.run(COMMAND.string);
    const length = window[2] * window[3] + random(8);
    let count = 0, why = 0;
    for (let i = 0; i < length; i++) {
      const code = random(256);
      if (!why) {
        b.params(16, Array.from(codes.subarray(code * 8, code * 8 + 8), (v) => v | (v >> 1)));
        b.bus.ticks = Math.max(b.bus.ticks, b.c.freeAt(b.bus.ticks));
        b.run(COMMAND.cursorLetter);
        if (b.r(VID.command) & STATUS.full) why = 3; else count++;
      }
      a.bus.ticks = Math.max(a.bus.ticks, a.c.freeAt(a.bus.ticks));
      a.w(VID.stringData, code);
      const said = `mode ${mode}, run ${run}, letter ${i}`;
      const wrong = sameMemory(a, b) || sameRecords(a, b, m.rec.length) || (a.c.windowRecord(n).join() !== b.c.windowRecord(n).join() ? `window ${a.c.windowRecord(n)}, not ${b.c.windowRecord(n)}` : '');
      if (wrong) return `${said}: ${wrong}`;
      const [got, reason] = stringAnswers(a);
      if (got !== count || reason !== why) return `${said}: answers ${got},${reason}, not ${count},${why}`;
      if (why && (a.r(VID.command) & (STATUS.full | STATUS.refused)) !== (STATUS.full | STATUS.refused)) return `${said}: $52 does not say the window is full`;
    }
  }
  for (const n of [0, 1, 5]) {
    const k = chipOf(create);
    k.w(VID.mode, 2); k.w(VID.window, n);
    k.params(16, [0, 0, 255, 2]);
    k.run(COMMAND.string);
    if (!(k.r(VID.command) & STATUS.refused)) return `command 13 with the cursor in window ${n} (not open) was not refused`;
    if (codeSlots(k, 65) !== 0) return 'a code after a refused command 13 was charged';
  }
  return '';
}
{ const wrong = stringCursor(createScld2); check("string with the window's cursor: place, colours, wrap, scroll and a full window as command 3 letter by letter; refused where command 3 is", wrong === '', wrong); }

const plantsL3 = [
  ['the string draws on picture 0', sequence, ['countGfx(SHAPE_SLOTS);', 'countGfx(SHAPE_SLOTS); recInk = recSets[0].ink; recPaper = recSets[0].paper; recFlags = recSets[0].flags; pic = pictures[0];']],
  ['the string does not draw the marked cells first', stringWatched, ['flush();                                                 // the picture up to date before it is drawn on', '']],
  ['a code does not wait for a FILL', stringWaits, ['waitFree(tick);                                        // as $51: while the chip is busy', 'if (!filling()) waitFree(tick);']],
  ['bold after INVERSE', strings, ['shape[i] = p[STRING.flags] & STRING_FLAGS.bold ? ram[at + i] | (ram[at + i] >> 1) : ram[at + i];', 'shape[i] = p[STRING.flags] & STRING_FLAGS.bold ? (p[FLAGS_AT] & 1 ? 0xFF ^ ((0xFF ^ ram[at + i]) | ((0xFF ^ ram[at + i]) >> 1)) : ram[at + i] | (ram[at + i] >> 1)) : ram[at + i];']],
  ['the count includes the refused code', strings, ['{ closeString(STRING_END.code); return; }', '{ text[0]++; closeString(STRING_END.code); return; }']],
];
for (const [name, test, ...changes] of plantsL3) {
  const wrong = test(await planted(name.replace(/\W+/g, '-'), ...changes));
  check(`planted fault found: ${name}`, wrong !== '', wrong.slice(0, 160));
}

// ---- L4: CIRCLE (brief 7) ----------------------------------------------------------------------------------------------
// The dots of brief 7, in its order.
function circlePoints(r) {
  if (r < 0) return [];
  if (r === 0) return [[0, 0]];
  const out = [[0, r], [0, -r], [r, 0], [-r, 0]];
  let x = 0, y = r, d = 1 - r;
  for (;;) {
    x += 1;
    if (d < 0) d = d + 2 * x + 1;
    else { y -= 1; d = d + 2 * (x - y) + 1; }
    if (x > y) return out;
    out.push([x, y], [-x, y], [x, -y], [-x, -y]);
    if (x !== y) out.push([y, x], [-y, x], [y, -x], [-y, -x]);
  }
}
{
  let wrong = '';
  for (let r = 1; r <= 2047 && !wrong; r++) {
    const points = circlePoints(r), seen = new Set(points.map(([x, y]) => x * 5000 + y));
    if (seen.size !== points.length) wrong = `radius ${r}: a dot comes twice`;
    for (const [x, y] of points) if (Math.abs(Math.hypot(x, y) - r) >= 0.71 || !seen.has(-x * 5000 + y) || !seen.has(x * 5000 - y) || !seen.has(y * 5000 + x)) { wrong = `radius ${r}: dot ${x},${y} is off the ring or has no mirror`; break; }
  }
  check('CIRCLE\'s rule (the test\'s own): for radius 1 to 2047 no dot twice, every dot within 0.71 of the radius, all eight mirrors there', wrong === '', wrong);
}
// One chip against the plain model, dot by dot by command 8's rule, and against command 8 on a second chip for the time.
function circles(create) {
  for (let mode = 1; mode <= 6; mode++) {
    const radii = [...Array.from({ length: 51 }, (_, r) => r), 383, -1, -5, 200, 2047];
    for (let n = 0; n < radii.length * (mode < 5 ? 1 : 1); n++) {
      if (mode > 4 && n % 4) continue;
      seed = mode * 911 + n;
      const r = radii[n], m = modelOf(mode), a = chipOf(create), b = chipOf(create), { cols, rows, width, height } = m;
      const at = [0, 0, 2, 3][random(4)], regset = random(2), rule = random(2) === 1;
      const window = [random(cols - 8), random(rows - 6), 4 + random(30), 3 + random(16), 0, 0, pick(PALE), pick(PALE), random(16)];
      const cover = [random(cols - 10), random(rows - 8), 1 + random(9), 1 + random(7), 0, 0, 1, 6, 0];
      scramble(m, PALE.slice(0, 3 + random(5)));
      const rom = [pick(PALE), pick(PALE), random(64)], p15 = (rule ? DRAW15.rule : 0) | (random(2) << 5);
      for (const k of [a, b]) {
        k.w(VID.mode, mode); load(k, m);
        if (at !== 0) k.window(at, window); else k.window(0, window.slice(6), 6);
        k.window(at === 2 ? 3 : 2, cover);
        k.w(VID.regset, regset); k.w(VID.window, at);
        k.params(26, rom);
      }
      const covered = new Set();
      for (let w = 2; w < 4; w++) { const v = w === at ? window : w === (at === 2 ? 3 : 2) ? cover : null; if (v) for (let y = v[1]; y < Math.min(rows, v[1] + v[3]); y++) for (let x = v[0]; x < Math.min(cols, v[0] + v[2]); x++) covered.add(y * cols + x); }
      m.covered = covered;
      const box = at === 0 ? { left: 0, top: 0, width, height, clipped: true } : { left: window[0] * 8, top: window[1] * 8, width: Math.min(window[2], cols - window[0]) * 8, height: Math.min(window[3], rows - window[1]) * 8, clipped: false };
      const basic = regset === 1 && at === 0 && mode >= 3;
      const draws = basic ? { ink: rom[0], paper: rom[1], flags: rom[2] } : { ink: window[6], paper: window[7], flags: window[8] & 15 };
      // Centres: inside, and half off each side.
      const [cx, cy] = [[random(box.width), random(box.height)], [0, random(box.height)], [box.width - 1, random(box.height)], [random(box.width), 0], [random(box.width), box.height - 1], [-20 - random(30), random(box.height)]][n % 6];
      a.words(0, [cx, cy, r]); a.params(15, [p15]);
      const slots = a.slots(COMMAND.circle);
      let points = 0, expected = 0;
      for (const [x, y] of circlePoints(r)) {
        modelPoint(m, box, cx + x, cy + y, draws.ink, draws.paper, draws.flags, rule, box.height);
        if (cx + x >= 0 && cy + y >= 0 && cx + x < box.width && cy + y < box.height) { b.words(0, [cx + x, cy + y]); b.params(15, [p15]); expected += b.slots(COMMAND.point); points++; }
      }
      const said = `mode ${mode}, radius ${r} at ${cx},${cy}, window ${at}, set ${regset}, 15=${p15}, flags ${draws.flags}`;
      const wrong = compare(a, m);
      if (wrong) return `${said}: ${wrong}`;
      if (a.r(VID.command) & STATUS.refused) return said + ': refused';
      // Each command's time is rounded up to a tick (half a slot).
      if (slots - expected > 1 || expected - slots > 1 + points * SLOT_RATE / MASTER_HZ) return `${said}: ${slots.toFixed(1)} slots, ${points} points by command 8 take ${expected.toFixed(1)}`;
    }
  }
  return '';
}
{ const wrong = circles(createScld2); check('CIRCLE: radius 0-50, 200, 383, 2047 and negative; inside and half off each side; windows, covered cells, the colour rule, INVERSE, OVER, BRIGHT, both register sets, modes 1-6: every dot and record as command 8 by the plain model, the same time', wrong === '', wrong); }

function circlesOver(create) {
  for (let mode = 1; mode <= 6; mode++) for (const r of [1, 2, 3, 5, 7, 11, 20, 35, 70]) {
    const m = modelOf(mode), k = chipOf(create);
    seed = mode * 31 + r;
    k.w(VID.mode, mode); scramble(m, PALE);
    // Two colours a cell, so OVER and back is the same dot.
    for (let i = 0; i < m.dots.length; i++) { const rec = m.rec[cellOf(m, i % m.width, i / m.width | 0)]; rec.ink = 1; rec.paper = 6; rec.flags = 0; m.dots[i] = random(2) ? 1 : 6; }
    load(k, m);
    k.window(0, [1, 6, 2], 6);
    k.words(0, [m.width >> 1, m.height >> 1, r]); k.params(15, [0]);
    k.run(COMMAND.circle);
    const first = dotsOf(k, m);
    let changed = 0;
    for (let i = 0; i < first.length; i++) if (first[i] !== m.dots[i]) changed++;
    if (changed !== circlePoints(r).length) return `mode ${mode}, radius ${r}: OVER turned ${changed} dots of ${circlePoints(r).length}`;
    k.run(COMMAND.circle);
    const wrong = compare(k, m);
    if (wrong) return `mode ${mode}, radius ${r}: OVER twice: ${wrong}`;
  }
  const old = chipOf(create, { version: 2 });
  old.w(VID.mode, 2); old.words(0, [100, 100, 10]); old.run(COMMAND.circle);
  if (!(old.r(VID.command) & STATUS.refused)) return 'version 2 did not refuse command 14';
  const k = chipOf(create);
  k.w(VID.mode, 2); k.words(0, [100, 100, 10]); k.words(8, [3, 4]); k.run(COMMAND.circle);
  k.w(VID.aindex, 0);
  if (k.r(VID.adata) !== 0) return 'CIRCLE gave an answer';
  return '';
}
{ const wrong = circlesOver(createScld2); check('CIRCLE with OVER turns every dot of the ring once, and twice gives back the picture; no answers; version 2 refuses it', wrong === '', wrong); }

for (const [name, test, ...changes] of [
  ['CIRCLE obeys the line area', sequence, ['const dot = (x, y) => drawPoint(box, cx + x, cy + y, ink, flags, clash);', 'const dot = (x, y) => { const area = s16(p[12], p[13]); if (!(area > 0 && cy + y >= area)) drawPoint(box, cx + x, cy + y, ink, flags, clash); };']],
  ['a pole drawn twice', circlesOver, ['dot(0, radius); dot(0, -radius); dot(radius, 0); dot(-radius, 0);', 'dot(0, radius); dot(0, -radius); dot(radius, 0); dot(-radius, 0); dot(0, radius);']],
]) {
  const wrong = test(await planted(name.replace(/\W+/g, '-'), ...changes));
  check(`planted fault found: ${name}`, wrong !== '', wrong.slice(0, 160));
}

done();
