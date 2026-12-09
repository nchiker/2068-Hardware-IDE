// The manual's entries for *SPEED, *SOUND, *KEYS and the @ functions (manual/index.html): each example typed from the page itself,
// and each report the page names, run in the simulator.                                           node tests/manual-words.mjs
"use strict";
import { readFileSync } from 'node:fs';
import { buildCommands } from '../rom-ext/commands-build.mjs';
import { machine, enter, text, run } from './commands-lib.mjs';
import { checker, homeRom } from './lib.mjs';

const { check, done } = checker();
const rom = buildCommands(homeRom).rom;
const manual = readFileSync(new URL('../manual/index.html', import.meta.url), 'utf8');
const plain = (s) => s.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
// The lines of the examples of one entry.
const examples = (id) => {
  const from = manual.indexOf(`<h3 id="${id}">`), to = manual.indexOf('<h3 id=', from + 10), end = manual.indexOf('<h2 ', from);
  const entry = manual.slice(from, Math.min(...[to, end].filter((i) => i > 0)));
  return [...entry.matchAll(/<pre>([\s\S]*?)<\/pre>/g)].flatMap((m) => plain(m[1]).split('\n').filter(Boolean));
};
// A line as the key helper takes it: keywords in braces, "*" words and "@" names letter by letter.
const WORDS = ['OPEN #', 'CLOSE #', 'GO TO', 'PRINT', 'POKE', 'PEEK', 'PAUSE', 'FOR', 'NEXT', 'TO', 'LET', 'INK', 'CLS', 'BEEP', 'SOUND', 'IF', 'THEN', 'NEW', 'PAPER', 'AT'];
const keys = (line) => line.split(/("[^"]*")/).map((part, i) => (i % 2 ? part
  : part.replace(new RegExp(`(?<![*@A-Z])(${WORDS.join('|')})(?![A-Z]) ?`, 'g'), '{$1} '))).join('');
const last = (m) => text(m).split(' | ').at(-1);
const type = (m, line, frames = 30) => { enter(m, keys(line), frames); for (let i = 0; i < 100 && !/, \d+:\d+$/.test(last(m)); i++) run(m, 10); return last(m); };
const fresh = (config = {}) => machine(rom, { speed: 8, memory: 'plus-128k', video: 'scld2', ...config });
const reports = (m, line, report) => { const got = type(m, line); check(`${line}: ${report}`, got.startsWith(report), got); };

for (const id of ['speed', 'sound', 'functions', 'keys']) {
  const m = fresh(), lines = examples(id);
  check(`${id}: the page has examples`, lines.length > 0);
  for (const line of lines) {
    if (/^\d/.test(line)) enter(m, keys(line), 30);                         // a program line: kept, nothing to report
    else reports(m, line, '0 OK');
  }
}
{ // *SPEED
  const m = fresh();
  const timed = '10 POKE 23672,0: FOR i=1 TO 500: NEXT i: PRINT PEEK 23672';
  enter(m, keys(timed), 30);
  type(m, '*SPEED 1', 60);
  const counted = () => { type(m, 'CLS', 10); type(m, 'GO TO 10', 400); return Number(text(m).split(' | ')[0]); };
  const slow = counted();
  type(m, '*SPEED 8', 60);
  const fast = counted();
  check(`the loop the page times: ${slow} frames at *SPEED 1, ${fast} at *SPEED 8, as it says`, manual.includes(`${slow} frames at <code>*SPEED 1</code> and ${fast} at <code>*SPEED 8</code>`), `${slow} ${fast}`);
  reports(m, '*SPEED 3', 'B Integer');
  reports(m, '*SPEED 0', 'B Integer');
  const small = fresh({ speed: 2 });
  type(small, '*SPEED 8');
  type(small, 'PRINT @SPEED;" ";@MAX');
  check('above the app\'s speed is the app\'s speed', /2 2/.test(text(small)), text(small));
}
{ // *KEYS and @KEY: the program on the page, then its limits
  const m = fresh();
  for (const line of examples('keys')) enter(m, keys(line), 30);
  enter(m, '{RUN}', 60);
  m.keyboard.newKeys[0] = 2;                                  // the right arrow held
  run(m, 30);
  m.keyboard.newKeys[0] = 0;
  run(m, 10);
  check('the program on the page counts up while the right arrow is held', Number(text(m).split(' | ')[0]) > 100, text(m));
  for (const line of ['*KEYS 2', 'PRINT @KEY(31)']) reports(fresh(), line, 'B Integer');
}
{ // *SOUND
  const m = fresh();
  for (const line of ['*SOUND 3,0,0', '*SOUND 0,0,0', '*SOUND 2,16,0', '*SOUND 2,0,256']) reports(m, line, 'B Integer');
}
{ // @
  const m = fresh();
  type(m, 'PRINT @MAX;" ";@SPEED;" ";@BANKS');
  check('@max, @speed, @banks give the machine\'s numbers', /8 8 16/.test(text(m)), text(m));
  reports(m, 'PRINT @HIT(1,2)', 'J Invalid');
  type(m, '*MODE 2', 60);
  reports(m, 'PRINT @HIT(1,64)', 'B Integer');
  reports(m, 'PRINT @TOUCH(64)', 'B Integer');
}
{ // The sprite example prints what the page says it does.
  const m = fresh();
  for (const line of examples('functions')) type(m, line, 60);
  check('the sprite example prints 1 and 1', /1 1/.test(text(m)), text(m));
}
done();
