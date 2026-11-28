// The PC keyboard in the app, two ways:   node tests/keyboard.mjs
//  1. Every key in the design (keyboard/layout.mjs) presses what the design says.
//  2. Typed into the stock ROM, the keys do what the owner's rule promises.
import { createPcKeyboard, MATRIX_KEY, FUNCTION_KEYS } from '../app/pc-keyboard.js';
import { KEYS } from '../keyboard/layout.mjs';
import { bootedMachine, screenText, checker } from './lib.mjs';

const { check, done } = checker();
const names = Object.fromEntries(Object.entries(MATRIX_KEY).map(([name, k]) => [`${k.row},${k.bit}`, name]));
const pressed = (matrix) => [...matrix].flatMap((bits, row) => [0, 1, 2, 3, 4].filter((b) => !(bits & (1 << b))).map((b) => names[`${row},${b}`])).sort().join('+');
const event = (key, code, more = {}) => ({ key, code, repeat: false, shiftKey: false, preventDefault() {}, ...more });

// What a browser reports for each PC key.
const PC = {
  Esc: ['Escape', 'Escape'], Backspace: ['Backspace', 'Backspace'], Tab: ['Tab', 'Tab'], 'Caps Lock': ['CapsLock', 'CapsLock'],
  Shift: ['Shift', 'ShiftLeft'], Ctrl: ['Control', 'ControlLeft'], Alt: ['Alt', 'AltLeft'], Windows: ['Meta', 'MetaLeft'],
  Enter: ['Enter', 'Enter'], Space: [' ', 'Space'], 'Page Up': ['PageUp', 'PageUp'], 'Page Down': ['PageDown', 'PageDown'],
  "' \"": ['"', 'Quote'], '↑': ['ArrowUp', 'ArrowUp'], '↓': ['ArrowDown', 'ArrowDown'], '←': ['ArrowLeft', 'ArrowLeft'], '→': ['ArrowRight', 'ArrowRight'],
};

// ---- 1. the design and the app agree ---------------------------------------------------------------
{
  const wrong = [];
  let checked = 0;
  for (const key of KEYS.filter((k) => k.kind === 'stock' || k.kind === 'added')) {
    const pc = key.pc ?? key.label;
    const [name, code] = PC[pc] ?? (/^[A-Z]$/.test(pc) ? [pc.toLowerCase(), `Key${pc}`] : /^[0-9]$/.test(pc) ? [pc, `Digit${pc}`] : [pc, pc]);
    const matrix = new Uint8Array(8).fill(0x1F), typed = [];
    createPcKeyboard(matrix, { type: (chords) => typed.push(...chords) }).keyDown(event(name, code));
    const show = (chords) => chords.map((c) => c.map((k) => names[`${k.row},${k.bit}`]).sort().join('+'));
    const want = key.combo ? [[...key.combo].sort().join('+'), ...(key.then ? [[...key.then].sort().join('+')] : [])]
      : [{ BREAK: 'CS+SPACE', 'CAPS SHIFT': 'CS', 'SYMBOL SHIFT': 'SS', ENTER: 'ENTER', SPACE: 'SPACE' }[key.label] ?? key.label];
    const got = typed.length ? show(typed) : [pressed(matrix)];
    // A character on SYMBOL SHIFT written as the design writes it, e.g. SS+J.
    if (got.join() !== want.join()) wrong.push(`${key.label} (PC ${pc}): ${got} not ${want}`);
    checked++;
  }
  check(`each of the design's ${checked} PC keys presses what the design says`, wrong.length === 0, wrong.slice(0, 6).join(' | '));
}
{
  const matrix = new Uint8Array(8).fill(0x1F), k = createPcKeyboard(matrix);
  const down = (...a) => k.keyDown(event(...a)), up = (...a) => k.keyUp(event(...a));
  down('Shift', 'ShiftLeft'); const alone = pressed(matrix);
  down('(', 'Digit9', { shiftKey: true }); const paren = pressed(matrix);
  up('(', 'Digit9'); down(' ', 'Space', { shiftKey: true }); const brk = pressed(matrix);
  k.releaseAll();
  check('Shift alone is CAPS SHIFT; a typed symbol brings its own shifts; Shift+Space is BREAK', alone === 'CS' && paren === '8+SS' && brk === 'CS+SPACE', `${alone} ${paren} ${brk}`);
  down('Control', 'ControlLeft'); down('p', 'KeyP'); const sym = pressed(matrix); k.releaseAll();
  down('Control', 'ControlRight'); down('!', 'Digit1', { shiftKey: true }); const both = pressed(matrix); k.releaseAll();
  check('Ctrl with a key is SYMBOL SHIFT with that physical key', sym === 'P+SS' && both === '1+SS', `${sym} ${both}`);
  down('Alt', 'AltLeft'); const extend = pressed(matrix); down('y', 'KeyY'); const withKey = pressed(matrix);
  up('y', 'KeyY'); const after = pressed(matrix); up('Alt', 'AltLeft');
  check('Alt alone presses both shifts; with a key only the key goes down, and they are not pressed again', extend === 'CS+SS' && withKey === 'Y' && after === '', `${extend} | ${withKey} | "${after}"`);
  down('A', 'KeyA'); const locked = pressed(matrix); k.releaseAll();
  check('with PC Caps Lock on, a letter is sent without CAPS SHIFT (the 2068 has its own lock)', locked === 'A', locked);
  const kept = [];
  for (const [key, code] of [['F5', 'F5'], ['F12', 'F12'], ['F6', 'F6']]) {
    let taken = false;
    k.keyDown(event(key, code, { preventDefault() { taken = true; } }));
    if (!taken) kept.push(key);
  }
  check('F5, F6 and F12 are left to the browser', kept.join() === 'F5,F12,F6', kept.join());
}

