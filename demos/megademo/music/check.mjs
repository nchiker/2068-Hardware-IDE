#!/usr/bin/env node
// The score's own check: the show's shape and beat are the approved film's, it fits, and it keeps the rules.
//   node demos/megademo/music/check.mjs
"use strict";
import { pack } from '../lib/stream.mjs';
import { BANK_SIZE, FRAMES_A_BAR } from '../layout.mjs';
import { score as film, SECTIONS as FILM } from '../film/music.mjs';
import { SECTIONS, TOTAL_BARS, MIX, events, beats, part } from './score.mjs';
import { twistSamples, twistBars, BAR_BYTES } from './samples.mjs';
import { cues } from './cues.mjs';
import { readFileSync } from 'node:fs';

let failed = 0;
const check = (ok, what) => { if (!ok) { failed++; console.log('FAIL: ' + what); } };
check(TOTAL_BARS === 140, TOTAL_BARS + ' bars');

// every kick and snare where the film had it
const f = film();
const here = { kicks: [], snares: [] };
for (const s of SECTIONS) {
  const b = beats(events(s.name)), at = s.startBar * FRAMES_A_BAR;
  for (const k of ['kicks', 'snares']) here[k].push(...b[k].map((x) => x + at));
  check(FILM.find((x) => x.name === s.name).start === at, s.name + ' starts elsewhere in the film');
}
check(String(here.kicks) === String(f.kicks), 'kicks differ from the film: ' + here.kicks.length + ' and ' + f.kicks.length);
check(String(here.snares) === String(f.snares), 'snares differ from the film: ' + here.snares.length + ' and ' + f.snares.length);
console.log(here.kicks.length + ' kicks (the film ' + f.kicks.length + '), ' + here.snares.length + ' snares (the film ' + f.snares.length + ')');

// the stream: size, writes a frame, the second AY in TWIST, first frames
const scores = SECTIONS.map((s) => part(s.bars, { name: s.name }));
const tune = pack(scores);
let most = 0, total = 0, mostTwist = 0;
scores.forEach((frames, i) => {
  const name = SECTIONS[i].name;
  check(frames.length === SECTIONS[i].bars * FRAMES_A_BAR, name + ': ' + frames.length + ' frames');
  const first = new Set(frames[0].map(([r]) => r));
  const want = [...Array(11).keys()].flatMap((r) => name === 'TWIST' ? [r] : [r, 0x80 + r]);
  check(want.every((r) => first.has(r)), name + ': its first frame does not set every register');
  for (const regs of frames) {
    most = Math.max(most, regs.length); total += regs.length;
    if (name === 'TWIST') { mostTwist = Math.max(mostTwist, regs.length); check(regs.every(([r]) => r < 0x80), 'TWIST writes the second AY'); }
    check(regs.every(([r, v]) => (r <= 13 || (r >= 0x80 && r <= 0x8D)) && v >= 0 && v <= 255 && Number.isInteger(v)), name + ': a bad write ' + JSON.stringify(regs));
  }
});
const mixes = MIX.map((name) => part(1, { name, variant: 1 }));
for (const m of mixes) for (const regs of m) most = Math.max(most, regs.length);
check(mixes[MIX.indexOf('TWIST')].every((regs) => regs.every(([r]) => r < 0x80)), 'the TWIST bar of MEGAMIX writes the second AY');
const asCuts = pack(scores.flatMap((s, i) => SECTIONS[i].name === 'MEGAMIX' ? mixes : [s]));
for (const [what, t] of [['one MEGAMIX part', tune], ['MEGAMIX as eight entries', asCuts]]) {
  check(t.bytes.length <= 16 * BANK_SIZE, what + ': ' + t.bytes.length + ' bytes');
  console.log(what + ': ' + t.end + ' frames, ' + t.bytes.length + ' bytes of 131072');
}
check(most <= 32, most + ' writes in a frame');
console.log('writes a frame: ' + (total / tune.end).toFixed(1) + ' mean, ' + most + ' most (TWIST ' + mostTwist + '; the build allows 60)');

// samples and cues
const bars = twistBars(), whole = twistSamples(12);
check(whole.length === 12 * BAR_BYTES, 'samples ' + whole.length);
check(bars.order.every((k, b) => Buffer.from(bars.bytes.subarray(k * BAR_BYTES, (k + 1) * BAR_BYTES)).equals(Buffer.from(whole.subarray(b * BAR_BYTES, (b + 1) * BAR_BYTES)))), 'twistBars differs from twistSamples');
console.log('TWIST samples: ' + whole.length + ' bytes whole; as ' + bars.bytes.length / BAR_BYTES + ' bars ' + bars.bytes.length + ' bytes (' + Math.ceil(bars.bytes.length / BANK_SIZE) + ' banks), order ' + bars.order + ', MEGAMIX ' + bars.mix);
for (const { name } of SECTIONS) check(readFileSync(new URL('cues/' + name.toLowerCase() + '.inc', import.meta.url), 'utf8') === cues(name), 'cues/' + name.toLowerCase() + '.inc is stale: node music/cues.mjs');
console.log(failed ? failed + ' checks failed' : 'all checks passed');
process.exitCode = failed ? 1 : 0;
