// Ours (F7 part 4), MIT. Builds the Verilator bench of the unit fpga-board-load (load_top.v + load_bench.cpp): ts_keys feeding ts_romctl's serial route. Variants: the DIV and GAP of the key stream (16 and 3,686 scaled, or the board's 245
// and 56,448), the planted fault PLANT_NOHOLD (frames 88 and 89 taken outside HOLD), LOADER 0 (the --ram bram build).
"use strict";
import { buildBoardBench } from '../board/build.mjs';
import { ROOT } from '../t80/lib.mjs';

export const SCALED = { div: 16, gap: 3686 }, BOARD = { div: 245, gap: 56448 };
export async function buildLoadBench({ name = 'load', div = 16, gap = 3686, plant = '', loader = 1, log = () => {} } = {}) {
  const files = ['fpga/sim/boot/load_top.v', ...['keys', 'uart_rx', 'keyframe', 'kbframe', 'hidkeys', 'membrane', 'romctl', 'spi'].map((f) => 'fpga/rtl/board/ts_' + f + '.v')];
  return buildBoardBench({ name: name + (plant ? '-' + plant.slice(6).toLowerCase() : ''), top: 'load_top', prefix: 'Vload_top', files, cpp: 'fpga/sim/boot/load_bench.cpp', defines: plant ? [plant] : [],
    args: ['-I' + ROOT + 'fpga/rtl', '-Wno-WIDTH', '-GDIV=' + div, '-GGAP=' + gap, '-GLOADER=' + loader], extra: [ROOT + 'out/fpga/keys.hex'] }, { log });
}