// ---- 2. typed into the stock ROM --------------------------------------------------------------------
function typist() {
  const m = bootedMachine(), queue = [];
  const k = createPcKeyboard(m.keyboard.matrix, { type: (chords) => queue.push(...chords) });
  const run = (n) => { for (let i = 0; i < n; i++) m.runFrame(); };
  const flush = () => {                                     // as the app does: each chord held, then released
    while (queue.length) {
      const next = queue.shift();
      m.keyboard.matrix.fill(0x1F); for (const { row, bit } of next) m.keyboard.matrix[row] &= ~(1 << bit);
      run(6); m.keyboard.matrix.fill(0x1F); run(6);
    }
    k.sync();
  };
  const tap = (key, code, more = {}) => { k.keyDown(event(key, code, more)); run(6); k.keyUp(event(key, code, more)); run(6); flush(); };
  const hold = (modifier, code, action) => { k.keyDown(event(modifier, code)); run(6); action(); k.keyUp(event(modifier, code)); run(6); };
  const word = (text) => { for (const c of text) tap(c, /[a-z]/i.test(c) ? `Key${c.toUpperCase()}` : /[0-9]/.test(c) ? `Digit${c}` : c === ' ' ? 'Space' : 'Punct', { shiftKey: /[A-Z]/.test(c) }); };
  const line = () => screenText(m).filter(Boolean).at(-1) ?? '';
  const all = () => screenText(m).filter(Boolean).join(' | ');
  return { m, tap, hold, word, line, all, run };
}
{
  const t = typist();
  t.tap('e', 'KeyE');                                        // in keyword mode E is REM
  t.word('a'); t.tap('[', 'BracketLeft'); t.tap(']', 'BracketRight'); t.tap('\\', 'Backslash'); t.word('-=;,./');
  check('REM, then [ ] \\ (two steps each) and the punctuation keys', /REM a\[\]\\-=;,\.\/.?$/.test(t.line()), t.line());
  t.tap('Backspace', 'Backspace'); t.tap('Backspace', 'Backspace');
  check('Backspace is DELETE', /-=;,.?$/.test(t.line()) && !t.line().includes('./'), t.line());
}
{
  const t = typist();
  t.tap('e', 'KeyE'); t.word('ab'); t.tap('CapsLock', 'CapsLock'); t.word('cd'); t.tap('CapsLock', 'CapsLock'); t.word('eF');
  check('Caps Lock locks capitals in the 2068, and Shift gives one capital', t.line().includes('REM abCDeF'), t.line());
}
{
  const t = typist();
  t.tap('e', 'KeyE');
  t.hold('Control', 'ControlLeft', () => t.tap('p', 'KeyP'));
  check('Ctrl+P types " as SYMBOL SHIFT+P does', t.line().includes('REM "'), t.line());
  t.tap('Alt', 'AltLeft'); t.tap('q', 'KeyQ');               // extended mode, then Q: SIN
  check('Alt enters Extended Mode: then Q gives SIN', t.line().includes('SIN'), t.line());
}
{
  const t = typist();
  t.tap('F1', 'F1'); t.run(10);
  check('F1 types LOAD "" and runs it: the ROM waits for a tape', t.m.bus.cpu.state.pc < 0x4000 && !t.all().includes('Timex'), t.all());
  t.tap('Escape', 'Escape', {}); t.run(30);
  check('Esc is BREAK: it stops the load', /BREAK|Tape loading error/i.test(t.all()), t.all());
}
{
  const t = typist();
  t.tap('1', 'Digit1'); t.tap('0', 'Digit0'); t.tap('e', 'KeyE'); t.word('hello'); t.tap('Enter', 'Enter');
  check('a numbered line enters the program', t.all().includes('10') && t.all().includes('REM hello'), t.all());
  t.tap('Tab', 'Tab'); t.run(20);
  const copies = screenText(t.m).filter((l) => l.includes('REM hello')).length;
  check('Tab is EDIT: the current line comes down to be edited', copies === 2, t.all());
}
done();
