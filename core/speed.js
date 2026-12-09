// How fast does THIS computer run the machine? Shared by tests/bench.mjs and the speed page (app/speed.html).
// Each case is run several times; the median is reported as a multiple of real time (below 1 cannot keep up).
"use strict";
import { createMachine } from './machine.js';
import { machineFor, PRESETS } from './config.js';
import { VID, COMMAND, LINK, testPicture } from './scld2.js';
import { FRAME_HZ } from './clock.js';

// $8000: ld hl,$4000 / ld (hl),a / ld de,$4001 / ld bc,$17FF / ldir / inc a / out ($FE),a / jr $8000
const HAMMER = [0x21, 0x00, 0x40, 0x77, 0x11, 0x01, 0x40, 0x01, 0xFF, 0x17, 0xED, 0xB0, 0x3C, 0xD3, 0xFE, 0x18, 0xEF];
export const SPEED_CASES = [
  ['stock ROM idle', {}, false],
  ['screen hammer', { contention: 'none' }, true],
  ['screen hammer + contention', {}, true],
  ['screen hammer + contention, 2x CPU', { speed: 2 }, true],
  ['screen hammer + contention, 4x CPU', { speed: 4 }, true],
  ['screen hammer + contention, 8x CPU', { speed: 8 }, true],
];

// A generator, so a page can stay alive: it yields progress before each timed run, and a row after each case.
// fit: () => ({ extra, attach(machine), video?(scld, sound) }) for invented hardware to be fitted, as tests/commands-fit.mjs gives.
export function* speedSteps(homeRom, exRom, { frames = 300, runs = 3, videos = [true, false], fit = null } = {}) {
  for (const [name, options, hammer] of SPEED_CASES) {
    for (const video of videos) {
      const rates = [];
      for (let run = 0; run < runs; run++) {
        yield { progress: `${name}, run ${run + 1} of ${runs}` };
        const added = fit?.();
        const extra = [...(added?.extra ?? [])];
        const fitVideo = added?.video && ((scld, sound, keyboard) => { extra.push(...added.video(scld, sound, keyboard)); return scld; });
        const m = createMachine({ homeRom, exRom, ...options, extra, ...(fitVideo ? { video: fitVideo } : {}) });
        added?.attach(m);
        m.video.videoOn = video;
        for (let i = 0; i < 180; i++) m.runFrame();
        if (hammer) { m.memory.ram.set(HAMMER, 0x8000); m.cpu.state.pc = 0x8000; }
        for (let i = 0; i < 120; i++) m.runFrame();
        const t0 = performance.now();
        for (let i = 0; i < frames; i++) m.runFrame();
        rates.push(frames * 1000 / (performance.now() - t0) / FRAME_HZ);
      }
      rates.sort((a, b) => a - b);
      yield { row: { name, video, xReal: +rates[runs >> 1].toFixed(1), slowest: +rates[0].toFixed(1) } };
    }
  }
}

// The SCLD 2's biggest screen, mode 6 (512 x 384 in 256 colours; docs/STEP_D_RUNBOOK.md, D1): what this computer
// takes, in milliseconds, against the 16.6 ms of one frame. The work is the simulator's, done in JavaScript; the
// 2068's own time for a command is its RAM slots at the chip's invented 14 million slots a second (docs/FPGA_ARCHITECTURE.md 8.1), and is not measured here.
export const FRAME_MS = 1000 / FRAME_HZ;
export const MODE6_CASES = [
  ['frame', 'mode 6: one frame of the whole machine, picture drawn'],
  ['display', 'mode 6: of that, drawing the picture'],
  ['scroll', 'mode 6: one full scroll (command 5, 512 x 376 up 8 lines)'],
  ['scroll-window', 'mode 6: the same scroll with one window open'],
  // The chip charges the watched stock view's redraw as engine time (8.2: in simulated ticks); this times the computer's work alone.
  ['watch', 'mode 6: watch on, whole stock screen rewritten, one frame, picture drawn (simulator only)'],
  // Step F (motion): written to run on a Pi 400 too; not run on a Pi 400 yet (docs/PI_HARDWARE.md).
  ['offset', 'mode 6: one frame with a view offset (77, 33), picture drawn'],
  ['sprites16', 'mode 6: one frame with 16 sprites, picture drawn'],
  ['sprites64', 'mode 6: one frame with 64 sprites, picture drawn'],
  ['touch64', 'mode 6: the touch pass at a frame end, 64 sprites'],
  ['picture-copy', 'mode 6: copy picture 0 to picture 1 (the work; the chip charges 13.5 ms of engine time)'],
];
// The stock screen, pixels and colour bytes.
const STOCK_SCREEN = 0x4000, STOCK_SCREEN_END = 0x5B00;

