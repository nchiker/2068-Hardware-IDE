// Ours (F5 part 6), MIT. The simulation top of the report bench (tests/fpga-board.mjs report): ts_board_rst, ts_readback and ts_mem's display RAM with its dump port, on the crystal's clock and the machine's, with the other
// inputs of the report brought out for the bench (the SDRAM port's counters, the keys' counts, the tape's figures, SLIP). The machine is replaced by a phase counter (reset value 7 as ts_vclock's) and the display RAM's backdoor.
module report_top #(parameter GATE=27000, LOW=1000, CLO=28196, CHI=28252, DEB=540, HOLD=27, LONG=1000000, DIV=234, parameter [31:0] GIT=32'h0123ABCD)(
  input clk27, input clk_ms, input clk_mach, input clk_pix, input lock_a, input lock_b, input s1, input mrst_in, input [7:0] slip,
  input pix_valid, input [8:0] pix_line, input [9:0] pix_col, input [3:0] pix_c, input frame_start, input [15:0] m1_addr,
  input [31:0] cnt_rd, input [31:0] cnt_wr, input [31:0] cnt_ref, input [15:0] gap_max, input [15:0] late_cnt, input [39:0] keys_n, input [15:0] hid_cnt, input [7:0] err_cnt, input frame_tick, input [15:0] peak, input [31:0] hd_smp, input [31:0] hd_acr, input [7:0] hd_ur, input [7:0] hd_ov,
  input [23:0] tape_len, input [15:0] tape_sum, input [7:0] tape_err, input tape_play, input [7:0] ff, input [2:0] border, input ev_dump,
  input [63:0] rc_name, input [1:0] rc_src, input [7:0] rc_banks, input [1:0] rc_st, input [1:0] img_t, input [20:0] img_len, input [15:0] img_sum, input [7:0] img_err, input [15:0] p71_cnt, input [7:0] e71_cnt, input gw_on, input [7:0] gw_bank, input [3:0] gw_door, input [15:0] gw_ent, input [15:0] dma_n, input [23:0] dma_left, input [7:0] dma_err, input [1:0] spd_c, input [1:0] spd_s, input [1:0] spd_e, input spd_t, input [15:0] spd_n, output s1_menu,
  input bd_we, input [13:0] bd_addr, input [7:0] bd_din, output [7:0] bd_q,
  output tx, output run, output chk_valid, output chk_ok, output led_bad, output s1_rst, output [29:0] hz_m, output [29:0] hz_i, output [29:0] hz_p, output [13:0] lost_a, output [13:0] lost_b,
  output [15:0] resets, output [19:0] secs, output idle, output gap_clr, output peak_clr);
  wire gate, rd, start, now_a, now_b, chk_pulse, mrst_s;
  ts_board_rst #(GATE, LOW, CLO, CHI, DEB, HOLD, LONG) u_rst(.clk27(clk27), .lock_a(lock_a), .lock_b(lock_b), .clk_ms(clk_ms), .clk_mach(clk_mach), .clk_pix(clk_pix), .s1(s1), .mrst_m(mrst_in),
    .run(run), .chk_valid(chk_valid), .chk_ok(chk_ok), .led_bad(led_bad), .s1_rst(s1_rst), .s1_menu(s1_menu), .hz_m(hz_m), .hz_i(hz_i), .hz_p(hz_p), .gate(gate), .rd(rd), .start(start),
    .lost_a(lost_a), .lost_b(lost_b), .now_a(now_a), .now_b(now_b), .resets(resets), .secs(secs), .chk_pulse(chk_pulse), .mrst_s(mrst_s));
  reg [2:0] ph = 3'd7; always @(posedge clk_mach) ph <= mrst_in ? 3'd7 : ph + 3'd1;
  wire dump_req, dump_ack; wire [13:0] dump_addr; wire [7:0] dump_q;
  ts_mem u_mem(.scr_we(), .scr_a(), .w_req(1'b0), .w_addr(13'd0), .w_take(), .clk(clk_mach), .tick(1'b1), .ph(ph), .rd_ev(1'b0), .wr_ev(1'b0), .tag(), .a(16'd0), .dout(8'd0), .mreq_n(1'b1), .rd_n(1'b1), .wr_n(1'b1), .f4(8'd0), .exrom(1'b0), .ov_on(1'b0), .ov_open(1'b0), .wpage(8'd0), .map_on(1'b0), .map_nomem(1'b0), .map_prot(1'b0), .map_b8(8'd0), .mem_byte(), .ext_pick(), .ext_addr(), .ext_rd(), .ext_wr(), .ext_wdata(),
    .ext_rdata(8'd0), .vid_addr(14'd0), .vid_q(), .dump_req(dump_req), .dump_addr(dump_addr), .dump_q(dump_q), .dump_ack(dump_ack), .bd_we(bd_we), .bd_addr(bd_addr), .bd_din(bd_din), .bd_q(bd_q));
  ts_readback #(.DIV(DIV), .GIT(GIT)) u_rb(.clk27(clk27), .clk_mach(clk_mach), .gate(gate), .go(chk_pulse), .chk_ok(chk_valid && chk_ok), .hzm(hz_m), .hzi(hz_i), .hzp(hz_p), .lka(now_a), .lkb(now_b),
    .lost_a(lost_a), .lost_b(lost_b), .run(run), .resets(resets), .secs(secs), .mrst_s(mrst_s), .slip(slip),
    .frame_start(frame_start), .pix_valid(pix_valid), .pix_line(pix_line), .pix_col(pix_col), .pix_c(pix_c), .m1_addr(m1_addr), .cnt_rd(cnt_rd), .cnt_wr(cnt_wr), .cnt_ref(cnt_ref), .gap_max(gap_max), .late_cnt(late_cnt), .gap_clr(gap_clr),
    .keys_n(keys_n), .hid_cnt(hid_cnt), .err_cnt(err_cnt), .frame_tick(frame_tick), .peak(peak), .peak_clr(peak_clr), .hd_smp(hd_smp), .hd_acr(hd_acr), .hd_ur(hd_ur), .hd_ov(hd_ov), .tape_len(tape_len), .tape_sum(tape_sum), .tape_err(tape_err), .tape_play(tape_play), .mrst_m(mrst_in), .rc_name(rc_name), .rc_src(rc_src), .rc_banks(rc_banks), .rc_st(rc_st), .img_t(img_t), .img_len(img_len), .img_sum(img_sum), .img_err(img_err), .p71_cnt(p71_cnt), .e71_cnt(e71_cnt), .gw_on(gw_on), .gw_bank(gw_bank), .gw_door(gw_door), .gw_ent(gw_ent), .dma_n(dma_n), .dma_left(dma_left), .dma_err(dma_err), .spd_c(spd_c), .spd_s(spd_s), .spd_e(spd_e), .spd_t(spd_t), .spd_n(spd_n), .ff(ff), .border(border),
    .ev_dump(ev_dump), .dump_req(dump_req), .dump_addr(dump_addr), .dump_q(dump_q), .dump_ack(dump_ack), .tx(tx), .idle(idle));
endmodule
