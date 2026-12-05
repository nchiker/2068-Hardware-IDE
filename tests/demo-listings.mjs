// The demos' listings (docs/DEMOS_PLAN.md section 2): the rules for a readable program, the tape builder's numbers, and that each shipped
// tape is the one its listing makes. Prints each tape's size and what it costs to load.      node tests/demo-listings.mjs
"use strict";
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { checker } from './lib.mjs';
import { loadTape, run, text } from './commands-lib.mjs';
import { tokenize, fiveBytes, readBas, basicTape, PROGRAMS, programTape, assemble } from '../demos/basic-tape.mjs';

const { check, done } = checker();
const here = (p) => new URL(`../demos/${p}`, import.meta.url);

// What is wrong with a listing: [] when it follows the rules. lines: [[number, text], ...].
export function problems(lines) {
  const bad = [];
  const lowerScreen = lines.some(([, t]) => /PRINT #[01];/.test(t));
  const first64 = lines.find(([, t]) => /\*MODE [3-6]/.test(t))?.[0] ?? Infinity;       // a caption may be 64 letters from here on
  for (const [no, t] of lines) {
    if (no % 10) bad.push(`${no}: line numbers step by 10`);
    if (no % 100 === 0 && !t.startsWith('REM ----')) bad.push(`${no}: a line at a multiple of 100 starts a section with REM ---- heading ----`);
    if (t.startsWith('REM ----') && no % 100) bad.push(`${no}: a heading REM ---- stands at a multiple of 100`);
    if (t.length > 64 && !t.startsWith('DATA')) bad.push(`${no}: ${t.length} letters, 64 at most`);
    for (const m of t.matchAll(/\b(?:LET|PRINT #1;AT 1,0;|PRINT #1;AT 0,0;)\s*(?:c\$|t\$)?\s*=?\s*"([^"]*)"/g)) {
      const limit = no >= first64 ? 64 : 32;
      if (/LET c\$|LET t\$|PRINT #1/.test(t) && m[1].length > limit) bad.push(`${no}: the caption "${m[1]}" is ${m[1].length} letters, ${limit} at most`);
    }
    if (lowerScreen) for (const m of [...t.matchAll(/LET [cdtw]\$="([^"]*)"/g), ...t.matchAll(/PRINT #[01];[^"]*"([^"]*)"/g)]) {
      const limit = (no >= first64 ? 64 : 32) - 1;                       // a full last line of the lower screen grows it over the picture
      if (m[1].length > limit) bad.push(`${no}: the lower-screen text "${m[1]}" is ${m[1].length} letters, ${limit} at most (a full line grows the lower screen)`);
    }
    for (const m of t.matchAll(/LET s\$="((?:[^"]|"")*)"/g)) if (m[1].replace(/""/g, '"').length > (no >= first64 ? 64 : 32)) bad.push(`${no}: the shown statement "${m[1]}" would wrap`);
    for (const m of t.matchAll(/AT \d+,(\d+);"([^"]*)"/g)) if (Number(m[1]) + m[2].length > (no >= first64 ? 64 : 32)) bad.push(`${no}: "${m[2]}" at column ${m[1]} runs off the row`);
    for (const m of t.matchAll(/\bFOR ([a-z][a-z0-9]*)=/g)) if (m[1].length > 1) bad.push(`${no}: FOR ${m[1]}: BASIC wants a one-letter name for a FOR counter`);
    for (const m of t.matchAll(/\bDIM ([a-z][a-z0-9]*\$?)\(/g)) if (m[1].replace('$', '').length > 1) bad.push(`${no}: DIM ${m[1]}: an array has a one-letter name`);
    for (const m of t.matchAll(/\b([a-z][a-z0-9]+)\$/g)) bad.push(`${no}: ${m[0]}: a string has a one-letter name`);
    try { tokenize(t); } catch (e) { bad.push(`${no}: ${e.message}`); }
  }
  return bad;
}

// ---- the rules catch what they should (a listing that breaks each one) ---------------------------------------------------------
const broken = [[10, 'PRINT 1'], [100, 'PRINT 1'], [120, 'REM ---- late ----'], [130, 'PRINT "' + 'x'.repeat(70) + '"'], [140, 'FOR band=1 TO 2'],
  [150, 'DIM stuff(3)'], [160, 'LET c$="' + 'x'.repeat(33) + '"'], [170, 'LET name$="a"'], [175, 'PRINT'], [180, 'PRNT HELLO'], [190, 'LET s$="' + 'y'.repeat(33) + '"'], [200, 'PRINT AT 3,20;"' + 'z'.repeat(20) + '"'], [210, 'PRINT #1;AT 0,0;"ok"'], [220, 'LET d$="' + 'q'.repeat(32) + '"'], [230, 'PRINT #1;AT 1,0;"' + 'w'.repeat(32) + '"']];
const found = problems(broken).join('\n');
for (const [label, re] of [['a line number not a multiple of 10', /175: line numbers/], ['a section line with no heading', /100: a line at a multiple/], ['a heading off the hundreds', /120: a heading/],
  ['a line over 64 letters', /130: \d+ letters/], ['a long FOR name', /FOR band/], ['a long array name', /DIM stuff/], ['a caption over 32', /160: the caption/], ['a lower-screen line of 32 (a d$ string)', /220: the lower-screen/], ['a lower-screen PRINT #1 line of 32', /230: the lower-screen/], ['a long string name', /name\$/], ['an unknown word', /180: the tape builder does not know/], ['a shown statement that wraps', /190: the shown statement/], ['text that runs off the row', /200: "z+" at column/]]) {
  check(`the rules catch ${label}`, re.test(found), found.split('\n').find((l) => re.test(l)) ?? 'not caught');
}
check('a clean listing has no problems', problems([[100, 'REM ---- one ----'], [110, 'LET camx=.5+camx'], [120, 'LET c$="Hello": PRINT #1;AT 0,0;c$'], [8000, 'REM ---- x ----'], [8010, 'DATA 1,2,3,' + '4,'.repeat(40)]]).length === 0,
  problems([[100, 'REM ---- one ----'], [110, 'LET camx=.5+camx'], [120, 'LET c$="Hello": PRINT #1;AT 0,0;c$'], [8000, 'REM ---- x ----'], [8010, 'DATA 1,2,3,' + '4,'.repeat(40)]]).join(' '));

// ---- the tape builder's numbers ----------------------------------------------------------------------------------------------
const hex = (a) => a.map((v) => v.toString(16).padStart(2, '0')).join(' ');
for (const [x, want] of [[0.5, '80 00 00 00 00'], [2.5, '82 20 00 00 00'], [3, '00 00 03 00 00'], [65535, '00 00 ff ff 00'], [65536, '91 00 00 00 00'], [1 / 3, '7f 2a aa aa ab']]) {
  check(`${x} is stored as ${want}`, hex(fiveBytes(x)) === want, hex(fiveBytes(x)));
}
{
  const t = tokenize('LET x1=.5: REM 12 PRINT "a"');
  const rem = t.indexOf(0xEA);
  check('a REM is kept as typed (no hidden number in it)', rem > 0 && !t.slice(rem).includes(0x0E) && Buffer.from(t.slice(rem + 1)).toString().startsWith('12 PRINT'), hex(t));
  check('x1 stays "x1" (no 0E after the 1)', Buffer.from(t).toString('latin1').includes('x1=.5'), hex(t));
}
// The machine's own reading: the ROM prints what the builder stored.
{
  const tape = basicTape('nums', [[10, 'PRINT .5;" ";2.5;" ";1E3;" ";3.14159;" ";100000;" ";1/4;" ";0.25']], null);
  const m = loadTape(null, new Uint8Array(tape));
  let shown = '';
  for (let f = 0; f < 4000 && !/0\.25 \| +0\.25/.test(shown); f += 20) { run(m, 20); shown = text(m); }
  check('the ROM prints the decimals the builder stored (.5 2.5 1E3 3.14159 100000)', /0\.5 2\.5 1000 3\.14159 100000 0\.25 \| +0\.25/.test(text(m)), shown);
}

// ---- each listing --------------------------------------------------------------------------------------------------------------
const bas = readdirSync(here('')).filter((f) => f.endsWith('.bas')).map((f) => f.slice(0, -4));
check('every .bas file is in the list of programs and the other way round', JSON.stringify(bas.sort()) === JSON.stringify(PROGRAMS.map((p) => p.file).sort()), `${bas} / ${PROGRAMS.map((p) => p.file)}`);
const code = PROGRAMS.some((p) => p.code) ? assemble() : null;
for (const program of PROGRAMS) {
  const lines = readBas(here(program.file + '.bas').pathname), found = problems(lines);
  check(`${program.file}: the listing follows the rules (${lines.length} lines)`, found.length === 0, found.slice(0, 5).join('; '));
  const tap = here(program.file + '.tap'), made = Buffer.from(programTape(program, code));
  check(`${program.file}: the shipped tape is the one the listing makes`, existsSync(tap) && readFileSync(tap).equals(made));
  const bytes = made.length;
  console.log(`      ${program.file}: ${bytes} bytes on a tape; from c: it loads in about a second, from a real tape in about ${Math.round(4 + 6.8 * bytes / 1000)} s`);
}
done();
