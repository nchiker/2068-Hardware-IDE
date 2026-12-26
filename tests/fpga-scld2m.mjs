// Connected stage C4 (fpga/SCLD2_CONNECT_BRIEF.md 7, F-153 to F-155), ours, MIT. The SCLD 2 joined to the machine, on the board bench (fpga/sim/board, built with SCLD2_SIM) running the Z80 programs of
// fpga/sim/trace/scenarios-scld2.mjs, against core/scld2.js on the F9 fit: the results in RAM, the 512K of video memory and the palette (results, not timing: SC1, SC4). One part a unit:
//   node tests/fpga-scld2m.mjs join     the C2 script run by the CPU through $27/$2F (modes 4, 1, 0), video memory through slot 5, the gateway's registers, a $55 read held while the engine works
//   node tests/fpga-scld2m.mjs plants   planted GWSEL, DOORRST (NEW reloads the palette), WAITEDGE, each found; the clean build passes
//   node tests/fpga-scld2m.mjs dma      F-154: (a) DMA to added memory in mode 4 with the engine filling: memory equal, 0 late lines, the extension printed; (b) mode 2 and (c) mode 0: the DMA's hold as without
//                                       the engine, no extension; planted DMAWANT: late lines in (a)
//   node tests/fpga-scld2m.mjs dmavid   R3b: DMA to and from video memory (place 2) in modes 0, 4 and 6 and at 8x: memory and results equal, the program's goes wait for the engine; planted DMAFREE (no wait) is found
//   node tests/fpga-scld2m.mjs short   short goes (16, 40, 128 bytes) in modes 1-4 swept over the picture, the last target byte read straight after each go; mode-4 goes of 4,096 bytes into display RAM with no late line;
//                                       planted MVHOLD4 (the old hold gate)
//   node tests/fpga-scld2m.mjs demo-connect   C5: demos/scld2-connect.tap's code, SPACE pressed: its pictures, video memory, palette and the answers screen (CRC line) equal to JS
//   node tests/fpga-scld2m.mjs demo-colours   C5: the same for demos/scld2-colours.tap (modes 2 and 1, slot 5), a picture after each key
//   node tests/fpga-scld2m.mjs demo-flip      R1: demos/scld2-flip.tap the same way, on video memory filled with other bytes (both pictures: the demo clears what it shows)
//   node tests/fpga-scld2m.mjs demo-modes   R3b: demos/scld2-modes.tap (modes 3-6, SPACE for the next): each mode's picture, both monitor lines, equal to JS
//   node tests/fpga-scld2m.mjs speed    F-155: the same commands in mode 0 at 2x and 4x with the CPU polling $52 (a command there is refused: in mode 0 the engine never runs), and an SCLD 2 mode at the 4x setting runs at 4x (W1, F-181)
// Exit 77 when a needed tool is missing.
"use strict";
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), RUN = ROOT + 'out/fpga/scld2m/run/';
const PARTS = ['join', 'plants', 'dmavid', 'dma', 'short', 'speed', 'demo-modes', 'demo-connect', 'demo-colours', 'demo-flip'], part = process.argv[2];
if (!PARTS.includes(part)) { console.error('usage: node tests/fpga-scld2m.mjs <' + PARTS.join('|') + '>'); process.exit(2); }
const { toolsOk } = await import('../fpga/sim/t80/lib.mjs');
if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
let failed = 0; const fail = (m) => { failed++; console.log('FAIL: ' + m); };
const t0 = Date.now();
const uc = spawnSync('node', ['fpga/ucasm.mjs'], { cwd: ROOT, encoding: 'utf8' }); if (uc.status !== 0) { console.log(uc.stdout + uc.stderr); process.exit(1); }
const { makeRoms } = await import('../fpga/build/roms.mjs'), { buildBoot } = await import('../fpga/build/boot.mjs');
const { SLOT_RATE } = await import('../core/scld2.js');
const { buildBoardMachine } = await import('../fpga/sim/board/machine_build.mjs');
const { traceCached } = await import('../fpga/sim/trace/js-trace.mjs');
const S = await import('../fpga/sim/trace/scenarios-scld2.mjs');
makeRoms(); buildBoot(); mkdirSync(RUN, { recursive: true });
const cmd = readFileSync(ROOT + 'roms/commands.bin'), pages = Buffer.alloc(0x10000 + cmd.length); cmd.copy(pages, 0x10000); const b2 = RUN + 'cmd-' + part + '.b2'; writeFileSync(b2, pages);

