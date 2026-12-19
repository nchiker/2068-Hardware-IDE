// Ours (F-37 clock tests), MIT.
`include "ts_modes.vh"
// The clock tests for the Tang Nano 20K (decision F-37): mode 0's picture, with the clocks measured against the 27 MHz crystal and everything on the screen also sent as text on the BL616's
// serial port (pin 69, 115200 baud, tp_meas / ts_uart_text; read it with node tools/fpga-read.mjs --text). The mode is a build setting (macro TP_MODE, 5 or 6), one bitstream each.
//   Mode 5: the MS5351's CLK0 (pin 10, set by the BL616's pll_clk command to 28.224 MHz) feeds both rPLLs side by side: A x 4 = 112.896 MHz with CLKOUTD / 4 = 28.224 MHz (the machine clock),
//           B x 5 = 141.12 MHz for the DVI bit clock, CLKDIV 5 for the pixel clock. The crystal (pin 4) only times the measurements.
//   Mode 6: NextNano's tree from the crystal (ZXNext_tang.sv and hdmi_rpll.v: read, nothing copied): A = 27 x 25 / 6 = 112.5 MHz, CLKOUTD / 4 = 28.125 MHz, and B takes that clock x 5 = 140.625 MHz.
// What is counted, over a gate of exactly 27,000,000 crystal clocks (so the count is Hz): IN (pin 10, mode 5), MACH (A's CLKOUTD), PIX (the pixel clock); and how often each rPLL lost lock.
// The screen's reset is B's lock alone, so with A not locked the picture still shows (and says so). Not run on a board.
`ifndef TP_MODE
`define TP_MODE 5
`endif
module tpc_top(input clk27, input clk_ms, output O_tmds_clk_p, output O_tmds_clk_n, output [2:0] O_tmds_data_p, output [2:0] O_tmds_data_n, output [5:0] O_led, output uart_tx);
  localparam MODE = `TP_MODE;
  wire clk_a_in, clk_mach, clk_ser, clk_pix, lock_a, lock_b, clk_b_in, clk_a;
  generate if (MODE == 5) begin : m5
    // FCLKIN strings are the clock into each rPLL, 28.224 MHz (modes.mjs: ref; the test checks them)
    assign clk_a_in = clk_ms; assign clk_b_in = clk_ms;
    rPLL #(.FCLKIN("28.224"), .DEVICE("GW2AR-18C"), .IDIV_SEL(`TS_IDIVA - 1), .FBDIV_SEL(`TS_FBDIVA - 1), .ODIV_SEL(`TS_ODIVA), .DYN_SDIV_SEL(`TS_SDIVA), .CLKFB_SEL("internal"),
           .PSDA_SEL("0000"), .DUTYDA_SEL("1000"), .DYN_IDIV_SEL("false"), .DYN_FBDIV_SEL("false"), .DYN_ODIV_SEL("false"), .DYN_DA_EN("false"))
      u_pll_a(.CLKOUT(clk_a), .LOCK(lock_a), .CLKOUTP(), .CLKOUTD(clk_mach), .CLKOUTD3(), .RESET(1'b0), .RESET_P(1'b0), .CLKIN(clk_a_in), .CLKFB(1'b0),
              .FBDSEL(6'b0), .IDSEL(6'b0), .ODSEL(6'b0), .PSDA(4'b0), .DUTYDA(4'b0), .FDLY(4'b1111));
  end else begin : m6
    assign clk_a_in = clk27; assign clk_b_in = clk_mach;
    rPLL #(.FCLKIN("27"), .DEVICE("GW2AR-18C"), .IDIV_SEL(`TS_IDIVA - 1), .FBDIV_SEL(`TS_FBDIVA - 1), .ODIV_SEL(`TS_ODIVA), .DYN_SDIV_SEL(`TS_SDIVA), .CLKFB_SEL("internal"),
           .PSDA_SEL("0000"), .DUTYDA_SEL("1000"), .DYN_IDIV_SEL("false"), .DYN_FBDIV_SEL("false"), .DYN_ODIV_SEL("false"), .DYN_DA_EN("false"))
      u_pll_a(.CLKOUT(clk_a), .LOCK(lock_a), .CLKOUTP(), .CLKOUTD(clk_mach), .CLKOUTD3(), .RESET(1'b0), .RESET_P(1'b0), .CLKIN(clk_a_in), .CLKFB(1'b0),
              .FBDSEL(6'b0), .IDSEL(6'b0), .ODSEL(6'b0), .PSDA(4'b0), .DUTYDA(4'b0), .FDLY(4'b1111));
  end endgenerate
  generate if (MODE == 5) begin : b5
    rPLL #(.FCLKIN("28.224"), .DEVICE("GW2AR-18C"), .IDIV_SEL(`TS_IDIV - 1), .FBDIV_SEL(`TS_FBDIV - 1), .ODIV_SEL(`TS_ODIV), .CLKFB_SEL("internal"),
           .PSDA_SEL("0000"), .DUTYDA_SEL("1000"), .DYN_IDIV_SEL("false"), .DYN_FBDIV_SEL("false"), .DYN_ODIV_SEL("false"), .DYN_DA_EN("false"))
      u_pll_b(.CLKOUT(clk_ser), .LOCK(lock_b), .CLKOUTP(), .CLKOUTD(), .CLKOUTD3(), .RESET(1'b0), .RESET_P(1'b0), .CLKIN(clk_b_in), .CLKFB(1'b0),
              .FBDSEL(6'b0), .IDSEL(6'b0), .ODSEL(6'b0), .PSDA(4'b0), .DUTYDA(4'b0), .FDLY(4'b1111));
  end else begin : b6
    rPLL #(.FCLKIN("28.125"), .DEVICE("GW2AR-18C"), .IDIV_SEL(`TS_IDIV - 1), .FBDIV_SEL(`TS_FBDIV - 1), .ODIV_SEL(`TS_ODIV), .CLKFB_SEL("internal"),
           .PSDA_SEL("0000"), .DUTYDA_SEL("1000"), .DYN_IDIV_SEL("false"), .DYN_FBDIV_SEL("false"), .DYN_ODIV_SEL("false"), .DYN_DA_EN("false"))
      u_pll_b(.CLKOUT(clk_ser), .LOCK(lock_b), .CLKOUTP(), .CLKOUTD(), .CLKOUTD3(), .RESET(1'b0), .RESET_P(1'b0), .CLKIN(clk_b_in), .CLKFB(1'b0),
              .FBDSEL(6'b0), .IDSEL(6'b0), .ODSEL(6'b0), .PSDA(4'b0), .DUTYDA(4'b0), .FDLY(4'b1111));
  end endgenerate
  CLKDIV #(.DIV_MODE("5")) u_div(.CLKOUT(clk_pix), .HCLKIN(clk_ser), .RESETN(lock_b), .CALIB(1'b0));
  wire [9:0] r, g, b; wire frame; wire [23:0] frames; wire [165:0] vals;
`ifdef HDMI_AUDIO
  localparam HD = 1;       // F6 part 3: mode 5 with the tone through the HDMI audio path (build.mjs tp 5 --hdmi)
`else
  localparam HD = 0;
`endif
  tp_core #(MODE, HD) core(.clk(clk_pix), .rst(~lock_b), .tmds_r(r), .tmds_g(g), .tmds_b(b), .frame_tick(frame), .cvals(vals), .frames_o(frames), .tone_n(), .n_smp(), .n_acr(), .n_ur(), .n_ov());
  dvi_out out(.clk_pix(clk_pix), .clk_ser(clk_ser), .rst(~lock_b), .tmds_r(r), .tmds_g(g), .tmds_b(b),
              .O_tmds_clk_p(O_tmds_clk_p), .O_tmds_clk_n(O_tmds_clk_n), .O_tmds_data_p(O_tmds_data_p), .O_tmds_data_n(O_tmds_data_n));
  // 27,000,000 crystal clocks of gate and of a second; 115200 baud from 27 MHz is 234.4 clocks a bit, 234 (0.16% fast)
  tp_meas #(MODE, 27000000, 1000, 27000000, 234, (MODE == 5)) meas(.clk27(clk27), .clk_in(clk_ms), .clk_mach(clk_mach), .clk_pix(clk_pix), .lock_a(lock_a), .lock_b(lock_b), .frames(frames), .vals(vals), .tx(uart_tx));
  // LEDs (active low assumed, as in tp_top): frame beat, lock A, lock B
  reg [5:0] beat = 0;
  always @(posedge clk_pix) if (frame) beat <= beat + 6'd1;
  assign O_led = ~{beat[5:2], lock_a, lock_b};
endmodule
