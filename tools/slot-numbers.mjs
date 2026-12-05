// Numbers for docs/FPGA_ARCHITECTURE.md 2.8: the RAM slot counter (core/slot-count.js) on modes 1-6 at 1x, 2x, 4x and 8x, with the
// processor in a tight loop of memory accesses (the most it can ask: 13 accesses in 42 T), with and without 16 sprites on the
// lines, and with the engine kept busy (a copy, at once again when it is free). A measurement: it writes nothing.
//   node tools/slot-numbers.mjs [--json]
"use strict";
import { machineFor, PRESETS } from '../core/config.js';
import { VID, COMMAND, SPRITE } from '../core/scld2.js';
import { createSlotCounter, SLOTS_PER_LINE } from '../core/slot-count.js';
import { TICKS_PER_FRAME, LINES } from '../core/clock.js';
import { homeRom, exRom } from '../tests/lib.mjs';

const MODES = { 1: [256, 192], 2: [256, 192], 3: [512, 192], 4: [512, 192], 5: [512, 384], 6: [512, 384] };
const LOOP = [0xF3, 0x2A, 0x00, 0x80, 0x22, 0x02, 0x80, 0xC3, 0x01, 0x90];       // DI; LD HL,($8000); LD ($8002),HL; JP back
const HALT = [0xF3, 0x76];
const WARM = 3, FRAMES = 8;

function run({ mode, speed, cpu, sprites, engine }) {
  const m = machineFor({ ...PRESETS[0].slots, video: 'scld2', memory: 'plus-128k', speed }, { home: homeRom, ex: exRom });
  const v = m.added.video, bus = m.bus;
  const w = (r, value) => v.write(r, value, bus.ticks);
  w(VID.mode, mode);
  m.memory.ram.set(cpu ? LOOP : HALT, 0x9000); m.cpu.state.pc = 0x9000;
  if (sprites) {                                                    // 64 sprites in four bands of 16 on the first 64 picture lines
    for (let n = 0; n < 64; n++) {
      w(SPRITE.select, n);
      const x = (n % 16) * 20, y = Math.floor(n / 16) * 16;
      for (const b of [x & 255, x >> 8, y & 255, y >> 8, 0, 1, 0, 0]) w(SPRITE.data, b);
    }
    w(SPRITE.control, 3);
  }
  const [W, H] = MODES[mode];
  const issue = () => {                                              // copy all but 8 lines down by 8: whole lines, whole bytes
    w(VID.pindex, 0);
    for (const b of [0, 0, 0, 0, W & 255, W >> 8, (H - 8) & 255, (H - 8) >> 8, 0, 0, 8, 0]) w(VID.pdata, b);
    w(VID.command, COMMAND.copy);
  };
  const counter = createSlotCounter({ bus, memory: m.memory, video: v }).attach();
  const frame = () => {
    if (!engine) { m.runFrame(); return; }
    const end = bus.frameStart + TICKS_PER_FRAME;
    while (bus.frameStart < end) {
      if (!(v.read(VID.command, bus.ticks) & 0x80)) issue();
      m.stepInstruction();
    }
  };
  for (let i = 0; i < WARM; i++) frame();
  counter.reset();
  for (let i = 0; i < FRAMES; i++) frame();
  const s = counter.stats, last = counter.last, wl = last.worstLine;
  const at = (u) => last.line[u][wl];
  return {
    worst: s.worst.all, worstLine: wl, parts: { display: at('display'), sprites: at('sprites'), engine: at('engine'), cpu: at('cpu') },
    worstEach: { display: s.worst.display, sprites: s.worst.sprites, engine: s.worst.engine, cpu: s.worst.cpu, cpuAll: s.worst.cpuAll },
    avgLine: (s.perFrame.display + s.perFrame.sprites + s.perFrame.engine + s.perFrame.cpu) / LINES,
    avgEach: { display: s.perLine.display, sprites: s.perLine.sprites, engine: s.perLine.engine, cpu: s.perLine.cpu },
    others: Float64Array.from({ length: LINES }, (_, l) => last.line.display[l] + last.line.sprites[l] + last.line.cpu[l]),   // what the engine finds taken, line by line
  };
}

const rows = [];
for (const mode of [1, 2, 3, 4, 5, 6]) {
  for (const speed of [1, 2, 4, 8]) {
    const cpuOnly = run({ mode, speed, cpu: true, sprites: false, engine: false });
    const withSprites = run({ mode, speed, cpu: true, sprites: true, engine: false });
    const busy = run({ mode, speed, cpu: true, sprites: true, engine: true });
    const displayOnly = run({ mode, speed, cpu: false, sprites: false, engine: false });
    rows.push({ mode, speed, displayOnly, cpuOnly, withSprites, busy });
  }
}
if (process.argv.includes('--json')) { console.log(JSON.stringify(rows, null, 1)); process.exit(0); }
const f = (x) => Math.round(x).toLocaleString('en-US');
const [ONE, TWO] = SLOTS_PER_LINE;
console.log('mode speed | display only: worst / avg | + CPU loop: worst / avg | + 16 sprites: worst / avg | + engine busy: worst (display + sprites + engine + cpu) / avg | engine left of its demand at the worst line, 1 / 2 slots a tick');
for (const r of rows) {
  const b = r.busy, p = b.parts, others = p.display + p.sprites + p.cpu;
  const demand = b.worstEach.engine || 1;
  const share = (cap) => Math.max(0, Math.min(1, (cap - others) / demand));
  console.log(`${r.mode}  ${r.speed}x | ${f(r.displayOnly.worst)} / ${f(r.displayOnly.avgLine)} | ${f(r.cpuOnly.worst)} / ${f(r.cpuOnly.avgLine)} | ${f(r.withSprites.worst)} / ${f(r.withSprites.avgLine)} | ${f(b.worst)} (${f(p.display)} + ${f(p.sprites)} + ${f(p.engine)} + ${f(p.cpu)}) / ${f(b.avgLine)} | ${(100 * share(ONE)).toFixed(0)}% / ${(100 * share(TWO)).toFixed(0)}%  (engine demand ${f(demand)}, others ${f(others)}; cpu worst ${f(b.worstEach.cpu)}, sprites worst ${f(b.worstEach.sprites)})`);
}
// The engine over a whole frame: it wants D slots on every line (its invented rate) and gets what the others leave, line by line.
console.log('\nengine over a whole frame (share of its invented rate, the lines with no picture included): mode speed | 1 slot a tick | 2 slots a tick');
for (const r of rows) {
  const { busy } = r, D = busy.worstEach.engine || 1;
  const share = (cap) => { let got = 0; for (let l = 0; l < LINES; l++) got += Math.max(0, Math.min(D, cap - busy.others[l])); return got / (LINES * D); };
  console.log(`${r.mode}  ${r.speed}x | ${(100 * share(ONE)).toFixed(0)}% | ${(100 * share(TWO)).toFixed(0)}%`);
}
