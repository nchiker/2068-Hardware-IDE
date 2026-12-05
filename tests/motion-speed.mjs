// Step F speed numbers (docs/STEP_F_PLAN.md section 6), measured in Node: BASIC loops by stock's own FRAMES counter; the chip's engine time
// in simulated milliseconds (invented rates) and the work in real milliseconds. A measurement; it has no pass or fail beyond finishing.
//   node tests/motion-speed.mjs            Not tried on a Pi 400.
"use strict";
import { enter, type, chord, run } from './commands-lib.mjs';
import { ENTER } from './rom-compare/keymap.mjs';
import { fitted } from './motion-lib.mjs';
import { VID, COMMAND, PICTURE_BYTES } from '../core/scld2.js';
import { MASTER_HZ, FRAME_HZ } from '../core/clock.js';

const row = (what, value, unit, how) => console.log(`${what.padEnd(58)} ${String(value).padStart(10)} ${unit.padEnd(14)} ${how}`);
const framesOf = (m, program) => {
  enter(m, program);
  const ram = m.memory.ram, frames = () => ram[23672] | (ram[23673] << 8);
  type(m, '{RUN}');
  const start = m.added.video.frames;
  chord(m, ENTER);
  const before = frames();
  let ticks = 0;
  while (ram[0xFE00] !== 1 && ticks++ < 4000) run(m, 1);          // the program ends with POKE 65024,1
  return { frames: (frames() - before) & 0xFFFF, waited: ticks };
};

// ---- F1: flips ------------------------------------------------------------------------------------------------------------------------
{
  const m = fitted(2);
  const a = framesOf(m, '10 POKE 65024,0: FOR i=1 TO 100: *flip: NEXT i: POKE 65024,1');
  row('100 *flip (draw nothing)', a.frames, 'frames', 'FRAMES; each *flip waits for the picture to change');
  const b = framesOf(m, '10 POKE 65024,0: FOR i=1 TO 100: *show 1: *show 0: NEXT i: POKE 65024,1');
  row('100 pairs *show 1, *show 0', b.frames, 'frames', 'FRAMES; 200 flips');
  const c = framesOf(m, '10 POKE 65024,0: FOR i=1 TO 100: *draw 1: *draw 0: NEXT i: POKE 65024,1');
  row('100 pairs *draw 1, *draw 0 (no flip)', c.frames, 'frames', 'FRAMES; a register write each');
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
