// F8 (fpga/F8_BRIEF.md): the gateway. One file, one part a unit: node tests/fpga-gw.mjs <fit | speed | regs | store | io | doors | classicx> (a part is added when it is built). Exit 77 when a needed tool is missing.
//
// fit (Node): tests/fpga-f8-fit.mjs against core/config.js's fitNewParts (2.1): the same device names in the same order, the pair's parts, the mapper's systemBanks, the register map as 2.2's table says it.
// regs (Verilator, F8 part 1): the register pair and the command hardware's registers on the board bench in BOOT_SKIP form (bs_banks = 5, commands.bin in bank 2 from page 8), the scenario gw-regs trace-compared with the JS F8 fit; the same
//   scenario with no banks must equal the stock machine's trace (nothing answers); planted faults, one per kind, each found at its row.
"use strict";
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PARTS = ['fit', 'speed', 'regs', 'store', 'io', 'doors', 'classicx'];
const part = process.argv[2];
if (!PARTS.includes(part)) { console.error('usage: node tests/fpga-gw.mjs <' + PARTS.join('|') + '>'); process.exit(2); }
let failed = 0;
const fail = (m) => { failed++; console.log('FAIL: ' + m); };
const t0 = Date.now();
const rd = (f) => readFileSync(ROOT + 'roms/' + f);

if (part === 'fit') {
  const { f8Parts, commandRom } = await import('./fpga-f8-fit.mjs');
  const { fitNewParts } = await import('../core/config.js');
  const { createScld } = await import('../core/scld.js');
  const { createSound } = await import('../core/sound.js');
  const p = f8Parts(), ref = fitNewParts({ scld: createScld({ ramOf: () => null }), sound: null, keyboard: null, storage: null, net: null, commandRom });
  const names = (ds) => ds.map((d) => d.name);
  // 2.1: the same device names in the same order, with the parts F8 leaves out removed from fitNewParts' list
  const want = names(ref.devices), got = names(p.devices);
  console.log('fitNewParts devices: ' + want.join(', ') + '; the F8 fit: ' + got.join(', '));
  if (JSON.stringify(want) !== JSON.stringify(got)) fail('the device names or their order differ from fitNewParts');
  // the register parts: fitNewParts' parts minus the memory part (a register part there, not here) and the DMA
  const regNames = (ports) => ports.parts.map((d) => d.name);
  const refRegs = regNames(ref.devices.find((d) => d.name === 'hardware registers')).filter((n) => n !== 'added memory' && n !== 'dma'), gotRegs = regNames(p.ports);
  console.log('register parts: fitNewParts ' + regNames(ref.devices.find((d) => d.name === 'hardware registers')).join(', ') + '; the F8 fit ' + gotRegs.join(', '));
  if (JSON.stringify(refRegs) !== JSON.stringify(gotRegs)) fail('the register parts differ: ' + refRegs + ' against ' + gotRegs);
  // the mapper differs only by systemBanks (1 there, 0 here)
  const rm = ref.devices.find((d) => d.name === 'added memory'), gm = p.mapper;
  for (const k of ['bankCount', 'romBanks', 'videoBanks']) if (rm[k] !== gm[k]) fail('the mapper differs in ' + k + ': ' + rm[k] + ' against ' + gm[k]);
  if (rm.systemBanks !== 1 || gm.systemBanks !== 0) fail('systemBanks: ' + rm.systemBanks + ' and ' + gm.systemBanks + ' (wanted 1 and 0)');
  // the register map as 2.2 reads: every register through the pair of a fresh machine
  const { machine } = await import('./fpga-f8-fit.mjs');
  const m = machine(), bus = m.bus;
  const out = (port, v) => bus.cpuBus.out(port, v), inn = (port) => bus.cpuBus.in(port);
  const reg = (r) => { out(0x27, r); return inn(0x2F); };
  const exp = (r) => (r === 0 ? 0x4C : r === 1 ? 1 : r === 4 ? 0x40 : r === 0x35 ? 5 : r === 0x36 ? 3 : r === 0x32 ? 0xFF : (r >= 0x10 && r <= 0x17) ? 0xFF : 0);
  let bad = [];
  for (let r = 0; r < 256; r++) { if (r === 2 || r === 3) continue; const v = reg(r); if (v !== exp(r)) bad.push('$' + r.toString(16) + '=' + v + ' (wanted ' + exp(r) + ')'); }
  out(0x27, 2); out(0x2F, 0x5A); if (reg(2) !== 0x5A || reg(3) !== 0xA5) bad.push('scratch');
  out(0x27, 0x27); if (inn(0x27) !== 0x27) bad.push('$27 read');
  if (bad.length) fail('the register map differs from 2.2: ' + bad.slice(0, 8).join(', ')); else console.log('the register map of the F8 fit reads as 2.2 says (256 registers, scratch, banks 5, version 3, $04 = $40, $10-$17 = $FF)');
  if (inn(0x2F) === undefined) fail('read');
}

