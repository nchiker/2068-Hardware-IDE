// Ours (F5 part 6), MIT. The report chain (F-49) in one block, used by ts_top and by the report bench: the machine side's per-second figures (ts_stats), the frame count and CRC (ts_framecrc), the toggle handshake (ts_xfer_m) and the
// crystal side's sequencer (ts_report). The order of the machine's values in mvals is the source numbering of gen-board.mjs (SOURCES, from 13): FRAMES, CRC, PC, RD, WR, REF, GAP, LATE, KEYS, HID, KERR, AUD, PEAK, LEN, SUM, TERR,
// PLAY, slot 17 the dump's header (the $FF port and the border), then 18-21 the HDMI figures HDAS, HDACR, HDUR, HDOV (F6 part 4: the totals of ts_hdmi, which count in clk_pix, are taken into clk_mach by ts_xsamp, the same sampler as SLIP; AS and ACR are the per-second differences of ts_stats).
// SLIP comes from clk_pix: three registers in the crystal's domain that take it when the last two agree (ts_xsamp: it changes only once in a long while). dump_ev (one clk_mach pulse, developer frame 86) toggles a register that
// the crystal side takes through two registers.
// Domains: clk27 (the crystal): ts_report, the SLIP sampler, the crystal values from ts_board_rst; clk_mach: everything else here. Crossings: x_req, x_ack, dump_t, gate (into ts_stats), each through two registers; x_data and the
// still values behind them as described in ts_xfer_m.
module ts_readback #(parameter DIV=234, parameter [31:0] GIT=32'd0, parameter LEAN=0, parameter LEAN_REPORT=0, parameter TEMPLATE="out/fpga/report.hex", parameter FIELDS="out/fpga/report_fields.hex")(
  input clk27, input clk_mach,
  // crystal side (ts_board_rst)
  input gate, input go, input chk_ok, input [29:0] hzm, input [29:0] hzi, input [29:0] hzp, input lka, input lkb, input [13:0] lost_a, input [13:0] lost_b, input run, input [15:0] resets, input [19:0] secs,
  input mrst_s, input [7:0] slip,
  // machine side
  input frame_start, input pix_valid, input [8:0] pix_line, input [9:0] pix_col, input [3:0] pix_c, input [15:0] m1_addr,
  input [31:0] cnt_rd, input [31:0] cnt_wr, input [31:0] cnt_ref, input [15:0] gap_max, input [15:0] late_cnt, output gap_clr,
  input [39:0] keys_n, input [15:0] hid_cnt, input [7:0] err_cnt, input frame_tick, input [15:0] peak, output peak_clr,
  input [31:0] hd_smp, input [31:0] hd_acr, input [7:0] hd_ur, input [7:0] hd_ov,      // F6 part 4: ts_hdmi's totals, from clk_pix (0 in the DVI build)
  // F7 (2.7): the ROM set, the image counter and pin 71's counters
  input mrst_m, input [63:0] rc_name, input [1:0] rc_src, input [7:0] rc_banks, input [1:0] rc_st, input [1:0] img_t, input [20:0] img_len, input [15:0] img_sum, input [7:0] img_err, input [15:0] p71_cnt, input [7:0] e71_cnt, input gw_on, input [7:0] gw_bank, input [3:0] gw_door, input [15:0] gw_ent, input [15:0] dma_n, input [23:0] dma_left, input [7:0] dma_err,      // F8 (4.4): the GW line
  input [1:0] spd_c, input [1:0] spd_s, input [1:0] spd_e, input spd_t, input [15:0] spd_n,      // F10 (2.8): the SPD line: ceiling, setting, speed in effect, tape forcing, the slow door's 1x-entries
  input [23:0] tape_len, input [15:0] tape_sum, input [7:0] tape_err, input tape_play, input [7:0] ff, input [2:0] border,
  input ev_dump, output dump_req, output [13:0] dump_addr, input [7:0] dump_q, input dump_ack,
  output tx, output idle);
  wire [31:0] crc; wire [15:0] fdone;
  ts_framecrc u_crc(.clk(clk_mach), .pix_valid(pix_valid), .pix_line(pix_line), .pix_col(pix_col), .pix_c(pix_c), .crc(crc), .frames_done(fdone));
  reg [31:0] frames = 32'd0; always @(posedge clk_mach) if (mrst_m) frames <= 32'd0; else if (frame_start) frames <= frames + 32'd1;
  wire [23:0] rd_s, wr_s, ref_s; wire [15:0] aud_s, gap_s, peak_s, as_s, acr_s;
  wire [23:0] hds_m, hda_m; wire [7:0] hdu_m, hdo_m;
  // LEAN (the lean build, `node fpga/build/build.mjs ts --lean`): the per-second counters (ts_stats) and the HDMI figure samplers are not built and their report fields read 0; FRAMES, CRC, PC, KEYS and the dump header stay.
  // The default build (LEAN=0) is the full report. LEAN_REPORT (F-152; build.mjs ts --lean-report) drops these counters alone: the tape player, the second key pin and every identity line stay.
  generate if (LEAN == 0 && LEAN_REPORT == 0) begin : g_full
    ts_xsamp #(24) u_xs(.clk(clk_mach), .d(hd_smp[23:0]), .q(hds_m)); ts_xsamp #(24) u_xa(.clk(clk_mach), .d(hd_acr[23:0]), .q(hda_m));
    ts_xsamp #(8) u_xu(.clk(clk_mach), .d(hd_ur), .q(hdu_m)); ts_xsamp #(8) u_xo(.clk(clk_mach), .d(hd_ov), .q(hdo_m));
    ts_stats u_st(.clk(clk_mach), .gate(gate), .cnt_rd(cnt_rd), .cnt_wr(cnt_wr), .cnt_ref(cnt_ref), .frame_tick(frame_tick), .gap_max(gap_max), .peak(peak), .hd_smp(hds_m), .hd_acr(hda_m), .as_s(as_s), .acr_s(acr_s),
      .rd_s(rd_s), .wr_s(wr_s), .ref_s(ref_s), .aud_s(aud_s), .gap_s(gap_s), .peak_s(peak_s), .gap_clr(gap_clr), .peak_clr(peak_clr));
  end else begin : g_lean
    assign hds_m = 24'd0; assign hda_m = 24'd0; assign hdu_m = 8'd0; assign hdo_m = 8'd0; assign as_s = 16'd0; assign acr_s = 16'd0;
    assign rd_s = 24'd0; assign wr_s = 24'd0; assign ref_s = 24'd0; assign aud_s = 16'd0; assign gap_s = 16'd0; assign peak_s = 16'd0; assign gap_clr = 1'b0; assign peak_clr = 1'b0;
  end endgenerate
  // F7: the ASCII of the ROM line: source 'BRAM', 'SD', 'SERIAL' as two 3-character halves; the image type '-', 'H', 'E', 'B'
  wire [23:0] srca = (rc_src == 2'd0) ? "BRA" : (rc_src == 2'd1) ? "SD " : "SER"; wire [23:0] srcb = (rc_src == 2'd0) ? "M  " : (rc_src == 2'd1) ? "   " : "IAL";
  wire [7:0] imgc = (img_t == 2'd0) ? "-" : (img_t == 2'd1) ? "H" : (img_t == 2'd2) ? "E" : "B";
  wire [46*40-1:0] mvals = {
    {24'd0, spd_n},                            // 45 SPDN
    {39'd0, spd_t},                            // 44 SPDT
    {38'd0, spd_e},                            // 43 SPDE
    {38'd0, spd_s},                            // 42 SPDS
    {38'd0, spd_c},                            // 41 SPDC
    {32'd0, dma_err},                          // 40 DMAE
    {16'd0, dma_left},                         // 39 DMAL
    {24'd0, dma_n},                            // 38 DMAN
    {24'd0, gw_ent},                           // 37 GWENT
    {36'd0, gw_door},                          // 36 GWDOOR
    {32'd0, gw_bank},                          // 35 GWBANK
    {39'd0, gw_on},                            // 34 GWON
    {32'd0, e71_cnt},                          // 33 E71
    {24'd0, p71_cnt},                          // 32 P71
    {32'd0, img_err},                          // 31 IERR
    {24'd0, img_sum},                          // 30 ISUM
    {19'd0, img_len},                          // 29 ILEN
    {32'd0, imgc},                             // 28 IMGT
    {38'd0, rc_st},                            // 27 ST
    {32'd0, rc_banks},                         // 26 BANKS
    {16'd0, srcb},                             // 25 SRCB
    {16'd0, srca},                             // 24 SRCA
    {8'd0, rc_name[31:0]},                     // 23 NAMEB
    {8'd0, rc_name[63:32]},                    // 22 NAMEA
    {32'd0, hdo_m},                            // 21 HDOV
    {32'd0, hdu_m},                            // 20 HDUR
    {24'd0, acr_s},                            // 19 HDACR
    {24'd0, as_s},                             // 18 HDAS
    {29'd0, ff, border},                       // 17 DHDR
    {39'd0, tape_play & (LEAN == 0)},                        // 16 PLAY
    {32'd0, tape_err},                         // 15 TERR
    {24'd0, tape_sum},                         // 14 SUM
    {16'd0, tape_len},                         // 13 LEN
    {24'd0, peak_s},                           // 12 PEAK
    {24'd0, aud_s},                            // 11 AUD
    {32'd0, err_cnt},                          // 10 KERR
    {24'd0, hid_cnt},                          // 9 HID
    ~keys_n,                                   // 8 KEYS
    {24'd0, late_cnt},                         // 7 LATE
    {24'd0, gap_s},                            // 6 GAP
    {16'd0, ref_s},                            // 5 REF
    {16'd0, wr_s},                             // 4 WR
    {16'd0, rd_s},                             // 3 RD
    {24'd0, m1_addr},                          // 2 PC
    {8'd0, crc},                               // 1 CRC
    {8'd0, frames}};                           // 0 FRAMES
  wire x_ack_m; wire [39:0] xfer; wire [5:0] x_sel; wire [13:0] x_arg; wire x_req;
  ts_xfer_m #(.NM(46)) u_x(.clk(clk_mach), .req(x_req), .sel(x_sel), .arg(x_arg), .mvals(mvals), .ack(x_ack_m), .xfer(xfer), .dump_req(dump_req), .dump_addr(dump_addr), .dump_q(dump_q), .dump_ack(dump_ack));
  reg dump_t = 1'b0; always @(posedge clk_mach) if (ev_dump) dump_t <= ~dump_t;
  wire [7:0] slip_s; ts_xsamp #(8) u_slip(.clk(clk27), .d(slip), .q(slip_s));
  ts_report #(.DIV(DIV), .GIT(GIT), .TEMPLATE(TEMPLATE), .FIELDS(FIELDS)) u_rep(.clk(clk27), .go(go), .chk_ok(chk_ok), .hzm(hzm), .hzi(hzi), .hzp(hzp), .lka(lka), .lkb(lkb), .lost_a(lost_a), .lost_b(lost_b),
    .run(run), .resets(resets), .secs(secs), .slip(slip_s), .x_req(x_req), .x_sel(x_sel), .x_arg(x_arg), .x_ack(x_ack_m), .x_data(xfer), .dump_ev(dump_t), .dump_ok(!mrst_s), .tx(tx), .idle(idle));
endmodule
