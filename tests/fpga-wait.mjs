// W1 (fpga/MEMORY_WAIT_DESIGN.md sections 3 and 5; F-181 to F-185), ours, MIT. Above 1x the CPU may wait for memory: the board bench records the wait ticks of every memory wait (<out>.waits), the JS machine is
// run with those ticks added (js-trace.mjs opts.waits) and every other row must be equal. One part a unit:
//   node tests/fpga-wait.mjs core-2x | core-4x | core-8x    the clean bench: the self-checking program f10-wcheck (write after write, EX (SP),HL, CALL, LDIR, write then read or execute at once); with free memory no wait at all
//   node tests/fpga-wait.mjs jam-2x | jam-4x | jam-8x      the bench built with BENCH_JAM (the CPU's memory jobs held back a random 0 to 47 SDRAM clocks), so the CPU really waits: equal to JS with the waits fed; on jam-2x
//                                               also a change of the ceiling 2x <-> 4x every 997 ticks, reads pending (the program checks itself)
//   node tests/fpga-wait.mjs plants               each planted fault is found: NOHOLD, EARLY (soon_tog one clock early), SOON2X (2x ends the wait at soon_tog), WDROP, OVERTAKE, NOYIELD, NOOVD
//   node tests/fpga-wait.mjs scld-2x | scld-4x | scld-8x    SCLD 2 modes 1-4 at speed: results, video memory and palette equal core/scld2.js, no late line, refresh gap under 1,757
//   node tests/fpga-wait.mjs free                 code review 1: short boxes, $52 polled, the last byte read or written at once, at 1x, 2x, 4x and 8x (mode 4) and in modes 1 to 3
//   node tests/fpga-wait.mjs long | long-8x       boot with the Leap ROM at 2x and 4x | 8x, and 300 frames with interrupts on at 4x | 8x
// Exit 77 when a needed tool is missing.
"use strict";
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), RUN = ROOT + 'out/w1/run/';
const PARTS = ['core-2x', 'core-4x', 'core-8x', 'jam-2x', 'jam-4x', 'jam-8x', 'plants', 'scld-2x', 'scld-4x', 'scld-8x', 'free', 'long', 'long-8x', 'plants-8x', 'doors-8x'], part = process.argv[2];
if (!PARTS.includes(part)) { console.error('usage: node tests/fpga-wait.mjs <' + PARTS.join('|') + '>'); process.exit(2); }
const { toolsOk } = await import('../fpga/sim/t80/lib.mjs');
if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
let failed = 0; const fail = (m) => { failed++; console.log('FAIL: ' + m); };
const t0 = Date.now();
const { buildBoardMachine } = await import('../fpga/sim/board/machine_build.mjs');
const { trace, traceCached } = await import('../fpga/sim/trace/js-trace.mjs');
const { compare, exitCodeOf } = await import('../fpga/sim/trace/compare.mjs');
mkdirSync(RUN, { recursive: true });
const cmd = readFileSync(ROOT + 'roms/commands.bin'), pages = Buffer.alloc(0x10000 + cmd.length); cmd.copy(pages, 0x10000); const b2 = RUN + 'cmd-' + part + '.b2'; writeFileSync(b2, pages);
const leapImg = RUN + 'leap-' + part + '.b2'; { const a = Buffer.alloc(0x6000); readFileSync(ROOT + 'roms/leap-0.rom').copy(a, 0); readFileSync(ROOT + 'roms/leap-1.rom').copy(a, 0x4000); writeFileSync(leapImg, a); }

