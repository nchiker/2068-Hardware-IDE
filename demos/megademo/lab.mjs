// What the lab checks share: a machine as the owner's, noisy memory, the owner's keys.
"use strict";
import { readFileSync } from 'node:fs';
import { PRESETS, machineFor } from '../../core/config.js';
import { defaultColour } from '../../core/scld2.js';
import { MATRIX_KEY } from '../../app/pc-keyboard.js';
import { keysFor, ENTER } from '../../tests/rom-compare/keymap.mjs';
import { homeRom, exRom } from '../../tests/lib.mjs';
import { BANK_SIZE, BANKS } from './layout.mjs';

export const VARS = { F_NOW: 0x1C00, F_END: 0x1C02, F_BEGIN: 0x1C04, F_EVENT: 0x1C06, F_VARIANT: 0x1C0A, F_PART: 0x1C0B, RESULT: 0x1D00 };

export function boot(made, { speed = 8, noise = true, without = [] } = {}) {
  const rom = new Uint8Array(readFileSync(new URL('../../roms/commands.bin', import.meta.url)));
  const m = machineFor({ ...PRESETS[0].slots, rom: 'stock-commands', speed, video: 'scld2', memory: 'plus-1792k' }, { home: homeRom, ex: exRom }, { commandRom: rom });
  const ram = m.memory.ram;
  const t = { m, ram, frames: 0 };
  t.run = (n, paint = false) => { for (let i = 0; i < n; i++) { m.video.videoOn = paint || i >= n - 2; m.runFrame(); t.frames++; } };
  t.hold = (names) => { for (const name of names) { const { row, bit } = MATRIX_KEY[name]; m.keyboard.matrix[row] &= ~(1 << bit); } };
  t.release = () => m.keyboard.matrix.fill(0x1F);
  t.chord = (names) => { t.hold(names); t.run(6); t.release(); t.run(6); };
  t.type = (text) => { for (const keys of keysFor(text)) t.chord(keys); t.chord(ENTER); };
  t.video = () => m.added.video.device ?? m.added.video;
  t.mem = () => m.added.memory;
  t.frameworkByte = (at) => t.mem().ram[BANKS.frame * BANK_SIZE + at];
  t.word = (at) => t.frameworkByte(at) | (t.frameworkByte(at + 1) << 8);
  t.now = () => t.word(VARS.F_NOW);
  t.result = (at) => t.frameworkByte(VARS.RESULT + at) | (t.frameworkByte(VARS.RESULT + at + 1) << 8);
  t.inShow = () => t.mem().slots[0] === BANKS.frame;
  t.run(200);
  if (noise) {                                               // the board clears neither added nor video memory
    const fill = (a, seed) => { for (let i = 0; i < a.length; i++) a[i] = (i * 31 + (i >> 7) * 17 + seed) & 255; };
    fill(t.mem().ram, 0x5A); fill(t.video().ram, 0x33);
  }
  m.added.storage.host.put(made.tapName, made.tap);
  for (const d of made.dats) if (!without.includes(d.name)) m.added.storage.host.put(d.name, d.bytes);
  return t;
}
export function state(t) {
  const s = t.m.cpu.state, v = t.video();
  return { iy: s.iy, im: s.im, i: s.i, mode: v.mode, link: v.link, base: t.m.bus.base, vbank: v.windowBase };
}
// the checks that the machine is BASIC's again
export function checkBasic(t, before, check, label) {
  const { m, ram } = t, v = t.video();
  check(m.cpu.state.pc < 0x4000, label + ': not in the ROM, pc ' + m.cpu.state.pc.toString(16));
  const now = state(t);
  check(now.im === 1 && now.iy === 0x5C3A && now.i === before.i, label + ': IM ' + now.im + ' IY ' + now.iy.toString(16) + ' I ' + now.i.toString(16));
  check(now.mode === before.mode && now.link === before.link, label + ': video mode ' + v.mode + ', link ' + v.link);
  check(!v.sprites.on, label + ': sprites on');
  check(now.vbank === before.vbank, label + ': video bank ($48) ' + now.vbank + ', was ' + before.vbank);
  check([...Array(256).keys()].every((n) => v.colour(n).join() === defaultColour(n).join()), label + ': palette not as it was');
  check(t.mem().slots.every((s) => s === 0xFF), label + ': memory slots ' + [...t.mem().slots]);
  check(now.base === before.base, label + ': CPU speed ' + now.base + ', was ' + before.base);
  check(m.sound.regs.slice(8, 11).every((x) => x === 0), label + ': AY volumes');
  check(ram[0x5C3A] === 0xFF, label + ': report is not 0 OK, ERR_NR ' + ram[0x5C3A]);
  t.type('{PRINT} 2+2');
  t.run(30);
  const shows4 = [0, 1, 2, 3, 4, 5, 6, 7].every((r) => ram[0x4000 + r * 256] === homeRom[0x3D00 + ('4'.charCodeAt(0) - 32) * 8 + r]);
  check(shows4, label + ': PRINT 2+2 did not show 4');
}
