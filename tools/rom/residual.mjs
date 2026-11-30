#!/usr/bin/env node
// node tools/rom/residual.mjs [--only NAME]       (after move.mjs has built the variants)
// The suite stops at a case's first differing checkpoint, so one expected difference can hide later ones.
// This runs every case again with the suite's own observer and comparer, looks at EVERY checkpoint, and sets
// aside only this: the system variable BREG (which the suite itself leaves out, so it is checked here), when both values are the high byte of the same command routine's
// stock and moved address. (The ROM enters its commands by PUSH BC / RET, so B still holds that byte when a
// command starts the calculator, and the calculator stores B in BREG.) It changes nothing in tests/.
// Exit: 0 nothing else differs; 1 something else differs.
"use strict";

import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import * as rig from '../../tests/rom-compare/rig.mjs';
import { compare } from '../../tests/rom-compare/observe.mjs';
import { ROOT, ROMS, loadStock, mapper, codeOf } from './build.mjs';
import { VARIANTS, buildVariant } from './move.mjs';

// Stock syntax table: where each command routine's address is held.
const SYNTAX_TABLE = [0x1945, 0x1A27];

const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
const stock = { home: readFileSync(ROMS.home.stock), ex: readFileSync(ROMS.ex.stock) };
const channels = await rig.loadChannels();
const cases = [];
const dir = new URL('../../tests/rom-compare/cases/', import.meta.url);
for (const file of readdirSync(dir).filter((f) => f.endsWith('.mjs')).sort()) cases.push(...(await import(new URL(file, dir).href)).default);
const reference = rig.createRig({ ...stock, font: stock.home }, { channels });
const tapeBlocks = rig.tapeSource(reference, cases);
const references = new Map(cases.map((c) => [c.id, rig.runCase(reference, c, { tapeBlocks })]));

const work = loadStock(resolve(ROOT, 'out/rom-disasm/residual-work/stock'));
const syntaxRoutines = () => work.roms.home.rows
  .filter((r) => r.emits && r.addr >= SYNTAX_TABLE[0] && r.addr < SYNTAX_TABLE[1] && /\bDEFW\b/i.test(codeOf(r.text)))
  .map((r) => stock.home[r.addr] | (stock.home[r.addr + 1] << 8));

const comparers = {};
for (const name of channels.supported) {
  const channel = channels.createChannel(name);
  if (channel.compare) comparers[name] = channel.compare.bind(channel);
}

let worst = 0;
for (const v of VARIANTS.filter((x) => only === null || x.name === only)) {
  const folder = resolve(ROOT, 'out/rom-disasm/moved', v.name);
  const home = readFileSync(resolve(folder, 'home.rom')), ex = readFileSync(resolve(folder, 'ex.rom'));
  // Building again gives the same bytes, and also says where each routine went.
  const { build } = buildVariant(work, v, resolve(ROOT, 'out/rom-disasm/residual-work', v.name));
  if (!home.equals(Buffer.from(build.bin.home)) || !ex.equals(Buffer.from(build.bin.ex))) throw new Error(`${v.name}: run move.mjs again, its ROMs are out of date`);
  const map = mapper(build.moved.home);
  const moved = syntaxRoutines().map((a) => [a, map(a)]);
  const allowedBreg = new Set(moved.map(([was, now]) => `${(was >> 8).toString(16)}/${(now >> 8).toString(16)}`));
  const candidate = rig.createRig({ home, ex, font: stock.home }, { channels });
  let checkpoints = 0, aside = 0;
  const other = [];
  for (const c of cases) {
    const ref = references.get(c.id);
    const cand = rig.runCase(candidate, c, { stepFrames: ref.stepFrames, tapeBlocks });
    if (cand.status !== 'ok' || cand.checkpoints.length !== ref.checkpoints.length) other.push(`${c.id}: ${cand.status} ${cand.why}`);
    for (let i = 0; i < Math.min(ref.checkpoints.length, cand.checkpoints.length); i++) {
      checkpoints++;
      for (const d of compare(ref.checkpoints[i], cand.checkpoints[i], comparers)) {
        other.push(`${c.id} checkpoint ${i + 1}: ${d.field}  ref ${d.ref}  cand ${d.cand}`);
      }
      // The suite leaves BREG out (exclude.mjs), so it is compared here, from the observations themselves.
      const [a, b] = [ref.checkpoints[i].vars.BREG, cand.checkpoints[i].vars.BREG];
      if (a === undefined || b === undefined) throw new Error('BREG is no longer observed: this check would prove nothing');
      if (a !== b) {
        const [was, now] = [a, b].map((x) => parseInt(String(x), 16).toString(16));
        if (allowedBreg.has(`${was}/${now}`)) aside++;
        else other.push(`${c.id} checkpoint ${i + 1}: BREG  ref ${a}  cand ${b}`);
      }
    }
  }
  console.log(`${v.name}: ${cases.length} cases, ${checkpoints} checkpoints; BREG set aside ${aside}; other differences ${other.length}`);
  for (const line of other.slice(0, 20)) console.log(`  ${line}`);
  if (other.length) worst = 1;
}
process.exitCode = worst;
