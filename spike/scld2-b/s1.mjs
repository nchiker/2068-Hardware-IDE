// SPIKE S1 (throwaway): the hooked second HOME runs. The owner's typed test, LIST, editing and scroll?, against a
// step-A machine (stock HOME, watch only) given the same keys.      node spike/scld2-b/s1.mjs
"use strict";
import { buildHome, buildBanks } from './build.mjs';
import { booted, enter, type, chord, run, text, ENTER } from './machine.mjs';
import { LINK } from './scld2b.js';
import { EDIT } from '../../tests/rom-compare/keymap.mjs';

let failed = 0, total = 0;
const check = (name, ok, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); };

const { home } = buildHome('hooks');
const { rom } = buildBanks(home, buildHome('hooks').sym);
const hooked = () => booted({ home2: home, commandRom: rom });
const stepA = () => booted({ home2: null, commandRom: rom });  // *mode sets bit 2, but there is no second HOME

// The stock screen drawn as colour numbers, no FLASH (the display does FLASH now).
function expected(m) {
  const r = m.memory.ram, out = new Uint8Array(256 * 192);
  for (let y = 0; y < 192; y++) for (let x = 0; x < 256; x++) {
    const byte = r[16384 + (y >> 6) * 2048 + (y & 7) * 256 + ((y >> 3) & 7) * 32 + (x >> 3)], a = r[22528 + (y >> 3) * 32 + (x >> 3)];
    out[y * 256 + x] = ((byte >> (7 - (x & 7))) & 1 ? a & 7 : (a >> 3) & 7) + (a & 64 ? 8 : 0);
  }
  return out;
}
const picture = (m) => m.added.video.ram.slice(0, 256 * 192);    // mode 2: a byte a pixel
function differentCells(a, b) {
  const cells = new Set();
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) cells.add(`${(i >> 8) >> 3},${(i & 255) >> 3}`);
  return [...cells];
}
const screenMemory = (m) => Buffer.from(m.memory.ram.subarray(0x4000, 0x5B00));
const SYSVARS = [0x5C00, 0x5CB6];
const IGNORED = new Set([0x5C78, 0x5C79, 0x5C7A, 0x5C00, 0x5C01, 0x5C02, 0x5C03, 0x5C04, 0x5C05, 0x5C06, 0x5C07, 0x5C08]); // FRAMES, KSTATE, LAST_K
function sysvarDiffs(a, b) {
  const out = [];
  for (let i = SYSVARS[0]; i < SYSVARS[1]; i++) if (!IGNORED.has(i) && a.memory.ram[i] !== b.memory.ram[i]) out.push(`$${i.toString(16)}`);
  return out;
}
const idle = (m) => !(m.added.video.link & LINK.hold) && m.added.video.regset === 0 && m.added.memory.slots[1] === 0xFF;

const A = hooked(), B = stepA();
const both = (line, frames = 80) => [enter(A, line, frames), enter(B, line, frames)];

