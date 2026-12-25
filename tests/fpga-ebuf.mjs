// Step EB (fpga/ENGINE_MEMORY_BRIEF.md 7.1; F-203), ours, MIT. The engine's lines of 4 words: scld2_ebuf, the port and the controller on the SDRAM model (fpga/sim/board/ebuf_top.v), with random engine traffic,
// copies, the display, the CPU and (R2) the sprites' row jobs; every word read and video memory compared with the bench's own copy. Copies alone do not find the ordering faults: the random traffic is what does.
//   node tests/fpga-ebuf.mjs check    every value equal, 0 SDRAM rule breaks, 0 late display lines, every command ends
//   node tests/fpga-ebuf.mjs plants   each planted fault is found
// Exit 77 when Verilator is missing.
"use strict";
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('..', import.meta.url)), part = process.argv[2];
if (part !== 'check' && part !== 'plants') { console.error('usage: node tests/fpga-ebuf.mjs <check|plants>'); process.exit(2); }
const { toolsOk } = await import('../fpga/sim/t80/lib.mjs');
if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
const { buildEbufBench } = await import('../fpga/sim/board/ebuf_build.mjs');
let failed = 0; const fail = (m) => { failed++; console.log('FAIL: ' + m); };
const run = async (plant, seed, commands, edge = 0) => {
  const exe = await buildEbufBench(plant);
  return new Promise((done) => {
    const c = spawn(exe, [String(seed), String(commands), String(edge)], { cwd: ROOT }); let out = '';
    c.stdout.on('data', (d) => out += d); c.stderr.on('data', (d) => out += d);
    c.on('close', (code) => done({ code, out, line: /^EBUF .*$/m.exec(out)?.[0] ?? /^STUCK.*$/m.exec(out)?.[0] ?? '' }));
  });
};
if (part === 'check') {
  for (const [seed, edge] of [[1, 0], [2, 1], [3, 2], [4, 3]]) {       // every clock edge of the machine against the SDRAM clock
    const x = await run('', seed, 600, edge);
    console.log('seed ' + seed + ', clock edge ' + edge + ': ' + x.line);
    if (x.code !== 0 || !x.line.startsWith('EBUF commands 600 ')) fail('seed ' + seed + ':\n' + x.out.slice(0, 1500));
  }
} else {
  const lock = spawn('flock', ['-w', '7200', '/home/charlie.day/Projects/2068-Hardware-IDE/out/.plant.lock', 'sh', '-c', 'echo got; cat']);
  await new Promise((res) => lock.stdout.once('data', res));
  try {
    for (const [pl, what] of [['EB_NOHZ', 'a fetch does not wait for J or the open line'], ['EB_PASS', 'a fetch goes before closed lines'], ['EB_NOKILL', 'a write leaves the read line\'s word marked true'], ['EB_NOFWD', 'J\'s bytes not laid over a hit'],
      ['EB_STALE', 'start does not empty the read lines'], ['EB_IDLE', 'free with a closed line not yet taken'], ['EB_NOFLUSH', 'no flush by silence'], ['EB_MASK', 'word 0\'s byte enables for all four'],
      ['EB_HALF', 'a returned word to the half of the job under way'], ['BURST_AP', 'auto-precharge on word 0'], ['BURST_COL', 'the column stands still'],
      ['R3A_BUFNO', 'every display job into buffer 0'], ['R3A_OWNER', 'the returning words\' owner not delayed'], ['R3A_EWE', 'the display\'s words written into the engine\'s buffer too'], ['PLANT_SPR_HALF', 'a sprite row\'s words in the other half of the buffer']]) {
      const x = await run(pl, 1, 600);
      if (x.code !== 0 && x.line && (pl !== 'PLANT_SPR_HALF' || / sprwrong [1-9]/.test(x.line))) console.log('planted ' + pl + ' (' + what + '): found (' + x.line + ')'); else fail('planted ' + pl + ' (' + what + ') was not found: ' + x.line + x.out.slice(-600));
    }
  } finally { lock.stdin.end(); lock.kill(); }
}
console.log(failed ? 'FAILED ' + failed : 'ok fpga-ebuf ' + part);
process.exit(failed ? 1 : 0);
