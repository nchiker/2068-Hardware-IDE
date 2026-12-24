// Ours (step EB), MIT. Builds the engine buffer's bench (ebuf_top.v, ebuf_bench.cpp); plant: one Verilog define of a planted fault, '' for none.
"use strict";
import { buildBoardBench } from './build.mjs';
export async function buildEbufBench(plant = '') {
  const { exe } = await buildBoardBench({ name: 'ebuf' + (plant ? '-' + plant.toLowerCase() : ''), top: 'ebuf_top',
    files: ['fpga/rtl/board/ts_sdram.v', 'fpga/rtl/board/ts_sdram_port.v', 'fpga/rtl/scld2/scld2_ebuf.v', 'fpga/sim/sd_model.v', 'fpga/sim/board/ebuf_top.v'],
    cpp: 'fpga/sim/board/ebuf_bench.cpp', defines: plant ? [plant] : [] });
  return exe;
}