both('*mode 2');
check('*mode 2 maps the second HOME (bit 2) and watch; stock-A machine has no second HOME', A.added.video.link === 5 && A.added.second.switches === 1);
const OWNER = '{PRINT} {AT} 5,5; {INK} 2;"O"; {AT} 5,5; {OVER} 1; {INK} 4;"/"';
both(OWNER);
{
  const pic = picture(A), want = expected(A), cells = differentCells(pic, want);
  check('stock memory after the owner\'s line: hooked = step A, byte for byte', screenMemory(A).equals(screenMemory(B)));
  check('sysvars equal apart from FRAMES and key state', sysvarDiffs(A, B).length === 0, sysvarDiffs(A, B).join(' '));
  // In cell 5,5: the O alone stays red (2), the "/" alone is green (4), where both: paper (7).
  const glyph = (m, ch) => { const base = 0x3D00 + (ch.charCodeAt(0) - 32) * 8; return Array.from({ length: 8 }, (_, i) => m.bus.peek(base + i)); };
  const O = glyph(A, 'O'), S = glyph(A, '/');
  let ok = true, seen = { 2: 0, 4: 0, 7: 0 };
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const o = O[y] & (0x80 >> x), s = S[y] & (0x80 >> x), want2 = o && !s ? 2 : s && !o ? 4 : 7;
    const got = pic[(40 + y) * 256 + 40 + x];
    if (got !== want2) ok = false;
    seen[got] = (seen[got] ?? 0) + 1;
  }
  check('mode 2, hooked: in that cell the O stays red and the / is green (both: paper)', ok, JSON.stringify(seen));
  check('the only cell unlike the stock picture is 5,5', cells.length === 1 && cells[0] === '5,5', cells.join(' '));
  const pb = picture(B), cellsB = differentCells(pb, expected(B));
  let greenO = 0;
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if (pb[(40 + y) * 256 + 40 + x] === 4) greenO++;
  check('control: step A (stock HOME) shows the clash, all ink green', cellsB.length === 0 && greenO > 0);
  check('after the line: hold clear, the ROM register set off, slot 1 stock', idle(A));
  check('the chip was told letters (command 10)', (A.added.video.seen.commands[10] ?? 0) > 10, JSON.stringify(A.added.video.seen.commands));
}
// The program's chosen register and register set survive PRINT.
{
  enter(A, '{OUT} 39,66: {PRINT} "AB";: {PRINT} {IN} 39', 60);
  check('OUT 39,66 then PRINT: IN 39 still gives 66', / 66\b|^66| \| 66|AB66/.test(text(A)), text(A).slice(-60));
  enter(A, '{OUT} 39,80: {OUT} 47,5: {PRINT} "X";: {OUT} 39,80: {PRINT} {IN} 47', 60);
  check("the program's parameter index ($50, its register set) survives PRINT", /X5\b/.test(text(A)), text(A).slice(-40));
}
both('{CLS}');
// A program, LIST, edit a line, scroll? with a key.
const PROGRAM = ['10 {FOR} i=1 {TO} 30: {PRINT} {INK} i-8*{INT} (i/8);"LINE ";i: {NEXT} i', '20 {PRINT} {AT} 3,3; {INK} 2;"O"; {AT} 3,3; {OVER} 1; {INK} 4;"/"', '30 {STOP}'];
for (const line of PROGRAM) both(line, 30);
both('{LIST}');
check('LIST: same stock memory', screenMemory(A).equals(screenMemory(B)));
check('LIST: picture = stock picture', differentCells(picture(A), expected(A)).length === 0, differentCells(picture(A), expected(A)).join(' '));
// Edit line 20: EDIT is CAPS SHIFT + 1 on the 2068 keymap here; bring the current line down, then ENTER.
for (const m of [A, B]) { chord(m, EDIT); run(m, 30); }
check('EDIT brings a line down: same stock memory', screenMemory(A).equals(screenMemory(B)), text(A).slice(-80));
check('EDIT: picture = stock picture (cursor flashing by the display)', differentCells(picture(A), expected(A)).length === 0);
const cursorFlash = [...A.added.video.recFlags].filter((f) => f & 8).length;
check('the cursor cell has FLASH in its record', cursorFlash >= 1, `${cursorFlash} cells`);
for (const m of [A, B]) { chord(m, ENTER); run(m, 40); }
both('{RUN}', 200);
check('RUN reaches scroll?', /scroll\?/.test(text(A)) && /scroll\?/.test(text(B)), text(A).slice(-60));
check('at scroll?: same stock memory', screenMemory(A).equals(screenMemory(B)));
const atScroll = differentCells(picture(A), expected(A));
check('at scroll?: picture = stock picture', atScroll.length === 0, atScroll.join(' '));
for (const m of [A, B]) { type(m, 'y'); run(m, 200); }
check('after y: program ends, same stock memory', screenMemory(A).equals(screenMemory(B)) && /STOP statement/.test(text(A)), text(A).slice(-60));
const after = differentCells(picture(A), expected(A));
check('after scrolling: only the OVER cell 3,3 is unlike stock', after.length === 1 && after[0] === '3,3', after.join(' '));
check('scrolls were told (command 5)', (A.added.video.seen.commands[5] ?? 0) > 5, JSON.stringify(A.added.video.seen.commands));
check('idle after scrolling', idle(A));
// scroll? answered "n": BREAK raised at $083B, after the prompt; hold must be clear.
both('{RUN}', 200);
for (const m of [A, B]) { type(m, 'n'); run(m, 80); }
check('scroll? answered n: D BREAK in both, same memory, hold clear', /BREAK/.test(text(A)) && screenMemory(A).equals(screenMemory(B)) && idle(A), text(A).slice(-50));
both('*mode 0');
both(OWNER);
check('*mode 0: stock HOME again, the same line is all green (stock), memory equal', A.added.video.link === 0 && screenMemory(A).equals(screenMemory(B)));
console.log(`\nchip: ${JSON.stringify(A.added.video.seen.commands)} commands, ${A.added.video.seen.held} held writes, waits ${A.added.video.seen.waits} (${A.added.video.seen.waitTicks} ticks)`);
console.log(`${total} checks, ${failed} failed`);
process.exit(failed ? 1 : 0);
