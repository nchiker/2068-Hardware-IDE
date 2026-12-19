// Ours (F5 part 6), MIT. The per-second readings of the report, in clk_mach, from the crystal's gate (F-49): the gate (ts_board_rst) goes through two registers and its fall ends the second, so every figure is a count in the crystal's
// second: RD, WR, REF (the SDRAM port's free-running counters, low 24 bits, the difference since the last second), AUD (I2S frames, ts_audio's frame_tick), GAP (the longest gap between refreshes in the second, in SDRAM clocks,
// the port's gap_max, cleared by gap_clr after it is read), PEAK (ts_audio's peak, cleared by peak_clr), AS and ACR (F6 part 4: the differences of ts_hdmi's sample and ACR totals, taken into clk_mach, since the last second; 16 bits). Each is held still for the whole next second.
// FPGA: three 24-bit subtractors with registers, a counter, holding registers: about 200 cells (guess).
module ts_stats(input clk, input gate, input [31:0] cnt_rd, input [31:0] cnt_wr, input [31:0] cnt_ref, input frame_tick, input [15:0] gap_max, input [15:0] peak, input [23:0] hd_smp, input [23:0] hd_acr,
  output reg [23:0] rd_s, output reg [23:0] wr_s, output reg [23:0] ref_s, output reg [15:0] aud_s, output reg [15:0] gap_s, output reg [15:0] peak_s, output reg [15:0] as_s, output reg [15:0] acr_s, output reg gap_clr, output reg peak_clr);
  reg g1 = 1'b0, g2 = 1'b0, g3 = 1'b0; reg [23:0] lr = 24'd0, lw = 24'd0, lf = 24'd0; reg [15:0] ac = 16'd0; reg [23:0] ls = 24'd0, la = 24'd0;
  wire sec = g3 && !g2;
  initial begin rd_s = 24'd0; wr_s = 24'd0; ref_s = 24'd0; aud_s = 16'd0; gap_s = 16'd0; peak_s = 16'd0; as_s = 16'd0; acr_s = 16'd0; gap_clr = 1'b0; peak_clr = 1'b0; end
  always @(posedge clk) begin
    g1 <= gate; g2 <= g1; g3 <= g2;
    gap_clr <= sec; peak_clr <= sec;
    if (sec) begin
      rd_s <= cnt_rd[23:0] - lr; lr <= cnt_rd[23:0]; wr_s <= cnt_wr[23:0] - lw; lw <= cnt_wr[23:0]; ref_s <= cnt_ref[23:0] - lf; lf <= cnt_ref[23:0];
      aud_s <= ac + {15'd0, frame_tick}; ac <= 16'd0; gap_s <= gap_max; peak_s <= peak;
      as_s <= hd_smp[15:0] - ls[15:0]; ls <= hd_smp; acr_s <= hd_acr[15:0] - la[15:0]; la <= hd_acr;
    end else if (frame_tick) ac <= ac + 16'd1;
  end
endmodule
