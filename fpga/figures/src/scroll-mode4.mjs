// Ours, MIT. Measurement behind fpga/figures/scroll-mode4.md: in SCLD 2 mode 4 the engine's command 2 (the whole 64 x 24 text screen up one row, as LeapNext's B4_SCROLL), one letter by command 10 and a row of 64,
// on the machine bench (W2's port) at 1x, 2x and 4x, with the CPU polling $52 or held by the SCLD 2 wait ($55 read, F-166). The lab's charge is core/scld2.js's busy time of the same commands.
// Changes nothing: the programs are added to the SC4 scenarios at run time. Run: node fpga/figures/src/scroll-mode4.mjs [1|2|4 ...] (needs Verilator; one bench at a time).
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
const speeds = process.argv.slice(2).map(Number), results = [];
for (const speed of speeds.length ? speeds : [1, 2, 4]) for (const held of [false, true]) {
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
