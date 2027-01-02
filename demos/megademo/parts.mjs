// The parts the builds are made of. A part is either in the table below (step A's dummies and proofs) or has its own
// parts/<name>/spec.mjs, whose default export is its spec: a new scene adds its folder and edits no shared file.
// Only the parts a build uses are loaded, so one builder's unfinished art stops nobody else.
//
// A spec:
//   asm       the source (from demos/megademo/)          bars     its length in the show
//   mode      the SCLD 2 mode it shows (sets the caption limit)    defines  for sjasmplus
//   data()    named blocks of added memory: BANK_<name> is each one's first bank. A block may be a function of the
//             banks given so far. include(dir) writes files the source includes.
//   scratch   n banks it may use as it likes: BANK_SCRATCH (not loaded from the files; shared by all parts)
//   samples   true: it plays sound on the second AY's volumes, so the score may not write $87-$8A while it runs
//   checks    what verify.mjs and bench.mjs hold it to:
//               rate      pictures a second
//               budget    lines a picture may take (judged on the bench)
//               at        offsets in RESULT of the part's counts: pictures (needed), late, missed, lines
//               same      percent of the bench's picture that must match the lab's, or false: it moves, not compared
//               movement  false: no movement figure asked (default: 5% or more, never still over 0.25 s)
//               cut       false: its way out is not a scene's cut (default: plain, then the next picture in 6 frames)
"use strict";
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';

const require = createRequire(import.meta.url);
const art = (name) => require('./parts/' + name + '/art.mjs');          // loaded only when its data is asked for
const dawn = (tall) => () => { const p1 = art('p1'); return { PIC: p1.picture(tall), STREAM: p1.stream(), SHAPE: p1.shapes(), FIXED: p1.fixed() }; };
const dummy = (v) => ({ asm: 'parts/dummy/part.asm', defines: { VARIANT: v }, bars: 2, mode: 2, checks: { rate: 60, at: { pictures: 4 }, same: false, movement: false } });   // (placeholders, not scenes; their cuts are held to the rule)
const proof = (more) => ({ movement: false, cut: false, ...more });     // step A's proofs are not scenes

const TABLE = {
  dummy1: dummy(1),
  dummy2: dummy(2),
  p1: { asm: 'parts/p1/part.asm', defines: { MODE: 6 }, bars: 8, mode: 6, data: dawn(true), checks: proof({ rate: 60, at: { pictures: 4, late: 0 }, same: 99.9 }) },
  p1b: { asm: 'parts/p1/part.asm', defines: { MODE: 4 }, bars: 8, mode: 4, data: dawn(false), checks: proof({ rate: 60, at: { pictures: 4, late: 0 }, same: 99.9 }) },
  p2: { asm: 'parts/p2/part.asm', bars: 8, mode: 2, scratch: 1, samples: true, checks: proof({ rate: 60, at: { pictures: 4, late: 0 }, same: false }),
    data: () => { const p2 = art('p2'); return { RIBBON: p2.ribbon(), TAB: p2.tables(), PIC: p2.picture(), SAMPLE: p2.choir() }; } },
  p3: { asm: 'parts/p3/part.asm', bars: 8, mode: 2, checks: proof({ rate: 60, budget: 262, at: { pictures: 4, missed: 2, lines: 0 }, same: false }),
    data: () => { const p3 = art('p3'); return { RING: p3.ring(), SEA: p3.sea(), WAVES: (bank) => p3.waves(bank.SEA), PAL: p3.palette() }; } },
  p5: { asm: 'parts/p5/part.asm', bars: 8, mode: 1, checks: proof({ rate: 20, budget: 786, at: { pictures: 4, lines: 0 }, same: false }),
    data: () => { const p5 = art('p5'); return { RAYS: p5.rays(), MAP: p5.map() }; }, include: (dir) => art('p5').include(dir) },
};

const own = (name) => new URL('./parts/' + name + '/spec.mjs', import.meta.url);
export const hasPart = (name) => Object.hasOwn(TABLE, name) || (/^[a-z][a-z0-9]*$/.test(name) && existsSync(own(name)));
export function partSpec(name) {
  if (!hasPart(name)) throw new Error('no such part: ' + name);
  const spec = Object.hasOwn(TABLE, name) ? TABLE[name] : require('./parts/' + name + '/spec.mjs').default;
  for (const need of ['asm', 'bars', 'mode', 'checks']) if (spec?.[need] === undefined) throw new Error('part ' + name + ' does not declare ' + need);
  const c = spec.checks;
  if (!(c.rate > 0) || c.at?.pictures === undefined || c.same === undefined) throw new Error('part ' + name + ': checks need rate, at.pictures and same');
  if (c.budget !== undefined && c.at.lines === undefined) throw new Error('part ' + name + ': a budget needs at.lines');
  return spec;
}
