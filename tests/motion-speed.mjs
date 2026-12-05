// Step F speed numbers (docs/STEP_F_PLAN.md section 6), measured in Node: BASIC loops by stock's own FRAMES counter; the chip's engine time
// in simulated milliseconds (invented rates) and the work in real milliseconds. A measurement; it has no pass or fail beyond finishing.
//   node tests/motion-speed.mjs            Not tried on a Pi 400.
"use strict";
import { enter, type, chord, run, hold, release } from './commands-lib.mjs';
import { ENTER } from './rom-compare/keymap.mjs';
import { fitted } from './motion-lib.mjs';
import { VID, COMMAND, PICTURE_BYTES } from '../core/scld2.js';
import { MASTER_HZ, FRAME_HZ } from '../core/clock.js';

const row = (what, value, unit, how) => console.log(`${what.padEnd(58)} ${String(value).padStart(10)} ${unit.padEnd(14)} ${how}`);
// Frames from the first to the last write of chip register `reg` while a loop of `count` runs `body` (the chip's own frame counter, $65).
// A one-line loop: 10 FOR i=1 TO count: body: NEXT i: POKE 60000,1.
const span = (m, body, reg, count = 50) => {
  const v = m.added.video, ram = m.memory.ram, write = v.write;
  let first = -1, last = -1, writes = 0;
  v.write = (r, value, t) => { if (r === reg) { if (first < 0) first = v.frames; last = v.frames; writes++; } return write(r, value, t); };
  enter(m, `10 {FOR} i=1 {TO} ${count}: ${body}: {NEXT} i: {POKE} 60000,1`);
  ram[60000] = 0;
  type(m, '{RUN}'); hold(m, ['ENTER']);
  for (let k = 0; k < 3000 && ram[60000] !== 1; k++) { run(m, 1); if (k === 6) release(m); }
  release(m);
  v.write = write;
  return { frames: (last - first + 256) % 256, writes };
};

// ---- F1: flips ------------------------------------------------------------------------------------------------------------------------
{
  // A new machine for each: a second program typed after a run does not replace the first (the typed ENTER of the run is still held).
  const a = span(fitted(2), '*flip', 0x46), b = span(fitted(2), '*show 1: *show 0', 0x46), c = span(fitted(2), '*draw 1: *draw 0', 0x47);
  row('50 *flip (draw nothing)', a.frames, 'frames', `first to last $46 write, ${a.writes} writes`);
  row('50 pairs *show 1, *show 0', b.frames, 'frames', `${b.writes} flips: one frame each`);
  row('50 pairs *draw 1, *draw 0 (no flip)', c.frames, 'frames', `${c.writes} writes of $47: a BASIC statement costs about ${(c.frames * 16.63 / c.writes).toFixed(2)} ms here, the star word included`);
}
// ---- F1: copy picture to picture, mode 6 ---------------------------------------------------------------------------------------------
{
  const m = fitted(6), v = m.added.video;
  v.ram.fill(5, 0, PICTURE_BYTES);
  v.write(0x47, 1, m.bus.ticks);
  const params = (at, bytes) => { v.write(VID.pindex, at, m.bus.ticks); for (const b of bytes) v.write(VID.pdata, b, m.bus.ticks); };
  v.write(VID.window, 0, m.bus.ticks);
  params(0, [0, 0, 0, 0, 0, 2, 112, 1, 0, 0, 0, 0]);                  // x 0, y 0, width 512, height 368
  params(14, [0x80]);
  const t0 = m.bus.ticks, real = performance.now();
  v.write(VID.command, COMMAND.copy, t0);
  const work = performance.now() - real;
  let k = 0;
  while (v.read(VID.command, t0 + k * 1000) & 0x80) k++;
  row('copy picture 0 to picture 1, mode 6 (512 x 368)', (k * 1000 / MASTER_HZ * 1000).toFixed(1), 'ms charged', 'the engine\'s invented rate (14 M pixels a second)');
  row('... the same copy, real time', work.toFixed(2), 'ms in Node', 'performance.now around the command (copyWithin / set)');
  row('a frame is', (1000 / FRAME_HZ).toFixed(2), 'ms', '');
}
// ---- F2: the view offset -----------------------------------------------------------------------------------------------------------------
{
  const w = span(fitted(6), '*camera i,0', 0x68, 512);
  row('FOR i=0 TO 511: *camera i,0 (mode 6)', w.frames, 'frames', `first to last $68 write, ${w.writes} writes: a BASIC statement is about ${(w.frames * 16.63 / w.writes).toFixed(1)} ms`);
  const m = fitted(6), v = m.added.video, px = new Uint32Array(1 << 20), time = () => { const t = performance.now(); for (let r = 0; r < 20; r++) for (let sy = 0; sy < 184; sy++) { m.video.picture(px, 0, sy, 40, 552); } return (performance.now() - t) / 20; };
  const plain = time();
  v.write(0x68, 77, m.bus.ticks); v.write(0x69, 0, m.bus.ticks); v.write(0x6A, 33, m.bus.ticks); v.write(0x6B, 0, m.bus.ticks);
  v.tick(m.bus.frameStart + 1e6);
  const moved = time();
  row('mode 6, drawing the picture, no offset', plain.toFixed(2), 'ms in Node', 'performance.now, mean of 20 frames of 184 lines');
  row('... with offset 77,33', moved.toFixed(2), 'ms in Node', 'the same; the offset costs a modulo per line and an AND per pixel');
}
