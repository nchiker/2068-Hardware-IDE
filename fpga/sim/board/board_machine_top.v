// Ours (F5 part 2), MIT. The simulation top of the machine bench with the board's memory (F5_BRIEF.md part 2, -DBOARD_MEM of the machine bench): ts_machine and ts_board_mem (the ROM in block RAM, the RAM in the
// SDRAM through ts_sdram_port and fpga/sim/sd_model.v, or, with RAM_BRAM, in block RAM), on two clocks (clk = clk_mach, clk_sd = 4 x clk, edges together). Ports as fpga/sim/machine/machine_top.v plus clk_sd.
// The RAM backdoor (mbd_*) reads and writes the model's array in the lane order of F-45 (RAM offset o: word o[14:2], byte lane o[1:0]; backdoor by hierarchical reference), or the block RAM.
// mrst: the bench holds the machine still for long stretches (dbg_hold while it preloads, with dbg_cen_in low), where the real machine has none: those stretches are slots for the refresh, as a machine reset is.
module board_machine_top (
  input  clk, input clk_sd, input tick, input rst,
  input  [39:0] keys_n, input ear, input [7:0] joy0_n, input [7:0] joy1_n, output [9:0] ay_mix,
  output pix_valid, output [8:0] pix_line, output [9:0] pix_col, output [3:0] pix_c, output frame_start, output speaker, output mic,
  input  [2:0] lat, input plant_en, input [16:0] plant_addr,
  input  mbd_we, input [14:0] mbd_addr, input [7:0] mbd_din, output [7:0] mbd_q,
  output [15:0] dbg_a, output [7:0] dbg_do, output [6:0] dbg_pins, output dbg_intack_n, output [7:0] dbg_di, output dbg_int_n, output dbg_cen, output [2:0] dbg_phase,
  output dbg_row_new, output [7:0] dbg_f4, output [7:0] dbg_ff,
  input  dbg_wait_n, input dbg_hold, input dbg_cen_in,
  output [211:0] dbg_reg, output [15:0] dbg_bwz, output dbg_bq, output dbg_bsetei,
  input  dbg_dirset, input [211:0] dbg_dir, input [15:0] dbg_dirwz, input dbg_dirq,
  input  ov_stop_en, input ov_stop, input ov_int_en, input ov_int, input ov_di_en, input [7:0] ov_di,
  input  pl_en, input [7:0] pl_f4, input [7:0] pl_ff, input [2:0] pl_ph, input [7:0] pl_lt, input [8:0] pl_line,
  input  [2:0] pl_border, input pl_mic, input pl_spk, input [7:0] pl_frames, input pl_req,
  input  pl_ayw_en, input pl_ayw_sel, input [7:0] pl_ayw_val,
  input  bd_we, input [13:0] bd_addr, input [7:0] bd_din, output [7:0] bd_q
`ifdef BOARD_VIDEO
  // the picture (F5 part 3): the doubler on clk_pix
  , input clk_pix, input run_pix, output [9:0] tmds_r, output [9:0] tmds_g, output [9:0] tmds_b, output [7:0] slip,
  output lb_we, output [10:0] lb_wa, output lb_re, output [10:0] lb_ra, output mk_pulse, output [11:0] pos_hc, output [31:0] fcrc, output [15:0] fdone,
  input [15:0] hd_late, output [31:0] hd_smp, output [31:0] hd_acr, output [7:0] hd_ur, output [7:0] hd_ov, output [15:0] hd_n
`endif
  // board figures for the bench
  , output [31:0] viol, output [15:0] viol_mask, output [31:0] nref, output [31:0] max_gap, output [15:0] late_cnt, output [15:0] gap_max
);
`ifdef BOARD_VIDEO
  ts_framecrc u_fcrc(.clk(clk), .pix_valid(pix_valid), .pix_line(pix_line), .pix_col(pix_col), .pix_c(pix_c), .crc(fcrc), .frames_done(fdone));      // F5 part 6: the report's frame CRC
`ifdef BOARD_HDMI
  // F6 part 2: the samples come from a counter in clk (a new sample every 640 clocks, its register changing as the tick is made, as ts_audio's does) through ts_hdmi_xs; hd_late = n (not 0) makes
  // sample n change 9 clocks after the tick is made (8 after the toggle) instead of with it, once: the planted fault
  reg [9:0] hcnt = 10'd0; reg [15:0] hn = 16'd0, hsmp = 16'd0; reg htick = 1'b0; reg [3:0] hlate = 4'd0;
  always @(posedge clk) begin
    htick <= 1'b0; hcnt <= (hcnt == 10'd639) ? 10'd0 : hcnt + 10'd1;
    if (hlate != 4'd0) begin hlate <= hlate - 4'd1; if (hlate == 4'd1) hsmp <= hn; end
    if (hcnt == 10'd639) begin
      hn <= hn + 16'd1; htick <= 1'b1;
      if (hd_late != 16'd0 && hn + 16'd1 == hd_late) hlate <= 4'd9; else hsmp <= hn + 16'd1;
    end
  end
  assign hd_n = hn;
  wire x_stb; wire [15:0] x_smp;
  ts_hdmi_xs xs(.clk_mach(clk), .tick(htick), .smp_m(hsmp), .clk_pix(clk_pix), .smp_stb(x_stb), .smp_q(x_smp));
  ts_doubler #(.HDMI(1)) dbl(.clk_mach(clk), .pix_valid(pix_valid), .pix_line(pix_line), .pix_col(pix_col), .pix_c(pix_c), .clk_pix(clk_pix), .run(run_pix), .mrst(rst), .smp_stb(x_stb), .smp(x_smp),
    .hd_smp(hd_smp), .hd_acr(hd_acr), .hd_ur(hd_ur), .hd_ov(hd_ov),
`else
  assign hd_n = 16'd0;
  ts_doubler dbl(.clk_mach(clk), .pix_valid(pix_valid), .pix_line(pix_line), .pix_col(pix_col), .pix_c(pix_c), .clk_pix(clk_pix), .run(run_pix), .mrst(rst), .smp_stb(1'b0), .smp(16'd0),
    .hd_smp(hd_smp), .hd_acr(hd_acr), .hd_ur(hd_ur), .hd_ov(hd_ov),
`endif
    .tmds_r(tmds_r), .tmds_g(tmds_g), .tmds_b(tmds_b), .slip(slip), .lb_we(lb_we), .lb_wa(lb_wa), .lb_re(lb_re), .lb_ra(lb_ra), .mk_pulse(mk_pulse), .pos_hc(pos_hc));
`endif
  wire [16:0] ext_addr; wire ext_rd, ext_wr; wire [7:0] ext_wdata, ext_rdata;
  wire [2:0] ph = dbg_phase;
  wire ready_m;   // the machine waits for the SDRAM's power-up (the board holds it in reset until ready_m; here its tick is gated)
  ts_machine u_m (.clk(clk), .tick(tick && ready_m), .rst(rst), .ext_addr(ext_addr), .ext_rd(ext_rd), .ext_wr(ext_wr), .ext_wdata(ext_wdata), .ext_rdata(ext_rdata),
    .keys_n(keys_n), .ear(ear), .joy0_n(joy0_n), .joy1_n(joy1_n), .ay_mix(ay_mix), .dump_req(1'b0), .dump_addr(14'd0), .dump_q(), .dump_ack(), .m1_addr(), .ph_o(), .ff_o(), .border_o(),
    .pix_valid(pix_valid), .pix_line(pix_line), .pix_col(pix_col), .pix_c(pix_c), .frame_start(frame_start), .speaker(speaker), .mic(mic),
    .dbg_a(dbg_a), .dbg_do(dbg_do), .dbg_pins(dbg_pins), .dbg_intack_n(dbg_intack_n), .dbg_di(dbg_di), .dbg_int_n(dbg_int_n), .dbg_cen(dbg_cen), .dbg_phase(dbg_phase), .dbg_row_new(dbg_row_new), .dbg_f4(dbg_f4), .dbg_ff(dbg_ff),
    .dbg_wait_n(dbg_wait_n), .dbg_hold(dbg_hold), .dbg_cen_in(dbg_cen_in), .dbg_reg(dbg_reg), .dbg_bwz(dbg_bwz), .dbg_bq(dbg_bq), .dbg_bsetei(dbg_bsetei),
    .dbg_dirset(dbg_dirset), .dbg_dir(dbg_dir), .dbg_dirwz(dbg_dirwz), .dbg_dirq(dbg_dirq),
    .ov_stop_en(ov_stop_en), .ov_stop(ov_stop), .ov_int_en(ov_int_en), .ov_int(ov_int), .ov_di_en(ov_di_en), .ov_di(ov_di),
    .pl_en(pl_en), .pl_f4(pl_f4), .pl_ff(pl_ff), .pl_ph(pl_ph), .pl_lt(pl_lt), .pl_line(pl_line), .pl_border(pl_border), .pl_mic(pl_mic), .pl_spk(pl_spk), .pl_frames(pl_frames), .pl_req(pl_req), .pl_ayw_en(pl_ayw_en), .pl_ayw_sel(pl_ayw_sel), .pl_ayw_val(pl_ayw_val),
    .bd_we(bd_we), .bd_addr(bd_addr), .bd_din(bd_din), .bd_q(bd_q));
  // a power-on reset of the SDRAM side for the bench (the board's comes from the run register)
  reg [3:0] pu = 4'd0; always @(posedge clk_sd) if (pu != 4'hF) pu <= pu + 4'd1;
  wire rst_sd_n = (pu == 4'hF);
  wire mrst = rst || (dbg_hold && !dbg_cen_in);
  wire cs_n, ras_n, cas_n, we_n; wire [10:0] a; wire [1:0] ba; wire [3:0] dqm; wire [31:0] dq_o, dq_oen, mdq, dq_bus = (dq_o & ~dq_oen) | (mdq & dq_oen);
  wire dbg_rd_load, dbg_slot, dbg_slot_lost, t_done; wire [7:0] t_q; wire [31:0] cnt_rd, cnt_wr, cnt_ref;
  ts_board_mem mem(.clk_mach(clk), .clk_sd(clk_sd), .rst_sd_n(rst_sd_n), .mrst(mrst), .ph(ph), .ext_addr(ext_addr), .ext_rd(ext_rd), .ext_wr(ext_wr), .ext_wdata(ext_wdata), .ext_rdata(ext_rdata),
    .t_req(1'b0), .t_we(1'b0), .t_addr(21'd0), .t_wdata(8'd0), .t_done(t_done), .t_q(t_q), .ready_m(ready_m), .cnt_rd(cnt_rd), .cnt_wr(cnt_wr), .cnt_ref(cnt_ref), .gap_max(gap_max), .late_cnt(late_cnt), .gap_clr(1'b0),
    .dbg_rd_load(dbg_rd_load), .dbg_slot(dbg_slot), .dbg_slot_lost(dbg_slot_lost),
    .cs_n(cs_n), .ras_n(ras_n), .cas_n(cas_n), .we_n(we_n), .a(a), .ba(ba), .dqm(dqm), .dq_o(dq_o), .dq_oen(dq_oen), .dq_i(dq_bus), .plant_en(plant_en), .plant_addr(plant_addr));
  wire [2:0] mcl, mbl;
  sd_model model(.clk(clk_sd), .cs_n(cs_n), .ras_n(ras_n), .cas_n(cas_n), .we_n(we_n), .a(a), .ba(ba), .dqm(dqm), .dq_i(dq_bus), .dq_o(mdq),
    .m_trcd(4'd3), .m_trp(4'd3), .m_atrcd(4'd3), .m_atrp(4'd3), .m_dly(2'd0), .m_wlo(4'd0), .m_whi(4'd15), .m_wrap(1'b0), .m_hole(5'd16), .m_badb(1'b0), .ph(6'd0), .psda(4'd0),
    .fault_en(1'b0), .fault_addr(32'd0), .fault_mask(32'd0), .viol(viol), .viol_mask(viol_mask), .nref(nref), .max_gap(max_gap), .mode_cl(mcl), .mode_bl(mbl), .inited());
  // the RAM backdoor
`ifdef RAM_BRAM
  assign mbd_q = mem.bram[mbd_addr];
  always @(posedge clk) if (mbd_we) mem.bram[mbd_addr] <= mbd_din;
`else
  wire [20:0] bw = {8'd0, mbd_addr[14:2]};
  assign mbd_q = model.mem[bw] >> (8 * mbd_addr[1:0]);
  always @(posedge clk) if (mbd_we) begin
    case (mbd_addr[1:0])
      2'd0: model.mem[bw][7:0] <= mbd_din; 2'd1: model.mem[bw][15:8] <= mbd_din; 2'd2: model.mem[bw][23:16] <= mbd_din; default: model.mem[bw][31:24] <= mbd_din;
    endcase
  end
`endif
endmodule
