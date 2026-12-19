// Ours (F1b), MIT.
`include "sd_res.vh"
// Simulation top: the tester and the SDRAM model on one clock, and the screen on a second clock (the pixel clock).
module sd_sim_top #(parameter RB=1, INIT_WAIT=22500, REFI=640, SETTLE=1024, HR=2, HOLD=512)(
  input clk, input pclk, input rst, input lock,
  input m_wrap, input [4:0] m_hole, input m_badb,
  input [3:0] m_trcd, input [3:0] m_trp, input [3:0] m_atrcd, input [3:0] m_atrp, input [1:0] m_dly, input [3:0] m_wlo, input [3:0] m_whi, input fault_en, input [31:0] fault_addr, input [31:0] fault_mask,
  output done, output pass, output [5:0] ph, output [15:0] err_data, output have_bad, output [20:0] bad_addr, output [31:0] bad_xor, output [8:0] swa, output [8:0] swh, output [15:0] hold_err, output [5:0] swb, output [47:0] swc, output [2:0] holes, output disagree, output [15:0] lock_lost, output [1:0] cap_c, output [1:0] cap_sel, output [3:0] psda, output [4:0] win_len,
  output [11:0] lat_hit, output [11:0] lat_empty, output [11:0] lat_miss, output [11:0] bl_hit, output [11:0] bl_empty, output [11:0] bl_miss,
  output [15:0] err_burst, output [15:0] kind_err, output [15:0] refs, output [11:0] lat_max,
  output [31:0] viol, output [15:0] viol_mask, output [31:0] nref, output [31:0] max_gap, output inited,
  output [9:0] tmds_r, output [9:0] tmds_g, output [9:0] tmds_b, output uart_tx, output [8191:0] lines_o, output [`SD_RES_W-1:0] res_o);
  wire rst_u; sd_rst u_rst(.clk(clk), .lock1(lock), .lock2(1'b1), .rst(rst_u));     // the board's reset logic, with the bench's LOCK on it
  wire rst_c = rst | rst_u;
  wire cs_n, ras_n, cas_n, we_n; wire [31:0] dq_oen; wire [10:0] a; wire [1:0] ba; wire [3:0] dqm; wire [31:0] dq_o; wire [31:0] mdq; wire [`SD_RES_W-1:0] res;
  wire [31:0] dq_bus = (dq_o & ~dq_oen) | (mdq & dq_oen);
  sd_core #(RB, INIT_WAIT, REFI, SETTLE, HR, HOLD) core(.clk(clk), .rst(rst_c), .lock(lock), .cs_n(cs_n), .ras_n(ras_n), .cas_n(cas_n), .we_n(we_n), .a(a), .ba(ba), .dqm(dqm), .dq_o(dq_o), .dq_oen(dq_oen), .dq_i(dq_bus),
    .done(done), .pass(pass), .ph(ph), .err_data(err_data), .have_bad(have_bad), .bad_addr(bad_addr), .bad_xor(bad_xor), .swa(swa), .swh(swh), .hold_err(hold_err), .swb(swb), .swc(swc), .holes(holes), .disagree(disagree), .lock_lost(lock_lost), .cap_c(cap_c), .cap_sel(cap_sel), .psda(psda), .win_len(win_len),
    .lat_hit(lat_hit), .lat_empty(lat_empty), .lat_miss(lat_miss), .bl_hit(bl_hit), .bl_empty(bl_empty), .bl_miss(bl_miss), .err_burst(err_burst), .kind_err(kind_err), .refs(refs), .lat_max(lat_max), .res(res));
  wire [2:0] mcl, mbl;
  sd_model model(.clk(clk), .cs_n(cs_n), .ras_n(ras_n), .cas_n(cas_n), .we_n(we_n), .a(a), .ba(ba), .dqm(dqm), .dq_i(dq_bus), .dq_o(mdq), .m_trcd(m_trcd), .m_trp(m_trp), .m_atrcd(m_atrcd), .m_atrp(m_atrp), .m_dly(m_dly), .m_wlo(m_wlo), .m_whi(m_whi), .m_wrap(m_wrap), .m_hole(m_hole), .m_badb(m_badb), .ph(ph), .psda(psda),
    .fault_en(fault_en), .fault_addr(fault_addr), .fault_mask(fault_mask), .viol(viol), .viol_mask(viol_mask), .nref(nref), .max_gap(max_gap), .mode_cl(mcl), .mode_bl(mbl), .inited(inited));
  wire res_done;
  sd_video #(.HOLD_MS(0)) video(.clk_pix(pclk), .res(res), .tmds_r(tmds_r), .tmds_g(tmds_g), .tmds_b(tmds_b), .lines_o(lines_o), .done_o(res_done), .res_o(res_o));
  // the serial report with 4 pixel clocks to the bit and a short pause, so that a run sees two reports (the board: 219 and 25,200,000)
  ts_uart_report #(.DIV(4), .PERIOD(50000), .ROWS(27)) report(.clk(pclk), .rst(1'b0), .go(res_done), .res(res_o), .lines(lines_o), .tx(uart_tx));
endmodule
