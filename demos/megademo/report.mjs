// What verify.mjs does with the proofs' parts: their figures and pictures.
"use strict";
export function report({ t, shot, until, starts, label }) {
  until(t, starts[0] + 30); shot(t, label + '-part1');
}
