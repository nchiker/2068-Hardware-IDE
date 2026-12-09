// Step Q1 (docs/STEP_Q_PLAN.md): the new keys' registers $20-$25 and the page's mapping of the PC keyboard onto them.
//   node tests/keys-part.mjs
"use strict";
import { buildCommands } from '../rom-ext/commands-build.mjs';
import { createKeyboard, NEW_KEY_NAMES } from '../core/keyboard.js';
import { createPcKeyboard, MATRIX_KEY, NEW_KEY_CODES } from '../app/pc-keyboard.js';
import { SELECT_PORT, DATA_PORT } from '../core/hwregs.js';
import { machine, run, text, enter } from './commands-lib.mjs';
import { homeRom, checker } from './lib.mjs';

const { check, done } = checker();
const built = buildCommands(homeRom);
const SLOTS = { speed: 4, memory: 'plus-128k', video: 'scld2' };
const names = Object.fromEntries(Object.entries(MATRIX_KEY).map(([name, k]) => [`${k.row},${k.bit}`, name]));
const event = (key, code, more = {}) => ({ key, code, repeat: false, shiftKey: false, preventDefault() {}, ...more });
// What a browser reports for each place.
const KEY_AT = {
  MetaLeft: 'Meta', MetaRight: 'Meta', OSLeft: 'OS', OSRight: 'OS', AltLeft: 'Alt', AltRight: 'Alt', ControlRight: 'Control', ControlLeft: 'Control', ShiftLeft: 'Shift',
  Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: '"', Comma: ',', Period: '.', Slash: '/',
};
const keyAt = (code) => KEY_AT[code] ?? code;

// The stock keys the processor can read now: every half row asked by itself.
const stockKeys = (keyboard) => Array.from({ length: 8 }, (_, row) => {
  const bits = keyboard.portRead((0xFF & ~(1 << row)) << 8 | 0xFE, 0);
  return [0, 1, 2, 3, 4].filter((b) => !(bits & (1 << b))).map((b) => names[`${row},${b}`]);
}).flat().sort().join('+');
const registers = (m) => [0x20, 0x21, 0x22, 0x23].reduce((all, r, i) => all + m.added.keys.read(r) * 2 ** (8 * i), 0);
const held = (m) => [...Array(32).keys()].filter((n) => Math.floor(registers(m) / 2 ** n) % 2).join();

// A page's keyboard on a machine: down and up by place.
function page(m, { f5 = false } = {}) {
  const typed = [];
  const k = createPcKeyboard(m.keyboard.matrix, { type: (c) => typed.push(c), device: m.keyboard, takesF5: () => f5 });
  let taken = false;
  const more = { preventDefault() { taken = true; } };
  return {
    k, typed,
    down: (code, key = keyAt(code), extra = {}) => { taken = false; k.keyDown(event(key, code, { ...more, ...extra })); return taken; },
    up: (code, key = keyAt(code)) => k.keyUp(event(key, code, more)),
  };
}
const fitted = () => machine(built.rom, SLOTS, false);

// ---- the part -----------------------------------------------------------------------------------------------------------
{
  const m = fitted();
  const reg = (r) => { m.bus.cpuBus.out(SELECT_PORT, r); return m.bus.cpuBus.in(DATA_PORT); };
  check('part bit 3 of $04, version 1 at $25, $24 and $26-$2F read 0', (reg(4) & 8) === 8 && reg(0x25) === 1 && [0x24, 0x26, 0x2F].every((r) => reg(r) === 0),
    `$04=${reg(4)} $25=${reg(0x25)}`);
  m.bus.cpuBus.out(SELECT_PORT, 0x24); m.bus.cpuBus.out(DATA_PORT, 0xFF);
  const control = reg(0x24);
  m.bus.cpuBus.out(SELECT_PORT, 0x20); m.bus.cpuBus.out(DATA_PORT, 0xFF);
  check('only bit 0 of $24 is kept; $20 cannot be written', control === 1 && reg(0x20) === 0, `${control} ${reg(0x20)}`);
}
{
  const stock = machine(null, {}, false);
  const reg = (r) => { stock.bus.cpuBus.out(SELECT_PORT, r); return stock.bus.cpuBus.in(DATA_PORT); };
  check('no part without the command hardware', stock.added.keys === null && !stock.bus.devices.some((d) => d.parts?.some((p) => p.bit === 3)), `$04=${reg(4)}`);
}

