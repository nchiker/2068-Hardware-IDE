// Fixes from the step F fresh review (docs/STEP_F_FRESH_REVIEW.md), checked in step G: M1 a *sprite is all or none (go is clear while the record is
// written), L1 *draw and *show leave nothing on the stack in the check pass, L3 *shape follows a moved stock view.   node tests/motion-fresh.mjs
"use strict";
import { enter, type, chord, run } from './commands-lib.mjs';
import { checker } from './lib.mjs';
import { fitted } from './motion-lib.mjs';

const { check, done } = checker();

// ---- M1: two sprites along a diagonal; at every frame the live record must be on it (x + top line = 160) ---------------------------------
{
  const m = fitted(2), v = m.added.video;
  m.video.videoOn = false;
  enter(m, '10 {FOR} i=0 {TO} 100: *sprite 0,i,i,0: *sprite 1,i,i,0: *hide 2: {NEXT} i: {GO TO} 10');
  for (const speed of [1]) {
    m.setSpeed(speed);
    enter(m, '{RUN}', 10);
    const s16 = (r, at) => { const x = r[at] | (r[at + 1] << 8); return x & 0x8000 ? x - 65536 : x; };
    let torn = 0, moves = 0, last = -1, goUp = 0, writes = 0;
    const write = v.write;     // the cause itself: a record byte ($60) is never written while go ($64 bit 1) is set
    v.write = (r, value, tick) => { if (r === 0x61) { writes++; if (v.read(0x64) & 2) goUp++; } return write(r, value, tick); };
    for (let f = 0; f < 3000; f++) {
      m.runFrame();
      for (const n of [0, 1]) {
        const r = v.sprite(n, true);
        if (!(r[5] & 1)) continue;
        const x = s16(r, 0), top = s16(r, 2);
        if (n === 1 && x !== last) { moves++; last = x; }
        if (x + top !== 160) torn++;
      }
    }
    v.write = write;
    check(`M1: go is clear at every one of the ${writes} record-byte writes of 3,000 frames`, writes > 3000 && goUp === 0, `${goUp} with go set`);
    check(`M1: the CPU at ${speed}x, 3,000 frames of *sprite pairs: no frame shows a sprite at a place never asked for`, torn === 0 && moves > 500, `${torn} torn, ${moves} moves`);
    chord(m, ['CS', 'SPACE']); run(m, 20);
  }
}

// ---- L1: *draw, *show and *flip with a line only checked leave the stack as they found it (stock's end of statement is not left behind) ------
{
  const m = fitted(2), s = m.cpu.state, ram = m.memory.ram;
  m.video.videoOn = false;
  const orig = m.cpu.step;
  let depths = [];
  m.cpu.step = () => { if (s.pc === 0x1B4A && !(ram[23611] & 0x80)) depths.push(s.sp); return orig(); };
  const depthOf = (line) => { depths = []; enter(m, line, 30); return depths; };
  const base = new Set(depthOf('10 *fill 1'));
  const d = [...depthOf('20 *draw 1'), ...depthOf('30 *show 1'), ...depthOf('40 *flip'), ...depthOf('50 *draw 1: *draw 1: *draw 1: *draw 1')];
  check('L1: the check pass of *draw, *show, *flip and four *draw in a line reaches the end of statement with the stack where *fill leaves it', d.length > 0 && d.every((x) => base.has(x)), `${[...base]} / ${[...new Set(d)]}`);
  m.cpu.step = orig;
}

// ---- L3: *shape in modes 1 and 2 with the stock view moved: the shape is where *box drew -----------------------------------------------------
for (const [name, reg] of [['columns ($58)', 0x58], ['rows ($59)', 0x59]]) {
  for (const move of [0, 2]) {
    const m = fitted(2), v = m.added.video;
    m.video.videoOn = false;
    if (move) enter(m, `{OUT} 39,${reg}: {OUT} 47,${move}`);
    enter(m, '{PAPER} 0: {CLS}');
    enter(m, '{INK} 6: *box 20,40,16,16');
    enter(m, '*shape 0,20,40');
    const shape = v.ram.subarray(48 * 8192, 48 * 8192 + 256);
    check(`L3: stock view moved ${move} ${name}: *shape 0,20,40 after *box 20,40,16,16 takes all 256 pixels`, shape.filter((b) => b === 6).length === 256, `${shape.filter((b) => b === 6).length} of 256`);
  }
}
done();
