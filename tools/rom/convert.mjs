// Turns the disassembly's text files into sjasmplus source. A port of the project's earlier conv.py.
"use strict";

export const SOURCES = Object.freeze({
  home: 'Timex Sinclair 2068 HOME ROM.txt',
  ex: 'Timex Sinclair 2068 EXROM.txt',
  defs: '2068_DEFS.ASM',
});

const ENTITIES = Object.freeze({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" });
const unescapeHtml = (s) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (all, name) => {
  if (name[0] === '#') return String.fromCodePoint(Number(name[1].toLowerCase() === 'x' ? `0${name.slice(1)}` : name.slice(1)));
  return ENTITIES[name] ?? all;
});

const isComment = (line) => line.trimStart().startsWith(';');

export function convertLine(raw) {
  let line = unescapeHtml(raw.replace(/\r$/, ''))
    .replace(/^\s*DEFC\s+(\w+)\s*=\s*/, '$1 EQU ')
    .replace(/^[0-9A-F]{4}:/, '    ')
    .replace(/^\s*DEFINE\s+/, ' DEFINE ')
    .replace(/^\s*IF\s+(NOT_\w+)\s*$/, ' IFDEF $1');
  if (!isComment(line)) {
    if (/\bDEFM\b/.test(line)) {
      line = line.split(/("[^"]*"|'[^']*')/).map((p) => (/^["']/.test(p) ? p : p.replaceAll('&', ','))).join('');
    }
    line = line.replaceAll('~$FFFF', '&$FFFF').replace(/\bASMPC\b/g, '$$');
  }
  return line.replace(/^(ELSE|ENDIF)\b/, ' $1');
}

export function convertText(text) {
  const lines = text.split('\n');
  if (lines.at(-1) === '') lines.pop();
  return lines.map(convertLine);
}
