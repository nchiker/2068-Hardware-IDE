// The drawing commands of docs/SCLD2_DRAWING_BRIEF.md (parts L1, L2): the colour rule (parameter 15 bit 1) for commands 4, 7 and 8, command 4's OVER, FLIP and
// outline, $52 bit 5 "flip pending", and command 12, FILL. The chip is compared with plain models written here from the brief (they share no code with the chip),
// the old values of parameter 15 with the chip as it was (read from git), and planted faults (a copy of core/scld2.js with one change) must each be found.
//   node tests/scld2-draw.mjs
"use strict";
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createScld2, VID, COMMAND, STATUS, DRAW15, SLOT_RATE, LATCH_LINE, TICKS_PER_LINE, MODES } from '../core/scld2.js';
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
function load(k, m) {
  if (m.colours === 256) k.c.ram.set(m.dots);
  else for (let i = 0; i < m.dots.length; i += 2) k.c.ram[i / 2] = (m.dots[i] << 4) | m.dots[i + 1];
  k.w(VID.recordIndex, 0);
  for (const r of m.rec) { k.w(VID.recordData, r.ink); k.w(VID.recordData, r.paper); k.w(VID.recordData, r.flags); }
}
function dotsOf(k, m) {
  if (m.colours === 256) return k.c.ram.slice(0, m.dots.length);
  const out = new Uint8Array(m.dots.length);
  for (let i = 0; i < out.length; i += 2) { out[i] = k.c.ram[i / 2] >> 4; out[i + 1] = k.c.ram[i / 2] & 15; }
  return out;
}
// '' or what differs.
function compare(k, m) {
  const got = dotsOf(k, m);
  for (let i = 0; i < got.length; i++) if (got[i] !== m.dots[i]) return `dot ${i % m.width},${i / m.width | 0} is ${got[i]}, not ${m.dots[i]}`;
  for (let n = 0; n < m.rec.length; n++) {
    const a = k.c.record(n), b = m.rec[n];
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
  check('version 2: command 12 is refused; $40 reads 2 in both versions', (k.r(VID.command) & STATUS.refused) !== 0 && k.r(VID.version) === 2 && chipOf(createScld2).r(VID.version) === 2);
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

done();
