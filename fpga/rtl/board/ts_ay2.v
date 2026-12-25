// Ours (fpga/REMAINING_PLAN.md part B1), MIT; JT49 (GPL-3.0 or later, fpga/vendor/jt49/) is the chip. The second AY: hardware registers $80-$8F of the pair $27/$2F, register r is $80 + r, no select
// of its own. core/sound.js is the reference: the AY-3-8912's masks (JT49's), register 14 reads $FF while port A is an input (nothing is connected), 15 always $FF. It is quiet at every report (the gateway's
// door at $0EC8: register 7 = $FF) and at start-up (NEW: mixer off and the three volumes 0). The machine's reset clears it. Its clock enable is the first chip's: one in 16 machine clocks from reset.
// FPGA: a second JT49 (about 416 cells, no block RAM) and about 20 cells.
module ts_ay2 (
  input  clk, input rst,
  input  wr, input [3:0] r, input [7:0] wd,           // a write of register r through the pair
  input  report, input hush,                          // one tick each, from the doors
  output [7:0] q,
  output [9:0] sound
);
  reg [3:0] cnt = 4'd0; reg cen = 1'b0; reg [2:0] hs = 3'd0;
  always @(posedge clk) begin
    if (rst) begin cnt <= 4'd0; cen <= 1'b0; hs <= 3'd0; end
    else begin
      cnt <= cnt + 4'd1; cen <= (cnt == 4'd15);
      if (hush) hs <= 3'd1; else if (hs != 3'd0) hs <= (hs == 3'd4) ? 3'd0 : hs + 3'd1;
    end
  end
  wire quiet = report || hs == 3'd1;                  // register 7 = $FF
  wire seq = hs > 3'd1;                               // volumes 0: registers 8, 9, 10
  wire w = wr || quiet || seq;
  wire [3:0] addr = quiet ? 4'd7 : seq ? {2'b10, hs[1:0] - 2'd2} : r;
  wire [7:0] din = quiet ? 8'hFF : seq ? 8'd0 : wd;
  wire [7:0] jt_dout, ioa_out; wire ioa_oe;
  jt49 #(.CLKDIV(3), .MUTE_NULL_PERIOD(0)) u_jt49 (.rst_n(!rst), .clk(clk), .clk_en(cen), .addr(addr), .cs_n(1'b0), .wr_n(!w), .din(din), .sel(1'b1), .dout(jt_dout),
    .sound(sound), .A(), .B(), .C(), .sample(), .IOA_in(8'hFF), .IOA_out(ioa_out), .IOA_oe(ioa_oe), .IOB_in(8'hFF), .IOB_out(), .IOB_oe());
  assign q = r == 4'd14 ? (ioa_oe ? ioa_out : 8'hFF) : r == 4'd15 ? 8'hFF : jt_dout;
endmodule
