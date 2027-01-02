// What verify.mjs does with a build of several parts: each part started by a key from the one before, its pictures and
// declared figures.
"use strict";
import { VARS } from './lab.mjs';
import { figures } from './checks.mjs';

export function report({ made, t, shot, until, starts, label, check }) {
  made.parts.forEach((part, i) => {
    until(t, starts[i] + 2);
    const begin = (t.word(VARS.F_BEGIN) + part.skip) & 0xFFFF;
    check(t.frameworkByte(VARS.F_PART) === i && begin === starts[i], part.name + ': did not start on its bar, part ' + t.frameworkByte(VARS.F_PART) + ' begin ' + begin);
    check(t.frameworkByte(VARS.F_VARIANT) === part.variant, part.name + ': variant ' + t.frameworkByte(VARS.F_VARIANT));
    until(t, starts[i] + Math.min(300, starts[i + 1] - starts[i] - 24));
    shot(t, label + '-' + String(i + 1).padStart(2, '0') + '-' + part.name);
    const f = figures(part.spec.checks, t.result, t.now() - starts[i], { budgets: false });
    console.log(label + ' ' + part.name + (part.variant ? ' (MEGAMIX)' : '') + ': ' + f.text + ' (lab)');
    for (const fail of f.fails) check(false, part.name + ': ' + fail);
    if (i + 1 < made.parts.length) { t.run(5); t.hold(['SPACE']); t.run(4); t.release(); t.run(5); }
  });
}
