// What verify.mjs does with a build of several parts that is not the show: each part's pictures and declared figures.
"use strict";
import { VARS } from './lab.mjs';
import { figures } from './checks.mjs';

export function report({ made, t, shot, until, starts, label, check }) {
  made.parts.forEach((part, i) => {
    until(t, starts[i] + 2);
    check(t.word(VARS.F_BEGIN) === starts[i], part.name + ': did not start on its bar, begin ' + t.word(VARS.F_BEGIN));
    until(t, starts[i] + Math.min(300, starts[i + 1] - starts[i] - 16));
    shot(t, label + '-' + part.name);
    const f = figures(part.spec.checks, t.result, t.now() - starts[i], { budgets: false });
    console.log(label + ' ' + part.name + ': ' + f.text + ' (lab)');
    for (const fail of f.fails) check(false, part.name + ': ' + fail);
    if (i + 1 < made.parts.length) { t.run(5); t.hold(['SPACE']); t.run(4); t.release(); t.run(5); }
  });
}
