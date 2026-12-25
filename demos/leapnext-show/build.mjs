#!/usr/bin/env node
// node demos/leapnext-show/build.mjs: checks leapshow.bas and writes LEAPSHOW.BAS, the file for the card's FILES folder.
"use strict";
import { readFileSync, writeFileSync } from 'node:fs';

const HERE = new URL('.', import.meta.url);
const lines = readFileSync(new URL('leapshow.bas', HERE), 'utf8').split(/\r?\n/).filter((l) => l.trim());
let bad = 0;
const fail = (s) => { console.log(s); bad++; };
lines.forEach((l, i) => {
  if (l.length > 255) fail('line ' + (i + 1) + ' is ' + l.length + ' characters (255 at most)');
  if (/[^\x20-\x7e]/.test(l)) fail('line ' + (i + 1) + ' has a character the machine does not have');
});

// Voices that go round together must be the same length (in sixteenths: length 1 3 5 7 9).
const SIXTEENTHS = { 1: 1, 3: 2, 5: 4, 7: 8, 9: 16 };
function length(voice) {
  let len = 4, total = 0;
  const s = voice.replace(/ /g, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === 'T' || c === 'V' || c === 'O') { while (/[0-9]/.test(s[i + 1])) i++; continue; }
    if (/[13579]/.test(c)) len = SIXTEENTHS[c];
    else if (/[a-gA-G&]/.test(c)) total += len;
    else if (!'N#$)'.includes(c)) fail('unknown PLAY letter ' + c);
  }
  return total;
}
for (const l of lines.filter((s) => /^\s*PLAY "T/.test(s))) {
  const totals = [...l.matchAll(/"([^"]*)"/g)].map((m) => length(m[1]));
  if (new Set(totals).size !== 1) fail('voices of different lengths ' + totals.join(' ') + ' in: ' + l.slice(0, 30));
}
if (bad) process.exit(1);
const out = lines.join('\r') + '\r';
writeFileSync(new URL('LEAPSHOW.BAS', HERE), out);
console.log('LEAPSHOW.BAS: ' + lines.length + ' lines, ' + out.length + ' bytes');
