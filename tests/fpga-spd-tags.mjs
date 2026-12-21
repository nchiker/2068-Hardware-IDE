// Ours (F10 part 5b, F-161 items 6 and 7), MIT. Unit fpga-spd-tags (JS only, seconds): the board's slow-door tag ranges equal core/slow-door.js's; the JS tag sources the board lacks are named in the FPGA note
// (fpga/figures/f10-speed.md, "not designed"); the `$08` read is the base speed (never eff); no stock tagged range holds an IN of the speed register ($2F).
"use strict";
import { readFileSync } from 'node:fs';
import { HOME_RANGES, EX_RANGES, VIDEO_RANGES } from '../core/slow-door.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');
let bad = 0; const fail = (m) => { console.log('FAIL: ' + m); bad++; };

// 1. ts_mem.v's constants are the ranges of core/slow-door.js (the file's own text: the compares are constants).
const mem = read('fpga/rtl/stock/ts_mem.v'), hex = (n, w) => w + "'h" + n.toString(16).toUpperCase().padStart(4, '0');
const tagLine = mem.split('\n').filter((l) => l.includes('assign tag')).join(' ') + ' ' + mem.split('\n')[mem.split('\n').findIndex((l) => l.includes('assign tag')) + 1];
for (const [a, b] of HOME_RANGES) {
  const lo = hex(a, 14), hi = b === 0x0435 ? 'tag_end' : hex(b, 14);
  if (!tagLine.includes('ah >= ' + lo) || !tagLine.includes('ah <= ' + hi)) fail('HOME range ' + a.toString(16) + '-' + b.toString(16) + ' is not in ts_mem.v');
}
if (!/wire \[13:0\] tag_end = 14'h0435;/.test(mem)) fail("ts_mem.v: tag_end's normal value is not 14'h0435 (HOME_RANGES[0] ends at 0x0435)");
for (const [a, b] of EX_RANGES) {
  const f = (n) => "13'h" + n.toString(16).toUpperCase().padStart(4, '0');
  if (!tagLine.includes('ax >= ' + f(a)) || !tagLine.includes('ax <= ' + f(b))) fail('EXROM range ' + a.toString(16) + '-' + b.toString(16) + ' is not in ts_mem.v');
}
const nCompares = (tagLine.match(/ah >=/g) || []).length, nEx = (tagLine.match(/ax >=/g) || []).length;
if (nCompares !== HOME_RANGES.length || nEx !== EX_RANGES.length) fail('ts_mem.v has ' + nCompares + ' HOME and ' + nEx + ' EXROM ranges, slow-door.js has ' + HOME_RANGES.length + ' and ' + EX_RANGES.length);

// 2. The JS tag sources the board lacks are named in the FPGA note's "not designed" list.
const note = read('fpga/figures/f10-speed.md');
for (const name of ['VIDEO_RANGES', 'bankTags']) if (!note.includes(name)) fail(name + ' is not named in fpga/figures/f10-speed.md');
if (VIDEO_RANGES.length !== 2) fail('VIDEO_RANGES changed: the note must say what the board lacks');

// 3. ts_gw.v: the $08 read is spd_base (the base speed outside the slow door), not eff.
const gw = read('fpga/rtl/board/ts_gw.v');
if (!gw.includes("8'h08: rq = {6'd0, spd_base};")) fail("ts_gw.v: the \$08 read is not spd_base");
if (/spd_eff/.test(gw)) fail('ts_gw.v mentions spd_eff');

// 4. Why the `$08`-reads-eff plant is dropped: no IN of port $2F in a tagged range of the stock images. A conservative scan: every DB (IN A,(n)) followed by 2F, and every ED 40/48/.../78 (IN r,(C)), in the ranges.
const home = readFileSync(new URL('../roms/ts2068-0.rom', import.meta.url)), ex = readFileSync(new URL('../roms/ts2068-1.rom', import.meta.url));
const scan = (img, ranges, label) => {
  let inC = 0, inN = [];
  for (const [a, b] of ranges) for (let i = a; i <= b; i++) {
    if (img[i] === 0xDB) inN.push([i, img[i + 1]]);
    if (img[i] === 0xED && (img[i + 1] & 0xC7) === 0x40) inC++;
  }
  const hit = inN.filter(([, n]) => n === 0x2F);
  console.log(label + ': ' + inN.length + ' IN A,(n) byte patterns in the tagged ranges (ports ' + [...new Set(inN.map(([, n]) => '$' + n.toString(16)))].join(' ') + '), ' + inC + ' IN r,(C) patterns');
  if (hit.length) fail(label + ': an IN A,($2F) pattern in a tagged range at ' + hit.map(([i]) => i.toString(16)).join(' '));
  if (inC) fail(label + ': ' + inC + ' IN r,(C) patterns in a tagged range (each must be checked by hand: C is not $2F)');
};
scan(home, HOME_RANGES, 'HOME'); scan(ex, EX_RANGES, 'EXROM');
if (bad) { console.log('FAILED (' + bad + ') fpga-spd-tags'); process.exit(1); }
console.log('PASS fpga-spd-tags');