// ---- every key sets its bit and only it ---------------------------------------------------------------------------------
{
  const m = fitted(), p = page(m, { f5: true });
  const wrong = [];
  for (const [code, n] of Object.entries(NEW_KEY_CODES)) {
    p.down(code); const down = held(m); p.up(code); const up = held(m);
    if (down !== String(n) || up !== '') wrong.push(`${code}: "${down}" then "${up}"`);
  }
  check(`each of ${Object.keys(NEW_KEY_CODES).length} places sets its own bit and only it, and letting go clears it`, wrong.length === 0, wrong.slice(0, 6).join(' | '));
  check('keys 0-27 are all mapped and named; 28-30 are spares', new Set(Object.values(NEW_KEY_CODES)).size === 28 && NEW_KEY_NAMES.length === 28);
  const others = [['KeyA', 'a'], ['Digit1', '1'], ['Space', ' '], ['Enter', 'Enter'], ['Escape', 'Escape'], ['Delete', 'Delete'], ['ShiftLeft', 'Shift'], ['ShiftRight', 'Shift'], ['ControlLeft', 'Control'], ['Numpad4', 'ArrowLeft']];
  const set = others.filter(([code, key]) => { p.down(code, key); const h = held(m); p.up(code, key); return h !== ''; });
  check('stock keys, Delete and a number-pad arrow set no bit', set.length === 0, set.join());
  p.down('Numpad4', 'ArrowLeft'); const pad = stockKeys(m.keyboard); p.up('Numpad4', 'ArrowLeft');
  check('a number-pad arrow presses the stock keys', pad === '5+CS', pad);
}

// ---- several at once, and letting go ------------------------------------------------------------------------------------
{
  const m = fitted(), p = page(m);
  for (const code of ['ArrowLeft', 'ArrowUp', 'Backspace', 'PageUp', 'PageDown']) p.down(code);
  check('arrows, DELETE and both video keys together', held(m) === '0,2,10,12,13', held(m));
  p.up('ArrowUp');
  check('one let go, the rest stay', held(m) === '0,10,12,13', held(m));
  p.k.releaseAll();
  check('focus lost (releaseAll): no bit and no stock key', held(m) === '' && stockKeys(m.keyboard) === '', `${held(m)} ${stockKeys(m.keyboard)}`);
  p.down('MetaLeft'); p.down('ArrowRight'); p.down('Period');
  const during = held(m);
  p.up('MetaLeft');
  check('letting the Windows key go lets the others go', during === '1,14,26' && held(m) === '' && stockKeys(m.keyboard) === '', `${during} | ${held(m)}`);
  p.down('AltLeft'); p.down('AltRight');
  const two = held(m); p.up('AltLeft');
  check('the two Alt keys are two keys', two === '15,16' && held(m) === '16', `${two} | ${held(m)}`);
  p.k.releaseAll();
  const taken = p.down('AltRight', 'AltGraph');
  const graph = [held(m), stockKeys(m.keyboard)]; p.up('AltRight', 'AltGraph');
  check('AltGraph is key 16, presses no stock key and is left to the browser', graph.join('|') === '16|' && !taken && held(m) === '', graph.join('|'));
}
{
  const m = fitted();
  const browser = page(m), full = page(m, { f5: true });
  const kept = !browser.down('F5') && held(m) === '';
  const took = full.down('F5') && held(m) === '8';
  full.up('F5');
  check('F5 is the browser\'s, except in full screen and the kiosk', kept && took && held(m) === '', `${kept} ${took}`);
}

