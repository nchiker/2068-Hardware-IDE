#!/usr/bin/env node
// Runs demos/wow/WOW.TAP in the lab as the owner would: CLASSIC + * COMMANDS at 8x, the tape on c:, typed J "c:wow" ENTER.
// node demos/wow/verify.mjs [--shots dir] [--full]   saves pictures and prints load time, frame rate and missed frames a part.
"use strict";
import { readFileSync, mkdirSync } from 'node:fs';
import { PRESETS, machineFor } from '../../core/config.js';
import { MATRIX_KEY } from '../../app/pc-keyboard.js';
import { keysFor, ENTER } from '../../tests/rom-compare/keymap.mjs';
import { HERE, sym, savePng } from './lab.mjs';
import { homeRom, exRom } from '../../tests/lib.mjs';
import { TICKS_PER_FRAME } from '../../core/clock.js';

const args = process.argv.slice(2);
const full = args.includes('--full');
const shots = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : HERE + 'shots';
mkdirSync(shots, { recursive: true });

const rom = new Uint8Array(readFileSync(new URL('../../roms/commands.bin', import.meta.url)));
export const m = machineFor({ ...PRESETS[0].slots, rom: 'stock-commands', speed: 8, video: 'scld2', memory: 'plus-1792k' }, { home: homeRom, ex: exRom }, { commandRom: rom });
const ram = m.memory.ram;
const byte = (name, at = 0) => ram[sym[name] + at];
const word = (name, at = 0) => byte(name, at) | (byte(name, at + 1) << 8);
let frame = 0;
const run = (n, paint = false) => { for (let i = 0; i < n; i++) { m.video.videoOn = paint || i >= n - 2; m.runFrame(); frame++; } };
const hold = (names) => { for (const name of names) { const { row, bit } = MATRIX_KEY[name]; m.keyboard.matrix[row] &= ~(1 << bit); } };
const chord = (names) => { hold(names); run(6); m.keyboard.matrix.fill(0x1F); run(6); };

const png = (name) => savePng(m, shots + '/' + name + '.png');

// ---- power up, past the menu, type the owner's keys
run(200);
m.added.storage.host.put('WOW.TAP', new Uint8Array(readFileSync(HERE + 'WOW.TAP')));
for (const keys of keysFor('{LOAD} "c:wow"')) chord(keys);
chord(ENTER);
const entered = frame;
const running = () => m.cpu.state.pc >= 0x8000 && m.cpu.state.pc < 0xC000 && m.cpu.state.i === 0x5E;
while (!(m.cpu.state.i === 0x5E) && frame - entered < 1200) run(1);
if (m.cpu.state.i !== 0x5E) { png('load-failed'); throw new Error('the demo did not start; pc ' + m.cpu.state.pc.toString(16)); }
const started = frame;
while (word('frames') < 1 && frame - started < 600) run(1);
console.log('ENTER to program start ' + ((started - entered) / 60).toFixed(2) + ' s, to first demo frame ' + ((frame - entered) / 60).toFixed(2) + ' s');

const PLAN = [[1, [40, 200, 400, 700]], [2, [60, 300, 700, 1200]], [3, [30, 48, 66, 90, 300, 700, 1100]], [4, [60, 200, 500, 800, 1130]], [5, [60, 200, 420, 700]], [6, [60, 250, 620, 920]]];
const PARTS = PLAN.length;
// A frame's work: from its start to the HALT that waits for the next one, less the wait for a picture to be shown (wait40).
const use = Array(PARTS).fill(0);
let carried = 0;
function frameUse(part) {
  const start = m.bus.frameStart, first = word('ptime');
  let waited = 0, busy = null;
  m.video.videoOn = false;
  while (m.bus.frameStart === start) {
    const pc = m.cpu.state.pc, t = m.bus.ticks;
    m.stepInstruction();
    if (pc >= sym.wait40 && pc < sym.params0) waited += m.bus.ticks - t;
    if (busy === null && m.cpu.state.halted) busy = m.bus.ticks - start - waited;
  }
  frame++;
  if (first === 0) return;                                  // the part's first frame: its set-up, on a black screen
  if (busy === null) carried++;
  else { use[part] = Math.max(use[part], carried + busy / TICKS_PER_FRAME); carried = 0; }
}
const report = [];
for (const [part, moments] of PLAN) {
  while (byte('part') !== part - 1) run(1);
  while (word('ptime') > 5 || byte('leaving')) run(1);
  for (const at of moments) {
    let guard = 0;
    while (word('ptime') < at && byte('part') === part - 1 && guard++ < 4000) { if (byte('leaving')) run(1); else frameUse(part - 1); }
    run(1, true); run(1, true);
    png('part' + part + '-' + String(at).padStart(4, '0'));
  }
  if (full) while (byte('part') === part - 1 && !byte('leaving')) frameUse(part - 1);
  const frames = word('ptime'), loops = word('loops', (part - 1) * 2), drops = word('drops', (part - 1) * 2);
  report.push('part ' + part + ': ' + loops + ' pictures in ' + (loops + drops) + ' frames = ' + (60 * loops / Math.max(1, loops + drops)).toFixed(1) + ' a second, ' + drops + ' frames missed, busiest frame ' + use[part - 1].toFixed(2));
  if (part < PARTS || !full) { hold(['SPACE']); run(4); m.keyboard.matrix.fill(0x1F); }
}
for (const line of report) console.log(line);
if (full) { let guard = 0; while (byte('rounds') < 1 && guard++ < 6000) run(10); console.log('back to part 1 after ' + byte('rounds') + ' round'); run(200); png('loop-part1'); }
