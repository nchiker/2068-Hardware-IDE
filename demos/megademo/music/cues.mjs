#!/usr/bin/env node
// Writes music/cues/<scene>.inc from the score: every kick, snare and bar, for the scenes to move to.
//   node demos/megademo/music/cues.mjs
//
// In a part:  include "music/cues/solids.inc"   (frames are counted from the part's start, F_NOW - F_BEGIN)
//   CUE_BARS                  bars of the scene, 96 frames each; a beat is 24
//   cue_kicks, cue_snares     words, rising, ended by $FFFF: keep a pointer and step it while the word <= the frame
//   mix_kicks, mix_snares     the same for the scene's one bar of MEGAMIX (only the eight scenes in it)
"use strict";
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SECTIONS, MIX, events, window, beats } from './score.mjs';

const OUT = fileURLToPath(new URL('cues/', import.meta.url));
const table = (label, list) => {
  let s = label + ':\n';
  for (let i = 0; i < list.length; i += 12) s += '        dw ' + list.slice(i, i + 12).join(',') + '\n';
  return s + '        dw $FFFF\n';
};
export function cues(name) {
  const ev = events(name), b = beats(ev), m = MIX.indexOf(name);
  let s = '; made by music/cues.mjs from the score: do not edit\nCUE_BARS equ ' + ev.bars + '\n' + table('cue_kicks', b.kicks) + table('cue_snares', b.snares);
  if (m >= 0) { const x = beats(window(events('MEGAMIX'), m, 1)); s += table('mix_kicks', x.kicks) + table('mix_snares', x.snares); }
  return s;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(OUT, { recursive: true });
  for (const { name } of SECTIONS) writeFileSync(OUT + name.toLowerCase() + '.inc', cues(name));
  console.log(SECTIONS.length + ' cue files in ' + OUT);
}
