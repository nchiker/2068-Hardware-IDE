// Ours (W2), MIT. Builds the read buffer's bench (buf_top.v, buf_bench.cpp); plant: one Verilog define of a planted fault, '' for none.
"use strict";
import { buildBoardBench } from './build.mjs';
export async function buildBufBench(plant = '') {
  const { exe } = await buildBoardBench({ name: 'buf' + (plant ? '-' + plant.toLowerCase() : ''), top: 'buf_top', files: ['fpga/rtl/board/ts_sdram.v', 'fpga/rtl/board/ts_sdram_port.v', 'fpga/sim/sd_model.v', 'fpga/sim/board/buf_top.v'],
    cpp: 'fpga/sim/board/buf_bench.cpp', defines: plant ? [plant] : [] });
  return exe;
}
