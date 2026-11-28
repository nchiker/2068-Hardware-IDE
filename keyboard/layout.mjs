// A DRAFT keyboard for a possible successor, draft 5.
//
// THE OWNER'S RULE: where people who type all day are used to reaching on a PC keyboard, put the TS2068
// function that corresponds. The main block is therefore the common PC "65%" layout (68 keys, standard
// widths, arrows as an inverted T), with a column of five function keys on its left (the owner liked the
// Sinclair QL's). The TS2068's keys keep their legends.
//
// 1 u = 19.05 mm, the spacing of common mechanical switches. Each added key that has a stock meaning names the
// stock keys it stands for, so the stock ROM and old software understand it. The legends of the TS2068's keys
// follow TSRun's on-screen keyboard description (TSRun by Josef Jelínek, used with permission); they have NOT
// yet been checked against a real TS2068.

// kind: 'stock' (one of the TS2068's 42), 'added' (stands for stock keys), 'function', 'spare' (not decided)
// pc: what is in this place on a PC keyboard.
const key = (kind, label, x, y, w = 1, more = {}) => ({ kind, label, rects: [{ x, y, w }], ...more });

export const MAIN = 1.25;                      // where the main block starts, right of the function keys
export const WIDTH = 16;                       // the main block's width
export const STANDARD_WIDTHS = [1, 1.25, 1.5, 1.75, 2, 2.25, 2.75, 6.25];

const LEGENDS = Object.fromEntries([
  ['1', '', '!', 'EDIT', 'DEF FN'], ['2', '', '@', 'CAPS LOCK', 'FN'], ['3', '', '#', 'TRUE VIDEO', 'LINE'],
  ['4', '', '$', 'INV VIDEO', 'OPEN #'], ['5', '', '%', '←', 'CLOSE #'], ['6', '', '&', '↓', 'MOVE'],
  ['7', '', "'", '↑', 'ERASE'], ['8', '', '(', '→', 'POINT'], ['9', '', ')', 'GRAPHICS', 'CAT'],
  ['0', '', '_', 'DELETE', 'FORMAT'],
  ['Q', 'PLOT', '<=', 'SIN', 'ASN'], ['W', 'DRAW', '<>', 'COS', 'ACS'], ['E', 'REM', '>=', 'TAN', 'ATN'],
  ['R', 'RUN', '<', 'INT', 'VERIFY'], ['T', 'RAND', '>', 'RND', 'MERGE'], ['Y', 'RETRN', 'AND', 'STR$', '['],
  ['U', 'IF', 'OR', 'CHR$', ']'], ['I', 'INPUT', 'AT', 'CODE', 'IN'], ['O', 'POKE', ';', 'PEEK', 'OUT'],
  ['P', 'PRINT', '"', 'TAB', 'RESET'],
  ['A', 'NEW', 'STOP', 'READ', 'FREE'], ['S', 'SAVE', 'NOT', 'RESTORE', 'STICK'], ['D', 'DIM', 'STEP', 'DATA', '\\'],
  ['F', 'FOR', 'TO', 'SGN', 'ON ERR'], ['G', 'GOTO', 'THEN', 'ABS', 'SOUND'], ['H', 'GOSUB', '↑', 'SQR', 'CIRCLE'],
  ['J', 'LOAD', '-', 'VAL', 'VAL$'], ['K', 'LIST', '+', 'LEN', 'SCREEN$'], ['L', 'LET', '=', 'USR', 'ATTR'],
  ['Z', 'COPY', ':', 'LN', 'BEEP'], ['X', 'CLEAR', '£', 'EXP', 'INK'], ['C', 'CONT', '?', 'LPRINT', 'PAPER'],
  ['V', 'CLS', '/', 'LLIST', 'FLASH'], ['B', 'BORDR', '*', 'BIN', 'BRIGHT'], ['N', 'NEXT', ',', 'INKEY$', 'OVER'],
  ['M', 'PAUSE', '.', 'PI', 'INVERSE'],
].map(([label, keyword, sym, ext, extSym]) => [label, { keyword, sym, ext, extSym }]));

// A row is written left to right; each key starts where the one before ends.
const stock = (label, w = 1, pc = label) => ['stock', label, w, { pc, ...LEGENDS[label] }];
const added = (label, combo, w = 1, pc = label) => ['added', label, w, { pc, combo }];
// Symbols the 2068 only reaches in two steps: Extended Mode, then SYMBOL SHIFT with a letter.
const twoStep = (label, letter, w = 1) => ['added', label, w, { pc: label, combo: ['CS', 'SS'], then: ['SS', letter] }];
const spare = (pc) => ['spare', 'spare', 1, { pc }];
const letters = (text) => [...text].map((c) => stock(c));

const ROWS = [
  [stock('BREAK', 1, 'Esc'), ...letters('1234567890'), added('-', ['SS', 'J']), added('=', ['SS', 'L']),
    added('DELETE', ['CS', '0'], 2, 'Backspace'), spare('Delete / Home')],
  [added('EDIT', ['CS', '1'], 1.5, 'Tab'), ...letters('QWERTYUIOP'), twoStep('[', 'Y'), twoStep(']', 'U'),
    twoStep('\\', 'D', 1.5), added('TRUE VIDEO', ['CS', '3'], 1, 'Page Up')],
  [added('CAPS LOCK', ['CS', '2'], 1.75, 'Caps Lock'), ...letters('ASDFGHJKL'), added(';', ['SS', 'O']),
    added('"', ['SS', 'P'], 1, "' \""), stock('ENTER', 2.25, 'Enter'), added('INV VIDEO', ['CS', '4'], 1, 'Page Down')],
  [stock('CAPS SHIFT', 2.25, 'Shift'), ...letters('ZXCVBNM'), added(',', ['SS', 'N']), added('.', ['SS', 'M']),
    added('/', ['SS', 'V']), stock('CAPS SHIFT', 1.75, 'Shift'), added('↑', ['CS', '7']), spare('End')],
  [stock('SYMBOL SHIFT', 1.25, 'Ctrl'), added('GRAPH', ['CS', '9'], 1.25, 'Windows'),
    added('EXTEND MODE', ['CS', 'SS'], 1.25, 'Alt'), stock('SPACE', 6.25, 'Space'),
    added('EXTEND MODE', ['CS', 'SS'], 1, 'Alt'), spare('Fn'), added('SYMBOL SHIFT', ['SS'], 1, 'Ctrl'),
    added('←', ['CS', '5']), added('↓', ['CS', '6']), added('→', ['CS', '8'])],
];

export const KEYS = [
  ...[1, 2, 3, 4, 5].map((n) => key('function', `F${n}`, 0, n - 1)),
  ...ROWS.flatMap((row, y) => {
    let x = MAIN;
    return row.map((spec) => {
      const [kind, label, w, more] = [spec[0], spec[1], spec[2], spec[3]];
      const made = key(kind, label, x, y, w, more);
      x += w;
      return made;
    });
  }),
];

export const UNIT_MM = 19.05;
export const size = () => {
  const rects = KEYS.flatMap((k) => k.rects);
  return { width: Math.max(...rects.map((r) => r.x + r.w)), height: Math.max(...rects.map((r) => r.y + 1)) };
};