// ---- bit 0 ---------------------------------------------------------------------------------------------------------------
{
  const m = fitted(), p = page(m);
  const quiet = (on) => m.added.keys.write(0x24, on ? 1 : 0);
  p.down('ArrowLeft');
  const before = stockKeys(m.keyboard); quiet(true); const during = stockKeys(m.keyboard), bit = held(m); quiet(false); const after = stockKeys(m.keyboard);
  check('bit 0 changed while an arrow is held: the stock press goes and comes back, the register stays', before === '5+CS' && during === '' && after === '5+CS' && bit === '0',
    `${before} | ${during} | ${after}`);
  p.down('Space', ' ');
  quiet(true);
  check('an arrow with SPACE is not BREAK while bit 0 is set', stockKeys(m.keyboard) === 'SPACE', stockKeys(m.keyboard));
  p.k.releaseAll();
  p.down('Escape');
  check('Esc is still BREAK', stockKeys(m.keyboard) === 'CS+SPACE', stockKeys(m.keyboard));
  p.k.releaseAll();
  for (const code of ['Tab', 'Backspace', 'CapsLock', 'PageUp', 'AltLeft', 'ControlRight', 'MetaLeft', 'Semicolon', 'ArrowDown']) p.down(code);
  check('with bit 0 set none of the new keys presses a stock key, Alt and right Ctrl included', stockKeys(m.keyboard) === '', stockKeys(m.keyboard));
  p.k.releaseAll();
  p.down('ControlLeft'); p.down('ShiftLeft');
  check('left Ctrl and Shift are stock keys still', stockKeys(m.keyboard) === 'CS+SS', stockKeys(m.keyboard));
  p.k.releaseAll();
  p.down('ShiftLeft'); p.down('Semicolon', ':', { shiftKey: true });
  const shifted = stockKeys(m.keyboard); quiet(false); const typed = stockKeys(m.keyboard); quiet(true);
  check('Shift with the ; key: CAPS SHIFT alone while bit 0 is set, ":" while clear', shifted === 'CS' && typed === 'SS+Z', `${shifted} | ${typed}`);
  p.k.releaseAll();
  p.down('F1'); p.up('F1'); p.down('BracketLeft'); const bracket = held(m); p.up('BracketLeft');
  check('F1 and [ with bit 0 set type nothing, and [ still sets its bit', p.typed.length === 0 && bracket === '20', `${p.typed.length} ${bracket}`);
  quiet(false);
  p.down('F1'); const f1 = held(m); p.up('F1'); p.down('BracketLeft'); p.up('BracketLeft');
  check('with bit 0 clear they type as before', p.typed.length === 2 && f1 === '4', `${p.typed.length} ${f1}`);
}

// ---- other layouts: a letter, digit or space on a new key's place -------------------------------------------------------
{
  // [place, what that layout types there, the stock keys]
  const layouts = {
    AZERTY: [['Semicolon', 'm', 'M'], ['Minus', ')', ''], ['Minus', '6', '6'], ['Equal', '=', '']],
    Dvorak: [['Semicolon', 's', 'S'], ['Comma', 'w', 'W'], ['Period', 'v', 'V'], ['Slash', 'z', 'Z']],
  };
  for (const [layout, places] of Object.entries(layouts)) {
    const m = fitted(), p = page(m);
    m.added.keys.write(0x24, 1);
    const wrong = [];
    for (const [code, key, stock] of places) {
      p.down(code, key);
      const got = stockKeys(m.keyboard), bit = held(m);
      p.up(code, key);
      if (got !== stock || bit !== String(NEW_KEY_CODES[code]) || stockKeys(m.keyboard) !== '') wrong.push(`${key} at ${code}: "${got}" bit ${bit}`);
    }
    check(`${layout}, bit 0 set: letters and digits at punctuation places are typed, punctuation is not, the bits are the places'`, wrong.length === 0, wrong.join(' | '));
    p.down('ShiftLeft'); p.down('Semicolon', places[0][1].toUpperCase(), { shiftKey: true });
    const capital = stockKeys(m.keyboard);
    check(`${layout}, bit 0 set: Shift with that letter is CAPS SHIFT and the letter`, capital === ['CS', places[0][2]].sort().join('+'), capital);
  }
  const m = fitted(), p = page(m);
  m.added.keys.write(0x24, 1);
  p.down('BracketLeft', ' ');
  check('a space at a new key\'s place is SPACE', stockKeys(m.keyboard) === 'SPACE', stockKeys(m.keyboard));
}
{
  const m = fitted(), p = page(m);
  m.added.keys.write(0x24, 1);
  const took = p.down('F5') && held(m) === '8';
  m.added.keys.write(0x24, 0);                                  // the program ends with F5 still held
  const repeat = p.down('F5', 'F5', { repeat: true });
  p.up('F5');
  const after = p.down('F5');
  check('while bit 0 is set F5 is the machine\'s, its repeats too; the next press is the browser\'s', took && repeat && !after, `${took} ${repeat} ${after}`);
}
{
  const m = fitted(), p = page(m);
  p.down('MetaLeft'); p.down('ArrowLeft'); p.down('Period'); p.up('MetaLeft');
  p.down('ArrowLeft', 'ArrowLeft', { repeat: true }); p.down('Period', '.', { repeat: true });
  check('a key still held after the Windows key goes sets its bit again on its repeat', held(m) === '0,26', held(m));
}

