// F10 (fpga/F10_BRIEF.md): CPU speed. One file, one part a unit: node tests/fpga-spd.mjs <fit | speed | ticks | cyc1 | regs1 | core-2x | core-4x | slow | dma> (a part is added when it is built).
// Exit 77 when a needed tool is missing.
//   fit (Node, part 2): the F10 fit (tests/fpga-f10-fit.mjs) is the F9 fit with the speed option; $08/$09 at each ceiling 1, 2, 4 read and write as tests/speed-regs.mjs expects.
//   cyc1 (Verilator, part 3): T80's cycle kind in T1 (patch 0003) equals the kind the cycle's pins then show, on boot (3 frames) and int-mix (2 frames: IM 2 vector reads, the acknowledge's 00); the swapped-code plant fails.
//   regs1 (Verilator, part 3): with the ceiling at 1x $08 and $09 read 0 through the gateway and writes of 0-3, 200, 255 change nothing (f10-regs1 against the JS machine at 1x); the planted unclamped setting fails; the planted ctr (L, not L - 1) fails on boot.
//   speed (Node, part 2): the frames of the timed lines at each board speed (the figures of fpga/F10_BRIEF.md checks 4 and 6); the loop's frames fall as the speed rises, the BEEP line's length does not move (the slow door).
"use strict";
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PARTS = ['fit', 'speed', 'ticks', 'hdl-ticks', 'cyc1', 'regs1', 'core-2x', 'core-4x', 'top1', 'slow', 'dma', 'core-1x'];
const part = process.argv[2], GROUP = process.argv[3] ?? 'all';
if (!PARTS.includes(part)) { console.error('usage: node tests/fpga-spd.mjs <' + PARTS.join('|') + '>'); process.exit(2); }
let failed = 0;
const fail = (m) => { failed++; console.log('FAIL: ' + m); };
const t0 = Date.now();

if (part === 'fit') {
  const { machine, BOARD_SPEEDS } = await import('./fpga-f10-fit.mjs');
  const { machine: f9 } = await import('./fpga-f9-fit.mjs');
  const { SELECT_PORT, DATA_PORT } = await import('../core/hwregs.js');
  const CODE = { 1: 0, 2: 1, 4: 2 };
  // composition: the same devices in the same order as the F9 fit, the speed the only difference
  const names = (m) => m.bus.devices.map((d) => d.name).join(', ');
  for (const ceil of BOARD_SPEEDS) {
    const m = machine('classic-f10', { speed: ceil }), set = (r, v) => { m.bus.cpuBus.out(SELECT_PORT, r); m.bus.cpuBus.out(DATA_PORT, v); }, get = (r) => { m.bus.cpuBus.out(SELECT_PORT, r); return m.bus.cpuBus.in(DATA_PORT); };
    if (names(m) !== names(f9())) fail('ceiling ' + ceil + ': the devices differ from the F9 fit');
    if (get(0x09) !== CODE[ceil] || get(0x08) !== CODE[ceil] || m.bus.clockDiv !== 8 / ceil) fail('ceiling ' + ceil + ': $09 ' + get(0x09) + ' $08 ' + get(0x08) + ' clockDiv ' + m.bus.clockDiv);
    for (const code of [0, 1, 2, 3, 200]) { set(0x08, code); const want = Math.min(code > 3 ? 3 : code, CODE[ceil]); if (get(0x08) !== want || m.bus.clockDiv !== 8 / 2 ** want || get(0x09) !== CODE[ceil]) fail('ceiling ' + ceil + ': a write of ' + code + ' reads ' + get(0x08) + ' (wanted ' + want + ')'); }
    set(0x08, 0); m.cpu.state.pc = 0; m.reset(); if (get(0x08) !== CODE[ceil]) fail('ceiling ' + ceil + ': Reset leaves $08 at ' + get(0x08));
    m.bus.setTapePlaying(true); set(0x08, 2); if (get(0x08) !== 0 || m.bus.clockDiv !== 8) fail('ceiling ' + ceil + ': a tape playing does not force 1x'); m.bus.setTapePlaying(false);
    set(0x09, 1); if (get(0x09) !== CODE[ceil]) fail('ceiling ' + ceil + ': a write to $09 changed it');
    console.log('ceiling ' + ceil + 'x: $09 ' + CODE[ceil] + ', $08 starts there, writes 0-3 and 200 clamp to the ceiling, Reset and the tape as the register part says');
  }
  { let bad = 0; try { machine('classic-f10', { speed: 8 }); bad = 1; } catch { /* refused: 8x is not built (F-94) */ } if (bad) fail('the fit accepts 8x'); }
  // Classic with no register part runs at the ceiling (JS: a machine without the register ports)
  { const m = machine('classic-speed', { speed: 4 }); if (m.bus.clockDiv !== 2) fail('classic-speed at 4x has clockDiv ' + m.bus.clockDiv); else console.log('classic-speed: no register part, the CPU at the ceiling (clockDiv 2 at 4x)'); }
}

