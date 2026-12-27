// Ours (SCLD 2 rest R2, tests/fpga-scld2r2.mjs), MIT. The bench top of the sprites: scld2_conn as the machine joins it, the engine's memory side tied off (no command is given), the display's requests and the
// sprites' row jobs played by spr_bench.cpp.
module spr_top (
  input clk, input rst, input clk_sd,
  input c_req, input c_we, input [5:0] c_reg, input [7:0] c_wdata, output c_ack, output c_wait, output [7:0] c_rdata,
  input frame_tick, input latch_tick, input flash, input s_valid, input [8:0] s_line, input [9:0] s_col, input [3:0] s_c,
  output o_valid, output [8:0] o_line, output [9:0] o_col, output [7:0] o_idx, output o_stock, output o_two, output o_sub,
  output d_req, output [16:0] d_addr, input d_ack, input d_rvalid, input [31:0] d_rdata,
  output sp_t, output sp_b, output [14:0] sp_line, input sp_rt, input sp_rwe, input [2:0] sp_wa, input [31:0] sd_rd,
  output [7:0] late_lines, output [7:0] sp_unfin
);
  wire ej_t, ej_we, ej_h; wire [14:0] ej_line; wire [31:0] sd_wq; wire [3:0] sd_wm;
  scld2_conn u_conn (.hk_we(1'b0), .hk_a(14'd0), .v_req(), .v_addr(), .v_take(1'b0), .v_q(8'd0), .mv_vid(1'b0), .vw_want(1'b0), .vw_hold(), .clk(clk), .rst(rst), .c_req(c_req), .c_we(c_we), .c_reg(c_reg), .c_wdata(c_wdata), .bank_in(1'b0), .c_ack(c_ack), .c_wait(c_wait), .c_rdata(c_rdata),
    .frame_tick(frame_tick), .line_in(9'd0), .latch_tick(latch_tick), .flash(flash), .s_valid(s_valid), .s_line(s_line), .s_col(s_col), .s_c(s_c), .o_valid(o_valid), .o_line(o_line), .o_col(o_col), .o_idx(o_idx), .o_stock(o_stock), .o_two(o_two), .o_sub(o_sub),
    .clk_p(clk), .pa_a(8'd0), .pa_q(),
    .ej_t(ej_t), .ej_we(ej_we), .ej_h(ej_h), .ej_line(ej_line), .ej_tk(ej_t), .er_t(1'b0), .clk_sd(clk_sd), .sd_wa(3'd0), .sd_wq(sd_wq), .sd_wm(sd_wm), .sd_rwe(1'b0), .sd_ra(3'd0), .sd_rd(sd_rd),
    .d_req(d_req), .d_addr(d_addr), .d_ack(d_ack), .d_rvalid(d_rvalid), .d_rdata(d_rdata), .slot_want(), .d_act(),
    .sp_t(sp_t), .sp_b(sp_b), .sp_line(sp_line), .sp_rt(sp_rt), .sp_rwe(sp_rwe), .sp_wa(sp_wa), .sp_unfin(sp_unfin),
    .late_lines(late_lines), .wbase(), .mode(), .busy(), .run(), .start(), .slot_v());
endmodule