const figures = (out) => { const w = /^WAITS (\d+) max (\d+) total (\d+)/m.exec(out), r = /REFRESH gap_max (\d+) late_cnt (\d+)/.exec(out); if (!w || !r) throw new Error('the bench printed no WAITS or REFRESH line: ' + out.slice(-300)); const k = /^WCHK (\d+) reads (\d+) held (\d+) writes (\d+) bad yield (\d+) early (\d+) free (\d+)/m.exec(out); if (!k) throw new Error('the bench printed no WCHK line'); const h = /^BUF hits (\d+) stale (\d+)/m.exec(out); if (!h) throw new Error('the bench printed no BUF line'); return { hits: +h[1], stale: +h[2], n: +w[1], max: +w[2], total: +w[3], gap: +r[1], late: +r[2], reads: +k[1], held: +k[2], writes: +k[3], bad: +k[4], yld: +k[5], early: +k[6], free: +k[7], dcap: +(/DCAP (\d+)/.exec(out)?.[1] ?? -1), dext: +(/^DEXT max (\d+)/m.exec(out)?.[1] ?? -1), tape: Math.max(0, ...[...out.matchAll(/^TAPE served (\d+)/gm)].map((m) => +m[1])) }; };      // tape: jobs served to the tape-like user (BENCH_TAPE), to the last 500
// W2 (MEMORY_WAIT_DESIGN.md 5): in every run, every byte the read buffer gives is the memory's (a planted fault's bench is judged by the caller)
function staleCheck(tag, bench, fig) { if (fig.stale && !/plant_/.test(bench.exe)) fail(tag + ': ' + fig.stale + ' of ' + fig.hits + ' bytes from the read buffer are not the memory\'s'); }
const hitText = (fig) => 'buffer hits ' + fig.hits + (fig.hits + fig.reads ? ' (' + (100 * fig.hits / (fig.hits + fig.reads)).toFixed(1) + '% of the reads above 1x)' : '') + ', stale ' + fig.stale;
const readWaits = (f) => new Map(readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => l.split(' ').map(Number)));
// one scenario on a bench at speed n: the JS machine with the bench's waits added. ERRS: the check program's own count, at the end
const REPLAY_INT = ['contend'];      // the request held longer than the HDL counts: its INT rows are replayed
function fed(bench, sc, frames, n, tag, extra = []) {
  const name = sc + '@' + n, out = RUN + tag;
  const mapArgs = sc === 'boot-leap' ? ['--map', 3, '--bank2', leapImg] : ['--banks', 5, '--bank2', b2, '--mem', 1, '--dma', 1];
  const go = (js) => { const b = spawnSync(bench.exe, [js, out, ...(REPLAY_INT.includes(sc) ? ['--replay', 'int'] : []), '--hdl-ports', 'F4,FF,odd', '--mach-edge', '0', ...mapArgs, '--speed', n, ...extra].map(String), { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 }); return b; };
  let js = traceCached(name, frames, { stops: 'after', ticks: true }).prefix;
  let r = null, fig = null, used = 0;
  for (let round = 0; round < 3; round++) {
    const b = go(js);
    if (b.status !== 0) return { ok: false, text: 'the bench exited ' + b.status + ': ' + (b.stdout + b.stderr).slice(-300), fig: null };
    fig = figures(b.stdout); staleCheck(tag, bench, fig);
    let ref = js;
    if (fig.n) { ref = out + '-js'; used = trace(name, frames, ref, { stops: 'after', ticks: true, waits: readWaits(out + '.waits') }).waitsUsed; }
    r = compare(ref, out);
    if (exitCodeOf(r) === 0 || !fig.n) break;
    js = ref;      // the bench takes its inputs and length from the JS rows: once more with the rows that have the waits
  }
  return { ok: exitCodeOf(r) === 0, text: r.text, fig, used, out };      // used: the waits the JS side took from the bench's list
}
// f10-wdma4 (mode 4) or f10-wdma (mode 0) on the bench with the SCLD 2, above 1x the DMA hold waits for the movers in both: no JS rows to compare (the hold is extended), the program counts its own wrong values
function dmaNext(bench, n, tag, sc = 'f10-wdma4') {
  const js = traceCached(sc + '@' + n, 3, { stops: 'after', ticks: true }).prefix, out = RUN + tag;
  const b = spawnSync(bench.exe, [js, out, '--hdl-ports', 'F4,FF,odd', '--mach-edge', '0', '--banks', '5', '--bank2', b2, '--mem', '1', '--dma', '1', '--sc-dump', out + '.sc', '--speed', String(n), '--no-regs'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
  if (b.status !== 0) return { err: 1, iter: 0, fig: { n: 0, bad: 0 }, text: 'the bench exited ' + b.status + ': ' + (b.stdout + b.stderr).slice(-300) };
  const fig = figures(b.stdout), err = word(out, 0x9300), iter = word(out, 0x9302);
  staleCheck(tag, bench, fig);
  return { err, iter, fig, text: err + ' wrong values in ' + iter + ' rounds, waits ' + fig.n + ' (longest ' + fig.max + '), ' + fig.bad + ' wrong against the go clocks, ' + hitText(fig) };
}
const word = (out, a) => { const f = readFileSync(out + '.ramend'), ram = f.subarray(f.length - 49152); return ram[a - 0x4000] | (ram[a + 1 - 0x4000] << 8); };
const show = (tag, x) => { if (!x.fig) { console.log(tag + ': ' + x.text); return; } console.log(tag + ': ' + x.text.split('\n')[0] + ' | waits ' + x.fig.n + ' (longest ' + x.fig.max + ' ticks, ' + x.fig.total + ' in all), gap_max ' + x.fig.gap + ', late_cnt ' + x.fig.late + ', checked against the go clocks: ' + x.fig.reads + ' reads (' + x.fig.held + ' held), ' + x.fig.writes + ' deferred writes, ' + x.fig.bad + ' wrong, ' + hitText(x.fig)); };
// the longest wait a run may show (MEMORY_WAIT_DESIGN.md 5, W2 review 5): at 8x a job in flight, an overdue refresh, an earlier write, a display word and a DMA word, 12 SDRAM clocks each, before the read's own
const WAIT_MAX = { 2: 16, 4: 16, 8: 19 };
const speedOf = (tag) => +(/(\d)x/.exec(tag)?.[1] ?? 4);
const must = (tag, x, { free = false, errs = null, hits = 0, n = speedOf(tag) } = {}) => {
  show(tag, x);
  if (!x.ok) { fail(tag + ': not equal to JS with the waits fed:\n' + x.text.split('\n').slice(0, 20).join('\n')); return; }
  if (x.fig.n && x.used !== x.fig.n) fail(tag + ': the JS machine used ' + x.used + ' of the bench\'s ' + x.fig.n + ' waits');
  if (x.fig.hits < hits) fail(tag + ': ' + x.fig.hits + ' bytes from the read buffer, at least ' + hits + ' wanted (the program reads what it has just read)');
  if (x.fig.yld) fail(tag + ': ' + x.fig.yld + ' CPU or DMA jobs went after one while a display word waited');
  if (x.fig.early) fail(tag + ': ' + x.fig.early + ' DMA holds ended with the movers busy');
  if (x.fig.bad) fail(tag + ': ' + x.fig.bad + ' waits or take strobes differ from the value worked out from the go clock');
  if (x.fig.late || x.fig.gap >= 1757) fail(tag + ': late_cnt ' + x.fig.late + ', gap_max ' + x.fig.gap);
  if (x.fig.max > WAIT_MAX[n]) fail(tag + ': a wait of ' + x.fig.max + ' ticks, at most ' + WAIT_MAX[n]);
  if (free && x.fig.n) fail(tag + ': ' + x.fig.n + ' waits with free memory (wanted 0)');
  if (errs !== null) { const e = word(x.out, 0x9300), it = word(x.out, 0x9302); console.log(tag + ': the program counted ' + e + ' wrong values in ' + it + ' rounds'); if (e !== 0 || it === 0) fail(tag + ': wrong values ' + e + ', rounds ' + it); }
};

const SPEED = +(/-(\d)x$/.exec(part)?.[1] ?? 0);
if (part.startsWith('core-')) {
  const n = SPEED, b = await buildBoardMachine({ ram: 'sdram' });
  must('f10-wcheck at ' + n + 'x', fed(b, 'f10-wcheck', 3, n, part + '-wcheck'), { free: n < 8, errs: 0, hits: 30000 });      // at 8x every SDRAM read waits, two ticks with free memory
  // W3: contention at one tick a T-state (code and data in $4000-$7FFF)
  if (n === 8) must('contend at 8x', fed(b, 'contend', 2, n, part + '-contend'), {});
  // W2 review 1: a byte read twice, a DMA over it, read again; and the same with the DMA not emptying the read buffer, which must be found (the only check of the machine's own dma_go wiring)
  must('f10-wbuf at ' + n + 'x', fed(b, 'f10-wbuf', 3, n, part + '-wbuf'), { errs: 0, hits: 100 });
  { const x = fed(await buildBoardMachine({ ram: 'sdram', plant: 'PLANT_BUF_NOFLUSH' }), 'f10-wbuf', 3, n, part + '-plant_buf_noflush');
    const e = x.fig ? word(x.out, 0x9300) : 0, st = x.fig ? x.fig.stale : 0;
    if (e && st) console.log('planted PLANT_BUF_NOFLUSH on f10-wbuf at ' + n + 'x: found (' + e + ' wrong values counted by the program, ' + st + ' stale bytes)'); else fail('planted PLANT_BUF_NOFLUSH was not found on f10-wbuf at ' + n + 'x: ' + e + ' wrong values, ' + st + ' stale'); }
  must('f10-wdma at ' + n + 'x', fed(b, 'f10-wdma', 3, n, part + '-wdma'), { errs: 0 });
  // W1: the same with the copy's end in the display RAM: the hold above 1x does not wait for a piece's last display byte, so the fetch right after it must still find it
  // at 8x the hold also waits for a piece's last display byte (W3): longer than JS's, so no JS rows to compare; the program's own count is the check
  const dmad = (bench, tag) => { const x = fed(bench, 'f10-wdmad', 3, n, tag); return { x, e: x.fig ? word(x.out, 0x9300) : -1, it: x.fig ? word(x.out, 0x9302) : 0 }; };
  if (n < 8) must('f10-wdmad at ' + n + 'x', fed(b, 'f10-wdmad', 3, n, part + '-wdmad'), { errs: 0 });
  else {
    const { x, e, it } = dmad(b, part + '-wdmad');
    show('f10-wdmad at 8x (not compared)', x);
    // review 4: a hold too long gives right bytes too, so it has its own limit: at most 3 ticks over the lab's
    if (e || !it || !x.fig || x.fig.bad || x.fig.stale || x.fig.late || !(x.fig.dext >= 1 && x.fig.dext <= 3)) fail('f10-wdmad at 8x: ' + e + ' wrong values in ' + it + ' rounds, longest hold over the lab\'s ' + x.fig?.dext + ' ticks');
    else console.log('f10-wdmad at 8x: 0 wrong values in ' + it + ' rounds, the hold at most ' + x.fig.dext + ' ticks over the lab\'s');
    const p = dmad(await buildBoardMachine({ ram: 'sdram', plant: 'PLANT_8X_LASTBYTE' }), part + '-plant_8x_lastbyte');
    if (p.e > 0) console.log('planted PLANT_8X_LASTBYTE on f10-wdmad at 8x: found (' + p.e + ' wrong values)'); else fail('planted PLANT_8X_LASTBYTE was not found on f10-wdmad at 8x: ' + p.e + ' wrong values in ' + p.it + ' rounds');
  }
  if (n === 4) {      // planted: the copy's last byte (at 8x the hold waits for it: PLANT_8X_LASTBYTE above is that speed's), a display byte, lands 16 ticks late; the hold does not wait for it, so the program must count the old instruction
    const x = fed(await buildBoardMachine({ ram: 'sdram', plant: 'PLANT_WAIT_LASTLATE' }), 'f10-wdmad', 3, n, part + '-plant_wait_lastlate');
    const e = x.fig ? word(x.out, 0x9300) : 0;
    if (e !== 0) console.log('planted PLANT_WAIT_LASTLATE on f10-wdmad: found (' + e + ' wrong values)'); else fail('planted PLANT_WAIT_LASTLATE was not found on f10-wdmad: ' + x.text.slice(0, 200));
  }
  // code review 5: the same DMA scenario with a user on the tape's port
  const bt = await buildBoardMachine({ ram: 'sdram', plant: 'BENCH_TAPE' });
  const xt = fed(bt, 'f10-wdma', 3, n, part + '-wdma-tape');
  must('f10-wdma at ' + n + 'x with a tape-like user', xt, { errs: 0 });
  // a test that cannot tell whether its load ran is no test: 3 frames at one job every 100 to 163 ticks are about 10,000 jobs
  const TAPE_MIN = 5000, served = xt.fig ? xt.fig.tape : 0;
  console.log('f10-wdma at ' + n + 'x with a tape-like user: at least ' + served + ' tape jobs served');
  if (served < TAPE_MIN) fail('the tape-like user was served ' + served + ' jobs at ' + n + 'x, wanted at least ' + TAPE_MIN);
}
if (part.startsWith('jam-')) {
  { const n = SPEED, x = dmaNext(await buildBoardMachine({ ram: 'sdram', scld2: true, plant: 'BENCH_DJAM' }), n, part + '-wdma4');
    console.log('a DMA whose last word is the next instruction, DMA jobs held back, at ' + n + 'x: ' + x.text);
    if (x.err || !x.iter || !x.fig.n || x.fig.bad) fail('f10-wdma4 at ' + n + 'x: ' + x.text); }
  { const n = SPEED, x = dmaNext(await buildBoardMachine({ ram: 'sdram', scld2: true, plant: 'BENCH_DJAM' }), n, part + '-wdma0', 'f10-wdma');      // code review 2
    console.log('the same in mode 0 at ' + n + 'x: ' + x.text);
    if (x.err || !x.iter || x.fig.bad) fail('f10-wdma (mode 0) at ' + n + 'x: ' + x.text); }
  const n = SPEED, b = await buildBoardMachine({ ram: 'sdram', plant: 'BENCH_JAM' });
  for (const [sc, frames] of [['f10-wcheck', 3], ['f10-loop', 2], ['f10-bank3', 2], ['int-mix', 2], ['f10-drop', 2]]) {
    const x = fed(b, sc, frames, n, part + '-' + sc);
    must(sc + ' at ' + n + 'x, jammed', x, sc === 'f10-wcheck' ? { errs: 0 } : {});
    if (sc === 'f10-wcheck' && x.fig && (!x.fig.held || !x.fig.writes)) fail(part + ': no held read or no deferred write was checked');
    if (sc === 'f10-wcheck' && x.fig && !x.fig.n) fail(part + ': the CPU never waited: the jam does nothing');
  }
  if (part === 'jam-2x' || part === 'jam-8x') {
    const top = part === 'jam-2x' ? 4 : 8, js = traceCached('f10-wcheck@' + (top / 2), 4, { stops: 'after', ticks: true }).prefix, out = RUN + 'flip' + top;
    const r = spawnSync(b.exe, [js, out, '--hdl-ports', 'F4,FF,odd', '--mach-edge', '0', '--banks', '5', '--bank2', b2, '--mem', '1', '--dma', '1', '--speed', String(top), '--ceil-flip', '997'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
    if (r.status !== 0) fail('ceiling flip: the bench exited ' + r.status + ': ' + (r.stdout + r.stderr).slice(-300));
    else { const f = figures(r.stdout); staleCheck('flip', b, f); const e = word(out, 0x9300), it = word(out, 0x9302); console.log((top / 2) + 'x <-> ' + top + 'x every 997 ticks with reads pending: ' + e + ' wrong values in ' + it + ' rounds, waits ' + f.n + ' (longest ' + f.max + ')'); if (e || !it || !f.n) fail('ceiling flip: wrong values ' + e + ', rounds ' + it + ', waits ' + f.n); }
  }
}
if (part === 'plants') {
  for (const [pl, n, what] of [['PLANT_WAIT_NOHOLD', 4, 'the hold ignored'], ['PLANT_WAIT_EARLY', 4, 'soon_tog one clock early'], ['PLANT_WAIT_SOON2X', 2, '2x ends the wait at soon_tog'], ['PLANT_WAIT_WDROP', 4, 'a write dropped while one is pending'], ['PLANT_WAIT_OVERTAKE', 4, 'a read overtakes a write'],
    ['PLANT_WAIT_TAKECL', 4, 'the take strobes left at c_last']]) {
    const x = fed(await buildBoardMachine({ ram: 'sdram', plant: pl + ',BENCH_JAM' }), 'f10-wcheck', 3, n, pl.toLowerCase());
    const e = x.fig ? word(x.out, 0x9300) : 0, bad = x.fig ? x.fig.bad : 0;
    if (!x.ok || e || bad) console.log('planted ' + pl + ' (' + what + ') at ' + n + 'x: found (' + (e ? 'the program counted ' + e + ' wrong values; ' : '') + (bad ? bad + ' wrong against the go clocks; ' : '') + x.text.split('\n')[0].slice(0, 120) + ')'); else fail('planted ' + pl + ' (' + what + ') was not found at ' + n + 'x');
  }
}
if (part.startsWith('scld-') || part.startsWith('plants') || part === 'free') {
  const uc = spawnSync('node', ['fpga/ucasm.mjs'], { cwd: ROOT, encoding: 'utf8' }); if (uc.status !== 0) { console.log(uc.stdout + uc.stderr); process.exit(1); }
  const { makeRoms } = await import('../fpga/build/roms.mjs'), { buildBoot } = await import('../fpga/build/boot.mjs'); makeRoms(); buildBoot();
  const S = await import('../fpga/sim/trace/scenarios-scld2.mjs');
  const run = (bench, name, n, tag) => {
    const frames = reference(name).frames + 2;      // the JS runs at 1x, the bench faster: enough
    const js = traceCached('sc4-' + name, frames, { stops: 'after', ticks: true }), out = RUN + tag;      // version 2 rows: the bench counts and checks the waits there
    const b = spawnSync(bench.exe, [js.prefix, out, '--replay', 'none', '--hdl-ports', 'F4,FF,odd', '--mach-edge', '0', '--banks', 5, '--bank2', b2, '--mem', 1, '--dma', 1, '--sc-dump', out + '.sc', '--speed', n, '--no-regs'].map(String), { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
    if (b.status !== 0) throw new Error(tag + ': the bench exited ' + b.status + ': ' + (b.stdout + b.stderr).slice(-300));
    const dump = readFileSync(out + '.sc'), ramFile = readFileSync(out + '.ramend'), ram = ramFile.subarray(ramFile.length - 49152);
    const num = (re) => { const m = re.exec(b.stdout); if (!m) throw new Error(tag + ': the bench did not print ' + re); return m.slice(1).map(Number); };
    const fg = figures(b.stdout); staleCheck(tag, bench, fg);
    return { ram, video: dump.subarray(0, 524288), pal: dump.subarray(524288), late: num(/^SCLD late (\d+)/m)[0], mv: num(/MVFLAGS late (\d+) bad (\d+)/), eff: num(/^SCEFF (\d+)/m)[0], fig: fg, done: ram[S.DONE - 0x4000] === 0xA5 };
  };
  const refs = {};
  const reference = (name) => refs[name] ??= (() => {
    const m = S.scld2Machine(); S.loadProgram(m, name, (mm, given) => Object.assign(mm.cpu.state, given));
    let f = 0;
    while (m.memory.ram[S.DONE] !== 0xA5) { m.runFrame(); if (++f > 600) throw new Error('the JS reference of ' + name + ' does not end'); }
    const v = m.added.video, pal = new Uint8Array(768); for (let k = 0; k < 256; k++) pal.set(v.colour(k), 3 * k);
    return { ram: m.memory.ram.slice(0x4000, 0x10000), video: v.ram, pal, frames: f };
  })();
  const differences = (hw, js) => {
    const out = [], d = (what, a, b, lo, hi) => { let k = 0, at = -1; for (let i = lo; i < hi; i++) if (a[i] !== b[i]) { k++; if (at < 0) at = i; } if (k) out.push(what + ': ' + k + ' bytes differ, first at ' + at + ' (' + a[at] + ', JS ' + b[at] + ')'); };
    if (!hw.done) out.push('the program did not end');
    d('results', hw.ram, js.ram, S.RESULTS - 0x4000, 0xFF00 - 0x4000); d('DMA destination', hw.ram, js.ram, S.DMA_DST - 0x4000, S.DMA_DST + 3 * S.DMA_LEN - 0x4000);
    d('video memory', hw.video, js.video, 0, 524288); d('palette', hw.pal, js.pal, 0, 768);
    if (hw.mv[0] || hw.mv[1]) out.push('MVFLAGS late ' + hw.mv[0] + ' bad ' + hw.mv[1]);
    return out;
  };
  const line = (x) => 'speed code up to ' + x.eff + ', waits ' + x.fig.n + ' (longest ' + x.fig.max + ', ' + x.fig.total + ' ticks), late lines ' + x.late + ', late_cnt ' + x.fig.late + ', gap_max ' + x.fig.gap + ', checked ' + x.fig.reads + ' reads, ' + x.fig.writes + ' deferred writes, ' + x.fig.bad + ' wrong, yield broken ' + x.fig.yld + ', DMA holds ended early ' + x.fig.early + ', commands ended with a write under way ' + x.fig.free + ', ' + hitText(x.fig);
  // code review 1: one free program: equal to JS, and the JS side shows that the case is the one meant (no read gives the value set before the box, every write stays)
  const freeRun = (bench, mode, setting, tag) => {
    const name = 'w1-free-' + mode + '-' + setting, x = run(bench, name, [1, 2, 4, 8][setting], tag), js = reference(name), d = differences(x, js);
    const each = S.FREE_READS + S.FREE_WRITES, res = (ram, i) => ram[S.RESULTS - 0x4000 + i];
    let reads = 0, writes = 0, stale = 0;
    for (let g = 0; g < S.FREE_WIDTHS.length; g++) for (let i = 0; i < each; i++) { const v = res(js.ram, g * each + i); if (res(x.ram, g * each + i) !== v) i < S.FREE_READS ? reads++ : writes++; if (i < S.FREE_READS ? v === 0x5A : v !== 0x3C) stale++; }
    return { x, d, reads, writes, stale, text: 'mode ' + mode + ' at ' + [1, 2, 4, 8][setting] + 'x: ' + reads + ' of ' + 4 * S.FREE_READS + ' reads and ' + writes + ' of ' + 4 * S.FREE_WRITES + ' writes differ from JS' };
  };
  if (part === 'free') {
    const b = await buildBoardMachine({ ram: 'sdram', scld2: true });
    for (const [mode, setting] of S.FREE_PROGRAMS) {
      const r = freeRun(b, mode, setting, 'free-' + mode + '-' + setting);
      console.log(r.text + ', ' + line(r.x));
      if (r.stale) fail(r.text + ': the JS reference itself shows ' + r.stale + ' old values: the program does not test what it says');
      if (r.d.length) fail(r.text + ': ' + r.d.join('; '));
      if (r.x.late || r.x.fig.late || r.x.fig.gap >= 1757 || r.x.fig.bad || r.x.fig.yld || r.x.fig.early || r.x.fig.free) fail('mode ' + mode + ' setting ' + setting + ': ' + line(r.x));
      if (r.x.eff !== setting) fail('mode ' + mode + ': the CPU ran at speed code ' + r.x.eff + ', wanted ' + setting);
    }
  } else if (part === 'plants-8x') {      // W3: the places where a T-state of one tick needed its own rule, each planted; PLANT_8X_WPASS is in fpga-buf, PLANT_8X_LASTBYTE in core-8x
    const found = (pl, what, how) => { if (how) console.log('planted ' + pl + ' (' + what + ') at 8x: found (' + how + ')'); else fail('planted ' + pl + ' (' + what + ') was not found at 8x'); };
    for (const [pl, sc, frames, what] of [['PLANT_8X_NSTOP', 'contend', 2, 'contention from the latched values'], ['PLANT_8X_DMAGO', 'f10-wdma', 3, 'the DMA hold starting one T-state late']]) {
      const x = fed(await buildBoardMachine({ ram: 'sdram', plant: pl }), sc, frames, 8, pl.toLowerCase());
      found(pl, what, x.ok ? '' : x.text.split('\n')[0].slice(0, 120));
    }
    { const x = fed(await buildBoardMachine({ ram: 'sdram', plant: 'PLANT_8X_WDEF,BENCH_JAM' }), 'f10-wcheck', 3, 8, 'plant_8x_wdef');
      const e = x.fig ? word(x.out, 0x9300) : 0, bad = x.fig ? x.fig.bad : 0;
      found('PLANT_8X_WDEF', 'a deferred write holding the CPU one tick late', !x.ok || e || bad ? (e ? 'the program counted ' + e + ' wrong values; ' : '') + (bad ? bad + ' wrong against the go clocks; ' : '') + x.text.split('\n')[0].slice(0, 120) : ''); }
    // the request dropped late at the acknowledge (js-trace.mjs keeps it on the row of a one-tick acknowledge), and W2's two plants that a buffer hit hid: each beside the clean bench on the same scenario.
    // The doors' scenario reads its own keyboard (--hdl-ports all): the JS rows are not in step with 30 frames of waits.
    const clean = await buildBoardMachine({ ram: 'sdram' });
    const counts = (x) => x.fig ? 'DCAP ' + x.fig.dcap + ', waits ' + x.fig.n + ' (longest ' + x.fig.max + '), late_cnt ' + x.fig.late + ', gap_max ' + x.fig.gap + ', ' + x.fig.bad + ' wrong against the go clocks, ' + x.fig.hits + ' buffer hits' : x.text.slice(0, 120);
    for (const [pl, sc, frames, extra, what] of [['PLANT_8X_ACKLATE', 'int-mix', 2, [], 'the acknowledge drops the request a tick late'], ['PLANT_SPD_DCAP', 'gw-door:tape-C-var-hi', 30, ['--hdl-ports', 'all'], 'the doors take the stale SDRAM byte'], ['PLANT_SPD_SLOT1X', 'f10-miss', 2, [], 'refresh on the 1x slot at speed']]) {
      const c = fed(clean, sc, frames, 8, pl.toLowerCase() + '-clean', extra);
      console.log('clean ' + sc + ' at 8x: ' + c.text.split('\n')[0].slice(0, 100) + ' | ' + counts(c));
      if (!c.ok || c.fig.late || c.fig.bad) fail('the clean bench on ' + sc + ' at 8x: ' + c.text.slice(0, 600));
      const x = fed(await buildBoardMachine({ ram: 'sdram', plant: pl }), sc, frames, 8, pl.toLowerCase(), extra);
      console.log(pl + ' on ' + sc + ' at 8x: ' + counts(x));
      // a refresh on the 1x slot cannot give a wrong byte where the CPU waits for its memory: at 8x it shows only as a longer wait (every read of f10-miss on the clean bench waits 2 ticks)
      found(pl, what, !x.ok ? (pl === 'PLANT_8X_ACKLATE' && !x.text.includes('kind int') ? '' : x.text.split('\n')[0].slice(0, 120)) : x.fig.late ? 'late_cnt ' + x.fig.late : x.fig.bad ? x.fig.bad + ' wrong against the go clocks' : pl === 'PLANT_SPD_SLOT1X' && c.fig.max === 2 && x.fig.max > 2 ? 'longest wait ' + x.fig.max + ' ticks, clean ' + c.fig.max : '');
    }
    { const bench = await buildBoardMachine({ ram: 'sdram', scld2: true, plant: 'PLANT_8X_SCWAIT' }), d = differences(run(bench, 'join', 8, 'plant_8x_scwait'), reference('join'));
      found('PLANT_8X_SCWAIT', 'an SCLD 2 register answered at once not holding the CPU', d.join('; ').slice(0, 200)); }
  } else if (part === 'plants') {
    for (const setting of [0, 1, 2, 3]) {      // code review 1: m_idle left out
      const r = freeRun(await buildBoardMachine({ ram: 'sdram', scld2: true, plant: 'PLANT_EJIDLE' }), 4, setting, 'plant_ejidle-' + setting);
      // R3a review: the count of commands ending with a write under way sees it at every speed; the wrong bytes show at 1x (above it the faster CPU's read comes late enough since the port got faster)
      if (r.x.fig.free && (setting || r.reads || r.writes)) console.log('planted PLANT_EJIDLE ($52 says free with a write waiting): found (' + r.x.fig.free + ' commands ended with a write under way; ' + r.text + ')'); else fail('planted PLANT_EJIDLE was not found: ' + r.x.fig.free + ' commands ended with a write under way; ' + r.text);
    }
    { const x = dmaNext(await buildBoardMachine({ ram: 'sdram', scld2: true, plant: 'PLANT_WAIT_MVGUARD,BENCH_DJAM' }), 4, 'plant_wait_mvguard', 'f10-wdma');      // code review 2
      if (x.err) console.log('planted PLANT_WAIT_MVGUARD (mode 0 above 1x does not wait for the movers): found (' + x.text + ')'); else fail('planted PLANT_WAIT_MVGUARD was not found: ' + x.text); }
    for (const [pl, what, name, seen] of [['PLANT_WAIT_NOYIELD', 'yield stuck at 0', 'w1-fill-4', (x) => x.late || x.mv[0] || x.fig.yld], ['PLANT_WAIT_NOOVD', 'the overdue refresh off', 'w1-busy-4', (x) => x.fig.gap >= 1757],
      ['PLANT_WAIT_SHORTBLK', 'a short DMA piece blocks', 'w1-tiny-4', (x) => !x.done || x.late || x.fig.gap >= 1757]]) {
      let found = false, how = '';
      try { const x = run(await buildBoardMachine({ ram: 'sdram', scld2: true, plant: pl }), name, 4, pl.toLowerCase()); found = !!seen(x); how = line(x); } catch (e) { found = true; how = e.message.slice(0, 200); }
      if (found) console.log('planted ' + pl + ' (' + what + ') on ' + name + ': found (' + how + ')'); else fail('planted ' + pl + ' (' + what + ') was not found on ' + name + ': ' + how);
    }
    { // R3a review: the DMA's go inside the display's left-over fetch after a switch to mode 0, tied to the line by the program itself, at 1x
      const name = 'w1-mode0t', js = reference(name), c = run(await buildBoardMachine({ ram: 'sdram', scld2: true }), name, 1, 'mode0t-clean'), d = differences(c, js);
      console.log('clean ' + name + ' at 1x: ' + (d.length ? 'DIFFERENT' : 'equal to JS') + ', MVFLAGS ' + c.mv.join(' ') + ', ' + line(c));
      if (d.length || c.fig.early || c.mv[0] || c.mv[1]) fail('the clean bench on ' + name + ': ' + d.join('; ') + ', ' + line(c));
      const x = run(await buildBoardMachine({ ram: 'sdram', scld2: true, plant: 'PLANT_WAIT_MVHOLD0' }), name, 1, 'plant_wait_mvhold0'), e = differences(x, js);
      if (e.length && x.fig.early) console.log('planted PLANT_WAIT_MVHOLD0 (mv_hold off after a switch to mode 0) on ' + name + ' at 1x: found (' + e[0] + '; ' + line(x) + ')'); else fail('planted PLANT_WAIT_MVHOLD0 was not found on ' + name + ': ' + line(x));
    }
    for (const plant of ['', 'PLANT_BUF_NOFLUSH']) {      // W2 review 1, in the SCLD 2 machine (mode 4)
      const x = dmaNext(await buildBoardMachine({ ram: 'sdram', scld2: true, plant }), 4, (plant || 'clean').toLowerCase() + (plant ? '-wbuf4' : '-wbuf4-plants'), 'f10-wbuf4');
      if (!plant) { console.log('f10-wbuf4: ' + x.text); if (x.err || !x.iter || x.fig.stale || x.fig.hits < 100) fail('f10-wbuf4: ' + x.text); }
      else if (x.err && x.fig.stale) console.log('planted PLANT_BUF_NOFLUSH on f10-wbuf4: found (' + x.text + ')'); else fail('planted PLANT_BUF_NOFLUSH was not found on f10-wbuf4: ' + x.text);
    }
    { const x = dmaNext(await buildBoardMachine({ ram: 'sdram', scld2: true, plant: 'PLANT_WAIT_DMAOVER,BENCH_DJAM' }), 4, 'plant_wait_dmaover');
      if (x.err || x.fig.bad) console.log('planted PLANT_WAIT_DMAOVER (a read overtakes a DMA write): found (' + x.text + ')'); else fail('planted PLANT_WAIT_DMAOVER was not found: ' + x.text); }
  } else {
    const n = SPEED, b = await buildBoardMachine({ ram: 'sdram', scld2: true });
    let bufHits = 0;
    for (const name of ['join', 'dma-a', 'dma-b', 'dma-c', 'short-1', 'short-2', 'short-3', 'short-4', 'late-4', 'late-2', 'w1-busy-2', 'w1-busy-4', 'w1-fill-4', 'w1-tiny-4', 'w1-mode0', 'r1-records', 'r1-draw1']) {
      const x = run(b, name, n, part + '-' + name), d = differences(x, reference(name));
      console.log(name + ' at ' + n + 'x: ' + (d.length ? 'DIFFERENT' : 'equal to JS') + ', ' + line(x));
      if (d.length) fail(name + ' at ' + n + 'x: ' + d.join('; '));
      if (x.late || x.fig.late || x.fig.gap >= 1757) fail(name + ' at ' + n + 'x: late lines ' + x.late + ', late_cnt ' + x.fig.late + ', gap_max ' + x.fig.gap);
      if (x.fig.yld) fail(name + ' at ' + n + 'x: ' + x.fig.yld + ' CPU or DMA jobs went after one while a display word waited');
      if (x.fig.early) fail(name + ' at ' + n + 'x: ' + x.fig.early + ' DMA holds ended with the movers busy');
      if (x.fig.free) fail(name + ' at ' + n + 'x: ' + x.fig.free + ' commands ended with a write of the engine\'s under way');
      if (x.fig.bad) fail(name + ' at ' + n + 'x: ' + x.fig.bad + ' waits or take strobes differ from the go clocks');
      if (x.fig.max > WAIT_MAX[n]) fail(name + ' at ' + n + 'x: a wait of ' + x.fig.max + ' ticks');
      if (x.eff !== Math.log2(n)) fail(name + ' at ' + n + 'x: the CPU ran at speed code ' + x.eff);
      bufHits += x.fig.hits;
    }
    console.log('the SCLD 2 runs at ' + n + 'x: ' + bufHits + ' bytes from the read buffer in all');
    if (bufHits < 10000) fail('the SCLD 2 runs at ' + n + 'x: only ' + bufHits + ' bytes from the read buffer');
  }
}
// review 3: the parts with no other run at 8x, each 2 frames against JS with the waits fed (the tape 4: it starts and stops). They read their ports in the HDL (--hdl-ports all).
if (part === 'doors-8x') {
  const b = await buildBoardMachine({ ram: 'sdram' });
  for (const [sc, frames] of [['f10-beep', 2], ['f10-tape', 4], ['f10-tape-lo0', 4], ['f9-cmd', 2], ['f9-dma-int', 2], ['f9-dma-end', 2], ['f10-exrom', 2], ['f10-sweep', 2]]) must(sc + ' at 8x', fed(b, sc, frames, 8, 'door-' + sc, ['--hdl-ports', 'all']), {});
}
if (part === 'long' || part === 'long-8x') {
  const b = await buildBoardMachine({ ram: 'sdram' });
  const eight = part === 'long-8x';      // a part of its own: each round of the 300 frames at 8x takes about 20 minutes and 5 GB
  // A port the JS rows supply (even ports: the keyboard) and a replayed INT are read at JS's rows, which are only in step with the bench as far as its waits are in the rows: each round of fed() gets about one frame further.
  // Below 8x free memory gives no waits. At 8x every free read waits: the boot reads its own keyboard (--hdl-ports all), and f10-wint is compared for 2 frames and runs its 300 frames on its own count.
  for (const n of eight ? [8] : [2, 4]) must('boot with the Leap ROM at ' + n + 'x', fed(b, 'boot-leap', 20, n, 'leap-' + n, n < 8 ? [] : ['--hdl-ports', 'all']), { free: n < 8 });
  // the machine's own interrupt: the ROM's frame counter is the number of frames less 1 (review 2: a replayed INT from rows without the waits lost almost half of them)
  const frames = (tag, out, n) => { const got = word(out, 0x5C78); console.log(tag + ': FRAMES ' + got + ' after ' + n + ' frames'); if (got !== n - 1) fail(tag + ': FRAMES ' + got + ', wanted ' + (n - 1) + ': interrupts lost'); };
  if (!eight) { const x = fed(b, 'f10-wint', 300, 4, 'wint-4'); must('f10-wint, 300 frames at 4x', x, { free: true, errs: 0 }); if (x.out) frames('f10-wint at 4x', x.out, 300); }
  else {
    const x2 = fed(b, 'f10-wint', 2, 8, 'wint-8', ['--hdl-ports', 'all']); must('f10-wint, 2 frames at 8x', x2, { errs: 0 });
    const js = traceCached('f10-wint@8', 300, { stops: 'after', ticks: true }).prefix, out = RUN + 'wint-8-long';
    const r = spawnSync(b.exe, [js, out, '--hdl-ports', 'all', '--mach-edge', '0', '--banks', '5', '--bank2', b2, '--mem', '1', '--dma', '1', '--speed', '8'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
    if (r.status !== 0) fail('f10-wint, 300 frames at 8x: the bench exited ' + r.status + ': ' + (r.stdout + r.stderr).slice(-300));
    else {
      const f = figures(r.stdout), e = word(out, 0x9300), it = word(out, 0x9302); staleCheck('wint-8-long', b, f);
      console.log('f10-wint, 300 frames at 8x (not compared): ' + e + ' wrong values in ' + it + ' rounds, waits ' + f.n + ' (longest ' + f.max + '), ' + f.bad + ' wrong against the go clocks, late_cnt ' + f.late + ', gap_max ' + f.gap + ', ' + hitText(f));
      if (e || it < 1000 || !f.n || f.bad || f.late || f.gap >= 1757 || f.max > WAIT_MAX[8]) fail('f10-wint, 300 frames at 8x');
      frames('f10-wint at 8x', out, 300);
    }
  }
}
console.log((failed ? 'FAILED (' + failed + ')' : 'PASS') + ' ' + part + ' in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
process.exit(failed ? 1 : 0);
