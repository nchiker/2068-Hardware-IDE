// Ours (connected stage C2, fpga/SCLD2_CONNECT_BRIEF.md 7), MIT. The bench top of part C2: scld2_conn as the machine will join it, with the doubler's output side as a few lines (as c1_top.v: a stock pixel is the fixed
// 16-colour table, any other the palette entry of its index) and the tally of the engine's slots (dbg_tally, accumulated as engine_top.v does). Every port goes to the C++ bench (c2_bench.cpp).
module c2_top (
  input clk, input rst, input clk_sd,
  input c_req, input c_we, input [5:0] c_reg, input [7:0] c_wdata, output c_ack, output c_wait, output [7:0] c_rdata,
  input frame_tick, input [8:0] line_in,
  input s_valid, input [8:0] s_line, input [9:0] s_col, input [3:0] s_c,
  output ej_t, output ej_we, output ej_h, output [14:0] ej_line, input ej_tk, input er_t,                   // the engine's jobs: the bench plays ts_sdram_port
  input [2:0] sd_wa, output [31:0] sd_wq, output [3:0] sd_wm, input sd_rwe, input [2:0] sd_ra, input [31:0] sd_rd,
  output d_req, output [16:0] d_addr, input d_ack, input d_rvalid, input [31:0] d_rdata, output slot_want,
  output [7:0] late_lines, output [5:0] wbase, output [2:0] dbg_mode, output dbg_busy, output dbg_run, output dbg_start, output [19:0] dbg_tally,
  output reg r_valid, output reg [8:0] r_line, output reg [9:0] r_col, output reg [23:0] r_rgb
);
  wire busy, run, start; wire [9:0] slot_v; wire [2:0] mode;
  wire o_valid, o_stock; wire [8:0] o_line; wire [9:0] o_col; wire [7:0] o_idx; wire [23:0] pa_q;
  scld2_conn u_conn (.hk_we(1'b0), .hk_a(14'd0), .v_req(), .v_addr(), .v_take(1'b0), .v_q(8'd0), .mv_vid(1'b0), .vw_want(1'b0), .vw_hold(), .clk(clk), .rst(rst), .c_req(c_req), .c_we(c_we), .c_reg(c_reg), .c_wdata(c_wdata), .bank_in(1'b0), .d_act(), .sp_t(), .sp_b(), .sp_line(), .sp_rt(1'b0), .sp_rwe(1'b0), .sp_wa(3'd0), .sp_unfin(), .c_ack(c_ack), .c_wait(c_wait), .c_rdata(c_rdata),
    .frame_tick(frame_tick), .line_in(line_in), .latch_tick(1'b0), .flash(1'b0), .s_valid(s_valid), .s_line(s_line), .s_col(s_col), .s_c(s_c), .o_valid(o_valid), .o_line(o_line), .o_col(o_col), .o_idx(o_idx), .o_stock(o_stock),
    .clk_p(clk), .pa_a(o_idx), .pa_q(pa_q),
    .ej_t(ej_t), .ej_we(ej_we), .ej_h(ej_h), .ej_line(ej_line), .ej_tk(ej_tk), .er_t(er_t), .clk_sd(clk_sd), .sd_wa(sd_wa), .sd_wq(sd_wq), .sd_wm(sd_wm), .sd_rwe(sd_rwe), .sd_ra(sd_ra), .sd_rd(sd_rd),
    .d_req(d_req), .d_addr(d_addr), .d_ack(d_ack), .d_rvalid(d_rvalid), .d_rdata(d_rdata), .slot_want(slot_want),
    .late_lines(late_lines), .wbase(wbase), .mode(mode), .busy(busy), .run(run), .start(start), .slot_v(slot_v));
  reg [19:0] tally;
  always @(posedge clk) begin
    if (rst) tally <= 20'd0;
    else if (start) tally <= {10'd0, slot_v};
    else tally <= tally + {10'd0, slot_v};
  end
  assign dbg_tally = tally; assign dbg_busy = busy; assign dbg_run = run; assign dbg_start = start; assign dbg_mode = mode;
  function [23:0] stock16(input [3:0] n);
    reg [7:0] v;
    begin v = n[3] ? 8'd255 : 8'd205; stock16 = {n[1] ? v : 8'd0, n[2] ? v : 8'd0, n[0] ? v : 8'd0}; end
  endfunction
  reg v1, st1; reg [8:0] l1; reg [9:0] c1; reg [3:0] sc;
  always @(posedge clk) begin
    v1 <= o_valid; l1 <= o_line; c1 <= o_col; st1 <= o_stock; sc <= o_idx[3:0];
    r_valid <= v1; r_line <= l1; r_col <= c1; r_rgb <= st1 ? stock16(sc) : pa_q;
  end
endmodule
