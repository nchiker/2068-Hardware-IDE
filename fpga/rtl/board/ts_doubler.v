// Ours (F5 part 3), MIT. The picture of the stock machine as a DVI raster (F5_BRIEF.md F-44).
// The machine's pixel stream (pix_*, one pixel every 2 clk_mach, columns 0-895 of lines 0-261) is written, window pixels only (pix_line 16-255, pix_col 64-703), into a two-line buffer of two monitor lines
// each: two block RAMs, 4096 x 9 bits (half = pix_line[0], sub, x = pix_col - 64), write port clk_mach, read port clk_pix. A line with pix_two has its lower monitor line in sub 1; otherwise both monitor lines
// read sub 0, so stock and modes 1-4 are as before. The raster runs in clk_pix: 896 x 524, active 640 x 480, horizontal 640 / 56 front / 96 sync / 104 back,
// vertical 480 / 10 / 2 / 32, both syncs negative. DVI lines 2k and 2k+1 show machine line 16+k, from half k[0] (= vc[1]). Every machine line is shown twice (the doubler).
// The only control signal that crosses: the frame mark, a level in clk_mach that toggles at machine line 17, column 0, through two registers into clk_pix and an edge detect. The first mark after run
// goes high loads the raster counters to (MK_HC + 1, 0) (in the cycle of the mark's pulse they should read (MK_HC, 0): the crossing takes 2 or 3 clk_pix clocks from the mark); every later mark is
// compared with the counters, and a difference of more than 4 clocks adds 1 to SLIP and loads them again. A machine reset (mrst, a level in clk_mach, through two registers) clears synced, so the next mark loads
// the raster again without counting (the machine's video counters restart in a reset, so the mark comes at another time). mrst is the machine's reset only (the 1 ms reset, S1, dev frame 81), not its holds. Nothing goes back. With run low the raster is held at (0, 0) and the output is blank.
// Colours: the simulator's PALETTE (core/scld.js) from out/fpga/palette.hex (fpga/gen-board.mjs), 16 x 24 bits, read at build time. TMDS words by ts_tmds (blue carries the syncs, F1b's test pattern's order).
// Latency of the output: counters to ts_tmds inputs 2 clocks, plus 1 for the encoders.
// Probes (bench only; they cost nothing): lb_we/lb_wa the write applied at the next clk_mach edge, lb_re/lb_ra the read applied at the next clk_pix edge, mk_pulse and pos_hc the counter in the mark's cycle.
// FPGA: two block RAMs, two 12-bit counters with a compare, the palette (16 x 24 bits, logic), three encoders. Guess 300 to 500 cells.
// HDMI = 1 (F6 part 2): the three encoders are replaced by ts_hdmi (HA 640, HT 896, VA 480, VT 524, VIC, N, CTS) fed with the counters delayed 2 clocks to the encoder stage; rst of ts_hdmi is a registered
// !run || !synced, so strobes before the first frame mark and after a machine reset fill nothing. smp_stb / smp (clk_pix side, from ts_hdmi_xs) are the sample, hd_* the totals (AS, ACR, UR, OV).
module ts_doubler #(parameter PAL_FILE = "out/fpga/palette.hex", MK_HC = 3, HDMI = 0, VIC = 0, N = 6272, CTS = 31360)(
  input clk_mach, input pix_valid, input [8:0] pix_line, input [9:0] pix_col, input [3:0] pix_c,
  // connected stage C4: pix_sc 1 = the pixel is a palette index pix_idx (scld2_disp), not the stock colour pix_c; pa_a / pa_q are the palette RAM's pixel-side read port (scld2_pal, one clk_pix after pa_a).
  // Unconnected (0): the doubler as before.
  input pix_sc, input [7:0] pix_idx, output [7:0] pa_a, input [23:0] pa_q,
  // R3b: pix_two = this machine line has two different monitor lines (modes 5 and 6), pix_sub = which of them this pixel is (the pixels of a column come on two clocks in a row). Unconnected (0): as before.
  input pix_two, input pix_sub,
  input clk_pix, input run, input mrst, input smp_stb, input [15:0] smp,
  output [31:0] hd_smp, output [31:0] hd_acr, output [7:0] hd_ur, output [7:0] hd_ov,
  output [9:0] tmds_r, output [9:0] tmds_g, output [9:0] tmds_b, output reg [7:0] slip,
  output lb_we, output [11:0] lb_wa, output lb_re, output [11:0] lb_ra, output mk_pulse, output [11:0] pos_hc);
  localparam HA = 640, HF = 56, HS = 96, HB = 104, VA = 480, VF = 10, VS = 2, VB = 32, HT = HA + HF + HS + HB, VT = VA + VF + VS + VB;
  // ---- clk_mach: the line buffer's write port and the frame mark
  reg [8:0] lb [0:4095];                                  // {palette, index or stock colour}: two block RAMs (4K x 9)
  reg we_r = 1'b0; reg [11:0] wa_r = 12'd0; reg [8:0] wd_r = 9'd0; reg mark = 1'b0; reg [1:0] two_f = 2'b00;      // two_f: a half holds two monitor lines
  wire inwin = pix_valid && pix_line >= 9'd16 && pix_line < 9'd256 && pix_col >= 10'd64 && pix_col < 10'd704;
  always @(posedge clk_mach) begin
    we_r <= inwin; wa_r <= {pix_line[0], pix_two && pix_sub, pix_col - 10'd64}; wd_r <= pix_sc ? {1'b1, pix_idx} : {5'd0, pix_c};
    if (we_r) lb[wa_r] <= wd_r;
    if (inwin) two_f[pix_line[0]] <= pix_two;
    if (pix_valid && pix_line == 9'd17 && pix_col == 10'd0) mark <= ~mark;
  end
  assign lb_we = we_r; assign lb_wa = wa_r;
  // ---- clk_pix: the crossing, the counters, the read port
  reg [1:0] run_s = 2'b00, mk_s = 2'b00, mr_s = 2'b00; reg mk_d = 1'b0;
  reg synced = 1'b0; reg [11:0] hc = 12'd0, vc = 12'd0;
  wire runp = run_s[1], mrp = mr_s[1];
  assign mk_pulse = mk_s[1] ^ mk_d;
  assign pos_hc = hc;
  wire near = (vc == 12'd0 && hc <= MK_HC + 12'd4) || (vc == VT - 1 && hc + 12'd4 >= HT + MK_HC);   // within 4 clocks of (MK_HC, 0), either side of the frame's wrap
  always @(posedge clk_pix) begin
    run_s <= {run_s[0], run}; mr_s <= {mr_s[0], mrst}; mk_s <= {mk_s[0], mark}; mk_d <= mk_s[1];
    if (!runp) begin hc <= 12'd0; vc <= 12'd0; synced <= 1'b0; slip <= 8'd0; end
    else if (mrp) begin hc <= 12'd0; vc <= 12'd0; synced <= 1'b0; end      // a machine reset: the video counters restart, so the next mark loads the raster again, not counted as a slip
    else if (mk_pulse && (!synced || !near)) begin
      hc <= MK_HC + 12'd1; vc <= 12'd0; synced <= 1'b1;
      if (synced) slip <= (slip == 8'd255) ? slip : slip + 8'd1;
    end else if (synced) begin
      if (hc == HT - 1) begin hc <= 12'd0; vc <= (vc == VT - 1) ? 12'd0 : vc + 12'd1; end
      else hc <= hc + 12'd1;
    end
  end
  wire de0 = synced && hc < HA && vc < VA;
  wire hsp0 = hc >= HA + HF && hc < HA + HF + HS;
  wire [11:0] vcp = (vc == 12'd0) ? VT - 1 : vc - 12'd1;     // vsync changes at the start of a line's hsync (as ts_timing.v)
  wire vs_now = vc >= VA + VF && vc < VA + VF + VS, vs_prv = vcp >= VA + VF && vcp < VA + VF + VS;
  wire vsp0 = (hc >= HA + HF) ? vs_now : vs_prv;
  // the flags cross: each was set as its half was written, a machine line before the half is read
  reg [1:0] two_a = 2'b00, two_p = 2'b00;
  always @(posedge clk_pix) begin two_a <= two_f; two_p <= two_a; end
`ifdef PLANT_ODDEVEN_DBL
  assign lb_re = de0; assign lb_ra = {vc[1], 1'b0, hc[9:0]};                     // planted fault (bench only): the lower monitor line reads the upper one
`else
  assign lb_re = de0; assign lb_ra = {vc[1], two_p[vc[1]] && vc[0], hc[9:0]};
`endif
  reg [8:0] rq = 9'd0; reg [1:0] de_d = 2'b00, hs_d = 2'b00, vs_d = 2'b00;
  always @(posedge clk_pix) begin
    rq <= lb[lb_ra];
    de_d <= {de_d[0], de0}; hs_d <= {hs_d[0], hsp0}; vs_d <= {vs_d[0], vsp0};
  end
  reg [23:0] pal [0:15]; initial $readmemh(PAL_FILE, pal);
  assign pa_a = rq[7:0];
  reg [23:0] rgb_st = 24'd0; reg sc_d = 1'b0;
  always @(posedge clk_pix) begin rgb_st <= pal[rq[3:0]]; sc_d <= rq[8]; end
`ifdef PLANT_PAL_LATE
  reg [23:0] pa_l = 24'd0; always @(posedge clk_pix) pa_l <= pa_q;                // planted fault (bench only): the palette's word one clock late
  wire [23:0] rgb = sc_d ? pa_l : rgb_st;
`else
  wire [23:0] rgb = sc_d ? pa_q : rgb_st;
`endif
  wire hs_o = ~hs_d[1] , vs_o = ~vs_d[1];
  generate if (HDMI != 0) begin : g_hdmi
    reg [11:0] hc_d1 = 12'd0, hc_d2 = 12'd0, vc_d1 = 12'd0, vc_d2 = 12'd0; reg hrst = 1'b1;
    always @(posedge clk_pix) begin hc_d1 <= hc; hc_d2 <= hc_d1; vc_d1 <= vc; vc_d2 <= vc_d1; hrst <= !runp || !synced; end
    ts_hdmi #(.HA(HA), .HT(HT), .VA(VA), .VT(VT), .VIC(VIC), .N(N), .CTS(CTS), .STEREO(0)) hd(.clk(clk_pix), .rst(hrst), .hc(hc_d2), .vc(vc_d2), .de(de_d[1]), .hs(hs_o), .vs(vs_o), .rgb(rgb),
      .smp_stb(smp_stb), .smp_l(smp), .smp_r(smp), .tmds_r(tmds_r), .tmds_g(tmds_g), .tmds_b(tmds_b), .n_smp(hd_smp), .n_acr(hd_acr), .n_ur(hd_ur), .n_ov(hd_ov));
  end else begin : g_dvi
    ts_tmds enc_b(.clk(clk_pix), .d(rgb[7:0]),   .c0(hs_o), .c1(vs_o), .de(de_d[1]), .q(tmds_b));
    ts_tmds enc_g(.clk(clk_pix), .d(rgb[15:8]),  .c0(1'b0), .c1(1'b0), .de(de_d[1]), .q(tmds_g));
    ts_tmds enc_r(.clk(clk_pix), .d(rgb[23:16]), .c0(1'b0), .c1(1'b0), .de(de_d[1]), .q(tmds_r));
    assign hd_smp = 32'd0; assign hd_acr = 32'd0; assign hd_ur = 8'd0; assign hd_ov = 8'd0;
  end endgenerate
endmodule
