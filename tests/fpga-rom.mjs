// F7 (fpga/F7_BRIEF.md): ROM sets. One file, one part a unit: node tests/fpga-rom.mjs <spi | boot | map | load | card | leap | rel> (a part is added when it is built). Exit 77 when a needed tool is missing.
//
// map (Verilator, F7 part 3): the boot-mode map, the latch, the hand-over and the write guard of ts_romctl, ts_bootrom, ts_board_mem and ts_sdram_port; see the comment at the part.
//
// load (Verilator, F7 part 4): ts_keys feeding ts_romctl's serial route (frames 87, 88, 89, 8B) against the files; see the comment at the part.
//
// boot (Node): tests 1-10 of the brief's part 2, and 11 from the mid review (fpga/F7_MID_REVIEW.md): BANKS.BIN limits (card C6), the 2 s start-up and mount limit, an MBR starting EB.
//
// spi (Verilator, a few seconds): ts_spi (fpga/rtl/board/ts_spi.v) against a plain bit-level slave and against the SD card model (fpga/sim/spi/sd_card_model.h, written from the brief's section 3 and 4.1):
// edges at both speeds for 256 random bytes (SCK period 4 and 72 clocks, 8 rising edges, MOSI changes at falling edges, BUSY 32 and 576 clocks, CS follows bit 0, reset aborts), the start-up of 4.1 with NCR 0 and 8
// (SDHC v2, CMD17 sectors 0, 1, 4000, CMD18 10-13 and CMD12), SDSC v1, no card, never ready, an error token. Planted: MISO one bit late, FAST before ACMD41 ends, CMD0 with CRC 94: each must fail where expected.
"use strict";
import { mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { have } from '../fpga/tools.mjs';
import { buildBoardBench } from '../fpga/sim/board/build.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PARTS = ['spi', 'classic', 'tapes', 'taperule', 'stock', 'cart', 'carts', 'cartboot', 'cartfive', 'cartctl', 'menureg', 'boot', 'map', 'map2', 'map3', 'load', 'leap', 'card', 'rel'];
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
  // planted in the RTL: no wait for a data access while a transfer runs
  const nh = await buildBoardBench({ name: 'spi-nohold', top: 'ts_spi', prefix: 'Vts_spi', files: ['fpga/rtl/board/ts_spi.v'], cpp: 'fpga/sim/spi/spi_bench.cpp', defines: ['PLANT_SPI_NOHOLD'], extra: [ROOT + 'fpga/sim/spi/sd_card_model.h'] });
  const r = spawnSync(nh.exe, [img], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 }), hit = r.stdout.split('\n').some((l) => /^FAIL t1 hold: from an access/.test(l));
  console.log('planted nohold: ' + (hit ? 'found' : 'NOT FOUND')); if (!hit) fail('planted fault nohold was not found');
  console.log('spi ' + Math.round((Date.now() - t0) / 1000) + ' s');
}

