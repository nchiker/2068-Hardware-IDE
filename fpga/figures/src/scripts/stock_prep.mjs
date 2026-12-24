// Makes the two source folders that stock_gowin.tcl and stock_open.ys read, from the repo alone (F4 end review, finding 4):
//   out/fpga/stock_t80/  the vendored T80 VHDL with patches 0002 (the interrupt-acknowledge output, F-26) , 0003 (the cycle kind in T1, F-97) and 0004 (the interrupt enable out, storage S2) applied; not 0001 (bench only)
//   out/fpga/jt49/       the vendored JT49 with its patches (fpga/sim/jt49.mjs, F-40)
// Run it before the Gowin or Yosys script:  node fpga/figures/src/scripts/stock_prep.mjs
"use strict";
import { mkdirSync, copyFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { jt49Files } from '../../../sim/jt49.mjs';

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const OUT = ROOT + 'out/fpga/stock_t80/';
rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true });
for (const f of ['T80_Pack', 'T80_Reg', 'T80_MCode', 'T80_ALU', 'T80', 'T80s']) copyFileSync(ROOT + 'fpga/vendor/t80/' + f + '.vhd', OUT + f + '.vhd');
for (const p of ['0002-t80s-intack-out', '0003-t80s-cycle-kind', '0004-t80s-inte-out']) {
  const r = spawnSync('patch', ['-p1', '-s', '-i', ROOT + 'fpga/vendor/t80/patches/' + p + '.patch'], { cwd: OUT, encoding: 'utf8' });
  if (r.status !== 0) { console.error('patch ' + p + ' does not apply:\n' + r.stdout + r.stderr); process.exit(1); }
}
console.log(OUT + '\n' + jt49Files().dir);
