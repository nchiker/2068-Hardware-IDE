// Throwaway (docs/APP_FILES_PLAN.md step 1). LeapNext is only read: its harness, build and symbols.
"use strict";
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';

export const LN = process.env.LEAPNEXT ?? homedir() + '/Projects/LeapNext';
export const H = await import(LN + '/tools/machine.mjs');
const B = LN + '/out/build/';
export const SY = H.syms(B + 'exrom.sym', B + 'home.sym');
export const S = (n) => { const v = SY.get(n); if (v === undefined) throw new Error('no symbol ' + n); return v; };
const bytes = (n) => new Uint8Array(readFileSync(B + n));
const IMAGES = { home: bytes('leapnext-0.rom'), ex: bytes('leapnext-1.rom'), banks: bytes('leapnext-banks.bin') };
export const BANK = 0x2000;

// HOME with V2_ERR_CURSOR's last jump (to V2_SET_EDIT_FROM_INDEX, which reads source) made a return.
function noErrorLine() {
  const home = IMAGES.home.slice(), from = S('V2_ERR_CURSOR'), to = S('V2_SET_EDIT_FROM_INDEX');
  for (let a = from; a < from + 32; a++) if (home[a] === 0xC3 && home[a + 1] === (to & 255) && home[a + 2] === to >> 8) { home[a] = 0xC9; return { ...IMAGES, home }; }
  throw new Error('the jump to patch was not found');
}

// A booted machine with the board's memory (224 banks), its added memory filled with `junk` before the boot.
export function boot(junk, disk, fixErr) {
  const m = H.fullMachine({ ...(fixErr ? noErrorLine() : IMAGES), memory: 'plus-1792k', ...(disk ? { disk } : {}) });
  H.poisonAddedRam(m, junk);
  const F = H.fileKit(m, SY);
  F.boot();
  return { m, F, banks: m.added.memory.ram };
}

// Types RUN and stops at the point just before the program starts (arrays bound, code not yet entered).
export function toEntry(t, lines) {
  t.F.setProgram(lines);
  H.typeKeys(t.m, SY, [...Buffer.from('RUN', 'latin1')], { maxInstr: 300_000_000 });
  t.F.wait();
  H.poke(t.m, S('KBD_LASTK'), [13]); H.poke(t.m, S('KBD_KEYHIT'), [1]);
  const r = H.runUntil(t.m, [S('V2_COMPILE_RUN.base')], { maxInstr: 2_000_000_000 });
  if (r.status !== 'HIT') throw new Error('the entry point was not reached: ' + t.F.rows().filter(Boolean).join(' | '));
  return t;
}

// Runs from the entry point to the next key wait; the screen's rows.
export function finish(t) {
  const r = H.runUntil(t.m, [S('IO_READ_KEY')], { maxInstr: 200_000_000 });
  if (r.status !== 'HIT') throw new Error('no key wait after the run');
  return t.F.rows().join('\n').replace(/\n+$/, '');
}

// Runs of differing bytes between two arrays as [start, end) pairs, gaps under `gap` joined.
export function diff(a, b, from = 0, to = a.length, gap = 16) {
  const out = [];
  for (let i = from; i < to; i++) if (a[i] !== b[i]) {
    const last = out[out.length - 1];
    if (last && i - last[1] < gap) last[1] = i + 1; else out.push([i, i + 1]);
  }
  return out;
}
