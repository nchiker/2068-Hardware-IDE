// Reads the SDF that Gowin writes after place and route (out/fpga/build/sd/impl/pnr/sd.sdf, which build.mjs asks for) and says which SDRAM signals have their register in the
// I/O cell (F1b follow-up, decision F-15; ours, MIT). Not a test: a report for figures/sdram-tester.md.
// Reading: a register in the pin's I/O cell is joined to the I/O buffer with an interconnect delay of exactly 0.000 and nothing between; a register in a logic cell, or a
// register followed by a LUT (for example an inverter in front of the output enable), shows a non-zero delay or a LUT. This is Gowin's own report of what it placed (V); it
// is not a timing measurement and says nothing about the chip.
"use strict";
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const sdf = readFileSync(process.argv[2] || ROOT + 'out/fpga/build/sd/impl/pnr/sd.sdf', 'utf8');
const ic = [];                                   // [from, to, max delay]
for (const l of sdf.split('\n')) {
  const m = /\(INTERCONNECT (\S+) (\S+) \(([-\d.]+):([-\d.]+):([-\d.]+)\)\)/.exec(l);
  if (m) ic.push([m[1].replace(/\\/g, ''), m[2].replace(/\\/g, ''), Number(m[5])]);
}
const into = new Map(), from = new Map();
for (const [a, b, d] of ic) { if (!into.has(b)) into.set(b, []); into.get(b).push([a, d]); if (!from.has(a)) from.set(a, []); from.get(a).push([b, d]); }
const flop = (pin) => /\/Q$/.test(pin) && !/\/Q[01]$/.test(pin);
const res = { 'out (cs, ras, cas, we)': [0, 0], 'out (address)': [0, 0], 'out (bank)': [0, 0], 'out (dqm, F5)': [0, 0], 'out (write data, dq_o)': [0, 0], 'enable (dq_oen)': [0, 0], 'in (read data, dq_r)': [0, 0] };
const bump = (k, ok) => { res[k][ok ? 0 : 1]++; };
const notes = [];
for (const [pin, srcs] of into) {
  let m;
  if ((m = /^O_sdram_(cs_n|ras_n|cas_n|wen_n)_obuf\/I$/.exec(pin)) || (m = /^O_sdram_(addr|ba|dqm)_(\d+)_obuf\/I$/.exec(pin))) {
    const k = m[2] === undefined ? 'out (cs, ras, cas, we)' : m[1] === 'addr' ? 'out (address)' : m[1] === 'dqm' ? 'out (dqm, F5)' : 'out (bank)';
    const [s, d] = srcs[0]; bump(k, flop(s) && d === 0);
  } else if (/^IO_sdram_dq_\d+_iobuf\/I$/.test(pin)) { const [s, d] = srcs[0]; bump('out (write data, dq_o)', flop(s) && d === 0); }
  else if (/^IO_sdram_dq_\d+_iobuf\/OEN$/.test(pin)) { const [s, d] = srcs[0]; bump('enable (dq_oen)', flop(s) && d === 0); }
}
for (const [pin, dsts] of from) if (/^IO_sdram_dq_\d+_iobuf\/O$/.test(pin)) { const ok = dsts.some(([b, d]) => /\/D$/.test(b) && d === 0); bump('in (read data, dq_r)', ok); }
const clk = [...into].filter(([p]) => /^O_sdram_clk_obuf\/I$/.test(p)).map(([, s]) => s[0]);
console.log('SDRAM signals with the register in the I/O cell (in cell / elsewhere), from ' + (process.argv[2] || 'out/fpga/build/sd/impl/pnr/sd.sdf') + ':');
for (const [k, [a, b]] of Object.entries(res)) console.log('  ' + k.padEnd(28) + a + ' / ' + b);
{ const all = Object.values(res).reduce((a, [x]) => a + x, 0), n = Object.values(res).reduce((a, [x, y]) => a + x + y, 0); console.log('  total in the I/O cell: ' + all + ' of ' + n); }
console.log('  chip clock: ' + (clk.length ? 'driven by ' + clk[0][0] + ' (delay ' + clk[0][1] + ')' : 'no O_sdram_clk_obuf found'));
