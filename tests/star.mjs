// Step 2 of docs/ROM_PLAN.md: the made-up command "INK * n" through the hook at $0008, with the stock ROM
// unchanged. Every line is typed with real key presses. Needs sjasmplus.      node tests/star.mjs
// The rest of the proof is the stock comparison with the same hardware fitted (tests/star-fit.mjs).
"use strict";
import { readFileSync } from 'node:fs';
import { PRESETS, machineFor } from '../core/config.js';
import { fitStarHook } from '../core/star-hook.js';
import { MEM } from '../core/mapper.js';
import { buildStar } from '../rom-ext/star-build.mjs';
import { MATRIX_KEY } from '../app/pc-keyboard.js';
import { keysFor, BREAK, ENTER } from './rom-compare/keymap.mjs';
import { homeRom, exRom, screenText, checker } from './lib.mjs';

const { check, done } = checker();
const built = buildStar(homeRom);
check('the saved bank is the one the source builds today', Buffer.from(readFileSync(new URL('../roms/star.bin', import.meta.url))).equals(Buffer.from(built.bank)));

const ATTR = 0x5800 + 100;                 // a colour byte that the short texts here do not reach
const WHITE = 56, XPTR = 0x5C5F, FRAMES = 0x5C78;
const run = (m, n) => { for (let i = 0; i < n; i++) m.runFrame(); };
function machine({ hooked = true } = {}) {
  const m = machineFor(PRESETS[0].slots, { home: homeRom, ex: exRom }, hooked ? { extensionRom: built.bank } : {});
  m.hook = hooked ? fitStarHook(m) : null;
  run(m, 200);
  chord(m, ENTER);                          // past the start-up screen
  run(m, 20);
  return m;
}
function chord(m, names) {
  for (const name of names) { const { row, bit } = MATRIX_KEY[name]; m.keyboard.matrix[row] &= ~(1 << bit); }
  run(m, 6);
  m.keyboard.matrix.fill(0x1F);
  run(m, 6);
}
function enter(m, line, frames = 80) {
  for (const keys of keysFor(line)) chord(m, keys);
  chord(m, ENTER);
  run(m, frames);
  return screenText(m).filter(Boolean).join(' | ');
}
const attr = (m) => m.memory.ram[ATTR];
const stockSlots = (m) => m.added.memory.slots.every((s) => s === 0xFF);
// The lines of a program, then RUN. Says what the screen shows.
function program(lines, frames = 200, m = machine()) {
  for (const line of lines) enter(m, line, 40);
  return { m, screen: enter(m, '{RUN}', frames) };
}

// ---- the control: without the hardware, stock refuses the line -------------------------------------------------
{
  const m = machine({ hooked: false }), screen = enter(m, '{INK} *40');
  check('without the hardware, stock refuses "INK *40" and nothing changes', /INK +\?\*40/.test(screen) && attr(m) === WHITE, screen);
}

