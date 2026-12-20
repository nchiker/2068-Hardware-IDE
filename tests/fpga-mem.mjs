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
const PARTS = ['fit', 'slots'];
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
  const p = f9Parts(scld), ref = fitNewParts({ scld, sound: null, keyboard: null, banks: BANKS, commandRom, storage: null, net: null });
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
  const exp = (r) => (r === 0 ? 0x4C : r === 1 ? 1 : r === 4 ? (WITH_DMA ? 0x51 : 0x41) : r === 0x18 ? 224 : r === 0x1A ? 1 : r === 0x1B ? 0xE1 : r === 0x1D ? 224 : r === 0x35 ? 5 : r === 0x36 ? 3 : r === 0x32 ? 0xFF : r === 0xF0 ? (WITH_DMA ? 1 : 0) : (r >= 0x10 && r <= 0x17) ? 0xFF : 0);
  const bad = [];
  for (let r = 0; r < 256; r++) { if (r === 2 || r === 3) continue; const v = reg(r); if (v !== exp(r)) bad.push('$' + r.toString(16) + '=' + v + ' (wanted ' + exp(r) + ')'); }
  if (bad.length) fail('the register map differs from 2.1: ' + bad.slice(0, 8).join(', ')); else console.log('the register map of the F9 fit reads as 2.1 says ($04 = $' + (WITH_DMA ? '51' : '41') + ', 224 banks, 1 system bank, version 1, command ROM $E1, $F0 = 1)');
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

console.log((failed ? 'FAILED (' + failed + ')' : 'PASS') + ' ' + part + ' in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
process.exit(failed ? 1 : 0);
