// Ours (F5 part 3b), MIT. The stock machine on the Tang Nano 20K: the SKELETON of the board top (F5_BRIEF.md part 3b), one Gowin run before the rest is written. Part 8 completes it (the crystal-domain clock check and
// reset sequence ts_board_rst, keys, audio, report, tape, the static-phase build option); this file holds what is final: the two rPLLs (F-43), CLKDIV, the ODDR for the chip's clock and the tri-states (F-15),
// ts_machine, ts_board_mem (ROM in block RAM, RAM through the SDRAM port, or --ram bram), ts_doubler, the four OSER10 (dvi_out.v).
// Skeleton only: the keys are tied up (no key down), EAR 1, the joysticks off; the machine's sound outputs and the port's counters feed one LED so that the AY is not trimmed away; the clock check and report are not here.
// rPLL A: CLKIN pin 10 (28.224 MHz from the MS5351), x 4 = 112.896 MHz (clk_sd), CLKOUTD / 4 = 28.224 MHz (clk_mach), CLKOUTP = the chip clock through the ODDR with the dynamic phase inputs tied to
// constants (SD_PHASE, DYN_DA_EN "true": the form tester X ran, F-43). rPLL B: x 5 = 141.12 MHz (clk_ser), CLKDIV 5 = 28.224 MHz (clk_pix), mode 5's settings.
`include "ts_phase.vh"
module ts_top(input clk27, input clk_ms,
  output O_sdram_clk, output O_sdram_cke, output O_sdram_cs_n, output O_sdram_cas_n, output O_sdram_ras_n, output O_sdram_wen_n,
  output [10:0] O_sdram_addr, output [1:0] O_sdram_ba, output [3:0] O_sdram_dqm, inout [31:0] IO_sdram_dq,
  output O_tmds_clk_p, output O_tmds_clk_n, output [2:0] O_tmds_data_p, output [2:0] O_tmds_data_n, output [5:2] O_led);
  localparam [3:0] SD_PHASE = `TS_SD_PHASE;
  wire clk_sd, clk_sd_p, clk_mach, lock_a, clk_ser, clk_pix, lock_b;
  rPLL #(.FCLKIN("28.224"), .DEVICE("GW2AR-18C"), .IDIV_SEL(0), .FBDIV_SEL(3), .ODIV_SEL(8), .DYN_SDIV_SEL(4), .CLKFB_SEL("internal"), .PSDA_SEL("1000"), .DUTYDA_SEL("1000"),
         .DYN_IDIV_SEL("false"), .DYN_FBDIV_SEL("false"), .DYN_ODIV_SEL("false"), .DYN_DA_EN("true"))
    u_pll_a(.CLKOUT(clk_sd), .LOCK(lock_a), .CLKOUTP(clk_sd_p), .CLKOUTD(clk_mach), .CLKOUTD3(), .RESET(1'b0), .RESET_P(1'b0), .CLKIN(clk_ms), .CLKFB(1'b0),
            .FBDSEL(6'b0), .IDSEL(6'b0), .ODSEL(6'b0), .PSDA(SD_PHASE), .DUTYDA(SD_PHASE + 4'd8), .FDLY(4'b1111));
  rPLL #(.FCLKIN("28.224"), .DEVICE("GW2AR-18C"), .IDIV_SEL(0), .FBDIV_SEL(4), .ODIV_SEL(4), .CLKFB_SEL("internal"), .PSDA_SEL("0000"), .DUTYDA_SEL("1000"),
         .DYN_IDIV_SEL("false"), .DYN_FBDIV_SEL("false"), .DYN_ODIV_SEL("false"), .DYN_DA_EN("false"))
    u_pll_b(.CLKOUT(clk_ser), .LOCK(lock_b), .CLKOUTP(), .CLKOUTD(), .CLKOUTD3(), .RESET(1'b0), .RESET_P(1'b0), .CLKIN(clk_ms), .CLKFB(1'b0),
            .FBDSEL(6'b0), .IDSEL(6'b0), .ODSEL(6'b0), .PSDA(4'b0), .DUTYDA(4'b0), .FDLY(4'b1111));
  CLKDIV #(.DIV_MODE("5")) u_div(.CLKOUT(clk_pix), .HCLKIN(clk_ser), .RESETN(lock_b), .CALIB(1'b0));
  // ---- reset (skeleton: part 8 puts the clock check in front): run is set in the crystal's domain once both rPLLs have locked, crosses through two registers into clk_mach; the SDRAM side's reset is the machine-domain
  // register itself (related clocks, F-43); the machine is held (mrst) until run and the SDRAM's ready. mrst is the machine's every hold (brief 4.1): it goes to the port and the doubler.
  reg run27 = 1'b0; always @(posedge clk27) if (lock_a && lock_b) run27 <= 1'b1;
  reg [1:0] run_m = 2'b00; wire ready_m; reg mrst = 1'b1;
  always @(posedge clk_mach) begin run_m <= {run_m[0], run27}; mrst <= !(run_m[1] && ready_m); end
  wire rst_sd_n = run_m[1];
  // ---- the machine
  wire [16:0] ext_addr; wire ext_rd, ext_wr; wire [7:0] ext_wdata, ext_rdata; wire [2:0] ph; wire [15:0] m1_addr; wire dump_ack; wire [7:0] dump_q, ff_o; wire [2:0] border_o;
  wire pix_valid; wire [8:0] pix_line; wire [9:0] pix_col; wire [3:0] pix_c; wire frame_start, speaker, mic; wire [9:0] ay_mix;
  ts_machine u_m(.clk(clk_mach), .tick(1'b1), .rst(mrst), .ext_addr(ext_addr), .ext_rd(ext_rd), .ext_wr(ext_wr), .ext_wdata(ext_wdata), .ext_rdata(ext_rdata),
    .pix_valid(pix_valid), .pix_line(pix_line), .pix_col(pix_col), .pix_c(pix_c), .frame_start(frame_start), .keys_n({40{1'b1}}), .ear(1'b1), .joy0_n(8'hFF), .joy1_n(8'hFF),
    .speaker(speaker), .mic(mic), .ay_mix(ay_mix),
    .dump_req(1'b0), .dump_addr(14'd0), .dump_q(dump_q), .dump_ack(dump_ack), .m1_addr(m1_addr), .ph_o(ph), .ff_o(ff_o), .border_o(border_o));
  // ---- the memory
  wire cs_n, ras_n, cas_n, we_n; wire [10:0] a; wire [1:0] ba; wire [3:0] dqm; wire [31:0] dq_o, dq_oen;
  wire [31:0] cnt_rd, cnt_wr, cnt_ref; wire [15:0] gap_max, late_cnt; wire t_done; wire [7:0] t_q; wire dbg_rd_load, dbg_slot, dbg_slot_lost;
  ts_board_mem mem(.clk_mach(clk_mach), .clk_sd(clk_sd), .rst_sd_n(rst_sd_n), .mrst(mrst), .ph(ph), .ext_addr(ext_addr), .ext_rd(ext_rd), .ext_wr(ext_wr), .ext_wdata(ext_wdata), .ext_rdata(ext_rdata),
    .t_req(1'b0), .t_we(1'b0), .t_addr(21'd0), .t_wdata(8'd0), .t_done(t_done), .t_q(t_q), .ready_m(ready_m), .cnt_rd(cnt_rd), .cnt_wr(cnt_wr), .cnt_ref(cnt_ref), .gap_max(gap_max), .late_cnt(late_cnt), .gap_clr(1'b0),
    .dbg_rd_load(dbg_rd_load), .dbg_slot(dbg_slot), .dbg_slot_lost(dbg_slot_lost),
    .cs_n(cs_n), .ras_n(ras_n), .cas_n(cas_n), .we_n(we_n), .a(a), .ba(ba), .dqm(dqm), .dq_o(dq_o), .dq_oen(dq_oen), .dq_i(IO_sdram_dq));
  // one tri-state per data bit, each with its own active-low output-enable register in the controller (F-15); the chip's clock leaves through an ODDR on the shifted rPLL output
  genvar gi; generate for (gi = 0; gi < 32; gi = gi + 1) begin : dqz assign IO_sdram_dq[gi] = dq_oen[gi] ? 1'bz : dq_o[gi]; end endgenerate
  ODDR #(.TXCLK_POL(1'b0)) u_clk_out(.D0(1'b1), .D1(1'b0), .TX(1'b0), .CLK(clk_sd_p), .Q0(O_sdram_clk), .Q1());
  assign O_sdram_cke = 1'b1; assign O_sdram_cs_n = cs_n; assign O_sdram_ras_n = ras_n; assign O_sdram_cas_n = cas_n; assign O_sdram_wen_n = we_n;
  assign O_sdram_addr = a; assign O_sdram_ba = ba; assign O_sdram_dqm = dqm;
  // ---- the picture
  wire [9:0] tmds_r, tmds_g, tmds_b; wire [7:0] slip; wire lb_we, lb_re, mk_pulse; wire [10:0] lb_wa, lb_ra; wire [11:0] pos_hc;
  ts_doubler dbl(.clk_mach(clk_mach), .pix_valid(pix_valid), .pix_line(pix_line), .pix_col(pix_col), .pix_c(pix_c), .clk_pix(clk_pix), .run(run27), .mrst(mrst),
    .tmds_r(tmds_r), .tmds_g(tmds_g), .tmds_b(tmds_b), .slip(slip), .lb_we(lb_we), .lb_wa(lb_wa), .lb_re(lb_re), .lb_ra(lb_ra), .mk_pulse(mk_pulse), .pos_hc(pos_hc));
  dvi_out out(.clk_pix(clk_pix), .clk_ser(clk_ser), .rst(~lock_b), .tmds_r(tmds_r), .tmds_g(tmds_g), .tmds_b(tmds_b),
              .O_tmds_clk_p(O_tmds_clk_p), .O_tmds_clk_n(O_tmds_clk_n), .O_tmds_data_p(O_tmds_data_p), .O_tmds_data_n(O_tmds_data_n));
  // ---- LEDs (active low): 2 run, 3 any slip, 4 sound/probe parity (keeps the AY and the port's counters in the design), 5 SDRAM ready
  assign O_led = ~{ready_m, ^{ay_mix, speaker, mic, cnt_rd, cnt_wr, cnt_ref, gap_max, late_cnt, t_done, t_q, dbg_rd_load, dbg_slot, dbg_slot_lost, frame_start, m1_addr, dump_q, dump_ack, ff_o, border_o}, |slip, run27};
endmodule
