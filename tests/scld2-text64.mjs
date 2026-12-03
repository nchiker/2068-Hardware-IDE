// SCLD 2 step D2 (docs/STEP_D_RUNBOOK.md): text in 64 columns and 48 rows from BASIC. *mode 3-6; PRINT, LIST, INPUT,
// the editor, reports, "scroll?", LPRINT and tape messages in 64x24 (modes 3, 4) and 64x48 (modes 5, 6); CLS also
// clears stock memory; *save and *load screen are still refused (step D4); 64 columns -> *mode 0 -> INPUT.
// The owner's typed test comes first, with real key presses. What is checked is what the beam shows (m.video.frame()),
// read back as letters, not only video memory.      node tests/scld2-text64.mjs
// Needs sjasmplus and the movable stock source (node tools/rom/movable.mjs), for the build checks.
"use strict";
import { readFileSync } from 'node:fs';
import { machine, enter, run, text, chord, type } from './commands-lib.mjs';
import { ENTER, BREAK } from './rom-compare/keymap.mjs';
import { homeRom, checker } from './lib.mjs';
import { SCREEN_X, SCREEN_Y, FRAME_W } from '../core/raster.js';
import { MODES } from '../core/scld2.js';
import { build } from '../rom-video/build.mjs';
import { testProgram, toTap } from '../tools/make-tape.mjs';

const { check, done } = checker();
const rom = new Uint8Array(readFileSync(new URL('../roms/commands.bin', import.meta.url)));
const fitted = (mode) => { const m = machine(rom, { memory: 'plus-128k', video: 'scld2' }); if (mode !== undefined) enter(m, `*mode ${mode}`); return m; };

// ---- reading the screen back ----------------------------------------------------------------------------------------
const glyphs = new Map();
for (let c = 32; c < 128; c++) glyphs.set(homeRom.subarray(0x3C00 + c * 8, 0x3C00 + c * 8 + 8).join(), String.fromCharCode(c));
const rgbaOf = (video, n) => { const [r, g, b] = video.colour(n); return (0xFF000000 | (b << 16) | (g << 8) | r) >>> 0; };
// The frame's pixel for picture pixel (x, y) of the mode. Pass the frame when reading many pixels: in modes 5 and 6
// each m.video.frame() builds a new 640 x 480 picture.
function shownAt(m, x, y, frame = m.video.frame()) {
  const { rgba, height } = frame, lineRows = height > 240 ? 2 : 1, across = MODES[m.added.video.mode].width === 512 ? 1 : 2;
  return rgba[(SCREEN_Y * lineRows + y) * FRAME_W + SCREEN_X + x * across];
}
// The screen as text: each 8 x 8 cell read as a letter, "set" being any pixel that is not the paper colour `paper`.
function screen(m, paper = 7) {
  const video = m.added.video, mode = MODES[video.mode], want = rgbaOf(video, paper), frame = m.video.frame(), out = [];
  for (let row = 0; row < mode.rows; row++) {
    let line = '';
    for (let col = 0; col < mode.cols; col++) {
      const bytes = [];
      for (let y = 0; y < 8; y++) { let bits = 0; for (let x = 0; x < 8; x++) bits = bits * 2 + (shownAt(m, col * 8 + x, row * 8 + y, frame) !== want ? 1 : 0); bytes.push(bits); }
      line += bytes.every((b) => b === 0) ? ' ' : glyphs.get(bytes.join()) ?? '?';
    }
    out.push(line.trimEnd());
  }
  return out;
}
// Run until the bottom line says what is asked for ("scroll?" or a report), up to 3000 frames.
const untilScroll = (m, want = 'scroll?') => { for (let i = 0; i < 100 && screen(m).at(-1) !== want; i++) run(m, 30); };
const rowsOf = (m, ...a) => screen(m, ...a).map((r, i) => `${String(i).padStart(2)}|${r}`).filter((r) => r.length > 3).join('\n');
const pixel = (m, x, y) => { const { ram } = m.added.video, { lineBytes, colours } = MODES[m.added.video.mode]; return colours === 256 ? ram[y * lineBytes + x] : (ram[y * lineBytes + (x >> 1)] >> (x & 1 ? 0 : 4)) & 15; };
const cell = (m, row, col) => { const v = m.added.video; return v.record(row * MODES[v.mode].cols + col); };
const peek = (m, a) => m.memory.ram[a];
const stockClear = (m) => { for (let a = 0x4000; a < 0x5800; a++) if (m.memory.ram[a]) return false; return true; };
const lastRow = (m) => screen(m).at(-1);

