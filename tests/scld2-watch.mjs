// SCLD 2 step A: in modes 1 and 2 the chip follows the stock screen, with the stock ROM unchanged. Lines are typed
// with real key presses. Needs sjasmplus.      node tests/scld2-watch.mjs
"use strict";
import { buildCommands } from '../rom-ext/commands-build.mjs';
import { VID, MODES } from '../core/scld2.js';
import { SELECT_PORT, DATA_PORT } from '../core/hwregs.js';
import { run, text, machine, enter } from './commands-lib.mjs';
import { homeRom, checker } from './lib.mjs';

const { check, done } = checker();
const built = buildCommands(homeRom);
const fitted = () => machine(built.rom, { memory: 'plus-128k', video: 'scld2' });
const registers = (m) => m.bus.devices.find((d) => d.name === 'hardware registers');
const set = (m, r, v) => { registers(m).portWrite(SELECT_PORT, r, m.bus.ticks); registers(m).portWrite(DATA_PORT, v, m.bus.ticks); };
const get = (m, r) => { registers(m).portWrite(SELECT_PORT, r, m.bus.ticks); return registers(m).portRead(DATA_PORT, m.bus.ticks); };

// This test's own drawing of the stock screen, as 256 x 192 colour numbers: not the chip's code. FLASH is left
// out: the chip's display does it (step B); the shown frame is compared, FLASH included, further down.
function expected(m) {
  const ram = m.memory.ram, out = new Uint8Array(256 * 192);
  for (let y = 0; y < 192; y++) {
    for (let x = 0; x < 256; x++) {
      const third = y >> 6, line = y & 7, row = (y >> 3) & 7;
      const byte = ram[16384 + third * 2048 + line * 256 + row * 32 + (x >> 3)], a = ram[22528 + (y >> 3) * 32 + (x >> 3)];
      let on = (byte >> (7 - (x & 7))) & 1;
      out[y * 256 + x] = (on ? a & 7 : (a >> 3) & 7) + (a & 64 ? 8 : 0);
    }
  }
  return out;
}
// The chip's picture in the same form (view at the top left, normal size).
function picture(m) {
  const { ram, mode } = m.added.video, out = new Uint8Array(256 * 192);
  for (let y = 0; y < 192; y++) {
    for (let x = 0; x < 256; x++) out[y * 256 + x] = mode === 2 ? ram[y * 256 + x] : (ram[y * 128 + (x >> 1)] >> (x & 1 ? 0 : 4)) & 15;
  }
  return out;
}
const wrong = (a, b) => a.reduce((n, v, i) => n + (v !== b[i] ? 1 : 0), 0);
const frame = (m) => Uint32Array.from(m.video.frame().rgba);

// A program drawing with most of what draws: colours, FLASH, BRIGHT, INVERSE, OVER, PLOT, DRAW, CIRCLE, POKE,
// and enough lines to scroll. Then it reads back.
const PROGRAM = [
  '10 {CLS}: {FOR} i=0 {TO} 7: {PRINT} {PAPER} i; {INK} 7-i;"ab";: {NEXT} i',
  '20 {PRINT} : {PRINT} {FLASH} 1;"FLASH"; {FLASH} 0; {BRIGHT} 1; {PAPER} 5;"BRIGHT"; {INVERSE} 1;"INV"',
  '30 {CIRCLE} 128,80,40: {PLOT} 10,10: {DRAW} 200,100: {PLOT} {OVER} 1;10,10: {DRAW} {OVER} 1;100,50',
  '40 {POKE} 18441,170: {POKE} 22800,15: {PAUSE} 40',
  '50 {FOR} i=1 {TO} 24: {POKE} 23692,255: {PRINT} {INK} 2;"LINE ";i: {NEXT} i',
  '60 {PRINT} {AT} 0,0;"Q";: {PLOT} 100,100: {PRINT} {AT} 2,0; {PEEK} 18432;" "; {SCREEN$} (0,0);" "; {ATTR} (0,0);" "; {POINT} (100,100);" "; {POINT} (101,101)',
  '70 {PRINT} {AT} 4,0; {FLASH} 1;"STILL FLASHING": {PRINT} {AT} 6,0; {INK} 1; {PAPER} 6;"END": {STOP}',
];
const READ_BACK = /(?:^|\| )(\d+ Q \d+ \d \d)(?= )/;

