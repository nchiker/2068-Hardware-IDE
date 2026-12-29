// Ours (mouse, docs/MOUSE_BORDER_SPRITES_PLAN.md 2.4), MIT. The mouse's three read ports, low byte $DF: A8 = 0 the buttons (active low, bit 1 left, bit 0 right, bits 2-7 read 1), A8 = 1 x (A10 = 0) or y (A10 = 1).
// The bytes are the ones the Pico sends (ts_keys holds them; all $FF = no mouse). on: the added parts are there and no hidden visit runs (gw_on && !vis). Reads only: xio_sel replaces the stock byte of a port read.
// ts_top and fpga/sim/board/board_machine_top.v both use this. FPGA: a comparator and a multiplexer, no state.
module ts_mouseport(input on, input [15:0] a, input [1:0] btn, input [7:0] x, input [7:0] y, output sel, output [7:0] q);
  assign sel = on && a[7:0] == 8'hDF;
`ifdef PLANT_MS_XY
  assign q = !a[8] ? {6'h3F, btn} : a[10] ? x : y;      // planted fault (bench only): x and y swapped
`else
  assign q = !a[8] ? {6'h3F, btn} : a[10] ? y : x;
`endif
endmodule
