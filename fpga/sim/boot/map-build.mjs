// Ours (F7 part 3), MIT. Builds the Verilator bench of the unit fpga-rom-map: board_machine_top with BOOT_RUN (and one planted fault, or none) and fpga/sim/boot/map_bench.cpp. The boot ROM image is the
// bench's: the parameters BOOT_F0-F5 point at out/fpga/rom/maptest0-5.hex (read when the bench starts, so a new image needs no rebuild).
"use strict";
import { readdirSync } from 'node:fs';
import { ROOT, buildBench } from '../t80/lib.mjs';
import { jt49Files } from '../jt49.mjs';
import { buildBoardBench } from '../board/build.mjs';

const list = (dir) => readdirSync(ROOT + dir).filter((f) => f.endsWith('.v')).sort().map((f) => dir + f);
export const PLANTS = ['PLANT_NOGUARD', 'PLANT_ROMWR', 'PLANT_LATCH'];
export async function buildMapBench(plant = '', { log = () => {} } = {}) {
  if (plant && !PLANTS.includes(plant)) throw new Error('unknown plant ' + plant);
  const { verilog } = await buildBench({ log });
  const files = [verilog, ...list('fpga/rtl/stock/'), ...jt49Files().files, 'fpga/rtl/board/ts_rom24k.v', 'fpga/rtl/board/ts_bootrom.v', 'fpga/rtl/board/ts_board_mem.v', 'fpga/rtl/board/ts_gw.v', 'fpga/rtl/board/ts_dma.v', 'fpga/rtl/board/ts_dma_mv.v', 'fpga/rtl/board/ts_doors.v', 'fpga/rtl/board/ts_gateway.v', 'fpga/rtl/board/ts_ay2.v', 'fpga/rtl/board/ts_romctl.v', 'fpga/rtl/board/ts_visit.v', 'fpga/rtl/board/ts_store.v', 'fpga/rtl/board/ts_uart_rx.v', 'fpga/rtl/board/ts_net.v', 'fpga/rtl/board/ts_mouseport.v', 'fpga/rtl/board/ts_spi.v',
    'fpga/rtl/board/ts_sdram_port.v', 'fpga/rtl/board/ts_sdram.v', 'fpga/sim/sd_model.v', 'fpga/sim/board/board_machine_top.v'];
  const extra = [...jt49Files().inputs, ...list('fpga/rtl/stock/').map((f) => ROOT + f), ROOT + 'fpga/sim/boot/maptest.asm'];
  const bf = (k) => '-GBOOT_F' + k + '="out/fpga/rom/maptest' + k + '.hex"';
  return buildBoardBench({ name: 'map' + (plant ? '-' + plant.slice(6).toLowerCase() : ''), top: 'board_machine_top', prefix: 'Vmap', files, cpp: 'fpga/sim/boot/map_bench.cpp', defines: ['TRACE_BENCH', 'BOARD_BENCH', 'BOOT_RUN', ...(plant ? [plant] : [])],
    args: ['-Wno-WIDTH', bf(0), bf(1), bf(2), bf(3), bf(4), bf(5)], extra }, { log });
}
