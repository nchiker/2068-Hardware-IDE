// F7 (fpga/F7_BRIEF.md): ROM sets. One file, one part a unit: node tests/fpga-rom.mjs <spi | boot | map | load | card | leap> (a part is added when it is built). Exit 77 when a needed tool is missing.
//
// spi (Verilator, a few seconds): ts_spi (fpga/rtl/board/ts_spi.v) against a plain bit-level slave and against the SD card model (fpga/sim/spi/sd_card_model.h, written from the brief's section 3 and 4.1):
// edges at both speeds for 256 random bytes (SCK period 4 and 72 clocks, 8 rising edges, MOSI changes at falling edges, BUSY 32 and 576 clocks, CS follows bit 0, reset aborts), the start-up of 4.1 with NCR 0 and 8
// (SDHC v2, CMD17 sectors 0, 1, 4000, CMD18 10-13 and CMD12), SDSC v1, no card, never ready, an error token. Planted: MISO one bit late, FAST before ACMD41 ends, CMD0 with CRC 94: each must fail where expected.
"use strict";
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { have } from '../fpga/tools.mjs';
import { buildBoardBench } from '../fpga/sim/board/build.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PARTS = ['spi', 'boot'];
const part = process.argv[2];
if (!PARTS.includes(part)) { console.error('usage: node tests/fpga-rom.mjs <' + PARTS.join('|') + '>'); process.exit(2); }
let failed = 0;
const fail = (m) => { failed++; console.log('FAIL: ' + m); };
const t0 = Date.now();

