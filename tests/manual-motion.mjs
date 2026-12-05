// The examples in the manual's Motion part (manual/index.html, <pre> blocks between <h2 id="motion"> and the next <h2>) are typed with real keys,
// one block on a new machine, one line at a time; each line must report "0 OK".   node tests/manual-motion.mjs
"use strict";
import { readFileSync } from 'node:fs';
import { enter, run } from './commands-lib.mjs';
import { KEYWORD_KEYS } from './rom-compare/keymap.mjs';
import { fitted } from './motion-lib.mjs';
import { checker } from './lib.mjs';

const { check, done } = checker();
const html = readFileSync(new URL('../manual/index.html', import.meta.url), 'utf8');
const part = html.slice(html.indexOf('<h2 id="motion">'), html.indexOf('<h2 id="stock">'));
const unescape = (t) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&quot;/g, '"');
const blocks = [...part.matchAll(/<pre>([\s\S]*?)<\/pre>/g)].map((m) => unescape(m[1]).split('\n'));
const words = Object.keys(KEYWORD_KEYS).filter((w) => w !== 'DELETE').sort((a, b) => b.length - a.length);
// The line as the test's typing wants it: a BASIC word in capitals becomes {WORD}; the name after * and anything in quotes stays as it is.
function typed(line) {
  let out = '', quoted = false;
  for (let i = 0; i < line.length;) {
    const c = line[i];
    if (c === '"') { quoted = !quoted; out += c; i++; continue; }
    if (!quoted && c === '*') { const name = /^\*[A-Za-z]+/.exec(line.slice(i))[0]; out += name; i += name.length; continue; }
    const word = !quoted && /[A-Z]/.test(c) && (i === 0 || !/[A-Za-z]/.test(line[i - 1])) && words.find((w) => line.startsWith(w, i) && !/[A-Za-z]/.test(line[i + w.length] ?? ' '));
    if (word) { out += `{${word}}`; i += word.length; continue; }
    out += c; i++;
  }
  return out;
}
check('the Motion part has examples to type', blocks.length >= 10, `${blocks.length}`);
let lines = 0, bad = [];
for (const block of blocks) {
  const m = fitted(0);
  for (const line of block) {
    lines++;
    const t = enter(m, typed(line), 60);
    if (!/\b0 OK/.test(t)) bad.push(`${line} -> ${t}`);
  }
}
check(`${lines} lines in ${blocks.length} examples, each typed: every line reports 0 OK`, bad.length === 0, bad.join(' | '));
done();
