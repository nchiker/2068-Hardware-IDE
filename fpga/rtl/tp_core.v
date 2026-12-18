// Ours (F1b), MIT. Written for this project from the DVI 1.0 TMDS algorithm; no part of NextNano or any other encoder.
`include "ts_modes.vh"
// The test pattern without the board parts: raster of one of the four modes, pattern, report text with a live frame count.
module tp_core #(parameter MODE=0)(input clk, input rst, output [9:0] tmds_r, output [9:0] tmds_g, output [9:0] tmds_b, output frame_tick);
  reg [23:0] frames = 0;
  always @(posedge clk) if (frame_tick) frames <= frames + 24'd1;
  function [7:0] hx(input [3:0] n); hx = (n < 4'd10) ? 8'h30 + {4'd0, n} : 8'h37 + {4'd0, n}; endfunction
  localparam [255:0] BLANK = {32{8'h20}};
  wire [255:0] live = {"FRAME COUNT ", hx(frames[23:20]), hx(frames[19:16]), hx(frames[15:12]), hx(frames[11:8]), hx(frames[7:4]), hx(frames[3:0]), {14{8'h20}}};
  wire [4095:0] lines = {`TS_L0, `TS_L1, `TS_L2, `TS_L3, `TS_L4, `TS_L5, `TS_L6, `TS_L7, `TS_L8, live, {6{BLANK}}};
  ts_screen #(`TS_HA, `TS_HF, `TS_HS, `TS_HB, `TS_VA, `TS_VF, `TS_VS, `TS_VB, `TS_HNEG, `TS_VNEG, 1, `TS_TX0, 40, 10)
    screen(.clk(clk), .rst(rst), .lines(lines), .bg_rgb(24'd0), .tmds_r(tmds_r), .tmds_g(tmds_g), .tmds_b(tmds_b), .frame_tick(frame_tick));
endmodule
