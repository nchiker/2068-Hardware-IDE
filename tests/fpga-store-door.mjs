// Storage S2 (fpga/STORAGE_BRIEF.md 13.2), ours, MIT. The program must not notice a visit. The board machine bench runs a scene with visits of the stub storage program (fpga/store/stub.asm: it spoils every register
// of both sets and takes a different time each visit) forced at pseudo-random instruction starts (and at given addresses); the JS machine runs the same scene with the same ticks added at the same places
// (js-trace.mjs opts.visits). Every row must be equal: pins, data, registers, flags, R, the interrupts, memory, and the RAM at the end. The only differences allowed are those the brief knows of (ST6): the
// hidden WZ register and Q in the records after a visit, until they are equal again, and in the first record after a visit the Z80's own EI bit (the hardware keeps EI's one-instruction delay instead; counted and printed).
// Each visit is checked too: at most 5,000 ticks, the stub's own visit counter one more than the visit before, and no contention stop in the hidden map. A scene without forced visits reads the registers as a
// 2068 program does (OUT ($27), port $2F).
//   node tests/fpga-store-door.mjs            the scenes at 1x, 2x, 4x and 8x
//   node tests/fpga-store-door.mjs plants     each planted fault is found
// Not covered here: a reset in a visit, boot port $C5 in a visit (the bench without ts_romctl), 300 frames at once. Exit 77 when a needed tool is missing.
"use strict";
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), RUN = ROOT + 'out/fpga/store/door/';
const part = process.argv[2] ?? 'scenes';
if (!['scenes', 'plants', 'one'].includes(part)) { console.error('usage: node tests/fpga-store-door.mjs [plants | one SCENE FRAMES EVERY SPEED]'); process.exit(2); }
const { toolsOk } = await import('../fpga/sim/t80/lib.mjs');
if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
let failed = 0; const fail = (m) => { failed++; console.log('FAIL: ' + m); };
const t0 = Date.now();
const { buildBoardMachine } = await import('../fpga/sim/board/machine_build.mjs');
const { trace } = await import('../fpga/sim/trace/js-trace.mjs');
const { compare, exitCodeOf } = await import('../fpga/sim/trace/compare.mjs');
const F = await import('../fpga/sim/trace/format.mjs');
const { buildStore, STUB_ASM } = await import('../fpga/build/store.mjs');
mkdirSync(RUN, { recursive: true });

// bank 2: the command banks at $10000 (as the other scenes), the storage program at $1F8000 (pages 252-255)
const bank2 = (name, defines) => {
  const stub = buildStore({ source: STUB_ASM, name, defines }).bin, cmd = readFileSync(ROOT + 'roms/commands.bin'), b = Buffer.alloc(0x1F8000 + stub.length);
  cmd.copy(b, 0x10000); stub.copy(b, 0x1F8000);
  const f = RUN + name + '.b2'; writeFileSync(f, b); return f;
};

// WZ and Q: a visit leaves WZ = the return address and Q = 0. From each visit on, the HDL record takes JS's WZ and Q until they agree of themselves. EI: a visit right after EI spends the Z80's own bit, so in
// the first record after a visit (only) a bit JS has and the HDL has not is taken from JS.
function maskRecords(jsPrefix, hdlPrefix, visitRows) {
  const J = readFileSync(jsPrefix + '.ins'), path = hdlPrefix + '.ins', H = readFileSync(path), head = F.HEADER_BYTES, R = F.REC_BYTES;
  const rowOf = (b, i) => b.readUInt32LE(head + i * R), n = Math.min((J.length - head) / R, (H.length - head) / R);
  let v = 0, open = false, first = false, masked = 0, ei = 0;
  for (let i = 0; i < n; i++) {
    while (v < visitRows.length && visitRows[v] <= rowOf(H, i)) { open = true; first = true; v++; }
    if (!open) continue;
    const o = head + i * R;
    if (rowOf(J, i) !== rowOf(H, i)) break;
    if (first && (J[o + 5] & 0x10) && !(H[o + 5] & 0x10)) { H[o + 5] |= 0x10; ei++; }
    first = false;
    const wzDiff = H.readUInt16LE(o + 30) !== J.readUInt16LE(o + 30), qDiff = ((H[o + 5] ^ J[o + 5]) & 0x20) !== 0;
    if (!wzDiff && !qDiff) { open = false; continue; }
    J.copy(H, o + 30, o + 30, o + 32); H[o + 5] = (H[o + 5] & ~0x20) | (J[o + 5] & 0x20); masked++;
  }
  writeFileSync(path, H);
  return { masked, ei };
}

