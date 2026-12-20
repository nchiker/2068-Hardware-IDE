#!/usr/bin/env node
// BASIC programs as tapes that run themselves, with machine code after the program where a demo uses it.   node demos/basic-tape.mjs
// writes the demos' tapes (needs sjasmplus). Tests import it to make other programs around the same code.
"use strict";
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { toTap } from '../tools/make-tape.mjs';
import { showcaseBlock, TABLES } from './showcase-data.mjs';
import { christmasBlock, TABLES as CHRISTMAS_TABLES } from './christmas-data.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const ORG = 32768;
// Every keyword of the 2068's BASIC, from the ROM's own table ($0095...: tokens $A5 up, then $7A-$7F). Longest names first.
const WORDS_A5 = ['RND', 'INKEY$', 'PI', 'FN', 'POINT', 'SCREEN$', 'ATTR', 'AT', 'TAB', 'VAL$', 'CODE', 'VAL', 'LEN', 'SIN', 'COS', 'TAN', 'ASN', 'ACS', 'ATN',
  'LN', 'EXP', 'INT', 'SQR', 'SGN', 'ABS', 'PEEK', 'IN', 'USR', 'STR$', 'CHR$', 'NOT', 'BIN', 'OR', 'AND', '<=', '>=', '<>', 'LINE', 'THEN', 'TO', 'STEP',
  'DEF FN', 'CAT', 'FORMAT', 'MOVE', 'ERASE', 'OPEN #', 'CLOSE #', 'MERGE', 'VERIFY', 'BEEP', 'CIRCLE', 'INK', 'PAPER', 'FLASH', 'BRIGHT', 'INVERSE', 'OVER',
  'OUT', 'LPRINT', 'LLIST', 'STOP', 'READ', 'DATA', 'RESTORE', 'NEW', 'BORDER', 'CONTINUE', 'DIM', 'REM', 'FOR', 'GO TO', 'GO SUB', 'INPUT', 'LOAD', 'LIST',
  'LET', 'PAUSE', 'NEXT', 'POKE', 'PRINT', 'PLOT', 'RUN', 'SAVE', 'RANDOMIZE', 'IF', 'CLS', 'DRAW', 'CLEAR', 'RETURN', 'COPY'];
const WORDS_7A = ['DELETE', 'ON ERR', 'STICK', 'SOUND', 'FREE', 'RESET'];
const TOKENS = [...WORDS_A5.map((w, i) => [w, 0xA5 + i]), ...WORDS_7A.map((w, i) => [w, 0x7A + i])].sort((x, y) => y[0].length - x[0].length);
const REM = 0xEA;

// The five bytes of a number as the ROM stores it after the digits: a whole number 0-65535 as 00 00 lo hi 00, any other as
// exponent and a 32-bit mantissa whose top bit is the sign (positive here: a minus is a separate character).
export function fiveBytes(x) {
  if (!Number.isFinite(x) || x < 0) throw new Error(`the tape builder cannot store ${x}`);
  if (Number.isInteger(x) && x <= 65535) return [0, 0, x & 255, x >> 8, 0];
  let e = Math.floor(Math.log2(x)) + 1, m = x / 2 ** e;
  if (m >= 1) { m /= 2; e++; } else if (m < 0.5) { m *= 2; e--; }
  let mant = Math.round(m * 2 ** 32);
  if (mant >= 2 ** 32) { mant = 2 ** 31; e++; }
  if (e + 128 < 1 || e + 128 > 255) throw new Error(`the tape builder cannot store ${x}: out of range`);
  mant -= 2 ** 31;                                         // the leading 1 is not stored; its place holds the sign
  return [128 + e, (mant / 2 ** 24) & 255, (mant >> 16) & 255, (mant >> 8) & 255, mant & 255];
}
const NUMBER = /^(\d+\.?\d*|\.\d+)(E[+-]?\d+)?/;

// The stored form of one line's text: keywords become tokens, each number is followed by its binary form. Text in quotes and after
// REM is kept as typed. A name of a variable is lower case (a letter, then letters or digits, and $ for a string); an upper case
// word must be a keyword, or this throws, so a misspelt word never reaches a tape.
export function tokenize(text) {
  const out = [];
  for (let i = 0, quoted = false; i < text.length;) {
    const c = text[i];
    if (c === '"') quoted = !quoted;
    // A "*" command at the start of a statement: its name, and the space that ends it, are stored as typed.
    const atStart = !out.length || out.at(-1) === 0x3A || out.at(-1) === 0xCB;
    const command = !quoted && atStart && /^\*[A-Za-z]+ ?/.exec(text.slice(i))?.[0];
    if (command) { out.push(...Buffer.from(command)); i += command.length; continue; }
    const fn = !quoted && /^@[A-Za-z]+/.exec(text.slice(i))?.[0];      // a "@" function (step J): its name as typed
    if (fn) { out.push(...Buffer.from(fn)); i += fn.length; continue; }
    if (!quoted && c !== '"') {
      if (c === ' ') { i++; continue; }
      const token = TOKENS.find(([name]) => text.startsWith(name, i));
      if (token) {
        out.push(token[1]); i += token[0].length;
        if (token[1] === REM) { out.push(...Buffer.from(text.slice(i).replace(/^ /, ''), 'latin1')); break; }     // a remark: all of it as typed
        continue;
      }
      const name = /^[a-z][a-z0-9]*\$?/.exec(text.slice(i))?.[0];
      if (name) { out.push(...Buffer.from(name)); i += name.length; continue; }
      const number = NUMBER.exec(text.slice(i))?.[0];
      if (number) {
        out.push(...Buffer.from(number), 0x0E, ...fiveBytes(Number(number)));
        i += number.length;
        continue;
      }
      if (/[A-Z]/.test(c)) throw new Error(`the tape builder does not know the word at "${text.slice(i, i + 12)}" in: ${text}`);
    }
    out.push(c === '\u00a3' ? 0x60 : text.charCodeAt(i));
    i++;
  }
  return out;
}

