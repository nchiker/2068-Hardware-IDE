// F9 (fpga/F9_BRIEF.md): added memory and the DMA. One file, one part a unit: node tests/fpga-mem.mjs <fit | slots> (a part is added when it is built). Exit 77 when a needed tool is missing.
//
// fit (Node): tests/fpga-f9-fit.mjs against core/config.js's fitNewParts (2.1): the same device names and part order with the parts F9 leaves out removed, the mapper's size, the register map ($04 = $51).
// slots (Verilator, F9 part 1): the memory part on the board bench with bank 3 in the SDRAM model (bs_mem = 1, the command banks in bank 2), the scenarios f9-slot0 .. f9-slot7 (the registers, a bank over every paging,
//   protect, unmap), f9-regs (the register map and the doors with slot 0 / 1 mapped), f9-cmd (slot 1 under a command bank), f9-contend (waits kept in the stock chunk, none in a mapped one, every I/O form with its high
//   byte in $40-$7F while chunks 2 and 3 are mapped) and f9-banks (tests/memory-banks.tap), each trace-compared with the JS F9 fit; the F8 scenario gw-regs on the same bench with bs_mem = 0 must still equal the F8 fit.
//   Planted faults, one per kind, each found.
"use strict";
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PARTS = ['fit', 'slots', 'move', 'memory'];
const part = process.argv[2], GROUP = process.argv[3] ?? 'all';      // slots: a group of scenarios (a unit each, so that --jobs runs them side by side): lo, hi, misc, banks, plants
if (!PARTS.includes(part)) { console.error('usage: node tests/fpga-mem.mjs <' + PARTS.join('|') + '>'); process.exit(2); }
let failed = 0;
const fail = (m) => { failed++; console.log('FAIL: ' + m); };
const t0 = Date.now();
const rd = (f) => readFileSync(ROOT + 'roms/' + f);

if (part === 'fit') {
  const { f9Parts, machine, commandRom, BANKS, WITH_DMA } = await import('./fpga-f9-fit.mjs');
  const { fitNewParts } = await import('../core/config.js');
  const { createScld } = await import('../core/scld.js');
  const scld = createScld({ ramOf: () => null });
  const { createSound } = await import('../core/sound.js'), { createKeyboard } = await import('../core/keyboard.js');
  const p = f9Parts(scld, commandRom, { sound: createSound(), keyboard: createKeyboard() }), ref = fitNewParts({ scld, sound: createSound(), keyboard: createKeyboard(), banks: BANKS, commandRom, storage: null, net: null });
  const names = (ds) => ds.map((d) => d.name);
  const regNames = (ports) => ports.parts.map((d) => d.name);
  const refPorts = ref.devices.find((d) => d.name === 'hardware registers');
  console.log('fitNewParts devices: ' + names(ref.devices).join(', ') + '; the F9 fit: ' + names(p.devices).join(', '));
  if (JSON.stringify(names(ref.devices)) !== JSON.stringify(names(p.devices))) fail('the device names or their order differ from fitNewParts');
  const wantRegs = regNames(refPorts).filter((n) => WITH_DMA || n !== 'dma');            // part 1 of F9: the memory part alone, the DMA not built yet
  console.log('register parts: fitNewParts ' + regNames(refPorts).join(', ') + '; the F9 fit ' + regNames(p.ports).join(', ') + (WITH_DMA ? '' : ' (the DMA is not built yet: left out)'));
  if (JSON.stringify(wantRegs) !== JSON.stringify(regNames(p.ports))) fail('the register parts differ');
  const rm = ref.devices.find((d) => d.name === 'added memory');
  for (const k of ['bankCount', 'romBanks', 'videoBanks', 'systemBanks']) if (rm[k] !== p.mapper[k]) fail('the mapper differs in ' + k + ': ' + rm[k] + ' against ' + p.mapper[k]);
  const m = machine(), bus = m.bus;
  const out = (port, v) => bus.cpuBus.out(port, v), inn = (port) => bus.cpuBus.in(port);
  const reg = (r) => { out(0x27, r); return inn(0x2F); };
  const exp = (r) => (r === 0 ? 0x4C : r === 1 ? 1 : r === 4 ? (WITH_DMA ? 0x5D : 0x4D) : r === 0x25 ? 1 : r === 0x8E || r === 0x8F ? 0xFF : r === 0x18 ? 224 : r === 0x1A ? 1 : r === 0x1B ? 0xE1 : r === 0x1D ? 224 : r === 0x35 ? 5 : r === 0x36 ? 3 : r === 0x32 ? 0xFF : r === 0xF0 ? (WITH_DMA ? 1 : 0) : (r >= 0x10 && r <= 0x17) ? 0xFF : 0);
  const bad = [];
  for (let r = 0; r < 256; r++) { if (r === 2 || r === 3) continue; const v = reg(r); if (v !== exp(r)) bad.push('$' + r.toString(16) + '=' + v + ' (wanted ' + exp(r) + ')'); }
  if (bad.length) fail('the register map differs from 2.1: ' + bad.slice(0, 8).join(', ')); else console.log('the register map of the F9 fit reads as 2.1 says ($04 = $' + (WITH_DMA ? '5D' : '4D') + ', 224 banks, 1 system bank, version 1, command ROM $E1, $F0 = 1)');
}

