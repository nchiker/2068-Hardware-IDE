// Ours (W2), MIT. Simulation top of the read buffer's bench (tests/fpga-buf.mjs): ts_sdram_port with its read buffer (ts_rdbuf) and the SDRAM model, on the two clocks of harness.h. The bench plays the CPU, the DMA's
// movers, the engine and the display on the machine clock (fpga/sim/board/buf_bench.cpp). bd_*: the chip model's words by the back door (bank, word).
module buf_top (
  input clk_sd, input clk_mach, input clk_pix,
  input rst_sd_n, input mrst, input [2:0] ph, input [1:0] eff, input rslot_ev, input hold_run,
  input dma_go, input mv_busy,
  input [22:0] ext_addr, input ext_rd, input ext_wr, input [7:0] ext_wdata, input rd_sd, input rd_b2, input ext_ov, input [20:0] ov_addr,
  input w2_wr, input [20:0] w2_addr, input [7:0] w2_data,
  output [7:0] ram_q, output [7:0] fast_b, output fast4, output rd_wait, output wr_wait, output hit,
  input d_rd, input d_wr, input [1:0] d_bank, input [20:0] d_addr, input [31:0] d_wword, input [3:0] d_wmask, input [1:0] d_mode, output d_busy,
  input ej_t, input [16:0] ej_addr, input [31:0] ej_wd, output ej_tk,        // the engine: a burst write of one word (ej_addr its word address), as scld2_ebuf offers it
  input sc_d_req, input [16:0] sc_d_addr, output sc_d_ack, output sc_d_rvalid,
  output ready_m, output [15:0] gap_max, output [15:0] late_cnt, output [31:0] viol,
  input bd_we, input [20:0] bd_word, input [31:0] bd_din, output [31:0] bd_q);
  wire [31:0] dq_o, dq_oen, mdq, nref, max_gap; wire [15:0] viol_mask; wire [2:0] mcl, mbl; wire inited;
  wire [31:0] dq_bus = (dq_o & ~dq_oen) | (mdq & dq_oen);
  wire cs_n, ras_n, cas_n, we_n; wire [10:0] a; wire [1:0] ba; wire [3:0] dqm;
  wire [23:0] fq; assign fast_b = fq[7:0];
  wire [2:0] sd_wa; reg [3:0] sd_wm; always @(posedge clk_sd) sd_wm <= (sd_wa[1:0] == ej_addr[1:0]) ? 4'hF : 4'h0;      // a clock after sd_wa, as scld2_ebuf answers
  ts_sdram_port #(22500, 640, 3) port(.sp_t(1'b0), .sp_b(1'b0), .sp_line(15'd0), .sp_rt(), .sp_rwe(), .sp_wa(), .clk_mach(clk_mach), .clk_sd(clk_sd), .rst_sd_n(rst_sd_n), .mrst(mrst), .ext_vid(ext_addr[22:21] == 2'b10), .rd_wait(rd_wait), .wr_wait(wr_wait),
    .sc_d_req(sc_d_req), .sc_d_addr(sc_d_addr), .sc_d_ack(sc_d_ack), .sc_d_rvalid(sc_d_rvalid), .sc_d_rdata(),
    .ej_t(ej_t), .ej_we(1'b1), .ej_h(1'b0), .ej_line(ej_addr[16:2]), .ej_tk(ej_tk), .er_t(), .sd_wa(sd_wa), .sd_wq(ej_wd), .sd_wm(sd_wm), .sd_rwe(), .sd_ra(), .sd_rd(),
    .go_dma(dma_go), .mv_busy(mv_busy), .ph(ph), .eff(eff), .rslot_ev(rslot_ev), .hold_run(hold_run), .sc_hold(1'b0),
    .ext_addr(ext_addr), .ext_m3(ext_addr[22:21] == 2'b11), .ext_rd(ext_rd), .ext_wr(ext_wr), .ext_wdata(ext_wdata), .ram_q(ram_q), .fast_q(fq), .fast4(fast4),
    .ext_ov(ext_ov), .ov_addr(ov_addr), .rd_sd(rd_sd), .rd_b2(rd_b2), .w2_wr(w2_wr), .w2_addr(w2_addr), .w2_data(w2_data), .w2_tape(1'b0),
    .d_rd(d_rd), .d_wr(d_wr), .d_bank(d_bank), .d_addr(d_addr), .d_wword(d_wword), .d_wmask(d_wmask), .d_q(), .d_ok(), .slot_want(), .d_mode(d_mode), .d_busy(d_busy),
    .t_req(1'b0), .t_we(1'b0), .t_addr(21'd0), .t_wdata(8'd0), .t_done(), .t_q(), .ready_m(ready_m), .cnt_rd(), .cnt_wr(), .cnt_ref(), .gap_max(gap_max), .late_cnt(late_cnt), .gap_clr(1'b0),
    .dbg_rd_load(), .dbg_slot(), .dbg_slot_lost(), .cs_n(cs_n), .ras_n(ras_n), .cas_n(cas_n), .we_n(we_n), .a(a), .ba(ba), .dqm(dqm), .dq_o(dq_o), .dq_oen(dq_oen), .dq_i(dq_bus));
  assign hit = port.hit;
  sd_model model(.clk(clk_sd), .cs_n(cs_n), .ras_n(ras_n), .cas_n(cas_n), .we_n(we_n), .a(a), .ba(ba), .dqm(dqm), .dq_i(dq_bus), .dq_o(mdq),
    .m_trcd(4'd3), .m_trp(4'd3), .m_atrcd(4'd3), .m_atrp(4'd3), .m_dly(2'd0), .m_wlo(4'd0), .m_whi(4'd15), .m_wrap(1'b0), .m_hole(5'd16), .m_badb(1'b0), .ph(6'd0), .psda(4'd0),
    .fault_en(1'b0), .fault_addr(32'd0), .fault_mask(32'd0), .viol(viol), .viol_mask(viol_mask), .nref(nref), .max_gap(max_gap), .mode_cl(mcl), .mode_bl(mbl), .inited(inited));
  assign bd_q = model.mem[bd_word];
  always @(posedge clk_mach) if (bd_we) model.mem[bd_word] <= bd_din;
endmodule
