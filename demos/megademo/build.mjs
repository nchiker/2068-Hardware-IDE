#!/usr/bin/env node
// Builds SECOND SUNRISE (docs/MEGADEMO_PLAN.md). Needs sjasmplus.
//   node demos/megademo/build.mjs                  the show: SUNRISE.TAP and SUN1.DAT ...
//   node demos/megademo/build.mjs --show proofs    the proofs of step A: PROOFS.TAP and PRF1.DAT ...
//   node demos/megademo/build.mjs --show loadtime  four full files, to time the card
//   ... --part N                                   only part N of that build
// The .TAP is written beside this file; the .DAT files and everything made go to gen/<build>/.
"use strict";
import { writeFileSync, readFileSync, mkdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { basicTape } from '../basic-tape.mjs';
import { BANK_SIZE, BANKS, FILE_BANKS, FILES_MOST, FRAMES_A_BAR, SHOWS } from './layout.mjs';
import { fontBank } from './lib/font.mjs';
import { pack } from './lib/stream.mjs';
import * as music from './music/placeholder.mjs';
import { PARTS } from './parts.mjs';

export const HERE = fileURLToPath(new URL('.', import.meta.url));
const DEMOS = fileURLToPath(new URL('../', import.meta.url));
const ORG_LOADER = 0x8000;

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

export function build(showName = 'sunrise', { part = 0, log = () => {} } = {}) {
  const show = SHOWS[showName];
  if (!show) throw new Error('no such build: ' + showName + ' (' + Object.keys(SHOWS).join(', ') + ')');
  const entries = (part ? [show.parts[part - 1]] : show.parts).map((e) => typeof e === 'string' ? { part: e } : e);
  if (!entries[0]?.part) throw new Error('no part ' + part);
  const gen = HERE + 'gen/' + showName + (part ? '-' + part : '') + '/';
  rmSync(gen, { recursive: true, force: true }); mkdirSync(gen, { recursive: true });
  const banks = new Map();                                   // bank number -> 8K
  const put = (n, bytes) => { if (n > BANKS.last) throw new Error('bank ' + n + ' is past the last, ' + BANKS.last); if (banks.has(n)) throw new Error('bank ' + n + ' used twice'); const b = new Uint8Array(BANK_SIZE); b.set(bytes); banks.set(n, b); };
  const equs = { B_FRAME: BANKS.frame, B_MUSIC: BANKS.music, B_SAVEPAL: BANKS.savedPalette, B_FONT: BANKS.font };
  writeFileSync(gen + 'layout.inc', equ(equs));

  // ---- the parts: their data into banks, their code at $2000
  let dataBank = BANKS.data;
  const made = new Map();                                    // a part listed twice is made once
  for (const { part: name } of entries) {
    if (made.has(name)) continue;
    const spec = PARTS[name], dir = gen + name + '/', bank = BANKS.code[made.size];
    if (bank === undefined) throw new Error('more parts than code banks, ' + BANKS.code.length);
    mkdirSync(dir, { recursive: true });
    const inc = { ...equs };
    const given = {};
    for (const [label, block] of Object.entries(spec.data?.() ?? {})) {
      const bytes = typeof block === 'function' ? block(given) : block;       // one that needs an earlier block's bank
      inc['BANK_' + label] = given[label] = dataBank;
      for (let at = 0; at < bytes.length; at += BANK_SIZE) put(dataBank++, bytes.subarray(at, at + BANK_SIZE));
    }
    writeFileSync(dir + 'data.inc', equ(inc));
    writeFileSync(dir + 'layout.inc', equ(equs));
    spec.include?.(dir);
    const code = assemble(spec.asm, dir, 'part', spec.defines);
    put(bank, sized(code.bytes, BANK_SIZE, name));
    made.set(name, { code: bank, sym: code.sym });
  }
  const parts = entries.map(({ part: name, variant = 0, bars = PARTS[name].bars }) => ({ name, variant, bars, ...made.get(name) }));

  // ---- the music and the cues, the font
  const tune = pack(parts.map((p) => music.part(p.bars)));
  sized(tune.bytes, 16 * BANK_SIZE, 'the music');
  for (let at = 0; at < tune.bytes.length; at += BANK_SIZE) put(BANKS.music + at / BANK_SIZE, tune.bytes.subarray(at, at + BANK_SIZE));
  put(BANKS.font, fontBank());
  const showInc = 'NPARTS equ ' + parts.length + '\nparttab:\n'
    + parts.map((p, i) => '        db ' + p.code + ',' + p.variant + '\n        dw ' + tune.starts[i].frame + '\n').join('')
    + '        db 0,0\n        dw ' + tune.end + '\nseektab:\n'
    + tune.starts.map((s) => '        db ' + (BANKS.music + s.bank) + ',0\n        dw ' + s.at + '\n').join('');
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
    head.set([...Buffer.from('SUN'), 0x31 + f, list.length]);
    head[0] = 0x53; head[1] = 0x55;
    list.forEach((n, i) => head.set([n, banks.get(n).reduce((a, v) => a ^ v, 0)], 5 + 2 * i));
    const file = Buffer.concat([head, ...list.map((n) => banks.get(n))]);
    const name = show.prefix + (f + 1) + '.DAT';
    writeFileSync(gen + name, file);
    dats.push({ name, bytes: file });
  }

  // ---- the loader and the tape
  const kb = Math.round(dats.reduce((a, d) => a + d.bytes.length, 0) / 1024);
  writeFileSync(gen + 'loadlist.inc', equ({ FILES: dats.length, KB: kb, SHOWTIME: show.showtime ? 1 : 0, DIGIT: show.prefix.length }));
  const barlen = order.map((_, i) => Math.ceil((i + 1) * 32 / order.length));
  writeFileSync(gen + 'loaddata.inc', 'datname: db "' + show.prefix + '1.DAT",0\nbadname: db "' + show.prefix + '1.DAT",0\nbarlen:\n' + Array.from({ length: Math.ceil(barlen.length / 32) }, (_, i) => '        db ' + barlen.slice(32 * i, 32 * i + 32).join(',') + '\n').join(''));
  const loader = assemble('frame/loader.asm', gen, 'loader');
  const tap = basicTape(show.tap.toLowerCase().slice(0, 10), [[10, 'CLEAR 32767: LOAD ""CODE : RANDOMIZE USR 32768: CLEAR 65367']], loader.bytes, ORG_LOADER);
  const tapName = show.tap + '.TAP';
  writeFileSync(gen + tapName, tap);
  if (!part) writeFileSync(HERE + tapName, tap);
  log(tapName + ' ' + tap.length + ' bytes; ' + dats.map((d) => d.name + ' ' + Math.round(d.bytes.length / 1024) + 'K').join(', ') + '; framework ' + frame.bytes.length + ' bytes');
  return { show, showName, gen, banks, parts, loader, frame, dats, tapName, tap, kb, end: tune.end, starts: tune.starts };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf(n); return i < 0 ? d : args[i + 1]; };
  build(opt('--show', 'sunrise'), { part: +opt('--part', 0), log: console.log });
}
