// Ours (connected stage C2, fpga/SCLD2_CONNECT_BRIEF.md 3.5, decisions F-150 (6) J1-J3, F-153, F-154), MIT. The join: the engine (scld2_engine), the registers the front does not answer (scld2_regs) with the palette RAM
// (scld2_pal), the record RAM (scld2_rec), the display (scld2_disp), the second picture and camera (scld2_motion, R1) and the engine's SDRAM client (scld2_ebuf). The covered cells of windows 2-7 come from scld2_cover (R5). Everything is in the machine clock.
// CPU side (brief 3.1): c_req holds an access to register c_reg ($40-$7F minus $40) until c_ack; cpu_hit (the front answers $41 $47 $4A $50-$5A) picks who answers, then scld2_motion's ($46 $5B-$5D $64 $68-$6B), everything else is scld2_regs. J3: c_rdata is registered once
// (valid from the clock after c_ack, the access's performing clock) and c_wait is the front's/regs' wait registered once, so it falls with c_rdata, never earlier.
// SDRAM side: the engine's requests (m_*) go through scld2_ebuf (step EB, fpga/ENGINE_MEMORY_BRIEF.md), which moves lines of 4 words as jobs (ej_t, ej_we, ej_h, ej_line; its words cross on clk_sd). The display's word requests (d_*) go straight out (the caller takes them with d_ack and answers on d_rvalid/d_rdata); slot_want
// is high while a display word is pending (F-154: the engine never raises it; refresh and tape are the memory side's).
// FPGA: c_rdata 8, c_wait 1, the 2:1 choices of ack, wait and data, and the buffer (see scld2_ebuf.v).
module scld2_conn #(parameter [31:0] VALID = 32'h00075DFE, parameter UCODE = "out/fpga/engine2/ucode.hex", parameter UCODE_B = "out/fpga/engine2/ucode_b.hex") (
  input clk, input rst,
  // CPU registers ($2F's pair, as ts_gw gives them)
  input c_req, input c_we, input [5:0] c_reg, input [7:0] c_wdata, input bank_in,
  output c_ack, output reg c_wait, output reg [7:0] c_rdata,
  // the frame's counters (ts_video, through ts_machine)
  input frame_tick, input [8:0] line_in,
  input latch_tick, input flash,        // line 39, T 0 (the shown picture and the view offset take effect); the stock flash phase
  // the pixel stream through the display, and the palette's read port (the doubler's side)
  input s_valid, input [8:0] s_line, input [9:0] s_col, input [3:0] s_c,
  output o_valid, output [8:0] o_line, output [9:0] o_col, output [7:0] o_idx, output o_stock,
  output o_two, output o_sub,                                   // R3b: the line has two monitor lines of its own; which one this pixel is (scld2_disp)
  input clk_p, input [7:0] pa_a, output [23:0] pa_q,
  // SDRAM: the engine's job (scld2_ebuf, to ts_sdram_port) and the display's request
  output ej_t, output ej_we, output ej_h, output [14:0] ej_line, input ej_tk, input er_t,
  input clk_sd, input [2:0] sd_wa, output [31:0] sd_wq, output [3:0] sd_wm, input sd_rwe, input [2:0] sd_ra, input [31:0] sd_rd,
  output d_req, output [16:0] d_addr, input d_ack, input d_rvalid, input [31:0] d_rdata, output slot_want,
  output d_act,                                                // W1: the display's fetch is wanted or running (scld2_disp)
  // R2: the sprites' SDRAM job (scld2_spr, to ts_sdram_port): 4 words of one sprite row; sp_rt toggles when the fourth is in the sprites' buffer
  output sp_t, output sp_b, output [14:0] sp_line, input sp_rt, input sp_rwe, input [2:0] sp_wa,
  // F-231, the screen watch: ts_mem's write hook, the display RAM's port B, the DMA's video piece. busy is the DMA's "engine busy": the engine, a sweep, marked cells.
  input hk_we, input [13:0] hk_a, output v_req, output [12:0] v_addr, input v_take, input [7:0] v_q, input mv_vid,
  // SC3 (fpga/SC3_BRIEF.md, F-234): vw_want: a CPU write to video memory is kept back (ts_board_mem); vw_hold: such a write is to be kept back (the engine draws, but not FILL, or marked cells wait for a sweep)
  input vw_want, output reg vw_hold,
  // reports and the bench's debug group
  output [7:0] late_lines, output [7:0] sp_unfin, output [5:0] wbase, output [2:0] mode, output busy, output run, output start, output [9:0] slot_v
);
  // ---- the screen watch ($45)
  wire fill_o, mark_o;
  wire e_busy, sw_act, flush_wait, dma_bsy, int_start, sweep_o, view_wr; wire [4:0] p_idx; wire [7:0] wp_q, link, vl, vt; wire [1:0] vs;
  wire w_hit = c_reg == 6'h05;
  wire c_dem = c_req & c_we & (((c_reg == 6'h12) & (c_wdata != 8'd0)) | (c_reg == 6'h07));
  // a start must not meet a mode write. A $5C access waits for a sweep or a due redraw instead (scld2_motion; with $5C here too, the walker would wait for the CPU and the CPU for the walker)
  wire w_block = c_req & (c_reg == 6'h01);
  // ---- the engine
  wire e_hit, e_ack, e_wait, mode_wr, drawn, set; wire [7:0] e_rdata;
  wire m_hit, m_ack_c, m_wait_c; wire [7:0] m_rdata_c;
  wire [12:0] r_addr; wire r_re, r_we; wire [17:0] r_d, r_q; wire r_hold;
  wire [11:0] c_addr; wire c_q, c_row, c_run, c_desc, c_busy, any_cov, wm_we; wire [5:0] c_cnt; wire [6:0] wm_a; wire [7:0] wm_d; wire m_req, m_we, m_ack, m_rvalid, m_idle; wire [16:0] m_addr; wire [3:0] m_be; wire [31:0] m_wdata, m_rdata;
  wire q_req, q_done, q_we; wire [3:0] q_idx; wire [7:0] q_d; wire [5:0] q_n, q_m;
  wire s_hit, s_ack, s_wait; wire [7:0] s_rdata; wire sp_latch, sp_on, sp_go, sp_act;
  wire lb_rd, lb_clr, lb_hide, bg_set; wire [9:0] lb_ra; wire [14:0] lb_q, lb_q2; wire [7:0] bg_live; wire [5:0] bg_num;
  // the register's address decides who answers; the engine's front is told of an access only when it is its own
  wire flip_pend;                                             // from the motion part: a $46 write waits for line 39 ($52 bit 5)
  scld2_engine #(.VALID(VALID), .UCODE(UCODE), .UCODE_B(UCODE_B)) u_e2 (.clk(clk), .rst(rst), .cpu_req(c_req & e_hit), .cpu_we(c_we), .cpu_reg(c_reg), .cpu_wdata(c_wdata), .bank_in(bank_in),
    .cpu_ack(e_ack), .cpu_wait(e_wait), .cpu_rdata(e_rdata), .cpu_hit(e_hit), .flip_pending(flip_pend), .mode(mode), .drawn(drawn), .set_o(set), .mode_wr(mode_wr),
    .r_addr(r_addr), .r_re(r_re), .r_we(r_we), .r_d(r_d), .r_q(r_q), .r_hold(r_hold), .c_addr(c_addr), .c_row(c_row), .c_run(c_run), .c_desc(c_desc), .c_q(c_q), .any_cov(any_cov), .c_busy(c_busy), .c_cnt(c_cnt), .wm_we(wm_we), .wm_a(wm_a), .wm_d(wm_d),
    .m_req(m_req), .m_we(m_we), .m_addr(m_addr), .m_be(m_be), .m_wdata(m_wdata), .m_ack(m_ack), .m_idle(m_idle), .m_rvalid(m_rvalid), .m_rdata(m_rdata),
    .busy(e_busy), .run(run), .start(start), .slot_v(slot_v), .q_req(q_req), .q_done(q_done), .q_we(q_we), .q_idx(q_idx), .q_d(q_d), .q_n(q_n), .q_m(q_m),
    .int_start(int_start), .sw_act(sw_act), .flush_wait(flush_wait), .wp_q(wp_q), .sweep_o(sweep_o), .p_idx_o(p_idx), .view_left_o(vl), .view_top_o(vt), .view_scale_o(vs), .view_wr(view_wr), .fill_o(fill_o));
  assign busy = e_busy | dma_bsy;
  // FILL comes first: a sweep cannot start while it runs, so marked cells would otherwise hold the CPU to its end
  always @(posedge clk) vw_hold <= !rst && !(e_busy && fill_o) && (run || flush_wait || mark_o);
  scld2_watch u_watch (.clk(clk), .rst(rst), .mode(mode), .mode_wr(mode_wr), .cpu_wr45(c_req & w_hit & c_we), .cpu_wdata(c_wdata), .link_o(link), .hk_we(hk_we), .hk_a(hk_a), .view_left(vl), .view_top(vt), .view_scale(vs), .view_wr(view_wr),
    .frame_tick(frame_tick), .demand(c_dem | vw_want), .mark_o(mark_o), .mv_vid(mv_vid), .busy(e_busy), .sweeping(sweep_o), .r_hold(r_hold), .block(w_block | q_req), .int_start(int_start), .p_idx(p_idx[3:0]), .p_q(wp_q),
    .v_req(v_req), .v_addr(v_addr), .v_take(v_take), .v_q(v_q), .flush_wait(flush_wait), .sw_act(sw_act), .dma_busy(dma_bsy));
  scld2_cover u_cover (.clk(clk), .mode(mode), .we(wm_we), .wa(wm_a), .wd(wm_d), .c_addr(c_addr), .q_row(c_row), .q_run(c_run), .q_desc(c_desc), .c_q(c_q), .any_cov(any_cov), .run_busy(c_busy), .run_cnt(c_cnt));
  // ---- the other registers and the palette
  wire g_ack, g_wait; wire [7:0] g_rdata; wire pal_we; wire [7:0] pal_wa, pal_ra; wire [23:0] pal_wd, pal_rq;
  scld2_regs u_regs (.clk(clk), .rst(rst), .cpu_req(c_req & ~e_hit & ~m_hit & ~s_hit & ~w_hit), .cpu_we(c_we), .cpu_reg(c_reg), .cpu_wdata(c_wdata), .cpu_ack(g_ack), .cpu_wait(g_wait), .cpu_rdata(g_rdata),
    .frame_tick(frame_tick), .line(line_in), .wbase(wbase), .pal_we(pal_we), .pal_wa(pal_wa), .pal_wd(pal_wd), .pal_ra(pal_ra), .pal_rq(pal_rq));
  scld2_pal u_pal (.clk_m(clk), .we(pal_we), .wa(pal_wa), .wd(pal_wd), .rb_a(pal_ra), .rb_q(pal_rq), .clk_p(clk_p), .ra_a(pa_a), .ra_q(pa_q));
  // ---- the second picture and the camera
  wire shown; wire [8:0] xlive, ylive;
  wire m_own, mo_re, mo_we; wire [12:0] mo_addr; wire [17:0] mo_d;
  scld2_motion u_motion (.clk(clk), .rst(rst), .mode_wr(mode_wr), .mode(mode), .cpu_req(c_req & ~e_hit), .cpu_we(c_we), .cpu_reg(c_reg), .cpu_wdata(c_wdata),
    .cur(set), .drawn(drawn), .busy(e_busy | sw_act), .run(run), .r_hold(r_hold), .sw_act(sw_act), .cpu_hit(m_hit), .cpu_ack(m_ack_c), .cpu_wait(m_wait_c), .cpu_rdata(m_rdata_c), .latch_tick(latch_tick),
    .m_own(m_own), .m_addr(mo_addr), .m_re(mo_re), .m_we(mo_we), .m_d(mo_d), .r_q(r_q), .shown(shown), .xlive(xlive), .ylive(ylive), .flip_pending(flip_pend), .sp_latch(sp_latch), .sp_on(sp_on), .sp_go(sp_go), .sp_all(sp_all));
  // ---- the sprites (R2)
  scld2_spr u_spr (.clk(clk), .rst(rst), .mode(mode), .mode_wr(mode_wr), .cpu_req(c_req & ~e_hit), .cpu_we(c_we), .cpu_reg(c_reg), .cpu_wdata(c_wdata), .cpu_hit(s_hit), .cpu_ack(s_ack), .cpu_wait(s_wait), .cpu_rdata(s_rdata),
    .sp_latch(sp_latch), .sp_on(sp_on), .sp_go(sp_go), .sp_all(sp_all), .frame_tick(frame_tick), .s_valid(s_valid), .s_line(s_line), .s_col(s_col),
    .lb_rd(lb_rd), .lb_ra(lb_ra), .lb_clr(lb_clr), .lb_q(lb_q), .lb_q2(lb_q2), .lb_hide(lb_hide), .bg_live(bg_live), .bg_set(bg_set), .bg_num(bg_num), .q_req(q_req), .q_done(q_done), .q_we(q_we), .q_idx(q_idx), .q_d(q_d), .q_n(q_n), .q_m(q_m),
    .sp_t(sp_t), .sp_b(sp_b), .sp_line(sp_line), .sp_rt(sp_rt), .clk_sd(clk_sd), .sp_rwe(sp_rwe), .sp_wa(sp_wa), .sp_rd(sd_rd), .act(sp_act), .unfin(sp_unfin));
  // ---- the records: port A is the engine's, or scld2_motion's while the engine is stopped ($5C); port B is the display's
  wire disp_act; wire rec_busy; wire [12:0] rec_a; wire [17:0] rec_q;
  scld2_rec u_rec (.clk(clk), .rst(rst), .mode_wr(mode_wr), .view_clr(view_wr), .drawn(drawn), .r_addr(m_own ? mo_addr : r_addr), .r_re(m_own ? mo_re : r_re), .r_we(m_own ? mo_we : r_we), .r_d(m_own ? mo_d : r_d), .r_q(r_q),
    .b_addr(rec_a), .b_q(rec_q), .r_hold(r_hold), .busy_o(rec_busy));
  // ---- the display
  scld2_disp u_disp (.clk(clk), .rst(rst), .mode(mode), .s_valid(s_valid), .s_line(s_line), .s_col(s_col), .s_c(s_c), .shown(shown), .xoff(xlive), .yoff(ylive), .flash(flash), .rec_a(rec_a), .rec_q(rec_q),
    .o_valid(o_valid), .o_line(o_line), .o_col(o_col), .o_idx(o_idx), .o_stock(o_stock),
    .d_req(d_req), .d_addr(d_addr), .d_ack(d_ack), .d_rvalid(d_rvalid), .d_rdata(d_rdata), .d_act(disp_act), .late_lines(late_lines),
    .lb_rd(lb_rd), .lb_ra(lb_ra), .lb_clr(lb_clr), .lb_q(lb_q), .lb_q2(lb_q2), .lb_hide(lb_hide), .bg_live(bg_live), .bg_set(bg_set), .bg_num(bg_num), .o_two(o_two), .o_sub(o_sub));
  assign d_act = disp_act | sp_act;                                       // R2: the DMA hold's wait for the movers covers the sprites' reads too
  assign slot_want = d_req;
  // ---- J3: the CPU's answer
  assign c_ack = w_hit ? c_req : e_hit ? e_ack : m_hit ? m_ack_c : s_hit ? s_ack : g_ack;
  wire w_now = w_hit ? 1'b0 : e_hit ? e_wait : m_hit ? m_wait_c : s_hit ? s_wait : g_wait;
  wire [7:0] d_now = w_hit ? link : e_hit ? e_rdata : m_hit ? m_rdata_c : s_hit ? s_rdata : g_rdata;
  always @(posedge clk) begin
`ifdef PLANT_WAIT
    c_wait <= 1'b0;                                    // bench-only fault: the wait is not passed on
`else
    c_wait <= w_now;
`endif
    c_rdata <= d_now;
  end
  // ---- the engine's SDRAM client
  scld2_ebuf u_ebuf (.clk(clk), .rst(rst), .start(start), .m_req(m_req), .m_we(m_we), .m_addr(m_addr), .m_be(m_be), .m_wdata(m_wdata), .m_ack(m_ack), .m_idle(m_idle), .m_rvalid(m_rvalid), .m_rdata(m_rdata),
    .ej_t(ej_t), .ej_we(ej_we), .ej_h(ej_h), .ej_line(ej_line), .ej_tk(ej_tk), .er_t(er_t), .clk_sd(clk_sd), .sd_wa(sd_wa), .sd_wq(sd_wq), .sd_wm(sd_wm), .sd_rwe(sd_rwe), .sd_ra(sd_ra), .sd_rd(sd_rd));
endmodule
