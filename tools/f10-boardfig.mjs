// Ours (F10 end review I1), MIT. The JS machine's figures for the timing lines of board checks 4, 6 and 7 (the board's lines are typed by tools/fpga-keys.mjs --line), so a board run can be read against them.
//   node tools/f10-boardfig.mjs LINE CEIL SETTING [HOLD]     LINE: loop | peek | dma (the lines below); CEIL: the ceiling (1, 2 or 4); SETTING: the *speed typed first; HOLD: frames ENTER is held on the last line (default 6, as tests/commands-lib.mjs chord)
// Prints the figure the JS F10 fit (tests/fpga-f10-fit.mjs, 'classic-f10') shows. Figures of 2026-12-21 (ceiling 2): loop 101 at *speed 1 and 51 at 2; peek 100 and 50; dma 32 and 17 (the board: loop 101 to 102 following the key hold, dma 31 at 1x; the bench replays equal, fpga/figures/f10-speed.md).
"use strict";
import { machine } from '../tests/fpga-f10-fit.mjs';
import { run, chord, type, text, hold, release } from '../tests/commands-lib.mjs';
const ENTER = ['ENTER'];
const LINES = {
  loop: ['10 {PAUSE} 1: {LET} f=@frames: {FOR} i=1 {TO} 300: {NEXT} i: {PRINT} "LOOP ";@frames-f', '{RUN}'],
  peek: ['{PAUSE} 1: {LET} f={PEEK} 23672: {FOR} i=1 {TO} 300: {NEXT} i: {PRINT} "LOOP ";{PEEK} 23672-f'],
  dma: ['*dma 255,16384,0,0,6912: {PAUSE} 1: {LET} f=@frames: {FOR} i=1 {TO} 40: *dma 0,0,255,16384,6912: {NEXT} i: {PRINT} "DMAF ";@frames-f'],
};
const [name, ceil, setting, h] = [process.argv[2], +process.argv[3], +process.argv[4], +(process.argv[5] ?? 6)];
if (!LINES[name] || !ceil || !setting) { console.log('usage: node tools/f10-boardfig.mjs loop|peek|dma CEIL SETTING [HOLD]'); process.exit(2); }
const mm = machine('classic-f10', { speed: ceil }); mm.video.videoOn = false;
run(mm, 200); type(mm, '*speed ' + setting); chord(mm, ENTER); run(mm, 20);
const ls = LINES[name];
for (let i = 0; i < ls.length; i++) { type(mm, ls[i]); if (i < ls.length - 1) chord(mm, ENTER), run(mm, 6); else { hold(mm, ENTER); run(mm, h); release(mm); } }
run(mm, 400);
console.log(name + ' at ceiling ' + ceil + ', *speed ' + setting + ', hold ' + h + ' frames: ' + text(mm).slice(-40));
