// Network E3 (fpga/NET_WIRE.md), ours, MIT. One whole scene: the board machine (RTL: T80, ts_net, ts_store), the real boot ROM loading Classic + * commands and
// ROMS/STORAGE.BIN from the card model, then a 2068 program (scenarios-store.mjs net-scene) that sends a line to the Pico's pretend machine 2 (the same C++ the
// Pico runs, on the two pins at 1 Mbaud), reads the answer, raises a report half way through a line, and reads the pretend web page. Then the same with nothing
// wired: it must get to its end with "off" and no freeze. Exit 77 when a needed tool is missing.      node tests/fpga-net-scene.mjs
"use strict";
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), RUN = ROOT + 'out/fpga/net/';
const { toolsOk } = await import('../fpga/sim/t80/lib.mjs');
if (!toolsOk()) { console.log('NOT RUN: yosys, ghdl or verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
const { missingTools, makeCardFromDir } = await import('../fpga/sim/boot/cards.mjs');
const miss = missingTools(); if (miss.length) { console.log('NOT RUN: ' + miss.join(', ') + ' not found'); process.exit(77); }
const { buildBoot } = await import('../fpga/build/boot.mjs'), { makeRoms } = await import('../fpga/build/roms.mjs');
const { write } = await import('../tools/fpga-card.mjs');
const { buildBoardMachine } = await import('../fpga/sim/board/machine_build.mjs');
const { trace } = await import('../fpga/sim/trace/js-trace.mjs');
mkdirSync(RUN, { recursive: true });
let failed = 0; const fail = (m) => { failed++; console.log('FAIL: ' + m); };
const t0 = Date.now(), sec = () => Math.round((Date.now() - t0) / 1000) + ' s';
makeRoms(); buildBoot();
rmSync(RUN + 'card', { recursive: true, force: true });
write(RUN + 'card');
const img = makeCardFromDir('NET', RUN + 'card');
const bench = await buildBoardMachine({ ram: 'sdram', bootRun: true, net: true, log: console.log });
console.log('bench built, ' + sec());

const FRAMES = 100, only = process.argv[2] ?? '';                       // only: run the cases whose name has this text
const js = RUN + 'js';
trace('net-scene', FRAMES, js, { stops: 'after', ticks: true });
for (const [label, speed, helper] of [['with the helper, 1x', 1, true], ['with the helper, 8x', 8, true], ['nothing wired, 8x', 8, false]].filter((c) => c[0].includes(only))) {
  const out = RUN + 'hdl-' + speed + (helper ? '' : '-none');
  const b = spawnSync(bench.exe, [js, out, '--replay', 'stop,int', '--hdl-ports', 'F4,FF,odd,even', '--mach-edge', '0', '--speed', String(speed), '--boot-card', img, '--boot-key', '15', '--visit-every', '0', ...(helper ? ['--net-helper'] : [])], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26, timeout: 1800000 });
  if (b.status !== 0) { fail(label + ': the bench exited ' + b.status + ': ' + (b.stdout + b.stderr).slice(-600)); continue; }
  const boot = b.stdout.split('\n').find((l) => l.startsWith('BOOTRUN ')) ?? '';
  if (!/ banks=5 /.test(boot)) { fail(label + ': the boot did not give Classic + * commands: ' + boot); continue; }
  const ram = readFileSync(out + '.ramend'), at = (a, n = 1) => ram.subarray(ram.length - 49152 + a - 0x4000, ram.length - 49152 + a - 0x4000 + n);
  const v = [...at(0xA000, 11)], end = at(0x9F00)[0], ints = at(0x9F01)[0];
  const text = (a, n) => at(a, n).toString('latin1');
  const [id, status, openErr, sendErr, waiting, number, , , afterReport, webErr] = v;
  const visits = /^VISITS (\d+) max (\d+)/m.exec(b.stdout), wire = /^NETWIRE (\d+) (\d+)/m.exec(b.stdout);
  console.log(`${label}: end ${end}, $D0 ${id}, status ${status}, errors ${openErr} ${sendErr} ${webErr}, answer ${JSON.stringify(text(0xA010, waiting))}, after the report ${JSON.stringify(text(0xA020, afterReport))}, number ${number}, web ${JSON.stringify(text(0xA040, 16))}, ${ints} interrupts, ${visits?.[1]} visits (longest ${visits?.[2]} ticks), line ${wire?.[1]} bytes in ${wire?.[2]} out, ${sec()}`);
  if (end !== 1) fail(label + ': the program did not reach its end');
  if (id !== 1) fail(label + ': $D0 is not 1');
  if (helper) {
    if (openErr || sendErr || number !== 1) fail(label + ': the line was not opened and sent');
    if (text(0xA010, waiting) !== '2 got: HELLO\r') fail(label + ': the answer is wrong');
    if (text(0xA020, afterReport) !== '2 got: CD\r') fail(label + ': the half line was not dropped at the report');
    if (webErr || text(0xA040, 16) !== 'Pretend web page') fail(label + ': the web page is wrong');
  } else {
    if (openErr !== 1 || (status & 8)) fail(label + ': no helper must read as off');
    if (ints < 2) fail(label + ': no interrupts');
  }
}
console.log((failed ? failed + ' failed' : '0 failed') + ' in ' + sec());
process.exit(failed ? 1 : 0);
