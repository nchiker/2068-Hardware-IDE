// ts_dpram16k: 16,384 x 8, two ports. A: the CPU (read and write; a write lands at the edge it is asked at). B: the picture (read only). Port A's read
// register loads on every edge that is not a write (a write row has no read; Gowin's DPB cannot read before it writes), B's always, so the data of an address is there one tick after the address (inferred block RAM: 8 of the 2K x 8 blocks of the GW2AR-18).
// No collision rule: the machine never reads and writes the same address at the same edge (F-27, at 1x: writes in phase 6, picture reads in phases 0-1; above 1x a write can meet a picture read: at worst one wrong picture byte for one frame).
// Bench only: a backdoor to fill and read it.
module ts_dpram16k (
  input clk, input tick,
  input [13:0] a_addr, input a_we, input [7:0] a_din, output reg [7:0] a_q,
  input [13:0] b_addr, output reg [7:0] b_q
`ifdef TRACE_BENCH
  , input bd_we, input [13:0] bd_addr, input [7:0] bd_din, output [7:0] bd_q
`endif
);
  reg [7:0] mem [0:16383];
  always @(posedge clk) if (tick) begin
    if (a_we) mem[a_addr] <= a_din;
    else a_q <= mem[a_addr];                       // no read on a write edge (the CPU never reads a write row): Gowin's block RAM has no read-before-write mode, so this is the plain 'normal' mode
  end
  always @(posedge clk) if (tick) b_q <= mem[b_addr];
`ifdef TRACE_BENCH
  always @(posedge clk) if (bd_we) mem[bd_addr] <= bd_din;
  assign bd_q = mem[bd_addr];
`endif
endmodule
