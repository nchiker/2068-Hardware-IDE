#!/usr/bin/env node
// The lab check, by the keys the owner types: CLASSIC + * COMMANDS, the files on c:, J "c:sunrise" ENTER.
//   node demos/megademo/verify.mjs                    the show: parts change on the bar, a key skips, Q and Esc leave
//   node demos/megademo/verify.mjs --show proofs [--part N]
//   node demos/megademo/verify.mjs --show loadtime    the four full files, read and checked
// Memory and video memory are filled with noise first. Pictures go to shots/. The lab's timing is not the board's:
// budgets are judged by bench.mjs.
"use strict";
import { mkdirSync } from 'node:fs';
import { keysFor, ENTER } from '../../tests/rom-compare/keymap.mjs';
import { build, HERE } from './build.mjs';
import { boot, state, checkBasic, VARS } from './lab.mjs';
import { saveLab, labRgb } from './lib/png.mjs';
import { RATE, greys, meter, movement } from './lib/motion.mjs';
import { BANKS } from './layout.mjs';
import { report } from './report.mjs';

const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf(n); return i < 0 ? d : args[i + 1]; };
const showName = opt('--show', 'sunrise'), part = +opt('--part', 0), shots = opt('--shots', HERE + 'shots');
mkdirSync(shots, { recursive: true });
let failed = 0;
const check = (ok, what) => { if (!ok) { failed++; console.log('FAIL: ' + what); } };
const made = build(showName, { part, log: console.log });
const label = showName + (part ? '-' + part : '');

function start(t) {
  t.type('{LOAD} "c:' + made.show.tap.toLowerCase() + '"');
  const entered = t.frames;
  while (!t.inShow() && t.frames - entered < 4000) t.run(1);
  check(t.inShow(), 'the show did not start; pc ' + t.m.cpu.state.pc.toString(16));
  return t.frames - entered;
}
// run until the show's clock reaches frame f
const until = (t, f, most = 20000) => { let n = 0; while (t.now() < f && n++ < most && t.inShow()) t.run(1); };
const shot = (t, name) => { t.run(2, true); saveLab(t.m, shots + '/' + name + '.png'); };

const t = boot(made);
const before = state(t);
let loadShown = false, timeShown = false;
for (const keys of keysFor('{LOAD} "c:' + made.show.tap.toLowerCase() + '"')) t.chord(keys);
t.hold(ENTER); t.run(4); t.release();
const entered = t.frames;
while (!t.inShow() && t.frames - entered < 6000) {
  t.run(1);
  // the loading screen, once some of the horizon is drawn; in a timing build also the time it says
  if (!loadShown && t.ram[0x4C80 + 8] === 0xFF) { shot(t, label + '-loading'); loadShown = true; }
  if (made.show.showtime && !timeShown && !t.inShow() && [0, 1, 2, 3].some((i) => t.ram[0x5304 + i])) { t.run(20); shot(t, label + '-loadtime'); timeShown = true; }
}
check(t.inShow(), 'the show did not start; pc ' + t.m.cpu.state.pc.toString(16));
console.log('ENTER to the show: ' + ((t.frames - entered) / 60.11).toFixed(2) + ' s in the lab (the card\'s speed is invented there)');

// every bank of the files is where the files say, as read
for (const [n, bytes] of made.banks) {
  if (n === 8) continue;                                                  // the framework has its variables in it by now
  const ram = t.mem().ram.subarray(n * 8192, (n + 1) * 8192);
  if (showName === 'loadtime' || n < BANKS.data) check(Buffer.from(ram).equals(Buffer.from(bytes)), 'bank ' + n + ' differs from the file');
}

