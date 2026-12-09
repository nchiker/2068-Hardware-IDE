// Step Q2 (docs/STEP_Q_PLAN.md): @key(n) and *keys, typed with real keys, with the PC keyboard's own keys held.
//   node tests/keys-words.mjs
"use strict";
import { buildCommands } from '../rom-ext/commands-build.mjs';
import { createPcKeyboard, NEW_KEY_CODES } from '../app/pc-keyboard.js';
import { machine, run, text, enter } from './commands-lib.mjs';
import { homeRom, checker } from './lib.mjs';

const { check, done } = checker();
const built = buildCommands(homeRom);
const fitted = (slots = { speed: 4, memory: 'plus-128k' }) => machine(built.rom, slots, false);
const OK = /0 OK/, B = /B Integer out of range/;
const word = (m, name) => {                                    // the value of a one-letter whole-number variable
  const ram = m.memory.ram;
  let at = ram[0x5C4B] | (ram[0x5C4C] << 8);
  while (ram[at] !== 0x80) {
    if (ram[at] === (0x60 | (name.charCodeAt(0) & 0x1F))) return ram[at + 3] | (ram[at + 4] << 8) | (ram[at + 2] ? -65536 : 0);
    at += 6;                                                   // only plain numbers are used here
  }
  return null;
};
function page(m) {
  const k = createPcKeyboard(m.keyboard.matrix, { device: m.keyboard });
  const event = (code, key) => ({ code, key, repeat: false, shiftKey: false, preventDefault() {} });
  const NAME = { ControlRight: 'Control', AltLeft: 'Alt', AltRight: 'Alt', ControlLeft: 'Control' };
  return {
    down: (code, key = NAME[code] ?? code) => k.keyDown(event(code, key)),
    up: (code, key = NAME[code] ?? code) => k.keyUp(event(code, key)),
    all: () => k.releaseAll(),
  };
}

// ---- the owner's lines first ---------------------------------------------------------------------------------------------
{
  const m = fitted(), p = page(m);
  const first = enter(m, '{PRINT} @key(0)');
  check('PRINT @key(0) with nothing held prints 0', first.startsWith('0 |') && OK.test(first), first);
  enter(m, '10 *keys 1: {LET} x=100');
  enter(m, '20 {IF} @key(0) {THEN} {LET} x=x-1');
  enter(m, '30 {IF} @key(1) {THEN} {LET} x=x+1');
  enter(m, '40 {PRINT} {AT} 0,0;x;"  ";@key(0);@key(1);@key(2);@key(3)');
  enter(m, '50 {GO TO} 20');
  enter(m, '{RUN}', 60);
  check('the program runs: x 100, no key held', word(m, 'x') === 100, text(m));
  p.down('ArrowLeft'); run(m, 60); p.up('ArrowLeft'); run(m, 10);
  const left = word(m, 'x');
  check('holding the left arrow takes x down', left < 95, `${left}`);
  p.down('ArrowRight'); run(m, 30); p.up('ArrowRight'); run(m, 10);
  check('the right arrow takes it up', word(m, 'x') > left, `${word(m, 'x')}`);
  p.down('ArrowUp'); p.down('ArrowDown'); p.down('Space', ' '); run(m, 20);
  check('arrows and SPACE together: both read 1 and the program goes on (not BREAK)', /0011/.test(text(m)) && !/BREAK/.test(text(m)), text(m));
  p.all(); run(m, 10);
  p.down('Escape'); run(m, 10); p.up('Escape'); run(m, 30);
  check('Esc stops it', /BREAK/.test(text(m)) && m.added.keys.read(0x24) === 0, text(m));
}

// ---- every key by its number ---------------------------------------------------------------------------------------------
{
  const m = fitted({ speed: 8, memory: 'plus-128k' }), p = page(m);
  enter(m, '10 *keys 1: {DIM} k(31)');
  enter(m, '20 {LET} s=0: {FOR} i=0 {TO} 30: {IF} @key(i) {THEN} {LET} s=s*100+i+1');
  enter(m, '30 {NEXT} i: {PRINT} {AT} 0,0;s;"      ": {GO TO} 20');
  enter(m, '{RUN}', 60);
  const wrong = [];
  const codes = Object.fromEntries(Object.entries(NEW_KEY_CODES).map(([code, n]) => [n, code]));
  for (let n = 0; n < 28; n++) {
    if (n === 8) continue;                                     // F5 is the browser's here
    p.down(codes[n]); run(m, 25);
    const shown = text(m).split(' | ')[0];
    p.all(); run(m, 5);
    if (shown !== String(n + 1)) wrong.push(`${n} (${codes[n]}): ${shown}`);
  }
  check('each key held reads 1 at its number and 0 at all others', wrong.length === 0, wrong.slice(0, 5).join(' | '));
}

// ---- the forms and reports -----------------------------------------------------------------------------------------------
{
  const m = fitted();
  for (const [line, shown] of [['{PRINT} @key(30)', '0'], ['{PRINT} @KEY(4)+@key(27)', '0'], ['{PRINT} 5+{VAL} "@key(1)"', '5'], ['{PRINT} @key(@key(4))', '0']]) {
    const t = enter(m, `{CLS}: ${line}`);
    check(`${line.replace(/[{}]/g, '')} prints ${shown}`, t.startsWith(`${shown} |`) && OK.test(t), t);
  }
  for (const line of ['{PRINT} @key(31)', '{PRINT} @key(-1)', '{PRINT} @key(256)', '*keys 2', '*keys -1']) {
    const t = enter(m, line);
    check(`${line.replace(/[{}]/g, '')}: B Integer out of range`, B.test(t), t);
  }
  for (const line of ['{PRINT} @key', '{PRINT} @key()', '*keys']) {
    const t = enter(fitted(), line);
    check(`${line.replace(/[{}]/g, '')} is refused as the line is typed`, !OK.test(t) && t.includes('?'), t);
  }
}
{
  const m = fitted();
  const t = enter(m, '*keys 1');
  check('*keys 1 typed as a command is undone by its own 0 OK', OK.test(t) && m.added.keys.read(0x24) === 0, t);
  enter(m, '10 *keys 1: {OUT} 39,36: {PRINT} {IN} 47: *keys 0: {OUT} 39,36: {PRINT} {IN} 47');
  const r = enter(m, '{RUN}', 100);
  check('in a program *keys 1 sets bit 0 of register 36 and *keys 0 clears it', r.startsWith('1 | 0 |'), r);
}
{
  // a game's own variable can be called keys, and *keys sits beside *window
  const m = fitted({ speed: 4, memory: 'plus-128k', video: 'scld2' });
  enter(m, '*mode 2');
  const t = enter(m, '*window #4,0,0,10,5: {LET} keys=3: *keys 1: {PRINT} keys');
  check('*keys beside *window and a variable called keys', OK.test(t) && t.includes('3'), t);
}
done();
