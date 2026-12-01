// SCLD 2 step B (docs/MACHINE_PLAN.md, 2.2 and 2.8): in modes 1 and 2 the video ROM's screen bank tells the chip each
// letter in its own colours and each scroll, so two inks in one character cell do not clash. Typed with real key
// presses; what is SHOWN is checked, not only video memory.      node tests/scld2-tell.mjs
"use strict";
import { readFileSync } from 'node:fs';
import { FRAME_W, SCREEN_X, SCREEN_Y } from '../core/raster.js';
import { machine, enter, run, text } from './commands-lib.mjs';
import { checker } from './lib.mjs';

const { check, done } = checker();
const rom = new Uint8Array(readFileSync(new URL('../roms/commands.bin', import.meta.url)));
const fitted = () => machine(rom, { memory: 'plus-128k', video: 'scld2' });
const OWNER = '{PRINT} {AT} 5,5; {INK} 2;"O"; {AT} 5,5; {OVER} 1; {INK} 4;"/"';
const RED = 2, GREEN = 4, WHITE = 7;

// Picture colour numbers of the 8 x 8 cell at (row, col), modes 1 and 2.
function cell(m, row, col) {
  const { ram, mode } = m.added.video, out = [];
  for (let y = row * 8; y < row * 8 + 8; y++) for (let x = col * 8; x < col * 8 + 8; x++) {
    out.push(mode === 2 ? ram[y * 256 + x] : (ram[y * 128 + (x >> 1)] >> (x & 1 ? 0 : 4)) & 15);
  }
  return out;
}
// What the beam shows for that cell, as RGBA words.
function shown(m, row, col) {
  const { rgba } = m.video.frame(), out = [];
  for (let y = row * 8; y < row * 8 + 8; y++) for (let x = col * 8; x < col * 8 + 8; x++) out.push(rgba[(SCREEN_Y + y) * FRAME_W + SCREEN_X + 2 * x]);
  return out;
}
const rgbaOf = (m, n) => { const [r, g, b] = m.added.video.colour(n); return (0xFF000000 | (b << 16) | (g << 8) | r) >>> 0; };
const count = (list, v) => list.filter((x) => x === v).length;
// The pixels the font gives "O" and "/" (stock font at $3D00, from the ROM the machine runs).
const glyph = (m, ch) => Array.from({ length: 8 }, (_, i) => m.bus.peek(0x3D00 + (ch.charCodeAt(0) - 32) * 8 + i));

for (const mode of [2, 1]) {
  const m = fitted();
  enter(m, `*mode ${mode}`);
  enter(m, OWNER);
  run(m, 2);
  const pic = cell(m, 5, 5), O = glyph(m, 'O'), slash = glyph(m, '/');
  // Expected: O's pixels red, /'s pixels green, where both are set the paper (OVER), else paper.
  let wrong = 0;
  for (let i = 0; i < 64; i++) {
    const bit = 0x80 >> (i & 7), o = O[i >> 3] & bit, s = slash[i >> 3] & bit;
    const want = o && s ? WHITE : o ? RED : s ? GREEN : WHITE;
    if (pic[i] !== want) wrong++;
  }
  check(`mode ${mode}: the owner's test: O stays red, / is green, where they cross the paper (OVER)`, wrong === 0 && count(pic, RED) > 0 && count(pic, GREEN) > 0,
    `${wrong} pixels wrong; red ${count(pic, RED)}, green ${count(pic, GREEN)}`);
  const seen = shown(m, 5, 5);
  check(`mode ${mode}: ... and that is what the screen shows`, seen.every((v, i) => v === rgbaOf(m, pic[i])) && seen.includes(rgbaOf(m, RED)) && seen.includes(rgbaOf(m, GREEN)));
  check(`mode ${mode}: stock memory still holds what stock writes (one colour byte, ink 4)`, (m.memory.ram[0x5800 + 5 * 32 + 5] & 7) === GREEN);
  enter(m, '*mode 0');
  enter(m, OWNER);
  run(m, 2);
  const attr = m.memory.ram[0x5800 + 5 * 32 + 5];
  check(`mode ${mode}, then *mode 0: the same line clashes as on stock (one ink, green, for the cell)`, (attr & 7) === GREEN && m.added.video.mode === 0 && !m.added.videoRom.on);
}

// FLASH is done by the display: the picture's bytes stay, what is shown changes with the phase.
{
  const m = fitted();
  enter(m, '*mode 2');
  enter(m, '{PRINT} {AT} 2,2; {FLASH} 1; {INK} 1; {PAPER} 6;"F"');
  const bytes = cell(m, 2, 2), first = shown(m, 2, 2);
  run(m, 16);
  const later = shown(m, 2, 2);
  check('FLASH: the picture does not change, the display swaps ink and paper', bytes.join() === cell(m, 2, 2).join() && first.join() !== later.join()
    && first.every((v, i) => later[i] === (v === rgbaOf(m, 1) ? rgbaOf(m, 6) : rgbaOf(m, 1))));
}

// A scroll moves the letters' own colours with them.
{
  const m = fitted();
  enter(m, '*mode 2');
  enter(m, '10 {PRINT} {AT} 20,0; {INK} 2;"O"; {AT} 20,0; {OVER} 1; {INK} 4;"/"');
  enter(m, '20 {POKE} 23692,255: {PRINT} {AT} 21,0;: {PRINT} : {PRINT} : {PRINT} : {PAUSE} 0');
  enter(m, '{RUN}', 120);
  // Where stock memory says the cell went (its colour byte, ink 4, column 0).
  const row = [...Array(22).keys()].find((r) => (m.memory.ram[0x5800 + r * 32] & 7) === GREEN);
  const moved = row === undefined ? [] : cell(m, row, 0), left = cell(m, 20, 0);
  check('scroll: the two-ink cell moved up with both inks, and its old place is plain',
    row !== undefined && row < 20 && count(moved, RED) > 0 && count(moved, GREEN) > 0 && !left.includes(RED), `stock row ${row}: red ${count(moved, RED)}, green ${count(moved, GREEN)}; row 20 red ${count(left, RED)}`);
  check('scroll: the chip was told (a copy a line)', m.added.video.seen.copies >= 3, `${m.added.video.seen.copies} copies`);
}

// CLS: everything goes back to the paper, through the stock memory the bank cleared.
{
  const m = fitted();
  enter(m, '*mode 2');
  enter(m, OWNER);
  enter(m, '{PAPER} 5: {CLS}');
  run(m, 2);
  const pic = cell(m, 5, 5);
  check('CLS clears the two-ink cell to the paper', pic.every((v) => v === 5), pic.slice(0, 8).join());
}

// Typing and the editor in mode 2 go through the bank; nothing is left held.
{
  const m = fitted();
  enter(m, '*mode 2');
  const screen = enter(m, '10 {PRINT} "hello"');
  const v = m.added.video;
  check('the editor and listing in mode 2: letters told, the bank closed, nothing left held', /10>? PRINT "hello"/.test(screen.replace(/ +/g, ' ')) && v.seen.letters > 0 && !m.added.videoRom.shown,
    `${screen} letters ${v.seen.letters}`);
}

done();