if (part === 'speed') {
  const { speedFigures } = await import('./fpga-f10-speed.mjs');
  const check = (fig) => {
    const msgs = [], loop = fig.loop, beep = fig.beep, ms = Object.keys(loop).map(Number);
    for (let i = 1; i < ms.length; i++) if (!(loop[ms[i]] < loop[ms[i - 1]])) msgs.push('the loop\'s frames do not fall from ' + ms[i - 1] + 'x (' + loop[ms[i - 1]] + ') to ' + ms[i] + 'x (' + loop[ms[i]] + ')');
    const bs = Object.values(beep); if (Math.max(...bs) - Math.min(...bs) > 128) msgs.push('the BEEP line\'s length moves with the speed: ' + JSON.stringify(beep) + ' ticks (the slow door runs its timing loops at 1x)');
    return msgs;
  };
  const fig = speedFigures(4);
  console.log('JS F10 fit, ceiling 4x, Classic+* typed lines (the figures the board must print, brief checks 4 and 6):');
  console.log('  loop (PAUSE 1, 300 empty FOR turns, FRAMES): ' + Object.entries(fig.loop).map(([m, f]) => m + 'x ' + f + ' frames').join(', '));
  console.log('  BEEP .2,0 (ticks from its first to its last speaker change; BEEP stops FRAMES): ' + Object.entries(fig.beep).map(([m, f]) => m + 'x ' + f).join(', '));
  const msgs = check(fig); for (const m of msgs) fail(m);
  for (const [plant, what] of [['nodoor', 'the slow door off (BEEP shrinks with the speed)'], ['flat', 'the speed word ignored (the loop does not fall)']]) {
    const m2 = check(speedFigures(4, { plant }));
    if (m2.length) console.log('planted ' + plant + ' (' + what + '): found: ' + m2[0].slice(0, 100)); else fail('planted ' + plant + ' not found');
  }
}

if (part === 'ticks') {
  // F-99: trace version 2 (one row a tick) against version 1 at 1x: the JS tick writer's rows grouped by 8 equal the T-state rows of the proven writer (boot 3 frames, int-mix 2 frames); then the HDL's (added with the HDL tick writer).
  const { trace } = await import('../fpga/sim/trace/js-trace.mjs'), { groupCheck } = await import('../fpga/sim/trace/ticks.mjs');
  const OUT = ROOT + 'out/f10/ticks/'; (await import('node:fs')).mkdirSync(OUT, { recursive: true });
  for (const [sc, frames] of [['boot', 3], ['int-mix', 2], ['contend', 2]]) {
    trace(sc, frames, OUT + sc + '-v1', { stops: 'after' }); trace(sc, frames, OUT + sc + '-v2', { stops: 'after', ticks: true });
    const r = groupCheck(OUT + sc + '-v1', OUT + sc + '-v2');
    console.log('JS ' + sc + ' ' + frames + ' frames: ' + (r.ok ? r.text : 'DIFFERENT (' + r.kind + '): ' + r.text)); if (!r.ok) fail('JS ' + sc + ': ' + r.text);
  }
  // D-F10-1's mask (frames.mjs): exactly the group holding W and the group before it, for the pixels that show the written byte. A synthetic write in line 100, group 42 (the third group of the byte shown at x = 96..111,
  // column groups 40-43), checked group by group; the mask widened by one group is the planted fault (a write shown two groups early must not hide)
  { const { speedMasked } = await import('../fpga/sim/trace/frames.mjs'), hdr = { frameTicks: 469504 };
    const y = 84, sy = y - 24, sx0 = 16, bitmap = 0x4000 | ((sy & 0xC0) << 5) | ((sy & 7) << 8) | ((sy & 0x38) << 2) | (sx0 >> 3);
    const kW = (y + 16) * 224 + 42, wl = new Map([[kW, [[bitmap, 0]]]]), px = (c) => c * 4 - 64, m = (c, gb = 1, map = wl) => speedMasked(map, hdr, 0, px(c), y, gb);
    for (const [c, w] of [[40, false], [41, true], [42, true], [43, false]]) if (m(c) !== w) fail('the mask for group ' + c + ' (write in group 42) is ' + m(c) + ', wanted ' + w);
    if (m(40, 2)) console.log('planted: the mask widened by one group hides group 40, two before the write: the unit above fails for it (group 40 must stay unmasked): found'); else fail('the widened mask does not mask group 40');
    if (speedMasked(new Map([[kW, [[bitmap + 1, 0]]]]), hdr, 0, px(41), y, 1)) fail('a write to another byte masks this one');
    if (!m(41, 1, new Map([[kW, [[0xFE, 1]]]]))) fail('a port write masks the groups at W');
    console.log('D-F10-1 mask: groups 41 and 42 masked, 40 and 43 not; another byte masks nothing; a port write masks every pixel of the two groups'); }
  // F-103 hook H7: the writer takes clockDiv 1 (8x, not built: part 9) with its per-call tick checks passing
  { const r = trace('boot@8', 1, OUT + 'boot8-v2', { stops: 'after', ticks: true }); if (r.rows < 58688 * 8) fail('boot@8: ' + r.rows + ' ticks'); else console.log('JS boot@8 (clockDiv 1, the 8x hook H7): ' + r.rows + ' ticks, ' + r.records + ' records, per-call checks pass'); }
  trace('contend', 2, OUT + 'plant-v2', { stops: 'after', ticks: true, plantStopBefore: true });
  const r = groupCheck(OUT + 'contend-v1', OUT + 'plant-v2');
  if (!r.ok && r.kind === 'stop') console.log('planted: the JS tick writer drawing a contention wait before its T-state: found at row ' + r.row + ', kind ' + r.kind); else fail('planted wait-before not found as kind stop (' + r.kind + ')');
}

