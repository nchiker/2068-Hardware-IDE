// What verify.mjs (lab) and bench.mjs (HDL) hold a part to: the figures its spec declares (parts.mjs).
"use strict";

const SETTLE = 8;                       // frames a part may take before its first picture
const FRAME_HZ = 60.11;

// result(at) reads the part's 16-bit count at RESULT+at; elapsed: frames of the music clock since the part began.
// budgets: judge the lines (the bench's timing is the board's; the lab's is not).
export function figures(checks, result, elapsed, { budgets }) {
  const { rate, budget, at } = checks, fails = [];
  const pictures = result(at.pictures), late = at.late === undefined ? null : result(at.late),
    missed = at.missed === undefined ? null : result(at.missed), lines = at.lines === undefined ? null : result(at.lines);
  const least = Math.floor((elapsed - SETTLE) * rate / FRAME_HZ * 0.97);
  if (!(elapsed > 2 * SETTLE)) fails.push('ran only ' + elapsed + ' frames: too short to judge');
  if (!pictures || pictures < least) fails.push(pictures + ' pictures in ' + elapsed + ' frames, at ' + rate + ' a second at least ' + least + ' wanted');
  if (late) fails.push(late + ' lines late');
  if (missed) fails.push(missed + ' frames missed');
  if (budgets && budget !== undefined && !(lines <= budget)) fails.push(lines + ' lines a picture, the budget is ' + budget);
  const text = pictures + ' pictures in ' + elapsed + ' frames' + (late === null ? '' : ', ' + late + ' late') + (missed === null ? '' : ', ' + missed + ' missed')
    + (lines === null ? '' : ', ' + lines + ' lines' + (budget === undefined ? '' : ' of ' + budget));
  return { text, fails };
}
// the name a part's pictures go by, in verify.mjs and bench.mjs alike: the build, its place in it, its name
export const refName = (made, i) => made.showName + '-' + made.parts[i].index + '-' + made.parts[i].name;
