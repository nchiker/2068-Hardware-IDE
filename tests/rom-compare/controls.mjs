// Controls, run every time: they show that this run can tell "same" from "different". A failed control makes the
// run invalid (exit 2), whatever the cases said.
"use strict";

import { isDeepStrictEqual } from 'node:util';
import { createRig, runCase, runPair, judgeReference } from './rig.mjs';
import { compare } from './observe.mjs';

export const CONTROL_CASES = Object.freeze([
  { id: 'control-report', covers: ['PRINT'], kinds: ['E'], steps: [{ enter: '{PRINT} 1e38*10' }], witness: { report: /^6 Number too big/ } },
  { id: 'control-token', covers: ['PRINT'], kinds: ['N'], steps: [{ enter: '10 {PRINT} 1' }], witness: { screen: /10. PRINT +1/ } },
  { id: 'control-font', covers: ['PRINT'], kinds: ['N'], steps: [{ enter: '{PRINT} 77' }], witness: { screen: /^77$/m } },
  { id: 'control-rnd', covers: ['RANDOMIZE', 'RND'], kinds: ['N'], steps: [{ enter: '{RANDOMIZE} 1' }, { enter: '{PRINT} {RND}' }], witness: { screen: /^\.0022735596$/m } },
  { id: 'control-name', covers: ['SAVE'], kinds: ['E'], steps: [{ enter: '{SAVE} "abcdefghijk"' }], witness: { report: /^F Invalid file name/ } },
  {
    id: 'control-mixed', covers: ['LET', 'BORDER', 'PLOT', 'SOUND', 'OUT', 'BEEP', 'POKE', 'PAUSE', 'RUN'], kinds: ['N'],
    steps: [
      { enter: '10 {LET} a=7: {BORDER} 2: {PLOT} 9,9: {SOUND} 0,5;8,3' },
      { enter: '20 {OUT} 95,3: {BEEP} .05,0: {POKE} 65368,170' },
      { enter: '30 {PAUSE} 20: {PRINT} "done";a' },
      { enter: '{RUN}', timed: true },
    ],
    witness: { report: /^0 OK, 30:2/, screen: /^done7$/m },
  },
]);

// A mistyped case: the witness must fail, and the case must come out invalid, not "same".
const MISTYPED = { id: 'control-mistyped', covers: ['PRINT'], kinds: ['S'], steps: [{ enter: '{PRINT} 2**3' }], witness: { report: /^0 OK/ } };

const byId = (id) => CONTROL_CASES.find((c) => c.id === id);

// Damaged copies of the reference. Each place is found by searching: `find` must occur exactly once.
const text = (s) => Array.from(s, (c) => c.charCodeAt(0));
const withEndBit = (s) => [...text(s.slice(0, -1)), s.charCodeAt(s.length - 1) | 0x80];
export const MUTANTS = Object.freeze([
  { name: 'report message letter', rom: 'home', find: withEndBit('Number too big'), at: 1, flip: 0x01, caughtBy: 'control-report' },
  // "PRINT" alone also ends "LPRINT", so the end of the word before it ("POKE") is part of the search.
  { name: 'token table letter', rom: 'home', find: [...withEndBit('E'), ...withEndBit('PRINT')], at: 4, flip: 0x01, caughtBy: 'control-token' },
  // The glyph of "7" in the font: found by its address in the character set at $3D00.
  { name: 'one font byte', rom: 'home', glyph: '7', row: 1, flip: 0x01, caughtBy: 'control-font' },
  // RND multiplies the seed by 75 ($34 $37 $16 is that number in the calculator's short form).
  { name: 'HOME behaviour byte (RND multiplier)', rom: 'home', find: [0x34, 0x37, 0x16, 0x04], at: 2, flip: 0x01, caughtBy: 'control-rnd' },
  // SAVE refuses a name longer than 10: LD HL,-10 / DEC BC / ADD HL,BC / INC BC / JR NC.
  { name: 'EXROM behaviour byte (tape name length)', rom: 'ex', find: [0x21, 0xF6, 0xFF, 0x0B, 0x09, 0x03, 0x30], at: 1, flip: 0x03, caughtBy: 'control-name' },
]);

function placeOf(rom, mutant) {
  if (mutant.glyph) {
    const at = 0x3D00 + (mutant.glyph.charCodeAt(0) - 32) * 8;
    return rom.subarray(at, at + 8).some((b) => b !== 0) ? at + mutant.row : -1;
  }
  const hay = Buffer.from(rom), needle = Buffer.from(mutant.find), first = hay.indexOf(needle);
  return first >= 0 && hay.indexOf(needle, first + 1) < 0 ? first + mutant.at : -1;
}

