#!/usr/bin/env node
// Builds 2068 Leap (docs/MEGADEMO_PLAN.md). Needs sjasmplus.
//   node demos/megademo/build.mjs                  the show: LEAP.TAP and LEAP1.DAT ...
//   node demos/megademo/build.mjs --show proofs    the proofs of step A: PROOFS.TAP and PRF1.DAT ...
//   node demos/megademo/build.mjs --show loadtime  four full files, to time the card
//   ... --part N                                   only part N of that build
//   node demos/megademo/build.mjs --show NAME      one part by itself (a scene's builder: parts/NAME/spec.mjs)
// The .TAP is written beside this file; the .DAT files and everything made go to gen/<build>/.
"use strict";
import { writeFileSync, readFileSync, mkdirSync, rmSync, readdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { basicTape } from '../basic-tape.mjs';
import { BANK_SIZE, BANKS, FILE_BANKS, FILES_MOST, FRAMES_A_BAR, SHOWS, NAME } from './layout.mjs';
import { fontBank } from './lib/font.mjs';
import { pack } from './lib/stream.mjs';
import * as music from './music/score.mjs';
import { hasPart, partSpec } from './parts.mjs';

export const HERE = fileURLToPath(new URL('.', import.meta.url));
const DEMOS = fileURLToPath(new URL('../', import.meta.url));
const ORG_LOADER = 0x8000;
const MUSIC_MOST = 60;                       // register writes a frame of the score may make
const require = createRequire(import.meta.url);

// a build by name: one of layout.mjs's, or any part by itself (the files' names keep to the card's 8 letters)
export function showNamed(name) {
  if (SHOWS[name]) return SHOWS[name];
  if (!hasPart(name)) throw new Error('no such build or part: ' + name + ' (' + Object.keys(SHOWS).join(', ') + ')');
  return { tap: name.toUpperCase().slice(0, 8), prefix: name.toUpperCase().slice(0, 4), parts: [name], showtime: false, alone: true };
}
// a caption longer than the screen is wide is a mistake: every  db "...",0  of a part's sources is counted
function captions(name, mode, dirs) {
  const most = mode < 3 ? 32 : 64;
  for (const dir of dirs) for (const file of readdirSync(dir).filter((f) => /\.(asm|inc)$/.test(f)))
    for (const m of readFileSync(dir + '/' + file, 'utf8').matchAll(/^\s*(?:\.?\w+:)?\s*db\s+"([^"]*)"\s*,\s*0\s*(?:;.*)?$/gim))
      if (m[1].length > most) throw new Error(name + ': caption of ' + m[1].length + ' letters, ' + most + ' fit in mode ' + mode + ' (' + file + '): "' + m[1] + '"');
}
// shared tables (sines, multiplying, perspective): shared/tables.mjs, if there is one, exports tables() -> { NAME: bytes }.
// They go into banks 42-43, none across a bank's end; every part gets TAB_<NAME>_BANK and TAB_<NAME>_AT.
function sharedTables(put) {
  const file = HERE + 'shared/tables.mjs', equs = {}, filled = BANKS.tables.map(() => []);
  if (!existsSync(file)) return equs;
  let b = 0, at = 0;
  for (const [name, bytes] of Object.entries(require(file).tables())) {
    if (bytes.length > BANK_SIZE) throw new Error('table ' + name + ' is longer than a bank');
    if (at + bytes.length > BANK_SIZE) { b++; at = 0; }
    if (b >= BANKS.tables.length) throw new Error('the shared tables do not fit in ' + BANKS.tables.length + ' banks');
    equs['TAB_' + name + '_BANK'] = BANKS.tables[b]; equs['TAB_' + name + '_AT'] = at;
    filled[b].push([at, bytes]); at += bytes.length;
  }
  filled.forEach((list, i) => { if (!list.length) return; const bank = new Uint8Array(BANK_SIZE); for (const [o, bytes] of list) bank.set(bytes, o); put(BANKS.tables[i], bank); });
  return equs;
}

export function symbols(path) {
  return Object.fromEntries(readFileSync(path, 'utf8').split('\n').map((l) => /^(\S+): EQU 0x([0-9A-F]+)/.exec(l)).filter(Boolean).map((m) => [m[1], parseInt(m[2], 16)]));
}
function assemble(source, dir, name, defines = {}) {
  execFileSync('sjasmplus', ['--nologo', '--msg=war', '--inc=' + dir, '--inc=' + HERE + 'frame', '--inc=' + DEMOS, '--inc=' + HERE,
    ...Object.entries(defines).map(([k, v]) => '-D' + k + '=' + v), '--sym=' + dir + name + '.sym', HERE + source], { cwd: dir, stdio: 'inherit' });
  return { bytes: new Uint8Array(readFileSync(dir + name + '.bin')), sym: symbols(dir + name + '.sym') };
}
const equ = (o) => Object.entries(o).map(([k, v]) => k + ' equ ' + v + '\n').join('');
const sized = (bytes, size, what) => { if (bytes.length > size) throw new Error(what + ' is ' + bytes.length + ' bytes, over ' + size); return bytes; };

export function build(showName = 'leap', { part = 0, log = () => {} } = {}) {
  const show = showNamed(showName);
  const entries = (part ? [show.parts[part - 1]] : show.parts).map((e) => typeof e === 'string' ? { part: e } : e);
  if (!entries[0]?.part) throw new Error('no part ' + part);
  const gen = HERE + 'gen/' + showName + (part ? '-' + part : '') + '/';
  rmSync(gen, { recursive: true, force: true }); mkdirSync(gen, { recursive: true });
  const banks = new Map();                                   // bank number -> 8K
  const put = (n, bytes) => { if (n > BANKS.last) throw new Error('bank ' + n + ' is past the last, ' + BANKS.last); if (banks.has(n)) throw new Error('bank ' + n + ' used twice'); const b = new Uint8Array(BANK_SIZE); b.set(bytes); banks.set(n, b); };
  const equs = { B_FRAME: BANKS.frame, B_MUSIC: BANKS.music, B_SAVEPAL: BANKS.savedPalette, B_FONT: BANKS.font };
  writeFileSync(gen + 'layout.inc', equ(equs));
  const tables = sharedTables(put);

  // ---- the music and the cues
  const listed = entries.map(({ part: name, variant = 0, bars = partSpec(name).bars, skip = 0 }) => ({ name, variant, bars, skip, spec: partSpec(name) }));
  const scores = listed.map((p) => music.part(p.bars, { name: p.name, variant: p.variant }));
  listed.forEach((p, i) => scores[i].forEach((regs, frame) => {
    if (regs.length > MUSIC_MOST) throw new Error('the score writes ' + regs.length + ' registers in frame ' + frame + ' of ' + p.name + ', at most ' + MUSIC_MOST);
    if (p.spec.samples && regs.some(([r]) => r >= 0x87 && r <= 0x8A)) throw new Error('the score writes the second AY\'s volumes or mixer in frame ' + frame + ' of ' + p.name + ', which plays samples there');
  }));
  const tune = pack(scores);
  sized(tune.bytes, 16 * BANK_SIZE, 'the music');
  for (let at = 0; at < tune.bytes.length; at += BANK_SIZE) put(BANKS.music + at / BANK_SIZE, tune.bytes.subarray(at, at + BANK_SIZE));

  // ---- the parts: their data into banks, their code at $2000
  const scratch = Math.max(0, ...listed.map((p) => p.spec.scratch ?? 0));
  // free runs of banks: what the music leaves, the tables' banks if there are none, and the data's own
  const used = new Set(banks.keys()), free = (n) => !used.has(n) && n <= BANKS.last - scratch && (n >= BANKS.data || (n >= BANKS.music && n < BANKS.savedPalette - 1) || BANKS.tables.includes(n));
  const take = (count, what) => {
    for (let n = BANKS.music; n + count - 1 <= BANKS.last; n++)
      if (Array.from({ length: count }, (_, i) => n + i).every(free)) { for (let i = 0; i < count; i++) used.add(n + i); return n; }
    throw new Error('no room for ' + what + ', ' + count + ' banks; ' + [...Array(BANKS.last + 1).keys()].filter(free).length + ' are free');
  };
  const made = new Map();                                    // a part listed twice is made once
  const blocks = [], same = new Map();
  for (const { name, spec } of listed) {
    if (made.has(name)) continue;
    const dir = gen + name + '/', bank = BANKS.code[made.size];
    if (bank === undefined) throw new Error('more parts than code banks, ' + BANKS.code.length);
    mkdirSync(dir, { recursive: true });
    const inc = { ...equs, ...tables };
    if (spec.scratch) inc.BANK_SCRATCH = BANKS.last + 1 - spec.scratch;
    const given = {};
    for (const [label, block] of Object.entries(spec.data?.() ?? {})) {
      const bytes = typeof block === 'function' ? block(given) : block;       // one that needs an earlier block's bank
      const count = Math.ceil(bytes.length / BANK_SIZE), key = Buffer.from(bytes).toString('latin1');
      let first = same.get(key);                                              // the same bytes as another part's block: once
      if (first === undefined) {
        first = take(count, name + ' ' + label);
        for (let i = 0; i < count; i++) put(first + i, bytes.subarray(i * BANK_SIZE, (i + 1) * BANK_SIZE));
        same.set(key, first);
        blocks.push({ name, label, count });
      }
      inc['BANK_' + label] = given[label] = first;
    }
    writeFileSync(dir + 'data.inc', equ(inc));
    writeFileSync(dir + 'layout.inc', equ(equs));
    spec.include?.(dir);
    captions(name, spec.mode, [...new Set([dirname(HERE + spec.asm), dir.slice(0, -1)])]);
    const code = assemble(spec.asm, dir, 'part', spec.defines);
    put(bank, sized(code.bytes, BANK_SIZE, name));
    made.set(name, { code: bank, sym: code.sym, spec });
  }
  const parts = listed.map((p, i) => ({ ...p, index: part || i + 1, ...made.get(p.name) }));

  // ---- the font
  put(BANKS.font, fontBank());
  const showInc = 'NPARTS equ ' + parts.length + '\nparttab:\n'
    + parts.map((p, i) => '        db ' + p.code + ',' + p.variant + '\n        dw ' + tune.starts[i].frame + '\n').join('')
    + '        db 0,0\n        dw ' + tune.end + '\nseektab:\n'
    + tune.starts.map((s) => '        db ' + (BANKS.music + s.bank) + ',0\n        dw ' + s.at + '\n').join('')
    + 'skiptab:\n' + parts.map((p) => '        dw ' + p.skip + '\n').join('');
  writeFileSync(gen + 'show.inc', showInc);
  const frame = assemble('frame/frame.asm', gen, 'frame');
  put(BANKS.frame, sized(frame.bytes, 0x1800, 'the framework'));

  // ---- filler for the card-reading time
  for (let n = BANKS.code[0]; show.fill && banks.size < show.fill; n++) if (n !== BANKS.savedPalette - 1 && n !== BANKS.savedPalette && !banks.has(n)) put(n, Uint8Array.from({ length: BANK_SIZE }, (_, i) => (i * 13 + n * 7 + (i >> 8)) & 255));

  // ---- the files
  const order = [...banks.keys()].sort((a, b) => a - b);
  const count = Math.ceil(order.length / FILE_BANKS);
  if (count > FILES_MOST) throw new Error(order.length + ' banks do not fit in ' + FILES_MOST + ' files');
  const dats = [];
  for (let f = 0; f < count; f++) {
    const list = order.slice(f * FILE_BANKS, (f + 1) * FILE_BANKS), head = new Uint8Array(256);
    head.set([...Buffer.from('LEA'), 0x31 + f, list.length]);
    list.forEach((n, i) => head.set([n, banks.get(n).reduce((a, v) => a ^ v, 0)], 5 + 2 * i));
    const file = Buffer.concat([head, ...list.map((n) => banks.get(n))]);
    const name = show.prefix + (f + 1) + '.DAT';
    writeFileSync(gen + name, file);
    dats.push({ name, bytes: file });
  }

  // ---- the loader and the tape
  const kb = Math.round(dats.reduce((a, d) => a + d.bytes.length, 0) / 1024);
  writeFileSync(gen + 'loadlist.inc', equ({ FILES: dats.length, KB: kb, SHOWTIME: show.showtime ? 1 : 0, DIGIT: show.prefix.length, TITLEAT: 0x4800 + ((32 - NAME.length) >> 1) }));
  const barlen = order.map((_, i) => Math.ceil((i + 1) * 32 / order.length));
  writeFileSync(gen + 'loaddata.inc', 'title:  db "' + NAME + '",0\ndatname: db "' + show.prefix + '1.DAT",0\nbadname: db "' + show.prefix + '1.DAT",0\nbarlen:\n' + Array.from({ length: Math.ceil(barlen.length / 32) }, (_, i) => '        db ' + barlen.slice(32 * i, 32 * i + 32).join(',') + '\n').join(''));
  const loader = assemble('frame/loader.asm', gen, 'loader');
  const tap = basicTape(show.tap.toLowerCase().slice(0, 10), [[10, 'CLEAR 32767: LOAD ""CODE : RANDOMIZE USR 32768: CLEAR 65367']], loader.bytes, ORG_LOADER);
  const tapName = show.tap + '.TAP';
  writeFileSync(gen + tapName, tap);
  if (!part && !show.alone) writeFileSync(HERE + tapName, tap);
  log(tapName + ' ' + tap.length + ' bytes; ' + dats.map((d) => d.name + ' ' + Math.round(d.bytes.length / 1024) + 'K').join(', ') + '; framework ' + frame.bytes.length + ' bytes');
  const dataBanks = blocks.reduce((a, x) => a + x.count, 0);
  log(banks.size + ' banks in the files, ' + dataBanks + ' of scene data: ' + [...made.keys()].map((n) => n + ' ' + blocks.filter((x) => x.name === n).reduce((a, x) => a + x.count, 0)).join(', ') + '; music ' + Math.ceil(tune.bytes.length / BANK_SIZE));
  return { show, showName, gen, banks, parts, blocks, loader, frame, dats, tapName, tap, kb, end: tune.end, starts: tune.starts };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf(n); return i < 0 ? d : args[i + 1]; };
  build(opt('--show', 'leap'), { part: +opt('--part', 0), log: console.log });
}
