// Ours (F5 part 2), MIT. Builds the machine bench (F4's fpga/sim/machine/machine_bench.cpp) with the board's memory (F5_BRIEF.md part 2: the machine bench's -DBOARD_MEM build): ts_machine and ts_board_mem
// (ROM in block RAM; RAM in the SDRAM through ts_sdram_port and sd_model.v, or with ram = 'bram' in block RAM) in fpga/sim/board/board_machine_top.v, on two clocks.
// F4's bench file is read, never changed: a copy with the two-clock evaluation is made in out/fpga/board/ (every top->eval() becomes ev(), which after a rising edge of clk also gives clk_sd its four rising
// edges, the first one together with clk's; plus the option --mach-edge N: the SDRAM clock has run N edges before the machine's first, as the bench of the SDRAM port varies the alignment).
//   import { buildBoardMachine } from '../fpga/sim/board/machine_build.mjs';   const { exe } = await buildBoardMachine({ ram: 'sdram' });
"use strict";
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { ROOT, buildBench } from '../t80/lib.mjs';
import { jt49Files } from '../jt49.mjs';
import { buildBoardBench, BOARD_OUT } from './build.mjs';

const list = (dir) => readdirSync(ROOT + dir).filter((f) => f.endsWith('.v')).sort().map((f) => dir + f);
const HELPER = `
static int prevclk = 0, machEdge = 0;
static void ev() {
  if (top->clk && !prevclk) { top->clk_sd = 1; top->eval(); for (int i = 0; i < 3; i++) { top->clk_sd = 0; top->eval(); top->clk_sd = 1; top->eval(); } top->clk_sd = 0; top->eval(); }
  else top->eval();
  prevclk = top->clk;
}
`;

export function boardMachineSource() {
  let s = readFileSync(ROOT + 'fpga/sim/machine/machine_bench.cpp', 'utf8');
  s = s.replace(/top->eval\(\)/g, 'ev()');
  s = s.replace('static void tick_eval()', HELPER + 'static void tick_eval()');
  if (!s.includes('static void ev()')) throw new Error('machine_bench.cpp: tick_eval not found');
  s = s.replace('    else { fprintf(stderr, "unknown option %s\\n", a.c_str()); return 2; }', '    else if (a == "--mach-edge" && i + 1 < argc) { machEdge = atoi(argv[++i]); }\n    else { fprintf(stderr, "unknown option %s\\n", a.c_str()); return 2; }');
  if (!s.includes('--mach-edge')) throw new Error('machine_bench.cpp: the unknown-option line was not found');
  s = s.replace('  top = new Vmachine;\n', '  top = new Vmachine;\n  top->clk_sd = 0; top->clk = 0; for (int i = 0; i < machEdge; i++) { top->clk_sd = 1; top->eval(); top->clk_sd = 0; top->eval(); }\n');
  if (!s.includes('machEdge; i++')) throw new Error('machine_bench.cpp: new Vmachine not found');
  if (process.env.BOARD_DEBUG) s = s.replace('  top->mbd_we = 0;\n  ', '  top->mbd_we = 0; { int bad = 0, nz = 0; for (int a = 0; a < 32768; a++) { top->mbd_addr = a; top->eval(); if (top->mbd_q != jram[hm + 16384 + a]) bad++; if (jram[hm + 16384 + a]) nz++; } fprintf(stderr, "preload readback: %d bad, %d nonzero\\n", bad, nz); }\n  ');
  return s;
}

export async function buildBoardMachine({ ram = 'sdram', log = () => {} } = {}) {
  const { verilog } = await buildBench({ log });
  const name = 'machine-' + ram, dir = BOARD_OUT + name + '/';
  mkdirSync(dir, { recursive: true });
  const cpp = dir + 'bench.cpp', src = boardMachineSource();
  let have = ''; try { have = readFileSync(cpp, 'utf8'); } catch {}
  if (have !== src) writeFileSync(cpp, src);
  const files = [verilog, ...list('fpga/rtl/stock/'), ...jt49Files().files, 'fpga/rtl/board/ts_rom24k.v', 'fpga/rtl/board/ts_board_mem.v', 'fpga/rtl/board/ts_sdram_port.v', 'fpga/rtl/board/ts_sdram.v', 'fpga/sim/sd_model.v', 'fpga/sim/board/board_machine_top.v'];
  const extra = [...jt49Files().inputs, ...list('fpga/rtl/stock/').map((f) => ROOT + f), ROOT + 'fpga/sim/machine/machine_bench.cpp'];
  return buildBoardBench({ name, top: 'board_machine_top', prefix: 'Vmachine', files, cpp, defines: ['TRACE_BENCH', 'BOARD_BENCH', ...(ram === 'bram' ? ['RAM_BRAM'] : [])], args: ['-Wno-WIDTH'], extra }, { log });
}
