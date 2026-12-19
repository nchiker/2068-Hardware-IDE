// Ours (F1b), MIT.
`include "ts_modes.vh"
// The test pattern without the board parts: raster of one of the seven modes, pattern, report text with a live frame count.
// Modes 5 and 6 (the clock tests) show tp_clk_lines' rows from cvals, the measured values from the crystal's domain (taken over by ts_xsamp); frames_o is the frame counter for tp_meas.
// HDMI = 1 (modes 2, 3 and 5; F6 part 3): ts_tone makes 44,100 samples a second from this clock and ts_hdmi carries them (ts_modes.vh: TS_HNUM / TS_HDEN, the AVI VIC TS_HVIC, the ACR CTS TS_HCTS, N 6272); modes 2 and 3
// get one more text row (the tone line) and say HDMI in the sync row. TONE_SEG is the tone's segment length in samples (44,100 = a second; the bench shortens it). tone_n counts the tone's strobes; n_* are ts_hdmi's totals.
// Bench only: with TONE_NUM_PLANT defined the tone's NUM is 8, which makes the sample rate wrong (the unit expects its check to fail).
module tp_core #(parameter MODE=0, HDMI=0, TONE_SEG=44100)(input clk, input rst, output [9:0] tmds_r, output [9:0] tmds_g, output [9:0] tmds_b, output frame_tick, input [165:0] cvals, output [23:0] frames_o,
  output [31:0] tone_n, output [31:0] n_smp, output [31:0] n_acr, output [7:0] n_ur, output [7:0] n_ov);
  reg [23:0] frames = 0;
  assign frames_o = frames;
  always @(posedge clk) if (frame_tick) frames <= frames + 24'd1;
  function [7:0] hx(input [3:0] n); hx = (n < 4'd10) ? 8'h30 + {4'd0, n} : 8'h37 + {4'd0, n}; endfunction
  localparam [255:0] BLANK = {32{8'h20}};
  wire [255:0] live = {"FRAME COUNT ", hx(frames[23:20]), hx(frames[19:16]), hx(frames[15:12]), hx(frames[11:8]), hx(frames[7:4]), hx(frames[3:0]), {14{8'h20}}};
  wire [8191:0] lines;
  generate if (MODE >= 5) begin : clk_rows
    wire [165:0] vals_p; ts_xsamp #(166) xv(.clk(clk), .d(cvals), .q(vals_p));
    tp_clk_lines #(MODE) tl(.vals(vals_p), .frames(frames), .lines(lines));
  end else begin : std_rows
    if (HDMI) begin : hd_rows
      assign lines = {`TS_L0, `TS_L1, `TS_L2, `TS_L3, `TS_L4, `TS_L5, `TS_L6, `TS_L7, `TS_L8H, live, `TS_LH, {21{BLANK}}};
    end else begin : dvi_rows
      assign lines = {`TS_L0, `TS_L1, `TS_L2, `TS_L3, `TS_L4, `TS_L5, `TS_L6, `TS_L7, `TS_L8, live, {22{BLANK}}};
    end
  end endgenerate
  // the tone and its strobe (HDMI only)
`ifdef TONE_NUM_PLANT
  localparam TNUM = 8;
`else
  localparam TNUM = `TS_HNUM;
`endif
  wire t_stb; wire [15:0] t_l, t_r;
  generate if (HDMI) begin : tone
    ts_tone #(.NUM(TNUM), .DEN(`TS_HDEN), .SEG(TONE_SEG)) tn(.clk(clk), .rst(rst), .smp_stb(t_stb), .smp_l(t_l), .smp_r(t_r), .n(tone_n));
  end else begin : no_tone
    assign t_stb = 1'b0; assign t_l = 16'd0; assign t_r = 16'd0; assign tone_n = 32'd0;
  end endgenerate
  ts_screen #(`TS_HA, `TS_HF, `TS_HS, `TS_HB, `TS_VA, `TS_VF, `TS_VS, `TS_VB, `TS_HNEG, `TS_VNEG, 1, `TS_TX0, 40, (HDMI && MODE < 5) ? 11 : 10, HDMI, `TS_HVIC, 6272, `TS_HCTS)
    screen(.clk(clk), .rst(rst), .lines(lines), .bg_rgb(24'd0), .tmds_r(tmds_r), .tmds_g(tmds_g), .tmds_b(tmds_b), .frame_tick(frame_tick),
      .smp_stb(t_stb), .smp_l(t_l), .smp_r(t_r), .n_smp(n_smp), .n_acr(n_acr), .n_ur(n_ur), .n_ov(n_ov));
endmodule
