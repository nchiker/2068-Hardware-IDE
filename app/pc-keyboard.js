/**
 * app/pc-keyboard.js — the PC keyboard as the keyboard design in keyboard/layout.mjs has it.
 *
 * THE OWNER'S RULE: where someone who types all day reaches on a PC keyboard, they get the TS2068 function that
 * corresponds: Esc BREAK, Tab EDIT, Caps Lock CAPS LOCK, Shift CAPS SHIFT, Ctrl SYMBOL SHIFT, Alt EXTEND MODE,
 * Backspace DELETE, Page Up / Down TRUE / INVERSE VIDEO, the Windows key GRAPH, and punctuation types itself.
 *
 * Grew out of Leap IDE's src/pc-keyboard.js: a typed character (e.key) is translated to the keys that make the
 * ROM produce that character, so `(` works although the 2068 has it on SYMBOL SHIFT + 8. While Ctrl is held the
 * physical key (e.code) is used instead, with SYMBOL SHIFT, as it would be on the machine.
 *
 * Some functions need more than one press in turn ([ ] \ and the function keys' commands): those are handed to
 * `type`, which presses them one after another.
 *
 * The keys a 2068 does not have (core/keyboard.js, registers $20-$25) are known by their PLACE (e.code) alone. Their
 * stock presses go to the device's second matrix, which the machine leaves out while $24 bit 0 is set. A letter,
 * digit or space typed at such a place (AZERTY, Dvorak) is a stock key and stays one.
 */

"use strict";

// The matrix: 8 rows of 5 keys, bit 0 first (TS2068 technical manual order).
const LAYOUT = [
  ['CS', 'Z', 'X', 'C', 'V'],
  ['A', 'S', 'D', 'F', 'G'],
  ['Q', 'W', 'E', 'R', 'T'],
  ['1', '2', '3', '4', '5'],
  ['0', '9', '8', '7', '6'],
  ['P', 'O', 'I', 'U', 'Y'],
  ['ENTER', 'L', 'K', 'J', 'H'],
  ['SPACE', 'SS', 'M', 'N', 'B'],
];

const KEY = {};
LAYOUT.forEach((row, r) => row.forEach((name, bit) => { KEY[name] = { row: r, bit }; }));

export const MATRIX_KEY = KEY;

// The stock ROM: the key each character is on with SYMBOL SHIFT.
export const STOCK_SYMBOLS = {
  '!': '1', '@': '2', '#': '3', '$': '4', '%': '5', '&': '6', "'": '7', '(': '8', ')': '9', '_': '0',
  '<': 'R', '>': 'T', ';': 'O', '"': 'P', '^': 'H', '-': 'J', '+': 'K', '=': 'L', ':': 'Z', '?': 'C',
  '/': 'V', '*': 'B', ',': 'N', '.': 'M', '£': 'X',
};

const chord = (...names) => names.map((n) => KEY[n]);
const EXTEND = chord('CS', 'SS');

// PC keys with a name, and the stock keys each one holds down.
export const NAMED_KEYS = {
  Escape: chord('CS', 'SPACE'),               // BREAK
  Tab: chord('CS', '1'),                      // EDIT
  CapsLock: chord('CS', '2'),                 // CAPS LOCK
  Backspace: chord('CS', '0'),                // DELETE
  Delete: chord('CS', '0'),
  PageUp: chord('CS', '3'),                   // TRUE VIDEO
  PageDown: chord('CS', '4'),                 // INVERSE VIDEO
  Meta: chord('CS', '9'),                     // GRAPH (many desktops keep this key for themselves)
  OS: chord('CS', '9'),
  Enter: chord('ENTER'),
  ArrowLeft: chord('CS', '5'),
  ArrowDown: chord('CS', '6'),
  ArrowUp: chord('CS', '7'),
  ArrowRight: chord('CS', '8'),
};

// Symbols the 2068 reaches only through Extended Mode: first both shifts, then SYMBOL SHIFT with a letter.
export const TWO_STEP = { '[': [EXTEND, chord('SS', 'Y')], ']': [EXTEND, chord('SS', 'U')], '\\': [EXTEND, chord('SS', 'D')] };

