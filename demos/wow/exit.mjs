#!/usr/bin/env node
// The way out: node demos/wow/exit.mjs. In the lab, by the keys the owner types: load, leave with Q or with Esc (CAPS SHIFT +
// SPACE) in several parts, then PRINT 2+2, load again and leave again. Checks that the machine is BASIC's again. Saves pictures.
"use strict";
import { readFileSync, mkdirSync } from 'node:fs';
import { PRESETS, machineFor } from '../../core/config.js';
import { defaultColour } from '../../core/scld2.js';
import { MATRIX_KEY } from '../../app/pc-keyboard.js';
import { keysFor, ENTER } from '../../tests/rom-compare/keymap.mjs';
import { homeRom, exRom } from '../../tests/lib.mjs';
import { HERE, sym, savePng } from './lab.mjs';

const rom = new Uint8Array(readFileSync(new URL('../../roms/commands.bin', import.meta.url)));
const shots = HERE + 'shots';
mkdirSync(shots, { recursive: true });
let failed = 0;
const check = (ok, what) => { if (!ok) { failed++; console.log('  FAILED: ' + what); } };

function boot(speed) {
  const m = machineFor({ ...PRESETS[0].slots, rom: 'stock-commands', speed, video: 'scld2', memory: 'plus-1792k' }, { home: homeRom, ex: exRom }, { commandRom: rom });
  const ram = m.memory.ram;
  const run = (n) => { for (let i = 0; i < n; i++) { m.video.videoOn = i >= n - 2; m.runFrame(); } };
  const hold = (names) => { for (const name of names) { const { row, bit } = MATRIX_KEY[name]; m.keyboard.matrix[row] &= ~(1 << bit); } };
  const release = () => m.keyboard.matrix.fill(0x1F);
  const chord = (names) => { hold(names); run(6); release(); run(6); };
  const type = (text) => { for (const keys of keysFor(text)) chord(keys); chord(ENTER); };
  const peek = (a) => ram[a], deek = (a) => ram[a] | (ram[a + 1] << 8);
  const byte = (name) => ram[sym[name]], word = (name) => deek(sym[name]);
  const inDemo = () => m.cpu.state.i === 0x5E;
  run(200);
  m.added.storage.host.put('WOW.TAP', new Uint8Array(readFileSync(HERE + 'WOW.TAP')));
  return { m, ram, run, hold, release, type, peek, deek, byte, word, inDemo, speed };
}
// Is there this character at column 0 of screen line 0? (the ROM's own shape of it)
const shows = (ram, ch) => [0, 1, 2, 3, 4, 5, 6, 7].every((r) => ram[0x4000 + r * 256] === homeRom[0x3D00 + (ch.charCodeAt(0) - 32) * 8 + r]);

function state(t) {
  const { m } = t;
  return { sp: m.cpu.state.sp, i: m.cpu.state.i, iy: m.cpu.state.iy, im: m.cpu.state.im, ramtop: t.deek(0x5CB2), border: t.peek(0x5C48) };
}

function start(t, label) {
  t.type('{LOAD} "c:wow"');
  let n = 0;
  while (!t.inDemo() && n++ < 1200) t.run(1);
  check(t.inDemo(), label + ': the demo did not start');
}

// wait for part p (0 up) and its picture number at, press the keys, and see the machine come back
function leave(t, p, at, keys, label, held = 40) {
  const { m } = t;
  let n = 0;
  while ((t.byte('part') !== p || t.word('ptime') < at || t.byte('leaving')) && n++ < 8000) {
    // skip forward to the part wanted
    if (t.byte('part') !== p && !t.byte('leaving') && t.word('ptime') > 30) { t.hold(['SPACE']); t.run(4); t.release(); }
    t.run(1);
  }
  check(t.byte('part') === p, label + ': part ' + (p + 1) + ' not reached');
  if (keys[1] === 'late') { t.hold([keys[0][0]]); t.run(5); t.hold([keys[0][1]]); } else t.hold(keys[0]);
  t.run(held);
  check(t.inDemo(), label + ': returned while the key was still down');
  check(m.sound.regs[8] === 0 && m.sound.regs[9] === 0 && m.sound.regs[10] === 0, label + ': sound not silent at once');
  t.release();
  for (n = 0; t.inDemo() && n < 200; n++) t.run(1);
  check(!t.inDemo(), label + ': did not return');
  t.run(60);
  m.video.videoOn = true; t.run(2);
  savePng(m, shots + '/exit-' + label + '.png');
}

function checkBasic(t, before, label) {
  const { m } = t, v = m.added.video.device ?? m.added.video;
  check(m.cpu.state.pc < 0x4000, label + ': not in the ROM, pc ' + m.cpu.state.pc.toString(16));
  const now = state(t);
  check(now.im === 1 && now.iy === 0x5C3A && now.i === before.i, label + ': IM ' + now.im + ', IY ' + now.iy.toString(16) + ', I ' + now.i.toString(16));
  check(now.ramtop === 65367, label + ': RAMTOP ' + now.ramtop);
  check(v.mode === 0 && v.link === before.link, label + ': video mode ' + v.mode + ', link ' + v.link);
  check(!v.sprites.on, label + ': sprites on');
  check([...Array(256).keys()].every((n) => v.colour(n).join() === defaultColour(n).join()), label + ': palette not stock');
  check(m.added.memory.slots.every((s) => s === 0xFF), label + ': memory slots ' + [...m.added.memory.slots]);
  check(m.bus.base === before.base, label + ': CPU speed ' + m.bus.base + ', was ' + before.base);
  check(m.sound.regs.slice(8, 11).every((x) => x === 0), label + ': AY volumes');
  check(t.peek(0x5C8D) === 0x38 && t.peek(0x5C48) === 0x38, label + ': colours ATTR_P ' + t.peek(0x5C8D));
  check(t.peek(0x5C3A) === 0xFF, label + ': report is not 0 OK, ERR_NR ' + t.peek(0x5C3A));
  t.type('{PRINT} 2+2');
  t.run(30);
  check(shows(t.ram, '4'), label + ': PRINT 2+2 did not show 4');
  check(t.peek(0x5C3A) === 0xFF, label + ': PRINT gave an error');
  m.video.videoOn = true; t.run(2);
  savePng(m, shots + '/exit-' + label + '-print.png');
}

const Q = [['Q']], ESC = [['CS', 'SPACE']], SHIFT_FIRST = [['CS', 'SPACE'], 'late'];
for (const [speed, runs] of [[8, [[0, 100, Q, 'q-part1'], [2, 120, ESC, 'esc-ball'], [1, 200, SHIFT_FIRST, 'shift-then-space'], [5, 100, Q, 'q-part6'], [4, 100, ESC, 'esc-solid']]], [1, [[3, 100, Q, 'q-at-1x']]]]) {
  const t = boot(speed);
  const before = { ...state(t), link: (t.m.added.video.device ?? t.m.added.video).link, base: t.m.bus.base };
  for (const [p, at, keys, label] of runs) {
    console.log(label);
    start(t, label);
    leave(t, p, at, keys, label);
    checkBasic(t, before, label);
  }
}
console.log(failed ? failed + ' checks failed' : 'the way out: all checks passed');
process.exitCode = failed ? 1 : 0;
