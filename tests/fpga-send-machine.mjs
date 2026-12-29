// Ours (send from the PC, fpga/SEND.md), MIT. ts_send with the machine that will use it: T80 runs the real boot ROM, the SDRAM holds the send program, the serial line has real bit times (fpga/sim/boot/send_machine_bench.cpp).
// The unit fpga-send-rtl drives ts_send by itself and cannot see when the CPU samples a port's byte. Exit 77 when a tool is missing.
//   node tests/fpga-send-machine.mjs
"use strict";
import { spawnSync } from 'node:child_process';
import { readdirSync, mkdirSync, writeFileSync, openSync, ftruncateSync, closeSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const { toolsOk, buildBench } = await import('../fpga/sim/t80/lib.mjs');
for (const t of ['mkfs.fat', 'mmd', 'mcopy']) if (spawnSync('which', [t]).status !== 0) { console.log('NOT RUN: ' + t + ' not found'); process.exit(77); }
if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
const { buildBoardBench } = await import('../fpga/sim/board/build.mjs');
const { jt49Files } = await import('../fpga/sim/jt49.mjs');
const { buildBoot } = await import('../fpga/build/boot.mjs');
const { buildSend } = await import('../fpga/build/send.mjs');
const { upload, request, name83, crc32, OP } = await import('../tools/fpga-send.mjs');
buildBoot();
const dir = ROOT + 'out/fpga/send/machine/'; mkdirSync(dir, { recursive: true });
writeFileSync(dir + 'upload.bin', upload(buildSend().bin));
writeFileSync(dir + 'ping.bin', request(OP.ping, 1)); writeFileSync(dir + 'list.bin', request(OP.list, 2, [0, 0, 1, ...name83('CARTS')])); writeFileSync(dir + 'game.dck', Buffer.alloc(321, 7));
const card = dir + 'card.img'; rmSync(card, { force: true }); { const f = openSync(card, 'w'); ftruncateSync(f, 34000 * 1024); closeSync(f); }
for (const [cmd, a] of [['mkfs.fat', ['-F', '32', '-s', '1', card]], ['mmd', ['-i', card, '::/CARTS']], ['mcopy', ['-i', card, dir + 'game.dck', '::/CARTS/GAME.DCK']]]) if (spawnSync(cmd, a).status !== 0) throw new Error(cmd + ' failed');
const list = (d) => readdirSync(ROOT + d).filter((f) => f.endsWith('.v')).sort().map((f) => d + f);
const { verilog } = await buildBench({});
const files = [verilog, ...list('fpga/rtl/stock/'), ...jt49Files().files, ...['rom24k', 'bootrom', 'board_mem', 'gw', 'dma', 'dma_mv', 'doors', 'gateway', 'ay2', 'romctl', 'visit', 'store', 'spi', 'sdram_port', 'sdram', 'send', 'uart_rx', 'net', 'mouseport'].map((f) => 'fpga/rtl/board/ts_' + f + '.v'),
  'fpga/sim/sd_model.v', 'fpga/sim/board/board_machine_top.v'];
const b = await buildBoardBench({ name: 'sendm', top: 'board_machine_top', prefix: 'Vsendm', files, cpp: 'fpga/sim/boot/send_machine_bench.cpp', defines: ['TRACE_BENCH', 'BOARD_BENCH', 'BOOT_RUN', 'SEND_BENCH'], args: ['-Wno-WIDTH'],
  extra: [...jt49Files().inputs, ...list('fpga/rtl/stock/').map((f) => ROOT + f)] }, {});
const r = spawnSync(b.exe, [dir + 'upload.bin', card, dir + 'ping.bin', dir + 'list.bin'], { cwd: ROOT, encoding: 'utf8', timeout: 900000 }); process.stdout.write(r.stdout + r.stderr);
// each reply frame as the PC checks it: the CRC over status, seq, length and data
const frames = [...r.stdout.matchAll(/^(?:upload|reply): \d+ bytes back:(.*)$/gm)].map((m) => Buffer.from(m[1].trim().split(' ').filter(Boolean).map((x) => parseInt(x, 16))));
const good = (f) => { const s = f.indexOf('tx'); if (s < 0 || f.length < s + 10) return null; const n = f.readUInt16LE(s + 4); if (f.length < s + 10 + n || f.readUInt32LE(s + 6 + n) !== crc32(f.subarray(s + 2, s + 6 + n))) return null; return { status: f[s + 2], data: f.subarray(s + 6, s + 6 + n) }; };
const [hello, ping, lst] = frames.map(good);
if (r.status !== 0 || frames.length !== 3 || !hello || !ping || ping.status !== 0 || !lst || lst.status !== 0 || !lst.data.includes('GAME    DCK')) { console.log('FAILED'); process.exit(1); }
console.log('PASS the menu loads the program, and it answers a ping and a list of CARTS');