// ---- typing is as before while bit 0 is clear ----------------------------------------------------------------------------
{
  const plain = new Uint8Array(8).fill(0x1F), device = createKeyboard();
  const a = createPcKeyboard(plain), b = createPcKeyboard(device.matrix, { device });
  const alone = createKeyboard();
  const events = [['ShiftLeft', 'Shift'], ['ControlLeft', 'Control'], ['ControlRight', 'Control'], ['AltLeft', 'Alt'], ['AltRight', 'Alt'], ['MetaLeft', 'Meta'],
    ['KeyP', 'p'], ['Digit9', '('], ['Semicolon', ';'], ['Semicolon', ':'], ['Quote', '"'], ['Comma', '<'], ['Slash', '?'], ['Minus', '_'], ['Equal', '+'],
    ['ArrowLeft', 'ArrowLeft'], ['ArrowDown', 'ArrowDown'], ['Backspace', 'Backspace'], ['Tab', 'Tab'], ['CapsLock', 'CapsLock'], ['PageUp', 'PageUp'], ['Escape', 'Escape'], ['Space', ' ']];
  let seed = 1, differ = '';
  const random = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  for (let i = 0; i < 4000 && !differ; i++) {
    const [code, key] = events[random(events.length)];
    const e = event(key, code, { shiftKey: random(3) === 0 });
    const up = random(2) === 0;
    for (const k of [a, b]) (up ? k.keyUp(e) : k.keyDown(e));
    alone.matrix.set(plain);
    if (stockKeys(alone) !== stockKeys(device)) differ = `step ${i}, ${up ? 'up' : 'down'} ${code}: ${stockKeys(alone)} / ${stockKeys(device)}`;
  }
  check('4,000 random presses: the stock keys are the same with and without the second matrix', differ === '', differ);
}

// ---- reports, NEW and reset put the stock presses back -------------------------------------------------------------------
const SET = '{OUT} 39,36: {OUT} 47,1';
const quietNow = (m) => m.added.keys.read(0x24);
function waiting(mode) {
  const m = fitted(), p = page(m);
  enter(m, `10 ${mode ? `*mode ${mode}: ` : ''}${SET}`);
  enter(m, '20 {GO TO} 20');
  enter(m, '{RUN}', 40);
  return { m, p };
}
for (const mode of [0, 1, 3, 5]) {
  const { m, p } = waiting(mode);
  p.down('ArrowLeft');
  run(m, 5);
  const during = stockKeys(m.keyboard), on = quietNow(m);
  p.down('Escape'); run(m, 10); p.up('Escape'); run(m, 40);
  const after = stockKeys(m.keyboard);
  check(`mode ${mode}: Esc stops a program that set bit 0 while an arrow is held, and the arrow's stock press returns`,
    on === 1 && during === '' && quietNow(m) === 0 && after === '5+CS', `${on} "${during}" ${quietNow(m)} "${after}"`);
  p.up('ArrowLeft');
}
{
  const m = fitted();
  enter(m, `10 ${SET}`);
  enter(m, '20 *speed 99');
  const out = enter(m, '{RUN}', 60);
  check('an error raised inside a command bank clears bit 0', quietNow(m) === 0 && /B Integer out of range/.test(out), `${quietNow(m)} ${out}`);
}
{
  const m = fitted();
  const out = enter(m, SET);
  check('set by a direct command, it is cleared by that command\'s own report', quietNow(m) === 0 && /0 OK/.test(out), out);
}
{
  const m = fitted();
  enter(m, `10 ${SET}: {NEW}`);
  enter(m, '{RUN}', 200);
  check('NEW clears bit 0', quietNow(m) === 0 && /Timex|Sinclair|©|19/i.test(text(m)), text(m));
  m.added.keys.write(0x24, 1);
  m.reset();
  run(m, 200);                                                  // the ROM starts again: its report passes the door
  check('reset clears bit 0', quietNow(m) === 0);
}
{
  const { m, p } = waiting(0);
  p.down('F2'); p.up('F2');
  check('F2 pressed in a quiet program types nothing', p.typed.length === 0 && quietNow(m) === 1);
}
done();