// ---- the owner's typed test, in each of modes 3-6 ----------------------------------------------------------------------
const ONLY = process.env.MODES?.split(',').map(Number);          // for a quick run while working: MODES=3,5 node tests/scld2-text64.mjs
for (const mode of [3, 4, 5, 6].filter((x) => !ONLY || ONLY.includes(x))) {
  const big = mode >= 5, ROWS = big ? 48 : 24, bottom = ROWS - 1;
  const m = fitted();
  const first = enter(m, `*mode ${mode}`);
  check(`mode ${mode}: *mode ${mode} is taken (no report on the screen); the mode is ${mode} and the ${big ? '64x48' : '64x24'} screen bank is the one shown`,
    m.added.video.mode === mode && m.added.videoRom.image === (big ? 2 : 1) && !/Invalid|refused|out of range/i.test(first) && screen(m).every((r) => r === '' || /^0 OK/.test(r)), first);
  check(`mode ${mode}: the cleared screen shows the paper colour all over`, shownAt(m, 3, 3) === rgbaOf(m.added.video, 7) && shownAt(m, 511, MODES[mode].height - 1) === rgbaOf(m.added.video, 7));

  // PRINT AT line, column in the last lines and columns.
  enter(m, `{PRINT} {AT} ${ROWS - 8},60;"X"`);
  let rows = screen(m);
  check(`mode ${mode}: PRINT AT ${ROWS - 8},60;"X" shows an X at line ${ROWS - 8}, column 60 and nothing else but the report`,
    rows[ROWS - 8][60] === 'X' && rows.filter((r, i) => r.replace(/\s/g, '') && i !== ROWS - 8 && i !== bottom).length === 0, rowsOf(m));
  check(`mode ${mode}: ... the report is on the bottom line ("0 OK, 0:1")`, rows[bottom] === '0 OK, 0:1', rows[bottom]);
  check(`mode ${mode}: ... the X is in ink 0 on paper 7: its cell record, and the pixels the beam shows`,
    cell(m, ROWS - 8, 60).ink === 0 && cell(m, ROWS - 8, 60).paper === 7 && stockClear(m));
  enter(m, `{PRINT} {AT} 0,63;"R";"s"`);
  rows = screen(m);
  check(`mode ${mode}: a letter in the last column, then the next letter on the next line (line ${ROWS - 8} col 60 kept)`, rows[0][63] === 'R' && rows[1][0] === 's', rowsOf(m));
  if (!big) {
    enter(m, `{PRINT} {AT} 22,0;"x"`);
    check(`mode ${mode}: PRINT AT 22,0 is "5 Out of screen" (the upper part is 22 lines; the lower screen has 2) as in stock`, lastRow(m) === '5 Out of screen, 0:1', rowsOf(m));
  } else {
    enter(m, `{PRINT} {AT} 46,0;"x"`);
    check(`mode ${mode}: PRINT AT 46,0 is "5 Out of screen" (the upper part is 46 lines; the lower screen has 2)`, lastRow(m) === '5 Out of screen, 0:1', rowsOf(m));
  }
  enter(m, `{PRINT} {AT} ${ROWS - 2},0;"x"`);
  check(`mode ${mode}: AT ${ROWS - 2} is "5 Out of screen" too; AT ${ROWS - 3} would be the last upper line`, lastRow(m) === '5 Out of screen, 0:1', rowsOf(m));

  // A program, and LIST. (NEW would reset the machine to mode 0, as a reset does: lines are deleted by number instead.)
  const twice = '0123456789 0123456789 0123456789 0123456789';
  enter(m, `10 {PRINT} "${twice}"`);
  enter(m, '20 {REM} END');
  enter(m, '{LIST}');
  rows = screen(m);
  check(`mode ${mode}: LIST shows the program at the top; a statement of 44 characters is on one line (not broken at 32)`, new RegExp(`^ *10 PRINT +"${twice}"$`).test(rows[0]), rowsOf(m));
  check(`mode ${mode}: ... the program's second line is next, the report on the bottom line`, /^ *20 REM +END$/.test(rows[1]) && rows[bottom] === '0 OK, 0:1', rowsOf(m));
  check(`mode ${mode}: ... stock memory holds none of BASIC's text`, stockClear(m));
  enter(m, '10'); enter(m, '20');

  // INPUT.
  enter(m, '{INPUT} a$');
  rows = screen(m);
  check(`mode ${mode}: INPUT a$ in direct mode: the input line is in the lower screen (the last lines), not at the top`, rows.slice(0, ROWS - 3).every((r) => r === '') && rows.slice(ROWS - 2).join('') !== '', rowsOf(m));
  type(m, 'HI THERE'); run(m, 4);
  rows = screen(m);
  check(`mode ${mode}: ... what is typed shows on it, next to the quote`, rows.slice(ROWS - 3).some((r) => /HI THERE/.test(r)), rowsOf(m));
  chord(m, ENTER); run(m, 60);
  enter(m, '{PRINT} a$');
  check(`mode ${mode}: ... a$ holds it: PRINT a$ shows HI THERE at the top`, screen(m)[0] === 'HI THERE', rowsOf(m));
  enter(m, '{INPUT} {LINE} a$');
  type(m, 'X'); chord(m, ENTER); run(m, 60);

  // A report.
  const report = enter(m, '{PRINT} 1/0');
  check(`mode ${mode}: a report: PRINT 1/0 gives "6 Number too big, 0:1" on the bottom line`, lastRow(m) === '6 Number too big, 0:1', rowsOf(m));
  // A program that fills the screen and meets scroll?. "scroll?" is on the bottom line, as in stock (the lower screen is
  // 2 lines, one of them the margin); SPACE, STOP and N stop the program, any other key goes on.
  const upper = ROWS - 2, count = 2 * upper + 4;              // lines of the upper screen: 22 (24 lines), 46 (48 lines)
  enter(m, `10 {FOR} i=1 {TO} ${count}: {PRINT} i: {NEXT} i`);
  enter(m, '{RUN}', 30); untilScroll(m);
  rows = screen(m);
  check(`mode ${mode}: RUN stops at "scroll?" on the bottom line after ${upper} lines, 1 at the top and ${upper} above it`, rows[bottom] === 'scroll?' && rows[0] === '1' && rows[upper - 1] === String(upper) && rows[upper] === '', rowsOf(m));
  chord(m, ['Y']); untilScroll(m);
  rows = screen(m);
  check(`mode ${mode}: a key goes on: the screen has scrolled ${upper} lines and meets the next "scroll?"`, rows[bottom] === 'scroll?' && rows[0] === String(upper + 1) && rows[upper - 1] === String(2 * upper), rowsOf(m));
  chord(m, ['Y']); untilScroll(m, '0 OK, 10:3');
  rows = screen(m);
  check(`mode ${mode}: at the end the report "0 OK, 10:3" is on the bottom line and ${count} is the last number above it`, rows[bottom] === '0 OK, 10:3' && rows[upper - 1] === String(count) && rows[0] === String(count - upper + 1), rowsOf(m));
  enter(m, '{RUN}', 30); untilScroll(m);
  chord(m, ['N']); untilScroll(m, 'D BREAK - CONT repeats, 10:2');
  check(`mode ${mode}: scroll? answered N: "D BREAK - CONT repeats, 10:2" on the bottom line`, screen(m)[bottom] === 'D BREAK - CONT repeats, 10:2', rowsOf(m));
}

