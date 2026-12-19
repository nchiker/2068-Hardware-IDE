// ts_vclock: where the video chip is. Phase (the tick inside a T-state, 0-7), T in the line (0-223), line (0-261). One count per tick; the frame
// starts at video T 0 of line 0 (frame_start is high in the tick with phase 0 there). The first frame starts at reset: the reset value is the last
// tick of the frame before, so that the CPU's first clock enable (phase 7) produces row 0 and the next tick is video T 0 (F4_BRIEF.md 4.4).
// Bench only: a preload of the counters (snapshots start in the middle of a frame).
// FPGA: three counters, one compare each; about 25 cells (guess).
module ts_vclock (
  input  clk, input tick, input rst,
  output reg [2:0] ph, output reg [7:0] lt, output reg [8:0] line,
  output frame_start
`ifdef TRACE_BENCH
  , input pl_en, input [2:0] pl_ph, input [7:0] pl_lt, input [8:0] pl_line
`endif
);
  localparam [7:0] LAST_T = 8'd223;
  localparam [8:0] LAST_LINE = 9'd261;
  always @(posedge clk) begin
    if (rst) begin ph <= 3'd7; lt <= LAST_T; line <= LAST_LINE; end
`ifdef TRACE_BENCH
    else if (pl_en) begin ph <= pl_ph; lt <= pl_lt; line <= pl_line; end
`endif
    else if (tick) begin
      ph <= ph + 3'd1;
      if (ph == 3'd7) begin
        if (lt == LAST_T) begin lt <= 8'd0; line <= (line == LAST_LINE) ? 9'd0 : line + 9'd1; end
        else lt <= lt + 8'd1;
      end
    end
  end
  assign frame_start = (ph == 3'd0) && (lt == 8'd0) && (line == 9'd0);
endmodule
