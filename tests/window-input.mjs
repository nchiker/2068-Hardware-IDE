// Step S2 (docs/STEP_S_PLAN.md): INPUT #n and INKEY$ #n on a window, typed with real keys; what the beam shows is read
// back as text.                                                       node tests/window-input.mjs [--show]
"use strict";
import { buildCommands } from '../rom-ext/commands-build.mjs';
import { machine, enter, run, type, chord, text, hold, release } from './commands-lib.mjs';
import { ENTER, DELETE_KEY, CAPS_LOCK, EDIT, EXTEND, GRAPHICS, TRUE_VIDEO, INVERSE_VIDEO, LEFT, RIGHT, UP, DOWN, BREAK } from './rom-compare/keymap.mjs';
import { MODES } from '../core/scld2.js';
import { SCREEN_X, SCREEN_Y, FRAME_W } from '../core/raster.js';
import { checker, homeRom } from './lib.mjs';

const { check, done } = checker();
const rom = buildCommands(homeRom).rom;
const SHOW = process.argv.includes('--show');
const STOP_KEY = ['SS', 'A'];

const GLYPHS = new Map();
for (let c = 32; c < 128; c++) {
  const g = Buffer.from(homeRom.subarray(0x3D00 + (c - 32) * 8, 0x3D00 + (c - 31) * 8));
  if (!GLYPHS.has(g.toString('hex'))) GLYPHS.set(g.toString('hex'), String.fromCharCode(c));
}
// The text the beam shows in the cells of a window [left, top, width, height], one string a row.
function seen(m, [left, top, width, height], paper = 7) {
  const video = m.added.video, mode = MODES[video.mode], frame = m.video.frame(), { rgba } = frame;
  const lineRows = frame.height > 240 ? 2 : 1, ystep = mode.height === 192 ? lineRows : 1, xstep = FRAME_W >= 640 && mode.width === 256 ? 2 : 1;
  const [r, g, b] = video.colour(paper), want = (0xFF000000 | (b << 16) | (g << 8) | r) >>> 0;
  return Array.from({ length: height }, (_, row) => {
    let s = '';
    for (let col = 0; col < width; col++) {
      const bytes = Buffer.alloc(8);
      for (let y = 0; y < 8; y++) {
        const at = SCREEN_Y * lineRows * FRAME_W + ((top + row) * 8 + y) * ystep * FRAME_W + SCREEN_X;
        for (let x = 0; x < 8; x++) if (rgba[at + ((left + col) * 8 + x) * xstep] !== want) bytes[y] |= 0x80 >> x;
      }
      s += GLYPHS.get(bytes.toString('hex')) ?? '?';
    }
    return s.trimEnd();
  });
}
const fresh = (mode = 2) => { const m = machine(rom, { memory: 'plus-128k', video: 'scld2' }); enter(m, `*mode ${mode}`); return m; };
const look = (title, m, box) => { if (SHOW) console.log(`--- ${title}\n${seen(m, box).map((l) => `|${l.padEnd(box[2])}|`).join('\n')}\n   stock screen: ${text(m)}`); };
const keys = (m, ...list) => { for (const k of list) chord(m, k); run(m, 4); };
const typed = (m, s) => { type(m, s); run(m, 4); };
const go = (m, line = '{RUN}') => { type(m, line); chord(m, ENTER); run(m, 30); };
const last = (m) => text(m).split(' | ').at(-1);
const program = (m, ...lines) => { for (const l of lines) enter(m, l, 20); enter(m, '{CLS}', 20); };
const SHOWN = '90 {PRINT} "[";a$;"]";{LEN} a$';
const W = [2, 2, 20, 6];
const win = '*window #4,2,2,20,6';