const answers = {};
for (const mode of [0, 1, 2]) {
  const m = fitted();
  for (const line of PROGRAM) enter(m, line, 40);
  if (mode) enter(m, `5 *mode ${mode}`, 40);
  else enter(m, '5 {REM}', 40);
  // Run it, looking after every frame.
  let frames = 0, bad = 0, flashSeen = 0, phase = m.video.flashing, inMode = 0;
  const looked = () => {
    frames++;
    if (m.video.flashing !== phase) { phase = m.video.flashing; flashSeen++; }
    // Frames that end while the screen bank is half way through a letter or a colour byte are skipped: the chip is
    // told when the bank has finished (the picture may lag about a frame, as agreed).
    if (mode && m.added.video.mode === mode && !m.added.videoRom?.shown) {
      inMode++; const pic = picture(m), exp = expected(m), n = wrong(pic, exp);
      if (n) { bad++; if (process.env.DEBUG_WATCH && bad <= 3) { const cells = new Set(); pic.forEach((v, i) => { if (v !== exp[i]) cells.add(`${(i >> 8) >> 3},${(i & 255) >> 3}`); }); console.log('frame', frames, 'cells', [...cells].slice(0, 12).join(' '), '|', text(m).slice(-60)); } }
    }
  };
  enter(m, '{RUN}', 0);
  for (let i = 0; i < 1500 && !text(m).includes('STOP statement, 70:'); i++) { m.runFrame(); looked(); }
  for (let i = 0; i < 70; i++) { m.runFrame(); looked(); }
  const screen = text(m);
  answers[mode] = READ_BACK.exec(screen)?.[1];
  check(`mode ${mode}: the program runs to its end and reads the screen`, screen.includes('STOP statement, 70:') && /^\d+ Q \d+ 1 0$/.test(answers[mode] ?? ''), `${answers[mode]} ${screen}`);
  if (!mode) continue;
  check(`mode ${mode}: after every frame the picture is the stock screen`, bad === 0 && inMode > 100 && flashSeen >= 2, `${bad} of ${inMode} frames wrong, ${flashSeen} flash changes`);
  // The whole shown frame, border and all, against the stock picture of the same memory in the same FLASH phase.
  run(m, 2);
  const shown = frame(m);
  m.added.video.setMode(0);
  run(m, 32);
  const stock = frame(m), differ = wrong(shown, stock);
  check(`mode ${mode}: what is shown matches the stock picture pixel for pixel`, differ === 0 && new Set(stock).size > 3, `${differ} pixels differ, ${new Set(stock).size} colours`);
  run(m, 16);
  check(`mode ${mode}: the control: in the other FLASH phase they differ`, wrong(shown, frame(m)) > 0);
}
check('read back (PEEK, SCREEN$, ATTR, POINT) gives the same answers in modes 0, 1 and 2', answers[0] !== undefined && answers[1] === answers[0] && answers[2] === answers[0], JSON.stringify(answers));

