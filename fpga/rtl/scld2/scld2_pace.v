// Ours (engine core measurement, fpga/ENGINE_BRIEF.md F-70), MIT. The pacing debt: the engine stays busy for P = ceil(252 n / 125) clocks after the clock c0 of the command write, n the command's
// tally of simulator slots. The debt's value in clock c0 + k (k >= 1) is 252 * S_k - 125 * k, S_k the slots reported in clocks c0 .. c0 + k - 1: loaded with 252 v - 125 at the edge that ends c0 (start),
// then 252 v - 125 added at every edge while the engine runs or the debt is positive. 252 v = (v << 8) - (v << 2): no multiplier. The negative end saturates at -2^29. busy = run | (debt > 0).
// Slots are reported (v) while run is high; run falls after the last report. A stop (command 0) or a mode write clears the debt and keeps it 0 until the next command write, even while the
// work in progress finishes, so busy = run then (before the mid-step review the debt was cleared and then built up again from the remaining slots).
module scld2_pace (
  input clk, input rst,
  input start,            // the clock c0 in which a command write is performed
  input clr,              // command 0 or a mode write performed: debt := 0 (work in progress finishes)
  input run,              // real work in progress
  input [9:0] v,          // slots reported in this clock
  output busy
);
  reg signed [29:0] debt;
  reg cut;                // a stop or mode write since the last command write: the rest of the work is not paced (JS busyUntil = 0); real work only (mid-step review)
`ifdef PLANT_PACE
  wire signed [29:0] add = $signed({12'b0, v, 8'b0}) - $signed({18'b0, v, 2'b0}) - 30'sd124;
`else
  wire signed [29:0] add = $signed({12'b0, v, 8'b0}) - $signed({18'b0, v, 2'b0}) - 30'sd125;
`endif
  wire signed [30:0] sum = {debt[29], debt} + {add[29], add};
  wire signed [29:0] sat = (sum < -31'sd536870912) ? -30'sd536870912 : sum[29:0];
  always @(posedge clk) begin
    if (rst || clr) begin debt <= 30'sd0; cut <= 1'b1; end
    else if (start) begin debt <= add; cut <= 1'b0; end
`ifdef PLANT_STOP
    else if (run || debt > 0) debt <= sat;           // the fault found by the mid-step review: the debt builds up again after a stop
`else
    else if (!cut && (run || debt > 0)) debt <= sat;
`endif
  end
  assign busy = run | (debt > 0);
endmodule