if (part === 'slots') {
  const { toolsOk } = await import('../fpga/sim/t80/lib.mjs');
  if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
  const { makeRoms } = await import('../fpga/build/roms.mjs'), { buildBoot } = await import('../fpga/build/boot.mjs');
  const { buildBoardMachine } = await import('../fpga/sim/board/machine_build.mjs');
  const { traceCached } = await import('../fpga/sim/trace/js-trace.mjs'), { compare, exitCodeOf } = await import('../fpga/sim/trace/compare.mjs');
  makeRoms(); buildBoot();
  const RUN = ROOT + 'out/fpga/mem/run/'; mkdirSync(RUN, { recursive: true });
  const cmd = rd('commands.bin'), pages = Buffer.alloc(0x10000 + cmd.length); cmd.copy(pages, 0x10000); const b2 = RUN + 'cmd.b2'; writeFileSync(b2, pages);
  // [define, scenario, what, bench options, the compare kinds that count as found] (F9 mid review: a plant found under another kind may be found for another reason)
  const PLANTS = [['PLANT_MEM_PROT', 'f9-slot5', 'protect ignored', [], ['din', 'ram']], ['PLANT_MEM_FASTC', 'f9-contend', 'fast_c ignored (a mapped chunk is waited for)', [], ['stop']], ['PLANT_MEM_FASTALL', 'f9-contend', 'fast_c masks the I/O cycle\'s T1 too', [], ['stop']],
    ['PLANT_MEM_HIKEEP', 'f9-slot3', 'the waiting high byte not cleared by a low write', [], ['din']], ['PLANT_F9_H16ST0', 'f9-door16', 'H16 ignores slot 0 (the $3D00 door fires with chunk 0 mapped)', [], ['din', 'stop', 'ram', 'int']], ['PLANT_F9_EXROMST0', 'f9-tape0', 'exromHas ignores slot 0 (the tape door fires)', [], ['din', 'stop', 'ram', 'int']], ['PLANT_HOLD_SHORT', 'f9-dma-go', 'the hold one T-state short', ['--replay', 'none'], ['stop']], ['PLANT_HOLD_NOPAUSE', 'f9-dma-int', 'the request not paused during the stall', ['--replay', 'none'], ['int']], ['PLANT_DMA_ORDER', 'f9-dma-regs', 'error 2 reported where error 1 is due (the checks\' order swapped)', [], ['din']], ['', 'f9-slot3', 'a bank-3 byte flipped in the model (the first read of bank 3 at $0123)', ['--plant-mem', '606123'], ['din']]];
  const FRAMES = { 'f9-banks': 7 };
  const tb = Date.now();
  const mach = await buildBoardMachine({ ram: 'sdram' });
  const plantGroup = (pl) => (pl.startsWith('PLANT_DMA') ? 'dma' : pl.startsWith('PLANT_HOLD') ? 'hold' : 'plants'), inGroup = (pl) => GROUP === 'all' || plantGroup(pl) === GROUP;
  const plants = {}; for (const [pl] of PLANTS) if (pl && inGroup(pl)) plants[pl] = await buildBoardMachine({ ram: 'sdram', plant: pl });
  console.log('benches ' + [mach, ...Object.values(plants)].map((x) => (x.built ? 'built' : 'up to date')).join(', ') + ' in ' + Math.round((Date.now() - tb) / 1000) + ' s (not counted below)');
  const go = (bench, tag, scenario, extra, mem = 1) => {
    const js = traceCached(scenario, FRAMES[scenario] ?? 4, { stops: 'after' }), hdl = RUN + tag;
    const b = spawnSync(bench.exe, [js.prefix, hdl, '--replay', 'int', '--hdl-ports', 'F4,FF,odd', '--mach-edge', '0', '--banks', 5, '--bank2', b2, '--mem', mem, '--dma', mem, ...extra], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
    if (b.status !== 0) { fail(tag + ': the bench exited ' + b.status + ': ' + b.stdout.slice(-300) + b.stderr.slice(-300)); return null; }
    try { return compare(js.prefix, hdl); } catch (e) { fail(tag + ': the compare could not run: ' + e.message); return null; }
  };
  const expectMatch = (tag, r) => { if (!r) return false; if (exitCodeOf(r) !== 0) { fail(tag + ': the compare did not match:\n' + r.text.split('\n').slice(0, 30).join('\n')); return false; } console.log(tag + ': ' + (r.text.split('\n').find((l) => l.startsWith('MATCH')) ?? r.text.split('\n')[0]).slice(0, 200)); return true; };
  const GROUPS = { lo: ['f9-slot0', 'f9-slot1', 'f9-slot2', 'f9-slot3'], hi: ['f9-slot4', 'f9-slot5', 'f9-slot6', 'f9-slot7'], misc: ['f9-regs', 'f9-cmd', 'f9-contend', 'f9-door16', 'f9-tape0'], banks: ['f9-banks'], dma: ['f9-dma-regs'], hold: ['f9-dma-go', 'f9-dma-int', 'f9-dma-int2'], plants: [] };
  const want = GROUP === 'all' ? Object.keys(GROUPS) : [GROUP];
  if (want.some((g) => !GROUPS[g])) { console.error('usage: node tests/fpga-mem.mjs slots <' + Object.keys(GROUPS).join('|') + '>'); process.exit(2); }
  // the hold group (part 4a, before the movers): every row and record equal (the hold, the request's pause, the straddle), only the end RAM differs (nothing is copied yet): kind ram at the end
  const holdOnly = (tag, r) => { if (!r) return; if (exitCodeOf(r) === 0) console.log(tag + ': MATCH (the end RAM too)'); else if (r.kind === 'ram') console.log(tag + ': rows and records equal; only the end RAM differs (the movers are not built)'); else fail(tag + ': ' + r.kind + ' difference at row ' + r.row + ':\n' + r.text.split('\n').slice(0, 24).join('\n')); };
  for (const g of want) for (const sc of GROUPS[g]) (g === 'hold' ? holdOnly : expectMatch)(sc + ' (' + (FRAMES[sc] ?? 4) + ' frames, the JS F9 fit' + (g === 'hold' ? ', the HDL request' : '') + ')', go(mach, sc, sc, g === 'hold' ? ['--replay', 'none'] : []));
  // F8's scenario on the F9 build with the memory part off (bs_mem = 0): the register pair still answers as the F8 fit says
  if (want.includes('misc')) expectMatch('gw-regs 4 frames with bs_mem = 0 (the F8 fit)', go(mach, 'gw-regs-off', 'gw-regs', [], 0));
  for (const [pl, sc, what, more, kinds] of PLANTS) {
    if (!inGroup(pl || 'x')) continue;
    const r = go(pl ? plants[pl] : mach, 'plant-' + (pl || 'bank3byte').toLowerCase(), sc, more);
    const hit = r && exitCodeOf(r) !== 0 && kinds.includes(r.kind);
    console.log('planted ' + (pl || 'bank-3 byte') + ' (' + what + '; ' + sc + '): ' + (hit ? 'found at row ' + r.row + ', kind ' + r.kind : 'NOT FOUND' + (r && exitCodeOf(r) !== 0 ? ' (a difference of kind ' + r.kind + ' at row ' + r.row + ', wanted ' + kinds.join(' or ') + ')' : '')));
    if (!hit && r) console.log(r.text.split('\n').slice(0, 2).join(' | ').slice(0, 300));
    if (!hit) fail('planted ' + (pl || 'bank-3 byte') + ' was not found');
  }
}

if (part === 'move') {
  // F9 part 4b: the DMA's movers (ts_dma_mv) on the board bench, each scenario trace-compared with the JS F9 fit: every row, every record, the RAM at the end (the copies of place 1 are read back into place 0 by the
  // program, so the end RAM shows them), the movers' flags (MVFLAGS late 0 bad 0), and for f9-mv-disp the pictures with the D-F9-3 mask (frames.mjs: a group painted in the 24 ticks after the JS time of a DMA byte may differ).
  // Groups: a (0->0, 1->0, every alignment, n 1 2 3 5 64), b (0->1, 1->1 and their read back), big (4,096 and 6,000, two goes), ovl (overlap up and down in place 0, place 1, the display file), fill, disp (pictures), cross (sources and targets across $8000, F9 end review), plants.
  const { toolsOk } = await import('../fpga/sim/t80/lib.mjs');
  if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
  const { makeRoms } = await import('../fpga/build/roms.mjs'), { buildBoot } = await import('../fpga/build/boot.mjs');
  const { buildBoardMachine } = await import('../fpga/sim/board/machine_build.mjs');
  const { traceCached } = await import('../fpga/sim/trace/js-trace.mjs'), { compare, exitCodeOf } = await import('../fpga/sim/trace/compare.mjs'), { compareFrames } = await import('../fpga/sim/trace/frames.mjs');
  const { MV_FRAMES } = await import('../fpga/sim/trace/scenarios-f9.mjs');
  makeRoms(); buildBoot();
  const RUN = ROOT + 'out/fpga/mem/run/'; mkdirSync(RUN, { recursive: true });
  const cmd = rd('commands.bin'), pages = Buffer.alloc(0x10000 + cmd.length); cmd.copy(pages, 0x10000); const b2 = RUN + 'cmd.b2'; writeFileSync(b2, pages);
  const GROUPS = { a: ['f9-mv-a'], b: ['f9-mv-b'], big: ['f9-mv-big'], ovl: ['f9-mv-ovl'], fill: ['f9-mv-fill'], disp: ['f9-mv-disp'], sweep: ['f9-mv-sweep'], cross: ['f9-mv-cross'], plants: [] };
  const want = GROUP === 'all' ? Object.keys(GROUPS) : [GROUP];
  if (want.some((g) => !GROUPS[g])) { console.error('usage: node tests/fpga-mem.mjs move <' + Object.keys(GROUPS).join('|') + '>'); process.exit(2); }
  // [define, scenario, what, the kinds that count as found]
  const PLANTS = [['PLANT_DMA_NODOWN', 'f9-mv-ovl', 'an overlapping copy upwards in memory always runs from the bottom (a down copy run upwards)', ['ram']], ['PLANT_DMA_LANE', 'f9-mv-a', 'the target byte lane one off', ['ram']], ['PLANT_DMA_NWF', 'f9-mv-cross', 'a read is issued while the next word waits in the port\'s d_q: the movers\' own check must stop the bench', ['fatal']], ['PLANT_DMA_D32', 'f9-mv-sweep', 'display bytes land one T-state late (D = 32; one clock late, D = 25 or 23, is under the picture\'s 8-tick groups: not detectable, F-91)', ['pic']]];
  const mach = await buildBoardMachine({ ram: 'sdram' });
  const plants = {}; for (const [pl] of PLANTS) if (GROUP === 'all' || GROUP === 'plants') plants[pl] = await buildBoardMachine({ ram: 'sdram', plant: pl });
  const go = (bench, tag, scenario, pic, fatal = false) => {
    const frames = MV_FRAMES[scenario] ?? 4, js = traceCached(scenario, frames, { stops: 'after', ...(pic ? { frames: true } : {}) }), hdl = RUN + tag;
    const b = spawnSync(bench.exe, [js.prefix, hdl, '--replay', 'none', '--hdl-ports', 'F4,FF,odd', '--mach-edge', '0', '--banks', 5, '--bank2', b2, '--mem', 1, '--dma', 1, ...(pic ? ['--frames'] : [])], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
    if (fatal) return { fired: b.status !== 0 && /d_q changed/.test(b.stdout + b.stderr), status: b.status };
    if (b.status !== 0) { fail(tag + ': the bench exited ' + b.status + ': ' + b.stdout.slice(-300) + b.stderr.slice(-300)); return null; }
    const fl = /MVFLAGS late (\d+) bad (\d+)/.exec(b.stdout);
    let r; try { r = compare(js.prefix, hdl); } catch (e) { fail(tag + ': the compare could not run: ' + e.message); return null; }
    let pics = null; if (pic && r.result === 'match') pics = compareFrames(js.prefix, hdl, { dmaMask: true });
    return { r, flags: fl ? [+fl[1], +fl[2]] : null, pics, frames };
  };
  for (const g of want) for (const sc of GROUPS[g]) {
    const x = go(mach, sc, sc, sc === 'f9-mv-disp' || sc === 'f9-mv-sweep'); if (!x) continue;
    const ok = exitCodeOf(x.r) === 0 && x.flags && x.flags[0] === 0 && x.flags[1] === 0 && (!x.pics || x.pics.result === 'match');
    console.log(sc + ' (' + x.frames + ' frames, the JS F9 fit): ' + (exitCodeOf(x.r) === 0 ? 'MATCH rows, records, end RAM' : x.r.text.split('\n').slice(0, 12).join('\n')) + '; MVFLAGS ' + (x.flags ? 'late ' + x.flags[0] + ' bad ' + x.flags[1] : 'missing') + (x.pics ? '; ' + x.pics.text.split('\n').slice(0, 3).join(' | ') : ''));
    if (!ok) fail(sc + ' did not pass');
  }
  if (GROUP === 'all' || GROUP === 'plants') for (const [pl, sc, what, kinds] of PLANTS) {
    const x = go(plants[pl], 'plant-' + pl.toLowerCase(), sc, kinds.includes('pic'), kinds.includes('fatal')); if (!x) continue;
    if (kinds.includes('fatal')) { console.log('planted ' + pl + ' (' + what + '; ' + sc + '): ' + (x.fired ? 'found (the bench check stopped it)' : 'NOT FOUND (exit ' + x.status + ')')); if (!x.fired) fail('planted ' + pl + ' was not found'); continue; }
    const found = exitCodeOf(x.r) !== 0 ? kinds.includes(x.r.kind) : (x.pics && x.pics.result !== 'match' && kinds.includes('pic'));
    console.log('planted ' + pl + ' (' + what + '; ' + sc + '): ' + (found ? 'found' + (exitCodeOf(x.r) !== 0 ? ' at row ' + x.r.row + ', kind ' + x.r.kind : ', kind pic (frame ' + x.pics.frame + ', x ' + x.pics.x + ', y ' + x.pics.y + ')') : 'NOT FOUND'));
    if (!found) fail('planted ' + pl + ' was not found');
  }
}

if (part === 'memory') {
  // F10 part 1 (the F9 end review's asks): demos/memory.tap (200 frames), demos/dma.tap (100 frames) and the typed words *put, *get, *store, *fetch, each run to idle, on the board bench at 1x, trace-compared with the JS F9 fit:
  // every row, every record, the RAM at the end, and the pictures (the D-F9-3 mask for the DMA). The tapes start a few frames after LOAD "" ends (fpga/sim/trace/scenarios.mjs f9-tap:), with the F9 parts reset at the start.
  // Groups: memory-tap, dma-tap, words, plants. Each plant: one fault found at its kind (the bank-3 byte for the memory tape, LANE for the DMA tape, NODOWN for a word that copies down).
  const { toolsOk } = await import('../fpga/sim/t80/lib.mjs');
  if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
  const { makeRoms } = await import('../fpga/build/roms.mjs'), { buildBoot } = await import('../fpga/build/boot.mjs');
  const { buildBoardMachine } = await import('../fpga/sim/board/machine_build.mjs');
  const { traceCached } = await import('../fpga/sim/trace/js-trace.mjs'), { compare, exitCodeOf } = await import('../fpga/sim/trace/compare.mjs'), { compareFrames } = await import('../fpga/sim/trace/frames.mjs');
  makeRoms(); buildBoot();
  const RUN = ROOT + 'out/fpga/mem/run/'; mkdirSync(RUN, { recursive: true });
  const cmd = rd('commands.bin'), pages = Buffer.alloc(0x10000 + cmd.length); cmd.copy(pages, 0x10000); const b2 = RUN + 'cmd.b2'; writeFileSync(b2, pages);
  const CASES = { 'memory-tap': [['f9-tap:memory', 200, true]], 'dma-tap': [['f9-tap:dma', 100, true]], words: ['put', 'get', 'store', 'fetch', 'dmaovl'].map((w) => ['f9-door:' + w, { put: 70, get: 90, store: 70, fetch: 100, dmaovl: 90 }[w], false]), plants: [] };
  const want = GROUP === 'all' ? Object.keys(CASES) : [GROUP];
  if (want.some((g) => !CASES[g])) { console.error('usage: node tests/fpga-mem.mjs memory <' + Object.keys(CASES).join('|') + '>'); process.exit(2); }
  const PLANTS = [['', 'f9-tap:memory', 200, true, 'a ROM byte flipped in the SDRAM (the first read of $02E2 in the tape run; the board\'s plant flips only ROM and added-bank bytes, and the first 200 frames of the tape read no added bank)', ['--plant-mem', '2e2'], ['din', 'ram']],
    ['PLANT_DMA_LANE', 'f9-tap:dma', 100, true, 'the DMA target lane one off', [], ['ram', 'din', 'pic']], ['PLANT_DMA_NODOWN', 'f9-door:dmaovl', 90, false, 'a copy that must run downwards runs upwards', [], ['ram', 'din', 'pic']]];
  const mach = await buildBoardMachine({ ram: 'sdram' });
  const plantBench = {}; for (const [pl] of PLANTS) if (pl && (GROUP === 'all' || GROUP === 'plants')) plantBench[pl] = await buildBoardMachine({ ram: 'sdram', plant: pl });
  const go = (bench, tag, scen, frames, pic, extra = []) => {
    const js = traceCached(scen, frames, { stops: 'after', ...(pic ? { frames: true } : {}) }), hdl = RUN + tag;
    const b = spawnSync(bench.exe, [js.prefix, hdl, '--replay', 'int', '--hdl-ports', 'F4,FF,odd', '--mach-edge', '0', '--banks', 5, '--bank2', b2, '--mem', 1, '--dma', 1, ...(pic ? ['--frames'] : []), ...extra], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
    if (b.status !== 0) { fail(tag + ': the bench exited ' + b.status + ': ' + b.stdout.slice(-300) + b.stderr.slice(-300)); return null; }
    const fl = /MVFLAGS late (\d+) bad (\d+)/.exec(b.stdout);
    let r; try { r = compare(js.prefix, hdl); } catch (e) { fail(tag + ': the compare could not run: ' + e.message); return null; }
    let pics = null; if (pic && r.result === 'match') pics = compareFrames(js.prefix, hdl, { dmaMask: true });
    return { r, pics, flags: fl ? [+fl[1], +fl[2]] : null };
  };
  for (const g of want) for (const [scen, frames, pic] of CASES[g]) {
    const x = go(mach, scen.replace(/[:]/g, '-'), scen, frames, pic); if (!x) continue;
    const ok = exitCodeOf(x.r) === 0 && x.flags && x.flags[0] === 0 && x.flags[1] === 0 && (!x.pics || x.pics.result === 'match');
    console.log(scen + ' (' + frames + ' frames, the JS F9 fit): ' + (exitCodeOf(x.r) === 0 ? 'MATCH rows, records, end RAM' : x.r.text.split('\n').slice(0, 14).join('\n')) + '; MVFLAGS ' + (x.flags ? 'late ' + x.flags[0] + ' bad ' + x.flags[1] : 'missing') + (x.pics ? '; pictures: ' + x.pics.text.split('\n').slice(0, 2).join(' | ') : ''));
    if (!ok) fail(scen + ' did not pass');
  }
  if (GROUP === 'all' || GROUP === 'plants') for (const [pl, scen, frames, pic, what, extra, kinds] of PLANTS) {
    const x = go(pl ? plantBench[pl] : mach, 'plant-' + (pl || 'bankbyte').toLowerCase(), scen, frames, pic, extra); if (!x) continue;
    const found = exitCodeOf(x.r) !== 0 ? kinds.includes(x.r.kind) : (x.pics && x.pics.result !== 'match' && kinds.includes('pic'));
    console.log('planted ' + (pl || 'bank byte') + ' (' + what + '; ' + scen + '): ' + (found ? 'found' + (exitCodeOf(x.r) !== 0 ? ' at row ' + x.r.row + ', kind ' + x.r.kind : ', kind pic') : 'NOT FOUND'));
    if (!found) fail('planted ' + (pl || 'bank byte') + ' was not found');
  }
}

console.log((failed ? 'FAILED (' + failed + ')' : 'PASS') + ' ' + part + ' in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
process.exit(failed ? 1 : 0);