// What the function keys type with the stock ROM at the start of a line. (A first suggestion; F5 is left to
// the browser, so the page can still be reloaded, except as createPcKeyboard's noteNewKey says.)
const QUOTE = chord('SS', 'P');
export const FUNCTION_KEYS = {
  F1: [chord('J'), QUOTE, QUOTE, chord('ENTER')],          // LOAD ""
  F2: [chord('R'), chord('ENTER')],                        // RUN
  F3: [chord('K'), chord('ENTER')],                        // LIST
  F4: [chord('S'), QUOTE],                                 // SAVE "
};

// The chords that type a text letter by letter, for a ROM that takes words in full.
export function textChords(text, symbols) {
  return [...text].map((c) => {
    if (/[a-z0-9]/.test(c)) return chord(c.toUpperCase());
    if (c === ' ') return chord('SPACE');
    if (c === '\n') return chord('ENTER');
    if (!symbols[c]) throw new Error('no key for ' + c);
    return chord('SS', symbols[c]);
  });
}

// The Leap V2 ROM's SYMBOL SHIFT characters (Leap IDE's LEAP_V2_SYMBOLS).
export const LEAP_SYMBOLS = {
  ':': 'Z', '?': 'C', '/': 'V', '<': 'R', '>': 'T', '!': '1', '@': '2', '#': '3', '$': '4', '%': '5',
  '_': '0', ')': '9', '(': '8', "'": '7', '&': '6', '"': 'P', ';': 'O', '=': 'L', '+': 'K', '-': 'J',
  '.': 'M', ',': 'N', '*': 'B',
  '^': 'H',   // LeapNext's ROM from its commit 61a38ac; the bundled ROM and Leap V2 do nothing with SYMBOL SHIFT + H
};

// LeapNext-C: Leap's characters, and the ones C needs on SYMBOL SHIFT too.
export const LEAPNEXTC_SYMBOLS = { ...LEAP_SYMBOLS, '~': 'A', '|': 'S', '\\': 'D', '{': 'F', '}': 'G', '[': 'Y', ']': 'U' };

/**
 * What the PC keys mean depends on the ROM that reads them.
 * named: PC key -> stock keys held (an empty list: the key does nothing, and the browser does not get it).
 * shifted: the same, with Shift down. extend: whether Alt presses both shifts.
 */
export const PROFILES = {
  classic: {
    symbols: STOCK_SYMBOLS, named: NAMED_KEYS, shifted: {}, twoStep: TWO_STEP, functions: FUNCTION_KEYS, extend: true,
    loadTape: FUNCTION_KEYS.F1,
    help: 'Ctrl = SYMBOL SHIFT  ·  Alt = EXTEND  ·  Tab = EDIT  ·  Esc = BREAK  ·  F1 LOAD  F2 RUN  F3 LIST  F4 SAVE',
  },
  // From the Leap V2 manual's editor keys and its ROM's key decoder. Leap takes words letter by letter, and
  // CAPS SHIFT + 1 DELETES THE LINE there, so Tab must not send it.
  leap: {
    symbols: LEAP_SYMBOLS,
    named: {
      ...Object.fromEntries(['Escape', 'Backspace', 'Delete', 'Enter', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'ArrowRight'].map((k) => [k, NAMED_KEYS[k]])),
      Insert: chord('CS', 'ENTER'),                 // insert a blank line
      Tab: [], CapsLock: [], PageUp: [], PageDown: [], Meta: [], OS: [],
    },
    shifted: { Delete: chord('CS', '1') },          // delete the whole line: asked for with two keys
    twoStep: {},
    functions: {
      F1: textChords('load ""\n', LEAP_SYMBOLS), F2: textChords('run\n', LEAP_SYMBOLS),
      F3: textChords('list\n', LEAP_SYMBOLS), F4: textChords('save "', LEAP_SYMBOLS),
    },
    extend: false,
    loadTape: textChords('load ""\n', LEAP_SYMBOLS),
    help: 'Leap: type words in full  ·  Esc = BREAK  ·  Insert = new line  ·  Shift+Delete = delete line  ·  F1 load  F2 run  F3 list  F4 save',
  },
};

