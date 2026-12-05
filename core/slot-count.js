// RAM slot counter (docs/FPGA_ARCHITECTURE.md, section 2.8): a MEASUREMENT, off by default. It counts, for each 2068
// line and each frame, the RAM slots that each user of the one outside RAM would take on the FPGA machine the study
// recommends: a 16-bit 10 ns SRAM, one slot (one access to one 16-bit word) a tick of 28.224 MHz, or two slots a tick.
// The users: DISPLAY (the picture bytes the beam shows), SPRITES (a shape row of 16 bytes for each sprite on a line),
// ENGINE (commands and the letters the screen bank tells), CPU (accesses to memory that is in the outside RAM) and,
// beside them, WATCH (the stock view redrawn into the picture, and a pixel told: not part of a command, so it has no
// line, only a frame total; the cells redrawn and a pixel told are charged engine time by the chip, at the same rate). CPU_ALL also counts the accesses to the stock display RAM at $4000-$7FFF, which the
// study keeps in block RAM inside the FPGA and so takes no slot.
//
// It changes no behaviour. The video chip (core/scld2.js) keeps its own tally of the same rules, always on, and charges the
// engine's time from it (docs/FPGA_ARCHITECTURE.md 8.1, 8.2); this counter is told the same work, per line, and writes nothing of
// the machine's. Off, it costs
// the video chip one test of a null variable at each place it counts (a line painted, a fill or copy of a line, a
// pixel, a command); the processor's bus is wrapped only while it is on, so off it costs the bus nothing.
//
// Rules where the simulator does not know an access pattern (all I: judgement, not designed or measured):
//   display   every byte of the picture line the beam shows is read once, two bytes a slot, attributed to the 2068 line
//             it is SHOWN on (the FPGA would fetch it one line earlier). Cell records are in block RAM: not counted.
//   sprites   16 bytes (8 words) of the shape row for each sprite whose 16 lines cover the picture line (at most 16),
//             whether or not it is on screen sideways. The record scan is in block RAM: not counted.
//   engine    fills and copies go a picture line at a time by whole words: a written word is one slot, a read word one
//             slot. A word half covered at an end of a fill or copy is written with the byte lane enables (no read),
//             except that 16 colours share a byte between two pixels: each odd end reads that word first (+1 slot).
//             A single pixel (lines, points, keyed or per-pixel copies, questions): 256 colours one slot to write and
//             one to read; 16 colours two slots to write (read-modify-write), one to read. A letter: 8 rows of whole
//             words (4 in 256 colours, 2 in 16) written, and read too with OVER. Nothing is cached between pixels.
//             The time of a command's slots is spread evenly over the ticks the engine is busy with it (2.016 ticks a slot).
//   watch     the stock cells redrawn: a row of 8 x wide pixels for each of 8 x tall rows, in whole words (the engine charges
//             these at the same rate when they are drawn, 8.2; a pixel told is a write the chip makes: counted here as watch work, and charged at the same rate).
//   cpu       one slot for every instruction fetch, memory read and memory write, at the tick it starts; none for
//             internal cycles, ports or an unmapped or write-protected chunk.
"use strict";

import { TICKS_PER_VT, VT_PER_LINE, LINES, TICKS_PER_FRAME } from './clock.js';
import { SCREEN_X, SCREEN_W } from './raster.js';

export const USERS = ['display', 'sprites', 'engine', 'cpu'];
export const TICKS_PER_LINE = TICKS_PER_VT * VT_PER_LINE;            // 1,792
export const SLOTS_PER_LINE = [TICKS_PER_LINE, 2 * TICKS_PER_LINE];   // one slot a tick, two slots a tick
export const FIRST_PICTURE_LINE = 40;                                   // the 2068 line of picture line 0 (raster.js)
const STOCK_CHUNKS = [2, 3];                                            // $4000-$7FFF: block RAM in the FPGA

const words = (a, b) => (b > a ? ((b - 1) >> 1) - (a >> 1) + 1 : 0);      // 16-bit words touched by bytes [a, b)