function damaged(roms, mutant) {
  const copy = { home: Uint8Array.from(roms.home), ex: Uint8Array.from(roms.ex), font: roms.font };
  if (mutant.set !== undefined) {                                        // --extra-mutant: a given byte
    if (copy[mutant.rom][mutant.offset] === mutant.set) return null;
    copy[mutant.rom][mutant.offset] = mutant.set;
  } else {
    const at = placeOf(copy[mutant.rom], mutant);
    if (at < 0) return null;
    copy[mutant.rom][at] ^= mutant.flip;
  }
  return copy;
}

export const copyOf = (roms) => ({ home: Uint8Array.from(roms.home), ex: Uint8Array.from(roms.ex), font: roms.font });

// -> [{ name, ok, detail }]. identity: results of reference against its byte copy for the case files' subset,
// run by the caller (they can use workers).
export function runControls({ refRig, channels, identity = [], extraMutants = [] }) {
  const results = [];
  const add = (name, ok, detail = '') => results.push({ name, ok, detail });
  const twin = createRig(copyOf(refRig.roms), { channels });
  const fields = (r) => [...new Set(r.diffs.map((d) => d.field))].join(', ');

  // (a) a byte copy gives no differences, also when the candidate starts a few frames late
  const own = [...CONTROL_CASES.map((c, i) => runPair(refRig, twin, c, { delay: i % 8 }))];
  for (let delay = 1; delay <= 7; delay++) own.push(runPair(refRig, twin, byId('control-mixed'), { delay }));
  const bad = [...own, ...identity].filter((r) => r.status === 'different' || (r.status === 'invalid' && r.id.startsWith('control-')));
  add('reference against its byte copy, candidate started 0-7 frames late', bad.length === 0,
    bad.length ? bad.slice(0, 5).map((r) => `${r.id}: ${r.status} ${fields(r) || r.why}`).join('; ')
      : `${own.length} control runs, ${identity.filter((r) => r.status === 'same').length} from case files`);

  // (c) two runs of one case give identical observations
  const one = runCase(refRig, byId('control-mixed')), two = runCase(refRig, byId('control-mixed'));
  add('two runs of one case are identical', one.status === 'ok' && isDeepStrictEqual(one.checkpoints, two.checkpoints), one.why);

  // (d) a machine from the snapshot behaves as one that really booted
  const cold = createRig(refRig.roms, { channels, snapshot: false });
  const real = runCase(cold, byId('control-mixed')), snap = runCase(refRig, byId('control-mixed'));
  const apart = real.status === 'ok' && snap.status === 'ok' && real.checkpoints.length === snap.checkpoints.length
    ? real.checkpoints.flatMap((o, i) => compare(o, snap.checkpoints[i])) : null;
  add('boot snapshot equals a real boot', apart !== null && apart.length === 0,
    apart === null ? `${real.why} ${snap.why}`.trim() : apart.map((d) => d.field).join(', '));

  // (e) a mistyped case is invalid, not "same"
  const typo = runPair(refRig, twin, MISTYPED);
  add('a mistyped case is invalid (witness fails)', typo.status === 'invalid' && typo.why.startsWith('witness failed'), `${typo.status} ${typo.why}`);

  // Every control case must itself be sound on the reference, or a "caught" mutant proves nothing.
  for (const c of CONTROL_CASES) {
    const run = judgeReference(refRig, c);
    if (run.status !== 'ok') add(`${c.id} on the reference`, false, run.why);
  }

  // (b) damaged copies are each caught by a named case. The allow list is not applied.
  for (const mutant of [...MUTANTS, ...extraMutants]) {
    const roms = damaged(refRig.roms, mutant);
    if (!roms) { add(`damaged copy: ${mutant.name}`, false, 'its place was not found in the reference'); continue; }
    const rig = createRig(roms, { channels });
    if (rig.bootProblem) { add(`damaged copy: ${mutant.name}`, false, 'it does not boot, so the named case proves nothing'); continue; }
    const r = runPair(refRig, rig, byId(mutant.caughtBy));
    add(`damaged copy: ${mutant.name}`, r.status === 'different',
      r.status === 'different' ? `caught by ${mutant.caughtBy} (${fields(r)})` : `NOT caught by ${mutant.caughtBy}: ${r.status} ${r.why}`.trim());
  }
  return results;
}