const starts = [...made.starts.map((s) => s.frame), made.end];
// One round of the show from a clean start, every part: its movement figure, and the video frames from the moment a
// part's time is up to the first picture of the next one that is not one plain colour.
function movements() {
  const m = boot(made);
  start(m);
  const plain = (rgb) => {
    const first = 3 * (640 * 240 + 320);
    for (let y = 60; y < 420; y += 3) for (let x = 70; x < 570; x += 3) { const at = 3 * (640 * y + x); if (rgb[at] !== rgb[first] || rgb[at + 1] !== rgb[first + 1] || rgb[at + 2] !== rgb[first + 2]) return false; }
    return true;
  };
  const seen = made.parts.map(() => ({ measure: meter(), frames: 0, sampled: 0, cut: null }));
  let timeUp = null;                                                          // frames since the last part's time was up
  for (let n = 0, i = 0; m.inShow() && n < 100000; n++) {
    m.run(1);
    const at = made.starts.findIndex((s) => s.frame === m.word(VARS.F_BEGIN));
    if (at < i) break;                                                        // round again: done
    i = at;
    const rgb = labRgb(m.m), p = seen[i], before = made.starts[i].frame > m.now() || m.now() >= starts[i + 1];
    if (timeUp !== null) timeUp++;
    if (timeUp === null && m.now() >= starts[i + 1]) timeUp = 0;
    if (p.cut === null && i && !before && !plain(rgb)) { p.cut = timeUp ?? 0; timeUp = null; }
    if (!before && (!i || p.cut !== null) && p.frames++ >= p.sampled * 60.11 / RATE) { p.sampled++; p.measure.add(greys(rgb)); }
  }
  made.parts.forEach((part, i) => {
    console.log(label + ' part ' + (i + 1) + ' ' + part.name + ' (variant ' + part.variant + '): ' + movement(seen[i].measure.result()) + (i ? '; cut to first picture ' + seen[i].cut + ' frames' : ''));
    check(seen[i].frames > 0, part.name + ': never ran');
  });
}

if (showName === 'sunrise') {
  until(t, starts[0] + 60); shot(t, label + '-part1');
  until(t, starts[1] - 2); check(t.now() < starts[1], 'part 1 clock');
  until(t, starts[1] + 60); shot(t, label + '-part2');
  check(t.word(VARS.F_BEGIN) === starts[1], 'part 2 did not start on its bar: ' + t.word(VARS.F_BEGIN));
  until(t, starts[2] + 60); shot(t, label + '-part3');
  check(t.word(VARS.F_BEGIN) === starts[2] && t.frameworkByte(VARS.F_VARIANT) === 1 && made.parts[2].code === made.parts[0].code, 'the part listed twice: begin ' + t.word(VARS.F_BEGIN) + ' variant ' + t.frameworkByte(VARS.F_VARIANT));
  until(t, starts[2] + 80);
  // round the end to part 1
  let n = 0; while (t.word(VARS.F_BEGIN) !== 0 && n++ < 600) t.run(1);
  check(t.word(VARS.F_BEGIN) === 0 && t.now() < 100, 'the show did not go round: begin ' + t.word(VARS.F_BEGIN) + ' now ' + t.now());
  // a key goes to the next part, and the music with it
  t.run(30); t.hold(['SPACE']); t.run(4); t.release(); t.run(40);
  check(t.word(VARS.F_BEGIN) === starts[1] && t.now() >= starts[1] && t.now() < starts[1] + 90, 'SPACE: begin ' + t.word(VARS.F_BEGIN) + ' now ' + t.now());
  shot(t, label + '-skipped');
  t.hold(['Q']); t.run(8); t.release(); t.run(120);
  check(!t.inShow(), 'Q did not leave');
  checkBasic(t, before, check, 'Q');
  shot(t, label + '-after-q');
  // again, and out by Esc (CAPS SHIFT first, as a hand does)
  start(t);
  until(t, 60);
  t.hold(['CS']); t.run(3); t.hold(['SPACE']); t.run(8); t.release(); t.run(120);
  check(!t.inShow(), 'Esc did not leave');
  checkBasic(t, before, check, 'Esc');
  // a missing and a damaged file say so and go back to BASIC
  for (const [kind, without] of [['missing', [made.dats[0].name]], ['damaged', []]]) {
    const b = boot(made, { without }), was = state(b);
    if (kind === 'damaged') { const bad = Uint8Array.from(made.dats[0].bytes); bad[300] ^= 1; b.m.added.storage.host.put(made.dats[0].name, bad); }
    b.type('{LOAD} "c:' + made.show.tap.toLowerCase() + '"');
    b.run(400);
    check(!b.inShow(), kind + ': the show started');
    shot(b, label + '-' + kind);
    b.chord(ENTER); b.run(200);
    checkBasic(b, was, check, kind);
  }
} else {
  report({ made, t, shot, until, starts, label, check });
  t.hold(['Q']); t.run(20); t.release(); t.run(150);
  check(!t.inShow(), 'Q did not leave');
  checkBasic(t, before, check, 'Q');
}
if (showName !== 'loadtime') movements();
console.log(failed ? failed + ' checks failed' : 'all checks passed');
process.exitCode = failed ? 1 : 0;
