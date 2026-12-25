// Ours (F5 part 1), MIT. Simulation top of the SDRAM bench: ts_sdram_port with the SDRAM model (fpga/sim/sd_model.v, F-34's defaults) on the two clocks of fpga/sim/board/harness.h.
// The pins go to the model through the same tri-state mux as fpga/sim/sd_sim_top.v; the command bus is brought out so the bench can log it (the power-up test).
module sdram_top #(parameter INIT_WAIT=22500, REFI=640)(
  input clk_sd, input clk_mach, input clk_pix,
  input rst_sd_n, input mrst, input [2:0] ph, input [22:0] ext_addr, input ext_rd, input ext_wr, input [7:0] ext_wdata, output [7:0] ram_q,
  input rd_sd, input rd_b2, input w2_wr, input [20:0] w2_addr, input [7:0] w2_data, input w2_tape,
  input d_rd, input d_wr, input [1:0] d_bank, input [20:0] d_addr, input [31:0] d_wword, input [3:0] d_wmask, output [31:0] d_q, output d_ok, output slot_want,
  input t_req, input t_we, input [20:0] t_addr, input [7:0] t_wdata, output t_done, output [7:0] t_q,
  output ready_m, output [31:0] cnt_rd, output [31:0] cnt_wr, output [31:0] cnt_ref, output [15:0] gap_max, output [15:0] late_cnt, input gap_clr,
  output dbg_rd_load, output dbg_slot, output dbg_slot_lost,
  output cs_n, output ras_n, output cas_n, output we_n, output [10:0] a, output [1:0] ba, output [3:0] dqm,
  input fault_en, input [31:0] fault_addr, input [31:0] fault_mask,
  output [31:0] viol, output [15:0] viol_mask, output [31:0] nref, output [31:0] max_gap, output inited);
  wire [31:0] dq_o, dq_oen, mdq; wire [2:0] mcl, mbl;
  wire [31:0] dq_bus = (dq_o & ~dq_oen) | (mdq & dq_oen);
  // the port's added-memory and video-memory flags, decoded as ts_board_mem decodes them
`ifdef PLANT_RSTWIPE
  // planted fault (bench only): something clears memory during a machine reset: zeros written through the port to HOME RAM, video memory and added memory in turn, one write every 8 clocks, from offset 0 up
  reg [13:0] wipe = 14'd0;
  always @(posedge clk_mach) wipe <= mrst ? wipe + 14'd1 : 14'd0;
  wire wp = mrst && wipe[2:0] == 3'd7;
  wire [22:0] ea = !mrst ? ext_addr : wipe[4:3] == 2'd0 ? (23'h010000 | wipe[13:5]) : wipe[4:3] == 2'd1 ? (23'h400000 | wipe[13:5]) : (23'h600000 | wipe[13:5]);
  wire ew = ext_wr || wp; wire [7:0] ed = mrst ? 8'd0 : ext_wdata;
`else
  wire [22:0] ea = ext_addr; wire ew = ext_wr; wire [7:0] ed = ext_wdata;
`endif
  ts_sdram_port #(INIT_WAIT, REFI) port(.sp_t(1'b0), .sp_b(1'b0), .sp_line(15'd0), .sp_rt(), .sp_rwe(), .sp_wa(), .clk_mach(clk_mach), .clk_sd(clk_sd), .rst_sd_n(rst_sd_n), .mrst(mrst), .ph(ph), .eff(2'd0), .rslot_ev(1'b0), .hold_run(1'b0), .sc_hold(1'b0), .go_dma(1'b0), .mv_busy(1'b0), .rd_wait(), .wr_wait(), .ext_addr(ea), .ext_m3(ea[22:21] == 2'b11), .ext_vid(ea[22:21] == 2'b10), .ext_rd(ext_rd), .ext_wr(ew), .ext_wdata(ed), .ram_q(ram_q), .fast_q(), .fast4(), .rd_sd(rd_sd), .rd_b2(rd_b2), .ext_ov(1'b0), .ov_addr(21'd0), .w2_wr(w2_wr), .w2_addr(w2_addr), .w2_data(w2_data), .w2_tape(w2_tape),
    .d_rd(d_rd), .d_wr(d_wr), .d_bank(d_bank), .d_addr(d_addr), .d_wword(d_wword), .d_wmask(d_wmask), .d_q(d_q), .d_ok(d_ok), .slot_want(slot_want), .t_req(t_req), .t_we(t_we), .t_addr(t_addr), .t_wdata(t_wdata), .t_done(t_done), .t_q(t_q), .ready_m(ready_m), .cnt_rd(cnt_rd), .cnt_wr(cnt_wr), .cnt_ref(cnt_ref), .gap_max(gap_max), .late_cnt(late_cnt), .gap_clr(gap_clr),
    .dbg_rd_load(dbg_rd_load), .dbg_slot(dbg_slot), .dbg_slot_lost(dbg_slot_lost),
    .cs_n(cs_n), .ras_n(ras_n), .cas_n(cas_n), .we_n(we_n), .a(a), .ba(ba), .dqm(dqm), .dq_o(dq_o), .dq_oen(dq_oen), .dq_i(dq_bus));
  // the model's phase inputs: the chip is read at phase window "all good" (m_wlo 0 to m_whi 15), tRCD and tRP at F-34's figures (3), no aged rows (the default: m_atrcd = m_trcd)
  sd_model model(.clk(clk_sd), .cs_n(cs_n), .ras_n(ras_n), .cas_n(cas_n), .we_n(we_n), .a(a), .ba(ba), .dqm(dqm), .dq_i(dq_bus), .dq_o(mdq),
    .m_trcd(4'd3), .m_trp(4'd3), .m_atrcd(4'd3), .m_atrp(4'd3), .m_dly(2'd0), .m_wlo(4'd0), .m_whi(4'd15), .m_wrap(1'b0), .m_hole(5'd16), .m_badb(1'b0), .ph(6'd0), .psda(4'd0),
    .fault_en(fault_en), .fault_addr(fault_addr), .fault_mask(fault_mask), .viol(viol), .viol_mask(viol_mask), .nref(nref), .max_gap(max_gap), .mode_cl(mcl), .mode_bl(mbl), .inited(inited));
endmodule
