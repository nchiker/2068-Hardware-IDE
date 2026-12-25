// Ours (F5 part 0), MIT. The HID key table of the stock machine's serial key stream (F5_BRIEF.md F-47 (2)), generated from the simulator's PC key map (app/pc-keyboard.js)
// by driving createPcKeyboard with the key events a US-layout PC keyboard sends: the three forms (simulator, Pi, FPGA) then press the same keys for the same typing.
//
// The table is 512 entries of 16 bits, addressed by { ctrl, shift, usage[6:0] } (address = ctrl * 256 + shift * 128 + usage); the usage is the HID keyboard page usage (4 = A ... 0x52 = Up arrow).
//   bits  6:0   key A: { valid (bit 6), row (5:3), bit (2:0) }, the matrix key it presses (row 0 = A8, bit 0 = the first key of the row, as the simulator's LAYOUT)
//   bit   7     character: 1 if a Shift held with this key adds no CAPS SHIFT of its own (a typed character brings its own shifts, or the chord already holds CAPS SHIFT)
//   bits 14:8   key B: the same form, the second key of the chord (0 = none)
//   bit  15     0
// All zero = the 2068 does nothing for that key (the keys the simulator types as a sequence, [ ] \ and F1-F4, are not in the table: a later part).
// What a frame presses (keysFrom, which the part 4 RTL must equal): the table entries of the frame's usages (the shift and ctrl columns chosen by the modifier byte), plus SYMBOL SHIFT if
// either Ctrl is held, plus CAPS SHIFT if either Shift is held and no usage of the frame has the character bit, plus both shifts (EXTEND) if Alt is held alone (no usages): the simulator's rules.
// The Windows keys (modifier bits 3 and 7) press CAPS SHIFT + 9 (GRAPH), as in the lab. The file's second half (lines 512-1023, address 512 + usage) is the new keys' (core/keyboard.js):
// { valid (bit 5), new-key number (4:0) }, from the lab's NEW_KEY_CODES.
// Usage: node fpga/gen-keys.mjs [OUTFILE]   writes the table as 1,024 lines of 4 hex digits (default out/fpga/keys.hex).
//        node fpga/gen-keys.mjs --list      prints the table for people as markdown rows (fpga/PICO_BRIDGE.md holds the same rows; tests/pico-bridge.mjs checks they are equal).
"use strict";
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPcKeyboard, MATRIX_KEY, NEW_KEY_CODES } from '../app/pc-keyboard.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const TABLE_SIZE = 512;
export const CS = MATRIX_KEY.CS, SS = MATRIX_KEY.SS;
export const keyCode = (k) => 0x40 | (k.row << 3) | k.bit;
export const keyOfCode = (c) => ({ row: (c >> 3) & 7, bit: c & 7 });

// HID usage -> [PC key place (e.code), key without Shift, key with Shift] (US layout)
export const USAGES = (() => {
  const t = {};
  for (let i = 0; i < 26; i++) t[4 + i] = ['Key' + String.fromCharCode(65 + i), String.fromCharCode(97 + i), String.fromCharCode(65 + i)];
  '1234567890'.split('').forEach((d, i) => { t[0x1E + i] = ['Digit' + d, d, ')!@#$%^&*('[(+d) % 10 === 0 ? 0 : +d]]; });
  t[0x1E + 9][2] = ')';
  Object.assign(t, {
    0x28: ['Enter', 'Enter', 'Enter'], 0x29: ['Escape', 'Escape', 'Escape'], 0x2A: ['Backspace', 'Backspace', 'Backspace'], 0x2B: ['Tab', 'Tab', 'Tab'], 0x2C: ['Space', ' ', ' '],
    0x2D: ['Minus', '-', '_'], 0x2E: ['Equal', '=', '+'], 0x33: ['Semicolon', ';', ':'], 0x34: ['Quote', "'", '"'], 0x36: ['Comma', ',', '<'], 0x37: ['Period', '.', '>'], 0x38: ['Slash', '/', '?'],
    0x39: ['CapsLock', 'CapsLock', 'CapsLock'], 0x4B: ['PageUp', 'PageUp', 'PageUp'], 0x4C: ['Delete', 'Delete', 'Delete'], 0x4E: ['PageDown', 'PageDown', 'PageDown'],
    0x4F: ['ArrowRight', 'ArrowRight', 'ArrowRight'], 0x50: ['ArrowLeft', 'ArrowLeft', 'ArrowLeft'], 0x51: ['ArrowDown', 'ArrowDown', 'ArrowDown'], 0x52: ['ArrowUp', 'ArrowUp', 'ArrowUp'],
  });
  return t;
})();