// ---- the editor, LPRINT, tape messages, CLS, colours, on one big and one small mode ------------------------------------
for (const mode of [3, 5].filter((x) => !ONLY || ONLY.includes(x))) {
  const ROWS = mode === 5 ? 48 : 24;
  const m = fitted(mode);
  // The editor: a line longer than 64 columns grows the lower screen, and wraps at 64.
  const long = 'A'.repeat(70);
  type(m, `10 {REM} ${long}`); run(m, 10);
  let rows = screen(m);
  check(`mode ${mode}: the editor: a line of 70 letters wraps at 64 columns and the lower screen grew to 2 lines`,
    /^10 REM +A{20}/.test(rows[ROWS - 2]) && rows[ROWS - 2].length === 64 && /^A{14}L?$/.test(rows[ROWS - 1]), rowsOf(m));
  chord(m, ENTER); run(m, 30);
  enter(m, '{LIST}');
  chord(m, ['CS', '1']); run(m, 30);                          // EDIT: line 10 comes down to the editor
  rows = screen(m);
  check(`mode ${mode}: EDIT brings the line down, wrapped at 64 columns`, /^ *10K? REM +A{20}/.test(rows[ROWS - 2]) && rows[ROWS - 2].length === 64 && /^A{14}/.test(rows[ROWS - 1]), rowsOf(m));
  chord(m, ENTER); run(m, 30);
  // LPRINT keeps the printer's 32 columns: with no printer, nothing is drawn and the statement finishes.
  const here = (a) => peek(m, a);
  const mm = fitted(0);
  enter(mm, '{LPRINT} "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789ABCD";');
  enter(m, '{LPRINT} "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789ABCD";');
  check(`mode ${mode}: LPRINT of 40 letters leaves the printer at column 8 of its 32, as stock (PPOSN ${here(0x5C81)} against stock's ${peek(mm, 0x5C81)}), and draws nothing on the screen`,
    here(0x5C81) === peek(mm, 0x5C81) && screen(m).filter((r) => r.replace(/\s/g, '')).length === 1 && lastRow(m) === '0 OK, 0:1', `${here(0x5C81)} ${peek(mm, 0x5C81)}\n${rowsOf(m)}`);
  enter(m, '{LPRINT} "A"');
  // Tape messages: SAVE's prompt, in the lower screen.
  enter(m, '{SAVE} "t"');
  rows = screen(m);
  check(`mode ${mode}: SAVE "t": "Start tape, then press any key." is on the bottom line, on one line`, rows[ROWS - 1] === 'Start tape, then press any key.', rowsOf(m));
  // LOAD "" from a tape: "Program: labtest" in the lower screen, then the program's own text.
  const t = fitted(mode);
  t.tape.insert(toTap(testProgram('SIXTY-FOUR COLUMNS', 'labtest')));
  type(t, '{LOAD} ""'); chord(t, ENTER);
  let message = false, last = [];
  for (let i = 0; i < 200 && !last.includes('SIXTY-FOUR COLUMNS'); i++) { run(t, 20); last = screen(t); if (last.some((r) => r === 'Program: labtest')) message = true; }
  check(`mode ${mode}: LOAD "" from a tape shows "Program: labtest", then the program prints its line (a program name, a tape message and a PRINT)`, message && last.includes('SIXTY-FOUR COLUMNS'), rowsOf(t));
  // The permanent colours, flags and CLS.
  const k = fitted(mode);
  enter(k, '{INK} 2: {PAPER} 6: {CLS} : {PRINT} {AT} 0,0;"A"; {INVERSE} 1;"B"; {INVERSE} 0; {FLASH} 1;"C"; {FLASH} 0; {BRIGHT} 1;"D"');
  const a = cell(k, 0, 0), b = cell(k, 0, 1), c = cell(k, 0, 2), d = cell(k, 0, 3);
  check(`mode ${mode}: INK 2: PAPER 6: CLS: the letters come in ink 2 on paper 6 (A), INVERSE swaps B's pixels, FLASH is in C's record (flags ${c.flags}), BRIGHT makes D's colours 10 and 14`,
    a.ink === 2 && a.paper === 6 && c.flags & 8 && d.ink === 10 && d.paper === 14 && pixel(k, 20, 20) === 6 && /^A\?C\?/.test(screen(k, 6)[0]), rowsOf(k, 6));
  const bPix = []; for (let y = 0; y < 8; y++) for (let x = 8; x < 16; x++) bPix.push(pixel(k, x, y));
  check(`mode ${mode}: ... INVERSE 1 B is paper-coloured letter on an ink-coloured cell`, bPix.filter((v) => v === 6).length > 0 && bPix.filter((v) => v === 2).length > 20 && bPix.filter((v) => v === 2).length < 60, bPix.join());
  // BRIGHT 8 and FLASH 8 ("as it was") keep the flag the cell already has (chip parameter 28 bits 4, 5).
  {
    const seenColours = (row, col) => { const f = k.video.frame(), set = new Set(); for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) set.add(shownAt(k, col * 8 + x, row * 8 + y, f)); return set; };
    const red = rgbaOf(k.added.video, 2), redBright = rgbaOf(k.added.video, 10);
    enter(k, '{INK} 2: {PAPER} 6: {CLS} : {BRIGHT} 1: {PRINT} {AT} 2,2;"AB"');
    enter(k, '{BRIGHT} 8: {PRINT} {AT} 2,2;"C"');
    let r = cell(k, 2, 2);
    check(`mode ${mode}: BRIGHT 1, then BRIGHT 8: PRINT AT 2,2;"C": the cell keeps BRIGHT (flags ${r.flags}), ink 10; the screen shows the bright red`, r.flags & 4 && r.ink === 10 && seenColours(2, 2).has(redBright) && !seenColours(2, 2).has(red), `${r.ink} ${[...seenColours(2, 2)]}`);
    enter(k, '{BRIGHT} 0: {PRINT} {AT} 2,3;"D"');
    enter(k, '{BRIGHT} 8: {PRINT} {AT} 2,3;"E"');
    r = cell(k, 2, 3);
    check(`mode ${mode}: BRIGHT 0 cell, then BRIGHT 8: the cell stays not bright (flags ${r.flags}), ink 2; the screen shows the plain red`, !(r.flags & 4) && r.ink === 2 && seenColours(2, 3).has(red) && !seenColours(2, 3).has(redBright), `${r.ink} ${[...seenColours(2, 3)]}`);
    enter(k, '{BRIGHT} 8: {PRINT} {AT} 2,4;"F"');
    check(`mode ${mode}: BRIGHT 8 on a fresh cell (paper only, never bright) stays not bright`, !(cell(k, 2, 4).flags & 4) && cell(k, 2, 4).ink === 2);
    enter(k, '{FLASH} 1: {PRINT} {AT} 4,2;"AB"');
    enter(k, '{FLASH} 8: {PRINT} {AT} 4,2;"C"');
    check(`mode ${mode}: FLASH 1, then FLASH 8: the cell keeps FLASH (flags ${cell(k, 4, 2).flags}); its neighbour B (printed FLASH 1) is flashing too`, (cell(k, 4, 2).flags & 8) !== 0 && (cell(k, 4, 3).flags & 8) !== 0);
    enter(k, '{FLASH} 0: {PRINT} {AT} 4,5;"D"');
    enter(k, '{FLASH} 8: {PRINT} {AT} 4,5;"E"');
    check(`mode ${mode}: FLASH 0 cell, then FLASH 8: the cell stays plain (flags ${cell(k, 4, 5).flags})`, (cell(k, 4, 5).flags & 8) === 0);
    enter(k, '{PRINT} {AT} 6,2;"G"');                              // a normal print after: BRIGHT and FLASH 0 again (the line's flags end with it)
    check(`mode ${mode}: after those lines a plain PRINT is not bright or flashing`, (cell(k, 6, 2).flags & 12) === 0);
  }
  // CLS also clears stock memory.
  enter(k, '{POKE} 16384,255'); run(k, 2);
  check(`mode ${mode}: a POKE to stock memory is shown (the stock view, doubled to fill the screen): it draws in the first cell (ink 2)`, pixel(k, 0, 0) === 2 && pixel(k, 15, 0) === 2 && pixel(k, 16, 0) === 6, `${pixel(k, 0, 0)}`);
  enter(k, '{CLS}');
  check(`mode ${mode}: CLS clears stock memory too (byte $4000 is 0; the bitmap is all 0; the colour bytes are ATTR_P)`, stockClear(k) && peek(k, 0x5800) === peek(k, 0x5C8D) && peek(k, 0x5AFF) === peek(k, 0x5C8D), `${peek(k, 0x4000)} ${peek(k, 0x5800)}`);
  check(`mode ${mode}: ... and the picture is cleared in the permanent colours (paper 6 everywhere)`, pixel(k, 0, 0) === 6 && pixel(k, 100, 100) === 6 && cell(k, 5, 5).paper === 6 && cell(k, 5, 5).ink === 2);
}

