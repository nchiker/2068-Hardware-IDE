// The boot menu and the board's parts byte (fpga/STORAGE_D_REVIEW.md findings 3 and 5), ours, MIT. A card with one ROM set for each NEEDS.TXT word is booted by the JS boot bench with FIT0_V as ts_top.v of the
// release build gives it (DMA fitted, MEMORY part, FIT1 $02): every part the build has starts its set, every other word is refused.
//   node tests/fpga-menu.mjs
// Exit 77 when a needed tool is missing.
"use strict";
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const { missingTools, makeCardFromDir } = await import('../fpga/sim/boot/cards.mjs');
const miss = missingTools(); if (miss.length) { console.log('NOT RUN: ' + miss.join(', ') + ' not found'); process.exit(77); }
const { buildBoot } = await import('../fpga/build/boot.mjs'); buildBoot();
const { runBoot } = await import('../fpga/sim/boot/boot-bench.mjs');
let failed = 0; const fail = (m) => { failed++; console.log('FAIL: ' + m); };

const top = readFileSync(ROOT + 'fpga/boards/tangnano20k/ts_top.v', 'utf8'), m = /FIT0_V = 8'h([0-9A-F]{2}) \| \{([^}]*)\};/.exec(top);
if (!m) { console.log('FAIL: FIT0_V of ts_top.v is not the form this test reads'); process.exit(1); }
const scld2 = m[2].includes('SCLD2[0]') && /localparam SCLD2 = 1;/.test(top);
const fit = parseInt(m[1], 16) | (m[2].includes('DMA_ON') ? 0x10 : 0) | (m[2].includes('MEM_ON') ? 0x01 : 0) | (scld2 ? 0x02 : 0);

// word: whether the release build has the part
const WORDS = { MEMORY: true, '512K': true, COMMANDS: true, STORAGE: true, DMA: true, SPEED: true, AY2: true, KEYS2: true, SCLD2: scld2, NETWORK: false, PI: false, NONSENSE: false };
const rom = (f) => readFileSync(ROOT + 'roms/' + f);
const dir = ROOT + 'out/fpga/card-menu/';
for (const [word, has] of Object.entries(WORDS)) {
  const d = dir + word; rmSync(d, { recursive: true, force: true });
  for (const set of ['CLASSIC', 'ASET']) mkdirSync(d + '/ROMS/' + set, { recursive: true });
  writeFileSync(d + '/ROMS/DEFAULT.TXT', 'CLASSIC\n');
  writeFileSync(d + '/ROMS/CLASSIC/HOME.ROM', rom('ts2068-0.rom')); writeFileSync(d + '/ROMS/CLASSIC/EXROM.ROM', rom('ts2068-1.rom'));
  writeFileSync(d + '/ROMS/ASET/HOME.ROM', rom('leap-0.rom')); writeFileSync(d + '/ROMS/ASET/NEEDS.TXT', word + '\n');          // a set needs a ROM file of its own
  const r = runBoot({ card: { image: makeCardFromDir('CARDMENU', d), ncr: 8 }, fit1: fit, fit2: 2, keys: [[10, 14, ['1']]], maxT: 60e6 });
  const started = !!(r.ok && r.handover);
  if (started !== has) fail(word + ': the set ' + (started ? 'started' : 'was refused') + ' with the parts byte $' + fit.toString(16) + (r.fail ? ' (' + r.fail.join('; ') + ')' : ''));
  else console.log(word + ': ' + (started ? 'starts' : 'refused'));
}
console.log(failed ? failed + ' failed' : 'ok, parts byte $' + fit.toString(16).toUpperCase());
process.exit(failed ? 1 : 0);