// HID usage -> PC key place for the places that can be a new key: the typing keys above and those the key table does not have (F1-F5, the brackets, backslash and the non-US key in its place).
export const NEW_PLACES = (() => {
  const t = Object.fromEntries(Object.entries(USAGES).map(([u, v]) => [u, v[0]]));
  for (let i = 0; i < 5; i++) t[0x3A + i] = 'F' + (i + 1);
  return Object.assign(t, { 0x2F: 'BracketLeft', 0x30: 'BracketRight', 0x31: 'Backslash', 0x32: 'Backslash' });
})();
// the 128 entries of the new-key half: 0x20 | number, or 0
export const makeNewKeys = () => Uint16Array.from({ length: 128 }, (_, u) => (NEW_PLACES[u] in NEW_KEY_CODES ? 0x20 | NEW_KEY_CODES[NEW_PLACES[u]] : 0));
// the modifier byte's bits that are new keys (ts_hidkeys has their numbers; tests/fpga-newkeys.mjs checks them against the lab)
export const NEW_MODIFIERS = { 2: 'AltLeft', 6: 'AltRight', 4: 'ControlRight', 3: 'MetaLeft', 7: 'MetaRight' };

const noop = () => {};
const bitsOf = (m) => { const keys = []; for (let r = 0; r < 8; r++) for (let b = 0; b < 5; b++) if (!(m[r] & (1 << b))) keys.push({ row: r, bit: b }); return keys; };
const same = (a, b) => a.every((v, i) => v === b[i]);

// the matrix after the modifiers (shift, ctrl: pressed or not) and then one key event; shiftFlag is the event's shiftKey
function press(usage, shift, ctrl, { shiftDown, ctrlDown }) {
  const [code, plain, shifted] = USAGES[usage];
  const m = new Uint8Array(8).fill(0x1F);
  const kb = createPcKeyboard(m, { type: noop });
  const ev = (o) => ({ preventDefault: noop, repeat: false, shiftKey: false, ctrlKey: false, altKey: false, ...o });
  if (ctrlDown) kb.keyDown(ev({ key: 'Control', code: 'ControlLeft' }));
  if (shiftDown) kb.keyDown(ev({ key: 'Shift', code: 'ShiftLeft', shiftKey: true }));
  kb.keyDown(ev({ key: shift ? shifted : plain, code, shiftKey: shift, ctrlKey: ctrl }));
  return bitsOf(m);
}

// one table entry: { a, b, character }  (a and b are key codes or 0)
export function entryFor(usage, shift, ctrl) {
  if (!USAGES[usage]) return { a: 0, b: 0, character: 0 };
  // the chord alone (no modifier pressed as a key; Ctrl is pressed because the simulator looks at it) and with Shift pressed too: if they are equal, Shift adds nothing of its own (a character)
  const chord = press(usage, shift, ctrl, { shiftDown: false, ctrlDown: ctrl });
  const withShift = press(usage, shift, ctrl, { shiftDown: true, ctrlDown: ctrl });
  const keys = chord.filter((k) => !(ctrl && k.row === SS.row && k.bit === SS.bit));       // Ctrl's own SYMBOL SHIFT is the modifier's, not the key's
  if (!keys.length) return { a: 0, b: 0, character: 0 };
  if (keys.length > 2) throw new Error('usage ' + usage + ': a chord of more than two keys');
  const character = chord.length === withShift.length && chord.every((k, i) => k.row === withShift[i].row && k.bit === withShift[i].bit) ? 1 : 0;
  return { a: keyCode(keys[0]), b: keys[1] ? keyCode(keys[1]) : 0, character };
}

