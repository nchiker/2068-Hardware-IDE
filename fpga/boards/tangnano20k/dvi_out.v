// Ours (F1b), MIT.
// Four OSER10 (10:1 serialisers) and four differential output buffers (TLVDS_OBUF, or ELVDS_OBUF with DVI_ELVDS defined): the three TMDS data channels and the clock channel.
// Gowin primitives only (no IP). clk_pix is the pixel clock, clk_ser five times that (OSER10 sends on both edges). Not run on a board.
module dvi_out(input clk_pix, input clk_ser, input rst, input [9:0] tmds_r, input [9:0] tmds_g, input [9:0] tmds_b,
  output O_tmds_clk_p, output O_tmds_clk_n, output [2:0] O_tmds_data_p, output [2:0] O_tmds_data_n);
  wire [3:0] q;
  wire [9:0] d0 = tmds_b, d1 = tmds_g, d2 = tmds_r, dc = 10'b0000011111;   // channel 0 is blue (with the syncs); clock: D0 goes out first, so five high then five low
  OSER10 s0(.Q(q[0]), .D0(d0[0]), .D1(d0[1]), .D2(d0[2]), .D3(d0[3]), .D4(d0[4]), .D5(d0[5]), .D6(d0[6]), .D7(d0[7]), .D8(d0[8]), .D9(d0[9]), .PCLK(clk_pix), .FCLK(clk_ser), .RESET(rst));
  OSER10 s1(.Q(q[1]), .D0(d1[0]), .D1(d1[1]), .D2(d1[2]), .D3(d1[3]), .D4(d1[4]), .D5(d1[5]), .D6(d1[6]), .D7(d1[7]), .D8(d1[8]), .D9(d1[9]), .PCLK(clk_pix), .FCLK(clk_ser), .RESET(rst));
  OSER10 s2(.Q(q[2]), .D0(d2[0]), .D1(d2[1]), .D2(d2[2]), .D3(d2[3]), .D4(d2[4]), .D5(d2[5]), .D6(d2[6]), .D7(d2[7]), .D8(d2[8]), .D9(d2[9]), .PCLK(clk_pix), .FCLK(clk_ser), .RESET(rst));
  OSER10 sc(.Q(q[3]), .D0(dc[0]), .D1(dc[1]), .D2(dc[2]), .D3(dc[3]), .D4(dc[4]), .D5(dc[5]), .D6(dc[6]), .D7(dc[7]), .D8(dc[8]), .D9(dc[9]), .PCLK(clk_pix), .FCLK(clk_ser), .RESET(rst));
`ifdef DVI_ELVDS
  // emulated differential (NextNano uses this; the open-flow packer refuses it on these pins: they are true-LVDS pins)
  ELVDS_OBUF o0(.I(q[0]), .O(O_tmds_data_p[0]), .OB(O_tmds_data_n[0]));
  ELVDS_OBUF o1(.I(q[1]), .O(O_tmds_data_p[1]), .OB(O_tmds_data_n[1]));
  ELVDS_OBUF o2(.I(q[2]), .O(O_tmds_data_p[2]), .OB(O_tmds_data_n[2]));
  ELVDS_OBUF oc(.I(q[3]), .O(O_tmds_clk_p),     .OB(O_tmds_clk_n));
`else
  // true differential (Sipeed's HDMI example constrains these pins as LVDS25); the default here because both Gowin's tools and the open packer accept it
  TLVDS_OBUF o0(.I(q[0]), .O(O_tmds_data_p[0]), .OB(O_tmds_data_n[0]));
  TLVDS_OBUF o1(.I(q[1]), .O(O_tmds_data_p[1]), .OB(O_tmds_data_n[1]));
  TLVDS_OBUF o2(.I(q[2]), .O(O_tmds_data_p[2]), .OB(O_tmds_data_n[2]));
  TLVDS_OBUF oc(.I(q[3]), .O(O_tmds_clk_p),     .OB(O_tmds_clk_n));
`endif
endmodule