// R1: video memory filled with the bench's pattern (--sc-fill), for a demo whose pictures must not count on clean memory
const fillVideo = (m) => { const r = m.added.video.ram; for (let a = 0; a < r.length; a++) r[a] = (a * 7 + (a >> 9) + 0x5A) & 255; return m; };
const benchOf = (plant = '') => buildBoardMachine({ ram: 'sdram', scld2: true, plant });
// one run of a program on a bench: the RAM at the end (from $4000), video memory, palette and the printed figures
function run(bench, name, frames, extra = [], tag = name) {
  const js = traceCached('sc4-' + name, frames, { stops: 'after' }), out = RUN + tag;
  const b = spawnSync(bench.exe, [js.prefix, out, '--replay', 'none', '--hdl-ports', 'F4,FF,odd', '--mach-edge', '0', '--banks', 5, '--bank2', b2, '--mem', 1, '--dma', 1, '--sc-dump', out + '.sc', '--no-regs', ...extra].map(String), { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
  if (b.status !== 0) throw new Error(tag + ': the bench exited ' + b.status + ': ' + b.stdout.slice(-300) + b.stderr.slice(-300));
  const dump = readFileSync(out + '.sc'), ramFile = readFileSync(out + '.ramend'), ram = ramFile.subarray(ramFile.length - 49152);
  const num = (re) => { const m = re.exec(b.stdout); if (!m) throw new Error(tag + ': the bench did not print ' + re); return m.slice(1).map(Number); };
  const [late] = num(/^SCLD late (\d+)/m), [dma, wait, ext] = num(/^SCHOLD dma (\d+) wait (\d+) ext (\d+)/m), [mvLate, mvBad] = num(/MVFLAGS late (\d+) bad (\d+)/);
  const runs = [...b.stdout.matchAll(/^SCRUN (\d+) (\d+) mode (\d+) eff (\d+)/gm)].map((m) => ({ at: +m[1], len: +m[2], mode: +m[3], eff: +m[4] }));
  const [effMax] = num(/^SCEFF (\d+)/m);
  const load = +([...b.stdout.matchAll(/^LOAD (\d+) a line/gm)].pop()?.[1] ?? 0);      // BENCH_LOAD: the jobs a line the port served
  return { load, effMax, ram, video: dump.subarray(0, 524288), pal: dump.subarray(524288), late, hold: { dma, wait, ext }, mvLate, mvBad, runs, done: ram[S.DONE - 0x4000] === 0xA5 };
}
// the reference: core/ runs the same program to its end (or for the frames given)
function reference(name, frames = 0) {
  const m = S.scld2Machine();
  S.loadProgram(m, name, (mm, given) => Object.assign(mm.cpu.state, given));
  let f = 0;
  while (frames ? f < frames : m.memory.ram[S.DONE] !== 0xA5) { m.runFrame(); if (++f > 600) throw new Error('the JS reference of ' + name + ' does not end'); }
  const v = m.added.video, pal = new Uint8Array(768); for (let n = 0; n < 256; n++) pal.set(v.colour(n), 3 * n);
  return { ram: m.memory.ram.slice(0x4000, 0x10000), video: v.ram, pal, done: m.memory.ram[S.DONE] === 0xA5 };
}
// differences of the results ($F000 to $FEFF), the DMA's destination, video memory and palette; [] = equal
function differences(hw, js, { ram = true, video = true, pal = true } = {}) {
  const out = [], first = (a, b, lo, hi) => { let n = 0, at = -1; for (let i = lo; i < hi; i++) if (a[i] !== b[i]) { n++; if (at < 0) at = i; } return n ? { n, at } : null; };
  const d = (what, x, a, b, base) => { if (x) out.push(what + ': ' + x.n + ' bytes differ, first at $' + (x.at + base).toString(16) + ' (' + a[x.at] + ', JS ' + b[x.at] + ')'); };
  if (ram) { d('results', first(hw.ram, js.ram, S.RESULTS - 0x4000, 0xFF00 - 0x4000), hw.ram, js.ram, 0x4000); d('DMA destination', first(hw.ram, js.ram, S.DMA_DST - 0x4000, S.DMA_DST + 3 * S.DMA_LEN - 0x4000), hw.ram, js.ram, 0x4000); }
  if (video) d('video memory', first(hw.video, js.video, 0, 524288), hw.video, js.video, 0);
  if (pal) d('palette', first(hw.pal, js.pal, 0, 768), hw.pal, js.pal, 0);
  return out;
}
const same = (tag, hw, js, opts) => { const d = differences(hw, js, opts); if (!hw.done) d.unshift('the program did not end on the bench'); if (hw.mvLate || hw.mvBad) d.push('MVFLAGS late ' + hw.mvLate + ' bad ' + hw.mvBad); if (d.length) fail(tag + ': ' + d.join('; ')); else console.log(tag + ': equal to JS (results' + (opts?.video === false ? '' : ', video memory') + (opts?.pal === false ? '' : ', palette') + '), ' + hw.runs.length + ' engine runs, late lines ' + hw.late); return !d.length; };

// C5 (brief 7, C5): a demo from its own tap on the bench at 1x, the gateway on (commands ROM), SPACE pressed at the same frames as in the simulator. Each picture the simulator shows while the demo waits
// (one frame before a SPACE) and at the end must be among the bench's complete pictures, in order; video memory and the palette at the end must be equal; for the connected demo the CRC and the
// answers it prints too. The reference is core/ with the SCLD 2 (the F10 fit at 1x is the F9 fit, tests/fpga-f10-fit.mjs).
if (part.startsWith('demo-')) {
  const name = part.slice(5), frames = S.DEMO_FRAMES[name], b = await benchOf(), all = RUN + part + '.frames', tall = name === 'modes';      // tall: the bench writes the lower monitor lines too (modes 5 and 6)
  const t = traceCached('sc4-demo-' + name, frames, { stops: 'after' }), out = RUN + part;
  const r = spawnSync(b.exe, [t.prefix, out, '--replay', 'none', '--hdl-ports', 'all', '--mach-edge', '0', '--banks', 5, '--bank2', b2, '--mem', 1, '--dma', 1, '--sc-dump', out + '.sc', '--sc-frames', all, ...(tall ? ['--sc-tall'] : []), ...(name === 'colours' || tall ? [] : ['--sc-fill'])].map(String), { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(part + ': the bench exited ' + r.status + ': ' + r.stdout.slice(-300) + r.stderr.slice(-300));
  const { PALETTE_RGBA } = await import('../core/scld.js');
  // the simulator's picture "as it stands" before frame k: run to there, then hold the CPU in a loop for one frame, so the whole frame is painted with one palette (the colours demo turns its palette all the time)
  const N = 640 * 240, reference2 = (k) => {
    const m = name === 'flip' ? fillVideo(S.scld2Machine()) : S.scld2Machine(); S.loadDemo(m, name, (mm, given) => Object.assign(mm.cpu.state, given));
    for (let f = 0; f < k; f++) { const d = S.spaceAt(name, f); if (d) for (let row = 0; row < 8; row++) m.keyboard.matrix[row] = d[row]; m.runFrame(); }
    return m;
  };
  const want = [];
  for (const k of [...S.DEMO_KEYS[name], frames]) {
    const m = reference2(k - 1), v = m.added.video;
    Object.assign(m.cpu.state, { pc: 0xFE00, iff1: 0, iff2: 0, halted: false }); m.runFrame();
    const frame = m.video.frame(), all32 = frame.rgba, pal = Uint32Array.from({ length: 256 }, (_, n) => { const [R, G, B] = v.colour(n); return (0xFF000000 | (B << 16) | (G << 8) | R) >>> 0; });
    const all = new Uint32Array(all32.buffer, all32.byteOffset, all32.byteLength >> 2);
    let rgba = all.slice(0, N);
    if (frame.height === 480) { rgba = new Uint32Array(2 * N); for (let y = 0; y < 240; y++) { rgba.set(all.subarray(2 * y * 640, (2 * y + 1) * 640), y * 640); rgba.set(all.subarray((2 * y + 1) * 640, (2 * y + 2) * 640), N + y * 640); } }
    want.push({ f: k - 1, mode: v.mode, rgba, pal });
  }
  const m = reference2(frames), v = m.added.video;
  const data = readFileSync(all), got = [], size = (tall ? 4 : 2) * N; for (let o = 0; o < data.length; o += 4 + size) got.push({ no: data.readUInt32LE(o), px: data.subarray(o + 4, o + 4 + size) });
  let from = 0;
  for (const w of want) {
    let at = -1, best = N + 1;
    for (let i = from; i < got.length && at < 0; i++) {
      const px = got[i].px; let n = 0;
      for (let k = 0; k < N && n < best; k++) if ((px[N + k] ? w.pal[px[k]] : PALETTE_RGBA[px[k] & 15]) !== w.rgba[k]) n++;
      // the lower monitor lines: the reference's second half, or its one row again
      if (tall) for (let k = 0; k < N && n < best; k++) if ((px[3 * N + k] ? w.pal[px[2 * N + k]] : PALETTE_RGBA[px[2 * N + k] & 15]) !== w.rgba[w.rgba.length > N ? N + k : k]) n++;
      if (n < best) best = n;
      if (!n) at = i;
    }
    if (at < 0) fail(part + ': the picture of frame ' + w.f + ' (mode ' + w.mode + ') is not among the bench\'s ' + got.length + ' pictures; the nearest differs in ' + best + ' dots');
    else { console.log(part + ': the picture of frame ' + w.f + ' (mode ' + w.mode + ') is on the bench, as its frame ' + got[at].no); from = at + 1; }
  }
  const dump = readFileSync(out + '.sc'), pal = new Uint8Array(768); for (let n = 0; n < 256; n++) pal.set(v.colour(n), 3 * n);
  // the connected demo runs on video memory filled with other bytes (SC17: nothing clears it at power-on): its 96K picture must still equal JS's, and what lies past it keeps the fill
  const wantV = v.ram.slice(); if (name === 'connect') for (let a = 98304; a < wantV.length; a++) wantV[a] = (a * 7 + (a >> 9) + 0x5A) & 255;
  const d = differences({ video: dump.subarray(0, 524288), pal: dump.subarray(524288) }, { video: wantV, pal }, { ram: false });
  if (d.length) fail(part + ': ' + d.join('; ')); else console.log(part + ': video memory and palette at the end equal JS');
  const late = +/^SCLD late (\d+)/m.exec(r.stdout)[1]; if (late) fail(part + ': ' + late + ' late lines'); else console.log(part + ': no late lines');
  if (name === 'connect') {
    // the program ran to its end in the simulator (the flag `done`, found from its `ld a,$A5 : ld (done),a`; before it the 14 answer bytes, and before those the CRC word), and the CRC it holds is that of the video memory
    const code = S.demoCode(name), at = code.findIndex((b, i) => b === 0x3E && code[i + 1] === 0xA5 && code[i + 2] === 0x32), end = code[at + 3] | (code[at + 4] << 8), crcAt = end - 14 - 2, held = m.memory.ram[crcAt] | (m.memory.ram[crcAt + 1] << 8);
    let crc = 0xFFFF; for (let a = 0; a < 98304; a++) { crc ^= v.ram[a] << 8; for (let i = 0; i < 8; i++) crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xFFFF; }
    if (m.memory.ram[end] !== 0xA5 || held !== crc) fail(part + ': the simulator\'s run is not complete: flag ' + m.memory.ram[end] + ', CRC held ' + held.toString(16) + ', of its video memory ' + crc.toString(16));
    else console.log(part + ': the program finished; CRC of the 96K picture ' + crc.toString(16).toUpperCase());
    const ram = readFileSync(out + '.ramend'), hw = ram.subarray(ram.length - 49152), js = m.memory.ram;
    let diff = 0; for (let a = 0x4000; a < 0x5B00; a++) if (hw[a - 0x4000] !== js[a]) diff++;
    if (diff) fail(part + ': the answers screen differs in ' + diff + ' bytes'); else console.log(part + ': the answers screen (the answers and the CRC line) equals JS byte for byte');
  }
}

if (part === 'join') {
  const b = await benchOf();
  const hw = run(b, 'join', 30), js = reference('join');
  same('join', hw, js);
  if (hw.late) fail('join: ' + hw.late + ' late lines');
  // F-166: the CPU is held by the SCLD 2's wait over the one full box in mode 4 (98,304 bytes = 49,152 slots), so the engine gets the CPU's memory clocks too and keeps the simulator's pace
  // (the program's last engine run; an earlier command in mode 4 is longer but is polled on $52, not held, and keeps the old rate: SC4)
  const pace = 98304 / 2 * 28224000 / SLOT_RATE, last = hw.runs[hw.runs.length - 1], full = last?.mode === 4 ? last.len : Infinity;
  if (full > 1.05 * pace) fail('join: the held full box took ' + full + ' clocks, ' + (full / pace).toFixed(2) + ' times its pace of ' + Math.round(pace)); else console.log('join: the held full box took ' + full + ' clocks, ' + (full / pace).toFixed(2) + ' times its pace');
  if (!hw.hold.wait) fail('join: the CPU never waited for the engine (the $55 read after the box)'); else console.log('join: the CPU waited ' + hw.hold.wait / 8 + ' T-states in all for the engine');
}

if (part === 'plants') {
  const clean = await benchOf(), js = reference('join'), jsDoor = reference('door', 8);
  const c = run(clean, 'door', 8, [], 'door-clean'); const dc = differences(c, jsDoor, { ram: false, video: false });
  if (dc.length) fail('door (clean): ' + dc.join('; ')); else console.log('door: after NEW the palette is the reset one, as JS (entry 5 = ' + Array.from(c.pal.subarray(15, 18)).join(' ') + ')');
  for (const [pl, name, frames, ref, opts, what] of [['PLANT_GWSEL', 'join', 30, js, {}, '$7F not forwarded'], ['PLANT_DOORRST', 'door', 8, jsDoor, { ram: false, video: false }, 'the start-up door does not reset the SCLD 2'], ['PLANT_WAITEDGE', 'join', 30, js, {}, 'the wait acts after R3']]) {
    const x = run(await benchOf(pl), name, frames, [], 'plant-' + pl.toLowerCase()), d = differences(x, ref, opts);
    if (!x.done && name === 'join') d.push('the program did not end');
    if (d.length) console.log('planted ' + pl + ' (' + what + '): found (' + d[0] + ')'); else fail('planted ' + pl + ' was not found');
  }
}

if (part === 'dma') {
  const b = await benchOf(), got = {};
  for (const n of ['dma-a', 'dma-b', 'dma-b0', 'dma-c', 'dma-c0']) {
    const hw = run(b, n, 40); got[n] = hw;
    // the box fills differ between the runs with and without the engine, so video memory is compared for each against its own JS run
    same(n, hw, reference(n));
    console.log(n + ': DMA hold ' + hw.hold.dma / 8 + ' T-states over all goes, extension ' + hw.hold.ext / 8 + ' T-states, late lines ' + hw.late + ', the engine ran ' + Math.round(hw.runs.reduce((s, r) => s + r.len, 0) / 8) + ' T-states');
    if (hw.late) fail(n + ': ' + hw.late + ' late lines');
  }
  for (const [x, y] of [['dma-b', 'dma-b0'], ['dma-c', 'dma-c0']]) {
    if (got[x].hold.dma !== got[y].hold.dma || got[x].hold.ext || got[y].hold.ext) fail(x + ': the DMA hold with the engine filling (' + got[x].hold.dma + ' ticks, extension ' + got[x].hold.ext + ') differs from that without (' + got[y].hold.dma + ', ' + got[y].hold.ext + ')');
    else console.log(x + ': the DMA hold equals the one without the engine (' + got[x].hold.dma / 8 + ' T-states): F9 timing, no extension');
  }
  const p = run(await benchOf('PLANT_DMAWANT'), 'dma-a', 40, [], 'plant-dmawant');
  if (p.late) console.log('planted PLANT_DMAWANT (the display does not raise slot_want): found (' + p.late + ' late lines in (a))'); else fail('planted PLANT_DMAWANT was not found (0 late lines)');
}

if (part === 'dmavid') {
  // R3b: DMA place 2 (video memory). Mode 6's box takes long, so a go that does not wait for the engine copies or is overwritten too early (PLANT_DMAFREE)
  // the speed code each run must reach (--speed is the card's ceiling): without it a run with $08 set stays at 1x
  const SPEEDS = { 'dmav-4': 0, 'dmav-0': 0, 'dmav-6': 0, 'dmav-8': 3, 'dmas-2': 1, 'dmas-4': 2, 'dmas-8': 3 };
  const ceil = (n) => SPEEDS[n] ? ['--speed', 1 << SPEEDS[n]] : [];
  const names = Object.keys(SPEEDS), js = Object.fromEntries(names.map((n) => [n, reference(n)]));
  const b = await benchOf();
  for (const n of names) {
    const hw = run(b, n, 60, ceil(n)); same(n, hw, js[n]);
    if (hw.effMax !== SPEEDS[n]) fail(n + ': the fastest speed code seen is ' + hw.effMax + ', wanted ' + SPEEDS[n]);
    console.log(n + ': speed code ' + hw.effMax + ', DMA hold ' + hw.hold.dma / 8 + ' T-states, extension ' + hw.hold.ext / 8 + ', late lines ' + hw.late + ', mv_late ' + hw.mvLate + ', mv_bad ' + hw.mvBad);
    if (hw.late) fail(n + ': ' + hw.late + ' late lines');
  }
  const w = run(await benchOf('PLANT_DMAVW'), 'dmas-8', 60, ceil('dmas-8'), 'dmas-8-plant'), dw = differences(w, js['dmas-8']);
  if (dw.length || !w.done) console.log('planted PLANT_DMAVW: found (' + (dw[0] ?? 'the program did not end') + ')'); else fail('planted PLANT_DMAVW: not found');
  const p = await benchOf('PLANT_DMAFREE'), bad = run(p, 'dmav-6', 60, [], 'dmav-6-plant');
  const d = differences(bad, js['dmav-6']);
  if (d.length || !bad.done) console.log('planted PLANT_DMAFREE: found (' + (d[0] ?? 'the program did not end') + ')'); else fail('planted PLANT_DMAFREE: not found');
}
if (part === 'short') {
  // mid review finding 1: in every SCLD 2 mode the CPU is held until the movers have finished, so the byte read by the instruction after a short go is the copied one
  const b = await benchOf();
  for (const m of [1, 2, 3, 4]) {
    const hw = run(b, 'short-' + m, 8), js = reference('short-' + m);
    same('short-' + m, hw, js);
    console.log('short-' + m + ': ' + S.SHORT_GOES * S.SHORT_SIZES.length + ' goes of ' + S.SHORT_SIZES.join('/') + ' bytes, DMA hold ' + hw.hold.dma / 8 + ' T-states, extension ' + hw.hold.ext / 8 + ', mv_bad ' + hw.mvBad);
    if (hw.late) fail('short-' + m + ': ' + hw.late + ' late lines');
  }
  // mid review finding 2, as amended (F-212, fpga/R3A_REVIEW.md): a DMA from SDRAM into display RAM in mode 4 keeps the lab's time, and the display still loses no line, also beside a load of 64 jobs a line on the port
  const l = run(b, 'late-4', 12);
  same('late-4', l, reference('late-4'));
  console.log('late-4: 12 goes of 4096 bytes into $6000, DMA hold ' + l.hold.dma / 8 + ' T-states, late lines ' + l.late);
  if (l.late) fail('late-4: ' + l.late + ' late lines');
  if (l.mvLate) fail('late-4: mv_late ' + l.mvLate);
  if (l.hold.dma > 197000) fail('late-4: the DMA hold is ' + l.hold.dma + ' ticks, over 197,000 (the lab\'s time is not kept)');
  // the display's margin: a load on the tape's port, the machine not faulted (BENCH_LOAD): at 64 jobs a line nothing may be late, at 80 lines must be (the check can see a late line)
  const h = run(await benchOf('BENCH_LOAD,LOAD64'), 'late-4', 12, [], 'late-4-load64');
  same('late-4 with 64 jobs a line', h, reference('late-4'));
  console.log('late-4 with a load: ' + h.load + ' jobs a line served, late lines ' + h.late);
  if (h.late || h.mvLate || h.mvBad) fail('late-4 with 64 jobs a line: late lines ' + h.late + ', mv_late ' + h.mvLate + ', mv_bad ' + h.mvBad);
  if (h.load < 60) fail('late-4 with a load: only ' + h.load + ' jobs a line served, wanted at least 60');
  const q = run(await benchOf('BENCH_LOAD,LOAD80'), 'late-4', 12, [], 'late-4-load80');
  if (q.late) console.log('late-4 with 80 jobs a line: ' + q.late + ' late lines (the check sees them)'); else fail('late-4 with 80 jobs a line: no late line: the load does nothing');
  const p = run(await benchOf('PLANT_MVHOLD4'), 'short-2', 8, [], 'plant-mvhold4'), d = differences(p, reference('short-2'));
  if (d.length || p.mvBad) console.log('planted PLANT_MVHOLD4 (the hold waits for the movers in mode 4 alone): found (' + (d[0] ?? 'mv_bad ' + p.mvBad) + ')'); else fail('planted PLANT_MVHOLD4 was not found');
}

if (part === 'speed') {
  // F-155. A command in mode 0 is refused (core/scld2.js command(), the front's start: mode != 0), so in mode 0 the engine never works and nothing can starve there: no ratio to measure. Checked here:
  // mode 0 at 2x and 4x, every command ends refused as in JS, no engine run; and with the setting at 4x an SCLD 2 mode runs at 4x (W1 ends SC2), with as many commands as at the 1x setting.
  const b = await benchOf(), res = {};
  for (const [n, extra, eff] of [['speed-1', [], 0], ['speed-2', ['--speed', 2], 1], ['speed-4', ['--speed', 4], 2], ['speed-m1', ['--speed', 4], 2]]) {
    const hw = run(b, n, 60, extra); res[n] = hw;
    same(n, hw, reference(n));
    if (hw.effMax !== eff) fail(n + ': the fastest speed code seen is ' + hw.effMax + ', wanted ' + eff);
    console.log(n + ': CPU speed code up to ' + hw.effMax + '; engine runs (ticks/mode/speed code) ' + (hw.runs.map((r) => r.len + '/' + r.mode + '/' + r.eff).join(' ') || 'none'));
  }
  for (const n of ['speed-2', 'speed-4']) if (res[n].runs.length) fail(n + ': the engine ran in mode 0');
  const base = res['speed-1'].runs, r = res['speed-m1'].runs;
  if (!base.length || r.length !== base.length || r.some((x) => x.eff !== 2 || x.mode !== 1)) fail('speed-m1: with the setting at 4x the commands of mode 1 must run at 4x, as many as at the 1x setting (' + r.length + ' against ' + base.length + ')');
  else console.log('speed-m1: ' + r.length + ' commands in mode 1 ran at 4x with the setting at 4x; longest against the 1x setting ' + Math.max(...r.map((x, i) => x.len / base[i].len)).toFixed(2));
}
console.log((failed ? failed + ' FAILURES' : 'ok') + ' in ' + Math.round((Date.now() - t0) / 1000) + ' s');
process.exit(failed ? 1 : 0);
