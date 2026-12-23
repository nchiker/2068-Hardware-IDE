// The demo demos/scld2-draw.asm (docs/SCLD2_DRAWING_BRIEF.md 12) on the stock ROM and the real core: each page's picture, its
// times, SPACE going on, the FILL stopped by SPACE, and the end. Pictures to out/demos/draw-*.png, for looking at.
//   node tests/scld2-draw-demo.mjs
"use strict";
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PRESETS, machineFor } from '../core/config.js';
import { homeRom, exRom, tapCode, screenText, checker } from './lib.mjs';
import { writePng } from '../spike/png.mjs';

const { check, done } = checker();
const OUT = fileURLToPath(new URL('../out/demos/', import.meta.url));
mkdirSync(OUT, { recursive: true });
const SLOTS = { ...PRESETS[0].slots, memory: 'plus-128k', video: 'scld2' };

function start(slots = SLOTS) {
  const m = machineFor(slots, { home: homeRom, ex: exRom });
  for (let i = 0; i < 200; i++) m.runFrame();
  const { org, bytes } = tapCode(new URL('../demos/scld2-draw.tap', import.meta.url));
  m.memory.ram.set(bytes, org);
  // The stack below $8000, as the tape's CLEAR leaves it: the display delays the CPU there, so the speed page's figures are the page's.
  m.memory.ram.set([0x18, 0xFE], 0xFE00); m.memory.ram.set([0x00, 0xFE], 0x7FF0);
  Object.assign(m.cpu.state, { pc: org, sp: 0x7FF0, halted: 0, iff1: 1, iff2: 1 });
  return m;
}
const run = (m, n) => { for (let i = 0; i < n; i++) m.runFrame(); };
const press = (m) => { m.keyboard.matrix[7] = 0x1E; run(m, 4); m.keyboard.matrix[7] = 0x1F; run(m, 2); };
function shot(m, name) {
  const { width, height, rgba } = m.video.frame();                     // twice as high in modes 5 and 6
  const seen = new Map(), palette = [];
  const pixels = Array.from(rgba, (v) => { if (!seen.has(v)) { seen.set(v, palette.length); palette.push([v & 255, (v >>> 8) & 255, (v >>> 16) & 255]); } return seen.get(v); });
  writePng(OUT + `draw-${name}.png`, { width, height, pixels, palette });
}
// The text of a row of cells, read back from the picture: a dot is set when it is not the cell's recorded paper; the shapes are the ROM's.
const FONT = new Map(Array.from({ length: 96 }, (_, i) => [Array.from(homeRom.subarray(0x3D00 + i * 8, 0x3D00 + i * 8 + 8)).join(), String.fromCharCode(32 + i)]));
const BOLD = new Map(Array.from({ length: 96 }, (_, i) => [Array.from(homeRom.subarray(0x3D00 + i * 8, 0x3D00 + i * 8 + 8), (b) => b | (b >> 1)).join(), String.fromCharCode(32 + i)]));
function rowText(m, row) {
  const v = m.added.video, width = v.mode === 6 ? 512 : 256, cols = width / 8;
  let text = '';
  for (let col = 0; col < cols; col++) {
    const paper = v.record(row * cols + col).paper;
    const shape = Array.from({ length: 8 }, (_, y) => Array.from({ length: 8 }, (_, x) => (v.ram[(row * 8 + y) * width + col * 8 + x] !== paper ? 0x80 >> x : 0)).reduce((a, b) => a | b, 0)).join();
    text += FONT.get(shape) ?? BOLD.get(shape) ?? '?';
  }
  return text.trimEnd();
}
const times = (text) => [...text.matchAll(/(\d+\.\d) MS/g)].map((t) => Number(t[1]));
const dot = (m, x, y) => m.added.video.ram[y * (m.added.video.mode === 6 ? 512 : 256) + x];