// LeapNext-C's editor keys are Leap's. Its commands are LIST, NEW, RUN (compiles and runs), SAVE, LOAD and VERIFY, and its own
// F1 to F4 are RUN, LIST, SAVE and LOAD. Its ROM reads those keys itself; the sequences here only type the same words.
PROFILES.leapnextc = {
  ...PROFILES.leap,
  symbols: LEAPNEXTC_SYMBOLS,
  functions: {
    F1: textChords('run\n', LEAPNEXTC_SYMBOLS), F2: textChords('list\n', LEAPNEXTC_SYMBOLS),
    F3: textChords('save "', LEAPNEXTC_SYMBOLS), F4: textChords('load "', LEAPNEXTC_SYMBOLS),
  },
  loadTape: [],                                    // no tape at all
  help: 'C editor  ·  Esc = BREAK  ·  Insert = new line  ·  Shift+Delete = delete line  ·  F1 run  F2 list  F3 save  F4 load',
};

// PC key places -> new key number (docs/STEP_Q_PLAN.md section 4). Number-pad keys are not here: they press stock keys only.
export const NEW_KEY_CODES = {
  ArrowLeft: 0, ArrowRight: 1, ArrowUp: 2, ArrowDown: 3, F1: 4, F2: 5, F3: 6, F4: 7, F5: 8,
  Tab: 9, Backspace: 10, CapsLock: 11, PageUp: 12, PageDown: 13, MetaLeft: 14, MetaRight: 14, OSLeft: 14, OSRight: 14,
  AltLeft: 15, AltRight: 16, ControlRight: 17,
  Minus: 18, Equal: 19, BracketLeft: 20, BracketRight: 21, Backslash: 22, Semicolon: 23, Quote: 24, Comma: 25, Period: 26, Slash: 27,
};
const F5_KEY = 8;
const isMeta = (e) => NEW_KEY_CODES[e.code] === 14 || e.key === 'Meta' || e.key === 'OS';

/** The physical key without any shift: what Ctrl (SYMBOL SHIFT) combines with. */
function baseKey(e) {
  const match = /^(?:Key([A-Z])|Digit([0-9]))$/.exec(e.code);
  if (match) return chord(match[1] ?? match[2]);
  return e.code === 'Space' ? chord('SPACE') : undefined;
}

/**
 * @param {Uint8Array} keyMatrix  the machine's 8 active-low rows (bits 0-4)
 * @param {{type?: function(Array): void, profile?: object, device?: object, takesF5?: function(): boolean}} options
 *   profile: one of PROFILES; device: the machine's keyboard, for the new keys (left out: everything goes to keyMatrix);
 *   takesF5: whether F5 is the page's to take (full screen, kiosk) or the browser's; while $24 bit 0 is set it is the page's too.
 */
