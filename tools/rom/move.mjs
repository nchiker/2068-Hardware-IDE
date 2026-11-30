#!/usr/bin/env node
// node tools/rom/move.mjs [--only NAME] [--compare] [--jobs 4]
// Builds ROM pairs with padding inserted, fills every unused byte with a trap, checks each statically and,
// with --compare, runs tests/rom-compare.mjs on it. Output: out/rom-disasm/moved/NAME/.
// Exit: 0 all passed; 1 a comparison differed or an offset is wrong; 2 could not run.
"use strict";

import { mkdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { ROOT, TRAP, loadStock, generate, codeOf } from './build.mjs';
import { staticCheck, staticText } from './staticcheck.mjs';
import { FIXED, RIGID } from './layout.mjs';

const OUT = resolve(ROOT, 'out/rom-disasm/moved');

// Free bytes after the movable code: before the font, and before the block copied to RAM.
const ROOM = { home: 36, ex: 88 };

// k: bytes per place; places: how many, spread evenly ('first' = at the lowest place, 'middle' = one in the middle).
// ram and table shift the block copied to RAM and the relocation list, which move only as a whole.
export const VARIANTS = [
  { name: 'all-max', home: { k: 36, places: 'first' }, ex: { k: 87, places: 'first' }, ramShift: 299, fixShift: 257 },
  { name: 'all-one', home: { k: 1, places: 'first' }, ex: { k: 1, places: 'first' }, ramShift: 1, fixShift: 1 },
  { name: 'spread-a', home: { k: 1, places: 36 }, ex: { k: 1, places: 'all' }, ramShift: 255, fixShift: 129 },
  { name: 'spread-b', home: { k: 1, places: 36, phase: 0.5 }, ex: { k: 3, places: 29, phase: 0.5 }, ramShift: 257, fixShift: 3 },
  { name: 'odd-sevens', home: { k: 7, places: 5, phase: 0.3 }, ex: { k: 17, places: 5, phase: 0.3 }, ramShift: 13, fixShift: 255 },
  { name: 'middle', home: { k: 35, places: 'middle' }, ex: { k: 85, places: 'middle' }, ramShift: 0, fixShift: 0 },
];

// Places where bytes can go in without changing what runs: straight after an instruction that never goes on.
export function candidates(stock, rom) {
  const out = [];
  let previous = '';
  const rows = stock.roms[rom].rows.filter((r) => r.emits);
  for (const row of rows) {
    const body = codeOf(row.text).replace(/^[A-Za-z_]\w*(?::|(?=\s|$))/, '').trim().replace(/\s+/g, ' ');
    const stops = /^(JP [^,]+|JR [^,]+|RET|RETN|RETI)$/i.test(previous);
    const [low, high] = FIXED[rom].movable;
    if (stops && row.addr >= low && row.addr <= high && !RIGID[rom].some((r) => row.addr > r.from && row.addr < r.to)) out.push(row.addr);
    previous = body;
  }
  return out;
}

// Chooses places for one ROM. A place that makes the build fail (a short jump or table offset out of
// reach) is skipped.
function choose(stock, rom, spec, sofar, shifts, dir) {
  const all = candidates(stock, rom);
  // 'all': every place, as far as the room goes.
  const want = spec.places === 'all' ? Math.min(all.length, Math.floor(ROOM[rom] / spec.k)) : typeof spec.places === 'number' ? spec.places : 1;
  const start = (i) => {
    if (spec.places === 'first') return 0;
    if (spec.places === 'middle') return all.length >> 1;
    return Math.floor(((i + (spec.phase ?? 0)) * all.length) / want);
  };
  const pads = [], used = new Set(), skipped = [];
  for (let i = 0; i < want; i++) {
    let placed = false;
    for (let n = 0; n < all.length && !placed; n++) {
      const j = (start(i) + n) % all.length;
      if (used.has(all[j])) continue;
      const pad = { rom, at: all[j], k: spec.k };
      try {
        generate(stock, dir, { ...shifts, pads: [...sofar, ...pads, pad], fill: TRAP });
        pads.push(pad); used.add(all[j]); placed = true;
      } catch (error) {
        if (!/sjasmplus failed/.test(error.message)) throw error;
        skipped.push(all[j]);
      }
    }
    if (!placed && spec.places !== 'all') throw new Error(`${rom}: no room for place ${i + 1} of ${want}`);
  }
  return { pads, skipped };
}

export function buildVariant(stock, v, dir) {
  const shifts = { ramShift: v.ramShift, fixShift: v.fixShift };
  const home = choose(stock, 'home', v.home, [], shifts, dir);
  const ex = choose(stock, 'ex', v.ex, home.pads, shifts, dir);
  const pads = [...home.pads, ...ex.pads];
  return { build: generate(stock, dir, { ...shifts, pads, fill: TRAP }), pads, skipped: [home.skipped.length, ex.skipped.length] };
}

function main(argv) {
  const only = argv.includes('--only') ? argv[argv.indexOf('--only') + 1] : null;
  const jobs = argv.includes('--jobs') ? argv[argv.indexOf('--jobs') + 1] : '4';
  const compare = argv.includes('--compare');
  const stock = loadStock(resolve(OUT, 'stock'));
  const never = { home: new Set(), ex: new Set() };
  let worst = 0;
  for (const v of VARIANTS.filter((x) => only === null || x.name === only)) {
    const dir = resolve(OUT, v.name);
    mkdirSync(dir, { recursive: true });
    const { build, pads, skipped } = buildVariant(stock, v, dir);
    const check = staticCheck(stock, build);
    const describe = (rom) => {
      const mine = pads.filter((p) => p.rom === rom);
      return `${mine.length} x ${v[rom].k} bytes (${mine.length <= 6 ? mine.map((p) => `$${p.at.toString(16)}`).join(' ') : 'spread'})`;
    };
    const head = `${v.name}: home ${describe('home')}; ex ${describe('ex')}; RAM block +${v.ramShift}; relocation list +${v.fixShift}; places skipped ${skipped.join('+')}`;
    writeFileSync(resolve(dir, 'static.txt'), `${head}\n${staticText(check)}\n`);
    console.log(head);
    console.log(staticText(check).split('\n').filter((l) => !/^ {2}(weak|STRONG)/.test(l)).join('\n'));
    for (const [rom, [moved]] of Object.entries(check.moved)) if (moved === 0) never[rom].add(v.name);
    if (check.offsetErrors.length) worst = Math.max(worst, 1);
    if (compare) {
      const run = spawnSync('node', [resolve(ROOT, 'tests/rom-compare.mjs'), '--home', resolve(dir, 'home.rom'), '--ex', resolve(dir, 'ex.rom'), '--jobs', jobs, '--log', resolve(dir, 'compare.log')], { stdio: 'ignore' });
      const code = run.status ?? 2;
      console.log(`comparison: exit ${code} (${['same as stock', 'DIFFERENT', 'RUN NOT VALID'][code] ?? '?'})  ${resolve(dir, 'compare.log')}`);
      worst = Math.max(worst, code);
    }
  }
  return worst;
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (error) { console.error(error.stack); process.exitCode = 2; }
}
