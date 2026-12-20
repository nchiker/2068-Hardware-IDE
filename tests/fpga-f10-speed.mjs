// The speed figures of the F10 fit (fpga/F10_BRIEF.md section 9 checks 4 and 6): the frames of fixed timed BASIC lines at each board speed, typed as the board's check types them. Imported by tests/fpga-spd.mjs.
// A timed line is `PAUSE 1`, then a fixed loop between two readings of FRAMES: PAUSE 1 resumes right after a frame interrupt, so the board and the simulator start the line at the same video phase.
// `offset` (frames-fit option for check 6, review): the number of T-states of padding run after PAUSE 1 returns, to separate a start-phase effect from a fault.
"use strict";
import { machine } from './fpga-f10-fit.mjs';
import { run, chord, type, text, release } from './commands-lib.mjs';
import { MATRIX_KEY } from '../app/pc-keyboard.js';

const ENTER = ['ENTER'];
const LINES = {
  loop: '10 {PAUSE} 1: {LET} f=@frames: {FOR} i=1 {TO} 300: {NEXT} i: {PRINT} "LOOP ";@frames-f',
  beep: '10 {BEEP} .2,0: {PRINT} "BEEP"',        // BEEP stops the interrupts (FRAMES does not count in it): its length is the ticks from the first to the last speaker change, not frames
};
const MEASURED = { beep: true };
// Frames of each line at ceiling `ceil`, run at `*speed m` for m = 1 .. ceil: { loop: { 1: n, 2: n, 4: n }, beep: {...} }
export function speedFigures(ceil, { lines = Object.keys(LINES), plant = null } = {}) {      // plant: 'nodoor' (the slow door off) or 'flat' (the speed word ignored): planted faults of the unit
  const out = {};
  for (const name of lines) {
    out[name] = {};
    for (let m = 1; m <= ceil; m *= 2) {
      const mm = machine('classic-f10', { speed: ceil, ...(plant === 'nodoor' ? { slowDoor: false } : {}) }); mm.video.videoOn = false;
      const edges = []; { const sp = mm.bus.signals.speaker; let last = 0; mm.bus.signals.speaker = (value, tick) => { if ((value ^ last) & 0x18) edges.push(tick); last = value; return sp(value, tick); }; }
      run(mm, 200); chord(mm, ENTER); run(mm, 20);
      type(mm, plant === 'flat' ? '*speed 1' : '*speed ' + m); chord(mm, ENTER); run(mm, 20);
      type(mm, LINES[name]); chord(mm, ENTER); run(mm, 6);
      type(mm, '{RUN}'); chord(mm, ENTER);
      let got = null;
      if (MEASURED[name]) { for (let i = 0; i < 60 && got === null; i++) { run(mm, 20); if (text(mm).includes('BEEP') && edges.length > 20) { let i = edges.length - 1; while (i > 0 && edges[i] - edges[i - 1] < 300000) i--; got = edges.at(-1) - edges[i]; } } }
      else for (let i = 0; i < 60 && got === null; i++) { run(mm, 20); const r = new RegExp(name.toUpperCase() + ' (\\d+)').exec(text(mm)); if (r) got = +r[1]; }
      out[name][m] = got; if (got === null && process.env.F10_DEBUG) console.log(name, m, text(mm));
    }
  }
  return out;
}