if (part === 'spi') {
  if (!have('verilator')) { console.log('NOT RUN: Verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
  const tb = Date.now();
  const b = await buildBoardBench({ name: 'spi', top: 'ts_spi', prefix: 'Vts_spi', files: ['fpga/rtl/board/ts_spi.v'], cpp: 'fpga/sim/spi/spi_bench.cpp', extra: [ROOT + 'fpga/sim/spi/sd_card_model.h'] });
  console.log('spi bench ' + (b.built ? 'built' : 'up to date') + ' in ' + Math.round((Date.now() - tb) / 1000) + ' s (not counted below)');
  const dir = ROOT + 'out/fpga/spi/'; mkdirSync(dir, { recursive: true });
  const img = dir + 'card.img';
  if (!existsSync(img)) { const a = Buffer.alloc(2200 * 512); let s = 987654321; for (let i = 0; i < a.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; a[i] = s >>> 24; } writeFileSync(img, a); }
  const run = (args) => { const r = spawnSync(b.exe, [img, ...args], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 }); const lines = r.stdout.split('\n'); return { status: r.status, lines, fails: lines.filter((l) => l.startsWith('FAIL ')) }; };
  const base = run([]);
  if (base.status !== 0) fail('the bench exited ' + base.status);
  console.log(base.lines.filter((l) => l.startsWith('PASS ')).length + ' checks passed');
  for (const l of base.fails) fail(l);
  if (!base.lines.some((l) => l === 'RESULT fails=0')) fail('the bench result line is missing or not zero');
  // planted: each must fail where expected
  const plants = [['edge', /^FAIL t2 SDHC NCR 1: CMD17 sector 0 equals the file/], ['fast', /^FAIL t2 SDHC NCR 1: SCK never above 400 kHz/], ['crc', /^FAIL t2 SDHC NCR 1: start-up reaches ready/]];
  for (const [p, want] of plants) { const r = run(['--plant', p]); const hit = r.fails.some((l) => want.test(l)); console.log('planted ' + p + ': ' + (hit ? 'found (' + r.fails.length + ' failing checks)' : 'NOT FOUND')); if (!hit) fail('planted fault ' + p + ' was not found: ' + r.fails.join(' | ')); }
  console.log('spi ' + Math.round((Date.now() - t0) / 1000) + ' s');
}

if (part === 'boot') {
  // boot (Node, JS only; fpga/sim/boot/): the boot program (fpga/boot/boot.asm, built by fpga/build/boot.mjs) on core/z80.js against a JS SD card at byte level and the port model of 2.2, card images made by system tools.
  const { missingTools, makeCard, CARD_DIR, fragmentRuns } = await import('../fpga/sim/boot/cards.mjs');
  const miss = missingTools(); if (miss.length) { console.log('NOT RUN: ' + miss.join(', ') + ' not found'); process.exit(77); }
  if (!have('sjasmplus') && spawnSync('sjasmplus', ['--version']).status !== 0) { console.log('NOT RUN: sjasmplus not found'); process.exit(77); }
  const { buildBoot } = await import('../fpga/build/boot.mjs');
  const { runBoot, makeCard: mkSd, FRAME } = await import('../fpga/sim/boot/boot-bench.mjs');
  const { screenText, rowText, rowAttr } = await import('../fpga/sim/boot/menu-text.mjs');
  let img;
  try { img = buildBoot(); } catch (e) { fail('the boot image does not build: ' + e.message); console.log('FAILED: ' + failed); process.exit(1); }
  console.log('boot image ' + img.used + ' bytes of 6,144, sha256 ' + img.sha256);
  const BOOT = ROOT + 'out/fpga/boot/boot.bin', bootSize = img.bin.length;
  const rd = (f) => readFileSync(ROOT + 'roms/' + f);
  const sum16 = (...bufs) => bufs.reduce((a, b) => (a + b.reduce((x, y) => x + y, 0)) & 0xFFFF, 0);
  const LV2 = [rd('leap-0.rom'), rd('leap-1.rom')], LN = [rd('leapnext-0.rom'), rd('leapnext-1.rom'), rd('leapnext-banks.bin')];
  const C = {}; for (const n of ['C1', 'C2', 'C3', 'C4', 'C5', 'C9', 'CL']) C[n] = makeCard(n);
  console.log('card images ready; C2 BANKS.BIN of LNXTEST in ' + fragmentRuns() + ' runs');
  if (fragmentRuns() < 2) fail('C2: LNXTEST BANKS.BIN is not fragmented');
  const go = (o) => runBoot({ boot: BOOT, bootSize, ...o });
  const same = (a, off, b) => { for (let i = 0; i < b.length; i++) if (a[off + i] !== b[i]) return off + i; return -1; };
  const checkSet = (r, files, tag) => {            // bank 2 equals the files themselves: HOME at 0, EXROM at 0x4000, BANKS at 0x10000
    const offs = [0, 0x4000, 0x10000]; let len = 0;
    files.forEach((f, i) => { if (!f) return; const d = same(r.bank2, offs[i], f); len += f.length; if (d >= 0) fail(tag + ': bank 2 differs from the file at address 0x' + d.toString(16)); });
    if (r.counter.len !== len) fail(tag + ': image counter length ' + r.counter.len + ', wanted ' + len);
    if (r.counter.sum !== sum16(...files.filter(Boolean))) fail(tag + ': image counter sum 0x' + r.counter.sum.toString(16));
  };
  const handedOver = (r, tag) => { if (!r.ok) fail(tag + ': ' + r.fail.join('; ')); else if (!r.handover) fail(tag + ': no hand-over (T ' + r.T + ')'); return r.ok && r.handover; };
  const zeroRegs = (r, tag) => { for (const k of ['bc', 'de', 'hl', 'ix', 'iy', 'bc_', 'de_', 'hl_']) if (r.handover.regs[k] !== 0) fail(tag + ': register ' + k + ' is ' + r.handover.regs[k] + ' at the hand-over'); if (r.mem.subarray(0x4000, 0x8000).some((x) => x !== 0)) fail(tag + ': display RAM is not all 0 at the hand-over'); };

  // expected screens, typed from 4.6
  const BLANK = Array(24).fill('');
  const STATIC = { 0: 'TS2068 FPGA  CHOOSE A ROM SET', 2: '0 CLASSIC (BUILT IN)', 18: '0-9: START THAT SET AT ONCE', 19: 'UP/DOWN, THEN ENTER: START IT', 22: 'EACH SET IS A FOLDER IN ROMS' };
  const screenOf = (rows, attrs) => { const t = BLANK.slice(), a = Array(24).fill(0x38); Object.assign(t, STATIC); for (const [r, x] of Object.entries(rows)) t[r] = x; a[0] = 0x4F; for (const [r, x] of Object.entries(attrs)) a[r] = x; return { t, a }; };
  const C2LIST = { 3: '1 BADHOME', 4: '2 CLASSICX', 5: '3 EMPTY SET', 6: '4 LEAP V2 (MIT)', 7: '5 LNXTEST' };
  const hlAttrs = (hl) => ({ 3: 0x3A, 4: 0x3A, 5: 0x3A, [2 + hl]: 0x28 });
  const DETAIL = {
    0: [{ 13: 'STOCK TS2068 ROM IN THE FPGA', 14: 'NEEDS NOTHING EXTRA', 15: 'HOME BUILT IN  EXROM BUILT IN' }, {}],
    1: [{ 13: 'FOLDER BADHOME, NO BANKS', 14: 'CANNOT START:', 15: 'HOME.ROM IS NOT 16384 BYTES' }, { 14: 0x3A, 15: 0x3A }],
    2: [{ 13: 'FOLDER CLASSICX, 5 BANKS', 14: 'CANNOT START:', 15: 'NEEDS COMMANDS' }, { 14: 0x3A, 15: 0x3A }],
    3: [{ 13: 'FOLDER EMPTY, NO BANKS', 14: 'CANNOT START:', 15: 'NO ROM FILES IN THIS FOLDER' }, { 14: 0x3A, 15: 0x3A }],
    4: [{ 13: 'FOLDER LEAPV2, NO BANKS', 14: 'NEEDS NOTHING EXTRA', 15: 'HOME CARD  EXROM CARD' }, {}],
    5: [{ 13: 'FOLDER LNXTEST, 7 BANKS', 14: 'NEEDS NOTHING EXTRA', 15: 'HOME CARD  EXROM CARD' }, {}],
  };
  const c2screen = (hl, extra = {}, extraAttr = {}) => { const [rows, at] = DETAIL[hl]; return screenOf({ ...C2LIST, ...rows, 23: 'CARD FAT32, 5 SETS', ...extra }, { ...hlAttrs(hl), ...at, ...extraAttr }); };
  const diffScreen = (mem, want) => { const got = screenText(mem); const bad = []; for (let r = 0; r < 24; r++) { if (got[r] !== want.t[r]) bad.push('row ' + r + ' text "' + got[r] + '" wanted "' + want.t[r] + '"'); else if (rowAttr(mem, r) !== want.a[r]) bad.push('row ' + r + ' attribute ' + rowAttr(mem, r).toString(16) + ' wanted ' + want.a[r].toString(16)); } return bad; };
  // snapshot the screen when the frame (from the menu's first display) reaches a value
  const snaps = (frames, o) => { const out = {}; const r = go({ ...o, until: (R, T, mem, fn) => { if (R.menuFrame0 === null) return false; const f = fn - R.menuFrame0; for (const w of frames) if (f >= w && !(w in out)) out[w] = { mem: Uint8Array.from(mem), frame: f, T }; return false; } }); return { r, out }; };
  const card2 = (extra = {}) => ({ image: C['C2'], ncr: 8, ...extra });

  // 1. no card and the cards with no sets: Classic at once
  for (const [tag, o, limit] of [['no card', { card: null }, 1e6], ['C1', { card: { image: C['C1'] } }, 1e6], ['C9', { card: { image: C['C9'] } }, 1e6], ['never ready', { card: { image: C['C2'], neverReady: true } }, 1.35 * 3528000]]) {
    const r = go({ ...o, maxT: 20e6 });
    if (!handedOver(r, '1 ' + tag)) continue;
    if (r.map !== 0 || r.banks !== 0 || r.name !== 'CLASSIC ') fail('1 ' + tag + ': map ' + r.map + ' banks ' + r.banks + ' name "' + r.name + '"');
    if (r.handover.T >= limit) fail('1 ' + tag + ': hand-over at ' + r.handover.T + ' T, limit ' + Math.round(limit));
    zeroRegs(r, '1 ' + tag); console.log('1 ' + tag + ': Classic at once, hand-over at ' + r.handover.T + ' T-states');
  }

  // 2. C2 power-on, no key: the countdown, then LEAPV2
  const sum2 = sum16(...LV2);
  { const { r, out } = snaps([10, 70, 130], { card: card2(), maxT: 60e6 });
    if (handedOver(r, '2')) {
      for (const [f, n] of [[10, 3], [70, 2], [130, 1]]) { const t = rowText(out[f].mem, 20); if (t !== 'STARTING LEAPV2 IN ' + n) fail('2: row 20 at frame ' + f + ' is "' + t + '"'); }
      const hf = r.handover.frames - r.menuFrame0; if (hf < 180) fail('2: hand-over at menu frame ' + hf + ', before the countdown ended'); const loadT = r.handover.T - r.menuT0 - 180 * FRAME; if (loadT < 0 || loadT > 4e6) fail('2: the load took ' + loadT + ' T-states');
      checkSet(r, [LV2[0], LV2[1], null], '2'); if (r.map !== 3 || r.banks !== 0 || r.name !== 'LEAPV2  ') fail('2: map ' + r.map + ' banks ' + r.banks + ' name "' + r.name + '"'); zeroRegs(r, '2');
      console.log('2: LEAPV2 after the countdown (menu frame ' + hf + '), bank 2 = the files, counter ' + r.counter.len + ' bytes sum 0x' + r.counter.sum.toString(16));
      globalThis.T2 = r.handover.T - r.menuT0 - 180 * FRAME;
    } }

  // 3. key 5 at frame 10: LNXTEST
  { const r = go({ card: card2(), keys: [[10, 16, ['5']]], maxT: 60e6 });
    if (handedOver(r, '3')) { checkSet(r, LN, '3'); if (r.map !== 3 || r.banks !== 7 || r.name !== 'LNXTEST ') fail('3: map ' + r.map + ' banks ' + r.banks + ' name "' + r.name + '"'); zeroRegs(r, '3');
      const keyT = r.menuT0 + 10 * FRAME; globalThis.T3 = r.handover.T - keyT; console.log('3: LNXTEST by key 5, bank 2 = the three files, banks 7, ' + r.counter.len + ' bytes; key to hand-over about ' + globalThis.T3 + ' T-states'); } }

  // 4. refused sets
  { const { r, out } = snaps([50], { card: card2(), keys: [[10, 14, ['2']]], maxFrames: 60, maxT: 60e6 });
    if (r.handover) fail('4: a refused set started'); const d = diffScreen(out[50].mem, c2screen(2)); d.forEach((x) => fail('4 key 2: ' + x)); }
  { const { r, out } = snaps([50, 110], { card: card2(), keys: [[10, 14, ['2']], [60, 64, ['0']]], maxT: 60e6 });
    if (out[50] && screenText(out[50].mem)[15] !== 'NEEDS COMMANDS') fail('4: key 2 did not show NEEDS COMMANDS'); if (handedOver(r, '4 then 0')) { if (r.name !== 'CLASSIC ' || r.map !== 0) fail('4: key 0 after a refused set did not start Classic'); } }
  for (const [k, hl] of [['1', 1], ['3', 3]]) { const { r, out } = snaps([50], { card: card2(), keys: [[10, 14, [k]]], maxFrames: 60, maxT: 60e6 }); if (r.handover) fail('4: refused set ' + k + ' started'); diffScreen(out[50].mem, c2screen(hl)).forEach((x) => fail('4 key ' + k + ': ' + x)); }
  console.log('4: refused sets stay on the menu with their reason');

  // 5. navigation
  { const moves = [['CS', '6', 5], ['CS', '6', 5], ['CS', '6', 5], ...Array(6).fill(['CS', '7', 4]), ...Array(4).fill(['CS', '6', 5])]; const ks = [], snapF = []; let f = 12;
    moves.forEach(([a, b], i) => { ks.push([f, f + 5, [a, b]]); snapF.push(f + 9); f += 12; });
    ks.push([f, f + 5, ['ENTER']]);
    const { r, out } = snaps(snapF, { card: card2(), keys: ks, maxT: 90e6 });
    const wantHl = [5, 5, 5, 4, 3, 2, 1, 0, 0, 1, 2, 3, 4]; const got = snapF.map((w) => out[w] && Array.from({ length: 6 }, (_, i) => rowAttr(out[w].mem, 2 + i)).findIndex((a) => a === 0x28));
    wantHl.forEach((w, i) => { if (got[i] !== w) fail('5: after move ' + (i + 1) + ' the highlight is on ' + got[i] + ', wanted ' + w); });
    if (out[snapF[0]]) diffScreen(out[snapF[0]].mem, c2screen(5)).forEach((x) => fail('5 after the first move: ' + x));
    if (handedOver(r, '5')) { if (r.name !== 'LEAPV2  ') fail('5: ENTER started "' + r.name + '"'); checkSet(r, [LV2[0], LV2[1], null], '5'); } }
  { const { r, out } = snaps([30], { card: card2(), keys: [[10, 20, ['CS']], [11, 16, ['6']]], maxFrames: 40, maxT: 60e6 }); if (!out[30] || rowAttr(out[30].mem, 7) !== 0x28) fail('5: CAPS SHIFT held a frame before 6 did not move the highlight down'); void r; }
  console.log('5: highlight moves, no wrap, ENTER starts the highlighted set');

  // 6. menu_asked: no countdown, whole screen; and no card
  { const { r, out } = snaps([300], { card: card2(), menuAsked: true, maxFrames: 301, maxT: 120e6 });
    if (r.handover) fail('6: hand-over with menu_asked'); const d = diffScreen(out[300].mem, c2screen(4)); d.forEach((x) => fail('6 C2: ' + x)); }
  { const { r, out } = snaps([300], { card: null, menuAsked: true, maxFrames: 301, maxT: 120e6 });
    if (r.handover) fail('6: hand-over with menu_asked and no card');
    const want = screenOf({ 13: 'STOCK TS2068 ROM IN THE FPGA', 14: 'NEEDS NOTHING EXTRA', 15: 'HOME BUILT IN  EXROM BUILT IN', 23: 'NO CARD' }, { 2: 0x28 });
    diffScreen(out[300].mem, want).forEach((x) => fail('6 no card: ' + x));
    const dump = Buffer.alloc(6913); dump.set(out[300].mem.subarray(0x4000, 0x5B00)); dump[6912] = 7; mkdirSync(ROOT + 'out/fpga/boot/', { recursive: true }); writeFileSync(ROOT + 'out/fpga/boot/menu-nocard.bin', dump); }
  console.log('6: with menu_asked the menu stays (no row 20, no hand-over in 300 frames); the no-card menu is out/fpga/boot/menu-nocard.bin');

  // 7. C3, C4 on the SDSC model
  { const { out } = snaps([30], { card: { image: C['C3'] }, menuAsked: true, maxFrames: 31, maxT: 60e6 }); const t = screenText(out[30].mem);
    if (t[23] !== 'CARD FAT32, 9 OF 12 SETS') fail('7 C3: row 23 "' + t[23] + '"'); for (let i = 1; i <= 9; i++) if (t[2 + i] !== i + ' S0' + i) fail('7 C3: row ' + (2 + i) + ' "' + t[2 + i] + '"'); }
  { const r = go({ card: { image: C['C4'], v1: true }, keys: [[10, 14, ['1']]], maxT: 60e6 }); if (handedOver(r, '7 C4 SDSC')) { checkSet(r, [LV2[0], LV2[1], null], '7 C4'); if (!r.card.v1) fail('7: not the SDSC model'); } }
  { const { r, out } = snaps([30], { card: { image: C['C5'] }, menuAsked: true, maxFrames: 31, maxT: 60e6 }); if (rowText(out[30].mem, 23) !== 'CARD FAT16, 1 SETS') fail('7 C5: row 23 "' + rowText(out[30].mem, 23) + '"'); void r; }
  { const r = go({ card: { image: C['C5'] }, keys: [[10, 14, ['1']]], maxT: 60e6 }); if (handedOver(r, '7 C5 FAT16')) checkSet(r, [LV2[0], LV2[1], null], '7 C5'); }
  console.log('7: C3 lists 9 of 12 sets; C4 on the SDSC v1 model and C5 (FAT16) load LEAPV2');

  // 8. a read error while loading
  { const bootSec = () => { const b = readFileSync(C['C2']); const o = 2048 * 512; const rsv = b.readUInt16LE(o + 14), nf = b[o + 16], fsz = b.readUInt32LE(o + 36), spc = b[o + 13]; const first = Number(/<(\d+)-/.exec(readFileSync(CARD_DIR + 'C2.chain.txt', 'utf8'))[1]); return 2048 + rsv + nf * fsz + (first - 2) * spc; };
    const es = bootSec(); const { r, out } = snaps([60], { card: card2({ errSector: es }), keys: [[10, 14, ['5']], [70, 74, ['ENTER']]], maxFrames: 140, maxT: 90e6 });
    if (r.handover) fail('8: hand-over after a read error'); if (out[60] && rowText(out[60].mem, 21) !== 'CARD READ ERROR - PRESS A KEY') fail('8: row 21 "' + (out[60] ? rowText(out[60].mem, 21) : '') + '"');
    const last = screenText(r.mem); if (last[21] !== '' || last[0] !== 'TS2068 FPGA  CHOOSE A ROM SET') fail('8: the menu did not come back after a key'); console.log('8: a read error on the first BANKS sector (' + es + ') shows the message and the menu comes back'); }

  // 9. speed, and 10. planted faults
  { // the arithmetic of fpga/figures/f7-rom-sets.md (written from the listing's instruction timings; the first image's measurement was seen before it): about 28,700 T a 512-byte sector (spc 1: one FAT step each),
    // 344,064 T for the final clear of display RAM, about 120,000 T for the folder scans
    const SEC = 28700, CLEAR = 344064, SCAN = 120000, near = (m, w) => Math.abs(m - w) / w <= 0.10;
    const p3 = 160 * SEC + CLEAR + SCAN, p2 = 48 * SEC + CLEAR + SCAN;
    if (!near(globalThis.T3, p3)) fail('9: LNXTEST key to hand-over ' + globalThis.T3 + ' T, arithmetic ' + p3);
    if (!near(globalThis.T2, p2)) fail('9: LEAPV2 load ' + globalThis.T2 + ' T, arithmetic ' + p2);
    console.log('9: key to hand-over: LNXTEST (81,920 bytes) ' + globalThis.T3 + ' T-states (arithmetic ' + p3 + '), LEAPV2 (24,576 bytes) after the countdown ' + globalThis.T2 + ' (arithmetic ' + p2 + '), each within 10%'); }
  { const r = go({ card: card2(), keys: [[10, 16, ['5']]], plantDropCF: 100, maxT: 60e6 }); let found = false;
    if (r.handover) { const d = same(r.bank2, 0, LN[0]); found = d >= 0 && d === r.droppedAt; if (!found) { const c = same(r.bank2, 0, LN[0]); fail('10a: the dropped write was not named: first difference ' + c + ', dropped ' + r.droppedAt); } } else fail('10a: no hand-over');
    console.log('10a planted (the 100th $CF write dropped): the bank-2 compare names address 0x' + (r.droppedAt ?? 0).toString(16) + (found ? ' (found)' : '')); }
  { const clean = go({ card: card2(), maxT: 60e6 }); const target = clean.card.reads[clean.card.reads.length - 5];
    const r = go({ card: card2({ serveNextOnce: target }), maxT: 60e6 }); const bad = r.handover ? same(r.bank2, 0, LV2[0]) >= 0 || same(r.bank2, 0x4000, LV2[1]) >= 0 : true; if (!bad) fail('10b: a wrong sector was served and the compare passed'); console.log('10b planted (a sector served as the next one): the bank-2 compare ' + (bad ? 'fails (found)' : 'DID NOT FAIL')); }
  { const { out } = snaps([30], { card: card2(), menuAsked: true, maxFrames: 31, maxT: 60e6 }); const m = Uint8Array.from(out[30].mem); m[0x5800 + 6 * 32 + 3] ^= 0x01; const d = diffScreen(m, c2screen(4)); if (!d.length) fail('10c: a changed attribute byte passed the menu check'); console.log('10c planted (one attribute byte changed): the menu check ' + (d.length ? 'fails (found)' : 'DID NOT FAIL')); }
  console.log('boot ' + Math.round((Date.now() - t0) / 1000) + ' s');
}

console.log(failed ? 'FAILED: ' + failed : 'PASS');
process.exit(failed ? 1 : 0);
