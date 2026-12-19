// Ours (F1b), MIT.
// SDRAM tester for the Tang Nano 20K. rPLL 1: 27 MHz x 25 / 6 = 112.5 MHz (VCO 900 MHz: this Gowin refuses a VCO below 500 MHz, so ODIV 8) for the tester and, shifted (CLKOUTP), for the chip.
// The shift is set while running (DYN_DA_EN, decision F-12): PSDA is the number of 22.5 degree steps (8 = 180 degrees, our start; NextNano's static setting is PSDA "1100", 270 degrees, `gowin_rpll.vhd`)
// and DUTYDA is kept at PSDA + 8 so the clock stays half high (Gowin's model, prim_sim.v: C, not the silicon). The tester sweeps it (sweep C in sd_core.v).
// rPLL 2: 126 MHz serial clock, divided by 5 for the 25.2 MHz pixel clock (standard 640 x 480 at 60 Hz). The ten SDRAM ports keep the exact names
// Gowin ties to the in-package SDRAM (fpga/stuck/F1-1.md), so they have no pin lines. Not run on a board.
`include "sd_res.vh"
// Tester X (decision F-37, build.mjs `sd x`, define SD_X): the first rPLL takes the MS5351's CLK0 on pin 10 (28.224 MHz, set by pll_clk) x 4 = 112.896 MHz instead of the crystal x 25 / 6 = 112.5 MHz.
// Nothing else changes (every count, sweep and timer is in clocks); the screen's clock line and nanosecond figures say 112.896. The ordinary build (no SD_X) is the one that ran in B3 and B3b.
`ifdef SD_X
`define SD_XPORT input clk_ms,
`define SD_P1_CLK clk_ms
`define SD_P1_FCLKIN "28.224"
`define SD_P1_IDIV 0
`define SD_P1_FBDIV 3
`define SD_XV 1
`else
`define SD_XPORT
`define SD_P1_CLK clk27
`define SD_P1_FCLKIN "27"
`define SD_P1_IDIV 5
`define SD_P1_FBDIV 24
`define SD_XV 0
`endif
module sd_top(input clk27, `SD_XPORT
  output O_sdram_clk, output O_sdram_cke, output O_sdram_cs_n, output O_sdram_cas_n, output O_sdram_ras_n, output O_sdram_wen_n,
  output [10:0] O_sdram_addr, output [1:0] O_sdram_ba, output [3:0] O_sdram_dqm, inout [31:0] IO_sdram_dq,
  output O_tmds_clk_p, output O_tmds_clk_n, output [2:0] O_tmds_data_p, output [2:0] O_tmds_data_n, output [5:0] O_led, output uart_tx);
  wire clk_sd, clk_sd_p, lock1, clk_ser, clk_pix, lock2; wire [3:0] psda;
  rPLL #(.FCLKIN(`SD_P1_FCLKIN), .DEVICE("GW2AR-18C"), .IDIV_SEL(`SD_P1_IDIV), .FBDIV_SEL(`SD_P1_FBDIV), .ODIV_SEL(8), .CLKFB_SEL("internal"), .PSDA_SEL("1000"), .DUTYDA_SEL("1000"),
         .DYN_IDIV_SEL("false"), .DYN_FBDIV_SEL("false"), .DYN_ODIV_SEL("false"), .DYN_DA_EN("true"))
    u_pll1(.CLKOUT(clk_sd), .LOCK(lock1), .CLKOUTP(clk_sd_p), .CLKOUTD(), .CLKOUTD3(), .RESET(1'b0), .RESET_P(1'b0), .CLKIN(`SD_P1_CLK), .CLKFB(1'b0),
           .FBDSEL(6'b0), .IDSEL(6'b0), .ODSEL(6'b0), .PSDA(psda), .DUTYDA(psda + 4'd8), .FDLY(4'b1111));
  rPLL #(.FCLKIN("27"), .DEVICE("GW2AR-18C"), .IDIV_SEL(2), .FBDIV_SEL(13), .ODIV_SEL(4), .CLKFB_SEL("internal"), .PSDA_SEL("0000"), .DUTYDA_SEL("1000"),
         .DYN_IDIV_SEL("false"), .DYN_FBDIV_SEL("false"), .DYN_ODIV_SEL("false"), .DYN_DA_EN("false"))
    u_pll2(.CLKOUT(clk_ser), .LOCK(lock2), .CLKOUTP(), .CLKOUTD(), .CLKOUTD3(), .RESET(1'b0), .RESET_P(1'b0), .CLKIN(clk27), .CLKFB(1'b0),
           .FBDSEL(6'b0), .IDSEL(6'b0), .ODSEL(6'b0), .PSDA(4'b0), .DUTYDA(4'b0), .FDLY(4'b1111));
  CLKDIV #(.DIV_MODE("5")) u_div(.CLKOUT(clk_pix), .HCLKIN(clk_ser), .RESETN(lock2), .CALIB(1'b0));
  // reset for the tester: held until both PLLs have locked once, then released on the tester's clock; a later drop of LOCK does not reset it (sd_rst.v). Only lock1 goes to the tester.
  wire rst; sd_rst u_rst(.clk(clk_sd), .lock1(lock1), .lock2(lock2), .rst(rst));
  wire cs_n, ras_n, cas_n, we_n; wire [31:0] dq_oen; wire [10:0] a; wire [1:0] ba; wire [3:0] dqm; wire [31:0] dq_o; wire [`SD_RES_W-1:0] res;
  wire done, pass;
  sd_core #(.RB(11), .INIT_WAIT(22500), .REFI(640), .SETTLE(124000), .HR(9), .HOLD(6750000)) core(.clk(clk_sd), .rst(rst), .lock(lock1), .cs_n(cs_n), .ras_n(ras_n), .cas_n(cas_n), .we_n(we_n), .a(a), .ba(ba), .dqm(dqm),
    .dq_o(dq_o), .dq_oen(dq_oen), .dq_i(IO_sdram_dq), .done(done), .pass(pass), .ph(), .err_data(), .have_bad(), .bad_addr(), .bad_xor(), .swa(), .swb(), .swc(), .holes(), .disagree(), .lock_lost(), .cap_c(), .cap_sel(), .psda(psda), .win_len(),
    .lat_hit(), .lat_empty(), .lat_miss(), .bl_hit(), .bl_empty(), .bl_miss(), .err_burst(), .kind_err(), .refs(), .lat_max(), .swh(), .hold_err(), .res(res));
  // one tri-state per data bit, each with its own active-low output-enable register in the engine (decision F-15)
  genvar gi; generate for (gi = 0; gi < 32; gi = gi + 1) begin : dqz assign IO_sdram_dq[gi] = dq_oen[gi] ? 1'bz : dq_o[gi]; end endgenerate
  // the chip's clock leaves through an ODDR (D0 1, D1 0) clocked by the shifted rPLL output, so that its path to the pin is fixed by the I/O cell (decision F-15)
  ODDR #(.TXCLK_POL(1'b0)) u_clk_out(.D0(1'b1), .D1(1'b0), .TX(1'b0), .CLK(clk_sd_p), .Q0(O_sdram_clk), .Q1());
  assign O_sdram_cke = 1'b1; assign O_sdram_cs_n = cs_n; assign O_sdram_ras_n = ras_n; assign O_sdram_cas_n = cas_n; assign O_sdram_wen_n = we_n;
  assign O_sdram_addr = a; assign O_sdram_ba = ba; assign O_sdram_dqm = dqm;
  wire [9:0] r, g, b;
  wire [8191:0] lines; wire res_done; wire [`SD_RES_W-1:0] res_pix;
  sd_video #(11, 60, `SD_XV) video(.clk_pix(clk_pix), .res(res), .tmds_r(r), .tmds_g(g), .tmds_b(b), .lines_o(lines), .done_o(res_done), .res_o(res_pix));
  // the result as text on the BL616's serial port (pin 69, 115200 baud from the 25.2 MHz pixel clock): once when the run is done, then about once a second (ts_uart_tx.v)
  ts_uart_report #(.DIV(219), .PERIOD(25200000), .ROWS(27)) report(.clk(clk_pix), .rst(~lock2), .go(res_done), .res(res_pix), .lines(lines), .tx(uart_tx));
  dvi_out out(.clk_pix(clk_pix), .clk_ser(clk_ser), .rst(~lock2), .tmds_r(r), .tmds_g(g), .tmds_b(b),
              .O_tmds_clk_p(O_tmds_clk_p), .O_tmds_clk_n(O_tmds_clk_n), .O_tmds_data_p(O_tmds_data_p), .O_tmds_data_n(O_tmds_data_n));
  reg [24:0] beat = 0; always @(posedge clk_sd) beat <= beat + 25'd1;
  assign O_led = ~{beat[24], done && !pass, done && pass, done, lock2, lock1};     // active low assumed (U)
endmodule