const readPairs = (f) => new Map(readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => l.split(' ').map(Number)));
// one scene at speed n with visits about every 'every' instruction starts
// hw: the board's options for the scene's machine: the F9 scenes have the pair, memory and DMA; the stock scenes no command banks (no pair, no doors); the gw scenes banks and no more
const F9_HW = ['--banks', '5', '--mem', '1', '--dma', '1'], STOCK_HW = ['--banks', '0'], GW_HW = ['--banks', '5'];
const PORTS = 'F4,FF,odd,even';      // every IN is answered by the HDL: with 'odd' alone an even port took the JS row's byte of the same tick, which is another instruction's after a visit
const LONGEST = 5000;              // ticks: more than the stub's longest visit
const DOORS = '0008,0038,0055,0068,086B,0898,0D31,13CD,146E,1A45,1A73,25C8,25D4,2000,2009';
function run(bench, b2, { scene, frames, speed = 1, every = 200, seed = 1, at = null, req = false, hw = F9_HW }, tag) {
  const name = speed === 1 ? scene : scene + '@' + speed, out = RUN + tag;
  const opts = { stops: 'after', ticks: true };
  let js = out + '-plain'; trace(name, frames, js, opts);
  for (let round = 0; round < 4; round++) {
    const args = [js, out, '--hdl-ports', PORTS, '--mach-edge', '0', ...hw, '--bank2', b2, '--speed', String(speed), '--stor', '--visit-every', String(every), '--visit-seed', String(seed), ...(at ? ['--visit-at', at] : []), ...(req ? ['--visit-req'] : [])];
    const b = spawnSync(bench.exe, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26, timeout: 900000 });
    if (b.status !== 0) return { ok: false, visits: 0, text: 'the bench exited ' + b.status + ': ' + (b.stdout + b.stderr).slice(-400) };
    const m = /^VISITS (\d+) max (\d+) total (\d+)/m.exec(b.stdout); if (!m) return { ok: false, visits: 0, text: 'no VISITS line' };
    const c = /^VISCHECK bad (\d+) cont (\d+) at (\S+)/m.exec(b.stdout); if (!c) return { ok: false, visits: 0, text: 'no VISCHECK line' };
    const wrong = (+c[1] ? '\n' + c[1] + ' visits without one step of the stub' : '') + (+c[2] ? '\n' + c[2] + ' ticks of contention stops in the hidden map' : '') + (+m[2] > LONGEST ? '\na visit of ' + m[2] + ' ticks' : '');
    if (part === 'one') console.log('round ' + round + ': ' + (b.stdout.split('\n').find((l) => l.startsWith('VISITS')) ?? ''));
    const visits = readPairs(out + '.visits'), waits = readPairs(out + '.waits');
    const ref = out + '-js';
    let t;
    try { t = trace(name, frames, ref, { ...opts, visits, waits }); }
    catch (e) { return { ok: false, visits: visits.size, text: 'the JS writer: ' + e.message }; }
    const masked = maskRecords(ref, out, [...visits.keys()]);
    const r = compare(ref, out);
    const ok = !wrong && exitCodeOf(r) === 0 && t.visitsUsed === visits.size && t.waitsUsed === waits.size;
    const text = wrong.slice(1) + (wrong ? '\n' : '') + r.text.split('\n').slice(0, 30).join('\n') + (t.visitsUsed !== visits.size ? '\nJS used ' + t.visitsUsed + ' of ' + visits.size + ' visits' : '') + (t.waitsUsed !== waits.size ? '\nJS used ' + t.waitsUsed + ' of ' + waits.size + ' waits' : '');
    if (ok || round === 3 || wrong) return { ok, visits: visits.size, longest: +m[2], masked: masked.masked, ei: masked.ei, at: c[3], waits: waits.size, rows: t.rows, text };
    js = ref;      // the bench takes its inputs and length from the JS rows: once more with the rows that have the visits
  }
}

const b2 = bank2('STUB', []);
const must = (bench, what, min, tag) => {
  const x = run(bench, b2, what, tag), label = what.scene + ' at ' + (what.speed ?? 1) + 'x' + (what.req ? ', a visit at each request' : '') + (what.at ? ', visits at door addresses' : '');
  console.log(label + ': ' + (x.ok ? 'equal' : 'DIFFERENT') + ', ' + x.visits + ' visits (longest ' + x.longest + ' ticks), ' + x.masked + ' records with WZ or Q taken from JS, ' + x.ei + ' with the EI bit, ' + (what.at ? 'forced at ' + x.at + ', ' : '') + x.waits + ' memory waits, ' + Math.round((Date.now() - t0) / 1000) + ' s');
  if (!x.ok) fail(label + ':\n' + x.text); else if (x.visits < min) fail(label + ': only ' + x.visits + ' visits, ' + min + ' wanted');
};