if (part === 'tapes') {
  // tapes (RS 9.5, Node, JS only): the menu's T page and the load into tape space, on card images; playing is the unit fpga-board-tapeauto
  const { missingTools, makeCard, banksBytes } = await import('../fpga/sim/boot/cards.mjs');
  const miss = missingTools(); if (miss.length) { console.log('NOT RUN: ' + miss.join(', ') + ' not found'); process.exit(77); }
  const { buildBoot } = await import('../fpga/build/boot.mjs');
  const { runBoot } = await import('../fpga/sim/boot/boot-bench.mjs'), { screenText } = await import('../fpga/sim/boot/menu-text.mjs');
  try { buildBoot(); } catch (e) { fail('the boot image does not build: ' + e.message); console.log('FAILED: ' + failed); process.exit(1); }
  const K = {}; for (const n of ['T0', 'T1', 'T9', 'T12', 'TL', 'T5']) K[n] = makeCard(n);
  // press the keys one after another (6 frames down, the next when the screen has had time), take the screen 60 frames after the last
  const go = (card, keys, o = {}) => {
    let f = 10; const ks = keys.map(([k, wait = 80]) => { const e = [f, f + 6, [].concat(k)]; f += wait; return e; }); let mem = null;
    const r = runBoot({ boot: ROOT + 'out/fpga/boot/boot.bin', rom: 'card', maxT: 900e6, card: { image: K[card] }, keys: ks, maxFrames: f + 62,
      until: (R, T, m, fn) => { if (!mem && R.menuFrame0 !== null && fn - R.menuFrame0 >= f + 60) mem = Uint8Array.from(m); return false; }, ...o });
    const t = mem ? screenText(mem) : []; if (!r.ok) fail(card + ': ' + r.fail.join('; ')); return { r, t: t.map((l) => l.trim()).filter(Boolean) };
  };
  const has = (t, s) => t.includes(s), show = (t) => JSON.stringify(t), key = (t, s) => t.some((l) => l.includes(s));
  const equal = (r, size) => { const want = banksBytes(size); if (r.tapeLen !== size) return 'length ' + r.tapeLen + ', wanted ' + size; for (let i = 0; i < size; i++) if (r.tape[i] !== want[i]) return 'byte ' + i + ' differs'; return ''; };
  { const { r, t } = go('T0', [['T']]); if (key(t, 'T Tapes') || r.tapeWrites) fail('1 no .TAP: ' + show(t)); else console.log('1: no .TAP on the card: no tape line, T does nothing'); }
  { const a = go('T1', []); if (!key(a.t, 'T Tapes') || !a.t.some((l) => /Starts in/.test(l))) fail('2 the menu: ' + show(a.t));
    const b = go('T1', [['T']]); if (!has(b.t, 'Tapes') || !b.t.some((l) => /^1 +CONNECT$/.test(l)) || key(b.t, 'SPACE More') || !has(b.t, 'ESC Main menu') || !has(b.t, 'ENTER Load')) fail('2 the page: ' + show(b.t));
    const c = go('T1', [['T'], ['1', 200]]), e = equal(c.r, 700);
    if (e || !has(c.t, 'Tape CONNECT: 0, then LOAD') || c.r.handover || c.t.some((l) => /Starts in/.test(l))) fail('2 load: ' + e + ' ' + show(c.t));
    const d = go('T1', [['T'], ['1', 500], ['0']]);
    if (!d.r.handover || d.r.name !== 'CLASSIC ' || equal(d.r, 700)) fail('2 T, 1, 0: ' + (d.r.handover ? d.r.name : 'no hand-over ' + show(d.t)));
    else console.log('2: one tape of 700 bytes: T, 1 loads it (length 700, ' + d.r.tapeWrites + ' bytes written to tape space, none counted as image), then 0 starts Classic; no countdown after the page');
  }
  { const b = go('T9', [['T']]); const rows = b.t.filter((l) => /^[1-9] +A/.test(l)).length;
    const c = go('T9', [['T'], ['9', 200]]), e = equal(c.r, 308);
    if (rows !== 9 || key(b.t, 'SPACE More') || e || !has(c.t, 'Tape A9: 0, then LOAD')) fail('3 nine tapes: ' + rows + ' rows, ' + e + ' ' + show(c.t)); else console.log('3: nine tapes on one page; 9 loads the ninth'); }
  { const a = go('T12', [['T']]), b = go('T12', [['T'], ['SPACE']]), c = go('T12', [['T'], ['SPACE'], ['SPACE']]);
    const n = (t) => t.filter((l) => /^[1-9] +B/.test(l)).length;
    const d = go('T12', [['T'], ['SPACE'], ['4'], ['3', 200]]), e = equal(d.r, 500 + 511 * 11);       // 4 is beyond the three rows: nothing
    const z = go('T12', [['T'], ['0']]);
    if (n(a.t) !== 9 || !key(a.t, 'SPACE More') || !has(a.t, 'Tapes  page 1') || !has(b.t, 'Tapes  page 2') || n(b.t) !== 3 || n(c.t) !== 9 || e || !has(d.t, 'Tape B12: 0, then LOAD') || !key(z.t, 'T Tapes') || z.r.tapeWrites) fail('4 twelve tapes: ' + [n(a.t), n(b.t), n(c.t), e, show(d.t), show(z.t)].join(' '));
    else console.log('4: twelve tapes: 9 rows, SPACE shows 3, SPACE again the first 9; 4 on the short page does nothing, 3 loads the twelfth; 0 goes back'); }
  { // the arrows move the bar and load nothing; ENTER takes the row; ESC goes back with nothing loaded
    const a = go('T12', [['T'], [['CS', '6']], [['CS', '6']], [['CS', '7']], [['CS', '8']]]), c = go('T12', [['T'], [['CS', '6']], [['CS', '6']], ['ENTER', 200]]), e = equal(c.r, 500 + 511 * 2);
    const z = go('T12', [['T'], [['CS', 'SPACE']]]);
    if (a.r.tapeWrites || !has(a.t, 'Tapes  page 1') || e || !has(c.t, 'Tape B3: 0, then LOAD') || !key(z.t, 'T Tapes') || z.r.tapeWrites) fail('8 arrows and ESC: ' + [a.r.tapeWrites, e, show(a.t), show(c.t), show(z.t)].join(' '));
    else console.log('8: the arrows move the bar and load nothing; ENTER loads the third row; ESC goes to the main menu'); }
  { // the colours: row 1 has the bar on opening, the arrow moves it (the text alone does not show this)
    const look = (keys) => { let f = 10; const ks = keys.map((k) => { const e = [f, f + 6, [].concat(k)]; f += 80; return e; }); let mem = null;
      runBoot({ boot: ROOT + 'out/fpga/boot/boot.bin', rom: 'card', maxT: 900e6, card: { image: K.T12 }, keys: ks, maxFrames: f + 62, until: (R, T, m, fn) => { if (!mem && R.menuFrame0 !== null && fn - R.menuFrame0 >= f + 60) mem = Uint8Array.from(m); return false; } });
      return mem ? [3, 4, 5, 11].map((r) => mem[0x5800 + r * 32 + 2].toString(16)).join() : 'no screen'; };
    const a = look([['T']]), b = look([['T'], ['CS', '6']]);
    if (a !== '28,38,38,38' || b !== '38,28,38,38') fail('9 the colours: ' + a + ' then ' + b); else console.log('9: the bar is on row 1, and the arrow moves it to row 2'); }
  { const a = go('TL', [['T'], ['1', 200]], { tapeIn: 5 });
    if (!has(a.t, 'HUGE: Tape too long') || a.r.tapeLen !== 5 || a.r.tapeWrites) fail('5 too long: length ' + a.r.tapeLen + ', ' + a.r.tapeWrites + ' bytes written ' + show(a.t));
    const b = go('TL', [['T'], ['2', 3000]]), e = equal(b.r, 1048576);
    if (e || !has(b.t, 'Tape FULL: 0, then LOAD')) fail('5 exactly 1 MB: ' + e + ' ' + show(b.t)); else console.log('5: 1,048,577 bytes: TAPE TOO LONG, nothing written, the tape there was stays; 1,048,576 bytes load'); }
  { const c = go('T5', [['T'], ['2', 200]]), e = equal(c.r, 1024); if (e || !has(c.t, 'Tape FLIP: 0, then LOAD')) fail('6 FAT16: ' + e + ' ' + show(c.t)); else console.log('6: FAT16: the second tape loads'); }
  { const a = go('T1', [['T'], ['1', 200]]), c = go('T1', [], { menuAsked: true, tapeIn: a.r.tapeLen, kept: a.r.kept }); if (!has(c.t, 'Tape CONNECT: 0, then LOAD')) fail('7 a menu visit with a tape in: ' + show(c.t)); else console.log('7: after a menu visit the menu still names the tape'); }
  console.log('tapes ' + Math.round((Date.now() - t0) / 1000) + ' s');
}
if (part === 'carts') {
  // cartridges (F-223, Node, JS only): the menu's C page, the check of a .DCK file and the load into bank 2, on card images. What bank 2 and the flags must then hold comes from core/tsrun/dock.js (cartPages).
  const { missingTools, makeCard, cartFile, FIVE, CARD_DIR } = await import('../fpga/sim/boot/cards.mjs');
  const miss = missingTools(); if (miss.length) { console.log('NOT RUN: ' + miss.join(', ') + ' not found'); process.exit(77); }
  const { buildBoot } = await import('../fpga/build/boot.mjs');
  const { runBoot } = await import('../fpga/sim/boot/boot-bench.mjs'), { screenText } = await import('../fpga/sim/boot/menu-text.mjs');
  const { cartPages } = await import('../fpga/sim/trace/scenarios-cart.mjs');
  try { buildBoot(); } catch (e) { fail('the boot image does not build: ' + e.message); console.log('FAILED: ' + failed); process.exit(1); }
  const K = {}; for (const n of ['G0', 'G1', 'G2', 'G4']) K[n] = makeCard(n);
  // the keys one after another (6 frames down, then 'wait' frames), the screen 60 frames after the last; a cartridge picked hands over, and then there is no screen
  const go = (card, keys, o = {}, cardOpts = {}) => {
    let f = 10; const ks = keys.map(([k, wait = 80]) => { const e = [f, f + 6, [].concat(k)]; f += wait; return e; }); let mem = null;
    const r = runBoot({ boot: ROOT + 'out/fpga/boot/boot.bin', rom: 'card', maxT: 900e6, card: { image: K[card], ...cardOpts }, keys: ks, maxFrames: f + 62,
      until: (R, T, m, fn) => { if (!mem && R.menuFrame0 !== null && fn - R.menuFrame0 >= f + 60) mem = Uint8Array.from(m); return false; }, ...o });
    const t = mem ? screenText(mem) : []; if (!r.ok) fail(card + ': ' + r.fail.join('; ')); return { r, t: t.map((l) => l.trim()).filter(Boolean) };
  };
  const has = (t, s) => t.includes(s), show = (t) => JSON.stringify(t), key = (t, s) => t.some((l) => l.includes(s)), counting = (t) => t.some((l) => /Starts in/.test(l));
  // the board holds exactly this cartridge
  const holds = (r, bytes) => {
    const p = cartPages(bytes);
    if (r.cartOn !== p.on || r.cartWr !== p.wr) return 'flags on ' + r.cartOn.toString(16) + ' writable ' + r.cartWr.toString(16) + ', wanted ' + p.on.toString(16) + ' ' + p.wr.toString(16);
    for (let s = 0; s < 16; s++) if (p.on >> s & 1) { const at = (236 + s) * 0x2000, i = p.data.subarray(s * 0x2000, (s + 1) * 0x2000).findIndex((v, k) => r.bank2[at + k] !== v); if (i >= 0) return 'page ' + s + ' byte ' + i + ' differs'; }
    return '';
  };
  const own = cartFile('own'), pages = cartFile('pages'), PICK = 260;
  { const a = go('G0', []), b = go('G0', [['C']]); if (a.t.some((l) => /^Cart /.test(l)) || has(b.t, 'Cartridges') || b.r.cartOn) fail('1 no .DCK: ' + show(b.t)); else console.log('1: no .DCK on the card: no line for it, C does nothing'); }
  { const a = go('G1', []), b = go('G1', [['C']]);
    if (!key(a.t, 'T Tapes   C Carts') || !counting(a.t)) fail('2 the menu: ' + show(a.t));
    else if (!has(b.t, 'Cartridges') || !['1  TEST', '2  PAGES', '9  EMPTY'].every((w) => b.t.some((l) => l.replace(/ +/g, '  ') === w)) || key(b.t, 'N Take out')) fail('2 the page: ' + show(b.t));
    else console.log('2: the menu shows T Tapes and C Carts; C lists the nine files'); }
  const stock = Buffer.concat([readFileSync(ROOT + 'roms/ts2068-0.rom'), readFileSync(ROOT + 'roms/ts2068-1.rom')]);
  // Classic was started from the card, with the cartridge in
  const started = (r, bytes) => (!r.handover ? 'no hand-over' : r.handover && r.name !== 'CLASSIC ' ? 'started ' + r.name : Buffer.compare(Buffer.from(r.bank2.subarray(0, 0x6000)), stock) ? 'not stock in bank 2' : holds(r, bytes));
  const one = go('G1', [['C'], ['1', PICK]]);
  // the menu opened again with that cartridge in (the pages stay in memory; this bench has only the flags and the name)
  const left = { menuAsked: true, cartOn: one.r.cartOn, cartWr: one.r.cartWr, kept: one.r.kept }, stays = (r) => r.cartOn === left.cartOn && r.cartWr === left.cartWr;
  { const e = started(one.r, own), c = go('G1', [['C'], ['2', PICK]]), e2 = started(c.r, pages);
    if (e) fail('3 C, 1: ' + e + ' ' + show(one.t));
    if (e2) fail('3 the compare cartridge: ' + e2 + ' ' + show(c.t));
    const n = go('G4', [['C'], ['1', PICK]]), e3 = holds(n.r, own); if (e3 || n.r.handover || !has(n.t, 'Cart TEST: 0 starts it')) fail('3 no ROMS/CLASSIC: ' + e3 + ' ' + show(n.t));
    if (!e && !e2 && !e3) console.log('3: C, 1 loads our cartridge (bank 2 from page 236 with its flags, as core/tsrun/dock.js reads it) and starts Classic; the compare\'s too (RAM, ROM, RAM with data, none, the EXROM bank); with no ROMS/CLASSIC the menu stays and says it is in'); }
  { const page = go('G1', [['C']], left); if (!key(page.t, 'N Take out')) fail('4 the page with one in: ' + show(page.t));
    const a = go('G1', [['C'], ['N']], left); if (a.r.cartOn || a.r.cartWr || !key(a.t, 'T Tapes   C Carts')) fail('4 N: ' + a.r.cartOn + ' ' + show(a.t));
    const z = go('G1', [['C'], ['0'], ['0', 300]], left); if (!z.r.handover || z.r.name !== 'CLASSIC ' || !stays(z.r)) fail('4 0 on the page, then 0: ' + (z.r.handover ? z.r.name : 'no hand-over ' + show(z.t)));
    const b = go('G1', [['T'], ['1', PICK]], left); if (b.r.cartOn || b.r.tapeLen !== 700 || !has(b.t, 'Tape CONNECT: 0, then LOAD')) fail('4 a tape after it: cart ' + b.r.cartOn + ' tape ' + b.r.tapeLen + ' ' + show(b.t));
    const c = go('G1', [['T'], ['1', PICK], ['C'], ['1', PICK]]), e = started(c.r, own); if (e || c.r.tapeLen !== 0) fail('4 it after a tape: tape ' + c.r.tapeLen + ' ' + e + ' ' + show(c.t));
    const d = go('G1', [['1', 600]], left); if (!d.r.handover || d.r.name !== 'LEAPV2  ' || d.r.cartOn) fail('4 another ROM set: ' + (d.r.handover ? d.r.name + ' cart ' + d.r.cartOn : 'no hand-over ' + show(d.t)));
    else if (!failed) console.log('4: N takes it out; 0 goes back and keeps it; a tape takes it out and it takes the tape out; starting LEAPV2 takes it out'); }
  { const a = go('G1', [['C'], [['CS', '6']], [['CS', '6']]], left), z = go('G1', [['C'], [['CS', 'SPACE']]], left);
    if (!stays(a.r) || a.r.handover || !has(a.t, 'Cartridges') || !stays(z.r) || z.r.handover || !key(z.t, 'T Tapes   C Carts')) fail('4b arrows and ESC: ' + show(a.t) + ' ' + show(z.t));
    else console.log('4b: the arrows load nothing; ESC goes to the main menu and keeps the cartridge'); }
  { const bad = [['3', 'Not a cartridge file'], ['4', 'Not a cartridge file'], ['5', 'Not a cartridge file'], ['6', 'Not a cartridge file'], ['7', 'Not a cartridge file'], ['8', 'Not this kind yet'], ['9', 'Not a cartridge file']]; let ok = true;
    for (const [k, msg] of bad) { const a = go('G1', [['C'], [k, PICK]], left);
      if (!stays(a.r) || a.r.handover || !key(a.t, ': ' + msg) || !has(a.t, 'Cartridges') || a.r.cf) { ok = false; fail('5 file ' + k + ': flags ' + a.r.cartOn.toString(16) + ' writes ' + a.r.cf + ' ' + show(a.t)); } }
    if (ok) console.log('5: a page a byte short, half a head, a second head cut, bank 7, page type 4, an empty file: NOT A CARTRIDGE FILE; HOME pages: NOT THIS KIND YET; the page stays and says the file and why, the cartridge that was in stays, nothing is written'); }
  // a read error: the sectors of CARTS/PAGES.DCK are found from a good run; the second one fails in the check (the old cartridge stays), then only at its second read, in the load (none is left)
  { const sector = readFileSync(K.G1).indexOf(pages.subarray(0, 512)) / 512 + 1;              // the file's second sector
    const n = go('G1', [['C'], ['2', PICK]]).r.card.reads.filter((s) => s === sector).length; if (!Number.isInteger(sector) || n !== 2) fail('6: sector ' + sector + ' is read ' + n + ' times, wanted 2 (check and load)');
    const a = go('G1', [['C'], ['2', PICK]], left, { errFrom: { sector, read: 1, seen: 0 } }), e = !stays(a.r) || a.r.handover || a.r.cf;
    if (e || !has(a.t, 'Card read error. Press a key')) fail('6 a read error in the check: ' + a.r.cartOn.toString(16) + ' ' + show(a.t));
    const b = go('G1', [['C'], ['2', PICK]], left, { errFrom: { sector, read: 2, seen: 0 } });
    if (b.r.cartOn || b.r.handover || !has(b.t, 'Card read error. Press a key')) fail('6 a read error in the load: cart ' + b.r.cartOn.toString(16) + ' ' + show(b.t));
    else if (!e) console.log('6: a read error in the check keeps the old cartridge; in the load it leaves none');
    // the card gives another byte the second time, with no error: the first block's bank byte (sector 0 of the file) is 7 in the load
    const c = go('G1', [['C'], ['2', PICK]], left, { errFrom: { sector: sector - 1, read: 2, seen: 0, change: [0, 7] } });
    if (c.r.cartOn || c.r.cartWr || !has(c.t, 'Card read error. Press a key')) fail('6 a byte changed in the load: cart ' + c.r.cartOn.toString(16) + ' ' + show(c.t));
    else console.log('6: a file that reads differently in the load gives the read-error message and leaves none'); }
  { const rows = (t) => t.filter((l) => /^[1-9] +K/.test(l)).length;
    const a = go('G2', [['C']]), b = go('G2', [['C'], ['SPACE']]), c = go('G2', [['C'], ['SPACE'], ['2', PICK]]), e = started(c.r, own);
    if (rows(a.t) !== 9 || !key(a.t, 'SPACE More') || rows(b.t) !== 2 || e) fail('7 eleven files: ' + rows(a.t) + ' ' + rows(b.t) + ' ' + e + ' ' + show(c.t)); else console.log('7: eleven files, FAT16: 9 rows, SPACE shows the other two, the eleventh loads and starts'); }
  { const c = go('G1', [], left), again = go('G1', [['C'], ['1', PICK]], left), e = started(again.r, own), z = go('G1', [['0', 300]], left), d = go('G0', [['C'], ['N']], left);
    if (!has(c.t, 'Cart TEST: 0 starts it') || e || !z.r.handover || z.r.name !== 'CLASSIC ' || !stays(z.r) || d.r.cartOn) fail('8 a menu visit: ' + show(c.t) + ' again ' + e + ' 0: ' + (z.r.handover ? z.r.name : 'no hand-over') + ' N: ' + d.r.cartOn);
    else console.log('8: after a menu visit the menu names the cartridge; C, 1 loads it again and starts it; 0 starts Classic with it; N takes it out even from a card with no .DCK'); }
  { // 10: the test cartridge's way out, on the lab's machine: any key leaves it for BASIC, and BASIC works
    const { createMachine } = await import('../core/machine.js'), { screenText: labText } = await import('./lib.mjs');
    const m = createMachine({ homeRom: readFileSync(ROOT + 'roms/ts2068-0.rom'), exRom: readFileSync(ROOT + 'roms/ts2068-1.rom') }), bad = m.insertCartridge(own);
    const run = (n) => { for (let f = 0; f < n; f++) m.runFrame(); }, press = (...keys) => { for (const [r, b] of keys) m.keyboard.matrix[r] &= ~(1 << b); run(8); m.keyboard.matrix.fill(0x1F); run(8); };
    const seen = () => labText(m).join('\n'), P = [5, 0], SYM = [7, 1], TWO = [3, 1], K = [6, 2], ENTER = [6, 0];
    run(600); const inCart = m.cpu.state.pc >= 0x8000;
    press([7, 0]); run(50); const left = m.cpu.state.pc < 0x8000 && m.memory.f4 === 0;
    const rows = labText(m, { inverse: true }), prompt = rows[23].trim();      // the cursor, with no further key
    if (prompt !== 'K') fail('10 no prompt straight after the key: ' + JSON.stringify(rows));
    press(P); press(TWO); press(SYM, K); press(TWO); press(ENTER); run(50);
    const first = seen().split('\n')[0].trim();
    if (bad || !inCart || !left || first !== '4' || !seen().includes('0 OK, 0:1')) fail('10 a key leaves the test cartridge for BASIC: ' + [bad, inCart, left, JSON.stringify(seen())].join(' '));
    else console.log('10: in the lab, SPACE leaves the test cartridge for BASIC, the cursor is there at once; PRINT 2+2 gives 4, 0 OK'); }
  if (FIVE.every((id) => existsSync(ROOT + 'out/programs/' + id))) {
    K.G5 = makeCard('G5'); let ok = true;
    FIVE.forEach((id, i) => { const a = go('G5', [['C'], [String(i + 1), 400]]), e = started(a.r, cartFile(id)); if (e) { ok = false; fail('9 ' + id + ': ' + e + ' ' + show(a.t)); } });
    if (ok) console.log('9: the five downloaded cartridges load as core/tsrun/dock.js reads them');
  } else console.log('9: out/programs is absent: the five downloaded cartridges NOT RUN');
  console.log('carts ' + Math.round((Date.now() - t0) / 1000) + ' s');
}
if (part === 'taperule') {
  // taperule (RS, F-172, Node, JS only): the start and stop rule of ts_tape (windows of 32,768 machine clocks = 4,096 T at 1x; 16 even reads = listening; 8 windows of 32 reads of row $7F for another EXROM; stock's
  // fetch at $00FF) over the real ROMs on the JS machine, with LOAD "" typed. The rule here is written from the note, not from the RTL (the RTL: fpga-board-tapeauto).
  const { createMachine } = await import('../core/machine.js'), { parseTape, createTape, startTape, earLevel, resetTape } = await import('../core/tsrun/tape.js'), { toTap, testProgram } = await import('../tools/make-tape.mjs');
  const { TICKS_PER_VT } = await import('../core/clock.js'), { leapText, screenText } = await import('./lib.mjs');
  const rd = (f) => readFileSync(ROOT + 'roms/' + f);
  const two = toTap([...testProgram('FIRST ONE LOADED', 'first'), ...testProgram('SECOND ONE LOADED', 'second')]);
  const boot = (homeRom, exRom, stock, frames, tap = two) => {
    const m = createMachine({ homeRom, exRom }); const S = { m, stock, tape: null, auto: false, w: 0, nrd: 0, nrow: 0, nwin: 0, listening: false, go: false, starts: 0, stops: 0, rows: 0 };
    const fresh = () => { const p = parseTape(tap); S.tape = createTape(p.entries, p.format, 0); }; fresh();
    const now = () => Math.floor(m.bus.ticks / TICKS_PER_VT);
    const close = () => { S.listening = S.nrd >= 16; S.nwin = S.nrow >= 32 ? S.nwin + 1 : 0; if (S.nwin === 8) { S.go = true; S.nwin = 0; } if (S.nwin > S.rows) S.rows = S.nwin; S.nrd = 0; S.nrow = 0; };
    const advance = () => { const w = Math.floor(now() / 4096); if (w !== S.w) { close(); if (w > S.w + 1) close(); S.w = w; } };
    const start = () => { if (stock) { S.listening = true; S.nrd = 16; } if (S.tape.state === 'ready') { startTape(S.tape, now()); S.auto = true; S.starts++; } };
    const drain = () => { const t = S.tape, pc = t.pc; if (t.state !== 'playing') return 1; const l = earLevel(t, now(), () => {});
      if (t.state === 'playing' && t.pc !== pc && S.auto && !S.listening) { resetTape(t); S.stops++; }                      // the end of a block's pause and nobody listens
      else if (t.state === 'done') { fresh(); S.stops++; }
      return l; };
    m.keyboard.ear = (port) => { advance(); S.nrd++; if ((port >> 8) === 0x7F) S.nrow++; return drain(); };
    S.run = (n) => { for (let f = 0; f < n; f++) { const end = m.bus.frameStart + 469504; while (m.bus.frameStart < end) { const c = m.cpu.state;
      if (stock ? (c.pc === 0x00FF && (m.memory.f4 & 1) && (m.video.portFF & 0x80)) : S.go) start(); S.go = false; m.stepInstruction(); advance(); if (S.tape.state === 'playing') drain(); } } };
    S.press = (...keys) => { for (const [r, b] of keys) m.keyboard.matrix[r] &= ~(1 << b); S.run(8); m.keyboard.matrix.fill(0x1F); S.run(8); };
    S.run(frames); return S;
  };
  const J = [6, 3], SYM = [7, 1], P = [5, 0], ENTER = [6, 0];
  const block = () => S.tape.state + ' at block ' + S.tape.pc;
  // the BASIC program in memory, as text: PROG ($5C53) to VARS ($5C4B)
  const prog = () => { const ram = S.m.memory.ram, w = (a) => ram[a] | (ram[a + 1] << 8); let t = ''; for (let a = w(0x5C53); a < w(0x5C4B); a++) t += String.fromCharCode(ram[a]); return t; };
  let S = boot(rd('ts2068-0.rom'), rd('ts2068-1.rom'), true, 150);
  { S.press([2, 0]); S.press(ENTER); S.run(100); if (S.starts) fail('1 typing started the tape'); else console.log('1: stock, typing and the key scan: the tape does not start'); }
  S = boot(rd('ts2068-0.rom'), rd('ts2068-1.rom'), true, 150);      // a new machine: the line of test 1 was refused and is still in the editor
  const loadStock = () => { S.press(J); S.press(SYM, P); S.press(SYM, P); S.press(ENTER); };
  { loadStock(); S.run(900);
    if (S.starts !== 1 || !prog().includes('FIRST ONE') || S.tape.state !== 'ready' || S.tape.pc !== 2 || S.stops !== 1) fail('2 LOAD "": starts ' + S.starts + ' stops ' + S.stops + ', ' + block() + ', program ' + JSON.stringify(prog()));
    else console.log('2: stock LOAD "": the tape starts by itself at $00FF, the first program loads, and it stops at the next block'); }
  { S.press(ENTER); S.run(30); loadStock(); S.run(900);
    if (!prog().includes('SECOND ONE')) fail('3 the second LOAD "": ' + block() + ', program ' + JSON.stringify(prog())); else console.log('3: the next LOAD "" loads the second program; at its end the tape is at its start again (' + block() + ')'); }
  S = boot(rd('ts2068-0.rom'), rd('ts2068-1.rom'), true, 150);
  { S.press(J); S.press(SYM, P);      // LOAD "second"
    for (const k of [[1, 1], [2, 2], [0, 3], [5, 1], [7, 3], [1, 2]]) S.press(k); S.press(SYM, P); S.press(ENTER); S.run(1600);
    if (!prog().includes('SECOND ONE') || S.starts !== 1) fail('4 LOAD "second": starts ' + S.starts + ', ' + block() + ', program ' + JSON.stringify(prog())); else console.log('4: LOAD "second" reads past the first program while the loader listens, and loads the second'); }
  // Leap V2: no code of stock's at $00FC, so the key row $7F starts the tape
  S = boot(rd('leap-0.rom'), rd('leap-1.rom'), false, 200);
  { for (let i = 0; i < 6; i++) { S.press([2, 0]); S.press([4, 0]); } if (S.starts) fail('5 typing in Leap started the tape'); else console.log('5: Leap, typing: the tape does not start (at most ' + S.rows + ' windows in a row)'); }
  // a tape Leap itself saved (PRINT "hi", save "abc"): it refuses stock's
  const leapTap = Uint8Array.from(Buffer.from('13000000616263202020202020200d0001810d00c00f00ff0b007072696e7420226869220da9', 'hex'));
  S = boot(rd('leap-0.rom'), rd('leap-1.rom'), false, 300, leapTap);
  { const L = [6, 1], O = [5, 1], A = [1, 0], D = [1, 2], SPACE = [7, 0]; for (const k of [L, O, A, D, SPACE]) S.press(k); S.press(SYM, P); S.press(SYM, P); S.press(ENTER); S.run(900);
    const shown = leapText(S.m, rd('leap-0.rom')).filter(Boolean).join(' | ');
    if (S.starts !== 1 || !shown.includes('LOADED')) fail('6 Leap LOAD "": starts ' + S.starts + ', stops ' + S.stops + ', ' + shown); else console.log('6: Leap LOAD "": starts after 8 windows of row $7F, both blocks load: ' + shown); }
  // 7. with the command hardware: who fetches $00FF with the EXROM in chunk 0. The tape: LOAD "", "t:", *load (its bank stays in). A file: never
  { const { buildCommands } = await import('../rom-ext/commands-build.mjs'), { machine, type } = await import('./commands-lib.mjs'), rom = buildCommands(rd('ts2068-0.rom')).rom;
    const passes = (line, prepare = () => {}) => { const m = machine(rom, { memory: 'plus-128k', video: 'scld2' }); prepare(m); type(m, line); m.keyboard.matrix[6] &= ~1; let n = 0; const from = m.bus.frameStart;
      while (m.bus.frameStart - from < 300 * 469504) { if (m.bus.frameStart - from > 6 * 469504) m.keyboard.matrix.fill(0x1F); if (m.cpu.state.pc === 0x00FF && (m.memory.f4 & 1) && (m.video.portFF & 0x80)) n++; m.stepInstruction(); }
      return [n, screenText(m).join(' ')]; };
    const tape = passes('{LOAD} ""')[0], t = passes('{LOAD} "t:x"')[0], star = passes('*load "" screen')[0], stale = passes('{LOAD} ""', (m) => { m.added.commands.scratch[0] = 4; })[0], [file, shown] = passes('{LOAD} "c:hi"', (m) => m.added.storage.host.put('HI.TAP', toTap(testProgram('FROM THE FILE', 'hi'))));
    if ([tape, t, star, stale].some((n) => n < 1) || file !== 0 || !shown.includes('FROM THE FILE')) fail('7 the tape door: ' + [tape, t, star, stale, file] + ' ' + shown.trim()); else console.log('7: LOAD "", LOAD "t:x", *load "" screen and a LOAD after a broken c: all pass $00FF; LOAD "c:hi" loads its file and never does: a tape in the card player stays still'); }
  console.log('taperule ' + Math.round((Date.now() - t0) / 1000) + ' s');
}
if (part === 'classic') {
  // classic (RS, Node, JS only): the card build's boot program (no block RAM ROM): the stock ROM comes from ROMS/CLASSIC, and a set without HOME or EXROM takes it from there.
  const { missingTools, makeCard } = await import('../fpga/sim/boot/cards.mjs');
  const miss = missingTools(); if (miss.length) { console.log('NOT RUN: ' + miss.join(', ') + ' not found'); process.exit(77); }
  const { buildBoot } = await import('../fpga/build/boot.mjs');
  const { runBoot } = await import('../fpga/sim/boot/boot-bench.mjs'), { screenText } = await import('../fpga/sim/boot/menu-text.mjs');
  let img; try { img = buildBoot(); } catch (e) { fail('the boot image does not build: ' + e.message); console.log('FAILED: ' + failed); process.exit(1); }
  console.log('boot image ' + img.used + ' of 8,192 bytes, sha256 ' + img.sha256);
  const rd = (f) => readFileSync(ROOT + 'roms/' + f), STOCK = [rd('ts2068-0.rom'), rd('ts2068-1.rom')], LV2 = [rd('leap-0.rom'), rd('leap-1.rom')], CMD = rd('commands.bin');
  const go = (o) => runBoot({ boot: ROOT + 'out/fpga/boot/boot.bin', rom: 'card', maxT: 60e6, ...o });
  const K = {}; for (const n of ['K1', 'K2', 'K3', 'K4', 'K5', 'CL', 'C9']) K[n] = makeCard(n);
  const same = (a, off, b) => { for (let i = 0; i < b.length; i++) if (a[off + i] !== b[i]) return off + i; return -1; };
  const check = (r, tag, files, map, banks, name) => {
    if (!r.ok || !r.handover) { fail(tag + ': no hand-over: ' + r.fail.join('; ')); return false; }
    [0, 0x4000, 0x10000].forEach((off, i) => { if (!files[i]) return; const d = same(r.bank2, off, files[i]); if (d >= 0) fail(tag + ': bank 2 differs from the file at 0x' + d.toString(16)); });
    const m = r.map | (r.exstd ? 4 : 0); if (m !== map || r.banks !== banks || r.name !== name) fail(tag + ': map ' + m + ' banks ' + r.banks + ' name "' + r.name + '", wanted ' + map + ', ' + banks + ', "' + name + '"');
    for (const k of ['bc', 'de', 'hl', 'ix', 'iy', 'bc_', 'de_', 'hl_']) if (r.handover.regs[k] !== 0) fail(tag + ': register ' + k + ' is not 0 at the hand-over');
    return true;
  };
  // the screen at menu frame f, and whether a hand-over happened up to there
  const at = (f, o) => { let mem = null; const r = go({ ...o, maxT: 90e6, maxFrames: f + 2, until: (R, T, m, fn) => { if (!mem && R.menuFrame0 !== null && fn - R.menuFrame0 >= f) mem = Uint8Array.from(m); return false; } }); return { r, t: mem ? screenText(mem) : [] }; };
  const line = (t, s) => t.some((l) => l === '  ' + s);
  const NOCLASSIC = 'Card has no ROMS/CLASSIC', NOCARD = 'No card - insert one';
  for (const [tag, c] of [['FAT32', 'K1'], ['FAT16', 'K5']]) {
    const { t } = at(10, { card: { image: K[c] } });
    if (!line(t, 'Starts in 6. Any key stops')) fail('1 ' + tag + ': no countdown: ' + JSON.stringify(t.filter(Boolean)));
    const r = go({ card: { image: K[c] }, maxT: 90e6 });
    if (check(r, '1 ' + tag, STOCK, 7, 0, 'CLASSIC ')) console.log('1 ' + tag + ': Classic from ROMS/CLASSIC after the countdown: bank 2 = the two files, map HOME + EXROM from bank 2, stock EXROM; hand-over at ' + r.handover.T + ' T-states');
  }
  { const r = go({ card: { image: K.K2 }, keys: [[10, 16, ['1']]], fit1: 0x40 });
    if (check(r, '2 banks only', [STOCK[0], STOCK[1], CMD], 7, 5, 'CLASSICX')) console.log('2: CLASSICX (banks only) takes HOME and EXROM from ROMS/CLASSIC, 5 banks'); }
  { const r = go({ card: { image: K.K2 }, keys: [[10, 16, ['2']]] });
    if (check(r, '3 Leap', [LV2[0], LV2[1], null], 3, 0, 'LEAPV2  ')) console.log('3: LEAPV2 keeps its own ROMs (its EXROM is not stock: the tape door stays shut)'); }
  { const r = go({ card: { image: K.K3 } });
    if (check(r, '4 changed EXROM', [STOCK[0]], 3, 0, 'CLASSIC ')) console.log('4: one byte of the EXROM changed at $00FC: Classic starts, map 3 (not stock)'); }
  for (const [tag, c, PUT] of [['no card', null, NOCARD], ['blank card', { image: K.C9 }, 'The card cannot be read']]) {
    const { r, t } = at(400, { card: c });
    if (r.handover) fail('5 ' + tag + ': a hand-over with no ROM'); else if (!line(t, PUT)) fail('5 ' + tag + ': no message: ' + JSON.stringify(t.filter(Boolean))); else if (t.some((l) => /Starts in/.test(l))) fail('5 ' + tag + ': a countdown');
    else console.log('5 ' + tag + ': the menu stays and says ' + PUT + ' (400 frames, no hand-over)');
  }
  { const { r, t } = at(400, { card: null, keys: [[100, 106, ['0']], [140, 146, ['ENTER']]] });
    if (r.handover || !line(t, NOCARD)) fail('5 keys: 0 or ENTER with no card did not stay on the menu'); else console.log('5: 0 and ENTER with no card stay on the menu'); }
  { const { r, t } = at(400, { card: { image: K.K4 } });
    if (r.handover || !line(t, NOCLASSIC)) fail('6 no EXROM.ROM in CLASSIC: ' + JSON.stringify(t.filter(Boolean)));
    const s = go({ card: { image: K.K4 }, keys: [[10, 16, ['2']]] });
    if (check(s, '6 LEAPV2 without CLASSIC', [LV2[0], LV2[1], null], 3, 0, 'LEAPV2  ')) console.log('6: ROMS/CLASSIC without EXROM.ROM: message on row 0, a complete set still starts');
    const b = at(60, { card: { image: K.K4 }, keys: [[10, 16, ['1']]], fit1: 0x40 });
    if (b.r.handover || !line(b.t, NOCLASSIC)) fail('6 CLASSICX without CLASSIC: ' + JSON.stringify(b.t.filter(Boolean))); else console.log('6: a banks-only set is refused with the same message'); }
  { const r = go({ card: { image: K.CL }, maxT: 90e6 });
    if (check(r, '7 DEFAULT leapv2', [LV2[0], LV2[1], null], 3, 0, 'LEAPV2  ')) console.log('7: DEFAULT.TXT names a complete set: it starts though ROMS/CLASSIC is missing'); }
  for (const [tag, c] of [['put in late', null], ['swapped late', { image: K.C9 }]]) {
    const r = go({ card: c, lateCard: { frame: 150, card: { image: K.K1 } }, maxT: 150e6 });
    if (check(r, '8 card ' + tag, STOCK, 7, 0, 'CLASSIC ')) console.log('8: a card ' + tag + ' is found by the once-a-second retry, counted down and started (menu frame ' + (r.handover.frames - r.menuFrame0) + ')');
  }
  console.log('classic ' + Math.round((Date.now() - t0) / 1000) + ' s');
}

