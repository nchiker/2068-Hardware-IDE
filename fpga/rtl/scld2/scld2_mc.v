// Ours (Engine 2, fpga/ENGINE2_BRIEF.md 2 to 4, decision F-80), MIT. The microcoded SCLD 2 drawing engine core: the ports of scld2_engine, a 36-bit microinstruction a clock from a block RAM
// (scld2_mc_rom), the sequencer (scld2_mc_seq), the register file and adder (scld2_mc_alu), the memory interface (scld2_mc_mem), the data unit (scld2_mc_data) and the unchanged scld2_pace.
// This module is the wiring: `run`, the latch of view_left/view_top at go, the condition choice, the act and op decode, the window and answer ports. Word 0 is ENTRY (run from c0 + 2).
// Microinstruction: seq 35:33, cond 32:29, op 28:26, d 25:22, rb 21:18, bm 17:15, act 14:10, K 9:0 (fpga/ucasm.mjs).
// M4-3: the seventh module scld2_mc_word (F-122) and acts 26-31, conditions 27-30. FPGA: see the seven modules; this one holds run (1), VL (5), VT (5) and the 32-way condition choice.
/* verilator lint_off UNUSEDSIGNAL */   // view_left[7:5] and view_top[7:5]: the front's registers are 8 bits; the engine uses 5 (the stock view)
module scld2_mc #(parameter UCODE = "out/fpga/engine2/ucode.hex", parameter UCODE_B = "out/fpga/engine2/ucode_b.hex") (
  input clk, input rst,
  input start, input go, input [4:0] cmd, input [2:0] mode, input drawn, input romset, input [2:0] win,
  input [7:0] view_left, input [7:0] view_top,
  output [4:0] p_idx, input [7:0] p_q, output [3:0] w_idx, output [3:0] w_widx, input [7:0] w_q, output w_we, output [7:0] w_wd,
  output ans_clr, output ans_we,
  output ans_bwe, output [3:0] ans_bidx, output [7:0] ans_bd, output st_full, output st_refused, output st_act,
  input clr_pace,
  output busy, output run, output [9:0] slot_v,
  output m_req, output m_we, output [16:0] m_addr, output [3:0] m_be, output [31:0] m_wdata, input m_ack, input m_idle, input m_rvalid, input [31:0] m_rdata,
  output [12:0] r_addr, output r_re, output r_we, output [17:0] r_d, input [17:0] r_q,
  output [11:0] c_addr, output c_row, output c_run, output c_desc, input c_q, input any_cov, input c_busy, input [5:0] c_cnt,
  input stopq                                 // G3: command 0 or a mode write has come while the program runs (condition STOPQ)
);
  reg run_r; reg [4:0] vl, vt;
  wire [35:0] q, ui; wire [11:0] pc_next;
  wire [2:0] sq = ui[35:33]; wire [3:0] cnd = ui[32:29]; wire [2:0] op = ui[28:26]; wire [3:0] d = ui[25:22], rb = ui[21:18]; wire [2:0] bm = ui[17:15]; wire [4:0] act = ui[14:10]; wire [9:0] k = ui[9:0];
  wire [19:0] ra, res; wire [15:0] rbv; wire z, n; wire [7:0] fl;
  wire mstall, outst, fstall; wire [1:0] wsel; wire [31:0] fword, sw0; wire cmpsel, finv; wire [7:0] fflags;
  reg rvd; always @(posedge clk) rvd <= m_rvalid;
  // G3: the acts that use a word read just before wait for it (the look's row bits come one clock after the word)
  wire fop = (act == 5'd29) & k[8], gwf = (act == 5'd30) & k[2];
  wire fwait = (outst & (fop | gwf | ((act == 5'd26) & (k[8] | k[7])) | ((act == 5'd21) & d[3] & (k[2:0] != 3'd0)))) | (rvd & gwf);
  wire rstall = c_busy & (bm == 3'd2) & k[7];              // F-211: BYTE[RUN] waits for the cover block's count
  wire stall = mstall | fwait | fstall | rstall;
  wire mcmpl, firstf, last, cz, rk_desc, rk_snib; wire [2:0] slc; wire [9:0] slot_r;
  wire [3:0] wslots; wire rf_needed, over, bright, cv, dirty;
  wire [3:0] d_be; wire [31:0] d_wdata, sw1; wire [17:0] rec; wire [7:0] oldp;
  wire rec_eq;
  wire c256 = (mode == 3'd2) | (mode == 3'd4) | (mode == 3'd6);
  // conditions: 0..15 (also MOVC's) and 16..26
  wire win0 = (win == 3'd0);
  wire [15:0] c_lo = {(mode == 3'd1) | (mode == 3'd2), romset & win0 & (mode >= 3'd3), win0, dirty, cv, c256, win0 & any_cov, c_q, cz, last, ~(n | z), n | z, ~n, n, ~z, z};
  wire keepb, keepf, keyhit;
  wire [15:0] c_hi = {(win[2:1] == 2'd0), stopq, keyhit, keepf, keepb, mode >= 3'd3, mode >= 3'd5, drawn, fl};   // 16..26 as before; 27 KEEPB, 28 KEEPF, 29 KEYHIT, 30 STOPQ (G3), 31 WINLO (window 0 or 1: command 3's "n < 2", M4-6, F-134)
  wire cond_t = k[9] ? c_hi[cnd] : c_lo[cnd];
  wire movc_ok = c_lo[cnd];
  wire go_c = go;
  assign p_idx = k[4:0];
  assign w_idx = k[3:0];                                    // F-150 P-1: the read index is K (no act decode); the write index is its own wire
  assign w_widx = rb;
  assign w_we = (act == 5'd23);
  assign w_wd = ra[7:0];
  assign ans_we = (act == 5'd24);
  assign st_full = (act == 5'd31) & k[0];
  assign st_act = (act == 5'd31);                            // the front sees the status act itself (F-131): K = 0 ends its $52 hold
  assign st_refused = (act == 5'd31) & k[1];                // act 31 STAT: command 3's status bits (K[0] full, K[1] refused)
  assign ans_clr = (act == 5'd25) & (cmd == 5'd7) & p_q[0];
  assign r_addr = ra[12:0];
  assign c_addr = ra[11:0];
  assign c_row = (act == 5'd12) & k[0];                      // F-211: COVQ reg, ROW
  assign c_run = (act == 5'd12) & k[1];                      // F-211: COVQ reg, RUN (k[2]: RUND)
  assign c_desc = k[2];
  assign slot_v = slot_r;
  wire done_fire = (sq == 3'd7) & ~stall;
  always @(posedge clk) begin
    if (rst) run_r <= 1'b0;
    else if (start) run_r <= 1'b1;
    else if (done_fire) run_r <= 1'b0;
    if (go_c) begin vl <= view_left[4:0]; vt <= view_top[4:0]; end
  end
  assign run = run_r;
  scld2_mc_rom #(.UCODE(UCODE), .UCODE_B(UCODE_B)) u_rom (.clk(clk), .addr(pc_next), .q(q));
  scld2_mc_seq u_seq (.clk(clk), .rst(rst), .go(go), .stall(stall), .cond_t(cond_t), .cmd(cmd), .q(q), .addr(pc_next), .ui(ui));
  scld2_mc_alu u_alu (.clk(clk), .op(op), .d(d), .rb(rb), .bm(bm), .k(k), .cmpl(~stall), .movc_ok(movc_ok), .ldfl((act == 5'd21) & ~stall), .rec_eq(rec_eq), .fflags(fflags),
    .p_q(p_q), .w_q(w_q), .run_cnt(c_cnt), .mode(mode), .vl(vl), .vt(vt), .bright(bright), .ra(ra), .rbv16(rbv), .res(res), .z_q(z), .n_q(n), .fl(fl));
  scld2_mc_mem u_mem (.clk(clk), .rst(rst), .act(act), .k0(k[0]), .cntoff(d == 4'd15), .n(n), .done_ui(sq == 3'd7), .ra(ra), .res(res[15:0]), .fl0(fl[0]), .rf_needed(rf_needed), .wslots(wslots), .over(over),
    .hold(fwait), .outst_o(outst), .m_ack(m_ack), .m_idle(m_idle), .m_rvalid(m_rvalid), .m_req(m_req), .m_we(m_we), .m_addr(m_addr), .stall(mstall), .mcmpl(mcmpl), .firstf(firstf), .last(last), .cz(cz),
    .slot_r(slot_r), .rk_desc(rk_desc), .rk_snib(rk_snib), .slc(slc));
  scld2_mc_data u_data (.clk(clk), .go(go), .act(act), .k0(k[0]), .mcmpl(mcmpl), .lp(ra[2:0]), .res(res[15:0]), .c256(c256), .firstf(firstf), .last(last), .fl0(fl[0]),
    .m_rvalid(m_rvalid), .m_rdata(m_rdata), .rk_desc(rk_desc), .rk_snib(rk_snib), .slc(slc), .r_q(r_q),
    .m_be(d_be), .m_wdata(d_wdata), .wslots(wslots), .rf_needed(rf_needed), .over(over), .bright(bright), .cv_q(cv), .dirty_q(dirty), .rec_eq(rec_eq), .r_re(r_re), .r_we(r_we), .r_d(r_d),
    .sw1_o(sw1), .sw0_o(sw0), .rec_o(rec), .oldp_o(oldp), .keepb_o(keepb), .keepf_o(keepf));
  wire [3:0] wbe;
`ifdef PLANT_FILLHALF
  assign m_be = wbe & {4{~(stopq & (cmd == 5'd12) & (wsel == 2'd0))}};   // planted fault (bench only): a stop leaves the cell in work half painted (wsel 0: paint's writes)
`else
  assign m_be = wbe;
`endif
  scld2_mc_word u_word (.clk(clk), .act(act), .k(k), .mcmpl(mcmpl), .c256(c256), .m_rvalid(m_rvalid), .p_q(p_q), .ra(ra), .rbv16(rbv), .sw1(sw1), .rec(rec), .oldp(oldp), .d_be(d_be), .d_wdata(d_wdata),
    .m_be(wbe), .m_wdata(m_wdata), .fl7(fl[7]), .hold(stall), .wsel(wsel), .fword(fword), .cmpsel(cmpsel), .finv(finv), .ans_bwe(ans_bwe), .ans_bidx(ans_bidx), .ans_bd(ans_bd), .keyhit(keyhit));
  scld2_mc_fill u_fill (.clk(clk), .go(go), .fop(fop), .k(k), .ra(ra), .wait_(outst), .sw0(sw0), .sw1(sw1), .stall(fstall), .wsel(wsel), .fword(fword), .cmpsel(cmpsel), .finv(finv), .flags(fflags));
  scld2_pace u_pace (.clk(clk), .rst(rst), .start(start), .clr(clr_pace), .run(run_r), .v(slot_r), .busy(busy));
endmodule
/* verilator lint_on UNUSEDSIGNAL */
