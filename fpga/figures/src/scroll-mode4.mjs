// Ours, MIT. Measurement behind fpga/figures/scroll-mode4.md: in SCLD 2 mode 4 the engine's command 2 (the whole 64 x 24 text screen up one row, as LeapNext's B4_SCROLL), one letter by command 10 and a row of 64,
// on the machine bench (W2's port) at 1x, 2x and 4x, with the CPU polling $52 or held by the SCLD 2 wait ($55 read, F-166). The lab's charge is core/scld2.js's busy time of the same commands.
// Then (step EB, fpga/ENGINE_MEMORY_BRIEF.md 7.2) the other shapes in modes 1-4, the CPU held: clear, scroll, box, copies 64 x 64, copies of 8 words a row at every shift, 16-colour copies by one dot, a letter.
// Limit: the engine's run at most 1.05 x the lab's busy time, at 2x, 4x, 8x and at 1x held, 0 late lines (1x polled and letters are printed only). Exit 1 when a limit is passed.
// The other shapes at 1x (fpga/EB_CODE_REVIEW.md): "held" means held from the command on (the $55 read 29 T-states after it, by a routine the table pokes and jumps to). The same shapes held by the interpreter's
// own next entry (about 1,470 ticks later, the CPU running until then) are printed too, without a limit: the known difference SC4.
// Changes nothing: the programs are added to the SC4 scenarios at run time. Run: node fpga/figures/src/scroll-mode4.mjs [1|2|4|8 ...] (needs Verilator; one bench at a time).
"use strict";
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url)), RUN = ROOT + 'out/fpga/scld2m/run/', ROM = (n) => readFileSync(ROOT + 'roms/' + n);
const uc = spawnSync('node', ['fpga/ucasm.mjs'], { cwd: ROOT, encoding: 'utf8' }); if (uc.status !== 0) throw new Error(uc.stdout + uc.stderr);
const { makeRoms } = await import('../../build/roms.mjs'), { buildBoot } = await import('../../build/boot.mjs');
const { buildBoardMachine } = await import('../../sim/board/machine_build.mjs');
const { traceCached } = await import('../../sim/trace/js-trace.mjs');
const S = await import('../../sim/trace/scenarios-scld2.mjs');
const { VID } = await import('../../../core/scld2.js');
makeRoms(); buildBoot(); mkdirSync(RUN, { recursive: true });
const cmd = ROM('commands.bin'), pages = Buffer.alloc(0x10000 + cmd.length); cmd.copy(pages, 0x10000); const b2 = RUN + 'meas.b2'; writeFileSync(b2, pages);

const W = 1, DROP = 8, WAIT = 3, DELAY = 4;
export const SCROLLS = 3, LETTERS = 3, ROW = 64, FRAMES = 60;
function program({ setting, held }) {
  const t = [], w = (r, v) => t.push(W, r, v & 255), delay = () => t.push(DELAY, 0);
  const free = () => (held ? t.push(DROP, VID.rdata) : t.push(WAIT));       // poll $52, or a $55 read that the machine holds until the engine is free
  const glyph = (i) => Array.from({ length: 8 }, (_, j) => (i * 29 + j * 71 + 3) & 255);
  const params = (at, v) => { w(VID.pindex, at); v.forEach((x) => w(VID.pdata, x)); };
  const letter = (col, row, i) => { params(16, [...glyph(i), col, row, 0, 7, 0]); w(VID.command, 10); };
  w(0x08, setting); w(VID.regset, 1); w(VID.mode, 4); delay(); delay(); w(VID.window, 0); w(VID.rindex, 0);
  params(29, [0, 7, 0]); params(13, [1]); free();
  for (let k = 0; k < SCROLLS; k++) { w(VID.command, 2); free(); delay(); delay(); delay(); }
  for (let k = 0; k < LETTERS; k++) { letter(k, 23, k); free(); delay(); }
  delay();
  for (let c = 0; c < ROW; c++) { free(); letter(c, 23, c); }
  free();
  return t;
}

// the lab's busy time of every command: the JS reference runs the same program with a counter in the video chip
function lab(name) {
  const m = S.scld2Machine(), runs = [];
  S.loadProgram(m, name, (mm, given) => Object.assign(mm.cpu.state, given));
  m.added.video.slotCounter = new Proxy({ engineEnd: (from, to) => runs.push({ at: from, len: to - from }) }, { get: (o, k) => o[k] ?? (() => {}) });
  for (let f = 0; m.memory.ram[S.DONE] !== 0xA5; f++) { if (f > 600) throw new Error(name + ': the lab run does not end'); m.runFrame(); }
  return runs.filter((r) => r.len > 0);
}

const bench = await buildBoardMachine({ ram: 'sdram', scld2: true });