if (part === 'stock') {
  // stock (RS 9.2): the card build (ROM_BRAM 0: no block ROM; HOME and EXROM read from SDRAM bank 2) against the JS machine tick for tick at 1x, and once through the real boot program from a card with ROMS/CLASSIC.
  // Above 1x the CPU may wait (F-181); the stock ROM from bank 2 at speed is the path LeapNext and Leap already run on (fpga-spd-core-*-long).
  const { toolsOk } = await import('../fpga/sim/t80/lib.mjs');
  if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
  const { makeRoms } = await import('../fpga/build/roms.mjs'), { buildBoot } = await import('../fpga/build/boot.mjs');
  const { buildBoardMachine } = await import('../fpga/sim/board/machine_build.mjs');
  const { traceCached } = await import('../fpga/sim/trace/js-trace.mjs'), { compare, exitCodeOf } = await import('../fpga/sim/trace/compare.mjs');
  const { missingTools, makeCard } = await import('../fpga/sim/boot/cards.mjs');
  const miss = missingTools(); if (miss.length) { console.log('NOT RUN: ' + miss.join(', ') + ' not found'); process.exit(77); }
  makeRoms(); buildBoot();
  const RUN = ROOT + 'out/fpga/rom/run/'; mkdirSync(RUN, { recursive: true });
  const stock = Buffer.concat([readFileSync(ROOT + 'roms/ts2068-0.rom'), readFileSync(ROOT + 'roms/ts2068-1.rom')]), cmd = readFileSync(ROOT + 'roms/commands.bin');
  const b2 = Buffer.alloc(0x10000 + cmd.length); stock.copy(b2, 0); cmd.copy(b2, 0x10000);
  const b2File = RUN + 'stock.b2'; writeFileSync(b2File, b2);
  const tb = Date.now();
  const mach = await buildBoardMachine({ ram: 'sdram', romCard: true });
  console.log('card-form bench ' + (mach.built ? 'built' : 'up to date') + ' in ' + Math.round((Date.now() - tb) / 1000) + ' s (not counted below)');
  const run = (bench, tag, scenario, frames, extra, replay = 'stop,int') => {
    const js = traceCached(scenario, frames, { stops: 'after' }), hdl = RUN + tag;
    const r = spawnSync(bench.exe, [js.prefix, hdl, '--replay', replay, '--hdl-ports', 'F4,FF,odd', '--mach-edge', '0', ...extra], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
    if (r.status !== 0) { fail(tag + ': the bench exited ' + r.status + ': ' + r.stdout.slice(-300) + r.stderr.slice(-300)); return { out: r.stdout, c: null }; }
    let c = null; try { c = compare(js.prefix, hdl); } catch (e) { fail(tag + ': the compare could not run: ' + e.message); }
    return { out: r.stdout, c, hdl };
  };
  const expect = (tag, x) => {
    if (!x.c) return;
    if (exitCodeOf(x.c) !== 0) { fail(tag + ': differs from the JS machine:\n' + x.c.text.split('\n').slice(0, 30).join('\n')); return; }
    const m = /REFRESH gap_max (\d+) late_cnt (\d+)/.exec(x.out); if (!m) fail(tag + ': no REFRESH line'); else if (+m[2] !== 0 || +m[1] >= 1757) fail(tag + ': late ' + m[2] + ', refresh gap ' + m[1]);
    console.log(tag + ': ' + x.c.text.split('\n').find((l) => l.startsWith('MATCH')).slice(0, 110) + (m ? ', late ' + m[2] + ', refresh gap ' + m[1] : ''));
    for (const e of ['rows', 'ins', 'frames', 'ram', 'ramend', 'inputs', 'audio']) rmSync(x.hdl + '.' + e, { force: true });
  };
  const card = ['--map', '3', '--bank2', b2File];
  for (const [scenario, frames] of [['boot', 5], ['int-mix', 10], ['contend', 4], ['raster', 4], ['paging', 3], ['ay', 4], ['keys', 10]]) expect(scenario, run(mach, scenario, scenario, frames, card));
  // bitk1 exists to stop on the recorded T80 difference K1 (LD HL,(07FF), BIT 0,(HL)): the same stop as with the block ROM
  { const x = run(mach, 'bitk1', 'bitk1', 1, card); if (!x.c || x.c.result !== 'known-stop' || x.c.known !== 'K1') fail('bitk1: expected the known stop K1; got ' + (x.c ? x.c.result + ' ' + x.c.known : 'no result')); else console.log('bitk1: KNOWN STOP K1 at row ' + x.c.row + ', as with the block ROM'); }
  // the tape door over the EXROM read from bank 2 (ex_std): as over the block ROM
  expect('gw-tape (the tape door over the EXROM in bank 2)', run(mach, 'gw-tape', 'gw-tape', 2, [...card, '--banks', '5'], 'int'));
  // planted: one bit of one byte of the EXROM as the CPU reads it from bank 2: the compare names it
  { const x = run(mach, 'paging-plant', 'paging', 3, [...card, '--plant-mem', '4000']);
    if (!x.c || exitCodeOf(x.c) !== 1 || x.c.kind !== 'din') fail('planted EXROM byte: expected exit 1, kind din; got ' + (x.c ? x.c.result + ' ' + x.c.kind : 'no result')); else console.log('planted: a flipped EXROM byte read from bank 2 is found at row ' + x.c.row); }
  // through the real boot program: card K1 (ROMS/CLASSIC only), key 0, then 5 frames from the hand-over equal the JS stock machine
  { const bm = await buildBoardMachine({ ram: 'sdram', bootRun: true, romCard: true });
    const b2out = RUN + 'bootclassic.b2';
    const x = run(bm, 'boot-card', 'boot', 5, ['--boot-card', makeCard('K1'), '--boot-key', '20', '--b2-out', b2out]);
    const l = x.out.split('\n').find((q) => q.startsWith('BOOTRUN ')) ?? '', o = Object.fromEntries(l.slice(8).split(' ').map((w) => w.split('=')));
    if (!l) fail('boot from the card: no BOOTRUN line');
    else if (o.state !== '1' || o.home_sd !== '1' || o.ex_sd !== '1' || o.banks !== '0' || o.src !== '1' || o.regs_bad !== '0' || o.f4 !== '0' || o.ff !== '0') fail('boot from the card: ' + l);
    else if (Buffer.compare(readFileSync(b2out).subarray(0, 0x6000), stock) !== 0) fail('boot from the card: bank 2 does not hold the two files');
    else console.log('boot from the card: ' + o.blocks + ' SD blocks read, bank 2 holds HOME and EXROM, RUN with both from bank 2 (hand-over at ' + Number(o.hand_T).toLocaleString('en') + ' T-states)');
    expect('boot 5 frames from the hand-over', x); }
  console.log('stock ' + Math.round((Date.now() - t0) / 1000) + ' s');
}

if (part === 'cart' || part === 'cartfive') {
  // cartridges (F-223): the card build with a cartridge's pages in bank 2 (from page 236) and its two flag words, against the JS machine with the same cartridge inserted (core/memory.js).
  const { toolsOk } = await import('../fpga/sim/t80/lib.mjs');
  if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
  const { makeRoms } = await import('../fpga/build/roms.mjs'), { buildBoot } = await import('../fpga/build/boot.mjs');
  const { buildBoardMachine } = await import('../fpga/sim/board/machine_build.mjs');
  const { traceCached } = await import('../fpga/sim/trace/js-trace.mjs'), { compare, exitCodeOf } = await import('../fpga/sim/trace/compare.mjs'), F = await import('../fpga/sim/trace/format.mjs');
  const { createScenario } = await import('../fpga/sim/trace/scenarios.mjs'), C = await import('../fpga/sim/trace/scenarios-cart.mjs');
  makeRoms(); buildBoot();
  const RUN = ROOT + 'out/fpga/rom/run/'; mkdirSync(RUN, { recursive: true });
  const home = readFileSync(ROOT + 'roms/ts2068-0.rom'), ex = readFileSync(ROOT + 'roms/ts2068-1.rom');
  const tb = Date.now();
  const mach = await buildBoardMachine({ ram: 'sdram', romCard: true }), planted = await buildBoardMachine({ ram: 'sdram', romCard: true, plant: 'PLANT_CART_ROMWR' });
  console.log('card-form benches ' + [mach, planted].map((x) => (x.built ? 'built' : 'up to date')).join(', ') + ' in ' + Math.round((Date.now() - tb) / 1000) + ' s (not counted below)');
  const options = (name) => {                                       // bank 2: HOME, EXROM at pages 0-2, the cartridge at pages 236-251; the flags
    const p = C.cartPages(C.cartridgeOf(name)), b2 = Buffer.alloc(236 * 0x2000 + p.data.length);
    home.copy(b2, 0); ex.copy(b2, 0x4000); p.data.copy(b2, 236 * 0x2000);
    const f = RUN + 'cart.b2'; writeFileSync(f, b2);
    return ['--map', '3', '--bank2', f, '--cart', String(p.on), String(p.wr)];
  };
  const run = (bench, tag, scenario, frames, extra, replay = 'stop,int') => {
    const js = traceCached(scenario, frames, { stops: 'after' }), hdl = RUN + tag;
    const r = spawnSync(bench.exe, [js.prefix, hdl, '--replay', replay, '--hdl-ports', 'F4,FF,odd', '--mach-edge', '0', ...options(scenario), ...extra], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
    if (r.status !== 0) { fail(tag + ': the bench exited ' + r.status + ': ' + r.stdout.slice(-300) + r.stderr.slice(-300)); return { c: null, hdl, js }; }
    if (replay !== 'stop,int') return { out: r.stdout, c: null, hdl, js, ran: true };       // above 1x there is no JS trace to compare with: the caller reads the RAM
    let c = null; try { c = compare(js.prefix, hdl); } catch (e) { fail(tag + ': the compare could not run: ' + e.message); }
    return { out: r.stdout, c, hdl, js };
  };
  const expect = (tag, x) => {
    if (!x.c) return false;
    if (exitCodeOf(x.c) !== 0) { fail(tag + ': differs from the JS machine:\n' + x.c.text.split('\n').slice(0, 30).join('\n')); return false; }
    const m = /REFRESH gap_max (\d+) late_cnt (\d+)/.exec(x.out); if (!m) fail(tag + ': no REFRESH line'); else if (+m[2] !== 0 || +m[1] >= 1757) fail(tag + ': late ' + m[2] + ', refresh gap ' + m[1]);
    console.log(tag + ': ' + x.c.text.split('\n').find((l) => l.startsWith('MATCH')).slice(0, 110) + (m ? ', late ' + m[2] + ', refresh gap ' + m[1] : ''));
    return true;
  };
  const clean = (x) => { for (const e of ['rows', 'ins', 'frames', 'ram', 'ramend', 'inputs', 'audio']) rmSync(x.hdl + '.' + e, { force: true }); };
  if (part === 'cart') {
  // the lab first: the program's results are what the cartridge alone says they must be
  const lab = createScenario('cart-pages'); for (let i = 0; i < 3; i++) lab.runFrame();
  const bad = C.cartProblems(lab.memory.ram, ex, home); if (bad.length) fail('cart-pages in the lab: ' + bad.slice(0, 4).join('; ')); else console.log('cart-pages in the lab: 32 blocks and the routine in a DOCK page read, write and keep as the cartridge says');
  const records = (x) => (readFileSync(x.hdl + '.ins').length - F.HEADER_BYTES) / F.REC_BYTES;
  let records1x = 0;
  { const x = run(mach, 'cart-pages', 'cart-pages', 3, []); if (expect('cart-pages at 1x, tick for tick', x)) records1x = records(x); clean(x); }
  // above 1x the CPU may wait (F-181): the results, not the ticks, driven by the 1x trace with the ceiling raised. A cartridge write goes to bank 2 and through the read buffer
  for (const speed of [4, 8]) {
    const x = run(mach, 'cart-pages-' + speed, 'cart-pages', 3, ['--speed', String(speed)], 'int');
    if (!x.ran) continue;
    const ram = new Uint8Array(0x10000); ram.set(F.readFileKind(x.hdl + '.ramend', 'ramend'), 0x4000); const q = C.cartProblems(ram, ex, home);
    if (q.length) fail('cart-pages at ' + speed + 'x: ' + q.slice(0, 4).join('; '));
    else if (records(x) === records1x) fail('cart-pages at ' + speed + 'x: the run is no different from 1x: did the ceiling take effect?');
    else console.log('cart-pages at ' + speed + 'x: the same results');
    clean(x);
  }
  { const x = run(planted, 'cart-plant', 'cart-pages', 3, []);
    if (!x.c || exitCodeOf(x.c) !== 1 || x.c.kind !== 'din') fail('planted PLANT_CART_ROMWR: expected exit 1, kind din; got ' + (x.c ? x.c.result + ' ' + x.c.kind : 'no result')); else console.log('planted PLANT_CART_ROMWR (a ROM page takes writes): found at row ' + x.c.row); clean(x); }
  }
  // the downloaded cartridges, each from reset until its screen stands (the downloads are not in git: node tests/programs/fetch.mjs). 'cart' runs Flight Simulator; 'cartfive' (step end) the other four.
  // Toolkit meets the T80 core's recorded difference K1 (BIT n,(HL): two undocumented flag bits) in the stock ROM at frame 134: the tick compare must end there, and the screen at frame 145 must still be the lab's
  for (const [id, frames, known] of (part === 'cart' ? [['cart-flight', 140]] : [['cart-chess', 165], ['cart-toolkit', 145, 'K1'], ['cart-budgeter', 130], ['cart-mterm', 205]])) {
    if (!existsSync(ROOT + 'out/programs/' + id)) { console.log(id + ': out/programs is absent: that case NOT RUN'); continue; }
    const t = Date.now(), x = run(mach, id, 'cart-real:' + id, frames, []);
    if (!known) expect(id + ', ' + frames + ' frames from reset', x);
    else if (!x.c || x.c.result !== 'known-stop' || x.c.known !== known) fail(id + ': expected the known stop ' + known + '; got ' + (x.c ? x.c.result + ' ' + x.c.known + '\n' + x.c.text.split('\n').slice(0, 30).join('\n') : 'no result'));
    else {
      console.log(id + ': equal up to the known stop ' + known + ' at row ' + x.c.row);
      const y = run(mach, id + '-screen', 'cart-real:' + id, frames, [], 'int'), lab = createScenario('cart-real:' + id);
      for (let i = 0; i < frames; i++) lab.runFrame();
      const want = Buffer.from(lab.memory.ram.subarray(0x4000, 0x5B00)), got = y.ran ? Buffer.from(F.readFileKind(y.hdl + '.ramend', 'ramend').subarray(0, 0x1B00)) : Buffer.alloc(0);
      if (Buffer.compare(got, want) !== 0) fail(id + ': the screen at frame ' + frames + ' differs from the lab\'s'); else console.log(id + ': the screen at frame ' + frames + ' is the lab\'s');
      clean(y);
    }
    clean(x); console.log(id + ' ' + Math.round((Date.now() - t) / 1000) + ' s');
  }
  console.log('cart ' + Math.round((Date.now() - t0) / 1000) + ' s');
  if (!failed && !(part === 'cart' ? ['cart-flight'] : ['cart-chess', 'cart-toolkit', 'cart-budgeter', 'cart-mterm']).some((id) => existsSync(ROOT + 'out/programs/' + id))) { console.log('NOT RUN: no downloaded cartridge in out/programs (node tests/programs/fetch.mjs)'); process.exit(77); }
}

if (part === 'cartctl') {
  // cartctl (F-223, Verilator): the cartridge's flags in ts_romctl itself (fpga/sim/boot/cartctl_bench.cpp): kept through a visit to the menu, taken out by frame 87 and $60, $C5 shut while a program runs
  const { toolsOk } = await import('../fpga/sim/t80/lib.mjs');
  if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
  const { buildBoardBench } = await import('../fpga/sim/board/build.mjs');
  const b = await buildBoardBench({ name: 'cartctl', top: 'cartctl_top', prefix: 'Vcartctl', files: ['fpga/sim/boot/cartctl_top.v', 'fpga/rtl/board/ts_romctl.v', 'fpga/rtl/board/ts_spi.v'], cpp: 'fpga/sim/boot/cartctl_bench.cpp', args: ['-Wno-WIDTH'] });
  const r = spawnSync(b.exe, [], { cwd: ROOT, encoding: 'utf8' }); process.stdout.write(r.stdout);
  if (r.status !== 0) fail('cartctl: the bench exited ' + r.status + ' ' + r.stderr.slice(-300));
  console.log('cartctl ' + Math.round((Date.now() - t0) / 1000) + ' s');
}

if (part === 'menureg') {
  // menureg (Verilator): register $0A of the pair ($42 then $BD) reaches ts_romctl's menu event (fpga/sim/boot/menureg_bench.cpp)
  const { toolsOk } = await import('../fpga/sim/t80/lib.mjs');
  if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
  const { buildBoardBench } = await import('../fpga/sim/board/build.mjs');
  const b = await buildBoardBench({ name: 'menureg', top: 'menureg_top', prefix: 'Vmenureg', files: ['fpga/sim/boot/menureg_top.v', 'fpga/rtl/board/ts_gw.v', 'fpga/rtl/board/ts_romctl.v', 'fpga/rtl/board/ts_spi.v'], cpp: 'fpga/sim/boot/menureg_bench.cpp', args: ['-Wno-WIDTH', '-Wno-PINMISSING'] });
  const r = spawnSync(b.exe, [], { cwd: ROOT, encoding: 'utf8' }); process.stdout.write(r.stdout);
  if (r.status !== 0) fail('menureg: the bench exited ' + r.status + ' ' + r.stderr.slice(-300));
  console.log('menureg ' + Math.round((Date.now() - t0) / 1000) + ' s');
}

if (part === 'cartboot') {
  // cartboot (F-223): the whole way on the board's form. BOOT_RUN with the real boot program and a card that has CLASSIC and CARTS/TEST.DCK; C, 1 typed in the menu; after the hand-over 200 frames equal
  // the JS machine with that cartridge inserted: our test cartridge runs to its end (every line OK, both counts).
  const { toolsOk } = await import('../fpga/sim/t80/lib.mjs');
  if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
  const { missingTools, makeCard } = await import('../fpga/sim/boot/cards.mjs');
  const miss = missingTools(); if (miss.length) { console.log('NOT RUN: ' + miss.join(', ') + ' not found'); process.exit(77); }
  const { makeRoms } = await import('../fpga/build/roms.mjs'), { buildBoot } = await import('../fpga/build/boot.mjs');
  const { buildBoardMachine } = await import('../fpga/sim/board/machine_build.mjs');
  const { traceCached } = await import('../fpga/sim/trace/js-trace.mjs'), { compare, exitCodeOf } = await import('../fpga/sim/trace/compare.mjs');
  const { cartPages, cartridgeOf } = await import('../fpga/sim/trace/scenarios-cart.mjs');
  makeRoms(); buildBoot();
  const RUN = ROOT + 'out/fpga/rom/run/'; mkdirSync(RUN, { recursive: true });
  const bm = await buildBoardMachine({ ram: 'sdram', bootRun: true, romCard: true });
  const js = traceCached('cart-own', 200, { stops: 'after' }), hdl = RUN + 'cartboot', b2 = RUN + 'cartboot.b2';
  const key = (bit, at) => ['--boot-step', bit + ':' + at + ':' + (at + 600000)];
  const r = spawnSync(bm.exe, [js.prefix, hdl, '--replay', 'stop,int', '--hdl-ports', 'F4,FF,odd', '--mach-edge', '0', '--boot-card', makeCard('G3'), ...key(3, 3000000), ...key(15, 8000000), '--b2-out', b2], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status !== 0) fail('cartboot: the bench exited ' + r.status + ': ' + r.stdout.slice(-300) + r.stderr.slice(-300));
  else {
    const l = r.stdout.split('\n').find((q) => q.startsWith('BOOTRUN ')) ?? '', o = Object.fromEntries(l.slice(8).split(' ').map((w) => w.split('=')));
    if (o.state !== '1' || o.regs_bad !== '0' || o.f4 !== '0' || o.ff !== '0' || +o.hand_T < 8000000) fail('cartboot: the hand-over: ' + l);
    else console.log('cartboot: C, 1 typed; hand-over at ' + Number(o.hand_T).toLocaleString('en') + ' T-states, ' + o.blocks + ' SD blocks read');
    const c = compare(js.prefix, hdl);
    if (exitCodeOf(c) !== 0) fail('cartboot: differs from the JS machine:\n' + c.text.split('\n').slice(0, 30).join('\n'));
    else console.log('cartboot, 200 frames from the hand-over: ' + c.text.split('\n').find((q) => q.startsWith('MATCH')).slice(0, 110));
  }
  for (const e of ['rows', 'ins', 'frames', 'ram', 'ramend', 'inputs', 'audio']) rmSync(hdl + '.' + e, { force: true });
  console.log('cartboot ' + Math.round((Date.now() - t0) / 1000) + ' s');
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
  console.log('boot image ' + img.used + ' bytes of 12,288, sha256 ' + img.sha256);
  const BOOT = ROOT + 'out/fpga/boot/boot.bin', bootSize = img.bin.length;
  const rd = (f) => readFileSync(ROOT + 'roms/' + f);
  const sum16 = (...bufs) => bufs.reduce((a, b) => (a + b.reduce((x, y) => x + y, 0)) & 0xFFFF, 0);
  const LV2 = [rd('leap-0.rom'), rd('leap-1.rom')], LN = [rd('leapnext-0.rom'), rd('leapnext-1.rom'), rd('leapnext-banks.bin')];
  const C = {}; for (const n of ['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C9', 'CL']) C[n] = makeCard(n);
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

  // expected screens. The menu (2026-12-26): title on row 1, the sets from row 4, one message on row 16 (a problem, the countdown or LOADING), the keys on row 21 and the S1 line on row 23; left margin 2
  const BLANK = Array(24).fill(''), IN = (x) => x === '' ? '' : '  ' + x;
  const stepOf = (sets) => (sets <= 5 ? 2 : 1), rowOf = (i, sets) => 4 + i * stepOf(sets), MSG = 16;       // six rows or fewer: a blank line between the sets
  // a refused set's row has a red number: rowAttr is -1 there, and cells 2 (the number) and 4 (the name) are checked
  const screenOf = (names, hl, refused, msg = '', msgAttr = 0x38) => { const t = BLANK.slice(), a = Array(24).fill(0x38), cells = [], n = names.length;
    t[0] = ' '.repeat(23) + '######'; t[1] = IN('TS2068') + ' '.repeat(14) + '######'; a[0] = a[1] = -1;      // the colour bars (their attributes: tests/fpga-menu.mjs)
    t[21] = IN('S Setup'); t[23] = IN('Back here: hold S1 2 seconds'); ['Classic', ...names].forEach((x, i) => { t[rowOf(i, n)] = IN((i) + '  ' + x); }); a[rowOf(hl, n)] = 0x28;
    for (const i of refused) { const r = rowOf(i, n); a[r] = -1; cells.push([r, 2, i === hl ? 0x2A : 0x3A], [r, 4, i === hl ? 0x28 : 0x38]); }
    t[MSG] = IN(msg); a[MSG] = msg === '' ? 0x38 : msgAttr; return { t, a, cells }; };
  const C2NAMES = ['BADHOME', 'CLASSICX', 'EMPTY SET', 'Leap V2 (MIT)', 'LNXTEST'];
  const WHY = { 1: 'HOME.ROM is the wrong size', 2: 'This machine lacks COMMANDS', 3: 'No ROM files in its folder' };
  const c2screen = (hl) => screenOf(C2NAMES, hl, [1, 2, 3], WHY[hl] ?? '', 0x3A);
  const diffScreen = (mem, want) => { const got = screenText(mem); const bad = []; for (let r = 0; r < 24; r++) { if (got[r] !== want.t[r]) bad.push('row ' + r + ' text "' + got[r] + '" wanted "' + want.t[r] + '"'); else if (rowAttr(mem, r) !== want.a[r]) bad.push('row ' + r + ' attribute ' + rowAttr(mem, r).toString(16) + ' wanted ' + want.a[r].toString(16)); } for (const [r, c, v] of want.cells) if (mem[0x5800 + r * 32 + c] !== v) bad.push('row ' + r + ' cell ' + c + ' attribute ' + mem[0x5800 + r * 32 + c].toString(16) + ' wanted ' + v.toString(16)); return bad; };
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
  // 360 frames (6 s, F-191): each digit is seen near the start and near the end of its own second (frames 60k+4 and 60k+56)
  const COUNT = 360, digitAt = [6, 5, 4, 3, 2, 1].flatMap((n, k) => [[60 * k + 10, n], [60 * k + 56, n]]);      // (+10: the mixed-case menu takes a few frames to draw)
  { const { r, out } = snaps(digitAt.map(([f]) => f), { card: card2(), maxT: 60e6 });
    if (handedOver(r, '2')) {
      for (const [f, n] of digitAt) { const t = out[f] ? rowText(out[f].mem, MSG) : '(no screen)'; if (t !== '  Starts in ' + n + '. Any key stops') fail('2: the countdown line at frame ' + f + ' is "' + t + '", wanted digit ' + n); }
      const hf = r.handover.frames - r.menuFrame0; if (hf < COUNT) fail('2: hand-over at menu frame ' + hf + ', before the countdown ended'); const loadT = r.handover.T - r.menuT0 - COUNT * FRAME; if (loadT < 0 || loadT > 4e6) fail('2: the load took ' + loadT + ' T-states');
      checkSet(r, [LV2[0], LV2[1], null], '2'); if (r.map !== 3 || r.banks !== 0 || r.name !== 'LEAPV2  ') fail('2: map ' + r.map + ' banks ' + r.banks + ' name "' + r.name + '"'); zeroRegs(r, '2');
      console.log('2: LEAPV2 after the countdown (menu frame ' + hf + '), bank 2 = the files, counter ' + r.counter.len + ' bytes sum 0x' + r.counter.sum.toString(16));
      globalThis.T2 = r.handover.T - r.menuT0 - COUNT * FRAME;
    } }
  // 2b. no DEFAULT.TXT (card C4): the same countdown names Classic, and Classic starts at its end, not before
  { const { r, out } = snaps([4, 356], { card: { image: C['C4'] }, maxT: 60e6 });
    if (handedOver(r, '2b')) {
      for (const [f, n] of [[4, 6], [356, 1]]) { const t = out[f] ? rowText(out[f].mem, MSG) : '(no screen)'; if (t !== '  Starts in ' + n + '. Any key stops') fail('2b: the countdown line at frame ' + f + ' is "' + t + '"'); }
      const hf = r.handover.frames - r.menuFrame0; if (hf < COUNT || hf > COUNT + 30) fail('2b: hand-over at menu frame ' + hf + ', wanted just after ' + COUNT);
      if (r.name !== 'CLASSIC ' || r.map !== 0) fail('2b: started "' + r.name + '" map ' + r.map); zeroRegs(r, '2b');
      console.log('2b: digits 6 to 1, then Classic at menu frame ' + hf); } }
  // 2c. any key stops it: CAPS SHIFT alone at frame 100 (it starts nothing), the menu is still there after the countdown would have ended
  { const { r, out } = snaps([420], { card: card2(), keys: [[100, 106, ['CS']]], maxFrames: 421, maxT: 120e6 });
    if (r.handover) fail('2c: hand-over though a key stopped the countdown'); else if (!out[420] || rowText(out[420].mem, MSG) !== '') fail('2c: the countdown line after a key is "' + (out[420] ? rowText(out[420].mem, MSG) : '(no screen)') + '"');
    else console.log('2c: a key at frame 100 stops the countdown: the menu still waits at frame 420'); }

  // 3. key 5 at frame 10: LNXTEST
  { const r = go({ card: card2(), keys: [[10, 16, ['5']]], maxT: 60e6 });
    if (handedOver(r, '3')) { checkSet(r, LN, '3'); if (r.map !== 3 || r.banks !== 7 || r.name !== 'LNXTEST ') fail('3: map ' + r.map + ' banks ' + r.banks + ' name "' + r.name + '"'); zeroRegs(r, '3');
      const keyT = r.menuT0 + 10 * FRAME; globalThis.T3 = r.handover.T - keyT; console.log('3: LNXTEST by key 5, bank 2 = the three files, banks 7, ' + r.counter.len + ' bytes; key to hand-over about ' + globalThis.T3 + ' T-states'); } }

  // 4. refused sets
  { const { r, out } = snaps([50], { card: card2(), keys: [[10, 14, ['2']]], maxFrames: 60, maxT: 60e6 });
    if (r.handover) fail('4: a refused set started'); const d = diffScreen(out[50].mem, c2screen(2)); d.forEach((x) => fail('4 key 2: ' + x)); }
  { const { r, out } = snaps([50, 110], { card: card2(), keys: [[10, 14, ['2']], [60, 64, ['0']]], maxT: 60e6 });
    if (out[50] && screenText(out[50].mem)[MSG] !== '  This machine lacks COMMANDS') fail('4: key 2 did not show This machine lacks COMMANDS'); if (handedOver(r, '4 then 0')) { if (r.name !== 'CLASSIC ' || r.map !== 0) fail('4: key 0 after a refused set did not start Classic'); } }
  for (const [k, hl] of [['1', 1], ['3', 3]]) { const { r, out } = snaps([50], { card: card2(), keys: [[10, 14, [k]]], maxFrames: 60, maxT: 60e6 }); if (r.handover) fail('4: refused set ' + k + ' started'); diffScreen(out[50].mem, c2screen(hl)).forEach((x) => fail('4 key ' + k + ': ' + x)); }
  // 4b (F8 carry): a machine that has the command part ($C5 reads $40, as the F8 build does) starts CLASSICX; one that lacks it refuses it (above). Found on the board: the needs word lookup returned a table pointer, so every word read unmet.
  { const r = go({ card: card2(), keys: [[10, 16, ['2']]], fit1: 0x40, maxT: 60e6 });
    if (handedOver(r, '4b') && (r.banks !== 5 || r.map !== 0)) fail('4b: CLASSICX with fit1 = $40: map ' + r.map + ' banks ' + r.banks); }
  console.log('4: refused sets stay on the menu with their reason; with the command part fitted CLASSICX starts (4b)');

  // 5. navigation
  { const moves = [['CS', '6', 5], ['CS', '6', 5], ['CS', '6', 5], ...Array(6).fill(['CS', '7', 4]), ...Array(4).fill(['CS', '6', 5])]; const ks = [], snapF = []; let f = 12;
    moves.forEach(([a, b], i) => { ks.push([f, f + 5, [a, b]]); snapF.push(f + 9); f += 12; });
    ks.push([f, f + 5, ['ENTER']]);
    const { r, out } = snaps(snapF, { card: card2(), keys: ks, maxT: 90e6 });
    const wantHl = [5, 5, 5, 4, 3, 2, 1, 0, 0, 1, 2, 3, 4]; const got = snapF.map((w) => out[w] && Array.from({ length: 6 }, (_, i) => out[w].mem[0x5800 + (4 + 2 * i) * 32 + 4]).findIndex((a) => a === 0x28));
    wantHl.forEach((w, i) => { if (got[i] !== w) fail('5: after move ' + (i + 1) + ' the highlight is on ' + got[i] + ', wanted ' + w); });
    if (out[snapF[0]]) diffScreen(out[snapF[0]].mem, c2screen(5)).forEach((x) => fail('5 after the first move: ' + x));
    if (handedOver(r, '5')) { if (r.name !== 'LEAPV2  ') fail('5: ENTER started "' + r.name + '"'); checkSet(r, [LV2[0], LV2[1], null], '5'); } }
  { const { r, out } = snaps([30], { card: card2(), keys: [[10, 20, ['CS']], [11, 16, ['6']]], maxFrames: 40, maxT: 60e6 }); if (!out[30] || rowAttr(out[30].mem, 14) !== 0x28) fail('5: CAPS SHIFT held a frame before 6 did not move the highlight down'); void r; }
  console.log('5: highlight moves, no wrap, ENTER starts the highlighted set');

  // 6. menu_asked: no countdown, whole screen; and no card
  { const { r, out } = snaps([300], { card: card2(), menuAsked: true, maxFrames: 301, maxT: 120e6 });
    if (r.handover) fail('6: hand-over with menu_asked'); const d = diffScreen(out[300].mem, c2screen(4)); d.forEach((x) => fail('6 C2: ' + x)); }
  { const { r, out } = snaps([300], { card: null, menuAsked: true, maxFrames: 301, maxT: 120e6 });
    if (r.handover) fail('6: hand-over with menu_asked and no card');
    const want = screenOf([], 0, [], 'No card - insert one', 0x3A);
    diffScreen(out[300].mem, want).forEach((x) => fail('6 no card: ' + x));
    const dump = Buffer.alloc(6913); dump.set(out[300].mem.subarray(0x4000, 0x5B00)); dump[6912] = 7; mkdirSync(ROOT + 'out/fpga/boot/', { recursive: true }); writeFileSync(ROOT + 'out/fpga/boot/menu-nocard.bin', dump); }
  console.log('6: with menu_asked the menu stays (no countdown, no hand-over in 300 frames); the no-card menu is out/fpga/boot/menu-nocard.bin');

  // 7. C3, C4 on the SDSC model
  { const { out } = snaps([30], { card: { image: C['C3'] }, menuAsked: true, maxFrames: 31, maxT: 60e6 }); const t = screenText(out[30].mem);
    for (let i = 1; i <= 9; i++) if (t[4 + i] !== '  ' + i + '  S0' + i) fail('7 C3: row ' + (4 + i) + ' "' + t[4 + i] + '"'); if (t[14] !== '  More than 9 sets: some hidden' || t[MSG] !== '') fail('7 C3: rows 14 and 16 "' + t[14] + '", "' + t[MSG] + '"'); }
  { const r = go({ card: { image: C['C4'], v1: true }, keys: [[10, 14, ['1']]], maxT: 60e6 }); if (handedOver(r, '7 C4 SDSC')) { checkSet(r, [LV2[0], LV2[1], null], '7 C4'); if (!r.card.v1) fail('7: not the SDSC model'); } }
  { const { r, out } = snaps([30], { card: { image: C['C5'] }, menuAsked: true, maxFrames: 31, maxT: 60e6 }); const t = screenText(out[30].mem); if (t[6] !== '  1  Leap V2 (MIT)') fail('7 C5: row 6 "' + t[6] + '"'); void r; }
  { const r = go({ card: { image: C['C5'] }, keys: [[10, 14, ['1']]], maxT: 60e6 }); if (handedOver(r, '7 C5 FAT16')) checkSet(r, [LV2[0], LV2[1], null], '7 C5'); }
  console.log('7: C3 lists sets 1-9 of its 12; C4 on the SDSC v1 model and C5 (FAT16) load LEAPV2');

  // 7b. the widest menu: nine long names are cut with "..", and and the countdown line; a name of 26 characters is not cut
  { const { out } = snaps([30], { card: { image: makeCard('C7') }, maxFrames: 31, maxT: 60e6 }); const t = screenText(out[30].mem);
    const rows = { 5: '  1  A very long name of a RO..', 7: '  3  Another name that runs p..', 8: '  4  Exactly twenty-six letters', 9: '  5  Twenty-seven letters her..', 16: '  Starts in 6. Any key stops' };
    for (const [r, w] of Object.entries(rows)) if (t[r] !== w) fail('7b C7: row ' + r + ' is "' + t[r] + '", wanted "' + w + '"'); }
  console.log('7b: nine long names are cut with "..", then the countdown');

  // 8. a read error while loading
  { const bootSec = () => { const b = readFileSync(C['C2']); const o = 2048 * 512; const rsv = b.readUInt16LE(o + 14), nf = b[o + 16], fsz = b.readUInt32LE(o + 36), spc = b[o + 13]; const first = Number(/<(\d+)-/.exec(readFileSync(CARD_DIR + 'C2.chain.txt', 'utf8'))[1]); return 2048 + rsv + nf * fsz + (first - 2) * spc; };
    const es = bootSec(); const { r, out } = snaps([60], { card: card2({ errSector: es }), keys: [[10, 14, ['5']], [70, 74, ['ENTER']]], maxFrames: 140, maxT: 90e6 });
    if (r.handover) fail('8: hand-over after a read error'); if (out[60] && rowText(out[60].mem, MSG) !== '  Card read error. Press a key') fail('8: the message line "' + (out[60] ? rowText(out[60].mem, MSG) : '') + '"');
    const last = screenText(r.mem); if (last[MSG] !== '' || !last[1].startsWith('  TS2068 ')) fail('8: the menu did not come back after a key'); console.log('8: a read error on the first BANKS sector (' + es + ') shows the message and the menu comes back'); }

  // 9. speed, and 10. planted faults
  { // the arithmetic of fpga/figures/f7-rom-sets.md (written from the listing's instruction timings; the first image's measurement was seen before it): about 28,700 T a 512-byte sector (spc 1: one FAT step each),
    // 344,064 T for the final clear of display RAM, about 120,000 T for the folder scans
    const SEC = 28700, CLEAR = 344064, SCAN = 120000, near = (m, w) => Math.abs(m - w) / w <= 0.10;
    // The countdown's frames are counted from the menu's last drawn line, T2 from its first: DRAW is what the menu draws in between since 2026-12-26 (the two lines at the foot, the bars, the 5-byte font that made room for
    // them), about 19 ms, measured (1,983,249 T before, 2,050,229 after).
    const DRAW = 125000, p3 = 160 * SEC + CLEAR + SCAN, p2 = 48 * SEC + CLEAR + SCAN + DRAW;
    if (!near(globalThis.T3, p3)) fail('9: LNXTEST key to hand-over ' + globalThis.T3 + ' T, arithmetic ' + p3);
    if (!near(globalThis.T2, p2)) fail('9: LEAPV2 load ' + globalThis.T2 + ' T, arithmetic ' + p2);
    console.log('9: key to hand-over: LNXTEST (81,920 bytes) ' + globalThis.T3 + ' T-states (arithmetic ' + p3 + '), LEAPV2 (24,576 bytes) after the countdown ' + globalThis.T2 + ' (arithmetic ' + p2 + '), each within 10%'); }
  { const r = go({ card: card2(), keys: [[10, 16, ['5']]], plantDropCF: 100, maxT: 60e6 }); let found = false;
    if (r.handover) { const d = same(r.bank2, 0, LN[0]); found = d >= 0 && d === r.droppedAt; if (!found) { const c = same(r.bank2, 0, LN[0]); fail('10a: the dropped write was not named: first difference ' + c + ', dropped ' + r.droppedAt); } } else fail('10a: no hand-over');
    console.log('10a planted (the 100th $CF write dropped): the bank-2 compare names address 0x' + (r.droppedAt ?? 0).toString(16) + (found ? ' (found)' : '')); }
  { const clean = go({ card: card2(), maxT: 60e6 }); const target = clean.card.reads[clean.card.reads.length - 5];
    const r = go({ card: card2({ serveNextOnce: target }), maxT: 60e6 }); const bad = r.handover ? same(r.bank2, 0, LV2[0]) >= 0 || same(r.bank2, 0x4000, LV2[1]) >= 0 : true; if (!bad) fail('10b: a wrong sector was served and the compare passed'); console.log('10b planted (a sector served as the next one): the bank-2 compare ' + (bad ? 'fails (found)' : 'DID NOT FAIL')); }
  { const { out } = snaps([30], { card: card2(), menuAsked: true, maxFrames: 31, maxT: 60e6 }); const m = Uint8Array.from(out[30].mem); m[0x5800 + 7 * 32 + 3] ^= 0x01; const d = diffScreen(m, c2screen(4)); if (!d.length) fail('10c: a changed attribute byte passed the menu check'); console.log('10c planted (one attribute byte changed): the menu check ' + (d.length ? 'fails (found)' : 'DID NOT FAIL')); }
  // 11. the mid review's checks (fpga/F7_MID_REVIEW.md): the BANKS.BIN limits, the 2 s start-up and mount limit of 4.1, an MBR whose code starts with EB (4.4)
  { const { banksBytes } = await import('../fpga/sim/boot/cards.mjs');
    const { r, out } = snaps([5, 30, 60], { card: { image: C['C6'] }, menuAsked: true, keys: [[10, 14, ['1']], [40, 44, ['3']], [70, 74, ['2']]], maxT: 400e6 });
    const rows = (w) => out[w] ? screenText(out[w].mem) : [];
    if (rows(5)[6] !== '  1  BIG' || rows(5)[8] !== '  2  MAX' || rows(5)[10] !== '  3  ODD' || rows(5)[MSG] !== '') fail('11 C6: the menu lists ' + JSON.stringify(rows(5).slice(6, 11)) + ', message "' + rows(5)[MSG] + '"');
    if (rows(30)[MSG] !== '  BANKS.BIN is too big') fail('11 C6: key 1 (229 banks) shows "' + rows(30)[MSG] + '"');
    if (rows(60)[MSG] !== '  BANKS.BIN is the wrong size') fail('11 C6: key 3 (8,193 bytes) shows "' + rows(60)[MSG] + '"');
    if (handedOver(r, '11 C6 MAX')) {
      if (r.map !== 0 || r.banks !== 228 || r.name !== 'MAX     ') fail('11 C6: MAX started with map ' + r.map + ' banks ' + r.banks + ' name "' + r.name + '"');
      checkSet(r, [null, null, banksBytes(228 * 8192)], '11 C6 MAX'); if (r.bank2.subarray(0, 0x6000).some((x) => x !== 0)) fail('11 C6: HOME or EXROM pages were written by a BANKS-only set');
    }
    console.log('11: 229 banks refused (BANKS.BIN IS TOO BIG), 8,193 bytes refused, 228 banks load up to the cartridge pages of bank 2 with HOME untouched'); }
  { // 4.1: start-up and mount stop after 120 frames from ACMD41: the card is slow in both (busy 58 frames, each read about 4 frames); just under, the menu comes
    const slow = (busy) => go({ card: card2({ tokenDelay: 1700, busyCount: busy }), menuAsked: true, maxFrames: 5, maxT: 60e6 });
    const over = slow(58), under = slow(48);      // 48: the TAPES look (RS) is one more read inside the 120 frames; at 50 the card is now cut off one read short
    if (!over.ok) fail('11 slow card: ' + over.fail.join('; ')); else if (screenText(over.mem)[MSG] !== '  The card cannot be read' || screenText(over.mem)[6] !== '') fail('11 slow card over 2 s: message "' + screenText(over.mem)[MSG] + '", row 6 "' + screenText(over.mem)[6] + '"');
    if (!under.ok) fail('11 slow card: ' + under.fail.join('; ')); else if (screenText(under.mem)[14] !== '  5  LNXTEST') fail('11 slow card under 2 s: row 14 "' + screenText(under.mem)[14] + '"');
    console.log('11: a card slower than 2 s to start and mount gives "The card cannot be read" (' + over.card.reads.length + ' reads); just under the limit the menu comes (' + under.card.reads.length + ' reads)'); }
  { // 4.4: sector 0 is a volume only if its BPB passes; an MBR whose code starts with EB 63 90 (GRUB's) is still read as an MBR. The patch is the bench card's, the image is not written
    const r = go({ card: card2({ patch: [[0, 0, [0xEB, 0x63, 0x90]]] }), menuAsked: true, maxFrames: 5, maxT: 60e6 });
    if (!r.ok || screenText(r.mem)[14] !== '  5  LNXTEST') fail('11 MBR starting EB: row 14 "' + screenText(r.mem)[14] + '" ' + r.fail.join('; ')); else console.log('11: an MBR whose code starts with EB is read as an MBR'); }
  // 12. F10 part 7 (F-101): SPEED.TXT of 1, 2, 4, 8, x and none in the set's folder (cards S1 S2 S4 S8 Sx S0, made by mkfs.fat and mcopy). The boot program writes OUT ($C5),$B0+s before the hand-over (nothing for x or no file);
  // the ceiling is clamped to the board's top (TOP 1: 4 and 8 give code 1, F-160); the T-states up to the hand-over are the same for every file that is there (the setting stays 1x until the hand-over: F-101)
  { const want = { '1': [0, 0], '2': [1, 1], '4': [2, 1], '8': [3, 1], 'x': [null, 0], '0': [null, 0] }, Ts = {};
    for (const c of Object.keys(want)) {
      const name = 'S' + c, r = go({ card: { image: makeCard(name) }, keys: [[10, 14, ['1']]], maxT: 60e6 });
      if (!handedOver(r, '12 ' + name)) continue;
      checkSet(r, [LV2[0], LV2[1], null], '12 ' + name); Ts[c] = r.handover.T;
      const cw = r.ports.filter((p) => p[0] === 0xC5 && p[1] >= 0xB0 && p[1] <= 0xB3).map((p) => p[1] - 0xB0), [code, ceil] = want[c];
      if (code === null ? cw.length !== 0 : (cw.length !== 1 || cw[0] !== code)) fail('12 ' + name + ': the ceiling writes are ' + JSON.stringify(cw) + ', wanted ' + (code === null ? 'none' : code));
      if ((r.ceil ?? 0) !== ceil) fail('12 ' + name + ': the ceiling is ' + (r.ceil ?? 0) + ' at TOP 1, wanted ' + ceil);
      const last = r.ports.findIndex((p) => p[0] === 0xC5 && p[1] === 0xA5), firstB = r.ports.findIndex((p) => p[0] === 0xC5 && p[1] >= 0xB0 && p[1] <= 0xB3);
      if (firstB >= 0 && firstB > last) fail('12 ' + name + ': the ceiling is written after the hand-over');
    }
    const present = ['1', '2', '4', '8', 'x'].map((c) => Ts[c]).filter((x) => x !== undefined), spread = Math.max(...present) - Math.min(...present);
    if (present.length === 5 && spread > 100) fail('12: the T-states to the hand-over differ by ' + spread + ' between SPEED.TXT of 1, 2, 4, 8, x (' + JSON.stringify(Ts) + ')');
    if (Ts['0'] !== undefined && Ts['1'] !== undefined && Math.abs(Ts['0'] - Ts['1']) / Ts['1'] > 0.01) fail('12: no SPEED.TXT: ' + Ts['0'] + ' T against ' + Ts['1'] + ' with it (over 1%)');
    // planted: 8 stored unclamped as code 3 (the board's $09 would read 3)
    { const r = go({ card: { image: makeCard('S8') }, keys: [[10, 14, ['1']]], plantSpd8: true, maxT: 60e6 }); const found = r.handover && r.ceil === 3;
      if (!found) fail('12 planted (8 stored unclamped): not seen, ceiling ' + r.ceil); else console.log('12 planted (8 stored unclamped as code 3): the ceiling reads ' + r.ceil + ' at TOP 1, wanted 1 (found)'); }
    console.log('12: SPEED.TXT 1 2 4 8 x none: writes $B0+code 0 1 2 3 none none, ceiling 0 1 1 1 0 0 at TOP 1; T to the hand-over ' + JSON.stringify(Ts) + ' (spread of the five with a file ' + spread + ', limit 100)'); }
  console.log('boot ' + Math.round((Date.now() - t0) / 1000) + ' s');
}

if (part === 'map' || part === 'map2' || part === 'map3') {
  // map = tests 1 and 2, map2 = test 3 at SDRAM edge 0 and its planted byte, map3 = test 3 at edge 2 and test 4 (split so that each unit stays under 30 s). (Verilator, fpga/sim/boot/map-build.mjs and map_bench.cpp, F7_BRIEF.md part 3): 1. BOOT_RUN with the bench-only boot image maptest.asm: the markers across the block RAMs and the mirror at $3000, the boot ports, a pattern through
  // $CD/$CF into bank 2, map 3, banks 1, the name, the hand-over; then the page-0 program from bank 2 tries every write it can: bank 2, the map, banks, name, the SPI pins and the first fetch must be as said. 2. Planted
  // faults (PLANT_NOGUARD, PLANT_ROMWR, PLANT_LATCH) must each fail test 1's checks. 3. BOOT_SKIP with Leap V2 preloaded in bank 2, map 3: 5 frames of boot trace-compared with the JS machine configured as the lab's leap-v2 ROM,
  // at SDRAM edges 0 and 2; a flipped ROM byte on the SDRAM path is found at its row. 4. map 2 only (EXROM from bank 2, HOME from block RAM): the paging scenario (3 frames) equals the stock JS trace, and fails with zeros in bank 2.
  const { toolsOk } = await import('../fpga/sim/t80/lib.mjs');
  if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
  if (spawnSync('sjasmplus', ['--version']).status !== 0) { console.log('NOT RUN: sjasmplus not found'); process.exit(77); }
  const { buildMapTest } = await import('../fpga/sim/boot/maptest.mjs'), { buildMapBench, PLANTS } = await import('../fpga/sim/boot/map-build.mjs');
  const { buildBoot } = await import('../fpga/build/boot.mjs'), { makeRoms } = await import('../fpga/build/roms.mjs');
  const { buildBoardMachine } = await import('../fpga/sim/board/machine_build.mjs');
  const { traceCached } = await import('../fpga/sim/trace/js-trace.mjs'), { compare, exitCodeOf } = await import('../fpga/sim/trace/compare.mjs'), F = await import('../fpga/sim/trace/format.mjs');
  const { writeFileSync: wf, mkdirSync: mk, rmSync } = await import('node:fs');
  makeRoms(); buildBoot();                                           // out/fpga/roms/*.hex and out/fpga/boot/boot0-2.hex for the benches that have the board's memory
  const mt = buildMapTest();
  const RUN = ROOT + 'out/fpga/rom/run/'; mk(RUN, { recursive: true });
  const tb = Date.now();
  const bench = part === 'map' ? await buildMapBench('') : null; const plants = {}; if (part === 'map') for (const pl of PLANTS) plants[pl] = await buildMapBench(pl);
  if (part === 'map') console.log('map benches ' + [bench, ...Object.values(plants)].map((b) => (b.built ? 'built' : 'up to date')).join(', ') + ' in ' + Math.round((Date.now() - tb) / 1000) + ' s (not counted below)');
  const t1 = Date.now();
  const runMap = (b, tag) => {
    const out = RUN + tag + '.b2', r = spawnSync(b.exe, [out], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 }), o = {};
    for (const l of r.stdout.split('\n')) { const m = /^(\w+)=(.*)$/.exec(l); if (m) o[m[1]] = m[2]; }
    return { status: r.status, o, b2: r.status === 0 ? readFileSync(out) : Buffer.alloc(0), text: r.stdout + r.stderr };
  };
  const hex = (a) => Array.from(a, (x) => x.toString(16).padStart(2, '0')).join('');
  const bin = mt.bin, want = {                                       // what test 1 expects
    markers: hex([bin[0xFFF], bin[0x1000], bin[0x17FF], bin[0x1800], bin[0x2000], bin[0x2FFF]]), boot_ports: 'ff00dd008020', run_ports: 'ff'.repeat(8),
    len: mt.pattern.reduce((a, p) => a + p.bytes.length, 0), sum: mt.pattern.reduce((a, p) => (a + p.bytes.reduce((x, y) => x + y, 0)) & 0xFFFF, 0), first: mt.pattern[0].bytes[0] };
  const expectB2 = Buffer.alloc(0x10100); for (const p of mt.pattern) expectB2.set(p.bytes, p.at);
  const check = (r) => {                                             // the failing checks of test 1, as messages
    const q = [], o = r.o;
    if (r.status !== 0) { q.push('the bench exited ' + r.status + ': ' + r.text.split('\n').slice(-5).join(' | ')); return q; }
    if (o.markers !== want.markers) q.push('the marker reads ($0FFF $1000 $17FF $1800 $2000 $3FFF) are ' + o.markers + ', wanted ' + want.markers);
    if (o.boot_ports !== want.boot_ports) q.push('the boot ports read in boot mode ($C1 $C3 $C5 $C7 $C9 $CB) are ' + o.boot_ports + ', wanted ' + want.boot_ports);
    if (+o.hand < 0) q.push('no hand-over'); else if (+o.first_fetch < 0) q.push('no fetch after the hand-over');
    else {
      if (+o.fetch_pc !== 0 || +o.fetch_f4 !== 0 || +o.fetch_ff !== 0 || +o.fetch_border !== 0) q.push('the first fetch: PC ' + o.fetch_pc + ', $F4 ' + o.fetch_f4 + ', $FF ' + o.fetch_ff + ', border ' + o.fetch_border + ' (all must be 0)');
      if (+o.fetch_di !== want.first) q.push('the first fetch after the hand-over read $' + (+o.fetch_di).toString(16) + ', not the first byte of bank 2 ($' + want.first.toString(16) + ')');
      if (+o.regs_bad !== 0) q.push('registers not 0 at the first fetch: ' + o.regs_bad_names);
    }
    if (+o.st !== 1 || +o.src !== 1 || +o.banks !== 1 || +o.home_sd !== 1 || +o.ex_sd !== 1 || o.name !== 'MAPTEST ' || +o.menu_asked !== 0)
      q.push('ROM line: st ' + o.st + ' src ' + o.src + ' banks ' + o.banks + ' map ' + o.home_sd + o.ex_sd + ' name "' + o.name + '" menu_asked ' + o.menu_asked + ' (wanted 1 1 1 11 "MAPTEST " 0)');
    if (+o.img_len !== want.len || +o.img_sum !== want.sum || +o.img_t !== 3 || +o.img_err !== 0) q.push('image counter: type ' + o.img_t + ' length ' + o.img_len + ' sum ' + o.img_sum + ' err ' + o.img_err + ' (wanted 3, ' + want.len + ', ' + want.sum + ', 0)');
    if (+o.halted !== 1) q.push('the page-0 program did not reach its HALT');
    if (o.run_ports !== want.run_ports) q.push('the ports $C1-$CF read in RUN are ' + o.run_ports + ', wanted all $ff');
    if (+o.sd_before !== 0 || +o.sd_after !== 0) q.push('the SPI pins moved (' + o.sd_before + ' before, ' + o.sd_after + ' after the hand-over)');
    for (let i = 0; i < expectB2.length; i++) if (r.b2[i] !== expectB2[i]) { q.push('bank 2 differs from the pattern at 0x' + i.toString(16) + ' (page ' + (i >> 13) + '): ' + r.b2[i] + ', wanted ' + expectB2[i]); break; }
    return q;
  };
  if (part === 'map') { const r = runMap(bench, 'base'), q = check(r);
    for (const m of q) fail('1: ' + m);
    if (!q.length) console.log('1: BOOT_RUN with maptest: markers ' + r.o.markers + ' (six blocks, the mirror at $3000; $C9 bit 7: the bench has the ROM in block RAM), boot ports ' + r.o.boot_ports + ', hand-over then first fetch from bank 2 (PC 0, $F4 $FF border 0, BC DE HL IX IY and alternates 0), ROM line st 1 src SD banks 1 name "' + r.o.name + '", image counter ' + r.o.img_len + ' bytes sum ' + r.o.img_sum +
      ', every write of the page-0 program refused (bank 2 equals the pattern, map and name unchanged, SPI pins still), ports $C1-$CF read $ff in RUN'); }
  // 2. planted faults
  if (part === 'map') for (const pl of PLANTS) { const r = runMap(plants[pl], pl.toLowerCase()), q = check(r), hit = q.length > 0;
    console.log('2: planted ' + pl + ': ' + (hit ? 'found (' + q[0].slice(0, 110) + (q.length > 1 ? ' + ' + (q.length - 1) + ' more' : '') + ')' : 'NOT FOUND'));
    if (!hit) fail('2: planted fault ' + pl + ' passed test 1');
    else if (pl === 'PLANT_ROMWR' && !q.some((m) => /bank 2 differs from the pattern at 0x[0-9a-f]{1,3} /.test(m) || /bank 2 differs from the pattern at 0x1[0-9a-f]{3} /.test(m))) fail('2: PLANT_ROMWR was not found at page 0'); }
  if (part === 'map2' || part === 'map3') {
  // 3 and 4: the trace compare with the machine bench, bank 2 preloaded
    const ex = readFileSync(ROOT + 'roms/ts2068-1.rom'), l0 = readFileSync(ROOT + 'roms/leap-0.rom'), l1 = readFileSync(ROOT + 'roms/leap-1.rom');
    const imgLeap = RUN + 'leap.b2', imgEx = RUN + 'ex.b2';
    { const a = Buffer.alloc(0x6000); l0.copy(a, 0); l1.copy(a, 0x4000); wf(imgLeap, a); const b = Buffer.alloc(0x6000); ex.copy(b, 0x4000); wf(imgEx, b); }
    const mach = await buildBoardMachine({ ram: 'sdram' });
    const go = (tag, scenario, frames, extra) => {
      const js = traceCached(scenario, frames, { stops: 'after' }), hdl = RUN + tag;
      const b = spawnSync(mach.exe, [js.prefix, hdl, '--replay', 'stop,int', '--hdl-ports', 'F4,FF,odd', ...extra], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
      if (b.status !== 0) { fail(tag + ': the bench exited ' + b.status + ': ' + b.stdout.slice(-300) + b.stderr.slice(-300)); return { js, hdl, result: null }; }
      let result = null; try { result = compare(js.prefix, hdl); } catch (e) { fail(tag + ': the compare could not run: ' + e.message); }
      return { js, hdl, result };
    };
    const expectMatch = (tag, r) => { if (!r.result) return false; if (exitCodeOf(r.result) !== 0) { fail(tag + ': the compare did not match:\n' + r.result.text.split('\n').slice(0, 30).join('\n')); return false; } console.log(tag + ': ' + (r.result.text.split('\n').find((l) => l.startsWith('MATCH')) ?? r.result.text.split('\n')[0]).slice(0, 180)); return true; };
    for (const e of (part === 'map2' ? [0] : [2])) expectMatch('3: Leap V2 from bank 2 (map 3), boot 5 frames equal the JS machine with the leap-v2 ROMs, SDRAM edge ' + e, go('m-leap-e' + e, 'boot-leap', 5, ['--mach-edge', e, '--map', 3, '--bank2', imgLeap]));
    if (part === 'map2') { const r = go('m-leap-plant', 'boot-leap', 5, ['--mach-edge', 0, '--map', 3, '--bank2', imgLeap, '--plant-mem', '0']);       // the first HOME read (address 0) comes from the SDRAM: bit 0 of its byte flipped
      const d = readFileSync(r.js.prefix + '.rows'); let at = -1; for (let k = 0; k < (d.length - F.HEADER_BYTES) / 8 && at < 0; k++) { const w = F.unpackRow(d, F.HEADER_BYTES + k * 8); if ((w.flags & F.RD) && (w.flags & F.MREQ) && w.addr === 0) at = k; }
      // din is compared on the row after the read row (compare.mjs, F-28), as fpga-board-mem's planted byte
      if (at < 0) fail('3: no read of address 0 in boot-leap');
      else if (!r.result || exitCodeOf(r.result) !== 1 || r.result.kind !== 'din' || r.result.row !== at + 1) fail('3: planted ROM byte on the SDRAM path: expected exit 1, kind din at row ' + (at + 1) + '; got ' + (r.result ? r.result.result + ' ' + r.result.kind + ' row ' + r.result.row : 'no result'));
      else console.log('3: planted ROM byte on the SDRAM path (HOME 0, bit 0): found at row ' + r.result.row + ', kind ' + r.result.kind + ' (the read of address 0 is row ' + at + ', its byte is taken on the next)'); }
    // 4: the stock boot never reads the EXROM in 5 frames (mid review: a bank 2 of zeros matched too), so the mixed map runs the paging scenario, which does; the same run with the EXROM pages of
    // bank 2 left zero must differ (kind din), so the match proves the EXROM bytes came from bank 2
    if (part === 'map3') {
      expectMatch('4: map 2 only (EXROM from bank 2 = ts2068-1.rom, HOME from block RAM), paging 3 frames equal the stock JS trace', go('m-mixed', 'paging', 3, ['--mach-edge', 0, '--map', 2, '--bank2', imgEx]));
      const z = RUN + 'zero.b2'; wf(z, Buffer.alloc(0x6000)); const r = go('m-mixed-zero', 'paging', 3, ['--mach-edge', 0, '--map', 2, '--bank2', z]);
      if (!r.result || exitCodeOf(r.result) !== 1 || r.result.kind !== 'din') fail('4: with the EXROM pages of bank 2 zero the paging trace still matched (or failed otherwise): ' + (r.result ? r.result.result + ' ' + r.result.kind + ' row ' + r.result.row : 'no result'));
      else console.log('4: with the EXROM pages of bank 2 zero the compare fails at row ' + r.result.row + ', kind din (the EXROM bytes come from bank 2)');
    }
  }
  console.log(part + ' ' + Math.round((Date.now() - t1) / 1000) + ' s');
}


if (part === 'load') {
  // load (Verilator, fpga/sim/boot/load_top.v): tests 1-6 of the brief's part 4, with ts_keys at DIV 16 (GAP and the inter-frame gap scaled) and test 6 at the board's DIV 245. Bank 2 is an array in the bench (the SDRAM path of its writes
  // is the unit fpga-board-sdram's); the reference is the files. Test 7 (mid review): the --ram bram build (LOADER 0) refuses every serial frame and ignores 8B.
  if (!have('verilator')) { console.log('NOT RUN: Verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
  const { writeTable } = await import('../fpga/gen-keys.mjs'); writeTable();
  const { buildLoadBench, SCALED, BOARD } = await import('../fpga/sim/boot/load-build.mjs');
  const L = await import('../tools/fpga-load.mjs');
  const tb = Date.now();
  const bs = await buildLoadBench(), bp = await buildLoadBench({ plant: 'PLANT_NOHOLD' }), bb = await buildLoadBench({ name: 'load-board', div: BOARD.div, gap: BOARD.gap }), bl0 = await buildLoadBench({ name: 'load-l0', loader: 0 });
  console.log('load benches ' + [bs, bp, bb, bl0].map((x) => (x.built ? 'built' : 'up to date')).join(', ') + ' in ' + Math.round((Date.now() - tb) / 1000) + ' s (not counted below)');
  const RUN = ROOT + 'out/fpga/board/run/'; mkdirSync(RUN, { recursive: true });
  const rd = (f) => readFileSync(ROOT + 'roms/' + f), hex = (a) => Buffer.from(a).toString('hex').replace(/(..)/g, '$1 ').trim();
  const sum16 = (b) => { let x = 0; for (const v of b) x = (x + v) & 0xFFFF; return x; };
  const LV2 = [rd('leap-0.rom'), rd('leap-1.rom')], LN = [rd('leapnext-0.rom'), rd('leapnext-1.rom'), rd('leapnext-banks.bin')], CMD = rd('commands.bin');
  let nrun = 0;
  const bench = (b, lines) => { const n = ++nrun, f = RUN + 'load-' + n + '.script'; writeFileSync(f, lines.join('\n') + '\n'); const r = spawnSync(b.exe, [f], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 }); const qs = [], rs = [];
    for (const l of r.stdout.split('\n')) { if (l.startsWith('st=')) { const o = {}; for (const w of l.split(' ')) { const [k, v] = w.split('='); o[k] = k === 'name' ? v : Number(v); } qs.push(o); } else if (l.startsWith('R ')) rs.push(Buffer.from(l.slice(2), 'hex')); }
    return { status: r.status, qs, rs, out: r.stdout }; };
  // a frame (bytes) on a pin, then the tool's gap: the frame's delivery time plus 4 ms (scaled with DIV), 'I' clocks after the 2 bit times of idle that B adds
  const mk = (div) => { const gapClk = Math.round(0.004 * 28224000 * div / 245); return (pin, f, per = div) => ['B ' + pin + ' ' + per + ' ' + hex(f), 'I ' + gapClk]; };
  const send = mk(SCALED.div);
  const image = (t, data, pin = 0, skip = -1) => L.imageFrames(t, data, 255, true).flatMap((f, i) => (i === skip ? [] : send(pin, f)));
  const start = (o, pin = 0) => send(pin, L.startFrame(o));
  const eq = (name, got, want) => { if (!got || Buffer.compare(Buffer.from(got), Buffer.from(want)) !== 0) { let i = 0; while (got && i < want.length && got[i] === want[i]) i++; fail(name + ': bank 2 differs from the file, first at byte ' + i + ' (0x' + i.toString(16) + ')'); return false; } return true; };
  let ok;
  // the tool's speed frame (--speed): 8C with s = 0-3; 4 by default with --leapnext-build, nothing otherwise
  { const got = JSON.stringify([[1, 2, 4, 8].map((s) => L.frame8C(s)), L.speedOf(null, true), L.speedOf(null, false), L.speedOf('2', true)]), want = JSON.stringify([[0, 1, 2, 3].map((s) => [0x57, 0xAB, 0x8C, s]), 4, null, 2]);
    if (got !== want) fail('tool speed frame: ' + got + ', wanted ' + want); else console.log('tool: --speed sends 8C 0-3 for 1, 2, 4, 8; default 4 with --leapnext-build, nothing otherwise'); }
  // 1. Leap V2 on pin 70
  { const lines = [...image(1, LV2[0]), 'Q', ...image(2, LV2[1]), 'Q', ...start({ home: true, exrom: true, banks: 0, name: 'LEAPV2' }), 'I 40000', 'Q', 'R 0 16384', 'R 16384 8192'];
    const r = bench(bs, lines); ok = r.status === 0 && r.qs.length === 3;
    if (!ok) fail('1: bench exit ' + r.status + ', ' + r.qs.length + ' readings'); else {
      const [a, b2, c] = r.qs;
      if (a.imgt !== 1 || a.len !== 16384 || a.sum !== sum16(LV2[0]) || a.st !== 2) { ok = false; fail('1: HOME: type ' + a.imgt + ' LEN ' + a.len + ' SUM ' + a.sum + ' state ' + a.st + ', want 1, 16384, ' + sum16(LV2[0]) + ', HOLD'); }
      if (b2.imgt !== 2 || b2.len !== 8192 || b2.sum !== sum16(LV2[1])) { ok = false; fail('1: EXROM: type ' + b2.imgt + ' LEN ' + b2.len + ' SUM ' + b2.sum + ', want 2, 8192, ' + sum16(LV2[1])); }
      if (c.st !== 1 || c.src !== 2 || c.name !== 'LEAPV2__' || c.banks !== 0 || c.hs !== 1 || c.es !== 1 || c.open !== 0 || c.menu !== 0 || c.pulses !== 1 || Math.abs(c.pmax - 28224) > 2) { ok = false; fail('1: start: ' + JSON.stringify(c)); }
      if (!eq('1: HOME', r.rs[0], LV2[0]) || !eq('1: EXROM', r.rs[1], LV2[1])) ok = false;
      if (c.wgap < 8 || c.writes !== 24576) { ok = false; fail('1: bank-2 writes ' + c.writes + ' (want 24576), the closest two ' + c.wgap + ' clocks apart (want 8 or more)'); }
      if (ok) console.log('1: Leap V2 on pin 70: bank 2 pages 0-2 equal the files (24,576 writes, never closer than ' + c.wgap + ' clocks); IMG H LEN 16384 SUM ' + a.sum.toString(16).toUpperCase() + ', IMG E LEN 8192 SUM ' + b2.sum.toString(16).toUpperCase() + '; start frame: RUN, src SERIAL, name LEAPV2, banks 0, one reset of ' + c.pmax + ' clocks');
    } }
  // 2. LeapNext's three files, then commands.bin alone
  { const lines = [...image(1, LN[0]), ...image(2, LN[1]), ...image(3, LN[2]), 'Q', ...start({ home: true, exrom: true, banks: 7, name: 'LEAPNEXT' }), 'I 40000', 'Q', 'R 0 16384', 'R 16384 8192', 'R 65536 ' + LN[2].length,
      ...image(3, CMD), 'Q', ...start({ home: false, exrom: false, banks: 5, name: 'CLASSICX' }), 'I 40000', 'Q', 'R 65536 ' + CMD.length];
    const r = bench(bs, lines); ok = r.status === 0 && r.qs.length === 4 && r.rs.length === 4;
    if (!ok) fail('2: bench exit ' + r.status + ', ' + r.qs.length + ' readings'); else {
      const [a, c, d, e] = r.qs;
      if (a.imgt !== 3 || a.len !== LN[2].length || a.sum !== sum16(LN[2])) { ok = false; fail('2: BANKS: type ' + a.imgt + ' LEN ' + a.len + ' SUM ' + a.sum + ', want 3, ' + LN[2].length + ', ' + sum16(LN[2])); }
      if (c.banks !== 7 || c.name !== 'LEAPNEXT' || c.st !== 1 || c.hs !== 1 || c.es !== 1) { ok = false; fail('2: start LeapNext: ' + JSON.stringify(c)); }
      if (d.len !== CMD.length || d.sum !== sum16(CMD)) { ok = false; fail('2: commands.bin: LEN ' + d.len + ' SUM ' + d.sum); }
      if (e.banks !== 5 || e.hs !== 0 || e.es !== 0 || e.name !== 'CLASSICX' || e.st !== 1 || e.src !== 2) { ok = false; fail('2: start commands.bin: ' + JSON.stringify(e)); }
      if (!eq('2: HOME', r.rs[0], LN[0]) || !eq('2: EXROM', r.rs[1], LN[1]) || !eq('2: BANKS', r.rs[2], LN[2]) || !eq('2: commands.bin', r.rs[3], CMD)) ok = false;
      if (ok) console.log('2: LeapNext\'s three files equal in bank 2 at 0x0000, 0x4000, 0x10000 (LEN ' + a.len + ' of BANKS), start with banks 7; commands.bin as BANKS alone (' + CMD.length + ' bytes, pages 8-12): equal, start map 0, banks 5');
    } }
  // 3. faults: a bad sum, a byte past the end, frames outside HOLD, b = 229, m = 4; and 5. the planted fault in the same lines
  const fl3 = () => {
    const f1 = L.imageFrames(1, LV2[0]); const bad = [...f1[1]]; bad[bad.length - 1] ^= 1;
    const big = Buffer.concat([LV2[0], Buffer.from([0x55])]);                             // 16,385 bytes to HOME
    const f88 = L.frame88([1, 2, 3]);
    return ['Q', ...send(0, f1[0]), ...send(0, bad), 'Q', ...send(0, f1[1]), 'Q',
      ...image(1, big), 'Q',
      ...send(0, L.frame89(1, 229, 'XX', true)), 'Q', ...send(0, L.frame89(16, 5, 'XX')), 'Q', ...send(0, [0x57, 0xAB, 0x89, 9, 1, 2, 3, 4, 5, 6, 7, 8, 9, 45]), 'Q',
      ...start({ home: true, exrom: false, banks: 0, name: 'GOOD' }), 'I 40000', 'Q', ...send(0, f88), 'Q', ...send(0, L.frame89(0, 0, 'LATE')), 'Q', 'R 0 4',
      // F8 M1: an 89 whose name has $61 (a: printable, outside $20-$5F) is stored as sent (fpga-load.mjs refuses such a name, so the frame is built here)
      ...send(0, L.frame87(1)), ...send(0, (() => { const d = [1, 0, 0x41, 0x61, 0x20, 0x20, 0x20, 0x20, 0x20, 0x20]; return [0x57, 0xAB, 0x89, d.length, ...d, L.sumOf(d)]; })()), 'I 40000', 'Q'];
  };
  { const r = bench(bs, fl3()); ok = r.status === 0 && r.qs.length === 11;
    if (!ok) fail('3: bench exit ' + r.status + ', ' + r.qs.length + ' readings'); else {
      const q = r.qs; const c = (cond, m) => { if (!cond) { ok = false; fail('3: ' + m); } };
      c(q[0].ierr === 0, 'initial IERR'); c(q[1].ierr === 1 && q[1].len === 0 && q[1].terr === 0 && q[1].st === 2, 'a bad sum: IERR ' + q[1].ierr + ' LEN ' + q[1].len + ' TERR ' + q[1].terr);
      c(q[2].ierr === 1 && q[2].len === 255 && q[2].sum === sum16(LV2[0].subarray(0, 255)), 'the resend: LEN ' + q[2].len + ' SUM ' + q[2].sum + ' IERR ' + q[2].ierr);
      c(q[3].len === 16384 && q[3].ierr === 1 && q[3].sum === sum16(LV2[0]), '16,385 bytes to HOME: LEN ' + q[3].len + ' IERR ' + q[3].ierr + ' (want 16384 and 1; an 87 clears the counter, IERR too)');
      c(q[4].ierr === 2 && q[4].st === 2 && q[4].banks === 0, 'an 89 with b = 229: IERR ' + q[4].ierr + ' state ' + q[4].st + ' banks ' + q[4].banks);
      c(q[5].ierr === 3 && q[5].st === 2, 'an 89 with m = 16 (the first reserved bit; 8 is "stock EXROM" since RS): IERR ' + q[5].ierr + ' state ' + q[5].st);
      c(q[6].ierr === 4 && q[6].st === 2, 'an 89 with n = 9: IERR ' + q[6].ierr + ' state ' + q[6].st);
      c(q[7].st === 1 && q[7].name === 'GOOD____' && q[7].ierr === 4, 'a good start after the refusals: ' + JSON.stringify(q[7]));
      c(q[8].ierr === 5 && q[9].ierr === 6 && q[9].st === 1 && q[9].name === 'GOOD____' && q[9].len === q[7].len && q[9].writes === q[7].writes, 'frames 88 and 89 outside HOLD: IERR ' + q[8].ierr + ' and ' + q[9].ierr + ' (want 5, 6), state ' + q[9].st + ' name ' + q[9].name + ', writes ' + q[7].writes + ' -> ' + q[9].writes);
      c(q[10].st === 1 && q[10].name === 'Aa______' && q[10].ierr === 0, 'an 89 with a $61 name byte (F8 M1): ' + JSON.stringify(q[10]));
      if (ok) console.log('3: a bad sum counts IERR and not TAPE ERR (LEN unchanged, the resend makes it right); 16,385 bytes to HOME: LEN 16384, IERR + 1; an 89 with b 229, with m 8 and with n 9, then frames 88 and 89 outside HOLD: each refused, IERR + 1, state unchanged');
    } }
  // 4. 8B from RUN and from HOLD; the same on pin 71; P71 and E71
  { const lines = [...send(0, L.frame87(1)), 'Q', ...send(0, L.frame8B()), 'I 40000', 'Q',                                        // from HOLD
      ...send(0, L.frame87(1)), ...start({ home: true, exrom: false, banks: 3, name: 'AB' }), 'I 40000', 'Q', ...send(0, L.frame8B()), 'I 40000', 'Q',      // from RUN
      ...send(1, L.frame87(2)), 'Q', ...send(1, L.frame8B()), 'I 40000', 'Q',                                                    // pin 71 from HOLD
      ...send(1, L.frame87(1)), ...start({ home: true, exrom: true, banks: 1, name: 'CD' }, 1), 'I 40000', 'Q', ...send(1, L.frame8B()), 'I 40000', 'Q',     // pin 71 from RUN
      'MENU', 'I 40000', 'Q',
      'B 1 ' + SCALED.div + ' 57 ab 01 00 00 04 00 00 00 00 00', 'I 3000', 'B 1 ' + SCALED.div + ' 57 ab 7e', 'I 3000', 'B 0 ' + SCALED.div + ' 57 ab 01 00 00 05 00 00 00 00 00', 'I 3000', 'B 0 ' + SCALED.div + ' 57 ab 7e', 'I 3000', 'Q'];
    const r = bench(bs, lines); ok = r.status === 0 && r.qs.length === 10;
    if (!ok) fail('4: bench exit ' + r.status + ', ' + r.qs.length + ' readings'); else {
      const q = r.qs; const c = (cond, m) => { if (!cond) { ok = false; fail('4: ' + m); } };
      const menu = (x, label) => c(x.st === 0 && x.menu === 1 && x.hs === 0 && x.es === 0 && x.banks === 0 && x.name === '________' && x.open === 1 && x.pulses === 1 && Math.abs(x.pmax - 28224) <= 2, label + ': ' + JSON.stringify(x));
      c(q[0].st === 2 && q[0].imgt === 1, 'HOLD entered'); menu(q[1], '8B from HOLD'); c(q[2].st === 1, 'RUN reached'); menu(q[3], '8B from RUN'); c(q[4].st === 2, 'pin 71 HOLD'); menu(q[5], '8B on pin 71 from HOLD'); c(q[6].st === 1, 'pin 71 start'); menu(q[7], '8B on pin 71 from RUN'); menu(q[8], 'the S1 menu event');
      const l = q[9]; c(l.p71 === 1 && l.hid === 2 && l.e71 === 1 && l.err === 2, 'P71 ' + l.p71 + ' HID ' + l.hid + ' E71 ' + l.e71 + ' ERR ' + l.err + ' (want 1, 2, 1, 2: pin 71 counts in both, pin 70 in the shared ones only)');
      if (ok) console.log('4: 8B from RUN and from HOLD (either pin) and the S1 menu event: BOOT, map and banks cleared, name blank, menu_asked 1, latch open, one 1 ms reset; pin 71\'s keyboard frames and dropped frames count in P71 and E71 (and in the shared HID and ERR)');
    } }
  // 5. planted: one 88 frame of BANKS dropped (no resend); PLANT_NOHOLD
  { const lines = [...image(3, LN[2], 0, 9), 'Q', 'R 65536 ' + LN[2].length];                       // frame 9 of the list is the 9th 88 frame (index 0 is the 87)
    const r = bench(bs, lines); const got = r.rs[0]; let i = 0; while (got && i < LN[2].length && got[i] === LN[2][i]) i++;
    const want = 8 * 255; const named = got && i === want; console.log('5: planted: one 88 frame of BANKS dropped: LEN ' + (r.qs[0]?.len) + ', the bank-2 compare names byte ' + i + ' (0x' + i.toString(16) + ') ' + (named ? '(the first byte of the dropped frame: found)' : '(NOT as expected, want ' + want + ')')); if (!named || r.qs[0].len === LN[2].length) fail('5: the dropped frame was not found by the compare'); }
  { const r = bench(bp, fl3()); const q = r.qs; const hit = r.status !== 0 || q.length !== 10 || q[4].ierr !== 2 || q[5].ierr !== 3 || q[9].ierr !== 6 || q[9].st !== 1 || q[9].writes !== q[7].writes;
    console.log('5: planted: PLANT_NOHOLD (88 and 89 taken outside HOLD): test 3\'s refusal check ' + (hit ? 'fails (found)' : 'still passes (NOT FOUND)')); if (!hit) fail('5: PLANT_NOHOLD was not found by test 3'); }
  // 6. at the board's DIV 245
  { const sb = mk(BOARD.div); const d1 = Array.from({ length: 255 }, (_, i) => (i * 7 + 3) & 255), d2 = Array.from({ length: 255 }, (_, i) => (i * 13 + 5) & 255), bad = L.frame88(d2); bad[bad.length - 1] ^= 1;
    const lines = [...sb(0, L.frame87(1)), ...sb(0, L.frame88(d1)), ...sb(0, L.frame88(d2)), 'Q', ...sb(0, bad), 'Q', ...sb(0, L.frame87(5)), 'Q', ...sb(1, L.frame87(5)), 'Q', 'R 0 510'];
    const r = bench(bb, lines); ok = r.status === 0 && r.qs.length === 4;
    if (!ok) fail('6: bench exit ' + r.status + ', ' + r.qs.length + ' readings'); else {
      const q = r.qs; const c = (cond, m) => { if (!cond) { ok = false; fail('6: ' + m); } };
      c(q[0].len === 510 && q[0].sum === sum16(Buffer.from([...d1, ...d2])) && q[0].ierr === 0, 'two 88 frames: LEN ' + q[0].len + ' SUM ' + q[0].sum);
      c(q[1].ierr === 1 && q[1].len === 765 - 255 + 0 + (q[1].len - 510) && q[1].terr === 0, 'bad sum: IERR ' + q[1].ierr + ' TERR ' + q[1].terr); c(q[1].len === 510, 'bad sum: LEN ' + q[1].len);
      c(q[2].err === q[1].err + 1 && q[2].e71 === 0, '87 with t 5 on pin 70: ERR ' + q[1].err + ' -> ' + q[2].err + ' E71 ' + q[2].e71); c(q[3].err === q[2].err + 1 && q[3].e71 === 1, '87 with t 5 on pin 71: ERR ' + q[3].err + ' E71 ' + q[3].e71);
      c(r.rs[0] && Buffer.compare(r.rs[0], Buffer.from([...d1, ...d2])) === 0, 'bank 2 bytes');
      if (ok) console.log('6: at DIV 245: one 87 and two 88 frames of 255 bytes with the tool\'s gap: LEN 510 and SUM right; a bad-sum 88 counts IERR and not TAPE ERR; an 87 with t = 5 counts ERR (and E71 on pin 71)');
    } }
  // 7. the --ram bram build: LOADER 0
  { const lines = ['Q', ...send(0, L.frame87(1)), 'Q', ...send(0, L.frame88([1, 2, 3])), 'Q', ...send(0, L.frame89(0, 0, 'X')), 'Q', ...send(0, L.frame8B()), 'I 40000', 'Q', 'MENU', 'I 40000', 'Q', 'R 0 4'];
    const r = bench(bl0, lines); ok = r.status === 0 && r.qs.length === 6;
    if (!ok) fail('7: bench exit ' + r.status); else { const q = r.qs, c = (cond, m) => { if (!cond) { ok = false; fail('7: ' + m); } };
      c(q[1].st === 0 && q[1].ierr === 1 && q[2].ierr === 2 && q[3].ierr === 3 && q[3].st === 0 && q.every((x) => x.writes === 0), 'LOADER 0: each of 87, 88, 89 refused and counted, state BOOT, no write: ' + q.map((x) => x.st + '/' + x.ierr + '/' + x.writes).join(' '));
      c(q[4].menu === 0 && q[4].pulses === 0 && q[5].menu === 0 && q[5].pulses === 0 && q[5].ierr === 3, '8B and the S1 menu ignored: menu_asked ' + q[4].menu + ' pulses ' + q[4].pulses + '/' + q[5].pulses);
      if (ok) console.log('7: LOADER 0 (the --ram bram build): 87, 88 and 89 refused and counted in IERR (3), no HOLD, no write; 8B and the S1 menu event do nothing'); } }
  console.log('load ' + Math.round((Date.now() - t0) / 1000) + ' s');
}

if (part === 'leap') {
  // leap (step end, F7 part 5): BOOT_RUN with the real boot.bin and the C++ SD card model on a card with only LEAPV2 and DEFAULT.TXT `leapv2` (card CL); the bench holds key 1 from reset to the hand-over. After the hand-over: bank 2 equals the
  // files (HOME at 0, EXROM at 0x4000), the machine's state at the first fetch follows 2.1 (BC, DE, HL, IX, IY and the alternates 0, $F4, $FF, border, PC 0), and 300 frames of the trace equal the JS machine with the lab's leap-v2 ROMs.
  // Prints the T-states from reset to the hand-over: the HDL figure of the speed test, with contention, beside part 2's.
  const { toolsOk } = await import('../fpga/sim/t80/lib.mjs');
  if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
  const { missingTools, makeCard, CARD_DIR } = await import('../fpga/sim/boot/cards.mjs');
  const miss = missingTools(); if (miss.length) { console.log('NOT RUN: ' + miss.join(', ') + ' not found'); process.exit(77); }
  const { buildBoot } = await import('../fpga/build/boot.mjs'), { makeRoms } = await import('../fpga/build/roms.mjs');
  const { buildBoardMachine } = await import('../fpga/sim/board/machine_build.mjs');
  const { traceCached } = await import('../fpga/sim/trace/js-trace.mjs'), { compare, exitCodeOf } = await import('../fpga/sim/trace/compare.mjs');
  makeRoms(); buildBoot(); makeCard('CL');
  const RUN = ROOT + 'out/fpga/board/run/'; mkdirSync(RUN, { recursive: true });
  const tb = Date.now(); const mach = await buildBoardMachine({ ram: 'sdram', bootRun: true });
  console.log('boot-run bench ' + (mach.built ? 'built' : 'up to date') + ' in ' + Math.round((Date.now() - tb) / 1000) + ' s (not counted below)');
  const js = traceCached('boot-leap', 300, { stops: 'after' }), hdl = RUN + 'leap300', b2f = RUN + 'leap300.b2';
  const b = spawnSync(mach.exe, [js.prefix, hdl, '--replay', 'stop,int', '--hdl-ports', 'F4,FF,odd', '--mach-edge', '0', '--boot-card', CARD_DIR + 'CL.img', '--boot-key', '15', '--b2-out', b2f], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
  if (b.status !== 0) { fail('the bench exited ' + b.status + ': ' + b.stdout.slice(-300) + b.stderr.slice(-300)); }
  else {
    const l = b.stdout.split('\n').find((x) => x.startsWith('BOOTRUN ')) ?? '', o = Object.fromEntries(l.slice(8).split(' ').map((w) => w.split('=')));
    const bad = []; if (!l) bad.push('no BOOTRUN line'); else {
      for (const k of ['fetch_pc', 'f4', 'ff', 'border', 'regs_bad']) if (o[k] !== '0') bad.push(k + ' ' + o[k] + (k === 'regs_bad' ? ' (' + o.names + ')' : ' (want 0)'));
      if (o.state !== '1' || o.home_sd !== '1' || o.ex_sd !== '1' || o.banks !== '0' || o.src !== '1') bad.push('map: state ' + o.state + ' home_sd ' + o.home_sd + ' ex_sd ' + o.ex_sd + ' banks ' + o.banks + ' src ' + o.src + ' (want RUN, 1, 1, 0, SD)');
    }
    let eqB = false; try { const g = readFileSync(b2f), h = readFileSync(ROOT + 'roms/leap-0.rom'), e = readFileSync(ROOT + 'roms/leap-1.rom'); eqB = Buffer.compare(g.subarray(0, 0x4000), h) === 0 && Buffer.compare(g.subarray(0x4000, 0x6000), e) === 0; } catch {}
    if (!eqB) bad.push('bank 2 pages 0-2 differ from leap-0.rom and leap-1.rom');
    if (bad.length) fail('leap boot run: ' + bad.join('; ')); else console.log('leap boot run (card CL, key 1 held from reset): hand-over after ' + Number(o.hand_T).toLocaleString('en') + ' T-states from reset (first fetch ' + Number(o.first_T).toLocaleString('en') + ' T; ' + o.blocks + ' SD blocks read); bank 2 equals leap-0.rom and leap-1.rom; at the first fetch PC 0, $F4 0, $FF 0, border 0, BC DE HL IX IY and the alternates 0; RUN, home_sd 1, ex_sd 1, banks 0, src SD');
    let r = null; try { r = compare(js.prefix, hdl); } catch (e) { fail('the compare could not run: ' + e.message); }
    if (r) { if (exitCodeOf(r) !== 0) fail('300 frames from the hand-over do not match the JS leap-v2 machine:\n' + r.text.split('\n').slice(0, 30).join('\n')); else console.log('300 frames from the hand-over equal the JS machine with the leap-v2 ROMs: ' + (r.text.split('\n').find((x) => x.startsWith('MATCH')) ?? r.text.split('\n')[0]).slice(0, 190)); }
  }
  console.log('leap ' + Math.round((Date.now() - t0) / 1000) + ' s');
}

if (part === 'rel') {
  // rel (SCLD 2 rest plan R0): the SD loader in the release build's form (ts_romctl with LOADER_SERIAL = 0, so no image over the serial pin): the real boot.bin on a card with CLASSICX (card C2), key 2 held from reset
  // (menu row 2 = CLASSICX, needs COMMANDS). After the hand-over: RUN from the SD card, 5 banks, bank 2 pages 8 up equal to roms/commands.bin, HOME and EXROM from block RAM; then 5 frames of the trace equal the JS stock machine.
  const { toolsOk } = await import('../fpga/sim/t80/lib.mjs');
  if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
  const { missingTools, makeCard, CARD_DIR } = await import('../fpga/sim/boot/cards.mjs');
  const miss = missingTools(); if (miss.length) { console.log('NOT RUN: ' + miss.join(', ') + ' not found'); process.exit(77); }
  const { buildBoot } = await import('../fpga/build/boot.mjs'), { makeRoms } = await import('../fpga/build/roms.mjs');
  const { buildBoardMachine } = await import('../fpga/sim/board/machine_build.mjs');
  const { traceCached } = await import('../fpga/sim/trace/js-trace.mjs'), { compare, exitCodeOf } = await import('../fpga/sim/trace/compare.mjs');
  makeRoms(); buildBoot(); makeCard('C2');
  const RUN = ROOT + 'out/fpga/board/run/'; mkdirSync(RUN, { recursive: true });
  const mach = await buildBoardMachine({ ram: 'sdram', bootRun: true, loaderSerial: false });
  const js = traceCached('boot', 5, { stops: 'after' }), hdl = RUN + 'rel5', b2f = RUN + 'rel5.b2';
  const b = spawnSync(mach.exe, [js.prefix, hdl, '--replay', 'stop,int', '--hdl-ports', 'F4,FF,odd', '--mach-edge', '0', '--boot-card', CARD_DIR + 'C2.img', '--boot-key', '16', '--b2-out', b2f], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
  if (b.status !== 0) fail('the bench exited ' + b.status + ': ' + b.stdout.slice(-300) + b.stderr.slice(-300));
  else {
    const l = b.stdout.split('\n').find((x) => x.startsWith('BOOTRUN ')) ?? '', o = Object.fromEntries(l.slice(8).split(' ').map((w) => w.split('=')));
    const bad = []; if (!l) bad.push('no BOOTRUN line'); else {
      for (const k of ['fetch_pc', 'f4', 'ff', 'border', 'regs_bad']) if (o[k] !== '0') bad.push(k + ' ' + o[k]);
      if (o.state !== '1' || o.home_sd !== '0' || o.ex_sd !== '0' || o.banks !== '5' || o.src !== '1') bad.push('map: state ' + o.state + ' home_sd ' + o.home_sd + ' ex_sd ' + o.ex_sd + ' banks ' + o.banks + ' src ' + o.src + ' (want RUN, 0, 0, 5, SD)');
    }
    const g = readFileSync(b2f), cmd = readFileSync(ROOT + 'roms/commands.bin');
    if (Buffer.compare(g.subarray(0x10000, 0x10000 + cmd.length), cmd) !== 0) bad.push('bank 2 at $10000 differs from roms/commands.bin');
    if (bad.length) fail('release card boot: ' + bad.join('; ')); else console.log('release card boot (LOADER_SERIAL 0, card C2, key 2): hand-over, ' + o.blocks + ' SD blocks read, bank 2 holds commands.bin, RUN, 5 banks, src SD');
    let r = null; try { r = compare(js.prefix, hdl); } catch (e) { fail('the compare could not run: ' + e.message); }
    if (r) { if (exitCodeOf(r) !== 0) fail('5 frames from the hand-over do not match the JS machine:\n' + r.text.split('\n').slice(0, 30).join('\n')); else console.log('5 frames from the hand-over equal the JS stock machine'); }
  }
  console.log('rel ' + Math.round((Date.now() - t0) / 1000) + ' s');
}

if (part === 'card') {
  // card (Node, F7 part 6): tools/fpga-card.mjs on roms/ gives exactly the files and sizes of the brief; a FAT32 image made from its folder with mcopy -s is booted by the JS boot bench: the menu lists CLASSICX (refused: THIS MACHINE LACKS COMMANDS), LEAPNEXT
  // (refused the same way; with the board's parts byte it starts) and LEAPV2; LEAPV2 loads and bank 2 equals the files. Planted: a HOME.ROM of 16,383 bytes must make the tool exit 1.
  const { missingTools, makeCardFromDir } = await import('../fpga/sim/boot/cards.mjs');
  const miss = missingTools(); if (miss.length) { console.log('NOT RUN: ' + miss.join(', ') + ' not found'); process.exit(77); }
  const { buildBoot } = await import('../fpga/build/boot.mjs'); try { buildBoot(); } catch (e) { fail('the boot image does not build: ' + e.message); }
  const { runBoot, FRAME } = await import('../fpga/sim/boot/boot-bench.mjs'), { screenText, rowText } = await import('../fpga/sim/boot/menu-text.mjs');
  const { rmSync, readdirSync, statSync } = await import('node:fs');
  const tmp = ROOT + 'out/fpga/card-tool/'; rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
  const tool = (args) => spawnSync(process.execPath, [ROOT + 'tools/fpga-card.mjs', ...args], { cwd: ROOT, encoding: 'utf8' });
  const rd = (f) => readFileSync(ROOT + 'roms/' + f);
  // 1. the tool's files and sizes
  const dir = tmp + 'out'; const r1 = tool([dir, '--leapnext', ROOT + 'roms']);
  if (r1.status !== 0) fail('1: the tool exited ' + r1.status + ': ' + r1.stdout);
  else {
    const store = (await import('../fpga/build/store.mjs')).buildStore().bin;
    const { readBas, basicTape } = await import('../demos/basic-tape.mjs');
    const want = { 'CARTS/TEST.DCK': readFileSync(ROOT + 'demos/cart-test.dck'), 'ROMS/CLASSIC/HOME.ROM': rd('ts2068-0.rom'), 'ROMS/CLASSIC/EXROM.ROM': rd('ts2068-1.rom'), 'FILES/DEMO.TAP': basicTape('demo', readBas(ROOT + 'fpga/store/demo.bas'), null), 'ROMS/STORAGE.BIN': store, 'ROMS/DEFAULT.TXT': 'CLASSIC\n', 'ROMS/CLASSICX/BANKS.BIN': rd('commands.bin'), 'ROMS/CLASSICX/NAME.TXT': 'Classic + * commands\n', 'ROMS/CLASSICX/NEEDS.TXT': 'COMMANDS\n', 'ROMS/LEAPV2/HOME.ROM': rd('leap-0.rom'), 'ROMS/LEAPV2/EXROM.ROM': rd('leap-1.rom'), 'ROMS/LEAPV2/NAME.TXT': 'Leap V2\n',
      'ROMS/LEAPNEXT/HOME.ROM': rd('leapnext-0.rom'), 'ROMS/LEAPNEXT/EXROM.ROM': rd('leapnext-1.rom'), 'ROMS/LEAPNEXT/BANKS.BIN': rd('leapnext-banks.bin'), 'ROMS/LEAPNEXT/NAME.TXT': 'LeapNext (BASIC)\n', 'ROMS/LEAPNEXT/NEEDS.TXT': 'COMMANDS 512K SCLD2 DMA SPEED STORAGE\n' };
    const have = []; const walk = (d, p) => { for (const e of readdirSync(d)) { const q = d + '/' + e; if (statSync(q).isDirectory()) walk(q, p + e + '/'); else have.push(p + e); } }; walk(dir, '');
    const extra = have.filter((f) => !(f in want)), missing = Object.keys(want).filter((f) => !have.includes(f));
    if (extra.length || missing.length) fail('1: files: extra ' + extra.join(',') + ' missing ' + missing.join(','));
    for (const [f, v] of Object.entries(want)) if (have.includes(f) && Buffer.compare(readFileSync(dir + '/' + f), Buffer.from(v)) !== 0) fail('1: ' + f + ' differs from what it should be');
    if (!failed) console.log('1: tools/fpga-card.mjs: ' + have.length + ' files with the contents and sizes of the brief (HOME 16,384, EXROM 8,192, commands.bin 40,960 = 5 banks, LeapNext BANKS 57,344 = 7 banks); the tool printed the copy hint: ' + /Copy the whole ROMS folder, CARTS/.test(r1.stdout));
    // the tool refuses a non-empty directory and a path under /dev
    // each refusal must be the tool's own check, named in its message (end review: a failing mkdir under /dev/null also exits 1, so the exit code alone could not fail)
    const again = tool([dir]); if (again.status !== 1 || !/not an empty directory/.test(again.stdout)) fail('1: a non-empty directory was not refused by the tool\'s check (exit ' + again.status + ': ' + again.stdout.trim() + ')');
    const dev = tool(['/dev/null/x']); if (dev.status !== 1 || !/refusing a path under \/dev/.test(dev.stdout)) fail('1: a path under /dev was not refused by the tool\'s check (exit ' + dev.status + ': ' + dev.stdout.trim() + ')');
  }
  // 2. the image, booted
  const img = makeCardFromDir('CARDTOOL', dir);
  const snap = (frame) => { const out = {}; const r = runBoot({ card: { image: img, ncr: 8 }, keys: [[2, 3, ['1']]], maxFrames: 30, maxT: 40e6, noStop: true, until: (R, T, mem, fn) => { if (R.menuFrame0 === null) return false; if (fn - R.menuFrame0 >= frame && !out.mem) out.mem = Uint8Array.from(mem); return false; } }); return { r, mem: out.mem }; };
  { const { mem } = snap(20);
    if (!mem) fail('2: the menu never came up');
    else {
      const t = screenText(mem);
      const rows = { 6: '  1  Classic + * commands', 8: '  2  LeapNext (BASIC)', 10: '  3  Leap V2' };       // sorted by the folders' names: CLASSICX, LEAPNEXT, LEAPV2
      for (const [r, w] of Object.entries(rows)) if (t[r] !== w) fail('2: menu row ' + r + ' is "' + t[r] + '", want "' + w + '"');
      console.log('2: the card from the tool, booted by the JS boot bench: menu rows "' + t[6] + '", "' + t[8] + '", "' + t[10] + '"'); } }
  // refusals, with the highlight moved by the key: key 1 = CLASSICX, key 3 = LEAPNEXT
  for (const [key, why] of [['1', 'This machine lacks COMMANDS'], ['2', 'This machine lacks COMMANDS']]) {
    const out = {}; const r = runBoot({ card: { image: img, ncr: 8 }, keys: [[10, 14, [key]]], maxFrames: 60, maxT: 60e6, until: (R, T, mem, fn) => { if (R.menuFrame0 !== null && fn - R.menuFrame0 >= 50 && !out.mem) out.mem = Uint8Array.from(mem); return false; } });
    if (r.handover) fail('2: key ' + key + ' started a refused set');
    else if (!out.mem) fail('2: key ' + key + ': no screen');
    else { const t = screenText(out.mem); if (t[16] !== '  ' + why) fail('2: key ' + key + ': the message line is "' + t[16] + '", want "' + why + '"'); else console.log('2: key ' + key + ' (refused): "' + t[16].trim() + '"'); }
  }
  { const r = runBoot({ card: { image: img, ncr: 8 }, keys: [[10, 14, ['3']]], maxT: 60e6 });
    if (!r.ok || !r.handover) fail('2: LEAPV2 did not start: ' + (r.fail ?? []).join('; '));
    else {
      const l0 = rd('leap-0.rom'), l1 = rd('leap-1.rom'); let bad = -1; for (let i = 0; i < l0.length && bad < 0; i++) if (r.bank2[i] !== l0[i]) bad = i; for (let i = 0; i < l1.length && bad < 0; i++) if (r.bank2[0x4000 + i] !== l1[i]) bad = 0x4000 + i;
      if (bad >= 0) fail('2: bank 2 differs from the files at 0x' + bad.toString(16)); else if (r.map !== 3 || r.name !== 'LEAPV2  ') fail('2: map ' + r.map + ' name "' + r.name + '"'); else console.log('2: LEAPV2 (key 3) loads from the tool\'s card: bank 2 equals leap-0.rom and leap-1.rom, map 3, name LEAPV2');
    } }
  // 2b. the storage program from the card (fpga/STORAGE_BRIEF.md 7): a set with command banks gets ROMS/STORAGE.BIN to bank 2 pages 252-255 and bit 4 of $C7; a set without banks, a missing
  // or a damaged file: not loaded, and the set starts all the same
  { const { writeFileSync: wf } = await import('node:fs'); const store = (await import('../fpga/build/store.mjs')).buildStore().bin;
    // the board's parts byte, read from ts_top.v (FIT0_V), with the DMA and the SCLD 2 the release build has
    const top = readFileSync(new URL('../fpga/boards/tangnano20k/ts_top.v', import.meta.url), 'utf8'), m = /FIT0_V = 8'h([0-9A-F]{2}) \| \{3'b0, DMA_ON, 2'b0, SCLD2\[0\], MEM_ON\}/.exec(top);
    if (!m) fail('2b: FIT0_V of ts_top.v is not the form this test reads'); const fitByte = parseInt(m?.[1] ?? '0', 16) | 0x13;
    const start = (image, key) => runBoot({ card: { image, ncr: 8 }, fit1: fitByte, fit2: 2, keys: [[10, 14, [key]]], maxT: 60e6 });
    const at = 0x1F8000, inPlace = (r) => store.every((v, i) => r.bank2[at + i] === v);
    const started = (r, tag, stor, banks) => { if (!r.ok || !r.handover) return fail('2b ' + tag + ': no hand-over: ' + (r.fail ?? []).join('; ')); if (r.stor !== stor) fail('2b ' + tag + ': storage loaded is ' + r.stor + ', ' + stor + ' wanted'); if (r.banks !== banks) fail('2b ' + tag + ': banks ' + r.banks); };
    { const r = start(img, '1'); started(r, 'Classic', true, 5);
      if (r.handover) { if (!inPlace(r)) fail('2b: bank 2 at $1F8000 is not STORAGE.BIN');
        const b = rd('commands.bin'); if (r.counter.len !== b.length || b.some((v, i) => r.bank2[0x10000 + i] !== v)) fail('2b: the banks or their counter are wrong (' + r.counter.len + ' counted)');
        console.log('2b: Classic + * commands: STORAGE.BIN (' + store.length + ' bytes) in bank 2 at $1F8000, $C7 bit 4 set; hand-over at ' + r.handover.T + ' T-states, ' + (r.handover.T - r.menuT0 - 14 * FRAME) + ' from the key\'s release'); } }
    { const r = start(img, '3'); started(r, 'Leap V2 (no banks)', false, 0); }
    { const r = start(img, '2'); started(r, 'LeapNext', true, 7); if (r.handover) console.log('2b: LeapNext (key 2) starts from the menu with the board\'s parts byte $' + fitByte.toString(16).toUpperCase() + ': 7 banks, storage loaded'); }
    const file = dir + '/ROMS/STORAGE.BIN', good = readFileSync(file);
    const bad = { 'one byte changed': (b) => { b[b.length - 1] ^= 1; return b; }, 'another version': (b) => { b[4] = 2; return b; }, 'cut short': (b) => b.subarray(0, b.length - 1), 'not ours': (b) => { b[0] = 0x58; return b; },
      'header only': (b) => b.subarray(0, 16), 'empty': () => Buffer.alloc(0), missing: null };
    let n = 0;
    for (const [tag, spoil] of Object.entries(bad)) {
      if (spoil) wf(file, spoil(Buffer.from(good))); else rmSync(file);
      started(start(makeCardFromDir('CARDBAD', dir), '1'), tag, false, 5); n++; }
    wf(file, good);
    console.log('2b: ' + n + ' bad or missing files: not loaded, the set still starts; a set without banks loads nothing');
  }
  // 3. planted: a 16,383-byte HOME.ROM
  { const ln = tmp + 'ln'; mkdirSync(ln, { recursive: true }); writeFileSync(ln + '/leapnext-0.rom', rd('leapnext-0.rom').subarray(0, 16383)); writeFileSync(ln + '/leapnext-1.rom', rd('leapnext-1.rom')); writeFileSync(ln + '/leapnext-banks.bin', rd('leapnext-banks.bin'));
    const r = tool([tmp + 'bad', '--leapnext', ln]); if (r.status !== 1 || !/16383/.test(r.stdout) || existsSync(tmp + 'bad')) fail('3: planted HOME of 16,383 bytes: the tool exited ' + r.status + ' ' + r.stdout.trim()); else console.log('3: planted: a HOME.ROM of 16,383 bytes makes the tool exit 1 ("' + r.stdout.trim() + '"); nothing was written: ' + !existsSync(tmp + 'bad')); }
}

console.log(failed ? 'FAILED: ' + failed : 'PASS');
process.exit(failed ? 1 : 0);
