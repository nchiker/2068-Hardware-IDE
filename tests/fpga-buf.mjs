// W2 (fpga/MEMORY_WAIT_DESIGN.md 3.5, 5; F-181), ours, MIT. The 128-byte read buffer in front of the SDRAM, at the port (fpga/sim/board/buf_top.v): directed cases and random traffic, every byte a read gives
// compared with the bench's own copy of the memory.
//   node tests/fpga-buf.mjs check    0 wrong bytes, and hits happen
//   node tests/fpga-buf.mjs plants   each planted fault gives a wrong byte from the buffer: a write not updating a present line, no flush at a DMA, video memory buffered, the tag without its bank bits, a fill
//                                    after a flush, the buffer on while the movers are busy, no sweep at power-on
// Exit 77 when Verilator is missing. The speed on LeapNext's benchmarks is a tool, not a test (it needs LeapNext's build): fpga/sim/board/buf_speed.mjs.
"use strict";
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('..', import.meta.url)), part = process.argv[2];
if (part !== 'check' && part !== 'plants') { console.error('usage: node tests/fpga-buf.mjs <check|plants>'); process.exit(2); }
const { toolsOk } = await import('../fpga/sim/t80/lib.mjs');
if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
const { buildBufBench } = await import('../fpga/sim/board/buf_build.mjs');
let failed = 0; const fail = (m) => { failed++; console.log('FAIL: ' + m); };
const run = async (plant, seed, steps, edge = 0) => {
  const exe = await buildBufBench(plant);
  const b = spawnSync(exe, ['check', String(seed), String(steps), String(edge)], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
  const d = /^DIRECTED reads (\d+) hits (\d+) stale (\d+) wrong (\d+)/m.exec(b.stdout), c = /^CHECK reads (\d+) hits (\d+) stale (\d+) wrong (\d+) viol (\d+) gap (\d+)/m.exec(b.stdout);
  if (b.status !== 0 || !d || !c) throw new Error((plant || 'clean') + ': the bench exited ' + b.status + ': ' + (b.stdout + b.stderr).slice(-600));
  const n = (x) => x.slice(1).map(Number);
  return { out: b.stdout, directed: n(d), all: n(c) };
};
if (part === 'check') {
  for (const [seed, edge] of [[1, 0], [2, 1], [3, 2], [4, 3]]) {      // W2 review 2: every clock edge of the machine against the SDRAM clock (the fill crosses)
    const x = await run('', seed, 60000, edge), [reads, hits, stale, wrong, viol, gap] = x.all;
    console.log('seed ' + seed + ', clock edge ' + edge + ': ' + reads + ' reads, ' + hits + ' buffer hits, ' + stale + ' stale, ' + wrong + ' wrong, SDRAM rule breaks ' + viol + ', refresh gap ' + gap);
    if (wrong || viol || gap >= 1757) fail('seed ' + seed + ':\n' + x.out.slice(0, 1500));
    if (hits < 500) fail('seed ' + seed + ': only ' + hits + ' hits in ' + reads + ' reads: the buffer does nothing');
  }
} else {
  for (const [pl, what] of [['PLANT_BUF_NOUPD', 'a write does not update a present line'], ['PLANT_BUF_NOFLUSH', 'no flush at a DMA'], ['PLANT_BUF_VIDEO', 'video memory buffered'], ['PLANT_BUF_NOBANK', 'the tag without its bank bits'],
    ['PLANT_BUF_LATEFILL', 'a fill after a flush'], ['PLANT_BUF_BUSYON', 'the buffer on while the movers are busy'], ['PLANT_BUF_NOSWEEP', 'no sweep at power-on'], ['PLANT_8X_WPASS', 'at 8x a write passes a waiting DMA job']]) {
    const x = await run(pl, 1, 20000);
    if (pl === 'PLANT_8X_WPASS') { if (x.directed[3]) console.log('planted ' + pl + ' (' + what + '): found (' + x.directed[3] + ' wrong bytes in the directed cases, ' + x.all[3] + ' in all)'); else fail('planted ' + pl + ' was not found in the directed cases'); continue; }
    if (x.all[2]) console.log('planted ' + pl + ' (' + what + '): found (' + x.directed[2] + ' stale bytes in the directed cases, ' + x.all[2] + ' in all)'); else fail('planted ' + pl + ' (' + what + ') was not found');
    if (!x.directed[2]) fail('planted ' + pl + ': the directed case for it finds nothing');
  }
}
console.log(failed ? 'FAILED ' + failed : 'ok fpga-buf ' + part);
process.exit(failed ? 1 : 0);