export function createPcKeyboard(keyMatrix, { type = () => {}, profile = PROFILES.classic, device = null, takesF5 = () => false } = {}) {
  const { symbols, named, shifted, twoStep, functions, extend } = profile;
  const held = new Map();      // e.code -> { keys, isCharacter }
  // The modifiers: the physical keys down. `spent` marks a Shift or Alt press that has been combined with
  // another key, so letting that key go does not press the shift(s) again by themselves.
  const down = { shift: new Set(), ctrl: new Set(), alt: new Set() };
  let altSpent = false;
  const newDown = new Map();   // e.code -> new key number

  function sync() {
    keyMatrix.fill(0x1F);
    const added = device?.added ?? keyMatrix;
    if (device) added.fill(0x1F);
    const press = (matrix, keys) => { for (const k of keys) matrix[k.row] &= ~(1 << k.bit); };
    const into = (code) => (code in NEW_KEY_CODES ? added : keyMatrix);
    const isNewPress = (code, entry) => code in NEW_KEY_CODES && !entry.isStock;
    let characters = false, stockCharacters = false;
    for (const [code, entry] of held) {
      press(isNewPress(code, entry) ? added : keyMatrix, entry.keys);
      characters ||= entry.isCharacter;
      stockCharacters ||= entry.isCharacter && !isNewPress(code, entry);
    }
    // A typed character brings its own shifts: adding CAPS SHIFT to "(" would make it something else.
    if (down.shift.size && !characters) press(keyMatrix, chord('CS'));
    for (const code of down.ctrl) press(into(code), chord('SS'));
    // Extend Mode is a press of both shifts by themselves.
    if (extend && !altSpent && held.size === 0) for (const code of down.alt) press(into(code), EXTEND);
    if (!device) return;
    device.quietShift = down.shift.size > 0 && characters && !stockCharacters;
    device.newKeys.fill(0);
    for (const n of newDown.values()) device.newKeys[n >> 3] |= 1 << (n & 7);
  }

  // The new key at this place goes down. F5 only when the page may have it: full screen, the kiosk, or a program
  // that has set $24 bit 0; a press already taken stays taken while it repeats, so the page is not reloaded under it.
  function noteNewKey(e) {
    const n = NEW_KEY_CODES[e.code];
    if (n === undefined) return false;
    if (n === F5_KEY && !takesF5() && !device?.quiet && !(e.repeat && newDown.has(e.code))) return false;
    newDown.set(e.code, n);
    return true;
  }

  const modifierOf = (e) => (e.key === 'Shift' ? 'shift' : e.key === 'Control' ? 'ctrl' : e.key === 'Alt' ? 'alt' : null);

  // What a key-down means, or undefined if it is not ours.
  function meaning(e) {
    // A shifted combination brings its own shifts, so a held Shift must not add to it.
    if (e.shiftKey && e.key in shifted) return { keys: shifted[e.key], isCharacter: true };
    if (e.key in named) return { keys: named[e.key], isCharacter: false };
    if (down.ctrl.size) {
      const keys = baseKey(e);
      return keys && { keys, isCharacter: false };
    }
    if (e.key === ' ') return { keys: chord('SPACE'), isCharacter: false };   // Shift + Space is BREAK
    if (e.key.length !== 1) return undefined;
    if (/^[a-zA-Z]$/.test(e.key)) {
      // CAPS SHIFT follows the Shift key, not the letter's case: with Caps Lock on, the 2068 does its own.
      const letter = e.key.toUpperCase();
      return { keys: e.shiftKey ? chord('CS', letter) : chord(letter), isCharacter: true };
    }
    if (/^[0-9]$/.test(e.key)) return { keys: chord(e.key), isCharacter: true };
    return symbols[e.key] ? { keys: chord('SS', symbols[e.key]), isCharacter: true } : undefined;
  }

  return {
    /** @param {KeyboardEvent} e */
    keyDown(e) {
      const isNew = noteNewKey(e);
      const modifier = modifierOf(e);
      if (modifier) {
        e.preventDefault();
        if (modifier === 'alt' && !down.alt.size) altSpent = false;
        down[modifier].add(e.code);
        sync();
        return;
      }
      if (down.alt.size) altSpent = true;
      const sequence = !down.ctrl.size && (twoStep[e.key] ?? functions[e.key]);
      if (sequence) {
        e.preventDefault();
        if (isNew) sync();
        if (!e.repeat && !device?.quiet) type(sequence);      // while $24 bit 0 is set, nothing is typed
        return;
      }
      const found = meaning(e);
      if (!found) {
        // A new key with no stock press: AltGraph, F5, a place whose character the 2068 does not have.
        if (!isNew) return;
        if (NEW_KEY_CODES[e.code] === F5_KEY) e.preventDefault();
        sync();
        return;
      }
      e.preventDefault();
      if (e.repeat) {                // the ROM repeats a held key itself
        if (isNew) sync();           // but a new key let go with the Windows key is held again
        return;
      }
      // keyed by physical key: its keyup releases it
      held.set(e.code, { ...found, isStock: /^[a-zA-Z0-9 ]$/.test(e.key) });
      sync();
    },
    /** @param {KeyboardEvent} e */
    keyUp(e) {
      const wasNew = newDown.delete(e.code);
      // Some desktops keep the key-up of what was pressed with the Windows key: letting that key go lets everything go.
      if (isMeta(e)) {
        e.preventDefault();
        this.releaseAll();
        return;
      }
      const modifier = modifierOf(e);
      if (modifier) {
        e.preventDefault();          // also stops Alt opening the browser's menu
        down[modifier].delete(e.code);
        sync();
        return;
      }
      if (held.delete(e.code)) {
        e.preventDefault();
        sync();
      } else if (wasNew) sync();
    },
    get holdingCtrl() { return down.ctrl.size > 0; },
    get rightCtrlOnly() { return down.ctrl.has('ControlRight') && !down.ctrl.has('ControlLeft'); },
    releaseAll() {
      held.clear();
      newDown.clear();
      for (const set of Object.values(down)) set.clear();
      sync();
    },
    /** Rebuild the matrix from the keys held (after something else pressed keys). */
    sync,
  };
}