if (part === 'hdl-ticks') {
  // F-99: the machine bench's version 2 rows (one a tick, CE, STOP, INT as presented at the edge that ends the tick) at 1x: grouped by 8 they equal the bench's version 1 rows, and the JS version 2 trace equals them (compare.mjs, version 2)
  const fs = await import('node:fs'), { spawnSync } = await import('node:child_process');
  const { traceCached } = await import('../fpga/sim/trace/js-trace.mjs'), { groupCheck } = await import('../fpga/sim/trace/ticks.mjs'), { compare, exitCodeOf } = await import('../fpga/sim/trace/compare.mjs');
  const { buildBoardMachine } = await import('../fpga/sim/board/machine_build.mjs');
  const RUN = ROOT + 'out/f10/hdl-ticks/'; fs.mkdirSync(RUN, { recursive: true });
  const bench = await buildBoardMachine({ ram: 'sdram' });
  const run = (js, hdl) => spawnSync(bench.exe, [js, hdl, '--replay', 'int', '--hdl-ports', 'F4,FF,odd', '--mach-edge', '0'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
  for (const [sc, frames] of [['boot', 3], ['int-mix', 2], ['contend', 2]]) {
    const j1 = traceCached(sc, frames, { stops: 'after' }), j2 = traceCached(sc, frames, { stops: 'after', ticks: true });
    const h1 = RUN + sc + '-h1', h2 = RUN + sc + '-h2';
    for (const [j, h] of [[j1, h1], [j2, h2]]) { const b = run(j.prefix, h); if (b.status !== 0) { fail(sc + ': the bench exited ' + b.status + ': ' + (b.stdout + b.stderr).slice(-400)); } }
    const g = groupCheck(h1, h2, { hdl: true }); console.log('HDL ' + sc + ': ' + (g.ok ? g.text : 'DIFFERENT (' + g.kind + '): ' + g.text)); if (!g.ok) fail('HDL ' + sc + ': ' + g.text);
    const r = compare(j2.prefix, h2); console.log('HDL v2 against JS v2, ' + sc + ': ' + r.text.split('\n')[0]); if (exitCodeOf(r) !== 0) fail('HDL v2 ' + sc + ' does not match the JS v2:\n' + r.text.split('\n').slice(0, 25).join('\n'));
  }
  if (failed) { console.log('FAILED (' + failed + ') ' + part); process.exit(1); }
  console.log('PASS ' + part + ' in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s'); process.exit(0);
}
if (part === 'cyc1' || part === 'regs1') {
  const fs = await import('node:fs'), { spawnSync } = await import('node:child_process');
  const { traceCached } = await import('../fpga/sim/trace/js-trace.mjs'), { compare, exitCodeOf } = await import('../fpga/sim/trace/compare.mjs');
  const { buildBoardMachine } = await import('../fpga/sim/board/machine_build.mjs');
  const RUN = ROOT + 'out/f10/' + part + '/'; fs.mkdirSync(RUN, { recursive: true });
  const cmd = fs.readFileSync(ROOT + 'roms/commands.bin'), pages = Buffer.alloc(0x10000 + cmd.length); cmd.copy(pages, 0x10000); const b2 = RUN + 'cmd.b2'; fs.writeFileSync(b2, pages);
  const bench = await buildBoardMachine({ ram: 'sdram' });
  const go = (b, js, hdl, extra = []) => spawnSync(b.exe, [js.prefix, hdl, '--replay', 'int', '--hdl-ports', 'F4,FF,odd', '--mach-edge', '0', '--banks', 5, '--bank2', b2, '--mem', 1, '--dma', 1, ...extra], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
  if (part === 'cyc1') {
    const plant = await buildBoardMachine({ ram: 'sdram', plant: 'PLANT_CYC1_SWAP' });
    for (const [sc, frames] of [['boot', 3], ['int-mix', 2]]) {
      const js = traceCached(sc, frames, { stops: 'after' });
      const b = go(bench, js, RUN + sc, ['--cyc1']), line = (b.stdout.split('\n').find((l) => l.startsWith('CYC1')) ?? '');
      console.log(sc + ' ' + frames + ' frames: ' + (line || 'no CYC1 line (' + b.status + ')'));
      const n = line.match(/other (\d+) read (\d+) write (\d+) fetch (\d+) mismatches (\d+)/);
      if (b.status !== 0 || !n || +n[5] !== 0) fail(sc + ': a T1 row shows a cycle kind its pins do not: ' + (line || (b.stdout + b.stderr).slice(-300)));
      else if (!(+n[2] > 0 && +n[4] > 0 && (sc !== 'int-mix' || +n[3] > 0))) fail(sc + ': a kind was never seen (' + line + ')');
      const p = go(plant, js, RUN + sc + '-plant', ['--cyc1']);
      if (p.status === 1 && /mismatches [1-9]/.test(p.stdout)) console.log('planted (read and write codes swapped) on ' + sc + ': found: ' + p.stdout.split('\n').find((l) => l.startsWith('CYC1'))); else fail('planted Cyc1 swap not found on ' + sc + ' (exit ' + p.status + ')');
    }
  } else {
    const js = traceCached('f10-regs1', 4, { stops: 'after' }), hdl = RUN + 'regs1';
    const b = go(bench, js, hdl); if (b.status !== 0) fail('the bench exited ' + b.status + ': ' + (b.stdout + b.stderr).slice(-300));
    else { const r = compare(js.prefix, hdl); console.log('f10-regs1, the HDL against the JS machine at 1x: ' + r.text.split('\n')[0]); if (exitCodeOf(r) !== 0) fail('f10-regs1 does not match:\n' + r.text.split('\n').slice(0, 25).join('\n')); }
    for (const [pl, sc, frames, what] of [['PLANT_SPD_NOCLAMP', 'f10-regs1', 4, 'the ceiling clamp left out of $08 writes (a write of 2 at ceiling 1x runs at 4x)'], ['PLANT_SPD_CTR', 'boot', 3, 'ctr loaded with L instead of L - 1']]) {
      const pb = await buildBoardMachine({ ram: 'sdram', plant: pl }), pj = traceCached(sc, frames, { stops: 'after' }), ph = RUN + pl.toLowerCase();
      const q = go(pb, pj, ph); let found = q.status !== 0;
      if (!found) { const r = compare(pj.prefix, ph); found = exitCodeOf(r) !== 0; if (found) console.log('planted ' + pl + ' (' + what + '): found at row ' + r.row + ', kind ' + r.kind); }
      else console.log('planted ' + pl + ' (' + what + '): the bench itself refused it (exit ' + q.status + '): ' + (q.stdout + q.stderr).split('\n').filter(Boolean).slice(-2).join(' | ').slice(0, 200));
      if (!found) fail('planted ' + pl + ' not found');
    }
  }
  if (failed) { console.log('FAILED (' + failed + ') ' + part); process.exit(1); }
  console.log('PASS ' + part + ' in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s'); process.exit(0);
}
if (part === 'top1') {
  // F-160: the board's top (TOP = 1, 2x): the bench built with -GTOP=1 runs f10-loop, f10-sweep and f9-cmd at --speed 2 equal to their JS 2x traces, and f10-loop with --speed 4 (a 4x request) equal to the JS 2x trace (the ceiling clamp)
  const fs = await import('node:fs'), { spawnSync } = await import('node:child_process');
  const { traceCached } = await import('../fpga/sim/trace/js-trace.mjs'), { compare, exitCodeOf } = await import('../fpga/sim/trace/compare.mjs');
  const { buildBoardMachine } = await import('../fpga/sim/board/machine_build.mjs');
  const RUN = ROOT + 'out/f10/top1/'; fs.mkdirSync(RUN, { recursive: true });
  const cmd = fs.readFileSync(ROOT + 'roms/commands.bin'), pages = Buffer.alloc(0x10000 + cmd.length); cmd.copy(pages, 0x10000); const b2 = RUN + 'cmd.b2'; fs.writeFileSync(b2, pages);
  const bench = await buildBoardMachine({ ram: 'sdram', top: 1 });
  for (const [sc, speed] of [['f10-loop', 2], ['f10-sweep', 2], ['f9-cmd', 2], ['f10-loop', 4]]) {
    const js = traceCached(sc + '@2', 2, { stops: 'after', ticks: true }), hdl = RUN + sc + '-s' + speed;
    const b = spawnSync(bench.exe, [js.prefix, hdl, '--hdl-ports', 'F4,FF,odd', '--mach-edge', '0', '--banks', 5, '--bank2', b2, '--mem', 1, '--dma', 1, '--speed', speed], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
    if (b.status !== 0) { fail(sc + ' at --speed ' + speed + ': the bench exited ' + b.status); continue; }
    const rf = /REFRESH gap_max (\d+) late_cnt (\d+)/.exec(b.stdout); if (rf && (+rf[2] !== 0 || +rf[1] >= 1757)) fail(sc + ': late_cnt ' + rf[2] + ' gap_max ' + rf[1]);
    const r = compare(js.prefix, hdl); console.log(sc + ' (TOP 1) --speed ' + speed + ': ' + r.text.split('\n')[0]); if (exitCodeOf(r) !== 0) fail(sc + ' (TOP 1) --speed ' + speed + ' does not match the JS 2x trace:\n' + r.text.split('\n').slice(0, 25).join('\n'));
  }
  if (failed) { console.log('FAILED (' + failed + ') ' + part); process.exit(1); }
  console.log('PASS ' + part + ' in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s'); process.exit(0);
}
if (part === 'core-2x' || part === 'core-4x' || part === 'core-1x') {
  // part 4: the machine at 2x or 4x (the bench's --speed N: the ceiling input, the setting starting there) against the JS machine's version 2 trace at that speed
  const N = part === 'core-1x' ? 1 : part === 'core-2x' ? 2 : 4;
  const fs = await import('node:fs'), { spawnSync } = await import('node:child_process');
  const { traceCached } = await import('../fpga/sim/trace/js-trace.mjs'), { compare, exitCodeOf } = await import('../fpga/sim/trace/compare.mjs');
  const { buildBoardMachine } = await import('../fpga/sim/board/machine_build.mjs');
  const RUN = ROOT + 'out/f10/' + part + '/'; fs.mkdirSync(RUN, { recursive: true });
  const cmd = fs.readFileSync(ROOT + 'roms/commands.bin'), pages = Buffer.alloc(0x10000 + cmd.length); cmd.copy(pages, 0x10000); const b2 = RUN + 'cmd.b2'; fs.writeFileSync(b2, pages);
  const home = Buffer.from(pages); fs.readFileSync(ROOT + 'roms/ts2068-0.rom').copy(home, 0); const b2h = RUN + 'cmdhome.b2'; fs.writeFileSync(b2h, home);      // F-160 step 8: the stock HOME ROM at bank-2 offset 0 and the command bank at $10000: --map 1 reads HOME from the SDRAM
  const leapImg = RUN + 'leap.b2'; { const a = Buffer.alloc(0x6000); fs.readFileSync(ROOT + 'roms/leap-0.rom').copy(a, 0); fs.readFileSync(ROOT + 'roms/leap-1.rom').copy(a, 0x4000); fs.writeFileSync(leapImg, a); }
  const bench = await buildBoardMachine({ ram: 'sdram' });
  // groups (each unit stays near 30 s warm): 'a' the stock and F10 programs, 'b' the F9 fit's programs (doors at T1, the command bank, mapped chunks), 'plants' the planted faults
  const G = process.argv[3] ?? 'a';
  const SC = (process.env.F10_SC ?? (G === 'a' ? 'boot:2,int-mix:2,contend:2,f10-loop:2,f10-pic:2,f10-refresh:2,f10-miss:2,f10-exrom:2,f10-bank3:2,f10-drop:2,f10-sweep:2' : G === 'b' ? 'f9-regs:2,f9-cmd:2,f9-contend:2,f9-door16:2,f9-tape0:2,f9-slot5:2' : G === 'dma' ? 'f9-mv-a:4,f9-mv-b:4,f9-mv-big:4,f9-mv-ovl:4,f9-mv-fill:4,f9-mv-cross:4,f9-dma-go:4,f9-dma-int:12,f9-dma-int2:12,f9-mv-sweep:30,f9-mv-disp:8,f9-mv-rb:3,f9-mv-short:3,f9-mv-ref:2,f9-dma-end:6' : G === 'fill' ? 'gw-door:fill:70,gw-door:fill-shown:70' : G === 'dcap' ? 'gw-door:fn-hi:60,' + (N === 4 ? 'gw-door:tape-C-hi:90,gw-door:tape-C-var-hi:30' : '') : G === '1xu' ? 'f9-door:dma1x:100,f9-door:loop1x:150' : G === 'slow' ? 'f10-tape:4,f10-tape-lo0:4,f10-tape-lo1:4,f10-tape-lo2:4,f10-tape-lo3:4,f9-door:newdoor:70,' + (N === 4 ? 'f9-door:tapec:80,' : '') + 'f9-door:beep:70,f9-door:pause:70,f9-door:delete:60,f9-door:save:90,f10-regs1:4' : G === 'b2' ? 'f9-door:put-b2:70' : G === 'long' ? 'boot:20,boot-leap:20' : G === 'classic' ? 'boot:300' : G === 'progs' ? 'prog:androids:150' : '')).split(',').filter(Boolean).map((x) => { const k = x.lastIndexOf(':'); return [x.slice(0, k), x.slice(k + 1)]; });
  for (const [sc, frames] of SC) {
    const jsn = sc.replace(/-b2$/, ''), b2s = sc.endsWith('-b2'), js = traceCached(jsn + '@' + N, +frames, { stops: 'after', ticks: true }), hdl = RUN + sc;
    const rp = sc === 'contend' ? ['--replay', 'int'] : [];      // contend holds the request for 60,000 T (the JS irqHold): the HDL's counts 256 ticks, so its INT rows are replayed there
    const b = spawnSync(bench.exe, [js.prefix, hdl, ...rp, '--hdl-ports', 'F4,FF,odd', '--mach-edge', '0', ...(sc === 'boot-leap' ? ['--map', 3, '--bank2', leapImg] : b2s ? ['--map', 1, '--banks', 5, '--bank2', b2h, '--mem', 1, '--dma', 1] : ['--banks', 5, '--bank2', b2, '--mem', 1, '--dma', 1]), '--speed', N], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
    if (b.status !== 0) { fail(sc + ': the bench exited ' + b.status + ': ' + (b.stdout + b.stderr).slice(-400)); continue; }
    const rf = /REFRESH gap_max (\d+) late_cnt (\d+) nref (\d+)/.exec(b.stdout);
    if (b2s) { const pf = /PATFQ hits (\d+) fq (\d+)/.exec(b.stdout); console.log(sc + ' at ' + N + 'x: patched-place reads ' + (pf && pf[1]) + ', of them from the late 4x byte ' + (pf && pf[2])); if (!pf || +pf[1] === 0 || +pf[2] === 0) fail(sc + ': the doors patch was not read from the SDRAM at 4x (coverage counters ' + (pf ? pf[1] + '/' + pf[2] : 'missing') + ')'); }
    { const dc = /DCAP (\d+)/.exec(b.stdout); if (dc && /-hi$/.test(sc)) { console.log(sc + ' at ' + N + 'x: DCAP ' + dc[1] + ' door captures served by the late 4x byte'); if (N === 4 && +dc[1] === 0) fail(sc + ': DCAP is 0 (the doors never captured the late byte; the scenario does not test F-162)'); } }
    { const pt = /PATTAG (\d+)/.exec(b.stdout); if (pt) console.log(sc + ' at ' + N + 'x: PATTAG ' + pt[1] + ' ticks where a slow-door tag and the door\'s patch coincide'); if (pt && +pt[1] === 0 && (process.env.F10_TAGPAT_REQ ?? '').split(',').includes(sc)) fail(sc + ': PATTAG is 0 (PLANT_SPD_TAGPAT cannot be seen here)'); }
    if (/^f9-(mv|dma)/.test(sc)) { const mv = /MVFLAGS late (\d+) bad (\d+)/.exec(b.stdout); console.log(sc + ' at ' + N + 'x: MVFLAGS ' + (mv ? 'late ' + mv[1] + ' bad ' + mv[2] : 'missing')); if (!mv || +mv[1] !== 0 || +mv[2] !== 0) fail(sc + ' at ' + N + 'x: MVFLAGS late/bad are not 0'); }
    if (!rf) fail(sc + ': the bench printed no REFRESH line'); else { console.log(sc + ' at ' + N + 'x: REFRESH gap_max ' + rf[1] + ' late_cnt ' + rf[2] + ' nref ' + rf[3]); if (+rf[1] >= 1757) fail(sc + ' at ' + N + 'x: gap_max ' + rf[1] + ' is not under 1,757 (F-46)'); if (+rf[2] !== 0) fail(sc + ' at ' + N + 'x: late_cnt ' + rf[2] + ' is not 0'); }
    const r = compare(js.prefix, hdl); console.log(sc + ' at ' + N + 'x: ' + r.text.split('\n')[0]); if (exitCodeOf(r) !== 0) fail(sc + ' at ' + N + 'x does not match the JS:\n' + r.text.split('\n').slice(0, 25).join('\n'));
  }
  // planted faults, one per kind (brief part 4): each must be found, as a difference from the JS or (the refresh) as a late read or a gap over the line
  const PLANTS = N === 2 ? [['PLANT_SPD_WNOP', 'contend', 'w = 8d: the start phase p not subtracted (kind stop)'], ['PLANT_SPD_IRQPH', 'f10-loop', 'ts_irq counting phase-6 events, not ticks (kind int)']]
    : [['PLANT_SPD_T2READ', 'f10-loop', 'the fast read started at T2 (kind din: the stale byte)'], ['PLANT_SPD_SLOT1X', 'f10-miss', 'refresh on the 1x slot at speed (kind din or a late count; every data read of f10-miss misses the read buffer, so a refresh can meet one: f10-refresh has no such read since W2)'], ['PLANT_SPD_FQPAT', 'f9-door:put-b2', "the 4x late byte ignores the doors' patch (kind din)", 70]];
  // part 5: the slow door, $08 and the 1x entry ((f9-door:tapec runs at 4x only: at 2x the compare ends at a known stop K1, a BIT n,(HL) after a WZ carry, 25 percent in); the plants of the brief that the benches can reach: the tape's two are left to the tape bench, the $08 read of eff needs a program in the tagged range)
  const SLOWP = [['PLANT_SPD_TAG435', 'f9-door:beep', 'the tagged RET at $0435 left out of the range (kind stop)', 70], ['PLANT_SPD_NOAL', 'f9-door:beep', 'no 1x-entry alignment (kind stop)', 70], ['PLANT_SPD_08R3', 'f10-drop', '$08 acts from R3 (kind stop)', 2], ...(N === 2 ? [['PLANT_SPD_ATE', 'f10-tape-lo0', 'at_e as before the mid review fix: the tape forces 1x at a fetch after an INC L, at phase 0 in the contention window (kind stop)', 4], ['PLANT_SPD_ATE', 'f10-tape-lo1', 'the same, a later start', 4], ['PLANT_SPD_ATE', 'f10-tape-lo2', 'the same, a later start', 4], ['PLANT_SPD_ATE', 'f10-tape-lo3', 'the same, a later start', 4]] : []), ['PLANT_SPD_TAPE1X', 'f10-tape', 'the tape does not force 1x (kind stop)', 4], ['PLANT_SPD_STARTLATE', 'f9-door:newdoor', "the start-up door's setting registered, one tick late (kind stop)", 70]]      // PLANT_SPD_TAGPAT (ts_machine.v) is defined, never listed: the one scenario try of F-161 item 5 (gw-tape, the tape door's JP $0068 with door 5 open, 4x) did not find it (fpga/stuck/F10-4.md);
  // part 6: the DMA at speed
  // PLANT_SPD_REFDEF (ts_sdram_port.v and ts_dma_mv.v) is defined, never listed: f9-mv-a, f9-mv-short and f9-mv-ref (the same short go moved against the refresh) at 4x show no late count with it (fpga/stuck/F10-4.md)
  // PLANT_SPD_DCAP on fn-hi is not listed: the '@' byte is read twice in a row from the same SDRAM address, so the stale byte equals the real one (fpga/stuck/F10-6b.md)
  const DCAPP = [['PLANT_GW_ATSIGN', 'gw-door:fn-hi', 'atSign from the fetch byte (kind din or regs)', 60], ['PLANT_GW_ARM', 'gw-door:tape-C-hi', 'only a lower-case letter arms', 90], ['PLANT_SPD_DCAP', 'gw-door:tape-C-var-hi', 'the doors take the stale SDRAM byte at 4x: at a buffer miss, the name\'s first letter', 30]];
  const DMAP = [['PLANT_SPD_HH1X', 'f9-mv-rb', 'h by the 1x formula (kind stop)', 3], ['PLANT_SPD_PAUSEPH', 'f9-dma-int', 'the pause from phase-6 events (kind int)', 12], ...(N === 4 ? [['PLANT_SPD_D24', 'f9-mv-rb', 'D = 24 above 1x (kind din: the read-back; at 2x the CPU is slower than the late byte, 4x only)', 3]] : []), ['PLANT_SPD_IRQEND', 'f9-dma-end', 'a paused tick end - 1 not counted by ts_irq (kind int)', 6]];
  for (const [pl, sc, what, fr = 2] of (G === 'dcapplants' ? DCAPP : G === 'dmaplants1' ? DMAP.filter((p) => p[0] === 'PLANT_SPD_IRQEND') : G === 'dmaplants' ? DMAP : G === 'slowplants' ? SLOWP : PLANTS.filter((p) => (G === 'b2') === (p[0] === 'PLANT_SPD_FQPAT')))) {
    if (process.env.F10_SC || (G !== 'plants' && G !== 'b2' && G !== 'slowplants' && G !== 'dmaplants' && G !== 'dmaplants1' && G !== 'dcapplants')) break;
    const pb = await buildBoardMachine({ ram: 'sdram', plant: pl }), js = traceCached(sc.replace(/-b2$/, '') + '@' + N, fr, { stops: 'after', ticks: true }), ph = RUN + pl.toLowerCase(), b2s = sc.endsWith('-b2');
    const q = spawnSync(pb.exe, [js.prefix, ph, ...(sc === 'contend' ? ['--replay', 'int'] : []), '--hdl-ports', 'F4,FF,odd', '--mach-edge', '0', ...(sc === 'boot-leap' ? ['--map', 3, '--bank2', leapImg] : b2s ? ['--map', 1, '--banks', 5, '--bank2', b2h, '--mem', 1, '--dma', 1] : ['--banks', 5, '--bank2', b2, '--mem', 1, '--dma', 1]), '--speed', N], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
    let found = q.status !== 0, how = 'the bench refused it (exit ' + q.status + ')'; if (process.env.F10_PLV) console.log((q.stdout.match(/(REFRESH|MVFLAGS).*/g) ?? []).join(' | '));
    if (!found) { const rf = /REFRESH gap_max (\d+) late_cnt (\d+)/.exec(q.stdout); const r = compare(js.prefix, ph); if (exitCodeOf(r) !== 0) { found = true; how = 'kind ' + (r.kind ?? '?') + ' at row ' + r.row; } else if (rf && (+rf[2] > 0 || +rf[1] >= 1757)) { found = true; how = 'late_cnt ' + rf[2] + ', gap_max ' + rf[1]; } else { const mf = /MVFLAGS late (\d+) bad (\d+)/.exec(q.stdout); if (mf && (+mf[1] > 0 || +mf[2] > 0)) { found = true; how = 'MVFLAGS late ' + mf[1] + ' bad ' + mf[2]; } } }
    console.log('planted ' + pl + ' (' + what + ') at ' + N + 'x on ' + sc + ': ' + (found ? 'found, ' + how : 'NOT FOUND')); if (!found) fail('planted ' + pl + ' not found');
  }
  if (failed) { console.log('FAILED (' + failed + ') ' + part); process.exit(1); }
  console.log('PASS ' + part + ' in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s'); process.exit(0);
}
if (!['fit', 'speed', 'ticks', 'hdl-ticks'].includes(part)) { console.log('part ' + part + ' is not built yet'); process.exit(77); }
console.log((failed ? 'FAILED (' + failed + ')' : 'PASS') + ' ' + part + ' in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
process.exit(failed ? 1 : 0);