export function createSlotCounter({ bus = null, video = null, memory = null } = {}) {
  const line = { display: new Float64Array(LINES), sprites: new Float64Array(LINES), engine: new Float64Array(LINES),
    cpu: new Float64Array(LINES), cpuAll: new Float64Array(LINES) };
  let watchFrame = 0, spans = [], acc = 0, inCommand = false;
  const total = () => ({ frames: 0, sum: Object.fromEntries([...USERS, 'cpuAll', 'watch'].map((u) => [u, 0])),
    worst: Object.fromEntries([...USERS, 'cpuAll', 'all'].map((u) => [u, 0])), worstLine: 0 });
  let stats = total();
  let last = null;                                                         // the last whole frame: { line, sum, worst, worstLine, watch }

  const counter = {
    on: false,
    // ---- the video chip's calls ----
    // A span [from, to) of the 512 picture columns of 2068 line `sy` (0-191) is painted; `perLine` holds, for each of the n (one or two)
    // picture lines of it, [words of the line, sprite words on the line]. The words of a line are shared among its spans so that the
    // spans add up to the line.
    paint(sy, from, to, perLine, n) {
      const l = FIRST_PICTURE_LINE + sy, a = from - SCREEN_X, b = to - SCREEN_X;
      for (let i = 0; i < 2 * n; i += 2) {
        line.display[l] += Math.floor(perLine[i] * b / SCREEN_W) - Math.floor(perLine[i] * a / SCREEN_W);
        line.sprites[l] += Math.floor(perLine[i + 1] * b / SCREEN_W) - Math.floor(perLine[i + 1] * a / SCREEN_W);
      }
    },
    // Engine and watch work: n slots. Inside a command (or a letter told) it is the engine's, else the watch's.
    gfx(n) { acc += n; },
    read(a, b) { acc += words(a, b); },
    write(a, b) { acc += words(a, b); },
    pixelRead() { acc += 1; },
    pixelWrite(colours) { acc += colours === 256 ? 1 : 2; },
    engineBegin() { watchFrame += acc; acc = 0; inCommand = true; },
    engineEnd(tick, until) {
      inCommand = false;
      if (acc > 0) spans.push({ t0: tick, t1: Math.max(until, tick + 1), n: acc });
      acc = 0;
    },
    // ---- the processor ----
    cpuAccess(addr, mapped) {                                              // mapped: map.read or map.write
      const c = addr >>> 13, l = Math.min(LINES - 1, Math.max(0, Math.floor((bus.ticks - bus.frameStart) / TICKS_PER_LINE)));
      const view = mapped[c];
      if (view === bus.open || view === bus.sink) return;
      line.cpuAll[l]++;
      if (STOCK_CHUNKS.includes(c) && memory !== null && view.buffer === memory.ram.buffer) return;
      line.cpu[l]++;
    },
    // ---- the frame ----
    // The frame that ended at tick `end` is added up. Called at each frame's end (the machine's onFrame).
    frameEnd(end) {
      const start = end - TICKS_PER_FRAME;
      if (!inCommand) { watchFrame += acc; acc = 0; }   // untimed work: the watch redraw, a pixel told
      // Engine spans: spread over the lines of this frame they cover; a span that goes on stays for the next.
      const keep = [];
      for (const s of spans) {
        const t0 = Math.max(s.t0, start), t1 = Math.min(s.t1, end), length = s.t1 - s.t0;
        if (t1 > t0) {
          for (let l = Math.floor((t0 - start) / TICKS_PER_LINE); l < LINES; l++) {
            const a = Math.max(t0, start + l * TICKS_PER_LINE), b = Math.min(t1, start + (l + 1) * TICKS_PER_LINE);
            if (b <= a) { if (a >= t1) break; continue; }
            line.engine[l] += s.n * (b - a) / length;
          }
        }
        if (s.t1 > end) keep.push(s);
      }
      spans = keep;
      const sum = {}, worst = { all: 0 };
      let worstLine = 0;
      for (const u of [...USERS, 'cpuAll']) { sum[u] = 0; worst[u] = 0; for (let l = 0; l < LINES; l++) { sum[u] += line[u][l]; worst[u] = Math.max(worst[u], line[u][l]); } }
      for (let l = 0; l < LINES; l++) {
        const t = line.display[l] + line.sprites[l] + line.engine[l] + line.cpu[l];
        if (t > worst.all) { worst.all = t; worstLine = l; }
      }
      sum.watch = watchFrame;
      last = { line: Object.fromEntries(Object.entries(line).map(([u, a]) => [u, Float64Array.from(a)])), sum, worst, worstLine, watch: watchFrame };
      stats.frames++;
      for (const u of Object.keys(sum)) stats.sum[u] += sum[u];
      for (const u of Object.keys(worst)) stats.worst[u] = Math.max(stats.worst[u], worst[u]);
      if (worst.all >= stats.worst.all) stats.worstLine = worstLine;
      for (const a of Object.values(line)) a.fill(0);
      watchFrame = 0;
    },
    get last() { return last; },
    // Since the last reset: frames, the average of each user a frame and a line, and the worst line seen.
    get stats() {
      const n = Math.max(stats.frames, 1), perFrame = {}, perLine = {};
      for (const u of Object.keys(stats.sum)) { perFrame[u] = stats.sum[u] / n; perLine[u] = stats.sum[u] / n / LINES; }
      return { frames: stats.frames, perFrame, perLine, worst: { ...stats.worst }, worstLine: stats.worstLine };
    },
    reset() { stats = total(); last = null; for (const a of Object.values(line)) a.fill(0); watchFrame = 0; spans = []; acc = 0; inCommand = false; },
    // ---- on and off ----
    attach() {
      if (counter.on) return counter;
      counter.on = true;
      if (video) video.slotCounter = counter;
      if (bus) {
        bus.devices.push(hook);
        const cb = bus.cpuBus;
        for (const name of ['fetch', 'read', 'write']) {
          const original = cb[name];
          wrapped[name] = original;
          cb[name] = name === 'write'
            ? (addr, value) => { counter.cpuAccess(addr, bus.map.write); return original(addr, value); }
            : name === 'fetch'
              ? (addr, ir) => { counter.cpuAccess(addr, bus.map.read); return original(addr, ir); }
              : (addr) => { counter.cpuAccess(addr, bus.map.read); return original(addr); };
        }
      }
      return counter;
    },
    detach() {
      if (!counter.on) return;
      counter.on = false;
      if (video) video.slotCounter = null;
      if (bus) {
        const at = bus.devices.indexOf(hook);
        if (at >= 0) bus.devices.splice(at, 1);
        for (const name of Object.keys(wrapped)) { bus.cpuBus[name] = wrapped[name]; delete wrapped[name]; }
      }
    },
  };
  const wrapped = {};
  const hook = { name: 'slot counter', onFrame: (end) => counter.frameEnd(end) };
  return counter;
}
