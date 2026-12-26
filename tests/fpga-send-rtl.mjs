// Ours (send from the PC, fpga/SEND.md), MIT. ts_send in Verilator (fpga/sim/boot/send_bench.cpp). Exit 77 when a tool is missing.
//   node tests/fpga-send-rtl.mjs
"use strict";
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const { toolsOk } = await import('../fpga/sim/t80/lib.mjs');
if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
const { buildBoardBench } = await import('../fpga/sim/board/build.mjs');
const b = await buildBoardBench({ name: 'send', top: 'ts_send', prefix: 'Vts_send', files: ['fpga/rtl/board/ts_send.v'], cpp: 'fpga/sim/boot/send_bench.cpp', args: ['-Wno-WIDTH'] });
const r = spawnSync(b.exe, [], { cwd: ROOT, encoding: 'utf8' }); process.stdout.write(r.stdout);
if (r.status !== 0 || !r.stdout.includes('RESULT fails=0')) { console.log('FAILED'); process.exit(1); }