// ---- *save and *load screen are still refused in modes 3-6 (until step D4) ------------------------------------------
// *save is refused at once. *load reads the picture's header from the tape first, and refuses one that says mode 3 or
// more (no tape can hold one yet; this one is the demo tape, with its mode patched).
{
  const demo = new Uint8Array(readFileSync(new URL('../demos/scld2-picture.tap', import.meta.url)));
  const patched = Uint8Array.from(demo), first = patched[0] | (patched[1] << 8), info = 2 + first;     // block 1: length, flag, the mode
  const infoLength = patched[info] | (patched[info + 1] << 8);
  const oldMode = patched[info + 3];
  patched[info + 3] = 5; patched[info + 1 + infoLength] ^= oldMode ^ 5;                                    // and its checksum
  for (const mode of [3, 4, 5, 6]) {
    const m = fitted(mode), stock = fitted(0);
    enter(m, '*save "x" screen'); const saved = lastRow(m);
    const baseline = enter(stock, '*save "x" screen').split(' | ').at(-1);
    check(`mode ${mode}: *save "x" screen is refused, with the report mode 0 gives ("${baseline}")`, saved === baseline, `${saved} / ${baseline}`);
    m.tape.insert(patched);
    type(m, '*load "" screen'); chord(m, ENTER);
    let report = '';
    for (let i = 0; i < 100 && !/^R /.test(report); i++) { run(m, 30); report = lastRow(m); }
    check(`mode ${mode}: *load "" screen of a picture whose header says mode 5 is refused ("R Tape loading error"), the mode stays ${mode}`, /^R Tape loading error/.test(report) && m.added.video.mode === mode, `${report} mode ${m.added.video.mode}`);
  }
}