// A generator, as speedSteps: progress, then a row { id, name, ms, slowestMs } (the median and slowest of the runs).
export function* mode6Steps(homeRom, exRom, { frames = 300, scrolls = 200, runs = 3 } = {}) {
  const times = Object.fromEntries(MODE6_CASES.map(([id]) => [id, []]));
  for (let run = 0; run < runs; run++) {
    yield { progress: `mode 6, run ${run + 1} of ${runs}` };
    const m = machineFor({ ...PRESETS[0].slots, video: 'scld2' }, { home: homeRom, ex: exRom });
    for (let i = 0; i < 200; i++) m.runFrame();               // past start-up, which turns new parts off
    const video = m.added.video;
    testPicture(video, 6);
    // Drawn: the beam paints, and the frame is asked for, as the lab does (that puts its 480 rows together).
    const perFrame = (drawn, before = () => {}) => {
      m.video.videoOn = drawn;
      const one = () => { before(); m.runFrame(); if (drawn) m.video.frame(); };
      for (let i = 0; i < 30; i++) one();
      const t0 = performance.now();
      for (let i = 0; i < frames; i++) one();
      return (performance.now() - t0) / frames;
    };
    const whole = perFrame(true), without = perFrame(false);
    times.frame.push(whole);
    times.display.push(Math.max(0, whole - without));
    // Command 5 in window 0: from 0, 8, 512 x 376, to 0, 0. Written to the registers as a program's OUTs are.
    const write = (r, v) => video.write(r, v, m.bus.ticks);
    const command5 = () => {
      write(VID.window, 0);
      write(VID.pindex, 0);
      for (const v of [0, 0, 8, 0, 0, 2, 120, 1, 0, 0, 0, 0]) write(VID.pdata, v);
      write(VID.command, COMMAND.copy);
    };
    const perScroll = () => {
      for (let i = 0; i < 10; i++) command5();
      const t0 = performance.now();
      for (let i = 0; i < scrolls; i++) command5();
      return (performance.now() - t0) / scrolls;
    };
    times.scroll.push(perScroll());
    write(VID.window, 2);                                     // a 16 x 8 window in the middle
    for (const [i, v] of [24, 20, 16, 8].entries()) { write(VID.rindex, i); write(VID.rdata, v); }
    times['scroll-window'].push(perScroll());
    // Watch on, and every byte of the stock screen written before each frame, with a new value, as the processor's
    // writes reach the video chip (no 2068 program is that quick at stock speed). The chip then redraws all 768 stock
    // cells, doubled both ways: 196,608 picture pixels.
    write(VID.rindex, 2); write(VID.rdata, 0);                // the window closed again
    write(VID.link, LINK.watch);
    let value = 0;
    times.watch.push(perFrame(true, () => {
      value = (value + 1) & 0xFF;
      for (let addr = STOCK_SCREEN; addr < STOCK_SCREEN_END; addr++) {
        const chunk = addr >>> 13;
        m.bus.map.watch[chunk]?.beforeWrite(addr, m.bus.ticks, value);
        m.bus.map.write[chunk][addr & 0x1FFF] = value;
      }
    }));
    // Step F cases come last, so that the older rows are measured as they always were.
    // Step F: the view offset, 16 and 64 sprites, the touch pass, a copy of a whole picture to the other.
    write(0x68, 77); write(0x69, 0); write(0x6A, 33); write(0x6B, 0);
    times.offset.push(perFrame(true));
    write(0x68, 0); write(0x69, 0); write(0x6A, 0); write(0x6B, 0);
    video.ram.fill(5, 48 * 8192, 48 * 8192 + 256);            // shape 0: one colour
    const sprites = (count) => {
      for (let n = 0; n < 64; n++) {
        write(0x60, n);
        for (const b of n < count ? [(n * 7) & 255, 0, (n >> 2) * 8, 0, 0, 1, 0, 0] : [0, 0, 0, 0, 0, 0, 0, 0]) write(0x61, b);
      }
      write(0x64, 3);
    };
    sprites(16); times.sprites16.push(perFrame(true));
    sprites(64); times.sprites64.push(perFrame(true));
    const t1 = performance.now();
    for (let i = 0; i < frames; i++) video.tick(m.bus.ticks);
    times.touch64.push((performance.now() - t1) / frames);
    sprites(0);
    write(0x47, 1); write(VID.window, 0); write(VID.pindex, 0);
    for (const v of [0, 0, 0, 0, 0, 2, 112, 1, 0, 0, 0, 0]) write(VID.pdata, v);
    write(VID.pindex, 14); write(VID.pdata, 0x80);
    const t2 = performance.now();
    for (let i = 0; i < scrolls; i++) write(VID.command, COMMAND.copy);
    times['picture-copy'].push((performance.now() - t2) / scrolls);
    write(VID.pindex, 14); write(VID.pdata, 0); write(0x47, 0);
  }
  for (const [id, name] of MODE6_CASES) {
    const t = times[id].sort((a, b) => a - b);
    yield { row: { id, name, ms: +t[runs >> 1].toFixed(3), slowestMs: +t[runs - 1].toFixed(3) } };
  }
}
