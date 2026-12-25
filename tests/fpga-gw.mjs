// F8 (fpga/F8_BRIEF.md): the gateway. One file, one part a unit: node tests/fpga-gw.mjs <fit | speed | regs | store | io | doors | classicx> (a part is added when it is built). Exit 77 when a needed tool is missing.
//
// fit (Node): tests/fpga-f8-fit.mjs against core/config.js's fitNewParts (2.1): the same device names in the same order, the pair's parts, the mapper's systemBanks, the register map as 2.2's table says it.
// regs (Verilator, F8 part 1): the register pair and the command hardware's registers on the board bench in BOOT_SKIP form (bs_banks = 5, commands.bin in bank 2 from page 8), the scenario gw-regs trace-compared with the JS F8 fit; the same
//   scenario with no banks must equal the stock machine's trace (nothing answers); planted faults, one per kind, each found at its row.
"use strict";
import { mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PARTS = ['fit', 'speed', 'regs', 'store', 'io', 'doors', 'classicx'];
const GROUP = process.argv[3];      // doors: a group of scenarios (a unit each, so that --jobs runs them side by side)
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
  const { createKeyboard } = await import('../core/keyboard.js');
  const p = f8Parts(commandRom, { sound: createSound(), keyboard: createKeyboard() }), ref = fitNewParts({ scld: createScld({ ramOf: () => null }), sound: createSound(), keyboard: createKeyboard(), storage: null, net: null, commandRom });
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
  const exp = (r) => (r === 0 ? 0x4C : r === 1 ? 1 : r === 4 ? 0x4C : r === 0x25 ? 1 : r === 0x8E || r === 0x8F ? 0xFF : r === 0x35 ? 5 : r === 0x36 ? 3 : r === 0x32 ? 0xFF : (r >= 0x10 && r <= 0x17) ? 0xFF : 0);
  let bad = [];
  for (let r = 0; r < 256; r++) { if (r === 2 || r === 3) continue; const v = reg(r); if (v !== exp(r)) bad.push('$' + r.toString(16) + '=' + v + ' (wanted ' + exp(r) + ')'); }
  out(0x27, 2); out(0x2F, 0x5A); if (reg(2) !== 0x5A || reg(3) !== 0xA5) bad.push('scratch');
  out(0x27, 0x27); if (inn(0x27) !== 0x27) bad.push('$27 read');
  if (bad.length) fail('the register map differs from 2.2: ' + bad.slice(0, 8).join(', ')); else console.log('the register map of the F8 fit reads as 2.2 says (256 registers, scratch, banks 5, version 3, $04 = $4C, new keys version 1, the second AY, $10-$17 = $FF)');
  if (inn(0x2F) === undefined) fail('read');
  // I4: the build refuses an EXROM that differs from stock's at the door places
  { const { exromProblems } = await import('../fpga/build/roms.mjs'), { EXROM_TAPE, EXROM_ARM } = await import('../core/command-hw.js');
    const ex = new Uint8Array(rd('ts2068-1.rom'));
    if (exromProblems(ex).length) fail('the stock EXROM is refused: ' + exromProblems(ex)[0]);
    let n = 0; for (const t of [EXROM_TAPE, EXROM_ARM]) for (const at of Object.keys(t)) { const d = ex.slice(); d[Number(at) + 1] ^= 0x40; if (exromProblems(d).length >= 1) n++; else fail('a damaged EXROM byte at $' + Number(at).toString(16) + ' is not refused'); }
    console.log('the build\'s EXROM check: stock accepted; a damaged byte at each of the ' + n + ' places refused'); }
  // I5: the door addresses typed in ts_doors.v equal core/command-hw.js's (a set-equality: every comparator constant is a door, patch or watch address of the JS table, and every one of those is compared)
  { const { readFileSync: rf } = await import('node:fs'); const ch = await import('../core/command-hw.js');
    const want = new Set(['TRAP', 'RETURN_DOOR', 'CHANNEL_OUT', 'CHANNEL_IN', 'CLOSE_DOOR', 'W_TAPE', 'R_TAPE', 'SLVM', 'NAME_COPY', 'NAME_DONE', 'SAVE_MESSAGE', 'SAVE_PAUSE', 'CAT_WORD', 'ERASE_WORD', 'OPEN_NOTE', 'OPEN_DOOR', 'OPEN_SKIP', 'ERROR_READ', 'NOT_A_WORD', 'WAS_A_WORD', 'FN_NOTE', 'FN_SKIP'].map((k) => { if (ch[k] === undefined) throw new Error('command-hw.js has no ' + k); return ch[k]; }));
    want.add(0x0D31); want.add(0x1A45); want.add((await import('../core/sound.js')).REPORT_PATH);      // the report: the second AY and $24                                          // start-up (doors.js STARTUP) and STATEMENT_START
    const text = rf(ROOT + 'fpga/rtl/board/ts_doors.v', 'utf8'), got = new Set([...text.matchAll(/\bh_([0-9a-f]{4}) = a == 16'h([0-9A-F]{4})/g)].map((m) => parseInt(m[2], 16)));
    for (const m of text.matchAll(/\bh_([0-9a-f]{4}) = a == 16'h([0-9A-F]{4})/g)) if (m[1].toUpperCase() !== m[2]) fail('ts_doors.v: ' + m[0] + ' (name and constant differ)');
    for (const t of [...text.matchAll(/\bt_([0-9a-f]{4}) = a == 16'h([0-9A-F]{4})/g)]) got.add(-1);
    const missing = [...want].filter((x) => !got.has(x)), extra = [...got].filter((x) => x >= 0 && !want.has(x) && x !== 0x001B && x !== 0x007B);
    if (missing.length || extra.length) fail('door addresses: in command-hw.js but not compared: ' + missing.map((x) => '$' + x.toString(16)) + '; compared but not in command-hw.js: ' + extra.map((x) => '$' + x.toString(16)));
    else console.log('door addresses: the ' + want.size + ' addresses of core/command-hw.js are the ones ts_doors.v compares (plus the two data-watch fetches $001B and $007B)');
    // planted: one address mistyped in a copy of the RTL
    const bad = text.replace("h_13cd = a == 16'h13CD", "h_13cd = a == 16'h13CE"), got2 = new Set([...bad.matchAll(/\bh_([0-9a-f]{4}) = a == 16'h([0-9A-F]{4})/g)].map((m) => parseInt(m[2], 16)));
    if ([...want].filter((x) => !got2.has(x)).length === 1) console.log('planted: $13CD typed as $13CE is found by the set-equality (kind unit)'); else fail('planted door address mistype not found'); }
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
  // $32 = $FF (LeapNext's "HOME over slot 1") after bank $FE (not there): the register reads $FF and slot 1 reads HOME, whatever the bank limit is. The HDL equals these results by the compare above
  { const { createScenario } = await import('../fpga/sim/trace/scenarios.mjs'); const m = createScenario('gw-regs'); for (let i = 0; i < 4; i++) m.runFrame();
    const home = rd('ts2068-0.rom'), at = 0xA000 + 132 + 10 + 7 * 11;      // two register passes of 66, 10 scratch reads, then 11 results a bank; $FF is the eighth
    const got = [...m.memory.ram.subarray(at, at + 9)], want = [0xFF, ...[0x2000, 0x2001, 0x2123, 0x27FF, 0x3000, 0x3D00, 0x3FFE, 0x3FFF].map((a) => home[a])];
    if (got.join() !== want.join()) fail('regs: $32 = $FF does not show HOME over slot 1: ' + got + ', wanted ' + want); else console.log('regs: $32 = $FF reads $FF and shows HOME over slot 1 (8 places)'); }
  // with bs_banks = 0 nothing of F8 answers: the same program on the stock machine (the same scenario written as stock: gw-regs-stock)
  expectMatch('regs: gw-regs-stock with no banks equals the stock machine', go(mach, 'regs-stock', 'gw-regs-stock', 4, []));
  // LeapNext's command banks (roms/leapnext-banks.bin, 7 banks) if present: $35, $32 and slot-1 reads equal the JS F8 fit given those banks
  if (existsSync(ROOT + 'roms/leapnext-banks.bin')) {
    const lnb = rd('leapnext-banks.bin'), lp = Buffer.alloc(0x10000 + lnb.length); lnb.copy(lp, 0x10000); writeFileSync(RUN + 'ln.b2', lp);
    expectMatch('regs: gw-regs-ln 4 frames, LeapNext\'s ' + (lnb.length / 8192) + ' command banks', go(mach, 'regs-ln', 'gw-regs-ln', 4, ['--banks', lnb.length / 8192, '--bank2', RUN + 'ln.b2']));
  } else console.log('regs: LeapNext\'s bank file is absent: that case NOT RUN');
  // F-223: at most 228 command banks. The board is told 255, with other bytes in bank-2 pages 236-251 (the cartridge's): only the limit keeps banks 228 and up shut, as the JS machine with 228 banks has them
  { const S = await import('../fpga/sim/trace/scenarios.mjs'), all = S.gwLimitBanks(S.GW_LIMIT + 16), lim = Buffer.alloc(0x10000 + all.length); Buffer.from(all.buffer).copy(lim, 0x10000);
    writeFileSync(RUN + 'limit.b2', lim); const opts = ['--banks', 255, '--bank2', RUN + 'limit.b2'];
    const m = S.createScenario('gw-limit'); m.runFrame();
    const want = S.GW_LIMIT_PICKS.flatMap((b) => [b, ...S.GW_LIMIT_AT.map((a) => (b < S.GW_LIMIT ? S.gwLimitByte(b, a - 0x2000) : 0xFF))]), got = [...m.memory.ram.subarray(0xA000, 0xA000 + want.length)];
    if (got.join() !== want.join()) fail('regs: gw-limit in the JS machine: ' + got + ', wanted ' + want);
    expectMatch('regs: gw-limit, 255 banks told: 227 shows, 228, 235 and 243 are shut as at 228 banks', go(mach, 'regs-limit', 'gw-limit', 1, opts));
    const p = go(await buildBoardMachine({ ram: 'sdram', plant: 'PLANT_GW_LIMIT' }), 'regs-plant_gw_limit', 'gw-limit', 1, opts);
    if (!p.result || exitCodeOf(p.result) !== 1 || p.result.kind !== 'din') fail('planted PLANT_GW_LIMIT was not found: ' + (p.result ? p.result.result + ' ' + p.result.kind : 'no result')); else console.log('planted PLANT_GW_LIMIT (no limit): found at row ' + p.result.row); }
  for (const [pl, kind, what, more] of PLANTS) {
    const r = go(pl ? plants[pl] : mach, 'regs-' + (pl || 'bankbyte').toLowerCase(), 'gw-regs', 4, [...banks, ...more]);
    const hit = r.result && exitCodeOf(r.result) !== 0 && (kind === null || r.result.kind === kind);
    console.log('planted ' + (pl || 'bank byte') + ' (' + what + '): ' + (hit ? 'found at row ' + r.result.row + ', kind ' + r.result.kind : 'NOT FOUND (' + (r.result ? r.result.result + ' ' + r.result.kind : 'no result') + ')'));
    if (!hit) fail('planted ' + (pl || 'bank byte') + ' was not found as kind ' + kind);
  }
}

if (part === 'store') {
  const { toolsOk } = await import('../fpga/sim/t80/lib.mjs');
  if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
  const { makeRoms } = await import('../fpga/build/roms.mjs'), { buildBoot } = await import('../fpga/build/boot.mjs');
  const { buildBoardMachine } = await import('../fpga/sim/board/machine_build.mjs');
  const { traceCached } = await import('../fpga/sim/trace/js-trace.mjs'), { compare, exitCodeOf } = await import('../fpga/sim/trace/compare.mjs');
  const { createScenario } = await import('../fpga/sim/trace/scenarios.mjs');
  makeRoms(); buildBoot();
  const RUN = ROOT + 'out/fpga/gw/run/'; mkdirSync(RUN, { recursive: true });
  const cmd = rd('commands.bin'), pages = Buffer.alloc(0x10000 + cmd.length); cmd.copy(pages, 0x10000); const b2 = RUN + 'cmd.b2'; writeFileSync(b2, pages);
  const mach = await buildBoardMachine({ ram: 'sdram' }), planted = await buildBoardMachine({ ram: 'sdram', plant: 'PLANT_GW_CLEAR254' });
  const FR = 3;
  const go = (bench, tag, scenario) => {
    const js = traceCached(scenario, FR, { stops: 'after' }), hdl = RUN + tag;
    const b = spawnSync(bench.exe, [js.prefix, hdl, '--replay', 'int', '--hdl-ports', 'F4,FF,odd', '--mach-edge', '0', '--banks', 5, '--bank2', b2, '--store-dump', hdl + '.store'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
    if (b.status !== 0) { fail(tag + ': the bench exited ' + b.status + ': ' + b.stdout.slice(-300) + b.stderr.slice(-300)); return null; }
    let result = null; try { result = compare(js.prefix, hdl); } catch (e) { fail(tag + ': the compare could not run: ' + e.message); }
    return { result, dump: readFileSync(hdl + '.store') };
  };
  // the JS side: the same scenario run for the same frames; the store read back through the pair (index 0, then 256 reads of $34)
  const jsStore = (scenario) => {
    const m = createScenario(scenario); for (let i = 0; i < FR; i++) m.runFrame();
    const bus = m.bus.cpuBus, out = [];
    bus.out(0x27, 0x33); bus.out(0x2F, 0); bus.out(0x27, 0x34); for (let i = 0; i < 256; i++) out.push(bus.in(0x2F));
    return out;
  };
  const w = go(mach, 'store-w', 'gw-store-w');
  if (w) {
    if (exitCodeOf(w.result) !== 0) fail('store-w: the compare did not match:\n' + w.result.text.split('\n').slice(0, 20).join('\n'));
    const hdlStore = [...w.dump.subarray(0, 256)], js = jsStore('gw-store-w');
    if (JSON.stringify(hdlStore) !== JSON.stringify(js)) fail('store-w: the HDL store differs from the JS store (first at byte ' + hdlStore.findIndex((v, i) => v !== js[i]) + ')');
    else if (hdlStore.every((v) => v === 0)) fail('store-w: the pattern is all zero: the write is not seen'); else console.log('store: 256 bytes written through $34 are in the HDL store (byte 0 in s0, 1-255 in the block RAM) as in the JS store; scratch ' + w.dump[258] + ', sel $' + w.dump[256].toString(16));
  }
  const n = go(mach, 'store-n', 'gw-store');
  if (n) {
    if (exitCodeOf(n.result) !== 0) fail('store-n: the compare did not match:\n' + n.result.text.split('\n').slice(0, 20).join('\n'));
    const hdlStore = [...n.dump.subarray(0, 256)], js = jsStore('gw-store');
    if (hdlStore.some((v) => v !== 0) || js.some((v) => v !== 0)) fail('store-n: after the start-up door the store is not all 0 (HDL: ' + hdlStore.filter((v) => v).length + ' bytes not 0, JS: ' + js.filter((v) => v).length + ')');
    else if (n.dump[256] !== 0 || n.dump[257] !== 0 || n.dump[258] !== 0) fail('store-n: sel/index/scratch not cleared: ' + [...n.dump.subarray(256, 259)]);
    else if (n.dump[259]) fail('store-n: a pair access while the store was being cleared (the no-access assertion)');
    else console.log('store: the fetch at $0D31 with HOME in chunk 0 clears all 256 bytes, sel, index and scratch (HDL and JS), and no pair access fell in the 256 clocks of the clear');
  }
  const f = go(mach, 'store-f4', 'gw-store-f4');
  if (f) {
    if (exitCodeOf(f.result) !== 0) fail('store-f4: the compare did not match:\n' + f.result.text.split('\n').slice(0, 20).join('\n'));
    const hdlStore = [...f.dump.subarray(0, 256)], js = jsStore('gw-store-f4');
    if (JSON.stringify(hdlStore) !== JSON.stringify(js) || hdlStore.every((v) => v === 0)) fail('store-f4: with $F4 = 1 the fetch at $0D31 must not clear (H0 false): HDL ' + hdlStore.filter((v) => v).length + ' bytes not 0, JS ' + js.filter((v) => v).length);
    else console.log('store: with $F4 = 1 the fetch at $0D31 is not a start-up (H0 false): the store keeps its 256 bytes on both sides');
  }
  const p = go(planted, 'store-p', 'gw-store');
  if (p) { const left = [...p.dump.subarray(0, 256)].map((v, i) => [i, v]).filter(([, v]) => v); if (left.length === 1 && left[0][0] === 255) console.log('planted PLANT_GW_CLEAR254 (the clear stops at 254): found, byte 255 is $' + left[0][1].toString(16) + ' after the door'); else fail('planted PLANT_GW_CLEAR254 not found: bytes left ' + JSON.stringify(left.slice(0, 5))); }
}

if (part === 'io') {
  const { toolsOk } = await import('../fpga/sim/t80/lib.mjs');
  if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
  const { makeRoms } = await import('../fpga/build/roms.mjs'), { buildBoot } = await import('../fpga/build/boot.mjs');
  const { buildBoardMachine } = await import('../fpga/sim/board/machine_build.mjs');
  const { traceCached } = await import('../fpga/sim/trace/js-trace.mjs'), { compare, exitCodeOf } = await import('../fpga/sim/trace/compare.mjs');
  makeRoms(); buildBoot();
  const RUN = ROOT + 'out/fpga/gw/run/'; mkdirSync(RUN, { recursive: true });
  const cmd = rd('commands.bin'), pages = Buffer.alloc(0x10000 + cmd.length); cmd.copy(pages, 0x10000); const b2 = RUN + 'cmd.b2'; writeFileSync(b2, pages);
  const mach = await buildBoardMachine({ ram: 'sdram' }), planted = await buildBoardMachine({ ram: 'sdram', plant: 'PLANT_GW_NOSNOOP' }), plantXy = await buildBoardMachine({ ram: 'sdram', plant: 'PLANT_GW_NOXY' });
  const go = (bench, tag) => {
    const js = traceCached('gw-io', 4, { stops: 'after' }), hdl = RUN + tag;
    const b = spawnSync(bench.exe, [js.prefix, hdl, '--replay', 'int', '--hdl-ports', 'F4,FF,odd', '--mach-edge', '0', '--banks', 5, '--bank2', b2], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
    if (b.status !== 0) { fail(tag + ': the bench exited ' + b.status + ': ' + b.stdout.slice(-300) + b.stderr.slice(-300)); return null; }
    try { return compare(js.prefix, hdl); } catch (e) { fail(tag + ': the compare could not run: ' + e.message); return null; }
  };
  const r = go(mach, 'io');
  if (r) { if (exitCodeOf(r) !== 0) fail('io: gw-io 4 frames did not match:\n' + r.text.split('\n').slice(0, 40).join('\n')); else console.log('io: gw-io 4 frames (OUT (n),A, IN A,(n), OUT (C),r, IN r,(C), IN (C), OUT (C),0, INI, IND, OUTI, OUTD, INIR, OTIR, OTDR on $2F, $27 and $FE with B or A in $40-$7F and outside it; DD D3, FD DB; CB D3, ED D3; OUT at $4026) equal to the JS F8 fit: ' + r.text.split('\n').find((l) => l.startsWith('MATCH')).slice(0, 160)); }
  const px = go(plantXy, 'io-px');
  if (px) { if (exitCodeOf(px) !== 0) console.log('planted PLANT_GW_NOXY (cb stays set after DD CB d op): found at row ' + px.row + ', kind ' + px.kind); else fail('planted PLANT_GW_NOXY not found'); }
  const p = go(planted, 'io-p');
  if (p) { if (exitCodeOf(p) !== 0 && p.kind === 'stop') console.log('planted PLANT_GW_NOSNOOP (the snoop off): found at row ' + p.row + ', kind ' + p.kind); else fail('planted PLANT_GW_NOSNOOP not found as kind stop (' + p.result + ' ' + p.kind + ')'); }
}

if (part === 'doors') {
  const { toolsOk } = await import('../fpga/sim/t80/lib.mjs');
  if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
  const { makeRoms } = await import('../fpga/build/roms.mjs'), { buildBoot } = await import('../fpga/build/boot.mjs');
  const { buildBoardMachine } = await import('../fpga/sim/board/machine_build.mjs');
  const { traceCached } = await import('../fpga/sim/trace/js-trace.mjs'), { compare, exitCodeOf } = await import('../fpga/sim/trace/compare.mjs');
  const { GW_DOORS } = await import('../fpga/sim/trace/scenarios.mjs');
  const DIRECT = ['im2', 'im2-off', 'ret', 'ret3', 'ret6', 'ret-f4', 'home', 'leave', 'leave31', 'tape', 'tape-b', 'tape-f4', 'tape-ff'];
  const SCEN = (id) => (DIRECT.includes(id) ? { name: 'gw-' + id, frames: 2 } : { name: 'gw-door:' + id, frames: GW_DOORS[id].frames });
  makeRoms(); buildBoot();
  const RUN = ROOT + 'out/fpga/gw/run/'; mkdirSync(RUN, { recursive: true });
  const cmd = rd('commands.bin'), pages = Buffer.alloc(0x10000 + cmd.length); cmd.copy(pages, 0x10000); const b2 = RUN + 'cmd.b2'; writeFileSync(b2, pages);
  const PLANTS = [['PLANT_GW_RET_LATE', 'ret', 'the $3D00 door decided one row late'], ['PLANT_GW_HOMEIN', 'home', 'homeIn ignoring cmd_on'], ['PLANT_GW_PATCH3', 'fill', 'the patch\'s third byte wrong'],
    ['PLANT_GW_LEAVE', 'leave', 'leave_err does not restore sel'], ['PLANT_GW_IM2', 'im2', 'im2_hide never set'], ['PLANT_GW_ARM', 'tape-C', 'the arming letter compare off by one case (upper case does not arm)'], ['PLANT_GW_ATSIGN', 'fn', 'atSign taken from the fetch\'s own byte']];
  console.log('doors: not in F8 (decided at the mid review): cartridge and memory-slot terms of the door table (no cartridge in the HDL; slots are F9); a set with its own EXROM never opens the tape doors (D-F8-2); the interrupt between two name-copy steps (no storage part: a c: SAVE ends in J; becomes a test with a storage part). The typed doors start from a JS-booted machine (a warm start, as prog:); the cold boot with banks 5 and *FILL 40 typed is part 4(b)');
  const GROUPS = { fill: ['fill', 'fill-f4', 'fill-b3', 'fill-err', 'fill-shown', 'put'], words: ['cat', 'erase', 'cat2', 'era2', 'cat-0', 'cat-b3', 'close', 'fn', 'open0', 'open1', 'open2'],
    tape: ['tape-c', 'tape-t', 'tape-m', 'tape-w', 'tape-n', 'tape-C', 'tape-x', 'tape-1'], direct: DIRECT, plants: [] };
  if (GROUP && !GROUPS[GROUP]) { console.error('doors group: ' + Object.keys(GROUPS).join(' | ')); process.exit(2); }
  const only = process.env.GW_DOORS ? process.env.GW_DOORS.split(',') : GROUP ? GROUPS[GROUP] : [...Object.keys(GW_DOORS), ...DIRECT];
  const mach = await buildBoardMachine({ ram: 'sdram' });
  const plants = {}; for (const [pl] of PLANTS) if (process.env.GW_PLANTS ? process.env.GW_PLANTS.split(',').includes(pl) : (!process.env.GW_DOORS && (!GROUP || GROUP === 'plants'))) plants[pl] = await buildBoardMachine({ ram: 'sdram', plant: pl });
  const { spawn } = await import('node:child_process');
  const run1 = (exe, args) => new Promise((res) => { const c = spawn(exe, args, { cwd: ROOT }); let o = ''; c.stdout.on('data', (x) => { o += x; if (o.length > 4000) o = o.slice(-2000); }); c.stderr.on('data', (x) => { o += x; if (o.length > 4000) o = o.slice(-2000); }); c.on('close', (st) => res({ status: st, out: o })); });
  const go = async (bench, tag, id) => {
    const sc = SCEN(id), d = GW_DOORS[id] ?? {}, js = traceCached(sc.name, sc.frames, { stops: 'after' }), hdl = RUN + tag;
    const b = await run1(bench.exe, [js.prefix, hdl, '--replay', 'int', '--hdl-ports', 'F4,FF,odd', '--mach-edge', '0', '--banks', d.banks ?? 5, '--bank2', b2]);
    if (b.status !== 0) { fail(tag + ': the bench exited ' + b.status + ': ' + b.out.slice(-300)); return null; }
    try { return compare(js.prefix, hdl); } catch (e) { fail(tag + ': the compare could not run: ' + e.message); return null; }
  };
  const JOBS = +(process.env.GW_JOBS ?? 3);
  const pool = async (items, fn) => { const out = new Array(items.length); let next = 0; await Promise.all(Array.from({ length: JOBS }, async () => { for (;;) { const i = next++; if (i >= items.length) return; out[i] = await fn(items[i]); } })); return out; };
  const wantPlants = process.env.GW_PLANTS ? process.env.GW_PLANTS.split(',') : (process.env.GW_DOORS || (GROUP && GROUP !== 'plants')) ? [] : PLANTS.map((x) => x[0]);
  const traces = [...only.map((id) => ['base', id]), ...PLANTS.filter((x) => wantPlants.includes(x[0])).map(([pl, id]) => [pl, id])];
  for (const [k, id] of traces) { const sc = SCEN(id); traceCached(sc.name, sc.frames, { stops: 'after' }); }      // the JS traces first, one at a time (they share files)
  const res = await pool(traces, ([k, id]) => go(k === 'base' ? mach : plants[k], k === 'base' ? 'door-' + id : 'door-' + k.toLowerCase(), id));
  traces.forEach(([k, id], i) => {
    const r = res[i]; if (!r) return;
    if (k === 'base') { if (exitCodeOf(r) !== 0) fail('doors: ' + SCEN(id).name + ' did not match:\n' + r.text.split('\n').slice(0, 40).join('\n')); else console.log('doors: ' + SCEN(id).name + ' (' + SCEN(id).frames + ' frames) equal to the JS F8 fit: ' + r.text.split('\n').find((l) => l.startsWith('MATCH')).slice(0, 120)); }
    else { const what = PLANTS.find((x) => x[0] === k)[2]; if (exitCodeOf(r) !== 0 && r.kind === 'din') console.log('planted ' + k + ' (' + what + ', ' + SCEN(id).name + '): found at row ' + r.row + ', kind ' + r.kind); else fail('planted ' + k + ' not found as kind din (' + r.result + ' ' + r.kind + ')'); }
  });
}

if (part === 'classicx') {
  const { toolsOk } = await import('../fpga/sim/t80/lib.mjs');
  if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
  const { makeRoms } = await import('../fpga/build/roms.mjs'), { buildBoot } = await import('../fpga/build/boot.mjs');
  const { buildBoardMachine } = await import('../fpga/sim/board/machine_build.mjs');
  const { traceCached } = await import('../fpga/sim/trace/js-trace.mjs'), { compare, exitCodeOf } = await import('../fpga/sim/trace/compare.mjs');
  const { PROGRAMS } = await import('./programs/manifest.mjs'), { pathOf } = await import('./programs/files.mjs');
  makeRoms(); buildBoot();
  const e = PROGRAMS.find((p) => p.id === 'androids');
  if (!e || !existsSync(pathOf(e))) { console.log('NOT RUN: program files missing (androids): node tests/programs/fetch.mjs'); process.exit(77); }
  const RUN = ROOT + 'out/fpga/gw/run/'; mkdirSync(RUN, { recursive: true });
  const cmd = rd('commands.bin'), pages = Buffer.alloc(0x10000 + cmd.length); cmd.copy(pages, 0x10000); const b2 = RUN + 'cmd.b2'; writeFileSync(b2, pages);
  const mach = await buildBoardMachine({ ram: 'sdram' });
  // androids 150 frames from its snapshot (with the pictures), int-mix 20 frames, the boot of 300+ frames from power-on with `*FILL 40` typed: banks 5, the HDL against the JS F8 fit (int-mix: against the stock JS machine: nothing of F8 answers)
  const cases = [['androids', 'gw-prog:androids', 150, true, 'androids 150 frames from its snapshot, banks 5, rows and pictures'], ['im20', 'int-mix', 20, false, 'int-mix 20 frames, banks 5 (equal to the stock JS trace: nothing answers)'],
    ['bootfill', 'gw-boot-fill', 380, true, 'power-on, boot with banks 5, ENTER and `*FILL 40` typed, the statement run: 380 frames, rows and pictures']];
  for (const [tag, scen, frames, pic, what] of cases) {
    const js = traceCached(scen, frames, pic ? { stops: 'after', frames: true } : { stops: 'after' }), hdl = RUN + 'cx-' + tag;
    const b = spawnSync(mach.exe, [js.prefix, hdl, '--replay', 'stop,int', '--hdl-ports', 'F4,FF,odd', '--mach-edge', '0', '--banks', 5, '--bank2', b2, ...(pic ? ['--frames'] : [])], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
    if (b.status !== 0) { fail(tag + ': the bench exited ' + b.status + ': ' + b.stdout.slice(-300) + b.stderr.slice(-300)); continue; }
    let r; try { r = compare(js.prefix, hdl); } catch (x) { fail(tag + ': the compare could not run: ' + x.message); continue; }
    if (tag === 'bootfill' && exitCodeOf(r) === 3 && /KNOWN STOP K1/.test(r.text) && r.frame >= 250) {
      // the first key press of the typed line reaches the ROM's BIT 7,(HL) after a RET: JS and T80 differ in WZ there (K1, F3's known stop, documented: no program sees it), so the compare ends there, equal up to that row
      console.log('classicx: ' + what + ': the whole power-on boot with banks 5 is equal up to row ' + r.row + ' (frame ' + r.frame + '), where the typed keys reach a K1 known stop (BIT 7,(HL) after a RET: T80 WZ); the typed *FILL 40 is compared by the warm starts of fpga-gw-doors-fill');
      for (const x of ['rows', 'ins', 'frames', 'ram', 'ramend', 'inputs', 'audio']) rmSync(hdl + '.' + x, { force: true });
      continue;
    }
    if (exitCodeOf(r) !== 0) { fail(tag + ': ' + what + ' did not match:\n' + r.text.split('\n').slice(0, 40).join('\n')); continue; }
    let pics = '';
    if (pic) { const f = spawnSync('node', [ROOT + 'fpga/sim/trace/frames.mjs', js.prefix, hdl], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 }); if (f.status !== 0) { fail(tag + ': the pictures differ (files kept ' + hdl + '*):\n' + (f.stdout + f.stderr).split('\n').slice(0, 20).join('\n')); continue; } pics = '; pictures ' + f.stdout.trim().split('\n')[0]; }
    console.log('classicx: ' + what + ': ' + r.text.split('\n').find((l) => l.startsWith('MATCH')).slice(0, 150) + pics);
    for (const x of ['rows', 'ins', 'frames', 'ram', 'ramend', 'inputs', 'audio']) rmSync(hdl + '.' + x, { force: true });
  }
}

if (part === 'speed') {
  // F8 4.5: the JS F8 fit running demos/gateway.tap (its last page: PAUSE 1, then 500 `*FILL 40` statements timed by FRAMES, in a FOR loop of separate lines). PAUSE 1 makes the program resume right after a
  // frame interrupt, so the board and the simulator run the same T-states at the same video phase. The figure the board must print exactly (brief check 9); also T-states per statement for the note.
  const { machine } = await import('./fpga-f8-fit.mjs'), { run, text, release } = await import('./commands-lib.mjs'), { programTape } = await import('../demos/basic-tape.mjs');
  const tap = programTape({ file: 'gateway', name: 'gateway', code: false }), m = machine('classic-f8'); run(m, 200);
  const err = m.tape.insert(tap); if (err) throw new Error(err);
  const press = (...keys) => { for (const [r, b] of keys) m.keyboard.matrix[r] &= ~(1 << b); run(m, 6); release(m); run(m, 6); };
  press([6, 3]); press([7, 1], [5, 0]); press([7, 1], [5, 0]); press([6, 0]);       // LOAD "" ENTER
  let shown = null;
  for (let i = 0; i < 60 && shown === null; i++) { run(m, 100); const mm = /(\d+) fills took (\d+) frames/.exec(text(m)); if (mm) shown = Number(mm[2]); }
  if (shown === null) fail('the demo printed no frame count: ' + text(m)); else {
    const T = 69888; console.log('speed: the demo\'s 500 *FILL 40 statements take ' + shown + ' frames on the JS F8 fit (' + (shown * T / 500).toFixed(0) + ' T-states a statement with its loop lines, ' + (shown * 20 / 500).toFixed(1) + ' ms each): the figure the board must print exactly (check 9)');
    if (shown < 10 || shown > 5000) fail('implausible figure ' + shown); }
}
if (false) { console.log('part ' + part + ' is not built yet'); process.exit(77); }
console.log(part + ' ' + Math.round((Date.now() - t0) / 1000) + ' s');
console.log(failed ? 'FAILED: ' + failed : 'PASS');
process.exit(failed ? 1 : 0);
