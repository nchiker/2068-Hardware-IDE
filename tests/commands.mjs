// The "*" commands: the command hardware, the gate, the dispatcher and the banks (docs/COMMANDS.md), with the stock
// ROM unchanged. Every line is typed with real key presses; "*fill n" is the command most of this file uses. The
// screen, memory and picture commands are tested in tests/commands-more.mjs. Needs sjasmplus.
//   node tests/commands.mjs
// The rest of the proof is the stock comparison with the same hardware fitted (tests/commands-fit.mjs).
"use strict";
import { readFileSync } from 'node:fs';
import { PRESETS, machineFor } from '../core/config.js';
import { NOT_A_WORD, DOOR } from '../core/command-hw.js';
import { MEM } from '../core/mapper.js';
import { buildCommands } from '../rom-ext/commands-build.mjs';
import { MATRIX_KEY } from '../app/pc-keyboard.js';
import { keysFor, BREAK, ENTER } from './rom-compare/keymap.mjs';
import { homeRom, exRom, screenText, checker } from './lib.mjs';

const { check, done } = checker();
const built = buildCommands(homeRom);
check('the saved banks are the ones the source builds today', Buffer.from(readFileSync(new URL('../roms/commands.bin', import.meta.url))).equals(Buffer.from(built.rom)));

const ATTR = 0x5800 + 100;                 // a colour byte that the short texts here do not reach
const WHITE = 56, XPTR = 0x5C5F, FRAMES = 0x5C78;
const run = (m, n) => { for (let i = 0; i < n; i++) m.runFrame(); };
function machine({ hooked = true } = {}) {
  const m = machineFor(PRESETS[0].slots, { home: homeRom, ex: exRom }, hooked ? { commandRom: built.rom } : {});
  const seen = m.added.commands?.seen;
  // fired: every time command code came in. statements: how many of those were a statement (door 1).
  m.hook = seen ? { get fired() { return seen.entries[1] + seen.entries[2] + seen.entries[DOOR.function]; }, get statements() { return seen.entries[1]; } } : null;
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
const stockSlots = (m) => m.added.memory.slots.every((s) => s === 0xFF) && m.added.memory.command === null;
// The lines of a program, then RUN. Says what the screen shows.
function program(lines, frames = 200, m = machine()) {
  for (const line of lines) enter(m, line, 40);
  return { m, screen: enter(m, '{RUN}', frames) };
}

// ---- the control: without the hardware, stock refuses the line -------------------------------------------------
{
  const m = machine({ hooked: false }), screen = enter(m, '*fill 40');
  check('without the hardware, stock refuses "*fill 40" and nothing changes', screen.includes('?') && screen.includes('*') && screen.includes('fill 40') && attr(m) === WHITE, screen);
}

// ---- accepted, stored, run ---------------------------------------------------------------------------------------
{
  const m = machine(), screen = enter(m, '*fill 40');
  check('typed as a direct command, it runs', attr(m) === 40 && screen.includes('0 OK, 0:1') && stockSlots(m), screen);
}
{
  const m = machine();
  const listed = enter(m, '10 *fill 40');
  check('a numbered line is accepted and listed, and has not run yet', /10>? *\*FILL 40/.test(listed) && !listed.includes('?') && attr(m) === WHITE, listed);
  const screen = enter(m, '{RUN}');
  check('running the stored line does it', attr(m) === 40 && screen.includes('0 OK, 10:1') && stockSlots(m), screen);
}
for (const [label, lines, value, wanted] of [
  ['after ":", with a statement after it', ['10 {CLS}: *fill 16: {PRINT} "ON"'], 16, /ON \| 0 OK, 10:3/],
  ['a variable and a sum', ['10 {LET} a=5: *fill a*8+1: {STOP}'], 41, /9 STOP statement, 10:3/],
  ['after THEN, when true', ['10 {IF} 1 {THEN} *fill 24', '20 {STOP}'], 24, /STOP statement, 20:1/],
  ['after THEN, when false', ['10 {IF} 0 {THEN} *fill 24', '20 {STOP}'], WHITE, /STOP statement, 20:1/],
  ['inside GO SUB, and back', ['10 {GO SUB} 30', '20 {PRINT} "BACK": {STOP}', '30 *fill 8: {RETURN}'], 8, /BACK \| .*STOP statement, 20:2/],
  ['twice in one line', ['10 *fill 1: *fill 2', '20 {STOP}'], 2, /STOP statement, 20:1/],
  ['stock INK still stock', ['10 {INK} 2: *fill 48: {STOP}'], 48, /STOP statement, 10:3/],
  ['in capitals', ['10 *FILL 33: {STOP}'], 33, /STOP statement, 10:2/],
  ['in mixed letters', ['10 *Fill 34: {STOP}'], 34, /STOP statement, 10:2/],
  ['a space after the "*", none after the name', ['10 * fill35: {STOP}'], 35, /STOP statement, 10:2/],
  ['a variable straight after a space; the name is also the variable', ['10 {LET} fill=36: *fill fill: {STOP}'], 36, /STOP statement, 10:3/],
  ['a bracket straight after the name', ['10 *fill(30+7): {STOP}'], 37, /STOP statement, 10:2/],
  ['a number written with a point', ['10 *fill 38.4: {STOP}'], 38, /STOP statement, 10:2/],
  ['a function in the number', ['10 *fill {VAL} "6*7": {STOP}'], 42, /STOP statement, 10:2/],
]) {
  const { m, screen } = program(lines);
  check(label, attr(m) === value && wanted.test(screen) && stockSlots(m), `${attr(m)} ${screen}`);
}
{
  const m = machine();
  for (const line of ['10 {FOR} i=0 {TO} 200: *fill i: {NEXT} i', '20 {STOP}']) enter(m, line, 40);
  const frames = () => m.memory.ram[FRAMES] | (m.memory.ram[FRAMES + 1] << 8);
  const before = frames(), hits = m.hook.fired, screen = enter(m, '{RUN}', 900);
  check('201 times in a loop, with the interrupt still counting', attr(m) === 200 && screen.includes('STOP statement, 20:1') && frames() - before > 200 && m.hook.statements >= 201 && stockSlots(m),
    `${screen}; frames ${frames() - before}, hook ${m.hook.fired - hits}`);
}

// ---- lines typed into a program that already has lines -------------------------------------------------------
// A first version passed with an empty program and, with lines already there, went on to CHECK the first of them
// as if running it. So: the stored program must be byte for byte what stock makes of the same typing with stock's
// "PAUSE" and a space where ours has "*fill" and a space, and checking a line must run nothing.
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
  enter(ours, '20 *fill 8: *fill 9', 80);
  enter(stock, '20 {PAUSE} 8: {PAUSE} 9', 80);
  const got = stored(ours), want = stored(stock);
  // Put "*fill" where stock has the PAUSE token in line 20, and lengthen the line to match: that must be ours.
  const line20 = want.indexOf(Buffer.from([0, 20])), PAUSE = 0xF2;
  const bytes = [];
  let swapped = 0;
  for (const [i, v] of want.entries()) {
    if (i > line20 && v === PAUSE) { bytes.push(...Buffer.from('*FILL')); swapped++; } else bytes.push(v);
  }
  if (line20 >= 0) bytes[line20 + 2] += swapped * 4;
  check('a line with it, put between two others, is stored as stock would store it; the others are untouched', swapped === 2 && got.equals(Buffer.from(bytes)), `${got.toString('hex')} / ${want.toString('hex')}`);
  check('and nothing ran while it was checked', attr(ours) === WHITE);
}

