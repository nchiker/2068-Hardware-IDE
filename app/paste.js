/**
 * app/paste.js: text typed into the machine key by key (the lab's Paste). No DOM: it runs in Node as it does in the page.
 *
 * Pacing is in emulated frames. The Leap ROMs (Leap V2, LeapNext) keep ONE accepted key for their editor, so a fixed
 * delay would lose keys while a line is being processed, and LeapNext also drops keys typed ahead of a command.
 * There the paste presses a key only while the ROM is waiting in its "wait for a key" loop, and holds it until the
 * interrupt's own cells say it was accepted. The loop and cells are found from the ROM's instructions, not from fixed
 * addresses. A program that never waits there (one reading INKEY$ only) holds the paste until a key cancels it.
 * Without them (the classic ROM, your own ROM) keys are timed, and wait while FLAGS says a key is not yet taken.
 */

"use strict";

import { MATRIX_KEY } from './pc-keyboard.js';

export const TIMED_HOLD = 5, TIMED_GAP = 7, TIMED_LINE_GAP = 50;    // frames: held, released, released after ENTER
const FLAGS = 0x5C3B, NEW_KEY = 0x20;                               // classic ROM: bit 5 = a key is waiting

const chord = (...names) => names.map((n) => MATRIX_KEY[n]);
// Classic ROM only: characters on SYMBOL SHIFT in Extended Mode, besides the lab's TWO_STEP ([ ] \).
const CLASSIC_EXTENDED = { '{': 'F', '}': 'G' };

/**
 * The key presses for a text. Newline is ENTER, a tab is a space.
 * @param {object} profile  one of PROFILES in pc-keyboard.js
 * @param {{without?: string, trimIndent?: boolean}} options
 *   without: characters this ROM does not have, although the profile lists them; trimIndent: drop each line's leading spaces
 * @returns {{chords: Array, skipped: string[]}}  skipped: the characters that cannot be typed, one entry each time
 */
export function pasteChords(text, profile, { without = '', trimIndent = false } = {}) {
  const chords = [], skipped = [];
  let plain = text.replace(/\r\n?/g, '\n').replace(/\t/g, ' ');
  // LeapNext's editor starts a new line with the indent of the line above, so the text's own indent would add up.
  if (trimIndent) plain = plain.replace(/^ +/gm, '');
  for (const c of plain) {
    if (without.includes(c)) skipped.push(c);
    else if (/^[a-z0-9]$/.test(c)) chords.push(chord(c.toUpperCase()));
    else if (/^[A-Z]$/.test(c)) chords.push(chord('CS', c));
    else if (c === ' ') chords.push(chord('SPACE'));
    else if (c === '\n') chords.push(chord('ENTER'));
    else if (profile.symbols[c]) chords.push(chord('SS', profile.symbols[c]));
    else if (profile.twoStep[c]) chords.push(...profile.twoStep[c]);
    else if (profile.extend && CLASSIC_EXTENDED[c]) chords.push(chord('CS', 'SS'), chord('SS', CLASSIC_EXTENDED[c]));
    else skipped.push(c);
  }
  return { chords, skipped };
}

/**
 * The Leap ROMs' blocking "wait for a key": "ld a,(nn) / or a / jr z,back" in HOME. Else null.
 * cell: the "a key is waiting" cell (nn); loop: where the loop is, so that a PC in it means the ROM wants a key now.
 */
export function keyWait(home) {
  for (let i = 0; i + 6 < home.length; i++) {
    if (home[i] === 0x3A && home[i + 3] === 0xB7 && home[i + 4] === 0x28 && home[i + 5] === 0xFA) return { cell: home[i + 1] | (home[i + 2] << 8), loop: i };
  }
  return null;
}
const LOOP_BYTES = 6;

/**
 * @param {object} machine  the machine typed into (its keyboard matrix and RAM)
 * @param {Array} chords    from pasteChords
 * @param {{cell: number, loop: number}|null} wait  from keyWait, for a Leap ROM; null: timed
 * @returns {{total: number, sent: number, step: function(): boolean}}  step: call once before each frame; true when done
 */
export function createPaste(machine, chords, wait = null) {
  const { ram } = machine.memory, { matrix, added } = machine.keyboard;
  let at = 0, frames = 0, state = 'ready', held = false;
  const paste = { total: chords.length, get sent() { return at; }, step };

  function press(keys) {
    matrix.fill(0x1F);
    added.fill(0x1F);
    for (const { row, bit } of keys) matrix[row] &= ~(1 << bit);
  }
  // The key of a chord the ROM tracks: not a shift.
  const mainKey = (keys) => keys.find((k) => k !== MATRIX_KEY.CS && k !== MATRIX_KEY.SS);
  // The cells after `cell`: the tracked key's row ($FF: none) and bit, and the debounce frames still to go.
  const accepted = (key) => ram[wait.cell + 1] === key.row && ram[wait.cell + 2] === key.bit && ram[wait.cell + 3] === 0;
  const wantsKey = () => ram[wait.cell] === 0 && ram[wait.cell + 1] === 0xFF
    && machine.cpu.state.pc >= wait.loop && machine.cpu.state.pc < wait.loop + LOOP_BYTES;

  function watched() {
    const keys = chords[at];
    if (!held) {                                    // released, the last key taken, and the ROM waiting for one
      press([]);
      if (!wantsKey()) return;
      held = true;
    }
    if (!accepted(mainKey(keys))) { press(keys); return; }
    press([]);
    held = false;
    at++;
  }

  function timed() {
    const keys = chords[at];
    if (state === 'ready') {
      if (ram[FLAGS] & NEW_KEY) { press([]); return; }
      state = 'held';
      frames = 0;
    }
    if (state === 'held') {
      if (frames++ < TIMED_HOLD) { press(keys); return; }
      state = 'gap';
      frames = 0;
    }
    press([]);
    if (++frames < (keys[0] === MATRIX_KEY.ENTER ? TIMED_LINE_GAP : TIMED_GAP)) return;
    at++;
    state = 'ready';
  }

  function step() {
    if (at >= chords.length) return true;
    if (wait === null) timed(); else watched();
    return at >= chords.length;
  }
  return paste;
}
