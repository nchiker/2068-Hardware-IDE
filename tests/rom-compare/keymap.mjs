// Which REAL keys give which word or character through the stock ROM's own keyboard decoder. Matrix key names
// as in app/pc-keyboard.js MATRIX_KEY. cases/keys.mjs types every entry and has the reference ROM show the bytes
// it stored, so a wrong entry here makes a case invalid: the ROM is the judge, not the legends.
//
// Cursor modes: K (start of a statement: a letter is a keyword), L / C (letters), E (extended, one key, entered
// by CAPS SHIFT + SYMBOL SHIFT), G (graphics, CAPS SHIFT + 9 in and out).
"use strict";

export const EXTEND = ['CS', 'SS'];
export const GRAPHICS = ['CS', '9'];
export const CAPS_LOCK = ['CS', '2'];
export const EDIT = ['CS', '1'];
export const TRUE_VIDEO = ['CS', '3'];
export const INVERSE_VIDEO = ['CS', '4'];
export const LEFT = ['CS', '5'];
export const DOWN = ['CS', '6'];
export const UP = ['CS', '7'];
export const RIGHT = ['CS', '8'];
export const DELETE_KEY = ['CS', '0'];       // at a K cursor this gives the DELETE command instead
export const BREAK = ['CS', 'SPACE'];
export const ENTER = ['ENTER'];

export const LETTERS = Object.freeze([...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']);
export const DIGITS = Object.freeze([...'0123456789']);

// word -> key, by the way it is reached.
export const K_WORDS = Object.freeze({        // K cursor, the letter alone (CAPS SHIFT with it gives the same)
  NEW: 'A', BORDER: 'B', CONTINUE: 'C', DIM: 'D', REM: 'E', FOR: 'F', 'GO TO': 'G', 'GO SUB': 'H', INPUT: 'I',
  LOAD: 'J', LIST: 'K', LET: 'L', PAUSE: 'M', NEXT: 'N', POKE: 'O', PRINT: 'P', PLOT: 'Q', RUN: 'R', SAVE: 'S',
  RANDOMIZE: 'T', IF: 'U', CLS: 'V', DRAW: 'W', CLEAR: 'X', RETURN: 'Y', COPY: 'Z',
});
export const SYMBOL_WORDS = Object.freeze({   // SYMBOL SHIFT with the letter, any cursor but E and G
  STOP: 'A', NOT: 'S', STEP: 'D', TO: 'F', THEN: 'G', '<=': 'Q', '<>': 'W', '>=': 'E', OR: 'U', AND: 'Y', AT: 'I',
});
export const E_WORDS = Object.freeze({        // E cursor, the letter alone
  READ: 'A', BIN: 'B', LPRINT: 'C', DATA: 'D', TAN: 'E', SGN: 'F', ABS: 'G', SQR: 'H', CODE: 'I', VAL: 'J', LEN: 'K',
  USR: 'L', PI: 'M', 'INKEY$': 'N', PEEK: 'O', TAB: 'P', SIN: 'Q', INT: 'R', RESTORE: 'S', RND: 'T', 'CHR$': 'U',
  LLIST: 'V', COS: 'W', EXP: 'X', 'STR$': 'Y', LN: 'Z',
});
export const E_SHIFT_WORDS = Object.freeze({  // E cursor, SYMBOL SHIFT or CAPS SHIFT with the letter
  FREE: 'A', BRIGHT: 'B', PAPER: 'C', ATN: 'E', 'ON ERR': 'F', SOUND: 'G', CIRCLE: 'H', IN: 'I', 'VAL$': 'J',
  'SCREEN$': 'K', ATTR: 'L', INVERSE: 'M', OVER: 'N', OUT: 'O', RESET: 'P', ASN: 'Q', VERIFY: 'R', STICK: 'S',
  MERGE: 'T', FLASH: 'V', ACS: 'W', INK: 'X', BEEP: 'Z',
});
export const E_DIGIT_WORDS = Object.freeze({  // E cursor, SYMBOL SHIFT with the digit (CAPS SHIFT gives colours)
  'DEF FN': '1', FN: '2', LINE: '3', 'OPEN #': '4', 'CLOSE #': '5', MOVE: '6', ERASE: '7', POINT: '8', CAT: '9',
  FORMAT: '0',
});

const entries = (table, mode, chords) => Object.entries(table).map(([word, key]) => [word, { mode, chords: chords(key) }]);

// All 97 words -> { mode, chords }. mode says which cursor the first chord needs.
export const KEYWORD_KEYS = Object.freeze(Object.fromEntries([
  ...entries(K_WORDS, 'K', (k) => [[k]]),
  ...entries(SYMBOL_WORDS, 'any', (k) => [['SS', k]]),
  ...entries(E_WORDS, 'any', (k) => [EXTEND, [k]]),
  ...entries(E_SHIFT_WORDS, 'any', (k) => [EXTEND, ['SS', k]]),
  ...entries(E_DIGIT_WORDS, 'any', (k) => [EXTEND, ['SS', k]]),
  ['DELETE', { mode: 'K', chords: [DELETE_KEY] }],
]));

// Characters on SYMBOL SHIFT: character -> key. "`" is code 96, which the 2068's font draws as a pound sign.
export const SYMBOL_CHARS = Object.freeze({
  '!': '1', '@': '2', '#': '3', '$': '4', '%': '5', '&': '6', "'": '7', '(': '8', ')': '9', _: '0',
  '<': 'R', '>': 'T', ';': 'O', '"': 'P', '^': 'H', '-': 'J', '+': 'K', '=': 'L', ':': 'Z', '?': 'C',
  '/': 'V', '*': 'B', ',': 'N', '.': 'M', '`': 'X',
});
// Extended Mode, then SYMBOL SHIFT with a letter.
export const EXTENDED_CHARS = Object.freeze({ '[': 'Y', ']': 'U', '\\': 'D' });

// The chords that type a text: {WORD} is a keyword, other characters are typed as they are (capitals with
// CAPS SHIFT). The caller must know the cursor: a plain letter at a K cursor gives its keyword.
export function keysFor(text) {
  const out = [];
  for (const [, word, c] of text.matchAll(/\{([^}]+)\}|([\s\S])/g)) {
    if (word !== undefined) {
      if (!Object.hasOwn(KEYWORD_KEYS, word)) throw new Error(`no keys for {${word}}`);
      out.push(...KEYWORD_KEYS[word].chords);
    } else if (/^[a-z]$/.test(c)) out.push([c.toUpperCase()]);
    else if (/^[A-Z]$/.test(c)) out.push(['CS', c]);
    else if (/^[0-9]$/.test(c)) out.push([c]);
    else if (c === ' ') out.push(['SPACE']);
    else if (Object.hasOwn(SYMBOL_CHARS, c)) out.push(['SS', SYMBOL_CHARS[c]]);
    else if (Object.hasOwn(EXTENDED_CHARS, c)) out.push(EXTEND, ['SS', EXTENDED_CHARS[c]]);
    else throw new Error(`no keys for ${JSON.stringify(c)}`);
  }
  return out;
}