// The registers from a 2068 program (scenarios-store.mjs store-regs): the answers in the board's RAM at $A000 up
const REGS = [0xD1, 0x01, 0x08, 0xFF, 0xFF, 0xFF, 0xFF, 0x5A], REGS_WHAT = '$04 $C0 $C8 through the pair, ports $C0 $C1 $C2 $C8, the end mark';
function regsScene(bench, speed) {
  const tag = RUN + 'regs-' + speed, js = tag + '-js', name = speed === 1 ? 'store-regs' : 'store-regs@' + speed;
  trace(name, 2, js, { stops: 'after', ticks: true });
  const b = spawnSync(bench.exe, [js, tag, '--hdl-ports', PORTS, '--mach-edge', '0', ...F9_HW, '--bank2', b2, '--speed', String(speed), '--stor', '--visit-every', '0'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26, timeout: 900000 });
  const label = 'store-regs at ' + speed + 'x';
  if (b.status !== 0) return fail(label + ': the bench exited ' + b.status + ': ' + (b.stdout + b.stderr).slice(-400));
  const m = /^VISITS (\d+)/m.exec(b.stdout), ram = readFileSync(tag + '.ramend'), got = [...ram.subarray(ram.length - 49152 + 0x6000, ram.length - 49152 + 0x6000 + REGS.length)];
  const hex = (a) => a.map((x) => x.toString(16).toUpperCase().padStart(2, '0')).join(' ');
  console.log(label + ': ' + hex(got) + ', ' + m?.[1] + ' visits');
  if (hex(got) !== hex(REGS)) fail(label + ': ' + REGS_WHAT + ' read ' + hex(got) + ', not ' + hex(REGS));
  if (+m?.[1] !== 1) fail(label + ': ' + m?.[1] + ' visits, one wanted (the command)');
}

if (part === 'one') {
  const bench = await buildBoardMachine({ ram: 'sdram', log: console.log });
  const [scene = 'store-mix', frames = '2', every = '150', speed = '1'] = process.argv.slice(3);
  must(bench, { scene, frames: +frames, every: +every, speed: +speed, seed: 1, hw: scene.startsWith('gw-') ? GW_HW : scene === 'store-mix' ? F9_HW : STOCK_HW }, 1, 'one');
} else if (part === 'scenes') {
  const bench = await buildBoardMachine({ ram: 'sdram', log: console.log });
  for (const speed of [1, 2, 4, 8]) must(bench, { scene: 'store-mix', frames: 12, speed, every: 40, seed: speed }, 30, 'mix-' + speed);
  for (const speed of [1, 4]) must(bench, { scene: 'int-mix', frames: 10, speed, every: 120 * speed, seed: 7, hw: STOCK_HW }, 20, 'intmix-' + speed);
  must(bench, { scene: 'boot', frames: 8, every: 4000, seed: 3, hw: STOCK_HW }, 5, 'boot-1');
  // the slow door's ranges under visits (the ROM's beeper, from the top speed)
  must(bench, { scene: 'f10-beep', frames: 8, speed: 4, every: 25, seed: 9 }, 20, 'beep-4');
  for (const scene of ['gw-ret', 'gw-home']) must(bench, { scene, frames: 6, every: 25, seed: 11, hw: GW_HW }, 20, scene);
  // a visit while the frame request is up
  must(bench, { scene: 'store-mix', frames: 12, speed: 4, every: 0, req: true }, 4, 'mix-req');
  must(bench, { scene: 'gw-ret', frames: 6, every: 0, req: true, hw: GW_HW }, 3, 'ret-req');
  // on every door address the scene reaches ('forced at' lists them)
  for (const scene of ['gw-ret', 'gw-home', 'gw-tape']) must(bench, { scene, frames: 6, every: 0, at: DOORS, hw: GW_HW }, 1, scene + '-doors');
  for (const speed of [1, 8]) regsScene(bench, speed);
} else {
  // each planted fault with the scene that must find it
  const MIX = { scene: 'store-mix', frames: 8, speed: 1, every: 20, seed: 5 };
  const INTS = { scene: 'int-mix', frames: 10, every: 40, seed: 7, hw: STOCK_HW };
  const RET = { scene: 'gw-ret', frames: 6, every: 25, seed: 11, hw: GW_HW };
  const PLANTS = [['PLANT_ST_PFX', MIX], ['PLANT_ST_HALT', MIX], ['PLANT_ST_PFXHALT', { ...MIX, at: '9201' }], ['PLANT_ST_NOINTMASK', INTS], ['PLANT_ST_IRQRUN', { scene: 'f10-beep', frames: 8, speed: 4, every: 25, seed: 9 }],
    ['PLANT_ST_VTAIL', RET], ['PLANT_ST_INTEARLY', INTS], ['PLANT_ST_STRADDLE', { ...RET, every: 0, req: true }], ['PLANT_ST_VISLATE', MIX], ['PLANT_ST_MASKVIS', MIX],
    ['PLANT_ST_DOORPAT', { ...RET, every: 0, at: DOORS }], ['PLANT_ST_CONT', MIX], ['PLANT_ST_WRLOW', MIX], ['PLANT_ST_R', MIX]];
  for (const [plant, what] of PLANTS) {
    const asm = plant === 'PLANT_ST_R', bench = await buildBoardMachine({ ram: 'sdram', plant: asm ? '' : plant });
    const image = asm ? bank2('STUB-R', [plant]) : b2;
    const x = run(bench, image, what, plant.toLowerCase());
    console.log(plant + ': ' + (x.ok ? 'NOT FOUND' : 'found') + ' (' + x.visits + ' visits): ' + x.text.split('\n')[0]);
    if (x.ok) fail(plant + ' was not found');
  }
}
console.log((failed ? failed + ' failed' : '0 failed') + ' in ' + Math.round((Date.now() - t0) / 1000) + ' s');
process.exit(failed ? 1 : 0);