{
  const bare = start(PRESETS[0].slots); run(bare, 30);
  check('without the SCLD 2 it says so', screenText(bare).join(' ').includes('NEEDS THE SCLD 2'), screenText(bare).join(' '));
}
const m = start(), v = m.added.video;
run(m, 120);
shot(m, '1-colour');
{
  // Cells of the lines' own colours (yellow ink on black paper): none on the left, many on the right.
  const clashed = (from) => { let n = 0; for (let row = 5; row < 20; row++) for (let col = from; col < from + 15; col++) { const r = v.record(row * 32 + col); if (r.ink === 14 && r.paper === 0) n++; } return n; };
  const yellow = (from) => { let n = 0; for (let y = 40; y < 160; y++) for (let x = from; x < from + 120; x++) if (dot(m, x, y) === 14) n++; return n; };
  check('page 1: mode 2, a title, a sentence, SPACE: next; the same yellow lines on both sides, and only on the right do the cells take new colours', v.mode === 2 && rowText(m, 0).includes('TWO WAYS TO COLOUR') && rowText(m, 1).includes('touched squares') && rowText(m, 3).includes('OLD COLOURS STAY') && rowText(m, 3).includes('NEW COLOURS') && rowText(m, 23).includes('SPACE: next') && clashed(0) === 0 && clashed(17) > 40 && yellow(0) > 200 && yellow(136) > 200, `${clashed(0)} ${clashed(17)} ${yellow(0)} ${yellow(136)} ${rowText(m, 3)}`);
  check('page 1: the time', times(rowText(m, 21)).length === 1, rowText(m, 21));
}
press(m);
run(m, 100);
{
  const shots = new Set(), one = () => Array.from(v.ram.subarray(60 * 256, 61 * 256)).join();
  for (let i = 0; i < 200; i++) { run(m, 1); shots.add(one()); }
  check('page 2: the box flips over and back, again and again (a line of it takes two values); a time', v.mode === 2 && shots.size === 2 && rowText(m, 0).includes('TURN OVER') && times(rowText(m, 21)).length === 1, `${shots.size} ${rowText(m, 21)}`);
  shot(m, '2-turn');
  run(m, 45);
  shot(m, '2-turn-b');
}
press(m);
run(m, 200);
shot(m, '3-fill');
check('page 3: mode 6; the room, the spiral and the comb are filled, each in its colour, and three times are shown; the background stays black', v.mode === 6 && dot(m, 20, 52) === 12 && dot(m, 188, 52) === 10 && dot(m, 356, 52) === 13 && dot(m, 4, 40) === 0 && dot(m, 170, 100) === 0 && times(rowText(m, 27)).length === 3, `${dot(m, 20, 52)} ${dot(m, 188, 52)} ${dot(m, 356, 52)} ${dot(m, 4, 40)} ${rowText(m, 27)}`);
press(m);
run(m, 100);
{
  const seen = new Set();
  for (let i = 0; i < 90; i++) { run(m, 1); seen.add(dot(m, 2, 30)); }
  check('page 3, the snake: it fills again and again, blue and green; the title stays', seen.has(1) && seen.has(4) && dot(m, 4, 14) === 0 && rowText(m, 0).includes('FILL') && rowText(m, 1).includes('SPACE stops one') && rowText(m, 47) === ' SPACE: stop', `${[...seen]}`);
  // SPACE: one more fill, red, stopped by the program half way: two colours on the screen.
  m.keyboard.matrix[7] = 0x1E; run(m, 6); m.keyboard.matrix[7] = 0x1F; run(m, 60);
  shot(m, '3-stopped');
  check('page 3: after the stop the last line says SPACE: next', rowText(m, 47) === ' SPACE: next', rowText(m, 47));
  const said = rowText(m, 45), top = dot(m, 2, 30), bottom = dot(m, 2, 350);
  let boundary = 0;
  while (boundary < 330 && dot(m, 2, 24 + boundary) === 2) boundary++;
  check('page 3: after SPACE a red fill is stopped part way, and says so: red above, the old colour below, the change near the middle', said.includes('Stopped by the program half way') && top === 2 && (bottom === 1 || bottom === 4) && boundary > 60 && boundary < 270, `${said} / top ${top}, bottom ${bottom}, red for ${boundary} lines`);
  run(m, 60);
  check('page 3: after the stop nothing is filled any more', (() => { const a = Array.from(v.ram.subarray(0, 512 * 384)).join(); run(m, 60); return a === Array.from(v.ram.subarray(0, 512 * 384)).join(); })());
}
press(m);
run(m, 500);
shot(m, '4-row');
{
  const ten = times(rowText(m, 19))[0], str = times(rowText(m, 21))[0];
  check('page 4: a screen of text by command 10 and again by the string; both times shown, the string the shorter', v.mode === 2 && rowText(m, 3) === 'The quick brown fox jumps over.' && rowText(m, 18) === 'The quick brown fox jumps over.' && ten > 0 && str > 0 && str < ten && rowText(m, 19).includes('LETTER BY LETTER') && rowText(m, 21).includes('WHOLE ROW AT ONCE'), `${rowText(m, 19)} / ${rowText(m, 21)} / ${rowText(m, 3)}`);
}
press(m);
run(m, 60);
{
  shot(m, '5-circles');
  const counts = new Set(), right = () => Array.from(v.ram.subarray(32 * 256, 160 * 256)).filter((_, i) => i % 256 >= 136);
  const pictures = new Set();
  for (let i = 0; i < 260; i++) { run(m, 1); const p = right().join(); pictures.add(p); if (pictures.size === 2 && !counts.size) { counts.add(1); shot(m, '5-circles-rings'); } }
  check('page 5: the rings on the right appear and vanish: two pictures, in turn; the target is there, with its time', v.mode === 2 && pictures.size === 2 && rowText(m, 0).includes('CIRCLES') && v.record(12 * 32 + 8).paper !== 0 && times(rowText(m, 21)).length === 1, `${pictures.size} ${rowText(m, 21)}`);
}
press(m);
run(m, 320);
shot(m, '6-speed');
{
  const rates = [4, 6, 8, 10].map((row) => Number(rowText(m, row).split(/\s+/).at(-1)));
  check('page 6: the CPU speed, and boxes, fills, letters and circles a second; that these are the simulator\'s times', rowText(m, 2).startsWith(' CPU speed 1X') && rates.every((r) => r > 20) && rates[2] > 1000 && rowText(m, 22).includes('Simulator speed. FPGA may vary.'), `${[2, 4, 6, 8, 10, 22].map((r) => rowText(m, r)).join(' / ')}`);
}
press(m);
run(m, 30);
check('the end: the stock picture, slot 5 given back, DONE', v.mode === 0 && screenText(m).join(' ').includes('DRAWING DEMO DONE') && m.added.memory.slots.every((s) => s === 0xFF), screenText(m).join(' '));
{
  // At 4x the speed page says 4x.
  const fast = start({ ...SLOTS, speed: 4 });
  run(fast, 120);
  for (let page = 0; page < 10; page++) { press(fast); run(fast, 200); if (fast.added.video.mode === 2 && rowText(fast, 0).includes('SPEED')) break; }
  run(fast, 300);
  shot(fast, '6-speed-4x');
  check('at 4x the speed page says 4x', rowText(fast, 2).includes('CPU speed 4X'), rowText(fast, 2));
}
{
  // SPACE while a page is busy or pausing goes on. To a page: press until its title shows.
  const to = (k, title) => { for (let i = 0; i < 12 && !rowText(k, 0).includes(title); i++) { press(k); run(k, 30); } return rowText(k, 0).includes(title); };
  const k = start(), kv = k.added.video;
  run(k, 8);
  const here = to(k, '3. FILL');
  run(k, 5);                                               // in the pause after the first fill
  press(k); run(k, 30);
  check('page 3: SPACE in the pause between the shapes goes on to the snake', here && rowText(k, 1).includes('SPACE stops one'), rowText(k, 1));
  press(k); run(k, 90);                                    // stop
  press(k); run(k, 25);                                    // page 4, in its first pause
  const four = kv.mode === 2 && rowText(k, 0).includes('A ROW IN ONE GO');
  press(k); run(k, 30);
  check('page 4: one SPACE in a pause goes on to the circles', four && rowText(k, 0).includes('CIRCLES'), rowText(k, 0));
  for (const after of [30, 130]) {
    const six = start();
    run(six, 8);
    const there = to(six, 'SPEED');
    run(six, after - 30);
    press(six); run(six, 20);
    check(`page 6: SPACE ${after} frames in, while it measures, ends the demo`, there && six.added.video.mode === 0 && screenText(six).join(' ').includes('DRAWING DEMO DONE'), screenText(six).join(' '));
  }
}
done();
