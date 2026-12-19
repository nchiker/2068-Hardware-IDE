// Ours (F1b), MIT.
`include "ts_modes.vh"
// Test pattern for the Tang Nano 20K: one rPLL makes the serial clock from the 27 MHz crystal (mode 4: a second rPLL in a row, decisions F-7 and F-9),
// CLKDIV makes the pixel clock (serial / 5). The mode is a build setting (macro TP_MODE, 0 to 4, see ts_modes.vh); one mode per bitstream,
// because each needs its own PLL setting. Mode 2 may also be built with DVI_ELVDS (decision F-8, see dvi_out.v and build.mjs --elvds).
`ifndef TP_MODE
`define TP_MODE 0
`endif
module tp_top(input clk27, output O_tmds_clk_p, output O_tmds_clk_n, output [2:0] O_tmds_data_p, output [2:0] O_tmds_data_n, output [5:0] O_led);
  localparam MODE = `TP_MODE;
  wire clk_ser, clk_pix, lock, lock1, lock2, clk_mid;
  rPLL #(.FCLKIN("27"), .DEVICE("GW2AR-18C"), .IDIV_SEL(`TS_IDIV - 1), .FBDIV_SEL(`TS_FBDIV - 1), .ODIV_SEL(`TS_ODIV), .CLKFB_SEL("internal"),
         .PSDA_SEL("0000"), .DUTYDA_SEL("1000"), .DYN_IDIV_SEL("false"), .DYN_FBDIV_SEL("false"), .DYN_ODIV_SEL("false"), .DYN_DA_EN("false"))
    u_pll(.CLKOUT(clk_mid), .LOCK(lock1), .CLKOUTP(), .CLKOUTD(), .CLKOUTD3(), .RESET(1'b0), .RESET_P(1'b0), .CLKIN(clk27), .CLKFB(1'b0),
          .FBDSEL(6'b0), .IDSEL(6'b0), .ODSEL(6'b0), .PSDA(4'b0), .DUTYDA(4'b0), .FDLY(4'b1111));
  generate if (`TS_CASC) begin : casc
    // the first rPLL's output is the second one's input (NextNano does this on this board, C). FCLKIN is the first stage's output, 75.6 MHz (modes.mjs pll2.fclk2).
    rPLL #(.FCLKIN("75.6"), .DEVICE("GW2AR-18C"), .IDIV_SEL(`TS_IDIV2 - 1), .FBDIV_SEL(`TS_FBDIV2 - 1), .ODIV_SEL(`TS_ODIV2), .CLKFB_SEL("internal"),
           .PSDA_SEL("0000"), .DUTYDA_SEL("1000"), .DYN_IDIV_SEL("false"), .DYN_FBDIV_SEL("false"), .DYN_ODIV_SEL("false"), .DYN_DA_EN("false"))
      u_pll2(.CLKOUT(clk_ser), .LOCK(lock2), .CLKOUTP(), .CLKOUTD(), .CLKOUTD3(), .RESET(1'b0), .RESET_P(1'b0), .CLKIN(clk_mid), .CLKFB(1'b0),
             .FBDSEL(6'b0), .IDSEL(6'b0), .ODSEL(6'b0), .PSDA(4'b0), .DUTYDA(4'b0), .FDLY(4'b1111));
  end else begin : single
    assign clk_ser = clk_mid; assign lock2 = 1'b1;
  end endgenerate
  assign lock = lock1 & lock2;
  CLKDIV #(.DIV_MODE("5")) u_div(.CLKOUT(clk_pix), .HCLKIN(clk_ser), .RESETN(lock), .CALIB(1'b0));
  wire [9:0] r, g, b; wire frame;
`ifdef HDMI_AUDIO
  localparam HD = 1;       // F6 part 3: modes 2 and 3 with the tone through the HDMI audio path (build.mjs --hdmi)
`else
  localparam HD = 0;
`endif
  tp_core #(MODE, HD) core(.clk(clk_pix), .rst(~lock), .tmds_r(r), .tmds_g(g), .tmds_b(b), .frame_tick(frame), .cvals(166'd0), .frames_o(), .tone_n(), .n_smp(), .n_acr(), .n_ur(), .n_ov());
  dvi_out out(.clk_pix(clk_pix), .clk_ser(clk_ser), .rst(~lock), .tmds_r(r), .tmds_g(g), .tmds_b(b),
              .O_tmds_clk_p(O_tmds_clk_p), .O_tmds_clk_n(O_tmds_clk_n), .O_tmds_data_p(O_tmds_data_p), .O_tmds_data_n(O_tmds_data_n));
  // LEDs (polarity not checked: the Sipeed examples drive them as active low, which is assumed here)
  reg [5:0] beat = 0;
  always @(posedge clk_pix) if (frame) beat <= beat + 6'd1;
  assign O_led = ~{beat[5:1], lock};
endmodule