// ---- names are stored in capitals ------------------------------------------------------------------------------
{
  const m = machine();
  const listed = enter(m, '10 *Fill 40: {PRINT} "*fill stays": *fill 41');
  check('a name typed in small or mixed letters is stored and listed in capitals; text in quotes is not touched',
    stored(m).includes('*FILL 40') && stored(m).includes('"*fill stays"') && stored(m).includes('*FILL 41') && /\*FILL 40/.test(listed), listed);
  const lower = Buffer.from(stored(m));
  lower.set(Buffer.from('*fill'), lower.indexOf(Buffer.from('*FILL')));       // as a tape made elsewhere might hold it
  m.memory.ram.set(lower, m.memory.ram[PROG] | (m.memory.ram[PROG + 1] << 8));
  const screen = enter(m, '{RUN}', 150);
  check('a stored small-letter name runs, and running does not change the program', attr(m) === 41 && screen.includes('0 OK') && stored(m).equals(lower), screen);
}

// ---- errors, ON ERR, BREAK ------------------------------------------------------------------------------------
for (const [label, line, wanted] of [
  ['300 is out of range', '10 *fill 300', /B Integer out of range, 10:1/],
  ['a negative number is out of range', '10 {LET} n=1: *fill -n', /B Integer out of range, 10:2/],
  ['an unknown variable gets the stock report', '10 *fill q', /2 Variable not found, 10:1/],
  ['an error inside the sum gets the stock report', '10 *fill 1/0', /6 Number too big, 10:1/],
]) {
  const { m, screen } = program([line]);
  check(label, wanted.test(screen) && attr(m) === WHITE && stockSlots(m), screen);
}
{
  const { m, screen } = program(['10 {ON ERR} {GO TO} 100', '20 *fill 300', '30 {STOP}', '100 {ON ERR} {RESET}: {PRINT} "CAUGHT": *fill 40: {STOP}']);
  check('ON ERR catches its error, and the command works in the handler', screen.includes('CAUGHT') && screen.includes('STOP statement, 100:4') && attr(m) === 40 && stockSlots(m), screen);
}
{
  const m = machine();
  enter(m, '10 *fill 8: {GO TO} 10', 40);
  enter(m, '{RUN}', 100);
  for (const name of BREAK) { const { row, bit } = MATRIX_KEY[name]; m.keyboard.matrix[row] &= ~(1 << bit); }
  run(m, 20);
  m.keyboard.matrix.fill(0x1F);
  run(m, 50);
  const screen = screenText(m).filter(Boolean).join(' | ');
  check('BREAK stops a loop of it', /BREAK[^|]*10:\d/.test(screen) && attr(m) === 8 && stockSlots(m), screen);
  check('and the next command works', enter(m, '*fill 16').includes('0 OK') && attr(m) === 16);
}

