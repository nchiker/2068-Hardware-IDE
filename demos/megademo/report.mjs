// What verify.mjs does with the proofs' parts: their pictures, and their own counts read from bank 8.
"use strict";
import { VARS } from './lab.mjs';
import * as p1 from './parts/p1/art.mjs';

export function report({ made, t, shot, until, starts, label, check }) {
  made.parts.forEach((part, i) => {
    until(t, starts[i] + 2);
    check(t.word(VARS.F_BEGIN) === starts[i], part.name + ': did not start on its bar, begin ' + t.word(VARS.F_BEGIN));
    PARTS[part.name]?.({ t, shot, until, at: starts[i], name: label + '-' + part.name, check });
    if (i + 1 < made.parts.length) { t.run(5); t.hold(['SPACE']); t.run(4); t.release(); t.run(5); }
  });
}
const ring = ({ t, shot, until, at, name, check }) => {
  until(t, at + 90); shot(t, name);
  console.log(name + ': ring frames ' + t.result(4) + ', lines the ring was late for ' + t.result(0) + ', colours in the picture ' + p1.distinct());
  check(t.result(0) === 0 && t.result(4) > 30, name + ': ring');
};
const p2 = ({ t, shot, until, at, name, check }) => {
  until(t, at + 100); shot(t, name);
  console.log(name + ': frames ' + t.result(4) + ', lines come to late ' + t.result(0));
  check(t.result(0) === 0 && t.result(4) > 30, name + ': the sample loop');
};
const p3 = ({ t, shot, until, at, name, check }) => {
  until(t, at + 60); shot(t, name);
  until(t, at + 101); shot(t, name + '-b');
  console.log(name + ': pictures ' + t.result(4) + ', frames missed ' + t.result(2) + ', most lines used ' + t.result(0) + ' of 262');
  check(t.result(2) === 0 && t.result(4) > 30, name + ': 60 pictures a second');
};
const p5 = ({ t, shot, until, at, name, check }) => {
  until(t, at + 40); shot(t, name);
  until(t, at + 300); shot(t, name + '-b');
  console.log(name + ': pictures ' + t.result(4) + ', lines for the last ' + t.result(0) + ', most ' + t.result(2) + ' (the lab\'s timing)');
  check(t.result(4) > 20, name + ': pictures');
};
const PARTS = { p1: ring, p1b: ring, p2, p3, p5 };
