// Ours (engine core measurement, fpga/ENGINE_BRIEF.md section 5), MIT. The bench top: the front and the engine with every port brought out to the C++ bench, and the debug outputs that must not be in the
// measured modules: dbg_tally (slots since the command write, accumulated here from the engine's slot_v), dbg_busy, dbg_run. PLANT_* defines are bench-only faults, each compiled for one run.
module engine_top (
  input clk, input rst,
  input cpu_req, input cpu_we, input [5:0] cpu_reg, input [7:0] cpu_wdata,
  output cpu_ack, output cpu_wait, output [7:0] cpu_rdata,
  input bank_in,
  output m_req, output m_we, output [16:0] m_addr, output [3:0] m_be, output [31:0] m_wdata, input m_ack, input m_rvalid, input [31:0] m_rdata,
  output [12:0] r_addr, output r_re, output r_we, output [17:0] r_d, input [17:0] r_q,
  output [11:0] c_addr, input c_q, input any_cov,
  output [19:0] dbg_tally, output dbg_busy, output dbg_run, output dbg_start, output [2:0] dbg_mode, output dbg_drawn
);
  wire start, go, romset, busy, run, clr_pace;
  wire [3:0] cmd; wire [2:0] mode, eng_win; wire drawn; wire [7:0] vl, vt;
  wire [4:0] p_idx; wire [7:0] p_q; wire [3:0] w_idx; wire [7:0] w_q, w_wd; wire w_we;
  wire ans_clr, ans_we; wire [39:0] ans; wire [9:0] slot_v;
  scld2_front u_front (.clk(clk), .rst(rst), .cpu_req(cpu_req), .cpu_we(cpu_we), .cpu_reg(cpu_reg), .cpu_wdata(cpu_wdata), .cpu_ack(cpu_ack), .cpu_wait(cpu_wait), .cpu_rdata(cpu_rdata),
    .bank_in(bank_in), .start(start), .go(go), .cmd(cmd), .mode_o(mode), .drawn_o(drawn), .romset(romset), .eng_win(eng_win), .view_left(vl), .view_top(vt),
    .p_idx(p_idx), .p_q(p_q), .w_idx(w_idx), .w_q(w_q), .w_we(w_we), .w_wd(w_wd), .ans_clr(ans_clr), .ans_we(ans_we), .ans(ans), .busy(busy), .run(run), .clr_pace(clr_pace));
`ifdef ENGINE2
`ifndef UCODE_HEX
`define UCODE_HEX "out/fpga/engine2/ucode.hex"
`endif
  scld2_mc #(.UCODE(`UCODE_HEX)) u_engine (.clk(clk), .rst(rst), .start(start), .go(go), .cmd(cmd), .mode(mode), .drawn(drawn), .romset(romset), .win(eng_win), .view_left(vl), .view_top(vt),
    .p_idx(p_idx), .p_q(p_q), .w_idx(w_idx), .w_q(w_q), .w_we(w_we), .w_wd(w_wd), .ans_clr(ans_clr), .ans_we(ans_we), .ans(ans), .clr_pace(clr_pace),
    .busy(busy), .run(run), .slot_v(slot_v),
    .m_req(m_req), .m_we(m_we), .m_addr(m_addr), .m_be(m_be), .m_wdata(m_wdata), .m_ack(m_ack), .m_rvalid(m_rvalid), .m_rdata(m_rdata),
    .r_addr(r_addr), .r_re(r_re), .r_we(r_we), .r_d(r_d), .r_q(r_q), .c_addr(c_addr), .c_q(c_q), .any_cov(any_cov));
`else
  scld2_engine u_engine (.clk(clk), .rst(rst), .start(start), .go(go), .cmd(cmd), .mode(mode), .drawn(drawn), .romset(romset), .win(eng_win), .view_left(vl), .view_top(vt),
    .p_idx(p_idx), .p_q(p_q), .w_idx(w_idx), .w_q(w_q), .w_we(w_we), .w_wd(w_wd), .ans_clr(ans_clr), .ans_we(ans_we), .ans(ans), .clr_pace(clr_pace),
    .busy(busy), .run(run), .slot_v(slot_v),
    .m_req(m_req), .m_we(m_we), .m_addr(m_addr), .m_be(m_be), .m_wdata(m_wdata), .m_ack(m_ack), .m_rvalid(m_rvalid), .m_rdata(m_rdata),
    .r_addr(r_addr), .r_re(r_re), .r_we(r_we), .r_d(r_d), .r_q(r_q), .c_addr(c_addr), .c_q(c_q), .any_cov(any_cov));
`endif
  reg [19:0] tally;
  always @(posedge clk) begin
    if (rst) tally <= 20'd0;
    else if (start) tally <= {10'd0, slot_v};         // slot_v is zero in clock c0
    else tally <= tally + {10'd0, slot_v};
  end
  assign dbg_tally = tally; assign dbg_busy = busy; assign dbg_run = run; assign dbg_start = start; assign dbg_mode = mode; assign dbg_drawn = drawn;
endmodule
