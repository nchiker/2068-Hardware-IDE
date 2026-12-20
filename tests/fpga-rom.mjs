// F7 (fpga/F7_BRIEF.md): ROM sets. One file, one part a unit: node tests/fpga-rom.mjs <spi | boot | map | load | card | leap> (a part is added when it is built). Exit 77 when a needed tool is missing.
//
// spi (Verilator, a few seconds): ts_spi (fpga/rtl/board/ts_spi.v) against a plain bit-level slave and against the SD card model (fpga/sim/spi/sd_card_model.h, written from the brief's section 3 and 4.1):
// edges at both speeds for 256 random bytes (SCK period 4 and 72 clocks, 8 rising edges, MOSI changes at falling edges, BUSY 32 and 576 clocks, CS follows bit 0, reset aborts), the start-up of 4.1 with NCR 0 and 8
// (SDHC v2, CMD17 sectors 0, 1, 4000, CMD18 10-13 and CMD12), SDSC v1, no card, never ready, an error token. Planted: MISO one bit late, FAST before ACMD41 ends, CMD0 with CRC 94: each must fail where expected.
"use strict";
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { have } from '../fpga/tools.mjs';
import { buildBoardBench } from '../fpga/sim/board/build.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PARTS = ['spi'];
const part = process.argv[2];
if (!PARTS.includes(part)) { console.error('usage: node tests/fpga-rom.mjs <' + PARTS.join('|') + '>'); process.exit(2); }
let failed = 0;
const fail = (m) => { failed++; console.log('FAIL: ' + m); };
const t0 = Date.now();

if (part === 'spi') {
  if (!have('verilator')) { console.log('NOT RUN: Verilator not found (set FPGA_TOOLS or see fpga/TOOLS.md)'); process.exit(77); }
  const tb = Date.now();
  const b = await buildBoardBench({ name: 'spi', top: 'ts_spi', prefix: 'Vts_spi', files: ['fpga/rtl/board/ts_spi.v'], cpp: 'fpga/sim/spi/spi_bench.cpp', extra: [ROOT + 'fpga/sim/spi/sd_card_model.h'] });
  console.log('spi bench ' + (b.built ? 'built' : 'up to date') + ' in ' + Math.round((Date.now() - tb) / 1000) + ' s (not counted below)');
  const dir = ROOT + 'out/fpga/spi/'; mkdirSync(dir, { recursive: true });
  const img = dir + 'card.img';
  if (!existsSync(img)) { const a = Buffer.alloc(2200 * 512); let s = 987654321; for (let i = 0; i < a.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; a[i] = s >>> 24; } writeFileSync(img, a); }
  const run = (args) => { const r = spawnSync(b.exe, [img, ...args], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 }); const lines = r.stdout.split('\n'); return { status: r.status, lines, fails: lines.filter((l) => l.startsWith('FAIL ')) }; };
  const base = run([]);
  if (base.status !== 0) fail('the bench exited ' + base.status);
  console.log(base.lines.filter((l) => l.startsWith('PASS ')).length + ' checks passed');
  for (const l of base.fails) fail(l);
  if (!base.lines.some((l) => l === 'RESULT fails=0')) fail('the bench result line is missing or not zero');
  // planted: each must fail where expected
  const plants = [['edge', /^FAIL t2 SDHC NCR 1: CMD17 sector 0 equals the file/], ['fast', /^FAIL t2 SDHC NCR 1: SCK never above 400 kHz/], ['crc', /^FAIL t2 SDHC NCR 1: start-up reaches ready/]];
  for (const [p, want] of plants) { const r = run(['--plant', p]); const hit = r.fails.some((l) => want.test(l)); console.log('planted ' + p + ': ' + (hit ? 'found (' + r.fails.length + ' failing checks)' : 'NOT FOUND')); if (!hit) fail('planted fault ' + p + ' was not found: ' + r.fails.join(' | ')); }
  console.log('spi ' + Math.round((Date.now() - t0) / 1000) + ' s');
}
console.log(failed ? 'FAILED: ' + failed : 'PASS');
process.exit(failed ? 1 : 0);