// ---- typing in mode 2 ------------------------------------------------------------------------------------------
{
  const m = fitted();
  enter(m, '*mode 2', 80);
  check('*mode 2 typed directly: the new screen, cleared, with the report in it', m.added.video.mode === 2 && text(m).includes('0 OK, 0:1') && wrong(picture(m), expected(m)) === 0, text(m));
  const before = picture(m);
  const screen = enter(m, '{PRINT} "SEEN"', 80);
  check('what is typed next runs, and its output shows in the new screen', screen.includes('SEEN') && wrong(picture(m), expected(m)) === 0 && wrong(before, picture(m)) > 0, screen);
  enter(m, '10 {PRINT} 1/0', 40);
  const error = enter(m, '{RUN}', 80);
  check('an error leaves mode 2 on, with its report shown', error.includes('6 Number too big') && m.added.video.mode === 2 && wrong(picture(m), expected(m)) === 0, error);
  enter(m, '*mode 0', 80);
  check('*mode 0: stock picture, watch off, screen cleared, program kept', m.added.video.mode === 0 && m.added.video.link === 0 && !text(m).includes('SEEN') && enter(m, '{RUN}', 80).includes('6 Number too big'), text(m));
}
{
  const m = fitted();
  enter(m, '*mode 2', 60);
  enter(m, '{NEW}', 200);
  check('NEW: stock picture and watch off', m.added.video.mode === 0 && m.added.video.link === 0 && m.video.follower === null);
}
{
  const m = fitted();
  enter(m, '10 *mode 3', 40);
  enter(m, '{RUN}', 80);
  check('*mode 3 is taken from BASIC since step D2 (the mode is 3)', m.added.video.mode === 3);
  const n = fitted();
  check('*mode 7 is still "B Integer out of range"', /B Integer out of range/.test(enter(n, '*mode 7', 80)) && n.added.video.mode === 0, text(n));
}

// ---- the registers ----------------------------------------------------------------------------------------------
{
  const m = fitted();
  const vram = m.added.video.ram;
  check('version 2; watch and the stock view are 0 at reset', get(m, VID.version) === 2 && [VID.link, VID.viewLeft, VID.viewTop, VID.viewScale].every((r) => get(m, r) === 0));
  set(m, VID.mode, 2);
  enter(m, '{PRINT} "NOT COPIED"', 60);
  check('a mode written to the register does not watch: version 1 software sees no change', !vram.some(Boolean));
  set(m, VID.link, 255);
  const allBits = get(m, VID.link);
  set(m, VID.link, 1);
  check('turning watch on draws the whole view at once; bits not built read 0 (built: 0 watch, 2 video ROM, 3 hold)', allBits === 13 && wrong(picture(m), expected(m)) === 0 && vram.some(Boolean), `$45 read ${allBits}`);
  const at = (x, y) => vram[y * 256 + x], same = expected(m);
  vram.fill(99);
  set(m, VID.viewLeft, 2);
  vram.fill(99);                                           // each change redraws: look at the last one alone
  set(m, VID.viewTop, 3);
  let bad = 0;
  for (let y = 0; y < 192; y++) for (let x = 0; x < 256; x++) if (at(x, y) !== (x >= 16 && y >= 24 ? same[(y - 24) * 256 + x - 16] : 99)) bad++;
  check('the view moves by whole cells, is cut at the edges, and leaves the rest alone', bad === 0, `${bad} wrong`);
  set(m, VID.viewLeft, 0); set(m, VID.viewTop, 0); set(m, VID.viewScale, 3);
  bad = 0;
  for (let y = 0; y < 192; y++) for (let x = 0; x < 256; x++) if (at(x, y) !== same[(y >> 1) * 256 + (x >> 1)]) bad++;
  check('doubled: each stock pixel is 2 x 2, cut at the edges', bad === 0, `${bad} wrong`);
  vram.fill(99);
  m.bus.cpuBus.write(16384, 0xFF);
  m.video.follower.frame();                                // a write marks its cell; marked cells are drawn each frame
  check('and a stock write redraws its cell, doubled too', at(0, 0) === at(15, 1) && at(0, 0) !== 99 && at(15, 15) !== 99 && at(16, 0) === 99 && at(0, 16) === 99);
  set(m, VID.viewScale, 0);
  set(m, VID.mode, 1);
  check('a mode write puts the view back at the top left', get(m, VID.viewScale) === 0 && wrong(picture(m), expected(m)) === 0);
  check("the lab's log says what the chip was told", ['mode 2', 'watch on', 'mode 1'].every((w) => m.added.video.log.includes(w)) && m.added.video.seen.redraws > 0, m.added.video.log.join('; '));
  check('the chip has modes 1 to 6 (step D1); BASIC reaches 1 and 2 until step D2', MODES.length === 7);
}
done();