// ---- a window open (REMAINING_PLAN.md part C, F-211): `node fpga/figures/src/scroll-mode4.mjs window [1|4 ...]`. Window 2 is open in window 0's way; the CPU is held. Three times each: the scroll of window 0,
// and command 5, a copy of 256 x 64 pixels from (0, 112) to (8, 40), whose destination crosses the 20 x 8 window. Limits (the plan's stop point): the scroll at most 1.05 x the lab, the copy at most 2 x.
export const WINDOWS = [{ name: '20x8', at: [20, 8, 20, 8] }, { name: '1x1', at: [30, 10, 1, 1] }], TIMES = 3;
const COPY = [0, 0, 112, 0, 0, 1, 64, 0, 8, 0, 40, 0];
function windowProgram(at, setting) {
  const t = [], w = (r, v) => t.push(W, r, v & 255), delay = () => t.push(DELAY, 0), free = () => t.push(DROP, VID.rdata);
  const params = (from, v) => { w(VID.pindex, from); v.forEach((x) => w(VID.pdata, x)); };
  w(0x08, setting); w(VID.regset, 1); w(VID.mode, 4); delay(); delay();
  w(VID.window, 2); w(VID.rindex, 0); at.forEach((x) => w(VID.rdata, x));
  w(VID.window, 0); w(VID.rindex, 0); params(29, [0, 7, 0]); params(13, [1]); free();
  for (let k = 0; k < TIMES; k++) { w(VID.command, 2); free(); delay(); delay(); delay(); }
  params(0, COPY); params(14, [0]);
  for (let k = 0; k < TIMES; k++) { w(VID.command, 5); free(); delay(); }
  return t;
}
function windowRuns(speeds) {
  const out = [];
  for (const speed of speeds) for (const win of WINDOWS) {
    const table = windowProgram(win.at, Math.log2(speed)), name = 'measw-' + speed + '-' + createHash('sha256').update(Uint8Array.from(table)).digest('hex').slice(0, 8);
    S.SC4_PROGRAMS[name] = () => table;
    const js = traceCached('sc4-' + name, FRAMES, { stops: 'after' }), base = RUN + name;
    const b = spawnSync(bench.exe, [js.prefix, base, '--replay', 'none', '--hdl-ports', 'F4,FF,odd', '--mach-edge', '0', '--banks', '5', '--bank2', b2, '--mem', '1', '--dma', '1', '--sc-dump', base + '.sc', '--no-regs', ...(speed > 1 ? ['--speed', String(speed)] : [])], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
    if (b.status !== 0) throw new Error(name + ': the bench exited ' + b.status + ' ' + b.stdout.slice(-400) + b.stderr.slice(-400));
    const runs = [...b.stdout.matchAll(/^SCRUN (\d+) (\d+) mode (\d+) eff (\d+)/gm)].map((m) => +m[2]).slice(-2 * TIMES), late = +/^SCLD late (\d+)/m.exec(b.stdout)[1];
    const ref = lab(name).map((x) => x.len).slice(-2 * TIMES);
    if (runs.length !== 2 * TIMES || ref.length !== 2 * TIMES) throw new Error(name + ': ' + runs.length + ' engine runs on the bench, ' + ref.length + ' in the lab');
    const mean = (r) => Math.round(r.reduce((a, x) => a + x, 0) / r.length);
    for (const [shape, from, limit] of [['scroll', 0, 1.05], ['copy 256x64', TIMES, 2]]) {
      const hw = mean(runs.slice(from, from + TIMES)), l = mean(ref.slice(from, from + TIMES));
      out.push({ speed, window: win.name, shape, hw, lab: l, ratio: +(hw / l).toFixed(2), limit, late });
      console.log(JSON.stringify(out[out.length - 1]));
    }
  }
  return out;
}
if (process.argv[2] === 'window') {
  const list = process.argv.slice(3).map(Number), rows = windowRuns(list.length ? list : [1, 4]);
  writeFileSync(RUN + 'scroll-window.json', JSON.stringify(rows, null, 1));
  const bad = rows.filter((r) => r.late || r.hw > r.limit * r.lab);
  console.log(bad.length ? 'OVER THE LIMIT: ' + bad.length + ' rows' : 'all limits met');
  process.exit(bad.length ? 1 : 0);
}

const speeds = process.argv.slice(2).map(Number), results = [];
const SPEEDS = speeds.length ? speeds : [1, 2, 4, 8], LIMIT = 1.05, over = [];
for (const speed of SPEEDS) for (const held of [false, true]) {
  const setting = Math.log2(speed), table = program({ setting, held }), name = 'meas-' + speed + (held ? 'h' : 'p') + '-' + createHash('sha256').update(Uint8Array.from(table)).digest('hex').slice(0, 8);
  S.SC4_PROGRAMS[name] = () => table;
  const js = traceCached('sc4-' + name, FRAMES, { stops: 'after' }), out = RUN + name;
  const b = spawnSync(bench.exe, [js.prefix, out, '--replay', 'none', '--hdl-ports', 'F4,FF,odd', '--mach-edge', '0', '--banks', '5', '--bank2', b2, '--mem', '1', '--dma', '1', '--sc-dump', out + '.sc', '--no-regs', ...(speed > 1 ? ['--speed', String(speed)] : [])], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
  if (b.status !== 0) throw new Error(name + ': the bench exited ' + b.status + ' ' + b.stdout.slice(-400) + b.stderr.slice(-400));
  const ramend = readFileSync(out + '.ramend'), done = ramend[ramend.length - 49152 + S.DONE - 0x4000] === 0xA5;
  if (!done) throw new Error(name + ': the program did not end on the bench');
  const runs = [...b.stdout.matchAll(/^SCRUN (\d+) (\d+) mode (\d+) eff (\d+)/gm)].map((m) => ({ at: +m[1], len: +m[2], mode: +m[3], eff: +m[4] })), late = +/^SCLD late (\d+)/m.exec(b.stdout)[1];
  const ref = lab(name), n = SCROLLS + LETTERS + ROW;
  if (runs.length !== n || ref.length !== n) throw new Error(name + ': ' + runs.length + ' engine runs on the bench, ' + ref.length + ' in the lab, wanted ' + n);
  const pick = (r, from, count) => r.slice(from, from + count), mean = (r) => r.reduce((a, x) => a + x.len, 0) / r.length, span = (r) => r[r.length - 1].at + r[r.length - 1].len - r[0].at;
  const row = (r) => pick(r, SCROLLS + LETTERS, ROW);
  results.push({ speed, held, late, eff: Math.max(...runs.map((x) => x.eff)),
    scroll: { hw: mean(pick(runs, 0, SCROLLS)), lab: mean(pick(ref, 0, SCROLLS)), each: pick(runs, 0, SCROLLS).map((x) => x.len) },
    letter: { hw: mean(pick(runs, SCROLLS, LETTERS)), lab: mean(pick(ref, SCROLLS, LETTERS)) },
    row: { hwEngine: mean(row(runs)) * ROW, labEngine: mean(row(ref)) * ROW, hwSpan: span(row(runs)), labSpan: span(row(ref)) } });
  console.log(JSON.stringify(results[results.length - 1]));
}
writeFileSync(RUN + 'scroll-mode4.json', JSON.stringify(results, null, 1));
for (const r of results) {
  const what = 'scroll, mode 4, ' + r.speed + 'x ' + (r.held ? 'held' : 'polled');
  if (r.late) over.push(what + ': ' + r.late + ' late lines');
  if ((r.speed > 1 || r.held) && r.scroll.hw > LIMIT * r.scroll.lab) over.push(what + ': ' + Math.round(r.scroll.hw) + ' ticks, the lab ' + Math.round(r.scroll.lab));
}

// ---- the other shapes (brief 7.2). A shape: its name, the command, its parameters from 0 (or from 16 for a letter), limited.
const w16 = (...v) => v.flatMap((x) => [x & 255, (x >> 8) & 255]);
const copy = (name, sx, sy, dx, dy, w, h) => ({ name, cmd: 5, p: w16(sx, sy, w, h, dx, dy) });
function shapes(mode) {
  const sixteen = mode === 1 || mode === 3, narrow8 = sixteen ? 64 : 32;      // 32 bytes: 8 words a row
  const list = [{ name: 'clear', cmd: 1 }, { name: 'scroll', cmd: 2 }, { name: 'box 64x64', cmd: 4, p: w16(96, 40, 64, 64) },
    copy('copy 64x64, 8 lines up', 96, 48, 96, 40, 64, 64), copy('copy 64x64, 1 line down', 96, 40, 96, 41, 64, 64),
    copy('copy 64x64, 8 dots left', 104, 48, 96, 48, 64, 64), copy('copy 64x64, 3 dots left', 99, 48, 96, 48, 64, 64), copy('copy 64x64, 3 dots right', 96, 48, 99, 48, 64, 64),
    ...[-4, -3, -2, -1, 1, 2, 3, 4].map((s) => copy('copy 8 words a row, ' + s + ' dots', 100 + s, 56, 100, 48, narrow8, 64))];
  if (sixteen) list.push(copy('16 colours, 63x64, 1 dot left', 97, 48, 96, 48, 63, 64), copy('16 colours, 63x64, 1 dot left, far', 97, 120, 96, 48, 63, 64));
  list.push({ name: 'letter', cmd: 10, at: 16, p: [255, 129, 129, 129, 129, 129, 129, 255, 4, 4, 0, 7, 0], free: true });
  return list;
}
// The prompt hold: a routine at PROMPT writes the command, reads $55 at once and goes back into the interpreter (its label next, after di and two ld rr,nn) with HL at the following table entry.
const JUMP = 5, POKE = 6, PROMPT = 0xE000, NEXT = S.ORG + 7;
function promptRoutine(setting0) {
  return [0x3E, VID.command, 0xD3, 0x27, 0x3E, setting0, 0xD3, 0x2F, 0x3E, VID.rdata, 0xD3, 0x27, 0xDB, 0x2F, 0x21, 0, 0, 0xC3, NEXT & 255, NEXT >> 8];
}
function shapeProgram(mode, setting, prompt) {
  const t = [], w = (r, v) => t.push(W, r, v & 255), delay = () => t.push(DELAY, 0), free = () => t.push(DROP, VID.rdata);
  const params = (at, v) => { w(VID.pindex, at); v.forEach((x) => w(VID.pdata, x)); };
  w(0x08, setting); w(VID.regset, 1); w(VID.mode, mode); delay(); delay(); w(VID.window, 0); w(VID.rindex, 0);
  params(29, [0, 7, 0]); params(13, [1]); params(15, [0]); free();
  const poke = (a, v) => t.push(POKE, a & 255, a >> 8, v);
  if (prompt) promptRoutine(0).forEach((v, i) => poke(PROMPT + i, v));
  for (const s of shapes(mode)) {
    if (s.p) params(s.at ?? 0, s.p);
    if (prompt) {
      const back = S.TABLE + t.length + 3 * 4 + 3;                                  // after three pokes and the jump
      poke(PROMPT + 5, s.cmd); poke(PROMPT + 15, back & 255); poke(PROMPT + 16, back >> 8);
      t.push(JUMP, PROMPT & 255, PROMPT >> 8);
    } else { w(VID.command, s.cmd); free(); }
    delay();
  }
  return t;
}
const table = [];
const LATE = '1x, held about 1,470 ticks after the command';
for (const speed of SPEEDS) for (const mode of [1, 2, 3, 4]) for (const prompt of speed === 1 ? [true, false] : [false]) {
  const hold = speed > 1 ? speed + 'x held' : prompt ? '1x, held from the command' : LATE, limited = speed > 1 || prompt;
  const prog = shapeProgram(mode, Math.log2(speed), prompt), list = shapes(mode), name = 'shapes-' + speed + '-' + mode + (prompt ? '-prompt' : '') + '-' + createHash('sha256').update(Uint8Array.from(prog)).digest('hex').slice(0, 8);
  S.SC4_PROGRAMS[name] = () => prog;
  const js = traceCached('sc4-' + name, 2 * FRAMES, { stops: 'after' }), out = RUN + name;
  const b = spawnSync(bench.exe, [js.prefix, out, '--replay', 'none', '--hdl-ports', 'F4,FF,odd', '--mach-edge', '0', '--banks', '5', '--bank2', b2, '--mem', '1', '--dma', '1', '--sc-dump', out + '.sc', '--no-regs', ...(speed > 1 ? ['--speed', String(speed)] : [])], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
  if (b.status !== 0) throw new Error(name + ': the bench exited ' + b.status + ' ' + b.stdout.slice(-400) + b.stderr.slice(-400));
  const ramend = readFileSync(out + '.ramend');
  if (ramend[ramend.length - 49152 + S.DONE - 0x4000] !== 0xA5) throw new Error(name + ': the program did not end on the bench');
  const runs = [...b.stdout.matchAll(/^SCRUN (\d+) (\d+) mode (\d+) eff (\d+)/gm)].map((m) => +m[2]).slice(-list.length), late = +/^SCLD late (\d+)/m.exec(b.stdout)[1];
  const ref = lab(name).map((x) => x.len).slice(-list.length);
  if (runs.length !== list.length || ref.length !== list.length) throw new Error(name + ': ' + runs.length + ' engine runs on the bench, ' + ref.length + ' in the lab, wanted ' + list.length);
  if (late) over.push('shapes, mode ' + mode + ', ' + speed + 'x: ' + late + ' late lines');
  list.forEach((s, i) => {
    const row = { speed, hold, mode, shape: s.name, hw: runs[i], lab: ref[i], ratio: +(runs[i] / ref[i]).toFixed(2), limited: limited && !s.free };
    table.push(row); console.log(JSON.stringify(row));
    if (row.limited && runs[i] > LIMIT * ref[i]) over.push(s.name + ', mode ' + mode + ', ' + hold + ': ' + runs[i] + ' ticks, the lab ' + ref[i]);
  });
}
writeFileSync(RUN + 'shapes.json', JSON.stringify(table, null, 1));
console.log(over.length ? 'OVER THE LIMIT:\n' + over.join('\n') : 'all limits met');
process.exit(over.length ? 1 : 0);