// ---- accepted, stored, run ---------------------------------------------------------------------------------------
{
  const m = machine(), screen = enter(m, '{INK} *40');
  check('typed as a direct command, it runs', attr(m) === 40 && screen.includes('0 OK, 0:1') && stockSlots(m), screen);
}
{
  const m = machine();
  const listed = enter(m, '10 {INK} *40');
  check('a numbered line is accepted and listed, and has not run yet', /10>? *INK +\*40/.test(listed) && !listed.includes('?') && attr(m) === WHITE, listed);
  const screen = enter(m, '{RUN}');
  check('running the stored line does it', attr(m) === 40 && screen.includes('0 OK, 10:1') && stockSlots(m), screen);
}
for (const [label, lines, value, wanted] of [
  ['after ":", with a statement after it', ['10 {CLS}: {INK} *16: {PRINT} "ON"'], 16, /ON \| 0 OK, 10:3/],
  ['a variable and a sum', ['10 {LET} a=5: {INK} *a*8+1: {STOP}'], 41, /9 STOP statement, 10:3/],
  ['after THEN, when true', ['10 {IF} 1 {THEN} {INK} *24', '20 {STOP}'], 24, /STOP statement, 20:1/],
  ['after THEN, when false', ['10 {IF} 0 {THEN} {INK} *24', '20 {STOP}'], WHITE, /STOP statement, 20:1/],
  ['inside GO SUB, and back', ['10 {GO SUB} 30', '20 {PRINT} "BACK": {STOP}', '30 {INK} *8: {RETURN}'], 8, /BACK \| .*STOP statement, 20:2/],
  ['twice in one line', ['10 {INK} *1: {INK} *2', '20 {STOP}'], 2, /STOP statement, 20:1/],
  ['stock INK still stock', ['10 {INK} 2: {INK} *48: {STOP}'], 48, /STOP statement, 10:3/],
]) {
  const { m, screen } = program(lines);
  check(label, attr(m) === value && wanted.test(screen) && stockSlots(m), `${attr(m)} ${screen}`);
}
{
  const m = machine();
  for (const line of ['10 {FOR} i=0 {TO} 200: {INK} *i: {NEXT} i', '20 {STOP}']) enter(m, line, 40);
  const frames = () => m.memory.ram[FRAMES] | (m.memory.ram[FRAMES + 1] << 8);
  const before = frames(), hits = m.hook.fired, screen = enter(m, '{RUN}', 900);
  check('201 times in a loop, with the interrupt still counting', attr(m) === 200 && screen.includes('STOP statement, 20:1') && frames() - before > 200 && m.hook.fired - hits >= 201 && stockSlots(m),
    `${screen}; frames ${frames() - before}, hook ${m.hook.fired - hits}`);
}

// ---- lines typed into a program that already has lines -------------------------------------------------------
// A first version passed with an empty program and, with lines already there, went on to CHECK the first of them
// as if running it. So: the stored program must be byte for byte what stock makes of the same typing with stock's
// "INK" colour in place of "INK *" (one "*" and one space more), and checking a line must run nothing.
const PROG = 0x5C53, VARS = 0x5C4B;
function stored(m) {
  const word = (at) => m.memory.ram[at] | (m.memory.ram[at + 1] << 8);
  return Buffer.from(m.memory.ram.subarray(word(PROG), word(VARS)));
}
{
  const first = ['10 {ON ERR} {GO TO} 100', '30 {LET} a=5: {PRINT} a'];
  const ours = machine(), stock = machine({ hooked: false });
  for (const m of [ours, stock]) for (const line of first) enter(m, line, 40);
  const earlier = stored(ours);
  check('the control: the two machines start with the same program', earlier.equals(stored(stock)) && earlier.length > 20);
  enter(ours, '20 {INK} *8: {INK} *9', 80);
  enter(stock, '20 {INK} 8: {INK} 9', 80);
  const got = stored(ours), want = stored(stock);
  // Take each "*" out of ours, and shorten line 20 by as many: what is left must be stock's.
  const at = [];
  for (let i = 0; i < got.length - 1; i++) if (got[i] === 0xD9 && got.includes(0x2A, i)) { const star = got.indexOf(0x2A, i); if (!at.includes(star)) at.push(star); }
  const without = Buffer.from([...got].filter((_, i) => !at.includes(i)));
  const line20 = without.indexOf(Buffer.from([0, 20]));
  if (line20 >= 0) without[line20 + 2] -= at.length;
  check('a line with it, put between two others, is stored as stock would store it; the others are untouched', at.length === 2 && without.equals(want), `${got.toString('hex')} / ${want.toString('hex')}`);
  check('and nothing ran while it was checked', attr(ours) === WHITE);
}

