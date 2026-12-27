// Ours (step EB, fpga/ENGINE_MEMORY_BRIEF.md 7.1), MIT. Simulation top of the engine buffer's bench (tests/fpga-ebuf.mjs): scld2_ebuf on ts_sdram_port, ts_sdram and the SDRAM model, on the two clocks of harness.h.
// The bench (ebuf_bench.cpp) plays the engine core (m_*, start), the CPU (ext_*) and the display (sc_d_*) on the machine clock. bd_*: the chip model's words by the back door (bank, word).
module ebuf_top (
  input clk_sd, input clk_mach, input clk_pix,
  input rst_sd_n, input mrst, input [2:0] ph, input [1:0] eff, input rslot_ev, input sc_hold,
  input start, input m_req, input m_we, input [16:0] m_addr, input [3:0] m_be, input [31:0] m_wdata, output m_ack, output m_idle, output m_rvalid, output [31:0] m_rdata,
  input [22:0] ext_addr, input ext_rd, input ext_wr, input [7:0] ext_wdata, output [7:0] ram_q, output [7:0] fast_b, output fast4, output rd_wait, output wr_wait,
  input sp_t, input sp_b, input [14:0] sp_line, output sp_rt, input [2:0] sp_qa, output [31:0] sp_q,   // R2: the sprites' row jobs; their words in a buffer as scld2_spr's
  input sc_d_req, input [16:0] sc_d_addr, output sc_d_ack, output sc_d_rvalid, output [31:0] sc_d_rdata,
  output ready_m, output [15:0] gap_max, output [31:0] viol,
  input bd_we, input [20:0] bd_word, input [31:0] bd_din, output [31:0] bd_q);
  wire [31:0] dq_o, dq_oen, mdq, nref, max_gap; wire [15:0] viol_mask; wire [2:0] mcl, mbl; wire inited;
  wire [31:0] dq_bus = (dq_o & ~dq_oen) | (mdq & dq_oen);
  wire cs_n, ras_n, cas_n, we_n; wire [10:0] a; wire [1:0] ba; wire [3:0] dqm;
  wire [23:0] fq; assign fast_b = fq[7:0];
  wire ej_t, ej_we, ej_h, ej_tk, er_t, sd_rwe; wire [14:0] ej_line; wire [8:0] sd_wa; wire [2:0] sd_ra; wire [31:0] sd_wq, sd_rd; wire [3:0] sd_wm;
  scld2_ebuf ebuf(.clk(clk_mach), .rst(mrst), .start(start), .m_req(m_req), .m_we(m_we), .m_addr(m_addr), .m_be(m_be), .m_wdata(m_wdata), .m_ack(m_ack), .m_idle(m_idle), .m_rvalid(m_rvalid), .m_rdata(m_rdata),
    .ej_t(ej_t), .ej_we(ej_we), .ej_h(ej_h), .ej_line(ej_line), .ej_tk(ej_tk), .er_t(er_t), .clk_sd(clk_sd), .sd_wa(sd_wa), .sd_wq(sd_wq), .sd_wm(sd_wm), .sd_rwe(sd_rwe), .sd_ra(sd_ra), .sd_rd(sd_rd));
  wire sp_rwe; wire [2:0] sp_wa; reg [31:0] spbuf [0:7];
`ifdef PLANT_SPR_HALF
  always @(posedge clk_sd) if (sp_rwe) spbuf[{~sp_wa[2], sp_wa[1:0]}] <= sd_rd;     // planted fault (bench only): a sprite row's words in the other half, to show the sprite comparison sees it
`else
  always @(posedge clk_sd) if (sp_rwe) spbuf[sp_wa] <= sd_rd;
`endif
  assign sp_q = spbuf[sp_qa];
  ts_sdram_port #(22500, 640, 3) port(.sp_t(sp_t), .sp_b(sp_b), .sp_line(sp_line), .sp_rt(sp_rt), .sp_rwe(sp_rwe), .sp_wa(sp_wa), .clk_mach(clk_mach), .clk_sd(clk_sd), .rst_sd_n(rst_sd_n), .mrst(mrst), .ext_vid(ext_addr[22:21] == 2'b10), .rd_wait(rd_wait), .wr_wait(wr_wait),
    .sc_d_req(sc_d_req), .sc_d_addr(sc_d_addr), .sc_d_ack(sc_d_ack), .sc_d_rvalid(sc_d_rvalid), .sc_d_rdata(sc_d_rdata),
    .ej_t(ej_t), .ej_we(ej_we), .ej_h(ej_h), .ej_line(ej_line), .ej_tk(ej_tk), .er_t(er_t), .sd_wa(sd_wa), .sd_wq(sd_wq), .sd_wm(sd_wm), .sd_rwe(sd_rwe), .sd_ra(sd_ra), .sd_rd(sd_rd),
    .go_dma(1'b0), .mv_busy(1'b0), .ph(ph), .eff(eff), .rslot_ev(rslot_ev), .hold_run(1'b0), .sc_hold(sc_hold),
    .ext_addr(ext_addr), .ext_m3(ext_addr[22:21] == 2'b11), .ext_rd(ext_rd), .ext_wr(ext_wr), .ext_wdata(ext_wdata), .ram_q(ram_q), .fast_q(fq), .fast4(fast4),
    .ext_ov(1'b0), .ov_addr(21'd0), .rd_sd(1'b1), .rd_b2(1'b0), .w2_wr(1'b0), .w2_addr(21'd0), .w2_data(8'd0), .w2_tape(1'b0),
    .d_rd(1'b0), .d_wr(1'b0), .d_bank(2'd0), .d_addr(21'd0), .d_wword(32'd0), .d_wmask(4'd0), .d_q(), .d_ok(), .slot_want(), .d_mode(2'd0), .d_busy(),
    .t_req(1'b0), .t_we(1'b0), .t_addr(21'd0), .t_wdata(8'd0), .t_done(), .t_q(), .ready_m(ready_m), .cnt_rd(), .cnt_wr(), .cnt_ref(), .gap_max(gap_max), .late_cnt(), .gap_clr(1'b0),
    .dbg_rd_load(), .dbg_slot(), .dbg_slot_lost(), .cs_n(cs_n), .ras_n(ras_n), .cas_n(cas_n), .we_n(we_n), .a(a), .ba(ba), .dqm(dqm), .dq_o(dq_o), .dq_oen(dq_oen), .dq_i(dq_bus));
  sd_model model(.clk(clk_sd), .cs_n(cs_n), .ras_n(ras_n), .cas_n(cas_n), .we_n(we_n), .a(a), .ba(ba), .dqm(dqm), .dq_i(dq_bus), .dq_o(mdq),
    .m_trcd(4'd3), .m_trp(4'd3), .m_atrcd(4'd3), .m_atrp(4'd3), .m_dly(2'd0), .m_wlo(4'd0), .m_whi(4'd15), .m_wrap(1'b0), .m_hole(5'd16), .m_badb(1'b0), .ph(6'd0), .psda(4'd0),
    .fault_en(1'b0), .fault_addr(32'd0), .fault_mask(32'd0), .viol(viol), .viol_mask(viol_mask), .nref(nref), .max_gap(max_gap), .mode_cl(mcl), .mode_bl(mbl), .inited(inited));
  assign bd_q = model.mem[bd_word];
  always @(posedge clk_mach) if (bd_we) model.mem[bd_word] <= bd_din;
endmodule
