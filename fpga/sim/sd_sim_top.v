// Ours (F1b), MIT.
`include "sd_res.vh"
// Simulation top: the tester and the SDRAM model on one clock, and the screen on a second clock (the pixel clock).
module sd_sim_top #(parameter RB=1, INIT_WAIT=22500, REFI=640, SETTLE=1024)(
  input clk, input pclk, input rst,
  input [3:0] m_trcd, input [3:0] m_trp, input [1:0] m_dly, input [3:0] m_wlo, input [3:0] m_whi, input fault_en, input [31:0] fault_addr, input [31:0] fault_mask,
  output done, output pass, output [4:0] ph, output [15:0] err_data, output have_bad, output [20:0] bad_addr, output [31:0] bad_xor, output [8:0] swa, output [5:0] swb, output [15:0] swc, output [1:0] cap_c, output [1:0] cap_sel, output [3:0] psda, output [4:0] win_len,
  output [11:0] lat_hit, output [11:0] lat_empty, output [11:0] lat_miss, output [11:0] bl_hit, output [11:0] bl_empty, output [11:0] bl_miss,
  output [15:0] err_burst, output [15:0] kind_err, output [15:0] refs, output [11:0] lat_max,
  output [31:0] viol, output [15:0] viol_mask, output [31:0] nref, output [31:0] max_gap, output inited,
  output [9:0] tmds_r, output [9:0] tmds_g, output [9:0] tmds_b);
  wire cs_n, ras_n, cas_n, we_n, dq_oe; wire [10:0] a; wire [1:0] ba; wire [3:0] dqm; wire [31:0] dq_o; wire [31:0] mdq; wire [`SD_RES_W-1:0] res;
  wire [31:0] dq_bus = dq_oe ? dq_o : mdq;
  sd_core #(RB, INIT_WAIT, REFI, SETTLE) core(.clk(clk), .rst(rst), .cs_n(cs_n), .ras_n(ras_n), .cas_n(cas_n), .we_n(we_n), .a(a), .ba(ba), .dqm(dqm), .dq_o(dq_o), .dq_oe(dq_oe), .dq_i(dq_bus),
    .done(done), .pass(pass), .ph(ph), .err_data(err_data), .have_bad(have_bad), .bad_addr(bad_addr), .bad_xor(bad_xor), .swa(swa), .swb(swb), .swc(swc), .cap_c(cap_c), .cap_sel(cap_sel), .psda(psda), .win_len(win_len),
    .lat_hit(lat_hit), .lat_empty(lat_empty), .lat_miss(lat_miss), .bl_hit(bl_hit), .bl_empty(bl_empty), .bl_miss(bl_miss), .err_burst(err_burst), .kind_err(kind_err), .refs(refs), .lat_max(lat_max), .res(res));
  wire [2:0] mcl, mbl;
  sd_model model(.clk(clk), .cs_n(cs_n), .ras_n(ras_n), .cas_n(cas_n), .we_n(we_n), .a(a), .ba(ba), .dqm(dqm), .dq_i(dq_bus), .dq_o(mdq), .m_trcd(m_trcd), .m_trp(m_trp), .m_dly(m_dly), .m_wlo(m_wlo), .m_whi(m_whi), .psda(psda),
    .fault_en(fault_en), .fault_addr(fault_addr), .fault_mask(fault_mask), .viol(viol), .viol_mask(viol_mask), .nref(nref), .max_gap(max_gap), .mode_cl(mcl), .mode_bl(mbl), .inited(inited));
  sd_video video(.clk_pix(pclk), .res(res), .tmds_r(tmds_r), .tmds_g(tmds_g), .tmds_b(tmds_b));
endmodule
