#!/usr/bin/env node
// The lab check, by the keys the owner types: CLASSIC + * COMMANDS, the files on c:, J "c:sunrise" ENTER.
//   node demos/megademo/verify.mjs                    the show: parts change on the bar, a key skips, Q and Esc leave
//   node demos/megademo/verify.mjs --part N           only the show's part N
//   node demos/megademo/verify.mjs --show NAME        one part by itself
//   node demos/megademo/verify.mjs --show proofs [--part N]
//   node demos/megademo/verify.mjs --show loadtime    the four full files, read and checked
// Memory and video memory are filled with noise first. Pictures go to shots/. The lab's timing is not the board's:
// budgets are judged by bench.mjs.
"use strict";
import { mkdirSync } from 'node:fs';
import { keysFor, ENTER } from '../../tests/rom-compare/keymap.mjs';
import { build, HERE } from './build.mjs';
import { boot, state, checkBasic, VARS } from './lab.mjs';
import { writeFileSync } from 'node:fs';
import { saveLab, labRgb } from './lib/png.mjs';
import { figures, refName } from './checks.mjs';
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
const plain = (rgb) => {                                       // one colour all over the picture area?
  const first = 3 * (640 * 240 + 320);
  for (let y = 60; y < 420; y += 3) for (let x = 70; x < 570; x += 3) { const at = 3 * (640 * y + x); if (rgb[at] !== rgb[first] || rgb[at + 1] !== rgb[first + 1] || rgb[at + 2] !== rgb[first + 2]) return false; }
  return true;
};

function start(t) {
  t.type('{LOAD} "c:' + made.show.tap.toLowerCase() + '"');
  const entered = t.frames;
  while (!t.inShow() && t.frames - entered < 4000) t.run(1);
  check(t.inShow(), 'the show did not start; pc ' + t.m.cpu.state.pc.toString(16));
  return t.frames - entered;
}
// run until the show's clock reaches frame f
const until = (t, f, most = 20000) => { let n = 0, last = t.now(); while (t.now() < f && t.now() >= last && n++ < most && t.inShow()) { last = t.now(); t.run(1); } };      // (never past the show's going round)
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
  if (n === BANKS.frame || BANKS.code.includes(n)) continue;              // the framework and the parts keep variables in their banks
  const ram = t.mem().ram.subarray(n * 8192, (n + 1) * 8192);
  check(Buffer.from(ram).equals(Buffer.from(bytes)), 'bank ' + n + ' differs from the file');
}

const starts = [...made.starts.map((s) => s.frame), made.end];
// One round of the show from a clean start, every part: its movement figure, its cut, and the picture bench.mjs
// compares with (shots/<build>-<place>-<part>.rgb, 30 frames after its first picture).
function movements() {
  const m = boot(made);
  start(m);
  const seen = made.parts.map(() => ({ measure: meter(), frames: 0, sampled: 0, cut: null, blank: false, shown: 0 }));
  const upAt = [];                                                            // the video frame at which each part's time came
  let last = 0;
  for (let n = 0, i = 0; m.inShow() && n < 100000; n++) {
    m.run(1);
    const now = m.now();
    if (now < last || now >= made.end) break;                                 // round again: done
    last = now;
    const at = made.starts.findIndex((s) => s.frame === m.word(VARS.F_BEGIN));
    if (at < i) continue;
    i = at;
    const rgb = labRgb(m.m), p = seen[i], before = made.starts[i].frame > now || now >= starts[i + 1], bare = plain(rgb);
    for (let j = 1; j < made.parts.length; j++) if (upAt[j] === undefined && now >= starts[j]) upAt[j] = n;
    if (p.cut === null && i) {
      // the first picture is the first that is not plain AFTER a plain one: the last part's picture left standing does not count
      if (bare) p.blank = true;
      else if (p.blank && !before) p.cut = n - upAt[i];
      else if (!before && n - upAt[i] > 60) p.cut = -1;                        // never went plain
    }
    if (!before && (!i || p.cut !== null)) {
      if (p.frames++ >= p.sampled * 60.11 / RATE) { p.sampled++; p.measure.add(greys(rgb)); }
      if (!bare && p.shown++ === 30) { m.run(1, true); saveLab(m.m, shots + '/' + refName(made, i) + '.png'); }
    }
  }
  made.parts.forEach((part, i) => {
    const c = part.spec.checks, p = seen[i], figure = p.measure.result(), who = label + ' part ' + part.index + ' ' + part.name;
    console.log(who + ' (variant ' + part.variant + '): ' + movement(figure) + (i ? '; cut to first picture ' + (p.cut === -1 ? 'unknown, never plain' : p.cut + ' frames') : ''));
    check(p.frames > 0 && p.shown > 30, who + ': never ran');
    if (c.movement !== false) check(figure.mean >= 5 && figure.longest <= 0.25, who + ': too still, ' + movement(figure) + ' (5% or more, never still over 0.25 s)');
    if (i && made.parts[i - 1].spec.checks.cut !== false) check(p.cut !== null && p.cut >= 0 && p.cut <= 6, who + ': the cut into it ' + (p.cut === -1 || p.cut === null ? 'never showed a plain screen' : 'took ' + p.cut + ' frames, at most 6'));
  });
}

// a build of one part: it runs, holds its figures, a key starts it again, Q leaves
function onePart() {
  const p = made.parts[0], c = p.spec.checks, begin = made.starts[0].frame, length = made.end - begin;
  until(t, begin + Math.min(150, length - 16)); shot(t, refName(made, 0) + '-alone');
  check(t.frameworkByte(VARS.F_VARIANT) === p.variant, 'variant ' + t.frameworkByte(VARS.F_VARIANT));
  const f = figures(c, t.result, t.now() - begin, { budgets: false });
  console.log(label + ' ' + p.name + ': ' + f.text + ' (lab)');
  for (const fail of f.fails) check(false, p.name + ': ' + fail);
  t.hold(['SPACE']); t.run(4); t.release(); t.run(60);        // (a proof leaves by a fade)
  check(t.inShow() && t.now() < begin + 60, 'SPACE did not start the part again: now ' + t.now());
  t.hold(['Q']); t.run(20); t.release(); t.run(150);
  check(!t.inShow(), 'Q did not leave');
  checkBasic(t, before, check, 'Q');
}

if (made.parts.length === 1) {
  onePart();
} else if (showName === 'sunrise') {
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