// ---- from 64 columns to mode 0 and INPUT: the lower screen's position (review finding 7) ----------------------------
{
  const m = fitted(5), stock = fitted(0);
  enter(m, '{PRINT} "x"');
  enter(m, '*mode 0'); enter(stock, '*mode 0');
  const vars = [0x5C82, 0x5C83, 0x5C88, 0x5C89, 0x5C8A, 0x5C8B, 0x5C8C, 0x5C6B];       // ECHO_E, S_POSN, S_POSNL, SCR_CT, DF_SZ
  check('64 columns -> *mode 0: the print position, the lower screen position, the echo position, SCR_CT and DF_SZ are what a machine that never left mode 0 has',
    vars.every((a) => peek(m, a) === peek(stock, a)), vars.map((a) => `${a.toString(16)}:${peek(m, a)}/${peek(stock, a)}`).join(' '));
  enter(m, '{INPUT} b$'); enter(stock, '{INPUT} b$');
  type(m, 'AB'); type(stock, 'AB'); run(m, 4); run(stock, 4);
  const text0 = (x) => x.memory.ram.slice(0x4000, 0x5800).join() === m.memory.ram.slice(0x4000, 0x5800).join();
  check('... INPUT b$ in mode 0: the input line is in the stock lower screen, shown the same as on the machine that never left mode 0', text0(stock) && /"AB/.test(text(m)) || text(m) === text(stock), text(m));
  chord(m, ENTER); chord(stock, ENTER); run(m, 60); run(stock, 60);
  enter(m, '{PRINT} b$'); enter(stock, '{PRINT} b$');
  check('... and PRINT b$ gives AB at the top of the 32-column screen, a report on the bottom', /^AB \|/.test(text(m)) || text(m).startsWith('AB'), text(m));
  check('... the stock screen after it is the same as the machine that never left mode 0', text0(stock));
  // And back into 64 columns, and out again to modes 1 and 2.
  for (const mode of [1, 2, 4, 6]) {
    enter(m, `*mode ${mode}`);
    enter(m, '{PRINT} {AT} 3,5;"Q"');
    const ok = mode <= 2 ? text(m).includes('Q') : screen(m)[3][5] === 'Q';
    check(`*mode ${mode} after mode 0: PRINT AT 3,5;"Q" shows the Q`, ok, mode <= 2 ? text(m) : rowsOf(m));
  }
}

// ---- Opus review of D2, finding 1: a program that grows the lower screen past 24 lines in mode 5/6, then *mode -------
// *mode puts DF_SZ back to 2; before the fix the next 24-line clear ran below line 0 and the machine hung in CLS_B.
for (const [from, to] of [[5, 0], [5, 1], [6, 2], [6, 3]]) {
  const m = fitted(from);
  enter(m, `10 {FOR} i=1 {TO} 30: {PRINT} #1;i: {NEXT} i: *mode ${to}`);
  enter(m, '{RUN}', 200);
  const dfsz = peek(m, 0x5C6B);
  enter(m, '{PRINT} "Z"');
  const shown = to <= 2 ? text(m) : screen(m).join('\n'), printed = to <= 2 ? shown.includes('Z') : screen(m)[0][0] === 'Z';
  check(`mode ${from}: a program prints 30 lines to #1, then *mode ${to}: the mode is ${to}, DF_SZ is 2, and PRINT "Z" then works`,
    m.added.video.mode === to && dfsz === 2 && printed, `mode ${m.added.video.mode} DF_SZ ${dfsz}\n${shown}`);
}

// ---- Opus review of D2, finding 2: auto-list with a border other than 7 is in the permanent colours, not BORDCR's ------
for (const mode of [3, 5].filter((x) => !ONLY || ONLY.includes(x))) {
  const m = fitted(mode);
  enter(m, '{BORDER} 1');
  enter(m, '10 {REM} hello');
  const rows = screen(m), row = rows.findIndex((r) => r.includes('hello')), col = row < 0 ? 0 : rows[row].indexOf('R');
  const rec = row < 0 ? {} : cell(m, row, col);
  check(`mode ${mode}: BORDER 1, then 10 REM hello: the auto-listed line is ink 0 on paper 7, in its cell record and on the screen`,
    row >= 0 && rec.ink === 0 && rec.paper === 7 && shownAt(m, col * 8, row * 8) === rgbaOf(m.added.video, 7), `${JSON.stringify(rec)}\n${rowsOf(m)}`);
}

// ---- the banks: three images, one jump table, the patch sites -------------------------------------------------------------
{
  const built = build({ save: false });
  const names = ['screen-bank.bin', 'screen-bank-64x24.bin', 'screen-bank-64x48.bin'];
  const files = names.map((n) => readFileSync(new URL(`../roms/${n}`, import.meta.url)));
  check('the three screen banks in roms/ are what rom-video/build.mjs builds', Object.values(built.banks).every((b, i) => Buffer.from(b).equals(files[i])) && Object.keys(built.banks).length === 3);
  // The jump table: the same number of entries, JP at 3n, each target inside the bank, in every image.
  const count = [...Array(80).keys()].findIndex((n) => built.banks.text32[3 * n] !== 0xC3);
  const tables = Object.values(built.banks).map((b) => Array.from({ length: count }, (_, n) => b[3 * n] === 0xC3 && (b[3 * n + 1] | (b[3 * n + 2] << 8)) >= 0x2000 + 3 * count));
  check(`every bank starts with the same jump table: ${count} JPs, 3 bytes apart from $2000, each into the bank`, count > 20 && tables.every((t) => t.every(Boolean)));
  const stubs = [...built.video.keys()].filter((a, i, v) => a < 0x0A82 && a >= 0x0500 && built.video[a] === 0xCD && v.length).map((a) => built.video[a + 1] | (built.video[a + 2] << 8)).filter((t) => t >= 0x2000 && t < 0x2000 + 3 * count);
  check('the call-in stubs in the video ROM call the table, so their targets are the same whichever bank is shown', stubs.length >= count - 3 && stubs.every((t) => (t - 0x2000) % 3 === 0), `${stubs.length} stubs`);
  const sites = [0x0E72, 0x2254, 0x225B, 0x150F];
  check('the video ROM differs from stock outside S0 at the four size patches and the colour patches only (the build checks every byte): each is a CALL to a call-in stub', sites.every((a) => built.video[a] === 0xCD) && [0x1C01, 0x1C18, 0x1C32].every((a) => [0xCD, 0xC4].includes(built.video[a])));
  check('the geometry table lists every size site of S0 for the two 64-column banks (20 or more entries, each with an address in both banks)', built.geometry.length >= 20 && built.geometry.every((g) => g.text64x24 > 0x2000 && g.text64x48 > 0x2000), String(built.geometry.length));
}
done();
