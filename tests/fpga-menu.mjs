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
const { buildBoot, buildDate } = await import('../fpga/build/boot.mjs'); buildBoot();
const { screenText, rowText } = await import('../fpga/sim/boot/menu-text.mjs');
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
// The menu's own lines: the S1 line, the card, the network (ts_net's two boot ports: absent, nothing wired, a helper with its switch off and on, one that answers late), the build's date, the colour bars;
// ten rows listed with a cartridge in and a refusal message: nothing overlaps.
{
  const sets = dir + 'TEN';
  rmSync(sets, { recursive: true, force: true });
  for (let i = 1; i <= 9; i++) { mkdirSync(sets + '/ROMS/SET' + i, { recursive: true }); writeFileSync(sets + '/ROMS/SET' + i + '/HOME.ROM', rom('leap-0.rom')); writeFileSync(sets + '/ROMS/SET' + i + '/NEEDS.TXT', 'PI\n'); writeFileSync(sets + '/ROMS/SET' + i + '/NAME.TXT', 'A VERY LONG NAME OF A SET ' + i + '\n'); }
  mkdirSync(sets + '/ROMS/CLASSIC', { recursive: true });
  writeFileSync(sets + '/ROMS/CLASSIC/HOME.ROM', rom('ts2068-0.rom')); writeFileSync(sets + '/ROMS/CLASSIC/EXROM.ROM', rom('ts2068-1.rom'));
  const image = makeCardFromDir('CARDMENUTEN', sets);
  const look = (o, frame = 90) => { let mem = null; const r = runBoot({ rom: 'card', card: { image, ncr: 8 }, menuAsked: true, maxFrames: frame + 2, maxT: 90e6, ...o, until: (R, T, m, fn) => { if (!mem && R.menuFrame0 !== null && fn - R.menuFrame0 >= frame) mem = Uint8Array.from(m); return false; } }); if (!r.ok) fail('menu: ' + r.fail.join('; ')); return { r, mem, t: screenText(mem) }; };
  const foot = (card, net) => '  ' + card.padEnd(10) + net.padEnd(9) + buildDate();
  for (const [label, net, want] of [['no ts_net', undefined, 'NET OFF'], ['nothing wired', 'silent', 'NET OFF'], ['switch off', { on: 0 }, 'NET OFF'], ['helper', { on: 1 }, 'NET ON'], ['helper a second late', { on: 1, wait: 3e6 }, 'NET ON']]) {
    const a = look({ net });
    if (a.t[23] !== foot('CARD OK', want)) fail('menu, ' + label + ': row 23 is "' + a.t[23] + '"'); else console.log('menu, ' + label + ': "' + a.t[23].trim() + '", HELLO asked ' + a.r.netAsked);
    if (a.t[22] !== '  HOLD S1 2 SECONDS FOR MENU') fail('menu: row 22 is "' + a.t[22] + '"');
    if (net === 'silent' && a.r.netAsked < 2) fail('menu: a silent line was not asked again');
    if (net?.on !== undefined && !net.wait && a.r.netAsked !== 1) fail('menu: an answering helper was asked ' + a.r.netAsked + ' times');
  }
  // no card
  const none = look({ card: null });
  if (none.t[23] !== foot('NO CARD', 'NET OFF')) fail('menu, no card: row 23 is "' + none.t[23] + '"');
  // the worst case: ten rows, a refusal under them, a cartridge in
  const w = look({ cartOn: 1, kept: 'TEST    ', net: { on: 1 }, keys: [[20, 24, ['1']]] });
  const rows = { 1: '  TS2068' + ' '.repeat(14) + '######', 3: '  0  CLASSIC', 12: '  9  A VERY LONG NAME OF A SE..', 14: '  PRESS A NUMBER', 16: '  THIS MACHINE LACKS PI', 17: '  CART TEST IN, 0 STARTS IT', 18: '  C THEN N TAKES IT OUT', 19: '', 20: '', 21: '', 22: '  HOLD S1 2 SECONDS FOR MENU', 23: foot('CARD OK', 'NET ON') };
  for (const [r, s] of Object.entries(rows)) if (w.t[r] !== s) fail('menu, worst: row ' + r + ' is "' + w.t[r] + '", wanted "' + s + '"');
  const bars = [0x3A, 0x16, 0x34, 0x25, 0x29, 0x0F];
  for (const [r, c] of [[0, 23], [1, 22]]) if (String(bars.map((_, i) => w.mem[0x5800 + r * 32 + c + i])) !== String(bars)) fail('menu: the colour bars of row ' + r);
  if (rowText(w.mem, 0) !== ' '.repeat(23) + '######') fail('menu: row 0 is "' + rowText(w.mem, 0) + '"');
  // the countdown is not held back by a silent line: Classic starts at its end
  const cd = runBoot({ rom: 'card', card: { image, ncr: 8 }, net: 'silent', maxT: 90e6 });
  const at = cd.handover ? cd.handover.frames - cd.menuFrame0 : -1;
  if (!cd.ok || at < 360 || at > 400) fail('menu: with a silent line the countdown ended at frame ' + at + ' ' + cd.fail.join('; ')); else console.log('menu: a silent line, Classic at frame ' + at);
}

console.log(failed ? failed + ' failed' : 'ok, parts byte $' + fit.toString(16).toUpperCase());
process.exit(failed ? 1 : 0);