export function makeTable() {
  const t = new Uint16Array(TABLE_SIZE);
  for (let ctrl = 0; ctrl < 2; ctrl++) for (let shift = 0; shift < 2; shift++) for (let usage = 0; usage < 128; usage++) {
    const e = entryFor(usage, !!shift, !!ctrl);
    t[ctrl * 256 + shift * 128 + usage] = e.a | (e.character << 7) | (e.b << 8);
  }
  return t;
}

// What a keyboard frame presses: modifiers byte (bit 0 LCtrl, 1 LShift, 2 LAlt, 3 LWindows, 4 RCtrl, 5 RShift, 6 RAlt, 7 RWindows) and up to six usages; returns the 40 key bits as a Set of 'row,bit'.
export function keysFrom(table, modifiers, usages) {
  const ctrl = (modifiers & 0x11) ? 1 : 0, shift = (modifiers & 0x22) ? 1 : 0, alt = (modifiers & 0x44) ? 1 : 0, gui = (modifiers & 0x88) ? 1 : 0;
  const down = new Set(); let character = false, any = false;
  const add = (k) => down.add(k.row + ',' + k.bit);
  for (const u of usages) {
    if (!u || (u & 128)) continue;   // usage 0 is no key; 128 and above are not on the table (they would alias onto 0 to 127)
    const e = table[ctrl * 256 + shift * 128 + u];
    if (e & 0x40) { add(keyOfCode(e & 0x7F)); any = true; }
    if (e & 0x4000) add(keyOfCode((e >> 8) & 0x7F));
    if (e & 0x80) character = true;
  }
  if (ctrl) add(SS);
  if (shift && !character) add(CS);
  if (alt && !gui && !usages.some((u) => u)) { add(CS); add(SS); }
  if (gui) { add(CS); add(MATRIX_KEY['9']); }      // the Windows key is GRAPH
  return down;
}

export const tableHex = (t) => Array.from(t, (v) => v.toString(16).padStart(4, '0')).join('\n') + '\n';
export function writeTable(file = ROOT + 'out/fpga/keys.hex') { mkdirSync(dirname(file), { recursive: true }); const t = makeTable(), hi = new Uint16Array(TABLE_SIZE); hi.set(makeNewKeys()); writeFileSync(file, tableHex(t) + tableHex(hi)); return t; }
// The table for people: one row per usage the table knows, the 2068 key(s) each modifier state presses ("A+B" = a chord of two keys; "-" = none). The modifiers' own CAPS SHIFT / SYMBOL SHIFT
// are added by the machine as keysFrom says and are not in the cells. Names are the matrix's (MATRIX_KEY).
const NAME = Object.fromEntries(Object.entries(MATRIX_KEY).map(([n, k]) => [k.row + ',' + k.bit, n]));
const cell = (e) => (e & 0x40 ? NAME[((e >> 3) & 7) + ',' + (e & 7)] + (e & 0x4000 ? '+' + NAME[((e >> 11) & 7) + ',' + ((e >> 8) & 7)] : '') + (e & 0x80 ? ' (char)' : '') : '-');
export function listTable(table = makeTable()) {
  const rows = ['| usage | PC key | plain | Shift | Ctrl | Ctrl+Shift |', '|---|---|---|---|---|---|'];
  for (const u of Object.keys(USAGES).map(Number).sort((a, b) => a - b)) {
    const c = [0, 128, 256, 384].map((o) => cell(table[o + u]));
    rows.push('| 0x' + u.toString(16).toUpperCase().padStart(2, '0') + ' | ' + USAGES[u][0] + ' | ' + c.join(' | ') + ' |');
  }
  return rows.join('\n') + '\n';
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === '--list') process.stdout.write(listTable());
  else { const t = writeTable(process.argv[2]); console.log('key table: ' + t.filter((v) => v).length + ' of ' + t.length + ' entries used'); }
}