// A .bas file: one BASIC line a line, "100 REM ---- heading ----". Blank lines are ignored. Returns [[number, text], ...].
export function readBas(path) {
  const lines = [];
  for (const [n, raw] of readFileSync(path, 'utf8').split('\n').entries()) {
    const line = raw.replace(/\s+$/, '');
    if (!line.trim()) continue;
    const m = /^(\d{1,4}) (.*)$/.exec(line);
    if (!m) throw new Error(`${path} line ${n + 1}: no line number: ${line}`);
    const no = Number(m[1]);
    if (lines.length && no <= lines.at(-1)[0]) throw new Error(`${path} line ${n + 1}: line ${no} is not above ${lines.at(-1)[0]}`);
    lines.push([no, m[2]]);
  }
  return lines;
}

// lines: [[number, text], ...]
export function basicTape(name, lines, code, org = ORG) {
  const basic = lines.flatMap(([no, text]) => {
    const body = [...tokenize(text), 0x0D];
    return [no >> 8, no & 255, body.length & 255, body.length >> 8, ...body];
  });
  const block = (flag, data) => { const b = [flag, ...data]; return Uint8Array.from([...b, b.reduce((a, v) => a ^ v, 0)]); };
  const header = (type, title, length, p1, p2) =>
    block(0x00, [type, ...Buffer.from(title.padEnd(10).slice(0, 10)), length & 255, length >> 8, p1 & 255, p1 >> 8, p2 & 255, p2 >> 8]);
  const program = [header(0, name, basic.length, lines[0][0], basic.length), block(0xFF, basic)];
  if (code === null) return toTap(program);                  // BASIC alone
  return toTap([...program, header(3, 'code', code.length, org, 32768), block(0xFF, [...code])]);
}

// The BASIC demos written as listings: demos/<file>.bas, one BASIC line a line (rules in docs/DEMOS_PLAN.md section 2; tests/demo-listings.mjs).
// code: the MOVE machine code follows the program on the tape (demos/basic-move.asm). Each is built to demos/<file>.tap.
export const PROGRAMS = [{ file: 'files', name: 'files', code: false }, { file: 'memory', name: 'memory', code: false }, { file: 'video', name: 'video', code: false }, { file: 'motion', name: 'motion', code: false }, { file: 'flipbook', name: 'flipbook', code: true }, { file: 'dma', name: 'dma', code: false }, { file: 'speed', name: 'speed', code: false }, { file: 'chips', name: 'chips', code: false }, { file: 'ask', name: 'ask', code: false }, { file: 'network', name: 'network', code: false }, { file: 'keys', name: 'keys', code: false }, { file: 'gateway', name: 'gateway', code: false }, { file: 'showcase', name: 'showcase', asm: 'showcase-player', org: TABLES, block: showcaseBlock }, { file: 'christmas', name: 'christmas', asm: 'christmas-player', org: CHRISTMAS_TABLES, block: christmasBlock }];
export function programTape(program, code = null) {
  const lines = readBas(HERE + program.file + '.bas');
  if (program.asm) return basicTape(program.name, lines, program.block(assemble(program.asm)), program.org);   // a block of its own
  return basicTape(program.name, lines, program.code ? code : null);
}

export function assemble(source = 'basic-move') {
  // Built in a folder of its own, so that two tests doing this at the same time do not share the .bin file.
  const work = mkdtempSync(join(tmpdir(), 'hwlab-move-'));
  try {
    execFileSync('sjasmplus', ['--nologo', '--msg=war', `--inc=${HERE}`, HERE + source + '.asm'], { cwd: work, stdio: 'inherit' });
    return readFileSync(join(work, source + '.bin'));
  } finally { rmSync(work, { recursive: true, force: true }); }
}

export const START = [10, 'CLEAR 32767: LOAD ""CODE'];
// The handler every program using the command needs. It must be switched on with ON ERR GO TO 900, and the
// program must say ON ERR RESET before it stops: the ROM treats STOP as something to trap too.
export const HANDLER = [
  [900, 'IF USR 32768=1 THEN ON ERR CONTINUE'],
  [910, 'ON ERR RESET: PRINT "ERROR ";PEEK 23739;" IN LINE ";PEEK 23736+256*PEEK 23737: STOP'],
];
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const code = assemble();
  for (const program of PROGRAMS) {
    const tape = programTape(program, code);
    writeFileSync(HERE + program.file + '.tap', tape);
    console.log(`${program.file}: ${tape.length} bytes; demos/${program.file}.tap`);
  }
}
