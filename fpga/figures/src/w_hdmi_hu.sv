// Measurement wrapper (ours, MIT): hdl-util/hdmi (commit 517e214, MIT OR Apache-2.0, read only from ~/fpga-src/hdmi-candidates/hdlutil, not vendored)
// built twice for F-52: w_hdmi_hu_a = true HDMI (data islands, ACR, audio sample packets, AVI / audio / SPD InfoFrames, 44.1 kHz 16-bit),
// w_hdmi_hu_d = the same module with DVI_OUTPUT = 1 (video only). The difference is the cost of HDMI signalling with sound.
// VIDEO_ID_CODE 1 (640 x 480, 800 x 525). Inputs from one shift register; cx, cy XOR-reduced to one pin; tmds through hdl-util's
// own GW_IDE branch (three OSER10). The wrapper costs the same in both builds, so it cancels in the difference.
module w_hdmi_hu_core #(parameter bit DVI = 1'b0) (input clk, input clk5, input clka, input si, output [2:0] tmds, output tmds_clock, output so);
  logic [56:0] sr; always_ff @(posedge clk) sr <= {sr[55:0], si};
  logic [15:0] aw [1:0];
  assign aw[0] = sr[40:25]; assign aw[1] = sr[56:41];
  logic [9:0] cx, cy;
  hdmi #(.VIDEO_ID_CODE(1), .DVI_OUTPUT(DVI), .VIDEO_REFRESH_RATE(60.0), .AUDIO_RATE(44100), .AUDIO_BIT_WIDTH(16)) u (
    .clk_pixel_x5(clk5), .clk_pixel(clk), .clk_audio(clka), .reset(sr[0]), .rgb(sr[24:1]), .audio_sample_word(aw),
    .tmds(tmds), .tmds_clock(tmds_clock), .cx(cx), .cy(cy), .frame_width(), .frame_height(), .screen_width(), .screen_height());
  logic r; always_ff @(posedge clk) r <= ^{cx, cy}; assign so = r;
endmodule
module w_hdmi_hu_a (input clk, input clk5, input clka, input si, output [2:0] tmds, output tmds_clock, output so);
  w_hdmi_hu_core #(.DVI(1'b0)) c(.*);
endmodule
module w_hdmi_hu_d (input clk, input clk5, input clka, input si, output [2:0] tmds, output tmds_clock, output so);
  w_hdmi_hu_core #(.DVI(1'b1)) c(.*);
endmodule