// ---- everything else is still refused ------------------------------------------------------------------------
for (const [label, line] of [
  ['no number', '*fill'], ['a second "*" before the number', '*fill *5'], ['a comma and another number', '*fill 5,6'],
  ['a word instead of the end', '*fill 5 {TO} 6'], ['a string', '*fill "a"'], ['a string variable', '*fill a$'],
  ['a shorter name', '*fil 5'], ['a longer name', '*filla 5'], ['a space inside the name', '*fi ll 5'],
  ['another name', '*zzq'], ['"*" alone', '*'], ['two stars', '**fill 5'], ['another mark', '@fill 5'],
  ['inside PRINT', '{PRINT} *fill 5'], ['inside LET', '{LET} a=*fill 5'], ['after CLS', '{CLS} *fill 5'],
  ['after INK', '{INK} *5'], ['a name after a number', '{LET} a=1: 5 *fill 5'],
]) {
  const m = machine(), screen = enter(m, `10 ${line}`);
  check(`still refused when typed: ${label}`, screen.includes('?') && attr(m) === WHITE && stockSlots(m) && stored(m).length === 0, screen);
}
{
  const m = machine();
  m.added.memory.write(MEM.slot + 1, 0);                     // something else is in slot 1: the hook must stay away
  const screen = enter(m, '10 *fill 40');
  check('with another bank in slot 1 the hardware does nothing', m.hook.fired === 0 && screen.includes('?'), `${m.hook.fired} ${screen}`);
}