if (part === 'regs') {
  const { toolsOk } = await import('../fpga/sim/t80/lib.mjs');
  if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
  const { makeRoms } = await import('../fpga/build/roms.mjs'), { buildBoot } = await import('../fpga/build/boot.mjs');
  const { buildBoardMachine } = await import('../fpga/sim/board/machine_build.mjs');
  const { traceCached } = await import('../fpga/sim/trace/js-trace.mjs'), { compare, exitCodeOf } = await import('../fpga/sim/trace/compare.mjs');
  makeRoms(); buildBoot();
  const RUN = ROOT + 'out/fpga/gw/run/'; mkdirSync(RUN, { recursive: true });
  const cmd = rd('commands.bin'), pages = Buffer.alloc(0x10000 + cmd.length); cmd.copy(pages, 0x10000);          // command bank n is bank-2 page 8 + n
  const b2 = RUN + 'cmd.b2'; writeFileSync(b2, pages);
  // [define of the planted bench or '' for the base bench, kind, what, extra bench options]
  const PLANTS = [['PLANT_GW_SCRATCH', 'din', 'a $03 read returns scratch', []], ['PLANT_GW_Q34', 'din', 'a $34 read takes the live mux instead of q34', []], ['PLANT_GW_NODELAY', 'stop', 'nodelay disconnected', []],
    ['', 'din', 'a command-bank byte flipped in the bank-2 model (the first slot-1 read of $2123)', ['--plant-mem', '8123']], ['PLANT_GW_GUARD', 'din', 'a slot-1 write that reaches bank 2', []]];
  const tb = Date.now();
  const mach = await buildBoardMachine({ ram: 'sdram' });
  const plants = {}; for (const [pl] of PLANTS) if (pl) plants[pl] = await buildBoardMachine({ ram: 'sdram', plant: pl });
  console.log('benches ' + [mach, ...Object.values(plants)].map((x) => (x.built ? 'built' : 'up to date')).join(', ') + ' in ' + Math.round((Date.now() - tb) / 1000) + ' s (not counted below)');
  const go = (bench, tag, scenario, frames, extra) => {
    const js = traceCached(scenario, frames, { stops: 'after' }), hdl = RUN + tag;
    const b = spawnSync(bench.exe, [js.prefix, hdl, '--replay', 'int', '--hdl-ports', 'F4,FF,odd', '--mach-edge', '0', ...extra], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
    if (b.status !== 0) { fail(tag + ': the bench exited ' + b.status + ': ' + b.stdout.slice(-300) + b.stderr.slice(-300)); return { js, hdl, result: null }; }
    let result = null; try { result = compare(js.prefix, hdl); } catch (e) { fail(tag + ': the compare could not run: ' + e.message); }
    return { js, hdl, result };
  };
  const expectMatch = (tag, r) => { if (!r.result) return false; if (exitCodeOf(r.result) !== 0) { fail(tag + ': the compare did not match:\n' + r.result.text.split('\n').slice(0, 30).join('\n')); return false; } console.log(tag + ': ' + (r.result.text.split('\n').find((l) => l.startsWith('MATCH')) ?? r.result.text.split('\n')[0]).slice(0, 200)); return true; };
  const banks = ['--banks', 5, '--bank2', b2];
  expectMatch('regs: gw-regs 4 frames, banks 5 (the JS F8 fit)', go(mach, 'regs-base', 'gw-regs', 4, banks));
  // with bs_banks = 0 nothing of F8 answers: the same program on the stock machine (the same scenario written as stock: gw-regs-stock)
  expectMatch('regs: gw-regs-stock with no banks equals the stock machine', go(mach, 'regs-stock', 'gw-regs-stock', 4, []));
  // LeapNext's command banks (roms/leapnext-banks.bin, 7 banks) if present: $35, $32 and slot-1 reads equal the JS F8 fit given those banks
  if (existsSync(ROOT + 'roms/leapnext-banks.bin')) {
    const lnb = rd('leapnext-banks.bin'), lp = Buffer.alloc(0x10000 + lnb.length); lnb.copy(lp, 0x10000); writeFileSync(RUN + 'ln.b2', lp);
    expectMatch('regs: gw-regs-ln 4 frames, LeapNext\'s ' + (lnb.length / 8192) + ' command banks', go(mach, 'regs-ln', 'gw-regs-ln', 4, ['--banks', lnb.length / 8192, '--bank2', RUN + 'ln.b2']));
  } else console.log('regs: LeapNext\'s bank file is absent: that case NOT RUN');
  for (const [pl, kind, what, more] of PLANTS) {
    const r = go(pl ? plants[pl] : mach, 'regs-' + (pl || 'bankbyte').toLowerCase(), 'gw-regs', 4, [...banks, ...more]);
    const hit = r.result && exitCodeOf(r.result) !== 0 && (kind === null || r.result.kind === kind);
    console.log('planted ' + (pl || 'bank byte') + ' (' + what + '): ' + (hit ? 'found at row ' + r.result.row + ', kind ' + r.result.kind : 'NOT FOUND (' + (r.result ? r.result.result + ' ' + r.result.kind : 'no result') + ')'));
    if (!hit) fail('planted ' + (pl || 'bank byte') + ' was not found as kind ' + kind);
  }
}

if (['speed', 'store', 'io', 'doors', 'classicx'].includes(part)) { console.log('part ' + part + ' is not built yet'); process.exit(77); }
console.log(part + ' ' + Math.round((Date.now() - t0) / 1000) + ' s');
console.log(failed ? 'FAILED: ' + failed : 'PASS');
process.exit(failed ? 1 : 0);