{ // The owner's line, in every mode with windows.
  for (const mode of [1, 2, 3, 4, 5, 6]) {
    const m = fresh(mode);
    enter(m, win);
    program(m, '10 {INPUT} #4;"Name? ";a$', '90 {PRINT} #4;"[";a$;"]";{LEN} a$');
    go(m);
    const waiting = seen(m, W), below = text(m);
    typed(m, 'bob');
    const typing = seen(m, W);
    look(`mode ${mode} typing`, m, W);
    keys(m, ENTER);
    run(m, 20);
    check(`mode ${mode}: the prompt and the cursor in the window, nothing on the stock screen`, waiting[0] === 'Name? _' && below === '', `${waiting[0]} / ${below}`);
    const after = seen(m, W);
    check(`mode ${mode}: the typing in the window; after ENTER no cursor, a new line, and a$ is "bob"`, typing[0] === 'Name? bob_' && after[0] === 'Name? bob' && after[1] === '[bob]3'
      && after.slice(2).join('') === '', `${typing[0]} / ${after.join('/')}`);
  }
}
{ // DELETE, also back past the start; keys that must not reach the line.
  const m = fresh();
  enter(m, win);
  program(m, '10 {INPUT} #4;"N? ";a$', SHOWN);
  go(m);
  typed(m, 'bx');
  keys(m, DELETE_KEY);
  const after = seen(m, W)[0];
  keys(m, DELETE_KEY, DELETE_KEY, DELETE_KEY, DELETE_KEY);
  const empty = seen(m, W)[0];
  typed(m, 'ab');
  keys(m, EDIT, LEFT, RIGHT, UP, DOWN, EXTEND, GRAPHICS, TRUE_VIDEO, INVERSE_VIDEO, ['SS', 'Y'], ['SS', 'Q'], STOP_KEY, ['SS', 'P']);
  typed(m, 'c');
  const line = seen(m, W)[0];
  keys(m, ENTER);
  run(m, 20);
  check('DELETE erases on screen; at the start it does nothing', after === 'N? b_' && empty === 'N? _', `${after} / ${empty}`);
  check('cursor keys, EDIT, EXTEND, GRAPHICS, video keys, keywords, STOP after text and a quote: not taken', line === 'N? abc_' && text(m).includes('[abc]3'), `${line} / ${text(m)}`);
}
{ // CAPS LOCK, BREAK (a space, as stock).
  const m = fresh();
  enter(m, win);
  program(m, '10 {INPUT} #4;a$', SHOWN);
  go(m);
  keys(m, CAPS_LOCK);
  typed(m, 'ab');
  keys(m, CAPS_LOCK);
  typed(m, 'c');
  keys(m, BREAK);
  typed(m, 'd');
  const line = seen(m, W)[0];
  keys(m, ENTER);
  run(m, 20);
  check('CAPS LOCK toggles; CAPS SHIFT + SPACE types a space', line === 'ABc d_' && text(m).includes('[ABc d]5'), `${line} / ${text(m)}`);
}
{ // Numbers, LINE, STOP, a bad number.
  const m = fresh();
  enter(m, win);
  program(m, '10 {INPUT} #4;"n=";n', '20 {PRINT} n*2');
  go(m);
  typed(m, '21');
  keys(m, ENTER);
  run(m, 20);
  check('INPUT #4 of a number', seen(m, W)[0] === 'n=21' && text(m).includes('42'), `${seen(m, W)} / ${text(m)}`);
  go(m);
  typed(m, '2+');
  keys(m, ENTER);
  run(m, 20);
  check('a bad number reports (no retype)', /^C Nonsense/.test(last(m)), text(m));
  go(m);
  keys(m, STOP_KEY);
  run(m, 20);
  check('STOP on an empty number line: H, the cursor gone', /^H STOP/.test(last(m)) && !seen(m, W).join().includes('_'), `${text(m)} ${seen(m, W)}`);
  enter(m, '{NEW}', 100); keys(m, ENTER); run(m, 20);
  enter(m, '*mode 2'); enter(m, win);
  program(m, '10 {INPUT} #4;{LINE} a$', SHOWN);
  go(m);
  typed(m, 'say "hi"');
  const line = seen(m, W)[0];
  keys(m, ENTER);
  run(m, 20);
  check('LINE takes quote marks', line === 'say "hi"_' && text(m).includes('[say "hi"]8'), `${line} / ${text(m)}`);
  go(m);
  keys(m, DELETE_KEY, STOP_KEY);
  run(m, 20);
  check('DELETE then STOP on an empty LINE: H', /^H STOP/.test(last(m)), text(m));
  program(m, '10 {INPUT} #4;a$');
  go(m);
  keys(m, STOP_KEY);
  run(m, 20);
  check('STOP on an empty string line: H', /^H STOP/.test(last(m)), text(m));
}
{ // Across the wrap and after the window has scrolled.
  const m = fresh(), box = [3, 3, 8, 3];
  enter(m, '*window #4,3,3,8,3');
  program(m, '10 {INPUT} #4;a$', SHOWN);
  go(m);
  typed(m, 'abcdefg');
  const last7 = seen(m, box).join('/');
  typed(m, 'hij');
  const wrapped = seen(m, box).join('/');
  keys(m, DELETE_KEY, DELETE_KEY, DELETE_KEY, DELETE_KEY);
  const back = seen(m, box).join('/');
  typed(m, 'GHIJKLMNOPQRSTUVWXY');
  const scrolled = seen(m, box).join('/');
  look('scrolled', m, box);
  for (let i = 0; i < 12; i++) chord(m, DELETE_KEY);
  run(m, 4);
  const erased = seen(m, box).join('/');
  typed(m, 'z');
  keys(m, ENTER);
  run(m, 20);
  check('the cursor in the last cell', last7 === 'abcdefg_//', last7);
  check('typing past the edge goes on the next row, DELETE goes back over it', wrapped === 'abcdefgh/ij_/' && back === 'abcdef_//', `${wrapped} ${back}`);
  check('after a scroll DELETE still erases what is on view', scrolled === 'IJKLMNOP/QRSTUVWX/Y_' && erased === 'IJKLM_//', `${scrolled} | ${erased}`);
  check('... and the string is right (what scrolled off is still in it)', text(m).includes('[abcdefGHIJKLMz]14'), text(m));
}
{ // Two windows and a file beside them; INPUT with two items; a PRINT that left a colour code waiting.
  const m = fresh(), A = [0, 0, 10, 3], B = [12, 0, 10, 3];
  enter(m, '*window #4,0,0,10,3'); enter(m, '*window #5,12,0,10,3');
  program(m, '10 {OPEN #}6,"c:+f": {PRINT} #4;{CHR$} 16;', '20 {INPUT} #4;a$;#5;b$', '30 {PRINT} #6;a$;b$: {CLOSE #}6: {PRINT} a$;"+";b$');
  go(m);
  typed(m, 'left');
  keys(m, ENTER);
  typed(m, 'right');
  const both = [seen(m, A)[0], seen(m, B)[0]].join('/');
  keys(m, ENTER);
  run(m, 40);
  check('two windows take their own typing, with a file open beside them', both === 'left/right_' && text(m).includes('left+right') && /^0 OK/.test(last(m)), `${both} / ${text(m)}`);
}
{ // INKEY$ #4: the key, nothing shown; also after ON ERR trapped STOP inside INPUT #.
  const m = fresh();
  enter(m, win);
  program(m, '10 {PRINT} "[";{INKEY$} #4;"]"', '20 {LET} k$={INKEY$} #4: {IF} k$="" {THEN} {GO TO} 20', '30 {PRINT} {CODE} k$');
  go(m);
  check('INKEY$ #4 with no key: ""', text(m).startsWith('[]'), text(m));
  keys(m, ['Q']);
  run(m, 20);
  check('INKEY$ #4 gives the key and shows nothing in the window', text(m).includes('113') && seen(m, W).join('') === '', `${text(m)} ${seen(m, W)}`);
  enter(m, '{NEW}', 100); keys(m, ENTER); run(m, 20);
  enter(m, '*mode 2'); enter(m, win);
  program(m, '5 {ON ERR} {GO TO} 100', '10 {INPUT} #4;a$', '100 {ON ERR} {RESET} : {LET} k$={INKEY$} #4: {IF} k$="" {THEN} {GO TO} 100', '110 {PRINT} "key ";k$');
  go(m);
  keys(m, STOP_KEY);
  run(m, 20);
  keys(m, ['W']);
  run(m, 30);
  check('after ON ERR trapped STOP in INPUT #, INKEY$ #4 shows nothing', text(m).includes('key w') && seen(m, W).join('') === '', `${text(m)} ${seen(m, W)}`);
}
{ // MOVE: a window is no source.
  const m = fresh();
  enter(m, win);
  enter(m, '{OPEN #}5,"c:x"'); enter(m, '{PRINT} #5;"from a file"'); enter(m, '{CLOSE #}5');
  let s = enter(m, '{MOVE} #4 {TO} #2');
  check('MOVE #4 TO #2: J', /J Invalid I\/O device/.test(s), s);
  s = enter(m, '{MOVE} #4 {TO} "c:y"');
  check('MOVE #4 TO "c:y": J', /J Invalid I\/O device/.test(s), s);
  s = enter(m, '{MOVE} "c:x" {TO} #4');
  check('MOVE "c:x" TO #4 still prints in the window', /0 OK/.test(s) && seen(m, W)[0] === 'from a file', `${s} ${seen(m, W)}`);
}
done();