// ---- other errors ----------------------------------------------------------------------------------------------
// An error that is not at the start of a statement must not bring the hardware in at all: same state at stock's
// handler, at the same time. A statement that does start without a keyword, or a sum with an "@" that is no function,
// but is not ours, goes through the bank and must arrive with the same state, later (timed from the first $0008).
function atHandler(m, line) {
  const seen = [], inner = m.bus.cpuBus.fetch;
  let entered = null;
  m.bus.cpuBus.fetch = (addr, ir) => {
    if (addr === 0x0008 && entered === null) entered = m.bus.ticks;      // a bank may send an error back to $0008
    if (addr === 0x0053 && entered !== null) {
      const s = m.cpu.state, word = (at) => m.bus.peek(at) | (m.bus.peek(at + 1) << 8);
      const { a, f, b, c, d, e, h, l, ix, iy, sp } = s;
      seen.push({ state: JSON.stringify({ a, f, b, c, d, e, h, l, ix, iy, sp, top: word(sp), xptr: word(XPTR), slots: m.added.memory?.command ?? 0xFF }),
        t: (m.bus.ticks - entered) / m.bus.clockDiv });
      entered = null;
    }
    return inner(addr, ir);
  };
  enter(m, line);
  return seen;
}
function compareAtHandler(line) {
  const plain = machine({ hooked: false }), fitted = machine();
  const stock = atHandler(plain, line), ours = atHandler(fitted, line);
  const same = stock.length > 0 && stock.length === ours.length && stock.every((x, i) => x.state === ours[i].state);
  return { same, extra: same ? ours.map((x, i) => x.t - stock[i].t) : [], fired: fitted.hook.fired, detail: `${JSON.stringify(stock)} / ${JSON.stringify(ours)}` };
}
for (const line of ['{PRINT} *fill 5', '{LET} a=*5', '{CLS} *', '{INK} *5', '{PRINT} q', '{PRINT} 1/0', '{STOP}', '10 {LET}', '{BEEP} 1', '{OPEN #}*', '{SAVE} *1', '{GO TO} 9999999']) {
  const r = compareAtHandler(line);
  check(`hardware stays out, and the handler sees stock's state at stock's time: ${line}`, r.same && r.fired === 0 && r.extra.every((t) => t === 0), r.same ? `fired ${r.fired}, ${r.extra.join(' ')}` : r.detail);
}
// Stock's DEF FN and ON ERR say "Nonsense" themselves, with the stack looking just as it does for "*dir" ("end of
// statement" on top). Looking at the stack cannot tell them apart; the jump at $1A73 does.
for (const line of ['{DEF FN} *', '{DEF FN} a*', '{ON ERR} *']) {
  const m = machine({ hooked: false }), inner = m.bus.cpuBus.fetch, tops = [];
  m.bus.cpuBus.fetch = (addr, ir) => {
    if (addr === 0x1BED) tops.push(m.bus.peek(m.cpu.state.sp) | (m.bus.peek(m.cpu.state.sp + 1) << 8));
    return inner(addr, ir);
  };
  enter(m, line);
  const r = compareAtHandler(line);
  check(`the same stack as a "*" command, and the hardware still stays out: ${line}`, tops.length === 1 && tops[0] === 0x1AB9 && r.same && r.fired === 0 && r.extra.every((t) => t === 0), `top ${tops.map((t) => t.toString(16))}, fired ${r.fired}`);
}
for (const line of ['*zzq', '*', '@fill 1', '*filla 1', '5 {CLS}: *zzq 3', '{IF} 1 {THEN} *fi', '= 1', '{PRINT} @', '{PRINT} @nope']) {
  const r = compareAtHandler(line);
  check(`not ours, passed on with stock's state: ${line}`, r.same && r.fired > 0, r.same ? `${r.extra.join(' ')} T-states later` : r.detail);
}
// An unknown name met while RUNNING cannot be typed (the line is refused), so it is made from a typed "*fill 1" by
// changing one letter in memory. The same bytes run on a machine without the hardware must say the same.
for (const [label, first, wanted] of [
  ['an unknown name met while running gets the report stock gives', '10 {PRINT} "A"', /C Nonsense in BASIC, 20:1/],
  ['and ON ERR catches it', '10 {ON ERR} {GO TO} 100', /CAUGHT \| .*STOP statement, 100:3/],
]) {
  const screens = [];
  let typed = null;
  for (const hooked of [true, false]) {
    const m = machine({ hooked });
    for (const line of [first, '100 {ON ERR} {RESET}: {PRINT} "CAUGHT": {STOP}']) enter(m, line, 40);
    if (hooked) {
      enter(m, '20 *fill 1', 40);
      typed = stored(m);
      typed[typed.indexOf(Buffer.from('*FILL')) + 4] = 'm'.charCodeAt(0);
    } else enter(m, '20 {PAUSE}     1', 40);                      // room of the same size, then our bytes over it
    const at = m.memory.ram[PROG] | (m.memory.ram[PROG + 1] << 8);
    if (!hooked && stored(m).length !== typed.length) { screens.push(`other length ${stored(m).toString('hex')} ${typed.toString('hex')}`); continue; }
    m.memory.ram.set(typed, at);
    screens.push(enter(m, '{RUN}', 200));
  }
  check(label, wanted.test(screens[0]) && screens[0] === screens[1], screens.join(' // '));
}

// ---- interrupts, wherever they fall --------------------------------------------------------------------------
// Force an interrupt at each instruction from stock's jump at $1A73 to the end of the command: the jump itself, the
// RST 8 at $1BED (the hardware's note must survive this one), $0008 and every instruction in the bank.
{
  const m = machine();
  enter(m, '10 *fill 40+1: *fill 42: {STOP}', 40);
  for (const keys of keysFor('{RUN}')) chord(m, keys);
  for (const name of ENTER) { const { row, bit } = MATRIX_KEY[name]; m.keyboard.matrix[row] &= ~(1 << bit); }
  const s = m.cpu.state, places = new Set(), inBank = () => s.pc >= 0x2000 && s.pc < 0x4000 && m.added.memory.command !== null;
  let watching = false;
  for (let step = 0; step < 600000; step++) {
    if (s.pc === NOT_A_WORD) watching = true;
    if (s.pc === 0x1AB9) watching = false;
    if (watching && s.iff1) {
      const key = `${inBank() ? 'bank' : 'rom'}:${s.pc}`;
      if (!places.has(key) && m.cpu.irq()) places.add(key);
    }
    m.stepInstruction();
    if (step === 100000) m.keyboard.matrix.fill(0x1F);
    if (step % 20000 === 0 && attr(m) === 42 && screenText(m).join('|').includes('STOP statement')) break;
  }
  run(m, 20);                                                // let the report finish printing
  const screen = screenText(m).filter(Boolean).join(' | ');
  check('an interrupt at each instruction on the way through: both commands still run',
    attr(m) === 42 && screen.includes('STOP statement, 10:3') && stockSlots(m) && places.has(`rom:${NOT_A_WORD}`) && places.has('rom:7149') && places.has('rom:8') && [...places].filter((p) => p.startsWith('bank:')).length > 40,
    `${places.size} places, ${screen}`);
}
done();
