// ts_contend: the CPU's clock enable. Remembers what the last non-stop row was (for the port cycle and, from part 3, the contention rule), and says
// whether the clock edge at the end of this T-state is given or held back. A held edge makes the next row a stop row: T80 keeps its outputs.
// Part 1: the stop comes from the bench (stop_ov); the point rule of F-26 is added in part 3.
// FPGA: a 3-bit counter, three flags and a few gates; about 20 cells before the point rule (guess).
module ts_contend (
  input  clk, input tick, input rst,
  input  [2:0] ph,
  input  mreq_n, input iorq_n, input rfsh_n,
  output reg row_new,          // this row was produced by a clock edge (not a stop row)
  output reg prev_io,          // the previous non-stop row had IORQ
  output cen                   // the CPU's clock enable for the edge that ends this tick
`ifdef TRACE_BENCH
  , input stop_ov_en, input stop_ov
`endif
);
  reg [2:0] stopcnt;           // stop rows still to come, counting the one running
  wire edge_tick = tick && ph == 3'd7;
  wire hold_now = (stopcnt > 3'd1);
  wire stop_now = hold_now;
`ifdef TRACE_BENCH
  wire give = stop_ov_en ? !stop_ov : !stop_now;
`else
  wire give = !stop_now;
`endif
  assign cen = edge_tick && give;
  always @(posedge clk) begin
    if (rst) begin stopcnt <= 3'd0; row_new <= 1'b1; prev_io <= 1'b0; end
    else if (edge_tick) begin
      row_new <= give;
      if (stopcnt != 3'd0) stopcnt <= stopcnt - 3'd1;
      if (row_new) prev_io <= !iorq_n;
    end
  end
endmodule
