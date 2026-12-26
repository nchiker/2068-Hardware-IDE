// Ours (connected stage C1, fpga/SCLD2_CONNECT_BRIEF.md 7), MIT. The bench top of part C1: scld2_regs, scld2_pal and scld2_disp as the machine will join them (one clock; the real doubler reads the palette in clk_pix), with the
// doubler's output side as a few lines: a stock pixel is the fixed 16-colour table (the present ts_doubler's, from core/scld.js PALETTE), any other the palette entry of its index, read a clock after the stream leaves
// scld2_disp. Every port is brought out to the C++ bench (c1_bench.cpp).
module c1_top (
  input clk, input rst,
  input cpu_req, input cpu_we, input [5:0] cpu_reg, input [7:0] cpu_wdata, output cpu_ack, output cpu_wait, output [7:0] cpu_rdata,
  input frame_tick, input [8:0] line_in, input [2:0] mode,
  input s_valid, input [8:0] s_line, input [9:0] s_col, input [3:0] s_c,
  output d_req, output [16:0] d_addr, input d_ack, input d_rvalid, input [31:0] d_rdata,
  output [7:0] late_lines, output [5:0] wbase,
  output reg r_valid, output reg [8:0] r_line, output reg [9:0] r_col, output reg [23:0] r_rgb
);
  wire pal_we; wire [7:0] pal_wa, pal_ra; wire [23:0] pal_wd, pal_rq, pal_aq;
  scld2_regs u_regs (.clk(clk), .rst(rst), .cpu_req(cpu_req), .cpu_we(cpu_we), .cpu_reg(cpu_reg), .cpu_wdata(cpu_wdata), .cpu_ack(cpu_ack), .cpu_wait(cpu_wait), .cpu_rdata(cpu_rdata),
    .frame_tick(frame_tick), .line(line_in), .wbase(wbase), .pal_we(pal_we), .pal_wa(pal_wa), .pal_wd(pal_wd), .pal_ra(pal_ra), .pal_rq(pal_rq));
  wire o_valid, o_stock; wire [8:0] o_line; wire [9:0] o_col; wire [7:0] o_idx;
  scld2_disp u_disp (.clk(clk), .rst(rst), .mode(mode), .s_valid(s_valid), .s_line(s_line), .s_col(s_col), .s_c(s_c), .shown(1'b0), .xoff(9'd0), .yoff(9'd0), .flash(1'b0), .rec_a(), .rec_q(18'd0), .d_act(), .lb_rd(), .lb_ra(), .lb_clr(), .lb_q(15'd0), .lb_q2(15'd0), .o_two(), .o_sub(), .lb_hide(1'b0), .bg_live(8'd0), .bg_set(), .bg_num(), .o_valid(o_valid), .o_line(o_line), .o_col(o_col), .o_idx(o_idx), .o_stock(o_stock),
    .d_req(d_req), .d_addr(d_addr), .d_ack(d_ack), .d_rvalid(d_rvalid), .d_rdata(d_rdata), .late_lines(late_lines));
  scld2_pal u_pal (.clk_m(clk), .we(pal_we), .wa(pal_wa), .wd(pal_wd), .rb_a(pal_ra), .rb_q(pal_rq), .clk_p(clk), .ra_a(o_idx), .ra_q(pal_aq));
  // the stock table (core/scld.js PALETTE: bit 0 blue, 1 red, 2 green, +8 bright)
  function [23:0] stock16(input [3:0] n);
    reg [7:0] v;
    begin v = n[3] ? 8'd255 : 8'd205; stock16 = {n[1] ? v : 8'd0, n[2] ? v : 8'd0, n[0] ? v : 8'd0}; end
  endfunction
  reg v1, st1; reg [8:0] l1; reg [9:0] c1; reg [3:0] sc;
  always @(posedge clk) begin
    v1 <= o_valid; l1 <= o_line; c1 <= o_col; st1 <= o_stock; sc <= o_idx[3:0];
    r_valid <= v1; r_line <= l1; r_col <= c1; r_rgb <= st1 ? stock16(sc) : pal_aq;
  end
endmodule
