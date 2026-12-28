// Ours (Engine 2 M4, fpga/ENGINE2_M4_BRIEF.md 4, decision F-124), MIT. The joined SCLD 2 engine: the register front (scld2_front), the microcoded core (scld2_mc, which holds the pace) and nothing else.
// The connected stage instantiates this module. The port list was frozen while M4 and the connected stage were two briefs; R2 added the q_* ports. At the cleanup (M4-7) the
// module was renamed from scld2_e2_top at the cleanup (C0), ports unchanged. Parameters (VALID, the command numbers whose program exists; UCODE paths) are not ports and may grow. VALID's default is the set of commands with a program (bit n = command n; M4-6: 1 2 3 4 5 6 7 8 10 11 and the questions 12 13 14 = 16'h7DFE); the connected stage passes nothing, and the bench does not override it either, so both run the same default. It widened with the dispatch; 16'h7DFE is the complete M4 set (M4-6: 3, 6, $82).
// `cpu_hit` says the register (cpu_reg = address - $40) is one the front answers ($41, $47, $4A, $50-$5A); an access to any other is answered outside. `mode_wr` is high for one clock when a mode write is performed
// (the display's records are cleared outside). `r_hold` is high while the record RAM's clear runs: the front waits commands and $55 as for its own window sweep. The debug group (busy, run, start, slot_v) is
// for the bench's protocol checks and the tally; the machine leaves it unconnected.
// FPGA: see scld2_front and scld2_mc; this module is wiring only (its own cells are expected to be about 0).
module scld2_engine #(parameter [31:0] VALID = 32'h00075DFE, parameter UCODE = "out/fpga/engine2/ucode.hex", parameter UCODE_B = "out/fpga/engine2/ucode_b.hex") (
  input clk, input rst,
  // CPU registers
  input cpu_req, input cpu_we, input [5:0] cpu_reg, input [7:0] cpu_wdata, input bank_in,
  output cpu_ack, output cpu_wait, output [7:0] cpu_rdata, output cpu_hit,
  input flip_pending,                                   // G1: a $46 write whose picture is not shown yet ($52 bit 5, scld2_motion)
  // state for the display
  output [2:0] mode, output drawn, output set_o, output mode_wr,
  // records RAM
  output [12:0] r_addr, output r_re, output r_we, output [17:0] r_d, input [17:0] r_q, input r_hold,
  // covered map
  output [11:0] c_addr, output c_row, output c_run, output c_desc, input c_q, input any_cov, input c_busy, input [5:0] c_cnt,
  // R5: the window-record writes, for scld2_cover
  output wm_we, output [6:0] wm_a, output [7:0] wm_d,
  // memory
  output m_req, output m_we, output [16:0] m_addr, output [3:0] m_be, output [31:0] m_wdata, input m_ack, input m_idle, input m_rvalid, input [31:0] m_rdata,
  // debug
  output busy, output run, output start, output [9:0] slot_v,
  // R2: questions $83 and $84, answered by scld2_spr (scld2_front); q_n, q_m: $84's sprites
  output q_req, input q_done, input q_we, input [3:0] q_idx, input [7:0] q_d, output [5:0] q_n, output [5:0] q_m,
  // F-231: the screen watch (scld2_watch), see scld2_front; p_idx_o: the engine's parameter address
  input int_start, input sw_act, input flush_wait, input [7:0] wp_q, output sweep_o, output [4:0] p_idx_o,
  output [7:0] view_left_o, output [7:0] view_top_o, output [1:0] view_scale_o, output view_wr,
  output fill_o                                   // SC3 (F-234): the command is FILL, during which the CPU's video writes are not held
);
  wire go, romset, clr_pace, stopq;
  wire [4:0] cmd; wire [2:0] eng_win; wire [7:0] vl, vt; wire [1:0] vs; assign view_scale_o = vs;
  assign fill_o = (cmd == 5'd12);
  wire [4:0] p_idx; wire [7:0] p_q; assign p_idx_o = p_idx; assign view_left_o = vl, view_top_o = vt; wire [3:0] w_idx, w_widx; wire [7:0] w_q, w_wd; wire w_we;
  wire ans_clr, ans_we; wire ans_bwe, st_full, st_refused, st_act; wire [3:0] ans_bidx; wire [7:0] ans_bd;
  scld2_front #(.VALID(VALID)) u_front (.clk(clk), .rst(rst), .cpu_req(cpu_req), .cpu_we(cpu_we), .cpu_reg(cpu_reg), .cpu_wdata(cpu_wdata), .cpu_ack(cpu_ack), .cpu_wait(cpu_wait), .cpu_rdata(cpu_rdata),
    .bank_in(bank_in), .flip_pending(flip_pending), .start(start), .go(go), .cmd(cmd), .mode_o(mode), .drawn_o(drawn), .set_o(set_o), .romset(romset), .eng_win(eng_win), .view_left(vl), .view_top(vt), .view_scale(vs), .view_wr(view_wr), .stopq(stopq),
    .p_idx(p_idx), .p_q(p_q), .w_idx(w_idx), .w_widx(w_widx), .w_q(w_q), .w_we(w_we), .w_wd(w_wd), .ans_clr(ans_clr), .ans_we(ans_we), .ans_bwe(ans_bwe), .ans_bidx(ans_bidx), .ans_bd(ans_bd), .st_full(st_full), .st_refused(st_refused), .st_act(st_act), .busy(busy), .run(run), .clr_pace(clr_pace),
    .r_hold(r_hold), .mode_wr(mode_wr), .cpu_hit(cpu_hit),
    .wm_we(wm_we), .wm_a(wm_a), .wm_d(wm_d),
    .q_req(q_req), .q_done(q_done), .q_we(q_we), .q_idx(q_idx), .q_d(q_d), .q_n(q_n), .q_m(q_m),
    .int_start(int_start), .sw_act(sw_act), .flush_wait(flush_wait), .wp_q(wp_q), .sweep_o(sweep_o));
  scld2_mc #(.UCODE(UCODE), .UCODE_B(UCODE_B)) u_core (.clk(clk), .rst(rst), .start(start), .go(go), .cmd(cmd), .mode(mode), .drawn(drawn), .romset(romset), .win(eng_win), .view_left(vl), .view_top(vt),
    .p_idx(p_idx), .p_q(p_q), .w_idx(w_idx), .w_widx(w_widx), .w_q(w_q), .w_we(w_we), .w_wd(w_wd), .ans_clr(ans_clr), .ans_we(ans_we), .ans_bwe(ans_bwe), .ans_bidx(ans_bidx), .ans_bd(ans_bd), .st_full(st_full), .st_refused(st_refused), .st_act(st_act), .clr_pace(clr_pace),
    .busy(busy), .run(run), .slot_v(slot_v),
    .m_req(m_req), .m_we(m_we), .m_addr(m_addr), .m_be(m_be), .m_wdata(m_wdata), .m_ack(m_ack), .m_idle(m_idle), .m_rvalid(m_rvalid), .m_rdata(m_rdata),
    .r_addr(r_addr), .r_re(r_re), .r_we(r_we), .r_d(r_d), .r_q(r_q), .c_addr(c_addr), .c_row(c_row), .c_run(c_run), .c_desc(c_desc), .c_q(c_q), .any_cov(any_cov), .c_busy(c_busy), .c_cnt(c_cnt), .stopq(stopq));
endmodule