// ---- errors, ON ERR, BREAK ------------------------------------------------------------------------------------
for (const [label, line, wanted] of [
  ['300 is out of range', '10 {INK} *300', /B Integer out of range, 10:1/],
  ['a negative number is out of range', '10 {LET} n=1: {INK} *-n', /B Integer out of range, 10:2/],
  ['an unknown variable gets the stock report', '10 {INK} *q', /2 Variable not found, 10:1/],
  ['an error inside the sum gets the stock report', '10 {INK} *1/0', /6 Number too big, 10:1/],
]) {
  const { m, screen } = program([line]);
  check(label, wanted.test(screen) && attr(m) === WHITE && stockSlots(m), screen);
}
{
  const { m, screen } = program(['10 {ON ERR} {GO TO} 100', '20 {INK} *300', '30 {STOP}', '100 {ON ERR} {RESET}: {PRINT} "CAUGHT": {INK} *40: {STOP}']);
  check('ON ERR catches its error, and the command works in the handler', screen.includes('CAUGHT') && screen.includes('STOP statement, 100:4') && attr(m) === 40 && stockSlots(m), screen);
}
{
  const m = machine();
  enter(m, '10 {INK} *8: {GO TO} 10', 40);
  enter(m, '{RUN}', 100);
  for (const name of BREAK) { const { row, bit } = MATRIX_KEY[name]; m.keyboard.matrix[row] &= ~(1 << bit); }
  run(m, 20);
  m.keyboard.matrix.fill(0x1F);
  run(m, 50);
  const screen = screenText(m).filter(Boolean).join(' | ');
  check('BREAK stops a loop of it', /BREAK[^|]*10:\d/.test(screen) && attr(m) === 8 && stockSlots(m), screen);
  check('and the next command works', enter(m, '{INK} *16').includes('0 OK') && attr(m) === 16);
}

// ---- everything else is still refused ------------------------------------------------------------------------
for (const [label, line] of [
  ['no number', '{INK} *'], ['a second "*"', '{INK} * *5'], ['a comma and another number', '{INK} *5,6'],
  ['a word instead of the end', '{INK} *5 {TO} 6'], ['INK inside PRINT', '{PRINT} {INK} *5'],
  ['another colour word', '{PAPER} *5'], ['another command', '{CLS} *'], ['"*" later in INK', '{INK} 1 *'],
]) {
  const m = machine(), screen = enter(m, `10 ${line}`);
  check(`still refused when typed: ${label}`, screen.includes('?') && attr(m) === WHITE && stockSlots(m), screen);
}
{
  const m = machine();
  m.added.memory.write(MEM.slot + 1, 0);                     // something else is in slot 1: the hook must stay away
  const screen = enter(m, '10 {INK} *40');
  check('with another bank in slot 1 the hardware does nothing', m.hook.fired === 0 && screen.includes('?'), `${m.hook.fired} ${screen}`);
}

// ---- an error that is not ours reaches stock's handler as stock would have it -------------------------------
function atHandler(m, line) {
  const seen = [], inner = m.bus.cpuBus.fetch;
  let entered = null;
  m.bus.cpuBus.fetch = (addr, ir) => {
    if (addr === 0x0008) entered = m.bus.ticks;
    if (addr === 0x0053 && entered !== null) {
      const s = m.cpu.state, word = (at) => m.bus.peek(at) | (m.bus.peek(at + 1) << 8);
      const { a, f, b, c, d, e, h, l, ix, iy, sp } = s;
      seen.push({ state: JSON.stringify({ a, f, b, c, d, e, h, l, ix, iy, sp, top: word(sp), xptr: word(XPTR), slots: m.added.memory?.slots[1] ?? 0xFF }),
        t: (m.bus.ticks - entered) / m.bus.clockDiv });
      entered = null;
    }
    return inner(addr, ir);
  };
  enter(m, line);
  return seen;
}
for (const line of ['{PRINT} {INK} *5', '{CLS} *', '{PRINT} q', '{PRINT} 1/0', '{STOP}', '10 {LET}', '{INK} *5,6']) {
  const stock = atHandler(machine({ hooked: false }), line), ours = atHandler(machine(), line);
  const same = stock.length > 0 && stock.length === ours.length && stock.every((x, i) => x.state === ours[i].state);
  const extra = same ? ours.map((x, i) => x.t - stock[i].t) : [];
  // "INK *5,6" is taken over and then refused by our bank, so only that one arrives with another history.
  if (line === '{INK} *5,6') { check('refused by our bank, it ends at the stock handler', ours.length === 1 && stock.length === 1, `${ours.length}`); continue; }
  check(`registers, stack top and XPTR at the handler are stock's: ${line}`, same, same ? `${extra.join(' ')} T-states later` : `${JSON.stringify(stock)} / ${JSON.stringify(ours)}`);
}
done();
